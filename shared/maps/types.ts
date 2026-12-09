import type { MapId, PowerUpId } from '../types';
import type { MapMover } from './movers';

export type ColliderTier = 'static' | 'medium' | 'small';

export interface HingeDoorAnimation {
  pivotX: number;
  pivotZ: number;
  lengthX: number;
  thicknessZ: number;
  maxAngle: number; // radians, sweeps from 0 to maxAngle
  cycleSeconds: number;
}

export interface BoxCollider {
  id: string;
  kind: 'box';
  tier: ColliderTier;
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
  damageOnHit?: number;
  hinge?: HingeDoorAnimation;
  /** Gone with this other (destructible) collider */
  requires?: string;
}

export interface SphereCollider {
  id: string;
  kind: 'sphere';
  tier: ColliderTier;
  x: number;
  y: number;
  z: number;
  radius: number;
  damageOnHit?: number;
  /** Gone with this other (destructible) collider */
  requires?: string;
}

export interface CapsuleCollider {
  id: string;
  kind: 'capsule';
  tier: ColliderTier;
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
  radius: number;
  damageOnHit?: number;
  /** Gone with this other (destructible) collider */
  requires?: string;
}

export type MapCollider = BoxCollider | SphereCollider | CapsuleCollider;

export interface SpawnPoint {
  x: number;
  y: number;
  z: number;
  yaw: number; // radians around Y; 0 = -Z forward
}

export interface WindZoneConfig {
  originX: number;
  originY: number;
  originZ: number;
  range: number;
  coneHalfAngle: number;
  baseYaw: number;
  sweepAmplitude: number;
  sweepSpeed: number;
  pushStrength: number; // lateral push speed (cm/s) at the origin, fading with distance
  continuousSpin?: boolean;
  /** Vertical half-thickness of the airflow around originY (defaults to 35 design units). */
  verticalHalfExtent?: number;
}

export interface UpdraftZoneConfig {
  id: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  height: number;
  liftStrength: number;
}

export interface HazardZoneConfig {
  id: string;
  nameFr: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  height: number;
  damage: number;
}

export interface PowerUpSpotConfig {
  id: string;
  x: number;
  y: number;
  z: number;
}

export interface DestructiblePropConfig {
  id: string;
  colliderId: string;
  nameFr: string;
  kind:
    | 'lego'
    | 'book'
    | 'piggy_bank'
    | 'snack_box'
    | 'cereal_box'
    | 'toaster'
    | 'flower_pot'
    | 'gnome'
    | 'sandcastle';
  x: number;
  y: number;
  z: number;
  radius: number;
  maxHp: number;
  dropsPowerUp: boolean;
  rewardPool?: PowerUpId[];
}

export interface MapDefinition {
  id: MapId;
  nameFr: string;
  subtitleFr: string;
  available: boolean;
  /** Factor applied to the design-unit data (1 or absent = design units). See ARENA_SCALE. */
  arenaScale?: number;
  hardBounds: {
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    minZ: number;
    maxZ: number;
  };
  softBounds: {
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    minZ: number;
    maxZ: number;
  };
  skyColor: string;
  fogColor: string;
  colliders: MapCollider[];
  destructibles: DestructiblePropConfig[];
  spawns: SpawnPoint[];
  windZones: WindZoneConfig[];
  updraftZones: UpdraftZoneConfig[];
  hazardZones: HazardZoneConfig[];
  powerUpSpots: PowerUpSpotConfig[];
  /** Floor lane where the giant cat walks across during the « chat » room event */
  catPath?: { ax: number; az: number; bx: number; bz: number; y: number };
  /** « Chat en folie » (règle du jour): the cat crosses all the time, see shared/dayRules.ts mapForDayRule */
  crazyCat?: boolean;
  /** Other « règles du jour » played by the flight physics (shared/dayRules.ts mapForDayRule) */
  moonGravity?: boolean;
  miniPlanes?: boolean;
  infiniteTurbo?: boolean;
  fansMax?: boolean;
  /** Moving furniture (ceiling mobile, toy train…), see shared/maps/movers.ts */
  movers?: MapMover[];
}
