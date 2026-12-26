/**
 * Server MCP remote (Streamable HTTP) pe node:http — endpoint `/mcp` (și `/`).
 *
 * ARHITECTURĂ (SDK @modelcontextprotocol/sdk):
 * - Un `StreamableHTTPServerTransport` per sesiune; sesiunile sunt generate și
 *   validate de SDK prin header-ul `Mcp-Session-Id`. DELETE închide sesiunea.
 * - Fiecare sesiune primește propria instanță McpServer (buildMcpServer), dar
 *   toate împart același context single-user (state) și store-uri in-memory.
 *
 * AUTH: fiecare request cere `Authorization: Bearer <MCP_API_KEY>` validă
 * (comparare în timp constant); lipsă/invalid → 401 JSON `{ "error": "unauthorized" }`.
 * LOGGING: cheia se loghează mascat.
 */

import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { buildMcpServer, SERVER_INFO } from './server.js';
import { extractBearerToken, isAuthorized } from './auth.js';
import { maskSecret } from '../lib/crypto.js';

/**
 * @param {object} opts
 * @param {object} opts.config — din loadConfig(): apiKey, port
 * @param {{ info: Function, warn: Function, error: Function, debug: Function }} opts.logger
 * @param {{ botRunning?: boolean, botUsername?: string|null }} opts.runtime — stare partajată pentru /health
 * @param {object} opts.deps — { telegram, state, messages, questions, routes }
 */
export function createHttpServer({ config, logger, runtime = {}, deps }) {
  /** @type {Map<string, { server: object, transport: StreamableHTTPServerTransport }>} */
  const sessions = new Map();

  function sendJson(res, status, body) {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(body));
  }

  /**
   * GET /health — stare JSON, FĂRĂ auth (sondă de deploy/monitorizare/Docker).
   * ok=true doar dacă botul rulează. Nu divulgă secrete.
   */
  async function handleHealth(req, res) {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return sendJson(res, 405, { error: 'method_not_allowed' });
    }
    const body = {
      ok: runtime.botRunning === true,
      service: SERVER_INFO.name,
      version: SERVER_INFO.version,
      time: new Date().toISOString(),
      uptime_s: Math.round(process.uptime()),
      transport: 'http',
      bot: { running: runtime.botRunning === true, username: runtime.botUsername ?? null },
      owner: { claimed: deps.state?.isClaimed === true },
    };
    return sendJson(res, body.ok ? 200 : 503, body);
  }

  /**
   * Procesează un request pe /mcp: auth → rutare pe sesiune → transportul SDK.
   */
  async function handleMcp(req, res) {
    // 1. Auth la FIECARE request (chiar și pentru sesiuni existente).
    const token = extractBearerToken(req);
    if (!isAuthorized(token, config.apiKey)) {
      logger.warn(
        `MCP: acces neautorizat (cheie: ${maskSecret(token)}, ${req.method} ${req.url})`
      );
      return sendJson(res, 401, { error: 'unauthorized' });
    }

    const sessionId = req.headers['mcp-session-id'];

    // 2. POST fără sesiune = inițializare → sesiune nouă (SDK-ul generează id-ul).
    if (req.method === 'POST' && !sessionId) {
      const server = buildMcpServer(deps);
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: () => randomUUID(),
        onsessioninitialized: (sid) => {
          sessions.set(sid, { server, transport });
          logger.debug(`MCP: sesiune nouă ${sid}`);
        },
      });
      transport.onclose = () => {
        if (transport.sessionId) sessions.delete(transport.sessionId);
      };
      transport.onerror = (err) => {
        logger.error('MCP: eroare transport:', err?.message ?? err);
      };
      await server.connect(transport);
      await transport.handleRequest(req, res);
      return;
    }

    // 3. GET/DELETE fără sesiune — cerere invalidă.
    if (!sessionId) {
      return sendJson(res, 400, { error: 'bad_request' });
    }

    // 4. Request pe sesiune existentă → transportul ei.
    const session = sessions.get(sessionId);
    if (!session) {
      return sendJson(res, 404, { error: 'session_not_found' });
    }
    await session.transport.handleRequest(req, res);
  }

  const httpServer = http.createServer((req, res) => {
    const run = async () => {
      try {
        const url = new URL(req.url ?? '/', 'http://localhost');
        /* Rute cu ȘI FĂRĂ prefix /mcp: un proxy din față poate strip-ui prefixul
           (/mcp/health ajunge ca /health) sau îl poate păstra — acceptăm ambele. */
        const bare = url.pathname.startsWith('/mcp/') ? url.pathname.slice(4) : url.pathname;
        if (bare === '/health' || bare === '/healthz') {
          return await handleHealth(req, res);
        }
        // MCP pe /mcp; acceptăm și pe / (unul dintre ele, pentru flexibilitate).
        const isMcp = url.pathname === '/mcp' || url.pathname === '/';
        if (!isMcp) {
          return sendJson(res, 404, { error: 'not_found' });
        }
        if (req.method !== 'POST' && req.method !== 'GET' && req.method !== 'DELETE') {
          return sendJson(res, 405, { error: 'method_not_allowed' });
        }
        await handleMcp(req, res);
      } catch (err) {
        logger.error('MCP: eroare la procesarea requestului:', err?.stack ?? err?.message ?? err);
        if (!res.headersSent) sendJson(res, 500, { error: 'internal_error' });
        else res.end();
      }
    };
    run();
  });

  return {
    httpServer,

    /**
     * Ascultă pe config.host (implicit 127.0.0.1 — doar local; HOST=0.0.0.0 în container).
     * @param {number} [port] — implicit config.port (din env PORT, default 3000)
     * @param {string} [host] — implicit config.host
     * @returns {Promise<http.Server>}
     */
    start(port = config.port, host = config.host ?? '127.0.0.1') {
      return new Promise((resolve, reject) => {
        const onError = (err) => {
          httpServer.off('error', onError);
          reject(err);
        };
        httpServer.once('error', onError);
        httpServer.listen(port, host, () => {
          httpServer.off('error', onError);
          logger.info(`MCP server ascultă pe ${host}:${port} (endpoint /mcp)`);
          resolve(httpServer);
        });
      });
    },
  };
}