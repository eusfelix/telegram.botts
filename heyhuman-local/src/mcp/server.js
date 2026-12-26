/**
 * Construirea serverului MCP (transport-agnostic): o instanță McpServer cu toate
 * tool-urile legate de starea single-user (state) și de store-urile in-memory.
 *
 * Același builder e folosit de:
 * - modul stdio (o singură instanță, connect la StdioServerTransport);
 * - modul http (câte o instanță per sesiune, connect la StreamableHTTPServerTransport).
 *
 * Contextul (chat-ul ownerului, limba, starea /replies) e citit DINAMIC din
 * `state` la fiecare apel de tool — deci dacă ownerul dă /start după ce agentul
 * s-a conectat, tool-urile funcționează fără reconectare.
 */

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { SERVER_INSTRUCTIONS } from './instructions.js';
import { registerSendMessage } from './tools/send-message.js';
import { registerGetMessages } from './tools/get-messages.js';
import { registerWaitForReply } from './tools/wait-for-reply.js';
import { registerAskQuestion } from './tools/ask-question.js';
import { registerWaitForAnswer } from './tools/wait-for-answer.js';
import { registerSendPhoto } from './tools/send-photo.js';
import { registerSendDocument } from './tools/send-document.js';
import { registerGetMe } from './tools/get-me.js';

// Versiunea vine din package.json (release-ul o setează din tag, vezi release.yml).
import pkg from '../../package.json' with { type: 'json' };

export const SERVER_INFO = { name: 'heyhuman-local', version: pkg.version };

/**
 * @param {object} deps
 * @param {object} deps.telegram — createTelegramApi(token)
 * @param {object} deps.state — createOwnerState(): chatId, language, repliesEnabled
 * @param {object} deps.messages — createMessageStore()
 * @param {object} deps.questions — createQuestionStore()
 * @param {object} [deps.routes] — createReplyRouter()
 * @returns {McpServer} server cu tool-urile înregistrate (ne-conectat încă la un transport)
 */
export function buildMcpServer({ telegram, state, messages, questions, routes }) {
  const server = new McpServer(SERVER_INFO, { instructions: SERVER_INSTRUCTIONS });
  const deps = { telegram, state, messages, questions, routes };
  registerSendMessage(server, deps);
  registerGetMessages(server, deps);
  registerWaitForReply(server, deps);
  registerAskQuestion(server, deps);
  registerWaitForAnswer(server, deps);
  registerSendPhoto(server, deps);
  registerSendDocument(server, deps);
  registerGetMe(server, deps);
  return server;
}

export { SERVER_INSTRUCTIONS };