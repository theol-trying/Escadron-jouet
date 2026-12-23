import test from 'node:test';
import assert from 'node:assert/strict';
import { claimMatch } from './countedMatch';

const tab = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};

test('a finished match counts once, also after a reload on the podium', async () => {
  const storage = tab();
  assert.equal(claimMatch('ABCDE-1', storage), true);
  assert.equal(claimMatch('ABCDE-1', storage), false, 'same page');
  // Reload: the page's memory is gone, the tab's storage is not
  const reloaded = (await import(`./countedMatch?reload=${1}`)) as typeof import('./countedMatch');
  assert.equal(reloaded.claimMatch('ABCDE-1', storage), false, 'after a reload');
  assert.equal(reloaded.claimMatch('ABCDE-2', storage), true, 'the next match');
  assert.equal(claimMatch(null, storage), false);
});

test('a finished match counts once per page when the storage is unavailable', () => {
  const broken = {
    getItem: (): string | null => {
      throw new Error('blocked');
    },
    setItem: () => {
      throw new Error('blocked');
    },
  };
  assert.equal(claimMatch('ZZZZZ-1', broken), true);
  assert.equal(claimMatch('ZZZZZ-1', broken), false);
});
