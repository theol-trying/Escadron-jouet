import test from 'node:test';
import assert from 'node:assert/strict';
import { ItemTracker } from './itemTracker';

interface Item {
  id: number;
  x: number;
}

test('item tracker: new items are added, missing ones removed with their last state', () => {
  const t = new ItemTracker<number, Item>((i) => i.id);
  const first = [{ id: 1, x: 0 }, { id: 2, x: 5 }];
  assert.deepEqual(t.update(first), { added: first, removed: [] });
  const second = [{ id: 2, x: 7 }, { id: 3, x: 1 }];
  const r = t.update(second);
  assert.deepEqual(r.added, [{ id: 3, x: 1 }]);
  assert.deepEqual(r.removed, [{ id: 1, x: 0 }]);
  // The last known state is the one of the previous update
  const r2 = t.update([]);
  assert.deepEqual(r2.removed, second);
});

test('item tracker: the same list twice (no new update) changes nothing', () => {
  const t = new ItemTracker<number, Item>((i) => i.id);
  const list = [{ id: 1, x: 0 }];
  t.update(list);
  assert.deepEqual(t.update(list), { added: [], removed: [] });
  assert.ok(t.has(1));
});

test('item tracker: after a reset nothing counts as removed', () => {
  const t = new ItemTracker<number, Item>((i) => i.id);
  t.update([{ id: 1, x: 0 }]);
  t.reset();
  assert.deepEqual(t.update([]), { added: [], removed: [] });
  assert.equal(t.has(1), false);
});
