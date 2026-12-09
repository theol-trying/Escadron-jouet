import { upgradeCount, type UpgradeId } from '../../../shared/survivalUpgrades';
import { FR } from '../../i18n/fr';

/** « Survie »: the three improvement cards offered between two waves (keys 1 to 3, or a click). */
export function UpgradeCards({
  offer,
  owned,
  onPick,
}: {
  offer: UpgradeId[];
  owned: UpgradeId[];
  onPick: (index: number) => void;
}) {
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-40 flex flex-col items-center gap-2 px-2" data-testid="upgrade-cards">
      <div className="toy-panel-dark rounded-xl px-4 py-1 text-center text-white">
        <span className="text-sm font-extrabold uppercase tracking-wider text-lime-300">{FR.survival.cardsTitle}</span>
        <span className="ml-2 text-[0.6875rem] font-semibold text-slate-300">{FR.survival.cardsKeys}</span>
      </div>
      <div className="flex flex-wrap justify-center gap-3">
        {offer.map((id, i) => {
          const card = FR.survival.cards[id];
          const n = upgradeCount(owned, id);
          return (
            <button
              key={id}
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onPick(i);
              }}
              className="toy-btn pointer-events-auto relative flex w-44 flex-col items-center gap-1 rounded-2xl bg-amber-50 px-3 py-3 text-center text-slate-900 transition-transform hover:-translate-y-1"
            >
              <span className="font-mono-num absolute left-2 top-2 rounded border-2 border-slate-900 bg-white px-1.5 text-xs font-extrabold">
                {i + 1}
              </span>
              {n > 0 && (
                <span className="absolute right-2 top-2 rounded-full bg-lime-300 px-1.5 text-[0.625rem] font-extrabold">×{n}</span>
              )}
              <span className="text-3xl" aria-hidden="true">
                {card.icon}
              </span>
              <span className="font-display text-base font-extrabold leading-tight">{card.name}</span>
              <span className="text-xs font-semibold leading-snug text-slate-600">{card.desc}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** « Survie »: the cards kept so far, as small badges. */
export function OwnedUpgrades({ owned }: { owned: UpgradeId[] }) {
  const ids = Array.from(new Set(owned));
  if (ids.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1" aria-label={FR.survival.owned}>
      {ids.map((id) => {
        const n = upgradeCount(owned, id);
        return (
          <span
            key={id}
            title={`${FR.survival.cards[id].name} — ${FR.survival.cards[id].desc}`}
            className="flex items-center gap-0.5 rounded-lg bg-slate-800/90 px-1.5 py-0.5 text-xs font-bold text-white"
          >
            <span aria-hidden="true">{FR.survival.cards[id].icon}</span>
            {n > 1 && <span className="font-mono-num text-[0.625rem] text-lime-300">×{n}</span>}
          </span>
        );
      })}
    </div>
  );
}
