import { firecrackerState } from './firecracker';
import type { Server, Socket } from 'socket.io';
import { scoreRow, type ScoreRow, type ScoresUpdate } from '../shared/scores';
import { MAPS } from '../shared/maps/index';
import { PAINT_PALETTES, PLANE_ARCHETYPES, PLANE_ORDER, STICKERS } from '../shared/planes';
import {
  AuthLimiter,
  BanList,
  HOST_KICK_BLOCK_MS,
  addressKey,
  cleanAnnouncement,
  gameMasterTokenFrom,
  tokenMatches,
} from './gameMaster';
import { clientAddress } from './clientAddress';
import {
  assignBalancedTeam,
  autoBalanceTeams,
  generateRoomCode,
  isTeamMode,
  pickBotToRemoveForBalance,
  rebalanceBotTeams,
  sanitizeNickname,
} from '../shared/rules';
import { afterRoundSpawns, beforeRoundSpawns } from './modes';
import { restoreHomePlanes } from './contagion';
import type {
  ClientToServerEvents,
  MatchScoreEntry,
  PaintId,
  PlaneId,
  PlayerCosmetics,
  PlayerLobbyInfo,
  RoomSettings,
  RoomState,
  ServerToClientEvents,
  StickerId,
  GameMasterAction,
  GameMasterBanInfo,
  GameMasterResult,
  GameMasterRoomInfo,
  KickReason,
  TeamId,
} from '../shared/types';
import { pickBotCosmetics, pickBotName, pickBotPersonality } from './bots';
import { respawnsFreely, roundDuration } from '../shared/objectives';
import { encodeSnapshot } from '../shared/snapshotCodec';
import { PROTOCOL_VERSION } from '../shared/constants';
import {
  HONK_COOLDOWN_MS,
  QUICK_MESSAGE_COOLDOWN_MS,
  QUICK_MESSAGE_COUNT,
  SIGNAL_COOLDOWN_MS,
  TEAM_MESSAGE_FIRST,
} from '../shared/types';
import { canDamageTarget } from '../shared/rules';
import {
  buildCompactSnapshot,
  drawSurprisePlane,
  initRoundEntities,
  roundLives,
  spawnPlayerAtIndex,
  stepRoomTick,
} from './gameLoop';
import { DEFAULT_ROOM_SETTINGS, type ServerPlayer, type ServerRoom } from './types';
import { isDayRuleId, resolveDayRule } from '../shared/dayRules';
import { eveningBoard } from './evening';
import { castMapVote, publicRoomState, stepPublicRoom } from './publicRoom';

/** A host who drops (reload, short network loss) keeps the role this long (ms) */
export const HOST_DROP_GRACE_MS = 12000;
/** Rooms the server runs at most (each one ticks 30 times a second) */
export const MAX_ROOMS = 40;
/** Rooms one address may create per minute (a restored room after a restart does not count) */
export const ROOM_CREATIONS_PER_MINUTE = 5;
import { pickUpgrade, removeEnemies, resetSurvival, survivalState } from './survival';

type TypedIO = Server<ClientToServerEvents, ServerToClientEvents>;
type TypedSocket = Socket<ClientToServerEvents, ServerToClientEvents>;

const TARGET_BOT_FILL = 6; // Fill up to 6 planes by default when bots enabled (or up to maxPlayers)

interface RateBucket {
  windowStart: number;
  controlCount: number;
  inputCount: number;
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function finiteNumber(val: unknown, fallback = 0): number {
  const n = typeof val === 'number' ? val : Number(val);
  return Number.isFinite(n) ? n : fallback;
}

export interface RoomManagerOptions {
  /** Value of MAITRE_DU_JEU_TOKEN (the « Maître du jeu » is off without it) */
  gameMasterToken?: string | undefined;
}

export class RoomManager {
  private rooms = new Map<string, ServerRoom>();
  /** « Maître du jeu »: configured token, signed-in sockets, wrong attempts, bans */
  private readonly gameMasterToken: string | null;
  private readonly gameMasterSockets = new Set<string>();
  private readonly authLimiter = new AuthLimiter();
  private readonly bans = new BanList();
  /** Pilots removed by a room's host: « room:sessionToken » → until when they cannot come back */
  private readonly hostKicks = new Map<string, number>();
  /** When each address created its last rooms (key of the address, never the raw one) */
  private readonly roomCreations = new Map<string, number[]>();
  private lastAnnounceAt = 0;
  private socketToRoom = new Map<string, { roomCode: string; playerId: string }>();
  private rateBuckets = new Map<string, RateBucket>();
  private io: TypedIO;
  private tickInterval: NodeJS.Timeout | null = null;
  private snapshotCounter = 0;

  constructor(io: TypedIO, options: RoomManagerOptions = {}) {
    this.io = io;
    this.gameMasterToken = gameMasterTokenFrom(options.gameMasterToken);
    this.startLoop();
  }

  public getRoomCount(): number {
    return this.rooms.size;
  }

  private startLoop(): void {
    const TICK_MS = 1000 / 30; // 30 Hz authoritative tick
    let lastTime = Date.now();
    this.tickInterval = setInterval(() => {
      const now = Date.now();
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      this.snapshotCounter++;
      const shouldSendSnapshot = this.snapshotCounter % 3 !== 0; // ~20 Hz (2 of every 3 30Hz ticks)

      for (const room of this.rooms.values()) {
        try {
          this.tickRoom(room, now, dt, shouldSendSnapshot);
        } catch (err) {
          this.recoverRoom(room, err);
        }
      }
      // Periodic server-initiated RTT measurement (~every 2s) for lag compensation
      if (this.snapshotCounter % 60 === 0) this.probePings();
    }, TICK_MS);
  }

  /** One tick of one room (an error here only affects this room, see recoverRoom). */
  private tickRoom(room: ServerRoom, now: number, dt: number, shouldSendSnapshot: boolean): void {
    // Clean up disconnected humans after 30s grace window
    for (const player of Array.from(room.players.values())) {
      if (
        !player.isBot &&
        !player.connected &&
        player.disconnectedAt &&
        now - player.disconnectedAt > 30000
      ) {
        this.removePlayerFromRoom(room, player.id);
      }
    }

    // The host dropped and did not come back in time: another connected pilot takes over
    const host = Array.from(room.players.values()).find((p) => !p.isBot && p.isHost);
    if (
      host &&
      !host.connected &&
      host.disconnectedAt !== null &&
      now - host.disconnectedAt >= HOST_DROP_GRACE_MS &&
      Array.from(room.players.values()).some((p) => !p.isBot && p.connected)
    ) {
      this.reassignHostIfNeeded(room, now);
      this.broadcastRoomState(room);
    }

    if (room.players.size === 0 || !Array.from(room.players.values()).some((p) => !p.isBot && p.connected)) {
      // If no connected humans remain for 30s, prune room
      const anyRecentHuman = Array.from(room.players.values()).some(
        (p) => !p.isBot && (p.connected || (p.disconnectedAt && now - p.disconnectedAt < 30000))
      );
      if (!anyRecentHuman) {
        this.deleteRoom(room.code);
        return;
      }
    }

    // The public room starts its matches and votes for its next room by itself
    stepPublicRoom(room, now, {
      startMatch: (r) => this.startMatch(r),
      returnToLobby: (r) => this.returnToLobby(r),
      broadcast: (r) => this.broadcastRoomState(r),
    });

    if (room.phase === 'countdown' || room.phase === 'playing' || room.phase === 'round_end') {
      const wasPlaying = room.phase === 'playing';
      // Scores changed this tick: one light update at the end of the tick (none when a whole state
      // left after the last change, it already carries them)
      let scoresDirty = false;
      stepRoomTick(room, dt, {
        emitRoomState: (r) => {
          scoresDirty = false;
          this.broadcastRoomState(r);
        },
        emitScores: () => {
          scoresDirty = true;
        },
        emitSnapshot: (r, snap) => this.io.to(r.code).emit('game:snapshot', encodeSnapshot(snap)),
        emitHit: (r, ev) => this.io.to(r.code).emit('game:hit', ev),
        emitKillFeed: (r, kf) => this.io.to(r.code).emit('game:killfeed', kf),
        emitBonus: (r, bonus) => {
          const p = r.players.get(bonus.playerId);
          if (p && !p.isBot && p.connected && p.socketId) this.io.to(p.socketId).emit('game:bonus', bonus);
        },
      });

      if (scoresDirty) this.broadcastScores(room);

      // The tick that ends a round still sends its update (the last plane shot down is shown down)
      const roundJustEnded = wasPlaying && room.phase === 'round_end';
      if ((shouldSendSnapshot || roundJustEnded) && (room.phase === 'playing' || room.phase === 'countdown' || roundJustEnded)) {
        const snap = buildCompactSnapshot(room);
        this.io.to(room.code).emit('game:snapshot', encodeSnapshot(snap));
      }
    }
  }

  /** Sockets of the connected pilots of `player`'s team (itself included). */
  private teamSockets(room: ServerRoom, player: ServerPlayer): string[] {
    const out: string[] = [];
    for (const p of room.players.values()) {
      if (p.team === player.team && !p.isBot && p.connected && p.socketId) out.push(p.socketId);
    }
    return out;
  }

  /** Errors met by a room in a row recently (a room that keeps failing is closed). */
  private roomErrors = new Map<string, { count: number; since: number }>();

  /** Logs an error without stopping the server. */
  public reportError(where: string, err: unknown): void {
    const detail = err instanceof Error ? err.stack || err.message : String(err);
    console.error(`[serveur] erreur (${where}) : ${detail}`);
  }

  /**
   * A room's tick failed: the other rooms keep playing. This one goes back to its lobby (everyone
   * stays in it) with a message; if it keeps failing, it is closed.
   */
  private recoverRoom(room: ServerRoom, err: unknown): void {
    this.reportError(`salon ${room.code}`, err);
    const now = Date.now();
    const prev = this.roomErrors.get(room.code);
    const record = prev && now - prev.since < 60000 ? { count: prev.count + 1, since: prev.since } : { count: 1, since: now };
    this.roomErrors.set(room.code, record);
    try {
      if (record.count > 3) throw new Error('trop d’erreurs');
      this.returnToLobby(room);
      this.io.to(room.code).emit('room:error', 'Un incident a interrompu la partie : retour au salon, vous pouvez relancer.');
    } catch (again) {
      this.reportError(`fermeture du salon ${room.code}`, again);
      this.closeRoom(room, 'incident');
    }
  }

  /** Measures each pilot's round trip (~every 2 s) for the lag compensation. */
  private probePings(): void {
    for (const room of this.rooms.values()) {
      for (const player of room.players.values()) {
        if (player.isBot || !player.connected || !player.socketId) continue;
        const sock = this.io.sockets?.sockets?.get(player.socketId);
        if (!sock) continue;
        const sentAt = Date.now();
        sock.timeout(2000).emit('net:probe', (err: unknown) => {
          if (err) return;
          const rtt = Math.max(1, Math.min(400, Date.now() - sentAt));
          player.ping = Math.round(player.ping * 0.4 + rtt * 0.6);
        });
      }
    }
  }

  /** A new version is being deployed: tell everyone (they reconnect and find their room again). */
  public announceRestart(): void {
    this.io.emit('server:restarting');
  }

  public dispose(): void {
    if (this.tickInterval) clearInterval(this.tickInterval);
  }

  private checkRateLimit(socketId: string, kind: 'control' | 'input'): boolean {
    const now = Date.now();
    let bucket = this.rateBuckets.get(socketId);
    if (!bucket || now - bucket.windowStart >= 1000) {
      bucket = { windowStart: now, controlCount: 0, inputCount: 0 };
      this.rateBuckets.set(socketId, bucket);
    }
    if (kind === 'control') {
      bucket.controlCount++;
      return bucket.controlCount <= 25;
    }
    bucket.inputCount++;
    return bucket.inputCount <= 90;
  }

  public handleConnection(socket: TypedSocket): void {
    // A bug in one message handler must not bring the whole server (every room) down
    const rawOn = socket.on.bind(socket) as (event: string, handler: (...args: unknown[]) => unknown) => unknown;
    (socket as unknown as { on: typeof rawOn }).on = (event, handler) =>
      rawOn(event, (...args: unknown[]) => {
        try {
          return handler(...args);
        } catch (err) {
          this.reportError(`message ${event}`, err);
          return undefined;
        }
      });
    socket.emit('server:hello', { protocol: PROTOCOL_VERSION });
    socket.on('net:ping', (clientSentAt, ack) => {
      if (!this.checkRateLimit(socket.id, 'control')) return;
      if (typeof clientSentAt !== 'number' || !Number.isFinite(clientSentAt)) return;
      if (typeof ack === 'function') ack(clientSentAt);
    });

    socket.on('room:join', (payload, ack) => {
      if (!this.checkRateLimit(socket.id, 'control')) {
        if (typeof ack === 'function') {
          ack({ ok: false, error: 'Trop de requêtes. Patiente un instant.' });
        }
        return;
      }
      this.handleJoin(socket, payload, ack);
    });

    socket.on('room:leave', () => {
      if (!this.checkRateLimit(socket.id, 'control')) return;
      this.handleLeaveSocket(socket);
    });

    socket.on('room:updateSettings', (partial) => {
      if (!this.checkRateLimit(socket.id, 'control')) return;
      if (!isPlainObject(partial)) return;
      const binding = this.socketToRoom.get(socket.id);
      if (!binding) return;
      const room = this.rooms.get(binding.roomCode);
      if (!room) return;
      const player = room.players.get(binding.playerId);
      if (!player || !player.isHost || room.phase !== 'lobby') return;

      // Public room: while its pilots vote, the room is theirs to choose
      const wanted = { ...(partial as Partial<RoomSettings>) };
      if (room.mapVote) delete wanted.mapId;
      this.applySettings(room, wanted);
      this.syncBots(room);
      this.broadcastRoomState(room);
    });

    socket.on('room:setReady', (ready) => {
      if (!this.checkRateLimit(socket.id, 'control')) return;
      if (typeof ready !== 'boolean') return;
      const binding = this.socketToRoom.get(socket.id);
      if (!binding) return;
      const room = this.rooms.get(binding.roomCode);
      if (!room) return;
      const player = room.players.get(binding.playerId);
      if (!player) return;
      player.ready = ready;
      this.broadcastRoomState(room);
    });

    socket.on('room:switchTeam', (team) => {
      if (!this.checkRateLimit(socket.id, 'control')) return;
      if (team !== 'red' && team !== 'blue') return;
      const binding = this.socketToRoom.get(socket.id);
      if (!binding) return;
      const room = this.rooms.get(binding.roomCode);
      if (!room || room.phase !== 'lobby' || !isTeamMode(room.settings.mode)) return;
      const player = room.players.get(binding.playerId);
      if (!player) return;
      player.team = team;
      this.syncBots(room);
      this.broadcastRoomState(room);
    });

    socket.on('room:updateCosmetics', (cosmetics) => {
      if (!this.checkRateLimit(socket.id, 'control')) return;
      if (!isPlainObject(cosmetics)) return;
      const binding = this.socketToRoom.get(socket.id);
      if (!binding) return;
      const room = this.rooms.get(binding.roomCode);
      if (!room || room.phase !== 'lobby') return;
      const player = room.players.get(binding.playerId);
      if (!player) return;
      player.cosmetics = this.sanitizeCosmetics(cosmetics as Partial<PlayerCosmetics>);
      player.sim.maxHp = PLANE_ARCHETYPES[player.cosmetics.planeId].maxHp;
      player.sim.hp = player.sim.maxHp;
      this.broadcastRoomState(room);
    });

    socket.on('room:startMatch', () => {
      if (!this.checkRateLimit(socket.id, 'control')) return;
      const binding = this.socketToRoom.get(socket.id);
      if (!binding) return;
      const room = this.rooms.get(binding.roomCode);
      if (!room) return;
      const player = room.players.get(binding.playerId);
      if (!player || !player.isHost || room.phase !== 'lobby') return;

      this.startMatch(room);
    });

    socket.on('room:playAgain', () => {
      if (!this.checkRateLimit(socket.id, 'control')) return;
      const binding = this.socketToRoom.get(socket.id);
      if (!binding) return;
      const room = this.rooms.get(binding.roomCode);
      if (!room || room.phase !== 'match_end') return;
      const player = room.players.get(binding.playerId);
      if (!player || !player.isHost) return;
      this.startMatch(room);
    });

    socket.on('room:backToLobby', () => {
      if (!this.checkRateLimit(socket.id, 'control')) return;
      const binding = this.socketToRoom.get(socket.id);
      if (!binding) return;
      const room = this.rooms.get(binding.roomCode);
      if (!room || room.phase !== 'match_end') return;
      const player = room.players.get(binding.playerId);
      if (!player || !player.isHost) return;
      this.returnToLobby(room);
    });

    socket.on('room:voteMap', (mapId) => {
      if (!this.checkRateLimit(socket.id, 'control')) return;
      const binding = this.socketToRoom.get(socket.id);
      if (!binding) return;
      const room = this.rooms.get(binding.roomCode);
      if (!room || !room.players.has(binding.playerId)) return;
      if (castMapVote(room, binding.playerId, mapId)) this.broadcastRoomState(room);
    });

    socket.on('chat:quick', (index) => {
      if (!this.checkRateLimit(socket.id, 'control')) return;
      if (typeof index !== 'number' || !Number.isInteger(index) || index < 0 || index >= QUICK_MESSAGE_COUNT) return;
      const binding = this.socketToRoom.get(socket.id);
      if (!binding) return;
      const room = this.rooms.get(binding.roomCode);
      const player = room?.players.get(binding.playerId);
      if (!room || !player) return;
      const now = Date.now();
      if (player.lastQuickAt && now - player.lastQuickAt < QUICK_MESSAGE_COOLDOWN_MS) return;
      // Team messages: only with a team (teams, survival)
      const teamOnly = index >= TEAM_MESSAGE_FIRST;
      if (teamOnly && player.team === 'none') return;
      player.lastQuickAt = now;
      const msg = { playerId: player.id, nickname: player.nickname, team: player.team, index, ...(teamOnly ? { teamOnly } : {}) };
      if (teamOnly) for (const sid of this.teamSockets(room, player)) this.io.to(sid).emit('chat:quick', msg);
      else this.io.to(room.code).emit('chat:quick', msg);
    });

    // « Signaler un ennemi »: an opponent still flying, shown to the team (or to the pilot alone
    // when everyone is on its own)
    socket.on('chat:signal', (targetId) => {
      if (!this.checkRateLimit(socket.id, 'control')) return;
      if (typeof targetId !== 'string' || targetId.length > 64) return;
      const binding = this.socketToRoom.get(socket.id);
      if (!binding) return;
      const room = this.rooms.get(binding.roomCode);
      const player = room?.players.get(binding.playerId);
      if (!room || !player || room.phase !== 'playing') return;
      const target = room.players.get(targetId);
      if (!target || !target.sim.alive || target.id === player.id) return;
      if (!canDamageTarget(room.settings.mode, room.settings.friendlyFire, player.id, player.team, target.id, target.team)) return;
      const now = Date.now();
      if (player.lastSignalAt && now - player.lastSignalAt < SIGNAL_COOLDOWN_MS) return;
      player.lastSignalAt = now;
      const signal = {
        playerId: player.id,
        nickname: player.nickname,
        team: player.team,
        targetId: target.id,
        targetName: target.nickname,
      };
      const to = player.team === 'none' ? (player.socketId ? [player.socketId] : []) : this.teamSockets(room, player);
      for (const sid of to) this.io.to(sid).emit('chat:signal', signal);
    });

    // Toy horn: heard by the whole room, from where the plane is
    socket.on('chat:honk', () => {
      if (!this.checkRateLimit(socket.id, 'control')) return;
      const binding = this.socketToRoom.get(socket.id);
      if (!binding) return;
      const room = this.rooms.get(binding.roomCode);
      const player = room?.players.get(binding.playerId);
      if (!room || !player || !player.sim.alive || (room.phase !== 'playing' && room.phase !== 'countdown')) return;
      const now = Date.now();
      if (player.lastHonkAt && now - player.lastHonkAt < HONK_COOLDOWN_MS) return;
      player.lastHonkAt = now;
      const { x, y, z } = player.sim;
      this.io.to(room.code).emit('chat:honk', { playerId: player.id, planeId: player.cosmetics.planeId, x: Math.round(x), y: Math.round(y), z: Math.round(z) });
    });

    // « Survie »: the improvement card chosen between two waves
    socket.on('survival:pick', (index) => {
      if (!this.checkRateLimit(socket.id, 'control')) return;
      if (typeof index !== 'number' || !Number.isInteger(index)) return;
      const binding = this.socketToRoom.get(socket.id);
      if (!binding) return;
      const room = this.rooms.get(binding.roomCode);
      const player = room?.players.get(binding.playerId);
      if (!room || !player || room.phase !== 'playing' || room.settings.mode !== 'survival') return;
      if (pickUpgrade(room, player, index)) this.broadcastRoomState(room);
    });

    socket.on('game:input', (input) => {
      if (!this.checkRateLimit(socket.id, 'input')) return;
      if (!isPlainObject(input)) return;
      const binding = this.socketToRoom.get(socket.id);
      if (!binding) return;
      const room = this.rooms.get(binding.roomCode);
      // Planes only fly once the countdown is over: earlier inputs would pile up as lag
      if (!room || room.phase !== 'playing') return;
      const player = room.players.get(binding.playerId);
      if (!player || player.isBot) return;

      if (player.inputQueue.length < 16) {
        const seq = Math.max(0, Math.floor(finiteNumber(input.seq, 0)));
        player.inputQueue.push({
          seq,
          dt: Math.min(0.05, Math.max(0.005, finiteNumber(input.dt, 1 / 60))),
          aimX: Math.max(-1, Math.min(1, finiteNumber(input.aimX, 0))),
          aimY: Math.max(-1, Math.min(1, finiteNumber(input.aimY, 0))),
          throttle: Math.max(-1, Math.min(1, finiteNumber(input.throttle, 0))),
          roll: Math.max(-1, Math.min(1, finiteNumber(input.roll, 0))),
          boost: input.boost === true,
          fire: input.fire === true,
          useSecondary: input.useSecondary === true,
          usePower: input.usePower === true,
          barrelRollDir:
            input.barrelRollDir === -1 ? -1 : input.barrelRollDir === 1 ? 1 : 0,
        });
      }
    });

    socket.on('room:transferHost', (playerId) => {
      if (!this.checkRateLimit(socket.id, 'control')) return;
      const ctx = this.hostContext(socket, playerId);
      if (!ctx || !ctx.target.connected) return;
      for (const p of ctx.room.players.values()) p.isHost = false;
      ctx.target.isHost = true;
      this.broadcastRoomState(ctx.room);
    });

    socket.on('room:kick', (playerId) => {
      if (!this.checkRateLimit(socket.id, 'control')) return;
      const ctx = this.hostContext(socket, playerId);
      // (the public room has no owner: only the Maître du jeu removes pilots there)
      if (!ctx || !ctx.room.settings.isPrivate) return;
      this.hostKicks.set(`${ctx.room.code}:${ctx.target.sessionToken}`, Date.now() + HOST_KICK_BLOCK_MS);
      this.kickPlayer(ctx.room, ctx.target.id, 'host');
    });

    socket.on('mj:auth', (token, ack) => {
      if (typeof ack !== 'function') return;
      const now = Date.now();
      const key = this.addressKeyOf(socket);
      if (!this.gameMasterToken) {
        ack({ ok: false, error: 'Le Maître du jeu n’est pas activé sur ce serveur (variable MAITRE_DU_JEU_TOKEN).' });
        return;
      }
      if (!this.authLimiter.allowed(key, now)) {
        ack({ ok: false, error: 'Trop d’essais. Réessaie dans quelques minutes.' });
        return;
      }
      if (!tokenMatches(this.gameMasterToken, token)) {
        this.authLimiter.fail(key, now);
        console.warn('[serveur] Maître du jeu : jeton refusé');
        ack({ ok: false, error: 'Jeton incorrect.' });
        return;
      }
      this.authLimiter.succeed(key);
      this.gameMasterSockets.add(socket.id);
      ack({ ok: true });
    });

    socket.on('mj:action', (action, ack) => {
      if (typeof ack !== 'function') return;
      if (!this.checkRateLimit(socket.id, 'control')) {
        ack({ ok: false, error: 'Trop de requêtes. Patiente un instant.' });
        return;
      }
      if (!this.gameMasterSockets.has(socket.id)) {
        ack({ ok: false, error: 'Connecte-toi d’abord avec le jeton du Maître du jeu.' });
        return;
      }
      ack(this.handleGameMasterAction(socket, action));
    });

    socket.on('disconnect', () => {
      this.gameMasterSockets.delete(socket.id);
      this.rateBuckets.delete(socket.id);
      const binding = this.socketToRoom.get(socket.id);
      if (!binding) return;
      this.socketToRoom.delete(socket.id);
      const room = this.rooms.get(binding.roomCode);
      if (!room) return;
      const player = room.players.get(binding.playerId);
      if (!player) return;

      player.connected = false;
      player.socketId = null;
      player.disconnectedAt = Date.now();
      this.reassignHostIfNeeded(room);
      this.broadcastRoomState(room);
    });
  }

  /** Key of the socket's address (the raw address is never kept). */
  private addressKeyOf(socket: TypedSocket): string {
    const hs = (socket as unknown as { handshake?: { headers?: Record<string, unknown>; address?: string } }).handshake;
    return addressKey(clientAddress(hs?.headers ?? {}, hs?.address || socket.id));
  }

  /** The host's room and the other human pilot it acts on (null if not allowed). */
  private hostContext(socket: TypedSocket, playerId: unknown): { room: ServerRoom; target: ServerPlayer } | null {
    if (typeof playerId !== 'string') return null;
    const binding = this.socketToRoom.get(socket.id);
    const room = binding ? this.rooms.get(binding.roomCode) : undefined;
    if (!binding || !room) return null;
    const me = room.players.get(binding.playerId);
    const target = room.players.get(playerId);
    if (!me?.isHost || !target || target.isBot || target.id === me.id) return null;
    return { room, target };
  }

  /** Sends a pilot back to the menu (its tab is told why) and removes it from the room. */
  private kickPlayer(room: ServerRoom, playerId: string, reason: KickReason): void {
    const target = room.players.get(playerId);
    if (!target || target.isBot) return;
    if (target.socketId) {
      this.socketToRoom.delete(target.socketId);
      const sock = this.io.sockets?.sockets?.get(target.socketId);
      if (sock) {
        sock.emit('room:kicked', reason);
        sock.leave(room.code);
      }
    }
    this.removePlayerFromRoom(room, playerId);
  }

  /** The actions of the Maître du jeu (already signed in). */
  private handleGameMasterAction(socket: TypedSocket, action: unknown): GameMasterResult {
    if (!isPlainObject(action) || typeof action.type !== 'string') return { ok: false, error: 'Action inconnue.' };
    const now = Date.now();
    const roomOf = (code: unknown) => (typeof code === 'string' ? this.rooms.get(code) : undefined);
    const a = action as GameMasterAction;
    switch (a.type) {
      case 'overview':
        return { ok: true, ...this.gameMasterOverview(now) };
      case 'kick':
      case 'ban': {
        const room = roomOf(a.roomCode);
        const target = room && typeof a.playerId === 'string' ? room.players.get(a.playerId) : undefined;
        if (!room || !target || target.isBot) return { ok: false, error: 'Pilote introuvable.' };
        if (a.type === 'ban') {
          const sock = target.socketId ? this.io.sockets?.sockets?.get(target.socketId) : undefined;
          this.bans.add(
            {
              nickname: target.nickname,
              sessionToken: target.sessionToken,
              address: sock ? this.addressKeyOf(sock as TypedSocket) : `aucune:${target.id}`,
            },
            typeof a.minutes === 'number' ? a.minutes : 30,
            now
          );
        }
        this.kickPlayer(room, target.id, a.type === 'ban' ? 'banned' : 'mj');
        return { ok: true, ...this.gameMasterOverview(now) };
      }
      case 'unban':
        this.bans.remove(typeof a.banId === 'string' ? a.banId : '');
        return { ok: true, ...this.gameMasterOverview(now) };
      case 'takeHost': {
        const binding = this.socketToRoom.get(socket.id);
        const room = binding ? this.rooms.get(binding.roomCode) : undefined;
        const me = room && binding ? room.players.get(binding.playerId) : undefined;
        if (!room || !me) return { ok: false, error: 'Rejoins d’abord un salon.' };
        for (const p of room.players.values()) p.isHost = false;
        me.isHost = true;
        this.broadcastRoomState(room);
        return { ok: true, ...this.gameMasterOverview(now) };
      }
      case 'start': {
        const room = roomOf(a.roomCode);
        if (!room || room.phase !== 'lobby') return { ok: false, error: 'Ce salon n’est pas en attente.' };
        this.startMatch(room);
        return { ok: true, ...this.gameMasterOverview(now) };
      }
      case 'lobby': {
        const room = roomOf(a.roomCode);
        if (!room || room.phase === 'lobby') return { ok: false, error: 'Ce salon est déjà au salon d’attente.' };
        this.returnToLobby(room);
        this.broadcastRoomState(room);
        return { ok: true, ...this.gameMasterOverview(now) };
      }
      case 'close': {
        const room = roomOf(a.roomCode);
        if (!room) return { ok: false, error: 'Salon introuvable.' };
        this.closeRoom(room, 'closed');
        return { ok: true, ...this.gameMasterOverview(now) };
      }
      case 'announce': {
        const text = cleanAnnouncement(a.text);
        if (!text) return { ok: false, error: 'Message vide.' };
        if (now - this.lastAnnounceAt < 3000) return { ok: false, error: 'Attends un peu entre deux messages.' };
        this.lastAnnounceAt = now;
        this.io.emit('mj:announce', text);
        return { ok: true };
      }
      default:
        return { ok: false, error: 'Action inconnue.' };
    }
  }

  private gameMasterOverview(now: number): { rooms: GameMasterRoomInfo[]; bans: GameMasterBanInfo[] } {
    const rooms: GameMasterRoomInfo[] = Array.from(this.rooms.values()).map((r) => ({
      code: r.code,
      isPrivate: r.settings.isPrivate,
      phase: r.phase,
      mode: r.settings.mode,
      mapId: r.settings.mapId,
      players: Array.from(r.players.values())
        .filter((p) => !p.enemyKind)
        .map((p) => ({ id: p.id, nickname: p.nickname, isBot: p.isBot, isHost: p.isHost, connected: p.connected })),
    }));
    const bans = this.bans.list(now).map((b) => ({
      id: b.id,
      nickname: b.nickname,
      minutesLeft: Math.max(1, Math.ceil((b.until - now) / 60000)),
    }));
    return { rooms, bans };
  }

  private handleJoin(
    socket: TypedSocket,
    payload: unknown,
    ack?: unknown
  ): void {
    const respond = (res: { ok: boolean; room?: RoomState; playerId?: string; error?: string; restored?: boolean }) => {
      if (typeof ack === 'function') {
        ack(res);
      }
    };

    if (!isPlainObject(payload)) {
      respond({ ok: false, error: 'Requête de connexion invalide.' });
      return;
    }

    const mode =
      payload.mode === 'quick' || payload.mode === 'create' || payload.mode === 'join'
        ? payload.mode
        : 'quick';
    const rawRoomCode = typeof payload.roomCode === 'string' ? payload.roomCode : '';
    const nickname = sanitizeNickname(payload.nickname);
    const cosmetics = this.sanitizeCosmetics(
      isPlainObject(payload.cosmetics) ? (payload.cosmetics as Partial<PlayerCosmetics>) : undefined
    );
    const sessionToken =
      typeof payload.sessionToken === 'string' && payload.sessionToken.trim().length > 0
        ? payload.sessionToken.trim().slice(0, 64)
        : socket.id;
    // Banned by the Maître du jeu (this tab or this address)
    // (never the Maître du jeu himself, e.g. a pilot banned from the same home network)
    if (!this.gameMasterSockets.has(socket.id) && this.bans.isBanned(sessionToken, this.addressKeyOf(socket), Date.now())) {
      respond({ ok: false, error: 'Le Maître du jeu t’a écarté du jeu pour un moment.' });
      return;
    }

    let room: ServerRoom | undefined;
    let restored = false;

    if (mode === 'join') {
      const code = rawRoomCode.trim().toUpperCase();
      if (!/^[A-Z]{5}$/.test(code)) {
        respond({ ok: false, error: 'Entre un code valide à 5 lettres.' });
        return;
      }
      room = this.rooms.get(code);
      if (!room && isPlainObject(payload.restore)) {
        // The server restarted (new version): the room comes back with the same code and settings
        const restore = payload.restore as Partial<RoomSettings>;
        const refusal = this.roomCreationRefusal(socket, Date.now(), true);
        if (refusal) {
          respond({ ok: false, error: refusal });
          return;
        }
        room = this.createRoom(restore.isPrivate !== false, code);
        this.applySettings(room, restore);
        restored = true;
      }
      if (!room) {
        respond({ ok: false, error: 'Salon introuvable. Vérifie le code à 5 lettres.' });
        return;
      }
    } else if (mode === 'quick') {
      room = this.publicRoomFor(sessionToken);
      if (!room) {
        const refusal = this.roomCreationRefusal(socket, Date.now(), false);
        if (refusal) {
          respond({ ok: false, error: refusal });
          return;
        }
        room = this.createRoom(false);
      }
    } else {
      const refusal = this.roomCreationRefusal(socket, Date.now(), false);
      if (refusal) {
        respond({ ok: false, error: refusal });
        return;
      }
      room = this.createRoom(true);
    }

    // Removed by this room's host a moment ago
    const kickedUntil = this.hostKicks.get(`${room.code}:${sessionToken}`);
    if (kickedUntil !== undefined) {
      if (kickedUntil > Date.now()) {
        respond({ ok: false, error: 'L’hôte t’a retiré de ce salon. Réessaie dans quelques minutes.' });
        return;
      }
      this.hostKicks.delete(`${room.code}:${sessionToken}`);
    }

    // Leave any previous room AFTER validating the new join request
    const prevBinding = this.socketToRoom.get(socket.id);
    if (prevBinding && prevBinding.roomCode !== room.code) {
      this.handleLeaveSocket(socket);
    } else if (prevBinding) {
      // (a page always sends the same token: another one would leave a pilot nobody flies behind it)
      const seat = room.players.get(prevBinding.playerId);
      if (seat && seat.sessionToken !== sessionToken) {
        respond({ ok: false, error: 'Tu es déjà dans ce salon.' });
        return;
      }
    }

    // Check reconnect by sessionToken
    for (const existing of room.players.values()) {
      if (!existing.isBot && existing.sessionToken === sessionToken) {
        if (existing.socketId && existing.socketId !== socket.id) {
          this.socketToRoom.delete(existing.socketId);
          // The other tab (still open) stops receiving this room: this one takes the seat
          const old = this.io.sockets?.sockets?.get(existing.socketId);
          if (old) {
            old.emit('room:kicked', 'elsewhere');
            old.leave(room.code);
          }
        }
        // A reloaded page counts its inputs from 0 again
        existing.inputQueue.length = 0;
        existing.lastProcessedSeq = 0;
        existing.extrapolated = 0;
        existing.connected = true;
        existing.socketId = socket.id;
        existing.disconnectedAt = null;
        existing.nickname = nickname;
        // Preserve match plane archetype if match is already underway
        if (room.phase === 'lobby') {
          existing.cosmetics = cosmetics;
          existing.sim.maxHp = PLANE_ARCHETYPES[cosmetics.planeId].maxHp;
          existing.sim.hp = existing.sim.maxHp;
        }
        existing.dtBudget = 0.05;
        this.socketToRoom.set(socket.id, { roomCode: room.code, playerId: existing.id });
        socket.join(room.code);
        this.broadcastRoomState(room);
        respond({ ok: true, room: this.serializeRoomState(room), playerId: existing.id, restored });
        if (room.phase === 'playing' || room.phase === 'countdown') {
          socket.emit('game:snapshot', encodeSnapshot(buildCompactSnapshot(room)));
        }
        return;
      }
    }

    // Remove a bot if room is full of bots + humans
    const humanCount = Array.from(room.players.values()).filter((p) => !p.isBot).length;
    if (humanCount >= room.settings.maxPlayers) {
      respond({ ok: false, error: 'Ce salon est complet.' });
      return;
    }

    const playerId = `p_${Math.random().toString(36).slice(2, 10)}`;

    const team: TeamId = isTeamMode(room.settings.mode)
      ? assignBalancedTeam(Array.from(room.players.values()))
      : room.settings.mode === 'survival' || room.settings.mode === 'contagion'
        ? 'blue'
        : 'none';

    const newPlayer: ServerPlayer = {
      id: playerId,
      sessionToken,
      socketId: socket.id,
      nickname,
      isHost: false,
      isBot: false,
      ready: false,
      connected: true,
      disconnectedAt: null,
      team,
      cosmetics,
      ping: 24,
      sim: {
        x: 0,
        y: 120,
        z: 100,
        qx: 0,
        qy: 0,
        qz: 0,
        qw: 1,
        speed: PLANE_ARCHETYPES[cosmetics.planeId].cruiseSpeed,
        hp: PLANE_ARCHETYPES[cosmetics.planeId].maxHp,
        maxHp: PLANE_ARCHETYPES[cosmetics.planeId].maxHp,
        boost: 100,
        heat: 0,
        overheated: false,
        barrelRollTimer: 0,
        barrelRollCooldown: 0,
        barrelRollDir: 0,
        invulnTimer: 2,
        outOfBoundsTimer: 0,
        alive: true,
        lives: room.settings.livesPerRound,
        respawnTimer: 0,
        fireCooldown: 0,
        secondaryCooldown: 0,
        hitFlashTimer: 0,
        collideCooldown: 0,
        secondaryPowerUp: null,
        secondaryUses: 0,
        shieldTimer: 0,
        shieldHp: 0,
        turboTimer: 0,
        glueTimer: 0,
        magnetTimer: 0,
      },
      inputQueue: [],
      lastInput: null,
      idleRepeatTime: 0,
      dtBudget: 0.05,
      idleTicks: 0,
      extrapolated: 0,
      lastProcessedSeq: 0,
      flewInMatch: false,
      kills: 0,
      crashes: 0,
      pickups: 0,
      propsBroken: 0,
      objective: 0,
      finishTime: null,
      deaths: 0,
      roundWins: 0,
      score: 0,
      lastHitBy: null,
      lastHitAt: 0,
    };

    room.players.set(playerId, newPlayer);
    // Host when the room has none (a host who just dropped keeps the role while it may come back)
    this.reassignHostIfNeeded(room);
    newPlayer.ready = newPlayer.isHost;
    this.syncBots(room);

    // Joining mid-match: objective modes respawn freely, so fly right away; in elimination modes the
    // newcomer watches as a spectator and gets a plane at the next round (fair for those still alive)
    if (room.phase === 'playing' || room.phase === 'countdown' || room.phase === 'round_end') {
      // (in « Survie » too: one team against the waves, a newcomer helps right away)
      if (respawnsFreely(room.settings.mode) || room.settings.mode === 'survival') {
        spawnPlayerAtIndex(newPlayer, room.players.size, room.settings.mapId, roundLives(room.settings), room.dayRule ?? null);
      } else {
        spawnPlayerAtIndex(newPlayer, room.players.size, room.settings.mapId, 0, room.dayRule ?? null);
      }
    }

    this.socketToRoom.set(socket.id, { roomCode: room.code, playerId });
    socket.join(room.code);
    this.broadcastRoomState(room);
    respond({ ok: true, room: this.serializeRoomState(room), playerId, restored });
    if (room.phase === 'playing' || room.phase === 'countdown') {
      socket.emit('game:snapshot', encodeSnapshot(buildCompactSnapshot(room)));
    }
  }

  /**
   * Quick play brings everyone together, even while a match is running (newcomers then wait for the next
   * round as spectators): the public room where this pilot still has a seat, else the fullest one with a
   * free seat. Undefined when they are all full: a new one opens, and fills up in the same way.
   */
  private publicRoomFor(sessionToken: string): ServerRoom | undefined {
    let best: ServerRoom | undefined;
    let bestHumans = -1;
    for (const room of this.rooms.values()) {
      if (room.settings.isPrivate) continue;
      const humans = Array.from(room.players.values()).filter((p) => !p.isBot);
      if (humans.some((p) => p.sessionToken === sessionToken)) return room;
      if (humans.length < room.settings.maxPlayers && humans.length > bestHumans) {
        best = room;
        bestHumans = humans.length;
      }
    }
    return best;
  }

  private handleLeaveSocket(socket: TypedSocket): void {
    const binding = this.socketToRoom.get(socket.id);
    if (!binding) return;
    this.socketToRoom.delete(socket.id);
    socket.leave(binding.roomCode);
    const room = this.rooms.get(binding.roomCode);
    if (!room) return;
    this.removePlayerFromRoom(room, binding.playerId);
  }

  private removePlayerFromRoom(room: ServerRoom, playerId: string): void {
    room.players.delete(playerId);
    const humansLeft = Array.from(room.players.values()).filter((p) => !p.isBot);
    if (humansLeft.length === 0) {
      this.deleteRoom(room.code);
      return;
    }
    this.reassignHostIfNeeded(room);
    this.syncBots(room);
    this.broadcastRoomState(room);
  }

  private deleteRoom(code: string): void {
    this.rooms.delete(code);
    this.roomErrors.delete(code);
    for (const key of this.hostKicks.keys()) {
      if (key.startsWith(`${code}:`)) this.hostKicks.delete(key);
    }
  }

  /** Sends everyone back to the menu (with the reason) and deletes the room. */
  private closeRoom(room: ServerRoom, reason: KickReason): void {
    for (const p of Array.from(room.players.values())) {
      if (p.isBot || !p.socketId) continue;
      this.socketToRoom.delete(p.socketId);
      const sock = this.io.sockets?.sockets?.get(p.socketId);
      if (sock) {
        sock.emit('room:kicked', reason);
        sock.leave(room.code);
      }
    }
    this.deleteRoom(room.code);
  }

  /** Why a new room cannot be created now (server full, too many from this address), or null. */
  private roomCreationRefusal(socket: TypedSocket, now: number, restoring: boolean): string | null {
    if (this.rooms.size >= MAX_ROOMS) return 'Le serveur est plein pour le moment : réessaie dans un instant.';
    if (restoring) return null;
    const key = this.addressKeyOf(socket);
    const recent = (this.roomCreations.get(key) ?? []).filter((t) => now - t < 60000);
    if (recent.length >= ROOM_CREATIONS_PER_MINUTE) return 'Trop de salons créés d’un coup : réessaie dans une minute.';
    recent.push(now);
    this.roomCreations.set(key, recent);
    // (keep the map small)
    if (this.roomCreations.size > 2000) {
      for (const [k, times] of this.roomCreations) if (times.every((t) => now - t >= 60000)) this.roomCreations.delete(k);
    }
    return null;
  }

  private reassignHostIfNeeded(room: ServerRoom, now = Date.now()): void {
    const host = Array.from(room.players.values()).find((p) => !p.isBot && p.isHost);
    if (host?.connected) return;
    // A reload (F5) or a short drop: the host keeps the role while it comes back (tickRoom hands it
    // over once the grace is spent)
    if (host && host.disconnectedAt !== null && now - host.disconnectedAt < HOST_DROP_GRACE_MS) return;
    for (const p of room.players.values()) {
      p.isHost = false;
    }
    const nextHost =
      Array.from(room.players.values()).find((p) => !p.isBot && p.connected) ??
      Array.from(room.players.values()).find((p) => !p.isBot);
    if (nextHost) nextHost.isHost = true;
  }

  private createRoom(isPrivate: boolean, wantedCode?: string): ServerRoom {
    let code = wantedCode && !this.rooms.has(wantedCode) ? wantedCode : generateRoomCode();
    while (this.rooms.has(code)) {
      code = generateRoomCode();
    }
    const room: ServerRoom = {
      code,
      phase: 'lobby',
      settings: {
        ...DEFAULT_ROOM_SETTINGS,
        isPrivate,
        // The public room shows the rooms by day or at night, drawn at each match
        timeOfDay: isPrivate ? 'day' : 'random',
      },
      players: new Map(),
      projectiles: [],
      secondaryProjectiles: [],
      powerUps: [],
      powerUpSpots: [],
      destructibles: [],
      destroyedColliderIds: new Set(),
      nextProjectileId: 1,
      nextPowerUpId: 1,
      tick: 0,
      elapsedTime: 0,
      roundNumber: 1,
      maxRounds: 3,
      roundTimer: 240,
      countdownTimer: 0,
      roundEndTimer: 0,
      suddenDeath: false,
      suddenDeathElapsed: 0,
      roundHadBothTeams: false,
      raceFirstFinishAt: null,
      teamRoundWins: { red: 0, blue: 0 },
      lastRoundWinner: null,
      rewindHistory: [],
      createdAt: Date.now(),
      night: false,
    };
    this.rooms.set(code, room);
    return room;
  }

  private applySettings(room: ServerRoom, partial: Partial<RoomSettings>): void {
    const prevMode = room.settings.mode;
    if (
      partial.mode === 'last_plane_ffa' ||
      partial.mode === 'last_plane_teams' ||
      partial.mode === 'ring_race' ||
      partial.mode === 'king_of_sky' ||
      partial.mode === 'survival' ||
      partial.mode === 'contagion' ||
      partial.mode === 'sock_steal' ||
      partial.mode === 'armed_race' ||
      partial.mode === 'toy_escalation' ||
      partial.mode === 'firecracker_tag' ||
      // The guided first flight only in a private room (never the shared quick-play room)
      (partial.mode === 'tutorial' && room.settings.isPrivate)
    ) {
      room.settings.mode = partial.mode;
    }
    if (
      typeof partial.mapId === 'string' &&
      Object.hasOwn(MAPS, partial.mapId) &&
      MAPS[partial.mapId].available
    ) {
      room.settings.mapId = partial.mapId;
    }
    if (typeof partial.livesPerRound === 'number' && Number.isFinite(partial.livesPerRound)) {
      room.settings.livesPerRound = Math.max(1, Math.min(5, Math.round(partial.livesPerRound)));
    }
    if (typeof partial.botsEnabled === 'boolean') {
      room.settings.botsEnabled = partial.botsEnabled;
    }
    if (
      partial.botDifficulty === 'easy' ||
      partial.botDifficulty === 'normal' ||
      partial.botDifficulty === 'expert'
    ) {
      room.settings.botDifficulty = partial.botDifficulty;
    }
    if (typeof partial.maxPlayers === 'number' && Number.isFinite(partial.maxPlayers)) {
      room.settings.maxPlayers = Math.max(4, Math.min(16, Math.round(partial.maxPlayers)));
    }
    if (typeof partial.friendlyFire === 'boolean') {
      room.settings.friendlyFire = partial.friendlyFire;
    }
    if (isDayRuleId(partial.dayRule)) {
      room.settings.dayRule = partial.dayRule;
    }
    if (partial.timeOfDay === 'day' || partial.timeOfDay === 'night' || partial.timeOfDay === 'random') {
      room.settings.timeOfDay = partial.timeOfDay;
      // Shown right away in the lobby (« random » keeps the current look until the match draws it)
      if (partial.timeOfDay !== 'random') room.night = partial.timeOfDay === 'night';
    }

    if (prevMode !== room.settings.mode) {
      restoreHomePlanes(room);
      if (isTeamMode(room.settings.mode)) {
        autoBalanceTeams(Array.from(room.players.values()));
      } else {
        // Survival, Contagion: every pilot in the same (blue) team
        const team: TeamId = room.settings.mode === 'survival' || room.settings.mode === 'contagion' ? 'blue' : 'none';
        for (const p of room.players.values()) p.team = team;
      }
    }
  }

  /** The bots that fill the room, in the lobby or as a match starts (also straight from the podium). */
  private syncBots(room: ServerRoom, starting = false): void {
    if (room.phase !== 'lobby' && !starting) return;
    removeEnemies(room);
    // Remove excess or all bots if disabled (the guided first flight is always solo)
    if (!room.settings.botsEnabled || room.settings.mode === 'tutorial') {
      for (const [id, p] of room.players.entries()) {
        if (p.isBot) room.players.delete(id);
      }
      return;
    }

    const desiredTotal = Math.min(room.settings.maxPlayers, TARGET_BOT_FILL);
    const humans = Array.from(room.players.values()).filter((p) => !p.isBot);
    let currentBots = Array.from(room.players.values()).filter((p) => p.isBot);

    const targetBotCount = Math.max(0, desiredTotal - humans.length);

    while (currentBots.length > targetBotCount) {
      const removed = pickBotToRemoveForBalance(
        Array.from(room.players.values()),
        room.settings.mode
      );
      if (!removed) break;
      room.players.delete(removed.id);
      currentBots = Array.from(room.players.values()).filter((p) => p.isBot);
    }

    const usedNames = new Set(Array.from(room.players.values()).map((p) => p.nickname));
    let botIndex = currentBots.length;
    while (room.players.size < desiredTotal) {
      const botId = `bot_${Math.random().toString(36).slice(2, 9)}`;
      const name = pickBotName(usedNames, botIndex);
      usedNames.add(name);
      const cosmetics = pickBotCosmetics(botIndex);
      const team: TeamId = isTeamMode(room.settings.mode)
        ? assignBalancedTeam(Array.from(room.players.values()))
        : room.settings.mode === 'survival' || room.settings.mode === 'contagion'
          ? 'blue'
          : 'none';
      const arch = PLANE_ARCHETYPES[cosmetics.planeId];

      const botPlayer: ServerPlayer = {
        id: botId,
        sessionToken: botId,
        socketId: null,
        nickname: name,
        isHost: false,
        isBot: true,
        botPersonality: pickBotPersonality(botIndex),
        ready: true,
        connected: true,
        disconnectedAt: null,
        team,
        cosmetics,
        ping: 0,
        sim: {
          x: 0,
          y: 120,
          z: 0,
          qx: 0,
          qy: 0,
          qz: 0,
          qw: 1,
          speed: arch.cruiseSpeed,
          hp: arch.maxHp,
          maxHp: arch.maxHp,
          boost: 100,
          heat: 0,
          overheated: false,
          barrelRollTimer: 0,
          barrelRollCooldown: 0,
          barrelRollDir: 0,
          invulnTimer: 2,
          outOfBoundsTimer: 0,
          alive: true,
          lives: room.settings.livesPerRound,
          respawnTimer: 0,
          fireCooldown: 0,
          secondaryCooldown: 0,
          hitFlashTimer: 0,
          collideCooldown: 0,
          secondaryPowerUp: null,
          secondaryUses: 0,
          shieldTimer: 0,
          shieldHp: 0,
          turboTimer: 0,
          glueTimer: 0,
          magnetTimer: 0,
        },
        inputQueue: [],
        lastInput: null,
        idleRepeatTime: 0,
        dtBudget: 0.05,
        idleTicks: 0,
        extrapolated: 0,
        lastProcessedSeq: 0,
        kills: 0,
        crashes: 0,
        pickups: 0,
        propsBroken: 0,
        objective: 0,
        finishTime: null,
        deaths: 0,
        roundWins: 0,
        score: 0,
        lastHitBy: null,
        lastHitAt: 0,
      };
      room.players.set(botId, botPlayer);
      botIndex++;
    }

    if (isTeamMode(room.settings.mode)) {
      rebalanceBotTeams(Array.from(room.players.values()));
    }
  }

  /**
   * After a match: the room goes back to its lobby with everyone in it, so the host can change the
   * room, mode or bots and each pilot their plane, then launch again (same code, nobody to re-invite).
   */
  private returnToLobby(room: ServerRoom): void {
    removeEnemies(room);
    restoreHomePlanes(room);
    room.socks = null;
    room.firecracker = null;
    room.phase = 'lobby';
    room.projectiles.length = 0;
    room.secondaryProjectiles.length = 0;
    room.powerUps.length = 0;
    room.suddenDeath = false;
    room.suddenDeathElapsed = 0;
    room.countdownTimer = 0;
    room.roundEndTimer = 0;
    room.rewindHistory.length = 0;
    for (const p of room.players.values()) {
      p.inputQueue.length = 0;
      p.idleTicks = 0;
      p.extrapolated = 0;
    }
    this.syncBots(room);
    this.broadcastRoomState(room);
  }

  private startMatch(room: ServerRoom): void {
    removeEnemies(room);
    this.syncBots(room, true);
    if (room.settings.mode === 'survival') {
      for (const p of room.players.values()) p.team = 'blue';
    }

    if (isTeamMode(room.settings.mode)) {
      const roster = Array.from(room.players.values());
      let hasRed = roster.some((p) => p.team === 'red');
      let hasBlue = roster.some((p) => p.team === 'blue');
      if ((!hasRed || !hasBlue) && roster.length >= 2) {
        autoBalanceTeams(roster);
        hasRed = roster.some((p) => p.team === 'red');
        hasBlue = roster.some((p) => p.team === 'blue');
      }
      if (!hasRed || !hasBlue) {
        this.io
          .to(room.code)
          .emit(
            'room:error',
            'Il faut au moins deux pilotes (un dans chaque équipe) pour lancer une partie en équipes.'
          );
        return;
      }
      room.roundHadBothTeams = true;
    } else {
      room.roundHadBothTeams = false;
    }

    room.matchId = `${room.code}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    room.hadRivals = room.players.size > 1;
    room.roundNumber = 1;
    // Survival: a single long round (8 waves)
    room.maxRounds = room.settings.mode === 'survival' ? 1 : 3;
    room.roundTimer = roundDuration(room.settings.mode);
    room.raceFirstFinishAt = null;
    room.teamRoundWins = { red: 0, blue: 0 };
    room.lastRoundWinner = null;
    room.finalBlow = null;
    room.lastElimination = null;
    room.rewindHistory.length = 0;
    // « Règles du jour »: the host's rule (« surprise » draws one now, then at each round)
    room.dayRule = resolveDayRule(room.settings.dayRule, room.settings.mode);
    initRoundEntities(room);
    beforeRoundSpawns(room);

    let idx = 0;
    for (const player of room.players.values()) {
      player.flewInMatch = false;
      player.kills = 0;
      player.deaths = 0;
      player.crashes = 0;
      player.pickups = 0;
      player.propsBroken = 0;
      player.roundWins = 0;
      player.score = 0;
      player.assists = 0;
      player.streak = 0;
      player.recentDamagers = undefined;
      player.lastHitBy = null;
      player.objective = 0;
      player.finishTime = null;
      player.multiKill = 0;
      player.lastKillAt = undefined;
      if (room.dayRule === 'random_plane') drawSurprisePlane(player);
      spawnPlayerAtIndex(player, idx++, room.settings.mapId, roundLives(room.settings), room.dayRule);
    }

    afterRoundSpawns(room, MAPS[room.settings.mapId] ?? MAPS.desk);
    resetSurvival(room);
    room.night = resolveNight(room.settings);
    room.phase = 'countdown';
    room.countdownTimer = 2.2;
    this.broadcastRoomState(room);
    // Immediately send initial snapshot so 3D engine positions planes during countdown
    this.io.to(room.code).emit('game:snapshot', encodeSnapshot(buildCompactSnapshot(room)));
  }

  private sanitizeCosmetics(raw?: Partial<PlayerCosmetics>): PlayerCosmetics {
    const planeId: PlaneId =
      // Only the hangar planes (the flies and drones of « Survie » are not for players)
      typeof raw?.planeId === 'string' && (PLANE_ORDER as string[]).includes(raw.planeId)
        ? (raw.planeId as PlaneId)
        : 'plastic_jet';
    const paintId: PaintId =
      typeof raw?.paintId === 'string' && Object.hasOwn(PAINT_PALETTES, raw.paintId)
        ? (raw.paintId as PaintId)
        : 'red';
    const stickerId: StickerId =
      typeof raw?.stickerId === 'string' && Object.hasOwn(STICKERS, raw.stickerId)
        ? (raw.stickerId as StickerId)
        : 'star';
    return { planeId, paintId, stickerId };
  }

  private serializeRoomState(room: ServerRoom): RoomState {
    const players: PlayerLobbyInfo[] = [];
    const scoreboard: MatchScoreEntry[] = [];

    for (const p of room.players.values()) {
      players.push({
        id: p.id,
        nickname: p.nickname,
        isHost: p.isHost,
        isBot: p.isBot,
        ready: p.ready,
        connected: p.connected,
        team: p.team,
        cosmetics: p.cosmetics,
        ping: p.ping,
        ...(p.enemyKind ? { isEnemy: true } : {}),
        ...(room.settings.mode === 'survival' || room.settings.mode === 'contagion'
          ? {
              maxHp: p.sim.maxHp,
              ...(p.upgrades ? { upgrades: p.upgrades } : {}),
              ...(p.upgradeOffer ? { upgradeOffer: p.upgradeOffer } : {}),
            }
          : {}),
      });

      // The scoreboard is for pilots only; at the end, for those who flew in that match (not for
      // someone who arrives on the podium)
      if (p.enemyKind || (room.phase === 'match_end' && p.flewInMatch === false)) continue;
      scoreboard.push({
        playerId: p.id,
        nickname: p.nickname,
        isBot: p.isBot,
        team: p.team,
        planeId: p.cosmetics.planeId,
        paintId: p.cosmetics.paintId,
        kills: p.kills,
        assists: p.assists ?? 0,
        deaths: p.deaths,
        crashes: p.crashes,
        pickups: p.pickups,
        propsBroken: p.propsBroken,
        roundWins: p.roundWins,
        score: p.score,
        alive: p.sim.alive,
        livesRemaining: p.sim.lives,
      });
    }

    scoreboard.sort((a, b) => b.roundWins - a.roundWins || b.score - a.score || b.kills - a.kills);

    return {
      code: room.code,
      phase: room.phase,
      matchId: room.matchId ?? null,
      settings: { ...room.settings },
      players,
      roundNumber: room.roundNumber,
      maxRounds: room.maxRounds,
      roundTimer: room.roundTimer,
      countdownTimer: room.countdownTimer,
      suddenDeath: room.suddenDeath,
      teamRoundWins: { ...room.teamRoundWins },
      lastRoundWinner: room.lastRoundWinner,
      scoreboard,
      survival: survivalState(room),
      night: room.night,
      dayRule: room.phase === 'lobby' || room.phase === 'match_end' ? null : (room.dayRule ?? null),
      finalBlow: room.phase === 'round_end' ? (room.finalBlow ?? null) : null,
      evening: eveningBoard(room),
      socks: room.settings.mode === 'sock_steal' && room.phase !== 'lobby' ? (room.socks ?? null) : null,
      firecracker: room.settings.mode === 'firecracker_tag' && room.phase !== 'lobby' ? firecrackerState(room) : null,
      ...publicRoomState(room, Date.now()),
    };
  }

  private broadcastRoomState(room: ServerRoom): void {
    this.io.to(room.code).emit('room:state', this.serializeRoomState(room));
  }

  /** Scores only (~1 KB instead of ~8 KB), merged by the pages into the room state they have. */
  private broadcastScores(room: ServerRoom): void {
    this.io.to(room.code).emit('room:scores', scoresUpdate(room));
  }
}

/** The light scores update of a room (pilots only, as the scoreboard). */
export function scoresUpdate(room: ServerRoom): ScoresUpdate {
  const rows: ScoreRow[] = [];
  for (const p of room.players.values()) {
    if (p.enemyKind) continue;
    rows.push(
      scoreRow({
        playerId: p.id,
        kills: p.kills,
        assists: p.assists ?? 0,
        deaths: p.deaths,
        crashes: p.crashes,
        pickups: p.pickups,
        propsBroken: p.propsBroken,
        roundWins: p.roundWins,
        score: p.score,
        alive: p.sim.alive,
        livesRemaining: p.sim.lives,
      })
    );
  }
  return room.settings.mode === 'survival' ? { rows, survival: survivalState(room) } : { rows };
}

/** Night or day for a new match: the guided first flight is always by day, « random » is drawn. */
export function resolveNight(settings: RoomSettings, draw: () => number = Math.random): boolean {
  if (settings.mode === 'tutorial') return false;
  if (settings.timeOfDay === 'random') return draw() < 0.5;
  return settings.timeOfDay === 'night';
}
