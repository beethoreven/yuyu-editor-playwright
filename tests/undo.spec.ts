import { expect, rule, test } from './app.ts';

test('拖片段的尾巴，復原一次就回到拖之前', rule('UNDO-01'), async ({ yuyu }) => {
  await yuyu.create('海邊.mp4', '公園.mp4');
  await yuyu.selectClip(0);
  await yuyu.seek(7);
  const before = (await yuyu.project()).clips;
  await yuyu.drag(yuyu.page.locator('.clip.on .grip.right'), -120, 0);
  // 拖了 120 像素，時間軸一秒是 60 像素，所以剪短約 2 秒。
  await expect.poll(async () => (await yuyu.project()).clips[0].out / 1e6).toBeCloseTo(7, 0);
  await yuyu.undo();
  expect((await yuyu.project()).clips).toEqual(before);
});
