import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, rule, test } from './app.ts';

test('清單還在讀取時，「匯入備份」和「新影片」照樣能用', rule('PROJ-03'), async ({ yuyu }) => {
  await yuyu.create('海邊.mp4');
  await yuyu.slowDown('projects:list', 10_000);
  await yuyu.button('回到我的影片').click();
  const asked = await yuyu.asked();
  await yuyu.willPick();
  await yuyu.button('匯入備份').click();
  await expect.poll(() => yuyu.asked(), { timeout: 4000 }).toBe(asked + 1);
  await yuyu.button('新影片').click();
  await expect(yuyu.page.locator('.start')).toBeVisible({ timeout: 4000 });
  await yuyu.slowDown('projects:list', 0);
});

test('壞掉的專案只影響自己，看得到也刪得掉', rule('PROJ-04'), async ({ open, folder }) => {
  let yuyu = await open();
  await yuyu.create('海邊.mp4');
  const good = await yuyu.project();
  await yuyu.close();
  const root = join(folder, 'projects');
  expect(readdirSync(root)).toHaveLength(1);
  for (const [name, change] of [['時間不對', { modifiedAt: 123 }], ['內容有空的', { items: [null] }]] as const) {
    mkdirSync(join(root, name));
    writeFileSync(join(root, name, 'project.json'), JSON.stringify({ ...good, name, ...change }));
  }
  yuyu = await open();
  await expect(yuyu.page.locator('.card')).toHaveCount(3);
  for (const name of ['時間不對', '內容有空的']) {
    const card = yuyu.page.locator('.card', { hasText: name });
    await card.getByRole('button', { name: '更多' }).click();
    await expect(card.getByRole('button', { name: '刪除' })).toBeVisible();
    await yuyu.page.locator('h1').click();
  }
  await yuyu.page.locator('.card', { hasText: good.name }).locator('.cover').click();
  await expect(yuyu.clips).toHaveCount(1);
});

test('設定頁看得到版本，「看新版本」用瀏覽器打開下載頁，App 自己不連線', rule('PROJ-05'), async ({ yuyu }) => {
  await yuyu.home();
  await yuyu.button('設定').click();
  await expect(yuyu.page.getByRole('dialog')).toContainText(/\d+\.\d+\.\d+/);
  await yuyu.button('看新版本').click();
  await expect.poll(() => yuyu.opened()).toEqual(['https://github.com/beethoreven/yuyu-editor-app/releases']);
  expect(await yuyu.outside()).toEqual([]);
  // 下一個案例會接著用同一個 App。
  await yuyu.page.keyboard.press('Escape');
  await expect(yuyu.page.getByRole('dialog')).toBeHidden();
});
