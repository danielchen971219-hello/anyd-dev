#!/usr/bin/env node
// HTML / 桌面端双模联动辅助工具（Node 版，与 html_bridge.py 同等能力）：ensure / submit [--wait] / wait / status / check
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import http from 'node:http';
import { spawn } from 'node:child_process';

const TERMINAL = new Set(['succeeded', 'failed', 'cancelled', 'expired', 'interrupted', 'stale']);
const key = (s) => crypto.createHash('sha256').update(s).digest('hex');
const read = (p) => { try { return JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '')); } catch { return null; } };
const age = (at) => { const t = Date.parse(at); return Number.isFinite(t) ? Math.round((Date.now() - t) / 1000) : null; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const out = (o) => console.log(JSON.stringify(o, null, 1));
const stable = (o) => JSON.stringify(o, Object.keys(o).sort());

function parseVer(v) {
  const parts = String(v || '0').split('.').slice(0, 3).map((s) => Number(s.replace(/[^\d]/g, '')) || 0);
  while (parts.length < 3) parts.push(0);
  return parts;
}
function verLt(a, b) {
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i] < b[i];
  }
  return false;
}
function hbSupported(hb) {
  if (!hb || typeof hb !== 'object' || hb.runtime !== 'html') return false;
  return hb.protocolMajor === 4 || !verLt(parseVer(hb.version), [4, 0, 0]);
}
function runtimeFile() {
  return process.env.ANYD_DESKTOP_RUNTIME
    ? path.resolve(process.env.ANYD_DESKTOP_RUNTIME)
    : path.join(os.homedir(), '.anyd', 'desktop-runtime.json');
}
function samePath(a, b) {
  if (!a || !b) return false;
  try {
    const pa = fs.realpathSync(String(a));
    const pb = fs.realpathSync(String(b));
    return process.platform === 'win32' ? pa.toLowerCase() === pb.toLowerCase() : pa === pb;
  } catch {
    return false;
  }
}

function rpcCall(rt, method, endpoint, payload = null, timeoutMs = 3000) {
  return new Promise((resolve) => {
    if (!rt || !rt.rpcUrl || !rt.token) return resolve(null);
    let url;
    try { url = new URL(endpoint, rt.rpcUrl); } catch { return resolve(null); }
    const body = payload != null ? JSON.stringify(payload) : null;
    const headers = { Authorization: `Bearer ${rt.token}` };
    if (body != null) {
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = Buffer.byteLength(body);
    }
    const req = http.request({
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      method,
      headers,
      timeout: timeoutMs,
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = {};
        try { json = text ? JSON.parse(text) : {}; } catch { json = { ok: false, error: text }; }
        resolve({ status: res.statusCode || 0, data: json });
      });
    });
    req.on('timeout', () => { req.destroy(); resolve(null); });
    req.on('error', () => resolve(null));
    if (body != null) req.write(body);
    req.end();
  });
}

async function probeDesktop() {
  const rt = read(runtimeFile());
  if (!rt) return { rt: null, health: null };
  const res = await rpcCall(rt, 'GET', '/health', null, 1500);
  if (res && res.status === 200 && res.data && res.data.ok) return { rt, health: res.data };
  return { rt, health: null };
}

function findDesktopExecutable(rt) {
  const cands = [];
  if (rt?.executablePath) cands.push(rt.executablePath);
  if (rt?.appPath && process.platform === 'darwin') cands.push(path.join(rt.appPath, 'Contents', 'MacOS', 'AnyD'));
  if (process.platform === 'darwin') {
    cands.push('/Applications/AnyD.app/Contents/MacOS/AnyD', path.join(os.homedir(), 'Applications', 'AnyD.app', 'Contents', 'MacOS', 'AnyD'));
  } else if (process.platform === 'win32' && process.env.LOCALAPPDATA) {
    cands.push(path.join(process.env.LOCALAPPDATA, 'Programs', 'AnyD', 'AnyD.exe'));
  }
  for (const p of cands) {
    try {
      if (fs.statSync(p).isFile()) {
        fs.accessSync(p, fs.constants.X_OK);
        return p;
      }
    } catch {}
  }
  return null;
}

async function ensureWorkspace(root, link, autoLaunch = true, launchTimeoutSec = 25) {
  let hb = read(path.join(link, 'anyd_heartbeat.json')) || {};
  const ha = age(hb.at);
  const { rt, health } = await probeDesktop();
  if (health && samePath(health.workspacePath, root) && ha != null && ha <= 30) {
    return { ok: true, mode: 'rpc', rpc: rt, health, heartbeat: hb, launched: false, switched: false };
  }
  if (health) {
    const res = await rpcCall(rt, 'POST', '/workspace/open', { path: root }, 15000);
    if (res && res.status === 409) {
      throw new Error(res.data?.error || '当前工作文件夹正忙或有未保存改动，暂不自动切换');
    }
    if (res && res.status === 200 && res.data?.ok) {
      const t0 = Date.now();
      while (Date.now() - t0 < 15000) {
        hb = read(path.join(link, 'anyd_heartbeat.json')) || {};
        if (hbSupported(hb) && (age(hb.at) ?? 99) <= 30) {
          return { ok: true, mode: 'rpc', rpc: rt, health, heartbeat: hb, launched: false, switched: !!res.data.switched };
        }
        await sleep(250);
      }
      return { ok: true, mode: 'rpc', rpc: rt, health, heartbeat: read(path.join(link, 'anyd_heartbeat.json')) || {}, launched: false, switched: !!res.data.switched };
    }
    if (res) throw new Error(res.data?.error || '自动切换桌面工作文件夹失败');
  }
  if (hbSupported(hb) && ha != null && ha <= 30) {
    return { ok: true, mode: 'file', rpc: null, health: null, heartbeat: hb, launched: false, switched: false };
  }
  if (autoLaunch) {
    const exe = findDesktopExecutable(rt);
    if (exe) {
      const child = spawn(exe, ['--workspace', root], { detached: true, stdio: 'ignore' });
      child.unref();
      const t0 = Date.now();
      while (Date.now() - t0 < launchTimeoutSec * 1000) {
        const p2 = await probeDesktop();
        hb = read(path.join(link, 'anyd_heartbeat.json')) || {};
        if (hbSupported(hb) && (age(hb.at) ?? 99) <= 30) {
          return { ok: true, mode: p2.health ? 'rpc' : 'file', rpc: p2.health ? p2.rt : null, health: p2.health, heartbeat: hb, launched: true, switched: false };
        }
        await sleep(400);
      }
      throw new Error(`已启动本地 AnyD 桌面版，但 ${launchTimeoutSec} 秒内未就绪，请检查桌面窗口状态`);
    }
  }
  return { ok: false, mode: 'file', rpc: null, health: null, heartbeat: hb, launched: false, switched: false };
}

function args() {
  const a = process.argv.slice(2);
  const o = { action: a[0], wait: false, noLaunch: false, timeout: 90 };
  for (let i = 1; i < a.length; i++) {
    const k = a[i].replace(/^--/, '');
    if (k === 'wait') o.wait = true;
    else if (k === 'no-launch') o.noLaunch = true;
    else o[k] = a[++i];
  }
  return o;
}

async function wait(link, task, timeout, rpc = null) {
  const k = key(task);
  const brief = path.join(link, 'results', k + '.brief.json');
  const full = path.join(link, 'results', k + '.json');
  const journal = path.join(link, 'html-tasks', k + '.json');
  const t0 = Date.now();
  const interval = rpc ? 250 : 1500;
  for (;;) {
    const b = read(brief);
    if (b) { b.done = true; b.waitedSeconds = Math.round((Date.now() - t0) / 10) / 100; return b; }
    const j = read(journal);
    if (j && TERMINAL.has(j.status)) {
      const r = read(full) || {};
      return { done: true, id: task, status: j.status, message: j.message || r.message, completed: j.completed, total: (j.steps || []).length, full };
    }
    const rej = ((read(path.join(link, 'anyd_tasks.json')) || {}).rejected || []).filter((r) => r.id === task);
    if (rej.length && !j) return { done: true, id: task, status: 'rejected', message: rej[0].error, file: rej[0].file };
    const hb = read(path.join(link, 'anyd_heartbeat.json')) || {};
    const ha = age(hb.at);
    if (ha == null || ha > 30) return { done: false, id: task, status: 'page-not-responding', message: '工作台心跳超过 30 秒没更新：页面可能被关闭、冻结或电脑休眠。请用户打开工作台页面后再 wait。' };
    if (hb.status === 'error') return { done: false, id: task, status: 'save-error', message: `工作台保存异常：${hb.error}。请用户点「工作文件夹 → 重新保存」后再 wait。` };
    if (Date.now() - t0 >= timeout * 1000) {
      return { done: false, id: task, status: j?.status || 'waiting-in-queue', completed: j?.completed || 0, total: (j?.steps || []).length || null, progress: j?.progress, etaSeconds: hb.taskId === task ? hb.etaSeconds : null, waitedSeconds: Math.round((Date.now() - t0) / 1000), next: '任务还在执行：不要回复用户，直接再运行一次 wait' };
    }
    await sleep(interval);
  }
}

async function main() {
  const o = args();
  if (!o.workspace) throw new Error('需要 --workspace');
  const root = path.resolve(o.workspace);
  if (!fs.existsSync(root)) throw new Error('工作空间目录不存在或当前环境无法访问');
  const link = path.join(root, 'AnyD联动');
  const cmds = path.join(link, 'html-commands');
  const timeout = Math.max(10, Math.min(600, +o.timeout || 90));
  if (o.action === 'ensure') {
    const ens = await ensureWorkspace(root, link, !o.noLaunch);
    out({ ok: ens.ok, transport: ens.mode, launched: ens.launched, switched: ens.switched, workspace: root, heartbeatAgeSeconds: age(ens.heartbeat?.at), version: ens.heartbeat?.version, client: ens.heartbeat?.client });
    if (!ens.ok) process.exit(1);
    return;
  }
  if (o.action === 'wait') {
    if (!o.task) throw new Error('wait 需要 --task');
    const p = await probeDesktop();
    return out(await wait(link, o.task, timeout, p.health ? p.rt : null));
  }
  if (o.action === 'status') {
    if (!o.task) throw new Error('status 需要 --task');
    const k = key(o.task);
    const b = read(path.join(link, 'results', k + '.brief.json'));
    if (b) return out({ found: true, ...b });
    const j = read(path.join(link, 'html-tasks', k + '.json'));
    return out(j ? { found: true, id: j.id, status: j.status, message: j.message, completed: j.completed, total: (j.steps || []).length, progress: j.progress } : { found: false, taskId: o.task, waitingInQueue: fs.existsSync(path.join(cmds, k + '.json')) });
  }
  if (o.action === 'check') {
    const { rt, health } = await probeDesktop();
    const hb = read(path.join(link, 'anyd_heartbeat.json')) || {};
    const t = read(path.join(link, 'anyd_tasks.json')) || {};
    return out({
      transport: health && samePath(health.workspacePath, root) ? 'rpc' : 'file',
      desktop: { running: !!health, pid: health?.pid || null, version: health?.version || null, workspacePath: health?.workspacePath || null, rpcReachable: !!health, executableDetected: !!findDesktopExecutable(rt) },
      heartbeat: hb,
      heartbeatAgeSeconds: age(hb.at),
      waitingFiles: fs.existsSync(cmds) ? fs.readdirSync(cmds).filter((n) => n.endsWith('.json')) : [],
      recentTasks: (t.tasks || []).slice(0, 10).map((x) => ({ id: x.id, status: x.status, completed: x.completed, total: x.total, message: x.message, brief: x.brief })),
      recentRejected: (t.rejected || []).slice(0, 10),
    });
  }
  if (o.action !== 'submit') throw new Error('命令应为 ensure / submit / wait / status / check');
  if (!o.command) throw new Error('submit 需要 --command JSON 文件');
  const c = JSON.parse(fs.readFileSync(o.command, 'utf8').replace(/^\uFEFF/, ''));
  if (typeof c.id !== 'string' || !c.id.trim() || c.id.length > 160) throw new Error('任务需要稳定的非空 id，最长 160 字符');
  delete c.createdAt;
  const ens = await ensureWorkspace(root, link, !o.noLaunch);
  const hb = read(path.join(link, 'anyd_heartbeat.json')) || {};
  if (!hbSupported(hb)) throw new Error('请先连接 4.x / 5.x 工作台（protocolMajor:4），不能向旧版项目提交');
  if (hb.rulePolicy !== 'locked' && !['importData', 'result', 'listRulesets', 'setTheme'].includes(c.action)) throw new Error('请用户先在工作台确认并固定项目分类口径');
  if (['previewClassification', 'applyClassification', 'explainClassification'].includes(c.action) && verLt(parseVer(hb.version), [4, 2, 0])) throw new Error('协同分类需要 4.2.0 及以上工作台，请使用同版页面');
  const name = key(c.id) + '.json';
  const file = path.join(cmds, name);
  const old = read(file) || read(path.join(cmds, 'done', name));
  let res;
  if (old) {
    delete old.createdAt;
    if (JSON.stringify(c) !== JSON.stringify(old) && stable(c) !== stable(old)) throw new Error('同 id 已有其他内容，不覆盖；先用 status 查原任务，改需求请换新 id');
    res = { ok: true, id: c.id, alreadySubmitted: true, transport: ens.mode };
  } else {
    fs.mkdirSync(cmds, { recursive: true });
    const tmp = path.join(cmds, '.anyd-' + process.pid + '.tmp');
    fs.writeFileSync(tmp, JSON.stringify(c, null, 1), 'utf8');
    fs.renameSync(tmp, file);
    res = { ok: true, id: c.id, file, transport: ens.mode };
    if (ens.rpc) await rpcCall(ens.rpc, 'POST', '/wakeup', null, 1500);
  }
  if (ens.launched) res.launched = true;
  if (ens.switched) res.switched = true;
  if (o.wait) res.result = await wait(link, c.id, timeout, ens.rpc);
  out(res);
}
main().catch((e) => { console.log(JSON.stringify({ ok: false, error: e.message })); process.exit(1); });
