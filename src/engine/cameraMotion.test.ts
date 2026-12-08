import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  bankForCamera,
  KICK_DEG,
  killPunchDeg,
  leadForTurn,
  MAX_LEAD,
  MAX_TILT,
  PUNCH_DEG,
  tiltForBank,
  turboKickDeg,
} from './cameraMotion';

const deg = (d: number) => (d * Math.PI) / 180;

/** Bank read from a plane rolled by `rollDeg` (right wing down = +) after pitching by `pitchDeg`. */
function bankOf(rollDeg: number, pitchDeg = 0): number {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(deg(pitchDeg), 0, deg(-rollDeg), 'YXZ'));
  const right = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
  return bankForCamera(right.y, up.y);
}

test('camera bank: level is 0, right wing down is positive, left wing down negative', () => {
  assert.ok(Math.abs(bankOf(0)) < 1e-9);
  assert.ok(Math.abs(bankOf(30) - deg(30)) < 1e-6);
  assert.ok(Math.abs(bankOf(-45) + deg(45)) < 1e-6);
  assert.ok(Math.abs(bankOf(20, 35) - deg(20)) < 0.05, 'climbing does not change the reading much');
});

test('camera bank: upside down reads as level, so loops and rolls never flip the view', () => {
  assert.ok(Math.abs(bankOf(180)) < 1e-6);
  assert.ok(Math.abs(bankOf(0, 180)) < 1e-6, 'top of a loop');
  // A full barrel roll moves smoothly (no jump between two close angles)
  let prev = bankOf(0);
  for (let r = 5; r <= 360; r += 5) {
    const b = bankOf(r);
    assert.ok(Math.abs(b - prev) < deg(12), `no jump at ${r}°`);
    prev = b;
  }
});

test('camera tilt: a share of the bank, capped', () => {
  assert.ok(Math.abs(tiltForBank(deg(30)) - deg(9)) < 1e-9);
  assert.equal(tiltForBank(deg(90)), MAX_TILT);
  assert.equal(tiltForBank(-deg(90)), -MAX_TILT);
  assert.ok(MAX_TILT <= deg(25));
});

test('look-ahead: into the turn, vertical half as much, capped', () => {
  const right = leadForTurn(1, 0);
  assert.ok(right.x > 0 && right.y === 0);
  const left = leadForTurn(-1, 0);
  assert.ok(left.x < 0);
  const hard = leadForTurn(50, 50);
  assert.equal(hard.x, MAX_LEAD);
  assert.equal(hard.y, MAX_LEAD / 2);
  assert.ok(leadForTurn(0, 1).y < leadForTurn(1, 0).x);
});

test('kill punch: narrows quickly to the full punch, then settles back to 0', () => {
  assert.equal(killPunchDeg(-1), 0);
  assert.equal(killPunchDeg(0), 0);
  assert.ok(Math.abs(killPunchDeg(0.08) - PUNCH_DEG) < 1e-9);
  assert.ok(killPunchDeg(0.2) < PUNCH_DEG && killPunchDeg(0.2) > 0);
  assert.equal(killPunchDeg(2), 0);
  assert.equal(killPunchDeg(Number.NaN), 0);
});

test('turbo kick: widens at once, then fades', () => {
  assert.ok(Math.abs(turboKickDeg(0.05) - KICK_DEG) < 1e-9);
  assert.ok(turboKickDeg(0.3) < KICK_DEG / 2);
  assert.equal(turboKickDeg(3), 0);
  assert.equal(turboKickDeg(Infinity), 0);
});
