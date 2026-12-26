/**
 * Helpere comune tool-urilor MCP care trimit/citesc mesaje.
 * Fiecare agent trimite doar către chatul în care a fost creat (agent.chat_id);
 * răspunsurile sunt JSON serializat ca text în `content`.
 */

/** Răspuns tool de succes: JSON serializat (pretty) ca text. */
export function jsonResult(value) {
  return { content: [{ type: 'text', text: JSON.stringify(value, null, 2) }] };
}

/** Răspuns tool de eroare: mesaj prietenos pentru agenți (isError: true). */
export function errorResult(message) {
  let text = String(message);
  // Telegram 403 = userul nu a apăsat Start la bot (sau l-a blocat): mesaj clar.
  if (/Telegram API error 403/.test(text)) {
    text +=
      ' — The recipient has not started this bot (or blocked it). Ask the user to open the bot in Telegram and press Start, then retry.';
  }
  return { content: [{ type: 'text', text }], isError: true };
}

/** Mesaj comun când agentul nu are destinație (ex. rând vechi nemigrat). */
export const NO_DESTINATION_ERROR =
  'This agent has no destination chat. Recreate it with /agent new <name> in the chat where messages should arrive.';

/** Userul a oprit primirea mesajelor de pe Telegram (/replies off). */
export const REPLIES_DISABLED_ERROR =
  'Telegram replies are disabled by the user (/replies off). No Telegram messages are available to agents. The user can re-enable them with /replies on.';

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
 * Chatul destinație al agentului (agent.chat_id) sau null dacă lipsește.
 * @param {{ chat_id?: number | string | null }} agent — contextul sesiunii MCP
 * @returns {number | string | null}
 */
export function getAgentChatId(agent) {
  const id = agent?.chat_id;
  if (id === undefined || id === null || String(id).trim() === '') return null;
  return id;
}

/**
 * Cheia cursorului de citire din memoria efemeră (un cursor per agent).
 * @param {{ agent_id?: number | string, agent_name?: string, chat_id?: number | string | null }} agent
 * @returns {string | null}
 */
export function agentCursorKey(agent) {
  if (agent?.agent_id !== undefined && agent?.agent_id !== null) {
    return `agent:${agent.agent_id}`;
  }
  if (agent?.agent_name) {
    return `agent:${agent.agent_name}:${agent?.chat_id ?? ''}`;
  }
  return null;
}

/**
 * Reține mesajul trimis de agent ca țintă pentru reply-urile de pe Telegram
 * (mapare message_id → agent/sesiune, doar în memoria procesului).
 */
export function registerSentMessage(routes, { chatId, messageId, agent, extra }) {
  if (!routes?.register || messageId === undefined || messageId === null) return;
  routes.register({
    chatId,
    messageId,
    agentId: agent?.agent_id ?? null,
    agentName: agent?.agent_name ?? null,
    sessionId: extra?.sessionId ?? null,
  });
}
