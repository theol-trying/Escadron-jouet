import test from 'node:test';
import assert from 'node:assert/strict';
import { PLANE_ARCHETYPES } from '../../shared/planes';
import { POWERUP_ORDER } from '../../shared/powerups';
import { ITEM_MOUNTS, itemLayout, loadedPylons } from './heldItems';

test('held items: every plane a pilot can fly has its mounts, inside its wingspan', () => {
  for (const id of ['plastic_jet', 'windup_biplane', 'foam_glider', 'diecast_bomber', 'toy_helicopter', 'paper_plane'] as const) {
    const m = ITEM_MOUNTS[id];
    assert.ok(m, `${id} has mounts`);
    assert.ok(m.wing[0] > 0 && m.wing[0] < PLANE_ARCHETYPES[id].wingspan / 2, `${id}: pylon under the wing`);
    assert.ok(m.wing[1] < m.wingBottom, `${id}: item hangs below the wing`);
    assert.ok(m.belly[1] < m.bodyBottom, `${id}: belly item below the fuselage`);
  }
});

test('held items: weapons thrown several times hang under the wings, the others under the belly', () => {
  assert.equal(itemLayout('rubber_missile'), 'wings');
  assert.equal(itemLayout('firecracker'), 'wings');
  assert.equal(itemLayout('glue_mine'), 'wings');
  for (const id of POWERUP_ORDER) {
    if (!['rubber_missile', 'firecracker', 'glue_mine'].includes(id)) assert.equal(itemLayout(id), 'belly');
  }
});

test('held items: one per use left, the right one leaves first', () => {
  assert.deepEqual(loadedPylons(2), { left: true, right: true });
  assert.deepEqual(loadedPylons(1), { left: true, right: false });
  assert.deepEqual(loadedPylons(0), { left: false, right: false });
});
