import { createSocket } from 'node:dgram';
import { connect, createServer } from 'node:net';
import { expect, rule, test } from './app.ts';

test('從匯入到輸出，連去背、美顏、修復也沒有連到外面', rule('PRIV-01'), async ({ open }) => {
  test.setTimeout(900_000);
  const yuyu = await open();
  await yuyu.create('海邊.mp4', '公園.mp4');
  // 修復一格要好幾百毫秒，片段留短一點。
  await yuyu.selectClip(0);
  await yuyu.seek(0.4);
  await yuyu.button('刪右側').click();
  await yuyu.selectClip(1);
  await yuyu.seek(4);
  await yuyu.button('刪右側').click();
  // 這三個都會載入模型，套件自己可能想連網。影片裡沒有臉，美顏會說找不到，但模型一樣跑過。
  for (const [tool, start] of [['去背', '開始去背'], ['美顏', '開始'], ['修復畫質', '開始修復']]) {
    // 旁邊那段的把手會蓋住這麼短的片段，先取消選取。
    await yuyu.closePanel();
    await yuyu.deselect();
    await yuyu.selectClip(0);
    await yuyu.button(tool).click();
    await yuyu.button(start).click();
    await expect(yuyu.page.locator('.job')).toBeVisible();
    await expect(yuyu.page.locator('.job')).toHaveCount(0, { timeout: 240_000 });
  }
  await yuyu.addText('小魚的週末');
  await yuyu.importCaptions('字幕.srt');
  await yuyu.closePanel();
  await yuyu.button('播放').click();
  await expect.poll(() => yuyu.time()).toBeGreaterThan(1);
  await yuyu.button('輸出').click();
  await yuyu.button('開始輸出').click();
  await expect(yuyu.page.getByRole('dialog')).toContainText('影片做好了', { timeout: 240_000 });
  await yuyu.page.getByRole('dialog').getByRole('button', { name: '完成' }).click();
  expect(await yuyu.outside()).toEqual([]);
});

test('頁面自己想連線也連不出去', rule('PRIV-02'), async ({ yuyu }) => {
  const got: string[] = [];
  const udp = createSocket('udp4').on('message', () => got.push('UDP'));
  const tcp = createServer((socket) => { got.push('TCP'); socket.on('error', () => {}).destroy(); });
  await new Promise<void>((done) => udp.bind(0, '127.0.0.1', done));
  await new Promise<void>((done) => tcp.listen(0, '127.0.0.1', done));
  const [u, t] = [udp.address().port, (tcp.address() as { port: number }).port];
  try {
    const page = await yuyu.page.evaluate(async ([u, t]) => {
      const found: string[] = [];
      const call = new RTCPeerConnection({ iceServers: [{ urls: `stun:127.0.0.1:${u}` }, { urls: `turn:127.0.0.1:${t}?transport=tcp`, username: 'a', credential: 'b' }] });
      call.onicecandidate = (e) => { if (e.candidate) found.push(e.candidate.type ?? ''); };
      call.createDataChannel('x');
      await call.setLocalDescription(await call.createOffer());
      const socket = await new Promise<string>((done) => { try { const s = new WebSocket(`ws://127.0.0.1:${t}/`); s.onopen = () => done('連到了'); s.onerror = () => done('擋下'); } catch { done('擋下'); } });
      const plain = await fetch(`http://127.0.0.1:${t}/`).then(() => '連到了', () => '擋下');
      await new Promise((done) => setTimeout(done, 3000));
      call.close();
      return { found, socket, plain };
    }, [u, t] as const);
    expect({ ...page, got }).toEqual({ found: [], socket: '擋下', plain: '擋下', got: [] });
    // 接收端是好的，上面收不到才有意義。
    udp.send('x', u, '127.0.0.1');
    connect(t, '127.0.0.1').on('error', () => {});
    await expect.poll(() => [...got].sort()).toEqual(['TCP', 'UDP']);
  } finally { udp.close(); tcp.close(); }
});
