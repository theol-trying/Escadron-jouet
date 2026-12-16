import test from 'node:test';
import assert from 'node:assert/strict';
import { applySave, collectSave, hasProgress, mergeSaves, parseSaveData, type StorageLike } from './saveData';

class FakeStorage implements StorageLike {
  map = new Map<string, string>();
  get length() {
    return this.map.size;
  }
  key(i: number) {
    return [...this.map.keys()][i] ?? null;
  }
  getItem(k: string) {
    return this.map.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.map.set(k, String(v));
  }
}

const TODAY = '2026-12-16';

function deviceWith(entries: Record<string, unknown>): FakeStorage {
  const s = new FakeStorage();
  for (const [k, v] of Object.entries(entries)) s.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
  return s;
}

const log = (over: Record<string, unknown>) => ({
  day: TODAY,
  progress: {},
  done: [],
  streak: 0,
  lastDoneDay: null,
  totals: { matches: 0, wins: 0, kills: 0, pickups: 0, props: 0, challenges: 0, bestScore: 0 },
  history: [],
  ...over,
});
const entry = (at: number) => ({ at, mode: 'last_plane_ffa', mapId: 'desk', rank: 1, pilots: 4, kills: 2, deaths: 1, score: 300, won: true });

test('online save: collects the progress of this device, nothing else', () => {
  const s = deviceWith({
    ej_progress: { matches: 4, wins: 1, kills: 9, challenges: 0, marbles: ['desk:0'], kept: ['paint:red'] },
    ej_race_best_desk: '71.5',
    ej_race_best_garden: 'pas un nombre',
    ej_cosmetics: { planeId: 'paper_plane', paintId: 'red', stickerId: 'star' },
    ej_nickname: '  Bourdon  ',
    ej_tutorial_done: '1',
    ej_gameplay: { controlScheme: 'keyboard' },
    ej_save_code: 'ABCDEFGHJKMN',
  });
  const d = collectSave(s, TODAY);
  assert.equal(d.v, 1);
  assert.equal(d.progress?.matches, 4);
  assert.deepEqual(d.raceBest, { desk: 71.5 });
  assert.equal(d.cosmetics?.planeId, 'paper_plane');
  assert.equal(d.nickname, 'Bourdon');
  assert.equal(d.tutorialDone, true);
  assert.ok(!JSON.stringify(d).includes('ABCDEFGHJKMN'), 'the code is not part of the save');
  assert.ok(!JSON.stringify(d).includes('controlScheme'), 'settings stay on the device');
  assert.ok(hasProgress(d));
  assert.ok(!hasProgress(collectSave(new FakeStorage(), TODAY)), 'a new device holds nothing yet');
});

test('online save: merging keeps the best of both devices', () => {
  const a = collectSave(
    deviceWith({
      ej_progress: { matches: 10, wins: 2, kills: 30, challenges: 3, marbles: ['desk:0', 'desk:1'], kept: ['paint:red'] },
      ej_flight_log: log({ day: '2026-12-15', progress: { kills5: 3 }, done: ['win1'], streak: 4, lastDoneDay: '2026-12-15', totals: { matches: 10, wins: 2, kills: 30, pickups: 5, props: 1, challenges: 3, bestScore: 900 }, history: [entry(100), entry(300)] }),
      ej_race_best_desk: '80',
      ej_race_best_attic: '95',
      ej_cosmetics: { planeId: 'plastic_jet', paintId: 'red', stickerId: 'star' },
      ej_nickname: 'Local',
    }),
    TODAY
  );
  const b = collectSave(
    deviceWith({
      ej_progress: { matches: 6, wins: 4, kills: 12, challenges: 1, marbles: ['desk:1', 'garden:2'], kept: ['sticker:heart'] },
      ej_flight_log: log({ day: TODAY, progress: { kills5: 1 }, done: [], streak: 1, lastDoneDay: TODAY, totals: { matches: 6, wins: 4, kills: 12, pickups: 9, props: 0, challenges: 1, bestScore: 1200 }, history: [entry(300), entry(500)] }),
      ej_race_best_desk: '72',
      ej_tutorial_done: '1',
      ej_cosmetics: { planeId: 'paper_plane', paintId: 'red', stickerId: 'star' },
      ej_nickname: 'Distant',
    }),
    TODAY
  );
  const m = mergeSaves(a, b, false);
  assert.deepEqual(
    { matches: m.progress?.matches, wins: m.progress?.wins, kills: m.progress?.kills, challenges: m.progress?.challenges },
    { matches: 10, wins: 4, kills: 30, challenges: 3 }
  );
  assert.deepEqual(new Set(m.progress?.marbles), new Set(['desk:0', 'desk:1', 'garden:2']));
  assert.deepEqual(new Set(m.progress?.kept), new Set(['paint:red', 'sticker:heart']));
  assert.deepEqual(m.raceBest, { desk: 72, attic: 95 });
  assert.equal(m.flightLog?.day, TODAY, 'the most recent day of challenges');
  assert.deepEqual(m.flightLog?.progress, { kills5: 1 });
  assert.equal(m.flightLog?.streak, 1, 'the streak of the last challenge done');
  assert.equal(m.flightLog?.totals.pickups, 9);
  assert.equal(m.flightLog?.totals.bestScore, 1200);
  assert.deepEqual(m.flightLog?.history.map((h) => h.at), [500, 300, 100], 'whole history, newest first, no duplicate');
  assert.equal(m.tutorialDone, true);
  // The plane and nickname: this device's, unless the player restores on purpose
  assert.equal(m.nickname, 'Local');
  assert.equal(m.cosmetics?.planeId, 'plastic_jet');
  const restored = mergeSaves(a, b, true);
  assert.equal(restored.nickname, 'Distant');
  assert.equal(restored.cosmetics?.planeId, 'paper_plane');
  // A new device takes everything
  const fresh = mergeSaves(collectSave(new FakeStorage(), TODAY), b, false);
  assert.equal(fresh.nickname, 'Distant');
  assert.equal(fresh.progress?.matches, 6);
});

test('online save: what comes back from the server is checked field by field before being written', () => {
  assert.equal(parseSaveData(null, TODAY), null);
  assert.equal(parseSaveData({ v: 2 }, TODAY), null, 'a newer version is not understood');
  const d = parseSaveData(
    {
      v: 1,
      progress: { matches: -5, wins: 'beaucoup', kills: 3.7, marbles: ['desk:0', 42, 'pas-une-bille'], kept: [{}, 'paint:red'] },
      flightLog: { day: 'hier', done: ['win1', 'inconnu'], history: [entry(1), { at: 'x' }, { ...entry(2), rank: { a: 1 }, mode: '__proto__' }] },
      raceBest: { desk: 60, '../x': 10, garden: -1, attic: Infinity },
      cosmetics: { planeId: 'fusee', paintId: 'red', stickerId: 'star' },
      nickname: 123,
      tutorialDone: 'oui',
    },
    TODAY
  );
  assert.ok(d);
  assert.deepEqual([d.progress?.matches, d.progress?.wins, d.progress?.kills], [0, 0, 3]);
  assert.deepEqual(d.progress?.marbles, ['desk:0']);
  assert.deepEqual(d.progress?.kept, ['paint:red']);
  assert.equal(d.flightLog?.day, TODAY);
  assert.deepEqual(d.flightLog?.done, ['win1']);
  assert.equal(d.flightLog?.history.length, 2);
  assert.equal(d.flightLog?.history[1].rank, 0, 'only numbers where numbers are shown');
  assert.deepEqual(d.raceBest, { desk: 60 });
  assert.equal(d.cosmetics, null, 'unknown plane');
  assert.equal(d.nickname, null);
  assert.equal(d.tutorialDone, false);
});

test('online save: written back into the device without erasing anything it does not hold', () => {
  const s = deviceWith({ ej_gameplay: { x: 1 }, ej_race_best_desk: '90' });
  const remote = parseSaveData({ v: 1, progress: { matches: 2, marbles: [], kept: [] }, raceBest: { desk: 70 }, nickname: 'Retour', tutorialDone: true }, TODAY);
  assert.ok(remote);
  applySave(s, mergeSaves(collectSave(s, TODAY), remote, true));
  assert.equal(s.getItem('ej_race_best_desk'), '70');
  assert.equal(s.getItem('ej_nickname'), 'Retour');
  assert.equal(s.getItem('ej_tutorial_done'), '1');
  assert.equal(JSON.parse(s.getItem('ej_progress') ?? '{}').matches, 2);
  assert.equal(s.getItem('ej_gameplay'), '{"x":1}', 'settings untouched');
});
