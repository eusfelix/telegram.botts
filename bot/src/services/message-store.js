/**
 * Stocare efemeră a mesajelor primite de la useri — DOAR ÎN MEMORIA PROCESULUI.
 *
 * Nimic nu ajunge în MySQL, pe disc sau în loguri:
 * - fiecare mesaj expiră după `ttlMs` (implicit 10 minute);
 * - se păstrează maximum `maxPerChat` mesaje per chat (cele mai vechi se aruncă);
 * - la restartul worker-ului memoria se golește (nu există persistență).
 *
 * `id` este monoton (timp în ms, cu increment pentru coliziuni), deci rămâne
 * util și pentru `after_id` / `before_id` după un restart.
 *
 * Tot aici (în RAM) ținem și cursorul de citire al fiecărui agent: ultimul id
 * de mesaj deja livrat/arătat agentului. Așa, `wait_for_reply` fără `after_id`
 * reia de unde a rămas și nu pierde mesajele sosite între două apeluri.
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
  /** @type {Map<string, number>} ultimul id livrat per agent */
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
     */
    add({
      chatId,
      fromUserId = null,
      text = null,
      contentType = null,
      replyToMessageId = null,
      targetAgentId = null,
      targetSessionId = null,
      allowUntargeted = true,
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
        target_agent_id: targetAgentId ?? null,
        target_session_id: targetSessionId ?? null,
        allow_untargeted: allowUntargeted !== false,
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
     * Dacă se dă `agentId`, întoarce doar mesajele adresate acelui agent
     * (reply la un mesaj trimis de el) plus mesajele fără reply, dar numai
     * când chatul are un singur agent activ. `sessionId` rafinează reply-urile
     * către sesiunea MCP care a trimis mesajul.
     */
    listSince({ chatId, afterId = 0, limit = 20, agentId = null, sessionId = null } = {}) {
      const alive = prune(chatId, now());
      return alive
        .filter((m) => m.id > afterId)
        .filter((m) => {
          if (agentId === null || agentId === undefined) return true;
          if (m.target_agent_id !== null && m.target_agent_id !== undefined) {
            if (String(m.target_agent_id) !== String(agentId)) return false;
            if (
              m.target_session_id &&
              sessionId &&
              String(m.target_session_id) !== String(sessionId)
            ) {
              return false;
            }
            return true;
          }
          return m.allow_untargeted !== false;
        })
        .slice(0, limit)
        .map(publicView);
    },

    /** Cel mai mare id valid din chat (0 dacă nu există mesaje). */
    maxId(chatId) {
      const alive = prune(chatId, now());
      return alive.length ? alive[alive.length - 1].id : 0;
    },

    /** Ultimul id de mesaj livrat agentului (0 dacă nu a citit încă nimic). */
    getCursor(key) {
      if (!key) return 0;
      return cursors.get(key) ?? 0;
    },

    /** Avansează cursorul agentului până la `id` (doar în sus, niciodată înapoi). */
    markCursor(key, id) {
      if (!key) return;
      const n = Number(id);
      if (!Number.isFinite(n) || n <= 0) return;
      const prev = cursors.get(key) ?? 0;
      if (n > prev) cursors.set(key, n);
    },
  };
}
