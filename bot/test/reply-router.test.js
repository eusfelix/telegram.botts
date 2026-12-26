/**
 * Teste pentru rutarea pe reply (mapare în memorie message_id → agent/sesiune):
 * - register/resolve pe (chat_id, message_id);
 * - expirare TTL și plafon maxEntries;
 * - input invalid nu creează mapări.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { createReplyRouter, DEFAULT_ROUTE_TTL_MS } from '../src/services/reply-router.js';

test('router: înregistrează mesajul trimis și rezolvă reply-ul către agent/sesiune', () => {
  const router = createReplyRouter();
  assert.equal(
    router.register({
      chatId: -100123,
      messageId: 55,
      agentId: 7,
      sessionId: 'sess-a',
      agentName: 'Claude',
    }),
    true
  );
  assert.deepEqual(router.resolve({ chatId: -100123, messageId: 55 }), {
    agentId: 7,
    sessionId: 'sess-a',
    agentName: 'Claude',
  });
  assert.equal(router.resolve({ chatId: -100123, messageId: 56 }), null);
  assert.equal(router.resolve({ chatId: 999, messageId: 55 }), null);
});

test('router: input lipsă/invalid → register false, resolve null', () => {
  const router = createReplyRouter();
  assert.equal(router.register({ chatId: 1, messageId: 2, agentId: null }), false);
  assert.equal(router.register({ chatId: 1, messageId: null, agentId: 2 }), false);
  assert.equal(router.register({ chatId: null, messageId: 2, agentId: 3 }), false);
  assert.equal(router.resolve({ chatId: null, messageId: 2 }), null);
  assert.equal(router.size(), 0);
});

test('router: expiră după TTL', () => {
  let t = 1000;
  const router = createReplyRouter({ ttlMs: 100, now: () => t });
  router.register({ chatId: 1, messageId: 10, agentId: 3 });
  assert.equal(router.resolve({ chatId: 1, messageId: 10 }).agentId, 3);
  t += 100;
  assert.equal(router.resolve({ chatId: 1, messageId: 10 }), null);
  assert.equal(router.size(), 0);
  assert.equal(DEFAULT_ROUTE_TTL_MS, 24 * 60 * 60 * 1000);
});

test('router: plafon maxEntries — se păstrează cele mai recente', () => {
  const router = createReplyRouter({ maxEntries: 2 });
  router.register({ chatId: 1, messageId: 1, agentId: 3 });
  router.register({ chatId: 1, messageId: 2, agentId: 3 });
  router.register({ chatId: 1, messageId: 3, agentId: 3 });
  assert.equal(router.size(), 2);
  assert.equal(router.resolve({ chatId: 1, messageId: 1 }), null);
  assert.equal(router.resolve({ chatId: 1, messageId: 2 }).agentId, 3);
  assert.equal(router.resolve({ chatId: 1, messageId: 3 }).agentId, 3);
});

test('router: re-înregistrarea aceluiași message_id îl actualizează', () => {
  const router = createReplyRouter();
  router.register({ chatId: 1, messageId: 9, agentId: 3, sessionId: 'old' });
  router.register({ chatId: 1, messageId: 9, agentId: 4, sessionId: 'new' });
  assert.equal(router.size(), 1);
  assert.deepEqual(router.resolve({ chatId: 1, messageId: 9 }), {
    agentId: 4,
    sessionId: 'new',
    agentName: null,
  });
});
