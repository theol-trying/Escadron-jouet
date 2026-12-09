import { a11y, isAlly, markerColor, zoneColor } from '../../settings/accessibility';
import type { PlaneId, SurvivalState, TeamId } from '../../../shared/types';
import { ESCALATION_LADDER, escalationStep, nextEscalationPlane } from '../../../shared/escalation';
import { FIRECRACKER_FUSE_MAX, type FirecrackerRoomState } from '../../../shared/firecracker';
import type { HudFrameData, ObjectiveHud, ProjectedLabel } from '../../engine/engineTypes';
import type { ZoneState } from '../../engine/objectives3d';
import { FR } from '../../i18n/fr';

/** Text and small HTML pieces of the in-flight HUD (pure functions, updated every frame). */

/** Round timer, e.g. 03:52 (rounded up: 0.2 s left still shows 00:01). */
export function formatTimer(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

/** Race chrono, e.g. 1:07.4 */
export function formatRaceTime(seconds: number): string {
  // Round to the tenth first, so 9.96 s reads 0:10.0 (not 0:010.0) and 59.96 s reads 1:00.0
  const tenths = Math.round(Math.max(0, seconds) * 10);
  const m = Math.floor(tenths / 600);
  const rest = (tenths - m * 600) / 10;
  return `${m}:${rest < 10 ? '0' : ''}${rest.toFixed(1)}`;
}

export function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Progress bar colour of the king-of-the-sky panel (same colours as the 3D zone, see accessibility.ts) */
export const ZONE_BAR_COLORS: Record<ZoneState, string> = {
  free: zoneColor('free', false),
  mine: zoneColor('mine', false),
  mine_contested: zoneColor('mine_contested', false),
  theirs: zoneColor('theirs', false),
  contested: zoneColor('contested', false),
};

/** Objective panel under the round bar: race progress or crown time. */
export function objectivePanelText(obj: ObjectiveHud): {
  title: string;
  main: string;
  sub: string;
  barPct: number;
  barColor: string;
} {
  if (obj.kind === 'race') {
    return {
      title: FR.objectives.raceTitle,
      main: obj.finished
        ? `${FR.objectives.finished} ${formatRaceTime(obj.time)}`
        : `${FR.objectives.ring} ${obj.ringsPassed + 1} / ${obj.ringsTotal} · ${FR.objectives.lap} ${obj.lap} / ${obj.laps}`,
      sub: obj.finished
        ? obj.newRecord
          ? FR.objectives.newRecord
          : obj.best !== null
            ? `${FR.objectives.best} : ${formatRaceTime(obj.best)}`
            : ''
        : `${formatRaceTime(obj.time)}${obj.best !== null ? ` · ${FR.objectives.best} ${formatRaceTime(obj.best)}` : ''}`,
      barPct: (obj.ringsPassed / Math.max(1, obj.ringsTotal)) * 100,
      barColor: '#facc15',
    };
  }
  if (obj.kind === 'sock') {
    const o = FR.objectives;
    const mine = obj.myTeam === 'red' ? obj.red : obj.myTeam === 'blue' ? obj.blue : Math.max(obj.red, obj.blue);
    const hint = {
      carrying: o.sockCarrying,
      waitHome: o.sockWaitHome,
      stolen: o.sockStolen,
      dropped: o.sockDropped,
      mate: o.sockMateCarrying,
      go: o.sockGo,
    }[obj.status];
    return {
      title: o.sockTitle,
      main: o.sockScore(obj.red, obj.blue, obj.target),
      sub: hint,
      barPct: (mine / Math.max(1, obj.target)) * 100,
      barColor: obj.myTeam === 'red' ? '#ef4444' : '#3b82f6',
    };
  }
  return {
    title: FR.objectives.kingTitle,
    main: `${FR.objectives.crown} ${obj.mine.toFixed(1)} / ${obj.target} s · ${FR.objectives.zone[obj.zoneState]}`,
    sub: `${obj.leaderName ? `${FR.objectives.leader} : ${obj.leaderName} (${obj.leaderValue.toFixed(0)} s) · ` : ''}${FR.objectives.movesIn} ${Math.ceil(obj.movesIn)} s`,
    barPct: (obj.mine / obj.target) * 100,
    barColor: zoneColor(obj.zoneState),
  };
}

/** « Contagion »: pilots and flies left (in the objective panel place), from the room state. */
export function contagionPanelText(
  players: ReadonlyArray<{ id: string; team: TeamId; isEnemy?: boolean }>,
  localPlayerId: string
): { title: string; main: string; sub: string; barPct: number; barColor: string } {
  const o = FR.objectives;
  const pilots = players.filter((p) => !p.isEnemy && p.team === 'blue').length;
  const flies = players.filter((p) => !p.isEnemy && p.team === 'red').length;
  const iAmFly = players.find((p) => p.id === localPlayerId)?.team === 'red';
  return {
    title: o.contagionTitle,
    main: o.contagionCount(pilots, flies),
    sub: iAmFly ? o.contagionFlyHint : o.contagionPilotHint,
    barPct: (pilots / Math.max(1, pilots + flies)) * 100,
    barColor: '#38bdf8',
  };
}

/** « Survie »: wave panel (in the objective panel place), from the room state and the round timer. */
export function survivalPanelText(
  s: SurvivalState,
  roundTimer: number
): { title: string; main: string; sub: string; barPct: number; barColor: string } {
  const o = FR.objectives;
  const waiting = s.nextWaveAtTimer !== null;
  const nextIn = waiting ? Math.max(0, Math.ceil(roundTimer - (s.nextWaveAtTimer ?? 0))) : 0;
  const bossWave = s.wave >= s.totalWaves;
  const nextIsBoss = s.wave + 1 >= s.totalWaves;
  return {
    title: o.survivalTitle,
    main: waiting
      ? s.wave === 0
        ? o.survivalReady
        : `${o.survivalWave} ${s.wave} / ${s.totalWaves} ${o.survivalCleared}`
      : bossWave
        ? `${o.survivalBossWave} · ${s.enemiesLeft} ${s.enemiesLeft > 1 ? o.survivalEnemies : o.survivalEnemy}`
        : `${o.survivalWave} ${s.wave} / ${s.totalWaves} · ${s.enemiesLeft} ${s.enemiesLeft > 1 ? o.survivalEnemies : o.survivalEnemy}`,
    sub: waiting
      ? `${nextIsBoss ? o.survivalBossWave : `${o.survivalWave} ${s.wave + 1}`} ${o.survivalNextIn} ${nextIn} s`
      : bossWave
        ? o.survivalBossHint
        : o.survivalHint,
    barPct: ((waiting ? s.wave : Math.max(0, s.wave - 1)) / s.totalWaves) * 100,
    barColor: '#a3e635',
  };
}

/** Status badges: bubble shield, turbo, magnet, glue. */
export function statusBadgesHtml(data: Pick<HudFrameData, 'shielded' | 'turboActive' | 'magnetActive' | 'glued'>): string {
  const parts: string[] = [];
  if (data.shielded) {
    parts.push(
      `<span class="rounded-lg border border-black bg-purple-600 px-2 py-0.5 text-[0.6875rem] font-extrabold text-white">${FR.hud.shieldActive}</span>`
    );
  }
  if (data.turboActive) {
    parts.push(
      `<span class="rounded-lg border border-black bg-emerald-500 px-2 py-0.5 text-[0.6875rem] font-extrabold text-slate-950">${FR.hud.turboActive}</span>`
    );
  }
  if (data.magnetActive) {
    parts.push(
      `<span class="rounded-lg border border-black bg-pink-500 px-2 py-0.5 text-[0.6875rem] font-extrabold text-white">${FR.hud.magnetActive}</span>`
    );
  }
  if (data.glued) {
    parts.push(
      `<span class="rounded-lg border border-black bg-yellow-400 px-2 py-0.5 text-[0.6875rem] font-extrabold text-slate-950">${FR.hud.gluedWarning}</span>`
    );
  }
  return parts.join('');
}

/** Labels closer than this (cm) show the pilot's name and health; farther ones only the edge arrow. */
export const LABEL_RANGE = 360;

/**
 * Name tags of the other pilots (name + health bar above the plane) and, for planes off-screen or
 * too far, an arrow on a ring near the screen edge pointing toward them.
 */
/**
 * One name tag or edge arrow: its content (changes rarely: name, health, team) apart from where it
 * goes (every frame), so the HUD moves the same elements instead of rebuilding them.
 */
export interface LabelPiece {
  html: string;
  x: number;
  y: number;
  /** Placement around the point (and rotation of an arrow) */
  transform: string;
}

export function planeLabelsHtml(
  labels: readonly ProjectedLabel[],
  vw: number,
  vh: number,
  localTeam: TeamId | null = null,
  colorBlind = a11y.colorBlind
): string {
  return planeLabelPieces(labels, vw, vh, localTeam, colorBlind)
    .map(
      (p) =>
        `<div style="position:absolute;left:${p.x}px;top:${p.y}px;transform:${p.transform};pointer-events:none;text-align:center;">${p.html}</div>`
    )
    .join('');
}

export function planeLabelPieces(
  labels: readonly ProjectedLabel[],
  vw: number,
  vh: number,
  localTeam: TeamId | null = null,
  colorBlind = a11y.colorBlind
): LabelPiece[] {
  const pieces: LabelPiece[] = [];
  for (const lbl of labels) {
    const badgeColor = markerColor(lbl.team, localTeam, colorBlind);
    // Colour-blind players: allies get a round marker, enemies the usual sharp one
    const allyShape = colorBlind && isAlly(lbl.team, localTeam);
    // Signalled by a teammate: always named, with a yellow « repéré » tag, and a yellow edge arrow
    if (lbl.onScreen && (lbl.distance < LABEL_RANGE || lbl.signaled)) {
      const lx = Math.round(lbl.screenX);
      const ly = Math.round(lbl.screenY - 14);
      const spotted = lbl.signaled
        ? `<div style="display:inline-block;margin-bottom:2px;padding:0 5px;border:2px solid #09090b;border-radius:6px;background:#facc15;color:#09090b;font-size:0.625rem;font-weight:900;">⚠ ${FR.chat.spotted}</div>`
        : '';
      pieces.push({
        x: lx,
        y: ly,
        transform: 'translate(-50%,-100%)',
        html: `${spotted}<div style="font-size:0.6875rem;font-weight:800;color:#fff;text-shadow:0 1px 0 #09090b,1px 0 0 #09090b,-1px 0 0 #09090b,0 -1px 0 #09090b;white-space:nowrap;">${lbl.honking ? '📯 ' : ''}${escapeHtml(lbl.nickname)}</div><div style="width:42px;height:4px;margin:2px auto 0;background:#18181b;border:1px solid #09090b;border-radius:2px;overflow:hidden;"><div style="width:${Math.round(lbl.hpRatio * 100)}%;height:100%;background:${badgeColor};"></div></div>`,
      });
    } else {
      // Off-screen edge indicator
      const cx = vw * 0.5;
      const cy = vh * 0.5;
      const rad = Math.min(cx - 38, cy - 38);
      const ex = Math.round(cx + Math.cos(lbl.angle) * rad);
      const ey = Math.round(cy + Math.sin(lbl.angle) * rad);
      const deg = Math.round((lbl.angle * 180) / Math.PI + 90);
      const arrow = lbl.signaled ? { half: 10, len: 18, color: '#facc15' } : { half: 7, len: 13, color: badgeColor };
      if (allyShape && !lbl.signaled) {
        pieces.push({
          x: ex,
          y: ey,
          transform: 'translate(-50%,-50%)',
          html: `<div style="width:12px;height:12px;border-radius:50%;background:${arrow.color};border:2px solid #09090b;"></div>`,
        });
        continue;
      }
      pieces.push({
        x: ex,
        y: ey,
        transform: `translate(-50%,-50%) rotate(${deg}deg)`,
        html: `<div style="width:0;height:0;border-left:${arrow.half}px solid transparent;border-right:${arrow.half}px solid transparent;border-bottom:${arrow.len}px solid ${arrow.color};filter:drop-shadow(0 1px 0 #09090b);"></div>`,
      });
    }
  }
  return pieces;
}

/** « Escalade des jouets »: the local pilot's step on the ladder and the next plane. */
export function escalationPanelText(
  players: ReadonlyArray<{ id: string; cosmetics: { planeId: PlaneId } }>,
  localPlayerId: string,
  planeName: (id: PlaneId) => string
): { title: string; main: string; sub: string; barPct: number; barColor: string } {
  const o = FR.objectives;
  const me = players.find((p) => p.id === localPlayerId);
  const step = me ? Math.max(0, escalationStep(me.cosmetics.planeId)) : 0;
  const total = ESCALATION_LADDER.length;
  const next = nextEscalationPlane(step);
  return {
    title: o.escalationTitle,
    main: o.escalationStep(step + 1, total),
    sub: next ? o.escalationNext(planeName(next)) : o.escalationLast,
    barPct: ((step + 1) / total) * 100,
    barColor: next ? '#f59e0b' : '#ef4444',
  };
}

/** « Pétard à mèche »: who carries it, the fuse left, how many pilots are still in. */
export function firecrackerPanelText(
  state: FirecrackerRoomState | null | undefined,
  players: ReadonlyArray<{ id: string; nickname: string; isEnemy?: boolean }>,
  localPlayerId: string,
  roundTimer: number,
  stillIn: number
): { title: string; main: string; sub: string; barPct: number; barColor: string } {
  const o = FR.objectives;
  const carrierId = state?.carrierId ?? null;
  const left = state?.blowsAtTimer != null ? Math.max(0, roundTimer - state.blowsAtTimer) : 0;
  if (!carrierId) {
    return { title: o.firecrackerTitle, main: o.firecrackerWaiting, sub: o.firecrackerLeft(stillIn), barPct: 0, barColor: '#f97316' };
  }
  const mine = carrierId === localPlayerId;
  const name = players.find((p) => p.id === carrierId)?.nickname ?? '?';
  return {
    title: o.firecrackerTitle,
    main: mine ? o.firecrackerMine : o.firecrackerOther(name),
    sub: mine ? o.firecrackerMineHint : `${o.firecrackerFlee} · ${o.firecrackerLeft(stillIn)}`,
    barPct: Math.min(100, (left / FIRECRACKER_FUSE_MAX) * 100),
    barColor: left < 5 ? '#ef4444' : '#f97316',
  };
}
