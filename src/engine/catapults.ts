import * as THREE from 'three';
import { createCelMaterial } from './toonMaterials';

/**
 * « Départ en catapulte »: during the countdown every plane waits on a toy slingshot, its rubber
 * band hooked under the tail. At « Partez ! » the band snaps forward (boing) and the slingshot
 * drops away.
 */

interface Sling {
  group: THREE.Group;
  band: THREE.Mesh;
  /** Where the band is hooked (on the plane), and the two prongs it is tied to (in the group) */
  prongs: [THREE.Vector3, THREE.Vector3];
  hook: THREE.Vector3;
  /** Seconds since the launch (-1 = still waiting) */
  launched: number;
}

const woodMat = createCelMaterial(0xb45309);
const bandMat = createCelMaterial(0xef4444);
const forkGeo = new THREE.CylinderGeometry(0.22, 0.26, 3.4, 8);
const armGeo = new THREE.CylinderGeometry(0.2, 0.2, 2.2, 8);

export class Catapults {
  private readonly slings = new Map<string, Sling>();

  constructor(private readonly scene: THREE.Scene) {}

  /** The countdown: a slingshot behind each plane (`pose` = the plane's position and orientation). */
  public set(id: string, pos: THREE.Vector3, quat: THREE.Quaternion, scale: number): void {
    let s = this.slings.get(id);
    if (!s) {
      const group = new THREE.Group();
      // Handle and two arms of the fork (a Y), standing behind and under the tail
      const handle = new THREE.Mesh(forkGeo, woodMat);
      handle.position.set(0, -2.2, 0);
      const left = new THREE.Mesh(armGeo, woodMat);
      left.position.set(-1.1, 0.3, 0);
      left.rotation.z = 0.5;
      const right = new THREE.Mesh(armGeo, woodMat);
      right.position.set(1.1, 0.3, 0);
      right.rotation.z = -0.5;
      group.add(handle, left, right);
      const bandGeo = new THREE.BufferGeometry();
      bandGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9 * 2), 3));
      bandGeo.setIndex([0, 1, 2, 3, 4, 5]);
      const band = new THREE.Mesh(bandGeo, bandMat);
      band.frustumCulled = false;
      (band.material as THREE.Material).side = THREE.DoubleSide;
      group.add(band);
      this.scene.add(group);
      s = {
        group,
        band,
        prongs: [new THREE.Vector3(-1.9, 1.2, 0), new THREE.Vector3(1.9, 1.2, 0)],
        hook: new THREE.Vector3(0, 0.2, -2.2),
        launched: -1,
      };
      this.slings.set(id, s);
    }
    // Behind the plane (its tail is +Z), the band stretched to the tail
    s.group.quaternion.copy(quat);
    s.group.scale.setScalar(scale);
    s.group.position.copy(pos).add(new THREE.Vector3(0, -0.4, 5.2).multiplyScalar(scale).applyQuaternion(quat));
    s.launched = -1;
    s.group.visible = true;
    this.drawBand(s, 1);
  }

  /** Two thin triangles from each prong to the hook (`pull` 1 = stretched to the plane, 0 = slack) */
  private drawBand(s: Sling, pull: number): void {
    const pos = s.band.geometry.getAttribute('position') as THREE.BufferAttribute;
    const hook = s.hook.clone().multiplyScalar(pull);
    const [a, b] = s.prongs;
    const w = 0.22;
    const verts = [
      [a.x, a.y - w, a.z], [a.x, a.y + w, a.z], [hook.x, hook.y, hook.z],
      [b.x, b.y - w, b.z], [b.x, b.y + w, b.z], [hook.x, hook.y, hook.z],
    ];
    verts.forEach((v, i) => pos.setXYZ(i, v[0], v[1], v[2]));
    pos.needsUpdate = true;
  }

  /** « Partez ! »: every band snaps. Returns true when there was something to launch. */
  public launch(): boolean {
    let any = false;
    for (const s of this.slings.values()) {
      if (s.launched < 0) {
        s.launched = 0;
        any = true;
      }
    }
    return any;
  }

  public update(dt: number): void {
    for (const [id, s] of this.slings) {
      if (s.launched < 0) continue;
      s.launched += dt;
      const t = s.launched;
      // The band whips forward, wobbles, then the slingshot falls away and fades
      this.drawBand(s, t < 0.12 ? 1 - t / 0.12 : -0.35 * Math.exp(-(t - 0.12) * 6) * Math.cos((t - 0.12) * 30));
      if (t > 0.5) s.group.position.y -= dt * 30 * (t - 0.5) * s.group.scale.x;
      if (t > 1.4) {
        this.removeSling(id, s);
      }
    }
  }

  private removeSling(id: string, s: Sling): void {
    this.scene.remove(s.group);
    s.band.geometry.dispose();
    this.slings.delete(id);
  }

  public clear(): void {
    for (const [id, s] of this.slings) this.removeSling(id, s);
  }

  public dispose(): void {
    this.clear();
  }
}
