/**
 * Tool MCP `send_message` — trimite text către chatul în care a fost creat agentul.
 */

import { z } from 'zod';
import {
  jsonResult,
  errorResult,
  getAgentChatId,
  registerSentMessage,
  NO_DESTINATION_ERROR,
} from './shared.js';
import { recordRelayed } from '../../services/relay-counter.js';

export function registerSendMessage(server, { telegram, agent, routes, db }) {
  server.registerTool(
    'send_message',
    {
      title: 'Send Telegram message',
      description:
        'Send a text message to the user on Telegram, in the chat where this agent was created. ' +
        'Use it for progress updates, results, questions or anything the user should see on their phone; no chat id is needed. ' +
        'Returns JSON { agent, chat_id, message_id }. ' +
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
        const chatId = getAgentChatId(agent);
        if (chatId === null) return errorResult(NO_DESTINATION_ERROR);
        const message = await telegram.sendMessage({ chatId, text, parseMode: parse_mode });
        await recordRelayed(db, 'out');
        registerSentMessage(routes, {
          chatId,
          messageId: message?.message_id,
          agent,
          extra,
        });
        return jsonResult({
          agent: agent.agent_name,
          chat_id: chatId,
          message_id: message?.message_id ?? null,
        });
      } catch (err) {
        return errorResult(err?.message ?? String(err));
      }
    }
  );
}
