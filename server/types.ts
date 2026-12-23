import type { ActiveDayRule } from '../shared/dayRules';
import type { DestructiblePropConfig } from '../shared/maps/types';
import type { UpgradeId } from '../shared/survivalUpgrades';
import type { SockRoomState } from '../shared/sockSteal';
import type {
  GameModeId,
  MapId,
  PlaneId,
  PlaneSimState,
  PlayerCosmetics,
  PlayerInputState,
  PowerUpId,
  RoomPhase,
  RoomSettings,
  SecondaryProjectileKind,
  TeamId,
} from '../shared/types';

export type BotPersonality = 'hunter' | 'evader' | 'ambusher';

export interface ServerProjectile {
  id: number;
  ownerId: string;
  team: TeamId;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  damage: number;
  heavy: boolean;
  ttl: number;
}

export interface ServerSecondaryProjectile {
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
  damage: number;
  radius: number;
  ttl: number;
  maxTtl: number;
  /** « Tonneau d'esquive »: a missile or a top that lost its lock flies straight on this long */
  lockLost?: number;
  /** « Boomerang en carton »: which way it curves, whether it is on its way back, who it already hit on each leg */
  curve?: 1 | -1;
  returning?: boolean;
  hitOut?: string[];
  hitBack?: string[];
}

export interface ServerPowerUpPickup {
  id: string;
  powerUpId: PowerUpId;
  x: number;
  y: number;
  z: number;
  spotId?: string;
  /** « Pluie d'objets »: an item falling from the ceiling, gone after this many seconds… */
  rainTtl?: number;
  /** …that stops at this height (the floor, or the top of the furniture below it) */
  rainRestY?: number;
}

export interface ServerPowerUpSpotState {
  id: string;
  x: number;
  y: number;
  z: number;
  respawnTimer: number;
}

export interface ServerDestructibleState {
  id: string;
  colliderId: string;
  kind: DestructiblePropConfig['kind'];
  x: number;
  y: number;
  z: number;
  radius: number;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  dropsPowerUp: boolean;
  rewardPool?: PowerUpId[];
}

export interface RewindFrame {
  time: number;
  planes: Map<string, { x: number; y: number; z: number; radius: number; alive: boolean }>;
}

export interface ServerPlayer {
  id: string;
  sessionToken: string;
  socketId: string | null;
  nickname: string;
  isHost: boolean;
  isBot: boolean;
  botPersonality?: BotPersonality;
  /** Time of the last quick message (anti-spam) */
  lastQuickAt?: number;
  /** Time of the last enemy signal (anti-spam) */
  lastSignalAt?: number;
  /** Time of the last toy horn (anti-spam) */
  lastHonkAt?: number;
  /** The plane's power (shared/planePowers.ts): seconds before it is ready, seconds its effect still lasts */
  powerCooldown?: number;
  powerTimer?: number;
  /** Bonuses (shared/bounties.ts): kills since the last death, assists this match, who hit it lately (id → ms) */
  streak?: number;
  /** « Doublé / triplé »: when this pilot last shot a plane down, and how many in the quick row */
  lastKillAt?: number;
  multiKill?: number;
  assists?: number;
  recentDamagers?: Map<string, number>;
  /** « Survie »: a fly, a drone or the boss of the waves (always a bot, team red) */
  enemyKind?: 'fly' | 'drone' | 'boss';
  /** « Que des missiles » (règle du jour): seconds toward the next missile reloaded */
  missileRefill?: number;
  /** « Survie »: improvement cards kept, and the three offered until one is chosen */
  upgrades?: UpgradeId[];
  upgradeOffer?: UpgradeId[] | null;
  /** Fly: seconds before it can sting again */
  stingCooldown?: number;
  /** « Contagion »: the hangar plane while flying a fly, drawn as a fly at the round start, round seen */
  homePlaneId?: PlaneId;
  patientZero?: boolean;
  contagionRound?: number;
  botThinkTimer?: number;
  botTargetId?: string | null;
  /** In the air at least once since the match started (undefined: unknown, counted as such) */
  flewInMatch?: boolean;
  ready: boolean;
  connected: boolean;
  disconnectedAt: number | null;
  team: TeamId;
  cosmetics: PlayerCosmetics;
  ping: number;
  sim: PlaneSimState;
  inputQueue: PlayerInputState[];
  lastInput: PlayerInputState | null;
  idleRepeatTime: number;
  dtBudget: number;
  /** Ticks in a row with no input received, and time played by holding the last steering meanwhile */
  idleTicks: number;
  extrapolated: number;
  lastProcessedSeq: number;
  kills: number;
  deaths: number;
  /** Match stats for end-of-match titles */
  crashes: number;
  pickups: number;
  propsBroken: number;
  /** Objective modes: rings passed (race) or seconds held (king of the sky) this round */
  objective: number;
  /** Race: round time when the last ring was passed (null = still racing) */
  finishTime: number | null;
  roundWins: number;
  score: number;
  lastHitBy: string | null;
  lastHitAt: number;
}

export interface ServerRoom {
  code: string;
  phase: RoomPhase;
  settings: RoomSettings;
  players: Map<string, ServerPlayer>;
  projectiles: ServerProjectile[];
  secondaryProjectiles: ServerSecondaryProjectile[];
  powerUps: ServerPowerUpPickup[];
  powerUpSpots: ServerPowerUpSpotState[];
  destructibles: ServerDestructibleState[];
  destroyedColliderIds: Set<string>;
  nextProjectileId: number;
  nextPowerUpId: number;
  tick: number;
  elapsedTime: number;
  roundNumber: number;
  maxRounds: number;
  roundTimer: number;
  countdownTimer: number;
  roundEndTimer: number;
  suddenDeath: boolean;
  suddenDeathElapsed: number;
  roundHadBothTeams: boolean;
  /** The match being played or just finished (new at each start) */
  matchId?: string;
  /** Several pilots have been in this match: the last one left in the room ends it */
  hadRivals?: boolean;
  /** Race: round time of the first finisher (starts the finish grace period) */
  raceFirstFinishAt: number | null;
  teamRoundWins: { red: number; blue: number };
  lastRoundWinner: {
    winnerId: string | null;
    winnerTeam: TeamId;
    winnerName: string;
  } | null;
  rewindHistory: RewindFrame[];
  createdAt: number;
  /** Night variant shown (resolved from settings.timeOfDay; « random » is drawn at each match start) */
  night: boolean;
  /** « Règles du jour »: the rule in force this round (settings.dayRule, « surprise » drawn each round) */
  dayRule?: ActiveDayRule | null;
  /** « Escalade des jouets »: who shot someone down with the last plane of the ladder this round */
  escalationWinner?: string | null;
  /** « Pétard à mèche »: the lit firecracker (null in the other modes) */
  firecracker?: ServerFirecracker | null;
  /** « Pluie d'objets »: seconds before the next item falls from the ceiling */
  itemRainTimer?: number;
  /** Latest plane eliminated in the round (room clock), for the « coup de grâce » replay */
  lastElimination?: { victimId: string; killerId: string | null; at: number } | null;
  /** The elimination that ended the round (replayed in slow motion), null otherwise */
  finalBlow?: { victimId: string; killerId: string | null } | null;
  /** Public room: when the match starts by itself (Date.now ms), while in the lobby */
  autoStartAt?: number | null;
  /** Public room: vote for the next room (server/publicRoom.ts) */
  mapVote?: { options: MapId[]; votes: Map<string, MapId>; endsAt: number } | null;
  /** Public room: the room was voted on the podium (the lobby waits less and does not vote again) */
  votedAfterMatch?: boolean;
  /** « Victoires de la soirée »: matches and wins of every pilot seen in the room (server/evening.ts) */
  evening?: Map<string, { name: string; isBot: boolean; wins: number; matches: number }>;
  /** « Vole la chaussette »: both socks and the captures of the round */
  socks?: SockRoomState | null;
  /** « Survie »: wave in progress (0 before the first) and when the next one comes (room clock), if waiting */
  survival?: {
    wave: number;
    nextWaveAt: number | null;
    waveStartedAt: number;
    /** Last wave: the boss, its next call for reinforcements and its next volley of stings (room clock) */
    bossId?: string | null;
    bossNextSummon?: number;
    bossNextVolley?: number;
  } | null;
}

export const DEFAULT_ROOM_SETTINGS: RoomSettings = {
  mode: 'last_plane_ffa' as GameModeId,
  mapId: 'desk' as MapId,
  livesPerRound: 3,
  botsEnabled: true,
  botDifficulty: 'normal',
  maxPlayers: 12,
  friendlyFire: false,
  isPrivate: false,
  timeOfDay: 'day',
  dayRule: 'none',
};

/** « Pétard à mèche »: who carries the firecracker and how much fuse is left (server/firecracker.ts). */
export interface ServerFirecracker {
  carrierId: string | null;
  fuse: number;
  /** Seconds before the next one is lit (while nobody carries one) */
  relight: number;
  /** The previous carrier, who cannot get it straight back */
  lastCarrierId: string | null;
  noReturn: number;
}
