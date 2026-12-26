import test from 'node:test';
import assert from 'node:assert/strict';
import { generateApiKey, hashApiKey, maskApiKey } from '../src/lib/keys.js';

test('generateApiKey — format tb_live_ + 32 hex', () => {
  for (let i = 0; i < 25; i++) {
    assert.match(generateApiKey(), /^tb_live_[0-9a-f]{32}$/);
  }
});

test('generateApiKey — 100 chei consecutive sunt unice', () => {
  const keys = new Set(Array.from({ length: 100 }, () => generateApiKey()));
  assert.equal(keys.size, 100);
});

test('hashApiKey — SHA-256 hex, 64 caractere, determinist', () => {
  const key = generateApiKey();
  assert.equal(hashApiKey(key), hashApiKey(key));
  assert.match(hashApiKey(key), /^[0-9a-f]{64}$/);
});

test('hashApiKey — corespunde cu vectorul cunoscut SHA-256("abc")', () => {
  assert.equal(
    hashApiKey('abc'),
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
  );
});

test('hashApiKey — intrări diferite → hash-uri diferite', () => {
  assert.notEqual(hashApiKey('a'), hashApiKey('b'));
});

test('maskApiKey — ascunde mijlocul cheii', () => {
  const key = 'tb_live_0123456789abcdef0123456789abcdef';
  const masked = maskApiKey(key);
  assert.equal(masked, 'tb_live_0123••••cdef');
  assert.ok(!masked.includes(key.slice(8, -4)));
});

test('maskApiKey — cheie scurtă sau intrare ne-text → mascată complet', () => {
  assert.equal(maskApiKey('tb_live_abc'), 'tb_live_••••');
  assert.equal(maskApiKey(null), 'tb_live_••••');
  assert.equal(maskApiKey(undefined), 'tb_live_••••');
});
