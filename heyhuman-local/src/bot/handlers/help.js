/**
 * /help — lista comenzilor, în limba ownerului.
 */

import { t } from '../../i18n/index.js';
import { guard } from '../../lib/safe.js';

export function register(bot, deps) {
  const { state, logger } = deps;

  bot.command('help', guard(async (ctx) => {
    await ctx.reply(t(state.language, 'help'));
  }, logger));
}