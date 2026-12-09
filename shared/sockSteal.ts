import type { TeamId } from './types';

/**
 * « Vole la chaussette »: two teams, each with its sock hung at its base (two open-air spots far
 * apart, shared/objectives.ts getSockBases). Fly through the other team's sock to grab it, bring it
 * back to your own base while your own sock is at home: a capture. The carrier has no turbo; shot
 * down, it drops the sock where it fell: an opponent touching it takes it, a teammate of its owner
 * sends it home (it also goes home by itself after a while). First team to SOCK_TARGET captures wins
 * the round; on the timer, the most captures. Unlimited respawns near one's base.
 * Applied by the server (server/sockSteal.ts), drawn by the clients (src/engine/objectives3d.ts).
 */
export const SOCK_DURATION = 240;
export const SOCK_TARGET = 3;
/** Touching a sock (plane centre to sock) */
export const SOCK_GRAB_RADIUS = 14;
/** Bringing it home: distance to one's own base */
export const SOCK_CAPTURE_RADIUS = 24;
/** A dropped sock goes back to its base after this long */
export const SOCK_RETURN_TIME = 15;
/** Points: grab, return of one's own sock, capture (and to every teammate of the carrier) */
export const SOCK_TAKE_POINTS = 25;
export const SOCK_RETURN_POINTS = 50;
export const SOCK_CAPTURE_POINTS = 300;
export const SOCK_TEAM_POINTS = 50;

export type SockTeam = 'red' | 'blue';

export interface SockState {
  /** Position when not carried (at the base when home, where it fell when dropped) */
  x: number;
  y: number;
  z: number;
  carrierId: string | null;
  home: boolean;
  /** Dropped: seconds before it goes home by itself */
  returnIn: number;
}

export interface SockRoomState {
  red: SockState;
  blue: SockState;
  captures: { red: number; blue: number };
  target: number;
}

export function otherTeam(team: SockTeam): SockTeam {
  return team === 'red' ? 'blue' : 'red';
}

export function isSockTeam(team: TeamId): team is SockTeam {
  return team === 'red' || team === 'blue';
}

/** End of a round: a team reached the target, or the timer is over (most captures; a tie is a draw). */
export function sockOutcome(
  captures: { red: number; blue: number },
  roundTimer: number,
  target = SOCK_TARGET
): { finished: boolean; winnerTeam: TeamId; winnerName: string } {
  const name = (t: TeamId) => (t === 'red' ? 'Équipe Rouge' : t === 'blue' ? 'Équipe Bleue' : 'Égalité');
  if (captures.red >= target || captures.blue >= target) {
    const t: TeamId = captures.red >= target ? 'red' : 'blue';
    return { finished: true, winnerTeam: t, winnerName: name(t) };
  }
  if (roundTimer <= 0) {
    const t: TeamId = captures.red > captures.blue ? 'red' : captures.blue > captures.red ? 'blue' : 'none';
    return { finished: true, winnerTeam: t, winnerName: name(t) };
  }
  return { finished: false, winnerTeam: 'none', winnerName: '' };
}
