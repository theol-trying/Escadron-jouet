import { useEffect, useState } from 'react';
import { MAPS } from '../../../shared/maps/index';
import type { MapId, MapVoteState } from '../../../shared/types';
import { FR } from '../../i18n/fr';

/**
 * Seconds left of a countdown sent by the server (`seconds` at the time the room state arrived),
 * ticking locally; null when there is none.
 */
export function useSecondsLeft(seconds: number | null | undefined): number | null {
  const [deadline, setDeadline] = useState<number | null>(null);
  const [, setTick] = useState(0);
  useEffect(() => {
    setDeadline(seconds == null ? null : performance.now() + seconds * 1000);
  }, [seconds]);
  useEffect(() => {
    if (deadline === null) return;
    const id = window.setInterval(() => setTick((t) => t + 1), 250);
    return () => window.clearInterval(id);
  }, [deadline]);
  if (deadline === null) return null;
  return Math.max(0, Math.ceil((deadline - performance.now()) / 1000));
}

/** Public room: the vote for the next room (three rooms, a click each, counts live). */
export function MapVotePanel({
  vote,
  localPlayerId,
  onVote,
  compact = false,
}: {
  vote: MapVoteState;
  localPlayerId: string;
  onVote: (mapId: MapId) => void;
  compact?: boolean;
}) {
  const left = useSecondsLeft(vote.endsIn);
  const mine = vote.votes.find((v) => v.playerId === localPlayerId)?.mapId ?? null;
  return (
    <div className="rounded-2xl border-2 border-slate-900 bg-sky-100/90 p-3" data-testid="map-vote">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <span className="font-display text-sm font-extrabold text-slate-900">🗳️ {FR.lobby.voteTitle}</span>
        {left !== null && <span className="font-mono-num text-xs font-bold text-slate-600">{FR.lobby.voteEndsIn(left)}</span>}
      </div>
      <div className={`grid gap-2 ${compact ? 'grid-cols-3' : 'grid-cols-1 sm:grid-cols-3'}`}>
        {vote.options.map((id) => {
          const count = vote.votes.filter((v) => v.mapId === id).length;
          const chosen = mine === id;
          return (
            <button
              key={id}
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                onVote(id);
              }}
              className={`toy-btn flex flex-col items-center gap-0.5 rounded-xl px-2 py-2 text-xs font-extrabold ${
                chosen ? 'bg-sky-400 text-slate-950 ring-2 ring-sky-800' : 'bg-white text-slate-800'
              }`}
            >
              <span>{MAPS[id]?.nameFr ?? id}</span>
              <span className="font-mono-num text-[0.6875rem] text-slate-600">
                {'●'.repeat(Math.min(count, 8))}
                {count === 0 ? FR.lobby.voteNone : ` ${count}`}
              </span>
            </button>
          );
        })}
      </div>
      {!mine && <p className="mt-1.5 text-[0.6875rem] font-semibold text-slate-600">{FR.lobby.voteHint}</p>}
    </div>
  );
}

/** Public room: « La partie démarre toute seule dans 12 s ». */
export function AutoStartBanner({ seconds }: { seconds: number | null | undefined }) {
  const left = useSecondsLeft(seconds);
  if (left === null) return null;
  return (
    <div className="flex items-center gap-2 rounded-xl border-2 border-slate-900 bg-emerald-200 px-3 py-2 text-sm font-extrabold text-emerald-950" data-testid="auto-start">
      <span aria-hidden>⏱️</span>
      <span>{FR.lobby.autoStartIn(left)}</span>
    </div>
  );
}
