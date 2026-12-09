import { getPlaneForward, stepPlanePhysics } from '../../shared/flightPhysics';
import { upgradeStats } from '../../shared/survivalUpgrades';
import type { MapDefinition } from '../../shared/maps/types';
import { roundDuration } from '../../shared/objectives';
import { computeVacuumState } from '../../shared/powerups';
import type { PlaneArchetype } from '../../shared/planes';
import type { PlayerInputState } from '../../shared/types';
import { computeBotInput } from '../bots';
import type { ServerPlayer, ServerRoom } from '../types';
import type { LoopCallbacks } from './callbacks';
import { damageDestructible, handlePlaneCrashDamage } from './damage';
import { rafaleActive } from './planePower';
import { RAFALE_FIRE_MUL } from '../../shared/planePowers';

/** Consequences of a physics step: a prop that was hit takes damage, a hazard or a crash hurts the plane. */
function handleFlightContacts(
  room: ServerRoom,
  player: ServerPlayer,
  res: ReturnType<typeof stepPlanePhysics>,
  callbacks: LoopCallbacks
): void {
  if (res.collidedColliderId) {
    damageDestructible(room, res.collidedColliderId, 22, player.id, callbacks);
  }
  if (res.triggeredHazard) {
    handlePlaneCrashDamage(
      room,
      player,
      res.triggeredHazard.damage,
      'hazard',
      callbacks,
      res.triggeredHazard.nameFr
    );
  } else if (res.collisionDamage > 0) {
    handlePlaneCrashDamage(room, player, res.collisionDamage, 'crash', callbacks);
  }
}

/**
 * Flies one plane for this tick and returns the input it used (null when none). Bots: their AI.
 * Players: their queued inputs (see stepHumanInputs).
 */
export function stepPlayerFlight(
  room: ServerRoom,
  player: ServerPlayer,
  allPlayers: ServerPlayer[],
  map: MapDefinition,
  arch: PlaneArchetype,
  dt: number,
  callbacks: LoopCallbacks
): PlayerInputState | null {
  let latestInput: PlayerInputState | null = null;
  // A pilot who dropped (reload, network) flies on autopilot until it is back: steered like a bot so
  // it does not hit the first wall, but it never shoots nor uses its item
  const autopilot = !player.isBot && !player.connected && player.inputQueue.length === 0;
  if (player.isBot || autopilot) {
    latestInput = computeBotInput(
      player,
      allPlayers,
      room.settings,
      map,
      dt,
      room.elapsedTime,
      room.powerUps,
      roundDuration(room.settings.mode) - room.roundTimer,
      room.suddenDeath ? computeVacuumState(room.suddenDeathElapsed, map) : null,
      room.socks ?? null,
      homingThreat(room, player),
      room.firecracker ?? null
    );
    if (autopilot) latestInput = { ...latestInput, fire: false, useSecondary: false, usePower: false, barrelRollDir: 0 };
    else player.lastProcessedSeq = latestInput.seq;
  } else {
    latestInput = stepHumanInputs(player, map, arch, dt, room, callbacks);
  }

  if ((player.isBot || autopilot) && latestInput) {
    const res = stepPlanePhysics(
      player.sim,
      latestInput,
      arch,
      map,
      room.elapsedTime,
      room.destroyedColliderIds
    );
    handleFlightContacts(room, player, res, callbacks);
  }
  return latestInput;
}

/** Inputs a player may have waiting beyond the one being played (older ones are stale: dropped). */
export const MAX_INPUT_BACKLOG = 2;
/** Time credit a player may bank (s): enough for network jitter, too little to cheat with. */
const MAX_TIME_CREDIT = 0.1;

/**
 * A player's queued inputs for this tick, within an authoritative time budget (no speed or cooldown
 * cheats). Each input is played with its own dt, exactly like the client predicted it (the budget
 * may go slightly negative and is paid back next ticks). The backlog never grows: stale inputs are
 * dropped (their shots, items and rolls are kept). With nothing received, the plane waits one tick
 * (jitter: the input is usually just late), then holds the last steering briefly (packet loss), and
 * inputs arriving for moments already played that way are skipped.
 */
function stepHumanInputs(
  player: ServerPlayer,
  map: MapDefinition,
  arch: PlaneArchetype,
  dt: number,
  room: ServerRoom,
  callbacks: LoopCallbacks
): PlayerInputState | null {
  player.dtBudget = Math.min(MAX_TIME_CREDIT, player.dtBudget + dt);
  const queue = player.inputQueue;
  if (queue.length === 0) {
    player.idleTicks++;
    if (player.idleTicks < 2) return null; // probably just late: wait for it
    player.idleRepeatTime += dt;
    const stepDt = Math.max(0, Math.min(dt, player.dtBudget));
    if (stepDt <= 0) return null;
    player.dtBudget -= stepDt;
    player.extrapolated += stepDt;
    const holdLast = player.lastInput !== null && player.idleRepeatTime <= 0.22;
    const held: PlayerInputState = {
      seq: player.lastProcessedSeq,
      dt: stepDt,
      aimX: holdLast ? player.lastInput!.aimX : 0,
      aimY: holdLast ? player.lastInput!.aimY : 0,
      throttle: holdLast ? player.lastInput!.throttle : 0,
      roll: holdLast ? player.lastInput!.roll : 0,
      boost: holdLast ? player.lastInput!.boost : false,
      fire: false,
      useSecondary: false,
      barrelRollDir: 0,
    };
    const res = stepPlanePhysics(player.sim, held, arch, map, room.elapsedTime, room.destroyedColliderIds);
    handleFlightContacts(room, player, res, callbacks);
    return held;
  }

  player.idleTicks = 0;
  // One-off actions of the inputs we skip are carried to the next one played
  const carry = { fire: false, useSecondary: false, usePower: false, barrelRollDir: 0 as -1 | 0 | 1 };
  const skip = () => {
    const old = queue.shift()!;
    carry.fire ||= old.fire;
    carry.useSecondary ||= old.useSecondary;
    carry.usePower ||= old.usePower === true;
    if (old.barrelRollDir !== 0) carry.barrelRollDir = old.barrelRollDir;
    player.lastProcessedSeq = Math.max(player.lastProcessedSeq, old.seq);
  };
  // Late inputs for time already played by holding the last steering
  while (queue.length > 1 && player.extrapolated > 0) {
    player.extrapolated -= Math.min(0.05, Math.max(0.005, queue[0].dt));
    skip();
  }
  player.extrapolated = 0;
  // Backlog (burst after a stall, or a flooding client): keep only the freshest
  while (queue.length > MAX_INPUT_BACKLOG + 1) skip();

  let latest: PlayerInputState | null = null;
  let firedInTick = false;
  let usedSecondaryInTick = false;
  let usedPowerInTick = false;
  while (queue.length > 0 && player.dtBudget > 0) {
    const inp = queue.shift()!;
    const played: PlayerInputState = {
      ...inp,
      dt: Math.min(0.05, Math.max(0.005, inp.dt)),
      fire: inp.fire || carry.fire,
      useSecondary: inp.useSecondary || carry.useSecondary,
      usePower: inp.usePower === true || carry.usePower,
      barrelRollDir: inp.barrelRollDir !== 0 ? inp.barrelRollDir : carry.barrelRollDir,
    };
    carry.fire = false;
    carry.useSecondary = false;
    carry.usePower = false;
    carry.barrelRollDir = 0;
    player.dtBudget -= played.dt;
    const res = stepPlanePhysics(player.sim, played, arch, map, room.elapsedTime, room.destroyedColliderIds);
    player.lastProcessedSeq = played.seq;
    player.lastInput = { ...played, fire: false, useSecondary: false, usePower: false, barrelRollDir: 0 };
    player.idleRepeatTime = 0;
    if (played.fire) firedInTick = true;
    if (played.useSecondary) usedSecondaryInTick = true;
    if (played.usePower) usedPowerInTick = true;
    handleFlightContacts(room, player, res, callbacks);
    latest = played;
  }
  // Out of time credit with actions still pending: they go with the next input
  if (queue.length > 0 && (carry.fire || carry.useSecondary || carry.usePower || carry.barrelRollDir !== 0)) {
    queue[0] = {
      ...queue[0],
      fire: queue[0].fire || carry.fire,
      useSecondary: queue[0].useSecondary || carry.useSecondary,
      usePower: queue[0].usePower === true || carry.usePower,
      barrelRollDir: queue[0].barrelRollDir !== 0 ? queue[0].barrelRollDir : carry.barrelRollDir,
    };
  }
  return latest ? { ...latest, fire: firedInTick, useSecondary: usedSecondaryInTick, usePower: usedPowerInTick } : null;
}

/** Fires the primary gun (cooldown and overheating permitting). */
export function firePrimary(room: ServerRoom, player: ServerPlayer, arch: PlaneArchetype): void {
  if (player.sim.overheated || player.sim.fireCooldown > 0) return;
  // « Survie »: improvement cards (faster, harder-hitting, cooler, longer shots)
  const up = player.upgrades && player.upgrades.length > 0 ? upgradeStats(player.upgrades) : null;
  // « Rafale » (the jet's power): faster, and the gun does not heat up
  const rafale = rafaleActive(player);
  player.sim.fireCooldown = 1 / (arch.fireRate * (up?.fireRateMul ?? 1) * (rafale ? RAFALE_FIRE_MUL : 1));
  if (!rafale) player.sim.heat = Math.min(100, player.sim.heat + arch.overheatPerShot * (up?.heatMul ?? 1));
  if (player.sim.heat >= 100) {
    player.sim.overheated = true;
  }

  const fwd = getPlaneForward(player.sim);
  room.projectiles.push({
    id: room.nextProjectileId++,
    ownerId: player.id,
    team: player.team,
    x: player.sim.x + fwd.x * 7,
    y: player.sim.y + fwd.y * 7,
    z: player.sim.z + fwd.z * 7,
    vx: fwd.x * (arch.projectileSpeed + player.sim.speed * 0.35),
    vy: fwd.y * (arch.projectileSpeed + player.sim.speed * 0.35),
    vz: fwd.z * (arch.projectileSpeed + player.sim.speed * 0.35),
    damage: arch.damage * (up?.damageMul ?? 1),
    heavy: arch.heavyGun,
    ttl: 1.4 * (up?.rangeMul ?? 1),
  });
}

/** The closest enemy missile or spinning top coming at this plane (distance), for the bots' dodges. */
function homingThreat(room: ServerRoom, player: ServerPlayer): number | null {
  let best: number | null = null;
  for (const sp of room.secondaryProjectiles) {
    if (sp.kind !== 'rubber_missile' && sp.kind !== 'spinning_top') continue;
    if (sp.ownerId === player.id || (player.team !== 'none' && sp.team === player.team)) continue;
    const dx = player.sim.x - sp.x;
    const dy = player.sim.y - sp.y;
    const dz = player.sim.z - sp.z;
    const d = Math.hypot(dx, dy, dz);
    const v = Math.hypot(sp.vx, sp.vy, sp.vz);
    if (d > 200 || v < 1 || (dx * sp.vx + dy * sp.vy + dz * sp.vz) / (d * v) < 0.75) continue;
    if (best === null || d < best) best = d;
  }
  return best;
}
