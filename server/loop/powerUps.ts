import {
  ITEM_RAIN_FALL_SPEED,
  ITEM_RAIN_INTERVAL,
  ITEM_RAIN_LIFETIME,
  ITEM_RAIN_MAX,
  ITEM_RAIN_SPOT_RESPAWN,
  MISSILES_MAX,
  MISSILES_REFILL_SECONDS,
} from '../../shared/dayRules';
import { getPlaneForward, getPlaneRight } from '../../shared/flightPhysics';
import type { MapDefinition } from '../../shared/maps/types';
import { BOOMERANG, GLITTER, POWERUPS, SPINNING_TOP_SPEED, pickRandomPowerUp } from '../../shared/powerups';
import type { PowerUpId } from '../../shared/types';
import { canDamageTarget } from '../../shared/rules';
import type { ServerPlayer, ServerRoom } from '../types';
import type { LoopCallbacks } from './callbacks';
import { round2 } from './geometry';

/* Power-ups: glowing spots, pickup, magnet aura and the special items themselves. */

/** Glowing power-up spots: a new pickup appears a while after the last one was taken. */
export function respawnSpotPowerUps(room: ServerRoom, dt: number): void {
  for (const spot of room.powerUpSpots) {
    const occupied = room.powerUps.some((p) => p.spotId === spot.id);
    if (!occupied) {
      spot.respawnTimer -= dt;
      if (spot.respawnTimer <= 0) {
        room.powerUps.push({
          id: `pu_${room.nextPowerUpId++}`,
          powerUpId: roomPowerUp(room),
          x: spot.x,
          y: spot.y,
          z: spot.z,
          spotId: spot.id,
        });
      }
    }
  }
}

/** The next item of the room (« Que des missiles »: only rubber missiles). */
function roomPowerUp(room: ServerRoom): PowerUpId {
  return room.dayRule === 'missiles' ? 'rubber_missile' : pickRandomPowerUp();
}

/**
 * « Pluie d'objets » (règle du jour): an item falls from the ceiling every couple of seconds and drifts
 * down to the floor (or the top of the furniture below it), where it waits a while before vanishing.
 */
export function stepItemRain(room: ServerRoom, map: MapDefinition, dt: number, rng: () => number = Math.random): void {
  const s = map.arenaScale ?? 1;
  let raining = 0;
  for (let i = room.powerUps.length - 1; i >= 0; i--) {
    const pu = room.powerUps[i];
    if (pu.rainTtl === undefined) continue;
    pu.rainTtl -= dt;
    if (pu.rainTtl <= 0) {
      room.powerUps.splice(i, 1);
      continue;
    }
    raining++;
    const rest = pu.rainRestY ?? map.hardBounds.minY;
    if (pu.y > rest) pu.y = Math.max(rest, pu.y - ITEM_RAIN_FALL_SPEED * s * dt);
  }
  room.itemRainTimer = (room.itemRainTimer ?? 1) - dt;
  if (room.itemRainTimer > 0 || raining >= ITEM_RAIN_MAX) return;
  room.itemRainTimer = ITEM_RAIN_INTERVAL;
  const hb = map.hardBounds;
  const y = hb.maxY - 30 * s;
  for (let attempt = 0; attempt < 5; attempt++) {
    const x = hb.minX * 0.8 + rng() * (hb.maxX - hb.minX) * 0.8;
    const z = hb.minZ * 0.8 + rng() * (hb.maxZ - hb.minZ) * 0.8;
    let rest = hb.minY + 14 * s;
    let blocked = false;
    for (const c of map.colliders) {
      if (c.kind !== 'box' || c.hinge || room.destroyedColliderIds.has(c.id)) continue;
      if (x < c.minX || x > c.maxX || z < c.minZ || z > c.maxZ) continue;
      if (c.maxY >= y - 10 * s) {
        // A wall, a shelf up to the ceiling or a lamp: try somewhere else
        blocked = true;
        break;
      }
      rest = Math.max(rest, c.maxY + 10 * s);
    }
    if (blocked) continue;
    room.powerUps.push({
      id: `pu_${room.nextPowerUpId++}`,
      powerUpId: roomPowerUp(room),
      x,
      y,
      z,
      rainTtl: ITEM_RAIN_LIFETIME,
      rainRestY: rest,
    });
    return;
  }
}

/** « Que des missiles »: the missiles come back by themselves, one every few seconds, up to a few. */
export function reloadMissiles(player: ServerPlayer, dt: number): void {
  const sim = player.sim;
  if (!sim.alive) return;
  const carrying = sim.secondaryPowerUp === 'rubber_missile' ? sim.secondaryUses : 0;
  if (carrying >= MISSILES_MAX) {
    player.missileRefill = 0;
    return;
  }
  player.missileRefill = (player.missileRefill ?? 0) + dt;
  if (player.missileRefill < MISSILES_REFILL_SECONDS) return;
  player.missileRefill = 0;
  sim.secondaryPowerUp = 'rubber_missile';
  sim.secondaryUses = carrying + 1;
}

/** Magnet aura: pulls nearby enemies off course and attracts nearby power-ups. */
export function applyMagnet(room: ServerRoom, player: ServerPlayer, allPlayers: ServerPlayer[], dt: number): void {
  if (!player.sim.alive || player.sim.magnetTimer <= 0) return;
  for (const other of allPlayers) {
    if (!other.sim.alive) continue;
    if (
      !canDamageTarget(
        room.settings.mode,
        room.settings.friendlyFire,
        player.id,
        player.team,
        other.id,
        other.team
      )
    ) {
      continue;
    }
    const dx = player.sim.x - other.sim.x;
    const dy = player.sim.y - other.sim.y;
    const dz = player.sim.z - other.sim.z;
    const dist = Math.hypot(dx, dy, dz);
    if (dist > 6 && dist < 95) {
      const pull = ((1 - dist / 95) * 44 * dt) / dist;
      other.sim.x += dx * pull;
      other.sim.y += dy * pull;
      other.sim.z += dz * pull;
    }
  }
  for (const pu of room.powerUps) {
    const dx = player.sim.x - pu.x;
    const dy = player.sim.y - pu.y;
    const dz = player.sim.z - pu.z;
    const dist = Math.hypot(dx, dy, dz);
    if (dist > 2 && dist < 80) {
      const pull = (75 * dt) / dist;
      pu.x += dx * pull;
      pu.y += dy * pull;
      pu.z += dz * pull;
    }
  }
}

/** Flying through a power-up takes it (replaces the item carried). */
export function pickUpPowerUp(room: ServerRoom, player: ServerPlayer): void {
  // Flies and drones of « Survie » leave the items to the pilots
  if (!player.sim.alive || player.enemyKind) return;
  for (let i = room.powerUps.length - 1; i >= 0; i--) {
    const pu = room.powerUps[i];
    const dist = Math.hypot(pu.x - player.sim.x, pu.y - player.sim.y, pu.z - player.sim.z);
    if (dist < 13) {
      // « Que des missiles »: a box of missiles adds to the ones carried
      const stack = room.dayRule === 'missiles' && player.sim.secondaryPowerUp === pu.powerUpId;
      player.sim.secondaryUses = stack
        ? Math.min(MISSILES_MAX + POWERUPS[pu.powerUpId].uses, player.sim.secondaryUses + POWERUPS[pu.powerUpId].uses)
        : POWERUPS[pu.powerUpId].uses;
      player.sim.secondaryPowerUp = pu.powerUpId;
      player.pickups++;
      if (pu.spotId) {
        const spot = room.powerUpSpots.find((s) => s.id === pu.spotId);
        // « Pluie d'objets »: the glowing spots refill fast
        if (spot) spot.respawnTimer = room.dayRule === 'item_rain' ? ITEM_RAIN_SPOT_RESPAWN : 14;
      }
      room.powerUps.splice(i, 1);
      break;
    }
  }
}

export function activateSecondaryPowerUp(
  room: ServerRoom,
  player: ServerPlayer,
  callbacks: LoopCallbacks
): void {
  const powerUpId = player.sim.secondaryPowerUp;
  if (!powerUpId || player.sim.secondaryUses <= 0 || player.sim.secondaryCooldown > 0) return;

  player.sim.secondaryCooldown = 0.45;
  player.sim.secondaryUses--;
  if (player.sim.secondaryUses <= 0) {
    player.sim.secondaryPowerUp = null;
  }

  const fwd = getPlaneForward(player.sim);

  if (powerUpId === 'repair_tape') {
    player.sim.hp = Math.min(player.sim.maxHp, player.sim.hp + 45);
    callbacks.emitHit(room, {
      targetId: player.id,
      attackerId: player.id,
      damage: 0,
      x: round2(player.sim.x),
      y: round2(player.sim.y),
      z: round2(player.sim.z),
      fatal: false,
    });
    return;
  }

  if (powerUpId === 'bubble_shield') {
    player.sim.shieldTimer = 7.0;
    player.sim.shieldHp = 60;
    return;
  }

  if (powerUpId === 'turbo_battery') {
    player.sim.turboTimer = 5.5;
    player.sim.boost = 100;
    return;
  }

  if (powerUpId === 'magnet') {
    player.sim.magnetTimer = 6.0;
    return;
  }

  if (powerUpId === 'rubber_missile') {
    const speed = 250;
    room.secondaryProjectiles.push({
      id: room.nextProjectileId++,
      kind: 'rubber_missile',
      ownerId: player.id,
      team: player.team,
      x: player.sim.x + fwd.x * 8,
      y: player.sim.y + fwd.y * 8,
      z: player.sim.z + fwd.z * 8,
      vx: fwd.x * speed,
      vy: fwd.y * speed,
      vz: fwd.z * speed,
      damage: 34,
      radius: 4.0,
      ttl: 3.2,
      maxTtl: 3.2,
    });
    return;
  }

  if (powerUpId === 'water_bomb') {
    const speed = 195;
    room.secondaryProjectiles.push({
      id: room.nextProjectileId++,
      kind: 'water_bomb',
      ownerId: player.id,
      team: player.team,
      x: player.sim.x + fwd.x * 8,
      y: player.sim.y + fwd.y * 8,
      z: player.sim.z + fwd.z * 8,
      vx: fwd.x * speed,
      vy: fwd.y * speed + 28,
      vz: fwd.z * speed,
      damage: 38,
      radius: 4.5,
      ttl: 1.35,
      maxTtl: 1.35,
    });
    return;
  }

  if (powerUpId === 'firecracker') {
    const speed = 520;
    room.secondaryProjectiles.push({
      id: room.nextProjectileId++,
      kind: 'firecracker',
      ownerId: player.id,
      team: player.team,
      x: player.sim.x + fwd.x * 8,
      y: player.sim.y + fwd.y * 8,
      z: player.sim.z + fwd.z * 8,
      vx: fwd.x * speed,
      vy: fwd.y * speed,
      vz: fwd.z * speed,
      damage: 42,
      radius: 3.5,
      ttl: 1.15,
      maxTtl: 1.15,
    });
    return;
  }

  if (powerUpId === 'dart') {
    // Straight, very fast, a sharp sting
    const speed = 620;
    room.secondaryProjectiles.push({
      id: room.nextProjectileId++,
      kind: 'dart',
      ownerId: player.id,
      team: player.team,
      x: player.sim.x + fwd.x * 8,
      y: player.sim.y + fwd.y * 8,
      z: player.sim.z + fwd.z * 8,
      vx: fwd.x * speed,
      vy: fwd.y * speed,
      vz: fwd.z * speed,
      damage: 24,
      radius: 2.6,
      ttl: 0.9,
      maxTtl: 0.9,
    });
    return;
  }

  if (powerUpId === 'spinning_top') {
    // Slow, but it chases the nearest opponent for a long while (shared steering in secondary.ts)
    room.secondaryProjectiles.push({
      id: room.nextProjectileId++,
      kind: 'spinning_top',
      ownerId: player.id,
      team: player.team,
      x: player.sim.x + fwd.x * 10,
      y: player.sim.y + fwd.y * 10,
      z: player.sim.z + fwd.z * 10,
      vx: fwd.x * SPINNING_TOP_SPEED,
      vy: fwd.y * SPINNING_TOP_SPEED,
      vz: fwd.z * SPINNING_TOP_SPEED,
      damage: 32,
      radius: 5,
      ttl: 10,
      maxTtl: 10,
    });
    return;
  }

  if (powerUpId === 'glitter_decoy') {
    // A glitter cloud dropped behind, drifting slowly: the missiles and tops after us chase it
    room.secondaryProjectiles.push({
      id: room.nextProjectileId++,
      kind: 'glitter_decoy',
      ownerId: player.id,
      team: player.team,
      x: player.sim.x - fwd.x * 12,
      y: player.sim.y - fwd.y * 12,
      z: player.sim.z - fwd.z * 12,
      vx: fwd.x * player.sim.speed * 0.25,
      vy: 4,
      vz: fwd.z * player.sim.speed * 0.25,
      damage: 0,
      radius: GLITTER.burstRadius,
      ttl: GLITTER.life,
      maxTtl: GLITTER.life,
    });
    return;
  }

  if (powerUpId === 'boomerang') {
    // Thrown ahead, it curves (to the side the plane leans, else to the left) and comes back
    const right = getPlaneRight(player.sim);
    const curve: 1 | -1 = right.y > 0.08 ? -1 : right.y < -0.08 ? 1 : room.nextProjectileId % 2 === 0 ? 1 : -1;
    room.secondaryProjectiles.push({
      id: room.nextProjectileId++,
      kind: 'boomerang',
      ownerId: player.id,
      team: player.team,
      x: player.sim.x + fwd.x * 9,
      y: player.sim.y + fwd.y * 9,
      z: player.sim.z + fwd.z * 9,
      vx: fwd.x * BOOMERANG.speed,
      vy: fwd.y * BOOMERANG.speed,
      vz: fwd.z * BOOMERANG.speed,
      damage: BOOMERANG.damage,
      radius: BOOMERANG.radius,
      ttl: BOOMERANG.life,
      maxTtl: BOOMERANG.life,
      curve,
      returning: false,
      hitOut: [],
      hitBack: [],
    });
    return;
  }

  if (powerUpId === 'glue_mine') {
    room.secondaryProjectiles.push({
      id: room.nextProjectileId++,
      kind: 'glue_mine',
      ownerId: player.id,
      team: player.team,
      x: player.sim.x - fwd.x * 10,
      y: player.sim.y - fwd.y * 10,
      z: player.sim.z - fwd.z * 10,
      vx: -fwd.x * 10,
      vy: 0,
      vz: -fwd.z * 10,
      damage: 14,
      radius: 15,
      ttl: 18,
      maxTtl: 18,
    });
  }
}
