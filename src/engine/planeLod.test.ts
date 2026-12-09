import test from 'node:test';
import assert from 'node:assert/strict';
import { LOD_FAR, LOD_NEAR, applyPlaneLod, nextLodFar, type PlaneLodParts } from './planeLod';

test('plane detail: far planes drop outlines and shadows, with a gap so they do not flicker at the limit', () => {
  assert.equal(nextLodFar(false, LOD_FAR - 1), false);
  assert.equal(nextLodFar(false, LOD_FAR + 1), true);
  assert.equal(nextLodFar(true, (LOD_FAR + LOD_NEAR) / 2), true, 'between the limits: stays far');
  assert.equal(nextLodFar(true, LOD_NEAR - 1), false);
  const outline = { visible: true };
  const caster = { castShadow: true };
  const parts = { outlines: [outline], casters: [caster], far: false } as unknown as PlaneLodParts;
  applyPlaneLod(parts, LOD_FAR + 20);
  assert.deepEqual([outline.visible, caster.castShadow, parts.far], [false, false, true]);
  applyPlaneLod(parts, LOD_NEAR - 20);
  assert.deepEqual([outline.visible, caster.castShadow, parts.far], [true, true, false]);
});
