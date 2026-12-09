import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyScores, scoreRow } from './scores';
import type { MatchScoreEntry, RoomState } from './types';

const entry = (playerId: string, score: number, roundWins = 0): MatchScoreEntry => ({
  playerId,
  nickname: playerId,
  isBot: false,
  team: 'none',
  planeId: 'plastic_jet',
  paintId: 'red',
  kills: 0,
  assists: 0,
  deaths: 0,
  crashes: 0,
  pickups: 0,
  propsBroken: 0,
  roundWins,
  score,
  alive: true,
  livesRemaining: 3,
});

test('scores update: rows merged into the scoreboard, re-sorted, other fields kept', () => {
  const room = { code: 'ABCD', scoreboard: [entry('a', 200), entry('b', 100)], survival: null } as unknown as RoomState;
  const b = { ...entry('b', 350), kills: 3, deaths: 1, alive: false, livesRemaining: 2 };
  const next = applyScores(room, { rows: [scoreRow(b), ['ghost', 9, 9, 9, 9, 9, 9, 9, 9, 1, 9]] });
  assert.deepEqual(next.scoreboard.map((e) => e.playerId), ['b', 'a'], 'b now leads');
  const nb = next.scoreboard[0];
  assert.equal(nb.kills, 3);
  assert.equal(nb.alive, false);
  assert.equal(nb.livesRemaining, 2);
  assert.equal(nb.nickname, 'b', 'name and plane come from the full state');
  assert.equal(next.scoreboard.length, 2, 'a pilot unknown to the page waits for the next full state');
  assert.equal(next.code, 'ABCD');
  assert.equal(room.scoreboard[0].playerId, 'a', 'the previous state is not changed');
  // Round wins still come first
  const won = applyScores(room, { rows: [scoreRow({ ...entry('a', 0, 1) })] });
  assert.equal(won.scoreboard[0].playerId, 'a');
  // « Survie »: the wave state follows; left as is when absent
  const surv = { wave: 2, totalWaves: 5, enemiesLeft: 3, nextWaveAtTimer: null };
  assert.deepEqual(applyScores(room, { rows: [], survival: surv }).survival, surv);
  assert.equal(applyScores(room, { rows: [] }).survival, null);
  assert.equal(applyScores(room, null as never), room, 'a broken message changes nothing');
});
