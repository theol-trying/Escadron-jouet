import * as THREE from 'three';
import type { MapCollider, MapDefinition } from '../../shared/maps/types';

const MAX_SHADOWS = 16;

/**
 * Height of the first surface right below a point: furniture tops (boxes), round things (spheres)
 * and the floor. What lies above the point does not count.
 */
export function surfaceBelow(colliders: Iterable<MapCollider>, x: number, y: number, z: number, floorY = 0): number {
  let best = floorY;
  for (const c of colliders) {
    let top = -Infinity;
    if (c.kind === 'box') {
      if (x >= c.minX && x <= c.maxX && z >= c.minZ && z <= c.maxZ) top = c.maxY;
    } else if (c.kind === 'sphere') {
      const d2 = (x - c.x) ** 2 + (z - c.z) ** 2;
      if (d2 < c.radius * c.radius) top = c.y + Math.sqrt(c.radius * c.radius - d2);
    } else {
      // Capsule: closest point of its axis (seen from above), its top there
      const abx = c.bx - c.ax;
      const abz = c.bz - c.az;
      const len2 = abx * abx + abz * abz;
      const t = len2 > 1e-6 ? Math.max(0, Math.min(1, ((x - c.ax) * abx + (z - c.az) * abz) / len2)) : 0;
      const px = c.ax + abx * t;
      const pz = c.az + abz * t;
      const d2 = (x - px) ** 2 + (z - pz) ** 2;
      const axisY = len2 > 1e-6 ? c.ay + (c.by - c.ay) * t : Math.max(c.ay, c.by);
      if (d2 < c.radius * c.radius) top = axisY + Math.sqrt(c.radius * c.radius - d2);
    }
    if (top <= y && top > best) best = top;
  }
  return best;
}

const BLOB_VERTEX = /* glsl */ `
varying vec2 vUv;
varying float vAlpha;
void main() {
  vUv = uv;
  vAlpha = 1.0;
  #ifdef USE_INSTANCING_COLOR
    vAlpha = instanceColor.r;
  #endif
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}
`;

const BLOB_FRAGMENT = /* glsl */ `
varying vec2 vUv;
varying float vAlpha;
void main() {
  float d = length(vUv * 2.0 - 1.0);
  float a = smoothstep(1.0, 0.0, d);
  gl_FragColor = vec4(0.0, 0.0, 0.0, a * a * vAlpha * 0.75);
}
`;

/**
 * A soft dark spot under every plane, on whatever is right below it (« ombre-repère »): it shrinks
 * and darkens as the plane gets closer, so you can tell how high an opponent flies. Real shadows
 * fall far to the side (the sun is low) and are tiny in the shadow map: this one is straight down.
 */
export class PlaneShadows {
  private mesh: THREE.InstancedMesh;
  private material: THREE.ShaderMaterial;
  private readonly dummy = new THREE.Object3D();
  private readonly color = new THREE.Color();

  constructor(scene: THREE.Scene) {
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.rotateX(-Math.PI / 2);
    this.material = new THREE.ShaderMaterial({
      vertexShader: BLOB_VERTEX,
      fragmentShader: BLOB_FRAGMENT,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    this.mesh = new THREE.InstancedMesh(geo, this.material, MAX_SHADOWS);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    this.mesh.count = 0;
    // Per-instance darkness, read by the shader from the instance colour
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_SHADOWS * 3), 3);
    scene.add(this.mesh);
  }

  /** `strength` 0..1 (lighter when real shadows are drawn too). */
  public update(planes: Iterable<THREE.Vector3>, map: MapDefinition, moving: MapCollider[], strength: number): void {
    let n = 0;
    const s = map.arenaScale ?? 1;
    for (const p of planes) {
      if (n >= MAX_SHADOWS) break;
      const ground = Math.max(surfaceBelow(map.colliders, p.x, p.y - 2, p.z), surfaceBelow(moving, p.x, p.y - 2, p.z));
      const h = p.y - ground;
      const fade = Math.max(0, 1 - h / (320 * s));
      if (fade <= 0.02) continue;
      const size = 9 + h * 0.05;
      this.dummy.position.set(p.x, ground + 0.4, p.z);
      this.dummy.scale.set(size, 1, size);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(n, this.dummy.matrix);
      this.color.setScalar(fade * strength);
      this.mesh.setColorAt(n, this.color);
      n++;
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  public clear(): void {
    this.mesh.count = 0;
  }

  public dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
