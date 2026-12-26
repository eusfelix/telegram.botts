/**
 * Logger simplu cu niveluri — output ULTERIOR pe stderr, cu timestamp.
 *
 * De ce mereu stderr: în modul MCP `stdio`, stdout este rezervat protocolului
 * JSON-RPC; orice scriere pe stdout ar corupe fluxul MCP. stderr e sigur în
 * ambele moduri (stdio și http) și în Docker (docker logs capturează ambele).
 */

const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };

function timestamp() {
  return new Date().toISOString();
}

/**
 * @param {'debug'|'info'|'warn'|'error'} minLevel
 */
export function createLogger(minLevel = 'info') {
  const threshold = LEVELS[minLevel] ?? LEVELS.info;

  const log = (level, args) => {
    if (LEVELS[level] < threshold) return;
    const line = [timestamp(), level.toUpperCase().padEnd(5), ...args];
    console.error(...line);
  };

  return {
    debug: (...args) => log('debug', args),
    info: (...args) => log('info', args),
    warn: (...args) => log('warn', args),
    error: (...args) => log('error', args),
  };
}