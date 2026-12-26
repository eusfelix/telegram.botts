/**
 * Teste pentru autentificarea MCP (mcp/auth.js): extragerea cheii Bearer
 * și rezolvarea agentului printr-un db fals (modelul agents, nu users).
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { extractBearerToken, resolveAgent } from '../src/mcp/auth.js';

test('extractBearerToken: header absent → null', () => {
  assert.equal(extractBearerToken({ headers: {} }), null);
  assert.equal(extractBearerToken({}), null);
  assert.equal(extractBearerToken(undefined), null);
});

test('extractBearerToken: scheme greșit → null', () => {
  assert.equal(extractBearerToken({ headers: { authorization: 'Basic dXNlcjpwYXNz' } }), null);
  // cheia simplă, fără "Bearer ", nu e acceptată
  assert.equal(extractBearerToken({ headers: { authorization: 'tb_live_abc123' } }), null);
  assert.equal(extractBearerToken({ headers: { authorization: 'Bearer' } }), null);
  assert.equal(extractBearerToken({ headers: { authorization: 'Bearer ' } }), null);
});

test('extractBearerToken: Bearer valid → cheia', () => {
  assert.equal(
    extractBearerToken({ headers: { authorization: 'Bearer tb_live_abc123' } }),
    'tb_live_abc123'
  );
  // scheme case-insensitive (RFC 7235)
  assert.equal(extractBearerToken({ headers: { authorization: 'bearer tb_live_x' } }), 'tb_live_x');
  assert.equal(extractBearerToken({ headers: { authorization: 'BEARER   tb_live_y' } }), 'tb_live_y');
});

test('resolveAgent: cheie validă → agentul + user-ul owner; cheie necunoscută → null', async () => {
  const agent = { agent_id: 3, agent_name: 'Claude', user_id: 7, language: 'ro' };
  const db = {
    findAgentByKey: async (key) => (key === 'tb_live_good' ? agent : null),
  };

  assert.deepEqual(await resolveAgent(db, 'tb_live_good'), agent);
  assert.equal(await resolveAgent(db, 'tb_live_bad'), null);
});

test('resolveAgent: cheie goală/lipsă → null, fără query la DB', async () => {
  let calls = 0;
  const db = {
    findAgentByKey: async () => {
      calls++;
      return null;
    },
  };

  assert.equal(await resolveAgent(db, null), null);
  assert.equal(await resolveAgent(db, undefined), null);
  assert.equal(await resolveAgent(db, ''), null);
  assert.equal(calls, 0, 'findAgentByKey nu trebuie apelat fără cheie');
});

test('resolveAgent: eroarea DB propagă (handler-ul HTTP o transformă în 500)', async () => {
  const db = {
    findAgentByKey: async () => {
      throw new Error('ECONNREFUSED');
    },
  };
  await assert.rejects(() => resolveAgent(db, 'tb_live_x'), /ECONNREFUSED/);
});