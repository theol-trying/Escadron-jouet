import { Trophy } from 'lucide-react';
import type { EveningEntry } from '../../../shared/types';
import { FR } from '../../i18n/fr';

const MEDALS = ['🥇', '🥈', '🥉'];

/** « Victoires de la soirée » in the lobby: matches won since the room opened, best pilots first. */
export function EveningBoard({ entries, localPlayerId }: { entries: EveningEntry[]; localPlayerId: string }) {
  return (
    <div className="mt-4 rounded-2xl border-2 border-slate-900 bg-amber-100/80 p-3" data-testid="evening-board">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h3 className="font-display flex items-center gap-2 text-base font-extrabold text-slate-900">
          <Trophy className="h-4 w-4 text-amber-600" />
          {FR.lobby.eveningTitle}
        </h3>
        <span className="text-[0.625rem] font-bold uppercase tracking-wide text-slate-500">{FR.lobby.eveningHint}</span>
      </div>
      <ol className="flex flex-col gap-1">
        {entries.map((e, i) => {
          const me = e.playerId !== null && e.playerId === localPlayerId;
          return (
            <li
              key={`${e.isBot ? 'b' : 'h'}-${e.name}-${i}`}
              className={`flex items-center gap-2 rounded-lg px-2 py-1 text-sm ${
                me ? 'bg-sky-200/80 ring-2 ring-sky-600' : i === 0 && e.wins > 0 ? 'bg-amber-200/90' : 'bg-white/70'
              }`}
            >
              <span className="w-6 text-center font-extrabold">{e.wins > 0 && i < 3 ? MEDALS[i] : i + 1}</span>
              <span className={`min-w-0 flex-1 truncate font-extrabold ${e.playerId ? 'text-slate-900' : 'text-slate-500'}`}>
                {e.name}
                {me && <span className="ml-1 text-[0.625rem] font-bold uppercase text-sky-700">({FR.lobby.eveningYou})</span>}
                {e.isBot && <span className="ml-1 text-[0.625rem] font-bold uppercase text-slate-500">{FR.lobby.botBadge}</span>}
                {!e.playerId && <span className="ml-1 text-[0.625rem] font-bold text-slate-400">· {FR.lobby.eveningGone}</span>}
              </span>
              <span className="font-mono-num shrink-0 text-xs font-extrabold text-amber-800">🏆 {FR.lobby.eveningWins(e.wins)}</span>
              <span className="font-mono-num w-16 shrink-0 text-right text-[0.6875rem] text-slate-500">
                {FR.lobby.eveningMatches(e.matches)}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
