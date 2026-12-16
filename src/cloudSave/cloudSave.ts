import { newSaveCode, normalizeSaveCode } from '../../shared/saveCode';
import { dayKey } from '../flightLog';
import { onLocalSaveChanged } from './notify';
import { applySave, collectSave, mergeSaves, parseSaveData, sameSave, type SaveData } from './saveData';

/**
 * « Sauvegarde en ligne », page side: the « code pilote » kept on this device, the save sent a few
 * seconds after each change (end of a match, marble found, new plane…), and pulled back when the page
 * opens so that two devices with the same code share their progress.
 */

const CODE_KEY = 'ej_save_code';
const SAVED_AT_KEY = 'ej_save_at';
const API = '/api/sauvegarde';
/** Changes close together are sent once */
const PUSH_DELAY_MS = 5000;

export type CloudError =
  | 'indisponible'
  | 'code'
  | 'introuvable'
  | 'trop'
  | 'trop-gros'
  | 'format'
  | 'conflit'
  | 'reseau';
export type CloudResult<T = object> = ({ ok: true } & T) | { ok: false; error: CloudError };

const today = () => dayKey(new Date());

function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** The code of this device (12 characters), or null when the pilot has none. */
export function savedCode(): string | null {
  try {
    return normalizeSaveCode(storage()?.getItem(CODE_KEY));
  } catch {
    return null;
  }
}

/**
 * When the online save this device is in step with was written (ms), or null. Shown as « dernière
 * sauvegarde », and sent back with each save so that the server can tell if another device wrote since.
 */
export function lastSavedAt(): number | null {
  const v = Number(storage()?.getItem(SAVED_AT_KEY));
  return Number.isFinite(v) && v > 0 ? v : null;
}

function setItem(key: string, value: string | null): void {
  try {
    const s = storage();
    if (value === null) s?.removeItem(key);
    else s?.setItem(key, value);
  } catch {
    // storage unavailable: nothing to remember
  }
}

/**
 * The last online save known for the code of this device (read at start, or written since). What is sent
 * is always this device's progress merged with it, so that a page that keeps an older progress in memory
 * can never take back what another device brought.
 */
let known: { code: string; data: SaveData } | null = null;

/** Notes the online save of `code`, unless the pilot forgot or changed code meanwhile. */
function noteRemote(code: string, savedAt: number | null, data: SaveData | null): void {
  if (savedCode() !== code) return;
  if (savedAt) setItem(SAVED_AT_KEY, String(savedAt));
  if (data) known = { code, data };
}

type Answer = { status: number; body: Record<string, unknown> | null } | null;

async function post(path: string, body: unknown, timeoutMs = 8000): Promise<Answer> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(API + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    return { status: res.status, body: data && typeof data === 'object' ? data : null };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

const CLOUD_ERRORS: readonly CloudError[] = ['indisponible', 'code', 'introuvable', 'trop', 'trop-gros', 'format', 'conflit'];
function errorOf(answer: Answer): CloudError {
  if (!answer) return 'reseau';
  const e = answer.body?.error;
  return CLOUD_ERRORS.includes(e as CloudError) ? (e as CloudError) : 'indisponible';
}
const savedAtOf = (answer: Answer): number | null => {
  const v = answer?.body?.savedAt;
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
};

/** Is the online save switched on for this server? (false when Upstash is not configured) */
export async function cloudSaveEnabled(): Promise<boolean> {
  try {
    const res = await fetch(API + '/etat', { cache: 'no-store' });
    const data = (await res.json()) as { enabled?: boolean };
    return res.ok && data.enabled === true;
  } catch {
    return false;
  }
}

async function readRemote(code: string, timeoutMs?: number): Promise<CloudResult<{ data: SaveData; savedAt: number | null }>> {
  const r = await post('/lire', { code }, timeoutMs);
  if (r?.status !== 200 || r.body?.ok !== true) return { ok: false, error: errorOf(r) };
  const data = parseSaveData(r.body.data, today());
  return data ? { ok: true, data, savedAt: savedAtOf(r) } : { ok: false, error: 'format' };
}

/**
 * Sends `local` (already merged with the last known online save) under `code`. When another device wrote
 * in between, its save comes back: merged in (and into this device), then sent again.
 */
async function writeMerged(
  code: string,
  local: SaveData,
  base: number | null,
  s: Storage
): Promise<CloudResult<{ savedAt: number }>> {
  let data = local;
  for (let attempt = 0; attempt < 3; attempt++) {
    const r = await post('/ecrire', { code, data, base });
    const savedAt = savedAtOf(r);
    if (r?.status === 200 && r.body?.ok === true && savedAt) {
      noteRemote(code, savedAt, data);
      return { ok: true, savedAt };
    }
    if (errorOf(r) !== 'conflit') return { ok: false, error: errorOf(r) };
    const remote = parseSaveData(r?.body?.data, today());
    if (!remote || !savedAt) return { ok: false, error: 'format' };
    data = mergeSaves(data, remote, false);
    base = savedAt;
    // This device gets what the other one brought (unless the pilot left this code meanwhile)
    const here = collectSave(s, today());
    const next = mergeSaves(here, data, false);
    if (savedCode() === code && !sameSave(next, here)) applySave(s, next);
  }
  return { ok: false, error: 'conflit' };
}

/** One exchange with the server at a time (a save waiting while another one is on its way, a click…) */
let queue: Promise<unknown> = Promise.resolve();
function oneAtATime<T>(job: () => Promise<T>): Promise<T> {
  const run = queue.then(job, job);
  queue = run.catch(() => {});
  return run;
}

let pushTimer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();

/** The panel of the settings follows the state (code, last save). */
export function subscribeCloudSave(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
const changed = () => listeners.forEach((fn) => fn());

/** What this device would send: its progress, merged with the last known online save. */
function toSend(code: string, s: Storage): SaveData {
  const local = collectSave(s, today());
  return known?.code === code ? mergeSaves(local, known.data, false) : local;
}

/** Sends this device's progress now (when there is a code and something new to send). */
export function pushNow(): Promise<CloudResult<{ savedAt: number }>> {
  if (pushTimer) {
    clearTimeout(pushTimer);
    pushTimer = null;
  }
  return oneAtATime(async () => {
    const code = savedCode();
    const s = storage();
    if (!code || !s) return { ok: false, error: 'code' } as const;
    const data = toSend(code, s);
    const base = lastSavedAt();
    let r: CloudResult<{ savedAt: number }>;
    if (base && known?.code === code && sameSave(data, known.data)) r = { ok: true, savedAt: base };
    else r = await writeMerged(code, data, base, s);
    changed();
    return r;
  });
}

/** Sends the progress a few seconds from now (several changes in a row: once). */
export function scheduleCloudSave(): void {
  if (!savedCode()) return;
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = setTimeout(() => {
    pushTimer = null;
    void pushNow();
  }, PUSH_DELAY_MS);
}

/**
 * Page closing with a save still waiting: sent right away (the browser finishes it on its own). If
 * another device wrote meanwhile, the server refuses it and the next visit merges and sends again.
 */
function flushOnLeave(): void {
  if (!pushTimer) return;
  clearTimeout(pushTimer);
  pushTimer = null;
  const code = savedCode();
  const s = storage();
  if (!code || !s || typeof navigator.sendBeacon !== 'function') return;
  const body = JSON.stringify({ code, data: toSend(code, s), base: lastSavedAt() });
  navigator.sendBeacon(API + '/ecrire', new Blob([body], { type: 'application/json' }));
}

/**
 * When the page opens, before the game reads its storage: the online save is merged into this device
 * (another device may have played since), and the merge is sent back if this device had more. Never
 * waits more than `timeoutMs`: the game starts anyway (and the next save merges before writing).
 */
export function syncAtStart(timeoutMs = 2500): Promise<void> {
  return oneAtATime(async () => {
    const code = savedCode();
    const s = storage();
    if (!code || !s) return;
    const r = await readRemote(code, timeoutMs);
    if (!r.ok) return;
    noteRemote(code, r.savedAt, r.data);
    const local = collectSave(s, today());
    const merged = mergeSaves(local, r.data, false);
    if (!sameSave(merged, local)) applySave(s, merged);
    if (!sameSave(merged, r.data)) scheduleCloudSave();
  });
}

/** A new code for this pilot: kept only once the first save reached the server. */
export function createCode(): Promise<CloudResult<{ code: string }>> {
  return oneAtATime(async () => {
    const s = storage();
    if (!s) return { ok: false, error: 'indisponible' } as const;
    const code = newSaveCode((n) => crypto.getRandomValues(new Uint8Array(n)));
    const data = collectSave(s, today());
    const r = await post('/ecrire', { code, data, base: null });
    const savedAt = savedAtOf(r);
    if (r?.status !== 200 || r.body?.ok !== true || !savedAt) return { ok: false, error: errorOf(r) } as const;
    setItem(CODE_KEY, code);
    noteRemote(code, savedAt, data);
    changed();
    return { ok: true, code } as const;
  });
}

/**
 * « J'ai déjà un code »: the save of that code joins this device's progress (its plane and nickname
 * come back too), and this device now saves under that code. The page reloads afterwards.
 */
export function restoreWithCode(input: string): Promise<CloudResult> {
  const code = normalizeSaveCode(input);
  if (!code) return Promise.resolve({ ok: false, error: 'code' });
  return oneAtATime(async () => {
    const s = storage();
    if (!s) return { ok: false, error: 'indisponible' } as const;
    const r = await readRemote(code);
    if (!r.ok) return r;
    const merged = mergeSaves(collectSave(s, today()), r.data, true);
    applySave(s, merged);
    setItem(CODE_KEY, code);
    setItem(SAVED_AT_KEY, null);
    noteRemote(code, r.savedAt, r.data);
    // The merge goes back up (this device may have brought progress of its own)
    if (!sameSave(merged, r.data)) await writeMerged(code, merged, r.savedAt, s);
    changed();
    return { ok: true } as const;
  });
}

/** This device stops saving online (the save stays on the server for whoever has the code). */
export function forgetCode(): void {
  if (pushTimer) {
    clearTimeout(pushTimer);
    pushTimer = null;
  }
  setItem(CODE_KEY, null);
  setItem(SAVED_AT_KEY, null);
  known = null;
  changed();
}

// Every progress saved on this device is sent a moment later
onLocalSaveChanged(scheduleCloudSave);
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', flushOnLeave);
}
