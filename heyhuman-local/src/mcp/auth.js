/**
 * Autentificare MCP (mod http): extragerea cheii din header-ul
 * `Authorization: Bearer <cheie>` și compararea în timp constant cu cheia
 * configurată (MCP_API_KEY). Nu mai există DB sau chei per-agent — o singură
 * cheie pentru tot serverul.
 */

import { safeEqual } from '../lib/crypto.js';

/**
 * Extrage cheia din header-ul `Authorization: Bearer <cheie>`.
 * Node lowercasează numele headerelor, deci citim `authorization`.
 * @param {{ headers?: Record<string, string | string[] | undefined> }} req
 * @returns {string | null} cheia, sau null dacă lipsește header-ul, scheme-ul e greșit
 *   (ex. `Basic ...`) sau token-ul e gol.
 */
export function extractBearerToken(req) {
  const header = req?.headers?.authorization;
  if (typeof header !== 'string') return null;
  // Scheme-ul "Bearer" e case-insensitive conform RFC 7235.
  const match = /^Bearer\s+(\S+)\s*$/i.exec(header);
  return match ? match[1] : null;
}

/**
 * Verifică cheia prezentată împotriva cheii așteptate (comparare în timp constant).
 * @param {string | null | undefined} providedKey
 * @param {string | null} expectedKey — din config.apiKey (MCP_API_KEY)
 * @returns {boolean}
 */
export function isAuthorized(providedKey, expectedKey) {
  if (!expectedKey) return false; // fără cheie configurată → refuz (config-ul ar trebui să oprească pornirea)
  if (!providedKey) return false;
  return safeEqual(providedKey, expectedKey);
}