/**
 * Transport MCP `stdio`: serverul vorbește JSON-RPC pe stdin/stdout.
 * Clientul AI (Claude Desktop, OpenCode etc.) pornește procesul; nu are nevoie
 * de port sau cheie. Botul Telegram rulează în paralel (long-polling outbound).
 *
 * ATENȚIE: stdout e rezervat protocolului MCP — logger-ul scrie doar pe stderr
 * (vezi lib/logger.js), ca să nu corupă fluxul.
 */

import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { buildMcpServer } from './server.js';

/**
 * Pornește serverul MCP pe stdio (o singură sesiune).
 * @param {object} deps — { telegram, state, messages, questions, routes }
 * @param {{ info: Function }} logger
 * @returns {Promise<import('@modelcontextprotocol/sdk/server/mcp.js').McpServer>}
 */
export async function startStdio(deps, logger) {
  const server = buildMcpServer(deps);
  const transport = new StdioServerTransport();
  await server.connect(transport);
  logger?.info('MCP server pornit pe stdio (fără port, fără cheie).');
  return server;
}