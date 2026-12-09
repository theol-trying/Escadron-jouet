import test from 'node:test';
import assert from 'node:assert/strict';
import { christmasActive, christmasOverride, isChristmasSeason } from './season';

test('season: Christmas decor from 1 December to 6 January, forced by ?noel=', () => {
  assert.equal(isChristmasSeason(new Date(2026, 10, 30, 23, 59)), false, '30 November');
  assert.equal(isChristmasSeason(new Date(2026, 11, 1, 0, 0)), true, '1 December');
  assert.equal(isChristmasSeason(new Date(2026, 11, 25)), true);
  assert.equal(isChristmasSeason(new Date(2027, 0, 6, 23, 59)), true, 'Epiphany');
  assert.equal(isChristmasSeason(new Date(2027, 0, 7)), false, '7 January');
  assert.equal(isChristmasSeason(new Date(2027, 6, 14)), false);

  assert.equal(christmasOverride('?noel=1'), true);
  assert.equal(christmasOverride('?salon=ABCDE&noel=0'), false);
  assert.equal(christmasOverride(''), null);
  assert.equal(christmasActive(new Date(2027, 6, 14), '?noel=1'), true);
  assert.equal(christmasActive(new Date(2026, 11, 9), '?noel=0'), false);
  assert.equal(christmasActive(new Date(2026, 11, 9), ''), true);
});
