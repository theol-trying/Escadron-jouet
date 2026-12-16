/**
 * Small key-value store for what must outlive a restart of the server (Render restarts it at each deploy
 * and after a quiet spell on the free plan): Upstash Redis through its REST API when the two variables
 * UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN are set (no extra package: native fetch), else a
 * store in memory (development only: lost when the server stops).
 *
 * Every key of the game starts with « escadron: », so the same Upstash database can be shared with the
 * other sites without any clash.
 */

export const KEY_PREFIX = 'escadron:';
/** An Upstash call that takes longer than this is given up (the game never waits on it) */
export const UPSTASH_TIMEOUT_MS = 4000;

export type KvBackend = 'upstash' | 'memoire';

export interface KvStore {
  readonly backend: KvBackend;
  get(key: string): Promise<string | null>;
  /** Writes the value; `ttlSeconds`: it disappears by itself after that long without a new write */
  set(key: string, value: string, ttlSeconds?: number): Promise<void>;
  del(key: string): Promise<void>;
  /** A round trip to the store (true when it answers) */
  ping(): Promise<boolean>;
}

type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal: AbortSignal }) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}>;

/** One Redis command through the Upstash REST API: POST [« SET », key, value…] → { result } or { error }. */
export function createUpstashClient(opts: { url: string; token: string; fetch?: FetchLike; timeoutMs?: number }) {
  const url = opts.url.replace(/\/+$/, '');
  const doFetch: FetchLike = opts.fetch ?? (globalThis.fetch as unknown as FetchLike);
  const timeoutMs = opts.timeoutMs ?? UPSTASH_TIMEOUT_MS;
  return async function command(cmd: string[]): Promise<unknown> {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await doFetch(url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${opts.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(cmd),
        signal: ctrl.signal,
      });
      // (the answer never repeats the token, but an error message must not either: status only)
      if (!res.ok) throw new Error(`Upstash a répondu ${res.status}`);
      const data = (await res.json()) as { result?: unknown; error?: unknown } | null;
      if (data && typeof data === 'object' && 'error' in data && data.error) throw new Error(`Upstash : ${String(data.error)}`);
      return data && typeof data === 'object' ? data.result : null;
    } catch (err) {
      if (ctrl.signal.aborted) throw new Error(`Upstash n'a pas répondu en ${timeoutMs} ms`);
      throw err;
    } finally {
      clearTimeout(timer);
    }
  };
}

/** Upstash Redis store (keys prefixed with « escadron: »). */
export function createUpstashKv(opts: { url: string; token: string; fetch?: FetchLike; timeoutMs?: number }): KvStore {
  const command = createUpstashClient(opts);
  const k = (key: string) => KEY_PREFIX + key;
  return {
    backend: 'upstash',
    async get(key) {
      const r = await command(['GET', k(key)]);
      return typeof r === 'string' ? r : null;
    },
    async set(key, value, ttlSeconds) {
      const cmd = ['SET', k(key), value];
      if (ttlSeconds && ttlSeconds > 0) cmd.push('EX', String(Math.floor(ttlSeconds)));
      await command(cmd);
    },
    async del(key) {
      await command(['DEL', k(key)]);
    },
    async ping() {
      try {
        return (await command(['PING'])) === 'PONG';
      } catch {
        return false;
      }
    },
  };
}

/** Store in memory, same behaviour (expiry included): development and tests. */
export function createMemoryKv(now: () => number = Date.now): KvStore {
  const data = new Map<string, { value: string; expiresAt: number | null }>();
  const live = (key: string) => {
    const e = data.get(key);
    if (e && e.expiresAt !== null && e.expiresAt <= now()) {
      data.delete(key);
      return undefined;
    }
    return e;
  };
  return {
    backend: 'memoire',
    async get(key) {
      return live(KEY_PREFIX + key)?.value ?? null;
    },
    async set(key, value, ttlSeconds) {
      data.set(KEY_PREFIX + key, { value, expiresAt: ttlSeconds && ttlSeconds > 0 ? now() + ttlSeconds * 1000 : null });
    },
    async del(key) {
      data.delete(KEY_PREFIX + key);
    },
    async ping() {
      return true;
    },
  };
}

/**
 * The store of this server: Upstash when both variables are set; otherwise memory in development, and
 * nothing at all in production (better no online save than one that silently forgets at each restart).
 */
export function createKvFromEnv(env: Record<string, string | undefined>, isProd: boolean): KvStore | null {
  const url = (env.UPSTASH_REDIS_REST_URL ?? '').trim();
  const token = (env.UPSTASH_REDIS_REST_TOKEN ?? '').trim();
  if (url && token) {
    if (!/^https:\/\//i.test(url)) {
      console.error('[sauvegarde] UPSTASH_REDIS_REST_URL doit commencer par https:// : sauvegarde en ligne désactivée');
      return null;
    }
    return createUpstashKv({ url, token });
  }
  if (url || token) {
    console.error('[sauvegarde] Il faut les DEUX variables UPSTASH_REDIS_REST_URL et UPSTASH_REDIS_REST_TOKEN : sauvegarde en ligne désactivée');
  }
  return isProd ? null : createMemoryKv();
}
