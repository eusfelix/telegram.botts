/**
 * Tool MCP `ask_question` — pune userului o întrebare cu butoane pe Telegram
 * (inline keyboard) și așteaptă răspunsul lui, exact ca un flux de confirmare
 * interactiv (ex. „vrei să fac A sau B?").
 *
 * Flow: agentul apelează ask_question → mesajul pleacă în chatul agentului cu
 * butoane pentru fiecare opțiune → tool-ul blocă până când userul apasă un
 * buton sau dă reply cu text → răspunsul ajunge înapoi la agent.
 * Dacă timeout-ul expiră, întrebarea RĂMÂNE activă (până la TTL-ul store-ului,
 * implicit 30 min): agentul poate continua să aștepte cu `wait_for_answer`,
 * iar un răspuns sosite între apeluri nu se pierde (e livrat imediat).
 *
 * Nimic din conținutul userului nu e persistat: răspunsul stă doar în memoria
 * procesului (question-store.js), exact ca mesajele (message-store.js).
 */

import { z } from 'zod';
import { t } from '../../i18n/index.js';
import {
  jsonResult,
  errorResult,
  getAgentChatId,
  agentCursorKey,
  registerSentMessage,
  sleep,
  NO_DESTINATION_ERROR,
  REPLIES_DISABLED_ERROR,
} from './shared.js';
import { recordRelayed } from '../../services/relay-counter.js';

const DEFAULT_TIMEOUT_SECONDS = 60;
const MAX_TIMEOUT_SECONDS = 120;
const DEFAULT_POLL_MS = 250;
const MAX_OPTIONS = 8;

/** Buton → opțiune: `tq:<qid>:<index>` (sub limita de 64 bytes de la Telegram). */
export function questionCallbackData(qid, index) {
  return `tq:${qid}:${index}`;
}

/** Keyboard-ul inline cu câte un buton pe rând pentru fiecare opțiune. */
export function questionKeyboard(qid, options) {
  return {
    inline_keyboard: options.map((option, index) => [
      { text: option, callback_data: questionCallbackData(qid, index) },
    ]),
  };
}

/** Răspunsul intern (camelCase) → payload-ul pentru agent (snake_case). */
export function formatQuestionAnswer(answer) {
  if (!answer) return null;
  if (answer.type === 'option') {
    return {
      type: 'option',
      index: answer.index ?? null,
      option: answer.option ?? null,
      from_user_id: answer.fromUserId ?? null,
    };
  }
  return {
    type: 'text',
    text: answer.text ?? null,
    content_type: answer.contentType ?? null,
    from_user_id: answer.fromUserId ?? null,
    message_id: answer.messageId ?? null,
  };
}

/**
 * @param {object} deps
 * @param {object} deps.questions — createQuestionStore(): create/attachMessage/get/remove
 * @param {object} deps.messages — createMessageStore(): markCursor (ca să nu livreze
 *   dublu un reply-text prin wait_for_reply după ce l-a consumat ask_question)
 * @param {object} [deps.routes] — createReplyRouter(): message_id → agent/sesiune
 * @param {{ agent_id?: number, chat_id?: number | string | null, user_id?: number, language?: string, agent_name?: string }} deps.agent
 * @param {number} [deps.pollMs] — intervalul de interogare (implicit 250ms; injectabil în teste)
 * @param {{ isRepliesEnabled?: (userId: number) => Promise<boolean> }} [deps.db]
 * @returns {object | undefined} handle-ul tool-ului înregistrat (SDK: are
 *   enable()/disable() pentru ascunderea lui din tools/list la /replies off);
 *   undefined pe serverele fake din teste.
 */
export function registerAskQuestion(
  server,
  { telegram, questions, messages, routes, agent, pollMs = DEFAULT_POLL_MS, db }
) {
  return server.registerTool(
    'ask_question',
    {
      title: 'Ask user on Telegram (buttons)',
      description:
        'Ask the user a question on Telegram and wait for the answer — best when you need a decision (e.g. "deploy A or B?"). ' +
        'Sends the question to the chat where this agent was created; each option becomes a Telegram inline button. ' +
        'The user answers by tapping a button or by replying to the question message with free text. ' +
        'Blocks until answered or timeout (default 60s, max 120s). ' +
        'Returns JSON { question_id, message_id, answered, timed_out, expired, answer }, ' +
        'where answer is { type: "option", index, option, from_user_id } or { type: "text", text, content_type, from_user_id, message_id }, or null. ' +
        'On timeout the question stays active for about 30 minutes (its buttons keep working): call wait_for_answer with question_id to keep waiting — ' +
        'answers arriving between calls are delivered immediately and never lost. ' +
        'The question and its answer live only in server memory and are never persisted. ' +
        'If the user disabled Telegram → agent messages (/replies off), this tool is hidden from the list and calls return a clear error until /replies on.',
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: true,
      },
      inputSchema: {
        question: z
          .string()
          .min(1)
          .max(3900)
          .describe('The question text to send to the user.'),
        options: z
          .array(z.string().min(1).max(100))
          .max(MAX_OPTIONS)
          .optional()
          .describe(
            `Short answer choices shown as Telegram buttons (1-${MAX_OPTIONS}). ` +
              'Omit for a free-text-only question.'
          ),
        timeout_seconds: z
          .number()
          .int()
          .min(1)
          .max(MAX_TIMEOUT_SECONDS)
          .optional()
          .describe(
            `How long to wait for the answer, in seconds (default ${DEFAULT_TIMEOUT_SECONDS}, max ${MAX_TIMEOUT_SECONDS}). ` +
              'On timeout, keep waiting with wait_for_answer.'
          ),
      },
    },
    async ({ question, options, timeout_seconds }, extra) => {
      try {
        const chatId = getAgentChatId(agent);
        if (chatId === null) return errorResult(NO_DESTINATION_ERROR);

        const repliesAllowed = async () => {
          if (
            typeof db?.isRepliesEnabled !== 'function' ||
            agent?.user_id === undefined ||
            agent?.user_id === null
          ) {
            return true;
          }
          return (await db.isRepliesEnabled(agent.user_id)) !== false;
        };
        if (!(await repliesAllowed())) return errorResult(REPLIES_DISABLED_ERROR);

        // Opțiuni curate: trim, fără goale, max MAX_OPTIONS (schema le limitează
        // oricum; defensiv pentru apeleări interne/teste).
        const opts = (Array.isArray(options) ? options : [])
          .map((o) => String(o ?? '').trim())
          .filter(Boolean)
          .slice(0, MAX_OPTIONS);

        // Mesajul = întrebarea + indiciu despre răspunsul liber (dacă există
        // butoane), în limba userului din contextul sesiunii MCP.
        const hint = opts.length > 0 ? t(agent?.language ?? 'en', 'question_free_hint') : null;
        const text = hint ? `${question}\n\n${hint}` : question;

        const qid = questions.create({
          chatId,
          agentId: agent?.agent_id ?? null,
          sessionId: extra?.sessionId ?? null,
          agentName: agent?.agent_name ?? null,
          options: opts,
          text,
        });
        if (!qid) return errorResult('Could not register the question (missing agent or chat).');

        let message;
        try {
          message = await telegram.sendMessage({
            chatId,
            text,
            replyMarkup: opts.length > 0 ? questionKeyboard(qid, opts) : undefined,
          });
        } catch (err) {
          questions.remove(qid);
          throw err;
        }
        const messageId = message?.message_id ?? null;
        questions.attachMessage(qid, messageId);
        await recordRelayed(db, 'out');
        // Ca și send_message: mesajul devine țintă validă de reply (rutare).
        registerSentMessage(routes, { chatId, messageId, agent, extra });

        const timeoutSeconds = timeout_seconds ?? DEFAULT_TIMEOUT_SECONDS;
        const key = agentCursorKey(agent);
        const signal = extra?.signal;
        const deadline = Date.now() + timeoutSeconds * 1000;

        for (;;) {
          if (signal?.aborted) {
            return errorResult('Aborted while waiting for an answer.');
          }
          const entry = questions.get(qid);
          if (entry && entry.status === 'answered') {
            // Re-verifică: userul poate da /replies off cât a răspuns.
            if (!(await repliesAllowed())) return errorResult(REPLIES_DISABLED_ERROR);
            const answer = formatQuestionAnswer(entry.answer);
            // Livrare unică: retrage întrebarea după ce i-am luat răspunsul
            // (alt wait_for_answer cu același qid ar raporta apoi expired).
            questions.remove(qid);
            // Dacă răspunsul e un reply-text, avansează cursorul agentului ca
            // wait_for_reply să nu îl mai livreze o dată (a fost consumat aici).
            if (answer?.type === 'text' && answer.message_id != null) {
              messages.markCursor?.(key, answer.message_id);
            }
            return jsonResult({
              question_id: qid,
              message_id: messageId,
              answered: true,
              timed_out: false,
              expired: false,
              answer,
            });
          }
          if (!entry) {
            // A expirat / a fost retirată între timp (nu se întâmplă în loop-uri
            // scurte, dar tool-ul rămâne corect dacă TTL-ul e foarte mic).
            return jsonResult({
              question_id: qid,
              message_id: messageId,
              answered: false,
              timed_out: false,
              expired: true,
              answer: null,
            });
          }
          const remaining = deadline - Date.now();
          if (remaining <= 0) {
            return jsonResult({
              question_id: qid,
              message_id: messageId,
              answered: false,
              timed_out: true,
              expired: false,
              answer: null,
              hint: 'The question is still active. Call wait_for_answer with this question_id to keep waiting.',
            });
          }
          await sleep(Math.min(pollMs, remaining), signal);
        }
      } catch (err) {
        return errorResult(err?.message ?? String(err));
      }
    }
  );
}