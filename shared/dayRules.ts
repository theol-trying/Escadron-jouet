import type { MapDefinition } from './maps/types';
import { canShoot, isTutorial } from './objectives';
import { PLANE_ARCHETYPES, PLANE_ORDER } from './planes';
import type { GameModeId, PlaneId } from './types';

/**
 * « Règles du jour »: variants of the match chosen by the host in the lobby.
 * - glass: « Coques en verre » — every pilot only has a third of the hull (two or three pellets are enough);
 * - item_rain: « Pluie d'objets » — items keep falling from the ceiling and the glowing spots refill fast;
 * - missiles: « Que des missiles » — no gun: the fire key and the item key both launch rubber missiles,
 *   which reload by themselves;
 * - dark: « Nuit noire » — the lights stay off (only the planes' lights and the room's glow remain);
 * - crazy_cat: « Chat en folie » — the cat crosses the room all the time, one way then the other;
 * - moon: « Gravité lunaire » — the planes float: they rise a little by themselves, dive slowly, bump
 *   into the furniture softly, and the bombs fall slowly;
 * - mini: « Mini-avions » — every plane is half its size (targets twice as small);
 * - infinite_turbo: « Turbo infini » — the turbo never runs out;
 * - random_plane: « Avion surprise » — a plane drawn at random at each life;
 * - fans_max: « Ventilateurs à fond » — every fan, sprinkler and draught blows twice as hard, all the time;
 * - magnets: « Tout le monde a l'aimant » — every plane pulls the enemies and the items around it;
 * - surprise: one of the rules above, drawn at each round.
 * The rule in force is resolved by the server at the match start and at each round (RoomState.dayRule).
 */
export type DayRuleId =
  | 'none'
  | 'glass'
  | 'item_rain'
  | 'missiles'
  | 'dark'
  | 'crazy_cat'
  | 'moon'
  | 'mini'
  | 'infinite_turbo'
  | 'random_plane'
  | 'fans_max'
  | 'magnets'
  | 'surprise';
/** A rule actually in force during a round (« surprise » is resolved to one of these). */
export type ActiveDayRule = Exclude<DayRuleId, 'none' | 'surprise'>;

export const ACTIVE_DAY_RULES: readonly ActiveDayRule[] = [
  'glass',
  'item_rain',
  'missiles',
  'dark',
  'crazy_cat',
  'moon',
  'mini',
  'infinite_turbo',
  'random_plane',
  'fans_max',
  'magnets',
];
export const DAY_RULE_ORDER: readonly DayRuleId[] = ['none', ...ACTIVE_DAY_RULES, 'surprise'];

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
/** « Mini-avions »: size of the planes (their hitbox and their look) */
export const MINI_PLANE_SCALE = 0.5;
/** « Gravité lunaire »: the planes rise by themselves this fast (units / s), dive this much slower… */
export const MOON_FLOAT = 7;
export const MOON_DIVE = 0.6;
/** …bump into the furniture this much softer, and the bombs fall this much slower */
export const MOON_BUMP = 0.35;
export const MOON_GRAVITY = 0.3;
/** « Ventilateurs à fond »: the wind blows this much harder, this much further */
export const FANS_MAX_PUSH = 2.2;
export const FANS_MAX_RANGE = 1.35;

/** Hitbox of a plane under the rule in force (« Mini-avions » halves it). */
export function planeHitboxRadius(planeId: PlaneId, rule: ActiveDayRule | null | undefined): number {
  const r = (PLANE_ARCHETYPES[planeId] ?? PLANE_ARCHETYPES.plastic_jet).hitboxRadius;
  return rule === 'mini' ? r * MINI_PLANE_SCALE : r;
}

/** « Avion surprise »: a plane of the hangar drawn at random (another one than `current` when possible). */
export function surprisePlane(current: PlaneId, draw: () => number = Math.random): PlaneId {
  const pool = PLANE_ORDER.filter((p) => p !== current);
  return pool[Math.min(pool.length - 1, Math.floor(draw() * pool.length))] ?? current;
}

/** Can this rule be played in this mode? (no missiles where nobody shoots, nothing in the first flight) */
export function dayRuleFits(rule: ActiveDayRule, mode: GameModeId): boolean {
  if (isTutorial(mode)) return false;
  // (« Pétard à mèche »: no items to rain or to change)
  if (mode === 'firecracker_tag' && (rule === 'missiles' || rule === 'magnets' || rule === 'item_rain')) return false;
  if (rule === 'missiles' || rule === 'magnets') return canShoot(mode);
  // (the flies of « Contagion » and the waves of « Survie » keep their own planes)
  if (rule === 'random_plane') return mode !== 'contagion' && mode !== 'survival' && mode !== 'toy_escalation';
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

const ruleMaps = new WeakMap<MapDefinition, Map<ActiveDayRule, MapDefinition>>();

/** Flags a rule puts on the room (read by the flight physics and the room events) */
function ruleFlags(map: MapDefinition, rule: ActiveDayRule): Partial<MapDefinition> | null {
  switch (rule) {
    case 'crazy_cat':
      return map.catPath ? { crazyCat: true } : null;
    case 'moon':
      return { moonGravity: true };
    case 'mini':
      return { miniPlanes: true };
    case 'infinite_turbo':
      return { infiniteTurbo: true };
    case 'fans_max':
      return map.windZones.length > 0 ? { fansMax: true } : null;
    default:
      return null;
  }
}

/**
 * The room as the rule plays it: the same room with the rule's flags (`crazyCat` read by the room
 * events, `moonGravity`, `miniPlanes`, `infiniteTurbo`, `fansMax` read by the flight physics on the
 * server and in the client's prediction), otherwise the room itself. Cached, so the identity is stable.
 */
export function mapForDayRule(map: MapDefinition, rule: ActiveDayRule | null | undefined): MapDefinition {
  if (!rule) return map;
  const flags = ruleFlags(map, rule);
  if (!flags) return map;
  let variants = ruleMaps.get(map);
  if (!variants) {
    variants = new Map();
    ruleMaps.set(map, variants);
  }
  let variant = variants.get(rule);
  if (!variant) {
    variant = { ...map, ...flags };
    variants.set(rule, variant);
  }
  return variant;
}
