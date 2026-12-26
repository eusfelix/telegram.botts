/**
 * Teste pentru applySchema / splitStatements (schema.sql applied la pornire + migrări).
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { splitStatements, applySchema } from '../src/services/schema.js';

test('splitStatements elimină comentariile -- și împarte pe ;', () => {
  const sql = [
    '-- comment line',
    'CREATE TABLE a (id INT);',
    '',
    '  -- indented comment',
    'CREATE TABLE b (id INT);',
    '',
  ].join('\n');
  const stmts = splitStatements(sql);
  assert.equal(stmts.length, 2);
  assert.match(stmts[0], /^CREATE TABLE a/);
  assert.match(stmts[1], /^CREATE TABLE b/);
});

test('splitStatements tratează ; din interiorul unui string SQL', () => {
  const sql = [
    'CREATE TABLE t (',
    "  note VARCHAR(8) COMMENT 'un text; cu punct și virgulă',",
    '  id INT',
    ');',
  ].join('\n');
  const stmts = splitStatements(sql);
  assert.equal(stmts.length, 1);
  assert.match(stmts[0], /^CREATE TABLE t/);
});

test('schema.sql real conține 4 tabele (fără chats și fără messages)', async () => {
  const sql = await readFile(
    fileURLToPath(new URL('../db/schema.sql', import.meta.url)),
    'utf8'
  );
  const stmts = splitStatements(sql);
  assert.equal(stmts.length, 4);
  const tables = [];
  for (const s of stmts) {
    assert.match(s, /^CREATE TABLE IF NOT EXISTS/);
    tables.push(s.match(/^CREATE TABLE IF NOT EXISTS (\w+)/)[1]);
  }
  assert.deepEqual(tables, ['users', 'agents', 'pending_actions', 'message_counters']);
  // Contorul agregat: doar (oră, direcție, număr) — fără conținut/ID-uri.
  assert.match(sql, /CREATE TABLE IF NOT EXISTS message_counters/);
  assert.match(sql, /PRIMARY KEY \(bucket_start, direction\)/);
  assert.match(sql, /chat_id BIGINT NULL COMMENT/);
  assert.match(sql, /chat_type VARCHAR\(16\)/);
  assert.match(sql, /chat_title VARCHAR\(255\)/);
  assert.doesNotMatch(sql, /CREATE TABLE IF NOT EXISTS chats/);
  assert.doesNotMatch(sql, /CREATE TABLE IF NOT EXISTS messages/);
});

test('applySchema aplică schema, migrările și șterge tabela messages (privacy)', async () => {
  const queries = [];
  const pool = {
    async query(sql, params = []) {
      queries.push({ sql, params });
      return [[]];
    },
  };

  const count = await applySchema(pool);
  assert.equal(count, 4);

  const sqls = queries.map((q) => q.sql);
  for (const column of ['chat_id', 'chat_type', 'chat_title']) {
    assert.ok(
      sqls.some((s) => s.startsWith(`ALTER TABLE agents ADD COLUMN ${column}`)),
      `lipsește ALTER pentru ${column}`
    );
  }
  assert.ok(sqls.some((s) => /CREATE UNIQUE INDEX uq_agents_user_name/.test(s)));
  assert.ok(sqls.some((s) => /CREATE INDEX idx_agents_chat/.test(s)));
  const backfill = sqls.find((s) => /UPDATE agents a JOIN users u/.test(s));
  assert.ok(backfill, 'lipsește backfill-ul agenților vechi');
  assert.match(backfill, /a\.chat_id = u\.telegram_user_id/);
  assert.match(backfill, /WHERE a\.chat_id IS NULL/);
  assert.ok(
    sqls.some((s) => /^DROP TABLE IF EXISTS messages$/.test(s.trim())),
    'lipsește DROP TABLE IF EXISTS messages (purge mesaje useri)'
  );
});
