import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { MAX_EXTRAPOLATION_MS, interpolateRemote } from './planeVisuals';
import type { ActivePlaneVisual } from './engineTypes';
import type { SnapshotPlane } from '../../shared/types';

function sample(time: number, x: number, alive = true) {
  return { time, data: { x, y: 100, z: 0, qx: 0, qy: 0, qz: 0, qw: 1, alive } as SnapshotPlane };
}

test('remote planes: between two updates, then carried a little past the last one when the next is late', () => {
  const pv = { buffer: [sample(0, 0), sample(50, 10)], interpPos: new THREE.Vector3(), interpQuat: new THREE.Quaternion() };
  const view = pv as unknown as ActivePlaneVisual;
  interpolateRemote(view, 25);
  assert.equal(pv.interpPos.x, 5);
  interpolateRemote(view, 75);
  assert.equal(pv.interpPos.x, 15, 'keeps going at its speed instead of stopping');
  interpolateRemote(view, 50 + 500);
  assert.equal(pv.interpPos.x, 10 + (10 * MAX_EXTRAPOLATION_MS) / 50, 'not further than the limit');
  // Not across a respawn
  pv.buffer = [sample(0, 0, false), sample(50, 10)];
  interpolateRemote(view, 75);
  assert.equal(pv.interpPos.x, 10);
});
