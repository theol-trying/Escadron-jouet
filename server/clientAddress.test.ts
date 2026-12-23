import test from 'node:test';
import assert from 'node:assert/strict';
import { clientAddress } from './clientAddress';

test('visitor address: Cloudflare header on Render, else the first forwarded one, else the socket', () => {
  const both = { 'cf-connecting-ip': '5.6.7.8', 'x-forwarded-for': '1.1.1.1, 5.6.7.8, 10.0.0.1' };
  assert.equal(clientAddress(both, '127.0.0.1', true), '5.6.7.8', 'a forged X-Forwarded-For changes nothing');
  assert.equal(clientAddress(both, '127.0.0.1', false), '1.1.1.1', 'the Cloudflare header means nothing elsewhere');
  assert.equal(clientAddress({ 'x-forwarded-for': '9.9.9.9, 10.0.0.1' }, '127.0.0.1', true), '9.9.9.9');
  assert.equal(clientAddress({}, '::1', true), '::1');
  assert.equal(clientAddress({}, undefined, true), 'inconnue');
});
