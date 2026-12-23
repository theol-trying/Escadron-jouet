import { matchWinnerIds } from '../shared/rules';
import { isTutorial } from '../shared/objectives';
import type { EveningEntry } from '../shared/types';
import type { ServerPlayer, ServerRoom } from './types';

/**
 * « Victoires de la soirée »: every match played in a room counts its winners, for as long as the room
 * lives. Humans are followed by their session token (a reload or a quick return keeps their line),
 * bots by their name. The board shows the best pilots in the lobby.
 */

/** Lines shown on the board */
export const EVENING_BOARD_SIZE = 10;
/** Lines kept per room (the weakest pilots who left are forgotten first) */
const EVENING_MAX_ENTRIES = 48;

interface EveningRecord {
  name: string;
  isBot: boolean;
  wins: number;
  matches: number;
}

const eveningKey = (p: ServerPlayer) => (p.isBot ? `b:${p.nickname}` : `h:${p.sessionToken}`);

/** End of a match: one more match for every pilot of it, one more win for its winners. */
export function recordEveningResult(room: ServerRoom): void {
  if (isTutorial(room.settings.mode)) return;
  const pilots = Array.from(room.players.values()).filter((p) => !p.enemyKind && p.flewInMatch !== false);
  if (pilots.length === 0) return;
  const winners = new Set(
    matchWinnerIds(
      room.settings.mode,
      room.teamRoundWins,
      pilots.map((p) => ({ playerId: p.id, team: p.team, roundWins: p.roundWins, score: p.score, kills: p.kills }))
    )
  );
  const board = (room.evening ??= new Map<string, EveningRecord>());
  for (const p of pilots) {
    const key = eveningKey(p);
    const rec = board.get(key) ?? { name: p.nickname, isBot: p.isBot, wins: 0, matches: 0 };
    rec.name = p.nickname;
    rec.matches++;
    if (winners.has(p.id)) rec.wins++;
    board.set(key, rec);
  }
  if (board.size > EVENING_MAX_ENTRIES) {
    const present = new Set(pilots.map(eveningKey));
    const gone = Array.from(board.entries())
      .filter(([key]) => !present.has(key))
      .sort((a, b) => a[1].wins - b[1].wins || a[1].matches - b[1].matches);
    for (const [key] of gone.slice(0, board.size - EVENING_MAX_ENTRIES)) board.delete(key);
  }
}

/** The board sent with the room: most wins first (then the fewest matches, then the name). */
export function eveningBoard(room: ServerRoom): EveningEntry[] {
  if (!room.evening || room.evening.size === 0) return [];
  const here = new Map<string, string>();
  for (const p of room.players.values()) if (!p.enemyKind) here.set(eveningKey(p), p.id);
  return Array.from(room.evening.entries())
    .map(([key, rec]) => ({
      name: rec.name,
      isBot: rec.isBot,
      wins: rec.wins,
      matches: rec.matches,
      playerId: here.get(key) ?? null,
    }))
    .sort((a, b) => b.wins - a.wins || a.matches - b.matches || a.name.localeCompare(b.name, 'fr'))
    .slice(0, EVENING_BOARD_SIZE);
}
