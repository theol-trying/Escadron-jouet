import { localSaveChanged } from './cloudSave/notify';
import type { GameModeId, MapId } from '../shared/types';

/**
 * « Carnet de vol »: the pilot's own log on this device — the last matches, totals, and three
 * « défis du jour » that change every day (the same three for everyone on a given date). A finished
 * challenge counts toward the progression (a sticker), and a day with a challenge done keeps the
 * series of days going.
 */

export type ChallengeKind =
  | 'kills'
  | 'wins'
  | 'matches'
  | 'roundWins'
  | 'pickups'
  | 'props'
  | 'cleanMatch'
  | 'podiums'
  | 'modeMatch';

export interface ChallengeDef {
  id: string;
  kind: ChallengeKind;
  target: number;
  /** « modeMatch »: the mode to play */
  mode?: GameModeId;
}

/** Every challenge that can be drawn (one kind at most per day). */
export const CHALLENGE_POOL: ChallengeDef[] = [
  { id: 'kills5', kind: 'kills', target: 5 },
  { id: 'kills12', kind: 'kills', target: 12 },
  { id: 'win1', kind: 'wins', target: 1 },
  { id: 'win2', kind: 'wins', target: 2 },
  { id: 'matches3', kind: 'matches', target: 3 },
  { id: 'rounds3', kind: 'roundWins', target: 3 },
  { id: 'pickups8', kind: 'pickups', target: 8 },
  { id: 'props4', kind: 'props', target: 4 },
  { id: 'clean1', kind: 'cleanMatch', target: 1 },
  { id: 'podium2', kind: 'podiums', target: 2 },
  { id: 'survival', kind: 'modeMatch', target: 1, mode: 'survival' },
  { id: 'race', kind: 'modeMatch', target: 1, mode: 'ring_race' },
  { id: 'king', kind: 'modeMatch', target: 1, mode: 'king_of_sky' },
  { id: 'teams', kind: 'modeMatch', target: 1, mode: 'last_plane_teams' },
];

export const DAILY_CHALLENGES = 3;
/** Matches kept in the log */
export const LOG_HISTORY = 20;

export interface MatchLogEntry {
  /** End of the match (ms since 1970) */
  at: number;
  mode: GameModeId;
  mapId: MapId;
  /** Place in the scoreboard (1 = first) and number of pilots */
  rank: number;
  pilots: number;
  kills: number;
  deaths: number;
  score: number;
  won: boolean;
}

export interface FlightLog {
  /** Day of the current challenges (local date « YYYY-MM-DD ») */
  day: string;
  /** Progress of today's challenges, by id */
  progress: Record<string, number>;
  /** Today's challenges already done */
  done: string[];
  /** Days in a row with at least one challenge done, and the last such day */
  streak: number;
  lastDoneDay: string | null;
  totals: {
    matches: number;
    wins: number;
    kills: number;
    pickups: number;
    props: number;
    challenges: number;
    bestScore: number;
  };
  history: MatchLogEntry[];
}

/** What a finished match brings to the log (the local pilot's line of the scoreboard). */
export interface MatchResult {
  mode: GameModeId;
  mapId: MapId;
  kills: number;
  deaths: number;
  crashes: number;
  pickups: number;
  propsBroken: number;
  roundWins: number;
  score: number;
  won: boolean;
  rank: number;
  pilots: number;
}

/** Local date « YYYY-MM-DD ». */
export function dayKey(date: Date): string {
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${m}-${d}`;
}

/** The day before `day` (« YYYY-MM-DD »). */
function previousDay(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  return dayKey(new Date(y, m - 1, d - 1));
}

/** Small deterministic generator (same date → same challenges for everyone). */
function seeded(text: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The three challenges of a day: drawn from the pool, never two of the same kind. */
export function dailyChallenges(day: string): ChallengeDef[] {
  const rnd = seeded(`escadrille:${day}`);
  const pool = [...CHALLENGE_POOL];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const out: ChallengeDef[] = [];
  for (const c of pool) {
    if (out.length >= DAILY_CHALLENGES) break;
    if (!out.some((o) => o.kind === c.kind)) out.push(c);
  }
  return out;
}

/** How much a match moves a challenge forward. */
export function challengeGain(c: ChallengeDef, r: MatchResult): number {
  switch (c.kind) {
    case 'kills':
      return r.kills;
    case 'wins':
      return r.won ? 1 : 0;
    case 'matches':
      return 1;
    case 'roundWins':
      return r.roundWins;
    case 'pickups':
      return r.pickups;
    case 'props':
      return r.propsBroken;
    case 'cleanMatch':
      return r.crashes === 0 ? 1 : 0;
    case 'podiums':
      return r.rank <= 3 && r.pilots > 1 ? 1 : 0;
    case 'modeMatch':
      return r.mode === c.mode ? 1 : 0;
  }
}

export function emptyFlightLog(today: string): FlightLog {
  return {
    day: today,
    progress: {},
    done: [],
    streak: 0,
    lastDoneDay: null,
    totals: { matches: 0, wins: 0, kills: 0, pickups: 0, props: 0, challenges: 0, bestScore: 0 },
    history: [],
  };
}

/** A new day: fresh challenges (the series breaks if yesterday had none done). */
export function rollDay(log: FlightLog, today: string): FlightLog {
  if (log.day === today) return log;
  const keepStreak = log.lastDoneDay === today || log.lastDoneDay === previousDay(today);
  return { ...log, day: today, progress: {}, done: [], streak: keepStreak ? log.streak : 0 };
}

/** Adds a finished match; returns the new log and the challenges it just completed. */
export function recordMatchInLog(
  log: FlightLog,
  r: MatchResult,
  now: Date
): { log: FlightLog; completed: ChallengeDef[] } {
  const today = dayKey(now);
  const base = rollDay(log, today);
  const progress = { ...base.progress };
  const done = [...base.done];
  const completed: ChallengeDef[] = [];
  for (const c of dailyChallenges(today)) {
    if (done.includes(c.id)) continue;
    const value = Math.min(c.target, (progress[c.id] ?? 0) + Math.max(0, Math.floor(challengeGain(c, r))));
    progress[c.id] = value;
    if (value >= c.target) {
      done.push(c.id);
      completed.push(c);
    }
  }
  let { streak, lastDoneDay } = base;
  if (completed.length > 0 && lastDoneDay !== today) {
    streak = lastDoneDay === previousDay(today) ? streak + 1 : 1;
    lastDoneDay = today;
  }
  const t = base.totals;
  const entry: MatchLogEntry = {
    at: now.getTime(),
    mode: r.mode,
    mapId: r.mapId,
    rank: r.rank,
    pilots: r.pilots,
    kills: r.kills,
    deaths: r.deaths,
    score: r.score,
    won: r.won,
  };
  return {
    completed,
    log: {
      day: today,
      progress,
      done,
      streak,
      lastDoneDay,
      totals: {
        matches: t.matches + 1,
        wins: t.wins + (r.won ? 1 : 0),
        kills: t.kills + Math.max(0, r.kills),
        pickups: t.pickups + Math.max(0, r.pickups),
        props: t.props + Math.max(0, r.propsBroken),
        challenges: t.challenges + completed.length,
        bestScore: Math.max(t.bestScore, r.score),
      },
      history: [entry, ...base.history].slice(0, LOG_HISTORY),
    },
  };
}

const KEY = 'ej_flight_log';

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);

/** The log saved on this device (broken or missing parts start fresh), rolled to today. */
export function loadFlightLog(now: Date): FlightLog {
  const today = dayKey(now);
  try {
    const log = parseFlightLog(JSON.parse(localStorage.getItem(KEY) || 'null'), today);
    if (log) return rollDay(log, today);
  } catch {
    // unreadable: start a new log
  }
  return emptyFlightLog(today);
}

/** A log read back from anywhere (this device, the online save): every field checked, null if not one. */
export function parseFlightLog(value: unknown, today: string): FlightLog | null {
  const raw = value as Partial<FlightLog> | null;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const t = (raw.totals ?? {}) as Partial<FlightLog['totals']>;
  const progress: Record<string, number> = {};
  if (raw.progress && typeof raw.progress === 'object') {
    for (const [k, v] of Object.entries(raw.progress)) if (CHALLENGE_POOL.some((c) => c.id === k)) progress[k] = num(v);
  }
  const isDay = (d: unknown): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d);
  return {
    day: isDay(raw.day) ? raw.day : today,
    progress,
    done: Array.isArray(raw.done) ? [...new Set(raw.done.filter((d): d is string => CHALLENGE_POOL.some((c) => c.id === d)))] : [],
    streak: num(raw.streak),
    lastDoneDay: isDay(raw.lastDoneDay) ? raw.lastDoneDay : null,
    totals: {
      matches: num(t.matches),
      wins: num(t.wins),
      kills: num(t.kills),
      pickups: num(t.pickups),
      props: num(t.props),
      challenges: num(t.challenges),
      bestScore: num(t.bestScore),
    },
    history: Array.isArray(raw.history)
      ? raw.history.map(parseLogEntry).filter((h): h is MatchLogEntry => h !== null).slice(0, LOG_HISTORY)
      : [],
  };
}

/** One line of the history, every field checked (the page shows them). */
function parseLogEntry(value: unknown): MatchLogEntry | null {
  const h = value as Partial<MatchLogEntry> | null;
  // A date the page can show (a far-off one would make the « Carnet » fail to display)
  if (!h || typeof h !== 'object' || typeof h.at !== 'number' || !(h.at > 0 && h.at <= Date.now() + 86_400_000)) return null;
  if (typeof h.mode !== 'string' || typeof h.mapId !== 'string') return null;
  return {
    at: h.at,
    mode: h.mode,
    mapId: h.mapId,
    rank: num(h.rank),
    pilots: num(h.pilots),
    kills: num(h.kills),
    deaths: num(h.deaths),
    score: num(h.score),
    won: h.won === true,
  };
}

export function saveFlightLog(log: FlightLog): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(log));
  } catch {
    // storage unavailable: the log simply won't persist
  }
  localSaveChanged();
}
