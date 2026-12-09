/**
 * « Clavier + souris »: the mouse is captured by the 3D view (pointer lock) and moves a virtual
 * stick around the centre of the screen. useFlightInput writes the stick, the HUD draws it (a line
 * from the centre: the longer it is, the faster the plane turns).
 */
export const mouseStick = {
  /** Offset from the centre of the view, pixels (y down) */
  x: 0,
  y: 0,
  /** Full-turn radius, pixels */
  radius: 200,
  /** Centre of the view on screen */
  cx: 0,
  cy: 0,
  /** Mouse steering in use (« Clavier + souris », in flight, no touch controls) */
  active: false,
  /** The mouse is captured by the view */
  captured: false,
  /** This page cannot capture the mouse (embedded view…): the stick follows the cursor */
  unavailable: false,
};

const markIfUnavailable = (err: unknown) => {
  const name = (err as { name?: string } | null)?.name;
  if (name === 'WrongDocumentError' || name === 'NotSupportedError') mouseStick.unavailable = true;
};

let releasing = false;

/** Captures the mouse (needs a click or a key press of the player; refused right after Échap). */
export function captureMouse(el: HTMLElement | null): void {
  if (!el || document.pointerLockElement === el) return;
  if (typeof el.requestPointerLock !== 'function') {
    mouseStick.unavailable = true;
    return;
  }
  // Refused too soon after Échap or with the page in the background: the next click tries again
  try {
    void Promise.resolve(el.requestPointerLock()).catch(markIfUnavailable);
  } catch (err) {
    markIfUnavailable(err);
  }
}

/** Frees the mouse on purpose (pause, end of the round…): no automatic pause for this one. */
export function releaseMouse(): void {
  if (!document.pointerLockElement) return;
  releasing = true;
  document.exitPointerLock();
}

/** True once after a release asked by the game (and not by Échap or a change of window). */
export function takeReleaseOnPurpose(): boolean {
  const r = releasing;
  releasing = false;
  return r;
}
