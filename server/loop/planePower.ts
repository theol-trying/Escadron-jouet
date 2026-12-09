import { HEAVY_BOMB, REWIND_REPAIR, ROTOR_SHIELD_HP, planePower } from '../../shared/planePowers';
import type { ServerPlayer, ServerRoom } from '../types';
import { getPlaneForward } from '../../shared/flightPhysics';
import type { LoopCallbacks } from './callbacks';
import { round2 } from './geometry';

/**
 * The power of each plane (shared/planePowers.ts): cooldown and effect timers, and what using it
 * does. Effects lasting a while are read elsewhere: « Rafale » in firePrimary, « Mousse fantôme »
 * wherever a plane can be hit (isGhost).
 */
export function stepPlanePower(player: ServerPlayer, dt: number): void {
  if (player.powerCooldown) player.powerCooldown = Math.max(0, player.powerCooldown - dt);
  if (player.powerTimer) player.powerTimer = Math.max(0, player.powerTimer - dt);
}

/** The pilot pressed the power key: used if its plane has one and it is ready. */
export function activatePlanePower(room: ServerRoom, player: ServerPlayer, callbacks: LoopCallbacks): boolean {
  const power = planePower(player.cosmetics.planeId);
  if (!power || player.enemyKind || !player.sim.alive || (player.powerCooldown ?? 0) > 0) return false;
  player.powerCooldown = power.cooldown;
  player.powerTimer = power.duration;
  const sim = player.sim;
  switch (power.id) {
    case 'rafale':
      sim.heat = 0;
      sim.overheated = false;
      break;
    case 'rewind':
      sim.heat = 0;
      sim.overheated = false;
      sim.boost = 100;
      sim.hp = Math.min(sim.maxHp, sim.hp + REWIND_REPAIR);
      // Same sparkle as the repair tape
      callbacks.emitHit(room, { targetId: player.id, attackerId: player.id, damage: 0, x: round2(sim.x), y: round2(sim.y), z: round2(sim.z), fatal: false });
      break;
    case 'ghost':
      break;
    case 'heavy_bomb': {
      const fwd = getPlaneForward(sim);
      room.secondaryProjectiles.push({
        id: room.nextProjectileId++,
        kind: 'heavy_bomb',
        ownerId: player.id,
        team: player.team,
        x: sim.x + fwd.x * 6,
        y: sim.y + fwd.y * 6 - 4,
        z: sim.z + fwd.z * 6,
        vx: fwd.x * HEAVY_BOMB.speed,
        vy: fwd.y * HEAVY_BOMB.speed,
        vz: fwd.z * HEAVY_BOMB.speed,
        damage: HEAVY_BOMB.damage,
        radius: 5,
        ttl: HEAVY_BOMB.ttl,
        maxTtl: HEAVY_BOMB.ttl,
      });
      break;
    }
    case 'rotor_shield':
      sim.shieldTimer = Math.max(sim.shieldTimer, power.duration);
      sim.shieldHp = Math.max(sim.shieldHp, ROTOR_SHIELD_HP);
      break;
    case 'tailwind':
      sim.turboTimer = Math.max(sim.turboTimer, power.duration);
      sim.boost = 100;
      break;
  }
  return true;
}

/** The power of this plane is working right now (for the display, and for the timed effects). */
export function powerActive(player: ServerPlayer): boolean {
  return (player.powerTimer ?? 0) > 0;
}

/** « Rafale » on: faster fire, no heat. */
export function rafaleActive(player: ServerPlayer): boolean {
  return powerActive(player) && planePower(player.cosmetics.planeId)?.id === 'rafale';
}

/** « Mousse fantôme » on: shots go through this plane. */
export function isGhost(player: ServerPlayer): boolean {
  return powerActive(player) && planePower(player.cosmetics.planeId)?.id === 'ghost';
}
