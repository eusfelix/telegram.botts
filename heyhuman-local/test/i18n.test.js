import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { t, availableLanguages } from '../src/i18n/index.js';

const require = createRequire(import.meta.url);

test('i18n: traduceri și interpolare', () => {
  assert.match(t('en', 'welcome', { bot: '@x' }), /^Welcome to @x!/);
  assert.match(t('ro', 'welcome', { bot: '@x' }), /Bine ai venit la @x/);
});

test('i18n: fallback pe EN pentru limbă necunoscută', () => {
  assert.equal(t('xx', 'error_generic'), t('en', 'error_generic'));
});

test('i18n: cheie inexistentă → întoarce cheia', () => {
  assert.equal(t('en', 'no_such_key'), 'no_such_key');
});

test('i18n: availableLanguages returnează limbile instalate', () => {
  assert.deepEqual(availableLanguages().sort(), ['en', 'ro']);
});

test('i18n: toate cheile ro există și în en (paritate)', () => {
  const en = Object.keys(require('../src/i18n/en.json'));
  const ro = Object.keys(require('../src/i18n/ro.json'));
  // Cheile trebuie să fie același set (fără chei orfane).
  assert.deepEqual([...ro].sort(), [...en].sort());
});