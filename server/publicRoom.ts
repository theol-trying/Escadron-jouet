import { MAPS, MAP_ORDER } from '../shared/maps/index';
import type { MapId, MapVoteState } from '../shared/types';
import type { ServerRoom } from './types';

/**
 * The public room (quick play) runs on its own: the match starts by itself after a short wait in the
 * lobby (sooner once every pilot is ready), and the pilots vote for the next room on the podium (or in
 * the lobby before the first match). Private rooms keep their host in charge.
 */

/** Wait in the lobby before the match starts by itself (ms) */
export const PUBLIC_LOBBY_WAIT_MS = 25_000;
/** Back from the podium (the room is already voted): shorter wait (ms) */
export const PUBLIC_LOBBY_AFTER_MATCH_MS = 12_000;
/** Every connected pilot is ready: the match starts this soon (ms) */
export const PUBLIC_LOBBY_ALL_READY_MS = 5_000;
/** Podium with the vote for the next room (ms) */
export const PUBLIC_PODIUM_MS = 16_000;
/** Rooms offered to the vote */
export const MAP_VOTE_OPTIONS = 3;

/** Rooms to vote for: distinct available rooms, the current one only if there are too few others. */
export function drawVoteOptions(
  current: MapId,
  draw: () => number = Math.random,
  size = MAP_VOTE_OPTIONS
): MapId[] {
  const available = MAP_ORDER.filter((id) => MAPS[id]?.available);
  const others = available.filter((id) => id !== current);
  const pool = others.length >= size ? others : available;
  const shuffled = [...pool];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(draw() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled.slice(0, size);
}

/** The most voted room (a tie is drawn among the tied ones; no vote at all: one of the options). */
export function voteWinner(options: MapId[], votes: Iterable<MapId>, draw: () => number = Math.random): MapId {
  const counts = new Map<MapId, number>(options.map((id) => [id, 0]));
  for (const v of votes) if (counts.has(v)) counts.set(v, (counts.get(v) ?? 0) + 1);
  const best = Math.max(...counts.values());
  const tied = options.filter((id) => counts.get(id) === best);
  return tied[Math.min(tied.length - 1, Math.floor(draw() * tied.length))];
}

export interface PublicRoomActions {
  startMatch: (room: ServerRoom) => void;
  returnToLobby: (room: ServerRoom) => void;
  broadcast: (room: ServerRoom) => void;
}

const connectedHumans = (room: ServerRoom) =>
  Array.from(room.players.values()).filter((p) => !p.isBot && !p.enemyKind && p.connected);

function openVote(room: ServerRoom, endsAt: number, draw: () => number): void {
  room.mapVote = { options: drawVoteOptions(room.settings.mapId, draw), votes: new Map(), endsAt };
}

/** Applies the voted room (if a vote is open) and closes the vote. */
function closeVote(room: ServerRoom, draw: () => number): void {
  const vote = room.mapVote;
  room.mapVote = null;
  if (!vote) return;
  const winner = voteWinner(vote.options, vote.votes.values(), draw);
  if (MAPS[winner]?.available) room.settings.mapId = winner;
}

/**
 * One step of the public room's own life (called every tick). Returns nothing: it broadcasts the
 * room state itself when a deadline or the phase changes.
 */
export function stepPublicRoom(
  room: ServerRoom,
  now: number,
  actions: PublicRoomActions,
  draw: () => number = Math.random
): void {
  if (room.settings.isPrivate) return;
  const humans = connectedHumans(room);

  if (room.phase === 'lobby') {
    if (humans.length === 0) {
      if (room.autoStartAt != null) {
        room.autoStartAt = null;
        room.mapVote = null;
      }
      return;
    }
    let changed = false;
    if (room.autoStartAt == null) {
      const wait = room.votedAfterMatch ? PUBLIC_LOBBY_AFTER_MATCH_MS : PUBLIC_LOBBY_WAIT_MS;
      room.autoStartAt = now + wait;
      // Before the first match the lobby votes for the room (after a match, the podium did)
      if (room.votedAfterMatch) room.mapVote = null;
      else openVote(room, room.autoStartAt, draw);
      changed = true;
    }
    // Every guest ready (the host can launch at once with its button): no need to wait longer
    const guests = humans.filter((p) => !p.isHost);
    if (guests.length > 0 && guests.every((p) => p.ready) && room.autoStartAt - now > PUBLIC_LOBBY_ALL_READY_MS) {
      room.autoStartAt = now + PUBLIC_LOBBY_ALL_READY_MS;
      if (room.mapVote) room.mapVote.endsAt = room.autoStartAt;
      changed = true;
    }
    if (now >= room.autoStartAt) {
      closeVote(room, draw);
      room.autoStartAt = null;
      room.votedAfterMatch = false;
      actions.startMatch(room);
      // Could not start (e.g. teams without two pilots): try again after a full wait
      if (room.phase === 'lobby') {
        room.autoStartAt = now + PUBLIC_LOBBY_WAIT_MS;
        changed = true;
      } else {
        return; // startMatch broadcast the new phase
      }
    }
    if (changed) actions.broadcast(room);
    return;
  }

  if (room.phase === 'match_end') {
    if (!room.mapVote) {
      openVote(room, now + PUBLIC_PODIUM_MS, draw);
      actions.broadcast(room);
      return;
    }
    if (now >= room.mapVote.endsAt) {
      closeVote(room, draw);
      room.votedAfterMatch = true;
      room.autoStartAt = null;
      // The guests say ready again for the next one (the host keeps its button)
      for (const p of room.players.values()) if (!p.isBot && !p.isHost) p.ready = false;
      actions.returnToLobby(room); // broadcasts
    }
    return;
  }

  // A match is on: no countdown, no vote
  if (room.autoStartAt != null || room.mapVote) {
    room.autoStartAt = null;
    room.mapVote = null;
  }
}

/** A pilot's vote (null when refused: no vote open, unknown room). */
export function castMapVote(room: ServerRoom, playerId: string, mapId: unknown): boolean {
  const vote = room.mapVote;
  if (!vote || typeof mapId !== 'string' || !vote.options.includes(mapId as MapId)) return false;
  vote.votes.set(playerId, mapId as MapId);
  return true;
}

/** The vote and the countdown as sent with the room state (times left, in seconds). */
export function publicRoomState(room: ServerRoom, now: number): { autoStartIn: number | null; mapVote: MapVoteState | null } {
  if (room.settings.isPrivate) return { autoStartIn: null, mapVote: null };
  const vote = room.mapVote;
  return {
    autoStartIn: room.phase === 'lobby' && room.autoStartAt != null ? Math.max(0, (room.autoStartAt - now) / 1000) : null,
    mapVote: vote
      ? {
          options: [...vote.options],
          votes: Array.from(vote.votes.entries()).map(([playerId, mapId]) => ({ playerId, mapId })),
          endsIn: Math.max(0, (vote.endsAt - now) / 1000),
        }
      : null,
  };
}
