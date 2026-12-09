import { quatFromYaw } from '../shared/flightPhysics';
import type { MapDefinition } from '../shared/maps/types';
import { getSockBases, spawnsNear } from '../shared/objectives';
import type { RoundOutcome } from '../shared/rules';
import {
  SOCK_CAPTURE_POINTS,
  SOCK_CAPTURE_RADIUS,
  SOCK_GRAB_RADIUS,
  SOCK_RETURN_POINTS,
  SOCK_RETURN_TIME,
  SOCK_TAKE_POINTS,
  SOCK_TARGET,
  SOCK_TEAM_POINTS,
  isSockTeam,
  sockOutcome,
  type SockState,
  type SockTeam,
} from '../shared/sockSteal';
import type { KillFeedEntry } from '../shared/types';
import type { LoopCallbacks } from './loop/callbacks';
import type { ServerPlayer, ServerRoom } from './types';

/** « Vole la chaussette », server side (rules in shared/sockSteal.ts). */

function homeSock(base: { x: number; y: number; z: number }): SockState {
  return { x: base.x, y: base.y, z: base.z, carrierId: null, home: true, returnIn: 0 };
}

/** New round: both socks at home, no capture yet. */
export function resetSocks(room: ServerRoom, map: MapDefinition): void {
  const bases = getSockBases(map);
  room.socks = { red: homeSock(bases.red), blue: homeSock(bases.blue), captures: { red: 0, blue: 0 }, target: SOCK_TARGET };
}

/** A plane taking off in « Vole la chaussette »: at one of the spawn points closest to its base. */
export function placeNearBase(player: ServerPlayer, map: MapDefinition, n: number): void {
  if (!isSockTeam(player.team)) return;
  const bases = getSockBases(map);
  const order = spawnsNear(map, bases[player.team]);
  const half = Math.max(1, Math.ceil(order.length / 2));
  const sp = map.spawns[order[Math.abs(n) % half]];
  // Facing the middle of the room
  const sb = map.softBounds;
  const yaw = Math.atan2(-((sb.minX + sb.maxX) / 2 - sp.x), -((sb.minZ + sb.maxZ) / 2 - sp.z));
  const [qx, qy, qz, qw] = quatFromYaw(yaw);
  Object.assign(player.sim, { x: sp.x, y: sp.y, z: sp.z, qx, qy, qz, qw });
}

function feed(room: ServerRoom, now: number, event: NonNullable<KillFeedEntry['sockEvent']>, team: SockTeam, who: ServerPlayer | null): KillFeedEntry {
  return {
    id: `${now}-${Math.random().toString(36).slice(2, 7)}`,
    killerName: who?.nickname ?? '',
    killerTeam: who?.team ?? 'none',
    victimName: '',
    victimTeam: team,
    reason: 'sock',
    sockEvent: event,
    sockTeam: team,
    timestamp: now,
  };
}

/** One tick: carried socks follow their carrier, captures, drops, returns, grabs. */
export function stepSocks(room: ServerRoom, all: ServerPlayer[], map: MapDefinition, dt: number, callbacks: LoopCallbacks): void {
  const socks = room.socks;
  if (!socks) return;
  const bases = getSockBases(map);
  const now = Date.now();
  let changed = false;
  const floor = map.hardBounds.minY + 8;

  for (const team of ['red', 'blue'] as const) {
    const sock = socks[team];
    if (sock.carrierId) {
      const c = room.players.get(sock.carrierId);
      if (!c || !c.sim.alive || c.team === team || !isSockTeam(c.team)) {
        // Shot down (or gone): the sock falls where the carrier was
        if (c) {
          sock.x = c.sim.x;
          sock.y = Math.max(floor, c.sim.y);
          sock.z = c.sim.z;
        }
        sock.carrierId = null;
        sock.home = false;
        sock.returnIn = SOCK_RETURN_TIME;
        callbacks.emitKillFeed(room, feed(room, now, 'drop', team, c ?? null));
        changed = true;
        continue;
      }
      sock.x = c.sim.x;
      sock.y = c.sim.y;
      sock.z = c.sim.z;
      // The carrier has no turbo
      c.sim.boost = 0;
      c.sim.turboTimer = 0;
      const own = socks[c.team];
      const ownBase = bases[c.team];
      if (own.home && Math.hypot(c.sim.x - ownBase.x, c.sim.y - ownBase.y, c.sim.z - ownBase.z) < SOCK_CAPTURE_RADIUS) {
        socks.captures[c.team]++;
        c.objective++;
        c.score += SOCK_CAPTURE_POINTS;
        for (const mate of all) if (mate.id !== c.id && mate.team === c.team && !mate.enemyKind) mate.score += SOCK_TEAM_POINTS;
        Object.assign(sock, homeSock(bases[team]));
        callbacks.emitKillFeed(room, feed(room, now, 'capture', team, c));
        changed = true;
      }
      continue;
    }

    if (!sock.home) {
      sock.returnIn -= dt;
      if (sock.returnIn <= 0) {
        Object.assign(sock, homeSock(bases[team]));
        callbacks.emitKillFeed(room, feed(room, now, 'return', team, null));
        changed = true;
        continue;
      }
    }
    for (const p of all) {
      if (!p.sim.alive || p.enemyKind || !isSockTeam(p.team)) continue;
      if (Math.hypot(p.sim.x - sock.x, p.sim.y - sock.y, p.sim.z - sock.z) >= SOCK_GRAB_RADIUS) continue;
      if (p.team === team) {
        if (sock.home) continue;
        // A teammate of its owner sends it home
        Object.assign(sock, homeSock(bases[team]));
        p.score += SOCK_RETURN_POINTS;
        callbacks.emitKillFeed(room, feed(room, now, 'return', team, p));
        changed = true;
        break;
      }
      // An opponent takes it
      sock.carrierId = p.id;
      sock.home = false;
      sock.returnIn = 0;
      p.score += SOCK_TAKE_POINTS;
      callbacks.emitKillFeed(room, feed(room, now, 'take', team, p));
      changed = true;
      break;
    }
  }
  if (changed) callbacks.emitRoomState(room);
}

/** Round result: null while it goes on. */
export function sockRoundOutcome(room: ServerRoom): RoundOutcome | null {
  if (!room.socks) return null;
  const o = sockOutcome(room.socks.captures, room.roundTimer, room.socks.target);
  return o.finished ? { finished: true, winnerId: null, winnerTeam: o.winnerTeam, winnerName: o.winnerName } : null;
}
