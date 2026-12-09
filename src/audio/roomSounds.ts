import { getFanYawAtTime } from '../../shared/flightPhysics';
import { moverPieces, swingAngle } from '../../shared/maps/movers';
import type { MapCollider, MapDefinition } from '../../shared/maps/types';
import { FLUSH_CENTER, eventEnvelope, getBats, getCarPose, getCatPaw, getCatPose, getRoomEvent, getWindGate } from '../../shared/roomEvents';
import type { MapId } from '../../shared/types';

/**
 * What each room sounds like (pure data, no Web Audio here; played by roomSoundscape.ts):
 * - a background « bed » (indoor hush, garden breeze, attic wind, street behind the garage door…)
 *   and sparse random details (clock tick, birds, drips, creaks, passing cars, chimes);
 * - sound sources placed in the room (fridge hum, desk fan, stove, blender, steam, toilets,
 *   sprinkler, neon tubes, washing machine, the toy train, the purring cat…), loud or quiet as
 *   they act, heard from where they are.
 */
export type AmbienceBed = 'indoor' | 'garden' | 'attic' | 'bathroom' | 'garage';

export interface RoomAmbience {
  bed: AmbienceBed;
  /** Clock ticking once a second */
  tick: boolean;
  /** Random details, average number per minute */
  birds: number;
  drips: number;
  creaks: number;
  cars: number;
}

const AMBIENCES: Record<MapId, RoomAmbience> = {
  desk: { bed: 'indoor', tick: true, birds: 5, drips: 0, creaks: 0, cars: 0 },
  kitchen: { bed: 'indoor', tick: true, birds: 3, drips: 6, creaks: 0, cars: 0 },
  garden: { bed: 'garden', tick: false, birds: 22, drips: 0, creaks: 0, cars: 1 },
  attic: { bed: 'attic', tick: false, birds: 2, drips: 0, creaks: 9, cars: 0 },
  bedroom: { bed: 'indoor', tick: true, birds: 4, drips: 0, creaks: 1, cars: 0 },
  bathroom: { bed: 'bathroom', tick: false, birds: 0, drips: 14, creaks: 0, cars: 0 },
  garage: { bed: 'garage', tick: false, birds: 8, drips: 2, creaks: 0, cars: 4 },
  living_room: { bed: 'indoor', tick: true, birds: 4, drips: 0, creaks: 1, cars: 1 },
};

export function roomAmbience(mapId: MapId): RoomAmbience {
  return AMBIENCES[mapId] ?? AMBIENCES.desk;
}

export type EmitterKind =
  | 'fridge'
  | 'fan'
  | 'stove'
  | 'blender'
  | 'radiator'
  | 'steam'
  | 'toilet'
  | 'washer'
  | 'sprinkler'
  | 'neon'
  | 'gust'
  | 'train'
  | 'purr'
  | 'flush'
  | 'rain'
  | 'bats'
  | 'car'
  | 'swing'
  | 'toaster'
  | 'hearth'
  | 'tv';

/** A sound source in the room at this moment (gameplay units). */
export interface RoomEmitter {
  id: string;
  kind: EmitterKind;
  x: number;
  y: number;
  z: number;
  /** 0..1 how loud it is now (a gust coming and going, the cat walking in…) */
  level: number;
  /** Speed-like value for rhythmic sources (train chug rate per second, sprinkler sweep 0..1) */
  rate: number;
}

function center(c: MapCollider): { x: number; y: number; z: number } {
  if (c.kind === 'box') return { x: (c.minX + c.maxX) / 2, y: (c.minY + c.maxY) / 2, z: (c.minZ + c.maxZ) / 2 };
  if (c.kind === 'sphere') return { x: c.x, y: c.y, z: c.z };
  return { x: (c.ax + c.bx) / 2, y: (c.ay + c.by) / 2, z: (c.az + c.bz) / 2 };
}

/** Fixed sources tied to a piece of furniture (by collider id). */
const FIXED: Array<{ map: MapId; collider: string; kind: EmitterKind; id: string }> = [
  { map: 'kitchen', collider: 'fridge_body', kind: 'fridge', id: 'fridge' },
  { map: 'bathroom', collider: 'washer', kind: 'washer', id: 'washer' },
  { map: 'garage', collider: 'neon_left', kind: 'neon', id: 'neon_left' },
  { map: 'garage', collider: 'neon_right', kind: 'neon', id: 'neon_right' },
  { map: 'garage', collider: 'freezer', kind: 'fridge', id: 'freezer' },
  { map: 'living_room', collider: 'tv_screen', kind: 'tv', id: 'tv' },
];

/** Every sound source of a room at `time` (room clock), in gameplay units. */
export function roomEmitters(map: MapDefinition, time: number): RoomEmitter[] {
  const out: RoomEmitter[] = [];
  for (const f of FIXED) {
    if (f.map !== map.id) continue;
    const c = map.colliders.find((col) => col.id === f.collider);
    if (c) out.push({ id: f.id, kind: f.kind, ...center(c), level: 1, rate: 0 });
  }
  for (const u of map.updraftZones) {
    // The warm air of the fireplace: the fire itself is the sound (hazard below)
    if (u.id.includes('fireplace')) continue;
    const kind: EmitterKind = u.id.includes('steam') ? 'steam' : u.id.includes('radiator') ? 'radiator' : 'stove';
    out.push({ id: u.id, kind, x: u.x, y: u.y, z: u.z, level: 1, rate: 0 });
  }
  for (const h of map.hazardZones) {
    if (h.id.includes('toilet')) out.push({ id: h.id, kind: 'toilet', x: h.x, y: h.y, z: h.z, level: 1, rate: 0 });
    else if (h.id.includes('blender')) out.push({ id: h.id, kind: 'blender', x: h.x, y: h.y + h.height / 2, z: h.z, level: 1, rate: 0 });
    else if (h.id.includes('fire')) out.push({ id: h.id, kind: 'hearth', x: h.x, y: h.y + h.height / 2, z: h.z, level: 1, rate: 0 });
  }
  map.windZones.forEach((w, i) => {
    if (w.continuousSpin) {
      // Lawn sprinkler: one source (two arms), « rate » = where the jet points (for the swish)
      if (i > 0 && map.windZones[0]?.continuousSpin) return;
      const yaw = getFanYawAtTime(w.baseYaw, w.sweepAmplitude, w.sweepSpeed, time, true);
      out.push({ id: 'sprinkler', kind: 'sprinkler', x: w.originX, y: w.originY, z: w.originZ, level: 1, rate: (yaw / Math.PI) % 1 });
    } else if (map.id === 'desk') {
      out.push({ id: `fan_${i}`, kind: 'fan', x: w.originX, y: w.originY, z: w.originZ, level: 1, rate: 0 });
    } else {
      // Gusts through a window or a door: they come and go
      // (the garage's follow its door: none when it is closed)
      const gust = (0.35 + 0.65 * Math.max(0, Math.sin(time * 0.45 + i * 1.7)) ** 2) * Math.min(1.3, getWindGate(map, time));
      out.push({ id: `gust_${i}`, kind: 'gust', x: w.originX, y: w.originY, z: w.originZ, level: gust, rate: 0 });
    }
  });
  for (const m of map.movers ?? []) {
    if (m.kind === 'swing') {
      // « rate » flips at each end of the swing (a creak there)
      const a = swingAngle(m, 0, time);
      const b = swingAngle(m, 0, time + 0.05);
      out.push({ id: m.id, kind: 'swing', x: m.seats[0], y: m.pivotY, z: m.pivotZ, level: 1, rate: b > a ? 1 : -1 });
      continue;
    }
    if (m.kind === 'toaster') {
      // « rate » counts the pops (a spring and a ding each time)
      out.push({ id: m.id, kind: 'toaster', x: m.slots[0].x, y: m.y, z: m.slots[0].z, level: 1, rate: Math.floor(time / m.period) });
      continue;
    }
    if (m.kind !== 'loop') continue;
    const engine = moverPieces(m, time)[0];
    const s = map.arenaScale ?? 1;
    // Chugs per second follow the train's speed (two puffs per car length travelled)
    out.push({ id: m.id, kind: 'train', x: engine.x, y: engine.y + 10 * s, z: engine.z, level: 1, rate: (m.speed / m.carLength) * 2 });
  }
  // The room's own event: flush, rain, bats, car
  const ev = getRoomEvent(map, time);
  const sc = map.arenaScale ?? 1;
  if (ev?.kind === 'flush' || ev?.kind === 'rain') {
    const env = eventEnvelope(ev.progress);
    if (ev.kind === 'flush') {
      out.push({ id: 'flush', kind: 'flush', x: FLUSH_CENTER.x * sc, y: FLUSH_CENTER.y * sc, z: FLUSH_CENTER.z * sc, level: env, rate: 0 });
    } else {
      out.push({ id: 'rain', kind: 'rain', x: 0, y: map.hardBounds.maxY * 0.6, z: 0, level: env, rate: 0 });
    }
  } else if (ev?.kind === 'bats') {
    const bats = getBats(map, time);
    if (bats.length > 0) {
      const c = bats.reduce((a, b) => ({ x: a.x + b.x / bats.length, y: a.y + b.y / bats.length, z: a.z + b.z / bats.length }), { x: 0, y: 0, z: 0 });
      out.push({ id: 'bats', kind: 'bats', ...c, level: eventEnvelope(ev.progress, 0.08), rate: 1 });
    }
  } else if (ev?.kind === 'car') {
    const car = getCarPose(map, time);
    if (car?.lights) {
      out.push({ id: 'car', kind: 'car', x: 0, y: 50 * sc, z: Math.min(car.frontZ, 190 * sc), level: 1, rate: Math.abs(car.moving) });
    }
  }
  const cat = getCatPose(map, time);
  if (cat && cat.presence > 0.05) {
    const s = map.arenaScale ?? 1;
    out.push({ id: 'cat', kind: 'purr', x: cat.x, y: cat.y + 40 * s, z: cat.z, level: cat.presence, rate: getCatPaw(map, time) ? 1 : 0 });
  }
  return out;
}

/** Where the mobile's toys hang (for its chimes), if the room has one. */
export function mobileChimeSpot(map: MapDefinition): { x: number; y: number; z: number } | null {
  const orbit = (map.movers ?? []).find((m) => m.kind === 'orbit');
  return orbit && orbit.kind === 'orbit' ? { x: orbit.cx, y: orbit.cy, z: orbit.cz } : null;
}
