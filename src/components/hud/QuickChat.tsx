import { useState } from 'react';
import { TEAM_MESSAGE_FIRST, type TeamId } from '../../../shared/types';
import type { QuickChatLine } from '../../hooks/useGameSocket';
import { FR } from '../../i18n/fr';

const teamText = (team: TeamId) => (team === 'red' ? 'text-red-300' : team === 'blue' ? 'text-sky-300' : 'text-amber-300');

/** The quick messages of the pilots (and the enemies they signalled), newest at the bottom. */
export function QuickChatList({ lines }: { lines: QuickChatLine[] }) {
  if (lines.length === 0) return null;
  return (
    <div className="flex flex-col items-start gap-1" aria-live="polite">
      {lines.map((m) => (
        <div
          key={m.id}
          className={`rounded-lg border border-black px-2.5 py-1 text-xs font-bold text-white shadow-[0_2px_0_#09090b] ${
            m.signalTarget ? 'bg-amber-950/90' : m.teamOnly ? 'bg-emerald-950/90' : 'bg-slate-900/90'
          }`}
        >
          <span className={teamText(m.team)}>{m.nickname}</span>
          {m.teamOnly && <span className="ml-1 text-[0.625rem] text-emerald-300">{FR.chat.teamTag}</span>} :{' '}
          {m.signalTarget ? (
            <span className="text-amber-300">⚠ {FR.chat.signal(m.signalTarget)}</span>
          ) : (
            (FR.quickMessages[m.index] ?? '')
          )}
        </div>
      ))}
    </div>
  );
}

/**
 * Lobby and podium: the quick messages, with buttons (the keys 1 to 8 work too). Team messages only
 * when the pilot has a team. Folded by default on a narrow window, so it never hides the lobby.
 */
export function QuickChatDock({
  lines,
  hasTeam,
  onSend,
}: {
  lines: QuickChatLine[];
  hasTeam: boolean;
  onSend: (index: number) => void;
}) {
  const [open, setOpen] = useState(() => typeof window === 'undefined' || window.innerWidth >= 1280);
  const row = (from: number, label: string, tone: string) => (
    <div className="flex flex-wrap items-center gap-1">
      <span className="w-12 text-[0.625rem] font-extrabold uppercase tracking-wide text-slate-300">{label}</span>
      {FR.quickMessages.slice(from, from + TEAM_MESSAGE_FIRST).map((text, i) => (
        <button
          key={text}
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            onSend(from + i);
          }}
          className={`rounded-lg border-2 border-slate-950 px-1.5 py-0.5 text-[0.6875rem] font-bold text-slate-900 shadow-[0_2px_0_#09090b] transition-transform hover:-translate-y-0.5 ${tone}`}
        >
          <span className="font-mono-num mr-1 text-slate-500">{from + i + 1}</span>
          {text}
        </button>
      ))}
    </div>
  );
  return (
    <div className="pointer-events-none fixed bottom-3 left-3 z-50 flex max-w-[min(560px,calc(100vw-1.5rem))] flex-col items-start gap-2">
      <QuickChatList lines={lines} />
      <div className="toy-panel-dark pointer-events-auto flex flex-col gap-1 rounded-xl px-2 py-1.5 text-white">
        <button
          type="button"
          aria-expanded={open}
          onClick={(e) => {
            e.currentTarget.blur();
            setOpen((v) => !v);
          }}
          className="text-left text-[0.625rem] font-extrabold uppercase tracking-wider text-amber-300 hover:text-amber-200"
        >
          💬 {FR.chat.title} {open ? '▾' : '▸'}
        </button>
        {open && row(0, FR.chat.everyone, 'bg-amber-50')}
        {open && hasTeam && row(TEAM_MESSAGE_FIRST, FR.chat.team, 'bg-emerald-100')}
      </div>
    </div>
  );
}
