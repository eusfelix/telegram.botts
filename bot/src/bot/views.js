/**
 * Ecranele botului (text HTML + tastatură inline), partajate între comenzi
 * (/start, /help, /agents, /replies, /language) și butoanele de meniu (m:*).
 * Tot ce nu vine din catalogul i18n trece prin escapeHtml/th.
 */

import { t, th } from '../i18n/index.js';
import { escapeHtml } from '../lib/html.js';
import { destinationLabel } from './destination.js';
import { homeKeyboard, backKeyboard, languageKeyboard, repliesKeyboard } from './keyboards.js';

/** Limita Telegram e 4096 de caractere; lăsăm marjă pentru titlu/subsol. */
const MAX_BODY = 3600;

/** Timestamp (Date sau string din mysql2) → „YYYY-MM-DD HH:MM" (UTC), pentru afișare. */
export function formatTimestamp(value) {
  if (value == null) return null;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toISOString().slice(0, 16).replace('T', ' ');
}

export function homeView(lang, { hint = false } = {}) {
  const text = th(lang, 'home') + (hint ? `\n\n${th(lang, 'hint_register_agent')}` : '');
  return { text, reply_markup: homeKeyboard(lang) };
}

export function helpView(lang) {
  return { text: th(lang, 'help'), reply_markup: backKeyboard(lang) };
}

export function languageView(lang) {
  return {
    text: th(lang, 'choose_language'),
    reply_markup: languageKeyboard({ current: lang, lang, withBack: true }),
  };
}

export function repliesView(lang, enabled, { changed = false } = {}) {
  const key = changed
    ? enabled ? 'replies_enabled' : 'replies_disabled'
    : enabled ? 'replies_status_on' : 'replies_status_off';
  return { text: th(lang, key), reply_markup: repliesKeyboard(lang, enabled) };
}

export function agentsView(lang, agents) {
  if (!agents || agents.length === 0) {
    return { text: th(lang, 'no_agents'), reply_markup: backKeyboard(lang) };
  }

  const blocks = [];
  let used = 0;
  for (const agent of agents) {
    const fingerprint = agent.api_key_hash ? agent.api_key_hash.slice(0, 8) : '—';
    const lastUsed = formatTimestamp(agent.last_used_at);
    const usage = lastUsed
      ? th(lang, 'agent_last_used', { date: lastUsed })
      : th(lang, 'agent_never_used');
    const destination = th(lang, 'agent_destination', { chat: destinationLabel(lang, agent) });
    const name = escapeHtml(agent.name);
    const head = agent.revoked_at
      ? `⚫ <s>${name}</s> · <i>${escapeHtml(t(lang, 'agent_revoked_tag'))}</i>`
      : `🟢 <b>${name}</b>`;
    const block = `${head}\n🔑 <code>${escapeHtml(fingerprint)}</code> · ${destination}\n${usage}`;
    if (used + block.length > MAX_BODY) break;
    blocks.push(block);
    used += block.length + 2;
  }

  const hidden = agents.length - blocks.length;
  const parts = [th(lang, 'agents_title', { count: agents.length }), blocks.join('\n\n')];
  if (hidden > 0) parts.push(th(lang, 'agents_more', { count: hidden }));
  parts.push(th(lang, 'agents_footer'));
  return { text: parts.join('\n\n'), reply_markup: backKeyboard(lang) };
}

/**
 * Trimite un ecran. Cu `edit` și în chat privat încearcă întâi editarea
 * mesajului cu butonul (navigare fără zgomot); în grupuri sau la eșec trimite
 * mesaj nou — în grup mesajul comun nu se editează (îl văd și ceilalți membri).
 */
export async function sendView(ctx, view, { edit = false } = {}) {
  const extra = { parse_mode: 'HTML', reply_markup: view.reply_markup };
  if (edit && ctx.chat?.type === 'private') {
    try {
      await ctx.editMessageText(view.text, extra);
      return;
    } catch (err) {
      // Același conținut (dublu-tap): nimic de făcut.
      if (/message is not modified/i.test(String(err?.message ?? err))) return;
      // Mesaj vechi/șters: cădem pe mesaj nou.
    }
  }
  await ctx.reply(view.text, extra);
}
