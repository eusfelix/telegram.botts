/**
 * Wrapper pentru Telegram Bot API — fetch global (Node 22), fără dependențe externe.
 * Toate apelurile sunt POST către https://api.telegram.org/bot<token>/<method>;
 * fișierele (base64) se trimit multipart (FormData + Blob), URL-urile https ca text.
 * Răspunsurile cu `ok: false` devin `TelegramApiError` (cu errorCode + description).
 */

export class TelegramApiError extends Error {
  /**
   * @param {number|string} errorCode — error_code din răspunsul Telegram (sau status HTTP fallback)
   * @param {string} description — description din răspunsul Telegram
   */
  constructor(errorCode, description) {
    super(`Telegram API error ${errorCode}: ${description}`);
    this.name = 'TelegramApiError';
    this.errorCode = errorCode;
    this.description = description;
  }
}

const apiBase = () => `${(process.env.TELEGRAM_API_ROOT || 'https://api.telegram.org').replace(/\/+$/, '')}/bot`;

/** Elimină câmpurile undefined ca Telegram să nu primească valori goale. */
function withoutUndefined(obj) {
  const out = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) out[key] = value;
  }
  return out;
}

/**
 * Normalizează inputul de fișier (photo/document) la una din două forme:
 * - URL https → trimis ca text în parametrul JSON;
 * - obiect { base64, mimeType, fileName } → Blob pentru upload multipart.
 * @throws {TypeError} pentru input de formă greșită.
 */
function toFileInput(value) {
  if (typeof value === 'string') {
    if (!value.startsWith('https://')) {
      throw new TypeError(
        'File must be an https URL or an object { base64, mimeType, fileName }.'
      );
    }
    return { mode: 'url', url: value };
  }
  if (
    value &&
    typeof value === 'object' &&
    typeof value.base64 === 'string' &&
    value.base64.length > 0
  ) {
    if (typeof value.fileName !== 'string' || value.fileName.length === 0) {
      throw new TypeError(
        'Base64 upload requires a fileName (Telegram needs the file name in the multipart part).'
      );
    }
    const blob = new Blob([Buffer.from(value.base64, 'base64')], {
      type: value.mimeType ?? 'application/octet-stream',
    });
    return { mode: 'file', blob, fileName: value.fileName };
  }
  throw new TypeError(
    'File must be an https URL or an object { base64, mimeType, fileName }.'
  );
}

export function createTelegramApi(token) {
  const base = `${apiBase()}${token}`;

  /** Citește corpul ca text și îl parsează JSON; aruncă pe răspuns non-JSON. */
  async function readJson(res) {
    const text = await res.text();
    try {
      return JSON.parse(text);
    } catch {
      throw new TelegramApiError(
        res.status ?? 'unknown',
        `Non-JSON response from Telegram: ${text.slice(0, 200)}`
      );
    }
  }

  /** Verifică envelope-ul Telegram (ok/error_code/description) și întoarce `result`. */
  function unwrap(data, res) {
    if (!data || data.ok !== true) {
      throw new TelegramApiError(
        data?.error_code ?? res.status,
        data?.description ?? `Telegram API call failed (HTTP ${res.status})`
      );
    }
    return data.result;
  }

  /** Apel JSON simplu (fără fișiere). */
  async function call(method, params) {
    const res = await fetch(`${base}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    return unwrap(await readJson(res), res);
  }

  /**
   * Apel multipart (FormData) pentru upload de fișiere.
   * Fără header Content-Type manual — fetch-ul generează boundary-ul.
   */
  async function callMultipart(method, params, field, file) {
    const form = new FormData();
    for (const [key, value] of Object.entries(params)) {
      form.append(key, String(value));
    }
    form.append(field, file.blob, file.fileName);
    const res = await fetch(`${base}/${method}`, { method: 'POST', body: form });
    return unwrap(await readJson(res), res);
  }

  return {
    /** Informații despre bot (id, username, first_name etc.). */
    getMe() {
      return call('getMe', {});
    },

    /**
     * Trimite un mesaj text. Intoarce obiectul Message (are message_id).
     * `replyMarkup`: tastatură inline (obiect InlineKeyboardMarkup) — serializat
     * JSON, cum cere Bot API; butoanele produc callback_query-uri la bot.
     */
    sendMessage({ chatId, text, parseMode, replyToMessageId, replyMarkup }) {
      return call(
        'sendMessage',
        withoutUndefined({
          chat_id: chatId,
          text,
          parse_mode: parseMode,
          reply_to_message_id: replyToMessageId,
          reply_markup: replyMarkup ? JSON.stringify(replyMarkup) : undefined,
        })
      );
    },

    /**
     * Trimite o poză. `photo`: URL https (string) sau { base64, mimeType, fileName }.
     * Intoarce obiectul Message (are message_id).
     */
    async sendPhoto({ chatId, photo, caption, parseMode }) {
      const file = toFileInput(photo);
      const params = withoutUndefined({ chat_id: chatId, caption, parse_mode: parseMode });
      if (file.mode === 'url') {
        return call('sendPhoto', { ...params, photo: file.url });
      }
      return callMultipart('sendPhoto', params, 'photo', file);
    },

    /**
     * Trimite un document. `document`: URL https (string) sau { base64, mimeType, fileName }.
     * Intoarce obiectul Message (are message_id).
     */
    async sendDocument({ chatId, document, caption, parseMode }) {
      const file = toFileInput(document);
      const params = withoutUndefined({ chat_id: chatId, caption, parse_mode: parseMode });
      if (file.mode === 'url') {
        return call('sendDocument', { ...params, document: file.url });
      }
      return callMultipart('sendDocument', params, 'document', file);
    },
  };
}