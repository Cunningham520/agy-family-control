/**
 * Native Windows Non-Focus-Stealing WinRT Toast Notification Helper (Zero Temp Files, Zero `.lnk` Writes).
 *
 * Uses Windows 10/11 built-in `Windows.UI.Notifications.ToastNotificationManager` via
 * `powershell.exe -NoProfile -NonInteractive -WindowStyle Hidden -EncodedCommand`
 * with the standard Windows PowerShell AppUserModelID so notifications appear cleanly
 * in Windows Action Center without creating Start Menu shortcuts or stealing keyboard focus.
 *
 * Respects user Quiet Hours and Focus-1h DND state. Windows-only.
 */

import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';

const WINDOWS_POWERSHELL_AUMID =
  '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe';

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
 * Displays a non-focus-stealing Windows Toast notification via WinRT.
 * Never steals keyboard focus and never throws on unavailable WinRT or disabled Focus Assist.
 */
export function showWin32Toast(options = {}) {
  if (process.platform !== 'win32') {
    return Promise.resolve({ shown: false, reason: 'non_win32' });
  }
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

  const psScript = buildWin32ToastScript(options);
  const encoded = Buffer.from(psScript, 'utf16le').toString('base64');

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
        'powershell.exe',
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
        finish({ shown: false, reason: 'timeout' });
      }, 6000);
      timer.unref?.();

      child.once('error', () => finish({ shown: false, reason: 'spawn_error' }));
      child.once('close', () => {
        const trimmed = out.trim();
        if (trimmed === 'shown') finish({ shown: true, reason: 'shown' });
        else if (trimmed === 'disabled') finish({ shown: false, reason: 'disabled_or_focus_assist' });
        else finish({ shown: false, reason: trimmed || 'failed' });
      });
    } catch {
      finish({ shown: false, reason: 'spawn_exception' });
    }
  });
}
