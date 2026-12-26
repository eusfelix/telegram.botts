/**
 * Helpere comune tool-urilor MCP care trimit/citesc mesaje.
 * În varianta single există o singură destinație (chat-ul ownerului, din
 * `state.chatId`); răspunsurile sunt JSON serializat ca text în `content`.
 */

/** Răspuns tool de succes: JSON serializat (pretty) ca text. */
export function jsonResult(value) {
  return { content: [{ type: 'text', text: JSON.stringify(value, null, 2) }] };
}

/** Răspuns tool de eroare: mesaj prietenos pentru agenți (isError: true). */
export function errorResult(message) {
  return { content: [{ type: 'text', text: String(message) }], isError: true };
}

/** Ownerul nu și-a încărcat încă chat-ul destinație (nu a dat /start). */
export const NOT_CONFIGURED_ERROR =
  'This bot has no destination chat yet. The owner must send /start to the bot on Telegram first, then retry.';

/** Ownerul a oprit primirea mesajelor de pe Telegram (/replies off). */
export const REPLIES_DISABLED_ERROR =
  'Telegram replies are disabled by the owner (/replies off). No Telegram messages are available to the agent. The owner can re-enable them with /replies on.';

/**
 * Așteaptă `ms` milisecunde, întrerupând imediat la abort.
 * @param {number} ms
 * @param {{ addEventListener?: Function, removeEventListener?: Function }} [signal]
 */
export function sleep(ms, signal) {
  return new Promise((resolve) => {
    if (ms <= 0) {
      resolve();
      return;
    }
    let timer;
    const done = () => {
      clearTimeout(timer);
      signal?.removeEventListener?.('abort', done);
      resolve();
    };
    timer = setTimeout(done, ms);
    signal?.addEventListener?.('abort', done, { once: true });
  });
}

/**
 * Chatul destinație (state.chatId) sau null dacă încă nu e cunoscut.
 * @param {{ chatId?: number | string | null }} state — starea ownerului
 * @returns {number | string | null}
 */
export function getChatId(state) {
  const id = state?.chatId;
  if (id === undefined || id === null || String(id).trim() === '') return null;
  return id;
}

/**
 * Cheia cursorului de citire din memoria efemeră (un cursor per sesiune MCP).
 * @param {string | null | undefined} sessionId
 * @returns {string | null}
 */
export function cursorKey(sessionId) {
  if (sessionId === undefined || sessionId === null || sessionId === '') return null;
  return `session:${sessionId}`;
}

/**
 * Reține mesajul trimis de agent ca țintă pentru reply-urile de pe Telegram
 * (mapare message_id → sesiune, doar în memoria procesului).
 */
export function registerSentMessage(routes, { chatId, messageId, sessionId }) {
  if (!routes?.register || messageId === undefined || messageId === null) return;
  routes.register({ chatId, messageId, sessionId: sessionId ?? null });
}