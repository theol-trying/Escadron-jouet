import type { MapDefinition } from '../../shared/maps/types';
import type { MapId } from '../../shared/types';
import { mobileChimeSpot, roomAmbience, roomEmitters, type AmbienceBed, type EmitterKind, type RoomEmitter } from './roomSounds';
import { EARSHOT } from './spatialMix';

/** What the soundscape needs from the sound engine (its context, buses and one-shot helpers). */
export interface SoundKit {
  ctx: AudioContext;
  ambience: GainNode;
  noise: AudioBuffer;
  /** One-shot pitched blip on the ambience bus, heard from `pos` */
  blip: (type: OscillatorType, f0: number, f1: number, gain: number, dur: number, pos?: Pos, delay?: number) => void;
  /** One-shot filtered noise burst on the ambience bus, heard from `pos` */
  noiseBurst: (type: BiquadFilterType, f0: number, f1: number, gain: number, dur: number, pos?: Pos, q?: number) => void;
  /** The cat's meow and swipe (effects bus) */
  catSwipe: (pos: Pos) => void;
}

interface Pos {
  x: number;
  y: number;
  z: number;
}

interface LiveEmitter {
  kind: EmitterKind;
  out: GainNode;
  panner: PannerNode;
  sources: AudioScheduledSourceNode[];
  /** Base loudness of this kind of source */
  base: number;
  /** Extra live parameters (train chug LFO, sprinkler swish…) */
  update?: (e: RoomEmitter, t: number) => void;
  lastRate: number;
}

const BASE_LEVEL: Record<EmitterKind, number> = {
  fridge: 0.05,
  fan: 0.05,
  stove: 0.035,
  blender: 0.045,
  radiator: 0.03,
  steam: 0.06,
  toilet: 0.06,
  washer: 0.06,
  sprinkler: 0.07,
  neon: 0.025,
  gust: 0.09,
  train: 0.09,
  purr: 0.12,
  flush: 0.16,
  rain: 0.11,
  bats: 0.09,
  car: 0.13,
  swing: 0.05,
  toaster: 0.03,
  hearth: 0.07,
  tv: 0.035,
};

/**
 * Plays a room's sounds (roomSounds.ts): a background bed and random details on the « ambience »
 * bus, and every noisy thing of the room placed in 3D (cheap equal-power panning), following what
 * moves (the train, the cat). Rebuilt when the room changes; faded out when the flight stops.
 */
export class RoomSoundscape {
  private mapId: MapId | null = null;
  private bed: GainNode | null = null;
  private bedSources: AudioScheduledSourceNode[] = [];
  private emitters = new Map<string, LiveEmitter>();
  private tickClock = 0;
  private whistleClock = 4;
  private chimeClock = 1.5;

  constructor(private kit: SoundKit) {}

  public update(map: MapDefinition, time: number, dt: number): void {
    if (this.mapId !== map.id) {
      this.clear(0.4);
      this.mapId = map.id;
      this.buildBed(roomAmbience(map.id).bed);
    }
    const t = this.kit.ctx.currentTime;
    // Sources of the room at this moment
    const seen = new Set<string>();
    for (const e of roomEmitters(map, time)) {
      seen.add(e.id);
      let live = this.emitters.get(e.id);
      if (!live) {
        live = this.buildEmitter(e);
        this.emitters.set(e.id, live);
        // One-shots when an event starts: the flush lever, the car horn
        if (e.kind === 'flush') this.kit.noiseBurst('bandpass', 1800, 900, 0.12, 0.25, e, 2);
        if (e.kind === 'car') this.honk(e);
      }
      this.place(live.panner, e, t);
      live.out.gain.setTargetAtTime(live.base * e.level * 2, t, 0.15);
      live.update?.(e, t);
      // The cat starts a swipe: meow and whoosh
      if (e.kind === 'purr' && e.rate > 0 && live.lastRate === 0) this.kit.catSwipe(e);
      // The swing creaks at each end, the toaster pops its toasts
      if (e.kind === 'swing' && e.rate !== live.lastRate) this.kit.blip('sawtooth', 620, 470, 0.018, 0.22, e);
      if (e.kind === 'toaster' && e.rate !== live.lastRate) {
        this.kit.blip('triangle', 220, 900, 0.05, 0.25, e);
        this.kit.blip('sine', 1568, 1568, 0.04, 0.5, e, 0.05);
      }
      live.lastRate = e.rate;
      // The toy train whistles now and then
      if (e.kind === 'train') {
        this.whistleClock -= dt;
        if (this.whistleClock <= 0) {
          this.whistleClock = 8 + Math.random() * 6;
          this.whistle(e);
        }
      }
    }
    for (const [id, live] of this.emitters) {
      if (!seen.has(id)) {
        this.release(live, 0.3);
        this.emitters.delete(id);
      }
    }
    this.details(map, dt);
  }

  // ── Background bed ─────────────────────────────────────────────────────────────────────────────

  private buildBed(kind: AmbienceBed): void {
    const { ctx } = this.kit;
    const bed = ctx.createGain();
    bed.gain.value = 0;
    bed.gain.setTargetAtTime(1.6, ctx.currentTime, 0.8);
    bed.connect(this.kit.ambience);
    this.bed = bed;
    const layer = (type: BiquadFilterType, freq: number, q: number, gain: number, wobble = 0, wobbleRate = 0.1) => {
      const src = this.loopNoise();
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      f.Q.value = q;
      const g = ctx.createGain();
      g.gain.value = gain;
      src.connect(f);
      f.connect(g);
      g.connect(bed);
      if (wobble > 0) {
        // Slow swells (breeze, wind)
        const lfo = ctx.createOscillator();
        lfo.frequency.value = wobbleRate;
        const depth = ctx.createGain();
        depth.gain.value = gain * wobble;
        lfo.connect(depth);
        depth.connect(g.gain);
        lfo.start();
        this.bedSources.push(lfo);
        const flfo = ctx.createOscillator();
        flfo.frequency.value = wobbleRate * 0.7;
        const fdepth = ctx.createGain();
        fdepth.gain.value = freq * 0.35;
        flfo.connect(fdepth);
        fdepth.connect(f.frequency);
        flfo.start();
        this.bedSources.push(flfo);
      }
    };
    if (kind === 'indoor') {
      layer('lowpass', 260, 0.7, 0.03);
    } else if (kind === 'garden') {
      layer('bandpass', 520, 0.6, 0.05, 0.8, 0.09); // breeze
      layer('highpass', 4200, 0.5, 0.008, 0.9, 0.13); // leaves
    } else if (kind === 'attic') {
      layer('bandpass', 720, 7, 0.035, 0.9, 0.07); // wind whistling through the roof
      layer('lowpass', 180, 0.7, 0.03, 0.5, 0.05); // low rumble
    } else if (kind === 'bathroom') {
      layer('lowpass', 300, 0.7, 0.025);
      layer('bandpass', 5200, 0.8, 0.004, 0.6, 0.2); // faint tiled-room air
    } else {
      layer('lowpass', 380, 0.7, 0.045, 0.4, 0.06); // street far away
      layer('bandpass', 900, 0.6, 0.012, 0.8, 0.11); // air through the door
    }
  }

  private loopNoise(): AudioBufferSourceNode {
    const src = this.kit.ctx.createBufferSource();
    src.buffer = this.kit.noise;
    src.loop = true;
    src.start(0, Math.random() * 1.5);
    this.bedSources.push(src);
    return src;
  }

  // ── Random details ─────────────────────────────────────────────────────────────────────────────

  private details(map: MapDefinition, dt: number): void {
    const amb = roomAmbience(map.id);
    const s = map.arenaScale ?? 1;
    const chance = (perMinute: number) => Math.random() < (perMinute / 60) * dt;
    if (amb.tick) {
      this.tickClock -= dt;
      if (this.tickClock <= 0) {
        this.tickClock += 1;
        this.kit.blip('triangle', 1100, 420, 0.04, 0.03);
      }
    }
    if (amb.birds > 0 && chance(amb.birds)) this.birdSong(this.outsideSpot(map), s);
    if (amb.drips > 0 && chance(amb.drips)) {
      const spot = this.dripSpot(map);
      const f = 1300 + Math.random() * 900;
      this.kit.blip('sine', f, f * 0.45, 0.07, 0.09, spot);
    }
    if (amb.creaks > 0 && chance(amb.creaks)) {
      const spot = { x: (Math.random() - 0.5) * 420 * s, y: 180 * s, z: (Math.random() - 0.5) * 120 * s };
      this.kit.noiseBurst('bandpass', 220 + Math.random() * 160, 120, 0.06, 0.45 + Math.random() * 0.3, spot, 9);
      this.kit.blip('sawtooth', 90 + Math.random() * 40, 70, 0.025, 0.4, spot);
    }
    if (amb.cars > 0 && chance(amb.cars)) {
      const side = Math.random() < 0.5 ? -1 : 1;
      const spot = map.id === 'garage' ? { x: side * 260 * s, y: 30 * s, z: 300 * s } : { x: side * 320 * s, y: 30 * s, z: 340 * s };
      this.kit.noiseBurst('lowpass', 300, 900, 0.05, 2.6, spot, 0.7);
    }
    // The bedroom mobile tinkles softly as it turns
    const chimes = mobileChimeSpot(map);
    if (chimes) {
      this.chimeClock -= dt;
      if (this.chimeClock <= 0) {
        this.chimeClock = 1.8 + Math.random() * 2.2;
        const notes = [1318.5, 1568, 1760, 2093, 2349.3];
        const n = notes[Math.floor(Math.random() * notes.length)];
        this.kit.blip('sine', n, n, 0.035, 0.9, chimes);
        this.kit.blip('triangle', n * 2, n * 2, 0.01, 0.5, chimes, 0.01);
      }
    }
  }

  /** Where birds sing from: the window, the garden sky or the street. */
  private outsideSpot(map: MapDefinition): Pos {
    const s = map.arenaScale ?? 1;
    const r = (k: number) => (Math.random() - 0.5) * k;
    if (map.id === 'garden') return { x: r(600) * s, y: (160 + Math.random() * 120) * s, z: r(500) * s };
    if (map.id === 'garage') return { x: r(300) * s, y: 120 * s, z: 260 * s };
    if (map.id === 'bedroom') return { x: r(110) * s, y: 140 * s, z: 230 * s };
    if (map.id === 'attic') return { x: 290 * s, y: 120 * s, z: 60 * s };
    return { x: -300 * s, y: 130 * s, z: r(200) * s }; // window in the left wall
  }

  private dripSpot(map: MapDefinition): Pos | undefined {
    const s = map.arenaScale ?? 1;
    if (map.id === 'bathroom') {
      return Math.random() < 0.5 ? { x: 65 * s, y: 92 * s, z: -170 * s } : { x: -236 * s, y: 42 * s, z: -146 * s };
    }
    const tap = map.colliders.find((c) => c.id === 'faucet_nozzle');
    if (tap && tap.kind === 'capsule') return { x: tap.bx, y: tap.by - 8 * s, z: tap.bz };
    return { x: (Math.random() - 0.5) * 400 * s, y: 4 * s, z: (Math.random() - 0.5) * 300 * s };
  }

  private birdSong(spot: Pos, s: number): void {
    void s;
    const notes = 2 + Math.floor(Math.random() * 4);
    const base = 2400 + Math.random() * 1600;
    for (let i = 0; i < notes; i++) {
      const f = base * (0.85 + Math.random() * 0.35);
      this.kit.blip('sine', f, f * (Math.random() < 0.5 ? 1.35 : 0.7), 0.03, 0.08, spot, i * (0.09 + Math.random() * 0.05));
    }
  }

  private whistle(e: Pos): void {
    // Toy steam whistle: two notes, a little out of tune
    for (const [f, d] of [
      [880, 0],
      [1046, 0.32],
    ] as const) {
      this.kit.blip('triangle', f, f * 1.02, 0.05, 0.28, e, d);
      this.kit.blip('sine', f * 1.5, f * 1.52, 0.02, 0.26, e, d);
    }
    this.kit.noiseBurst('highpass', 3500, 2500, 0.025, 0.6, e, 0.8);
  }

  private honk(e: Pos): void {
    // Two-tone car horn, twice: « tût tût ! »
    for (const d of [0, 0.32]) {
      this.kit.blip('square', 392, 392, 0.035, 0.22, e, d);
      this.kit.blip('square', 494, 494, 0.03, 0.22, e, d);
    }
  }

  // ── Sources placed in the room ─────────────────────────────────────────────────────────────────

  private place(p: PannerNode, e: Pos, t: number): void {
    if (p.positionX) {
      p.positionX.setTargetAtTime(e.x, t, 0.05);
      p.positionY.setTargetAtTime(e.y, t, 0.05);
      p.positionZ.setTargetAtTime(e.z, t, 0.05);
    } else {
      (p as unknown as { setPosition: (x: number, y: number, z: number) => void }).setPosition(e.x, e.y, e.z);
    }
  }

  private buildEmitter(e: RoomEmitter): LiveEmitter {
    const { ctx } = this.kit;
    const panner = ctx.createPanner();
    panner.panningModel = 'equalpower';
    panner.distanceModel = 'inverse';
    panner.refDistance = 60;
    panner.maxDistance = EARSHOT;
    panner.rolloffFactor = 1.2;
    if (panner.positionX) {
      panner.positionX.value = e.x;
      panner.positionY.value = e.y;
      panner.positionZ.value = e.z;
    }
    const out = ctx.createGain();
    out.gain.value = 0;
    out.connect(panner);
    panner.connect(this.kit.ambience);
    const sources: AudioScheduledSourceNode[] = [];
    const osc = (type: OscillatorType, freq: number) => {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = freq;
      o.start();
      sources.push(o);
      return o;
    };
    const noise = () => {
      const n = ctx.createBufferSource();
      n.buffer = this.kit.noise;
      n.loop = true;
      n.start(0, Math.random() * 1.5);
      sources.push(n);
      return n;
    };
    const chain = (src: AudioNode, type: BiquadFilterType, freq: number, q: number, gain: number): BiquadFilterNode => {
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      f.Q.value = q;
      const g = ctx.createGain();
      g.gain.value = gain;
      src.connect(f);
      f.connect(g);
      g.connect(out);
      return f;
    };
    /** Amplitude pulsing (chugs, gurgles, rotations): a gain driven by an LFO */
    const pulse = (src: AudioNode, rate: number, depth: number, shape: OscillatorType = 'sine') => {
      const g = ctx.createGain();
      g.gain.value = 1 - depth;
      const lfo = osc(shape, rate);
      const d = ctx.createGain();
      d.gain.value = depth;
      lfo.connect(d);
      d.connect(g.gain);
      src.connect(g);
      return { node: g, lfo };
    };
    const live: LiveEmitter = { kind: e.kind, out, panner, sources, base: BASE_LEVEL[e.kind], lastRate: e.rate };

    switch (e.kind) {
      case 'fridge': {
        chain(osc('sine', 55), 'lowpass', 300, 0.7, 0.8);
        chain(osc('sawtooth', 110), 'lowpass', 220, 0.7, 0.25);
        break;
      }
      case 'fan': {
        chain(noise(), 'bandpass', 900, 0.8, 0.9);
        chain(osc('sine', 92), 'lowpass', 300, 0.7, 0.35);
        break;
      }
      case 'stove': {
        chain(noise(), 'highpass', 2600, 0.6, 0.7);
        chain(noise(), 'lowpass', 220, 0.7, 0.5);
        break;
      }
      case 'blender': {
        chain(osc('sawtooth', 160), 'bandpass', 900, 2, 0.6);
        chain(noise(), 'bandpass', 2400, 1.2, 0.5);
        break;
      }
      case 'radiator': {
        chain(osc('sine', 70), 'lowpass', 200, 0.7, 0.8);
        break;
      }
      case 'steam': {
        const p = pulse(noise(), 0.35, 0.4);
        chain(p.node, 'bandpass', 4200, 0.7, 1);
        break;
      }
      case 'toilet': {
        const p = pulse(noise(), 7, 0.6, 'square');
        chain(p.node, 'lowpass', 520, 1.4, 1);
        chain(osc('sine', 88), 'lowpass', 200, 0.7, 0.3);
        break;
      }
      case 'washer': {
        const p = pulse(noise(), 1.7, 0.5);
        chain(p.node, 'lowpass', 260, 0.7, 1);
        chain(osc('sine', 46), 'lowpass', 150, 0.7, 0.5);
        break;
      }
      case 'sprinkler': {
        const src = noise();
        const swish = ctx.createGain();
        src.connect(swish);
        chain(swish, 'bandpass', 2600, 0.8, 1);
        // The jets swish past: louder when one points at the listener's side… approximated by the
        // rotation phase (two arms: twice per turn)
        live.update = (em, t) => swish.gain.setTargetAtTime(0.45 + 0.55 * Math.abs(Math.cos(em.rate * Math.PI * 2)), t, 0.05);
        break;
      }
      case 'neon': {
        chain(osc('sawtooth', 100), 'bandpass', 1600, 3, 0.6);
        chain(osc('sine', 50), 'lowpass', 120, 0.7, 0.5);
        break;
      }
      case 'gust': {
        const f = chain(noise(), 'bandpass', 600, 0.9, 1);
        live.update = (em, t) => f.frequency.setTargetAtTime(450 + em.level * 500, t, 0.2);
        break;
      }
      case 'train': {
        const chug = pulse(noise(), e.rate, 0.85, 'square');
        chain(chug.node, 'lowpass', 700, 0.9, 1);
        const clack = pulse(noise(), e.rate * 0.5, 0.95, 'square');
        chain(clack.node, 'bandpass', 2600, 4, 0.35);
        live.update = (em, t) => {
          chug.lfo.frequency.setTargetAtTime(em.rate, t, 0.2);
          clack.lfo.frequency.setTargetAtTime(em.rate * 0.5, t, 0.2);
        };
        break;
      }
      case 'purr': {
        const p = pulse(noise(), 24, 0.85);
        chain(p.node, 'lowpass', 160, 0.8, 1);
        break;
      }
      case 'flush': {
        // Rushing water and a big gurgle
        chain(noise(), 'bandpass', 750, 0.7, 1);
        const g = pulse(noise(), 5.5, 0.6);
        chain(g.node, 'lowpass', 380, 1.6, 0.9);
        chain(osc('sine', 58), 'lowpass', 160, 0.7, 0.4);
        break;
      }
      case 'rain': {
        // Heard everywhere in the garden (not placed): patter on the leaves and the lawn
        panner.refDistance = 5000;
        chain(noise(), 'highpass', 2600, 0.6, 0.8);
        const p = pulse(noise(), 11, 0.5, 'square');
        chain(p.node, 'bandpass', 1300, 0.9, 0.55);
        break;
      }
      case 'bats': {
        // Wing flutter, and squeaks now and then (below)
        const p = pulse(noise(), 15, 0.8, 'square');
        chain(p.node, 'bandpass', 1500, 1.2, 1);
        let next = 0;
        live.update = (em, t) => {
          if (t < next) return;
          next = t + 0.12 + Math.random() * 0.35;
          const f = 6200 + Math.random() * 2600;
          this.kit.blip('sine', f, f * 1.25, 0.018 * em.level, 0.05, em);
        };
        break;
      }
      case 'swing':
        break;
      case 'toaster': {
        // Faint hum of the heating elements
        chain(osc('sine', 100), 'lowpass', 300, 0.7, 0.6);
        break;
      }
      case 'hearth': {
        // Soft roar of the flames, and crackles now and then (below)
        const p = pulse(noise(), 0.6, 0.35);
        chain(p.node, 'lowpass', 420, 0.7, 0.8);
        let next = 0;
        live.update = (em, t) => {
          if (t < next) return;
          next = t + 0.08 + Math.random() * 0.45;
          this.kit.noiseBurst('highpass', 2600 + Math.random() * 2400, 400, 0.05 * em.level, 0.03 + Math.random() * 0.04, em);
        };
        break;
      }
      case 'tv': {
        // A cartoon on the television: muffled chatter and a little tune
        const p = pulse(noise(), 4.3, 0.7, 'square');
        chain(p.node, 'bandpass', 1100, 1.4, 0.5);
        const tune = [72, 76, 79, 76, 77, 74, 71, 74];
        let next = 0;
        let step = 0;
        live.update = (em, t) => {
          if (t < next) return;
          next = t + 0.32;
          const f = 440 * Math.pow(2, (tune[step++ % tune.length] - 69) / 12);
          this.kit.blip('square', f, f, 0.012 * em.level, 0.18, em);
        };
        break;
      }
      case 'car': {
        // Engine: low rumble, revving while it moves
        const a = osc('sawtooth', 38);
        chain(a, 'lowpass', 240, 0.8, 1);
        const b = osc('square', 76);
        chain(b, 'lowpass', 300, 0.7, 0.25);
        const p = pulse(noise(), 19, 0.7);
        chain(p.node, 'lowpass', 220, 0.8, 0.5);
        live.update = (em, t) => {
          a.frequency.setTargetAtTime(38 + 16 * em.rate, t, 0.3);
          b.frequency.setTargetAtTime(76 + 32 * em.rate, t, 0.3);
        };
        break;
      }
    }
    return live;
  }

  private release(live: LiveEmitter, fade: number): void {
    const t = this.kit.ctx.currentTime;
    live.out.gain.cancelScheduledValues(t);
    live.out.gain.setTargetAtTime(0, t, fade / 3);
    globalThis.setTimeout(() => {
      for (const s of live.sources) {
        try {
          s.stop();
        } catch {
          // already stopped
        }
      }
      live.out.disconnect();
      live.panner.disconnect();
    }, fade * 1000 + 200);
  }

  private clear(fade: number): void {
    for (const live of this.emitters.values()) this.release(live, fade);
    this.emitters.clear();
    const bed = this.bed;
    const bedSources = this.bedSources;
    this.bed = null;
    this.bedSources = [];
    if (bed) {
      const t = this.kit.ctx.currentTime;
      bed.gain.cancelScheduledValues(t);
      bed.gain.setTargetAtTime(0, t, fade / 3);
      globalThis.setTimeout(() => {
        for (const s of bedSources) {
          try {
            s.stop();
          } catch {
            // already stopped
          }
        }
        bed.disconnect();
      }, fade * 1000 + 200);
    }
    this.mapId = null;
  }

  /** Fades everything out (end of the flight). */
  public stop(): void {
    this.clear(0.6);
  }
}
