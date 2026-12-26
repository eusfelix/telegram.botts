/**
 * /replies on|off [status] — controlează dacă mesajele trimise de pe Telegram
 * pot ajunge la agent (wait_for_reply / get_messages). Implicit: PORNIT.
 * Starea e doar în memorie (fără DB), se resetează la restart.
 */

import { t } from '../../i18n/index.js';
import { guard } from '../../lib/safe.js';

/** Argumentul după /replies (fără @nume_bot), lower-case. */
function repliesArg(ctx) {
  const text = ctx.message?.text ?? '';
  return text.replace(/^\/replies(?:@\w+)?\s*/i, '').trim().toLowerCase();
}

export function register(bot, deps) {
  const { state, logger } = deps;

  bot.command('replies', guard(async (ctx) => {
    if (state.isClaimed && !state.isOwner(ctx.from?.id)) {
      await ctx.reply(t(state.language, 'not_owner'));
      return;
    }

    const lang = state.language;
    const arg = repliesArg(ctx);
    if (arg === 'off') {
      state.setRepliesEnabled(false);
      await ctx.reply(t(lang, 'replies_disabled'));
      return;
    }
    if (arg === 'on') {
      state.setRepliesEnabled(true);
      await ctx.reply(t(lang, 'replies_enabled'));
      return;
    }
    if (arg === '' || arg === 'status') {
      await ctx.reply(t(lang, state.repliesEnabled ? 'replies_status_on' : 'replies_status_off'));
      return;
    }
    await ctx.reply(t(lang, 'usage_replies'));
  }, logger));
}