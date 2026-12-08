import test from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'socket.io';
import { canDamageTarget } from '../shared/rules';
import type { ClientToServerEvents, PlayerCosmetics, RoomState, ServerToClientEvents } from '../shared/types';
import { stepRoomTick, type LoopCallbacks } from './gameLoop';
import { RoomManager } from './roomManager';
import {
  BOSS_ENRAGED_AT,
  BOSS_HP_BASE,
  BOSS_HP_PER_PILOT,
  BOSS_TIME_LIMIT,
  BOSS_VOLLEY_SHOTS,
  SURVIVAL_READY_PAUSE,
  SURVIVAL_WAVES,
  WAVE_TIME_LIMIT,
  isDefender,
  isEnemy,
  pickUpgrade,
  stepSurvival,
  waveComposition,
} from './survival';
import type { ServerRoom } from './types';
import { MAPS } from '../shared/maps/index';
import { PLANE_ARCHETYPES } from '../shared/planes';
import { ARMOR_BONUS } from '../shared/survivalUpgrades';
import { applyCombatDamage, handlePlaneCrashDamage } from './loop/damage';
import { firePrimary } from './loop/flight';
import { spawnPlayerAtIndex } from './loop/round';

interface Internals {
  createRoom(isPrivate: boolean): ServerRoom;
  syncBots(room: ServerRoom): void;
  startMatch(room: ServerRoom): void;
  applySettings(room: ServerRoom, partial: Partial<ServerRoom['settings']>): void;
  serializeRoomState(room: ServerRoom): RoomState;
  sanitizeCosmetics(raw?: Partial<PlayerCosmetics>): PlayerCosmetics;
}

const noop: LoopCallbacks = { emitRoomState() {}, emitSnapshot() {}, emitHit() {}, emitKillFeed() {} };

function manager() {
  const io = { to: () => ({ emit() {} }), emit() {}, sockets: { sockets: new Map() } };
  const rm = new RoomManager(io as unknown as Server<ClientToServerEvents, ServerToClientEvents>);
  rm.dispose();
  return rm as unknown as Internals;
}

test('survival: waves grow with the wave number and the number of pilots, never beyond 14 enemies', () => {
  let prev = 0;
  for (let w = 1; w <= SURVIVAL_WAVES; w++) {
    const { flies, drones } = waveComposition(w, 2);
    assert.ok(flies + drones >= prev, `wave ${w} not smaller than the previous one`);
    prev = flies + drones;
    assert.ok(flies + drones <= 14);
  }
  assert.equal(waveComposition(1, 1).drones, 0, 'no drone in the first wave');
  const solo = waveComposition(6, 1);
  const crowd = waveComposition(6, 6);
  assert.ok(crowd.flies + crowd.drones > solo.flies + solo.drones, 'more pilots, more enemies');
});

test('survival: pilots never hurt each other, enemies neither; pilots and enemies do', () => {
  assert.equal(canDamageTarget('survival', true, 'a', 'blue', 'b', 'blue'), false, 'even with friendly fire on');
  assert.equal(canDamageTarget('survival', false, 'f1', 'red', 'f2', 'red'), false);
  assert.equal(canDamageTarget('survival', false, 'a', 'blue', 'f1', 'red'), true);
  assert.equal(canDamageTarget('survival', false, 'f1', 'red', 'a', 'blue'), true);
});

test('survival: everyone in team blue, waves come, the match ends one way or the other', () => {
  const rm = manager();
  const room = rm.createRoom(true);
  rm.applySettings(room, { mode: 'survival', maxPlayers: 4 });
  rm.syncBots(room);
  rm.startMatch(room);
  assert.equal(room.maxRounds, 1, 'a single long round');
  assert.ok(Array.from(room.players.values()).every((p) => p.team === 'blue'), 'pilots together');

  const dt = 1 / 30;
  let t = 0;
  let sawWave = 0;
  let sawEnemiesInState = false;
  while (room.phase !== 'match_end' && t < SURVIVAL_WAVES * (WAVE_TIME_LIMIT + 12) + BOSS_TIME_LIMIT + 30) {
    stepRoomTick(room, dt, noop);
    t += dt;
    sawWave = Math.max(sawWave, room.survival?.wave ?? 0);
    if (!sawEnemiesInState && Array.from(room.players.values()).some(isEnemy)) {
      const state = rm.serializeRoomState(room);
      sawEnemiesInState = true;
      assert.ok(state.players.some((p) => p.isEnemy && p.cosmetics.planeId === 'fly'), 'clients get the flies to draw them');
      assert.ok(state.scoreboard.every((e) => !e.playerId.startsWith('enemy_')), 'but not in the scoreboard');
      assert.equal(state.survival?.totalWaves, SURVIVAL_WAVES);
    }
  }
  assert.ok(sawWave >= 1, 'at least one wave came');
  assert.equal(room.phase, 'match_end', `ended (after ${t.toFixed(0)} s)`);
  assert.ok(room.lastRoundWinner && ['red', 'blue'].includes(room.lastRoundWinner.winnerTeam));

  // A new match starts clean: no leftover fly
  room.phase = 'lobby';
  rm.startMatch(room);
  assert.equal(Array.from(room.players.values()).filter(isEnemy).length, 0);
});

test('survival: a player cannot pick a fly or a drone in the hangar', () => {
  const rm = manager();
  assert.equal(rm.sanitizeCosmetics({ planeId: 'fly' }).planeId, 'plastic_jet');
  assert.equal(rm.sanitizeCosmetics({ planeId: 'drone' }).planeId, 'plastic_jet');
  assert.equal(rm.sanitizeCosmetics({ planeId: 'toy_helicopter' }).planeId, 'toy_helicopter');
});

/** A survival room with four bot pilots, its first wave on. */
function survivalRoom() {
  const rm = manager();
  const room = rm.createRoom(true);
  rm.applySettings(room, { mode: 'survival', maxPlayers: 4 });
  rm.syncBots(room);
  rm.startMatch(room);
  room.phase = 'playing';
  return { rm, room };
}

test('survival cards: a cleared wave offers three cards to every pilot, the break ends once all chose', () => {
  const { rm, room } = survivalRoom();
  const map = MAPS[room.settings.mapId];
  const s = room.survival!;
  s.nextWaveAt = room.elapsedTime;
  stepSurvival(room, map, 1 / 30, noop);
  assert.equal(s.wave, 1);
  // A human pilot among the bots (only bots choose on their own)
  const human = Array.from(room.players.values()).find(isDefender)!;
  human.isBot = false;
  for (const e of Array.from(room.players.values()).filter(isEnemy)) e.sim.alive = false;
  stepSurvival(room, map, 1 / 30, noop);
  assert.ok(s.nextWaveAt !== null, 'a break');
  for (const p of Array.from(room.players.values()).filter(isDefender)) {
    if (p === human) {
      assert.equal(p.upgradeOffer?.length, 3, 'three cards offered');
    } else {
      assert.equal(p.upgradeOffer ?? null, null, 'bots chose at once');
      assert.equal(p.upgrades?.length, 1);
    }
  }
  assert.ok(s.nextWaveAt! - room.elapsedTime > SURVIVAL_READY_PAUSE, 'the break waits for the human');
  const state = rm.serializeRoomState(room);
  assert.equal(state.players.find((p) => p.id === human.id)?.upgradeOffer?.length, 3, 'the client sees its cards');

  // Bad picks are refused, a good one is applied and cuts the break short
  assert.equal(pickUpgrade(room, human, 3), false);
  assert.equal(pickUpgrade(room, human, -1), false);
  assert.equal(pickUpgrade(room, human, 1.5), false);
  human.upgradeOffer = ['armor', 'rapid_fire', 'spare_life'];
  const hull = human.sim.maxHp;
  assert.equal(pickUpgrade(room, human, 0), true);
  assert.equal(human.sim.maxHp, hull + ARMOR_BONUS);
  assert.equal(human.upgradeOffer, null);
  assert.equal(pickUpgrade(room, human, 0), false, 'only once');
  assert.ok(s.nextWaveAt! - room.elapsedTime <= SURVIVAL_READY_PAUSE + 1e-9);
  // The extra hull stays after a crash
  spawnPlayerAtIndex(human, 0, room.settings.mapId, null);
  assert.equal(human.sim.maxHp, hull + ARMOR_BONUS);
  assert.equal(human.sim.hp, hull + ARMOR_BONUS);

  // « Vie de rechange » brings back a pilot out of lives
  human.sim.alive = false;
  human.sim.lives = 0;
  human.sim.respawnTimer = 0;
  human.upgradeOffer = ['spare_life', 'armor', 'rapid_fire'];
  pickUpgrade(room, human, 0);
  assert.equal(human.sim.lives, 1);
  assert.ok(human.sim.respawnTimer > 0, 'on its way back');

  // Gun cards: faster, harder-hitting shots
  human.sim.alive = true;
  human.sim.fireCooldown = 0;
  human.sim.overheated = false;
  human.upgrades = ['big_pellets', 'rapid_fire'];
  const arch = PLANE_ARCHETYPES[human.cosmetics.planeId];
  const before = room.projectiles.length;
  firePrimary(room, human, arch);
  const shot = room.projectiles[before];
  assert.ok(Math.abs(shot.damage - arch.damage * 1.25) < 1e-9);
  assert.ok(Math.abs(human.sim.fireCooldown - 1 / (arch.fireRate * 1.25)) < 1e-9);
});

test('survival boss: the last wave brings the giant bumblebee, its reinforcements and volleys', () => {
  const { rm, room } = survivalRoom();
  const map = MAPS[room.settings.mapId];
  const s = room.survival!;
  s.wave = SURVIVAL_WAVES - 1;
  s.nextWaveAt = room.elapsedTime;
  const bubbled = Array.from(room.players.values()).find(isDefender)!;
  bubbled.upgrades = ['wave_bubble'];
  bubbled.sim.shieldTimer = 0;
  stepSurvival(room, map, 1 / 30, noop);
  assert.equal(s.wave, SURVIVAL_WAVES);
  assert.ok(bubbled.sim.shieldTimer > 0 && bubbled.sim.shieldHp > 0, '« bulle de départ » at the start of the wave');
  const pilots = Array.from(room.players.values()).filter(isDefender).length;
  const boss = room.players.get(s.bossId!)!;
  assert.equal(boss.enemyKind, 'boss');
  assert.equal(boss.cosmetics.planeId, 'bumblebee');
  assert.equal(boss.sim.maxHp, BOSS_HP_BASE + BOSS_HP_PER_PILOT * pilots);
  const state = rm.serializeRoomState(room);
  assert.equal(state.survival?.bossId, boss.id);
  assert.equal(state.players.find((p) => p.id === boss.id)?.maxHp, boss.sim.maxHp, 'clients know its hull');

  // Walls and hazards only scratch it
  const hp = boss.sim.hp;
  handlePlaneCrashDamage(room, boss, 9999, 'crash', noop);
  assert.ok(boss.sim.alive && hp - boss.sim.hp <= 4);

  // Reinforcements: flies called after a while
  const flies = () => Array.from(room.players.values()).filter((p) => p.enemyKind === 'fly' && p.sim.alive).length;
  for (const f of Array.from(room.players.values()).filter((p) => p.enemyKind === 'fly')) f.sim.alive = false;
  room.elapsedTime += 20;
  stepSurvival(room, map, 1 / 30, noop);
  assert.ok(flies() > 0, 'flies called');

  // Hurt: a ring of stings all around
  boss.sim.hp = boss.sim.maxHp * BOSS_ENRAGED_AT - 1;
  const before = room.projectiles.length;
  room.elapsedTime += 6;
  stepSurvival(room, map, 1 / 30, noop);
  assert.equal(room.projectiles.length - before, BOSS_VOLLEY_SHOTS);
  assert.ok(room.projectiles.slice(before).every((p) => p.ownerId === boss.id && p.team === boss.team));

  // Shot down: its flies fly away, the boss stays (shot down) for the replay, the pilots win
  const shooter = Array.from(room.players.values()).find(isDefender)!;
  boss.sim.invulnTimer = 0;
  boss.sim.shieldHp = 0;
  applyCombatDamage(room, boss, shooter, 99999, boss.sim.x, boss.sim.y, boss.sim.z, 'gun', undefined, noop);
  assert.equal(boss.sim.alive, false);
  stepRoomTick(room, 1 / 30, noop);
  assert.ok(room.players.has(boss.id), 'kept for the « coup de grâce »');
  assert.equal(flies(), 0);
  assert.equal(room.phase, 'round_end');
  assert.equal(room.lastRoundWinner?.winnerTeam, 'blue');
  assert.deepEqual(room.finalBlow, { victimId: boss.id, killerId: shooter.id });
});
