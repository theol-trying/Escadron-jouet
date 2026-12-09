import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createCelMaterial } from './toonMaterials';

/**
 * « Chute en vrille »: a plane shot down no longer vanishes at once. Its grey wreck spins down,
 * smoking, lands on whatever is below in a burst of confetti and stays there until the round ends.
 * A wreck is the plane's shape merged into one grey mesh and one outline (two draw calls).
 */

const GRAVITY = 320;
const MAX_WRECKS = 10;
const MAX_FALL_S = 2.6;

interface Wreck {
  obj: THREE.Group;
  geos: THREE.BufferGeometry[];
  vel: THREE.Vector3;
  spin: number;
  falling: boolean;
  age: number;
  smokeIn: number;
  colors: number[];
  /** Ground height under the wreck */
  ground: number;
}

const greyMat = createCelMaterial(0x6b7280);

/** All visible meshes of `root` (outlines apart), in root coordinates, as non-indexed position + normal. */
function mergedShape(root: THREE.Object3D): { body: THREE.BufferGeometry | null; outline: THREE.BufferGeometry | null; outlineMat: THREE.Material | null } {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const body: THREE.BufferGeometry[] = [];
  const outline: THREE.BufferGeometry[] = [];
  let outlineMat: THREE.Material | null = null;
  const visit = (o: THREE.Object3D) => {
    if (!o.visible) return;
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh && !Array.isArray(mesh.material) && !(mesh.material as THREE.Material).transparent) {
      const src = mesh.geometry;
      const m = new THREE.Matrix4().multiplyMatrices(inv, mesh.matrixWorld);
      const outlined = !!mesh.userData.isOutline;
      if (outlined && !src.getAttribute('outlineNormal')) {
        // (no outline data: skip)
      } else {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', src.getAttribute('position').clone());
        if (outlined) g.setAttribute('outlineNormal', src.getAttribute('outlineNormal').clone());
        else if (src.getAttribute('normal')) g.setAttribute('normal', src.getAttribute('normal').clone());
        if (src.index) g.setIndex(src.index.clone());
        const flat = g.index ? g.toNonIndexed() : g;
        if (flat !== g) g.dispose();
        if (!outlined && !flat.getAttribute('normal')) flat.computeVertexNormals();
        flat.applyMatrix4(m);
        if (outlined) {
          (flat.getAttribute('outlineNormal') as THREE.BufferAttribute).applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(m));
          outline.push(flat);
          outlineMat ??= mesh.material as THREE.Material;
        } else {
          body.push(flat);
        }
      }
    }
    for (const c of o.children) visit(c);
  };
  visit(root);
  const b = body.length ? mergeGeometries(body, false) : null;
  const ol = outline.length ? mergeGeometries(outline, false) : null;
  body.forEach((g) => g.dispose());
  outline.forEach((g) => g.dispose());
  return { body: b, outline: ol, outlineMat };
}

export class Wrecks {
  private readonly items: Wreck[] = [];
  private readonly raycaster = new THREE.Raycaster();
  private readonly _down = new THREE.Vector3(0, -1, 0);
  private readonly _axis = new THREE.Vector3();
  private readonly _q = new THREE.Quaternion();

  constructor(
    private readonly scene: THREE.Scene,
    /** A puff of smoke behind a falling wreck */
    private readonly puff: (x: number, y: number, z: number) => void,
    /** The wreck hits the ground */
    private readonly onLand: (x: number, y: number, z: number, colors: number[]) => void
  ) {}

  /**
   * A plane just went down: its wreck starts from the plane's pose and speed. `colliders` are the
   * room's solid pieces (the wreck lands on the furniture below), `floorY` the floor height (0 in every room).
   */
  public spawn(
    planeRoot: THREE.Object3D,
    velocity: THREE.Vector3,
    colors: number[],
    colliders: THREE.Object3D[],
    floorY: number
  ): void {
    const shape = mergedShape(planeRoot);
    if (!shape.body) return;
    const obj = new THREE.Group();
    const geos: THREE.BufferGeometry[] = [shape.body];
    const body = new THREE.Mesh(shape.body, greyMat);
    body.castShadow = true;
    obj.add(body);
    if (shape.outline && shape.outlineMat) {
      const line = new THREE.Mesh(shape.outline, shape.outlineMat);
      line.userData.isOutline = true;
      obj.add(line);
      geos.push(shape.outline);
    }
    obj.position.copy(planeRoot.getWorldPosition(new THREE.Vector3()));
    obj.quaternion.copy(planeRoot.getWorldQuaternion(new THREE.Quaternion()));
    obj.scale.copy(planeRoot.getWorldScale(new THREE.Vector3()));
    this.scene.add(obj);

    // Ground below: the first solid piece under the plane, else the floor
    this.raycaster.set(obj.position, this._down);
    this.raycaster.far = 2000;
    const hit = this.raycaster.intersectObjects(colliders, false).find((h) => h.object.visible);
    const ground = hit ? Math.max(floorY, hit.point.y) : floorY;

    if (this.items.length >= MAX_WRECKS) this.remove(0);
    this.items.push({
      obj,
      geos,
      vel: velocity.clone().multiplyScalar(0.55),
      spin: (Math.random() < 0.5 ? -1 : 1) * (7 + Math.random() * 4),
      falling: true,
      age: 0,
      smokeIn: 0,
      colors,
      ground,
    });
  }

  public update(dt: number): void {
    for (const w of this.items) {
      if (!w.falling) continue;
      w.age += dt;
      w.vel.y -= GRAVITY * dt;
      w.vel.x *= Math.exp(-dt * 0.8);
      w.vel.z *= Math.exp(-dt * 0.8);
      w.obj.position.addScaledVector(w.vel, dt);
      // Spinning around its own nose, the nose dropping
      this._axis.set(0, 0, -1).applyQuaternion(w.obj.quaternion);
      w.obj.quaternion.premultiply(this._q.setFromAxisAngle(this._axis, w.spin * dt));
      this._axis.set(1, 0, 0).applyQuaternion(w.obj.quaternion);
      w.obj.quaternion.premultiply(this._q.setFromAxisAngle(this._axis, -1.4 * dt));
      w.smokeIn -= dt;
      if (w.smokeIn <= 0) {
        w.smokeIn = 0.05;
        this.puff(w.obj.position.x, w.obj.position.y, w.obj.position.z);
      }
      // Landed (or fell too long: somewhere out of the room)
      if (w.obj.position.y <= w.ground + 1.5 || w.age > MAX_FALL_S) {
        w.falling = false;
        w.obj.position.y = Math.max(w.ground + 1.5, Math.min(w.obj.position.y, w.ground + 1.5));
        this.onLand(w.obj.position.x, w.obj.position.y, w.obj.position.z, w.colors);
        // Lies down, a little tilted
        const yaw = Math.atan2(w.vel.x, w.vel.z);
        w.obj.quaternion.setFromEuler(new THREE.Euler(0.25 * (Math.random() - 0.5), yaw, (Math.random() < 0.5 ? -1 : 1) * (0.35 + Math.random() * 0.4)));
        w.obj.traverse((o) => (o.castShadow = false));
      }
    }
  }

  private remove(i: number): void {
    const w = this.items[i];
    this.scene.remove(w.obj);
    w.geos.forEach((g) => g.dispose());
    this.items.splice(i, 1);
  }

  /** New round: the floor is cleared. */
  public clear(): void {
    while (this.items.length) this.remove(0);
  }

  public dispose(): void {
    this.clear();
  }
}
