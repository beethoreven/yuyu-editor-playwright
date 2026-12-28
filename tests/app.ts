import { type ElectronApplication, type Locator, type Page, type TestInfo, _electron, test as base, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const HERE = join(import.meta.dirname, '..');
export const APP_DIR = resolve(HERE, process.env.APP_DIR ?? '../yuyu-editor-app');
const ELECTRON = createRequire(join(APP_DIR, 'package.json'))('electron') as string;
const WINDOWS = process.platform === 'win32';
export const MEDIA = join(HERE, 'media');
const absolute = (file: string) => resolve(MEDIA, file);

declare global { var previewFrame: number | undefined; var control: { picks: string[]; slow: Record<string, number>; asked: number; outside: string[]; opened: string[] } }

/** 記下預覽最後畫的是影片的第幾秒。只在旁邊看，不改變 App 做的事。 */
function watchPreview(): void {
  const draw = WebGL2RenderingContext.prototype.texImage2D as (...a: unknown[]) => void;
  WebGL2RenderingContext.prototype.texImage2D = function (this: WebGL2RenderingContext, ...args: unknown[]) {
    const image = args.at(-1);
    if (image instanceof VideoFrame && (this.canvas as HTMLCanvasElement).closest?.('.screen')) globalThis.previewFrame = image.timestamp / 1e6;
    draw.apply(this, args);
  };
}

/** 開著的羽瑜影音。方法都是使用者做得到的動作，或看得到的東西。 */
export class Yuyu {
  private constructor(readonly app: ElectronApplication, readonly page: Page, readonly dir: string) {}

  static async launch(dir: string): Promise<Yuyu> {
    mkdirSync(join(dir, 'exports'), { recursive: true });
    const app = await _electron.launch({ executablePath: ELECTRON, args: [join(HERE, 'app/main.mjs')], env: { ...process.env as Record<string, string>, APP_DIR, TEST_DIR: dir, YUYU_EDITOR_TEST: '1' } });
    const page = await app.firstWindow();
    // 同時開好幾個視窗時，每一個都當成使用中的視窗。
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true });
    await page.getByRole('button', { name: '新影片' }).waitFor();
    await page.addInitScript(watchPreview);
    // 先開始錄再重新載入，樣式和字型才會一起錄進去，回放時看起來和 App 一樣。
    await page.context().tracing.start({ screenshots: true, snapshots: true, sources: true });
    await page.reload();
    await page.getByRole('button', { name: '新影片' }).waitFor();
    return new Yuyu(app, page, dir);
  }

  button(name: string): Locator { return this.page.getByRole('button', { name, exact: true }); }
  /** 下一次跳出選檔案的視窗時，選這些檔案。 */
  async willPick(...files: string[]): Promise<void> { await this.app.evaluate((_, list) => { globalThis.control.picks = list; }, files.map(absolute)); }

  /** 開一個全新的專案，放進這些影片。 */
  async create(...files: string[]): Promise<void> {
    await this.home();
    await this.button('新影片').click();
    await this.willPick(...files);
    await this.page.getByRole('button', { name: '加入影片或照片' }).first().click();
    await expect(this.clips).toHaveCount(files.length);
    // 影片還在讀的時候預覽是全黑的，先等畫面出來，後面記下的畫面才是對的。
    await expect.poll(() => this.black(), { message: '影片的畫面出來了' }).toBe(false);
  }
  async home(): Promise<void> {
    const back = this.button('回到我的影片');
    if (await back.isVisible()) await back.click();
    await this.button('新影片').waitFor();
  }

  get clips(): Locator { return this.page.locator('.clip'); }
  /** 選取框，也就是選到的東西在預覽上的範圍。 */
  get box(): Locator { return this.page.locator('.box'); }
  get message(): Locator { return this.page.locator('.toast'); }
  get captionLanes(): Locator { return this.page.locator('.lane.caption'); }
  get groups(): Locator { return this.page.locator('.group-tab'); }

  async time(): Promise<number> { return seconds(await this.page.locator('.time b').innerText()); }
  /** 時間軸的長度，由畫面上的片段算出來。 */
  async length(): Promise<number> { return this.page.evaluate(() => Math.max(...[...document.querySelectorAll('.clip')].map((c) => (c as HTMLElement).offsetLeft + (c as HTMLElement).offsetWidth)) / 60); }
  /** 拖時間軸到這一秒。 */
  async seek(to: number): Promise<void> {
    await this.page.locator('.scroll').evaluate((el, s) => { el.scrollLeft = s * 60; }, to);
    await expect.poll(async () => Math.abs((await this.time()) - to)).toBeLessThan(0.11);
  }
  /**
   * 拖時間軸到這一秒，等預覽真的畫出影片的這一格。要記下畫面時用這個：影片要解碼，電腦慢的時候，剛移過去看到的還是原來那一格，
   * 而且連續幾張都相同。只能用在影片從頭放、沒有變速的地方，時間軸的時間才等於影片裡的時間。
   */
  async seekAndDraw(to: number): Promise<void> {
    await this.seek(to);
    await expect.poll(async () => Math.abs((await this.page.evaluate(() => globalThis.previewFrame) ?? Infinity) - to), { message: `預覽畫出影片的第 ${to} 秒` }).toBeLessThan(0.11);
  }
  /** 點時間軸的空白處，取消選取。 */
  async deselect(): Promise<void> { await this.page.locator('.content').dispatchEvent('click'); await expect(this.box).toBeHidden(); }
  async closePanel(): Promise<void> { const done = this.button('完成'); if (await done.isVisible()) await done.click(); }
  async selectClip(index: number): Promise<void> { await this.closePanel(); const clip = this.clips.nth(index); if (!/\bon\b/.test((await clip.getAttribute('class'))!)) await clip.click({ position: { x: Math.min(30, (await clip.boundingBox())!.width / 2), y: 25 } }); await expect(this.clips.nth(index)).toHaveClass(/\bon\b/); }

  async drag(from: Locator, dx: number, dy: number): Promise<void> {
    const r = (await from.boundingBox())!;
    const [x, y] = [r.x + r.width / 2, r.y + r.height / 2];
    await this.page.mouse.move(x, y);
    await this.page.mouse.down();
    await this.page.mouse.move(x + dx, y + dy, { steps: 10 });
    await this.page.mouse.up();
  }
  /** 在滑桿的某個位置按下去，0 是最左邊，1 是最右邊。 */
  async slide(label: string, at: number): Promise<void> {
    const slider = this.page.getByRole('slider', { name: label, exact: true });
    await slider.scrollIntoViewIfNeeded();
    const r = (await slider.boundingBox())!;
    await slider.click({ position: { x: Math.min(r.width - 1, Math.max(1, r.width * at)), y: r.height / 2 } });
  }
  async color(label: string, name: string): Promise<void> { await this.page.getByRole('group', { name: label, exact: true }).getByRole('button', { name, exact: true }).click(); }
  /** 樣式面板上每一項現在的值：滑桿看數字，顏色看選了哪一個。 */
  async controls(): Promise<Record<string, string>> {
    return this.page.locator('.panel').evaluate((panel) => ({
      ...Object.fromEntries([...panel.querySelectorAll('.slider')].map((s) => [s.querySelector('.slider-label')!.textContent!, s.querySelector('output')!.textContent!])),
      ...Object.fromEntries([...panel.querySelectorAll('.colors')].map((c) => [c.getAttribute('aria-label')!, c.querySelector('.on')?.getAttribute('aria-label') ?? '其他'])),
    }));
  }

  async addText(text: string): Promise<void> {
    await this.deselect();
    await this.button('文字').click();
    await this.page.getByRole('textbox', { name: '文字內容' }).fill(text);
  }
  /** 從字幕面板匯入。已經有字幕時會跳出詢問，由呼叫的人回答。 */
  async importCaptions(...files: string[]): Promise<void> {
    await this.closePanel();
    await this.deselect();
    await this.button('字幕').click();
    const listen = this.button('聽寫').or(this.page.locator('.steps button').first()).first();
    await listen.click();
    await this.willPick(...files);
    await this.button('匯入 SRT').click();
    // 讀檔要一點時間。等清單或詢問出現，下一步才不會按到還沒更新的畫面。
    await this.page.locator('.caption-list li, dialog[open]').first().waitFor();
  }
  /** 字幕清單上看得到的時間和文字。 */
  async captionList(): Promise<string[]> {
    return this.page.locator('.caption-list li').evaluateAll((rows) => rows.map((r) => `${r.querySelector('.caption-time')!.textContent} ${(r.querySelector('textarea') as HTMLTextAreaElement).value}`));
  }

  /** 預覽畫面，不含選取框和坐標。 */
  async picture(): Promise<Buffer> {
    await this.page.mouse.move(2, 2);
    const style = '.box, .coords, .toast { visibility: hidden !important; } .screen canvas { border-radius: 0 !important; }';
    let last = await this.page.locator('.screen canvas').screenshot({ style });
    // 畫面是非同步畫的，連續兩張相同才算畫好。
    for (let i = 0; i < 20; i++) {
      await this.page.waitForTimeout(80);
      const next = await this.page.locator('.screen canvas').screenshot({ style });
      if (next.equals(last)) return next;
      last = next;
    }
    throw new Error('預覽畫面一直在變');
  }
  /** 預覽是不是全黑。最外圈會混到背景的顏色，不看。 */
  async black(): Promise<boolean> {
    return this.page.evaluate(async (data) => {
      const image = await createImageBitmap(new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))]));
      const pen = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
      pen.drawImage(image, 0, 0);
      return pen.getImageData(4, 4, image.width - 8, image.height - 8).data.every((v, i) => i % 4 === 3 || v === 0);
    }, (await this.picture()).toString('base64'));
  }
  /** 預覽上某個顏色佔的範圍，單位是畫面上的像素。 */
  async areaOf(r: number, g: number, b: number, tolerance = 40): Promise<{ left: number; top: number; right: number; bottom: number }> {
    return this.page.evaluate(async ([data, r, g, b, tolerance]) => {
      const image = await createImageBitmap(new Blob([Uint8Array.from(atob(data as string), (c) => c.charCodeAt(0))]));
      const pen = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
      pen.drawImage(image, 0, 0);
      const { data: p, width } = pen.getImageData(0, 0, image.width, image.height);
      const out = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
      for (let i = 0; i < p.length; i += 4) {
        if (Math.max(Math.abs(p[i] - (r as number)), Math.abs(p[i + 1] - (g as number)), Math.abs(p[i + 2] - (b as number))) > (tolerance as number)) continue;
        const [x, y] = [(i / 4) % width, Math.floor(i / 4 / width)];
        out.left = Math.min(out.left, x); out.right = Math.max(out.right, x); out.top = Math.min(out.top, y); out.bottom = Math.max(out.bottom, y);
      }
      return out;
    }, [(await this.picture()).toString('base64'), r, g, b, tolerance] as const);
  }
  /** 專案檔的內容。專案檔是公開的格式，裡面寫的就是使用者的成果。 */
  async project(): Promise<Project> {
    await this.page.evaluate(() => (window as unknown as { yuyuEditorFlush(): Promise<unknown> }).yuyuEditorFlush());
    const root = join(this.dir, 'projects');
    const all = readdirSync(root).map((id) => JSON.parse(readFileSync(join(root, id, 'project.json'), 'utf8')) as Project);
    return all.sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt))[0];
  }
  /** 播放鍵旁邊的復原，按一次。 */
  async undo(): Promise<void> { await this.page.locator('.transport').getByRole('button', { name: '復原', exact: true }).click(); }
  /** 選取框的中心在預覽上的位置。 */
  async center(): Promise<{ x: number; y: number }> {
    const [box, screen] = [(await this.box.boundingBox())!, (await this.page.locator('.screen').boundingBox())!];
    return { x: box.x + box.width / 2 - screen.x, y: box.y + box.height / 2 - screen.y };
  }
  exported(ending: string): string[] { return readdirSync(join(this.dir, 'exports')).filter((f) => f.endsWith(ending)).map((f) => join(this.dir, 'exports', f)); }
  /** 每個新專案的預設檔名都一樣，先清掉前一個案例輸出的，才不會互相蓋掉。 */
  clearExports(): void { for (const f of this.exported('')) rmSync(f); }
  /** 直接砍掉程式，像當機或斷電，不給它存檔的機會。 */
  async kill(): Promise<void> {
    const gone = this.app.waitForEvent('close');
    const main = this.app.process();
    // Windows 上這個程序只是外層，App 在它底下，要連底下的一起強制結束，不然 App 會繼續開著。
    if (WINDOWS) execFileSync('taskkill', ['/PID', String(main.pid), '/T', '/F'], { stdio: 'ignore' }); else main.kill('SIGKILL');
    await gone;
  }
  /** 讓 App 的某個動作變慢，模擬很慢的磁碟或手機。0 是恢復正常。 */
  async slowDown(action: string, ms: number): Promise<void> { await this.app.evaluate((_, [a, t]) => { globalThis.control.slow[a] = t; }, [action, ms] as const); }
  /**
   * 視窗被別的視窗蓋住又露出來時，Mac 會通知「隱藏」，卻不一定會再通知「顯示」。
   * 真的拿視窗來蓋，有時有、有時沒有，所以直接重演只有「隱藏」的那一種。
   */
  async coverAndReveal(): Promise<void> { await this.app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].emit('hide'); }); }
  /** 跳出過幾次選檔案的視窗。 */
  asked(): Promise<number> { return this.app.evaluate(() => globalThis.control.asked); }
  outside(): Promise<string[]> { return this.app.evaluate(() => globalThis.control.outside); }
  /** 要用瀏覽器打開的網址。 */
  opened(): Promise<string[]> { return this.app.evaluate(() => globalThis.control.opened); }
  async close(): Promise<void> { await this.app.close(); }
}

interface Transform { x: number; y: number; scale: number; rotation: number; opacity: number; flip: boolean }
export interface Project {
  id: string; name: string; modifiedAt: string;
  media: Record<string, { name: string; location: string }>;
  clips: { id: string; transform: Transform; keyframes: unknown[]; in: number; out: number }[];
  items: { id: string; type: string; text?: string }[];
  tracks: unknown[];
}
export const seconds = (clock: string): number => clock.trim().split(':').map(Number).reduce((a, b) => a * 60 + b, 0);

/** 錄下操作過程，結束時連同最後的畫面附在報告裡。 */
async function record(yuyu: Yuyu, info: TestInfo, run: () => Promise<void>): Promise<void> {
  const { tracing } = yuyu.page.context();
  await tracing.startChunk();
  try { await run(); } finally {
    const trace = info.outputPath('trace.zip');
    try {
      await info.attach('最後的畫面', { body: await yuyu.page.screenshot(), contentType: 'image/png' });
      await tracing.stopChunk({ path: trace });
      await info.attach('trace', { path: trace, contentType: 'application/zip' });
    } catch (e) { if (info.status === info.expectedStatus) throw e; }
  }
}
const temporary = () => mkdtempSync(join(tmpdir(), 'yuyu-editor-playwright-'));

interface Fixtures {
  /** 一個開好的 App，和其他案例共用；每個案例自己開新專案。 */
  yuyu: Yuyu;
  /** 這個案例專用的資料夾，要自己開關 App 的案例用。 */
  folder: string;
  /** 用專用的資料夾開 App，可以重複開。 */
  open: () => Promise<Yuyu>;
}
export const test = base.extend<Fixtures, { shared: Yuyu }>({
  shared: [async ({}, use) => {
    const dir = temporary();
    const yuyu = await Yuyu.launch(dir);
    await use(yuyu);
    await yuyu.close();
    rmSync(dir, { recursive: true, force: true });
  }, { scope: 'worker' }],
  yuyu: async ({ shared }, use, info) => { await record(shared, info, () => use(shared)); },
  folder: async ({}, use) => { const dir = temporary(); await use(dir); rmSync(dir, { recursive: true, force: true }); },
  open: async ({ folder }, use, info) => {
    const opened: Yuyu[] = [];
    await use(async () => {
      const yuyu = await Yuyu.launch(folder);
      opened.push(yuyu);
      const close = yuyu.close.bind(yuyu);
      let done = false;
      const kill = yuyu.kill.bind(yuyu);
      yuyu.kill = async () => { done = true; await kill(); };
      yuyu.close = async () => {
        if (done) return;
        done = true;
        const n = opened.indexOf(yuyu) + 1;
        await info.attach(`第 ${n} 次開啟的最後畫面`, { body: await yuyu.page.screenshot(), contentType: 'image/png' });
        const path = info.outputPath(`trace-${n}.zip`);
        await yuyu.page.context().tracing.stop({ path });
        await info.attach('trace', { path, contentType: 'application/zip' });
        await close();
      };
      return yuyu;
    });
    for (const y of opened) await y.close().catch(() => {});
  },
});
export { expect };

/** 案例的標題和編號。編號對應測試計畫。 */
export const rule = (id: string) => ({ tag: `@${id}` });
