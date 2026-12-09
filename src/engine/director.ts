/**
 * Spectator « réalisateur »: once out of the round, the camera picks the most interesting pilot by
 * itself (a dogfight close by, a plane that just hit or got hit, one on its last legs) and changes
 * the angle every few seconds, like a TV director. Pure logic, tested; the camera follows its choice.
 */

export type DirectorShot = 'chase' | 'side' | 'high' | 'front';

export interface DirectorCandidate {
  id: string;
  /** Health left (0..1) */
  hpRatio: number;
  /** Distance to the closest opponent still flying (Infinity if none) */
  nearestFoeDist: number;
  /** Seconds since it last hit someone or got hit (Infinity if never) */
  sinceAction: number;
}

/** A pilot is kept on screen at least this long (s)… */
export const DIRECTOR_MIN_HOLD = 4;
/** …and at most this long, when another one is worth watching (s) */
export const DIRECTOR_MAX_HOLD = 14;
/** The angle changes this often on the same pilot (s) */
export const DIRECTOR_SHOT_EVERY = 4.5;
/** Another pilot must be this much more interesting to cut to it before the max hold */
const SWITCH_MARGIN = 1.35;

const SHOT_CYCLE: DirectorShot[] = ['chase', 'side', 'chase', 'high', 'chase', 'front'];

/** How much a pilot is worth watching right now. */
export function interestScore(c: DirectorCandidate): number {
  const action = Number.isFinite(c.sinceAction) ? 3 * Math.exp(-c.sinceAction / 2) : 0;
  const duel = Number.isFinite(c.nearestFoeDist) ? 2 * Math.max(0, 1 - c.nearestFoeDist / 220) : 0;
  const danger = (1 - Math.max(0, Math.min(1, c.hpRatio))) * (c.nearestFoeDist < 160 ? 1.5 : 0.4);
  return action + duel + danger;
}

export class Director {
  private targetId: string | null = null;
  private targetSince = 0;
  private shotIndex = 0;
  private shotSince = 0;

  /** Forget the current choice (new round, back to manual). */
  public reset(): void {
    this.targetId = null;
  }

  /**
   * The pilot to show and the angle, at time `now` (s). `onLoss`: who to cut to if the pilot shown
   * is gone (its killer, so the story goes on), when still flying.
   */
  public update(
    candidates: readonly DirectorCandidate[],
    now: number,
    onLoss: string | null = null
  ): { targetId: string | null; shot: DirectorShot } {
    if (candidates.length === 0) {
      this.targetId = null;
      return { targetId: null, shot: 'chase' };
    }
    let best = candidates[0];
    let bestScore = -Infinity;
    for (const c of candidates) {
      const s = interestScore(c);
      // Ties: keep the current pilot
      if (s > bestScore || (s === bestScore && c.id === this.targetId)) {
        best = c;
        bestScore = s;
      }
    }
    const current = candidates.find((c) => c.id === this.targetId) ?? null;
    const held = now - this.targetSince;
    let cut = false;
    if (!current) {
      cut = true;
      const follow = this.targetId !== null && onLoss ? candidates.find((c) => c.id === onLoss) : undefined;
      if (follow) best = follow;
    } else if (best.id !== current.id && held >= DIRECTOR_MIN_HOLD) {
      const currentScore = interestScore(current);
      cut = bestScore > currentScore * SWITCH_MARGIN + 0.3 || held >= DIRECTOR_MAX_HOLD;
    }
    if (cut && best.id !== this.targetId) {
      this.targetId = best.id;
      this.targetSince = now;
      // A new pilot always starts behind it (easy to read), then the angles come
      this.shotIndex = 0;
      this.shotSince = now;
    } else if (now - this.shotSince >= DIRECTOR_SHOT_EVERY) {
      this.shotIndex = (this.shotIndex + 1) % SHOT_CYCLE.length;
      this.shotSince = now;
    }
    return { targetId: this.targetId, shot: SHOT_CYCLE[this.shotIndex] };
  }
}
