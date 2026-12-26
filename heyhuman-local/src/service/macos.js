/** launchd: LaunchAgent (pornește la login, repornit automat de launchd). */

import path from 'node:path';
import os from 'node:os';
import { MAC_LABEL } from './paths.js';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function plistPath(home = os.homedir()) {
  return path.posix.join(home, 'Library/LaunchAgents', `${MAC_LABEL}.plist`);
}

export function renderPlist({ launch, dataDir }) {
  const args = [launch.cmd, ...launch.args].map((a) => `    <string>${esc(a)}</string>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${MAC_LABEL}</string>
  <key>ProgramArguments</key>
  <array>
${args}
  </array>
  <key>WorkingDirectory</key><string>${esc(dataDir)}</string>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>5</integer>
  <key>StandardOutPath</key><string>${esc(path.posix.join(dataDir, 'logs/heyhuman-local.log'))}</string>
  <key>StandardErrorPath</key><string>${esc(path.posix.join(dataDir, 'logs/heyhuman-local.log'))}</string>
</dict>
</plist>
`;
}

export function installCommands({ uid, plist }) {
  const d = `gui/${uid}`;
  return [
    { argv: ['launchctl', 'bootout', d, plist], ignoreFail: true }, // reinstalare idempotentă
    { argv: ['launchctl', 'bootstrap', d, plist] },
    { argv: ['launchctl', 'enable', `${d}/${MAC_LABEL}`], ignoreFail: true },
    { argv: ['launchctl', 'kickstart', '-k', `${d}/${MAC_LABEL}`], ignoreFail: true },
  ];
}

export function uninstallCommands({ uid, plist }) {
  return [{ argv: ['launchctl', 'bootout', `gui/${uid}`, plist], ignoreFail: true }];
}

export function statusCommand({ uid }) {
  return { argv: ['launchctl', 'print', `gui/${uid}/${MAC_LABEL}`] };
}
