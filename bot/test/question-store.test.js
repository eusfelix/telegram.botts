/**
 * Teste pentru question-store (registry-ul de întrebări active ask_question):
 * create/attach/get/resolve (primul răspuns câștigă), resolveByReply, TTL,
 * remove și limitarea intrărilor. Totul e în memorie — nimic în DB.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { createQuestionStore } from '../src/services/question-store.js';

function storeWith(overrides = {}) {
  let clock = 1000;
  let n = 0;
  const store = createQuestionStore({
    now: () => clock,
    randomId: () => `feed0000${(++n).toString(16)}`,
    ...overrides,
  });
  return { store, advance: (ms) => { clock += ms; } };
}

test('create → get: întrebarea pending cu opțiuni și snapshot copiat', () => {
  const { store } = storeWith();
  const qid = store.create({
    chatId: -100123,
    agentId: 3,
    sessionId: 'sess-1',
    options: ['Da', 'Nu'],
    text: 'Facem X sau Y?',
  });
  assert.match(qid, /^feed0000[0-9a-f]+$/);

  const entry = store.get(qid);
  assert.equal(entry.status, 'pending');
  assert.equal(entry.chatId, -100123);
  assert.equal(entry.agentId, 3);
  assert.deepEqual(entry.options, ['Da', 'Nu']);
  assert.equal(entry.answer, null);

  // Snapshot-ul e o copie: modificarea lui nu atingă stocul.
  entry.options.push('Hacking');
  assert.deepEqual(store.get(qid).options, ['Da', 'Nu']);
});

test('create invalid (fără chat/agent) → null', () => {
  const { store } = storeWith();
  assert.equal(store.create({ chatId: null, agentId: 3 }), null);
  assert.equal(store.create({ chatId: 42, agentId: null }), null);
  assert.equal(store.size(), 0);
});

test('attachMessage leagă întrebarea de message_id-ul pe Telegram', () => {
  const { store } = storeWith();
  const qid = store.create({ chatId: 42, agentId: 3, text: '?' });
  assert.equal(store.attachMessage(qid, 77), true);
  assert.equal(store.get(qid).messageId, 77);
  assert.equal(store.attachMessage('inexistent', 1), false);
});

test('resolve: primul răspuns câștigă, următoarea tentativă → already_answered', () => {
  const { store } = storeWith();
  const qid = store.create({ chatId: 42, agentId: 3, options: ['A', 'B'] });

  const first = store.resolve({
    qid,
    answer: { type: 'option', index: 1, option: 'B', fromUserId: 42 },
  });
  assert.equal(first.ok, true);
  assert.equal(first.entry.status, 'answered');
  assert.equal(first.entry.answer.option, 'B');

  const second = store.resolve({
    qid,
    answer: { type: 'option', index: 0, option: 'A', fromUserId: 43 },
  });
  assert.equal(second.ok, false);
  assert.equal(second.reason, 'already_answered');
  assert.equal(store.get(qid).answer.option, 'B', 'răspunsul original nu e suprascris');
});

test('resolve pe qid inexistent → not_found', () => {
  const { store } = storeWith();
  const res = store.resolve({ qid: 'ff123344', answer: { type: 'text', text: 'x' } });
  assert.deepEqual(res, { ok: false, reason: 'not_found' });
});

test('resolveByReply: potrivește doar întrebarea pending din același chat', () => {
  const { store } = storeWith();
  const qid = store.create({ chatId: -100123, agentId: 3, text: '?' });
  store.attachMessage(qid, 77);
  const altaChat = store.create({ chatId: 999, agentId: 4, text: '?' });
  store.attachMessage(altaChat, 77); // același message_id, alt chat

  const res = store.resolveByReply({
    chatId: -100123,
    replyToMessageId: 77,
    answer: { type: 'text', text: 'varianta mea', fromUserId: 42, messageId: 555 },
  });
  assert.equal(res.ok, true);
  assert.equal(res.entry.qid, qid);
  assert.equal(res.entry.answer.text, 'varianta mea');
  assert.equal(res.entry.answer.messageId, 555);

  // A doua tentativă pe același reply → nu mai e pending.
  const again = store.resolveByReply({
    chatId: -100123,
    replyToMessageId: 77,
    answer: { type: 'text', text: 'încercare' },
  });
  assert.equal(again.ok, false);

  // Întrebarea din celălalt chat rămâne pending (reply-ul n-a vizat-o).
  assert.equal(store.get(altaChat).status, 'pending');

  // Fără reply → nu rezolvă nimic.
  assert.equal(
    store.resolveByReply({ chatId: -100123, replyToMessageId: null, answer: {} }).ok,
    false
  );
});

test('TTL: întrebarea expiră și dispare din get/findPendingByMessage', () => {
  const { store, advance } = storeWith({ ttlMs: 1000 });
  const qid = store.create({ chatId: 42, agentId: 3, text: '?' });
  store.attachMessage(qid, 77);
  advance(1001);

  assert.equal(store.get(qid), null);
  assert.equal(store.size(), 0);
  assert.equal(store.resolve({ qid, answer: {} }).ok, false);
  assert.equal(
    store.resolveByReply({ chatId: 42, replyToMessageId: 77, answer: {} }).ok,
    false
  );
});

test('remove și limita de intrări (evictare cele mai vechi)', () => {
  const { store } = storeWith({ maxEntries: 2 });
  const q1 = store.create({ chatId: 1, agentId: 1, text: '1' });
  store.create({ chatId: 2, agentId: 2, text: '2' });
  store.create({ chatId: 3, agentId: 3, text: '3' }); // o evacuează pe cea mai veche
  assert.equal(store.get(q1), null);
  assert.equal(store.size(), 2);
  assert.equal(store.remove(q1), false);
});