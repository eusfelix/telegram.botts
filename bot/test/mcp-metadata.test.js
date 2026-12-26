/**
 * Teste pentru metadatele tool-urilor MCP: fiecare tool are `title` clar,
 * descriere suficient de bogată (ca agentul să-l recunoască din listă),
 * `annotations` (hints) și serverul are `instructions` la initialize.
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
import { SERVER_INSTRUCTIONS } from '../src/mcp/server.js';

function fakeServer() {
  const tools = {};
  return {
    tools,
    registerTool(name, def) {
      tools[name] = def;
    },
  };
}

const AGENT = { agent_id: 1, agent_name: 'Test', user_id: 1, chat_id: 1 };

const REGISTRARS = {
  send_message: registerSendMessage,
  send_photo: registerSendPhoto,
  send_document: registerSendDocument,
  get_messages: registerGetMessages,
  wait_for_reply: registerWaitForReply,
  ask_question: registerAskQuestion,
  wait_for_answer: registerWaitForAnswer,
  get_me: registerGetMe,
};

const READ_ONLY = new Set(['get_messages', 'wait_for_reply', 'wait_for_answer', 'get_me']);

function registerAll() {
  const server = fakeServer();
  const deps = {
    telegram: {},
    messages: {},
    questions: {},
    routes: {},
    agent: AGENT,
    pollMs: 1,
  };
  for (const register of Object.values(REGISTRARS)) register(server, deps);
  return server.tools;
}

test('fiecare tool MCP are title, descriere bogată și annotations', () => {
  const tools = registerAll();
  assert.deepEqual(Object.keys(tools).sort(), Object.keys(REGISTRARS).sort());

  for (const [name, def] of Object.entries(tools)) {
    assert.equal(typeof def.title, 'string', `${name}: title`);
    assert.ok(def.title.trim().length >= 8, `${name}: title prea scurt`);
    assert.equal(typeof def.description, 'string', `${name}: description`);
    assert.ok(
      def.description.length >= 80,
      `${name}: descrierea e prea scurtă (${def.description.length} chars)`
    );
    assert.match(def.description, /Telegram/, `${name}: descrierea menționează Telegram`);
    assert.ok(def.annotations && typeof def.annotations === 'object', `${name}: annotations`);
    for (const key of ['readOnlyHint', 'destructiveHint', 'idempotentHint', 'openWorldHint']) {
      assert.equal(typeof def.annotations[key], 'boolean', `${name}: annotations.${key}`);
    }
    assert.equal(
      def.annotations.readOnlyHint,
      READ_ONLY.has(name),
      `${name}: readOnlyHint corect`
    );
    assert.equal(def.annotations.destructiveHint, false, `${name}: nu e destructiv`);
  }
});

test('descrierile trimit clar către tool-ul potrivit', () => {
  const tools = registerAll();
  assert.match(tools.send_message.description, /chat where this agent was created/i);
  assert.match(tools.send_message.description, /wait_for_reply/);
  assert.match(tools.wait_for_reply.description, /Block until/i);
  assert.match(tools.wait_for_reply.description, /get_messages/);
  assert.match(tools.ask_question.description, /button/i);
  assert.match(tools.ask_question.description, /wait_for_answer/);
  assert.match(tools.wait_for_answer.description, /ask_question/);
  assert.match(tools.get_messages.description, /without blocking/i);
  assert.match(tools.send_photo.description, /send_document/);
  assert.match(tools.send_document.description, /send_photo/);
});

test('tool-urile de input menționează ascunderea din listă când /replies e oprit', () => {
  const tools = registerAll();
  for (const name of ['get_messages', 'wait_for_reply', 'ask_question', 'wait_for_answer']) {
    assert.match(
      tools[name].description,
      /hidden from the list/i,
      `${name}: descrierea explică că tool-ul e ascuns la /replies off`
    );
  }
});

test('serverul MCP are instructions la nivel de server', () => {
  assert.equal(typeof SERVER_INSTRUCTIONS, 'string');
  assert.ok(SERVER_INSTRUCTIONS.length >= 200);
  for (const needle of [
    'send_message',
    'wait_for_reply',
    'ask_question',
    'wait_for_answer',
    'get_messages',
    '/replies off',
    'removed from the tool list',
    '/replies on',
  ]) {
    assert.ok(SERVER_INSTRUCTIONS.includes(needle), `instructions menționează ${needle}`);
  }
});
