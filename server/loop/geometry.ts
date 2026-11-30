import { resolveSphereVsCollider } from '../../shared/flightPhysics';
import type { MapCollider } from '../../shared/maps/types';

/** Small geometry helpers of the server simulation (hit tests, rounding for the network). */
export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

export function segmentIntersectsSphere(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  cx: number,
  cy: number,
  cz: number,
  r: number
): boolean {
  const abx = bx - ax;
  const aby = by - ay;
  const abz = bz - az;
  const lenSq = abx * abx + aby * aby + abz * abz;
  let t = 0;
  if (lenSq > 1e-6) {
    t = Math.max(0, Math.min(1, ((cx - ax) * abx + (cy - ay) * aby + (cz - az) * abz) / lenSq));
  }
  const px = ax + abx * t;
  const py = ay + aby * t;
  const pz = az + abz * t;
  const dx = px - cx;
  const dy = py - cy;
  const dz = pz - cz;
  return dx * dx + dy * dy + dz * dz <= r * r;
}

export function pointInsideCollider(
  x: number,
  y: number,
  z: number,
  col: MapCollider,
  elapsedTime = 0
): boolean {
  if (col.kind === 'box') {
    if (col.hinge) {
      return resolveSphereVsCollider(x, y, z, 0.5, col, elapsedTime) !== null;
    }
    return (
      x >= col.minX &&
      x <= col.maxX &&
      y >= col.minY &&
      y <= col.maxY &&
      z >= col.minZ &&
      z <= col.maxZ
    );
  }
  if (col.kind === 'sphere') {
    const dx = x - col.x;
    const dy = y - col.y;
    const dz = z - col.z;
    return dx * dx + dy * dy + dz * dz <= col.radius * col.radius;
  }
  const abx = col.bx - col.ax;
  const aby = col.by - col.ay;
  const abz = col.bz - col.az;
  const lenSq = abx * abx + aby * aby + abz * abz;
  const t =
    lenSq > 1e-6
      ? Math.max(0, Math.min(1, ((x - col.ax) * abx + (y - col.ay) * aby + (z - col.az) * abz) / lenSq))
      : 0;
  const dx = x - (col.ax + abx * t);
  const dy = y - (col.ay + aby * t);
  const dz = z - (col.az + abz * t);
  return dx * dx + dy * dy + dz * dz <= col.radius * col.radius;
}

/** Shortest distance² between segments p1→q1 and p2→q2 (closest points of two segments). */
function segmentSegmentDistSq(
  p1x: number, p1y: number, p1z: number, q1x: number, q1y: number, q1z: number,
  p2x: number, p2y: number, p2z: number, q2x: number, q2y: number, q2z: number
): number {
  const d1x = q1x - p1x, d1y = q1y - p1y, d1z = q1z - p1z;
  const d2x = q2x - p2x, d2y = q2y - p2y, d2z = q2z - p2z;
  const rx = p1x - p2x, ry = p1y - p2y, rz = p1z - p2z;
  const a = d1x * d1x + d1y * d1y + d1z * d1z;
  const e = d2x * d2x + d2y * d2y + d2z * d2z;
  const f = d2x * rx + d2y * ry + d2z * rz;
  let s = 0;
  let t = 0;
  if (a <= 1e-9 && e <= 1e-9) {
    s = 0;
    t = 0;
  } else if (a <= 1e-9) {
    t = Math.max(0, Math.min(1, f / e));
  } else {
    const c = d1x * rx + d1y * ry + d1z * rz;
    if (e <= 1e-9) {
      s = Math.max(0, Math.min(1, -c / a));
    } else {
      const b = d1x * d2x + d1y * d2y + d1z * d2z;
      const denom = a * e - b * b;
      s = denom > 1e-9 ? Math.max(0, Math.min(1, (b * f - c * e) / denom)) : 0;
      t = (b * s + f) / e;
      if (t < 0) {
        t = 0;
        s = Math.max(0, Math.min(1, -c / a));
      } else if (t > 1) {
        t = 1;
        s = Math.max(0, Math.min(1, (b - c) / a));
      }
    }
  }
  const dx = p1x + d1x * s - (p2x + d2x * t);
  const dy = p1y + d1y * s - (p2y + d2y * t);
  const dz = p1z + d1z * s - (p2z + d2z * t);
  return dx * dx + dy * dy + dz * dz;
}

/**
 * Does a pellet moving from a to b during this tick touch the collider anywhere on the way?
 * (Testing only where it lands lets fast pellets skip through thin beams, cords and moving toys.)
 */
export function segmentHitsCollider(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  col: MapCollider,
  elapsedTime = 0
): boolean {
  if (col.kind === 'sphere') return segmentIntersectsSphere(ax, ay, az, bx, by, bz, col.x, col.y, col.z, col.radius);
  if (col.kind === 'capsule') {
    return (
      segmentSegmentDistSq(ax, ay, az, bx, by, bz, col.ax, col.ay, col.az, col.bx, col.by, col.bz) <=
      col.radius * col.radius
    );
  }
  if (col.hinge) {
    // A swinging door: check points every 2 units along the way
    const len = Math.hypot(bx - ax, by - ay, bz - az);
    const steps = Math.max(1, Math.ceil(len / 2));
    for (let i = 1; i <= steps; i++) {
      const k = i / steps;
      if (pointInsideCollider(ax + (bx - ax) * k, ay + (by - ay) * k, az + (bz - az) * k, col, elapsedTime)) return true;
    }
    return false;
  }
  // Box: slab method
  let t0 = 0;
  let t1 = 1;
  const axes: Array<[number, number, number, number]> = [
    [ax, bx - ax, col.minX, col.maxX],
    [ay, by - ay, col.minY, col.maxY],
    [az, bz - az, col.minZ, col.maxZ],
  ];
  for (const [o, d, lo, hi] of axes) {
    if (Math.abs(d) < 1e-9) {
      if (o < lo || o > hi) return false;
      continue;
    }
    let tNear = (lo - o) / d;
    let tFar = (hi - o) / d;
    if (tNear > tFar) [tNear, tFar] = [tFar, tNear];
    t0 = Math.max(t0, tNear);
    t1 = Math.min(t1, tFar);
    if (t0 > t1) return false;
  }
  return true;
}
