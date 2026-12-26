/**
 * Generare și procesare chei MCP.
 * Cheia în sine (tb_live_...) NU se stochează — doar hash-ul SHA-256 (hex, 64 caractere).
 */

import { randomBytes, createHash } from 'node:crypto';

const PREFIX = 'tb_live_';

/** Cheie nouă: tb_live_ + 32 caractere hex aleatorii. */
export function generateApiKey() {
  return PREFIX + randomBytes(16).toString('hex');
}

/** Hash-ul de stocat/căutat în DB (determinist, cu timingSafeEqual disponibil la comparație). */
export function hashApiKey(key) {
  return createHash('sha256').update(key).digest('hex');
}

/** Afișare mascată pentru loguri/UI: doar început și sfârșul cheii. */
export function maskApiKey(key) {
  if (typeof key !== 'string' || key.length <= PREFIX.length + 8) {
    return PREFIX + '••••';
  }
  return key.slice(0, PREFIX.length + 4) + '••••' + key.slice(-4);
}