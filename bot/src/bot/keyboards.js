/**
 * Inline keyboards reutilizabile.
 * callback_data: lang:<cod> (limbă), m:<acțiune> (meniu), tq:... (întrebări, în question.js).
 */

import { availableLanguages, t } from '../i18n/index.js';

const LABELS = {
  en: '🇬🇧 English',
  ro: '🇷🇴 Română',
};

/** Rând cu un singur buton „← Meniu". */
function backRow(lang) {
  return [{ text: t(lang, 'btn_back'), callback_data: 'm:home' }];
}

/**
 * Keyboard de selectare limbă — butoane derivate din limbile instalate.
 * @param {{ current?: string, lang?: string, withBack?: boolean }} [opts]
 *   current = limba activă (marcată cu ✅); withBack = adaugă „← Meniu".
 */
export function languageKeyboard({ current, lang = 'en', withBack = false } = {}) {
  const rows = [
    availableLanguages().map((code) => {
      const label = LABELS[code] ?? code;
      return {
        text: code === current ? `✅ ${label}` : label,
        callback_data: `lang:${code}`,
      };
    }),
  ];
  if (withBack) rows.push(backRow(lang));
  return { inline_keyboard: rows };
}

/** Meniul principal: 2×2 butoane. */
export function homeKeyboard(lang) {
  return {
    inline_keyboard: [
      [
        { text: t(lang, 'btn_agents'), callback_data: 'm:agents' },
        { text: t(lang, 'btn_replies'), callback_data: 'm:replies' },
      ],
      [
        { text: t(lang, 'btn_language'), callback_data: 'm:lang' },
        { text: t(lang, 'btn_help'), callback_data: 'm:help' },
      ],
    ],
  };
}

/** Doar „← Meniu". */
export function backKeyboard(lang) {
  return { inline_keyboard: [backRow(lang)] };
}

/** Ecranul /replies: comutator on/off + „← Meniu". */
export function repliesKeyboard(lang, enabled) {
  return {
    inline_keyboard: [
      [
        enabled
          ? { text: t(lang, 'btn_replies_off'), callback_data: 'm:r:off' }
          : { text: t(lang, 'btn_replies_on'), callback_data: 'm:r:on' },
      ],
      backRow(lang),
    ],
  };
}

/** Regex-ul callback-urilor de meniu (m:home|agents|replies|lang|help|r:on|r:off). */
export const MENU_CALLBACK_RE = /^m:(home|agents|replies|lang|help|r:on|r:off)$/;
