/**
 * Rutare mesaje Telegram după „reply" — DOAR ÎN MEMORIA PROCESULUI.
 *
 * Când agentul trimite un mesaj pe Telegram, reținem maparea
 * (chat_id, message_id) → sesiunea MCP care l-a trimis. Dacă ownerul răspunde
 * (reply) la acel mesaj, `resolve()` ne spune exact cărei sesiuni îi este
 * adresat răspunsul. Nu stocăm conținut de mesaj, doar ID-uri; totul dispare
 * la restart.
 *
 * În varianta single există un singur owner, deci maparea e doar pe sesiune
 * (nu pe agent): e utilă când mai multe sesiuni MCP sunt conectate simultan.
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
  /** @type {Map<string, { chatId: number|string, messageId: number|string, sessionId: string|null, expiresAt: number }>} */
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
    register({ chatId, messageId, sessionId = null }) {
      if (
        chatId === undefined ||
        chatId === null ||
        messageId === undefined ||
        messageId === null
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
        sessionId: sessionId ?? null,
        expiresAt: t + ttlMs,
      });
      while (routes.size > maxEntries) {
        const oldest = routes.keys().next().value;
        routes.delete(oldest);
      }
      return true;
    },

    /**
     * Cărei sesiuni îi aparține mesajul la care s-a dat reply?
     * @returns {{ sessionId: string|null } | null}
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
      return { sessionId: entry.sessionId };
    },

    /** Numărul de mapări încă valide (pentru teste/monitorizare). */
    size() {
      prune(now());
      return routes.size;
    },
  };
}