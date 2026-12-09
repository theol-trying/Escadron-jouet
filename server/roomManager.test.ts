import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import type { Server, Socket } from 'socket.io';
import { PLANE_ARCHETYPES } from '../shared/planes';
import type {
  ClientToServerEvents,
  RoomState,
  ServerToClientEvents,
} from '../shared/types';
import { HOST_DROP_GRACE_MS, ROOM_CREATIONS_PER_MINUTE, RoomManager, resolveNight } from './roomManager';

class FakeSocket extends EventEmitter {
  public id: string;
  public rooms = new Set<string>();
  public emittedToSocket: Array<{ event: string; args: unknown[] }> = [];

  constructor(id: string) {
    super();
    this.id = id;
  }

  public join(roomCode: string): void {
    this.rooms.add(roomCode);
  }

  public leave(roomCode: string): void {
    this.rooms.delete(roomCode);
  }

  public override emit(event: string | symbol, ...args: unknown[]): boolean {
    if (typeof event === 'string') {
      this.emittedToSocket.push({ event, args });
    }
    return super.emit(event, ...args);
  }

  public timeout(_ms: number) {
    return {
      emit: (_event: string, cb?: (err: unknown) => void) => {
        if (typeof cb === 'function') cb(null);
      },
    };
  }

  public trigger(event: keyof ClientToServerEvents | 'disconnect', ...args: unknown[]): void {
    super.emit(event, ...args);
  }
}

class FakeIO {
  public sockets = { sockets: new Map<string, FakeSocket>() };
  public broadcasts: Array<{ room: string; event: string; payload: unknown }> = [];

  public to(room: string) {
    return {
      emit: (event: string, payload: unknown) => {
        this.broadcasts.push({ room, event, payload });
      },
    };
  }
}

function createHarness(options: { gameMasterToken?: string } = {}) {
  const io = new FakeIO();
  const rm = new RoomManager(io as unknown as Server<ClientToServerEvents, ServerToClientEvents>, options);
  const connect = (id: string) => {
    const sock = new FakeSocket(id);
    io.sockets.sockets.set(id, sock);
    rm.handleConnection(sock as unknown as Socket<ClientToServerEvents, ServerToClientEvents>);
    return sock;
  };
  return { io, rm, connect };
}

test('RoomManager handles malformed room:join payloads without crashing', () => {
  const { rm, connect } = createHarness();
  try {
    const sock = connect('s1');
    // 1. Missing ack callback
    assert.doesNotThrow(() => {
      sock.trigger('room:join', {
        mode: 'create',
        nickname: 'Pilote1',
        cosmetics: { planeId: 'plastic_jet', paintId: 'red', stickerId: 'star' },
        sessionToken: 'tok1',
      });
    });

    // 2. Numeric nickname
    let ackRes: { ok: boolean; room?: RoomState } | null = null;
    assert.doesNotThrow(() => {
      sock.trigger(
        'room:join',
        {
          mode: 'create',
          nickname: 12345 as unknown as string,
          cosmetics: { planeId: 'plastic_jet', paintId: 'red', stickerId: 'star' },
          sessionToken: 'tok2',
        },
        (res: { ok: boolean; room?: RoomState }) => {
          ackRes = res;
        }
      );
    });
    assert.ok(ackRes && (ackRes as { ok: boolean }).ok);
    const joinedRoom = (ackRes as unknown as { room: RoomState }).room;
    assert.equal(joinedRoom.players.find((p) => !p.isBot)?.nickname, 'Pilote');

    // 3. Null / non-object payload
    let errRes: { ok: boolean; error?: string } | null = null;
    assert.doesNotThrow(() => {
      sock.trigger('room:join', null, (res: { ok: boolean; error?: string }) => {
        errRes = res;
      });
    });
    assert.equal((errRes as { ok: boolean } | null)?.ok, false);
  } finally {
    rm.dispose();
  }
});

test('RoomManager rejects __proto__ injection and locks plane switching mid-match', () => {
  const { rm, connect } = createHarness();
  try {
    const sock = connect('s1');
    let joined: { ok: boolean; room?: RoomState; playerId?: string } = { ok: false };
    sock.trigger(
      'room:join',
      {
        mode: 'create',
        nickname: 'As',
        cosmetics: { planeId: 'foam_glider', paintId: 'blue', stickerId: 'star' },
        sessionToken: 'tok_proto',
      },
      (res: { ok: boolean; room?: RoomState; playerId?: string }) => {
        joined = res;
      }
    );
    assert.ok(joined.ok && joined.room && joined.playerId);

    // Attempt __proto__ planeId & mapId
    sock.trigger('room:updateCosmetics', {
      planeId: '__proto__',
      paintId: 'constructor',
      stickerId: 'toString',
    });
    sock.trigger('room:updateSettings', { mapId: '__proto__' });

    const lastRoomBroadcast = (rm as unknown as { rooms: Map<string, { settings: { mapId: string }; players: Map<string, { cosmetics: { planeId: string }; sim: { maxHp: number } }> }> }).rooms.get(joined.room.code)!;
    assert.equal(lastRoomBroadcast.settings.mapId, 'desk');
    const me = lastRoomBroadcast.players.get(joined.playerId)!;
    assert.equal(me.cosmetics.planeId, 'plastic_jet'); // sanitized fallback, never '__proto__'

    // Set valid plane in lobby, start match, then attempt mid-match switch
    sock.trigger('room:updateCosmetics', {
      planeId: 'foam_glider',
      paintId: 'green',
      stickerId: 'flame',
    });
    assert.equal(me.cosmetics.planeId, 'foam_glider');
    assert.equal(me.sim.maxHp, PLANE_ARCHETYPES.foam_glider.maxHp);

    sock.trigger('room:startMatch');
    sock.trigger('room:updateCosmetics', {
      planeId: 'diecast_bomber',
      paintId: 'red',
      stickerId: 'star',
    });

    // Must remain foam_glider with foam_glider HP during match
    assert.equal(me.cosmetics.planeId, 'foam_glider');
    assert.equal(me.sim.maxHp, PLANE_ARCHETYPES.foam_glider.maxHp);
  } finally {
    rm.dispose();
  }
});

test('RoomManager keeps Teams mode balanced when humans join or switch teams', () => {
  const { rm, connect } = createHarness();
  try {
    const s1 = connect('s1');
    let res1: { ok: boolean; room?: RoomState; playerId?: string } = { ok: false };
    s1.trigger(
      'room:join',
      {
        mode: 'create',
        nickname: 'Hote',
        cosmetics: { planeId: 'plastic_jet', paintId: 'red', stickerId: 'star' },
        sessionToken: 't1',
      },
      (res: { ok: boolean; room?: RoomState; playerId?: string }) => {
        res1 = res;
      }
    );
    const code = res1.room!.code;
    s1.trigger('room:updateSettings', { mode: 'last_plane_teams', botsEnabled: true });

    // Join 2nd and 3rd humans and verify 3v3 team parity
    const s2 = connect('s2');
    s2.trigger('room:join', {
      mode: 'join',
      roomCode: code,
      nickname: 'Deux',
      cosmetics: { planeId: 'plastic_jet', paintId: 'blue', stickerId: 'star' },
      sessionToken: 't2',
    });
    const s3 = connect('s3');
    s3.trigger('room:join', {
      mode: 'join',
      roomCode: code,
      nickname: 'Trois',
      cosmetics: { planeId: 'plastic_jet', paintId: 'yellow', stickerId: 'star' },
      sessionToken: 't3',
    });

    // Switch s2 to red as well -> bots must rebalance to keep 3v3
    s2.trigger('room:switchTeam', 'red');

    const internalRoom = (rm as unknown as { rooms: Map<string, { players: Map<string, { team: string }> }> }).rooms.get(code)!;
    const players = Array.from(internalRoom.players.values());
    const red = players.filter((p) => p.team === 'red').length;
    const blue = players.filter((p) => p.team === 'blue').length;
    assert.equal(red, 3);
    assert.equal(blue, 3);
  } finally {
    rm.dispose();
  }
});

test('RoomManager reconnects player by sessionToken and updates socket binding', () => {
  const { rm, connect } = createHarness();
  try {
    const s1 = connect('s1');
    let res1: { ok: boolean; room?: RoomState; playerId?: string } = { ok: false };
    s1.trigger(
      'room:join',
      {
        mode: 'create',
        nickname: 'Revenant',
        cosmetics: { planeId: 'windup_biplane', paintId: 'orange', stickerId: 'star' },
        sessionToken: 'persist_tok',
      },
      (res: { ok: boolean; room?: RoomState; playerId?: string }) => {
        res1 = res;
      }
    );
    const code = res1.room!.code;
    const pid = res1.playerId!;
    s1.trigger('room:startMatch');
    s1.trigger('disconnect');

    const s2 = connect('s2');
    let res2: { ok: boolean; room?: RoomState; playerId?: string } = { ok: false };
    s2.trigger(
      'room:join',
      {
        mode: 'join',
        roomCode: code,
        nickname: 'Revenant',
        // Attempted plane swap on reconnect during active match should be ignored
        cosmetics: { planeId: 'diecast_bomber', paintId: 'red', stickerId: 'star' },
        sessionToken: 'persist_tok',
      },
      (res: { ok: boolean; room?: RoomState; playerId?: string }) => {
        res2 = res;
      }
    );
    assert.equal(res2.ok, true);
    assert.equal(res2.playerId, pid);
    const me = res2.room!.players.find((p) => p.id === pid)!;
    assert.equal(me.connected, true);
    assert.equal(me.cosmetics.planeId, 'windup_biplane');
  } finally {
    rm.dispose();
  }
});

test('RoomManager with 2 humans in Red and bots disabled rebalances on launch so round does not end immediately', () => {
  const { io, rm, connect } = createHarness();
  try {
    const s1 = connect('s1');
    let res1: { ok: boolean; room?: RoomState } = { ok: false };
    s1.trigger(
      'room:join',
      {
        mode: 'create',
        nickname: 'Rouge1',
        cosmetics: { planeId: 'plastic_jet', paintId: 'red', stickerId: 'star' },
        sessionToken: 'red1',
      },
      (res: { ok: boolean; room?: RoomState }) => {
        res1 = res;
      }
    );
    const code = res1.room!.code;
    s1.trigger('room:updateSettings', { mode: 'last_plane_teams', botsEnabled: false });

    // Solo player in teams mode with bots off cannot start
    s1.trigger('room:startMatch');
    const errBroadcast = io.broadcasts.find((b) => b.room === code && b.event === 'room:error');
    assert.ok(errBroadcast, 'solo teams launch must emit room:error');

    const s2 = connect('s2');
    s2.trigger('room:join', {
      mode: 'join',
      roomCode: code,
      nickname: 'Rouge2',
      cosmetics: { planeId: 'plastic_jet', paintId: 'red', stickerId: 'star' },
      sessionToken: 'red2',
    });
    s1.trigger('room:switchTeam', 'red');
    s2.trigger('room:switchTeam', 'red');
    s1.trigger('room:startMatch');

    const internalRoom = (
      rm as unknown as {
        rooms: Map<
          string,
          {
            phase: string;
            players: Map<string, { team: string }>;
          }
        >;
      }
    ).rooms.get(code)!;
    assert.equal(internalRoom.phase, 'countdown');
    const teams = Array.from(internalRoom.players.values()).map((p) => p.team);
    assert.equal(teams.filter((t) => t === 'red').length, 1);
    assert.equal(teams.filter((t) => t === 'blue').length, 1);
  } finally {
    rm.dispose();
  }
});


test('quick play: a single shared public room, newcomers mid-match wait for the next round', () => {
  const { rm, connect } = createHarness();
  const cos = { planeId: 'plastic_jet', paintId: 'red', stickerId: 'star' };
  const a = connect('sock_a');
  let first: { room?: RoomState; playerId?: string } = {};
  a.trigger('room:join', { mode: 'quick', nickname: 'Alice', cosmetics: cos, sessionToken: 'ta' }, (res: typeof first) => {
    first = res;
  });
  assert.ok(first.room);
  a.trigger('room:startMatch');

  const b = connect('sock_b');
  let second: { room?: RoomState; playerId?: string } = {};
  b.trigger('room:join', { mode: 'quick', nickname: 'Bruno', cosmetics: cos, sessionToken: 'tb' }, (res: typeof second) => {
    second = res;
  });
  assert.equal(second.room?.code, first.room?.code, 'same room for everyone');
  assert.notEqual(second.room?.phase, 'lobby', 'joined while the match runs');

  // Bruno spectates this round (no plane yet in an elimination mode)
  const room = (rm as unknown as { rooms: Map<string, { players: Map<string, { sim: { alive: boolean; lives: number } }> }> }).rooms.get(
    first.room!.code
  )!;
  const bruno = room.players.get(second.playerId!)!;
  assert.equal(bruno.sim.alive, false);
  assert.equal(bruno.sim.lives, 0);
  rm.dispose();
});

test('quick messages: relayed to the room with the sender, invalid or too frequent ones dropped', () => {
  const { io, rm, connect } = createHarness();
  try {
    const sock = connect('q1');
    let code = '';
    sock.trigger(
      'room:join',
      {
        mode: 'create',
        nickname: 'Zoé',
        cosmetics: { planeId: 'plastic_jet', paintId: 'red', stickerId: 'star' },
        sessionToken: 'tq1',
      },
      (res: { ok: boolean; room?: RoomState }) => {
        code = res.room?.code ?? '';
      }
    );
    const sent = () => io.broadcasts.filter((b) => b.event === 'chat:quick');
    sock.trigger('chat:quick', 1);
    assert.equal(sent().length, 1);
    assert.equal(sent()[0].room, code);
    assert.deepEqual(sent()[0].payload, { playerId: (sent()[0].payload as { playerId: string }).playerId, nickname: 'Zoé', team: 'none', index: 1 });
    sock.trigger('chat:quick', 2);
    assert.equal(sent().length, 1, 'cooldown: a second message right away is dropped');
    // (4: a team message, refused without a team; 8: out of range)
    for (const bad of [4, 8, -1, 1.5, '1', null]) {
      (rm as unknown as { rooms: Map<string, { players: Map<string, { lastQuickAt?: number }> }> }).rooms
        .get(code)!
        .players.forEach((p) => (p.lastQuickAt = 0));
      sock.trigger('chat:quick', bad);
    }
    assert.equal(sent().length, 1, 'out-of-range or non-integer indexes are ignored');
    const outsider = connect('q2');
    outsider.trigger('chat:quick', 0);
    assert.equal(sent().length, 1, 'not in a room: nothing sent');
  } finally {
    rm.dispose();
  }
});

test('a host who reloads (F5) keeps the role; one who does not come back hands it over', () => {
  const { rm, connect } = createHarness();
  try {
    type Internals = {
      rooms: Map<string, import('./types').ServerRoom>;
      tickRoom: (room: import('./types').ServerRoom, now: number, dt: number, send: boolean) => void;
    };
    const join = (id: string, token: string, mode: 'create' | 'join', code = '') => {
      const sock = connect(id);
      let roomCode = code;
      let playerId = '';
      sock.trigger(
        'room:join',
        {
          mode,
          roomCode: code,
          nickname: id,
          cosmetics: { planeId: 'plastic_jet', paintId: 'red', stickerId: 'star' },
          sessionToken: token,
        },
        (res: { ok: boolean; room?: RoomState; playerId?: string }) => {
          roomCode = res.room?.code ?? roomCode;
          playerId = res.playerId ?? '';
        }
      );
      return { sock, code: roomCode, playerId };
    };
    const host = join('h1', 'tok_host', 'create');
    const friend = join('f1', 'tok_friend', 'join', host.code);
    const internals = rm as unknown as Internals;
    const room = internals.rooms.get(host.code)!;
    const hostPlayer = () => room.players.get(host.playerId)!;
    assert.equal(hostPlayer().isHost, true);

    // F5: the socket drops, a new one comes back with the same session
    host.sock.trigger('disconnect');
    assert.equal(hostPlayer().isHost, true, 'kept during the reload');
    internals.tickRoom(room, Date.now() + 2000, 1 / 30, false);
    assert.equal(hostPlayer().isHost, true);
    const back = join('h2', 'tok_host', 'join', host.code);
    assert.equal(back.playerId, host.playerId, 'same pilot');
    assert.equal(hostPlayer().isHost && hostPlayer().connected, true);

    // Gone for good: after the grace, the friend takes over
    back.sock.trigger('disconnect');
    internals.tickRoom(room, Date.now() + HOST_DROP_GRACE_MS + 500, 1 / 30, false);
    assert.equal(hostPlayer().isHost, false);
    assert.equal(room.players.get(friend.playerId)!.isHost, true);
  } finally {
    rm.dispose();
  }
});

test('team messages and enemy signals: only the team gets them, an ally or a fallen plane cannot be signalled', () => {
  const { io, rm, connect } = createHarness();
  try {
    type Internals = {
      rooms: Map<string, import('./types').ServerRoom>;
    };
    const join = (id: string, mode: 'create' | 'join', code = '') => {
      const sock = connect(id);
      let roomCode = code;
      let playerId = '';
      sock.trigger(
        'room:join',
        {
          mode,
          roomCode: code,
          nickname: id,
          cosmetics: { planeId: 'plastic_jet', paintId: 'red', stickerId: 'star' },
          sessionToken: 'tok_' + id,
        },
        (res: { ok: boolean; room?: RoomState; playerId?: string }) => {
          roomCode = res.room?.code ?? roomCode;
          playerId = res.playerId ?? '';
        }
      );
      return { sock, code: roomCode, playerId };
    };
    const a = join('ta', 'create');
    const b = join('tb', 'join', a.code);
    const c = join('tc', 'join', a.code);
    const room = (rm as unknown as Internals).rooms.get(a.code)!;
    const pa = room.players.get(a.playerId)!;
    const pb = room.players.get(b.playerId)!;
    const pc = room.players.get(c.playerId)!;
    pa.team = 'red';
    pb.team = 'red';
    pc.team = 'blue';
    room.settings.mode = 'last_plane_teams';

    const quick = () => io.broadcasts.filter((x) => x.event === 'chat:quick');
    a.sock.trigger('chat:quick', 5);
    assert.deepEqual(
      quick().map((x) => x.room).sort(),
      [pa.socketId, pb.socketId].sort(),
      'a team message goes to the team sockets only'
    );
    assert.equal((quick()[0].payload as { teamOnly?: boolean }).teamOnly, true);

    const signals = () => io.broadcasts.filter((x) => x.event === 'chat:signal');
    room.phase = 'playing';
    a.sock.trigger('chat:signal', pb.id);
    assert.equal(signals().length, 0, 'an ally cannot be signalled');
    pc.sim.alive = false;
    a.sock.trigger('chat:signal', pc.id);
    assert.equal(signals().length, 0, 'nor a plane already down');
    pc.sim.alive = true;
    a.sock.trigger('chat:signal', 'nobody');
    a.sock.trigger('chat:signal', pc.id);
    assert.deepEqual(signals().map((x) => x.room).sort(), [pa.socketId, pb.socketId].sort());
    assert.equal((signals()[0].payload as { targetName: string }).targetName, 'tc');
    a.sock.trigger('chat:signal', pc.id);
    assert.equal(signals().length, 2, 'cooldown');
  } finally {
    rm.dispose();
  }
});

test('after a match the host can go back to the lobby: same room and pilots, settings and planes can change', () => {
  const { rm, connect } = createHarness();
  try {
    const host = connect('h1');
    const friend = connect('f1');
    let joined: { ok: boolean; room?: RoomState; playerId?: string } = { ok: false };
    host.trigger(
      'room:join',
      { mode: 'create', nickname: 'Hote', cosmetics: { planeId: 'plastic_jet', paintId: 'red', stickerId: 'star' }, sessionToken: 'tok_h', isPrivate: true },
      (res: typeof joined) => (joined = res)
    );
    assert.ok(joined.ok && joined.room);
    const code = joined.room!.code;
    let friendJoined: { ok: boolean; playerId?: string } = { ok: false };
    friend.trigger(
      'room:join',
      { mode: 'join', roomCode: code, nickname: 'Ami', cosmetics: { planeId: 'foam_glider', paintId: 'blue', stickerId: 'star' }, sessionToken: 'tok_f' },
      (res: typeof friendJoined) => (friendJoined = res)
    );
    assert.ok(friendJoined.ok);
    const room = (rm as unknown as { rooms: Map<string, { phase: string; settings: { mapId: string }; players: Map<string, { isBot: boolean; cosmetics: { planeId: string } }> }> }).rooms.get(code)!;
    host.trigger('room:startMatch');
    assert.notEqual(room.phase, 'lobby');
    room.phase = 'match_end';

    // Only the host decides
    friend.trigger('room:backToLobby');
    assert.equal(room.phase, 'match_end');
    host.trigger('room:backToLobby');
    assert.equal(room.phase, 'lobby');
    assert.equal(Array.from(room.players.values()).filter((p) => !p.isBot).length, 2, 'nobody lost');

    // Back in the lobby: the host changes the room, the friend changes plane, and they launch again
    host.trigger('room:updateSettings', { mapId: 'garage' });
    assert.equal(room.settings.mapId, 'garage');
    friend.trigger('room:updateCosmetics', { planeId: 'paper_plane', paintId: 'blue', stickerId: 'star' });
    assert.equal(room.players.get(friendJoined.playerId!)!.cosmetics.planeId, 'paper_plane');
    host.trigger('room:startMatch');
    assert.equal(room.phase, 'countdown');
  } finally {
    rm.dispose();
  }
});

test('robustness: a broken message or a failing room does not bring the server down', () => {
  const { io, rm, connect } = createHarness();
  try {
    const sock = connect('s1');
    let joined: { ok: boolean; room?: RoomState } = { ok: false };
    sock.trigger(
      'room:join',
      { mode: 'create', nickname: 'Hote', cosmetics: { planeId: 'plastic_jet', paintId: 'red', stickerId: 'star' }, sessionToken: 'tok_r' },
      (res: typeof joined) => (joined = res)
    );
    const code = joined.room!.code;
    // A message whose reading throws (hostile payload): logged, not thrown
    const hostile = {};
    Object.defineProperty(hostile, 'mode', {
      get() {
        throw new Error('boom');
      },
      enumerable: true,
    });
    const errors: unknown[] = [];
    const original = console.error;
    console.error = (...args: unknown[]) => errors.push(args);
    try {
      assert.doesNotThrow(() => sock.trigger('room:updateSettings', hostile));
    } finally {
      console.error = original;
    }
    assert.ok(errors.length > 0, 'the error is logged');

    // A room whose tick failed: back to its lobby with a message, players kept
    const internal = rm as unknown as {
      rooms: Map<string, { phase: string; players: Map<string, unknown> }>;
      recoverRoom: (room: unknown, err: unknown) => void;
    };
    const room = internal.rooms.get(code)!;
    sock.trigger('room:startMatch');
    console.error = () => {};
    try {
      internal.recoverRoom(room, new Error('tick'));
    } finally {
      console.error = original;
    }
    assert.equal(room.phase, 'lobby');
    assert.ok(room.players.size > 0);
    assert.ok(io.broadcasts.some((b) => b.room === code && b.event === 'room:error'));
  } finally {
    rm.dispose();
  }
});

test('after a server restart, coming back to a vanished room recreates it with the same code and settings', () => {
  const { rm, connect } = createHarness();
  try {
    const sock = connect('s1');
    let res: { ok: boolean; room?: RoomState; restored?: boolean; error?: string } = { ok: false };
    const cosmetics = { planeId: 'plastic_jet', paintId: 'red', stickerId: 'star' };
    // Without « restore », an unknown code is an error as before
    sock.trigger('room:join', { mode: 'join', roomCode: 'ZZQQX', nickname: 'Ami', cosmetics, sessionToken: 't1' }, (r: typeof res) => (res = r));
    assert.equal(res.ok, false);
    sock.trigger(
      'room:join',
      {
        mode: 'join',
        roomCode: 'ZZQQX',
        nickname: 'Ami',
        cosmetics,
        sessionToken: 't1',
        restore: { mapId: 'garage', mode: 'king_of_sky', isPrivate: true, lives: 5 },
      },
      (r: typeof res) => (res = r)
    );
    assert.ok(res.ok && res.restored);
    assert.equal(res.room!.code, 'ZZQQX');
    assert.equal(res.room!.settings.mapId, 'garage');
    assert.equal(res.room!.settings.mode, 'king_of_sky');
    assert.equal(res.room!.players.find((p) => !p.isBot)?.isHost, true, 'the first one back hosts it');
    // A friend coming back joins the same room (no second copy)
    const friend = connect('s2');
    let res2: typeof res = { ok: false };
    friend.trigger(
      'room:join',
      { mode: 'join', roomCode: 'ZZQQX', nickname: 'Pote', cosmetics, sessionToken: 't2', restore: { mapId: 'desk', isPrivate: true } },
      (r: typeof res) => (res2 = r)
    );
    assert.ok(res2.ok && !res2.restored);
    assert.equal(res2.room!.settings.mapId, 'garage', 'the room as it was recreated');
  } finally {
    rm.dispose();
  }
});

test('night variant: the host picks day / night / random, the public room draws it, the first flight stays by day', () => {
  const { rm, connect } = createHarness();
  try {
    const host = connect('n1');
    let joined: { ok: boolean; room?: RoomState } = { ok: false };
    host.trigger(
      'room:join',
      { mode: 'create', nickname: 'Hote', cosmetics: { planeId: 'plastic_jet', paintId: 'red', stickerId: 'star' }, sessionToken: 'tok_n' },
      (res: typeof joined) => (joined = res)
    );
    assert.equal(joined.room!.settings.timeOfDay, 'day', 'private rooms start by day');
    assert.equal(joined.room!.night, false);
    const room = (rm as unknown as { rooms: Map<string, { night: boolean; settings: { timeOfDay: string } }> }).rooms.get(
      joined.room!.code
    )!;
    host.trigger('room:updateSettings', { timeOfDay: 'night' });
    assert.equal(room.settings.timeOfDay, 'night');
    assert.equal(room.night, true, 'shown at night right away in the lobby');
    host.trigger('room:updateSettings', { timeOfDay: 'dusk' });
    host.trigger('room:updateSettings', { timeOfDay: { toString: () => 'day' } });
    assert.equal(room.settings.timeOfDay, 'night', 'unknown values are ignored');
    host.trigger('room:startMatch');
    assert.equal(room.night, true);

    const quick = connect('n2');
    let q: { ok: boolean; room?: RoomState } = { ok: false };
    quick.trigger(
      'room:join',
      { mode: 'quick', nickname: 'Passant', cosmetics: { planeId: 'plastic_jet', paintId: 'blue', stickerId: 'star' }, sessionToken: 'tok_q' },
      (res: typeof q) => (q = res)
    );
    assert.equal(q.room!.settings.timeOfDay, 'random', 'the public room draws day or night at each match');
  } finally {
    rm.dispose();
  }
});

test('night variant: day, night, a draw for « random », always day for the first flight', () => {
  const base = {
    mode: 'last_plane_ffa',
    mapId: 'desk',
    livesPerRound: 3,
    botsEnabled: true,
    botDifficulty: 'normal',
    maxPlayers: 12,
    friendlyFire: false,
    isPrivate: true,
    dayRule: 'none',
  } as const;
  assert.equal(resolveNight({ ...base, timeOfDay: 'day' }), false);
  assert.equal(resolveNight({ ...base, timeOfDay: 'night' }), true);
  assert.equal(resolveNight({ ...base, timeOfDay: 'random' }, () => 0.2), true);
  assert.equal(resolveNight({ ...base, timeOfDay: 'random' }, () => 0.8), false);
  assert.equal(resolveNight({ ...base, mode: 'tutorial', timeOfDay: 'night' }), false);
});

const COSMETICS = { planeId: 'plastic_jet', paintId: 'red', stickerId: 'star' } as const;

function joinVia(sock: FakeSocket, payload: Record<string, unknown>) {
  let res: { ok: boolean; room?: RoomState; playerId?: string; error?: string } = { ok: false };
  sock.trigger('room:join', { cosmetics: COSMETICS, ...payload }, (r: typeof res) => (res = r));
  return res;
}

test('host tools: pass the host role, remove a pilot from a private room (not from the public one)', () => {
  const { rm, connect } = createHarness();
  try {
    const host = connect('h1');
    const created = joinVia(host, { mode: 'create', nickname: 'Hôte', sessionToken: 'tok_h' });
    const code = created.room!.code;
    const friend = connect('f1');
    const joined = joinVia(friend, { mode: 'join', roomCode: code, nickname: 'Ami', sessionToken: 'tok_f' });
    const room = (rm as unknown as { rooms: Map<string, { players: Map<string, { isHost: boolean }> }> }).rooms.get(code)!;

    // Only the host may hand over its role
    friend.trigger('room:transferHost', created.playerId);
    assert.equal(room.players.get(created.playerId!)!.isHost, true);
    host.trigger('room:transferHost', joined.playerId);
    assert.equal(room.players.get(joined.playerId!)!.isHost, true);
    assert.equal(room.players.get(created.playerId!)!.isHost, false);

    // The new host removes the old one: told why, and cannot come back for a while
    friend.trigger('room:kick', created.playerId);
    assert.equal(room.players.has(created.playerId!), false);
    assert.ok(host.emittedToSocket.some((e) => e.event === 'room:kicked' && e.args[0] === 'host'));
    const back = joinVia(host, { mode: 'join', roomCode: code, nickname: 'Hôte', sessionToken: 'tok_h' });
    assert.equal(back.ok, false);
    assert.match(back.error ?? '', /retiré/);
    friend.trigger('room:kick', joined.playerId);
    assert.equal(room.players.has(joined.playerId!), true, 'not oneself');

    // Public room: no removal by its host
    const a = connect('pa');
    const pa = joinVia(a, { mode: 'quick', nickname: 'A', sessionToken: 'tok_pa' });
    const b = connect('pb');
    const pb = joinVia(b, { mode: 'quick', nickname: 'B', sessionToken: 'tok_pb' });
    assert.equal(pa.room!.code, pb.room!.code);
    a.trigger('room:kick', pb.playerId);
    const pub = (rm as unknown as { rooms: Map<string, { players: Map<string, unknown> }> }).rooms.get(pa.room!.code)!;
    assert.equal(pub.players.has(pb.playerId!), true);
  } finally {
    rm.dispose();
  }
});

test('maître du jeu: off without token, wrong tokens limited, then kick / ban / close anywhere', () => {
  const off = createHarness();
  try {
    const s = off.connect('x');
    let r: { ok: boolean; error?: string } = { ok: true };
    s.trigger('mj:auth', 'nimporte-quel-jeton-long', (res: typeof r) => (r = res));
    assert.equal(r.ok, false);
    assert.match(r.error ?? '', /MAITRE_DU_JEU_TOKEN/);
  } finally {
    off.rm.dispose();
  }

  const TOKEN = 'jeton-de-test-tres-secret';
  const { rm, connect, io } = createHarness({ gameMasterToken: TOKEN });
  try {
    const mj = connect('mj');
    let res: { ok: boolean; error?: string; rooms?: Array<{ code: string; players: Array<{ id: string }> }>; bans?: Array<{ id: string }> } = { ok: false };
    const act = (action: unknown) => {
      mj.trigger('mj:action', action, (r: typeof res) => (res = r));
      return res;
    };
    assert.equal(act({ type: 'overview' }).ok, false, 'not signed in yet');
    mj.trigger('mj:auth', 'mauvais-jeton-xxxxxxxx', (r: typeof res) => (res = r));
    assert.equal(res.ok, false);
    mj.trigger('mj:auth', TOKEN, (r: typeof res) => (res = r));
    assert.equal(res.ok, true);

    // A pilot in a private room, removed then banned
    const p = connect('p1');
    const created = joinVia(p, { mode: 'create', nickname: 'Embêteur', sessionToken: 'tok_p' });
    const code = created.room!.code;
    const over = act({ type: 'overview' });
    assert.ok(over.rooms!.some((room) => room.code === code && room.players.some((pl) => pl.id === created.playerId)));
    const other = connect('p2');
    const o = joinVia(other, { mode: 'join', roomCode: code, nickname: 'Sage', sessionToken: 'tok_o' });
    act({ type: 'ban', roomCode: code, playerId: created.playerId, minutes: 30 });
    assert.equal(res.ok, true);
    assert.ok(p.emittedToSocket.some((e) => e.event === 'room:kicked' && e.args[0] === 'banned'));
    assert.equal(res.bans!.length, 1);
    const again = joinVia(p, { mode: 'quick', nickname: 'Embêteur', sessionToken: 'tok_p' });
    assert.equal(again.ok, false, 'banned: no room at all');
    act({ type: 'unban', banId: res.bans![0].id });
    assert.equal(res.bans!.length, 0);
    assert.equal(joinVia(p, { mode: 'join', roomCode: code, nickname: 'Embêteur', sessionToken: 'tok_p' }).ok, true);

    // Announcement to everyone, then the room closed: everyone back to the menu
    const sent: unknown[] = [];
    (io as unknown as { emit: (e: string, t: unknown) => void }).emit = (e, t) => {
      if (e === 'mj:announce') sent.push(t);
    };
    act({ type: 'announce', text: '  Bonne soirée !  ' });
    assert.deepEqual(sent, ['Bonne soirée !']);
    act({ type: 'close', roomCode: code });
    assert.equal(res.ok, true);
    assert.ok(other.emittedToSocket.some((e) => e.event === 'room:kicked' && e.args[0] === 'closed'));
    assert.equal(res.rooms!.some((room) => room.code === code), false);
    assert.equal(o.ok, true);

    // Too many wrong tokens from one address: even the right one waits
    const guesser = connect('g');
    for (let i = 0; i < 5; i++) guesser.trigger('mj:auth', `faux-jeton-numero-${i}`, (r: typeof res) => (res = r));
    guesser.trigger('mj:auth', TOKEN, (r: typeof res) => (res = r));
    assert.equal(res.ok, false);
    assert.match(res.error ?? '', /essais/);
  } finally {
    rm.dispose();
  }
});

test('robustness: one address cannot create rooms without limit', () => {
  const { rm, connect } = createHarness();
  try {
    const sock = connect('spam');
    for (let i = 0; i < ROOM_CREATIONS_PER_MINUTE; i++) {
      assert.equal(joinVia(sock, { mode: 'create', nickname: 'Pilote', sessionToken: 'tok_spam' }).ok, true);
    }
    const refused = joinVia(sock, { mode: 'create', nickname: 'Pilote', sessionToken: 'tok_spam' });
    assert.equal(refused.ok, false);
    assert.match(refused.error ?? '', /réessaie/);
    // Someone else still can
    assert.equal(joinVia(connect('other'), { mode: 'create', nickname: 'Autre', sessionToken: 'tok_o' }).ok, true);
  } finally {
    rm.dispose();
  }
});

test('robustness: the same pilot opening the room in a second tab takes the seat, the first tab is told', () => {
  const { rm, connect } = createHarness();
  try {
    const tab1 = connect('tab1');
    const created = joinVia(tab1, { mode: 'create', nickname: 'Pilote', sessionToken: 'tok_same' });
    const tab2 = connect('tab2');
    const again = joinVia(tab2, { mode: 'join', roomCode: created.room!.code, nickname: 'Pilote', sessionToken: 'tok_same' });
    assert.equal(again.ok, true);
    assert.equal(again.playerId, created.playerId, 'same seat');
    assert.ok(tab1.emittedToSocket.some((e) => e.event === 'room:kicked' && e.args[0] === 'elsewhere'));
  } finally {
    rm.dispose();
  }
});
