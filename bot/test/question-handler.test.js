/**
 * Teste pentru partea de bot a fluxului ask_question:
 * - handler-ul de callback (tq:<qid>:<index>): toast în limba userului,
 *   editarea mesajului cu „✅ ..." + fără butoane, primul răspuns câștigă;
 * - middleware-ul de mesaje intrate (storeIncomingMessage): reply-ul liber la
 *   mesajul-întrebare rezolvă întrebarea (text + id mesaj) și marchează ✅.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  register as registerQuestion,
  QUESTION_CALLBACK_RE,
} from '../src/bot/handlers/question.js';
import { storeIncomingMessage } from '../src/bot/bot.js';
import { createQuestionStore } from '../src/services/question-store.js';
import { createMessageStore } from '../src/services/message-store.js';

function makeBot() {
  const handlers = {};
  return {
    handlers,
    bot: {
      callbackQuery(re, h) { handlers.questionCallback = { re, h }; },
      use() {},
    },
  };
}

function makeCtx({ chatId = -100123, fromId = 42 } = {}) {
  const answers = [];
  const edits = [];
  return {
    chat: { id: chatId, type: 'supergroup', title: 'Team' },
    from: { id: fromId, language_code: 'ro' },
    match: null,
    answers,
    edits,
    async answerCallbackQuery(arg) { answers.push(arg); return true; },
    api: {
      async editMessageText(chatIdArg, messageId, text, opts) {
        edits.push({ chatId: chatIdArg, messageId, text, opts });
        return {};
      },
    },
  };
}

function depsWith(overrides = {}) {
  const db = {
    async findUserByTelegramId() { return { id: 5, language: 'ro' }; },
    ...overrides,
  };
  const logger = { info() {}, warn() {}, debug() {}, error() {} };
  return { db, config: { defaultLanguage: 'en' }, logger };
}

function seededQuestions(randomId = () => 'abcd1234') {
  const questions = createQuestionStore({ randomId });
  const qid = questions.create({
    chatId: -100123,
    agentId: 3,
    sessionId: 'sess-1',
    options: ['Da', 'Nu'],
    text: 'Facem refactorul?\n\nSau răspunde liber la acest mesaj.',
  });
  questions.attachMessage(qid, 77);
  return { questions, qid };
}

test('callback-ul regex acceptă doar tq:<hex>:<index>', () => {
  assert.ok(QUESTION_CALLBACK_RE.test('tq:abcd1234:0'));
  assert.ok(!QUESTION_CALLBACK_RE.test('lang:ro'), 'nu se atinge de celelalte callback-uri');
  assert.ok(!QUESTION_CALLBACK_RE.test('tq:XYZ:!'));
  assert.ok(!QUESTION_CALLBACK_RE.test('tq:abcd1234:0:extra'));
});

test('buton apăsat: răspunde, toast în limba userului, editează mesajul cu ✅ și fără butoane', async () => {
  const { questions, qid } = seededQuestions();
  const { bot, handlers } = makeBot();
  const { db, config, logger } = depsWith();
  registerQuestion(bot, { db, config, logger, questions });

  const ctx = makeCtx();
  ctx.match = ['tq:abcd1234:0', 'abcd1234', '0'];
  await handlers.questionCallback.h(ctx);

  assert.equal(ctx.answers.length, 1);
  assert.equal(ctx.answers[0].text, 'Răspuns înregistrat: Da');
  assert.equal(ctx.edits.length, 1);
  assert.equal(ctx.edits[0].chatId, -100123);
  assert.equal(ctx.edits[0].messageId, 77);
  assert.match(ctx.edits[0].text, /Facem refactorul\?/);
  assert.match(ctx.edits[0].text, /✅ Da$/);
  assert.deepEqual(ctx.edits[0].opts.reply_markup, { inline_keyboard: [] }, 'butoanele sunt scoase');

  const entry = questions.get(qid);
  assert.equal(entry.status, 'answered');
  assert.equal(entry.answer.type, 'option');
  assert.equal(entry.answer.option, 'Da');
  assert.equal(entry.answer.index, 0);
  assert.equal(entry.answer.fromUserId, 42);
});

test('al doilea user apasă alt buton: toast „deja răspuns", fără suprascriere/editare', async () => {
  const { questions, qid } = seededQuestions();
  const { bot, handlers } = makeBot();
  const { db, config, logger } = depsWith();
  registerQuestion(bot, { db, config, logger, questions });

  questions.resolve({
    qid,
    answer: { type: 'option', index: 0, option: 'Da', fromUserId: 42 },
  });

  const ctx = makeCtx({ fromId: 43 });
  ctx.match = ['tq:abcd1234:1', 'abcd1234', '1'];
  await handlers.questionCallback.h(ctx);

  assert.equal(ctx.answers[0].text, 'Întrebarea are deja un răspuns.');
  assert.equal(ctx.edits.length, 0);
  assert.equal(questions.get(qid).answer.option, 'Da');
});

test('buton pe întrebare inexistentă/expirată: toast „nu mai este activă"', async () => {
  const { questions } = seededQuestions();
  const { bot, handlers } = makeBot();
  const { db, config, logger } = depsWith();
  registerQuestion(bot, { db, config, logger, questions });

  const ctx = makeCtx();
  ctx.match = ['tq:deadbeef:0', 'deadbeef', '0'];
  await handlers.questionCallback.h(ctx);

  assert.equal(ctx.answers[0].text, 'Întrebarea nu mai este activă.');
  assert.equal(ctx.edits.length, 0);
});

test('buton din alt chat decât cel al întrebării: nu revelăm detalii, toast „inactivă"', async () => {
  const { questions } = seededQuestions();
  const { bot, handlers } = makeBot();
  const { db, config, logger } = depsWith();
  registerQuestion(bot, { db, config, logger, questions });

  const ctx = makeCtx({ chatId: 555 });
  ctx.match = ['tq:abcd1234:0', 'abcd1234', '0'];
  await handlers.questionCallback.h(ctx);

  assert.equal(ctx.answers[0].text, 'Întrebarea nu mai este activă.');
  assert.equal(ctx.edits.length, 0);
  assert.equal(questions.get('abcd1234').status, 'pending', 'întrebarea originală rămâne pending');
});

test('storeIncomingMessage: reply liber la întrebare → o rezolvă cu textul și id-ul mesajului', async () => {
  const messages = createMessageStore();
  const { questions, qid } = seededQuestions();
  const { db, logger } = depsWith({
    async countEnabledAgentsInChat() { return 1; },
  });

  const ctx = {
    msg: { text: 'Mai bine varianta curată', reply_to_message: { message_id: 77 } },
    chat: { id: -100123, type: 'supergroup' },
    from: { id: 42 },
    api: {
      async editMessageText(chatId, messageId, text, opts) {
        ctx.edits = ctx.edits ?? [];
        ctx.edits.push({ chatId, messageId, text, opts });
        return {};
      },
    },
  };

  const stored = await storeIncomingMessage(ctx, { db, messages, routes: null, questions });
  assert.equal(stored, true, 'mesajul rămâne și în store-ul de mesaje (wait_for_reply)');

  const entry = questions.get(qid);
  assert.equal(entry.status, 'answered');
  assert.equal(entry.answer.type, 'text');
  assert.equal(entry.answer.text, 'Mai bine varianta curată');
  assert.equal(entry.answer.fromUserId, 42);
  assert.ok(entry.answer.messageId > 0, 'id-ul mesajului din store, pentru cursorul agentului');

  // Mesajul-întrebare marchează ✅ (fără să redăm conținutul userului).
  assert.equal(ctx.edits.length, 1);
  assert.equal(ctx.edits[0].messageId, 77);
  assert.match(ctx.edits[0].text, /✅ Răspuns primit\.$/);
  assert.deepEqual(ctx.edits[0].opts.reply_markup, { inline_keyboard: [] });

  // Răspunsul e și în store-ul de mesaje, adresat agentului 3 (rutarea pe reply).
  const list = messages.list({ chatId: -100123 });
  assert.equal(list.length, 1);
  assert.equal(list[0].text, 'Mai bine varianta curată');
});

test('storeIncomingMessage: reply la o comandă nu rezolvă întrebarea', async () => {
  const messages = createMessageStore();
  const { questions, qid } = seededQuestions();
  const { db } = depsWith({
    async countEnabledAgentsInChat() { return 1; },
  });

  const ctx = {
    msg: { text: '/start', reply_to_message: { message_id: 77 } },
    chat: { id: -100123, type: 'supergroup' },
    from: { id: 42 },
    api: { async editMessageText() { throw new Error('nu trebuie apelat'); } },
  };
  const stored = await storeIncomingMessage(ctx, { db, messages, routes: null, questions });
  assert.equal(stored, false, 'comenzile nu se stochează');
  assert.equal(questions.get(qid).status, 'pending');
});