// ── Gameplay scale tuning (single place to adjust) ──────────────────────────────────────────────
// ARENA_SCALE enlarges every room: map data is authored in "design units" and multiplied by this
// factor for gameplay (server + client prediction); the 3D scenes are built in design units inside
// a group scaled by the same factor. Planes, bullets and power-ups keep their size, so the rooms
// feel bigger around them.
export const ARENA_SCALE = 1.65;
// PLANE_SPEED_SCALE slows every plane (min/cruise/max/boost speeds). Turn rates are unchanged, so
// turning circles tighten relative to the room. Environmental pushes (fan, updraft, vacuum pull)
// are scaled by the same factor to keep their effect relative to the planes' speed.
export const PLANE_SPEED_SCALE = 0.72;

/**
 * Network protocol version: bump it whenever the messages change shape. The server announces it on
 * connection; a page still running an older build reloads itself instead of misreading updates.
 * 2 = binary snapshots (shared/snapshotCodec.ts).
 * 3 = rings and king zones moved to open air, new king scoring (shared/objectives.ts is computed on
 *     both sides: an old page would draw them in the wrong place).
 * 4 = quick messages (chat:quick).
 * 5 = helicopter / paper plane, « Premier vol » mode.
 * 6 = « Survie » mode (room state: survival, isEnemy; fly and drone planes).
 * 7 = new rooms (bedroom, bathroom, garage) with moving pieces.
 * 8 = the event cat swats with its paw (a moving obstacle in the shared physics).
 * 9 = bigger rooms and slower planes (ARENA_SCALE 1.65, PLANE_SPEED_SCALE 0.72: shared physics).
 * 10 = room events of their own (flush, rain, bats, car: shared physics).
 * 11 = swing seats, popping toasts, garage door that drives the gusts (shared physics).
 * 12 = « Bille d'Or » paint (new paint id).
 * 13 = night variant of the rooms (settings.timeOfDay, RoomState.night).
 * 14 = « coup de grâce » replayed at the end of a round (RoomState.finalBlow).
 * 15 = « Survie » improvement cards (survival:pick, player upgrades) and the bumblebee boss.
 * 16 = quick messages everywhere, team-only messages (teamOnly) and enemy signals (chat:signal).
 * 17 = « Victoires de la soirée » board in the room state (RoomState.evening).
 * 18 = public room on its own: auto start (RoomState.autoStartIn) and vote for the next room (mapVote, room:voteMap).
 * 19 = flight log (carnet de vol) and the compass sticker.
 * 20 = host tools (room:transferHost, room:kick, room:kicked) and the « Maître du jeu » (mj:auth, mj:action, mj:announce).
 * 21 = « Règles du jour » (RoomSettings.dayRule, RoomState.dayRule).
 * 22 = 8th room « Le salon » (MapId 'living_room') and the toy horns (chat:honk).
 * 23 = plane powers (PlayerInputState.usePower, plane record + 1 byte, powerActive flag, heavy_bomb item kind).
 * 24 = items dart / spinning_top, bonuses (game:bonus, kill feed reason 'bonus', scoreboard assists).
 * 25 = modes « Contagion » and « Vole la chaussette » (RoomState.socks, kill feed reason 'sock', infection).
 * 26 = kick reasons 'incident' and 'elsewhere' (room closed after errors, seat taken from another tab).
 * 27 = compact scores (room:scores).
 * 28 = « Doublé / triplé » bonus (BonusKind 'multi').
 * 29 = six more « règles du jour » (moon, mini, infinite_turbo, random_plane, fans_max, magnets).
 * 30 = items glitter_decoy and boomerang.
 * 31 = modes armed_race, toy_escalation and firecracker_tag (room state firecracker, kill feed bonus kinds).
 * 32 = matchId in the room state (a match counted once per page).
 */
export const PROTOCOL_VERSION = 32;

export const REMOTE_INTERP_DELAY_MS = 95;
export const MAX_LAG_COMPENSATION_MS = 250;

export function computeLagCompensationMs(pingMs: number): number {
  const halfRtt = Math.max(0, Number.isFinite(pingMs) ? pingMs * 0.5 : 0);
  return Math.min(MAX_LAG_COMPENSATION_MS, halfRtt + REMOTE_INTERP_DELAY_MS);
}
