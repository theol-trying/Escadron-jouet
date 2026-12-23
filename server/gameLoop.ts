import { mapForDayRule } from '../shared/dayRules';
import { MAPS } from '../shared/maps/index';
import { canShoot, hasNoSuddenDeath, isRaceMode, isSurvival, roundDuration } from '../shared/objectives';
import { PLANE_ARCHETYPES } from '../shared/planes';
import type { LoopCallbacks } from './loop/callbacks';
import { handlePlaneCrashDamage } from './loop/damage';
import { firePrimary, stepPlayerFlight } from './loop/flight';
import { activatePlanePower, stepPlanePower } from './loop/planePower';
import { powersAllowed } from '../shared/planePowers';
import { scoreObjectives } from './loop/objectivesTick';
import {
  activateSecondaryPowerUp,
  applyMagnet,
  pickUpPowerUp,
  reloadMissiles,
  respawnSpotPowerUps,
  stepItemRain,
} from './loop/powerUps';
import { recordRewindFrame, stepProjectiles } from './loop/projectiles';
import { settleRound, stepRespawn, stepRoundEnd } from './loop/round';
import { stepSecondaryProjectiles } from './loop/secondary';
import { applySuddenDeath } from './loop/suddenDeath';
import { stepSurvival, survivalOutcome } from './survival';
import { modeRoundOutcome, stepModes } from './modes';
import type { ServerRoom } from './types';

export type { LoopCallbacks } from './loop/callbacks';
export { drawSurprisePlane, initRoundEntities, roundLives, spawnPlayerAtIndex } from './loop/round';
export { buildCompactSnapshot } from './loop/snapshot';

/**
 * One 30 Hz tick of a room — the server is the authority. The steps live in server/loop/:
 * countdown / between rounds (round.ts) → timer and sudden death → power-up spots (powerUps.ts) →
 * each plane: respawn, flight (flight.ts), magnet, pickup, out of bounds, special item, gun →
 * vacuum (suddenDeath.ts) → lag-compensation frame and pellets (projectiles.ts) → special items
 * (secondary.ts) → objectives (objectivesTick.ts) → end of round (round.ts).
 * The order matters (who shoots first, who picks up first): keep it when changing a step.
 */
export function stepRoomTick(
  room: ServerRoom,
  dt: number,
  callbacks: LoopCallbacks
): void {
  // (« Chat en folie »: the room flagged so that its events are the cat, again and again)
  const map = mapForDayRule(MAPS[room.settings.mapId] ?? MAPS.desk, room.dayRule);
  const now = Date.now();
  room.tick++;
  room.elapsedTime += dt;

  if (room.phase === 'countdown') {
    room.countdownTimer -= dt;
    if (room.countdownTimer <= 0) {
      room.phase = 'playing';
      room.countdownTimer = 0;
      // Everyone starts with a clean slate: no stale inputs, a normal time credit
      for (const p of room.players.values()) {
        p.inputQueue.length = 0;
        p.dtBudget = 0;
        p.idleTicks = 0;
        p.extrapolated = 0;
      }
      callbacks.emitRoomState(room);
    }
    return;
  }

  if (room.phase === 'round_end') {
    stepRoundEnd(room, dt, callbacks);
    return;
  }

  if (room.phase !== 'playing') {
    return;
  }

  // Round timer & Sudden Death ("L'aspirateur arrive !")
  const objectiveMode = hasNoSuddenDeath(room.settings.mode);
  const isRace = isRaceMode(room.settings.mode);
  // (« Course armée »: items along the track like everywhere else)
  const itemsOn = (!isRace || room.settings.mode === 'armed_race') && room.settings.mode !== 'firecracker_tag';
  if (room.roundTimer > 0 || objectiveMode) {
    // Objective modes have no vacuum sudden death: the round simply ends on the timer
    room.roundTimer = Math.max(0, room.roundTimer - dt);
  } else {
    if (!room.suddenDeath) {
      room.suddenDeath = true;
      room.suddenDeathElapsed = 0;
      callbacks.emitRoomState(room);
    }
    room.suddenDeathElapsed += dt;
  }

  const allPlayers = Array.from(room.players.values());

  // 0. Contested glowing power-up spawn zones (none in the race)
  if (itemsOn) respawnSpotPowerUps(room, dt);
  // « Pluie d'objets »: more items falling from the ceiling
  if (room.dayRule === 'item_rain' && itemsOn) stepItemRain(room, map, dt);

  // 1. Step each player / bot
  let spawnCounter = 0;
  for (const player of allPlayers) {
    spawnCounter++;
    const arch = PLANE_ARCHETYPES[player.cosmetics.planeId];

    if (!player.sim.alive) {
      stepRespawn(room, player, spawnCounter + room.tick, map, isRace, dt, callbacks);
      continue;
    }

    player.flewInMatch = true;
    const latestInput = stepPlayerFlight(room, player, allPlayers, map, arch, dt, callbacks);
    stepPlanePower(player, dt);
    // « Tout le monde a l'aimant » (règle du jour): every pilot's aura stays on
    if (room.dayRule === 'magnets' && !player.enemyKind && player.sim.alive) player.sim.magnetTimer = Math.max(player.sim.magnetTimer, 0.5);
    applyMagnet(room, player, allPlayers, dt);
    // A fly (« Contagion ») carries nothing and has no gun: it stings
    const unarmed = arch.damage <= 0;
    if (!unarmed) pickUpPowerUp(room, player);
    // « Que des missiles »: no gun for the pilots, the fire key launches the missiles that reload alone
    const missilesOnly = room.dayRule === 'missiles' && !player.enemyKind;
    if (missilesOnly) reloadMissiles(player, dt);

    // Out-of-bounds elimination after 4 seconds
    if (player.sim.alive && player.sim.outOfBoundsTimer >= 4.0 && player.enemyKind !== 'boss') {
      handlePlaneCrashDamage(room, player, 9999, 'oob', callbacks);
    }

    // Activate secondary power-up
    const wantsItem = latestInput?.useSecondary || (missilesOnly && latestInput?.fire);
    if (player.sim.alive && wantsItem && canShoot(room.settings.mode) && !unarmed) {
      activateSecondaryPowerUp(room, player, callbacks);
    }

    // The plane's own power (shared/planePowers.ts)
    if (player.sim.alive && latestInput?.usePower && powersAllowed(room.settings.mode)) {
      activatePlanePower(room, player, callbacks);
    }

    // Firing primary pellet/dart gun
    if (player.sim.alive && latestInput?.fire && canShoot(room.settings.mode) && !missilesOnly && !unarmed) {
      firePrimary(room, player, arch);
    }
  }

  // « Survie »: waves of flies and drones, fly stings
  if (isSurvival(room.settings.mode)) stepSurvival(room, map, dt, callbacks);
  // « Contagion » (stings, flies), « Vole la chaussette » (socks)
  stepModes(room, allPlayers, map, dt, callbacks);

  // Sudden Death giant cartoon vacuum suction & shrinking safe zone
  applySuddenDeath(room, allPlayers, map, dt, callbacks);

  // 2. Record rewind history frame (keep <= 250ms)
  recordRewindFrame(room, allPlayers, now);

  // 3. Primary pellets (lag-compensated hits, destructibles), then special items
  stepProjectiles(room, allPlayers, map, dt, callbacks);
  stepSecondaryProjectiles(room, allPlayers, map, dt, callbacks);

  // 4. Objectives (rings, zone), then the end of the round
  const roundElapsed = roundDuration(room.settings.mode) - room.roundTimer;
  scoreObjectives(room, allPlayers, map, dt, roundElapsed, callbacks);
  settleRound(room, allPlayers, map, roundElapsed, callbacks, isSurvival(room.settings.mode) ? survivalOutcome(room) : modeRoundOutcome(room));
}
