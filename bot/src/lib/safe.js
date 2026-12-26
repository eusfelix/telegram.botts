/**
 * Envolver pentru handlere: orice eroare neverapă devine un mesaj de eroare
 * prietenos + log, fără să doboare procesul (important pe Enhance, unde
 * logul worker-ului păstrează doar ultima tentativă).
 */

import { t } from '../i18n/index.js';

/**
 * @param {(ctx: any, next: any) => Promise<void>} handler
 * @param {{ error: (...args: any[]) => void }} [logger]
 */
export function guard(handler, logger) {
  return async (ctx, next) => {
    try {
      await handler(ctx, next);
    } catch (err) {
      logger?.error('Handler error:', err?.message ?? err);
      // Cel mai bun fallback: limba clientului Telegram (ro / restul → en).
      const code = ctx.from?.language_code;
      const lang = typeof code === 'string' && code.toLowerCase().startsWith('ro') ? 'ro' : 'en';
      try {
        await ctx.reply(t(lang, 'error_generic'));
      } catch {
        // ctx poate fi inv Valid (ex. callback expirat) — nu avem ce face
      }
    }
  };
}