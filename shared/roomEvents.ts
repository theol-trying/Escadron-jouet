import { PLANE_SPEED_SCALE } from './constants';
import type { MapCollider, MapDefinition } from './maps/types';
import type { MapId } from './types';

/**
 * Room events, scheduled from the room clock (server `elapsedTime` = snapshot `mapEventTime`), so
 * the server and every client agree without extra messages:
 * - « Le chat traverse la pièce » — a giant cat walks along the map's catPath: a moving obstacle
 *   (capsule collider) that bumps and hurts planes, and swats at them with a paw now and then (left,
 *   then right: the paw is an obstacle too while it strikes);
 * - « Panne de courant » — the lights go out for a few seconds (visual only);
 * - and one event of its own in some rooms: the toilet flush that sucks planes toward the bowl
 *   (bathroom), a rain shower pressing them down (garden), bats flitting under the roof (attic), the
 *   family car driving into the garage and backing out (garage).
 * Nothing happens during the first period (the match is still settling).
 */
export const ROOM_EVENT_PERIOD = 70;
export const CAT_DURATION = 10;
export const BLACKOUT_DURATION = 7;
// Cat size in design units (scaled with the room)
export const CAT_RADIUS = 17;
export const CAT_HALF_LENGTH = 30;
export const CAT_DAMAGE = 14;
/** Paw swats: one every CAT_SWIPE_PERIOD seconds, each lasting CAT_SWIPE_DURATION */
export const CAT_SWIPE_PERIOD = 1.6;
export const CAT_SWIPE_DURATION = 0.6;
export const CAT_PAW_RADIUS = 8;
/** « Chat en folie » (règle du jour, shared/dayRules.ts): one crossing every CRAZY_CAT_PERIOD seconds. */
export const CRAZY_CAT_PERIOD = 17;

export type RoomEventKind = 'cat' | 'blackout' | 'flush' | 'rain' | 'bats' | 'car';

/** The event each room has of its own (rooms without one only get the cat and the blackout). */
export const ROOM_SPECIAL_EVENT: Partial<Record<MapId, RoomEventKind>> = {
  bathroom: 'flush',
  garden: 'rain',
  attic: 'bats',
  garage: 'car',
};

const EVENT_DURATION: Record<RoomEventKind, number> = {
  cat: CAT_DURATION,
  blackout: BLACKOUT_DURATION,
  flush: 9,
  rain: 16,
  bats: 12,
  car: 15,
};

export interface ActiveRoomEvent {
  kind: RoomEventKind;
  /** 0 → 1 over the event */
  progress: number;
  duration: number;
  /** « Chat en folie »: this crossing goes the other way along the cat path */
  reverse?: boolean;
}

/** Deterministic pseudo-random number in [0, 1) from an integer seed. */
export function hash01(n: number): number {
  const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function mapSeed(map: MapDefinition): number {
  let h = 0;
  for (let i = 0; i < map.id.length; i++) h = (h * 31 + map.id.charCodeAt(i)) % 997;
  return h;
}

export function getRoomEvent(map: MapDefinition, time: number): ActiveRoomEvent | null {
  // « Chat en folie » (règle du jour): the cat and nothing else, one crossing after the other, both ways
  if (map.crazyCat && map.catPath) {
    const n = Math.floor(time / CRAZY_CAT_PERIOD);
    if (time < 8) return null;
    const duration = CAT_DURATION;
    const start = n * CRAZY_CAT_PERIOD + 1 + hash01(n + mapSeed(map)) * (CRAZY_CAT_PERIOD - duration - 2);
    if (time < start || time > start + duration) return null;
    return { kind: 'cat', progress: (time - start) / duration, duration, reverse: n % 2 === 1 };
  }
  const w = Math.floor(time / ROOM_EVENT_PERIOD);
  if (w < 1) return null;
  const seed = w + mapSeed(map);
  const r = hash01(seed);
  const special = Object.hasOwn(ROOM_SPECIAL_EVENT, map.id) ? ROOM_SPECIAL_EVENT[map.id] : undefined;
  // A room with an event of its own gets it about half the time, then the cat, then the blackout
  const kind: RoomEventKind = special
    ? r < 0.5
      ? special
      : map.catPath && r < 0.8
        ? 'cat'
        : 'blackout'
    : map.catPath && r < 0.55
      ? 'cat'
      : 'blackout';
  const duration = EVENT_DURATION[kind];
  const start = w * ROOM_EVENT_PERIOD + 15 + hash01(seed * 7.3) * (ROOM_EVENT_PERIOD - duration - 20);
  if (time < start || time > start + duration) return null;
  return { kind, progress: (time - start) / duration, duration };
}

export interface CatPose {
  x: number;
  y: number;
  z: number;
  /** Heading (radians around Y, 0 = facing -Z) */
  yaw: number;
  /** 0..1 grow at the start / shrink at the end (it sneaks in and out) */
  presence: number;
  progress: number;
}

export function getCatPose(map: MapDefinition, time: number): CatPose | null {
  const ev = getRoomEvent(map, time);
  const path = map.catPath;
  if (!ev || ev.kind !== 'cat' || !path) return null;
  const t = ev.progress;
  // « Chat en folie »: every other crossing comes back from the far end
  const ax = ev.reverse ? path.bx : path.ax;
  const az = ev.reverse ? path.bz : path.az;
  const bx = ev.reverse ? path.ax : path.bx;
  const bz = ev.reverse ? path.az : path.bz;
  const x = ax + (bx - ax) * t;
  const z = az + (bz - az) * t;
  const yaw = Math.atan2(-(bx - ax), -(bz - az));
  const presence = Math.min(1, t / 0.08, (1 - t) / 0.08);
  return { x, y: path.y, z, yaw, presence, progress: t };
}

export interface CatPaw {
  /** Paw position in the room (gameplay units) */
  x: number;
  y: number;
  z: number;
  /** Same, in the cat's own frame (design units: +X its right, +Y up, -Z ahead) */
  local: { x: number; y: number; z: number };
  side: 1 | -1;
  /** 0 → 1 over the swat */
  phase: number;
  /** True while the paw strikes (it is an obstacle) */
  striking: boolean;
}

/**
 * The cat swats at the planes (« tente d'attraper les avions avec la patte »): every 1.6 s a front
 * paw rises up and forward in front of its head, sweeps across and comes back down, alternately the
 * left and the right one. Same clock everywhere, like the cat itself.
 */
export function getCatPaw(map: MapDefinition, time: number): CatPaw | null {
  const ev = getRoomEvent(map, time);
  const pose = getCatPose(map, time);
  if (!ev || !pose || pose.presence < 0.9) return null;
  const elapsed = ev.progress * ev.duration;
  const n = Math.floor(elapsed / CAT_SWIPE_PERIOD);
  const inSwipe = elapsed - n * CAT_SWIPE_PERIOD;
  if (n < 1 || inSwipe > CAT_SWIPE_DURATION) return null;
  const phase = inSwipe / CAT_SWIPE_DURATION;
  const side: 1 | -1 = n % 2 === 1 ? 1 : -1;
  const lift = Math.sin(phase * Math.PI);
  const local = {
    x: side * (14 + 22 * lift - 34 * phase * phase),
    y: 10 + 64 * lift,
    z: -30 - 24 * lift,
  };
  const s = map.arenaScale ?? 1;
  const c = Math.cos(pose.yaw);
  const sn = Math.sin(pose.yaw);
  return {
    x: pose.x + (local.x * c + local.z * sn) * s,
    y: pose.y + local.y * s,
    z: pose.z + (-local.x * sn + local.z * c) * s,
    local,
    side,
    phase,
    striking: phase > 0.1 && phase < 0.9,
  };
}

// ── Events of their own ─────────────────────────────────────────────────────────────────────────

/** 0 → 1 → 0 over an event: rises during the first « edge » of it, fades during the last. */
export function eventEnvelope(progress: number, edge = 0.12): number {
  const u = Math.max(0, Math.min(1, progress / edge, (1 - progress) / edge));
  return u * u * (3 - 2 * u);
}

/** Toilet flush (bathroom): where the bowl is (design units) and how hard it sucks. */
export const FLUSH_CENTER = { x: 210, y: 34, z: 85 } as const;
export const FLUSH_RADIUS = 125;
/** Pull at the bowl, in design speed units per second (scaled like the planes) */
export const FLUSH_PULL = 30;
/** Rain shower (garden): planes pressed down, a little wind along +X (design speed units / s) */
export const RAIN_PRESS = 9;
export const RAIN_WIND = 5;

/**
 * Extra drift of the current room event at a point, in gameplay units per second (null if none):
 * the flush sucks toward the bowl (and swirls around it), the rain presses planes down.
 */
export function getEventPush(
  map: MapDefinition,
  time: number,
  x: number,
  y: number,
  z: number
): { x: number; y: number; z: number } | null {
  const ev = getRoomEvent(map, time);
  if (!ev || (ev.kind !== 'flush' && ev.kind !== 'rain')) return null;
  const env = eventEnvelope(ev.progress);
  if (env <= 0) return null;
  const s = map.arenaScale ?? 1;
  if (ev.kind === 'rain') {
    return { x: RAIN_WIND * PLANE_SPEED_SCALE * env, y: -RAIN_PRESS * PLANE_SPEED_SCALE * env, z: 0 };
  }
  const dx = FLUSH_CENTER.x * s - x;
  const dy = FLUSH_CENTER.y * s - y;
  const dz = FLUSH_CENTER.z * s - z;
  const d = Math.hypot(dx, dy, dz);
  const range = FLUSH_RADIUS * s;
  if (d >= range || d < 1e-6) return null;
  const pull = FLUSH_PULL * PLANE_SPEED_SCALE * env * (1 - d / range);
  // Toward the bowl, plus a swirl around it (counter-clockwise seen from above)
  const h = Math.hypot(dx, dz) || 1;
  const swirl = 0.55 * pull;
  return {
    x: (dx / d) * pull + (-dz / h) * swirl,
    y: (dy / d) * pull,
    z: (dz / d) * pull + (dx / h) * swirl,
  };
}

/** Attic bats: how many, their size (design units) and their bite. */
export const BAT_COUNT = 7;
export const BAT_RADIUS = 6;
export const BAT_DAMAGE = 6;
/** Where they come out of (and go back to): the gable vent at the left end of the attic */
export const BAT_ROOST = { x: -238, y: 178, z: 0 } as const;

export interface BatPose {
  x: number;
  y: number;
  z: number;
  /** Heading (radians around Y, 0 = facing -Z) */
  yaw: number;
}

function batPath(i: number, e: number): { x: number; y: number; z: number } {
  const k = 0.8 + 0.4 * hash01(i * 3.1 + 1);
  return {
    x: 165 * Math.sin(0.36 * k * e + hash01(i * 5.7 + 2) * 6.28),
    y: 128 + 26 * Math.sin(1.25 * k * e + hash01(i * 2.3 + 3) * 6.28),
    z: 78 * Math.sin(0.62 * k * e + hash01(i * 9.1 + 4) * 6.28),
  };
}

/**
 * The bats (attic): they pour out of the gable vent, flit around under the roof on their own
 * looping paths, and go back in at the end. Same clock everywhere; gameplay units.
 */
export function getBats(map: MapDefinition, time: number): BatPose[] {
  const ev = getRoomEvent(map, time);
  if (!ev || ev.kind !== 'bats') return [];
  const s = map.arenaScale ?? 1;
  const e = ev.progress * ev.duration;
  const out: BatPose[] = [];
  for (let i = 0; i < BAT_COUNT; i++) {
    // Each one leaves a moment after the previous and goes home a moment before
    const lag = i * 0.012;
    const spread = eventEnvelope(Math.max(0, Math.min(1, (ev.progress - lag) / (1 - 2 * lag))), 0.14);
    const a = batPath(i, e);
    const b = batPath(i, e + 0.05);
    const at = (p: { x: number; y: number; z: number }) => ({
      x: (BAT_ROOST.x + (p.x - BAT_ROOST.x) * spread) * s,
      y: (BAT_ROOST.y + (p.y - BAT_ROOST.y) * spread) * s,
      z: (BAT_ROOST.z + (p.z - BAT_ROOST.z) * spread) * s,
    });
    const p0 = at(a);
    const p1 = at(b);
    const yaw = Math.atan2(-(p1.x - p0.x), -(p1.z - p0.z));
    out.push({ ...p0, yaw: Number.isFinite(yaw) ? yaw : 0 });
  }
  return out;
}

/** The car (garage): size of its hood and cabin (design units) and where its nose goes. */
export const CAR = {
  halfWidth: 86,
  hoodHeight: 88,
  hoodLength: 140,
  cabinHalfWidth: 78,
  cabinHeight: 142,
  cabinLength: 230,
  /** Nose position along Z: outside in the street, then parked */
  outZ: 215,
  parkedZ: -10,
  damage: 22,
} as const;

export interface CarPose {
  /** Z of the front bumper (gameplay units); the car goes toward -Z, centred on X = 0 */
  frontZ: number;
  /** -1 backing out, 0 parked, 1 driving in */
  moving: -1 | 0 | 1;
  /** Headlights on (and the engine running) */
  lights: boolean;
  progress: number;
}

const ease = (u: number) => u * u * (3 - 2 * u);

/**
 * The family car (garage): the overhead door rolls up, the car drives in nose first and parks
 * across the middle of the garage, then backs out into the street and the door comes back down.
 */
export function getCarPose(map: MapDefinition, time: number): CarPose | null {
  const ev = getRoomEvent(map, time);
  if (!ev || ev.kind !== 'car') return null;
  const s = map.arenaScale ?? 1;
  const p = ev.progress;
  let z: number = CAR.outZ;
  let moving: CarPose['moving'] = 0;
  if (p >= 0.12 && p < 0.34) {
    z = CAR.outZ + (CAR.parkedZ - CAR.outZ) * (1 - (1 - (p - 0.12) / 0.22) ** 2);
    moving = 1;
  } else if (p >= 0.34 && p < 0.7) {
    z = CAR.parkedZ;
  } else if (p >= 0.7 && p < 0.9) {
    z = CAR.parkedZ + (CAR.outZ - CAR.parkedZ) * ((p - 0.7) / 0.2) ** 2;
    moving = -1;
  }
  return { frontZ: z * s, moving, lights: p > 0.06 && p < 0.94, progress: p };
}

/** The garage door's own rhythm (seconds in the cycle → opening): half open, closed, wide open… */
export const GARAGE_DOOR_CYCLE = 64;
const DOOR_KEYS: Array<[number, number]> = [
  [0, 0.5],
  [22, 0.5],
  [25, 0.04],
  [36, 0.04],
  [40, 1],
  [54, 1],
  [57, 0.5],
  [64, 0.5],
];

/**
 * How far the garage's overhead door is up (0 closed, 0.5 half open, 1 fully up). It goes down and up
 * on its own every minute or so (the gusts through it follow), and rolls all the way up for the car.
 */
export function getGarageDoorOpening(map: MapDefinition, time: number): number {
  const c = ((time % GARAGE_DOOR_CYCLE) + GARAGE_DOOR_CYCLE) % GARAGE_DOOR_CYCLE;
  let base = 0.5;
  for (let i = 0; i < DOOR_KEYS.length - 1; i++) {
    const [t0, a] = DOOR_KEYS[i];
    const [t1, b] = DOOR_KEYS[i + 1];
    if (c >= t0 && c <= t1) {
      base = a + (b - a) * ease((c - t0) / (t1 - t0));
      break;
    }
  }
  const ev = getRoomEvent(map, time);
  if (!ev || ev.kind !== 'car') return base;
  const p = ev.progress;
  const up = p < 0.12 ? ease(p / 0.12) : p > 0.9 ? ease((1 - p) / 0.1) : 1;
  return base + (1 - base) * up;
}

/** Strength factor of a room's wind zones now: the garage gusts follow how far its door is open. */
export function getWindGate(map: MapDefinition, time: number): number {
  return map.id === 'garage' ? Math.min(1.6, 2 * getGarageDoorOpening(map, time)) : 1;
}

function carColliders(map: MapDefinition, time: number): MapCollider[] {
  const car = getCarPose(map, time);
  const s = map.arenaScale ?? 1;
  if (!car || car.frontZ >= 185 * s) return [];
  const f = car.frontZ;
  return [
    {
      id: 'event_car_hood',
      kind: 'box',
      tier: 'static',
      minX: -CAR.halfWidth * s,
      maxX: CAR.halfWidth * s,
      minY: 0,
      maxY: CAR.hoodHeight * s,
      minZ: f,
      maxZ: f + (CAR.hoodLength + CAR.cabinLength + 60) * s,
      damageOnHit: CAR.damage,
    },
    {
      id: 'event_car_cabin',
      kind: 'box',
      tier: 'static',
      minX: -CAR.cabinHalfWidth * s,
      maxX: CAR.cabinHalfWidth * s,
      minY: 0,
      maxY: CAR.cabinHeight * s,
      minZ: f + CAR.hoodLength * s,
      maxZ: f + (CAR.hoodLength + CAR.cabinLength) * s,
      damageOnHit: CAR.damage,
    },
  ];
}

/** Moving obstacles of the current room event (empty most of the time). */
export function getEventColliders(map: MapDefinition, time: number): MapCollider[] {
  const special = Object.hasOwn(ROOM_SPECIAL_EVENT, map.id) ? ROOM_SPECIAL_EVENT[map.id] : undefined;
  if (special === 'car') {
    const cols = carColliders(map, time);
    if (cols.length > 0) return cols;
  } else if (special === 'bats') {
    const bats = getBats(map, time);
    if (bats.length > 0) {
      const s = map.arenaScale ?? 1;
      return bats.map((b, i) => ({
        id: `event_bat_${i}`,
        kind: 'sphere' as const,
        tier: 'static' as const,
        x: b.x,
        y: b.y,
        z: b.z,
        radius: BAT_RADIUS * s,
        damageOnHit: BAT_DAMAGE,
      }));
    }
  }
  const pose = getCatPose(map, time);
  if (!pose || pose.presence < 0.5) return [];
  const s = map.arenaScale ?? 1;
  const dx = -Math.sin(pose.yaw);
  const dz = -Math.cos(pose.yaw);
  const half = CAT_HALF_LENGTH * s;
  const cy = pose.y + CAT_RADIUS * s * 1.15;
  const paw = getCatPaw(map, time);
  return [
    {
      id: 'event_cat',
      kind: 'capsule',
      tier: 'static',
      ax: pose.x - dx * half,
      ay: cy,
      az: pose.z - dz * half,
      bx: pose.x + dx * half,
      by: cy + 8 * s,
      bz: pose.z + dz * half,
      radius: CAT_RADIUS * s,
      damageOnHit: CAT_DAMAGE,
    },
    ...(paw?.striking
      ? [
          {
            id: 'event_cat_paw',
            kind: 'sphere' as const,
            tier: 'static' as const,
            x: paw.x,
            y: paw.y,
            z: paw.z,
            radius: CAT_PAW_RADIUS * s,
            damageOnHit: CAT_DAMAGE,
          },
        ]
      : []),
  ];
}
