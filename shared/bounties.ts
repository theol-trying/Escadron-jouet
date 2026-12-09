/**
 * Bonuses ("primes") on top of the 100 points of a plane shot down:
 * - a streak of kills without dying (3, 5, 8, then every 4): points and a little hull back;
 * - ending someone's streak of 3 or more;
 * - an assist: having hit the victim in the last seconds, someone else finishing it off;
 * - a rescue: shooting down the enemy who was just hitting a teammate.
 * Applied by the server (server/loop/bounties.ts); the pilot hears and sees their own.
 */

export type BonusKind = 'streak' | 'shutdown' | 'assist' | 'rescue' | 'multi';

/** Sent to the pilot who earned it (game:bonus) */
export interface MatchBonus {
  playerId: string;
  kind: BonusKind;
  points: number;
  /** streak: kills in a row; shutdown: length of the streak that was ended; multi: 2 (doublé), 3 (triplé)… */
  count?: number;
  /** shutdown, assist: the plane shot down; rescue: the teammate saved */
  name?: string;
}

/** Hits older than this no longer make an assist */
export const ASSIST_WINDOW_MS = 6000;
/** The victim must have hit the teammate this recently for a rescue */
export const RESCUE_WINDOW_MS = 3000;
export const ASSIST_POINTS = 50;
export const RESCUE_POINTS = 50;
export const SHUTDOWN_POINTS = 75;
/** Shortest streak whose end is rewarded */
export const SHUTDOWN_MIN_STREAK = 3;

/** Two planes shot down within this time make a « doublé » (three a « triplé »…) */
export const MULTI_KILL_WINDOW_MS = 4000;

/** « Doublé ! », « Triplé ! »: points for the `count`-th plane shot down in a quick row (null under 2). */
export function multiKillBonus(count: number): number | null {
  if (count < 2) return null;
  return count === 2 ? 50 : count === 3 ? 100 : 150;
}

/** Reward for reaching `streak` kills in a row (without dying), or null. */
export function streakBonus(streak: number): { points: number; repair: number } | null {
  if (streak === 3) return { points: 50, repair: 10 };
  if (streak === 5) return { points: 100, repair: 15 };
  if (streak >= 8 && (streak - 8) % 4 === 0) return { points: 150, repair: 20 };
  return null;
}
