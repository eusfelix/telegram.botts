import test from 'node:test';
import assert from 'node:assert/strict';
import { createQuestionStore } from '../src/services/question-store.js';

test('question-store: create + get', () => {
  const store = createQuestionStore();
  const qid = store.create({ chatId: 1, sessionId: 's1', options: ['Da', 'Nu'], text: '?' });
  assert.ok(qid);
  const entry = store.get(qid);
  assert.equal(entry.chatId, 1);
  assert.equal(entry.sessionId, 's1');
  assert.deepEqual(entry.options, ['Da', 'Nu']);
  assert.equal(entry.status, 'pending');
  assert.equal(entry.messageId, null);
});

test('question-store: create fără chatId → null', () => {
  const store = createQuestionStore();
  assert.equal(store.create({ chatId: null }), null);
  assert.equal(store.create({}), null);
});

test('question-store: attachMessage leagă message_id', () => {
  const store = createQuestionStore();
  const qid = store.create({ chatId: 1 });
  assert.equal(store.attachMessage(qid, 42), true);
  assert.equal(store.get(qid).messageId, 42);
  assert.equal(store.attachMessage(' inexistent', 1), false);
});

test('question-store: resolve (primul răspuns câștigă)', () => {
  const store = createQuestionStore();
  const qid = store.create({ chatId: 1, options: ['Da', 'Nu'] });
  const r1 = store.resolve({ qid, answer: { type: 'option', index: 0, option: 'Da' } });
  assert.equal(r1.ok, true);
  assert.equal(r1.entry.status, 'answered');
  // Al doilea răspuns e respins.
  const r2 = store.resolve({ qid, answer: { type: 'option', index: 1, option: 'Nu' } });
  assert.equal(r2.ok, false);
  assert.equal(r2.reason, 'already_answered');
});

test('question-store: resolveByReply (reply text la mesajul-întrebare)', () => {
  const store = createQuestionStore();
  const qid = store.create({ chatId: 1, text: 'ce preferi?' });
  store.attachMessage(qid, 99);
  const res = store.resolveByReply({
    chatId: 1,
    replyToMessageId: 99,
    answer: { type: 'text', text: 'vanilie' },
  });
  assert.equal(res.ok, true);
  assert.equal(res.entry.answer.text, 'vanilie');
  // Reply la alt mesaj → nu se rezolvă.
  const res2 = store.resolveByReply({ chatId: 1, replyToMessageId: 100, answer: {} });
  assert.equal(res2.ok, false);
});

test('question-store: remove șterge întrebarea', () => {
  const store = createQuestionStore();
  const qid = store.create({ chatId: 1 });
  assert.equal(store.size(), 1);
  assert.equal(store.remove(qid), true);
  assert.equal(store.size(), 0);
  assert.equal(store.get(qid), null);
});

test('question-store: TTL — întrebarea expiră', () => {
  let now = 1000;
  const store = createQuestionStore({ ttlMs: 100, now: () => now });
  const qid = store.create({ chatId: 1 });
  assert.ok(store.get(qid));
  now += 200;
  assert.equal(store.get(qid), null);
  assert.equal(store.size(), 0);
});

test('question-store: get pe qid inexistent → null', () => {
  const store = createQuestionStore();
  assert.equal(store.get('blah'), null);
  assert.equal(store.get(null), null);
});