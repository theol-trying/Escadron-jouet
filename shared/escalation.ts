import type { PlaneId } from './types';

/**
 * « Escalade des jouets » (mode 'toy_escalation', chacun pour soi): everyone starts in the armoured
 * diecast bomber; each plane you shoot down moves you up to the next plane of the ladder, sturdiest
 * to most fragile. The first pilot who shoots someone down while flying the paper plane wins the round.
 * Free respawns; a crash or being shot down does not move you down.
 */
export const ESCALATION_LADDER: readonly PlaneId[] = [
  'diecast_bomber',
  'windup_biplane',
  'toy_helicopter',
  'plastic_jet',
  'foam_glider',
  'paper_plane',
];

/** Round length (the ladder usually ends sooner) */
export const ESCALATION_DURATION = 300;
/** Short shelter after climbing to the next plane */
export const ESCALATION_SWAP_INVULN = 1;

export function isEscalation(mode: string): boolean {
  return mode === 'toy_escalation';
}

/** Step of the ladder of a plane (0 = the bomber), -1 when not on it. */
export function escalationStep(planeId: PlaneId): number {
  return ESCALATION_LADDER.indexOf(planeId);
}

/** The plane after this step (null on the last one: the next kill wins). */
export function nextEscalationPlane(step: number): PlaneId | null {
  return step >= 0 && step < ESCALATION_LADDER.length - 1 ? ESCALATION_LADDER[step + 1] : null;
}

/** On the last plane: one more kill wins. */
export function onLastStep(step: number): boolean {
  return step === ESCALATION_LADDER.length - 1;
}

/** Who is ahead when the time runs out: the highest step, then the most kills. */
export function escalationLeader<T extends { step: number; kills: number }>(players: readonly T[]): T | null {
  let best: T | null = null;
  for (const p of players) {
    if (!best || p.step > best.step || (p.step === best.step && p.kills > best.kills)) best = p;
  }
  return best;
}
