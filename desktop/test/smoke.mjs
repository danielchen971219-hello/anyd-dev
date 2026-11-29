import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const electronBin = require('electron');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const desktopDir = path.resolve(__dirname, '..');

const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;

const child = spawn(electronBin, ['.', '--smoke-test'], {
  cwd: desktopDir,
  env,
  stdio: ['ignore', 'pipe', 'pipe'],
});

let stdout = '';
let stderr = '';
child.stdout.on('data', (chunk) => {
  const s = chunk.toString('utf-8');
  stdout += s;
  process.stdout.write(s);
});
child.stderr.on('data', (chunk) => {
  const s = chunk.toString('utf-8');
  stderr += s;
  process.stderr.write(s);
});

const timer = setTimeout(() => {
  console.error('Smoke test timed out after 60s');
  child.kill('SIGKILL');
  process.exit(1);
}, 60000);

child.on('exit', (code) => {
  clearTimeout(timer);
  const line = stdout.split(/\r?\n/).find((l) => l.startsWith('SMOKE_RESULT_JSON:'));
  if (code !== 0 || !line) {
    console.error('Electron smoke test failed', { code, stderr: stderr.slice(-1000) });
    process.exit(code || 1);
  }
  const parsed = JSON.parse(line.slice('SMOKE_RESULT_JSON:'.length));
  if (!parsed.ok) {
    console.error('Smoke assertions failed:', parsed.failures);
    process.exit(1);
  }
  console.log('Electron smoke test PASSED:', parsed.report);
});
