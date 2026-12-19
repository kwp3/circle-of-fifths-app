// All 12 chromatic notes
const CHROMATIC_NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

// Enharmonic equivalents mapping
const ENHARMONIC_MAP: Record<string, string> = {
  'Db': 'C#',
  'Eb': 'D#',
  'Gb': 'F#',
  'Ab': 'G#',
  'Bb': 'A#',
  'F#/Gb': 'F#',
  'Ebm/D#m': 'D#m',
};

// Keys written with flats. Every other key, including F#/Gb (shown as F#) and
// Ebm/D#m (shown as D#m), is written with sharps, matching CHROMATIC_NOTES.
const FLAT_MAJOR_KEYS = ['F', 'Bb', 'Eb', 'Ab', 'Db'];
const FLAT_MINOR_KEYS = ['Dm', 'Gm', 'Cm', 'Fm', 'Bbm'];

const SHARP_TO_FLAT: Record<string, string> = {
  'C#': 'Db',
  'D#': 'Eb',
  'F#': 'Gb',
  'G#': 'Ab',
  'A#': 'Bb',
};

// Whether chords in this key are spelled with flats (key as passed from the circle).
export function usesFlats(key: string, isMinor: boolean): boolean {
  const baseKey = key.split('/')[0];
  return isMinor ? FLAT_MINOR_KEYS.includes(baseKey) : FLAT_MAJOR_KEYS.includes(baseKey);
}

// Spell a sharp note name as a flat when the key uses flats.
function spell(note: string, flats: boolean): string {
  return flats ? SHARP_TO_FLAT[note] || note : note;
}

// The key name to show in headings, spelled the same way as its chords:
// 'F#/Gb' -> 'F#', 'Ebm/D#m' -> 'D#m', everything else unchanged.
export function getKeyDisplayName(key: string): string {
  if (key === 'Ebm/D#m') return 'D#m';
  return key.split('/')[0];
}

// Scale intervals (semitones from root)
const MAJOR_SCALE_INTERVALS = [0, 2, 4, 5, 7, 9, 11];
const MINOR_SCALE_INTERVALS = [0, 2, 3, 5, 7, 8, 10];

// Chord qualities for each scale degree
const MAJOR_CHORD_QUALITIES = ['', 'm', 'm', '', '', 'm', 'dim'];
const MINOR_CHORD_QUALITIES = ['m', 'dim', '', 'm', 'm', '', ''];

// Roman numerals for display
export const MAJOR_NUMERALS = ['I', 'ii', 'iii', 'IV', 'V', 'vi', 'vii°'];
export const MINOR_NUMERALS = ['i', 'ii°', 'III', 'iv', 'v', 'VI', 'VII'];

// Normalize key to use sharps
function normalizeKey(key: string): string {
  const baseKey = key.split('/')[0];
  const isMinor = baseKey.endsWith('m');
  const root = isMinor ? baseKey.slice(0, -1) : baseKey;
  const normalized = ENHARMONIC_MAP[root] || root;
  return isMinor ? normalized + 'm' : normalized;
}

// Get the root note from a key
function getRootNote(key: string): string {
  const normalized = normalizeKey(key);
  const isMinor = normalized.endsWith('m');
  return isMinor ? normalized.slice(0, -1) : normalized;
}

// Letter-name spelling: scale degree n uses the n-th letter after the tonic's letter, so
// every scale uses each letter A-G exactly once (F# major and D#m have E#, not F).
const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const LETTER_PITCHES = [0, 2, 4, 5, 7, 9, 11];

// Name a pitch class (0-11) with the given letter plus the accidental it needs.
function spellWithLetter(letterIndex: number, pitch: number): string {
  let offset = (((pitch - LETTER_PITCHES[letterIndex]) % 12) + 12) % 12;
  if (offset > 6) offset -= 12;
  return LETTERS[letterIndex] + (offset >= 0 ? '#'.repeat(offset) : 'b'.repeat(-offset));
}

// Get scale notes for a given key, spelled with the key's letter names
export function getScaleNotes(key: string, isMinor: boolean): string[] {
  const root = getRootNote(key);
  const rootIndex = CHROMATIC_NOTES.indexOf(root);
  if (rootIndex === -1) return [];
  const displayName = getKeyDisplayName(key);
  const tonic = isMinor ? displayName.replace(/m$/, '') : displayName;
  const tonicLetter = LETTERS.indexOf(tonic[0]);
  const intervals = isMinor ? MINOR_SCALE_INTERVALS : MAJOR_SCALE_INTERVALS;
  return intervals.map((interval, degree) =>
    spellWithLetter((tonicLetter + degree) % 7, (rootIndex + interval) % 12));
}

// Get the notes that make up a chord
export function getChordNotes(root: string, quality: string): string[] {
  const normalizedRoot = ENHARMONIC_MAP[root] || root;
  const rootIndex = CHROMATIC_NOTES.indexOf(normalizedRoot);
  if (rootIndex === -1) return [];

  let intervals: number[];

  switch (quality) {
    case 'm':
      intervals = [0, 3, 7];
      break;
    case 'dim':
      intervals = [0, 3, 6];
      break;
    case '7':
      intervals = [0, 4, 7, 10];
      break;
    case 'maj7':
      intervals = [0, 4, 7, 11];
      break;
    case 'm7':
      intervals = [0, 3, 7, 10];
      break;
    default:
      intervals = [0, 4, 7];
  }

  return intervals.map(interval => {
    const noteIndex = (rootIndex + interval) % 12;
    return CHROMATIC_NOTES[noteIndex];
  });
}

// Get all diatonic chords for a key
export function getDiatonicChords(key: string, isMinor: boolean): {
  numeral: string;
  chord: string;
  notes: string[];
  quality: string;
}[] {
  const scaleNotes = getScaleNotes(key, isMinor);
  const qualities = isMinor ? MINOR_CHORD_QUALITIES : MAJOR_CHORD_QUALITIES;
  const numerals = isMinor ? MINOR_NUMERALS : MAJOR_NUMERALS;

  // Triads are stacked thirds of the scale, so chord tones keep the key's letter names.
  return scaleNotes.map((note, index) => {
    const quality = qualities[index];
    const notes = [scaleNotes[index], scaleNotes[(index + 2) % 7], scaleNotes[(index + 4) % 7]];
    return { numeral: numerals[index], chord: note + quality, notes, quality };
  });
}

// Chord definition for progressions (supports borrowed chords)
interface ChordDef {
  numeral: string;        // Display numeral (e.g., "bVII", "V7/vi")
  semitones: number;      // Semitones from root
  quality: '' | 'm' | 'dim' | '7' | 'maj7' | 'm7';
}

// Chord progression patterns with full chord definitions
export interface ProgressionPattern {
  name: string;
  description: string;
  chords: ChordDef[];
}

export const PROGRESSION_PATTERNS: ProgressionPattern[] = [
  {
    name: 'Pop Anthem',
    description: 'I – V – vi – IV',
    chords: [
      { numeral: 'I', semitones: 0, quality: '' },
      { numeral: 'V', semitones: 7, quality: '' },
      { numeral: 'vi', semitones: 9, quality: 'm' },
      { numeral: 'IV', semitones: 5, quality: '' },
    ],
  },
  {
    name: 'Classic Rock',
    description: 'I – IV – V – I',
    chords: [
      { numeral: 'I', semitones: 0, quality: '' },
      { numeral: 'IV', semitones: 5, quality: '' },
      { numeral: 'V', semitones: 7, quality: '' },
      { numeral: 'I', semitones: 0, quality: '' },
    ],
  },
  {
    name: 'Metal',
    description: 'i – bII – bIII – bVII',
    chords: [
      { numeral: 'i', semitones: 0, quality: 'm' },
      { numeral: 'bII', semitones: 1, quality: '' },
      { numeral: 'bIII', semitones: 3, quality: '' },
      { numeral: 'bVII', semitones: 10, quality: '' },
    ],
  },
  {
    name: 'Rock Ballad',
    description: 'I – iii – IV – V',
    chords: [
      { numeral: 'I', semitones: 0, quality: '' },
      { numeral: 'iii', semitones: 4, quality: 'm' },
      { numeral: 'IV', semitones: 5, quality: '' },
      { numeral: 'V', semitones: 7, quality: '' },
    ],
  },
  {
    name: 'Pop Punk',
    description: 'vi – IV – I – V',
    chords: [
      { numeral: 'vi', semitones: 9, quality: 'm' },
      { numeral: 'IV', semitones: 5, quality: '' },
      { numeral: 'I', semitones: 0, quality: '' },
      { numeral: 'V', semitones: 7, quality: '' },
    ],
  },
  {
    name: 'Cinematic',
    description: 'I – III – IV – iv',
    chords: [
      { numeral: 'I', semitones: 0, quality: '' },
      { numeral: 'III', semitones: 4, quality: '' },
      { numeral: 'IV', semitones: 5, quality: '' },
      { numeral: 'iv', semitones: 5, quality: 'm' },
    ],
  },
  {
    name: 'Pop Hybrid',
    description: 'I – V – vi – I7 – IV – iv – I',
    chords: [
      { numeral: 'I', semitones: 0, quality: '' },
      { numeral: 'V', semitones: 7, quality: '' },
      { numeral: 'vi', semitones: 9, quality: 'm' },
      { numeral: 'I7', semitones: 0, quality: '7' },
      { numeral: 'IV', semitones: 5, quality: '' },
      { numeral: 'iv', semitones: 5, quality: 'm' },
      { numeral: 'I', semitones: 0, quality: '' },
    ],
  },
  {
    name: 'Pop Crossover',
    description: 'I – V7/vi – IV – iv – I',
    chords: [
      { numeral: 'I', semitones: 0, quality: '' },
      { numeral: 'V7/vi', semitones: 4, quality: '7' },
      { numeral: 'IV', semitones: 5, quality: '' },
      { numeral: 'iv', semitones: 5, quality: 'm' },
      { numeral: 'I', semitones: 0, quality: '' },
    ],
  },
  {
    name: 'Aeolian Modal',
    description: 'i – VI – III – VII',
    chords: [
      { numeral: 'i', semitones: 0, quality: 'm' },
      { numeral: 'VI', semitones: 8, quality: '' },
      { numeral: 'III', semitones: 3, quality: '' },
      { numeral: 'VII', semitones: 10, quality: '' },
    ],
  },
  {
    name: 'Ballad',
    description: 'I – bVII – IV – I',
    chords: [
      { numeral: 'I', semitones: 0, quality: '' },
      { numeral: 'bVII', semitones: 10, quality: '' },
      { numeral: 'IV', semitones: 5, quality: '' },
      { numeral: 'I', semitones: 0, quality: '' },
    ],
  },
  {
    name: 'Modal Rock',
    description: 'I – II – IV – bVII – I',
    chords: [
      { numeral: 'I', semitones: 0, quality: '' },
      { numeral: 'II', semitones: 2, quality: '' },
      { numeral: 'IV', semitones: 5, quality: '' },
      { numeral: 'bVII', semitones: 10, quality: '' },
      { numeral: 'I', semitones: 0, quality: '' },
    ],
  },
  {
    name: 'Mixolydian Rock',
    description: 'I – V – I – V – bVII – IV – bVII – IV',
    chords: [
      { numeral: 'I', semitones: 0, quality: '' },
      { numeral: 'V', semitones: 7, quality: '' },
      { numeral: 'I', semitones: 0, quality: '' },
      { numeral: 'V', semitones: 7, quality: '' },
      { numeral: 'bVII', semitones: 10, quality: '' },
      { numeral: 'IV', semitones: 5, quality: '' },
      { numeral: 'bVII', semitones: 10, quality: '' },
      { numeral: 'IV', semitones: 5, quality: '' },
    ],
  },
  {
    name: 'Flamenco',
    description: 'i – VII – VI – V',
    chords: [
      { numeral: 'i', semitones: 0, quality: 'm' },
      { numeral: 'VII', semitones: 10, quality: '' },
      { numeral: 'VI', semitones: 8, quality: '' },
      { numeral: 'V', semitones: 7, quality: '' },
    ],
  },
  {
    name: 'Country Classic',
    description: 'I – vi – ii – V',
    chords: [
      { numeral: 'I', semitones: 0, quality: '' },
      { numeral: 'vi', semitones: 9, quality: 'm' },
      { numeral: 'ii', semitones: 2, quality: 'm' },
      { numeral: 'V', semitones: 7, quality: '' },
    ],
  },
  {
    name: 'Nashville Turnaround',
    description: 'ii – V – I',
    chords: [
      { numeral: 'ii', semitones: 2, quality: 'm' },
      { numeral: 'V', semitones: 7, quality: '' },
      { numeral: 'I', semitones: 0, quality: '' },
    ],
  },
];

// Minor-key version of each pattern, keyed by pattern name. Edit here to change what a
// pattern plays in minor keys. Every step is a chord of the key's natural minor scale:
//   i  ii°  III  iv  v  VI  VII   (the key's own 7 chords, as in its chord list)
//   i7                           (the tonic minor seventh, e.g. Am7; still diatonic)
// No harmonic-minor V, so no double sharps. Reasons for each choice: docs/decisions.md.
// Major keys ignore this table and use PROGRESSION_PATTERNS as written.
export const MINOR_PROGRESSIONS: Record<string, string[]> = {
  'Pop Anthem':           ['i', 'VI', 'III', 'VII'],
  'Classic Rock':         ['i', 'iv', 'v', 'i'],
  'Metal':                ['i', 'VI', 'VII', 'i'],
  'Rock Ballad':          ['i', 'III', 'iv', 'v'],
  'Pop Punk':             ['VI', 'iv', 'i', 'v'],
  'Cinematic':            ['i', 'III', 'VI', 'iv'],
  'Pop Hybrid':           ['i', 'v', 'VI', 'i7', 'VI', 'iv', 'i'],
  'Pop Crossover':        ['i', 'III', 'VI', 'iv', 'i'],
  'Aeolian Modal':        ['i', 'VI', 'III', 'VII'],
  'Ballad':               ['i', 'VII', 'iv', 'i'],
  'Modal Rock':           ['i', 'III', 'iv', 'VII', 'i'],
  'Mixolydian Rock':      ['i', 'v', 'i', 'v', 'VII', 'iv', 'VII', 'iv'],
  'Flamenco':             ['i', 'VII', 'VI', 'v'],
  'Country Classic':      ['i', 'VI', 'iv', 'v'],
  'Nashville Turnaround': ['iv', 'v', 'i'],
};

// The numerals shown under a pattern's name: the minor steps in a minor key.
export function getProgressionDescription(pattern: ProgressionPattern, isMinor: boolean): string {
  const minor = isMinor ? MINOR_PROGRESSIONS[pattern.name] : undefined;
  return minor ? minor.join(' – ') : pattern.description;
}

// A minor key's progression: each step is taken from the key's diatonic chords, so it is
// named and spelled exactly as in the key's chord list.
function getMinorProgression(
  key: string,
  steps: string[]
): { numeral: string; chord: string; notes: string[] }[] {
  const diatonic = getDiatonicChords(key, true);
  if (diatonic.length !== 7) return [];
  const scale = diatonic.map(c => c.notes[0]);
  return steps.map(numeral => {
    if (numeral === 'i7') {
      return { numeral, chord: diatonic[0].chord + '7', notes: [scale[0], scale[2], scale[4], scale[6]] };
    }
    const degree = MINOR_NUMERALS.indexOf(numeral);
    if (degree === -1) throw new Error(`Unknown minor progression step "${numeral}"`);
    const { chord, notes } = diatonic[degree];
    return { numeral, chord, notes };
  });
}

// Get chord progression for a specific pattern and key
export function getProgression(
  key: string,
  isMinor: boolean,
  pattern: ProgressionPattern
): { numeral: string; chord: string; notes: string[] }[] {
  const root = getRootNote(key);
  const rootIndex = CHROMATIC_NOTES.indexOf(root);

  if (rootIndex === -1) return [];
  if (isMinor) {
    const steps = MINOR_PROGRESSIONS[pattern.name];
    if (!steps) throw new Error(`No minor version of the "${pattern.name}" progression`);
    return getMinorProgression(key, steps);
  }
  const flats = usesFlats(key, false);
  const intervals = MAJOR_SCALE_INTERVALS;
  const diatonic = getDiatonicChords(key, false);

  return pattern.chords.map(chordDef => {
    const noteIndex = (rootIndex + chordDef.semitones) % 12;
    const chordRoot = CHROMATIC_NOTES[noteIndex];

    const quality = chordDef.quality;
    const numeral = chordDef.numeral;

    // A diatonic chord is named and spelled exactly as in the key's chord list.
    const degree = intervals.indexOf(chordDef.semitones);
    if (degree !== -1 && diatonic[degree].quality === quality) {
      return { numeral, chord: diatonic[degree].chord, notes: diatonic[degree].notes };
    }

    // Borrowed / chromatic chords keep the key's sharp-or-flat spelling.
    const chordName = spell(chordRoot, flats) + quality;
    const notes = getChordNotes(chordRoot, quality).map(n => spell(n, flats));

    return {
      numeral,
      chord: chordName,
      notes,
    };
  });
}
