/**
 * Selectarea limbii (callback `lang:<cod>` de pe keyboard-ul de la /start).
 * Limba se păstrează doar în memorie (fără DB), se resetează la restart.
 */

import { t, availableLanguages } from '../../i18n/index.js';
import { guard } from '../../lib/safe.js';

/** Regex pentru callback_data: lang:<cod> (cod de 2 litere). */
export const LANGUAGE_CALLBACK_RE = /^lang:([a-z]{2})$/;

export function register(bot, deps) {
  const { state, logger } = deps;

  bot.callbackQuery(LANGUAGE_CALLBACK_RE, guard(async (ctx) => {
    const code = ctx.match[1];
    if (!availableLanguages().includes(code)) {
      await ctx.answerCallbackQuery({ text: t(state.language, 'error_generic') });
      return;
    }
    state.setLanguage(code);
    await ctx.answerCallbackQuery({ text: t(code, 'language_set') });
    // Scoatem tastatura de limbă (best-effort).
    try {
      await ctx.editMessageReplyMarkup({ inline_keyboard: [] });
    } catch {
      // Best-effort: mesajul poate fi vechi/șters — nu e grav.
    }
  }, logger));
}