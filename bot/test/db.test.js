import test from 'node:test';
import assert from 'node:assert/strict';
import { createDbService } from '../src/services/db.js';
import { hashApiKey } from '../src/lib/keys.js';

/**
 * Fake pool care capturează apelurile execute(sql, params).
 * Fiecare intrare din `results` = ce rezolvă execute() (stil mysql2: [rows, fields]);
 * lipsa intrării → [[], []] (rows gol). Fără apel în plus: results se epuizează în ordine.
 */
function fakePool(results = []) {
  const calls = [];
  let i = 0;
  return {
    calls,
    async execute(sql, params = []) {
      calls.push({ sql, params });
      return results[i++] ?? [[], []];
    },
  };
}

// ── users (omul) ────────────────────────────────────────────────────────────

test('createUser — INSERT în users, cu limbă implicită en', async () => {
  const pool = fakePool([[{ insertId: 11 }]]);
  const db = createDbService(pool);
  const user = await db.createUser({ telegramUserId: 4242 });
  assert.equal(user.id, 11);
  assert.equal(user.language, 'en');
  assert.match(pool.calls[0].sql, /INSERT INTO users/);
  assert.deepEqual(pool.calls[0].params, [4242, 'en']);
});

test('findUserByTelegramId — rând sau null', async () => {
  const row = { id: 3, telegram_user_id: 99, language: 'ro', revoked_at: null };
  const pool = fakePool([[[row]]]);
  const db = createDbService(pool);
  const found = await db.findUserByTelegramId(99);
  assert.equal(found.id, 3);
  assert.deepEqual(pool.calls[0].params, [99]);

  const none = createDbService(fakePool());
  assert.equal(await none.findUserByTelegramId(123), null);
});

test('setLanguage — UPDATE users SET language', async () => {
  const pool = fakePool();
  const db = createDbService(pool);
  await db.setLanguage(3, 'ro');
  assert.match(pool.calls[0].sql, /UPDATE users SET language/);
  assert.deepEqual(pool.calls[0].params, ['ro', 3]);
});

// ── agents ──────────────────────────────────────────────────────────────────

test('registerAgent — INSERT în agents cu destinația (chatul de creare); cheia doar hash-uită', async () => {
  const pool = fakePool([[{ insertId: 7 }]]);
  const db = createDbService(pool);
  const plain = 'tb_live_0123456789abcdef0123456789abcdef';
  const agent = await db.registerAgent({
    userId: 5,
    name: 'ops',
    apiKeyHash: hashApiKey(plain),
    chatId: -100123,
    chatType: 'group',
    chatTitle: 'Dev Chat',
  });
  assert.deepEqual(agent, { id: 7, name: 'ops' });
  const { sql, params } = pool.calls[0];
  assert.match(sql, /INSERT INTO agents/);
  assert.match(sql, /chat_id, chat_type, chat_title/);
  assert.deepEqual(params, [5, 'ops', hashApiKey(plain), -100123, 'group', 'Dev Chat']);
  assert.match(params[2], /^[0-9a-f]{64}$/);
  assert.ok(!params[2].includes(plain));
});

test('registerAgent — chatTitle implicit null (ex. privat)', async () => {
  const pool = fakePool([[{ insertId: 8 }]]);
  const db = createDbService(pool);
  await db.registerAgent({
    userId: 5,
    name: 'me',
    apiKeyHash: 'a'.repeat(64),
    chatId: 42,
    chatType: 'private',
  });
  assert.deepEqual(pool.calls[0].params, [5, 'me', 'a'.repeat(64), 42, 'private', null]);
});

test('findAgentByKey — hash-uiește cheia intern, JOIN agents→users, exclus revocații, include destinația', async () => {
  const key = 'tb_live_0123456789abcdef0123456789abcdef';
  const row = {
    agent_id: 3,
    agent_name: 'ops',
    user_id: 5,
    language: 'ro',
    chat_id: -100123,
    chat_type: 'group',
    chat_title: 'Dev Chat',
  };
  const pool = fakePool([[[row]]]);
  const db = createDbService(pool);
  const found = await db.findAgentByKey(key);
  assert.deepEqual(found, row);
  const { sql, params } = pool.calls[0];
  assert.match(sql, /FROM agents a JOIN users u/);
  assert.match(sql, /a\.chat_id, a\.chat_type, a\.chat_title/);
  assert.match(sql, /a\.revoked_at IS NULL/);
  assert.match(sql, /u\.revoked_at IS NULL/);
  assert.equal(params[0], hashApiKey(key));
  assert.notEqual(params[0], key);
  assert.match(params[0], /^[0-9a-f]{64}$/);

  const none = createDbService(fakePool());
  assert.equal(await none.findAgentByKey('tb_live_inexistent'), null);
});

test('touchAgent — UPDATE last_used_at; best-effort (nu aruncă)', async () => {
  const pool = fakePool([[{ affectedRows: 1 }]]);
  const db = createDbService(pool);
  assert.equal(await db.touchAgent(3), true);
  assert.match(pool.calls[0].sql, /UPDATE agents SET last_used_at = CURRENT_TIMESTAMP/);
  assert.deepEqual(pool.calls[0].params, [3]);

  // pool care aruncă → tot nu aruncă (best-effort)
  const badPool = {
    async execute() {
      throw new Error('DB unavailable');
    },
  };
  const db2 = createDbService(badPool);
  assert.equal(await db2.touchAgent(3), false);
});

test('listAgents — rânduri pentru userul dat (inclusiv revocați), cu destinația', async () => {
  const rows = [
    {
      id: 1,
      name: 'ops',
      api_key_hash: 'a'.repeat(64),
      chat_id: -100123,
      chat_type: 'group',
      chat_title: 'Dev Chat',
      created_at: new Date(),
      last_used_at: null,
      revoked_at: null,
    },
    {
      id: 2,
      name: 'dev',
      api_key_hash: null,
      chat_id: 42,
      chat_type: 'private',
      chat_title: null,
      created_at: new Date(),
      last_used_at: new Date(),
      revoked_at: new Date(),
    },
  ];
  const pool = fakePool([[rows]]);
  const db = createDbService(pool);
  const agents = await db.listAgents(5);
  assert.equal(agents.length, 2);
  assert.equal(agents[0].chat_id, -100123);
  assert.deepEqual(pool.calls[0].params, [5]);
  assert.match(pool.calls[0].sql, /chat_id, chat_type, chat_title/);
  assert.match(pool.calls[0].sql, /FROM agents WHERE user_id = \?/);
});

test('revokeAgent — id numeric → filtru după id', async () => {
  const pool = fakePool([[{ affectedRows: 1 }]]);
  const db = createDbService(pool);
  assert.equal(await db.revokeAgent({ userId: 5, ref: '7' }), true);
  assert.match(pool.calls[0].sql, /WHERE user_id = \? AND id = \? AND revoked_at IS NULL/);
  assert.deepEqual(pool.calls[0].params, [5, 7]);
});

test('revokeAgent — nume → case-insensitive (LOWER)', async () => {
  const pool = fakePool([[{ affectedRows: 1 }]]);
  const db = createDbService(pool);
  assert.equal(await db.revokeAgent({ userId: 5, ref: 'Ops' }), true);
  assert.match(pool.calls[0].sql, /LOWER\(name\) = LOWER\(\?\)/);
  assert.deepEqual(pool.calls[0].params, [5, 'Ops']);
});

test('revokeAgent — inexistent sau deja revocat → false; ref gol → false fără SQL', async () => {
  const missing = createDbService(fakePool([[{ affectedRows: 0 }]]));
  assert.equal(await missing.revokeAgent({ userId: 5, ref: 'x' }), false);

  const emptyPool = fakePool();
  const empty = createDbService(emptyPool);
  assert.equal(await empty.revokeAgent({ userId: 5, ref: '' }), false);
  assert.equal(await empty.revokeAgent({ userId: 5, ref: null }), false);
  assert.equal(emptyPool.calls.length, 0);
});

test('hasAgentInChat — true doar dacă există agent activ cu destinația în chat', async () => {
  const yesPool = fakePool([[[{ 1: 1 }]]]);
  const yes = createDbService(yesPool);
  assert.equal(await yes.hasAgentInChat(-100123), true);
  assert.match(yesPool.calls[0].sql, /FROM agents WHERE chat_id = \? AND revoked_at IS NULL/);
  assert.deepEqual(yesPool.calls[0].params, [-100123]);

  const no = createDbService(fakePool());
  assert.equal(await no.hasAgentInChat(-100123), false);
});

test('setRepliesEnabled / isRepliesEnabled — oprește și citește starea (/replies)', async () => {
  const pool = fakePool([[{ affectedRows: 1 }], [[{ replies_enabled: 0 }]], [[{ replies_enabled: 1 }]]]);
  const db = createDbService(pool);
  await db.setRepliesEnabled(5, false);
  assert.match(pool.calls[0].sql, /UPDATE users SET replies_enabled = \? WHERE id = \?/);
  assert.deepEqual(pool.calls[0].params, [0, 5]);
  assert.equal(await db.isRepliesEnabled(5), false);
  assert.equal(await db.isRepliesEnabled(5), true);
  const none = createDbService(fakePool([[[]]]));
  assert.equal(await none.isRepliesEnabled(9), false);
});

test('countEnabledAgentsInChat — doar agenții activi ai userilor cu replies_enabled = 1', async () => {
  const pool = fakePool([[[{ n: 1 }]]]);
  const db = createDbService(pool);
  assert.equal(await db.countEnabledAgentsInChat(-100123), 1);
  assert.match(pool.calls[0].sql, /JOIN users u ON u\.id = a\.user_id/);
  assert.match(pool.calls[0].sql, /u\.replies_enabled = 1/);
  assert.deepEqual(pool.calls[0].params, [-100123]);
});

test('countAgentsInChat — numără agenții activi din chat (0 dacă lipsește)', async () => {
  const pool = fakePool([[[{ n: 2 }]]]);
  const db = createDbService(pool);
  assert.equal(await db.countAgentsInChat(-100123), 2);
  assert.match(pool.calls[0].sql, /SELECT COUNT\(\*\) AS n FROM agents WHERE chat_id = \? AND revoked_at IS NULL/);
  assert.deepEqual(pool.calls[0].params, [-100123]);

  const empty = createDbService(fakePool([[[]]]));
  assert.equal(await empty.countAgentsInChat(5), 0);
});

test('countActiveAgents — COUNT pe fereastra 24h din last_used_at, exclus revocații', async () => {
  const pool = fakePool([[[{ n: 12 }]]]);
  const db = createDbService(pool);
  assert.equal(await db.countActiveAgents(24), 12);
  const { sql } = pool.calls[0];
  assert.match(sql, /SELECT COUNT\(\*\) AS n FROM agents a JOIN users u ON u\.id = a\.user_id/);
  assert.match(sql, /a\.revoked_at IS NULL AND u\.revoked_at IS NULL/);
  assert.match(sql, /a\.last_used_at >= DATE_SUB\(NOW\(\), INTERVAL 24 HOUR\)/);
  /* contorul e agregat: niciun material de chei sau identificare în query */
  assert.ok(!/api_key_hash|chat_id|name/.test(sql));
});

test('countActiveAgents — ferestre invalide cad pe 24h; result gol → 0', async () => {
  const pool = fakePool([[[{ n: 3 }]], [[{ n: 3 }]]]);
  const db = createDbService(pool);
  assert.equal(await db.countActiveAgents(-5), 3);
  assert.match(pool.calls[0].sql, /INTERVAL 24 HOUR/);

  assert.equal(await db.countActiveAgents(NaN), 3);
  assert.match(pool.calls[1].sql, /INTERVAL 24 HOUR/);

  const empty = createDbService(fakePool([[[]]]));
  assert.equal(await empty.countActiveAgents(24), 0);
});

test('recordRelayedMessage — increment orar agregat; prune doar la oră nouă; best-effort', async () => {
  // Bucket existent (UPDATE, affectedRows 2) → fără DELETE.
  const pool = fakePool([[{ affectedRows: 2 }]]);
  const db = createDbService(pool);
  assert.equal(await db.recordRelayedMessage('out'), true);
  assert.match(pool.calls[0].sql, /INSERT INTO message_counters \(bucket_start, direction, count\)/);
  assert.match(pool.calls[0].sql, /ON DUPLICATE KEY UPDATE count = count \+ 1/);
  assert.deepEqual(pool.calls[0].params, ['out']);
  assert.equal(pool.calls.length, 1, 'fără DELETE la bucket existent');

  // Oră nouă (INSERT, affectedRows 1) → curăță buckets-urile > 7 zile.
  const pool2 = fakePool([[{ affectedRows: 1 }], [{}]]);
  const db2 = createDbService(pool2);
  assert.equal(await db2.recordRelayedMessage('in'), true);
  assert.equal(pool2.calls.length, 2);
  assert.match(pool2.calls[1].sql, /DELETE FROM message_counters WHERE bucket_start </);
  assert.match(pool2.calls[1].sql, /INTERVAL 7 DAY/);

  // Direcție invalidă → nu atinge DB-ul.
  const pool3 = fakePool();
  assert.equal(await createDbService(pool3).recordRelayedMessage('sideways'), false);
  assert.equal(pool3.calls.length, 0);

  // DB picat → false, nu aruncă.
  const bad = createDbService({
    async execute() {
      throw new Error('down');
    },
  });
  assert.equal(await bad.recordRelayedMessage('out'), false);
});

test('recordRelayedMessage — query-ul nu duce conținut/ID-uri (doar oră, direcție, contor)', async () => {
  const pool = fakePool([[{ affectedRows: 2 }]]);
  await createDbService(pool).recordRelayedMessage('out');
  const { sql, params } = pool.calls[0];
  assert.deepEqual(params, ['out']);
  assert.ok(!/chat_id|from_user|text|message_id|user/i.test(sql.replace(/message_counters/g, '')));
  assert.match(sql, /DATE_FORMAT\(NOW\(\), '%Y-%m-%d %H:00:00'\)/);
});

test('countRelayedMessages — sume pe direcții; gol → { out: 0, in: 0 }; fereastră sanitizată', async () => {
  const rows = [
    { direction: 'out', n: '15' },
    { direction: 'in', n: 7 },
  ];
  const pool = fakePool([[rows]]);
  const db = createDbService(pool);
  assert.deepEqual(await db.countRelayedMessages(24), { out: 15, in: 7 });
  const { sql } = pool.calls[0];
  assert.match(sql, /SELECT direction, SUM\(count\) AS n FROM message_counters/);
  assert.match(sql, /WHERE bucket_start >= DATE_SUB\(NOW\(\), INTERVAL 24 HOUR\)/);
  assert.match(sql, /GROUP BY direction/);

  const empty = createDbService(fakePool([[[]]]));
  assert.deepEqual(await empty.countRelayedMessages(24), { out: 0, in: 0 });

  const badWindow = fakePool([[[]]]);
  await createDbService(badWindow).countRelayedMessages(-1);
  assert.match(badWindow.calls[0].sql, /INTERVAL 24 HOUR/);
});

test('db nu mai are metode de stocare a mesajelor (nimic din mesajele userilor în MySQL)', () => {
  const db = createDbService(fakePool());
  for (const method of ['saveMessage', 'listMessages', 'listMessagesSince', 'getMaxMessageId']) {
    assert.equal(db[method], undefined, `${method} nu mai există`);
  }
});
