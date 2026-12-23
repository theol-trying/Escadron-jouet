import * as THREE from 'three';
import { HitWords, impactWord } from './hitWords';
import { Wrecks } from './wrecks';
import { Catapults } from './catapults';
import { rumble } from '../input/rumble';
import type { RoomPhase } from '../../shared/types';
import { mergeStaticRoom } from './maps/mergeStatic';
import { ARENA_SCALE, REMOTE_INTERP_DELAY_MS } from '../../shared/constants';
import { getHingeDoorAngleAtTime, getPlaneForward, stepPlanePhysics } from '../../shared/flightPhysics';
import { DARK_RULE_LIGHT, MINI_PLANE_SCALE, mapForDayRule, planeHitboxRadius, type ActiveDayRule } from '../../shared/dayRules';
import { a11y, teamPaint } from '../settings/accessibility';
import { MAPS } from '../../shared/maps/index';
import type { MapDefinition } from '../../shared/maps/types';
import { isObjectiveMode, isSockSteal, roundDuration } from '../../shared/objectives';
import type { SockRoomState } from '../../shared/sockSteal';
import { PLANE_ARCHETYPES } from '../../shared/planes';
import { getCatPaw, getCatPose, getRoomEvent } from '../../shared/roomEvents';
import type {
  GameModeId,
  HitFeedbackEvent,
  MapId,
  PlaneId,
  PlaneSimState,
  PlayerCosmetics,
  PlayerInputState,
  PlayerLobbyInfo,
  SnapshotPayload,
  SnapshotPlane,
} from '../../shared/types';
import { HONK_SHOW_MS, SIGNAL_SHOW_MS, SPLASH_TARGET } from '../../shared/types';
import { ChristmasDecor } from './christmasDecor';
import { festive } from '../season';
import { Director, type DirectorCandidate, type DirectorShot } from './director';
import { navLightGlows, strobePhase } from './navLights';
import { music } from '../audio/music';
import { soundEngine } from '../audio/soundEngine';
import { computeAimAssist } from './aimAssist';
import { CameraRig } from './cameraRig';
import { CatVisual } from './catModel';
import { RoomEventVisuals } from './roomEventVisuals';
import { NightLook } from './nightLook';
import { GoldenMarbleVisuals } from './goldenMarbleVisuals';
import { MARBLE_TOTAL, touchedMarbles } from '../goldenMarbles';
import { DebrisField } from './debris';
import type {
  ActivePlaneVisual,
  CameraView,
  EngineMode,
  HudFrameData,
  MinimapBlip,
  RoomPlayerMeta,
} from './engineTypes';
import { flightAttitude } from './flightAttitude';
import { projectPlaneLabels, screenEdgeMarker } from './hudProjection';
import { planePower, powersAllowed } from '../../shared/planePowers';
import { applyPlaneLod, collectLodParts } from './planeLod';
import { SnapshotClock } from './snapshotClock';
import { SNAP_DISTANCE, reconcileLocalSim, simFromSnapshot, timersOf, type InputTimers } from './localPrediction';
import { MatchExtrasRenderer } from './m3Visuals';
import { buildDeskScene } from './maps/buildDeskScene';
import type { MapSceneHandles } from './maps/types';
import { ObjectiveRenderer } from './objectives3d';
import { FirecrackerMarker } from './firecracker3d';
import type { FirecrackerRoomState } from '../../shared/firecracker';
import { ObjectiveTracker } from './objectiveTracker';
import { ParticleAndProjectilePool } from './particlePool';
import { buildToyPlane, type BuiltPlaneRig } from './planeBuilder';
import { animatePlaneVisual, createPlaneVisual, detectFlyby, interpolateRemote } from './planeVisuals';
import { Podium, type PodiumEntry } from './podium';
import {
  SCENE_LOADERS,
  addEnvironment,
  addRoomLights,
  applyShadowProfile,
  createRenderer,
  detectSoftwareGl,
  pixelRatioFor,
  roomFog,
  type SceneBuilder,
} from './sceneSetup';
import {
  detectGpu,
  detectGraphicsQuality,
  graphicsProfile,
  type GraphicsProfile,
  type GraphicsQuality,
  type GraphicsQualitySetting,
} from '../settings/graphicsQuality';
import { AutoQualityController, autoStartLevel, loadAutoMemory, saveAutoMemory } from '../settings/autoQuality';
import { setOutlinePixelScale, setRoomOutlinesVisible } from './toonMaterials';
import { NIGHT_SKY_COLOR, blendLighting, mixHex, nightLighting, roomLighting, type RoomLighting } from './maps/roomLighting';
import { TitleTour } from './titleTour';
import { RaceGhostRunner } from './raceGhost';
import {
  FINAL_BLOW_AFTER_MS,
  FINAL_BLOW_BEFORE_MS,
  REPLAY_AFTER_MS,
  REPLAY_BEFORE_MS,
  ReplayBuffer,
  finalBlowClipTime,
} from './replayBuffer';
import type { TutorialProbe } from '../tutorial/tutorial';
import { WingTrails, type TrailInput } from './wingTrails';
import { GlowFx } from './glowFx';
import { SpeedLines } from './speedLines';
import { FallingParts } from './fallingParts';
import { SmokeFx } from './smokeFx';
import { PlaneShadows } from './planeShadows';
import { ConfettiFx, SparkFx } from './impactFx';
import { inSprinklerSpray, movingColliders, roomContact } from './roomContact';
import { PAINT_PALETTES } from '../../shared/planes';

export type {
  CameraView,
  EngineMode,
  HudFrameData,
  MinimapBlip,
  ObjectiveHud,
  ProjectedLabel,
} from './engineTypes';

// Hangar preview spot on the desk (design units 18, 115, 18), following the arena scale
const HANGAR_SPOT = { x: 18 * ARENA_SCALE, y: 115 * ARENA_SCALE, z: 18 * ARENA_SCALE };

/**
 * The 3D view (Three.js). It shows the title flyover, the hangar, the match and the podium; in a
 * match it predicts our own plane (localPrediction.ts), interpolates the others (planeVisuals.ts),
 * and feeds the HUD every frame. Helpers: camera (cameraRig.ts), objective modes
 * (objectiveTracker.ts), name tags (hudProjection.ts), renderer and lights (sceneSetup.ts).
 */
export class ThreeGameEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private cameraRig: CameraRig;
  private isSoftwareGl: boolean;
  private maxAniso = 4;
  private currentMapId: MapId = 'desk';
  private currentMap: MapDefinition = MAPS.desk;
  /** « Règles du jour »: the rule in force (RoomState.dayRule) */
  private dayRule: ActiveDayRule | null = null;
  private mapHandles: MapSceneHandles;
  /** Pieces of the room merged at its last build (for checks in the console) */
  private roomMerge = { removed: 0, added: 0 };
  private pool: ParticleAndProjectilePool;
  private trails: WingTrails;
  private debris: DebrisField;
  /** Halos: pellets, explosion flashes and shockwaves, hits, muzzle flashes */
  private glow: GlowFx;
  /** Turbo speed streaks around the view */
  private speedLines: SpeedLines;
  /** Plane parts that broke off, tumbling to the floor */
  private fallingParts: FallingParts;
  /** Soft smoke of damaged planes */
  private smoke: SmokeFx;
  /** Dark spot right under each plane (to judge heights) */
  private planeShadows: PlaneShadows;
  /** Plastic confetti of explosions, sparks of planes scraping the room */
  private confetti: ConfettiFx;
  private sparks: SparkFx;
  /** Per plane: when it may throw sparks / water drops again */
  private readonly sparkCooldown = new Map<string, number>();
  private readonly _vel = new THREE.Vector3();
  /** What moves in the room this frame (computed once for every plane's spark check) */
  private frameMoving: import('../../shared/maps/types').MapCollider[] | null = null;
  private podium: Podium | null = null;
  private objectives3d: ObjectiveRenderer;
  private objectiveTracker: ObjectiveTracker;
  private sceneBuilders = new Map<MapId, SceneBuilder>([['desk', buildDeskScene]]);
  /** Room events: lights dimmed during a blackout, the giant cat */
  private lights: Array<{ light: THREE.Light; base: number }>;
  private sun: THREE.DirectionalLight;
  private hemi: THREE.HemisphereLight;
  private lightLevel = 1;
  /** Tail strobe phase of each pilot (so they do not all flash together) */
  private readonly navPhase = new Map<string, number>();
  /** « Qualité graphique »: what the 3D view draws and how finely */
  private profile: GraphicsProfile;
  /** « Auto »: adapts the level to how heavy the game is for this computer (null = level chosen by hand) */
  private autoQuality: AutoQualityController | null = null;
  /** Graphics card timing (EXT_disjoint_timer_query_webgl2) when available: queries waiting for results */
  private gpuTimer: { ext: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number }; pending: WebGLQuery[] } | null = null;
  /** The room was built for another quality level: rebuilt at the next calm moment (not mid-fight) */
  private roomQualityStale = false;
  private cat: CatVisual;
  /** The rooms' own events: flush, rain, bats, car (roomEventVisuals.ts) */
  private roomEventFx: RoomEventVisuals;
  /** Christmas decor (1 December → 6 January): garlands, gifts, snow in the garden */
  private readonly christmas: ChristmasDecor;
  /** Golden marbles hidden in the room (src/goldenMarbles.ts): the ones we have not found yet */
  private marbles: GoldenMarbleVisuals;
  private marblesFound = new Set<string>();
  private onMarbleFound: ((id: string) => void) | null = null;
  /** Night variant of the room (0 = day … 1 = night), eased toward the room's setting */
  private nightLook: NightLook;
  private nightTarget = 0;
  private nightK = 0;
  private dayLight: RoomLighting = roomLighting('desk');
  private nightLight: RoomLighting = nightLighting('desk');
  private skyHex = 0xffffff;
  private fogHex = 0xffffff;
  private readonly _rimBase = new Map<THREE.Light, number>();
  private gameMode: GameModeId = 'last_plane_ffa';
  private readonly podiumAnchor = new THREE.Vector3();
  private confettiTimer = 0;

  private mode: EngineMode = 'title_tour';
  private frameId = 0;
  private disposed = false;
  private lastTickTime = performance.now();
  private elapsedTime = 0;

  // Hangar preview plane
  private hangarPlane: BuiltPlaneRig | null = null;
  private hangarCosmeticsKey = '';

  // Title tour ambient planes
  private titleTour: TitleTour;

  // Active gameplay state
  private localPlayerId: string | null = null;
  private socks: SockRoomState | null = null;
  /** « Pétard à mèche » */
  private firecracker: FirecrackerRoomState | null = null;
  private firecrackerMarker: FirecrackerMarker;
  private fuseTickIn = 0;
  private localSim: PlaneSimState | null = null;
  private localCosmetics: PlayerCosmetics = {
    planeId: 'plastic_jet',
    paintId: 'red',
    stickerId: 'star',
  };
  private pendingInputs: PlayerInputState[] = [];
  /** Room time each pending input was predicted at (replayed under the same wind and moving pieces) */
  private pendingTimes: number[] = [];
  /** Local barrel roll / bump timers just before each pending input (same order) */
  private pendingTimers: InputTimers[] = [];
  /** Our plane drawn between its 30 Hz prediction steps (smooth on fast screens) */
  private readonly predPrevPos = new THREE.Vector3();
  private readonly predPrevQuat = new THREE.Quaternion();
  private readonly predCurrPos = new THREE.Vector3();
  private readonly predCurrQuat = new THREE.Quaternion();
  private predStepAt = 0;
  private predStepMs = 33;
  /** Server corrections of our plane, glided away over a few frames instead of jumping */
  private readonly corrPos = new THREE.Vector3();
  private readonly corrQuat = new THREE.Quaternion();
  /** Room clock, smoothed between server updates (moving pieces, wind, events, sounds) */
  private roomClock = 0;
  /** Server clock of the updates, to draw the other planes (snapshotClock.ts) */
  private readonly snapshotClock = new SnapshotClock();
  private roomClockReady = false;
  /** Round trip to the server (s), for the room clock and prediction timing */
  private rtt = 0.05;
  private readonly _q1 = new THREE.Quaternion();
  private readonly _q2 = new THREE.Quaternion();
  private readonly _p1 = new THREE.Vector3();
  /** Hit feedback: our last confirmed hit, and where the recent shots at us came from */
  private hitMarkAt = -1e9;
  private hitMarkFatal = false;
  /** « Onomatopées » and damage numbers (settings), the last word shown per plane */
  private hitWords!: HitWords;
  private feedback = { comicWords: true, damageNumbers: false };
  private readonly lastWordAt = new Map<string, number>();
  /** « Chute en vrille »: wrecks spinning down and lying on the furniture until the round ends */
  private wrecks!: Wrecks;
  /** « Départ en catapulte » during the countdown */
  private catapults!: Catapults;
  private roomPhase: RoomPhase | null = null;
  /** « Micro-arrêt »: the picture holds still for an instant when we shoot a plane down */
  private hitstopUntil = 0;
  /** « Alerte de verrouillage »: next beep of a missile or a top chasing us */
  private lockBeepIn = 0;
  private missileAlert: HudFrameData['missileAlert'] = null;
  private damageFrom: Array<{ x: number; y: number; z: number; at: number }> = [];
  private inputSeq = 0;
  private localFireVisualCooldown = 0;

  private planeVisuals = new Map<string, ActivePlaneVisual>();
  private roomPlayersMeta = new Map<string, RoomPlayerMeta>();
  private latestSnapshot: SnapshotPayload | null = null;
  /** When the latest snapshot arrived (performance.now), to run the race clock between updates */
  private latestSnapshotAt = 0;
  private raceGhost: RaceGhostRunner;
  /** « Revoir l'action »: the last seconds of updates, our last crash (with its clip once complete), the replay playing */
  private replayBuffer = new ReplayBuffer();
  private lastAttacker: { id: string; at: number } | null = null;
  private crash: { at: number; killerId: string | null; clip: ReplayBuffer | null } | null = null;
  private replay: {
    clip: ReplayBuffer;
    start: number;
    end: number;
    clockStart: number;
    focusId: string | null;
    frameIndex: number;
    /** « Coup de grâce »: slow motion around this hit (clip time), whose explosion is replayed */
    finalBlow?: { at: number; victimId: string; killerId: string | null; boom: boolean };
  } | null = null;
  private readonly _signalDir = new THREE.Vector3();
  /** When each plane was last seen going down (performance.now), to find the round's last hit in the clip */
  private readonly deathAt = new Map<string, number>();
  /** « Signaler un ennemi »: opponents pointed at by the team, until when (performance.now) */
  private readonly signals = new Map<string, number>();
  private readonly honks = new Map<string, number>();
  /** The local plane's power, from the server: share of the cooldown left (0 = ready), effect on */
  private localPower = { cooldown: 0, active: false };
  private spectatorIndex = 0;
  /** Out of the round: the « réalisateur » picks the pilot and the angle, or we choose (← →) */
  private spectatorMode: 'director' | 'follow' = 'director';
  private readonly director = new Director();
  private directorShotNow: DirectorShot = 'chase';
  private directorTargetId: string | null = null;
  /** When each plane last hit someone or got hit (performance.now), and who last hit it, for the director */
  private readonly lastActionAt = new Map<string, number>();
  private readonly lastHitBy = new Map<string, string>();
  private currentSpectatingName = '';
  private destroyedColliderIds = new Set<string>();
  private knownDestroyedProps = new Set<string>();
  private wasSuddenDeath = false;
  private extrasRenderer: MatchExtrasRenderer;

  // Controls input state (updated externally by event listeners)
  public inputState = {
    aimX: 0,
    aimY: 0,
    throttle: 0,
    roll: 0,
    boost: false,
    fire: false,
    useSecondaryQueued: false,
    usePowerQueued: false,
    barrelRollQueued: 0 as -1 | 0 | 1,
    paused: false,
  };

  /** « Premier vol »: what the screen pointer guides to (a prop to shoot, the nearest item), if anything */
  private guide: { prop: string } | { nearestPowerUp: true } | null = null;

  public setGuide(guide: { prop: string } | { nearestPowerUp: true } | null): void {
    this.guide = guide;
  }

  /** « Premier vol »: what our plane is doing right now (read ~10 times a second by the tutorial). */
  public getTutorialProbe(): TutorialProbe | null {
    const sim = this.localSim;
    if (this.mode !== 'playing' || !sim) return null;
    return {
      alive: sim.alive,
      aimX: this.inputState.aimX,
      aimY: this.inputState.aimY,
      throttle: this.inputState.throttle,
      boosting: sim.turboTimer > 0 || (this.inputState.boost && sim.boost > 1),
      rolling: sim.barrelRollTimer > 0,
      secondaryPowerUp: sim.secondaryPowerUp,
      secondaryUses: sim.secondaryUses,
      cockpit: this.cockpitActive,
      destroyedProps: this.knownDestroyedProps,
    };
  }

  private guideTarget(): { x: number; y: number; z: number } | null {
    const g = this.guide;
    if (!g) return null;
    if ('prop' in g) {
      if (this.knownDestroyedProps.has(g.prop)) return null;
      return this.currentMap.destructibles.find((d) => d.id === g.prop) ?? null;
    }
    const sim = this.localSim;
    let best: { x: number; y: number; z: number } | null = null;
    let bestD = Infinity;
    for (const pu of this.latestSnapshot?.powerUps ?? []) {
      const d = sim ? Math.hypot(pu.x - sim.x, pu.y - sim.y, pu.z - sim.z) : 0;
      if (d < bestD) {
        bestD = d;
        best = pu;
      }
    }
    return best;
  }

  /** Light aim assist: 0 = off, otherwise the share of the aiming correction applied (≤ 1). */
  public aimAssistStrength = 0;

  private cameraView: CameraView = 'chase';
  private cockpitActive = false;

  /** « Caméra qui penche » setting (chase view leans with the plane). */
  public setCameraTilt(on: boolean): void {
    this.cameraRig.setTiltEnabled(on);
  }

  public setCameraView(view: CameraView): void {
    this.cameraView = view;
  }

  private hudCallback: ((data: HudFrameData) => void) | null = null;
  private resizeObserver: ResizeObserver;

  // Pre-allocated scratch math objects (Zero-GC in tick)
  private readonly _v1 = new THREE.Vector3();
  private readonly _listenFwd = new THREE.Vector3();
  private readonly _listenUp = new THREE.Vector3();
  /** Projectile ids present in the previous snapshot (new ids = new shots to hear) */
  private heardProjectileIds = new Set<number>();
  private lastShotSoundAt = new Map<string, number>();

  constructor(container: HTMLElement, onHudUpdate: (data: HudFrameData) => void, quality: GraphicsQuality = 'medium') {
    this.container = container;
    this.hudCallback = onHudUpdate;
    this.isSoftwareGl = detectSoftwareGl();
    this.profile = graphicsProfile(this.isSoftwareGl ? 'low' : quality);
    setRoomOutlinesVisible(this.profile.roomOutlines);

    const width = Math.max(320, container.clientWidth || window.innerWidth);
    const height = Math.max(240, container.clientHeight || window.innerHeight);

    this.renderer = createRenderer(container, this.isSoftwareGl, width, height, this.profile);
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(this.currentMap.skyColor);
    this.scene.fog = roomFog(this.currentMapId, this.currentMap.fogColor);
    addEnvironment(this.scene, this.renderer);

    this.camera = new THREE.PerspectiveCamera(70, width / height, 0.5, 950 * ARENA_SCALE);
    this.cameraRig = new CameraRig(this.camera);
    const roomLights = addRoomLights(this.scene, this.isSoftwareGl, this.profile);
    this.lights = roomLights.lights;
    this.sun = roomLights.sun;
    this.hemi = roomLights.hemi;
    this.applyRoomLighting('desk');
    this.cat = new CatVisual(this.scene);
    this.roomEventFx = new RoomEventVisuals(this.scene);
    this.christmas = new ChristmasDecor(this.scene);
    this.marbles = new GoldenMarbleVisuals(this.scene);
    this.marbles.setVisible(false);

    // Build initial 3D world
    this.maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.mapHandles = this.buildMapScene(this.currentMapId);
    this.nightLook = new NightLook(this.scene);
    this.nightLook.attach(this.currentMapId);
    this.rememberRoomColors();
    this.pool = new ParticleAndProjectilePool(this.scene);
    this.glow = new GlowFx(this.scene);
    this.pool.setGlow(this.glow);
    this.scene.add(this.camera); // the speed lines ride on the camera
    this.speedLines = new SpeedLines(this.camera);
    this.fallingParts = new FallingParts(this.scene);
    this.smoke = new SmokeFx(this.scene);
    this.hitWords = new HitWords(this.scene);
    this.catapults = new Catapults(this.scene);
    this.wrecks = new Wrecks(
      this.scene,
      (x, y, z) => this.smoke.puff(x, y, z, 0.75, 3.2, 0.9),
      (x, y, z, colors) => {
        this.confetti.burst(x, y, z, Math.round(50 * this.profile.effects), colors, 55);
        this.pool.spawnBurst(x, y, z, 10, [0x9ca3af, 0x6b7280, 0xfacc15], 40, 1.2, 30, 0.5);
        soundEngine.playConfetti({ x, y, z });
        soundEngine.playWreckThud({ x, y, z });
        if (this.feedback.comicWords) this.hitWords.show('CRAC !', x, y + 4, z, { fill: '#F59E0B', size: 3.6, tilt: -0.15 });
      }
    );
    this.planeShadows = new PlaneShadows(this.scene);
    this.confetti = new ConfettiFx(this.scene);
    this.sparks = new SparkFx(this.scene);
    this.trails = new WingTrails(this.scene);
    this.debris = new DebrisField(this.scene);
    this.objectives3d = new ObjectiveRenderer(this.scene);
    this.firecrackerMarker = new FirecrackerMarker(this.scene);
    this.objectiveTracker = new ObjectiveTracker(this.objectives3d);
    this.extrasRenderer = new MatchExtrasRenderer(this.scene);
    this.titleTour = new TitleTour(this.scene);
    this.raceGhost = new RaceGhostRunner(this.scene);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    // Render frame 0 synchronously so first paint shows the 3D desk scene immediately
    this.updateScene(0.016, performance.now());
    this.renderer.render(this.scene, this.camera);

    this.startLoop();
    // Fetch the other rooms' code once the first screen is up
    window.setTimeout(() => this.preloadScenes(), 2500);
  }

  private handleResize(): void {
    if (this.disposed) return;
    const width = Math.max(320, this.container.clientWidth);
    const height = Math.max(240, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.renderer.render(this.scene, this.camera);
  }

  private buildMapScene(mapId: MapId): MapSceneHandles {
    const handles = (this.sceneBuilders.get(mapId) ?? buildDeskScene)(this.scene, this.maxAniso, { profile: this.profile });
    // The fixed furniture in a few draw calls (by material) instead of one per piece
    this.roomMerge = mergeStaticRoom(handles);
    return handles;
  }

  /**
   * « Qualité graphique »: shadows, pixel density, outlines and the room's extras. With `deferRoom`
   * (Auto changing level during play), the room's extras (grass, light shafts…) are rebuilt at the
   * next calm moment instead of now.
   */
  public setGraphicsQuality(quality: GraphicsQuality, deferRoom = false): void {
    const next = graphicsProfile(this.isSoftwareGl ? 'low' : quality);
    if (next === this.profile) return;
    this.profile = next;
    this.renderer.setPixelRatio(pixelRatioFor(next, this.isSoftwareGl));
    this.handleResize();
    applyShadowProfile(this.renderer, this.scene, this.sun, next, this.isSoftwareGl, deferRoom);
    setRoomOutlinesVisible(next.roomOutlines);
    if (deferRoom) this.roomQualityStale = true;
    else if (this.sceneBuilders.has(this.currentMapId)) this.applyMapScene(this.currentMapId);
  }

  /** The player's « Qualité graphique » setting: a fixed level, or Auto (adapts while playing). */
  public configureQuality(setting: GraphicsQualitySetting): void {
    if (setting !== 'auto' || this.isSoftwareGl) {
      this.autoQuality = null;
      this.setGraphicsQuality(setting === 'auto' ? 'low' : setting);
      return;
    }
    const gpu = detectGpu();
    const memory = loadAutoMemory();
    const start = autoStartLevel(detectGraphicsQuality(gpu.name, gpu.software), gpu.name, memory);
    this.autoQuality = new AutoQualityController(start, gpu.name, memory?.gpu === gpu.name ? memory.failed : []);
    this.setGraphicsQuality(start);
    if (!this.gpuTimer) {
      const gl = this.renderer.getContext();
      const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2') as { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
      if (ext && 'createQuery' in gl) this.gpuTimer = { ext, pending: [] };
    }
  }

  /** Level currently drawn (what Auto settled on, or the chosen one). */
  public getGraphicsQuality(): GraphicsQuality {
    return this.profile.quality;
  }

  /**
   * Auto, once per frame: measures this frame (graphics card time when available) and changes level
   * when the controller decides. Only while playing in a visible tab.
   */
  private measureForAuto(frameMs: number, render: () => void): void {
    const auto = this.autoQuality;
    if (!auto || this.mode !== 'playing' || document.hidden) {
      auto?.pause();
      render();
      return;
    }
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const timer = this.gpuTimer;
    let query: WebGLQuery | null = null;
    if (timer && timer.pending.length < 4) {
      query = gl.createQuery();
      if (query) gl.beginQuery(timer.ext.TIME_ELAPSED_EXT, query);
    }
    render();
    if (timer && query) {
      gl.endQuery(timer.ext.TIME_ELAPSED_EXT);
      timer.pending.push(query);
    }
    // Results arrive a frame or two later
    while (timer && timer.pending.length > 0) {
      const q = timer.pending[0];
      if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) break;
      if (!gl.getParameter(timer.ext.GPU_DISJOINT_EXT)) auto.gpuSample(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6);
      gl.deleteQuery(q);
      timer.pending.shift();
    }
    const decision = auto.frameSample(frameMs);
    if (!decision) return;
    saveAutoMemory(auto.memory());
    if (decision.level !== this.profile.quality) this.setGraphicsQuality(decision.level, true);
  }

  /** Loads the other rooms' scene code in the background so switching rooms is instant. */
  private preloadScenes(): void {
    for (const id of Object.keys(SCENE_LOADERS) as MapId[]) {
      if (this.sceneBuilders.has(id)) continue;
      void SCENE_LOADERS[id]()
        .then((b) => this.sceneBuilders.set(id, b))
        .catch(() => {
          // offline or blocked: loaded again when the room is actually needed
        });
    }
  }

  public setMap(mapId: MapId): void {
    if (this.currentMapId === mapId) return;
    // Gameplay data (prediction, objectives, events) switches right away…
    this.currentMapId = mapId;
    this.currentMap = mapForDayRule(MAPS[mapId] ?? MAPS.desk, this.dayRule);
    this.objectives3d.configure(this.gameMode, this.currentMap);
    this.destroyedColliderIds.clear();
    this.knownDestroyedProps.clear();
    // …the 3D scene as soon as its code is loaded (usually already preloaded)
    if (this.sceneBuilders.has(mapId)) {
      this.applyMapScene(mapId);
    } else {
      void SCENE_LOADERS[mapId]().then((builder) => {
        this.sceneBuilders.set(mapId, builder);
        if (!this.disposed && this.currentMapId === mapId) this.applyMapScene(mapId);
      });
    }
  }

  /** Each room's daylight (sun direction so shadows agree with the light shafts) and its night variant. */
  private applyRoomLighting(mapId: MapId): void {
    this.dayLight = roomLighting(mapId);
    this.nightLight = nightLighting(mapId);
    const L = this.dayLight;
    const d = this._v1.set(L.sunDir[0], L.sunDir[1], L.sunDir[2]).normalize();
    this.sun.position.copy(d).multiplyScalar(-340 * ARENA_SCALE);
    this.sun.target.position.set(0, 0, 0);
    this.applyLightingBlend();
  }

  /** Sun / moon and sky fill colours and strengths for the current day ↔ night amount. */
  private applyLightingBlend(): void {
    const L = blendLighting(this.dayLight, this.nightLight, this.nightK);
    this.sun.color.setHex(L.sunColor);
    this.hemi.color.setHex(L.skyColor);
    this.hemi.groundColor.setHex(L.groundColor);
    for (const l of this.lights) {
      if (l.light === this.sun) l.base = L.sunIntensity;
      else if (l.light === this.hemi) l.base = L.hemiIntensity;
      else {
        // Rim light: a touch stronger and bluer at night (keeps the planes' outlines readable)
        if (!this._rimBase.has(l.light)) this._rimBase.set(l.light, l.base);
        l.base = (this._rimBase.get(l.light) ?? l.base) * (1 + 0.35 * this.nightK);
      }
      l.light.intensity = l.base * this.lightLevel;
    }
    // The studio reflections of the shiny toys dim with the room, and the whole picture a little
    this.scene.environmentIntensity = 1 - 0.6 * this.nightK;
    this.renderer.toneMappingExposure = 1.08 * (1 - 0.14 * this.nightK);
  }

  private rememberRoomColors(): void {
    this.skyHex = new THREE.Color(this.currentMap.skyColor).getHex();
    this.fogHex = new THREE.Color(this.currentMap.fogColor).getHex();
  }

  /**
   * « Règles du jour »: the rule in force this round. « Chat en folie » plays the room flagged for it (same
   * clock as the server), « Nuit noire » keeps the lights low, « Que des missiles » has no gun.
   */
  public setDayRule(rule: ActiveDayRule | null): void {
    if (this.dayRule === rule) return;
    this.dayRule = rule;
    this.currentMap = mapForDayRule(MAPS[this.currentMapId] ?? MAPS.desk, rule);
  }

  /** Night variant of the room (host setting « Jour / Nuit / Au hasard »); eased over a second. */
  public setNight(night: boolean): void {
    this.nightTarget = night ? 1 : 0;
  }

  private applyMapScene(mapId: MapId): void {
    this.roomQualityStale = false;
    this.mapHandles.dispose();
    this.mapHandles = this.buildMapScene(mapId);
    this.christmas.setMap(this.currentMap, festive.christmas);
    this.nightLook.attach(mapId);
    this.rememberRoomColors();
    this.applyRoomLighting(mapId);
    this.scene.background = new THREE.Color(this.currentMap.skyColor);
    this.scene.fog = roomFog(mapId, this.currentMap.fogColor);
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }
    this.updateScene(0.016, performance.now());
    this.renderer.render(this.scene, this.camera);
  }

  private readonly _rainSky = new THREE.Color(0x8b9bb0);

  private updateRoomEvents(dt: number, planes: ActivePlaneVisual[] = []): HudFrameData['roomEvent'] {
    const t = this.roomTime();
    const playing = this.mode === 'playing';
    const ev = playing ? getRoomEvent(this.currentMap, t) : null;
    // The cat (if any) swats on the shared clock and watches the nearest plane
    this.cat.update(
      playing ? getCatPose(this.currentMap, t) : null,
      this.elapsedTime,
      playing ? getCatPaw(this.currentMap, t) : null,
      planes.map((p) => p.interpPos)
    );

    // The room's own event (flush, rain, bats, car; the garage door follows the room clock by itself)
    this.roomEventFx.setVisible(true);
    const own = this.roomEventFx.update(this.currentMap, t, dt, playing, this.glow, this.lightLevel);
    this.christmas.update(dt, this.elapsedTime);
    // Night: the sky, the fog and the lights ease toward the moonlit look
    if (this.nightK !== this.nightTarget) {
      const step = dt * 0.9;
      this.nightK = this.nightTarget > this.nightK ? Math.min(this.nightTarget, this.nightK + step) : Math.max(this.nightTarget, this.nightK - step);
      this.applyLightingBlend();
    }
    const k = this.nightK;
    // Overcast sky during the shower
    if (this.scene.background instanceof THREE.Color) {
      const overcast = Math.min(1, (1 - own.light) / 0.4);
      this.scene.background.setHex(mixHex(this.skyHex, NIGHT_SKY_COLOR, k));
      if (overcast > 0) this.scene.background.lerp(this._rainSky, 0.6 * overcast * (1 - 0.8 * k));
    }
    if (this.scene.fog instanceof THREE.Fog) this.scene.fog.color.setHex(mixHex(this.fogHex, 0x141b36, 0.82 * k));

    // Blackout: lights fade down to a dim glow, then come back (the rain darkens the garden a little)
    const target = (ev?.kind === 'blackout' ? 0.16 : 1) * own.light * (this.dayRule === 'dark' && playing ? DARK_RULE_LIGHT : 1);
    this.lightLevel += (target - this.lightLevel) * Math.min(1, dt * 4);
    for (const l of this.lights) l.light.intensity = l.base * this.lightLevel;
    // The room's own lamps go out too (bedside lamp, bulb, neon tubes)
    for (const l of this.mapHandles.roomLights ?? []) l.light.intensity = l.base * this.lightLevel;
    this.mapHandles.setPower?.(this.lightLevel);
    this.nightLook.update(k, this.elapsedTime, this.lightLevel, this.glow);

    let fridgeOpening = false;
    if (this.currentMapId === 'kitchen' && this.mode === 'playing') {
      fridgeOpening = getHingeDoorAngleAtTime(-1.18, 10, t) !== 0;
    }
    if (ev) return ev.kind;
    return fridgeOpening ? 'fridge' : null;
  }

  /** Golden marbles already found on this device, and who to tell when one more is picked up. */
  public setGoldenMarbles(found: Iterable<string>, onFound: (id: string) => void): void {
    this.marblesFound = new Set(found);
    this.onMarbleFound = onFound;
    this.marbles.setFound(this.marblesFound);
  }

  /** Our plane flies through a golden marble: sparkle, chime, saved by the app. */
  private pickMarbles(pos: THREE.Vector3): void {
    for (const id of touchedMarbles(this.currentMap, pos.x, pos.y, pos.z, this.marblesFound)) {
      this.marblesFound.add(id);
      this.marbles.setFound(this.marblesFound);
      this.glow.flash(pos.x, pos.y, pos.z, 26, 0xffd54a, 0.5, 1.6);
      this.glow.shockwave(pos.x, pos.y, pos.z, 30, 0xffe08a, 0.5);
      this.confetti.burst(pos.x, pos.y, pos.z, Math.round(30 * this.profile.effects), [0xfacc15, 0xfde68a, 0xffffff], 45);
      soundEngine.playMarble(this.marblesFound.size >= MARBLE_TOTAL);
      this.onMarbleFound?.(id);
    }
  }

  /** « Vole la chaussette »: where the socks are (from the room state). */
  public setSocks(socks: SockRoomState | null): void {
    this.socks = socks;
  }

  /** « Pétard à mèche »: who carries the firecracker (from the room state). */
  public setFirecracker(state: FirecrackerRoomState | null): void {
    this.firecracker = state;
  }

  /** « Pétard à mèche »: the firecracker on top of its carrier; our own fuse sizzles. */
  private updateFirecracker(dt: number): void {
    const f = this.firecracker;
    const pv = f?.carrierId && this.mode === 'playing' ? this.planeVisuals.get(f.carrierId) : undefined;
    if (!f || !pv || !pv.rig.root.visible || f.blowsAtTimer == null) {
      this.firecrackerMarker.update(null, 0, this.elapsedTime);
      return;
    }
    const left = Math.max(0, (this.latestSnapshot?.roundTimer ?? 0) - f.blowsAtTimer);
    const urgency = 1 - Math.min(1, left / 20);
    this.firecrackerMarker.update(pv.rig.root.position, urgency, this.elapsedTime);
    if (f.carrierId === this.localPlayerId) {
      this.fuseTickIn -= dt;
      if (this.fuseTickIn <= 0) {
        soundEngine.playFuseTick(urgency);
        this.fuseTickIn = 0.45 - urgency * 0.33;
      }
    }
  }

  /** Game mode of the room (objective modes show rings / the king zone). */
  public setGameMode(mode: GameModeId): void {
    this.gameMode = mode;
    this.objectives3d.configure(mode, this.currentMap);
  }

  /** End of match: top-3 planes on a toy podium floating in the room, camera orbiting around. */
  public showPodium(entries: PodiumEntry[]): void {
    this.podium?.dispose();
    this.podium = new Podium(entries);
    const hb = this.currentMap.hardBounds;
    // Open air in the upper part of the room, where the planes usually fly
    this.podiumAnchor.set(0, hb.minY + (hb.maxY - hb.minY) * 0.6, 0);
    this.podium.group.position.copy(this.podiumAnchor);
    this.scene.add(this.podium.group);
    this.setMode('podium');
  }

  public setMode(mode: EngineMode, cosmetics?: PlayerCosmetics): void {
    this.mode = mode;
    // A level changed by Auto during play: the room's extras follow now (menus, podium, new match)
    if (this.roomQualityStale) {
      this.roomQualityStale = false;
      applyShadowProfile(this.renderer, this.scene, this.sun, this.profile, this.isSoftwareGl);
      if (this.sceneBuilders.has(this.currentMapId)) this.applyMapScene(this.currentMapId);
    }
    this.objectives3d.setVisible(mode === 'playing' && (isObjectiveMode(this.gameMode) || isSockSteal(this.gameMode)));
    if (mode !== 'podium' && this.podium) {
      this.podium.dispose();
      this.podium = null;
    }

    this.titleTour.setVisible(mode === 'title_tour');
    this.roomEventFx.setVisible(mode === 'playing' || mode === 'podium');
    this.marbles.setVisible(mode === 'playing');
    if (mode !== 'playing') this.planeShadows.clear();

    // Show/hide hangar plane
    if (mode === 'hangar_preview' && cosmetics) {
      this.updateHangarPlane(cosmetics);
      if (this.hangarPlane) this.hangarPlane.root.visible = true;
    } else if (this.hangarPlane) {
      this.hangarPlane.root.visible = false;
    }

    // Show/hide match planes
    for (const pv of this.planeVisuals.values()) {
      pv.rig.root.visible = mode === 'playing';
    }

    if (mode !== 'playing') {
      this.pool.syncProjectiles([]);
    } else {
      this.cameraRig.snapNextFrame();
    }
    this.updateScene(0.016, performance.now());
    this.renderer.render(this.scene, this.camera);
  }

  public updateHangarPlane(cosmetics: PlayerCosmetics): void {
    const key = `${cosmetics.planeId}_${cosmetics.paintId}_${cosmetics.stickerId}`;
    if (this.hangarPlane && this.hangarCosmeticsKey === key) return;

    if (this.hangarPlane) {
      this.scene.remove(this.hangarPlane.root);
      this.hangarPlane.dispose();
    }
    this.hangarPlane = buildToyPlane(cosmetics.planeId, cosmetics.paintId, cosmetics.stickerId);
    this.hangarPlane.root.position.set(HANGAR_SPOT.x, HANGAR_SPOT.y - 1, HANGAR_SPOT.z);
    this.hangarPlane.root.scale.setScalar(1.45);
    this.hangarPlane.root.visible = this.mode === 'hangar_preview';
    this.hangarCosmeticsKey = key;
    this.scene.add(this.hangarPlane.root);
  }

  public setLocalPlayer(
    playerId: string | null,
    cosmetics: PlayerCosmetics,
    options?: { preserveSim?: boolean }
  ): void {
    this.localPlayerId = playerId;
    this.localCosmetics = { ...cosmetics };
    if (!options?.preserveSim) {
      this.localSim = null;
      this.pendingInputs.length = 0;
      this.pendingTimes.length = 0;
      this.pendingTimers.length = 0;
    }
  }

  public updateLocalCosmetics(cosmetics: PlayerCosmetics): void {
    this.localCosmetics = { ...cosmetics };
  }

  public syncRoomPlayers(players: PlayerLobbyInfo[]): void {
    const validIds = new Set<string>();
    for (const p of players) {
      validIds.add(p.id);
      const arch = PLANE_ARCHETYPES[p.cosmetics.planeId] ?? PLANE_ARCHETYPES.plastic_jet;
      this.roomPlayersMeta.set(p.id, {
        nickname: p.nickname,
        isBot: p.isBot,
        team: p.team,
        planeId: p.cosmetics.planeId,
        paintId: p.cosmetics.paintId,
        stickerId: p.cosmetics.stickerId,
        // (« Survie »: improvement cards, the boss)
        maxHp: p.maxHp ?? arch.maxHp,
        connected: p.connected,
      });
      if (p.id === this.localPlayerId) {
        this.localCosmetics = { ...p.cosmetics };
      }
    }
    for (const id of Array.from(this.roomPlayersMeta.keys())) {
      if (!validIds.has(id)) {
        this.roomPlayersMeta.delete(id);
      }
    }
  }

  public resetMatchVisuals(): void {
    this.hitWords.clear();
    this.wrecks.clear();
    this.catapults.clear();
    this.missileAlert = null;
    this.trails.clear();
    this.debris.clear();
    this.glow.clear();
    this.fallingParts.clear();
    this.smoke.clear();
    this.confetti.clear();
    this.sparks.clear();
    this.sparkCooldown.clear();
    for (const pv of this.planeVisuals.values()) {
      this.scene.remove(pv.rig.root);
      pv.rig.dispose();
    }
    this.planeVisuals.clear();
    this.localSim = null;
    this.pendingInputs.length = 0;
    this.pendingTimes.length = 0;
    this.pendingTimers.length = 0;
    this.latestSnapshot = null;
    this.roomClockReady = false;
    this.snapshotClock.reset();
    this.destroyedColliderIds.clear();
    this.knownDestroyedProps.clear();
    // (the music sped up by a sudden death goes back to its normal pace)
    music.setIntensity(false);
    this.wasSuddenDeath = false;
    for (const group of this.mapHandles.destructibleGroups.values()) {
      group.visible = true;
    }
    this.extrasRenderer.syncAndAnimate(this.elapsedTime, [], [], null, false);
    this.replayBuffer.clear();
    this.crash = null;
    this.replay = null;
    this.deathAt.clear();
    this.signals.clear();
    this.lastActionAt.clear();
    this.lastHitBy.clear();
    this.director.reset();
    this.lastAttacker = null;
  }

  /**
   * « Coup de grâce »: the hit that ended the round, replayed in slow motion (every client from its
   * own record of the last seconds), following the shooter — or the pilot who crashed.
   */
  public playFinalBlow(victimId: string, killerId: string | null): void {
    if (this.mode !== 'playing' || this.replay?.finalBlow) return;
    // The fatal hit arrives just before the end of the round (no update follows it)
    const at = this.deathAt.get(victimId);
    if (at === undefined || performance.now() - at > 4000) return;
    const start = at - FINAL_BLOW_BEFORE_MS;
    if (!this.replayBuffer.spans(start, at - 250)) return;
    if (this.replay) this.stopReplay();
    this.replay = {
      clip: this.replayBuffer.copyWindow(start, at + FINAL_BLOW_AFTER_MS),
      start,
      end: at + FINAL_BLOW_AFTER_MS,
      clockStart: performance.now(),
      focusId: killerId && this.planeVisuals.has(killerId) ? killerId : victimId,
      frameIndex: -1,
      finalBlow: { at, victimId, killerId, boom: false },
    };
    // The live burst gives way to the replayed one
    this.confetti.clear();
    this.glow.clear();
    this.fallingParts.clear();
    this.debris.clear();
    this.cameraRig.snapNextFrame();
  }

  /** « Signaler un ennemi »: a teammate (or we) pointed at this opponent: it is marked for a while. */
  /** A pilot sounded its horn: a horn icon over its plane for a moment. */
  public markHonk(playerId: string): void {
    this.honks.set(playerId, performance.now() + HONK_SHOW_MS);
  }

  private isHonking(id: string): boolean {
    const until = this.honks.get(id);
    if (until === undefined) return false;
    if (performance.now() > until) {
      this.honks.delete(id);
      return false;
    }
    return true;
  }

  public markSignal(targetId: string): void {
    this.signals.set(targetId, performance.now() + SIGNAL_SHOW_MS);
  }

  private isSignaled(id: string): boolean {
    const until = this.signals.get(id);
    if (until === undefined) return false;
    if (performance.now() > until) {
      this.signals.delete(id);
      return false;
    }
    return true;
  }

  /**
   * « Signaler un ennemi »: the opponent closest to the centre of the view (within ~14°), still
   * flying, or null. Our team decides who is an opponent (everyone when we have none).
   */
  public pickSignalTarget(): string | null {
    if (this.mode !== 'playing' || !this.localPlayerId) return null;
    const myTeam = this.latestSnapshot?.planes.find((p) => p.id === this.localPlayerId)?.team ?? 'none';
    const camPos = this.camera.position;
    const fwd = this.camera.getWorldDirection(this._signalDir);
    let best: string | null = null;
    let bestAngle = 0.25;
    for (const pv of this.planeVisuals.values()) {
      if (pv.id === this.localPlayerId || !pv.rig.root.visible) continue;
      const data = pv.buffer[pv.buffer.length - 1]?.data;
      if (!data?.alive || (myTeam !== 'none' && data.team === myTeam)) continue;
      const dx = pv.interpPos.x - camPos.x;
      const dy = pv.interpPos.y - camPos.y;
      const dz = pv.interpPos.z - camPos.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist < 1 || dist > 1400) continue;
      const angle = Math.acos(Math.max(-1, Math.min(1, (dx * fwd.x + dy * fwd.y + dz * fwd.z) / dist)));
      if (angle < bestAngle) {
        bestAngle = angle;
        best = pv.id;
      }
    }
    return best;
  }

  /** What the director knows of each plane still flying: health, closest opponent, last action. */
  private directorCandidates(planes: readonly ActivePlaneVisual[], now: number): DirectorCandidate[] {
    const out: DirectorCandidate[] = [];
    for (const pv of planes) {
      if (pv.id === this.localPlayerId) continue;
      const data = pv.buffer[pv.buffer.length - 1]?.data;
      if (!data) continue;
      let nearest = Infinity;
      for (const other of planes) {
        if (other === pv) continue;
        const od = other.buffer[other.buffer.length - 1]?.data;
        if (!od || (data.team !== 'none' && od.team === data.team)) continue;
        nearest = Math.min(nearest, pv.interpPos.distanceTo(other.interpPos));
      }
      const at = this.lastActionAt.get(pv.id);
      out.push({
        id: pv.id,
        hpRatio: data.hp / Math.max(1, this.roomPlayersMeta.get(pv.id)?.maxHp ?? 100),
        nearestFoeDist: nearest,
        sinceAction: at === undefined ? Infinity : (now - at) / 1000,
      });
    }
    return out;
  }

  /** « Survie »: health of the giant bumblebee while it flies (for its bar at the top of the screen). */
  private bossHealth(): { hp: number; maxHp: number } | null {
    for (const [id, meta] of this.roomPlayersMeta) {
      if (meta.planeId !== 'bumblebee') continue;
      const plane = this.latestSnapshot?.planes.find((p) => p.id === id);
      if (!plane || !plane.alive) return null;
      return { hp: plane.hp, maxHp: meta.maxHp };
    }
    return null;
  }

  /** The next round starts: the slow motion (if still on) gives way to the live match. */
  public endFinalBlow(): void {
    if (this.replay?.finalBlow) this.stopReplay();
  }

  /** « Revoir l'action »: starts (or stops) the replay of the seconds before our last crash. */
  public toggleReplay(): void {
    if (this.replay) {
      this.stopReplay();
      return;
    }
    const crash = this.crash;
    if (!crash?.clip || this.localSim?.alive || this.mode !== 'playing') return;
    this.replay = {
      clip: crash.clip,
      start: crash.at - REPLAY_BEFORE_MS,
      end: crash.at + REPLAY_AFTER_MS,
      clockStart: performance.now(),
      focusId: crash.killerId ?? this.localPlayerId,
      frameIndex: -1,
    };
    this.cameraRig.snapNextFrame();
  }

  /** While a replay plays, our controls are not sent (the plane flies straight, spawn-protected). */
  public isReplaying(): boolean {
    return this.replay !== null;
  }

  private stopReplay(): void {
    this.replay = null;
    this.pool.syncProjectiles(this.latestSnapshot?.projectiles ?? []);
    this.cameraRig.snapNextFrame();
  }

  public cycleSpectator(dir: -1 | 1): void {
    // Q/D also steer: only switch the watched pilot when the local plane is out of the round
    if (this.localSim?.alive) return;
    if (this.spectatorMode === 'director') {
      // Taking over: start from the pilot the director was showing
      this.spectatorMode = 'follow';
      const ids = this.livingIds();
      const at = this.directorTargetId ? ids.indexOf(this.directorTargetId) : -1;
      if (at >= 0) {
        this.spectatorIndex = at;
        return;
      }
    }
    this.spectatorIndex += dir;
  }

  /** Out of the round: « réalisateur » ↔ chosen pilot (the camera key). Returns false in flight. */
  public toggleSpectatorMode(): boolean {
    if (this.mode !== 'playing' || this.localSim?.alive !== false) return false;
    this.spectatorMode = this.spectatorMode === 'director' ? 'follow' : 'director';
    if (this.spectatorMode === 'director') this.director.reset();
    this.cameraRig.snapNextFrame();
    return true;
  }

  public isDirectorActive(): boolean {
    return this.spectatorMode === 'director';
  }

  /** Planes still flying, in the order the spectator cycles through them. */
  private livingIds(): string[] {
    const ids: string[] = [];
    for (const pv of this.planeVisuals.values()) {
      if (pv.id !== this.localPlayerId && pv.buffer[pv.buffer.length - 1]?.data.alive) ids.push(pv.id);
    }
    return ids;
  }

  public ingestSnapshot(snapshot: SnapshotPayload): void {
    // A new round (its clock starts again): the items the server cleared must not all burst
    if (this.latestSnapshot && snapshot.roundTimer > this.latestSnapshot.roundTimer + 1) {
      this.extrasRenderer.resetTracking();
    }
    this.latestSnapshot = snapshot;
    this.latestSnapshotAt = performance.now();
    const now = performance.now();
    this.snapshotClock.note(snapshot.serverTime, now);
    this.replayBuffer.push(now, snapshot);

    // Our crash is complete once a little of what followed has arrived: keep that clip
    if (this.crash && !this.crash.clip && now >= this.crash.at + REPLAY_AFTER_MS) {
      this.crash.clip = this.replayBuffer.copyWindow(this.crash.at - REPLAY_BEFORE_MS, this.crash.at + REPLAY_AFTER_MS);
    }

    const seenIds = new Set<string>();
    for (const pData of snapshot.planes) {
      seenIds.add(pData.id);
      const isLocal = pData.id === this.localPlayerId;
      const meta = this.roomPlayersMeta.get(pData.id);
      const planeId = meta?.planeId ?? (isLocal ? this.localCosmetics.planeId : 'plastic_jet');
      const paintId = meta?.paintId ?? (isLocal ? this.localCosmetics.paintId : 'red');
      const stickerId = meta?.stickerId ?? (isLocal ? this.localCosmetics.stickerId : 'star');
      const cosmeticsKey = `${planeId}_${paintId}_${stickerId}_${pData.team}`;
      let pv = this.planeVisuals.get(pData.id);

      if (!pv || pv.cosmeticsKey !== cosmeticsKey) {
        if (pv) {
          this.scene.remove(pv.rig.root);
          pv.rig.dispose();
        }
        pv = createPlaneVisual(pData, planeId, paintId, stickerId, cosmeticsKey, this.mode === 'playing');
        this.scene.add(pv.rig.root);
        this.planeVisuals.set(pData.id, pv);
      }

      // (on the server's clock: network jitter does not shake the planes)
      pv.buffer.push({ time: snapshot.serverTime, data: pData });
      while (pv.buffer.length > 10) pv.buffer.shift();

      // Detect elimination transition for cartoon POP burst
      if (pv.wasAlive && !pData.alive) {
        // (the fatal hit, received just before, already gave the exact moment)
        const hitAt = this.deathAt.get(pData.id);
        if (hitAt === undefined || now - hitAt > 1000) this.deathAt.set(pData.id, now);
        this.pool.spawnBurst(pData.x, pData.y, pData.z, 24, [0xef4444, 0xfacc15, 0x38bdf8, 0xffffff], 72, 2.0, 45, 0.75);
        this.glow.flash(pData.x, pData.y, pData.z, 22, 0xffd27a, 0.45, 0.8);
        this.glow.flash(pData.x, pData.y, pData.z, 10, 0xffffff, 0.18, 1.5);
        this.glow.shockwave(pData.x, pData.y, pData.z, 15, 0xfde68a, 0.5);
        // Plastic confetti in the plane's colours and toy-box colours: a few now, the rest when its
        // wreck, spinning down, hits the furniture below (« chute en vrille »)
        const palette = PAINT_PALETTES[paintId] ?? PAINT_PALETTES.red;
        const tp = teamPaint(pData.team);
        const own = tp ? [tp.primary, tp.secondary] : [palette.primary, palette.secondary];
        const colors = [...own.map((c) => new THREE.Color(c).getHex()), 0xfacc15, 0x38bdf8, 0xf472b6, 0x22c55e, 0xffffff];
        this.confetti.burst(pData.x, pData.y, pData.z, Math.round(25 * this.profile.effects), colors, 50);
        this.spawnWreck(pv, colors);
        soundEngine.playPopExplosion(isLocal ? undefined : { x: pData.x, y: pData.y, z: pData.z });
        const me = this.localSim;
        if (!isLocal && me?.alive && Math.hypot(me.x - pData.x, me.y - pData.y, me.z - pData.z) < 60) rumble('blast');
        if (isLocal) {
          this.cameraRig.shake(0.75);
          const killer = this.lastAttacker && now - this.lastAttacker.at < 6000 ? this.lastAttacker.id : null;
          this.crash = { at: now, killerId: killer, clip: null };
        }
      }
      pv.wasAlive = pData.alive;

      // Reconcile local predicted plane
      if (isLocal) this.reconcileLocal(pData);
    }

    // Remove departed planes
    for (const [id, pv] of this.planeVisuals.entries()) {
      if (!seenIds.has(id)) {
        this.scene.remove(pv.rig.root);
        pv.rig.dispose();
        this.planeVisuals.delete(id);
      }
    }

    // Sync destructible household props
    for (const d of snapshot.destructibles) {
      const group = this.mapHandles.destructibleGroups.get(d.id);
      if (group) {
        group.visible = !d.destroyed;
      }
      if (d.destroyed) {
        const cfg = this.currentMap.destructibles.find((item) => item.id === d.id);
        if (cfg) {
          this.destroyedColliderIds.add(cfg.colliderId);
        }
        if (!this.knownDestroyedProps.has(d.id)) {
          this.knownDestroyedProps.add(d.id);
          if (cfg) {
            // The prop bursts into chunky pieces of its own colours
            this.debris.burst(cfg.x, cfg.y, cfg.z, cfg.radius, DebrisField.colorsOf(group));
            this.pool.spawnBurst(cfg.x, cfg.y, cfg.z, 24, [0xfacc15, 0xef4444, 0x38bdf8, 0xf472b6, 0xffffff], 68, 2.2, 42, 0.75);
            this.glow.flash(cfg.x, cfg.y, cfg.z, cfg.radius * 2.2, 0xffe4a0, 0.35, 0.7);
            this.glow.shockwave(cfg.x, cfg.y, cfg.z, cfg.radius * 1.6, 0xffffff, 0.4);
            this.confetti.burst(cfg.x, cfg.y, cfg.z, Math.round(36 * this.profile.effects), DebrisField.colorsOf(group), 55);
            soundEngine.playConfetti({ x: cfg.x, y: cfg.y, z: cfg.z });
            if (this.feedback.comicWords) this.hitWords.show('CRAC !', cfg.x, cfg.y + cfg.radius + 3, cfg.z, { fill: '#F59E0B', size: 5, tilt: 0.1 });
          }
          soundEngine.playPropBreak(cfg ? { x: cfg.x, y: cfg.y, z: cfg.z } : undefined);
        }
      }
    }

    // Sudden death transition alert
    if (snapshot.suddenDeath && !this.wasSuddenDeath) {
      this.wasSuddenDeath = true;
      soundEngine.playVacuumAlert();
      music.setIntensity(true);
      this.cameraRig.shake(0.55);
    } else if (!snapshot.suddenDeath) {
      if (this.wasSuddenDeath) music.setIntensity(false);
      this.wasSuddenDeath = false;
    }

    // Hear other pilots' new shots where they are fired (own shots are played at input time)
    const currentIds = new Set<number>();
    const nowMs = performance.now();
    for (const p of snapshot.projectiles) {
      currentIds.add(p.id);
      if (this.heardProjectileIds.has(p.id) || p.ownerId === this.localPlayerId) continue;
      const last = this.lastShotSoundAt.get(p.ownerId) ?? 0;
      if (nowMs - last < 70) continue;
      this.lastShotSoundAt.set(p.ownerId, nowMs);
      soundEngine.playPelletShot(p.heavy, { x: p.x, y: p.y, z: p.z });
    }
    this.heardProjectileIds = currentIds;

    // Sync projectiles immediately
    // (during a replay the pellets shown are the replayed ones)
    if (!this.replay) this.pool.syncProjectiles(snapshot.projectiles);
  }

  public ingestHitEvent(ev: HitFeedbackEvent): void {
    // A water bomb bursting: only a splash to show (the planes it reaches get their own hits)
    if (ev.targetId === SPLASH_TARGET) {
      this.waterSplash(ev.x, ev.y, ev.z);
      if (this.feedback.comicWords) this.hitWords.show('PLOUF !', ev.x, ev.y + 5, ev.z, { fill: '#38BDF8', size: 4.2, tilt: 0.12 });
      return;
    }
    this.hitFeedbackExtras(ev);
    const involvesMe = ev.targetId === this.localPlayerId || ev.attackerId === this.localPlayerId;
    if (ev.damage > 0 || ev.fatal) {
      const t = performance.now();
      this.lastActionAt.set(ev.targetId, t);
      if (ev.attackerId) {
        this.lastActionAt.set(ev.attackerId, t);
        if (ev.attackerId !== ev.targetId) this.lastHitBy.set(ev.targetId, ev.attackerId);
      }
    }
    // When a plane goes down (for the « coup de grâce » of the round)
    if (ev.fatal && this.planeVisuals.has(ev.targetId)) this.deathAt.set(ev.targetId, performance.now());
    // Hit feedback for the HUD: our hits (marker on the crosshair), hits on us (from which side)
    if (ev.damage > 0 || ev.fatal) {
      if (ev.attackerId === this.localPlayerId && ev.targetId !== this.localPlayerId) {
        this.hitMarkAt = performance.now();
        this.hitMarkFatal = ev.fatal;
        if (ev.fatal) this.cameraRig.killPunch();
      } else if (ev.targetId === this.localPlayerId && ev.attackerId !== this.localPlayerId) {
        const from = this.planeVisuals.get(ev.attackerId)?.interpPos;
        if (from) {
          this.damageFrom.push({ x: from.x, y: from.y, z: from.z, at: performance.now() });
          if (this.damageFrom.length > 4) this.damageFrom.shift();
        }
      }
    }
    const where = involvesMe ? undefined : { x: ev.x, y: ev.y, z: ev.z };
    if (ev.targetId === this.localPlayerId && ev.attackerId !== ev.targetId) {
      this.lastAttacker = { id: ev.attackerId, at: performance.now() };
    }
    if (ev.damage <= 0 && !ev.fatal) {
      // Absorbed (spawn protection, bubble shield) or repair: light spark only — no hit flash or
      // camera shake, and a sound that says why nothing happened.
      this.pool.spawnBurst(ev.x, ev.y, ev.z, 4, [0xbae6fd, 0xffffff], 50, 1.0, 20, 0.25);
      this.glow.flash(ev.x, ev.y, ev.z, 7, 0x7dd3fc, 0.2, 0.6);
      if (ev.attackerId !== ev.targetId) {
        const target = this.planeVisuals.get(ev.targetId)?.buffer.at(-1)?.data;
        if (target?.invuln) soundEngine.playDeflect(where);
        else soundEngine.playShieldBoing(where);
      }
      return;
    }
    this.pool.spawnBurst(ev.x, ev.y, ev.z, ev.fatal ? 18 : 7, [0xfacc15, 0xf97316, 0xffffff], 50, 1.3, 20, 0.35);
    this.glow.flash(ev.x, ev.y, ev.z, ev.fatal ? 16 : 9, 0xffb347, 0.22, 0.9);
    const pv = this.planeVisuals.get(ev.targetId);
    if (pv) {
      pv.hitFlashTimer = 0.08;
    }
    // Our own hits are played up front; other duels are heard from where they happen
    soundEngine.playHit(where);
    if (ev.targetId === this.localPlayerId) {
      this.cameraRig.shake(ev.fatal ? 0.8 : 0.35);
    }
  }

  /** Navigation lights of one plane: soft by day, bright when the lights are out. */
  private addNavLights(pv: ActivePlaneVisual, planeId: PlaneId): void {
    // Bright when the lights are out, and at night
    const darkness = Math.max(0, Math.min(1, Math.max((1 - this.lightLevel) / 0.84, 0.75 * this.nightK)));
    let phase = this.navPhase.get(pv.id);
    if (phase === undefined) {
      phase = strobePhase(pv.id);
      this.navPhase.set(pv.id, phase);
    }
    for (const g of navLightGlows(planeId, this.elapsedTime, phase, darkness)) {
      this._v1.set(g.x, g.y, g.z).applyQuaternion(pv.interpQuat).add(pv.interpPos);
      this.glow.add(this._v1.x, this._v1.y, this._v1.z, g.size, g.hex, g.intensity);
    }
  }

  /** A water bomb bursting: blue drops, a ring of water and a splash. */
  /** « Onomatopées », damage numbers, the hold on our kills and the gamepad rumble of a hit. */
  private hitFeedbackExtras(ev: HitFeedbackEvent): void {
    const now = performance.now();
    const mine = ev.attackerId === this.localPlayerId && ev.targetId !== this.localPlayerId;
    const onMe = ev.targetId === this.localPlayerId && ev.attackerId !== this.localPlayerId;
    if (ev.damage > 0 || ev.fatal) {
      if (mine && ev.fatal) {
        if (!a11y.reduceEffects) this.hitstopUntil = now + 60;
        rumble('kill');
      } else if (onMe) {
        rumble(ev.fatal ? 'blast' : 'hit');
      }
    }
    // One word per plane at a time (a burst of pellets is one « PAF ! »), always for the fatal one
    // (none on our own plane seen from the cockpit: it would cover the whole view)
    const inMyFace = ev.targetId === this.localPlayerId && this.cockpitActive;
    if (this.feedback.comicWords && !inMyFace && (ev.fatal || now - (this.lastWordAt.get(ev.targetId) ?? -1e9) > 380)) {
      this.lastWordAt.set(ev.targetId, now);
      const seed = Math.floor(now / 7);
      const tilt = ((seed % 5) - 2) * 0.08;
      if (ev.damage <= 0 && !ev.fatal) {
        if (ev.attackerId !== ev.targetId) this.hitWords.show('BOING !', ev.x, ev.y + 3, ev.z, { fill: '#7DD3FC', size: 3, tilt });
      } else {
        const w = impactWord(ev.damage, ev.fatal, seed);
        this.hitWords.show(w.text, ev.x, ev.y + (ev.fatal ? 5 : 3), ev.z, { fill: w.fill, size: ev.fatal ? 5.2 : 3.2, tilt });
      }
    }
    // « Chiffres de dégâts »: our hits only
    if (this.feedback.damageNumbers && mine && ev.damage > 0) {
      const side = ((Math.floor(now) % 7) - 3) * 0.5;
      this.hitWords.show(`-${Math.round(ev.damage)}`, ev.x + side, ev.y + 2, ev.z, {
        fill: ev.fatal ? '#EF4444' : ev.damage >= 18 ? '#FACC15' : '#FFFFFF',
        size: ev.fatal ? 3 : 2.1,
        pop: false,
        rise: 9,
        life: 0.85,
      });
    }
  }

  /** « Onomatopées » and « Chiffres de dégâts » settings. */
  public setFeedback(opts: { comicWords: boolean; damageNumbers: boolean }): void {
    this.feedback = { ...opts };
    if (!opts.comicWords && !opts.damageNumbers) this.hitWords.clear();
  }

  /** The room's phase: slingshots during the countdown, launched at « Partez ! ». */
  public setRoomPhase(phase: RoomPhase): void {
    const prev = this.roomPhase;
    this.roomPhase = phase;
    if (prev === 'countdown' && phase === 'playing') {
      if (this.catapults.launch()) {
        soundEngine.playBoing();
        this.cameraRig.killPunch();
      }
    } else if (phase !== 'countdown' && phase !== 'playing') {
      this.catapults.clear();
    }
  }

  private updateCatapults(dt: number): void {
    if (this.roomPhase === 'countdown' && this.mode === 'playing') {
      for (const pv of this.planeVisuals.values()) {
        if (pv.rig.root.visible) this.catapults.set(pv.id, pv.rig.root.position, pv.rig.root.quaternion, pv.rig.root.scale.x);
      }
    }
    this.catapults.update(dt);
  }

  /** A plane goes down: its wreck spins down from where it was, at its speed. */
  private spawnWreck(pv: ActivePlaneVisual, colors: number[]): void {
    if (!pv.rig.root.visible && this.mode !== 'playing') return;
    // Speed from the last two living updates
    const alive = pv.buffer.filter((b) => b.data.alive);
    const a = alive.at(-2);
    const b = alive.at(-1);
    const vel = new THREE.Vector3();
    if (a && b && b.time > a.time) {
      vel.set(b.data.x - a.data.x, b.data.y - a.data.y, b.data.z - a.data.z).divideScalar((b.time - a.time) / 1000);
      if (vel.length() > 400) vel.setLength(400);
    }
    const root = pv.rig.root;
    const wasVisible = root.visible;
    root.visible = true;
    // The wreck starts from the last pose shown
    this.wrecks.spawn(root, vel, colors, this.mapHandles.cameraColliders, 0);
    root.visible = wasVisible;
  }

  /**
   * « Alerte de verrouillage »: a rubber missile or a spinning top flying at us. A beep that speeds
   * up as it comes closer, and an arrow on the HUD.
   */
  private updateMissileAlert(dt: number): void {
    const me = this.localSim;
    const snap = this.latestSnapshot;
    this.missileAlert = null;
    if (this.mode !== 'playing' || !me?.alive || !snap || this.replay) return;
    const myTeam = (this.localPlayerId ? this.planeVisuals.get(this.localPlayerId)?.team : undefined) ?? 'none';
    let best: { dist: number; x: number; y: number; z: number } | null = null;
    for (const p of snap.secondaryProjectiles) {
      if (p.kind !== 'rubber_missile' && p.kind !== 'spinning_top') continue;
      if (p.ownerId === this.localPlayerId || (myTeam !== 'none' && p.team === myTeam)) continue;
      const dx = me.x - p.x;
      const dy = me.y - p.y;
      const dz = me.z - p.z;
      const dist = Math.hypot(dx, dy, dz);
      const speed = Math.hypot(p.vx, p.vy, p.vz);
      if (dist > 320 || dist < 1 || speed < 1) continue;
      const toward = (dx * p.vx + dy * p.vy + dz * p.vz) / (dist * speed);
      if (toward < 0.8) continue;
      if (!best || dist < best.dist) best = { dist, x: p.x, y: p.y, z: p.z };
    }
    if (!best) {
      this.lockBeepIn = 0;
      return;
    }
    const near = 1 - best.dist / 320;
    const v = this._v1.set(best.x, best.y, best.z).applyMatrix4(this.camera.matrixWorldInverse);
    this.missileAlert = { angle: Math.atan2(v.x, -v.z), near };
    this.lockBeepIn -= dt;
    if (this.lockBeepIn <= 0) {
      this.lockBeepIn = 0.09 + 0.5 * (1 - near);
      soundEngine.playLockBeep(near > 0.7);
    }
  }

  private waterSplash(x: number, y: number, z: number): void {
    this.pool.spawnBurst(x, y, z, Math.round(10 + 22 * this.profile.effects), [0x38bdf8, 0x7dd3fc, 0xe0f2fe, 0xffffff], 62, 1.5, 80, 0.7);
    this.glow.flash(x, y, z, 18, 0x7dd3fc, 0.3, 0.9);
    this.glow.shockwave(x, y, z, 42, 0x93c5fd, 0.5);
    soundEngine.playSplash('bomb', { x, y, z });
  }

  private reconcileLocal(auth: SnapshotPlane): void {
    this.localPower = { cooldown: auth.power ?? 0, active: auth.powerActive ?? false };
    const meta = this.roomPlayersMeta.get(auth.id);
    if (meta) {
      this.localCosmetics = {
        planeId: meta.planeId,
        paintId: meta.paintId,
        stickerId: meta.stickerId,
      };
    }
    const arch = PLANE_ARCHETYPES[this.localCosmetics.planeId];
    if (!this.localSim || (!this.localSim.alive && auth.alive)) {
      // First update, or back in flight after a crash: start from the server's state
      this.cameraRig.snapNextFrame();
      this.localSim = simFromSnapshot(auth, arch);
      this.pendingInputs.length = 0;
      this.pendingTimes.length = 0;
      this.pendingTimers.length = 0;
      this.corrPos.set(0, 0, 0);
      this.corrQuat.identity();
      this.predPrevPos.set(auth.x, auth.y, auth.z);
      this.predCurrPos.set(auth.x, auth.y, auth.z);
      this.predPrevQuat.set(auth.qx, auth.qy, auth.qz, auth.qw);
      this.predCurrQuat.copy(this.predPrevQuat);
      return;
    }
    const sim = this.localSim;
    const oldPos = this._p1.set(sim.x, sim.y, sim.z);
    const oldQuat = this._q1.set(sim.qx, sim.qy, sim.qz, sim.qw);
    const heard = reconcileLocalSim(
      sim,
      auth,
      this.pendingInputs,
      arch,
      this.currentMap,
      this.predictionTime(),
      this.destroyedColliderIds,
      this.pendingTimes,
      this.pendingTimers
    );
    // « Survie »: the hull grows with the « coque renforcée » cards
    const ownMaxHp = this.localPlayerId ? this.roomPlayersMeta.get(this.localPlayerId)?.maxHp : undefined;
    if (ownMaxHp) sim.maxHp = ownMaxHp;
    // What is drawn does not jump: the correction becomes an offset that fades within a few frames
    const newQuat = this._q2.set(sim.qx, sim.qy, sim.qz, sim.qw);
    const dx = oldPos.x - sim.x;
    const dy = oldPos.y - sim.y;
    const dz = oldPos.z - sim.z;
    if (Math.hypot(dx, dy, dz) > SNAP_DISTANCE) {
      this.corrPos.set(0, 0, 0);
      this.corrQuat.identity();
      this.predPrevPos.set(sim.x, sim.y, sim.z);
      this.predCurrPos.set(sim.x, sim.y, sim.z);
      this.predPrevQuat.copy(newQuat);
      this.predCurrQuat.copy(newQuat);
    } else {
      this.corrPos.x += dx;
      this.corrPos.y += dy;
      this.corrPos.z += dz;
      // corr' = corr · old · new⁻¹ (drawn orientation unchanged this frame)
      const delta = oldQuat.multiply(newQuat.clone().invert());
      this.corrQuat.multiply(delta);
      // The interpolation endpoints move with the correction
      this.predPrevPos.x -= dx;
      this.predPrevPos.y -= dy;
      this.predPrevPos.z -= dz;
      this.predCurrPos.set(sim.x, sim.y, sim.z);
      this.predPrevQuat.premultiply(delta.invert());
      this.predCurrQuat.set(sim.qx, sim.qy, sim.qz, sim.qw);
    }
    if (heard.shieldPopped) soundEngine.playShieldPop();
    if (heard.pickedUp) soundEngine.playPickup();
  }

  /** Where our pellets will be a little later (140 cm ahead of the nose), on screen: the real crosshair. */
  private projectAimPoint(pv: ActivePlaneVisual | undefined, width: number, height: number): HudFrameData['aimPoint'] {
    if (!pv || !this.localSim?.alive || this.replay) return null;
    const v = this._v1.set(0, 0, -1).applyQuaternion(pv.interpQuat).multiplyScalar(140).add(pv.interpPos);
    v.project(this.camera);
    if (v.z > 1 || v.z < -1) return null;
    return { x: (v.x * 0.5 + 0.5) * width, y: (-v.y * 0.5 + 0.5) * height };
  }

  /** Direction of the planes that hit us in the last second (top = ahead, bottom = behind). */
  private projectDamageArrows(now: number): HudFrameData['damageArrows'] {
    this.damageFrom = this.damageFrom.filter((d) => now - d.at < 900);
    return this.damageFrom.map((d) => {
      const v = this._v1.set(d.x, d.y, d.z).applyMatrix4(this.camera.matrixWorldInverse);
      // Like a radar seen from above: ahead = top of the screen, behind = bottom, left = left
      return { angle: Math.atan2(v.x, -v.z), age: (now - d.at) / 1000 };
    });
  }

  /** Round trip to the server (ms), measured by the page: times the prediction and the room clock. */
  public setRtt(ms: number): void {
    if (Number.isFinite(ms) && ms > 0) this.rtt = Math.min(0.5, ms / 1000);
  }

  /**
   * Room time now on the server (moving pieces, wind, events), advancing smoothly every frame and
   * gently pulled toward each update (instead of jumping 20 times a second).
   */
  private advanceRoomClock(dt: number): void {
    const snap = this.latestSnapshot;
    if (!snap) return;
    const target = snap.mapEventTime + (performance.now() - this.latestSnapshotAt) / 1000 + this.rtt / 2;
    if (!this.roomClockReady || Math.abs(target - this.roomClock) > 0.5) {
      this.roomClock = target;
      this.roomClockReady = true;
      return;
    }
    this.roomClock += dt;
    this.roomClock += (target - this.roomClock) * Math.min(1, dt * 2);
  }

  private roomTime(): number {
    return this.roomClockReady ? this.roomClock : (this.latestSnapshot?.mapEventTime ?? this.elapsedTime);
  }

  /** Room time at which the server will play an input sent now (half a round trip later). */
  private predictionTime(): number {
    return this.roomTime() + this.rtt / 2;
  }

  /** Latest known state of every other plane (aim assist candidates). */
  private *opponentPlanes(): Generator<SnapshotPlane> {
    for (const pv of this.planeVisuals.values()) {
      if (pv.id === this.localPlayerId) continue;
      const data = pv.buffer[pv.buffer.length - 1]?.data;
      if (data) yield data;
    }
  }

  /** Item, power and roll pressed while they cannot be used: forgotten, they never go off later. */
  public dropQueuedActions(): void {
    this.inputState.useSecondaryQueued = false;
    this.inputState.usePowerQueued = false;
    this.inputState.barrelRollQueued = 0;
  }

  public stepAndSendInput(
    dt: number,
    emitInput: (inp: PlayerInputState) => void,
    canControl: boolean
  ): void {
    if (this.mode !== 'playing' || !this.localSim || !this.localSim.alive) {
      this.dropQueuedActions();
      return;
    }

    const barrelRollDir = canControl ? this.inputState.barrelRollQueued : 0;
    this.inputState.barrelRollQueued = 0;

    const useSecondary = canControl ? this.inputState.useSecondaryQueued : false;
    this.inputState.useSecondaryQueued = false;
    const usePower = canControl ? this.inputState.usePowerQueued : false;
    this.inputState.usePowerQueued = false;

    let aimX = canControl ? this.inputState.aimX : 0;
    let aimY = canControl ? this.inputState.aimY : 0;
    if (canControl && this.localPlayerId) {
      const assist = computeAimAssist(
        this.localSim,
        this.opponentPlanes(),
        PLANE_ARCHETYPES[this.localCosmetics.planeId],
        this.aimAssistStrength,
        this.roomPlayersMeta.get(this.localPlayerId)?.team ?? 'none'
      );
      if (assist) {
        aimX += (assist.x - aimX) * assist.weight;
        aimY += (assist.y - aimY) * assist.weight;
      }
    }

    const inp: PlayerInputState = {
      seq: ++this.inputSeq,
      dt,
      aimX,
      aimY,
      throttle: canControl ? this.inputState.throttle : 0,
      roll: canControl ? this.inputState.roll : 0,
      boost: canControl ? this.inputState.boost : false,
      fire: canControl ? this.inputState.fire : false,
      useSecondary,
      barrelRollDir,
      ...(usePower ? { usePower } : {}),
    };

    // The plane's power: heard at once if it is ready (the server confirms with the next update)
    const power = planePower(this.localCosmetics.planeId);
    if (usePower && power && this.localPower.cooldown <= 0 && powersAllowed(this.gameMode)) {
      soundEngine.playPowerUse(power.id);
      this.localPower = { cooldown: 1, active: power.duration > 0 };
    }

    if (
      useSecondary &&
      this.localSim.secondaryPowerUp &&
      this.localSim.secondaryUses > 0 &&
      this.localSim.secondaryCooldown <= 0
    ) {
      soundEngine.playSecondaryUse(this.localSim.secondaryPowerUp);
      this.localSim.secondaryCooldown = 0.45;
    }

    const arch = PLANE_ARCHETYPES[this.localCosmetics.planeId];
    // The server will play this input about half a round trip from now: same room time here
    const inputTime = this.predictionTime();
    const timersBefore = timersOf(this.localSim);
    const res = stepPlanePhysics(this.localSim, inp, arch, this.currentMap, inputTime, this.destroyedColliderIds);
    // Interpolation endpoints for drawing between steps
    this.predPrevPos.copy(this.predCurrPos);
    this.predPrevQuat.copy(this.predCurrQuat);
    this.predCurrPos.set(this.localSim.x, this.localSim.y, this.localSim.z);
    this.predCurrQuat.set(this.localSim.qx, this.localSim.qy, this.localSim.qz, this.localSim.qw);
    const stepNow = performance.now();
    this.predStepMs = Math.min(60, Math.max(10, stepNow - this.predStepAt));
    this.predStepAt = stepNow;
    if (res.collided && res.collisionDamage > 0) {
      this.cameraRig.shake(0.3);
      soundEngine.playHit();
    }

    // Muzzle audio + spark locally for crisp feel
    this.localFireVisualCooldown = Math.max(0, this.localFireVisualCooldown - dt);
    if (inp.fire && this.dayRule !== 'missiles' && !this.localSim.overheated && this.localFireVisualCooldown <= 0) {
      this.localFireVisualCooldown = 1 / arch.fireRate;
      soundEngine.playPelletShot(arch.heavyGun);
      rumble('fire');
      const fwd = getPlaneForward(this.localSim);
      this.glow.flash(this.localSim.x + fwd.x * 7, this.localSim.y + fwd.y * 7, this.localSim.z + fwd.z * 7, 4, 0xfff1b0, 0.08, 0.5);
      this.pool.spawnBurst(
        this.localSim.x + fwd.x * 6,
        this.localSim.y + fwd.y * 6,
        this.localSim.z + fwd.z * 6,
        2,
        [0xfacc15, 0xffffff],
        18,
        0.55,
        0,
        0.15
      );
    }

    const speedRatio = (this.localSim.speed - arch.minSpeed) / (arch.boostSpeed - arch.minSpeed);
    soundEngine.updateEnginePitch(
      Math.max(0, Math.min(1, speedRatio)),
      this.localSim.alive,
      this.localSim.turboTimer > 0 || (inp.boost && this.localSim.boost > 2)
    );

    this.pendingInputs.push(inp);
    this.pendingTimes.push(inputTime);
    this.pendingTimers.push(timersBefore);
    if (this.pendingInputs.length > 60) {
      this.pendingInputs.shift();
      this.pendingTimes.shift();
      this.pendingTimers.shift();
    }
    emitInput(inp);
  }

  /** Photo requests: answered with a copy of the next drawn frame */
  private frameGrabs: Array<(c: HTMLCanvasElement | null) => void> = [];

  /** The next drawn frame, copied right after the render (the WebGL buffer is cleared afterwards). */
  public grabFrame(): Promise<HTMLCanvasElement | null> {
    if (this.disposed) return Promise.resolve(null);
    return new Promise((resolve) => this.frameGrabs.push(resolve));
  }

  /** The canvas of the 3D view (clip recording). */
  public getCanvas(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  private answerFrameGrabs(): void {
    const waiting = this.frameGrabs;
    this.frameGrabs = [];
    const src = this.renderer.domElement;
    let copy: HTMLCanvasElement | null = null;
    try {
      copy = document.createElement('canvas');
      copy.width = src.width;
      copy.height = src.height;
      const ctx = copy.getContext('2d');
      if (ctx) ctx.drawImage(src, 0, 0);
      else copy = null;
    } catch {
      copy = null;
    }
    for (const resolve of waiting) resolve(copy);
  }

  private startLoop(): void {
    const tick = () => {
      if (this.disposed) return;
      const now = performance.now();
      // « Micro-arrêt »: the picture holds for a few hundredths of a second after our kill
      if (now < this.hitstopUntil && !this.isSoftwareGl) {
        this.lastTickTime = now;
        this.frameId = requestAnimationFrame(tick);
        return;
      }
      const frameMs = now - this.lastTickTime;
      const dt = Math.min(0.05, Math.max(0.001, frameMs / 1000));
      this.lastTickTime = now;
      this.elapsedTime += dt;

      this.updateScene(dt, now);
      setOutlinePixelScale(this.camera.fov, this.container.clientHeight || 600);
      this.measureForAuto(frameMs, () => this.renderer.render(this.scene, this.camera));
      if (this.frameGrabs.length > 0) this.answerFrameGrabs();

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    if (this.isSoftwareGl) {
      this.frameId = window.setTimeout(tick, 16);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  /** Software rendering: wait for the GPU fence before the next frame instead of piling frames up. */
  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private updateScene(dt: number, now: number): void {
    this.glow.begin();
    this.updateSceneParts(dt, now);
    if (this.mode !== 'playing') this.speedLines.update(0, dt);
    const buffer = this.renderer.getDrawingBufferSize(this._drawSize);
    this.glow.setViewport(this.camera.fov, buffer.y);
    this.smoke.setViewport(this.camera.fov, buffer.y);
    this.glow.end(dt, this.camera);
  }

  private readonly _drawSize = new THREE.Vector2();

  private updateSceneParts(dt: number, now: number): void {
    this.advanceRoomClock(dt);
    // Server corrections of our plane fade out
    const fade = Math.exp(-dt * 9);
    this.corrPos.multiplyScalar(fade);
    this.corrQuat.slerp(this._q2.identity(), 1 - fade);
    const animTime =
      this.mode === 'playing' && this.latestSnapshot ? this.roomTime() : this.elapsedTime;
    this.mapHandles.updateAnimations(animTime, dt);

    this.pool.updateParticles(dt);
    this.fallingParts.update(dt, 0.8);
    this.smoke.update(dt);
    this.confetti.update(dt, this.elapsedTime, 0.6);
    this.hitWords.update(dt, this.camera);
    this.wrecks.update(dt);
    this.updateCatapults(dt);
    this.updateMissileAlert(dt);
    this.sparks.update(dt);
    this.pool.updateProjectiles(now);
    this.debris.update(dt);
    this.extrasRenderer.syncAndAnimate(
      this.elapsedTime,
      this.latestSnapshot?.powerUps ?? [],
      this.latestSnapshot?.secondaryProjectiles ?? [],
      this.latestSnapshot?.vacuum ?? null,
      this.mode === 'playing',
      {
        glow: this.glow,
        smoke: this.smoke,
        pool: this.pool,
        confetti: this.confetti,
        effects: this.profile.effects,
        dt,
        age: (now - this.latestSnapshotAt) / 1000,
        lightLevel: this.lightLevel,
      }
    );

    if (this.mode === 'podium' && this.podium) {
      this.updatePodium(dt);
      return;
    }

    if (this.mode === 'title_tour') {
      this.cameraRig.titleFlyover(this.elapsedTime);
      this.titleTour.update(this.elapsedTime, dt);
      return;
    }

    if (this.mode === 'hangar_preview' && this.hangarPlane) {
      // Plane sits at its usual spot on the (enlarged) desk, slowly turning
      this.hangarPlane.root.rotation.y = this.elapsedTime * 0.75;
      this.hangarPlane.root.position.y = HANGAR_SPOT.y + Math.sin(this.elapsedTime * 2.2) * 1.5;
      for (const prop of this.hangarPlane.propellers) prop.rotation.z += dt * 24;
      if (this.hangarPlane.windupKey) this.hangarPlane.windupKey.rotation.y += dt * 6;
      this.cameraRig.hangarCloseUp(HANGAR_SPOT);
      return;
    }

    this.updateMatch(dt, now);
  }

  /**
   * A plane scraping the room throws sparks from the touching point; one flying through the
   * sprinkler's jet sprays water drops. Same clock as the room (moving pieces, cat).
   */
  private planeContactFx(pv: ActivePlaneVisual, dt: number): void {
    const wait = (this.sparkCooldown.get(pv.id) ?? 0) - dt;
    this.sparkCooldown.set(pv.id, wait);
    if (wait > 0) return;
    const p = pv.interpPos;
    this._vel.copy(p).sub(pv.prevPos).divideScalar(Math.max(0.001, dt));
    const speed = this._vel.length();
    if (speed < 20 || speed > 400) return;
    const meta = this.roomPlayersMeta.get(pv.id);
    const r = planeHitboxRadius(meta?.planeId ?? 'plastic_jet', this.dayRule) + 0.8;
    const t = this.roomTime();
    this.frameMoving ??= movingColliders(this.currentMap, t);
    const c = roomContact(this.currentMap, p.x, p.y, p.z, r, t, this.destroyedColliderIds, this.frameMoving);
    if (c) {
      this.sparks.scrape(c.x, c.y, c.z, c.nx, c.ny, c.nz, this._vel.x, this._vel.y, this._vel.z, 1 + Math.round(4 * this.profile.effects));
      soundEngine.playScrape(pv.id, c);
      this.glow.flash(c.x, c.y, c.z, 3.5, 0xffc46b, 0.12, 0.4);
      this.sparkCooldown.set(pv.id, 0.05);
      return;
    }
    if (inSprinklerSpray(this.currentMap, p.x, p.y, p.z, t)) {
      this.pool.spawnBurst(p.x, p.y, p.z, 2 + Math.round(4 * this.profile.effects), [0x7dd3fc, 0xe0f2fe, 0xffffff], 34, 0.55, 70, 0.45);
      soundEngine.playSplash(pv.id, { x: p.x, y: p.y, z: p.z });
      this.sparkCooldown.set(pv.id, 0.07);
    }
  }

  /** End of match: the podium turns, the camera orbits it, confetti falls. */
  private updatePodium(dt: number): void {
    if (!this.podium) return;
    this.podium.update(this.elapsedTime, dt);
    this.cameraRig.podiumOrbit(
      this.podiumAnchor,
      this.elapsedTime,
      this.container.clientWidth > 1000,
      this.mapHandles.cameraColliders
    );
    this.confettiTimer -= dt;
    if (this.confettiTimer <= 0) {
      this.confettiTimer = 0.28;
      const c = this.podiumAnchor;
      this.pool.spawnBurst(
        c.x + (Math.random() - 0.5) * 60,
        c.y + 38 + Math.random() * 10,
        c.z + (Math.random() - 0.5) * 40,
        8,
        [0xef4444, 0xfacc15, 0x22c55e, 0x38bdf8, 0xf472b6, 0xffffff],
        22,
        1.1,
        18,
        1.8
      );
    }
  }

  /** In a match: every plane, the camera, objectives, room events, 3D sound and the HUD frame. */
  private updateMatch(dt: number, now: number): void {
    const renderTime = this.snapshotClock.renderTime(now, REMOTE_INTERP_DELAY_MS);
    // « Revoir l'action »: time inside the replayed clip, or null when showing the live match
    let replayT: number | null = null;
    // (if our plane comes back meanwhile, it waits under its spawn protection: see isReplaying)
    if (this.replay) {
      const elapsed = now - this.replay.clockStart;
      replayT = this.replay.finalBlow ? finalBlowClipTime(this.replay.finalBlow.at, elapsed) : this.replay.start + elapsed;
      if (replayT === null || replayT > this.replay.end) {
        this.stopReplay();
        replayT = null;
      }
    }
    // « Coup de grâce »: the plane bursts again, in slow motion, when the replay reaches the hit
    const fbr = this.replay?.finalBlow;
    if (fbr && !fbr.boom && replayT !== null && replayT >= fbr.at - 20) {
      fbr.boom = true;
      const pose = this.replay!.clip.planePose(fbr.victimId, fbr.at - 40, 700);
      if (pose) {
        this.pool.spawnBurst(pose.x, pose.y, pose.z, 30, [0xef4444, 0xfacc15, 0x38bdf8, 0xffffff], 40, 2.6, 25, 1.1);
        this.glow.flash(pose.x, pose.y, pose.z, 30, 0xffd27a, 1.1, 0.9);
        this.glow.shockwave(pose.x, pose.y, pose.z, 22, 0xfde68a, 1.2);
        this.confetti.burst(pose.x, pose.y, pose.z, Math.round(70 * this.profile.effects), [0xfacc15, 0x38bdf8, 0xf472b6, 0x22c55e, 0xffffff], 35);
        soundEngine.playPopExplosion({ x: pose.x, y: pose.y, z: pose.z });
        this.cameraRig.shake(0.5);
      }
    }
    const replay = replayT !== null ? this.replay : null;
    if (replay && replayT !== null) {
      const idx = replay.clip.indexAt(replayT);
      if (idx !== replay.frameIndex) {
        replay.frameIndex = idx;
        this.pool.syncProjectiles(replay.clip.frameAt(idx)?.snapshot.projectiles ?? []);
      }
    }
    this.frameMoving = null;
    const minimapBlips: MinimapBlip[] = [];
    const livingPlanes: ActivePlaneVisual[] = [];
    const localVisual = this.localPlayerId ? this.planeVisuals.get(this.localPlayerId) : undefined;

    for (const pv of this.planeVisuals.values()) {
      const latest = pv.buffer[pv.buffer.length - 1]?.data;
      if (!latest) continue;

      const rp = replay && replayT !== null ? replay.clip.planePose(pv.id, replayT, replay.finalBlow ? 700 : 0) : null;
      const shown = rp?.data ?? latest;
      if (replay) {
        // Replay: every plane where it was at that moment
        if (rp) {
          pv.interpPos.set(rp.x, rp.y, rp.z);
          pv.interpQuat.set(rp.qx, rp.qy, rp.qz, rp.qw);
        }
        // (the shot-down plane of the « coup de grâce » vanishes in its burst)
        const gone = replay.finalBlow && pv.id === replay.finalBlow.victimId && replay.finalBlow.boom;
        pv.rig.root.visible = !!rp && rp.alive && !gone;
      } else if (pv.id === this.localPlayerId && this.localSim) {
        // Our own plane: the prediction, drawn between its 30 Hz steps, plus the fading correction
        const alpha = Math.min(1, Math.max(0, (now - this.predStepAt) / this.predStepMs));
        pv.interpPos.lerpVectors(this.predPrevPos, this.predCurrPos, alpha).add(this.corrPos);
        pv.interpQuat.slerpQuaternions(this.predPrevQuat, this.predCurrQuat, alpha).premultiply(this.corrQuat);
        pv.rig.root.visible = this.localSim.alive;
      } else {
        interpolateRemote(pv, renderTime);
        pv.rig.root.visible = latest.alive;
      }

      pv.rig.root.position.copy(pv.interpPos);
      pv.rig.root.quaternion.copy(pv.interpQuat);
      // « Mini-avions » (règle du jour): every plane at half its size
      pv.rig.root.scale.setScalar(this.dayRule === 'mini' ? MINI_PLANE_SCALE : 1);

      // Fly-by whoosh when another plane brushes past ours
      if (pv.id !== this.localPlayerId && !replay) {
        const localPos = localVisual && this.localSim?.alive ? localVisual.interpPos : null;
        if (detectFlyby(pv, latest, localPos, dt)) {
          const meta = this.roomPlayersMeta.get(pv.id);
          soundEngine.playFlyby(meta?.planeId ?? 'plastic_jet', {
            x: pv.interpPos.x,
            y: pv.interpPos.y,
            z: pv.interpPos.z,
          });
        }
      }

      if (pv.rig.root.visible && !replay) this.planeContactFx(pv, dt);
      // Far planes: no outlines, no sun shadow (our own plane keeps everything)
      if (pv.id !== this.localPlayerId) {
        pv.lod ??= collectLodParts(pv.rig.root);
        applyPlaneLod(pv.lod, pv.interpPos.distanceTo(this.camera.position));
      }

      animatePlaneVisual(pv, shown, this.roomPlayersMeta.get(pv.id)?.maxHp ?? 100, dt, this.elapsedTime, {
        pool: this.pool,
        glow: this.glow,
        smoke: this.smoke,
        parts: this.fallingParts,
        effects: this.profile.effects,
      });
      // What it carries, under its wings or belly (our own plane: as soon as we fire)
      const held = pv.id === this.localPlayerId && this.localSim && !replay ? this.localSim : shown;
      pv.items.update(held.secondaryPowerUp, held.secondaryUses, this.elapsedTime);
      // Red / green wingtip lights and a white tail strobe (bright in a blackout)
      if (pv.rig.root.visible) {
        const meta = this.roomPlayersMeta.get(pv.id);
        this.addNavLights(pv, meta?.planeId ?? (pv.id === this.localPlayerId ? this.localCosmetics.planeId : 'plastic_jet'));
      }

      if (pv.rig.root.visible) {
        livingPlanes.push(pv);
        this._v1.set(0, 0, -1).applyQuaternion(pv.interpQuat);
        minimapBlips.push({
          id: pv.id,
          x: pv.interpPos.x,
          z: pv.interpPos.z,
          yaw: Math.atan2(-this._v1.x, -this._v1.z),
          team: pv.team,
          isLocal: pv.id === this.localPlayerId,
        });
      }
    }

    // A dark spot under every plane (lighter when real shadows are drawn as well)
    this.frameMoving ??= movingColliders(this.currentMap, this.roomTime());
    this.planeShadows.update(
      livingPlanes.map((p) => p.interpPos),
      this.currentMap,
      this.frameMoving,
      this.profile.shadows === 'off' ? 1 : 0.7
    );

    // Camera focus: our plane, or the pilot we are watching once out of the round
    let focusPos: THREE.Vector3 | null = null;
    let focusQuat: THREE.Quaternion | null = null;
    let isBoosting = false;
    this.marbles.update(this.currentMap, this.elapsedTime, this.glow);
    if (localVisual && this.localSim && this.localSim.alive && !replay && this.mode === 'playing') {
      this.pickMarbles(localVisual.interpPos);
    }
    if (localVisual && this.localSim && this.localSim.alive) {
      focusPos = localVisual.interpPos;
      focusQuat = localVisual.interpQuat;
      isBoosting = (this.inputState.boost && this.localSim.boost > 2) || this.localSim.turboTimer > 0;
      this.currentSpectatingName = '';
    } else if (livingPlanes.length > 0) {
      let spec: ActivePlaneVisual | undefined;
      if (this.spectatorMode === 'director' && this.mode === 'playing') {
        // « Réalisateur »: the most interesting pilot, and the angle to show it from
        // (the pilot shown falls: cut to the one who shot it down)
        const pick = this.director.update(
          this.directorCandidates(livingPlanes, now),
          this.elapsedTime,
          this.directorTargetId ? (this.lastHitBy.get(this.directorTargetId) ?? null) : null
        );
        spec = livingPlanes.find((p) => p.id === pick.targetId);
        if (pick.targetId !== this.directorTargetId || pick.shot !== this.directorShotNow) this.cameraRig.snapNextFrame();
        this.directorTargetId = pick.targetId;
        this.directorShotNow = pick.shot;
      }
      if (!spec) {
        const idx = ((this.spectatorIndex % livingPlanes.length) + livingPlanes.length) % livingPlanes.length;
        spec = livingPlanes[idx];
        this.directorShotNow = 'chase';
      }
      focusPos = spec.interpPos;
      focusQuat = spec.interpQuat;
      this.currentSpectatingName = this.roomPlayersMeta.get(spec.id)?.nickname ?? '';
    }

    if (replay) {
      // Replay: follow whoever shot us down (or our own plane)
      const target = (replay.focusId ? this.planeVisuals.get(replay.focusId) : undefined) ?? localVisual;
      if (target) {
        focusPos = target.interpPos;
        focusQuat = target.interpQuat;
        isBoosting = false;
      }
    }

    const width = this.container.clientWidth || 1;
    const height = this.container.clientHeight || 1;

    // Objective modes: markers, HUD figures and a screen pointer toward the next ring / the zone
    // (after the planes are placed: the firecracker sits right on top of its carrier)
    this.updateFirecracker(dt);
    const objectiveFrame = this.objectiveTracker.update({
      snapshot: this.latestSnapshot,
      gameMode: this.gameMode,
      playing: this.mode === 'playing',
      map: this.currentMap,
      mapId: this.currentMapId,
      localPlayerId: this.localPlayerId,
      livingPlanes,
      nicknameOf: (id) => this.roomPlayersMeta.get(id)?.nickname ?? '',
      camera: this.camera,
      width,
      height,
      elapsedTime: this.elapsedTime,
      socks: this.socks,
      localTeam: this.roomPlayersMeta.get(this.localPlayerId ?? '')?.team ?? 'none',
    });

    // Room events (same clock as the server): cat crossing, blackout, fridge opening by itself
    const roomEvent = this.updateRoomEvents(dt, livingPlanes);

    // Wing trails (white ribbons from the wingtips, brighter at full throttle or turbo)
    const trailInputs: TrailInput[] = [];
    for (const pv of this.planeVisuals.values()) {
      const latest = pv.buffer[pv.buffer.length - 1]?.data;
      const meta = this.roomPlayersMeta.get(pv.id);
      const arch = PLANE_ARCHETYPES[meta?.planeId ?? 'plastic_jet'] ?? PLANE_ARCHETYPES.plastic_jet;
      const speed = pv.id === this.localPlayerId ? (this.localSim?.speed ?? 0) : (latest?.speed ?? 0);
      trailInputs.push({
        id: pv.id,
        position: pv.interpPos,
        quaternion: pv.interpQuat,
        halfSpan: arch.wingspan * 0.5 - 0.3,
        // A helicopter leaves no wingtip ribbons
        visible: pv.rig.root.visible && !arch.hover,
        intense: Boolean(latest?.turboActive) || speed > arch.maxSpeed * 1.02,
      });
    }
    this.trails.update(trailInputs, dt);

    // Ring race: the ghost of our best race in this room, and the recording of this one
    const snap = this.latestSnapshot;
    const racing = this.gameMode === 'ring_race' && this.mode === 'playing' && !!snap;
    const raceHud = objectiveFrame.hud?.kind === 'race' ? objectiveFrame.hud : null;
    this.raceGhost.update({
      active: racing,
      map: this.currentMap,
      mapId: this.currentMapId,
      raceTime: snap
        ? roundDuration(this.gameMode) - snap.roundTimer + Math.min(0.2, (now - this.latestSnapshotAt) / 1000)
        : null,
      local: this.localSim,
      planeId: this.localCosmetics.planeId,
      paintId: this.localCosmetics.paintId,
      finishedTime: raceHud?.finished ? raceHud.time : null,
      dt,
    });

    // Cockpit view only while flying our own plane (spectating always uses the chase view)
    const cockpitActive =
      this.cameraView === 'cockpit' && !!localVisual && !!this.localSim?.alive && focusPos === localVisual.interpPos;
    if (localVisual) {
      for (const part of localVisual.rig.cockpitHidden) part.visible = !cockpitActive;
    }
    this.cockpitActive = cockpitActive;

    // Turbo: speed streaks around our own view (not while spectating or replaying)
    this.speedLines.update(
      this.profile.speedLines && !a11y.reduceEffects && !replay && focusPos === localVisual?.interpPos && isBoosting ? 1 : 0,
      dt
    );

    if (focusPos && focusQuat && cockpitActive) {
      this.cameraRig.cockpit(focusPos, focusQuat, this.localCosmetics.planeId, isBoosting, dt);
    } else if (focusPos && focusQuat) {
      const directing = !replay && this.spectatorMode === 'director' && focusPos !== localVisual?.interpPos;
      if (directing && this.directorShotNow !== 'chase') {
        this.cameraRig.directorShot(
          this.directorShotNow,
          focusPos,
          focusQuat,
          dt,
          this.mapHandles.cameraColliders,
          this.currentMap.hardBounds
        );
      } else {
        this.cameraRig.chase(focusPos, focusQuat, isBoosting, dt, this.mapHandles.cameraColliders, this.currentMap.hardBounds);
      }
    }

    // 3D sound: the listener is the camera (works in chase, cockpit and spectator views)
    this._listenFwd.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
    this._listenUp.set(0, 1, 0).applyQuaternion(this.camera.quaternion);
    soundEngine.setListener(
      this.camera.position.x,
      this.camera.position.y,
      this.camera.position.z,
      this._listenFwd.x,
      this._listenFwd.y,
      this._listenFwd.z,
      this._listenUp.x,
      this._listenUp.y,
      this._listenUp.z
    );
    // Room sounds (background, furniture, train, cat…) on the room clock
    soundEngine.updateRoom(this.currentMap, this.roomTime(), dt);

    if (!this.hudCallback) return;
    const sim = this.localSim;
    const { bankDeg, pitchDeg, climbRate } = sim ? flightAttitude(sim) : { bankDeg: 0, pitchDeg: 0, climbRate: 0 };
    this.hudCallback({
      cockpit: this.cockpitActive,
      planeId: this.localCosmetics.planeId,
      bankDeg,
      pitchDeg,
      altitude: Math.max(0, (sim?.y ?? 0) - this.currentMap.hardBounds.minY),
      climbRate,
      objective: objectiveFrame.hud,
      roomEvent,
      objectiveMarker:
        objectiveFrame.marker ??
        ((): HudFrameData['objectiveMarker'] => {
          const t = this.guideTarget();
          return t ? screenEdgeMarker(t, this.camera, width, height) : null;
        })(),
      hp: Math.round(sim?.hp ?? 0),
      maxHp: sim?.maxHp ?? 100,
      lives: sim?.lives ?? 0,
      boost: Math.round(sim?.boost ?? 0),
      heat: Math.round(sim?.heat ?? 0),
      overheated: sim?.overheated ?? false,
      speed: Math.round(sim?.speed ?? 0),
      outOfBounds: sim?.outOfBoundsTimer ?? 0,
      alive: sim?.alive ?? false,
      spectatingName: this.currentSpectatingName,
      spectatingDirector: this.spectatorMode === 'director',
      roundTimer: this.latestSnapshot?.roundTimer ?? 240,
      secondaryPowerUp: sim?.secondaryPowerUp ?? null,
      secondaryUses: sim?.secondaryUses ?? 0,
      power: ((): HudFrameData['power'] => {
        const p = planePower(this.localCosmetics.planeId);
        return p && powersAllowed(this.gameMode) ? { id: p.id, charge: 1 - this.localPower.cooldown, active: this.localPower.active } : null;
      })(),
      shielded: (sim?.shieldTimer ?? 0) > 0,
      turboActive: (sim?.turboTimer ?? 0) > 0,
      glued: (sim?.glueTimer ?? 0) > 0,
      magnetActive: (sim?.magnetTimer ?? 0) > 0,
      suddenDeath: this.latestSnapshot?.suddenDeath ?? false,
      boss: this.bossHealth(),
      replay: {
        available: !this.replay && !!this.crash?.clip && !this.localSim?.alive,
        active: !!replay,
        progress: replay && replayT !== null ? (replayT - replay.start) / (replay.end - replay.start) : 0,
        killerName: replay?.finalBlow
          ? (replay.finalBlow.killerId ? (this.roomPlayersMeta.get(replay.finalBlow.killerId)?.nickname ?? '') : '')
          : this.crash?.killerId
            ? (this.roomPlayersMeta.get(this.crash.killerId)?.nickname ?? '')
            : '',
        finalBlow: replay?.finalBlow ? { victimName: this.roomPlayersMeta.get(replay.finalBlow.victimId)?.nickname ?? '' } : null,
      },
      aimPoint: this.projectAimPoint(localVisual, width, height),
      hitMarker: { age: (now - this.hitMarkAt) / 1000, fatal: this.hitMarkFatal },
      damageArrows: this.projectDamageArrows(now),
      missileAlert: this.missileAlert,
      labels: projectPlaneLabels(
        livingPlanes,
        this.localPlayerId,
        focusPos,
        this.camera,
        width,
        height,
        (id) => this.roomPlayersMeta.get(id),
        (id) => this.isSignaled(id),
        (id) => this.isHonking(id)
      ),
      minimapBlips,
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.resizeObserver.disconnect();
    this.resetMatchVisuals();
    this.titleTour.dispose();
    if (this.hangarPlane) {
      this.scene.remove(this.hangarPlane.root);
      this.hangarPlane.dispose();
    }
    this.mapHandles.dispose();
    this.pool.dispose();
    this.glow.dispose();
    this.speedLines.dispose();
    this.smoke.dispose();
    this.hitWords.dispose();
    this.wrecks.dispose();
    this.catapults.dispose();
    this.planeShadows.dispose();
    this.confetti.dispose();
    this.sparks.dispose();
    this.fallingParts.clear();
    this.trails.dispose();
    this.debris.dispose();
    this.podium?.dispose();
    this.objectives3d.dispose();
    this.firecrackerMarker.dispose();
    this.raceGhost.dispose();
    this.cat.dispose();
    this.roomEventFx.dispose();
    this.christmas.dispose();
    this.nightLook.dispose();
    this.marbles.dispose();
    this.extrasRenderer.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode) {
      this.renderer.domElement.parentNode.removeChild(this.renderer.domElement);
    }
  }
}
