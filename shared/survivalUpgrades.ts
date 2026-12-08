/**
 * « Survie »: improvement cards. Between two waves every pilot is offered three cards and keeps one;
 * the effects stack for the rest of the match. Every effect is applied by the server only (gun,
 * damage, health, stings, bubble), never by the shared flight physics, so prediction is unchanged.
 * Names and descriptions live in src/i18n/fr.ts.
 */

export type UpgradeId =
  | 'rapid_fire'
  | 'big_pellets'
  | 'cool_gun'
  | 'long_gun'
  | 'armor'
  | 'spare_life'
  | 'scavenger'
  | 'bug_spray'
  | 'wave_bubble';

export const UPGRADE_IDS: readonly UpgradeId[] = [
  'rapid_fire',
  'big_pellets',
  'cool_gun',
  'long_gun',
  'armor',
  'spare_life',
  'scavenger',
  'bug_spray',
  'wave_bubble',
];

/** How many times a card can be kept (it is no longer offered after that). */
export const UPGRADE_MAX_STACKS: Readonly<Record<UpgradeId, number>> = {
  rapid_fire: 3,
  big_pellets: 3,
  cool_gun: 2,
  long_gun: 2,
  armor: 3,
  spare_life: 3,
  scavenger: 2,
  bug_spray: 2,
  wave_bubble: 1,
};

export const UPGRADE_OFFER_SIZE = 3;
/** Extra hull points per « coque renforcée » */
export const ARMOR_BONUS = 30;
/** Bubble given at the start of every wave by « bulle de départ » */
export const WAVE_BUBBLE = { timer: 9, hp: 45 };

export interface UpgradeStats {
  fireRateMul: number;
  damageMul: number;
  heatMul: number;
  rangeMul: number;
  maxHpBonus: number;
  stingMul: number;
  /** Hull points repaired for each enemy shot down */
  killHeal: number;
  waveBubble: boolean;
}

export function isUpgradeId(value: unknown): value is UpgradeId {
  return typeof value === 'string' && (UPGRADE_IDS as readonly string[]).includes(value);
}

export function upgradeCount(owned: readonly UpgradeId[], id: UpgradeId): number {
  let n = 0;
  for (const u of owned) if (u === id) n++;
  return n;
}

/** What a set of kept cards adds up to. */
export function upgradeStats(owned: readonly UpgradeId[]): UpgradeStats {
  const n = (id: UpgradeId) => upgradeCount(owned, id);
  return {
    fireRateMul: 1 + 0.25 * n('rapid_fire'),
    damageMul: 1 + 0.25 * n('big_pellets'),
    heatMul: Math.pow(0.65, n('cool_gun')),
    rangeMul: 1 + 0.35 * n('long_gun'),
    maxHpBonus: ARMOR_BONUS * n('armor'),
    stingMul: Math.pow(0.5, n('bug_spray')),
    killHeal: 8 * n('scavenger'),
    waveBubble: n('wave_bubble') > 0,
  };
}

/** Three different cards among those not kept to the maximum yet (fewer if not enough are left). */
export function drawUpgradeOffer(
  owned: readonly UpgradeId[],
  draw: () => number = Math.random,
  size = UPGRADE_OFFER_SIZE
): UpgradeId[] {
  const pool = UPGRADE_IDS.filter((id) => upgradeCount(owned, id) < UPGRADE_MAX_STACKS[id]);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor(draw() * (i + 1)));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, size);
}
