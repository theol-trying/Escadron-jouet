import * as THREE from 'three';

/**
 * « Pétard à mèche »: the lit firecracker riding on top of its carrier — a red stick with a white
 * band, a short black fuse and a crackling spark that grows (and flickers faster) as the fuse burns.
 */
export class FirecrackerMarker {
  private group = new THREE.Group();
  private spark: THREE.Mesh;
  private glow: THREE.Mesh;
  private disposables: Array<{ dispose: () => void }> = [];

  constructor(scene: THREE.Scene) {
    const stickGeo = new THREE.CylinderGeometry(1.5, 1.5, 7, 12);
    const bandGeo = new THREE.CylinderGeometry(1.58, 1.58, 1.4, 12);
    const fuseGeo = new THREE.CylinderGeometry(0.22, 0.22, 2.6, 6);
    const sparkGeo = new THREE.OctahedronGeometry(0.9, 0);
    const glowGeo = new THREE.SphereGeometry(2.2, 10, 8);
    const red = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.55 });
    const white = new THREE.MeshStandardMaterial({ color: 0xfafafa, roughness: 0.6 });
    const black = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.9 });
    const sparkMat = new THREE.MeshBasicMaterial({ color: 0xfde047 });
    const glowMat = new THREE.MeshBasicMaterial({ color: 0xfb923c, transparent: true, opacity: 0.45, depthWrite: false });
    this.disposables.push(stickGeo, bandGeo, fuseGeo, sparkGeo, glowGeo, red, white, black, sparkMat, glowMat);

    const stick = new THREE.Mesh(stickGeo, red);
    const band = new THREE.Mesh(bandGeo, white);
    band.position.y = 1.2;
    const fuse = new THREE.Mesh(fuseGeo, black);
    fuse.position.y = 4.6;
    fuse.rotation.z = 0.35;
    this.spark = new THREE.Mesh(sparkGeo, sparkMat);
    this.spark.position.set(-0.45, 5.9, 0);
    this.glow = new THREE.Mesh(glowGeo, glowMat);
    this.glow.position.copy(this.spark.position);
    this.group.add(stick, band, fuse, this.spark, this.glow);
    this.group.visible = false;
    scene.add(this.group);
  }

  /**
   * Above the carrier (null: hidden). `urgency` goes from 0 (fresh fuse) to 1 (about to blow).
   */
  public update(pos: THREE.Vector3 | null, urgency: number, time: number): void {
    if (!pos) {
      this.group.visible = false;
      return;
    }
    this.group.visible = true;
    const bob = Math.sin(time * 6) * 0.5;
    this.group.position.set(pos.x, pos.y + 9 + bob, pos.z);
    this.group.rotation.y = time * 1.5;
    // The spark crackles faster and bigger as the fuse burns down
    const rate = 14 + urgency * 30;
    const flick = 0.75 + 0.5 * Math.abs(Math.sin(time * rate)) + Math.random() * 0.25;
    this.spark.scale.setScalar(flick * (1 + urgency * 0.8));
    this.spark.rotation.set(time * 9, time * 7, 0);
    this.glow.scale.setScalar(0.8 + urgency * 1.4 + Math.random() * 0.3);
    // Shakes when close to the end
    if (urgency > 0.75) this.group.position.x += (Math.random() - 0.5) * urgency;
  }

  public dispose(): void {
    for (const d of this.disposables) d.dispose();
    this.group.removeFromParent();
  }
}
