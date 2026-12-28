import { copyFileSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { MEDIA, type Project, expect, rule, test, type Yuyu } from './app.ts';

const openFirst = async (y: Yuyu, clips: number) => { await y.page.locator('.cover').first().click(); await expect(y.clips).toHaveCount(clips); };
/** 剛打開時影片還在讀，預覽是黑的，所以要等到畫面出來。 */
const looksLike = (y: Yuyu, picture: Buffer) => expect.poll(async () => (await y.picture()).equals(picture), { message: '畫面和之前完全相同' }).toBe(true);
const content = ({ clips, items, tracks }: Project) => ({ clips, items, tracks });
/** 把素材放在這個案例自己的資料夾，才能搬走或刪掉。 */
function ownMedia(folder: string, name = '海邊.mp4'): string {
  mkdirSync(join(folder, '素材'), { recursive: true });
  copyFileSync(join(MEDIA, name), join(folder, '素材', name));
  return join(folder, '素材', name);
}

test('關掉 App 再打開，內容完全相同', rule('FILE-01'), async ({ open }) => {
  let yuyu = await open();
  await yuyu.create('海邊.mp4', '公園.mp4');
  await yuyu.selectClip(0);
  await yuyu.seek(3);
  await yuyu.button('分割').click();
  await expect(yuyu.clips).toHaveCount(3);
  await yuyu.addText('小魚的週末');
  await yuyu.importCaptions('字幕.srt');
  await yuyu.closePanel();
  await yuyu.deselect();
  await yuyu.seekAndDraw(1);
  const [before, picture] = [content(await yuyu.project()), await yuyu.picture()];
  await yuyu.close();

  yuyu = await open();
  await openFirst(yuyu, 3);
  await yuyu.seek(1);
  expect(content(await yuyu.project())).toEqual(before);
  await looksLike(yuyu, picture);
});

test('強制結束之後，回到最後的狀態', rule('FILE-02'), async ({ open }) => {
  let yuyu = await open();
  await yuyu.create('海邊.mp4', '公園.mp4');
  await yuyu.selectClip(0);
  await yuyu.seek(3);
  await yuyu.button('分割').click();
  await yuyu.addText('最後打的字');
  // 不能讀專案檔，讀之前會先存檔，就測不到自動儲存了。
  await yuyu.page.waitForTimeout(1000);
  await yuyu.kill();

  yuyu = await open();
  await openFirst(yuyu, 3);
  await expect(yuyu.page.locator('.lane.text .item')).toHaveText(['最後打的字']);
});

test('素材搬走時會提示，重新指定後恢復', rule('FILE-03'), async ({ open, folder }) => {
  const file = ownMedia(folder);
  let yuyu = await open();
  await yuyu.create(file);
  await yuyu.addText('小魚的週末');
  await yuyu.closePanel();
  await yuyu.seekAndDraw(5);
  await yuyu.deselect();
  const picture = await yuyu.picture();
  await yuyu.close();
  const moved = join(folder, '搬走的海邊.mp4');
  renameSync(file, moved);

  yuyu = await open();
  await openFirst(yuyu, 1);
  const missing = yuyu.page.locator('.missing');
  await expect(missing).toContainText('找不到「海邊.mp4」');
  // 其他內容還能編輯。
  await yuyu.seek(7);
  await yuyu.addText('素材不見也能打字');
  await expect(yuyu.page.locator('.lane.text .item')).toHaveCount(2);
  await yuyu.closePanel();
  await yuyu.willPick(moved);
  await missing.getByRole('button', { name: '重新指定位置' }).click();
  await expect(missing).toHaveCount(0);
  await yuyu.deselect();
  await yuyu.seek(5);
  await looksLike(yuyu, picture);
});

test('整包備份再匯入，沒有原始素材也打得開', rule('FILE-04'), async ({ open, folder }) => {
  const file = ownMedia(folder);
  const yuyu = await open();
  await yuyu.create(file);
  await yuyu.addText('小魚的週末');
  await yuyu.closePanel();
  await yuyu.deselect();
  await yuyu.seekAndDraw(1);
  const [original, picture] = [await yuyu.project(), await yuyu.picture()];
  await yuyu.home();
  await yuyu.button('更多').click();
  await yuyu.button('整包備份').click();
  await expect(yuyu.page.getByRole('dialog')).toContainText('備份完成');
  await yuyu.page.getByRole('dialog').getByRole('button', { name: '完成' }).click();
  const [zip] = yuyu.exported('.zip');
  // 原始素材和原本的專案都不在了，只剩備份檔。
  rmSync(file);
  for (const f of readdirSync(join(folder, 'projects'))) rmSync(join(folder, 'projects', f), { recursive: true });
  await yuyu.page.reload();
  await expect(yuyu.page.locator('.hint')).toBeVisible();
  await expect(yuyu.page.locator('.cover')).toHaveCount(0);
  await yuyu.willPick(zip);
  await yuyu.button('匯入備份').click();
  await expect(yuyu.page.locator('.cover')).toHaveCount(1);
  await openFirst(yuyu, 1);
  await expect(yuyu.page.locator('.missing')).toHaveCount(0);
  const copy = await yuyu.project();
  expect(content(copy)).toEqual(content(original));
  await yuyu.seek(1);
  await looksLike(yuyu, picture);
});

test('別處複製來的專案，沒選過的素材要重新指定', rule('FILE-09'), async ({ open, folder }) => {
  const file = ownMedia(folder);
  let yuyu = await open();
  // 先開過一次 App，之後放進來的資料夾才算是別處來的。
  await yuyu.create('公園.mp4');
  const own = await yuyu.project();
  await yuyu.close();
  const [media] = Object.values(own.media);
  const project = { ...own, id: 'other', name: '別人給的', media: { [Object.keys(own.media)[0]]: { ...media, name: '海邊.mp4', location: file } }, modifiedAt: '2099-01-01T00:00:00.000Z' };
  mkdirSync(join(folder, 'projects', '別人給的'));
  writeFileSync(join(folder, 'projects', '別人給的', 'project.json'), JSON.stringify(project));

  yuyu = await open();
  await openFirst(yuyu, 1);
  const missing = yuyu.page.locator('.missing');
  await expect(missing).toContainText('找不到「海邊.mp4」');
  await yuyu.willPick(file);
  await missing.getByRole('button', { name: '重新指定位置' }).click();
  await expect(missing).toHaveCount(0);
});

test('去背到一半離開會先問', rule('LEAVE-01'), async ({ yuyu }) => {
  await yuyu.create('海邊.mp4');
  await yuyu.selectClip(0);
  await yuyu.button('去背').click();
  await yuyu.button('開始去背').click();
  const job = yuyu.page.locator('.job');
  await expect(job).toBeVisible();
  await yuyu.button('回到我的影片').click();
  await yuyu.button('繼續做').click();
  await expect(job).toBeVisible();
  await yuyu.button('回到我的影片').click();
  await yuyu.button('取消並離開').click();
  await expect(yuyu.button('新影片')).toBeVisible();
});

test('打開 1.0.0 存的專案，畫面和 1.0.0 一樣', rule('FILE-05'), async ({ open, folder }) => {
  const project = JSON.parse(readFileSync(join(MEDIA, '1.0.0_字幕有陰影.json'), 'utf8')) as Project;
  for (const m of Object.values(project.media)) m.location = join(MEDIA, m.name);
  mkdirSync(join(folder, 'projects', project.id), { recursive: true });
  writeFileSync(join(folder, 'projects', project.id, 'project.json'), JSON.stringify(project));
  const yuyu = await open();
  await openFirst(yuyu, 1);
  // Windows 沒有 1.0.0，不會自動相信舊專案裡的位置，要使用者重新指定。
  if (process.platform === 'win32') {
    await yuyu.willPick('海邊.mp4');
    await yuyu.button('重新指定位置').click();
    await expect(yuyu.page.locator('.missing')).toBeHidden();
  }
  await yuyu.seekAndDraw(1);
  // 字幕是白字，出現了才代表影片和字幕都畫好了。
  await expect.poll(async () => (await yuyu.areaOf(255, 255, 255, 5)).right).toBeGreaterThan(0);
  // 1.0.0 沒有 Windows 版，兩個系統畫字的粗細又不同，所以 Windows 用自己的基準圖：2.0.0 截的，和 Mac 的圖核對過，只有字的邊緣不同。
  const baseline = process.platform === 'win32' ? '1-0-0-字幕有陰影-windows.png' : '1-0-0-字幕有陰影.png';
  expect(await yuyu.picture()).toMatchSnapshot(baseline, { threshold: 0.1, maxDiffPixelRatio: 0.001 });
});
