import {
  ASSIST_POINTS,
  ASSIST_WINDOW_MS,
  MULTI_KILL_WINDOW_MS,
  multiKillBonus,
  RESCUE_POINTS,
  RESCUE_WINDOW_MS,
  SHUTDOWN_MIN_STREAK,
  SHUTDOWN_POINTS,
  streakBonus,
  type BonusKind,
} from '../../shared/bounties';
import type { ServerPlayer, ServerRoom } from '../types';
import type { LoopCallbacks } from './callbacks';

/** Remembers that `attacker` just hurt `target` (for assists and rescues). */
export function noteDamage(target: ServerPlayer, attacker: ServerPlayer, now: number): void {
  if (attacker.id === target.id) return;
  (target.recentDamagers ??= new Map()).set(attacker.id, now);
}

function feedId(now: number): string {
  return `${now}-${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * A plane was shot down (by `killer`, or by nobody: crash, hazard…): streaks, end of streak,
 * assists and rescue. The victim's streak and the hits it took are cleared in every case.
 */
export function awardKillBonuses(
  room: ServerRoom,
  killer: ServerPlayer | null | undefined,
  victim: ServerPlayer,
  now: number,
  callbacks: LoopCallbacks
): void {
  const victimStreak = victim.streak ?? 0;
  const damagers = victim.recentDamagers;
  victim.streak = 0;
  victim.recentDamagers = undefined;
  if (!killer || killer.id === victim.id) return;

  const give = (p: ServerPlayer, kind: BonusKind, points: number, extra: { count?: number; name?: string } = {}) => {
    p.score += points;
    callbacks.emitBonus?.(room, { playerId: p.id, kind, points, ...extra });
  };

  // Kills in a row without dying
  killer.streak = (killer.streak ?? 0) + 1;
  const streak = streakBonus(killer.streak);
  if (streak) {
    if (killer.sim.alive) killer.sim.hp = Math.min(killer.sim.maxHp, killer.sim.hp + streak.repair);
    give(killer, 'streak', streak.points, { count: killer.streak });
    callbacks.emitKillFeed(room, {
      id: feedId(now),
      killerName: killer.nickname,
      killerTeam: killer.team,
      victimName: '',
      victimTeam: 'none',
      reason: 'bonus',
      bonusKind: 'streak',
      bonusCount: killer.streak,
      timestamp: now,
    });
  }

  // « Doublé ! », « Triplé ! »: planes shot down in a quick row, announced to the whole room
  killer.multiKill = killer.lastKillAt !== undefined && now - killer.lastKillAt <= MULTI_KILL_WINDOW_MS ? (killer.multiKill ?? 1) + 1 : 1;
  killer.lastKillAt = now;
  const multi = multiKillBonus(killer.multiKill);
  if (multi) {
    give(killer, 'multi', multi, { count: killer.multiKill });
    callbacks.emitKillFeed(room, {
      id: feedId(now),
      killerName: killer.nickname,
      killerTeam: killer.team,
      victimName: '',
      victimTeam: 'none',
      reason: 'bonus',
      bonusKind: 'multi',
      bonusCount: killer.multiKill,
      timestamp: now,
    });
  }

  // The end of someone else's streak
  if (victimStreak >= SHUTDOWN_MIN_STREAK) {
    give(killer, 'shutdown', SHUTDOWN_POINTS, { count: victimStreak, name: victim.nickname });
    callbacks.emitKillFeed(room, {
      id: feedId(now),
      killerName: killer.nickname,
      killerTeam: killer.team,
      victimName: victim.nickname,
      victimTeam: victim.team,
      reason: 'bonus',
      bonusKind: 'shutdown',
      bonusCount: victimStreak,
      timestamp: now,
    });
  }

  // Rescue: the victim was just hitting one of the killer's teammates
  if (killer.team !== 'none') {
    for (const mate of room.players.values()) {
      if (mate.id === killer.id || mate.team !== killer.team || !mate.sim.alive) continue;
      const at = mate.recentDamagers?.get(victim.id);
      if (at !== undefined && now - at <= RESCUE_WINDOW_MS) {
        give(killer, 'rescue', RESCUE_POINTS, { name: mate.nickname });
        break;
      }
    }
  }

  // Assists: everyone else who hit the victim in the last seconds
  if (damagers) {
    for (const [id, at] of damagers) {
      if (id === killer.id || id === victim.id || now - at > ASSIST_WINDOW_MS) continue;
      const helper = room.players.get(id);
      if (!helper) continue;
      // A teammate's plane hit by friendly fire does not make an assist
      if (helper.team !== 'none' && helper.team === victim.team) continue;
      helper.assists = (helper.assists ?? 0) + 1;
      give(helper, 'assist', ASSIST_POINTS, { name: victim.nickname });
    }
  }
}
