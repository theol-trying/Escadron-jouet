import test from 'node:test';
import assert from 'node:assert/strict';
import { MAPS } from '../../shared/maps/index';
import type { MapId } from '../../shared/types';
import { JINGLES, matchJingle, roundJingle, survivalJingle } from './jingleScores';
import { PIECES, ROOM_THEME, harmonyBelow } from './musicPieces';
import { MUSIC_TRACKS, pickMusic, type MusicTrack } from './musicTracks';

test('music: every built-in tune is well formed and stays in its key', () => {
  for (const [id, p] of Object.entries(PIECES)) {
    assert.ok(p.melody.length > 0 && p.melody.length % 8 === 0, id + ': whole bars');
    assert.ok(p.bass.length % 8 === 0, id + ': whole bars of bass');
    assert.ok(p.bpm >= 60 && p.bpm <= 170, id + ': tempo');
    for (const n of [...p.melody, ...p.bass]) {
      if (n === null) continue;
      assert.ok(Number.isInteger(n) && n >= 33 && n <= 96, id + ': note ' + n + ' in range');
      assert.ok(p.scale.includes(n % 12), id + ': note ' + n + ' belongs to the key');
    }
    assert.ok(p.melody.some((n) => n !== null), id + ': has a tune');
  }
});

test('music: each room has its own theme in flight, the menus keep the music box', () => {
  const rooms = Object.keys(MAPS) as MapId[];
  const themes = new Set(rooms.map((m) => ROOM_THEME[m]));
  assert.equal(themes.size, rooms.length, 'one different theme per room');
  for (const m of rooms) {
    const { files, builtIn } = pickMusic('match', m);
    assert.equal(files.length, 0);
    assert.equal(builtIn?.procedural, ROOM_THEME[m], m + ' plays its theme');
  }
  assert.equal(pickMusic('menu', 'garage').builtIn?.procedural, 'music_box');
});

test('music: a file for one room is preferred there, files for every room elsewhere', () => {
  const tracks: MusicTrack[] = [
    ...MUSIC_TRACKS,
    { id: 'all', title: 'Partout', moment: 'match', sources: ['/music/a.ogg'] },
    { id: 'garden', title: 'Jardin', moment: 'match', mapId: 'garden', sources: ['/music/g.ogg'] },
  ];
  assert.deepEqual(pickMusic('match', 'garden', tracks).files.map((t) => t.id), ['garden']);
  assert.deepEqual(pickMusic('match', 'kitchen', tracks).files.map((t) => t.id), ['all']);
  assert.equal(pickMusic('match', 'kitchen', tracks).builtIn?.procedural, 'kitchen_polka', 'built-in fallback kept');
});

test('music: the harmony is a third below, in the key', () => {
  const C = PIECES.toy_march.scale;
  assert.equal(harmonyBelow(76, C), 72); // E → C
  assert.equal(harmonyBelow(72, C), 69); // C → A
  assert.equal(harmonyBelow(70, PIECES.kitchen_polka.scale), 67); // B♭ → G
  assert.equal(harmonyBelow(69, PIECES.attic_mystery.scale), 65); // A → F
  for (const p of Object.values(PIECES)) {
    for (const n of p.melody) if (n !== null) assert.ok(p.scale.includes(harmonyBelow(n, p.scale) % 12));
  }
});

test('jingles: short, in range, and picked for the right pilot', () => {
  for (const [id, j] of Object.entries(JINGLES)) {
    const end = j.notes.reduce((e, n) => Math.max(e, n.t + n.dur), 0);
    assert.ok(end > 0 && end <= 3, id + ' lasts ' + end + ' s');
    for (const n of j.notes) assert.ok(n.midi >= 30 && n.midi <= 100);
  }
  const player = (id: string, team: 'none' | 'red' | 'blue' = 'none') => ({
    id,
    nickname: id,
    isHost: false,
    isBot: false,
    ready: true,
    connected: true,
    team,
    cosmetics: { planeId: 'plastic_jet' as const, paintId: 'red' as const, stickerId: 'star' as const },
    ping: 0,
  });
  const room = (mode: string, winnerId: string | null, winnerTeam: 'none' | 'red' | 'blue') =>
    ({
      settings: { mode },
      players: [player('a', 'red'), player('b', 'blue')],
      lastRoundWinner: { winnerId, winnerTeam, winnerName: '' },
    }) as unknown as Parameters<typeof roundJingle>[0];
  assert.equal(roundJingle(room('last_plane_ffa', 'a', 'none'), 'a'), 'round_win');
  assert.equal(roundJingle(room('last_plane_ffa', 'a', 'none'), 'b'), 'round_lose');
  assert.equal(roundJingle(room('last_plane_ffa', null, 'none'), 'b'), null, 'draw');
  assert.equal(roundJingle(room('last_plane_teams', 'b', 'blue'), 'b'), 'round_win');
  assert.equal(roundJingle(room('last_plane_teams', 'b', 'blue'), 'a'), 'round_lose');
  assert.equal(roundJingle(room('last_plane_ffa', 'a', 'none'), 'spectator'), null);
  assert.equal(roundJingle(room('survival', 'a', 'blue'), 'a'), null);
  assert.equal(matchJingle(room('last_plane_ffa', 'a', 'none'), false), 'match_lose');
  assert.equal(matchJingle(room('last_plane_ffa', 'a', 'none'), null), 'match_win');
  assert.equal(matchJingle(room('tutorial', 'a', 'none'), true), null);
  assert.equal(survivalJingle({ wave: 0, waiting: true }, { wave: 1, waiting: false }), 'wave');
  assert.equal(survivalJingle({ wave: 1, waiting: false }, { wave: 1, waiting: true }), 'wave_clear');
  assert.equal(survivalJingle({ wave: 1, waiting: true }, { wave: 1, waiting: true }), null);
  assert.equal(survivalJingle(null, { wave: 1, waiting: false }), null);
  assert.equal(survivalJingle({ wave: 7, waiting: true }, { wave: 8, waiting: false, boss: true }), 'boss');
});
