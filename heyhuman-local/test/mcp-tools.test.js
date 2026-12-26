/**
 * Teste pentru tool-urile MCP în varianta single-user:
 * o singură destinație (state.chatId), fără agent/DB; mesajele sunt efemere.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { registerSendMessage } from '../src/mcp/tools/send-message.js';
import { registerSendPhoto } from '../src/mcp/tools/send-photo.js';
import { registerSendDocument } from '../src/mcp/tools/send-document.js';
import { registerGetMessages } from '../src/mcp/tools/get-messages.js';
import { registerWaitForReply } from '../src/mcp/tools/wait-for-reply.js';
import { registerAskQuestion } from '../src/mcp/tools/ask-question.js';
import { registerWaitForAnswer } from '../src/mcp/tools/wait-for-answer.js';
import { registerGetMe } from '../src/mcp/tools/get-me.js';
import { createMessageStore } from '../src/services/message-store.js';
import { createQuestionStore } from '../src/services/question-store.js';
import { NOT_CONFIGURED_ERROR, REPLIES_DISABLED_ERROR } from '../src/mcp/tools/shared.js';

function fakeServer() {
  const tools = {};
  return {
    tools,
    registerTool(name, def, handler) {
      tools[name] = { def, handler };
    },
  };
}

function fakeTelegram() {
  const calls = [];
  return {
    calls,
    async sendMessage(args) {
      calls.push(['sendMessage', args]);
      return { message_id: 77 };
    },
    async sendPhoto(args) {
      calls.push(['sendPhoto', args]);
      return { message_id: 78 };
    },
    async sendDocument(args) {
      calls.push(['sendDocument', args]);
      return { message_id: 79 };
    },
    async getMe() {
      return { id: 1, username: 'mybot', first_name: 'My Bot' };
    },
  };
}

function makeState({ chatId = 123, repliesEnabled = true, language = 'en' } = {}) {
  return { chatId, repliesEnabled, language };
}

function parse(result) {
  return JSON.parse(result.content[0].text);
}

// ── send_message ──────────────────────────────────────────────────────────────

test('send_message trimite către chat-ul ownerului și înregistrează ruta', async () => {
  const server = fakeServer();
  const telegram = fakeTelegram();
  const routeCalls = [];
  const routes = { register(args) { routeCalls.push(args); } };
  registerSendMessage(server, { telegram, state: makeState(), routes });

  const { def, handler } = server.tools.send_message;
  assert.equal(def.inputSchema.chat, undefined, 'nu există parametrul chat');
  const res = await handler({ text: 'salut', parse_mode: 'HTML' }, { sessionId: 'sess-1' });

  assert.deepEqual(telegram.calls, [
    ['sendMessage', { chatId: 123, text: 'salut', parseMode: 'HTML' }],
  ]);
  assert.deepEqual(parse(res), { chat_id: 123, message_id: 77 });
  assert.deepEqual(routeCalls, [{ chatId: 123, messageId: 77, sessionId: 'sess-1' }]);
});

test('send_message funcționează și cu /replies off (trimiterea e outbound)', async () => {
  const server = fakeServer();
  const telegram = fakeTelegram();
  registerSendMessage(server, { telegram, state: makeState({ repliesEnabled: false }), routes: { register() {} } });
  const res = await server.tools.send_message.handler({ text: 'x' });
  assert.equal(res.isError, undefined);
  assert.equal(telegram.calls.length, 1);
});

test('send_message fără destinație → NOT_CONFIGURED_ERROR, fără apeluri Telegram', async () => {
  const server = fakeServer();
  const telegram = fakeTelegram();
  registerSendMessage(server, { telegram, state: makeState({ chatId: null }), routes: { register() {} } });
  const res = await server.tools.send_message.handler({ text: 'x' });
  assert.equal(res.isError, true);
  assert.equal(res.content[0].text, NOT_CONFIGURED_ERROR);
  assert.equal(telegram.calls.length, 0);
});

// ── send_photo / send_document ───────────────────────────────────────────────

test('send_photo trimite URL https către owner', async () => {
  const server = fakeServer();
  const telegram = fakeTelegram();
  registerSendPhoto(server, { telegram, state: makeState(), routes: { register() {} } });
  const res = await server.tools.send_photo.handler(
    { photo: 'https://example.test/x.jpg', caption: 'poza' },
    { sessionId: 'sess-2' }
  );
  assert.deepEqual(telegram.calls, [
    ['sendPhoto', { chatId: 123, photo: 'https://example.test/x.jpg', caption: 'poza', parseMode: undefined }],
  ]);
  assert.deepEqual(parse(res), { chat_id: 123, message_id: 78 });
});

test('send_photo base64 devine obiect cu mime image/jpeg', async () => {
  const server = fakeServer();
  const telegram = fakeTelegram();
  // SendPhoto primește obiectul convertit; verifíchem că wrapper-ul prime base64 + fileName.
  const seen = [];
  const tg = { async sendPhoto(args) { seen.push(args); return { message_id: 5 }; } };
  // Replicăm conversia din tool: photo base64 → { base64, mimeType, fileName }.
  registerSendPhoto(server, { telegram: tg, state: makeState(), routes: { register() {} } });
  await server.tools.send_photo.handler({ photo: 'aGVsbG8=' });
  // Tool-ul converteste base64 în { base64, mimeType:'image/jpeg', fileName:'photo.jpg' }.
  assert.equal(seen[0].photo.mimeType, 'image/jpeg');
  assert.equal(seen[0].photo.fileName, 'photo.jpg');
});

test('send_document trimite URL https către owner', async () => {
  const server = fakeServer();
  const telegram = fakeTelegram();
  registerSendDocument(server, { telegram, state: makeState(), routes: { register() {} } });
  const res = await server.tools.send_document.handler(
    { document: 'https://example.test/doc.pdf' },
    { sessionId: 'sess-3' }
  );
  assert.deepEqual(telegram.calls, [
    ['sendDocument', { chatId: 123, document: 'https://example.test/doc.pdf', caption: undefined }],
  ]);
  assert.deepEqual(parse(res), { chat_id: 123, message_id: 79 });
});

// ── get_messages ──────────────────────────────────────────────────────────────

test('get_messages citește din store și marchează cursorul sesiunii', async () => {
  const messages = createMessageStore();
  messages.add({ chatId: 123, fromUserId: 42, text: 'salut', contentType: 'text' });
  const server = fakeServer();
  registerGetMessages(server, { messages, state: makeState() });

  const res = await server.tools.get_messages.handler({ limit: 10 }, { sessionId: 'sess-9' });
  const rows = parse(res);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].text, 'salut');
  assert.equal(rows[0].chat_id, 123);
  // Cursorul sesiunii a avansat la ultimul mesaj.
  assert.ok(messages.getCursor('session:sess-9') > 0);
});

test('get_messages cu /replies off → REPLIES_DISABLED_ERROR', async () => {
  const server = fakeServer();
  const never = () => { throw new Error('nu trebuia apelat'); };
  registerGetMessages(server, { messages: { list: never }, state: makeState({ repliesEnabled: false }) });
  const res = await server.tools.get_messages.handler({});
  assert.equal(res.isError, true);
  assert.equal(res.content[0].text, REPLIES_DISABLED_ERROR);
});

test('get_messages fără destinație → NOT_CONFIGURED_ERROR', async () => {
  const server = fakeServer();
  registerGetMessages(server, { messages: { list: () => [] }, state: makeState({ chatId: null }) });
  const res = await server.tools.get_messages.handler({});
  assert.equal(res.isError, true);
  assert.equal(res.content[0].text, NOT_CONFIGURED_ERROR);
});

// ── wait_for_reply ────────────────────────────────────────────────────────────

test('wait_for_reply livrează mesajele nou sosite și avansează cursorul', async () => {
  const messages = createMessageStore();
  const server = fakeServer();
  registerWaitForReply(server, { messages, state: makeState(), pollMs: 5 });

  const first = messages.add({ chatId: 123, fromUserId: 42, text: 'prima', contentType: 'text' });
  const res = await server.tools.wait_for_reply.handler({ timeout_seconds: 1 }, { sessionId: 'sess-a' });
  const body = parse(res);
  assert.equal(body.replied, true);
  assert.equal(body.timed_out, false);
  assert.deepEqual(body.messages.map((m) => m.text), ['prima']);
  assert.equal(body.last_id, first.id);

  // Deja livrate → următorul apel expiră (nu se repetă).
  const body2 = parse(await server.tools.wait_for_reply.handler({ timeout_seconds: 1 }, { sessionId: 'sess-a' }));
  assert.equal(body2.replied, false);
  assert.equal(body2.timed_out, true);
});

test('wait_for_reply cu /replies off → REPLIES_DISABLED_ERROR', async () => {
  const server = fakeServer();
  registerWaitForReply(server, {
    messages: { listSince: () => [] },
    state: makeState({ repliesEnabled: false }),
    pollMs: 5,
  });
  const res = await server.tools.wait_for_reply.handler({ timeout_seconds: 1 });
  assert.equal(res.isError, true);
  assert.equal(res.content[0].text, REPLIES_DISABLED_ERROR);
});

test('wait_for_reply fără destinație → NOT_CONFIGURED_ERROR', async () => {
  const server = fakeServer();
  registerWaitForReply(server, { messages: { listSince: () => [] }, state: makeState({ chatId: null }) });
  const res = await server.tools.wait_for_reply.handler({ timeout_seconds: 1 });
  assert.equal(res.isError, true);
  assert.equal(res.content[0].text, NOT_CONFIGURED_ERROR);
});

test('wait_for_reply: reply-urile țintite ajung doar la sesiunea țintă', async () => {
  const messages = createMessageStore();
  const serverA = fakeServer();
  const serverB = fakeServer();
  registerWaitForReply(serverA, { messages, state: makeState(), pollMs: 5 });
  registerWaitForReply(serverB, { messages, state: makeState(), pollMs: 5 });

  messages.add({ chatId: 123, text: 'pt A', targetSessionId: 'sess-a' });
  messages.add({ chatId: 123, text: 'pt B', targetSessionId: 'sess-b' });

  const a = parse(await serverA.tools.wait_for_reply.handler({ timeout_seconds: 1 }, { sessionId: 'sess-a' }));
  assert.deepEqual(a.messages.map((m) => m.text), ['pt A']);
  const b = parse(await serverB.tools.wait_for_reply.handler({ timeout_seconds: 1 }, { sessionId: 'sess-b' }));
  assert.deepEqual(b.messages.map((m) => m.text), ['pt B']);
});

// ── ask_question ──────────────────────────────────────────────────────────────

test('ask_question: răspuns cu buton ajunge înapoi la agent', async () => {
  const questions = {
    create() { return 'qid1'; },
    attachMessage() { return true; },
    get(qid) {
      if (qid !== 'qid1') return null;
      return {
        qid: 'qid1', chatId: 123, sessionId: 'sess-1', options: ['Da', 'Nu'],
        text: 'quest?', messageId: 55, status: 'answered',
        answer: { type: 'option', index: 0, option: 'Da', fromUserId: 42 },
      };
    },
    remove() { return true; },
  };
  const telegram = fakeTelegram();
  const server = fakeServer();
  registerAskQuestion(server, { telegram, questions, messages: { markCursor() {} }, routes: { register() {} }, state: makeState(), pollMs: 5 });

  const res = await server.tools.ask_question.handler(
    { question: 'quest?', options: ['Da', 'Nu'] },
    { sessionId: 'sess-1' }
  );
  const body = parse(res);
  assert.equal(body.answered, true);
  assert.equal(body.question_id, 'qid1');
  assert.deepEqual(body.answer, { type: 'option', index: 0, option: 'Da', from_user_id: 42 });
});

test('ask_question: timeout → întrebarea rămâne activă (nu expired)', async () => {
  const questions = createQuestionStore({ ttlMs: 60_000 });
  const telegram = fakeTelegram();
  const server = fakeServer();
  registerAskQuestion(server, {
    telegram, questions, messages: { markCursor() {} }, routes: { register() {} },
    state: makeState(), pollMs: 5,
  });

  const res = await server.tools.ask_question.handler(
    { question: 'ce faci?', timeout_seconds: 1 },
    { sessionId: 'sess-1' }
  );
  const body = parse(res);
  assert.equal(body.answered, false);
  assert.equal(body.timed_out, true);
  assert.equal(body.expired, false);
  // Întrebarea e încă în store (poate fi așteptată cu wait_for_answer).
  assert.equal(questions.size(), 1);
  // Mesajul cu butoane a fost trimis.
  assert.equal(telegram.calls.length, 1);
  assert.equal(telegram.calls[0][0], 'sendMessage');
});

test('ask_question cu /replies off → REPLIES_DISABLED_ERROR', async () => {
  const server = fakeServer();
  registerAskQuestion(server, {
    telegram: fakeTelegram(), questions: createQuestionStore(), messages: {}, routes: { register() {} },
    state: makeState({ repliesEnabled: false }), pollMs: 5,
  });
  const res = await server.tools.ask_question.handler({ question: 'x' });
  assert.equal(res.isError, true);
  assert.equal(res.content[0].text, REPLIES_DISABLED_ERROR);
});

// ── wait_for_answer ───────────────────────────────────────────────────────────

test('wait_for_answer livrează răspunsul o singură dată', async () => {
  const questions = createQuestionStore();
  const qid = questions.create({ chatId: 123, options: ['Da', 'Nu'], text: '?' });
  questions.resolve({ qid, answer: { type: 'option', index: 1, option: 'Nu', fromUserId: 42 } });

  const server = fakeServer();
  registerWaitForAnswer(server, { questions, state: makeState(), pollMs: 5 });
  const res = await server.tools.wait_for_answer.handler({ question_id: qid });
  const body = parse(res);
  assert.equal(body.answered, true);
  assert.deepEqual(body.answer, { type: 'option', index: 1, option: 'Nu', from_user_id: 42 });

  // A doua apelare → expired (răspunsul deja livrat, întrebarea retrasă).
  const body2 = parse(await server.tools.wait_for_answer.handler({ question_id: qid }));
  assert.equal(body2.answered, false);
  assert.equal(body2.expired, true);
});

test('wait_for_answer pe qid inexistent → expired', async () => {
  const server = fakeServer();
  registerWaitForAnswer(server, { questions: createQuestionStore(), state: makeState(), pollMs: 5 });
  const res = await server.tools.wait_for_answer.handler({ question_id: 'blah' });
  const body = parse(res);
  assert.equal(body.expired, true);
  assert.equal(body.answered, false);
});

// ── get_me ────────────────────────────────────────────────────────────────────

test('get_me întoarce informații despre bot', async () => {
  const server = fakeServer();
  registerGetMe(server, { telegram: fakeTelegram() });
  const res = await server.tools.get_me.handler({});
  assert.deepEqual(parse(res), { id: 1, username: 'mybot', first_name: 'My Bot' });
});