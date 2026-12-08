import type { MapId } from '../../shared/types';
import { JINGLES, type JingleId, type JingleTone } from './jingleScores';
import { PIECES, harmonyBelow, type ProceduralId } from './musicPieces';
import { pickMusic, type MusicMoment, type MusicTrack } from './musicTracks';
import { soundEngine } from './soundEngine';

/** A playing track: can fade out and stop. */
interface PlayingTrack {
  stop(fadeSeconds: number): void;
}

const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

/** One synthesised note: oscillator(s) → optional filter → envelope → destination. */
function voice(
  ctx: AudioContext,
  dest: AudioNode,
  o: {
    freq: number;
    t: number;
    dur: number;
    vol: number;
    type: OscillatorType;
    attack?: number;
    /** Pitch starts this many times lower and slides up (bubbles) */
    glideFrom?: number;
    /** Vibrato depth in Hz (flute, trombone) */
    vibrato?: number;
    /** Low-pass filter: start frequency (and end frequency for a « wah ») */
    lowpass?: number;
    lowpassEnd?: number;
    /** A second oscillator slightly detuned (fatter sound) */
    detune?: number;
  }
): void {
  const { t, dur } = o;
  const g = ctx.createGain();
  const attack = o.attack ?? 0.006;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(o.vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(attack + 0.01, dur));
  let input: AudioNode = g;
  if (o.lowpass) {
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.Q.value = 2;
    f.frequency.setValueAtTime(o.lowpass, t);
    if (o.lowpassEnd) f.frequency.exponentialRampToValueAtTime(o.lowpassEnd, t + dur);
    f.connect(g);
    input = f;
  }
  g.connect(dest);
  const oscs: OscillatorNode[] = [];
  for (const cents of o.detune ? [-o.detune, o.detune] : [0]) {
    const osc = ctx.createOscillator();
    osc.type = o.type;
    osc.detune.value = cents;
    if (o.glideFrom) {
      osc.frequency.setValueAtTime(o.freq * o.glideFrom, t);
      osc.frequency.exponentialRampToValueAtTime(o.freq, t + 0.06);
    } else {
      osc.frequency.setValueAtTime(o.freq, t);
    }
    osc.connect(input);
    oscs.push(osc);
  }
  let lfo: OscillatorNode | null = null;
  if (o.vibrato) {
    lfo = ctx.createOscillator();
    const depth = ctx.createGain();
    lfo.frequency.value = 5.5;
    depth.gain.setValueAtTime(0, t);
    depth.gain.linearRampToValueAtTime(o.vibrato, t + Math.min(0.25, dur * 0.5));
    lfo.connect(depth);
    for (const osc of oscs) depth.connect(osc.frequency);
    lfo.start(t);
    lfo.stop(t + dur + 0.05);
  }
  for (const osc of oscs) {
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }
}

/** Percussion: noise bursts and a sine kick. */
function makeDrums(ctx: AudioContext, dest: AudioNode) {
  const noiseBuf = soundEngine.getNoiseBuffer();
  const noise = (t: number, freq: number, type: BiquadFilterType, dur: number, vol: number) => {
    if (!noiseBuf) return;
    const s = ctx.createBufferSource();
    s.buffer = noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f);
    f.connect(g);
    g.connect(dest);
    s.start(t, Math.random() * 1.5);
    s.stop(t + dur + 0.02);
  };
  const kick = (t: number, vol = 0.25) => {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.setValueAtTime(130, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
    o.connect(g);
    g.connect(dest);
    o.start(t);
    o.stop(t + 0.15);
  };
  return {
    kick,
    snare: (t: number, vol = 0.12) => noise(t, 1800, 'bandpass', 0.13, vol),
    hat: (t: number, vol = 0.04) => noise(t, 7000, 'highpass', 0.03, vol),
    shaker: (t: number, vol = 0.035) => noise(t, 6000, 'highpass', 0.06, vol),
    brush: (t: number, vol = 0.05) => noise(t, 2600, 'bandpass', 0.2, vol),
    chuff: (t: number, vol = 0.06) => noise(t, 1300, 'bandpass', 0.09, vol),
    crash: (t: number, vol = 0.09) => noise(t, 5200, 'highpass', 0.7, vol),
    bubble: (t: number) =>
      voice(ctx, dest, { freq: 500 + Math.random() * 500, t, dur: 0.08, vol: 0.05, type: 'sine', glideFrom: 0.5 }),
    whistle: (t: number, dur: number) => {
      // « Tchou-tchou »: two short then one long two-tone toot
      for (const [start, len] of [
        [0, 0.16],
        [0.2, 0.16],
        [0.42, dur],
      ] as const) {
        voice(ctx, dest, { freq: midi(81), t: t + start, dur: len, vol: 0.035, type: 'sine', attack: 0.03, vibrato: 3 });
        voice(ctx, dest, { freq: midi(85), t: t + start, dur: len, vol: 0.03, type: 'sine', attack: 0.03, vibrato: 3 });
      }
    },
  };
}

/** Live sequencer for a built-in piece (Web Audio scheduling with a short look-ahead). */
function startProcedural(kind: ProceduralId, dest: AudioNode, getTempoScale: () => number): PlayingTrack | null {
  const ctx = soundEngine.getContext();
  if (!ctx) return null;
  const piece = PIECES[kind];

  const out = ctx.createGain();
  out.gain.setValueAtTime(0.0001, ctx.currentTime);
  out.gain.exponentialRampToValueAtTime(0.5, ctx.currentTime + 1.2);
  out.connect(dest);
  const drums = makeDrums(ctx, out);
  const len = Math.max(piece.melody.length, piece.bass.length);

  const lead = (m: number, t: number, eighth: number, vol: number) => {
    const f = midi(m);
    switch (piece.lead) {
      case 'bell':
        // Music-box tine: pure tone + faint octave, long ring
        voice(ctx, out, { freq: f, t, dur: 1.4, vol: 0.12 * vol, type: 'sine' });
        voice(ctx, out, { freq: f * 2.01, t, dur: 0.6, vol: 0.03 * vol, type: 'sine' });
        break;
      case 'flute':
        voice(ctx, out, { freq: f, t, dur: eighth * 1.7, vol: 0.11 * vol, type: 'sine', attack: 0.04, vibrato: 4 });
        voice(ctx, out, { freq: f * 2, t, dur: eighth * 1.2, vol: 0.012 * vol, type: 'triangle', attack: 0.05 });
        break;
      case 'xylo':
        voice(ctx, out, { freq: f, t, dur: 0.22, vol: 0.17 * vol, type: 'triangle' });
        voice(ctx, out, { freq: f * 4, t, dur: 0.05, vol: 0.03 * vol, type: 'sine' });
        break;
      case 'bloop':
        voice(ctx, out, { freq: f, t, dur: eighth * 0.85, vol: 0.12 * vol, type: 'sine', glideFrom: 0.72 });
        voice(ctx, out, { freq: f * 2, t, dur: eighth * 0.4, vol: 0.02 * vol, type: 'triangle', glideFrom: 0.72 });
        break;
      case 'saw':
        voice(ctx, out, { freq: f, t, dur: eighth * 0.85, vol: 0.05 * vol, type: 'sawtooth', lowpass: 2200, detune: 7 });
        break;
      default:
        voice(ctx, out, { freq: f, t, dur: eighth * 0.9, vol: 0.045 * vol, type: 'square' });
    }
  };

  let step = 0;
  let nextTime = ctx.currentTime + 0.1;
  const schedule = (i: number, t: number) => {
    const s = i % len;
    const loop = Math.floor(i / len);
    const m = piece.melody[s % piece.melody.length];
    const b = piece.bass[s % piece.bass.length];
    const eighth = 60 / (piece.bpm * getTempoScale()) / 2;
    if (m !== null) {
      lead(m, t, eighth, 1);
      // Second time round: the tune doubled a third below
      if (piece.harmony && loop % 2 === 1) lead(harmonyBelow(m, piece.scale), t, eighth, 0.45);
    }
    if (b !== null) {
      if (piece.bassTone === 'pluck') {
        voice(ctx, out, { freq: midi(b), t, dur: eighth * 0.75, vol: 0.1, type: 'sawtooth', lowpass: 700 });
      } else {
        voice(ctx, out, { freq: midi(b), t, dur: piece.lead === 'bell' ? 1.2 : eighth * 1.8, vol: piece.lead === 'bell' ? 0.1 : 0.14, type: 'triangle' });
      }
    }
    const beat = s % 8;
    const lastBar = s >= len - 8;
    switch (piece.drums) {
      case 'march':
        if (beat === 0 || beat === 4) drums.kick(t);
        if (beat === 2 || beat === 6) drums.snare(t);
        drums.hat(t, beat % 2 === 0 ? 0.05 : 0.03);
        break;
      case 'polka':
        if (beat === 0 || beat === 4) drums.kick(t, 0.2);
        if (beat === 2 || beat === 6) drums.snare(t, 0.07);
        break;
      case 'shaker':
        if (beat === 0) drums.kick(t, 0.14);
        drums.shaker(t, beat % 2 === 1 ? 0.04 : 0.022);
        break;
      case 'brush':
        if (beat === 0) drums.kick(t, 0.13);
        if (beat === 2 || beat === 6) drums.brush(t);
        break;
      case 'train':
        if (beat === 0) drums.kick(t, 0.15);
        drums.chuff(t, beat === 0 || beat === 4 ? 0.07 : 0.035);
        if (s === len - 8 && loop % 2 === 1) drums.whistle(t, eighth * 3);
        break;
      case 'bubbles':
        if (beat === 0 || beat === 4) drums.kick(t, 0.14);
        drums.shaker(t, 0.02);
        if ((beat === 3 || beat === 7) && Math.random() < 0.6) drums.bubble(t + eighth * 0.5);
        break;
      case 'rock':
        if (beat === 0 || beat === 3 || beat === 4) drums.kick(t, 0.24);
        if (beat === 2 || beat === 6) drums.snare(t, lastBar && beat === 6 ? 0.16 : 0.13);
        if (lastBar && beat === 7) drums.snare(t, 0.1);
        drums.hat(t, beat % 2 === 0 ? 0.05 : 0.03);
        if (s === 0 && loop > 0) drums.crash(t);
        break;
      default:
        break;
    }
  };

  const timer = window.setInterval(() => {
    while (nextTime < ctx.currentTime + 0.15) {
      schedule(step, nextTime);
      nextTime += 60 / (piece.bpm * getTempoScale()) / 2;
      step++;
    }
  }, 25);

  return {
    stop(fade: number) {
      window.clearInterval(timer);
      const t = ctx.currentTime;
      out.gain.cancelScheduledValues(t);
      out.gain.setValueAtTime(Math.max(0.0001, out.gain.value), t);
      out.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.05, fade));
      window.setTimeout(() => out.disconnect(), (fade + 1.6) * 1000);
    },
  };
}

/** External music file through the music bus (so the music volume setting applies). */
function startFile(track: MusicTrack, dest: AudioNode, loop: boolean, onEnded: () => void, onError: () => void): PlayingTrack | null {
  const ctx = soundEngine.getContext();
  if (!ctx || !track.sources?.length) return null;
  const probe = document.createElement('audio');
  const src = track.sources.find((s) => {
    const ext = s.split('.').pop()?.toLowerCase() ?? '';
    const mime =
      ext === 'mp3' ? 'audio/mpeg' : ext === 'm4a' || ext === 'aac' ? 'audio/mp4' : ext === 'opus' ? 'audio/ogg; codecs=opus' : `audio/${ext}`;
    return probe.canPlayType(mime) !== '';
  });
  if (!src) return null;

  const el = new Audio(src);
  el.loop = loop;
  el.preload = 'auto';
  const node = ctx.createMediaElementSource(el);
  const out = ctx.createGain();
  out.gain.setValueAtTime(0.0001, ctx.currentTime);
  out.gain.exponentialRampToValueAtTime(0.8, ctx.currentTime + 1.5);
  node.connect(out);
  out.connect(dest);
  let stopped = false;
  el.addEventListener('ended', () => {
    if (!stopped) onEnded();
  });
  el.addEventListener('error', () => {
    if (!stopped) onError();
  });
  void el.play().catch(() => {
    if (!stopped) onError();
  });

  return {
    stop(fade: number) {
      stopped = true;
      const t = ctx.currentTime;
      out.gain.cancelScheduledValues(t);
      out.gain.setValueAtTime(Math.max(0.0001, out.gain.value), t);
      out.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.05, fade));
      window.setTimeout(() => {
        el.pause();
        out.disconnect();
      }, (fade + 0.2) * 1000);
    },
  };
}

/** One jingle note in its timbre. */
function jingleNote(ctx: AudioContext, dest: AudioNode, tone: JingleTone, m: number, t: number, dur: number): void {
  const f = midi(m);
  switch (tone) {
    case 'bell':
      voice(ctx, dest, { freq: f, t, dur: dur + 0.6, vol: 0.13, type: 'sine' });
      voice(ctx, dest, { freq: f * 2.01, t, dur: dur, vol: 0.035, type: 'sine' });
      break;
    case 'bass':
      voice(ctx, dest, { freq: f, t, dur, vol: 0.16, type: 'triangle' });
      break;
    case 'brass':
      voice(ctx, dest, { freq: f, t, dur, vol: 0.07, type: 'sawtooth', attack: 0.02, lowpass: 1900, detune: 6 });
      voice(ctx, dest, { freq: f, t, dur, vol: 0.03, type: 'square', attack: 0.02 });
      break;
    case 'wah':
      // Sad trombone: the filter closes on each note, the last one wobbles
      voice(ctx, dest, { freq: f, t, dur, vol: 0.08, type: 'sawtooth', attack: 0.03, lowpass: 1500, lowpassEnd: 380, vibrato: dur > 0.5 ? 6 : 0 });
      break;
    default:
      voice(ctx, dest, { freq: f, t, dur, vol: 0.06, type: 'square' });
  }
}

class MusicPlayer {
  private moment: MusicMoment | 'off' = 'off';
  private mapId: MapId = 'desk';
  private night = false;
  private playing: PlayingTrack | null = null;
  private nextIndex: Record<MusicMoment, number> = { menu: 0, match: 0 };
  private tempoScale = 1;
  /** Tracks → duck (lowered under the jingles) → tone (muffled at night) → music bus */
  private duckGain: GainNode | null = null;
  private tone: BiquadFilterNode | null = null;

  /** Chooses what plays: title/lobby music, in-flight music, or silence. */
  public setMoment(moment: MusicMoment | 'off'): void {
    if (moment === this.moment) return;
    this.moment = moment;
    soundEngine.onUnlock(() => this.startCurrent());
  }

  /** The room of the match: each one has its own theme in flight. */
  public setRoom(mapId: MapId): void {
    if (mapId === this.mapId) return;
    this.mapId = mapId;
    if (this.moment === 'match') soundEngine.onUnlock(() => this.startCurrent());
  }

  /** Night variant: the music slows a little and sounds muffled, like through a door. */
  public setNight(night: boolean): void {
    if (night === this.night) return;
    this.night = night;
    const ctx = soundEngine.getContext();
    if (ctx && this.tone) {
      const t = ctx.currentTime;
      this.tone.frequency.cancelScheduledValues(t);
      this.tone.frequency.setValueAtTime(this.tone.frequency.value, t);
      this.tone.frequency.exponentialRampToValueAtTime(night ? 2600 : 18000, t + 1.5);
    }
  }

  /** Sudden death: the music speeds up. */
  public setIntensity(urgent: boolean): void {
    this.tempoScale = urgent ? 1.15 : 1;
  }

  /** A short jingle over the music (which is lowered meanwhile). */
  public playJingle(id: JingleId): void {
    const ctx = soundEngine.getContext();
    const bus = soundEngine.getMusicBus();
    if (!ctx || !bus) return;
    const score = JINGLES[id];
    const t0 = ctx.currentTime + 0.03;
    const out = ctx.createGain();
    out.gain.value = 0.9;
    out.connect(bus);
    for (const n of score.notes) jingleNote(ctx, out, n.tone, n.midi, t0 + n.t, n.dur);
    if (score.hits.length > 0) {
      const drums = makeDrums(ctx, out);
      for (const h of score.hits) {
        if (h.kind === 'kick') drums.kick(t0 + h.t, 0.3);
        else if (h.kind === 'snare') drums.snare(t0 + h.t, 0.14);
        else if (h.kind === 'crash') drums.crash(t0 + h.t, 0.12);
        else {
          const count = Math.max(2, Math.round((h.dur ?? 0.3) / 0.04));
          for (let i = 0; i < count; i++) drums.snare(t0 + h.t + i * 0.04, 0.04 + (0.1 * i) / count);
        }
      }
    }
    const end = score.notes.reduce((e, n) => Math.max(e, n.t + n.dur), 0) + 1.5;
    window.setTimeout(() => out.disconnect(), end * 1000);
    if (score.length > 0 && this.duckGain) {
      const g = this.duckGain.gain;
      g.cancelScheduledValues(t0);
      g.setValueAtTime(g.value, t0);
      g.linearRampToValueAtTime(0.25, t0 + 0.08);
      g.setValueAtTime(0.25, t0 + score.length);
      g.linearRampToValueAtTime(1, t0 + score.length + 0.8);
    }
  }

  /** Where the tracks play into (created once the audio is unlocked). */
  private destination(): AudioNode | null {
    const ctx = soundEngine.getContext();
    const bus = soundEngine.getMusicBus();
    if (!ctx || !bus) return null;
    if (!this.duckGain || !this.tone) {
      this.duckGain = ctx.createGain();
      this.tone = ctx.createBiquadFilter();
      this.tone.type = 'lowpass';
      this.tone.Q.value = 0.5;
      this.tone.frequency.value = this.night ? 2600 : 18000;
      this.duckGain.connect(this.tone);
      this.tone.connect(bus);
    }
    return this.duckGain;
  }

  private startCurrent(failedFile = false): void {
    this.playing?.stop(1.0);
    this.playing = null;
    const moment = this.moment;
    if (moment === 'off') return;
    const dest = this.destination();
    if (!dest) return;
    const mapId = this.mapId;
    const { files, builtIn } = pickMusic(moment, mapId);

    if (files.length > 0 && !failedFile) {
      const track = files[this.nextIndex[moment] % files.length];
      this.nextIndex[moment]++;
      const still = () => this.moment === moment && this.mapId === mapId;
      this.playing = startFile(
        track,
        dest,
        files.length === 1,
        () => still() && this.startCurrent(),
        () => still() && this.startCurrent(true)
      );
      if (this.playing) return;
    }
    if (builtIn?.procedural) {
      this.playing = startProcedural(builtIn.procedural, dest, () => this.tempoScale * (this.night ? 0.93 : 1));
    }
  }
}

export const music = new MusicPlayer();
