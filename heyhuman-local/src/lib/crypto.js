/**
 * Helper-e crypto pentru varianta single: comparare în timp constant a cheii
 * MCP și mascare pentru loguri. Nu mai există chei per-agent de hash-uit în DB
 * (nu există DB), deci nu mai folosim generateApiKey/hashApiKey.
 */

import { createHash, timingSafeEqual } from 'node:crypto';

/**
 * Compară două șiruri în timp constant (fără să scurgă de unde diferă).
 * Ambele sunt hash-uite SHA-256 înainte, ca lungimile să nu fie revelate și
 * timing-ul să rămână constant indiferent de intrări.
 * @param {string} a
 * @param {string} b
 * @returns {boolean}
 */
export function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const ha = createHash('sha256').update(a).digest();
  const hb = createHash('sha256').update(b).digest();
  return timingSafeEqual(ha, hb);
}

/**
 * Maschează un secret pentru loguri: doar începutul; valorile scurte se redactează complet.
 * @param {string} value
 */
export function maskSecret(value) {
  if (typeof value !== 'string' || value.length === 0) return '(missing)';
  if (value.length <= 12) return '(redacted)';
  return `${value.slice(0, 8)}...`;
}