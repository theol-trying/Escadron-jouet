import { useSyncExternalStore } from 'react';
import { gameMasterStore } from '../../net/gameMaster';
import { FR } from '../../i18n/fr';

/** Message of the Maître du jeu, shown to every pilot for a few seconds (menus and flight). */
export function Announcement() {
  const { announcement } = useSyncExternalStore(gameMasterStore.subscribe, gameMasterStore.getState);
  if (!announcement) return null;
  return (
    <div
      className="pointer-events-none fixed left-1/2 top-4 z-[60] w-[min(92vw,560px)] -translate-x-1/2"
      role="status"
      data-testid="mj-announcement"
    >
      <div className="toy-panel rounded-2xl bg-amber-200 px-4 py-2.5 text-center text-sm font-extrabold text-slate-950">
        🎩 {FR.gameMaster.announcementFrom} {announcement}
      </div>
    </div>
  );
}
