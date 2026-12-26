import { expect, rule, test, type Yuyu } from './app.ts';

const CLIPS = ['海邊.mp4', '公園.mp4', '傍晚.mp4'];
/** 三段依序是 0–9、9–16、16–24 秒。 */
const INSIDE = [3, 12, 20];
const addKeyframe = async (y: Yuyu) => { await y.button('關鍵影格').click(); await y.button('在這裡加一格').click(); };

/** 後面兩段各加上關鍵影格，再選第一段並移動它。 */
async function twoMoving(y: Yuyu) {
  await y.create(...CLIPS);
  for (const i of [1, 2]) {
    await y.selectClip(i);
    await y.seek(INSIDE[i]);
    await addKeyframe(y);
    await y.drag(y.box, 40, 30);
  }
  await y.selectClip(0);
  await y.seek(INSIDE[0]);
  await y.drag(y.box, -50, 60);
  const { clips } = await y.project();
  expect(clips.map((c) => c.keyframes.length > 0)).toEqual([false, true, true]);
  return clips;
}

test('每一段的位置、大小、角度、翻轉都相同', rule('FRAME-01'), async ({ yuyu }) => {
  await yuyu.create(...CLIPS);
  await yuyu.selectClip(0);
  await yuyu.seek(INSIDE[0]);
  await yuyu.drag(yuyu.box, 50, -70);
  await yuyu.drag(yuyu.page.locator('.corner'), 40, 60);
  await yuyu.button('轉 90 度').click();
  await yuyu.button('左右翻轉').click();
  const [mine, ...others] = (await yuyu.project()).clips.map((c) => c.transform);
  // 先確認第一段真的每一項都改過，不然全部相同也沒有意義。
  for (const o of others) for (const k of ['x', 'y', 'scale', 'rotation', 'flip'] as const) expect(mine[k], k).not.toEqual(o[k]);
  await yuyu.button('全部這樣擺').click();
  for (const c of (await yuyu.project()).clips) expect(c.transform).toEqual(mine);
});
test('有關鍵影格時，用播放線那一刻的樣子', rule('FRAME-02'), async ({ yuyu }) => {
  await yuyu.create(...CLIPS);
  await yuyu.selectClip(0);
  await yuyu.seek(1);
  await addKeyframe(yuyu);
  await yuyu.drag(yuyu.box, -80, 0);
  const left = await yuyu.center();
  await yuyu.seek(5);
  await yuyu.drag(yuyu.box, 160, 0);
  const right = await yuyu.center();
  await yuyu.seek(3);
  const middle = await yuyu.center();
  expect(middle.x).toBeGreaterThan(left.x + 20);
  expect(middle.x).toBeLessThan(right.x - 20);

  await yuyu.button('全部這樣擺').click();
  for (const i of [1, 2]) {
    await yuyu.selectClip(i);
    for (const t of [INSIDE[i] - 1, INSIDE[i] + 1]) {
      await yuyu.seek(t);
      const at = await yuyu.center();
      expect(Math.abs(at.x - middle.x), `第 ${i + 1} 段在 ${t} 秒`).toBeLessThan(1.5);
      expect(Math.abs(at.y - middle.y), `第 ${i + 1} 段在 ${t} 秒`).toBeLessThan(1.5);
    }
  }
  // 自己的關鍵影格還在。
  await yuyu.selectClip(0);
  await yuyu.seek(1);
  expect(Math.abs((await yuyu.center()).x - left.x)).toBeLessThan(1.5);
  await yuyu.seek(5);
  expect(Math.abs((await yuyu.center()).x - right.x)).toBeLessThan(1.5);
});
test('其他片段的關鍵影格清掉，並說清了幾段', rule('FRAME-03'), async ({ yuyu }) => {
  await twoMoving(yuyu);
  await yuyu.button('全部這樣擺').click();
  await expect(yuyu.message).toContainText('2 段');
  expect((await yuyu.project()).clips.map((c) => c.keyframes)).toEqual([[], [], []]);
});
test('一次復原，全部回來', rule('FRAME-04'), async ({ yuyu }) => {
  const before = await twoMoving(yuyu);
  await yuyu.button('全部這樣擺').click();
  expect((await yuyu.project()).clips).not.toEqual(before);
  await yuyu.undo();
  expect((await yuyu.project()).clips).toEqual(before);
});
