import * as THREE from 'three';
import { POWERUPS } from '../../shared/powerups';
import type { PlaneId, PowerUpId } from '../../shared/types';
import { addCartoonOutline, createCelMaterial } from './toonMaterials';

/**
 * The special item a plane carries, visible on it: missiles, firecrackers or glue blobs hang
 * under the wings (one per use left), the water bomb, battery, bubble, tape or magnet under the
 * belly. Everyone sees what an opponent is about to throw. Same data as the HUD (no protocol change).
 */

type Vec3 = [number, number, number];

/** Where items hang on each plane (plane frame, nose toward -Z): right wing pylon (mirrored) and belly. */
export const ITEM_MOUNTS: Partial<Record<PlaneId, { wing: Vec3; belly: Vec3; wingBottom: number; bodyBottom: number }>> = {
  plastic_jet: { wing: [2.7, -0.78, 0.6], belly: [0, -1.68, 0.2], wingBottom: -0.28, bodyBottom: -1.15 },
  windup_biplane: { wing: [2.4, -1.25, -0.5], belly: [0, -1.6, 0.5], wingBottom: -0.79, bodyBottom: -1.0 },
  foam_glider: { wing: [2.3, -0.12, 0.3], belly: [0, -1.28, 0.1], wingBottom: 0.36, bodyBottom: -0.78 },
  diecast_bomber: { wing: [1.65, -0.52, 0.7], belly: [0, -1.5, 0.3], wingBottom: 0.0, bodyBottom: -1.0 },
  toy_helicopter: { wing: [1.95, -0.62, -0.4], belly: [0, -1.85, -0.4], wingBottom: -0.2, bodyBottom: -1.47 },
  paper_plane: { wing: [2.2, -0.08, 1.8], belly: [0, -1.3, 0.6], wingBottom: 0.45, bodyBottom: -0.85 },
};

/** How the items of each kind hang: under the wings (one per use) or one under the belly. */
export function itemLayout(id: PowerUpId): 'wings' | 'belly' {
  return id === 'rubber_missile' || id === 'firecracker' || id === 'glue_mine' ? 'wings' : 'belly';
}

/** Which wing pylons are loaded for `uses` items left: the right one is fired first. */
export function loadedPylons(uses: number): { left: boolean; right: boolean } {
  return { left: uses >= 1, right: uses >= 2 };
}

interface Shared {
  models: Record<PowerUpId, () => THREE.Object3D>;
  pylonGeo: THREE.BoxGeometry;
  pylonMat: THREE.Material;
}

let shared: Shared | null = null;

/** Small toy models of every item (geometries and materials made once for all planes). */
function sharedParts(): Shared {
  if (shared) return shared;
  const mat = (id: PowerUpId) => createCelMaterial(POWERUPS[id].colorHex);
  const accent = (id: PowerUpId) => createCelMaterial(POWERUPS[id].accentHex);
  const ink = createCelMaterial(0x1e293b);
  const silver = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.6, roughness: 0.3 });

  const mesh = (geo: THREE.BufferGeometry, m: THREE.Material, outline = true): THREE.Mesh => {
    const me = new THREE.Mesh(geo, m);
    me.castShadow = true;
    if (outline) addCartoonOutline(me, 1.12, undefined, 'toy');
    return me;
  };

  // Rubber missile: body, yellow nose, little fins (nose toward -Z)
  const missileBody = new THREE.CylinderGeometry(0.3, 0.3, 1.7, 10).rotateX(Math.PI / 2);
  const missileNose = new THREE.ConeGeometry(0.3, 0.7, 10).rotateX(-Math.PI / 2).translate(0, 0, -1.2);
  const fin = new THREE.BoxGeometry(0.06, 0.55, 0.45).translate(0, 0.32, 0.65);
  const missileMat = mat('rubber_missile');
  const missileTip = accent('rubber_missile');
  const crackerMat = mat('firecracker');
  const crackerBandMat = accent('firecracker');
  const glueMat = mat('glue_mine');
  const batteryMat = mat('turbo_battery');
  const tapeMat = mat('repair_tape');
  const magnetMat = mat('magnet');
  const dartMat = mat('dart');
  const topMat = mat('spinning_top');
  const topRimMat = accent('spinning_top');
  const dartShaft = new THREE.CylinderGeometry(0.08, 0.08, 1.5, 5).rotateX(Math.PI / 2);
  const dartPoint = new THREE.ConeGeometry(0.12, 0.4, 5).rotateX(Math.PI / 2).translate(0, 0, -0.95);
  const topCone = new THREE.ConeGeometry(0.55, 0.7, 12).rotateX(Math.PI).translate(0, -0.2, 0);
  // Glitter tube (pink, a yellow cap) and a cardboard boomerang (two flat arms in a V)
  const glitterTube = new THREE.CylinderGeometry(0.34, 0.34, 1.2, 12).rotateX(Math.PI / 2);
  const glitterCap = new THREE.CylinderGeometry(0.38, 0.38, 0.28, 12).rotateX(Math.PI / 2).translate(0, 0, -0.72);
  const glitterMat = mat('glitter_decoy');
  const glitterCapMat = accent('glitter_decoy');
  const boomerangArm = new THREE.BoxGeometry(0.34, 0.1, 1.2).translate(0, 0, -0.5);
  const boomerangMat = mat('boomerang');
  const topRim = new THREE.CylinderGeometry(0.6, 0.6, 0.18, 14).translate(0, 0.2, 0);
  // Firecracker: red-orange stick with a band and a dark fuse at the back
  const crackerBody = new THREE.CylinderGeometry(0.28, 0.28, 1.9, 10).rotateX(Math.PI / 2);
  const crackerBand = new THREE.CylinderGeometry(0.3, 0.3, 0.3, 10).rotateX(Math.PI / 2);
  const fuse = new THREE.CylinderGeometry(0.05, 0.05, 0.5, 5).rotateX(Math.PI / 2).translate(0, 0, 1.2);
  // Glue blob, water balloon, battery, bubble, tape roll, magnet
  const glue = new THREE.DodecahedronGeometry(0.5, 0);
  const balloon = new THREE.SphereGeometry(0.78, 14, 12);
  const knot = new THREE.ConeGeometry(0.16, 0.3, 6).translate(0, 0.85, 0);
  const battery = new THREE.CylinderGeometry(0.36, 0.36, 1.5, 12).rotateX(Math.PI / 2);
  const terminal = new THREE.CylinderGeometry(0.14, 0.14, 0.22, 8).rotateX(Math.PI / 2).translate(0, 0, -0.85);
  const bubble = new THREE.SphereGeometry(0.62, 14, 12);
  const tape = new THREE.TorusGeometry(0.42, 0.2, 8, 18).rotateY(Math.PI / 2);
  const magnet = new THREE.TorusGeometry(0.42, 0.16, 8, 14, Math.PI).rotateZ(Math.PI);
  const magnetTip = new THREE.BoxGeometry(0.34, 0.26, 0.34);
  const waterMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.1, transparent: true, opacity: 0.88 });
  const bubbleMat = new THREE.MeshStandardMaterial({
    color: 0xc084fc,
    roughness: 0.05,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });

  shared = {
    models: {
      rubber_missile: () => {
        const g = new THREE.Group();
        g.add(mesh(missileBody, missileMat), mesh(missileNose, missileTip));
        for (const a of [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3]) {
          const f = mesh(fin, missileMat, false);
          f.rotation.z = a;
          g.add(f);
        }
        return g;
      },
      firecracker: () => {
        const g = new THREE.Group();
        g.add(mesh(crackerBody, crackerMat), mesh(crackerBand, crackerBandMat, false), mesh(fuse, ink, false));
        return g;
      },
      glue_mine: () => mesh(glue, glueMat),
      water_bomb: () => {
        const g = new THREE.Group();
        g.add(mesh(balloon, waterMat), mesh(knot, waterMat, false));
        return g;
      },
      turbo_battery: () => {
        const g = new THREE.Group();
        g.add(mesh(battery, batteryMat), mesh(terminal, silver, false));
        return g;
      },
      bubble_shield: () => mesh(bubble, bubbleMat, false),
      dart: () => {
        // A little bundle of three darts
        const g = new THREE.Group();
        for (const [x, y] of [[-0.18, 0], [0.18, 0], [0, 0.22]]) {
          const d = new THREE.Group();
          d.add(mesh(dartShaft, dartMat, false), mesh(dartPoint, silver, false));
          d.position.set(x, y, 0);
          g.add(d);
        }
        return g;
      },
      spinning_top: () => {
        const g = new THREE.Group();
        g.add(mesh(topCone, topMat), mesh(topRim, topRimMat, false));
        return g;
      },
      repair_tape: () => mesh(tape, tapeMat),
      glitter_decoy: () => {
        const g = new THREE.Group();
        g.add(mesh(glitterTube, glitterMat), mesh(glitterCap, glitterCapMat, false));
        return g;
      },
      boomerang: () => {
        const g = new THREE.Group();
        for (const a of [-0.65, 0.65]) {
          const arm = mesh(boomerangArm, boomerangMat);
          arm.rotation.y = a;
          g.add(arm);
        }
        return g;
      },
      magnet: () => {
        const g = new THREE.Group();
        g.add(mesh(magnet, magnetMat));
        for (const s of [-1, 1]) {
          const tip = mesh(magnetTip, silver, false);
          tip.position.set(s * 0.42, -0.08, 0);
          g.add(tip);
        }
        return g;
      },
    },
    pylonGeo: new THREE.BoxGeometry(0.16, 1, 0.7),
    pylonMat: ink,
  };
  return shared;
}

/** The items rack of one plane: shows what it carries, rebuilt only when that changes. */
export class HeldItemRack {
  public readonly group = new THREE.Group();
  private shownId: PowerUpId | null = null;
  private left: THREE.Object3D | null = null;
  private right: THREE.Object3D | null = null;
  private belly: THREE.Object3D | null = null;
  private readonly mount: (typeof ITEM_MOUNTS)[PlaneId];

  constructor(planeId: PlaneId) {
    this.mount = ITEM_MOUNTS[planeId];
    this.group.name = 'held-items';
  }

  /** Shows `id` with `uses` left (nothing when empty, or for planes without mounts). */
  public update(id: PowerUpId | null, uses: number, elapsedTime: number): void {
    const m = this.mount;
    const want = m && id && uses > 0 ? id : null;
    if (want !== this.shownId) {
      this.group.clear();
      this.left = this.right = this.belly = null;
      this.shownId = want;
      if (want && m) {
        const parts = sharedParts();
        if (itemLayout(want) === 'wings') {
          const pylonH = Math.max(0.1, m.wingBottom - (m.wing[1] + 0.3));
          for (const side of [-1, 1] as const) {
            const holder = new THREE.Group();
            holder.position.set(side * m.wing[0], m.wing[1], m.wing[2]);
            const pylon = new THREE.Mesh(parts.pylonGeo, parts.pylonMat);
            pylon.scale.y = pylonH;
            pylon.position.y = 0.3 + pylonH / 2;
            holder.add(pylon, parts.models[want]());
            this.group.add(holder);
            if (side === -1) this.left = holder;
            else this.right = holder;
          }
        } else {
          const holder = new THREE.Group();
          holder.position.set(m.belly[0], m.belly[1], m.belly[2]);
          holder.add(parts.models[want]());
          this.group.add(holder);
          this.belly = holder;
        }
      }
    }
    if (!this.shownId) return;
    const loaded = loadedPylons(uses);
    if (this.left) this.left.visible = loaded.left;
    if (this.right) this.right.visible = loaded.right;
    // A little life: the water balloon wobbles, the bubble breathes, the glue pulses
    if (this.belly && this.shownId === 'water_bomb') {
      const w = Math.sin(elapsedTime * 9) * 0.06;
      this.belly.scale.set(1 + w, 1 - w, 1 + w);
    } else if (this.belly && this.shownId === 'boomerang') {
      this.belly.rotation.y = Math.sin(elapsedTime * 3) * 0.25;
    } else if (this.belly && this.shownId === 'spinning_top') {
      this.belly.rotation.y = elapsedTime * 6;
    } else if (this.belly && this.shownId === 'bubble_shield') {
      this.belly.scale.setScalar(1 + Math.sin(elapsedTime * 4) * 0.08);
    } else if (this.shownId === 'glue_mine') {
      const s = 1 + Math.sin(elapsedTime * 5) * 0.08;
      this.left?.children[1]?.scale.setScalar(s);
      this.right?.children[1]?.scale.setScalar(s);
    }
  }
}
