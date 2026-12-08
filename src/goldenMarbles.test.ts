import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveSphereVsCollider } from '../shared/flightPhysics';
import { MAPS, MAP_ORDER } from '../shared/maps/index';
import { moverSweepColliders } from '../shared/maps/movers';
import { GOLDEN_MARBLES, MARBLE_TOTAL, isMarbleId, marbleId, marblePosition, touchedMarbles } from './goldenMarbles';

test('golden marbles: three per room, inside the room and clear of every obstacle', () => {
  assert.equal(MARBLE_TOTAL, MAP_ORDER.length * 3);
  for (const id of MAP_ORDER) {
    const map = MAPS[id];
    const s = map.arenaScale ?? 1;
    const obstacles = [...map.colliders, ...moverSweepColliders(map)];
    GOLDEN_MARBLES[id].forEach((_, i) => {
      const p = marblePosition(map, i)!;
      const sb = map.softBounds;
      assert.ok(p.x > sb.minX && p.x < sb.maxX && p.y > sb.minY && p.y < sb.maxY && p.z > sb.minZ && p.z < sb.maxZ, `${id} ${i} in the room`);
      for (const c of obstacles) assert.equal(resolveSphereVsCollider(p.x, p.y, p.z, 10 * s, c, 0), null, `${id} ${i} clear of ${c.id}`);
    });
  }
});

test('golden marbles: picked up by flying through, once', () => {
  const map = MAPS.kitchen;
  const p = marblePosition(map, 1)!;
  assert.deepEqual(touchedMarbles(map, p.x + 4, p.y, p.z, new Set()), [marbleId('kitchen', 1)]);
  assert.deepEqual(touchedMarbles(map, p.x + 4, p.y, p.z, new Set([marbleId('kitchen', 1)])), []);
  assert.deepEqual(touchedMarbles(map, p.x + 60, p.y, p.z, new Set()), []);
  assert.ok(isMarbleId('garage:2') && !isMarbleId('garage:3') && !isMarbleId('cave:0') && !isMarbleId(5));
});
