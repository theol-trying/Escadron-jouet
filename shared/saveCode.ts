/**
 * « Sauvegarde en ligne »: the pilot's progress (unlocked paints and stickers, golden marbles, flight log,
 * race records…) kept on the server under a « code pilote » the player writes down. The code is the only
 * key: whoever has it can read and overwrite that save, so it is long and random (12 characters from an
 * alphabet without look-alikes: 31^12 ≈ 8·10^17 codes) and the server only ever stores a hash of it.
 */

/** No 0/O, 1/I/L: easy to read back and to type */
export const SAVE_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const SAVE_CODE_LENGTH = 12;
/** Version of the saved data (the client refuses a newer one it does not understand) */
export const SAVE_VERSION = 1;
/** Largest save accepted, in bytes of JSON (a full save weighs ~5 KB, its flight log included) */
export const SAVE_MAX_BYTES = 16 * 1024;
/** A save not written for this long disappears by itself (13 months) */
export const SAVE_TTL_SECONDS = 400 * 24 * 3600;

const VALID = new RegExp(`^[${SAVE_CODE_ALPHABET}]{${SAVE_CODE_LENGTH}}$`);

/**
 * The code typed by the player, cleaned (spaces and dashes removed, upper case): the 12 characters, or
 * null when it cannot be a code (wrong length, or a character outside the alphabet such as O, I or L).
 */
export function normalizeSaveCode(input: unknown): string | null {
  if (typeof input !== 'string' || input.length > 40) return null;
  const code = input.toUpperCase().replace(/[\s-]/g, '');
  return VALID.test(code) ? code : null;
}

/** « ABCD-EFGH-JKMN »: easier to read and write down. */
export function formatSaveCode(code: string): string {
  return code.match(/.{1,4}/g)?.join('-') ?? code;
}

/** A new random code, from random bytes (crypto.getRandomValues on the page). */
export function newSaveCode(randomBytes: (n: number) => Uint8Array): string {
  const n = SAVE_CODE_ALPHABET.length;
  // Rejection sampling: only bytes below the largest multiple of the alphabet size (no bias)
  const limit = 256 - (256 % n);
  let out = '';
  while (out.length < SAVE_CODE_LENGTH) {
    for (const b of randomBytes(SAVE_CODE_LENGTH * 2)) {
      if (b < limit) out += SAVE_CODE_ALPHABET[b % n];
      if (out.length === SAVE_CODE_LENGTH) break;
    }
  }
  return out;
}
