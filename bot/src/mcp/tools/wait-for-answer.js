/**
 * Tool MCP `wait_for_answer` — continuă așteptarea răspunsului la o întrebare
 * pusă cu `ask_question` (de ex. când apelul anterior a expirat pe timeout).
 *
 * Întrebarea rămâne activă pe Telegram (butonele merge) până la TTL-ul din
 * question-store (implicit 30 minute); răspunsul apasat/trimis între apeluri
 * este livrat imediat și nu se pierde. Răspunsul se livrează O DATĂ: după
 * livrare, întrebarea e retrasă din registry (apoi wait_for_answer raportează
 * `expired`).
 */

import { z } from 'zod';
import {
  jsonResult,
  errorResult,
  sleep,
  REPLIES_DISABLED_ERROR,
} from './shared.js';
import { formatQuestionAnswer } from './ask-question.js';

const DEFAULT_TIMEOUT_SECONDS = 60;
const MAX_TIMEOUT_SECONDS = 120;
const DEFAULT_POLL_MS = 250;

/**
 * @param {object} deps
 * @param {object} deps.questions — createQuestionStore(): get/remove
 * @param {{ agent_id?: number, user_id?: number }} deps.agent
 * @param {number} [deps.pollMs] — intervalul de interogare (implicit 250ms; injectabil în teste)
 * @param {{ isRepliesEnabled?: (userId: number) => Promise<boolean> }} [deps.db]
 * @returns {object | undefined} handle-ul tool-ului înregistrat (SDK: are
 *   enable()/disable() pentru ascunderea lui din tools/list la /replies off);
 *   undefined pe serverele fake din teste.
 */
export function registerWaitForAnswer(
  server,
  { questions, agent, pollMs = DEFAULT_POLL_MS, db }
) {
  return server.registerTool(
    'wait_for_answer',
    {
      title: 'Wait for answer to question',
      description:
        'Keep waiting for the answer to a question previously asked with ask_question (typically after it timed out). ' +
        'The question stays active on Telegram (its buttons still work) for about 30 minutes; ' +
        'the user answers by tapping a button or by replying to the question message with text. ' +
        'Answers that arrived between calls are returned immediately. ' +
        'Returns JSON { question_id, answered, timed_out, expired, answer }, ' +
        'where answer is { type: "option", index, option, from_user_id } or { type: "text", text, content_type, from_user_id, message_id }, or null. ' +
        'The answer is delivered exactly once; afterwards the question reports expired. ' +
        'If the user disabled Telegram → agent messages (/replies off), this tool is hidden from the list and calls return a clear error until /replies on.',
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      inputSchema: {
        question_id: z
          .string()
          .min(1)
          .max(64)
          .describe('The question_id returned by ask_question.'),
        timeout_seconds: z
          .number()
          .int()
          .min(1)
          .max(MAX_TIMEOUT_SECONDS)
          .optional()
          .describe(
            `How long to wait for the answer, in seconds (default ${DEFAULT_TIMEOUT_SECONDS}, max ${MAX_TIMEOUT_SECONDS}).`
          ),
      },
    },
    async ({ question_id, timeout_seconds }, extra) => {
      try {
        const qid = String(question_id ?? '').trim();
        if (!qid) return errorResult('Invalid question_id: expected a non-empty string.');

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

        const timeoutSeconds = timeout_seconds ?? DEFAULT_TIMEOUT_SECONDS;
        const signal = extra?.signal;
        const deadline = Date.now() + timeoutSeconds * 1000;

        for (;;) {
          if (signal?.aborted) {
            return errorResult('Aborted while waiting for an answer.');
          }
          const entry = questions.get(qid);
          // Întrebarea inexistentă/expirată — sau a altui agent (qid-urile nu
          // circulă între agenți; verificarea e doar apărare în adâncime).
          if (
            !entry ||
            (agent?.agent_id !== undefined &&
              agent?.agent_id !== null &&
              String(entry.agentId) !== String(agent.agent_id))
          ) {
            return jsonResult({
              question_id: qid,
              answered: false,
              timed_out: false,
              expired: true,
              answer: null,
            });
          }
          if (entry.status === 'answered') {
            // Re-verifică: userul poate da /replies off cât a așteptat.
            if (!(await repliesAllowed())) return errorResult(REPLIES_DISABLED_ERROR);
            // Livrare unică: retrage întrebarea după ce i-am luat răspunsul.
            questions.remove(qid);
            return jsonResult({
              question_id: qid,
              answered: true,
              timed_out: false,
              expired: false,
              answer: formatQuestionAnswer(entry.answer),
            });
          }
          const remaining = deadline - Date.now();
          if (remaining <= 0) {
            return jsonResult({
              question_id: qid,
              answered: false,
              timed_out: true,
              expired: false,
              answer: null,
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