import { detectGpu, detectGraphicsQuality, type GraphicsQuality, type GraphicsQualitySetting } from './graphicsQuality';

/**
 * « Qualité graphique : Auto » that adapts while playing. It starts from the level the graphics card
 * suggests (or the one it settled on last time with this card) and every 3 seconds of play looks at:
 *  - the graphics card's own time per image, when the browser can measure it (Chrome, Edge): the
 *    real cost, whatever the screen's refresh rate;
 *  - otherwise the frame rate (images per second), which the screen caps at its refresh rate.
 * Then it:
 *  - drops one level when the game is too heavy for a few seconds (two bad windows in a row);
 *  - tries the level above « on probation » when there is clear room to spare: kept if it holds,
 *    otherwise back down, and that level is not tried again with this graphics card.
 */
export const LEVELS: GraphicsQuality[] = ['low', 'medium', 'high'];

export const WINDOW_SECONDS = 3;
/** Frame-rate mode: smooth from this many frames per second, stuttering below BAD_FPS */
export const TARGET_FPS = 58;
export const BAD_FPS = 46;
/** GPU-time mode: too heavy above this (ms per image, 60 fps leaves 16.7 ms for everything) */
export const GPU_HEAVY_MS = 13;
/** GPU-time mode: clear room to spare below this (the level above costs about 1.5× more) */
export const GPU_ROOM_MS = 6.5;
/** Bad windows in a row before dropping a level */
export const BAD_WINDOWS_TO_DROP = 2;
/** Windows in a row with room to spare before trying the level above */
export const ROOM_WINDOWS_TO_RAISE = 6;
/** Frame-rate mode can't see room to spare (frames are capped): it tries after longer */
export const SMOOTH_WINDOWS_TO_RAISE = 12;
/** Windows a tried level must hold (no two bad ones) to be kept */
export const PROBATION_WINDOWS = 4;
/** After a change, frames are ignored for a moment (shaders and textures are being prepared) */
export const SETTLE_SECONDS = 4;
/** A frame longer than this is a hitch (loading), not a sign of a slow computer */
const HITCH_MS = 250;

/** What Auto remembers between visits (per graphics card). */
export interface AutoMemory {
  gpu: string;
  level: GraphicsQuality;
  /** Levels that were tried and could not keep up on this card */
  failed: GraphicsQuality[];
}

export function parseAutoMemory(value: unknown): AutoMemory | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Partial<Record<keyof AutoMemory, unknown>>;
  const isLevel = (v: unknown): v is GraphicsQuality => v === 'low' || v === 'medium' || v === 'high';
  if (typeof raw.gpu !== 'string' || !isLevel(raw.level)) return null;
  const failed = Array.isArray(raw.failed) ? raw.failed.filter(isLevel) : [];
  return { gpu: raw.gpu, level: raw.level, failed };
}

/** Level Auto starts with: the one it settled on last time with this card, else the card's guess. */
export function autoStartLevel(detected: GraphicsQuality, gpu: string, memory: AutoMemory | null): GraphicsQuality {
  return memory && memory.gpu === gpu ? memory.level : detected;
}

type Verdict = 'bad' | 'room' | 'ok' | 'mid';

export interface AutoDecision {
  level: GraphicsQuality;
  reason: 'too-heavy' | 'room-to-spare' | 'probation-failed' | 'probation-passed';
}

export class AutoQualityController {
  private level: GraphicsQuality;
  private failed: Set<GraphicsQuality>;
  private windowTime = 0;
  private frames: number[] = [];
  private gpuTimes: number[] = [];
  private hitch = false;
  private settle = SETTLE_SECONDS;
  private badStreak = 0;
  private roomStreak = 0;
  /** Trying a higher level: windows left to hold, bad ones so far, and the level to fall back to */
  private probation: { left: number; bad: number; previous: GraphicsQuality } | null = null;

  constructor(start: GraphicsQuality, private gpu: string, failed: GraphicsQuality[] = []) {
    this.level = start;
    this.failed = new Set(failed);
  }

  public get current(): GraphicsQuality {
    return this.level;
  }

  public memory(): AutoMemory {
    return { gpu: this.gpu, level: this.level, failed: [...this.failed] };
  }

  /** Forget the current measurement (menus, hidden tab, room loading…). */
  public pause(): void {
    this.windowTime = 0;
    this.frames.length = 0;
    this.gpuTimes.length = 0;
    this.hitch = false;
  }

  /** Time the graphics card spent on one image (ms), when the browser can measure it. */
  public gpuSample(ms: number): void {
    if (this.settle <= 0 && ms > 0 && ms < 1000) this.gpuTimes.push(ms);
  }

  /**
   * One frame of play, `frameMs` after the previous one. Returns a decision when Auto changes level
   * (or confirms a tried one: remember it), else null.
   */
  public frameSample(frameMs: number): AutoDecision | null {
    if (!(frameMs > 0)) return null;
    if (this.settle > 0) {
      this.settle -= frameMs / 1000;
      if (this.settle <= 0) this.pause();
      return null;
    }
    if (frameMs > HITCH_MS) this.hitch = true;
    this.windowTime += frameMs / 1000;
    this.frames.push(frameMs);
    if (this.windowTime < WINDOW_SECONDS) return null;
    const measured = this.gpuTimes.length >= this.frames.length * 0.3;
    const verdict = this.judgeWindow(measured);
    this.pause();
    return verdict ? this.decide(verdict, measured) : null;
  }

  /**
   * 'bad' (too heavy), 'room' (clearly light), 'ok' (fine, no room measured), 'mid' (a little slow),
   * or null (can't tell: loading hitch, frame-rate cap).
   */
  private judgeWindow(measured: boolean): Verdict | null {
    if (this.hitch) return null;
    const fps = this.frames.length / this.windowTime;
    if (measured) {
      const sorted = [...this.gpuTimes].sort((a, b) => a - b);
      const typical = sorted[Math.floor(sorted.length * 0.75)]; // a busy moment, not the average
      if (typical > GPU_HEAVY_MS) return 'bad';
      // Few images but an idle graphics card: the browser or the processor holds the game back
      // (throttled tab, busy computer), lowering the graphics would not help
      if (fps < BAD_FPS * 0.8) return typical > GPU_ROOM_MS ? 'bad' : null;
      return typical < GPU_ROOM_MS ? 'room' : 'ok';
    }
    // No GPU timing: frame rate only. A rock-steady 30 fps is a cap (power saving, 30 Hz screen),
    // not a slow computer: no decision.
    const mean = (this.windowTime * 1000) / this.frames.length;
    const spread = Math.sqrt(this.frames.reduce((s, f) => s + (f - mean) ** 2, 0) / this.frames.length);
    if (Math.abs(mean - 1000 / 30) < 1.5 && spread < 2) return null;
    if (fps < BAD_FPS) return 'bad';
    return fps >= TARGET_FPS ? 'ok' : 'mid';
  }

  private decide(verdict: Verdict, measured: boolean): AutoDecision | null {
    if (this.probation) {
      if (verdict === 'bad') this.probation.bad++;
      this.probation.left--;
      if (this.probation.bad >= 2) {
        // The level above can't keep up here: back down, and don't try it again with this card
        this.failed.add(this.level);
        const back = this.probation.previous;
        this.probation = null;
        return this.change(back, 'probation-failed');
      }
      if (this.probation.left <= 0) {
        this.probation = null;
        this.badStreak = 0;
        this.roomStreak = 0;
        return { level: this.level, reason: 'probation-passed' };
      }
      return null;
    }
    if (verdict === 'bad') {
      this.roomStreak = 0;
      this.badStreak++;
      if (this.badStreak >= BAD_WINDOWS_TO_DROP) {
        const i = LEVELS.indexOf(this.level);
        if (i > 0) return this.change(LEVELS[i - 1], 'too-heavy');
        this.badStreak = 0;
      }
      return null;
    }
    this.badStreak = 0;
    // Room to spare: measured on the card (light enough), or long smooth play without measurement
    const counts = verdict === 'room' || (verdict === 'ok' && !measured);
    this.roomStreak = counts ? this.roomStreak + 1 : 0;
    const needed = verdict === 'room' ? ROOM_WINDOWS_TO_RAISE : SMOOTH_WINDOWS_TO_RAISE;
    if (this.roomStreak >= needed) {
      this.roomStreak = 0;
      const up = LEVELS[LEVELS.indexOf(this.level) + 1];
      if (up && !this.failed.has(up)) {
        const previous = this.level;
        const decision = this.change(up, 'room-to-spare');
        this.probation = { left: PROBATION_WINDOWS, bad: 0, previous };
        return decision;
      }
    }
    return null;
  }

  private change(level: GraphicsQuality, reason: AutoDecision['reason']): AutoDecision {
    this.level = level;
    this.badStreak = 0;
    this.roomStreak = 0;
    this.settle = SETTLE_SECONDS;
    this.pause();
    return { level, reason };
  }
}

// ── Browser side: memory and starting level ────────────────────────────────────────────────────

const MEMORY_KEY = 'ej_auto_quality';

export function loadAutoMemory(): AutoMemory | null {
  try {
    return parseAutoMemory(JSON.parse(localStorage.getItem(MEMORY_KEY) || 'null'));
  } catch {
    return null;
  }
}

export function saveAutoMemory(memory: AutoMemory): void {
  try {
    localStorage.setItem(MEMORY_KEY, JSON.stringify(memory));
  } catch {
    // storage unavailable: Auto simply starts from the card's guess next time
  }
}

/** Level « Auto » uses on this computer right now (what it settled on, else the card's guess). */
export function currentAutoLevel(): GraphicsQuality {
  const gpu = detectGpu();
  return autoStartLevel(detectGraphicsQuality(gpu.name, gpu.software), gpu.name, loadAutoMemory());
}

/** Level to start the 3D view with, for a « Qualité graphique » setting. */
export function startingQuality(setting: GraphicsQualitySetting): GraphicsQuality {
  return setting === 'auto' ? currentAutoLevel() : setting;
}
