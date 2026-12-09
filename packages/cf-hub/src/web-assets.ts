/**
 * Externalized zero-inline Web SPA assets served from `DASHBOARD_HOST`:
 *   - `/` -> `DASHBOARD_HTML` (byte-identical to `packages/cf-hub/web/index.html`, Simplified Chinese `zh-CN` default!)
 *   - `/app.css` -> `DASHBOARD_CSS`
 *   - `/app.js` -> `DASHBOARD_JS` (complete bilingual `zh-CN` + `en` dictionary with instant toggle)
 *
 * Compatible with strict locked-down CSP without `'unsafe-inline'`:
 *   `default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'`
 */

export const DASHBOARD_HTML = `<!DOCTYPE html>
<html lang="zh-CN" data-theme="dark">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="referrer" content="no-referrer" />
  <title>家庭配额与护栏中心 · 零知识管理控制台</title>
  <link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='14' fill='%230b1220'/%3E%3Ccircle cx='32' cy='32' r='20' fill='none' stroke='%2338bdf8' stroke-width='5' stroke-dasharray='96 32'/%3E%3Ccircle cx='32' cy='32' r='11' fill='none' stroke='%2334d399' stroke-width='5' stroke-dasharray='52 18'/%3E%3C/svg%3E" />
  <link rel="stylesheet" href="/app.css" />
  <script type="module" src="/app.js"></script>
</head>
<body>
  <header class="topbar">
    <div class="topbar__brand">
      <svg class="brand-glyph" viewBox="0 0 36 36" width="32" height="32" aria-hidden="true">
        <rect x="2" y="2" width="32" height="32" rx="9" fill="none" stroke="currentColor" stroke-width="2" />
        <circle cx="18" cy="18" r="10" fill="none" stroke="#38bdf8" stroke-width="2.75" stroke-dasharray="47 16" />
        <circle cx="18" cy="18" r="5" fill="#34d399" />
      </svg>
      <div>
        <h1 class="topbar__title">agy-family-control</h1>
        <p class="topbar__subtitle" data-i18n="brandSubtitle">零知识家庭与小团队配额协同中心</p>
      </div>
    </div>
    <div class="topbar__actions">
      <span id="mode-badge" class="pill pill--muted">连接中…</span>
      <span id="vault-badge" class="pill pill--warn">未解锁密钥箱（密文视图）</span>
      <button id="btn-clear-admin-token" type="button" class="btn btn--ghost is-hidden" data-i18n="btnSignOutToken">退出令牌</button>
      <button id="btn-toggle-demo" type="button" class="btn btn--ghost" data-i18n="btnDemoPreview">离线演示</button>
      <button id="btn-toggle-lang" type="button" class="btn btn--secondary" aria-label="切换语言 / Switch Language">中文 / EN</button>
      <button id="btn-toggle-theme" type="button" class="btn btn--ghost" data-i18n="btnTheme" data-i18n-aria-label="btnThemeAria" aria-label="切换亮色或暗色主题">主题</button>
      <button id="btn-refresh" type="button" class="btn btn--secondary" data-i18n="btnRefresh">刷新</button>
    </div>
  </header>

  <main class="shell">
    <section id="status-banner" class="banner is-hidden" role="status" aria-live="polite"></section>

    <!-- Self-Hosted Admin Access Token Unlock Card (sessionStorage-only, zero cookies/URL query) -->
    <section id="admin-auth-card" class="card card--accent is-hidden" aria-labelledby="admin-auth-heading">
      <div class="card__header">
        <div>
          <h2 id="admin-auth-heading" class="card__title" data-i18n="adminAuthTitle">管理员访问令牌解锁（双模零信任）</h2>
          <p class="card__desc" data-i18n="adminAuthDesc">当前请求未检测到 Cloudflare Access 边缘 JWT。请输入自托管 DASHBOARD_ADMIN_TOKEN（仅保存在当前标签页 sessionStorage，绝不写入 Cookie 或 URL 参数），或一键体验离线交互演示。</p>
        </div>
        <button id="btn-auth-open-demo" type="button" class="btn btn--secondary" data-i18n="btnOpenDemo">打开离线演示 (?demo=1)</button>
      </div>
      <form id="form-admin-token" class="keyring-form" autocomplete="off">
        <label class="field field--grow">
          <span class="field__label" data-i18n="adminTokenLabel">控制台管理员令牌 (X-Agy-Admin-Token)</span>
          <input id="input-admin-token" type="password" class="input input--mono" data-i18n-placeholder="adminTokenPlaceholder" placeholder="粘贴高熵 DASHBOARD_ADMIN_TOKEN…" autocomplete="off" spellcheck="false" />
        </label>
        <div class="keyring-form__btns">
          <button id="btn-toggle-admin-token-vis" type="button" class="btn btn--ghost" data-i18n="btnShow">显示</button>
          <button type="submit" class="btn btn--primary" data-i18n="btnUnlockDashboard">解锁控制台</button>
        </div>
      </form>
    </section>

    <section id="drift-banner" class="banner banner--warn is-hidden" role="alert">
      <strong data-i18n="driftTitle">共享池未归因消耗差额提醒：</strong>
      <span data-i18n="driftDesc">连续 2 个以上 5 分钟窗口检测到官方共享池余量下跌，但已绑定设备上报消耗占比不足 25%。请核查是否有家庭成员新增电脑漏装插件，或官方结算存在延迟。</span>
    </section>

    <!-- Zero-Knowledge E2EE Keyring Bar (Memory-Only WebCrypto) -->
    <section class="card keyring-card" aria-labelledby="keyring-heading">
      <div class="card__header">
        <div>
          <h2 id="keyring-heading" class="card__title" data-i18n="keyringTitle">本地 WebCrypto 端到端加密密钥箱（仅驻留内存 · 永不外传）</h2>
          <p class="card__desc" data-i18n="keyringDesc">PBKDF2-HMAC-SHA256（600,000 次迭代）→ HKDF-SHA256 → AES-256-GCM（6 类严格 AAD 上下文绑定）。您的家庭共享口令永远不会离开浏览器内存。</p>
        </div>
        <div class="btn-row">
          <button id="btn-generate-passkey" type="button" class="btn btn--ghost" data-i18n="btnGenPasskey">生成全新 256 位口令</button>
          <button id="btn-lock-vault" type="button" class="btn btn--ghost is-hidden" data-i18n="btnLockVault">锁定并擦除内存</button>
        </div>
      </div>
      <form id="form-unlock-vault" class="keyring-form" autocomplete="off">
        <label class="field">
          <span class="field__label" data-i18n="familyIdLabel">家庭组 ID</span>
          <input id="input-family-id" type="text" class="input input--mono" placeholder="00000000-0000-0000-0000-000000000000" spellcheck="false" />
        </label>
        <label class="field field--grow">
          <span class="field__label" data-i18n="passkeyLabel">家庭共享口令 (Family Passkey)</span>
          <input id="input-passkey" type="password" class="input input--mono" placeholder="agy-fam-v1-…" autocomplete="off" spellcheck="false" />
        </label>
        <div class="keyring-form__btns">
          <button id="btn-toggle-passkey-vis" type="button" class="btn btn--ghost" data-i18n="btnShow">显示</button>
          <button id="btn-unlock-vault" type="submit" class="btn btn--primary" data-i18n="btnUnlockVault">派生密钥并本地解密</button>
        </div>
      </form>
    </section>

    <!-- Initial First-Run Admin Bootstrap Card -->
    <section id="bootstrap-card" class="card card--accent is-hidden" aria-labelledby="bootstrap-heading">
      <div class="card__header">
        <div>
          <h2 id="bootstrap-heading" class="card__title" data-i18n="bootTitle">首次自建家庭中心初始化</h2>
          <p class="card__desc" data-i18n="bootDesc">当前 D1 数据库尚未创建家庭组。请使用浏览器本地派生的盲化 ID 完成零知识家庭组初始化。</p>
        </div>
      </div>
      <form id="form-bootstrap" class="grid-form">
        <label class="field">
          <span class="field__label" data-i18n="bootEmailLabel">您的 Antigravity 账号邮箱（仅在本地用 K_blind 计算盲化哈希，绝不上传）</span>
          <input id="boot-admin-email" type="email" class="input" placeholder="admin@example.com" required />
        </label>
        <label class="field">
          <span class="field__label" data-i18n="bootNickLabel">管理员显示昵称（浏览器本地端到端加密）</span>
          <input id="boot-admin-nickname" type="text" class="input" data-i18n-placeholder="bootNickPlaceholder" placeholder="管理员（主账号）" maxlength="48" required />
        </label>
        <label class="field">
          <span class="field__label" data-i18n="bootPrivacyLabel">隐私模式</span>
          <select id="boot-privacy-mode" class="input">
            <option value="e2ee_strict" data-i18n="bootPrivacyStrict">严格端到端加密（推荐 · 加密模型明细与成员备注）</option>
            <option value="pseudonymous_standard" data-i18n="bootPrivacyStd">匿名哈希标准模式（适合小团队模型聚合统计）</option>
          </select>
        </label>
        <div class="field field--end">
          <button type="submit" class="btn btn--primary" data-i18n="btnBootstrap">初始化家庭中心</button>
        </div>
      </form>
    </section>

    <!-- KPI Summary Strip -->
    <section class="kpi-grid" aria-label="KPI">
      <div class="kpi-card">
        <span class="kpi-label" data-i18n="kpiTodayCost">今日预聚合等效消耗</span>
        <strong id="kpi-today-cost" class="kpi-value">$0.00</strong>
      </div>
      <div class="kpi-card">
        <span class="kpi-label" data-i18n="kpiTodaySteps">今日总步数 / Token</span>
        <strong id="kpi-today-steps" class="kpi-value">0 步 · 0</strong>
      </div>
      <div class="kpi-card">
        <span class="kpi-label" data-i18n="kpiMembersCount">授权成员 / 已绑设备</span>
        <strong id="kpi-members-devices" class="kpi-value">0 / 0</strong>
      </div>
      <div class="kpi-card">
        <span class="kpi-label" data-i18n="kpiPendingGrants">待审批临时提额单</span>
        <strong id="kpi-pending-grants" class="kpi-value">0</strong>
      </div>
    </section>

    <!-- Multi-Bucket Live Gauges + Active Cooperative Leases -->
    <section class="grid-two">
      <article class="card" aria-labelledby="buckets-heading">
        <div class="card__header">
          <div>
            <h2 id="buckets-heading" class="card__title" data-i18n="bucketsTitle">共享池多桶实时遥测</h2>
            <p class="card__desc" data-i18n="bucketsDesc">动态展示 5h 与 7d 配额池剩余比例、公共弹性池冻结状态（&lt;20%）与精确重置倒计时。</p>
          </div>
          <span id="policy-rev-pill" class="pill pill--muted">策略版本 #1</span>
        </div>
        <div id="bucket-gauges" class="gauge-grid"></div>
      </article>

      <article class="card" aria-labelledby="leases-heading">
        <div class="card__header">
          <div>
            <h2 id="leases-heading" class="card__title" data-i18n="leasesTitle">180 秒防撞车协同租约 (Swarm &amp; Goal)</h2>
            <p class="card__desc" data-i18n="leasesDesc">自愈型高负载防撞车锁。协议层自动隐去账号 ID 与启动时间，严格保护家庭成员作息隐私。</p>
          </div>
          <span id="leases-count-pill" class="pill pill--ok">0 个活跃</span>
        </div>
        <div id="leases-list" class="stack-list"></div>

        <div class="divider"></div>
        <div class="enroll-box">
          <div>
            <h3 class="subhead" data-i18n="enrollTitle">15 分钟一次性设备绑定码</h3>
            <p class="muted-small" data-i18n="enrollDesc">服务端仅存 SHA-256 哈希。客户端通过 Ed25519 非对称公钥完成绑定，零共享密钥留存。</p>
          </div>
          <button id="btn-issue-enroll" type="button" class="btn btn--primary" data-i18n="btnIssueEnroll">生成 15 分钟绑定码</button>
        </div>
        <div id="enroll-output" class="code-callout is-hidden">
          <code id="enroll-code-text" class="mono-code"></code>
          <div class="code-callout__meta">
            <span id="enroll-expiry-text"></span>
            <button id="btn-copy-enroll" type="button" class="btn btn--ghost btn--sm" data-i18n="btnCopyCode">复制绑定码</button>
          </div>
        </div>
      </article>
    </section>

    <!-- Temporary Quota Override Grants (1-Click Approval -> <100ms WebSocket Unblock) -->
    <section class="card" aria-labelledby="grants-heading">
      <div class="card__header">
        <div>
          <h2 id="grants-heading" class="card__title" data-i18n="grantsTitle">单窗口周期临时提额审批</h2>
          <p class="card__desc" data-i18n="grantsDesc">临时加额仅在当前官方重置窗口内有效（到期自动清零），审批通过后经休眠态 WebSocket 在 100ms 内实时解封。</p>
        </div>
        <button id="btn-open-grant-form" type="button" class="btn btn--secondary" data-i18n="btnNewGrant">+ 发起提额申请</button>
      </div>

      <form id="form-request-grant" class="grid-form subpanel is-hidden">
        <label class="field">
          <span class="field__label" data-i18n="grantBlindIdLabel">成员盲化 ID（64 位十六进制）</span>
          <input id="grant-blind-id" type="text" class="input input--mono" data-i18n-placeholder="grantBlindIdPlaceholder" placeholder="输入或粘贴 64 位盲化哈希 ID" required />
        </label>
        <label class="field">
          <span class="field__label" data-i18n="grantBucketLabel">配额池 ID</span>
          <input id="grant-bucket-id" type="text" class="input input--mono" value="3p-5h" required />
        </label>
        <label class="field">
          <span class="field__label" data-i18n="grantResetLabel">当前窗口重置毫秒时间戳 (UTC)</span>
          <input id="grant-reset-ms" type="number" class="input input--mono" required />
        </label>
        <label class="field">
          <span class="field__label" data-i18n="grantExtraPctLabel">申请额外配额比例 (%)</span>
          <input id="grant-extra-pct" type="number" min="1" max="100" value="15" class="input" required />
        </label>
        <label class="field field--span2">
          <span class="field__label" data-i18n="grantReasonLabel">申请原因备注（使用 grant_note AAD 本地加密）</span>
          <input id="grant-reason-note" type="text" class="input" data-i18n-placeholder="grantReasonPlaceholder" placeholder="例如：正在收尾发版前全量回归测试" maxlength="120" />
        </label>
        <div class="field field--end">
          <button type="submit" class="btn btn--primary" data-i18n="btnSubmitGrant">提交提额申请</button>
        </div>
      </form>

      <div id="grants-list" class="stack-list"></div>
    </section>

    <!-- "6-Choose-N" Blind Members, Guaranteed Floor + Elastic Pool Policies & Enrolled Devices -->
    <section class="card" aria-labelledby="members-heading">
      <div class="card__header">
        <div>
          <h2 id="members-heading" class="card__title" data-i18n="membersTitle">“6 选 N”盲化成员授权与公共弹性池策略</h2>
          <p class="card__desc" data-i18n="membersDesc">按盲化账号精细配置个人保底配额、公共弹性借用上限与 0 配额受限号位，D1 全表零邮箱存储。</p>
        </div>
        <button id="btn-toggle-add-member" type="button" class="btn btn--secondary" data-i18n="btnAddMember">+ 授权 / 限制成员槽位</button>
      </div>

      <form id="form-add-member" class="grid-form subpanel is-hidden">
        <label class="field">
          <span class="field__label" data-i18n="memberEmailLabel">成员邮箱（浏览器本地用 K_blind 派生 64 位盲化 ID）</span>
          <input id="member-email-local" type="email" class="input" placeholder="member@example.com" />
        </label>
        <label class="field">
          <span class="field__label" data-i18n="memberBlindIdLabel">或直接填入 64 位盲化 ID</span>
          <input id="member-blind-id" type="text" class="input input--mono" data-i18n-placeholder="memberBlindIdPlaceholder" placeholder="解锁密钥箱后输入邮箱将自动填充" />
        </label>
        <label class="field">
          <span class="field__label" data-i18n="memberNickLabel">成员昵称备注（member_profile AAD 加密）</span>
          <input id="member-nickname" type="text" class="input" data-i18n-placeholder="memberNickPlaceholder" placeholder="例如：小李（后端开发）" maxlength="48" />
        </label>
        <label class="field">
          <span class="field__label" data-i18n="memberPolicyLabel">访问授权策略</span>
          <select id="member-access-policy" class="input">
            <option value="authorized" data-i18n="memberPolicyAuthOpt">已授权（保底配额 + 公共弹性共享池）</option>
            <option value="restricted" data-i18n="memberPolicyRestOpt">受限号位（0 PPM · PreInvocation 0-Token 原位拦截）</option>
          </select>
        </label>
        <label class="field">
          <span class="field__label" data-i18n="memberRoleLabel">成员角色</span>
          <select id="member-role" class="input">
            <option value="member" data-i18n="roleMemberOpt">普通成员 (Member)</option>
            <option value="admin" data-i18n="roleAdminOpt">管理员 (Admin)</option>
          </select>
        </label>
        <label class="field">
          <span class="field__label" data-i18n="memberFloorBurstLabel">3p-5h 保底比例 (%) / 含弹性上限 (%)</span>
          <div class="inline-pair">
            <input id="member-alloc-pct" type="number" min="0" max="100" value="25" class="input" />
            <input id="member-burst-pct" type="number" min="0" max="100" value="50" class="input" />
          </div>
        </label>
        <div class="field field--end">
          <button type="submit" class="btn btn--primary" data-i18n="btnSaveMember">保存成员与策略</button>
        </div>
      </form>

      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th data-i18n="thMember">成员（本地解密昵称 / 盲化 ID）</th>
              <th data-i18n="thRolePolicy">角色与授权状态</th>
              <th data-i18n="thFloorBurst">保底额度与弹性上限</th>
              <th data-i18n="thTodayUsage">今日预聚合用量</th>
              <th data-i18n="thQuickTune">快捷策略调优</th>
            </tr>
          </thead>
          <tbody id="members-tbody"></tbody>
        </table>
      </div>

      <div class="divider"></div>
      <h3 class="subhead" data-i18n="devicesSubhead">已注册 Ed25519 设备（零主机名 · 零公网 IP）</h3>
      <div id="devices-list" class="chip-grid"></div>
    </section>

    <!-- 30-Day Pre-Aggregated Rollup Trends & Decrypted Model Breakdown -->
    <section class="grid-two">
      <article class="card" aria-labelledby="trends-heading">
        <div class="card__header">
          <div>
            <h2 id="trends-heading" class="card__title" data-i18n="trendsTitle">30 天日预聚合趋势 (usage_rollups_daily)</h2>
            <p class="card__desc" data-i18n="trendsDesc">100% 读取日预聚合卷表（单次加载 D1 总读行 &lt;1,000 行，零明细全表扫描）。</p>
          </div>
          <span id="trends-total-pill" class="pill pill--muted">$0.00 · 0 步</span>
        </div>
        <div id="trends-chart-host" class="svg-chart-host"></div>
      </article>

      <article class="card" aria-labelledby="models-heading">
        <div class="card__header">
          <div>
            <h2 id="models-heading" class="card__title" data-i18n="modelsTitle">端到端加密模型分布与 30 天成员占比</h2>
            <p class="card__desc" data-i18n="modelsDesc">浏览器本地通过 rollup_detail AAD（盲化账号:配额池 | YYYY-MM-DD）认证解密渲染。</p>
          </div>
        </div>
        <div id="models-breakdown-host" class="stack-list"></div>
      </article>
    </section>

    <!-- Paginated Audited Usage Events Table (LIMIT 25) -->
    <section class="card" aria-labelledby="events-heading">
      <div class="card__header">
        <div>
          <h2 id="events-heading" class="card__title" data-i18n="eventsTitle">最近同步事件对账明细（按需分页 LIMIT 25）</h2>
          <p class="card__desc" data-i18n="eventsDesc">分钟级时间粒度脱敏，支持使用 event_detail AAD 在浏览器本地解密单步模型与 Token 明细。</p>
        </div>
        <button id="btn-load-events" type="button" class="btn btn--ghost btn--sm" data-i18n="btnLoadEvents">加载最近 25 条事件</button>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th data-i18n="thEvTime">发生时间（分钟级）</th>
              <th data-i18n="thEvMember">归属成员</th>
              <th data-i18n="thEvBucket">配额池</th>
              <th data-i18n="thEvTokensCost">Token / 等效消耗</th>
              <th data-i18n="thEvDetail">本地 E2EE 解密详情 / 状态</th>
            </tr>
          </thead>
          <tbody id="events-tbody"></tbody>
        </table>
      </div>
    </section>
  </main>

  <footer class="footer">
    <span data-i18n="footerNote">agy-family-control · 零知识自托管配额协同中心 · 锁死级同源 CSP（default-src 'none'，零第三方请求）</span>
  </footer>
</body>
</html>
`;

export const DASHBOARD_CSS = `:root,
html[data-theme="dark"] {
  --bg: #070c16;
  --bg-elevated: #0e1626;
  --bg-subpanel: #131e33;
  --border: #1e2d47;
  --border-strong: #2d4268;
  --text: #e6eefc;
  --text-muted: #8ca0c2;
  --accent: #38bdf8;
  --accent-strong: #0284c7;
  --ok: #34d399;
  --ok-bg: rgba(52, 211, 153, 0.14);
  --warn: #fbbf24;
  --warn-bg: rgba(251, 191, 36, 0.14);
  --danger: #f87171;
  --danger-bg: rgba(248, 113, 113, 0.15);
  --shadow: 0 12px 32px rgba(2, 6, 18, 0.45);
}

html[data-theme="light"] {
  --bg: #f4f7fb;
  --bg-elevated: #ffffff;
  --bg-subpanel: #eef3fa;
  --border: #d7e1ef;
  --border-strong: #b6c7df;
  --text: #0f172a;
  --text-muted: #51627d;
  --accent: #0284c7;
  --accent-strong: #0369a1;
  --ok: #059669;
  --ok-bg: rgba(5, 150, 105, 0.12);
  --warn: #b45309;
  --warn-bg: rgba(217, 119, 6, 0.12);
  --danger: #dc2626;
  --danger-bg: rgba(220, 38, 38, 0.12);
  --shadow: 0 8px 24px rgba(15, 23, 42, 0.06);
}

*,
*::before,
*::after {
  box-sizing: border-box;
}

body {
  margin: 0;
  background: var(--bg);
  color: var(--text);
  font-family: "Segoe UI Variable Text", "Segoe UI", "PingFang SC", "Microsoft YaHei UI", -apple-system, BlinkMacSystemFont, system-ui, sans-serif;
  font-size: 14px;
  line-height: 1.5;
  font-variant-numeric: tabular-nums;
  -webkit-font-smoothing: antialiased;
}

code,
.mono-code,
.input--mono {
  font-family: "Cascadia Mono", "Consolas", ui-monospace, SFMono-Regular, monospace;
}

.is-hidden {
  display: none !important;
}

.topbar {
  position: sticky;
  top: 0;
  z-index: 20;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 24px;
  background: var(--bg-elevated);
  border-bottom: 1px solid var(--border);
}

.topbar__brand {
  display: flex;
  align-items: center;
  gap: 12px;
}

.brand-glyph {
  color: var(--accent);
  flex-shrink: 0;
}

.topbar__title {
  margin: 0;
  font-size: 16px;
  font-weight: 700;
  letter-spacing: -0.01em;
}

.topbar__subtitle {
  margin: 0;
  font-size: 12px;
  color: var(--text-muted);
}

.topbar__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.shell {
  max-width: 1320px;
  margin: 0 auto;
  padding: 20px 24px 36px;
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.kpi-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14px;
}

@media (max-width: 980px) {
  .kpi-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 520px) {
  .kpi-grid {
    grid-template-columns: 1fr;
  }
}

.kpi-card {
  background: var(--bg-elevated);
  border: 1px solid var(--border);
  border-radius: 11px;
  padding: 14px 16px;
  box-shadow: var(--shadow);
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.kpi-label {
  font-size: 12px;
  color: var(--text-muted);
  font-weight: 600;
}

.kpi-value {
  font-size: 20px;
  font-weight: 700;
  letter-spacing: -0.01em;
}

.grid-two {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 18px;
}

@media (max-width: 980px) {
  .grid-two {
    grid-template-columns: 1fr;
  }
}

.card {
  background: var(--bg-elevated);
  border: 1px solid var(--border);
  border-radius: 12px;
  padding: 18px 20px;
  box-shadow: var(--shadow);
}

.card--accent {
  border-color: var(--accent);
}

.card__header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 14px;
}

.card__title {
  margin: 0;
  font-size: 15px;
  font-weight: 650;
}

.card__desc {
  margin: 3px 0 0;
  font-size: 12.5px;
  color: var(--text-muted);
}

.subhead {
  margin: 0 0 4px;
  font-size: 13.5px;
  font-weight: 600;
}

.muted-small {
  margin: 0;
  font-size: 12px;
  color: var(--text-muted);
}

.divider {
  height: 1px;
  background: var(--border);
  margin: 16px 0;
}

.banner {
  padding: 11px 16px;
  border-radius: 10px;
  border: 1px solid var(--border-strong);
  background: var(--bg-subpanel);
  font-size: 13px;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}

.banner--warn {
  border-color: var(--warn);
  background: var(--warn-bg);
}

.banner--ok {
  border-color: var(--ok);
  background: var(--ok-bg);
}

.banner--danger {
  border-color: var(--danger);
  background: var(--danger-bg);
}

.pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 10px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
  border: 1px solid var(--border);
  white-space: nowrap;
}

.pill--ok {
  color: var(--ok);
  background: var(--ok-bg);
  border-color: transparent;
}

.pill--warn {
  color: var(--warn);
  background: var(--warn-bg);
  border-color: transparent;
}

.pill--danger {
  color: var(--danger);
  background: var(--danger-bg);
  border-color: transparent;
}

.pill--muted {
  color: var(--text-muted);
  background: var(--bg-subpanel);
}

.btn-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.btn {
  appearance: none;
  border: 1px solid var(--border-strong);
  background: var(--bg-subpanel);
  color: var(--text);
  font-size: 12.5px;
  font-weight: 600;
  padding: 7px 13px;
  border-radius: 8px;
  cursor: pointer;
  transition: border-color 0.15s ease, opacity 0.15s ease;
}

.btn:hover {
  border-color: var(--accent);
}

.btn--primary {
  background: var(--accent-strong);
  border-color: var(--accent);
  color: #ffffff;
}

.btn--secondary {
  background: var(--bg-subpanel);
  border-color: var(--border-strong);
}

.btn--ghost {
  background: transparent;
  border-color: var(--border);
}

.btn--danger {
  background: var(--danger-bg);
  border-color: var(--danger);
  color: var(--danger);
}

.btn--sm {
  padding: 4px 9px;
  font-size: 11.5px;
}

.keyring-form {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: flex-end;
}

.keyring-form__btns {
  display: flex;
  gap: 8px;
}

.grid-form {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 12px;
  align-items: end;
}

.subpanel {
  background: var(--bg-subpanel);
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 14px;
  margin-bottom: 14px;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 190px;
}

.field--grow {
  flex: 1 1 280px;
}

.field--span2 {
  grid-column: span 2;
}

@media (max-width: 640px) {
  .field--span2 {
    grid-column: span 1;
  }
}

.field--end {
  display: flex;
  justify-content: flex-end;
}

.field__label {
  font-size: 11.5px;
  font-weight: 600;
  color: var(--text-muted);
}

.input {
  width: 100%;
  padding: 7px 10px;
  border-radius: 7px;
  border: 1px solid var(--border-strong);
  background: var(--bg);
  color: var(--text);
  font-size: 13px;
}

.input:focus {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}

.inline-pair {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}

.gauge-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(185px, 1fr));
  gap: 12px;
}

.gauge-tile {
  background: var(--bg-subpanel);
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 12px;
  display: flex;
  align-items: center;
  gap: 12px;
}

.gauge-meta {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.gauge-title {
  font-weight: 700;
  font-size: 13.5px;
}

.gauge-sub {
  font-size: 11.5px;
  color: var(--text-muted);
}

.stack-list {
  display: flex;
  flex-direction: column;
  gap: 9px;
}

.list-item {
  background: var(--bg-subpanel);
  border: 1px solid var(--border);
  border-radius: 9px;
  padding: 10px 13px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.list-item__main {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.enroll-box {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.code-callout {
  margin-top: 10px;
  padding: 11px 13px;
  border-radius: 9px;
  background: var(--bg);
  border: 1px dashed var(--accent);
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.code-callout__meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 12px;
  color: var(--text-muted);
}

.mono-code {
  font-size: 12.5px;
  word-break: break-all;
  color: var(--accent);
}

.table-wrap {
  overflow-x: auto;
}

.data-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;
}

.data-table th,
.data-table td {
  text-align: left;
  padding: 10px 10px;
  border-bottom: 1px solid var(--border);
  vertical-align: middle;
}

.data-table th {
  font-size: 11.5px;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--text-muted);
}

.chip-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 8px;
}

.device-chip {
  background: var(--bg-subpanel);
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 7px 11px;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
}

.svg-chart-host {
  width: 100%;
  min-height: 210px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.empty-hint {
  color: var(--text-muted);
  font-size: 12.5px;
  padding: 14px 4px;
}

.footer {
  text-align: center;
  padding: 16px 24px 28px;
  color: var(--text-muted);
  font-size: 12px;
}
`;

export const DASHBOARD_JS = `// ============================================================================
// agy-family-control Zero-Knowledge Browser SPA (/app.js)
// Bilingual (zh-CN Default + Instant 中文 / EN Switch)
// 100% Native WebCrypto (PBKDF2-600k -> HKDF-SHA256 -> AES-256-GCM + 6-AAD)
// Zero external requests, zero inline styles/scripts, built-in ?demo=1 preview
// ============================================================================

const enc = new TextEncoder();
const dec = new TextDecoder();

const LOCALE_STORAGE_KEY = "agy_fc_locale";
const ADMIN_TOKEN_SESSION_KEY = "agy_fc_admin_token";

// ============================================================================
// Complete Bilingual Dictionary (100% Key Parity: zh-CN & en)
// ============================================================================
export const I18N = {
  "zh-CN": {
    docTitle: "家庭配额与护栏中心 · 零知识管理控制台",
    brandSubtitle: "零知识家庭与小团队配额协同中心",
    modeConnecting: "连接中…",
    modeDemo: "离线演示模式 (?demo=1)",
    modeNeedAdminToken: "需验证管理员令牌",
    modeNeedBootstrap: "待首次初始化",
    modeAdminTokenOk: "管理员令牌已验证",
    modeCfAccessOk: "Cloudflare Access 已验证",
    vaultLocked: "未解锁密钥箱（密文视图）",
    vaultUnlocked: "密钥箱已解锁（本地内存解密）",
    btnSignOutToken: "退出令牌",
    btnDemoPreview: "离线演示",
    btnExitDemo: "退出演示",
    btnLangSwitchLabel: "中文 / EN",
    btnLangSwitchTitle: "当前：简体中文（点击切换为 English）",
    btnTheme: "主题",
    btnThemeAria: "切换亮色或暗色主题",
    btnRefresh: "刷新",
    btnShow: "显示",
    btnHide: "隐藏",

    adminAuthTitle: "管理员访问令牌解锁（双模零信任）",
    adminAuthDesc: "当前请求未检测到 Cloudflare Access 边缘 JWT。请输入自托管 DASHBOARD_ADMIN_TOKEN（仅保存在当前标签页 sessionStorage，绝不写入 Cookie 或 URL 参数），或一键体验离线交互演示。",
    btnOpenDemo: "打开离线演示 (?demo=1)",
    adminTokenLabel: "控制台管理员令牌 (X-Agy-Admin-Token)",
    adminTokenPlaceholder: "粘贴高熵 DASHBOARD_ADMIN_TOKEN…",
    btnUnlockDashboard: "解锁控制台",

    driftTitle: "共享池未归因消耗差额提醒：",
    driftDesc: "连续 2 个以上 5 分钟窗口检测到官方共享池余量下跌，但已绑定设备上报消耗占比不足 25%。请核查是否有家庭成员新增电脑漏装插件，或官方结算存在延迟。",

    keyringTitle: "本地 WebCrypto 端到端加密密钥箱（仅驻留内存 · 永不外传）",
    keyringDesc: "PBKDF2-HMAC-SHA256（600,000 次迭代）→ HKDF-SHA256 → AES-256-GCM（6 类严格 AAD 上下文绑定）。您的家庭共享口令永远不会离开浏览器内存。",
    btnGenPasskey: "生成全新 256 位口令",
    btnLockVault: "锁定并擦除内存",
    familyIdLabel: "家庭组 ID",
    passkeyLabel: "家庭共享口令 (Family Passkey)",
    btnUnlockVault: "派生密钥并本地解密",

    bootTitle: "首次自建家庭中心初始化",
    bootDesc: "当前 D1 数据库尚未创建家庭组。请使用浏览器本地派生的盲化 ID 完成零知识家庭组初始化。",
    bootEmailLabel: "您的 Antigravity 账号邮箱（仅在本地用 K_blind 计算盲化哈希，绝不上传）",
    bootNickLabel: "管理员显示昵称（浏览器本地端到端加密）",
    bootNickPlaceholder: "管理员（主账号）",
    bootPrivacyLabel: "隐私模式",
    bootPrivacyStrict: "严格端到端加密（推荐 · 加密模型明细与成员备注）",
    bootPrivacyStd: "匿名哈希标准模式（适合小团队模型聚合统计）",
    btnBootstrap: "初始化家庭中心",

    kpiTodayCost: "今日预聚合等效消耗",
    kpiTodaySteps: "今日总步数 / Token",
    kpiMembersCount: "授权成员 / 已绑设备",
    kpiPendingGrants: "待审批临时提额单",

    bucketsTitle: "共享池多桶实时遥测",
    bucketsDesc: "动态展示 5h 与 7d 配额池剩余比例、公共弹性池冻结状态（<20%）与精确重置倒计时。",
    policyRevPrefix: "策略版本 #",
    resetsPrefix: "重置：",
    untouchedFull: "未使用（满额 100%）",
    elasticFrozenTag: "弹性池已冻结 (<20%)",
    elasticActiveTag: "弹性池可用",

    leasesTitle: "180 秒防撞车协同租约 (Swarm & Goal)",
    leasesDesc: "自愈型高负载防撞车锁。协议层自动隐去账号 ID 与启动时间，严格保护家庭成员作息隐私。",
    leasesActiveSuffix: " 个活跃",
    leasesEmpty: "当前无正在运行的 /swarm 或 /goal 高负载租约。",
    leaseAutoExpiresPrefix: "自动到期：",
    leasePillTag: "180秒租约",
    perMinUnit: "/分钟",
    workloadInteractive: "交互对话",
    workloadHeavyGoal: "长程 /goal",
    workloadHeavySwarm: "多代理 /swarm",

    enrollTitle: "15 分钟一次性设备绑定码",
    enrollDesc: "服务端仅存 SHA-256 哈希。客户端通过 Ed25519 非对称公钥完成绑定，零共享密钥留存。",
    btnIssueEnroll: "生成 15 分钟绑定码",
    btnCopyCode: "复制绑定码",
    enrollDemoExpiry: "15 分钟内有效（服务端仅存 SHA-256）",
    enrollLiveExpiryPrefix: "有效期 15 分钟（",
    enrollLiveExpirySuffix: "）",

    grantsTitle: "单窗口周期临时提额审批",
    grantsDesc: "临时加额仅在当前官方重置窗口内有效（到期自动清零），审批通过后经休眠态 WebSocket 在 100ms 内实时解封。",
    btnNewGrant: "+ 发起提额申请",
    grantBlindIdLabel: "成员盲化 ID（64 位十六进制）",
    grantBlindIdPlaceholder: "输入或粘贴 64 位盲化哈希 ID",
    grantBucketLabel: "配额池 ID",
    grantResetLabel: "当前窗口重置毫秒时间戳 (UTC)",
    grantExtraPctLabel: "申请额外配额比例 (%)",
    grantReasonLabel: "申请原因备注（使用 grant_note AAD 本地加密）",
    grantReasonPlaceholder: "例如：正在收尾发版前全量回归测试",
    btnSubmitGrant: "提交提额申请",
    grantsEmpty: "当前窗口周期内暂无临时提额申请单。",
    grantOnBucket: " · 配额池 ",
    grantWindowResetPrefix: "窗口重置：",
    grantNoteLocked: "[加密原因未解锁]",
    btnApproveGrant: "批准 (<100ms 实时推送)",
    btnRejectGrant: "拒绝",
    grantStatusApproved: "已批准",
    grantStatusRejected: "已拒绝",
    grantStatusPending: "待审批",

    membersTitle: "“6 选 N”盲化成员授权与公共弹性池策略",
    membersDesc: "按盲化账号精细配置个人保底配额、公共弹性借用上限与 0 配额受限号位，D1 全表零邮箱存储。",
    btnAddMember: "+ 授权 / 限制成员槽位",
    memberEmailLabel: "成员邮箱（浏览器本地用 K_blind 派生 64 位盲化 ID）",
    memberBlindIdLabel: "或直接填入 64 位盲化 ID",
    memberBlindIdPlaceholder: "解锁密钥箱后输入邮箱将自动填充",
    memberNickLabel: "成员昵称备注（member_profile AAD 加密）",
    memberNickPlaceholder: "例如：小李（后端开发）",
    memberPolicyLabel: "访问授权策略",
    memberPolicyAuthOpt: "已授权（保底配额 + 公共弹性共享池）",
    memberPolicyRestOpt: "受限号位（0 PPM · PreInvocation 0-Token 原位拦截）",
    memberRoleLabel: "成员角色",
    roleMemberOpt: "普通成员 (Member)",
    roleAdminOpt: "管理员 (Admin)",
    memberFloorBurstLabel: "3p-5h 保底比例 (%) / 含弹性上限 (%)",
    btnSaveMember: "保存成员与策略",
    thMember: "成员（本地解密昵称 / 盲化 ID）",
    thRolePolicy: "角色与授权状态",
    thFloorBurst: "保底额度与弹性上限",
    thTodayUsage: "今日预聚合用量",
    thQuickTune: "快捷策略调优",
    blindPrefix: "盲化号 #",
    roleAdmin: "管理员",
    roleMember: "成员",
    policyAuthorized: "已授权",
    policyRestricted: "受限零配额",
    restrictedGuardText: "0% 硬护栏（PreInvocation 0-Token 原位拦截）",
    floorLabel: "保底 ",
    burstLabel: " / 弹性上限 ",
    defaultFloorBurstText: "默认保底 25.0% / 弹性上限 50.0%",
    stepsUnit: " 步",
    btnPreset25: "保底25%/上限50%",
    btnRestrictZero: "设为0%受限",
    devicesSubhead: "已注册 Ed25519 设备（零主机名 · 零公网 IP）",
    devicesEmpty: "暂无已绑定设备，请点击上方按钮生成 15 分钟一次性绑定码。",
    devicePrefix: "设备 ",
    deviceStatusActive: "正常在线",
    deviceStatusRevoked: "已吊销",

    trendsTitle: "30 天日预聚合趋势 (usage_rollups_daily)",
    trendsDesc: "100% 读取日预聚合卷表（单次加载 D1 总读行 <1,000 行，零明细全表扫描）。",
    trendsEmpty: "最近 30 天暂无日预聚合账单记录。",
    trendsAria: "30 天日预聚合消耗柱状图",
    modelsTitle: "端到端加密模型分布与 30 天成员占比",
    modelsDesc: "浏览器本地通过 rollup_detail AAD（盲化账号:配额池 | YYYY-MM-DD）认证解密渲染。",
    modelsLockedHint: "请在上方输入家庭共享口令解锁密钥箱，即可在本地解密各模型消耗分布。",
    member30dSuffix: "（30天合计）",

    eventsTitle: "最近同步事件对账明细（按需分页 LIMIT 25）",
    eventsDesc: "分钟级时间粒度脱敏，支持使用 event_detail AAD 在浏览器本地解密单步模型与 Token 明细。",
    btnLoadEvents: "加载最近 25 条事件",
    thEvTime: "发生时间（分钟级）",
    thEvMember: "归属成员",
    thEvBucket: "配额池",
    thEvTokensCost: "Token / 等效消耗",
    thEvDetail: "本地 E2EE 解密详情 / 状态",
    eventsEmpty: "点击右上角「加载最近 25 条事件」按需查询对账明细。",
    eventsNoneRecorded: "暂无已刷盘的同步事件明细。",
    pricingPriced: "精确计价",
    pricingProvisional: "旗舰兜底预扣",
    eventBlobLocked: "密文未解锁",

    footerNote: "agy-family-control · 零知识自托管配额协同中心 · 锁死级同源 CSP（default-src 'none'，零第三方请求）",

    relResettingSoon: "即将重置",
    relInMinutesPrefix: "",
    relInMinutesSuffix: " 分钟后",
    relInHoursMiddle: " 小时 ",
    relInHoursSuffix: " 分后",
    relInDaysSuffix: " 天后",

    demoAliceName: "林工（架构负责 · 主账号）",
    demoBobName: "小周（系统开发）",
    demoChloeName: "小陈（前端与设计）",
    demoSlot4Name: "家庭号位 #4（非开发成员）",
    demoDev1Label: "林工 Win11 主力工作站",
    demoDev2Label: "书房公用开发主机",
    demoLeaseHint: "正在执行 3 代理 /swarm 全量回归测试",
    demoGrantReason: "发版前完成类型检查与打包验证，申请 3p-5h 临时增加 15% 额度",

    msgInvalidAdminToken: "管理员令牌无效，请核对 DASHBOARD_ADMIN_TOKEN 后重试。",
    msgEnterAdminToken: "请在下方输入自托管管理员访问令牌，或点击「打开离线演示 (?demo=1)」。",
    msgApiStatusPrefix: "控制台接口提示：",
    msgApiStatusTip: "（提示：可点击右上角「离线演示」直接体验完整交互）",
    msgTokenTooShort: "DASHBOARD_ADMIN_TOKEN 长度至少需要 24 个字符。",
    msgTokenSaved: "管理员令牌已存入当前标签页 sessionStorage，正在连接中心接口…",
    msgTokenCleared: "已从当前标签页 sessionStorage 清除管理员令牌。",
    msgPasskeyGenerated: "已在浏览器内存中生成全新 256 位家庭共享口令，请务必离线妥善保存！",
    msgVaultLocked: "已从浏览器内存中彻底清零派生的 WebCrypto 密钥。",
    msgNeedIdAndPasskey: "请同时输入家庭组 ID 与家庭共享口令以派生解密密钥。",
    msgVaultUnlocked: "已通过 PBKDF2-600k + HKDF-SHA256 在本地派生 K_blind、K_e2ee 与 K_sess。",
    msgBootstrapOk: "家庭协同中心初始化成功！关闭页面前请务必保存好家庭共享口令。",
    msgBootstrapFail: "初始化失败：",
    msgEnrollFail: "生成设备绑定码失败：",
    msgEnrollCopied: "已将 15 分钟一次性设备绑定码复制到剪贴板。",
    msgGrantDemoOk: "演示模式：提额单已更新并通过休眠 WebSocket 推送 POLICY_UPDATED！",
    msgGrantLiveOk: "提额审批已生效并实时下推至在线设备。",
    msgGrantFail: "提额操作失败：",
    msgPolicyDemoOk: "演示模式：成员配额策略已更新。",
    msgPolicyLiveOk: "配额策略已保存并广播至 FamilyHubDO。",
    msgPolicyFail: "策略更新失败：",
    msgNeedValidBlindId: "请先解锁密钥箱以便从邮箱派生 64 位盲化 ID，或直接粘贴 64 位十六进制盲化 ID。",
    msgMemberFail: "保存成员失败：",
    msgEventsFail: "加载事件明细失败：",
  },

  en: {
    docTitle: "Family Quota & Guardrail Hub · Zero-Knowledge Console",
    brandSubtitle: "Zero-Knowledge Family & Small-Team Quota Hub",
    modeConnecting: "Connecting…",
    modeDemo: "Offline Demo Mode (?demo=1)",
    modeNeedAdminToken: "Admin Token Required",
    modeNeedBootstrap: "Awaiting Initial Bootstrap",
    modeAdminTokenOk: "Admin Token Verified",
    modeCfAccessOk: "Cloudflare Access Verified",
    vaultLocked: "Vault Locked (Ciphertext View)",
    vaultUnlocked: "E2EE Unlocked in RAM",
    btnSignOutToken: "Sign Out Token",
    btnDemoPreview: "Demo Preview",
    btnExitDemo: "Exit Demo",
    btnLangSwitchLabel: "EN / 中文",
    btnLangSwitchTitle: "Current: English (Click to switch to 简体中文)",
    btnTheme: "Theme",
    btnThemeAria: "Toggle light or dark color theme",
    btnRefresh: "Refresh",
    btnShow: "Show",
    btnHide: "Hide",

    adminAuthTitle: "Admin Access Token Unlock (Dual-Mode Zero-Trust)",
    adminAuthDesc: "Cloudflare Access edge JWT was not detected on this request. Enter your self-hosted DASHBOARD_ADMIN_TOKEN (kept strictly in tab sessionStorage, never in cookies or URL query) or explore the offline interactive demo.",
    btnOpenDemo: "Open Offline Demo (?demo=1)",
    adminTokenLabel: "Dashboard Admin Token (X-Agy-Admin-Token)",
    adminTokenPlaceholder: "Paste high-entropy DASHBOARD_ADMIN_TOKEN…",
    btnUnlockDashboard: "Unlock Dashboard",

    driftTitle: "Unattributed Shared-Pool Drift Notice:",
    driftDesc: "Official shared-pool remaining fraction dropped across 2+ consecutive 5-minute windows with <25% attributed device usage. Verify whether a family member added a new computer without enrolling the plugin or whether upstream settlement was delayed.",

    keyringTitle: "Local WebCrypto E2EE Keyring (RAM-Only · Never Transmitted)",
    keyringDesc: "PBKDF2-HMAC-SHA256 (600,000 iter) → HKDF-SHA256 → AES-256-GCM with 6-category AAD binding. Your Family Passkey never leaves browser memory.",
    btnGenPasskey: "Generate New 256-bit Passkey",
    btnLockVault: "Lock & Zeroize RAM",
    familyIdLabel: "Family ID",
    passkeyLabel: "Family Passkey",
    btnUnlockVault: "Derive Keys & Decrypt",

    bootTitle: "First-Run Self-Hosted Hub Initialization",
    bootDesc: "No family group exists in D1 yet. Initialize your zero-knowledge family group using your locally derived blind ID.",
    bootEmailLabel: "Your Antigravity Account Email (hashed locally with K_blind, never sent)",
    bootNickLabel: "Admin Display Nickname (E2EE encrypted locally)",
    bootNickPlaceholder: "Admin (Lead)",
    bootPrivacyLabel: "Privacy Mode",
    bootPrivacyStrict: "E2EE Strict (Recommended · Encrypted model & member metadata)",
    bootPrivacyStd: "Pseudonymous Standard (Small-team aggregate model reporting)",
    btnBootstrap: "Bootstrap Family Hub",

    kpiTodayCost: "Today Pre-Aggregated Cost",
    kpiTodaySteps: "Today Steps / Tokens",
    kpiMembersCount: "Authorized Members / Devices",
    kpiPendingGrants: "Pending Override Grants",

    bucketsTitle: "Shared Pool Multi-Bucket Telemetry",
    bucketsDesc: "Dynamic 5h & 7d bucket remaining fractions, elastic freeze status (<20%), and exact reset countdowns.",
    policyRevPrefix: "Policy rev #",
    resetsPrefix: "Resets ",
    untouchedFull: "Untouched (100%)",
    elasticFrozenTag: "Elastic Frozen (<20%)",
    elasticActiveTag: "Elastic Active",

    leasesTitle: "180s Cooperative Swarm & Goal Leases",
    leasesDesc: "Self-healing anti-collision leases. Account IDs and start times are omitted by protocol to preserve intra-family privacy.",
    leasesActiveSuffix: " Active",
    leasesEmpty: "No heavy /swarm or /goal leases active right now.",
    leaseAutoExpiresPrefix: "Auto-expires ",
    leasePillTag: "180s Lease",
    perMinUnit: "/min",
    workloadInteractive: "interactive",
    workloadHeavyGoal: "heavy_goal",
    workloadHeavySwarm: "heavy_swarm",

    enrollTitle: "15-Minute One-Time Device Enrollment Code",
    enrollDesc: "Server stores SHA-256 only. Device binds via Ed25519 SPKI public key with zero shared secrets.",
    btnIssueEnroll: "Generate 15m Code",
    btnCopyCode: "Copy Code",
    enrollDemoExpiry: "Expires in 15m (SHA-256 stored only)",
    enrollLiveExpiryPrefix: "Valid for 15 minutes (",
    enrollLiveExpirySuffix: ")",

    grantsTitle: "Window-Scoped Temporary Quota Grants",
    grantsDesc: "Grants apply strictly to a single official windowResetAtMs cycle and push POLICY_UPDATED over hibernated WebSockets in <100ms.",
    btnNewGrant: "+ New Grant Request",
    grantBlindIdLabel: "Member Blind ID (64-hex)",
    grantBlindIdPlaceholder: "Select or paste 64-hex blind ID",
    grantBucketLabel: "Bucket ID",
    grantResetLabel: "Window Reset UTC ms",
    grantExtraPctLabel: "Extra Quota (%)",
    grantReasonLabel: "Reason Note (E2EE encrypted with grant_note AAD)",
    grantReasonPlaceholder: "e.g. Finishing release regression suite",
    btnSubmitGrant: "Submit Grant",
    grantsEmpty: "No temporary quota override grants in the current window.",
    grantOnBucket: " on ",
    grantWindowResetPrefix: "Window reset ",
    grantNoteLocked: "[E2EE grant_note locked]",
    btnApproveGrant: "Approve (<100ms Push)",
    btnRejectGrant: "Reject",
    grantStatusApproved: "APPROVED",
    grantStatusRejected: "REJECTED",
    grantStatusPending: "PENDING",

    membersTitle: "“6-Choose-N” Blind Member Authorization & Elastic Pool Policies",
    membersDesc: "Configure guaranteed floors, shared elastic burst ceilings, and 0-PPM restricted slots without storing a single email address in D1.",
    btnAddMember: "+ Authorize / Restrict Slot",
    memberEmailLabel: "Member Email (hashed locally in browser via K_blind → 64-hex blind ID)",
    memberBlindIdLabel: "Or Pre-Computed 64-Hex Blind ID",
    memberBlindIdPlaceholder: "Auto-filled from email when vault unlocked",
    memberNickLabel: "Nickname (E2EE member_profile AAD)",
    memberNickPlaceholder: "e.g. Bob (Backend Dev)",
    memberPolicyLabel: "Access Policy",
    memberPolicyAuthOpt: "Authorized (Guaranteed Floor + Elastic Burst)",
    memberPolicyRestOpt: "Restricted (0 PPM · PreInvocation 0-Token Block)",
    memberRoleLabel: "Role",
    roleMemberOpt: "Member",
    roleAdminOpt: "Admin",
    memberFloorBurstLabel: "Allocated Floor (%) / Burst Max (%) for 3p-5h",
    btnSaveMember: "Save Member & Policy",
    thMember: "Member (E2EE Decrypted / Blind ID)",
    thRolePolicy: "Role & Policy",
    thFloorBurst: "Bucket Floors & Burst Ceilings",
    thTodayUsage: "Today Pre-Aggregated Usage",
    thQuickTune: "Quick Policy Tune",
    blindPrefix: "Blind #",
    roleAdmin: "admin",
    roleMember: "member",
    policyAuthorized: "authorized",
    policyRestricted: "restricted",
    restrictedGuardText: "0% Hard Guardrail (PreInvocation 0-Token Block)",
    floorLabel: "Floor ",
    burstLabel: " / Burst ",
    defaultFloorBurstText: "Default Floor 25.0% / Burst 50.0%",
    stepsUnit: " steps",
    btnPreset25: "25%/50%",
    btnRestrictZero: "Restrict 0%",
    devicesSubhead: "Enrolled Ed25519 Devices (Zero Hostnames · Zero IPs)",
    devicesEmpty: "No enrolled devices yet. Generate a 15-minute code above.",
    devicePrefix: "Device ",
    deviceStatusActive: "active",
    deviceStatusRevoked: "revoked",

    trendsTitle: "30-Day Daily Rollup Trend (usage_rollups_daily)",
    trendsDesc: "100% read from pre-aggregated daily rollups (<1,000 D1 rows_read budget; 0 full-table event scans).",
    trendsEmpty: "No daily rollup rows recorded in the last 30 days.",
    trendsAria: "30-day usage rollup bar chart",
    modelsTitle: "E2EE Model Breakdown & 30-Day Member Share",
    modelsDesc: "Decrypted locally in browser RAM using rollup_detail AAD binding (account_blind_id:bucket_id | YYYY-MM-DD).",
    modelsLockedHint: "Unlock Family Passkey above to decrypt E2EE per-model breakdowns locally.",
    member30dSuffix: " (30d total)",

    eventsTitle: "Recent Audited Usage Events (Paginated LIMIT 25)",
    eventsDesc: "Minute-bucketed timestamps with local browser WebCrypto decryption via event_detail AAD.",
    btnLoadEvents: "Load Latest 25 Events",
    thEvTime: "Occurred (Minute UTC)",
    thEvMember: "Member",
    thEvBucket: "Bucket",
    thEvTokensCost: "Tokens / Cost",
    thEvDetail: "Local E2EE Detail / Status",
    eventsEmpty: "Click “Load Latest 25 Events” to inspect paginated event records.",
    eventsNoneRecorded: "No flushed usage events recorded yet.",
    pricingPriced: "priced",
    pricingProvisional: "provisional",
    eventBlobLocked: "E2EE locked",

    footerNote: "agy-family-control · Zero-Knowledge Self-Hosted Hub · Strict CSP (default-src 'none', zero third-party requests)",

    relResettingSoon: "resetting soon",
    relInMinutesPrefix: "in ",
    relInMinutesSuffix: "m",
    relInHoursMiddle: "h ",
    relInHoursSuffix: "m",
    relInDaysSuffix: "d",

    demoAliceName: "Alice (Lead Architect)",
    demoBobName: "Bob (Systems Dev)",
    demoChloeName: "Chloe (Frontend & Design)",
    demoSlot4Name: "Family Slot #4 (Non-Coding)",
    demoDev1Label: "Alice Win11 Workstation",
    demoDev2Label: "Study Shared Dev PC",
    demoLeaseHint: "Running 3-worker /swarm regression verification",
    demoGrantReason: "Need +15% burst on 3p-5h to finish typecheck & release packaging",

    msgInvalidAdminToken: "Invalid Admin Token. Please check your DASHBOARD_ADMIN_TOKEN and try again.",
    msgEnterAdminToken: "Enter your self-hosted Admin Access Token below, or click Open Offline Demo (?demo=1).",
    msgApiStatusPrefix: "Dashboard API status: ",
    msgApiStatusTip: " (Tip: click Demo Preview to explore offline)",
    msgTokenTooShort: "DASHBOARD_ADMIN_TOKEN must be at least 24 characters.",
    msgTokenSaved: "Stored Admin Token in tab sessionStorage. Connecting to Hub API…",
    msgTokenCleared: "Cleared Admin Token from sessionStorage.",
    msgPasskeyGenerated: "Generated fresh 256-bit Family Passkey in browser memory. Save it offline!",
    msgVaultLocked: "Zeroized derived WebCrypto keys from browser RAM.",
    msgNeedIdAndPasskey: "Enter both Family ID and Family Passkey to derive keys.",
    msgVaultUnlocked: "Derived K_blind, K_e2ee, and K_sess via PBKDF2-600k + HKDF-SHA256.",
    msgBootstrapOk: "Family Hub initialized! Copy your Family Passkey before closing this tab.",
    msgBootstrapFail: "Bootstrap failed: ",
    msgEnrollFail: "Failed to issue enrollment code: ",
    msgEnrollCopied: "Copied one-time enrollment code to clipboard.",
    msgGrantDemoOk: "Demo: Grant updated -> POLICY_UPDATED pushed over hibernated WebSocket!",
    msgGrantLiveOk: "Grant decision applied and pushed to active devices.",
    msgGrantFail: "Grant operation failed: ",
    msgPolicyDemoOk: "Demo: Member quota policy updated.",
    msgPolicyLiveOk: "Policy saved and broadcast to FamilyHubDO.",
    msgPolicyFail: "Policy update failed: ",
    msgNeedValidBlindId: "Unlock vault to derive 64-hex blind ID from email, or paste a 64-hex blind ID.",
    msgMemberFail: "Failed to save member: ",
    msgEventsFail: "Failed to load events: ",
  },
};

export function resolveInitialLocale() {
  try {
    if (typeof localStorage !== "undefined") {
      const saved = localStorage.getItem(LOCALE_STORAGE_KEY);
      if (saved === "en" || saved === "zh-CN") {
        return saved;
      }
    }
  } catch {
    // Ignore storage access errors in restricted webviews
  }
  // Explicit product requirement: ALWAYS default to Simplified Chinese (zh-CN)
  return "zh-CN";
}

function persistLocale(lang) {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(LOCALE_STORAGE_KEY, lang);
    }
  } catch {
    // Ignore storage access errors
  }
}

function readSessionAdminToken() {
  try {
    return typeof sessionStorage !== "undefined"
      ? (sessionStorage.getItem(ADMIN_TOKEN_SESSION_KEY) || "").trim()
      : "";
  } catch {
    return "";
  }
}

function writeSessionAdminToken(token) {
  try {
    if (typeof sessionStorage === "undefined") return;
    const clean = String(token || "").trim();
    if (clean) {
      sessionStorage.setItem(ADMIN_TOKEN_SESSION_KEY, clean);
    } else {
      sessionStorage.removeItem(ADMIN_TOKEN_SESSION_KEY);
    }
  } catch {
    // Ignore storage restriction
  }
}

/** Volatile RAM-only E2EE keyring — never written to localStorage/cookies! */
let vaultState = {
  unlocked: false,
  familyId: "",
  kBlind: null,
  kE2ee: null,
  kSess: null,
};

let appState = {
  locale: resolveInitialLocale(),
  isDemo: new URLSearchParams(typeof window !== "undefined" ? window.location.search : "").get("demo") === "1",
  needsAdminAuth: false,
  needsBootstrap: false,
  summary: null,
  trends: null,
  membersData: null,
  grants: [],
  eventsLoaded: false,
  events: [],
};

export function t(key, lang = appState.locale) {
  const dict = I18N[lang] || I18N["zh-CN"];
  return dict[key] !== undefined ? dict[key] : (I18N["zh-CN"][key] || key);
}

function applyStaticI18nToDom() {
  if (typeof document === "undefined") return;
  const lang = appState.locale;
  document.documentElement.lang = lang;
  document.title = t("docTitle", lang);

  document.querySelectorAll("[data-i18n]").forEach((node) => {
    const key = node.getAttribute("data-i18n");
    if (key) node.textContent = t(key, lang);
  });

  document.querySelectorAll("[data-i18n-placeholder]").forEach((node) => {
    const key = node.getAttribute("data-i18n-placeholder");
    if (key) node.setAttribute("placeholder", t(key, lang));
  });

  document.querySelectorAll("[data-i18n-aria-label]").forEach((node) => {
    const key = node.getAttribute("data-i18n-aria-label");
    if (key) node.setAttribute("aria-label", t(key, lang));
  });

  const langBtn = document.getElementById("btn-toggle-lang");
  if (langBtn) {
    langBtn.textContent = t("btnLangSwitchLabel", lang);
    langBtn.setAttribute("title", t("btnLangSwitchTitle", lang));
  }

  const demoBtn = document.getElementById("btn-toggle-demo");
  if (demoBtn) {
    demoBtn.textContent = appState.isDemo ? t("btnExitDemo", lang) : t("btnDemoPreview", lang);
  }

  const passInput = document.getElementById("input-passkey");
  const passToggle = document.getElementById("btn-toggle-passkey-vis");
  if (passInput && passToggle) {
    passToggle.textContent = passInput.type === "password" ? t("btnShow", lang) : t("btnHide", lang);
  }

  const admInput = document.getElementById("input-admin-token");
  const admToggle = document.getElementById("btn-toggle-admin-token-vis");
  if (admInput && admToggle) {
    admToggle.textContent = admInput.type === "password" ? t("btnShow", lang) : t("btnHide", lang);
  }
}

// ----------------------------------------------------------------------------
// Base64URL & Hex Helpers
// ----------------------------------------------------------------------------
function bytesToHex(bytes) {
  let out = "";
  for (let i = 0; i < bytes.byteLength; i++) {
    out += bytes[i].toString(16).padStart(2, "0");
  }
  return out;
}

function bytesToBase64Url(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.byteLength; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\\+/g, "-").replace(/\\//g, "_").replace(/=+$/g, "");
}

function base64UrlToBytes(b64url) {
  const std = b64url.replace(/-/g, "+").replace(/_/g, "/");
  const pad = (4 - (std.length % 4)) % 4;
  const bin = atob(std + "=".repeat(pad));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

// ----------------------------------------------------------------------------
// Exact docs/03 §4.1 WebCrypto Key Hierarchy & 6-Category AAD Binding
// ----------------------------------------------------------------------------
export function generateFamilyPasskey() {
  const entropy = new Uint8Array(32);
  crypto.getRandomValues(entropy);
  return "agy-fam-v1-" + bytesToBase64Url(entropy);
}

export async function deriveFamilyKeys(passkey, familyId, iterations = 600000) {
  const normalizedFamilyId = String(familyId).trim().toLowerCase();
  const trimmedPasskey = String(passkey).trim();
  const saltDigest = await crypto.subtle.digest(
    "SHA-256",
    enc.encode("agy-fc-salt-v1:" + normalizedFamilyId)
  );
  const saltBytes = new Uint8Array(saltDigest);

  const pbkdf2Base = await crypto.subtle.importKey(
    "raw",
    enc.encode(trimmedPasskey),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const masterBits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt: saltBytes,
      iterations,
    },
    pbkdf2Base,
    256
  );

  const hkdfBase = await crypto.subtle.importKey(
    "raw",
    masterBits,
    "HKDF",
    false,
    ["deriveKey"]
  );

  const [kBlind, kE2ee, kSess] = await Promise.all([
    crypto.subtle.deriveKey(
      {
        name: "HKDF",
        hash: "SHA-256",
        salt: saltBytes,
        info: enc.encode("agy-fc/v1/account-blind"),
      },
      hkdfBase,
      { name: "HMAC", hash: "SHA-256", length: 256 },
      false,
      ["sign"]
    ),
    crypto.subtle.deriveKey(
      {
        name: "HKDF",
        hash: "SHA-256",
        salt: saltBytes,
        info: enc.encode("agy-fc/v1/aes-256-gcm"),
      },
      hkdfBase,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"]
    ),
    crypto.subtle.deriveKey(
      {
        name: "HKDF",
        hash: "SHA-256",
        salt: saltBytes,
        info: enc.encode("agy-fc/v1/session-domain"),
      },
      hkdfBase,
      { name: "HMAC", hash: "SHA-256", length: 256 },
      false,
      ["sign"]
    ),
  ]);

  return { kBlind, kE2ee, kSess };
}

export async function computeAccountBlindId(kBlind, email) {
  const normalized = email.trim().toLowerCase();
  const sig = await crypto.subtle.sign("HMAC", kBlind, enc.encode(normalized));
  return bytesToHex(new Uint8Array(sig));
}

export function buildE2eeAad(familyId, recordType, subjectId, timeScope) {
  return enc.encode(
    "agy-fc-e2ee-v1|" + String(familyId).trim().toLowerCase() + "|" + recordType + "|" + subjectId + "|" + timeScope
  );
}

export const AAD_BUILDERS = {
  memberProfile: (familyId, accountBlindId) =>
    buildE2eeAad(familyId, "member_profile", String(accountBlindId).toLowerCase(), "0"),
  deviceLabel: (familyId, deviceId) =>
    buildE2eeAad(familyId, "device_label", String(deviceId).toLowerCase(), "0"),
  eventDetail: (familyId, accountBlindId, eventId, occurredMinuteMs) =>
    buildE2eeAad(familyId, "event_detail", String(accountBlindId).toLowerCase() + ":" + String(eventId).toLowerCase(), String(occurredMinuteMs)),
  rollupDetail: (familyId, accountBlindId, bucketId, dayKey) =>
    buildE2eeAad(familyId, "rollup_detail", String(accountBlindId).toLowerCase() + ":" + bucketId, dayKey),
  leaseHint: (familyId, leaseId, bucketId, expiresAtMs) =>
    buildE2eeAad(familyId, "lease_hint", String(leaseId).toLowerCase() + ":" + bucketId, String(expiresAtMs)),
  grantNote: (familyId, grantId, accountBlindId, windowResetAtMs) =>
    buildE2eeAad(familyId, "grant_note", String(grantId).toLowerCase() + ":" + String(accountBlindId).toLowerCase(), String(windowResetAtMs)),
};

export async function encryptE2eeObject(kE2ee, aadBytes, payloadObj) {
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  const plaintext = enc.encode(JSON.stringify(payloadObj));
  const ctBuf = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: aadBytes, tagLength: 128 },
    kE2ee,
    plaintext
  );
  return "v1." + bytesToBase64Url(iv) + "." + bytesToBase64Url(new Uint8Array(ctBuf));
}

export async function decryptE2eeObject(kE2ee, aadBytes, blob) {
  if (!kE2ee || typeof blob !== "string" || !blob.startsWith("v1.")) {
    return null;
  }
  const parts = blob.split(".");
  if (parts.length !== 3) return null;
  try {
    const iv = base64UrlToBytes(parts[1]);
    const ct = base64UrlToBytes(parts[2]);
    if (iv.byteLength !== 12 || ct.byteLength < 16) return null;
    const ptBuf = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv, additionalData: aadBytes, tagLength: 128 },
      kE2ee,
      ct
    );
    return JSON.parse(dec.decode(new Uint8Array(ptBuf)));
  } catch {
    return null;
  }
}

// ----------------------------------------------------------------------------
// Safe DOM & Formatting Utilities (Zero innerHTML!)
// ----------------------------------------------------------------------------
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (typeof text === "string") node.textContent = text;
  return node;
}

function svgEl(tag, attrs) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    node.setAttribute(k, String(v));
  }
  return node;
}

function clearChildren(node) {
  while (node.firstChild) {
    node.removeChild(node.firstChild);
  }
}

function shortHex(h) {
  if (!h || h.length < 16) return h || "";
  return h.slice(0, 8) + "…" + h.slice(-6);
}

function formatUsdFromMicro(micro) {
  return "$" + (Number(micro || 0) / 1_000_000).toFixed(2);
}

function formatCompactTokens(num) {
  const n = Number(num || 0);
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(2) + "M";
  if (n >= 1_000) return (n / 1_000).toFixed(1) + "k";
  return String(n);
}

function formatPctFromPpm(ppm) {
  return (Number(ppm || 0) / 10_000).toFixed(1) + "%";
}

function formatRelativeMs(targetMs, nowMs = Date.now()) {
  if (!targetMs || targetMs <= nowMs) return t("relResettingSoon");
  const mins = Math.max(1, Math.round((targetMs - nowMs) / 60000));
  if (mins < 60) {
    return t("relInMinutesPrefix") + mins + t("relInMinutesSuffix");
  }
  const hrs = Math.floor(mins / 60);
  const remM = mins % 60;
  if (hrs < 48) {
    return t("relInMinutesPrefix") + hrs + t("relInHoursMiddle") + remM + t("relInHoursSuffix");
  }
  return t("relInMinutesPrefix") + (hrs / 24).toFixed(1) + t("relInDaysSuffix");
}

function formatWorkloadKind(kind) {
  if (kind === "heavy_swarm") return t("workloadHeavySwarm");
  if (kind === "heavy_goal") return t("workloadHeavyGoal");
  return t("workloadInteractive");
}

function showBanner(message, tone = "ok") {
  const banner = document.getElementById("status-banner");
  if (!banner) return;
  banner.className = "banner banner--" + tone;
  banner.textContent = message;
}

// ----------------------------------------------------------------------------
// API Client (Stateless Same-Origin + CSRF Custom Header + Dual-Mode Admin Token)
// ----------------------------------------------------------------------------
async function apiFetch(path, options = {}) {
  const headers = new Headers(options.headers || {});
  headers.set("Accept", "application/json");
  const sessionToken = readSessionAdminToken();
  if (sessionToken) {
    headers.set("X-Agy-Admin-Token", sessionToken);
  }
  if (options.method && options.method !== "GET") {
    headers.set("X-Requested-With", "agy-fc-dashboard");
    headers.set("Content-Type", "application/json");
  }
  const resp = await fetch(path, {
    ...options,
    redirect: "error",
    headers,
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    const err = new Error(data.error || ("HTTP " + resp.status));
    err.status = resp.status;
    err.errorCode = data.error || "";
    throw err;
  }
  return data;
}

// ----------------------------------------------------------------------------
// Built-in Offline Interactive ?demo=1 Synthesis (Real WebCrypto E2EE!)
// ----------------------------------------------------------------------------
async function buildOfflineDemoDataset() {
  const demoFamilyId = "00000000-0000-4000-8000-000000000001";
  const demoPasskey = "agy-fam-v1-ZGVtb19mYW1pbHlfcGFzc2tleV8yNTZiaXRfZW50cm9weQ";
  const keys = await deriveFamilyKeys(demoPasskey, demoFamilyId, 600000);

  vaultState = {
    unlocked: true,
    familyId: demoFamilyId,
    ...keys,
  };

  const famInput = document.getElementById("input-family-id");
  const passInput = document.getElementById("input-passkey");
  if (famInput) famInput.value = demoFamilyId;
  if (passInput) passInput.value = demoPasskey;

  const nowMs = Date.now();
  const reset5hMs = nowMs + 142 * 60_000;
  const resetWeeklyMs = nowMs + 4.3 * 86_400_000;

  const [aliceId, bobId, chloeId, restrictedSlotId] = await Promise.all([
    computeAccountBlindId(keys.kBlind, "alice@example.com"),
    computeAccountBlindId(keys.kBlind, "bob@example.com"),
    computeAccountBlindId(keys.kBlind, "chloe@example.com"),
    computeAccountBlindId(keys.kBlind, "guest-slot4@example.com"),
  ]);

  const [aliceBlob, bobBlob, chloeBlob, slotBlob] = await Promise.all([
    encryptE2eeObject(keys.kE2ee, AAD_BUILDERS.memberProfile(demoFamilyId, aliceId), {
      nickname: t("demoAliceName"),
    }),
    encryptE2eeObject(keys.kE2ee, AAD_BUILDERS.memberProfile(demoFamilyId, bobId), {
      nickname: t("demoBobName"),
    }),
    encryptE2eeObject(keys.kE2ee, AAD_BUILDERS.memberProfile(demoFamilyId, chloeId), {
      nickname: t("demoChloeName"),
    }),
    encryptE2eeObject(keys.kE2ee, AAD_BUILDERS.memberProfile(demoFamilyId, restrictedSlotId), {
      nickname: t("demoSlot4Name"),
    }),
  ]);

  const dev1Id = "10000000-0000-4000-8000-000000000011";
  const dev2Id = "10000000-0000-4000-8000-000000000022";
  const [dev1Blob, dev2Blob] = await Promise.all([
    encryptE2eeObject(keys.kE2ee, AAD_BUILDERS.deviceLabel(demoFamilyId, dev1Id), {
      label: t("demoDev1Label"),
    }),
    encryptE2eeObject(keys.kE2ee, AAD_BUILDERS.deviceLabel(demoFamilyId, dev2Id), {
      label: t("demoDev2Label"),
    }),
  ]);

  const leaseId = "20000000-0000-4000-8000-000000000099";
  const leaseExpMs = nowMs + 135_000;
  const leaseBlob = await encryptE2eeObject(
    keys.kE2ee,
    AAD_BUILDERS.leaseHint(demoFamilyId, leaseId, "3p-5h", leaseExpMs),
    { hint: t("demoLeaseHint") }
  );

  const grantId = "30000000-0000-4000-8000-000000000077";
  const grantBlob = await encryptE2eeObject(
    keys.kE2ee,
    AAD_BUILDERS.grantNote(demoFamilyId, grantId, bobId, reset5hMs),
    { reason: t("demoGrantReason") }
  );

  const ev1Id = "aa11bb22cc33dd44ee55ff6677889900aa11bb22cc33dd44ee55ff6677889901";
  const ev1Min = Math.floor(nowMs / 60_000) * 60_000 - 120_000;
  const ev1Blob = await encryptE2eeObject(
    keys.kE2ee,
    AAD_BUILDERS.eventDetail(demoFamilyId, aliceId, ev1Id, ev1Min),
    { model: "claude-sonnet-4-6", inTokens: 18400, outTokens: 3200, cacheRead: 26600 }
  );

  const dailySeries = [];
  const rollups = [];
  for (let d = 13; d >= 0; d--) {
    const dayMs = nowMs - d * 86_400_000;
    const dayKey = new Date(dayMs).toISOString().slice(0, 10);
    const wave = 1 + ((13 - d) % 5) * 0.28;
    const cost3p = Math.round(920_000 * wave);
    const costGem = Math.round(310_000 * wave);
    const steps = Math.round(42 * wave);
    const tokens = Math.round(680_000 * wave);
    dailySeries.push({
      dayKey,
      stepsCount: steps,
      totalTokens: tokens,
      costMicroUsd: cost3p + costGem,
      provisionalCount: d === 0 ? 1 : 0,
      byBucket: {
        "3p-5h": { stepsCount: Math.round(steps * 0.65), totalTokens: Math.round(tokens * 0.6), costMicroUsd: cost3p },
        "gemini-5h": { stepsCount: Math.round(steps * 0.35), totalTokens: Math.round(tokens * 0.4), costMicroUsd: costGem },
      },
    });

    if (d < 4) {
      const breakdownBlob = await encryptE2eeObject(
        keys.kE2ee,
        AAD_BUILDERS.rollupDetail(demoFamilyId, aliceId, "3p-5h", dayKey),
        {
          models: {
            "claude-sonnet-4-6": Math.round(cost3p * 0.58),
            "claude-opus-4-6": Math.round(cost3p * 0.32),
            "gemini-2.5-pro": costGem,
          },
        }
      );
      rollups.push({
        dayKey,
        accountBlindId: aliceId,
        bucketId: "3p-5h",
        stepsCount: steps,
        totalTokens: tokens,
        costMicroUsd: cost3p + costGem,
        provisionalCount: 0,
        e2eeModelBreakdown: breakdownBlob,
      });
    }
  }

  appState.needsBootstrap = false;
  appState.summary = {
    family: {
      familyId: demoFamilyId,
      privacyMode: "e2ee_strict",
      policyRevision: 7,
      createdAtMs: nowMs - 14 * 86_400_000,
    },
    viewer: { accountBlindId: aliceId, role: "admin" },
    todayTotals: {
      stepsCount: 64,
      totalTokens: 1_140_000,
      costMicroUsd: 1_680_000,
    },
    calibrations: [
      { bucketId: "3p-5h", medianFullPoolMicroUsd: 5_400_000, sampleCount: 18, unattributedDriftStreak: 0, unattributedDriftAlert: false },
      { bucketId: "gemini-5h", medianFullPoolMicroUsd: 6_200_000, sampleCount: 15, unattributedDriftStreak: 0, unattributedDriftAlert: false },
    ],
    liveState: {
      liveLedger: [
        { accountBlindId: aliceId, bucketId: "3p-5h", windowResetAtMs: reset5hMs, usedEstimatedPpm: 180_000, officialRemPpm: 640_000, updatedAtMs: nowMs },
        { accountBlindId: aliceId, bucketId: "3p-weekly", windowResetAtMs: resetWeeklyMs, usedEstimatedPpm: 210_000, officialRemPpm: 710_000, updatedAtMs: nowMs },
        { accountBlindId: aliceId, bucketId: "gemini-5h", windowResetAtMs: reset5hMs + 1800_000, usedEstimatedPpm: 80_000, officialRemPpm: 910_000, updatedAtMs: nowMs },
        { accountBlindId: aliceId, bucketId: "gemini-weekly", windowResetAtMs: resetWeeklyMs, usedEstimatedPpm: 95_000, officialRemPpm: 880_000, updatedAtMs: nowMs },
      ],
      activeLeases: [
        {
          leaseId,
          bucketId: "3p-5h",
          workloadKind: "heavy_swarm",
          estBurnPpmPerMin: 7500,
          expiresAtMs: leaseExpMs,
          e2eeHintBlob: leaseBlob,
        },
      ],
    },
  };

  appState.grants = [
    {
      grantId,
      accountBlindId: bobId,
      bucketId: "3p-5h",
      windowResetAtMs: reset5hMs,
      extraPpm: 150_000,
      status: "pending",
      e2eeReasonBlob: grantBlob,
      createdAtMs: nowMs - 180_000,
    },
  ];

  appState.membersData = {
    members: [
      {
        accountBlindId: aliceId,
        role: "admin",
        accessPolicy: "authorized",
        hasWebLogin: true,
        e2eeProfileBlob: aliceBlob,
        policies: [{ bucketId: "3p-5h", allocatedPpm: 250_000, burstMaxPpm: 500_000, elasticFreezeFloorPpm: 200_000, hardBlockEnabled: true }],
        todayUsage: { stepsCount: 31, totalTokens: 540_000, costMicroUsd: 820_000 },
      },
      {
        accountBlindId: bobId,
        role: "member",
        accessPolicy: "authorized",
        hasWebLogin: true,
        e2eeProfileBlob: bobBlob,
        policies: [{ bucketId: "3p-5h", allocatedPpm: 250_000, burstMaxPpm: 500_000, elasticFreezeFloorPpm: 200_000, hardBlockEnabled: true }],
        todayUsage: { stepsCount: 22, totalTokens: 410_000, costMicroUsd: 610_000 },
      },
      {
        accountBlindId: chloeId,
        role: "member",
        accessPolicy: "authorized",
        hasWebLogin: false,
        e2eeProfileBlob: chloeBlob,
        policies: [{ bucketId: "3p-5h", allocatedPpm: 250_000, burstMaxPpm: 500_000, elasticFreezeFloorPpm: 200_000, hardBlockEnabled: true }],
        todayUsage: { stepsCount: 11, totalTokens: 190_000, costMicroUsd: 250_000 },
      },
      {
        accountBlindId: restrictedSlotId,
        role: "member",
        accessPolicy: "restricted",
        hasWebLogin: false,
        e2eeProfileBlob: slotBlob,
        policies: [{ bucketId: "3p-5h", allocatedPpm: 0, burstMaxPpm: 0, elasticFreezeFloorPpm: 200_000, hardBlockEnabled: true }],
        todayUsage: { stepsCount: 0, totalTokens: 0, costMicroUsd: 0 },
      },
    ],
    devices: [
      { deviceId: dev1Id, e2eeDeviceLabel: dev1Blob, status: "active", lastFlushedAtMs: nowMs - 120_000 },
      { deviceId: dev2Id, e2eeDeviceLabel: dev2Blob, status: "active", lastFlushedAtMs: nowMs - 340_000 },
    ],
  };

  appState.trends = {
    dailySeries,
    rollups,
    memberRankings: [
      { accountBlindId: aliceId, stepsCount: 290, totalTokens: 5_100_000, costMicroUsd: 7_950_000 },
      { accountBlindId: bobId, stepsCount: 215, totalTokens: 3_840_000, costMicroUsd: 5_620_000 },
      { accountBlindId: chloeId, stepsCount: 134, totalTokens: 2_210_000, costMicroUsd: 3_180_000 },
    ],
  };

  appState.eventsLoaded = true;
  appState.events = [
    {
      deviceId: dev1Id,
      eventId: ev1Id,
      accountBlindId: aliceId,
      bucketId: "3p-5h",
      occurredMinuteMs: ev1Min,
      windowResetAtMs: reset5hMs,
      totalTokens: 48_200,
      costMicroUsd: 145_000,
      pricingStatus: "priced",
      e2eeDetailBlob: ev1Blob,
    },
  ];
}

// ----------------------------------------------------------------------------
// Rendering Pipeline (100% Inline-Style-Free SVG & CSS Classes)
// ----------------------------------------------------------------------------
function updateHeaderBadges() {
  const modeBadge = document.getElementById("mode-badge");
  const vaultBadge = document.getElementById("vault-badge");
  const lockBtn = document.getElementById("btn-lock-vault");
  const clearTokBtn = document.getElementById("btn-clear-admin-token");
  const authCard = document.getElementById("admin-auth-card");
  const demoBtn = document.getElementById("btn-toggle-demo");
  const hasSessionTok = Boolean(readSessionAdminToken());

  clearTokBtn?.classList.toggle("is-hidden", !hasSessionTok || appState.isDemo);
  authCard?.classList.toggle("is-hidden", !appState.needsAdminAuth || appState.isDemo);
  if (demoBtn) {
    demoBtn.textContent = appState.isDemo ? t("btnExitDemo") : t("btnDemoPreview");
  }

  if (modeBadge) {
    if (appState.isDemo) {
      modeBadge.className = "pill pill--warn";
      modeBadge.textContent = t("modeDemo");
    } else if (appState.needsAdminAuth) {
      modeBadge.className = "pill pill--warn";
      modeBadge.textContent = t("modeNeedAdminToken");
    } else if (appState.needsBootstrap) {
      modeBadge.className = "pill pill--warn";
      modeBadge.textContent = t("modeNeedBootstrap");
    } else {
      modeBadge.className = "pill pill--ok";
      modeBadge.textContent = hasSessionTok ? t("modeAdminTokenOk") : t("modeCfAccessOk");
    }
  }

  if (vaultBadge) {
    if (vaultState.unlocked) {
      vaultBadge.className = "pill pill--ok";
      vaultBadge.textContent = t("vaultUnlocked");
      lockBtn?.classList.remove("is-hidden");
    } else {
      vaultBadge.className = "pill pill--warn";
      vaultBadge.textContent = t("vaultLocked");
      lockBtn?.classList.add("is-hidden");
    }
  }
}

function renderBucketGaugeSvg(remPpm) {
  const pct = Math.max(0, Math.min(1, Number(remPpm || 0) / 1_000_000));
  const r = 23;
  const circ = 2 * Math.PI * r;
  const dash = (circ * pct).toFixed(2);
  const strokeColor = pct < 0.2 ? "#f87171" : pct < 0.4 ? "#fbbf24" : "#34d399";

  const svg = svgEl("svg", { width: 60, height: 60, viewBox: "0 0 60 60" });
  svg.appendChild(
    svgEl("circle", {
      cx: 30,
      cy: 30,
      r,
      fill: "none",
      stroke: "#1e2d47",
      "stroke-width": 6,
    })
  );
  svg.appendChild(
    svgEl("circle", {
      cx: 30,
      cy: 30,
      r,
      fill: "none",
      stroke: strokeColor,
      "stroke-width": 6,
      "stroke-linecap": "round",
      "stroke-dasharray": dash + " " + circ.toFixed(2),
      transform: "rotate(-90 30 30)",
    })
  );
  const label = svgEl("text", {
    x: 30,
    y: 34,
    "text-anchor": "middle",
    fill: "currentColor",
    "font-size": "11.5",
    "font-weight": "700",
  });
  label.textContent = Math.round(pct * 100) + "%";
  svg.appendChild(label);
  return svg;
}

async function resolveMemberLabel(familyId, accountBlindId, e2eeProfileBlob) {
  if (vaultState.unlocked && vaultState.familyId === familyId && e2eeProfileBlob) {
    const obj = await decryptE2eeObject(
      vaultState.kE2ee,
      AAD_BUILDERS.memberProfile(familyId, accountBlindId),
      e2eeProfileBlob
    );
    if (obj && typeof obj.nickname === "string" && obj.nickname.trim()) {
      return obj.nickname.trim();
    }
  }
  return t("blindPrefix") + shortHex(accountBlindId);
}

async function renderAll() {
  applyStaticI18nToDom();
  updateHeaderBadges();

  const bootCard = document.getElementById("bootstrap-card");
  if (bootCard) {
    bootCard.classList.toggle("is-hidden", !appState.needsBootstrap);
  }

  const summary = appState.summary;
  const familyId = summary?.family?.familyId || vaultState.familyId || "";
  if (familyId) {
    const famInput = document.getElementById("input-family-id");
    if (famInput && !famInput.value) famInput.value = familyId;
  }

  // Update KPI Summary Strip
  const members = appState.membersData?.members || [];
  const devices = appState.membersData?.devices || [];
  const authMemberCount = members.filter((m) => m.accessPolicy === "authorized").length;
  const activeDevCount = devices.filter((d) => d.status === "active").length;
  const pendingGrantCount = (appState.grants || []).filter((g) => g.status === "pending").length;

  const kpiCost = document.getElementById("kpi-today-cost");
  if (kpiCost) kpiCost.textContent = formatUsdFromMicro(summary?.todayTotals?.costMicroUsd || 0);
  const kpiSteps = document.getElementById("kpi-today-steps");
  if (kpiSteps) {
    kpiSteps.textContent =
      (summary?.todayTotals?.stepsCount || 0) +
      t("stepsUnit") +
      " · " +
      formatCompactTokens(summary?.todayTotals?.totalTokens || 0);
  }
  const kpiMembers = document.getElementById("kpi-members-devices");
  if (kpiMembers) kpiMembers.textContent = authMemberCount + " / " + activeDevCount;
  const kpiGrants = document.getElementById("kpi-pending-grants");
  if (kpiGrants) kpiGrants.textContent = String(pendingGrantCount);

  const revPill = document.getElementById("policy-rev-pill");
  if (revPill) {
    const rev = summary?.family?.policyRevision ?? 1;
    revPill.textContent = t("policyRevPrefix") + rev;
  }

  // Drift alert banner
  const driftBanner = document.getElementById("drift-banner");
  const hasDrift = (summary?.calibrations || []).some((c) => c.unattributedDriftAlert);
  driftBanner?.classList.toggle("is-hidden", !hasDrift);

  // 1. Render Multi-Bucket Gauges
  const gaugeHost = document.getElementById("bucket-gauges");
  if (gaugeHost) {
    clearChildren(gaugeHost);
    const liveLedger = summary?.liveState?.liveLedger || [];
    const byBucket = new Map();
    for (const row of liveLedger) {
      const prev = byBucket.get(row.bucketId);
      if (!prev || (row.updatedAtMs || 0) >= (prev.updatedAtMs || 0)) {
        byBucket.set(row.bucketId, row);
      }
    }
    if (byBucket.size === 0) {
      for (const defaultId of ["3p-5h", "3p-weekly", "gemini-5h", "gemini-weekly"]) {
        byBucket.set(defaultId, {
          bucketId: defaultId,
          officialRemPpm: 1_000_000,
          windowResetAtMs: 0,
        });
      }
    }

    const grantResetInput = document.getElementById("grant-reset-ms");
    for (const [bucketId, info] of byBucket.entries()) {
      const remPpm = info.officialRemPpm ?? Math.max(0, 1_000_000 - (info.usedEstimatedPpm || 0));
      if (bucketId === "3p-5h" && grantResetInput && !grantResetInput.value && info.windowResetAtMs) {
        grantResetInput.value = String(info.windowResetAtMs);
      }
      const tile = el("div", "gauge-tile");
      tile.appendChild(renderBucketGaugeSvg(remPpm));
      const meta = el("div", "gauge-meta");
      meta.appendChild(el("div", "gauge-title", bucketId));
      meta.appendChild(
        el(
          "div",
          "gauge-sub",
          info.windowResetAtMs
            ? t("resetsPrefix") + formatRelativeMs(info.windowResetAtMs)
            : t("untouchedFull")
        )
      );
      const freezeTag = el(
        "span",
        remPpm < 200_000 ? "pill pill--danger" : "pill pill--ok",
        remPpm < 200_000 ? t("elasticFrozenTag") : t("elasticActiveTag")
      );
      meta.appendChild(freezeTag);
      tile.appendChild(meta);
      gaugeHost.appendChild(tile);
    }
  }

  // 2. Render Active Cooperative Leases
  const leasesHost = document.getElementById("leases-list");
  const leasesCountPill = document.getElementById("leases-count-pill");
  const activeLeases = summary?.liveState?.activeLeases || [];
  if (leasesCountPill) {
    leasesCountPill.textContent = activeLeases.length + t("leasesActiveSuffix");
    leasesCountPill.className = activeLeases.length > 0 ? "pill pill--warn" : "pill pill--ok";
  }
  if (leasesHost) {
    clearChildren(leasesHost);
    if (activeLeases.length === 0) {
      leasesHost.appendChild(el("div", "empty-hint", t("leasesEmpty")));
    } else {
      for (const lease of activeLeases) {
        const item = el("div", "list-item");
        const main = el("div", "list-item__main");
        main.appendChild(
          el(
            "strong",
            "",
            lease.bucketId +
              " · " +
              formatWorkloadKind(lease.workloadKind) +
              " (~" +
              formatPctFromPpm(lease.estBurnPpmPerMin) +
              t("perMinUnit") +
              ")"
          )
        );
        let hintText = t("leaseAutoExpiresPrefix") + formatRelativeMs(lease.expiresAtMs);
        if (vaultState.unlocked && vaultState.familyId === familyId && lease.e2eeHintBlob) {
          const decHint = await decryptE2eeObject(
            vaultState.kE2ee,
            AAD_BUILDERS.leaseHint(familyId, lease.leaseId, lease.bucketId, lease.expiresAtMs),
            lease.e2eeHintBlob
          );
          if (decHint && decHint.hint) {
            hintText = decHint.hint + " · " + hintText;
          }
        }
        main.appendChild(el("span", "muted-small", hintText));
        item.appendChild(main);
        item.appendChild(el("span", "pill pill--warn", t("leasePillTag")));
        leasesHost.appendChild(item);
      }
    }
  }

  // Build quick profile map for nickname lookup across grants, rankings & events
  const memberNameMap = new Map();
  for (const m of members) {
    const label = await resolveMemberLabel(familyId, m.accountBlindId, m.e2eeProfileBlob);
    memberNameMap.set(m.accountBlindId, label);
  }

  // 3. Render Temporary Quota Grants
  const grantsHost = document.getElementById("grants-list");
  if (grantsHost) {
    clearChildren(grantsHost);
    const grants = appState.grants || [];
    if (grants.length === 0) {
      grantsHost.appendChild(el("div", "empty-hint", t("grantsEmpty")));
    } else {
      for (const g of grants) {
        const item = el("div", "list-item");
        const main = el("div", "list-item__main");
        const who = memberNameMap.get(g.accountBlindId) || (t("blindPrefix") + shortHex(g.accountBlindId));
        main.appendChild(
          el(
            "strong",
            "",
            who + " · +" + formatPctFromPpm(g.extraPpm) + t("grantOnBucket") + g.bucketId
          )
        );
        let reasonText = t("grantWindowResetPrefix") + formatRelativeMs(g.windowResetAtMs);
        if (vaultState.unlocked && vaultState.familyId === familyId && g.e2eeReasonBlob) {
          const decNote = await decryptE2eeObject(
            vaultState.kE2ee,
            AAD_BUILDERS.grantNote(familyId, g.grantId, g.accountBlindId, g.windowResetAtMs),
            g.e2eeReasonBlob
          );
          if (decNote && decNote.reason) {
            reasonText = "“" + decNote.reason + "” · " + reasonText;
          }
        } else if (g.e2eeReasonBlob) {
          reasonText = t("grantNoteLocked") + " · " + reasonText;
        }
        main.appendChild(el("span", "muted-small", reasonText));
        item.appendChild(main);

        const actions = el("div", "btn-row");
        if (g.status === "pending") {
          const approveBtn = el("button", "btn btn--primary btn--sm", t("btnApproveGrant"));
          approveBtn.type = "button";
          approveBtn.addEventListener("click", () => handleGrantDecision(g.grantId, "approved"));
          const rejectBtn = el("button", "btn btn--danger btn--sm", t("btnRejectGrant"));
          rejectBtn.type = "button";
          rejectBtn.addEventListener("click", () => handleGrantDecision(g.grantId, "rejected"));
          actions.appendChild(approveBtn);
          actions.appendChild(rejectBtn);
        } else {
          const statusLabel =
            g.status === "approved"
              ? t("grantStatusApproved")
              : g.status === "rejected"
                ? t("grantStatusRejected")
                : t("grantStatusPending");
          actions.appendChild(
            el(
              "span",
              g.status === "approved" ? "pill pill--ok" : "pill pill--danger",
              statusLabel
            )
          );
        }
        item.appendChild(actions);
        grantsHost.appendChild(item);
      }
    }
  }

  // 4. Render "6-Choose-N" Members Table & Devices
  const tbody = document.getElementById("members-tbody");
  if (tbody) {
    clearChildren(tbody);
    for (const m of members) {
      const tr = el("tr");
      const tdWho = el("td");
      tdWho.appendChild(el("strong", "", memberNameMap.get(m.accountBlindId) || shortHex(m.accountBlindId)));
      tdWho.appendChild(el("div", "muted-small mono-code", shortHex(m.accountBlindId)));
      tr.appendChild(tdWho);

      const tdRole = el("td");
      const roleText = m.role === "admin" ? t("roleAdmin") : t("roleMember");
      const polText = m.accessPolicy === "authorized" ? t("policyAuthorized") : t("policyRestricted");
      tdRole.appendChild(
        el(
          "span",
          m.accessPolicy === "authorized" ? "pill pill--ok" : "pill pill--danger",
          roleText + " · " + polText
        )
      );
      tr.appendChild(tdRole);

      const tdPol = el("td");
      if (m.accessPolicy === "restricted") {
        tdPol.textContent = t("restrictedGuardText");
      } else if (m.policies && m.policies.length > 0) {
        const p = m.policies[0];
        tdPol.textContent =
          p.bucketId +
          ": " +
          t("floorLabel") +
          formatPctFromPpm(p.allocatedPpm) +
          t("burstLabel") +
          formatPctFromPpm(p.burstMaxPpm);
      } else {
        tdPol.textContent = t("defaultFloorBurstText");
      }
      tr.appendChild(tdPol);

      const tdUsage = el("td");
      tdUsage.textContent =
        formatUsdFromMicro(m.todayUsage?.costMicroUsd || 0) +
        " · " +
        (m.todayUsage?.stepsCount || 0) +
        t("stepsUnit");
      tr.appendChild(tdUsage);

      const tdAct = el("td");
      const btnRow = el("div", "btn-row");
      const preset25Btn = el("button", "btn btn--ghost btn--sm", t("btnPreset25"));
      preset25Btn.type = "button";
      preset25Btn.addEventListener("click", () =>
        handleQuickPolicyTune(m.accountBlindId, "authorized", 250_000, 500_000)
      );
      const restrictBtn = el("button", "btn btn--danger btn--sm", t("btnRestrictZero"));
      restrictBtn.type = "button";
      restrictBtn.addEventListener("click", () =>
        handleQuickPolicyTune(m.accountBlindId, "restricted", 0, 0)
      );
      btnRow.appendChild(preset25Btn);
      btnRow.appendChild(restrictBtn);
      tdAct.appendChild(btnRow);
      tr.appendChild(tdAct);

      tbody.appendChild(tr);
    }
  }

  const devicesHost = document.getElementById("devices-list");
  if (devicesHost) {
    clearChildren(devicesHost);
    if (devices.length === 0) {
      devicesHost.appendChild(el("div", "empty-hint", t("devicesEmpty")));
    } else {
      for (const d of devices) {
        const chip = el("div", "device-chip");
        let label = t("devicePrefix") + d.deviceId.slice(0, 8);
        if (vaultState.unlocked && vaultState.familyId === familyId && d.e2eeDeviceLabel) {
          const decDev = await decryptE2eeObject(
            vaultState.kE2ee,
            AAD_BUILDERS.deviceLabel(familyId, d.deviceId),
            d.e2eeDeviceLabel
          );
          if (decDev && decDev.label) label = decDev.label;
        }
        chip.appendChild(el("strong", "", label));
        chip.appendChild(
          el(
            "span",
            d.status === "active" ? "pill pill--ok" : "pill pill--danger",
            d.status === "active" ? t("deviceStatusActive") : t("deviceStatusRevoked")
          )
        );
        devicesHost.appendChild(chip);
      }
    }
  }

  // 5. Render 30-Day Daily Rollup SVG Bar Chart, E2EE Model Breakdown & Paginated Events
  renderTrendsSvgChart();
  await renderModelBreakdown(familyId, memberNameMap);
  await renderEventsTable(familyId, memberNameMap);
}

function renderTrendsSvgChart() {
  const host = document.getElementById("trends-chart-host");
  const totalPill = document.getElementById("trends-total-pill");
  if (!host) return;
  clearChildren(host);

  const series = appState.trends?.dailySeries || [];
  if (series.length === 0) {
    host.appendChild(el("div", "empty-hint", t("trendsEmpty")));
    if (totalPill) totalPill.textContent = "$0.00 · 0" + t("stepsUnit");
    return;
  }

  let totalCost = 0;
  let totalSteps = 0;
  let maxDayCost = 1;
  for (const d of series) {
    totalCost += d.costMicroUsd;
    totalSteps += d.stepsCount;
    if (d.costMicroUsd > maxDayCost) maxDayCost = d.costMicroUsd;
  }
  if (totalPill) {
    totalPill.textContent = formatUsdFromMicro(totalCost) + " · " + totalSteps + t("stepsUnit");
  }

  const width = 560;
  const height = 195;
  const padBottom = 26;
  const chartH = height - padBottom - 12;
  const svg = svgEl("svg", {
    viewBox: "0 0 " + width + " " + height,
    width: "100%",
    height: height,
    role: "img",
    "aria-label": t("trendsAria"),
  });

  const barSlot = width / Math.max(1, series.length);
  const barW = Math.max(6, Math.min(26, barSlot - 6));

  series.forEach((day, idx) => {
    const ratio = Math.max(0.02, day.costMicroUsd / maxDayCost);
    const h = Math.round(chartH * ratio);
    const x = Math.round(idx * barSlot + (barSlot - barW) / 2);
    const y = chartH - h + 8;
    const rect = svgEl("rect", {
      x,
      y,
      width: barW,
      height: h,
      rx: 4,
      fill: "#38bdf8",
    });
    const title = svgEl("title");
    title.textContent =
      day.dayKey + ": " + formatUsdFromMicro(day.costMicroUsd) + " (" + day.stepsCount + t("stepsUnit") + ")";
    rect.appendChild(title);
    svg.appendChild(rect);

    if (idx === 0 || idx === series.length - 1 || idx % Math.ceil(series.length / 5) === 0) {
      const lbl = svgEl("text", {
        x: x + barW / 2,
        y: height - 6,
        "text-anchor": "middle",
        fill: "currentColor",
        "font-size": "10",
      });
      lbl.textContent = day.dayKey.slice(5);
      svg.appendChild(lbl);
    }
  });

  host.appendChild(svg);
}

async function renderModelBreakdown(familyId, memberNameMap) {
  const host = document.getElementById("models-breakdown-host");
  if (!host) return;
  clearChildren(host);

  const modelTotals = new Map();
  const rollups = appState.trends?.rollups || [];
  if (vaultState.unlocked && vaultState.familyId === familyId) {
    for (const r of rollups) {
      if (!r.e2eeModelBreakdown) continue;
      const decObj = await decryptE2eeObject(
        vaultState.kE2ee,
        AAD_BUILDERS.rollupDetail(familyId, r.accountBlindId, r.bucketId, r.dayKey),
        r.e2eeModelBreakdown
      );
      if (decObj && decObj.models && typeof decObj.models === "object") {
        for (const [modelName, micro] of Object.entries(decObj.models)) {
          modelTotals.set(modelName, (modelTotals.get(modelName) || 0) + Number(micro || 0));
        }
      }
    }
  }

  if (modelTotals.size > 0) {
    for (const [model, micro] of Array.from(modelTotals.entries()).sort((a, b) => b[1] - a[1])) {
      const row = el("div", "list-item");
      row.appendChild(el("strong", "mono-code", model));
      row.appendChild(el("span", "pill pill--ok", formatUsdFromMicro(micro)));
      host.appendChild(row);
    }
  } else if (!vaultState.unlocked) {
    host.appendChild(el("div", "empty-hint", t("modelsLockedHint")));
  }

  const rankings = appState.trends?.memberRankings || [];
  for (const rk of rankings.slice(0, 6)) {
    const row = el("div", "list-item");
    const who = memberNameMap.get(rk.accountBlindId) || (t("blindPrefix") + shortHex(rk.accountBlindId));
    row.appendChild(el("span", "", who + t("member30dSuffix")));
    row.appendChild(
      el("span", "pill pill--muted", formatUsdFromMicro(rk.costMicroUsd) + " · " + rk.stepsCount + t("stepsUnit"))
    );
    host.appendChild(row);
  }
}

async function renderEventsTable(familyId, memberNameMap) {
  const tbody = document.getElementById("events-tbody");
  if (!tbody) return;
  clearChildren(tbody);

  if (!appState.eventsLoaded) {
    const tr = el("tr");
    const td = el("td", "empty-hint", t("eventsEmpty"));
    td.colSpan = 5;
    tr.appendChild(td);
    tbody.appendChild(tr);
    return;
  }

  const events = appState.events || [];
  if (events.length === 0) {
    const tr = el("tr");
    const td = el("td", "empty-hint", t("eventsNoneRecorded"));
    td.colSpan = 5;
    tr.appendChild(td);
    tbody.appendChild(tr);
    return;
  }

  for (const ev of events) {
    const tr = el("tr");
    const isoMinute = new Date(ev.occurredMinuteMs).toISOString().slice(0, 16).replace("T", " ") + " UTC";
    tr.appendChild(el("td", "mono-code", isoMinute));
    tr.appendChild(el("td", "", memberNameMap.get(ev.accountBlindId) || (t("blindPrefix") + shortHex(ev.accountBlindId))));
    tr.appendChild(el("td", "mono-code", ev.bucketId));
    tr.appendChild(el("td", "", formatCompactTokens(ev.totalTokens) + " · " + formatUsdFromMicro(ev.costMicroUsd)));

    const tdDet = el("td");
    const priceTag = ev.pricingStatus === "provisional_priced" ? t("pricingProvisional") : t("pricingPriced");
    let detailStr = priceTag;
    if (ev.e2eeDetailBlob) {
      if (vaultState.unlocked && vaultState.familyId === familyId) {
        const decEv = await decryptE2eeObject(
          vaultState.kE2ee,
          AAD_BUILDERS.eventDetail(familyId, ev.accountBlindId, ev.eventId, ev.occurredMinuteMs),
          ev.e2eeDetailBlob
        );
        if (decEv && decEv.model) {
          detailStr = decEv.model + " (" + priceTag + ")";
        }
      } else {
        detailStr = priceTag + " · " + t("eventBlobLocked");
      }
    }
    tdDet.textContent = detailStr;
    tr.appendChild(tdDet);
    tbody.appendChild(tr);
  }
}

// ----------------------------------------------------------------------------
// Interactive Action Handlers
// ----------------------------------------------------------------------------
async function loadLiveDashboard() {
  if (appState.isDemo) {
    appState.needsAdminAuth = false;
    await buildOfflineDemoDataset();
    await renderAll();
    return;
  }

  try {
    const summary = await apiFetch("/api/v1/dashboard/summary");
    appState.needsAdminAuth = false;
    if (summary.needsBootstrap) {
      appState.needsBootstrap = true;
      appState.summary = null;
      const famInput = document.getElementById("input-family-id");
      if (famInput && !famInput.value) {
        famInput.value = crypto.randomUUID();
      }
      const passInput = document.getElementById("input-passkey");
      if (passInput && !passInput.value) {
        passInput.value = generateFamilyPasskey();
        passInput.type = "text";
      }
      await renderAll();
      return;
    }

    appState.needsBootstrap = false;
    appState.summary = summary;
    const [trends, membersData, grantsRes] = await Promise.all([
      apiFetch("/api/v1/dashboard/trends"),
      apiFetch("/api/v1/dashboard/members"),
      apiFetch("/api/v1/dashboard/grants"),
    ]);
    appState.trends = trends;
    appState.membersData = membersData;
    appState.grants = grantsRes.grants || [];
    await renderAll();
  } catch (err) {
    if (
      err.status === 401 ||
      err.errorCode === "missing_access_jwt" ||
      err.errorCode === "admin_token_required" ||
      err.errorCode === "invalid_admin_token"
    ) {
      appState.needsAdminAuth = true;
      appState.needsBootstrap = false;
      appState.summary = null;
      if (err.errorCode === "invalid_admin_token") {
        writeSessionAdminToken("");
        showBanner(t("msgInvalidAdminToken"), "danger");
      } else {
        showBanner(t("msgEnterAdminToken"), "warn");
      }
      await renderAll();
      return;
    }
    showBanner(t("msgApiStatusPrefix") + err.message + t("msgApiStatusTip"), "warn");
    await renderAll();
  }
}

async function handleGrantDecision(grantId, decision) {
  if (appState.isDemo) {
    const g = appState.grants.find((x) => x.grantId === grantId);
    if (g) g.status = decision;
    if (appState.summary?.family) appState.summary.family.policyRevision += 1;
    showBanner(t("msgGrantDemoOk"), "ok");
    await renderAll();
    return;
  }
  try {
    await apiFetch("/api/v1/dashboard/grants", {
      method: "POST",
      body: JSON.stringify({ op: "decide", grantId, decision }),
    });
    showBanner(t("msgGrantLiveOk"), "ok");
    await loadLiveDashboard();
  } catch (err) {
    showBanner(t("msgGrantFail") + err.message, "danger");
  }
}

async function handleQuickPolicyTune(accountBlindId, accessPolicy, allocatedPpm, burstMaxPpm) {
  if (appState.isDemo) {
    const m = appState.membersData?.members?.find((x) => x.accountBlindId === accountBlindId);
    if (m) {
      m.accessPolicy = accessPolicy;
      m.policies = [{ bucketId: "3p-5h", allocatedPpm, burstMaxPpm, elasticFreezeFloorPpm: 200_000, hardBlockEnabled: true }];
    }
    showBanner(t("msgPolicyDemoOk"), "ok");
    await renderAll();
    return;
  }
  try {
    await apiFetch("/api/v1/dashboard/members", {
      method: "POST",
      body: JSON.stringify({ accountBlindId, accessPolicy }),
    });
    await apiFetch("/api/v1/dashboard/policies", {
      method: "POST",
      body: JSON.stringify({
        policies: [
          {
            accountBlindId,
            bucketId: "3p-5h",
            allocatedPpm,
            burstMaxPpm,
            elasticFreezeFloorPpm: 200_000,
            hardBlockEnabled: true,
          },
        ],
      }),
    });
    showBanner(t("msgPolicyLiveOk"), "ok");
    await loadLiveDashboard();
  } catch (err) {
    showBanner(t("msgPolicyFail") + err.message, "danger");
  }
}

async function handleToggleLocale() {
  appState.locale = appState.locale === "zh-CN" ? "en" : "zh-CN";
  persistLocale(appState.locale);
  if (appState.isDemo) {
    await buildOfflineDemoDataset();
  }
  const statusBanner = document.getElementById("status-banner");
  if (statusBanner && !statusBanner.classList.contains("is-hidden") && appState.needsAdminAuth) {
    showBanner(t("msgEnterAdminToken"), "warn");
  }
  await renderAll();
}

function wireEvents() {
  document.getElementById("btn-toggle-lang")?.addEventListener("click", () => {
    handleToggleLocale();
  });

  document.getElementById("btn-toggle-theme")?.addEventListener("click", () => {
    const html = document.documentElement;
    html.dataset.theme = html.dataset.theme === "light" ? "dark" : "light";
  });

  document.getElementById("btn-toggle-demo")?.addEventListener("click", async () => {
    appState.isDemo = !appState.isDemo;
    appState.eventsLoaded = false;
    await loadLiveDashboard();
  });

  document.getElementById("btn-auth-open-demo")?.addEventListener("click", async () => {
    appState.isDemo = true;
    await loadLiveDashboard();
  });

  document.getElementById("btn-toggle-admin-token-vis")?.addEventListener("click", (e) => {
    const input = document.getElementById("input-admin-token");
    if (!input) return;
    input.type = input.type === "password" ? "text" : "password";
    e.currentTarget.textContent = input.type === "password" ? t("btnShow") : t("btnHide");
  });

  document.getElementById("form-admin-token")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const tok = document.getElementById("input-admin-token")?.value?.trim() || "";
    if (tok.length < 24) {
      showBanner(t("msgTokenTooShort"), "warn");
      return;
    }
    writeSessionAdminToken(tok);
    const input = document.getElementById("input-admin-token");
    if (input) input.value = "";
    appState.isDemo = false;
    showBanner(t("msgTokenSaved"), "ok");
    await loadLiveDashboard();
  });

  document.getElementById("btn-clear-admin-token")?.addEventListener("click", async () => {
    writeSessionAdminToken("");
    showBanner(t("msgTokenCleared"), "ok");
    await loadLiveDashboard();
  });

  document.getElementById("btn-refresh")?.addEventListener("click", () => {
    loadLiveDashboard();
  });

  document.getElementById("btn-toggle-passkey-vis")?.addEventListener("click", (e) => {
    const input = document.getElementById("input-passkey");
    if (!input) return;
    input.type = input.type === "password" ? "text" : "password";
    e.currentTarget.textContent = input.type === "password" ? t("btnShow") : t("btnHide");
  });

  document.getElementById("btn-generate-passkey")?.addEventListener("click", () => {
    const passInput = document.getElementById("input-passkey");
    const famInput = document.getElementById("input-family-id");
    if (famInput && !famInput.value) famInput.value = crypto.randomUUID();
    if (passInput) {
      passInput.value = generateFamilyPasskey();
      passInput.type = "text";
    }
    const visBtn = document.getElementById("btn-toggle-passkey-vis");
    if (visBtn) visBtn.textContent = t("btnHide");
    showBanner(t("msgPasskeyGenerated"), "ok");
  });

  document.getElementById("btn-lock-vault")?.addEventListener("click", async () => {
    vaultState = { unlocked: false, familyId: "", kBlind: null, kE2ee: null, kSess: null };
    const passInput = document.getElementById("input-passkey");
    if (passInput) passInput.value = "";
    showBanner(t("msgVaultLocked"), "ok");
    await renderAll();
  });

  document.getElementById("form-unlock-vault")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const familyId = document.getElementById("input-family-id")?.value?.trim() || "";
    const passkey = document.getElementById("input-passkey")?.value?.trim() || "";
    if (!familyId || !passkey) {
      showBanner(t("msgNeedIdAndPasskey"), "warn");
      return;
    }
    const keys = await deriveFamilyKeys(passkey, familyId, 600000);
    vaultState = { unlocked: true, familyId: familyId.toLowerCase(), ...keys };
    showBanner(t("msgVaultUnlocked"), "ok");
    await renderAll();
  });

  document.getElementById("form-bootstrap")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    let familyId = document.getElementById("input-family-id")?.value?.trim() || "";
    let passkey = document.getElementById("input-passkey")?.value?.trim() || "";
    if (!familyId) familyId = crypto.randomUUID();
    if (!passkey) passkey = generateFamilyPasskey();

    const adminEmail = document.getElementById("boot-admin-email")?.value?.trim() || "";
    const nickname = document.getElementById("boot-admin-nickname")?.value?.trim() || "Admin";
    const privacyMode = document.getElementById("boot-privacy-mode")?.value || "e2ee_strict";

    const keys = await deriveFamilyKeys(passkey, familyId, 600000);
    vaultState = { unlocked: true, familyId: familyId.toLowerCase(), ...keys };

    const adminAccountBlindId = await computeAccountBlindId(keys.kBlind, adminEmail);
    const e2eeProfileBlob = await encryptE2eeObject(
      keys.kE2ee,
      AAD_BUILDERS.memberProfile(familyId, adminAccountBlindId),
      { nickname }
    );

    try {
      await apiFetch("/api/v1/dashboard/bootstrap", {
        method: "POST",
        body: JSON.stringify({
          familyId,
          adminAccountBlindId,
          privacyMode,
          e2eeProfileBlob,
        }),
      });
      showBanner(t("msgBootstrapOk"), "ok");
      await loadLiveDashboard();
    } catch (err) {
      showBanner(t("msgBootstrapFail") + err.message, "danger");
    }
  });

  document.getElementById("btn-issue-enroll")?.addEventListener("click", async () => {
    const outBox = document.getElementById("enroll-output");
    const codeEl = document.getElementById("enroll-code-text");
    const expEl = document.getElementById("enroll-expiry-text");
    if (appState.isDemo) {
      const bytes = new Uint8Array(32);
      crypto.getRandomValues(bytes);
      const demoCode = "agy-enroll-v1-" + bytesToBase64Url(bytes);
      if (codeEl) codeEl.textContent = demoCode;
      if (expEl) expEl.textContent = t("enrollDemoExpiry");
      outBox?.classList.remove("is-hidden");
      return;
    }
    try {
      const res = await apiFetch("/api/v1/dashboard/enroll-code", {
        method: "POST",
        body: JSON.stringify({}),
      });
      if (codeEl) codeEl.textContent = res.enrollmentCode;
      if (expEl) {
        expEl.textContent =
          t("enrollLiveExpiryPrefix") + formatRelativeMs(res.expiresAtMs) + t("enrollLiveExpirySuffix");
      }
      outBox?.classList.remove("is-hidden");
    } catch (err) {
      showBanner(t("msgEnrollFail") + err.message, "danger");
    }
  });

  document.getElementById("btn-copy-enroll")?.addEventListener("click", async () => {
    const text = document.getElementById("enroll-code-text")?.textContent || "";
    if (text && navigator.clipboard) {
      await navigator.clipboard.writeText(text);
      showBanner(t("msgEnrollCopied"), "ok");
    }
  });

  document.getElementById("btn-open-grant-form")?.addEventListener("click", () => {
    document.getElementById("form-request-grant")?.classList.toggle("is-hidden");
  });

  document.getElementById("form-request-grant")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const accountBlindId = document.getElementById("grant-blind-id")?.value?.trim() || "";
    const bucketId = document.getElementById("grant-bucket-id")?.value?.trim() || "3p-5h";
    const windowResetAtMs = Number(document.getElementById("grant-reset-ms")?.value || 0);
    const extraPct = Number(document.getElementById("grant-extra-pct")?.value || 15);
    const noteText = document.getElementById("grant-reason-note")?.value?.trim() || "";
    const extraPpm = Math.min(1_000_000, Math.max(10_000, Math.round(extraPct * 10_000)));
    const grantId = crypto.randomUUID();
    const familyId = appState.summary?.family?.familyId || vaultState.familyId;

    let e2eeReasonBlob;
    if (noteText && vaultState.unlocked && vaultState.familyId === familyId) {
      e2eeReasonBlob = await encryptE2eeObject(
        vaultState.kE2ee,
        AAD_BUILDERS.grantNote(familyId, grantId, accountBlindId, windowResetAtMs),
        { reason: noteText }
      );
    }

    if (appState.isDemo) {
      appState.grants.unshift({
        grantId,
        accountBlindId,
        bucketId,
        windowResetAtMs,
        extraPpm,
        status: "pending",
        e2eeReasonBlob,
        createdAtMs: Date.now(),
      });
      document.getElementById("form-request-grant")?.classList.add("is-hidden");
      await renderAll();
      return;
    }

    try {
      await apiFetch("/api/v1/dashboard/grants", {
        method: "POST",
        body: JSON.stringify({
          op: "request",
          grantId,
          accountBlindId,
          bucketId,
          windowResetAtMs,
          extraPpm,
          ...(e2eeReasonBlob ? { e2eeReasonBlob } : {}),
        }),
      });
      document.getElementById("form-request-grant")?.classList.add("is-hidden");
      await loadLiveDashboard();
    } catch (err) {
      showBanner(t("msgGrantFail") + err.message, "danger");
    }
  });

  document.getElementById("btn-toggle-add-member")?.addEventListener("click", () => {
    document.getElementById("form-add-member")?.classList.toggle("is-hidden");
  });

  document.getElementById("member-email-local")?.addEventListener("input", async (e) => {
    const email = e.currentTarget.value.trim();
    const blindInput = document.getElementById("member-blind-id");
    if (email && vaultState.unlocked && blindInput) {
      blindInput.value = await computeAccountBlindId(vaultState.kBlind, email);
    }
  });

  document.getElementById("form-add-member")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = document.getElementById("member-email-local")?.value?.trim() || "";
    let accountBlindId = document.getElementById("member-blind-id")?.value?.trim() || "";
    if (!accountBlindId && email && vaultState.unlocked) {
      accountBlindId = await computeAccountBlindId(vaultState.kBlind, email);
    }
    if (!/^[0-9a-f]{64}$/.test(accountBlindId)) {
      showBanner(t("msgNeedValidBlindId"), "warn");
      return;
    }
    const nickname = document.getElementById("member-nickname")?.value?.trim() || "";
    const accessPolicy = document.getElementById("member-access-policy")?.value || "authorized";
    const role = document.getElementById("member-role")?.value || "member";
    const allocPct = Number(document.getElementById("member-alloc-pct")?.value || 25);
    const burstPct = Number(document.getElementById("member-burst-pct")?.value || 50);
    const allocatedPpm = accessPolicy === "restricted" ? 0 : Math.round(allocPct * 10_000);
    const burstMaxPpm = accessPolicy === "restricted" ? 0 : Math.round(burstPct * 10_000);
    const familyId = appState.summary?.family?.familyId || vaultState.familyId;

    let e2eeProfileBlob;
    if (nickname && vaultState.unlocked && vaultState.familyId === familyId) {
      e2eeProfileBlob = await encryptE2eeObject(
        vaultState.kE2ee,
        AAD_BUILDERS.memberProfile(familyId, accountBlindId),
        { nickname }
      );
    }

    if (appState.isDemo) {
      appState.membersData.members.push({
        accountBlindId,
        role,
        accessPolicy,
        hasWebLogin: false,
        e2eeProfileBlob,
        policies: [{ bucketId: "3p-5h", allocatedPpm, burstMaxPpm, elasticFreezeFloorPpm: 200_000, hardBlockEnabled: true }],
        todayUsage: { stepsCount: 0, totalTokens: 0, costMicroUsd: 0 },
      });
      document.getElementById("form-add-member")?.classList.add("is-hidden");
      await renderAll();
      return;
    }

    try {
      await apiFetch("/api/v1/dashboard/members", {
        method: "POST",
        body: JSON.stringify({
          accountBlindId,
          role,
          accessPolicy,
          ...(e2eeProfileBlob ? { e2eeProfileBlob } : {}),
        }),
      });
      await apiFetch("/api/v1/dashboard/policies", {
        method: "POST",
        body: JSON.stringify({
          policies: [
            {
              accountBlindId,
              bucketId: "3p-5h",
              allocatedPpm,
              burstMaxPpm,
              elasticFreezeFloorPpm: 200_000,
              hardBlockEnabled: true,
            },
          ],
        }),
      });
      document.getElementById("form-add-member")?.classList.add("is-hidden");
      await loadLiveDashboard();
    } catch (err) {
      showBanner(t("msgMemberFail") + err.message, "danger");
    }
  });

  document.getElementById("btn-load-events")?.addEventListener("click", async () => {
    if (appState.isDemo) {
      appState.eventsLoaded = true;
      await renderAll();
      return;
    }
    try {
      const res = await apiFetch("/api/v1/dashboard/events?limit=25");
      appState.eventsLoaded = true;
      appState.events = res.events || [];
      await renderAll();
    } catch (err) {
      showBanner(t("msgEventsFail") + err.message, "danger");
    }
  });
}

if (typeof document !== "undefined") {
  applyStaticI18nToDom();
  wireEvents();
  loadLiveDashboard();
}
`;
