// npm run verify: lint, production build, then the headless behaviour, 24-key spelling and
// progression checks against a `next start` server that this script starts from the build it just made,
// on 127.0.0.1:VERIFY_PORT (default 3123). Exits non-zero if any step fails.
//
// It never tests a server it did not start:
// - If VERIFY_PORT is already in use it stops before building (and again before starting
//   the server), with an error and exit code 1.
// - Its server listens on 127.0.0.1 only, and every check (the ownership probe, the
//   behaviour check's Chrome, the spelling check) uses that same http://127.0.0.1:PORT URL,
//   so `localhost` can't resolve to a different listener.
// - Before any check, after every check, and just before "verify passed", it runs an
//   ownership probe: the server at that URL must serve this checkout's .next/BUILD_ID
//   (/_next/static/<BUILD_ID>/_buildManifest.js returns 200 with the same bytes as on disk,
//   and the same path with a made-up build ID returns 404), its own server process must still
//   be running, and (where the OS lets us see it) no other process may be listening on the port.
//   If that fails it exits 1 with "not our server".
// - The checks run as async child processes, so if its server dies mid-check it notices at
//   once, stops the check and exits 1.
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import net from 'node:net';

const raw = process.env.VERIFY_PORT || '3123';
const port = Number(raw);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error(`verify FAILED: VERIFY_PORT "${raw}" is not a valid port number`);
  process.exit(1);
}
const HOST = '127.0.0.1';
const url = `http://${HOST}:${port}`;

// Anything accepting connections on this port, on IPv4 or IPv6 loopback?
const answers = (host) => new Promise((resolve) => {
  const s = net.connect({ host, port });
  s.setTimeout(1000);
  s.once('connect', () => { s.destroy(); resolve(true); });
  s.once('timeout', () => { s.destroy(); resolve(false); });
  s.once('error', () => resolve(false));
});
// Can we bind it ourselves?
const bindable = (host) => new Promise((resolve) => {
  const srv = net.createServer();
  srv.once('error', (e) => resolve(e.code === 'EAFNOSUPPORT' || e.code === 'EADDRNOTAVAIL'));
  srv.listen({ port, host, exclusive: true }, () => srv.close(() => resolve(true)));
});

// PIDs with a listening TCP socket on the port, on any address. null = the OS won't tell us.
function listeners() {
  try {
    const pids = new Set();
    if (process.platform === 'win32') {
      const text = execFileSync('netstat', ['-ano', '-p', 'TCP'], { encoding: 'utf8' })
        + execFileSync('netstat', ['-ano', '-p', 'TCPv6'], { encoding: 'utf8' });
      for (const line of text.split(/\r?\n/)) {
        const f = line.trim().split(/\s+/);
        if (f.length >= 5 && /^LISTEN/i.test(f[3]) && f[1].endsWith(`:${port}`)) pids.add(Number(f[4]));
      }
    } else {
      let text = '';
      try { text = execFileSync('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-t'], { encoding: 'utf8' }); } catch (e) { if (e.status === 1) text = ''; else throw e; }
      for (const p of text.split(/\s+/).filter(Boolean)) pids.add(Number(p));
    }
    return pids;
  } catch { return null; }
}

async function portInUse() {
  for (const host of ['127.0.0.1', '::1']) if (await answers(host)) return `something is listening on ${host}:${port}`;
  for (const host of ['::', '0.0.0.0']) if (!(await bindable(host))) return `port ${port} cannot be bound on ${host}`;
  const pids = listeners();
  if (pids && pids.size) return `process(es) ${[...pids].join(', ')} listening on port ${port}`;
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

// Run a command without blocking the event loop, so the server's exit is seen while it runs.
let current = null;
function killTree(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  else child.kill('SIGTERM');
}
function run(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: 'inherit', ...opts });
    current = child;
    child.once('error', reject);
    child.once('exit', (code, signal) => { if (current === child) current = null; resolve(code ?? (signal ? 1 : 0)); });
  });
}

async function step(name, cmd) {
  console.log(`\n=== ${name}: ${cmd}`);
  const status = await run(cmd, [], { shell: true });
  if (status !== 0) {
    console.error(`\nverify FAILED at ${name} (exit ${status})`);
    process.exit(status || 1);
  }
}

console.log(`=== port check: VERIFY_PORT ${port}`);
await requireFreePort('before starting');
console.log(`port ${port} is free`);

await step('lint', 'npm run lint -- --max-warnings=0');
await step('build', 'npm run build');

const buildId = readFileSync('.next/BUILD_ID', 'utf8').trim();
const manifestPath = `/_next/static/${buildId}/_buildManifest.js`;
const manifest = readFileSync(`.next/static/${buildId}/_buildManifest.js`, 'utf8');

await requireFreePort('after the build');
console.log(`\n=== server: next start -H ${HOST} -p ${port} (this build, BUILD_ID ${buildId})`);
const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-H', HOST, '-p', String(port)], { stdio: ['ignore', 'pipe', 'pipe'] });
let out = '';
let exited = null;
let onServerExit = null;
server.stdout.on('data', (d) => { out += d; });
server.stderr.on('data', (d) => { out += d; });
server.once('exit', (code, signal) => {
  exited = { code, signal };
  if (onServerExit) onServerExit();
});

class NotOurServer extends Error {}
const serverGone = () => new Error(`our server (pid ${server.pid}) exited (code ${exited.code}${exited.signal ? `, signal ${exited.signal}` : ''})`);

// Is the server answering at `url` really the one this script started, serving this build?
async function proveOwnership(when) {
  if (exited) throw serverGone();
  const get = async (path) => {
    try {
      const r = await fetch(url + path, { cache: 'no-store', signal: AbortSignal.timeout(5000) });
      return { status: r.status, body: await r.text() };
    } catch (e) { return { status: 0, body: '', error: e.cause?.code || e.message }; }
  };
  const real = await get(manifestPath);
  const fake = await get(`/_next/static/${randomBytes(12).toString('hex')}/_buildManifest.js`);
  if (exited) throw serverGone();
  const problems = [];
  if (real.status !== 200) problems.push(`GET ${manifestPath} returned ${real.status || real.error}, expected 200`);
  else if (real.body !== manifest) problems.push(`GET ${manifestPath} did not return this build's manifest`);
  if (fake.status !== 404) problems.push(`GET of a made-up build ID returned ${fake.status || fake.error}, expected 404`);
  const pids = listeners();
  if (pids) {
    const others = [...pids].filter((p) => p !== server.pid);
    if (others.length) problems.push(`other process(es) ${others.join(', ')} also listening on port ${port}`);
    if (!pids.has(server.pid)) problems.push(`our server pid ${server.pid} is not listening on port ${port}`);
  }
  if (problems.length) throw new NotOurServer(`not our server ${when}: the server at ${url} is not the one verify started from this build (BUILD_ID ${buildId}):\n  - ${problems.join('\n  - ')}`);
}

let failedAt = 'server start';
let code = 1;
try {
  const deadline = Date.now() + 30000;
  for (;;) {
    if (exited) throw new Error(`${serverGone().message} before it was ready:\n${out}`);
    if (/Ready in/.test(out)) {
      try { await (await fetch(url, { signal: AbortSignal.timeout(5000) })).text(); break; } catch { /* listening but not answering yet */ }
    }
    if (Date.now() > deadline) throw new Error(`our server did not become ready on ${url} within 30 s:\n${out}`);
    await new Promise((r) => setTimeout(r, 300));
  }
  failedAt = 'ownership check';
  await proveOwnership('before the checks');
  console.log(`server pid ${server.pid} ready at ${url} (ownership verified: BUILD_ID ${buildId})`);

  for (const [name, script] of [['behaviour check', 'scripts/behaviour-check.mjs'], ['spelling check (24 keys)', 'scripts/spelling-check.mjs'], ['progression check (24 keys x 15 patterns)', 'scripts/progression-check.mjs']]) {
    failedAt = name;
    console.log(`\n=== ${name}: node ${script} ${url}`);
    const checkRun = run(process.execPath, [script, url]);
    const child = current;
    const lost = new Promise((_, reject) => {
      onServerExit = () => { killTree(child); reject(new Error(`${serverGone().message} during the ${name}`)); };
      if (exited) onServerExit();
    });
    let status;
    try { status = await Promise.race([checkRun, lost]); } finally { onServerExit = null; }
    if (exited) throw new Error(`${serverGone().message} during the ${name}`);
    if (status !== 0) throw new Error(`${name} exited ${status}`);
    failedAt = `ownership check after the ${name}`;
    await proveOwnership(`after the ${name}`);
  }
  failedAt = 'final ownership check';
  await proveOwnership('at the end');
  code = 0;
} catch (e) {
  console.error(`\n${e instanceof NotOurServer ? 'verify FAILED: ' : ''}${e.message}`);
  if (exited && !(e instanceof NotOurServer)) console.error('verify FAILED: its own server stopped before the checks finished, so the results do not count.');
} finally {
  killTree(current);
  killTree(server);
}
console.log(code === 0 ? '\nverify passed: port check, lint, build, server ownership, behaviour check, 24-key spelling check and progression check' : `\nverify FAILED at ${failedAt}`);
process.exit(code);
