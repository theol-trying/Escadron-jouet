import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { Crown, LogOut, Megaphone, Play, RefreshCw, Undo2, UserX, X, XCircle } from 'lucide-react';
import { FR } from '../i18n/fr';
import { MAPS } from '../../shared/maps';
import type { GameMasterBanInfo, GameMasterRoomInfo } from '../../shared/types';
import {
  gameMasterAction,
  gameMasterStore,
  signInGameMaster,
  signOutGameMaster,
} from '../net/gameMaster';

interface GameMasterModalProps {
  /** Code of the room this page is in (to take the host role there) */
  currentRoomCode: string | null;
  onClose: () => void;
}

const BAN_CHOICES = [30, 24 * 60] as const;

/**
 * « Maître du jeu »: sign in with the token set on Render, then every room of the server with its
 * pilots: remove, ban, start, back to the lobby, close; take the host role in one's own room;
 * message to everyone; bans in progress.
 */
export function GameMasterModal({ currentRoomCode, onClose }: GameMasterModalProps) {
  const mj = useSyncExternalStore(gameMasterStore.subscribe, gameMasterStore.getState);
  const [token, setToken] = useState('');
  const [remember, setRemember] = useState(true);
  const [rooms, setRooms] = useState<GameMasterRoomInfo[]>([]);
  const [bans, setBans] = useState<GameMasterBanInfo[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [announce, setAnnounce] = useState('');

  const run = useCallback(async (action: Parameters<typeof gameMasterAction>[0], done?: string) => {
    const res = await gameMasterAction(action);
    if (res.rooms) setRooms(res.rooms);
    if (res.bans) setBans(res.bans);
    // (the automatic refresh keeps the last message)
    if (!res.ok) setMessage(res.error ?? FR.gameMaster.failed);
    else if (action.type !== 'overview') setMessage(done ?? null);
    return res.ok;
  }, []);

  // Signed in: the list refreshes by itself while the window is open
  useEffect(() => {
    if (!mj.signedIn) return;
    void run({ type: 'overview' });
    const t = window.setInterval(() => void run({ type: 'overview' }), 4000);
    return () => window.clearInterval(t);
  }, [mj.signedIn, run]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="mj-title"
      data-testid="game-master"
    >
      <div className="toy-panel max-h-full w-full max-w-3xl overflow-y-auto rounded-2xl p-6 text-slate-900">
        <div className="flex items-start justify-between gap-4 border-b-2 border-slate-200 pb-4">
          <div>
            <h2 id="mj-title" className="font-display text-2xl font-extrabold">
              🎩 {FR.gameMaster.title}
            </h2>
            <p className="mt-1 text-sm text-slate-600">{mj.signedIn ? FR.gameMaster.subtitleOn : FR.gameMaster.subtitleOff}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={FR.menu.close}
            className="toy-btn flex h-10 w-10 items-center justify-center rounded-xl bg-amber-300 text-slate-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {!mj.signedIn ? (
          <form
            className="mt-4 space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              void signInGameMaster(token, remember).then((ok) => ok && setToken(''));
            }}
          >
            <label className="block text-sm font-semibold" htmlFor="mj-token">
              {FR.gameMaster.tokenLabel}
            </label>
            <input
              id="mj-token"
              type="password"
              autoComplete="off"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              className="w-full rounded-xl border-2 border-slate-900 bg-white px-3 py-2 font-mono text-sm"
              placeholder="••••••••••••••••"
            />
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
              {FR.gameMaster.remember}
            </label>
            {mj.error && <p className="text-sm font-bold text-red-700">{mj.error}</p>}
            <button
              type="submit"
              disabled={mj.busy || token.trim().length === 0}
              className="toy-btn rounded-xl bg-emerald-400 px-4 py-2 text-sm font-extrabold text-slate-950 disabled:opacity-50"
            >
              {FR.gameMaster.signIn}
            </button>
            <p className="text-xs text-slate-500">{FR.gameMaster.hostHint}</p>
          </form>
        ) : (
          <div className="mt-4 space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              {currentRoomCode && (
                <button
                  type="button"
                  onClick={() => void run({ type: 'takeHost' }, FR.gameMaster.tookHost)}
                  className="toy-btn flex items-center gap-1.5 rounded-xl bg-amber-300 px-3 py-1.5 text-xs font-extrabold"
                >
                  <Crown className="h-4 w-4" /> {FR.gameMaster.takeHost(currentRoomCode)}
                </button>
              )}
              <button
                type="button"
                onClick={() => void run({ type: 'overview' })}
                className="toy-btn flex items-center gap-1.5 rounded-xl bg-white px-3 py-1.5 text-xs font-extrabold"
              >
                <RefreshCw className="h-4 w-4" /> {FR.gameMaster.refresh}
              </button>
              <button
                type="button"
                onClick={signOutGameMaster}
                className="toy-btn ml-auto flex items-center gap-1.5 rounded-xl bg-white px-3 py-1.5 text-xs font-extrabold"
              >
                <LogOut className="h-4 w-4" /> {FR.gameMaster.signOut}
              </button>
            </div>
            {message && <p className="text-sm font-bold text-slate-700">{message}</p>}

            {/* Message to every pilot */}
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void run({ type: 'announce', text: announce }, FR.gameMaster.announced).then((ok) => ok && setAnnounce(''));
              }}
            >
              <input
                type="text"
                maxLength={140}
                value={announce}
                onChange={(e) => setAnnounce(e.target.value)}
                placeholder={FR.gameMaster.announcePlaceholder}
                className="min-w-0 flex-1 rounded-xl border-2 border-slate-900 bg-white px-3 py-1.5 text-sm"
              />
              <button
                type="submit"
                disabled={announce.trim().length === 0}
                className="toy-btn flex items-center gap-1.5 rounded-xl bg-sky-300 px-3 py-1.5 text-xs font-extrabold disabled:opacity-50"
              >
                <Megaphone className="h-4 w-4" /> {FR.gameMaster.announce}
              </button>
            </form>

            {/* Rooms */}
            <section>
              <h3 className="text-sm font-extrabold uppercase tracking-wider text-slate-500">{FR.gameMaster.roomsTitle(rooms.length)}</h3>
              {rooms.length === 0 && <p className="mt-2 text-sm text-slate-600">{FR.gameMaster.noRoom}</p>}
              <div className="mt-2 space-y-3">
                {rooms.map((r) => (
                  <div key={r.code} className="rounded-xl border-2 border-slate-300 bg-white p-3" data-testid={`mj-room-${r.code}`}>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono-num text-sm font-extrabold">{r.code}</span>
                      <span className="text-xs font-semibold text-slate-600">
                        {r.isPrivate ? FR.gameMaster.private : FR.gameMaster.public} · {FR.gameMaster.phase[r.phase]} ·{' '}
                        {FR.flightLog.mode(r.mode)} · {Object.hasOwn(MAPS, r.mapId) ? MAPS[r.mapId].nameFr : r.mapId}
                        {r.code === currentRoomCode ? ` · ${FR.gameMaster.here}` : ''}
                      </span>
                      <div className="ml-auto flex gap-1.5">
                        {r.phase === 'lobby' ? (
                          <button
                            type="button"
                            title={FR.gameMaster.start}
                            onClick={() => void run({ type: 'start', roomCode: r.code }, FR.gameMaster.started)}
                            className="toy-btn flex items-center gap-1 rounded-lg bg-emerald-300 px-2 py-1 text-[0.6875rem] font-extrabold"
                          >
                            <Play className="h-3.5 w-3.5" /> {FR.gameMaster.start}
                          </button>
                        ) : (
                          <button
                            type="button"
                            title={FR.gameMaster.lobby}
                            onClick={() => void run({ type: 'lobby', roomCode: r.code }, FR.gameMaster.backToLobby)}
                            className="toy-btn flex items-center gap-1 rounded-lg bg-sky-200 px-2 py-1 text-[0.6875rem] font-extrabold"
                          >
                            <Undo2 className="h-3.5 w-3.5" /> {FR.gameMaster.lobby}
                          </button>
                        )}
                        <button
                          type="button"
                          title={FR.gameMaster.close}
                          onClick={() => {
                            if (window.confirm(FR.gameMaster.closeConfirm(r.code))) void run({ type: 'close', roomCode: r.code }, FR.gameMaster.closed);
                          }}
                          className="toy-btn flex items-center gap-1 rounded-lg bg-rose-300 px-2 py-1 text-[0.6875rem] font-extrabold"
                        >
                          <XCircle className="h-3.5 w-3.5" /> {FR.gameMaster.close}
                        </button>
                      </div>
                    </div>
                    <ul className="mt-2 flex flex-wrap gap-1.5">
                      {r.players.map((p) => (
                        <li
                          key={p.id}
                          className={`flex items-center gap-1 rounded-lg border px-2 py-1 text-xs ${
                            p.isBot ? 'border-slate-200 bg-slate-50 text-slate-500' : 'border-slate-400 bg-white font-bold'
                          }`}
                        >
                          {p.isHost && <Crown className="h-3 w-3 text-amber-600" />}
                          <span className={p.connected ? '' : 'opacity-60'}>{p.nickname}</span>
                          {!p.isBot && (
                            <>
                              <button
                                type="button"
                                title={FR.gameMaster.kick}
                                aria-label={`${FR.gameMaster.kick} ${p.nickname}`}
                                onClick={() => void run({ type: 'kick', roomCode: r.code, playerId: p.id }, FR.gameMaster.kicked(p.nickname))}
                                className="rounded p-0.5 hover:bg-rose-100"
                              >
                                <UserX className="h-3.5 w-3.5 text-rose-700" />
                              </button>
                              {BAN_CHOICES.map((m) => (
                                <button
                                  key={m}
                                  type="button"
                                  title={FR.gameMaster.ban(m)}
                                  onClick={() => {
                                    if (window.confirm(FR.gameMaster.banConfirm(p.nickname, m)))
                                      void run({ type: 'ban', roomCode: r.code, playerId: p.id, minutes: m }, FR.gameMaster.banned(p.nickname));
                                  }}
                                  className="rounded bg-rose-600 px-1 text-[0.625rem] font-extrabold text-white hover:bg-rose-700"
                                >
                                  ⛔ {FR.gameMaster.banShort(m)}
                                </button>
                              ))}
                            </>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </section>

            {/* Bans */}
            <section>
              <h3 className="text-sm font-extrabold uppercase tracking-wider text-slate-500">{FR.gameMaster.bansTitle}</h3>
              {bans.length === 0 ? (
                <p className="mt-2 text-sm text-slate-600">{FR.gameMaster.noBan}</p>
              ) : (
                <ul className="mt-2 space-y-1.5">
                  {bans.map((b) => (
                    <li key={b.id} className="flex items-center gap-2 rounded-lg border-2 border-slate-200 bg-white px-3 py-1.5 text-sm">
                      <span className="font-bold">{b.nickname}</span>
                      <span className="text-xs text-slate-500">{FR.gameMaster.minutesLeft(b.minutesLeft)}</span>
                      <button
                        type="button"
                        onClick={() => void run({ type: 'unban', banId: b.id }, FR.gameMaster.unbanned(b.nickname))}
                        className="toy-btn ml-auto rounded-lg bg-white px-2 py-0.5 text-xs font-extrabold"
                      >
                        {FR.gameMaster.unban}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-2 text-xs text-slate-500">{FR.gameMaster.bansNote}</p>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
