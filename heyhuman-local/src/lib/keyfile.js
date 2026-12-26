/**
 * Cheia de acces MCP generată automat (mod http fără MCP_API_KEY).
 *
 * Prima pornire: generează o cheie aleatoare (192 biți) și o salvează într-un
 * fișier 0600 în directorul de date (HEYHUMAN_HOME, implicit ~/.heyhuman-local).
 * Următoarele porniri reutilizează cheia, deci config-ul clientului MCP nu se
 * schimbă la restart. Singurul lucru scris pe disc de aplicație; mesajele NU.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';

export function dataDir(env = process.env) {
  return (env.HEYHUMAN_HOME ?? '').trim() || path.join(os.homedir(), '.heyhuman-local');
}

/**
 * @param {Record<string,string|undefined>} env
 * @returns {{ key: string, file: string, created: boolean }}
 */
export function loadOrCreateApiKey(env = process.env) {
  const dir = dataDir(env);
  const file = path.join(dir, 'mcp-api-key');
  try {
    const existing = fs.readFileSync(file, 'utf8').trim();
    if (existing.length >= 16) return { key: existing, file, created: false };
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const key = randomBytes(24).toString('hex');
  fs.writeFileSync(file, key + '\n', { mode: 0o600 });
  return { key, file, created: true };
}
