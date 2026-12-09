import test from 'node:test';
import assert from 'node:assert/strict';
import { MAPS, MAP_ORDER } from '../shared/maps/index';
import type { MapId, RoomPhase } from '../shared/types';
import {
  PUBLIC_LOBBY_AFTER_MATCH_MS,
  PUBLIC_LOBBY_ALL_READY_MS,
  PUBLIC_LOBBY_WAIT_MS,
  PUBLIC_PODIUM_MS,
  castMapVote,
  drawVoteOptions,
  publicRoomState,
  stepPublicRoom,
  voteWinner,
} from './publicRoom';
import { DEFAULT_ROOM_SETTINGS, type ServerRoom } from './types';

const human = (id: string, isHost = false, ready = isHost) => ({ id, isBot: false, isHost, ready, connected: true });

function fakeRoom(isPrivate = false): ServerRoom {
  return {
    code: 'PUBLC',
    phase: 'lobby' as RoomPhase,
    settings: { ...DEFAULT_ROOM_SETTINGS, isPrivate, mapId: 'desk' as MapId },
    players: new Map([['h', human('h', true)], ['bot', { id: 'bot', isBot: true, isHost: false, ready: true, connected: true }]]),
  } as unknown as ServerRoom;
}

function actions(room: ServerRoom) {
  const calls = { start: 0, lobby: 0, broadcast: 0 };
  return {
    calls,
    actions: {
      startMatch: () => {
        calls.start++;
        room.phase = 'countdown';
      },
      returnToLobby: () => {
        calls.lobby++;
        room.phase = 'lobby';
      },
      broadcast: () => {
        calls.broadcast++;
      },
    },
  };
}

test('public room vote: three different available rooms, never the current one; most votes win', () => {
  const available = MAP_ORDER.filter((id) => MAPS[id].available);
  for (let i = 0; i < 20; i++) {
    const opts = drawVoteOptions('kitchen', () => (i * 0.137) % 1);
    assert.equal(opts.length, 3);
    assert.equal(new Set(opts).size, 3);
    assert.ok(!opts.includes('kitchen'));
    assert.ok(opts.every((id) => available.includes(id)));
  }
  const opts: MapId[] = ['garden', 'attic', 'garage'];
  assert.equal(voteWinner(opts, ['attic', 'garage', 'attic']), 'attic');
  assert.equal(voteWinner(opts, ['attic', 'garage'], () => 0.99), 'garage', 'a tie is drawn among the tied rooms');
  assert.equal(voteWinner(opts, ['attic', 'garage'], () => 0), 'attic');
  assert.equal(voteWinner(opts, [], () => 0.5), 'attic', 'no vote: one of the options');
  assert.equal(voteWinner(opts, ['desk' as MapId, 'desk' as MapId], () => 0), 'garden', 'votes outside the options ignored');
});

test('public room: starts by itself after the wait (sooner when every guest is ready), voted room applied', () => {
  const room = fakeRoom();
  const { calls, actions: act } = actions(room);
  const t0 = 1_000_000;
  stepPublicRoom(room, t0, act, () => 0);
  assert.equal(room.autoStartAt, t0 + PUBLIC_LOBBY_WAIT_MS);
  assert.ok(room.mapVote && room.mapVote.options.length === 3, 'the lobby votes before the first match');
  assert.equal(calls.broadcast, 1);
  assert.equal(publicRoomState(room, t0 + 5000).autoStartIn, (PUBLIC_LOBBY_WAIT_MS - 5000) / 1000);

  // The host alone stays on the full wait (it can launch with its button); a ready guest cuts it
  room.players.set('g', human('g') as never);
  stepPublicRoom(room, t0 + 1000, act);
  assert.equal(room.autoStartAt, t0 + PUBLIC_LOBBY_WAIT_MS, 'guest not ready: no change');
  room.players.get('g')!.ready = true;
  stepPublicRoom(room, t0 + 2000, act);
  assert.equal(room.autoStartAt, t0 + 2000 + PUBLIC_LOBBY_ALL_READY_MS);

  // Votes: the guest and the host pick the same room
  const pick = room.mapVote!.options[1];
  assert.equal(castMapVote(room, 'g', pick), true);
  assert.equal(castMapVote(room, 'h', pick), true);
  assert.equal(castMapVote(room, 'h', 'nowhere'), false);
  assert.deepEqual(publicRoomState(room, t0).mapVote?.votes.map((v) => v.mapId), [pick, pick]);
  stepPublicRoom(room, room.autoStartAt!, act);
  assert.equal(calls.start, 1);
  assert.equal(room.settings.mapId, pick);
  assert.equal(room.mapVote, null);
  assert.equal(room.autoStartAt, null);
  assert.equal(castMapVote(room, 'g', pick), false, 'no vote during the match');
});

test('public room: the podium votes for the next room, then a short lobby without a second vote', () => {
  const room = fakeRoom();
  const { calls, actions: act } = actions(room);
  room.phase = 'match_end';
  room.players.set('g', human('g', false, true) as never);
  const t0 = 5_000_000;
  stepPublicRoom(room, t0, act, () => 0.3);
  assert.equal(room.mapVote?.endsAt, t0 + PUBLIC_PODIUM_MS);
  const pick = room.mapVote!.options[2];
  castMapVote(room, 'h', pick);
  stepPublicRoom(room, t0 + PUBLIC_PODIUM_MS - 1, act);
  assert.equal(calls.lobby, 0);
  stepPublicRoom(room, t0 + PUBLIC_PODIUM_MS, act);
  assert.equal(calls.lobby, 1);
  assert.equal(room.settings.mapId, pick);
  assert.equal(room.players.get('g')!.ready, false, 'the guests say ready again');
  assert.equal(room.players.get('h')!.ready, true, 'the host keeps its button');

  stepPublicRoom(room, t0 + PUBLIC_PODIUM_MS + 10, act);
  assert.equal(room.autoStartAt, t0 + PUBLIC_PODIUM_MS + 10 + PUBLIC_LOBBY_AFTER_MATCH_MS);
  assert.equal(room.mapVote, null, 'already voted on the podium');
  stepPublicRoom(room, room.autoStartAt!, act);
  assert.equal(calls.start, 1);
  assert.equal(room.settings.mapId, pick, 'kept');
});

test('public room: a private room or an empty lobby never starts by itself; a failed start waits again', () => {
  const priv = fakeRoom(true);
  const a = actions(priv);
  stepPublicRoom(priv, 1, a.actions);
  assert.equal(priv.autoStartAt, undefined);
  assert.deepEqual(publicRoomState(priv, 1), { autoStartIn: null, mapVote: null });

  const room = fakeRoom();
  const b = actions(room);
  stepPublicRoom(room, 1000, b.actions);
  room.players.get('h')!.connected = false;
  stepPublicRoom(room, 2000, b.actions);
  assert.equal(room.autoStartAt, null, 'nobody left: countdown off');

  room.players.get('h')!.connected = true;
  b.actions.startMatch = () => {
    b.calls.start++; // e.g. teams without two pilots: stays in the lobby
  };
  stepPublicRoom(room, 3000, b.actions);
  stepPublicRoom(room, room.autoStartAt!, b.actions);
  assert.equal(b.calls.start, 1);
  assert.equal(room.phase, 'lobby');
  assert.ok(room.autoStartAt! > 3000 + PUBLIC_LOBBY_WAIT_MS - 1, 'tries again after a full wait');
});
