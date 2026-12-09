import test from 'node:test';
import assert from 'node:assert/strict';
import { quatFromYaw } from '../../shared/flightPhysics';
import { MAPS } from '../../shared/maps/index';
import { PLANE_ARCHETYPES } from '../../shared/planes';
import type { PlayerInputState, SnapshotPlane } from '../../shared/types';
import { reconcileLocalSim, simFromSnapshot, timersOf, type InputTimers } from './localPrediction';
import { stepPlanePhysics } from '../../shared/flightPhysics';

const arch = PLANE_ARCHETYPES.plastic_jet;
const map = MAPS.desk;
const [qx, qy, qz, qw] = quatFromYaw(0);

function auth(o: Partial<SnapshotPlane> = {}): SnapshotPlane {
  return {
    id: 'me',
    team: 'none',
    x: 0,
    y: 200,
    z: 0,
    qx,
    qy,
    qz,
    qw,
    speed: arch.cruiseSpeed,
    hp: arch.maxHp,
    boost: 80,
    heat: 0,
    overheated: false,
    alive: true,
    lives: 3,
    invuln: false,
    outOfBounds: 0,
    barrelRoll: 0,
    secondaryPowerUp: null,
    secondaryUses: 0,
    shielded: false,
    turboActive: false,
    glued: false,
    magnetActive: false,
    lastAckSeq: 0,
    objective: 0,
    ...o,
  };
}

const input = (seq: number): PlayerInputState => ({
  seq,
  dt: 1 / 30,
  aimX: 0,
  aimY: 0,
  throttle: 0,
  roll: 0,
  boost: false,
  fire: false,
  useSecondary: false,
  barrelRollDir: 0,
});

test('prediction: a server update rebuilds the local plane as is', () => {
  const sim = simFromSnapshot(auth({ x: 12, hp: 40, shielded: true, secondaryPowerUp: 'magnet', secondaryUses: 1 }), arch);
  assert.equal(sim.x, 12);
  assert.equal(sim.hp, 40);
  assert.equal(sim.maxHp, arch.maxHp);
  assert.ok(sim.shieldTimer > 0 && sim.shieldHp > 0);
  assert.equal(sim.secondaryPowerUp, 'magnet');
});

test('prediction: acknowledged inputs are dropped, the others replayed on top of the server position', () => {
  const sim = simFromSnapshot(auth(), arch);
  const pending = [input(1), input(2), input(3), input(4)];
  reconcileLocalSim(sim, auth({ lastAckSeq: 2 }), pending, arch, map, 0, new Set());
  assert.deepEqual(
    pending.map((p) => p.seq),
    [3, 4]
  );
  // Two inputs replayed from the server position: the plane flew ahead (toward -Z) of it
  // and the local plane, still at the start, moved part of the way there (small gap = glide)
  assert.ok(sim.z < 0, `glides toward the replayed position (${sim.z})`);
});

test('prediction: the whole flight state follows the server — heading and speed too, not just the position', () => {
  // The server's plane points elsewhere (a steering input it skipped): before, only the position was
  // pulled back and our plane kept its own heading, flying crabwise and shooting diagonally
  const sim = simFromSnapshot(auth(), arch);
  const turned = auth({ x: 4, qx: 0, qy: Math.sin(0.3), qz: 0, qw: Math.cos(0.3), speed: arch.cruiseSpeed * 0.8 });
  reconcileLocalSim(sim, turned, [], arch, map, 0, new Set());
  assert.equal(sim.x, 4);
  assert.ok(Math.abs(sim.qy - Math.sin(0.3)) < 1e-9 && Math.abs(sim.qw - Math.cos(0.3)) < 1e-9, 'same heading as the server');
  assert.equal(sim.speed, arch.cruiseSpeed * 0.8);
  // Inputs not yet played by the server are replayed at the room time they were predicted at
  const again = simFromSnapshot(auth(), arch);
  const pending = [input(1), input(2)];
  reconcileLocalSim(again, auth({ lastAckSeq: 0 }), pending, arch, map, 0, new Set(), [3, 3.04]);
  assert.equal(pending.length, 2);
  assert.ok(again.z < 0, 'replayed ahead of the server position');
});

test('prediction: status comes from the server, with the sounds to play', () => {
  const sim = simFromSnapshot(auth({ shielded: true }), arch);
  let heard = reconcileLocalSim(sim, auth({ shielded: false, hp: 30, secondaryPowerUp: 'turbo_battery', secondaryUses: 1 }), [], arch, map, 0, new Set());
  assert.equal(sim.hp, 30);
  assert.deepEqual(heard, { pickedUp: true, shieldPopped: true });
  heard = reconcileLocalSim(sim, auth({ hp: 30, secondaryPowerUp: 'turbo_battery', secondaryUses: 1 }), [], arch, map, 0, new Set());
  assert.deepEqual(heard, { pickedUp: false, shieldPopped: false }, 'nothing new: nothing to hear');
});

test('prediction: a barrel roll in progress is replayed from the timers it had, so it does not jump at each update', () => {
  // The server plays each input 4 inputs later (~130 ms) and sends 2 updates out of 3, rounded like the snapshots
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const r3 = (n: number) => Math.round(n * 1000) / 1000;
  const server = simFromSnapshot(auth(), arch);
  const client = simFromSnapshot(auth(), arch);
  const pending: PlayerInputState[] = [];
  const times: number[] = [];
  const timers: InputTimers[] = [];
  const sent: PlayerInputState[] = [];
  let worst = 0;
  for (let seq = 1; seq <= 60; seq++) {
    const inp = { ...input(seq), aimX: 0.15, barrelRollDir: seq === 12 ? 1 : 0 } as PlayerInputState;
    timers.push(timersOf(client));
    stepPlanePhysics(client, inp, arch, map, 0, new Set());
    pending.push(inp);
    times.push(0);
    sent.push(inp);
    const k = seq - 4;
    if (k < 1) continue;
    stepPlanePhysics(server, sent[k - 1], arch, map, 0, new Set());
    if (seq % 3 === 0) continue;
    const before = { x: client.x, y: client.y, z: client.z };
    const snap = auth({
      x: r2(server.x), y: r2(server.y), z: r2(server.z),
      qx: r3(server.qx), qy: r3(server.qy), qz: r3(server.qz), qw: r3(server.qw),
      speed: r2(server.speed), barrelRoll: r2(server.barrelRollTimer), lastAckSeq: k,
    });
    reconcileLocalSim(client, snap, pending, arch, map, 0, new Set(), times, timers);
    worst = Math.max(worst, Math.hypot(client.x - before.x, client.y - before.y, client.z - before.z));
  }
  assert.ok(worst < 0.2, `largest correction ${worst.toFixed(3)} (several units before the fix)`);
});
