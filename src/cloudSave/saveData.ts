import { SAVE_VERSION } from '../../shared/saveCode';
import { PAINT_PALETTES, PLANE_ARCHETYPES, STICKERS } from '../../shared/planes';
import type { PlayerCosmetics } from '../../shared/types';
import { LOG_HISTORY, parseFlightLog, type FlightLog, type MatchLogEntry } from '../flightLog';
import { parseProgress, type PlayerProgress } from '../progression';

/**
 * « Sauvegarde en ligne »: what travels between this device and the server. Only the progress lives in
 * it (unlocks and their counters, golden marbles, flight log, race records, plane and nickname): the
 * settings stay on each device (a laptop and a PC are not played the same way), and so do the race ghosts
 * (too heavy). Everything read back is checked again field by field.
 */
export interface SaveData {
  v: typeof SAVE_VERSION;
  progress: PlayerProgress | null;
  flightLog: FlightLog | null;
  /** Best race time per room (seconds) */
  raceBest: Record<string, number>;
  cosmetics: PlayerCosmetics | null;
  nickname: string | null;
  tutorialDone: boolean;
}

/** What is needed of localStorage (a fake one in the tests). */
export interface StorageLike {
  readonly length: number;
  key(index: number): string | null;
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const STORAGE_KEYS = {
  progress: 'ej_progress',
  flightLog: 'ej_flight_log',
  raceBestPrefix: 'ej_race_best_',
  cosmetics: 'ej_cosmetics',
  nickname: 'ej_nickname',
  tutorialDone: 'ej_tutorial_done',
} as const;

const ROOM_ID = /^[a-z0-9_]{1,32}$/;
const NICKNAME_MAX = 24;

function readJson(storage: StorageLike, key: string): unknown {
  try {
    const raw = storage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function parseRaceBest(value: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!value || typeof value !== 'object' || Array.isArray(value)) return out;
  for (const [room, t] of Object.entries(value)) {
    if (ROOM_ID.test(room) && typeof t === 'number' && Number.isFinite(t) && t > 0 && t < 3600) out[room] = t;
  }
  return out;
}

function parseCosmetics(value: unknown): PlayerCosmetics | null {
  const c = value as Partial<PlayerCosmetics> | null;
  if (!c || typeof c !== 'object') return null;
  const ok =
    typeof c.planeId === 'string' &&
    Object.hasOwn(PLANE_ARCHETYPES, c.planeId) &&
    typeof c.paintId === 'string' &&
    Object.hasOwn(PAINT_PALETTES, c.paintId) &&
    typeof c.stickerId === 'string' &&
    Object.hasOwn(STICKERS, c.stickerId);
  return ok ? ({ ...c, planeId: c.planeId, paintId: c.paintId, stickerId: c.stickerId } as PlayerCosmetics) : null;
}

function parseNickname(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const n = value.trim().slice(0, NICKNAME_MAX);
  return n.length > 0 ? n : null;
}

/** A save received from the server (or anywhere): null when it is not one this page understands. */
export function parseSaveData(value: unknown, today: string): SaveData | null {
  const d = value as Partial<Record<keyof SaveData, unknown>> | null;
  if (!d || typeof d !== 'object' || Array.isArray(d) || d.v !== SAVE_VERSION) return null;
  return {
    v: SAVE_VERSION,
    progress: parseProgress(d.progress),
    flightLog: parseFlightLog(d.flightLog, today),
    raceBest: parseRaceBest(d.raceBest),
    cosmetics: parseCosmetics(d.cosmetics),
    nickname: parseNickname(d.nickname),
    tutorialDone: d.tutorialDone === true,
  };
}

/** Everything of the progress kept on this device. */
export function collectSave(storage: StorageLike, today: string): SaveData {
  const raceBest: Record<string, number> = {};
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key?.startsWith(STORAGE_KEYS.raceBestPrefix)) continue;
    raceBest[key.slice(STORAGE_KEYS.raceBestPrefix.length)] = Number(storage.getItem(key));
  }
  let nickname: unknown = null;
  try {
    nickname = storage.getItem(STORAGE_KEYS.nickname);
  } catch {
    nickname = null;
  }
  return {
    v: SAVE_VERSION,
    progress: parseProgress(readJson(storage, STORAGE_KEYS.progress)),
    flightLog: parseFlightLog(readJson(storage, STORAGE_KEYS.flightLog), today),
    raceBest: parseRaceBest(raceBest),
    cosmetics: parseCosmetics(readJson(storage, STORAGE_KEYS.cosmetics)),
    nickname: parseNickname(nickname),
    tutorialDone: (() => {
      try {
        return storage.getItem(STORAGE_KEYS.tutorialDone) === '1';
      } catch {
        return false;
      }
    })(),
  };
}

function mergeProgress(a: PlayerProgress | null, b: PlayerProgress | null): PlayerProgress | null {
  if (!a || !b) return a ?? b;
  return {
    matches: Math.max(a.matches, b.matches),
    wins: Math.max(a.wins, b.wins),
    kills: Math.max(a.kills, b.kills),
    challenges: Math.max(a.challenges, b.challenges),
    marbles: [...new Set([...a.marbles, ...b.marbles])],
    kept: [...new Set([...a.kept, ...b.kept])],
  };
}

function mergeFlightLog(a: FlightLog | null, b: FlightLog | null): FlightLog | null {
  if (!a || !b) return a ?? b;
  // Today's challenges: those of the most recent day (both merged when it is the same day)
  const later = a.day >= b.day ? a : b;
  const other = later === a ? b : a;
  const sameDay = a.day === b.day;
  const progress: Record<string, number> = { ...later.progress };
  if (sameDay) for (const [k, v] of Object.entries(other.progress)) progress[k] = Math.max(progress[k] ?? 0, v);
  const done = sameDay ? [...new Set([...later.done, ...other.done])] : [...later.done];
  // The streak of whichever did a challenge last
  const lastA = a.lastDoneDay ?? '';
  const lastB = b.lastDoneDay ?? '';
  const streakFrom = lastA > lastB ? a : lastB > lastA ? b : a.streak >= b.streak ? a : b;
  const history = new Map<number, MatchLogEntry>();
  for (const h of [...a.history, ...b.history]) if (!history.has(h.at)) history.set(h.at, h);
  const totals = { ...a.totals };
  for (const k of Object.keys(totals) as Array<keyof FlightLog['totals']>) totals[k] = Math.max(a.totals[k], b.totals[k]);
  return {
    day: later.day,
    progress,
    done,
    streak: streakFrom.streak,
    lastDoneDay: streakFrom.lastDoneDay,
    totals,
    history: [...history.values()].sort((x, y) => y.at - x.at).slice(0, LOG_HISTORY),
  };
}

/**
 * Both saves together, nothing lost: the highest counters, every marble and unlocked item, the best
 * time of each race, the whole history. The plane and the nickname are this device's, unless it has
 * none or the player is restoring their save on purpose (`preferRemoteIdentity`).
 */
export function mergeSaves(local: SaveData, remote: SaveData, preferRemoteIdentity: boolean): SaveData {
  const raceBest: Record<string, number> = { ...local.raceBest };
  for (const [room, t] of Object.entries(remote.raceBest)) raceBest[room] = Math.min(raceBest[room] ?? Infinity, t);
  const pick = <T,>(mine: T | null, theirs: T | null): T | null =>
    preferRemoteIdentity ? (theirs ?? mine) : (mine ?? theirs);
  return {
    v: SAVE_VERSION,
    progress: mergeProgress(local.progress, remote.progress),
    flightLog: mergeFlightLog(local.flightLog, remote.flightLog),
    raceBest,
    cosmetics: pick(local.cosmetics, remote.cosmetics),
    nickname: pick(local.nickname, remote.nickname),
    tutorialDone: local.tutorialDone || remote.tutorialDone,
  };
}

/** Writes a save into this device's storage (only what it holds: nothing is erased). */
export function applySave(storage: StorageLike, data: SaveData): void {
  const set = (key: string, value: string) => {
    try {
      storage.setItem(key, value);
    } catch {
      // storage full or unavailable: that part stays as it was
    }
  };
  if (data.progress) set(STORAGE_KEYS.progress, JSON.stringify(data.progress));
  if (data.flightLog) set(STORAGE_KEYS.flightLog, JSON.stringify(data.flightLog));
  for (const [room, t] of Object.entries(data.raceBest)) set(STORAGE_KEYS.raceBestPrefix + room, String(t));
  if (data.cosmetics) set(STORAGE_KEYS.cosmetics, JSON.stringify(data.cosmetics));
  if (data.nickname) set(STORAGE_KEYS.nickname, data.nickname);
  if (data.tutorialDone) set(STORAGE_KEYS.tutorialDone, '1');
}

/** Same content (to skip a useless write or reload). */
export function sameSave(a: SaveData, b: SaveData): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Whether a save holds anything worth keeping (a brand new device holds nothing yet). */
export function hasProgress(d: SaveData): boolean {
  return (
    (d.progress !== null && (d.progress.matches > 0 || d.progress.marbles.length > 0)) ||
    (d.flightLog !== null && d.flightLog.totals.matches > 0) ||
    Object.keys(d.raceBest).length > 0
  );
}
