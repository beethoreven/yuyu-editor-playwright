import { expect, rule, test, type Yuyu } from './app.ts';

const clock = (y: Yuyu) => y.page.locator('.time b');
async function playing(y: Yuyu) {
  await y.button('播放').click();
  await expect.poll(() => y.time()).toBeGreaterThan(0.3);
}
/** 停在 9 秒的結尾，而且真的停了，不是剛好經過。 */
async function stoppedAtEnd(y: Yuyu) {
  await expect(y.button('播放')).toBeVisible();
  await expect(clock(y)).toHaveText('0:09.0');
  await y.page.waitForTimeout(500);
  await expect(clock(y)).toHaveText('0:09.0');
}

test('跳到開頭', rule('PLAY-01'), async ({ yuyu }) => {
  await yuyu.create('海邊.mp4');
  await yuyu.seek(3);
  await yuyu.button('跳到開頭').click();
  await expect(clock(yuyu)).toHaveText('0:00.0');
});
test('播放中跳到結尾，會停止播放', rule('PLAY-02'), async ({ yuyu }) => {
  await yuyu.create('海邊.mp4');
  await playing(yuyu);
  await yuyu.button('跳到結尾').click();
  await stoppedAtEnd(yuyu);
});
test('鍵盤的 Home、End 和按鈕結果相同', rule('PLAY-03'), async ({ yuyu }) => {
  await yuyu.create('海邊.mp4');
  await playing(yuyu);
  await yuyu.page.keyboard.press('End');
  await stoppedAtEnd(yuyu);
  await yuyu.page.keyboard.press('Home');
  await expect(clock(yuyu)).toHaveText('0:00.0');
});
test('全螢幕預覽也能跳到開頭和結尾', rule('PLAY-04'), async ({ yuyu }) => {
  await yuyu.create('海邊.mp4');
  await yuyu.button('全螢幕預覽').click();
  await expect(yuyu.page.locator('.editor.full')).toBeVisible();
  await playing(yuyu);
  await yuyu.button('跳到結尾').click();
  await stoppedAtEnd(yuyu);
  await yuyu.button('跳到開頭').click();
  await expect(clock(yuyu)).toHaveText('0:00.0');
  await yuyu.button('離開全螢幕').click();
});
test('視窗被蓋住再露出來，預覽照樣跟著播放線', rule('PLAY-06'), async ({ yuyu }) => {
  await yuyu.create('海邊.mp4');
  await yuyu.seekAndDraw(5);
  const five = await yuyu.picture();
  await yuyu.seek(1);
  await expect.poll(async () => (await yuyu.picture()).equals(five), { message: '移到 1 秒，預覽不再是 5 秒的畫面' }).toBe(false);
  await yuyu.coverAndReveal();
  await yuyu.seek(5);
  await expect.poll(async () => (await yuyu.picture()).equals(five), { message: '預覽是 5 秒的畫面' }).toBe(true);
});
