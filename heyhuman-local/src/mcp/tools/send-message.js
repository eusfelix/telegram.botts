/**
 * Tool MCP `send_message` — trimite text către chat-ul ownerului.
 */

import { z } from 'zod';
import {
  jsonResult,
  errorResult,
  getChatId,
  registerSentMessage,
  NOT_CONFIGURED_ERROR,
} from './shared.js';

export function registerSendMessage(server, { telegram, state, routes }) {
  server.registerTool(
    'send_message',
    {
      title: 'Send Telegram message',
      description:
        'Send a text message to the user (the bot owner) on Telegram. ' +
        'Use it for progress updates, results, questions or anything the user should see; no chat id is needed — it always goes to the owner\'s chat. ' +
        'Returns JSON { chat_id, message_id }. ' +
        'The user can reply to this message on Telegram and the answer comes back through wait_for_reply.',
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: true,
      },
      inputSchema: {
        text: z.string().min(1).describe('The message text to send.'),
        parse_mode: z
          .enum(['Markdown', 'MarkdownV2', 'HTML'])
          .optional()
          .describe('Text formatting mode.'),
      },
    },
    async ({ text, parse_mode }, extra) => {
      try {
        const chatId = getChatId(state);
        if (chatId === null) return errorResult(NOT_CONFIGURED_ERROR);
        const message = await telegram.sendMessage({ chatId, text, parseMode: parse_mode });
        registerSentMessage(routes, {
          chatId,
          messageId: message?.message_id,
          sessionId: extra?.sessionId ?? null,
        });
        return jsonResult({
          chat_id: chatId,
          message_id: message?.message_id ?? null,
        });
      } catch (err) {
        return errorResult(err?.message ?? String(err));
      }
    }
  );
}