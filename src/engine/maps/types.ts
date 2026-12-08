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
  /** Garage: how far the overhead door is up (0 closed, 0.5 half open, 1 rolled up) */
  setDoorOpening?: (open: number) => void;
  dispose: () => void;
}
