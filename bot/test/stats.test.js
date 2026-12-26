/**
 * Teste pentru /stats — contorul public agregat de agenți activi în 24h.
 *
 * Contract: GET fără auth → 200 { ok, window_hours: 24, agents_active_24h,
 * messages_out_24h, messages_in_24h, time }.
 * Doar numere agregate (privacy: fără nume/ID-uri/chat-uri/conținut). Cache 60s
 * între requesturi; la eroare DB fără cache → 503 fără număr (frontendul le ascunde).
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { createMcpServer } from '../src/mcp/server.js';

const noopLogger = { info() {}, warn() {}, error() {}, debug() {} };

function makeServer(db, serveStatic = false) {
  return createMcpServer({
    db,
    config: { botToken: 'x', serveStatic, port: 0, defaultLanguage: 'en', mcpUrl: 'u' },
    logger: noopLogger,
    runtime: { botRunning: true },
  });
}

test('GET /stats — 200 cu numărul agregat, fără auth; al doilea apel servește din cache', async () => {
  let calls = 0;
  const srv = makeServer({
    countActiveAgents: async () => {
      calls += 1;
      return 42;
    },
  });
  const httpServer = await srv.start(0);
  try {
    const base = `http://127.0.0.1:${httpServer.address().port}`;
    const res = await fetch(`${base}/stats`);
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.ok, true);
    assert.equal(body.window_hours, 24);
    assert.equal(body.agents_active_24h, 42);

    const res2 = await fetch(`${base}/stats`);
    const body2 = await res2.json();
    assert.equal(res2.status, 200);
    assert.equal(body2.agents_active_24h, 42);
    assert.equal(calls, 1, 'cache 60s — DB-ul nu interoghezi la fiecare request');
  } finally {
    httpServer.close();
  }
});

test('GET /stats — eroare DB fără cache → 503 fără număr (frontendul ascunde contorul)', async () => {
  const srv = makeServer({
    countActiveAgents: async () => {
      throw new Error('DB down');
    },
  });
  const httpServer = await srv.start(0);
  try {
    const res = await fetch(`http://127.0.0.1:${httpServer.address().port}/stats`);
    assert.equal(res.status, 503);
    const body = await res.json();
    assert.equal(body.ok, false);
    assert.equal(body.agents_active_24h, undefined);
  } finally {
    httpServer.close();
  }
});

test('GET /stats nu e înghițit de fallback-ul static când SERVE_STATIC=1', async () => {
  const srv = makeServer({ countActiveAgents: async () => 3 }, true);
  const httpServer = await srv.start(0);
  try {
    const res = await fetch(`http://127.0.0.1:${httpServer.address().port}/stats`);
    assert.equal(res.status, 200);
    assert.equal((await res.json()).agents_active_24h, 3);
  } finally {
    httpServer.close();
  }
});

test('POST /stats → 405 (endpoint doar de citire)', async () => {
  const srv = makeServer({ countActiveAgents: async () => 1 });
  const httpServer = await srv.start(0);
  try {
    const res = await fetch(`http://127.0.0.1:${httpServer.address().port}/stats`, {
      method: 'POST',
    });
    assert.equal(res.status, 405);
  } finally {
    httpServer.close();
  }
});

test('GET /stats nu divulgă date personale — doar numărul în response', async () => {
  const srv = makeServer({ countActiveAgents: async () => 7 });
  const httpServer = await srv.start(0);
  try {
    const res = await fetch(`http://127.0.0.1:${httpServer.address().port}/stats`);
    const text = await res.text();
    const body = JSON.parse(text);
    assert.deepEqual(Object.keys(body).sort(), [
      'agents_active_24h',
      'messages_in_24h',
      'messages_out_24h',
      'ok',
      'time',
      'window_hours',
    ]);
    assert.equal(body.agents_active_24h, 7);
    assert.equal(body.messages_out_24h, 0);
    assert.equal(body.messages_in_24h, 0);
  } finally {
    httpServer.close();
  }
});

test('GET /stats — include contorul de mesaje relayate (dus/intors)', async () => {
  let seenHours = null;
  const srv = makeServer({
    countActiveAgents: async () => 5,
    countRelayedMessages: async (hours) => {
      seenHours = hours;
      return { out: 12, in: 7 };
    },
  });
  const httpServer = await srv.start(0);
  try {
    const res = await fetch(`http://127.0.0.1:${httpServer.address().port}/stats`);
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(seenHours, 24);
    assert.equal(body.agents_active_24h, 5);
    assert.equal(body.messages_out_24h, 12);
    assert.equal(body.messages_in_24h, 7);
  } finally {
    httpServer.close();
  }
});

test('GET /stats — contorul de mesaje lipsă sau cu eroare → 0, răspunsul rămâne 200', async () => {
  const srv = makeServer({
    countActiveAgents: async () => 2,
    countRelayedMessages: async () => {
      throw new Error('counter down');
    },
  });
  const httpServer = await srv.start(0);
  try {
    const res = await fetch(`http://127.0.0.1:${httpServer.address().port}/stats`);
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.ok, true);
    assert.equal(body.agents_active_24h, 2);
    assert.equal(body.messages_out_24h, 0);
    assert.equal(body.messages_in_24h, 0);
  } finally {
    httpServer.close();
  }
});
