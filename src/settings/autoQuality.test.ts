import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AutoQualityController,
  ROOM_WINDOWS_TO_RAISE,
  SETTLE_SECONDS,
  SMOOTH_WINDOWS_TO_RAISE,
  WINDOW_SECONDS,
  autoStartLevel,
  parseAutoMemory,
  type AutoDecision,
} from './autoQuality';

/** Plays `seconds` of frames `frameMs` apart (with a GPU time per frame, or none). */
function play(c: AutoQualityController, seconds: number, frameMs: number, gpuMs: number | null): AutoDecision[] {
  const out: AutoDecision[] = [];
  for (let t = 0; t < seconds * 1000; t += frameMs) {
    if (gpuMs !== null) c.gpuSample(gpuMs);
    const d = c.frameSample(frameMs);
    if (d) out.push(d);
  }
  return out;
}

const windows = (n: number) => SETTLE_SECONDS + n * WINDOW_SECONDS + 0.5;

test('auto quality: too heavy for the graphics card → one level down after a few seconds', () => {
  const c = new AutoQualityController('medium', 'Intel Iris Xe');
  assert.deepEqual(play(c, WINDOW_SECONDS + SETTLE_SECONDS, 16.7, 15), [], 'one bad window is not enough');
  const d = play(c, WINDOW_SECONDS + 0.5, 16.7, 15);
  assert.deepEqual(d.map((x) => [x.level, x.reason]), [['low', 'too-heavy']]);
  assert.equal(c.current, 'low');
  // Already at the lowest level: stays there
  assert.deepEqual(play(c, windows(4), 25, 20), []);
});

test('auto quality: clear room to spare → tries the level above, keeps it if it holds', () => {
  const c = new AutoQualityController('low', 'GeForce RTX 3060');
  const up = play(c, windows(ROOM_WINDOWS_TO_RAISE), 16.7, 3);
  assert.deepEqual(up.map((x) => [x.level, x.reason]), [['medium', 'room-to-spare']]);
  // On probation at medium: it costs more but stays fine → kept (and remembered)
  const kept = play(c, windows(4), 16.7, 8);
  assert.deepEqual(kept.map((x) => [x.level, x.reason]), [['medium', 'probation-passed']]);
  assert.deepEqual(c.memory(), { gpu: 'GeForce RTX 3060', level: 'medium', failed: [] });
});

test('auto quality: a tried level that can not keep up is left and never tried again on this card', () => {
  const c = new AutoQualityController('low', 'Intel UHD 620');
  play(c, windows(ROOM_WINDOWS_TO_RAISE), 16.7, 3);
  assert.equal(c.current, 'medium');
  const back = play(c, windows(3), 16.7, 15);
  assert.deepEqual(back.map((x) => [x.level, x.reason]), [['low', 'probation-failed']]);
  assert.deepEqual(c.memory().failed, ['medium']);
  // Room to spare again at low: medium is not tried a second time
  assert.deepEqual(play(c, windows(ROOM_WINDOWS_TO_RAISE * 2), 16.7, 3), []);
});

test('auto quality: without GPU timing, the frame rate decides; a steady 30 fps cap is not a slow computer', () => {
  const slow = new AutoQualityController('high', '');
  const d = play(slow, windows(2), 25, null); // 40 fps
  assert.deepEqual(d.map((x) => x.level), ['medium']);
  const capped = new AutoQualityController('high', '');
  assert.deepEqual(play(capped, windows(6), 1000 / 30, null), [], 'battery saver / 30 Hz screen');
  const smooth = new AutoQualityController('low', '');
  const tries = play(smooth, windows(SMOOTH_WINDOWS_TO_RAISE), 1000 / 60, null);
  assert.deepEqual(tries.map((x) => [x.level, x.reason]), [['medium', 'room-to-spare']]);
});

test('auto quality: a loading hitch is ignored; Auto starts where it settled last time with this card', () => {
  const c = new AutoQualityController('medium', 'x');
  play(c, SETTLE_SECONDS + 0.1, 16.7, 15);
  // Two heavy windows, each with a 400 ms hitch: no decision on loading hitches
  for (let w = 0; w < 2; w++) {
    c.gpuSample(15);
    c.frameSample(400);
    assert.deepEqual(play(c, WINDOW_SECONDS, 16.7, 15), []);
  }
  const memory = parseAutoMemory({ gpu: 'Intel Iris Xe', level: 'low', failed: ['medium', 'ultra'] });
  assert.deepEqual(memory, { gpu: 'Intel Iris Xe', level: 'low', failed: ['medium'] });
  assert.equal(autoStartLevel('medium', 'Intel Iris Xe', memory), 'low');
  assert.equal(autoStartLevel('medium', 'Another card', memory), 'medium');
  assert.equal(parseAutoMemory({ level: 'low' }), null);
});

test('auto quality: few images while the graphics card idles (throttled tab, busy processor) is not its fault', () => {
  const c = new AutoQualityController('medium', 'Intel Iris Xe');
  // 10 images per second, but only 3 ms of graphics work each: no drop
  assert.deepEqual(play(c, windows(4), 100, 3), []);
  assert.equal(c.current, 'medium');
  // 30 images per second with a busy card (9 ms): that one is too heavy
  const busy = new AutoQualityController('medium', 'Intel Iris Xe');
  assert.deepEqual(play(busy, windows(2), 33, 9).map((d) => d.level), ['low']);
});
