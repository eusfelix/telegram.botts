/**
 * Teste pentru stocarea efemeră (RAM) a mesajelor primite de la useri:
 * - nimic în DB: doar createMessageStore (memorie, TTL 10 min, max 200/chat);
 * - comenzile botului și mesajele de la boturi nu sunt reținute;
 * - `storeIncomingMessage` din bot.js folosește doar store-ul și db.hasAgentInChat.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { createMessageStore, DEFAULT_TTL_MS } from '../src/services/message-store.js';
import { storeIncomingMessage } from '../src/bot/bot.js';

test('store: păstrează mesajul, îl listează desc și respectă paginarea beforeId', () => {
  let t = 1000;
  const store = createMessageStore({ now: () => t });
  const a = store.add({ chatId: 5, fromUserId: 42, text: 'unu', contentType: 'text' });
  t += 10;
  const b = store.add({ chatId: 5, fromUserId: 42, text: 'doi', contentType: 'text' });
  t += 10;
  const c = store.add({ chatId: 6, fromUserId: 43, text: 'alt chat', contentType: 'text' });
  t += 10;
  const d = store.add({ chatId: 5, fromUserId: 42, text: 'trei', contentType: 'text' });

  assert.ok(a.id < b.id && b.id < d.id, 'id-uri monotone');
  assert.equal(c.chat_id, 6);
  assert.equal(a.text, 'unu');

  assert.deepEqual(store.list({ chatId: 5 }).map((m) => m.text), ['trei', 'doi', 'unu']);
  assert.deepEqual(
    store.list({ chatId: 5, limit: 2 }).map((m) => m.text),
    ['trei', 'doi']
  );
  assert.deepEqual(
    store.list({ chatId: 5, limit: 2, beforeId: d.id }).map((m) => m.text),
    ['doi', 'unu']
  );
  assert.deepEqual(store.list({ chatId: 5, beforeId: b.id }).map((m) => m.text), ['unu']);
  assert.deepEqual(store.list({ chatId: 999 }), []);
});

test('store: TTL 10 minute — după expirare mesajele dispar din listări și maxId', () => {
  assert.equal(DEFAULT_TTL_MS, 10 * 60 * 1000);
  let t = 1_000_000;
  const store = createMessageStore({ ttlMs: 1000, now: () => t });
  const m = store.add({ chatId: 5, fromUserId: 42, text: 'efemer', contentType: 'text' });
  assert.equal(store.maxId(5), m.id);
  assert.equal(store.listSince({ chatId: 5, afterId: 0 }).length, 1);

  t += 999;
  assert.equal(store.list({ chatId: 5 }).length, 1, 'încă valabil înainte de expirare');

  t += 2; // expirat (expiresAt = t0 + 1000)
  assert.deepEqual(store.list({ chatId: 5 }), []);
  assert.deepEqual(store.listSince({ chatId: 5, afterId: 0 }), []);
  assert.equal(store.maxId(5), 0);
});

test('store: comenzile (/...) sunt ignorate și nu ocupă memoria', () => {
  const store = createMessageStore({ now: () => 5000 });
  assert.equal(store.add({ chatId: 5, text: '/start', contentType: 'text' }), null);
  assert.equal(store.add({ chatId: 5, text: '  /agents', contentType: 'text' }), null);
  assert.deepEqual(store.list({ chatId: 5 }), []);
  assert.equal(store.maxId(5), 0);
  assert.equal(store.add({ chatId: 5, text: 'salut', contentType: 'text' }) !== null, true);
});

test('store: listSince întoarce doar mesajele cu id > afterId, în ordine cronologică', () => {
  let t = 2000;
  const store = createMessageStore({ now: () => t });
  const first = store.add({ chatId: 5, fromUserId: 42, text: 'unu', contentType: 'text' });
  t += 1;
  store.add({ chatId: 5, fromUserId: 42, text: 'doi', contentType: 'text' });
  t += 1;
  store.add({ chatId: 5, fromUserId: 42, text: 'trei', contentType: 'text' });

  assert.deepEqual(
    store.listSince({ chatId: 5, afterId: first.id }).map((m) => m.text),
    ['doi', 'trei']
  );
  assert.deepEqual(
    store.listSince({ chatId: 5, afterId: 0, limit: 2 }).map((m) => m.text),
    ['unu', 'doi']
  );
});

test('store: listSince filtrează reply-urile pe agent/sesiune și mesajele fără reply după allowUntargeted', () => {
  let t = 4000;
  const store = createMessageStore({ now: () => t });
  const add = (text, extra = {}) => {
    t += 1;
    return store.add({ chatId: 5, fromUserId: 42, text, contentType: 'text', ...extra });
  };
  const forA = add('pentru A', {
    targetAgentId: 3,
    targetSessionId: 'sess-a',
    allowUntargeted: false,
  });
  add('pentru B', { targetAgentId: 4, targetSessionId: 'sess-b', allowUntargeted: false });
  add('fără reply (multi-agent)', { allowUntargeted: false });
  add('răspuns A altă sesiune', { targetAgentId: 3, targetSessionId: 'old', allowUntargeted: false });
  add('fără reply (single-agent)', { allowUntargeted: true });

  assert.deepEqual(
    store.listSince({ chatId: 5, afterId: 0, agentId: 3, sessionId: 'sess-a' }).map((m) => m.text),
    ['pentru A', 'fără reply (single-agent)']
  );
  assert.deepEqual(
    store.listSince({ chatId: 5, afterId: 0, agentId: 4, sessionId: 'sess-b' }).map((m) => m.text),
    ['pentru B', 'fără reply (single-agent)']
  );
  assert.deepEqual(
    store.listSince({ chatId: 5, afterId: 0, agentId: 3, sessionId: 'other' }).map((m) => m.text),
    ['fără reply (single-agent)']
  );
  // Fără filtru de agent (ex. istoric intern) se întoarce tot.
  assert.equal(store.listSince({ chatId: 5, afterId: 0 }).length, 5);
  // Pentru un alt agent se livrează doar mesajele fără reply permise.
  assert.deepEqual(
    store
      .listSince({ chatId: 5, afterId: forA.id, agentId: 9, sessionId: null })
      .map((m) => m.text),
    ['fără reply (single-agent)']
  );
});

test('store: cursor per agent — pornește de la 0, avansează doar în sus', () => {
  const store = createMessageStore();
  assert.equal(store.getCursor('agent:3'), 0);
  store.markCursor('agent:3', 100);
  assert.equal(store.getCursor('agent:3'), 100);
  store.markCursor('agent:3', 50);
  assert.equal(store.getCursor('agent:3'), 100, 'nu dă niciodată înapoi');
  store.markCursor('agent:3', 101);
  assert.equal(store.getCursor('agent:3'), 101);
  assert.equal(store.getCursor('agent:4'), 0, 'cursor separat per agent');
  assert.equal(store.getCursor(null), 0);
});

test('store: plafon maxPerChat — cele mai vechi se aruncă', () => {
  let t = 3000;
  const store = createMessageStore({ maxPerChat: 3, now: () => t });
  for (let i = 1; i <= 5; i += 1) {
    store.add({ chatId: 5, fromUserId: 42, text: `m${i}`, contentType: 'text' });
    t += 1;
  }
  assert.deepEqual(store.list({ chatId: 5 }).map((m) => m.text), ['m5', 'm4', 'm3']);
});

test('storeIncomingMessage: doar mesaje umane din chaturi cu agent activ, fără raw în store', async () => {
  const added = [];
  const messages = {
    add(args) {
      added.push(args);
      return { id: 1 };
    },
  };
  let hasAgentCalls = 0;
  const db = {
    async hasAgentInChat(chatId) {
      hasAgentCalls += 1;
      return chatId === -100123;
    },
  };

  // mesaj uman cu text → reținut (fără raw / update complet)
  const ok = await storeIncomingMessage(
    { msg: { message_id: 1, text: 'salut' }, chat: { id: -100123 }, from: { id: 42 } },
    { db, messages }
  );
  assert.equal(ok, true);
  assert.deepEqual(added[0], {
    chatId: -100123,
    fromUserId: 42,
    text: 'salut',
    contentType: 'text',
    replyToMessageId: null,
    targetAgentId: null,
    targetSessionId: null,
    allowUntargeted: true,
  });
  assert.equal('raw' in added[0], false);
  assert.equal(Object.keys(added[0]).includes('telegramMessageId'), false);

  // poză cu caption → text = caption, contentType = photo
  await storeIncomingMessage(
    { msg: { message_id: 2, caption: 'poza', photo: [{}] }, chat: { id: -100123 }, from: { id: 42 } },
    { db, messages }
  );
  assert.equal(added[1].text, 'poza');
  assert.equal(added[1].contentType, 'photo');

  // comandă → ignorată înainte de orice apel DB/store
  hasAgentCalls = 0;
  const cmd = await storeIncomingMessage(
    { msg: { message_id: 3, text: '/agents' }, chat: { id: -100123 }, from: { id: 42 } },
    { db, messages }
  );
  assert.equal(cmd, false);
  assert.equal(hasAgentCalls, 0);
  assert.equal(added.length, 2);

  // mesaj de la bot → ignorat
  const fromBot = await storeIncomingMessage(
    { msg: { message_id: 4, text: 'eu sunt botul' }, chat: { id: -100123 }, from: { id: 1, is_bot: true } },
    { db, messages }
  );
  assert.equal(fromBot, false);

  // chat fără agent activ → ignorat
  const noAgent = await storeIncomingMessage(
    { msg: { message_id: 5, text: 'salut' }, chat: { id: 555 }, from: { id: 42 } },
    { db, messages }
  );
  assert.equal(noAgent, false);
  assert.equal(added.length, 2);
});

test('storeIncomingMessage: cu /replies off (0 agenți activi cu replies) mesajul nu se reține', async () => {
  let added = 0;
  const messages = {
    add() {
      added += 1;
      return { id: 1 };
    },
  };
  const db = {
    async countEnabledAgentsInChat() {
      return 0;
    },
    async countAgentsInChat() {
      throw new Error('nu trebuia apelat countAgentsInChat când există countEnabledAgentsInChat');
    },
  };
  const ok = await storeIncomingMessage(
    { msg: { message_id: 1, text: 'nu ajunge nicăieri' }, chat: { id: -100123 }, from: { id: 42 } },
    { db, messages }
  );
  assert.equal(ok, false);
  assert.equal(added, 0);
});

test('storeIncomingMessage: reply la mesajul unui agent e etichetat cu agentul/sesiunea lui', async () => {
  const added = [];
  const messages = {
    add(args) {
      added.push(args);
      return { id: 1 };
    },
  };
  const routes = {
    resolve({ chatId, messageId }) {
      assert.equal(chatId, -100123);
      return messageId === 77
        ? { agentId: 3, sessionId: 'sess-a', agentName: 'Claude' }
        : null;
    },
  };
  const db = {
    async countAgentsInChat() {
      return 2;
    },
  };

  await storeIncomingMessage(
    {
      msg: {
        message_id: 90,
        text: 'răspuns la întrebare',
        reply_to_message: { message_id: 77 },
      },
      chat: { id: -100123 },
      from: { id: 42 },
    },
    { db, messages, routes }
  );
  assert.deepEqual(added[0], {
    chatId: -100123,
    fromUserId: 42,
    text: 'răspuns la întrebare',
    contentType: 'text',
    replyToMessageId: 77,
    targetAgentId: 3,
    targetSessionId: 'sess-a',
    allowUntargeted: false,
  });

  // reply la un mesaj necunoscut (ex. răspunsul botului la /help) → fără țintă;
  // cu >1 agenți în chat, mesajele fără reply nu se livrează prin wait_for_reply.
  await storeIncomingMessage(
    {
      msg: { message_id: 91, text: 'altceva', reply_to_message: { message_id: 12 } },
      chat: { id: -100123 },
      from: { id: 42 },
    },
    { db, messages, routes }
  );
  assert.equal(added[1].replyToMessageId, 12);
  assert.equal(added[1].targetAgentId, null);
  assert.equal(added[1].allowUntargeted, false);
});

test('storeIncomingMessage: mesajul reținut incrementează contorul agregat „întors" (in)', async () => {
  const counts = [];
  const db = {
    async countEnabledAgentsInChat(chatId) {
      return chatId === -100123 ? 1 : 0;
    },
    async recordRelayedMessage(direction) {
      counts.push(direction);
      return true;
    },
  };
  const messages = createMessageStore();

  const ok = await storeIncomingMessage(
    { msg: { message_id: 1, text: 'salut' }, chat: { id: -100123 }, from: { id: 42 } },
    { db, messages }
  );
  assert.equal(ok, true);
  assert.deepEqual(counts, ['in']);

  // Comanda botului, chatul fără agent activ și mesajul de la bot nu contează.
  await storeIncomingMessage(
    { msg: { message_id: 2, text: '/agents' }, chat: { id: -100123 }, from: { id: 42 } },
    { db, messages }
  );
  await storeIncomingMessage(
    { msg: { message_id: 3, text: 'x' }, chat: { id: 999 }, from: { id: 42 } },
    { db, messages }
  );
  await storeIncomingMessage(
    { msg: { message_id: 4, text: 'bot' }, chat: { id: -100123 }, from: { id: 1, is_bot: true } },
    { db, messages }
  );
  assert.deepEqual(counts, ['in']);

  // Eroare de contor → mesajul se reține oricum (best-effort).
  const failingDb = {
    async countEnabledAgentsInChat() {
      return 1;
    },
    async recordRelayedMessage() {
      throw new Error('counter down');
    },
  };
  const ok2 = await storeIncomingMessage(
    { msg: { message_id: 5, text: 'totuși' }, chat: { id: -100123 }, from: { id: 42 } },
    { db: failingDb, messages }
  );
  assert.equal(ok2, true);
});

test('storeIncomingMessage: cu un singur agent activ, mesajele fără reply rămân livrabile', async () => {
  const added = [];
  const messages = {
    add(args) {
      added.push(args);
      return { id: 1 };
    },
  };
  const db = {
    async countAgentsInChat() {
      return 1;
    },
  };
  await storeIncomingMessage(
    { msg: { message_id: 1, text: 'simplu' }, chat: { id: -100123 }, from: { id: 42 } },
    { db, messages }
  );
  assert.equal(added[0].targetAgentId, null);
  assert.equal(added[0].allowUntargeted, true);
});
