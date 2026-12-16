import { PAINT_PALETTES, STICKERS } from '../shared/planes';
import type { PaintId, PlayerCosmetics, StickerId } from '../shared/types';
import { MARBLE_TOTAL, isMarbleId } from './goldenMarbles';
import { localSaveChanged } from './cloudSave/notify';

/**
 * Paints and stickers unlocked by playing, saved on this device (cosmetic, no server check), and in the
 * online save when the pilot has a « code pilote » (src/cloudSave/).
 * Items without a requirement are available from the start.
 */
export interface UnlockRequirement {
  kind: 'matches' | 'wins' | 'kills' | 'marbles' | 'challenges';
  count: number;
}

export const PAINT_UNLOCKS: Partial<Record<PaintId, UnlockRequirement>> = {
  orange: { kind: 'matches', count: 2 },
  white: { kind: 'kills', count: 10 },
  purple: { kind: 'wins', count: 1 },
  pink: { kind: 'matches', count: 5 },
  gold: { kind: 'wins', count: 3 },
  marble: { kind: 'marbles', count: MARBLE_TOTAL },
};

export const STICKER_UNLOCKS: Partial<Record<StickerId, UnlockRequirement>> = {
  heart: { kind: 'matches', count: 3 },
  flame: { kind: 'kills', count: 15 },
  crown: { kind: 'wins', count: 2 },
  // « Défis du jour » of the flight log (src/flightLog.ts)
  compass: { kind: 'challenges', count: 6 },
};

export interface PlayerProgress {
  matches: number;
  wins: number;
  kills: number;
  /** Golden marbles found (ids « room:index », src/goldenMarbles.ts) */
  marbles: string[];
  /** Daily challenges done (src/flightLog.ts) */
  challenges: number;
  /** Items kept unlocked regardless of stats (what the player already used before progression) */
  kept: string[];
}

export interface UnlockedItem {
  kind: 'paint' | 'sticker';
  id: string;
  nameFr: string;
}

const KEY = 'ej_progress';

/** Progress read back from anywhere (this device, the online save): every field checked, null if not one. */
export function parseProgress(raw: unknown): PlayerProgress | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const p = raw as Partial<PlayerProgress>;
  const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);
  return {
    matches: n(p.matches),
    wins: n(p.wins),
    kills: n(p.kills),
    challenges: n(p.challenges),
    marbles: Array.isArray(p.marbles) ? [...new Set(p.marbles.filter(isMarbleId))] : [],
    kept: Array.isArray(p.kept) ? [...new Set(p.kept.filter((k): k is string => typeof k === 'string' && k.length <= 40))].slice(0, 60) : [],
  };
}

export function loadProgress(current: PlayerCosmetics): PlayerProgress {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const p = parseProgress(JSON.parse(raw));
      if (p) return p;
    }
  } catch {
    // corrupted or unavailable storage: start fresh
  }
  // First time: whatever the player already flies with stays available
  const fresh: PlayerProgress = {
    matches: 0,
    wins: 0,
    kills: 0,
    marbles: [],
    challenges: 0,
    kept: [`paint:${current.paintId}`, `sticker:${current.stickerId}`],
  };
  saveProgress(fresh);
  return fresh;
}

export function saveProgress(p: PlayerProgress): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    // storage unavailable: progress simply won't persist
  }
  // (« Sauvegarde en ligne »: sent a moment later when the pilot has a code)
  localSaveChanged();
}

const have = (p: PlayerProgress, kind: UnlockRequirement['kind']) => (kind === 'marbles' ? p.marbles.length : p[kind]);
const meets = (p: PlayerProgress, req: UnlockRequirement) => have(p, req.kind) >= req.count;

export function isPaintUnlocked(p: PlayerProgress, id: PaintId): boolean {
  const req = PAINT_UNLOCKS[id];
  return !req || meets(p, req) || p.kept.includes(`paint:${id}`);
}

export function isStickerUnlocked(p: PlayerProgress, id: StickerId): boolean {
  const req = STICKER_UNLOCKS[id];
  return !req || meets(p, req) || p.kept.includes(`sticker:${id}`);
}

/** Adds a finished match; returns the new progress and the items it just unlocked. */
export function recordMatch(
  p: PlayerProgress,
  result: { kills: number; won: boolean; challenges?: number }
): { progress: PlayerProgress; unlocked: UnlockedItem[] } {
  const next: PlayerProgress = {
    ...p,
    matches: p.matches + 1,
    wins: p.wins + (result.won ? 1 : 0),
    kills: p.kills + Math.max(0, Math.floor(result.kills)),
    challenges: p.challenges + Math.max(0, Math.floor(result.challenges ?? 0)),
  };
  const unlocked: UnlockedItem[] = [];
  for (const [id, req] of Object.entries(PAINT_UNLOCKS) as Array<[PaintId, UnlockRequirement]>) {
    if (!isPaintUnlocked(p, id) && meets(next, req)) {
      unlocked.push({ kind: 'paint', id, nameFr: PAINT_PALETTES[id].nameFr });
    }
  }
  for (const [id, req] of Object.entries(STICKER_UNLOCKS) as Array<[StickerId, UnlockRequirement]>) {
    if (!isStickerUnlocked(p, id) && meets(next, req)) {
      unlocked.push({ kind: 'sticker', id, nameFr: STICKERS[id].nameFr });
    }
  }
  return { progress: next, unlocked };
}

/** A golden marble just found: saved in the progress; returns what it unlocks (the last one: the paint). */
export function recordMarble(p: PlayerProgress, id: string): { progress: PlayerProgress; unlocked: UnlockedItem[]; isNew: boolean } {
  if (!isMarbleId(id) || p.marbles.includes(id)) return { progress: p, unlocked: [], isNew: false };
  const next: PlayerProgress = { ...p, marbles: [...p.marbles, id] };
  const unlocked: UnlockedItem[] = [];
  for (const [pid, req] of Object.entries(PAINT_UNLOCKS) as Array<[PaintId, UnlockRequirement]>) {
    if (req.kind === 'marbles' && !isPaintUnlocked(p, pid) && meets(next, req)) {
      unlocked.push({ kind: 'paint', id: pid, nameFr: PAINT_PALETTES[pid].nameFr });
    }
  }
  return { progress: next, unlocked, isNew: true };
}

/** Short French label of what is needed, with progress, e.g. « 1 / 3 victoires ». */
export function requirementLabel(p: PlayerProgress, req: UnlockRequirement): string {
  const got = Math.min(req.count, have(p, req.kind));
  const noun =
    req.kind === 'matches'
      ? req.count > 1 ? 'parties jouées' : 'partie jouée'
      : req.kind === 'wins'
        ? req.count > 1 ? 'victoires' : 'victoire'
        : req.kind === 'marbles'
          ? 'billes dorées trouvées'
          : req.kind === 'challenges'
            ? req.count > 1 ? 'défis du jour réussis' : 'défi du jour réussi'
          : req.count > 1 ? 'avions abattus' : 'avion abattu';
  return `${got} / ${req.count} ${noun}`;
}
