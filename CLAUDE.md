# CLAUDE.md

Guidance for coding agents (and people) working on this repo.

## What this is

A single-page Next.js 16 app: circle of fifths, diatonic chords with guitar diagrams,
chord progressions with a looping player, strumming patterns and a metronome. All sound
is synthesized with the Web Audio API; there is no backend. Deployed on Vercel from `main`.

## Run

```bash
npm ci            # exact versions from package-lock.json (Node 20.9+)
npm run dev       # http://localhost:3000
npm run build && npm run start
```

## Verify before you hand anything back

```bash
npm run verify
```

This runs, in order, and stops at the first failure:

0. a port check: if `VERIFY_PORT` (default 3123) is already in use, verify stops with exit code 1;
   it never tests a server it didn't start,
1. `npm run lint` with `--max-warnings=0` (must be 0 problems),
2. `npm run build`,
3. `scripts/behaviour-check.mjs`, then `scripts/spelling-check.mjs` (all 24 keys' diatonic
   chord spelling), then `scripts/progression-check.mjs` (every pattern in all 12 minor keys uses
   only the key's own chords with matching numerals, diagrams and audio; all 12 major keys match
   `scripts/progression-major-baseline.json`, recorded from main 8f7f41e) against its own
   `next start` of that build on `VERIFY_PORT`.

The behaviour check drives headless Google Chrome through `playwright-core` (set
`CHROME_PATH` to use another Chrome/Chromium binary). It instruments Web Audio and checks:
key selection and highlighting, chord spelling for enharmonic keys, that no chord shows
"No diagram", 16th-note counting, metronome tempo/meter/accents/sound/volume, the
progression player (loop, highlight, beat dots, tempo/pattern/beats-per-chord changes,
silent stop, rapid play/stop toggling), recovery from a suspended AudioContext, and a clean
console. To run it against a server you already started: `npm run check:behaviour -- http://localhost:3000`.

Also run `npm audit` (expected: 0 vulnerabilities) when dependencies change.

## Do not change without asking

- Dependency versions. `next` and `eslint-config-next` are exact pins and move together
  within 16.x; no major upgrades (Next 17, React 20, ESLint 10, Tailwind 5, TypeScript 6).
- ESLint or Next config, and never add `eslint-disable` comments to get lint to pass.
- Timing and playback behaviour: the 25 ms scheduler interval with 100 ms lookahead in
  `Metronome.tsx` and `ProgressionPlayer.tsx`, the progression loop and highlighting, and
  the progression player's resume / rejection handling (see docs/decisions.md).
- Layout. Colour-only changes for contrast are fine.
- Tests or checks in `scripts/` that judge your change; report a check that seems wrong.

## Where things are

- `src/lib/musicTheory.ts` scales, diatonic chords, progression patterns (`MINOR_PROGRESSIONS` is
  the minor-key version of each pattern), key spelling
- `src/lib/chordDiagrams.ts` guitar shapes (frets low E to high E, -1 muted, absolute fret numbers)
- `src/lib/audioEngine.ts` chord synthesis
- `src/components/*` UI; `src/app/page.tsx` holds key, tempo, pattern and beats-per-chord state
- `docs/decisions.md` why things are the way they are

Generated files are ignored and must not be committed: `next-env.d.ts`, `AGENTS.md`
(written by `next dev`), `.claude/settings.local.json`.