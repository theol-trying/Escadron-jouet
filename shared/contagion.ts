import type { TeamId } from './types';

/**
 * « Contagion »: every pilot starts in their own plane (team blue) except one or two « patients
 * zéro » who start as flies (team red). A pilot shot down (stung, crashed…) comes back as a fly; the
 * flies come back as flies. Flies have no gun: they sting by flying into the pilots. The flies win
 * the round as soon as no pilot is left; the pilots still flying when the timer ends win it.
 * Applied by the server (server/contagion.ts).
 */
export const CONTAGION_DURATION = 150;
/** A sting of a player-controlled fly (a pilot holds 4 to 6 of them) */
export const CONTAGION_STING = 22;
export const CONTAGION_STING_COOLDOWN = 0.8;
/** Hull of a player-controlled fly (sturdier than the flies of « Survie ») */
export const CONTAGION_FLY_HP = 40;
/** A newcomer this long after the start of the round joins as a fly */
export const CONTAGION_LATE_JOIN = 8;
export const CONTAGION_PILOTS: TeamId = 'blue';
export const CONTAGION_FLIES: TeamId = 'red';

/** How many pilots start as flies: one, plus one for every six pilots (none when alone). */
export function patientZeroCount(pilots: number): number {
  if (pilots <= 1) return 0;
  return Math.max(1, Math.round(pilots / 6));
}

export interface ContagionOutcome {
  finished: boolean;
  winnerTeam: TeamId;
  winnerName: string;
}

/** End of a round: no pilot left (the flies win), or the timer is over (the pilots still flying win). */
export function contagionOutcome(teams: TeamId[], roundTimer: number): ContagionOutcome {
  const pilots = teams.filter((t) => t === CONTAGION_PILOTS).length;
  const flies = teams.filter((t) => t === CONTAGION_FLIES).length;
  if (pilots === 0 && flies > 0) return { finished: true, winnerTeam: CONTAGION_FLIES, winnerName: 'Les mouches' };
  if (roundTimer <= 0) {
    return pilots > 0
      ? { finished: true, winnerTeam: CONTAGION_PILOTS, winnerName: 'Les pilotes' }
      : { finished: true, winnerTeam: 'none', winnerName: 'Égalité' };
  }
  return { finished: false, winnerTeam: 'none', winnerName: '' };
}
