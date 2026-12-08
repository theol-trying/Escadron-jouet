import test from 'node:test';
import assert from 'node:assert/strict';
import { MAPS } from '../../../shared/maps/index';
import type { MapId } from '../../../shared/types';
import { blendLighting, mixHex, nightLighting, roomLighting } from './roomLighting';

const luminance = (hex: number) => 0.2126 * ((hex >> 16) & 255) + 0.7152 * ((hex >> 8) & 255) + 0.0722 * (hex & 255);

test('night: every room is darker and bluer at night, but never pitch black', () => {
  for (const id of Object.keys(MAPS) as MapId[]) {
    const day = roomLighting(id);
    const night = nightLighting(id);
    assert.deepEqual(night.sunDir, day.sunDir, id + ': the moon comes through the same window');
    assert.ok(night.sunIntensity < day.sunIntensity * 0.6, id + ': dimmer moon');
    assert.ok(night.hemiIntensity < day.hemiIntensity && night.hemiIntensity >= day.hemiIntensity * 0.4, id + ': readable fill');
    assert.ok(luminance(night.skyColor) < luminance(day.skyColor), id + ': darker sky fill');
  }
});

test('night: blending day → night', () => {
  const day = roomLighting('desk');
  const night = nightLighting('desk');
  assert.deepEqual(blendLighting(day, night, 0), day);
  const full = blendLighting(day, night, 1);
  assert.equal(full.sunColor, night.sunColor);
  assert.equal(full.skyColor, night.skyColor);
  assert.ok(Math.abs(full.sunIntensity - night.sunIntensity) < 1e-9);
  assert.ok(Math.abs(full.hemiIntensity - night.hemiIntensity) < 1e-9);
  const half = blendLighting(day, night, 0.5);
  assert.ok(half.sunIntensity < day.sunIntensity && half.sunIntensity > night.sunIntensity);
  assert.equal(mixHex(0x000000, 0xffffff, 0.5), 0x808080);
  assert.equal(mixHex(0x123456, 0xabcdef, 0), 0x123456);
  assert.equal(mixHex(0x123456, 0xabcdef, 2), 0xabcdef);
});
