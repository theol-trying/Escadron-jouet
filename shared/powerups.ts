import type { MapDefinition } from './maps/types';
import type { PowerUpId } from './types';

export interface PowerUpDefinition {
  id: PowerUpId;
  nameFr: string;
  shortDescFr: string;
  uses: number;
  colorHex: string;
  accentHex: string;
  kind: 'offensive' | 'defensive' | 'mobility' | 'utility';
}

/** Cruise speed of the « Toupie volante » (slow: it can be outrun with the turbo) */
export const SPINNING_TOP_SPEED = 120;

/**
 * « Paillettes leurres »: a glitter cloud left behind that lures the rubber missiles and spinning
 * tops of the other side (they chase it instead of the plane and burst in it).
 */
export const GLITTER = {
  /** Seconds the cloud lasts */
  life: 2.6,
  /** A homing item this close bursts in the glitter */
  burstRadius: 9,
  /** Homing items see the cloud as this much closer than a plane (they prefer it) */
  lure: 0.45,
};

/**
 * « Tonneau d'esquive »: a barrel roll while a missile or a top homing on you is this close makes it
 * lose its lock for a while (it flies straight on).
 */
export const DODGE_ROLL_RANGE = 75;
export const DODGE_LOCK_LOSS = 1.1;

/** « Boomerang en carton »: an arc out, then back to the thrower; hits on the way out and back. */
export const BOOMERANG = {
  speed: 290,
  /** Turn rate on the way out (rad/s): a wide curve */
  turnRate: 2.3,
  /** Seconds before it heads back */
  outTime: 1.0,
  /** Steering toward the thrower on the way back */
  homing: 5.5,
  life: 3.2,
  damage: 22,
  radius: 4,
  /** Back in the thrower's hand within this distance */
  catchRadius: 12,
};

export const POWERUP_ORDER: PowerUpId[] = [
  'rubber_missile',
  'water_bomb',
  'firecracker',
  'glue_mine',
  'turbo_battery',
  'bubble_shield',
  'repair_tape',
  'magnet',
  'dart',
  'spinning_top',
  'glitter_decoy',
  'boomerang',
];

export const POWERUPS: Record<PowerUpId, PowerUpDefinition> = {
  rubber_missile: {
    id: 'rubber_missile',
    nameFr: 'Missiles élastiques',
    shortDescFr: 'Missile à tête chercheuse (x2)',
    uses: 2,
    colorHex: '#EF4444',
    accentHex: '#FEF08A',
    kind: 'offensive',
  },
  water_bomb: {
    id: 'water_bomb',
    nameFr: 'Bombe à eau',
    shortDescFr: 'Explosion de zone éclaboussante',
    uses: 1,
    colorHex: '#0EA5E9',
    accentHex: '#E0F2FE',
    kind: 'offensive',
  },
  firecracker: {
    id: 'firecracker',
    nameFr: 'Pétard-fusée',
    shortDescFr: 'Roquette ultra-rapide (x2)',
    uses: 2,
    colorHex: '#F97316',
    accentHex: '#FACC15',
    kind: 'offensive',
  },
  glue_mine: {
    id: 'glue_mine',
    nameFr: 'Mine de colle',
    shortDescFr: 'Piège collant qui ralentit (x2)',
    uses: 2,
    colorHex: '#EAB308',
    accentHex: '#FEF9C3',
    kind: 'utility',
  },
  turbo_battery: {
    id: 'turbo_battery',
    nameFr: 'Pile turbo',
    shortDescFr: 'Vitesse maximale pendant 5,5 s',
    uses: 1,
    colorHex: '#22C55E',
    accentHex: '#BBF7D0',
    kind: 'mobility',
  },
  bubble_shield: {
    id: 'bubble_shield',
    nameFr: 'Bulle bouclier',
    shortDescFr: 'Bulle de savon protectrice (7 s)',
    uses: 1,
    colorHex: '#A855F7',
    accentHex: '#F3E8FF',
    kind: 'defensive',
  },
  repair_tape: {
    id: 'repair_tape',
    nameFr: 'Scotch réparateur',
    shortDescFr: 'Répare +45 pts de coque',
    uses: 1,
    colorHex: '#10B981',
    accentHex: '#ECFDF5',
    kind: 'defensive',
  },
  magnet: {
    id: 'magnet',
    nameFr: 'Aimant',
    shortDescFr: 'Dévie les ennemis proches (6 s)',
    uses: 1,
    colorHex: '#EC4899',
    accentHex: '#CBD5E1',
    kind: 'utility',
  },
  dart: {
    id: 'dart',
    nameFr: 'Fléchettes',
    shortDescFr: 'Fléchette très rapide, tout droit (x3)',
    uses: 3,
    colorHex: '#14B8A6',
    accentHex: '#CCFBF1',
    kind: 'offensive',
  },
  spinning_top: {
    id: 'spinning_top',
    nameFr: 'Toupie volante',
    shortDescFr: 'Toupie lente qui poursuit l’ennemi le plus proche',
    uses: 1,
    colorHex: '#6366F1',
    accentHex: '#FDE68A',
    kind: 'offensive',
  },
  glitter_decoy: {
    id: 'glitter_decoy',
    nameFr: 'Paillettes leurres',
    shortDescFr: 'Nuage de paillettes qui détourne missiles et toupies (x2)',
    uses: 2,
    colorHex: '#E879F9',
    accentHex: '#FDE68A',
    kind: 'defensive',
  },
  boomerang: {
    id: 'boomerang',
    nameFr: 'Boomerang en carton',
    shortDescFr: 'Part en arc de cercle et revient : touche à l’aller et au retour (x2)',
    uses: 2,
    colorHex: '#C2844A',
    accentHex: '#FDE68A',
    kind: 'offensive',
  },
};

export function pickRandomPowerUp(
  rng: () => number = Math.random,
  preferPool?: PowerUpId[]
): PowerUpId {
  const list = preferPool && preferPool.length > 0 ? preferPool : POWERUP_ORDER;
  return list[Math.floor(rng() * list.length) % list.length];
}

export interface VacuumState {
  active: boolean;
  elapsed: number;
  nozzleX: number;
  nozzleY: number;
  nozzleZ: number;
  safeRadius: number;
  suctionRadius: number;
}

export function computeVacuumState(
  suddenDeathElapsed: number,
  map: MapDefinition
): VacuumState {
  // Distances are authored for the design-size room and follow the arena scale
  const A = map.arenaScale ?? 1;
  if (suddenDeathElapsed <= 0) {
    return {
      active: false,
      elapsed: 0,
      nozzleX: map.hardBounds.maxX + 60 * A,
      nozzleY: 120 * A,
      nozzleZ: 0,
      safeRadius: 340 * A,
      suctionRadius: 42 * A,
    };
  }

  // Sweeps in spirals from room perimeter inward over 48 seconds
  const progress = Math.min(1, suddenDeathElapsed / 48);
  const startRadius = 235 * A;
  const minRadius = 26 * A;
  const safeRadius = startRadius - (startRadius - minRadius) * progress;

  const angle = suddenDeathElapsed * 0.72;
  const nozzleX = Math.cos(angle) * safeRadius * 0.85;
  const nozzleZ = Math.sin(angle) * safeRadius * 0.7;
  const nozzleY = (108 + Math.sin(suddenDeathElapsed * 1.3) * 32) * A;

  return {
    active: true,
    elapsed: suddenDeathElapsed,
    nozzleX,
    nozzleY,
    nozzleZ,
    safeRadius,
    suctionRadius: 40 * A,
  };
}
