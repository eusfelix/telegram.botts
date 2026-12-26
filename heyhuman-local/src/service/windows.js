/**
 * Windows: Scheduled Task (la logon, utilizatorul curent, fără admin) care rulează
 * un launcher .vbs → proces ascuns, log în fișier, repornire automată la eșec.
 */

import { WIN_TASK } from './paths.js';

const xmlEsc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// În VBScript un " în string se scrie "".
const vbs = (s) => String(s).replace(/"/g, '""');

/** Launcher VBS: rulează `cmd /c ""exe" "arg" >> "log" 2>&1` ascuns (fereastră 0). */
export function renderLauncherVbs({ launch, logFile }) {
  const inner = [launch.cmd, ...launch.args].map((a) => `"${a}"`).join(' ') + ` >> "${logFile}" 2>&1`;
  const cmdline = `cmd.exe /c "${inner}"`;
  return `' HeyHuman Local — launcher ascuns (generat de \`heyhuman-local install\`)\r\n` +
    `CreateObject("WScript.Shell").Run "${vbs(cmdline)}", 0, False\r\n`;
}

export function renderTaskXml({ vbsFile, workDir, userId }) {
  return `<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.4" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo><Description>HeyHuman Local (self-hosted Telegram MCP bridge)</Description></RegistrationInfo>
  <Triggers>
    <LogonTrigger><Enabled>true</Enabled><UserId>${xmlEsc(userId)}</UserId></LogonTrigger>
  </Triggers>
  <Principals>
    <Principal id="Author"><UserId>${xmlEsc(userId)}</UserId><LogonType>InteractiveToken</LogonType><RunLevel>LeastPrivilege</RunLevel></Principal>
  </Principals>
  <Settings>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <StartWhenAvailable>true</StartWhenAvailable>
    <ExecutionTimeLimit>PT0S</ExecutionTimeLimit>
    <RestartOnFailure><Interval>PT1M</Interval><Count>999</Count></RestartOnFailure>
    <Hidden>true</Hidden>
    <Enabled>true</Enabled>
  </Settings>
  <Actions Context="Author">
    <Exec>
      <Command>wscript.exe</Command>
      <Arguments>//B //Nologo "${xmlEsc(vbsFile)}"</Arguments>
      <WorkingDirectory>${xmlEsc(workDir)}</WorkingDirectory>
    </Exec>
  </Actions>
</Task>
`;
}

export function installCommands({ xmlFile }) {
  return [
    { argv: ['schtasks', '/Create', '/TN', WIN_TASK, '/XML', xmlFile, '/F'] },
    { argv: ['schtasks', '/Run', '/TN', WIN_TASK], ignoreFail: true },
  ];
}

export function uninstallCommands() {
  return [{ argv: ['schtasks', '/Delete', '/TN', WIN_TASK, '/F'], ignoreFail: true }];
}

export function statusCommand() {
  return { argv: ['schtasks', '/Query', '/TN', WIN_TASK] };
}

/** Oprește procesul pornit de task (wscript nu îl omoară): după PID-ul scris de aplicație. */
export function killCommand(pid) {
  return { argv: ['taskkill', '/PID', String(pid), '/T', '/F'], ignoreFail: true };
}
