import type { GameModeId } from './types';

/**
 * « Pétard à mèche » (mode 'firecracker_tag', chacun pour soi): one pilot carries a lit firecracker.
 * They pass it on by touching another plane or by hitting it with a pellet (planes do not hurt each
 * other in this mode); the one who just gave it away cannot get it straight back. When the fuse runs
 * out, the carrier blows up and is out of the round; a new firecracker is lit a moment later. The last
 * pilot still in the round wins. Crashes cost nothing but a respawn.
 */
export const FIRECRACKER_FUSE_MIN = 18;
export const FIRECRACKER_FUSE_MAX = 30;
/** Seconds before the first firecracker is lit, and between a blast and the next one */
export const FIRECRACKER_FIRST_DELAY = 3;
export const FIRECRACKER_NEXT_DELAY = 2.5;
/** The previous carrier cannot get it back for this long */
export const FIRECRACKER_NO_RETURN = 3;
/** The new carrier always gets at least this much fuse */
export const FIRECRACKER_MIN_LEFT = 3;
/** Touch distance added to both hitboxes */
export const FIRECRACKER_TOUCH_MARGIN = 6;
/** Points to every pilot still in the round at each blast */
export const FIRECRACKER_SURVIVE_POINTS = 25;
export const FIRECRACKER_DURATION = 360;

/** What the clients know: who carries it and when it blows (as a value of the round timer). */
export interface FirecrackerRoomState {
  carrierId: string | null;
  /** The round timer value at which the fuse runs out (null while none is lit) */
  blowsAtTimer: number | null;
  /** Pilots still in the round */
  stillIn: number;
}

export function isFirecrackerTag(mode: GameModeId): boolean {
  return mode === 'firecracker_tag';
}

/** Length of a new fuse, from a draw in [0, 1). */
export function drawFuse(draw: number): number {
  return FIRECRACKER_FUSE_MIN + draw * (FIRECRACKER_FUSE_MAX - FIRECRACKER_FUSE_MIN);
}

/** Fuse left after a pass (never almost nothing for the new carrier). */
export function fuseAfterPass(fuse: number): number {
  return Math.max(fuse, FIRECRACKER_MIN_LEFT);
}
