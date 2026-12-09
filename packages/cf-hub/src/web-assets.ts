/**
 * Externalized zero-inline Web SPA assets served from `DASHBOARD_HOST`:
 *   - `/` -> `DASHBOARD_HTML` (byte-identical to `packages/cf-hub/web/index.html`, Simplified Chinese `zh-CN` default)
 *   - `/app.css` -> `DASHBOARD_CSS` (Direction 1 · Slate Instrument design system, dark default + light theme)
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
  <link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect x='4' y='4' width='56' height='56' rx='14' fill='%2313161C' stroke='%23525D70' stroke-width='2'/%3E%3Ccircle cx='32' cy='32' r='18' fill='none' stroke='%232DD4BF' stroke-width='4.5' stroke-linecap='round' stroke-dasharray='76 37' transform='rotate(-120 32 32)'/%3E%3Ccircle cx='32' cy='32' r='11' fill='none' stroke='%23CBD5E1' stroke-width='3.5' stroke-linecap='round' stroke-dasharray='46 23' transform='rotate(45 32 32)'/%3E%3Ccircle cx='32' cy='32' r='3.5' fill='%232DD4BF'/%3E%3C/svg%3E" />
  <link rel="stylesheet" href="/app.css" />
  <script type="module" src="/app.js"></script>
</head>
<body>
  <div class="app-shell">
    <!-- Fixed 236px Instrument Navigation Rail -->
    <aside class="app-rail" aria-label="主导航" data-i18n-aria-label="navAria">
      <div class="rail-top">
        <div class="rail-brand">
          <img class="rail-emblem" src="data:image/jpeg;base64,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" width="32" height="32" alt="家庭配额控制徽标" />
          <div class="rail-brand__text">
            <span class="rail-brand__title" data-i18n="brandTitle">家庭配额控制</span>
            <span class="rail-brand__sub" data-i18n="brandSubtitle">精密配额仪表台</span>
          </div>
        </div>
        <nav class="rail-nav" id="rail-nav" aria-label="控制台分区" data-i18n-aria-label="navSectionsAria">
          <a class="rail-nav__link is-active" href="#sec-overview" data-nav="sec-overview">
            <span class="rail-nav__left">
              <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="8" height="8" rx="1.5" /><rect x="13" y="3" width="8" height="5" rx="1.5" /><rect x="13" y="10" width="8" height="11" rx="1.5" /><rect x="3" y="13" width="8" height="8" rx="1.5" /></svg>
              <span data-i18n="navOverview">实时总览</span>
            </span>
          </a>
          <a class="rail-nav__link" href="#sec-seats" data-nav="sec-seats">
            <span class="rail-nav__left">
              <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></svg>
              <span data-i18n="navSeats">家庭席位</span>
            </span>
            <span id="rail-seats-count" class="rail-count mono">0</span>
          </a>
          <a class="rail-nav__link" href="#sec-votes" data-nav="sec-votes">
            <span class="rail-nav__left">
              <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 11l3 3L22 4" /><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" /></svg>
              <span data-i18n="navVotes">民主投票</span>
            </span>
            <span id="rail-vote-count" class="rail-count rail-count--alert mono is-hidden">0</span>
          </a>
          <a class="rail-nav__link" href="#sec-chat" data-nav="sec-chat">
            <span class="rail-nav__left">
              <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></svg>
              <span data-i18n="navChat">加密群聊</span>
            </span>
          </a>
          <a class="rail-nav__link" href="#sec-owner" data-nav="sec-owner">
            <span class="rail-nav__left">
              <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3v18h18" /><path d="M7 15l4-4 4 2 5-6" /></svg>
              <span data-i18n="navOwner">主号洞察</span>
            </span>
          </a>
          <a class="rail-nav__link" href="#sec-keyring" id="nav-link-keyring" data-nav="sec-keyring">
            <span class="rail-nav__left">
              <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4" /></svg>
              <span data-i18n="navKeyring">密钥箱设置</span>
            </span>
          </a>
        </nav>
      </div>

      <div class="rail-bottom">
        <div class="rail-policy">
          <span data-i18n="railPolicyLine1">不含 Flow 积分</span>
          <span data-i18n="railPolicyLine2">仅护栏提醒 · 不自动降档</span>
        </div>
        <button id="btn-toggle-keyring-rail" type="button" class="rail-vault-btn" data-i18n-aria-label="navKeyring" aria-label="密钥箱设置">
          <span id="vault-badge" class="pill pill--warn">未解锁密钥箱（密文视图）</span>
        </button>
      </div>
    </aside>

    <!-- Main Right Workspace -->
    <div class="app-main">
      <!-- Sticky 54px Top Telemetry Strip -->
      <header class="telemetry-bar">
        <div class="telemetry-bar__left">
          <span class="host-chip">
            <svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></svg>
            <span id="telemetry-host" class="mono">agy.example.com</span>
          </span>
          <span class="v-sep" aria-hidden="true"></span>
          <span id="mode-badge" class="pill pill--muted">连接中…</span>
        </div>
        <div class="telemetry-bar__right">
          <button id="btn-privacy-blur" type="button" class="btn btn--ghost btn--sm" aria-pressed="false">
            <svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" /><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" /><line x1="1" y1="1" x2="23" y2="23" /></svg>
            <span class="btn__label" data-i18n="btnPrivacyBlur">防窥模糊</span>
          </button>
          <button id="btn-toggle-demo" type="button" class="btn btn--ghost btn--sm">
            <svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="5 3 19 12 5 21 5 3" /></svg>
            <span class="btn__label" data-i18n="btnDemoPreview">离线演示</span>
          </button>
          <button id="btn-toggle-lang" type="button" class="btn btn--secondary btn--sm" aria-label="切换语言 / Switch Language">中文 / EN</button>
          <button id="btn-toggle-theme" type="button" class="btn btn--ghost btn--sm" data-i18n-aria-label="btnThemeAria" aria-label="切换亮色或暗色主题">
            <svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 2v2" /><path d="M12 20v2" /><path d="M4.93 4.93l1.41 1.41" /><path d="M17.66 17.66l1.41 1.41" /><path d="M2 12h2" /><path d="M20 12h2" /><path d="M6.34 17.66l-1.41 1.41" /><path d="M19.07 4.93l-1.41 1.41" /></svg>
            <span class="btn__label" data-i18n="btnTheme">主题</span>
          </button>
          <button id="btn-clear-admin-token" type="button" class="btn btn--ghost btn--sm is-hidden" data-i18n="btnSignOutToken">退出登录</button>
          <button id="btn-refresh" type="button" class="btn btn--secondary btn--sm">
            <svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="23 4 23 10 17 10" /><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" /></svg>
            <span class="btn__label" data-i18n="btnRefresh">刷新</span>
          </button>
        </div>
      </header>

      <main class="canvas">
        <section id="status-banner" class="banner is-hidden" role="status" aria-live="polite"></section>

        <section id="drift-banner" class="banner banner--danger is-hidden" role="alert">
          <svg class="icon banner__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" /><line x1="12" y1="9" x2="12" y2="13" /><line x1="12" y1="17" x2="12.01" y2="17" /></svg>
          <div class="banner__body">
            <strong data-i18n="driftTitle">反拼车账实差额 / 幽灵掉额告警：</strong>
            <span id="drift-banner-detail" data-i18n="driftDesc">检测到 Antigravity 官方总剩余额度下降幅度明显大于已装插件成员回传的消耗总和，可能存在拼车其他成员或未装插件设备正在消耗额度。</span>
          </div>
        </section>

        <!-- Centered Dual-Key Zero-Knowledge Auth Console -->
        <section id="admin-auth-card" class="auth-card is-hidden" aria-labelledby="admin-auth-heading">
          <div class="auth-card__head">
            <img class="auth-emblem" src="data:image/jpeg;base64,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" width="44" height="44" alt="家庭配额控制徽标" />
            <div class="auth-card__titles">
              <h2 id="admin-auth-heading" class="auth-card__title" data-i18n="adminAuthTitle">零知识双密钥加密解锁</h2>
              <p class="auth-card__sub" data-i18n="adminAuthSub">家庭共享密钥 · 主号管理员密钥 · 部署令牌</p>
            </div>
          </div>

          <p class="panel__desc" data-i18n="adminAuthDesc">明文密钥仅留在浏览器内存参与本地 PBKDF2-600k 派生，绝不上传服务端。成员输入家庭共享密钥可实时查看各席位整体用量（不可见模型与使用时间）；主号输入管理员主密钥可额外解密各账号模型分布。</p>

          <div class="kdf-grid">
            <div class="kdf-cell">
              <span class="kdf-cell__k" data-i18n="kdfLabelAlgo">本地密钥派生</span>
              <span class="kdf-cell__v mono">PBKDF2-SHA256 · 600,000</span>
            </div>
            <div class="kdf-cell">
              <span class="kdf-cell__k" data-i18n="kdfLabelCipher">端到端加密信封</span>
              <span class="kdf-cell__v mono">AES-256-GCM · ECDH P-256</span>
            </div>
          </div>

          <div class="auth-tabs" role="tablist">
            <button id="tab-auth-family" type="button" class="auth-tab is-active" role="tab" aria-selected="true" data-i18n="tabAuthFamily">家庭共享密钥</button>
            <button id="tab-auth-owner" type="button" class="auth-tab" role="tab" aria-selected="false" data-i18n="tabAuthOwner">主号管理员密钥</button>
            <button id="tab-auth-token" type="button" class="auth-tab" role="tab" aria-selected="false" data-i18n="tabAuthToken">部署管理员令牌</button>
          </div>

          <form id="form-family-key-login" class="auth-form" autocomplete="off">
            <label class="field">
              <span class="field__label" data-i18n="familyKeyLoginLabel">家庭共享密钥（同家庭一致 · 仅本地派生）</span>
              <input id="input-login-family-key" type="password" class="input input--mono" data-i18n-placeholder="familyKeyLoginPlaceholder" placeholder="输入 agy-fam-v1-… 家庭共享密钥" autocomplete="off" spellcheck="false" />
            </label>
            <button type="submit" class="btn btn--primary btn--block" data-i18n="btnUnlockFamilyView">解锁成员实时视图</button>
          </form>

          <form id="form-owner-key-login" class="auth-form is-hidden" autocomplete="off">
            <label class="field">
              <span class="field__label" data-i18n="ownerKeyLoginLabel">家庭主号管理员密钥（仅主号持有）</span>
              <input id="input-login-owner-key" type="password" class="input input--mono" data-i18n-placeholder="ownerKeyLoginPlaceholder" placeholder="输入 agy-own-v2-… 主号管理员密钥" autocomplete="off" spellcheck="false" />
            </label>
            <button type="submit" class="btn btn--primary btn--block" data-i18n="btnUnlockOwnerView">解锁主号管理员视图</button>
          </form>

          <form id="form-admin-token" class="auth-form is-hidden" autocomplete="off">
            <label class="field">
              <span class="field__label" data-i18n="adminTokenLabel">控制台管理员令牌 (Break-Glass)</span>
              <div class="input-action-row">
                <input id="input-admin-token" type="password" class="input input--mono" data-i18n-placeholder="adminTokenPlaceholder" placeholder="粘贴高熵 DASHBOARD_ADMIN_TOKEN…" autocomplete="off" spellcheck="false" />
                <button id="btn-toggle-admin-token-vis" type="button" class="btn btn--ghost" data-i18n="btnShow">显示</button>
              </div>
            </label>
            <button type="submit" class="btn btn--primary btn--block" data-i18n="btnUnlockDashboard">解锁控制台</button>
          </form>

          <div class="auth-card__foot">
            <span class="meta-note" data-i18n="authDemoHint">想先浏览精密仪表台与离线交互？</span>
            <button id="btn-auth-open-demo" type="button" class="btn btn--secondary btn--sm" data-i18n="btnOpenDemo">打开离线演示</button>
          </div>
        </section>

        <!-- Initial First-Run Admin Bootstrap Card -->
        <section id="bootstrap-card" class="panel panel--accent is-hidden" aria-labelledby="bootstrap-heading">
          <div class="panel__head">
            <div class="panel__title-wrap">
              <h2 id="bootstrap-heading" class="panel__title" data-i18n="bootTitle">首次自建家庭中心初始化</h2>
              <p class="panel__desc" data-i18n="bootDesc">当前 D1 数据库尚未创建家庭组。请使用浏览器本地派生的盲化 ID 完成零知识家庭组初始化。</p>
            </div>
          </div>
          <div class="panel__body">
            <form id="form-bootstrap" class="grid-form">
              <label class="field">
                <span class="field__label" data-i18n="bootEmailLabel">您的 Antigravity 账号邮箱（仅本地计算盲化哈希，绝不上传）</span>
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
          </div>
        </section>

        <!-- Member Seat Claim Banner (for Family Key members to vote & chat with 1-person-1-vote identity) -->
        <section id="seat-claim-card" class="panel panel--accent is-hidden" aria-labelledby="seat-claim-heading">
          <div class="panel__head">
            <div class="panel__title-wrap">
              <h2 id="seat-claim-heading" class="panel__title" data-i18n="seatClaimTitle">认领您的家庭席位（用于提额民主投票与 6 人群聊）</h2>
              <p class="panel__desc" data-i18n="seatClaimDesc">普通查看家庭实时整体用量无需认领；参与过半同意提额投票或进入 6 人群聊前，请从 Antigravity 插件点击免密直达网站，或在下方选择席位并输入 6 位个人 PIN 码。</p>
            </div>
          </div>
          <div class="panel__body">
            <form id="form-seat-claim" class="grid-form" autocomplete="off">
              <label class="field">
                <span class="field__label" data-i18n="seatClaimSelectLabel">选择您的家庭席位</span>
                <select id="claim-seat-select" class="input"></select>
              </label>
              <label class="field">
                <span class="field__label" data-i18n="seatClaimPinLabel">6 位个人成员 PIN 码</span>
                <input id="claim-seat-pin" type="password" inputmode="numeric" maxlength="6" class="input input--mono" placeholder="••••••" required />
              </label>
              <div class="field field--end">
                <button type="submit" class="btn btn--primary" data-i18n="btnClaimSeat">验证并绑定席位</button>
              </div>
            </form>
          </div>
        </section>

        <!-- Active Dashboard Workspace -->
        <div id="dashboard-workspace" class="workspace">
          <!-- Asymmetric 8:4 Primary Master Instrument Grid -->
          <section id="sec-overview" class="master-grid section-anchor" aria-labelledby="buckets-heading">
            <div class="master-left">
              <!-- Antigravity Dual-Cycle Precision Quota Instruments -->
              <article class="panel">
                <div class="panel__head">
                  <div class="panel__title-wrap">
                    <h1 id="buckets-heading" class="panel__title" data-i18n="bucketsTitle">Antigravity 双周期精密配额仪</h1>
                    <p class="panel__desc" data-i18n="bucketsDesc">仅追踪 Antigravity 额度（不含 Flow 积分），按 6 档多色标尺实时预警，绝不自动降档模型。</p>
                  </div>
                  <span id="policy-rev-pill" class="pill pill--muted mono">策略版本 #1</span>
                </div>
                <div class="panel__body">
                  <div id="bucket-gauges" class="pool-stack"></div>
                  <div class="gauge-footnote">
                    <div class="legend-inline">
                      <span class="legend-item"><span class="swatch swatch--accent"></span><span data-i18n="gaugeLegendRemain">亮色刻度表示剩余可用</span></span>
                      <span class="legend-item"><span class="swatch swatch--used"></span><span data-i18n="gaugeLegendUsed">暗槽刻度表示当前已用</span></span>
                    </div>
                    <span class="meta-note" data-i18n="gaugeScaleCaption">28 格精密光学标尺 · 不自动降档</span>
                  </div>
                </div>
              </article>

              <!-- Anti-Carpool Reconciliation Optical Ruler -->
              <article id="reconciliation-card" class="panel" aria-labelledby="recon-heading">
                <div class="panel__head">
                  <div class="panel__title-wrap">
                    <h2 id="recon-heading" class="panel__title" data-i18n="reconTitle">反拼车账实对账光学标尺</h2>
                    <p class="panel__desc" data-i18n="reconDesc">实时比对官方总消耗与已装插件家庭成员回传消耗之和，若出现偏差或零步数掉额立即标示斜纹告警段。</p>
                  </div>
                  <span id="recon-status-pill" class="pill pill--ok" data-i18n="reconOkPill">账实一致</span>
                </div>
                <div class="panel__body">
                  <div id="recon-bars-host" class="stack-list"></div>
                </div>
              </article>
            </div>

            <div class="master-right">
              <!-- Stacked KPI Numerical Ledger -->
              <article class="panel" aria-label="KPI">
                <div class="kpi-list">
                  <div class="kpi-row">
                    <div class="kpi-row__meta">
                      <span class="kpi-label" data-i18n="kpiTodayCost">当前窗口整体已用</span>
                      <span id="kpi-primary-bucket-hint" class="kpi-hint" data-i18n="bucketShort3p5h">Claude / GPT 5小时</span>
                    </div>
                    <strong id="kpi-today-cost" class="kpi-value mono">0.0%</strong>
                  </div>
                  <div class="kpi-row">
                    <div class="kpi-row__meta">
                      <span class="kpi-label" data-i18n="kpiTodaySteps">插件回传 / 未归因差额</span>
                      <span class="kpi-hint" data-i18n="kpiReconHint">与官方总消耗实时比对</span>
                    </div>
                    <strong id="kpi-today-steps" class="kpi-value kpi-value--compact mono">0.0% / 0.0%</strong>
                  </div>
                  <div class="kpi-row">
                    <div class="kpi-row__meta">
                      <span class="kpi-label" data-i18n="kpiMembersCount">授权席位 / 已装插件</span>
                      <span id="kpi-seats-hint" class="kpi-hint" data-i18n="kpiSeatsHintAllOk">6 席位上限管理</span>
                    </div>
                    <strong id="kpi-members-devices" class="kpi-value mono">0 / 0</strong>
                  </div>
                  <div class="kpi-row">
                    <div class="kpi-row__meta">
                      <span class="kpi-label" data-i18n="kpiPendingGrants">进行中提额民主投票</span>
                      <span id="kpi-grants-hint" class="kpi-hint" data-i18n="kpiGrantsHint">授权成员过半同意生效</span>
                    </div>
                    <strong id="kpi-pending-grants" class="kpi-value mono">0</strong>
                  </div>
                </div>
              </article>

              <!-- 180s Cooperative Anti-Collision Leases -->
              <article class="panel lease-panel" aria-labelledby="leases-heading">
                <div class="panel__head">
                  <div class="panel__title-inline">
                    <span class="status-dot status-dot--L2" aria-hidden="true"></span>
                    <h2 id="leases-heading" class="panel__title" data-i18n="leasesTitle">180 秒防撞车协同租约</h2>
                  </div>
                  <span id="leases-count-pill" class="pill pill--ok">0 个活跃</span>
                </div>
                <div class="panel__body">
                  <div id="leases-list" class="stack-list"></div>
                  <div class="privacy-note-box">
                    <svg class="icon-sm privacy-note-box__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /></svg>
                    <span data-i18n="leasesDesc">协议层自动隐去发起账号 ID 与启动时刻，仅提示成员错峰发起重型并发任务。</span>
                  </div>
                </div>
              </article>

              <!-- 15-Minute One-Time Device Enrollment Code (Admin Only) -->
              <article id="admin-enroll-wrap" class="panel" aria-labelledby="enroll-heading">
                <div class="panel__head">
                  <div class="panel__title-inline">
                    <svg class="icon icon--muted" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4" /></svg>
                    <h2 id="enroll-heading" class="panel__title" data-i18n="enrollTitle">15 分钟一次性设备绑定码</h2>
                  </div>
                </div>
                <div class="panel__body stack-list">
                  <p class="panel__desc panel__desc--flush" data-i18n="enrollDesc">服务端仅存 SHA-256 哈希。客户端通过 Ed25519 非对称公钥完成绑定，零共享密钥留存。</p>
                  <div id="enroll-output" class="code-callout is-hidden">
                    <code id="enroll-code-text" class="mono-code"></code>
                    <div class="code-callout__meta">
                      <span id="enroll-expiry-text"></span>
                      <button id="btn-copy-enroll" type="button" class="btn btn--ghost btn--sm" data-i18n="btnCopyCode">复制绑定码</button>
                    </div>
                  </div>
                  <button id="btn-issue-enroll" type="button" class="btn btn--primary btn--block" data-i18n="btnIssueEnroll">生成 15 分钟绑定码</button>
                </div>
              </article>
            </div>
          </section>

          <!-- Family 6-Seat Authority & Plugin Matrix -->
          <section id="sec-seats" class="panel section-anchor" aria-labelledby="members-heading">
            <div class="panel__head">
              <div class="panel__title-wrap">
                <h2 id="members-heading" class="panel__title" data-i18n="membersTitle">家庭 6 席位权限与插件装载矩阵</h2>
                <p class="panel__desc" data-i18n="membersDesc">清晰掌握 6 个家庭席位的 Antigravity 授权状态、插件装载健康度、保底弹性额度与当前整体用量。</p>
              </div>
              <div class="btn-row">
                <span id="seats-privacy-pill" class="pill pill--muted" data-i18n="seatsViewOwnerPill">主号视图 · 可管理策略</span>
                <button id="btn-toggle-add-member" type="button" class="btn btn--secondary btn--sm" data-i18n="btnAddMember">+ 授权 / 限制成员槽位</button>
              </div>
            </div>

            <form id="form-add-member" class="grid-form subpanel subpanel--inset is-hidden">
              <label class="field">
                <span class="field__label" data-i18n="memberEmailLabel">成员邮箱（浏览器本地派生 64 位盲化 ID）</span>
                <input id="member-email-local" type="email" class="input" placeholder="member@example.com" />
              </label>
              <label class="field">
                <span class="field__label" data-i18n="memberBlindIdLabel">或直接填入 64 位盲化 ID</span>
                <input id="member-blind-id" type="text" class="input input--mono" data-i18n-placeholder="memberBlindIdPlaceholder" placeholder="解锁密钥箱后输入邮箱将自动填充" />
              </label>
              <label class="field">
                <span class="field__label" data-i18n="memberNickLabel">成员昵称备注（本地端到端加密）</span>
                <input id="member-nickname" type="text" class="input" data-i18n-placeholder="memberNickPlaceholder" placeholder="例如：林栖（后端开发）" maxlength="48" />
              </label>
              <label class="field">
                <span class="field__label" data-i18n="memberPolicyLabel">访问授权策略</span>
                <select id="member-access-policy" class="input">
                  <option value="authorized" data-i18n="memberPolicyAuthOpt">已授权（保底配额 + 公共弹性共享池）</option>
                  <option value="restricted" data-i18n="memberPolicyRestOpt">受限号位（0% 额度 · 原位拦截）</option>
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
                <span class="field__label" data-i18n="memberFloorBurstLabel">Claude / GPT 5小时保底比例 (%) / 含弹性上限 (%)</span>
                <div class="inline-pair">
                  <input id="member-alloc-pct" type="number" min="0" max="100" value="25" class="input mono" />
                  <input id="member-burst-pct" type="number" min="0" max="100" value="50" class="input mono" />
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
                    <th data-i18n="thMember">席位成员（解密昵称 / 盲化 ID）</th>
                    <th data-i18n="thRolePolicy">授权状态</th>
                    <th data-i18n="thPluginInstalled">插件装载状态</th>
                    <th data-i18n="thFloorBurst">保底额度与弹性上限</th>
                    <th data-i18n="thTodayUsage">当前整体用量（6 档色）</th>
                    <th id="th-quick-tune" data-i18n="thQuickTune">快捷策略调优</th>
                  </tr>
                </thead>
                <tbody id="members-tbody"></tbody>
              </table>
            </div>

            <div class="table-foot">
              <svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><line x1="12" y1="16" x2="12" y2="12" /><line x1="12" y1="8" x2="12.01" y2="8" /></svg>
              <span id="seats-foot-text" data-i18n="seatsFootOwner">当前为主号管理员视图；普通成员使用家庭共享密钥登录时，模型分布与使用时刻将自动严格隐藏。</span>
            </div>

            <div id="admin-devices-wrap" class="devices-tray">
              <h3 class="subhead" data-i18n="devicesSubhead">已注册 Ed25519 设备（零主机名 · 零公网 IP）</h3>
              <div id="devices-list" class="chip-grid"></div>
            </div>
          </section>

          <!-- 2-Column Split (5 : 7): Democratic Majority Vote & 6-Member E2EE Group Chat -->
          <section class="split-5-7" aria-label="协同决策与加密群聊" data-i18n-aria-label="collabAria">
            <!-- Democratic Majority Vote (5 cols) -->
            <article id="sec-votes" class="panel section-anchor" aria-labelledby="grants-heading">
              <div class="panel__head">
                <div class="panel__title-wrap">
                  <h2 id="grants-heading" class="panel__title" data-i18n="grantsTitle">单窗口临时提额民主表决</h2>
                  <p class="panel__desc" data-i18n="grantsDesc">仅限授权成员参与，一人一票且同意过半即在 100ms 内开放本窗口限额，到期自动恢复。</p>
                </div>
                <button id="btn-open-grant-form" type="button" class="btn btn--secondary btn--sm" data-i18n="btnNewGrant">+ 发起提额申请</button>
              </div>
              <div class="panel__body">
                <form id="form-request-grant" class="stack-form subpanel is-hidden">
                  <label class="field">
                    <span class="field__label" data-i18n="grantBlindIdLabel">成员盲化 ID（64 位十六进制）</span>
                    <input id="grant-blind-id" type="text" list="grant-member-options" class="input input--mono" data-i18n-placeholder="grantBlindIdPlaceholder" placeholder="选择或粘贴 64 位盲化哈希 ID" required />
                    <datalist id="grant-member-options"></datalist>
                  </label>
                  <div class="inline-pair-wide">
                    <label class="field">
                      <span class="field__label" data-i18n="grantBucketLabel">目标模型与限额窗口</span>
                      <select id="grant-bucket-id" class="input" required>
                        <option value="3p-5h" data-i18n="bucketOpt3p5h">Claude / GPT 第三方模型 · 5小时限额</option>
                        <option value="3p-weekly" data-i18n="bucketOpt3pWeekly">Claude / GPT 第三方模型 · 周限额（7天滚动）</option>
                        <option value="gemini-5h" data-i18n="bucketOptGemini5h">Gemini 模型 · 5小时限额</option>
                        <option value="gemini-weekly" data-i18n="bucketOptGeminiWeekly">Gemini 模型 · 周限额（7天滚动）</option>
                      </select>
                    </label>
                    <label class="field">
                      <span class="field__label" data-i18n="grantExtraPctLabel">额外额度 (%)</span>
                      <input id="grant-extra-pct" type="number" min="1" max="100" value="15" class="input mono" required />
                    </label>
                  </div>
                  <div class="field">
                    <span class="field__label" data-i18n="grantResetLabel">自动匹配的窗口重置时间</span>
                    <div id="grant-reset-display" class="reset-readout mono" data-i18n="untouchedFull">未使用（满额 100%）</div>
                    <details class="advanced-epoch">
                      <summary data-i18n="grantResetAdvanced">高级：查看 / 调整 UTC 毫秒时间戳</summary>
                      <input id="grant-reset-ms" type="number" class="input input--mono" required />
                    </details>
                  </div>
                  <label class="field">
                    <span class="field__label" data-i18n="grantReasonLabel">用途说明（端到端加密 · 供授权成员投票参考）</span>
                    <input id="grant-reason-note" type="text" class="input" data-i18n-placeholder="grantReasonPlaceholder" placeholder="例如：正在收尾发版前全量回归测试" maxlength="120" />
                  </label>
                  <div class="btn-row btn-row--end">
                    <button type="submit" class="btn btn--primary" data-i18n="btnSubmitGrant">提交提额申请</button>
                  </div>
                </form>

                <div id="grants-list" class="stack-list"></div>
              </div>
            </article>

            <!-- Standalone 6-Person E2EE Family Group Chat (7 cols) -->
            <div id="sec-chat" class="section-anchor chat-slot">
              <article id="chat-card" class="panel panel--stretch" aria-labelledby="chat-heading">
                <div class="panel__head">
                  <div class="panel__title-wrap">
                    <h2 id="chat-heading" class="panel__title" data-i18n="chatTitle">家庭 6 人端到端加密群聊</h2>
                    <p class="panel__desc" data-i18n="chatDesc">房间独立 AES-256-GCM 子密钥本地加解密，网页与插件实时互通，支持一键分享当前配额快照。</p>
                  </div>
                  <div class="btn-row">
                    <span class="pill pill--accent">
                      <svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></svg>
                      <span data-i18n="chatE2eeBadge">E2EE 加密</span>
                    </span>
                    <button id="btn-toggle-new-room" type="button" class="btn btn--secondary btn--sm" data-i18n="btnNewChatRoom">+ 新建群聊</button>
                  </div>
                </div>

                <div class="panel__body chat-panel-body">
                  <form id="form-new-chat-room" class="stack-form subpanel is-hidden">
                    <div class="inline-pair-wide">
                      <label class="field">
                        <span class="field__label" data-i18n="chatRoomNameLabel">群聊名称（端到端加密）</span>
                        <input id="chat-new-room-name" type="text" class="input" data-i18n-placeholder="chatRoomNamePlaceholder" placeholder="例如：今晚发版协同小群" maxlength="48" required />
                      </label>
                      <div class="field field--end">
                        <button type="submit" class="btn btn--primary" data-i18n="btnCreateChatRoom">创建加密群聊</button>
                      </div>
                    </div>
                    <div class="field">
                      <span class="field__label" data-i18n="chatSelectMembersLabel">勾选群成员（上限 6 人）</span>
                      <div id="chat-member-checkboxes" class="chip-grid"></div>
                    </div>
                  </form>

                  <div class="chat-layout">
                    <aside class="chat-sidebar" aria-label="群聊房间" data-i18n-aria-label="chatRoomsAria">
                      <div id="chat-rooms-list" class="room-list"></div>
                    </aside>
                    <div class="chat-main">
                      <div id="chat-messages-box" class="chat-messages" aria-live="polite"></div>
                      <form id="form-chat-send" class="chat-composer" autocomplete="off">
                        <input id="chat-msg-input" type="text" class="input" data-i18n-placeholder="chatMsgPlaceholder" placeholder="输入加密群聊消息（回车发送）…" maxlength="1000" />
                        <button id="btn-chat-share-quota" type="button" class="btn btn--ghost btn--sm" data-i18n="btnChatShareQuota">发配额卡</button>
                        <button type="submit" class="btn btn--primary btn--sm" data-i18n="btnChatSend">发送</button>
                      </form>
                    </div>
                  </div>
                </div>
              </article>
            </div>
          </section>

          <!-- Owner-Only Insights Section -->
          <div id="sec-owner" class="owner-stack section-anchor">
            <!-- Dignified Locked Notice for Family Shared Key (Member) Role -->
            <article id="owner-member-locked" class="panel owner-locked is-hidden" aria-labelledby="owner-locked-heading">
              <div class="lock-medallion" aria-hidden="true">
                <svg class="icon-lg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></svg>
              </div>
              <h2 id="owner-locked-heading" class="owner-locked__title" data-i18n="ownerLockedTitle">主号专属洞察已加密隔离</h2>
              <p class="owner-locked__desc" data-i18n="ownerLockedDesc">基于零知识 ECDH P-256 非对称密钥隔离机制，家庭共享密钥视图仅展示实时整体配额、匿名防撞车租约与民主投票进度，无法查看各账号模型分布、30 天历史趋势或分页对账明细。</p>
              <span class="pill pill--muted mono">ECDH P-256 · Zero-Knowledge Isolation</span>
            </article>

            <!-- Owner-Only Charts & Model Breakdown -->
            <section id="owner-only-section" class="two-col-grid">
              <article class="panel" aria-labelledby="models-heading">
                <div class="panel__head">
                  <div class="panel__title-wrap">
                    <h2 id="models-heading" class="panel__title" data-i18n="modelsTitle">主号专属：各账号模型分布与用量汇总</h2>
                    <p class="panel__desc" data-i18n="modelsDesc">使用主号 ECDH P-256 公钥独立封包，仅主号密钥可解密；仅汇总模型与用量，严禁采集对话内容。</p>
                  </div>
                  <div class="legend-inline">
                    <span class="legend-item"><span class="swatch swatch--gem"></span><span data-i18n="poolShortGemini">Gemini</span></span>
                    <span class="legend-item"><span class="swatch swatch--tp"></span><span data-i18n="poolShort3p">Claude / GPT</span></span>
                  </div>
                </div>
                <div class="panel__body">
                  <div id="models-breakdown-host" class="stack-list"></div>
                </div>
              </article>

              <article class="panel" aria-labelledby="trends-heading">
                <div class="panel__head">
                  <div class="panel__title-wrap">
                    <h2 id="trends-heading" class="panel__title" data-i18n="trendsTitle">30 天日预聚合趋势（仅主号可见）</h2>
                    <p class="panel__desc" data-i18n="trendsDesc">读取日预聚合卷表（单次加载 D1 总读行 &lt;1,000 行，普通成员不可见历史时间线）。</p>
                  </div>
                  <span id="trends-total-pill" class="pill pill--muted mono">$0.00 · 0 步</span>
                </div>
                <div class="panel__body">
                  <div id="trends-chart-host" class="svg-chart-host"></div>
                </div>
              </article>
            </section>

            <!-- Owner-Only Paginated Audited Usage Events Table (LIMIT 25) -->
            <section id="owner-events-section" class="panel" aria-labelledby="events-heading">
              <div class="panel__head">
                <div class="panel__title-wrap">
                  <h2 id="events-heading" class="panel__title" data-i18n="eventsTitle">主号对账明细（按需分页 LIMIT 25）</h2>
                  <p class="panel__desc" data-i18n="eventsDesc">仅主号管理员可按需调阅对账，普通家庭成员严格隔离不可访问。</p>
                </div>
                <button id="btn-load-events" type="button" class="btn btn--secondary btn--sm" data-i18n="btnLoadEvents">加载最近 25 条事件</button>
              </div>
              <div class="table-wrap">
                <table class="data-table">
                  <thead>
                    <tr>
                      <th data-i18n="thEvTime">发生时间（分钟级）</th>
                      <th data-i18n="thEvMember">归属成员</th>
                      <th data-i18n="thEvBucket">模型与限额窗口</th>
                      <th data-i18n="thEvTokensCost">Token / 等效消耗</th>
                      <th data-i18n="thEvDetail">本地 E2EE 解密详情 / 状态</th>
                    </tr>
                  </thead>
                  <tbody id="events-tbody"></tbody>
                </table>
              </div>
            </section>
          </div>
        </div>

        <!-- Collapsible Zero-Knowledge E2EE Keyring & Dual-Key Provisioning Panel -->
        <section id="sec-keyring" class="panel keyring-panel section-anchor" aria-labelledby="keyring-heading">
          <button id="btn-toggle-keyring" type="button" class="keyring-trigger" aria-expanded="false" aria-controls="keyring-body">
            <span class="keyring-trigger__left">
              <svg class="icon icon--muted" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></svg>
              <span id="keyring-heading" class="panel__title" data-i18n="keyringTitle">本地 WebCrypto 端到端加密密钥箱（仅驻留内存 · 15 分钟自动锁）</span>
            </span>
            <span class="keyring-trigger__right">
              <span id="keyring-state-chip" class="pill pill--warn">未解锁</span>
              <span id="keyring-toggle-text" class="meta-note" data-i18n="btnExpand">展开</span>
              <svg class="icon-sm keyring-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9" /></svg>
            </span>
          </button>

          <div id="keyring-body" class="panel__body keyring-body is-hidden">
            <div class="keyring-intro">
              <p class="panel__desc panel__desc--flush" data-i18n="keyringDesc">PBKDF2-HMAC-SHA256（600,000 次迭代）→ HKDF-SHA256 → AES-256-GCM 与 ECDH P-256 非对称信封。明文密钥永不离开浏览器内存。</p>
              <div class="btn-row">
                <button id="btn-generate-passkey" type="button" class="btn btn--ghost btn--sm" data-i18n="btnGenPasskey">生成全新 256 位口令</button>
                <button id="btn-open-v2-keys" type="button" class="btn btn--secondary btn--sm is-hidden" data-i18n="btnSetupDualKeys">配置 / 轮换双密钥</button>
                <button id="btn-lock-vault" type="button" class="btn btn--ghost btn--sm is-hidden" data-i18n="btnLockVault">锁定并擦除内存</button>
              </div>
            </div>

            <form id="form-unlock-vault" class="keyring-form" autocomplete="off">
              <label class="field field--id">
                <span class="field__label" data-i18n="familyIdLabel">家庭组 ID</span>
                <input id="input-family-id" type="text" class="input input--mono" placeholder="00000000-0000-0000-0000-000000000000" spellcheck="false" />
              </label>
              <label class="field field--grow">
                <span class="field__label" data-i18n="passkeyLabel">家庭共享口令 (Family Key)</span>
                <input id="input-passkey" type="password" class="input input--mono" placeholder="agy-fam-v1-…" autocomplete="off" spellcheck="false" />
              </label>
              <div class="keyring-form__btns">
                <button id="btn-toggle-passkey-vis" type="button" class="btn btn--ghost" data-i18n="btnShow">显示</button>
                <button id="btn-unlock-vault" type="submit" class="btn btn--primary" data-i18n="btnUnlockVault">派生密钥并本地解密</button>
              </div>
            </form>

            <!-- Admin-Only Dual-Key Provisioning Panel -->
            <div id="v2-keys-setup-panel" class="subpanel is-hidden">
              <h3 class="subhead" data-i18n="dualKeySetupTitle">主号双密钥初始化 / 轮换（ECDH P-256 非对称模型隔离）</h3>
              <p class="panel__desc" data-i18n="dualKeySetupDesc">一键生成家庭共享密钥与主号管理员密钥。服务端仅保存加盐校验哈希与公钥，零明文密钥落库。</p>
              <div class="grid-form">
                <label class="field">
                  <span class="field__label" data-i18n="dualKeyFamilyOutLabel">家庭共享密钥（发给家庭成员）</span>
                  <input id="v2-setup-family-key" type="text" class="input input--mono" readonly />
                </label>
                <label class="field">
                  <span class="field__label" data-i18n="dualKeyOwnerOutLabel">主号管理员密钥（仅主号私存）</span>
                  <input id="v2-setup-owner-key" type="text" class="input input--mono" readonly />
                </label>
                <div class="field field--end">
                  <div class="btn-row">
                    <button id="btn-gen-dual-keys" type="button" class="btn btn--secondary" data-i18n="btnGenDualKeys">生成一对新密钥</button>
                    <button id="btn-save-dual-keys" type="button" class="btn btn--primary" data-i18n="btnSaveDualKeys">加密写入并生效</button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer class="footer">
        <span data-i18n="footerNote">agy-family-control v0.3.0 · 零知识双密钥家庭配额协同中心 · 严格同源 CSP（零第三方请求）</span>
      </footer>
    </div>
  </div>
</body>
</html>
`;

export const DASHBOARD_CSS = `/* ==========================================================================
   agy-family-control v2.0 · Direction 1: Slate Instrument (精密光学仪器)
   Strict zero-inline CSP stylesheet (/app.css) · Dark default + Light theme
   ========================================================================== */

:root,
html[data-theme="dark"] {
  --bg: #0C0E12;
  --rail: #0F1217;
  --surface: #13161C;
  --elevated: #1A1E26;
  --elevated-hover: #222732;
  --well: #0D1015;
  --recess: #090B0F;
  --slot-empty: #1B2029;
  --topbar-bg: rgba(13, 16, 21, 0.94);

  --border: rgba(255, 255, 255, 0.085);
  --border-medium: rgba(255, 255, 255, 0.13);
  --border-strong: rgba(255, 255, 255, 0.18);
  --inset-machined: inset 0 1px 0 rgba(255, 255, 255, 0.04);

  --ink: #EEF1F6;
  --ink-2: #A4AEBE;
  --ink-meta: #8B95A6;
  --ink-on-accent: #061A17;

  --accent: #2DD4BF;
  --accent-hover: #42DFCA;
  --accent-text: #2DD4BF;
  --accent-soft: rgba(45, 212, 191, 0.12);
  --accent-border: rgba(45, 212, 191, 0.38);

  --ok: #34D399;
  --ok-bg: rgba(16, 185, 129, 0.13);
  --ok-border: rgba(16, 185, 129, 0.34);
  --warn: #FBBF24;
  --warn-bg: rgba(234, 179, 8, 0.13);
  --warn-border: rgba(234, 179, 8, 0.36);
  --danger: #FCA5A5;
  --danger-bg: rgba(239, 68, 68, 0.13);
  --danger-border: rgba(239, 68, 68, 0.42);
  --alert-ink: #FED7AA;
  --alert-bg: rgba(249, 115, 22, 0.1);
  --alert-border: rgba(249, 115, 22, 0.38);

  --tier-l1: #10B981;
  --tier-l2: #0EA5E9;
  --tier-l3: #EAB308;
  --tier-l4: #F97316;
  --tier-l5: #EF4444;
  --tier-l6: #BE123C;

  --tier-l1-ink: #34D399;
  --tier-l2-ink: #38BDF8;
  --tier-l3-ink: #FACC15;
  --tier-l4-ink: #FB923C;
  --tier-l5-ink: #F87171;
  --tier-l6-ink: #FDA4AF;

  --shadow-card: 0 1px 2px rgba(0, 0, 0, 0.35);
  --shadow-auth: 0 22px 48px rgba(0, 0, 0, 0.48);

  --rail-w: 236px;
  --topbar-h: 54px;
  --r-sm: 4px;
  --r-md: 6px;
  --r-lg: 8px;
}

html[data-theme="light"] {
  --bg: #F2F4F7;
  --rail: #E6EAF0;
  --surface: #FFFFFF;
  --elevated: #EDF0F5;
  --elevated-hover: #E1E6EE;
  --well: #F6F8FA;
  --recess: #E5E9F0;
  --slot-empty: #CCD4E0;
  --topbar-bg: rgba(255, 255, 255, 0.94);

  --border: rgba(17, 21, 28, 0.1);
  --border-medium: rgba(17, 21, 28, 0.16);
  --border-strong: rgba(17, 21, 28, 0.24);
  --inset-machined: inset 0 1px 0 rgba(255, 255, 255, 0.75);

  --ink: #11151C;
  --ink-2: #3A4352;
  --ink-meta: #475161;
  --ink-on-accent: #FFFFFF;

  --accent: #0D9488;
  --accent-hover: #0F766E;
  --accent-text: #0F766E;
  --accent-soft: rgba(13, 148, 136, 0.1);
  --accent-border: rgba(13, 148, 136, 0.36);

  --ok: #047857;
  --ok-bg: rgba(5, 150, 105, 0.11);
  --ok-border: rgba(5, 150, 105, 0.3);
  --warn: #92400E;
  --warn-bg: rgba(217, 119, 6, 0.12);
  --warn-border: rgba(217, 119, 6, 0.34);
  --danger: #B91C1C;
  --danger-bg: rgba(220, 38, 38, 0.09);
  --danger-border: rgba(220, 38, 38, 0.32);
  --alert-ink: #9A3412;
  --alert-bg: rgba(234, 88, 12, 0.09);
  --alert-border: rgba(234, 88, 12, 0.34);

  --tier-l1: #059669;
  --tier-l2: #0284C7;
  --tier-l3: #CA8A04;
  --tier-l4: #EA580C;
  --tier-l5: #DC2626;
  --tier-l6: #BE123C;

  --tier-l1-ink: #047857;
  --tier-l2-ink: #0369A1;
  --tier-l3-ink: #854D0E;
  --tier-l4-ink: #C2410C;
  --tier-l5-ink: #B91C1C;
  --tier-l6-ink: #9F1239;

  --shadow-card: 0 1px 3px rgba(17, 21, 28, 0.05);
  --shadow-auth: 0 14px 36px rgba(17, 21, 28, 0.09);
}

*,
*::before,
*::after {
  box-sizing: border-box;
}

html {
  scroll-behavior: smooth;
}

body {
  margin: 0;
  background: var(--bg);
  color: var(--ink);
  font-family: "PingFang SC", "Microsoft YaHei UI", "Segoe UI Variable Text", "Segoe UI", system-ui, -apple-system, sans-serif;
  font-size: 14px;
  line-height: 1.5;
  font-variant-numeric: tabular-nums;
  -webkit-font-smoothing: antialiased;
  text-rendering: optimizeLegibility;
}

h1,
h2,
h3,
h4,
p {
  margin: 0;
}

h1,
h2,
h3 {
  letter-spacing: -0.02em;
  font-weight: 600;
}

button,
input,
select,
textarea {
  font-family: inherit;
  font-size: inherit;
  color: inherit;
}

button:focus-visible,
a:focus-visible,
input:focus-visible,
select:focus-visible,
summary:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

code,
.mono,
.mono-code,
.input--mono {
  font-family: "Cascadia Mono", "JetBrains Mono", Consolas, ui-monospace, SFMono-Regular, monospace;
  font-variant-numeric: tabular-nums;
}

.is-hidden {
  display: none !important;
}

.icon {
  width: 16px;
  height: 16px;
  flex-shrink: 0;
  display: inline-block;
}

.icon-sm {
  width: 14px;
  height: 14px;
  flex-shrink: 0;
  display: inline-block;
}

.icon-lg {
  width: 22px;
  height: 22px;
  flex-shrink: 0;
  display: inline-block;
}

.icon--muted {
  color: var(--ink-2);
}

.icon--warn {
  color: var(--tier-l4);
}

.v-sep {
  display: inline-block;
  width: 1px;
  height: 16px;
  background: var(--border-medium);
  flex-shrink: 0;
}

/* Privacy Blur */
.privacy-sensitive,
.kpi-value,
.data-table td,
.chat-messages,
.mono-code,
#models-breakdown-host {
  transition: filter 0.16s ease;
}

body.privacy-blur .privacy-sensitive,
body.privacy-blur .kpi-value,
body.privacy-blur .data-table td,
body.privacy-blur .chat-messages,
body.privacy-blur .mono-code,
body.privacy-blur #models-breakdown-host {
  filter: blur(6px);
  user-select: none;
}

/* Shell & Fixed 236px Left Navigation Rail */
.app-shell {
  display: flex;
  min-height: 100vh;
}

.app-rail {
  position: fixed;
  top: 0;
  left: 0;
  bottom: 0;
  width: var(--rail-w);
  background: var(--rail);
  border-right: 1px solid var(--border);
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  z-index: 30;
  overflow-y: auto;
}

.rail-brand {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 0 16px;
  height: var(--topbar-h);
  border-bottom: 1px solid var(--border);
}

.rail-emblem {
  width: 32px;
  height: 32px;
  border-radius: 8px;
  object-fit: cover;
  border: 1px solid var(--border-medium);
  background: #1A1E26;
  flex-shrink: 0;
  display: block;
}

.rail-brand__text {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.rail-brand__title {
  font-size: 14px;
  font-weight: 600;
  color: var(--ink);
  line-height: 1.2;
  letter-spacing: -0.015em;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.rail-brand__sub {
  font-size: 12px;
  color: var(--ink-meta);
  line-height: 1.25;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.rail-nav {
  padding: 12px 10px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.rail-nav__link {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  height: 38px;
  padding: 0 10px 0 12px;
  border-radius: var(--r-md);
  font-size: 14px;
  font-weight: 450;
  color: var(--ink-2);
  text-decoration: none;
  transition: background 0.14s ease, color 0.14s ease;
  white-space: nowrap;
}

.rail-nav__link:hover {
  background: var(--elevated);
  color: var(--ink);
}

.rail-nav__link.is-active {
  background: var(--elevated);
  color: var(--ink);
  font-weight: 600;
}

.rail-nav__link.is-active::before {
  content: "";
  position: absolute;
  left: 0;
  top: 8px;
  bottom: 8px;
  width: 2.5px;
  border-radius: 2px;
  background: var(--accent);
}

.rail-nav__left {
  display: inline-flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
}

.rail-count {
  min-width: 22px;
  height: 20px;
  padding: 0 6px;
  border-radius: 10px;
  font-size: 12px;
  font-weight: 600;
  color: var(--ink-meta);
  background: var(--well);
  border: 1px solid var(--border);
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.rail-count--alert {
  background: var(--danger-bg);
  border-color: var(--danger-border);
  color: var(--danger);
}

.rail-bottom {
  padding: 12px;
  border-top: 1px solid var(--border);
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.rail-policy {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 0 2px;
  font-size: 12px;
  color: var(--ink-meta);
}

.rail-vault-btn {
  appearance: none;
  background: none;
  border: none;
  padding: 0;
  cursor: pointer;
  width: 100%;
  text-align: left;
  display: flex;
}

.rail-vault-btn .pill {
  width: 100%;
  justify-content: center;
  padding: 5px 8px;
  height: auto;
  white-space: normal;
  text-align: center;
  line-height: 1.3;
}

/* Main Column & Sticky 54px Telemetry Strip */
.app-main {
  margin-left: var(--rail-w);
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  min-height: 100vh;
}

.telemetry-bar {
  position: sticky;
  top: 0;
  z-index: 20;
  min-height: var(--topbar-h);
  background: var(--topbar-bg);
  backdrop-filter: blur(8px);
  border-bottom: 1px solid var(--border);
  padding: 8px 24px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}

.telemetry-bar__left,
.telemetry-bar__right {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.host-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 28px;
  padding: 0 10px;
  border-radius: var(--r-sm);
  border: 1px solid var(--border);
  background: var(--well);
  color: var(--ink-2);
  font-size: 12px;
  font-weight: 500;
}

/* Canvas & Section Ordering */
.canvas {
  flex: 1 1 auto;
  width: 100%;
  max-width: 1360px;
  margin: 0 auto;
  padding: 20px 24px 32px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.workspace {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.section-anchor {
  scroll-margin-top: calc(var(--topbar-h) + 16px);
}

/* Panels */
.panel {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--r-lg);
  box-shadow: var(--inset-machined), var(--shadow-card);
  overflow: hidden;
}

.panel--accent {
  border-color: var(--accent-border);
}

.panel--stretch {
  display: flex;
  flex-direction: column;
  height: 100%;
}

.panel__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 18px;
  border-bottom: 1px solid var(--border);
  flex-wrap: wrap;
}

.panel__title-wrap {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
  flex: 1 1 240px;
}

.panel__title-inline {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.panel__title {
  font-size: 15px;
  font-weight: 600;
  color: var(--ink);
  line-height: 1.3;
}

.panel__desc {
  font-size: 13.5px;
  color: var(--ink-2);
  line-height: 1.48;
  margin-top: 2px;
}

.panel__desc--flush {
  margin-top: 0;
}

.panel__body {
  padding: 16px 18px;
}

.subhead {
  font-size: 13.5px;
  font-weight: 600;
  color: var(--ink);
  margin: 0 0 6px;
}

.meta-note {
  font-size: 12px;
  color: var(--ink-meta);
}

.muted-small {
  font-size: 12px;
  color: var(--ink-meta);
  line-height: 1.45;
}

/* Semantic Status Dots, Swatches & Pills */
.status-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex-shrink: 0;
  display: inline-block;
}

.status-dot--ok,
.status-dot--L1 { background: var(--tier-l1); }
.status-dot--L2 { background: var(--tier-l2); }
.status-dot--warn,
.status-dot--L3 { background: var(--tier-l3); }
.status-dot--L4 { background: var(--tier-l4); }
.status-dot--danger,
.status-dot--L5 { background: var(--tier-l5); }
.status-dot--L6 { background: var(--tier-l6); }

.status-dot--p0 { background: #2DD4BF; }
.status-dot--p1 { background: #0EA5E9; }
.status-dot--p2 { background: #10B981; }
.status-dot--p3 { background: #818CF8; }
.status-dot--p4 { background: #EAB308; }
.status-dot--p5 { background: #38BDF8; }
.status-dot--gap { background: #F97316; }

.swatch {
  width: 10px;
  height: 10px;
  border-radius: 2px;
  flex-shrink: 0;
  display: inline-block;
}

.swatch--accent { background: var(--accent); }
.swatch--used { background: var(--slot-empty); border: 1px solid var(--border); }
.swatch--gap { background: #F97316; }
.swatch--gem { background: var(--tier-l1); }
.swatch--tp { background: var(--tier-l2); }
.swatch--other { background: #818CF8; }

.pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 24px;
  padding: 2px 9px;
  border-radius: var(--r-sm);
  font-size: 12px;
  font-weight: 500;
  border: 1px solid var(--border);
  background: var(--well);
  color: var(--ink-2);
  white-space: nowrap;
}

.pill--accent {
  color: var(--accent-text);
  background: var(--accent-soft);
  border-color: var(--accent-border);
}

.pill--ok {
  color: var(--ok);
  background: var(--ok-bg);
  border-color: var(--ok-border);
}

.pill--warn {
  color: var(--warn);
  background: var(--warn-bg);
  border-color: var(--warn-border);
}

.pill--danger {
  color: var(--danger);
  background: var(--danger-bg);
  border-color: var(--danger-border);
}

.pill--muted {
  color: var(--ink-2);
  background: var(--well);
  border-color: var(--border);
}

.pill--tier-L1 { color: var(--tier-l1-ink); background: rgba(16, 185, 129, 0.12); border-color: rgba(16, 185, 129, 0.32); }
.pill--tier-L2 { color: var(--tier-l2-ink); background: rgba(14, 165, 233, 0.12); border-color: rgba(14, 165, 233, 0.32); }
.pill--tier-L3 { color: var(--tier-l3-ink); background: rgba(234, 179, 8, 0.13); border-color: rgba(234, 179, 8, 0.34); }
.pill--tier-L4 { color: var(--tier-l4-ink); background: rgba(249, 115, 22, 0.13); border-color: rgba(249, 115, 22, 0.36); }
.pill--tier-L5 { color: var(--tier-l5-ink); background: rgba(239, 68, 68, 0.13); border-color: rgba(239, 68, 68, 0.38); }
.pill--tier-L6 { color: var(--tier-l6-ink); background: rgba(190, 18, 60, 0.16); border-color: rgba(190, 18, 60, 0.44); }

/* Buttons */
.btn-row {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.btn-row--end {
  display: flex;
  justify-content: flex-end;
}

.btn {
  appearance: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 34px;
  padding: 0 13px;
  border-radius: var(--r-md);
  border: 1px solid var(--border-medium);
  background: var(--elevated);
  color: var(--ink);
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  box-shadow: var(--inset-machined);
  transition: background 0.14s ease, border-color 0.14s ease, color 0.14s ease;
}

.btn:hover:not(:disabled) {
  background: var(--elevated-hover);
  border-color: var(--border-strong);
}

.btn:disabled {
  opacity: 0.48;
  cursor: not-allowed;
}

.btn--primary {
  background: var(--accent);
  border-color: var(--accent);
  color: var(--ink-on-accent);
  font-weight: 600;
  box-shadow: none;
}

.btn--primary:hover:not(:disabled) {
  background: var(--accent-hover);
  border-color: var(--accent-hover);
}

.btn--secondary {
  background: var(--elevated);
  border-color: var(--border-medium);
  color: var(--ink);
}

.btn--ghost {
  background: transparent;
  border-color: var(--border);
  color: var(--ink-2);
  box-shadow: none;
}

.btn--ghost:hover:not(:disabled) {
  background: var(--elevated);
  border-color: var(--border-medium);
  color: var(--ink);
}

.btn--ghost.is-on {
  background: var(--accent-soft);
  border-color: var(--accent-border);
  color: var(--accent-text);
}

.btn--danger {
  background: var(--danger-bg);
  border-color: var(--danger-border);
  color: var(--danger);
  box-shadow: none;
}

.btn--danger:hover:not(:disabled) {
  border-color: var(--tier-l5);
}

.btn--sm {
  min-height: 28px;
  padding: 0 10px;
  font-size: 12px;
}

.btn--block {
  width: 100%;
}

/* Banners */
.banner {
  padding: 10px 14px;
  border-radius: var(--r-md);
  border: 1px solid var(--border-medium);
  background: var(--surface);
  font-size: 13.5px;
  color: var(--ink);
  display: flex;
  align-items: flex-start;
  gap: 10px;
  order: -3;
}

.banner__icon {
  margin-top: 2px;
  flex-shrink: 0;
}

.banner__body {
  min-width: 0;
  line-height: 1.45;
}

.banner--ok {
  border-color: var(--ok-border);
  background: var(--ok-bg);
  color: var(--ok);
}

.banner--warn {
  border-color: var(--warn-border);
  background: var(--warn-bg);
  color: var(--warn);
}

.banner--danger {
  border-color: var(--alert-border);
  background: var(--alert-bg);
  color: var(--alert-ink);
  order: -2;
}

/* Centered Dual-Key Zero-Knowledge Auth Console */
.auth-card {
  width: 100%;
  max-width: 540px;
  margin: 28px auto;
  padding: 28px;
  background: var(--surface);
  border: 1px solid var(--border-medium);
  border-radius: var(--r-lg);
  box-shadow: var(--inset-machined), var(--shadow-auth);
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.auth-card__head {
  display: flex;
  align-items: center;
  gap: 14px;
}

.auth-emblem {
  width: 44px;
  height: 44px;
  border-radius: 10px;
  object-fit: cover;
  border: 1px solid var(--border-medium);
  background: #1A1E26;
  flex-shrink: 0;
  display: block;
}

.auth-card__title {
  font-size: 18px;
  font-weight: 600;
  color: var(--ink);
}

.auth-card__sub {
  font-size: 13px;
  color: var(--ink-meta);
  margin-top: 2px;
}

.kdf-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.kdf-cell {
  background: var(--well);
  border: 1px solid var(--border);
  border-radius: var(--r-sm);
  padding: 8px 10px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.kdf-cell__k {
  font-size: 12px;
  color: var(--ink-meta);
}

.kdf-cell__v {
  font-size: 12px;
  color: var(--ink);
  font-weight: 500;
}

.auth-tabs {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 3px;
  padding: 3px;
  background: var(--well);
  border: 1px solid var(--border);
  border-radius: var(--r-md);
}

.auth-tab {
  appearance: none;
  border: none;
  background: transparent;
  color: var(--ink-2);
  font-size: 12.5px;
  font-weight: 500;
  padding: 8px 6px;
  border-radius: var(--r-sm);
  cursor: pointer;
  text-align: center;
  transition: background 0.14s ease, color 0.14s ease;
}

.auth-tab:hover {
  color: var(--ink);
}

.auth-tab.is-active {
  background: var(--elevated);
  color: var(--ink);
  font-weight: 600;
  box-shadow: inset 0 0 0 1px var(--border-medium);
}

.auth-form {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.auth-card__foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  padding-top: 12px;
  border-top: 1px solid var(--border);
}

/* Forms & Inputs */
.subpanel {
  background: var(--well);
  border: 1px solid var(--border);
  border-radius: var(--r-md);
  padding: 14px;
  margin-bottom: 14px;
}

.subpanel--inset {
  margin: 14px 18px 0;
}

.stack-form {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.grid-form {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 12px;
  align-items: end;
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
  flex-wrap: wrap;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
}

.field--id {
  flex: 0 1 290px;
  min-width: 210px;
}

.field--grow {
  flex: 1 1 280px;
  min-width: 210px;
}

.field--end {
  display: flex;
  justify-content: flex-end;
}

.field__label {
  font-size: 12px;
  font-weight: 500;
  color: var(--ink-2);
}

.input {
  width: 100%;
  min-height: 36px;
  padding: 6px 10px;
  border-radius: var(--r-md);
  border: 1px solid var(--border-medium);
  background: var(--bg);
  color: var(--ink);
  font-size: 13.5px;
  transition: border-color 0.14s ease;
}

.input:focus {
  outline: none;
  border-color: var(--accent);
}

.input::placeholder {
  color: var(--ink-meta);
}

.input-action-row {
  display: flex;
  gap: 8px;
  align-items: center;
}

.inline-pair {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}

.inline-pair-wide {
  display: grid;
  grid-template-columns: minmax(0, 2.2fr) minmax(0, 1fr);
  gap: 10px;
  align-items: end;
}

.reset-readout {
  min-height: 36px;
  padding: 7px 10px;
  border-radius: var(--r-md);
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--accent-text);
  font-size: 13px;
  display: flex;
  align-items: center;
}

.advanced-epoch {
  margin-top: 2px;
  font-size: 12px;
  color: var(--ink-meta);
}

.advanced-epoch summary {
  cursor: pointer;
  user-select: none;
  padding: 2px 0;
}

.advanced-epoch[open] summary {
  margin-bottom: 6px;
  color: var(--ink-2);
}

/* Asymmetric 8:4 Master Grid */
.master-grid {
  display: grid;
  grid-template-columns: minmax(0, 8fr) minmax(0, 4fr);
  gap: 16px;
  align-items: start;
}

.master-left,
.master-right {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}

/* Dual-Cycle Pool Groups & 28-Segment Tick-Bar Gauges */
.pool-stack {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.pool-group {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.pool-group + .pool-group {
  padding-top: 16px;
  border-top: 1px solid var(--border);
}

.pool-group__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}

.pool-group__title {
  font-size: 14.5px;
  font-weight: 600;
  color: var(--ink);
}

.pool-group__sub {
  font-size: 12px;
  color: var(--ink-meta);
  margin-top: 1px;
}

.chambers-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.chamber {
  background: var(--well);
  border: 1px solid var(--border);
  border-radius: var(--r-md);
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
}

.chamber__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.chamber__name {
  font-size: 13.5px;
  font-weight: 500;
  color: var(--ink-2);
}

.chamber__metrics {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}

.big-pct-wrap {
  display: flex;
  align-items: baseline;
  gap: 5px;
}

.big-pct {
  font-size: 32px;
  font-weight: 600;
  line-height: 1;
  letter-spacing: -0.03em;
  color: var(--ink);
}

.big-pct__unit {
  font-size: 12px;
  color: var(--ink-meta);
}

.used-readout {
  font-size: 13px;
  color: var(--ink-2);
}

.tick-gauge-wrap {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.tick-gauge {
  display: grid;
  grid-template-columns: repeat(28, minmax(0, 1fr));
  gap: 3px;
  padding: 5px;
  background: var(--recess);
  border: 1px solid var(--border);
  border-radius: var(--r-sm);
}

.tick-seg {
  height: 18px;
  border-radius: 2px;
  background: var(--slot-empty);
}

.tick-seg--L1 { background: var(--tier-l1); }
.tick-seg--L2 { background: var(--tier-l2); }
.tick-seg--L3 { background: var(--tier-l3); }
.tick-seg--L4 { background: var(--tier-l4); }
.tick-seg--L5 { background: var(--tier-l5); }
.tick-seg--L6 { background: var(--tier-l6); }

.tick-scale {
  display: flex;
  justify-content: space-between;
  font-size: 12px;
  color: var(--ink-meta);
  line-height: 1.1;
  padding: 0 2px;
}

.chamber__pace {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 5px 9px;
  border-radius: var(--r-sm);
  background: var(--accent-soft);
  border: 1px solid var(--accent-border);
  color: var(--accent-text);
  font-size: 12px;
}

.chamber__pace strong {
  font-weight: 600;
}

.chamber__foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  padding-top: 8px;
  border-top: 1px solid var(--border);
  font-size: 12px;
  color: var(--ink-2);
  margin-top: auto;
}

.chamber__clock {
  color: var(--ink-meta);
}

.gauge-footnote {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px solid var(--border);
}

.legend-inline {
  display: inline-flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

.legend-item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--ink-2);
}

/* Reconciliation Optical Ruler */
.recon-item {
  background: var(--well);
  border: 1px solid var(--border);
  border-radius: var(--r-md);
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.recon-item--alert {
  border-color: var(--alert-border);
}

.recon-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

.recon-header__title {
  font-size: 14px;
  font-weight: 600;
  color: var(--ink);
}

.ruler-track {
  height: 24px;
  background: var(--recess);
  border: 1px solid var(--border-medium);
  border-radius: var(--r-sm);
  padding: 3px;
  display: flex;
  align-items: stretch;
  overflow: hidden;
}

.ruler-svg {
  width: 100%;
  height: 100%;
  display: block;
}

.ruler-ticks {
  display: flex;
  justify-content: space-between;
  font-size: 12px;
  color: var(--ink-meta);
  margin-top: -4px;
}

.ruler-stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}

.ruler-stat-cell {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--r-sm);
  padding: 8px 10px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.ruler-stat-cell__label {
  font-size: 12px;
  color: var(--ink-meta);
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.ruler-stat-cell__val {
  font-size: 17px;
  font-weight: 600;
  color: var(--ink);
}

.recon-legend {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  font-size: 12px;
  color: var(--ink-2);
}

.alert-strip {
  padding: 10px 12px;
  border-radius: var(--r-sm);
  border: 1px solid var(--alert-border);
  background: var(--alert-bg);
  color: var(--alert-ink);
  font-size: 13px;
  display: flex;
  align-items: flex-start;
  gap: 8px;
  line-height: 1.45;
}

/* Right Column KPI Ledger */
.kpi-list {
  display: flex;
  flex-direction: column;
}

.kpi-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 18px;
  border-bottom: 1px solid var(--border);
}

.kpi-row:last-child {
  border-bottom: none;
}

.kpi-row__meta {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.kpi-label {
  font-size: 13.5px;
  font-weight: 500;
  color: var(--ink);
}

.kpi-hint {
  font-size: 12px;
  color: var(--ink-meta);
}

.kpi-value {
  font-size: 24px;
  font-weight: 600;
  letter-spacing: -0.025em;
  color: var(--ink);
  white-space: nowrap;
}

.kpi-value--compact {
  font-size: 18px;
}

/* Active Cooperative Lease Card */
.lease-panel {
  border-left: 3px solid var(--tier-l2);
}

.lease-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.lease-card + .lease-card {
  padding-top: 12px;
  border-top: 1px solid var(--border);
}

.lease-clock-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}

.lease-clock {
  font-size: 30px;
  font-weight: 600;
  line-height: 1;
  letter-spacing: -0.03em;
  color: var(--ink);
}

.bar-svg {
  display: block;
  width: 100%;
  height: auto;
}

.kv-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding-top: 10px;
  border-top: 1px solid var(--border);
}

.kv-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 13px;
}

.kv-row__k {
  color: var(--ink-meta);
}

.kv-row__v {
  color: var(--ink);
  font-weight: 500;
  text-align: right;
}

.privacy-note-box {
  margin-top: 12px;
  padding: 9px 11px;
  border-radius: var(--r-sm);
  background: var(--well);
  border: 1px solid var(--border);
  font-size: 12px;
  color: var(--ink-meta);
  display: flex;
  align-items: flex-start;
  gap: 7px;
  line-height: 1.45;
}

.privacy-note-box__icon {
  margin-top: 2px;
}

/* Enrollment Code Bay */
.code-callout {
  padding: 11px 12px;
  border-radius: var(--r-md);
  background: var(--recess);
  border: 1px dashed var(--accent-border);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.code-callout__meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 12px;
  color: var(--ink-meta);
}

.mono-code {
  font-size: 12.5px;
  word-break: break-all;
  color: var(--accent-text);
}

/* Data Tables & Family Seats Matrix */
.table-wrap {
  overflow-x: auto;
}

.data-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 13.5px;
}

.data-table th {
  text-align: left;
  font-size: 12px;
  font-weight: 500;
  color: var(--ink-meta);
  padding: 10px 16px;
  background: var(--well);
  border-bottom: 1px solid var(--border);
  white-space: nowrap;
}

.data-table td {
  padding: 12px 16px;
  border-bottom: 1px solid var(--border);
  vertical-align: middle;
}

.data-table tbody tr:last-child td {
  border-bottom: none;
}

.data-table tbody tr:hover {
  background: var(--well);
}

.seat-user {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 185px;
}

.seat-user__name {
  font-size: 14px;
  font-weight: 500;
  color: var(--ink);
  display: block;
}

.seat-user__hash {
  font-size: 12px;
  color: var(--ink-meta);
  display: block;
}

.monogram {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: var(--elevated);
  border: 1px solid var(--border-medium);
  color: var(--ink);
  font-size: 13px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.monogram--sm {
  width: 26px;
  height: 26px;
  font-size: 12px;
}

.usage-cell {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 148px;
}

.usage-cell__bar {
  width: 124px;
}

.table-foot {
  padding: 10px 18px;
  border-top: 1px solid var(--border);
  background: var(--well);
  font-size: 12px;
  color: var(--ink-meta);
  display: flex;
  align-items: center;
  gap: 8px;
}

.devices-tray {
  padding: 14px 18px;
  border-top: 1px solid var(--border);
}

.chip-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 8px;
}

.device-chip {
  background: var(--well);
  border: 1px solid var(--border);
  border-radius: var(--r-md);
  padding: 6px 10px;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 12.5px;
  color: var(--ink);
}

/* Split Grids */
.split-5-7 {
  display: grid;
  grid-template-columns: minmax(0, 5fr) minmax(0, 7fr);
  gap: 16px;
  align-items: stretch;
}

.chat-slot {
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.two-col-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
  align-items: stretch;
}

.owner-stack {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.stack-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

/* Democratic Vote Cards */
.vote-card {
  background: var(--well);
  border: 1px solid var(--border);
  border-radius: var(--r-md);
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.vote-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

.vote-card__who {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
  font-weight: 600;
  color: var(--ink);
}

.vote-card__target {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  padding: 8px 10px;
  border-radius: var(--r-sm);
  background: var(--surface);
  border: 1px solid var(--border);
  font-size: 13px;
}

.vote-card__delta {
  color: var(--accent-text);
  font-weight: 600;
}

.vote-reason {
  padding: 8px 11px;
  border-radius: var(--r-sm);
  border-left: 2.5px solid var(--accent);
  background: var(--accent-soft);
  font-size: 13.5px;
  color: var(--ink);
  line-height: 1.45;
}

.ballot-row {
  display: flex;
  gap: 4px;
  align-items: center;
}

.ballot-slot {
  flex: 1 1 0;
  height: 8px;
  border-radius: 2px;
  background: var(--slot-empty);
}

.ballot-slot--yes {
  background: var(--accent);
}

.ballot-slot--no {
  background: var(--tier-l5);
}

.ballot-slot--quorum {
  box-shadow: inset -2px 0 0 var(--border-strong);
}

.vote-card__meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 12px;
  color: var(--ink-meta);
}

/* E2EE 6-Member Group Chat */
.chat-panel-body {
  display: flex;
  flex-direction: column;
  gap: 10px;
  flex: 1 1 auto;
}

.chat-layout {
  display: grid;
  grid-template-columns: 196px minmax(0, 1fr);
  gap: 12px;
  flex: 1 1 auto;
  min-height: 310px;
}

.chat-sidebar {
  background: var(--well);
  border: 1px solid var(--border);
  border-radius: var(--r-md);
  padding: 8px;
  overflow-y: auto;
  max-height: 390px;
}

.room-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.chat-room-btn {
  width: 100%;
  text-align: left;
  padding: 9px 10px;
  border-radius: var(--r-sm);
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--ink);
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 2px;
  transition: border-color 0.14s ease, background 0.14s ease;
}

.chat-room-btn:hover {
  border-color: var(--border-strong);
}

.chat-room-btn--active {
  border-color: var(--accent-border);
  background: var(--accent-soft);
}

.chat-room-btn__name {
  font-size: 13px;
  font-weight: 600;
  color: var(--ink);
  line-height: 1.3;
}

.chat-main {
  display: flex;
  flex-direction: column;
  border: 1px solid var(--border);
  border-radius: var(--r-md);
  background: var(--well);
  overflow: hidden;
  min-width: 0;
}

.chat-messages {
  flex: 1 1 auto;
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-height: 240px;
  max-height: 332px;
  overflow-y: auto;
}

.chat-msg {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  max-width: 90%;
}

.chat-msg--mine {
  align-self: flex-end;
  flex-direction: row-reverse;
}

.chat-msg__content {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.chat-msg--mine .chat-msg__content {
  align-items: flex-end;
}

.chat-msg__head {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 12px;
  color: var(--ink-meta);
}

.chat-msg__author {
  font-weight: 500;
  color: var(--ink-2);
}

.chat-bubble {
  padding: 8px 11px;
  border-radius: var(--r-md);
  background: var(--surface);
  border: 1px solid var(--border);
  font-size: 13.5px;
  color: var(--ink);
  line-height: 1.45;
  word-break: break-word;
}

.chat-bubble--mine {
  border-color: var(--accent-border);
  background: var(--accent-soft);
}

.chat-bubble--quota {
  border-color: var(--accent-border);
  background: var(--surface);
  border-left-width: 3px;
}

.chat-composer {
  display: flex;
  gap: 8px;
  padding: 10px;
  border-top: 1px solid var(--border);
  background: var(--surface);
  align-items: center;
}

/* Owner Insights Locked Notice & Proportional Distribution Bars */
.owner-locked {
  padding: 40px 24px;
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
}

.lock-medallion {
  width: 48px;
  height: 48px;
  border-radius: 10px;
  background: var(--well);
  border: 1px solid var(--border-medium);
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--ink-2);
}

.owner-locked__title {
  font-size: 16px;
  font-weight: 600;
  color: var(--ink);
}

.owner-locked__desc {
  max-width: 560px;
  font-size: 14px;
  color: var(--ink-2);
  line-height: 1.55;
}

.dist-card {
  background: var(--well);
  border: 1px solid var(--border);
  border-radius: var(--r-md);
  padding: 11px 13px;
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.dist-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 13.5px;
}

.dist-card__track {
  height: 12px;
  background: var(--recess);
  border: 1px solid var(--border);
  border-radius: 3px;
  padding: 2px;
  overflow: hidden;
}

.dist-card__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  font-size: 12px;
  color: var(--ink-meta);
}

.list-item {
  background: var(--well);
  border: 1px solid var(--border);
  border-radius: var(--r-md);
  padding: 10px 13px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 13.5px;
}

/* 30-Day Trend SVG Chart */
.svg-chart-host {
  width: 100%;
  min-height: 224px;
  background: var(--well);
  border: 1px solid var(--border);
  border-radius: var(--r-md);
  padding: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.trend-svg {
  width: 100%;
  height: auto;
  display: block;
}

.chart-grid-line {
  stroke: var(--border);
  stroke-width: 1;
  stroke-dasharray: 3 3;
}

.chart-axis-text {
  fill: var(--ink-meta);
  font-size: 12px;
  font-family: "Cascadia Mono", Consolas, ui-monospace, monospace;
}

.chart-line {
  fill: none;
  stroke: var(--accent);
  stroke-width: 2.25;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.chart-dot {
  fill: var(--surface);
  stroke: var(--accent);
  stroke-width: 2;
}

.chart-hit {
  fill: transparent;
}

/* Collapsible Keyring Drawer */
.keyring-panel--priority {
  order: -1;
  border-color: var(--accent-border);
}

.keyring-trigger {
  appearance: none;
  width: 100%;
  border: none;
  background: transparent;
  color: inherit;
  padding: 13px 18px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  text-align: left;
  cursor: pointer;
  transition: background 0.14s ease;
}

.keyring-trigger:hover {
  background: var(--well);
}

.keyring-trigger__left,
.keyring-trigger__right {
  display: inline-flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
}

.keyring-chevron {
  color: var(--ink-meta);
  transition: transform 0.16s ease;
}

.keyring-trigger[aria-expanded="true"] .keyring-chevron {
  transform: rotate(180deg);
}

.keyring-body {
  border-top: 1px solid var(--border);
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.keyring-intro {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.empty-hint {
  color: var(--ink-meta);
  font-size: 13.5px;
  padding: 14px 4px;
}

.footer {
  padding: 14px 24px 24px;
  border-top: 1px solid var(--border);
  color: var(--ink-meta);
  font-size: 12px;
  text-align: center;
}

/* Responsive Breakpoints */
@media (max-width: 1180px) {
  .master-grid,
  .split-5-7,
  .two-col-grid {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 980px) {
  .app-shell {
    flex-direction: column;
  }

  .app-rail {
    position: static;
    width: 100%;
    border-right: none;
    border-bottom: 1px solid var(--border);
    overflow-y: visible;
  }

  .rail-top {
    display: flex;
    flex-direction: column;
  }

  .rail-brand {
    height: auto;
    padding: 12px 16px;
  }

  .rail-nav {
    flex-direction: row;
    overflow-x: auto;
    padding: 8px 12px;
    gap: 4px;
  }

  .rail-nav__link {
    height: 34px;
    padding: 0 10px;
    font-size: 13.5px;
  }

  .rail-nav__link.is-active::before {
    left: 8px;
    right: 8px;
    top: auto;
    bottom: 0;
    width: auto;
    height: 2px;
  }

  .rail-bottom {
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
    padding: 8px 16px;
    flex-wrap: wrap;
  }

  .rail-policy {
    flex-direction: row;
    gap: 12px;
  }

  .rail-vault-btn {
    width: auto;
  }

  .app-main {
    margin-left: 0;
    min-height: auto;
  }

  .telemetry-bar {
    padding: 8px 16px;
  }

  .canvas {
    padding: 16px 16px 28px;
  }
}

@media (max-width: 720px) {
  .chambers-grid,
  .ruler-stats,
  .kdf-grid,
  .inline-pair-wide,
  .chat-layout {
    grid-template-columns: 1fr;
  }

  .auth-tabs {
    grid-template-columns: 1fr;
  }

  .chat-sidebar {
    max-height: 130px;
  }

  .room-list {
    flex-direction: row;
    overflow-x: auto;
  }

  .chat-room-btn {
    min-width: 156px;
  }

  .tick-gauge {
    gap: 2px;
    padding: 4px;
  }

  .tick-seg {
    height: 15px;
  }
}
`;

export const DASHBOARD_JS = `// ============================================================================
// agy-family-control v2.0 Zero-Knowledge Browser SPA (/app.js)
// Direction 1 · Slate Instrument (精密光学仪器)
// Bilingual (zh-CN Default + Instant 中文 / EN Switch)
// Dual-Key WebCrypto (Family Shared Key + Owner Master Key + ECDH P-256 Sealed-Box)
// 6-Tier Usage Alerts · Anti-Carpool Reconciliation · Majority Voting · 6-Member E2EE Chat
// Zero external requests, zero inline styles/scripts, zero innerHTML, built-in ?demo=1 preview
// ============================================================================

const enc = new TextEncoder();
const dec = new TextDecoder();

const LOCALE_STORAGE_KEY = "agy_fc_locale";
const THEME_STORAGE_KEY = "agy_fc_theme";
const ADMIN_TOKEN_SESSION_KEY = "agy_fc_admin_token";
const MEMBER_SESSION_KEY = "agy_fc_member_session";
const INACTIVITY_LOCK_MS = 15 * 60 * 1000;
const TICK_COUNT = 28;
const EN_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MEMBER_PALETTE = ["#2DD4BF", "#0EA5E9", "#10B981", "#818CF8", "#EAB308", "#38BDF8"];
const LEASE_TOTAL_SEC = 180;

export const QUOTA_ALERT_TIERS = [
  { id: "L1", maxExclusivePct: 50, colorHex: "#10B981", zh: "L1 充裕", en: "L1 Plenty" },
  { id: "L2", maxExclusivePct: 70, colorHex: "#0EA5E9", zh: "L2 正常", en: "L2 Steady" },
  { id: "L3", maxExclusivePct: 85, colorHex: "#EAB308", zh: "L3 注意", en: "L3 Notice" },
  { id: "L4", maxExclusivePct: 95, colorHex: "#F97316", zh: "L4 预警", en: "L4 Warning" },
  { id: "L5", maxExclusivePct: 100, colorHex: "#EF4444", zh: "L5 告警", en: "L5 Critical" },
  { id: "L6", maxExclusivePct: Infinity, colorHex: "#BE123C", zh: "L6 已锁定", en: "L6 Locked" },
];

export function classifyQuotaAlertTier(usedPct) {
  const pct = Math.max(0, Number(usedPct || 0));
  for (const tier of QUOTA_ALERT_TIERS) {
    if (pct < tier.maxExclusivePct) return tier;
  }
  return QUOTA_ALERT_TIERS[QUOTA_ALERT_TIERS.length - 1];
}

// ============================================================================
// Complete Bilingual Dictionary (100% Key Parity: zh-CN & en)
// NOTE: Strictly zero raw canonical bucket identifiers in visible copy.
// ============================================================================
export const I18N = {
  "zh-CN": {
    docTitle: "家庭配额与护栏中心 · 零知识管理控制台",
    brandTitle: "家庭配额控制",
    brandSubtitle: "精密配额仪表台",
    navAria: "主导航",
    navSectionsAria: "控制台分区",
    collabAria: "协同决策与加密群聊",
    chatRoomsAria: "群聊房间",
    navOverview: "实时总览",
    navSeats: "家庭席位",
    navVotes: "民主投票",
    navChat: "加密群聊",
    navOwner: "主号洞察",
    navKeyring: "密钥箱设置",
    railPolicyLine1: "不含 Flow 积分",
    railPolicyLine2: "仅护栏提醒 · 不自动降档",

    modeConnecting: "连接中…",
    modeDemo: "离线演示模式",
    modeNeedAdminToken: "需输入加密密钥解锁",
    modeNeedBootstrap: "待首次初始化",
    modeAdminTokenOk: "管理员令牌已验证",
    modeOwnerKeyOk: "主号管理员已解锁",
    modeFamilyKeyOk: "家庭共享密钥 · 成员视图",
    modeCfAccessOk: "Cloudflare Access 已验证",
    vaultLocked: "未解锁密钥箱（密文视图）",
    vaultUnlocked: "密钥箱已解锁（内存解密）",
    keyringChipLocked: "未解锁",
    keyringChipUnlocked: "已解锁",
    btnExpand: "展开",
    btnCollapse: "收起",
    btnPrivacyBlur: "防窥模糊",
    btnPrivacyBlurOn: "已开启防窥",
    btnSignOutToken: "退出登录",
    btnDemoPreview: "离线演示",
    btnExitDemo: "退出演示",
    btnLangSwitchLabel: "中文 / EN",
    btnLangSwitchTitle: "当前：简体中文（点击切换为 English）",
    btnTheme: "主题",
    btnThemeAria: "切换亮色或暗色主题",
    btnRefresh: "刷新",
    btnShow: "显示",
    btnHide: "隐藏",

    adminAuthTitle: "零知识双密钥加密解锁",
    adminAuthSub: "家庭共享密钥 · 主号管理员密钥 · 部署令牌",
    adminAuthDesc: "明文密钥仅留在浏览器内存参与本地 PBKDF2-600k 派生，绝不上传服务端。成员输入家庭共享密钥可实时查看各席位整体用量（不可见模型与使用时间）；主号输入管理员主密钥可额外解密各账号模型分布。",
    kdfLabelAlgo: "本地密钥派生",
    kdfLabelCipher: "端到端加密信封",
    authDemoHint: "想先浏览精密仪表台与离线交互？",
    btnOpenDemo: "打开离线演示",
    tabAuthFamily: "家庭共享密钥",
    tabAuthOwner: "主号管理员密钥",
    tabAuthToken: "部署管理员令牌",
    familyKeyLoginLabel: "家庭共享密钥（同家庭一致 · 仅本地派生）",
    familyKeyLoginPlaceholder: "输入 agy-fam-v1-… 家庭共享密钥",
    btnUnlockFamilyView: "解锁成员实时视图",
    ownerKeyLoginLabel: "家庭主号管理员密钥（仅主号持有）",
    ownerKeyLoginPlaceholder: "输入 agy-own-v2-… 主号管理员密钥",
    btnUnlockOwnerView: "解锁主号管理员视图",
    adminTokenLabel: "控制台管理员令牌 (Break-Glass)",
    adminTokenPlaceholder: "粘贴高熵 DASHBOARD_ADMIN_TOKEN…",
    btnUnlockDashboard: "解锁控制台",

    driftTitle: "反拼车账实差额 / 幽灵掉额告警：",
    driftDesc: "检测到 Antigravity 官方总剩余额度下降幅度明显大于已装插件成员回传的消耗总和，可能存在未装插件席位或其他设备正在消耗额度。",

    keyringTitle: "本地 WebCrypto 端到端加密密钥箱（仅驻留内存 · 15 分钟自动锁）",
    keyringDesc: "PBKDF2-HMAC-SHA256（600,000 次迭代）→ HKDF-SHA256 → AES-256-GCM 与 ECDH P-256 非对称信封。明文密钥永不离开浏览器内存。",
    btnGenPasskey: "生成全新 256 位口令",
    btnSetupDualKeys: "配置 / 轮换双密钥",
    btnLockVault: "锁定并擦除内存",
    familyIdLabel: "家庭组 ID",
    passkeyLabel: "家庭共享口令 (Family Key)",
    btnUnlockVault: "派生密钥并本地解密",
    dualKeySetupTitle: "主号双密钥初始化 / 轮换（ECDH P-256 非对称模型隔离）",
    dualKeySetupDesc: "一键生成家庭共享密钥与主号管理员密钥。服务端仅保存加盐校验哈希与公钥，零明文密钥落库。",
    dualKeyFamilyOutLabel: "家庭共享密钥（发给家庭成员）",
    dualKeyOwnerOutLabel: "主号管理员密钥（仅主号私存）",
    btnGenDualKeys: "生成一对新密钥",
    btnSaveDualKeys: "加密写入并生效",

    bootTitle: "首次自建家庭中心初始化",
    bootDesc: "当前 D1 数据库尚未创建家庭组。请使用浏览器本地派生的盲化 ID 完成零知识家庭组初始化。",
    bootEmailLabel: "您的 Antigravity 账号邮箱（仅本地计算盲化哈希，绝不上传）",
    bootNickLabel: "管理员显示昵称（浏览器本地端到端加密）",
    bootNickPlaceholder: "管理员（主账号）",
    bootPrivacyLabel: "隐私模式",
    bootPrivacyStrict: "严格端到端加密（推荐 · 加密模型明细与成员备注）",
    bootPrivacyStd: "匿名哈希标准模式（适合小团队模型聚合统计）",
    btnBootstrap: "初始化家庭中心",

    kpiTodayCost: "当前窗口整体已用",
    kpiTodaySteps: "插件回传 / 未归因差额",
    kpiReconHint: "与官方总消耗实时比对",
    kpiMembersCount: "授权席位 / 已装插件",
    kpiSeatsHintAllOk: "所有授权席位均已装载插件",
    kpiSeatsHintMissingSuffix: " 位授权席位尚未装载插件",
    kpiPendingGrants: "进行中提额民主投票",
    kpiGrantsHint: "授权成员过半同意生效",
    kpiGrantsHintQuorumPrefix: "需过半同意（",
    kpiGrantsHintQuorumSuffix: " 票）",

    poolTitleGemini: "Gemini 模型",
    poolSubGemini: "覆盖 Gemini 4 Neon / Gemini Pro / Flash 等 Google 模型",
    poolTitle3p: "Claude / GPT 第三方模型",
    poolSub3p: "覆盖 Claude Opus / Sonnet、GPT 等第三方模型",
    poolTitleArgon: "扩展推理模型",
    poolSubArgon: "扩展推理专用配额池",
    poolTitleOther: "其他 Antigravity 配额",
    poolSubOther: "实时追踪的额外限额窗口",
    poolShortGemini: "Gemini 模型",
    poolShort3p: "Claude / GPT",
    window5h: "5小时限额",
    windowWeekly: "周限额（7天滚动）",
    windowDefault: "当前周期",
    bucketOpt3p5h: "Claude / GPT 第三方模型 · 5小时限额",
    bucketOpt3pWeekly: "Claude / GPT 第三方模型 · 周限额（7天滚动）",
    bucketOptGemini5h: "Gemini 模型 · 5小时限额",
    bucketOptGeminiWeekly: "Gemini 模型 · 周限额（7天滚动）",
    bucketShort3p5h: "Claude / GPT 5小时",
    bucketShort3pWeekly: "Claude / GPT 周限额",
    bucketShortGemini5h: "Gemini 5小时",
    bucketShortGeminiWeekly: "Gemini 周限额",

    reconTitle: "反拼车账实对账光学标尺",
    reconDesc: "实时比对官方总消耗与已装插件家庭成员回传消耗之和，若出现偏差或零步数掉额立即标示斜纹告警段。",
    reconOkPill: "账实一致",
    reconWarnPill: "轻微偏差",
    reconAlertPill: "疑似未装插件消耗",
    reconGhostPill: "幽灵掉额告警",
    reconEmpty: "等待已装插件成员回传当前 Antigravity 窗口采样数据。",
    reconOfficialLbl: "官方总已用",
    reconReportedLbl: "已装插件回传",
    reconGapLbl: "未归因差额",
    reconSuspectHint: "检测到差额，未装插件席位：",
    reconSuspectNote: "。系统不猜测个人具体用量，建议提醒装载插件。",
    reconRulerAria: "账实对账光学标尺",

    bucketsTitle: "Antigravity 双周期精密配额仪",
    bucketsDesc: "仅追踪 Antigravity 额度（不含 Flow 积分），按 6 档多色标尺实时预警，绝不自动降档模型。",
    policyRevPrefix: "策略版本 #",
    remainUnit: "剩余",
    usedPrefix: "已用 ",
    dailyPaceLabel: "日均建议可用",
    resetsPrefix: "重置：",
    resetTodayPrefix: "今日 ",
    resetTomorrowPrefix: "次日 ",
    untouchedFull: "未使用（满额 100%）",
    elasticFrozenTag: "弹性池已冻结 (<20%)",
    gaugeLegendRemain: "亮色刻度表示剩余可用",
    gaugeLegendUsed: "暗槽刻度表示当前已用",
    gaugeScaleCaption: "28 格精密光学标尺 · 不自动降档",

    leasesTitle: "180 秒防撞车协同租约",
    leasesDesc: "协议层自动隐去发起账号 ID 与启动时刻，仅提示成员错峰发起重型并发任务。",
    leasesActiveSuffix: " 个活跃",
    leasesEmpty: "当前无正在运行的 /swarm 或 /goal 高负载租约，可正常发起任务。",
    leaseRemainPrefix: "剩余 ",
    leaseRemainSuffix: " / 180 秒",
    leaseKeyPool: "占用模型池",
    leaseKeyWindow: "限额窗口",
    leaseKeyKind: "并发类型",
    leaseKeyBurn: "预估速率",
    leaseAutoExpiresPrefix: "自动到期：",
    leasePillTag: "180秒租约",
    perMinUnit: "/分钟",
    workloadInteractive: "交互对话",
    workloadHeavyGoal: "长程 /goal 任务",
    workloadHeavySwarm: "多代理 /swarm 并发",

    enrollTitle: "15 分钟一次性设备绑定码",
    enrollDesc: "服务端仅存 SHA-256 哈希。客户端通过 Ed25519 非对称公钥完成绑定，零共享密钥留存。",
    btnIssueEnroll: "生成 15 分钟绑定码",
    btnCopyCode: "复制绑定码",
    enrollDemoExpiry: "15 分钟内有效（服务端仅存 SHA-256）",
    enrollLiveExpiryPrefix: "有效期 15 分钟（",
    enrollLiveExpirySuffix: "）",

    seatClaimTitle: "认领您的家庭席位（用于提额民主投票与 6 人群聊）",
    seatClaimDesc: "普通查看家庭实时整体用量无需认领；参与过半同意提额投票或进入 6 人群聊前，请从 Antigravity 插件点击免密直达网站，或在下方选择席位并输入 6 位个人 PIN 码。",
    seatClaimSelectLabel: "选择您的家庭席位",
    seatClaimPinLabel: "6 位个人成员 PIN 码",
    btnClaimSeat: "验证并绑定席位",

    grantsTitle: "单窗口临时提额民主表决",
    grantsDesc: "仅限授权成员参与，一人一票且同意过半即在 100ms 内开放本窗口限额，到期自动恢复。",
    btnNewGrant: "+ 发起提额申请",
    grantBlindIdLabel: "成员盲化 ID（64 位十六进制）",
    grantBlindIdPlaceholder: "选择或粘贴 64 位盲化哈希 ID",
    grantBucketLabel: "目标模型与限额窗口",
    grantResetLabel: "自动匹配的窗口重置时间",
    grantResetAdvanced: "高级：查看 / 调整 UTC 毫秒时间戳",
    grantExtraPctLabel: "额外额度 (%)",
    grantReasonLabel: "用途说明（端到端加密 · 供授权成员投票参考）",
    grantReasonPlaceholder: "例如：正在收尾发版前全量回归测试",
    btnSubmitGrant: "提交提额申请",
    grantsEmpty: "当前窗口周期内暂无临时提额申请单。",
    grantsNeedClaimHint: "单窗口提额投票仅限拥有 Antigravity 使用权限的家庭成员查看与参与。请在上方认领您的授权席位（或从插件免密直达）。",
    grantWindowResetPrefix: "窗口重置：",
    grantNoteLocked: "加密用途说明未解锁",
    grantVoteTalliesPrefix: "同意 ",
    grantVoteTalliesNeed: " / 需 ",
    grantVoteTalliesTotal: "（",
    grantVoteTalliesSuffix: " 位有权限 · 反对 ",
    btnVoteApprove: "同意开放",
    btnVoteReject: "拒绝",
    grantStatusApproved: "已通过开放",
    grantStatusRejected: "未通过已拒",
    grantStatusExpired: "已超时失效",
    grantStatusPending: "投票中",

    chatTitle: "家庭 6 人端到端加密群聊",
    chatDesc: "房间独立 AES-256-GCM 子密钥本地加解密，网页与插件实时互通，支持一键分享当前配额快照。",
    chatE2eeBadge: "E2EE 加密",
    btnNewChatRoom: "+ 新建群聊",
    chatRoomNameLabel: "群聊名称（端到端加密）",
    chatRoomNamePlaceholder: "例如：今晚发版协同小群",
    btnCreateChatRoom: "创建加密群聊",
    chatSelectMembersLabel: "勾选群成员（上限 6 人）",
    chatMsgPlaceholder: "输入加密群聊消息（回车发送）…",
    btnChatShareQuota: "发配额卡",
    btnChatSend: "发送",
    chatRoomsEmpty: "暂无加密群聊，点击右上角新建（最多邀 6 人）。",
    chatMsgsEmpty: "该群聊暂无消息，发一句消息或分享当前配额快照吧。",
    chatMembersUnit: " 人",
    chatQuotaCardPrefix: "[配额快照] ",

    membersTitle: "家庭 6 席位权限与插件装载矩阵",
    membersDesc: "清晰掌握 6 个家庭席位的 Antigravity 授权状态、插件装载健康度、保底弹性额度与当前整体用量。",
    seatsViewOwnerPill: "主号视图 · 可管理策略",
    seatsViewMemberPill: "成员视图 · 已隐藏模型与时刻",
    seatsFootOwner: "当前为主号管理员视图；普通成员使用家庭共享密钥登录时，模型分布与使用时刻将自动严格隐藏。",
    seatsFootMember: "当前处于家庭共享密钥成员视图，仅展示各席位实时整体用量与插件装载健康度，不包含模型或历史时刻。",
    btnAddMember: "+ 授权 / 限制成员槽位",
    memberEmailLabel: "成员邮箱（浏览器本地派生 64 位盲化 ID）",
    memberBlindIdLabel: "或直接填入 64 位盲化 ID",
    memberBlindIdPlaceholder: "解锁密钥箱后输入邮箱将自动填充",
    memberNickLabel: "成员昵称备注（本地端到端加密）",
    memberNickPlaceholder: "例如：林栖（后端开发）",
    memberPolicyLabel: "访问授权策略",
    memberPolicyAuthOpt: "已授权（保底配额 + 公共弹性共享池）",
    memberPolicyRestOpt: "受限号位（0% 额度 · 原位拦截）",
    memberRoleLabel: "成员角色",
    roleMemberOpt: "普通成员 (Member)",
    roleAdminOpt: "管理员 (Admin)",
    memberFloorBurstLabel: "Claude / GPT 5小时保底比例 (%) / 含弹性上限 (%)",
    btnSaveMember: "保存成员与策略",
    thMember: "席位成员（解密昵称 / 盲化 ID）",
    thRolePolicy: "授权状态",
    thPluginInstalled: "插件装载状态",
    thFloorBurst: "保底额度与弹性上限",
    thTodayUsage: "当前整体用量（6 档色）",
    thQuickTune: "快捷策略调优",
    blindPrefix: "盲化号 #",
    roleAdmin: "主号",
    roleMember: "成员",
    policyAuthorized: "已授权",
    policyRestricted: "无权限 (0%)",
    pluginInstalledActive: "已装插件 · 实时回传",
    pluginInstalledIdle: "已装插件 · 静默/离线",
    pluginNotInstalled: "未装插件 · 待提醒",
    pluginNotRequired: "受限席位 · 无需装机",
    restrictedGuardText: "0% 硬护栏（无使用权限）",
    floorLabel: "保底 ",
    burstLabel: " / 上限 ",
    defaultFloorBurstText: "默认保底 25.0% / 上限 50.0%",
    stepsUnit: " 步",
    btnPreset25: "25%/50%",
    btnRestrictZero: "设为受限",
    btnSetPin: "设 6 位 PIN",
    devicesSubhead: "已注册 Ed25519 设备（零主机名 · 零公网 IP）",
    devicesEmpty: "暂无已绑定设备，可在右上角生成 15 分钟一次性绑定码。",
    devicePrefix: "设备 ",
    deviceStatusActive: "正常在线",
    deviceStatusRevoked: "已吊销",

    ownerLockedTitle: "主号专属洞察已加密隔离",
    ownerLockedDesc: "基于零知识 ECDH P-256 非对称密钥隔离机制，家庭共享密钥视图仅展示实时整体配额、匿名防撞车租约与民主投票进度，无法查看各账号模型分布、30 天历史趋势或分页对账明细。",
    trendsTitle: "30 天日预聚合趋势（仅主号可见）",
    trendsDesc: "读取日预聚合卷表（单次加载 D1 总读行 <1,000 行，普通成员不可见历史时间线）。",
    trendsEmpty: "最近 30 天暂无日预聚合账单记录。",
    trendsAria: "30 天日预聚合消耗趋势图",
    modelsTitle: "主号专属：各账号模型分布与用量汇总",
    modelsDesc: "使用主号 ECDH P-256 公钥独立封包，仅主号密钥可解密；仅汇总模型与用量，严禁采集对话内容。",
    modelsLockedHint: "请使用主号管理员密钥 (Owner Master Key) 解锁，即可独家解密各账号的模型分布与用量汇总。",
    member30dSuffix: "（30天合计）",

    eventsTitle: "主号对账明细（按需分页 LIMIT 25）",
    eventsDesc: "仅主号管理员可按需调阅对账，普通家庭成员严格隔离不可访问。",
    btnLoadEvents: "加载最近 25 条事件",
    thEvTime: "发生时间（分钟级）",
    thEvMember: "归属成员",
    thEvBucket: "模型与限额窗口",
    thEvTokensCost: "Token / 等效消耗",
    thEvDetail: "本地 E2EE 解密详情 / 状态",
    eventsEmpty: "点击右上角「加载最近 25 条事件」按需查询对账明细。",
    eventsNoneRecorded: "暂无已刷盘的同步事件明细。",
    pricingPriced: "精确计价",
    pricingProvisional: "旗舰兜底预扣",
    eventBlobLocked: "密文未解锁",

    footerNote: "agy-family-control v0.3.0 · 零知识双密钥家庭配额协同中心 · 严格同源 CSP（零第三方请求）",

    relResettingSoon: "即将重置",
    relInMinutesPrefix: "",
    relInMinutesSuffix: " 分钟后",
    relInHoursMiddle: " 小时 ",
    relInHoursSuffix: " 分后",
    relInDaysMiddle: " 天 ",
    relInDaysHoursSuffix: " 小时",
    relInDaysSuffix: " 天后",

    demoSeat1Name: "陈屿",
    demoSeat2Name: "林栖",
    demoSeat3Name: "沈砚",
    demoSeat4Name: "苏禾",
    demoSeat5Name: "顾言",
    demoSeat6Name: "周明",
    demoDev1Label: "陈屿 · Win11 工作站",
    demoDev2Label: "林栖 · 开发笔记本",
    demoDev3Label: "沈砚 · 桌面终端",
    demoDev4Label: "苏禾 · 便携本",
    demoGrantReason: "发版前完成类型检查与全量回归测试，申请 Claude / GPT 5小时限额临时增加 15%。",
    demoChatRoom1: "家庭配额协同群",
    demoChatRoom2: "发版回归值班组",
    demoChatR1M1: "大家下午好，我刚跑完一轮核心测试，Gemini 池还剩 86%，常规检索优先走 Gemini。",
    demoChatR1M2: "收到，我刚发起了 Claude / GPT 5小时限额 +15% 的临时提额表决，目前 2/3 票，还差一票过半。",
    demoChatR1M3: "已看到申请，我先确认一下并发租约倒计时结束就帮你点同意。",
    demoChatR2M1: "今晚回归清单已同步，多代理 /swarm 租约预计 2 分钟后释放。",
    demoChatR2M2: "好的，等租约释放后我再启动打包验证，避免撞车。",

    msgInvalidAdminToken: "密钥或令牌验证失败，请核对后重试。",
    msgEnterAdminToken: "请输入家庭共享密钥、主号管理员密钥或部署管理员令牌，或点击「打开离线演示」。",
    msgApiStatusPrefix: "控制台接口提示：",
    msgApiStatusTip: "（可点击右上角「离线演示」直接体验完整交互）",
    msgTokenTooShort: "密钥或令牌长度不足，请核对完整粘贴。",
    msgTokenSaved: "凭证已验证并仅存于当前标签页内存/会话，正在加载视图…",
    msgTokenCleared: "已安全退出并擦除本地内存中的所有密钥与会话。",
    msgPasskeyGenerated: "已在浏览器内存中生成全新 256 位家庭共享口令，请务必离线妥善保存。",
    msgVaultLocked: "已从浏览器内存中彻底清零派生的 WebCrypto 密钥。",
    msgNeedIdAndPasskey: "请同时输入家庭组 ID 与家庭共享口令以派生解密密钥。",
    msgVaultUnlocked: "已通过 PBKDF2-600k + HKDF-SHA256 在本地派生家庭加密子密钥。",
    msgDualKeysSaved: "双密钥与主号 ECDH P-256 公钥已安全写入，请立即离线备份。",
    msgDualKeysFail: "双密钥配置失败：",
    msgSeatClaimOk: "席位验证成功，您现在可以参与单窗口提额民主投票与 6 人加密群聊。",
    msgSeatClaimFail: "席位验证失败：",
    msgPinSaved: "已为该成员设置 6 位个人 Web PIN 码（仅存加盐哈希）。",
    msgBootstrapOk: "家庭协同中心初始化成功，关闭页面前请务必保存好家庭共享口令。",
    msgBootstrapFail: "初始化失败：",
    msgEnrollFail: "生成设备绑定码失败：",
    msgEnrollCopied: "已将 15 分钟一次性设备绑定码复制到剪贴板。",
    msgGrantDemoOk: "演示模式：投票已记录并模拟通过休眠 WebSocket 广播。",
    msgGrantLiveOk: "投票/审批已生效并实时推送至在线家庭成员的 Antigravity。",
    msgGrantFail: "提额投票操作失败：",
    msgChatRoomCreated: "加密群聊创建成功。",
    msgChatFail: "群聊操作失败：",
    msgChatLimitMax6: "单个群聊最多只能邀请 6 位家庭成员。",
    msgPolicyDemoOk: "演示模式：成员配额策略已更新。",
    msgPolicyLiveOk: "配额策略已保存并广播至 FamilyHubDO。",
    msgPolicyFail: "策略更新失败：",
    msgNeedValidBlindId: "请先解锁密钥箱以便从邮箱派生 64 位盲化 ID，或直接粘贴 64 位十六进制盲化 ID。",
    msgMemberFail: "保存成员失败：",
    msgEventsFail: "加载事件明细失败：",
    msgAutoLocked: "已超过 15 分钟无操作，系统已自动锁定并擦除内存密钥。",
  },

  en: {
    docTitle: "Family Quota & Guardrail Hub · Zero-Knowledge Console",
    brandTitle: "Family Control",
    brandSubtitle: "Precision Quota Instrument",
    navAria: "Primary navigation",
    navSectionsAria: "Dashboard sections",
    collabAria: "Democratic voting and encrypted group chat",
    chatRoomsAria: "Encrypted chat rooms",
    navOverview: "Live Overview",
    navSeats: "Family Seats",
    navVotes: "Majority Votes",
    navChat: "Encrypted Chat",
    navOwner: "Owner Insights",
    navKeyring: "Keyring Settings",
    railPolicyLine1: "Flow credits excluded",
    railPolicyLine2: "Alerts only · No auto-downgrade",

    modeConnecting: "Connecting…",
    modeDemo: "Offline Demo Mode",
    modeNeedAdminToken: "Key Unlock Required",
    modeNeedBootstrap: "Awaiting Bootstrap",
    modeAdminTokenOk: "Admin Token Verified",
    modeOwnerKeyOk: "Owner Key Unlocked",
    modeFamilyKeyOk: "Family Key · Member View",
    modeCfAccessOk: "Cloudflare Access Verified",
    vaultLocked: "Vault Locked (Ciphertext)",
    vaultUnlocked: "Vault Unlocked (RAM-Only)",
    keyringChipLocked: "Locked",
    keyringChipUnlocked: "Unlocked",
    btnExpand: "Expand",
    btnCollapse: "Collapse",
    btnPrivacyBlur: "Privacy Blur",
    btnPrivacyBlurOn: "Blur Active",
    btnSignOutToken: "Sign Out",
    btnDemoPreview: "Demo Preview",
    btnExitDemo: "Exit Demo",
    btnLangSwitchLabel: "EN / 中文",
    btnLangSwitchTitle: "Current: English (Click to switch to 简体中文)",
    btnTheme: "Theme",
    btnThemeAria: "Toggle light or dark color theme",
    btnRefresh: "Refresh",
    btnShow: "Show",
    btnHide: "Hide",

    adminAuthTitle: "Zero-Knowledge Dual-Key Unlock",
    adminAuthSub: "Family Key · Owner Master Key · Deploy Token",
    adminAuthDesc: "Plaintext keys stay strictly in browser RAM via local PBKDF2-600k derivation and are never uploaded. Family Key unlocks real-time overall seat usage (zero models or timestamps); Owner Master Key unseals per-account model summaries.",
    kdfLabelAlgo: "Key Derivation",
    kdfLabelCipher: "E2EE Envelope",
    authDemoHint: "Want to inspect the instrument console offline first?",
    btnOpenDemo: "Open Offline Demo",
    tabAuthFamily: "Family Shared Key",
    tabAuthOwner: "Owner Master Key",
    tabAuthToken: "Deploy Admin Token",
    familyKeyLoginLabel: "Family Shared Key (Shared across family · Derived locally)",
    familyKeyLoginPlaceholder: "Enter agy-fam-v1-… Family Key",
    btnUnlockFamilyView: "Unlock Member Snapshot",
    ownerKeyLoginLabel: "Family Owner Master Key (Main account only)",
    ownerKeyLoginPlaceholder: "Enter agy-own-v2-… Owner Master Key",
    btnUnlockOwnerView: "Unlock Owner Admin View",
    adminTokenLabel: "Dashboard Admin Token (Break-Glass)",
    adminTokenPlaceholder: "Paste high-entropy DASHBOARD_ADMIN_TOKEN…",
    btnUnlockDashboard: "Unlock Dashboard",

    driftTitle: "Anti-Carpool Reconciliation / Ghost Drop Alert:",
    driftDesc: "Official Antigravity remaining quota dropped noticeably more than the sum reported by installed plugins. An unmonitored seat or external device may be consuming quota.",

    keyringTitle: "Local WebCrypto E2EE Keyring (RAM-Only · 15m Auto-Lock)",
    keyringDesc: "PBKDF2-HMAC-SHA256 (600,000 iter) → HKDF-SHA256 → AES-256-GCM & ECDH P-256 Sealed-Box. Plaintext keys never leave browser memory.",
    btnGenPasskey: "Generate New 256-bit Key",
    btnSetupDualKeys: "Setup / Rotate Dual Keys",
    btnLockVault: "Lock & Zeroize RAM",
    familyIdLabel: "Family ID",
    passkeyLabel: "Family Passkey (Family Key)",
    btnUnlockVault: "Derive Keys & Decrypt",
    dualKeySetupTitle: "Owner Dual-Key Provisioning / Rotation (ECDH P-256 Isolation)",
    dualKeySetupDesc: "Generate a Family Shared Key and an Owner Master Key. Server stores salted verification hashes and public key only.",
    dualKeyFamilyOutLabel: "Family Shared Key (Share with members)",
    dualKeyOwnerOutLabel: "Owner Master Key (Keep strictly private)",
    btnGenDualKeys: "Generate Key Pair",
    btnSaveDualKeys: "Encrypt & Activate",

    bootTitle: "First-Run Self-Hosted Hub Initialization",
    bootDesc: "No family group exists in D1 yet. Initialize your zero-knowledge family group using your locally derived blind ID.",
    bootEmailLabel: "Your Antigravity Account Email (hashed locally, never uploaded)",
    bootNickLabel: "Admin Display Nickname (E2EE encrypted locally)",
    bootNickPlaceholder: "Admin (Owner)",
    bootPrivacyLabel: "Privacy Mode",
    bootPrivacyStrict: "E2EE Strict (Recommended · Encrypted model & member metadata)",
    bootPrivacyStd: "Pseudonymous Standard (Small-team aggregate model reporting)",
    btnBootstrap: "Bootstrap Family Hub",

    kpiTodayCost: "Current Window Pool Used",
    kpiTodaySteps: "Reported / Unattributed Gap",
    kpiReconHint: "Reconciled against official pool",
    kpiMembersCount: "Authorized / Plugin Installed",
    kpiSeatsHintAllOk: "All authorized seats reporting",
    kpiSeatsHintMissingSuffix: " authorized seat missing plugin",
    kpiPendingGrants: "Active Majority Override Votes",
    kpiGrantsHint: "Unlocks on majority approval",
    kpiGrantsHintQuorumPrefix: "Majority needed (",
    kpiGrantsHintQuorumSuffix: " votes)",

    poolTitleGemini: "Gemini Models",
    poolSubGemini: "Google Gemini 4 Neon, Pro & Flash pool",
    poolTitle3p: "Claude / GPT Third-Party",
    poolSub3p: "Claude Opus / Sonnet, GPT & third-party models",
    poolTitleArgon: "Extended Reasoning",
    poolSubArgon: "Dedicated extended reasoning quota pool",
    poolTitleOther: "Additional Antigravity Pools",
    poolSubOther: "Live tracked quota chambers",
    poolShortGemini: "Gemini",
    poolShort3p: "Claude / GPT",
    window5h: "5-Hour Limit",
    windowWeekly: "Weekly Limit (7d)",
    windowDefault: "Current Window",
    bucketOpt3p5h: "Claude / GPT · 5-Hour Limit",
    bucketOpt3pWeekly: "Claude / GPT · Weekly Limit (7d)",
    bucketOptGemini5h: "Gemini · 5-Hour Limit",
    bucketOptGeminiWeekly: "Gemini · Weekly Limit (7d)",
    bucketShort3p5h: "Claude / GPT 5h",
    bucketShort3pWeekly: "Claude / GPT Weekly",
    bucketShortGemini5h: "Gemini 5h",
    bucketShortGeminiWeekly: "Gemini Weekly",

    reconTitle: "Anti-Carpool Reconciliation Ruler",
    reconDesc: "Compares official pool consumption against the sum reported by installed plugins, hatching any unattributed gap.",
    reconOkPill: "Reconciled",
    reconWarnPill: "Minor Drift",
    reconAlertPill: "Unattributed Drift",
    reconGhostPill: "Ghost Drop Alert",
    reconEmpty: "Waiting for installed plugin telemetry in the current Antigravity window.",
    reconOfficialLbl: "Official Used",
    reconReportedLbl: "Plugins Reported",
    reconGapLbl: "Unattributed Gap",
    reconSuspectHint: "Drift detected. Unmonitored seats: ",
    reconSuspectNote: ". Individual unmonitored usage is never guessed; ask them to install the plugin.",
    reconRulerAria: "Quota reconciliation stacked calibration bar",

    bucketsTitle: "Antigravity Dual-Cycle Quota Instrument",
    bucketsDesc: "Tracks Antigravity quota only (Flow credits excluded) on a 6-tier alert scale with zero automatic model downgrades.",
    policyRevPrefix: "Policy rev #",
    remainUnit: "left",
    usedPrefix: "Used ",
    dailyPaceLabel: "Suggested daily pace",
    resetsPrefix: "Resets ",
    resetTodayPrefix: "Today ",
    resetTomorrowPrefix: "Tomorrow ",
    untouchedFull: "Untouched (100% ready)",
    elasticFrozenTag: "Elastic Frozen (<20%)",
    gaugeLegendRemain: "Lit segments = remaining",
    gaugeLegendUsed: "Recessed slots = used",
    gaugeScaleCaption: "28-segment precision scale · No auto-downgrade",

    leasesTitle: "180s Cooperative Leases",
    leasesDesc: "Account IDs and start timestamps are omitted by protocol so members can stagger heavy workloads privately.",
    leasesActiveSuffix: " Active",
    leasesEmpty: "No heavy /swarm or /goal leases active right now.",
    leaseRemainPrefix: "Left ",
    leaseRemainSuffix: " / 180s",
    leaseKeyPool: "Model Pool",
    leaseKeyWindow: "Limit Window",
    leaseKeyKind: "Workload",
    leaseKeyBurn: "Est. Burn Rate",
    leaseAutoExpiresPrefix: "Auto-expires ",
    leasePillTag: "180s Lease",
    perMinUnit: "/min",
    workloadInteractive: "Interactive",
    workloadHeavyGoal: "Long-run /goal",
    workloadHeavySwarm: "Multi-agent /swarm",

    enrollTitle: "15-Minute Device Enrollment Code",
    enrollDesc: "Server stores SHA-256 only. Clients bind via Ed25519 SPKI public key with zero shared secrets.",
    btnIssueEnroll: "Generate 15m Code",
    btnCopyCode: "Copy Code",
    enrollDemoExpiry: "Expires in 15m (SHA-256 stored only)",
    enrollLiveExpiryPrefix: "Valid for 15 minutes (",
    enrollLiveExpirySuffix: ")",

    seatClaimTitle: "Claim Your Family Seat (For Voting & 6-Member Chat)",
    seatClaimDesc: "Viewing overall usage needs no seat claim. To vote on temporary quota overrides or join the 6-member chat, launch via the Antigravity plugin or enter your 6-digit Member PIN below.",
    seatClaimSelectLabel: "Select Your Family Seat",
    seatClaimPinLabel: "6-Digit Personal Member PIN",
    btnClaimSeat: "Verify & Bind Seat",

    grantsTitle: "Single-Window Majority Override Vote",
    grantsDesc: "Restricted to authorized seats. Strict 1-person-1-vote majority unlocks extra quota within 100ms for the selected window only.",
    btnNewGrant: "+ New Request",
    grantBlindIdLabel: "Member Blind ID (64-hex)",
    grantBlindIdPlaceholder: "Select or paste 64-hex blind ID",
    grantBucketLabel: "Target Pool & Limit Window",
    grantResetLabel: "Auto-Synced Window Reset Time",
    grantResetAdvanced: "Advanced: inspect / override UTC epoch ms",
    grantExtraPctLabel: "Extra (%)",
    grantReasonLabel: "Purpose note (E2EE encrypted for eligible voters)",
    grantReasonPlaceholder: "e.g. Finishing pre-release regression verification",
    btnSubmitGrant: "Submit Request",
    grantsEmpty: "No temporary quota override votes in the current window.",
    grantsNeedClaimHint: "Override voting is restricted to authorized family members. Claim your authorized seat above or open from the plugin.",
    grantWindowResetPrefix: "Resets: ",
    grantNoteLocked: "E2EE purpose note locked",
    grantVoteTalliesPrefix: "Approve ",
    grantVoteTalliesNeed: " / Need ",
    grantVoteTalliesTotal: " (",
    grantVoteTalliesSuffix: " eligible · Reject ",
    btnVoteApprove: "Approve",
    btnVoteReject: "Reject",
    grantStatusApproved: "Approved",
    grantStatusRejected: "Rejected",
    grantStatusExpired: "Expired",
    grantStatusPending: "Voting",

    chatTitle: "6-Member E2EE Family Group Chat",
    chatDesc: "Room-scoped AES-256-GCM encryption synced across Web and plugin, with one-click quota snapshot sharing.",
    chatE2eeBadge: "E2EE",
    btnNewChatRoom: "+ New Group",
    chatRoomNameLabel: "Group Chat Name (E2EE Encrypted)",
    chatRoomNamePlaceholder: "e.g. Release Sprint Squad",
    btnCreateChatRoom: "Create E2EE Group",
    chatSelectMembersLabel: "Select Members (Max 6)",
    chatMsgPlaceholder: "Type an E2EE message (Enter to send)…",
    btnChatShareQuota: "Share Quota",
    btnChatSend: "Send",
    chatRoomsEmpty: "No E2EE group chats yet. Click + New Group.",
    chatMsgsEmpty: "No messages yet. Say hello or share a quota snapshot.",
    chatMembersUnit: " members",
    chatQuotaCardPrefix: "[Quota Snapshot] ",

    membersTitle: "6-Seat Family Authority & Plugin Matrix",
    membersDesc: "Inspect Antigravity authorization, plugin telemetry health, guaranteed floors/ceilings, and overall 6-tier usage across all 6 seats.",
    seatsViewOwnerPill: "Owner View · Policy Controls",
    seatsViewMemberPill: "Member View · Models & Times Hidden",
    seatsFootOwner: "Viewing as Owner admin. Family Shared Key members cannot see model distributions or usage timestamps.",
    seatsFootMember: "Viewing with Family Shared Key. Only real-time overall seat usage and plugin installation health are exposed.",
    btnAddMember: "+ Authorize / Restrict Slot",
    memberEmailLabel: "Member Email (hashed locally to 64-hex blind ID)",
    memberBlindIdLabel: "Or Pre-Computed 64-Hex Blind ID",
    memberBlindIdPlaceholder: "Auto-filled from email when vault unlocked",
    memberNickLabel: "Nickname (E2EE encrypted locally)",
    memberNickPlaceholder: "e.g. Lin Qi (Backend)",
    memberPolicyLabel: "Access Policy",
    memberPolicyAuthOpt: "Authorized (Guaranteed Floor + Elastic Burst)",
    memberPolicyRestOpt: "Restricted (0% Quota · In-Place Block)",
    memberRoleLabel: "Role",
    roleMemberOpt: "Member",
    roleAdminOpt: "Admin",
    memberFloorBurstLabel: "Claude / GPT 5-Hour Floor (%) / Burst Cap (%)",
    btnSaveMember: "Save Member & Policy",
    thMember: "Member (Decrypted / Blind ID)",
    thRolePolicy: "Access",
    thPluginInstalled: "Plugin Status",
    thFloorBurst: "Floor & Burst Ceiling",
    thTodayUsage: "Current Overall Usage (6-Tier)",
    thQuickTune: "Quick Tune",
    blindPrefix: "Blind #",
    roleAdmin: "Owner",
    roleMember: "Member",
    policyAuthorized: "Authorized",
    policyRestricted: "Restricted (0%)",
    pluginInstalledActive: "Installed · Reporting",
    pluginInstalledIdle: "Installed · Idle/Offline",
    pluginNotInstalled: "Not Installed · Remind",
    pluginNotRequired: "Restricted · Optional",
    restrictedGuardText: "0% Hard Guardrail (No Access)",
    floorLabel: "Floor ",
    burstLabel: " / Cap ",
    defaultFloorBurstText: "Default Floor 25.0% / Cap 50.0%",
    stepsUnit: " steps",
    btnPreset25: "25%/50%",
    btnRestrictZero: "Restrict 0%",
    btnSetPin: "Set 6-PIN",
    devicesSubhead: "Enrolled Ed25519 Devices (Zero Hostnames · Zero IPs)",
    devicesEmpty: "No enrolled devices yet. Issue a 15-minute enrollment code above.",
    devicePrefix: "Device ",
    deviceStatusActive: "Active",
    deviceStatusRevoked: "Revoked",

    ownerLockedTitle: "Owner Insights Encrypted & Isolated",
    ownerLockedDesc: "Zero-knowledge ECDH P-256 separation ensures Family Shared Key sessions only display live pool totals, anonymous anti-collision leases, and majority override votes — never per-account model mix, 30-day timelines, or audit rows.",
    trendsTitle: "30-Day Daily Rollup Trend (Owner Only)",
    trendsDesc: "100% read from pre-aggregated daily rollups (<1,000 D1 rows_read; hidden from regular members).",
    trendsEmpty: "No daily rollup rows recorded in the last 30 days.",
    trendsAria: "30-day usage rollup trend chart",
    modelsTitle: "Owner Exclusive: Per-Account Model Summary",
    modelsDesc: "Sealed with Owner ECDH P-256 public key so only the Owner Master Key can decrypt aggregate model usage (zero prompts or code).",
    modelsLockedHint: "Unlock with Owner Master Key to decrypt per-account model distribution summaries.",
    member30dSuffix: " (30d total)",

    eventsTitle: "Owner Audit Reconciliation Events (LIMIT 25)",
    eventsDesc: "Strictly restricted to the family Owner account; inaccessible to regular members.",
    btnLoadEvents: "Load Latest 25 Events",
    thEvTime: "Occurred (Minute UTC)",
    thEvMember: "Member",
    thEvBucket: "Pool & Limit Window",
    thEvTokensCost: "Tokens / Cost",
    thEvDetail: "Local E2EE Detail / Status",
    eventsEmpty: "Click “Load Latest 25 Events” to inspect paginated reconciliation records.",
    eventsNoneRecorded: "No flushed usage events recorded yet.",
    pricingPriced: "Priced",
    pricingProvisional: "Provisional",
    eventBlobLocked: "E2EE locked",

    footerNote: "agy-family-control v0.3.0 · Zero-Knowledge Dual-Key Hub · Strict Same-Origin CSP (Zero Third-Party Requests)",

    relResettingSoon: "resetting soon",
    relInMinutesPrefix: "in ",
    relInMinutesSuffix: "m",
    relInHoursMiddle: "h ",
    relInHoursSuffix: "m",
    relInDaysMiddle: "d ",
    relInDaysHoursSuffix: "h",
    relInDaysSuffix: "d",

    demoSeat1Name: "Chen Yu",
    demoSeat2Name: "Lin Qi",
    demoSeat3Name: "Shen Yan",
    demoSeat4Name: "Su He",
    demoSeat5Name: "Gu Yan",
    demoSeat6Name: "Zhou Ming",
    demoDev1Label: "Chen Yu · Win11 Workstation",
    demoDev2Label: "Lin Qi · Dev Laptop",
    demoDev3Label: "Shen Yan · Desktop",
    demoDev4Label: "Su He · Ultrabook",
    demoGrantReason: "Finishing pre-release typecheck and regression suite; requesting +15% on the Claude / GPT 5-hour window.",
    demoChatRoom1: "Family Quota Squad",
    demoChatRoom2: "Release Regression",
    demoChatR1M1: "Afternoon everyone — finished my test pass. Gemini still sits at 86% left, so routine queries are best routed there.",
    demoChatR1M2: "Thanks! I opened a +15% temporary override vote on the Claude / GPT 5-hour window — currently at 2/3, one vote from quorum.",
    demoChatR1M3: "Seen it. Checking the active lease countdown and approving right away.",
    demoChatR2M1: "Release regression checklist is queued; active /swarm lease expires in about 2 minutes.",
    demoChatR2M2: "Sounds good, I will trigger the packaging verification run once the lease clears.",

    msgInvalidAdminToken: "Invalid key or token. Please double-check and try again.",
    msgEnterAdminToken: "Enter your Family Shared Key, Owner Master Key, or Admin Token below, or open Offline Demo.",
    msgApiStatusPrefix: "Dashboard API status: ",
    msgApiStatusTip: " (Tip: click Demo Preview to explore the full UI offline)",
    msgTokenTooShort: "Key or token looks too short — please paste the full value.",
    msgTokenSaved: "Credential verified in volatile session RAM. Loading view…",
    msgTokenCleared: "Signed out and zeroized all keys and sessions from browser memory.",
    msgPasskeyGenerated: "Generated fresh 256-bit Family Key in browser memory. Back it up offline.",
    msgVaultLocked: "Zeroized derived WebCrypto keys from browser RAM.",
    msgNeedIdAndPasskey: "Enter both Family ID and Family Key to derive decryption keys.",
    msgVaultUnlocked: "Derived Family E2EE subkeys locally via PBKDF2-600k + HKDF-SHA256.",
    msgDualKeysSaved: "Dual keys & Owner ECDH P-256 public key saved. Back up both keys offline now.",
    msgDualKeysFail: "Failed to save dual keys: ",
    msgSeatClaimOk: "Seat verified. You can now vote on overrides and join 6-member E2EE chat.",
    msgSeatClaimFail: "Seat verification failed: ",
    msgPinSaved: "Saved 6-digit personal Web PIN for member (salted hash only).",
    msgBootstrapOk: "Family Hub initialized. Save your Family Key offline before closing this tab.",
    msgBootstrapFail: "Bootstrap failed: ",
    msgEnrollFail: "Failed to issue enrollment code: ",
    msgEnrollCopied: "Copied one-time enrollment code to clipboard.",
    msgGrantDemoOk: "Demo: Majority vote recorded and broadcast via simulated WebSocket.",
    msgGrantLiveOk: "Vote recorded and pushed live to online family Antigravity instances.",
    msgGrantFail: "Grant vote failed: ",
    msgChatRoomCreated: "E2EE group chat room created.",
    msgChatFail: "Group chat action failed: ",
    msgChatLimitMax6: "A group chat room can include at most 6 family members.",
    msgPolicyDemoOk: "Demo: Member quota policy updated.",
    msgPolicyLiveOk: "Policy saved and broadcast to FamilyHubDO.",
    msgPolicyFail: "Policy update failed: ",
    msgNeedValidBlindId: "Unlock vault to derive 64-hex blind ID from email, or paste a 64-hex blind ID.",
    msgMemberFail: "Failed to save member: ",
    msgEventsFail: "Failed to load events: ",
    msgAutoLocked: "Auto-locked after 15 minutes of inactivity; RAM keys wiped.",
  },
};

export function resolveInitialLocale() {
  try {
    if (typeof localStorage !== "undefined") {
      const saved = localStorage.getItem(LOCALE_STORAGE_KEY);
      if (saved === "en" || saved === "zh-CN") return saved;
    }
  } catch {
    // Ignore restricted webviews
  }
  return "zh-CN";
}

function persistLocale(lang) {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(LOCALE_STORAGE_KEY, lang);
    }
  } catch {
    // Ignore storage errors
  }
}

function applyInitialTheme() {
  if (typeof document === "undefined") return;
  try {
    if (typeof localStorage !== "undefined") {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === "light" || saved === "dark") {
        document.documentElement.dataset.theme = saved;
      }
    }
  } catch {
    // Ignore storage errors
  }
}

function persistTheme(theme) {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    }
  } catch {
    // Ignore storage errors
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
    if (clean) sessionStorage.setItem(ADMIN_TOKEN_SESSION_KEY, clean);
    else sessionStorage.removeItem(ADMIN_TOKEN_SESSION_KEY);
  } catch {
    // Ignore
  }
}

function readMemberSessionToken() {
  try {
    return typeof sessionStorage !== "undefined"
      ? (sessionStorage.getItem(MEMBER_SESSION_KEY) || "").trim()
      : "";
  } catch {
    return "";
  }
}

function writeMemberSessionToken(token) {
  try {
    if (typeof sessionStorage === "undefined") return;
    const clean = String(token || "").trim();
    if (clean) sessionStorage.setItem(MEMBER_SESSION_KEY, clean);
    else sessionStorage.removeItem(MEMBER_SESSION_KEY);
  } catch {
    // Ignore
  }
}

/** Volatile RAM-only Dual-Key E2EE keyring — never written to localStorage/cookies. */
let vaultState = {
  unlocked: false,
  familyId: "",
  kBlind: null,
  kE2ee: null,
  kSess: null,
  kChatBase: null,
  memberAuthProofHex: "",
  ownerUnlocked: false,
  ownerAuthProofHex: "",
  kOwnerWrap: null,
  adminEcdhPrivateKey: null,
};

let appState = {
  locale: resolveInitialLocale(),
  isDemo:
    new URLSearchParams(
      typeof window !== "undefined" ? window.location.search : "",
    ).get("demo") === "1",
  authMode: "none",
  familyInfo: null,
  needsAdminAuth: false,
  needsBootstrap: false,
  keyringExpanded: null, // null = auto (collapse when unlocked, expand when locked inside dashboard)
  summary: null,
  trends: null,
  ownerModels: null,
  membersData: null,
  grants: [],
  requiresAuthorizedSeatClaim: false,
  chatRooms: [],
  chatFamilyMembers: [],
  activeChatRoomId: "",
  chatMessages: [],
  eventsLoaded: false,
  events: [],
  demoEvents: [],
  privacyBlur: false,
  ws: null,
};

let lastMemberNameMap = new Map();
let lastActivityMs = Date.now();

export function t(key, lang = appState.locale) {
  const dict = I18N[lang] || I18N["zh-CN"];
  return dict[key] !== undefined ? dict[key] : I18N["zh-CN"][key] || key;
}

// ============================================================================
// Human-Readable Bilingual Bucket & Local Reset Time Formatters
// Protocol requests still transmit canonical IDs unchanged.
// ============================================================================
function classifyBucketPoolKey(bucketId) {
  const low = String(bucketId || "").toLowerCase();
  if (low.includes("gemini")) return "gemini";
  if (low.startsWith("3p") || low.includes("claude") || low.includes("gpt") || low.includes("third")) {
    return "3p";
  }
  if (low.includes("argon")) return "argon";
  return "other";
}

function isWeeklyBucket(bucketId) {
  const low = String(bucketId || "").toLowerCase();
  return low.includes("weekly") || low.includes("week") || low.includes("7d");
}

function isFiveHourBucket(bucketId) {
  const low = String(bucketId || "").toLowerCase();
  return low.includes("5h");
}

export function formatBucketPoolName(bucketId, lang = appState.locale) {
  const key = classifyBucketPoolKey(bucketId);
  if (key === "gemini") return t("poolTitleGemini", lang);
  if (key === "3p") return t("poolTitle3p", lang);
  if (key === "argon") return t("poolTitleArgon", lang);
  return t("poolTitleOther", lang);
}

export function formatBucketWindowName(bucketId, lang = appState.locale) {
  if (isWeeklyBucket(bucketId)) return t("windowWeekly", lang);
  if (isFiveHourBucket(bucketId)) return t("window5h", lang);
  return t("windowDefault", lang);
}

export function formatBucketShortLabel(bucketId, lang = appState.locale) {
  const pool = classifyBucketPoolKey(bucketId);
  const weekly = isWeeklyBucket(bucketId);
  const fiveH = isFiveHourBucket(bucketId);
  if (pool === "3p" && fiveH) return t("bucketShort3p5h", lang);
  if (pool === "3p" && weekly) return t("bucketShort3pWeekly", lang);
  if (pool === "gemini" && fiveH) return t("bucketShortGemini5h", lang);
  if (pool === "gemini" && weekly) return t("bucketShortGeminiWeekly", lang);
  return formatBucketPoolName(bucketId, lang) + " · " + formatBucketWindowName(bucketId, lang);
}

export function formatBucketFullLabel(bucketId, lang = appState.locale) {
  return formatBucketPoolName(bucketId, lang) + " · " + formatBucketWindowName(bucketId, lang);
}

function pad2(n) {
  return String(n).padStart(2, "0");
}

export function formatResetWallClock(targetMs, nowMs = Date.now(), lang = appState.locale) {
  const ts = Number(targetMs || 0);
  if (!ts || !Number.isFinite(ts)) return "";
  const dt = new Date(ts);
  const now = new Date(nowMs);
  const hhmm = pad2(dt.getHours()) + ":" + pad2(dt.getMinutes());
  const startNow = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startDt = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate()).getTime();
  const dayDiff = Math.round((startDt - startNow) / 86_400_000);
  if (dayDiff === 0) return t("resetTodayPrefix", lang) + hhmm;
  if (dayDiff === 1) return t("resetTomorrowPrefix", lang) + hhmm;
  if (lang === "en") {
    return EN_MONTHS[dt.getMonth()] + " " + dt.getDate() + ", " + hhmm;
  }
  return (dt.getMonth() + 1) + "月" + dt.getDate() + "日 " + hhmm;
}

function formatResetCountdown(targetMs, nowMs = Date.now(), lang = appState.locale) {
  if (!targetMs || targetMs <= nowMs) return t("relResettingSoon", lang);
  const totalMins = Math.max(1, Math.round((targetMs - nowMs) / 60_000));
  if (totalMins < 60) {
    return lang === "en"
      ? t("resetsPrefix", lang) + "in " + totalMins + "m"
      : totalMins + "分钟后重置";
  }
  const hrs = Math.floor(totalMins / 60);
  const remM = totalMins % 60;
  if (hrs < 24) {
    const core =
      lang === "en"
        ? "in " + hrs + "h " + pad2(remM) + "m"
        : hrs + "小时 " + pad2(remM) + "分后重置";
    return lang === "en" ? t("resetsPrefix", lang) + core : core;
  }
  const days = Math.floor(hrs / 24);
  const remH = hrs % 24;
  if (lang === "en") {
    return t("resetsPrefix", lang) + "in " + days + t("relInDaysMiddle", lang) + pad2(remH) + t("relInDaysHoursSuffix", lang);
  }
  return days + "天 " + pad2(remH) + "小时后重置";
}

function formatRelativeMs(targetMs, nowMs = Date.now()) {
  if (!targetMs || targetMs <= nowMs) return t("relResettingSoon");
  const mins = Math.max(1, Math.round((targetMs - nowMs) / 60_000));
  if (mins < 60) return t("relInMinutesPrefix") + mins + t("relInMinutesSuffix");
  const hrs = Math.floor(mins / 60);
  const remM = mins % 60;
  if (hrs < 24) {
    return t("relInMinutesPrefix") + hrs + t("relInHoursMiddle") + remM + t("relInHoursSuffix");
  }
  return t("relInMinutesPrefix") + (hrs / 24).toFixed(1) + t("relInDaysSuffix");
}

function formatResetCombined(targetMs, nowMs = Date.now(), lang = appState.locale) {
  if (!targetMs || targetMs <= 0) return t("untouchedFull", lang);
  const rel = formatResetCountdown(targetMs, nowMs, lang);
  const wall = formatResetWallClock(targetMs, nowMs, lang);
  return wall ? rel + " · " + wall : rel;
}

function formatShortTime(tsMs) {
  if (!tsMs) return "";
  const d = new Date(tsMs);
  return pad2(d.getHours()) + ":" + pad2(d.getMinutes());
}

function setButtonLabel(btn, text) {
  if (!btn) return;
  const span = btn.querySelector(".btn__label");
  if (span) span.textContent = text;
  else btn.textContent = text;
}

function applyStaticI18nToDom() {
  if (typeof document === "undefined") return;
  const lang = appState.locale;
  document.documentElement.lang = lang;
  document.title = t("docTitle", lang);

  const hostNode = document.getElementById("telemetry-host");
  if (hostNode && typeof window !== "undefined") {
    hostNode.textContent = window.location.host || "agy.example.com";
  }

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
  document.querySelectorAll("[data-i18n-title]").forEach((node) => {
    const key = node.getAttribute("data-i18n-title");
    if (key) node.setAttribute("title", t(key, lang));
  });

  const langBtn = document.getElementById("btn-toggle-lang");
  if (langBtn) {
    langBtn.textContent = t("btnLangSwitchLabel", lang);
    langBtn.setAttribute("title", t("btnLangSwitchTitle", lang));
  }
  const demoBtn = document.getElementById("btn-toggle-demo");
  if (demoBtn) {
    setButtonLabel(demoBtn, appState.isDemo ? t("btnExitDemo", lang) : t("btnDemoPreview", lang));
    demoBtn.classList.toggle("is-on", appState.isDemo);
  }
  const blurBtn = document.getElementById("btn-privacy-blur");
  if (blurBtn) {
    setButtonLabel(blurBtn, appState.privacyBlur ? t("btnPrivacyBlurOn", lang) : t("btnPrivacyBlur", lang));
    blurBtn.classList.toggle("is-on", appState.privacyBlur);
    blurBtn.setAttribute("aria-pressed", appState.privacyBlur ? "true" : "false");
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
// WebCrypto Dual-Key E2EE + ECDH P-256 Sealed-Box + Room Chat Key Derivation
// Byte-for-byte compatible with @agy-family-control/core!
// ----------------------------------------------------------------------------
export function generateFamilyPasskey() {
  const entropy = new Uint8Array(32);
  crypto.getRandomValues(entropy);
  return "agy-fam-v1-" + bytesToBase64Url(entropy);
}

export function generateOwnerMasterKey() {
  const entropy = new Uint8Array(32);
  crypto.getRandomValues(entropy);
  return "agy-own-v2-" + bytesToBase64Url(entropy);
}

export async function deriveFamilyKeys(passkey, familyId, iterations = 600000) {
  const normalizedFamilyId = String(familyId).trim().toLowerCase();
  const trimmedPasskey = String(passkey).trim();
  const saltDigest = await crypto.subtle.digest(
    "SHA-256",
    enc.encode("agy-fc-salt-v1:" + normalizedFamilyId),
  );
  const saltBytes = new Uint8Array(saltDigest);

  const pbkdf2Base = await crypto.subtle.importKey(
    "raw",
    enc.encode(trimmedPasskey),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const masterBits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: saltBytes, iterations },
    pbkdf2Base,
    256,
  );

  const hkdfBase = await crypto.subtle.importKey(
    "raw",
    masterBits,
    "HKDF",
    false,
    ["deriveKey", "deriveBits"],
  );

  const [kBlind, kE2ee, kSess, memberProofBits, kChatBase] =
    await Promise.all([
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
        ["sign"],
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
        ["encrypt", "decrypt"],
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
        ["sign"],
      ),
      crypto.subtle.deriveBits(
        {
          name: "HKDF",
          hash: "SHA-256",
          salt: saltBytes,
          info: enc.encode("agy-fc/v2/member-web-auth"),
        },
        hkdfBase,
        256,
      ),
      crypto.subtle.deriveKey(
        {
          name: "HKDF",
          hash: "SHA-256",
          salt: saltBytes,
          info: enc.encode("agy-fc/v2/family-chat"),
        },
        hkdfBase,
        { name: "HMAC", hash: "SHA-256", length: 256 },
        false,
        ["sign"],
      ),
    ]);

  return {
    kBlind,
    kE2ee,
    kSess,
    kChatBase,
    memberAuthProofHex: bytesToHex(new Uint8Array(memberProofBits)),
  };
}

export async function deriveOwnerKeys(
  ownerMasterKey,
  familyId,
  iterations = 600000,
) {
  const normalizedFamilyId = String(familyId).trim().toLowerCase();
  const saltDigest = await crypto.subtle.digest(
    "SHA-256",
    enc.encode("agy-fc-owner-salt-v2:" + normalizedFamilyId),
  );
  const saltBytes = new Uint8Array(saltDigest);

  const pbkdf2Base = await crypto.subtle.importKey(
    "raw",
    enc.encode(String(ownerMasterKey).trim()),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const masterBits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: saltBytes, iterations },
    pbkdf2Base,
    256,
  );
  const hkdfBase = await crypto.subtle.importKey(
    "raw",
    masterBits,
    "HKDF",
    false,
    ["deriveKey", "deriveBits"],
  );

  const [ownerAuthBits, kOwnerWrap] = await Promise.all([
    crypto.subtle.deriveBits(
      {
        name: "HKDF",
        hash: "SHA-256",
        salt: saltBytes,
        info: enc.encode("agy-fc/v2/owner-web-auth"),
      },
      hkdfBase,
      256,
    ),
    crypto.subtle.deriveKey(
      {
        name: "HKDF",
        hash: "SHA-256",
        salt: saltBytes,
        info: enc.encode("agy-fc/v2/owner-wrap"),
      },
      hkdfBase,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    ),
  ]);

  return {
    ownerAuthProofHex: bytesToHex(new Uint8Array(ownerAuthBits)),
    kOwnerWrap,
  };
}

export async function generateOwnerAsymmetricKeyPair() {
  const kp = await crypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveBits"],
  );
  const [spkiBuf, pkcs8Buf] = await Promise.all([
    crypto.subtle.exportKey("spki", kp.publicKey),
    crypto.subtle.exportKey("pkcs8", kp.privateKey),
  ]);
  return {
    publicKey: kp.publicKey,
    privateKey: kp.privateKey,
    publicKeySpkiB64: bytesToBase64Url(new Uint8Array(spkiBuf)),
    privateKeyPkcs8B64: bytesToBase64Url(new Uint8Array(pkcs8Buf)),
  };
}

export async function wrapSecretWithOwnerKey(kOwnerWrap, familyId, label, obj) {
  const aad = enc.encode(
    "agy-fc-owner-wrap-v2|" + String(familyId).trim().toLowerCase() + "|" + label,
  );
  return await encryptE2eeObject(kOwnerWrap, aad, obj);
}

export async function unwrapSecretWithOwnerKey(
  kOwnerWrap,
  familyId,
  label,
  blob,
) {
  const aad = enc.encode(
    "agy-fc-owner-wrap-v2|" + String(familyId).trim().toLowerCase() + "|" + label,
  );
  return await decryptE2eeObject(kOwnerWrap, aad, blob);
}

export async function importOwnerEcdhPrivateKey(pkcs8B64) {
  return await crypto.subtle.importKey(
    "pkcs8",
    base64UrlToBytes(pkcs8B64),
    { name: "ECDH", namedCurve: "P-256" },
    false,
    ["deriveBits"],
  );
}

export async function unsealWithOwnerPrivateKey(
  privateKey,
  sealedBlob,
  aadBytes,
) {
  if (!privateKey || typeof sealedBlob !== "string" || !sealedBlob.startsWith("s1.")) {
    return null;
  }
  const parts = sealedBlob.split(".");
  if (parts.length !== 4) return null;
  try {
    const ephSpkiBytes = base64UrlToBytes(parts[1]);
    const iv = base64UrlToBytes(parts[2]);
    const ct = base64UrlToBytes(parts[3]);
    const ephPubKey = await crypto.subtle.importKey(
      "spki",
      ephSpkiBytes,
      { name: "ECDH", namedCurve: "P-256" },
      false,
      [],
    );
    const sharedSecret = await crypto.subtle.deriveBits(
      { name: "ECDH", public: ephPubKey },
      privateKey,
      256,
    );
    const hkdfKey = await crypto.subtle.importKey(
      "raw",
      sharedSecret,
      "HKDF",
      false,
      ["deriveKey"],
    );
    const aesKey = await crypto.subtle.deriveKey(
      {
        name: "HKDF",
        hash: "SHA-256",
        salt: ephSpkiBytes,
        info: enc.encode("agy-fc/v2/owner-sealed-box"),
      },
      hkdfKey,
      { name: "AES-GCM", length: 256 },
      false,
      ["decrypt"],
    );
    const ptBuf = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv, additionalData: aadBytes, tagLength: 128 },
      aesKey,
      ct,
    );
    return JSON.parse(dec.decode(new Uint8Array(ptBuf)));
  } catch {
    return null;
  }
}

export async function deriveChatRoomKey(kChatBase, roomId, keyVersion = 1) {
  const sig = await crypto.subtle.sign(
    "HMAC",
    kChatBase,
    enc.encode("agy-fc-chat-room-v2:" + String(roomId).trim().toLowerCase() + ":v" + keyVersion),
  );
  return await crypto.subtle.importKey(
    "raw",
    sig,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export async function computeAccountBlindId(kBlind, email) {
  const normalized = email.trim().toLowerCase();
  const sig = await crypto.subtle.sign("HMAC", kBlind, enc.encode(normalized));
  return bytesToHex(new Uint8Array(sig));
}

export function buildE2eeAad(familyId, recordType, subjectId, timeScope) {
  return enc.encode(
    "agy-fc-e2ee-v1|" +
      String(familyId).trim().toLowerCase() +
      "|" +
      recordType +
      "|" +
      subjectId +
      "|" +
      timeScope,
  );
}

export const AAD_BUILDERS = {
  memberProfile: (familyId, accountBlindId) =>
    buildE2eeAad(familyId, "member_profile", String(accountBlindId).toLowerCase(), "0"),
  deviceLabel: (familyId, deviceId) =>
    buildE2eeAad(familyId, "device_label", String(deviceId).toLowerCase(), "0"),
  eventDetail: (familyId, accountBlindId, eventId, occurredMinuteMs) =>
    buildE2eeAad(
      familyId,
      "event_detail",
      String(accountBlindId).toLowerCase() + ":" + String(eventId).toLowerCase(),
      String(occurredMinuteMs),
    ),
  rollupDetail: (familyId, accountBlindId, bucketId, dayKey) =>
    buildE2eeAad(
      familyId,
      "rollup_detail",
      String(accountBlindId).toLowerCase() + ":" + bucketId,
      dayKey,
    ),
  leaseHint: (familyId, leaseId, bucketId, expiresAtMs) =>
    buildE2eeAad(
      familyId,
      "lease_hint",
      String(leaseId).toLowerCase() + ":" + bucketId,
      String(expiresAtMs),
    ),
  grantNote: (familyId, grantId, accountBlindId, windowResetAtMs) =>
    buildE2eeAad(
      familyId,
      "grant_note",
      String(grantId).toLowerCase() + ":" + String(accountBlindId).toLowerCase(),
      String(windowResetAtMs),
    ),
  chatRoomName: (familyId, roomId, keyVersion = 1) =>
    buildE2eeAad(familyId, "chat_room_name", String(roomId).toLowerCase(), String(keyVersion)),
  chatMsg: (familyId, roomId, msgId, sentAtMs) =>
    buildE2eeAad(
      familyId,
      "chat_msg",
      String(roomId).toLowerCase() + ":" + String(msgId).toLowerCase(),
      String(sentAtMs),
    ),
  ownerModelSummary: (familyId, accountBlindId, bucketId, scopeKey) =>
    buildE2eeAad(
      familyId,
      "owner_model_summary",
      String(accountBlindId).toLowerCase() + ":" + bucketId,
      String(scopeKey),
    ),
};

export async function encryptE2eeObject(kE2ee, aadBytes, payloadObj) {
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  const plaintext = enc.encode(JSON.stringify(payloadObj));
  const ctBuf = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: aadBytes, tagLength: 128 },
    kE2ee,
    plaintext,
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
      ct,
    );
    return JSON.parse(dec.decode(new Uint8Array(ptBuf)));
  } catch {
    return null;
  }
}

// ----------------------------------------------------------------------------
// Safe DOM & Pure-SVG Utilities (Zero innerHTML, Zero Inline Style Attributes)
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

function makeIconSvg(kind, className = "icon-sm") {
  const svg = svgEl("svg", {
    class: className,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    "stroke-width": "1.8",
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
    "aria-hidden": "true",
  });
  if (kind === "check") {
    svg.appendChild(svgEl("polyline", { points: "20 6 9 17 4 12" }));
  } else if (kind === "x") {
    svg.appendChild(svgEl("line", { x1: "18", y1: "6", x2: "6", y2: "18" }));
    svg.appendChild(svgEl("line", { x1: "6", y1: "6", x2: "18", y2: "18" }));
  } else if (kind === "alert") {
    svg.appendChild(
      svgEl("path", {
        d: "M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z",
      }),
    );
    svg.appendChild(svgEl("line", { x1: "12", y1: "9", x2: "12", y2: "13" }));
    svg.appendChild(svgEl("line", { x1: "12", y1: "17", x2: "12.01", y2: "17" }));
  } else if (kind === "lock") {
    svg.appendChild(svgEl("rect", { x: "3", y: "11", width: "18", height: "11", rx: "2" }));
    svg.appendChild(svgEl("path", { d: "M7 11V7a5 5 0 0 1 10 0v4" }));
  }
  return svg;
}

function makeDotPill(pillClass, dotClass, label) {
  const pill = el("span", "pill " + pillClass);
  pill.appendChild(el("span", "status-dot " + dotClass));
  pill.appendChild(el("span", "", label));
  return pill;
}

function monogramChar(name) {
  const clean = String(name || "").trim();
  if (!clean) return "#";
  if (clean.startsWith("盲化号") || clean.startsWith("Blind")) return "#";
  return Array.from(clean)[0].toUpperCase();
}

function clearChildren(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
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

function renderProgressBarSvg(pct, fillColor, width = 124, height = 6, dataFillAttr = "") {
  const clamped = Math.max(0, Math.min(100, Number(pct || 0)));
  const svg = svgEl("svg", {
    class: "bar-svg",
    viewBox: "0 0 " + width + " " + height,
    preserveAspectRatio: "none",
    width,
    height,
    role: "img",
    "aria-label": clamped.toFixed(0) + "%",
  });
  svg.appendChild(
    svgEl("rect", { x: 0, y: 0, width, height, rx: height / 2, fill: "rgba(148,163,184,0.22)" }),
  );
  const fillW = clamped > 0 ? Math.max(2, Math.round((width * clamped) / 100)) : 0;
  const attrs = {
    x: 0,
    y: 0,
    width: fillW,
    height,
    rx: height / 2,
    fill: fillColor,
  };
  if (dataFillAttr) attrs[dataFillAttr] = "1";
  svg.appendChild(svgEl("rect", attrs));
  return svg;
}

function renderTickGauge(remainingPct, tierId, ariaLabel) {
  const clamped = Math.max(0, Math.min(100, Number(remainingPct || 0)));
  let filled = Math.round((clamped / 100) * TICK_COUNT);
  if (clamped > 0 && filled === 0) filled = 1;
  if (clamped < 100 && filled === TICK_COUNT) filled = TICK_COUNT - 1;
  const gauge = el("div", "tick-gauge");
  gauge.setAttribute("role", "img");
  gauge.setAttribute("aria-label", ariaLabel);
  for (let i = 0; i < TICK_COUNT; i++) {
    gauge.appendChild(
      el("span", i < filled ? "tick-seg tick-seg--" + tierId : "tick-seg"),
    );
  }
  return gauge;
}

function renderStackedReconBarSvg(segments, rowIndex, isGhost) {
  const width = 600;
  const height = 16;
  const hatchId = "recon-hatch-" + rowIndex;
  const svg = svgEl("svg", {
    class: "ruler-svg",
    viewBox: "0 0 " + width + " " + height,
    preserveAspectRatio: "none",
    role: "img",
    "aria-label": t("reconRulerAria"),
  });
  const defs = svgEl("defs");
  const pat = svgEl("pattern", {
    id: hatchId,
    width: 10,
    height: 10,
    patternUnits: "userSpaceOnUse",
    patternTransform: "rotate(-45)",
  });
  pat.appendChild(
    svgEl("rect", { x: 0, y: 0, width: 10, height: 10, fill: isGhost ? "#991B1B" : "#9A3412" }),
  );
  pat.appendChild(
    svgEl("rect", { x: 0, y: 0, width: 5, height: 10, fill: isGhost ? "#EF4444" : "#F97316" }),
  );
  defs.appendChild(pat);
  svg.appendChild(defs);

  svg.appendChild(
    svgEl("rect", { x: 0, y: 0, width, height, rx: 2, fill: "rgba(148,163,184,0.14)" }),
  );

  let cursor = 0;
  for (const seg of segments) {
    const rawW = (width * Math.max(0, seg.pct)) / 100;
    const avail = width - cursor;
    const drawW = Math.min(avail, Math.max(seg.pct > 0.2 ? 3 : 0, rawW - 1.5));
    if (drawW <= 0) continue;
    const rect = svgEl("rect", {
      x: cursor.toFixed(1),
      y: 0,
      width: drawW.toFixed(1),
      height,
      rx: 1.5,
      fill: seg.isGap ? "url(#" + hatchId + ")" : seg.color,
    });
    const ttl = svgEl("title");
    ttl.textContent = seg.label + ": " + seg.pct.toFixed(1) + "%";
    rect.appendChild(ttl);
    svg.appendChild(rect);
    cursor += drawW + 1.5;
    if (cursor >= width) break;
  }
  return svg;
}

function renderProportionalBarSvg(parts) {
  const width = 400;
  const height = 8;
  const total = parts.reduce((sum, p) => sum + Math.max(0, p.value), 0) || 1;
  const svg = svgEl("svg", {
    class: "ruler-svg",
    viewBox: "0 0 " + width + " " + height,
    preserveAspectRatio: "none",
    role: "img",
  });
  svg.appendChild(
    svgEl("rect", { x: 0, y: 0, width, height, rx: 2, fill: "rgba(148,163,184,0.14)" }),
  );
  let cursor = 0;
  for (const part of parts) {
    if (part.value <= 0) continue;
    const rawW = (width * part.value) / total;
    const drawW = Math.min(width - cursor, Math.max(3, rawW - 2));
    const rect = svgEl("rect", {
      x: cursor.toFixed(1),
      y: 0,
      width: drawW.toFixed(1),
      height,
      rx: 1.5,
      fill: part.color,
    });
    const ttl = svgEl("title");
    ttl.textContent = part.label;
    rect.appendChild(ttl);
    svg.appendChild(rect);
    cursor += drawW + 2;
    if (cursor >= width) break;
  }
  return svg;
}

function getBucketMapFromSummary() {
  const map = new Map();
  const liveLedger = appState.summary?.liveState?.liveLedger || [];
  for (const row of liveLedger) {
    if (String(row.bucketId || "").toLowerCase().includes("flow")) continue;
    const prev = map.get(row.bucketId);
    if (!prev || (row.updatedAtMs || 0) >= (prev.updatedAtMs || 0)) {
      map.set(row.bucketId, row);
    }
  }
  return map;
}

function syncGrantResetFieldFromBucket(bucketId) {
  const resetInput = document.getElementById("grant-reset-ms");
  const resetDisplay = document.getElementById("grant-reset-display");
  const byBucket = getBucketMapFromSummary();
  const row = byBucket.get(bucketId);
  const nowMs = Date.now();
  const fallbackMs = isWeeklyBucket(bucketId)
    ? nowMs + 7 * 86_400_000
    : nowMs + 5 * 3_600_000;
  const resolvedMs =
    row && Number(row.windowResetAtMs || 0) > nowMs
      ? Number(row.windowResetAtMs)
      : fallbackMs;
  if (resetInput) resetInput.value = String(resolvedMs);
  if (resetDisplay) {
    resetDisplay.textContent = formatResetCombined(resolvedMs, nowMs);
  }
}

function applyKeyringDrawerState() {
  const section = document.getElementById("sec-keyring");
  const body = document.getElementById("keyring-body");
  const trigger = document.getElementById("btn-toggle-keyring");
  const toggleText = document.getElementById("keyring-toggle-text");
  const stateChip = document.getElementById("keyring-state-chip");
  if (!section || !body || !trigger) return;

  const isAuthScreen = appState.needsAdminAuth && !appState.isDemo;
  const shouldPriority = !isAuthScreen && (!vaultState.unlocked || appState.needsBootstrap);
  const expanded =
    appState.keyringExpanded !== null
      ? appState.keyringExpanded
      : shouldPriority;

  section.classList.toggle("keyring-panel--priority", shouldPriority);
  body.classList.toggle("is-hidden", !expanded);
  trigger.setAttribute("aria-expanded", expanded ? "true" : "false");
  if (toggleText) toggleText.textContent = expanded ? t("btnCollapse") : t("btnExpand");
  if (stateChip) {
    stateChip.textContent = vaultState.unlocked ? t("keyringChipUnlocked") : t("keyringChipLocked");
    stateChip.className = vaultState.unlocked ? "pill pill--ok" : "pill pill--warn";
  }
}

function tickActiveLeaseCountdowns() {
  if (typeof document === "undefined") return;
  const nodes = document.querySelectorAll("[data-lease-expires-ms]");
  if (nodes.length === 0) return;
  const nowMs = Date.now();
  nodes.forEach((card) => {
    const expMs = Number(card.getAttribute("data-lease-expires-ms") || 0);
    const remSec = Math.max(0, Math.round((expMs - nowMs) / 1000));
    const mm = pad2(Math.floor(remSec / 60));
    const ss = pad2(remSec % 60);
    const clockEl = card.querySelector("[data-lease-clock]");
    const secEl = card.querySelector("[data-lease-sec]");
    const barEl = card.querySelector("[data-lease-bar]");
    if (clockEl) clockEl.textContent = mm + ":" + ss;
    if (secEl) secEl.textContent = t("leaseRemainPrefix") + remSec + t("leaseRemainSuffix");
    if (barEl) {
      const pct = Math.max(0, Math.min(100, (remSec / LEASE_TOTAL_SEC) * 100));
      barEl.setAttribute("width", String(Math.round((240 * pct) / 100)));
    }
  });
}

// ----------------------------------------------------------------------------
// API Client (Dual-Key Proof + Member Session + Admin Token + CSRF Header)
// ----------------------------------------------------------------------------
async function apiFetch(path, options = {}) {
  lastActivityMs = Date.now();
  const headers = new Headers(options.headers || {});
  headers.set("Accept", "application/json");
  if (vaultState.ownerUnlocked && vaultState.ownerAuthProofHex) {
    headers.set("X-Agy-Owner-Proof", vaultState.ownerAuthProofHex);
  } else if (appState.authMode === "family_key" && vaultState.memberAuthProofHex) {
    headers.set("X-Agy-Family-Proof", vaultState.memberAuthProofHex);
    const mSess = readMemberSessionToken();
    if (mSess) headers.set("X-Agy-Member-Session", mSess);
  } else {
    const sessionToken = readSessionAdminToken();
    if (sessionToken) headers.set("X-Agy-Admin-Token", sessionToken);
  }
  if (options.method && options.method !== "GET") {
    headers.set("X-Requested-With", "agy-fc-dashboard");
    headers.set("Content-Type", "application/json");
  }
  const resp = await fetch(path, { ...options, redirect: "error", headers });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    const err = new Error(data.error || "HTTP " + resp.status);
    err.status = resp.status;
    err.errorCode = data.error || "";
    throw err;
  }
  return data;
}

function connectDashboardWebSocket() {
  if (appState.isDemo || typeof WebSocket === "undefined") return;
  try {
    if (appState.ws) {
      appState.ws.close();
      appState.ws = null;
    }
    let proofObj = null;
    if (vaultState.ownerUnlocked && vaultState.ownerAuthProofHex) {
      proofObj = { k: "owner", v: vaultState.ownerAuthProofHex };
    } else if (appState.authMode === "family_key" && vaultState.memberAuthProofHex) {
      proofObj = {
        k: "family",
        v: vaultState.memberAuthProofHex,
        s: readMemberSessionToken() || undefined,
      };
    } else if (readSessionAdminToken()) {
      proofObj = { k: "admin", v: readSessionAdminToken() };
    }
    if (!proofObj) return;
    const protoB64 = bytesToBase64Url(enc.encode(JSON.stringify(proofObj)));
    const wsProto = window.location.protocol === "https:" ? "wss:" : "ws:";
    const wsUrl = wsProto + "//" + window.location.host + "/api/v1/dashboard/ws";
    const ws = new WebSocket(wsUrl, ["agy-fc-dash-v2", "proof." + protoB64]);
    ws.addEventListener("message", async (ev) => {
      try {
        const msg = JSON.parse(String(ev.data || "{}"));
        if (
          msg.type === "GRANT_REQUEST_CREATED" ||
          msg.type === "GRANT_VOTE_UPDATED" ||
          msg.type === "GRANT_DECIDED" ||
          msg.type === "RECONCILIATION_ALERT" ||
          msg.type === "POLICY_UPDATED"
        ) {
          await loadLiveDashboard(true);
        } else if (msg.type === "CHAT_MESSAGE_CREATED" && msg.message) {
          if (msg.roomId === appState.activeChatRoomId) {
            if (!appState.chatMessages.some((m) => m.msgId === msg.message.msgId)) {
              appState.chatMessages.push(msg.message);
              await renderChatMessages();
            }
          }
        }
      } catch {
        // Ignore malformed frame
      }
    });
    appState.ws = ws;
  } catch {
    // Graceful degradation without WS
  }
}

async function resolveMemberLabel(familyId, accountBlindId, e2eeProfileBlob) {
  if (vaultState.unlocked && vaultState.familyId === familyId && e2eeProfileBlob) {
    const decProf = await decryptE2eeObject(
      vaultState.kE2ee,
      AAD_BUILDERS.memberProfile(familyId, accountBlindId),
      e2eeProfileBlob,
    );
    if (decProf && decProf.nickname) return decProf.nickname;
  }
  return t("blindPrefix") + shortHex(accountBlindId);
}

// ----------------------------------------------------------------------------
// Offline Interactive ?demo=1 Dataset (Full v2.0 Features + Real WebCrypto)
// ----------------------------------------------------------------------------
async function buildOfflineDemoDataset() {
  const demoFamilyId = "00000000-0000-4000-8000-000000000001";
  const demoPasskey = "agy-fam-v1-ZGVtb19mYW1pbHlfcGFzc2tleV8yNTZiaXRfZW50cm9weQ";
  const keys = await deriveFamilyKeys(demoPasskey, demoFamilyId, 600000);
  const ownerKp = await generateOwnerAsymmetricKeyPair();

  vaultState = {
    unlocked: true,
    familyId: demoFamilyId,
    ...keys,
    ownerUnlocked: true,
    ownerAuthProofHex: "demo",
    kOwnerWrap: null,
    adminEcdhPrivateKey: ownerKp.privateKey,
  };

  const famInput = document.getElementById("input-family-id");
  const passInput = document.getElementById("input-passkey");
  if (famInput) famInput.value = demoFamilyId;
  if (passInput) passInput.value = demoPasskey;

  const nowMs = Date.now();
  const resetGem5hMs = nowMs + 285 * 60_000;
  const resetGemWeeklyMs = nowMs + (3 * 24 + 14) * 3_600_000;
  const reset3p5hMs = nowMs + 183 * 60_000;
  const reset3pWeeklyMs = nowMs + (5 * 24 + 8) * 3_600_000;

  const [s1Id, s2Id, s3Id, s4Id, s5Id, s6Id] = await Promise.all([
    computeAccountBlindId(keys.kBlind, "owner@example.com"),
    computeAccountBlindId(keys.kBlind, "member2@example.com"),
    computeAccountBlindId(keys.kBlind, "member3@example.com"),
    computeAccountBlindId(keys.kBlind, "member4@example.com"),
    computeAccountBlindId(keys.kBlind, "member5@example.com"),
    computeAccountBlindId(keys.kBlind, "member6@example.org"),
  ]);

  const seatDefs = [
    [s1Id, t("demoSeat1Name")],
    [s2Id, t("demoSeat2Name")],
    [s3Id, t("demoSeat3Name")],
    [s4Id, t("demoSeat4Name")],
    [s5Id, t("demoSeat5Name")],
    [s6Id, t("demoSeat6Name")],
  ];
  const profBlobs = await Promise.all(
    seatDefs.map(([id, nickname]) =>
      encryptE2eeObject(keys.kE2ee, AAD_BUILDERS.memberProfile(demoFamilyId, id), { nickname }),
    ),
  );

  const devDefs = [
    ["10000000-0000-4000-8000-000000000011", t("demoDev1Label")],
    ["10000000-0000-4000-8000-000000000022", t("demoDev2Label")],
    ["10000000-0000-4000-8000-000000000033", t("demoDev3Label")],
    ["10000000-0000-4000-8000-000000000044", t("demoDev4Label")],
  ];
  const devBlobs = await Promise.all(
    devDefs.map(([devId, label]) =>
      encryptE2eeObject(keys.kE2ee, AAD_BUILDERS.deviceLabel(demoFamilyId, devId), { label }),
    ),
  );

  const grantId = "30000000-0000-4000-8000-000000000077";
  const grantBlob = await encryptE2eeObject(
    keys.kE2ee,
    AAD_BUILDERS.grantNote(demoFamilyId, grantId, s2Id, reset3p5hMs),
    { reason: t("demoGrantReason") },
  );

  const room1Id = "40000000-0000-4000-8000-000000000001";
  const room2Id = "40000000-0000-4000-8000-000000000002";
  const [room1Key, room2Key, room1NameBlob, room2NameBlob] = await Promise.all([
    deriveChatRoomKey(keys.kChatBase, room1Id, 1),
    deriveChatRoomKey(keys.kChatBase, room2Id, 1),
    encryptE2eeObject(keys.kE2ee, AAD_BUILDERS.chatRoomName(demoFamilyId, room1Id, 1), { name: t("demoChatRoom1") }),
    encryptE2eeObject(keys.kE2ee, AAD_BUILDERS.chatRoomName(demoFamilyId, room2Id, 1), { name: t("demoChatRoom2") }),
  ]);

  const rawMsgs = [
    { id: "50000000-0000-4000-8000-000000000001", roomId: room1Id, key: room1Key, sender: s1Id, ts: nowMs - 420_000, text: t("demoChatR1M1") },
    { id: "50000000-0000-4000-8000-000000000002", roomId: room1Id, key: room1Key, sender: s2Id, ts: nowMs - 210_000, text: t("demoChatR1M2") },
    { id: "50000000-0000-4000-8000-000000000003", roomId: room1Id, key: room1Key, sender: s3Id, ts: nowMs - 65_000, text: t("demoChatR1M3") },
    { id: "50000000-0000-4000-8000-000000000004", roomId: room2Id, key: room2Key, sender: s1Id, ts: nowMs - 300_000, text: t("demoChatR2M1") },
    { id: "50000000-0000-4000-8000-000000000005", roomId: room2Id, key: room2Key, sender: s2Id, ts: nowMs - 90_000, text: t("demoChatR2M2") },
  ];
  const chatMessages = await Promise.all(
    rawMsgs.map(async (m) => ({
      msgId: m.id,
      roomId: m.roomId,
      senderAccountBlindId: m.sender,
      msgKind: "text",
      sentAtMs: m.ts,
      e2eeBodyBlob: await encryptE2eeObject(
        m.key,
        AAD_BUILDERS.chatMsg(demoFamilyId, m.roomId, m.id, m.ts),
        { text: m.text },
      ),
    })),
  );

  // Full 30-day smooth pre-aggregated series
  const dailySeries = [];
  const curve = [
    0.82, 0.96, 1.12, 1.04, 1.38, 1.54, 1.22, 0.91, 1.08, 1.29,
    1.46, 1.62, 1.41, 1.15, 0.98, 1.24, 1.49, 1.71, 1.56, 1.33,
    1.18, 1.05, 1.32, 1.58, 1.66, 1.44, 1.28, 1.52, 1.61, 1.47,
  ];
  for (let d = 29; d >= 0; d--) {
    const dayKey = new Date(nowMs - d * 86_400_000).toISOString().slice(0, 10);
    const factor = curve[29 - d] || 1.1;
    dailySeries.push({
      dayKey,
      stepsCount: Math.round(52 * factor),
      totalTokens: Math.round(920_000 * factor),
      costMicroUsd: Math.round(1_450_000 * factor),
      provisionalCount: 0,
    });
  }

  // Sample paginated audit rows for on-demand "Load Latest 25 Events"
  const rawEvents = [
    { id: "60000000-0000-4000-8000-000000000001", who: s1Id, bucketId: "3p-5h", ts: nowMs - 4 * 60_000, tokens: 128_400, cost: 380_000, status: "priced", model: "claude-sonnet-4-6" },
    { id: "60000000-0000-4000-8000-000000000002", who: s2Id, bucketId: "3p-5h", ts: nowMs - 11 * 60_000, tokens: 96_200, cost: 440_000, status: "priced", model: "claude-opus-4-6" },
    { id: "60000000-0000-4000-8000-000000000003", who: s3Id, bucketId: "gemini-5h", ts: nowMs - 19 * 60_000, tokens: 184_000, cost: 160_000, status: "priced", model: "gemini-4-neon" },
    { id: "60000000-0000-4000-8000-000000000004", who: s4Id, bucketId: "gemini-5h", ts: nowMs - 34 * 60_000, tokens: 74_500, cost: 90_000, status: "priced", model: "gemini-2.5-pro" },
    { id: "60000000-0000-4000-8000-000000000005", who: s1Id, bucketId: "3p-weekly", ts: nowMs - 52 * 60_000, tokens: 112_000, cost: 310_000, status: "provisional_priced", model: "claude-sonnet-4-6" },
  ];
  const demoEvents = await Promise.all(
    rawEvents.map(async (ev) => {
      const minuteMs = Math.floor(ev.ts / 60_000) * 60_000;
      return {
        eventId: ev.id,
        accountBlindId: ev.who,
        bucketId: ev.bucketId,
        occurredMinuteMs: minuteMs,
        totalTokens: ev.tokens,
        costMicroUsd: ev.cost,
        pricingStatus: ev.status,
        e2eeDetailBlob: await encryptE2eeObject(
          keys.kE2ee,
          AAD_BUILDERS.eventDetail(demoFamilyId, ev.who, ev.id, minuteMs),
          { model: ev.model },
        ),
      };
    }),
  );

  appState.summary = {
    needsBootstrap: false,
    viewer: { accountBlindId: s1Id, role: "admin" },
    v2KeysConfigured: true,
    family: { familyId: demoFamilyId, privacyMode: "e2ee_strict", policyRevision: 7 },
    todayKey: new Date(nowMs).toISOString().slice(0, 10),
    todayTotals: { stepsCount: 112, totalTokens: 2_310_000, costMicroUsd: 3_180_000, buckets: [] },
    calibrations: [],
    pendingGrants: [],
    liveState: {
      liveLedger: [
        { accountBlindId: s1Id, bucketId: "gemini-5h", windowResetAtMs: resetGem5hMs, usedEstimatedPpm: 60_000, officialRemPpm: 860_000, updatedAtMs: nowMs },
        { accountBlindId: s3Id, bucketId: "gemini-5h", windowResetAtMs: resetGem5hMs, usedEstimatedPpm: 50_000, officialRemPpm: 860_000, updatedAtMs: nowMs },
        { accountBlindId: s4Id, bucketId: "gemini-5h", windowResetAtMs: resetGem5hMs, usedEstimatedPpm: 30_000, officialRemPpm: 860_000, updatedAtMs: nowMs },
        { accountBlindId: s1Id, bucketId: "gemini-weekly", windowResetAtMs: resetGemWeeklyMs, usedEstimatedPpm: 140_000, officialRemPpm: 740_000, updatedAtMs: nowMs },
        { accountBlindId: s1Id, bucketId: "3p-5h", windowResetAtMs: reset3p5hMs, usedEstimatedPpm: 180_000, officialRemPpm: 420_000, updatedAtMs: nowMs },
        { accountBlindId: s2Id, bucketId: "3p-5h", windowResetAtMs: reset3p5hMs, usedEstimatedPpm: 140_000, officialRemPpm: 420_000, updatedAtMs: nowMs },
        { accountBlindId: s3Id, bucketId: "3p-5h", windowResetAtMs: reset3p5hMs, usedEstimatedPpm: 100_000, officialRemPpm: 420_000, updatedAtMs: nowMs },
        { accountBlindId: s4Id, bucketId: "3p-5h", windowResetAtMs: reset3p5hMs, usedEstimatedPpm: 60_000, officialRemPpm: 420_000, updatedAtMs: nowMs },
        { accountBlindId: s1Id, bucketId: "3p-weekly", windowResetAtMs: reset3pWeeklyMs, usedEstimatedPpm: 260_000, officialRemPpm: 310_000, updatedAtMs: nowMs },
      ],
      activeLeases: [
        {
          leaseId: "20000000-0000-4000-8000-000000000099",
          bucketId: "3p-5h",
          workloadKind: "heavy_swarm",
          estBurnPpmPerMin: 11_500,
          expiresAtMs: nowMs + 134_000,
        },
      ],
      reconciliation: [
        {
          bucketId: "3p-5h",
          officialUsedPct: 58.0,
          reportedTotalUsedPct: 48.0,
          unattributedGapPct: 10.0,
          ghostDropPct: 0,
          status: "alert_unattributed",
          suspectCount: 1,
        },
        {
          bucketId: "gemini-5h",
          officialUsedPct: 14.0,
          reportedTotalUsedPct: 14.0,
          unattributedGapPct: 0.0,
          ghostDropPct: 0,
          status: "reconciled",
          suspectCount: 1,
        },
      ],
    },
  };

  appState.membersData = {
    todayKey: appState.summary.todayKey,
    members: [
      { accountBlindId: s1Id, role: "admin", accessPolicy: "authorized", pluginInstalled: true, activeStatus: "installed_active", hasPin: true, e2eeProfileBlob: profBlobs[0], policies: [{ bucketId: "3p-5h", allocatedPpm: 300_000, burstMaxPpm: 550_000 }], todayUsage: { stepsCount: 44, totalTokens: 920_000, costMicroUsd: 1_260_000 } },
      { accountBlindId: s2Id, role: "member", accessPolicy: "authorized", pluginInstalled: true, activeStatus: "installed_active", hasPin: true, e2eeProfileBlob: profBlobs[1], policies: [{ bucketId: "3p-5h", allocatedPpm: 250_000, burstMaxPpm: 500_000 }], todayUsage: { stepsCount: 33, totalTokens: 710_000, costMicroUsd: 1_040_000 } },
      { accountBlindId: s3Id, role: "member", accessPolicy: "authorized", pluginInstalled: true, activeStatus: "installed_active", hasPin: true, e2eeProfileBlob: profBlobs[2], policies: [{ bucketId: "3p-5h", allocatedPpm: 200_000, burstMaxPpm: 450_000 }], todayUsage: { stepsCount: 22, totalTokens: 430_000, costMicroUsd: 560_000 } },
      { accountBlindId: s4Id, role: "member", accessPolicy: "authorized", pluginInstalled: true, activeStatus: "installed_idle", hasPin: true, e2eeProfileBlob: profBlobs[3], policies: [{ bucketId: "3p-5h", allocatedPpm: 150_000, burstMaxPpm: 400_000 }], todayUsage: { stepsCount: 13, totalTokens: 250_000, costMicroUsd: 320_000 } },
      { accountBlindId: s5Id, role: "member", accessPolicy: "authorized", pluginInstalled: false, activeStatus: "not_installed", hasPin: false, e2eeProfileBlob: profBlobs[4], policies: [{ bucketId: "3p-5h", allocatedPpm: 100_000, burstMaxPpm: 300_000 }], todayUsage: { stepsCount: 0, totalTokens: 0, costMicroUsd: 0 } },
      { accountBlindId: s6Id, role: "member", accessPolicy: "restricted", pluginInstalled: false, activeStatus: "not_installed", hasPin: false, e2eeProfileBlob: profBlobs[5], policies: [], todayUsage: { stepsCount: 0, totalTokens: 0, costMicroUsd: 0 } },
    ],
    devices: devDefs.map(([deviceId], idx) => ({
      deviceId,
      status: "active",
      e2eeDeviceLabel: devBlobs[idx],
    })),
  };

  appState.grants = [
    {
      grantId,
      accountBlindId: s2Id,
      bucketId: "3p-5h",
      windowResetAtMs: reset3p5hMs,
      extraPpm: 150_000,
      status: "pending",
      e2eeReasonBlob: grantBlob,
      approveCount: 2,
      rejectCount: 0,
      requiredApprovals: 3,
      eligibleVoterCount: 5,
      myVote: null,
      expiresAtMs: nowMs + 25 * 60_000,
      createdAtMs: nowMs - 180_000,
    },
  ];

  appState.trends = {
    dailySeries,
    memberRankings: [
      { accountBlindId: s1Id, stepsCount: 540, totalTokens: 11_400_000, costMicroUsd: 16_200_000 },
      { accountBlindId: s2Id, stepsCount: 410, totalTokens: 8_700_000, costMicroUsd: 13_400_000 },
      { accountBlindId: s3Id, stepsCount: 305, totalTokens: 6_300_000, costMicroUsd: 8_100_000 },
      { accountBlindId: s4Id, stepsCount: 192, totalTokens: 3_800_000, costMicroUsd: 4_900_000 },
    ],
    rollups: [],
  };

  appState.ownerModels = {
    v2KeysConfigured: true,
    demoDecrypted: [
      { accountBlindId: s1Id, bucketId: "3p-5h", models: { "gemini-4-neon": { pct: 12.0, steps: 19 }, "claude-sonnet-4-6": { pct: 18.0, steps: 25 } } },
      { accountBlindId: s2Id, bucketId: "3p-5h", models: { "gemini-2.5-pro": { pct: 7.5, steps: 11 }, "claude-opus-4-6": { pct: 14.0, steps: 22 } } },
      { accountBlindId: s3Id, bucketId: "gemini-5h", models: { "gemini-4-neon": { pct: 14.5, steps: 16 }, "gpt-5": { pct: 5.5, steps: 6 } } },
      { accountBlindId: s4Id, bucketId: "gemini-5h", models: { "gemini-2.5-flash": { pct: 9.0, steps: 10 }, "claude-sonnet-4-6": { pct: 3.0, steps: 3 } } },
    ],
  };

  appState.chatRooms = [
    {
      roomId: room1Id,
      e2eeRoomNameBlob: room1NameBlob,
      creatorAccountBlindId: s1Id,
      keyVersion: 1,
      isDefaultFamilyRoom: true,
      memberAccountBlindIds: [s1Id, s2Id, s3Id, s4Id, s5Id, s6Id],
      createdAtMs: nowMs - 86_400_000,
    },
    {
      roomId: room2Id,
      e2eeRoomNameBlob: room2NameBlob,
      creatorAccountBlindId: s1Id,
      keyVersion: 1,
      isDefaultFamilyRoom: false,
      memberAccountBlindIds: [s1Id, s2Id, s3Id],
      createdAtMs: nowMs - 7_200_000,
    },
  ];
  appState.chatFamilyMembers = appState.membersData.members.map((m) => ({
    accountBlindId: m.accountBlindId,
    accessPolicy: m.accessPolicy,
    e2eeProfileBlob: m.e2eeProfileBlob,
  }));
  if (!appState.chatRooms.some((r) => r.roomId === appState.activeChatRoomId)) {
    appState.activeChatRoomId = room1Id;
  }
  appState.chatMessages = chatMessages;
  appState.demoEvents = demoEvents;
  if (appState.eventsLoaded) {
    appState.events = demoEvents;
  }
}

// ----------------------------------------------------------------------------
// Rendering Pipeline
// ----------------------------------------------------------------------------
function buildChamberCard(bucketId, info, nowMs) {
  const remPpm = info.officialRemPpm ?? Math.max(0, 1_000_000 - (info.usedEstimatedPpm || 0));
  const usedPct = Math.max(0, Math.min(100, (1_000_000 - remPpm) / 10_000));
  const remPct = Math.max(0, Math.min(100, 100 - usedPct));
  const tier = classifyQuotaAlertTier(usedPct);
  const tierLabel = appState.locale === "zh-CN" ? tier.zh : tier.en;
  const winName = formatBucketWindowName(bucketId);

  const chamber = el("div", "chamber");
  const head = el("div", "chamber__head");
  head.appendChild(el("span", "chamber__name", winName));
  head.appendChild(makeDotPill("pill--tier-" + tier.id, "status-dot--" + tier.id, tierLabel));
  chamber.appendChild(head);

  const metrics = el("div", "chamber__metrics");
  const bigWrap = el("div", "big-pct-wrap");
  bigWrap.appendChild(el("span", "big-pct mono", Math.round(remPct) + "%"));
  bigWrap.appendChild(el("span", "big-pct__unit", t("remainUnit")));
  metrics.appendChild(bigWrap);
  metrics.appendChild(el("span", "used-readout mono", t("usedPrefix") + Math.round(usedPct) + "%"));
  chamber.appendChild(metrics);

  const gaugeWrap = el("div", "tick-gauge-wrap");
  gaugeWrap.appendChild(
    renderTickGauge(remPct, tier.id, formatBucketFullLabel(bucketId) + " " + Math.round(remPct) + "%"),
  );
  const scale = el("div", "tick-scale mono");
  for (const mark of ["0", "25", "50", "75", "100%"]) {
    scale.appendChild(el("span", "", mark));
  }
  gaugeWrap.appendChild(scale);
  chamber.appendChild(gaugeWrap);

  const resetMs = Number(info.windowResetAtMs || 0);
  if (isWeeklyBucket(bucketId) && resetMs > nowMs) {
    const daysLeft = Math.max(0.25, (resetMs - nowMs) / 86_400_000);
    const dailyAllowance = Math.min(remPct, remPct / daysLeft);
    const pace = el("div", "chamber__pace");
    pace.appendChild(el("span", "", t("dailyPaceLabel")));
    pace.appendChild(el("strong", "mono", dailyAllowance.toFixed(1) + "%"));
    chamber.appendChild(pace);
  } else if (remPct < 20) {
    const frozenWrap = el("div");
    frozenWrap.appendChild(makeDotPill("pill--tier-L5", "status-dot--L5", t("elasticFrozenTag")));
    chamber.appendChild(frozenWrap);
  }

  const foot = el("div", "chamber__foot");
  if (resetMs > 0) {
    foot.appendChild(el("span", "", formatResetCountdown(resetMs, nowMs)));
    foot.appendChild(el("span", "chamber__clock mono", formatResetWallClock(resetMs, nowMs)));
  } else {
    foot.appendChild(el("span", "", t("untouchedFull")));
  }
  chamber.appendChild(foot);
  return { chamber, tier, usedPct };
}

async function renderAll() {
  if (typeof document === "undefined") return;
  applyStaticI18nToDom();

  const summary = appState.summary;
  const familyId = summary?.family?.familyId || vaultState.familyId || appState.familyInfo?.familyId || "";
  const isAdmin = appState.isDemo || summary?.viewer?.role === "admin";
  const showAuthCard = appState.needsAdminAuth && !appState.isDemo;
  const showBootstrap = appState.needsBootstrap && !appState.needsAdminAuth;
  const showWorkspace = !showAuthCard && !showBootstrap;
  const members = appState.membersData?.members || [];
  const devices = appState.membersData?.devices || [];
  const nowMs = Date.now();

  // Telemetry connection mode pill
  const modeBadge = document.getElementById("mode-badge");
  if (modeBadge) {
    clearChildren(modeBadge);
    let modeText = t("modeCfAccessOk");
    let pillCls = "pill pill--ok";
    let dotCls = "status-dot status-dot--ok";
    if (appState.isDemo) {
      modeText = t("modeDemo");
      pillCls = "pill pill--accent";
      dotCls = "status-dot status-dot--L1";
    } else if (appState.needsAdminAuth) {
      modeText = t("modeNeedAdminToken");
      pillCls = "pill pill--warn";
      dotCls = "status-dot status-dot--warn";
    } else if (appState.needsBootstrap) {
      modeText = t("modeNeedBootstrap");
      pillCls = "pill pill--warn";
      dotCls = "status-dot status-dot--warn";
    } else if (appState.authMode === "owner_key") {
      modeText = t("modeOwnerKeyOk");
    } else if (appState.authMode === "family_key") {
      modeText = t("modeFamilyKeyOk");
      pillCls = "pill pill--tier-L2";
      dotCls = "status-dot status-dot--L2";
    } else if (readSessionAdminToken()) {
      modeText = t("modeAdminTokenOk");
    }
    modeBadge.className = pillCls;
    modeBadge.appendChild(el("span", dotCls));
    modeBadge.appendChild(el("span", "", modeText));
  }

  // Vault status badge & keyring actions
  const vaultBadge = document.getElementById("vault-badge");
  const lockBtn = document.getElementById("btn-lock-vault");
  const setupDualBtn = document.getElementById("btn-open-v2-keys");
  if (vaultBadge) {
    clearChildren(vaultBadge);
    vaultBadge.className = vaultState.unlocked ? "pill pill--ok" : "pill pill--warn";
    vaultBadge.appendChild(el("span", vaultState.unlocked ? "status-dot status-dot--ok" : "status-dot status-dot--warn"));
    vaultBadge.appendChild(el("span", "", vaultState.unlocked ? t("vaultUnlocked") : t("vaultLocked")));
  }
  lockBtn?.classList.toggle("is-hidden", !vaultState.unlocked);
  setupDualBtn?.classList.toggle("is-hidden", !isAdmin || appState.needsAdminAuth || appState.needsBootstrap);
  applyKeyringDrawerState();

  const clearTokBtn = document.getElementById("btn-clear-admin-token");
  clearTokBtn?.classList.toggle(
    "is-hidden",
    appState.isDemo || (!readSessionAdminToken() && !vaultState.unlocked && !vaultState.ownerUnlocked),
  );

  document.getElementById("admin-auth-card")?.classList.toggle("is-hidden", !showAuthCard);
  document.getElementById("bootstrap-card")?.classList.toggle("is-hidden", !showBootstrap);
  document.getElementById("dashboard-workspace")?.classList.toggle("is-hidden", !showWorkspace);

  // Strict role segregation in DOM (dignified locked Slate Instrument notice for Family Shared Key members)
  document.getElementById("owner-only-section")?.classList.toggle("is-hidden", !isAdmin);
  document.getElementById("owner-events-section")?.classList.toggle("is-hidden", !isAdmin);
  document.getElementById("owner-member-locked")?.classList.toggle(
    "is-hidden",
    isAdmin || showAuthCard || showBootstrap,
  );
  document.getElementById("admin-enroll-wrap")?.classList.toggle("is-hidden", !isAdmin);
  document.getElementById("admin-devices-wrap")?.classList.toggle("is-hidden", !isAdmin);
  document.getElementById("btn-toggle-add-member")?.classList.toggle("is-hidden", !isAdmin);
  document.getElementById("th-quick-tune")?.classList.toggle("is-hidden", !isAdmin);

  const seatsPrivacyPill = document.getElementById("seats-privacy-pill");
  if (seatsPrivacyPill) {
    seatsPrivacyPill.textContent = isAdmin ? t("seatsViewOwnerPill") : t("seatsViewMemberPill");
  }
  const seatsFoot = document.getElementById("seats-foot-text");
  if (seatsFoot) {
    seatsFoot.textContent = isAdmin ? t("seatsFootOwner") : t("seatsFootMember");
  }

  // Seat Claim card shown to Family Key members who haven't claimed a seat yet
  const showSeatClaim =
    !appState.isDemo &&
    !isAdmin &&
    !appState.needsAdminAuth &&
    !appState.needsBootstrap &&
    appState.authMode === "family_key" &&
    !summary?.viewer?.accountBlindId;
  document.getElementById("seat-claim-card")?.classList.toggle("is-hidden", !showSeatClaim);

  // Build nickname map
  const memberNameMap = new Map();
  for (const m of members) {
    const label = await resolveMemberLabel(familyId, m.accountBlindId, m.e2eeProfileBlob);
    memberNameMap.set(m.accountBlindId, label);
  }
  lastMemberNameMap = memberNameMap;

  // Populate datalist for grant requester helper
  const grantDatalist = document.getElementById("grant-member-options");
  if (grantDatalist) {
    clearChildren(grantDatalist);
    for (const m of members) {
      if (m.accessPolicy !== "authorized") continue;
      const opt = document.createElement("option");
      opt.value = m.accountBlindId;
      opt.label = memberNameMap.get(m.accountBlindId) || shortHex(m.accountBlindId);
      grantDatalist.appendChild(opt);
    }
  }

  // Populate seat claim dropdown
  const claimSelect = document.getElementById("claim-seat-select");
  if (claimSelect && showSeatClaim) {
    clearChildren(claimSelect);
    for (const m of members) {
      const opt = el(
        "option",
        "",
        (memberNameMap.get(m.accountBlindId) || shortHex(m.accountBlindId)) +
          " (" +
          (m.accessPolicy === "authorized" ? t("policyAuthorized") : t("policyRestricted")) +
          ")",
      );
      opt.value = m.accountBlindId;
      claimSelect.appendChild(opt);
    }
  }

  // KPI ledger & rail live counters
  const recons = summary?.liveState?.reconciliation || [];
  const primaryRecon = recons[0] || {
    bucketId: "3p-5h",
    officialUsedPct: 0,
    reportedTotalUsedPct: 0,
    unattributedGapPct: 0,
  };
  const authMemberCount = members.filter((m) => m.accessPolicy === "authorized").length;
  const installedCount = members.filter((m) => m.pluginInstalled).length;
  const missingAuthPluginCount = members.filter(
    (m) => m.accessPolicy === "authorized" && !m.pluginInstalled,
  ).length;
  const pendingGrantCount = (appState.grants || []).filter((g) => g.status === "pending").length;

  const railSeats = document.getElementById("rail-seats-count");
  if (railSeats) railSeats.textContent = String(members.length);
  const railVotes = document.getElementById("rail-vote-count");
  if (railVotes) {
    railVotes.textContent = String(pendingGrantCount);
    railVotes.classList.toggle("is-hidden", pendingGrantCount === 0);
  }

  const kpiBucketHint = document.getElementById("kpi-primary-bucket-hint");
  if (kpiBucketHint) kpiBucketHint.textContent = formatBucketShortLabel(primaryRecon.bucketId);
  const kpiCost = document.getElementById("kpi-today-cost");
  if (kpiCost) kpiCost.textContent = Number(primaryRecon.officialUsedPct || 0).toFixed(1) + "%";
  const kpiSteps = document.getElementById("kpi-today-steps");
  if (kpiSteps) {
    kpiSteps.textContent =
      Number(primaryRecon.reportedTotalUsedPct || 0).toFixed(1) +
      "% / " +
      Number(primaryRecon.unattributedGapPct || 0).toFixed(1) +
      "%";
  }
  const kpiMembers = document.getElementById("kpi-members-devices");
  if (kpiMembers) kpiMembers.textContent = authMemberCount + " / " + installedCount;
  const kpiSeatsHint = document.getElementById("kpi-seats-hint");
  if (kpiSeatsHint) {
    kpiSeatsHint.textContent =
      missingAuthPluginCount > 0
        ? missingAuthPluginCount + t("kpiSeatsHintMissingSuffix")
        : t("kpiSeatsHintAllOk");
  }
  const kpiGrants = document.getElementById("kpi-pending-grants");
  if (kpiGrants) kpiGrants.textContent = String(pendingGrantCount);
  const kpiGrantsHint = document.getElementById("kpi-grants-hint");
  if (kpiGrantsHint) {
    if (authMemberCount > 0) {
      const quorum = Math.floor(authMemberCount / 2) + 1;
      kpiGrantsHint.textContent =
        t("kpiGrantsHintQuorumPrefix") + quorum + t("kpiGrantsHintQuorumSuffix");
    } else {
      kpiGrantsHint.textContent = t("kpiGrantsHint");
    }
  }

  const revPill = document.getElementById("policy-rev-pill");
  if (revPill) revPill.textContent = t("policyRevPrefix") + (summary?.family?.policyRevision ?? 1);

  // Anti-carpool drift banner & stacked optical calibration rulers
  const hasAlertRecon =
    showWorkspace &&
    recons.some((r) => r.status === "alert_unattributed" || r.status === "alert_ghost_drop");
  document.getElementById("drift-banner")?.classList.toggle("is-hidden", !hasAlertRecon);

  const reconPill = document.getElementById("recon-status-pill");
  if (reconPill) {
    if (recons.some((r) => r.status === "alert_ghost_drop")) {
      reconPill.textContent = t("reconGhostPill");
      reconPill.className = "pill pill--danger";
    } else if (recons.some((r) => r.status === "alert_unattributed")) {
      reconPill.textContent = t("reconAlertPill");
      reconPill.className = "pill pill--danger";
    } else if (recons.some((r) => r.status === "minor_drift")) {
      reconPill.textContent = t("reconWarnPill");
      reconPill.className = "pill pill--warn";
    } else {
      reconPill.textContent = t("reconOkPill");
      reconPill.className = "pill pill--ok";
    }
  }

  const reconHost = document.getElementById("recon-bars-host");
  if (reconHost) {
    clearChildren(reconHost);
    const liveLedger = summary?.liveState?.liveLedger || [];
    const authUnmonitored = members.filter((m) => m.accessPolicy === "authorized" && !m.pluginInstalled);
    const suspectPool = authUnmonitored.length > 0 ? authUnmonitored : members.filter((m) => !m.pluginInstalled);
    const suspectNames = suspectPool.map((m) => memberNameMap.get(m.accountBlindId) || shortHex(m.accountBlindId));

    if (recons.length === 0) {
      reconHost.appendChild(el("div", "empty-hint", t("reconEmpty")));
    } else {
      recons.forEach((r, rowIndex) => {
        const isGhost = r.status === "alert_ghost_drop";
        const isAlert = isGhost || r.status === "alert_unattributed";
        const isMinor = r.status === "minor_drift";
        const card = el("div", isAlert ? "recon-item recon-item--alert" : "recon-item");

        const hdr = el("div", "recon-header");
        hdr.appendChild(el("strong", "recon-header__title", formatBucketFullLabel(r.bucketId)));
        const badgeCls = isAlert ? "pill--danger" : isMinor ? "pill--warn" : "pill--ok";
        const dotCls = isAlert ? "status-dot--L4" : isMinor ? "status-dot--L3" : "status-dot--L1";
        const badgeTxt = isGhost
          ? t("reconGhostPill")
          : isAlert
            ? Number(r.unattributedGapPct || 0).toFixed(1) + "% · " + t("reconAlertPill")
            : isMinor
              ? Number(r.unattributedGapPct || 0).toFixed(1) + "% · " + t("reconWarnPill")
              : "0.0% · " + t("reconOkPill");
        hdr.appendChild(makeDotPill(badgeCls, dotCls, badgeTxt));
        card.appendChild(hdr);

        const segments = [];
        const bucketLive = liveLedger.filter((l) => l.bucketId === r.bucketId && (l.usedEstimatedPpm || 0) > 0);
        bucketLive.forEach((l, idx) => {
          segments.push({
            label: memberNameMap.get(l.accountBlindId) || shortHex(l.accountBlindId),
            pct: (l.usedEstimatedPpm || 0) / 10_000,
            color: MEMBER_PALETTE[idx % MEMBER_PALETTE.length],
            dotCls: "status-dot--p" + (idx % 6),
            isGap: false,
          });
        });
        if (r.reportedTotalUsedPct > 0.1 && segments.length === 0) {
          segments.push({
            label: t("reconReportedLbl"),
            pct: Number(r.reportedTotalUsedPct || 0),
            color: "#2DD4BF",
            dotCls: "status-dot--p0",
            isGap: false,
          });
        }
        if (r.unattributedGapPct > 0.1) {
          segments.push({
            label: t("reconGapLbl"),
            pct: Number(r.unattributedGapPct || 0),
            color: isGhost ? "#EF4444" : "#F97316",
            dotCls: "status-dot--gap",
            isGap: true,
          });
        }

        const track = el("div", "ruler-track");
        track.appendChild(renderStackedReconBarSvg(segments, rowIndex, isGhost));
        card.appendChild(track);

        const ticks = el("div", "ruler-ticks mono");
        for (const tk of ["0%", "20%", "40%", "60%", "80%", "100%"]) {
          ticks.appendChild(el("span", "", tk));
        }
        card.appendChild(ticks);

        const stats = el("div", "ruler-stats");
        const c1 = el("div", "ruler-stat-cell");
        c1.appendChild(el("span", "ruler-stat-cell__label", t("reconOfficialLbl")));
        c1.appendChild(el("span", "ruler-stat-cell__val mono", Number(r.officialUsedPct || 0).toFixed(1) + "%"));

        const c2 = el("div", "ruler-stat-cell");
        const c2l = el("span", "ruler-stat-cell__label");
        c2l.appendChild(el("span", "swatch swatch--accent"));
        c2l.appendChild(el("span", "", t("reconReportedLbl")));
        c2.appendChild(c2l);
        c2.appendChild(el("span", "ruler-stat-cell__val mono", Number(r.reportedTotalUsedPct || 0).toFixed(1) + "%"));

        const c3 = el("div", "ruler-stat-cell");
        const c3l = el("span", "ruler-stat-cell__label");
        c3l.appendChild(el("span", "swatch swatch--gap"));
        c3l.appendChild(el("span", "", t("reconGapLbl")));
        c3.appendChild(c3l);
        c3.appendChild(el("span", "ruler-stat-cell__val mono", Number(r.unattributedGapPct || 0).toFixed(1) + "%"));
        stats.appendChild(c1);
        stats.appendChild(c2);
        stats.appendChild(c3);
        card.appendChild(stats);

        if (segments.length > 0) {
          const legend = el("div", "recon-legend");
          for (const seg of segments) {
            const item = el("span", "legend-item");
            item.appendChild(el("span", "status-dot " + seg.dotCls));
            const nameSpan = el("span", seg.isGap ? "" : "privacy-sensitive", seg.label);
            item.appendChild(nameSpan);
            item.appendChild(el("span", "mono", seg.pct.toFixed(1) + "%"));
            legend.appendChild(item);
          }
          card.appendChild(legend);
        }

        if (isAlert && suspectNames.length > 0) {
          const strip = el("div", "alert-strip");
          strip.appendChild(makeIconSvg("alert", "icon icon--warn"));
          const msg = el("div");
          msg.appendChild(document.createTextNode(t("reconSuspectHint")));
          msg.appendChild(el("strong", "privacy-sensitive", suspectNames.join(" / ")));
          msg.appendChild(document.createTextNode(t("reconSuspectNote")));
          strip.appendChild(msg);
          card.appendChild(strip);
        }
        reconHost.appendChild(card);
      });
    }
  }

  // 1. Grouped Dual-Cycle 28-Segment Precision Tick-Bar Gauges (Zero Flow Credits)
  const gaugeHost = document.getElementById("bucket-gauges");
  const byBucket = getBucketMapFromSummary();
  if (gaugeHost) {
    clearChildren(gaugeHost);
    for (const defaultId of ["gemini-5h", "gemini-weekly", "3p-5h", "3p-weekly"]) {
      if (!byBucket.has(defaultId)) {
        byBucket.set(defaultId, { bucketId: defaultId, officialRemPpm: 1_000_000, windowResetAtMs: 0 });
      }
    }

    const groups = [
      { key: "gemini", title: t("poolTitleGemini"), sub: t("poolSubGemini"), ids: [] },
      { key: "3p", title: t("poolTitle3p"), sub: t("poolSub3p"), ids: [] },
      { key: "argon", title: t("poolTitleArgon"), sub: t("poolSubArgon"), ids: [] },
      { key: "other", title: t("poolTitleOther"), sub: t("poolSubOther"), ids: [] },
    ];
    for (const bucketId of byBucket.keys()) {
      const pk = classifyBucketPoolKey(bucketId);
      const target = groups.find((g) => g.key === pk) || groups[3];
      target.ids.push(bucketId);
    }
    const winRank = (id) => (isFiveHourBucket(id) ? 0 : isWeeklyBucket(id) ? 1 : 2);

    for (const grp of groups) {
      if (grp.ids.length === 0) continue;
      grp.ids.sort((a, b) => winRank(a) - winRank(b));
      const section = el("div", "pool-group");
      const head = el("div", "pool-group__head");
      const titles = el("div");
      titles.appendChild(el("h2", "pool-group__title", grp.title));
      titles.appendChild(el("p", "pool-group__sub", grp.sub));
      head.appendChild(titles);

      const grid = el("div", "chambers-grid");
      let worstUsed = -1;
      let worstTier = QUOTA_ALERT_TIERS[0];
      for (const bucketId of grp.ids) {
        const res = buildChamberCard(bucketId, byBucket.get(bucketId), nowMs);
        grid.appendChild(res.chamber);
        if (res.usedPct > worstUsed) {
          worstUsed = res.usedPct;
          worstTier = res.tier;
        }
      }
      head.appendChild(
        makeDotPill(
          "pill--tier-" + worstTier.id,
          "status-dot--" + worstTier.id,
          appState.locale === "zh-CN" ? worstTier.zh : worstTier.en,
        ),
      );
      section.appendChild(head);
      section.appendChild(grid);
      gaugeHost.appendChild(section);
    }
  }

  // Keep grant form reset readout synced with selected bucket
  const grantBucketSel = document.getElementById("grant-bucket-id");
  if (grantBucketSel) {
    syncGrantResetFieldFromBucket(grantBucketSel.value || "3p-5h");
  }

  // 2. Render Active 180s Cooperative Leases
  const leasesHost = document.getElementById("leases-list");
  const leasesCountPill = document.getElementById("leases-count-pill");
  const activeLeases = summary?.liveState?.activeLeases || [];
  if (leasesCountPill) {
    leasesCountPill.textContent = activeLeases.length + t("leasesActiveSuffix");
    leasesCountPill.className = activeLeases.length > 0 ? "pill pill--tier-L2" : "pill pill--ok";
  }
  if (leasesHost) {
    clearChildren(leasesHost);
    if (activeLeases.length === 0) {
      leasesHost.appendChild(el("div", "empty-hint", t("leasesEmpty")));
    } else {
      for (const lease of activeLeases) {
        const card = el("div", "lease-card");
        const expMs = Number(lease.expiresAtMs || nowMs);
        const remSec = Math.max(0, Math.round((expMs - nowMs) / 1000));
        const mm = pad2(Math.floor(remSec / 60));
        const ss = pad2(remSec % 60);
        const pct = Math.max(0, Math.min(100, (remSec / LEASE_TOTAL_SEC) * 100));
        card.setAttribute("data-lease-expires-ms", String(expMs));

        const clockRow = el("div", "lease-clock-row");
        const clockSpan = el("span", "lease-clock mono", mm + ":" + ss);
        clockSpan.setAttribute("data-lease-clock", "1");
        const secSpan = el("span", "meta-note mono", t("leaseRemainPrefix") + remSec + t("leaseRemainSuffix"));
        secSpan.setAttribute("data-lease-sec", "1");
        clockRow.appendChild(clockSpan);
        clockRow.appendChild(secSpan);
        card.appendChild(clockRow);

        card.appendChild(renderProgressBarSvg(pct, "#0EA5E9", 240, 6, "data-lease-bar"));

        const kv = el("div", "kv-list");
        const rows = [
          [t("leaseKeyPool"), formatBucketPoolName(lease.bucketId)],
          [t("leaseKeyWindow"), formatBucketWindowName(lease.bucketId)],
          [t("leaseKeyKind"), formatWorkloadKind(lease.workloadKind)],
          [t("leaseKeyBurn"), "~" + formatPctFromPpm(lease.estBurnPpmPerMin) + t("perMinUnit")],
        ];
        for (const [k, v] of rows) {
          const rEl = el("div", "kv-row");
          rEl.appendChild(el("span", "kv-row__k", k));
          rEl.appendChild(el("span", "kv-row__v", v));
          kv.appendChild(rEl);
        }
        card.appendChild(kv);
        leasesHost.appendChild(card);
      }
    }
  }

  // 3. Render Democratic Majority-Vote Grants
  const grantsHost = document.getElementById("grants-list");
  if (grantsHost) {
    clearChildren(grantsHost);
    if (appState.requiresAuthorizedSeatClaim && !isAdmin) {
      grantsHost.appendChild(el("div", "empty-hint", t("grantsNeedClaimHint")));
    } else if ((appState.grants || []).length === 0) {
      grantsHost.appendChild(el("div", "empty-hint", t("grantsEmpty")));
    } else {
      for (const g of appState.grants) {
        const card = el("div", "vote-card");
        const who = memberNameMap.get(g.accountBlindId) || t("blindPrefix") + shortHex(g.accountBlindId);
        const head = el("div", "vote-card__head");
        const whoWrap = el("div", "vote-card__who");
        whoWrap.appendChild(el("span", "monogram monogram--sm privacy-sensitive", monogramChar(who)));
        whoWrap.appendChild(el("span", "privacy-sensitive", who));
        head.appendChild(whoWrap);

        const statusLabel =
          g.status === "approved"
            ? t("grantStatusApproved")
            : g.status === "rejected"
              ? t("grantStatusRejected")
              : g.status === "expired"
                ? t("grantStatusExpired")
                : t("grantStatusPending");
        const statusCls =
          g.status === "approved"
            ? "pill--ok"
            : g.status === "pending"
              ? "pill--accent"
              : "pill--danger";
        head.appendChild(el("span", "pill " + statusCls, statusLabel));
        card.appendChild(head);

        const targetBar = el("div", "vote-card__target");
        targetBar.appendChild(el("span", "", formatBucketFullLabel(g.bucketId)));
        targetBar.appendChild(el("span", "vote-card__delta mono", "+" + formatPctFromPpm(g.extraPpm)));
        card.appendChild(targetBar);

        let noteDisplay = "";
        if (vaultState.unlocked && vaultState.familyId === familyId && g.e2eeReasonBlob) {
          const decNote = await decryptE2eeObject(
            vaultState.kE2ee,
            AAD_BUILDERS.grantNote(familyId, g.grantId, g.accountBlindId, g.windowResetAtMs),
            g.e2eeReasonBlob,
          );
          if (decNote && decNote.reason) noteDisplay = decNote.reason;
        } else if (g.e2eeReasonBlob) {
          noteDisplay = t("grantNoteLocked");
        }
        if (noteDisplay) {
          card.appendChild(el("div", "vote-reason", noteDisplay));
        }

        const reqVotes = Math.max(1, Number(g.requiredApprovals || 1));
        const appVotes = Number(g.approveCount || 0);
        const rejVotes = Number(g.rejectCount || 0);
        const eligVotes = Math.max(reqVotes, Math.min(12, Number(g.eligibleVoterCount || reqVotes)));

        const ballotRow = el("div", "ballot-row");
        ballotRow.setAttribute("aria-hidden", "true");
        for (let i = 0; i < eligVotes; i++) {
          let cls = "ballot-slot";
          if (i < appVotes) cls += " ballot-slot--yes";
          else if (i < appVotes + rejVotes) cls += " ballot-slot--no";
          if (i === reqVotes - 1 && reqVotes < eligVotes) cls += " ballot-slot--quorum";
          ballotRow.appendChild(el("span", cls));
        }
        card.appendChild(ballotRow);

        const meta = el("div", "vote-card__meta");
        meta.appendChild(
          el(
            "span",
            "mono",
            t("grantVoteTalliesPrefix") +
              appVotes +
              t("grantVoteTalliesNeed") +
              reqVotes +
              t("grantVoteTalliesTotal") +
              Number(g.eligibleVoterCount || eligVotes) +
              t("grantVoteTalliesSuffix") +
              rejVotes +
              ")",
          ),
        );
        meta.appendChild(
          el("span", "", t("grantWindowResetPrefix") + formatResetWallClock(g.windowResetAtMs, nowMs)),
        );
        card.appendChild(meta);

        if (g.status === "pending") {
          const actions = el("div", "btn-row btn-row--end");
          const voteNo = el("button", "btn btn--danger btn--sm");
          voteNo.type = "button";
          voteNo.appendChild(makeIconSvg("x", "icon-sm"));
          voteNo.appendChild(el("span", "", t("btnVoteReject")));
          voteNo.addEventListener("click", () => handleGrantVote(g.grantId, "reject"));

          const voteYes = el("button", "btn btn--primary btn--sm");
          voteYes.type = "button";
          voteYes.appendChild(makeIconSvg("check", "icon-sm"));
          voteYes.appendChild(el("span", "", t("btnVoteApprove")));
          voteYes.addEventListener("click", () => handleGrantVote(g.grantId, "approve"));

          actions.appendChild(voteNo);
          actions.appendChild(voteYes);
          card.appendChild(actions);
        }
        grantsHost.appendChild(card);
      }
    }
  }

  // 4. Render 6-Seat Permission x Plugin Installed Matrix
  const tbody = document.getElementById("members-tbody");
  if (tbody) {
    clearChildren(tbody);
    const liveLedger = summary?.liveState?.liveLedger || [];
    for (const m of members) {
      const tr = el("tr");
      const displayName = memberNameMap.get(m.accountBlindId) || shortHex(m.accountBlindId);

      const tdWho = el("td");
      const userBox = el("div", "seat-user");
      userBox.appendChild(el("span", "monogram", monogramChar(displayName)));
      const nameCol = el("div");
      nameCol.appendChild(el("span", "seat-user__name", displayName));
      nameCol.appendChild(el("span", "seat-user__hash mono", shortHex(m.accountBlindId)));
      userBox.appendChild(nameCol);
      tdWho.appendChild(userBox);
      tr.appendChild(tdWho);

      const tdRole = el("td");
      const roleText = m.role === "admin" ? t("roleAdmin") : t("roleMember");
      const polText = m.accessPolicy === "authorized" ? t("policyAuthorized") : t("policyRestricted");
      tdRole.appendChild(
        makeDotPill(
          m.accessPolicy === "authorized" ? "pill--ok" : "pill--muted",
          m.accessPolicy === "authorized" ? "status-dot--ok" : "status-dot--L6",
          roleText + " · " + polText,
        ),
      );
      tr.appendChild(tdRole);

      const tdPlugin = el("td");
      if (m.accessPolicy === "restricted" && !m.pluginInstalled) {
        tdPlugin.appendChild(el("span", "pill pill--muted", t("pluginNotRequired")));
      } else {
        const pStatus = m.activeStatus || (m.pluginInstalled ? "installed_active" : "not_installed");
        const pText =
          pStatus === "installed_active"
            ? t("pluginInstalledActive")
            : pStatus === "installed_idle"
              ? t("pluginInstalledIdle")
              : t("pluginNotInstalled");
        const pCls =
          pStatus === "installed_active"
            ? "pill--ok"
            : pStatus === "installed_idle"
              ? "pill--warn"
              : "pill--danger";
        const dCls =
          pStatus === "installed_active"
            ? "status-dot--ok"
            : pStatus === "installed_idle"
              ? "status-dot--warn"
              : "status-dot--danger";
        tdPlugin.appendChild(makeDotPill(pCls, dCls, pText));
      }
      tr.appendChild(tdPlugin);

      const tdPol = el("td");
      if (m.accessPolicy === "restricted") {
        tdPol.appendChild(el("span", "meta-note", t("restrictedGuardText")));
      } else if (m.policies && m.policies.length > 0) {
        const p = m.policies[0];
        tdPol.textContent =
          formatBucketShortLabel(p.bucketId) +
          " · " +
          t("floorLabel") +
          formatPctFromPpm(p.allocatedPpm) +
          t("burstLabel") +
          formatPctFromPpm(p.burstMaxPpm);
      } else {
        tdPol.textContent = t("defaultFloorBurstText");
      }
      tr.appendChild(tdPol);

      // Current overall usage snapshot with 6-tier color bar (no model names or timestamps)
      const tdUsage = el("td");
      const memberLiveRows = liveLedger.filter((l) => l.accountBlindId === m.accountBlindId);
      const maxUsedPpm = memberLiveRows.reduce((acc, r) => Math.max(acc, Number(r.usedEstimatedPpm || 0)), 0);
      const usedPct = Math.min(100, maxUsedPpm / 10_000);
      const tier = classifyQuotaAlertTier(usedPct);
      const usageWrap = el("div", "usage-cell");
      usageWrap.appendChild(
        makeDotPill(
          "pill--tier-" + tier.id,
          "status-dot--" + tier.id,
          usedPct.toFixed(1) + "% · " + (appState.locale === "zh-CN" ? tier.zh : tier.en),
        ),
      );
      const barWrap = el("div", "usage-cell__bar");
      barWrap.appendChild(renderProgressBarSvg(usedPct, tier.colorHex, 124, 6));
      usageWrap.appendChild(barWrap);
      tdUsage.appendChild(usageWrap);
      tr.appendChild(tdUsage);

      if (isAdmin) {
        const tdAct = el("td");
        const btnRow = el("div", "btn-row");
        const preset25Btn = el("button", "btn btn--ghost btn--sm", t("btnPreset25"));
        preset25Btn.type = "button";
        preset25Btn.addEventListener("click", () =>
          handleQuickPolicyTune(m.accountBlindId, "authorized", 250_000, 500_000),
        );
        const restrictBtn = el("button", "btn btn--danger btn--sm", t("btnRestrictZero"));
        restrictBtn.type = "button";
        restrictBtn.addEventListener("click", () =>
          handleQuickPolicyTune(m.accountBlindId, "restricted", 0, 0),
        );
        const pinBtn = el("button", "btn btn--ghost btn--sm", t("btnSetPin"));
        pinBtn.type = "button";
        pinBtn.addEventListener("click", () => handleSetMemberPin(m.accountBlindId));
        btnRow.appendChild(preset25Btn);
        btnRow.appendChild(restrictBtn);
        btnRow.appendChild(pinBtn);
        tdAct.appendChild(btnRow);
        tr.appendChild(tdAct);
      }
      tbody.appendChild(tr);
    }
  }

  // Devices chips (Admin only)
  const devicesHost = document.getElementById("devices-list");
  if (devicesHost && isAdmin) {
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
            d.e2eeDeviceLabel,
          );
          if (decDev && decDev.label) label = decDev.label;
        }
        chip.appendChild(el("span", "privacy-sensitive", label));
        chip.appendChild(
          makeDotPill(
            d.status === "active" ? "pill--ok" : "pill--danger",
            d.status === "active" ? "status-dot--ok" : "status-dot--danger",
            d.status === "active" ? t("deviceStatusActive") : t("deviceStatusRevoked"),
          ),
        );
        devicesHost.appendChild(chip);
      }
    }
  }

  // 5. Render Standalone 6-Person E2EE Family Group Chat
  await renderChatSection(familyId, memberNameMap);

  // 6. Owner-Only Trends, ECDH P-256 Unsealed Per-Account Model Breakdown & Events
  if (isAdmin) {
    renderTrendsSvgChart();
    await renderOwnerModelBreakdown(familyId, memberNameMap);
    await renderEventsTable(familyId, memberNameMap);
  }
}

async function renderChatSection(familyId, memberNameMap) {
  const roomsHost = document.getElementById("chat-rooms-list");
  const cbHost = document.getElementById("chat-member-checkboxes");
  if (cbHost) {
    clearChildren(cbHost);
    for (const fm of appState.chatFamilyMembers || appState.membersData?.members || []) {
      const lbl = el("label", "device-chip");
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.value = fm.accountBlindId;
      cb.className = "chat-member-cb";
      lbl.appendChild(cb);
      lbl.appendChild(
        el("span", "", memberNameMap.get(fm.accountBlindId) || shortHex(fm.accountBlindId)),
      );
      cbHost.appendChild(lbl);
    }
  }

  if (roomsHost) {
    clearChildren(roomsHost);
    if ((appState.chatRooms || []).length === 0) {
      roomsHost.appendChild(el("div", "empty-hint", t("chatRoomsEmpty")));
    } else {
      if (!appState.activeChatRoomId && appState.chatRooms[0]) {
        appState.activeChatRoomId = appState.chatRooms[0].roomId;
      }
      for (const rm of appState.chatRooms) {
        let name = shortHex(rm.roomId);
        if (vaultState.unlocked && vaultState.familyId === familyId) {
          const decName = await decryptE2eeObject(
            vaultState.kE2ee,
            AAD_BUILDERS.chatRoomName(familyId, rm.roomId, rm.keyVersion || 1),
            rm.e2eeRoomNameBlob,
          );
          if (decName && decName.name) name = decName.name;
        }
        const btn = el(
          "button",
          rm.roomId === appState.activeChatRoomId
            ? "chat-room-btn chat-room-btn--active"
            : "chat-room-btn",
        );
        btn.type = "button";
        btn.appendChild(el("span", "chat-room-btn__name", name));
        btn.appendChild(
          el("span", "meta-note", (rm.memberAccountBlindIds?.length || 0) + t("chatMembersUnit")),
        );
        btn.addEventListener("click", async () => {
          appState.activeChatRoomId = rm.roomId;
          if (!appState.isDemo) {
            const res = await apiFetch(
              "/api/v1/dashboard/chat/messages?roomId=" + encodeURIComponent(rm.roomId),
            ).catch(() => ({ messages: [] }));
            appState.chatMessages = res.messages || [];
          }
          await renderChatSection(familyId, memberNameMap);
        });
        roomsHost.appendChild(btn);
      }
    }
  }
  await renderChatMessages(familyId, memberNameMap);
}

async function renderChatMessages(familyIdArg, memberNameMapArg) {
  const box = document.getElementById("chat-messages-box");
  if (!box) return;
  clearChildren(box);
  const familyId = familyIdArg || appState.summary?.family?.familyId || vaultState.familyId || "";
  const nameMap = memberNameMapArg || lastMemberNameMap;
  const msgs = (appState.chatMessages || []).filter(
    (m) => !appState.activeChatRoomId || m.roomId === appState.activeChatRoomId,
  );
  if (msgs.length === 0) {
    box.appendChild(el("div", "empty-hint", t("chatMsgsEmpty")));
    return;
  }

  let roomKey = null;
  if (vaultState.unlocked && vaultState.kChatBase && appState.activeChatRoomId) {
    roomKey = await deriveChatRoomKey(
      vaultState.kChatBase,
      appState.activeChatRoomId,
      1,
    );
  }
  const myBlind = appState.summary?.viewer?.accountBlindId || "";

  for (const m of msgs) {
    const isMine = Boolean(myBlind && m.senderAccountBlindId === myBlind);
    const senderName = nameMap.get(m.senderAccountBlindId) || shortHex(m.senderAccountBlindId);
    const wrap = el("div", isMine ? "chat-msg chat-msg--mine" : "chat-msg");
    wrap.appendChild(el("span", "monogram monogram--sm", monogramChar(senderName)));

    const content = el("div", "chat-msg__content");
    const head = el("div", "chat-msg__head");
    head.appendChild(el("span", "chat-msg__author", senderName));
    if (m.sentAtMs) head.appendChild(el("span", "mono", formatShortTime(m.sentAtMs)));
    content.appendChild(head);

    let bodyText = "[E2EE]";
    if (roomKey) {
      const decBody = await decryptE2eeObject(
        roomKey,
        AAD_BUILDERS.chatMsg(familyId, m.roomId, m.msgId, m.sentAtMs),
        m.e2eeBodyBlob,
      );
      if (decBody && decBody.text) bodyText = decBody.text;
    }
    const isQuotaCard = m.msgKind === "quota_card";
    const bubbleCls = isQuotaCard
      ? "chat-bubble chat-bubble--quota"
      : isMine
        ? "chat-bubble chat-bubble--mine"
        : "chat-bubble";
    content.appendChild(el("div", bubbleCls, bodyText));
    wrap.appendChild(content);
    box.appendChild(wrap);
  }
  box.scrollTop = box.scrollHeight;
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

  const width = 580;
  const height = 216;
  const padLeft = 52;
  const padRight = 14;
  const padTop = 16;
  const padBottom = 32;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const svg = svgEl("svg", {
    class: "trend-svg",
    viewBox: "0 0 " + width + " " + height,
    role: "img",
    "aria-label": t("trendsAria"),
  });

  const defs = svgEl("defs");
  const grad = svgEl("linearGradient", { id: "trend-area-grad", x1: "0", y1: "0", x2: "0", y2: "1" });
  grad.appendChild(svgEl("stop", { offset: "0%", "stop-color": "#2DD4BF", "stop-opacity": "0.28" }));
  grad.appendChild(svgEl("stop", { offset: "100%", "stop-color": "#2DD4BF", "stop-opacity": "0.01" }));
  defs.appendChild(grad);
  svg.appendChild(defs);

  // Horizontal grid lines & readable >= 12px Y-axis ticks
  for (const frac of [0, 0.5, 1]) {
    const y = Math.round(padTop + plotH * (1 - frac)) + 0.5;
    svg.appendChild(svgEl("line", { class: "chart-grid-line", x1: padLeft, y1: y, x2: width - padRight, y2: y }));
    const yLbl = svgEl("text", {
      class: "chart-axis-text",
      x: padLeft - 8,
      y: y + 4,
      "text-anchor": "end",
      "font-size": "12",
    });
    yLbl.textContent = formatUsdFromMicro(maxDayCost * frac);
    svg.appendChild(yLbl);
  }

  const denom = Math.max(1, series.length - 1);
  const coords = series.map((day, idx) => {
    const ratio = Math.max(0, day.costMicroUsd / maxDayCost);
    const x = series.length === 1 ? padLeft + plotW / 2 : padLeft + (plotW * idx) / denom;
    const y = padTop + plotH * (1 - ratio);
    return { x, y, day, idx };
  });

  if (coords.length > 1) {
    const linePts = coords.map((c) => c.x.toFixed(1) + "," + c.y.toFixed(1)).join(" ");
    const baseY = (padTop + plotH).toFixed(1);
    const areaD =
      "M " +
      coords[0].x.toFixed(1) +
      " " +
      baseY +
      " " +
      coords.map((c) => "L " + c.x.toFixed(1) + " " + c.y.toFixed(1)).join(" ") +
      " L " +
      coords[coords.length - 1].x.toFixed(1) +
      " " +
      baseY +
      " Z";
    svg.appendChild(svgEl("path", { d: areaD, fill: "url(#trend-area-grad)" }));
    svg.appendChild(svgEl("polyline", { class: "chart-line", points: linePts }));
  }

  const stepLabel = Math.max(1, Math.ceil(series.length / 5));
  const hitW = Math.max(10, plotW / Math.max(1, series.length));
  for (const c of coords) {
    const showDot = c.idx === coords.length - 1 || c.idx % Math.max(1, Math.floor(series.length / 10)) === 0;
    if (showDot) {
      svg.appendChild(svgEl("circle", { class: "chart-dot", cx: c.x.toFixed(1), cy: c.y.toFixed(1), r: 3.2 }));
    }
    const hit = svgEl("rect", {
      class: "chart-hit",
      x: Math.max(padLeft, c.x - hitW / 2).toFixed(1),
      y: padTop,
      width: hitW.toFixed(1),
      height: plotH,
    });
    const ttl = svgEl("title");
    ttl.textContent =
      c.day.dayKey +
      ": " +
      formatUsdFromMicro(c.day.costMicroUsd) +
      " · " +
      formatCompactTokens(c.day.totalTokens) +
      " (" +
      c.day.stepsCount +
      t("stepsUnit") +
      ")";
    hit.appendChild(ttl);
    svg.appendChild(hit);

    if (c.idx === 0 || c.idx === series.length - 1 || (c.idx % stepLabel === 0 && series.length - 1 - c.idx >= 2)) {
      const lbl = svgEl("text", {
        class: "chart-axis-text",
        x: c.x.toFixed(1),
        y: height - 8,
        "text-anchor": c.idx === 0 ? "start" : c.idx === series.length - 1 ? "end" : "middle",
        "font-size": "12",
      });
      lbl.textContent = c.day.dayKey.slice(5);
      svg.appendChild(lbl);
    }
  }
  host.appendChild(svg);
}

function modelFamilyColor(modelName) {
  const low = String(modelName || "").toLowerCase();
  if (low.includes("gemini")) return "#10B981";
  if (low.includes("claude") || low.includes("gpt") || low.includes("o1") || low.includes("o3")) return "#0EA5E9";
  return "#818CF8";
}

function buildModelDistributionRow(titleText, badgeText, entries) {
  const card = el("div", "dist-card");
  const head = el("div", "dist-card__head");
  head.appendChild(el("strong", "", titleText));
  if (badgeText) head.appendChild(el("span", "meta-note mono", badgeText));
  card.appendChild(head);

  const parts = entries.map((entry) => ({
    label: entry.chipText,
    value: entry.weight,
    color: modelFamilyColor(entry.name),
  }));
  const track = el("div", "dist-card__track");
  track.appendChild(renderProportionalBarSvg(parts));
  card.appendChild(track);

  const chips = el("div", "dist-card__chips mono");
  for (const entry of entries) {
    const chip = el("span", "legend-item");
    const low = entry.name.toLowerCase();
    const swCls = low.includes("gemini")
      ? "swatch swatch--gem"
      : low.includes("claude") || low.includes("gpt")
        ? "swatch swatch--tp"
        : "swatch swatch--other";
    chip.appendChild(el("span", swCls));
    chip.appendChild(el("span", "", entry.chipText));
    chips.appendChild(chip);
  }
  card.appendChild(chips);
  return card;
}

async function renderOwnerModelBreakdown(familyId, memberNameMap) {
  const host = document.getElementById("models-breakdown-host");
  if (!host) return;
  clearChildren(host);

  // Demo pre-decrypted Owner model summaries
  if (appState.isDemo && appState.ownerModels?.demoDecrypted) {
    for (const item of appState.ownerModels.demoDecrypted) {
      const who = memberNameMap.get(item.accountBlindId) || shortHex(item.accountBlindId);
      const entries = Object.entries(item.models).map(([mName, stats]) => ({
        name: mName,
        weight: Number(stats.pct || 0),
        chipText: mName + " " + Number(stats.pct || 0).toFixed(1) + "% (" + (stats.steps || 0) + t("stepsUnit") + ")",
      }));
      const totalSteps = Object.values(item.models).reduce((s, x) => s + Number(x.steps || 0), 0);
      host.appendChild(
        buildModelDistributionRow(
          who + " · " + formatBucketShortLabel(item.bucketId),
          totalSteps + t("stepsUnit"),
          entries,
        ),
      );
    }
    return;
  }

  // Real Owner Master Key ECDH P-256 Unsealing
  const sealedItems = appState.ownerModels?.items || [];
  let unsealedCount = 0;
  if (vaultState.adminEcdhPrivateKey && sealedItems.length > 0) {
    for (const item of sealedItems.slice(0, 24)) {
      const aad = AAD_BUILDERS.ownerModelSummary(
        familyId,
        item.accountBlindId,
        item.bucketId,
        item.scopeKey,
      );
      const plain = await unsealWithOwnerPrivateKey(
        vaultState.adminEcdhPrivateKey,
        item.sealedModelBlob,
        aad,
      );
      if (plain && plain.models) {
        unsealedCount += 1;
        const who = memberNameMap.get(item.accountBlindId) || shortHex(item.accountBlindId);
        const entries = Object.entries(plain.models).map(([mName, s]) => ({
          name: mName,
          weight: Math.max(1, Number(s.costMicroUsd || s.steps || 0)),
          chipText:
            mName +
            " " +
            formatUsdFromMicro(s.costMicroUsd || 0) +
            " (" +
            (s.steps || 0) +
            t("stepsUnit") +
            ")",
        }));
        host.appendChild(
          buildModelDistributionRow(
            who + " · " + formatBucketShortLabel(item.bucketId),
            item.scopeKey,
            entries,
          ),
        );
      }
    }
  }

  // Fallback to legacy daily rollup models if vault unlocked
  if (unsealedCount === 0 && vaultState.unlocked && vaultState.familyId === familyId) {
    const modelTotals = new Map();
    for (const r of appState.trends?.rollups || []) {
      if (!r.e2eeModelBreakdown) continue;
      const decObj = await decryptE2eeObject(
        vaultState.kE2ee,
        AAD_BUILDERS.rollupDetail(familyId, r.accountBlindId, r.bucketId, r.dayKey),
        r.e2eeModelBreakdown,
      );
      if (decObj && decObj.models) {
        for (const [mName, micro] of Object.entries(decObj.models)) {
          modelTotals.set(mName, (modelTotals.get(mName) || 0) + Number(micro || 0));
        }
      }
    }
    const sorted = Array.from(modelTotals.entries()).sort((a, b) => b[1] - a[1]);
    if (sorted.length > 0) {
      unsealedCount = sorted.length;
      const totalMicro = sorted.reduce((s, [, m]) => s + m, 0);
      host.appendChild(
        buildModelDistributionRow(
          t("modelsTitle"),
          formatUsdFromMicro(totalMicro),
          sorted.map(([mName, micro]) => ({
            name: mName,
            weight: micro,
            chipText: mName + " " + formatUsdFromMicro(micro),
          })),
        ),
      );
    }
  }

  if (unsealedCount === 0) {
    host.appendChild(el("div", "empty-hint", t("modelsLockedHint")));
  }

  for (const rk of (appState.trends?.memberRankings || []).slice(0, 6)) {
    const row = el("div", "list-item");
    const who = memberNameMap.get(rk.accountBlindId) || t("blindPrefix") + shortHex(rk.accountBlindId);
    row.appendChild(el("span", "", who + t("member30dSuffix")));
    row.appendChild(
      el("span", "pill pill--muted mono", formatUsdFromMicro(rk.costMicroUsd) + " · " + rk.stepsCount + t("stepsUnit")),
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
    tr.appendChild(
      el("td", "mono", new Date(ev.occurredMinuteMs).toISOString().slice(0, 16).replace("T", " ") + " UTC"),
    );
    tr.appendChild(el("td", "", memberNameMap.get(ev.accountBlindId) || t("blindPrefix") + shortHex(ev.accountBlindId)));
    tr.appendChild(el("td", "", formatBucketShortLabel(ev.bucketId)));
    tr.appendChild(el("td", "mono", formatCompactTokens(ev.totalTokens) + " · " + formatUsdFromMicro(ev.costMicroUsd)));
    const tdDet = el("td");
    const priceTag = ev.pricingStatus === "provisional_priced" ? t("pricingProvisional") : t("pricingPriced");
    let detailStr = priceTag;
    if (ev.e2eeDetailBlob) {
      if (vaultState.unlocked && vaultState.familyId === familyId) {
        const decEv = await decryptE2eeObject(
          vaultState.kE2ee,
          AAD_BUILDERS.eventDetail(familyId, ev.accountBlindId, ev.eventId, ev.occurredMinuteMs),
          ev.e2eeDetailBlob,
        );
        if (decEv && decEv.model) detailStr = decEv.model + " (" + priceTag + ")";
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
// Data Loading & Action Handlers
// ----------------------------------------------------------------------------
async function fetchFamilyInfoQuiet() {
  try {
    const resp = await fetch("/api/v1/dashboard/family-info", {
      headers: { Accept: "application/json" },
      redirect: "error",
    });
    if (resp.ok) {
      appState.familyInfo = await resp.json();
      const famInput = document.getElementById("input-family-id");
      if (famInput && !famInput.value && appState.familyInfo?.familyId) {
        famInput.value = appState.familyInfo.familyId;
      }
    }
  } catch {
    // Offline or non-existent
  }
}

async function consumeHashHandoffIfPresent() {
  if (typeof window === "undefined") return;
  const hash = window.location.hash || "";
  const m = hash.match(/handoff=([A-Za-z0-9_-]+)/);
  if (!m) return;
  const handoffToken = m[1];
  try {
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
  } catch {
    // Ignore history error
  }
  if (!vaultState.memberAuthProofHex && !vaultState.ownerAuthProofHex && !readSessionAdminToken()) {
    return;
  }
  try {
    const res = await apiFetch("/api/v1/dashboard/handoff/redeem", {
      method: "POST",
      body: JSON.stringify({ handoffToken }),
    });
    if (res.sessionToken) {
      writeMemberSessionToken(res.sessionToken);
      showBanner(t("msgSeatClaimOk"), "ok");
    }
  } catch {
    // Ignore expired handoff
  }
}

async function loadLiveDashboard(quiet = false) {
  if (appState.isDemo) {
    appState.needsAdminAuth = false;
    appState.needsBootstrap = false;
    await buildOfflineDemoDataset();
    await renderAll();
    return;
  }

  await fetchFamilyInfoQuiet();

  try {
    const summary = await apiFetch("/api/v1/dashboard/summary");
    appState.needsAdminAuth = false;
    if (summary.needsBootstrap) {
      appState.needsBootstrap = true;
      appState.summary = null;
      const famInput = document.getElementById("input-family-id");
      if (famInput && !famInput.value) famInput.value = crypto.randomUUID();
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
    const isAdmin = summary?.viewer?.role === "admin";
    const familyId = summary?.family?.familyId || "";

    // If unlocked via Owner Master Key, unwrap Family Key & ECDH P-256 private key automatically
    if (isAdmin && vaultState.ownerUnlocked && vaultState.kOwnerWrap && !vaultState.unlocked && summary.wrappedFamilyKeyForOwnerBlob) {
      const unwrappedFam = await unwrapSecretWithOwnerKey(
        vaultState.kOwnerWrap,
        familyId,
        "owner_family_key",
        summary.wrappedFamilyKeyForOwnerBlob,
      );
      if (unwrappedFam && unwrappedFam.familyKey) {
        const famKeys = await deriveFamilyKeys(unwrappedFam.familyKey, familyId, 600000);
        vaultState = { ...vaultState, unlocked: true, familyId, ...famKeys };
      }
    }

    const reqs = [
      apiFetch("/api/v1/dashboard/members"),
      apiFetch("/api/v1/dashboard/grants").catch(() => ({
        requiresAuthorizedSeatClaim: true,
        grants: [],
      })),
      apiFetch("/api/v1/dashboard/chat/rooms").catch(() => ({
        rooms: [],
        familyMembers: [],
      })),
    ];
    if (isAdmin) {
      reqs.push(apiFetch("/api/v1/dashboard/trends").catch(() => null));
      reqs.push(apiFetch("/api/v1/dashboard/owner/models").catch(() => null));
    }

    const results = await Promise.all(reqs);
    appState.membersData = results[0];
    appState.grants = results[1]?.grants || [];
    appState.requiresAuthorizedSeatClaim = Boolean(results[1]?.requiresAuthorizedSeatClaim);
    appState.chatRooms = results[2]?.rooms || [];
    appState.chatFamilyMembers = results[2]?.familyMembers || [];

    if (isAdmin) {
      appState.trends = results[3] || null;
      appState.ownerModels = results[4] || null;
      if (
        vaultState.ownerUnlocked &&
        vaultState.kOwnerWrap &&
        !vaultState.adminEcdhPrivateKey &&
        appState.ownerModels?.wrappedAdminPrivateKeyBlob
      ) {
        const unwrappedPriv = await unwrapSecretWithOwnerKey(
          vaultState.kOwnerWrap,
          familyId,
          "owner_ecdh_priv",
          appState.ownerModels.wrappedAdminPrivateKeyBlob,
        );
        if (unwrappedPriv && unwrappedPriv.pkcs8B64) {
          vaultState.adminEcdhPrivateKey = await importOwnerEcdhPrivateKey(unwrappedPriv.pkcs8B64);
        }
      }
    } else {
      appState.trends = null;
      appState.ownerModels = null;
    }

    if (appState.chatRooms.length > 0) {
      if (!appState.activeChatRoomId) appState.activeChatRoomId = appState.chatRooms[0].roomId;
      const msgRes = await apiFetch(
        "/api/v1/dashboard/chat/messages?roomId=" + encodeURIComponent(appState.activeChatRoomId),
      ).catch(() => ({ messages: [] }));
      appState.chatMessages = msgRes.messages || [];
    }

    if (!quiet) connectDashboardWebSocket();
    await renderAll();
  } catch (err) {
    if (
      err.status === 401 ||
      err.errorCode === "missing_access_jwt" ||
      err.errorCode === "admin_token_required" ||
      err.errorCode === "invalid_admin_token" ||
      err.errorCode === "invalid_family_key_proof" ||
      err.errorCode === "invalid_owner_key_proof"
    ) {
      appState.needsAdminAuth = true;
      appState.needsBootstrap = false;
      appState.summary = null;
      if (
        err.errorCode === "invalid_admin_token" ||
        err.errorCode === "invalid_family_key_proof" ||
        err.errorCode === "invalid_owner_key_proof"
      ) {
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

async function handleGrantVote(grantId, vote) {
  if (appState.isDemo) {
    const g = appState.grants.find((x) => x.grantId === grantId);
    if (g) {
      if (vote === "approve") g.approveCount += 1;
      else g.rejectCount += 1;
      if (g.approveCount >= g.requiredApprovals) g.status = "approved";
    }
    showBanner(t("msgGrantDemoOk"), "ok");
    await renderAll();
    return;
  }
  try {
    await apiFetch("/api/v1/dashboard/grants", {
      method: "POST",
      body: JSON.stringify({ op: "vote", grantId, vote }),
    });
    showBanner(t("msgGrantLiveOk"), "ok");
    await loadLiveDashboard(true);
  } catch (err) {
    showBanner(t("msgGrantFail") + err.message, "danger");
  }
}

async function handleQuickPolicyTune(accountBlindId, accessPolicy, allocatedPpm, burstMaxPpm) {
  if (appState.isDemo) {
    const m = appState.membersData?.members?.find((x) => x.accountBlindId === accountBlindId);
    if (m) {
      m.accessPolicy = accessPolicy;
      m.policies = accessPolicy === "restricted" ? [] : [{ bucketId: "3p-5h", allocatedPpm, burstMaxPpm }];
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
    await loadLiveDashboard(true);
  } catch (err) {
    showBanner(t("msgPolicyFail") + err.message, "danger");
  }
}

async function handleSetMemberPin(accountBlindId) {
  const pin = window.prompt(
    appState.locale === "zh-CN"
      ? "请输入为该成员设置的 6 位数字 PIN 码（用于网页认领席位参与投票与群聊）："
      : "Enter a 6-digit numeric PIN for this member seat:",
  );
  if (!pin || !/^\\d{6}$/.test(pin.trim())) return;
  if (appState.isDemo) {
    showBanner(t("msgPinSaved"), "ok");
    return;
  }
  try {
    await apiFetch("/api/v1/dashboard/member-pin", {
      method: "POST",
      body: JSON.stringify({ accountBlindId, memberPin: pin.trim() }),
    });
    showBanner(t("msgPinSaved"), "ok");
    await loadLiveDashboard(true);
  } catch (err) {
    showBanner(t("msgMemberFail") + err.message, "danger");
  }
}

function zeroizeVaultAndSignOut(reasonKey) {
  vaultState = {
    unlocked: false,
    familyId: "",
    kBlind: null,
    kE2ee: null,
    kSess: null,
    kChatBase: null,
    memberAuthProofHex: "",
    ownerUnlocked: false,
    ownerAuthProofHex: "",
    kOwnerWrap: null,
    adminEcdhPrivateKey: null,
  };
  appState.authMode = "none";
  appState.keyringExpanded = null;
  writeSessionAdminToken("");
  writeMemberSessionToken("");
  if (appState.ws) {
    try { appState.ws.close(); } catch { /* ignore */ }
    appState.ws = null;
  }
  if (reasonKey) showBanner(t(reasonKey), "ok");
}

function openAndScrollToKeyring() {
  appState.keyringExpanded = true;
  applyKeyringDrawerState();
  document.getElementById("sec-keyring")?.scrollIntoView({ behavior: "smooth", block: "start" });
}

function wireEvents() {
  ["click", "keydown", "mousemove"].forEach((evt) => {
    document.addEventListener(evt, () => { lastActivityMs = Date.now(); }, { passive: true });
  });
  setInterval(() => {
    if (
      !appState.isDemo &&
      (vaultState.unlocked || vaultState.ownerUnlocked) &&
      Date.now() - lastActivityMs > INACTIVITY_LOCK_MS
    ) {
      zeroizeVaultAndSignOut("msgAutoLocked");
      loadLiveDashboard(true);
    }
  }, 60_000);
  setInterval(tickActiveLeaseCountdowns, 1_000);

  // Rail anchor highlighting
  document.querySelectorAll("#rail-nav .rail-nav__link").forEach((link) => {
    link.addEventListener("click", () => {
      document.querySelectorAll("#rail-nav .rail-nav__link").forEach((n) => n.classList.remove("is-active"));
      link.classList.add("is-active");
    });
  });

  // Collapsible keyring toggles
  document.getElementById("btn-toggle-keyring")?.addEventListener("click", () => {
    const currentlyExpanded =
      document.getElementById("btn-toggle-keyring")?.getAttribute("aria-expanded") === "true";
    appState.keyringExpanded = !currentlyExpanded;
    applyKeyringDrawerState();
  });
  document.getElementById("btn-toggle-keyring-rail")?.addEventListener("click", openAndScrollToKeyring);
  document.getElementById("nav-link-keyring")?.addEventListener("click", () => {
    appState.keyringExpanded = true;
    applyKeyringDrawerState();
  });

  // Auth segmented tab switcher
  const setAuthTab = (mode) => {
    document.getElementById("form-family-key-login")?.classList.toggle("is-hidden", mode !== "family");
    document.getElementById("form-owner-key-login")?.classList.toggle("is-hidden", mode !== "owner");
    document.getElementById("form-admin-token")?.classList.toggle("is-hidden", mode !== "token");
    const pairs = [
      ["tab-auth-family", mode === "family"],
      ["tab-auth-owner", mode === "owner"],
      ["tab-auth-token", mode === "token"],
    ];
    for (const [id, active] of pairs) {
      const btn = document.getElementById(id);
      if (btn) {
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-selected", active ? "true" : "false");
      }
    }
  };
  document.getElementById("tab-auth-family")?.addEventListener("click", () => setAuthTab("family"));
  document.getElementById("tab-auth-owner")?.addEventListener("click", () => setAuthTab("owner"));
  document.getElementById("tab-auth-token")?.addEventListener("click", () => setAuthTab("token"));

  document.getElementById("form-family-key-login")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const rawKey = document.getElementById("input-login-family-key")?.value?.trim() || "";
    if (rawKey.length < 16) {
      showBanner(t("msgTokenTooShort"), "warn");
      return;
    }
    await fetchFamilyInfoQuiet();
    const familyId = appState.familyInfo?.familyId || document.getElementById("input-family-id")?.value?.trim() || "";
    if (!familyId) {
      showBanner(t("msgNeedIdAndPasskey"), "warn");
      openAndScrollToKeyring();
      return;
    }
    const keys = await deriveFamilyKeys(rawKey, familyId, 600000);
    vaultState = { ...vaultState, unlocked: true, familyId, ...keys, ownerUnlocked: false, ownerAuthProofHex: "" };
    appState.authMode = "family_key";
    appState.isDemo = false;
    appState.keyringExpanded = null;
    await consumeHashHandoffIfPresent();
    showBanner(t("msgTokenSaved"), "ok");
    await loadLiveDashboard();
  });

  document.getElementById("form-owner-key-login")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const rawKey = document.getElementById("input-login-owner-key")?.value?.trim() || "";
    if (rawKey.length < 16) {
      showBanner(t("msgTokenTooShort"), "warn");
      return;
    }
    await fetchFamilyInfoQuiet();
    const familyId = appState.familyInfo?.familyId || document.getElementById("input-family-id")?.value?.trim() || "";
    if (!familyId) {
      showBanner(t("msgNeedIdAndPasskey"), "warn");
      openAndScrollToKeyring();
      return;
    }
    const ownerKeys = await deriveOwnerKeys(rawKey, familyId, 600000);
    vaultState = {
      ...vaultState,
      familyId,
      ownerUnlocked: true,
      ownerAuthProofHex: ownerKeys.ownerAuthProofHex,
      kOwnerWrap: ownerKeys.kOwnerWrap,
    };
    appState.authMode = "owner_key";
    appState.isDemo = false;
    appState.keyringExpanded = null;
    showBanner(t("msgTokenSaved"), "ok");
    await loadLiveDashboard();
  });

  document.getElementById("btn-privacy-blur")?.addEventListener("click", () => {
    appState.privacyBlur = !appState.privacyBlur;
    document.body.classList.toggle("privacy-blur", appState.privacyBlur);
    applyStaticI18nToDom();
  });

  document.getElementById("btn-toggle-lang")?.addEventListener("click", async () => {
    appState.locale = appState.locale === "zh-CN" ? "en" : "zh-CN";
    persistLocale(appState.locale);
    if (appState.isDemo) await buildOfflineDemoDataset();
    await renderAll();
  });

  document.getElementById("btn-toggle-theme")?.addEventListener("click", () => {
    const html = document.documentElement;
    const next = html.dataset.theme === "light" ? "dark" : "light";
    html.dataset.theme = next;
    persistTheme(next);
  });

  document.getElementById("btn-toggle-demo")?.addEventListener("click", async () => {
    appState.isDemo = !appState.isDemo;
    appState.eventsLoaded = false;
    appState.events = [];
    appState.keyringExpanded = null;
    const banner = document.getElementById("status-banner");
    if (appState.isDemo && banner) banner.className = "banner is-hidden";
    await loadLiveDashboard();
  });

  document.getElementById("btn-auth-open-demo")?.addEventListener("click", async () => {
    appState.isDemo = true;
    appState.eventsLoaded = false;
    appState.keyringExpanded = null;
    const banner = document.getElementById("status-banner");
    if (banner) banner.className = "banner is-hidden";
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
    appState.authMode = "admin_token";
    appState.isDemo = false;
    appState.keyringExpanded = null;
    showBanner(t("msgTokenSaved"), "ok");
    await loadLiveDashboard();
  });

  document.getElementById("btn-clear-admin-token")?.addEventListener("click", async () => {
    zeroizeVaultAndSignOut("msgTokenCleared");
    await loadLiveDashboard();
  });

  document.getElementById("btn-refresh")?.addEventListener("click", () => loadLiveDashboard(true));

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
    showBanner(t("msgPasskeyGenerated"), "ok");
  });

  document.getElementById("btn-open-v2-keys")?.addEventListener("click", () => {
    document.getElementById("v2-keys-setup-panel")?.classList.toggle("is-hidden");
  });

  document.getElementById("btn-gen-dual-keys")?.addEventListener("click", () => {
    const famOut = document.getElementById("v2-setup-family-key");
    const ownOut = document.getElementById("v2-setup-owner-key");
    const existingPass = document.getElementById("input-passkey")?.value?.trim();
    if (famOut) famOut.value = existingPass || generateFamilyPasskey();
    if (ownOut) ownOut.value = generateOwnerMasterKey();
  });

  document.getElementById("btn-save-dual-keys")?.addEventListener("click", async () => {
    const familyId = appState.summary?.family?.familyId || document.getElementById("input-family-id")?.value?.trim() || "";
    const famKey = document.getElementById("v2-setup-family-key")?.value?.trim() || "";
    const ownKey = document.getElementById("v2-setup-owner-key")?.value?.trim() || "";
    if (!familyId || !famKey || !ownKey) {
      showBanner(t("msgNeedIdAndPasskey"), "warn");
      return;
    }
    try {
      const [famDerived, ownDerived, ecdhPair] = await Promise.all([
        deriveFamilyKeys(famKey, familyId, 600000),
        deriveOwnerKeys(ownKey, familyId, 600000),
        generateOwnerAsymmetricKeyPair(),
      ]);
      const [wrappedAdminPrivateKeyBlob, wrappedFamilyKeyForOwnerBlob] = await Promise.all([
        wrapSecretWithOwnerKey(ownDerived.kOwnerWrap, familyId, "owner_ecdh_priv", {
          pkcs8B64: ecdhPair.privateKeyPkcs8B64,
        }),
        wrapSecretWithOwnerKey(ownDerived.kOwnerWrap, familyId, "owner_family_key", {
          familyKey: famKey,
        }),
      ]);
      await apiFetch("/api/v1/dashboard/v2-keys", {
        method: "POST",
        body: JSON.stringify({
          memberAuthProofHex: famDerived.memberAuthProofHex,
          ownerAuthProofHex: ownDerived.ownerAuthProofHex,
          adminPublicKeySpkiB64: ecdhPair.publicKeySpkiB64,
          wrappedAdminPrivateKeyBlob,
          wrappedFamilyKeyForOwnerBlob,
          keyVersion: (appState.familyInfo?.keyVersion || 0) + 1,
        }),
      });
      vaultState = {
        ...vaultState,
        unlocked: true,
        familyId,
        ...famDerived,
        ownerUnlocked: true,
        ownerAuthProofHex: ownDerived.ownerAuthProofHex,
        kOwnerWrap: ownDerived.kOwnerWrap,
        adminEcdhPrivateKey: ecdhPair.privateKey,
      };
      showBanner(t("msgDualKeysSaved"), "ok");
      await loadLiveDashboard(true);
    } catch (err) {
      showBanner(t("msgDualKeysFail") + err.message, "danger");
    }
  });

  document.getElementById("btn-lock-vault")?.addEventListener("click", async () => {
    vaultState = {
      unlocked: false,
      familyId: "",
      kBlind: null,
      kE2ee: null,
      kSess: null,
      kChatBase: null,
      memberAuthProofHex: "",
      ownerUnlocked: false,
      ownerAuthProofHex: "",
      kOwnerWrap: null,
      adminEcdhPrivateKey: null,
    };
    appState.keyringExpanded = null;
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
    vaultState = { ...vaultState, unlocked: true, familyId: familyId.toLowerCase(), ...keys };
    appState.keyringExpanded = null;
    showBanner(t("msgVaultUnlocked"), "ok");
    await renderAll();
  });

  document.getElementById("form-seat-claim")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const accountBlindId = document.getElementById("claim-seat-select")?.value || "";
    const memberPin = document.getElementById("claim-seat-pin")?.value?.trim() || "";
    try {
      const res = await apiFetch("/api/v1/dashboard/seat-claim", {
        method: "POST",
        body: JSON.stringify({ accountBlindId, memberPin }),
      });
      if (res.sessionToken) {
        writeMemberSessionToken(res.sessionToken);
        showBanner(t("msgSeatClaimOk"), "ok");
        await loadLiveDashboard();
      }
    } catch (err) {
      showBanner(t("msgSeatClaimFail") + err.message, "danger");
    }
  });

  document.getElementById("form-bootstrap")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const familyId = document.getElementById("input-family-id")?.value?.trim() || crypto.randomUUID();
    const passkey = document.getElementById("input-passkey")?.value?.trim() || generateFamilyPasskey();
    const adminEmail = document.getElementById("boot-admin-email")?.value?.trim() || "";
    const nickname = document.getElementById("boot-admin-nickname")?.value?.trim() || "Admin";
    const privacyMode = document.getElementById("boot-privacy-mode")?.value || "e2ee_strict";
    const keys = await deriveFamilyKeys(passkey, familyId, 600000);
    vaultState = { ...vaultState, unlocked: true, familyId: familyId.toLowerCase(), ...keys };
    const adminAccountBlindId = await computeAccountBlindId(keys.kBlind, adminEmail);
    const e2eeProfileBlob = await encryptE2eeObject(
      keys.kE2ee,
      AAD_BUILDERS.memberProfile(familyId, adminAccountBlindId),
      { nickname },
    );
    try {
      await apiFetch("/api/v1/dashboard/bootstrap", {
        method: "POST",
        body: JSON.stringify({ familyId, adminAccountBlindId, privacyMode, e2eeProfileBlob }),
      });
      appState.keyringExpanded = null;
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
      if (codeEl) codeEl.textContent = "agy-enroll-v1-" + bytesToBase64Url(bytes);
      if (expEl) expEl.textContent = t("enrollDemoExpiry");
      outBox?.classList.remove("is-hidden");
      return;
    }
    try {
      const res = await apiFetch("/api/v1/dashboard/enroll-code", { method: "POST", body: "{}" });
      if (codeEl) codeEl.textContent = res.enrollmentCode;
      if (expEl) expEl.textContent = t("enrollLiveExpiryPrefix") + formatRelativeMs(res.expiresAtMs) + t("enrollLiveExpirySuffix");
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
    const blindIn = document.getElementById("grant-blind-id");
    if (blindIn && !blindIn.value && appState.summary?.viewer?.accountBlindId) {
      blindIn.value = appState.summary.viewer.accountBlindId;
    }
    const bucketSel = document.getElementById("grant-bucket-id");
    syncGrantResetFieldFromBucket(bucketSel?.value || "3p-5h");
  });

  document.getElementById("grant-bucket-id")?.addEventListener("change", (e) => {
    syncGrantResetFieldFromBucket(e.currentTarget.value || "3p-5h");
  });

  document.getElementById("grant-reset-ms")?.addEventListener("input", (e) => {
    const val = Number(e.currentTarget.value || 0);
    const display = document.getElementById("grant-reset-display");
    if (display && val > 0) {
      display.textContent = formatResetCombined(val, Date.now());
    }
  });

  document.getElementById("form-request-grant")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const accountBlindId = document.getElementById("grant-blind-id")?.value?.trim() || "";
    const bucketId = document.getElementById("grant-bucket-id")?.value?.trim() || "3p-5h";
    const windowResetAtMs = Number(document.getElementById("grant-reset-ms")?.value || Date.now() + 3_600_000);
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
        { reason: noteText },
      );
    }
    if (appState.isDemo) {
      const authCnt = (appState.membersData?.members || []).filter((m) => m.accessPolicy === "authorized").length || 5;
      appState.grants.unshift({
        grantId,
        accountBlindId,
        bucketId,
        windowResetAtMs,
        extraPpm,
        status: "pending",
        e2eeReasonBlob,
        approveCount: 1,
        rejectCount: 0,
        requiredApprovals: Math.floor(authCnt / 2) + 1,
        eligibleVoterCount: authCnt,
        createdAtMs: Date.now(),
      });
      const reasonEl = document.getElementById("grant-reason-note");
      if (reasonEl) reasonEl.value = "";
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
      await loadLiveDashboard(true);
    } catch (err) {
      showBanner(t("msgGrantFail") + err.message, "danger");
    }
  });

  // 6-Person E2EE Group Chat wiring
  document.getElementById("btn-toggle-new-room")?.addEventListener("click", () => {
    document.getElementById("form-new-chat-room")?.classList.toggle("is-hidden");
  });

  document.getElementById("form-new-chat-room")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const roomName = document.getElementById("chat-new-room-name")?.value?.trim() || "";
    const checked = Array.from(document.querySelectorAll(".chat-member-cb:checked")).map(
      (n) => n.value,
    );
    if (checked.length > 6) {
      showBanner(t("msgChatLimitMax6"), "warn");
      return;
    }
    const familyId = appState.summary?.family?.familyId || vaultState.familyId;
    if (!vaultState.unlocked || !roomName) {
      showBanner(t("msgNeedIdAndPasskey"), "warn");
      return;
    }
    const roomId = crypto.randomUUID();
    const myBlind = appState.summary?.viewer?.accountBlindId || checked[0] || "";
    const memberIds = Array.from(new Set([myBlind, ...checked].filter(Boolean)));
    if (memberIds.length > 6) {
      showBanner(t("msgChatLimitMax6"), "warn");
      return;
    }
    const e2eeRoomNameBlob = await encryptE2eeObject(
      vaultState.kE2ee,
      AAD_BUILDERS.chatRoomName(familyId, roomId, 1),
      { name: roomName },
    );
    if (appState.isDemo) {
      appState.chatRooms.unshift({
        roomId,
        e2eeRoomNameBlob,
        creatorAccountBlindId: myBlind,
        keyVersion: 1,
        isDefaultFamilyRoom: false,
        memberAccountBlindIds: memberIds,
        createdAtMs: Date.now(),
      });
      appState.activeChatRoomId = roomId;
      const nameInput = document.getElementById("chat-new-room-name");
      if (nameInput) nameInput.value = "";
      document.getElementById("form-new-chat-room")?.classList.add("is-hidden");
      showBanner(t("msgChatRoomCreated"), "ok");
      await renderAll();
      return;
    }
    try {
      await apiFetch("/api/v1/dashboard/chat/rooms", {
        method: "POST",
        body: JSON.stringify({ roomId, e2eeRoomNameBlob, memberAccountBlindIds: memberIds }),
      });
      appState.activeChatRoomId = roomId;
      document.getElementById("form-new-chat-room")?.classList.add("is-hidden");
      showBanner(t("msgChatRoomCreated"), "ok");
      await loadLiveDashboard(true);
    } catch (err) {
      showBanner(t("msgChatFail") + err.message, "danger");
    }
  });

  const sendChatText = async (text, msgKind = "text") => {
    const familyId = appState.summary?.family?.familyId || vaultState.familyId;
    const roomId = appState.activeChatRoomId;
    if (!roomId || !text || !vaultState.unlocked || !vaultState.kChatBase) {
      showBanner(t("msgNeedIdAndPasskey"), "warn");
      return;
    }
    const msgId = crypto.randomUUID();
    const sentAtMs = Date.now();
    const roomKey = await deriveChatRoomKey(vaultState.kChatBase, roomId, 1);
    const e2eeBodyBlob = await encryptE2eeObject(
      roomKey,
      AAD_BUILDERS.chatMsg(familyId, roomId, msgId, sentAtMs),
      { text },
    );
    if (appState.isDemo) {
      appState.chatMessages.push({
        msgId,
        roomId,
        senderAccountBlindId: appState.summary?.viewer?.accountBlindId || "",
        msgKind,
        e2eeBodyBlob,
        sentAtMs,
      });
      await renderChatMessages();
      return;
    }
    try {
      await apiFetch("/api/v1/dashboard/chat/messages", {
        method: "POST",
        body: JSON.stringify({ roomId, msgId, msgKind, e2eeBodyBlob }),
      });
      await loadLiveDashboard(true);
    } catch (err) {
      showBanner(t("msgChatFail") + err.message, "danger");
    }
  };

  document.getElementById("form-chat-send")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const input = document.getElementById("chat-msg-input");
    const text = input?.value?.trim() || "";
    if (!text) return;
    if (input) input.value = "";
    await sendChatText(text, "text");
  });

  document.getElementById("btn-chat-share-quota")?.addEventListener("click", async () => {
    const r = appState.summary?.liveState?.reconciliation?.[0];
    const snap = r
      ? t("chatQuotaCardPrefix") +
        formatBucketFullLabel(r.bucketId) +
        " · " +
        t("usedPrefix") +
        Number(r.officialUsedPct || 0).toFixed(1) +
        "% (" +
        t("reconGapLbl") +
        " " +
        Number(r.unattributedGapPct || 0).toFixed(1) +
        "%)"
      : t("chatQuotaCardPrefix") + "Antigravity";
    await sendChatText(snap, "quota_card");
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
        { nickname },
      );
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
      await loadLiveDashboard(true);
    } catch (err) {
      showBanner(t("msgMemberFail") + err.message, "danger");
    }
  });

  document.getElementById("btn-load-events")?.addEventListener("click", async () => {
    if (appState.isDemo) {
      appState.eventsLoaded = true;
      appState.events = appState.demoEvents || [];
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
  applyInitialTheme();
  applyStaticI18nToDom();
  wireEvents();
  loadLiveDashboard();
}
`;
