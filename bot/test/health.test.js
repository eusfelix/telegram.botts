/**
 * Teste pentru /health (db.health + endpoint-ul HTTP al serverului MCP).
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { createDbService } from '../src/services/db.js';
import { createMcpServer } from '../src/mcp/server.js';

const noopLogger = { info() {}, warn() {}, error() {}, debug() {} };

function fakePool(rows) {
  return { execute: async () => [rows, []] };
}

test('db.health raportează tabelele lipsă', async () => {
  const db = createDbService(fakePool([{ name: 'users' }, { name: 'agents' }]));
  const h = await db.health();
  assert.equal(h.connected, true);
  assert.equal(h.tablesExpected, 4);
  assert.deepEqual([...h.missing].sort(), ['message_counters', 'pending_actions']);
});

test('db.health raptează eroare de conexiune fără să arunce', async () => {
  const db = createDbService({ execute: async () => { throw new Error('ECONNREFUSED'); } });
  const h = await db.health();
  assert.equal(h.connected, false);
  assert.match(h.error, /ECONNREFUSED/);
});

test('GET /health răspunde 200 cu ok=true când DB și botul sunt gata', async () => {
  const db = {
    health: async () => ({ connected: true, tablesPresent: 4, tablesExpected: 4, missing: [] }),
  };
  const srv = createMcpServer({
    db,
    config: { botToken: 'x', serveStatic: false, port: 0, defaultLanguage: 'en', mcpUrl: 'u' },
    logger: noopLogger,
    runtime: { botRunning: true },
  });
  const httpServer = await srv.start(0);
  try {
    const port = httpServer.address().port;
    const res = await fetch(`http://127.0.0.1:${port}/health`);
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.ok, true);
    assert.equal(body.db.ok, true);
    assert.equal(body.bot.running, true);
  } finally {
    httpServer.close();
  }
});

test('GET /health răspunde 503 cât timp botul nu rulează', async () => {
  const db = {
    health: async () => ({ connected: true, tablesPresent: 4, tablesExpected: 4, missing: [] }),
  };
  const srv = createMcpServer({
    db,
    config: { botToken: 'x', serveStatic: false, port: 0, defaultLanguage: 'en', mcpUrl: 'u' },
    logger: noopLogger,
    runtime: { botRunning: false },
  });
  const httpServer = await srv.start(0);
  try {
    const port = httpServer.address().port;
    const res = await fetch(`http://127.0.0.1:${port}/health`);
    const body = await res.json();
    assert.equal(res.status, 503);
    assert.equal(body.ok, false);
  } finally {
    httpServer.close();
  }
});
