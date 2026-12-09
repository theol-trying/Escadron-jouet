import type * as THREE from 'three';

/**
 * Detail of far planes: past LOD_FAR from the camera a plane is a few pixels wide, so its cartoon
 * outlines (one more mesh per part) are hidden and its parts stop casting sun shadows; they come
 * back under LOD_NEAR (the gap keeps a plane at the limit from flickering). Our own plane keeps
 * everything. Plane-scale distances: they do not follow the room size.
 */
export const LOD_FAR = 210;
export const LOD_NEAR = 185;

/** Far or near this frame, from last frame's state and the distance to the camera. */
export function nextLodFar(wasFar: boolean, distance: number): boolean {
  return wasFar ? distance > LOD_NEAR : distance > LOD_FAR;
}

export interface PlaneLodParts {
  outlines: THREE.Object3D[];
  casters: THREE.Mesh[];
  far: boolean;
}

/** The outlines and shadow casters of a plane's model (read once, when it is built). */
export function collectLodParts(root: THREE.Object3D): PlaneLodParts {
  const outlines: THREE.Object3D[] = [];
  const casters: THREE.Mesh[] = [];
  root.traverse((o) => {
    if (o.userData.isOutline) outlines.push(o);
    else if ((o as THREE.Mesh).isMesh && o.castShadow) casters.push(o as THREE.Mesh);
  });
  return { outlines, casters, far: false };
}

/** Switches the plane's detail when it crosses the limits (nothing to do otherwise). */
export function applyPlaneLod(parts: PlaneLodParts, distance: number): void {
  const far = nextLodFar(parts.far, distance);
  if (far === parts.far) return;
  parts.far = far;
  for (const o of parts.outlines) o.visible = !far;
  for (const m of parts.casters) m.castShadow = !far;
}
