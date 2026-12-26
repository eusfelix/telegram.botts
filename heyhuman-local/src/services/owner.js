/**
 * Starea unicului owner (utilizator) — DOAR ÎN MEMORIA PROCESULUI.
 *
 * Varianta single nu are DB: ownership-ul, limba, chat-ul destinație și starea
 * /replies trăiesc aici, în RAM. Dacă OWNER_TELEGRAM_ID e setat în env, ownership-ul
 * e pre-fixat (locked) și doar acel user e acceptat. Altfel, ownership-ul e
 * revendicat de primul care dă /start și se blochează după aceea (până la restart).
 *
 * Nimic nu se scrie pe disc; la restart se reîncepe (owner-ul dă din nou /start,
 * sau env-ul îl refixează).
 */

/**
 * @param {object} [options]
 * @param {number|null} [options.ownerTelegramId] — ID-ul pre-fixat al ownerului (din env)
 * @param {number|string|null} [options.chatIdOverride] — chat destinație forțat (din env CHAT_ID)
 * @param {string} [options.language] — limba implicită
 */
export function createOwnerState({ ownerTelegramId = null, chatIdOverride = null, language = 'en' } = {}) {
  const lockedId = ownerTelegramId !== null && ownerTelegramId !== undefined ? Number(ownerTelegramId) : null;
  let ownerUserId = lockedId; // dacă e locked, ownerul e deja cunoscut
  let ownerChatId = chatIdOverride ?? null;
  let lang = language;
  let repliesEnabled = true;

  return {
    get userId() {
      return ownerUserId;
    },
    get chatId() {
      return ownerChatId;
    },
    get language() {
      return lang;
    },
    get repliesEnabled() {
      return repliesEnabled;
    },
    /** true dacă ownership-ul e fixat din env (OWNER_TELEGRAM_ID). */
    get isLocked() {
      return lockedId !== null;
    },
    /** true dacă există deja un owner (din env sau revendicat). */
    get isClaimed() {
      return ownerUserId !== null;
    },

    /**
     * Încearcă revendicarea/verificarea ownership-ului.
     * @param {{ telegramId: number, chatId?: number|string|null }} who
     * @returns {{ ok: boolean, claimed?: boolean, reason?: 'not_owner'|'already_owned' }}
     */
    claim({ telegramId, chatId = null }) {
      const id = Number(telegramId);
      if (!Number.isFinite(id)) return { ok: false, reason: 'not_owner' };

      if (lockedId !== null) {
        // Lock din env: doar ownerul fixat e acceptat.
        if (id !== lockedId) return { ok: false, reason: 'not_owner' };
        if (ownerChatId === null && chatId !== null && chatId !== undefined) ownerChatId = chatId;
        return { ok: true, claimed: false };
      }

      if (ownerUserId !== null) {
        // Deja revendicat: doar ownerul existent e acceptat.
        if (id !== ownerUserId) return { ok: false, reason: 'already_owned' };
        if (ownerChatId === null && chatId !== null && chatId !== undefined) ownerChatId = chatId;
        return { ok: true, claimed: false };
      }

      // Primul care ajunge devine owner și se blochează pe el.
      ownerUserId = id;
      if (ownerChatId === null && chatId !== null && chatId !== undefined) ownerChatId = chatId;
      return { ok: true, claimed: true };
    },

    /** Este `telegramId` ownerul (false dacă nu există încă owner). */
    isOwner(telegramId) {
      if (ownerUserId === null) return false;
      return Number(telegramId) === ownerUserId;
    },

    setLanguage(next) {
      if (typeof next === 'string' && next) lang = next;
    },

    setChatId(id) {
      if (id !== undefined && id !== null && String(id).trim() !== '') ownerChatId = id;
    },

    setRepliesEnabled(value) {
      repliesEnabled = Boolean(value);
    },
  };
}