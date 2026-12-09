import test from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'socket.io';
import { MAP_ORDER, MAPS } from '../shared/maps/index';
import { KING_TARGET, RACE_LAPS, canShoot, getRaceCourse, isRaceMode, raceLaps, roundDuration } from '../shared/objectives';
import { powersAllowed } from '../shared/planePowers';
import { canDamageTarget } from '../shared/rules';
import type { BotDifficulty, ClientToServerEvents, GameModeId, MapId, ServerToClientEvents } from '../shared/types';
import { stepRoomTick, type LoopCallbacks } from './gameLoop';
import { RoomManager } from './roomManager';
import { escalationRoundOutcome, onEscalationKill } from './escalation';
import { carriesFirecracker, firecrackerRoundOutcome, passFirecrackerByPellet, stepFirecracker } from './firecracker';
import { FIRECRACKER_FIRST_DELAY, FIRECRACKER_FUSE_MAX, FIRECRACKER_NEXT_DELAY } from '../shared/firecracker';
import { ESCALATION_LADDER, escalationStep } from '../shared/escalation';
import type { ServerRoom } from './types';

/**
 * Whole rounds played by bots only, tick by tick (no timers, no sockets): the objective modes must
 * be winnable in every room — a ring the bots cannot reach or a zone nobody can hold shows up here.
 */
interface RoomManagerInternals {
  createRoom(isPrivate: boolean): ServerRoom;
  syncBots(room: ServerRoom): void;
  startMatch(room: ServerRoom): void;
}

const noop: LoopCallbacks = { emitRoomState() {}, emitSnapshot() {}, emitHit() {}, emitKillFeed() {} };

function playRound(mode: GameModeId, mapId: MapId, planes: number, difficulty: BotDifficulty) {
  const io = { to: () => ({ emit() {} }), emit() {}, sockets: { sockets: new Map() } };
  const rm = new RoomManager(io as unknown as Server<ClientToServerEvents, ServerToClientEvents>);
  rm.dispose();
  const internals = rm as unknown as RoomManagerInternals;
  const room = internals.createRoom(true);
  room.settings.mode = mode;
  room.settings.mapId = mapId;
  room.settings.maxPlayers = planes;
  room.settings.botDifficulty = difficulty;
  internals.syncBots(room);
  internals.startMatch(room);
  const dt = 1 / 30;
  let seconds = 0;
  while (room.phase !== 'round_end' && room.phase !== 'match_end' && seconds < 220) {
    stepRoomTick(room, dt, noop);
    seconds += dt;
  }
  return { seconds, room, players: Array.from(room.players.values()) };
}

test('ring race: bots get round the course in every room', () => {
  for (const mapId of MAP_ORDER) {
    const ringsPerLap = getRaceCourse(MAPS[mapId]).length;
    const { players } = playRound('ring_race', mapId, 2, 'normal');
    const best = Math.max(...players.map((p) => p.objective));
    assert.equal(best, ringsPerLap * RACE_LAPS, `${mapId}: a bot finishes the ${RACE_LAPS} laps`);
    for (const p of players) {
      assert.ok(p.objective >= ringsPerLap, `${mapId}: ${p.nickname} completes at least one lap (${p.objective})`);
    }
  }
});

test('armed race: 3 laps with guns, items along the track, bots still get round', () => {
  assert.ok(isRaceMode('armed_race') && canShoot('armed_race') && powersAllowed('armed_race'));
  assert.ok(!canShoot('ring_race'));
  assert.ok(canDamageTarget('armed_race', false, 'a', 'none', 'b', 'none'));
  assert.ok(!canDamageTarget('ring_race', false, 'a', 'none', 'b', 'none'));
  assert.equal(raceLaps('armed_race'), 3);
  for (const mapId of ['desk', 'living_room'] as const) {
    const ringsPerLap = getRaceCourse(MAPS[mapId]).length;
    const { players, room } = playRound('armed_race', mapId, 3, 'normal');
    assert.ok(room.powerUpSpots.length > MAPS[mapId].powerUpSpots.length, `${mapId}: items laid along the track`);
    const best = Math.max(...players.map((p) => p.objective));
    assert.ok(best >= ringsPerLap * 2, `${mapId}: a bot gets round at least two laps (${best})`);
  }
});

test('toy escalation: everyone starts in the bomber, each kill climbs the ladder, a kill in the paper plane wins', () => {
  const io = { to: () => ({ emit() {} }), emit() {}, sockets: { sockets: new Map() } };
  const rm = new RoomManager(io as unknown as Server<ClientToServerEvents, ServerToClientEvents>);
  rm.dispose();
  const internals = rm as unknown as RoomManagerInternals;
  const room = internals.createRoom(true);
  room.settings.mode = 'toy_escalation';
  room.settings.mapId = 'desk';
  room.settings.maxPlayers = 4;
  internals.syncBots(room);
  internals.startMatch(room);
  const [a, b] = Array.from(room.players.values());
  for (const p of room.players.values()) assert.equal(p.cosmetics.planeId, ESCALATION_LADDER[0], 'everyone in the bomber');
  // Five kills: up to the paper plane, with a full hull each time
  for (let i = 1; i < ESCALATION_LADDER.length; i++) {
    onEscalationKill(room, a, b, noop);
    assert.equal(a.cosmetics.planeId, ESCALATION_LADDER[i]);
    assert.equal(a.sim.hp, a.sim.maxHp);
  }
  assert.equal(escalationRoundOutcome(room), null, 'not over yet');
  // A kill with the paper plane wins the round
  onEscalationKill(room, a, b, noop);
  assert.equal(escalationRoundOutcome(room)?.winnerId, a.id);
  // Bots alone: someone climbs the ladder
  const round = playRound('toy_escalation', 'desk', 4, 'normal');
  const top = Math.max(...round.players.map((p) => escalationStep(p.cosmetics.planeId)));
  assert.ok(top >= 1 || round.room.phase !== 'playing', `a bot climbed (step ${top})`);
});

test('firecracker tag: lit after a moment, passed by touch or pellet (no straight return), the carrier blows up, the last pilot wins', () => {
  const io = { to: () => ({ emit() {} }), emit() {}, sockets: { sockets: new Map() } };
  const rm = new RoomManager(io as unknown as Server<ClientToServerEvents, ServerToClientEvents>);
  rm.dispose();
  const internals = rm as unknown as RoomManagerInternals;
  const room = internals.createRoom(true);
  room.settings.mode = 'firecracker_tag';
  room.settings.mapId = 'desk';
  room.settings.maxPlayers = 3;
  internals.syncBots(room);
  internals.startMatch(room);
  room.phase = 'playing';
  const all = Array.from(room.players.values());
  const [a, b, c] = all;
  assert.ok(!canDamageTarget('firecracker_tag', false, a.id, 'none', b.id, 'none'), 'planes do not hurt each other');
  assert.ok(a.sim.lives > 3, 'a crash costs only a respawn');
  // Lit after the first delay, on the first pilot drawn
  stepFirecracker(room, all, 1, noop, () => 0);
  assert.equal(room.firecracker?.carrierId, null);
  stepFirecracker(room, all, FIRECRACKER_FIRST_DELAY, noop, () => 0);
  assert.equal(room.firecracker?.carrierId, a.id);
  // Spread the planes out, then « a » touches « b »
  a.sim.x = 0; a.sim.z = 0; b.sim.x = 300; b.sim.z = 0; c.sim.x = -300; c.sim.z = 0;
  for (const p of all) { p.sim.y = 200; p.sim.alive = true; }
  stepFirecracker(room, all, 0.1, noop);
  assert.equal(room.firecracker?.carrierId, a.id, 'nobody close');
  b.sim.x = 4;
  stepFirecracker(room, all, 0.1, noop);
  assert.equal(room.firecracker?.carrierId, b.id, 'passed on touch');
  // « b » cannot give it straight back to « a »…
  stepFirecracker(room, all, 0.1, noop);
  assert.equal(room.firecracker?.carrierId, b.id, 'no straight return');
  // …but its pellet passes it to « c »
  assert.ok(carriesFirecracker(room, b.id));
  assert.ok(passFirecrackerByPellet(room, b.id, c, noop));
  assert.equal(room.firecracker?.carrierId, c.id);
  assert.ok(!passFirecrackerByPellet(room, b.id, a, noop), 'only the carrier passes it');
  // The fuse runs out: « c » is out of the round, the others score
  c.sim.x = -300;
  const scoreA = a.score;
  stepFirecracker(room, all, FIRECRACKER_FUSE_MAX + 1, noop);
  assert.equal(c.sim.lives, 0);
  assert.equal(c.sim.alive, false);
  assert.ok(a.score > scoreA);
  assert.equal(firecrackerRoundOutcome(room), null, 'two pilots left');
  // Next one lit on a survivor, then it blows: one pilot left, it wins
  stepFirecracker(room, all, FIRECRACKER_NEXT_DELAY + 0.1, noop, () => 0);
  const carrier = room.firecracker?.carrierId;
  assert.ok(carrier === a.id || carrier === b.id);
  stepFirecracker(room, all, FIRECRACKER_FUSE_MAX + 1, noop);
  const winner = carrier === a.id ? b : a;
  assert.equal(firecrackerRoundOutcome(room)?.winnerId, winner.id);
  // Bots alone: a whole round ends with a winner
  const round = playRound('firecracker_tag', 'desk', 4, 'normal');
  assert.ok(round.room.phase !== 'playing', `the round ended (${round.seconds.toFixed(0)} s)`);
  assert.ok(round.players.filter((p) => p.sim.lives > 0).length <= 1, 'one pilot left at most');
});

test('king of the sky: a duel is won on the target before the time runs out in every room', () => {
  for (const mapId of MAP_ORDER) {
    const { seconds, players } = playRound('king_of_sky', mapId, 2, 'normal');
    const best = Math.max(...players.map((p) => p.objective));
    assert.ok(best >= KING_TARGET - 1e-6, `${mapId}: someone reaches ${KING_TARGET} s (${best.toFixed(1)})`);
    assert.ok(seconds < roundDuration('king_of_sky'), `${mapId}: won after ${seconds.toFixed(0)} s`);
  }
});

test('first flight (tutorial): private rooms only, solo without bots, never ends on its own', () => {
  const io = { to: () => ({ emit() {} }), emit() {}, sockets: { sockets: new Map() } };
  const rm = new RoomManager(io as unknown as Server<ClientToServerEvents, ServerToClientEvents>);
  rm.dispose();
  const internals = rm as unknown as RoomManagerInternals & {
    applySettings(room: ServerRoom, partial: Partial<ServerRoom['settings']>): void;
  };
  // The shared quick-play room refuses it
  const publicRoom = internals.createRoom(false);
  internals.applySettings(publicRoom, { mode: 'tutorial' });
  assert.equal(publicRoom.settings.mode, 'last_plane_ffa');

  const room = internals.createRoom(true);
  internals.syncBots(room);
  assert.ok(Array.from(room.players.values()).some((p) => p.isBot), 'bots by default');
  internals.applySettings(room, { mode: 'tutorial' });
  internals.syncBots(room);
  assert.equal(Array.from(room.players.values()).filter((p) => p.isBot).length, 0, 'tutorial: no bots');
  internals.startMatch(room);
  const dt = 1 / 30;
  for (let t = 0; t < 400; t += dt) stepRoomTick(room, dt, noop);
  assert.equal(room.phase, 'playing', 'still flying after 400 s (no winner, no sudden death)');
  assert.equal(room.suddenDeath, false);
});
