// npm run verify: lint, production build, then the headless behaviour check against
// `next start` on VERIFY_PORT (default 3123). Exits non-zero if any step fails.
import { spawn, spawnSync } from 'node:child_process';

const port = Number(process.env.VERIFY_PORT || 3123);

function step(name, cmd) {
  console.log(`\n=== ${name}: ${cmd}`);
  const r = spawnSync(cmd, { stdio: 'inherit', shell: true });
  if (r.status !== 0) {
    console.error(`\nverify FAILED at ${name} (exit ${r.status})`);
    process.exit(r.status || 1);
  }
}

step('lint', 'npm run lint -- --max-warnings=0');
step('build', 'npm run build');

console.log(`\n=== behaviour check: next start -p ${port}`);
const server = spawn(`npx next start -p ${port}`, { stdio: ['ignore', 'pipe', 'pipe'], shell: true });
let out = '';
server.stdout.on('data', (d) => { out += d; });
server.stderr.on('data', (d) => { out += d; });

const stop = () => {
  if (process.platform === 'win32') spawnSync(`taskkill /pid ${server.pid} /T /F`, { stdio: 'ignore', shell: true });
  else server.kill('SIGTERM');
};

let code = 1;
try {
  const url = `http://localhost:${port}`;
  const deadline = Date.now() + 30000;
  for (;;) {
    try { if ((await fetch(url)).ok) break; } catch { /* not up yet */ }
    if (Date.now() > deadline) throw new Error(`server did not start on ${url}\n${out}`);
    await new Promise((r) => setTimeout(r, 300));
  }
  const r = spawnSync(process.execPath, ['scripts/behaviour-check.mjs', url], { stdio: 'inherit' });
  code = r.status ?? 1;
} catch (e) {
  console.error(e.message);
} finally {
  stop();
}
console.log(code === 0 ? '\nverify passed: lint, build and behaviour check' : '\nverify FAILED at behaviour check');
process.exit(code);