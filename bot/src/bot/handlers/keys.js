/**
 * /keys — alias istoric: în modelul nou cheile aparțin agenților, nu userului,
 * deci comandă doar spre /agents.
 */

import { th } from '../../i18n/index.js';
import { guard } from '../../lib/safe.js';

export function register(bot, deps) {
  const { db, config, logger } = deps;

  bot.command('keys', guard(async (ctx) => {
    const user = ctx.from ? await db.findUserByTelegramId(ctx.from.id) : null;
    const lang = user?.language ?? config.defaultLanguage;
    await ctx.reply(th(lang, 'keys_moved'), { parse_mode: 'HTML' });
  }, logger));
}
