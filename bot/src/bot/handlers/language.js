/**
 * /language + callback-urile lang:<cod> — selectare/schimbare de limbă.
 * În modelul nou nu se mai generează chei aici: cheia aparține agentului (/agent new).
 */

import { t, availableLanguages } from '../../i18n/index.js';
import { guard } from '../../lib/safe.js';
import { languageView, homeView, sendView } from '../views.js';

export function register(bot, deps) {
  const { db, config, logger } = deps;

  // /language — reafișează keyboard-ul de limbi în limba curentă.
  bot.command('language', guard(async (ctx) => {
    if (!ctx.from) return;
    const user = await db.findUserByTelegramId(ctx.from.id);
    const lang = user?.language ?? config.defaultLanguage;
    await sendView(ctx, languageView(lang));
  }, logger));

  // Butoanele din keyboard: lang:en, lang:ro, ...
  bot.callbackQuery(/^lang:(\w+)$/, guard(async (ctx) => {
    const requested = ctx.match[1];
    const user = ctx.from ? await db.findUserByTelegramId(ctx.from.id) : null;
    const currentLang = user?.language ?? config.defaultLanguage;

    // Limbă indisponibilă (buton vechi/manual) → notificare, fără modificări.
    if (!availableLanguages().includes(requested)) {
      await ctx.answerCallbackQuery({ text: t(currentLang, 'invalid_language') });
      return;
    }

    // Utilizator nou → creează contul (limba aleasă devine limba lui);
    // existent → doar actualizează limba.
    if (!user) {
      await db.createUser({ telegramUserId: ctx.from.id, language: requested });
    } else {
      await db.setLanguage(user.id, requested);
    }

    await ctx.answerCallbackQuery(
      ctx.chat?.type === 'private' ? undefined : { text: t(requested, 'language_set') }
    );
    // În privat mesajul cu tastatură devine confirmarea; în grup NU îl edităm
    // (tastatura rămâne disponibilă și pentru ceilalți membri — fiecare își
    // setează propria limbă prin toast-ul personal din answerCallbackQuery).
    if (ctx.chat?.type === 'private') {
      // Mesajul poate fi deja editat (aceeași limbă) sau prea vechi pentru editare:
      // nu tratăm asta ca eroare; confirmarea merge ca mesaj nou.
      try {
        await ctx.editMessageText(`✅ ${t(requested, 'language_set')}`);
      } catch {
        try {
          await ctx.reply(`✅ ${t(requested, 'language_set')}`);
        } catch { /* best-effort */ }
      }
      // Meniul principal în noua limbă; utilizatorii fără agenți primesc și pasul următor.
      const agents = await db.listAgents?.(user?.id ?? (await db.findUserByTelegramId(ctx.from.id))?.id);
      await sendView(ctx, homeView(requested, { hint: !agents || agents.length === 0 }));
    }
  }, logger));
}
