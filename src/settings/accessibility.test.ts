import test from 'node:test';
import assert from 'node:assert/strict';
import { applyTextSize, hullColor, isAlly, markerColor, particleCount, teamPaint, zoneColor } from './accessibility';
import { planeLabelsHtml } from '../components/hud/hudText';
import type { ProjectedLabel } from '../engine/engineTypes';

const RED_GREEN = ['#22c55e', '#84cc16', '#ef4444', '#dc2626'];

test('accessibilité: colour-blind palette — allies blue, enemies orange, no red / green pair', () => {
  // Allies only in teams (same team), everyone is an enemy in free-for-all
  assert.ok(isAlly('blue', 'blue'));
  assert.ok(!isAlly('red', 'blue'));
  assert.ok(!isAlly('none', 'none'));
  assert.equal(markerColor('blue', 'blue', true), '#3B82F6');
  assert.equal(markerColor('red', 'blue', true), '#F97316');
  assert.equal(markerColor('none', 'none', true), '#F97316');
  // Usual colours are untouched
  assert.equal(markerColor('red', 'blue', false), '#DC2626');
  assert.equal(teamPaint('red', false)?.primary, '#EF4444');
  assert.equal(teamPaint('red', true)?.primary, '#F97316');
  assert.equal(teamPaint('none', true), null);

  for (const s of ['free', 'mine', 'mine_contested', 'theirs', 'contested'] as const) {
    assert.ok(!RED_GREEN.includes(zoneColor(s, true).toLowerCase()), s);
  }
  assert.notEqual(zoneColor('mine', true), zoneColor('theirs', true));
  assert.equal(zoneColor('mine', false), '#22c55e');
  assert.equal(hullColor(0.9, true), '#38BDF8');
  assert.equal(hullColor(0.9, false), '#22C55E');
  assert.equal(hullColor(0.1, true), '#EF4444');
});

test('accessibilité: allies get round edge markers, enemies arrows (colour-blind)', () => {
  const label = (id: string, team: ProjectedLabel['team']): ProjectedLabel =>
    ({ id, nickname: id, team, hpRatio: 1, screenX: -50, screenY: 300, inFront: false, onScreen: false, angle: Math.PI, distance: 500, signaled: false }) as ProjectedLabel;
  const html = planeLabelsHtml([label('ally', 'blue'), label('foe', 'red')], 1000, 800, 'blue', true);
  assert.equal((html.match(/border-radius:50%/g) ?? []).length, 1);
  assert.ok(html.includes('#3B82F6') && html.includes('#F97316'));
  const usual = planeLabelsHtml([label('ally', 'blue'), label('foe', 'red')], 1000, 800, 'blue', false);
  assert.ok(!usual.includes('border-radius:50%'));
});

test('accessibilité: fewer particles, bigger text', () => {
  assert.equal(particleCount(20, false), 20);
  assert.equal(particleCount(20, true), 6);
  assert.equal(particleCount(1, true), 1);
  const root = { style: { fontSize: '' } };
  applyTextSize('large', root);
  assert.equal(root.style.fontSize, '115%');
  applyTextSize('larger', root);
  assert.equal(root.style.fontSize, '130%');
  applyTextSize('normal', root);
  assert.equal(root.style.fontSize, '');
});
