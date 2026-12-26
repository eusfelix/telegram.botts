/**
 * /start — prima interacțiune, funcționează și în privat și în grupuri.
 * Utilizator nou: îl creează cu limba implicită și arată bun-venit + alegerea
 * limbii (selecția efectivă se face în language.js, callback lang:<cod>).
 * Utilizator existent: arată direct meniul principal.
 */

import { th } from '../../i18n/index.js';
import { guard } from '../../lib/safe.js';
import { languageKeyboard } from '../keyboards.js';
import { homeView, sendView } from '../views.js';

export function register(bot, deps) {
  const { db, config, logger } = deps;

  bot.command('start', guard(async (ctx) => {
    const defaultLang = config.defaultLanguage;
    const user = ctx.from ? await db.findUserByTelegramId(ctx.from.id) : null;
    const lang = user?.language ?? defaultLang;

    // Contul și limba țin de utilizator (ctx.from), nu de chat — deci merge și în grup.
    if (!user) {
      await db.createUser({ telegramUserId: ctx.from.id, language: defaultLang });
      await ctx.reply(th(lang, 'start_welcome'), {
        parse_mode: 'HTML',
        reply_markup: languageKeyboard({ current: lang, lang }),
      });
      return;
    }

    await sendView(ctx, homeView(lang));
  }, logger));
}
