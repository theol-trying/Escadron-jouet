import { resumeGameMaster, showAnnouncement } from '../net/gameMaster';
import { showMultiKill } from '../components/hud/MultiKillBanner';
import { applyScores, type ScoresUpdate } from '../../shared/scores';
import { useCallback, useEffect, useRef, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import { PROTOCOL_VERSION } from '../../shared/constants';
import { MAP_ORDER } from '../../shared/maps/index';
import { decodeSnapshot, type WireSnapshot } from '../../shared/snapshotCodec';
import type { MatchBonus } from '../../shared/bounties';
import type { EnemySignal, KickReason, KillFeedEntry, MapId, PlaneHonk, PlayerCosmetics, QuickMessage, RoomSettings, RoomState } from '../../shared/types';
import { soundEngine } from '../audio/soundEngine';
import type { ThreeGameEngine } from '../engine/ThreeGameEngine';
import { FR } from '../i18n/fr';
import { getSessionToken, getSocket } from '../net/socketClient';

export type JoinMode = 'quick' | 'create' | 'join';

/** A quick message on screen (it fades after QUICK_CHAT_SHOW_MS). */
export interface QuickChatLine extends QuickMessage {
  id: number;
  /** « Signaler un ennemi »: the opponent pointed at (instead of a message) */
  signalTarget?: string;
}
const QUICK_CHAT_SHOW_MS = 5000;
let quickChatSeq = 0;

export interface GameSocketDeps {
  engineRef: MutableRefObject<ThreeGameEngine | null>;
  roomRef: MutableRefObject<RoomState | null>;
  nicknameRef: MutableRefObject<string>;
  cosmeticsRef: MutableRefObject<PlayerCosmetics>;
  setConnected: Dispatch<SetStateAction<boolean>>;
  setPing: Dispatch<SetStateAction<number>>;
  setRoom: Dispatch<SetStateAction<RoomState | null>>;
  setLocalPlayerId: Dispatch<SetStateAction<string>>;
  setErrorMessage: Dispatch<SetStateAction<string | null>>;
  setKillFeed: Dispatch<SetStateAction<KillFeedEntry[]>>;
  setQuickChat: Dispatch<SetStateAction<QuickChatLine[]>>;
  /** Own bonuses (streak, assist…): a short line in the middle of the screen */
  setBonusNotice: Dispatch<SetStateAction<string | null>>;
  setPaused: Dispatch<SetStateAction<boolean>>;
  setShowHangar: Dispatch<SetStateAction<boolean>>;
  /** The server announced a restart (new version deployed) */
  setServerRestarting: Dispatch<SetStateAction<boolean>>;
}

/** The room we are in, kept for this tab: after a reload (new version, F5) we go straight back to it. */
const LAST_ROOM_KEY = 'ej_last_room';
const LAST_ROOM_MAX_AGE_MS = 3 * 60 * 1000;

function rememberRoom(room: RoomState | null): void {
  try {
    if (room) sessionStorage.setItem(LAST_ROOM_KEY, JSON.stringify({ code: room.code, settings: room.settings, at: Date.now() }));
    else sessionStorage.removeItem(LAST_ROOM_KEY);
  } catch {
    // storage unavailable: no automatic return after a reload
  }
}

function lastRoom(): { code: string; settings: RoomSettings } | null {
  try {
    const raw = JSON.parse(sessionStorage.getItem(LAST_ROOM_KEY) || 'null') as { code?: unknown; settings?: unknown; at?: unknown } | null;
    if (!raw || typeof raw.code !== 'string' || !/^[A-Z]{5}$/.test(raw.code) || typeof raw.at !== 'number') return null;
    if (Date.now() - raw.at > LAST_ROOM_MAX_AGE_MS || !raw.settings || typeof raw.settings !== 'object') return null;
    return { code: raw.code, settings: raw.settings as RoomSettings };
  } catch {
    return null;
  }
}

/** Forget the room (the player left it on purpose). */
export function forgetLastRoom(): void {
  rememberRoom(null);
}

/**
 * Connection to the game server: joining a room (quick play, create, join by code), automatic
 * rejoin after a network drop, invitation links (?salon=CODE) and ?autostart=1, room state,
 * snapshots, hits, kill feed, ping, and a reload when the server runs a newer build.
 * Returns joinRoom.
 */
export function useGameSocket(deps: GameSocketDeps) {
  const {
    engineRef,
    roomRef,
    nicknameRef,
    cosmeticsRef,
    setConnected,
    setPing,
    setRoom,
    setLocalPlayerId,
    setErrorMessage,
    setKillFeed,
    setQuickChat,
    setBonusNotice,
    setPaused,
    setShowHangar,
    setServerRestarting,
  } = deps;
  const autostartDoneRef = useRef(false);
  const inviteDoneRef = useRef(false);

  // Join helper
  const joinRoom = useCallback(
    (
      mode: JoinMode,
      roomCode?: string,
      autoStartIfHost = false,
      preferredMap?: MapId,
      /** Room settings applied before the automatic start (e.g. the « Premier vol » mode) */
      extraSettings?: Partial<RoomSettings>,
      /** Coming back after a reload: recreate the room if the server no longer has it */
      restore?: Partial<RoomSettings>
    ) => {
      soundEngine.playUiClick();
      setErrorMessage(null);
      const socket = getSocket();
      socket.emit(
        'room:join',
        {
          mode,
          roomCode: roomCode ?? undefined,
          nickname: nicknameRef.current,
          cosmetics: cosmeticsRef.current,
          sessionToken: getSessionToken(),
          restore,
        },
        (res) => {
          if (!res.ok || !res.room || !res.playerId) {
            if (restore) forgetLastRoom();
            setErrorMessage(restore ? null : res.error || FR.errors.roomNotFound);
            return;
          }
          if (res.restored) setErrorMessage(FR.errors.roomRestored);
          setLocalPlayerId(res.playerId);
          setRoom(res.room);
          setKillFeed([]);
          setPaused(false);
          const targetMap = preferredMap ?? res.room.settings.mapId;
          engineRef.current?.setMap(targetMap);
          engineRef.current?.resetMatchVisuals();
          engineRef.current?.syncRoomPlayers(res.room.players);
          const authoritativeMe = res.room.players.find((p) => p.id === res.playerId);
          engineRef.current?.setLocalPlayer(
            res.playerId,
            authoritativeMe?.cosmetics ?? cosmeticsRef.current
          );

          if (autoStartIfHost) {
            if (authoritativeMe?.isHost) {
              const settings: Partial<RoomSettings> = { ...extraSettings };
              if (preferredMap && preferredMap !== res.room.settings.mapId) settings.mapId = preferredMap;
              if (Object.keys(settings).length > 0) socket.emit('room:updateSettings', settings);
              socket.emit('room:startMatch');
            }
          }
        }
      );
    },
    []
  );

  // Socket.io connection & event wiring
  useEffect(() => {
    const socket = getSocket();

    const onConnect = () => {
      setConnected(true);
      setErrorMessage(null);
      // Maître du jeu: the server forgets the rights at each connection, sign in again
      void resumeGameMaster();

      // Automatically rejoin active room after transient network/Wi-Fi drop
      if (roomRef.current) {
        socket.emit(
          'room:join',
          {
            mode: 'join',
            roomCode: roomRef.current.code,
            nickname: nicknameRef.current,
            cosmetics: cosmeticsRef.current,
            sessionToken: getSessionToken(),
            // If the server restarted (new version), it recreates the room with the same code
            restore: roomRef.current.settings,
          },
          (res) => {
            setServerRestarting(false);
            if (res.ok && res.room && res.playerId) {
              if (res.restored) {
                setErrorMessage(FR.errors.roomRestored);
                setPaused(false);
                engineRef.current?.resetMatchVisuals();
              }
              setLocalPlayerId(res.playerId);
              setRoom(res.room);
              engineRef.current?.syncRoomPlayers(res.room.players);
              const me = res.room.players.find((p) => p.id === res.playerId);
              engineRef.current?.setLocalPlayer(
                res.playerId,
                me?.cosmetics ?? cosmeticsRef.current,
                {
                  preserveSim:
                    res.room.phase === 'playing' || res.room.phase === 'countdown',
                }
              );
            } else {
              setRoom(null);
              setLocalPlayerId('');
              setPaused(false);
              setErrorMessage(res.error || FR.errors.disconnected);
            }
          }
        );
        return;
      }

      // ?autostart=1 (&map=kitchen|garden) immediately launches solo/bot flight
      const params = new URLSearchParams(window.location.search);

      // Invitation link ?salon=ABCDE: join that room right away, then clean the address bar
      const invitedCode = (params.get('salon') ?? '').trim().toUpperCase();
      if (/^[A-Z]{5}$/.test(invitedCode) && !inviteDoneRef.current && !roomRef.current) {
        inviteDoneRef.current = true;
        params.delete('salon');
        const query = params.toString();
        window.history.replaceState(null, '', window.location.pathname + (query ? `?${query}` : ''));
        joinRoom('join', invitedCode);
        return;
      }
      // Reloaded (new version, F5) while in a room: straight back into it
      const previous = lastRoom();
      if (previous && !roomRef.current && !autostartDoneRef.current && params.get('autostart') !== '1') {
        autostartDoneRef.current = true;
        joinRoom('join', previous.code, false, undefined, undefined, previous.settings);
        return;
      }
      if (params.get('autostart') === '1' && !autostartDoneRef.current && !roomRef.current) {
        autostartDoneRef.current = true;
        const rawMap = params.get('map');
        const mapParam: MapId | undefined =
          rawMap && (MAP_ORDER as string[]).includes(rawMap) ? (rawMap as MapId) : undefined;
        joinRoom('create', undefined, true, mapParam);
      }
    };

    const onDisconnect = () => {
      setConnected(false);
    };

    /** Phase of the last room state (a countdown starting resets the match visuals once) */
    let phaseSeen: RoomState['phase'] | null = null;
    let codeSeen = '';

    const onRoomState = (nextRoom: RoomState) => {
      rememberRoom(nextRoom);
      lastSnapshotAt = performance.now();
      setRoom(nextRoom);
      engineRef.current?.syncRoomPlayers(nextRoom.players);
      engineRef.current?.setSocks(nextRoom.socks ?? null);
      engineRef.current?.setFirecracker(nextRoom.firecracker ?? null);
      // Once per countdown (several room states arrive during it: rebuilding every plane each time
      // cost tens of ms and new textures)
      const countdownStarts = nextRoom.phase === 'countdown' && (phaseSeen !== 'countdown' || codeSeen !== nextRoom.code);
      phaseSeen = nextRoom.phase;
      codeSeen = nextRoom.code;
      if (countdownStarts) {
        setPaused(false);
        setShowHangar(false);
        setKillFeed([]);
        engineRef.current?.resetMatchVisuals();
      }
    };

    // Scores only (a plane went down): merged into the room state we have
    const onScores = (update: ScoresUpdate) => {
      setRoom((prev) => {
        if (!prev) return prev;
        const next = applyScores(prev, update);
        roomRef.current = next;
        return next;
      });
    };

    const onSnapshot = (wire: WireSnapshot) => {
      lastSnapshotAt = performance.now();
      // Compact binary updates (shared/snapshotCodec.ts) back to the full snapshot
      engineRef.current?.ingestSnapshot(decodeSnapshot(wire));
    };

    const onHit = (ev: Parameters<ThreeGameEngine['ingestHitEvent']>[0]) => {
      engineRef.current?.ingestHitEvent(ev);
    };

    const onKillFeed = (entry: KillFeedEntry) => {
      setKillFeed((prev) => [entry, ...prev].slice(0, 6));
      // « Doublé ! », « Triplé ! »: announced to everyone, with a jingle
      if (entry.reason === 'bonus' && entry.bonusKind === 'multi') {
        showMultiKill(entry.killerName, entry.bonusCount ?? 2);
        soundEngine.playMultiKill(entry.bonusCount ?? 2);
      }
      // « Pétard à mèche »: a boing when it changes hands
      if (entry.reason === 'bonus' && (entry.bonusKind === 'firecracker' || entry.bonusKind === 'firecracker_lit')) soundEngine.playBoing();
    };

    const showChatLine = (line: QuickChatLine) => {
      setQuickChat((prev) => [...prev, line].slice(-4));
      window.setTimeout(() => setQuickChat((prev) => prev.filter((l) => l.id !== line.id)), QUICK_CHAT_SHOW_MS);
    };

    const onQuickMessage = (msg: QuickMessage) => {
      showChatLine({ ...msg, id: ++quickChatSeq });
      soundEngine.playUiClick();
    };

    // « Signaler un ennemi »: the opponent is marked for a few seconds
    const onSignal = (sig: EnemySignal) => {
      engineRef.current?.markSignal(sig.targetId);
      showChatLine({ playerId: sig.playerId, nickname: sig.nickname, team: sig.team, index: -1, id: ++quickChatSeq, signalTarget: sig.targetName });
      soundEngine.playSignalPing();
    };

    // A toy horn: its sound from the plane, and a horn icon over it for a moment
    const onHonk = (h: PlaneHonk) => {
      engineRef.current?.markHonk(h.playerId);
      soundEngine.playHonk(h.planeId, { x: h.x, y: h.y, z: h.z });
    };

    // A bonus of ours: a line in the middle of the screen (added to the one still shown) and a chime
    const onBonus = (b: MatchBonus) => {
      const name = b.name ?? '';
      const text =
        b.kind === 'multi'
          ? FR.bonus.multi(b.count ?? 2, b.points)
          : b.kind === 'streak'
          ? FR.bonus.streak(b.count ?? 0, b.points)
          : b.kind === 'shutdown'
            ? FR.bonus.shutdown(name, b.count ?? 0, b.points)
            : b.kind === 'rescue'
              ? FR.bonus.rescue(name, b.points)
              : FR.bonus.assist(name, b.points);
      setBonusNotice((prev) => (prev ? `${prev} · ${text}` : text).slice(-160));
      if (b.kind !== 'multi') soundEngine.playBonus(b.kind);
    };

    const onRoomError = (msg: string) => {
      setErrorMessage(msg);
    };

    // Removed by the host or the Maître du jeu (or the room was closed): back to the menu
    const onKicked = (reason: KickReason) => {
      forgetLastRoom();
      roomRef.current = null;
      setRoom(null);
      setLocalPlayerId('');
      setPaused(false);
      setKillFeed([]);
      engineRef.current?.resetMatchVisuals();
      setErrorMessage(Object.hasOwn(FR.errors.kicked, reason) ? FR.errors.kicked[reason] : FR.errors.kicked.mj);
    };

    const onAnnounce = (text: string) => {
      if (typeof text === 'string') showAnnouncement(text);
    };

    // A server running a newer build: reload once to get the matching client (after a deploy)
    const onServerHello = (info: { protocol: number }) => {
      if (info?.protocol === PROTOCOL_VERSION) return;
      try {
        if (sessionStorage.getItem('ej_reloaded_for') === String(info?.protocol)) return;
        sessionStorage.setItem('ej_reloaded_for', String(info?.protocol));
      } catch {
        // storage unavailable: reload anyway
      }
      window.location.reload();
    };

    const onServerRestarting = () => setServerRestarting(true);

    const onNetProbe = (ack: () => void) => {
      if (typeof ack === 'function') ack();
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('room:state', onRoomState);
    socket.on('room:scores', onScores);
    socket.on('game:snapshot', onSnapshot);
    socket.on('game:hit', onHit);
    socket.on('game:killfeed', onKillFeed);
    socket.on('game:bonus', onBonus);
    socket.on('room:error', onRoomError);
    socket.on('room:kicked', onKicked);
    socket.on('mj:announce', onAnnounce);
    socket.on('chat:quick', onQuickMessage);
    socket.on('chat:signal', onSignal);
    socket.on('chat:honk', onHonk);
    socket.on('net:probe', onNetProbe);
    socket.on('server:hello', onServerHello);
    socket.on('server:restarting', onServerRestarting);

    // A connection that froze without closing (no update for 4 s in a match): reconnect at once
    // instead of waiting for the network timeout; the room is rejoined by onConnect
    let lastSnapshotAt = performance.now();
    const stallTimer = window.setInterval(() => {
      const phase = roomRef.current?.phase;
      if (!socket.connected || (phase !== 'playing' && phase !== 'countdown')) {
        lastSnapshotAt = performance.now();
        return;
      }
      if (performance.now() - lastSnapshotAt > 4000) {
        lastSnapshotAt = performance.now();
        socket.disconnect();
        socket.connect();
      }
    }, 1000);

    if (socket.connected) {
      onConnect();
    }

    const pingInterval = window.setInterval(() => {
      if (socket.connected) {
        socket.emit('net:ping', performance.now(), (sentAt) => {
          setPing(Math.max(1, Math.round(performance.now() - sentAt)));
        });
      }
    }, 2000);

    return () => {
      clearInterval(pingInterval);
      clearInterval(stallTimer);
      socket.off('server:restarting', onServerRestarting);
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('room:state', onRoomState);
      socket.off('room:scores', onScores);
      socket.off('game:snapshot', onSnapshot);
      socket.off('game:hit', onHit);
      socket.off('game:killfeed', onKillFeed);
      socket.off('game:bonus', onBonus);
      socket.off('room:error', onRoomError);
      socket.off('room:kicked', onKicked);
      socket.off('mj:announce', onAnnounce);
      socket.off('chat:quick', onQuickMessage);
      socket.off('chat:signal', onSignal);
      socket.off('chat:honk', onHonk);
      socket.off('net:probe', onNetProbe);
      socket.off('server:hello', onServerHello);
    };
  }, [joinRoom]);

  return joinRoom;
}
