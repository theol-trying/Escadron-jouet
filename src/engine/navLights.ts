import type { PlaneId } from '../../shared/types';

/**
 * Navigation lights, like real planes: red on the left wingtip, green on the right, a white
 * strobe at the tail. They tell from afar which way a plane is flying (coming at us or going
 * away). Soft by day, bright during a blackout. Drawn as glows (no extra draw call).
 */

type Vec3 = [number, number, number];

/** Right wingtip (the left one is mirrored) and tail strobe, plane frame (nose toward -Z). */
export const NAV_LIGHTS: Partial<Record<PlaneId, { tip: Vec3; tail: Vec3 }>> = {
  // Just outside the wingtips and behind the tail, so the plane itself never hides them
  plastic_jet: { tip: [5.2, -0.1, 0.0], tail: [0, 0.2, 4.6] },
  windup_biplane: { tip: [5.25, 1.6, -0.9], tail: [0, 0.3, 3.7] },
  foam_glider: { tip: [5.8, 0.6, 0.8], tail: [0, 0.3, 3.95] },
  diecast_bomber: { tip: [6.0, 0.25, 0.05], tail: [0, 2.2, 3.3] },
  toy_helicopter: { tip: [1.75, 0.1, -0.6], tail: [0, 0.9, 5.6] },
  paper_plane: { tip: [5.1, 0.8, 4.2], tail: [0, 0.4, 4.5] },
};

export const NAV_RED = 0xff3b3b;
export const NAV_GREEN = 0x3bff6e;
export const NAV_WHITE = 0xffffff;

/** Strobe cycle (s): two quick flashes, then a pause. */
const STROBE_PERIOD = 1.3;

export interface NavGlow {
  x: number;
  y: number;
  z: number;
  hex: number;
  size: number;
  intensity: number;
}

/** Whether the tail strobe is lit at `time` (s); `phase` keeps planes from flashing together. */
export function strobeOn(time: number, phase: number): boolean {
  const t = (((time + phase) % STROBE_PERIOD) + STROBE_PERIOD) % STROBE_PERIOD;
  return t < 0.07 || (t >= 0.17 && t < 0.24);
}

/** A steady phase in [0, STROBE_PERIOD) from a pilot id. */
export function strobePhase(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return (h % 1000) / 1000 * STROBE_PERIOD;
}

/**
 * The glows of one plane's lights (plane frame), `darkness` 0 by day … 1 in a full blackout.
 * Survival enemies have none.
 */
export function navLightGlows(planeId: PlaneId, time: number, phase: number, darkness: number): NavGlow[] {
  const m = NAV_LIGHTS[planeId];
  if (!m) return [];
  const d = Math.max(0, Math.min(1, darkness));
  const size = 2.1 + 1.4 * d;
  const intensity = 0.8 + 0.2 * d;
  const [x, y, z] = m.tip;
  const out: NavGlow[] = [
    { x: -x, y, z, hex: NAV_RED, size, intensity },
    { x, y, z, hex: NAV_GREEN, size, intensity },
  ];
  // In the dark the wingtips also light the air around them
  if (d > 0.05) {
    out.push({ x: -x, y, z, hex: NAV_RED, size: 6 * d, intensity: 0.3 * d });
    out.push({ x, y, z, hex: NAV_GREEN, size: 6 * d, intensity: 0.3 * d });
  }
  if (strobeOn(time, phase)) {
    const [tx, ty, tz] = m.tail;
    out.push({ x: tx, y: ty, z: tz, hex: NAV_WHITE, size: 2.4 + 3 * d, intensity: 1 });
  }
  return out;
}
