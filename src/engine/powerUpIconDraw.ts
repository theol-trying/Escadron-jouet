import { POWERUPS } from '../../shared/powerups';
import type { PowerUpId } from '../../shared/types';

/**
 * Pictograms of the power-ups, drawn on a canvas: a round toy badge in the power-up's colour with
 * a white symbol (missile, water drop, firecracker, glue, battery, bubble, tape, magnet). Used on
 * the pickups floating in the room and in the HUD item slot, so both read the same.
 * (No Three.js here: the HUD imports it, and Three.js must stay out of the first download.)
 */

const INK = '#1e293b';
/** Rounded rectangle path (ctx.roundRect is missing on older Safari). */
function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
const SPARK = '#FDE047';

/** Draws the badge of `id` filling a `size` × `size` square at the origin of `ctx`. */
export function drawPowerUpIcon(ctx: CanvasRenderingContext2D, id: PowerUpId, size: number): void {
  const def = POWERUPS[id];
  ctx.save();
  ctx.scale(size / 100, size / 100);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Badge: colour disc, thick toy outline, a shine on the top-left
  ctx.beginPath();
  ctx.arc(50, 50, 44, 0, Math.PI * 2);
  ctx.fillStyle = def.colorHex;
  ctx.fill();
  ctx.lineWidth = 7;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(50, 50, 35, Math.PI * 1.08, Math.PI * 1.42);
  ctx.lineWidth = 5;
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.stroke();

  ctx.lineWidth = 4;
  ctx.strokeStyle = INK;
  ctx.fillStyle = '#FFFFFF';
  const shape = (fill: string = '#FFFFFF') => {
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.stroke();
  };

  switch (id) {
    case 'rubber_missile': {
      ctx.save();
      ctx.translate(50, 52);
      ctx.rotate(Math.PI / 4);
      // flame, fins, body with a pointed nose, a band in the badge colour
      ctx.beginPath();
      ctx.moveTo(-6, 16);
      ctx.lineTo(0, 31);
      ctx.lineTo(6, 16);
      ctx.closePath();
      shape(SPARK);
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(s * 8, 2);
        ctx.lineTo(s * 17, 19);
        ctx.lineTo(s * 8, 16);
        ctx.closePath();
        shape();
      }
      ctx.beginPath();
      ctx.moveTo(0, -31);
      ctx.quadraticCurveTo(10, -22, 9, -12);
      ctx.lineTo(9, 16);
      ctx.lineTo(-9, 16);
      ctx.lineTo(-9, -12);
      ctx.quadraticCurveTo(-10, -22, 0, -31);
      ctx.closePath();
      shape();
      ctx.beginPath();
      ctx.moveTo(-8, -6);
      ctx.lineTo(8, -6);
      ctx.lineWidth = 5;
      ctx.strokeStyle = def.colorHex;
      ctx.stroke();
      ctx.restore();
      break;
    }
    case 'water_bomb': {
      ctx.beginPath();
      ctx.moveTo(50, 20);
      ctx.bezierCurveTo(57, 32, 69, 43, 69, 57);
      ctx.arc(50, 57, 19, 0, Math.PI, false);
      ctx.bezierCurveTo(31, 43, 43, 32, 50, 20);
      ctx.closePath();
      shape();
      ctx.beginPath();
      ctx.arc(50, 57, 11, Math.PI * 0.55, Math.PI * 0.95);
      ctx.lineWidth = 4;
      ctx.strokeStyle = def.colorHex;
      ctx.stroke();
      break;
    }
    case 'firecracker': {
      ctx.save();
      ctx.translate(46, 56);
      ctx.rotate(-0.35);
      // fuse and its spark
      ctx.beginPath();
      ctx.moveTo(0, -20);
      ctx.quadraticCurveTo(2, -30, 10, -32);
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.beginPath();
      for (let k = 0; k < 10; k++) {
        const r = k % 2 === 0 ? 9 : 4;
        const a = (k / 10) * Math.PI * 2;
        const px = 12 + Math.cos(a) * r;
        const py = -34 + Math.sin(a) * r;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.lineWidth = 3;
      shape(SPARK);
      // stick with two stripes
      ctx.lineWidth = 4;
      ctx.beginPath();
      roundedRect(ctx, -10, -20, 20, 42, 5);
      shape();
      ctx.fillStyle = def.colorHex;
      ctx.fillRect(-8, -10, 16, 6);
      ctx.fillRect(-8, 6, 16, 6);
      ctx.restore();
      break;
    }
    case 'glue_mine': {
      ctx.beginPath();
      ctx.moveTo(24, 56);
      ctx.bezierCurveTo(24, 30, 76, 30, 76, 56);
      ctx.lineTo(76, 60);
      ctx.quadraticCurveTo(66, 62, 64, 66);
      ctx.lineTo(64, 76);
      ctx.arc(59, 76, 5, 0, Math.PI, false);
      ctx.lineTo(54, 64);
      ctx.quadraticCurveTo(46, 62, 42, 64);
      ctx.lineTo(42, 70);
      ctx.arc(37, 70, 5, 0, Math.PI, false);
      ctx.lineTo(32, 62);
      ctx.quadraticCurveTo(26, 62, 24, 60);
      ctx.closePath();
      shape();
      ctx.beginPath();
      ctx.arc(40, 46, 4, 0, Math.PI * 2);
      ctx.fillStyle = def.colorHex;
      ctx.fill();
      break;
    }
    case 'turbo_battery': {
      ctx.beginPath();
      roundedRect(ctx, 42, 22, 16, 9, 3);
      shape('#CBD5E1');
      ctx.beginPath();
      roundedRect(ctx, 31, 29, 38, 49, 7);
      shape();
      ctx.beginPath();
      ctx.moveTo(55, 35);
      ctx.lineTo(41, 56);
      ctx.lineTo(50, 56);
      ctx.lineTo(45, 72);
      ctx.lineTo(60, 50);
      ctx.lineTo(51, 50);
      ctx.closePath();
      ctx.lineWidth = 3;
      shape(SPARK);
      break;
    }
    case 'bubble_shield': {
      ctx.beginPath();
      ctx.arc(48, 54, 22, 0, Math.PI * 2);
      shape('rgba(255,255,255,0.92)');
      ctx.beginPath();
      ctx.arc(48, 54, 14, Math.PI * 1.1, Math.PI * 1.45);
      ctx.lineWidth = 4;
      ctx.strokeStyle = def.colorHex;
      ctx.stroke();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(73, 30, 7, 0, Math.PI * 2);
      shape();
      ctx.beginPath();
      ctx.arc(29, 26, 4.5, 0, Math.PI * 2);
      shape();
      break;
    }
    case 'repair_tape': {
      // strip coming off the roll, then the roll with its hole
      ctx.beginPath();
      ctx.moveTo(52, 70);
      ctx.lineTo(80, 64);
      ctx.lineTo(76, 69);
      ctx.lineTo(81, 73);
      ctx.lineTo(54, 79);
      ctx.closePath();
      shape();
      ctx.beginPath();
      ctx.arc(44, 50, 24, 0, Math.PI * 2);
      shape();
      ctx.beginPath();
      ctx.arc(44, 50, 10, 0, Math.PI * 2);
      shape(def.colorHex);
      break;
    }
    case 'magnet': {
      ctx.beginPath();
      ctx.moveTo(27, 48);
      ctx.arc(50, 48, 23, Math.PI, 0, false);
      ctx.lineTo(73, 74);
      ctx.lineTo(60, 74);
      ctx.lineTo(60, 48);
      ctx.arc(50, 48, 10, 0, Math.PI, true);
      ctx.lineTo(40, 74);
      ctx.lineTo(27, 74);
      ctx.closePath();
      shape();
      ctx.fillStyle = '#94A3B8';
      ctx.fillRect(29, 64, 9, 8);
      ctx.fillRect(62, 64, 9, 8);
      break;
    }
    case 'dart': {
      // A dart flying up-right: feathers, shaft, silver point
      ctx.save();
      ctx.translate(50, 50);
      ctx.rotate(Math.PI / 4);
      ctx.beginPath();
      ctx.moveTo(-4, 14);
      ctx.lineTo(-11, 30);
      ctx.lineTo(0, 24);
      ctx.lineTo(11, 30);
      ctx.lineTo(4, 14);
      ctx.closePath();
      shape();
      ctx.beginPath();
      roundedRect(ctx, -4, -16, 8, 32, 3);
      shape();
      ctx.beginPath();
      ctx.moveTo(-5, -16);
      ctx.lineTo(0, -32);
      ctx.lineTo(5, -16);
      ctx.closePath();
      shape('#CBD5E1');
      ctx.restore();
      break;
    }
    case 'spinning_top': {
      // Handle, rim, body ending in a point, speed lines
      ctx.beginPath();
      roundedRect(ctx, 45, 18, 10, 16, 3);
      shape();
      ctx.beginPath();
      ctx.moveTo(22, 40);
      ctx.quadraticCurveTo(50, 30, 78, 40);
      ctx.lineTo(50, 82);
      ctx.closePath();
      shape();
      ctx.beginPath();
      roundedRect(ctx, 20, 36, 60, 9, 4);
      shape(def.accentHex);
      ctx.beginPath();
      ctx.moveTo(14, 58);
      ctx.lineTo(26, 58);
      ctx.moveTo(74, 58);
      ctx.lineTo(86, 58);
      ctx.strokeStyle = '#FFFFFF';
      ctx.stroke();
      break;
    }
    case 'glitter_decoy': {
      // A glitter tube pouring a cloud of little stars
      ctx.save();
      ctx.translate(36, 60);
      ctx.rotate(-Math.PI / 5);
      ctx.beginPath();
      roundedRect(ctx, -9, -22, 18, 40, 5);
      shape();
      ctx.beginPath();
      roundedRect(ctx, -11, -28, 22, 9, 3);
      shape(def.accentHex);
      ctx.restore();
      const star = (x: number, y: number, r: number, fill: string) => {
        ctx.beginPath();
        for (let k = 0; k < 8; k++) {
          const a = (k * Math.PI) / 4 - Math.PI / 2;
          const rr = k % 2 === 0 ? r : r * 0.42;
          ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
        }
        ctx.closePath();
        shape(fill);
      };
      star(64, 30, 10, SPARK);
      star(78, 50, 7, '#FFFFFF');
      star(60, 52, 6, '#A5F3FC');
      break;
    }
    case 'boomerang': {
      // A cardboard boomerang (a wide V) with a curved arrow coming back
      ctx.beginPath();
      ctx.moveTo(18, 60);
      ctx.quadraticCurveTo(50, 18, 82, 60);
      ctx.lineTo(70, 66);
      ctx.quadraticCurveTo(50, 38, 30, 66);
      ctx.closePath();
      shape(def.accentHex);
      ctx.beginPath();
      ctx.arc(50, 64, 18, Math.PI * 0.15, Math.PI * 0.85);
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(30, 74);
      ctx.lineTo(33, 84);
      ctx.lineTo(40, 77);
      ctx.closePath();
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      break;
    }
    default: {
      const never: never = id;
      return never;
    }
  }
  ctx.restore();
}

const dataUrls = new Map<PowerUpId, string>();

/** A canvas with the badge drawn on it. */
export function iconCanvas(id: PowerUpId, size: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) drawPowerUpIcon(ctx, id, size);
  return canvas;
}

/** The badge as an image URL, for the HUD. */
export function powerUpIconUrl(id: PowerUpId): string {
  let url = dataUrls.get(id);
  if (!url) {
    url = iconCanvas(id, 96).toDataURL('image/png');
    dataUrls.set(id, url);
  }
  return url;
}
