/**
 * Butoanele întrebărilor de pe Telegram (tool-ul MCP `ask_question`).
 *
 * Fiecare opțiune e un buton inline cu callback_data `tq:<qid>:<index>`.
 * Când userul apasă:
 * - întrebarea e rezolvată în question-store (primul răspuns câștigă);
 * - userul primește un toast de confirmare (în limba lui din DB);
 * - mesajul-întrebare e editat (best-effort) cu „✅ <opțiune>" și fără butoane,
 *   ca toată lumea din chat să vadă că întrebarea are deja răspuns.
 *
 * Răspunsul prin text (reply liber la mesajul-întrebare) nu trece prin aici,
 * ci prin middleware-ul de mesaje intrate (bot.js → resolveByReply), care
 * folosește și helper-ul markQuestionAnswered de mai jos pentru editare.
 */

import { t } from '../../i18n/index.js';
import { guard } from '../../lib/safe.js';

/** Regex pentru callback_data: tq:<qid>:<index> (qid = hex de 4..32 caractere). */
export const QUESTION_CALLBACK_RE = /^tq:([0-9a-f]{4,32}):(\d{1,3})$/;

/** Limba userului care apasă/răspunde (din DB, cu fallback pe limba implicită). */
async function languageOf(ctx, deps) {
  const user = ctx.from ? await deps.db?.findUserByTelegramId?.(ctx.from.id) : null;
  return user?.language ?? deps.config?.defaultLanguage ?? 'en';
}

/**
 * Editează (best-effort) mesajul-întrebare adăugând marcajul „✅ ..." și
 * scoțând butoanele. O eroare aici (mesaj prea vechi etc.) NU e fatală:
 * răspunsul deja ajunge la agent prin question-store.
 */
export async function markQuestionAnswered(ctx, entry, line) {
  if (!entry?.messageId) return;
  try {
    await ctx.api.editMessageText(
      entry.chatId,
      entry.messageId,
      `${entry.text}\n\n✅ ${line}`,
      { reply_markup: { inline_keyboard: [] } }
    );
  } catch {
    // Best-effort: mesajul nu poate fi editat (vechi/șters) — nu e grav.
  }
}

export function register(bot, deps) {
  const { questions, logger } = deps;

  bot.callbackQuery(QUESTION_CALLBACK_RE, guard(async (ctx) => {
    const [, qid, indexRaw] = ctx.match;
    const index = Number(indexRaw);
    const lang = await languageOf(ctx, deps);

    const entry = questions?.get(qid) ?? null;
    const option = entry ? entry.options[index] : undefined;
    // Buton inexistent/expirat, sau întrebarea din alt chat (nu revelăm detalii).
    if (!entry || option === undefined || String(entry.chatId) !== String(ctx.chat?.id ?? '')) {
      await ctx.answerCallbackQuery({ text: t(lang, 'question_expired') });
      return;
    }

    const res = questions.resolve({
      qid,
      answer: {
        type: 'option',
        index,
        option,
        fromUserId: ctx.from?.id ?? null,
      },
    });
    if (!res.ok) {
      await ctx.answerCallbackQuery({
        text: t(
          lang,
          res.reason === 'already_answered' ? 'question_already_answered' : 'question_expired'
        ),
      });
      return;
    }

    await ctx.answerCallbackQuery({ text: t(lang, 'question_answered', { option }) });
    await markQuestionAnswered(ctx, res.entry, option);
  }, logger));
}