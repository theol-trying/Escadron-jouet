/**
 * Arcade camera motion, pure maths (tested): the chase view leans a little with the plane, looks
 * into the turn, zooms in for a blink on a kill and kicks wider when the turbo fires.
 */

/** Share of the plane's bank the chase camera follows, and the most it ever leans. */
export const TILT_SHARE = 0.3;
export const MAX_TILT = (25 * Math.PI) / 180;

/** How far the look point moves into the turn (units per rad/s) and its limit (look point 30 units ahead). */
export const LEAD_PER_TURN = 3.2;
export const MAX_LEAD = 8;

/** Kill punch: the view narrows by this many degrees, quickly, then settles back. */
export const PUNCH_DEG = 4;
const PUNCH_IN = 0.08;
/** Turbo kick: extra degrees of field of view the moment the turbo fires. */
export const KICK_DEG = 6;
const KICK_IN = 0.05;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/**
 * Bank of the plane as the camera should read it (radians, + = right wing down), from the vertical
 * components of its right and up axes. Upside down it reads as level, so a loop or a barrel roll
 * never flips the camera, and it stays continuous through every attitude.
 */
export function bankForCamera(rightY: number, upY: number): number {
  return Math.atan2(-rightY, Math.abs(upY));
}

/** Lean of the chase camera for a given bank: a share of it, never more than MAX_TILT. */
export function tiltForBank(bank: number): number {
  return clamp(bank * TILT_SHARE, -MAX_TILT, MAX_TILT);
}

/**
 * Look-ahead into the turn, in the plane's frame: how fast the nose swings right (+) and up (+)
 * in rad/s gives how far the look point moves (vertical half as much, it is less comfortable).
 */
export function leadForTurn(rightRate: number, upRate: number): { x: number; y: number } {
  return {
    x: clamp(rightRate * LEAD_PER_TURN, -MAX_LEAD, MAX_LEAD),
    y: clamp(upRate * LEAD_PER_TURN * 0.5, -MAX_LEAD * 0.5, MAX_LEAD * 0.5),
  };
}

/** Degrees taken off the field of view `age` seconds after a kill (0 once it has settled). */
export function killPunchDeg(age: number): number {
  if (!(age >= 0)) return 0;
  if (age < PUNCH_IN) return PUNCH_DEG * (age / PUNCH_IN);
  const v = PUNCH_DEG * Math.exp(-(age - PUNCH_IN) * 9);
  return v < 0.02 ? 0 : v;
}

/** Degrees added to the field of view `age` seconds after the turbo fired (0 once it has settled). */
export function turboKickDeg(age: number): number {
  if (!(age >= 0)) return 0;
  if (age < KICK_IN) return KICK_DEG * (age / KICK_IN);
  const v = KICK_DEG * Math.exp(-(age - KICK_IN) * 7);
  return v < 0.02 ? 0 : v;
}
