import test from 'node:test';
import assert from 'node:assert/strict';
import { safeEqual, maskSecret } from '../src/lib/crypto.js';

test('safeEqual: egalități și neegrități', () => {
  assert.equal(safeEqual('abc', 'abc'), true);
  assert.equal(safeEqual('abc', 'abd'), false);
  assert.equal(safeEqual('abc', 'abcd'), false);
  assert.equal(safeEqual('', ''), true);
  assert.equal(safeEqual('abc', 'ABC'), false);
});

test('safeEqual: tipuri greșite → false (fără să arunce)', () => {
  assert.equal(safeEqual(null, 'a'), false);
  assert.equal(safeEqual('a', undefined), false);
  assert.equal(safeEqual(123, '123'), false);
});

test('maskSecret: maschează valorile lungi, redactează pe cele scurte', () => {
  assert.equal(maskSecret('abcdefghijklmnop'), 'abcdefgh...');
  assert.equal(maskSecret('short'), '(redacted)');
  assert.equal(maskSecret(''), '(missing)');
  assert.equal(maskSecret(null), '(missing)');
});