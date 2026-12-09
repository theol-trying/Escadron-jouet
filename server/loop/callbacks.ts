import type { HitFeedbackEvent, KillFeedEntry, SnapshotPayload } from '../../shared/types';
import type { MatchBonus } from '../../shared/bounties';
import type { ServerRoom } from '../types';

/** What a tick sends out (the room manager forwards it to the room's sockets). */
export interface LoopCallbacks {
  emitRoomState: (room: ServerRoom) => void;
  emitSnapshot: (room: ServerRoom, snapshot: SnapshotPayload) => void;
  emitHit: (room: ServerRoom, event: HitFeedbackEvent) => void;
  emitKillFeed: (room: ServerRoom, entry: KillFeedEntry) => void;
  /** A bonus for one pilot (sent to that pilot only) */
  emitBonus?: (room: ServerRoom, bonus: MatchBonus) => void;
}
