import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';

/** 這份程式現在的樣子：提交編號，加上還沒提交的修改的指紋。 */
export function versionOf(dir: string): { commit: string; changes: string } {
  const git = (...a: string[]) => execFileSync('git', ['-C', dir, ...a], { encoding: 'utf8', maxBuffer: 1 << 28 });
  const added = git('ls-files', '-z', '--others', '--exclude-standard').split('\0').filter(Boolean);
  const all = createHash('sha256').update(git('diff', 'HEAD', '--binary'));
  for (const f of added) all.update(f).update(readFileSync(join(dir, f)));
  return { commit: git('rev-parse', '--short', 'HEAD').trim(), changes: git('status', '--porcelain').trim() ? all.digest('hex').slice(0, 12) : '' };
}

/** 測試跑的是建置好的介面，每次都先重新建置，才不會拿舊的來測。測的是哪一版記在 tested.json。 */
export default function build(): void {
  if (process.env.BUILT) return;
  const app = resolve(import.meta.dirname, process.env.APP_DIR ?? '../yuyu-editor-app');
  const before = versionOf(app);
  execFileSync('npx', ['vite', 'build', '--logLevel', 'error'], { cwd: app, stdio: 'inherit', shell: process.platform === 'win32' });
  const here = import.meta.dirname;
  writeFileSync(join(here, 'tested.json'), JSON.stringify({ [basename(app)]: before, [basename(here)]: versionOf(here) }, null, 2) + '\n');
}
