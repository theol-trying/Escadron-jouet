import { POWERUPS } from '../../../shared/powerups';
import type { KillFeedEntry } from '../../../shared/types';
import { FR } from '../../i18n/fr';

/** « Vole la chaussette »: a sock taken, dropped, sent home or brought back. */
function SockLine({ kf }: { kf: KillFeedEntry }) {
  const color = FR.objectives.sockColor[kf.sockTeam ?? 'red'];
  const sockClass = kf.sockTeam === 'blue' ? 'text-sky-300' : 'text-rose-300';
  const who = kf.killerTeam === 'blue' ? 'text-sky-300' : kf.killerTeam === 'red' ? 'text-rose-300' : 'text-amber-300';
  if (kf.sockEvent === 'return' && !kf.killerName) return <span className={sockClass}>{FR.hud.sockHome(color)}</span>;
  const text =
    kf.sockEvent === 'take'
      ? FR.hud.sockTake(color)
      : kf.sockEvent === 'drop'
        ? FR.hud.sockDrop(color)
        : kf.sockEvent === 'return'
          ? FR.hud.sockReturn(color)
          : FR.hud.sockCapture(color);
  return (
    <>
      <span className={who}>{kf.killerName}</span>{' '}
      <span className={kf.sockEvent === 'capture' ? 'text-amber-300' : 'text-slate-300'}>{text}</span>
    </>
  );
}

/** Last eliminations, newest first (who, how, whom). */
export function KillFeedList({ entries }: { entries: KillFeedEntry[] }) {
  return (
    <div className="flex flex-col items-end gap-1">
      {entries.slice(0, 4).map((kf) => (
        <div
          key={kf.id}
          className="rounded-lg border border-black bg-slate-900/90 px-2 py-0.5 text-[0.625rem] font-bold text-white sm:px-2.5 sm:py-1 sm:text-xs"
        >
          {kf.reason === 'sock' ? (
            <SockLine kf={kf} />
          ) : kf.reason === 'bonus' ? (
            kf.bonusKind === 'firecracker' ? (
              <>
                <span className="text-amber-300">{kf.killerName}</span>{' '}
                <span className="text-orange-200">{FR.hud.firecrackerPass}</span>{' '}
                <span className="text-amber-300">{kf.victimName}</span> 🧨
              </>
            ) : kf.bonusKind === 'firecracker_lit' ? (
              <>
                <span className="text-amber-300">{kf.killerName}</span>{' '}
                <span className="text-orange-200">{FR.hud.firecrackerLit}</span>
              </>
            ) : kf.bonusKind === 'ladder' ? (
              <>
                <span className="text-amber-300">{kf.killerName}</span>{' '}
                <span className="text-sky-200">{FR.hud.bonusLadder}</span>
              </>
            ) : kf.bonusKind === 'multi' ? (
              <>
                <span className="text-amber-300">{kf.killerName}</span>{' '}
                <span className="text-fuchsia-300">{FR.hud.bonusMulti(kf.bonusCount ?? 2)}</span>
              </>
            ) : kf.bonusKind === 'shutdown' ? (
              <>
                <span className="text-amber-300">{kf.killerName}</span>{' '}
                <span className="text-slate-300">🛑 {FR.hud.bonusShutdown}</span>{' '}
                <span className="text-rose-300">{kf.victimName}</span>{' '}
                <span className="text-slate-400">({kf.bonusCount ?? 0})</span>
              </>
            ) : (
              <>
                <span className="text-amber-300">{kf.killerName}</span>{' '}
                <span className="text-orange-300">{FR.hud.bonusStreak(kf.bonusCount ?? 0)}</span>
              </>
            )
          ) : kf.reason === 'gun' ? (
            <>
              <span className="text-amber-300">{kf.killerName}</span>{' '}
              <span className="text-slate-300">{kf.infection ? `🪰 ${FR.hud.killInfection}` : FR.hud.killGun}</span>{' '}
              <span className="text-rose-300">{kf.victimName}</span>
            </>
          ) : kf.reason === 'secondary' ? (
            <>
              <span className="text-amber-300">{kf.killerName}</span>{' '}
              <span className="text-slate-300">{FR.hud.killSecondary}</span>{' '}
              <span className="text-sky-300">
                {kf.powerUpId ? POWERUPS[kf.powerUpId].nameFr : kf.powerId ? FR.powers[kf.powerId].name : ''}
              </span>{' '}
              <span className="text-rose-300">{kf.victimName}</span>
            </>
          ) : kf.reason === 'hazard' ? (
            <>
              <span className="text-rose-300">{kf.victimName}</span>{' '}
              <span className="text-slate-300">{FR.hud.killHazard}</span>{' '}
              <span className="text-orange-300">{kf.hazardNameFr ?? ''}</span>
            </>
          ) : (
            <>
              <span className="text-rose-300">{kf.victimName}</span>{' '}
              <span className="text-slate-300">
                {kf.reason === 'oob' ? FR.hud.killOob : kf.reason === 'vacuum' ? FR.hud.killVacuum : FR.hud.killCrash}
              </span>
            </>
          )}
        </div>
      ))}
    </div>
  );
}
