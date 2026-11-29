#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const desktopDir = path.resolve(__dirname, '..');
const repoDir = path.resolve(desktopDir, '..');
const htmlOnly = process.argv.includes('--html-only');

function findPython() {
  const candidates = process.platform === 'win32'
    ? [['py', ['-3']], ['python', []], ['python3', []]]
    : [['python3', []], ['python', []]];
  for (const [cmd, prefix] of candidates) {
    const r = spawnSync(cmd, [...prefix, '--version'], { encoding: 'utf-8' });
    if (r.status === 0) return { cmd, prefix };
  }
  throw new Error('未找到 Python 3（需要 python3 / python / py -3 构建单文件工作台 HTML）');
}

function runOrThrow(cmd, args, cwd) {
  const r = spawnSync(cmd, args, { cwd, stdio: 'inherit' });
  if (r.status !== 0) {
    process.exit(r.status || 1);
  }
}

const py = findPython();
runOrThrow(py.cmd, [...py.prefix, 'tools/build.py', 'desktop-sync'], repoDir);

const rootVer = fs.readFileSync(path.join(repoDir, 'VERSION'), 'utf-8').trim();
const pkgVer = JSON.parse(fs.readFileSync(path.join(desktopDir, 'package.json'), 'utf-8')).version;
if (rootVer !== pkgVer) {
  throw new Error(`版本不一致：VERSION=${rootVer}，desktop/package.json=${pkgVer}`);
}

if (!htmlOnly) {
  runOrThrow(process.execPath, [path.join(__dirname, 'gen-icon.mjs')], desktopDir);
}
