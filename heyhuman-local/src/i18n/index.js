/**
 * i18n — traduceri per limbă, cu fallback pe EN.
 * Adăugarea unei limbi noi = fișier nou <lang>.json + înregistrare în `catalogs`.
 */

// Import JSON explicit (nu require): rămâne compatibil cu bundle-urile esbuild/SEA.
import en from './en.json' with { type: 'json' };
import ro from './ro.json' with { type: 'json' };

const catalogs = {
  en,
  ro,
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

/** Limbile disponibile (pentru keyboard-ul de la /start). */
export function availableLanguages() {
  return Object.keys(catalogs);
}