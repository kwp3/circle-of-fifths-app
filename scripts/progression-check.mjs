// Progression check: minor-key progressions use only the key's own chords; major keys are
// unchanged from main.
// Usage: node scripts/progression-check.mjs <url>          (npm run verify starts a server and calls this)
//        node scripts/progression-check.mjs --write-major-baseline <url>
//          (records the major-key output of the server at <url> into
//           scripts/progression-major-baseline.json; the committed file was recorded from main 8f7f41e)
// Needs Google Chrome (playwright-core channel "chrome"), or set CHROME_PATH.
//
// For each of the 12 minor keys and every pattern in the picker it reads the rendered page and
// checks, with music theory computed here independently of the app's code:
//   - every step's numeral is one of the natural-minor numerals i ii° III iv v VI VII, or i7
//     (the tonic minor seventh);
//   - the chord and its notes are exactly that degree's chord in the key, spelled with the key's
//     letter names (so it also matches the key's "Chords in" row), and i7 is the tonic m7;
//   - the pattern description under the picker lists the same numerals;
//   - the Progression Player shows the same numerals and chords in the same order;
//   - the Chord Diagrams show each distinct chord once, none says "No diagram", and the diagram's
//     fret shape (which is also what the player sounds) has exactly the chord's pitch classes;
//   - the pattern names in the picker are unchanged.
// It then plays a few minor progressions with Web Audio instrumented and checks the pitch
// classes of each strummed chord, in order.
// For the 12 major keys it compares the description, chords, notes, player and diagram names of
// every pattern with scripts/progression-major-baseline.json (recorded from main): byte-identical.
// Exits 1 and lists every failure if any check fails.
import { chromium } from 'playwright-core';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const writeBaseline = args[0] === '--write-major-baseline';
const url = writeBaseline ? args[1] : args[0];
if (!url) { console.error('usage: node scripts/progression-check.mjs [--write-major-baseline] <url>'); process.exit(2); }
const baselinePath = fileURLToPath(new URL('./progression-major-baseline.json', import.meta.url));

const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const LETTER_PITCH = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const pitchOf = (n) => {
  const m = /^([A-G])(#*|b*)$/.exec(n);
  if (!m) return NaN;
  const acc = m[2].startsWith('#') ? m[2].length : -m[2].length;
  return (((LETTER_PITCH[m[1]] + acc) % 12) + 12) % 12;
};
const spellPitch = (letterIdx, pitch) => {
  let off = (((pitch - LETTER_PITCH[LETTERS[letterIdx]]) % 12) + 12) % 12;
  if (off > 6) off -= 12;
  return LETTERS[letterIdx] + (off >= 0 ? '#'.repeat(off) : 'b'.repeat(-off));
};
const NATURAL_MINOR = [0, 2, 3, 5, 7, 8, 10];
const MINOR_NUMERALS = ['i', 'ii°', 'III', 'iv', 'v', 'VI', 'VII'];
const MINOR_QUALITY = ['m', 'dim', '', 'm', 'm', '', ''];
const PATTERN_NAMES = ['Pop Anthem', 'Classic Rock', 'Metal', 'Rock Ballad', 'Pop Punk', 'Cinematic',
  'Pop Hybrid', 'Pop Crossover', 'Aeolian Modal', 'Ballad', 'Modal Rock', 'Mixolydian Rock', 'Flamenco',
  'Country Classic', 'Nashville Turnaround'];

// [label on the circle, tonic as shown]
const MINOR_KEYS = [['Am', 'A'], ['Em', 'E'], ['Bm', 'B'], ['F#m', 'F#'], ['C#m', 'C#'], ['G#m', 'G#'],
  ['Ebm/D#m', 'D#'], ['Bbm', 'Bb'], ['Fm', 'F'], ['Cm', 'C'], ['Gm', 'G'], ['Dm', 'D']];
const MAJOR_KEYS = ['C', 'G', 'D', 'A', 'E', 'B', 'F#/Gb', 'Db', 'Ab', 'Eb', 'Bb', 'F'];

// The key's natural minor scale, spelled with one letter per degree from the tonic.
function minorScale(tonic) {
  const t = pitchOf(tonic), l = LETTERS.indexOf(tonic[0]);
  return NATURAL_MINOR.map((iv, d) => spellPitch((l + d) % 7, (t + iv) % 12));
}
// What a numeral must show in this key: { chord, notes } or null if it is not allowed.
function expected(scale, numeral) {
  if (numeral === 'i7') return { chord: scale[0] + 'm7', notes: [scale[0], scale[2], scale[4], scale[6]] };
  const d = MINOR_NUMERALS.indexOf(numeral);
  if (d === -1) return null;
  return { chord: scale[d] + MINOR_QUALITY[d], notes: [scale[d], scale[(d + 2) % 7], scale[(d + 4) % 7]] };
}

// The app's fret shapes, which are both the diagram and what the player sounds: the real
// src/lib/chordDiagrams.ts, compiled here with the project's own TypeScript (a devDependency
// already) and imported from memory, so it runs on Node 20 (no .ts loading) and tests the exact
// getChordDiagram the components call. The file has no imports, so it compiles on its own.
let getChordDiagram = null;
if (!writeBaseline) {
  const { default: ts } = await import('typescript');
  const src = readFileSync(fileURLToPath(new URL('../src/lib/chordDiagrams.ts', import.meta.url)), 'utf8');
  const { outputText } = ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    fileName: 'chordDiagrams.ts',
  });
  ({ getChordDiagram } = await import('data:text/javascript;base64,' + Buffer.from(outputText).toString('base64')));
  if (typeof getChordDiagram !== 'function') throw new Error('chordDiagrams.ts did not export getChordDiagram');
}
const STRING_PITCH = [4, 9, 2, 7, 11, 4]; // E A D G B E
const fretPitches = (frets) =>
  [...new Set(frets.map((f, s) => (f < 0 ? null : (STRING_PITCH[s] + f) % 12)).filter((p) => p !== null))].sort((a, b) => a - b);
const pitchSet = (notes) => [...new Set(notes.map(pitchOf))].sort((a, b) => a - b);
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

// Read everything the page shows for the selected key and pattern.
const readPage = (page) => page.evaluate(() => {
  const h3 = [...document.querySelectorAll('h3')].find((h) => h.textContent.trim() === 'Chord Progression');
  const box = h3.parentElement;
  const select = box.querySelector('#pattern-select');
  const description = select.parentElement.querySelector('p').textContent;
  const cells = [...box.querySelector(':scope > div.flex.flex-wrap').children].map((c) => {
    const card = c.children[0];
    return { numeral: card.children[0].textContent, chord: card.children[1].textContent, notes: card.children[2].textContent };
  });
  const diagrams = [...box.querySelectorAll('.grid.grid-cols-2 > div')].map((d) => ({
    chord: d.children[0].textContent, numeral: d.children[1].textContent, noDiagram: d.textContent.includes('No diagram'),
  }));
  const h4 = [...document.querySelectorAll('h4')].find((h) => h.textContent.trim() === 'Progression Player');
  const player = h4.closest('.rounded-lg');
  const playerCells = [...player.querySelector(':scope > div.flex.flex-wrap').children].map((c) => ({
    numeral: c.children[0].textContent, chord: c.children[1].textContent,
  }));
  const options = [...select.options].map((o) => o.value);
  return { description, cells, diagrams, playerCells, options };
});

const launch = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' };
const browser = await chromium.launch({ ...launch, headless: true });
const failures = [];
let combos = 0;
let audioChords = 0;
const baseline = {};
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  // Record AudioParam .value writes; each synthesized note sets f, 2f and 3f in a row.
  await page.addInitScript(() => {
    window.__freqs = [];
    const d = Object.getOwnPropertyDescriptor(AudioParam.prototype, 'value');
    Object.defineProperty(AudioParam.prototype, 'value', {
      configurable: true, get: d.get,
      set(v) { window.__freqs.push([v, performance.now()]); d.set.call(this, v); },
    });
  });
  await page.goto(url, { waitUntil: 'networkidle' });

  const selectKey = async (label) => {
    const esc = label.replace(/[#/]/g, (c) => '\\' + c);
    const t = page.locator('svg[viewBox="0 0 400 400"] text').filter({ hasText: new RegExp(`^${esc}$`) });
    const b = await t.boundingBox();
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.move(0, 0);
  };
  const selectPattern = (name) => page.locator('#pattern-select').selectOption(name);

  // ---------- Major keys: identical to the baseline from main ----------
  const want = writeBaseline ? null : JSON.parse(readFileSync(baselinePath, 'utf8'));
  for (const key of MAJOR_KEYS) {
    await selectKey(key);
    const heading = (await page.locator('h2').nth(1).innerText()).trim();
    if (!heading.endsWith(' Major')) failures.push(`${key}: heading "${heading}" is not a major key`);
    for (const name of PATTERN_NAMES) {
      await selectPattern(name);
      const r = await readPage(page);
      const got = {
        description: r.description,
        chords: r.cells.map((c) => `${c.numeral}:${c.chord}(${c.notes})`).join(' '),
        player: r.playerCells.map((c) => `${c.numeral}:${c.chord}`).join(' '),
        diagrams: r.diagrams.map((c) => `${c.chord}/${c.numeral}${c.noDiagram ? '!nodiagram' : ''}`).join(' '),
      };
      baseline[`${key} | ${name}`] = got;
      combos++;
      if (want) {
        const w = want[`${key} | ${name}`];
        if (!w) { failures.push(`${key} ${name}: not in the major baseline`); continue; }
        for (const f of Object.keys(w)) {
          if (w[f] !== got[f]) failures.push(`${key} ${name}: ${f} changed\n      main: ${w[f]}\n      now:  ${got[f]}`);
        }
      }
    }
  }
  if (writeBaseline) {
    writeFileSync(baselinePath, JSON.stringify(baseline, null, 2) + '\n');
    console.log(`wrote ${Object.keys(baseline).length} major key/pattern entries to ${baselinePath}`);
    process.exit(0);
  }
  if (Object.keys(want).length !== combos) failures.push(`major baseline has ${Object.keys(want).length} entries, checked ${combos}`);

  // ---------- Minor keys: only the key's own chords ----------
  for (const [label, tonic] of MINOR_KEYS) {
    await selectKey(label);
    const scale = minorScale(tonic);
    const heading = (await page.locator('h2').nth(1).innerText()).trim();
    if (heading !== `Key of ${tonic}m`) failures.push(`${label}: heading "${heading}"`);
    // The key's chord row, as rendered (cross-check: a progression may only use these, plus i7).
    const row = await page.locator('.grid-cols-4 > button').evaluateAll((bs) => bs.map((b) => b.children[1].textContent.trim()));
    for (const name of PATTERN_NAMES) {
      const fail = (msg) => failures.push(`${tonic}m ${name}: ${msg}`);
      await selectPattern(name);
      const r = await readPage(page);
      combos++;
      if (r.options.join('|') !== PATTERN_NAMES.join('|')) fail(`picker labels changed: ${r.options.join(', ')}`);
      if (r.cells.length === 0) fail('no chords shown');
      const shown = r.cells.map((c) => `${c.numeral} ${c.chord}`).join(' → ');
      r.cells.forEach((c, i) => {
        const e = expected(scale, c.numeral);
        if (!e) { fail(`step ${i + 1} numeral "${c.numeral}" is not a natural-minor numeral (${shown})`); return; }
        if (c.chord !== e.chord) fail(`step ${i + 1} ${c.numeral} shows ${c.chord}, the key's ${c.numeral} is ${e.chord} (${shown})`);
        if (c.notes !== e.notes.join('-')) fail(`step ${i + 1} ${c.numeral} notes ${c.notes}, want ${e.notes.join('-')}`);
        if (c.numeral !== 'i7' && !row.includes(c.chord)) fail(`step ${i + 1} ${c.chord} is not in the key's chord row (${row.join(' ')})`);
      });
      const numerals = r.cells.map((c) => c.numeral).join(' – ');
      if (r.description !== numerals) fail(`description "${r.description}" does not match the chords' numerals "${numerals}"`);
      const p = r.playerCells.map((c) => `${c.numeral} ${c.chord}`).join(' → ');
      if (p !== shown) fail(`player shows ${p}, progression shows ${shown}`);
      const unique = [...new Map(r.cells.map((c) => [c.chord, c])).values()];
      const dg = r.diagrams.map((d) => `${d.chord}/${d.numeral}`).join(' ');
      const wantDg = unique.map((c) => `${c.chord}/${c.numeral}`).join(' ');
      if (dg !== wantDg) fail(`diagrams ${dg}, want ${wantDg}`);
      for (const d of r.diagrams) if (d.noDiagram) fail(`"No diagram" for ${d.chord}`);
      for (const c of unique) {
        const shape = getChordDiagram(c.chord);
        if (!shape) { fail(`no fret shape for ${c.chord}`); continue; }
        const got = fretPitches(shape.frets), wantP = pitchSet(c.notes.split('-'));
        if (!same(got, wantP)) fail(`${c.chord} diagram/audio pitch classes ${got} != notes ${c.notes} (${wantP})`);
      }
    }
  }

  // ---------- Audio: what the player actually strums, in order ----------
  const beats = page.locator('label', { hasText: 'Beats per chord:' }).locator('..');
  await beats.getByRole('button', { name: '2', exact: true }).click();
  const playBtn = page.getByRole('button', { name: /^(Play|Stop)$/ }).last();
  for (const [label, tonic, name] of [['Am', 'A', 'Pop Anthem'], ['Ebm/D#m', 'D#', 'Pop Anthem'], ['Ebm/D#m', 'D#', 'Pop Hybrid'], ['Bbm', 'Bb', 'Nashville Turnaround']]) {
    const fail = (msg) => failures.push(`audio ${tonic}m ${name}: ${msg}`);
    await selectKey(label);
    await selectPattern(name);
    const r = await readPage(page);
    await page.evaluate(() => { window.__freqs = []; });
    await playBtn.click();
    const ms = 60000 / 100 * 2; // default 100 BPM, 2 beats per chord
    await page.waitForTimeout(ms * r.cells.length + 400);
    await playBtn.click();
    const vals = await page.evaluate(() => window.__freqs);
    // Fundamentals: a value followed by 2x and 3x of itself.
    const notes = [];
    for (let i = 0; i + 2 < vals.length; i++) {
      const [f, t] = vals[i];
      if (f > 20 && Math.abs(vals[i + 1][0] - 2 * f) < 0.01 && Math.abs(vals[i + 2][0] - 3 * f) < 0.01) {
        notes.push([((Math.round(12 * Math.log2(f / 261.6256)) % 12) + 12) % 12, t]);
        i += 2;
      }
    }
    const groups = [];
    for (const [pc, t] of notes) {
      const g = groups[groups.length - 1];
      if (g && t - g.t < 300) g.pcs.add(pc); else groups.push({ t, pcs: new Set([pc]) });
    }
    if (groups.length < r.cells.length) { fail(`${groups.length} chords sounded, want ${r.cells.length}`); continue; }
    r.cells.forEach((c, i) => {
      const got = [...groups[i].pcs].sort((a, b) => a - b), wantP = pitchSet(c.notes.split('-'));
      if (!same(got, wantP)) fail(`chord ${i + 1} (${c.chord}) sounded pitch classes ${got}, want ${wantP}`);
      else audioChords++;
    });
  }
} finally {
  await browser.close();
}

if (failures.length) {
  console.error(`progression check FAILED (${failures.length}):\n  - ${failures.join('\n  - ')}`);
  process.exit(1);
}
console.log(`progression check passed: ${combos} key/pattern combinations (12 major identical to main, 12 minor diatonic), ${audioChords} chords checked by audio`);
