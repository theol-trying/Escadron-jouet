import { useEffect, useState } from 'react';
import { FR } from '../../i18n/fr';

/**
 * « Doublé ! », « Triplé ! »: a big comic banner for everyone, a couple of seconds under the top bar.
 */
type Banner = { id: number; name: string; count: number };
let current: Banner | null = null;
const listeners = new Set<() => void>();
let nextId = 1;

export function showMultiKill(name: string, count: number): void {
  current = { id: nextId++, name, count };
  listeners.forEach((l) => l());
}

export function MultiKillBanner() {
  const [banner, setBanner] = useState<Banner | null>(current);
  useEffect(() => {
    const l = () => setBanner(current);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
  useEffect(() => {
    if (!banner) return;
    const t = window.setTimeout(() => setBanner(null), 2400);
    return () => window.clearTimeout(t);
  }, [banner]);
  if (!banner) return null;
  return (
    <div
      key={banner.id}
      className="ej-multi-pop pointer-events-none fixed left-1/2 top-24 z-30 -translate-x-1/2 text-center"
      role="status"
      data-testid="multi-kill"
    >
      <div
        className="text-4xl font-black uppercase tracking-wide text-amber-300 sm:text-5xl"
        style={{ WebkitTextStroke: '2px #18181B', textShadow: '0 4px 0 #18181B' }}
      >
        {FR.hud.multiWord(banner.count)}
      </div>
      <div className="mt-1 inline-block rounded-full bg-slate-900/80 px-3 py-0.5 text-sm font-extrabold text-white">{banner.name}</div>
    </div>
  );
}
