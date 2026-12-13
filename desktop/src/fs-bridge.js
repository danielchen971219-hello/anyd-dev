'use strict';

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');

const RETRY_CODES = new Set(['EBUSY', 'EPERM', 'EACCES', 'EAGAIN']);
const RETRY_DELAYS = [80, 200, 500, 1200];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function fsError(name, message, code) {
  const err = new Error(message);
  err.name = name;
  if (code) err.code = code;
  err._isFsErr = true;
  return err;
}

function mapError(err) {
  if (err && err._isFsErr) {
    return { name: err.name, code: err.code, message: err.message };
  }
  const code = err && err.code;
  const message = (err && err.message) || String(err);
  if (code === 'ENOENT') return { name: 'NotFoundError', code, message };
  if (code === 'EACCES' || code === 'EPERM') return { name: 'NotAllowedError', code, message };
  if (code === 'EBUSY' || code === 'EAGAIN') return { name: 'NoModificationAllowedError', code, message };
  if (code === 'EISDIR' || code === 'ENOTDIR') return { name: 'TypeMismatchError', code, message };
  return { name: (err && err.name) || 'Error', code, message };
}

function assertRel(rel) {
  if (!Array.isArray(rel)) throw fsError('TypeError', '相对路径格式不正确');
  for (const seg of rel) {
    if (typeof seg !== 'string' || !seg || seg === '.' || seg === '..' || /[\\/\0]/.test(seg)) {
      throw fsError('NotAllowedError', `非法路径段：${String(seg)}`);
    }
  }
}

function isInside(basePath, candidatePath, platform) {
  const b = platform === 'win32' ? basePath.toLowerCase() : basePath;
  const c = platform === 'win32' ? candidatePath.toLowerCase() : candidatePath;
  const rel = path.relative(b, c);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

async function renameWithRetry(src, dst) {
  for (let i = 0; ; i++) {
    try {
      await fsp.rename(src, dst);
      return;
    } catch (err) {
      if (i >= RETRY_DELAYS.length || !RETRY_CODES.has(err && err.code)) throw err;
      await sleep(RETRY_DELAYS[i]);
    }
  }
}

class FsBridge {
  constructor({ stateFile, dialog, shell, getWindow, platform = process.platform }) {
    this.stateFile = stateFile;
    this.dialog = dialog;
    this.shell = shell;
    this.getWindow = getWindow || (() => null);
    this.platform = platform;
    this.authorizedRoots = new Map();
    this.authorizedSaveFiles = new Map();
    this.openWrites = new Map();
  }

  async wrap(fn) {
    try {
      const data = await fn();
      return { ok: true, data };
    } catch (err) {
      return { ok: false, error: mapError(err) };
    }
  }

  async registerRoot(dirPath) {
    const resolved = path.resolve(dirPath);
    const st = await fsp.stat(resolved);
    if (!st.isDirectory()) throw fsError('TypeMismatchError', '所选路径不是文件夹');
    const realPath = await fsp.realpath(resolved);
    for (const [existingId, entry] of this.authorizedRoots.entries()) {
      const same = this.platform === 'win32'
        ? entry.realPath.toLowerCase() === realPath.toLowerCase()
        : entry.realPath === realPath;
      if (same) {
        return { rootId: existingId, name: path.basename(resolved) || resolved, path: resolved };
      }
    }
    const rootId = crypto.randomUUID();
    this.authorizedRoots.set(rootId, { path: resolved, realPath });
    return { rootId, name: path.basename(resolved) || resolved, path: resolved };
  }

  async resolveInRoot(rootId, rel = []) {
    const root = this.authorizedRoots.get(rootId);
    if (!root) throw fsError('NotAllowedError', '工作文件夹未授权或已失效，请重新选择');
    assertRel(rel);
    const target = path.resolve(root.path, ...rel);
    if (!isInside(root.path, target, this.platform)) {
      throw fsError('NotAllowedError', '目标路径超出工作文件夹范围');
    }
    // 校验最近已存在祖先的真实路径，防止符号链接逃逸出已授权目录
    let probe = target;
    while (true) {
      try {
        const realProbe = await fsp.realpath(probe);
        if (!isInside(root.realPath, realProbe, this.platform)) {
          throw fsError('NotAllowedError', '检测到指向工作文件夹外部的符号链接，已拒绝访问');
        }
        break;
      } catch (err) {
        if (err && err._isFsErr) throw err;
        const parent = path.dirname(probe);
        if (parent === probe) break;
        probe = parent;
      }
    }
    return target;
  }

  async resolveTarget(target) {
    if (target && typeof target.fileId === 'string') {
      const targetPath = this.authorizedSaveFiles.get(target.fileId);
      if (!targetPath) throw fsError('NotAllowedError', '保存目标句柄无效或已过期');
      return { targetPath, isSaveFile: true };
    }
    if (target && typeof target.rootId === 'string') {
      const targetPath = await this.resolveInRoot(target.rootId, target.rel || []);
      return { targetPath, isSaveFile: false };
    }
    throw fsError('NotAllowedError', '缺少有效的文件或目录句柄');
  }

  async _readState() {
    if (!this.stateFile) return { dirs: {} };
    try {
      const raw = await fsp.readFile(this.stateFile, 'utf-8');
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? { dirs: {}, ...parsed } : { dirs: {} };
    } catch {
      return { dirs: {} };
    }
  }

  async _writeState(state) {
    if (!this.stateFile) return;
    const dir = path.dirname(this.stateFile);
    await fsp.mkdir(dir, { recursive: true });
    const tmp = path.join(dir, `.state-${crypto.randomBytes(6).toString('hex')}.tmp`);
    const fh = await fsp.open(tmp, 'wx');
    try {
      await fh.writeFile(JSON.stringify(state, null, 2), 'utf-8');
      await fh.sync();
    } finally {
      await fh.close();
    }
    await renameWithRetry(tmp, this.stateFile);
  }

  async pickDirectory(opts = {}) {
    return this.wrap(async () => {
      let defaultPath;
      if (opts && opts.startIn && opts.startIn.rootId) {
        try {
          defaultPath = await this.resolveInRoot(opts.startIn.rootId, opts.startIn.rel || []);
        } catch {}
      }
      const res = await this.dialog.showOpenDialog(this.getWindow(), {
        title: '选择 AnyD 工作文件夹',
        defaultPath,
        properties: ['openDirectory', 'createDirectory'],
      });
      if (!res || res.canceled || !res.filePaths || !res.filePaths.length) {
        throw fsError('AbortError', '已取消选择文件夹');
      }
      const reg = await this.registerRoot(res.filePaths[0]);
      return { rootId: reg.rootId, name: reg.name };
    });
  }

  async pickSaveFile(opts = {}) {
    return this.wrap(async () => {
      let defaultPath = (opts && opts.suggestedName) || undefined;
      if (opts && opts.startIn && opts.startIn.rootId) {
        try {
          const baseDir = await this.resolveInRoot(opts.startIn.rootId, opts.startIn.rel || []);
          defaultPath = opts.suggestedName ? path.join(baseDir, opts.suggestedName) : baseDir;
        } catch {}
      }
      const dialogOpts = { title: '另存为', defaultPath };
      if (opts && Array.isArray(opts.filters) && opts.filters.length) {
        dialogOpts.filters = opts.filters;
      }
      const res = await this.dialog.showSaveDialog(this.getWindow(), dialogOpts);
      if (!res || res.canceled || !res.filePath) {
        throw fsError('AbortError', '已取消保存');
      }
      const resolved = path.resolve(res.filePath);
      const fileId = crypto.randomUUID();
      this.authorizedSaveFiles.set(fileId, resolved);
      return { fileId, name: path.basename(resolved) };
    });
  }

  async saveDirKey(key, rootId, rel = []) {
    return this.wrap(async () => {
      const dirPath = await this.resolveInRoot(rootId, rel);
      const state = await this._readState();
      state.dirs = state.dirs || {};
      state.dirs[String(key)] = dirPath;
      await this._writeState(state);
      return { saved: true };
    });
  }

  async loadDirKey(key) {
    return this.wrap(async () => {
      const state = await this._readState();
      const dirPath = state && state.dirs && state.dirs[String(key)];
      if (!dirPath || typeof dirPath !== 'string') return null;
      try {
        const st = await fsp.stat(dirPath);
        if (!st.isDirectory()) return null;
        await fsp.access(dirPath, fs.constants.R_OK | fs.constants.W_OK);
      } catch {
        return null;
      }
      const reg = await this.registerRoot(dirPath);
      return { rootId: reg.rootId, name: reg.name };
    });
  }

  async getDirectoryHandle(rootId, rel, create = false) {
    return this.wrap(async () => {
      const target = await this.resolveInRoot(rootId, rel);
      if (create) {
        await fsp.mkdir(target, { recursive: true });
      }
      const st = await fsp.stat(target);
      if (!st.isDirectory()) throw fsError('TypeMismatchError', '目标不是文件夹');
      return { name: path.basename(target) || target };
    });
  }

  async getFileHandle(rootId, rel, create = false) {
    return this.wrap(async () => {
      const target = await this.resolveInRoot(rootId, rel);
      try {
        const st = await fsp.stat(target);
        if (st.isDirectory()) throw fsError('TypeMismatchError', '目标是文件夹而非文件');
        return { name: path.basename(target) };
      } catch (err) {
        if (!create || !err || err.code !== 'ENOENT') throw err;
        try {
          const fh = await fsp.open(target, 'wx');
          await fh.close();
        } catch (e2) {
          if (!e2 || e2.code !== 'EEXIST') throw e2;
        }
        return { name: path.basename(target) };
      }
    });
  }

  async listEntries(rootId, rel = []) {
    return this.wrap(async () => {
      const target = await this.resolveInRoot(rootId, rel);
      const dirents = await fsp.readdir(target, { withFileTypes: true });
      const out = [];
      for (const d of dirents) {
        if (d.name.endsWith('.anyd-tmp') || d.name.includes('.anyd-tmp-')) continue;
        if (d.isDirectory()) {
          out.push({ name: d.name, kind: 'directory' });
        } else if (d.isFile()) {
          out.push({ name: d.name, kind: 'file' });
        }
      }
      return out;
    });
  }

  async readFile(target) {
    return this.wrap(async () => {
      const { targetPath } = await this.resolveTarget(target);
      const [buf, st] = await Promise.all([fsp.readFile(targetPath), fsp.stat(targetPath)]);
      return {
        name: path.basename(targetPath),
        lastModified: Math.round(st.mtimeMs),
        bytes: new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength),
      };
    });
  }

  async writeOpen(target) {
    return this.wrap(async () => {
      const { targetPath } = await this.resolveTarget(target);
      const parent = path.dirname(targetPath);
      await fsp.mkdir(parent, { recursive: true });
      const tmpName = `.${path.basename(targetPath)}.anyd-tmp-${crypto.randomBytes(6).toString('hex')}`;
      const tmpPath = path.join(parent, tmpName);
      const fh = await fsp.open(tmpPath, 'wx');
      const writeId = crypto.randomUUID();
      this.openWrites.set(writeId, { tmpPath, targetPath, fh });
      return { writeId };
    });
  }

  async writeChunk(writeId, chunk) {
    return this.wrap(async () => {
      const entry = this.openWrites.get(writeId);
      if (!entry) throw fsError('InvalidStateError', '写入会话不存在或已关闭');
      const buf = Buffer.isBuffer(chunk)
        ? chunk
        : ArrayBuffer.isView(chunk)
          ? Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength)
          : Buffer.from(chunk || []);
      let offset = 0;
      while (offset < buf.length) {
        const { bytesWritten } = await entry.fh.write(buf, offset, buf.length - offset);
        if (!bytesWritten) throw fsError('NoModificationAllowedError', '文件写入中断');
        offset += bytesWritten;
      }
      return { written: buf.length };
    });
  }

  async writeCommit(writeId) {
    return this.wrap(async () => {
      const entry = this.openWrites.get(writeId);
      if (!entry) throw fsError('InvalidStateError', '写入会话不存在或已关闭');
      this.openWrites.delete(writeId);
      try {
        await entry.fh.sync();
        await entry.fh.close();
        await renameWithRetry(entry.tmpPath, entry.targetPath);
      } catch (err) {
        try { await entry.fh.close(); } catch {}
        try { await fsp.unlink(entry.tmpPath); } catch {}
        throw err;
      }
      return { committed: true };
    });
  }

  async writeAbort(writeId) {
    return this.wrap(async () => {
      const entry = this.openWrites.get(writeId);
      if (!entry) return { aborted: true };
      this.openWrites.delete(writeId);
      try { await entry.fh.close(); } catch {}
      try { await fsp.unlink(entry.tmpPath); } catch {}
      return { aborted: true };
    });
  }

  async removeEntry(rootId, rel, recursive = false) {
    return this.wrap(async () => {
      const target = await this.resolveInRoot(rootId, rel);
      const st = await fsp.lstat(target);
      if (st.isDirectory()) {
        await fsp.rm(target, { recursive: !!recursive, force: false });
      } else {
        await fsp.unlink(target);
      }
      return { removed: true };
    });
  }

  async isSameEntry(a, b) {
    return this.wrap(async () => {
      const ra = await this.resolveTarget(a);
      const rb = await this.resolveTarget(b);
      const canon = async (p) => {
        let out;
        try { out = await fsp.realpath(p); } catch { out = path.resolve(p); }
        return this.platform === 'win32' ? out.toLowerCase() : out;
      };
      return (await canon(ra.targetPath)) === (await canon(rb.targetPath));
    });
  }

  async checkAccess(target) {
    return this.wrap(async () => {
      const { targetPath } = await this.resolveTarget(target);
      try {
        await fsp.access(targetPath, fs.constants.R_OK | fs.constants.W_OK);
        return 'granted';
      } catch {
        return 'denied';
      }
    });
  }

  async revealDir(rootId, rel = []) {
    return this.wrap(async () => {
      const dirPath = await this.resolveInRoot(rootId, rel);
      if (this.shell && typeof this.shell.openPath === 'function') {
        const errMsg = await this.shell.openPath(dirPath);
        if (errMsg) throw fsError('NotAllowedError', errMsg);
      }
      return { opened: true, path: dirPath };
    });
  }

  async revealFile(rootId, rel = []) {
    return this.wrap(async () => {
      const filePath = await this.resolveInRoot(rootId, rel);
      await fsp.access(filePath, fs.constants.F_OK);
      if (this.shell && typeof this.shell.showItemInFolder === 'function') {
        this.shell.showItemInFolder(filePath);
      } else if (this.shell && typeof this.shell.openPath === 'function') {
        const errMsg = await this.shell.openPath(path.dirname(filePath));
        if (errMsg) throw fsError('NotAllowedError', errMsg);
      }
      return { revealed: true, path: filePath };
    });
  }

  async openFile(rootId, rel = []) {
    return this.wrap(async () => {
      const filePath = await this.resolveInRoot(rootId, rel);
      const ext = path.extname(filePath).toLowerCase();
      const SAFE_EXTS = new Set(['.pdf', '.pptx', '.xlsx', '.csv', '.png', '.jpg', '.jpeg', '.webp', '.html', '.doc', '.zip']);
      if (!SAFE_EXTS.has(ext)) {
        throw fsError('NotAllowedError', `不支持直接打开该文件类型：${ext || '(无扩展名)'}`);
      }
      await fsp.access(filePath, fs.constants.F_OK);
      if (this.shell && typeof this.shell.openPath === 'function') {
        const errMsg = await this.shell.openPath(filePath);
        if (errMsg) throw fsError('NotAllowedError', errMsg);
      }
      return { opened: true, path: filePath };
    });
  }

  async getRootPath(rootId, rel = []) {
    return this.resolveInRoot(rootId, rel);
  }

  async cleanup() {
    const pending = [...this.openWrites.keys()];
    for (const id of pending) {
      await this.writeAbort(id);
    }
  }
}

module.exports = { FsBridge, mapError, assertRel, isInside };
