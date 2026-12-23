import { joinEscalationLadder } from '../escalation';
import { GLASS_HULL_FACTOR, MISSILES_START, resolveDayRule, surprisePlane, type ActiveDayRule } from '../../shared/dayRules';
import { quatFromYaw } from '../../shared/flightPhysics';
import { upgradeStats } from '../../shared/survivalUpgrades';
import { recordEveningResult } from '../evening';
import { MAPS } from '../../shared/maps/index';
import type { MapDefinition } from '../../shared/maps/types';
import {
  OBJECTIVE_LIVES,
  raceLaps,
  RACE_RESPAWN_DELAY,
  checkObjectiveRound,
  getRaceCourse,
  isObjectiveMode,
  isSurvival,
  isTutorial,
  respawnsFreely,
  roundDuration,
} from '../../shared/objectives';
import { PLANE_ARCHETYPES } from '../../shared/planes';
import { checkRoundWinner, ensureBothTeams, isMatchOver, isTeamMode, type RoundOutcome } from '../../shared/rules';
import { CONTAGION_FLY_HP } from '../../shared/contagion';
import { afterRespawn, afterRoundSpawns, beforeRoundSpawns } from '../modes';
import { restoreHomePlanes } from '../contagion';
import type { PlaneSimState } from '../../shared/types';
import type { ServerPlayer, ServerRoom } from '../types';
import type { LoopCallbacks } from './callbacks';

/** An elimination at most this long (s) before the round ends is the one replayed */
export const FINAL_BLOW_WINDOW = 1.5;
/** Break after a round won by an elimination: the slow-motion replay (~4.8 s) plus the winner banner */
export const ROUND_END_WITH_REPLAY = 6.4;

/* Rounds: setup, (re)spawns, end of round and of match. */

/** Lives at round start: objective modes respawn without limit. */
export function roundLives(settings: ServerRoom['settings']): number {
  // (« Pétard à mèche »: a crash costs only a respawn, the firecracker puts you out)
  return respawnsFreely(settings.mode) || settings.mode === 'firecracker_tag' ? OBJECTIVE_LIVES : settings.livesPerRound;
}

export function initRoundEntities(room: ServerRoom): void {
  const map = MAPS[room.settings.mapId] ?? MAPS.desk;
  room.projectiles.length = 0;
  room.secondaryProjectiles.length = 0;
  room.powerUps.length = 0;
  room.destroyedColliderIds.clear();
  room.suddenDeath = false;
  room.suddenDeathElapsed = 0;

  room.destructibles = map.destructibles.map((d) => ({
    id: d.id,
    colliderId: d.colliderId,
    kind: d.kind,
    x: d.x,
    y: d.y,
    z: d.z,
    radius: d.radius,
    hp: d.maxHp,
    maxHp: d.maxHp,
    destroyed: false,
    dropsPowerUp: d.dropsPowerUp,
    rewardPool: d.rewardPool,
  }));

  // « Course armée »: more items laid along the track, halfway between the rings
  const spots =
    room.settings.mode === 'armed_race'
      ? [...map.powerUpSpots, ...raceTrackItemSpots(map)]
      : map.powerUpSpots;
  room.powerUpSpots = spots.map((sp, i) => ({
    id: sp.id,
    x: sp.x,
    y: sp.y,
    z: sp.z,
    // Spawn initial glowing pickups right after takeoff
    respawnTimer: 1.5 + i * 0.4,
  }));
}

export function spawnPlayerAtIndex(
  player: ServerPlayer,
  spawnIndex: number,
  mapId: ServerRoom['settings']['mapId'],
  resetLives: number | null,
  rule: ActiveDayRule | null = null
): void {
  const map = MAPS[mapId] ?? MAPS.desk;
  const sp = map.spawns[spawnIndex % map.spawns.length];
  const arch = PLANE_ARCHETYPES[player.cosmetics.planeId];
  const [qx, qy, qz, qw] = quatFromYaw(sp.yaw);

  const lives = resetLives !== null ? resetLives : player.sim.lives;
  // « Survie »: « coque renforcée » cards keep their extra hull after a crash
  // (« Contagion »: a pilot flying a fly gets a sturdier one than the flies of « Survie »)
  const contagionFly = player.cosmetics.planeId === 'fly' && !player.enemyKind;
  const baseHp = contagionFly
    ? CONTAGION_FLY_HP
    : arch.maxHp + (player.upgrades?.length ? upgradeStats(player.upgrades).maxHpBonus : 0);
  // « Coques en verre » (règle du jour): pilots only get a third of their hull (not the waves' enemies)
  const pilot = !player.enemyKind;
  const maxHp = rule === 'glass' && pilot ? Math.max(1, Math.round(baseHp * GLASS_HULL_FACTOR)) : baseHp;
  // « Que des missiles »: every pilot takes off with rubber missiles
  const missiles = rule === 'missiles' && pilot;
  const sim: PlaneSimState = {
    x: sp.x,
    y: sp.y,
    z: sp.z,
    qx,
    qy,
    qz,
    qw,
    speed: arch.cruiseSpeed,
    hp: maxHp,
    maxHp,
    boost: 100,
    heat: 0,
    overheated: false,
    barrelRollTimer: 0,
    barrelRollCooldown: 0,
    barrelRollDir: 0,
    invulnTimer: 3.0,
    outOfBoundsTimer: 0,
    alive: lives > 0,
    lives,
    respawnTimer: 0,
    fireCooldown: 0,
    secondaryCooldown: 0,
    hitFlashTimer: 0,
    collideCooldown: 0,
    secondaryPowerUp: missiles ? 'rubber_missile' : null,
    secondaryUses: missiles ? MISSILES_START : 0,
    shieldTimer: 0,
    shieldHp: 0,
    turboTimer: 0,
    glueTimer: 0,
    magnetTimer: 0,
  };
  player.sim = sim;
  player.missileRefill = 0;
  // Every life starts with the plane's power ready
  player.powerCooldown = 0;
  player.powerTimer = 0;
  // A new life: a new streak, old hits forgotten
  player.streak = 0;
  player.recentDamagers = undefined;
  player.inputQueue.length = 0;
  player.lastInput = null;
  player.idleRepeatTime = 0;
  player.dtBudget = 0.05;
}

/**
 * The only pilot left when all the others have left the room (bots off): nobody to play against any
 * more, the round and the match end there. Null otherwise, in « Survie » (a team against the waves), in
 * the guided first flight, and in a match started alone (free flight).
 */
export function lastPilotInRoom(room: ServerRoom): ServerPlayer | null {
  if (!room.hadRivals || isTutorial(room.settings.mode) || isSurvival(room.settings.mode)) return null;
  const pilots = Array.from(room.players.values()).filter((p) => !p.enemyKind);
  return pilots.length === 1 ? pilots[0] : null;
}

/** Between rounds: next round (everyone back at a spawn point) or end of the match. */
export function stepRoundEnd(room: ServerRoom, dt: number, callbacks: LoopCallbacks): void {
  room.roundEndTimer -= dt;
  if (room.roundEndTimer <= 0) {
    const sb = Array.from(room.players.values()).map((p) => ({ roundWins: p.roundWins }));
    const matchOver = isMatchOver(
      room.settings.mode,
      room.roundNumber,
      room.maxRounds,
      room.teamRoundWins,
      sb
    );
    const isTeams = isTeamMode(room.settings.mode);
    // A team emptied mid-match (player left, bots off): refill it from the other team, or end
    // the match when a single pilot remains — otherwise the next round could only end on the timer.
    const teamsPlayable =
      matchOver || !isTeams || ensureBothTeams(Array.from(room.players.values()));
    if (matchOver || !teamsPlayable || lastPilotInRoom(room)) {
      // (« Contagion »: everyone back in their own plane for the podium)
      restoreHomePlanes(room);
      room.phase = 'match_end';
      recordEveningResult(room);
    } else {
      room.roundNumber++;
      room.roundTimer = roundDuration(room.settings.mode);
      room.lastRoundWinner = null;
      room.finalBlow = null;
      room.lastElimination = null;
      room.roundHadBothTeams = isTeams;
      room.raceFirstFinishAt = null;
      // « Règles du jour »: same rule, or a new one drawn for « surprise »
      room.dayRule = resolveDayRule(room.settings.dayRule, room.settings.mode, room.dayRule ?? null);
      initRoundEntities(room);
      beforeRoundSpawns(room);
      let idx = 0;
      for (const player of room.players.values()) {
        player.objective = 0;
        player.finishTime = null;
        if (room.dayRule === 'random_plane') drawSurprisePlane(player);
        spawnPlayerAtIndex(player, idx++, room.settings.mapId, roundLives(room.settings), room.dayRule);
      }
      afterRoundSpawns(room, MAPS[room.settings.mapId] ?? MAPS.desk);
      room.phase = 'countdown';
      room.countdownTimer = 2.4;
    }
    callbacks.emitRoomState(room);
  }
}

/**
 * « Avion surprise »: a pilot gets a plane drawn at random (its own is given back at the end of the
 * match, see restoreHomePlanes). Returns whether it changed.
 */
export function drawSurprisePlane(player: ServerPlayer, draw: () => number = Math.random): boolean {
  if (player.enemyKind || player.cosmetics.planeId === 'fly') return false;
  const next = surprisePlane(player.cosmetics.planeId, draw);
  if (next === player.cosmetics.planeId) return false;
  if (!player.homePlaneId) player.homePlaneId = player.cosmetics.planeId;
  player.cosmetics = { ...player.cosmetics, planeId: next };
  return true;
}

/** A plane out of the round: count down to its respawn (race: short delay, back at its last ring). */
export function stepRespawn(
  room: ServerRoom,
  player: ServerPlayer,
  spawnIndex: number,
  map: MapDefinition,
  isRace: boolean,
  dt: number,
  callbacks?: LoopCallbacks
): void {
  if (player.sim.lives > 0 && player.sim.respawnTimer > 0) {
    // Race: a crash only costs a short delay
    if (isRace) player.sim.respawnTimer = Math.min(player.sim.respawnTimer, RACE_RESPAWN_DELAY);
    player.sim.respawnTimer -= dt;
    if (player.sim.respawnTimer <= 0) {
      // « Avion surprise » (règle du jour): another plane for this life (everyone sees it change)
      if (room.dayRule === 'random_plane' && drawSurprisePlane(player)) callbacks?.emitRoomState(room);
      // « Escalade des jouets »: a newcomer starts at the bottom of the ladder
      if (joinEscalationLadder(room, player)) callbacks?.emitRoomState(room);
      spawnPlayerAtIndex(player, spawnIndex, room.settings.mapId, null, room.dayRule ?? null);
      if (isRace && player.objective > 0) placeAtLastRing(player, map);
      afterRespawn(room, player, map, spawnIndex);
    }
  }
}

/** Race respawn: back at the last ring passed, facing the next one. */
export function placeAtLastRing(player: ServerPlayer, map: (typeof MAPS)[keyof typeof MAPS]): void {
  const course = getRaceCourse(map);
  const ring = course[(player.objective - 1) % course.length];
  player.sim.x = ring.x;
  player.sim.y = ring.y;
  player.sim.z = ring.z;
  const [qx, qy, qz, qw] = quatFromYaw(Math.atan2(-ring.nx, -ring.nz));
  player.sim.qx = qx;
  player.sim.qy = qy;
  player.sim.qz = qz;
  player.sim.qw = qw;
}

/** End of the round when someone (or a team) won it: round wins, score bonuses. */
export function settleRound(
  room: ServerRoom,
  allPlayers: ServerPlayer[],
  map: MapDefinition,
  roundElapsed: number,
  callbacks: LoopCallbacks,
  /** Result decided elsewhere (« Survie »: server/survival.ts); null = the round goes on */
  decided?: RoundOutcome | null
): void {
  // The guided first flight never ends on its own (the pilot leaves when done)
  if (isTutorial(room.settings.mode)) return;
  if (allPlayers.length > 1) room.hadRivals = true;
  const alone = lastPilotInRoom(room);
  if (decided === null && !alone) return;
  const objectiveMode = isObjectiveMode(room.settings.mode);
  const inTeams = isTeamMode(room.settings.mode) || room.settings.mode === 'contagion';
  const outcome = alone
    ? {
        finished: true,
        winnerId: inTeams ? null : alone.id,
        winnerTeam: inTeams ? alone.team : ('none' as const),
        winnerName: alone.nickname,
      }
    : decided
    ? decided
    : objectiveMode
    ? {
        winnerTeam: 'none' as const,
        ...checkObjectiveRound(
          room.settings.mode,
          allPlayers.map((p) => ({
            id: p.id,
            nickname: p.nickname,
            isBot: p.isBot,
            connected: p.connected,
            objective: p.objective,
            finishTime: p.finishTime,
          })),
          room.roundTimer,
          roundElapsed,
          getRaceCourse(map).length * raceLaps(room.settings.mode),
          room.raceFirstFinishAt
        ),
      }
    : checkRoundWinner(
    room.settings.mode,
    allPlayers.map((p) => ({
      id: p.id,
      nickname: p.nickname,
      team: p.team,
      alive: p.sim.alive,
      lives: p.sim.lives,
    })),
    room.roundTimer,
    room.suddenDeathElapsed,
    room.roundHadBothTeams ? { hadBothTeams: true } : undefined
  );

  if (outcome.finished) {
    room.phase = 'round_end';
    // « Coup de grâce »: a round won by shooting the last opponent down is replayed in slow motion,
    // the break before the next round waits for it
    // (« Survie »: the boss shot down)
    const last = room.lastElimination;
    const elimination =
      room.settings.mode === 'last_plane_ffa' ||
      room.settings.mode === 'last_plane_teams' ||
      (room.settings.mode === 'survival' && !!last && last.victimId === room.survival?.bossId && outcome.winnerTeam === 'blue') ||
      // (« Contagion »: the last pilot stung down)
      (room.settings.mode === 'contagion' && outcome.winnerTeam === 'red');
    room.finalBlow =
      !alone && elimination && last && room.elapsedTime - last.at < FINAL_BLOW_WINDOW
        ? { victimId: last.victimId, killerId: last.killerId }
        : null;
    room.roundEndTimer = room.finalBlow ? ROUND_END_WITH_REPLAY : 3.6;
    room.lastRoundWinner = {
      winnerId: outcome.winnerId,
      winnerTeam: outcome.winnerTeam,
      winnerName: outcome.winnerName,
    };

    if (alone) {
      if (isTeamMode(room.settings.mode) && alone.team !== 'none') room.teamRoundWins[alone.team]++;
      alone.roundWins++;
      alone.score += 250;
    } else if (room.settings.mode === 'contagion') {
      // Pilots still flying when the timer ends, or the patients zéro when nobody is left
      for (const p of allPlayers) {
        if (p.enemyKind) continue;
        const won = outcome.winnerTeam === 'blue' ? p.team === 'blue' : outcome.winnerTeam === 'red' && !!p.patientZero;
        if (won) {
          p.roundWins++;
          p.score += 200;
        }
      }
    } else if (isTeamMode(room.settings.mode) || room.settings.mode === 'survival') {
      if (outcome.winnerTeam === 'red') room.teamRoundWins.red++;
      else if (outcome.winnerTeam === 'blue') room.teamRoundWins.blue++;
      for (const p of allPlayers) {
        if (p.team === outcome.winnerTeam) {
          p.roundWins++;
          p.score += 200;
        }
      }
    } else if (outcome.winnerId) {
      const winner = room.players.get(outcome.winnerId);
      if (winner) {
        winner.roundWins++;
        winner.score += 250;
      }
    }

    callbacks.emitRoomState(room);
  }
}

/** « Course armée »: an item spot halfway between each ring and the next one (every other gap). */
export function raceTrackItemSpots(map: MapDefinition): Array<{ id: string; x: number; y: number; z: number }> {
  const course = getRaceCourse(map);
  const out: Array<{ id: string; x: number; y: number; z: number }> = [];
  for (let i = 0; i < course.length; i += 2) {
    const a = course[i];
    const b = course[(i + 1) % course.length];
    out.push({ id: `track_${i}`, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 });
  }
  return out;
}
