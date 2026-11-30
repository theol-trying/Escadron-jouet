import type { MapId } from '../../../shared/types';

/**
 * Daylight of each room: where the sun comes from (so shadows and the visible light shafts agree),
 * its colour and strength, and the sky / floor fill colours. Directions are the way the light
 * travels (from the window into the room).
 */
export interface RoomLighting {
  sunDir: [number, number, number];
  sunColor: number;
  sunIntensity: number;
  skyColor: number;
  groundColor: number;
  hemiIntensity: number;
}

const WINDOW_LEFT: RoomLighting = {
  sunDir: [0.66, -0.72, -0.18], // the window in the left wall (-X)
  sunColor: 0xfff1d6,
  sunIntensity: 1.45,
  skyColor: 0xdbeafe,
  groundColor: 0xfde68a,
  hemiIntensity: 0.95,
};

export const ROOM_LIGHTING: Record<MapId, RoomLighting> = {
  desk: WINDOW_LEFT,
  kitchen: WINDOW_LEFT,
  // Outdoors around noon: high bright sun, blue sky, green bounce from the lawn
  garden: { sunDir: [0.45, -0.85, -0.25], sunColor: 0xfff5dc, sunIntensity: 1.6, skyColor: 0xbfe3ff, groundColor: 0xa7d989, hemiIntensity: 1.0 },
  // Through the dormer window on the right gable (+X): warm, amber, a little dim
  attic: { sunDir: [-0.74, -0.62, -0.12], sunColor: 0xffd59a, sunIntensity: 1.35, skyColor: 0xf5deb3, groundColor: 0xb7895b, hemiIntensity: 0.8 },
  // Late afternoon through the window in the front wall (+Z): pinkish
  bedroom: { sunDir: [0.12, -0.55, -0.83], sunColor: 0xffd9c4, sunIntensity: 1.3, skyColor: 0xfde2ef, groundColor: 0xfde68a, hemiIntensity: 0.9 },
  // No window: soft light from above, bright tiles
  bathroom: { sunDir: [0.2, -0.95, 0.15], sunColor: 0xfffaf0, sunIntensity: 1.0, skyColor: 0xeef6ff, groundColor: 0xdbeafe, hemiIntensity: 1.15 },
  // Low sun under the half-open door (+Z): long shadows across the concrete, cool daylight
  garage: { sunDir: [0.15, -0.34, -0.93], sunColor: 0xfff4e0, sunIntensity: 1.4, skyColor: 0xdbe4f0, groundColor: 0xb0b8c4, hemiIntensity: 0.9 },
};

export function roomLighting(mapId: MapId): RoomLighting {
  return ROOM_LIGHTING[mapId] ?? WINDOW_LEFT;
}
