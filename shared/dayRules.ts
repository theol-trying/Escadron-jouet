import type { MapDefinition } from './maps/types';
import { canShoot, isTutorial } from './objectives';
import type { GameModeId } from './types';

/**
 * « Règles du jour »: variants of the match chosen by the host in the lobby.
 * - glass: « Coques en verre » — every pilot only has a third of the hull (two or three pellets are enough);
 * - item_rain: « Pluie d'objets » — items keep falling from the ceiling and the glowing spots refill fast;
 * - missiles: « Que des missiles » — no gun: the fire key and the item key both launch rubber missiles,
 *   which reload by themselves;
 * - dark: « Nuit noire » — the lights stay off (only the planes' lights and the room's glow remain);
 * - crazy_cat: « Chat en folie » — the cat crosses the room all the time, one way then the other;
 * - surprise: one of the rules above, drawn at each round.
 * The rule in force is resolved by the server at the match start and at each round (RoomState.dayRule).
 */
export type DayRuleId = 'none' | 'glass' | 'item_rain' | 'missiles' | 'dark' | 'crazy_cat' | 'surprise';
/** A rule actually in force during a round (« surprise » is resolved to one of these). */
export type ActiveDayRule = Exclude<DayRuleId, 'none' | 'surprise'>;

export const DAY_RULE_ORDER: readonly DayRuleId[] = ['none', 'glass', 'item_rain', 'missiles', 'dark', 'crazy_cat', 'surprise'];
export const ACTIVE_DAY_RULES: readonly ActiveDayRule[] = ['glass', 'item_rain', 'missiles', 'dark', 'crazy_cat'];

export function isDayRuleId(value: unknown): value is DayRuleId {
  return typeof value === 'string' && (DAY_RULE_ORDER as readonly string[]).includes(value);
}

/** « Coques en verre »: share of the normal hull every pilot gets. */
export const GLASS_HULL_FACTOR = 0.35;
/** « Pluie d'objets »: glowing spots refill this fast (instead of 14 s)… */
export const ITEM_RAIN_SPOT_RESPAWN = 3;
/** …and an item falls from the ceiling every few seconds (at most this many at once), for a while. */
export const ITEM_RAIN_INTERVAL = 2.2;
export const ITEM_RAIN_MAX = 10;
export const ITEM_RAIN_LIFETIME = 20;
/** Falling speed of the items (gameplay units / s, scaled with the room) */
export const ITEM_RAIN_FALL_SPEED = 16;
/** « Que des missiles »: missiles carried at the start, at most, and one more every few seconds. */
export const MISSILES_START = 3;
export const MISSILES_MAX = 3;
export const MISSILES_REFILL_SECONDS = 2.6;
/** « Nuit noire »: share of the light left in the room. */
export const DARK_RULE_LIGHT = 0.42;

/** Can this rule be played in this mode? (no missiles where nobody shoots, nothing in the first flight) */
export function dayRuleFits(rule: ActiveDayRule, mode: GameModeId): boolean {
  if (isTutorial(mode)) return false;
  if (rule === 'missiles') return canShoot(mode);
  return true;
}

/**
 * The rule in force for the next round: the host's choice, or one drawn for « surprise » (never the same
 * twice in a row when there is a choice). Null when there is no rule, or when it does not fit the mode.
 */
export function resolveDayRule(
  setting: DayRuleId,
  mode: GameModeId,
  previous: ActiveDayRule | null = null,
  draw: () => number = Math.random
): ActiveDayRule | null {
  if (setting === 'none') return null;
  if (setting !== 'surprise') return dayRuleFits(setting, mode) ? setting : null;
  const fitting = ACTIVE_DAY_RULES.filter((r) => dayRuleFits(r, mode));
  const pool = fitting.length > 1 ? fitting.filter((r) => r !== previous) : fitting;
  if (pool.length === 0) return null;
  return pool[Math.min(pool.length - 1, Math.floor(draw() * pool.length))];
}

const crazyCatMaps = new WeakMap<MapDefinition, MapDefinition>();

/**
 * The room as the rule plays it: with « chat en folie » the same room flagged `crazyCat` (the room
 * events read it, see shared/roomEvents.ts), otherwise the room itself. Cached, so the identity is stable.
 */
export function mapForDayRule(map: MapDefinition, rule: ActiveDayRule | null | undefined): MapDefinition {
  if (rule !== 'crazy_cat' || !map.catPath) return map;
  let variant = crazyCatMaps.get(map);
  if (!variant) {
    variant = { ...map, crazyCat: true };
    crazyCatMaps.set(map, variant);
  }
  return variant;
}
