/**
 * /agents — lista agenților utilizatorului: nume, fingerprint (primele 8 din hash),
 * destinația (chatul în care a fost creat), ultima folosire (sau „niciodată")
 * și marcaj pentru agenții revocați. Ecranul e construit în views.js.
 */

import { th } from '../../i18n/index.js';
import { guard } from '../../lib/safe.js';
import { agentsView, sendView } from '../views.js';

export function register(bot, deps) {
  const { db, config, logger } = deps;

  bot.command('agents', guard(async (ctx) => {
    const user = ctx.from ? await db.findUserByTelegramId(ctx.from.id) : null;
    const lang = user?.language ?? config.defaultLanguage;

    if (!user) {
      await ctx.reply(th(lang, 'start_first'), { parse_mode: 'HTML' });
      return;
    }

    await sendView(ctx, agentsView(lang, await db.listAgents(user.id)));
  }, logger));
}
