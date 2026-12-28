// 用測試的資料夾和對話框啟動羽瑜影音，並記下所有連到外面的嘗試。
import { app, ipcMain } from 'electron';
import { Socket } from 'node:net';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const { APP_DIR, TEST_DIR } = process.env;
app.setPath('userData', join(TEST_DIR, 'profile'));
// 固定成一倍，截圖在每台電腦上才一樣大。
app.commandLine.appendSwitch('force-device-scale-factor', '1');
// Windows 的基準圖用標準色域，不跟著每台螢幕的色彩設定走。Mac 的基準圖是照螢幕的色域截的，不能改。
if (process.platform === 'win32') app.commandLine.appendSwitch('force-color-profile', 'srgb');

/** 測試從外面改這裡：picks 是下一次選檔案時要選的，slow 讓某個動作慢幾毫秒，asked 是跳出過幾次選檔案的視窗，opened 是要用瀏覽器打開的網址。 */
const control = (globalThis.control = { picks: [], slow: {}, asked: 0, outside: [], opened: [] });
const handle = ipcMain.handle.bind(ipcMain);
ipcMain.handle = (channel, run) => handle(channel, async (event, name, ...rest) => { if (control.slow[name]) await wait(control.slow[name]); return run(event, name, ...rest); });
const connect = Socket.prototype.connect;
Socket.prototype.connect = function (...args) {
  const to = Array.isArray(args[0]) ? args[0][0] : args[0];
  // 本機的管線是 Electron 自己各個程序之間在用的。
  if (!to?.path) control.outside.push(`${to?.host ?? 'localhost'}:${to?.port ?? to}`);
  return connect.apply(this, args);
};

const { start } = await import(pathToFileURL(join(APP_DIR, 'electron/main.mjs')).href);
start({
  root: join(TEST_DIR, 'projects'), exportDir: join(TEST_DIR, 'exports'), size: { width: 1360, height: 860 },
  dialogs: {
    showOpenDialog: async () => { control.asked++; return { canceled: !control.picks.length, filePaths: control.picks }; },
    showSaveDialog: async ({ defaultPath }) => ({ canceled: false, filePath: defaultPath }),
    showMessageBox: async () => ({ response: 1 }),
  },
  // App 自己會擋下連到外面的請求，擋下的都算是嘗試連外。同一種事件只有最後掛上的有效，這裡不能再掛一次。
  onBlocked: (url) => { if (!url.startsWith('chrome-extension:')) control.outside.push(url); },
  openLink: async (url) => { control.opened.push(url); },
}).catch((e) => { console.error(e); app.exit(1); });
