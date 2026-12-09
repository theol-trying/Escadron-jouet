import type { GameMasterAction, GameMasterResult } from '../../shared/types';
import { getSocket } from './socketClient';

/**
 * « Maître du jeu » on this page: signed in or not (the token is checked by the server, which
 * forgets it at each new connection, so it is sent again on reconnect), and the last message of
 * the Maître du jeu shown to every pilot.
 */

export interface GameMasterState {
  signedIn: boolean;
  busy: boolean;
  error: string | null;
  /** Message of the Maître du jeu shown to everyone, for a few seconds */
  announcement: string | null;
}

/** Saved on this device only when « se souvenir » is ticked (otherwise for the tab) */
const KEY = 'ej_mj_token';

let state: GameMasterState = { signedIn: false, busy: false, error: null, announcement: null };
const listeners = new Set<() => void>();
let announceTimer = 0;

function set(partial: Partial<GameMasterState>): void {
  state = { ...state, ...partial };
  for (const l of listeners) l();
}

export const gameMasterStore = {
  subscribe(l: () => void): () => void {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  getState(): GameMasterState {
    return state;
  },
};

function savedToken(): string | null {
  try {
    return localStorage.getItem(KEY) ?? sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
}

function saveToken(token: string | null, remember: boolean): void {
  try {
    localStorage.removeItem(KEY);
    sessionStorage.removeItem(KEY);
    if (token) (remember ? localStorage : sessionStorage).setItem(KEY, token);
  } catch {
    // storage unavailable: signed in until the next reload only
  }
}

function sendToken(token: string): Promise<{ ok: boolean; error?: string }> {
  return new Promise((resolve) => {
    getSocket()
      .timeout(6000)
      .emit('mj:auth', token, (err, res) => resolve(err ? { ok: false, error: 'Le serveur ne répond pas.' } : res));
  });
}

/** Sign in with the token given by the player. */
export async function signInGameMaster(token: string, remember: boolean): Promise<boolean> {
  const t = token.trim();
  if (!t) return false;
  set({ busy: true, error: null });
  const res = await sendToken(t);
  if (res.ok) saveToken(t, remember);
  set({ busy: false, signedIn: res.ok, error: res.ok ? null : res.error ?? 'Refusé.' });
  return res.ok;
}

/** New connection to the server: sign in again with the saved token (silently). */
export async function resumeGameMaster(): Promise<void> {
  const t = savedToken();
  if (!t) {
    if (state.signedIn) set({ signedIn: false });
    return;
  }
  const res = await sendToken(t);
  set({ signedIn: res.ok });
}

/** Forget the token on this device. */
export function signOutGameMaster(): void {
  saveToken(null, false);
  set({ signedIn: false, error: null });
  // (the server forgets this connection's rights at the next reconnect; reconnect now)
  const socket = getSocket();
  if (socket.connected) {
    socket.disconnect();
    socket.connect();
  }
}

export function gameMasterAction(action: GameMasterAction): Promise<GameMasterResult> {
  return new Promise((resolve) => {
    getSocket()
      .timeout(6000)
      .emit('mj:action', action, (err, res) => resolve(err ? { ok: false, error: 'Le serveur ne répond pas.' } : res));
  });
}

export function showAnnouncement(text: string): void {
  window.clearTimeout(announceTimer);
  set({ announcement: text });
  announceTimer = window.setTimeout(() => set({ announcement: null }), 9000);
}
