# yuyu-editor-playwright（羽瑜影音的操作測試）

[English](#english)

用 Playwright 操作真正的羽瑜影音（Electron），像使用者一樣點按鈕、拖時間軸、打字，檢查看得到的結果和輸出的檔案。

## 專案報告

### 怎麼寫的
- 一條要驗收的規格對應一個編號，例如 `PLAY-02`，寫在測試的標籤上。
- 預期結果來自規格，不是程式現在的行為。基準圖只能刻意更新（`updateSnapshots: 'none'`）。
- 失敗不重試。每個案例都留操作紀錄和最後的畫面。
- 檢查輸出的影片用 `ffprobe`，不靠 App 自己的讀檔功能。

### 組成
| 位置 | 內容 |
|---|---|
| `app/main.mjs` | 用測試的資料夾和對話框啟動 App，記下所有連到外面的嘗試 |
| `tests/app.ts` | 使用者做得到的動作，以及開關 App、錄操作紀錄 |
| `tests/*.spec.ts` | 案例：專案列表、播放、全部這樣擺、文字、字幕、專案檔、輸出、復原、隱私 |
| `media/` | 程式產生的影片、字幕檔，和 1.0.0 存的專案 |
| `baselines/` | 用 1.0.0 畫出來的基準圖。檔名有 `-windows` 的是 Windows 用的，1.0.0 沒有 Windows 版，所以用 2.0.0 截 |
| `build.ts` | 測試前建置 App，並把測的是哪一版記在 `tested.json` |
| [`test_plan.md`](test_plan.md) | 測試計畫：每一條規格用什麼確認，以及每個案例的步驟和預期結果 |
| `tools/` | 做規格對照表、確認測試真的抓得到錯 |

同一個 App 會連續跑好幾個案例，每個案例都開一個全新的專案；要測「關掉再開」的案例才自己重新啟動。

## 架設 SOP

### 需要的工具
| 工具 | 版本 |
|---|---|
| Node.js | 見 `.nvmrc` |
| FFmpeg（用到其中的 `ffprobe`） | 任何近期版本 |
| `yuyu-editor-app` | 放在隔壁的資料夾，已經 `npm install`。每次測試前會自動重新建置介面 |

### 執行
```bash
npm install
```
```bash
npm test
```
只跑一個案例：
```bash
npx playwright test -g @PLAY-02
```
看報告；點進案例再點 Trace，可以一步一步回放：
```bash
npm run report
```
跑完之後產生規格對照表 `test_report.md`（不進版控）：
```bash
node tools/test_report.mjs
```
確認測試真的抓得到錯：複製一份 App，一次改壞一個地方，看對應的案例會不會失敗。
```bash
node tools/break_check.mjs
```

| 環境變數 | 用途 |
|---|---|
| `APP_DIR` | 要測的 App 在哪裡，預設 `../yuyu-editor-app` |
| `WORKERS` | 同時開幾個 App，預設 2 |
| `BUILT` | 設成 1 就不重新建置，直接測 `APP_DIR` 現有的 |

測試時會跳出 App 視窗，不用去動它。

---

## English

End-to-end tests that drive the real yuyu-editor app (Electron) with Playwright, the way a user would, and check what is visible and the files it exports.

### Project Report
Each accepted requirement has an id such as `PLAY-02`, attached to its test as a tag. Expected results come from the requirements, not from current behaviour, so baselines are never updated automatically (Windows has its own, taken with 2.0.0, because 1.0.0 had no Windows build) and failures are not retried. Every test keeps a trace and a final screenshot. Exported videos are inspected with `ffprobe`.

`app/main.mjs` starts the app with a test folder and fake dialogs and records every outgoing connection; `tests/app.ts` holds the user actions; `media/` has generated clips, captions and a project saved by 1.0.0; `test_plan.md` lists how every requirement is checked.

### Setup Guide
Requires the Node.js version in `.nvmrc`, FFmpeg, and `yuyu-editor-app` in the neighbouring folder, with its dependencies installed (its interface is rebuilt before every run).

```bash
npm install
```
```bash
npm test
```
```bash
npm run report
```
After a run, `node tools/test_report.mjs` maps every requirement to its result, and `node tools/break_check.mjs` breaks a copy of the app on purpose to confirm the tests notice.

Set `APP_DIR` to test another copy of the app and `WORKERS` to change how many run at once (default 2).
