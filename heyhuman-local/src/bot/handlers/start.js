/**
 * /start — revendică ownership-ul botului (dacă e liber) și afișă bunvenitul +
 * keyboard-ul de limbă. În modul locked (OWNER_TELEGRAM_ID setat), doar ownerul
 * fixat e acceptat; în modul liber, primul care dă /start devine owner și se
 * blochează pe el (până la restart).
 */

import { t } from '../../i18n/index.js';
import { guard } from '../../lib/safe.js';
import { languageKeyboard } from '../keyboards.js';

export function register(bot, deps) {
  const { state, logger } = deps;

  bot.command('start', guard(async (ctx) => {
    const telegramId = ctx.from?.id;
    if (telegramId === undefined || telegramId === null) return;

    const res = state.claim({ telegramId, chatId: ctx.chat?.id ?? null });
    const lang = state.language;

    if (!res.ok) {
      await ctx.reply(t(lang, res.reason === 'not_owner' ? 'not_owner' : 'already_owned'));
      return;
    }

    const botUsername = ctx.me?.username ? `@${ctx.me.username}` : 'the bot';
    if (res.claimed) await ctx.reply(t(lang, 'owner_claimed'));
    await ctx.reply(t(lang, 'welcome', { bot: botUsername }));
    await ctx.reply(t(lang, 'choose_language'), { reply_markup: languageKeyboard() });
  }, logger));
}