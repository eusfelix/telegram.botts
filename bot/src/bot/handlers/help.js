/**
 * /help — lista comenzilor, grupată, în limba userului (sau limba implicită).
 */

import { guard } from '../../lib/safe.js';
import { helpView, sendView } from '../views.js';

export function register(bot, deps) {
  const { db, config, logger } = deps;

  bot.command('help', guard(async (ctx) => {
    const user = ctx.from ? await db.findUserByTelegramId(ctx.from.id) : null;
    const lang = user?.language ?? config.defaultLanguage;
    await sendView(ctx, helpView(lang));
  }, logger));
}
