import test from 'node:test';
import assert from 'node:assert/strict';
import { MAPS } from '../../shared/maps/index';
import { surfaceBelow } from './planeShadows';

test('plane shadow: lands on the furniture right below, else on the floor; what is above does not count', () => {
  const desk = MAPS.desk;
  const s = desk.arenaScale ?? 1;
  // Above the middle of the desk top (design y 76)
  const onDesk = surfaceBelow(desk.colliders, -120 * s, 140 * s, -60 * s);
  assert.ok(Math.abs(onDesk - 76 * s) < 1e-6, `desk top (${onDesk})`);
  // Under the desk top (between its legs): the floor, not the top above
  assert.equal(surfaceBelow(desk.colliders, -120 * s, 40 * s, -60 * s), 0);
  // A sphere seen from above: its top under the centre
  const ball = { id: 'b', kind: 'sphere' as const, tier: 'static' as const, x: 0, y: 10, z: 0, radius: 5 };
  assert.equal(surfaceBelow([ball], 0, 50, 0), 15);
  assert.equal(surfaceBelow([ball], 6, 50, 0), 0, 'beside it: the floor');
});
