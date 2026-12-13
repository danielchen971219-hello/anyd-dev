import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

function runCmd(cmd, args, env) {
  return new Promise((resolve) => {
    execFile(cmd, args, { env, encoding: 'utf-8' }, (error, stdout, stderr) => {
      resolve({ status: error ? (typeof error.code === 'number' ? error.code : 1) : 0, stdout: stdout || '', stderr: stderr || '' });
    });
  });
}

const require = createRequire(import.meta.url);
const { LocalDesktopBridge, parseWorkspaceArg } = require('../src/local-rpc.js');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoDir = path.resolve(__dirname, '../..');
const pyBridge = path.join(repoDir, 'skill', 'scripts', 'html_bridge.py');
const mjsBridge = path.join(repoDir, 'skill', 'scripts', 'html_bridge.mjs');

function reqJson(urlStr, method, headers = {}, body = null) {
  return new Promise((resolve, reject) => {
    const u = new URL(urlStr);
    const data = body != null ? JSON.stringify(body) : null;
    const req = http.request({
      hostname: u.hostname,
      port: u.port,
      path: u.pathname + u.search,
      method,
      headers: {
        ...headers,
        ...(data != null ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) } : {}),
      },
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf-8');
        resolve({ status: res.statusCode, data: text ? JSON.parse(text) : {} });
      });
    });
    req.on('error', reject);
    if (data != null) req.write(data);
    req.end();
  });
}

test('parseWorkspaceArg supports --workspace <dir> and --workspace=<dir>', () => {
  assert.equal(parseWorkspaceArg(['electron', '.']), null);
  assert.equal(parseWorkspaceArg(['electron', '.', '--workspace', '/tmp/ws1']), path.resolve('/tmp/ws1'));
  assert.equal(parseWorkspaceArg(['electron', '.', '--workspace=/tmp/ws2']), path.resolve('/tmp/ws2'));
});

test('LocalDesktopBridge auth, fs.watch wakeup, idle switch, and html_bridge.py / .mjs v5.x E2E', async () => {
  const base = await fsp.mkdtemp(path.join(os.tmpdir(), 'anyd-rpc-test-'));
  const wsA = path.join(base, 'ws-a');
  const wsB = path.join(base, 'ws-b');
  const runtimeFile = path.join(base, 'desktop-runtime.json');
  await fsp.mkdir(path.join(wsA, 'AnyD联动', 'html-commands'), { recursive: true });
  await fsp.mkdir(path.join(wsB, 'AnyD联动', 'html-commands'), { recursive: true });

  const writeHb = async (ws) => {
    await fsp.writeFile(
      path.join(ws, 'AnyD联动', 'anyd_heartbeat.json'),
      JSON.stringify({
        version: '5.1.0',
        runtime: 'html',
        desktop: true,
        client: 'desktop',
        protocolMajor: 4,
        rulePolicy: 'locked',
        status: 'ready',
        at: new Date().toISOString(),
      }),
      'utf-8',
    );
  };
  await writeHb(wsA);

  const wakeups = [];
  let busyMode = false;
  let bridge;
  bridge = new LocalDesktopBridge({
    runtimeFile,
    version: '5.1.0',
    getState: async () => ({ connected: !!bridge.workspacePath, busy: busyMode, dirty: false, status: busyMode ? 'busy' : 'ready' }),
    onWakeup: (src) => wakeups.push(src),
    onOpenWorkspace: async ({ path: target }) => {
      if (busyMode) {
        return { ok: false, statusCode: 409, code: 'WORKSPACE_BUSY', error: '当前工作文件夹正在执行任务，暂不自动切换' };
      }
      await bridge.setActiveWorkspace(target, path.basename(target));
      await writeHb(target);
      return { ok: true, statusCode: 200, switched: true, workspacePath: target };
    },
  });

  try {
    const info = await bridge.start();
    assert.ok(info.port > 0 && info.rpcUrl.startsWith('http://127.0.0.1:'));
    await bridge.setActiveWorkspace(wsA, 'ws-a');

    // Runtime file written with private permissions on POSIX
    const rt = JSON.parse(await fsp.readFile(runtimeFile, 'utf-8'));
    assert.equal(rt.version, '5.1.0');
    assert.equal(rt.token, info.token);
    if (process.platform !== 'win32') {
      assert.equal(fs.statSync(runtimeFile).mode & 0o777, 0o600);
    }

    // 1. Unauthorized requests rejected with 401
    const unauth = await reqJson(`${info.rpcUrl}/health`, 'GET');
    assert.equal(unauth.status, 401);
    const badAuth = await reqJson(`${info.rpcUrl}/health`, 'GET', { Authorization: 'Bearer wrong-token' });
    assert.equal(badAuth.status, 401);

    // 2. Authorized health & wakeup
    const authHdr = { Authorization: `Bearer ${info.token}` };
    const health = await reqJson(`${info.rpcUrl}/health`, 'GET', authHdr);
    assert.equal(health.status, 200);
    assert.equal(health.data.ok, true);
    assert.equal(health.data.protocolMajor, 4);

    // 3. fs.watch instant wakeup on command file drop
    const prevCount = wakeups.length;
    await fsp.writeFile(path.join(wsA, 'AnyD联动', 'html-commands', 'watch-probe.json'), '{}', 'utf-8');
    await new Promise((r) => setTimeout(r, 200));
    assert.ok(wakeups.length > prevCount, 'fs.watch should trigger wakeup when a command JSON drops');

    // 4. html_bridge.py & html_bridge.mjs submit against v5.1.0 heartbeat + RPC wakeup
    const env = { ...process.env, ANYD_DESKTOP_RUNTIME: runtimeFile };
    const cmdFile1 = path.join(base, 'cmd-py.json');
    const cmdFile2 = path.join(base, 'cmd-mjs.json');
    await fsp.writeFile(cmdFile1, JSON.stringify({ id: 'rpc-py-test-1', action: 'result' }), 'utf-8');
    await fsp.writeFile(cmdFile2, JSON.stringify({ id: 'rpc-mjs-test-1', action: 'result' }), 'utf-8');

    const pyBin = process.platform === 'win32' ? 'python' : 'python3';
    const pyCheck = await runCmd(pyBin, [pyBridge, 'check', '--workspace', wsA], env);
    assert.equal(pyCheck.status, 0, pyCheck.stdout + pyCheck.stderr);
    const pyCheckJson = JSON.parse(pyCheck.stdout);
    assert.equal(pyCheckJson.transport, 'rpc');
    assert.equal(pyCheckJson.desktop.running, true);

    const beforeRpcWake = wakeups.filter((x) => x === 'rpc').length;
    const pySub = await runCmd(pyBin, [pyBridge, 'submit', '--workspace', wsA, '--command', cmdFile1, '--no-launch'], env);
    assert.equal(pySub.status, 0, pySub.stdout + pySub.stderr);
    const pySubJson = JSON.parse(pySub.stdout);
    assert.equal(pySubJson.ok, true);
    assert.equal(pySubJson.transport, 'rpc');
    assert.ok(wakeups.filter((x) => x === 'rpc').length > beforeRpcWake, 'html_bridge.py submit must ping /wakeup');

    const mjsSub = await runCmd(process.execPath, [mjsBridge, 'submit', '--workspace', wsA, '--command', cmdFile2, '--no-launch'], env);
    assert.equal(mjsSub.status, 0, mjsSub.stdout + mjsSub.stderr);
    const mjsSubJson = JSON.parse(mjsSub.stdout);
    assert.equal(mjsSubJson.ok, true);
    assert.equal(mjsSubJson.transport, 'rpc');

    // 5. Busy guard rejects workspace switch with 409, idle switch succeeds
    busyMode = true;
    const busyEnsure = await runCmd(pyBin, [pyBridge, 'ensure', '--workspace', wsB, '--no-launch'], env);
    assert.notEqual(busyEnsure.status, 0);
    assert.match(busyEnsure.stdout, /暂不自动切换/);

    busyMode = false;
    const idleEnsure = await runCmd(process.execPath, [mjsBridge, 'ensure', '--workspace', wsB, '--no-launch'], env);
    assert.equal(idleEnsure.status, 0, idleEnsure.stdout + idleEnsure.stderr);
    const idleJson = JSON.parse(idleEnsure.stdout);
    assert.equal(idleJson.ok, true);
    assert.equal(idleJson.switched, true);
    assert.equal(idleJson.transport, 'rpc');
  } finally {
    await bridge.stop();
    await fsp.rm(base, { recursive: true, force: true });
  }
});
