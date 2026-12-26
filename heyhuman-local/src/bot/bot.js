/**
 * Instanța botului Telegram (grammy).
 * createBot înregistrează middleware-ul de stocare efemeră a mesajelor primite
 * (DOAR în memoria procesului, max 10 minute — nimic pe disc/loguri; doar din
 * chat-ul ownerului și doar când /replies e pornit) și toate handlerele
 * (/start, /status, /setup, /replies, /help, selectare limbă + butoanele
 * întrebărilor), fiecare învelit în guard din lib/safe.js.
 */

import { Bot } from 'grammy';
import { t } from '../i18n/index.js';
import { guard } from '../lib/safe.js';
import { register as registerStart } from './handlers/start.js';
import { register as registerStatus } from './handlers/status.js';
import { register as registerSetup } from './handlers/setup.js';
import { register as registerReplies } from './handlers/replies.js';
import { register as registerHelp } from './handlers/help.js';
import { register as registerLanguage } from './handlers/language.js';
import {
  register as registerQuestion,
  markQuestionAnswered,
} from './handlers/question.js';

/** Tipul de conținut al mesajului (text|photo|document|other). */
function contentTypeOf(msg) {
  if (msg.text) return 'text';
  if (msg.photo) return 'photo';
  if (msg.document) return 'document';
  return 'other';
}

/**
 * Păstrează mesajul primit DOAR în memoria efemeră a procesului (message-store,
 * max 10 minute), dacă ownerul e cunoscut, mesajul e de la owner și /replies e
 * pornit. Comenzile botului și mesajele de la boturi sunt ignorate.
 * Dacă mesajul e un reply la un mesaj trimis de un agent, îl etichetăm cu
 * sesiunea căreia îi e adresat (rutare pe reply, tot în memorie). Dacă reply-ul
 * vizează o întrebare activă (ask_question), îl livrăm și ca răspuns liber.
 * Nu se scrie nimic pe disc; `raw` nu se păstrează.
 *
 * @returns {Promise<boolean>} true dacă mesajul a fost reținut în memorie
 */
export async function storeIncomingMessage(ctx, { state, messages, questions, routes }) {
  const msg = ctx.msg;
  if (!msg || !ctx.chat || !messages) return false;

  const text = msg.text ?? msg.caption ?? null;
  if (typeof text === 'string' && text.trimStart().startsWith('/')) return false;
  if (ctx.from?.is_bot) return false;

  // Single-user: stocăm doar dacă există owner cunoscut și mesajul e al lui.
  if (state.userId === null) return false; // ownership-nefixat încă → așteptăm /start
  if (!state.isOwner(ctx.from?.id)) return false;
  if (!state.repliesEnabled) return false;

  // Învățăm chat-ul destinație la primul mesaj al ownerului (dacă nu e fixat prin env).
  if (state.chatId === null && ctx.chat.id !== undefined && ctx.chat.id !== null) {
    state.setChatId?.(ctx.chat.id);
  }

  const replyToMessageId = msg.reply_to_message?.message_id ?? null;
  const target =
    replyToMessageId !== null && typeof routes?.resolve === 'function'
      ? routes.resolve({ chatId: ctx.chat.id, messageId: replyToMessageId })
      : null;

  const stored = messages.add({
    chatId: ctx.chat.id,
    fromUserId: ctx.from?.id ?? null,
    text,
    contentType: contentTypeOf(msg),
    replyToMessageId,
    targetSessionId: target?.sessionId ?? null,
  });
  if (stored === null) return false;

  // Reply liber la o întrebare activă (ask_question): îl rezolvăm cu textul userului.
  // Primul răspuns (buton sau text) câștigă; editarea mesajului cu „✅ ..." e best-effort.
  if (replyToMessageId !== null && typeof questions?.resolveByReply === 'function') {
    const res = questions.resolveByReply({
      chatId: ctx.chat.id,
      replyToMessageId,
      answer: {
        type: 'text',
        text,
        contentType: contentTypeOf(msg),
        fromUserId: ctx.from?.id ?? null,
        messageId: stored.id,
      },
    });
    if (res.ok) {
      await markQuestionAnswered(ctx, res.entry, t(state.language, 'question_answered_text'));
    }
  }
  return true;
}

/**
 * Creează botul și înregistrează middleware + handlere.
 * @param {string} token token-ul botului de la @BotFather
 * @param {{ state: object, logger: object, messages: object, questions: object, routes?: object, config: object }} deps dependențe injectabile
 * @returns {Bot} instanță grammY (ne-pornită; pornirea se face în index.js)
 */
export function createBot(token, deps) {
  const { state, logger, messages, questions, routes } = deps;
  const apiRoot = (process.env.TELEGRAM_API_ROOT || '').trim();
  const bot = apiRoot ? new Bot(token, { client: { apiRoot } }) : new Bot(token);

  // Middleware: reține best-effort fiecare mesaj primit în memoria efemeră,
  // înainte de handlere. Pe eroare doar un warn — niciodată să nu blocăm
  // procesarea update-ului.
  bot.use(guard(async (ctx, next) => {
    try {
      await storeIncomingMessage(ctx, { state, messages, questions, routes });
    } catch (err) {
      logger?.warn('Stocare mesaj eșuată:', err?.message ?? err);
    }
    await next();
  }, logger));

  registerStart(bot, deps);
  registerStatus(bot, deps);
  registerSetup(bot, deps);
  registerReplies(bot, deps);
  registerHelp(bot, deps);
  registerLanguage(bot, deps);
  registerQuestion(bot, deps);

  return bot;
}