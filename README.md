# Circle of Fifths Guitar Practice

**Pick a key on the circle of fifths and get its chords, guitar chord shapes, common progressions to play along with, strumming patterns and a metronome, all on one page.**

### [▶ Live demo: circle-of-fifths-app-two.vercel.app](https://circle-of-fifths-app-two.vercel.app)

Runs in the browser. No sign-up, nothing to install.

![Circle of Fifths Guitar Practice with G major selected: the circle, the chords in G major, the G chord diagram and the Pop Anthem progression](docs/screenshot.png)

## Features

- **Interactive circle of fifths.** The outer ring has the 12 major keys and the inner ring has their relative minors. Click any segment to select that key.
- **Chords in the key.** Shows the seven diatonic chords with Roman numerals (I, ii, iii … vii°) and the notes in each chord, spelled to match the key: flats in flat keys (Db, Bbm …), sharps elsewhere (F#, D#m).
- **Guitar chord diagrams you can hear.** Click a chord to see its fingering (open and muted strings, colour-coded fingers 1 to 4) and press **Play** to hear it strummed.
- **15 chord progressions.** Pop Anthem (I–V–vi–IV), Classic Rock, Metal, Pop Punk, Flamenco, Nashville Turnaround and more, spelled out in the selected key, with a chord diagram for every chord. In a minor key each pattern plays a natural-minor version built only from that key's seven chords (Pop Anthem becomes i–VI–III–VII).
- **Progression player.** Loops the progression with a click track. The first beat of each chord is accented and the chord sounds on it. Choose 2, 4 or 8 beats per chord, and follow the highlighted chord and beat.
- **19 strumming patterns.** From Basic Down and Folk/Country to Reggae, Metal Gallop, a 3/4 Waltz and 16th-note rock, shown as a down / up / mute / rest grid. Each cell is counted in eighths (1 & 2 & …) or, for 16th Note Rock, sixteenths (1 e & a 2 e & a …). Patterns are shown, not played.
- **Metronome.** 40 to 240 BPM with a slider, ±5 buttons and 60/80/100/120/140 presets. 2, 3, 4, 6 or 8 beats per measure with an accented first beat. Click, Beep, Wood Block or Cowbell sounds, and a volume control. Sound and volume changes apply right away, even while it is playing. The progression player uses the same tempo.
- **Built-in theory notes.** Short explanations of what the circle of fifths is, relative minors, and why some chord names use enharmonic spellings (for example, in G#m the V chord is written D#, not Eb).

All sound is synthesized in the browser with the Web Audio API. There are no audio samples and no backend.

## Run it locally

Requires Node.js 20.9 or newer (Next.js 16's minimum).

```bash
npm ci          # install the exact dependency versions from package-lock.json
npm run dev     # start the dev server at http://localhost:3000
npm run build   # production build
npm run start   # serve the production build
npm run lint    # ESLint
npm run verify  # lint + build + headless behaviour and 24-key spelling checks (needs Google Chrome)
```

Contributors and coding agents: see [CLAUDE.md](CLAUDE.md) for how to verify changes and what not to change, and [docs/decisions.md](docs/decisions.md) for why things are the way they are.

## Tech stack

Next.js 16 (App Router, Turbopack) · React 19 · TypeScript · Tailwind CSS 4 · Web Audio API · deployed on Vercel

## Project structure

```
src/
  app/
    layout.tsx              page metadata and fonts
    favicon.ico, apple-icon.png  site icons
    page.tsx                main page: holds the selected key, tempo and progression state
    globals.css             Tailwind import and base styles
  components/
    CircleOfFifths.tsx      clickable SVG circle and the theory explanation
    ChordDisplay.tsx        diatonic chords for the selected key, with a playable diagram
    ChordDiagram.tsx        SVG guitar chord diagram
    ProgressionDisplay.tsx  progression picker, chord sequence and diagrams
    ProgressionPlayer.tsx   loops a progression with a click track
    StrummingPattern.tsx    strumming pattern library and beat grid
    Metronome.tsx           metronome with tempo, meter, sound and volume
  lib/
    musicTheory.ts          scales, diatonic chords and the progression patterns
    chordDiagrams.ts        guitar chord fingerings
    audioEngine.ts          Web Audio chord synthesis
public/                     static assets
scripts/                    npm run verify and its headless behaviour and spelling checks
docs/screenshot.png         the screenshot above
docs/decisions.md           design decisions
```

## License

MIT. See [LICENSE](LICENSE).
