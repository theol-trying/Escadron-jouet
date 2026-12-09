import test from 'node:test';
import assert from 'node:assert/strict';
import { quatFromYaw, stepPlanePhysics } from '../shared/flightPhysics';
import { PLANE_ARCHETYPES, PLANE_ORDER } from '../shared/planes';
import { planePower, powerCooldownRatio, powersAllowed } from '../shared/planePowers';
import type { KillFeedEntry, PlaneId, PlayerInputState } from '../shared/types';
import { MAPS } from '../shared/maps/index';
import { KING_CONTESTED_RATE, getKingZone, getRaceCourse } from '../shared/objectives';
import { ITEM_RAIN_MAX, MISSILES_REFILL_SECONDS, MISSILES_START } from '../shared/dayRules';
import { initRoundEntities, spawnPlayerAtIndex, stepRoomTick, type LoopCallbacks } from './gameLoop';
import { stepItemRain } from './loop/powerUps';
import { BOOMERANG, SPINNING_TOP_SPEED } from '../shared/powerups';
import { CONTAGION_FLY_HP, CONTAGION_STING, contagionOutcome, patientZeroCount } from '../shared/contagion';
import { prepareContagionRound, restoreHomePlanes } from './contagion';
import { resetSocks } from './sockSteal';
import { sockOutcome } from '../shared/sockSteal';
import { getSockBases, roundDuration } from '../shared/objectives';
import { canDamageTarget } from '../shared/rules';
import { MAP_ORDER } from '../shared/maps/index';
import { segmentHitsCollider } from './loop/geometry';
import { applyCombatDamage, handlePlaneCrashDamage } from './loop/damage';
import { ASSIST_POINTS, RESCUE_POINTS, SHUTDOWN_POINTS, multiKillBonus, streakBonus, type MatchBonus } from '../shared/bounties';
import { ROUND_END_WITH_REPLAY } from './loop/round';
import { getMoverColliders } from '../shared/maps/movers';
import { DEFAULT_ROOM_SETTINGS, type ServerPlayer, type ServerRoom, type ServerSecondaryProjectile } from './types';
import { eveningBoard } from './evening';

function makePlayer(id: string, overrides: Partial<ServerPlayer> = {}): ServerPlayer {
  const [qx, qy, qz, qw] = quatFromYaw(0);
  const arch = PLANE_ARCHETYPES.plastic_jet;
  return {
    id,
    sessionToken: id,
    socketId: id,
    nickname: id,
    isHost: false,
    isBot: false,
    ready: true,
    connected: true,
    disconnectedAt: null,
    team: 'none',
    cosmetics: { planeId: 'plastic_jet', paintId: 'red', stickerId: 'star' },
    ping: 24,
    sim: {
      x: 0,
      y: 200,
      z: 60,
      qx,
      qy,
      qz,
      qw,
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
    ...overrides,
  };
}

function makeRoom(players: ServerPlayer[]): ServerRoom {
  const room: ServerRoom = {
    code: 'ABCDE',
    phase: 'playing',
    settings: { ...DEFAULT_ROOM_SETTINGS, botsEnabled: false },
    players: new Map(players.map((p) => [p.id, p])),
    projectiles: [],
    secondaryProjectiles: [],
    powerUps: [],
    powerUpSpots: [],
    destructibles: [],
    destroyedColliderIds: new Set(),
    nextProjectileId: 1,
    nextPowerUpId: 1,
    tick: 0,
    elapsedTime: 5,
    roundNumber: 1,
    maxRounds: 3,
    roundTimer: 180,
    countdownTimer: 0,
    roundEndTimer: 0,
    suddenDeath: false,
    suddenDeathElapsed: 0,
    roundHadBothTeams: false,
    raceFirstFinishAt: null,
    teamRoundWins: { red: 0, blue: 0 },
    lastRoundWinner: null,
    rewindHistory: [],
    createdAt: Date.now(),
    night: false,
  };
  initRoundEntities(room);
  return room;
}

function makeCallbacks(killFeed: KillFeedEntry[] = []): LoopCallbacks {
  return {
    emitRoomState: () => {},
    emitSnapshot: () => {},
    emitHit: () => {},
    emitKillFeed: (_room, entry) => {
      killFeed.push(entry);
    },
  };
}

function makeInput(seq: number, dt: number, overrides: Partial<PlayerInputState> = {}): PlayerInputState {
  return {
    seq,
    dt,
    aimX: 0,
    aimY: 0,
    throttle: 0,
    roll: 0,
    boost: false,
    fire: false,
    useSecondary: false,
    barrelRollDir: 0,
    ...overrides,
  };
}

test('stepRoomTick prevents dt-cheat speed acceleration when client floods large dt inputs', () => {
  const legit = makePlayer('legit');
  const cheater = makePlayer('cheater');
  const room = makeRoom([legit, cheater]);
  const cb = makeCallbacks();

  const dt = 1 / 30;
  for (let tick = 1; tick <= 30; tick++) {
    legit.inputQueue.push(makeInput(tick, dt, { throttle: 1 }));
    // Cheater spams 4 inputs per tick each claiming dt=0.05 (6x real time!)
    for (let k = 0; k < 4; k++) {
      cheater.inputQueue.push(makeInput(tick * 4 + k, 0.05, { throttle: 1 }));
    }
    stepRoomTick(room, dt, cb);
  }

  const legitDist = 60 - legit.sim.z;
  const cheaterDist = 60 - cheater.sim.z;
  assert.ok(legitDist > 50, 'legit plane should travel ~70-85cm in 1s');
  assert.ok(
    Math.abs(cheaterDist - legitDist) < 8,
    `cheater distance (${cheaterDist.toFixed(1)}) must match legit distance (${legitDist.toFixed(1)})`
  );
});

test('stepRoomTick smooths single dropped packet without snapping steering to zero', () => {
  const p = makePlayer('smooth');
  const room = makeRoom([p]);
  const cb = makeCallbacks();

  const dt = 1 / 30;
  p.inputQueue.push(makeInput(1, dt, { aimX: 1 }));
  stepRoomTick(room, dt, cb);
  const yawAfterInput = Math.hypot(p.sim.qx, p.sim.qy, p.sim.qz);

  // First empty tick: the input is probably just late, the plane waits for it
  stepRoomTick(room, dt, cb);
  assert.equal(Math.hypot(p.sim.qx, p.sim.qy, p.sim.qz), yawAfterInput);
  // Still nothing: packet loss, the last steering is held (<=220 ms) instead of snapping to zero
  stepRoomTick(room, dt, cb);
  const yawAfterDrop = Math.hypot(p.sim.qx, p.sim.qy, p.sim.qz);
  assert.ok(yawAfterDrop > yawAfterInput, 'steering should continue smoothly across dropped packets');
});

/** The client's own prediction: every input played in order with its own dt. */
function predict(start: ServerPlayer['sim'], inputs: PlayerInputState[], map = MAPS.bathroom): ServerPlayer['sim'] {
  const sim = { ...start };
  for (const inp of inputs) stepPlanePhysics(sim, inp, PLANE_ARCHETYPES.plastic_jet, map, 5, new Set());
  return sim;
}

test('inputs: arriving irregularly (0, 2, 0, 2… per tick), the server plays exactly what the client predicted', () => {
  const p = makePlayer('jitter');
  const room = makeRoom([p]);
  room.settings.mapId = 'bathroom';
  const start = { ...p.sim };
  const inputs = Array.from({ length: 30 }, (_, i) =>
    makeInput(i + 1, i % 3 === 0 ? 0.036 : 1 / 30, { aimX: Math.sin(i * 0.3) * 0.6, throttle: 0.5 })
  );
  const cb = makeCallbacks();
  for (let tick = 0; tick < 30; tick++) {
    if (tick % 2 === 1) p.inputQueue.push(inputs[tick - 1], inputs[tick]);
    stepRoomTick(room, 1 / 30, cb);
  }
  stepRoomTick(room, 1 / 30, cb);
  assert.equal(p.lastProcessedSeq, 30, 'every input played, none left waiting');
  const ref = predict(start, inputs);
  const gap = Math.hypot(p.sim.x - ref.x, p.sim.y - ref.y, p.sim.z - ref.z);
  assert.ok(gap < 0.01, `server and client agree (gap ${gap.toFixed(3)} cm)`);
});

test('inputs: after a stall, the backlog is dropped at once (no lasting lag) and its shots are kept', () => {
  const p = makePlayer('stall');
  const room = makeRoom([p]);
  room.settings.mapId = 'bathroom';
  const cb = makeCallbacks();
  // 300 ms without anything, then everything arrives at once (a shot in the middle)
  for (let tick = 0; tick < 9; tick++) stepRoomTick(room, 1 / 30, cb);
  for (let i = 1; i <= 9; i++) p.inputQueue.push(makeInput(i, 1 / 30, { throttle: 1, fire: i === 3 }));
  const shotsBefore = room.projectiles.length;
  stepRoomTick(room, 1 / 30, cb);
  assert.ok(room.projectiles.length > shotsBefore, 'the shot of a skipped input still fires');
  // Then one input per tick: the server stays within 2 inputs of the client
  for (let i = 10; i <= 40; i++) {
    p.inputQueue.push(makeInput(i, 1 / 30, { throttle: 1 }));
    stepRoomTick(room, 1 / 30, cb);
    assert.ok(i - p.lastProcessedSeq <= 2, `lag ${i - p.lastProcessedSeq} inputs at ${i}`);
  }
});

test('countdown: inputs are not stored while planes wait, everyone starts with a clean queue', () => {
  const p = makePlayer('ready');
  const room = makeRoom([p]);
  room.phase = 'countdown';
  room.countdownTimer = 0.02;
  p.inputQueue.push(makeInput(1, 1 / 30), makeInput(2, 1 / 30));
  stepRoomTick(room, 1 / 30, makeCallbacks());
  assert.equal(room.phase, 'playing');
  assert.equal(p.inputQueue.length, 0);
  assert.equal(p.dtBudget, 0);
});

test('glue_mine expires cleanly when ttl reaches zero', () => {
  const owner = makePlayer('owner');
  const room = makeRoom([owner]);
  const cb = makeCallbacks();

  room.secondaryProjectiles.push({
    id: 1,
    kind: 'glue_mine',
    ownerId: owner.id,
    team: 'none',
    x: 0,
    y: 120,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    damage: 14,
    radius: 15,
    ttl: 0.02,
    maxTtl: 18,
  });

  stepRoomTick(room, 1 / 30, cb);
  assert.equal(room.secondaryProjectiles.length, 0, 'expired glue mine must be removed');
});

test('slow sudden-death vacuum kills emit killfeed and credit death', () => {
  const victim = makePlayer('victim');
  const survivor = makePlayer('survivor');
  victim.sim.hp = 1;
  victim.sim.x = 230; // far outside shrinking vacuum safe radius
  victim.sim.z = 0;

  const room = makeRoom([victim, survivor]);
  room.roundTimer = 0;
  room.suddenDeath = true;
  room.suddenDeathElapsed = 30;

  const killFeed: KillFeedEntry[] = [];
  stepRoomTick(room, 0.1, makeCallbacks(killFeed));

  assert.equal(victim.sim.alive, false);
  assert.equal(victim.deaths, 1);
  assert.equal(killFeed.length, 1);
  assert.equal(killFeed[0].reason, 'vacuum');
  assert.equal(killFeed[0].victimName, 'victim');
});

test('teams round transition: an emptied team is refilled, a lone pilot ends the match', () => {
  // 3 pilots left, all red after a departure: the next round starts with both teams populated
  const a = makePlayer('a', { team: 'red' });
  const b = makePlayer('b', { team: 'red' });
  const c = makePlayer('c', { team: 'red' });
  const room = makeRoom([a, b, c]);
  room.settings.mode = 'last_plane_teams';
  room.phase = 'round_end';
  room.roundEndTimer = 0.01;
  room.teamRoundWins = { red: 1, blue: 0 };
  stepRoomTick(room, 1 / 30, makeCallbacks());
  assert.equal(room.phase, 'countdown');
  assert.equal(room.roundNumber, 2);
  assert.equal(room.roundHadBothTeams, true);
  const teams = [a, b, c].map((p) => p.team);
  assert.ok(teams.includes('red') && teams.includes('blue'));

  // A single pilot left: the match ends instead of running an unwinnable round
  const solo = makePlayer('solo', { team: 'red' });
  const room2 = makeRoom([solo]);
  room2.settings.mode = 'last_plane_teams';
  room2.phase = 'round_end';
  room2.roundEndTimer = 0.01;
  room2.teamRoundWins = { red: 1, blue: 0 };
  stepRoomTick(room2, 1 / 30, makeCallbacks());
  assert.equal(room2.phase, 'match_end');
});

test('2 humans in red with bots off in teams mode do not end round immediately in stepRoomTick', () => {
  const p1 = makePlayer('p1', { team: 'red' });
  const p2 = makePlayer('p2', { team: 'red' });
  const room = makeRoom([p1, p2]);
  room.settings.mode = 'last_plane_teams';
  room.settings.botsEnabled = false;

  for (let i = 0; i < 30; i++) {
    stepRoomTick(room, 1 / 30, makeCallbacks());
  }

  assert.equal(room.phase, 'playing');
  assert.equal(room.lastRoundWinner, null);
});

test('lag compensation rewinds by ping/2 + REMOTE_INTERP_DELAY_MS (95ms)', () => {
  const shooter = makePlayer('shooter', { ping: 80, team: 'none' });
  const target = makePlayer('target', { team: 'none' });
  // Target has moved far right now, but 135ms ago (80/2 + 95) was at (0, 200, 0)
  target.sim.x = 120;
  target.sim.y = 200;
  target.sim.z = 0;

  const room = makeRoom([shooter, target]);
  const now = Date.now();
  room.rewindHistory.push(
    {
      time: now - 135,
      planes: new Map([
        ['shooter', { x: 0, y: 200, z: 60, radius: 5, alive: true }],
        ['target', { x: 0, y: 200, z: 0, radius: 5, alive: true }],
      ]),
    },
    {
      time: now,
      planes: new Map([
        ['shooter', { x: 0, y: 200, z: 60, radius: 5, alive: true }],
        ['target', { x: 120, y: 200, z: 0, radius: 5, alive: true }],
      ]),
    }
  );

  // Fire projectile passing straight through (0, 200, 0)
  room.projectiles.push({
    id: 99,
    ownerId: shooter.id,
    team: 'none',
    x: 0,
    y: 200,
    z: 5,
    vx: 0,
    vy: 0,
    vz: -300,
    damage: 25,
    heavy: false,
    ttl: 1.0,
  });

  const initialHp = target.sim.hp;
  stepRoomTick(room, 1 / 30, makeCallbacks());
  assert.ok(target.sim.hp < initialHp, 'shot aimed at 135ms rewound position must hit target');
});


test('ring race: flying through the next ring counts it, shooting is disabled', () => {
  const racer = makePlayer('racer');
  const room = makeRoom([racer]);
  room.settings.mode = 'ring_race';
  room.roundTimer = 170;
  const course = getRaceCourse(MAPS[room.settings.mapId]);
  racer.sim.x = course[0].x;
  racer.sim.y = course[0].y;
  racer.sim.z = course[0].z;
  racer.inputQueue.push(makeInput(1, 1 / 30, { fire: true }));
  stepRoomTick(room, 1 / 30, makeCallbacks());
  assert.equal(racer.objective, 1);
  assert.equal(room.projectiles.length, 0, 'no pellets in the race');
});

test('king of the sky: alone = full rate, shared = only the closest to the centre, at half rate', () => {
  const a = makePlayer('a');
  const b = makePlayer('b');
  const room = makeRoom([a, b]);
  room.settings.mode = 'king_of_sky';
  room.roundTimer = 175; // 5 s into the round
  const zone = getKingZone(MAPS[room.settings.mapId], 5);
  a.sim.x = zone.x;
  a.sim.y = zone.y;
  a.sim.z = zone.z;
  b.sim.x = zone.x + zone.radius * 3;
  stepRoomTick(room, 1 / 30, makeCallbacks());
  assert.ok(a.objective > 0, 'alone in the zone: scores');
  assert.equal(b.objective, 0);

  assert.ok(Math.abs(a.objective - 1 / 30) < 1e-9, 'alone: full rate');

  // b enters the zone, further from the centre than a: a keeps scoring, at half rate
  const before = a.objective;
  b.sim.x = zone.x + zone.radius * 0.8;
  b.sim.y = zone.y;
  b.sim.z = zone.z;
  stepRoomTick(room, 1 / 30, makeCallbacks());
  assert.ok(Math.abs(a.objective - before - (1 / 30) * KING_CONTESTED_RATE) < 1e-9, 'shared: half rate for the closest');
  assert.equal(b.objective, 0, 'shared: the other one does not score');
});

test('pellets: a fast pellet no longer slips through a thin cord, nor through the toy train', () => {
  const s = MAPS.attic.arenaScale ?? 1;
  const p = makePlayer('gunner');
  const room = makeRoom([p]);
  room.settings.mapId = 'attic';
  // Across the light bulb's cord (radius 1.5 cm × scale), 13 units per tick: it used to land on both sides
  room.projectiles.push({ id: 99, ownerId: 'nobody', team: 'none', x: -20, y: 190 * s, z: 0, vx: 390, vy: 0, vz: 0, damage: 5, heavy: false, ttl: 1 });
  const cb = makeCallbacks();
  for (let tick = 0; tick < 4; tick++) stepRoomTick(room, 1 / 30, cb);
  assert.equal(room.projectiles.find((q) => q.id === 99), undefined, 'stopped by the cord');

  // Bedroom: a pellet fired low across the train's track, at the engine
  const bed = makeRoom([makePlayer('kid')]);
  bed.settings.mapId = 'bedroom';
  const train = getMoverColliders(MAPS.bedroom, bed.elapsedTime + 1 / 30)[4];
  assert.equal(train.kind, 'capsule');
  const tx = train.kind === 'capsule' ? (train.ax + train.bx) / 2 : 0;
  const tz = train.kind === 'capsule' ? (train.az + train.bz) / 2 : 0;
  const ty = train.kind === 'capsule' ? train.ay : 0;
  bed.projectiles.push({ id: 7, ownerId: 'nobody', team: 'none', x: tx - 6, y: ty, z: tz - 6, vx: 300, vy: 0, vz: 300, damage: 5, heavy: false, ttl: 1 });
  stepRoomTick(bed, 1 / 30, cb);
  assert.equal(bed.projectiles.find((q) => q.id === 7), undefined, 'stopped by the train');
});

test('segment hit test: boxes, spheres and capsules along the whole way', () => {
  const box = { id: 'b', kind: 'box' as const, tier: 'static' as const, minX: 0, minY: 0, minZ: 0, maxX: 1, maxY: 10, maxZ: 10 };
  assert.ok(segmentHitsCollider(-5, 5, 5, 6, 5, 5, box), 'crosses a 1-unit-thin board');
  assert.ok(!segmentHitsCollider(-5, 15, 5, 6, 15, 5, box), 'passes above it');
  const ball = { id: 's', kind: 'sphere' as const, tier: 'static' as const, x: 0, y: 0, z: 0, radius: 1 };
  assert.ok(segmentHitsCollider(-5, 0.5, 0, 5, 0.5, 0, ball));
  assert.ok(!segmentHitsCollider(-5, 2, 0, 5, 2, 0, ball));
  const rod = { id: 'c', kind: 'capsule' as const, tier: 'static' as const, ax: 0, ay: -5, az: 0, bx: 0, by: 5, bz: 0, radius: 0.5 };
  assert.ok(segmentHitsCollider(-5, 0, 0.3, 5, 0, 0.3, rod));
  assert.ok(!segmentHitsCollider(-5, 0, 1, 5, 0, 1, rod));
  assert.ok(!segmentHitsCollider(-5, 8, 0, 5, 8, 0, rod), 'beyond its end');
});

test('evening board: every finished match counts, the room keeps the wins of pilots who left', () => {
  const a = makePlayer('a', { nickname: 'Zoé' });
  const b = makePlayer('b', { nickname: 'Léo' });
  const bot = makePlayer('bot1', { nickname: 'Moustique', isBot: true, sessionToken: '' });
  const room = makeRoom([a, b, bot]);
  const cb = makeCallbacks();
  const finishMatch = (winner: ServerPlayer) => {
    for (const p of room.players.values()) p.roundWins = 0;
    winner.roundWins = 2;
    room.roundNumber = room.maxRounds;
    room.phase = 'round_end';
    room.roundEndTimer = 0.01;
    stepRoomTick(room, 1 / 30, cb);
    assert.equal(room.phase, 'match_end');
  };
  assert.deepEqual(eveningBoard(room), [], 'no match yet: no board');
  finishMatch(a);
  finishMatch(bot);
  finishMatch(a);
  let board = eveningBoard(room);
  assert.deepEqual(
    board.map((e) => [e.name, e.wins, e.matches, e.playerId]),
    [
      ['Zoé', 2, 3, 'a'],
      ['Moustique', 1, 3, 'bot1'],
      ['Léo', 0, 3, 'b'],
    ]
  );
  // Zoé leaves, then comes back with a new pilot id but the same session (a reload): same line
  room.players.delete('a');
  board = eveningBoard(room);
  assert.equal(board[0].playerId, null, 'still on the board, marked as gone');
  const back = makePlayer('a2', { nickname: 'Zoé', sessionToken: 'a' });
  room.players.set(back.id, back);
  finishMatch(back);
  board = eveningBoard(room);
  assert.deepEqual([board[0].name, board[0].wins, board[0].matches, board[0].playerId], ['Zoé', 3, 4, 'a2']);
  assert.equal(board.length, 3);
});

test('a pilot who dropped mid-match flies on autopilot: it steers but never shoots', () => {
  const dropped = makePlayer('dropped', { connected: false, socketId: null, disconnectedAt: Date.now() });
  const foe = makePlayer('foe');
  // The opponent right in front of it, an easy shot for a bot
  foe.sim.x = dropped.sim.x;
  foe.sim.y = dropped.sim.y;
  foe.sim.z = dropped.sim.z - 60;
  foe.sim.invulnTimer = 999;
  dropped.sim.invulnTimer = 999;
  const room = makeRoom([dropped, foe]);
  const cb = makeCallbacks();
  const start = { x: dropped.sim.x, y: dropped.sim.y, z: dropped.sim.z };
  for (let i = 0; i < 90; i++) {
    foe.inputQueue.push(makeInput(i + 1, 1 / 30));
    stepRoomTick(room, 1 / 30, cb);
    assert.ok(!room.projectiles.some((p) => p.ownerId === 'dropped'), 'no shot from the dropped pilot');
  }
  const moved = Math.hypot(dropped.sim.x - start.x, dropped.sim.y - start.y, dropped.sim.z - start.z);
  assert.ok(moved > 20, `it keeps flying (${moved.toFixed(1)})`);
  assert.equal(dropped.sim.secondaryUses, 0);
});

test('coup de grâce: the hit that ends a round is replayed, the break waits for it; not in a race', () => {
  const victim = makePlayer('victim');
  const shooter = makePlayer('shooter');
  victim.sim.lives = 1;
  victim.sim.invulnTimer = 0;
  shooter.sim.lives = 1;
  const room = makeRoom([victim, shooter]);
  const cb = makeCallbacks();
  applyCombatDamage(room, victim, shooter, 999, victim.sim.x, victim.sim.y, victim.sim.z, 'gun', undefined, cb);
  assert.deepEqual(room.lastElimination?.victimId, 'victim');
  stepRoomTick(room, 1 / 30, cb);
  assert.equal(room.phase, 'round_end');
  assert.deepEqual(room.finalBlow, { victimId: 'victim', killerId: 'shooter' });
  assert.equal(room.roundEndTimer, ROUND_END_WITH_REPLAY);

  // The next round starts without it
  room.roundEndTimer = 0.01;
  stepRoomTick(room, 1 / 30, cb);
  assert.equal(room.phase, 'countdown');
  assert.equal(room.finalBlow, null);

  // A round won on the clock (old elimination): no replay, the usual short break
  const a = makePlayer('a');
  const b = makePlayer('b');
  const r2 = makeRoom([a, b]);
  r2.lastElimination = { victimId: 'a', killerId: null, at: r2.elapsedTime - 20 };
  b.sim.lives = 1;
  b.sim.invulnTimer = 0;
  applyCombatDamage(r2, b, undefined, 999, 0, 0, 0, 'gun', undefined, cb);
  r2.lastElimination = { victimId: 'b', killerId: null, at: r2.elapsedTime - 20 };
  stepRoomTick(r2, 1 / 30, cb);
  assert.equal(r2.phase, 'round_end');
  assert.equal(r2.finalBlow, null);
  assert.ok(r2.roundEndTimer < ROUND_END_WITH_REPLAY);
});

test('règles du jour: glass hulls, missiles only (fire launches them, they reload), item rain', () => {
  const cb = makeCallbacks();
  // « Coques en verre »: a third of the hull for the pilots
  const a = makePlayer('a');
  const b = makePlayer('b');
  const room = makeRoom([a, b]);
  room.dayRule = 'glass';
  spawnPlayerAtIndex(a, 0, 'desk', 3, room.dayRule);
  assert.equal(a.sim.maxHp, Math.round(PLANE_ARCHETYPES.plastic_jet.maxHp * 0.35));
  assert.equal(a.sim.hp, a.sim.maxHp);
  spawnPlayerAtIndex(b, 1, 'desk', 3, null);
  assert.equal(b.sim.maxHp, PLANE_ARCHETYPES.plastic_jet.maxHp);

  // « Que des missiles »: missiles at take-off, the fire key launches them instead of pellets
  const m = makePlayer('m');
  const other = makePlayer('o', { sim: { ...makePlayer('o').sim, x: 200, z: -100 } });
  const r2 = makeRoom([m, other]);
  r2.dayRule = 'missiles';
  spawnPlayerAtIndex(m, 0, 'desk', 3, r2.dayRule);
  m.sim.invulnTimer = 0;
  assert.equal(m.sim.secondaryPowerUp, 'rubber_missile');
  assert.equal(m.sim.secondaryUses, MISSILES_START);
  m.inputQueue.push(makeInput(1, 1 / 30, { fire: true }));
  stepRoomTick(r2, 1 / 30, cb);
  assert.equal(r2.projectiles.length, 0, 'no pellets');
  assert.equal(r2.secondaryProjectiles.filter((p) => p.ownerId === 'm').length, 1);
  assert.equal(m.sim.secondaryUses, MISSILES_START - 1);
  assert.equal(m.sim.heat, 0);
  // …and they come back by themselves
  m.sim.secondaryUses = 0;
  m.sim.secondaryPowerUp = null;
  for (let i = 0; i < Math.ceil(MISSILES_REFILL_SECONDS * 30) + 2; i++) stepRoomTick(r2, 1 / 30, cb);
  assert.equal(m.sim.secondaryPowerUp, 'rubber_missile');
  assert.equal(m.sim.secondaryUses, 1);
  // Glowing spots only hold missiles
  for (const spot of r2.powerUpSpots) spot.respawnTimer = 0;
  r2.powerUps.length = 0;
  stepRoomTick(r2, 1 / 30, cb);
  assert.ok(r2.powerUps.length > 0 && r2.powerUps.every((p) => p.powerUpId === 'rubber_missile'));

  // « Pluie d'objets »: items fall from the ceiling, land and vanish after a while
  const r3 = makeRoom([makePlayer('x'), makePlayer('y')]);
  r3.dayRule = 'item_rain';
  r3.powerUps.length = 0;
  for (const spot of r3.powerUpSpots) spot.respawnTimer = 999;
  for (let i = 0; i < 30 * 6; i++) stepRoomTick(r3, 1 / 30, cb);
  const rain = r3.powerUps.filter((p) => p.rainTtl !== undefined);
  assert.ok(rain.length >= 2, `${rain.length} items fell`);
  const top = MAPS.desk.hardBounds.maxY;
  assert.ok(rain.every((p) => p.y < top - 30 * (MAPS.desk.arenaScale ?? 1) + 0.01));
  assert.ok(rain.some((p) => p.y < top - 60), 'they fall');
  for (let i = 0; i < 30 * 30; i++) stepItemRain(r3, MAPS.desk, 1 / 30);
  assert.ok(r3.powerUps.filter((p) => p.rainTtl !== undefined).length <= ITEM_RAIN_MAX);
  for (const p of r3.powerUps) if (p.rainTtl !== undefined) assert.ok(p.y >= (p.rainRestY ?? 0) - 0.01);
});

test('plane powers: each hangar plane has one, used once then on cooldown, with its effect', () => {
  for (const id of PLANE_ORDER) assert.ok(planePower(id), `${id} has a power`);
  assert.equal(planePower('fly'), null, 'the bugs have none');
  assert.ok(!powersAllowed('ring_race') && !powersAllowed('tutorial') && powersAllowed('last_plane_ffa'));
  assert.equal(powerCooldownRatio('plastic_jet', 9), 0.5);
  const cb = makeCallbacks();
  const withPlane = (id: string, planeId: PlaneId, x = 0) => {
    const p = makePlayer(id, { sim: { ...makePlayer(id).sim, x } });
    p.cosmetics = { ...p.cosmetics, planeId };
    return p;
  };

  // « Rafale »: fires faster with no heat; the key does nothing more until the cooldown is over
  const jet = withPlane('jet', 'plastic_jet');
  const far = withPlane('far', 'plastic_jet', 300);
  const room = makeRoom([jet, far]);
  jet.inputQueue.push(makeInput(1, 1 / 30, { usePower: true }));
  stepRoomTick(room, 1 / 30, cb);
  assert.ok((jet.powerCooldown ?? 0) > 17 && (jet.powerTimer ?? 0) > 3.5);
  jet.inputQueue.push(makeInput(2, 1 / 30, { fire: true }));
  stepRoomTick(room, 1 / 30, cb);
  assert.equal(jet.sim.heat, 0, 'no heat during the rafale');
  assert.ok(jet.sim.fireCooldown < 1 / PLANE_ARCHETYPES.plastic_jet.fireRate - 0.02, 'faster fire');
  const cooldown = jet.powerCooldown!;
  jet.inputQueue.push(makeInput(3, 1 / 30, { usePower: true }));
  stepRoomTick(room, 1 / 30, cb);
  assert.ok(jet.powerCooldown! < cooldown, 'not used again while charging');

  // « Mousse fantôme »: nothing touches the glider while it lasts
  const glider = withPlane('glider', 'foam_glider');
  const shooter = withPlane('shooter', 'plastic_jet', 100);
  const r2 = makeRoom([glider, shooter]);
  glider.sim.invulnTimer = 0;
  glider.inputQueue.push(makeInput(1, 1 / 30, { usePower: true }));
  stepRoomTick(r2, 1 / 30, cb);
  const hp = glider.sim.hp;
  applyCombatDamage(r2, glider, shooter, 30, 0, 0, 0, 'gun', undefined, cb);
  assert.equal(glider.sim.hp, hp, 'ghost: no damage');
  glider.powerTimer = 0;
  applyCombatDamage(r2, glider, shooter, 30, 0, 0, 0, 'gun', undefined, cb);
  assert.equal(glider.sim.hp, hp - 30);

  // « Bombe lourde »: a heavy bomb leaves the bomber; « Vent arrière » and « Rotor bouclier »
  const bomber = withPlane('bomber', 'diecast_bomber');
  const paper = withPlane('paper', 'paper_plane', 120);
  const heli = withPlane('heli', 'toy_helicopter', -120);
  const r3 = makeRoom([bomber, paper, heli]);
  for (const p of [bomber, paper, heli]) p.inputQueue.push(makeInput(1, 1 / 30, { usePower: true }));
  stepRoomTick(r3, 1 / 30, cb);
  assert.equal(r3.secondaryProjectiles.filter((s) => s.kind === 'heavy_bomb' && s.ownerId === 'bomber').length, 1);
  assert.ok(paper.sim.turboTimer > 3, 'tail wind');
  assert.ok(heli.sim.shieldTimer > 3 && heli.sim.shieldHp >= 35, 'rotor shield');

  // « Remontoir »: gun cooled, turbo full, a little hull back
  const biplane = withPlane('biplane', 'windup_biplane');
  const r4 = makeRoom([biplane, withPlane('x', 'plastic_jet', 300)]);
  Object.assign(biplane.sim, { heat: 100, overheated: true, boost: 10, hp: 50 });
  biplane.inputQueue.push(makeInput(1, 1 / 30, { usePower: true }));
  stepRoomTick(r4, 1 / 30, cb);
  assert.ok(biplane.sim.heat < 1 && !biplane.sim.overheated && biplane.sim.boost > 95 && biplane.sim.hp === 65);

  // No power in the race
  const racer = withPlane('racer', 'paper_plane');
  const r5 = makeRoom([racer, withPlane('y', 'plastic_jet', 300)]);
  r5.settings = { ...r5.settings, mode: 'ring_race' };
  racer.inputQueue.push(makeInput(1, 1 / 30, { usePower: true }));
  stepRoomTick(r5, 1 / 30, cb);
  assert.equal(racer.powerCooldown ?? 0, 0);
});

test('new items: three fast straight darts, a slow spinning top that chases the nearest enemy', () => {
  const cb = makeCallbacks();
  const a = makePlayer('a');
  const b = makePlayer('b', { sim: { ...makePlayer('b').sim, x: 60, z: -160 } });
  const room = makeRoom([a, b]);
  b.sim.invulnTimer = 0;

  // Darts: 3 uses, very fast, straight ahead
  a.sim.secondaryPowerUp = 'dart';
  a.sim.secondaryUses = 3;
  a.inputQueue.push(makeInput(1, 1 / 30, { useSecondary: true }));
  stepRoomTick(room, 1 / 30, cb);
  const dart = room.secondaryProjectiles.find((s) => s.kind === 'dart');
  assert.ok(dart, 'a dart is thrown');
  assert.ok(Math.hypot(dart.vx, dart.vy, dart.vz) > 500);
  assert.equal(a.sim.secondaryUses, 2);

  // Spinning top: slow, and it turns toward the enemy off to the side
  room.secondaryProjectiles.length = 0;
  a.sim.secondaryPowerUp = 'spinning_top';
  a.sim.secondaryUses = 1;
  a.sim.secondaryCooldown = 0;
  a.inputQueue.push(makeInput(2, 1 / 30, { useSecondary: true }));
  stepRoomTick(room, 1 / 30, cb);
  const top = room.secondaryProjectiles.find((s) => s.kind === 'spinning_top');
  assert.ok(top, 'the top is launched');
  assert.equal(a.sim.secondaryPowerUp, null);
  for (let i = 0; i < 20; i++) stepRoomTick(room, 1 / 30, cb);
  assert.ok(Math.abs(Math.hypot(top.vx, top.vy, top.vz) - SPINNING_TOP_SPEED) < 1, 'constant slow speed');
  assert.ok(top.vx > 10, 'it veers toward the enemy');
});

test('glitter decoy lures the missiles, a barrel roll shakes them off, the boomerang hits out and back', () => {
  const cb = makeCallbacks();
  const at = (id: string, x: number, z: number) => makePlayer(id, { sim: { ...makePlayer(id).sim, x, y: 200, z } });

  // A missile from « a » flying at « b »; « b » leaves glitter off to the side: the missile turns to it and bursts there
  const a = at('a', 0, 300);
  const b = at('b', 0, -60);
  const room = makeRoom([a, b]);
  b.sim.invulnTimer = 0;
  const missile = { id: 1, kind: 'rubber_missile' as const, ownerId: 'a', team: 'none' as const, x: 0, y: 200, z: 100, vx: 0, vy: 0, vz: -250, damage: 34, radius: 4, ttl: 3, maxTtl: 3.2 };
  room.secondaryProjectiles.push(missile, {
    id: 2, kind: 'glitter_decoy', ownerId: 'b', team: 'none', x: 60, y: 200, z: 70, vx: 0, vy: 0, vz: 0, damage: 0, radius: 9, ttl: 2.5, maxTtl: 2.6,
  });
  stepRoomTick(room, 1 / 30, cb);
  assert.ok(missile.vx > 5, 'the missile veers toward the glitter');
  for (let i = 0; i < 30; i++) stepRoomTick(room, 1 / 30, cb);
  assert.ok(!room.secondaryProjectiles.includes(missile), 'it burst in the glitter');
  assert.equal(b.sim.hp, b.sim.maxHp, 'the plane was not hit');

  // A barrel roll right in front of a missile: it loses its lock and flies straight on for a moment
  const c = at('c', 0, 300);
  const d = at('d', 0, -60);
  const r2 = makeRoom([c, d]);
  const m2: ServerSecondaryProjectile = { ...missile, id: 3, ownerId: 'c', x: 30, z: -10, vx: -100, vz: -230 };
  r2.secondaryProjectiles.push(m2);
  d.sim.barrelRollTimer = 0.3;
  stepRoomTick(r2, 1 / 30, cb);
  assert.ok((m2.lockLost ?? 0) > 0.9, 'lock lost');
  const vx = m2.vx;
  stepRoomTick(r2, 1 / 30, cb);
  assert.equal(m2.vx, vx, 'no steering while the lock is lost');

  // Boomerang: hits « f » on the way out, not twice on the same leg, and again on the way back
  const e = at('e', 0, 300);
  const f = at('f', 0, 0);
  const r3 = makeRoom([e, f]);
  f.sim.invulnTimer = 0;
  const hp0 = f.sim.hp;
  const boom = { id: 4, kind: 'boomerang' as const, ownerId: 'e', team: 'none' as const, x: 0, y: 200, z: 8, vx: 0, vy: 0, vz: -290, damage: BOOMERANG.damage, radius: BOOMERANG.radius, ttl: 3, maxTtl: 3.2, curve: 1 as const, returning: false, hitOut: [] as string[], hitBack: [] as string[] };
  r3.secondaryProjectiles.push(boom);
  stepRoomTick(r3, 1 / 30, cb);
  assert.equal(f.sim.hp, hp0 - BOOMERANG.damage, 'hit on the way out');
  f.sim.invulnTimer = 0;
  Object.assign(boom, { x: f.sim.x, y: f.sim.y, z: f.sim.z + 6, vx: 0, vy: 0, vz: -290 });
  stepRoomTick(r3, 1 / 30, cb);
  assert.equal(f.sim.hp, hp0 - BOOMERANG.damage, 'once per leg');
  // On its way back (« e » is behind « f », so it flies back through it)
  Object.assign(boom, { returning: true, x: f.sim.x, y: f.sim.y, z: f.sim.z - 8, vx: 0, vy: 0, vz: 300 });
  stepRoomTick(r3, 1 / 30, cb);
  assert.equal(f.sim.hp, hp0 - 2 * BOOMERANG.damage, 'hit again on the way back');
  // Then it comes back to the thrower and disappears
  for (let i = 0; i < 90 && r3.secondaryProjectiles.includes(boom); i++) stepRoomTick(r3, 1 / 30, cb);
  assert.ok(!r3.secondaryProjectiles.includes(boom), 'caught again (or out of time)');

  // Thrown for real: it curves away and comes back into the thrower's hand before running out
  const g = at('g', 0, 0);
  const r4 = makeRoom([g]);
  g.sim.secondaryPowerUp = 'boomerang';
  g.sim.secondaryUses = 2;
  g.inputQueue.push(makeInput(1, 1 / 30, { useSecondary: true }));
  stepRoomTick(r4, 1 / 30, cb);
  const thrown = r4.secondaryProjectiles.find((s) => s.kind === 'boomerang');
  assert.ok(thrown, 'thrown');
  let farthest = 0;
  let ticks = 0;
  while (r4.secondaryProjectiles.includes(thrown) && ticks < 200) {
    stepRoomTick(r4, 1 / 30, cb);
    farthest = Math.max(farthest, Math.hypot(thrown.x - g.sim.x, thrown.z - g.sim.z));
    ticks++;
  }
  assert.ok(farthest > 120, `it flies away (${farthest.toFixed(0)})`);
  assert.ok(thrown.ttl > 0, `back before running out (${ticks} ticks)`);
});

test('bonuses: streaks with a little repair, end of a streak, assists, rescue of a teammate', () => {
  assert.deepEqual(
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 12].map((n) => streakBonus(n)?.points ?? 0),
    [0, 0, 50, 0, 100, 0, 0, 150, 0, 150]
  );
  assert.deepEqual([1, 2, 3, 4, 6].map((n) => multiKillBonus(n)), [null, 50, 100, 150, 150]);
  const feed: KillFeedEntry[] = [];
  const bonuses: MatchBonus[] = [];
  const cb: LoopCallbacks = { ...makeCallbacks(feed), emitBonus: (_r, b) => bonuses.push(b) };
  const ace = makePlayer('ace');
  const helper = makePlayer('helper');
  const victims = [1, 2, 3].map((i) => makePlayer(`v${i}`, { sim: { ...makePlayer(`v${i}`).sim, x: 50 * i } }));
  const room = makeRoom([ace, helper, ...victims]);
  for (const p of room.players.values()) p.sim.invulnTimer = 0;

  // The helper hits the first victim, the ace finishes it: an assist for the helper
  applyCombatDamage(room, victims[0], helper, 20, 0, 0, 0, 'gun', undefined, cb);
  applyCombatDamage(room, victims[0], ace, 500, 0, 0, 0, 'gun', undefined, cb);
  assert.equal(helper.assists, 1);
  assert.equal(helper.score, ASSIST_POINTS);
  assert.ok(bonuses.some((b) => b.playerId === 'helper' && b.kind === 'assist' && b.name === 'v1'));
  assert.equal(ace.score, 100, 'no assist for the killer itself');

  // Three in a row: the streak bonus, points and a little hull back
  ace.sim.hp = 50;
  applyCombatDamage(room, victims[1], ace, 500, 0, 0, 0, 'gun', undefined, cb);
  applyCombatDamage(room, victims[2], ace, 500, 0, 0, 0, 'gun', undefined, cb);
  assert.equal(ace.streak, 3);
  // (three planes within 4 s: a « doublé » then a « triplé », announced to everyone)
  assert.equal(ace.score, 300 + 50 + 50 + 100);
  assert.ok(feed.some((e) => e.reason === 'bonus' && e.bonusKind === 'multi' && e.bonusCount === 2));
  assert.ok(bonuses.some((b) => b.playerId === 'ace' && b.kind === 'multi' && b.count === 3 && b.points === 100));
  assert.equal(ace.sim.hp, 60);
  assert.ok(feed.some((e) => e.reason === 'bonus' && e.bonusKind === 'streak' && e.bonusCount === 3 && e.killerName === 'ace'));

  // The helper shoots the ace down: end of a streak of 3
  const before = helper.score;
  applyCombatDamage(room, ace, helper, 999, 0, 0, 0, 'gun', undefined, cb);
  assert.equal(ace.streak, 0);
  assert.equal(helper.score, before + 100 + SHUTDOWN_POINTS);
  assert.ok(feed.some((e) => e.reason === 'bonus' && e.bonusKind === 'shutdown' && e.victimName === 'ace' && e.bonusCount === 3));

  // Teams: a blue plane hitting a red one is shot down by another red: a rescue
  const red1 = makePlayer('red1', { team: 'red' });
  const red2 = makePlayer('red2', { team: 'red' });
  const blue = makePlayer('blue', { team: 'blue', sim: { ...makePlayer('blue').sim, x: 80 } });
  const r2 = makeRoom([red1, red2, blue]);
  r2.settings = { ...r2.settings, mode: 'last_plane_teams' };
  for (const p of r2.players.values()) p.sim.invulnTimer = 0;
  applyCombatDamage(r2, red1, blue, 10, 0, 0, 0, 'gun', undefined, cb);
  applyCombatDamage(r2, blue, red2, 999, 0, 0, 0, 'gun', undefined, cb);
  assert.equal(red2.score, 100 + RESCUE_POINTS);
  assert.ok(bonuses.some((b) => b.playerId === 'red2' && b.kind === 'rescue' && b.name === 'red1'));

  // Too long after the previous one: no « doublé »
  red2.lastKillAt = Date.now() - 5000;
  const lone = makePlayer('lone', { team: 'blue', sim: { ...makePlayer('lone').sim, x: -80 } });
  r2.players.set(lone.id, lone);
  lone.sim.invulnTimer = 0;
  const bonusesBefore = bonuses.length;
  applyCombatDamage(r2, lone, red2, 999, 0, 0, 0, 'gun', undefined, cb);
  assert.equal(bonuses.slice(bonusesBefore).filter((b) => b.kind === 'multi').length, 0);
  assert.equal(red2.multiKill, 1);

  // Crashing ends a streak too (no killer, no bonus)
  red2.streak = 4;
  handlePlaneCrashDamage(r2, red2, 999, 'crash', cb);
  assert.equal(red2.streak, 0);
});

test('contagion: patients zéro start as flies, pilots stung down come back as flies, the flies win when nobody is left', () => {
  assert.deepEqual([1, 2, 5, 6, 9, 12].map(patientZeroCount), [0, 1, 1, 1, 2, 2]);
  const feed: KillFeedEntry[] = [];
  const cb = makeCallbacks(feed);
  const players = [0, 1, 2, 3, 4, 5].map((i) => makePlayer(`p${i}`, { sim: { ...makePlayer(`p${i}`).sim, x: i * 60 - 150 } }));
  const room = makeRoom(players);
  room.settings = { ...room.settings, mode: 'contagion' };
  room.roundTimer = roundDuration('contagion');
  prepareContagionRound(room, () => 0);
  const zero = players[0];
  assert.equal(zero.team, 'red');
  assert.equal(zero.cosmetics.planeId, 'fly');
  assert.equal(zero.homePlaneId, 'plastic_jet');
  assert.ok(players.slice(1).every((p) => p.team === 'blue' && p.cosmetics.planeId === 'plastic_jet'));
  spawnPlayerAtIndex(zero, 0, 'desk', 99);
  assert.equal(zero.sim.maxHp, CONTAGION_FLY_HP, 'a sturdier fly');
  for (const p of players) p.sim.invulnTimer = 0;

  // Pilots cannot hurt each other; a fly stings a pilot it flies into
  assert.equal(canDamageTarget('contagion', false, 'p1', 'blue', 'p2', 'blue'), false);
  const victim = players[1];
  Object.assign(zero.sim, { x: victim.sim.x, y: victim.sim.y, z: victim.sim.z + 2 });
  stepRoomTick(room, 1 / 30, cb);
  assert.ok(victim.sim.hp <= victim.sim.maxHp - CONTAGION_STING + 0.01, 'stung');

  // Shot down by the fly: infected, and a fly at its next take-off
  applyCombatDamage(room, victim, zero, 999, 0, 0, 0, 'gun', undefined, cb);
  assert.equal(victim.team, 'red');
  assert.ok(feed.some((e) => e.infection && e.victimName === 'p1'));
  stepRoomTick(room, 1 / 30, cb);
  assert.equal(victim.cosmetics.planeId, 'fly');
  for (let i = 0; i < 30 * 4 && !victim.sim.alive; i++) stepRoomTick(room, 1 / 30, cb);
  assert.ok(victim.sim.alive, 'back in the air');
  assert.equal(victim.sim.maxHp, CONTAGION_FLY_HP);

  // A crash infects too; the last pilot down → the flies win, the patient zéro gets the round
  for (const p of players.slice(2)) handlePlaneCrashDamage(room, p, 9999, 'crash', cb);
  assert.ok(players.every((p) => p.team === 'red'));
  stepRoomTick(room, 1 / 30, cb);
  assert.equal(room.phase, 'round_end');
  assert.equal(room.lastRoundWinner?.winnerTeam, 'red');
  assert.equal(zero.roundWins, 1);
  assert.equal(victim.roundWins, 0);

  // Timer over with pilots still flying: the pilots win
  assert.equal(contagionOutcome(['blue', 'red', 'red'], 0).winnerTeam, 'blue');
  assert.equal(contagionOutcome(['blue', 'red'], 30).finished, false);
  // Everyone back in their own plane afterwards
  restoreHomePlanes(room);
  assert.ok(players.every((p) => p.cosmetics.planeId === 'plastic_jet' && !p.homePlaneId));
});

test('vole la chaussette: bases far apart in every room, grab, capture, drop, return', () => {
  for (const id of MAP_ORDER) {
    const map = MAPS[id];
    const b = getSockBases(map);
    const span = Math.hypot(b.red.x - b.blue.x, b.red.z - b.blue.z);
    assert.ok(span > 150 * (map.arenaScale ?? 1), `${id}: bases ${span.toFixed(0)} apart`);
    assert.ok(b.red.x <= b.blue.x, `${id}: red on the -X side`);
  }
  const feed: KillFeedEntry[] = [];
  const cb = makeCallbacks(feed);
  const red = makePlayer('red', { team: 'red' });
  const blue = makePlayer('blue', { team: 'blue', sim: { ...makePlayer('blue').sim, x: 0, y: 150, z: 0 } });
  const room = makeRoom([red, blue]);
  room.settings = { ...room.settings, mode: 'sock_steal' };
  room.roundTimer = roundDuration('sock_steal');
  resetSocks(room, MAPS.desk);
  const bases = getSockBases(MAPS.desk);
  for (const p of [red, blue]) p.sim.invulnTimer = 0;
  const put = (p: ServerPlayer, at: { x: number; y: number; z: number }) => Object.assign(p.sim, { x: at.x, y: at.y, z: at.z });

  // Red flies through the blue sock: it carries it, without turbo
  put(red, bases.blue);
  stepRoomTick(room, 1 / 30, cb);
  assert.equal(room.socks?.blue.carrierId, 'red');
  assert.ok(feed.some((e) => e.reason === 'sock' && e.sockEvent === 'take' && e.sockTeam === 'blue'));
  red.sim.boost = 100;
  stepRoomTick(room, 1 / 30, cb);
  assert.equal(red.sim.boost, 0);

  // Back home with its own sock there: a capture
  put(red, bases.red);
  stepRoomTick(room, 1 / 30, cb);
  assert.equal(room.socks?.captures.red, 1);
  assert.equal(room.socks?.blue.home, true);
  assert.equal(red.objective, 1);

  // Taken again, the carrier is shot down: the sock falls; a blue plane touching it sends it home
  put(red, bases.blue);
  stepRoomTick(room, 1 / 30, cb);
  assert.equal(room.socks?.blue.carrierId, 'red');
  const fallAt = { x: red.sim.x, y: red.sim.y, z: red.sim.z };
  applyCombatDamage(room, red, blue, 999, 0, 0, 0, 'gun', undefined, cb);
  stepRoomTick(room, 1 / 30, cb);
  assert.equal(room.socks?.blue.carrierId, null);
  assert.equal(room.socks?.blue.home, false);
  put(blue, room.socks!.blue);
  stepRoomTick(room, 1 / 30, cb);
  assert.equal(room.socks?.blue.home, true, 'returned by its team');
  void fallAt;

  // A dropped sock goes home by itself after a while
  room.socks!.red = { ...room.socks!.red, home: false, x: 0, y: 40, z: 0, returnIn: 0.05 };
  put(blue, { x: 200, y: 150, z: 100 });
  stepRoomTick(room, 1 / 30, cb);
  stepRoomTick(room, 1 / 30, cb);
  assert.equal(room.socks?.red.home, true);

  // Three captures win the round for the team
  room.socks!.captures.red = 3;
  stepRoomTick(room, 1 / 30, cb);
  assert.equal(room.phase, 'round_end');
  assert.equal(room.lastRoundWinner?.winnerTeam, 'red');
  assert.equal(room.teamRoundWins.red, 1);
  assert.deepEqual(sockOutcome({ red: 1, blue: 1 }, 0).winnerTeam, 'none');
});
