import type * as THREE from 'three';

export interface MapSceneHandles {
  cameraColliders: THREE.Object3D[];
  destructibleGroups: Map<string, THREE.Object3D>;
  powerUpZoneRings: THREE.Mesh[];
  updateAnimations: (elapsedTime: number, dt: number) => void;
  /** The room's own lamps (bedside lamp, bulb, neon tubes…): they go out with the blackout too */
  roomLights?: Array<{ light: THREE.Light; base: number }>;
  /** Glowing lamp parts follow the power (1 = on, 0 = blackout) */
  setPower?: (level: number) => void;
  dispose: () => void;
  /** The room's root group: its fixed pieces are merged after the build (mergeStatic.ts) */
  root?: THREE.Group;
}
