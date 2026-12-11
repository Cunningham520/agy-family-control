/**
 * Hardened Native Windows WinForms Vote Popup Fallback (`v0.7.0`, Non-Focus-Stealing, Safe Default Focus).
 *
 * Triggered ONLY when:
 *   1. `votePopupEnabled === true`
 *   2. Not in Quiet Hours / DND Focus-1h mute
 *   3. An authorized family member has an unvoted, non-self pending temporary quota override grant
 *   4. No passive-CDP Composer HUD window is attached to show the in-app modal.
 *
 * Hardening (`v0.7.0` / `U01` / `U08` / `P1-U6` / `P2-2`):
 *   - Resolves absolute `%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe` (never bare PATH lookup).
 *   - Uses `ShowWithoutActivation` + `SW_SHOWNOACTIVATE` so it NEVER steals keyboard focus while coding.
 *   - Default focus & `CancelButton` are pinned to `稍后 10 分钟` (`snooze_10m`), NEVER `同意开放` (`AcceptButton = $null`).
 *   - Per-DPI `AutoScaleMode = Dpi` + post-DPI bottom-right positioning inside `$f.Add_Shown` using scaled `$f.Width` / `$f.Height` (fixes 150%–200% HiDPI clipping).
 *   - Respects Windows Light/Dark theme (`HKCU:\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize` `AppsUseLightTheme`) and Windows High Contrast mode safely.
 *   - On macOS / Linux (non-Win32), emits a native `osascript` / `notify-send` notification guiding the member to vote in the MCP App ("Family Quota Control") or Web Console, then returns `'dismiss_session'`.
 *   - Live 1s timer for countdown, max-duration auto-close (`timeout`), and external-decision auto-close (`external_closed`).
 *   - Distinct return values: `'approve' | 'reject' | 'snooze_10m' | 'dismiss_session' | 'timeout' | 'external_closed'`.
 */

import { spawn } from 'node:child_process';
import { resolveWin32PowerShellExecutable, showWin32Toast } from './win32-toast.mjs';

export const WIN32_VOTE_RESULTS = Object.freeze([
  'approve',
  'reject',
  'snooze_10m',
  'dismiss_session',
  'timeout',
  'external_closed',
]);

function encodePsUtf8Base64(raw) {
  return Buffer.from(String(raw ?? ''), 'utf8').toString('base64');
}

function cleanText(raw, maxLen = 180) {
  return String(raw ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    .replace(/\r?\n/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

/**
 * Parses raw PowerShell stdout into one of the 6 canonical vote popup result tokens.
 */
export function parseWin32VoteResult(rawOutput) {
  const clean = String(rawOutput ?? '')
    .trim()
    .split(/\r?\n/)
    .pop()
    ?.trim()
    .toLowerCase();
  if (WIN32_VOTE_RESULTS.includes(clean)) {
    return clean;
  }
  return 'snooze_10m';
}

/**
 * Builds the hardened Windows WinForms PowerShell script (exported for syntax/contract smoke testing).
 */
export function buildWin32VotePopupScript({
  locale = 'zh-CN',
  grantId = '',
  requesterName = '',
  bucketId = '3p-5h',
  currentRemainingPct = null,
  extraPct = 20,
  reason = '',
  approveCount = 0,
  rejectCount = 0,
  requiredApprovals = 1,
  eligibleVoterCount = 1,
  expiresAtMs = null,
  watchSignalPath = '',
  maxDurationMs = 120_000,
} = {}) {
  const isEn = locale === 'en';
  const title = isEn ? 'Antigravity Family Quota Vote' : 'Antigravity 家庭临时提额民主表决';
  const cleanRequester = cleanText(
    requesterName || (isEn ? 'Family Member' : '家庭成员'),
    48
  );
  const cleanBucket = cleanText(bucketId, 64);
  const cleanReason = cleanText(
    reason || (isEn ? 'No reason provided' : '未填写用途说明'),
    180
  );
  const pctNum = Number.isFinite(Number(extraPct)) ? Math.round(Number(extraPct)) : 20;
  const remText =
    typeof currentRemainingPct === 'number' && Number.isFinite(currentRemainingPct)
      ? isEn
        ? `${Math.max(0, Math.min(100, Math.round(currentRemainingPct)))}% left`
        : `当前余 ${Math.max(0, Math.min(100, Math.round(currentRemainingPct)))}%`
      : isEn
        ? 'remaining --%'
        : '当前余 --%';
  const approveNum = Math.max(0, Number.parseInt(String(approveCount ?? 0), 10) || 0);
  const rejectNum = Math.max(0, Number.parseInt(String(rejectCount ?? 0), 10) || 0);
  const reqNum = Math.max(1, Number.parseInt(String(requiredApprovals ?? 1), 10) || 1);
  const eligNum = Math.max(1, Number.parseInt(String(eligibleVoterCount ?? 1), 10) || 1);
  const maxDurSec = Math.max(15, Math.min(600, Math.round((Number(maxDurationMs) || 120_000) / 1000)));
  const expMsNum =
    typeof expiresAtMs === 'number' && Number.isFinite(expiresAtMs) && expiresAtMs > 0
      ? Math.round(expiresAtMs)
      : 0;

  const headerLine = isEn
    ? `${cleanRequester} requests +${pctNum}% temporary override`
    : `${cleanRequester} 申请 +${pctNum}% 单窗口临时提额`;
  const poolLine = isEn
    ? `Pool: ${cleanBucket} (${remText})`
    : `目标配额池：${cleanBucket}（${remText}）`;
  const progressLine = isEn
    ? `Votes: ${approveNum} approve · ${rejectNum} reject · ${reqNum} of ${eligNum} required`
    : `表决进度：赞成 ${approveNum} · 反对 ${rejectNum} · 需过半 ${reqNum} / ${eligNum} 票`;
  const reasonLine = isEn ? `Purpose: ${cleanReason}` : `申请用途：${cleanReason}`;
  const safetyHint = isEn
    ? 'Safe default: Esc / Enter snoozes 10m (never auto-approves).'
    : '防误触保护：默认聚焦「稍后 10 分钟」，按 Esc 或误触回车绝不自动同意。';
  const countdownPrefix = isEn ? 'Time left: ' : '剩余有效时间：';
  const countdownNone = isEn ? 'Auto-closing in ' : '弹窗自动收起倒计时：';

  const btnSnooze = isEn ? 'Snooze 10m (&L)' : '稍后 10 分钟 (&L)';
  const btnMute = isEn ? 'Mute Session' : '本次不弹窗';
  const btnReject = isEn ? 'Reject (&N)' : '拒绝 (&N)';
  const btnApprove = isEn ? 'Approve (&Y)' : '同意开放 (&Y)';

  const b64 = (s) => encodePsUtf8Base64(s);

  return [
    "$ErrorActionPreference = 'Stop'",
    'Add-Type -AssemblyName System.Windows.Forms',
    'Add-Type -AssemblyName System.Drawing',
    '[System.Windows.Forms.Application]::EnableVisualStyles()',
    "Add-Type -ReferencedAssemblies 'System.Windows.Forms','System.Drawing' -TypeDefinition @'",
    'using System;',
    'using System.Runtime.InteropServices;',
    'using System.Windows.Forms;',
    'public class AgyNoActivateVoteForm : Form {',
    '  private const int SW_SHOWNOACTIVATE = 4;',
    '  private const int HWND_TOPMOST = -1;',
    '  private const uint SWP_NOSIZE = 0x0001;',
    '  private const uint SWP_NOMOVE = 0x0002;',
    '  private const uint SWP_NOACTIVATE = 0x0010;',
    '  [DllImport("user32.dll")]',
    '  private static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);',
    '  [DllImport("user32.dll")]',
    '  private static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);',
    '  protected override bool ShowWithoutActivation { get { return true; } }',
    '  public void ShowTopMostNoActivate() {',
    '    ShowWindow(this.Handle, SW_SHOWNOACTIVATE);',
    '    SetWindowPos(this.Handle, new IntPtr(HWND_TOPMOST), 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);',
    '  }',
    '}',
    "'@",
    '$enc = [System.Text.Encoding]::UTF8',
    'function Decode-U8([string]$s) { if (-not $s) { return "" }; return $enc.GetString([System.Convert]::FromBase64String($s)) }',
    `$titleText = Decode-U8 '${b64(title)}'`,
    `$headerText = Decode-U8 '${b64(headerLine)}'`,
    `$poolText = Decode-U8 '${b64(poolLine)}'`,
    `$progressText = Decode-U8 '${b64(progressLine)}'`,
    `$reasonText = Decode-U8 '${b64(reasonLine)}'`,
    `$safetyText = Decode-U8 '${b64(safetyHint)}'`,
    `$cdPrefix = Decode-U8 '${b64(countdownPrefix)}'`,
    `$cdNonePrefix = Decode-U8 '${b64(countdownNone)}'`,
    `$btnSnoozeText = Decode-U8 '${b64(btnSnooze)}'`,
    `$btnMuteText = Decode-U8 '${b64(btnMute)}'`,
    `$btnRejectText = Decode-U8 '${b64(btnReject)}'`,
    `$btnApproveText = Decode-U8 '${b64(btnApprove)}'`,
    `$grantId = Decode-U8 '${b64(grantId)}'`,
    `$watchPath = Decode-U8 '${b64(watchSignalPath)}'`,
    `$expiresAtMs = [int64]${expMsNum}`,
    `$maxDurSec = [int]${maxDurSec}`,
    '$startedAt = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()',
    '$script:res = "snooze_10m"',

    '$f = New-Object AgyNoActivateVoteForm',
    '$f.Text = $titleText',
    '$f.AutoScaleMode = [System.Windows.Forms.AutoScaleMode]::Dpi',
    '$f.AutoScaleDimensions = New-Object System.Drawing.SizeF(96, 96)',
    '$f.ClientSize = New-Object System.Drawing.Size(496, 306)',
    '$f.StartPosition = "Manual"',
    '$f.TopMost = $true',
    '$f.FormBorderStyle = "FixedDialog"',
    '$f.MaximizeBox = $false',
    '$f.MinimizeBox = $false',
    '$f.ShowInTaskbar = $true',
    // Respect Windows Light/Dark app theme (`AppsUseLightTheme`) and High Contrast safely
    '$isLightTheme = $false',
    '$isHighContrast = $false',
    'try { $isHighContrast = [System.Windows.Forms.SystemInformation]::HighContrast } catch {}',
    'if (-not $isHighContrast) {',
    '  try {',
    '    $pers = Get-ItemProperty -Path "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize" -Name "AppsUseLightTheme" -ErrorAction Stop',
    '    if ($null -ne $pers -and [int]$pers.AppsUseLightTheme -eq 1) { $isLightTheme = $true }',
    '  } catch {}',
    '}',
    'if ($isHighContrast) {',
    '  $clrBg = [System.Drawing.SystemColors]::Window',
    '  $clrFg = [System.Drawing.SystemColors]::WindowText',
    '  $clrHeader = [System.Drawing.SystemColors]::Highlight',
    '  $clrMeta = [System.Drawing.SystemColors]::WindowText',
    '  $clrCountdown = [System.Drawing.SystemColors]::Highlight',
    '  $clrWellBg = [System.Drawing.SystemColors]::Control',
    '  $clrWellFg = [System.Drawing.SystemColors]::ControlText',
    '  $clrSafe = [System.Drawing.SystemColors]::GrayText',
    '  $clrSnoozeBg = [System.Drawing.SystemColors]::Control',
    '  $clrSnoozeFg = [System.Drawing.SystemColors]::ControlText',
    '  $clrSnoozeBorder = [System.Drawing.SystemColors]::WindowFrame',
    '  $clrMuteBg = [System.Drawing.SystemColors]::Control',
    '  $clrMuteFg = [System.Drawing.SystemColors]::ControlText',
    '  $clrMuteBorder = [System.Drawing.SystemColors]::WindowFrame',
    '  $clrRejectBg = [System.Drawing.SystemColors]::Control',
    '  $clrRejectFg = [System.Drawing.SystemColors]::ControlText',
    '  $clrApproveBg = [System.Drawing.SystemColors]::Highlight',
    '  $clrApproveFg = [System.Drawing.SystemColors]::HighlightText',
    '} elseif ($isLightTheme) {',
    '  $clrBg = [System.Drawing.Color]::FromArgb(255, 255, 255)',
    '  $clrFg = [System.Drawing.Color]::FromArgb(17, 21, 28)',
    '  $clrHeader = [System.Drawing.Color]::FromArgb(15, 118, 110)',
    '  $clrMeta = [System.Drawing.Color]::FromArgb(58, 67, 82)',
    '  $clrCountdown = [System.Drawing.Color]::FromArgb(180, 83, 9)',
    '  $clrWellBg = [System.Drawing.Color]::FromArgb(245, 247, 250)',
    '  $clrWellFg = [System.Drawing.Color]::FromArgb(17, 21, 28)',
    '  $clrSafe = [System.Drawing.Color]::FromArgb(71, 81, 97)',
    '  $clrSnoozeBg = [System.Drawing.Color]::FromArgb(51, 65, 85)',
    '  $clrSnoozeFg = [System.Drawing.Color]::White',
    '  $clrSnoozeBorder = [System.Drawing.Color]::FromArgb(71, 85, 105)',
    '  $clrMuteBg = [System.Drawing.Color]::FromArgb(233, 237, 243)',
    '  $clrMuteFg = [System.Drawing.Color]::FromArgb(17, 21, 28)',
    '  $clrMuteBorder = [System.Drawing.Color]::FromArgb(148, 163, 184)',
    '  $clrRejectBg = [System.Drawing.Color]::FromArgb(185, 28, 28)',
    '  $clrRejectFg = [System.Drawing.Color]::White',
    '  $clrApproveBg = [System.Drawing.Color]::FromArgb(4, 120, 87)',
    '  $clrApproveFg = [System.Drawing.Color]::White',
    '} else {',
    '  $clrBg = [System.Drawing.Color]::FromArgb(19, 22, 28)',
    '  $clrFg = [System.Drawing.Color]::FromArgb(238, 241, 246)',
    '  $clrHeader = [System.Drawing.Color]::FromArgb(45, 212, 191)',
    '  $clrMeta = [System.Drawing.Color]::FromArgb(203, 213, 225)',
    '  $clrCountdown = [System.Drawing.Color]::FromArgb(245, 158, 11)',
    '  $clrWellBg = [System.Drawing.Color]::FromArgb(13, 16, 21)',
    '  $clrWellFg = [System.Drawing.Color]::FromArgb(238, 241, 246)',
    '  $clrSafe = [System.Drawing.Color]::FromArgb(148, 163, 184)',
    '  $clrSnoozeBg = [System.Drawing.Color]::FromArgb(51, 65, 85)',
    '  $clrSnoozeFg = [System.Drawing.Color]::White',
    '  $clrSnoozeBorder = [System.Drawing.Color]::FromArgb(100, 116, 139)',
    '  $clrMuteBg = [System.Drawing.Color]::FromArgb(30, 35, 45)',
    '  $clrMuteFg = [System.Drawing.Color]::FromArgb(203, 213, 225)',
    '  $clrMuteBorder = [System.Drawing.Color]::FromArgb(71, 85, 105)',
    '  $clrRejectBg = [System.Drawing.Color]::FromArgb(220, 38, 38)',
    '  $clrRejectFg = [System.Drawing.Color]::White',
    '  $clrApproveBg = [System.Drawing.Color]::FromArgb(16, 185, 129)',
    '  $clrApproveFg = [System.Drawing.Color]::FromArgb(7, 20, 18)',
    '}',
    '$f.BackColor = $clrBg',
    '$f.ForeColor = $clrFg',
    '$fontHeader = New-Object System.Drawing.Font("Microsoft YaHei UI", 10.5, [System.Drawing.FontStyle]::Bold)',
    '$fontBody = New-Object System.Drawing.Font("Microsoft YaHei UI", 9.0, [System.Drawing.FontStyle]::Regular)',
    '$fontMeta = New-Object System.Drawing.Font("Microsoft YaHei UI", 8.5, [System.Drawing.FontStyle]::Regular)',
    '$fontBtn = New-Object System.Drawing.Font("Microsoft YaHei UI", 9.0, [System.Drawing.FontStyle]::Bold)',
    '$f.Font = $fontBody',

    '$lblHeader = New-Object System.Windows.Forms.Label',
    '$lblHeader.Location = New-Object System.Drawing.Point(18, 14)',
    '$lblHeader.Size = New-Object System.Drawing.Size(460, 26)',
    '$lblHeader.Font = $fontHeader',
    '$lblHeader.ForeColor = $clrHeader',
    '$lblHeader.Text = $headerText',
    '$f.Controls.Add($lblHeader)',

    '$lblMeta = New-Object System.Windows.Forms.Label',
    '$lblMeta.Location = New-Object System.Drawing.Point(18, 44)',
    '$lblMeta.Size = New-Object System.Drawing.Size(460, 44)',
    '$lblMeta.Font = $fontBody',
    '$lblMeta.ForeColor = $clrMeta',
    '$lblMeta.Text = "$poolText`r`n$progressText"',
    '$f.Controls.Add($lblMeta)',

    '$lblCountdown = New-Object System.Windows.Forms.Label',
    '$lblCountdown.Location = New-Object System.Drawing.Point(18, 92)',
    '$lblCountdown.Size = New-Object System.Drawing.Size(460, 22)',
    '$lblCountdown.Font = $fontMeta',
    '$lblCountdown.ForeColor = $clrCountdown',
    '$f.Controls.Add($lblCountdown)',

    '$txtReason = New-Object System.Windows.Forms.TextBox',
    '$txtReason.Location = New-Object System.Drawing.Point(18, 118)',
    '$txtReason.Size = New-Object System.Drawing.Size(460, 86)',
    '$txtReason.Multiline = $true',
    '$txtReason.ReadOnly = $true',
    '$txtReason.TabStop = $false',
    '$txtReason.ScrollBars = "Vertical"',
    '$txtReason.BorderStyle = "FixedSingle"',
    '$txtReason.BackColor = $clrWellBg',
    '$txtReason.ForeColor = $clrWellFg',
    '$txtReason.Font = $fontBody',
    '$txtReason.Text = $reasonText',
    '$f.Controls.Add($txtReason)',

    '$lblSafe = New-Object System.Windows.Forms.Label',
    '$lblSafe.Location = New-Object System.Drawing.Point(18, 212)',
    '$lblSafe.Size = New-Object System.Drawing.Size(460, 22)',
    '$lblSafe.Font = $fontMeta',
    '$lblSafe.ForeColor = $clrSafe',
    '$lblSafe.Text = $safetyText',
    '$f.Controls.Add($lblSafe)',

    // Safe default button FIRST in TabOrder (`稍后 10 分钟`, `CancelButton = $b3`)!
    '$b3 = New-Object System.Windows.Forms.Button',
    '$b3.Text = $btnSnoozeText',
    '$b3.Location = New-Object System.Drawing.Point(18, 248)',
    '$b3.Size = New-Object System.Drawing.Size(134, 38)',
    '$b3.TabIndex = 0',
    '$b3.Font = $fontBtn',
    '$b3.BackColor = $clrSnoozeBg',
    '$b3.ForeColor = $clrSnoozeFg',
    '$b3.FlatStyle = "Flat"',
    '$b3.FlatAppearance.BorderColor = $clrSnoozeBorder',
    '$b3.Add_Click({ $script:res = "snooze_10m"; $f.Close() })',
    '$f.Controls.Add($b3)',

    '$b4 = New-Object System.Windows.Forms.Button',
    '$b4.Text = $btnMuteText',
    '$b4.Location = New-Object System.Drawing.Point(160, 248)',
    '$b4.Size = New-Object System.Drawing.Size(102, 38)',
    '$b4.TabIndex = 1',
    '$b4.Font = $fontBody',
    '$b4.BackColor = $clrMuteBg',
    '$b4.ForeColor = $clrMuteFg',
    '$b4.FlatStyle = "Flat"',
    '$b4.FlatAppearance.BorderColor = $clrMuteBorder',
    '$b4.Add_Click({ $script:res = "dismiss_session"; $f.Close() })',
    '$f.Controls.Add($b4)',

    '$b2 = New-Object System.Windows.Forms.Button',
    '$b2.Text = $btnRejectText',
    '$b2.Location = New-Object System.Drawing.Point(270, 248)',
    '$b2.Size = New-Object System.Drawing.Size(92, 38)',
    '$b2.TabIndex = 2',
    '$b2.Font = $fontBtn',
    '$b2.BackColor = $clrRejectBg',
    '$b2.ForeColor = $clrRejectFg',
    '$b2.FlatStyle = "Flat"',
    '$b2.FlatAppearance.BorderSize = 0',
    '$b2.Add_Click({ $script:res = "reject"; $f.Close() })',
    '$f.Controls.Add($b2)',

    '$b1 = New-Object System.Windows.Forms.Button',
    '$b1.Text = $btnApproveText',
    '$b1.Location = New-Object System.Drawing.Point(370, 248)',
    '$b1.Size = New-Object System.Drawing.Size(108, 38)',
    '$b1.TabIndex = 3',
    '$b1.Font = $fontBtn',
    '$b1.BackColor = $clrApproveBg',
    '$b1.ForeColor = $clrApproveFg',
    '$b1.FlatStyle = "Flat"',
    '$b1.FlatAppearance.BorderSize = 0',
    '$b1.Add_Click({ $script:res = "approve"; $f.Close() })',
    '$f.Controls.Add($b1)',

    '$f.CancelButton = $b3',
    '$f.AcceptButton = $null',
    // Compute bottom-right position post-DPI scaling inside Load & Shown so 150%-200% displays never clip!
    '$positionBottomRight = {',
    '  $wa = [System.Windows.Forms.Screen]::FromControl($f).WorkingArea',
    '  $posX = [Math]::Max($wa.Left + 16, $wa.Right - $f.Width - 16)',
    '  $posY = [Math]::Max($wa.Top + 16, $wa.Bottom - $f.Height - 16)',
    '  $f.Location = New-Object System.Drawing.Point($posX, $posY)',
    '}',
    '$f.Add_Load($positionBottomRight)',
    '$f.Add_Shown({ & $positionBottomRight; $b3.Focus() })',

    // Auto-close timer: updates countdown + detects external grant resolution or timeout
    '$timer = New-Object System.Windows.Forms.Timer',
    '$timer.Interval = 1000',
    '$updateClock = {',
    '  $nowMs = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()',
    '  $elapsedSec = [int][Math]::Floor(($nowMs - $startedAt) / 1000)',
    '  $remPopupSec = $maxDurSec - $elapsedSec',
    '  if ($remPopupSec -le 0) {',
    '    $script:res = "timeout"',
    '    $timer.Stop()',
    '    $f.Close()',
    '    return',
    '  }',
    '  if ($expiresAtMs -gt 0) {',
    '    $remGrantSec = [int][Math]::Floor(($expiresAtMs - $nowMs) / 1000)',
    '    if ($remGrantSec -le 0) {',
    '      $script:res = "timeout"',
    '      $timer.Stop()',
    '      $f.Close()',
    '      return',
    '    }',
    '    $mm = [Math]::Floor($remGrantSec / 60)',
    '    $ss = $remGrantSec % 60',
    '    $lblCountdown.Text = "$cdPrefix$($mm.ToString(\'00\')):$($ss.ToString(\'00\'))"',
    '  } else {',
    '    $mm = [Math]::Floor($remPopupSec / 60)',
    '    $ss = $remPopupSec % 60',
    '    $lblCountdown.Text = "$cdNonePrefix$($mm.ToString(\'00\')):$($ss.ToString(\'00\'))"',
    '  }',
    '  if ($watchPath -and (Test-Path -LiteralPath $watchPath)) {',
    '    try {',
    '      $raw = Get-Content -LiteralPath $watchPath -Raw -Encoding UTF8',
    '      $parsed = $raw | ConvertFrom-Json',
    '      if ($parsed.closed -eq $true) {',
    '        $script:res = "external_closed"',
    '        $timer.Stop()',
    '        $f.Close()',
    '        return',
    '      }',
    '      if ($grantId -and $parsed.grants) {',
    '        $matched = $parsed.grants | Where-Object { $_.grantId -eq $grantId } | Select-Object -First 1',
    '        if ($null -eq $matched -or $matched.status -ne "pending" -or $matched.myVote) {',
    '          $script:res = "external_closed"',
    '          $timer.Stop()',
    '          $f.Close()',
    '          return',
    '        }',
    '      }',
    '    } catch {}',
    '  }',
    '}',
    '$timer.Add_Tick($updateClock)',
    '& $updateClock',
    '$timer.Start()',
    '$f.ShowTopMostNoActivate()',
    '[System.Windows.Forms.Application]::Run($f)',
    '$timer.Stop()',
    '$timer.Dispose()',
    'Write-Output $script:res',
  ].join('\n');
}

/**
 * Displays the hardened non-focus-stealing native Windows vote dialog.
 * On macOS/Linux (non-Win32), fires a native desktop notification directing the user to vote
 * in the MCP App ("Family Quota Control") or Web Console and resolves `'dismiss_session'`.
 * Resolves strictly to `'approve' | 'reject' | 'snooze_10m' | 'dismiss_session' | 'timeout' | 'external_closed'`.
 */
export async function showWin32VotePopup(options = {}) {
  const platform = options.platformOverride || process.platform;
  if (platform !== 'win32') {
    if (!options.skipNonWin32Toast && (platform === 'darwin' || platform === 'linux')) {
      const isEn = options.locale === 'en';
      const requester = cleanText(options.requesterName || (isEn ? 'Family Member' : '家庭成员'), 48);
      const pctNum = Number.isFinite(Number(options.extraPct)) ? Math.round(Number(options.extraPct)) : 20;
      const bucket = cleanText(options.bucketId || '3p-5h', 64);
      await showWin32Toast({
        platformOverride: platform,
        title: isEn
          ? `Family Vote Pending: ${requester} (+${pctNum}%)`
          : `待处理的家庭提额表决：${requester} (+${pctNum}%)`,
        body: isEn
          ? `${bucket} — Open the Antigravity MCP App ("Family Quota Control") or Web Console to approve/reject.`
          : `${bucket} — 请在 Antigravity「家庭配额控制」MCP 面板或网页控制台完成赞成/拒绝表决。`,
        tag: `vote-fallback:${options.grantId || 'pending'}`,
        quietHours: options.quietHours ?? null,
        dndUntilMs: options.dndUntilMs ?? null,
      }).catch(() => {});
    }
    return 'dismiss_session';
  }

  const psScript = buildWin32VotePopupScript(options);
  const encoded = Buffer.from(psScript, 'utf16le').toString('base64');
  const maxDurationMs = Math.max(15_000, Math.min(600_000, Number(options.maxDurationMs) || 120_000));
  const signal = options.signal || null;
  const psExe = resolveWin32PowerShellExecutable(options.env || process.env);

  return new Promise((resolve) => {
    let settled = false;
    let child = null;
    let watchdog = null;

    const finish = (value) => {
      if (settled) return;
      settled = true;
      if (watchdog) clearTimeout(watchdog);
      if (signal && onAbort) {
        try {
          signal.removeEventListener('abort', onAbort);
        } catch {
          // Ignore
        }
      }
      resolve(value);
    };

    const onAbort = () => {
      if (child) {
        try {
          child.kill();
        } catch {
          // Ignore
        }
      }
      finish('external_closed');
    };

    if (signal?.aborted) {
      finish('external_closed');
      return;
    }

    try {
      child = spawn(
        psExe,
        ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-EncodedCommand', encoded],
        { shell: false, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }
      );
      let out = '';
      child.stdout.on('data', (chunk) => {
        if (out.length < 1024) out += chunk.toString('utf8');
      });

      if (signal) {
        signal.addEventListener('abort', onAbort, { once: true });
      }

      watchdog = setTimeout(() => {
        try {
          child.kill();
        } catch {
          // Ignore
        }
        finish('timeout');
      }, maxDurationMs + 10_000);
      watchdog.unref?.();

      child.once('error', () => finish('snooze_10m'));
      child.once('close', () => {
        finish(parseWin32VoteResult(out));
      });
    } catch {
      finish('snooze_10m');
    }
  });
}
