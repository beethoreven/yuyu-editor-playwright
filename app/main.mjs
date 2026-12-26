// 用測試的資料夾和對話框啟動羽瑜影音，並記下所有連到外面的嘗試。
import { app, session } from 'electron';
import { Socket } from 'node:net';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const { APP_DIR, TEST_DIR } = process.env;
app.setPath('userData', join(TEST_DIR, 'profile'));
// 固定成一倍，截圖在每台電腦上才一樣大。
app.commandLine.appendSwitch('force-device-scale-factor', '1');

/** 測試從外面改這裡：picks 是下一次選檔案時要選的。 */
const control = (globalThis.control = { picks: [], outside: [] });
const LOCAL = /^(app|file|blob|data|devtools|chrome-extension):/;
app.whenReady().then(() => session.defaultSession.webRequest.onBeforeRequest(({ url }, done) => { if (!LOCAL.test(url)) control.outside.push(url); done({}); }));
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
    showOpenDialog: async () => ({ canceled: !control.picks.length, filePaths: control.picks }),
    showSaveDialog: async ({ defaultPath }) => ({ canceled: false, filePath: defaultPath }),
    showMessageBox: async () => ({ response: 1 }),
  },
}).catch((e) => { console.error(e); app.exit(1); });
