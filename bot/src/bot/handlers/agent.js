/**
 * /agent new <nume...> — înregistrează un agent cu cheie nouă (afișată o singură dată).
 *   Agentul va trimite mesajele în chatul în care a fost creat (privat sau grup).
 *   În grup cheia + promptul se trimit în privat celui care a rulat comanda;
 *   dacă DM-ul eșuează, agentul nu se creează.
 * /agent revoke <nume|id> — revocă un agent; cheia lui nu mai funcționează.
 * Cheia se stochează doar ca hash SHA-256; la pierdere → revoke + agent nou.
 */

import { t, th } from '../../i18n/index.js';
import { escapeHtml } from '../../lib/html.js';
import { guard } from '../../lib/safe.js';
import { generateApiKey, hashApiKey } from '../../lib/keys.js';
import { destinationLabel } from '../destination.js';

/** Textul după comanda /agent (fără @numele_bot), împărțit în subcomandă + rest. */
function agentArgs(ctx) {
  const text = ctx.message?.text ?? '';
  const rest = text.replace(/^\/agent(?:@\w+)?\s*/i, '').trim();
  const [sub = '', ...words] = rest.split(/\s+/);
  return { sub: sub.toLowerCase(), rest: words.join(' ') };
}

export function register(bot, deps) {
  const { db, config, logger } = deps;

  bot.command('agent', guard(async (ctx) => {
    const user = ctx.from ? await db.findUserByTelegramId(ctx.from.id) : null;
    const lang = user?.language ?? config.defaultLanguage;

    if (!user) {
      await ctx.reply(th(lang, 'start_first'), { parse_mode: 'HTML' });
      return;
    }

    const { sub, rest } = agentArgs(ctx);

    if (sub === 'new') {
      // Numele = restul mesajului, trunchiat la 64 de caractere (limita din schemă).
      const name = Array.from(rest.trim()).slice(0, 64).join('');
      if (!name) {
        await ctx.reply(th(lang, 'usage_agent_new'), { parse_mode: 'HTML' });
        return;
      }
      // Nume unice per user: refuză duplicatele înainte de a genera o cheie.
      const existing = await db.findAgentByName(user.id, name);
      if (existing) {
        await ctx.reply(th(lang, 'agent_name_taken', { name }), { parse_mode: 'HTML' });
        return;
      }
      if (!ctx.chat || ctx.chat.id === undefined || ctx.chat.id === null) {
        await ctx.reply(t(lang, 'error_generic'));
        return;
      }

      // Destinația agentului = chatul în care a fost rulat /agent new.
      const destination = {
        chat_id: ctx.chat.id,
        chat_type: ctx.chat.type,
        chat_title: ctx.chat.title ?? null,
      };
      const chatLabel = destinationLabel(lang, destination);
      const apiKey = generateApiKey();
      const keyText = th(lang, 'agent_registered', { name, key: apiKey, chat: chatLabel });
      // Promptul gata de copiat în agentul AI: verifică instalarea existentă,
      // întreabă înainte de modificări, instalează și verifică cu get_me.
      // Promptul stă într-un bloc <pre> (apăsare = copiere), cu conținutul escapat.
      const promptText = `${th(lang, 'agent_prompt_intro')}\n\n<pre>${escapeHtml(
        t(lang, 'agent_prompt', { key: apiKey, url: config.mcpUrl })
      )}</pre>`;
      const isPrivate = ctx.chat.type === 'private';

      if (!isPrivate) {
        // În grup cheia NU se afișează public: se trimite în privat către cel
        // care a cerut-o. Dacă DM-ul eșuează, nu înregistrăm agentul deloc
        // (cheia nu se poate recupera — e stocată doar ca hash).
        try {
          await ctx.api.sendMessage(ctx.from.id, `${keyText}\n\n${promptText}`, { parse_mode: 'HTML' });
        } catch {
          await ctx.reply(th(lang, 'agent_key_dm_failed'), { parse_mode: 'HTML' });
          return;
        }
      }

      const agent = await db.registerAgent({
        userId: user.id,
        name,
        apiKeyHash: hashApiKey(apiKey),
        chatId: destination.chat_id,
        chatType: destination.chat_type,
        chatTitle: destination.chat_title,
      });

      if (isPrivate) {
        await ctx.reply(keyText, { parse_mode: 'HTML' });
        await ctx.reply(promptText, { parse_mode: 'HTML' });
      } else {
        await ctx.reply(th(lang, 'agent_key_sent_dm', { name: agent.name, chat: chatLabel }), { parse_mode: 'HTML' });
      }
      return;
    }

    if (sub === 'revoke') {
      const ref = rest.trim();
      if (!ref) {
        await ctx.reply(th(lang, 'usage_agent_new'), { parse_mode: 'HTML' });
        return;
      }
      const revoked = await db.revokeAgent({ userId: user.id, ref });
      await ctx.reply(th(lang, revoked ? 'agent_revoked' : 'agent_not_found'), { parse_mode: 'HTML' });
      return;
    }

    // /agent gol sau subcomandă necunoscută → utilizare corectă.
    await ctx.reply(th(lang, 'usage_agent_new'), { parse_mode: 'HTML' });
  }, logger));
}
