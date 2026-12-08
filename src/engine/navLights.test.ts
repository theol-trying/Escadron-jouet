import test from 'node:test';
import assert from 'node:assert/strict';
import { PLANE_ARCHETYPES } from '../../shared/planes';
import { NAV_GREEN, NAV_LIGHTS, NAV_RED, NAV_WHITE, navLightGlows, strobeOn, strobePhase } from './navLights';

const FLYABLE = ['plastic_jet', 'windup_biplane', 'foam_glider', 'diecast_bomber', 'toy_helicopter', 'paper_plane'] as const;

test('nav lights: every plane a pilot can fly has them, at its wingtips and tail', () => {
  for (const id of FLYABLE) {
    const m = NAV_LIGHTS[id];
    assert.ok(m, id);
    assert.ok(m.tip[0] > 0 && m.tip[0] <= PLANE_ARCHETYPES[id].wingspan / 2 + 0.3, `${id}: wingtip within the span`);
    assert.ok(m.tail[2] > 2, `${id}: strobe at the back`);
  }
});

test('nav lights: red on the left, green on the right (nose toward -Z, left = -X)', () => {
  const glows = navLightGlows('plastic_jet', 0.5, 0, 0);
  const red = glows.find((g) => g.hex === NAV_RED);
  const green = glows.find((g) => g.hex === NAV_GREEN);
  assert.ok(red && green);
  assert.ok(red.x < 0 && green.x > 0);
  assert.equal(red.y, green.y);
});

test('nav lights: brighter and bigger in a blackout', () => {
  const day = navLightGlows('foam_glider', 0.5, 0, 0);
  const dark = navLightGlows('foam_glider', 0.5, 0, 1);
  assert.ok(dark.length > day.length, 'a halo is added in the dark');
  const dayRed = day.find((g) => g.hex === NAV_RED)!;
  const darkRed = dark.find((g) => g.hex === NAV_RED)!;
  assert.ok(darkRed.size > dayRed.size && darkRed.intensity > dayRed.intensity);
});

test('nav lights: the tail strobe flashes twice, then rests; pilots are out of step', () => {
  assert.equal(strobeOn(0.03, 0), true);
  assert.equal(strobeOn(0.1, 0), false);
  assert.equal(strobeOn(0.2, 0), true);
  assert.equal(strobeOn(0.8, 0), false);
  assert.equal(strobeOn(1.3 + 0.03, 0), true, 'repeats');
  let lit = 0;
  for (let t = 0; t < 13; t += 0.01) if (strobeOn(t, 0)) lit++;
  assert.ok(lit > 50 && lit < 180, 'lit about a tenth of the time');
  const strobes = navLightGlows('paper_plane', 0.03, 0, 0).filter((g) => g.hex === NAV_WHITE);
  assert.equal(strobes.length, 1);
  assert.notEqual(strobePhase('alice'), strobePhase('bob'));
  assert.ok(strobePhase('x') >= 0 && strobePhase('x') < 1.3);
});

test('nav lights: survival enemies have none', () => {
  assert.deepEqual(navLightGlows('fly', 0, 0, 1), []);
  assert.deepEqual(navLightGlows('drone', 0, 0, 1), []);
});
