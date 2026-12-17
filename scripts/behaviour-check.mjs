// Headless behaviour check for the circle-of-fifths app.
// Usage: node scripts/behaviour-check.mjs <url>   (npm run verify starts a server and calls this)
// Needs Google Chrome (playwright-core channel "chrome"), or set CHROME_PATH to a Chrome/Chromium binary.
// It instruments Web Audio (every OscillatorNode.start with its frequency, gain and AudioContext)
// and checks the main flows. Exits 1 on the first failed check.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';

const url = process.argv[2] || 'http://localhost:3000';
const launch = process.env.CHROME_PATH
  ? { executablePath: process.env.CHROME_PATH }
  : { channel: 'chrome' };
const browser = await chromium.launch({ ...launch, headless: true, args: ['--autoplay-policy=no-user-gesture-required'] });
let passed = 0;
const ok = (msg) => { passed++; console.log('ok  ', msg); };

const METRO = new Set([1000, 1500, 880, 1320, 400, 600, 560, 800]);
const ACCENT = new Set([1500, 1320, 600, 800]);

async function newPage() {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const problems = [];
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') problems.push(m.type() + ': ' + m.text().slice(0, 200)); });
  await page.addInitScript(() => {
    const Native = window.AudioContext;
    window.__ctx = [];
    window.__ev = [];
    window.AudioContext = class extends Native { constructor(...a) { super(...a); window.__ctx.push(this); } };
    let lastGain = null;
    const sv = AudioParam.prototype.setValueAtTime;
    AudioParam.prototype.setValueAtTime = function (v, ...r) { lastGain = v; return sv.call(this, v, ...r); };
    const st = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (...a) {
      window.__ev.push({ ctx: window.__ctx.indexOf(this.context), t: this.context.currentTime, type: this.type, f: this.frequency.value, g: lastGain });
      return st.apply(this, a);
    };
  });
  await page.goto(url, { waitUntil: 'networkidle' });
  return { page, problems };
}

// Collect metronome clicks (kind 'met') or progression-player clicks (kind 'prog', gain 0.3) for ms.
async function collect(page, ms, kind) {
  await page.evaluate(() => { window.__ev = []; });
  await page.waitForTimeout(ms);
  const ev = await page.evaluate(() => window.__ev);
  const pick = ev.filter((e) => (kind === 'prog'
    ? e.type === 'square' && (e.f === 1000 || e.f === 1500) && e.g === 0.3
    : METRO.has(e.f) && e.g !== 0.3));
  const iv = pick.slice(1).map((e, i) => e.t - pick[i].t);
  const tail = iv.slice(1);
  return {
    n: pick.length,
    mean: tail.length ? tail.reduce((a, b) => a + b, 0) / tail.length : NaN,
    min: tail.length ? Math.min(...tail) : NaN,
    accents: pick.map((e) => (ACCENT.has(e.f) ? 'A' : '.')).join(''),
    freqs: [...new Set(pick.map((e) => e.f))].sort((a, b) => a - b),
    gains: [...new Set(pick.map((e) => e.g))],
  };
}

function assertTempo(r, bpm, label) {
  const want = 60 / bpm;
  assert.ok(r.n >= 4, `${label}: expected at least 4 clicks, got ${r.n}`);
  assert.ok(Math.abs(r.mean - want) / want < 0.06, `${label}: mean interval ${r.mean.toFixed(3)}s, want ${want.toFixed(3)}s`);
  assert.ok(r.min > want * 0.6, `${label}: doubled clicks (min interval ${r.min.toFixed(3)}s)`);
}

const selectKey = async (page, label) => {
  const t = page.locator('svg[viewBox="0 0 400 400"] text').filter({ hasText: new RegExp(`^${label.replace(/[#/]/g, (c) => '\\' + c)}$`) });
  const b = await t.boundingBox();
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.move(0, 0);
};
const diatonic = async (page) => (await page.locator('.grid-cols-4 > button > div:nth-child(2)').allInnerTexts()).join(' ');

try {
  // ---------- Page, keys, chords, diagrams ----------
  {
    const { page, problems } = await newPage();
    assert.match(await page.title(), /Circle of Fifths/);
    await selectKey(page, 'G');
    assert.equal(await page.locator('h2').nth(1).innerText(), 'Key of G Major');
    assert.equal(await diatonic(page), 'G Am Bm C D Em F#dim');
    const fillOf = (label) => page.locator('svg[viewBox="0 0 400 400"] g').filter({ has: page.locator('text', { hasText: new RegExp(`^${label}$`) }) }).locator('path').getAttribute('fill');
    assert.equal(await fillOf('G'), '#3b82f6');
    ok('G major: heading, chords and blue highlight on the circle');

    await selectKey(page, 'Em');
    assert.equal(await page.locator('h2').nth(1).innerText(), 'Key of Em');
    assert.equal(await diatonic(page), 'Em F#dim G Am Bm C D');
    assert.equal(await fillOf('Em'), '#8b5cf6');
    ok('E minor: heading, chords and violet highlight on the circle');

    await selectKey(page, 'Ebm/D#m');
    assert.equal(await page.locator('h2').nth(1).innerText(), 'Key of D#m');
    assert.equal(await diatonic(page), 'D#m E#dim F# G#m A#m B C#');
    await selectKey(page, 'Db');
    assert.equal(await page.locator('h2').nth(1).innerText(), 'Key of Db Major');
    assert.equal(await diatonic(page), 'Db Ebm Fm Gb Ab Bbm Cdim');
    ok('enharmonic keys: Ebm/D#m shown as D#m, Db spelled with flats');

    await selectKey(page, 'Am');
    for (const p of await page.locator('#pattern-select option').evaluateAll((o) => o.map((x) => x.value))) {
      await page.locator('#pattern-select').selectOption(p);
      assert.equal(await page.getByText('No diagram').count(), 0, `"No diagram" shown for A minor ${p}`);
    }
    await page.locator('#pattern-select').selectOption('Pop Hybrid');
    assert.ok((await page.locator('.grid-cols-2 > div').allInnerTexts()).some((t) => t.startsWith('Am7')));
    ok('A minor: every progression has chord diagrams (incl. Am7 in Pop Hybrid)');

    await page.locator('#strum-select').selectOption('16th Note Rock');
    const counts = await page.locator('#strum-select').locator('xpath=ancestor::div[2]').locator('.flex.justify-center.flex-wrap > div > span:nth-child(2)').allInnerTexts();
    assert.equal(counts.join(' '), '1 e & a 2 e & a 3 e & a 4 e & a');
    ok('16th Note Rock counted 1 e & a ... 4 e & a');

    assert.deepEqual(problems, [], 'console errors/warnings on load and key selection');
    ok('no console errors or warnings');
    await page.close();
  }

  // ---------- Metronome ----------
  {
    const { page, problems } = await newPage();
    const sec = (l) => page.locator(`xpath=//label[contains(normalize-space(.),"${l}")]/..`);
    const tempo = sec('Tempo:'), meter = sec('Beats per measure'), sound = sec('Sound'), vol = sec('Volume:');
    const btn = page.locator('button.w-16.rounded-full');
    await btn.click();
    let r = await collect(page, 3200, 'met');
    assertTempo(r, 100, 'metronome @100');
    assert.ok(/^A...A/.test(r.accents), `4/4 accents ${r.accents}`);
    ok(`metronome starts at 100 BPM, 4/4 accents (${r.accents})`);

    await tempo.getByRole('button', { name: '140', exact: true }).click();
    r = await collect(page, 2600, 'met');
    assertTempo(r, 140, 'metronome @140');
    await tempo.getByRole('button', { name: '+5', exact: true }).click();
    r = await collect(page, 2600, 'met');
    assertTempo(r, 145, 'metronome +5');
    ok('tempo preset and +5 change the click rate while playing');

    await meter.getByRole('button', { name: '3', exact: true }).click();
    r = await collect(page, 2600, 'met');
    assert.ok(/^A..A..A/.test(r.accents), `3/4 accents ${r.accents}`);
    ok(`meter 3 accents every third click (${r.accents})`);

    await sound.getByRole('button', { name: 'Cowbell' }).click();
    r = await collect(page, 1500, 'met');
    assert.deepEqual(r.freqs.filter((f) => f !== 560 && f !== 800), [], `cowbell freqs ${r.freqs}`);
    assertTempo(r, 145, 'metronome after sound change');
    await vol.locator('input').fill('0.8');
    r = await collect(page, 1500, 'met');
    assert.deepEqual(r.gains, [0.8]);
    ok('sound and volume changes apply while playing, tempo unchanged');

    await btn.click();
    r = await collect(page, 1200, 'met');
    assert.equal(r.n, 0, 'clicks after stop');
    for (let i = 0; i < 9; i++) await btn.click({ delay: 0 });
    r = await collect(page, 3000, 'met');
    assertTempo(r, 145, 'metronome after 9 rapid toggles');
    for (let i = 0; i < 9; i++) await btn.click({ delay: 0 });
    r = await collect(page, 1200, 'met');
    assert.equal(r.n, 0, 'clicks after 18 rapid toggles');
    ok('stop is silent; rapid toggling leaves exactly one scheduler');
    assert.deepEqual(problems, []);
    await page.close();
  }

  // ---------- Progression player ----------
  {
    const { page, problems } = await newPage();
    await selectKey(page, 'G');
    const sec = (l) => page.locator(`xpath=//label[contains(normalize-space(.),"${l}")]/..`);
    const tempo = sec('Tempo:'), bpc = sec('Beats per chord:');
    const btn = page.locator('button.shadow-lg', { hasText: /^(Play|Stop)$/ });
    const state = async () => {
      const chip = page.locator('.ring-green-400');
      if (!(await chip.count())) return 'none';
      const chord = await chip.first().locator('div').nth(1).innerText();
      const beat = await chip.first().evaluate((el) => [...el.querySelectorAll('.rounded-full')].findIndex((d) => d.classList.contains('bg-green-400')));
      return `${chord}@${beat}`;
    };
    const watch = async (ms) => { const seen = []; const end = Date.now() + ms; while (Date.now() < end) { const s = await state(); if (seen.at(-1) !== s) seen.push(s); await page.waitForTimeout(60); } return seen; };

    await btn.click();
    const [seen, r] = await Promise.all([watch(10000), collect(page, 10000, 'prog')]);
    assertTempo(r, 100, 'progression @100');
    const chords = seen.map((s) => s.split('@')[0]).filter((c, i, a) => c !== 'none' && c !== a[i - 1]);
    assert.deepEqual(chords.slice(0, 5), ['G', 'D', 'Em', 'C', 'G'], `chord order ${chords}`);
    assert.ok(seen.includes('D@0') && seen.includes('D@3'), `beat dots ${seen}`);
    assert.ok(/^A...A...A/.test(r.accents), `accents ${r.accents}`);
    ok(`progression loops G > D > Em > C with beat dots and accents (${r.accents.slice(0, 12)})`);

    await tempo.getByRole('button', { name: '140', exact: true }).click();
    assertTempo(await collect(page, 3000, 'prog'), 140, 'progression @140');
    await bpc.getByRole('button', { name: '2', exact: true }).click();
    let r2 = await collect(page, 3000, 'prog');
    assert.ok(/^A.A.A./.test(r2.accents), `2 beats/chord accents ${r2.accents}`);
    await page.locator('#pattern-select').selectOption('Classic Rock');
    const seen2 = await watch(3500);
    const c2 = seen2.map((s) => s.split('@')[0]).filter((c, i, a) => c !== 'none' && c !== a[i - 1]);
    assert.deepEqual(c2.slice(0, 3), ['G', 'C', 'D'], `Classic Rock order ${c2}`);
    ok('tempo, beats per chord and pattern changes apply while playing');

    await btn.click();
    r2 = await collect(page, 1200, 'prog');
    assert.equal(r2.n, 0, 'clicks after stop');
    assert.equal(await state(), 'none');
    assert.equal((await btn.innerText()).trim(), 'Play');
    ok('stop is silent, clears the highlight, button shows Play');

    await bpc.getByRole('button', { name: '4', exact: true }).click();
    await tempo.getByRole('button', { name: '120', exact: true }).click();
    for (let i = 0; i < 9; i++) await btn.click({ delay: 0 });
    r2 = await collect(page, 4000, 'prog');
    assertTempo(r2, 120, 'progression after 9 rapid toggles');
    assert.equal((await btn.innerText()).trim(), 'Stop');
    for (let i = 0; i < 9; i++) await btn.click({ delay: 0 });
    r2 = await collect(page, 1500, 'prog');
    assert.equal(r2.n, 0);
    assert.equal((await btn.innerText()).trim(), 'Play');
    ok('rapid play/stop toggling leaves one scheduler, or none when stopped');
    assert.deepEqual(problems, []);
    await page.close();
  }

  // ---------- Suspended audio recovery ----------
  for (const control of ['tempo', 'pattern']) {
    const { page } = await newPage();
    await selectKey(page, 'G');
    const btn = page.locator('button.shadow-lg', { hasText: /^(Play|Stop)$/ });
    await btn.click();
    await page.waitForFunction(() => window.__ev.filter((e) => e.g === 0.3).length >= 3);
    // The progression click context is the one that produced the gain-0.3 clicks.
    const idx = await page.evaluate(() => window.__ev.find((e) => e.g === 0.3).ctx);
    await page.evaluate((i) => window.__ctx[i].suspend(), idx);
    assert.equal(await page.evaluate((i) => window.__ctx[i].state, idx), 'suspended');
    if (control === 'tempo') await page.getByRole('button', { name: '140', exact: true }).click();
    else await page.locator('#pattern-select').selectOption('Classic Rock');
    const r = await collect(page, 1600, 'prog');
    assert.equal(await page.evaluate((i) => window.__ctx[i].state, idx), 'running');
    assert.ok(r.n >= 3, `clicks after resume via ${control}: ${r.n}`);
    ok(`suspended progression audio resumes after a ${control} change`);
    await page.close();
  }
  console.log(`\nbehaviour check passed: ${passed} checks`);
} catch (e) {
  console.error('\nFAIL', e.message);
  process.exitCode = 1;
} finally {
  await browser.close();
}