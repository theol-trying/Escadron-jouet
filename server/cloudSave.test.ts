import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { SAVE_LIMITS, clientAddress, createCloudSaveRouter, saveStorageKey, type SaveLimits } from './cloudSave';
import { KEY_PREFIX, createKvFromEnv, createMemoryKv, createUpstashKv, type KvStore } from './storage/kv';
import { SAVE_MAX_BYTES, SAVE_TTL_SECONDS, formatSaveCode, newSaveCode, normalizeSaveCode } from '../shared/saveCode';

const CODE = 'ABCDEFGHJKMN';

test('save codes: 12 characters without look-alikes, typed with dashes or spaces, never biased', () => {
  assert.equal(normalizeSaveCode('abcd-efgh-jkmn'), CODE);
  assert.equal(normalizeSaveCode(' ABCD EFGH JKMN '), CODE);
  assert.equal(formatSaveCode(CODE), 'ABCD-EFGH-JKMN');
  assert.equal(normalizeSaveCode('ABCD-EFGH-JKMO'), null, 'O is not in the alphabet');
  assert.equal(normalizeSaveCode('ABCD-EFGH-JKM'), null, 'too short');
  assert.equal(normalizeSaveCode(42), null);
  let seed = 7;
  const bytes = (n: number) => Uint8Array.from({ length: n }, () => (seed = (seed * 1103515245 + 12345) & 0xff));
  for (let i = 0; i < 50; i++) assert.ok(normalizeSaveCode(newSaveCode(bytes)), 'every new code is valid');
  // Bytes over the last full round of the alphabet are skipped (no bias): 255 only → none taken, then real ones
  let calls = 0;
  const skewed = (n: number) => (calls++ === 0 ? new Uint8Array(n).fill(255) : new Uint8Array(n).fill(3));
  assert.equal(newSaveCode(skewed), 'D'.repeat(12));
});

test('upstash client: one command per POST with the bearer token, errors and timeouts reported', async () => {
  const calls: Array<{ url: string; headers: Record<string, string>; body: unknown }> = [];
  const kv = createUpstashKv({
    url: 'https://exemple.upstash.io/',
    token: 'jeton-de-test',
    fetch: async (url, init) => {
      calls.push({ url, headers: init.headers, body: JSON.parse(init.body) });
      const cmd = JSON.parse(init.body) as string[];
      return { ok: true, status: 200, json: async () => ({ result: cmd[0] === 'GET' ? 'valeur' : cmd[0] === 'PING' ? 'PONG' : 'OK' }) };
    },
  });
  assert.equal(await kv.get('a'), 'valeur');
  await kv.set('a', 'b', 60);
  await kv.del('a');
  assert.equal(await kv.ping(), true);
  assert.equal(calls[0].url, 'https://exemple.upstash.io');
  assert.equal(calls[0].headers.Authorization, 'Bearer jeton-de-test');
  assert.deepEqual(calls[0].body, ['GET', `${KEY_PREFIX}a`]);
  assert.deepEqual(calls[1].body, ['SET', `${KEY_PREFIX}a`, 'b', 'EX', '60']);
  assert.deepEqual(calls[2].body, ['DEL', `${KEY_PREFIX}a`]);

  const failing = createUpstashKv({ url: 'https://x', token: 't', fetch: async () => ({ ok: false, status: 401, json: async () => ({}) }) });
  await assert.rejects(failing.get('a'), /401/);
  assert.equal(await failing.ping(), false);
  const erroring = createUpstashKv({ url: 'https://x', token: 't', fetch: async () => ({ ok: true, status: 200, json: async () => ({ error: 'WRONGPASS' }) }) });
  await assert.rejects(erroring.set('a', 'b'), /WRONGPASS/);
  const slow = createUpstashKv({
    url: 'https://x',
    token: 't',
    timeoutMs: 20,
    fetch: (_url, init) =>
      new Promise((_resolve, reject) => init.signal.addEventListener('abort', () => reject(new Error('aborted')))),
  });
  await assert.rejects(slow.get('a'), /20 ms/);
});

test('store from the environment: Upstash with both variables, memory in development, off in production', () => {
  assert.equal(createKvFromEnv({ UPSTASH_REDIS_REST_URL: 'https://a.upstash.io', UPSTASH_REDIS_REST_TOKEN: 't' }, true)?.backend, 'upstash');
  assert.equal(createKvFromEnv({}, false)?.backend, 'memoire');
  assert.equal(createKvFromEnv({}, true), null);
  const log = console.error;
  console.error = () => {};
  try {
    assert.equal(createKvFromEnv({ UPSTASH_REDIS_REST_URL: 'https://a.upstash.io' }, true), null, 'one variable is not enough');
    assert.equal(createKvFromEnv({ UPSTASH_REDIS_REST_URL: 'http://a', UPSTASH_REDIS_REST_TOKEN: 't' }, true), null, 'https only');
  } finally {
    console.error = log;
  }
});

test('memory store: values expire after their time to live', async () => {
  let t = 1000;
  const kv = createMemoryKv(() => t);
  await kv.set('k', 'v', 10);
  assert.equal(await kv.get('k'), 'v');
  t += 10_001;
  assert.equal(await kv.get('k'), null);
});

async function withServer(store: KvStore | null, run: (base: string) => Promise<void>, limits?: Partial<SaveLimits>) {
  const app = express();
  app.use('/api/sauvegarde', createCloudSaveRouter(store, { limits }));
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  try {
    await run(`http://127.0.0.1:${port}/api/sauvegarde`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

const post = (url: string, body: unknown, headers: Record<string, string> = {}) =>
  fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });

test('save routes: write then read back under the code, hashed key, expiry, checks on code, version and size', async () => {
  const writes: Array<{ key: string; ttl?: number }> = [];
  const mem = createMemoryKv();
  const store: KvStore = { ...mem, set: async (key, value, ttl) => (writes.push({ key, ttl }), mem.set(key, value, ttl)) };
  await withServer(store, async (base) => {
    assert.deepEqual(await (await fetch(`${base}/etat`)).json(), { enabled: true });
    const data = { v: 1, progress: { matches: 3 } };
    let r = await post(`${base}/ecrire`, { code: 'abcd-efgh-jkmn', data });
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('cache-control'), 'no-store');
    assert.equal(writes.length, 1);
    assert.equal(writes[0].key, saveStorageKey(CODE));
    assert.ok(!writes[0].key.includes(CODE), 'the code itself is never stored');
    assert.equal(writes[0].ttl, SAVE_TTL_SECONDS);
    // Same content again: no new write
    r = await post(`${base}/ecrire`, { code: CODE, data });
    assert.equal(r.status, 200);
    assert.equal(writes.length, 1);

    r = await post(`${base}/lire`, { code: 'ABCD EFGH JKMN' });
    const got = (await r.json()) as { ok: boolean; data: unknown; savedAt: number };
    assert.equal(got.ok, true);
    assert.deepEqual(got.data, data);
    assert.ok(got.savedAt > 0);

    assert.equal((await post(`${base}/lire`, { code: 'ZZZZ-ZZZZ-ZZZZ' })).status, 404);
    assert.equal((await post(`${base}/lire`, { code: 'pas un code' })).status, 400);
    assert.equal((await post(`${base}/ecrire`, { code: CODE, data: { v: 99 } })).status, 400, 'unknown version');
    assert.equal((await post(`${base}/ecrire`, { code: CODE, data: [1, 2] })).status, 400);
    const big = { v: 1, blob: 'x'.repeat(SAVE_MAX_BYTES) };
    assert.equal((await post(`${base}/ecrire`, { code: CODE, data: big })).status, 413);
    const huge = await post(`${base}/ecrire`, { code: CODE, data: { v: 1, blob: 'x'.repeat(SAVE_MAX_BYTES * 2) } });
    assert.equal(huge.status, 413);
    assert.deepEqual(await huge.json(), { ok: false, error: 'trop-gros' });
    const broken = await post(`${base}/ecrire`, '{pas du json');
    assert.equal(broken.status, 400);
    assert.deepEqual(await broken.json(), { ok: false, error: 'format' });
  });
});

test('save routes: switched off without a store, 503 when the store fails, limits per address', async () => {
  await withServer(null, async (base) => {
    assert.deepEqual(await (await fetch(`${base}/etat`)).json(), { enabled: false });
    assert.equal((await post(`${base}/lire`, { code: CODE })).status, 503);
  });
  const down: KvStore = {
    backend: 'upstash',
    get: async () => Promise.reject(new Error('panne')),
    set: async () => Promise.reject(new Error('panne')),
    del: async () => {},
    ping: async () => false,
  };
  const log = console.error;
  console.error = () => {};
  try {
    await withServer(down, async (base) => {
      assert.equal((await post(`${base}/lire`, { code: CODE })).status, 503);
      assert.equal((await post(`${base}/ecrire`, { code: CODE, data: { v: 1 } })).status, 503);
    });
  } finally {
    console.error = log;
  }
  await withServer(createMemoryKv(), async (base) => {
    const from = (ip: string) => ({ 'X-Forwarded-For': `${ip}, 10.0.0.1` });
    for (let i = 0; i < SAVE_LIMITS.readsPerIp; i++) assert.equal((await post(`${base}/lire`, { code: CODE }, from('9.9.9.9'))).status, 404);
    assert.equal((await post(`${base}/lire`, { code: CODE }, from('9.9.9.9'))).status, 429, 'over the limit');
    assert.equal((await post(`${base}/lire`, { code: CODE }, from('8.8.8.8'))).status, 404, 'another address is not affected');
  });
});

test('visitor address: Cloudflare header on Render, else the first forwarded one, else the socket', () => {
  const req = (headers: Record<string, unknown>) => ({ headers, socket: { remoteAddress: '127.0.0.1' } });
  assert.equal(clientAddress(req({ 'cf-connecting-ip': '5.6.7.8', 'x-forwarded-for': '1.1.1.1, 10.0.0.1' }), true), '5.6.7.8');
  assert.equal(clientAddress(req({ 'cf-connecting-ip': '5.6.7.8', 'x-forwarded-for': '1.1.1.1, 10.0.0.1' }), false), '1.1.1.1');
  assert.equal(clientAddress(req({ 'x-forwarded-for': '1.1.1.1, 10.0.0.1' }), true), '1.1.1.1');
  assert.equal(clientAddress(req({}), true), '127.0.0.1');
});

test('save routes: a device that missed a newer save gets it back instead of overwriting it', async () => {
  await withServer(createMemoryKv(), async (base) => {
    const first = (await (await post(`${base}/ecrire`, { code: CODE, data: { v: 1, n: 1 }, base: null })).json()) as { savedAt: number };
    // Device B, in step with the first save, writes
    const second = await post(`${base}/ecrire`, { code: CODE, data: { v: 1, n: 2 }, base: first.savedAt });
    assert.equal(second.status, 200);
    const { savedAt: s2 } = (await second.json()) as { savedAt: number };
    assert.ok(s2 > first.savedAt);
    // Device A, still on the first save, is refused and given the newer one
    const stale = await post(`${base}/ecrire`, { code: CODE, data: { v: 1, n: 3 }, base: first.savedAt });
    assert.equal(stale.status, 409);
    assert.deepEqual(await stale.json(), { ok: false, error: 'conflit', savedAt: s2, data: { v: 1, n: 2 } });
    // A page that believes the code is new is refused too
    assert.equal((await post(`${base}/ecrire`, { code: CODE, data: { v: 1, n: 4 } })).status, 409);
    // Once merged, sent again with the right base: accepted
    assert.equal((await post(`${base}/ecrire`, { code: CODE, data: { v: 1, n: 5 }, base: s2 })).status, 200);
    const back = (await (await post(`${base}/lire`, { code: CODE })).json()) as { data: unknown };
    assert.deepEqual(back.data, { v: 1, n: 5 });
  });
});

test('save routes: daily caps on new saves and Upstash commands, a refused flood does not block others', async () => {
  const from = (ip: string) => ({ 'X-Forwarded-For': ip });
  const codes = ['AAAA', 'BBBB', 'CCCC', 'DDDD'].map((p) => p + 'EFGHJKMN');
  await withServer(
    createMemoryKv(),
    async (base) => {
      for (const code of codes.slice(0, 2)) assert.equal((await post(`${base}/ecrire`, { code, data: { v: 1 } }, from('7.7.7.7'))).status, 200);
      assert.equal((await post(`${base}/ecrire`, { code: codes[2], data: { v: 1 } }, from('7.7.7.7'))).status, 429, 'third new save today');
      // Writing again to its own saves is still fine
      const r = (await (await post(`${base}/lire`, { code: codes[0] }, from('7.7.7.7'))).json()) as { savedAt: number };
      assert.equal((await post(`${base}/ecrire`, { code: codes[0], data: { v: 1, x: 1 }, base: r.savedAt }, from('7.7.7.7'))).status, 200);
      assert.equal((await post(`${base}/ecrire`, { code: codes[3], data: { v: 1 } }, from('6.6.6.6'))).status, 200);
    },
    { newPerIpPerDay: 2 }
  );
  await withServer(
    createMemoryKv(),
    async (base) => {
      // 1 read + 2 (check + write) = the whole day
      assert.equal((await post(`${base}/lire`, { code: CODE })).status, 404);
      assert.equal((await post(`${base}/ecrire`, { code: CODE, data: { v: 1 } })).status, 200);
      assert.equal((await post(`${base}/lire`, { code: CODE })).status, 503, 'commands of the day used up');
    },
    { commandsPerDay: 3 }
  );
  await withServer(
    createMemoryKv(),
    async (base) => {
      for (let i = 0; i < 10; i++) await post(`${base}/lire`, { code: CODE }, from('9.9.9.9'));
      assert.equal((await post(`${base}/lire`, { code: CODE }, from('8.8.8.8'))).status, 404, 'the flood was refused before counting');
    },
    { readsPerIp: 2, readsTotal: 4 }
  );
});
