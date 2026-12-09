import { stepPlanePhysics } from '../../shared/flightPhysics';
import type { MapDefinition } from '../../shared/maps/types';
import type { PlaneArchetype } from '../../shared/planes';
import type { PlaneSimState, PlayerInputState, SnapshotPlane } from '../../shared/types';

/**
 * Client-side prediction of our own plane: it flies right away with our inputs, then each server
 * update corrects it — authoritative state taken as is (position, heading AND speed), inputs the
 * server has not processed yet replayed on top. The engine hides the small correction visually
 * (it glides away over a few frames). Keeping our own heading while only the position was pulled
 * back made the plane fly crabwise and shoot diagonally after a divergence.
 */

/** Local simulation state rebuilt from a server update (first update, or back in flight after a crash). */
export function simFromSnapshot(auth: SnapshotPlane, arch: PlaneArchetype): PlaneSimState {
  return {
    x: auth.x,
    y: auth.y,
    z: auth.z,
    qx: auth.qx,
    qy: auth.qy,
    qz: auth.qz,
    qw: auth.qw,
    speed: auth.speed,
    hp: auth.hp,
    maxHp: arch.maxHp,
    boost: auth.boost,
    heat: auth.heat,
    overheated: auth.overheated,
    barrelRollTimer: auth.barrelRoll,
    barrelRollCooldown: 0,
    barrelRollDir: 0,
    invulnTimer: auth.invuln ? 1 : 0,
    outOfBoundsTimer: auth.outOfBounds,
    alive: auth.alive,
    lives: auth.lives,
    respawnTimer: 0,
    fireCooldown: 0,
    secondaryCooldown: 0,
    hitFlashTimer: 0,
    collideCooldown: 0,
    secondaryPowerUp: auth.secondaryPowerUp,
    secondaryUses: auth.secondaryUses,
    shieldTimer: auth.shielded ? 1 : 0,
    shieldHp: auth.shielded ? 60 : 0,
    turboTimer: auth.turboActive ? 1 : 0,
    glueTimer: auth.glued ? 1 : 0,
    magnetTimer: auth.magnetActive ? 1 : 0,
  };
}

/**
 * Local timers of the plane just before an input was predicted (barrel roll, bump). The server
 * state does not carry them all: when it is taken back, the inputs still to replay start from the
 * timers they had at the time, not from those of the present (else a barrel roll in progress is
 * replayed already advanced, and the plane jumps by several units at each correction).
 */
export interface InputTimers {
  barrelRollTimer: number;
  barrelRollCooldown: number;
  barrelRollDir: -1 | 0 | 1;
  collideCooldown: number;
}

export function timersOf(sim: PlaneSimState): InputTimers {
  return {
    barrelRollTimer: sim.barrelRollTimer,
    barrelRollCooldown: sim.barrelRollCooldown,
    barrelRollDir: sim.barrelRollDir,
    collideCooldown: sim.collideCooldown,
  };
}

/** Above this gap the correction is shown at once (respawn, teleport); below, it glides visually. */
export const SNAP_DISTANCE = 60;

/**
 * Applies a server update to the predicted plane. `pendingInputs` loses the inputs the server
 * acknowledged. Returns what the player should hear (an item picked up, the bubble popping).
 */
export function reconcileLocalSim(
  sim: PlaneSimState,
  auth: SnapshotPlane,
  pendingInputs: PlayerInputState[],
  arch: PlaneArchetype,
  map: MapDefinition,
  eventTime: number,
  destroyedColliderIds: ReadonlySet<string>,
  /** Room time each pending input was predicted at (same order), to replay it under the same wind */
  inputTimes: number[] = [],
  /** Local timers just before each pending input (same order), see InputTimers */
  inputTimers: InputTimers[] = []
): { pickedUp: boolean; shieldPopped: boolean } {
  const prevPu = sim.secondaryPowerUp;
  const prevUses = sim.secondaryUses;

  // Authoritative health, lives, boost, heat, power-up & status buffs
  sim.hp = auth.hp;
  sim.maxHp = arch.maxHp;
  sim.lives = auth.lives;
  sim.alive = auth.alive;
  sim.invulnTimer = auth.invuln ? 0.5 : 0;
  sim.outOfBoundsTimer = auth.outOfBounds;
  sim.heat = auth.heat;
  sim.overheated = auth.overheated;
  sim.boost = auth.boost;
  sim.secondaryPowerUp = auth.secondaryPowerUp;
  sim.secondaryUses = auth.secondaryUses;
  const shieldPopped = sim.shieldTimer > 0 && !auth.shielded && auth.alive;
  sim.shieldTimer = auth.shielded ? 1 : 0;
  sim.turboTimer = auth.turboActive ? 1 : 0;
  sim.glueTimer = auth.glued ? 1 : 0;
  sim.magnetTimer = auth.magnetActive ? 1 : 0;

  const pickedUp = !!auth.secondaryPowerUp && (auth.secondaryPowerUp !== prevPu || auth.secondaryUses > prevUses);

  // Discard acknowledged inputs
  while (pendingInputs.length > 0 && pendingInputs[0].seq <= auth.lastAckSeq) {
    pendingInputs.shift();
    inputTimes.shift();
    inputTimers.shift();
  }

  // Replay unacknowledged inputs from authoritative state
  const replaySim: PlaneSimState = {
    ...sim,
    x: auth.x,
    y: auth.y,
    z: auth.z,
    qx: auth.qx,
    qy: auth.qy,
    qz: auth.qz,
    qw: auth.qw,
    speed: auth.speed,
  };
  // The barrel roll as it was at the first input still to replay (or as the server has it now)
  const from = pendingInputs.length > 0 ? inputTimers[0] : undefined;
  if (from) Object.assign(replaySim, from);
  else replaySim.barrelRollTimer = auth.barrelRoll;
  pendingInputs.forEach((inp, i) => {
    stepPlanePhysics(replaySim, inp, arch, map, inputTimes[i] ?? eventTime, destroyedColliderIds);
  });

  // The whole flight state follows the server (the engine smooths what is drawn)
  sim.x = replaySim.x;
  sim.y = replaySim.y;
  sim.z = replaySim.z;
  sim.qx = replaySim.qx;
  sim.qy = replaySim.qy;
  sim.qz = replaySim.qz;
  sim.qw = replaySim.qw;
  sim.speed = replaySim.speed;
  sim.barrelRollTimer = replaySim.barrelRollTimer;
  sim.barrelRollCooldown = replaySim.barrelRollCooldown;
  sim.barrelRollDir = replaySim.barrelRollDir;
  sim.collideCooldown = replaySim.collideCooldown;
  return { pickedUp, shieldPopped };
}
