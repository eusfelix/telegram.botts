/**
 * Teste pentru tool-urile MCP `ask_question` + `wait_for_answer`:
 * întrebarea pleacă pe Telegram cu butoane inline, răspunsul (buton sau text)
 * revine agentului o singură dată; după timeout întrebarea rămâne activă și
 * wait_for_answer o preia fără să piardă răspunsurile sosite între apeluri.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { registerAskQuestion } from '../src/mcp/tools/ask-question.js';
import { registerWaitForAnswer } from '../src/mcp/tools/wait-for-answer.js';
import { createQuestionStore } from '../src/services/question-store.js';
import { createMessageStore } from '../src/services/message-store.js';
import { NO_DESTINATION_ERROR, REPLIES_DISABLED_ERROR } from '../src/mcp/tools/shared.js';

function fakeServer() {
  const tools = {};
  return {
    tools,
    registerTool(name, def, handler) {
      tools[name] = { def, handler };
    },
  };
}

function fakeTelegram(calls, result = { message_id: 77 }) {
  return {
    async sendMessage(args) {
      calls.push(args);
      return result;
    },
  };
}

const AGENT = {
  agent_id: 3,
  agent_name: 'Claude',
  user_id: 5,
  language: 'ro',
  chat_id: -100123,
  chat_type: 'group',
  chat_title: 'Team',
};

function parse(result) {
  return JSON.parse(result.content[0].text);
}

/** Așteaptă (cu polling scurt) ca predicate să devină adevărat. */
async function until(predicate, timeoutMs = 3000) {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) throw new Error('until: depășit timeout-ul');
    await new Promise((r) => setTimeout(r, 5));
  }
}

function askDeps(questions, overrides = {}) {
  const calls = [];
  const routeCalls = [];
  const server = fakeServer();
  registerAskQuestion(server, {
    telegram: fakeTelegram(calls),
    questions,
    messages: { markCursor() {} },
    routes: { register(args) { routeCalls.push(args); } },
    agent: AGENT,
    pollMs: 5,
    ...overrides,
  });
  return { server, calls, routeCalls };
}

test('ask_question: trimite întrebarea cu butoane inline și primește răspunsul apăsat', async () => {
  const questions = createQuestionStore({ randomId: () => 'abcd1234' });
  const { server, calls, routeCalls } = askDeps(questions);

  const pending = server.tools.ask_question.handler(
    { question: 'Vrei varianta A sau B?', options: ['A', 'B'], timeout_seconds: 5 },
    { sessionId: 'sess-1' }
  );
  await until(() => questions.size() === 1);

  // Mesajul are tastatura inline cu câte un buton pe rând și callback_data compact.
  assert.equal(calls.length, 1);
  const sent = calls[0];
  assert.equal(sent.chatId, -100123);
  assert.match(sent.text, /Vrei varianta A sau B\?/);
  assert.match(sent.text, /Sau răspunde liber la acest mesaj\./, 'indiciu de răspuns liber în limba agentului');
  assert.equal(sent.replyMarkup.inline_keyboard.length, 2);
  assert.equal(sent.replyMarkup.inline_keyboard[0][0].text, 'A');
  assert.equal(sent.replyMarkup.inline_keyboard[1][0].callback_data, 'tq:abcd1234:1');

  // Mesajul devine țintă de reply (rutare), ca la send_message.
  assert.deepEqual(routeCalls, [
    { chatId: -100123, messageId: 77, agentId: 3, agentName: 'Claude', sessionId: 'sess-1' },
  ]);

  // Userul apasă butonul „B" → ask_question îl livrează agentului și retrage întrebarea.
  questions.resolve({
    qid: 'abcd1234',
    answer: { type: 'option', index: 1, option: 'B', fromUserId: 42 },
  });
  const body = parse(await pending);
  assert.equal(body.answered, true);
  assert.equal(body.timed_out, false);
  assert.equal(body.question_id, 'abcd1234');
  assert.equal(body.message_id, 77);
  assert.deepEqual(body.answer, { type: 'option', index: 1, option: 'B', from_user_id: 42 });
  assert.equal(questions.size(), 0, 'întrebarea e retrasă după livrare');
});

test('ask_question: fără opțiuni → fără butoane și fără indiciu de reply liber', async () => {
  const questions = createQuestionStore({ randomId: () => 'abcd1234' });
  const { server, calls } = askDeps(questions);

  const pending = server.tools.ask_question.handler(
    { question: 'CumMerge?', timeout_seconds: 1 },
    { sessionId: 'sess-1' }
  );
  await until(() => questions.size() === 1);
  assert.equal(calls[0].replyMarkup, undefined);
  assert.doesNotMatch(calls[0].text, /răspunde liber/i);

  const body = parse(await pending);
  assert.equal(body.timed_out, true, 'la 1s fără răspuns → timed_out');
  assert.equal(body.answered, false);
  assert.equal(body.question_id, 'abcd1234');
});

test('ask_question → timeout → wait_for_answer livrează răspunsul târziu, o singură dată', async () => {
  const questions = createQuestionStore({ randomId: () => 'abcd1234' });
  const { server, calls } = askDeps(questions);
  const waitServer = fakeServer();
  registerWaitForAnswer(waitServer, { questions, agent: AGENT, pollMs: 5 });

  const pending = server.tools.ask_question.handler(
    { question: 'A sau B?', options: ['A', 'B'], timeout_seconds: 1 },
    { sessionId: 'sess-1' }
  );
  const first = parse(await pending);
  assert.equal(first.timed_out, true);
  assert.equal(first.answered, false);
  assert.equal(calls.length, 1, 'mesajul cu butoane rămâne pe Telegram (netrimit altul)');

  // Userul răspunde după timeout, direct pe butoane.
  questions.resolve({
    qid: 'abcd1234',
    answer: { type: 'option', index: 0, option: 'A', fromUserId: 42 },
  });
  const second = parse(
    await waitServer.tools.wait_for_answer.handler(
      { question_id: 'abcd1234', timeout_seconds: 3 },
      { sessionId: 'sess-1' }
    )
  );
  assert.equal(second.answered, true);
  assert.deepEqual(second.answer, { type: 'option', index: 0, option: 'A', from_user_id: 42 });

  // A doua apelare → răspunsul deja a fost livrat (expired), nu se repetă.
  const third = parse(
    await waitServer.tools.wait_for_answer.handler({ question_id: 'abcd1234', timeout_seconds: 1 })
  );
  assert.equal(third.answered, false);
  assert.equal(third.expired, true);
});

test('ask_question: răspunsul prin reply-text revine agentului și avansează cursorul', async () => {
  const questions = createQuestionStore({ randomId: () => 'abcd1234' });
  const messages = createMessageStore();
  const cursorCalls = [];
  const { server } = askDeps(questions, {
    messages: {
      markCursor(key, id) {
        cursorCalls.push([key, id]);
        messages.markCursor(key, id);
      },
    },
  });

  const pending = server.tools.ask_question.handler(
    { question: 'A sau B?', options: ['A', 'B'], timeout_seconds: 5 },
    { sessionId: 'sess-1' }
  );
  await until(() => questions.size() === 1);

  // Userul dă reply cu text la mesajul-întrebare (message_id 77).
  questions.resolveByReply({
    chatId: -100123,
    replyToMessageId: 77,
    answer: {
      type: 'text',
      text: 'Mai bine varianta mea',
      contentType: 'text',
      fromUserId: 42,
      messageId: 555,
    },
  });
  const body = parse(await pending);
  assert.equal(body.answered, true);
  assert.deepEqual(body.answer, {
    type: 'text',
    text: 'Mai bine varianta mea',
    content_type: 'text',
    from_user_id: 42,
    message_id: 555,
  });
  // Cursorul agentului avansează: wait_for_reply nu livrează din nou acest reply.
  assert.deepEqual(cursorCalls, [['agent:3', 555]]);
});

test('ask_question: agent fără destinație → eroare clară, fără mesaje Telegram', async () => {
  const questions = createQuestionStore();
  const calls = [];
  const server = fakeServer();
  registerAskQuestion(server, {
    telegram: fakeTelegram(calls),
    questions,
    messages: {},
    agent: { ...AGENT, chat_id: null },
  });
  const res = await server.tools.ask_question.handler({ question: 'x', timeout_seconds: 1 });
  assert.equal(res.isError, true);
  assert.equal(res.content[0].text, NO_DESTINATION_ERROR);
  assert.equal(calls.length, 0);
  assert.equal(questions.size(), 0);
});

test('ask_question și wait_for_answer: /replies off → REPLIES_DISABLED_ERROR', async () => {
  const db = { async isRepliesEnabled() { return false; } };
  const questions = createQuestionStore();
  const calls = [];
  const server = fakeServer();
  registerAskQuestion(server, {
    telegram: fakeTelegram(calls),
    questions,
    messages: {},
    agent: AGENT,
    db,
  });
  const res = await server.tools.ask_question.handler({ question: 'x', timeout_seconds: 1 });
  assert.equal(res.isError, true);
  assert.equal(res.content[0].text, REPLIES_DISABLED_ERROR);
  assert.equal(calls.length, 0);

  const waitServer = fakeServer();
  registerWaitForAnswer(waitServer, { questions, agent: AGENT, db });
  const res2 = await waitServer.tools.wait_for_answer.handler({ question_id: 'abcd1234' });
  assert.equal(res2.isError, true);
  assert.equal(res2.content[0].text, REPLIES_DISABLED_ERROR);
});

test('ask_question: mesajul-întrebare trimis incrementează contorul „dus" (out)', async () => {
  const counts = [];
  const db = {
    async recordRelayedMessage(direction) {
      counts.push(direction);
      return true;
    },
  };
  const questions = createQuestionStore({ randomId: () => 'abcd1234' });
  const { server } = askDeps(questions, { db });

  const pending = server.tools.ask_question.handler(
    { question: 'A sau B?', options: ['A', 'B'], timeout_seconds: 5 },
    { sessionId: 'sess-1' }
  );
  await until(() => questions.size() === 1);
  assert.deepEqual(counts, ['out']);

  questions.resolve({
    qid: 'abcd1234',
    answer: { type: 'option', index: 0, option: 'A', fromUserId: 42 },
  });
  await pending;
  assert.deepEqual(counts, ['out'], 'răspunsul pe buton nu mai e mesaj dus');
});

test('ask_question: eșec de trimitere Telegram → eroare + întrebarea retrasă', async () => {
  const questions = createQuestionStore({ randomId: () => 'abcd1234' });
  const server = fakeServer();
  registerAskQuestion(server, {
    telegram: {
      async sendMessage() {
        throw new Error('Telegram API error 403: bot was blocked by the user');
      },
    },
    questions,
    messages: {},
    agent: AGENT,
  });
  const res = await server.tools.ask_question.handler({ question: 'x', timeout_seconds: 1 });
  assert.equal(res.isError, true);
  assert.match(res.content[0].text, /blocked by the user/);
  assert.equal(questions.size(), 0, 'nu rămâne întrebare fantomă în registry');
});

test('wait_for_answer: qid necunoscut sau al altui agent → expired', async () => {
  const questions = createQuestionStore({ randomId: () => 'abcd1234' });
  questions.create({ chatId: 999, agentId: 99, text: 'a altcuiva' });
  questions.attachMessage('abcd1234', 1);

  const server = fakeServer();
  registerWaitForAnswer(server, { questions, agent: AGENT, pollMs: 5 });

  const unknown = parse(
    await server.tools.wait_for_answer.handler({ question_id: 'deadbeef', timeout_seconds: 1 })
  );
  assert.equal(unknown.expired, true);
  assert.equal(unknown.answered, false);

  const altAgent = parse(
    await server.tools.wait_for_answer.handler({ question_id: 'abcd1234', timeout_seconds: 1 })
  );
  assert.equal(altAgent.expired, true, 'întrebarea altui agent nu e vizibilă');

  const invalid = await server.tools.wait_for_answer.handler({ question_id: '  ' });
  assert.equal(invalid.isError, true);
});