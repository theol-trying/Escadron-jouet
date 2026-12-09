/**
 * Playlist of the game music.
 *
 * Built-in tracks are synthesised live (no file to download). To add your own music:
 *   1. put the file(s) in `public/music/` (create the folder) — mp3, ogg, m4a/aac, wav, flac or
 *      webm/opus; give several formats of the same piece in `sources`, the browser picks the first
 *      one it can play;
 *   2. add a line below with the moment it belongs to ('menu' = title/lobby, 'match' = in flight),
 *      and `mapId` to keep it for one room only (otherwise it plays in every room).
 * When a moment has file tracks, they are played in turn (looping if there is only one): the room's
 * own files first, else the ones for every room; the built-in theme of the room (musicPieces.ts)
 * becomes the fallback if there is none or a file cannot be read.
 *
 * Before committing a file, strip its metadata (ID3, APE, C2PA…) — the repository privacy hook rejects
 * audio files that still carry such tags. See « Ajouter tes propres musiques » in README.md, e.g.
 *   ffmpeg -i in.wav -map_metadata -1 -fflags +bitexact -c:a libvorbis -q:a 5 public/music/out.ogg
 *   ffmpeg -i in.mp3 -map_metadata -1 -fflags +bitexact -id3v2_version 0 -write_id3v1 0 -c:a copy public/music/out.mp3
 * (a plain `-map_metadata -1` still writes an ID3 tag with the encoder name in MP3 files).
 */
import type { MapId } from '../../shared/types';
import type { ProceduralId } from './musicPieces';

export type MusicMoment = 'menu' | 'match';

export interface MusicTrack {
  id: string;
  title: string;
  moment: MusicMoment;
  /** Only in this room (in flight); every room if absent */
  mapId?: MapId;
  /** Built-in synthesised piece (src/audio/musicPieces.ts) */
  procedural?: ProceduralId;
  /** External file(s), served from /music/… (same piece in several formats) */
  sources?: string[];
}

export const MUSIC_TRACKS: MusicTrack[] = [
  { id: 'boite-a-musique', title: 'Boîte à musique', moment: 'menu', procedural: 'music_box' },
  // One theme per room in flight
  { id: 'marche-des-jouets', title: 'Marche des jouets', moment: 'match', mapId: 'desk', procedural: 'toy_march' },
  { id: 'polka-des-casseroles', title: 'Polka des casseroles', moment: 'match', mapId: 'kitchen', procedural: 'kitchen_polka' },
  { id: 'brise-du-jardin', title: 'Brise du jardin', moment: 'match', mapId: 'garden', procedural: 'garden_breeze' },
  { id: 'mystere-au-grenier', title: 'Mystère au grenier', moment: 'match', mapId: 'attic', procedural: 'attic_mystery' },
  { id: 'le-petit-train', title: 'Le petit train', moment: 'match', mapId: 'bedroom', procedural: 'bedroom_train' },
  { id: 'bulles-et-canards', title: 'Bulles et canards', moment: 'match', mapId: 'bathroom', procedural: 'bathroom_bubbles' },
  { id: 'rock-du-garage', title: 'Rock du garage', moment: 'match', mapId: 'garage', procedural: 'garage_rock' },
  { id: 'au-coin-du-feu', title: 'Au coin du feu', moment: 'match', mapId: 'living_room', procedural: 'living_fireside' },
  // Any other room (fallback)
  { id: 'marche-des-jouets-2', title: 'Marche des jouets', moment: 'match', procedural: 'toy_march' },
  // Exemples de musiques externes :
  // { id: 'ma-musique', title: 'Ma musique', moment: 'match', sources: ['/music/ma-musique.ogg', '/music/ma-musique.mp3'] },
  // { id: 'ma-musique-du-jardin', title: 'Au jardin', moment: 'match', mapId: 'garden', sources: ['/music/jardin.ogg'] },
];

/** What plays for a moment in a room: the files to take turns with, and the built-in fallback. */
export function pickMusic(
  moment: MusicMoment,
  mapId: MapId,
  tracks: MusicTrack[] = MUSIC_TRACKS
): { files: MusicTrack[]; builtIn: MusicTrack | undefined } {
  const forMoment = tracks.filter((t) => t.moment === moment && (moment === 'menu' || !t.mapId || t.mapId === mapId));
  const withFiles = forMoment.filter((t) => t.sources?.length);
  const roomFiles = withFiles.filter((t) => t.mapId === mapId);
  const builtIns = forMoment.filter((t) => t.procedural);
  return {
    files: roomFiles.length > 0 ? roomFiles : withFiles.filter((t) => !t.mapId),
    builtIn: builtIns.find((t) => t.mapId === mapId) ?? builtIns.find((t) => !t.mapId),
  };
}
