import { createHash, timingSafeEqual } from 'node:crypto';

/**
 * « Maître du jeu »: the site owner, recognised by a secret token set on Render (environment
 * variable MAITRE_DU_JEU_TOKEN, never in the code nor sent to the players). With it: remove or ban
 * a pilot from any room, take the host role, start / stop / close a room, send a message to all.
 */

/** Shorter tokens are refused (the feature then stays off): too easy to guess */
export const GAME_MASTER_TOKEN_MIN_LENGTH = 16;
/** Wrong tokens allowed per address before waiting */
export const AUTH_MAX_FAILURES = 5;
export const AUTH_WINDOW_MS = 15 * 60 * 1000;
/** Bans: from a few minutes to a week */
export const BAN_MIN_MINUTES = 5;
export const BAN_MAX_MINUTES = 7 * 24 * 60;
/** A pilot removed by the host cannot come back to that room for this long */
export const HOST_KICK_BLOCK_MS = 5 * 60 * 1000;
export const ANNOUNCE_MAX_LENGTH = 140;

/** The configured token, or null when missing / too short (the feature is then off). */
export function gameMasterTokenFrom(value: string | undefined): string | null {
  const t = (value ?? '').trim();
  return t.length >= GAME_MASTER_TOKEN_MIN_LENGTH ? t : null;
}

const digest = (s: string) => createHash('sha256').update(s, 'utf8').digest();

/** Compares in constant time (same duration whatever the given token, even its length). */
export function tokenMatches(expected: string | null, given: unknown): boolean {
  if (!expected || typeof given !== 'string' || given.length === 0 || given.length > 256) return false;
  return timingSafeEqual(digest(expected), digest(given.trim()));
}

/** Short irreversible key of an address (the raw address is never kept). */
export function addressKey(address: string): string {
  return digest(`escadrille:${address}`).toString('hex').slice(0, 24);
}

/** Address of a socket.io client behind Render's proxy (first entry of x-forwarded-for). */
export function clientAddress(headers: Record<string, unknown>, fallback: string): string {
  const fwd = headers['x-forwarded-for'];
  const first = (Array.isArray(fwd) ? fwd[0] : typeof fwd === 'string' ? fwd : '').split(',')[0].trim();
  return first || fallback || 'inconnue';
}

/** Wrong token attempts per address: AUTH_MAX_FAILURES per window, then wait. */
export class AuthLimiter {
  private failures = new Map<string, { count: number; since: number }>();

  public allowed(key: string, now: number): boolean {
    const f = this.failures.get(key);
    if (!f || now - f.since >= AUTH_WINDOW_MS) return true;
    return f.count < AUTH_MAX_FAILURES;
  }

  public fail(key: string, now: number): void {
    const f = this.failures.get(key);
    if (!f || now - f.since >= AUTH_WINDOW_MS) this.failures.set(key, { count: 1, since: now });
    else f.count++;
    // (keep the map small)
    if (this.failures.size > 5000) {
      for (const [k, v] of this.failures) if (now - v.since >= AUTH_WINDOW_MS) this.failures.delete(k);
    }
  }

  public succeed(key: string): void {
    this.failures.delete(key);
  }
}

export interface BanEntry {
  id: string;
  nickname: string;
  /** Session token of the tab and key of the address: either one is enough to refuse the pilot */
  sessionToken: string;
  address: string;
  until: number;
}

/** Bans of the Maître du jeu (in memory: a new deployment lifts them). */
export class BanList {
  private bans: BanEntry[] = [];
  private nextId = 1;

  public add(entry: Omit<BanEntry, 'id' | 'until'>, minutes: number, now: number): BanEntry {
    const m = Math.min(BAN_MAX_MINUTES, Math.max(BAN_MIN_MINUTES, Math.round(Number.isFinite(minutes) ? minutes : BAN_MIN_MINUTES)));
    const ban: BanEntry = { ...entry, id: `b${this.nextId++}`, until: now + m * 60000 };
    this.bans.push(ban);
    return ban;
  }

  public isBanned(sessionToken: string, address: string, now: number): boolean {
    this.prune(now);
    return this.bans.some((b) => b.sessionToken === sessionToken || b.address === address);
  }

  public remove(id: string): boolean {
    const before = this.bans.length;
    this.bans = this.bans.filter((b) => b.id !== id);
    return this.bans.length < before;
  }

  public list(now: number): BanEntry[] {
    this.prune(now);
    return [...this.bans];
  }

  private prune(now: number): void {
    this.bans = this.bans.filter((b) => b.until > now);
  }
}

/** Message to every pilot: one line, trimmed, at most ANNOUNCE_MAX_LENGTH characters. */
export function cleanAnnouncement(text: unknown): string | null {
  if (typeof text !== 'string') return null;
  // eslint-disable-next-line no-control-regex
  const t = text.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();
  return t.length > 0 ? t.slice(0, ANNOUNCE_MAX_LENGTH) : null;
}
