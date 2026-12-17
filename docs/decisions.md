# Decisions

The choices made so far and why. Newest last.

## License: MIT

The repo is public and meant to be reused, so it carries the MIT license (`LICENSE`).

## Lint: zero problems without disabling rules (2026-12)

`npm run lint` had 3 errors and 5 warnings. They were fixed in code, with no
`eslint-disable` comments and no config changes:

- The metronome and progression player used to restart by calling `stop()` then `start()`
  inside an effect (setState in an effect). Each now has one scheduler effect that runs a
  `setInterval(scheduleBeat, 25)` while `isPlaying` is true and clears it in the cleanup.
  The restart triggers are unchanged: start, BPM, beats per measure (metronome); start,
  BPM, beats per chord, progression (player).
- The progression player's effect resumes both audio contexts before each (re)start, as
  the old `start()` did, so a context suspended mid-session (mobile interruptions) recovers
  on a tempo or pattern change. A `cancelled` flag keeps a stale run from starting an
  interval. If a resume rejects, the player returns to Play and resets (what the old
  stop()+failed start() did) and rethrows so the error is still reported.
- Known, accepted difference: on a restart while playing, the beat display and chord
  highlight reset on the first tick (about 20 to 30 ms later than before), and during a
  deliberately delayed audio resume the player shows Stop rather than Play.

## Dependencies: Next 16.5.2, exact pins (2026-12)

All Dependabot alerts were closed by moving `next` and `eslint-config-next` together from
16.1.1 to 16.5.2 (exact pins) and refreshing the lockfile within existing ranges. No
`overrides`, no `--force`, no major upgrades. `npm audit` reports 0 vulnerabilities.

## Polish pass (2026-12)

- **Contrast.** The "Circle of Fifths" heading and the Major/Minor legend used
  `text-gray-800`/`700` with `dark:` overrides, so with a light OS colour scheme they were
  dark on dark (about 1.15:1). They now use the dark-scheme colours always (10.2:1 and
  8.0:1). Only those were in scope; other low-contrast text found by the audit is listed
  in the hand-over, not changed.
- **Key spelling.** Chords were always spelled with sharps, so 7 keys had a heading that
  disagreed with their chords (e.g. Key of Db Major with C#, D#m ...). Now flat keys
  (F, Bb, Eb, Ab, Db; Dm, Gm, Cm, Fm, Bbm) are spelled with flats. The two dual-labelled
  segments use their sharp name, which matches the existing sharp note data: F#/Gb is shown
  as F#, Ebm/D#m as D#m (6 sharps; Ebm would need Cb). Borrowed chords in sharp keys keep
  sharp spelling (e.g. D Metal: D#), as before.
- **Metronome sound and volume** apply on the next click while playing: the interval calls
  the latest `scheduleBeat` through a ref each tick instead of a snapshot. The progression
  player has no sound or volume controls, so it is unchanged.
- **Chord diagrams.** Minor 7th shapes added for all 12 roots (the i7 in minor-key Pop
  Hybrid was the only chord without a diagram).
- **Strumming counts** come from the time signature (cells per beat), so 16th Note Rock
  counts 1 e & a ... 4 e & a.
- **Hydration.** Circle SVG coordinates are rounded to 0.01 so server and browser render
  identical attribute strings.
- **Favicon.** The 4.8 MB `public/favicon.png` was replaced by `src/app/favicon.ico`
  (16/32/48) and `src/app/apple-icon.png` (180) of the same logo, about 30 KB in total,
  using Next's app/ icon file conventions instead of `metadata.icons`.
- **Verify.** `npm run verify` = lint (0 warnings) + build + headless behaviour check.
  `playwright-core` 1.66.0 was added as an exact-pinned devDependency for it (no browser
  download; it drives the installed Chrome). Agents read `CLAUDE.md` first.
- **Repo hygiene.** `.claude/settings.local.json` is no longer tracked; it, `next-env.d.ts`
  and `AGENTS.md` (written by `next dev` 16.5) are git-ignored.

## Polish round 2 (2026-12)

- **Spelling rule.** Diatonic chords use letter names: scale degree n takes the n-th letter
  after the tonic's letter, so each key's seven chord roots use every letter A-G once, and
  each triad's notes are the scale's root, third and fifth. So F# major's vii° and D#m's ii°
  are E#dim (E#-G#-B), not Fdim, and C#, A#m in those keys contain E#. Diatonic chords in
  progressions are spelled the same way; borrowed chords keep the sharp/flat rule above.
  The chord detail text names the key as the heading does (D#m, F#). `scripts/spelling-check.mjs`
  checks all 24 keys in the running app against these rules.
- **Verify port.** `npm run verify` starts its own `next start` from the build it just made on
  `VERIFY_PORT` (default 3123). If that port is in use it stops before building, with exit
  code 1; it never tests a server it didn't start. Its server listens on 127.0.0.1 only and every
  check uses that same URL. Before the checks, after each one and just before passing, it proves
  ownership (this checkout's BUILD_ID manifest is served byte-for-byte, a made-up build ID 404s,
  and no other process is listening on the port) and fails with "not our server" otherwise.
  Checks run as async child processes, so if its server dies mid-check verify fails at once.
