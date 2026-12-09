import { useMemo } from 'react';
import { BookOpen, Check, X } from 'lucide-react';
import { FR } from '../i18n/fr';
import { MAPS } from '../../shared/maps';
import { dailyChallenges, loadFlightLog, type FlightLog } from '../flightLog';
import { STICKER_UNLOCKS, type PlayerProgress } from '../progression';

interface FlightLogModalProps {
  progress: PlayerProgress;
  onClose: () => void;
}

const TOTAL_KEYS: Array<keyof FlightLog['totals']> = ['matches', 'wins', 'kills', 'challenges', 'pickups', 'props', 'bestScore'];

const when = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** « Carnet de vol »: today's challenges, the series of days, totals and the last matches (this device). */
export function FlightLogModal({ progress, onClose }: FlightLogModalProps) {
  const log = useMemo(() => loadFlightLog(new Date()), []);
  const challenges = useMemo(() => dailyChallenges(log.day), [log.day]);
  const need = STICKER_UNLOCKS.compass?.count ?? 6;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="flight-log-title"
      data-testid="flight-log"
    >
      <div className="toy-panel max-h-full w-full max-w-2xl overflow-y-auto rounded-2xl p-6 text-slate-900">
        <div className="flex items-start justify-between gap-4 border-b-2 border-slate-200 pb-4">
          <div>
            <h2 id="flight-log-title" className="font-display flex items-center gap-2 text-2xl font-extrabold">
              <BookOpen className="h-6 w-6 text-rose-600" />
              {FR.flightLog.title}
            </h2>
            <p className="mt-1 text-sm text-slate-600">{FR.flightLog.subtitle}</p>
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

        {/* Today's challenges */}
        <section className="mt-4">
          <div className="flex items-baseline justify-between gap-3">
            <h3 className="text-sm font-extrabold uppercase tracking-wider text-slate-500">{FR.flightLog.todayTitle}</h3>
            <span className="text-xs font-semibold text-slate-500">{FR.flightLog.todayHint}</span>
          </div>
          <ul className="mt-2 space-y-2">
            {challenges.map((c) => {
              const done = log.done.includes(c.id);
              const value = Math.min(c.target, log.progress[c.id] ?? 0);
              return (
                <li
                  key={c.id}
                  className={`flex items-center gap-3 rounded-xl border-2 px-3 py-2 ${
                    done ? 'border-emerald-700 bg-emerald-100' : 'border-slate-300 bg-white'
                  }`}
                >
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 ${
                      done ? 'border-emerald-800 bg-emerald-500 text-white' : 'border-slate-400 bg-slate-100'
                    }`}
                  >
                    {done && <Check className="h-4 w-4" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-bold">{FR.flightLog.challenge(c)}</div>
                    <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-200">
                      <div
                        className={`h-full rounded-full ${done ? 'bg-emerald-500' : 'bg-sky-500'}`}
                        style={{ width: `${(value / c.target) * 100}%` }}
                      />
                    </div>
                  </div>
                  <span className="font-mono-num shrink-0 text-xs font-bold text-slate-600">
                    {done ? FR.flightLog.done : `${value} / ${c.target}`}
                  </span>
                </li>
              );
            })}
          </ul>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-slate-600">
            <span>{FR.flightLog.streak(log.streak)}</span>
            <span>{FR.flightLog.reward(Math.min(need, progress.challenges), need)}</span>
          </div>
        </section>

        {/* Totals */}
        <section className="mt-5">
          <h3 className="text-sm font-extrabold uppercase tracking-wider text-slate-500">{FR.flightLog.totalsTitle}</h3>
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {TOTAL_KEYS.map((k) => (
              <div key={k} className="rounded-xl border-2 border-slate-200 bg-white px-3 py-2">
                <div className="font-mono-num text-lg font-extrabold">{log.totals[k]}</div>
                <div className="text-[0.6875rem] font-semibold text-slate-500">{FR.flightLog.totals[k]}</div>
              </div>
            ))}
          </div>
        </section>

        {/* Last matches */}
        <section className="mt-5">
          <h3 className="text-sm font-extrabold uppercase tracking-wider text-slate-500">{FR.flightLog.historyTitle}</h3>
          {log.history.length === 0 ? (
            <p className="mt-2 text-sm text-slate-600">{FR.flightLog.empty}</p>
          ) : (
            <ul className="mt-2 divide-y-2 divide-slate-100 rounded-xl border-2 border-slate-200 bg-white">
              {log.history.map((h) => (
                <li key={h.at} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 px-3 py-2 text-xs">
                  <span className="w-32 shrink-0 font-semibold text-slate-500">{when.format(new Date(h.at))}</span>
                  <span className="min-w-0 flex-1 font-bold">
                    {FR.flightLog.mode(h.mode)} · {Object.hasOwn(MAPS, h.mapId) ? MAPS[h.mapId].nameFr : h.mapId}
                  </span>
                  <span className="font-mono-num text-slate-600">{FR.flightLog.kills(h.kills)}</span>
                  <span className="font-mono-num text-slate-600">{FR.flightLog.points(h.score)}</span>
                  <span className="font-mono-num w-14 text-right font-bold">{FR.flightLog.rank(h.rank, h.pilots)}</span>
                  {h.won && (
                    <span className="rounded-md bg-amber-300 px-1.5 py-0.5 text-[0.625rem] font-extrabold uppercase">
                      {FR.flightLog.won}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
