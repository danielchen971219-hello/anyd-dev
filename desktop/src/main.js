'use strict';

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {
  app,
  BrowserWindow,
  Menu,
  dialog,
  ipcMain,
  protocol,
  screen,
  session,
  shell,
} = require('electron');
const { FsBridge } = require('./fs-bridge');
const { buildAppMenu, buildPreviewMenu } = require('./menu');

const isSmokeMode = process.argv.includes('--smoke-test');

// 便携模式：打包版检测到程序同级存在 portable.flag 或 data/ 目录且可写时，将 userData 重定向到 ./data
function configurePortableUserData() {
  if (!app.isPackaged || isSmokeMode || process.platform === 'darwin') return;
  try {
    const exeDir = path.dirname(app.getPath('exe'));
    const flagPath = path.join(exeDir, 'portable.flag');
    const dataDir = path.join(exeDir, 'data');
    if (fs.existsSync(flagPath) || fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
      fs.accessSync(dataDir, fs.constants.W_OK);
      app.setPath('userData', dataDir);
    }
  } catch {
    // 目录不可写（如 Program Files）时自动回退到默认 %APPDATA%
  }
}

configurePortableUserData();

if (isSmokeMode) {
  const smokeUserData = fs.mkdtempSync(path.join(os.tmpdir(), 'anyd-smoke-ud-'));
  app.setPath('userData', smokeUserData);
}

// 必须在 app.whenReady() 之前注册自定义安全协议，确保固定 Origin 与完整 Secure Context
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'anyd',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
]);

if (!isSmokeMode) {
  const gotLock = app.requestSingleInstanceLock();
  if (!gotLock) {
    app.quit();
  }
}

const APP_HTML_PATH = path.join(__dirname, '..', 'app', 'anyd_app.html');
const ICON_PATH = path.join(__dirname, '..', 'build', 'icon.png');

let mainWindow = null;
let fsBridge = null;
let activeWorkspace = null;

function windowStatePath() {
  return path.join(app.getPath('userData'), 'window-state.json');
}

function loadWindowState() {
  const fallback = { width: 1440, height: 920, maximized: false };
  try {
    const saved = JSON.parse(fs.readFileSync(windowStatePath(), 'utf-8'));
    if (!saved || typeof saved !== 'object') return fallback;
    const width = Number.isFinite(saved.width) ? Math.max(1024, Math.round(saved.width)) : fallback.width;
    const height = Number.isFinite(saved.height) ? Math.max(680, Math.round(saved.height)) : fallback.height;
    const out = { width, height, maximized: !!saved.maximized };
    if (Number.isFinite(saved.x) && Number.isFinite(saved.y)) {
      const display = screen.getDisplayMatching({ x: saved.x, y: saved.y, width, height });
      const wa = display.workArea;
      const inBounds = saved.x >= wa.x - 120 && saved.x < wa.x + wa.width - 120
        && saved.y >= wa.y && saved.y < wa.y + wa.height - 80;
      if (inBounds) {
        out.x = Math.round(saved.x);
        out.y = Math.round(saved.y);
      }
    }
    return out;
  } catch {
    return fallback;
  }
}

let winStateTimer = null;
function saveWindowState(win, sync = true) {
  if (!win || win.isDestroyed() || isSmokeMode) return;
  try {
    const maximized = win.isMaximized();
    const bounds = maximized ? win.getNormalBounds() : win.getBounds();
    const file = windowStatePath();
    const json = JSON.stringify({ ...bounds, maximized }, null, 2);
    if (sync) {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, json, 'utf-8');
    } else {
      fsp.mkdir(path.dirname(file), { recursive: true })
        .then(() => fsp.writeFile(file, json, 'utf-8'))
        .catch(() => {});
    }
  } catch {}
}
function scheduleSaveWindowState(win) {
  clearTimeout(winStateTimer);
  winStateTimer = setTimeout(() => saveWindowState(win, false), 300);
}

async function exportWindowPdf(targetWin, suggestedName = 'AnyD_导出.pdf') {
  if (!targetWin || targetWin.isDestroyed()) return { ok: false, error: { name: 'InvalidStateError', message: '窗口不可用' } };
  const res = await dialog.showSaveDialog(targetWin, {
    title: '导出为 PDF',
    defaultPath: suggestedName,
    filters: [{ name: 'PDF 文档', extensions: ['pdf'] }],
  });
  if (res.canceled || !res.filePath) {
    return { ok: false, error: { name: 'AbortError', message: '已取消导出 PDF' } };
  }
  try {
    const pdfBytes = await targetWin.webContents.printToPDF({
      printBackground: true,
      preferCSSPageSize: true,
      pageSize: 'A4',
    });
    await fsp.writeFile(res.filePath, pdfBytes);
    return { ok: true, data: { filePath: res.filePath } };
  } catch (err) {
    dialog.showErrorBox('导出 PDF 失败', err.message || String(err));
    return { ok: false, error: { name: 'Error', message: err.message || String(err) } };
  }
}

async function openActiveWorkspace() {
  if (!activeWorkspace || !activeWorkspace.rootId || !fsBridge) {
    dialog.showMessageBox(mainWindow || undefined, {
      type: 'info',
      title: '尚未连接工作文件夹',
      message: '请先在工作台右上角选择一个工作文件夹。',
      buttons: ['确定'],
    });
    return;
  }
  await fsBridge.revealDir(activeWorkspace.rootId, activeWorkspace.rel || []);
}

function registerIpc() {
  ipcMain.handle('fs:pickDir', (_e, opts) => fsBridge.pickDirectory(opts));
  ipcMain.handle('fs:pickSaveFile', (_e, opts) => fsBridge.pickSaveFile(opts));
  ipcMain.handle('fs:saveDirKey', (_e, key, rootId, rel) => fsBridge.saveDirKey(key, rootId, rel));
  ipcMain.handle('fs:loadDirKey', (_e, key) => fsBridge.loadDirKey(key));
  ipcMain.handle('fs:getDirectoryHandle', (_e, rootId, rel, create) => fsBridge.getDirectoryHandle(rootId, rel, create));
  ipcMain.handle('fs:getFileHandle', (_e, rootId, rel, create) => fsBridge.getFileHandle(rootId, rel, create));
  ipcMain.handle('fs:listEntries', (_e, rootId, rel) => fsBridge.listEntries(rootId, rel));
  ipcMain.handle('fs:readFile', (_e, target) => fsBridge.readFile(target));
  ipcMain.handle('fs:writeOpen', (_e, target) => fsBridge.writeOpen(target));
  ipcMain.handle('fs:writeChunk', (_e, writeId, chunk) => fsBridge.writeChunk(writeId, chunk));
  ipcMain.handle('fs:writeCommit', (_e, writeId) => fsBridge.writeCommit(writeId));
  ipcMain.handle('fs:writeAbort', (_e, writeId) => fsBridge.writeAbort(writeId));
  ipcMain.handle('fs:removeEntry', (_e, rootId, rel, recursive) => fsBridge.removeEntry(rootId, rel, recursive));
  ipcMain.handle('fs:isSameEntry', (_e, a, b) => fsBridge.isSameEntry(a, b));
  ipcMain.handle('fs:checkAccess', (_e, target) => fsBridge.checkAccess(target));
  ipcMain.handle('fs:revealDir', (_e, rootId, rel) => fsBridge.revealDir(rootId, rel));
  ipcMain.handle('desktop:setActiveWorkspace', (_e, info) => {
    activeWorkspace = info || null;
    return { ok: true, data: true };
  });
  ipcMain.handle('desktop:printPdf', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender) || mainWindow;
    return exportWindowPdf(win, 'AnyD_页面导出.pdf');
  });
}

function registerProtocol() {
  protocol.handle('anyd', async (request) => {
    const url = new URL(request.url);
    if (url.hostname === 'app' && (url.pathname === '/' || url.pathname === '/index.html')) {
      const html = await fsp.readFile(APP_HTML_PATH);
      return new Response(html, {
        status: 200,
        headers: {
          'content-type': 'text/html; charset=utf-8',
          'cache-control': 'no-store',
        },
      });
    }
    return new Response('Not Found', { status: 404 });
  });
}

function createWindow() {
  const st = loadWindowState();
  const win = new BrowserWindow({
    width: st.width,
    height: st.height,
    x: st.x,
    y: st.y,
    minWidth: 1024,
    minHeight: 680,
    backgroundColor: '#f4f6fa',
    show: false,
    title: 'AnyD 多维数据分析工作台 · GfK',
    icon: fs.existsSync(ICON_PATH) ? ICON_PATH : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
      spellcheck: false,
    },
  });

  win.once('ready-to-show', () => {
    if (!isSmokeMode && !win.isDestroyed()) {
      if (st.maximized) win.maximize();
      win.show();
    }
  });

  win.on('resize', () => scheduleSaveWindowState(win));
  win.on('move', () => scheduleSaveWindowState(win));
  win.on('close', () => {
    clearTimeout(winStateTimer);
    saveWindowState(win, true);
  });
  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null;
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (!url || url === 'about:blank' || url.startsWith('blob:') || url.startsWith('anyd:')) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 1180,
          height: 840,
          minWidth: 800,
          minHeight: 600,
          title: 'AnyD 报告预览',
          icon: fs.existsSync(ICON_PATH) ? ICON_PATH : undefined,
          webPreferences: {
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
          },
        },
      };
    }
    if (/^https?:\/\//i.test(url)) {
      shell.openExternal(url).catch(() => {});
    }
    return { action: 'deny' };
  });

  win.webContents.on('did-create-window', (childWin) => {
    childWin.setMenu(buildPreviewMenu(childWin, exportWindowPdf));
  });

  win.webContents.on('will-prevent-unload', (event) => {
    const choice = dialog.showMessageBoxSync(win, {
      type: 'question',
      buttons: ['取消', '仍要退出'],
      defaultId: 0,
      cancelId: 0,
      title: '确认退出 AnyD',
      message: '当前有尚未保存的修改或正在执行的智小能任务，确定要退出吗？',
    });
    if (choice === 1) {
      event.preventDefault();
    }
  });

  win.loadURL('anyd://app/index.html');
  return win;
}

async function runSmokeTest(win) {
  const consoleErrors = [];
  win.webContents.on('console-message', (_e, level, message) => {
    if (level >= 3) consoleErrors.push(message);
  });
  win.webContents.on('render-process-gone', (_e, details) => {
    console.error('SMOKE_FAIL render-process-gone:', details);
    app.exit(1);
  });

  await new Promise((resolve) => win.webContents.once('did-finish-load', resolve));
  await win.webContents.executeJavaScript(`(async () => {
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) {
      if (window.AnyDVersion && window.AnyDBrowserRuntime && window.GFK4 && window.__ANYD_DESKTOP__) return true;
      await new Promise((r) => setTimeout(r, 100));
    }
    throw new Error('Timed out waiting for AnyD workbench boot');
  })()`);

  const smokeDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'anyd-smoke-ws-'));
  try {
    const reg = await fsBridge.registerRoot(smokeDir);
    const report = await win.webContents.executeJavaScript(`(async () => {
      const checks = {
        origin: location.origin,
        isDesktop: Boolean(window.__ANYD_DESKTOP__ && window.__ANYD_DESKTOP__.isDesktop),
        hasDirPicker: typeof window.showDirectoryPicker === 'function',
        hasSavePicker: typeof window.showSaveFilePicker === 'function',
        hasGfkShell: Boolean(window.__GFK_SHELL),
        hasExternalScripts: [...document.scripts].some((s) => Boolean(s.src)),
        hasLocks: Boolean(navigator.locks),
        hasSubtle: Boolean(crypto && crypto.subtle),
        hasCompression: typeof CompressionStream === 'function',
        appVersion: window.AnyDVersion ? window.AnyDVersion.app : null,
      };
      const dir = window.__ANYD_DESKTOP__.wrapRoot(${JSON.stringify(reg.rootId)}, ${JSON.stringify(reg.name)});
      await window.__ANYD_DESKTOP__.saveDirHandle('smoke-key', dir);
      const loaded = await window.__ANYD_DESKTOP__.loadDirHandle('smoke-key');
      checks.persistedReloaded = Boolean(loaded && await loaded.isSameEntry(dir));
      checks.permissionGranted = (await loaded.queryPermission({ mode: 'readwrite' })) === 'granted';

      const R = window.AnyDBrowserRuntime;
      const fsApi = new R.FolderFS(loaded);
      const project = new R.Project(fsApi);
      await project.init();
      await project.persistInitial();
      const next = await project.commit({ settings: { smoke: true } });
      checks.projectRevision = next.revision;
      return checks;
    })()`);

    const projectFile = path.join(smokeDir, 'AnyD数据', 'html-project.json');
    const diskProject = JSON.parse(await fsp.readFile(projectFile, 'utf-8'));

    const failures = [];
    if (consoleErrors.length) failures.push(`consoleErrors: ${consoleErrors.join('; ')}`);
    if (report.origin !== 'anyd://app') failures.push(`unexpected origin: ${report.origin}`);
    if (!report.isDesktop) failures.push('__ANYD_DESKTOP__.isDesktop is false');
    if (!report.hasDirPicker || !report.hasSavePicker) failures.push('missing FS pickers');
    if (!report.hasGfkShell || report.hasExternalScripts) failures.push('exportWithData preconditions failed');
    if (!report.hasLocks || !report.hasSubtle || !report.hasCompression) failures.push('missing secure-context APIs');
    if (report.appVersion !== app.getVersion()) failures.push(`version mismatch: ${report.appVersion} vs ${app.getVersion()}`);
    if (!report.persistedReloaded || !report.permissionGranted) failures.push('dir persistence/permission check failed');
    if (report.projectRevision !== 1 || diskProject.revision !== 1) failures.push('project commit check failed');

    console.log('SMOKE_RESULT_JSON:' + JSON.stringify({ ok: failures.length === 0, report, failures }));
    await fsBridge.cleanup();
    await fsp.rm(smokeDir, { recursive: true, force: true });
    app.exit(failures.length === 0 ? 0 : 1);
  } catch (err) {
    console.error('SMOKE_FAIL:', err);
    await fsp.rm(smokeDir, { recursive: true, force: true }).catch(() => {});
    app.exit(1);
  }
}

app.on('second-instance', () => {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.focus();
});

app.whenReady().then(() => {
  if (process.platform === 'darwin' && !isSmokeMode && app.dock && fs.existsSync(ICON_PATH)) {
    app.dock.setIcon(ICON_PATH);
  }
  fsBridge = new FsBridge({
    stateFile: path.join(app.getPath('userData'), 'desktop-state.json'),
    dialog,
    shell,
    getWindow: () => mainWindow,
  });

  registerProtocol();
  registerIpc();

  // 允许报告预览窗或降级下载触发原生保存对话框
  session.defaultSession.on('will-download', (_event, item) => {
    const suggested = item.getFilename();
    if (suggested) item.setSaveDialogOptions({ title: '保存文件', defaultPath: suggested });
  });

  const appMenu = buildAppMenu({
    getMainWindow: () => mainWindow,
    openActiveWorkspace,
    exportWindowPdf,
  });
  Menu.setApplicationMenu(appMenu);

  mainWindow = createWindow();
  if (isSmokeMode) {
    runSmokeTest(mainWindow);
  }
});

app.on('activate', () => {
  if (isSmokeMode) return;
  if (!mainWindow || mainWindow.isDestroyed()) {
    mainWindow = createWindow();
  } else {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
  }
});

app.on('before-quit', () => {
  if (fsBridge) fsBridge.cleanup().catch(() => {});
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' || isSmokeMode) {
    app.quit();
  }
});
