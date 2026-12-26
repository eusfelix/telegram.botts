/**
 * Inline keyboards reutilizabile.
 */

import { availableLanguages } from '../i18n/index.js';

const LABELS = {
  en: '🇬🇧 English',
  ro: '🇷🇴 Română',
};

/** Keyboard de selectare limbă — butoane derivate din limbile instalate. */
export function languageKeyboard() {
  return {
    inline_keyboard: [
      availableLanguages().map((code) => ({
        text: LABELS[code] ?? code,
        callback_data: `lang:${code}`,
      })),
    ],
  };
}