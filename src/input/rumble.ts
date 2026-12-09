/**
 * Gamepad rumble: a light tick when firing, a strong jolt when hit, a double thump for a kill, a
 * shake for an explosion nearby, a soft hum on boost. Only with a gamepad that can vibrate, and the
 * « Vibrations de la manette » setting on.
 */
export const rumbleSettings = { enabled: true };

type Actuator = {
  playEffect?: (type: string, params: { duration: number; strongMagnitude: number; weakMagnitude: number; startDelay?: number }) => Promise<unknown>;
};

let busyUntil = 0;

export type RumbleKind = 'fire' | 'hit' | 'kill' | 'blast' | 'boost';

const EFFECTS: Record<RumbleKind, { strong: number; weak: number; ms: number; priority: number }> = {
  fire: { strong: 0, weak: 0.25, ms: 35, priority: 0 },
  boost: { strong: 0.05, weak: 0.18, ms: 110, priority: 0 },
  hit: { strong: 0.65, weak: 0.35, ms: 140, priority: 2 },
  kill: { strong: 0.45, weak: 0.9, ms: 180, priority: 2 },
  blast: { strong: 0.55, weak: 0.5, ms: 160, priority: 1 },
};

let busyPriority = 0;

export function rumble(kind: RumbleKind): void {
  if (!rumbleSettings.enabled) return;
  const pad = navigator.getGamepads?.()?.[0];
  const act = (pad as unknown as { vibrationActuator?: Actuator } | null)?.vibrationActuator;
  if (!act?.playEffect) return;
  const e = EFFECTS[kind];
  const now = performance.now();
  // A small effect never cuts a stronger one still playing
  if (now < busyUntil && e.priority < busyPriority) return;
  busyUntil = now + e.ms;
  busyPriority = e.priority;
  act.playEffect('dual-rumble', { duration: e.ms, strongMagnitude: e.strong, weakMagnitude: e.weak }).catch(() => {});
}
