/**
 * Instrucțiuni la nivel de server (trimise clientului MCP la initialize, în
 * `instructions`) — ajută agentul să aleagă corect tool-ul din primul apel.
 * Varianta single: un singur owner, un singur chat, fără concept de agent.
 */
export const SERVER_INSTRUCTIONS = [
  "You are connected to a single-user Telegram bridge (one bot, one owner, no database).",
  'Every tool acts on the owner\'s Telegram chat — you never pass a chat id.',
  '',
  'How to talk to the user:',
  '- send_message (or send_photo / send_document) posts to the owner on Telegram.',
  '- wait_for_reply blocks until the user writes, then returns the new messages.',
  '- Typical loop: send_message -> wait_for_reply -> answer -> repeat.',
  '- When you need a decision, ask_question posts the question with one inline button per option and returns the tapped option or the user\'s text reply; on timeout keep waiting with wait_for_answer.',
  '',
  'Delivery rules:',
  '- Incoming user messages are ephemeral: server memory only, at most 10 minutes, never persisted. Use get_messages to read history without blocking.',
  '- Bot commands (/start, /status, ...) are not delivered to agents.',
  "- If the user replies to one of your messages, that reply is routed to your session; plain messages go to the session that is waiting.",
  '- If the user ran /replies off, the input tools (get_messages / wait_for_reply / ask_question / wait_for_answer) return a clear error instead of messages until /replies on.',
  '- Tool results are JSON text.',
  '- Before anything works, the owner must have sent /start to the bot once (that binds the destination chat).',
].join('\n');