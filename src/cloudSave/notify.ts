/**
 * « Sauvegarde en ligne »: the parts of the game that save progress on this device call
 * localSaveChanged(); the online save (src/cloudSave/cloudSave.ts) listens and sends it a moment later.
 * Kept apart so progression.ts and flightLog.ts do not depend on the network code.
 */
let listener: (() => void) | null = null;

export function onLocalSaveChanged(fn: (() => void) | null): void {
  listener = fn;
}

export function localSaveChanged(): void {
  listener?.();
}
