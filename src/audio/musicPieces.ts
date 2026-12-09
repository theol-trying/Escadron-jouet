import type { MapId } from '../../shared/types';

/**
 * The built-in tunes, synthesised live by src/audio/music.ts (no file to download): the music box
 * of the menus and one theme per room, played in flight. Written on a grid of eighth notes (MIDI
 * numbers, null = rest), 4 or 8 bars that loop; every second time round a harmony a third below
 * joins the tune. Pure data, tested (every note of a tune belongs to its key).
 */

export type LeadTone = 'bell' | 'square' | 'flute' | 'xylo' | 'bloop' | 'saw';
export type BassTone = 'triangle' | 'pluck';
export type DrumKit = 'none' | 'march' | 'polka' | 'shaker' | 'brush' | 'train' | 'bubbles' | 'rock';

export interface Piece {
  bpm: number;
  /** Pitch classes of the key (0 = C … 11 = B) */
  scale: number[];
  melody: Array<number | null>;
  bass: Array<number | null>;
  lead: LeadTone;
  bassTone: BassTone;
  drums: DrumKit;
  /** Every second time round, the tune is doubled a third below */
  harmony: boolean;
}

export type ProceduralId =
  | 'music_box'
  | 'toy_march'
  | 'kitchen_polka'
  | 'garden_breeze'
  | 'attic_mystery'
  | 'bedroom_train'
  | 'bathroom_bubbles'
  | 'garage_rock'
  | 'living_fireside';

const C_MAJOR = [0, 2, 4, 5, 7, 9, 11];
const F_MAJOR = [0, 2, 4, 5, 7, 9, 10];
const G_MAJOR = [0, 2, 4, 6, 7, 9, 11];
const D_MAJOR = [1, 2, 4, 6, 7, 9, 11];
const A_HARMONIC_MINOR = [0, 2, 4, 5, 8, 9, 11];
const E_MINOR = [0, 2, 4, 6, 7, 9, 11];

const _ = null;
/** Bass on the first and third beat of each bar: [root, fifth] per bar */
const oomBass = (bars: Array<[number, number]>): Array<number | null> =>
  bars.flatMap(([a, b]) => [a, _, _, _, b, _, _, _]);

export const PIECES: Record<ProceduralId, Piece> = {
  // Menus: gentle music-box lullaby, C – Am – F – G
  music_box: {
    bpm: 84,
    scale: C_MAJOR,
    melody: [
      76, _, 72, 74, 76, _, 79, _,
      72, _, 69, 72, 76, _, 74, _,
      72, _, 69, 65, 69, 72, 77, _,
      74, _, 71, 67, 71, 74, 79, 77,
    ],
    bass: oomBass([[48, 55], [45, 52], [41, 48], [43, 50]]),
    lead: 'bell',
    bassTone: 'triangle',
    drums: 'none',
    harmony: false,
  },
  // Desk: toy soldier march, C – F – G – C
  toy_march: {
    bpm: 126,
    scale: C_MAJOR,
    melody: [
      72, 72, 76, 79, 76, 72, 74, 76,
      77, 77, 81, 77, 76, 74, 72, 74,
      74, 71, 74, 79, 77, 74, 71, 74,
      76, 79, 76, 72, 72, _, 67, _,
    ],
    bass: [
      48, _, 55, _, 48, _, 55, _,
      41, _, 48, _, 41, _, 48, _,
      43, _, 50, _, 43, _, 50, _,
      48, _, 55, _, 48, _, 43, _,
    ],
    lead: 'square',
    bassTone: 'triangle',
    drums: 'march',
    harmony: true,
  },
  // Kitchen: « Polka des casseroles », F major, xylophone and oom-pah
  kitchen_polka: {
    bpm: 138,
    scale: F_MAJOR,
    melody: [
      69, 72, 77, 72, 69, 72, 77, _,
      70, 72, 76, 72, 70, 72, 76, _,
      77, 76, 74, 72, 74, 72, 70, 69,
      67, 69, 70, 72, 76, 74, 72, _,
      74, _, 74, 77, 74, _, 70, _,
      72, _, 72, 77, 72, _, 69, _,
      70, 72, 74, 76, 79, 76, 72, 70,
      69, _, 72, _, 77, _, _, _,
    ],
    bass: oomBass([[41, 48], [36, 43], [41, 48], [36, 43], [46, 41], [41, 48], [36, 43], [41, 48]]),
    lead: 'xylo',
    bassTone: 'triangle',
    drums: 'polka',
    harmony: true,
  },
  // Garden: « Brise du jardin », G major, flute over a shaker
  garden_breeze: {
    bpm: 108,
    scale: G_MAJOR,
    melody: [
      71, _, 74, _, 79, _, 78, 76,
      79, _, 76, _, 71, _, _, _,
      72, _, 76, _, 79, 81, 79, 76,
      78, _, 74, _, 69, 71, 72, 74,
      79, 78, 79, 81, 83, _, 79, _,
      76, 74, 76, 78, 79, _, 76, _,
      72, 74, 76, 79, 78, 76, 74, 72,
      74, _, 78, _, 79, _, _, _,
    ],
    bass: oomBass([[43, 50], [40, 47], [48, 43], [50, 45], [43, 50], [40, 47], [48, 43], [50, 43]]),
    lead: 'flute',
    bassTone: 'triangle',
    drums: 'shaker',
    harmony: true,
  },
  // Attic: « Mystère au grenier », A minor, music box and plucked bass, brushed drums
  attic_mystery: {
    bpm: 92,
    scale: A_HARMONIC_MINOR,
    melody: [
      76, _, 72, _, 69, _, 72, 76,
      77, _, 76, _, 72, _, 69, _,
      74, _, 77, _, 81, _, 77, 74,
      80, _, 76, _, 71, _, 68, _,
      69, 72, 76, 81, 80, 81, 76, 72,
      74, 77, 81, 77, 74, _, 72, 71,
      72, _, 71, _, 69, _, 68, _,
      69, _, _, _, _, _, _, _,
    ],
    bass: oomBass([[45, 52], [41, 48], [38, 45], [40, 47], [45, 52], [38, 45], [41, 40], [45, 45]]),
    lead: 'bell',
    bassTone: 'pluck',
    drums: 'brush',
    harmony: false,
  },
  // Bedroom: « Le petit train », D major, glockenspiel, chuffing drums and a whistle
  bedroom_train: {
    bpm: 118,
    scale: D_MAJOR,
    melody: [
      66, 69, 74, 69, 66, 69, 74, _,
      67, 71, 74, 71, 67, 71, 74, _,
      73, 71, 69, 67, 64, 67, 69, 71,
      74, _, 69, _, 66, _, 62, _,
      71, _, 74, 73, 71, _, 66, _,
      67, _, 71, 69, 67, _, 62, _,
      64, 66, 67, 69, 71, 73, 76, 73,
      74, _, _, _, 62, _, _, _,
    ],
    bass: oomBass([[38, 45], [43, 50], [45, 40], [38, 45], [47, 42], [43, 50], [45, 40], [38, 45]]),
    lead: 'bell',
    bassTone: 'triangle',
    drums: 'train',
    harmony: true,
  },
  // Bathroom: « Bulles et canards », C major, bubbly lead and popping bubbles
  bathroom_bubbles: {
    bpm: 116,
    scale: C_MAJOR,
    melody: [
      72, _, 76, 79, _, 76, 72, _,
      69, _, 72, 76, _, 72, 69, _,
      74, _, 77, 81, _, 77, 74, 72,
      71, _, 74, 79, 77, 74, 71, _,
      84, _, 79, _, 76, _, 72, 74,
      76, _, 72, _, 69, _, 71, 72,
      77, 76, 74, 72, 74, 76, 77, 79,
      79, _, 74, _, 72, _, _, _,
    ],
    bass: oomBass([[48, 43], [45, 52], [50, 45], [43, 50], [48, 43], [45, 52], [41, 48], [43, 48]]),
    lead: 'bloop',
    bassTone: 'triangle',
    drums: 'bubbles',
    harmony: true,
  },
  // Garage: « Rock du garage », E minor, buzzing lead over a driving bass
  garage_rock: {
    bpm: 140,
    scale: E_MINOR,
    melody: [
      64, 64, 67, 64, 69, 64, 71, 69,
      67, 67, 71, 67, 74, 71, 69, 67,
      69, 69, 72, 69, 76, 74, 72, 69,
      71, _, 71, 74, 76, 74, 71, _,
      76, _, 74, 76, 79, _, 76, 74,
      72, _, 71, 72, 76, _, 72, 71,
      74, _, 72, 74, 78, _, 74, 72,
      71, 74, 71, 69, 67, _, 64, _,
    ],
    bass: [40, 43, 45, 47, 40, 36, 38, 47].flatMap((root, bar) =>
      bar === 7 ? [47, 47, 47, 47, 40, 40, 40, 40] : Array<number>(8).fill(root)
    ),
    lead: 'saw',
    bassTone: 'pluck',
    drums: 'rock',
    harmony: true,
  },
  // Living room: cosy fireside tune with brushes, F – Dm – Bb – C, F – Am – Gm – C
  living_fireside: {
    bpm: 100,
    scale: F_MAJOR,
    melody: [
      72, _, 69, 72, 77, _, 76, 74,
      74, _, 69, 74, 77, _, 74, _,
      70, _, 74, 77, 79, _, 77, 74,
      72, _, _, 70, 69, 67, 64, _,
      65, _, 69, 72, 77, _, 72, 69,
      72, _, 76, 72, 69, _, 64, _,
      67, _, 70, 74, 79, _, 77, 76,
      74, _, 72, 70, 69, _, 65, _,
    ],
    bass: oomBass([[41, 48], [38, 45], [46, 41], [36, 43], [41, 48], [45, 40], [43, 38], [36, 43]]),
    lead: 'flute',
    bassTone: 'pluck',
    drums: 'brush',
    harmony: true,
  },
};

/** The theme each room plays in flight. */
export const ROOM_THEME: Record<MapId, ProceduralId> = {
  desk: 'toy_march',
  kitchen: 'kitchen_polka',
  garden: 'garden_breeze',
  attic: 'attic_mystery',
  bedroom: 'bedroom_train',
  bathroom: 'bathroom_bubbles',
  garage: 'garage_rock',
  living_room: 'living_fireside',
};

/** The note of the key two steps below (a third under the tune), for the harmony. */
export function harmonyBelow(note: number, scale: number[]): number {
  let steps = 0;
  for (let n = note - 1; n > note - 12; n--) {
    if (scale.includes(((n % 12) + 12) % 12)) {
      steps++;
      if (steps === 2) return n;
    }
  }
  return note - 3;
}
