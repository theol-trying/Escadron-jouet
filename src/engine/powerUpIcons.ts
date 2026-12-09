import * as THREE from 'three';
import type { PowerUpId } from '../../shared/types';
import { iconCanvas } from './powerUpIconDraw';

/** Power-up badges as textures, for the pickups floating in the room (drawing in powerUpIconDraw.ts). */

const textures = new Map<PowerUpId, THREE.CanvasTexture>();

/** The badge as a texture (made once per power-up, shared by every pickup). */
export function powerUpIconTexture(id: PowerUpId): THREE.CanvasTexture {
  let tex = textures.get(id);
  if (!tex) {
    tex = new THREE.CanvasTexture(iconCanvas(id, 128));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    textures.set(id, tex);
  }
  return tex;
}
