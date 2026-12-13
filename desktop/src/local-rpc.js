'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

const MAX_BODY_BYTES = 1024 * 1024;

function defaultRuntimeFile() {
  return path.join(os.homedir(), '.anyd', 'desktop-runtime.json');
}

function timingSafeEqualStr(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const ab = Buffer.from(a, 'utf-8');
  const bb = Buffer.from(b, 'utf-8');
  if (ab.length !== bb.length) return false;
  return crypto.timingSafeEqual(ab, bb);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        req.destroy();
        reject(Object.assign(new Error('请求体过大'), { statusCode: 413 }));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf-8').trim();
      if (!text) return resolve({});
      try {
        resolve(JSON.parse(text));
      } catch {
        reject(Object.assign(new Error('JSON 格式无效'), { statusCode: 400 }));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(body),
  });
  res.end(body);
}

function parseWorkspaceArg(argv) {
  const list = Array.isArray(argv) ? argv : [];
  for (let i = 0; i < list.length; i++) {
    const arg = String(list[i] || '');
    if (arg === '--workspace' && i + 1 < list.length) {
      const next = String(list[i + 1] || '').trim();
      if (next && !next.startsWith('--')) return path.resolve(next);
    } else if (arg.startsWith('--workspace=')) {
      const val = arg.slice('--workspace='.length).trim();
      if (val) return path.resolve(val);
    }
  }
  return null;
}

class LocalDesktopBridge {
  constructor(opts = {}) {
    this.runtimeFile = opts.runtimeFile || defaultRuntimeFile();
    this.writeRuntime = opts.writeRuntime !== false;
    this.version = String(opts.version || '5.1.0');
    this.protocolMajor = 4;
    this.platform = opts.platform || process.platform;
    this.executablePath = opts.executablePath || process.execPath;
    this.appPath = opts.appPath || '';
    this.getState = opts.getState || (async () => ({ connected: false, status: 'idle' }));
    this.onWakeup = opts.onWakeup || (() => {});
    this.onOpenWorkspace = opts.onOpenWorkspace || (async () => ({ ok: false, statusCode: 501, error: '未接入工作区切换' }));
    this.token = crypto.randomBytes(32).toString('hex');
    this.server = null;
    this.port = 0;
    this.workspacePath = null;
    this.workspaceName = null;
    this.watchers = [];
    this.watchTimer = null;
  }

  get rpcUrl() {
    return this.port ? `http://127.0.0.1:${this.port}` : null;
  }

  _authorized(req) {
    const hdr = String(req.headers.authorization || '');
    if (!hdr.startsWith('Bearer ')) return false;
    return timingSafeEqualStr(hdr.slice(7).trim(), this.token);
  }

  async _handleRequest(req, res) {
    if (!this._authorized(req)) {
      return sendJson(res, 401, { ok: false, error: 'Unauthorized' });
    }
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    try {
      if (req.method === 'GET' && url.pathname === '/health') {
        const rendererState = await Promise.resolve(this.getState()).catch(() => ({ connected: false, status: 'unknown' }));
        return sendJson(res, 200, {
          ok: true,
          pid: process.pid,
          version: this.version,
          protocolMajor: this.protocolMajor,
          platform: this.platform,
          workspacePath: this.workspacePath,
          workspaceName: this.workspaceName,
          rendererState,
        });
      }
      if (req.method === 'POST' && url.pathname === '/wakeup') {
        this.onWakeup('rpc');
        return sendJson(res, 200, { ok: true, woken: true });
      }
      if (req.method === 'POST' && url.pathname === '/workspace/open') {
        const body = await readJsonBody(req);
        const dirPath = typeof body.path === 'string' ? body.path.trim() : '';
        if (!dirPath) return sendJson(res, 400, { ok: false, error: '缺少工作文件夹路径 path' });
        const result = await this.onOpenWorkspace({ path: path.resolve(dirPath), force: !!body.force });
        const status = result && Number.isInteger(result.statusCode)
          ? result.statusCode
          : (result && result.ok ? 200 : 409);
        return sendJson(res, status, result || { ok: false, error: '切换失败' });
      }
      return sendJson(res, 404, { ok: false, error: 'Not Found' });
    } catch (err) {
      const code = Number.isInteger(err?.statusCode) ? err.statusCode : 500;
      return sendJson(res, code, { ok: false, error: err?.message || String(err) });
    }
  }

  async start() {
    if (this.server) return { port: this.port, rpcUrl: this.rpcUrl, token: this.token };
    this.server = http.createServer((req, res) => {
      this._handleRequest(req, res).catch((err) => {
        if (!res.headersSent) sendJson(res, 500, { ok: false, error: err?.message || String(err) });
      });
    });
    await new Promise((resolve, reject) => {
      this.server.once('error', reject);
      this.server.listen(0, '127.0.0.1', () => {
        this.server.removeListener('error', reject);
        const addr = this.server.address();
        this.port = addr && typeof addr === 'object' ? addr.port : 0;
        resolve();
      });
    });
    await this.writeRuntimeInfo();
    return { port: this.port, rpcUrl: this.rpcUrl, token: this.token };
  }

  async writeRuntimeInfo() {
    if (!this.writeRuntime || !this.port) return;
    const payload = {
      pid: process.pid,
      version: this.version,
      protocolMajor: this.protocolMajor,
      platform: this.platform,
      executablePath: this.executablePath,
      appPath: this.appPath || undefined,
      rpcUrl: this.rpcUrl,
      token: this.token,
      workspacePath: this.workspacePath,
      workspaceName: this.workspaceName,
      updatedAt: new Date().toISOString(),
    };
    const dir = path.dirname(this.runtimeFile);
    await fsp.mkdir(dir, { recursive: true });
    const tmp = `${this.runtimeFile}.${process.pid}.tmp`;
    await fsp.writeFile(tmp, JSON.stringify(payload, null, 2), { encoding: 'utf-8', mode: 0o600 });
    await fsp.rename(tmp, this.runtimeFile);
    if (process.platform !== 'win32') {
      await fsp.chmod(this.runtimeFile, 0o600).catch(() => {});
    }
  }

  _stopWatchers() {
    clearTimeout(this.watchTimer);
    this.watchTimer = null;
    for (const w of this.watchers) {
      try { w.close(); } catch {}
    }
    this.watchers = [];
  }

  _triggerWatchWakeup() {
    clearTimeout(this.watchTimer);
    this.watchTimer = setTimeout(() => {
      this.watchTimer = null;
      this.onWakeup('fs-watch');
    }, 45);
  }

  setActiveWorkspace(dirPath, name) {
    this.workspacePath = dirPath ? path.resolve(dirPath) : null;
    this.workspaceName = name || (this.workspacePath ? path.basename(this.workspacePath) : null);
    this._stopWatchers();
    if (this.workspacePath) {
      const linkDir = path.join(this.workspacePath, 'AnyD联动');
      const cmdDir = path.join(linkDir, 'html-commands');
      const tryWatch = (target, onEvent) => {
        try {
          if (!fs.existsSync(target)) return null;
          const w = fs.watch(target, { persistent: false }, onEvent);
          w.on('error', () => {});
          this.watchers.push(w);
          return w;
        } catch {
          return null;
        }
      };
      const attachCmdWatcher = () => tryWatch(cmdDir, (_ev, fname) => {
        if (!fname || String(fname).endsWith('.json')) this._triggerWatchWakeup();
      });
      if (!attachCmdWatcher()) {
        tryWatch(linkDir, (_ev, fname) => {
          if (!fname || String(fname) === 'html-commands') {
            if (fs.existsSync(cmdDir) && this.watchers.length < 2) attachCmdWatcher();
            this._triggerWatchWakeup();
          }
        });
      }
    }
    return this.writeRuntimeInfo().catch(() => {});
  }

  async stop() {
    this._stopWatchers();
    if (this.server) {
      const srv = this.server;
      this.server = null;
      this.port = 0;
      await new Promise((resolve) => srv.close(() => resolve()));
    }
    if (this.writeRuntime) {
      try {
        const cur = JSON.parse(await fsp.readFile(this.runtimeFile, 'utf-8'));
        if (cur && cur.pid === process.pid) {
          await fsp.unlink(this.runtimeFile).catch(() => {});
        }
      } catch {}
    }
  }
}

module.exports = { LocalDesktopBridge, parseWorkspaceArg, defaultRuntimeFile };
