import test from 'node:test';
import assert from 'node:assert/strict';
import { DIRECTOR_MAX_HOLD, DIRECTOR_MIN_HOLD, DIRECTOR_SHOT_EVERY, Director, interestScore } from './director';

const calm = (id: string) => ({ id, hpRatio: 1, nearestFoeDist: 400, sinceAction: Infinity });

test('director: a dogfight, a fresh hit or a plane in danger is worth more than a quiet flight', () => {
  assert.ok(interestScore({ ...calm('a'), nearestFoeDist: 40 }) > interestScore(calm('b')));
  assert.ok(interestScore({ ...calm('a'), sinceAction: 0.3 }) > interestScore({ ...calm('b'), sinceAction: 6 }));
  assert.ok(interestScore({ ...calm('a'), hpRatio: 0.1, nearestFoeDist: 90 }) > interestScore({ ...calm('b'), nearestFoeDist: 90 }));
  assert.equal(interestScore({ ...calm('a'), nearestFoeDist: Infinity }), 0);
});

test('director: keeps a pilot long enough, cuts to a better one, changes angle, never sticks forever', () => {
  const d = new Director();
  let pick = d.update([calm('a'), { ...calm('b'), nearestFoeDist: 30 }], 0);
  assert.equal(pick.targetId, 'b', 'the duel first');
  assert.equal(pick.shot, 'chase', 'a new pilot starts behind it');

  // Something better happens elsewhere right away: held until the minimum hold
  const hot = [{ ...calm('a'), sinceAction: 0, nearestFoeDist: 20 }, { ...calm('b'), nearestFoeDist: 200 }];
  pick = d.update(hot, DIRECTOR_MIN_HOLD - 0.5);
  assert.equal(pick.targetId, 'b');
  pick = d.update(hot, DIRECTOR_MIN_HOLD + 0.1);
  assert.equal(pick.targetId, 'a', 'cut once held long enough');

  // Same pilot: the angle changes every few seconds
  const t = DIRECTOR_MIN_HOLD + 0.1;
  const shots = new Set<string>();
  for (let i = 1; i <= 6; i++) shots.add(d.update(hot, t + i * DIRECTOR_SHOT_EVERY).shot);
  assert.ok(shots.size >= 3, `several angles (${[...shots].join(', ')})`);

  // The watched pilot falls: straight to its killer, even if another one looks busier
  pick = d.update([{ ...calm('c'), nearestFoeDist: 10, sinceAction: 0 }, calm('b')], t + 7 * DIRECTOR_SHOT_EVERY, 'b');
  assert.equal(pick.targetId, 'b');
  assert.equal(pick.shot, 'chase');

  // Even a slightly better pilot gets the screen after the max hold
  const d2 = new Director();
  d2.update([{ ...calm('x'), nearestFoeDist: 100 }, { ...calm('y'), nearestFoeDist: 110 }], 0);
  const later = d2.update([{ ...calm('x'), nearestFoeDist: 110 }, { ...calm('y'), nearestFoeDist: 100 }], DIRECTOR_MAX_HOLD + 0.1);
  assert.equal(later.targetId, 'y');
  assert.equal(new Director().update([], 0).targetId, null);
});
