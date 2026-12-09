/**
 * Server clock as seen by this page, for drawing the other planes. Each update carries the server
 * time it was made at; the time it reaches us varies (network jitter), so stamping updates with
 * their arrival time turned that jitter into jerky planes. Updates are placed on their server time
 * instead, shifted to our clock by the smallest delay seen over the last couple of seconds (the
 * least-delayed updates), which moves slowly so the drawing never jumps.
 */
export class SnapshotClock {
  private samples: number[] = [];
  private offset: number | null = null;

  /** A server update made at `serverTime` (ms, server clock) reached us at `arrival` (ms, our clock). */
  public note(serverTime: number, arrival: number): void {
    if (!Number.isFinite(serverTime) || !Number.isFinite(arrival)) return;
    this.samples.push(arrival - serverTime);
    // About 2 s of updates (20 a second)
    if (this.samples.length > 40) this.samples.shift();
    let best = Infinity;
    for (const s of this.samples) if (s < best) best = s;
    if (this.offset === null || Math.abs(best - this.offset) > 60) {
      // First update, or the route / server changed a lot: follow at once
      this.offset = best;
      return;
    }
    // Otherwise glide (2 ms per update at most): no visible jump when the best delay changes
    this.offset += Math.max(-2, Math.min(2, best - this.offset));
  }

  /** Server time to draw the other planes at, `delayMs` in the past. */
  public renderTime(now: number, delayMs: number): number {
    return now - (this.offset ?? 0) - delayMs;
  }

  public get ready(): boolean {
    return this.offset !== null;
  }

  public reset(): void {
    this.samples = [];
    this.offset = null;
  }
}
