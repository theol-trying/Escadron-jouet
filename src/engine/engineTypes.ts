import type { RoomEventKind } from '../../shared/roomEvents';
import type { PlaneLodParts } from './planeLod';
import type { PlanePowerId } from '../../shared/planePowers';
import type * as THREE from 'three';
import type {
  PaintId,
  PlaneId,
  PowerUpId,
  SnapshotPlane,
  StickerId,
  TeamId,
} from '../../shared/types';
import type { ZoneState } from './objectives3d';
import type { HeldItemRack } from './heldItems';
import type { BuiltPlaneRig } from './planeBuilder';

/** Shared types of the 3D engine (ThreeGameEngine and its helpers). */

export type CameraView = 'chase' | 'cockpit';

export type EngineMode = 'title_tour' | 'hangar_preview' | 'playing' | 'podium';

export interface ProjectedLabel {
  id: string;
  nickname: string;
  team: TeamId;
  hpRatio: number;
  screenX: number;
  screenY: number;
  inFront: boolean;
  onScreen: boolean;
  angle: number; // for off-screen edge arrow
  distance: number;
  isTarget: boolean;
  /** Pointed at by a teammate (« signaler un ennemi ») */
  signaled?: boolean;
  /** Sounding its toy horn right now */
  honking?: boolean;
}

export interface MinimapBlip {
  id: string;
  x: number;
  z: number;
  yaw: number;
  team: TeamId;
  isLocal: boolean;
}

export interface HudFrameData {
  hp: number;
  maxHp: number;
  lives: number;
  boost: number;
  heat: number;
  overheated: boolean;
  speed: number;
  outOfBounds: number;
  alive: boolean;
  spectatingName: string;
  /** Out of the round, the « réalisateur » chooses the pilot and the angle */
  spectatingDirector: boolean;
  roundTimer: number;
  secondaryPowerUp: PowerUpId | null;
  secondaryUses: number;
  /** The plane's own power: how charged it is (1 = ready) and whether it works right now */
  power: { id: PlanePowerId; charge: number; active: boolean } | null;
  shielded: boolean;
  turboActive: boolean;
  glued: boolean;
  magnetActive: boolean;
  suddenDeath: boolean;
  /** « Survie »: the boss of the last wave, while it flies */
  boss: { hp: number; maxHp: number } | null;
  labels: ProjectedLabel[];
  minimapBlips: MinimapBlip[];
  /** Cockpit view is on (own plane alive): the HUD shows the plane's instrument panel. */
  cockpit: boolean;
  planeId: PlaneId;
  /** Attitude for the artificial horizon (degrees; bank > 0 = banked right, pitch > 0 = nose up). */
  bankDeg: number;
  pitchDeg: number;
  /** Height above the floor and vertical speed (world units = cm, cm/s). */
  altitude: number;
  climbRate: number;
  /** Objective modes HUD (null in elimination modes) */
  objective: ObjectiveHud | null;
  /** Room event in progress, for the HUD banner */
  roomEvent: RoomEventKind | 'fridge' | null;
  /** Screen marker toward the next ring / the zone (null when none) */
  objectiveMarker: ScreenMarker | null;
  /** « Revoir l'action »: replay of the seconds before our last crash */
  replay: {
    available: boolean;
    active: boolean;
    progress: number;
    killerName: string;
    /** « Coup de grâce »: the round's last hit in slow motion (null for our own « revoir l'action ») */
    finalBlow: { victimName: string } | null;
  };
  /** Where our pellets go: a point well ahead of the nose, on screen (px), null when not flying */
  aimPoint: { x: number; y: number } | null;
  /** Our last confirmed hit (seconds ago) and whether it finished the plane off */
  hitMarker: { age: number; fatal: boolean };
  /** Recent hits we took: where the shooter is, seen from above (radians: 0 ahead, π behind) and age (s) */
  damageArrows: Array<{ angle: number; age: number }>;
  /** « Alerte de verrouillage »: a missile or a top flying at us (direction like the arrows, 0..1 closeness) */
  missileAlert: { angle: number; near: number } | null;
}

export interface ScreenMarker {
  x: number;
  y: number;
  onScreen: boolean;
  angle: number;
  distance: number;
}

export type ObjectiveHud =
  | {
      kind: 'race';
      ringsPassed: number;
      ringsTotal: number;
      lap: number;
      laps: number;
      time: number;
      finished: boolean;
      best: number | null;
      newRecord: boolean;
    }
  | {
      kind: 'king';
      mine: number;
      target: number;
      leaderName: string;
      leaderValue: number;
      zoneState: ZoneState;
      movesIn: number;
    }
  | {
      /** « Vole la chaussette »: captures and what the local pilot should do now */
      kind: 'sock';
      red: number;
      blue: number;
      target: number;
      myTeam: 'red' | 'blue' | 'none';
      status: 'carrying' | 'waitHome' | 'stolen' | 'dropped' | 'mate' | 'go';
    };

export interface RemoteBufferEntry {
  time: number;
  data: SnapshotPlane;
}

/** A plane of the match in the 3D scene, with its recent snapshots for interpolation. */
export interface ActivePlaneVisual {
  id: string;
  rig: BuiltPlaneRig;
  cosmeticsKey: string;
  /** « Mousse fantôme » drawn last frame (to restore the materials after) */
  ghostShown?: boolean;
  team: TeamId;
  buffer: RemoteBufferEntry[];
  interpPos: THREE.Vector3;
  interpQuat: THREE.Quaternion;
  smokeTimer: number;
  wasAlive: boolean;
  /** Distance to our plane last frame and cooldown, for the fly-by whoosh */
  lastDistToLocal: number;
  flybyCooldown: number;
  hitFlashTimer: number;
  /** Last frame's pose, to tell how the plane turns (control surfaces) and moves (falling parts) */
  prevQuat: THREE.Quaternion;
  prevPos: THREE.Vector3;
  /** Smoothed control deflections, -1..1 (roll right, nose up, nose left) */
  ctrl: { roll: number; pitch: number; yaw: number };
  /** How many parts have broken off */
  detached: number;
  /** The special item it carries, hanging under its wings or belly */
  items: HeldItemRack;
  /** Outlines and shadow casters, dropped when the plane is far (planeLod.ts) */
  lod?: PlaneLodParts;
}

/** What the engine knows about each pilot of the room (from the lobby state). */
export interface RoomPlayerMeta {
  nickname: string;
  isBot: boolean;
  team: TeamId;
  planeId: PlaneId;
  paintId: PaintId;
  stickerId: StickerId;
  maxHp: number;
  /** false while the pilot reloads or lost its connection (its plane is on autopilot) */
  connected: boolean;
}
