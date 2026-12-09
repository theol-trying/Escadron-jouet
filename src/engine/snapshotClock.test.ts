import test from 'node:test';
import assert from 'node:assert/strict';
import { SnapshotClock } from './snapshotClock';

test('snapshot clock: updates are placed on the server time, network jitter does not move the drawing', () => {
  const clock = new SnapshotClock();
  // Server clock 1 000 000 ms ahead of ours; one-way delay 40 ms plus 0-25 ms of jitter
  const jitter = [0, 25, 7, 18, 3, 22, 11, 0, 15, 9];
  for (let i = 0; i < 40; i++) {
    const serverTime = 1_000_000 + i * 50;
    clock.note(serverTime, serverTime - 1_000_000 + 40 + jitter[i % jitter.length]);
  }
  // Drawn 95 ms behind the least-delayed updates: steady from frame to frame
  const t1 = clock.renderTime(2000, 95);
  const t2 = clock.renderTime(2016, 95);
  assert.equal(t2 - t1, 16, 'advances exactly with our clock');
  assert.equal(t1, 2000 + 1_000_000 - 40 - 95);
  // The best delay improves a little: it glides (2 ms per update), a big change is followed at once
  clock.note(1_002_000, 2000 - 1_000_000 + 1_000_000 + 30);
  assert.equal(clock.renderTime(2000, 95), t1 + 2);
  clock.note(1_002_050, 2050 - 1_000_000 + 1_000_000 - 200);
  assert.equal(clock.renderTime(2000, 95), 2000 - (2050 - 200 - 1_002_050) - 95);
});
