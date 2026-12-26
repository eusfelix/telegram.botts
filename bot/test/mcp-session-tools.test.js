/**
 * Teste pentru ascunderea tool-urilor de INPUT (get_messages, wait_for_reply,
 * ask_question, wait_for_answer) când utilizatorul are /replies off:
 * - la crearea sesiunii, dacă replies_enabled = 0, tool-urile de input lipsesc
 *   din tools/list (cele de output rămân vizibile);
 * - REPLIES_CHANGED (emits de handler-ul /replies) le arată/ascunde live în
 *   sesiunile userului țintă (sesiunile altor useri nu sunt afectate);
 * - un apel pe tool-ul dezactivat (client cu listă cache-ată) întoarce isError;
 * - funcțiile de register returnează handle-ul SDK cu enable()/disable().
 *
 * Enforcement-ul real (REPLIES_DISABLED_ERROR la apel + mesaje netreținute)
 * e acoperit în mcp-tools.test.js / ask-question.test.js / message-store.test.js
 * și rămâne neatinș de aceste schimbări.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';

import { createMcpServer, SERVER_INSTRUCTIONS } from '../src/mcp/server.js';
import { createMessageStore } from '../src/services/message-store.js';
import { createReplyRouter } from '../src/services/reply-router.js';
import { createQuestionStore } from '../src/services/question-store.js';
import { createEventBus, REPLIES_CHANGED } from '../src/lib/events.js';
import { registerWaitForReply } from '../src/mcp/tools/wait-for-reply.js';

const noopLogger = { info() {}, warn() {}, error() {}, debug() {} };

const INBOUND = ['get_messages', 'wait_for_reply', 'ask_question', 'wait_for_answer'];
const ALWAYS_VISIBLE = ['send_message', 'send_photo', 'send_document', 'get_me'];

const AGENT_ROW = {
  agent_id: 1,
  agent_name: 'Test',
  user_id: 5,
  language: 'ro',
  chat_id: -100123,
  chat_type: 'group',
  chat_title: 'Team',
};

/** DB fake: cheia → agent; replies_enabled per user (implicit pornit). */
function fakeDb({ agentsByKey = { 'key-5': AGENT_ROW }, replies = {} } = {}) {
  return {
    async findAgentByKey(apiKey) {
      const agent = agentsByKey[apiKey];
      return agent ? { ...agent } : null;
    },
    async touchAgent() {
      return true;
    },
    async isRepliesEnabled(userId) {
      return replies[userId] !== false;
    },
    async health() {
      return { connected: true, missing: [], tablesPresent: [], tablesExpected: [] };
    },
  };
}

async function startServer(db, events) {
  const srv = createMcpServer({
    db,
    config: { botToken: 'x', serveStatic: false, port: 0, defaultLanguage: 'en', mcpUrl: 'u' },
    logger: noopLogger,
    runtime: {},
    messages: createMessageStore(),
    routes: createReplyRouter(),
    questions: createQuestionStore(),
    events,
  });
  const httpServer = await srv.start(0);
  return { httpServer, port: httpServer.address().port };
}

async function connectClient(port, key = 'key-5') {
  const client = new Client({ name: 'test-client', version: '1.0.0' });
  const transport = new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}/mcp`), {
    requestInit: { headers: { Authorization: `Bearer ${key}` } },
  });
  await client.connect(transport);
  return client;
}

async function toolNames(client) {
  const { tools } = await client.listTools();
  return tools.map((t) => t.name);
}

test('/replies off la crearea sesiunii → tool-urile de input lipsesc din tools/list', async () => {
  const events = createEventBus();
  const { httpServer, port } = await startServer(
    fakeDb({ replies: { 5: false } }),
    events
  );
  const client = await connectClient(port);
  try {
    const names = await toolNames(client);
    for (const name of INBOUND) {
      assert.ok(!names.includes(name), `${name} trebuie ascuns când /replies e oprit`);
    }
    for (const name of ALWAYS_VISIBLE) {
      assert.ok(names.includes(name), `${name} rămâne vizibil (trimiterea nu e blocată de /replies off)`);
    }
  } finally {
    await client.close();
    httpServer.close();
  }
});

test('/replies on la crearea sesiunii → toate tool-urile sunt în listă', async () => {
  const events = createEventBus();
  const { httpServer, port } = await startServer(fakeDb(), events);
  const client = await connectClient(port);
  try {
    const names = await toolNames(client);
    for (const name of [...INBOUND, ...ALWAYS_VISIBLE]) {
      assert.ok(names.includes(name), `${name}`);
    }
  } finally {
    await client.close();
    httpServer.close();
  }
});

test('REPLIES_CHANGED ascunde/arată tool-urile de input live, doar pentru userul țintă', async () => {
  const events = createEventBus();
  const agentsByKey = {
    'key-5': AGENT_ROW,
    'key-6': { ...AGENT_ROW, agent_id: 2, agent_name: 'Other', user_id: 6 },
  };
  const { httpServer, port } = await startServer(fakeDb({ agentsByKey }), events);
  const client5 = await connectClient(port, 'key-5');
  const client6 = await connectClient(port, 'key-6');
  try {
    // Ambele pornesc cu replies on → listă completă.
    for (const c of [client5, client6]) {
      const names = await toolNames(c);
      for (const name of INBOUND) assert.ok(names.includes(name));
    }

    events.emit(REPLIES_CHANGED, { userId: 6, enabled: false });

    const names5 = await toolNames(client5);
    for (const name of INBOUND) {
      assert.ok(names5.includes(name), `userul 5 nu e afectat de evenimentul userului 6 (${name})`);
    }
    const names6 = await toolNames(client6);
    for (const name of INBOUND) {
      assert.ok(!names6.includes(name), `${name} ascuns pentru userul 6`);
    }

    events.emit(REPLIES_CHANGED, { userId: 6, enabled: true });
    const names6b = await toolNames(client6);
    for (const name of INBOUND) assert.ok(names6b.includes(name), `${name} reapare la /replies on`);
  } finally {
    await client5.close();
    await client6.close();
    httpServer.close();
  }
});

test('apel pe tool-ul de input dezactivat întoarce isError (clientul cu listă cache-ată nu-l mai poate folosi)', async () => {
  const events = createEventBus();
  const { httpServer, port } = await startServer(fakeDb({ replies: { 5: false } }), events);
  const client = await connectClient(port);
  try {
    // SDK-ul client conversă eroarea serverului („Tool ... disabled") într-un
    // rezultat isError — apelul nu livrează niciodată date.
    const res = await client.callTool({ name: 'wait_for_reply', arguments: { timeout_seconds: 1 } });
    assert.equal(res.isError, true);
    assert.match(res.content[0].text, /disabled/i);
  } finally {
    await client.close();
    httpServer.close();
  }
});

test('instrucțiunile serverului menționează ascunderea tool-urilor la /replies off', () => {
  assert.match(SERVER_INSTRUCTIONS, /removed from the tool list/);
  assert.match(SERVER_INSTRUCTIONS, /\/replies on/);
});

test('registerWaitForReply returnează handle-ul SDK cu enable()/disable()', async () => {
  const server = new McpServer({ name: 'test', version: '0.0.0' });
  const handle = registerWaitForReply(server, {
    messages: { listSince: () => [], getCursor: () => 0, markCursor: () => {} },
    agent: AGENT_ROW,
    pollMs: 1,
  });
  assert.equal(typeof handle?.disable, 'function');
  assert.equal(typeof handle?.enable, 'function');
  // Fără client conectat: disable/enable nu aruncă (notificarea listChanged e no-op).
  handle.disable();
  handle.enable();
});
