/**
 * Stocare efemeră a mesajelor primite de la owner — DOAR ÎN MEMORIA PROCESULUI.
 *
 * Nimic nu ajunge pe disc sau în loguri:
 * - fiecare mesaj expiră după `ttlMs` (implicit 10 minute);
 * - se păstrează maximum `maxPerChat` mesaje (cele mai vechi se aruncă);
 * - la restart memoria se golește (nu există persistență).
 *
 * Spre deosebire de varianta multi-user, aici nu există „agenți": există o singură
 * destinație (chat-ul ownerului) și sesiuni MCP. Țintirea pe reply se face după
 * `targetSessionId` (sesiunea care a trimis mesajul la care s-a dat reply).
 *
 * `id` este monoton (timp în ms, cu increment pentru coliziuni), deci rămâne util
 * și pentru `after_id` / `before_id` după un restart. Cursorul de citire e per
 * sesiune (cheia din `getCursor`/`markCursor`).
 */

export const DEFAULT_TTL_MS = 10 * 60 * 1000;
export const DEFAULT_MAX_PER_CHAT = 200;

/**
 * @param {{ ttlMs?: number, maxPerChat?: number, now?: () => number }} [options]
 */
export function createMessageStore({
  ttlMs = DEFAULT_TTL_MS,
  maxPerChat = DEFAULT_MAX_PER_CHAT,
  now = () => Date.now(),
} = {}) {
  /** @type {Map<number | string, Array<object>>} */
  const chats = new Map();
  /** @type {Map<string, number>} ultimul id livrat per sesiune */
  const cursors = new Map();
  let lastId = 0;

  function nextId(t) {
    lastId = Math.max(t, lastId + 1);
    return lastId;
  }

  function prune(chatId, t) {
    const list = chats.get(chatId);
    if (!list) return [];
    const alive = list.filter((m) => m.expiresAt > t);
    if (alive.length === 0) chats.delete(chatId);
    else if (alive.length !== list.length) chats.set(chatId, alive);
    return alive;
  }

  function pruneAll(t) {
    for (const chatId of [...chats.keys()]) prune(chatId, t);
  }

  function publicView(m) {
    return {
      id: m.id,
      chat_id: m.chat_id,
      from_user_id: m.from_user_id,
      text: m.text,
      content_type: m.content_type,
      received_at: m.received_at,
    };
  }

  return {
    /**
     * Adaugă un mesaj uman în memoria efemeră. Comenzile botului (text care
     * începe cu `/`) sunt ignorate și nu se păstrează niciodată.
     * @param {string|null} targetSessionId sesiunea căreia îi e adresat reply-ul (dacă e(reply))
     */
    add({
      chatId,
      fromUserId = null,
      text = null,
      contentType = null,
      replyToMessageId = null,
      targetSessionId = null,
    }) {
      if (typeof text === 'string' && text.trimStart().startsWith('/')) return null;
      const t = now();
      pruneAll(t);
      const msg = {
        id: nextId(t),
        chat_id: chatId,
        from_user_id: fromUserId,
        text,
        content_type: contentType,
        received_at: new Date(t).toISOString(),
        expiresAt: t + ttlMs,
        reply_to_message_id: replyToMessageId ?? null,
        target_session_id: targetSessionId ?? null,
      };
      const list = chats.get(chatId) ?? [];
      list.push(msg);
      if (list.length > maxPerChat) list.splice(0, list.length - maxPerChat);
      chats.set(chatId, list);
      return publicView(msg);
    },

    /** Mesajele încă valide din chat, cele mai noi primele; `beforeId` pentru paginare. */
    list({ chatId, limit = 50, beforeId = null } = {}) {
      const alive = prune(chatId, now());
      return alive
        .filter((m) => beforeId == null || m.id < beforeId)
        .slice(-limit)
        .reverse()
        .map(publicView);
    },

    /**
     * Mesajele valide cu id > afterId, cele mai vechi primele.
     * - fără `sessionId` (ex. stdio, o singură sesiune): întoarce toate;
     * - cu `sessionId`: mesajele țintite către acea sesiune (reply la un mesaj
     *   trimis de ea) PLUS mesajele fără țintă (reply liber), care se livrează
     *   către orice sesiune care așteaptă.
     */
    listSince({ chatId, afterId = 0, limit = 20, sessionId = null } = {}) {
      const alive = prune(chatId, now());
      const hasSession = sessionId !== null && sessionId !== undefined && sessionId !== '';
      return alive
        .filter((m) => m.id > afterId)
        .filter((m) => {
          if (!hasSession) return true;
          if (m.target_session_id !== null && m.target_session_id !== undefined) {
            return String(m.target_session_id) === String(sessionId);
          }
          return true; // fără țintă → broadcast către sesiunea care așteaptă
        })
        .slice(0, limit)
        .map(publicView);
    },

    /** Cel mai mare id valid din chat (0 dacă nu există mesaje). */
    maxId(chatId) {
      const alive = prune(chatId, now());
      return alive.length ? alive[alive.length - 1].id : 0;
    },

    /** Ultimul id de mesaj livrat sesiunii (0 dacă nu a citit încă nimic). */
    getCursor(key) {
      if (!key) return 0;
      return cursors.get(key) ?? 0;
    },

    /** Avansează cursorul sesiunii până la `id` (doar în sus, niciodată înapoi). */
    markCursor(key, id) {
      if (!key) return;
      const n = Number(id);
      if (!Number.isFinite(n) || n <= 0) return;
      const prev = cursors.get(key) ?? 0;
      if (n > prev) cursors.set(key, n);
    },
  };
}