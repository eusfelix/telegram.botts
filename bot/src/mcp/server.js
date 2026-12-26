/**
 * Server MCP remote (Streamable HTTP) pe node:http — un singur endpoint `/mcp`.
 *
 * ARHITECTURĂ (SDK @modelcontextprotocol/sdk v1.32.3):
 * - Un `StreamableHTTPServerTransport` per sesiune. Sesiunile sunt generate și
 *   validate de SDK prin header-ul `Mcp-Session-Id` (`sessionIdGenerator`);
 *   DELETE închide sesiunea (transportul apelează `onsessionclosed` + `close()`).
 * - Fiecare sesiune primește propria instanță `McpServer`, cu tool-urile înregistrate.
 *
 * DE CE CONTEXTUL AGENTULUI SE PASĂ PRIN CLOSURE (și nu prin `extra`)?
 * `RequestHandlerExtra` din SDK expune `signal`, `requestId`, `sessionId`, `authInfo`
 * și `requestInfo` (header-ele HTTP originale), dar NU permite injectarea unui context
 * custom per request în handler-ele de tool-uri. Am ales pattern-ul recomandat de SDK
 * pentru transporturi authenticate (exemplul oficial "streamableHttpServerWithAuth"):
 * o sesiune = o cheie = un agent înregistrat, deci contextul (agent_id, agent_name,
 * user_id, language) e capturat o dată la crearea sesiunii.
 * Revocarea cheii/agentului e aplicată la fiecare request HTTP (401 imediat),
 * nu doar la tool calls.
 *
 * AUTH: fiecare request la /mcp cere `Authorization: Bearer <cheie>` validă
 * (cheia rezolvă agentul + user-ul owner prin db.findAgentByKey);
 * lipsă/invalid → 401 JSON `{ "error": "unauthorized" }`.
 * LOGGING: cheile se loghează mascat (doar primele 11 caractere).
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';

import { createTelegramApi } from '../services/telegram.js';
import { REPLIES_CHANGED } from '../lib/events.js';
import { extractBearerToken, resolveAgent } from './auth.js';
import { registerSendMessage } from './tools/send-message.js';
import { registerGetMessages } from './tools/get-messages.js';
import { registerWaitForReply } from './tools/wait-for-reply.js';
import { registerAskQuestion } from './tools/ask-question.js';
import { registerWaitForAnswer } from './tools/wait-for-answer.js';
import { registerSendPhoto } from './tools/send-photo.js';
import { registerSendDocument } from './tools/send-document.js';
import { registerGetMe } from './tools/get-me.js';

const SERVER_INFO = { name: 'heyhuman', version: '0.1.0' };

/**
 * Instrucțiuni la nivel de server (trimise clientului MCP la initialize, în
 * `instructions`) — ajută agentul să aleagă corect tool-ul din primul apel,
 * fără să ghicească din nume.
 */
export const SERVER_INSTRUCTIONS = [
  'Telegram bridge for the user. Each agent is bound to one Telegram chat (private chat or group) chosen when it was created: you never pass a chat id — every tool acts on that chat.',
  '',
  'How to talk to the user:',
  '- send_message (or send_photo / send_document) posts to the user on Telegram.',
  '- wait_for_reply blocks until the user writes in that chat, then returns the new messages.',
  '- Typical loop: send_message -> wait_for_reply -> answer -> repeat.',
  '- When you need a decision, ask_question posts the question with one inline button per option and returns the tapped option or the user\'s text reply; on timeout keep waiting with wait_for_answer.',
  '',
  'Delivery rules:',
  '- Incoming user messages are ephemeral: server memory only, at most 10 minutes, never persisted. Use get_messages to read history without blocking.',
  '- Bot commands (/start, /agents, ...) are not delivered to agents.',
  '- When several agents share a chat, only replies to your own message reach you; send a message first so the user can reply to it.',
  '- If the user ran /replies off, the input tools (get_messages / wait_for_reply / ask_question / wait_for_answer) are removed from the tool list until /replies on; if still called, they return a clear error instead of messages.',
  '- Tool results are JSON text.',
].join('\n');

/** Tipuri MIME pentru fișierele statice ale landing page-ului. */
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

/** Maschează cheia pentru loguri: doar primele 11 caractere; cheile scurte se redactează complet. */
export function maskKey(key) {
  if (typeof key !== 'string' || key.length === 0) return '(missing)';
  if (key.length <= 11) return '(redacted)';
  return `${key.slice(0, 11)}...`;
}

/**
 * Creează serverul MCP (fără să asculte încă pe port).
 * @param {object} deps
 * @param {object} deps.db — createDbService(pool): findAgentByKey, touchAgent, health
 * @param {object} deps.config — din loadConfig(): botToken, port
 * @param {{ info: Function, warn: Function, error: Function, debug: Function }} deps.logger
 * @param {object} deps.messages — createMessageStore(): mesajele efemere din RAM (get_messages/wait_for_reply)
 * @param {object} [deps.routes] — createReplyRouter(): message_id trimis → agent/sesiune (rutare reply)
 * @param {object} [deps.questions] — createQuestionStore(): întrebările active ask_question (butoane + răspunsuri, doar în RAM)
 * @param {import('node:events').EventEmitter} [deps.events] — bus-ul intern (lib/events.js):
 *   la REPLIES_CHANGED (emits de handler-ul /replies) ascunde/arată tool-urile de
 *   input ale sesiunilor userului. Opțional; fără el tool-urile rămân în listă
 *   (enforcement-ul de la apel rămâne la fel).
 */
export function createMcpServer({ db, config, logger, runtime = {}, messages, routes, questions, events }) {
  const telegram = createTelegramApi(config.botToken);
  /** @type {Map<string, { server: McpServer, transport: StreamableHTTPServerTransport, agentId: number, userId: number, inboundTools: object[] }>} */
  const sessions = new Map();

  /**
   * Starea /replies a userului (fail-open): la eroare de DB sau fără
   * db.isRepliesEnabled, tool-urile de input RAMÂN vizibile — granița reală
   * rămâne verificarea de la fiecare apel (REPLIES_DISABLED_ERROR).
   */
  async function repliesEnabledFor(userId) {
    if (typeof db.isRepliesEnabled !== 'function' || userId === undefined || userId === null) {
      return true;
    }
    try {
      return (await db.isRepliesEnabled(userId)) !== false;
    } catch (err) {
      logger.warn('MCP: isRepliesEnabled a eșuat (fail-open):', err?.message ?? err);
      return true;
    }
  }

  /**
   * Ascunde/arată tool-urile de input ale unei sesiuni. `disable()`/`enable()`
   * din SDK elimină tool-ul din tools/list și trimite notificarea listChanged
   * către clienții conectați (cele care nu o onorează îl re-citesc la
   * reconectare; până atunci un apel pe tool-ul dezactivat e respins de SDK).
   * Tool-urile fake din teste nu au enable/disable → nu se întâmplă nimic.
   */
  function setInboundToolsEnabled(tools, enabled) {
    for (const tool of tools ?? []) {
      if (!tool) continue;
      if (enabled) tool.enable?.();
      else tool.disable?.();
    }
  }

  // /replies on|off din bot → ascunde/arată tool-urile de input în sesiunile
  // userului (botul și MCP-ul împart același proces și același bus de evenimente).
  // Un ascultător defectiv nu trebuie să arunce în emititorul botului.
  if (typeof events?.on === 'function') {
    events.on(REPLIES_CHANGED, (payload) => {
      const { userId, enabled } = payload ?? {};
      try {
        for (const session of sessions.values()) {
          if (session.userId !== userId) continue;
          setInboundToolsEnabled(session.inboundTools, enabled !== false);
        }
      } catch (err) {
        logger.warn('MCP: applied replies:changed eșuat:', err?.message ?? err);
      }
    });
  }

  /**
   * Construiește un McpServer cu tool-urile legate de agentul sesiunii.
   * Tool-urile de INPUT (get_messages, wait_for_reply, ask_question,
   * wait_for_answer) sunt dezactivate din listă dacă userul are deja /replies
   * off la crearea sesiunii; starea se actualizează și la REPLIES_CHANGED.
   * @returns {Promise<{ server: McpServer, inboundTools: object[] }>}
   */
  async function buildServer(agent) {
    const server = new McpServer(SERVER_INFO, { instructions: SERVER_INSTRUCTIONS });
    const deps = { db, telegram, agent, messages, routes, questions };
    registerSendMessage(server, deps);
    const inboundTools = [
      registerGetMessages(server, deps),
      registerWaitForReply(server, deps),
      registerAskQuestion(server, deps),
      registerWaitForAnswer(server, deps),
    ].filter(Boolean);
    registerSendPhoto(server, deps);
    registerSendDocument(server, deps);
    registerGetMe(server, deps);
    if (!(await repliesEnabledFor(agent?.user_id))) {
      setInboundToolsEnabled(inboundTools, false);
    }
    return { server, inboundTools };
  }

  function sendJson(res, status, body) {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(body));
  }

  /**
   * GET /health — stare JSON, FĂRĂ auth (sondă de deploy/monitorizare).
   * ok=true doar dacă DB-ul răspunde ȘI toate tabelele există ȘI botul rulează.
   * Nu divulgă secrete (doar nume tabele / flags). 503 dacă ceva nu e gata.
   */
  async function handleHealth(req, res) {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return sendJson(res, 405, { error: 'method_not_allowed' });
    }
    const body = {
      ok: false,
      service: SERVER_INFO.name,
      version: SERVER_INFO.version,
      time: new Date().toISOString(),
      uptime_s: Math.round(process.uptime()),
      serve_static: config.serveStatic,
      db: { ok: false },
      bot: { running: runtime.botRunning === true },
    };
    const h = await db.health();
    body.db = h.connected
      ? { ok: h.missing.length === 0, tablesPresent: h.tablesPresent, tablesExpected: h.tablesExpected, missing: h.missing }
      : { ok: false, error: h.error };
    body.ok = body.db.ok === true && body.bot.running === true;
    return sendJson(res, body.ok ? 200 : 503, body);
  }

  /**
   * GET /stats — contoare AGREGATE pe ultimele 24h: agenți activi (văzuți de
   * server prin last_used_at, nevocați) și mesaje relayate (dus = agent →
   * Telegram, întors = Telegram → agent). FĂRĂ auth, ca /health: date publice
   * pentru landing page. PRIVACY: doar numere — fără nume de agenți, ID-uri,
   * chat-uri, conținut de mesaje sau alte date personale. Cache 60s ca paginile
   * să nu bombardeze DB-ul; la eroare DB fără cache → 503 (frontendul ascunde
   * contoarele).
   */
  const STATS_CACHE_MS = 60000;
  /** @type {{ at: number, body: object } | null} */
  let statsCache = null;

  async function handleStats(req, res) {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return sendJson(res, 405, { error: 'method_not_allowed' });
    }
    const now = Date.now();
    if (statsCache && now - statsCache.at < STATS_CACHE_MS) {
      return sendJson(res, 200, statsCache.body);
    }
    let body;
    try {
      const n = await db.countActiveAgents(24);
      // Contorul de mesaje relayate (dus/intors) e best-effort: dacă lipsește
      // sau query-ul eșuează, /stats rămâne 200 cu 0 în loc să pice tot.
      let relayed = { out: 0, in: 0 };
      if (typeof db.countRelayedMessages === 'function') {
        try {
          const found = await db.countRelayedMessages(24);
          relayed = {
            out: Number(found?.out) || 0,
            in: Number(found?.in) || 0,
          };
        } catch (err) {
          logger.warn('MCP: stats: eroare contoare mesaje:', err?.message ?? err);
        }
      }
      body = {
        ok: true,
        window_hours: 24,
        agents_active_24h: n,
        messages_out_24h: relayed.out,
        messages_in_24h: relayed.in,
        time: new Date().toISOString(),
      };
    } catch (err) {
      logger.warn('MCP: stats: eroare DB:', err?.message ?? err);
      body = statsCache ? statsCache.body : { ok: false, error: 'unavailable' };
    }
    if (body.ok) statsCache = { at: now, body };
    return sendJson(res, body.ok ? 200 : 503, body);
  }

  // ── Landing page static ────────────────────────────────────────────────────
  // Când PROXY PATH = `/` (configurația Enhance a acestui site), TOT domain-ul
  // ajunge la aplicație, deci public_html (sora sura) se servește de aici,
  // pentru orice cale non-/mcp. Pe server: cwd = <home>/bot → ../public_html.
  const STATIC_DIR = path.resolve(
    process.env.PUBLIC_HTML_DIR ?? path.resolve(process.cwd(), '..', 'public_html')
  );
  const STATIC_ROOT = STATIC_DIR + path.sep;

  function serveStatic(req, res) {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return sendJson(res, 405, { error: 'method_not_allowed' });
    }
    const urlPath = decodeURIComponent((req.url ?? '/').split('?')[0]);
    const rel = urlPath === '/' ? '/index.html' : urlPath;
    const resolved = path.resolve(STATIC_DIR, '.' + rel);
    // Guard anti path-traversal: doar fișiere din interiorul STATIC_DIR.
    if (resolved !== STATIC_DIR && !resolved.startsWith(STATIC_ROOT)) {
      return sendJson(res, 403, { error: 'forbidden' });
    }
    const sendFile = (filePath, stat) => {
      const type = MIME_TYPES[path.extname(filePath).toLowerCase()] ?? 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': type, 'Content-Length': stat.size });
      if (req.method === 'HEAD') return res.end();
      const stream = fs.createReadStream(filePath);
      stream.on('error', () => res.end());
      stream.pipe(res);
    };
    fs.stat(resolved, (err, stat) => {
      if (!err && stat.isDirectory()) {
        // /ro (fără slash) → 301 către /ro/ (canonical cu slash, ca Apache).
        if (!urlPath.endsWith('/')) {
          const q = (req.url ?? '').indexOf('?');
          const search = q === -1 ? '' : req.url.slice(q);
          res.writeHead(301, { Location: urlPath + '/' + search });
          return res.end();
        }
        // /ro/ → ro/index.html (directory index). Guard again pe calea finală.
        const index = path.resolve(resolved, 'index.html');
        if (!index.startsWith(STATIC_ROOT)) return sendJson(res, 403, { error: 'forbidden' });
        return fs.stat(index, (err2, stat2) => {
          if (err2 || !stat2.isFile()) return sendJson(res, 404, { error: 'not_found' });
          sendFile(index, stat2);
        });
      }
      if (err || !stat.isFile()) {
        return sendJson(res, 404, { error: 'not_found' });
      }
      sendFile(resolved, stat);
    });
  }

  /**
   * Procesează un request pe /mcp: auth → rutare pe sesiune → transportul SDK.
   */
  async function handleMcp(req, res) {
    // 1. Auth la FIECARE request (chiar și pentru sesiuni existente).
    const token = extractBearerToken(req);
    let agent;
    try {
      agent = await resolveAgent(db, token);
    } catch (err) {
      logger.error(
        `MCP: eroare DB la autentificare (cheie: ${maskKey(token)}):`,
        err?.message ?? err
      );
      return sendJson(res, 500, { error: 'internal_error' });
    }
    if (!agent) {
      logger.warn(
        `MCP: acces neautorizat (cheie: ${maskKey(token)}, ${req.method} ${req.url})`
      );
      return sendJson(res, 401, { error: 'unauthorized' });
    }

    // Best-effort: last_used_at al agentului; o eroare DB nu blochează request-ul.
    try {
      await db.touchAgent(agent.agent_id);
    } catch (err) {
      logger.warn('MCP: touchAgent eșuat:', err?.message ?? err);
    }

    const sessionId = req.headers['mcp-session-id'];

    // 2. POST fără sesiune = inițializare → sesiune nouă (SDK-ul generează id-ul).
    if (req.method === 'POST' && !sessionId) {
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: () => randomUUID(),
        onsessioninitialized: (sid) => {
          sessions.set(sid, {
            server,
            transport,
            agentId: agent.agent_id,
            userId: agent.user_id,
            inboundTools,
          });
          logger.debug(
            `MCP: sesiune nouă ${sid} (agent ${agent.agent_name}, user ${agent.user_id})`
          );
        },
      });
      const { server, inboundTools } = await buildServer(agent);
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

    // 4. Request pe sesiune existentă → transportul ei. Sesiunea aparține agentului
    //    (cheii) care a deschis-o; alt agent (cheie validă) primește 404 ca la
    //    sesiune inexistentă (nu revelăm existența sesiunii altcuiva).
    const session = sessions.get(sessionId);
    if (!session || session.agentId !== agent.agent_id) {
      return sendJson(res, 404, { error: 'session_not_found' });
    }
    await session.transport.handleRequest(req, res);
  }

  const httpServer = http.createServer((req, res) => {
    const run = async () => {
      try {
        const url = new URL(req.url ?? '/', 'http://localhost');
        /* Rute publice CU ȘI FĂRĂ prefix /mcp: proxy-ul Enhance poate strip-ui
           prefixul (/mcp/health ajunge ca /health) sau îl poate păstra —
           acceptăm ambele forme, ca în orice configurație. */
        const bare = url.pathname.startsWith('/mcp/') ? url.pathname.slice(4) : url.pathname;
        // Health check public (JSON), înaintea oricărei rute MCP/static.
        if (bare === '/health' || bare === '/healthz') {
          return await handleHealth(req, res);
        }
        // Stats public agregat (număr agenți activi 24h), înainte de static.
        if (bare === '/stats') {
          return await handleStats(req, res);
        }
        // MCP pe /mcp; cu SERVE_STATIC=0 (panel PROXY PATH=/mcp) și pe / —
        // pentru că unele versiuni de proxy Enhance STRIP prefixul /mcp înainte
        // de forward, altele nu; acceptăm ambele forme.
        const isMcp =
          url.pathname === '/mcp' || (!config.serveStatic && url.pathname === '/');
        if (!isMcp) {
          if (!config.serveStatic) {
            return sendJson(res, 404, { error: 'not_found' });
          }
          // SERVE_STATIC=1 (panel PROXY PATH=/): tot domain-ul ajunge aici,
          // deci servim landing-ul static din public_html pe căile non-MCP.
          return serveStatic(req, res);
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
     * Ascultă pe 0.0.0.0 (cerință: proxy-ul Enhance conectează la interfața containerului).
     * @param {number} [port] — implicit config.port (din env PORT, default 3000)
     * @returns {Promise<http.Server>}
     */
    start(port = config.port) {
      return new Promise((resolve, reject) => {
        const onError = (err) => {
          httpServer.off('error', onError);
          reject(err);
        };
        httpServer.once('error', onError);
        httpServer.listen(port, '0.0.0.0', () => {
          httpServer.off('error', onError);
          logger.info(`MCP server ascultă pe 0.0.0.0:${port} (endpoint /mcp)`);
          resolve(httpServer);
        });
      });
    },
  };
}