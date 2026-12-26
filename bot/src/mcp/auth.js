/**
 * Autentificare MCP: extragerea cheii din header-ul `Authorization: Bearer <cheie>`
 * și rezolvarea agentului din DB (cheia în clar → hash → JOIN agents→users).
 */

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
 * Rezolvă agentul aferent cheii MCP.
 * `db.findAgentByKey` hash-uiește cheia și face JOIN agents→users
 * (agenții și utilizatorii revocați nu mai sunt returnați).
 *
 * Eroările DB (ex. MySQL down) PROPAGĂ — handler-ul HTTP le transformă în 500 + log.
 * @param {{ findAgentByKey: (apiKey: string) => Promise<object | null> }} db
 * @param {string | null | undefined} apiKey
 * @returns {Promise<object | null>} { agent_id, agent_name, user_id, language } sau null.
 */
export async function resolveAgent(db, apiKey) {
  if (!apiKey) return null;
  return (await db.findAgentByKey(apiKey)) ?? null;
}