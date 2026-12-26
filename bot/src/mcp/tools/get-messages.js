/**
 * Tool MCP `get_messages` — citește mesajele recente primite în chatul în care
 * a fost creat agentul, cu paginare prin `before_id`.
 *
 * Mesajele NU sunt persistate: stau doar în memoria procesului (max 10 minute).
 */

import { z } from 'zod';
import {
  jsonResult,
  errorResult,
  getAgentChatId,
  agentCursorKey,
  NO_DESTINATION_ERROR,
  REPLIES_DISABLED_ERROR,
} from './shared.js';

/**
 * @param {object} server — instanță McpServer (SDK) sau server fake (teste)
 * @returns {object | undefined} handle-ul tool-ului înregistrat (SDK: are
 *   enable()/disable() pentru ascunderea lui din tools/list la /replies off);
 *   undefined pe serverele fake din teste (registerTool nu returnează nimic).
 */
export function registerGetMessages(server, { messages, agent, db }) {
  return server.registerTool(
    'get_messages',
    {
      title: 'Read recent Telegram messages',
      description:
        'Read the recent messages the user sent in this agent\'s Telegram chat, newest first, without blocking. ' +
        'Use it to catch up on history or to check what arrived after a wait_for_reply timeout; ' +
        'use wait_for_reply when you want to block until the user writes. ' +
        'Messages are ephemeral: kept in server memory for at most 10 minutes and never persisted. ' +
        'Paginate with before_id (an id from a previous result) to go further back. ' +
        'If the user disabled Telegram → agent messages (/replies off), this tool is hidden from the list and calls return a clear error until /replies on. ' +
        'Returns a JSON array of { id, chat_id, from_user_id, text, content_type, received_at }.',
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      inputSchema: {
        limit: z
          .number()
          .int()
          .min(1)
          .max(200)
          .optional()
          .describe('Maximum number of messages to return (default 50, max 200).'),
        before_id: z
          .union([z.number(), z.string()])
          .optional()
          .describe('Return only messages with id older than this (for pagination).'),
      },
    },
    async ({ limit, before_id }) => {
      try {
        const chatId = getAgentChatId(agent);
        if (chatId === null) return errorResult(NO_DESTINATION_ERROR);
        if (
          typeof db?.isRepliesEnabled === 'function' &&
          agent?.user_id !== undefined &&
          agent?.user_id !== null
        ) {
          const enabled = await db.isRepliesEnabled(agent.user_id);
          if (!enabled) return errorResult(REPLIES_DISABLED_ERROR);
        }
        const rows = messages.list({
          chatId,
          limit: limit ?? 50,
          beforeId: before_id,
        });
        // Citirea mesajelor recente (fără paginare în urmă) marchează mesajele
        // ca văzute, ca un `wait_for_reply` ulterior să nu le mai livreze încă o dată.
        if ((before_id === undefined || before_id === null) && rows.length > 0) {
          const key = agentCursorKey(agent);
          const newest = rows.reduce((max, m) => Math.max(max, Number(m.id) || 0), 0);
          messages.markCursor?.(key, newest);
        }
        const messagesOut = (rows ?? []).map((m) => ({
          id: m.id,
          chat_id: m.chat_id,
          from_user_id: m.from_user_id,
          text: m.text ?? null,
          content_type: m.content_type ?? null,
          received_at: m.received_at ?? null,
        }));
        return jsonResult(messagesOut);
      } catch (err) {
        return errorResult(err?.message ?? String(err));
      }
    }
  );
}
