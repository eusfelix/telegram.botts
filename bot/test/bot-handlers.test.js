/**
 * Teste pentru handlerele de bot: comportamentul în grup vs. privat
 * (/start, /agent new cu cheia trimisă în privat și destinația = chatul curent,
 * /agents cu destinația afișată, /language).
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { register as registerStart } from '../src/bot/handlers/start.js';
import { register as registerAgent } from '../src/bot/handlers/agent.js';
import { register as registerAgents } from '../src/bot/handlers/agents.js';
import { register as registerLanguage } from '../src/bot/handlers/language.js';
import { register as registerReplies } from '../src/bot/handlers/replies.js';
import { createEventBus, REPLIES_CHANGED } from '../src/lib/events.js';
import { guard } from '../src/lib/safe.js';

function makeBot() {
  const handlers = {};
  return {
    handlers,
    bot: {
      command(name, h) { handlers['cmd:' + name] = h; },
      callbackQuery(re, h) { handlers.callbackQuery = h; },
      use() {},
    },
  };
}

function makeCtx({ chatType = 'private', fromId = 42, text = '' } = {}) {
  const replies = [];
  const dms = [];
  const answers = [];
  const edits = [];
  const ctx = {
    chat:
      chatType === 'private'
        ? { id: fromId, type: 'private' }
        : { id: -100123, type: chatType, title: 'Team' },
    from: { id: fromId, language_code: 'ro' },
    message: { text },
    match: null,
    replies, dms, answers, edits,
    async reply(t, opts) { replies.push({ text: t, opts }); return {}; },
    async answerCallbackQuery(arg) { answers.push(arg); return true; },
    async editMessageText(t) { edits.push(t); return {}; },
    api: {
      async sendMessage(chatId, t) { dms.push({ chatId, text: t }); return {}; },
    },
  };
  return ctx;
}

function depsWith(dbOverrides = {}) {
  const calls = [];
  const logger = { errors: [], info(){}, warn(){}, debug(){}, error(...a) { this.errors.push(a); } };
  const db = {
    async findUserByTelegramId() { return { id: 5, language: 'ro' }; },
    async createUser(args) { calls.push(['createUser', args]); return { id: 9 }; },
    async findAgentByName() { return null; },
    async registerAgent(args) {
      calls.push(['registerAgent', args]);
      return { id: 11, name: args.name };
    },
    async revokeAgent(args) { calls.push(['revokeAgent', args]); return true; },
    async listAgents() { return []; },
    async setLanguage(...a) { calls.push(['setLanguage', ...a]); },
    async setRepliesEnabled(...a) { calls.push(['setRepliesEnabled', ...a]); },
    async isRepliesEnabled() { return true; },
    ...dbOverrides,
  };
  const config = { defaultLanguage: 'en', mcpUrl: 'https://heyhuman.felixpopovici.ro/mcp' };
  return { db, config, logger, calls };
}

test('/start funcționează în grup și creează userul cu limba implicită', async () => {
  const { bot, handlers } = makeBot();
  const { db, config, logger, calls } = depsWith({
    async findUserByTelegramId() { return null; },
  });
  registerStart(bot, { db, config, logger });
  const ctx = makeCtx({ chatType: 'supergroup', text: '/start' });
  await handlers['cmd:start'](ctx);
  assert.ok(ctx.replies.some((r) => r.opts?.reply_markup?.inline_keyboard), 'arată tastatura de limbi');
  assert.deepEqual(calls[0], ['createUser', { telegramUserId: 42, language: 'en' }]);
});

test('/agent new în grup: cheia DOAR în privat, destinația = grupul, fără cheie în grup', async () => {
  const { bot, handlers } = makeBot();
  const { db, config, logger, calls } = depsWith();
  registerAgent(bot, { db, config, logger });
  const ctx = makeCtx({ chatType: 'supergroup', text: '/agent new Claude' });

  await handlers['cmd:agent'](ctx);

  assert.equal(ctx.dms.length, 1);
  assert.equal(ctx.dms[0].chatId, 42);
  assert.match(ctx.dms[0].text, /tb_live_[0-9a-f]{32}/);
  assert.match(ctx.dms[0].text, /Mesajele acestui agent vor ajunge în: Team/);
  assert.match(ctx.dms[0].text, /Instalează-mi serverul MCP HeyHuman/);
  const groupTexts = ctx.replies.map((r) => r.text).join('\n');
  assert.doesNotMatch(groupTexts, /tb_live_/, 'cheia nu apare în mesajele publice din grup');
  assert.doesNotMatch(groupTexts, /Instalează-mi serverul MCP HeyHuman/, 'promptul nu apare în grup');
  assert.match(groupTexts, /mesaj privat/);
  assert.match(groupTexts, /Mesajele acestui agent vor ajunge în: Team/);
  assert.doesNotMatch(groupTexts, /\/link/, 'nu mai trimitem către /link');

  const reg = calls.find((c) => c[0] === 'registerAgent');
  assert.ok(reg, 'agentul e înregistrat');
  assert.equal(reg[1].userId, 5);
  assert.equal(reg[1].name, 'Claude');
  assert.equal(reg[1].chatId, -100123);
  assert.equal(reg[1].chatType, 'supergroup');
  assert.equal(reg[1].chatTitle, 'Team');
  assert.match(reg[1].apiKeyHash, /^[0-9a-f]{64}$/);
  assert.doesNotMatch(reg[1].apiKeyHash, /tb_live_/);
});

test('/agent new în privat: destinația = chatul privat, cheia apare în chat', async () => {
  const { bot, handlers } = makeBot();
  const { db, config, logger, calls } = depsWith();
  registerAgent(bot, { db, config, logger });
  const ctx = makeCtx({ chatType: 'private', fromId: 42, text: '/agent new Claude' });

  await handlers['cmd:agent'](ctx);

  assert.equal(ctx.dms.length, 0, 'în privat nu mai trimite DM separat');
  const texts = ctx.replies.map((r) => r.text).join('\n');
  assert.match(texts, /tb_live_[0-9a-f]{32}/);
  assert.match(texts, /Mesajele acestui agent vor ajunge în: chat privat/);
  assert.doesNotMatch(texts, /\/link/);

  const reg = calls.find((c) => c[0] === 'registerAgent');
  assert.ok(reg);
  assert.equal(reg[1].chatId, 42);
  assert.equal(reg[1].chatType, 'private');
  assert.equal(reg[1].chatTitle, null);
});

test('/agent new în grup fără DM posibil NU creează agentul și nu afișează cheia', async () => {
  const { bot, handlers } = makeBot();
  const { db, config, logger, calls } = depsWith();
  registerAgent(bot, { db, config, logger });
  const ctx = makeCtx({ chatType: 'group', text: '/agent new Claude' });
  ctx.api.sendMessage = async () => { throw new Error('Forbidden: bot was blocked by the user'); };

  await handlers['cmd:agent'](ctx);

  assert.equal(calls.filter((c) => c[0] === 'registerAgent').length, 0);
  const all = ctx.replies.map((r) => r.text).join('\n');
  assert.doesNotMatch(all, /tb_live_/);
  assert.match(all, /nu a fost creat/);
});

test('/agent new cu nume existent nu creează agent și cere alt nume', async () => {
  const { bot, handlers } = makeBot();
  const { db, config, logger, calls } = depsWith({
    async findAgentByName() { return { id: 3, name: 'Claude' }; },
  });
  registerAgent(bot, { db, config, logger });
  const ctx = makeCtx({ chatType: 'private', text: '/agent new Claude' });
  await handlers['cmd:agent'](ctx);
  assert.equal(calls.filter((c) => c[0] === 'registerAgent').length, 0, 'nu înregistrează duplicat');
  const all = ctx.replies.map((r) => r.text).join('\n');
  assert.match(all, /Ai deja un agent numit <b>Claude<\/b>/);
});

test('/agent revoke funcționează în grup', async () => {
  const { bot, handlers } = makeBot();
  const { db, config, logger, calls } = depsWith();
  registerAgent(bot, { db, config, logger });

  const revokeCtx = makeCtx({ chatType: 'group', text: '/agent revoke Claude' });
  await handlers['cmd:agent'](revokeCtx);
  assert.deepEqual(calls.find((c) => c[0] === 'revokeAgent')[1], { userId: 5, ref: 'Claude' });
});

test('/agents listează agenții cu destinația lor (grup și privat)', async () => {
  const { bot, handlers } = makeBot();
  const rows = [
    {
      id: 1,
      name: 'Claude',
      api_key_hash: 'a'.repeat(64),
      chat_id: -100123,
      chat_type: 'supergroup',
      chat_title: 'Team',
      last_used_at: null,
      revoked_at: null,
    },
    {
      id: 2,
      name: 'Copilot',
      api_key_hash: 'b'.repeat(64),
      chat_id: 42,
      chat_type: 'private',
      chat_title: null,
      last_used_at: null,
      revoked_at: null,
    },
  ];
  const { db, config, logger } = depsWith({ async listAgents() { return rows; } });
  registerAgents(bot, { db, config, logger });

  const ctx = makeCtx({ chatType: 'group', text: '/agents' });
  await handlers['cmd:agents'](ctx);
  const text = ctx.replies[0].text;
  assert.match(text, /🟢 <b>Claude<\/b>\n🔑 <code>aaaaaaaa<\/code> · 📍 Team\n🕒 niciodată folosit/);
  assert.match(text, /🟢 <b>Copilot<\/b>\n🔑 <code>bbbbbbbb<\/code> · 📍 chat privat\n🕒 niciodată folosit/);
  assert.equal(ctx.replies[0].opts.parse_mode, 'HTML');
  assert.ok(ctx.replies[0].opts.reply_markup.inline_keyboard[0][0].callback_data === 'm:home');

  const emptyCtx = makeCtx({ chatType: 'group', text: '/agents' });
  const empty = depsWith();
  const h2 = makeBot();
  registerAgents(h2.bot, { ...empty, config, logger });
  await h2.handlers['cmd:agents'](emptyCtx);
  assert.match(emptyCtx.replies[0].text, /Încă nu ai niciun agent.*\/agent new/);
});

test('/language în grup: nu editează mesajul comun, confirmă prin toast personal', async () => {
  const { bot, handlers } = makeBot();
  const { db, config, logger, calls } = depsWith();
  registerLanguage(bot, { db, config, logger });
  const ctx = makeCtx({ chatType: 'group' });
  ctx.match = ['lang:en', 'en'];

  await handlers.callbackQuery(ctx);

  assert.equal(ctx.edits.length, 0, 'nu editează mesajul din grup');
  assert.equal(ctx.answers.length, 1);
  assert.match(ctx.answers[0].text, /English/);
  assert.deepEqual(calls.find((c) => c[0] === 'setLanguage'), ['setLanguage', 5, 'en']);
});

test('/language în privat: dacă editarea eșuează (mesaj vechi/neschimbat) nu dă eroare generică', async () => {
  const { bot, handlers } = makeBot();
  const { db, config, logger } = depsWith();
  registerLanguage(bot, { db, config, logger });
  const ctx = makeCtx({ chatType: 'private' });
  ctx.match = ['lang:ro', 'ro'];
  ctx.editMessageText = async () => { throw new Error('Bad Request: message is not modified'); };

  await handlers.callbackQuery(ctx);

  assert.equal(logger.errors.length, 0);
  const texts = ctx.replies.map((r) => r.text).join('\n');
  assert.match(texts, /Limba a fost setată pe română\./);
  assert.doesNotMatch(texts, /Ceva n-a mers bine/);
});

test('/replies off oprește mesajele Telegram → agenți; /replies on le repornește', async () => {
  const { bot, handlers } = makeBot();
  const { db, config, logger, calls } = depsWith({
    async findUserByTelegramId() { return { id: 5, language: 'ro', replies_enabled: 1 }; },
  });
  const events = createEventBus();
  const seen = [];
  events.on(REPLIES_CHANGED, (payload) => seen.push(payload));
  registerReplies(bot, { db, config, logger, events });

  const offCtx = makeCtx({ chatType: 'private', text: '/replies off' });
  await handlers['cmd:replies'](offCtx);
  assert.deepEqual(calls.find((c) => c[0] === 'setRepliesEnabled'), ['setRepliesEnabled', 5, false]);
  assert.match(offCtx.replies[0].text, /OPRITE/);

  const onCtx = makeCtx({ chatType: 'private', text: '/replies on' });
  await handlers['cmd:replies'](onCtx);
  assert.deepEqual(calls.filter((c) => c[0] === 'setRepliesEnabled')[1], ['setRepliesEnabled', 5, true]);
  assert.match(onCtx.replies[0].text, /PORNITE/);

  // Serverul MCP e anunțat de fiecare dată (ascunde/arată tool-urile de input).
  assert.deepEqual(seen, [
    { userId: 5, enabled: false },
    { userId: 5, enabled: true },
  ]);
});

test('/replies răspunde normal chiar dacă bus-ul de evenimente e defectiv', async () => {
  const { bot, handlers } = makeBot();
  const { db, config, logger } = depsWith({
    async findUserByTelegramId() { return { id: 5, language: 'ro', replies_enabled: 1 }; },
  });
  const brokenBus = { emit() { throw new Error('bus down'); } };
  registerReplies(bot, { db, config, logger, events: brokenBus });

  const ctx = makeCtx({ chatType: 'private', text: '/replies off' });
  await handlers['cmd:replies'](ctx);
  assert.match(ctx.replies[0].text, /OPRITE/);
  assert.doesNotMatch(ctx.replies[0].text, /n-a mers bine/);
});

test('/replies (fără argument) arată starea curentă; user necunoscut e invitat la /start', async () => {
  const { bot, handlers } = makeBot();
  const { db, config, logger } = depsWith({
    async findUserByTelegramId() { return { id: 5, language: 'ro', replies_enabled: 0 }; },
    async isRepliesEnabled() { return false; },
  });
  registerReplies(bot, { db, config, logger });
  const statusCtx = makeCtx({ chatType: 'private', text: '/replies' });
  await handlers['cmd:replies'](statusCtx);
  assert.match(statusCtx.replies[0].text, /OPRITE/);

  const { bot: bot2, handlers: handlers2 } = makeBot();
  const unknown = depsWith({ async findUserByTelegramId() { return null; } });
  registerReplies(bot2, { db: unknown.db, config, logger });
  const unknownCtx = makeCtx({ chatType: 'private', text: '/replies off' });
  await handlers2['cmd:replies'](unknownCtx);
  assert.match(unknownCtx.replies[0].text, /\/start/);
  assert.equal(unknown.calls.some((c) => c[0] === 'setRepliesEnabled'), false);
});

test('guard trimite eroarea în română pentru un client cu language_code ro', async () => {
  const replies = [];
  const ctx = {
    from: { language_code: 'ro' },
    chat: { type: 'private' },
    async reply(t) { replies.push(t); },
  };
  const wrapped = guard(async () => { throw new Error('boom'); }, { error() {} });
  await wrapped(ctx, async () => {});
  assert.match(replies[0], /Ceva n-a mers bine/);
});
