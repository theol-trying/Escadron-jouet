import { MAPS } from '../../../shared/maps/index';
import type { MapId, TeamId } from '../../../shared/types';
import { a11y, isAlly, markerColor } from '../../settings/accessibility';
import type { MinimapBlip } from '../../engine/engineTypes';

/**
 * Minimap (seen from above): a few landmarks of the room and one blip per plane — our own as a
 * yellow arrow pointing where we fly, the others as dots in their team colour.
 */
/** The room's backdrop (floor, furniture, paths, updrafts), drawn once per room and size. */
const backdrops = new Map<string, HTMLCanvasElement>();

function backdropFor(mapId: MapId, w: number, h: number): HTMLCanvasElement | null {
  const key = `${mapId}:${w}x${h}`;
  let canvas = backdrops.get(key);
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    paintBackdrop(ctx, mapId, w, h);
    backdrops.set(key, canvas);
  }
  return canvas;
}

export function drawMinimap(
  canvas: HTMLCanvasElement,
  mapId: MapId,
  blips: readonly MinimapBlip[],
  localTeam: TeamId | null = null
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  const activeMap = MAPS[mapId] ?? MAPS.desk;
  ctx.clearRect(0, 0, w, h);
  const backdrop = backdropFor(mapId, w, h);
  if (backdrop) ctx.drawImage(backdrop, 0, 0);
  else paintBackdrop(ctx, mapId, w, h);
  const hb = activeMap.hardBounds;
  const toMx = (wx: number) => ((wx - hb.minX) / (hb.maxX - hb.minX)) * w;
  const toMy = (wz: number) => ((wz - hb.minZ) / (hb.maxZ - hb.minZ)) * h;
  drawBlips(ctx, blips, localTeam, toMx, toMy);
}

function paintBackdrop(ctx: CanvasRenderingContext2D, mapId: MapId, w: number, h: number): void {
  const activeMap = MAPS[mapId] ?? MAPS.desk;

  // Floor backdrop per map
  ctx.fillStyle = mapId === 'garden' ? '#14532D' : '#0F172A';
  ctx.fillRect(0, 0, w, h);

  const hb = activeMap.hardBounds;
  const toMx = (wx: number) => ((wx - hb.minX) / (hb.maxX - hb.minX)) * w;
  const toMy = (wz: number) => ((wz - hb.minZ) / (hb.maxZ - hb.minZ)) * h;

  if (mapId === 'kitchen') {
    ctx.fillStyle = '#334155';
    ctx.fillRect(toMx(-225), toMy(-182), toMx(110) - toMx(-225), toMy(-102) - toMy(-182));
    ctx.fillRect(toMx(-94), toMy(10), toMx(94) - toMx(-94), toMy(78) - toMy(10));
    ctx.fillStyle = '#E0F2FE';
    ctx.fillRect(toMx(158), toMy(-178), toMx(244) - toMx(158), toMy(-92) - toMy(-178));
    // Stove heat & Blender hazard markers
    ctx.fillStyle = '#FB923C';
    ctx.beginPath();
    ctx.arc(toMx(8), toMy(-142), 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#EF4444';
    ctx.beginPath();
    ctx.arc(toMx(44), toMy(44), 4.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (mapId === 'garden') {
    ctx.fillStyle = '#D97706';
    ctx.fillRect(toMx(-164), toMy(-138), toMx(-96) - toMx(-164), toMy(-68) - toMy(-138));
    ctx.fillStyle = '#FDE68A';
    ctx.fillRect(toMx(-185), toMy(55), toMx(-85) - toMx(-185), toMy(145) - toMy(55));
    ctx.fillStyle = '#38BDF8';
    ctx.beginPath();
    ctx.arc(toMx(18), toMy(18), 4.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (mapId !== 'desk') {
    // Other rooms: footprint of the big furniture and the path of what moves (train…)
    ctx.fillStyle = '#334155';
    for (const c of activeMap.colliders) {
      if (c.kind !== 'box' || c.tier !== 'static' || c.maxY - c.minY < 25) continue;
      ctx.fillRect(toMx(c.minX), toMy(c.minZ), toMx(c.maxX) - toMx(c.minX), toMy(c.maxZ) - toMy(c.minZ));
    }
    ctx.strokeStyle = '#FBBF24';
    ctx.lineWidth = 1;
    for (const m of activeMap.movers ?? []) {
      ctx.beginPath();
      if (m.kind === 'loop') {
        m.points.forEach((p, i) => (i ? ctx.lineTo(toMx(p.x), toMy(p.z)) : ctx.moveTo(toMx(p.x), toMy(p.z))));
        ctx.closePath();
      } else if (m.kind === 'orbit') {
        ctx.ellipse(toMx(m.cx), toMy(m.cz), toMx(m.cx + m.radius) - toMx(m.cx), toMy(m.cz + m.radius) - toMy(m.cz), 0, 0, Math.PI * 2);
      } else if (m.kind === 'swing') {
        // The seats' path: a short line along Z under the top bar
        const reach = Math.sin(Math.max(...m.amplitudes)) * m.ropeLength;
        for (const x of m.seats) {
          ctx.moveTo(toMx(x), toMy(m.pivotZ - reach));
          ctx.lineTo(toMx(x), toMy(m.pivotZ + reach));
        }
      }
      ctx.stroke();
    }
    // Updrafts (orange) and deadly spots (red)
    ctx.fillStyle = 'rgba(251, 146, 60, 0.55)';
    for (const u of activeMap.updraftZones) {
      ctx.beginPath();
      ctx.arc(toMx(u.x), toMy(u.z), Math.max(3, toMx(u.x + u.radius) - toMx(u.x)), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#EF4444';
    for (const hz of activeMap.hazardZones) {
      ctx.beginPath();
      ctx.arc(toMx(hz.x), toMy(hz.z), 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    ctx.fillStyle = '#92400E';
    ctx.fillRect(toMx(-195), toMy(-120), toMx(145) - toMx(-195), toMy(35) - toMy(-120));
    ctx.strokeStyle = '#FDE68A';
    ctx.lineWidth = 1;
    ctx.strokeRect(toMx(-195), toMy(-120), toMx(145) - toMx(-195), toMy(35) - toMy(-120));
  }
}

function drawBlips(
  ctx: CanvasRenderingContext2D,
  blips: readonly MinimapBlip[],
  localTeam: TeamId | null,
  toMx: (wx: number) => number,
  toMy: (wz: number) => number
): void {
  for (const b of blips) {
    ctx.save();
    ctx.translate(toMx(b.x), toMy(b.z));
    ctx.rotate(-b.yaw);
    ctx.beginPath();
    if (b.isLocal) {
      ctx.fillStyle = '#FACC15';
      ctx.moveTo(0, -6);
      ctx.lineTo(4.5, 5);
      ctx.lineTo(-4.5, 5);
    } else if (a11y.colorBlind) {
      // Colour-blind players: allies blue and round, enemies orange and square
      ctx.fillStyle = markerColor(b.team, localTeam);
      if (isAlly(b.team, localTeam)) ctx.arc(0, 0, 3.4, 0, Math.PI * 2);
      else ctx.rect(-3.2, -3.2, 6.4, 6.4);
    } else {
      ctx.fillStyle = b.team === 'red' ? '#EF4444' : b.team === 'blue' ? '#38BDF8' : '#FB7185';
      ctx.arc(0, 0, 3.2, 0, Math.PI * 2);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}
