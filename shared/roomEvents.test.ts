import test from 'node:test';
import assert from 'node:assert/strict';
import { quatFromYaw, stepPlanePhysics } from './flightPhysics';
import { MAPS } from './maps/index';
import { PLANE_ARCHETYPES } from './planes';
import {
  BAT_COUNT,
  CAT_SWIPE_DURATION,
  CAT_SWIPE_PERIOD,
  FLUSH_CENTER,
  ROOM_EVENT_PERIOD,
  ROOM_SPECIAL_EVENT,
  getBats,
  getCarPose,
  getCatPaw,
  getCatPose,
  getEventColliders,
  getEventPush,
  getGarageDoorOpening,
  getRoomEvent,
  getWindGate,
  type RoomEventKind,
} from './roomEvents';
import type { PlaneSimState } from './types';

/** First moment (scanning) where a given event kind is active on a map */
function findEvent(mapId: keyof typeof MAPS, kind: RoomEventKind): number | null {
  for (let t = 0; t < ROOM_EVENT_PERIOD * 30; t += 0.5) {
    const ev = getRoomEvent(MAPS[mapId], t);
    if (ev?.kind === kind && ev.progress > 0.45 && ev.progress < 0.55) return t;
  }
  return null;
}

test('room events: quiet at first, then deterministic cats and blackouts', () => {
  for (let t = 0; t < ROOM_EVENT_PERIOD; t += 1) assert.equal(getRoomEvent(MAPS.desk, t), null);
  const catAt = findEvent('desk', 'cat');
  const blackoutAt = findEvent('desk', 'blackout');
  assert.ok(catAt !== null, 'a cat walks by sometimes');
  assert.ok(blackoutAt !== null, 'the lights go out sometimes');
  assert.deepEqual(getRoomEvent(MAPS.desk, catAt!), getRoomEvent(MAPS.desk, catAt!), 'same clock → same event');
  assert.equal(getEventColliders(MAPS.desk, blackoutAt!).length, 0, 'a blackout adds no obstacle');
});

test('the walking cat is a solid obstacle that bumps planes', () => {
  const t = findEvent('kitchen', 'cat');
  assert.ok(t !== null);
  const pose = getCatPose(MAPS.kitchen, t!);
  assert.ok(pose);
  const [col] = getEventColliders(MAPS.kitchen, t!);
  assert.equal(col.kind, 'capsule');
  const [qx, qy, qz, qw] = quatFromYaw(0);
  const arch = PLANE_ARCHETYPES.plastic_jet;
  const sim: PlaneSimState = {
    x: pose!.x, y: col.kind === 'capsule' ? col.ay : 0, z: pose!.z, qx, qy, qz, qw,
    speed: arch.cruiseSpeed, hp: 100, maxHp: 100, boost: 100, heat: 0, overheated: false,
    barrelRollTimer: 0, barrelRollCooldown: 0, barrelRollDir: 0, invulnTimer: 0, outOfBoundsTimer: 0,
    alive: true, lives: 3, respawnTimer: 0, fireCooldown: 0, secondaryCooldown: 0, hitFlashTimer: 0,
    collideCooldown: 0, secondaryPowerUp: null, secondaryUses: 0, shieldTimer: 0, shieldHp: 0,
    turboTimer: 0, glueTimer: 0, magnetTimer: 0,
  };
  const res = stepPlanePhysics(
    sim,
    { seq: 1, dt: 1 / 30, aimX: 0, aimY: 0, throttle: 0, roll: 0, boost: false, fire: false, useSecondary: false, barrelRollDir: 0 },
    arch,
    MAPS.kitchen,
    t!
  );
  assert.equal(res.collidedColliderId, 'event_cat');
  assert.ok(res.collisionDamage > 0);
});

test('the cat swats at planes: a paw strikes every 1.6 s, left then right, and is an obstacle meanwhile', () => {
  const map = MAPS.kitchen;
  const mid = findEvent('kitchen', 'cat');
  assert.ok(mid !== null);
  // Walk through the whole cat event and record the swats
  const ev = getRoomEvent(map, mid!)!;
  const start = mid! - ev.progress * ev.duration;
  const sides: number[] = [];
  let lastSwat = -1;
  let highest = 0;
  for (let t = start; t < start + ev.duration; t += 0.02) {
    const paw = getCatPaw(map, t);
    const cols = getEventColliders(map, t);
    const pawCol = cols.find((c) => c.id === 'event_cat_paw');
    assert.equal(!!pawCol, !!paw?.striking, 'the paw is solid exactly while it strikes');
    if (!paw) continue;
    const swat = Math.floor((t - start) / CAT_SWIPE_PERIOD);
    if (swat !== lastSwat) {
      sides.push(paw.side);
      lastSwat = swat;
    }
    highest = Math.max(highest, paw.y);
    assert.deepEqual(getCatPaw(map, t), paw, 'same clock → same paw');
  }
  assert.ok(sides.length >= 4, 'several swats during the walk');
  for (let i = 1; i < sides.length; i++) assert.equal(sides[i], -sides[i - 1], 'left, right, left…');
  const s = map.arenaScale ?? 1;
  assert.ok(highest > 65 * s, 'it reaches up to where planes fly low');
  assert.ok(CAT_SWIPE_DURATION < CAT_SWIPE_PERIOD);
});

test('each room with an event of its own gets it, the others never do', () => {
  for (const id of Object.keys(MAPS) as Array<keyof typeof MAPS>) {
    const own = ROOM_SPECIAL_EVENT[id];
    for (const kind of ['flush', 'rain', 'bats', 'car'] as const) {
      const at = findEvent(id, kind);
      if (kind === own) assert.ok(at !== null, `${id}: ${kind} happens`);
      else assert.equal(at, null, `${id}: never ${kind}`);
    }
  }
  assert.ok(findEvent('bathroom', 'cat') !== null, 'the cat still comes by');
});

test('the flush sucks planes toward the bowl, only near it and only while it flushes', () => {
  const map = MAPS.bathroom;
  const s = map.arenaScale ?? 1;
  const t = findEvent('bathroom', 'flush')!;
  const bowl = { x: FLUSH_CENTER.x * s, y: FLUSH_CENTER.y * s, z: FLUSH_CENTER.z * s };
  const near = { x: bowl.x - 60 * s, y: bowl.y + 40 * s, z: bowl.z };
  const push = getEventPush(map, t, near.x, near.y, near.z);
  assert.ok(push, 'pulled when close');
  assert.ok(push!.x > 0 && push!.y < 0, 'toward the bowl (and down into it)');
  assert.equal(getEventPush(map, t, -200 * s, 120 * s, -150 * s), null, 'nothing across the room');
  assert.equal(getEventPush(map, 30, near.x, near.y, near.z), null, 'nothing before any event');
  // A plane flying straight by is dragged toward the bowl
  const arch = PLANE_ARCHETYPES.plastic_jet;
  const sim = plane(near.x, near.y, near.z, Math.PI, arch.cruiseSpeed);
  const free = plane(near.x, near.y, near.z, Math.PI, arch.cruiseSpeed);
  const input = { seq: 1, dt: 1 / 30, aimX: 0, aimY: 0, throttle: 0, roll: 0, boost: false, fire: false, useSecondary: false, barrelRollDir: 0 as const };
  for (let i = 0; i < 15; i++) {
    stepPlanePhysics(sim, input, arch, map, t + i / 30);
    stepPlanePhysics(free, input, arch, map, 30 + i / 30);
  }
  const d = (p: PlaneSimState) => Math.hypot(p.x - bowl.x, p.y - bowl.y, p.z - bowl.z);
  assert.ok(d(sim) < d(free) - 2, 'closer to the bowl than without the flush');
});

test('the garden shower presses every plane down', () => {
  const map = MAPS.garden;
  const t = findEvent('garden', 'rain')!;
  const push = getEventPush(map, t, 0, 150, 0)!;
  assert.ok(push.y < 0 && push.x > 0);
  assert.equal(getEventColliders(map, t).length, 0, 'rain is not an obstacle');
});

test('bats leave the vent, flit under the roof as obstacles, and go back', () => {
  const map = MAPS.attic;
  const s = map.arenaScale ?? 1;
  const t = findEvent('attic', 'bats')!;
  const bats = getBats(map, t);
  assert.equal(bats.length, BAT_COUNT);
  const cols = getEventColliders(map, t);
  assert.equal(cols.length, BAT_COUNT);
  for (const b of bats) {
    assert.ok(b.y > 90 * s && b.y < 160 * s, 'under the roof, above the furniture');
    assert.ok(Math.abs(b.x) < 250 * s && Math.abs(b.z) < 185 * s);
  }
  const ev = getRoomEvent(map, t)!;
  const start = t - ev.progress * ev.duration;
  const first = getBats(map, start + 0.01);
  assert.ok(first.every((b) => b.x < -200 * s), 'they all start at the vent');
  assert.deepEqual(getBats(map, t), bats, 'same clock → same bats');
});

test('the car rolls the door up, drives in, parks, and backs out', () => {
  const map = MAPS.garage;
  const s = map.arenaScale ?? 1;
  const mid = findEvent('garage', 'car')!;
  const ev = getRoomEvent(map, mid)!;
  const start = mid - ev.progress * ev.duration;
  const at = (p: number) => start + p * ev.duration;
  assert.equal(getGarageDoorOpening(map, 10), 0.5, 'half open most of the time');
  assert.ok(getGarageDoorOpening(map, 30) < 0.1, 'closed now and then');
  assert.equal(getGarageDoorOpening(map, 47), 1, 'wide open now and then');
  assert.ok(getWindGate(map, 30) < 0.2 && getWindGate(map, 47) > 1.4, 'the gusts follow the door');
  assert.equal(getWindGate(MAPS.desk, 30), 1);
  assert.equal(getGarageDoorOpening(map, at(0.5)), 1, 'fully up for the car');
  assert.equal(getEventColliders(map, at(0.05)).length, 0, 'still in the street');
  const parked = getCarPose(map, at(0.5))!;
  assert.equal(parked.moving, 0);
  assert.ok(parked.frontZ < 0 && parked.frontZ > -40 * s, 'nose past the middle of the garage');
  const cols = getEventColliders(map, at(0.5));
  assert.ok(cols.some((c) => c.id === 'event_car_cabin'));
  assert.equal(getCarPose(map, at(0.2))!.moving, 1);
  assert.equal(getCarPose(map, at(0.8))!.moving, -1);
  assert.equal(getEventColliders(map, at(0.97)).length, 0, 'gone again');
  // Nothing else in the garage is crushed by the parked car
  const car = cols.find((c) => c.id === 'event_car_hood')!;
  assert.equal(car.kind, 'box');
  for (const c of map.colliders) {
    if (c.kind !== 'box' || car.kind !== 'box') continue;
    const overlap = c.minX < car.maxX && c.maxX > car.minX && c.minY < car.maxY && c.maxY > car.minY && c.minZ < car.maxZ && c.maxZ > car.minZ;
    assert.ok(!overlap || c.minZ > 180 * s, `the car misses ${c.id}`);
  }
});

function plane(x: number, y: number, z: number, yaw: number, speed: number): PlaneSimState {
  const [qx, qy, qz, qw] = quatFromYaw(yaw);
  return {
    x, y, z, qx, qy, qz, qw,
    speed, hp: 100, maxHp: 100, boost: 100, heat: 0, overheated: false,
    barrelRollTimer: 0, barrelRollCooldown: 0, barrelRollDir: 0, invulnTimer: 0, outOfBoundsTimer: 0,
    alive: true, lives: 3, respawnTimer: 0, fireCooldown: 0, secondaryCooldown: 0, hitFlashTimer: 0,
    collideCooldown: 0, secondaryPowerUp: null, secondaryUses: 0, shieldTimer: 0, shieldHp: 0,
    turboTimer: 0, glueTimer: 0, magnetTimer: 0,
  };
}
