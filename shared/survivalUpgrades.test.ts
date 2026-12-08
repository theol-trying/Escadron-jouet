import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ARMOR_BONUS,
  UPGRADE_IDS,
  UPGRADE_MAX_STACKS,
  drawUpgradeOffer,
  isUpgradeId,
  upgradeCount,
  upgradeStats,
  type UpgradeId,
} from './survivalUpgrades';

function seeded(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

test('upgrades: three different cards, never one already kept to the maximum', () => {
  for (let seed = 1; seed < 40; seed++) {
    const offer = drawUpgradeOffer(['wave_bubble', 'armor', 'armor', 'armor'], seeded(seed));
    assert.equal(offer.length, 3);
    assert.equal(new Set(offer).size, 3, 'all different');
    assert.ok(!offer.includes('wave_bubble') && !offer.includes('armor'), 'maxed cards are not offered');
  }
  // Every card maxed out: nothing left to offer
  const all: UpgradeId[] = UPGRADE_IDS.flatMap((id) => Array<UpgradeId>(UPGRADE_MAX_STACKS[id]).fill(id));
  assert.deepEqual(drawUpgradeOffer(all, seeded(3)), []);
  // Fewer than three left: only those
  const almost = all.filter((id) => id !== 'rapid_fire');
  assert.deepEqual(drawUpgradeOffer(almost, seeded(5)), ['rapid_fire']);
});

test('upgrades: the draw covers every card over many offers', () => {
  const seen = new Set<UpgradeId>();
  const draw = seeded(11);
  for (let i = 0; i < 60; i++) for (const id of drawUpgradeOffer([], draw)) seen.add(id);
  assert.equal(seen.size, UPGRADE_IDS.length);
});

test('upgrades: effects stack', () => {
  const none = upgradeStats([]);
  assert.deepEqual(
    [none.fireRateMul, none.damageMul, none.heatMul, none.rangeMul, none.maxHpBonus, none.stingMul, none.killHeal, none.waveBubble],
    [1, 1, 1, 1, 0, 1, 0, false]
  );
  const s = upgradeStats(['rapid_fire', 'rapid_fire', 'big_pellets', 'armor', 'armor', 'bug_spray', 'scavenger', 'wave_bubble', 'cool_gun']);
  assert.equal(s.fireRateMul, 1.5);
  assert.equal(s.damageMul, 1.25);
  assert.equal(s.maxHpBonus, 2 * ARMOR_BONUS);
  assert.equal(s.stingMul, 0.5);
  assert.equal(s.killHeal, 8);
  assert.ok(s.heatMul < 1 && s.heatMul > 0.5);
  assert.equal(s.waveBubble, true);
  assert.equal(upgradeCount(['armor', 'rapid_fire', 'armor'], 'armor'), 2);
  assert.ok(isUpgradeId('armor'));
  assert.ok(!isUpgradeId('toString'));
  assert.ok(!isUpgradeId(3));
});
