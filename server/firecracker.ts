import { planeHitboxRadius } from '../shared/dayRules';
import {
  FIRECRACKER_FIRST_DELAY,
  FIRECRACKER_NEXT_DELAY,
  FIRECRACKER_NO_RETURN,
  FIRECRACKER_SURVIVE_POINTS,
  FIRECRACKER_TOUCH_MARGIN,
  drawFuse,
  fuseAfterPass,
  isFirecrackerTag,
  type FirecrackerRoomState,
} from '../shared/firecracker';
import type { RoundOutcome } from '../shared/rules';
import { emitScores, type LoopCallbacks } from './loop/callbacks';
import type { ServerPlayer, ServerRoom } from './types';

/** « Pétard à mèche », server side (rules in shared/firecracker.ts). */

/** Still in the round (not blown up, not a spectator who joined late). */
function inRound(p: ServerPlayer): boolean {
  return !p.enemyKind && p.sim.lives > 0;
}

function flying(p: ServerPlayer): boolean {
  return inRound(p) && p.sim.alive;
}

const feedId = (tag: string) => `${Date.now()}-${tag}-${Math.random().toString(36).slice(2, 7)}`;

/** Start of a round: no firecracker yet, the first one is lit after a short moment. */
export function prepareFirecrackerRound(room: ServerRoom): void {
  room.firecracker = { carrierId: null, fuse: 0, relight: FIRECRACKER_FIRST_DELAY, lastCarrierId: null, noReturn: 0 };
}

/** What the clients are told. */
export function firecrackerState(room: ServerRoom): FirecrackerRoomState | null {
  const f = room.firecracker;
  if (!f) return null;
  let stillIn = 0;
  for (const p of room.players.values()) if (inRound(p)) stillIn++;
  return {
    carrierId: f.carrierId,
    blowsAtTimer: f.carrierId ? Math.round((room.roundTimer - f.fuse) * 100) / 100 : null,
    stillIn,
  };
}

function passTo(room: ServerRoom, from: ServerPlayer, to: ServerPlayer, callbacks: LoopCallbacks): void {
  const f = room.firecracker;
  if (!f) return;
  f.lastCarrierId = from.id;
  f.noReturn = FIRECRACKER_NO_RETURN;
  f.carrierId = to.id;
  f.fuse = fuseAfterPass(f.fuse);
  callbacks.emitRoomState(room);
  callbacks.emitKillFeed(room, {
    id: feedId('pass'),
    killerName: from.nickname,
    killerTeam: from.team,
    victimName: to.nickname,
    victimTeam: to.team,
    reason: 'bonus',
    bonusKind: 'firecracker',
    timestamp: Date.now(),
  });
}

function canReceive(room: ServerRoom, p: ServerPlayer): boolean {
  const f = room.firecracker;
  return !!f && flying(p) && p.id !== f.carrierId && !(p.id === f.lastCarrierId && f.noReturn > 0);
}

/** The carrier's pellet hit `target`: the firecracker goes to it. True when it was passed. */
export function passFirecrackerByPellet(room: ServerRoom, ownerId: string, target: ServerPlayer, callbacks: LoopCallbacks): boolean {
  const f = room.firecracker;
  if (!isFirecrackerTag(room.settings.mode) || !f || f.carrierId !== ownerId || !canReceive(room, target)) return false;
  const from = room.players.get(ownerId);
  if (!from) return false;
  passTo(room, from, target, callbacks);
  return true;
}

/** Is this pilot's pellet able to pass the firecracker on (it carries it)? */
export function carriesFirecracker(room: ServerRoom, playerId: string): boolean {
  return isFirecrackerTag(room.settings.mode) && room.firecracker?.carrierId === playerId;
}

/** The fuse ran out: the carrier is out of the round, the others score. */
function blowUp(room: ServerRoom, carrier: ServerPlayer, all: ServerPlayer[], callbacks: LoopCallbacks): void {
  const f = room.firecracker;
  if (!f) return;
  f.carrierId = null;
  f.relight = FIRECRACKER_NEXT_DELAY;
  f.lastCarrierId = null;
  f.noReturn = 0;
  const sim = carrier.sim;
  const wasFlying = sim.alive;
  sim.alive = false;
  sim.hp = 0;
  sim.lives = 0;
  sim.respawnTimer = 0;
  sim.secondaryPowerUp = null;
  sim.secondaryUses = 0;
  sim.shieldTimer = 0;
  sim.shieldHp = 0;
  sim.turboTimer = 0;
  carrier.deaths++;
  room.lastElimination = { victimId: carrier.id, killerId: null, at: room.elapsedTime };
  if (wasFlying) {
    callbacks.emitHit(room, {
      targetId: carrier.id,
      attackerId: carrier.id,
      damage: 999,
      x: Math.round(sim.x * 100) / 100,
      y: Math.round(sim.y * 100) / 100,
      z: Math.round(sim.z * 100) / 100,
      fatal: true,
    });
  }
  callbacks.emitKillFeed(room, {
    id: feedId('boom'),
    killerName: '',
    killerTeam: 'none',
    victimName: carrier.nickname,
    victimTeam: carrier.team,
    reason: 'hazard',
    hazardNameFr: 'Pétard',
    timestamp: Date.now(),
  });
  for (const p of all) if (inRound(p)) p.score += FIRECRACKER_SURVIVE_POINTS;
  emitScores(room, callbacks);
  callbacks.emitRoomState(room);
}

/** Every tick: light a firecracker, burn the fuse, pass it on touch, blow it up. */
export function stepFirecracker(room: ServerRoom, all: ServerPlayer[], dt: number, callbacks: LoopCallbacks, draw: () => number = Math.random): void {
  const f = room.firecracker;
  if (!f) return;
  f.noReturn = Math.max(0, f.noReturn - dt);
  let carrier = f.carrierId ? room.players.get(f.carrierId) : undefined;
  if (f.carrierId && (!carrier || !inRound(carrier))) {
    // The carrier left the room: a new one is lit in a moment
    f.carrierId = null;
    f.relight = FIRECRACKER_NEXT_DELAY;
    carrier = undefined;
    callbacks.emitRoomState(room);
  }
  if (!carrier) {
    const candidates = all.filter(flying);
    if (candidates.length < 2) return;
    f.relight -= dt;
    if (f.relight > 0) return;
    const pick = candidates[Math.min(candidates.length - 1, Math.floor(draw() * candidates.length))];
    f.carrierId = pick.id;
    f.fuse = drawFuse(draw());
    f.lastCarrierId = null;
    f.noReturn = 0;
    callbacks.emitRoomState(room);
    callbacks.emitKillFeed(room, {
      id: feedId('lit'),
      killerName: pick.nickname,
      killerTeam: pick.team,
      victimName: '',
      victimTeam: 'none',
      reason: 'bonus',
      bonusKind: 'firecracker_lit',
      timestamp: Date.now(),
    });
    return;
  }
  f.fuse -= dt;
  if (f.fuse <= 0) {
    blowUp(room, carrier, all, callbacks);
    return;
  }
  if (!carrier.sim.alive) return;
  // Touching another plane passes it on
  const cs = carrier.sim;
  const reachBase = planeHitboxRadius(carrier.cosmetics.planeId, room.dayRule) + FIRECRACKER_TOUCH_MARGIN;
  for (const other of all) {
    if (other === carrier || !canReceive(room, other)) continue;
    const reach = reachBase + planeHitboxRadius(other.cosmetics.planeId, room.dayRule);
    if (Math.hypot(other.sim.x - cs.x, other.sim.y - cs.y, other.sim.z - cs.z) < reach) {
      passTo(room, carrier, other, callbacks);
      return;
    }
  }
}

/** Round result: the last pilot still in the round; at the end of the time, the best score among them. */
export function firecrackerRoundOutcome(room: ServerRoom): RoundOutcome | null {
  const pilots = Array.from(room.players.values()).filter((p) => !p.enemyKind);
  const left = pilots.filter(inRound);
  if (pilots.length >= 2 && left.length <= 1) {
    const w = left[0];
    return w
      ? { finished: true, winnerId: w.id, winnerTeam: 'none', winnerName: w.nickname }
      : { finished: true, winnerId: null, winnerTeam: 'none', winnerName: '' };
  }
  if (room.roundTimer > 0) return null;
  const best = [...left].sort((a, b) => b.score - a.score)[0];
  return best
    ? { finished: true, winnerId: best.id, winnerTeam: 'none', winnerName: best.nickname }
    : { finished: true, winnerId: null, winnerTeam: 'none', winnerName: '' };
}
