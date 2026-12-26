import { expect, rule, test, type Yuyu } from './app.ts';

const changed = (a: Record<string, string>, b: Record<string, string>) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => a[k] !== b[k]);
/** 做一個調整之後，面板上只有這一項變了，預覽也真的變了。 */
async function only(y: Yuyu, label: string, change: () => Promise<void>) {
  const [controls, picture] = [await y.controls(), await y.picture()];
  await change();
  expect(changed(controls, await y.controls()), `只有「${label}」改變`).toEqual([label]);
  expect((await y.picture()).equals(picture), `調「${label}」之後預覽有變`).toBe(false);
}
const sliders = (y: Yuyu, about: string) => y.page.locator('.slider-label', { hasText: about });

test('陰影的顏色、濃度、模糊、距離各自調', rule('TEXT-01'), async ({ yuyu }) => {
  await yuyu.create('海邊.mp4');
  await yuyu.addText('小魚的週末');
  await yuyu.color('陰影顏色', '藍色');
  await only(yuyu, '陰影濃度', () => yuyu.slide('陰影濃度', 0.95));
  await only(yuyu, '陰影模糊', () => yuyu.slide('陰影模糊', 0.8));
  await only(yuyu, '陰影距離', () => yuyu.slide('陰影距離', 0.8));
  await only(yuyu, '陰影顏色', () => yuyu.color('陰影顏色', '紅色'));
});
test('底色的顏色、濃度、圓角、大小各自調', rule('TEXT-02'), async ({ yuyu }) => {
  await yuyu.create('海邊.mp4');
  await yuyu.addText('小魚的週末');
  await yuyu.color('底色', '綠色');
  await only(yuyu, '底色濃度', () => yuyu.slide('底色濃度', 0.4));
  await only(yuyu, '底色圓角', () => yuyu.slide('底色圓角', 0.02));
  await only(yuyu, '底色大小', () => yuyu.slide('底色大小', 0.8));
  await only(yuyu, '底色', () => yuyu.color('底色', '紅色'));
});
test('陰影和底色可以不要，滑桿跟著消失', rule('TEXT-03'), async ({ yuyu }) => {
  await yuyu.create('海邊.mp4');
  await yuyu.addText('小魚的週末');
  const plain = await yuyu.picture();
  for (const [label, none] of [['陰影顏色', '沒有陰影'], ['底色', '沒有底色']]) {
    const about = label.slice(0, 2);
    await expect(sliders(yuyu, about)).toHaveCount(0);
    await yuyu.color(label, '黃色');
    await expect(sliders(yuyu, about)).toHaveCount(3);
    expect((await yuyu.picture()).equals(plain)).toBe(false);
    await yuyu.color(label, none);
    await expect(sliders(yuyu, about)).toHaveCount(0);
    expect((await yuyu.picture()).equals(plain), `選「${none}」之後和原本一樣`).toBe(true);
  }
});
test('調陰影時，字的位置不動', rule('TEXT-04'), async ({ yuyu }) => {
  // 字用紅色、不要外框，才能直接量畫面上的字在哪裡。
  const steady = async (what: string) => {
    await yuyu.color('文字顏色', '紅色');
    await yuyu.color('外框顏色', '沒有外框');
    const where = () => yuyu.areaOf(229, 72, 77);
    const still = await where();
    expect(still.right - still.left, `${what}找得到字`).toBeGreaterThan(40);
    await yuyu.color('陰影顏色', '黑色');
    for (const at of [0, 1]) {
      await yuyu.slide('陰影模糊', at);
      await yuyu.slide('陰影距離', at);
      const now = await where();
      for (const side of ['left', 'top', 'right', 'bottom'] as const) expect(Math.abs(now[side] - still[side]), `${what}的 ${side}，陰影${at ? '最大' : '最小'}`).toBeLessThanOrEqual(1);
    }
  };
  await yuyu.create('海邊.mp4');
  await yuyu.addText('小魚的週末');
  await steady('文字');
  await yuyu.create('海邊.mp4');
  await yuyu.importCaptions('字幕.srt');
  await yuyu.closePanel();
  await yuyu.captionLanes.locator('.item').first().click();
  await yuyu.seek(1);
  await yuyu.button('樣式').click();
  await steady('字幕');
});
test('套用花字之後，陰影還能單獨調', rule('TEXT-05'), async ({ yuyu }) => {
  await yuyu.create('海邊.mp4');
  await yuyu.addText('小魚的週末');
  const before = await yuyu.controls();
  await yuyu.button('海洋').click();
  // 確認花字真的套上了，外框和陰影都換過。
  expect(changed(before, await yuyu.controls())).toEqual(expect.arrayContaining(['外框粗細', '陰影顏色']));
  await only(yuyu, '陰影顏色', () => yuyu.color('陰影顏色', '紫色'));
});
