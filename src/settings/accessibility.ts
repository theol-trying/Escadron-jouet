import type { TeamId } from '../../shared/types';

/**
 * Accessibility (« Paramètres → Accessibilité »), saved with the gameplay settings:
 * - colorBlind: allies / enemies (and the king zone, the hull bar) in blue / orange instead of the
 *   usual red / green, with shapes that differ too (round markers for the allies, sharp ones for the enemies);
 * - textSize: the whole interface bigger (the root font size: every size is in rem);
 * - reduceEffects: no camera shake or hit flash, far fewer particles, no speed lines, softer flashes.
 * `a11y` holds the live values for the engine and the HUD (set by App from the settings).
 */
export type TextSize = 'normal' | 'large' | 'larger';
export const TEXT_SIZES: readonly TextSize[] = ['normal', 'large', 'larger'];
export const TEXT_SCALE: Record<TextSize, number> = { normal: 1, large: 1.15, larger: 1.3 };

export const a11y = { colorBlind: false, reduceEffects: false };

/** « Réduire les effets »: share of the particles kept. */
export const REDUCED_PARTICLES = 0.3;

export function parseTextSize(value: unknown): TextSize {
  return value === 'large' || value === 'larger' ? value : 'normal';
}

/** The whole interface at this size (rem-based). */
export function applyTextSize(size: TextSize, root: { style: { fontSize: string } } = document.documentElement): void {
  root.style.fontSize = size === 'normal' ? '' : `${Math.round(TEXT_SCALE[size] * 100)}%`;
}

/** Particle count to spawn (fewer with « Réduire les effets », at least one). */
export function particleCount(count: number, reduce = a11y.reduceEffects): number {
  return reduce ? Math.max(1, Math.round(count * REDUCED_PARTICLES)) : count;
}

/** Team colours of the planes (paint, confetti): red / blue, or orange / blue for colour-blind players. */
export function teamPaint(team: TeamId, colorBlind = a11y.colorBlind): { primary: string; secondary: string } | null {
  if (team === 'red') return colorBlind ? { primary: '#F97316', secondary: '#FFEDD5' } : { primary: '#EF4444', secondary: '#FEE2E2' };
  if (team === 'blue') return { primary: '#2563EB', secondary: '#DBEAFE' };
  return null;
}

/** Ally or enemy of the local pilot? (same team, never in free-for-all) */
export function isAlly(team: TeamId, localTeam: TeamId | null | undefined): boolean {
  return team !== 'none' && team === localTeam;
}

/**
 * Colour of another plane's marker (name tag bar, edge arrow, minimap dot): by team as usual, or for
 * colour-blind players blue for an ally and orange for an enemy.
 */
export function markerColor(team: TeamId, localTeam: TeamId | null | undefined, colorBlind = a11y.colorBlind): string {
  if (colorBlind) return isAlly(team, localTeam) ? '#3B82F6' : '#F97316';
  return team === 'blue' ? '#2563EB' : team === 'red' ? '#DC2626' : '#E11D48';
}

/** Hull bar: green / amber / red, or blue / yellow / red for colour-blind players. */
export function hullColor(ratio: number, colorBlind = a11y.colorBlind): string {
  if (ratio > 0.5) return colorBlind ? '#38BDF8' : '#22C55E';
  if (ratio > 0.25) return colorBlind ? '#FACC15' : '#F59E0B';
  return '#EF4444';
}

/** « Roi du ciel » zone colours: who holds it (mine green / theirs red, or blue / orange). */
export type ZoneColorState = 'free' | 'mine' | 'mine_contested' | 'theirs' | 'contested';
const ZONE_USUAL: Record<ZoneColorState, string> = {
  free: '#facc15',
  mine: '#22c55e',
  mine_contested: '#84cc16',
  theirs: '#ef4444',
  contested: '#f97316',
};
const ZONE_COLOR_BLIND: Record<ZoneColorState, string> = {
  free: '#facc15',
  mine: '#38bdf8',
  mine_contested: '#a78bfa',
  theirs: '#f97316',
  contested: '#f472b6',
};
export function zoneColor(state: ZoneColorState, colorBlind = a11y.colorBlind): string {
  return (colorBlind ? ZONE_COLOR_BLIND : ZONE_USUAL)[state];
}

/** Applies the accessibility settings (App on change, main.tsx before the first render). */
export function applyAccessibility(settings: { colorBlind: boolean; reduceEffects: boolean; textSize: TextSize }): void {
  a11y.colorBlind = settings.colorBlind;
  a11y.reduceEffects = settings.reduceEffects;
  if (typeof document !== 'undefined') applyTextSize(settings.textSize);
}

/** The OS asks for less motion (default of « Réduire les effets »). */
export function prefersReducedMotion(): boolean {
  try {
    return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
  } catch {
    return false;
  }
}
