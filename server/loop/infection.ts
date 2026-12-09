import { CONTAGION_FLIES, CONTAGION_PILOTS } from '../../shared/contagion';
import type { ServerPlayer, ServerRoom } from '../types';

/** « Contagion »: who is a fly, and the pilots that go down becoming flies (used by damage.ts). */

/** Is this pilot flying a fly of « Contagion » (not an enemy of « Survie »)? */
export function isContagionFly(p: ServerPlayer): boolean {
  return p.cosmetics.planeId === 'fly' && !p.enemyKind;
}

/** The pilot becomes a fly: team of the flies now, a fly's body at its next take-off. */
export function infect(p: ServerPlayer): void {
  if (p.enemyKind) return;
  p.team = CONTAGION_FLIES;
  if (!p.homePlaneId && p.cosmetics.planeId !== 'fly') p.homePlaneId = p.cosmetics.planeId;
}

/** A pilot just went down (any cause): it comes back as a fly. */
export function onContagionDeath(room: ServerRoom, victim: ServerPlayer): void {
  if (room.settings.mode !== 'contagion' || victim.enemyKind) return;
  if (victim.team === CONTAGION_PILOTS) infect(victim);
}
