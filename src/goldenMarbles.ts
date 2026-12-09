import type { MapDefinition } from '../shared/maps/types';
import type { MapId } from '../shared/types';

/**
 * Golden marbles hidden in the rooms (three each): tucked under the furniture, behind a box, inside
 * the mobile… Flying through one picks it up for good (saved on this device, src/progression.ts);
 * all of them unlock the « Bille d'Or » paint. Purely local: other players don't see who found what.
 * Spots in design units, chosen clear of every obstacle (see goldenMarbles.test.ts).
 */
export const GOLDEN_MARBLES: Record<MapId, ReadonlyArray<{ x: number; y: number; z: number }>> = {
  desk: [
    { x: 170, y: 22, z: 25 },
    { x: -160, y: 102, z: -25 },
    { x: -200, y: 22, z: 115 },
  ],
  kitchen: [
    { x: 130, y: 22, z: -155 },
    { x: -90, y: 102, z: 35 },
    { x: -220, y: 22, z: -85 },
  ],
  garden: [
    { x: -70, y: 22, z: -135 },
    { x: -70, y: 22, z: 115 },
    { x: 140, y: 22, z: 105 },
  ],
  attic: [
    { x: -210, y: 62, z: -145 },
    { x: 180, y: 150, z: 125 },
    { x: -210, y: 22, z: 5 },
  ],
  bedroom: [
    { x: 190, y: 22, z: 125 },
    { x: 0, y: 174, z: -25 },
    { x: -220, y: 22, z: -55 },
  ],
  bathroom: [
    { x: -150, y: 22, z: 125 },
    { x: -120, y: 54, z: -145 },
    { x: 30, y: 22, z: -115 },
  ],
  garage: [
    { x: -150, y: 22, z: 115 },
    { x: -160, y: 54, z: -135 },
    { x: 150, y: 62, z: -155 },
  ],
  living_room: [
    { x: 0, y: 18, z: -40 },
    { x: -228, y: 205, z: -40 },
    { x: 228, y: 130, z: 45 },
  ],
};

export const MARBLE_TOTAL = Object.values(GOLDEN_MARBLES).reduce((n, list) => n + list.length, 0);
/** Size of a marble (design units) and how close a plane must fly to pick it up (gameplay units) */
export const MARBLE_RADIUS = 3.2;
export const MARBLE_PICK_RADIUS = 11;

export const marbleId = (mapId: MapId, index: number): string => `${mapId}:${index}`;

/** A marble's position in the room (gameplay units). */
export function marblePosition(map: MapDefinition, index: number): { x: number; y: number; z: number } | null {
  const spot = Object.hasOwn(GOLDEN_MARBLES, map.id) ? GOLDEN_MARBLES[map.id][index] : undefined;
  if (!spot) return null;
  const s = map.arenaScale ?? 1;
  return { x: spot.x * s, y: spot.y * s, z: spot.z * s };
}

/** Marbles of this room the plane at (x, y, z) is touching and that were not found yet. */
export function touchedMarbles(map: MapDefinition, x: number, y: number, z: number, found: ReadonlySet<string>): string[] {
  const out: string[] = [];
  const list = Object.hasOwn(GOLDEN_MARBLES, map.id) ? GOLDEN_MARBLES[map.id] : [];
  for (let i = 0; i < list.length; i++) {
    const id = marbleId(map.id, i);
    if (found.has(id)) continue;
    const p = marblePosition(map, i)!;
    if (Math.hypot(p.x - x, p.y - y, p.z - z) <= MARBLE_PICK_RADIUS) out.push(id);
  }
  return out;
}

/** Only real marble ids (what comes back from storage is checked). */
export function isMarbleId(id: unknown): id is string {
  if (typeof id !== 'string') return false;
  const [mapId, index] = id.split(':');
  return Object.hasOwn(GOLDEN_MARBLES, mapId) && /^\d+$/.test(index ?? '') && Number(index) < GOLDEN_MARBLES[mapId as MapId].length;
}
