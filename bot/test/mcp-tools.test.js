/**
 * Teste pentru tool-urile MCP după modelul „agent → chat”:
 * fiecare agent trimite/citește doar chatul în care a fost creat (agent.chat_id);
 * nu mai există parametrul `chat` și nici tool-ul `list_chats`.
 * Mesajele primite sunt efemere (memorie, max 10 min), nu în DB.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { registerSendMessage } from '../src/mcp/tools/send-message.js';
import { registerSendPhoto } from '../src/mcp/tools/send-photo.js';
import { registerSendDocument } from '../src/mcp/tools/send-document.js';
import { registerGetMessages } from '../src/mcp/tools/get-messages.js';
import { registerWaitForReply } from '../src/mcp/tools/wait-for-reply.js';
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

/** Conținutul JSON al unui răspuns de tool. */
function parse(result) {
  return JSON.parse(result.content[0].text);
}

test('send_message trimite către chatul agentului, fără parametrul chat', async () => {
  const server = fakeServer();
  const telegram = fakeTelegram();
  const routeCalls = [];
  const routes = { register(args) { routeCalls.push(args); } };
  registerSendMessage(server, { messages: {}, telegram, agent: AGENT, routes });

  const { def, handler } = server.tools.send_message;
  assert.equal(def.inputSchema.chat, undefined, 'nu mai există parametrul chat');
  const res = await handler({ text: 'salut', parse_mode: 'HTML' }, { sessionId: 'sess-1' });

  assert.deepEqual(telegram.calls, [
    ['sendMessage', { chatId: -100123, text: 'salut', parseMode: 'HTML' }],
  ]);
  assert.deepEqual(parse(res), { agent: 'Claude', chat_id: -100123, message_id: 77 });
  assert.deepEqual(routeCalls, [
    { chatId: -100123, messageId: 77, agentId: 3, agentName: 'Claude', sessionId: 'sess-1' },
  ]);
});

test('send_photo trimite către chatul agentului (URL https), fără parametrul chat', async () => {
  const server = fakeServer();
  const telegram = fakeTelegram();
  const routeCalls = [];
  const routes = { register(args) { routeCalls.push(args); } };
  registerSendPhoto(server, { messages: {}, telegram, agent: AGENT, routes });

  const { def, handler } = server.tools.send_photo;
  assert.equal(def.inputSchema.chat, undefined);
  const res = await handler(
    { photo: 'https://example.test/x.jpg', caption: 'poza' },
    { sessionId: 'sess-2' }
  );

  assert.deepEqual(telegram.calls, [
    [
      'sendPhoto',
      { chatId: -100123, photo: 'https://example.test/x.jpg', caption: 'poza', parseMode: undefined },
    ],
  ]);
  assert.deepEqual(parse(res), { agent: 'Claude', chat_id: -100123, message_id: 78 });
  assert.deepEqual(routeCalls, [
    { chatId: -100123, messageId: 78, agentId: 3, agentName: 'Claude', sessionId: 'sess-2' },
  ]);
});

test('send_document trimite către chatul agentului (URL https), fără parametrul chat', async () => {
  const server = fakeServer();
  const telegram = fakeTelegram();
  const routeCalls = [];
  const routes = { register(args) { routeCalls.push(args); } };
  registerSendDocument(server, { messages: {}, telegram, agent: AGENT, routes });

  const { def, handler } = server.tools.send_document;
  assert.equal(def.inputSchema.chat, undefined);
  const res = await handler(
    { document: 'https://example.test/doc.pdf', caption: 'doc' },
    { sessionId: 'sess-3' }
  );

  assert.deepEqual(telegram.calls, [
    [
      'sendDocument',
      { chatId: -100123, document: 'https://example.test/doc.pdf', caption: 'doc' },
    ],
  ]);
  assert.deepEqual(parse(res), { agent: 'Claude', chat_id: -100123, message_id: 79 });
  assert.deepEqual(routeCalls, [
    { chatId: -100123, messageId: 79, agentId: 3, agentName: 'Claude', sessionId: 'sess-3' },
  ]);
});

test('trimiterile reușite incrementează contorul agregat „dus" (out); eșecul nu', async () => {
  const counts = [];
  const db = {
    async recordRelayedMessage(direction) {
      counts.push(direction);
      return true;
    },
  };
  const routes = { register() {} };
  const telegram = fakeTelegram();
  const server = fakeServer();
  registerSendMessage(server, { messages: {}, telegram, agent: AGENT, routes, db });
  registerSendPhoto(server, { messages: {}, telegram, agent: AGENT, routes, db });
  registerSendDocument(server, { messages: {}, telegram, agent: AGENT, routes, db });

  await server.tools.send_message.handler({ text: 'x' });
  await server.tools.send_photo.handler({ photo: 'https://example.test/x.jpg' });
  await server.tools.send_document.handler({ document: 'https://example.test/x.pdf' });
  assert.deepEqual(counts, ['out', 'out', 'out']);
  assert.equal(telegram.calls.length, 3);

  // Eroare Telegram → mesajul nu a plecat, contorul nu se mișcă.
  const failing = {
    async sendMessage() {
      throw new Error('boom');
    },
  };
  const server2 = fakeServer();
  registerSendMessage(server2, { messages: {}, telegram: failing, agent: AGENT, routes, db });
  const res = await server2.tools.send_message.handler({ text: 'x' });
  assert.equal(res.isError, true);
  assert.deepEqual(counts, ['out', 'out', 'out']);
});

test('contorul „dus" best-effort: eroarea din DB nu strică trimiterea', async () => {
  const telegram = fakeTelegram();
  const routes = { register() {} };
  const db = {
    async recordRelayedMessage() {
      throw new Error('counter down');
    },
  };
  const server = fakeServer();
  registerSendMessage(server, { messages: {}, telegram, agent: AGENT, routes, db });
  const res = await server.tools.send_message.handler({ text: 'salut' });
  assert.equal(res.isError, undefined);
  assert.deepEqual(parse(res), { agent: 'Claude', chat_id: -100123, message_id: 77 });
});

test('get_messages citește doar din chatul agentului din store-ul efemer (memorie)', async () => {
  const server = fakeServer();
  const calls = [];
  const cursorCalls = [];
  const messages = {
    list(args) {
      calls.push(args);
      return [
        {
          id: 9,
          chat_id: -100123,
          from_user_id: 42,
          text: 'salut',
          content_type: 'text',
          received_at: '2026-01-01T10:00:00.000Z',
        },
      ];
    },
    markCursor(key, id) {
      cursorCalls.push([key, id]);
    },
  };
  registerGetMessages(server, { messages, agent: AGENT });
  const res = await server.tools.get_messages.handler({ limit: 10, before_id: 20 });

  assert.deepEqual(calls, [{ chatId: -100123, limit: 10, beforeId: 20 }]);
  assert.deepEqual(cursorCalls, [], 'pagina veche (before_id) nu mișcă cursorul');
  assert.deepEqual(parse(res), [
    {
      id: 9,
      chat_id: -100123,
      from_user_id: 42,
      text: 'salut',
      content_type: 'text',
      received_at: '2026-01-01T10:00:00.000Z',
    },
  ]);

  // Citirea recentă (fără before_id) marchează mesajele ca văzute.
  await server.tools.get_messages.handler({ limit: 10 });
  assert.deepEqual(cursorCalls, [['agent:3', 9]]);
  assert.match(server.tools.get_messages.def.description, /ephemeral|memory/i);
});

test('agent fără destinație → eroare clară la trimitere/citire, fără apeluri Telegram', async () => {
  const legacy = { ...AGENT, chat_id: null };
  const telegram = fakeTelegram();
  const messages = {
    list() {
      throw new Error('nu trebuia apelat');
    },
    maxId() {
      throw new Error('nu trebuia apelat');
    },
  };

  for (const [register, args] of [
    [registerSendMessage, { text: 'x' }],
    [registerSendPhoto, { photo: 'https://example.test/x.jpg' }],
    [registerSendDocument, { document: 'https://example.test/x.pdf' }],
    [registerGetMessages, {}],
    [registerWaitForReply, { timeout_seconds: 1 }],
  ]) {
    const server = fakeServer();
    register(server, { messages, telegram, agent: legacy });
    const tool = Object.values(server.tools)[0];
    const res = await tool.handler(args);
    assert.equal(res.isError, true);
    assert.equal(res.content[0].text, NO_DESTINATION_ERROR);
  }
  assert.equal(telegram.calls.length, 0);
});

test('wait_for_reply: fără after_id pornește de la cursorul agentului, apoi îl avansează', async () => {
  const calls = [];
  let poll = 0;
  let cursor = 100;
  const messages = {
    getCursor(key) {
      calls.push(['getCursor', key]);
      return cursor;
    },
    markCursor(key, id) {
      calls.push(['markCursor', key, id]);
      cursor = id;
    },
    maxId() {
      throw new Error('nu trebuia apelat când există cursor');
    },
    listSince(args) {
      calls.push(['listSince', args]);
      poll += 1;
      if (poll < 2) return [];
      return [
        {
          id: 101,
          chat_id: -100123,
          from_user_id: 42,
          text: 'Da, continuă',
          content_type: 'text',
          received_at: '2026-01-01T10:05:00.000Z',
        },
      ];
    },
  };
  const server = fakeServer();
  registerWaitForReply(server, { messages, agent: AGENT, pollMs: 5 });
  const res = await server.tools.wait_for_reply.handler(
    { timeout_seconds: 5 },
    { sessionId: 'sess-9' }
  );

  assert.deepEqual(calls[0], ['getCursor', 'agent:3']);
  assert.deepEqual(calls[1], [
    'listSince',
    { chatId: -100123, afterId: 100, limit: 20, agentId: 3, sessionId: 'sess-9' },
  ]);
  assert.deepEqual(calls[2], [
    'listSince',
    { chatId: -100123, afterId: 100, limit: 20, agentId: 3, sessionId: 'sess-9' },
  ]);
  assert.deepEqual(calls[3], ['markCursor', 'agent:3', 101]);
  const body = parse(res);
  assert.equal(body.replied, true);
  assert.equal(body.timed_out, false);
  assert.equal(body.last_id, 101);
  assert.equal(body.messages[0].text, 'Da, continuă');
});

test('wait_for_reply: mesajele sosite între apeluri sunt livrate imediat (nu se sare peste ele)', async () => {
  const messages = createMessageStore();
  const server = fakeServer();
  registerWaitForReply(server, { messages, agent: AGENT, pollMs: 5 });

  const first = messages.add({
    chatId: -100123,
    fromUserId: 42,
    text: 'prima întrebare',
    contentType: 'text',
  });
  const res1 = await server.tools.wait_for_reply.handler({ timeout_seconds: 1 });
  const b1 = parse(res1);
  assert.equal(b1.replied, true);
  assert.deepEqual(b1.messages.map((m) => m.text), ['prima întrebare']);
  assert.equal(b1.last_id, first.id);

  // Omul răspunde cât agentul compune răspunsul, ÎNAINTE de următorul wait.
  const second = messages.add({
    chatId: -100123,
    fromUserId: 42,
    text: 'a doua',
    contentType: 'text',
  });
  assert.ok(second.id > first.id);
  const b2 = parse(await server.tools.wait_for_reply.handler({ timeout_seconds: 1 }));
  assert.equal(b2.replied, true);
  assert.deepEqual(b2.messages.map((m) => m.text), ['a doua']);
  assert.equal(b2.last_id, second.id);

  // Deja livrate → nu se repetă; următorul apel așteaptă (și expiră).
  const b3 = parse(await server.tools.wait_for_reply.handler({ timeout_seconds: 1 }));
  assert.equal(b3.replied, false);
  assert.equal(b3.timed_out, true);
  assert.equal(b3.last_id, second.id);
});

test('wait_for_reply: reply-urile țintite ajung doar la agentul/sesiunea căreia îi aparțin', async () => {
  const messages = createMessageStore();
  const agentA = { ...AGENT, agent_id: 3 };
  const agentB = { ...AGENT, agent_id: 4, agent_name: 'Other' };
  const serverA = fakeServer();
  const serverB = fakeServer();
  const serverA2 = fakeServer();
  registerWaitForReply(serverA, { messages, agent: agentA, pollMs: 5 });
  registerWaitForReply(serverB, { messages, agent: agentB, pollMs: 5 });
  registerWaitForReply(serverA2, { messages, agent: agentA, pollMs: 5 });

  messages.add({
    chatId: -100123,
    fromUserId: 42,
    text: 'pentru A',
    contentType: 'text',
    replyToMessageId: 10,
    targetAgentId: 3,
    targetSessionId: 'sess-a',
    allowUntargeted: false,
  });
  messages.add({
    chatId: -100123,
    fromUserId: 42,
    text: 'pentru B',
    contentType: 'text',
    replyToMessageId: 11,
    targetAgentId: 4,
    targetSessionId: 'sess-b',
    allowUntargeted: false,
  });
  messages.add({
    chatId: -100123,
    fromUserId: 42,
    text: 'fără reply, chat cu mai mulți agenți',
    contentType: 'text',
    allowUntargeted: false,
  });

  const a = parse(
    await serverA.tools.wait_for_reply.handler({ timeout_seconds: 1 }, { sessionId: 'sess-a' })
  );
  assert.deepEqual(a.messages.map((m) => m.text), ['pentru A']);

  const b = parse(
    await serverB.tools.wait_for_reply.handler({ timeout_seconds: 1 }, { sessionId: 'sess-b' })
  );
  assert.deepEqual(b.messages.map((m) => m.text), ['pentru B']);

  // Altă sesiune cu același agent nu primește reply-ul adresat altei sesiuni
  // (mesajul rămas e mesajul fără reply, interzis la >1 agent) → timeout.
  const other = parse(
    await serverA2.tools.wait_for_reply.handler({ timeout_seconds: 1 }, { sessionId: 'sess-x' })
  );
  assert.equal(other.timed_out, true);
});

test('wait_for_reply: after_id explicit și timeout → timed_out cu last_id', async () => {
  const calls = [];
  const cursorCalls = [];
  const messages = {
    getCursor() {
      return 0;
    },
    markCursor(key, id) {
      cursorCalls.push([key, id]);
    },
    maxId() {
      throw new Error('nu trebuia apelat când after_id e dat');
    },
    listSince(args) {
      calls.push(args);
      return [];
    },
  };
  const server = fakeServer();
  registerWaitForReply(server, { messages, agent: AGENT, pollMs: 10 });
  const started = Date.now();
  const res = await server.tools.wait_for_reply.handler({ timeout_seconds: 1, after_id: 55 });
  const elapsed = Date.now() - started;

  assert.ok(elapsed >= 900, `a așteptat ~1s (a durat ${elapsed}ms)`);
  assert.equal(calls[0].afterId, 55);
  assert.deepEqual(cursorCalls, [['agent:3', 55]]);
  assert.ok(calls.length >= 2, 'a interogat repetat');
  const body = parse(res);
  assert.equal(body.replied, false);
  assert.equal(body.timed_out, true);
  assert.deepEqual(body.messages, []);
  assert.equal(body.last_id, 55);
});

test('wait_for_reply: fără destinație → eroare clară; after_id invalid → eroare', async () => {
  const server = fakeServer();
  registerWaitForReply(server, {
    messages: { maxId: () => 0, listSince: () => [] },
    agent: { ...AGENT, chat_id: null },
  });
  const noDest = await server.tools.wait_for_reply.handler({ timeout_seconds: 1 });
  assert.equal(noDest.isError, true);
  assert.equal(noDest.content[0].text, NO_DESTINATION_ERROR);

  const server2 = fakeServer();
  registerWaitForReply(server2, {
    messages: { maxId: () => 0, listSince: () => [] },
    agent: AGENT,
  });
  const bad = await server2.tools.wait_for_reply.handler({ timeout_seconds: 1, after_id: 'abc' });
  assert.equal(bad.isError, true);
  assert.match(bad.content[0].text, /Invalid after_id/);
});

test('get_messages și wait_for_reply întorc eroare când userul are /replies off', async () => {
  const db = {
    async isRepliesEnabled() {
      return false;
    },
  };
  const never = () => {
    throw new Error('nu trebuia apelat când /replies e oprit');
  };
  const getServer = fakeServer();
  registerGetMessages(getServer, { messages: { list: never }, agent: AGENT, db });
  const r1 = await getServer.tools.get_messages.handler({});
  assert.equal(r1.isError, true);
  assert.equal(r1.content[0].text, REPLIES_DISABLED_ERROR);

  const waitServer = fakeServer();
  registerWaitForReply(waitServer, {
    messages: { listSince: never },
    agent: AGENT,
    db,
    pollMs: 5,
  });
  const r2 = await waitServer.tools.wait_for_reply.handler({ timeout_seconds: 1 });
  assert.equal(r2.isError, true);
  assert.equal(r2.content[0].text, REPLIES_DISABLED_ERROR);
});

test('eroarea Telegram e întoarsă ca errorResult', async () => {
  const server = fakeServer();
  const telegram = {
    async sendMessage() {
      throw new Error('Telegram API error 403: bot was blocked by the user');
    },
  };
  registerSendMessage(server, { messages: {}, telegram, agent: AGENT });
  const res = await server.tools.send_message.handler({ text: 'x' });
  assert.equal(res.isError, true);
  assert.match(res.content[0].text, /blocked by the user/);
});
