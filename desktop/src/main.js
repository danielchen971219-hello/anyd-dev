'use strict';

const { execFile } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {
  app,
  BrowserWindow,
  Menu,
  Notification,
  dialog,
  ipcMain,
  nativeTheme,
  protocol,
  screen,
  session,
  shell,
} = require('electron');
const { FsBridge } = require('./fs-bridge');
const { buildAppMenu, buildPreviewMenu } = require('./menu');
const { LocalDesktopBridge, parseWorkspaceArg } = require('./local-rpc');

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
let localBridge = null;
let activeWorkspace = null;
let pendingCliWorkspace = parseWorkspaceArg(process.argv);
const pdfBuffers = new Map();
let savedTheme = null;
const THEME_BG = { dark: '#080c14', light: '#eef3f9' };
function resolveWindowBg(theme) {
  if (theme === 'dark') return THEME_BG.dark;
  if (theme === 'light') return THEME_BG.light;
  return nativeTheme.shouldUseDarkColors ? THEME_BG.dark : THEME_BG.light;
}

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
    if (saved.theme === 'dark' || saved.theme === 'light') {
      out.theme = saved.theme;
      savedTheme = saved.theme;
    }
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
    const json = JSON.stringify({ ...bounds, maximized, ...(savedTheme ? { theme: savedTheme } : {}) }, null, 2);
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

async function renderHtmlToPdf(html, options = {}) {
  const id = crypto.randomUUID();
  pdfBuffers.set(id, String(html || ''));
  let pdfWin = null;
  try {
    pdfWin = new BrowserWindow({
      show: false,
      width: 1200,
      height: 900,
      backgroundColor: '#ffffff',
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });
    await pdfWin.loadURL(`anyd://pdf/${id}`);
    await pdfWin.webContents.executeJavaScript(`(async () => {
      if (document.fonts && document.fonts.ready) { try { await document.fonts.ready; } catch {} }
      const imgs = [...document.images];
      if (imgs.length) {
        await Promise.all(imgs.map((img) => img.complete ? null : new Promise((r) => {
          img.addEventListener('load', r, { once: true });
          img.addEventListener('error', r, { once: true });
          setTimeout(r, 3000);
        })));
      }
      return true;
    })()`).catch(() => {});
    const pdfBytes = await pdfWin.webContents.printToPDF({
      printBackground: true,
      preferCSSPageSize: true,
      pageSize: options && options.pageSize ? String(options.pageSize) : 'A4',
      landscape: !!(options && options.landscape),
    });
    return { ok: true, data: { bytes: new Uint8Array(pdfBytes) } };
  } catch (err) {
    return { ok: false, error: { name: err?.name || 'Error', message: err?.message || 'PDF 静默渲染失败' } };
  } finally {
    if (pdfWin && !pdfWin.isDestroyed()) {
      try { pdfWin.destroy(); } catch {}
    }
    pdfBuffers.delete(id);
  }
}

async function queryRendererState() {
  if (!mainWindow || mainWindow.isDestroyed()) return { connected: false, status: 'no-window' };
  try {
    const res = await mainWindow.webContents.executeJavaScript(
      'window.__ANYD_DESKTOP_HOST__ && typeof window.__ANYD_DESKTOP_HOST__.getState === "function" ? window.__ANYD_DESKTOP_HOST__.getState() : { connected: false, status: "loading" }',
    );
    return res || { connected: false, status: 'unknown' };
  } catch {
    return { connected: false, status: 'loading' };
  }
}

async function requestOpenWorkspaceFromHost({ path: dirPath, force = false }) {
  if (!fsBridge) return { ok: false, statusCode: 503, error: '文件桥尚未就绪' };
  let resolved;
  try {
    resolved = await fsp.realpath(path.resolve(dirPath));
  } catch {
    return { ok: false, statusCode: 400, error: `工作文件夹不存在：${dirPath}` };
  }
  if (localBridge && localBridge.workspacePath) {
    try {
      const curReal = await fsp.realpath(localBridge.workspacePath);
      const same = process.platform === 'win32' ? curReal.toLowerCase() === resolved.toLowerCase() : curReal === resolved;
      if (same) {
        return { ok: true, statusCode: 200, alreadyConnected: true, workspacePath: localBridge.workspacePath, workspaceName: localBridge.workspaceName };
      }
    } catch {}
  }
  if (!mainWindow || mainWindow.isDestroyed()) {
    pendingCliWorkspace = resolved;
    mainWindow = createWindow();
    return { ok: true, statusCode: 200, opening: true, workspacePath: resolved };
  }
  const st = await queryRendererState();
  if (st.busy || (st.dirty && !force)) {
    return {
      ok: false,
      statusCode: 409,
      code: 'WORKSPACE_BUSY',
      error: st.busy
        ? '当前工作文件夹正在执行导入或分析任务，暂不自动切换，请完成后重试'
        : '当前工作文件夹有尚未保存的改动，暂不自动切换，请先保存或完成后重试',
      state: st,
    };
  }
  const reg = await fsBridge.registerRoot(resolved);
  const switchRes = await mainWindow.webContents.executeJavaScript(
    `window.__ANYD_DESKTOP_HOST__ && typeof window.__ANYD_DESKTOP_HOST__.openWorkspace === "function"
      ? window.__ANYD_DESKTOP_HOST__.openWorkspace(${JSON.stringify({ rootId: reg.rootId, name: reg.name, force: !!force })})
      : { ok: false, error: "工作台尚未初始化完成，请稍后重试" }`,
  );
  if (!switchRes || !switchRes.ok) {
    return { ok: false, statusCode: switchRes?.code === 'WORKSPACE_BUSY' ? 409 : 500, ...(switchRes || { error: '切换工作文件夹失败' }) };
  }
  return { ok: true, statusCode: 200, switched: true, workspacePath: resolved, workspaceName: reg.name };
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
  ipcMain.handle('fs:revealFile', (_e, rootId, rel) => fsBridge.revealFile(rootId, rel));
  ipcMain.handle('fs:openFile', (_e, rootId, rel) => fsBridge.openFile(rootId, rel));
  ipcMain.handle('desktop:setActiveWorkspace', async (_e, info) => {
    activeWorkspace = info || null;
    if (localBridge) {
      let dirPath = null;
      if (info && info.rootId && fsBridge) {
        try { dirPath = await fsBridge.getRootPath(info.rootId, info.rel || []); } catch {}
      }
      await localBridge.setActiveWorkspace(dirPath, info?.name || null);
    }
    return { ok: true, data: true };
  });
  ipcMain.handle('desktop:getPendingWorkspace', async () => {
    if (!pendingCliWorkspace || !fsBridge) return { ok: true, data: null };
    const target = pendingCliWorkspace;
    pendingCliWorkspace = null;
    try {
      const reg = await fsBridge.registerRoot(target);
      return { ok: true, data: { rootId: reg.rootId, name: reg.name } };
    } catch {
      return { ok: true, data: null };
    }
  });
  ipcMain.handle('desktop:setTheme', (event, theme) => {
    savedTheme = theme === 'dark' ? 'dark' : theme === 'light' ? 'light' : null;
    const win = BrowserWindow.fromWebContents(event.sender) || mainWindow;
    if (win && !win.isDestroyed()) {
      win.setBackgroundColor(resolveWindowBg(savedTheme));
      scheduleSaveWindowState(win);
    }
    return { ok: true, data: savedTheme || 'auto' };
  });
  ipcMain.handle('desktop:printPdf', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender) || mainWindow;
    return exportWindowPdf(win, 'AnyD_页面导出.pdf');
  });
  ipcMain.handle('desktop:renderHtmlToPdf', (_event, html, opts) => renderHtmlToPdf(html, opts));

  // EU EPREL 密钥存储（仅写入本机 userData 0600，绝不进入共享工作文件夹）与免 CORS 主进程直连
  const eprelSecretFile = () => path.join(app.getPath('userData'), 'eprel-secret.json');
  const readEprelKey = async () => {
    try {
      const raw = JSON.parse(await fsp.readFile(eprelSecretFile(), 'utf-8'));
      return typeof raw.apiKey === 'string' ? raw.apiKey.trim() : '';
    } catch {
      return '';
    }
  };
  ipcMain.handle('desktop:eprelHasKey', async () => {
    const k = await readEprelKey();
    return { ok: true, data: Boolean(k) };
  });
  ipcMain.handle('desktop:eprelSaveKey', async (_event, apiKey) => {
    const clean = String(apiKey || '').trim();
    if (!clean) return { ok: false, error: { name: 'InvalidError', message: 'API Key 不能为空' } };
    const fp = eprelSecretFile();
    await fsp.mkdir(path.dirname(fp), { recursive: true });
    await fsp.writeFile(fp, JSON.stringify({ apiKey: clean, updatedAt: new Date().toISOString() }, null, 2), { encoding: 'utf-8', mode: 0o600 });
    try { await fsp.chmod(fp, 0o600); } catch {}
    return { ok: true, data: true };
  });
  ipcMain.handle('desktop:eprelClearKey', async () => {
    await fsp.rm(eprelSecretFile(), { force: true }).catch(() => {});
    return { ok: true, data: true };
  });
  ipcMain.handle('desktop:eprelFetch', async (_event, params) => {
    const key = await readEprelKey();
    if (!key) {
      return { ok: false, error: { name: 'AuthError', message: '尚未配置欧盟 EPREL API Key，请在「导入 EPREL / 盯盘规则」中粘贴保存' } };
    }
    const p = params && typeof params === 'object' ? params : {};
    const qs = new URLSearchParams();
    qs.set('_limit', String(Math.max(1, Math.min(100, Number(p.limit) || 50))));
    qs.set('_page', String(Math.max(1, Number(p.page) || 1)));
    if (p.supplierOrTrademark) qs.set('supplierOrTrademark', String(p.supplierOrTrademark).trim());
    if (p.energyClass) qs.set('energyClass', String(p.energyClass).trim());
    const url = `https://eprel.ec.europa.eu/api/products/refrigeratingappliances2019?${qs.toString()}`;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 18000);
    try {
      const resp = await fetch(url, {
        method: 'GET',
        headers: { 'x-api-key': key, Accept: 'application/json' },
        signal: ctrl.signal,
      });
      clearTimeout(timer);
      if (!resp.ok) {
        const msg = resp.status === 401 || resp.status === 403
          ? 'EPREL API Key 无效或未通过授权（HTTP ' + resp.status + '）'
          : `EPREL 接口返回 HTTP ${resp.status}`;
        return { ok: false, error: { name: 'NetworkError', message: msg } };
      }
      const data = await resp.json();
      return { ok: true, data };
    } catch (err) {
      clearTimeout(timer);
      return { ok: false, error: { name: 'NetworkError', message: err?.name === 'AbortError' ? '连接欧盟 EPREL 超时（18s），请检查网络或改用官网导出 CSV 导入' : (err?.message || 'EPREL 请求失败') } };
    }
  });
  ipcMain.handle('desktop:notify', (_event, title, body) => {
    try {
      if (Notification && typeof Notification.isSupported === 'function' && Notification.isSupported()) {
        const n = new Notification({ title: String(title || 'AnyD 提示'), body: String(body || '') });
        n.on('click', () => {
          if (mainWindow && !mainWindow.isDestroyed()) {
            if (mainWindow.isMinimized()) mainWindow.restore();
            mainWindow.show();
            mainWindow.focus();
          }
        });
        n.show();
        return { ok: true, data: true };
      }
    } catch {}
    return { ok: true, data: false };
  });

  // 关注竞品网站双模合规抓取（HTTP 优先，SPA 降级隐藏窗口读取公开 DOM；遇人机验证/登录门控立即中止）
  const isPrivateHost = (hostname) => {
    const h = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
    if (!h || h === 'localhost' || h === '::1' || h === '0.0.0.0' || h.endsWith('.local') || h.endsWith('.internal')) return true;
    if (/^(127\.|10\.|192\.168\.|169\.254\.)/.test(h)) return true;
    if (/^172\.(1[6-9]|2\d|3[01])\./.test(h)) return true;
    return false;
  };
  const detectGate = (status, html) => {
    const sample = String(html || '').slice(0, 60000);
    const hasChallenge = /(cf-chl-|challenge-platform|cdn-cgi\/challenge|g-recaptcha|h-captcha|cf-turnstile|verify you are human|are you a robot|please verify you are a human|access denied.*akamai|datadome|perimeterx)/i.test(sample);
    if (hasChallenge) return '检测到人机验证 / 反爬门控，已自动停止；请点击外链手动打开或使用「粘贴源码摘取」';
    if (status === 401 || status === 403 || status === 429) return `站点返回访问限制（HTTP ${status}），请改用「粘贴源码摘取」或稍后再试`;
    return '';
  };
  const looksLikeSpaShell = (html) => {
    const s = String(html || '');
    if (/<script[^>]*type=["']application\/ld\+json["']/i.test(s)) return false;
    const textOnly = s.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    if (textOnly.length >= 900) return false;
    return /id=["'](__next|app|root|nuxt)["']|window\.__INITIAL_STATE__|application\/javascript/i.test(s) || textOnly.length < 320;
  };
  const renderSiteInHiddenWindow = async (targetUrl) => {
    const win = new BrowserWindow({
      show: false,
      width: 1280,
      height: 840,
      webPreferences: {
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        images: false,
      },
    });
    try {
      await Promise.race([
        win.loadURL(targetUrl, { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36' }),
        new Promise((_, rej) => setTimeout(() => rej(new Error('页面渲染超时（12s）')), 12000)),
      ]);
      // 给前端列表留短暂首屏渲染窗口，不模拟绕过点击
      await new Promise((r) => setTimeout(r, 1500));
      const html = await win.webContents.executeJavaScript('document.documentElement ? document.documentElement.outerHTML : ""', true);
      const finalUrl = win.webContents.getURL() || targetUrl;
      return { html: String(html || '').slice(0, 4 * 1024 * 1024), finalUrl };
    } finally {
      if (!win.isDestroyed()) win.destroy();
    }
  };
  ipcMain.handle('desktop:fetchSiteHtml', async (_event, rawUrl, opts) => {
    let parsed;
    try {
      parsed = new URL(String(rawUrl || '').trim());
    } catch {
      return { ok: false, error: { name: 'InvalidUrlError', message: '无效的网址格式（请以 https:// 开头）' } };
    }
    if (!['https:', 'http:'].includes(parsed.protocol) || isPrivateHost(parsed.hostname)) {
      return { ok: false, error: { name: 'SecurityError', message: '仅允许抓取公开的 http/https 外部站点地址' } };
    }
    const allowRender = opts?.allowRender !== false;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 15000);
    let httpHtml = '', status = 0, finalUrl = parsed.toString();
    try {
      const resp = await fetch(finalUrl, {
        method: 'GET',
        redirect: 'follow',
        headers: {
          'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-GB,de-DE;q=0.9,fr-FR;q=0.8,en;q=0.7',
        },
        signal: ctrl.signal,
      });
      clearTimeout(timer);
      status = resp.status;
      finalUrl = resp.url || finalUrl;
      const text = await resp.text();
      httpHtml = text.slice(0, 4 * 1024 * 1024);
      const gate = detectGate(status, httpHtml);
      if (gate) {
        return { ok: true, data: { blocked: true, reason: gate, status, finalUrl, mode: 'http', html: '' } };
      }
      if (status >= 400) {
        return { ok: false, error: { name: 'HttpError', message: `站点返回 HTTP ${status}` } };
      }
      if (allowRender && looksLikeSpaShell(httpHtml)) {
        try {
          const rendered = await renderSiteInHiddenWindow(finalUrl);
          const gate2 = detectGate(200, rendered.html);
          if (gate2) {
            return { ok: true, data: { blocked: true, reason: gate2, status: 200, finalUrl: rendered.finalUrl, mode: 'render', html: '' } };
          }
          return { ok: true, data: { blocked: false, status: 200, finalUrl: rendered.finalUrl, mode: 'render', html: rendered.html } };
        } catch {
          return { ok: true, data: { blocked: false, status, finalUrl, mode: 'http', html: httpHtml } };
        }
      }
      return { ok: true, data: { blocked: false, status, finalUrl, mode: 'http', html: httpHtml } };
    } catch (err) {
      clearTimeout(timer);
      return { ok: false, error: { name: 'NetworkError', message: err?.name === 'AbortError' ? '连接站点超时（15s），请检查网络或使用「粘贴源码摘取」' : (err?.message || '站点抓取失败') } };
    }
  });

  // agent-browser CLI 技能驱动（检测本机安装状态 + 独立隔离 session 驱动抓取 DOM & 无障碍快照）
  const AB_INSTALL_CMD = 'npm install -g agent-browser && agent-browser install';
  const execFileAsync = (bin, args, opts = {}) => new Promise((resolve, reject) => {
    const extraPath = [
      path.join(os.homedir(), '.local', 'bin'),
      path.join(os.homedir(), '.local', 'node', 'bin'),
      path.join(os.homedir(), '.npm-global', 'bin'),
      '/opt/homebrew/bin',
      '/usr/local/bin',
      process.env.PATH || '',
    ].filter(Boolean).join(path.delimiter);
    execFile(bin, args, {
      timeout: opts.timeout || 20000,
      maxBuffer: opts.maxBuffer || 8 * 1024 * 1024,
      windowsHide: true,
      env: Object.assign({}, process.env, { PATH: extraPath }),
    }, (err, stdout, stderr) => {
      if (err) {
        err.stdout = String(stdout || '');
        err.stderr = String(stderr || '');
        reject(err);
      } else {
        resolve({ stdout: String(stdout || ''), stderr: String(stderr || '') });
      }
    });
  });
  let cachedAbBin = null;
  const detectAgentBrowser = async (force = false) => {
    if (!force && cachedAbBin && cachedAbBin.checkedAt && Date.now() - cachedAbBin.checkedAt < 60000) {
      return cachedAbBin;
    }
    const candidates = process.platform === 'win32'
      ? ['agent-browser.cmd', 'agent-browser.exe', 'agent-browser', path.join(process.env.APPDATA || '', 'npm', 'agent-browser.cmd')]
      : [
          'agent-browser',
          path.join(os.homedir(), '.local', 'bin', 'agent-browser'),
          path.join(os.homedir(), '.local', 'node', 'bin', 'agent-browser'),
          path.join(os.homedir(), '.npm-global', 'bin', 'agent-browser'),
          '/opt/homebrew/bin/agent-browser',
          '/usr/local/bin/agent-browser',
        ];
    for (const bin of candidates) {
      if (!bin) continue;
      if (path.isAbsolute(bin) && !fs.existsSync(bin)) continue;
      try {
        const { stdout } = await execFileAsync(bin, ['--version'], { timeout: 4000 });
        cachedAbBin = {
          available: true,
          binPath: bin,
          version: stdout.trim().slice(0, 60) || 'installed',
          installCmd: AB_INSTALL_CMD,
          checkedAt: Date.now(),
        };
        return cachedAbBin;
      } catch {}
    }
    cachedAbBin = {
      available: false,
      binPath: '',
      version: '',
      installCmd: AB_INSTALL_CMD,
      checkedAt: Date.now(),
    };
    return cachedAbBin;
  };
  ipcMain.handle('desktop:agentBrowserStatus', async (_event, force) => {
    const info = await detectAgentBrowser(Boolean(force));
    return { ok: true, data: { available: info.available, version: info.version, binPath: info.binPath, installCmd: info.installCmd } };
  });
  ipcMain.handle('desktop:agentBrowserFetch', async (_event, rawUrl) => {
    let parsed;
    try {
      parsed = new URL(String(rawUrl || '').trim());
    } catch {
      return { ok: false, error: { name: 'InvalidUrlError', message: '无效的网址格式（请以 https:// 开头）' } };
    }
    if (!['https:', 'http:'].includes(parsed.protocol) || isPrivateHost(parsed.hostname)) {
      return { ok: false, error: { name: 'SecurityError', message: '仅允许 agent-browser 抓取公开的 http/https 外部站点地址' } };
    }
    const info = await detectAgentBrowser(false);
    if (!info.available) {
      return { ok: false, error: { name: 'NotInstalledError', message: `本机未检测到 agent-browser CLI，请先运行：${AB_INSTALL_CMD}` } };
    }
    const sid = `anyd-npd-${crypto.randomBytes(4).toString('hex')}`;
    const bin = info.binPath;
    try {
      await execFileAsync(bin, ['--session', sid, 'open', parsed.toString()], { timeout: 25000 });
      await execFileAsync(bin, ['--session', sid, 'wait', '--load', 'networkidle'], { timeout: 9000 }).catch(() => {});
      let html = '';
      try {
        const ev = await execFileAsync(bin, ['--session', sid, 'eval', 'document.documentElement ? document.documentElement.outerHTML : ""'], { timeout: 10000 });
        const rawOut = ev.stdout.trim();
        try { html = String(JSON.parse(rawOut)); } catch { html = rawOut; }
      } catch {}
      html = html.slice(0, 4 * 1024 * 1024);
      const gate = detectGate(200, html);
      if (gate) {
        return { ok: true, data: { blocked: true, reason: gate, mode: 'agent-browser', finalUrl: parsed.toString(), html: '', snapshot: '' } };
      }
      let snapshot = '';
      try {
        const sn = await execFileAsync(bin, ['--session', sid, 'snapshot', '-c'], { timeout: 10000 });
        snapshot = sn.stdout.slice(0, 512 * 1024);
      } catch {}
      const gateSnap = detectGate(200, snapshot);
      if (gateSnap) {
        return { ok: true, data: { blocked: true, reason: gateSnap, mode: 'agent-browser', finalUrl: parsed.toString(), html: '', snapshot: '' } };
      }
      return { ok: true, data: { blocked: false, mode: 'agent-browser', finalUrl: parsed.toString(), html, snapshot } };
    } catch (err) {
      return { ok: false, error: { name: 'AgentBrowserError', message: (err?.stderr || err?.message || 'agent-browser 抓取失败').trim().slice(0, 220) } };
    } finally {
      await execFileAsync(bin, ['--session', sid, 'close'], { timeout: 5000 }).catch(() => {});
    }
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
    if (url.hostname === 'pdf') {
      const id = url.pathname.replace(/^\/+/, '');
      const html = pdfBuffers.get(id);
      if (html != null) {
        return new Response(html, {
          status: 200,
          headers: {
            'content-type': 'text/html; charset=utf-8',
            'cache-control': 'no-store',
          },
        });
      }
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
    backgroundColor: resolveWindowBg(st.theme),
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
      const pdfBytes = await window.__ANYD_DESKTOP__.renderHtmlToPdf('<!doctype html><html><body><h1>AnyD PDF Smoke</h1></body></html>', { pageSize: 'A4' });
      checks.pdfMagic = pdfBytes && pdfBytes.length > 100 && String.fromCharCode(...pdfBytes.slice(0, 5)) === '%PDF-';
      await window.__ANYD_DESKTOP__.eprelSaveKey('smoke-test-key');
      const hasK1 = await window.__ANYD_DESKTOP__.eprelHasKey();
      await window.__ANYD_DESKTOP__.eprelClearKey();
      const hasK2 = await window.__ANYD_DESKTOP__.eprelHasKey();
      checks.eprelKeyCycle = hasK1 === true && hasK2 === false;
      let ssrfBlocked = false;
      try { await window.__ANYD_DESKTOP__.fetchSiteHtml('http://127.0.0.1:4160/'); } catch { ssrfBlocked = true; }
      checks.siteFetchSsrfGuard = ssrfBlocked;
      const abSt = await window.__ANYD_DESKTOP__.agentBrowserStatus();
      checks.agentBrowserStatusOk = Boolean(abSt && typeof abSt.available === 'boolean' && typeof abSt.installCmd === 'string');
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
    if (!report.pdfMagic) failures.push('desktop renderHtmlToPdf failed');
    if (!report.eprelKeyCycle) failures.push('desktop eprel key storage cycle failed');
    if (!report.siteFetchSsrfGuard) failures.push('desktop fetchSiteHtml SSRF guard failed');
    if (!report.agentBrowserStatusOk) failures.push('desktop agentBrowserStatus IPC failed');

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

app.on('second-instance', (_event, argv) => {
  const ws = parseWorkspaceArg(argv);
  if (ws) {
    requestOpenWorkspaceFromHost({ path: ws, force: false }).catch(() => {});
  }
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
});

app.whenReady().then(async () => {
  if (process.platform === 'darwin' && !isSmokeMode && app.dock && fs.existsSync(ICON_PATH)) {
    app.dock.setIcon(ICON_PATH);
  }
  fsBridge = new FsBridge({
    stateFile: path.join(app.getPath('userData'), 'desktop-state.json'),
    dialog,
    shell,
    getWindow: () => mainWindow,
  });

  const macAppPath = process.platform === 'darwin' && app.isPackaged
    ? path.resolve(app.getPath('exe'), '../../..')
    : '';
  localBridge = new LocalDesktopBridge({
    version: app.getVersion(),
    executablePath: app.getPath('exe'),
    appPath: macAppPath,
    writeRuntime: !isSmokeMode,
    getState: queryRendererState,
    onWakeup: (source) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('desktop:wakeup', source || 'watch');
      }
    },
    onOpenWorkspace: (req) => requestOpenWorkspaceFromHost(req),
  });
  await localBridge.start().catch(() => {});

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
  if (localBridge) localBridge.stop().catch(() => {});
  if (fsBridge) fsBridge.cleanup().catch(() => {});
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' || isSmokeMode) {
    app.quit();
  }
});
