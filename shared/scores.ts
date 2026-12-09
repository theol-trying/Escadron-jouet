import type { MatchScoreEntry, RoomState, SurvivalState } from './types';

/**
 * Scores only, sent after a plane goes down instead of the whole room state (~8 KB with 16 pilots):
 * one compact row per pilot, merged into the room state the page already has.
 * [playerId, kills, assists, deaths, crashes, pickups, propsBroken, roundWins, score, alive, lives]
 */
export type ScoreRow = [string, number, number, number, number, number, number, number, number, 0 | 1, number];

export interface ScoresUpdate {
  rows: ScoreRow[];
  /** « Survie »: the wave state (one fly or drone fewer) */
  survival?: SurvivalState | null;
}

export function scoreRow(e: Omit<MatchScoreEntry, 'nickname' | 'isBot' | 'team' | 'planeId' | 'paintId'>): ScoreRow {
  return [
    e.playerId,
    e.kills,
    e.assists,
    e.deaths,
    e.crashes,
    e.pickups,
    e.propsBroken,
    e.roundWins,
    e.score,
    e.alive ? 1 : 0,
    e.livesRemaining,
  ];
}

/** Same order as the server's scoreboard: round wins, then score, then kills. */
export function sortScoreboard(board: MatchScoreEntry[]): MatchScoreEntry[] {
  return board.sort((a, b) => b.roundWins - a.roundWins || b.score - a.score || b.kills - a.kills);
}

/** The room state with the new scores (pilots unknown to the page are left for the next full state). */
export function applyScores(room: RoomState, update: ScoresUpdate): RoomState {
  if (!update || !Array.isArray(update.rows)) return room;
  const byId = new Map<string, ScoreRow>();
  for (const row of update.rows) {
    if (Array.isArray(row) && typeof row[0] === 'string') byId.set(row[0], row);
  }
  const scoreboard = sortScoreboard(
    room.scoreboard.map((e) => {
      const r = byId.get(e.playerId);
      if (!r) return e;
      return {
        ...e,
        kills: r[1],
        assists: r[2],
        deaths: r[3],
        crashes: r[4],
        pickups: r[5],
        propsBroken: r[6],
        roundWins: r[7],
        score: r[8],
        alive: r[9] === 1,
        livesRemaining: r[10],
      };
    })
  );
  return {
    ...room,
    scoreboard,
    ...(update.survival !== undefined ? { survival: update.survival } : {}),
  };
}
