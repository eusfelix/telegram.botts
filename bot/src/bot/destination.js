/**
 * Etichetă lizibilă pentru destinația unui agent (chatul în care a fost creat):
 * „chat privat" pentru private, titlul grupului (sau chat id) altfel.
 */

import { t } from '../i18n/index.js';

export function destinationLabel(lang, chat = {}) {
  const id = chat.chat_id;
  if (id === undefined || id === null || id === '') {
    return t(lang, 'destination_unknown');
  }
  const type = chat.chat_type;
  if (!type || type === 'private') return t(lang, 'destination_private');
  return chat.chat_title || String(id);
}
