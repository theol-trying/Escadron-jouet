/**
 * Photo and clip of the game, saved by the player (pure part: file names, video format).
 */

/** A clip stops by itself after this long */
export const CLIP_MAX_SECONDS = 15;

/** Video formats tried in order (WebM on Chrome / Firefox / Edge, MP4 on Safari). */
const CLIP_FORMATS: Array<{ mimeType: string; ext: string }> = [
  { mimeType: 'video/webm;codecs=vp9,opus', ext: 'webm' },
  { mimeType: 'video/webm;codecs=vp8,opus', ext: 'webm' },
  { mimeType: 'video/webm', ext: 'webm' },
  { mimeType: 'video/mp4', ext: 'mp4' },
];

/** The first format this browser can record, or null (no clip possible). */
export function pickClipFormat(isTypeSupported: (mime: string) => boolean): { mimeType: string; ext: string } | null {
  for (const f of CLIP_FORMATS) {
    try {
      if (isTypeSupported(f.mimeType)) return f;
    } catch {
      // a browser that throws on an unknown type: try the next one
    }
  }
  return null;
}

const two = (n: number) => String(n).padStart(2, '0');

/** « escadrille-photo-2026-12-09-201455.png » (local time, sorts by date). */
export function captureFileName(kind: 'photo' | 'clip', date: Date, ext: string): string {
  const day = `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
  const time = `${two(date.getHours())}${two(date.getMinutes())}${two(date.getSeconds())}`;
  return `escadrille-${kind}-${day}-${time}.${ext}`;
}
