import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import type { Server, Socket } from 'socket.io';
import type { ClientToServerEvents, GameModeId, RoomState, ServerToClientEvents } from '../shared/types';
import { BOT_SKILL } from './bots';
import { eveningBoard } from './evening';
import { HOST_DROP_GRACE_MS, RoomManager } from './roomManager';
import type { ServerRoom } from './types';

/** Whole matches in a room, the clock driven by hand. */

class FakeSocket extends EventEmitter {
  constructor(public id: string) {
    super();
  }
  public join(): void {}
  public leave(): void {}
  public timeout() {
    return { emit: (_event: string, cb?: (err: unknown) => void) => cb?.(null) };
  }
  public trigger(event: keyof ClientToServerEvents | 'disconnect', ...args: unknown[]): void {
    super.emit(event, ...args);
  }
}

type Joined = { ok: boolean; error?: string; room?: RoomState; playerId?: string };

function harness() {
  const sockets = new Map<string, FakeSocket>();
  const states: RoomState[] = [];
  const io = {
    sockets: { sockets },
    to: () => ({ emit: (event: string, payload: unknown) => void (event === 'room:state' && states.push(payload as RoomState)) }),
  };
  const rm = new RoomManager(io as unknown as Server<ClientToServerEvents, ServerToClientEvents>);
  rm.dispose(); // (stops its clock)
  const inner = rm as unknown as {
    rooms: Map<string, ServerRoom>;
    tickRoom: (room: ServerRoom, now: number, dt: number, send: boolean) => void;
  };
  const connect = (id: string) => {
    const s = new FakeSocket(id);
    sockets.set(id, s);
    rm.handleConnection(s as unknown as Socket<ClientToServerEvents, ServerToClientEvents>);
    return s;
  };
  const join = (s: FakeSocket, payload: Record<string, unknown>): Joined => {
    let res: Joined = { ok: false };
    const cosmetics = { planeId: 'plastic_jet', paintId: 'red', stickerId: 'star' };
    s.trigger('room:join', { nickname: s.id, cosmetics, sessionToken: `tok-${s.id}`, ...payload }, (r: Joined) => (res = r));
    return res;
  };
  /** A private room and its pilots, the first one is the host */
  const table = (names: string[], settings: Record<string, unknown> = {}) => {
    const pilots = names.map(connect);
    const code = join(pilots[0], { mode: 'create' }).room!.code;
    for (const s of pilots.slice(1)) join(s, { mode: 'join', roomCode: code });
    pilots[0].trigger('room:updateSettings', settings);
    return { pilots, code, room: inner.rooms.get(code)! };
  };
  let now = Date.now();
  /** Runs the room until `stop`, at most `secs`; returns the seconds spent (null when never stopped) */
  const run = (room: ServerRoom, secs: number, stop?: () => boolean): number | null => {
    for (let i = 0; i < secs * 30; i++) {
      now += 1000 / 30;
      inner.tickRoom(room, now, 1 / 30, false);
      if (stop?.()) return i / 30;
    }
    return null;
  };
  return { inner, connect, join, table, run, states };
}

const humans = (room: ServerRoom) => Array.from(room.players.values()).filter((p) => !p.isBot && !p.enemyKind);
const bots = (room: ServerRoom) => Array.from(room.players.values()).filter((p) => p.isBot && !p.enemyKind);

test('a pilot arriving while the host reloads does not become a second host', () => {
  const h = harness();
  const { pilots, code, room } = h.table(['Alice']);
  pilots[0].trigger('disconnect');
  h.join(h.connect('Bruno'), { mode: 'join', roomCode: code });
  h.join(h.connect('Alice2'), { mode: 'join', roomCode: code, sessionToken: 'tok-Alice', nickname: 'Alice' });
  h.run(room, HOST_DROP_GRACE_MS / 1000 + 3);
  assert.deepEqual(humans(room).filter((p) => p.isHost).map((p) => p.nickname), ['Alice']);

  // The host never comes back: the pilot who arrived meanwhile takes over
  const other = h.table(['Chloe']);
  other.pilots[0].trigger('disconnect');
  h.join(h.connect('David'), { mode: 'join', roomCode: other.code });
  assert.equal(humans(other.room).filter((p) => p.isHost).length, 1);
  h.run(other.room, HOST_DROP_GRACE_MS / 1000 + 3);
  assert.deepEqual(humans(other.room).filter((p) => p.isHost).map((p) => p.nickname), ['David']);
});

test('the same page cannot take a second seat in its room with another token', () => {
  const h = harness();
  const { pilots, code, room } = h.table(['Alice']);
  assert.equal(h.join(pilots[0], { mode: 'join', roomCode: code, sessionToken: 'autre' }).ok, false);
  assert.equal(h.join(pilots[0], { mode: 'join', roomCode: code }).ok, true, 'its own token is fine');
  assert.equal(humans(room).length, 1);
});

test('quick play: once a public room is full, the next pilots gather in the same new one', () => {
  const h = harness();
  const seats = Array.from({ length: 20 }, (_, i) => {
    const s = h.connect(`Q${i}`);
    return { s, code: h.join(s, { mode: 'quick' }).room!.code };
  });
  const [first, second] = [seats[0].code, seats[19].code];
  const max = h.inner.rooms.get(first)!.settings.maxPlayers;
  assert.deepEqual(new Set(seats.map((x) => x.code)).size, 2);
  assert.equal(humans(h.inner.rooms.get(first)!).length, max);
  assert.equal(humans(h.inner.rooms.get(second)!).length, 20 - max);

  // A seat freed in the busiest room is offered first; a pilot who still has a seat gets it back
  seats[3].s.trigger('room:leave');
  assert.equal(h.join(h.connect('Neuf'), { mode: 'quick' }).room!.code, first);
  seats[19].s.trigger('disconnect');
  assert.equal(h.join(h.connect('Retour'), { mode: 'quick', sessionToken: 'tok-Q19' }).room!.code, second);
  // A private room is never offered
  h.table(['Prive']);
  assert.equal(h.join(h.connect('Dix'), { mode: 'quick' }).room!.settings.isPrivate, false);
});

test('« Rejouer » fills the room with bots again, or takes the extra ones out', () => {
  const h = harness();
  const { pilots, code, room } = h.table(['A', 'B', 'C', 'D', 'E']);
  pilots[0].trigger('room:startMatch');
  assert.deepEqual([humans(room).length, bots(room).length], [5, 1]);
  h.run(room, 4);
  for (const s of pilots.slice(1)) s.trigger('room:leave');
  room.phase = 'match_end';
  pilots[0].trigger('room:playAgain');
  assert.equal(room.phase, 'countdown');
  assert.deepEqual([humans(room).length, bots(room).length], [1, 5]);

  for (const n of ['F', 'G', 'H']) h.join(h.connect(n), { mode: 'join', roomCode: code });
  assert.equal(bots(room).length, 5, 'never in the middle of a match');
  room.phase = 'match_end';
  pilots[0].trigger('room:playAgain');
  assert.deepEqual([humans(room).length, bots(room).length], [4, 2]);
});

test('bots hold their fire at the start of every round, not only the first', () => {
  for (const level of ['easy', 'normal'] as const) {
    const h = harness();
    const { pilots, room } = h.table(['Alice'], { botDifficulty: level, livesPerRound: 1 });
    pilots[0].trigger('room:startMatch');
    for (let round = 1; round <= 2; round++) {
      h.run(room, 10, () => room.phase === 'playing');
      assert.equal(room.roundNumber, round);
      const shot = () => room.projectiles.some((p) => room.players.get(p.ownerId)?.isBot);
      const first = h.run(room, 60, () => shot() || room.phase !== 'playing');
      assert.ok(shot(), `${level}, round ${round}: they do shoot`);
      assert.ok(first! >= BOT_SKILL[level].grace - 0.1, `${level}, round ${round}: first shot after ${first?.toFixed(1)} s`);
      // End of the round: a single plane left
      for (const p of Array.from(room.players.values()).slice(1)) Object.assign(p.sim, { lives: 0, alive: false });
      h.run(room, 12, () => room.phase === 'countdown' || room.phase === 'match_end');
    }
  }
});

test('the last opponent leaves (no bots): the match ends at once and the pilot who stayed wins it', () => {
  const modes: GameModeId[] = ['last_plane_ffa', 'last_plane_teams', 'king_of_sky', 'ring_race', 'armed_race', 'contagion', 'sock_steal', 'toy_escalation', 'firecracker_tag'];
  for (const mode of modes) {
    const h = harness();
    const { pilots, room } = h.table(['Alice', 'Bruno'], { mode, botsEnabled: false });
    pilots[1].trigger('room:setReady', true);
    pilots[0].trigger('room:startMatch');
    h.run(room, 4);
    assert.equal(room.phase, 'playing', mode);
    pilots[1].trigger('room:leave');
    assert.ok(h.run(room, 12, () => room.phase === 'match_end') !== null, `${mode}: over in a few seconds`);
    assert.deepEqual(eveningBoard(room).map((e) => [e.name, e.wins, e.matches]), [['Alice', 1, 1]], mode);
  }
});

test('flying alone on purpose, or against the waves of « Survie », goes on', () => {
  for (const settings of [{ mode: 'last_plane_ffa' }, { mode: 'king_of_sky' }]) {
    const h = harness();
    const { pilots, room } = h.table(['Alice'], { ...settings, botsEnabled: false });
    pilots[0].trigger('room:startMatch');
    h.run(room, 20);
    assert.equal(room.phase, 'playing', settings.mode);
  }
  const h = harness();
  const { pilots, room } = h.table(['Alice', 'Bruno'], { mode: 'survival', botsEnabled: false });
  pilots[0].trigger('room:startMatch');
  h.run(room, 4);
  pilots[1].trigger('room:leave');
  h.run(room, 6);
  assert.equal(room.phase, 'playing', 'survival');
});

test('arriving on the podium: not in the results, nor counted on the evening board', () => {
  const h = harness();
  const { pilots, code, room } = h.table(['Alice'], { livesPerRound: 1 });
  pilots[0].trigger('room:startMatch');
  const matchId = room.matchId;
  assert.ok(matchId);
  h.run(room, 4);
  room.roundNumber = room.maxRounds;
  for (const p of Array.from(room.players.values()).slice(1)) Object.assign(p.sim, { lives: 0, alive: false });
  // Arrives while the last round ends: never in the air
  h.run(room, 2, () => room.phase === 'round_end');
  h.join(h.connect('Tard'), { mode: 'join', roomCode: code });
  h.run(room, 12, () => room.phase === 'match_end');
  const late = h.join(h.connect('Podium'), { mode: 'join', roomCode: code });
  assert.equal(late.room!.phase, 'match_end');
  assert.equal(late.room!.matchId, matchId);
  assert.deepEqual(late.room!.scoreboard.filter((e) => !e.isBot).map((e) => e.nickname), ['Alice']);
  assert.ok(late.room!.players.some((p) => p.nickname === 'Podium'));
  assert.deepEqual(late.room!.evening!.filter((e) => !e.isBot).map((e) => e.name), ['Alice']);

  // The next match is theirs too, under another id
  pilots[0].trigger('room:playAgain');
  assert.notEqual(room.matchId, matchId);
  h.run(room, 4);
  room.phase = 'match_end';
  const again = h.join(h.connect('Encore'), { mode: 'join', roomCode: code });
  assert.deepEqual(new Set(again.room!.scoreboard.filter((e) => !e.isBot).map((e) => e.nickname)), new Set(['Alice', 'Tard', 'Podium']));
});
