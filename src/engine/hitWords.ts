import * as THREE from 'three';

/**
 * Comic-book words popping out of impacts (« PAF ! », « BOUM ! », « PLOUF ! »…) and, as an option,
 * the damage numbers rising from the planes we hit. Sprites drawn on top of everything, from a
 * small pool; their textures are drawn once per word and colour.
 */

export interface WordStyle {
  /** Fill colour of the letters */
  fill: string;
  /** Height in world units */
  size: number;
  /** Seconds on screen */
  life?: number;
  /** Rise speed (units per second) */
  rise?: number;
  /** Pops in big then settles (comic words), or simply fades (numbers) */
  pop?: boolean;
  /** Tilt of the word (radians) */
  tilt?: number;
}

interface Word {
  sprite: THREE.Sprite;
  age: number;
  life: number;
  rise: number;
  size: number;
  pop: boolean;
}

const MAX_WORDS = 14;
const MAX_TEXTURES = 120;

export class HitWords {
  private readonly free: Word[] = [];
  private readonly active: Word[] = [];
  private readonly textures = new Map<string, THREE.CanvasTexture>();

  constructor(private readonly scene: THREE.Scene) {}

  private texture(text: string, fill: string): THREE.CanvasTexture {
    const key = `${text}|${fill}`;
    let tex = this.textures.get(key);
    if (tex) return tex;
    if (this.textures.size >= MAX_TEXTURES) {
      // Forget the oldest word not on screen
      const inUse = new Set(this.active.map((w) => w.sprite.material.map));
      for (const [k, t] of this.textures) {
        if (inUse.has(t)) continue;
        t.dispose();
        this.textures.delete(k);
        break;
      }
    }
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    ctx.font = '900 76px "Lilita One", "Arial Black", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const w = ctx.measureText(text).width;
    // Long words are squeezed to fit the canvas
    const squeeze = Math.min(1, 232 / Math.max(1, w));
    ctx.translate(128, 66);
    ctx.scale(squeeze, 1);
    ctx.lineJoin = 'round';
    ctx.lineWidth = 16;
    ctx.strokeStyle = '#18181B';
    ctx.strokeText(text, 0, 0);
    ctx.fillStyle = fill;
    ctx.fillText(text, 0, 0);
    // A light shine on the top half, comic style
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.fillRect(-140, -40, 280, 26);
    tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.textures.set(key, tex);
    return tex;
  }

  /** Shows `text` at (x, y, z). */
  public show(text: string, x: number, y: number, z: number, style: WordStyle): void {
    let word = this.free.pop();
    if (!word) {
      if (this.active.length >= MAX_WORDS) {
        word = this.active.shift()!;
      } else {
        const material = new THREE.SpriteMaterial({ transparent: true, depthTest: false, depthWrite: false });
        const sprite = new THREE.Sprite(material);
        sprite.renderOrder = 20;
        word = { sprite, age: 0, life: 0, rise: 0, size: 1, pop: true };
        this.scene.add(sprite);
      }
    }
    const m = word.sprite.material;
    m.map = this.texture(text, style.fill);
    m.rotation = style.tilt ?? 0;
    m.opacity = 1;
    m.needsUpdate = true;
    word.sprite.position.set(x, y, z);
    word.sprite.visible = true;
    word.age = 0;
    word.life = style.life ?? 0.7;
    word.rise = style.rise ?? 10;
    word.size = style.size;
    word.pop = style.pop ?? true;
    this.active.push(word);
    this.scaleWord(word);
  }

  private readonly camPos = new THREE.Vector3();
  private hasCam = false;

  private scaleWord(w: Word): void {
    const k = w.age / w.life;
    // Far away, the word keeps a readable size on screen
    const base = this.hasCam ? Math.max(w.size, (w.size / 3.2) * 0.045 * w.sprite.position.distanceTo(this.camPos)) : w.size;
    // Pops in at 1.6× and settles in a tenth of a second
    const s = w.pop ? base * (1 + 0.6 * Math.max(0, 1 - w.age / 0.1)) : base;
    w.sprite.scale.set(s * 2, s, 1);
    w.sprite.material.opacity = k < 0.6 ? 1 : Math.max(0, 1 - (k - 0.6) / 0.4);
  }

  public update(dt: number, camera?: THREE.Camera): void {
    if (camera) {
      camera.getWorldPosition(this.camPos);
      this.hasCam = true;
    }
    for (let i = this.active.length - 1; i >= 0; i--) {
      const w = this.active[i];
      w.age += dt;
      if (w.age >= w.life) {
        w.sprite.visible = false;
        this.active.splice(i, 1);
        this.free.push(w);
        continue;
      }
      w.sprite.position.y += w.rise * dt;
      this.scaleWord(w);
    }
  }

  public clear(): void {
    for (const w of this.active) {
      w.sprite.visible = false;
      this.free.push(w);
    }
    this.active.length = 0;
  }

  public dispose(): void {
    for (const w of [...this.active, ...this.free]) {
      this.scene.remove(w.sprite);
      w.sprite.material.dispose();
    }
    this.active.length = 0;
    this.free.length = 0;
    for (const t of this.textures.values()) t.dispose();
    this.textures.clear();
  }
}

/** The comic word of an impact. */
export function impactWord(damage: number, fatal: boolean, seed: number): { text: string; fill: string } {
  if (fatal) return seed % 2 ? { text: 'BOUM !', fill: '#F97316' } : { text: 'KABOUM !', fill: '#EF4444' };
  if (damage >= 18) return { text: 'BAM !', fill: '#FACC15' };
  const light = ['PAF !', 'TOC !', 'PIF !', 'POC !'];
  return { text: light[seed % light.length], fill: '#FDE047' };
}
