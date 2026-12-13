import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { FsBridge } = require('../src/fs-bridge.js');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoDir = path.resolve(__dirname, '../..');

async function makeTempDir(prefix = 'anyd-fs-test-') {
  return fsp.mkdtemp(path.join(os.tmpdir(), prefix));
}

function makeIpcAdapter(bridge) {
  return {
    platform: bridge.platform,
    pickDir: (opts) => bridge.pickDirectory(opts),
    pickSaveFile: (opts) => bridge.pickSaveFile(opts),
    saveDirKey: (key, rootId, rel) => bridge.saveDirKey(key, rootId, rel),
    loadDirKey: (key) => bridge.loadDirKey(key),
    getDirectoryHandle: (rootId, rel, create) => bridge.getDirectoryHandle(rootId, rel, create),
    getFileHandle: (rootId, rel, create) => bridge.getFileHandle(rootId, rel, create),
    listEntries: (rootId, rel) => bridge.listEntries(rootId, rel),
    readFile: (target) => bridge.readFile(target),
    writeOpen: (target) => bridge.writeOpen(target),
    writeChunk: (writeId, chunk) => bridge.writeChunk(writeId, chunk),
    writeCommit: (writeId) => bridge.writeCommit(writeId),
    writeAbort: (writeId) => bridge.writeAbort(writeId),
    removeEntry: (rootId, rel, recursive) => bridge.removeEntry(rootId, rel, recursive),
    isSameEntry: (a, b) => bridge.isSameEntry(a, b),
    checkAccess: (target) => bridge.checkAccess(target),
    revealDir: (rootId, rel) => bridge.revealDir(rootId, rel),
    setActiveWorkspace: async () => ({ ok: true, data: true }),
  };
}

test('path traversal and illegal segments are rejected', async () => {
  const dir = await makeTempDir();
  const stateFile = path.join(dir, '_state.json');
  const bridge = new FsBridge({ stateFile });
  try {
    const { rootId } = await bridge.registerRoot(dir);
    for (const bad of [['..'], ['a', '..'], ['a/b'], ['a\\b'], [''], ['a\0b'], ['.']]) {
      const res = await bridge.getFileHandle(rootId, bad, false);
      assert.equal(res.ok, false);
      assert.equal(res.error.name, 'NotAllowedError');
    }
  } finally {
    await fsp.rm(dir, { recursive: true, force: true });
  }
});

test('file and directory CRUD, NotFoundError mapping, and isSameEntry', async () => {
  const dir = await makeTempDir();
  const stateFile = path.join(dir, 'state.json');
  const bridge = new FsBridge({ stateFile, platform: 'win32' });
  try {
    const { rootId } = await bridge.registerRoot(dir);

    const miss = await bridge.getFileHandle(rootId, ['missing.json'], false);
    assert.equal(miss.ok, false);
    assert.equal(miss.error.name, 'NotFoundError');
    assert.equal(miss.error.code, 'ENOENT');

    const sub = await bridge.getDirectoryHandle(rootId, ['AnyD数据'], true);
    assert.equal(sub.ok, true);

    const created = await bridge.getFileHandle(rootId, ['AnyD数据', 'note.txt'], true);
    assert.equal(created.ok, true);

    const open1 = await bridge.writeOpen({ rootId, rel: ['AnyD数据', 'note.txt'] });
    assert.equal(open1.ok, true);
    await bridge.writeChunk(open1.data.writeId, Buffer.from('hello-anyd', 'utf-8'));
    const committed = await bridge.writeCommit(open1.data.writeId);
    assert.equal(committed.ok, true);

    // Calling getFileHandle(..., true) on existing file must NOT clobber its content
    const again = await bridge.getFileHandle(rootId, ['AnyD数据', 'note.txt'], true);
    assert.equal(again.ok, true);
    const read = await bridge.readFile({ rootId, rel: ['AnyD数据', 'note.txt'] });
    assert.equal(read.ok, true);
    assert.equal(Buffer.from(read.data.bytes).toString('utf-8'), 'hello-anyd');
    assert.ok(read.data.lastModified > 0);

    const listed = await bridge.listEntries(rootId, ['AnyD数据']);
    assert.equal(listed.ok, true);
    assert.deepEqual(listed.data, [{ name: 'note.txt', kind: 'file' }]);

    const same = await bridge.isSameEntry(
      { rootId, rel: ['AnyD数据', 'note.txt'] },
      { rootId, rel: ['AnyD数据', 'note.txt'] },
    );
    assert.equal(same.ok, true);
    assert.equal(same.data, true);

    const rm = await bridge.removeEntry(rootId, ['AnyD数据', 'note.txt']);
    assert.equal(rm.ok, true);
    const afterRm = await bridge.getFileHandle(rootId, ['AnyD数据', 'note.txt'], false);
    assert.equal(afterRm.ok, false);
    assert.equal(afterRm.error.name, 'NotFoundError');
  } finally {
    await fsp.rm(dir, { recursive: true, force: true });
  }
});

test('multi-chunk write (>4MB) and writeAbort cleanup', async () => {
  const dir = await makeTempDir();
  const bridge = new FsBridge({ stateFile: path.join(dir, 'state.json') });
  try {
    const { rootId } = await bridge.registerRoot(dir);
    const total = 5 * 1024 * 1024 + 123;
    const payload = crypto.randomBytes(total);

    const open = await bridge.writeOpen({ rootId, rel: ['large.bin'] });
    assert.equal(open.ok, true);
    const mid = 4 * 1024 * 1024;
    assert.equal((await bridge.writeChunk(open.data.writeId, payload.subarray(0, mid))).ok, true);
    assert.equal((await bridge.writeChunk(open.data.writeId, payload.subarray(mid))).ok, true);
    assert.equal((await bridge.writeCommit(open.data.writeId)).ok, true);

    const back = await fsp.readFile(path.join(dir, 'large.bin'));
    assert.equal(back.length, total);
    assert.equal(Buffer.compare(back, payload), 0);

    // Abort should clean up temp file without creating destination
    const open2 = await bridge.writeOpen({ rootId, rel: ['aborted.bin'] });
    assert.equal(open2.ok, true);
    await bridge.writeChunk(open2.data.writeId, Buffer.from('partial'));
    assert.equal((await bridge.writeAbort(open2.data.writeId)).ok, true);
    const entries = await fsp.readdir(dir);
    assert.equal(entries.includes('aborted.bin'), false);
    assert.equal(entries.some((n) => n.includes('.anyd-tmp-')), false);
  } finally {
    await fsp.rm(dir, { recursive: true, force: true });
  }
});

test('saveDirKey / loadDirKey persists across restarts and handles deleted folders', async () => {
  const base = await makeTempDir();
  const ws = path.join(base, 'workspace');
  await fsp.mkdir(ws);
  const stateFile = path.join(base, 'desktop-state.json');

  try {
    const b1 = new FsBridge({ stateFile });
    const reg = await b1.registerRoot(ws);
    assert.equal((await b1.saveDirKey('k1', reg.rootId, [])).ok, true);

    const b2 = new FsBridge({ stateFile });
    const loaded = await b2.loadDirKey('k1');
    assert.equal(loaded.ok, true);
    assert.equal(loaded.data.name, 'workspace');

    await fsp.rm(ws, { recursive: true, force: true });
    const b3 = new FsBridge({ stateFile });
    const missing = await b3.loadDirKey('k1');
    assert.equal(missing.ok, true);
    assert.equal(missing.data, null);
  } finally {
    await fsp.rm(base, { recursive: true, force: true });
  }
});

test('integration: desktop-bridge + AnyDBrowserRuntime FolderFS & Project commit', async () => {
  const dir = await makeTempDir();
  const stateFile = path.join(dir, 'state.json');
  const bridge = new FsBridge({ stateFile });

  try {
    const reg = await bridge.registerRoot(dir);
    const sandbox = {
      console,
      setTimeout,
      clearTimeout,
      TextEncoder,
      TextDecoder,
      Uint8Array,
      Int32Array,
      Float32Array,
      Float64Array,
      ArrayBuffer,
      Blob,
      File: globalThis.File,
      Response,
      CompressionStream,
      DecompressionStream,
      DOMException,
      crypto: globalThis.crypto,
      btoa: globalThis.btoa,
      atob: globalThis.atob,
      __ANYD_DESKTOP_IPC__: makeIpcAdapter(bridge),
    };
    sandbox.globalThis = sandbox;
    sandbox.window = sandbox;
    const ctx = vm.createContext(sandbox);

    for (const rel of ['src/core/versioning.js', 'src/core/desktop-bridge.js', 'src/core/browser-runtime.js']) {
      const code = fs.readFileSync(path.join(repoDir, rel), 'utf-8');
      vm.runInContext(code, ctx, { filename: rel });
    }

    const handle = sandbox.__ANYD_DESKTOP__.wrapRoot(reg.rootId, reg.name);
    const R = sandbox.AnyDBrowserRuntime;
    const folderFs = new R.FolderFS(handle);
    const project = new R.Project(folderFs);
    await project.init();
    assert.equal(project.isNew, true);
    await project.persistInitial();

    const next = await project.commit({ settings: { tab: 'explore', rulesets: [], market: 'ALL' } });
    assert.equal(next.revision, 1);

    const diskMain = JSON.parse(await fsp.readFile(path.join(dir, 'AnyD数据', 'html-project.json'), 'utf-8'));
    const diskBackup = JSON.parse(await fsp.readFile(path.join(dir, 'AnyD数据', 'html-project.backup.json'), 'utf-8'));
    assert.equal(diskMain.revision, 1);
    assert.equal(diskBackup.revision, 0);
    assert.equal(R.validate(diskMain).checksum, diskMain.checksum);
  } finally {
    await fsp.rm(dir, { recursive: true, force: true });
  }
});

test('FsBridge revealFile & openFile enforce root containment and safe extension allowlist', async () => {
  const dir = await makeTempDir();
  const revealed = [];
  const opened = [];
  const bridge = new FsBridge({
    stateFile: path.join(dir, '.state.json'),
    shell: {
      showItemInFolder: (p) => revealed.push(p),
      openPath: async (p) => { opened.push(p); return ''; },
    },
  });
  try {
    const reg = await bridge.registerRoot(dir);
    await fsp.writeFile(path.join(dir, 'report.pdf'), '%PDF-1.4\n', 'utf-8');
    await fsp.writeFile(path.join(dir, 'evil.sh'), 'echo hi\n', 'utf-8');

    const r1 = await bridge.revealFile(reg.rootId, ['report.pdf']);
    assert.equal(r1.ok, true);
    assert.equal(revealed.length, 1);

    const r2 = await bridge.openFile(reg.rootId, ['report.pdf']);
    assert.equal(r2.ok, true);
    assert.equal(opened.length, 1);

    const rBadExt = await bridge.openFile(reg.rootId, ['evil.sh']);
    assert.equal(rBadExt.ok, false);
    assert.equal(rBadExt.error.name, 'NotAllowedError');

    const rEscape = await bridge.revealFile(reg.rootId, ['..', 'etc', 'passwd']);
    assert.equal(rEscape.ok, false);
  } finally {
    await fsp.rm(dir, { recursive: true, force: true });
  }
});
