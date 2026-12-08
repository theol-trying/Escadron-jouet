import * as THREE from 'three';
import type { MapDefinition } from '../../shared/maps/types';
import { GOLDEN_MARBLES, MARBLE_RADIUS, marbleId, marblePosition } from '../goldenMarbles';
import type { GlowFx } from './glowFx';
import { addCartoonOutline, createCelMaterial } from './toonMaterials';

/**
 * The golden marbles of the current room (src/goldenMarbles.ts) that this player has not found
 * yet: shiny gold balls that bob and turn, with a twinkle now and then so a sharp eye spots them.
 */
export class GoldenMarbleVisuals {
  private group = new THREE.Group();
  private geo = new THREE.SphereGeometry(MARBLE_RADIUS, 20, 16);
  // Polished gold that mirrors the room (the scene has an environment map)
  private mat = new THREE.MeshStandardMaterial({ color: 0xffc928, metalness: 1, roughness: 0.22, emissive: 0x5c3a00, emissiveIntensity: 0.5 });
  private swirlMat = createCelMaterial(0xfff7cc, { emissive: 0xfde68a, emissiveIntensity: 0.4 });
  private swirlGeo = new THREE.TorusGeometry(MARBLE_RADIUS * 0.72, MARBLE_RADIUS * 0.16, 6, 20);
  private items: Array<{ id: string; mesh: THREE.Object3D; base: THREE.Vector3; phase: number }> = [];
  private mapId: string | null = null;
  private found: ReadonlySet<string> = new Set();

  constructor(scene: THREE.Scene) {
    scene.add(this.group);
  }

  /** Marbles already found (they are not shown any more). */
  public setFound(found: ReadonlySet<string>): void {
    this.found = found;
    for (const it of this.items) it.mesh.visible = !found.has(it.id);
  }

  public setVisible(visible: boolean): void {
    this.group.visible = visible;
  }

  private build(map: MapDefinition): void {
    for (const it of this.items) this.group.remove(it.mesh);
    this.items = [];
    this.mapId = map.id;
    const s = map.arenaScale ?? 1;
    const list = Object.hasOwn(GOLDEN_MARBLES, map.id) ? GOLDEN_MARBLES[map.id] : [];
    list.forEach((_, i) => {
      const p = marblePosition(map, i)!;
      const mesh = new THREE.Mesh(this.geo, this.mat);
      mesh.scale.setScalar(s);
      addCartoonOutline(mesh, 1.06, 0x3b2a06, 'toy');
      // The swirl inside a glass marble
      const swirl = new THREE.Mesh(this.swirlGeo, this.swirlMat);
      swirl.rotation.x = 0.7;
      mesh.add(swirl);
      mesh.position.set(p.x, p.y, p.z);
      const id = marbleId(map.id, i);
      mesh.visible = !this.found.has(id);
      this.group.add(mesh);
      this.items.push({ id, mesh, base: new THREE.Vector3(p.x, p.y, p.z), phase: i * 2.1 });
    });
  }

  public update(map: MapDefinition, time: number, glow: GlowFx): void {
    if (this.mapId !== map.id) this.build(map);
    if (!this.group.visible) return;
    const s = map.arenaScale ?? 1;
    for (const it of this.items) {
      if (!it.mesh.visible) continue;
      it.mesh.position.set(it.base.x, it.base.y + Math.sin(time * 1.8 + it.phase) * 1.2 * s, it.base.z);
      it.mesh.rotation.y = time * 1.4 + it.phase;
      // Soft golden glow, and a bright twinkle every few seconds
      const k = (time * 0.4 + it.phase * 0.13) % 1;
      const twinkle = k < 0.06 ? Math.sin((k / 0.06) * Math.PI) : 0;
      glow.add(it.mesh.position.x, it.mesh.position.y, it.mesh.position.z, (6 + 10 * twinkle) * s * 0.6, 0xffd54a, 0.35 + 0.65 * twinkle);
    }
  }

  public dispose(): void {
    this.group.removeFromParent();
    this.geo.dispose();
    this.mat.dispose();
    this.swirlMat.dispose();
    this.swirlGeo.dispose();
  }
}
