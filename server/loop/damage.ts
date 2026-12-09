import { pickRandomPowerUp } from '../../shared/powerups';
import { applyDamageToSim } from '../../shared/rules';
import { upgradeStats } from '../../shared/survivalUpgrades';
import type { PowerUpId } from '../../shared/types';
import type { ServerPlayer, ServerRoom } from '../types';
import { emitScores, type LoopCallbacks } from './callbacks';
import { round2 } from './geometry';
import { isGhost } from './planePower';
import { awardKillBonuses, noteDamage } from './bounties';
import { onContagionDeath } from './infection';
import { onEscalationKill } from '../escalation';
import type { PlanePowerId } from '../../shared/planePowers';

/** Damage to props and planes: hits, kills, crashes, kill feed. */
export function damageDestructible(
  room: ServerRoom,
  colliderOrDestructibleId: string,
  damage: number,
  attackerId: string,
  callbacks: LoopCallbacks
): boolean {
  const d = room.destructibles.find(
    (prop) => !prop.destroyed && (prop.id === colliderOrDestructibleId || prop.colliderId === colliderOrDestructibleId)
  );
  if (!d) return false;

  d.hp = Math.max(0, d.hp - damage);
  if (d.hp > 0) return true;

  d.destroyed = true;
  const breaker = room.players.get(attackerId);
  if (breaker) breaker.propsBroken++;
  room.destroyedColliderIds.add(d.colliderId);

  callbacks.emitHit(room, {
    targetId: d.id,
    attackerId,
    damage,
    x: round2(d.x),
    y: round2(d.y),
    z: round2(d.z),
    fatal: true,
  });

  if (d.dropsPowerUp) {
    const powerUpId = pickRandomPowerUp(Math.random, d.rewardPool);
    room.powerUps.push({
      id: `pu_${room.nextPowerUpId++}`,
      powerUpId,
      x: d.x,
      y: Math.max(24, d.y + 4),
      z: d.z,
    });
  }
  return true;
}

export function applyCombatDamage(
  room: ServerRoom,
  target: ServerPlayer,
  attacker: ServerPlayer | undefined,
  damage: number,
  hx: number,
  hy: number,
  hz: number,
  reason: 'gun' | 'secondary',
  powerUpId: PowerUpId | undefined,
  callbacks: LoopCallbacks,
  powerId?: PlanePowerId
): void {
  // « Mousse fantôme »: nothing touches the glider for a moment
  if (isGhost(target)) return;
  const now = Date.now();
  // Spawn protection absorbs the hit entirely: report 0 damage so clients show a light
  // "deflected" spark instead of a full hit (sound + camera shake) that did nothing.
  const absorbedBySpawnProtection = target.sim.invulnTimer > 0;
  const res = applyDamageToSim(target.sim, damage);
  if (!absorbedBySpawnProtection && attacker) {
    target.lastHitBy = attacker.id;
    target.lastHitAt = now;
    if (!res.shieldBlocked) noteDamage(target, attacker, now);
  }

  callbacks.emitHit(room, {
    targetId: target.id,
    attackerId: attacker?.id ?? target.id,
    damage: res.shieldBlocked || absorbedBySpawnProtection ? 0 : damage,
    x: round2(hx),
    y: round2(hy),
    z: round2(hz),
    fatal: res.eliminated,
  });

  if (res.eliminated) {
    target.deaths++;
    room.lastElimination = {
      victimId: target.id,
      killerId: attacker && attacker.id !== target.id ? attacker.id : null,
      at: room.elapsedTime,
    };
    if (attacker && attacker.id !== target.id) {
      attacker.kills++;
      attacker.score += 100;
      // « Survie », « pièces détachées »: each enemy shot down repairs a little
      if (target.enemyKind && attacker.upgrades?.length && attacker.sim.alive) {
        const heal = upgradeStats(attacker.upgrades).killHeal;
        if (heal > 0) attacker.sim.hp = Math.min(attacker.sim.maxHp, attacker.sim.hp + heal);
      }
    }
    // Streaks, end of streak, assists, rescue (after the line of the kill itself)
    const killer = attacker && attacker.id !== target.id ? attacker : null;
    // « Contagion »: stung down by a fly, the pilot comes back as a fly
    const infection = room.settings.mode === 'contagion' && !!killer && killer.team === 'red' && target.team === 'blue';
    onContagionDeath(room, target);
    callbacks.emitKillFeed(room, {
      id: `${now}-${Math.random().toString(36).slice(2, 7)}`,
      killerName: attacker?.nickname ?? 'Inconnu',
      killerTeam: attacker?.team ?? 'none',
      victimName: target.nickname,
      victimTeam: target.team,
      reason,
      powerUpId,
      ...(powerId ? { powerId } : {}),
      ...(infection ? { infection: true } : {}),
      timestamp: now,
    });
    awardKillBonuses(room, killer, target, now, callbacks);
    onEscalationKill(room, killer, target, callbacks);
    emitScores(room, callbacks);
  }
}

export function handlePlaneCrashDamage(
  room: ServerRoom,
  player: ServerPlayer,
  damage: number,
  reason: 'crash' | 'oob' | 'vacuum' | 'hazard',
  callbacks: LoopCallbacks,
  hazardNameFr?: string
): void {
  // The boss is too big to be broken by a wall or a hazard: it only gets scratched
  if (player.enemyKind === 'boss') damage = Math.min(damage, 4);
  const res = applyDamageToSim(player.sim, damage);
  if (res.eliminated) {
    const now = Date.now();
    player.deaths++;
    player.crashes++;
    onContagionDeath(room, player);
    const recentAttacker =
      player.lastHitBy && now - player.lastHitAt < 5000
        ? room.players.get(player.lastHitBy)
        : null;
    if (recentAttacker && recentAttacker.id !== player.id) {
      recentAttacker.kills++;
      recentAttacker.score += 100;
    }
    room.lastElimination = {
      victimId: player.id,
      killerId: recentAttacker && recentAttacker.id !== player.id ? recentAttacker.id : null,
      at: room.elapsedTime,
    };
    callbacks.emitHit(room, {
      targetId: player.id,
      attackerId: recentAttacker?.id ?? player.id,
      damage,
      x: round2(player.sim.x),
      y: round2(player.sim.y),
      z: round2(player.sim.z),
      fatal: true,
    });
    callbacks.emitKillFeed(room, {
      id: `${now}-${Math.random().toString(36).slice(2, 7)}`,
      killerName: recentAttacker?.nickname ?? '',
      killerTeam: recentAttacker?.team ?? 'none',
      victimName: player.nickname,
      victimTeam: player.team,
      reason,
      hazardNameFr,
      timestamp: now,
    });
    awardKillBonuses(room, recentAttacker && recentAttacker.id !== player.id ? recentAttacker : null, player, now, callbacks);
    onEscalationKill(room, recentAttacker && recentAttacker.id !== player.id ? recentAttacker : null, player, callbacks);
    emitScores(room, callbacks);
  }
}
