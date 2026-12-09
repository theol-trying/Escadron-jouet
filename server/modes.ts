import type { MapDefinition } from '../shared/maps/types';
import type { RoundOutcome } from '../shared/rules';
import { contagionRoundOutcome, prepareContagionRound, stepContagion } from './contagion';
import type { LoopCallbacks } from './loop/callbacks';
import { placeNearBase, resetSocks, sockRoundOutcome, stepSocks } from './sockSteal';
import type { ServerPlayer, ServerRoom } from './types';

/**
 * Hooks of the « Contagion » and « Vole la chaussette » modes in the round cycle (start of a round,
 * respawns, tick, end of the round). Nothing happens in the other modes.
 */

/** Before the planes of a new round are placed (Contagion: everyone back in their plane, patients zéro). */
export function beforeRoundSpawns(room: ServerRoom): void {
  if (room.settings.mode === 'contagion') prepareContagionRound(room);
  else room.socks = null;
}

/** Once the planes of a new round are placed (Vole la chaussette: socks at home, planes near their base). */
export function afterRoundSpawns(room: ServerRoom, map: MapDefinition): void {
  if (room.settings.mode !== 'sock_steal') return;
  resetSocks(room, map);
  let i = 0;
  for (const p of room.players.values()) placeNearBase(p, map, i++);
}

/** A plane back in the air during the round. */
export function afterRespawn(room: ServerRoom, player: ServerPlayer, map: MapDefinition, n: number): void {
  if (room.settings.mode === 'sock_steal') placeNearBase(player, map, n);
}

/** Every tick, once the planes have moved. */
export function stepModes(room: ServerRoom, all: ServerPlayer[], map: MapDefinition, dt: number, callbacks: LoopCallbacks): void {
  if (room.settings.mode === 'contagion') stepContagion(room, all, dt, callbacks);
  else if (room.settings.mode === 'sock_steal') stepSocks(room, all, map, dt, callbacks);
}

/** Round result decided by these modes: undefined in the other modes, null while the round goes on. */
export function modeRoundOutcome(room: ServerRoom): RoundOutcome | null | undefined {
  if (room.settings.mode === 'contagion') return contagionRoundOutcome(room);
  if (room.settings.mode === 'sock_steal') return sockRoundOutcome(room);
  return undefined;
}
