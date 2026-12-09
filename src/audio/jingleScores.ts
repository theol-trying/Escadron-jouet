import type { RoomState } from '../../shared/types';
import { isTeamMode } from '../../shared/rules';

/**
 * Short jingles of the match moments (played over the music, which ducks for them): the countdown
 * ticks, the start, a round won or lost, the end of the match, the « Survie » waves and an unlock.
 * Pure data and choices (tested); src/audio/music.ts plays them.
 */

export type JingleId =
  | 'countdown'
  | 'go'
  | 'round_win'
  | 'round_lose'
  | 'match_win'
  | 'match_lose'
  | 'wave'
  | 'wave_clear'
  | 'boss'
  | 'unlock';

export type JingleTone = 'lead' | 'bell' | 'bass' | 'brass' | 'wah';

export interface JingleNote {
  /** Start (seconds after the jingle starts) */
  t: number;
  midi: number;
  dur: number;
  tone: JingleTone;
}

export interface JingleHit {
  t: number;
  kind: 'kick' | 'snare' | 'crash' | 'roll';
  /** Length of a snare roll */
  dur?: number;
}

export interface JingleScore {
  notes: JingleNote[];
  hits: JingleHit[];
  /** How long the music stays lowered (seconds) */
  length: number;
}

const n = (t: number, midi: number, dur: number, tone: JingleTone): JingleNote => ({ t, midi, dur, tone });

export const JINGLES: Record<JingleId, JingleScore> = {
  // « Prêts ? » three soft ticks during the countdown
  countdown: {
    notes: [n(0, 79, 0.3, 'bell'), n(0.72, 79, 0.3, 'bell'), n(1.44, 79, 0.3, 'bell')],
    hits: [],
    length: 0,
  },
  // « Partez ! » rising arpeggio and a cymbal
  go: {
    notes: [n(0, 72, 0.09, 'lead'), n(0.07, 76, 0.09, 'lead'), n(0.14, 79, 0.09, 'lead'), n(0.21, 84, 0.45, 'lead'), n(0.21, 48, 0.4, 'bass')],
    hits: [{ t: 0.21, kind: 'crash' }],
    length: 0.8,
  },
  round_win: {
    notes: [
      n(0, 67, 0.1, 'brass'),
      n(0.1, 72, 0.1, 'brass'),
      n(0.2, 76, 0.1, 'brass'),
      n(0.32, 79, 0.55, 'brass'),
      n(0.32, 84, 0.6, 'bell'),
      n(0, 43, 0.3, 'bass'),
      n(0.32, 48, 0.5, 'bass'),
    ],
    hits: [{ t: 0, kind: 'roll', dur: 0.3 }, { t: 0.32, kind: 'crash' }],
    length: 1.1,
  },
  // « Wah wah wah wahhh »
  round_lose: {
    notes: [n(0, 67, 0.32, 'wah'), n(0.36, 66, 0.32, 'wah'), n(0.72, 65, 0.32, 'wah'), n(1.08, 64, 0.85, 'wah')],
    hits: [],
    length: 2,
  },
  match_win: {
    notes: [
      n(0, 60, 0.12, 'brass'),
      n(0.12, 64, 0.12, 'brass'),
      n(0.24, 67, 0.12, 'brass'),
      n(0.36, 72, 0.3, 'brass'),
      n(0.7, 67, 0.12, 'brass'),
      n(0.82, 72, 0.12, 'brass'),
      n(0.94, 76, 0.12, 'brass'),
      n(1.06, 79, 0.75, 'brass'),
      n(1.06, 72, 0.9, 'bell'),
      n(1.06, 76, 0.9, 'bell'),
      n(1.06, 84, 0.9, 'bell'),
      n(0, 48, 0.3, 'bass'),
      n(0.36, 43, 0.3, 'bass'),
      n(0.7, 48, 0.3, 'bass'),
      n(1.06, 36, 0.9, 'bass'),
    ],
    hits: [{ t: 0, kind: 'kick' }, { t: 0.36, kind: 'kick' }, { t: 0.62, kind: 'roll', dur: 0.42 }, { t: 1.06, kind: 'crash' }],
    length: 2.1,
  },
  // « Pas mal ! » a gentle bell phrase that still ends happily
  match_lose: {
    notes: [
      n(0, 76, 0.35, 'bell'),
      n(0.35, 74, 0.35, 'bell'),
      n(0.7, 72, 0.35, 'bell'),
      n(1.05, 71, 0.35, 'bell'),
      n(1.4, 72, 0.9, 'bell'),
      n(0, 45, 0.7, 'bass'),
      n(0.7, 43, 0.7, 'bass'),
      n(1.4, 48, 0.9, 'bass'),
    ],
    hits: [],
    length: 2.4,
  },
  // « Survie »: a horn call as a wave comes in…
  wave: {
    notes: [n(0, 67, 0.14, 'brass'), n(0.18, 67, 0.14, 'brass'), n(0.36, 72, 0.5, 'brass'), n(0.36, 36, 0.5, 'bass')],
    hits: [{ t: 0, kind: 'kick' }, { t: 0.18, kind: 'kick' }, { t: 0.36, kind: 'kick' }, { t: 0.36, kind: 'crash' }],
    length: 0.95,
  },
  // …and a bright flourish when it is beaten
  // The giant bumblebee comes in: low menacing brass, a roll and a crash
  boss: {
    notes: [
      n(0, 40, 0.5, 'brass'),
      n(0, 33, 0.5, 'bass'),
      n(0.55, 43, 0.5, 'brass'),
      n(1.1, 46, 0.35, 'brass'),
      n(1.5, 45, 0.9, 'brass'),
      n(1.5, 33, 0.9, 'bass'),
    ],
    hits: [{ t: 0, kind: 'kick' }, { t: 0.55, kind: 'kick' }, { t: 1.1, kind: 'roll', dur: 0.38 }, { t: 1.5, kind: 'crash' }, { t: 1.5, kind: 'kick' }],
    length: 2.5,
  },
  wave_clear: {
    notes: [n(0, 72, 0.2, 'bell'), n(0.08, 76, 0.2, 'bell'), n(0.16, 79, 0.2, 'bell'), n(0.24, 84, 0.5, 'bell'), n(0.32, 91, 0.3, 'bell')],
    hits: [],
    length: 0.8,
  },
  // New paint or sticker unlocked
  unlock: {
    notes: [n(0, 84, 0.2, 'bell'), n(0.07, 88, 0.2, 'bell'), n(0.14, 91, 0.2, 'bell'), n(0.21, 96, 0.6, 'bell'), n(0.21, 79, 0.4, 'lead')],
    hits: [],
    length: 0.9,
  },
};

/** Jingle at the end of a round for this pilot: won, lost, or none (spectator, draw, Survie, Premier vol). */
export function roundJingle(room: RoomState, localPlayerId: string): JingleId | null {
  if (room.settings.mode === 'survival' || room.settings.mode === 'tutorial') return null;
  const me = room.players.find((p) => p.id === localPlayerId);
  const w = room.lastRoundWinner;
  if (!me || me.isEnemy || !w) return null;
  // (« Contagion »: the pilots' team against the flies' team)
  if (isTeamMode(room.settings.mode) || room.settings.mode === 'contagion') {
    if (w.winnerTeam === 'none') return null;
    return w.winnerTeam === me.team ? 'round_win' : 'round_lose';
  }
  if (!w.winnerId) return null;
  return w.winnerId === me.id ? 'round_win' : 'round_lose';
}

/** Jingle at the end of the match: the fanfare for the winners (and the spectators), « Pas mal ! » for the others. */
export function matchJingle(room: RoomState, won: boolean | null): JingleId | null {
  if (room.settings.mode === 'tutorial') return null;
  return won === false ? 'match_lose' : 'match_win';
}

/** « Survie »: a new wave comes in (wave number went up) or was just beaten (break before the next). */
export function survivalJingle(
  prev: { wave: number; waiting: boolean; boss?: boolean } | null,
  next: { wave: number; waiting: boolean; boss?: boolean } | null
): JingleId | null {
  if (!prev || !next) return null;
  if (next.wave > prev.wave && !next.waiting) return next.boss ? 'boss' : 'wave';
  if (next.wave === prev.wave && next.waiting && !prev.waiting && next.wave > 0) return 'wave_clear';
  return null;
}
