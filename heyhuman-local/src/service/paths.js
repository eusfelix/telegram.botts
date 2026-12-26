/**
 * Căi și comanda de lansare pentru instalarea ca serviciu (autostart).
 * Funcții pure (injectabile) ca să fie testabile pe orice OS.
 */

import path from 'node:path';

export const SERVICE_NAME = 'heyhuman-local';
export const MAC_LABEL = 'dev.heyhuman.local';
export const WIN_TASK = 'HeyHumanLocal';

/**
 * Cum se pornește aplicația instalată.
 * - SEA (binar single-file):   { cmd: <binar copiat>, args: [] }
 * - bundle .mjs:               { cmd: <node>, args: [<.mjs copiat>] }
 * - rulare din surse/npx:      { cmd: <node>, args: [<src/index.js>] } (fără copiere)
 *
 * @param {{ isSea: boolean, execPath: string, entry: string, dataDir: string, platform: NodeJS.Platform }} o
 * @returns {{ cmd: string, args: string[], copyFrom: string|null, copyTo: string|null }}
 */
export function resolveLaunch({ isSea, execPath, entry, dataDir, platform }) {
  const p = platform === 'win32' ? path.win32 : path.posix;
  const binDir = p.join(dataDir, 'bin');
  if (isSea) {
    const to = p.join(binDir, platform === 'win32' ? 'heyhuman-local.exe' : 'heyhuman-local');
    return { cmd: to, args: [], copyFrom: execPath, copyTo: to };
  }
  if (entry.endsWith('.mjs')) {
    const to = p.join(binDir, 'heyhuman-local.mjs');
    return { cmd: execPath, args: [to], copyFrom: entry, copyTo: to };
  }
  return { cmd: execPath, args: [entry], copyFrom: null, copyTo: null };
}
