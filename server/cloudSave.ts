import { createHash } from 'node:crypto';
import express from 'express';
import { SAVE_MAX_BYTES, SAVE_TTL_SECONDS, SAVE_VERSION, normalizeSaveCode } from '../shared/saveCode';
import type { KvStore } from './storage/kv';

/**
 * « Sauvegarde en ligne » (/api/sauvegarde/…): the pilot's progress kept under their « code pilote ».
 * The server never stores the code itself, only a hash of it, and never looks inside the save beyond
 * its size and version (the page checks every field when it loads it back).
 *
 *   GET  /etat    → { enabled }
 *   POST /lire    { code }              → { ok, data, savedAt } | 404 introuvable
 *   POST /ecrire  { code, data, base }  → { ok, savedAt } | 409 conflit { savedAt, data }
 *
 * `base` is the `savedAt` of the online save the page last saw (null: a new save). When another device
 * wrote in between, nothing is overwritten: the page gets the newer save back (409), merges it with its
 * own and sends again. The code travels in the body, never in the address (addresses end up in logs).
 */

/**
 * Limits. Per minute, per address and for the whole server; per day, new saves (each one a new key in
 * the database) and Upstash commands in all, so that a flood can neither fill the free database shared
 * with the other sites nor use up its monthly allowance.
 */
export const SAVE_LIMITS = {
  windowMs: 60_000,
  readsPerIp: 20,
  writesPerIp: 12,
  readsTotal: 240,
  writesTotal: 120,
  newPerIpPerDay: 5,
  newPerDay: 200,
  commandsPerDay: 8000,
};
export type SaveLimits = typeof SAVE_LIMITS;

const DAY_MS = 86_400_000;

export function saveStorageKey(code: string): string {
  return 'sauvegarde:' + createHash('sha256').update('escadrille-jouet/sauvegarde/' + code).digest('hex');
}

/** Fixed windows, per key. */
class WindowCounter {
  private counts = new Map<string, { start: number; n: number }>();
  constructor(
    private windowMs: number,
    private now: () => number
  ) {}

  private current(key: string): { start: number; n: number } {
    const t = this.now();
    let c = this.counts.get(key);
    if (!c || t - c.start >= this.windowMs) {
      if (this.counts.size > 5000) this.prune(t);
      c = { start: t, n: 0 };
      this.counts.set(key, c);
    }
    return c;
  }

  /** Counts `n` more; false (and nothing counted) when that would go over `max` in the current window. */
  take(key: string, max: number, n = 1): boolean {
    const c = this.current(key);
    if (c.n + n > max) return false;
    c.n += n;
    return true;
  }

  private prune(t: number): void {
    for (const [k, c] of this.counts) if (t - c.start >= this.windowMs) this.counts.delete(k);
  }
}

/**
 * The visitor's address. On Render the site sits behind Cloudflare, which sets CF-Connecting-IP to the
 * real visitor (anything a visitor sends under that name is replaced); elsewhere, the first entry of
 * X-Forwarded-For (as for the Maître du jeu), else the socket's.
 */
export function clientAddress(
  req: { headers: Record<string, unknown>; socket?: { remoteAddress?: string } },
  onRender = !!process.env.RENDER
): string {
  const cf = req.headers['cf-connecting-ip'];
  if (onRender && typeof cf === 'string' && cf.trim()) return cf.trim().slice(0, 64);
  const fwd = req.headers['x-forwarded-for'];
  const first = (Array.isArray(fwd) ? String(fwd[0]) : typeof fwd === 'string' ? fwd : '').split(',')[0].trim();
  return (first || req.socket?.remoteAddress || 'inconnu').slice(0, 64);
}

type Reply = { status: number; body: Record<string, unknown> };
const fail = (status: number, error: string, extra: Record<string, unknown> = {}): Reply => ({
  status,
  body: { ok: false, error, ...extra },
});

/** The stored record, or null when absent or unreadable. */
function parseRecord(raw: string | null): { savedAt: number; data: unknown } | null {
  if (!raw) return null;
  try {
    const r = JSON.parse(raw) as { savedAt?: unknown; data?: unknown };
    return typeof r.savedAt === 'number' && r.data && typeof r.data === 'object' ? { savedAt: r.savedAt, data: r.data } : null;
  } catch {
    return null;
  }
}

export function createCloudSaveRouter(
  store: KvStore | null,
  opts: { now?: () => number; limits?: Partial<SaveLimits> } = {}
): express.Router {
  const now = opts.now ?? Date.now;
  const limits: SaveLimits = { ...SAVE_LIMITS, ...opts.limits };
  const perMinute = new WindowCounter(limits.windowMs, now);
  const perDay = new WindowCounter(DAY_MS, now);
  /** Last save written per key (a short fingerprint): the same save sent again costs no Upstash command */
  const lastWritten = new Map<string, { hash: string; savedAt: number }>();
  let lastErrorLog = 0;
  const logError = (err: unknown) => {
    if (now() - lastErrorLog < 60_000) return;
    lastErrorLog = now();
    console.error('[sauvegarde] Stockage injoignable :', err instanceof Error ? err.message : String(err));
  };
  /** Upstash commands left today for the whole game */
  const spend = (n: number) => perDay.take('commandes', limits.commandsPerDay, n);

  const router = express.Router();
  router.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  const json = express.json({ limit: SAVE_MAX_BYTES + 4096 });

  router.get('/etat', (_req, res) => {
    res.json({ enabled: !!store });
  });

  /** Over the per-minute limit? The address is checked first: a refused flood does not use up the total. */
  const limited = (ip: string, kind: 'read' | 'write'): boolean => {
    const perIp = kind === 'read' ? limits.readsPerIp : limits.writesPerIp;
    const total = kind === 'read' ? limits.readsTotal : limits.writesTotal;
    return !perMinute.take(`${kind}:${ip}`, perIp) || !perMinute.take(`${kind}:*`, total);
  };

  const read = async (req: express.Request): Promise<Reply> => {
    if (!store) return fail(503, 'indisponible');
    if (limited(clientAddress(req), 'read')) return fail(429, 'trop');
    const code = normalizeSaveCode((req.body as { code?: unknown } | undefined)?.code);
    if (!code) return fail(400, 'code');
    if (!spend(1)) return fail(503, 'indisponible');
    let raw: string | null;
    try {
      raw = await store.get(saveStorageKey(code));
    } catch (err) {
      logError(err);
      return fail(503, 'indisponible');
    }
    if (!raw) return fail(404, 'introuvable');
    const saved = parseRecord(raw);
    if (!saved) return fail(500, 'format');
    return { status: 200, body: { ok: true, savedAt: saved.savedAt, data: saved.data } };
  };

  const write = async (req: express.Request): Promise<Reply> => {
    if (!store) return fail(503, 'indisponible');
    const ip = clientAddress(req);
    if (limited(ip, 'write')) return fail(429, 'trop');
    const body = req.body as { code?: unknown; data?: unknown; base?: unknown } | undefined;
    const code = normalizeSaveCode(body?.code);
    if (!code) return fail(400, 'code');
    const data = body?.data;
    if (!data || typeof data !== 'object' || Array.isArray(data) || (data as { v?: unknown }).v !== SAVE_VERSION) {
      return fail(400, 'format');
    }
    const content = JSON.stringify(data);
    if (Buffer.byteLength(content) > SAVE_MAX_BYTES) return fail(413, 'trop-gros');
    const base = typeof body?.base === 'number' ? body.base : null;
    const key = saveStorageKey(code);
    const hash = createHash('sha1').update(content).digest('base64');
    // Same save as the one written last: already there
    const last = lastWritten.get(key);
    if (last?.hash === hash) return { status: 200, body: { ok: true, savedAt: last.savedAt, unchanged: true } };
    if (!spend(2)) return fail(503, 'indisponible');
    let current: { savedAt: number; data: unknown } | null;
    try {
      current = parseRecord(await store.get(key));
    } catch (err) {
      logError(err);
      return fail(503, 'indisponible');
    }
    // Another device wrote since this page last saw the save: it gets it back to merge first
    if (current && current.savedAt !== base) return fail(409, 'conflit', { savedAt: current.savedAt, data: current.data });
    if (!current && (!perDay.take(`nouvelles:${ip}`, limits.newPerIpPerDay) || !perDay.take('nouvelles:*', limits.newPerDay))) {
      return fail(429, 'trop');
    }
    const savedAt = Math.max(now(), (current?.savedAt ?? 0) + 1);
    try {
      await store.set(key, JSON.stringify({ savedAt, data }), SAVE_TTL_SECONDS);
    } catch (err) {
      logError(err);
      return fail(503, 'indisponible');
    }
    if (lastWritten.size >= 5000) lastWritten.clear();
    lastWritten.set(key, { hash, savedAt });
    return { status: 200, body: { ok: true, savedAt } };
  };

  router.post('/lire', json, (req, res) => {
    void read(req).then((r) => res.status(r.status).json(r.body));
  });
  router.post('/ecrire', json, (req, res) => {
    void write(req).then((r) => res.status(r.status).json(r.body));
  });

  // Unreadable or oversized body: a short JSON answer instead of Express's HTML page
  router.use((err: { status?: number; type?: string }, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (!err) return next();
    const tooBig = err.status === 413 || err.type === 'entity.too.large';
    res.status(tooBig ? 413 : 400).json({ ok: false, error: tooBig ? 'trop-gros' : 'format' });
  });

  return router;
}
