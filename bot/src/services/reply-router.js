/**
 * Rutare mesaje Telegram după „reply” — DOAR ÎN MEMORIA PROCESULUI.
 *
 * Când agentul trimite un mesaj pe Telegram, reținem maparea
 * (chat_id, message_id) → agent/sesiune MCP. Dacă omul răspunde (reply) la
 * acel mesaj, `resolve()` ne spune exact cărei sesiuni/agent îi este adresat
 * răspunsul. Nu stocăm conținut de mesaj, doar ID-uri; totul dispare la restart.
 */

export const DEFAULT_ROUTE_TTL_MS = 24 * 60 * 60 * 1000;
export const DEFAULT_MAX_ROUTES = 10_000;

function routeKey(chatId, messageId) {
  return `${chatId}:${messageId}`;
}

/**
 * @param {{ ttlMs?: number, maxEntries?: number, now?: () => number }} [options]
 */
export function createReplyRouter({
  ttlMs = DEFAULT_ROUTE_TTL_MS,
  maxEntries = DEFAULT_MAX_ROUTES,
  now = () => Date.now(),
} = {}) {
  /** @type {Map<string, { chatId: number|string, messageId: number|string, agentId: number|string, sessionId: string|null, agentName: string|null, expiresAt: number }>} */
  const routes = new Map();

  function prune(t) {
    for (const [key, entry] of routes) {
      if (entry.expiresAt <= t) routes.delete(key);
    }
  }

  return {
    /**
     * Înregistrează un mesaj trimis de agent ca țintă validă pentru reply.
     * @returns {boolean} true dacă maparea a fost salvată
     */
    register({ chatId, messageId, agentId, sessionId = null, agentName = null }) {
      if (
        chatId === undefined ||
        chatId === null ||
        messageId === undefined ||
        messageId === null ||
        agentId === undefined ||
        agentId === null
      ) {
        return false;
      }
      const t = now();
      prune(t);
      const key = routeKey(chatId, messageId);
      routes.delete(key);
      routes.set(key, {
        chatId,
        messageId,
        agentId,
        sessionId: sessionId ?? null,
        agentName: agentName ?? null,
        expiresAt: t + ttlMs,
      });
      while (routes.size > maxEntries) {
        const oldest = routes.keys().next().value;
        routes.delete(oldest);
      }
      return true;
    },

    /**
     * Cărei destinații îi aparține mesajul la care s-a dat reply?
     * @returns {{ agentId: number|string, sessionId: string|null, agentName: string|null } | null}
     */
    resolve({ chatId, messageId }) {
      if (
        chatId === undefined ||
        chatId === null ||
        messageId === undefined ||
        messageId === null
      ) {
        return null;
      }
      const key = routeKey(chatId, messageId);
      const entry = routes.get(key);
      if (!entry) return null;
      if (entry.expiresAt <= now()) {
        routes.delete(key);
        return null;
      }
      return {
        agentId: entry.agentId,
        sessionId: entry.sessionId,
        agentName: entry.agentName,
      };
    },

    /** Numărul de mapări încă valide (pentru teste/monitorizare). */
    size() {
      prune(now());
      return routes.size;
    },
  };
}
