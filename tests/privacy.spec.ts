import { expect, rule, test } from './app.ts';

test('匯入、剪接、加字幕到輸出，全程沒有連到外面', rule('PRIV-01'), async ({ open }) => {
  const yuyu = await open();
  await yuyu.create('海邊.mp4', '公園.mp4');
  await yuyu.selectClip(0);
  await yuyu.seek(2);
  await yuyu.button('刪右側').click();
  await yuyu.selectClip(1);
  await yuyu.seek(4);
  await yuyu.button('刪右側').click();
  await yuyu.addText('小魚的週末');
  await yuyu.importCaptions('字幕.srt');
  await yuyu.closePanel();
  await yuyu.button('播放').click();
  await expect.poll(() => yuyu.time()).toBeGreaterThan(1);
  await yuyu.button('輸出').click();
  await yuyu.button('開始輸出').click();
  await expect(yuyu.page.getByRole('dialog')).toContainText('影片做好了', { timeout: 45_000 });
  await yuyu.page.getByRole('dialog').getByRole('button', { name: '完成' }).click();
  expect(await yuyu.outside()).toEqual([]);
});
