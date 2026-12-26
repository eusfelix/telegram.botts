/**
 * Tool MCP `send_photo` — trimite o poză (URL https sau base64) către chat-ul ownerului.
 */

import { z } from 'zod';
import {
  jsonResult,
  errorResult,
  getChatId,
  registerSentMessage,
  NOT_CONFIGURED_ERROR,
} from './shared.js';

/**
 * Converteste argumentul `photo` la formatul wrapper-ului telegram.js:
 * URL https → string; altfel → obiect base64 cu tipuri implicite pentru imagini.
 */
function toPhotoInput(photo) {
  if (photo.startsWith('https://')) return photo;
  return { base64: photo, mimeType: 'image/jpeg', fileName: 'photo.jpg' };
}

export function registerSendPhoto(server, { telegram, state, routes }) {
  server.registerTool(
    'send_photo',
    {
      title: 'Send photo to Telegram',
      description:
        'Send a photo/image to the user (the bot owner) on Telegram. ' +
        '`photo` is an HTTPS URL or base64-encoded image data (base64 is sent as image/jpeg). ' +
        'Use send_document for non-image files. ' +
        'Returns JSON { chat_id, message_id }; the user can reply to this message and the answer comes back through wait_for_reply.',
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: true,
      },
      inputSchema: {
        photo: z
          .string()
          .describe('HTTPS URL of the image, or base64-encoded image data.'),
        caption: z.string().optional().describe('Photo caption.'),
        parse_mode: z
          .enum(['Markdown', 'MarkdownV2', 'HTML'])
          .optional()
          .describe('Caption formatting mode.'),
      },
    },
    async ({ photo, caption, parse_mode }, extra) => {
      try {
        const chatId = getChatId(state);
        if (chatId === null) return errorResult(NOT_CONFIGURED_ERROR);
        const file = toPhotoInput(photo);
        const message = await telegram.sendPhoto({
          chatId,
          photo: file,
          caption,
          parseMode: parse_mode,
        });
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