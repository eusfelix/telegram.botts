/**
 * /status — arată botul, transportul MCP, ownership-ul, chat-ul destinație și
 * starea /replies. Vizibil ownerului (sau de oricine cât timp nu e revendicat).
 */

import { t } from '../../i18n/index.js';
import { guard } from '../../lib/safe.js';

export function register(bot, deps) {
  const { state, config, logger } = deps;

  bot.command('status', guard(async (ctx) => {
    if (state.isClaimed && !state.isOwner(ctx.from?.id)) {
      await ctx.reply(t(state.language, 'not_owner'));
      return;
    }

    const lang = state.language;
    const botUsername = ctx.me?.username ? `@${ctx.me.username}` : 'unknown';
    const owner = state.isClaimed ? String(state.userId) : t(lang, 'owner_not_set');
    const chat =
      state.chatId !== null && state.chatId !== undefined
        ? String(state.chatId)
        : t(lang, 'chat_not_set');
    const repliesWord = state.repliesEnabled
      ? t(lang, 'replies_on_word')
      : t(lang, 'replies_off_word');

    const lines = [
      t(lang, 'status_bot', { username: botUsername }),
      t(lang, 'status_transport', { transport: config.transport }),
      t(lang, 'status_owner', { owner }),
      t(lang, 'status_chat', { chat }),
      t(lang, 'status_replies', { state: repliesWord }),
    ];
    await ctx.reply(lines.join('\n'));
  }, logger));
}