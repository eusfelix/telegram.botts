import test from 'node:test';
import assert from 'node:assert/strict';
import { createReplyRouter } from '../src/services/reply-router.js';

test('reply-router: register + resolve', () => {
  const router = createReplyRouter();
  assert.equal(router.register({ chatId: 1, messageId: 10, sessionId: 'sess-a' }), true);
  const hit = router.resolve({ chatId: 1, messageId: 10 });
  assert.deepEqual(hit, { sessionId: 'sess-a' });
  // Lipsă → null.
  assert.equal(router.resolve({ chatId: 1, messageId: 999 }), null);
  assert.equal(router.resolve({ chatId: 2, messageId: 10 }), null);
});

test('reply-router: register fără chat/messageId → false', () => {
  const router = createReplyRouter();
  assert.equal(router.register({ chatId: null, messageId: 1 }), false);
  assert.equal(router.register({ chatId: 1, messageId: null }), false);
});

test('reply-router: resolve fără id-uri → null', () => {
  const router = createReplyRouter();
  assert.equal(router.resolve({ chatId: null, messageId: 1 }), null);
  assert.equal(router.resolve({ chatId: 1 }), null);
});

test('reply-router: TTL — ruta expiră', () => {
  let now = 1000;
  const router = createReplyRouter({ ttlMs: 100, now: () => now });
  router.register({ chatId: 1, messageId: 10, sessionId: 's' });
  assert.ok(router.resolve({ chatId: 1, messageId: 10 }));
  now += 200;
  assert.equal(router.resolve({ chatId: 1, messageId: 10 }), null);
  assert.equal(router.size(), 0);
});

test('reply-router: înregistrare refăcută pentru același message_id', () => {
  const router = createReplyRouter();
  router.register({ chatId: 1, messageId: 10, sessionId: 's1' });
  router.register({ chatId: 1, messageId: 10, sessionId: 's2' });
  assert.deepEqual(router.resolve({ chatId: 1, messageId: 10 }), { sessionId: 's2' });
  assert.equal(router.size(), 1);
});