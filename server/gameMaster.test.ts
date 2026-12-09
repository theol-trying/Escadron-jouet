import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AUTH_MAX_FAILURES,
  AUTH_WINDOW_MS,
  AuthLimiter,
  BAN_MAX_MINUTES,
  BanList,
  addressKey,
  cleanAnnouncement,
  clientAddress,
  gameMasterTokenFrom,
  tokenMatches,
} from './gameMaster';

test('maître du jeu: token required long enough, compared exactly', () => {
  assert.equal(gameMasterTokenFrom(undefined), null);
  assert.equal(gameMasterTokenFrom('court'), null, 'too short: feature off');
  const token = gameMasterTokenFrom('  un-jeton-secret-bien-long  ');
  assert.equal(token, 'un-jeton-secret-bien-long');
  assert.equal(tokenMatches(token, 'un-jeton-secret-bien-long'), true);
  assert.equal(tokenMatches(token, 'un-jeton-secret-bien-lonG'), false);
  assert.equal(tokenMatches(token, 'un-jeton'), false);
  assert.equal(tokenMatches(token, ''), false);
  assert.equal(tokenMatches(token, 42), false);
  assert.equal(tokenMatches(token, 'x'.repeat(300)), false);
  assert.equal(tokenMatches(null, 'un-jeton-secret-bien-long'), false, 'off when not configured');
});

test('maître du jeu: wrong tokens limited per address, a success clears them', () => {
  const lim = new AuthLimiter();
  for (let i = 0; i < AUTH_MAX_FAILURES; i++) {
    assert.equal(lim.allowed('a', 1000), true);
    lim.fail('a', 1000);
  }
  assert.equal(lim.allowed('a', 2000), false, 'blocked after too many failures');
  assert.equal(lim.allowed('b', 2000), true, 'other addresses unaffected');
  assert.equal(lim.allowed('a', 1000 + AUTH_WINDOW_MS), true, 'allowed again later');
  lim.succeed('a');
  assert.equal(lim.allowed('a', 2000), true);
});

test('maître du jeu: bans by tab or address, time-limited, can be lifted', () => {
  const bans = new BanList();
  const b = bans.add({ nickname: 'Embêteur', sessionToken: 'tok', address: addressKey('1.2.3.4') }, 30, 0);
  assert.equal(bans.isBanned('tok', 'autre', 1000), true);
  assert.equal(bans.isBanned('autre', addressKey('1.2.3.4'), 1000), true, 'a new tab from the same address');
  assert.equal(bans.isBanned('autre', addressKey('5.6.7.8'), 1000), false);
  const long = bans.add({ nickname: 'X', sessionToken: 't2', address: 'k' }, 1e9, 0);
  assert.equal(long.until, BAN_MAX_MINUTES * 60000, 'capped to a week');
  assert.equal(bans.list(0).length, 2);
  assert.equal(bans.isBanned('tok', 'x', 30 * 60000 + 1), false, 'over after 30 min');
  assert.equal(bans.list(30 * 60000 + 1).length, 1);
  assert.equal(bans.remove(long.id), true);
  assert.equal(bans.remove(b.id), false, 'already over');
  assert.equal(bans.isBanned('tok', 'x', 1000), false);
  assert.notEqual(addressKey('1.2.3.4'), '1.2.3.4', 'raw address never kept');
});

test('maître du jeu: address behind the proxy, announcements cleaned', () => {
  assert.equal(clientAddress({ 'x-forwarded-for': '9.9.9.9, 10.0.0.1' }, '10.0.0.1'), '9.9.9.9');
  assert.equal(clientAddress({}, '::1'), '::1');
  assert.equal(cleanAnnouncement('  Bonne\nsoirée   à tous !  '), 'Bonne soirée à tous !');
  assert.equal(cleanAnnouncement('   '), null);
  assert.equal(cleanAnnouncement(12), null);
  assert.equal(cleanAnnouncement('a'.repeat(300))?.length, 140);
});
