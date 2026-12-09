import type { HitFeedbackEvent, KillFeedEntry, SnapshotPayload } from '../../shared/types';
import type { MatchBonus } from '../../shared/bounties';
import type { ServerRoom } from '../types';

/** What a tick sends out (the room manager forwards it to the room's sockets). */
export interface LoopCallbacks {
  emitRoomState: (room: ServerRoom) => void;
  /** Scores changed (a plane went down, a ring passed…): the light update instead of the whole state */
  emitScores?: (room: ServerRoom) => void;
  emitSnapshot: (room: ServerRoom, snapshot: SnapshotPayload) => void;
  emitHit: (room: ServerRoom, event: HitFeedbackEvent) => void;
  emitKillFeed: (room: ServerRoom, entry: KillFeedEntry) => void;
  /** A bonus for one pilot (sent to that pilot only) */
  emitBonus?: (room: ServerRoom, bonus: MatchBonus) => void;
}

/** Scores changed: the light update when the room manager offers it, else the whole state. */
export function emitScores(room: ServerRoom, callbacks: LoopCallbacks): void {
  if (callbacks.emitScores) callbacks.emitScores(room);
  else callbacks.emitRoomState(room);
}
