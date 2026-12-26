/**
 * Logger simplu cu niveluri — output pe stdout/stderr, cu timestamp.
 * Fără dependențe externe; pe Enhance logurile ajung în panel/persistent_app_*.log.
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
    if (level === 'error') {
      console.error(...line);
    } else {
      console.log(...line);
    }
  };

  return {
    debug: (...args) => log('debug', args),
    info: (...args) => log('info', args),
    warn: (...args) => log('warn', args),
    error: (...args) => log('error', args),
  };
}