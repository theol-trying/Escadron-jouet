import * as THREE from 'three';
import { ARENA_SCALE } from '../../shared/constants';
import type { MapId } from '../../shared/types';
import type { GlowFx } from './glowFx';
import { roomLighting } from './maps/roomLighting';
import type { NightTag } from './maps/nightTags';

/**
 * Night variant of the rooms (settings « Jour / Nuit / Au hasard »): starry skies in the windows,
 * moonbeams instead of sun shafts, warm lamps switched on, and in the garden the moon, the stars,
 * fireflies and a string of lights along the back fence. The lights themselves (moon, sky fill)
 * are blended by the engine (roomLighting.ts); this module handles what the room is made of.
 * k = 0 by day → 1 at night (a short dusk / dawn when the host switches it in the lobby).
 */

interface NightLamp {
  /** Design units of the room */
  x: number;
  y: number;
  z: number;
  color: number;
  /** Candela-like strength at full night (world units, decay 1) */
  power: number;
  /** Halo drawn around the bulb */
  halo?: number;
}

const WARM = 0xffc982;
const NIGHT_LAMPS: Record<MapId, NightLamp[]> = {
  desk: [{ x: 0, y: 214, z: 0, color: WARM, power: 330, halo: 22 }],
  kitchen: [{ x: 20, y: 226, z: 0, color: 0xffd9a0, power: 330, halo: 24 }],
  garden: [{ x: 0, y: 70, z: -160, color: 0xffcf8a, power: 200 }],
  attic: [{ x: 0, y: 160, z: 0, color: 0xffc670, power: 300, halo: 26 }],
  bedroom: [{ x: -78, y: 82, z: -168, color: 0xffb98a, power: 200, halo: 20 }],
  bathroom: [{ x: 0, y: 205, z: 0, color: 0xfff0d6, power: 300, halo: 26 }],
  garage: [
    { x: -100, y: 206, z: -80, color: 0xeaf4ff, power: 220 },
    { x: 100, y: 206, z: -80, color: 0xeaf4ff, power: 220 },
  ],
  // Standard lamp, the fire in the fireplace and the glow of the television
  living_room: [
    { x: 196, y: 172, z: 150, color: 0xffc982, power: 240, halo: 22 },
    { x: 222, y: 30, z: 0, color: 0xff9a3c, power: 220 },
    { x: 0, y: 95, z: 140, color: 0x93c5fd, power: 120 },
  ],
};

/** Night lamps of a room (exported for the tests). */
export function nightLampsOf(mapId: MapId): readonly NightLamp[] {
  return NIGHT_LAMPS[mapId] ?? [];
}

let starTexture: THREE.CanvasTexture | null = null;
/** Night sky for the window panes: deep blue, a little lighter low down, small stars. */
function getStarTexture(): THREE.CanvasTexture {
  if (starTexture) return starTexture;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, '#08102a');
  g.addColorStop(0.7, '#14224d');
  g.addColorStop(1, '#2b3a6e');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 256);
  // Deterministic sprinkle of stars (same sky every time)
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 170; i++) {
    const x = rnd() * 512;
    const y = rnd() * 220;
    const r = rnd() < 0.12 ? 1.6 : 0.6 + rnd() * 0.6;
    ctx.globalAlpha = 0.45 + rnd() * 0.55;
    ctx.fillStyle = rnd() < 0.2 ? '#fde68a' : '#ffffff';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  starTexture = new THREE.CanvasTexture(c);
  starTexture.colorSpace = THREE.SRGBColorSpace;
  return starTexture;
}

let moonTexture: THREE.CanvasTexture | null = null;
function getMoonTexture(): THREE.CanvasTexture {
  if (moonTexture) return moonTexture;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(54, 52, 6, 64, 64, 62);
  g.addColorStop(0, '#fffbea');
  g.addColorStop(1, '#f2e6bd');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(64, 64, 62, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(180, 165, 120, 0.35)';
  for (const [x, y, r] of [
    [44, 46, 12],
    [82, 58, 9],
    [60, 88, 14],
    [90, 90, 6],
    [36, 78, 5],
  ]) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  moonTexture = new THREE.CanvasTexture(c);
  moonTexture.colorSpace = THREE.SRGBColorSpace;
  return moonTexture;
}

type Setter = (k: number) => void;

/** Builds the day ↔ night switch of one tagged material (day values are remembered). */
function materialSetter(m: THREE.Material, tag: NightTag): Setter | null {
  if (tag.kind === 'sky' && m instanceof THREE.MeshBasicMaterial) {
    const dayColor = m.color.clone();
    const dayMap = m.map;
    let atNight = false;
    return (k) => {
      const night = k >= 0.5;
      if (night === atNight) return;
      atNight = night;
      m.map = night ? getStarTexture() : dayMap;
      if (night) m.color.set(0xffffff);
      else m.color.copy(dayColor);
      m.needsUpdate = true;
    };
  }
  if (tag.kind === 'tint' && 'color' in m && (m as THREE.MeshBasicMaterial).color instanceof THREE.Color) {
    const mm = m as THREE.MeshBasicMaterial;
    const dayColor = mm.color.clone();
    const nightColor = new THREE.Color(tag.color);
    const dayOpacity = mm.opacity;
    return (k) => {
      mm.color.copy(dayColor).lerp(nightColor, k);
      if (tag.opacity !== undefined) mm.opacity = dayOpacity * (1 + (tag.opacity - 1) * k);
    };
  }
  if ((tag.kind === 'shaft' || tag.kind === 'dust') && m instanceof THREE.ShaderMaterial) {
    const color = m.uniforms.uColor?.value as THREE.Color | undefined;
    if (!color) return null;
    const dayColor = color.clone();
    const moon = new THREE.Color(tag.kind === 'shaft' ? 0x6f86d6 : 0x8ea2e0);
    const strength = m.uniforms.uStrength as { value: number } | undefined;
    const dayStrength = strength?.value ?? 0;
    return (k) => {
      color.copy(dayColor).lerp(moon, k);
      if (strength) strength.value = dayStrength * (1 - 0.35 * k);
    };
  }
  return null;
}

interface Firefly {
  x: number;
  y: number;
  z: number;
  phase: number;
  speed: number;
}

/** Moon, stars, fireflies and the string of lights of the garden at night. */
class GardenNight {
  readonly group = new THREE.Group();
  private readonly disposables: Array<{ dispose: () => void }> = [];
  private readonly fireflies: Firefly[] = [];
  private readonly bulbs: Array<{ x: number; y: number; z: number; hex: number }> = [];
  private readonly moonPos = new THREE.Vector3();
  private readonly starMat: THREE.PointsMaterial;
  private readonly moonMat: THREE.MeshBasicMaterial;
  private readonly bulbMat: THREE.MeshBasicMaterial;

  constructor(scene: THREE.Scene) {
    const s = ARENA_SCALE;
    // Stars on a big dome (beyond the fog, which they ignore)
    const n = 520;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    let seed = 11;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const R = 1150;
    for (let i = 0; i < n; i++) {
      const az = rnd() * Math.PI * 2;
      const el = Math.asin(0.08 + rnd() * 0.92);
      pos[i * 3] = Math.cos(az) * Math.cos(el) * R;
      pos[i * 3 + 1] = Math.sin(el) * R - 80;
      pos[i * 3 + 2] = Math.sin(az) * Math.cos(el) * R;
      const b = 0.5 + rnd() * 0.5;
      const warm = rnd() < 0.2;
      col[i * 3] = b;
      col[i * 3 + 1] = b * (warm ? 0.92 : 1);
      col[i * 3 + 2] = b * (warm ? 0.7 : 1);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    starGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.starMat = new THREE.PointsMaterial({
      size: 2.2,
      sizeAttenuation: false,
      vertexColors: true,
      transparent: true,
      fog: false,
      depthWrite: false,
    });
    const stars = new THREE.Points(starGeo, this.starMat);
    stars.frustumCulled = false;
    stars.renderOrder = -2;
    this.group.add(stars);
    this.disposables.push(starGeo, this.starMat);

    // The moon, where the moonlight comes from
    const L = roomLighting('garden');
    this.moonPos.set(-L.sunDir[0], -L.sunDir[1], -L.sunDir[2]).normalize().multiplyScalar(1000);
    this.moonMat = new THREE.MeshBasicMaterial({ map: getMoonTexture(), transparent: true, fog: false, depthWrite: false });
    const moonGeo = new THREE.CircleGeometry(72, 40);
    const moon = new THREE.Mesh(moonGeo, this.moonMat);
    moon.position.copy(this.moonPos);
    moon.lookAt(0, 0, 0);
    moon.renderOrder = -1;
    this.group.add(moon);
    this.disposables.push(moonGeo, this.moonMat);

    // String of lights along the back fence, sagging between four posts
    const posts = [-232, -78, 78, 232];
    const wire: number[] = [];
    const colors = [0xfde68a, 0xfca5a5, 0x93c5fd, 0x86efac, 0xfdba74];
    for (let p = 0; p < posts.length - 1; p++) {
      const a = posts[p];
      const b = posts[p + 1];
      for (let i = 0; i <= 12; i++) {
        const t = i / 12;
        const x = a + (b - a) * t;
        const y = 44 - 11 * Math.sin(Math.PI * t);
        wire.push(x * s, y * s, -184 * s);
        if (i > 0 && i < 12 && i % 2 === 0) {
          this.bulbs.push({ x: x * s, y: (y - 2.5) * s, z: -184 * s, hex: colors[(p * 5 + i) % colors.length] });
        }
      }
    }
    const wireGeo = new THREE.BufferGeometry();
    const segs: number[] = [];
    const pts = wire.length / 3;
    for (let i = 0; i < pts - 1; i++) {
      segs.push(wire[i * 3], wire[i * 3 + 1], wire[i * 3 + 2], wire[i * 3 + 3], wire[i * 3 + 4], wire[i * 3 + 5]);
    }
    for (const x of posts) segs.push(x * s, 28 * s, -184 * s, x * s, 46 * s, -184 * s);
    wireGeo.setAttribute('position', new THREE.Float32BufferAttribute(segs, 3));
    const wireMat = new THREE.LineBasicMaterial({ color: 0x1e293b });
    this.group.add(new THREE.LineSegments(wireGeo, wireMat));
    this.disposables.push(wireGeo, wireMat);
    const bulbGeo = new THREE.SphereGeometry(2.3 * s, 8, 6);
    this.bulbMat = new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: false });
    const bulbs = new THREE.InstancedMesh(bulbGeo, this.bulbMat, this.bulbs.length);
    const m = new THREE.Matrix4();
    this.bulbs.forEach((bb, i) => {
      bulbs.setMatrixAt(i, m.makeTranslation(bb.x, bb.y, bb.z));
      bulbs.setColorAt(i, new THREE.Color(bb.hex));
    });
    this.group.add(bulbs);
    this.disposables.push(bulbGeo, this.bulbMat, bulbs);

    // Fireflies drifting low over the lawn and the flower beds
    for (let i = 0; i < 22; i++) {
      this.fireflies.push({
        x: (rnd() - 0.5) * 440 * s,
        y: (14 + rnd() * 70) * s,
        z: (rnd() - 0.5) * 320 * s,
        phase: rnd() * Math.PI * 2,
        speed: 0.5 + rnd() * 0.8,
      });
    }
    this.group.visible = false;
    scene.add(this.group);
  }

  update(k: number, time: number, glow: GlowFx | null): void {
    this.group.visible = k > 0.02;
    if (!this.group.visible) return;
    this.starMat.opacity = k;
    this.moonMat.opacity = k;
    if (!glow) return;
    glow.add(this.moonPos.x, this.moonPos.y, this.moonPos.z, 330, 0xcbd8ff, 0.3 * k);
    for (const b of this.bulbs) glow.add(b.x, b.y, b.z, 13, b.hex, 0.8 * k);
    for (const f of this.fireflies) {
      const t = time * f.speed + f.phase;
      const blink = Math.max(0, Math.sin(t * 1.7) * 1.3 - 0.3);
      if (blink <= 0) continue;
      const x = f.x + Math.sin(t * 0.6) * 22;
      const y = f.y + Math.sin(t * 0.9 + 1.3) * 8;
      const z = f.z + Math.cos(t * 0.5) * 22;
      glow.add(x, y, z, 7, 0xd9f99d, Math.min(1, blink) * k);
    }
  }

  dispose(): void {
    this.group.removeFromParent();
    for (const d of this.disposables) d.dispose();
  }
}

export class NightLook {
  private setters: Setter[] = [];
  private lamps: Array<{ light: THREE.PointLight; power: number; halo: number; pos: THREE.Vector3 }> = [];
  private garden: GardenNight | null = null;
  private applied = -1;

  constructor(private readonly scene: THREE.Scene) {}

  /** A new room was built: find its tagged materials, switch on its night lamps. */
  attach(mapId: MapId): void {
    this.detach();
    const seen = new Set<THREE.Material>();
    this.scene.traverse((o) => {
      const mats = (o as THREE.Mesh).material;
      if (!mats) return;
      for (const m of Array.isArray(mats) ? mats : [mats]) {
        if (seen.has(m)) continue;
        seen.add(m);
        const tag = m.userData?.night as NightTag | undefined;
        if (!tag) continue;
        const set = materialSetter(m, tag);
        if (set) this.setters.push(set);
      }
    });
    const s = ARENA_SCALE;
    for (const l of nightLampsOf(mapId)) {
      const light = new THREE.PointLight(l.color, 0, 950, 1);
      light.visible = false;
      light.position.set(l.x * s, l.y * s, l.z * s);
      this.scene.add(light);
      this.lamps.push({ light, power: l.power, halo: (l.halo ?? 0) * s, pos: light.position.clone() });
    }
    if (mapId === 'garden') this.garden = new GardenNight(this.scene);
    this.applied = -1;
  }

  /** Every frame: k = night amount, lightLevel = blackout dimming (1 = power on). */
  update(k: number, time: number, lightLevel: number, glow: GlowFx | null): void {
    if (Math.abs(k - this.applied) > 0.004 || (k === 0) !== (this.applied === 0)) {
      for (const set of this.setters) set(k);
      this.applied = k;
    }
    for (const l of this.lamps) {
      // Out of the lighting by day: an unlit lamp still cost every lit pixel its lighting. Switching
      // it recompiles the materials, but only when the night comes or goes (lobby, countdown)
      l.light.visible = k > 0;
      l.light.intensity = l.power * k * lightLevel;
      if (glow && l.halo > 0 && k > 0.02) glow.add(l.pos.x, l.pos.y, l.pos.z, l.halo, l.light.color.getHex(), 0.5 * k * lightLevel);
    }
    this.garden?.update(k, time, glow);
  }

  private detach(): void {
    for (const l of this.lamps) {
      l.light.removeFromParent();
      l.light.dispose();
    }
    this.lamps = [];
    this.setters = [];
    this.garden?.dispose();
    this.garden = null;
  }

  dispose(): void {
    this.detach();
  }
}
