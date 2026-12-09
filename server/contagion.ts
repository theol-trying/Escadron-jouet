import {
  CONTAGION_FLIES,
  CONTAGION_LATE_JOIN,
  CONTAGION_PILOTS,
  CONTAGION_STING,
  CONTAGION_STING_COOLDOWN,
  contagionOutcome,
  patientZeroCount,
} from '../shared/contagion';
import { roundDuration } from '../shared/objectives';
import { PLANE_ARCHETYPES } from '../shared/planes';
import type { RoundOutcome } from '../shared/rules';
import type { LoopCallbacks } from './loop/callbacks';
import { applyCombatDamage } from './loop/damage';
import type { ServerPlayer, ServerRoom } from './types';
import { infect, isContagionFly } from './loop/infection';

/** « Contagion », server side (rules in shared/contagion.ts). */

export { infect, isContagionFly, onContagionDeath } from './loop/infection';

/** Back to the plane chosen in the hangar (new round, end of the match, back to the lobby). */
export function restoreHomePlanes(room: ServerRoom): void {
  for (const p of room.players.values()) {
    if (p.homePlaneId) {
      p.cosmetics = { ...p.cosmetics, planeId: p.homePlaneId };
      p.homePlaneId = undefined;
    }
    p.patientZero = undefined;
  }
}


/** Turns an infected pilot's plane into a fly (before it takes off again). */
function becomeFly(p: ServerPlayer): void {
  if (!p.homePlaneId && p.cosmetics.planeId !== 'fly') p.homePlaneId = p.cosmetics.planeId;
  p.cosmetics = { ...p.cosmetics, planeId: 'fly' };
}

/**
 * Before the spawns of a round: everyone back in their own plane and in the pilots' team, then the
 * « patients zéro » drawn among them start as flies.
 */
export function prepareContagionRound(room: ServerRoom, rng: () => number = Math.random): void {
  restoreHomePlanes(room);
  const pilots = Array.from(room.players.values()).filter((p) => !p.enemyKind);
  for (const p of pilots) {
    p.team = CONTAGION_PILOTS;
    p.contagionRound = room.roundNumber;
    p.stingCooldown = 0;
  }
  const n = patientZeroCount(pilots.length);
  // A fair draw among everyone (bots included)
  const pool = [...pilots];
  for (let i = 0; i < n && pool.length > 0; i++) {
    const k = Math.floor(rng() * pool.length) % pool.length;
    const p = pool.splice(k, 1)[0];
    infect(p);
    becomeFly(p);
    p.patientZero = true;
  }
}


/**
 * One tick: newcomers (a fly when they arrive late), the infected turn into flies before taking off
 * again, the flies sting the pilots they fly into.
 */
export function stepContagion(room: ServerRoom, all: ServerPlayer[], dt: number, callbacks: LoopCallbacks): void {
  let changed = false;
  const roundElapsed = roundDuration(room.settings.mode) - room.roundTimer;
  for (const p of all) {
    if (p.enemyKind) continue;
    if (p.contagionRound !== room.roundNumber) {
      p.contagionRound = room.roundNumber;
      if (roundElapsed > CONTAGION_LATE_JOIN) infect(p);
      else p.team = CONTAGION_PILOTS;
      changed = true;
    }
    if (p.team === CONTAGION_FLIES && p.cosmetics.planeId !== 'fly') {
      // (a latecomer already in the air in its own plane: back to the hangar for a moment, it
      // takes off again as a fly)
      if (p.sim.alive) {
        p.sim.alive = false;
        p.sim.respawnTimer = 0.5;
      }
      becomeFly(p);
      changed = true;
    }
  }

  const pilots = all.filter((p) => !p.enemyKind && p.team === CONTAGION_PILOTS && p.sim.alive);
  const reach = PLANE_ARCHETYPES.fly.hitboxRadius + 2;
  for (const fly of all) {
    if (!isContagionFly(fly) || fly.team !== CONTAGION_FLIES || !fly.sim.alive) continue;
    fly.stingCooldown = Math.max(0, (fly.stingCooldown ?? 0) - dt);
    if (fly.stingCooldown > 0) continue;
    for (const target of pilots) {
      if (!target.sim.alive) continue;
      const r = reach + PLANE_ARCHETYPES[target.cosmetics.planeId].hitboxRadius;
      if (Math.hypot(target.sim.x - fly.sim.x, target.sim.y - fly.sim.y, target.sim.z - fly.sim.z) < r) {
        applyCombatDamage(room, target, fly, CONTAGION_STING, fly.sim.x, fly.sim.y, fly.sim.z, 'gun', undefined, callbacks);
        fly.stingCooldown = CONTAGION_STING_COOLDOWN;
        break;
      }
    }
  }
  if (changed) callbacks.emitRoomState(room);
}

/** Round result: null while it goes on. */
export function contagionRoundOutcome(room: ServerRoom): RoundOutcome | null {
  const teams = Array.from(room.players.values())
    .filter((p) => !p.enemyKind)
    .map((p) => p.team);
  const o = contagionOutcome(teams, room.roundTimer);
  return o.finished ? { finished: true, winnerId: null, winnerTeam: o.winnerTeam, winnerName: o.winnerName } : null;
}
