import type { ActiveDayRule, DayRuleId } from './dayRules';
import type { ScoresUpdate } from './scores';
import type { MatchBonus } from './bounties';
import type { SockRoomState } from './sockSteal';
import type { FirecrackerRoomState } from './firecracker';
import type { PlanePowerId } from './planePowers';
import type { WireSnapshot } from './snapshotCodec';
import type { UpgradeId } from './survivalUpgrades';

export type PlaneId =
  | 'plastic_jet'
  | 'windup_biplane'
  | 'foam_glider'
  | 'diecast_bomber'
  | 'toy_helicopter'
  | 'paper_plane'
  // Enemies of the « Survie » mode (not selectable in the hangar)
  | 'fly'
  | 'drone'
  | 'bumblebee';

export type PaintId =
  | 'red'
  | 'blue'
  | 'yellow'
  | 'green'
  | 'orange'
  | 'white'
  | 'purple'
  | 'pink'
  | 'gold'
  | 'marble';

export type StickerId = 'star' | 'lightning' | 'target' | 'flame' | 'heart' | 'crown' | 'compass';

export type PowerUpId =
  | 'rubber_missile'
  | 'water_bomb'
  | 'firecracker'
  | 'glue_mine'
  | 'turbo_battery'
  | 'bubble_shield'
  | 'repair_tape'
  | 'magnet'
  | 'dart'
  | 'spinning_top'
  | 'glitter_decoy'
  | 'boomerang';

export type SecondaryProjectileKind =
  | 'rubber_missile'
  | 'water_bomb'
  | 'firecracker'
  | 'glue_mine'
  | 'dart'
  | 'spinning_top'
  // The die-cast bomber's power (shared/planePowers.ts)
  | 'heavy_bomb'
  | 'glitter_decoy'
  | 'boomerang';

/** tutorial = « Premier vol » (guided first flight, solo, never ends on its own) */
export type GameModeId =
  | 'last_plane_ffa'
  | 'last_plane_teams'
  | 'ring_race'
  | 'king_of_sky'
  | 'tutorial'
  /** « Survie »: every pilot together against waves of flies and toy drones */
  | 'survival'
  /** « Contagion »: the pilots shot down come back as flies (shared/contagion.ts) */
  | 'contagion'
  /** « Vole la chaussette »: capture the other team's sock (shared/sockSteal.ts) */
  | 'sock_steal'
  /** « Course armée »: the ring race in 3 laps, with guns, items and powers */
  | 'armed_race'
  /** « Escalade des jouets »: each kill moves you to the next plane of the ladder (shared/escalation.ts) */
  | 'toy_escalation'
  /** « Pétard à mèche »: pass the lit firecracker on before it blows up (shared/firecracker.ts) */
  | 'firecracker_tag';

export type MapId = 'desk' | 'kitchen' | 'garden' | 'attic' | 'bedroom' | 'bathroom' | 'garage' | 'living_room';

export type TeamId = 'none' | 'red' | 'blue';

export type RoomPhase =
  | 'lobby'
  | 'countdown'
  | 'playing'
  | 'round_end'
  | 'match_end';

export type BotDifficulty = 'easy' | 'normal' | 'expert';

/** When the match is played: by day, at night (moonlight, lamps on), or drawn at each match */
export type TimeOfDay = 'day' | 'night' | 'random';

export interface RoomSettings {
  mode: GameModeId;
  mapId: MapId;
  livesPerRound: number;
  botsEnabled: boolean;
  botDifficulty: BotDifficulty;
  maxPlayers: number;
  friendlyFire: boolean;
  isPrivate: boolean;
  /** Day / night variant of the room (only the look and the music, not the rules) */
  timeOfDay: TimeOfDay;
  /** « Règles du jour »: variant of the match chosen by the host (shared/dayRules.ts) */
  dayRule: DayRuleId;
}

export interface PlayerCosmetics {
  planeId: PlaneId;
  paintId: PaintId;
  stickerId: StickerId;
}

export interface PlayerLobbyInfo {
  id: string;
  nickname: string;
  isHost: boolean;
  isBot: boolean;
  ready: boolean;
  connected: boolean;
  team: TeamId;
  cosmetics: PlayerCosmetics;
  ping: number;
  /** « Survie »: a fly or a drone of the waves (not a pilot) */
  isEnemy?: boolean;
  /** « Survie »: hull of the plane when it differs from its model (improvements, the boss) */
  maxHp?: number;
  /** « Survie »: improvement cards kept */
  upgrades?: UpgradeId[];
  /** « Survie »: the three cards offered between two waves, until one is chosen */
  upgradeOffer?: UpgradeId[] | null;
}

export interface MatchScoreEntry {
  playerId: string;
  nickname: string;
  isBot: boolean;
  team: TeamId;
  planeId: PlaneId;
  paintId: PaintId;
  kills: number;
  /** Opponents hit just before someone else shot them down */
  assists: number;
  deaths: number;
  /** Deaths by own fault: crash, out of bounds, hazard, vacuum */
  crashes: number;
  /** Power-ups picked up */
  pickups: number;
  /** Household props destroyed */
  propsBroken: number;
  roundWins: number;
  score: number;
  alive: boolean;
  livesRemaining: number;
}

export interface RoomState {
  code: string;
  phase: RoomPhase;
  /** The match being played or just finished: a page counts each one once, even reloaded on the podium */
  matchId?: string | null;
  settings: RoomSettings;
  players: PlayerLobbyInfo[];
  roundNumber: number;
  maxRounds: number;
  roundTimer: number;
  countdownTimer: number;
  suddenDeath: boolean;
  teamRoundWins: { red: number; blue: number };
  lastRoundWinner: {
    winnerId: string | null;
    winnerTeam: TeamId;
    winnerName: string;
  } | null;
  scoreboard: MatchScoreEntry[];
  /** « Survie »: current wave (null in the other modes) */
  survival?: SurvivalState | null;
  /** The room is shown at night (timeOfDay « night », or « random » drawn at the match start) */
  night: boolean;
  /** « Coup de grâce »: the elimination that ended the round, replayed in slow motion by every client */
  finalBlow?: FinalBlow | null;
  /** « Victoires de la soirée »: matches won in this room since it opened, best pilots first */
  evening?: EveningEntry[];
  /** Public room: seconds before the match starts by itself (lobby), null otherwise */
  autoStartIn?: number | null;
  /** Public room: the vote for the next room (podium, or lobby before the first match) */
  mapVote?: MapVoteState | null;
  /** « Règles du jour »: the rule in force this round (« surprise » resolved), null when none */
  dayRule?: ActiveDayRule | null;
  /** « Vole la chaussette »: both socks and the captures (null in the other modes) */
  socks?: SockRoomState | null;
  /** « Pétard à mèche »: who carries it and when it blows (null in the other modes) */
  firecracker?: FirecrackerRoomState | null;
}

/** The vote for the next room of the public room. */
export interface MapVoteState {
  options: MapId[];
  votes: { playerId: string; mapId: MapId }[];
  /** Seconds left when the state was sent */
  endsIn: number;
}

/** A line of the « Victoires de la soirée » board of a room. */
export interface EveningEntry {
  name: string;
  isBot: boolean;
  wins: number;
  matches: number;
  /** The pilot, if still in the room */
  playerId: string | null;
}

export interface FinalBlow {
  victimId: string;
  /** null when the pilot crashed by itself */
  killerId: string | null;
}

export interface SurvivalState {
  wave: number;
  totalWaves: number;
  enemiesLeft: number;
  /** Round timer value when the next wave comes in (null while a wave is on) */
  nextWaveAtTimer: number | null;
  /** The boss of the last wave, while it is in the room */
  bossId?: string | null;
}

export interface PlayerInputState {
  seq: number;
  dt: number;
  aimX: number; // -1..1 normalized steering offset from screen center
  aimY: number; // -1..1 normalized pitch steering offset
  throttle: number; // -1..1
  roll: number; // -1..1
  boost: boolean;
  fire: boolean;
  useSecondary: boolean;
  barrelRollDir: -1 | 0 | 1;
  /** The plane's own power (shared/planePowers.ts) */
  usePower?: boolean;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Quat {
  x: number;
  y: number;
  z: number;
  w: number;
}

export interface PlaneSimState {
  x: number;
  y: number;
  z: number;
  qx: number;
  qy: number;
  qz: number;
  qw: number;
  speed: number;
  hp: number;
  maxHp: number;
  boost: number; // 0..100
  heat: number; // 0..100
  overheated: boolean;
  barrelRollTimer: number; // >0 while barrel rolling
  barrelRollCooldown: number;
  barrelRollDir: -1 | 0 | 1;
  invulnTimer: number;
  outOfBoundsTimer: number; // >0 when outside soft bounds
  alive: boolean;
  lives: number;
  respawnTimer: number;
  fireCooldown: number;
  secondaryCooldown: number;
  hitFlashTimer: number;
  collideCooldown: number;
  secondaryPowerUp: PowerUpId | null;
  secondaryUses: number;
  shieldTimer: number;
  shieldHp: number;
  turboTimer: number;
  glueTimer: number;
  magnetTimer: number;
}

export interface SnapshotPlane {
  id: string;
  team: TeamId;
  x: number;
  y: number;
  z: number;
  qx: number;
  qy: number;
  qz: number;
  qw: number;
  speed: number;
  hp: number;
  boost: number;
  heat: number;
  overheated: boolean;
  alive: boolean;
  lives: number;
  invuln: boolean;
  outOfBounds: number;
  barrelRoll: number;
  secondaryPowerUp: PowerUpId | null;
  secondaryUses: number;
  shielded: boolean;
  turboActive: boolean;
  glued: boolean;
  magnetActive: boolean;
  lastAckSeq: number;
  /** Objective modes: rings passed (race) or seconds held (king of the sky) */
  objective: number;
  /** The plane's power: share of its cooldown still to wait (0 = ready) */
  power?: number;
  /** Its power is working right now (rafale, ghost…) */
  powerActive?: boolean;
}

export interface SnapshotProjectile {
  id: number;
  ownerId: string;
  team: TeamId;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  heavy: boolean;
}

export interface SnapshotSecondaryProjectile {
  id: number;
  kind: SecondaryProjectileKind;
  ownerId: string;
  team: TeamId;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
}

export interface SnapshotPowerUpPickup {
  id: string;
  powerUpId: PowerUpId;
  x: number;
  y: number;
  z: number;
}

export interface SnapshotDestructible {
  id: string;
  hp: number;
  maxHp: number;
  destroyed: boolean;
}

export interface SnapshotVacuum {
  active: boolean;
  x: number;
  y: number;
  z: number;
  safeRadius: number;
}

export interface SnapshotPayload {
  tick: number;
  serverTime: number;
  roundTimer: number;
  suddenDeath: boolean;
  fanAngle: number;
  mapEventTime: number;
  planes: SnapshotPlane[];
  projectiles: SnapshotProjectile[];
  secondaryProjectiles: SnapshotSecondaryProjectile[];
  powerUps: SnapshotPowerUpPickup[];
  destructibles: SnapshotDestructible[];
  vacuum: SnapshotVacuum | null;
}

export interface KillFeedEntry {
  id: string;
  killerName: string;
  killerTeam: TeamId;
  victimName: string;
  victimTeam: TeamId;
  /** bonus = a streak reached or ended (shared/bounties.ts), not a plane shot down */
  reason: 'gun' | 'crash' | 'oob' | 'secondary' | 'vacuum' | 'hazard' | 'bonus' | 'sock';
  /** « Vole la chaussette »: what happened to which team's sock (killerName = who did it, '' = by itself) */
  sockEvent?: 'take' | 'drop' | 'return' | 'capture';
  sockTeam?: 'red' | 'blue';
  /** « Contagion »: a pilot stung down by a fly (it comes back as a fly) */
  infection?: boolean;
  bonusKind?: 'streak' | 'shutdown' | 'multi' | 'ladder' | 'firecracker' | 'firecracker_lit';
  /** Kills in a row (streak) or length of the streak ended (shutdown) */
  bonusCount?: number;
  powerUpId?: PowerUpId;
  /** Shot down by a plane's power (the bomber's heavy bomb) */
  powerId?: PlanePowerId;
  hazardNameFr?: string;
  timestamp: number;
}

/** targetId of the hit event sent when a water bomb bursts (a splash to show, not a hit on a plane) */
export const SPLASH_TARGET = 'splash';

export interface HitFeedbackEvent {
  targetId: string;
  attackerId: string;
  damage: number;
  x: number;
  y: number;
  z: number;
  fatal: boolean;
}

export interface JoinRoomPayload {
  mode: 'quick' | 'create' | 'join';
  roomCode?: string;
  nickname: string;
  cosmetics: PlayerCosmetics;
  sessionToken: string;
  /**
   * Rejoining after the server restarted (a new version was deployed): if the room no longer
   * exists, recreate it with this code and these settings so the group finds itself again.
   */
  restore?: Partial<RoomSettings>;
}

export interface ClientToServerEvents {
  'room:join': (
    payload: JoinRoomPayload,
    ack: (res: { ok: boolean; room?: RoomState; playerId?: string; error?: string; restored?: boolean }) => void
  ) => void;
  'room:leave': () => void;
  'room:updateSettings': (settings: Partial<RoomSettings>) => void;
  'room:setReady': (ready: boolean) => void;
  'room:switchTeam': (team: TeamId) => void;
  'room:updateCosmetics': (cosmetics: PlayerCosmetics) => void;
  'room:startMatch': () => void;
  'room:playAgain': () => void;
  /** Host, after a match: back to the room's lobby (change room, mode, bots, planes) without losing anyone */
  'room:backToLobby': () => void;
  /** Public room: vote for the next room */
  'room:voteMap': (mapId: MapId) => void;
  'game:input': (input: PlayerInputState) => void;
  'net:ping': (clientSentAt: number, ack: (clientSentAt: number) => void) => void;
  /** Quick message 0..3 (« Bien joué ! », « Oups ! »…; texts in src/i18n/fr.ts) */
  'chat:quick': (index: number) => void;
  /** « Signaler un ennemi »: the opponent pointed at (shown to the team) */
  'chat:signal': (targetId: string) => void;
  /** Toy horn of one's plane (heard by the whole room, from where the plane is) */
  'chat:honk': () => void;
  /** « Survie »: the improvement card chosen (0 to 2) */
  'survival:pick': (index: number) => void;
  /** Host: give the host role to another pilot of the room */
  'room:transferHost': (playerId: string) => void;
  /** Host of a private room: remove a pilot (it cannot come back for a few minutes) */
  'room:kick': (playerId: string) => void;
  /** « Maître du jeu »: sign in with the secret token (set on Render) */
  'mj:auth': (token: string, ack: (res: { ok: boolean; error?: string }) => void) => void;
  /** « Maître du jeu »: an action (refused unless signed in) */
  'mj:action': (action: GameMasterAction, ack: (res: GameMasterResult) => void) => void;
}

export type GameMasterAction =
  | { type: 'overview' }
  | { type: 'kick'; roomCode: string; playerId: string }
  | { type: 'ban'; roomCode: string; playerId: string; minutes: number }
  | { type: 'unban'; banId: string }
  /** Take the host role in the room the Maître du jeu is in */
  | { type: 'takeHost' }
  | { type: 'start'; roomCode: string }
  | { type: 'lobby'; roomCode: string }
  | { type: 'close'; roomCode: string }
  | { type: 'announce'; text: string };

export interface GameMasterRoomInfo {
  code: string;
  isPrivate: boolean;
  phase: RoomPhase;
  mode: GameModeId;
  mapId: MapId;
  players: Array<{ id: string; nickname: string; isBot: boolean; isHost: boolean; connected: boolean }>;
}

export interface GameMasterBanInfo {
  id: string;
  nickname: string;
  /** Minutes left */
  minutesLeft: number;
}

export interface GameMasterResult {
  ok: boolean;
  error?: string;
  rooms?: GameMasterRoomInfo[];
  bans?: GameMasterBanInfo[];
}

/** Why a pilot was sent back to the menu */
export type KickReason = 'host' | 'mj' | 'banned' | 'closed' | 'incident' | 'elsewhere';

export interface ServerToClientEvents {
  'room:state': (state: RoomState) => void;
  /** Scores only, after a plane went down (merged into the room state: shared/scores.ts) */
  'room:scores': (update: ScoresUpdate) => void;
  'game:snapshot': (snapshot: WireSnapshot) => void;
  'game:hit': (event: HitFeedbackEvent) => void;
  'game:killfeed': (entry: KillFeedEntry) => void;
  /** A bonus earned by the pilot this socket belongs to (streak, assist, rescue…) */
  'game:bonus': (bonus: MatchBonus) => void;
  'room:error': (message: string) => void;
  'net:probe': (ack: () => void) => void;
  'server:hello': (info: { protocol: number }) => void;
  /** The server is about to restart (new version deployed): players reconnect by themselves */
  'server:restarting': () => void;
  'chat:quick': (msg: QuickMessage) => void;
  'chat:signal': (signal: EnemySignal) => void;
  'chat:honk': (honk: PlaneHonk) => void;
  /** This pilot was removed from its room (back to the menu) */
  'room:kicked': (reason: KickReason) => void;
  /** Message of the Maître du jeu to every pilot */
  'mj:announce': (text: string) => void;
}

/** A quick message sent by a pilot to the whole room (0 to 3) or to its own team (4 to 7). */
export interface QuickMessage {
  playerId: string;
  nickname: string;
  team: TeamId;
  index: number;
  /** Seen by the pilot's team only */
  teamOnly?: boolean;
}

/** An opponent pointed at by a pilot (« signaler un ennemi »), shown to its team for a few seconds. */
export interface EnemySignal {
  playerId: string;
  nickname: string;
  team: TeamId;
  targetId: string;
  targetName: string;
}

/** A pilot sounding the toy horn of its plane (each plane has its own), at the plane's position. */
export interface PlaneHonk {
  playerId: string;
  planeId: PlaneId;
  x: number;
  y: number;
  z: number;
}

/** Minimum time between two horns of a pilot (ms) */
export const HONK_COOLDOWN_MS = 1200;
/** How long the horn icon stays above the plane (ms) */
export const HONK_SHOW_MS = 1400;

/** Quick messages 0 to 3 go to everyone, 4 to 7 to the sender's team only */
export const QUICK_MESSAGE_COUNT = 8;
export const TEAM_MESSAGE_FIRST = 4;
/** Minimum time between two enemy signals of a pilot (ms) */
export const SIGNAL_COOLDOWN_MS = 1500;
/** How long a signalled opponent stays marked (ms) */
export const SIGNAL_SHOW_MS = 5000;
/** Minimum time between two quick messages of a pilot (ms) */
export const QUICK_MESSAGE_COOLDOWN_MS = 1200;
