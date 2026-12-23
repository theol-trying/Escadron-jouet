import test from 'node:test';
import assert from 'node:assert/strict';
import { getPlaneForward, quatFromYaw, stepPlanePhysics } from '../shared/flightPhysics';
import { computeVacuumState } from '../shared/powerups';
import { PLANE_SPEED_SCALE } from '../shared/constants';
import { getCatPaw, getCatPose } from '../shared/roomEvents';
import { MAPS } from '../shared/maps/index';
import { PLANE_ARCHETYPES } from '../shared/planes';
import type { BotDifficulty } from '../shared/types';
import { BOT_SKILL, botObstacles, computeBotInput } from './bots';
import { DEFAULT_ROOM_SETTINGS, type ServerPlayer } from './types';

function makePlane(id: string, isBot: boolean, x: number, y: number, z: number, yaw: number): ServerPlayer {
  const [qx, qy, qz, qw] = quatFromYaw(yaw);
  const arch = PLANE_ARCHETYPES.plastic_jet;
  return {
    id,
    sessionToken: id,
    socketId: isBot ? null : id,
    nickname: id,
    isHost: false,
    isBot,
    botPersonality: 'hunter',
    ready: true,
    connected: true,
    disconnectedAt: null,
    team: 'none',
    cosmetics: { planeId: 'plastic_jet', paintId: 'red', stickerId: 'star' },
    ping: 24,
    sim: {
      x, y, z, qx, qy, qz, qw,
      speed: arch.cruiseSpeed,
      hp: arch.maxHp,
      maxHp: arch.maxHp,
      boost: 100,
      heat: 0,
      overheated: false,
      barrelRollTimer: 0,
      barrelRollCooldown: 0,
      barrelRollDir: 0,
      invulnTimer: 0,
      outOfBoundsTimer: 0,
      alive: true,
      lives: 3,
      respawnTimer: 0,
      fireCooldown: 0,
      secondaryCooldown: 0,
      hitFlashTimer: 0,
      collideCooldown: 0,
      secondaryPowerUp: null,
      secondaryUses: 0,
      shieldTimer: 0,
      shieldHp: 0,
      turboTimer: 0,
      glueTimer: 0,
      magnetTimer: 0,
    },
    inputQueue: [],
    lastInput: null,
    idleRepeatTime: 0,
    dtBudget: 0,
    idleTicks: 0,
    extrapolated: 0,
    lastProcessedSeq: 0,
    kills: 0,
    crashes: 0,
    pickups: 0,
    propsBroken: 0,
    objective: 0,
    finishTime: null,
    deaths: 0,
    roundWins: 0,
    score: 0,
    lastHitBy: null,
    lastHitAt: 0,
  };
}

/** Bot on a clear desk spawn lane, enemy straight ahead at `dist`; returns whether it shoots. */
function firesAt(difficulty: BotDifficulty, dist: number, elapsed = 10, roundElapsed = elapsed): boolean {
  const spawn = MAPS.desk.spawns[0];
  const bot = makePlane('bot_a', true, spawn.x, spawn.y, spawn.z, spawn.yaw);
  const fwd = getPlaneForward(bot.sim);
  const enemy = makePlane('human', false, spawn.x + fwd.x * dist, spawn.y, spawn.z + fwd.z * dist, spawn.yaw);
  const settings = { ...DEFAULT_ROOM_SETTINGS, botDifficulty: difficulty };
  return computeBotInput(bot, [bot, enemy], settings, MAPS.desk, 1 / 30, elapsed, [], roundElapsed).fire;
}

test('bot difficulty: expert shoots from farther away, easy needs to be closer and fires in bursts', () => {
  assert.equal(firesAt('normal', 150), true, 'normal fires at 150');
  assert.equal(firesAt('normal', 240), false, 'normal holds fire at 240');
  assert.equal(firesAt('expert', 240), true, 'expert fires at 240');
  assert.equal(firesAt('easy', 200), false, 'easy holds fire at 200');

  // Easy bots fire in bursts: over a few seconds the trigger is held only part of the time
  let shots = 0;
  const samples = 60;
  for (let i = 0; i < samples; i++) {
    if (firesAt('easy', 120, 10 + i * 0.05)) shots++;
  }
  assert.ok(shots > 0 && shots < samples, `easy bursts (${shots}/${samples})`);

  // Opening grace: easy bots wait longer before shooting
  assert.equal(firesAt('easy', 120, BOT_SKILL.normal.grace + 0.5), false);
  assert.equal(firesAt('normal', 120, BOT_SKILL.normal.grace + 0.5), true);
  // …at every round: the room's own clock never goes back to 0
  assert.equal(firesAt('normal', 120, 100, 1), false);
});

test('sudden death: a bot caught outside the shrinking circle flies back in instead of circling out there', () => {
  const map = MAPS.desk;
  const A = map.arenaScale ?? 1;
  // Late in sudden death: small safe circle; the bot is far out, heading further out (+X)
  const bot = makePlane('bot_v', true, 150 * A, 130 * A, 0, -Math.PI / 2);
  const settings = { ...DEFAULT_ROOM_SETTINGS };
  const arch = PLANE_ARCHETYPES.plastic_jet;
  let worst = 0;
  for (let i = 0; i < 180; i++) {
    const t = 40 + i / 30;
    const vac = computeVacuumState(t, map);
    const inp = computeBotInput(bot, [bot], settings, map, 1 / 30, 60 + i / 30, [], 0, vac);
    stepPlanePhysics(bot.sim, inp, arch, map, 60 + i / 30, new Set());
    // The vacuum's pull toward the middle, as in server/loop/suddenDeath.ts
    const r = Math.hypot(bot.sim.x, bot.sim.z);
    if (r > vac.safeRadius) {
      const pull = 55 * PLANE_SPEED_SCALE * (1 / 30);
      bot.sim.x -= (bot.sim.x / r) * pull;
      bot.sim.z -= (bot.sim.z / r) * pull;
    }
    if (i > 120) worst = Math.max(worst, r - vac.safeRadius);
  }
  assert.ok(worst < 24 * A, `back inside the safe circle (worst ${worst.toFixed(1)} beyond it)`);
});

test('bots look out for the giant cat and its paw like any obstacle', () => {
  const map = MAPS.kitchen;
  let catT = -1;
  let pawT = -1;
  for (let t = 70; t < 2000 && (catT < 0 || pawT < 0); t += 0.05) {
    if (catT < 0 && (getCatPose(map, t)?.presence ?? 0) > 0.9) catT = t;
    if (pawT < 0 && getCatPaw(map, t)?.striking) pawT = t;
  }
  assert.ok(catT > 0 && pawT > 0);
  assert.ok(botObstacles(map, catT).some((c) => c.id === 'event_cat'));
  assert.ok(botObstacles(map, pawT).some((c) => c.id === 'event_cat_paw'));
  assert.ok(!botObstacles(map, 10).some((c) => c.id.startsWith('event_cat')), 'no cat, nothing to dodge');
});
