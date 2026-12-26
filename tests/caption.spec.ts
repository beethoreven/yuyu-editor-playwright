import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MEDIA, expect, rule, test, type Yuyu } from './app.ts';

const coords = (y: Yuyu) => y.page.locator('.coords').innerText();
const choices = (y: Yuyu) => y.page.getByRole('dialog').getByRole('button');
/** 選某一組的第幾句，並把播放線移到那一句。三句分別在 1、3.5、6 秒。 */
async function pick(y: Yuyu, lane: number, line: number) {
  await y.closePanel();
  await y.captionLanes.nth(lane).locator('.item').nth(line).click();
  await y.seek([1, 3.5, 6][line]);
  await expect(y.box).toBeVisible();
}
/** SRT 裡每一句的時間和文字。 */
const cues = (file: string) => readFileSync(file, 'utf8').replaceAll('\r', '').trim().split(/\n\n+/).map((c) => c.split('\n').slice(1).join('\n'));

test('一次匯入兩個字幕檔，變成兩組，先疊在一起', rule('CAP-01'), async ({ yuyu }) => {
  await yuyu.create('海邊.mp4');
  await yuyu.importCaptions('字幕.srt', '英文.srt');
  await expect(yuyu.groups).toHaveCount(2);
  await expect(yuyu.captionLanes).toHaveCount(2);
  const at: string[] = [];
  for (const lane of [0, 1]) {
    await expect(yuyu.captionLanes.nth(lane).locator('.item')).toHaveCount(3);
    await pick(yuyu, lane, 0);
    at.push(await coords(yuyu));
  }
  expect(at[0]).toBe(at[1]);
});
test('滿三組之後，只能選換掉哪一組', rule('CAP-02'), async ({ yuyu }) => {
  await yuyu.create('海邊.mp4');
  await yuyu.importCaptions('字幕.srt', '英文.srt');
  await yuyu.importCaptions('英文.srt');
  // 兩組的時候還可以多加，加完剛好三組。
  await yuyu.button('多加一組').click();
  await expect(yuyu.captionLanes).toHaveCount(3);
  await yuyu.importCaptions('字幕.srt');
  await expect(choices(yuyu).filter({ hasText: '換掉' })).toHaveCount(3);
  await expect(yuyu.button('多加一組')).toHaveCount(0);
  await yuyu.button('取消').click();
  await expect(yuyu.captionLanes).toHaveCount(3);
});
test('拖一句，整組一起移動，另一組不動', rule('CAP-03'), async ({ yuyu }) => {
  await yuyu.create('海邊.mp4');
  await yuyu.importCaptions('字幕.srt', '英文.srt');
  await pick(yuyu, 0, 0);
  const start = await coords(yuyu);
  await yuyu.drag(yuyu.box, 0, -120);
  const moved = await coords(yuyu);
  expect(moved).not.toBe(start);
  for (const line of [1, 2]) { await pick(yuyu, 0, line); expect(await coords(yuyu), `同一組第 ${line + 1} 句`).toBe(moved); }
  for (const line of [0, 1, 2]) { await pick(yuyu, 1, line); expect(await coords(yuyu), `另一組第 ${line + 1} 句`).toBe(start); }
});
test('匯出只有選的那一組，再匯入內容相同', rule('CAP-04'), async ({ yuyu }) => {
  await yuyu.create('海邊.mp4');
  await yuyu.importCaptions('字幕.srt', '英文.srt');
  await yuyu.groups.filter({ hasText: '英文' }).click();
  const list = await yuyu.captionList();
  expect(list).toHaveLength(3);
  yuyu.clearExports();
  await yuyu.button('匯出 SRT').click();
  await expect.poll(() => yuyu.exported('.srt').length).toBe(1);
  const [file] = yuyu.exported('.srt');
  expect(cues(file)).toEqual(cues(join(MEDIA, '英文.srt')));

  await yuyu.create('公園.mp4');
  await yuyu.importCaptions(file);
  await expect.poll(() => yuyu.captionList()).toEqual(list);
});
test('已經有字幕時再匯入，先問過才換，換了可以復原', rule('CAP-05'), async ({ yuyu }) => {
  await yuyu.create('海邊.mp4');
  await yuyu.importCaptions('字幕.srt');
  await expect.poll(async () => (await yuyu.captionList()).length).toBe(3);
  const mine = await yuyu.captionList();
  await yuyu.importCaptions('英文.srt');
  await expect(yuyu.page.getByRole('dialog')).toBeVisible();
  await expect(yuyu.captionLanes.locator('.item').first()).toContainText('今天我們去海邊玩');
  await choices(yuyu).filter({ hasText: '換掉' }).click();
  await expect.poll(async () => (await yuyu.captionList())[0]).toContain('Let us go to the sea');
  await expect(yuyu.captionLanes).toHaveCount(1);
  await yuyu.undo();
  await expect.poll(() => yuyu.captionList()).toEqual(mine);
});
