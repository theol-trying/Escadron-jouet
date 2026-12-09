import { canShoot, isTutorial } from './objectives';
import type { GameModeId, PlaneId } from './types';

/**
 * Each hangar plane has a power of its own (key G by default, Y on a gamepad), ready again after a
 * cooldown. The server applies them (server/loop/planePower.ts); the HUD shows the charge.
 * - rafale (jet): faster fire with no overheating for a few seconds;
 * - rewind (wind-up biplane): the key is wound — gun cooled, turbo full, a little hull repaired;
 * - ghost (foam glider): shots go through it for a moment (half see-through);
 * - heavy_bomb (die-cast bomber): drops a big bomb that bursts around where it lands;
 * - rotor_shield (helicopter): its rotor makes a shield for a few seconds;
 * - tailwind (paper plane): flies at turbo speed for a few seconds without using the gauge.
 * The bugs of « Survie » have none.
 */
export type PlanePowerId = 'rafale' | 'rewind' | 'ghost' | 'heavy_bomb' | 'rotor_shield' | 'tailwind';

export interface PlanePower {
  id: PlanePowerId;
  /** Seconds before it can be used again (counted from the moment it is used) */
  cooldown: number;
  /** Seconds the effect lasts (0 = instant) */
  duration: number;
}

export const PLANE_POWERS: Partial<Record<PlaneId, PlanePower>> = {
  plastic_jet: { id: 'rafale', cooldown: 18, duration: 4 },
  windup_biplane: { id: 'rewind', cooldown: 16, duration: 0 },
  foam_glider: { id: 'ghost', cooldown: 20, duration: 2.5 },
  diecast_bomber: { id: 'heavy_bomb', cooldown: 15, duration: 0 },
  toy_helicopter: { id: 'rotor_shield', cooldown: 18, duration: 4 },
  paper_plane: { id: 'tailwind', cooldown: 14, duration: 3.5 },
};

/** « Rafale »: fire rate multiplier (and no heat) */
export const RAFALE_FIRE_MUL = 1.6;
/** « Remontoir »: hull repaired */
export const REWIND_REPAIR = 15;
/** « Rotor bouclier »: shield points */
export const ROTOR_SHIELD_HP = 35;
/** « Bombe lourde »: launch speed (cm/s), damage at the centre, burst radius (cm), fuse (s) */
export const HEAVY_BOMB = { speed: 150, damage: 50, splashRadius: 55, ttl: 1.6, gravity: 120 } as const;

export function planePower(planeId: PlaneId): PlanePower | null {
  return Object.hasOwn(PLANE_POWERS, planeId) ? (PLANE_POWERS[planeId] ?? null) : null;
}

/** Powers are for combat: not in the race nor in « Premier vol ». */
export function powersAllowed(mode: GameModeId): boolean {
  return canShoot(mode) && !isTutorial(mode);
}

/** Share of the cooldown still to wait, 0 (ready) to 1 (just used). */
export function powerCooldownRatio(planeId: PlaneId, cooldownLeft: number): number {
  const power = planePower(planeId);
  if (!power || cooldownLeft <= 0) return 0;
  return Math.min(1, cooldownLeft / power.cooldown);
}
