import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests',
  globalSetup: './build.ts',
  // 只是保險：電腦很忙時，輸出和重開 App 都會慢好幾倍。該多快的案例自己會量。
  timeout: 300_000,
  expect: { timeout: 8000 },
  // 每一份各開一個 App，太多會搶顯示晶片，播放和輸出就不準。
  workers: Number(process.env.WORKERS ?? 2),
  fullyParallel: true,
  // 失敗就是失敗，不重試，也不允許留下只跑一個案例的設定。
  retries: 0,
  forbidOnly: true,
  // 基準圖只能刻意更新，不會自動把現在的畫面當成正確答案。
  updateSnapshots: 'none',
  snapshotPathTemplate: 'baselines/{arg}{ext}',
  reporter: [['list'], ['html', { open: 'never' }], ['json', { outputFile: 'results.json' }]],
});
