import test from 'node:test';
import assert from 'node:assert/strict';
import { ACTIVE_DAY_RULES, DAY_RULE_ORDER, isDayRuleId, mapForDayRule, resolveDayRule } from './dayRules';
import { MAPS } from './maps/index';
import { CRAZY_CAT_PERIOD, getCatPose, getEventColliders, getRoomEvent } from './roomEvents';

test('règles du jour: the host choice is kept, « surprise » draws a rule that fits the mode', () => {
  assert.ok(isDayRuleId('glass'));
  assert.ok(!isDayRuleId('toString'));
  assert.ok(!isDayRuleId(3));
  assert.equal(DAY_RULE_ORDER.length, 7);

  assert.equal(resolveDayRule('none', 'last_plane_ffa'), null);
  assert.equal(resolveDayRule('glass', 'last_plane_ffa'), 'glass');
  // Nothing in the guided first flight, no missiles where nobody shoots
  assert.equal(resolveDayRule('glass', 'tutorial'), null);
  assert.equal(resolveDayRule('missiles', 'ring_race'), null);
  assert.equal(resolveDayRule('dark', 'ring_race'), 'dark');

  // « Surprise »: every rule can come up, never the same twice in a row
  const seen = new Set<string>();
  for (let i = 0; i < 50; i++) {
    const r = resolveDayRule('surprise', 'last_plane_ffa', null, () => i / 50);
    assert.ok(r && ACTIVE_DAY_RULES.includes(r));
    seen.add(r!);
  }
  assert.equal(seen.size, ACTIVE_DAY_RULES.length);
  for (const previous of ACTIVE_DAY_RULES) {
    for (let i = 0; i < 10; i++) {
      assert.notEqual(resolveDayRule('surprise', 'last_plane_ffa', previous, () => i / 10), previous);
    }
  }
  for (let i = 0; i < 20; i++) assert.notEqual(resolveDayRule('surprise', 'ring_race', null, () => i / 20), 'missiles');
});

test('chat en folie: the cat crosses again and again, both ways, and nothing else happens', () => {
  const room = MAPS.desk;
  const crazy = mapForDayRule(room, 'crazy_cat');
  assert.notEqual(crazy, room);
  assert.equal(mapForDayRule(room, 'crazy_cat'), crazy, 'same variant each time');
  assert.equal(mapForDayRule(room, 'glass'), room);
  assert.equal(mapForDayRule(room, null), room);
  assert.equal(crazy.colliders, room.colliders);

  let catTime = 0;
  let normalCat = 0;
  const directions = new Set<number>(); // headings seen
  const kinds = new Set<string>();
  for (let t = 0; t < 600; t += 0.25) {
    const ev = getRoomEvent(crazy, t);
    if (ev) kinds.add(ev.kind);
    if (ev?.kind === 'cat') {
      catTime += 0.25;
      const pose = getCatPose(crazy, t)!;
      directions.add(Math.round(pose.yaw * 100));
    }
    if (getRoomEvent(room, t)?.kind === 'cat') normalCat += 0.25;
  }
  assert.deepEqual([...kinds], ['cat']);
  // Present more than half the time (one crossing of 10 s every CRAZY_CAT_PERIOD), far more than usual
  assert.ok(catTime > 600 * (10 / CRAZY_CAT_PERIOD) * 0.9, `cat ${catTime}s`);
  assert.ok(catTime > normalCat * 4, `${catTime} vs ${normalCat}`);
  assert.equal(directions.size, 2, 'one way, then the other');

  // The cat is an obstacle while it crosses
  let blocked = false;
  for (let t = 10; t < 60 && !blocked; t += 0.5) blocked = getEventColliders(crazy, t).length > 0;
  assert.ok(blocked);
});
