import test from 'node:test';
import assert from 'node:assert/strict';
import { captureFileName, pickClipFormat } from './captureFiles';

test('capture: dated file names, the best video format the browser records', () => {
  const d = new Date(2026, 11, 9, 20, 4, 5);
  assert.equal(captureFileName('photo', d, 'png'), 'escadrille-photo-2026-12-09-200405.png');
  assert.equal(captureFileName('clip', d, 'webm'), 'escadrille-clip-2026-12-09-200405.webm');

  assert.equal(pickClipFormat(() => true)?.mimeType, 'video/webm;codecs=vp9,opus');
  assert.equal(pickClipFormat((m) => m === 'video/webm')?.ext, 'webm');
  assert.deepEqual(pickClipFormat((m) => m === 'video/mp4'), { mimeType: 'video/mp4', ext: 'mp4' });
  assert.equal(pickClipFormat(() => false), null);
  assert.equal(
    pickClipFormat((m) => {
      if (m.includes('vp9')) throw new Error('unknown');
      return m.includes('vp8');
    })?.mimeType,
    'video/webm;codecs=vp8,opus'
  );
});
