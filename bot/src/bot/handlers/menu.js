/**
 * Butoanele meniului principal (callback_data m:<acțiune>) — navigare între
 * aceleași ecrane ca și comenzile, cu „← Meniu" înapoi. Fiecare acțiune
 * lucrează doar pe contul celui care apasă (ctx.from), ca și comenzile.
 */

import { t } from '../../i18n/index.js';
import { guard } from '../../lib/safe.js';
import { MENU_CALLBACK_RE } from '../keyboards.js';
import { applyReplies, isRepliesOn } from './replies.js';
import {
  homeView,
  helpView,
  languageView,
  agentsView,
  repliesView,
  sendView,
} from '../views.js';

export function register(bot, deps) {
  const { db, config, logger } = deps;

  bot.callbackQuery(MENU_CALLBACK_RE, guard(async (ctx) => {
    const action = ctx.match[1];
    const user = ctx.from ? await db.findUserByTelegramId(ctx.from.id) : null;
    const lang = user?.language ?? config.defaultLanguage;

    // Fără cont (buton vechi / user nou): trimite la /start, fără alte efecte.
    if (!user) {
      await ctx.answerCallbackQuery({ text: t(lang, 'start_first').replace(/^👋 /, '') });
      return;
    }

    switch (action) {
      case 'r:on':
      case 'r:off': {
        const enabled = action === 'r:on';
        await applyReplies(deps, user.id, enabled);
        await ctx.answerCallbackQuery({ text: t(lang, enabled ? 'toast_replies_on' : 'toast_replies_off') });
        await sendView(ctx, repliesView(lang, enabled, { changed: true }), { edit: true });
        return;
      }
      case 'agents':
        await ctx.answerCallbackQuery();
        await sendView(ctx, agentsView(lang, await db.listAgents(user.id)), { edit: true });
        return;
      case 'replies':
        await ctx.answerCallbackQuery();
        await sendView(ctx, repliesView(lang, await isRepliesOn(db, user)), { edit: true });
        return;
      case 'lang':
        await ctx.answerCallbackQuery();
        await sendView(ctx, languageView(lang), { edit: true });
        return;
      case 'help':
        await ctx.answerCallbackQuery();
        await sendView(ctx, helpView(lang), { edit: true });
        return;
      default: // home
        await ctx.answerCallbackQuery();
        await sendView(ctx, homeView(lang), { edit: true });
    }
  }, logger));
}
