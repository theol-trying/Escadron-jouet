import { soundEngine } from '../audio/soundEngine';
import { FR } from '../i18n/fr';
import { CLIP_MAX_SECONDS, captureFileName, pickClipFormat } from './captureFiles';

/**
 * Photo (PNG of the 3D view, with a small caption) and clip (video of the 3D view with the game
 * sound, 15 s at most), downloaded on the player's device. One controller for the whole page: the
 * keys, the pause menu and the indicator use it.
 */

export interface CaptureSource {
  /** The next drawn frame as a canvas (copied right after the render) */
  grabFrame(): Promise<HTMLCanvasElement | null>;
  /** The canvas of the 3D view (for the video) */
  getCanvas(): HTMLCanvasElement | null;
}

export interface CaptureState {
  recording: boolean;
  /** Seconds left before the clip stops by itself */
  secondsLeft: number;
  /** Short message (« Photo enregistrée »…), cleared after a few seconds */
  notice: string | null;
}

type Listener = () => void;

class CaptureController {
  private source: CaptureSource | null = null;
  private caption: () => string = () => FR.appTitle;
  private state: CaptureState = { recording: false, secondsLeft: 0, notice: null };
  private readonly listeners = new Set<Listener>();
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private stopTimer = 0;
  private tickTimer = 0;
  private noticeTimer = 0;
  private startedAt = 0;
  private busyPhoto = false;
  /** For checks in development: size of the last file made */
  public lastFileSize = 0;

  public attach(source: CaptureSource | null, caption: () => string): void {
    this.source = source;
    this.caption = caption;
  }

  public subscribe = (l: Listener): (() => void) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };

  public getState = (): CaptureState => this.state;

  private set(partial: Partial<CaptureState>): void {
    this.state = { ...this.state, ...partial };
    for (const l of this.listeners) l();
  }

  private notify(text: string): void {
    window.clearTimeout(this.noticeTimer);
    this.set({ notice: text });
    this.noticeTimer = window.setTimeout(() => this.set({ notice: null }), 3200);
  }

  private download(blob: Blob, name: string): void {
    this.lastFileSize = blob.size;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 15000);
  }

  /** Photo of the 3D view, with the game name, the room and the date in a corner. */
  public async takePhoto(): Promise<boolean> {
    if (!this.source || this.busyPhoto) return false;
    this.busyPhoto = true;
    try {
      const frame = await this.source.grabFrame();
      if (!frame) {
        this.notify(FR.capture.failed);
        return false;
      }
      const ctx = frame.getContext('2d');
      if (ctx) {
        const scale = Math.max(1, frame.height / 720);
        const text = this.caption();
        ctx.font = `800 ${Math.round(18 * scale)}px Nunito, system-ui, sans-serif`;
        const pad = Math.round(10 * scale);
        const w = ctx.measureText(text).width + pad * 2;
        const h = Math.round(32 * scale);
        const x = frame.width - w - pad;
        const y = frame.height - h - pad;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, Math.round(8 * scale));
        ctx.fill();
        ctx.fillStyle = '#FDE68A';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, x + pad, y + h / 2 + scale);
      }
      const blob = await new Promise<Blob | null>((resolve) => frame.toBlob(resolve, 'image/png'));
      if (!blob) {
        this.notify(FR.capture.failed);
        return false;
      }
      this.download(blob, captureFileName('photo', new Date(), 'png'));
      this.notify(FR.capture.photoSaved);
      return true;
    } finally {
      this.busyPhoto = false;
    }
  }

  /** Starts a clip, or stops the one being recorded (it is then downloaded). */
  public toggleClip(): void {
    if (this.recorder) this.stopClip();
    else this.startClip();
  }

  public startClip(): boolean {
    const canvas = this.source?.getCanvas();
    if (this.recorder || !canvas || typeof MediaRecorder === 'undefined' || typeof canvas.captureStream !== 'function') {
      if (!this.recorder) this.notify(FR.capture.clipUnsupported);
      return false;
    }
    const format = pickClipFormat((m) => MediaRecorder.isTypeSupported(m));
    if (!format) {
      this.notify(FR.capture.clipUnsupported);
      return false;
    }
    const stream = canvas.captureStream(30);
    // The game sound goes in the clip too
    const audio = soundEngine.getRecordingStream();
    for (const track of audio?.getAudioTracks() ?? []) stream.addTrack(track);
    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(stream, { mimeType: format.mimeType, videoBitsPerSecond: 6_000_000 });
    } catch {
      this.notify(FR.capture.clipUnsupported);
      return false;
    }
    this.chunks = [];
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) this.chunks.push(e.data);
    };
    recorder.onstop = () => {
      for (const t of stream.getVideoTracks()) t.stop();
      const blob = new Blob(this.chunks, { type: format.mimeType.split(';')[0] });
      this.chunks = [];
      if (blob.size > 0) {
        this.download(blob, captureFileName('clip', new Date(), format.ext));
        this.notify(FR.capture.clipSaved);
      } else {
        this.notify(FR.capture.failed);
      }
    };
    recorder.start(1000);
    this.recorder = recorder;
    this.startedAt = performance.now();
    this.set({ recording: true, secondsLeft: CLIP_MAX_SECONDS });
    this.stopTimer = window.setTimeout(() => this.stopClip(), CLIP_MAX_SECONDS * 1000);
    this.tickTimer = window.setInterval(() => {
      const left = Math.max(0, Math.ceil(CLIP_MAX_SECONDS - (performance.now() - this.startedAt) / 1000));
      if (left !== this.state.secondsLeft) this.set({ secondsLeft: left });
    }, 250);
    return true;
  }

  public stopClip(): void {
    const recorder = this.recorder;
    if (!recorder) return;
    this.recorder = null;
    window.clearTimeout(this.stopTimer);
    window.clearInterval(this.tickTimer);
    this.set({ recording: false, secondsLeft: 0 });
    if (recorder.state !== 'inactive') recorder.stop();
  }
}

export const capture = new CaptureController();
