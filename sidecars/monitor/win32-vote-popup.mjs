/**
 * Native Windows Topmost WinForms Vote Popup Fallback (Zero Temp Files).
 *
 * Triggered ONLY when:
 *   1. `votePopupEnabled === true`
 *   2. An authorized family member has an unvoted pending temporary quota override grant
 *   3. No CDP Composer HUD window is currently attached to show the in-app modal.
 *
 * Uses `powershell.exe -NoProfile -NonInteractive -WindowStyle Hidden -EncodedCommand`
 * with strictly sanitized strings (no shell injection, no temp files).
 */

import { spawn } from 'node:child_process';

function sanitizeSingleLine(raw, maxLen = 160) {
  return String(raw ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/['"`$]/g, '')
    .trim()
    .slice(0, maxLen);
}

/**
 * Displays a native Windows topmost dialog for a pending family quota override vote.
 * Resolves to `'approve' | 'reject' | 'dismiss'`.
 */
export function showWin32VotePopup({
  locale = 'zh-CN',
  bucketId = '3p-5h',
  extraPct = 20,
  reason = '',
  approveCount = 0,
  requiredApprovals = 1,
  eligibleVoterCount = 1,
} = {}) {
  if (process.platform !== 'win32') {
    return Promise.resolve('dismiss');
  }

  const isEn = locale === 'en';
  const title = isEn ? 'Antigravity Family Quota Vote' : 'Antigravity 家庭临时提额民主表决';
  const cleanBucket = sanitizeSingleLine(bucketId, 40);
  const cleanReason = sanitizeSingleLine(reason || (isEn ? 'No reason provided' : '未填写用途说明'), 160);
  const pctNum = Number.isFinite(extraPct) ? Math.round(extraPct) : 20;

  const bodyLine1 = isEn
    ? `Bucket: ${cleanBucket} (+${pctNum}%)`
    : `申请配额池：${cleanBucket}（+${pctNum}%）`;
  const bodyLine2 = isEn
    ? `Votes: ${approveCount} / ${requiredApprovals} required (${eligibleVoterCount} authorized)`
    : `当前进度：已同意 ${approveCount} / 需过半 ${requiredApprovals} 票（共 ${eligibleVoterCount} 位有权限成员）`;
  const bodyLine3 = isEn ? `Purpose: ${cleanReason}` : `申请用途：${cleanReason}`;
  const btnApprove = isEn ? 'Approve' : '同意开放';
  const btnReject = isEn ? 'Reject' : '拒绝';
  const btnLater = isEn ? 'Later' : '稍后处理';

  const psScript = [
    'Add-Type -AssemblyName System.Windows.Forms',
    'Add-Type -AssemblyName System.Drawing',
    '$f = New-Object System.Windows.Forms.Form',
    `$f.Text = '${title}'`,
    '$f.Size = New-Object System.Drawing.Size(440, 235)',
    '$f.StartPosition = "CenterScreen"',
    '$f.TopMost = $true',
    '$f.FormBorderStyle = "FixedDialog"',
    '$f.MaximizeBox = $false',
    '$f.MinimizeBox = $false',
    '$f.BackColor = [System.Drawing.Color]::FromArgb(24, 24, 27)',
    '$f.ForeColor = [System.Drawing.Color]::FromArgb(244, 244, 245)',
    '$lbl = New-Object System.Windows.Forms.Label',
    '$lbl.Location = New-Object System.Drawing.Point(18, 16)',
    '$lbl.Size = New-Object System.Drawing.Size(390, 120)',
    `$lbl.Text = "${bodyLine1}\`r\`n${bodyLine2}\`r\`n\`r\`n${bodyLine3}"`,
    '$f.Controls.Add($lbl)',
    '$script:res = "dismiss"',
    '$b1 = New-Object System.Windows.Forms.Button',
    `$b1.Text = '${btnApprove}'`,
    '$b1.Location = New-Object System.Drawing.Point(18, 148)',
    '$b1.Size = New-Object System.Drawing.Size(120, 32)',
    '$b1.BackColor = [System.Drawing.Color]::FromArgb(16, 185, 129)',
    '$b1.ForeColor = [System.Drawing.Color]::White',
    '$b1.FlatStyle = "Flat"',
    '$b1.Add_Click({ $script:res = "approve"; $f.Close() })',
    '$f.Controls.Add($b1)',
    '$b2 = New-Object System.Windows.Forms.Button',
    `$b2.Text = '${btnReject}'`,
    '$b2.Location = New-Object System.Drawing.Point(150, 148)',
    '$b2.Size = New-Object System.Drawing.Size(120, 32)',
    '$b2.BackColor = [System.Drawing.Color]::FromArgb(239, 68, 68)',
    '$b2.ForeColor = [System.Drawing.Color]::White',
    '$b2.FlatStyle = "Flat"',
    '$b2.Add_Click({ $script:res = "reject"; $f.Close() })',
    '$f.Controls.Add($b2)',
    '$b3 = New-Object System.Windows.Forms.Button',
    `$b3.Text = '${btnLater}'`,
    '$b3.Location = New-Object System.Drawing.Point(282, 148)',
    '$b3.Size = New-Object System.Drawing.Size(120, 32)',
    '$b3.BackColor = [System.Drawing.Color]::FromArgb(63, 63, 70)',
    '$b3.ForeColor = [System.Drawing.Color]::White',
    '$b3.FlatStyle = "Flat"',
    '$b3.Add_Click({ $script:res = "dismiss"; $f.Close() })',
    '$f.Controls.Add($b3)',
    '[void]$f.ShowDialog()',
    'Write-Output $script:res',
  ].join('\n');

  const encoded = Buffer.from(psScript, 'utf16le').toString('base64');

  return new Promise((resolve) => {
    try {
      const child = spawn(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-EncodedCommand', encoded],
        { shell: false, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }
      );
      let out = '';
      child.stdout.on('data', (chunk) => {
        out += chunk.toString('utf8');
      });
      child.on('error', () => resolve('dismiss'));
      child.on('close', () => {
        const clean = out.trim().toLowerCase();
        if (clean === 'approve' || clean === 'reject') resolve(clean);
        else resolve('dismiss');
      });
    } catch {
      resolve('dismiss');
    }
  });
}
