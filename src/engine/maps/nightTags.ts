import type * as THREE from 'three';

/**
 * How a room material changes at night (read by src/engine/nightLook.ts after the room is built):
 * - sky: a window's sky pane, replaced by a starry night sky;
 * - tint: colour (and opacity) blended toward a night colour (clouds, street, sunlit patches);
 * - shaft / dust: the sun shafts and their dust turn into faint blue moonbeams.
 */
export type NightTag =
  | { kind: 'sky' }
  | { kind: 'tint'; color: number; opacity?: number }
  | { kind: 'shaft' }
  | { kind: 'dust' };

export function markNight<M extends THREE.Material>(material: M, tag: NightTag): M {
  material.userData.night = tag;
  return material;
}
