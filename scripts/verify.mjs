// npm run verify: lint, production build, then the headless behaviour and 24-key spelling
// checks against a `next start` server that this script starts from the build it just made,
// on VERIFY_PORT (default 3123). Exits non-zero if any step fails.
//
// It never tests a server it did not start: if VERIFY_PORT is already in use it stops before
// building, with an error and exit code 1. It only runs the checks once its own server has
// printed "Ready" and is still running (so a server that failed to bind can't be mistaken
// for one that is up), and it checks again afterwards that the server is still its own.
import { spawn, spawnSync } from 'node:child_process';
import net from 'node:net';

const raw = process.env.VERIFY_PORT || '3123';
const port = Number(raw);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error(`verify FAILED: VERIFY_PORT "${raw}" is not a valid port number`);
  process.exit(1);
}

// Anything accepting connections on this port, on IPv4 or IPv6 loopback?
const answers = (host) => new Promise((resolve) => {
  const s = net.connect({ host, port });
  s.setTimeout(1000);
  s.once('connect', () => { s.destroy(); resolve(true); });
  s.once('timeout', () => { s.destroy(); resolve(false); });
  s.once('error', () => resolve(false));
});
// Can we bind it ourselves (the same way `next start` does)?
const bindable = (host) => new Promise((resolve) => {
  const srv = net.createServer();
  srv.once('error', (e) => resolve(e.code === 'EAFNOSUPPORT' || e.code === 'EADDRNOTAVAIL'));
  srv.listen({ port, host, exclusive: true }, () => srv.close(() => resolve(true)));
});
async function portInUse() {
  for (const host of ['127.0.0.1', '::1']) if (await answers(host)) return `something is listening on ${host}:${port}`;
  for (const host of ['::', '0.0.0.0']) if (!(await bindable(host))) return `port ${port} cannot be bound on ${host}`;
  return null;
}

async function requireFreePort(when) {
  const busy = await portInUse();
  if (busy) {
    console.error(`\nverify FAILED ${when}: VERIFY_PORT ${port} is already in use (${busy}).`);
    console.error('verify only tests a server it starts itself. Stop whatever is using the port or set VERIFY_PORT to a free port.');
    process.exit(1);
  }
}

function step(name, cmd) {
  console.log(`\n=== ${name}: ${cmd}`);
  const r = spawnSync(cmd, { stdio: 'inherit', shell: true });
  if (r.status !== 0) {
    console.error(`\nverify FAILED at ${name} (exit ${r.status})`);
    process.exit(r.status || 1);
  }
}

console.log(`=== port check: VERIFY_PORT ${port}`);
await requireFreePort('before starting');
console.log(`port ${port} is free`);

step('lint', 'npm run lint -- --max-warnings=0');
step('build', 'npm run build');

await requireFreePort('after the build');
console.log(`\n=== server: next start -p ${port} (this build)`);
const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', String(port)], { stdio: ['ignore', 'pipe', 'pipe'] });
let out = '';
let exited = null;
server.stdout.on('data', (d) => { out += d; });
server.stderr.on('data', (d) => { out += d; });
server.once('exit', (code, signal) => { exited = { code, signal }; });

const stop = () => {
  if (exited) return;
  if (process.platform === 'win32') spawnSync(`taskkill /pid ${server.pid} /T /F`, { stdio: 'ignore', shell: true });
  else server.kill('SIGTERM');
};

let failedAt = 'server start';
let code = 1;
try {
  const url = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 30000;
  for (;;) {
    if (exited) throw new Error(`our server exited (code ${exited.code}) before it was ready:\n${out}`);
    if (/Ready in/.test(out)) {
      try { if ((await fetch(url)).ok) break; } catch { /* listening but not answering yet */ }
    }
    if (Date.now() > deadline) throw new Error(`our server did not become ready on ${url} within 30 s:\n${out}`);
    await new Promise((r) => setTimeout(r, 300));
  }
  console.log(`server pid ${server.pid} ready at ${url}`);

  for (const [name, script] of [['behaviour check', 'scripts/behaviour-check.mjs'], ['spelling check (24 keys)', 'scripts/spelling-check.mjs']]) {
    failedAt = name;
    console.log(`\n=== ${name}: node ${script} ${url}`);
    const r = spawnSync(process.execPath, [script, url], { stdio: 'inherit' });
    if (r.status !== 0) throw new Error(`${name} exited ${r.status}`);
    if (exited) throw new Error(`our server exited (code ${exited.code}) during the ${name}:\n${out}`);
  }
  code = 0;
} catch (e) {
  console.error(e.message);
} finally {
  stop();
}
console.log(code === 0 ? '\nverify passed: port check, lint, build, behaviour check and 24-key spelling check' : `\nverify FAILED at ${failedAt}`);
process.exit(code);
