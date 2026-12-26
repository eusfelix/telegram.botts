import test from 'node:test';
import assert from 'node:assert/strict';
import { createMessageStore } from '../src/services/message-store.js';

test('message-store: add ignoră comenzile botului', () => {
  const store = createMessageStore();
  const ignored = store.add({ chatId: 1, text: '/start' });
  assert.equal(ignored, null);
  const ok = store.add({ chatId: 1, text: 'salut', contentType: 'text' });
  assert.ok(ok);
  assert.equal(store.list({ chatId: 1 }).length, 1);
});

test('message-store: add și list (cele mai noi primele)', () => {
  const store = createMessageStore();
  store.add({ chatId: 1, fromUserId: 42, text: 'unul', contentType: 'text' });
  store.add({ chatId: 1, fromUserId: 42, text: 'două', contentType: 'text' });
  const rows = store.list({ chatId: 1 });
  assert.equal(rows.length, 2);
  assert.equal(rows[0].text, 'două'); // cel mai nou primul
  assert.equal(rows[1].text, 'unul');
  assert.equal(rows[0].chat_id, 1);
  assert.equal(rows[0].from_user_id, 42);
});

test('message-store: list respectă beforeId (paginare)', () => {
  const store = createMessageStore();
  const a = store.add({ chatId: 1, text: 'a' });
  const b = store.add({ chatId: 1, text: 'b' });
  const rows = store.list({ chatId: 1, beforeId: b.id });
  assert.deepEqual(rows.map((m) => m.text), ['a']);
  assert.ok(a.id < b.id);
});

test('message-store: listSince fără sesiune întoarce toate mesajele noi', () => {
  const store = createMessageStore();
  store.add({ chatId: 1, text: 'x' });
  store.add({ chatId: 1, text: 'y' });
  const rows = store.listSince({ chatId: 1, afterId: 0 });
  assert.deepEqual(rows.map((m) => m.text), ['x', 'y']);
});

test('message-store: listSince cu sesiune țintește reply-urile + mesajele fără țintă', () => {
  const store = createMessageStore();
  store.add({ chatId: 1, text: 'pt A', targetSessionId: 'sess-a' });
  store.add({ chatId: 1, text: 'pt B', targetSessionId: 'sess-b' });
  store.add({ chatId: 1, text: 'fără țintă' });

  const a = store.listSince({ chatId: 1, afterId: 0, sessionId: 'sess-a' });
  assert.deepEqual(a.map((m) => m.text).sort(), ['fără țintă', 'pt A']);

  const b = store.listSince({ chatId: 1, afterId: 0, sessionId: 'sess-b' });
  assert.deepEqual(b.map((m) => m.text).sort(), ['fără țintă', 'pt B']);
});

test('message-store: listSince respectă afterId', () => {
  const store = createMessageStore();
  const first = store.add({ chatId: 1, text: 'primul' });
  store.add({ chatId: 1, text: '-al doilea' });
  const rows = store.listSince({ chatId: 1, afterId: first.id });
  assert.deepEqual(rows.map((m) => m.text), ['-al doilea']);
});

test('message-store: cursoruri per sesiune (independente)', () => {
  const store = createMessageStore();
  store.add({ chatId: 1, text: 'x' });
  const max = store.maxId(1);

  assert.equal(store.getCursor('session:s1'), 0);
  store.markCursor('session:s1', max);
  assert.equal(store.getCursor('session:s1'), max);
  // Cealalt sesiune nu e afectată.
  assert.equal(store.getCursor('session:s2'), 0);

  // markCursor nu coboară niciodată.
  store.markCursor('session:s1', 1);
  assert.equal(store.getCursor('session:s1'), max);
});

test('message-store: TTL — mesajele expiră', () => {
  let now = 1000;
  const store = createMessageStore({ ttlMs: 100, now: () => now });
  store.add({ chatId: 1, text: 'vechi' });
  assert.equal(store.list({ chatId: 1 }).length, 1);
  now += 200; // depășește TTL
  assert.equal(store.list({ chatId: 1 }).length, 0);
});

test('message-store: maxPerChat taie cele mai vechi', () => {
  const store = createMessageStore({ maxPerChat: 2 });
  store.add({ chatId: 1, text: 'a' });
  store.add({ chatId: 1, text: 'b' });
  store.add({ chatId: 1, text: 'c' });
  const rows = store.list({ chatId: 1 });
  assert.equal(rows.length, 2);
  assert.deepEqual(rows.map((m) => m.text), ['c', 'b']);
});