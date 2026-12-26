import test from 'node:test';
import assert from 'node:assert/strict';
import { createHttpServer } from '../src/mcp/http.js';

/**
 * Teste de integrare pentru serverul MCP http:.health, auth 401 și
 * handshake-ul MCP real (initialize) prin transportul SDK. Folosesc porturi
 * aleatoare (port 0) ca să nu intru în conflict.
 */

const logger = { info() {}, warn() {}, error() {}, debug() {} };

function fakeDeps() {
  return {
    telegram: {
      async getMe() { return { id: 1, username: 'b', first_name: 'B' }; },
      async sendMessage() { return { message_id: 1 }; },
    },
    state: { isClaimed: true, chatId: 1, language: 'en', repliesEnabled: true },
    messages: { list: () => [], listSince: () => [], getCursor: () => 0, markCursor() {}, maxId: () => 0 },
    questions: {
      create: () => null, attachMessage: () => true, get: () => null, remove: () => true,
      size: () => 0, resolve: () => ({ ok: false }), resolveByReply: () => ({ ok: false }),
    },
    routes: { register: () => true, resolve: () => null, size: () => 0 },
  };
}

const INIT_BODY = JSON.stringify({
  jsonrpc: '2.0',
  id: 1,
  method: 'initialize',
  params: {
    protocolVersion: '2025-06-18',
    capabilities: {},
    clientInfo: { name: 'test-client', version: '1.0.0' },
  },
});

async function withServer(fn) {
  const config = { apiKey: 'testkey', port: 0 };
  const runtime = { botRunning: true, botUsername: 'mybot' };
  const mcp = createHttpServer({ config, logger, runtime, deps: fakeDeps() });
  const httpServer = await mcp.start(0);
  const port = httpServer.address().port;
  try {
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    httpServer.close();
    // Lasă socket-ele să se închidă before test-ul următor.
    await new Promise((r) => setTimeout(r, 50));
  }
}

test('http: /health răspunde 200 cu ok când botul rulează', async () => {
  await withServer(async (base) => {
    const res = await fetch(`${base}/health`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.ok, true);
    assert.equal(body.transport, 'http');
    assert.equal(body.bot.username, 'mybot');
    assert.equal(body.owner.claimed, true);
  });
});

test('http: /health nu divulgă secrete', async () => {
  await withServer(async (base) => {
    const res = await fetch(`${base}/health`);
    const text = await res.text();
    assert.equal(text.includes('testkey'), false, 'cheia nu trebuie să apară în /health');
  });
});

test('http: /mcp fără cheie → 401 unauthorized', async () => {
  await withServer(async (base) => {
    const res = await fetch(`${base}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
      body: INIT_BODY,
    });
    assert.equal(res.status, 401);
    const body = await res.json();
    assert.equal(body.error, 'unauthorized');
  });
});

test('http: /mcp cu cheie greșită → 401', async () => {
  await withServer(async (base) => {
    const res = await fetch(`${base}/mcp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        Authorization: 'Bearer wrongkey',
      },
      body: INIT_BODY,
    });
    assert.equal(res.status, 401);
  });
});

test('http: /mcp cu cheie validă → handshake MCP reușește (sesiune + serverInfo)', async () => {
  await withServer(async (base) => {
    const res = await fetch(`${base}/mcp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        Authorization: 'Bearer testkey',
      },
      body: INIT_BODY,
    });
    assert.equal(res.status, 200, `status așteptat 200, primit ${res.status}`);
    const sessionId = res.headers.get('mcp-session-id');
    assert.ok(sessionId, 'ar trebui să existe header-ul Mcp-Session-Id');
    const text = await res.text();
    assert.match(text, /serverInfo/, 'răspunsul initialize ar trebui să conțină serverInfo');
    assert.match(text, /heyhuman-local/, 'numele serverului trebuie să fie corect');
  });
});

test('http: cale necunoscută → 404', async () => {
  await withServer(async (base) => {
    const res = await fetch(`${base}/anything-else`);
    assert.equal(res.status, 404);
  });
});