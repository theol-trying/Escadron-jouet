import { scaleMapDefinition } from './scale';
import type { BoxCollider, MapCollider, MapDefinition } from './types';

function box(
  id: string,
  minX: number,
  minY: number,
  minZ: number,
  maxX: number,
  maxY: number,
  maxZ: number,
  tier: 'static' | 'medium' | 'small' = 'static'
): BoxCollider {
  return { id, kind: 'box', tier, minX, minY, minZ, maxX, maxY, maxZ };
}

function sphere(
  id: string,
  x: number,
  y: number,
  z: number,
  radius: number,
  tier: 'static' | 'medium' | 'small' = 'static'
): MapCollider {
  return { id, kind: 'sphere', tier, x, y, z, radius };
}

function capsule(
  id: string,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  radius: number,
  tier: 'static' | 'medium' | 'small' = 'static'
): MapCollider {
  return { id, kind: 'capsule', tier, ax, ay, az, bx, by, bz, radius };
}

// 1 unit = 1 cm. « Le salon »: the sofa under the windows at the back, the coffee table in the middle,
// the television on its cabinet at the front, a fireplace in the right wall (its flames burn, the warm
// air rises in front of it), the bookcase and the armchair on the left, and a ceiling fan turning
// (shared/maps/movers.ts).

/** Map authored in design units — the 3D scene is built from this version. */
export const LIVING_ROOM_MAP_DESIGN: MapDefinition = {
  id: 'living_room',
  nameFr: 'Le salon',
  subtitleFr: 'Canapé, table basse et télé, feu de cheminée qui fait monter l’air chaud, ventilateur au plafond.',
  available: true,
  hardBounds: { minX: -250, maxX: 250, minY: 6, maxY: 222, minZ: -185, maxZ: 185 },
  softBounds: { minX: -236, maxX: 236, minY: 8, maxY: 210, minZ: -174, maxZ: 174 },
  skyColor: '#FEF3E2',
  fogColor: '#FDEBD3',
  colliders: [
    // Sofa against the back wall: seat, back, arms, two cushions
    box('sofa_base', -115, 0, -183, 115, 40, -118),
    box('sofa_back', -115, 40, -183, 115, 92, -158),
    box('sofa_arm_left', -115, 40, -183, -95, 62, -118),
    box('sofa_arm_right', 95, 40, -183, 115, 62, -118),
    sphere('cushion_left', -72, 54, -150, 12),
    sphere('cushion_right', 72, 54, -150, 12),
    // Coffee table on four legs
    box('coffee_table', -65, 32, -72, 65, 40, -10),
    capsule('table_leg_1', -58, 0, -65, -58, 32, -65, 3),
    capsule('table_leg_2', 58, 0, -65, 58, 32, -65, 3),
    capsule('table_leg_3', -58, 0, -17, -58, 32, -17, 3),
    capsule('table_leg_4', 58, 0, -17, 58, 32, -17, 3),
    // Television on its cabinet (front wall)
    box('tv_cabinet', -95, 0, 148, 95, 44, 183),
    box('tv_foot', -20, 44, 160, 20, 50, 176),
    box('tv_screen', -80, 50, 166, 80, 140, 174),
    // Fireplace in the right wall: two pillars, lintel and mantelpiece (the hearth is a hazard)
    box('fireplace_left', 212, 0, -62, 250, 112, -32),
    box('fireplace_right', 212, 0, 32, 250, 112, 62),
    box('fireplace_lintel', 212, 72, -32, 250, 112, 32),
    box('mantel', 206, 112, -70, 250, 118, 70),
    // Bookcase on the left wall
    box('bookcase', -250, 0, -110, -214, 192, 30),
    // Armchair in the front-left corner, facing the room
    box('armchair_seat', -232, 0, 92, -158, 38, 168),
    box('armchair_back', -232, 38, 92, -212, 90, 168),
    box('armchair_arm_back', -232, 38, 92, -158, 58, 108),
    box('armchair_arm_front', -232, 38, 152, -158, 58, 168),
    // Standard lamp in the front-right corner
    capsule('lamp_pole', 196, 0, 150, 196, 165, 150, 2.5),
    sphere('lamp_shade', 196, 178, 150, 18, 'medium'),
    // Big potted plant in the back-left corner
    box('plant_pot', -205, 0, -180, -165, 34, -140),
    capsule('plant_trunk', -185, 34, -160, -185, 110, -160, 3),
    sphere('plant_leaves_low', -185, 108, -160, 26),
    sphere('plant_leaves_top', -180, 142, -166, 20),
    // Ceiling fan: rod and motor (its blades are a mover)
    capsule('fan_rod', 0, 222, 0, 0, 200, 0, 2),
    sphere('fan_motor', 0, 196, 0, 9),
    // Destructible props
    box('board_game', -45, 40, -55, -12, 47, -28, 'small'),
    box('flower_vase', 22, 40, -48, 36, 64, -34, 'small'),
    box('mantel_clock', 220, 118, -12, 242, 138, 12, 'small'),
    box('toy_robot', 120, 0, 96, 142, 34, 118, 'small'),
    box('magazines', -158, 0, -112, -128, 12, -88, 'small'),
  ],
  destructibles: [
    { id: 'board_game', colliderId: 'board_game', nameFr: 'Jeu de société', kind: 'cereal_box', x: -28, y: 44, z: -41, radius: 18, maxHp: 24, dropsPowerUp: true, rewardPool: ['firecracker', 'magnet', 'glue_mine'] },
    { id: 'flower_vase', colliderId: 'flower_vase', nameFr: 'Vase de fleurs', kind: 'flower_pot', x: 29, y: 52, z: -41, radius: 12, maxHp: 18, dropsPowerUp: true, rewardPool: ['repair_tape', 'bubble_shield', 'water_bomb'] },
    { id: 'mantel_clock', colliderId: 'mantel_clock', nameFr: 'Pendule', kind: 'snack_box', x: 231, y: 128, z: 0, radius: 13, maxHp: 20, dropsPowerUp: true, rewardPool: ['turbo_battery', 'rubber_missile', 'magnet'] },
    { id: 'toy_robot', colliderId: 'toy_robot', nameFr: 'Robot jouet', kind: 'lego', x: 131, y: 17, z: 107, radius: 17, maxHp: 30, dropsPowerUp: true, rewardPool: ['rubber_missile', 'water_bomb', 'firecracker'] },
    { id: 'magazines', colliderId: 'magazines', nameFr: 'Pile de magazines', kind: 'book', x: -143, y: 6, z: -100, radius: 16, maxHp: 20, dropsPowerUp: true },
  ],
  spawns: [
    // Found by flying 5 s straight from a grid of points at several moments (the fan included), then
    // spread out; none in the warm air of the fireplace
    { x: 225, y: 175, z: 150, yaw: 0.393 },
    { x: -225, y: 55, z: -150, yaw: -1.963 },
    { x: -100, y: 115, z: 150, yaw: -0.393 },
    { x: 100, y: 115, z: -150, yaw: 2.749 },
    { x: -75, y: 175, z: -50, yaw: -1.963 },
    { x: 75, y: 55, z: 50, yaw: 1.178 },
    { x: -225, y: 55, z: 50, yaw: -1.178 },
    { x: 225, y: 55, z: -75, yaw: 1.963 },
    { x: -50, y: 55, z: -150, yaw: -2.749 },
    { x: 50, y: 175, z: 150, yaw: 0.393 },
    { x: -225, y: 175, z: 150, yaw: -1.178 },
    { x: -200, y: 175, z: -50, yaw: -1.963 },
    { x: 125, y: 175, z: -25, yaw: 1.963 },
    { x: -50, y: 55, z: 50, yaw: -0.393 },
    { x: 200, y: 55, z: 75, yaw: 1.178 },
    { x: 25, y: 85, z: -50, yaw: 2.749 },
  ],
  windZones: [
    {
      // Draught from the windows above the sofa, toward the television
      originX: 0,
      originY: 150,
      originZ: -183,
      range: 190,
      coneHalfAngle: 0.45,
      baseYaw: Math.PI,
      sweepAmplitude: 0.2,
      sweepSpeed: 0.35,
      pushStrength: 40,
    },
  ],
  updraftZones: [
    {
      // Warm air rising in front of the fireplace
      id: 'fireplace_heat',
      x: 192,
      y: 10,
      z: 0,
      radius: 30,
      height: 150,
      liftStrength: 70,
    },
  ],
  hazardZones: [
    {
      id: 'fireplace_fire',
      nameFr: 'le feu de cheminée',
      x: 234,
      y: 6,
      z: 0,
      radius: 18,
      height: 40,
      damage: 9999,
    },
  ],
  // Floor lane between the coffee table and the television
  catPath: { ax: -205, az: 70, bx: 195, bz: 70, y: 6 },
  powerUpSpots: [
    { id: 'pu_living_rug', x: 0, y: 110, z: 60 },
    { id: 'pu_living_bookcase', x: -150, y: 120, z: -60 },
    { id: 'pu_living_fireplace', x: 140, y: 125, z: -90 },
    { id: 'pu_living_tv', x: 0, y: 165, z: 115 },
    { id: 'pu_living_armchair', x: -110, y: 70, z: 125 },
  ],
  movers: [
    // Ceiling fan: four blades turning under the motor
    { id: 'ceiling_fan', kind: 'orbit', cx: 0, cy: 194, cz: 0, radius: 42, arms: 4, speed: 2.2, bodyRadius: 11, hangLength: 0, damage: 10 },
  ],
};

/** Gameplay version (server + client prediction), enlarged by ARENA_SCALE. */
export const LIVING_ROOM_MAP: MapDefinition = scaleMapDefinition(LIVING_ROOM_MAP_DESIGN);
