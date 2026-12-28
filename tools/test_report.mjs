// 把測試計畫的每一條規格和 Playwright 的結果對在一起，寫成 test_report.md。
// 用法：先跑 npm test，再執行 node tools/test_report.mjs
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { versionOf } from '../build.ts';

const here = join(import.meta.dirname, '..');
const root = join(here, '..'); // 要測的各個 repo 跟這個 repo 並排
const plan = readFileSync(join(here, 'test_plan.md'), 'utf8');
const { suites, stats } = JSON.parse(readFileSync(join(here, 'results.json'), 'utf8'));

const rules = [...plan.matchAll(/^\| ([A-Z]+-\d+) \| (.*) \| (第一批|第二批|已有|人看|實機) \|$/gm)].map(([, id, text, how]) => ({ id, text, how }));
const specs = [];
(function walk(list) { for (const s of list) { specs.push(...(s.specs ?? [])); walk(s.suites ?? []); } })(suites);

const runs = new Map();
const lost = [];
for (const s of specs) {
  const ids = s.tags.filter((t) => rules.some((r) => r.id === t));
  if (!ids.length) lost.push(s.title);
  const [result] = s.tests.map((t) => t.results.at(-1));
  const state = !result || result.status === 'skipped' ? '跳過' : result.status === 'passed' && s.ok ? '通過' : '失敗';
  const why = [...new Set((result?.errors ?? []).map((e) => e.message.replaceAll(/\u001b\[[\d;]*m/g, '').split('\n').filter((l) => l.trim()).slice(0, 2).join(' ').slice(0, 160)))];
  for (const id of ids) runs.set(id, [...(runs.get(id) ?? []), { title: s.title, state, why }]);
}

// 一條規格有好幾個測試時，要全部通過才算通過。
const stateOf = ({ id, how }) => {
  const mine = runs.get(id);
  if (mine) return ['失敗', '跳過', '通過'].find((x) => mine.some((r) => r.state === x));
  return { 第一批: '還沒寫', 第二批: '還沒寫', 已有: '只有舊測試', 人看: '要人看', 實機: '要實機測' }[how];
};
const MARK = { 通過: '✅ 通過', 失敗: '❌ 失敗', 跳過: '⚠️ 跳過', 還沒寫: '⬜ 還沒寫', 只有舊測試: '🔹 只有舊測試', 要人看: '👀 要人看', 要實機測: '📱 要實機測' };
const rows = rules.map((r) => ({ ...r, state: stateOf(r) }));
const count = (x) => rows.filter((r) => r.state === x).length;
// 報告寫的是測試當時的那一版，不是現在的。測完又改過的話，結果就不算數。
const tested = JSON.parse(readFileSync(join(here, 'tested.json'), 'utf8'));
const git = (...a) => spawnSync('git', ['-C', here, ...a], { encoding: 'utf8' });
// 這個 repo 的計畫、工具和說明改了，不影響測試的結果。
const TESTS = ['--', '.', ':!test_plan.md', ':!tools', ':!README.md', ':!.gitignore'];
const testsChanged = (commit) => git('diff', '--quiet', commit, ...TESTS).status !== 0 || git('ls-files', '--others', '--exclude-standard', ...TESTS).stdout !== '';
const stale = Object.keys(tested).filter((d) => (d === basename(here) && !tested[d].changes ? testsChanged(tested[d].commit) : JSON.stringify(tested[d]) !== JSON.stringify(versionOf(join(root, d)))));
const show = ({ commit, changes }) => commit + (changes ? `（加上還沒提交的修改 ${changes}）` : '');
// 主要的那一部分（tested.json 的第一個）有 package.json 就寫出版本號。
const main = join(root, Object.keys(tested)[0], 'package.json');
const version = existsSync(main) ? ` ${JSON.parse(readFileSync(main, 'utf8')).version}` : '';
const title = plan.match(/^# (.+?)\s*測試計畫/m)?.[1] ?? basename(here).replace(/-playwright$/, '');
const failed = rows.filter((r) => r.state === '失敗' || r.state === '跳過');

writeFileSync(join(here, 'test_report.md'), `# ${title}${version} 規格對照表

- 執行時間：${new Date(stats.startTime).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', hour12: false })}，花了 ${Math.round(stats.duration / 1000)} 秒
${Object.entries(tested).map(([d, v]) => `- ${d}：${show(v)}`).join('\n')}
${stale.length ? `- ⚠️ **測完之後 ${stale.join('、')} 又改過，這份結果不算數，要重跑。**\n` : ''}- 每個案例的操作紀錄和畫面：在這個資料夾執行 \`npm run report\`

| 狀態 | 條數 |
|---|---|
${Object.keys(MARK).filter(count).map((k) => `| ${MARK[k]} | ${count(k)} |`).join('\n')}
| 全部 | ${rows.length} |

只有「通過」才算驗收過，其他都不算。
${failed.length ? `\n## 沒通過的\n\n${failed.map((r) => `- **${r.id}** ${r.text}\n${runs.get(r.id).filter((x) => x.state !== '通過').map((x) => `  - ${x.title}：${x.why.join('；') || x.state}`).join('\n')}`).join('\n')}\n` : ''}${lost.length ? `\n## 測試沒有對應到計畫\n\n${lost.map((t) => `- ${t}`).join('\n')}\n` : ''}
## 每一條規格

| 編號 | 規格 | 結果 | 測試 |
|---|---|---|---|
${rows.map((r) => `| ${r.id} | ${r.text} | ${MARK[r.state]} | ${(runs.get(r.id) ?? []).map((x) => x.title).join('、')} |`).join('\n')}
`);
console.log(Object.keys(MARK).filter(count).map((k) => `${k} ${count(k)}`).join('　'), `　全部 ${rows.length}`);
if (lost.length) console.log('沒有對應到計畫的測試：', lost.join('、'));
if (stale.length) console.log(`測完之後 ${stale.join('、')} 又改過，要重跑`);
process.exitCode = failed.length || lost.length || stale.length ? 1 : 0;
