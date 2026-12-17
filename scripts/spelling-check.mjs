// 24-key chord-spelling check for the circle-of-fifths app.
// Usage: node scripts/spelling-check.mjs <url>   (npm run verify starts a server and calls this)
// Needs Google Chrome (playwright-core channel "chrome"), or set CHROME_PATH.
//
// For every key on the circle (12 major, 12 minor) it clicks the key and reads the rendered
// "Chords in ..." grid, then checks the spelling against music-theory rules computed here,
// independently of the app's code:
//   - the heading names the key (dual segments use their sharp name: F#, D#m);
//   - the 7 chord roots use the 7 letters in order from the tonic's letter (each letter once);
//   - each root is the right pitch for its scale degree (major / natural minor);
//   - each chord has the right quality suffix ('', m, dim) for its degree;
//   - each chord's notes are root, third, fifth: letters root+2 and root+4, right pitches;
//   - no double sharps/flats, and a key never mixes sharps and flats;
//   - the detail text under a selected chord names the key as the heading does.
// Exits 1 and lists every failure if any check fails.
import { chromium } from 'playwright-core';

const url = process.argv[2];
if (!url) { console.error('usage: node scripts/spelling-check.mjs <url>'); process.exit(2); }

const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const LETTER_PITCH = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const pitchOf = (n) => {
  const m = /^([A-G])(#*|b*)$/.exec(n);
  if (!m) return NaN;
  const acc = m[2].startsWith('#') ? m[2].length : -m[2].length;
  return (((LETTER_PITCH[m[1]] + acc) % 12) + 12) % 12;
};
const SCALE = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10] };
const QUALITY = { major: ['', 'm', 'm', '', '', 'm', 'dim'], minor: ['m', 'dim', '', 'm', 'm', '', ''] };
const TRIAD = { '': [0, 4, 7], m: [0, 3, 7], dim: [0, 3, 6] };

// [label on the circle, tonic as it should be shown, mode]
const KEYS = [
  ['C', 'C', 'major'], ['G', 'G', 'major'], ['D', 'D', 'major'], ['A', 'A', 'major'],
  ['E', 'E', 'major'], ['B', 'B', 'major'], ['F#/Gb', 'F#', 'major'], ['Db', 'Db', 'major'],
  ['Ab', 'Ab', 'major'], ['Eb', 'Eb', 'major'], ['Bb', 'Bb', 'major'], ['F', 'F', 'major'],
  ['Am', 'A', 'minor'], ['Em', 'E', 'minor'], ['Bm', 'B', 'minor'], ['F#m', 'F#', 'minor'],
  ['C#m', 'C#', 'minor'], ['G#m', 'G#', 'minor'], ['Ebm/D#m', 'D#', 'minor'], ['Bbm', 'Bb', 'minor'],
  ['Fm', 'F', 'minor'], ['Cm', 'C', 'minor'], ['Gm', 'G', 'minor'], ['Dm', 'D', 'minor'],
];

// Spot expectations written out by hand (the reported bugs and their neighbours).
const EXACT = {
  'Ebm/D#m': 'D#m(D#-F#-A#) E#dim(E#-G#-B) F#(F#-A#-C#) G#m(G#-B-D#) A#m(A#-C#-E#) B(B-D#-F#) C#(C#-E#-G#)',
  'F#/Gb': 'F#(F#-A#-C#) G#m(G#-B-D#) A#m(A#-C#-E#) B(B-D#-F#) C#(C#-E#-G#) D#m(D#-F#-A#) E#dim(E#-G#-B)',
  'Db': 'Db(Db-F-Ab) Ebm(Eb-Gb-Bb) Fm(F-Ab-C) Gb(Gb-Bb-Db) Ab(Ab-C-Eb) Bbm(Bb-Db-F) Cdim(C-Eb-Gb)',
  'C': 'C(C-E-G) Dm(D-F-A) Em(E-G-B) F(F-A-C) G(G-B-D) Am(A-C-E) Bdim(B-D-F)',
};

const launch = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' };
const browser = await chromium.launch({ ...launch, headless: true });
const failures = [];
let keysChecked = 0;
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.goto(url, { waitUntil: 'networkidle' });

  const selectKey = async (label) => {
    const esc = label.replace(/[#/]/g, (c) => '\\' + c);
    const t = page.locator('svg[viewBox="0 0 400 400"] text').filter({ hasText: new RegExp(`^${esc}$`) });
    const b = await t.boundingBox();
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.move(0, 0);
  };
  const buttons = page.locator('.grid-cols-4 > button');

  for (const [label, tonic, mode] of KEYS) {
    const fail = (msg) => failures.push(`${label}: ${msg}`);
    await selectKey(label);
    const display = tonic + (mode === 'minor' ? 'm' : '');
    const want = `Key of ${display}${mode === 'major' ? ' Major' : ''}`;
    const heading = (await page.locator('h2').nth(1).innerText()).trim();
    if (heading !== want) fail(`heading "${heading}", want "${want}"`);

    const cells = await buttons.evaluateAll((bs) => bs.map((b) => ({
      numeral: b.children[0].textContent.trim(),
      chord: b.children[1].textContent.trim(),
      notes: b.children[2].textContent.trim().split('-'),
    })));
    if (cells.length !== 7) { fail(`${cells.length} chords shown, want 7`); continue; }

    const tonicLetter = LETTERS.indexOf(tonic[0]);
    const tonicPitch = pitchOf(tonic);
    const accidentals = new Set();
    cells.forEach((c, i) => {
      const quality = QUALITY[mode][i];
      const root = c.chord.slice(0, c.chord.length - quality.length);
      if (!c.chord.endsWith(quality) || !/^[A-G](#|b)?$/.test(root)) {
        fail(`degree ${i + 1} chord "${c.chord}", want a single-accidental root + "${quality}"`);
        return;
      }
      const wantLetter = LETTERS[(tonicLetter + i) % 7];
      if (root[0] !== wantLetter) fail(`degree ${i + 1} chord "${c.chord}" uses letter ${root[0]}, want ${wantLetter}`);
      const rootPitch = (tonicPitch + SCALE[mode][i]) % 12;
      if (pitchOf(root) !== rootPitch) fail(`degree ${i + 1} chord "${c.chord}" has the wrong pitch`);
      if (c.notes.length !== 3) { fail(`"${c.chord}" notes ${c.notes.join('-')}, want 3 notes`); return; }
      c.notes.forEach((n, j) => {
        const wantNoteLetter = LETTERS[(LETTERS.indexOf(root[0]) + 2 * j) % 7];
        if (!/^[A-G](#|b)?$/.test(n)) fail(`"${c.chord}" note "${n}" is not a single-accidental note name`);
        if (n[0] !== wantNoteLetter) fail(`"${c.chord}" notes ${c.notes.join('-')}: note ${j + 1} should use letter ${wantNoteLetter}`);
        if (pitchOf(n) !== (rootPitch + TRIAD[quality][j]) % 12) fail(`"${c.chord}" notes ${c.notes.join('-')}: note ${j + 1} has the wrong pitch`);
        if (n.length > 1) accidentals.add(n[1]);
      });
      if (root.length > 1) accidentals.add(root[1]);
    });
    if (accidentals.size > 1) fail('mixes sharps and flats');

    const summary = cells.map((c) => `${c.chord}(${c.notes.join('-')})`).join(' ');
    if (EXACT[label] && summary !== EXACT[label]) fail(`chords\n    got  ${summary}\n    want ${EXACT[label]}`);

    // Detail text under a selected chord (ii / ii° and vii° / VII), then deselect.
    for (const i of [1, 6]) {
      await buttons.nth(i).click();
      const wantDetail = `${cells[i].numeral} chord in ${display}${mode === 'major' ? ' Major' : ''}`;
      const detail = page.locator('p').filter({ hasText: / chord in / });
      const text = (await detail.innerText()).trim();
      if (text !== wantDetail) fail(`detail text "${text}", want "${wantDetail}"`);
      await buttons.nth(i).click();
    }

    keysChecked++;
    console.log(`${failures.some((f) => f.startsWith(label + ':')) ? 'FAIL' : 'ok  '} ${display.padEnd(4)} ${summary}`);
  }
} catch (e) {
  failures.push('error: ' + e.message);
} finally {
  await browser.close();
}

if (failures.length) {
  console.error(`\nspelling check FAILED (${failures.length} problems):\n` + failures.map((f) => '  ' + f).join('\n'));
  process.exit(1);
}
console.log(`\nspelling check passed: ${keysChecked}/24 keys, 168 chords`);
