import type { MapCollider, MapDefinition } from './types';

/**
 * Moving furniture of a room, computed from the room clock (same time on the server and on every
 * client, like the fan and the fridge): no network message needed.
 * - orbit: toys hanging from a ceiling mobile, turning around a vertical axis;
 * - loop: a toy train running on a closed track (polyline on the floor or on a shelf);
 * - swing: the seats of a swing set, swinging along Z under their top bar;
 * - toaster: toasts popping out of a toaster, flying up and falling back in.
 */
export interface OrbitMover {
  id: string;
  kind: 'orbit';
  cx: number;
  cy: number;
  cz: number;
  radius: number;
  arms: number;
  /** rad/s (positive = anticlockwise seen from above) */
  speed: number;
  /** Size of each hanging toy */
  bodyRadius: number;
  /** Height of the mobile's hook above the toys (for the strings drawn by the client) */
  hangLength: number;
  damage: number;
}

export interface LoopMover {
  id: string;
  kind: 'loop';
  /** Closed track, at height y */
  points: Array<{ x: number; z: number }>;
  y: number;
  /** Distance per second along the track */
  speed: number;
  cars: number;
  carLength: number;
  carRadius: number;
  gap: number;
  damage: number;
}

export interface SwingMover {
  id: string;
  kind: 'swing';
  /** Top bar (along X) the seats hang from */
  pivotY: number;
  pivotZ: number;
  /** X of each seat, and how far each one swings (radians) */
  seats: number[];
  amplitudes: number[];
  ropeLength: number;
  /** Seconds for a full swing (there and back) */
  period: number;
  seatHalfWidth: number;
  seatRadius: number;
  damage: number;
}

export interface ToasterMover {
  id: string;
  kind: 'toaster';
  /** Slots of the toaster (toast centre at rest, sticking out a little) */
  slots: Array<{ x: number; z: number }>;
  y: number;
  /** One pop every « period » seconds; each flight lasts « flight » seconds and climbs « height » */
  period: number;
  flight: number;
  height: number;
  toastRadius: number;
  damage: number;
  /** Collider of the toaster itself: no more toasts once it is broken */
  requires: string;
}

export type MapMover = OrbitMover | LoopMover | SwingMover | ToasterMover;

/** One moving piece: centre and heading (yaw around Y, 0 = facing -Z). */
export interface MoverPiece {
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** Swing angle of a seat (radians, toward +Z), spin of a flying toast */
  tilt?: number;
  /** A toast in the air (an obstacle); false while it sits in its slot */
  airborne?: boolean;
}

/** Swing angle of seat i at this moment (radians, positive toward +Z). */
export function swingAngle(m: SwingMover, i: number, time: number): number {
  return (m.amplitudes[i] ?? 0) * Math.sin((time * Math.PI * 2) / m.period + i * 1.7);
}

/** 0 → 1 over a toast's flight (null while it rests in the toaster). */
export function toastFlight(m: ToasterMover, slot: number, time: number): number | null {
  const local = (((time - slot * 0.09) % m.period) + m.period) % m.period;
  return local < m.flight ? local / m.flight : null;
}

/** True when a collider is gone: broken itself, or tied to a broken prop (the toaster's toasts). */
export function colliderGone(c: MapCollider, destroyed: ReadonlySet<string> | undefined): boolean {
  if (!destroyed || destroyed.size === 0) return false;
  return destroyed.has(c.id) || (c.requires !== undefined && destroyed.has(c.requires));
}

function trackLength(points: LoopMover['points']): number {
  let len = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    len += Math.hypot(b.x - a.x, b.z - a.z);
  }
  return len;
}

/** Point and heading at distance s along the closed track. */
function pointOnTrack(points: LoopMover['points'], s: number): { x: number; z: number; yaw: number } {
  const total = trackLength(points);
  let d = ((s % total) + total) % total;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const seg = Math.hypot(b.x - a.x, b.z - a.z);
    if (d <= seg || i === points.length - 1) {
      const k = seg > 0 ? Math.min(1, d / seg) : 0;
      return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, yaw: Math.atan2(-(b.x - a.x), -(b.z - a.z)) };
    }
    d -= seg;
  }
  return { x: points[0].x, z: points[0].z, yaw: 0 };
}

/** Where every piece of a mover is at this moment. */
export function moverPieces(m: MapMover, time: number): MoverPiece[] {
  const out: MoverPiece[] = [];
  if (m.kind === 'orbit') {
    for (let i = 0; i < m.arms; i++) {
      const a = m.speed * time + (i * Math.PI * 2) / m.arms;
      const x = m.cx + Math.cos(a) * m.radius;
      const z = m.cz + Math.sin(a) * m.radius;
      // Heading along the circle (direction of motion)
      const dx = -Math.sin(a) * Math.sign(m.speed || 1);
      const dz = Math.cos(a) * Math.sign(m.speed || 1);
      out.push({ x, y: m.cy, z, yaw: Math.atan2(-dx, -dz) });
    }
    return out;
  }
  if (m.kind === 'swing') {
    m.seats.forEach((x, i) => {
      const a = swingAngle(m, i, time);
      out.push({ x, y: m.pivotY - Math.cos(a) * m.ropeLength, z: m.pivotZ + Math.sin(a) * m.ropeLength, yaw: 0, tilt: a });
    });
    return out;
  }
  if (m.kind === 'toaster') {
    m.slots.forEach((slot, i) => {
      const u = toastFlight(m, i, time);
      const y = u === null ? m.y : m.y + 4 * m.height * u * (1 - u);
      out.push({ x: slot.x, y, z: slot.z, yaw: 0, tilt: u === null ? 0 : u * Math.PI * 3 * (i % 2 ? -1 : 1), airborne: u !== null && y > m.y + m.toastRadius * 1.3 });
    });
    return out;
  }
  const s0 = m.speed * time;
  for (let c = 0; c < m.cars; c++) {
    const p = pointOnTrack(m.points, s0 - c * (m.carLength + m.gap));
    out.push({ x: p.x, y: m.y, z: p.z, yaw: p.yaw });
  }
  return out;
}

/** Obstacles of the moving furniture right now (capsules), added to the room's fixed ones. */
export function getMoverColliders(map: MapDefinition, time: number): MapCollider[] {
  const movers = map.movers;
  if (!movers || movers.length === 0) return [];
  const out: MapCollider[] = [];
  for (const m of movers) {
    const pieces = moverPieces(m, time);
    if (m.kind === 'swing') {
      const half = m.seatHalfWidth - m.seatRadius;
      pieces.forEach((p, i) =>
        out.push({ id: `${m.id}_${i}`, kind: 'capsule', tier: 'static', ax: p.x - half, ay: p.y, az: p.z, bx: p.x + half, by: p.y, bz: p.z, radius: m.seatRadius, damageOnHit: m.damage })
      );
      continue;
    }
    if (m.kind === 'toaster') {
      pieces.forEach((p, i) => {
        if (p.airborne) out.push({ id: `${m.id}_${i}`, kind: 'sphere', tier: 'static', x: p.x, y: p.y, z: p.z, radius: m.toastRadius, damageOnHit: m.damage, requires: m.requires });
      });
      continue;
    }
    pieces.forEach((p, i) => {
      const half = m.kind === 'orbit' ? m.bodyRadius * 0.6 : m.carLength * 0.5 - m.carRadius;
      const r = m.kind === 'orbit' ? m.bodyRadius : m.carRadius;
      const cy = m.kind === 'orbit' ? p.y : p.y + m.carRadius;
      const dx = -Math.sin(p.yaw);
      const dz = -Math.cos(p.yaw);
      out.push({
        id: `${m.id}_${i}`,
        kind: 'capsule',
        tier: 'static',
        ax: p.x - dx * half,
        ay: cy,
        az: p.z - dz * half,
        bx: p.x + dx * half,
        by: cy,
        bz: p.z + dz * half,
        radius: r,
        damageOnHit: m.damage,
      });
    });
  }
  return out;
}

/**
 * Everything a mover can ever occupy (its whole path), as fixed obstacles: rings, zones and spawn
 * points must keep clear of it.
 */
export function moverSweepColliders(map: MapDefinition): MapCollider[] {
  const out: MapCollider[] = [];
  for (const m of map.movers ?? []) {
    if (m.kind === 'orbit') {
      for (let i = 0; i < 24; i++) {
        const a = (i * Math.PI * 2) / 24;
        out.push({
          id: `${m.id}_sweep_${i}`,
          kind: 'sphere',
          tier: 'static',
          x: m.cx + Math.cos(a) * m.radius,
          y: m.cy,
          z: m.cz + Math.sin(a) * m.radius,
          radius: m.bodyRadius,
        });
      }
    } else if (m.kind === 'swing') {
      m.seats.forEach((x, i) => {
        for (let k = 0; k <= 8; k++) {
          const a = (m.amplitudes[i] ?? 0) * (k / 4 - 1);
          out.push({ id: `${m.id}_sweep_${i}_${k}`, kind: 'sphere', tier: 'static', x, y: m.pivotY - Math.cos(a) * m.ropeLength, z: m.pivotZ + Math.sin(a) * m.ropeLength, radius: m.seatHalfWidth });
        }
      });
    } else if (m.kind === 'toaster') {
      m.slots.forEach((p, i) =>
        out.push({ id: `${m.id}_sweep_${i}`, kind: 'capsule', tier: 'static', ax: p.x, ay: m.y, az: p.z, bx: p.x, by: m.y + m.height, bz: p.z, radius: m.toastRadius })
      );
    } else {
      m.points.forEach((a, i) => {
        const b = m.points[(i + 1) % m.points.length];
        out.push({
          id: `${m.id}_sweep_${i}`,
          kind: 'capsule',
          tier: 'static',
          ax: a.x,
          ay: m.y + m.carRadius,
          az: a.z,
          bx: b.x,
          by: m.y + m.carRadius,
          bz: b.z,
          radius: m.carRadius,
        });
      });
    }
  }
  return out;
}

/** Mover in gameplay units (positions and sizes × s; a train keeps its lap time). */
export function scaleMover(m: MapMover, s: number): MapMover {
  if (m.kind === 'orbit') {
    return { ...m, cx: m.cx * s, cy: m.cy * s, cz: m.cz * s, radius: m.radius * s, bodyRadius: m.bodyRadius * s, hangLength: m.hangLength * s };
  }
  if (m.kind === 'swing') {
    return { ...m, pivotY: m.pivotY * s, pivotZ: m.pivotZ * s, seats: m.seats.map((x) => x * s), ropeLength: m.ropeLength * s, seatHalfWidth: m.seatHalfWidth * s, seatRadius: m.seatRadius * s };
  }
  if (m.kind === 'toaster') {
    return { ...m, slots: m.slots.map((p) => ({ x: p.x * s, z: p.z * s })), y: m.y * s, height: m.height * s, toastRadius: m.toastRadius * s };
  }
  return {
    ...m,
    points: m.points.map((p) => ({ x: p.x * s, z: p.z * s })),
    y: m.y * s,
    speed: m.speed * s,
    carLength: m.carLength * s,
    carRadius: m.carRadius * s,
    gap: m.gap * s,
  };
}
