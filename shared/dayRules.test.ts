import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ACTIVE_DAY_RULES,
  DAY_RULE_ORDER,
  isDayRuleId,
  mapForDayRule,
  MINI_PLANE_SCALE,
  planeHitboxRadius,
  resolveDayRule,
  surprisePlane,
} from './dayRules';
import { quatFromYaw, stepPlanePhysics } from './flightPhysics';
import { PLANE_ARCHETYPES, PLANE_ORDER } from './planes';
import type { PlaneSimState, PlayerInputState } from './types';
import { MAPS } from './maps/index';
import { CRAZY_CAT_PERIOD, getCatPose, getEventColliders, getRoomEvent } from './roomEvents';

test('règles du jour: the host choice is kept, « surprise » draws a rule that fits the mode', () => {
  assert.ok(isDayRuleId('glass'));
  assert.ok(!isDayRuleId('toString'));
  assert.ok(!isDayRuleId(3));
  assert.equal(DAY_RULE_ORDER.length, 13);

  assert.equal(resolveDayRule('none', 'last_plane_ffa'), null);
  assert.equal(resolveDayRule('glass', 'last_plane_ffa'), 'glass');
  // Nothing in the guided first flight, no missiles where nobody shoots
  assert.equal(resolveDayRule('glass', 'tutorial'), null);
  assert.equal(resolveDayRule('missiles', 'ring_race'), null);
  assert.equal(resolveDayRule('dark', 'ring_race'), 'dark');

  // « Surprise »: every rule can come up, never the same twice in a row
  const seen = new Set<string>();
  for (let i = 0; i < 50; i++) {
    const r = resolveDayRule('surprise', 'last_plane_ffa', null, () => i / 50);
    assert.ok(r && ACTIVE_DAY_RULES.includes(r));
    seen.add(r!);
  }
  assert.equal(seen.size, ACTIVE_DAY_RULES.length);
  for (const previous of ACTIVE_DAY_RULES) {
    for (let i = 0; i < 10; i++) {
      assert.notEqual(resolveDayRule('surprise', 'last_plane_ffa', previous, () => i / 10), previous);
    }
  }
  for (let i = 0; i < 20; i++) assert.notEqual(resolveDayRule('surprise', 'ring_race', null, () => i / 20), 'missiles');
});

test('chat en folie: the cat crosses again and again, both ways, and nothing else happens', () => {
  const room = MAPS.desk;
  const crazy = mapForDayRule(room, 'crazy_cat');
  assert.notEqual(crazy, room);
  assert.equal(mapForDayRule(room, 'crazy_cat'), crazy, 'same variant each time');
  assert.equal(mapForDayRule(room, 'glass'), room);
  assert.equal(mapForDayRule(room, null), room);
  assert.equal(crazy.colliders, room.colliders);

  let catTime = 0;
  let normalCat = 0;
  const directions = new Set<number>(); // headings seen
  const kinds = new Set<string>();
  for (let t = 0; t < 600; t += 0.25) {
    const ev = getRoomEvent(crazy, t);
    if (ev) kinds.add(ev.kind);
    if (ev?.kind === 'cat') {
      catTime += 0.25;
      const pose = getCatPose(crazy, t)!;
      directions.add(Math.round(pose.yaw * 100));
    }
    if (getRoomEvent(room, t)?.kind === 'cat') normalCat += 0.25;
  }
  assert.deepEqual([...kinds], ['cat']);
  // Present more than half the time (one crossing of 10 s every CRAZY_CAT_PERIOD), far more than usual
  assert.ok(catTime > 600 * (10 / CRAZY_CAT_PERIOD) * 0.9, `cat ${catTime}s`);
  assert.ok(catTime > normalCat * 4, `${catTime} vs ${normalCat}`);
  assert.equal(directions.size, 2, 'one way, then the other');

  // The cat is an obstacle while it crosses
  let blocked = false;
  for (let t = 10; t < 60 && !blocked; t += 0.5) blocked = getEventColliders(crazy, t).length > 0;
  assert.ok(blocked);
});

function flight(map = MAPS.desk, steps = 30, input: Partial<PlayerInputState> = {}): PlaneSimState {
  const [qx, qy, qz, qw] = quatFromYaw(0);
  const sim: PlaneSimState = {
    x: 0, y: 200, z: 60, qx, qy, qz, qw, speed: 95, hp: 100, maxHp: 100, boost: 100, heat: 0, overheated: false,
    barrelRollTimer: 0, barrelRollCooldown: 0, barrelRollDir: 0, invulnTimer: 0, outOfBoundsTimer: 0, alive: true,
    lives: 3, respawnTimer: 0, fireCooldown: 0, secondaryCooldown: 0, hitFlashTimer: 0, collideCooldown: 0,
    secondaryPowerUp: null, secondaryUses: 0, shieldTimer: 0, shieldHp: 0, turboTimer: 0, glueTimer: 0, magnetTimer: 0,
  };
  const inp: PlayerInputState = {
    seq: 1, dt: 1 / 30, aimX: 0, aimY: 0, throttle: 0, roll: 0, boost: false, fire: false, useSecondary: false, barrelRollDir: 0,
    ...input,
  };
  for (let i = 0; i < steps; i++) stepPlanePhysics(sim, inp, PLANE_ARCHETYPES.plastic_jet, map, i / 30);
  return sim;
}

test('six more règles du jour: moon, mini planes, endless turbo, surprise plane, fans, magnets', () => {
  // Each one plays where it fits (no magnets where nobody shoots, own planes in Contagion and Survie)
  assert.equal(resolveDayRule('moon', 'ring_race'), 'moon');
  assert.equal(resolveDayRule('magnets', 'ring_race'), null);
  assert.equal(resolveDayRule('random_plane', 'contagion'), null);
  assert.equal(resolveDayRule('random_plane', 'survival'), null);
  assert.equal(resolveDayRule('random_plane', 'last_plane_teams'), 'random_plane');

  // The physics reads the room's flags (same flags in the client's prediction)
  const room = MAPS.desk;
  assert.equal(mapForDayRule(room, 'moon'), mapForDayRule(room, 'moon'), 'cached variant');
  assert.equal(mapForDayRule(room, 'glass'), room);
  assert.ok(mapForDayRule(room, 'mini').miniPlanes);

  // Endless turbo: the gauge stays full while boosting
  assert.ok(flight(room, 60, { boost: true }).boost < 50);
  assert.equal(flight(mapForDayRule(room, 'infinite_turbo'), 60, { boost: true }).boost, 100);

  // Moon: level flight drifts up, a dive is slower
  assert.ok(flight(mapForDayRule(room, 'moon')).y > flight(room).y + 3);
  const dive = flight(room, 20, { aimY: -1 });
  const moonDive = flight(mapForDayRule(room, 'moon'), 20, { aimY: -1 });
  assert.ok(200 - moonDive.y < (200 - dive.y) * 0.8);

  // Mini planes: half the hitbox
  assert.equal(planeHitboxRadius('plastic_jet', 'mini'), PLANE_ARCHETYPES.plastic_jet.hitboxRadius * MINI_PLANE_SCALE);
  assert.equal(planeHitboxRadius('plastic_jet', null), PLANE_ARCHETYPES.plastic_jet.hitboxRadius);

  // Surprise plane: always another plane of the hangar
  for (let i = 0; i < 12; i++) {
    const p = surprisePlane('plastic_jet', () => i / 12);
    assert.notEqual(p, 'plastic_jet');
    assert.ok(PLANE_ORDER.includes(p));
  }
});
