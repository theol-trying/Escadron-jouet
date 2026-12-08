import * as THREE from 'three';
import type { MapDefinition } from '../../shared/maps/types';
import {
  BAT_COUNT,
  CAR,
  FLUSH_CENTER,
  ROOM_SPECIAL_EVENT,
  eventEnvelope,
  getBats,
  getCarPose,
  getRoomEvent,
} from '../../shared/roomEvents';
import type { GlowFx } from './glowFx';
import { addCartoonOutline, createCelMaterial } from './toonMaterials';

/**
 * What the rooms' own events look like (their rules live in shared/roomEvents.ts):
 * - bathroom: a whirlpool in the toilet bowl, a swirling funnel of air and droplets spiralling in;
 * - garden: a rain shower (falling streaks, the light dims a little);
 * - attic: bats flapping out of the gable vent and around under the roof;
 * - garage: the family car (headlights, turning wheels) driving in and backing out.
 * Built for the current room only; everything is posed from the shared room clock.
 */
export interface RoomEventFrame {
  /** Light multiplier wished by the event (the rain darkens the garden a little) */
  light: number;
}

interface Part {
  update: (map: MapDefinition, time: number, dt: number, glow: GlowFx, dark: number) => number;
  dispose: () => void;
}

export class RoomEventVisuals {
  private root = new THREE.Group();
  private mapId: string | null = null;
  private part: Part | null = null;

  constructor(private scene: THREE.Scene) {
    scene.add(this.root);
  }

  public update(map: MapDefinition, time: number, dt: number, playing: boolean, glow: GlowFx, lightLevel: number): RoomEventFrame {
    if (this.mapId !== map.id) {
      this.part?.dispose();
      this.part = null;
      this.mapId = map.id;
      const kind = Object.hasOwn(ROOM_SPECIAL_EVENT, map.id) ? ROOM_SPECIAL_EVENT[map.id] : undefined;
      const s = map.arenaScale ?? 1;
      if (kind === 'flush') this.part = flushPart(this.root, s);
      else if (kind === 'rain') this.part = rainPart(this.root, map);
      else if (kind === 'bats') this.part = batsPart(this.root, s);
      else if (kind === 'car') this.part = carPart(this.root, s);
    }
    if (!this.part) return { light: 1 };
    const t = playing ? time : -1;
    return { light: this.part.update(map, t, dt, glow, Math.max(0, Math.min(1, (1 - lightLevel) / 0.84))) };
  }

  /** Hidden outside the flight (menus, hangar): nothing of an event lingers there. */
  public setVisible(visible: boolean): void {
    this.root.visible = visible;
  }

  public dispose(): void {
    this.part?.dispose();
    this.part = null;
    this.scene.remove(this.root);
  }
}

function disposer(group: THREE.Object3D, root: THREE.Group, extra: Array<{ dispose: () => void }> = []): () => void {
  return () => {
    root.remove(group);
    const seen = new Set<unknown>();
    group.traverse((o) => {
      const m = o as THREE.Mesh;
      // Ink outlines share their mesh's geometry and a cached material: leave them alone
      if (m.userData?.isOutline) return;
      if (m.geometry && !seen.has(m.geometry)) {
        seen.add(m.geometry);
        m.geometry.dispose();
      }
      const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
      for (const mat of mats) {
        if (seen.has(mat) || (mat as THREE.Material).userData?.shared) continue;
        seen.add(mat);
        (mat as THREE.Material).dispose();
      }
    });
    for (const e of extra) e.dispose();
  };
}

/** Round soft dot for the droplets and splashes (points are square otherwise). */
function dotTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 32;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.55, 'rgba(255,255,255,0.9)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 32, 32);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ── Toilet flush (bathroom) ──────────────────────────────────────────────────────────────────────

function spiralTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 128, 128);
  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.lineCap = 'round';
  for (let i = 0; i < 6; i++) {
    ctx.lineWidth = 5 - (i % 3);
    ctx.beginPath();
    const x0 = (i / 6) * 128;
    ctx.moveTo(x0, 128);
    ctx.bezierCurveTo(x0 + 20, 90, x0 + 40, 40, x0 + 64, 0);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function flushPart(root: THREE.Group, s: number): Part {
  const group = new THREE.Group();
  group.scale.setScalar(s);
  group.position.set(FLUSH_CENTER.x * s, 0, FLUSH_CENTER.z * s);
  root.add(group);
  // Whirlpool in the bowl (a spinning disc with spiral streaks)
  const tex = spiralTexture();
  const poolMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, map: tex, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
  const pool = new THREE.Mesh(new THREE.CircleGeometry(17, 32), poolMat);
  pool.rotation.x = -Math.PI / 2;
  pool.position.y = 39.4; // just above the seat (the bowl is a closed cylinder)
  pool.renderOrder = 2;
  group.add(pool);
  // Funnel of swirling air above the bowl
  const funnelMat = new THREE.MeshBasicMaterial({ color: 0x7dd3fc, map: tex, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
  const funnel = new THREE.Mesh(new THREE.CylinderGeometry(62, 9, 90, 32, 1, true), funnelMat);
  funnel.position.y = 39 + 45;
  funnel.renderOrder = 2;
  group.add(funnel);
  // Droplets and bits of paper spiralling in
  const N = 90;
  const pos = new Float32Array(N * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const dot = dotTexture();
  const dropMat = new THREE.PointsMaterial({ color: 0x38bdf8, map: dot, size: 5, transparent: true, opacity: 0, depthWrite: false });
  const drops = new THREE.Points(geo, dropMat);
  drops.frustumCulled = false;
  group.add(drops);
  group.visible = false;
  return {
    update: (map, time, dt) => {
      const ev = time >= 0 ? getRoomEvent(map, time) : null;
      const env = ev?.kind === 'flush' ? eventEnvelope(ev.progress) : 0;
      group.visible = env > 0.01;
      if (!group.visible) return 1;
      const e = ev!.progress * ev!.duration;
      pool.rotation.z = -e * 7;
      poolMat.opacity = 0.85 * env;
      funnel.rotation.y = e * 4.2;
      tex.offset.y = -e * 1.6;
      funnelMat.opacity = 0.42 * env;
      funnel.scale.set(0.4 + 0.6 * env, env, 0.4 + 0.6 * env);
      funnel.position.y = 39 + 45 * env;
      for (let i = 0; i < N; i++) {
        const k = (e * 0.42 + i / N) % 1; // 0 far → 1 swallowed
        const a = i * 2.39996 + e * (2 + 4 * k);
        const r = 110 * (1 - k) * (0.6 + 0.4 * ((i * 37) % 10) / 10) + 4;
        pos[i * 3] = Math.cos(a) * r;
        pos[i * 3 + 1] = 40 + (1 - k) * (40 + ((i * 53) % 70));
        pos[i * 3 + 2] = Math.sin(a) * r;
      }
      geo.attributes.position.needsUpdate = true;
      dropMat.opacity = 0.8 * env;
      void dt;
      return 1;
    },
    dispose: disposer(group, root, [tex, dot]),
  };
}

// ── Rain shower (garden) ─────────────────────────────────────────────────────────────────────────

function rainPart(root: THREE.Group, map: MapDefinition): Part {
  const hb = map.hardBounds;
  const N = 1300;
  const pos = new Float32Array(N * 6);
  const seeds = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    seeds[i * 3] = hb.minX + Math.random() * (hb.maxX - hb.minX);
    seeds[i * 3 + 1] = Math.random();
    seeds[i * 3 + 2] = hb.minZ + Math.random() * (hb.maxZ - hb.minZ);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.LineBasicMaterial({ color: 0xdbeafe, transparent: true, opacity: 0, depthWrite: false });
  const lines = new THREE.LineSegments(geo, mat);
  lines.frustumCulled = false;
  root.add(lines);
  // Splashes on the lawn
  const S = 70;
  const spos = new Float32Array(S * 3);
  const sgeo = new THREE.BufferGeometry();
  sgeo.setAttribute('position', new THREE.BufferAttribute(spos, 3));
  const dot = dotTexture();
  const smat = new THREE.PointsMaterial({ color: 0xeff6ff, map: dot, size: 3.4, transparent: true, opacity: 0, depthWrite: false });
  const splashes = new THREE.Points(sgeo, smat);
  splashes.frustumCulled = false;
  root.add(splashes);
  const group = new THREE.Group();
  group.add(lines, splashes);
  root.add(group);
  group.visible = false;
  const height = hb.maxY + 40;
  const fall = 520;
  const len = 16;
  return {
    update: (m, time) => {
      const ev = time >= 0 ? getRoomEvent(m, time) : null;
      const env = ev?.kind === 'rain' ? eventEnvelope(ev.progress) : 0;
      group.visible = env > 0.01;
      if (!group.visible) return 1;
      // Fewer drops at the start and the end (the shower comes and goes)
      const shown = Math.floor(N * Math.min(1, env * 1.3));
      for (let i = 0; i < N; i++) {
        const o = i * 6;
        if (i >= shown) {
          pos[o] = pos[o + 3] = 0;
          pos[o + 1] = pos[o + 4] = -999;
          pos[o + 2] = pos[o + 5] = 0;
          continue;
        }
        const y = height - (((time * fall) / height + seeds[i * 3 + 1]) % 1) * height;
        const x = seeds[i * 3] + (height - y) * 0.12;
        const z = seeds[i * 3 + 2];
        pos[o] = x;
        pos[o + 1] = y;
        pos[o + 2] = z;
        pos[o + 3] = x - len * 0.12;
        pos[o + 4] = y + len;
        pos[o + 5] = z;
      }
      geo.attributes.position.needsUpdate = true;
      mat.opacity = 0.55 * env;
      for (let i = 0; i < S; i++) {
        const k = Math.floor(time * 9 + i * 0.37);
        const h = Math.sin(k * 12.9898 + i * 78.233) * 43758.5453;
        const f = h - Math.floor(h);
        const g = (h * 7.13) % 1;
        spos[i * 3] = hb.minX + f * (hb.maxX - hb.minX);
        spos[i * 3 + 1] = 2;
        spos[i * 3 + 2] = hb.minZ + Math.abs(g) * (hb.maxZ - hb.minZ);
      }
      sgeo.attributes.position.needsUpdate = true;
      smat.opacity = 0.7 * env;
      return 1 - 0.4 * env;
    },
    dispose: disposer(group, root, [dot]),
  };
}

// ── Bats (attic) ─────────────────────────────────────────────────────────────────────────────────

function batWingGeometry(): THREE.ShapeGeometry {
  // Scalloped bat wing, root at x = 0, spreading along +X
  const sh = new THREE.Shape();
  sh.moveTo(0, 2.5);
  sh.quadraticCurveTo(6, 5, 13, 3.5);
  sh.lineTo(11, -1.5);
  sh.quadraticCurveTo(9.5, -0.5, 8.5, -3);
  sh.quadraticCurveTo(6.5, -1.5, 5, -4);
  sh.quadraticCurveTo(3, -2, 0, -3);
  sh.lineTo(0, 2.5);
  const g = new THREE.ShapeGeometry(sh);
  g.rotateX(-Math.PI / 2); // lay it flat (wing in the XZ plane, -Z = front)
  return g;
}

function batsPart(root: THREE.Group, s: number): Part {
  const group = new THREE.Group();
  root.add(group);
  const fur = createCelMaterial(0x3b2f45);
  const membrane = createCelMaterial(0x4c3d5c, { side: THREE.DoubleSide });
  const bodyGeo = new THREE.SphereGeometry(3.2, 12, 10);
  const headGeo = new THREE.SphereGeometry(2.2, 10, 8);
  const earGeo = new THREE.ConeGeometry(0.9, 2.2, 6);
  const wingGeo = batWingGeometry();
  const bats = Array.from({ length: BAT_COUNT }, () => {
    const bat = new THREE.Group();
    bat.scale.setScalar(s);
    const body = new THREE.Mesh(bodyGeo, fur);
    body.scale.set(0.85, 0.75, 1.25);
    addCartoonOutline(body, 1.06, 0x0b0b10, 'toy');
    bat.add(body);
    const head = new THREE.Mesh(headGeo, fur);
    head.position.set(0, 0.6, -3.8);
    bat.add(head);
    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(earGeo, fur);
      ear.position.set(side * 1.1, 2.6, -4.2);
      ear.rotation.z = -side * 0.25;
      bat.add(ear);
    }
    const wings = [-1, 1].map((side) => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 1.8, 0.4, 0);
      const wing = new THREE.Mesh(wingGeo, membrane);
      wing.scale.set(side, 1, 1);
      pivot.add(wing);
      bat.add(pivot);
      return { pivot, side };
    });
    group.add(bat);
    return { bat, wings };
  });
  group.visible = false;
  return {
    update: (map, time, _dt, glow, dark) => {
      const poses = time >= 0 ? getBats(map, time) : [];
      group.visible = poses.length > 0;
      if (!group.visible) return 1;
      poses.forEach((p, i) => {
        const b = bats[i];
        b.bat.position.set(p.x, p.y, p.z);
        b.bat.rotation.set(0, p.yaw, Math.sin(time * 3 + i) * 0.3);
        const flap = Math.sin(time * 19 + i * 1.7);
        for (const w of b.wings) w.pivot.rotation.z = w.side * (0.15 + 0.85 * flap);
        // Little red eyes in the dark
        if (dark > 0.1) {
          const fx = -Math.sin(p.yaw) * 4.6 * s;
          const fz = -Math.cos(p.yaw) * 4.6 * s;
          glow.add(p.x + fx, p.y + 1.2 * s, p.z + fz, 1.6 + 1.6 * dark, 0xff4d4d, 0.5 + 0.5 * dark);
        }
      });
      return 1;
    },
    dispose: disposer(group, root),
  };
}

// ── Car (garage) ─────────────────────────────────────────────────────────────────────────────────

function plateTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 32;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 128, 32);
  ctx.fillStyle = '#1d4ed8';
  ctx.fillRect(0, 0, 14, 32);
  ctx.fillRect(114, 0, 14, 32);
  ctx.fillStyle = '#111827';
  ctx.font = 'bold 20px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('ES-42-AV', 64, 17);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function carPart(root: THREE.Group, s: number): Part {
  const group = new THREE.Group();
  group.scale.setScalar(s);
  root.add(group);
  const paint = createCelMaterial(0xdc2626);
  const glass = createCelMaterial(0x1e3a5f);
  const chrome = createCelMaterial(0xcbd5e1);
  const rubber = createCelMaterial(0x1f2937);
  const dark = createCelMaterial(0x111827);
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xfef9c3 });
  const plate = plateTexture();
  const box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, outline = true) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    if (outline) addCartoonOutline(mesh, 1.03, 0x16161d, 'prop');
    group.add(mesh);
    return mesh;
  };
  const L = CAR.hoodLength + CAR.cabinLength + 60;
  // Body, hood, cabin with its windows, roof
  box(CAR.halfWidth * 2, 58, L, paint, 0, 22 + 29, L / 2);
  box(CAR.halfWidth * 2 - 6, 8, CAR.hoodLength, paint, 0, 84, CAR.hoodLength / 2 + 2);
  // Cabin: side windows between a slanted windshield and a slanted rear window, under the roof
  const front = CAR.hoodLength + 35;
  const back = CAR.hoodLength + CAR.cabinLength - 25;
  box(CAR.cabinHalfWidth * 2, 54, back - front, glass, 0, 88 + 27, (front + back) / 2);
  box(CAR.cabinHalfWidth * 2 + 2, 6, back - front + 4, paint, 0, CAR.cabinHeight - 3, (front + back) / 2);
  const slope = (z0: number, z1: number, sign: number) => {
    const len = Math.hypot(54, z1 - z0);
    const pane = box(CAR.cabinHalfWidth * 2 - 4, 4, len, glass, 0, 88 + 27, (z0 + z1) / 2);
    pane.rotation.x = -sign * Math.atan2(54, Math.abs(z1 - z0));
  };
  slope(CAR.hoodLength, front, 1);
  slope(back, back + 30, -1);
  // Bumper, grille, headlights, plate, mirrors
  box(CAR.halfWidth * 2 + 4, 14, 10, chrome, 0, 28, -2);
  box(84, 20, 2, dark, 0, 52, -0.5, false);
  const lamps = [-1, 1].map((side) => box(26, 12, 2, lampMat, side * 60, 62, -0.6, false));
  const plateMesh = new THREE.Mesh(new THREE.PlaneGeometry(48, 12), new THREE.MeshBasicMaterial({ map: plate }));
  plateMesh.position.set(0, 30, -7.2);
  plateMesh.rotation.y = Math.PI;
  group.add(plateMesh);
  for (const side of [-1, 1]) box(10, 7, 6, paint, side * (CAR.halfWidth + 4), 98, CAR.hoodLength + 14);
  // Wheels
  const wheelGeo = new THREE.CylinderGeometry(30, 30, 22, 20);
  wheelGeo.rotateZ(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(14, 14, 23, 12);
  hubGeo.rotateZ(Math.PI / 2);
  const wheels: THREE.Group[] = [];
  for (const wz of [72, L - 90]) {
    for (const side of [-1, 1]) {
      const w = new THREE.Group();
      w.position.set(side * (CAR.halfWidth - 8), 30, wz);
      const tyre = new THREE.Mesh(wheelGeo, rubber);
      addCartoonOutline(tyre, 1.03, 0x0b0b10, 'prop');
      const hub = new THREE.Mesh(hubGeo, chrome);
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(23.5, 4, 26), chrome);
      w.add(tyre, hub, spoke);
      group.add(w);
      wheels.push(w);
    }
  }
  group.visible = false;
  let lastZ = 0;
  return {
    update: (map, time, _dt, glow, darkness) => {
      const car = time >= 0 ? getCarPose(map, time) : null;
      group.visible = !!car && car.frontZ < 230 * s;
      if (!car || !group.visible) return 1;
      group.position.set(0, 0, car.frontZ);
      // Wheels turn with the distance travelled
      const dz = car.frontZ / s - lastZ;
      lastZ = car.frontZ / s;
      if (Math.abs(dz) < 30) for (const w of wheels) w.rotation.x += dz / 30;
      // Headlights (and a soft beam on the floor ahead)
      lampMat.color.setHex(car.lights ? 0xfffbe0 : 0x9ca3af);
      if (car.lights) {
        for (const l of lamps) {
          const x = l.position.x * s;
          glow.add(x, 62 * s, car.frontZ - 2 * s, 9 + 8 * darkness, 0xfff3c4, 0.75 + 0.25 * darkness);
        }
        glow.add(0, 4 * s, car.frontZ - 70 * s, 40 + 30 * darkness, 0xfff3c4, 0.12 + 0.25 * darkness);
      }
      return 1;
    },
    dispose: disposer(group, root, [plate]),
  };
}
