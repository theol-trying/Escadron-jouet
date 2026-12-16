import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { createCloudSaveRouter } from '../../server/cloudSave';
import { createMemoryKv } from '../../server/storage/kv';

class FakeStorage {
  map = new Map<string, string>();
  get length() {
    return this.map.size;
  }
  key(i: number) {
    return [...this.map.keys()][i] ?? null;
  }
  getItem(k: string) {
    return this.map.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.map.set(k, String(v));
  }
  removeItem(k: string) {
    this.map.delete(k);
  }
  clear() {
    this.map.clear();
  }
}

const progress = (matches: number, marbles: string[] = []) =>
  JSON.stringify({ matches, wins: 0, kills: 0, challenges: 0, marbles, kept: [] });

test('online save on a page: merges what another device wrote, never takes it back, forgetting wins', async () => {
  const app = express();
  app.use('/api/sauvegarde', createCloudSaveRouter(createMemoryKv()));
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const realFetch = globalThis.fetch;
  let requests = 0;
  let hold: { started: () => void; release: Promise<void> } | null = null;
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    requests++;
    if (hold) {
      const h = hold;
      hold = null;
      h.started();
      await h.release;
    }
    return realFetch(typeof url === 'string' && url.startsWith('/') ? origin + url : url, init);
  }) as typeof fetch;
  const ls = new FakeStorage();
  const g = globalThis as unknown as { window?: unknown };
  g.window = { localStorage: ls, addEventListener: () => {} };
  const api = (path: string, body: unknown) =>
    realFetch(`${origin}/api/sauvegarde${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }).then((r) => r.json() as Promise<{ savedAt: number; data: { progress: { matches: number; marbles: string[] } } }>);

  try {
    const cloud = await import('./cloudSave');
    ls.setItem('ej_progress', progress(3));
    assert.equal((await cloud.createCode()).ok, true);
    const code = cloud.savedCode();
    assert.ok(code);

    // Another device plays: a marble and 10 matches
    const other = await api('/lire', { code });
    other.data.progress.matches = 10;
    other.data.progress.marbles = ['desk:0'];
    await api('/ecrire', { code, data: other.data, base: other.savedAt });

    // This page never saw it and plays one more match: refused, merged, sent again
    ls.setItem('ej_progress', progress(4));
    assert.equal((await cloud.pushNow()).ok, true);
    let online = await api('/lire', { code });
    assert.deepEqual([online.data.progress.matches, online.data.progress.marbles], [10, ['desk:0']]);
    assert.deepEqual(JSON.parse(ls.getItem('ej_progress') ?? '{}').marbles, ['desk:0'], 'the marble reached this device');

    // The game, with its older progress still in memory, saves again: the marble stays online
    ls.setItem('ej_progress', progress(11));
    assert.equal((await cloud.pushNow()).ok, true);
    online = await api('/lire', { code });
    assert.deepEqual([online.data.progress.matches, online.data.progress.marbles], [11, ['desk:0']]);

    // Nothing new: no request at all
    const before = requests;
    assert.equal((await cloud.pushNow()).ok, true);
    assert.equal(requests, before);

    // « Oublier » while a save is on its way: the code does not come back
    ls.setItem('ej_progress', progress(12));
    let started!: () => void;
    const onWay = new Promise<void>((resolve) => (started = resolve));
    let release!: () => void;
    hold = { started, release: new Promise<void>((resolve) => (release = resolve)) };
    const pending = cloud.pushNow();
    await onWay;
    cloud.forgetCode();
    release();
    await pending;
    assert.equal(cloud.savedCode(), null);
    assert.equal(ls.getItem('ej_save_code'), null);
    assert.equal(ls.getItem('ej_save_at'), null);
  } finally {
    globalThis.fetch = realFetch;
    delete g.window;
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
