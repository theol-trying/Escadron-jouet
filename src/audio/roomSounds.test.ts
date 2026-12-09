import test from 'node:test';
import assert from 'node:assert/strict';
import { MAP_ORDER, MAPS } from '../../shared/maps/index';
import { getCatPose } from '../../shared/roomEvents';
import { mobileChimeSpot, roomAmbience, roomEmitters } from './roomSounds';

const kinds = (mapId: keyof typeof MAPS, t = 1) => roomEmitters(MAPS[mapId], t).map((e) => e.kind);

test('room sounds: every room has its own background', () => {
  for (const id of MAP_ORDER) assert.ok(roomAmbience(id), id);
  assert.equal(roomAmbience('garden').bed, 'garden');
  assert.ok(roomAmbience('garden').birds > roomAmbience('desk').birds, 'birds outside');
  assert.ok(roomAmbience('bathroom').drips > 0 && roomAmbience('attic').creaks > 0 && roomAmbience('garage').cars > 0);
  assert.equal(roomAmbience('desk').tick, true);
});

test('room sounds: the noisy furniture is heard from where it stands', () => {
  assert.deepEqual(new Set(kinds('kitchen')), new Set(['fridge', 'stove', 'blender', 'toaster']));
  assert.ok(kinds('garden').includes('swing'), 'the swing creaks');
  assert.ok(kinds('desk').includes('fan'));
  assert.deepEqual(new Set(kinds('bathroom')), new Set(['washer', 'steam', 'toilet']));
  assert.ok(kinds('garden').filter((k) => k === 'sprinkler').length === 1, 'one sprinkler for both jets');
  assert.equal(kinds('garage').filter((k) => k === 'neon').length, 2);
  // Living room: the cartoon on the television, the crackling fire, the draught from the windows
  assert.deepEqual(new Set(kinds('living_room')), new Set(['tv', 'hearth', 'gust']));
  const fridge = roomEmitters(MAPS.kitchen, 0).find((e) => e.kind === 'fridge')!;
  const s = MAPS.kitchen.arenaScale ?? 1;
  assert.ok(fridge.x > 158 * s && fridge.x < 244 * s, 'at the fridge (gameplay units)');
});

test('room sounds: the toy train chugs where it is, gusts come and go, the cat purrs while it walks', () => {
  const a = roomEmitters(MAPS.bedroom, 1).find((e) => e.kind === 'train')!;
  const b = roomEmitters(MAPS.bedroom, 3).find((e) => e.kind === 'train')!;
  assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 20, 'the sound follows the engine');
  assert.ok(a.rate > 1 && a.rate < 8, 'a few chugs per second');
  const levels = Array.from({ length: 40 }, (_, i) => roomEmitters(MAPS.garage, i * 0.5).find((e) => e.kind === 'gust')!.level);
  assert.ok(Math.min(...levels) < 0.45 && Math.max(...levels) > 0.9, 'gusts rise and fall');
  let catTime = -1;
  for (let t = 70; t < 2000 && catTime < 0; t += 0.5) if ((getCatPose(MAPS.kitchen, t)?.presence ?? 0) > 0.9) catTime = t;
  assert.ok(catTime > 0);
  assert.ok(kinds('kitchen', catTime).includes('purr'));
  assert.ok(!kinds('kitchen', 1).includes('purr'), 'no cat, no purr');
  assert.ok(mobileChimeSpot(MAPS.bedroom) && !mobileChimeSpot(MAPS.desk));
});
