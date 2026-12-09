import * as THREE from 'three';
import type { MapDefinition } from '../../shared/maps/types';
import { ATTIC_EAVES_Y } from '../../shared/maps/attic';
import type { PlaneId } from '../../shared/types';
import { createCelMaterial } from './toonMaterials';

/**
 * Christmas decor (1 December → 6 January, see src/season.ts): blinking light garlands along the
 * walls (on the fence in the garden), wrapped gifts on the floor, snow falling on the garden with
 * white patches on the lawn and caps on the furniture, and a Santa hat on every plane. Purely
 * visual: nothing here collides.
 *
 * Positions are written in design units (1 = 1 cm of the room, walls at x = ±252 and z = ±186)
 * and multiplied by the room's scale.
 */

const BULB_COLORS = [0xef4444, 0x22c55e, 0xfacc15, 0x3b82f6] as const;

interface GiftSpot {
  x: number;
  z: number;
  size: number;
}

/** Gift spots per room (design units), near the walls; the ones inside furniture are skipped. */
const GIFT_SPOTS: GiftSpot[] = [
  { x: -222, z: -150, size: 26 },
  { x: -196, z: -158, size: 18 },
  { x: 224, z: 152, size: 24 },
  { x: 200, z: 160, size: 16 },
  { x: 226, z: -146, size: 20 },
  { x: -224, z: 150, size: 22 },
  { x: 0, z: 165, size: 19 },
];

const GIFT_PAPERS = [0xdc2626, 0x16a34a, 0x2563eb, 0xfacc15, 0x9333ea, 0xf472b6];
const GIFT_RIBBONS = [0xfacc15, 0xdc2626, 0xffffff, 0xdc2626, 0xfacc15, 0xffffff];

export class ChristmasDecor {
  private readonly root = new THREE.Group();
  private readonly disposables: Array<{ dispose: () => void }> = [];
  private bulbMats: THREE.MeshBasicMaterial[] = [];
  private snow: { geo: THREE.BufferGeometry; seeds: Float32Array; pos: Float32Array; minY: number; height: number } | null = null;

  constructor(scene: THREE.Scene) {
    this.root.name = 'christmas-decor';
    scene.add(this.root);
  }

  /** Rebuilds the decor for this room (nothing when `enabled` is false). */
  public setMap(map: MapDefinition, enabled: boolean): void {
    this.clear();
    if (!enabled) return;
    const s = map.arenaScale ?? 1;
    const outdoor = map.id === 'garden';
    this.buildGarlands(map, s);
    this.buildGifts(map, s);
    if (outdoor) this.buildSnow(map, s);
  }

  /** Blinking lights and falling snow. */
  public update(dt: number, time: number): void {
    for (let i = 0; i < this.bulbMats.length; i++) {
      // Each colour fades in and out on its own beat
      const k = 0.55 + 0.45 * Math.max(0, Math.sin(time * 2.1 + i * 1.7));
      this.bulbMats[i].color.setHex(BULB_COLORS[i]).multiplyScalar(0.45 + 0.75 * k);
    }
    const snow = this.snow;
    if (snow && dt > 0) {
      const n = snow.seeds.length / 4;
      for (let i = 0; i < n; i++) {
        const o = i * 4;
        const fall = 16 + snow.seeds[o + 3] * 14;
        const y = snow.minY + snow.height - (((time * fall) / snow.height + snow.seeds[o + 1]) % 1) * snow.height;
        snow.pos[i * 3] = snow.seeds[o] + Math.sin(time * 0.9 + i) * 6;
        snow.pos[i * 3 + 1] = y;
        snow.pos[i * 3 + 2] = snow.seeds[o + 2] + Math.cos(time * 0.7 + i * 0.5) * 6;
      }
      snow.geo.attributes.position.needsUpdate = true;
    }
  }

  public dispose(): void {
    this.clear();
    this.root.removeFromParent();
  }

  private clear(): void {
    for (const d of this.disposables) d.dispose();
    this.disposables.length = 0;
    this.bulbMats = [];
    this.snow = null;
    this.root.clear();
  }

  private track<T extends { dispose: () => void }>(x: T): T {
    this.disposables.push(x);
    return x;
  }

  // ── Garlands ──────────────────────────────────────────────────────────────────────────────────

  /** Light strings hung in sagging loops: along the top of the walls, under the eaves in the attic, on the fence outside. */
  private buildGarlands(map: MapDefinition, s: number): void {
    const runs: Array<[THREE.Vector3, THREE.Vector3]> = [];
    const v = (x: number, y: number, z: number) => new THREE.Vector3(x * s, y * s, z * s);
    if (map.id === 'garden') {
      const y = 28;
      runs.push([v(-251, y, -187), v(251, y, -187)], [v(251, y, -187), v(251, y, 187)], [v(251, y, 187), v(-251, y, 187)], [v(-251, y, 187), v(-251, y, -187)]);
    } else if (map.id === 'attic') {
      // Under the eaves, along the two long knee walls
      const y = ATTIC_EAVES_Y - 12;
      runs.push([v(-246, y, -182), v(246, y, -182)], [v(246, y, 182), v(-246, y, 182)]);
    } else {
      const y = 206;
      const x = 249;
      const z = 183;
      runs.push([v(-x, y, -z), v(x, y, -z)], [v(x, y, -z), v(x, y, z)], [v(x, y, z), v(-x, y, z)], [v(-x, y, z), v(-x, y, -z)]);
    }

    const sag = (map.id === 'garden' ? 3 : 11) * s;
    const loop = (map.id === 'garden' ? 42 : 64) * s;
    const step = (map.id === 'garden' ? 5.5 : 8) * s;
    const bulbPos: THREE.Vector3[][] = BULB_COLORS.map(() => []);
    const wire: number[] = [];
    let n = 0;
    for (const [a, b] of runs) {
      const len = a.distanceTo(b);
      const loops = Math.max(1, Math.round(len / loop));
      const count = Math.max(2, Math.round(len / step));
      let prev: THREE.Vector3 | null = null;
      for (let i = 0; i <= count; i++) {
        const t = i / count;
        const p = a.clone().lerp(b, t);
        // A sag in each loop (parabola between two hooks)
        const u = (t * loops) % 1;
        p.y -= sag * 4 * u * (1 - u);
        if (prev) wire.push(prev.x, prev.y, prev.z, p.x, p.y, p.z);
        prev = p;
        if (i > 0 && i < count) bulbPos[n++ % BULB_COLORS.length].push(p);
      }
    }

    const wireGeo = this.track(new THREE.BufferGeometry());
    wireGeo.setAttribute('position', new THREE.Float32BufferAttribute(wire, 3));
    const wireMat = this.track(new THREE.LineBasicMaterial({ color: 0x14532d }));
    this.root.add(new THREE.LineSegments(wireGeo, wireMat));

    const bulbGeo = this.track(new THREE.SphereGeometry(1.5 * s, 8, 6));
    bulbGeo.scale(1, 1.3, 1);
    const m = new THREE.Matrix4();
    BULB_COLORS.forEach((color, ci) => {
      const list = bulbPos[ci];
      if (list.length === 0) return;
      const mat = this.track(new THREE.MeshBasicMaterial({ color, toneMapped: false }));
      this.bulbMats[ci] = mat;
      const inst = new THREE.InstancedMesh(bulbGeo, mat, list.length);
      list.forEach((p, i) => inst.setMatrixAt(i, m.makeTranslation(p.x, p.y - 1.6 * s, p.z)));
      inst.instanceMatrix.needsUpdate = true;
      inst.frustumCulled = false;
      this.root.add(inst);
    });
  }

  // ── Gifts ─────────────────────────────────────────────────────────────────────────────────────

  private buildGifts(map: MapDefinition, s: number): void {
    const blocked = (x: number, z: number, r: number) =>
      map.colliders.some((c) => {
        if (c.kind === 'box') return x + r > c.minX && x - r < c.maxX && z + r > c.minZ && z - r < c.maxZ && c.minY < 40 * s;
        if (c.kind === 'sphere') return Math.hypot(c.x - x, c.z - z) < c.radius + r && c.y - c.radius < 40 * s;
        return false;
      });
    const boxGeo = this.track(new THREE.BoxGeometry(1, 1, 1));
    const bowGeo = this.track(new THREE.TorusGeometry(0.16, 0.06, 6, 12));
    let placed = 0;
    GIFT_SPOTS.forEach((spot, i) => {
      if (placed >= 5) return;
      const size = spot.size * s;
      const x = spot.x * s;
      const z = spot.z * s;
      if (blocked(x, z, size * 0.75)) return;
      placed++;
      const h = size * (0.75 + 0.1 * (i % 3));
      const paper = this.track(createCelMaterial(GIFT_PAPERS[i % GIFT_PAPERS.length]));
      const ribbon = this.track(createCelMaterial(GIFT_RIBBONS[i % GIFT_RIBBONS.length]));
      const gift = new THREE.Group();
      const box = new THREE.Mesh(boxGeo, paper);
      box.scale.set(size, h, size);
      box.position.y = h / 2;
      box.castShadow = true;
      box.receiveShadow = true;
      // Ribbon crossing the box both ways
      const r1 = new THREE.Mesh(boxGeo, ribbon);
      r1.scale.set(size * 1.02, h * 1.02, size * 0.16);
      r1.position.y = h / 2;
      const r2 = new THREE.Mesh(boxGeo, ribbon);
      r2.scale.set(size * 0.16, h * 1.02, size * 1.02);
      r2.position.y = h / 2;
      // Bow: two loops on top
      for (const side of [-1, 1]) {
        const loopMesh = new THREE.Mesh(bowGeo, ribbon);
        loopMesh.scale.setScalar(size);
        loopMesh.position.set(side * size * 0.13, h + size * 0.1, 0);
        loopMesh.rotation.set(0, Math.PI / 2, side * 0.6);
        gift.add(loopMesh);
      }
      gift.add(box, r1, r2);
      gift.position.set(x, 0, z);
      gift.rotation.y = (i * 0.7) % Math.PI;
      this.root.add(gift);
    });
  }

  // ── Snow (garden) ─────────────────────────────────────────────────────────────────────────────

  private buildSnow(map: MapDefinition, s: number): void {
    const hb = map.hardBounds;
    const N = 1400;
    const seeds = new Float32Array(N * 4);
    for (let i = 0; i < N; i++) {
      seeds[i * 4] = hb.minX + Math.random() * (hb.maxX - hb.minX);
      seeds[i * 4 + 1] = Math.random();
      seeds[i * 4 + 2] = hb.minZ + Math.random() * (hb.maxZ - hb.minZ);
      seeds[i * 4 + 3] = Math.random();
    }
    const pos = new Float32Array(N * 3);
    const geo = this.track(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const tex = this.track(flakeTexture());
    const mat = this.track(
      new THREE.PointsMaterial({ color: 0xffffff, map: tex, size: 4, transparent: true, opacity: 0.95, depthWrite: false })
    );
    const flakes = new THREE.Points(geo, mat);
    flakes.frustumCulled = false;
    this.root.add(flakes);
    this.snow = { geo, seeds, pos, minY: 0, height: hb.maxY + 30 };

    // White patches on the lawn
    const snowMat = this.track(createCelMaterial(0xf8fafc));
    const patchGeo = this.track(new THREE.CircleGeometry(1, 20));
    patchGeo.rotateX(-Math.PI / 2);
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 60; i++) {
      const patch = new THREE.Mesh(patchGeo, snowMat);
      const r = (14 + rnd() * 30) * s;
      patch.scale.set(r, 1, r * (0.55 + rnd() * 0.4));
      patch.rotation.y = rnd() * Math.PI;
      // (a little above the ground: the grass blades poke through the snow)
      patch.position.set((rnd() * 2 - 1) * 240 * s, 1.1 * s + i * 0.004, (rnd() * 2 - 1) * 175 * s);
      patch.receiveShadow = true;
      this.root.add(patch);
    }

    // Snow caps on the furniture tops
    const capGeo = this.track(new THREE.BoxGeometry(1, 1, 1));
    for (const c of map.colliders) {
      if (c.kind !== 'box' || c.hinge || c.requires || c.tier !== 'static') continue;
      const w = c.maxX - c.minX;
      const d = c.maxZ - c.minZ;
      if (w < 12 || d < 12 || c.maxY > 300 * s || w > 300 * s || d > 300 * s) continue;
      const cap = new THREE.Mesh(capGeo, snowMat);
      const t = 1.6 * s;
      cap.scale.set(w + 1.2 * s, t, d + 1.2 * s);
      cap.position.set((c.minX + c.maxX) / 2, c.maxY + t / 2, (c.minZ + c.maxZ) / 2);
      cap.receiveShadow = true;
      this.root.add(cap);
    }
  }
}

function flakeTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 32;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.5, 'rgba(255,255,255,0.85)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 32, 32);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ── Santa hats ──────────────────────────────────────────────────────────────────────────────────

/** Where the hat sits on each model (plane frame, nose toward -Z), and its size. */
const HAT_SPOTS: Partial<Record<PlaneId, { x: number; y: number; z: number; scale: number }>> = {
  plastic_jet: { x: 0, y: 1.42, z: -0.85, scale: 1.35 },
  windup_biplane: { x: 0, y: 2.5, z: 0.9, scale: 1.3 },
  foam_glider: { x: 0, y: 0.78, z: -0.3, scale: 1.3 },
  diecast_bomber: { x: 0, y: 1.85, z: 1.3, scale: 1.4 },
  toy_helicopter: { x: 0, y: 2.1, z: -1.25, scale: 1.3 },
  paper_plane: { x: 0, y: 0.38, z: 0.6, scale: 1.1 },
};

/** A red hat with its white band and pompom, leaning back; null for models without a hat (insects). */
export function buildSantaHat(planeId: PlaneId): { hat: THREE.Group; dispose: () => void } | null {
  const spot = HAT_SPOTS[planeId];
  if (!spot) return null;
  const red = createCelMaterial(0xdc2626);
  const white = createCelMaterial(0xf8fafc);
  const coneGeo = new THREE.ConeGeometry(0.5, 1.15, 14);
  const bandGeo = new THREE.TorusGeometry(0.5, 0.15, 8, 16);
  const pomGeo = new THREE.SphereGeometry(0.2, 10, 8);
  const hat = new THREE.Group();
  const cone = new THREE.Mesh(coneGeo, red);
  cone.position.y = 0.6;
  cone.rotation.x = 0.35; // leaning back
  cone.position.z = 0.12;
  const band = new THREE.Mesh(bandGeo, white);
  band.rotation.x = Math.PI / 2;
  band.position.y = 0.06;
  const pom = new THREE.Mesh(pomGeo, white);
  pom.position.set(0, 1.12, 0.32);
  for (const m of [cone, band, pom]) m.castShadow = true;
  hat.add(cone, band, pom);
  hat.position.set(spot.x, spot.y, spot.z);
  hat.scale.setScalar(spot.scale);
  hat.name = 'santa-hat';
  return {
    hat,
    dispose: () => {
      for (const x of [red, white, coneGeo, bandGeo, pomGeo]) x.dispose();
    },
  };
}
