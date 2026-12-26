/**
 * /replies on|off [status] — controlează dacă mesajele trimise de pe Telegram
 * pot ajunge la agenții userului (wait_for_reply / get_messages).
 * Implicit: PORNIT (replies_enabled = 1). Oprirea e per user și persistă în DB.
 * Aceleași acțiuni sunt disponibile și din butoanele de meniu (menu.js).
 */

import { th } from '../../i18n/index.js';
import { guard } from '../../lib/safe.js';
import { REPLIES_CHANGED } from '../../lib/events.js';
import { repliesView, sendView } from '../views.js';

/** Argumentul după /replies (fără @nume_bot), lower-case. */
function repliesArg(ctx) {
  const text = ctx.message?.text ?? '';
  return text.replace(/^\/replies(?:@\w+)?\s*/i, '').trim().toLowerCase();
}

/**
 * Best-effort: anunță serverul MCP să ascunde/arată tool-urile de input ale
 * sesiunilor userului (bus-ul intern din lib/events.js). Un emititor fără
 * ascultători sau un ascultător defectiv nu trebuie să strice răspunsul botului.
 */
function emitRepliesChanged(events, userId, enabled) {
  try {
    events?.emit(REPLIES_CHANGED, { userId, enabled });
  } catch {
    // zgomot ignerat: starea e deja persistată în DB + enforcement-ul de la apel
  }
}

/** Persistă noua stare + anunță MCP (folosit de comandă și de butoane). */
export async function applyReplies({ db, events }, userId, enabled) {
  await db.setRepliesEnabled(userId, enabled);
  emitRepliesChanged(events, userId, enabled);
}

/** Starea curentă a răspunsurilor pentru user. */
export async function isRepliesOn(db, user) {
  return typeof db.isRepliesEnabled === 'function'
    ? await db.isRepliesEnabled(user.id)
    : user.replies_enabled === undefined || Number(user.replies_enabled) !== 0;
}

export function register(bot, deps) {
  const { db, config, logger } = deps;

  bot.command('replies', guard(async (ctx) => {
    const user = ctx.from ? await db.findUserByTelegramId(ctx.from.id) : null;
    const lang = user?.language ?? config.defaultLanguage;
    if (!user) {
      await ctx.reply(th(lang, 'start_first'), { parse_mode: 'HTML' });
      return;
    }

    const arg = repliesArg(ctx);
    if (arg === 'off' || arg === 'on') {
      const enabled = arg === 'on';
      await applyReplies(deps, user.id, enabled);
      await sendView(ctx, repliesView(lang, enabled, { changed: true }));
      return;
    }
    if (arg === '' || arg === 'status') {
      await sendView(ctx, repliesView(lang, await isRepliesOn(db, user)));
      return;
    }
    await ctx.reply(th(lang, 'usage_replies'), { parse_mode: 'HTML' });
  }, logger));
}
