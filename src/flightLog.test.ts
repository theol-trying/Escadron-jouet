import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CHALLENGE_POOL,
  DAILY_CHALLENGES,
  LOG_HISTORY,
  challengeGain,
  dailyChallenges,
  dayKey,
  emptyFlightLog,
  recordMatchInLog,
  rollDay,
  type MatchResult,
} from './flightLog';

const match = (over: Partial<MatchResult> = {}): MatchResult => ({
  mode: 'last_plane_ffa',
  mapId: 'desk',
  kills: 0,
  deaths: 1,
  crashes: 1,
  pickups: 0,
  propsBroken: 0,
  roundWins: 0,
  score: 100,
  won: false,
  rank: 4,
  pilots: 6,
  ...over,
});

test('flight log: three challenges a day, the same for everyone, never two of a kind, they change', () => {
  const seen = new Set<string>();
  for (let d = 1; d <= 28; d++) {
    const day = dayKey(new Date(2026, 11, d));
    const list = dailyChallenges(day);
    assert.equal(list.length, DAILY_CHALLENGES);
    assert.equal(new Set(list.map((c) => c.kind)).size, DAILY_CHALLENGES, day);
    assert.deepEqual(dailyChallenges(day), list, 'deterministic');
    seen.add(list.map((c) => c.id).join(','));
  }
  assert.ok(seen.size > 20, 'different from day to day');
  assert.equal(dayKey(new Date(2026, 0, 5)), '2026-01-05');
});

test('flight log: each kind of challenge counts what it says', () => {
  const by = (id: string) => CHALLENGE_POOL.find((c) => c.id === id)!;
  assert.equal(challengeGain(by('kills5'), match({ kills: 3 })), 3);
  assert.equal(challengeGain(by('win1'), match({ won: true })), 1);
  assert.equal(challengeGain(by('clean1'), match({ crashes: 0 })), 1);
  assert.equal(challengeGain(by('clean1'), match()), 0);
  assert.equal(challengeGain(by('podium2'), match({ rank: 3 })), 1);
  assert.equal(challengeGain(by('podium2'), match({ rank: 1, pilots: 1 })), 0, 'alone is no podium');
  assert.equal(challengeGain(by('survival'), match({ mode: 'survival' })), 1);
  assert.equal(challengeGain(by('race'), match()), 0);
});

test('flight log: matches fill the challenges, a done day keeps the series, a missed day breaks it', () => {
  const day1 = new Date(2026, 11, 9, 20, 0);
  const challenges = dailyChallenges(dayKey(day1));
  // A match that does everything at once
  const big = match({
    kills: 20,
    won: true,
    roundWins: 3,
    pickups: 10,
    propsBroken: 5,
    crashes: 0,
    rank: 1,
    mode: challenges.find((c) => c.kind === 'modeMatch')?.mode ?? 'last_plane_ffa',
  });
  let { log, completed } = recordMatchInLog(emptyFlightLog(dayKey(day1)), big, day1);
  // (« play 3 matches » and « 2 podiums » / « 2 wins » need more than one match)
  const oneShot = challenges.filter((c) => challengeGain(c, big) >= c.target);
  assert.deepEqual(completed.map((c) => c.id).sort(), oneShot.map((c) => c.id).sort());
  for (const c of oneShot) assert.ok(log.done.includes(c.id));
  if (completed.length > 0) assert.equal(log.streak, 1);
  assert.equal(log.totals.matches, 1);
  assert.equal(log.totals.wins, 1);
  assert.equal(log.totals.bestScore, 100);
  assert.equal(log.history[0].rank, 1);

  // Done challenges are not counted twice
  const again = recordMatchInLog(log, big, day1);
  assert.ok(again.completed.every((c) => !oneShot.some((o) => o.id === c.id)));
  log = again.log;

  // Next day: new challenges; finishing one keeps the series going
  const day2 = new Date(2026, 11, 10, 12, 0);
  const rolled = rollDay(log, dayKey(day2));
  assert.deepEqual(rolled.done, []);
  const r2 = recordMatchInLog(log, big, day2);
  if (r2.completed.length > 0 && log.streak > 0) assert.equal(r2.log.streak, log.streak + 1);

  // A day missed: the series starts again
  const day4 = new Date(2026, 11, 12, 12, 0);
  assert.equal(rollDay(r2.log, dayKey(day4)).streak, 0);

  // The history keeps the last matches only
  let l = emptyFlightLog(dayKey(day1));
  for (let i = 0; i < LOG_HISTORY + 5; i++) l = recordMatchInLog(l, match({ score: i }), day1).log;
  assert.equal(l.history.length, LOG_HISTORY);
  assert.equal(l.history[0].score, LOG_HISTORY + 4, 'newest first');
});
