// 故意弄壞：複製一份 App，一次改壞一個地方，對應的案例必須因此失敗。
// 用法：在這個 repo 執行 node tools/break_check.mjs [第幾項 ...]，不寫就全部做。原本的程式不會被動到。
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..', '..');
const [app, tests] = ['yuyu-editor-app', 'yuyu-editor-playwright'].map((d) => join(root, d));

/** why 是失敗訊息裡要出現的字，確認是因為這個原因失敗，不是別的地方剛好出錯。 */
const BREAKS = [
  { what: '跳到結尾之後繼續播放', file: 'src/ui/actions.ts', from: 'e.player?.pause(); e.player?.seek(totalDuration(e.project)); };', to: 'const on = e.player?.isPlaying; e.player?.pause(); e.player?.seek(totalDuration(e.project)); if (on) void e.player?.play(); };', cases: ['PLAY-02', 'PLAY-03', 'PLAY-04'], why: /播放|0:09\.0/ },
  { what: '「全部這樣擺」不清其他片段的關鍵影格', file: 'src/core/timeline.ts', from: '...framing }, keyframes: [] }', to: '...framing } }', cases: ['FRAME-03'], why: /toEqual/ },
  { what: '字幕的框又把陰影算進去', file: 'src/engine/text.ts', from: 'width: canvas.width - shadow * 2, height: canvas.height - shadow * 2', to: 'width: canvas.width, height: canvas.height', cases: ['TEXT-04', 'FILE-05'], why: /字幕的|pixels/ },
  { what: '拖字幕時只移動那一句', file: 'src/ui/Preview.tsx', from: "if (group) e.edit((p) => editCaptionTrack(p, group.id, { position: pointOf(t, { x: box.width / width, y: box.height / height }, group.anchor) }), 'move');", to: "if (group) e.edit((p) => ({ ...p, tracks: [...p.tracks.filter((x) => x.id !== 'solo'), { ...group, id: 'solo', position: pointOf(t, { x: box.width / width, y: box.height / height }, group.anchor) }], items: p.items.map((i) => (i.id === item!.id ? { ...i, track: 'solo' } : i)) }) as Project, 'move');", cases: ['CAP-03'], why: /同一組|\.lane\.caption/ },
  { what: '匯出時把所有組都寫進去', file: 'src/ui/actions.ts', from: 'formatSrt(captions(e).filter(', to: "formatSrt((e.project.items.filter((i) => i.type === 'caption') as CaptionItem[]).filter(", cases: ['CAP-04'], why: /toEqual/ },
  { what: '最後一次修改 10 秒後才儲存', file: 'src/core/autosave.ts', from: 'private delay = 400', to: 'private delay = 10_000', cases: ['FILE-02'], why: /\.clip|\.lane\.text|\.cover/ },
  { what: '啟動時多連一次外面的網站', file: 'electron/main.mjs', from: '  await session.defaultSession.setProxy(NOWHERE);\n', to: "  await session.defaultSession.setProxy(NOWHERE);\n  net.fetch('https://example.invalid/').catch(() => {});\n", cases: ['PRIV-01'], why: /toEqual/ },
  { what: '讀清單時擋住其他按鈕', file: 'src/ui/Home.tsx', from: 'onError(undefined); void refresh(); return', to: 'onError(undefined); void run(refresh); return', cases: ['PROJ-03'], why: /toBe\(expected\)/ },
  { what: '拿掉視訊通話連線的限制', file: 'electron/main.mjs', from: "  webContents.setWebRTCIPHandlingPolicy('disable_non_proxied_udp');\n", to: '', cases: ['PRIV-02'], why: /toEqual/ },
  { what: '視窗一被蓋住就當成縮到最小', file: 'electron/main.mjs', from: "send('yuyu-editor:hidden', win.isMinimized())", to: "send('yuyu-editor:hidden', event === 'hide' || win.isMinimized())", cases: ['PLAY-06'], why: /5 秒的畫面|影片的畫面出來了/ },
];

const wanted = process.argv.slice(2).map(Number);
const copy = mkdtempSync(join(tmpdir(), 'yuyu-editor-break-'));
let bad = 0;
try {
  for (const name of execFileSync('git', ['-C', app, 'ls-files', '-z', '--cached', '--others', '--exclude-standard', 'src', 'electron', 'public', 'index.html', 'package.json', 'tsconfig.json', 'vite.config.ts'], { encoding: 'utf8' }).split('\0').filter(Boolean)) if (existsSync(join(app, name))) cpSync(join(app, name), join(copy, name), { recursive: true });
  symlinkSync(join(app, 'node_modules'), join(copy, 'node_modules'));
  for (const [i, b] of BREAKS.entries()) {
    if (wanted.length && !wanted.includes(i + 1)) continue;
    const path = join(copy, b.file);
    const good = readFileSync(path, 'utf8');
    if (good.split(b.from).length !== 2) { console.log(`❌ ${i + 1}. ${b.what}：找不到要改的程式，App 改過了，這一項要更新`); bad++; continue; }
    writeFileSync(path, good.replace(b.from, () => b.to));
    execFileSync('npx', ['vite', 'build', '--logLevel', 'error'], { cwd: copy, stdio: 'inherit' });
    const out = join(copy, `results_${i}.json`);
    spawnSync('npx', ['playwright', 'test', '-g', b.cases.map((c) => `@${c}\\b`).join('|'), '--reporter=json', '--workers=1', `--output=${join(copy, 'output')}`], { cwd: tests, env: { ...process.env, BUILT: '1', APP_DIR: copy, PLAYWRIGHT_JSON_OUTPUT_NAME: out }, stdio: 'ignore' });
    writeFileSync(path, good);
    const specs = [];
    (function walk(list) { for (const s of list) { specs.push(...(s.specs ?? [])); walk(s.suites ?? []); } })(JSON.parse(readFileSync(out, 'utf8')).suites);
    for (const id of b.cases) {
      const mine = specs.filter((s) => s.tags.includes(id));
      const errors = mine.flatMap((s) => s.tests.flatMap((t) => t.results.flatMap((r) => r.errors.map((e) => e.message.replaceAll(/\u001b\[[\d;]*m/g, '')))));
      const caught = errors.find((e) => b.why.test(e));
      if (!caught) bad++;
      console.log(`${caught ? '✅' : '❌'} ${i + 1}. ${b.what} → ${id} ${caught ? '有抓到' : errors.length ? '失敗了，但不是因為這個原因' : '沒有失敗，案例寫得不夠好'}：${(caught ?? errors[0] ?? '').split('\n').filter((l) => l.trim()).slice(0, 4).join(' ｜ ').slice(0, 220)}`);
    }
  }
} finally { rmSync(copy, { recursive: true, force: true }); }
process.exitCode = bad ? 1 : 0;
