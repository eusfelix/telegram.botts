/**
 * Tool MCP `get_me` — informații despre bot (id, username, first_name),
 * filtrate din răspunsul Telegram getMe.
 */

import { jsonResult, errorResult } from './shared.js';

export function registerGetMe(server, { telegram }) {
  server.registerTool(
    'get_me',
    {
      title: 'Get bot account info',
      description:
        'Get the Telegram bot account this agent sends through: JSON { id, username, first_name }. ' +
        'Read-only; useful to verify the MCP connection works or to build t.me links.',
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    async () => {
      try {
        const me = await telegram.getMe();
        return jsonResult({
          id: me.id,
          username: me.username,
          first_name: me.first_name,
        });
      } catch (err) {
        return errorResult(err?.message ?? String(err));
      }
    }
  );
}
