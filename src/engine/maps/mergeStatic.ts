import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { MapSceneHandles } from './types';

/**
 * The furniture of a room drawn in a handful of draw calls instead of one per box, sphere and beam
 * (the bedroom and the living room had over 250 meshes, 190 of them drawn again in the shadow map).
 *
 * The fixed pieces placed straight in the room (children of its root group) are merged by material
 * (their cartoon outlines too, by outline material). Left alone: anything the room's animation moves,
 * hides or shows (found by running it at a spread of times, and with the power cut), destructible
 * props and other groups, see-through materials, mirrored pieces and pieces marked `keepSeparate`.
 *
 * The camera still collides with the original pieces: they leave the scene but stay in the list of
 * camera colliders, frozen where they were (they never move).
 */

/** Times at which the room animation is run to find what moves (seconds of the room clock) */
const PROBE_TIMES = [0.7, 2.3, 4.1, 6.9, 11.3, 17.7, 23.9, 31.1, 42.5, 58.3, 77.7, 96.1, 121.9, 150.3, 187.7, 233.1, 288.9, 359.3];

const MAIN_ATTRS = ['position', 'normal', 'uv'] as const;

interface Piece {
  mesh: THREE.Mesh;
  outlines: THREE.Mesh[];
}

const isMergeableMesh = (o: THREE.Object3D, rings: Set<THREE.Object3D>): o is THREE.Mesh => {
  const mesh = o as THREE.Mesh;
  if (!mesh.isMesh || (mesh as THREE.InstancedMesh).isInstancedMesh || (mesh as THREE.SkinnedMesh).isSkinnedMesh) return false;
  if (rings.has(mesh) || mesh.userData.keepSeparate || !mesh.visible || !mesh.frustumCulled) return false;
  if (mesh.renderOrder !== 0 || mesh.layers.mask !== 1) return false;
  const m = mesh.material;
  if (!m || Array.isArray(m) || m.transparent || m.opacity < 1) return false;
  const g = mesh.geometry;
  // (a box's six face groups only matter with one material per face: not the case here)
  if (!g || Object.keys(g.morphAttributes).length > 0 || !g.getAttribute('position')) return false;
  if (g.drawRange.start !== 0 || g.drawRange.count !== Infinity) return false;
  // Only cartoon outlines as children (they are merged with their piece)
  return mesh.children.every((c) => (c as THREE.Mesh).isMesh && c.userData.isOutline && c.children.length === 0 && c.visible);
};

const stateOf = (o: THREE.Object3D): number[] => [...o.matrixWorld.elements, o.visible ? 1 : 0];

const sameState = (a: number[], b: number[]) => {
  for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > 1e-4) return false;
  return true;
};

/** Pieces the room animation moves, hides or shows (run at many times, and with the power cut). */
function findMoving(root: THREE.Object3D, handles: MapSceneHandles, candidates: Piece[]): Set<THREE.Mesh> {
  const watched = candidates.flatMap((p) => [p.mesh, ...p.outlines]);
  root.updateMatrixWorld(true);
  const base = new Map(watched.map((o) => [o, stateOf(o)]));
  const moving = new Set<THREE.Mesh>();
  const check = () => {
    root.updateMatrixWorld(true);
    for (const p of candidates) {
      if (moving.has(p.mesh)) continue;
      if ([p.mesh, ...p.outlines].some((o) => !sameState(base.get(o)!, stateOf(o)))) moving.add(p.mesh);
    }
  };
  for (const t of PROBE_TIMES) {
    handles.updateAnimations(t, 1 / 60);
    check();
  }
  if (handles.setPower) {
    handles.setPower(0);
    handles.updateAnimations(PROBE_TIMES[3], 1 / 60);
    check();
    handles.setPower(1);
  }
  handles.updateAnimations(0, 1 / 60);
  root.updateMatrixWorld(true);
  return moving;
}

/** The piece's geometry in room coordinates, with only the given attributes. */
function bakedGeometry(src: THREE.BufferGeometry, matrix: THREE.Matrix4, attrs: readonly string[], outlineNormals: boolean): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  for (const name of attrs) g.setAttribute(name, src.getAttribute(name).clone());
  if (outlineNormals) g.setAttribute('outlineNormal', src.getAttribute('outlineNormal').clone());
  if (src.index) g.setIndex(src.index.clone());
  g.applyMatrix4(matrix);
  if (outlineNormals) {
    const n = g.getAttribute('outlineNormal') as THREE.BufferAttribute;
    n.applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(matrix));
    const v = new THREE.Vector3();
    for (let i = 0; i < n.count; i++) {
      v.fromBufferAttribute(n, i).normalize();
      n.setXYZ(i, v.x, v.y, v.z);
    }
  }
  return g;
}

/** Merges the fixed pieces of a built room. Returns how many meshes were replaced, and by how many. */
export function mergeStaticRoom(handles: MapSceneHandles): { removed: number; added: number } {
  const root = handles.root;
  if (!root) return { removed: 0, added: 0 };
  const rings = new Set<THREE.Object3D>(handles.powerUpZoneRings);
  const candidates: Piece[] = [];
  for (const child of root.children) {
    if (!isMergeableMesh(child, rings)) continue;
    candidates.push({ mesh: child, outlines: child.children as THREE.Mesh[] });
  }
  if (candidates.length < 2) return { removed: 0, added: 0 };
  const moving = findMoving(root, handles, candidates);

  // Groups: same material, same shadows, same attributes (and both indexed or not)
  const groups = new Map<string, Piece[]>();
  for (const p of candidates) {
    if (moving.has(p.mesh)) continue;
    p.mesh.updateMatrix();
    if (p.mesh.matrix.determinant() <= 0) continue; // mirrored: its faces would turn inside out
    const g = p.mesh.geometry;
    const attrs = MAIN_ATTRS.filter((a) => g.getAttribute(a)).join(',');
    const key = [(p.mesh.material as THREE.Material).uuid, p.mesh.castShadow, p.mesh.receiveShadow, attrs, !!g.index].join('|');
    const list = groups.get(key);
    if (list) list.push(p);
    else groups.set(key, [p]);
  }

  const made: THREE.BufferGeometry[] = [];
  let removed = 0;
  let added = 0;
  for (const pieces of groups.values()) {
    if (pieces.length < 2) continue;
    const first = pieces[0].mesh;
    const attrs = MAIN_ATTRS.filter((a) => first.geometry.getAttribute(a));
    const parts = pieces.map((p) => bakedGeometry(p.mesh.geometry, p.mesh.matrix, attrs, false));
    const merged = mergeGeometries(parts, false);
    parts.forEach((g) => g.dispose());
    if (!merged) continue;
    made.push(merged);
    const mesh = new THREE.Mesh(merged, first.material);
    mesh.castShadow = first.castShadow;
    mesh.receiveShadow = first.receiveShadow;
    mesh.userData.mergedRoom = true;
    root.add(mesh);
    added++;

    // Their outlines, merged by outline material (the room outlines still follow the quality setting)
    const outlineGroups = new Map<THREE.Material, { geo: THREE.BufferGeometry; matrix: THREE.Matrix4 }[]>();
    for (const p of pieces) {
      for (const o of p.outlines) {
        const om = o.material as THREE.Material;
        const src = o.geometry;
        if (!src.getAttribute('outlineNormal')) continue;
        const list = outlineGroups.get(om) ?? [];
        o.updateMatrix();
        list.push({ geo: src, matrix: p.mesh.matrix.clone().multiply(o.matrix) });
        outlineGroups.set(om, list);
      }
    }
    for (const [om, list] of outlineGroups) {
      const indexed = list.filter((x) => !!x.geo.index);
      const plain = list.filter((x) => !x.geo.index);
      for (const set of [indexed, plain]) {
        if (set.length === 0) continue;
        const oparts = set.map((x) => bakedGeometry(x.geo, x.matrix, ['position'], true));
        const omerged = mergeGeometries(oparts, false);
        oparts.forEach((g) => g.dispose());
        if (!omerged) continue;
        made.push(omerged);
        const outline = new THREE.Mesh(omerged, om);
        outline.castShadow = false;
        outline.receiveShadow = false;
        outline.userData.isOutline = true;
        root.add(outline);
        added++;
      }
    }

    // The originals leave the scene (still camera colliders, frozen in place)
    for (const p of pieces) {
      p.mesh.updateMatrixWorld(true);
      root.remove(p.mesh);
      removed++;
    }
  }

  if (made.length > 0) {
    const dispose = handles.dispose;
    handles.dispose = () => {
      dispose();
      for (const g of made) g.dispose();
    };
  }
  return { removed, added };
}
