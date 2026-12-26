/**
 * /setup — cum conectezi agentul tău AI la acest server MCP.
 * În modul http: afișează URL-ul + indiciul despre cheia Bearer ( cheia în sine
 * NU se afișează — e în env-ul serverului). În modul stdio: indică comanda de
 * pornire ca server local.
 */

import { t } from '../../i18n/index.js';
import { guard } from '../../lib/safe.js';

export function register(bot, deps) {
  const { state, config, logger } = deps;

  bot.command('setup', guard(async (ctx) => {
    if (state.isClaimed && !state.isOwner(ctx.from?.id)) {
      await ctx.reply(t(state.language, 'not_owner'));
      return;
    }

    const lang = state.language;
    if (config.transport === 'http') {
      const url = config.publicUrl || `http://${config.host === '0.0.0.0' ? '127.0.0.1' : config.host}:${config.port}/mcp`;
      await ctx.reply(t(lang, 'setup_http', { url }));
    } else {
      await ctx.reply(t(lang, 'setup_stdio'));
    }
  }, logger));
}