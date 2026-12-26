/**
 * Tool MCP `wait_for_reply` — așteaptă până apare un mesaj uman nou în chatul
 * în care a fost creat agentul (doar din memoria efemeră a procesului).
 * Agentul trimite întâi întrebarea cu `send_message`, apoi apelează
 * `wait_for_reply`; când omul răspunde pe Telegram, tool-ul întoarce mesajele
 * noi. Dacă expiră timeout-ul, întoarce `timed_out: true` și `last_id`, ca
 * agentul să poată reîncerca cu `after_id`.
 *
 * Comenzile botului (/start, /agent, ...) nu sunt raportate.
 */

import { z } from 'zod';
import {
  jsonResult,
  errorResult,
  getAgentChatId,
  agentCursorKey,
  sleep,
  NO_DESTINATION_ERROR,
  REPLIES_DISABLED_ERROR,
} from './shared.js';

const DEFAULT_TIMEOUT_SECONDS = 60;
const MAX_TIMEOUT_SECONDS = 120;
const DEFAULT_POLL_MS = 250;

function formatMessage(m) {
  return {
    id: m.id,
    chat_id: m.chat_id,
    from_user_id: m.from_user_id,
    text: m.text ?? null,
    content_type: m.content_type ?? null,
    received_at: m.received_at ?? null,
  };
}

/**
 * @param {object} deps
 * @param {object} deps.messages — createMessageStore(): listSince, getCursor, markCursor
 * @param {{ agent_id?: number, chat_id?: number | string | null, user_id?: number, agent_name?: string }} deps.agent
 * @param {number} [deps.pollMs] — intervalul de interogare (implicit 250ms; injectabil în teste)
 * @param {{ isRepliesEnabled?: (userId: number) => Promise<boolean> }} [deps.db]
 * @returns {object | undefined} handle-ul tool-ului înregistrat (SDK: are
 *   enable()/disable() pentru ascunderea lui din tools/list la /replies off);
 *   undefined pe serverele fake din teste.
 */
export function registerWaitForReply(
  server,
  { messages, agent, pollMs = DEFAULT_POLL_MS, db }
) {
  return server.registerTool(
    'wait_for_reply',
    {
      title: 'Wait for Telegram reply',
      description:
        'Block until the user writes something in this agent\'s Telegram chat, then return the new messages. ' +
        'Typical loop: send_message with your question, then wait_for_reply, then answer again to keep the conversation going. ' +
        'Without after_id it continues from the last message already delivered/read for this agent, ' +
        'so replies that arrived between calls are returned immediately and never skipped. ' +
        'Waits up to timeout_seconds (default 60, max 120). ' +
        'Messages are ephemeral: kept in server memory for at most 10 minutes and never persisted. ' +
        'Returns JSON { replied, timed_out, messages: [{ id, chat_id, from_user_id, text, content_type, received_at }], last_id }. ' +
        'On timeout, call again (with after_id=last_id if you want to keep the same position). ' +
        'Use get_messages to read earlier history without blocking. Bot commands are ignored. ' +
        'If the user replies to a message from this agent, the reply is routed only to this agent (and session). ' +
        'Unaddressed messages are delivered only while this is the only active agent in the chat; ' +
        'when several agents share a chat, replies to their specific messages are needed. ' +
        'If the user disabled Telegram → agent messages (/replies off), this tool is hidden from the list and calls return a clear error until /replies on.',
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      inputSchema: {
        timeout_seconds: z
          .number()
          .int()
          .min(1)
          .max(MAX_TIMEOUT_SECONDS)
          .optional()
          .describe(
            `How long to wait for a reply, in seconds (default ${DEFAULT_TIMEOUT_SECONDS}, max ${MAX_TIMEOUT_SECONDS}).`
          ),
        after_id: z
          .union([z.number(), z.string()])
          .optional()
          .describe(
            'Only consider messages with id greater than this (use last_id from a previous call). ' +
              'Omit to continue from the last message already delivered/read for this agent ' +
              '(messages that arrived since then are returned immediately).'
          ),
      },
    },
    async ({ timeout_seconds, after_id }, extra) => {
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

        const timeoutSeconds = timeout_seconds ?? DEFAULT_TIMEOUT_SECONDS;
        const key = agentCursorKey(agent);
        const explicitAfter = !(
          after_id === undefined ||
          after_id === null ||
          String(after_id).trim() === ''
        );
        let baseline;
        if (!explicitAfter) {
          // Reia de la ultimul mesaj livrat/arătat acestui agent, nu de la cel
          // mai nou mesaj: altfel răspunsurile sosite între două apeluri (cât
          // agentul compune răspunsul) s-ar pierde.
          const saved = Number(messages.getCursor?.(key) ?? 0);
          baseline = Number.isFinite(saved) && saved >= 0 ? saved : 0;
        } else {
          baseline = Number(after_id);
          if (!Number.isFinite(baseline) || baseline < 0) {
            return errorResult('Invalid after_id: expected a non-negative message id.');
          }
          messages.markCursor?.(key, baseline);
        }

        const signal = extra?.signal;
        const sessionId = extra?.sessionId ?? null;
        const agentId = agent?.agent_id ?? null;
        const deadline = Date.now() + timeoutSeconds * 1000;
        const afterId = baseline;

        for (;;) {
          if (signal?.aborted) {
            return errorResult('Aborted while waiting for a reply.');
          }
          const rows = messages.listSince({
            chatId,
            afterId,
            limit: 20,
            agentId,
            sessionId,
          });
          const found = (rows ?? []).map(formatMessage);
          if (found.length > 0) {
            // Re-verifică: userul poate da /replies off cât agentul așteaptă.
            if (!(await repliesAllowed())) return errorResult(REPLIES_DISABLED_ERROR);
            const lastId = found[found.length - 1].id;
            messages.markCursor?.(key, lastId);
            return jsonResult({ replied: true, timed_out: false, messages: found, last_id: lastId });
          }
          const remaining = deadline - Date.now();
          if (remaining <= 0) {
            return jsonResult({ replied: false, timed_out: true, messages: [], last_id: afterId });
          }
          await sleep(Math.min(pollMs, remaining), signal);
        }
      } catch (err) {
        return errorResult(err?.message ?? String(err));
      }
    }
  );
}
