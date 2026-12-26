/**
 * i18n — traduceri per limbă, cu fallback pe EN.
 * Adăugarea unei limbi noi = fișier nou <lang>.json + înregistrare în `catalogs`.
 */

import { createRequire } from 'node:module';
import { escapeHtml } from '../lib/html.js';

const require = createRequire(import.meta.url);

const catalogs = {
  en: require('./en.json'),
  ro: require('./ro.json'),
};

const FALLBACK = 'en';

/**
 * Traduce o cheie în limba dată, cu interpolare {param}.
 * @param {string} lang cod limbă (ex. 'ro'); necunoscut → fallback EN
 * @param {string} key cheia din catalog
 * @param {Record<string, string|number>} [params] valori pentru {placeholder}
 */
export function t(lang, key, params = {}) {
  const catalog = catalogs[lang] ?? catalogs[FALLBACK];
  const text = catalog[key] ?? catalogs[FALLBACK][key] ?? key;
  return text.replace(/\{(\w+)\}/g, (_, name) =>
    params[name] !== undefined ? String(params[name]) : `{${name}}`
  );
}

/**
 * Ca `t`, dar pentru mesaje cu parse_mode=HTML: textul din catalog e HTML de
 * încredere, iar valorile {param} (nume, titluri, chei) sunt escapate.
 */
export function th(lang, key, params = {}) {
  const escaped = {};
  for (const [name, value] of Object.entries(params)) escaped[name] = escapeHtml(value);
  return t(lang, key, escaped);
}

/** Limbile disponibile (pentru keyboard-ul de la /start). */
export function availableLanguages() {
  return Object.keys(catalogs);
}