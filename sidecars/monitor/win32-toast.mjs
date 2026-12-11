/**
 * Cross-OS Non-Focus-Stealing Native Notification Helper (`v0.7.0`, Zero Temp Files, Zero `.lnk` Writes).
 *
 * - Windows 10/11: Uses built-in `Windows.UI.Notifications.ToastNotificationManager` via absolute
 *   `%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe -NoProfile -NonInteractive -WindowStyle Hidden -EncodedCommand`.
 * - macOS: Uses `/usr/bin/osascript` `display notification` (strictly escaped, `shell: false`).
 * - Linux: Uses `notify-send` (`shell: false`, `--` argument terminator).
 *
 * Respects user Quiet Hours and Focus-1h DND state uniformly across all operating systems.
 */

import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { win32 as win32Path } from 'node:path';

const WINDOWS_POWERSHELL_AUMID =
  '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe';

/**
 * Resolves the absolute Windows PowerShell 5.1 binary under `%SystemRoot%` to avoid PATH hijacking.
 */
export function resolveWin32PowerShellExecutable(env = process.env, existsSyncImpl = existsSync) {
  const sysRoot = (typeof env?.SystemRoot === 'string' && env.SystemRoot.trim()) ||
    (typeof env?.WINDIR === 'string' && env.WINDIR.trim()) ||
    'C:\\Windows';
  const candidate = win32Path.join(sysRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  if (existsSyncImpl(candidate)) {
    return candidate;
  }
  return 'powershell.exe';
}

function escapeAppleScriptString(text) {
  return String(text ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"');
}

/**
 * Builds safe `osascript` argv for macOS notifications (`shell: false`).
 */
export function buildMacOsNotificationArgs({
  title = 'Antigravity Family Quota',
  body = '',
  attribution = 'Antigravity Family Control',
  silent = false,
} = {}) {
  const cleanTitle = stripControlChars(title, 100) || 'Antigravity Family Quota';
  const cleanBody = stripControlChars(body, 320);
  const cleanAttr = stripControlChars(attribution, 80);
  const parts = [
    `display notification "${escapeAppleScriptString(cleanBody || cleanTitle)}"`,
    `with title "${escapeAppleScriptString(cleanTitle)}"`,
  ];
  if (cleanAttr) {
    parts.push(`subtitle "${escapeAppleScriptString(cleanAttr)}"`);
  }
  if (!silent) {
    parts.push('sound name "default"');
  }
  return ['-e', parts.join(' ')];
}

/**
 * Builds safe `notify-send` argv for Linux notifications (`shell: false`).
 */
export function buildLinuxNotifySendArgs({
  title = 'Antigravity Family Quota',
  body = '',
  attribution = 'Antigravity Family Control',
  silent = false,
} = {}) {
  const cleanTitle = stripControlChars(title, 100) || 'Antigravity Family Quota';
  const cleanBody = stripControlChars(body, 320);
  const cleanAttr = stripControlChars(attribution, 80) || 'Antigravity Family Control';
  const args = [
    '--app-name',
    cleanAttr,
    '--urgency',
    silent ? 'low' : 'normal',
    '--',
    cleanTitle,
  ];
  if (cleanBody) {
    args.push(cleanBody);
  }
  return args;
}

function encodePsUtf8Base64(text) {
  return Buffer.from(String(text ?? ''), 'utf8').toString('base64');
}

function stripControlChars(raw, maxLen = 280) {
  return String(raw ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    .replace(/\r?\n/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

/**
 * Checks whether notifications should be suppressed due to manual DND ("Focus 1h mute")
 * or configured Quiet Hours (`startHour`..`endHour`, supporting midnight wrap like 23..8).
 */
export function isInQuietHoursOrDnd({
  quietHours = null,
  dndUntilMs = null,
  nowMs = Date.now(),
} = {}) {
  if (typeof dndUntilMs === 'number' && Number.isFinite(dndUntilMs) && dndUntilMs > nowMs) {
    return true;
  }
  if (!quietHours || quietHours.enabled !== true) {
    return false;
  }
  const start = Number(quietHours.startHour);
  const end = Number(quietHours.endHour);
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || start > 23 || end < 0 || end > 23) {
    return false;
  }
  if (start === end) {
    return false;
  }
  const hour = new Date(nowMs).getHours();
  if (start < end) {
    return hour >= start && hour < end;
  }
  // Wraps across midnight (e.g. 23:00 -> 08:00)
  return hour >= start || hour < end;
}

/**
 * Generates the PowerShell WinRT Toast script (pure string builder, safe to parse-test).
 */
export function buildWin32ToastScript({
  title = 'Antigravity 家庭配额',
  body = '',
  attribution = 'Antigravity Family Control',
  tag = 'agy-fc-default',
  group = 'agy-fc',
  silent = false,
  appId = WINDOWS_POWERSHELL_AUMID,
} = {}) {
  const cleanTitle = stripControlChars(title, 100) || 'Antigravity 家庭配额';
  const cleanBody = stripControlChars(body, 320);
  const cleanAttribution = stripControlChars(attribution, 80);
  const safeTag = createHash('sha256').update(String(tag || 'default')).digest('hex').slice(0, 16);
  const safeGroup = String(group || 'agy-fc').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 16) || 'agy-fc';

  const titleB64 = encodePsUtf8Base64(cleanTitle);
  const bodyB64 = encodePsUtf8Base64(cleanBody);
  const attrB64 = encodePsUtf8Base64(cleanAttribution);
  const appIdB64 = encodePsUtf8Base64(appId);

  return [
    "$ErrorActionPreference = 'Stop'",
    '$enc = [System.Text.Encoding]::UTF8',
    `$title = $enc.GetString([System.Convert]::FromBase64String('${titleB64}'))`,
    `$body = $enc.GetString([System.Convert]::FromBase64String('${bodyB64}'))`,
    `$attr = $enc.GetString([System.Convert]::FromBase64String('${attrB64}'))`,
    `$appId = $enc.GetString([System.Convert]::FromBase64String('${appIdB64}'))`,
    'try {',
    '  [void][Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime]',
    '  [void][Windows.UI.Notifications.ToastNotification, Windows.UI.Notifications, ContentType = WindowsRuntime]',
    '  [void][Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime]',
    '  $notifier = [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($appId)',
    '  if ($notifier.Setting -ne [Windows.UI.Notifications.NotificationSetting]::Enabled) {',
    '    Write-Output "disabled"',
    '    exit 0',
    '  }',
    '  $xml = New-Object Windows.Data.Xml.Dom.XmlDocument',
    `  $audioXml = ${silent ? "'<audio silent=\"true\" />'" : "''"}`,
    '  $escTitle = [System.Security.SecurityElement]::Escape($title)',
    '  $escBody = [System.Security.SecurityElement]::Escape($body)',
    '  $escAttr = [System.Security.SecurityElement]::Escape($attr)',
    '  $attrXml = if ($escAttr) { "<text placement=""attribution"">$escAttr</text>" } else { "" }',
    '  $xmlStr = "<toast><visual><binding template=""ToastGeneric""><text>$escTitle</text><text>$escBody</text>$attrXml</binding></visual>$audioXml</toast>"',
    '  $xml.LoadXml($xmlStr)',
    '  $toast = New-Object Windows.UI.Notifications.ToastNotification $xml',
    `  $toast.Tag = '${safeTag}'`,
    `  $toast.Group = '${safeGroup}'`,
    '  $notifier.Show($toast)',
    '  Write-Output "shown"',
    '} catch {',
    '  Write-Output ("error:" + $_.Exception.GetType().Name)',
    '}',
  ].join('\n');
}

/**
 * Displays a non-focus-stealing native OS notification:
 * - Windows: WinRT Toast via absolute `%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe`
 * - macOS: `/usr/bin/osascript` (`display notification`)
 * - Linux: `notify-send`
 *
 * Respects Quiet Hours & DND on all platforms and never throws.
 */
export function showWin32Toast(options = {}) {
  if (
    !options.ignoreDnd &&
    isInQuietHoursOrDnd({
      quietHours: options.quietHours ?? null,
      dndUntilMs: options.dndUntilMs ?? null,
      nowMs: options.nowMs ?? Date.now(),
    })
  ) {
    return Promise.resolve({ shown: false, reason: 'dnd_suppressed' });
  }

  const platform = options.platformOverride || process.platform;

  if (platform === 'darwin') {
    const args = buildMacOsNotificationArgs(options);
    const osaExe = existsSync('/usr/bin/osascript') ? '/usr/bin/osascript' : 'osascript';
    return new Promise((resolve) => {
      let settled = false;
      let timer = null;
      let child = null;
      const finish = (result) => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        resolve(result);
      };
      try {
        child = spawn(osaExe, args, { shell: false, stdio: ['ignore', 'ignore', 'ignore'] });
        timer = setTimeout(() => {
          try { child.kill(); } catch {}
          finish({ shown: false, reason: 'timeout', platform: 'darwin' });
        }, 6000);
        timer.unref?.();
        child.once('error', () => finish({ shown: false, reason: 'spawn_error', platform: 'darwin' }));
        child.once('close', (code) => {
          finish(code === 0 ? { shown: true, reason: 'shown', platform: 'darwin' } : { shown: false, reason: `exit_${code}`, platform: 'darwin' });
        });
      } catch {
        finish({ shown: false, reason: 'spawn_exception', platform: 'darwin' });
      }
    });
  }

  if (platform === 'linux') {
    const args = buildLinuxNotifySendArgs(options);
    return new Promise((resolve) => {
      let settled = false;
      let timer = null;
      let child = null;
      const finish = (result) => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        resolve(result);
      };
      try {
        child = spawn('notify-send', args, { shell: false, stdio: ['ignore', 'ignore', 'ignore'] });
        timer = setTimeout(() => {
          try { child.kill(); } catch {}
          finish({ shown: false, reason: 'timeout', platform: 'linux' });
        }, 6000);
        timer.unref?.();
        child.once('error', () => finish({ shown: false, reason: 'notify_send_unavailable', platform: 'linux' }));
        child.once('close', (code) => {
          finish(code === 0 ? { shown: true, reason: 'shown', platform: 'linux' } : { shown: false, reason: `exit_${code}`, platform: 'linux' });
        });
      } catch {
        finish({ shown: false, reason: 'spawn_exception', platform: 'linux' });
      }
    });
  }

  if (platform !== 'win32') {
    return Promise.resolve({ shown: false, reason: 'unsupported_platform', platform });
  }

  const psScript = buildWin32ToastScript(options);
  const encoded = Buffer.from(psScript, 'utf16le').toString('base64');
  const psExe = resolveWin32PowerShellExecutable(options.env || process.env);

  return new Promise((resolve) => {
    let settled = false;
    let timer = null;
    let child = null;

    const finish = (result) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      resolve(result);
    };

    try {
      child = spawn(
        psExe,
        ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-EncodedCommand', encoded],
        { shell: false, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }
      );
      let out = '';
      child.stdout.on('data', (chunk) => {
        if (out.length < 512) out += chunk.toString('utf8');
      });
      timer = setTimeout(() => {
        try {
          child.kill();
        } catch {
          // Ignore kill error
        }
        finish({ shown: false, reason: 'timeout', platform: 'win32' });
      }, 6000);
      timer.unref?.();

      child.once('error', () => finish({ shown: false, reason: 'spawn_error', platform: 'win32' }));
      child.once('close', () => {
        const trimmed = out.trim();
        if (trimmed === 'shown') finish({ shown: true, reason: 'shown', platform: 'win32' });
        else if (trimmed === 'disabled') finish({ shown: false, reason: 'disabled_or_focus_assist', platform: 'win32' });
        else finish({ shown: false, reason: trimmed || 'failed', platform: 'win32' });
      });
    } catch {
      finish({ shown: false, reason: 'spawn_exception', platform: 'win32' });
    }
  });
}
