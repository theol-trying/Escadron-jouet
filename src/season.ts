/**
 * Seasonal decor: Christmas from 1 December to 6 January (Epiphany) included, by the player's own
 * date. `?noel=1` / `?noel=0` in the address forces it on or off (to check it out of season).
 */

export function isChristmasSeason(date: Date): boolean {
  const m = date.getMonth(); // 0 = January
  const d = date.getDate();
  return m === 11 || (m === 0 && d <= 6);
}

/** The `noel` parameter of the address: true / false when forced, null otherwise. */
export function christmasOverride(search: string): boolean | null {
  const v = new URLSearchParams(search).get('noel');
  if (v === '1' || v === 'oui') return true;
  if (v === '0' || v === 'non') return false;
  return null;
}

export function christmasActive(date: Date, search: string): boolean {
  return christmasOverride(search) ?? isChristmasSeason(date);
}

/** Decor shown on this page (decided once when the page opens). */
export const festive = { christmas: false };
