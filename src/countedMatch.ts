/**
 * A finished match counts once (kills, wins, daily challenges, unlocks), even when the page is reloaded
 * on the podium: the last match counted is remembered for the tab, like the seat in the room.
 */
const KEY = 'ej_counted_match';

type TabStorage = Pick<Storage, 'getItem' | 'setItem'>;

let lastCounted: string | null = null;

function tabStorage(): TabStorage | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage;
  } catch {
    return null;
  }
}

/** True the first time this match is seen (it is then marked as counted), false afterwards. */
export function claimMatch(matchId: string | null | undefined, storage: TabStorage | null = tabStorage()): boolean {
  if (!matchId || matchId === lastCounted) return false;
  try {
    if (storage?.getItem(KEY) === matchId) return false;
    storage?.setItem(KEY, matchId);
  } catch {
    // storage unavailable: at least once per page
  }
  lastCounted = matchId;
  return true;
}
