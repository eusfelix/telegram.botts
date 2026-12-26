/**
 * Planul de instalare/dezinstalare ca serviciu, per OS — pur (fără I/O), ca să
 * poată fi testat și afișat cu --dry-run. Execuția e în cli.js.
 */

import path from 'node:path';
import { resolveLaunch } from './paths.js';
import * as linux from './linux.js';
import * as mac from './macos.js';
import * as win from './windows.js';

export const SUPPORTED = ['linux', 'darwin', 'win32'];

/**
 * @param {object} o
 * @param {NodeJS.Platform} o.platform
 * @param {string} o.dataDir
 * @param {string} o.home
 * @param {boolean} o.isSea
 * @param {string} o.execPath
 * @param {string} o.entry
 * @param {number} [o.uid]
 * @param {string} [o.user]
 * @param {string} [o.userId]   Windows: DOMAIN\user
 */
export function buildPlan(o) {
  if (!SUPPORTED.includes(o.platform)) {
    throw new Error(`Platformă nesuportată: ${o.platform} (suportate: linux, macOS, Windows).`);
  }
  const launch = resolveLaunch(o);
  const p = o.platform === 'win32' ? path.win32 : path.posix;
  const logDir = p.join(o.dataDir, 'logs');
  const logFile = p.join(logDir, 'heyhuman-local.log');
  const pidFile = p.join(o.dataDir, 'heyhuman-local.pid');
  const base = { launch, logDir, logFile, pidFile, platform: o.platform };

  if (o.platform === 'linux') {
    const system = o.uid === 0;
    const unit = linux.unitPath({ system, home: o.home });
    return {
      ...base,
      kind: system ? 'systemd (system)' : 'systemd (user + linger)',
      files: [{ path: unit, content: linux.renderUnit({ launch, dataDir: o.dataDir, system }) }],
      install: linux.installCommands({ system, user: o.user }),
      uninstall: linux.uninstallCommands({ system }),
      status: linux.statusCommand({ system }),
      removeOnUninstall: [unit],
      startsAt: system ? 'boot' : 'boot (cu linger) — altfel la primul login',
    };
  }
  if (o.platform === 'darwin') {
    const plist = mac.plistPath(o.home);
    return {
      ...base,
      kind: 'launchd (LaunchAgent)',
      files: [{ path: plist, content: mac.renderPlist({ launch, dataDir: o.dataDir }) }],
      install: mac.installCommands({ uid: o.uid, plist }),
      uninstall: mac.uninstallCommands({ uid: o.uid, plist }),
      status: mac.statusCommand({ uid: o.uid }),
      removeOnUninstall: [plist],
      startsAt: 'login (LaunchAgent)',
    };
  }
  const vbsFile = p.join(o.dataDir, 'launcher.vbs');
  const xmlFile = p.join(o.dataDir, 'task.xml');
  return {
    ...base,
    kind: 'Scheduled Task',
    files: [
      { path: vbsFile, content: win.renderLauncherVbs({ launch, logFile }) },
      // schtasks /XML cere UTF-16 LE cu BOM
      { path: xmlFile, content: win.renderTaskXml({ vbsFile, workDir: o.dataDir, userId: o.userId }), encoding: 'utf16le' },
    ],
    install: win.installCommands({ xmlFile }),
    uninstall: win.uninstallCommands(),
    status: win.statusCommand(),
    killPid: (pid) => win.killCommand(pid),
    removeOnUninstall: [vbsFile, xmlFile],
    startsAt: 'logon (utilizatorul curent)',
  };
}
