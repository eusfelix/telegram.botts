/**
 * Teste pentru ecranele/meniurile botului: escape HTML, paritate EN/RO,
 * tag-uri HTML echilibrate, butoanele de meniu și profilul botului.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { escapeHtml } from '../src/lib/html.js';
import { th } from '../src/i18n/index.js';
import { agentsView, helpView, homeView, repliesView, sendView } from '../src/bot/views.js';
import { register as registerMenu } from '../src/bot/handlers/menu.js';
import { MENU_CALLBACK_RE } from '../src/bot/keyboards.js';
import { setupBotProfile, COMMANDS, DESCRIPTION, SHORT_DESCRIPTION } from '../src/bot/profile.js';
import { createEventBus, REPLIES_CHANGED } from '../src/lib/events.js';

const require = createRequire(import.meta.url);
const catalogs = { en: require('../src/i18n/en.json'), ro: require('../src/i18n/ro.json') };

/** Doar <b> <i> <s> <code> <pre> sunt permise și trebuie închise corect. */
function assertValidTelegramHtml(html) {
  const stack = [];
  for (const m of html.matchAll(/<(\/?)([a-z]+)>|[<>]/g)) {
    assert.ok(m[2], `< sau > neescapat în: ${html}`);
    assert.ok(['b', 'i', 's', 'code', 'pre'].includes(m[2]), `tag nepermis ${m[2]}`);
    if (m[1]) assert.equal(stack.pop(), m[2], `tag neînchis corect în: ${html}`);
    else stack.push(m[2]);
  }
  assert.equal(stack.length, 0, `tag-uri rămase deschise în: ${html}`);
}

test('escapeHtml escapează &, < și >', () => {
  assert.equal(escapeHtml('<a href="x">&</a>'), '&lt;a href="x"&gt;&amp;&lt;/a&gt;');
  assert.equal(escapeHtml(null), '');
});

test('catalogurile EN și RO au exact aceleași chei', () => {
  assert.deepEqual(Object.keys(catalogs.en).sort(), Object.keys(catalogs.ro).sort());
});

test('textele HTML din catalog au tag-uri valide (EN + RO)', () => {
  const htmlKeys = ['start_welcome', 'home', 'help', 'agent_registered', 'no_agents', 'usage_agent_new',
    'usage_replies', 'replies_status_on', 'replies_status_off', 'agents_title', 'agent_prompt_intro'];
  for (const lang of ['en', 'ro']) {
    for (const key of htmlKeys) {
      assertValidTelegramHtml(th(lang, key, { count: 1, name: 'x', chat: 'y', key: 'k' }));
    }
  }
});

test('th escapează valorile param (nume/titlu cu HTML nu sparg mesajul)', () => {
  const out = th('en', 'agent_registered', { name: '<b>X&Y', chat: '</code>Grup', key: 'tb_live_1' });
  assert.match(out, /Agent &lt;b&gt;X&amp;Y/);
  assert.match(out, /&lt;\/code&gt;Grup/);
  assertValidTelegramHtml(out);
});

test('agentsView: nume ostile sunt escapate, revocații marcați, are „← Meniu"', () => {
  const view = agentsView('en', [
    { name: '<script>', api_key_hash: 'abcdef012345', chat_id: 1, chat_type: 'private', last_used_at: null, revoked_at: null },
    { name: 'Old', api_key_hash: '99999999aa', chat_id: -5, chat_type: 'group', chat_title: 'A & <B>', last_used_at: '2026-01-02T03:04:05Z', revoked_at: '2026-01-03' },
  ]);
  assertValidTelegramHtml(view.text);
  assert.match(view.text, /&lt;script&gt;/);
  assert.match(view.text, /A &amp; &lt;B&gt;/);
  assert.match(view.text, /<s>Old<\/s> · <i>revoked<\/i>/);
  assert.match(view.text, /2026-01-02 03:04/);
  assert.equal(view.reply_markup.inline_keyboard.at(-1)[0].callback_data, 'm:home');
});

test('agentsView: lista lungă rămâne sub limita Telegram', () => {
  const agents = Array.from({ length: 200 }, (_, i) => ({
    name: `agent-${i}-${'x'.repeat(50)}`, api_key_hash: 'a'.repeat(64), chat_id: 1, chat_type: 'private',
  }));
  const view = agentsView('ro', agents);
  assert.ok(view.text.length < 4096);
  assert.match(view.text, /… și încă \d+/);
  assertValidTelegramHtml(view.text);
});

test('homeView: 4 butoane cu callback_data valid; help/replies au „← Meniu"', () => {
  const buttons = homeView('en').reply_markup.inline_keyboard.flat();
  assert.equal(buttons.length, 4);
  for (const b of buttons) assert.match(b.callback_data, MENU_CALLBACK_RE);
  assert.ok(helpView('ro').reply_markup.inline_keyboard.flat().some((b) => b.callback_data === 'm:home'));
  const on = repliesView('en', true).reply_markup.inline_keyboard[0][0];
  const off = repliesView('en', false).reply_markup.inline_keyboard[0][0];
  assert.equal(on.callback_data, 'm:r:off');
  assert.equal(off.callback_data, 'm:r:on');
});

function menuCtx({ chatType = 'private', match }) {
  const out = { replies: [], edits: [], answers: [] };
  return {
    out,
    ctx: {
      chat: { id: 42, type: chatType },
      from: { id: 42 },
      match: [match, match.slice(2)],
      async reply(text, opts) { out.replies.push({ text, opts }); },
      async editMessageText(text, opts) { out.edits.push({ text, opts }); },
      async answerCallbackQuery(a) { out.answers.push(a); },
    },
  };
}

function menuHarness(user = { id: 5, language: 'en' }) {
  let handler;
  const calls = [];
  const events = createEventBus();
  const seen = [];
  events.on?.(REPLIES_CHANGED, (e) => seen.push(e));
  const db = {
    async findUserByTelegramId() { return user; },
    async listAgents() { return []; },
    async setRepliesEnabled(...a) { calls.push(a); },
    async isRepliesEnabled() { return true; },
  };
  registerMenu({ callbackQuery(re, h) { handler = h; } }, {
    db, events, config: { defaultLanguage: 'en' }, logger: { error() {} },
  });
  return { handler, calls, seen };
}

test('meniu în privat editează mesajul; în grup trimite mesaj nou', async () => {
  const { handler } = menuHarness();
  const priv = menuCtx({ match: 'm:help' });
  await handler(priv.ctx);
  assert.equal(priv.out.edits.length, 1);
  assert.equal(priv.out.edits[0].opts.parse_mode, 'HTML');
  assert.equal(priv.out.replies.length, 0);

  const grp = menuCtx({ chatType: 'supergroup', match: 'm:help' });
  await handler(grp.ctx);
  assert.equal(grp.out.edits.length, 0);
  assert.equal(grp.out.replies.length, 1);
});

test('butonul de comutare replies persistă starea și emite evenimentul', async () => {
  const { handler, calls, seen } = menuHarness();
  const { ctx, out } = menuCtx({ match: 'm:r:off' });
  await handler(ctx);
  assert.deepEqual(calls, [[5, false]]);
  assert.equal(seen.length, 1);
  assert.deepEqual(seen[0], { userId: 5, enabled: false });
  assert.match(out.edits[0].text, /OFF/);
  assert.match(out.answers[0].text, /OFF/);
});

test('meniu fără cont: doar toast, nicio modificare', async () => {
  const { handler, calls } = menuHarness(null);
  const { ctx, out } = menuCtx({ match: 'm:r:on' });
  await handler(ctx);
  assert.equal(calls.length, 0);
  assert.equal(out.edits.length + out.replies.length, 0);
  assert.match(out.answers[0].text, /\/start/);
});

test('sendView: „message is not modified" nu duce la mesaj duplicat', async () => {
  const replies = [];
  const ctx = {
    chat: { type: 'private' },
    async editMessageText() { throw new Error('Bad Request: message is not modified'); },
    async reply(t) { replies.push(t); },
  };
  await sendView(ctx, { text: 'x', reply_markup: undefined }, { edit: true });
  assert.equal(replies.length, 0);
});

test('profilul botului: comenzi valide, limite Telegram respectate, apeluri per limbă', async () => {
  for (const lang of Object.keys(COMMANDS)) {
    for (const c of COMMANDS[lang]) {
      assert.match(c.command, /^[a-z0-9_]{1,32}$/);
      assert.ok(c.description.length >= 1 && c.description.length <= 256);
    }
    assert.ok(DESCRIPTION[lang].length <= 512);
    assert.ok(SHORT_DESCRIPTION[lang].length <= 120);
  }
  const calls = [];
  const rec = (name) => async (...a) => { calls.push([name, ...a]); return true; };
  const res = await setupBotProfile({
    setMyCommands: rec('cmds'), setMyDescription: rec('desc'), setMyShortDescription: rec('short'),
  });
  assert.equal(res.failed, 0);
  assert.ok(calls.some((c) => c[0] === 'cmds' && c[2].language_code === 'ro'));
  assert.ok(calls.some((c) => c[0] === 'cmds' && Object.keys(c[2]).length === 0));
});

test('profilul botului: erorile API nu aruncă', async () => {
  const warns = [];
  const fail = async () => { throw new Error('boom'); };
  const res = await setupBotProfile(
    { setMyCommands: fail, setMyDescription: fail, setMyShortDescription: fail },
    { warn: (...a) => warns.push(a) }
  );
  assert.equal(res.ok, 0);
  assert.equal(warns.length, 1);
});
