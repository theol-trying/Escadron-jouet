import type { MapDefinition } from '../shared/maps/types';
import { getPlaneForward } from '../shared/flightPhysics';
import { PLANE_ARCHETYPES } from '../shared/planes';
import {
  ARMOR_BONUS,
  WAVE_BUBBLE,
  drawUpgradeOffer,
  upgradeStats,
  type UpgradeId,
} from '../shared/survivalUpgrades';
import type { RoundOutcome } from '../shared/rules';
import type { SurvivalState } from '../shared/types';
import type { LoopCallbacks } from './loop/callbacks';
import { applyCombatDamage } from './loop/damage';
import { spawnPlayerAtIndex } from './loop/round';
import type { ServerPlayer, ServerRoom } from './types';

/**
 * « Survie »: every pilot (bots included) in team blue against waves of flies (fast, they sting by
 * flying into you) and toy drones (slow, they shoot). Eight waves, the last one led by a boss (the
 * giant bumblebee); between two waves every pilot keeps one of three improvement cards
 * (shared/survivalUpgrades.ts); the round is lost when every pilot is out of lives.
 */
export const SURVIVAL_WAVES = 8;
export const SURVIVAL_FIRST_WAVE_DELAY = 3;
/** Break between two waves (time to choose a card); cut to SURVIVAL_READY_PAUSE once everyone chose */
export const SURVIVAL_WAVE_PAUSE = 10;
export const SURVIVAL_READY_PAUSE = 3;
/** The boss: hull for this many pilots, reinforcements, and its volleys of stings once hurt */
export const BOSS_HP_BASE = 260;
export const BOSS_HP_PER_PILOT = 170;
export const BOSS_SUMMON_EVERY = 11;
export const BOSS_MAX_MINIONS = 6;
export const BOSS_VOLLEY_EVERY = 5;
export const BOSS_VOLLEY_SHOTS = 12;
/** Volleys start below this share of its hull */
export const BOSS_ENRAGED_AT = 0.6;
export const STING_DAMAGE = 9;
export const STING_COOLDOWN = 0.9;
/** Bonus to every pilot still flying when a wave is cleared */
export const WAVE_CLEAR_BONUS = 50;
const MAX_ENEMIES = 14;
/** A wave that drags on (enemies stuck out of reach…) ends anyway: the survivors fly away */
export const WAVE_TIME_LIMIT = 75;
/** Same for the boss (stuck behind a piece of furniture…): it flies away after this long */
export const BOSS_TIME_LIMIT = 150;

/** Flies and drones of a wave, for this many defending pilots. */
export function waveComposition(wave: number, defenders: number): { flies: number; drones: number } {
  const d = Math.max(1, defenders);
  const flies = Math.min(10, 1 + wave + Math.ceil(d * 0.5));
  const drones = Math.min(MAX_ENEMIES - flies, Math.floor(wave / 2) + (wave >= 4 ? Math.floor(d / 3) : 0));
  return { flies, drones };
}

export const isEnemy = (p: ServerPlayer): boolean => p.enemyKind !== undefined;
export const isDefender = (p: ServerPlayer): boolean => p.enemyKind === undefined;

const ENEMY_NAMES = { fly: 'Mouche', drone: 'Drone', boss: 'Bourdon géant' } as const;

function makeEnemy(kind: 'fly' | 'drone' | 'boss', id: string, nickname: string): ServerPlayer {
  const planeId = kind === 'boss' ? 'bumblebee' : kind;
  const arch = PLANE_ARCHETYPES[planeId];
  return {
    id,
    sessionToken: id,
    socketId: null,
    nickname,
    isHost: false,
    isBot: true,
    botPersonality: 'hunter',
    enemyKind: kind,
    stingCooldown: 0,
    ready: true,
    connected: true,
    disconnectedAt: null,
    team: 'red',
    cosmetics: { planeId, paintId: 'red', stickerId: 'star' },
    ping: 0,
    sim: {
      x: 0,
      y: 120,
      z: 0,
      qx: 0,
      qy: 0,
      qz: 0,
      qw: 1,
      speed: arch.cruiseSpeed,
      hp: arch.maxHp,
      maxHp: arch.maxHp,
      boost: 100,
      heat: 0,
      overheated: false,
      barrelRollTimer: 0,
      barrelRollCooldown: 0,
      barrelRollDir: 0,
      invulnTimer: 0,
      outOfBoundsTimer: 0,
      alive: true,
      lives: 1,
      respawnTimer: 0,
      fireCooldown: 0,
      secondaryCooldown: 0,
      hitFlashTimer: 0,
      collideCooldown: 0,
      secondaryPowerUp: null,
      secondaryUses: 0,
      shieldTimer: 0,
      shieldHp: 0,
      turboTimer: 0,
      glueTimer: 0,
      magnetTimer: 0,
    },
    inputQueue: [],
    lastInput: null,
    idleRepeatTime: 0,
    dtBudget: 0.05,
    idleTicks: 0,
    extrapolated: 0,
    lastProcessedSeq: 0,
    kills: 0,
    crashes: 0,
    pickups: 0,
    propsBroken: 0,
    objective: 0,
    finishTime: null,
    deaths: 0,
    roundWins: 0,
    score: 0,
    lastHitBy: null,
    lastHitAt: 0,
  };
}

/** Removes every fly and drone (new match, back to the lobby); `keepId` stays (the boss shot down). */
export function removeEnemies(room: ServerRoom, keepId?: string | null): void {
  for (const [id, p] of room.players) if (isEnemy(p) && id !== keepId) room.players.delete(id);
}

/** A card kept: its lasting effect is read from player.upgrades, some act at once. */
export function applyUpgrade(player: ServerPlayer, id: UpgradeId): void {
  player.upgrades = [...(player.upgrades ?? []), id];
  const sim = player.sim;
  if (id === 'armor') {
    sim.maxHp += ARMOR_BONUS;
    if (sim.alive) sim.hp = Math.min(sim.maxHp, sim.hp + ARMOR_BONUS);
  } else if (id === 'spare_life') {
    sim.lives += 1;
    if (sim.alive) sim.hp = sim.maxHp;
    // A pilot out of lives comes back
    else if (sim.respawnTimer <= 0) sim.respawnTimer = 2;
  }
}

/** A pilot picks the card `index` of its offer (false when there is nothing to pick). */
export function pickUpgrade(room: ServerRoom, player: ServerPlayer, index: number): boolean {
  const offer = player.upgradeOffer;
  if (!room.survival || !offer || !Number.isInteger(index) || index < 0 || index >= offer.length) return false;
  player.upgradeOffer = null;
  applyUpgrade(player, offer[index]);
  // Everyone chose: no need to wait for the end of the break
  const s = room.survival;
  const waiting = Array.from(room.players.values()).some((p) => isDefender(p) && p.upgradeOffer);
  if (!waiting && s.nextWaveAt !== null) {
    s.nextWaveAt = Math.min(s.nextWaveAt, room.elapsedTime + SURVIVAL_READY_PAUSE);
  }
  return true;
}

/** Cards offered to every pilot after a wave; bots choose at once. */
function offerUpgrades(room: ServerRoom, draw: () => number = Math.random): void {
  for (const p of room.players.values()) {
    if (!isDefender(p)) continue;
    const offer = drawUpgradeOffer(p.upgrades ?? [], draw);
    p.upgradeOffer = offer.length > 0 ? offer : null;
  }
  // (after every offer is out, so that a bot choosing does not cut the break short for the others)
  for (const p of room.players.values()) {
    if (isDefender(p) && p.isBot && p.upgradeOffer) pickUpgrade(room, p, Math.floor(draw() * p.upgradeOffer.length));
  }
}

/** Start of a survival round: no enemy yet, the first wave in a few seconds. */
export function resetSurvival(room: ServerRoom): void {
  removeEnemies(room);
  for (const p of room.players.values()) {
    p.upgrades = room.settings.mode === 'survival' ? [] : undefined;
    p.upgradeOffer = null;
  }
  room.survival =
    room.settings.mode === 'survival'
      ? { wave: 0, nextWaveAt: room.elapsedTime + SURVIVAL_FIRST_WAVE_DELAY, waveStartedAt: room.elapsedTime }
      : null;
}

/** Spawn points ordered from the farthest to the nearest to the pilots (enemies come from afar). */
function farSpawnOrder(map: MapDefinition, defenders: ServerPlayer[]): number[] {
  const alive = defenders.filter((p) => p.sim.alive);
  const cx = alive.length ? alive.reduce((s, p) => s + p.sim.x, 0) / alive.length : 0;
  const cz = alive.length ? alive.reduce((s, p) => s + p.sim.z, 0) / alive.length : 0;
  return map.spawns
    .map((sp, i) => ({ i, d: Math.hypot(sp.x - cx, sp.z - cz) }))
    .sort((a, b) => b.d - a.d)
    .map((e) => e.i);
}

function spawnWave(room: ServerRoom, map: MapDefinition, wave: number): void {
  const all = Array.from(room.players.values());
  const defenders = all.filter(isDefender);
  removeEnemies(room);
  // Cards not chosen in time: one is drawn; « bulle de départ » protects the start of every wave
  for (const p of defenders) {
    if (p.upgradeOffer) pickUpgrade(room, p, Math.floor(Math.random() * p.upgradeOffer.length));
    if (p.sim.alive && upgradeStats(p.upgrades ?? []).waveBubble) {
      p.sim.shieldTimer = WAVE_BUBBLE.timer;
      p.sim.shieldHp = WAVE_BUBBLE.hp;
    }
  }
  const order = farSpawnOrder(map, defenders);
  const bossWave = wave >= SURVIVAL_WAVES;
  const { flies, drones } = bossWave
    ? { flies: 2 + Math.ceil(defenders.length / 2), drones: defenders.length >= 3 ? 1 : 0 }
    : waveComposition(wave, defenders.length);
  const kinds: Array<'fly' | 'drone' | 'boss'> = [
    ...(bossWave ? (['boss'] as const) : []),
    ...Array<'fly'>(flies).fill('fly'),
    ...Array<'drone'>(drones).fill('drone'),
  ];
  const bossId = 'enemy_' + wave + '_boss';
  kinds.forEach((kind, n) => {
    const enemy =
      kind === 'boss'
        ? makeEnemy('boss', bossId, ENEMY_NAMES.boss)
        : makeEnemy(kind, 'enemy_' + wave + '_' + n, ENEMY_NAMES[kind] + ' ' + (n + 1));
    spawnPlayerAtIndex(enemy, order[n % Math.max(1, order.length)] ?? n, room.settings.mapId, 1);
    // A little spread when several come from the same spot
    const ring = Math.floor(n / Math.max(1, order.length));
    enemy.sim.y += ring * 14;
    enemy.sim.invulnTimer = 1;
    if (kind === 'boss') {
      enemy.sim.y += 30 * (map.arenaScale ?? 1);
      enemy.sim.maxHp = BOSS_HP_BASE + BOSS_HP_PER_PILOT * Math.max(1, defenders.length);
      enemy.sim.hp = enemy.sim.maxHp;
      enemy.sim.invulnTimer = 2;
    }
    room.players.set(enemy.id, enemy);
  });
  const s = room.survival;
  if (s) {
    s.bossId = bossWave ? bossId : null;
    s.bossNextSummon = room.elapsedTime + BOSS_SUMMON_EVERY * 0.7;
    s.bossNextVolley = room.elapsedTime + BOSS_VOLLEY_EVERY;
  }
}

/** The boss calls flies (up to a limit) and, once hurt, fires a ring of stings all around it. */
function stepBoss(room: ServerRoom, boss: ServerPlayer, all: ServerPlayer[], callbacks: LoopCallbacks): void {
  const s = room.survival;
  if (!s || !boss.sim.alive) return;
  if (room.elapsedTime >= (s.bossNextSummon ?? 0)) {
    s.bossNextSummon = room.elapsedTime + BOSS_SUMMON_EVERY;
    const minions = all.filter((p) => p.enemyKind === 'fly' && p.sim.alive).length;
    const count = Math.min(2, BOSS_MAX_MINIONS - minions);
    const fwd = getPlaneForward(boss.sim);
    for (let n = 0; n < count; n++) {
      const id = 'enemy_' + s.wave + '_m' + room.tick + '_' + n;
      const fly = makeEnemy('fly', id, ENEMY_NAMES.fly);
      spawnPlayerAtIndex(fly, 0, room.settings.mapId, 1);
      fly.sim.x = boss.sim.x - fwd.x * 18 + (n === 0 ? -10 : 10);
      fly.sim.y = boss.sim.y + 6;
      fly.sim.z = boss.sim.z - fwd.z * 18;
      fly.sim.qx = boss.sim.qx;
      fly.sim.qy = boss.sim.qy;
      fly.sim.qz = boss.sim.qz;
      fly.sim.qw = boss.sim.qw;
      fly.sim.invulnTimer = 0.6;
      room.players.set(id, fly);
    }
    if (count > 0) callbacks.emitRoomState(room);
  }
  if (boss.sim.hp <= boss.sim.maxHp * BOSS_ENRAGED_AT && room.elapsedTime >= (s.bossNextVolley ?? 0)) {
    s.bossNextVolley = room.elapsedTime + BOSS_VOLLEY_EVERY;
    const arch = PLANE_ARCHETYPES.bumblebee;
    const spin = room.elapsedTime * 1.7;
    const speed = arch.projectileSpeed * 0.8;
    for (let k = 0; k < BOSS_VOLLEY_SHOTS; k++) {
      const a = spin + (k / BOSS_VOLLEY_SHOTS) * Math.PI * 2;
      const dx = Math.sin(a);
      const dz = Math.cos(a);
      room.projectiles.push({
        id: room.nextProjectileId++,
        ownerId: boss.id,
        team: boss.team,
        x: boss.sim.x + dx * (arch.hitboxRadius + 4),
        y: boss.sim.y,
        z: boss.sim.z + dz * (arch.hitboxRadius + 4),
        vx: dx * speed,
        vy: -12,
        vz: dz * speed,
        damage: 7,
        heavy: true,
        ttl: 1.6,
      });
    }
  }
}

/**
 * One tick of survival: waves (spawn, cleared → bonus and break), and fly stings. Called after the
 * planes have flown.
 */
export function stepSurvival(room: ServerRoom, map: MapDefinition, dt: number, callbacks: LoopCallbacks): void {
  const s = room.survival;
  if (!s) return;
  const all = Array.from(room.players.values());

  // Next wave due
  if (s.nextWaveAt !== null) {
    if (room.elapsedTime >= s.nextWaveAt && s.wave < SURVIVAL_WAVES) {
      s.wave++;
      s.nextWaveAt = null;
      s.waveStartedAt = room.elapsedTime;
      spawnWave(room, map, s.wave);
      callbacks.emitRoomState(room);
    }
    return;
  }

  // Wave cleared: bonus, then a break before the next one (or victory after the last). A wave that
  // lasts too long ends too: the remaining enemies fly away (no bonus). The last wave ends with its
  // boss (its flies fly away; the boss stays shot down for the « coup de grâce »)
  const enemies = all.filter(isEnemy);
  const boss = s.bossId ? room.players.get(s.bossId) : undefined;
  if (boss) stepBoss(room, boss, all, callbacks);
  const bossDown = !!boss && !boss.sim.alive;
  const cleared = bossDown || !enemies.some((e) => e.sim.alive);
  if (cleared || room.elapsedTime - s.waveStartedAt > (boss ? BOSS_TIME_LIMIT : WAVE_TIME_LIMIT)) {
    if (cleared) for (const p of all) if (isDefender(p) && p.sim.alive) p.score += WAVE_CLEAR_BONUS;
    if (s.wave < SURVIVAL_WAVES) {
      s.nextWaveAt = room.elapsedTime + SURVIVAL_WAVE_PAUSE;
      offerUpgrades(room);
    }
    removeEnemies(room, bossDown ? s.bossId : null);
    callbacks.emitRoomState(room);
    return;
  }

  // Flies sting the pilots they fly into
  const defenders = all.filter((p) => isDefender(p) && p.sim.alive);
  for (const fly of enemies) {
    if (fly.enemyKind !== 'fly' || !fly.sim.alive) continue;
    fly.stingCooldown = Math.max(0, (fly.stingCooldown ?? 0) - dt);
    if (fly.stingCooldown > 0) continue;
    const reach = PLANE_ARCHETYPES.fly.hitboxRadius + 2;
    for (const target of defenders) {
      const r = reach + PLANE_ARCHETYPES[target.cosmetics.planeId].hitboxRadius;
      if (Math.hypot(target.sim.x - fly.sim.x, target.sim.y - fly.sim.y, target.sim.z - fly.sim.z) < r) {
        const sting = STING_DAMAGE * upgradeStats(target.upgrades ?? []).stingMul;
        applyCombatDamage(room, target, fly, sting, fly.sim.x, fly.sim.y, fly.sim.z, 'gun', undefined, callbacks);
        fly.stingCooldown = STING_COOLDOWN;
        break;
      }
    }
  }
}

/** Survival round result: won after the last wave, lost when no pilot has a plane or a life left. */
export function survivalOutcome(room: ServerRoom): RoundOutcome | null {
  const s = room.survival;
  if (!s) return null;
  const all = Array.from(room.players.values());
  const defenders = all.filter(isDefender);
  const stillIn = defenders.some((p) => p.sim.alive || p.sim.lives > 0);
  if (defenders.length > 0 && !stillIn) {
    return { finished: true, winnerId: null, winnerTeam: 'red', winnerName: 'Les mouches et les drones' };
  }
  const enemiesLeft = all.some((p) => isEnemy(p) && p.sim.alive);
  if (s.wave >= SURVIVAL_WAVES && !enemiesLeft && s.nextWaveAt === null) {
    return { finished: true, winnerId: null, winnerTeam: 'blue', winnerName: 'Les pilotes' };
  }
  if (room.roundTimer <= 0) {
    return { finished: true, winnerId: null, winnerTeam: 'blue', winnerName: 'Les pilotes (temps écoulé)' };
  }
  return null;
}

/** What the clients show: wave, enemies left, countdown to the next wave. */
export function survivalState(room: ServerRoom): SurvivalState | null {
  const s = room.survival;
  if (!s) return null;
  const enemiesLeft = Array.from(room.players.values()).filter((p) => isEnemy(p) && p.sim.alive).length;
  return {
    wave: s.wave,
    totalWaves: SURVIVAL_WAVES,
    enemiesLeft,
    nextWaveAtTimer: s.nextWaveAt === null ? null : room.roundTimer - (s.nextWaveAt - room.elapsedTime),
    bossId: s.bossId && room.players.has(s.bossId) ? s.bossId : null,
  };
}
