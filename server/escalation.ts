import { GLASS_HULL_FACTOR } from '../shared/dayRules';
import {
  ESCALATION_LADDER,
  ESCALATION_SWAP_INVULN,
  escalationLeader,
  escalationStep,
  isEscalation,
  nextEscalationPlane,
  onLastStep,
} from '../shared/escalation';
import { PLANE_ARCHETYPES } from '../shared/planes';
import type { RoundOutcome } from '../shared/rules';
import type { PlaneId } from '../shared/types';
import type { LoopCallbacks } from './loop/callbacks';
import type { ServerPlayer, ServerRoom } from './types';

/** « Escalade des jouets », server side (ladder in shared/escalation.ts). */

/** Puts a pilot in `planeId` (their own plane comes back at the end of the match, see restoreHomePlanes). */
function boardPlane(room: ServerRoom, p: ServerPlayer, planeId: PlaneId): void {
  if (!p.homePlaneId) p.homePlaneId = p.cosmetics.planeId;
  p.cosmetics = { ...p.cosmetics, planeId };
  const base = PLANE_ARCHETYPES[planeId].maxHp;
  const maxHp = room.dayRule === 'glass' ? Math.max(1, Math.round(base * GLASS_HULL_FACTOR)) : base;
  p.sim.maxHp = maxHp;
  p.sim.hp = maxHp;
}

/** Before the spawns of a round: everyone back at the bottom of the ladder. */
export function prepareEscalationRound(room: ServerRoom): void {
  room.escalationWinner = null;
  for (const p of room.players.values()) {
    if (p.enemyKind) continue;
    if (!p.homePlaneId) p.homePlaneId = p.cosmetics.planeId;
    p.cosmetics = { ...p.cosmetics, planeId: ESCALATION_LADDER[0] };
  }
}

/** A pilot not on the ladder yet (joined during the round) boards the bomber. True when the plane changed. */
export function joinEscalationLadder(room: ServerRoom, p: ServerPlayer): boolean {
  if (!isEscalation(room.settings.mode) || p.enemyKind || escalationStep(p.cosmetics.planeId) >= 0) return false;
  if (!p.homePlaneId) p.homePlaneId = p.cosmetics.planeId;
  p.cosmetics = { ...p.cosmetics, planeId: ESCALATION_LADDER[0] };
  return true;
}

/**
 * A plane shot down: its killer climbs to the next plane right away (in flight, full hull, a short
 * shelter); a kill with the last plane wins the round.
 */
export function onEscalationKill(room: ServerRoom, killer: ServerPlayer | null, victim: ServerPlayer, callbacks: LoopCallbacks): void {
  if (!isEscalation(room.settings.mode) || !killer || killer.id === victim.id || killer.enemyKind) return;
  if (room.escalationWinner) return;
  const step = escalationStep(killer.cosmetics.planeId);
  if (onLastStep(step)) {
    room.escalationWinner = killer.id;
    return;
  }
  const next = step < 0 ? ESCALATION_LADDER[1] : (nextEscalationPlane(step) ?? ESCALATION_LADDER[0]);
  boardPlane(room, killer, next);
  killer.sim.invulnTimer = Math.max(killer.sim.invulnTimer, ESCALATION_SWAP_INVULN);
  callbacks.emitRoomState(room);
  if (onLastStep(escalationStep(next))) {
    // Everyone is warned: one more and it is over
    callbacks.emitKillFeed(room, {
      id: `${Date.now()}-ladder-${killer.id}`,
      killerName: killer.nickname,
      killerTeam: killer.team,
      victimName: '',
      victimTeam: 'none',
      reason: 'bonus',
      bonusKind: 'ladder',
      bonusCount: ESCALATION_LADDER.length,
      timestamp: Date.now(),
    });
  }
}

/** Round result: the winning kill with the last plane, or the highest step when the time runs out. */
export function escalationRoundOutcome(room: ServerRoom): RoundOutcome | null {
  const pilots = Array.from(room.players.values()).filter((p) => !p.enemyKind);
  if (room.escalationWinner) {
    const w = room.players.get(room.escalationWinner);
    return { finished: true, winnerId: room.escalationWinner, winnerTeam: 'none', winnerName: w?.nickname ?? '' };
  }
  if (room.roundTimer > 0) return null;
  const leader = escalationLeader(pilots.map((p) => ({ p, step: escalationStep(p.cosmetics.planeId), kills: p.kills })));
  return leader
    ? { finished: true, winnerId: leader.p.id, winnerTeam: 'none', winnerName: leader.p.nickname }
    : { finished: true, winnerId: null, winnerTeam: 'none', winnerName: '' };
}
