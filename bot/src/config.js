/**
 * Configurare aplicație — citește și validează variabilele de mediu.
 * Pe server (Enhance): valorile vin din Environment Variables / .env de pe server.
 */

export class ConfigError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ConfigError';
  }
}

/**
 * Încarcă și validează configurația.
 * @param {Record<string, string|undefined>} env — implicit process.env (injectabil pentru teste)
 * @returns {object} configurația validată
 */
export function loadConfig(env = process.env) {
  // Token efectiv: HEYHUMAN_BOT_TOKEN (dacă e nevid) are prioritate, altfel BOT_TOKEN.
  const botToken = (env.HEYHUMAN_BOT_TOKEN ?? '').trim() || env.BOT_TOKEN;
  const missing = [];
  if (!botToken) missing.push('BOT_TOKEN');
  if (missing.length > 0) {
    throw new ConfigError(
      `Lipsesc variabilele de mediu obligatorii: ${missing.join(', ')}. ` +
        'Copiază bot/.env.example în bot/.env și completează-le (sau setează-le pe server în Enhance).'
    );
  }

  return {
    botToken,
    port: Number(env.PORT ?? 3000),
    db: {
      socket: env.DB_SOCKET || null,
      host: env.DB_HOST || null,
      port: Number(env.DB_PORT || 3306),
      user: env.DB_USER || null,
      password: env.DB_PASSWORD || null,
      name: env.DB_NAME || null,
    },
    defaultLanguage: env.DEFAULT_LANGUAGE || 'en',
    // URL-ul public al MCP (pentru promptul dat de bot la /agent new).
    mcpUrl: env.MCP_PUBLIC_URL || 'https://heyhuman.felixpopovici.ro/mcp',
    // SERVE_STATIC=0 → aplicația NU servește landing-ul static (panel cu
    // PROXY PATH=/mcp: web server-ul servește public_html; MCP e la / și /mcp).
    // SERVE_STATIC=1 (implicit) → aplicația servește și landing-ul din
    // public_html (panel cu PROXY PATH=/).
    serveStatic: env.SERVE_STATIC !== '0',
  };
}