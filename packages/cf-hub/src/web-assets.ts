// DASHBOARD_HTML must stay byte-identical to web/index.html.
import { dialStyle } from "./tide/dial-style.ts";
import { comparisonStyle } from "./tide/comparison-style.ts";
import { consoleStyle } from "./tide/console-style.ts";
import { tideClient } from "./tide/tide.generated.ts";

export const DASHBOARD_HTML = `<!DOCTYPE html>
<html lang="zh-CN" data-theme="light">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="referrer" content="no-referrer" />
  <title>家庭配额与护栏中心 · 零知识管理控制台</title>
  <link rel="icon" href="/favicon.ico" />
  <link rel="stylesheet" href="/app.css" />
  <script type="module" src="/app.js"></script>
</head>
<body>
  <div class="app-shell">
    <!-- Cloud & Tide navigation -->
    <aside class="app-rail" aria-label="主导航" data-i18n-aria-label="navAria">
      <div class="rail-top">
        <div class="rail-brand">
          <svg class="rail-emblem brand-logo-svg" xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 128 128" fill="none" role="img" aria-label="家庭配额控制徽标" data-i18n-aria-label="logoAria"></svg>
          <span class="th-wordmark">AGY Family</span>
          <div class="rail-brand__text">
            <span id="rail-brand-title" class="rail-brand__title" data-i18n="brandTitle">家庭配额控制</span>
            <span id="rail-brand-sub" class="rail-brand__sub" data-i18n="brandSubtitle">精密配额仪表台</span>
          </div>
        </div>
        <nav class="rail-nav" id="rail-nav" aria-label="控制台分区" data-i18n-aria-label="navSectionsAria">
          <div class="rail-group-label" data-i18n="navGroupDaily">日常监测与协同</div>
          <a class="rail-nav__link is-active" href="#sec-overview" data-nav="sec-overview">
            <span class="rail-nav__left">
              <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="8" height="8" rx="1.5" /><rect x="13" y="3" width="8" height="5" rx="1.5" /><rect x="13" y="10" width="8" height="11" rx="1.5" /><rect x="3" y="13" width="8" height="8" rx="1.5" /></svg>
              <span data-i18n="navOverview">总览</span>
            </span>
          </a>
          <a class="rail-nav__link" href="#sec-seats" data-nav="sec-seats">
            <span class="rail-nav__left">
              <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></svg>
              <span data-i18n="navSeats">成员</span>
            </span>
            <span id="rail-seats-count" class="rail-count mono">0</span>
          </a>
          <a class="rail-nav__link" href="#sec-votes" data-nav="sec-votes">
            <span class="rail-nav__left">
              <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 11l3 3L22 4" /><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" /></svg>
              <span data-i18n="navVotes">投票</span>
            </span>
            <span id="rail-vote-count" class="rail-count rail-count--alert mono is-hidden">0</span>
          </a>
          <a class="rail-nav__link" href="#sec-chat" data-nav="sec-chat">
            <span class="rail-nav__left">
              <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></svg>
              <span data-i18n="navChat">群聊</span>
            </span>
            <span id="rail-chat-unread" class="rail-count rail-count--alert mono is-hidden">0</span>
          </a>
          <div class="rail-group-label" data-i18n="navGroupAdmin">治理与管理设置</div>
          <a class="rail-nav__link" href="#sec-governance" data-nav="sec-governance">
            <span class="rail-nav__left">
              <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /><line x1="16" y1="13" x2="8" y2="13" /><line x1="16" y1="17" x2="8" y2="17" /></svg>
              <span data-i18n="navGovernance">公约</span>
            </span>
          </a>
          <a class="rail-nav__link" href="#sec-notify" data-nav="sec-notify">
            <span class="rail-nav__left">
              <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.73 21a2 2 0 0 1-3.46 0" /></svg>
              <span data-i18n="navNotify">通知</span>
            </span>
          </a>
          <a class="rail-nav__link" href="#sec-owner" data-nav="sec-owner">
            <span class="rail-nav__left">
              <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3v18h18" /><path d="M7 15l4-4 4 2 5-6" /></svg>
              <span data-i18n="navOwner">洞察</span>
            </span>
          </a>
          <a class="rail-nav__link" href="#sec-keyring" id="nav-link-keyring" data-nav="sec-keyring">
            <span class="rail-nav__left">
              <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4" /></svg>
              <span data-i18n="navKeyring">密钥箱</span>
            </span>
          </a>
        </nav>
      </div>

      <!-- Session controls -->
      <header class="telemetry-bar">
        <div class="telemetry-bar__right">
          <div id="topbar-secondary" class="topbar-secondary">
        <div class="telemetry-bar__left">
          <span class="host-chip">
            <svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></svg>
            <span id="telemetry-host" class="mono">agy.example.com</span>
          </span>
          <span id="family-name-chip" class="pill pill--accent is-hidden privacy-sensitive"></span>
          <span class="v-sep" aria-hidden="true"></span>
          <span id="mode-badge" class="pill pill--muted">连接中…</span>
          <button id="ws-status-btn" type="button" class="pill pill--muted ws-pill is-hidden" data-i18n-title="wsReconnectTitle" title="点击重新连接实时推送">
            <span class="status-dot status-dot--muted"></span>
            <span id="ws-status-text" data-i18n="wsConnecting">实时连接中…</span>
          </button>
          <span id="last-updated-pill" class="pill pill--muted mono is-hidden"></span>
        </div>
        <div class="rail-view-switch" role="group" aria-label="控制台视图模式" data-i18n-aria-label="viewModeAria">
          <button id="btn-view-focused" type="button" class="rail-view-btn is-active" data-view-mode="focused" aria-pressed="true" data-i18n="viewModeFocused">聚焦视图</button>
          <button id="btn-view-all" type="button" class="rail-view-btn" data-view-mode="all" aria-pressed="false" data-i18n="viewModeAll">全页视图</button>
        </div>
      <div class="rail-bottom">
        <div class="rail-policy">
          <span data-i18n="railPolicyLine1">不含 Flow 积分</span>
          <span data-i18n="railPolicyLine2">仅护栏提醒 · 不自动降档</span>
        </div>
        <button id="btn-toggle-keyring-rail" type="button" class="rail-vault-btn" data-i18n-aria-label="navKeyring" aria-label="密钥箱">
          <span id="vault-badge" class="pill pill--warn">密钥箱未解锁</span>
        </button>
      </div>
            <button type="button" class="btn btn--ghost btn--sm" id="th-motion" aria-pressed="true" data-i18n="tideMotion">星轨动效</button>
            <button id="btn-copy-status-card" type="button" class="btn btn--ghost btn--sm" data-i18n-title="btnCopyStatusCardTitle" title="复制脱敏配额摘要，可直接发到聊天群">
              <svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></svg>
              <span class="btn__label" data-i18n="btnCopyStatusCard">复制状态卡</span>
            </button>
            <button id="btn-privacy-blur" type="button" class="btn btn--ghost btn--sm" aria-pressed="false">
              <svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" /><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" /><line x1="1" y1="1" x2="23" y2="23" /></svg>
              <span class="btn__label" data-i18n="btnPrivacyBlur">防窥模糊</span>
            </button>
            <button id="btn-toggle-demo" type="button" class="btn btn--ghost btn--sm">
              <svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="5 3 19 12 5 21 5 3" /></svg>
              <span class="btn__label" data-i18n="btnDemoPreview">离线演示</span>
            </button>
            <button id="btn-toggle-theme" type="button" class="btn btn--ghost btn--sm" data-i18n-aria-label="btnThemeAria" aria-label="切换亮色或暗色主题">
              <svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 2v2" /><path d="M12 20v2" /><path d="M4.93 4.93l1.41 1.41" /><path d="M17.66 17.66l1.41 1.41" /><path d="M2 12h2" /><path d="M20 12h2" /><path d="M6.34 17.66l-1.41 1.41" /><path d="M19.07 4.93l-1.41 1.41" /></svg>
              <span class="btn__label" data-i18n="btnTheme">主题</span>
            </button>
            <button id="btn-clear-admin-token" type="button" class="btn btn--ghost btn--sm is-hidden" data-i18n="btnSignOutToken">退出登录</button>
          </div>
          <button type="button" class="btn btn--secondary btn--sm" id="btn-guides" data-i18n="guideTitle" aria-haspopup="dialog">使用教程</button>
          <button id="btn-toggle-lang" type="button" class="btn btn--secondary btn--sm" aria-label="切换语言 / Switch Language">中文 / EN</button>
          <button id="btn-refresh" type="button" class="btn btn--secondary btn--sm">
            <svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="23 4 23 10 17 10" /><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" /></svg>
            <span class="btn__label" data-i18n="btnRefresh">刷新</span>
          </button>
          <button id="btn-topbar-more" type="button" class="btn btn--ghost btn--sm topbar-more-btn" aria-expanded="false" aria-controls="topbar-secondary" data-i18n="btnMoreMenu">更多</button>
        </div>
      </header>
    </aside>

    <!-- Main Right Workspace -->
    <div class="app-main">

      <dialog id="guide-dialog" class="panel" aria-labelledby="guide-title">
        <div class="panel__body stack-list">
          <div class="btn-row">
            <h2 id="guide-title" class="panel__title" data-i18n="guideTitle">使用教程</h2>
            <button id="close-guides" type="button" class="btn btn--ghost btn--sm" data-i18n="guideClose">关闭</button>
          </div>
          <div id="guide-admin" class="is-hidden">
            <p class="panel__desc" data-i18n="guideAdmin">管理员完整版 · PDF</p>
            <div class="btn-row">
              <button type="button" class="btn btn--primary" data-guide-lang="zh-CN">中文</button>
              <button type="button" class="btn btn--primary" data-guide-lang="en">English</button>
            </div>
          </div>
          <div>
            <p class="panel__desc" data-i18n="guideMember">成员使用指南 · PDF</p>
            <div class="btn-row">
              <a class="btn btn--secondary" target="_blank" rel="noopener noreferrer" href="https://github.com/Cunningham520/agy-family-control/blob/main/docs/guides/member-zh-CN.pdf">中文</a>
              <a class="btn btn--secondary" target="_blank" rel="noopener noreferrer" href="https://github.com/Cunningham520/agy-family-control/blob/main/docs/guides/member-en.pdf">English</a>
            </div>
          </div>
          <div id="guide-alert" role="status"></div>
        </div>
      </dialog>
      <main class="canvas">
        <p class="alert-strip alert-strip--info is-hidden" id="guide-login" data-i18n="guideLogin">登录后将打开与你的权限对应的使用教程。</p>
        <!-- 60s Pre-Auto-Lock Warning Bar -->
        <section id="vault-autolock-bar" class="banner banner--warn is-hidden" role="alert">
          <svg class="icon banner__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" /></svg>
          <div class="banner__body banner__body--row">
            <span id="vault-autolock-text"></span>
            <button id="btn-extend-vault" type="button" class="btn btn--primary btn--sm" data-i18n="btnExtendVault15m">延长 15 分钟</button>
          </div>
        </section>

        <section id="status-banner" class="banner is-hidden" role="status" aria-live="polite"></section>

        <section id="drift-banner" class="banner banner--danger is-hidden" role="alert">
          <svg class="icon banner__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" /><line x1="12" y1="9" x2="12" y2="13" /><line x1="12" y1="17" x2="12.01" y2="17" /></svg>
          <div class="banner__body">
            <strong data-i18n="driftTitle">未归因用量提醒：</strong>
            <span id="drift-banner-detail" data-i18n="driftDesc">官方已用额度明显高于已装插件成员的回传总和，可能有未装插件的成员或设备正在使用。</span>
          </div>
        </section>

        <!-- Centered Dual-Key Zero-Knowledge Auth Console -->
        <section id="admin-auth-card" class="auth-card is-hidden" aria-labelledby="admin-auth-heading">
          <div class="auth-card__head">
            <svg class="auth-emblem brand-logo-svg" xmlns="http://www.w3.org/2000/svg" width="44" height="44" viewBox="0 0 128 128" fill="none" role="img" aria-label="家庭配额控制徽标" data-i18n-aria-label="logoAria"></svg>
            <div class="auth-card__titles">
              <h2 id="admin-auth-heading" class="auth-card__title" data-i18n="adminAuthTitle">解锁家庭控制台</h2>
              <p class="auth-card__sub" data-i18n="adminAuthSub">支持家庭共享密钥、主号密钥或部署令牌</p>
            </div>
          </div>

          <div id="auth-handoff-notice" class="alert-strip alert-strip--info is-hidden">
            <svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" /><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" /></svg>
            <span data-i18n="handoffPendingHint">检测到免密认领链接，输入家庭共享密钥后将自动绑定您的席位。</span>
          </div>

          <div id="auth-bootstrap-guide" class="bootstrap-guide is-hidden" role="region" aria-labelledby="auth-boot-guide-title">
            <strong id="auth-boot-guide-title" class="bootstrap-guide__title" data-i18n="authBootGuideTitle">首次部署 · 3 步开启家庭中心</strong>
            <p class="bootstrap-guide__sub" data-i18n="authBootGuideSub">尚未创建家庭组，请先使用部署管理员令牌初始化：</p>
            <ol class="bootstrap-steps">
              <li><span class="bootstrap-step__num mono">1</span><span data-i18n="authBootStep1">粘贴部署时生成的管理员令牌，点击「解锁控制台」。</span></li>
              <li><span class="bootstrap-step__num mono">2</span><span data-i18n="authBootStep2">填写初始信息并备份建组口令，再到密钥箱生成、备份并保存网页登录双密钥。</span></li>
              <li><span class="bootstrap-step__num mono">3</span><span data-i18n="authBootStep3">生成设备加入串，在本地插件「绑定与安全」中粘贴即可入组。</span></li>
            </ol>
          </div>

          <p class="panel__desc" data-i18n="adminAuthDesc">密钥仅在当前浏览器本地解密，不会上传服务器。成员可查看整体配额与投票，主号可查看完整统计与管理设置。</p>

          <p id="auth-keys-pending" class="alert-strip alert-strip--info is-hidden" data-i18n="keysPending"></p>
          <div class="auth-tabs" role="tablist">
            <button id="tab-auth-family" type="button" class="auth-tab is-active" role="tab" aria-selected="true" data-i18n="tabAuthFamily">家庭共享密钥</button>
            <button id="tab-auth-owner" type="button" class="auth-tab" role="tab" aria-selected="false" data-i18n="tabAuthOwner">主号管理员密钥</button>
            <button id="tab-auth-token" type="button" class="auth-tab" role="tab" aria-selected="false" data-i18n="tabAuthToken">部署管理员令牌</button>
          </div>

          <div id="auth-key-detect-pill" class="alert-strip alert-strip--info is-hidden" role="status"></div>
          <label id="login-family-selector" class="field is-hidden">
            <span class="field__label" data-i18n="familyIdLabel">家庭组 ID</span>
            <input id="login-family-id" class="input input--mono" autocomplete="off" maxlength="36" />
          </label>
          <button id="btn-toggle-legacy-family-id" type="button" class="btn btn--ghost btn--sm is-hidden" data-i18n="btnToggleLegacyFamilyId">旧版密钥？填写家庭组 ID</button>
          <form id="form-family-key-login" class="auth-form" autocomplete="off">
            <label class="field">
              <span class="field__label" data-i18n="familyKeyLoginLabel">家庭共享密钥</span>
              <div class="input-action-row">
                <input id="input-login-family-key" type="password" class="input input--mono" data-i18n-placeholder="familyKeyLoginPlaceholder" placeholder="输入 agy-fam-v2-… / agy-own-v3-…（支持单串自动识别）" autocomplete="off" spellcheck="false" />
                <button id="btn-toggle-family-key-vis" type="button" class="btn btn--ghost" data-i18n="btnShow">显示</button>
              </div>
            </label>
            <button id="btn-submit-family-login" type="submit" class="btn btn--primary btn--block" data-i18n="btnUnlockFamilyView">进入成员视图</button>
          </form>

          <form id="form-owner-key-login" class="auth-form is-hidden" autocomplete="off">
            <label class="field">
              <span class="field__label" data-i18n="ownerKeyLoginLabel">主号管理员密钥</span>
              <div class="input-action-row">
                <input id="input-login-owner-key" type="password" class="input input--mono" data-i18n-placeholder="ownerKeyLoginPlaceholder" placeholder="输入 agy-own-v3-… / agy-own-v2-… 主号管理员密钥" autocomplete="off" spellcheck="false" />
                <button id="btn-toggle-owner-key-vis" type="button" class="btn btn--ghost" data-i18n="btnShow">显示</button>
              </div>
            </label>
            <button id="btn-submit-owner-login" type="submit" class="btn btn--primary btn--block" data-i18n="btnUnlockOwnerView">进入主号视图</button>
          </form>

          <form id="form-admin-token" class="auth-form is-hidden" autocomplete="off">
            <label class="field">
              <span class="field__label" data-i18n="adminTokenLabel">部署管理员令牌</span>
              <div class="input-action-row">
                <input id="input-admin-token" type="password" class="input input--mono" data-i18n-placeholder="adminTokenPlaceholder" placeholder="粘贴部署管理员令牌…" autocomplete="off" spellcheck="false" />
                <button id="btn-toggle-admin-token-vis" type="button" class="btn btn--ghost" data-i18n="btnShow">显示</button>
              </div>
            </label>
            <button id="btn-submit-admin-token" type="submit" class="btn btn--primary btn--block" data-i18n="btnUnlockDashboard">解锁控制台</button>
          </form>

          <div class="auth-card__foot">
            <span class="meta-note" data-i18n="authDemoHint">想先体验完整界面与交互？</span>
            <button id="btn-auth-open-demo" type="button" class="btn btn--secondary btn--sm" data-i18n="btnOpenDemo">打开离线演示</button>
          </div>
          <div class="win-guide-strip">
            <span class="meta-note" data-i18n="winClientGuide">插件安装：Windows 运行 install-from-release.ps1（或 install.ps1），macOS / Linux 运行 scripts/install.sh。</span>
          </div>
        </section>

        <!-- Site-Admin Multi-Family Switcher & Creator Bar (admin_token only) -->
        <section id="site-admin-families-bar" class="panel is-hidden" aria-labelledby="site-admin-families-title">
          <div class="panel__body stack-list">
            <div class="banner__body--row">
              <div class="btn-row">
                <strong id="site-admin-families-title" data-i18n="siteAdminFamiliesTitle">站长多家庭管理</strong>
                <span id="site-admin-families-count" class="pill pill--accent mono">0</span>
              </div>
              <div class="btn-row">
                <select id="site-admin-family-select" class="input input--sm mono" aria-label="选择家庭组" data-i18n-aria-label="siteAdminSelectFamilyAria"></select>
                <button id="btn-site-admin-rename-family" type="button" class="btn btn--ghost btn--sm" data-i18n="btnSiteAdminRenameFamily">本地备注</button>
                <button id="btn-site-admin-new-family" type="button" class="btn btn--primary btn--sm" data-i18n="btnSiteAdminNewFamily">+ 新建家庭组</button>
              </div>
            </div>
            <div id="site-admin-family-pills" class="btn-row"></div>
          </div>
        </section>

        <!-- Initial First-Run Admin Bootstrap Card -->
        <section id="bootstrap-card" class="panel panel--accent is-hidden" aria-labelledby="bootstrap-heading">
          <div class="panel__head">
            <div class="panel__title-wrap">
              <h2 id="bootstrap-heading" class="panel__title" data-i18n="bootTitle">初始化家庭中心</h2>
              <p class="panel__desc" data-i18n="bootDesc">尚未创建家庭组，填写主号信息即可开始使用。</p>
            </div>
          </div>
          <div class="panel__body">
            <form id="form-bootstrap" class="grid-form">
              <label class="field">
                <span class="field__label" data-i18n="bootEmailLabel">您的 Antigravity 账号邮箱（仅本地匿名处理，不上传原文）</span>
                <input id="boot-admin-email" type="email" class="input" placeholder="admin@example.com" required />
              </label>
              <label class="field">
                <span class="field__label" data-i18n="bootNickLabel">管理员昵称</span>
                <input id="boot-admin-nickname" type="text" class="input" data-i18n-placeholder="bootNickPlaceholder" placeholder="管理员（主账号）" maxlength="48" required />
              </label>
              <label class="field">
                <span class="field__label" data-i18n="bootFamilyNameLabel">家庭组名称（可选）</span>
                <input id="boot-family-name" type="text" class="input" data-i18n-placeholder="bootFamilyNamePlaceholder" placeholder="例如：家庭 AI 共享中心" maxlength="48" />
              </label>
              <label class="field">
                <span class="field__label" data-i18n="bootPrivacyLabel">隐私模式</span>
                <select id="boot-privacy-mode" class="input">
                  <option value="e2ee_strict" data-i18n="bootPrivacyStrict">全端到端加密（推荐）</option>
                  <option value="pseudonymous_standard" disabled data-i18n="bootPrivacyStd">标准模式（暂未开放）</option>
                </select>
              </label>
              <label class="field">
                <span class="field__label" data-i18n="bootAdminAntigravityFieldLabel">管理员本人 Antigravity 权限</span>
                <span class="device-chip">
                  <input id="boot-admin-antigravity" type="checkbox" checked />
                  <span data-i18n="bootAdminAntigravityLabel">管理员本人开通 Antigravity AI 权限</span>
                </span>
              </label>
              <div class="field field--end">
                <button id="btn-submit-bootstrap" type="submit" class="btn btn--primary" data-i18n="btnBootstrap">初始化家庭中心</button>
              </div>
            </form>
          </div>
        </section>

        <!-- Member Seat Claim Banner -->
        <section id="seat-claim-card" class="panel panel--accent is-hidden" aria-labelledby="seat-claim-heading">
          <div class="panel__head">
            <div class="panel__title-wrap">
              <h2 id="seat-claim-heading" class="panel__title" data-i18n="seatClaimTitle">认领您的家庭席位</h2>
              <p class="panel__desc" data-i18n="seatClaimDesc">仅看配额无需认领；参与投票、排麦或群聊前，可从插件直达认领，或在下方用 6 位 PIN 绑定。</p>
            </div>
          </div>
          <div class="panel__body">
            <form id="form-seat-claim" class="grid-form" autocomplete="off">
              <label class="field">
                <span class="field__label" data-i18n="seatClaimSelectLabel">选择您的席位</span>
                <select id="claim-seat-select" class="input"></select>
              </label>
              <label class="field">
                <span class="field__label" data-i18n="seatClaimPinLabel">6 位个人 PIN 码</span>
                <div class="input-action-row">
                  <input id="claim-seat-pin" type="password" inputmode="numeric" maxlength="6" class="input input--mono" placeholder="••••••" required />
                  <button id="btn-toggle-claim-pin-vis" type="button" class="btn btn--ghost" data-i18n="btnShow">显示</button>
                </div>
              </label>
              <div class="field field--end">
                <button id="btn-submit-seat-claim" type="submit" class="btn btn--primary" data-i18n="btnClaimSeat">验证并绑定席位</button>
              </div>
            </form>
            <p id="seat-claim-lockout-note" class="alert-strip is-hidden"></p>
          </div>
        </section>

        <!-- Active Dashboard Workspace -->
        <div id="dashboard-workspace" class="workspace">
          <div class="th-cover" id="th-cover" hidden><h1 id="th-section"></h1></div>
          <!-- Model comparison and linked usage details -->
          <section id="sec-overview" class="master-grid section-anchor" aria-labelledby="buckets-heading">
            <div class="th-scene">
              <canvas id="th-dust" aria-hidden="true" hidden></canvas>
              <div class="th-stage">
                <div class="th-heading">
                  <button id="th-family" type="button" aria-controls="family-views" aria-expanded="false" data-i18n-title="otherFamilyTitle"><span class="privacy-sensitive" id="th-name"></span></button>
                  <span id="th-role"></span>
                </div>
                <div class="th-presence"><span id="th-faces" aria-hidden="true"></span><span id="th-status"></span></div>
                <div id="th-meter"></div>
              </div>
              <div class="th-surf" aria-hidden="true"></div>
            </div>
              <!-- Summary of the current window -->
              <article class="th-ledger" aria-label="KPI">
                <div class="kpi-list">
                  <button type="button" data-overview-target="qc-windows" class="kpi-row">
                    <span class="kpi-row__meta">
                      <span class="kpi-label" data-i18n="kpiTodayCost">选中窗口已用</span>
                      <span id="kpi-primary-bucket-hint" class="kpi-hint">—</span>
                    </span>
                    <strong id="kpi-today-cost" class="kpi-value mono">—</strong>
                  </button>
                  <button type="button" data-overview-target="reconciliation-card" class="kpi-row">
                    <span class="kpi-row__meta">
                      <span class="kpi-label" data-i18n="kpiTodaySteps">插件回传 / 未归因</span>
                      <span class="kpi-hint" id="qc-recon-hint">与官方总消耗实时比对</span>
                    </span>
                    <strong id="kpi-today-steps" class="kpi-value kpi-value--compact mono">— / —</strong>
                  </button>
                  <button type="button" data-overview-target="sec-seats" class="kpi-row">
                    <span class="kpi-row__meta">
                      <span class="kpi-label" data-i18n="kpiMembersCount">授权席位 / 已安装</span>
                      <span id="kpi-seats-hint" class="kpi-hint" data-i18n="kpiSeatsHintAllOk">所有授权席位均已装载插件</span>
                    </span>
                    <strong id="kpi-members-devices" class="kpi-value mono">0 / 0</strong>
                  </button>
                  <button type="button" data-overview-target="sec-votes" class="kpi-row">
                    <span class="kpi-row__meta">
                      <span class="kpi-label" data-i18n="kpiPendingGrants">待表决提额</span>
                      <span id="kpi-grants-hint" class="kpi-hint" data-i18n="kpiGrantsHint">授权成员过半同意生效</span>
                    </span>
                    <strong id="kpi-pending-grants" class="kpi-value mono">0</strong>
                  </button>
                </div>
              </article>

            <div class="th-paper">
              <section id="th-trends" hidden>
                <div class="th-line"><h2 data-i18n="tideTrend">用量趋势</h2>
                  <div class="th-range"><button type="button" data-period="7" data-i18n="tideWeek">近 7 天</button><button type="button" data-period="30" data-i18n="tideMonth">近 30 天</button></div>
                </div>
                <div id="th-graph"></div>
              </section>
              <section id="th-activity">
                <div class="th-line"><h2 data-i18n="tideMembers">家庭成员</h2><button id="th-seats" type="button" data-i18n="tideAll">查看全部 →</button></div>
                <div id="th-feed"></div>
              </section>
            </div>
              <!-- Antigravity Dual-Cycle Precision Quota Instruments -->
              <article class="panel th-pools" tabindex="-1" id="qc-windows">
                <div class="panel__head">
                  <div class="panel__title-wrap">
                    <h1 id="buckets-heading" class="panel__title" data-i18n="bucketsTitle">模型配额</h1>
                    <p class="panel__desc" data-i18n="bucketsDesc">按 5 小时和每周窗口分别统计，不含 Flow 积分。</p>
                  </div>
                  <div class="btn-row">
                    <span id="calibration-status-pill" class="pill pill--muted" data-i18n="calibPendingPill">池容量校准中</span>
                    <span id="policy-rev-pill" class="pill pill--muted mono">策略版本 #1</span>
                  </div>
                </div>
                <div class="panel__body">
                  <div id="gemini-fallback-banner" class="alert-strip alert-strip--info is-hidden">
                    <svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><line x1="12" y1="16" x2="12" y2="12" /><line x1="12" y1="8" x2="12.01" y2="8" /></svg>
                    <span id="gemini-fallback-text" data-i18n="geminiFallbackTip">Claude / GPT 余量偏紧，Gemini 池余量充裕，日常任务可手动切至 Gemini（仅建议，不自动切换）。</span>
                  </div>

                  <div id="bucket-gauges" class="pool-stack"></div>

                  <!-- Strictly Separate Paid AI Credits (Prompt Credits) Guardrail Panel -->
                  <div id="prompt-credits-panel" class="credits-strip">
                    <div class="credits-strip__left">
                      <span class="credits-strip__k" data-i18n="promptCreditsTitle">付费 AI Credits（与套餐配额分开统计）</span>
                      <span id="prompt-credits-detail" class="meta-note" data-i18n="promptCreditsStandby">等待桌面端同步 · 建议在账号设置中保持 AI Credit Overages = Never</span>
                    </div>
                    <span id="prompt-credits-pill" class="pill pill--ok" data-i18n="promptCreditsGuardOk">防扣硬锁就绪</span>
                  </div>

                  <div class="gauge-footnote">
                    <div class="legend-inline">
                      <span class="legend-item"><span class="swatch swatch--accent"></span><span data-i18n="gaugeLegendRemain">亮色刻度表示剩余可用</span></span>
                      <span class="legend-item"><span class="swatch swatch--used"></span><span data-i18n="gaugeLegendUsed">暗槽刻度表示当前已用</span></span>
                    </div>
                    <span class="meta-note" data-i18n="gaugeScaleCaption">每条标尺 28 格 · 不自动降档</span>
                  </div>
                </div>
              </article>

              <!-- Anti-Carpool Reconciliation Optical Ruler -->
              <article id="reconciliation-card" tabindex="-1" class="panel" aria-labelledby="recon-heading">
                <div class="panel__head">
                  <div class="panel__title-wrap">
                    <h2 id="recon-heading" class="panel__title" data-i18n="reconTitle">用量核对</h2>
                    <p class="panel__desc" data-i18n="reconDesc">对照官方用量与成员回传记录，斜纹标出未归因差额。</p>
                  </div>
                  <div class="btn-row">
                    <button id="btn-jump-pool-calib" type="button" class="btn btn--secondary btn--sm is-hidden" data-i18n="btnJumpPoolCalib">校准满池基准 ($)</button>
                    <button id="btn-toggle-anon-view" type="button" class="btn btn--ghost btn--sm" aria-pressed="false" data-i18n="btnAnonView">匿名占比视图</button>
                    <span id="recon-status-pill" class="pill pill--ok" data-i18n="reconOkPill">账实一致</span>
                  </div>
                </div>
                <div class="panel__body stack-list">
                  <div id="recon-isolation-note" class="alert-strip alert-strip--info">
                    <svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /></svg>
                    <span data-i18n="reconIsolationNote">未归因缺口隔离保护已启用：未装插件或离线席位的官方池消耗将独立隔离统计，绝不摊派或倒扣到如实上报的插件成员。</span>
                  </div>
                  <div id="recon-analysis-banner" class="stack-list"></div>
                  <div id="recon-bars-host" class="stack-list"></div>
                </div>
              </article>

              <!-- Public Fair Violation & Anti-Tamper Integrity Feed (Visible to ALL Family Members & Admin) -->
          <details id="family-views" class="panel">
            <summary data-i18n="otherFamilyTitle">查看其他家庭用量（只读）</summary>
            <p class="meta-note" data-i18n="otherFamilyHelp">可临时授权查看同一站点下的其他家庭（仅只读，关闭即清除）。</p>
            <form id="family-view-form" class="btn-row" autocomplete="off">
              <input class="input input--mono" aria-label="Family ID" placeholder="Family ID" id="view-family-id" required maxlength="36" />
              <input class="input" type="password" autocomplete="off" aria-label="View code" placeholder="fcv1-…" id="view-family-key" required minlength="16" />
              <button type="submit" class="btn btn--secondary" data-i18n="otherFamilyAdd">授权查看</button>
            </form>
            <p id="family-view-status" class="meta-note" role="status"></p>
            <div id="family-view-list" class="chip-grid"></div>
          </details>
            <div class="master-left">
              <!-- 180s Cooperative Anti-Collision Leases & Slot Queue ("排麦 / 预约") -->
              <article class="panel lease-panel" aria-labelledby="leases-heading">
                <div class="panel__head panel__head--compact">
                  <div class="panel__title-inline">
                    <span class="status-dot status-dot--L2" aria-hidden="true"></span>
                    <h2 id="leases-heading" class="panel__title" data-i18n="leasesTitle">任务租约与队列</h2>
                  </div>
                  <div class="btn-row">
                    <span id="leases-count-pill" class="pill pill--ok">0 个活跃</span>
                    <button id="btn-toggle-slot-form" type="button" class="btn btn--secondary btn--sm" data-i18n="btnSlotReserveToggle">+ 排麦预约</button>
                  </div>
                </div>
                <div class="panel__body panel__body--compact stack-list">
                  <div id="leases-list" class="stack-list"></div>

                  <form id="form-slot-reserve" class="stack-form subpanel is-hidden">
                    <div class="inline-pair">
                      <label class="field">
                        <span class="field__label" data-i18n="slotBucketLabel">目标模型池</span>
                        <select id="slot-bucket-select" class="input">
                          <option value="3p-5h" data-i18n="bucketOpt3p5h">Claude / GPT 第三方模型 · 5小时限额</option>
                          <option value="3p-weekly" data-i18n="bucketOpt3pWeekly">Claude / GPT 第三方模型 · 周限额（7天滚动）</option>
                          <option value="gemini-5h" data-i18n="bucketOptGemini5h">Gemini 模型 · 5小时限额</option>
                          <option value="gemini-weekly" data-i18n="bucketOptGeminiWeekly">Gemini 模型 · 周限额（7天滚动）</option>
                        </select>
                      </label>
                      <label class="field">
                        <span class="field__label" data-i18n="slotWorkloadLabel">任务类型</span>
                        <select id="slot-workload-select" class="input">
                          <option value="heavy_swarm" data-i18n="workloadHeavySwarm">多代理 /swarm 并发</option>
                          <option value="heavy_goal" data-i18n="workloadHeavyGoal">长程 /goal 任务</option>
                          <option value="interactive" data-i18n="workloadInteractive">交互对话</option>
                        </select>
                      </label>
                    </div>
                    <div class="inline-pair">
                      <label class="field">
                        <span class="field__label" data-i18n="slotDurationLabel">预约时长</span>
                        <select id="slot-duration-select" class="input">
                          <option value="15" data-i18n="dur15m">15 分钟</option>
                          <option value="30" selected data-i18n="dur30m">30 分钟</option>
                          <option value="60" data-i18n="dur60m">60 分钟</option>
                          <option value="120" data-i18n="dur120m">2 小时</option>
                        </select>
                      </label>
                      <div class="field field--end">
                        <button type="submit" class="btn btn--primary btn--sm" data-i18n="btnSlotReserveSubmit">加入排麦</button>
                      </div>
                    </div>
                    <div class="btn-row btn-row--end">
                      <button id="btn-slot-request-grace" type="button" class="btn btn--ghost btn--sm" data-i18n="btnSlotRequestGrace">发送温和交接宽限请求</button>
                    </div>
                  </form>

                  <div id="slot-queue-wrap" class="slot-queue-wrap">
                    <div class="slot-queue-head">
                      <span class="meta-note" data-i18n="slotQueueSubhead">错峰排麦预约队列</span>
                      <span id="slot-queue-count" class="pill pill--muted mono">0</span>
                    </div>
                    <div id="slot-queue-list" class="stack-list"></div>
                  </div>

                  <div class="privacy-note-box">
                    <svg class="icon-sm privacy-note-box__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /></svg>
                    <span data-i18n="leasesDesc">匿名提示当前重任务占用与排队预约，方便成员错峰使用。</span>
                  </div>
                </div>
              </article>

              <!-- Device Enrollment Code & One-Click Join Package Bay (Admin Only) -->
              <article id="fair-violations-card" class="panel" aria-labelledby="violations-heading">
                <div class="panel__head">
                  <div class="panel__title-wrap">
                    <h2 id="violations-heading" class="panel__title" data-i18n="violationsTitle">违规与异常记录</h2>
                    <p class="panel__desc" data-i18n="violationsDesc">全员公开只读（管理员不可删），记录越权使用与插件异常。</p>
                  </div>
                  <span id="violations-count-pill" class="pill pill--ok mono">0</span>
                </div>
                <div class="panel__body">
                  <div id="forensics-summary-host" class="forensics-summary-grid is-hidden"></div>
                  <div id="violations-list" class="stack-list"></div>
                </div>
              </article>
            </div>

            <div class="master-right">
              <article id="admin-enroll-wrap" class="panel" aria-labelledby="enroll-heading">
                <div class="panel__head panel__head--compact">
                  <div class="panel__title-inline">
                    <svg class="icon icon--muted" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4" /></svg>
                    <h2 id="enroll-heading" class="panel__title" data-i18n="enrollTitle">添加设备</h2>
                  </div>
                </div>
                <div class="panel__body panel__body--compact stack-list">
                  <p class="panel__desc panel__desc--flush" data-i18n="enrollDesc">将邀请发给成员，在插件中粘贴并输入家庭口令。每台设备用一次，默认 24 小时有效。请单独发送口令。</p>
                  <details class="advanced-epoch">
                    <summary data-i18n="enrollOptions">有效期、批量邀请和指定成员</summary>
                  <div class="enroll-controls-grid">
                    <label class="field">
                      <span class="field__label" data-i18n="enrollTtlLabel">有效期</span>
                      <select id="enroll-ttl-select" class="input">
                        <option value="900" data-i18n="enrollTtl15m">15 分钟</option>
                        <option value="3600" data-i18n="enrollTtl1h">1 小时</option>
                        <option value="86400" selected data-i18n="enrollTtl24h">24 小时</option>
                      </select>
                    </label>
                    <label class="field">
                      <span class="field__label" data-i18n="enrollCountLabel">数量</span>
                      <select id="enroll-count-select" class="input mono">
                        <option value="1" selected>1</option>
                        <option value="2">2</option>
                        <option value="3">3</option>
                        <option value="4">4</option>
                        <option value="5">5</option>
                      </select>
                    </label>
                    <label class="field enroll-controls-grid__full">
                      <span class="field__label" data-i18n="enrollBindSeatLabel">预绑定席位（推荐）</span>
                      <select id="enroll-bound-seat-select" class="input"></select>
                    </label>
                  </div>
                  </details>
                  <button id="btn-issue-enroll" type="button" class="btn btn--primary btn--block" data-i18n="btnIssueEnroll">生成设备邀请</button>

                  <div id="enroll-output" class="code-callout is-hidden">
                    <div class="code-callout__meta">
                      <span class="meta-note" data-i18n="enrollRawCodeLabel">设备邀请已生成</span>
                      <span id="enroll-expiry-text" class="mono"></span>
                    </div>
                    <div id="enroll-batch-list" class="stack-list is-hidden"></div>
                    <button id="btn-copy-join-uri" type="button" class="btn btn--secondary btn--block" data-i18n="btnCopyJoinUri">复制设备邀请</button>
                    <details id="enroll-advanced-output" class="advanced-epoch">
                      <summary data-i18n="enrollJoinDetailSummary">二维码、服务地址和旧版绑定码</summary>
                      <code id="enroll-code-text" class="mono-code"></code>
                      <button id="btn-copy-enroll" type="button" class="btn btn--ghost btn--sm" data-i18n="btnCopyCode">复制旧版绑定码</button>
                      <div class="enroll-join-box">
                        <label class="field">
                          <span class="field__label" data-i18n="enrollApiHostLabel">同步服务地址</span>
                          <input id="enroll-api-endpoint" type="url" class="input input--mono" placeholder="https://agy-api.example.com" spellcheck="false" />
                        </label>
                        <code id="enroll-join-uri" class="mono-code"></code>
                        <div id="enroll-qr-host" class="qr-host"></div>
                      </div>
                    </details>
                  </div>

                  <details id="enroll-history-details" class="advanced-epoch">
                    <summary data-i18n="enrollActiveListSummary">管理待使用的邀请</summary>
                    <div id="enroll-active-list" class="stack-list"></div>
                  </details>
                </div>
              </article>
            </div>
          </section>

          <!-- Family 6-Seat Authority & Plugin Matrix -->
          <section id="sec-seats" class="panel section-anchor" aria-labelledby="members-heading">
            <div class="panel__head">
              <div class="panel__title-wrap">
                <h2 id="members-heading" class="panel__title" data-i18n="membersTitle">席位与权限</h2>
                <p class="panel__desc" data-i18n="membersDesc">最近 30 分钟有对话记录的成员显示在线。列表每 30 分钟刷新一次。</p>
              </div>
              <div class="btn-row">
                <span id="seats-privacy-pill" class="pill pill--muted" data-i18n="seatsViewOwnerPill">主号视图</span>
                <button id="btn-batch-family-policy" type="button" class="btn btn--ghost btn--sm" data-i18n="btnBatchFamilyPolicy">批量配置全组弹性配额</button>
                <button id="btn-toggle-add-member" type="button" class="btn btn--secondary btn--sm" data-i18n="btnAddMember">+ 添加 / 编辑席位</button>
              </div>
            </div>

            <form id="form-add-member" class="stack-form subpanel subpanel--inset is-hidden">
              <div class="member-form-head">
                <strong id="member-form-mode-title" data-i18n="memberFormTitleAdd">新增家庭席位</strong>
                <button id="btn-cancel-member-edit" type="button" class="btn btn--ghost btn--sm" data-i18n="btnCancel">取消</button>
              </div>
              <div id="member-identity-fields-wrap" class="stack-list">
              <div class="grid-form">
                <label class="field">
                  <span class="field__label" data-i18n="memberEmailLabel">成员邮箱（仅本地匿名处理）</span>
                  <input id="member-email-local" type="email" class="input" placeholder="member@example.com" />
                  <span id="member-email-masked-preview" class="meta-note mono"></span>
                </label>
                <label class="field">
                  <span class="field__label" data-i18n="memberBlindIdLabel">或填入匿名席位 ID</span>
                  <input id="member-blind-id" type="text" class="input input--mono" data-i18n-placeholder="memberBlindIdPlaceholder" placeholder="解锁密钥箱后输入邮箱将自动填充" />
                </label>
                <label class="field">
                  <span class="field__label" data-i18n="memberNickLabel">成员昵称</span>
                  <input id="member-nickname" type="text" class="input" data-i18n-placeholder="memberNickPlaceholder" placeholder="例如：林栖（后端开发）" maxlength="48" />
                </label>
                <label class="field">
                  <span class="field__label" data-i18n="memberPolicyLabel">Antigravity 权限</span>
                  <select id="member-access-policy" class="input">
                    <option value="authorized" data-i18n="memberPolicyAuthOpt">已授权（保底 + 弹性共享）</option>
                    <option value="restricted" data-i18n="memberPolicyRestOpt">受限（0% 额度 · 自动拦截）</option>
                  </select>
                </label>
                <label class="field">
                  <span class="field__label" data-i18n="memberRoleLabel">成员角色</span>
                  <select id="member-role" class="input">
                    <option value="member" data-i18n="roleMemberOpt">普通成员</option>
                    <option value="admin" data-i18n="roleAdminOpt">管理员</option>
                  </select>
                </label>
                <label class="field">
                  <span class="field__label" data-i18n="memberStatusLabel">席位状态</span>
                  <select id="member-status" class="input">
                    <option value="active" data-i18n="memberStatusActive">正常活跃</option>
                    <option value="paused" data-i18n="memberStatusPaused">暂时停用</option>
                    <option value="expired" data-i18n="memberStatusExpired">已到期</option>
                  </select>
                </label>
                <label class="field">
                  <span class="field__label" data-i18n="memberExpiresDateLabel">自动到期日（可选）</span>
                  <input id="member-expires-date" type="date" class="input mono" />
                </label>
              </div>

              <!-- Structured Shared Family Permissions & Custom Tags (v0.5.0 E2EE Profile v2) -->
              <div id="member-perms-tags-wrap" class="policy-4bucket-wrap">
                <div class="policy-4bucket-head">
                  <span class="field__label" data-i18n="memberPermsSectionTitle">共享服务权限与标签（全员可见）</span>
                </div>
                <div class="chip-grid" id="member-perms-checkboxes">
                  <label class="device-chip"><input id="perm-antigravity" type="checkbox" checked /><span data-i18n="permAntigravity">Antigravity AI</span></label>
                  <label class="device-chip"><input id="perm-googleOne" type="checkbox" checked /><span data-i18n="permGoogleOne">Google One 云盘</span></label>
                  <label class="device-chip"><input id="perm-youtubePremium" type="checkbox" /><span data-i18n="permYoutubePremium">YouTube Premium</span></label>
                  <label class="device-chip"><input id="perm-geminiPro" type="checkbox" checked /><span data-i18n="permGeminiPro">Gemini Pro / Ultra</span></label>
                  <label class="device-chip"><input id="perm-playFamily" type="checkbox" /><span data-i18n="permPlayFamily">Play 家庭媒体库</span></label>
                </div>
                <label class="field">
                  <span class="field__label" data-i18n="memberTagsInputLabel">自定义标签（逗号分隔，最多 8 个）</span>
                  <input id="member-tags-input" type="text" class="input" data-i18n-placeholder="memberTagsPlaceholder" placeholder="例如：主力开发, 影音共享, 夜间使用" maxlength="200" />
                </label>
                <div id="member-tags-preview" class="chip-grid"></div>
                <p id="member-restricted-admin-hint" class="alert-strip alert-strip--info is-hidden" data-i18n="memberRestrictedAdminHint">设为受限后，管理员仍可管理网页，但本人使用 Antigravity 会被同等拦截并公示。</p>
              </div>
              </div>

              <!-- All-4-Bucket Dynamic Elastic Policy Configuration Matrix -->
              <div id="member-4bucket-wrap" class="policy-4bucket-wrap">
                <div class="policy-4bucket-head policy-head-actions">
                  <span class="field__label" data-i18n="member4BucketTitle">动态弹性配额策略（总池 %，保存后实时同步插件）。5 小时可自助破限一次，周提额须投票。</span>
                  <div class="btn-row">
                    <button id="btn-fill-recommended-policy" type="button" class="btn btn--ghost btn--sm" data-i18n="btnFillRecommendedPolicy">填入推荐默认 (25% / 35% / 尾 40%)</button>
                    <label class="device-chip policy-batch-chip">
                      <input id="member-policy-apply-all" type="checkbox" />
                      <span data-i18n="memberPolicyApplyAllLabel">同时应用到全体已授权成员</span>
                    </label>
                  </div>
                </div>
                <div class="policy-4bucket-grid">
                  <div class="policy-bucket-card">
                    <div class="policy-bucket-card__head">
                      <span data-i18n="bucketShort3p5h">Claude / GPT 5小时</span>
                      <span id="sum-3p-5h" class="pill pill--muted mono">0% / 100%</span>
                    </div>
                    <div class="policy-fields-grid">
                      <label class="field">
                        <span class="field__label" data-i18n="policyFieldBase">保底份额 (%)</span>
                        <input id="member-alloc-pct" type="number" min="0" max="100" value="25" class="input mono" aria-label="Claude/GPT 5h Base Floor %" />
                      </label>
                      <label class="field">
                        <span class="field__label" data-i18n="policyFieldBurst">池宽裕弹性上限 (%)</span>
                        <input id="member-burst-pct" type="number" min="0" max="100" value="35" class="input mono" aria-label="Claude/GPT 5h Elastic Burst %" />
                      </label>
                      <label class="field">
                        <span class="field__label" data-i18n="policyFieldFreezeFloor">池收紧警戒线 (≥%)</span>
                        <input id="member-freeze-3p-5h" type="number" min="0" max="100" value="60" class="input mono" aria-label="Claude/GPT 5h Pool Freeze Floor %" />
                      </label>
                    </div>
                    <div class="policy-tail-grid">
                      <label class="field">
                        <span class="field__label" data-i18n="policyFieldTailBurst">尾盘放宽上限 (%)</span>
                        <input id="member-tail-burst-3p-5h" type="number" min="0" max="100" value="40" class="input mono" aria-label="Claude/GPT 5h Tail Burst %" />
                      </label>
                      <label class="field">
                        <span class="field__label" data-i18n="policyFieldTailFloor">尾盘池余线 (&gt;%)</span>
                        <input id="member-tail-floor-3p-5h" type="number" min="0" max="100" value="50" class="input mono" aria-label="Claude/GPT 5h Tail Pool Floor %" />
                      </label>
                      <label class="field">
                        <span class="field__label" data-i18n="policyFieldTailMins">尾盘窗口 (分)</span>
                        <input id="member-tail-mins-3p-5h" type="number" min="0" max="10080" value="45" class="input mono" aria-label="Claude/GPT 5h Tail Window Minutes" />
                      </label>
                    </div>
                    <label class="policy-hardblock-toggle">
                      <input id="member-hardblock-3p-5h" type="checkbox" checked />
                      <span data-i18n="policyFieldHardBlock">超限启用客户端硬锁提醒</span>
                    </label>
                  </div>
                  <div class="policy-bucket-card">
                    <div class="policy-bucket-card__head">
                      <span data-i18n="bucketShort3pWeekly">Claude / GPT 周限额</span>
                      <span id="sum-3p-weekly" class="pill pill--muted mono">0% / 100%</span>
                    </div>
                    <div class="policy-fields-grid">
                      <label class="field">
                        <span class="field__label" data-i18n="policyFieldBase">保底份额 (%)</span>
                        <input id="member-alloc-3p-weekly" type="number" min="0" max="100" value="25" class="input mono" aria-label="Claude/GPT Weekly Base Floor %" />
                      </label>
                      <label class="field">
                        <span class="field__label" data-i18n="policyFieldBurst">池宽裕弹性上限 (%)</span>
                        <input id="member-burst-3p-weekly" type="number" min="0" max="100" value="35" class="input mono" aria-label="Claude/GPT Weekly Elastic Burst %" />
                      </label>
                      <label class="field">
                        <span class="field__label" data-i18n="policyFieldFreezeFloor">池收紧警戒线 (≥%)</span>
                        <input id="member-freeze-3p-weekly" type="number" min="0" max="100" value="60" class="input mono" aria-label="Claude/GPT Weekly Pool Freeze Floor %" />
                      </label>
                    </div>
                    <div class="policy-tail-grid">
                      <label class="field">
                        <span class="field__label" data-i18n="policyFieldTailBurst">尾盘放宽上限 (%)</span>
                        <input id="member-tail-burst-3p-weekly" type="number" min="0" max="100" value="40" class="input mono" aria-label="Claude/GPT Weekly Tail Burst %" />
                      </label>
                      <label class="field">
                        <span class="field__label" data-i18n="policyFieldTailFloor">尾盘池余线 (&gt;%)</span>
                        <input id="member-tail-floor-3p-weekly" type="number" min="0" max="100" value="50" class="input mono" aria-label="Claude/GPT Weekly Tail Pool Floor %" />
                      </label>
                      <label class="field">
                        <span class="field__label" data-i18n="policyFieldTailMins">尾盘窗口 (分)</span>
                        <input id="member-tail-mins-3p-weekly" type="number" min="0" max="10080" value="1440" class="input mono" aria-label="Claude/GPT Weekly Tail Window Minutes" />
                      </label>
                    </div>
                    <label class="policy-hardblock-toggle">
                      <input id="member-hardblock-3p-weekly" type="checkbox" checked />
                      <span data-i18n="policyFieldHardBlock">超限启用客户端硬锁提醒</span>
                    </label>
                  </div>
                  <div class="policy-bucket-card">
                    <div class="policy-bucket-card__head">
                      <span data-i18n="bucketShortGemini5h">Gemini 5小时</span>
                      <span id="sum-gemini-5h" class="pill pill--muted mono">0% / 100%</span>
                    </div>
                    <div class="policy-fields-grid">
                      <label class="field">
                        <span class="field__label" data-i18n="policyFieldBase">保底份额 (%)</span>
                        <input id="member-alloc-gemini-5h" type="number" min="0" max="100" value="25" class="input mono" aria-label="Gemini 5h Base Floor %" />
                      </label>
                      <label class="field">
                        <span class="field__label" data-i18n="policyFieldBurst">池宽裕弹性上限 (%)</span>
                        <input id="member-burst-gemini-5h" type="number" min="0" max="100" value="35" class="input mono" aria-label="Gemini 5h Elastic Burst %" />
                      </label>
                      <label class="field">
                        <span class="field__label" data-i18n="policyFieldFreezeFloor">池收紧警戒线 (≥%)</span>
                        <input id="member-freeze-gemini-5h" type="number" min="0" max="100" value="60" class="input mono" aria-label="Gemini 5h Pool Freeze Floor %" />
                      </label>
                    </div>
                    <div class="policy-tail-grid">
                      <label class="field">
                        <span class="field__label" data-i18n="policyFieldTailBurst">尾盘放宽上限 (%)</span>
                        <input id="member-tail-burst-gemini-5h" type="number" min="0" max="100" value="40" class="input mono" aria-label="Gemini 5h Tail Burst %" />
                      </label>
                      <label class="field">
                        <span class="field__label" data-i18n="policyFieldTailFloor">尾盘池余线 (&gt;%)</span>
                        <input id="member-tail-floor-gemini-5h" type="number" min="0" max="100" value="50" class="input mono" aria-label="Gemini 5h Tail Pool Floor %" />
                      </label>
                      <label class="field">
                        <span class="field__label" data-i18n="policyFieldTailMins">尾盘窗口 (分)</span>
                        <input id="member-tail-mins-gemini-5h" type="number" min="0" max="10080" value="45" class="input mono" aria-label="Gemini 5h Tail Window Minutes" />
                      </label>
                    </div>
                    <label class="policy-hardblock-toggle">
                      <input id="member-hardblock-gemini-5h" type="checkbox" checked />
                      <span data-i18n="policyFieldHardBlock">超限启用客户端硬锁提醒</span>
                    </label>
                  </div>
                  <div class="policy-bucket-card">
                    <div class="policy-bucket-card__head">
                      <span data-i18n="bucketShortGeminiWeekly">Gemini 周限额</span>
                      <span id="sum-gemini-weekly" class="pill pill--muted mono">0% / 100%</span>
                    </div>
                    <div class="policy-fields-grid">
                      <label class="field">
                        <span class="field__label" data-i18n="policyFieldBase">保底份额 (%)</span>
                        <input id="member-alloc-gemini-weekly" type="number" min="0" max="100" value="25" class="input mono" aria-label="Gemini Weekly Base Floor %" />
                      </label>
                      <label class="field">
                        <span class="field__label" data-i18n="policyFieldBurst">池宽裕弹性上限 (%)</span>
                        <input id="member-burst-gemini-weekly" type="number" min="0" max="100" value="35" class="input mono" aria-label="Gemini Weekly Elastic Burst %" />
                      </label>
                      <label class="field">
                        <span class="field__label" data-i18n="policyFieldFreezeFloor">池收紧警戒线 (≥%)</span>
                        <input id="member-freeze-gemini-weekly" type="number" min="0" max="100" value="60" class="input mono" aria-label="Gemini Weekly Pool Freeze Floor %" />
                      </label>
                    </div>
                    <div class="policy-tail-grid">
                      <label class="field">
                        <span class="field__label" data-i18n="policyFieldTailBurst">尾盘放宽上限 (%)</span>
                        <input id="member-tail-burst-gemini-weekly" type="number" min="0" max="100" value="40" class="input mono" aria-label="Gemini Weekly Tail Burst %" />
                      </label>
                      <label class="field">
                        <span class="field__label" data-i18n="policyFieldTailFloor">尾盘池余线 (&gt;%)</span>
                        <input id="member-tail-floor-gemini-weekly" type="number" min="0" max="100" value="50" class="input mono" aria-label="Gemini Weekly Tail Pool Floor %" />
                      </label>
                      <label class="field">
                        <span class="field__label" data-i18n="policyFieldTailMins">尾盘窗口 (分)</span>
                        <input id="member-tail-mins-gemini-weekly" type="number" min="0" max="10080" value="1440" class="input mono" aria-label="Gemini Weekly Tail Window Minutes" />
                      </label>
                    </div>
                    <label class="policy-hardblock-toggle">
                      <input id="member-hardblock-gemini-weekly" type="checkbox" checked />
                      <span data-i18n="policyFieldHardBlock">超限启用客户端硬锁提醒</span>
                    </label>
                  </div>
                </div>
                <p id="policy-validation-msg" class="alert-strip is-hidden"></p>
              </div>

              <div class="btn-row btn-row--end">
                <button id="btn-save-member" type="submit" class="btn btn--primary" data-i18n="btnSaveMember">保存成员与配额策略</button>
              </div>
            </form>

            <div class="table-wrap">
              <table class="data-table data-table--responsive">
                <thead>
                  <tr>
                    <th data-i18n="thMember">成员</th>
                    <th data-i18n="thRolePolicy">权限与标签</th>
                    <th data-i18n="thPluginInstalled">插件状态</th>
                    <th data-i18n="thFloorBurst">基础份额</th>
                    <th data-i18n="thTodayUsage">当前用量</th>
                    <th id="th-quick-tune" data-i18n="thQuickTune">操作</th>
                  </tr>
                </thead>
                <tbody id="members-tbody"></tbody>
              </table>
            </div>

            <div class="table-foot">
              <svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><line x1="12" y1="16" x2="12" y2="12" /><line x1="12" y1="8" x2="12.01" y2="8" /></svg>
              <span id="seats-foot-text" data-i18n="seatsFootOwner">主号可管理席位与策略；普通成员看不到模型明细与具体使用时间。</span>
            </div>

            <div id="admin-devices-wrap" class="devices-tray">
              <div class="btn-row" id="view-access-controls">
                <button class="btn btn--ghost btn--sm" type="button" id="issue-view" data-i18n="issueView">签发只读码（15 分钟，替换旧码）</button>
                <button class="btn btn--ghost btn--sm" type="button" id="revoke-view" data-i18n="revokeView">撤销只读码</button>
                <output id="view-code" class="mono privacy-sensitive"></output>
              </div>
              <h3 class="subhead" data-i18n="devicesSubhead">已绑定设备（不记录主机名与 IP，支持远程解绑或吊销）</h3>
              <div id="devices-list" class="chip-grid"></div>
            </div>
          </section>

          <!-- 2-Column Split (5 : 7): Democratic Majority Vote & 6-Member E2EE Group Chat -->
          <section class="split-5-7" aria-label="协同决策与加密群聊" data-i18n-aria-label="collabAria">
            <!-- Democratic Majority Vote (5 cols) -->
            <article id="sec-votes" class="panel section-anchor" aria-labelledby="grants-heading">
              <div class="panel__head">
                <div class="panel__title-wrap">
                  <h2 id="grants-heading" class="panel__title" data-i18n="grantsTitle">临时提额投票</h2>
                  <p class="panel__desc" data-i18n="grantsDesc">授权成员一人一票，过半同意立即生效，支持撤回与规则设置。</p>
                </div>
                <div class="btn-row">
                  <button id="btn-toggle-voting-settings" type="button" class="btn btn--ghost btn--sm is-hidden" data-i18n="btnVotingSettings">投票规则</button>
                  <button id="btn-open-grant-form" type="button" class="btn btn--secondary btn--sm" data-i18n="btnNewGrant">+ 发起提额申请</button>
                </div>
              </div>
              <div class="panel__body">
                <!-- Admin Voting Settings Subpanel -->
                <form id="form-voting-settings" class="stack-form subpanel is-hidden">
                  <div class="inline-pair">
                    <label class="field">
                      <span class="field__label" data-i18n="votingQuorumLabel">过半计算方式</span>
                      <select id="voting-quorum-mode" class="input">
                        <option value="all" data-i18n="quorumAll">全体授权成员</option>
                        <option value="active_24h" data-i18n="quorumActive24h">近 24 小时活跃成员</option>
                        <option value="online" data-i18n="quorumOnline">当前在线成员</option>
                      </select>
                    </label>
                    <label class="field">
                      <span class="field__label" data-i18n="votingTtlLabel">默认投票超时</span>
                      <select id="voting-ttl-minutes" class="input">
                        <option value="15" data-i18n="dur15m">15 分钟</option>
                        <option value="30" selected data-i18n="dur30m">30 分钟</option>
                        <option value="60" data-i18n="dur60m">60 分钟</option>
                        <option value="120" data-i18n="dur120m">2 小时</option>
                        <option value="240" data-i18n="dur240m">4 小时</option>
                      </select>
                    </label>
                  </div>
                  <div class="btn-row btn-row--end">
                    <button type="submit" class="btn btn--primary btn--sm" data-i18n="btnSaveVotingSettings">保存投票规则</button>
                  </div>
                </form>

                <form id="form-request-grant" class="stack-form subpanel is-hidden">
                  <label class="field">
                    <span class="field__label" data-i18n="grantMemberSelectLabel">申请提额的席位</span>
                    <select id="grant-blind-id" class="input" required></select>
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
                    <span class="field__label" data-i18n="grantResetLabel">当前窗口重置时间</span>
                    <div id="grant-reset-display" class="reset-readout mono" data-i18n="untouchedFull">未使用（满额 100%）</div>
                    <details class="advanced-epoch">
                      <summary data-i18n="grantResetAdvanced">高级：手动调整时间戳</summary>
                      <input id="grant-reset-ms" type="number" class="input input--mono" required />
                    </details>
                  </div>
                  <label class="field">
                    <span class="field__label" data-i18n="grantReasonLabel">申请说明（加密发送，供投票参考）</span>
                    <input id="grant-reason-note" type="text" class="input" data-i18n-placeholder="grantReasonPlaceholder" placeholder="例如：正在收尾发版前全量回归测试" maxlength="120" />
                  </label>
                  <p id="grant-vault-locked-warn" class="alert-strip is-hidden" data-i18n="grantVaultLockedWarn">密钥箱未解锁，申请说明将不会附带，请先解锁密钥箱。</p>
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
                    <h2 id="chat-heading" class="panel__title" data-i18n="chatTitle">家庭加密群聊</h2>
                    <p class="panel__desc" data-i18n="chatDesc">家庭成员端到端加密沟通，网页与插件实时同步。</p>
                  </div>
                  <div class="btn-row">
                    <span class="pill pill--accent">
                      <svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></svg>
                      <span data-i18n="chatE2eeBadge">端到端加密</span>
                    </span>
                    <button id="btn-toggle-room-members" type="button" class="btn btn--ghost btn--sm" data-i18n="btnRoomMembers">群成员</button>
                    <button id="btn-toggle-new-room" type="button" class="btn btn--secondary btn--sm" data-i18n="btnNewChatRoom">+ 新建群聊</button>
                  </div>
                </div>

                <div class="panel__body chat-panel-body">
                  <form id="form-new-chat-room" class="stack-form subpanel is-hidden">
                    <div class="inline-pair-wide">
                      <label class="field">
                        <span class="field__label" data-i18n="chatRoomNameLabel">群聊名称</span>
                        <input id="chat-new-room-name" type="text" class="input" data-i18n-placeholder="chatRoomNamePlaceholder" placeholder="例如：今晚发版协同小群" maxlength="48" required />
                      </label>
                      <div class="field field--end">
                        <button type="submit" class="btn btn--primary" data-i18n="btnCreateChatRoom">创建群聊</button>
                      </div>
                    </div>
                    <div class="field">
                      <span class="field__label" data-i18n="chatSelectMembersLabel">选择群成员（上限 6 人）</span>
                      <div id="chat-member-checkboxes" class="chip-grid"></div>
                    </div>
                  </form>

                  <div id="chat-room-members-panel" class="subpanel is-hidden">
                    <div class="chat-room-members-head">
                      <span id="chat-room-keyver-pill" class="pill pill--muted mono">v1</span>
                      <div class="btn-row">
                        <select id="chat-add-member-select" class="input input--sm"></select>
                        <button id="btn-chat-add-member" type="button" class="btn btn--secondary btn--sm" data-i18n="btnChatAddMember">拉人进群</button>
                      </div>
                    </div>
                    <div id="chat-active-members-chips" class="chip-grid"></div>
                  </div>

                  <div id="chat-rekey-banner" class="rekey-banner is-hidden" role="alert">
                    <span id="chat-rekey-text" data-i18n="chatRekeyBannerText">群成员有变动，需由群主刷新群密钥后才能继续发言。</span>
                    <button id="btn-chat-rekey-room" type="button" class="btn btn--primary btn--sm" data-i18n="btnChatRekeyRoom">刷新群密钥</button>
                  </div>

                  <div class="chat-layout">
                    <aside class="chat-sidebar" aria-label="群聊房间" data-i18n-aria-label="chatRoomsAria">
                      <div id="chat-rooms-list" class="room-list"></div>
                    </aside>
                    <div class="chat-main">
                      <div id="chat-messages-box" class="chat-messages" aria-live="polite"></div>
                      <form id="form-chat-send" class="chat-composer" autocomplete="off">
                        <input id="chat-msg-input" type="text" class="input" data-i18n-placeholder="chatMsgPlaceholder" placeholder="输入消息（回车发送）…" maxlength="1000" />
                        <span id="chat-char-counter" class="chat-char-counter mono">0/1000</span>
                        <button id="btn-chat-share-quota" type="button" class="btn btn--ghost btn--sm" data-i18n="btnChatShareQuota">发配额卡</button>
                        <button id="btn-chat-send" type="submit" class="btn btn--primary btn--sm" data-i18n="btnChatSend">发送</button>
                      </form>
                    </div>
                  </div>
                </div>
              </article>
            </div>
          </section>

          <!-- HIGH PRIORITY: E2EE Family Lifecycle Ledger & Soft-Governance Module -->
          <section id="sec-governance" class="panel section-anchor" aria-labelledby="governance-heading">
            <div class="panel__head">
              <div class="panel__title-wrap">
                <h2 id="governance-heading" class="panel__title" data-i18n="govTitle">台账、公约与沟通助手</h2>
                <p class="panel__desc" data-i18n="govDesc">记录入组日期、冷却期、分摊续费与家庭公约，所有内容均在本地加密保存。</p>
              </div>
              <div class="btn-row">
                <button id="btn-edit-family-name" type="button" class="btn btn--ghost btn--sm is-hidden" data-i18n="btnEditFamilyName">设置家庭组名</button>
                <button id="btn-save-ledger-all" type="button" class="btn btn--primary btn--sm is-hidden" data-i18n="btnSaveLedger">保存台账</button>
              </div>
            </div>
            <div class="panel__body stack-list">
              <!-- Onboarding Pitfall Alert Card -->
              <div class="pitfall-card" role="note">
                <div class="pitfall-card__head">
                  <svg class="icon icon--warn" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" /><line x1="12" y1="9" x2="12" y2="13" /><line x1="12" y1="17" x2="12.01" y2="17" /></svg>
                  <strong data-i18n="pitfallTitle">Google One 家庭组注意事项</strong>
                </div>
                <ul class="pitfall-list">
                  <li data-i18n="pitfallRule1">同一家庭组内多个独立 AI 订阅通常不会叠加配额，入组前请确认避免重复付费。</li>
                  <li data-i18n="pitfallRule2">退出家庭组后有 12 个月冷却期，期间不能加入其他家庭组（仅可重回原组）。</li>
                  <li data-i18n="pitfallRule3">仅与信任的亲友共享，留意家庭付款方式；各人的邮件、云盘与 AI 对话彼此独立。</li>
                </ul>
              </div>

              <div class="two-col-grid">
                <!-- Left: Seat Lifecycle & Billing Ledger -->
                <div class="subpanel subpanel--flush-mb stack-list">
                  <div class="subpanel-head-row">
                    <h3 class="subhead" data-i18n="ledgerCardTitle">席位周期与分摊台账</h3>
                    <span id="ledger-status-pill" class="pill pill--muted" data-i18n="ledgerLockedPill">需解锁密钥箱</span>
                  </div>

                  <div id="ledger-billing-controls" class="inline-triple">
                    <label class="field">
                      <span class="field__label" data-i18n="ledgerCycleLabel">续费周期</span>
                      <select id="ledger-billing-cycle" class="input">
                        <option value="monthly" data-i18n="cycleMonthly">按月</option>
                        <option value="yearly" data-i18n="cycleYearly">按年</option>
                      </select>
                    </label>
                    <label class="field">
                      <span class="field__label" data-i18n="ledgerCurrencyLabel">计价币种</span>
                      <select id="ledger-default-currency" class="input mono">
                        <option value="CNY">CNY (¥)</option>
                        <option value="USD">USD ($)</option>
                      </select>
                    </label>
                    <label class="field">
                      <span class="field__label" data-i18n="ledgerRenewalDayLabel">每月续费日</span>
                      <input id="ledger-renewal-day" type="number" min="1" max="31" value="1" class="input mono" />
                    </label>
                  </div>

                  <div id="ledger-members-host" class="stack-list"></div>

                  <div id="ledger-renewal-actions" class="renewal-notify-bar is-hidden">
                    <span class="meta-note" data-i18n="renewalQuickSendLabel">一键发送温和续费提醒：</span>
                    <div class="btn-row">
                      <button type="button" class="btn btn--ghost btn--sm" data-renewal-days="7" data-i18n="btnNotifyT7">T-7 提醒</button>
                      <button type="button" class="btn btn--ghost btn--sm" data-renewal-days="3" data-i18n="btnNotifyT3">T-3 提醒</button>
                      <button type="button" class="btn btn--secondary btn--sm" data-renewal-days="1" data-i18n="btnNotifyT1">T-1 提醒</button>
                    </div>
                  </div>
                </div>

                <!-- Right: Shared Family Covenant & Soft-Diplomacy Toolkit -->
                <div class="stack-list">
                  <div class="subpanel subpanel--flush-mb stack-list">
                    <div class="subpanel-head-row">
                      <h3 class="subhead" data-i18n="covenantCardTitle">家庭共享公约</h3>
                      <div class="btn-row">
                        <span id="covenant-overage-pill" class="pill pill--ok" data-i18n="overageNeverBadge">推荐 Overages = Never</span>
                        <button id="btn-toggle-covenant-edit" type="button" class="btn btn--ghost btn--sm is-hidden" data-i18n="btnEditCovenant">编辑公约</button>
                      </div>
                    </div>
                    <ul id="covenant-rules-list" class="covenant-list"></ul>
                    <p id="covenant-notes-display" class="meta-note"></p>
                    <form id="form-covenant-edit" class="stack-form is-hidden">
                      <label class="field">
                        <span class="field__label" data-i18n="covenantRulesInputLabel">公约条款（每行一条）</span>
                        <textarea id="covenant-rules-input" class="input textarea" rows="5"></textarea>
                      </label>
                      <label class="field">
                        <span class="field__label" data-i18n="covenantOverageLabel">建议 AI Credit Overages 设置</span>
                        <select id="covenant-overage-select" class="input">
                          <option value="never" data-i18n="overageOptNever">Never（关闭付费积分超额扣费 · 推荐）</option>
                          <option value="ask" data-i18n="overageOptAsk">Ask（超额前逐次确认）</option>
                          <option value="custom" data-i18n="overageOptCustom">Custom（家庭自定义约定）</option>
                        </select>
                      </label>
                      <label class="field">
                        <span class="field__label" data-i18n="covenantQuietNoteLabel">夜间与错峰补充说明</span>
                        <input id="covenant-quiet-input" type="text" class="input" maxlength="200" />
                      </label>
                      <div class="btn-row btn-row--end">
                        <button type="submit" class="btn btn--primary btn--sm" data-i18n="btnSaveCovenant">保存公约</button>
                      </div>
                    </form>
                  </div>

                  <!-- Private-First, Group-Second Soft-Diplomacy Generator -->
                  <div class="subpanel subpanel--flush-mb stack-list">
                    <div class="subpanel-head-row">
                      <h3 class="subhead" data-i18n="diplomacyTitle">温和提醒话术</h3>
                      <span id="diplomacy-scope-pill" class="pill pill--accent" data-i18n="scopePrivateFirst">优先私信沟通</span>
                    </div>
                    <label class="field">
                      <span class="field__label" data-i18n="diplomacyScenarioLabel">选择提醒场景</span>
                      <select id="diplomacy-scenario-select" class="input">
                        <option value="personal_budget_nudge" data-i18n="scenBudgetNudge">个人配额节奏温和私信</option>
                        <option value="renewal_reminder" data-i18n="scenRenewal">共享订阅续费温和提醒</option>
                        <option value="pool_threshold_group_broadcast" data-i18n="scenPoolBroadcast">群内中性水位同步播报</option>
                        <option value="pre_removal_cooldown_warning" data-i18n="scenCooldown">席位调整前 12 个月冷却确认</option>
                        <option value="concurrency_handover" data-i18n="scenHandover">错峰排麦温和交接请求</option>
                      </select>
                    </label>
                    <textarea id="diplomacy-preview" class="input textarea" rows="3" readonly></textarea>
                    <div class="btn-row btn-row--end">
                      <button id="btn-diplomacy-copy" type="button" class="btn btn--secondary btn--sm" data-i18n="btnCopyDiplomacy">复制温和话术</button>
                      <button id="btn-diplomacy-send-chat" type="button" class="btn btn--ghost btn--sm" data-i18n="btnSendToChat">发至当前群聊</button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <!-- Zero-PII External Notifications (6 Platforms) & Browser DND -->
          <section id="sec-notify" class="two-col-grid section-anchor" aria-labelledby="notify-heading">
            <article id="admin-webhooks-card" class="panel" aria-labelledby="notify-heading">
              <div class="panel__head">
                <div class="panel__title-wrap">
                  <h2 id="notify-heading" class="panel__title" data-i18n="whTitle">外部通知推送</h2>
                  <p class="panel__desc" data-i18n="whDesc">支持 Webhook、Telegram、飞书、钉钉、企微与 Discord，离线也能收到投票和配额提醒。</p>
                </div>
                <button id="btn-toggle-wh-form" type="button" class="btn btn--secondary btn--sm is-hidden" data-i18n="btnAddWebhook">+ 添加推送渠道</button>
              </div>
              <div class="panel__body stack-list">
                <div class="privacy-note-box privacy-note-box--flush">
                  <svg class="icon-sm privacy-note-box__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /></svg>
                  <span data-i18n="whZeroPiiNote">仅推送事件类型、剩余比例与重置时间，不携带邮箱、昵称、代码或聊天内容。</span>
                </div>

                <form id="form-webhook" class="stack-form subpanel is-hidden">
                  <div class="inline-pair">
                    <label class="field">
                      <span class="field__label" data-i18n="whChannelLabel">推送渠道类型</span>
                      <select id="wh-channel-type" class="input">
                        <option value="generic" data-i18n="whChanGeneric">Generic Webhook (HTTPS JSON)</option>
                        <option value="telegram" data-i18n="whChanTelegram">Telegram Bot</option>
                        <option value="feishu" data-i18n="whChanFeishu">飞书机器人 (Feishu / Lark)</option>
                        <option value="dingtalk" data-i18n="whChanDingtalk">钉钉机器人 (DingTalk)</option>
                        <option value="wecom" data-i18n="whChanWecom">企业微信机器人 (WeCom)</option>
                        <option value="discord" data-i18n="whChanDiscord">Discord Webhook</option>
                      </select>
                    </label>
                    <label class="field">
                      <span class="field__label" data-i18n="whLabelField">渠道备注名</span>
                      <input id="wh-label" type="text" class="input" data-i18n-placeholder="whLabelPlaceholder" placeholder="例如：家庭通知群 Bot" maxlength="64" required />
                    </label>
                  </div>
                  <label class="field">
                    <span class="field__label" data-i18n="whUrlLabel">HTTPS 目标地址</span>
                    <input id="wh-target-url" type="url" class="input input--mono" data-i18n-placeholder="whUrlPlaceholder" placeholder="https://example.com/webhook 或 https://api.telegram.org/bot.../sendMessage" required spellcheck="false" />
                  </label>
                  <div class="inline-pair">
                    <label class="field">
                      <span id="wh-secret-label" class="field__label" data-i18n="whSecretLabel">签名密钥 / Telegram Chat ID（可选）</span>
                      <div class="input-action-row">
                        <input id="wh-secret-token" type="password" class="input input--mono" data-i18n-placeholder="whSecretPlaceholder" placeholder="HMAC Secret 或 Telegram 群组 chat_id" autocomplete="off" spellcheck="false" />
                        <button id="btn-toggle-wh-secret-vis" type="button" class="btn btn--ghost btn--sm" data-i18n="btnShow">显示</button>
                      </div>
                    </label>
                    <label class="field">
                      <span class="field__label" data-i18n="whCooldownLabel">防刷屏冷却 (秒, 30-86400)</span>
                      <input id="wh-cooldown-sec" type="number" min="30" max="86400" value="300" class="input mono" required />
                    </label>
                  </div>
                  <div class="field">
                    <span class="field__label" data-i18n="whEventsLabel">订阅通知事件</span>
                    <div class="chip-grid" id="wh-events-checkboxes">
                      <label class="device-chip"><input type="checkbox" class="wh-ev-cb" value="grant_created" checked /><span data-i18n="whEvGrantCreated">提额新投票</span></label>
                      <label class="device-chip"><input type="checkbox" class="wh-ev-cb" value="grant_decided" checked /><span data-i18n="whEvGrantDecided">投票结果</span></label>
                      <label class="device-chip"><input type="checkbox" class="wh-ev-cb" value="pool_threshold" checked /><span data-i18n="whEvPoolThreshold">水位阈值预警</span></label>
                      <label class="device-chip"><input type="checkbox" class="wh-ev-cb" value="reconciliation_alert" checked /><span data-i18n="whEvReconAlert">账实差额告警</span></label>
                      <label class="device-chip"><input type="checkbox" class="wh-ev-cb" value="quota_reset" checked /><span data-i18n="whEvQuotaReset">配额重置回血</span></label>
                      <label class="device-chip"><input type="checkbox" class="wh-ev-cb" value="prompt_credits_drop" checked /><span data-i18n="whEvCreditsDrop">付费积分异常下降</span></label>
                      <label class="device-chip"><input type="checkbox" class="wh-ev-cb" value="slot_queue_ready" checked /><span data-i18n="whEvSlotReady">排麦就绪提醒</span></label>
                      <label class="device-chip"><input type="checkbox" class="wh-ev-cb" value="renewal_reminder" checked /><span data-i18n="whEvRenewal">续费周期提醒</span></label>
                      <label class="device-chip"><input type="checkbox" class="wh-ev-cb" value="policy_violation" checked /><span data-i18n="whEvPolicyViolation">无权限违规告警</span></label>
                      <label class="device-chip"><input type="checkbox" class="wh-ev-cb" value="integrity_alert" checked /><span data-i18n="whEvIntegrityAlert">插件异常告警</span></label>
                      <label class="device-chip"><input type="checkbox" class="wh-ev-cb" value="forensics_alert" checked /><span data-i18n="whEvForensicsAlert">安全取证提醒</span></label>
                    </div>
                  </div>
                  <div class="btn-row btn-row--end">
                    <button id="btn-cancel-wh-edit" type="button" class="btn btn--ghost btn--sm" data-i18n="btnCancel">取消</button>
                    <button id="btn-save-webhook" type="submit" class="btn btn--primary btn--sm" data-i18n="btnSaveWebhook">保存推送渠道</button>
                  </div>
                </form>

                <div id="webhooks-list" class="stack-list"></div>
              </div>
            </article>

            <!-- Local Browser Notification & DND Quiet Hours -->
            <article id="browser-notify-card" class="panel" aria-labelledby="browser-notify-heading">
              <div class="panel__head">
                <div class="panel__title-wrap">
                  <h2 id="browser-notify-heading" class="panel__title" data-i18n="browserNotifyTitle">浏览器桌面提醒与免打扰</h2>
                  <p class="panel__desc" data-i18n="browserNotifyDesc">网页挂在后台时，温和提醒新投票、排麦到号与群聊消息。</p>
                </div>
                <span id="browser-notify-pill" class="pill pill--muted" data-i18n="notifyOffPill">未开启</span>
              </div>
              <div class="panel__body stack-list">
                <div class="list-item">
                  <span data-i18n="browserNotifySwitchDesc">允许浏览器弹出系统提醒</span>
                  <button id="btn-toggle-browser-notify" type="button" class="btn btn--secondary btn--sm" data-i18n="btnEnableBrowserNotify">开启桌面提醒</button>
                </div>
                <div class="subpanel subpanel--flush-mb stack-list">
                  <div class="subpanel-head-row">
                    <label class="device-chip">
                      <input id="dnd-enabled" type="checkbox" />
                      <span data-i18n="dndEnableLabel">启用本地免打扰时段</span>
                    </label>
                    <button id="btn-focus-mute-1h" type="button" class="btn btn--ghost btn--sm" data-i18n="btnFocusMute1h">专注静音 1 小时</button>
                  </div>
                  <div class="inline-pair">
                    <label class="field">
                      <span class="field__label" data-i18n="dndStartLabel">开始时间</span>
                      <input id="dnd-start" type="time" value="23:00" class="input mono" />
                    </label>
                    <label class="field">
                      <span class="field__label" data-i18n="dndEndLabel">结束时间</span>
                      <input id="dnd-end" type="time" value="08:00" class="input mono" />
                    </label>
                  </div>
                  <span id="dnd-status-note" class="meta-note"></span>
                </div>
              </div>
            </article>
          </section>

          <!-- Owner-Only Insights Section -->
          <div id="sec-owner" class="owner-stack section-anchor">
            <!-- Dignified Locked Notice for Family Shared Key (Member) Role -->
            <article id="owner-member-locked" class="panel owner-locked is-hidden" aria-labelledby="owner-locked-heading">
              <div class="lock-medallion" aria-hidden="true">
                <svg class="icon-lg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></svg>
              </div>
              <h2 id="owner-locked-heading" class="owner-locked__title" data-i18n="ownerLockedTitle">仅主号可查看</h2>
              <p class="owner-locked__desc" data-i18n="ownerLockedDesc">此页面包含成员模型分布、历史趋势、对账明细与版本管理，需使用主号管理员密钥解锁。</p>
              <span class="pill pill--muted" data-i18n="ownerLockedBadge">主号专属区域</span>
            </article>

            <!-- Owner-Only Charts & Model Breakdown -->
            <section id="owner-only-section" class="two-col-grid">
              <article class="panel" aria-labelledby="models-heading">
                <div class="panel__head">
                  <div class="panel__title-wrap">
                    <h2 id="models-heading" class="panel__title" data-i18n="modelsTitle">各成员模型分布</h2>
                    <p class="panel__desc" data-i18n="modelsDesc">按成员汇总各模型用量占比（不含对话内容），仅主号可见。</p>
                  </div>
                  <div class="legend-inline">
                    <span class="legend-item"><span class="swatch swatch--gem"></span><span data-i18n="poolShortGemini">Gemini 模型</span></span>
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
                    <h2 id="trends-heading" class="panel__title" data-i18n="trendsTitle">用量趋势</h2>
                    <p class="panel__desc" data-i18n="trendsDesc">按小时或按天查看家庭历史消耗变化，仅主号可见。</p>
                  </div>
                  <div class="btn-row">
                    <div id="trends-range-tabs" class="seg-tabs" role="tablist" aria-label="趋势时间范围" data-i18n-aria-label="trendsRangeAria">
                      <button type="button" class="seg-tab" role="tab" aria-selected="false" data-trends-range="24h" data-i18n="range24h">24h</button>
                      <button type="button" class="seg-tab" role="tab" aria-selected="false" data-trends-range="7d" data-i18n="range7d">7天</button>
                      <button type="button" class="seg-tab is-active" role="tab" aria-selected="true" data-trends-range="30d" data-i18n="range30d">30天</button>
                    </div>
                    <span id="trends-total-pill" class="pill pill--muted mono">$0.00 · 0 步</span>
                  </div>
                </div>
                <div class="panel__body">
                  <div id="trends-chart-host" class="svg-chart-host"></div>
                </div>
              </article>
            </section>

            <!-- Owner-Only Paginated Audited Usage Events Table (True Cursor Pagination + Filters + CSV/JSON Export) -->
            <section id="owner-events-section" class="panel" aria-labelledby="events-heading">
              <div class="panel__head">
                <div class="panel__title-wrap">
                  <h2 id="events-heading" class="panel__title" data-i18n="eventsTitle">对账明细与导出</h2>
                  <p class="panel__desc" data-i18n="eventsDesc">按成员、模型池和日期筛选同步记录，支持本地导出 CSV 或 JSON。</p>
                </div>
                <div class="btn-row">
                  <button id="btn-export-events-csv" type="button" class="btn btn--ghost btn--sm" data-i18n="btnExportCsv">导出 CSV</button>
                  <button id="btn-export-events-json" type="button" class="btn btn--ghost btn--sm" data-i18n="btnExportJson">导出 JSON</button>
                  <button id="btn-load-events" type="button" class="btn btn--secondary btn--sm" data-i18n="btnLoadEvents">查询事件明细</button>
                </div>
              </div>
              <div class="filter-bar">
                <select id="ev-filter-member" class="input input--sm" aria-label="按成员筛选" data-i18n-aria-label="evFilterMemberAria"></select>
                <select id="ev-filter-bucket" class="input input--sm" aria-label="按模型池筛选" data-i18n-aria-label="evFilterBucketAria">
                  <option value="" data-i18n="filterAllBuckets">全部模型窗口</option>
                  <option value="3p-5h" data-i18n="bucketShort3p5h">Claude / GPT 5小时</option>
                  <option value="3p-weekly" data-i18n="bucketShort3pWeekly">Claude / GPT 周限额</option>
                  <option value="gemini-5h" data-i18n="bucketShortGemini5h">Gemini 5小时</option>
                  <option value="gemini-weekly" data-i18n="bucketShortGeminiWeekly">Gemini 周限额</option>
                </select>
                <input id="ev-filter-from" type="date" class="input input--sm mono" aria-label="开始日期" data-i18n-aria-label="evFilterFromAria" />
                <input id="ev-filter-to" type="date" class="input input--sm mono" aria-label="结束日期" data-i18n-aria-label="evFilterToAria" />
              </div>
              <div class="table-wrap">
                <table class="data-table data-table--responsive">
                  <thead>
                    <tr>
                      <th data-i18n="thEvTime">发生时间（本机时区）</th>
                      <th data-i18n="thEvMember">归属成员</th>
                      <th data-i18n="thEvBucket">模型与限额窗口</th>
                      <th data-i18n="thEvTokensCost">Token / 等效消耗</th>
                      <th data-i18n="thEvDetail">详情 / 状态</th>
                    </tr>
                  </thead>
                  <tbody id="events-tbody"></tbody>
                </table>
              </div>
              <div class="pagination-bar">
                <button id="btn-events-prev" type="button" class="btn btn--ghost btn--sm" disabled data-i18n="btnPrevPage">上一页</button>
                <span id="events-page-label" class="meta-note mono">Page 1</span>
                <button id="btn-events-next" type="button" class="btn btn--ghost btn--sm" disabled data-i18n="btnNextPage">下一页</button>
              </div>
            </section>

            <!-- Owner-Only Dynamic Price Catalog & Zero-PII Admin Audit Log -->
            <section id="owner-ops-section" class="two-col-grid is-hidden">
              <!-- Dynamic Price Catalog & Calibration -->
              <article id="price-catalog-card" class="panel" aria-labelledby="price-catalog-heading">
                <div class="panel__head">
                  <div class="panel__title-wrap">
                    <h2 id="price-catalog-heading" class="panel__title" data-i18n="priceTitle">模型单价与容量校准</h2>
                    <p class="panel__desc" data-i18n="priceDesc">维护各模型参考单价，用于估算配额占比并自动校准池容量。</p>
                  </div>
                  <div class="btn-row">
                    <span id="price-catalog-version-pill" class="pill pill--muted mono">v1</span>
                    <button id="btn-sync-pricing-now" type="button" class="btn btn--ghost btn--sm" data-i18n="btnSyncPricingNow">立即同步价目</button>
                    <button id="btn-toggle-price-edit" type="button" class="btn btn--secondary btn--sm" data-i18n="btnAddPrice">+ 维护价格</button>
                  </div>
                </div>
                <div class="panel__body stack-list">
                  <span id="pricing-sync-meta" class="meta-note is-hidden"></span>
                  <div class="calib-section-intro">
                    <strong class="subhead" data-i18n="calibManagerSubhead">各配额池满池参考基准（USD · 支持手动指定或自动校准）</strong>
                    <p class="meta-note" data-i18n="calibManagerHint">默认周池 $800 / 5小时池 $200。Google AI Ultra 20x 周池实测约 $1,500–$2,100（Ultra 5x 约 $400）；手动指定后将锁定基准并立即重算实时占比，点击「恢复自动」可切回动态中位数校准。</p>
                  </div>
                  <div id="pool-calibrations-host" class="calib-manager-grid"></div>
                  <form id="form-price-entry" class="stack-form subpanel is-hidden">
                    <div class="inline-pair">
                      <label class="field">
                        <span class="field__label" data-i18n="priceModelLabel">模型名称</span>
                        <input id="price-model-pattern" type="text" class="input input--mono" placeholder="claude-opus-5-5" required />
                      </label>
                      <label class="field">
                        <span class="field__label" data-i18n="priceGroupLabel">所属配额池</span>
                        <select id="price-bucket-group" class="input">
                          <option value="3p" data-i18n="poolShort3p">Claude / GPT</option>
                          <option value="gemini" data-i18n="poolShortGemini">Gemini 模型</option>
                          <option value="argon" data-i18n="poolTitleArgon">前沿实验模型</option>
                        </select>
                      </label>
                    </div>
                    <div class="inline-quad">
                      <label class="field">
                        <span class="field__label" data-i18n="priceInLabel">输入 ($/1M)</span>
                        <input id="price-in-per-m" type="number" step="0.01" min="0" value="4" class="input mono" required />
                      </label>
                      <label class="field">
                        <span class="field__label" data-i18n="priceOutLabel">输出 ($/1M)</span>
                        <input id="price-out-per-m" type="number" step="0.01" min="0" value="20" class="input mono" required />
                      </label>
                      <label class="field">
                        <span class="field__label" data-i18n="priceCrLabel">缓存读 ($/1M)</span>
                        <input id="price-cr-per-m" type="number" step="0.01" min="0" value="0.4" class="input mono" required />
                      </label>
                      <label class="field">
                        <span class="field__label" data-i18n="priceCwLabel">缓存写 ($/1M)</span>
                        <input id="price-cw-per-m" type="number" step="0.01" min="0" value="5" class="input mono" required />
                      </label>
                    </div>
                    <div class="btn-row btn-row--end">
                      <button type="submit" class="btn btn--primary btn--sm" data-i18n="btnSavePrice">保存单价</button>
                    </div>
                  </form>
                  <div class="table-wrap table-wrap--compact">
                    <table class="data-table data-table--dense">
                      <thead>
                        <tr>
                          <th data-i18n="thPriceModel">模型</th>
                          <th data-i18n="thPriceGroup">池</th>
                          <th data-i18n="thPriceRates">入 / 出 / 缓读 ($/1M)</th>
                        </tr>
                      </thead>
                      <tbody id="price-catalog-tbody"></tbody>
                    </table>
                  </div>
                </div>
              </article>

              <!-- Zero-PII Admin Audit Log -->
              <article id="audit-log-card" class="panel" aria-labelledby="audit-log-heading">
                <div class="panel__head">
                  <div class="panel__title-wrap">
                    <h2 id="audit-log-heading" class="panel__title" data-i18n="auditTitle">管理员操作记录</h2>
                    <p class="panel__desc" data-i18n="auditDesc">记录成员变更、配额调整、设备吊销与密钥轮换等关键操作。</p>
                  </div>
                  <button id="btn-load-audit" type="button" class="btn btn--secondary btn--sm" data-i18n="btnRefreshAudit">刷新记录</button>
                </div>
                <div class="table-wrap table-wrap--compact">
                  <table class="data-table data-table--dense">
                    <thead>
                      <tr>
                        <th data-i18n="thAuditTime">时间（本机）</th>
                        <th data-i18n="thAuditAction">操作事件</th>
                        <th data-i18n="thAuditActor">执行席位</th>
                        <th data-i18n="thAuditRev">版本</th>
                      </tr>
                    </thead>
                    <tbody id="audit-tbody"></tbody>
                  </table>
                </div>
                <div class="pagination-bar">
                  <button id="btn-audit-prev" type="button" class="btn btn--ghost btn--sm" disabled data-i18n="btnPrevPage">上一页</button>
                  <span id="audit-page-label" class="meta-note mono">Page 1</span>
                  <button id="btn-audit-next" type="button" class="btn btn--ghost btn--sm" disabled data-i18n="btnNextPage">下一页</button>
                </div>
              </article>
            </section>

            <!-- Owner-Only Plugin Build Integrity Whitelist & Min Client Version Gate (v0.7.0) -->
            <article id="integrity-hashes-card" class="panel is-hidden" aria-labelledby="integrity-hashes-heading">
              <div class="panel__head">
                <div class="panel__title-wrap">
                  <h2 id="integrity-hashes-heading" class="panel__title" data-i18n="integrityWhitelistTitle">插件版本校验白名单</h2>
                  <p class="panel__desc" data-i18n="integrityWhitelistDesc">可选填入受信任的插件构建指纹（每行一条），留空表示不限制。</p>
                </div>
                <span id="integrity-hashes-count-pill" class="pill pill--muted mono">0</span>
              </div>
              <div class="panel__body">
                <form id="form-integrity-hashes" class="stack-form">
                  <label class="field">
                    <span class="field__label" data-i18n="integrityHashesInputLabel">受信任构建指纹（每行一条，最多 16 条）</span>
                    <textarea id="integrity-hashes-input" class="input input--mono textarea" rows="3" data-i18n-placeholder="integrityHashesPlaceholder" placeholder="每行粘贴一条构建指纹，留空则不限制"></textarea>
                  </label>
                  <div class="btn-row btn-row--end">
                    <button id="btn-save-integrity-hashes" type="submit" class="btn btn--primary btn--sm" data-i18n="btnSaveIntegrityHashes">保存白名单</button>
                  </div>
                </form>

                <form id="form-min-client-version" class="min-version-bar">
                  <div class="subpanel-head-row">
                    <div>
                      <h3 class="subhead" data-i18n="minVersionTitle">最低插件版本要求</h3>
                      <p class="meta-note" data-i18n="minVersionDesc">低于该版本的客户端将被提示升级后再同步，留空表示不限制。</p>
                    </div>
                    <span id="min-client-version-pill" class="pill pill--muted mono" data-i18n="minVersionUnset">未限制</span>
                  </div>
                  <div class="input-action-row">
                    <input id="min-client-version-input" type="text" class="input input--mono" data-i18n-placeholder="minVersionPlaceholder" placeholder="例如：0.7.0（留空关闭）" maxlength="32" spellcheck="false" />
                    <button id="btn-clear-min-version" type="button" class="btn btn--ghost btn--sm" data-i18n="btnClearMinVersion">清除限制</button>
                    <button id="btn-save-min-version" type="submit" class="btn btn--primary btn--sm" data-i18n="btnSaveMinVersion">保存最低版本</button>
                  </div>
                </form>
              </div>
            </article>
          </div>
        </div>

        <!-- Collapsible Zero-Knowledge E2EE Keyring & Dual-Key Provisioning / Rotation Panel -->
        <section id="sec-keyring" class="panel keyring-panel section-anchor" aria-labelledby="keyring-heading">
          <button id="btn-toggle-keyring" type="button" class="keyring-trigger" aria-expanded="false" aria-controls="keyring-body">
            <span class="keyring-trigger__left">
              <svg class="icon icon--muted" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></svg>
              <span id="keyring-heading" class="panel__title" data-i18n="keyringTitle">本地密钥箱与安全设置</span>
            </span>
            <span class="keyring-trigger__right">
              <span id="keyring-state-chip" class="pill pill--warn">未解锁</span>
              <span id="keyring-toggle-text" class="meta-note" data-i18n="btnExpand">展开</span>
              <svg class="icon-sm keyring-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9" /></svg>
            </span>
          </button>

          <div id="keyring-body" class="panel__body keyring-body is-hidden">
            <div class="keyring-intro">
              <p class="panel__desc panel__desc--flush" data-i18n="keyringDesc">自动锁定会清除本页的解密密钥，不会更换家庭共享密钥。已启用的登录密钥可重复使用，直到管理员主动更换。</p>
              <div class="btn-row">
                <label class="autolock-select-wrap">
                  <span class="meta-note" data-i18n="autoLockLabel">自动锁定</span>
                  <select id="vault-autolock-select" class="input input--sm mono">
                    <option value="15" selected>15m</option>
                    <option value="30">30m</option>
                    <option value="60">60m</option>
                  </select>
                </label>
                <button id="btn-generate-passkey" type="button" class="btn btn--ghost btn--sm is-hidden" data-i18n="btnGenPasskey">随机生成新口令</button>
                <button id="btn-copy-portable-key" type="button" class="btn btn--ghost btn--sm is-hidden" data-i18n="btnCopyPortableKey">复制单串登录密钥</button>
                <button id="btn-open-v2-keys" type="button" class="btn btn--secondary btn--sm is-hidden" data-i18n="btnSetupDualKeys">配置 / 轮换双密钥</button>
                <button id="btn-lock-vault" type="button" class="btn btn--ghost btn--sm is-hidden" data-i18n="btnLockVault">锁定并清除内存</button>
              </div>
            </div>

            <p id="key-setup-guide" class="alert-strip alert-strip--info is-hidden" data-i18n="keySetupGuide"></p>
            <form id="form-unlock-vault" class="keyring-form" autocomplete="off">
              <label class="field field--id">
                <span class="field__label" data-i18n="familyIdLabel">家庭组 ID</span>
                <input id="input-family-id" type="text" class="input input--mono" placeholder="00000000-0000-0000-0000-000000000000" spellcheck="false" />
              </label>
              <label class="field field--grow">
                <span id="vault-passkey-label" class="field__label" data-i18n="passkeyLabel">家庭共享口令</span>
                <input id="input-passkey" type="password" class="input input--mono" placeholder="agy-fam-v1-…" autocomplete="off" spellcheck="false" />
              </label>
              <div class="keyring-form__btns">
                <button id="btn-toggle-passkey-vis" type="button" class="btn btn--ghost" data-i18n="btnShow">显示</button>
                <button id="btn-unlock-vault" type="submit" class="btn btn--primary" data-i18n="btnUnlockVault">解锁密钥箱</button>
              </div>
            </form>

            <!-- Member ECDH Public Key Bar (for private room per-member key wraps) -->
            <div id="member-ecdh-bar" class="list-item is-hidden">
              <div>
                <strong data-i18n="memberEcdhTitle">私有群聊设备密钥</strong>
                <p class="meta-note" data-i18n="memberEcdhDesc">登记本机密钥后可加入私有加密群聊，成员移出后自动隔离新消息。</p>
              </div>
              <button id="btn-register-member-ecdh" type="button" class="btn btn--secondary btn--sm" data-i18n="btnRegisterMemberEcdh">生成并登记密钥</button>
            </div>

            <!-- Admin-Only Dual-Key Provisioning, Rotation, Owner Transfer & Session Revocation Panel -->
            <div id="v2-keys-setup-panel" class="subpanel is-hidden stack-list">
              <div>
                <h3 class="subhead" data-i18n="dualKeySetupTitle">双密钥配置与轮换</h3>
                <p class="panel__desc" data-i18n="dualKeySetupDesc">下面是待保存的新密钥。请先离线备份，保存成功后再单独发送家庭共享密钥。主号密钥和完整备份仅限管理员保管。</p>
              </div>
              <div class="grid-form">
                <label class="field">
                  <span class="field__label" data-i18n="dualKeyFamilyOutLabel">家庭共享密钥（发给家庭成员）</span>
                  <div class="input-action-row">
                    <input id="v2-setup-family-key" type="text" class="input input--mono" readonly />
                    <button id="btn-copy-v2-fam" type="button" class="btn btn--ghost btn--sm" data-i18n="btnCopyShort">复制</button>
                  </div>
                </label>
                <label class="field">
                  <span class="field__label" data-i18n="dualKeyOwnerOutLabel">主号管理员密钥（仅主号私存）</span>
                  <div class="input-action-row">
                    <input id="v2-setup-owner-key" type="text" class="input input--mono" readonly />
                    <button id="btn-copy-v2-own" type="button" class="btn btn--ghost btn--sm" data-i18n="btnCopyShort">复制</button>
                  </div>
                </label>
                <div class="field field--end">
                  <div class="btn-row">
                    <button id="btn-gen-dual-keys" type="button" class="btn btn--secondary" data-i18n="btnGenDualKeys">生成一对新密钥</button>
                    <button id="btn-save-dual-keys" type="button" class="btn btn--primary" data-i18n="btnSaveDualKeys">保存并生效</button>
                  </div>
                </div>
              </div>

              <div class="epoch-option-row">
                <label class="device-chip">
                  <input id="v2-rotate-epoch-cb" type="checkbox" />
                  <span data-i18n="epochRotateCheckboxLabel">启用新加密纪元（旧成员无法解密后续数据）</span>
                </label>
                <span class="meta-note" data-i18n="epochRotateHint">开启后将切换为新纪元，历史数据仍可正常查看，被移除成员无法解密之后的新内容。</span>
              </div>

              <div id="key-versions-wrap" class="stack-list is-hidden">
                <span class="field__label" data-i18n="keyVersionsTitle">密钥版本记录</span>
                <div id="key-versions-list" class="chip-grid"></div>
              </div>

              <div id="key-epochs-wrap" class="stack-list is-hidden">
                <span class="field__label" data-i18n="keyEpochsTitle">加密纪元记录</span>
                <div id="key-epochs-list" class="chip-grid"></div>
              </div>

              <div class="two-col-grid admin-sec-grid">
                <form id="form-owner-transfer" class="subpanel subpanel--flush-mb stack-form">
                  <h4 class="subhead" data-i18n="ownerTransferTitle">移交主号权限</h4>
                  <p class="meta-note" data-i18n="ownerTransferDesc">将主号身份移交给另一位已授权成员，目标成员将自动升为管理员。</p>
                  <div class="input-action-row">
                    <select id="owner-transfer-select" class="input"></select>
                    <button id="btn-owner-transfer" type="submit" class="btn btn--danger btn--sm" data-i18n="btnTransferOwner">移交主号</button>
                  </div>
                </form>

                <div class="subpanel subpanel--flush-mb stack-form">
                  <h4 class="subhead" data-i18n="sessionsRevokeTitle">注销全部网页登录</h4>
                  <p class="meta-note" data-i18n="sessionsRevokeDesc">设备丢失或成员退出时，可一键让所有已登录网页会话立即失效。</p>
                  <div class="btn-row">
                    <button id="btn-revoke-all-sessions" type="button" class="btn btn--danger btn--sm" data-i18n="btnRevokeAllSessions">注销全体网页会话</button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer class="footer">
        <span data-i18n="footerNote">agy-family-control v0.9.2 · 家庭 AI 配额协同控制台</span>
      </footer>
    </div>
  </div>

  <!-- Accessible Zero-Inline In-App Modal System (Confirm / PIN / 12m Cooldown / Mandatory Backup) -->
  <div id="app-modal-backdrop" class="modal-backdrop is-hidden" role="dialog" aria-modal="true" aria-labelledby="app-modal-title">
    <div class="modal-card" tabindex="-1">
      <div class="modal-card__head">
        <h3 id="app-modal-title" class="panel__title"></h3>
        <button id="app-modal-close" type="button" class="btn btn--ghost btn--sm" aria-label="关闭" data-i18n-aria-label="btnClose">×</button>
      </div>
      <div id="app-modal-body" class="modal-card__body stack-list"></div>
      <div id="app-modal-foot" class="modal-card__foot btn-row btn-row--end"></div>
    </div>
  </div>
</body>
</html>
`;

export const DASHBOARD_CSS = `/* ==========================================================================
   agy-family-control v0.7.0 · Direction 1: Slate Instrument (精密光学仪器)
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
  --info-ink: #7DD3FC;
  --info-bg: rgba(14, 165, 233, 0.12);
  --info-border: rgba(14, 165, 233, 0.36);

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
  --tag-violet-ink: #A5B4FC;

  /* CNC Titanium Inline SVG Emblem Tokens (Dark) */
  --logo-body-top: #323946;
  --logo-body-mid: #1D222B;
  --logo-body-bot: #11151B;
  --logo-bevel-outer: #525D70;
  --logo-bevel-inner: rgba(238, 241, 246, 0.18);
  --logo-well-top: #0B0E13;
  --logo-well-bot: #171C24;
  --logo-well-rim: rgba(255, 255, 255, 0.12);
  --logo-groove: rgba(203, 213, 225, 0.12);
  --logo-tick: rgba(203, 213, 225, 0.34);
  --logo-arc-outer-a: #2DD4BF;
  --logo-arc-outer-b: #0D9488;
  --logo-arc-inner-a: #E2E8F0;
  --logo-arc-inner-b: #94A3B8;
  --logo-hub-ring: #64748B;
  --logo-hub-top: #E2E8F0;
  --logo-hub-bot: #475569;
  --logo-hub-dot: #2DD4BF;
  --logo-screw: rgba(203, 213, 225, 0.28);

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
  --info-ink: #0369A1;
  --info-bg: rgba(2, 132, 199, 0.09);
  --info-border: rgba(2, 132, 199, 0.3);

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
  --tag-violet-ink: #4338CA;

  /* CNC Titanium Inline SVG Emblem Tokens (Light) */
  --logo-body-top: #F1F5F9;
  --logo-body-mid: #DDE3EC;
  --logo-body-bot: #C5CEDB;
  --logo-bevel-outer: #64748B;
  --logo-bevel-inner: rgba(255, 255, 255, 0.85);
  --logo-well-top: #D4DCE7;
  --logo-well-bot: #E7ECF3;
  --logo-well-rim: rgba(15, 23, 42, 0.16);
  --logo-groove: rgba(15, 23, 42, 0.14);
  --logo-tick: rgba(15, 23, 42, 0.34);
  --logo-arc-outer-a: #0D9488;
  --logo-arc-outer-b: #14B8A6;
  --logo-arc-inner-a: #334155;
  --logo-arc-inner-b: #64748B;
  --logo-hub-ring: #475569;
  --logo-hub-top: #F8FAFC;
  --logo-hub-bot: #94A3B8;
  --logo-hub-dot: #0D9488;
  --logo-screw: rgba(51, 65, 85, 0.32);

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
h3,
h4 {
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
textarea:focus-visible,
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

/* Inline CSP-Safe CNC Titanium Logo SVG */
.brand-logo-svg {
  display: block;
  flex-shrink: 0;
}

.logo-stop-body-top { stop-color: var(--logo-body-top); }
.logo-stop-body-mid { stop-color: var(--logo-body-mid); }
.logo-stop-body-bot { stop-color: var(--logo-body-bot); }
.logo-stop-well-top { stop-color: var(--logo-well-top); }
.logo-stop-well-bot { stop-color: var(--logo-well-bot); }
.logo-stop-arc-outer-a { stop-color: var(--logo-arc-outer-a); }
.logo-stop-arc-outer-b { stop-color: var(--logo-arc-outer-b); }
.logo-stop-arc-inner-a { stop-color: var(--logo-arc-inner-a); }
.logo-stop-arc-inner-b { stop-color: var(--logo-arc-inner-b); }
.logo-stop-hub-top { stop-color: var(--logo-hub-top); }
.logo-stop-hub-bot { stop-color: var(--logo-hub-bot); }

.logo-housing { stroke: var(--logo-bevel-outer); }
.logo-chamfer { stroke: var(--logo-bevel-inner); }
.logo-screw { fill: var(--logo-screw); }
.logo-well { stroke: var(--logo-well-rim); }
.logo-tick { stroke: var(--logo-tick); }
.logo-groove { stroke: var(--logo-groove); }
.logo-hub { stroke: var(--logo-hub-ring); }
.logo-hub-core { fill: var(--logo-hub-dot); }

/* Comprehensive Persistent Privacy Blur (keeps table action buttons crisp & clickable) */
#telemetry-host,
.privacy-sensitive,
.kpi-value,
.vote-reason,
.chat-room-btn__name,
#input-family-id,
#v2-setup-family-key,
#v2-setup-owner-key,
.ledger-sensitive,
.data-table td:not(:last-child),
.chat-messages,
.mono-code,
#models-breakdown-host {
  transition: filter 0.16s ease;
}

body.privacy-blur #telemetry-host,
body.privacy-blur .privacy-sensitive,
body.privacy-blur .kpi-value,
body.privacy-blur .vote-reason,
body.privacy-blur .chat-room-btn__name,
body.privacy-blur #input-family-id,
body.privacy-blur #v2-setup-family-key,
body.privacy-blur #v2-setup-owner-key,
body.privacy-blur .ledger-sensitive,
body.privacy-blur .data-table td:not(:last-child),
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
  padding: 10px 10px;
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
  height: 36px;
  padding: 0 10px 0 12px;
  border-radius: var(--r-md);
  font-size: 13.5px;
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
  top: 7px;
  bottom: 7px;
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
  position: relative;
}

.topbar-secondary {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

#guide-dialog { margin: auto; width: min(380px, 92vw); max-height: 90vh; overflow: auto; }
#guide-dialog:not([open]), #guide-alert:empty { display: none; }
#guide-dialog::backdrop { background: rgb(8 21 30 / 55%); }
#guide-dialog .btn-row { display:flex; gap:10px; justify-content:space-between; align-items:center; }
#guide-dialog .btn-row > :is(a,button):not(#close-guides) { flex:1; }
#guide-dialog .panel__desc { margin-bottom:8px; }
.topbar-more-btn {
  display: none;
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

.ws-pill {
  cursor: pointer;
  appearance: none;
  font-family: inherit;
  transition: border-color 0.14s ease, background 0.14s ease;
}

.ws-pill:hover {
  border-color: var(--border-strong);
}

/* Canvas & Section Ordering */
.canvas {
  flex: 1 1 auto;
  width: 100%;
  max-width: 1360px;
  margin: 0 auto;
  padding: 18px 24px 32px;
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
  scroll-margin-top: calc(var(--topbar-h) + 14px);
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

.panel__head--compact {
  padding: 11px 15px;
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

.panel__body--compact {
  padding: 12px 15px;
}

.subhead {
  font-size: 13.5px;
  font-weight: 600;
  color: var(--ink);
  margin: 0 0 4px;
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

.status-dot--muted { background: var(--ink-meta); }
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
  flex: 1 1 auto;
  line-height: 1.45;
}

.banner__body--row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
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
  margin: 24px auto;
  padding: 26px;
  background: var(--surface);
  border: 1px solid var(--border-medium);
  border-radius: var(--r-lg);
  box-shadow: var(--inset-machined), var(--shadow-auth);
  display: flex;
  flex-direction: column;
  gap: 15px;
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

.win-guide-strip {
  padding: 9px 11px;
  border-radius: var(--r-sm);
  background: var(--well);
  border: 1px solid var(--border);
}

/* Forms & Inputs */
.subpanel {
  background: var(--well);
  border: 1px solid var(--border);
  border-radius: var(--r-md);
  padding: 14px;
  margin-bottom: 14px;
}

.subpanel--flush-mb {
  margin-bottom: 0;
}

.subpanel--inset {
  margin: 14px 18px 0;
}

.subpanel-head-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

.stack-form {
  display: flex;
  flex-direction: column;
  gap: 11px;
}

.grid-form {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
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

.input--sm {
  min-height: 30px;
  padding: 4px 8px;
  font-size: 12.5px;
  width: auto;
}

.textarea {
  min-height: 76px;
  resize: vertical;
  line-height: 1.5;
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
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.inline-triple {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}

.inline-quad {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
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

/* Asymmetric 8:4 Master Grid (Tight right column for 1440x900 above-the-fold CTA) */
.master-grid {
  display: grid;
  grid-template-columns: minmax(0, 8fr) minmax(0, 4fr);
  gap: 16px;
  align-items: start;
}

.master-left {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}

.master-right {
  display: flex;
  flex-direction: column;
  gap: 12px;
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
  padding: 13px;
  display: flex;
  flex-direction: column;
  gap: 9px;
  min-width: 0;
}

.chamber--binding {
  border-color: var(--accent-border);
  box-shadow: inset 0 0 0 1px var(--accent-soft);
}

.chamber--unsampled {
  border-style: dashed;
  opacity: 0.88;
}

.chamber__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  flex-wrap: wrap;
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
  font-size: 30px;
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
  height: 17px;
  border-radius: 2px;
  background: var(--slot-empty);
}

.tick-seg--skeleton {
  background: repeating-linear-gradient(
    -45deg,
    var(--slot-empty),
    var(--slot-empty) 3px,
    var(--recess) 3px,
    var(--recess) 6px
  );
  opacity: 0.6;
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

.chamber__pace--overburn {
  background: var(--alert-bg);
  border-color: var(--alert-border);
  color: var(--alert-ink);
}

.chamber__pace strong {
  font-weight: 600;
}

.chamber__eta {
  font-size: 12px;
  color: var(--ink-meta);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  flex-wrap: wrap;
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

/* Strictly Separate Paid AI Credits (Prompt Credits) Guardrail Strip */
.credits-strip {
  margin-top: 14px;
  padding: 10px 13px;
  border-radius: var(--r-md);
  background: var(--well);
  border: 1px solid var(--border-medium);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}

.credits-strip--alert {
  background: var(--danger-bg);
  border-color: var(--danger-border);
}

.credits-strip__left {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.credits-strip__k {
  font-size: 13px;
  font-weight: 600;
  color: var(--ink);
}

.gauge-footnote {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-top: 12px;
  padding-top: 10px;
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
  padding: 9px 12px;
  border-radius: var(--r-sm);
  border: 1px solid var(--alert-border);
  background: var(--alert-bg);
  color: var(--alert-ink);
  font-size: 13px;
  display: flex;
  align-items: flex-start;
  gap: 8px;
  line-height: 1.45;
  margin-bottom: 10px;
}

.alert-strip--info {
  border-color: var(--info-border);
  background: var(--info-bg);
  color: var(--info-ink);
}

/* Right Column KPI Ledger (Tightened for 1440x900 viewport) */
.kpi-list {
  display: flex;
  flex-direction: column;
}

.kpi-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 15px;
  border-bottom: 1px solid var(--border);
}

.kpi-row:last-child {
  border-bottom: none;
}

.kpi-row__meta {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.kpi-label {
  font-size: 13px;
  font-weight: 500;
  color: var(--ink);
}

.kpi-hint {
  font-size: 12px;
  color: var(--ink-meta);
}

.kpi-value {
  font-size: 21px;
  font-weight: 600;
  letter-spacing: -0.025em;
  color: var(--ink);
  white-space: nowrap;
}

.kpi-value--compact {
  font-size: 16px;
}

.kpi-value--warn {
  color: var(--warn);
}

.kpi-value--danger {
  color: var(--tier-l5-ink);
}

/* Active Cooperative Lease Card & Slot Queue */
.lease-panel {
  border-left: 3px solid var(--tier-l2);
}

.lease-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.lease-card + .lease-card {
  padding-top: 10px;
  border-top: 1px solid var(--border);
}

.lease-clock-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}

.lease-clock {
  font-size: 26px;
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
  gap: 5px;
  padding-top: 8px;
  border-top: 1px solid var(--border);
}

.kv-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 12.5px;
}

.kv-row__k {
  color: var(--ink-meta);
}

.kv-row__v {
  color: var(--ink);
  font-weight: 500;
  text-align: right;
}

.slot-queue-wrap {
  padding-top: 8px;
  border-top: 1px solid var(--border);
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.slot-queue-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.slot-item {
  background: var(--well);
  border: 1px solid var(--border);
  border-radius: var(--r-sm);
  padding: 7px 9px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 12.5px;
  flex-wrap: wrap;
}

.privacy-note-box {
  margin-top: 4px;
  padding: 8px 10px;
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

.privacy-note-box--flush {
  margin-top: 0;
}

.privacy-note-box__icon {
  margin-top: 2px;
}

/* Enrollment Code & Pure SVG QR Bay */
.enroll-controls-grid {
  display: grid;
  grid-template-columns: 1fr 78px;
  gap: 8px;
}

.enroll-controls-grid__full {
  grid-column: 1 / -1;
}

.code-callout {
  padding: 10px 12px;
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
  font-size: 12px;
  word-break: break-all;
  color: var(--accent-text);
}

.enroll-join-box {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-top: 6px;
}

.qr-host {
  display: flex;
  justify-content: center;
  padding: 8px;
  background: #FFFFFF;
  border-radius: var(--r-sm);
  border: 1px solid var(--border);
}

.qr-svg {
  width: 152px;
  height: 152px;
  display: block;
}

.enroll-code-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 8px;
  background: var(--well);
  border: 1px solid var(--border);
  border-radius: var(--r-sm);
  font-size: 12px;
  flex-wrap: wrap;
}

/* Data Tables & 4-Bucket Policy Matrix */
.member-form-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.policy-4bucket-wrap {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.policy-4bucket-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.policy-bucket-card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--r-sm);
  padding: 10px;
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.policy-bucket-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  font-size: 12.5px;
  font-weight: 500;
  color: var(--ink);
}

.policy-head-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}

.policy-batch-chip {
  margin-top: 0;
  cursor: pointer;
}

.policy-fields-grid,
.policy-tail-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}

.policy-tail-grid {
  padding-top: 6px;
  border-top: 1px dashed var(--border);
}

.policy-hardblock-toggle {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--ink-2);
  cursor: pointer;
  padding-top: 2px;
}

.calib-section-intro {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.calib-manager-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.calib-bucket-card {
  background: var(--well);
  border: 1px solid var(--border);
  border-radius: var(--r-md);
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.calib-bucket-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

.calib-bucket-card__val {
  font-size: 16px;
  font-weight: 600;
  color: var(--ink);
}

.calib-input-row {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.calib-usd-input {
  width: 112px;
  min-width: 96px;
}

.table-wrap {
  overflow-x: auto;
}

.table-wrap--compact {
  max-height: 310px;
  overflow-y: auto;
}

.data-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 13.5px;
}

.data-table--dense {
  font-size: 12.5px;
}

.data-table th {
  text-align: left;
  font-size: 12px;
  font-weight: 500;
  color: var(--ink-meta);
  padding: 10px 14px;
  background: var(--well);
  border-bottom: 1px solid var(--border);
  white-space: nowrap;
}

.data-table--dense th,
.data-table--dense td {
  padding: 8px 11px;
}

.data-table td {
  padding: 11px 14px;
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
  min-width: 175px;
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
  min-width: 142px;
}

.usage-cell__bar {
  width: 120px;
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
  margin-top: 6px;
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
  flex-wrap: wrap;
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
  padding: 13px;
  display: flex;
  flex-direction: column;
  gap: 9px;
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

.chat-room-members-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 8px;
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
  gap: 3px;
  transition: border-color 0.14s ease, background 0.14s ease;
}

.chat-room-btn:hover {
  border-color: var(--border-strong);
}

.chat-room-btn--active {
  border-color: var(--accent-border);
  background: var(--accent-soft);
}

.chat-room-btn__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.chat-room-btn__name {
  font-size: 13px;
  font-weight: 600;
  color: var(--ink);
  line-height: 1.3;
  overflow: hidden;
  text-overflow: ellipsis;
}

.chat-unread-badge {
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  border-radius: 9px;
  background: var(--tier-l5);
  color: #FFFFFF;
  font-size: 11px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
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

.chat-date-divider {
  align-self: center;
  font-size: 11.5px;
  color: var(--ink-meta);
  padding: 2px 10px;
  border-radius: 10px;
  background: var(--surface);
  border: 1px solid var(--border);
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
  white-space: pre-wrap;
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
  flex-wrap: wrap;
}

.chat-composer .input {
  flex: 1 1 180px;
}

.chat-char-counter {
  font-size: 11.5px;
  color: var(--ink-meta);
  white-space: nowrap;
}

.chat-char-counter--warn {
  color: var(--tier-l4-ink);
  font-weight: 600;
}

/* E2EE Family Lifecycle Ledger, Covenant & Soft-Diplomacy */
.pitfall-card {
  padding: 12px 14px;
  border-radius: var(--r-md);
  background: var(--alert-bg);
  border: 1px solid var(--alert-border);
  color: var(--alert-ink);
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.pitfall-card__head {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13.5px;
}

.pitfall-list {
  margin: 0;
  padding-left: 18px;
  font-size: 12.5px;
  line-height: 1.55;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.covenant-list {
  margin: 0;
  padding-left: 18px;
  font-size: 13px;
  color: var(--ink);
  line-height: 1.6;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.ledger-member-card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--r-sm);
  padding: 10px 11px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.ledger-member-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

.ledger-member-card__grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}

.renewal-notify-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  padding-top: 8px;
  border-top: 1px solid var(--border);
}

/* External Zero-PII Webhooks */
.wh-card {
  background: var(--well);
  border: 1px solid var(--border);
  border-radius: var(--r-md);
  padding: 11px 13px;
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.wh-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

.wh-card__meta {
  font-size: 12px;
  color: var(--ink-meta);
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.wh-events-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

/* Filter & Pagination Bars */
.filter-bar {
  padding: 10px 16px;
  border-bottom: 1px solid var(--border);
  background: var(--well);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.pagination-bar {
  padding: 10px 16px;
  border-top: 1px solid var(--border);
  background: var(--well);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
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

/* 30-Day / 7-Day / 24-Hour Interactive Trend SVG Chart */
.svg-chart-host {
  width: 100%;
  min-height: 224px;
  background: var(--well);
  border: 1px solid var(--border);
  border-radius: var(--r-md);
  padding: 10px;
  display: flex;
  flex-direction: column;
  align-items: stretch;
  justify-content: center;
  gap: 8px;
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

.chart-dot--active {
  fill: var(--accent);
  stroke: var(--surface);
  stroke-width: 2;
}

.chart-crosshair {
  stroke: var(--accent);
  stroke-width: 1.25;
  stroke-dasharray: 3 3;
  opacity: 0.78;
  pointer-events: none;
}

.chart-bar {
  fill: var(--accent);
  opacity: 0.68;
  transition: opacity 0.12s ease;
}

.chart-bar--active {
  fill: var(--accent-hover);
  opacity: 1;
}

.chart-hit {
  fill: transparent;
  cursor: pointer;
}

.chart-hit:focus-visible {
  stroke: var(--accent);
  stroke-width: 1.5;
  outline: none;
}

.chart-popover {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  padding: 7px 11px;
  border-radius: var(--r-sm);
  background: var(--surface);
  border: 1px solid var(--border-medium);
  font-size: 12.5px;
  color: var(--ink);
}

.chart-popover__meta {
  font-size: 12px;
  color: var(--ink-meta);
}

.seg-tabs {
  display: inline-flex;
  align-items: center;
  padding: 2px;
  border-radius: var(--r-md);
  background: var(--well);
  border: 1px solid var(--border);
  gap: 2px;
}

.seg-tab {
  appearance: none;
  border: none;
  background: transparent;
  color: var(--ink-2);
  font-size: 12px;
  font-weight: 500;
  padding: 4px 9px;
  border-radius: var(--r-sm);
  cursor: pointer;
  transition: background 0.14s ease, color 0.14s ease;
}

.seg-tab:hover {
  color: var(--ink);
}

.seg-tab.is-active {
  background: var(--surface);
  color: var(--accent-text);
  font-weight: 600;
  box-shadow: var(--shadow-card);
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

.autolock-select-wrap {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.admin-sec-grid {
  padding-top: 10px;
  border-top: 1px solid var(--border);
}

.empty-hint {
  color: var(--ink-meta);
  font-size: 13.5px;
  padding: 12px 4px;
}

.footer {
  padding: 14px 24px 24px;
  border-top: 1px solid var(--border);
  color: var(--ink-meta);
  font-size: 12px;
  text-align: center;
}

/* Accessible Zero-Inline In-App Modal System */
.modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 90;
  background: rgba(6, 8, 12, 0.72);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
}

.modal-card {
  width: 100%;
  max-width: 520px;
  max-height: 90vh;
  overflow-y: auto;
  background: var(--surface);
  border: 1px solid var(--border-strong);
  border-radius: var(--r-lg);
  box-shadow: var(--inset-machined), var(--shadow-auth);
  display: flex;
  flex-direction: column;
}

.modal-card__head {
  padding: 14px 18px;
  border-bottom: 1px solid var(--border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.modal-card__body {
  padding: 16px 18px;
  font-size: 13.5px;
  color: var(--ink);
  line-height: 1.5;
}

.modal-card__foot {
  padding: 12px 18px;
  border-top: 1px solid var(--border);
  background: var(--well);
}

.modal-warning-box {
  padding: 11px 13px;
  border-radius: var(--r-md);
  background: var(--danger-bg);
  border: 1px solid var(--danger-border);
  color: var(--danger);
  font-size: 13px;
  line-height: 1.55;
}

.modal-check-row {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  font-size: 13px;
  color: var(--ink);
  cursor: pointer;
}

.backup-key-row {
  background: var(--recess);
  border: 1px solid var(--border-medium);
  border-radius: var(--r-sm);
  padding: 9px 11px;
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.pin-preview-code {
  font-size: 26px;
  font-weight: 700;
  letter-spacing: 0.28em;
  color: var(--accent-text);
  text-align: center;
  padding: 8px 12px;
  border-radius: var(--r-md);
  background: var(--recess);
  border: 1px solid var(--accent-border);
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
    position: sticky;
    top: 0;
    left: auto;
    bottom: auto;
    width: 100%;
    z-index: 35;
    border-right: none;
    border-bottom: 1px solid var(--border);
    overflow-y: visible;
    background: var(--rail);
  }

  .rail-top {
    display: flex;
    flex-direction: column;
  }

  .rail-brand {
    height: auto;
    padding: 8px 14px;
  }

  .rail-brand__sub {
    display: none;
  }

  .rail-view-switch {
    padding: 0 12px 6px;
  }

  .rail-group-label {
    display: none;
  }

  .rail-nav {
    flex-direction: row;
    overflow-x: auto;
    padding: 6px 12px;
    gap: 4px;
  }

  .rail-nav__link {
    height: 32px;
    padding: 0 10px;
    font-size: 13px;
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
    padding: 6px 14px;
    flex-wrap: wrap;
  }

  .rail-policy {
    display: none;
  }

  .rail-vault-btn {
    width: auto;
  }

  .app-main {
    margin-left: 0;
    min-height: auto;
  }

  .telemetry-bar {
    position: static;
    padding: 8px 16px;
  }

  .telemetry-bar .v-sep {
    display: none;
  }

  .section-anchor {
    scroll-margin-top: 108px;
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
  .inline-triple,
  .inline-quad,
  .policy-4bucket-grid,
  .policy-fields-grid,
  .policy-tail-grid,
  .calib-manager-grid,
  .ledger-member-card__grid,
  .chat-layout {
    grid-template-columns: 1fr;
  }

  .auth-tabs {
    grid-template-columns: 1fr;
  }

  .topbar-more-btn {
    display: inline-flex;
  }

  .topbar-secondary {
    display: none;
    position: absolute;
    right: 0;
    top: calc(100% + 6px);
    z-index: 40;
    flex-direction: column;
    align-items: stretch;
    min-width: 184px;
    padding: 8px;
    border-radius: var(--r-md);
    background: var(--surface);
    border: 1px solid var(--border-strong);
    box-shadow: var(--shadow-auth);
  }

  .topbar-secondary.is-open {
    display: flex;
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

  /* Responsive Stacked Card Tables on Mobile (<=720px) */
  .data-table--responsive thead {
    display: none;
  }

  .data-table--responsive,
  .data-table--responsive tbody,
  .data-table--responsive tr,
  .data-table--responsive td {
    display: block;
    width: 100%;
  }

  .data-table--responsive tr {
    padding: 10px 14px;
    border-bottom: 1px solid var(--border-medium);
    background: var(--surface);
  }

  .data-table--responsive td {
    padding: 5px 0;
    border-bottom: none;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    flex-wrap: wrap;
  }

  .data-table--responsive td::before {
    content: attr(data-label);
    font-size: 11.5px;
    font-weight: 500;
    color: var(--ink-meta);
    flex-shrink: 0;
  }

  .data-table--responsive td.member-detail-cell {
    display: block;
    padding: 0;
  }

  .data-table--responsive td.member-detail-cell::before {
    display: none;
  }
}

/* v0.7.0 Roster Permissions, Masked Email, Custom Tags, Integrity, Drill-Down, IA & Forensics */
.seat-user__email {
  display: block;
  font-size: 11.5px;
  color: var(--ink-2);
  margin-top: 1px;
}

.perm-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 5px;
}

.perm-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 7px;
  border-radius: 999px;
  font-size: 11px;
  line-height: 1.3;
  border: 1px solid var(--border);
  white-space: nowrap;
}

.perm-badge--yes {
  background: rgba(16, 185, 129, 0.12);
  border-color: rgba(16, 185, 129, 0.35);
  color: var(--tier-l1-ink);
}

.perm-badge--no {
  background: rgba(148, 163, 184, 0.08);
  border-color: var(--border);
  color: var(--ink-meta);
}

.perm-badge--no-strong {
  background: rgba(239, 68, 68, 0.11);
  border-color: rgba(239, 68, 68, 0.34);
  color: var(--tier-l5-ink);
}

.tag-chip {
  display: inline-flex;
  align-items: center;
  padding: 1px 7px;
  border-radius: 999px;
  font-size: 11px;
  line-height: 1.4;
  border: 1px solid transparent;
}

.tag-chip--0 {
  background: rgba(45, 212, 191, 0.13);
  border-color: rgba(45, 212, 191, 0.32);
  color: var(--accent-text);
}

.tag-chip--1 {
  background: rgba(14, 165, 233, 0.13);
  border-color: rgba(14, 165, 233, 0.32);
  color: var(--tier-l2-ink);
}

.tag-chip--2 {
  background: rgba(129, 140, 248, 0.14);
  border-color: rgba(129, 140, 248, 0.34);
  color: var(--tag-violet-ink);
}

.tag-chip--3 {
  background: rgba(234, 179, 8, 0.13);
  border-color: rgba(234, 179, 8, 0.32);
  color: var(--tier-l3-ink);
}

.integrity-col {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
}

.violation-item {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 10px 12px;
  border-radius: var(--r-md);
  border: 1px solid var(--border);
  background: var(--recess);
}

.violation-item--admin {
  border-color: rgba(239, 68, 68, 0.45);
  border-left-width: 3px;
  border-left-color: var(--tier-l5-ink);
}

.violation-item__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

.violation-item__meta {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 12px;
  color: var(--ink-meta);
}

.recon-analysis-strip {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 10px 12px;
  border-radius: var(--r-md);
  border: 1px solid var(--border);
  font-size: 12.5px;
  line-height: 1.5;
}

.recon-analysis-strip--info {
  background: rgba(14, 165, 233, 0.08);
  border-color: rgba(14, 165, 233, 0.28);
  color: var(--ink);
}

.recon-analysis-strip--warn {
  background: rgba(249, 115, 22, 0.1);
  border-color: rgba(249, 115, 22, 0.35);
  color: var(--ink);
}

.recon-analysis-strip--danger {
  background: rgba(239, 68, 68, 0.11);
  border-color: rgba(239, 68, 68, 0.4);
  color: var(--ink);
}

/* Rail IA Grouping & View Scope Switcher */
.rail-view-switch {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 4px;
  padding: 10px 10px 2px;
}

.rail-view-btn {
  appearance: none;
  border: 1px solid var(--border);
  background: var(--well);
  color: var(--ink-2);
  border-radius: var(--r-sm);
  font-size: 11.5px;
  font-weight: 500;
  padding: 4px 6px;
  cursor: pointer;
  transition: background 0.14s ease, color 0.14s ease, border-color 0.14s ease;
}

.rail-view-btn:hover {
  color: var(--ink);
  border-color: var(--border-medium);
}

.rail-view-btn.is-active {
  background: var(--accent-soft);
  border-color: var(--accent-border);
  color: var(--accent-text);
  font-weight: 600;
}

.rail-group-label {
  padding: 10px 10px 4px;
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--ink-meta);
}

.view-hidden {
  display: none !important;
}

.split-5-7.split-single {
  grid-template-columns: 1fr;
}

/* First-Time Unbootstrapped 3-Step Guide Banner */
.bootstrap-guide {
  padding: 13px 15px;
  border-radius: var(--r-md);
  background: var(--accent-soft);
  border: 1px solid var(--accent-border);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.bootstrap-guide__title {
  font-size: 13.5px;
  font-weight: 600;
  color: var(--accent-text);
}

.bootstrap-guide__sub {
  font-size: 12.5px;
  color: var(--ink-2);
  line-height: 1.45;
}

.bootstrap-steps {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.bootstrap-steps li {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  font-size: 12.5px;
  color: var(--ink);
  line-height: 1.45;
}

.bootstrap-step__num {
  width: 19px;
  height: 19px;
  border-radius: 50%;
  background: var(--accent);
  color: var(--ink-on-accent);
  font-size: 11px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  margin-top: 1px;
}

/* Member Row Click-to-Expand & 3-Column Drill-Down Drawer */
.seat-row-expandable {
  transition: background 0.12s ease;
}

.seat-row-expandable:hover,
.seat-row-expandable.is-expanded {
  background: var(--well);
}

.seat-expand-btn {
  appearance: none;
  border: 1px solid var(--border);
  background: var(--well);
  color: var(--ink-2);
  width: 24px;
  height: 24px;
  border-radius: var(--r-sm);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  flex-shrink: 0;
  transition: transform 0.14s ease, border-color 0.14s ease, color 0.14s ease;
}

.seat-expand-btn:hover {
  border-color: var(--accent-border);
  color: var(--accent-text);
}

.seat-expand-btn[aria-expanded="true"] svg {
  transform: rotate(90deg);
}

.seat-expand-btn svg {
  transition: transform 0.14s ease;
}

.bucket-origin-tag {
  display: inline-flex;
  align-items: center;
  padding: 1px 6px;
  border-radius: var(--r-sm);
  background: var(--well);
  border: 1px solid var(--border);
  font-size: 11px;
  color: var(--ink-meta);
  white-space: nowrap;
}

.member-detail-row td.member-detail-cell {
  padding: 0;
  background: var(--recess);
  border-bottom: 1px solid var(--border-medium);
}

.member-detail-panel {
  padding: 14px 16px;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}

@media (max-width: 1080px) {
  .member-detail-panel {
    grid-template-columns: 1fr;
  }
}

.detail-col {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--r-md);
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 9px;
  min-width: 0;
}

.detail-col__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

.detail-bucket-item {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 7px 9px;
  border-radius: var(--r-sm);
  background: var(--well);
  border: 1px solid var(--border);
}

.detail-bucket-item__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  font-size: 12px;
}

.detail-mini-svg {
  width: 100%;
  height: auto;
  display: block;
}

.version-recovery-card {
  padding: 8px 10px;
  border-radius: var(--r-sm);
  background: var(--warn-bg);
  border: 1px solid var(--warn-border);
  color: var(--warn);
  font-size: 12px;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.forensics-summary-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 8px;
  margin-bottom: 10px;
}

.forensics-metric-card {
  padding: 8px 10px;
  border-radius: var(--r-sm);
  background: var(--recess);
  border: 1px solid var(--border);
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.forensics-metric-card--alert {
  border-color: var(--danger-border);
  background: var(--danger-bg);
}

.forensics-metric-card__k {
  font-size: 11px;
  color: var(--ink-meta);
}

.forensics-metric-card__v {
  font-size: 14px;
  font-weight: 600;
  color: var(--ink);
}

.rekey-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  padding: 9px 12px;
  border-radius: var(--r-md);
  background: var(--warn-bg);
  border: 1px solid var(--warn-border);
  color: var(--warn);
  font-size: 12.5px;
}

.min-version-bar {
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid var(--border);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.epoch-option-row {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 9px 11px;
  border-radius: var(--r-sm);
  background: var(--well);
  border: 1px solid var(--border);
  font-size: 12.5px;
  color: var(--ink-2);
}

/* v0.8.2 Seat Allocation, Sync Verification, Node Refresh & Historical Adjustment */
.policy-v082-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 12px;
  border-radius: var(--r-md);
  background: var(--well);
  border: 1px solid var(--border);
}

.policy-v082-bar__field {
  min-width: 220px;
  flex: 1 1 240px;
}

.policy-mode-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 8px;
}

.policy-mode-select {
  max-width: 190px;
}

.policy-ppm-readout {
  font-size: 11px;
  color: var(--ink-meta);
}

.policy-preview-summary {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 10px;
}

.policy-preview-warns {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-bottom: 10px;
}

.policy-preview-warn {
  padding: 8px 10px;
  border-radius: var(--r-sm);
  background: var(--warn-bg);
  border: 1px solid var(--warn-border);
  color: var(--warn);
  font-size: 12px;
}

.policy-preview-warn--danger {
  background: var(--danger-bg);
  border-color: var(--danger-border);
  color: var(--danger);
}

.policy-preview-table-wrap {
  max-height: 300px;
  overflow: auto;
  border: 1px solid var(--border);
  border-radius: var(--r-sm);
}

.policy-confirm-check {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin-top: 10px;
  padding: 8px 10px;
  border-radius: var(--r-sm);
  background: var(--warn-bg);
  border: 1px solid var(--warn-border);
  color: var(--warn);
  font-size: 12px;
}

.enroll-seat-hint {
  padding: 9px 11px;
  border-radius: var(--r-sm);
  background: var(--well);
  border: 1px solid var(--border);
  font-size: 12px;
  color: var(--ink-2);
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.pool-verif-meta {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 7px 9px;
  border-radius: var(--r-sm);
  background: var(--recess);
  border: 1px solid var(--border);
  font-size: 11.5px;
  color: var(--ink-meta);
}

.pool-verif-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.pricing-valuation-note {
  padding: 8px 10px;
  border-radius: var(--r-sm);
  background: var(--info-bg);
  border: 1px solid var(--info-border);
  color: var(--info-ink);
  font-size: 12px;
}

.price-rate-cell {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.device-chip--retired {
  opacity: 0.72;
  border-style: dashed;
}

.device-refresh-status {
  font-size: 11.5px;
}

.adj-summary-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
  gap: 8px;
  margin: 10px 0;
}

.adj-metric-card {
  padding: 8px 10px;
  border-radius: var(--r-sm);
  background: var(--recess);
  border: 1px solid var(--border);
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.adj-metric-card__k {
  font-size: 11px;
  color: var(--ink-meta);
}

.adj-metric-card__v {
  font-size: 13px;
  font-weight: 600;
  color: var(--ink);
}

.adj-reval-note {
  padding: 8px 10px;
  border-radius: var(--r-sm);
  background: var(--info-bg);
  border: 1px solid var(--info-border);
  color: var(--info-ink);
  font-size: 12px;
  margin-bottom: 10px;
}

/* Reduced Motion Accessibility */
@media (prefers-reduced-motion: reduce) {
  html {
    scroll-behavior: auto;
  }

  *,
  *::before,
  *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
  }
}
${dialStyle}
${consoleStyle}
${comparisonStyle}
`;

export const DASHBOARD_JS = `${tideClient}
// ============================================================================
// agy-family-control v0.7.0 Zero-Knowledge Browser SPA (/app.js)
// Cloud & Tide · 云海星衡
// Bilingual (zh-CN Default + Instant 中文 / EN Switch)
// Dual-Key WebCrypto (Family Key + Owner Master Key + ECDH P-256 + Key Epochs)
// 6-Tier Quota Alerts · Anti-Carpool Reconciliation · Zero-PII Forensics
// 6-Member E2EE Chat + Room Rekey · Member Drill-Down · Touch SVG Charts
// Zero-PII Webhooks (6 Platforms) · Slot Queue · Live ETag Price Catalog
// Strict CSP: zero external requests, zero inline styles/scripts, zero DOM HTML sinks
// ============================================================================

const enc = new TextEncoder();
const dec = new TextDecoder();

const LOCALE_STORAGE_KEY = "agy_fc_locale";
const THEME_STORAGE_KEY = "agy_fc_theme";
const VIEW_MODE_STORAGE_KEY = "agy_fc_view_mode";
const PRIVACY_BLUR_STORAGE_KEY = "agy_fc_privacy_blur";
const ANON_VIEW_STORAGE_KEY = "agy_fc_anon_view";
const AUTOLOCK_MIN_STORAGE_KEY = "agy_fc_autolock_min";
const DND_STORAGE_KEY = "agy_fc_dnd_prefs";
const BROWSER_NOTIFY_STORAGE_KEY = "agy_fc_browser_notify";
const ENROLL_API_HOST_STORAGE_KEY = "agy_fc_enroll_api_host";
const FAMILY_LOCAL_ALIASES_KEY = "agy_fc_site_admin_family_aliases";
const ADMIN_TOKEN_SESSION_KEY = "agy_fc_admin_token";
const MEMBER_SESSION_KEY = "agy_fc_member_session";
const HANDOFF_STASH_SESSION_KEY = "agy_fc_pending_handoff";

const TICK_COUNT = 28;
const EN_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MEMBER_PALETTE = ["#1f8f82", "#2d6ea3", "#c98b32", "#755fa8", "#c85a3a", "#2b879e"];
const LEASE_TOTAL_SEC = 180;
const CHAT_MAX_CHARS = 1000;
const CANONICAL_4_BUCKETS = ["3p-5h", "3p-weekly", "gemini-5h", "gemini-weekly"];

export const QUOTA_ALERT_TIERS = [
  { id: "L1", maxExclusivePct: 50, colorHex: "#10B981", zh: "L1 充裕", en: "L1 Plenty" },
  { id: "L2", maxExclusivePct: 70, colorHex: "#0EA5E9", zh: "L2 正常", en: "L2 Normal" },
  { id: "L3", maxExclusivePct: 85, colorHex: "#EAB308", zh: "L3 注意", en: "L3 Notice" },
  { id: "L4", maxExclusivePct: 95, colorHex: "#F97316", zh: "L4 预警", en: "L4 Warning" },
  { id: "L5", maxExclusivePct: 100, colorHex: "#EF4444", zh: "L5 危急", en: "L5 Critical" },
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
// Strictly zero raw canonical bucket IDs and zero UI emoji chrome.
// ============================================================================
export const I18N = {
  "zh-CN": {
    docTitle: "家庭配额与护栏中心 · 零知识管理控制台",
    brandTitle: "家庭配额控制",
    brandSubtitle: "精密配额仪表台",
    logoAria: "家庭配额控制徽标",
    navAria: "主导航",
    navSectionsAria: "控制台分区",
    viewModeAria: "控制台视图模式",
    viewModeFocused: "聚焦视图",
    viewModeAll: "全页视图",
    navGroupDaily: "日常监测与协同",
    navGroupAdmin: "治理与管理设置",
    collabAria: "协同决策与加密群聊",
    chatRoomsAria: "群聊房间",
    tideMotion: "星轨动效", tideTrend: "用量趋势", tideWeek: "近 7 天", tideMonth: "近 30 天", tideMembers: "家庭成员", tideAll: "查看全部 →",
    navOverview: "总览",
    navSeats: "成员",
    navVotes: "投票",
    navChat: "群聊",
    navGovernance: "公约",
    navNotify: "通知",
    navOwner: "洞察",
    navKeyring: "密钥箱",
    railPolicyLine1: "不含 Flow 积分",
    railPolicyLine2: "仅护栏提醒 · 不自动降档",

    modeConnecting: "连接中…",
    modeDemo: "离线演示模式",
    modeNeedAdminToken: "需输入加密密钥解锁",
    modeNeedBootstrapToken: "待初始化 · 请输入部署令牌",
    modeNeedBootstrap: "待首次初始化",
    modeAdminTokenOk: "管理员令牌已验证",
    modeOwnerKeyOk: "主号管理员已解锁",
    modeFamilyKeyOk: "家庭共享密钥 · 成员视图",
    modeCfAccessOk: "Cloudflare Access 已验证",
    wsConnecting: "实时连接中…",
    wsConnected: "实时已连接",
    wsDisconnected: "实时已断开 · 点击重连",
    wsReconnectingPrefix: "实时重连中 (",
    wsReconnectingSuffix: "s)…",
    wsReconnectTitle: "点击重新连接实时推送",
    lastUpdatedPrefix: "同步于 ",
    vaultLocked: "密钥箱未解锁",
    vaultUnlocked: "密钥箱已解锁",
    keyringChipLocked: "未解锁",
    keyringChipUnlocked: "已解锁",
    btnExpand: "展开",
    btnCollapse: "收起",
    btnCopyStatusCard: "复制状态卡",
    btnCopyStatusCardTitle: "复制脱敏配额摘要，可直接发到聊天群",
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
    guideTitle: "使用教程", guideAdmin: "管理员完整版 · PDF", guideMember: "成员使用指南 · PDF",
    guideClose: "关闭", guideLogin: "登录后将打开与你的权限对应的使用教程。",
    guideError: "无法下载，请确认管理员登录状态及服务器上的教程文件。",
    btnMoreMenu: "更多",
    btnShow: "显示",
    btnHide: "隐藏",
    btnClose: "关闭",
    btnCancel: "取消",
    btnConfirm: "确认执行",
    btnCopyShort: "复制",
    btnExtendVault15m: "延长 15 分钟",
    vaultAutoLockWarnPrefix: "本地密钥箱将在 ",
    vaultAutoLockWarnSuffix: " 秒后自动锁定并清零内存密钥。",

    adminAuthTitle: "解锁家庭控制台",
    adminAuthSub: "支持家庭共享密钥、主号密钥或部署令牌",
    adminAuthDesc: "密钥仅在当前浏览器本地解密，不会上传服务器。成员可查看整体配额与投票，主号可查看完整统计与管理设置。",
    handoffPendingHint: "检测到免密认领链接，输入家庭共享密钥后将自动绑定您的席位。",
    authBootGuideTitle: "首次部署 · 3 步开启家庭中心",
    authBootGuideSub: "尚未创建家庭组，请先使用部署管理员令牌初始化：",
    authBootStep1: "粘贴部署时生成的管理员令牌，点击「解锁控制台」。",
    authBootStep2: "填写初始信息并备份建组口令，再到密钥箱生成、备份并保存网页登录双密钥。",
    authBootStep3: "生成设备加入串，在本地插件「绑定与安全」中粘贴即可入组。",
    kdfLabelAlgo: "本地解密",
    kdfLabelCipher: "端到端加密",
    authDemoHint: "想先体验完整界面与交互？",
    btnOpenDemo: "打开离线演示",
    winClientGuide: "插件安装：Windows 运行 install-from-release.ps1（或 install.ps1），macOS / Linux 运行 scripts/install.sh。",
    tabAuthFamily: "家庭共享密钥",
    tabAuthOwner: "主号管理员密钥",
    tabAuthToken: "部署管理员令牌",
    familyKeyLoginLabel: "家庭共享密钥",
    familyKeyLoginPlaceholder: "输入 agy-fam-v2-… / agy-own-v3-…（单串自动识别家庭）",
    btnUnlockFamilyView: "进入成员视图",
    ownerKeyLoginLabel: "主号管理员密钥",
    ownerKeyLoginPlaceholder: "输入 agy-own-v3-… / agy-own-v2-… 主号管理员密钥",
    btnUnlockOwnerView: "进入主号视图",
    adminTokenLabel: "部署管理员令牌",
    adminTokenPlaceholder: "粘贴部署管理员令牌…",
    btnUnlockDashboard: "解锁控制台",
    btnDerivingKey: "正在本地解密验证…",

    driftTitle: "未归因用量提醒：",
    driftDesc: "官方已用额度明显高于已装插件成员的回传总和，可能有未装插件的成员或设备正在使用。",

    keyringTitle: "本地密钥箱与安全设置",
    keyringDesc: "自动锁定会清除本页的解密密钥，不会更换家庭共享密钥。已启用的登录密钥可重复使用，直到管理员主动更换。",
    autoLockLabel: "自动锁定",
    btnGenPasskey: "随机生成新口令",
    btnSetupDualKeys: "配置 / 轮换双密钥",
    btnLockVault: "锁定并清除内存",
    issueView:"签发只读码（15 分钟，替换旧码）", revokeView:"撤销只读码",
    otherFamilyTitle:"查看其他家庭用量（只读）", otherFamilyHelp:"可临时授权查看同一站点下的其他家庭（仅只读，关闭即清除）。", otherFamilyAdd:"授权查看",
    familyIdLabel: "家庭组 ID",
    passkeyLabel: "家庭共享口令",
    btnUnlockVault: "解锁密钥箱",
    memberEcdhTitle: "私有群聊设备密钥",
    memberEcdhDesc: "登记本机密钥后可加入私有加密群聊，成员移出后自动隔离新消息。",
    btnRegisterMemberEcdh: "生成并登记密钥",
    memberEcdhRegistered: "已登记本机密钥",
    dualKeySetupTitle: "双密钥配置与轮换",
    dualKeySetupDesc: "下面是待保存的新密钥。请先离线备份，保存成功后再单独发送家庭共享密钥。主号密钥和完整备份仅限管理员保管。",
    dualKeyFamilyOutLabel: "家庭共享密钥（发给家庭成员）",
    dualKeyOwnerOutLabel: "主号管理员密钥（仅主号私存）",
    btnGenDualKeys: "生成一对新密钥",
    btnSaveDualKeys: "保存并生效",
    keyVersionsTitle: "密钥版本记录",
    epochRotateCheckboxLabel: "启用新加密纪元（旧成员无法解密后续数据）",
    epochRotateHint: "开启后将切换为新纪元，历史数据仍可正常查看，被移除成员无法解密之后的新内容。",
    keyEpochsTitle: "加密纪元记录",
    ownerTransferTitle: "移交主号权限",
    ownerTransferDesc: "将主号身份移交给另一位已授权成员，目标成员将自动升为管理员。",
    btnTransferOwner: "移交主号",
    sessionsRevokeTitle: "注销全部网页登录",
    sessionsRevokeDesc: "设备丢失或成员退出时，可一键让所有已登录网页会话立即失效。",
    btnRevokeAllSessions: "注销全体网页会话",

    bootTitle: "初始化家庭中心",
    bootDesc: "尚未创建家庭组，填写主号信息即可开始使用。",
    bootEmailLabel: "您的 Antigravity 账号邮箱（仅本地匿名处理，不上传原文）",
    bootNickLabel: "管理员昵称",
    bootNickPlaceholder: "管理员（主账号）",
    bootFamilyNameLabel: "家庭组名称（可选）",
    bootFamilyNamePlaceholder: "例如：家庭 AI 共享中心",
    bootPrivacyLabel: "隐私模式",
    bootPrivacyStrict: "全端到端加密（推荐）",
    bootPrivacyStd: "标准模式（暂未开放）",
    bootAdminAntigravityFieldLabel: "管理员本人 Antigravity 权限",
    bootAdminAntigravityLabel: "管理员本人开通 Antigravity AI 权限",
    btnBootstrap: "初始化家庭中心",

    kpiTodayCost: "选中窗口已用",
    kpiTodaySteps: "插件回传 / 未归因",
    kpiReconHint: "与官方总消耗实时比对",
    kpiMembersCount: "授权席位 / 已安装",
    kpiSeatsHintAllOk: "所有授权席位均已装载插件",
    kpiSeatsHintMissingSuffix: " 位授权席位尚未装载插件",
    kpiPendingGrants: "待表决提额",
    kpiGrantsHint: "授权成员过半同意生效",
    kpiGrantsHintQuorumPrefix: "需过半同意（",
    kpiGrantsHintQuorumSuffix: " 票）",

    poolTitleGemini: "Gemini",
    poolSubGemini: "Gemini Pro 与 Flash 共享",
    poolTitle3p: "Claude / GPT",
    poolSub3p: "Claude、GPT 等第三方模型共享",
    poolTitleArgon: "前沿实验模型",
    poolSubArgon: "前沿实验模型独立配额池",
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

    bucketsTitle: "模型配额",
    bucketsDesc: "按 5 小时和每周窗口分别统计，不含 Flow 积分。",
    calibPendingPill: "池容量校准中",
    calibReadyPill: "池容量已校准",
    policyRevPrefix: "策略版本 #",
    geminiFallbackTip: "Claude / GPT 余量偏紧，Gemini 池余量充裕，日常任务可手动切至 Gemini（仅建议，不自动切换）。",
    promptCreditsTitle: "付费 AI Credits（与套餐配额分开统计）",
    promptCreditsStandby: "等待桌面端同步 · 建议在账号设置中保持 AI Credit Overages = Never",
    promptCreditsGuardOk: "防扣硬锁就绪",
    promptCreditsGuardActive: "1% 防误扣硬锁已激活",
    promptCreditsDropAlert: "检测到付费积分异常下降",
    promptCreditsRemPrefix: "可用付费积分：",
    remainUnit: "剩余",
    usedPrefix: "已用 ",
    unsampledPct: "--%",
    unsampledBadge: "待采样",
    unsampledFoot: "尚无客户端上报此窗口采样",
    bindingConstraintTag: "余量最低",
    creditHardLockReadyTag: "1% 付费积分防误扣硬锁就绪",
    creditHardLockActiveTag: "付费积分防误扣硬锁生效中",
    dailyPaceLabel: "日均建议可用",
    weeklyOverburnLabel: "周限额燃速偏快 · 日均仅剩",
    burnEtaPrefix: "按当前燃速约 ",
    burnEtaSuffix: " 触底",
    burnEtaSafe: "当前燃速平稳 · 预计安全度过重置",
    resetsPrefix: "重置：",
    resetTodayPrefix: "今日 ",
    resetTomorrowPrefix: "次日 ",
    untouchedFull: "未使用（满额 100%）",
    elasticFrozenTag: "池紧已收紧回保底",
    elasticFrozenDynamicFmt: "池紧收紧回保底 (<{floor}%)",
    tailReleaseDynamicFmt: "尾盘放宽中 ({cap}% · 池>{floor}%)",
    gaugeLegendRemain: "亮色刻度表示剩余可用",
    gaugeLegendUsed: "暗槽刻度表示当前已用",
    gaugeScaleCaption: "每条标尺 28 格 · 不自动降档",

    reconTitle: "用量核对",
    reconDesc: "对照官方用量与成员回传记录，斜纹标出未归因差额。",
    btnJumpPoolCalib: "校准满池基准 ($)",
    reconIsolationNote: "未归因缺口隔离保护已启用：未装插件或离线席位的官方池消耗将独立隔离统计，绝不摊派或倒扣到如实上报的插件成员。",
    reconBaselineBadgePrefix: "满池基准 ",
    reconBaselineManualTag: "手动锁定",
    reconBaselineAutoTag: "自动校准",
    reconBaselineDefaultTag: "默认基准",
    btnAnonView: "匿名占比视图",
    btnAnonViewOn: "已匿名展示",
    anonSeatPrefix: "席位 ",
    reconOkPill: "账实一致",
    reconWarnPill: "轻微偏差",
    reconAlertPill: "疑似未装插件消耗",
    reconGhostPill: "幽灵掉额告警",
    reconEmpty: "等待已装插件成员回传当前 Antigravity 窗口采样数据。",
    reconOfficialLbl: "官方总已用",
    reconReportedLbl: "已装插件回传",
    reconGapLbl: "未归因差额",
    reconSuspectHint: "检测到差额，未装插件席位：",
    reconSuspectNote: "。不猜测个人具体消耗，建议提醒安装插件。",
    reconRulerAria: "用量核对标尺",
    reconPendingInstallTitle: "待安装插件提醒",
    reconPendingInstallDesc: "以下有使用权限的成员尚未安装插件，可提醒其安装以便核对：",
    reconActiveUnmonitoredTitle: "存在未归因用量 · 请核对未装插件成员",
    reconActiveUnmonitoredDesc: "官方已用超过成员回传总和，尚未安装插件的授权成员：",
    reconOfflineSuspectPrefix: "离线或状态异常的授权成员：",
    reconRestrictedViolationPrefix: "无权限席位异常记录：",

    violationsTitle: "违规与异常记录",
    violationsDesc: "全员公开只读（管理员不可删），记录越权使用与插件异常。",
    violationsEmpty: "运行正常，暂无违规或异常记录。",
    violationActorAdmin: "管理员",
    violationActorMember: "成员",
    violationRestrictedAttempt: "无权限使用尝试（已拦截）",
    violationRestrictedRecorded: "无权限产生消耗记录",
    violationIntegrityMismatch: "插件文件被修改（哈希不匹配）",
    violationAttestNonceMismatch: "同步随机数校验异常（非文件篡改）",
    violationOldVersion: "客户端版本过旧（建议更新）",
    violationStateTamper: "本地状态校验异常",
    violationHookSuspect: "Hook 异常或疑似绕过",

    leasesTitle: "任务租约与队列",
    leasesDesc: "匿名提示当前重任务占用与排队预约，方便成员错峰使用。",
    leasesActiveSuffix: " 个活跃",
    leasesEmpty: "当前没有正在进行的重任务，可直接开始。",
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
    btnSlotReserveToggle: "+ 排麦预约",
    slotBucketLabel: "目标模型池",
    slotWorkloadLabel: "任务类型",
    slotDurationLabel: "预约时长",
    dur15m: "15 分钟",
    dur30m: "30 分钟",
    dur60m: "60 分钟",
    dur120m: "2 小时",
    dur240m: "4 小时",
    btnSlotReserveSubmit: "加入排麦",
    btnSlotRequestGrace: "发送温和交接宽限请求",
    slotQueueSubhead: "错峰排麦预约队列",
    slotQueueEmpty: "暂无排队预约，可直接发起任务或提前占坑。",
    slotReleaseBtn: "取消预约",
    slotGraceRequested: "已请求温和交接",
    slotOwnTag: "我的预约",
    slotOtherMemberTag: "家庭成员预约",

    enrollTitle: "添加设备",
    enrollDesc: "将邀请发给成员，在插件中粘贴并输入家庭口令。每台设备用一次，默认 24 小时有效。请单独发送口令。",
    enrollOptions: "有效期、批量邀请和指定成员",
    enrollTtlLabel: "有效期",
    enrollTtl15m: "15 分钟",
    enrollTtl1h: "1 小时",
    enrollTtl24h: "24 小时",
    enrollCountLabel: "数量",
    enrollBindSeatLabel: "预绑定席位（推荐）",
    enrollUnboundSeatOpt: "不预绑定（兼容任意席位）",
    btnIssueEnroll: "生成设备邀请",
    enrollRawCodeLabel: "设备邀请已生成",
    btnCopyCode: "复制旧版绑定码",
    btnCopyJoinUri: "复制设备邀请",
    enrollJoinDetailSummary: "二维码、服务地址和旧版绑定码",
    enrollApiHostLabel: "同步服务地址",
    enrollActiveListSummary: "管理待使用的邀请",
    enrollActiveEmpty: "没有待使用的邀请。",
    enrollRevokeBtn: "撤销",
    enrollStatusActive: "待使用",
    enrollStatusConsumed: "已使用",
    enrollStatusRevoked: "已撤销",
    enrollStatusExpired: "已过期",
    enrollCountdownPrefix: "剩余 ",
    enrollExpiredTag: "已过期",

    seatClaimTitle: "认领您的家庭席位",
    seatClaimDesc: "仅看配额无需认领；参与投票、排麦或群聊前，可从插件直达认领，或在下方用 6 位 PIN 绑定。",
    seatClaimSelectLabel: "选择您的席位",
    seatClaimPinLabel: "6 位个人 PIN 码",
    btnClaimSeat: "验证并绑定席位",

    grantsTitle: "临时提额投票",
    grantsDesc: "授权成员一人一票，过半同意立即生效，支持撤回与规则设置。",
    btnVotingSettings: "投票规则",
    votingQuorumLabel: "过半计算方式",
    quorumAll: "全体授权成员",
    quorumActive24h: "近 24 小时活跃成员",
    quorumOnline: "当前在线成员",
    votingTtlLabel: "默认投票超时",
    btnSaveVotingSettings: "保存投票规则",
    btnNewGrant: "+ 发起提额申请",
    grantMemberSelectLabel: "申请提额的席位",
    grantBucketLabel: "目标模型与限额窗口",
    grantResetLabel: "当前窗口重置时间",
    grantResetAdvanced: "高级：手动调整时间戳",
    grantExtraPctLabel: "额外额度 (%)",
    grantReasonLabel: "申请说明（加密发送，供投票参考）",
    grantReasonPlaceholder: "例如：正在收尾发版前全量回归测试",
    grantVaultLockedWarn: "密钥箱未解锁，申请说明将不会附带，请先解锁密钥箱。",
    btnSubmitGrant: "提交提额申请",
    grantsEmpty: "当前周期内暂无临时提额申请。",
    grantsNeedClaimHint: "仅限有 Antigravity 权限的成员参与投票，请先认领席位。",
    grantWindowResetPrefix: "窗口重置：",
    grantPoolRemPrefix: "当前池余 ",
    grantExpiresPrefix: "投票截止：",
    grantQuorumPrefix: "口径：",
    grantNoteLocked: "加密用途说明未解锁",
    grantVoteTalliesPrefix: "同意 ",
    grantVoteTalliesNeed: " / 需 ",
    grantVoteTalliesTotal: "（",
    grantVoteTalliesSuffix: " 位有权限 · 反对 ",
    grantMyVoteApprove: "你已投：同意",
    grantMyVoteReject: "你已投：拒绝",
    btnVoteApprove: "同意开放",
    btnVoteReject: "拒绝",
    btnVoteWithdraw: "撤回申请",
    btnAdminDirectApprove: "主号直批",
    grantStatusApproved: "已通过开放",
    grantStatusRejected: "未通过已拒",
    grantStatusExpired: "已超时失效",
    grantStatusWithdrawn: "申请人已撤回",
    grantStatusPending: "投票中",

    chatTitle: "家庭加密群聊",
    chatDesc: "家庭成员端到端加密沟通，网页与插件实时同步。",
    chatE2eeBadge: "端到端加密",
    btnRoomMembers: "群成员",
    btnNewChatRoom: "+ 新建群聊",
    chatRoomNameLabel: "群聊名称",
    chatRoomNamePlaceholder: "例如：今晚发版协同小群",
    btnCreateChatRoom: "创建群聊",
    chatSelectMembersLabel: "选择群成员（上限 6 人）",
    btnChatAddMember: "拉人进群",
    btnChatRemoveMember: "移出",
    btnChatLeaveRoom: "退出该群",
    chatMsgPlaceholder: "输入消息（回车发送）…",
    btnChatShareQuota: "发配额卡",
    btnChatSend: "发送",
    chatRoomsEmpty: "暂无加密群聊，点击右上角新建（最多邀 6 人）。",
    chatMsgsEmpty: "该群聊暂无消息，发一句消息或分享当前配额快照吧。",
    chatMembersUnit: " 人",
    chatQuotaCardPrefix: "[配额快照] ",
    chatErrLocked: "请先在底部解锁本地密钥箱后发送加密消息。",
    chatErrNoRoom: "请先在左侧选择或创建一个加密群聊房间。",
    chatErrEmptyName: "请输入群聊名称后再创建。",
    chatErrNeedSeatClaim: "请先认领您的家庭席位（免 PIN 直达链接或 6 位 PIN）后再发言。",
    chatNoCandidates: "全部家庭成员均已在群内",
    chatDecryptFailed: "[密文无法解密 · 请确认家庭口令或房间密钥版本]",

    membersTitle: "席位与权限",
    membersDesc: "最近 30 分钟有对话记录的成员显示在线。列表每 30 分钟刷新一次。",
    seatsViewOwnerPill: "主号视图",
    seatsViewMemberPill: "成员视图",
    seatsFootOwner: "主号可管理席位与策略；普通成员看不到模型明细与具体使用时间。",
    seatsFootMember: "成员视图仅展示各席位整体用量与插件状态，不公开模型明细与使用时间。",
    btnBatchFamilyPolicy: "批量配置全组弹性配额",
    btnAddMember: "+ 添加 / 编辑席位",
    memberFormTitleAdd: "新增家庭席位",
    memberFormTitleEdit: "编辑家庭席位",
    memberFormTitleBatch: "批量配置全体已授权成员 4 窗口动态弹性策略",
    memberEmailLabel: "成员邮箱（仅本地匿名处理）",
    memberEmailMaskedPrefix: "本地脱敏预览：",
    memberPermsSectionTitle: "共享服务权限与标签（全员可见）",
    permAntigravity: "Antigravity AI",
    permGoogleOne: "Google One 云盘",
    permYoutubePremium: "YouTube Premium",
    permGeminiPro: "Gemini Pro / Ultra",
    permPlayFamily: "Play 家庭媒体库",
    permShortAntigravity: "Antigravity",
    permShortGoogleOne: "Google One",
    permShortYoutubePremium: "YouTube",
    permShortGeminiPro: "Gemini Pro",
    permShortPlayFamily: "Play 家庭库",
    permYes: "有",
    permNo: "无",
    memberTagsInputLabel: "自定义标签（逗号分隔，最多 8 个）",
    memberTagsPlaceholder: "例如：主力开发, 影音共享, 夜间使用",
    memberRestrictedAdminHint: "设为受限后，管理员仍可管理网页，但本人使用 Antigravity 会被同等拦截并公示。",
    memberBlindIdLabel: "或填入匿名席位 ID",
    memberBlindIdPlaceholder: "解锁密钥箱后输入邮箱将自动填充",
    memberNickLabel: "成员昵称",
    memberNickPlaceholder: "例如：林栖（后端开发）",
    memberPolicyLabel: "Antigravity 权限",
    memberPolicyAuthOpt: "已授权（保底 + 弹性共享）",
    memberPolicyRestOpt: "受限（0% 额度 · 自动拦截）",
    memberRoleLabel: "成员角色",
    roleMemberOpt: "普通成员",
    roleAdminOpt: "管理员",
    memberStatusLabel: "席位状态",
    memberStatusActive: "正常活跃",
    memberStatusPaused: "暂时停用",
    memberStatusExpired: "已到期",
    memberExpiresDateLabel: "自动到期日（可选）",
    member4BucketTitle: "动态弹性配额策略（总池 %，保存后实时同步插件）。5 小时可自助破限一次，周提额须投票。",
    btnFillRecommendedPolicy: "填入推荐默认 (25% / 35% / 尾 40%)",
    memberPolicyApplyAllLabel: "同时应用到全体已授权成员",
    policyFieldBase: "保底份额 (%)",
    policyFieldBurst: "池宽裕弹性上限 (%)",
    policyFieldFreezeFloor: "池收紧警戒线 (≥%)",
    policyFieldTailBurst: "尾盘放宽上限 (%)",
    policyFieldTailFloor: "尾盘池余线 (>%)",
    policyFieldTailMins: "尾盘窗口 (分)",
    policyFieldHardBlock: "超限启用客户端硬锁提醒",
    policyErrBurstBelowFloor: "弹性上限不可低于保底比例，请调整后再保存。",
    policyErrTailBelowBurst: "尾盘放宽上限不可低于常规弹性上限（如需关闭额外尾盘放宽，请设为与弹性上限相同或将尾盘窗口设为 0）。",
    policyErrSumExceeds100: "全组保底比例总和超过 100%，请降低部分席位保底值。",
    btnSaveMember: "保存成员与配额策略",
    thMember: "成员",
    thRolePolicy: "权限与标签",
    thPluginInstalled: "插件状态",
    thFloorBurst: "保底 / 弹性策略",
    thTodayUsage: "当前用量",
    thQuickTune: "操作",
    blindPrefix: "盲化号 #",
    roleAdmin: "管理员",
    roleRestrictedAdmin: "受限管理员 (0%)",
    roleMember: "成员",
    policyAuthorized: "已授权",
    policyRestricted: "无权限 (0%)",
    statusBadgePaused: "已暂停",
    statusBadgeExpired: "已到期",
    pluginInstalledOnline: "已安装·在线",
    pluginInstalledActive: "已安装·在线",
    pluginInstalledIdle: "已安装·空闲",
    pluginInstalledOffline: "已安装·离线",
    pluginNotInstalled: "未安装插件",
    pluginNotRequired: "受限席位 · 无需装机",
    integrityVerified: "完整性正常",
    integrityMismatch: "插件被修改",
    integrityStateTampered: "本地状态校验异常",
    integrityTime: "上次完整性检查 ",
    integrityStateHelp: "设备报告本地状态签名异常。请在该设备的绑定与安全中重新核验，再刷新配额。",
    integrityHookSuspect: "Hook 异常",
    integrityUnknown: "待校验",
    integrityOldVersion: "版本过旧",
    integrityUpdateNeeded: "旧版待更新",
    integrityOtherDevicePrefix: "其他设备",
    integrityLatestVerifiedPrefix: "当前设备已校验",
    deviceCountSuffix: " 台设备",
    restrictedGuardText: "0% 硬护栏（无使用权限）",
    floorLabel: "保底 ",
    burstLabel: " / 上限 ",
    tailLabelShort: " · 尾 ",
    defaultFloorBurstText: "默认保底 25.0% / 弹性 35.0% (≥60%) / 尾盘 40.0%",
    detailPolicyRuleFmt: "保底 {base} · 弹性 {burst} (池≥{floor}) · 尾盘 {tail} (池>{tailFloor}, ≤{mins}m)",
    detailPolicyNoTailFmt: "保底 {base} · 弹性 {burst} (池≥{floor})",
    detailTailActivePill: "尾盘放宽中",
    detailFrozenPill: "已收紧回保底",
    stepsUnit: " 步",
    btnEditMember: "编辑",
    btnPauseMember: "暂停",
    btnResumeMember: "恢复",
    btnRestrictZero: "设为受限",
    btnSetPin: "设 6 位 PIN",
    btnRemoveSeat: "移除席位",
    devicesSubhead: "已绑定设备（不记录主机名与 IP，支持远程解绑或吊销）",
    devicesEmpty: "暂无已绑定设备，可在总览页生成一次性绑定码加入。",
    devicePrefix: "设备 ",
    deviceStatusActive: "正常在线",
    deviceStatusRevoked: "已吊销",
    deviceOwnerPrefix: "归属：",
    deviceLastSeenPrefix: "最近上报：",
    deviceBindSeatBtn: "绑定额外席位",
    deviceUnbindBtn: "解绑",
    deviceRevokeBtn: "吊销设备",

    govTitle: "台账、公约与沟通助手",
    govDesc: "记录入组日期、冷却期、分摊续费与家庭公约，所有内容均在本地加密保存。",
    btnEditFamilyName: "设置家庭组名",
    btnSaveLedger: "保存台账",
    pitfallTitle: "Google One 家庭组注意事项",
    pitfallRule1: "同一家庭组内多个独立 AI 订阅通常不会叠加配额，入组前请确认避免重复付费。",
    pitfallRule2: "退出家庭组后有 12 个月冷却期，期间不能加入其他家庭组（仅可重回原组）。",
    pitfallRule3: "仅与信任的亲友共享，留意家庭付款方式；各人的邮件、云盘与 AI 对话彼此独立。",
    ledgerCardTitle: "席位周期与分摊台账",
    ledgerLockedPill: "需解锁密钥箱",
    ledgerSyncedPill: "已解密",
    ledgerCycleLabel: "续费周期",
    cycleMonthly: "按月",
    cycleYearly: "按年",
    ledgerCurrencyLabel: "计价币种",
    ledgerRenewalDayLabel: "每月续费日",
    ledgerJoinDateLabel: "入组日期",
    ledgerCostShareLabel: "分摊金额",
    ledgerPaidThroughLabel: "已续费至",
    ledgerCooldownLockedPrefix: "跨组冷却中 · 还剩 ",
    ledgerCooldownLockedSuffix: " 天（解锁日 ",
    ledgerCooldownUnlocked: "已过 12 个月冷却期",
    ledgerCooldownUnset: "未登记入组日",
    ledgerPaidOk: "当期已结清",
    ledgerPaidDue: "待续费分摊",
    renewalQuickSendLabel: "一键发送温和续费提醒：",
    btnNotifyT7: "T-7 提醒",
    btnNotifyT3: "T-3 提醒",
    btnNotifyT1: "T-1 提醒",
    covenantCardTitle: "家庭共享公约",
    overageNeverBadge: "推荐 Overages = Never",
    overageAskBadge: "约定 Overages = Ask",
    overageCustomBadge: "自定义超额约定",
    btnEditCovenant: "编辑公约",
    covenantRulesInputLabel: "公约条款（每行一条）",
    covenantOverageLabel: "建议 AI Credit Overages 设置",
    overageOptNever: "Never（关闭付费积分超额扣费 · 推荐）",
    overageOptAsk: "Ask（超额前逐次确认）",
    overageOptCustom: "Custom（家庭自定义约定）",
    covenantQuietNoteLabel: "夜间与错峰补充说明",
    btnSaveCovenant: "保存公约",
    diplomacyTitle: "温和提醒话术",
    scopePrivateFirst: "优先私信沟通",
    scopeGroupNeutral: "群内中性播报",
    diplomacyScenarioLabel: "选择提醒场景",
    scenBudgetNudge: "个人配额节奏温和私信",
    scenRenewal: "共享订阅续费温和提醒",
    scenPoolBroadcast: "群内中性水位同步播报",
    scenCooldown: "席位调整前 12 个月冷却确认",
    scenHandover: "错峰排麦温和交接请求",
    btnCopyDiplomacy: "复制温和话术",
    btnSendToChat: "发至当前群聊",

    whTitle: "外部通知推送",
    whDesc: "支持 Webhook、Telegram、飞书、钉钉、企微与 Discord，离线也能收到投票和配额提醒。",
    btnAddWebhook: "+ 添加推送渠道",
    whZeroPiiNote: "仅推送事件类型、剩余比例与重置时间，不携带邮箱、昵称、代码或聊天内容。",
    whChannelLabel: "推送渠道类型",
    whChanGeneric: "Generic Webhook (HTTPS JSON)",
    whChanTelegram: "Telegram Bot",
    whChanFeishu: "飞书机器人 (Feishu / Lark)",
    whChanDingtalk: "钉钉机器人 (DingTalk)",
    whChanWecom: "企业微信机器人 (WeCom)",
    whChanDiscord: "Discord Webhook",
    whLabelField: "渠道备注名",
    whLabelPlaceholder: "例如：家庭通知群 Bot",
    whUrlLabel: "HTTPS 目标地址",
    whUrlPlaceholder: "https://example.com/webhook 或 https://api.telegram.org/bot.../sendMessage",
    whSecretLabel: "签名密钥 / Telegram Chat ID（可选）",
    whSecretPlaceholder: "HMAC Secret 或 Telegram 群组 chat_id",
    whCooldownLabel: "防刷屏冷却 (秒, 30-86400)",
    whEventsLabel: "订阅通知事件",
    whEvGrantCreated: "提额新投票",
    whEvGrantDecided: "投票结果",
    whEvPoolThreshold: "水位阈值预警",
    whEvReconAlert: "账实差额告警",
    whEvQuotaReset: "配额重置回血",
    whEvCreditsDrop: "付费积分异常下降",
    whEvSlotReady: "排麦就绪提醒",
    whEvRenewal: "续费周期提醒",
    whEvPolicyViolation: "无权限违规告警",
    whEvIntegrityAlert: "插件异常告警",
    whEvForensicsAlert: "安全取证提醒",
    btnSaveWebhook: "保存推送渠道",
    whEmpty: "尚未配置外部推送渠道。主号管理员可添加 Webhook、Telegram、飞书、钉钉、企微或 Discord。",
    whMemberReadOnly: "外部推送由主号管理员维护。您可以在右侧开启浏览器桌面提醒与免打扰时段。",
    whEnabledTag: "已启用",
    whDisabledTag: "已停用",
    whBtnTest: "测试推送",
    whBtnToggleOff: "停用",
    whBtnToggleOn: "启用",
    whBtnDelete: "删除",
    whCooldownShortPrefix: "冷却 ",
    whCooldownShortSuffix: "s",

    browserNotifyTitle: "浏览器桌面提醒与免打扰",
    browserNotifyDesc: "网页挂在后台时，温和提醒新投票、排麦到号与群聊消息。",
    notifyOffPill: "未开启",
    notifyOnPill: "桌面提醒已开启",
    notifyDeniedPill: "浏览器已拒绝权限",
    notifyUnsupportedPill: "当前环境不支持",
    browserNotifySwitchDesc: "允许浏览器弹出系统提醒",
    btnEnableBrowserNotify: "开启桌面提醒",
    btnDisableBrowserNotify: "关闭桌面提醒",
    dndEnableLabel: "启用本地免打扰时段",
    btnFocusMute1h: "专注静音 1 小时",
    btnCancelFocusMute: "解除专注静音",
    dndStartLabel: "开始时间",
    dndEndLabel: "结束时间",
    dndStatusActive: "当前处于免打扰时段，仅静默更新页内徽标。",
    dndStatusIdle: "当前不在免打扰时段，将按设定温和推送。",

    ownerLockedTitle: "仅主号可查看",
    ownerLockedDesc: "此页面包含成员模型分布、历史趋势、对账明细与版本管理，需使用主号管理员密钥解锁。",
    ownerLockedBadge: "主号专属区域",
    trendsTitle: "用量趋势",
    trendsDesc: "按小时或按天查看家庭历史消耗变化，仅主号可见。",
    trendsEmpty: "最近 30 天暂无历史记录。",
    trendsAria: "30 天消耗趋势图",
    modelsTitle: "各成员模型分布",
    modelsDesc: "按成员汇总各模型用量占比（不含对话内容），仅主号可见。",
    modelsLockedHint: "请使用主号管理员密钥解锁查看各成员模型分布。",
    member30dSuffix: "（30天合计）",

    eventsTitle: "对账明细与导出",
    eventsDesc: "按成员、模型池和日期筛选同步记录，支持本地导出 CSV 或 JSON。",
    btnExportCsv: "导出 CSV",
    btnExportJson: "导出 JSON",
    btnLoadEvents: "查询事件明细",
    evFilterMemberAria: "按成员筛选",
    evFilterBucketAria: "按模型池筛选",
    evFilterFromAria: "开始日期",
    evFilterToAria: "结束日期",
    filterAllMembers: "全部家庭成员",
    filterAllBuckets: "全部模型窗口",
    thEvTime: "发生时间（本机时区）",
    thEvMember: "归属成员",
    thEvBucket: "模型与限额窗口",
    thEvTokensCost: "Token / 等效消耗",
    thEvDetail: "详情 / 状态",
    eventsEmpty: "点击「查询事件明细」加载历史记录。",
    eventsNoneRecorded: "当前筛选条件下暂无记录。",
    btnPrevPage: "上一页",
    btnNextPage: "下一页",
    pageLabelFmt: "第 {n} 页",
    pricingPriced: "精确计价",
    pricingProvisional: "参考估算",
    eventBlobLocked: "未解锁",

    priceTitle: "模型单价与容量校准",
    priceDesc: "维护各模型参考单价，用于估算配额占比并自动校准池容量。",
    btnAddPrice: "+ 维护价格",
    priceModelLabel: "模型名称",
    priceGroupLabel: "所属配额池",
    priceInLabel: "输入 ($/1M)",
    priceOutLabel: "输出 ($/1M)",
    priceCrLabel: "缓存读 ($/1M)",
    priceCwLabel: "缓存写 ($/1M)",
    btnSavePrice: "保存单价",
    thPriceModel: "模型",
    thPriceGroup: "池",
    thPriceRates: "入 / 出 / 缓读 ($/1M)",
    priceEmpty: "当前使用默认模型价目表，点击右上角可新增或调整单价。",
    calibManagerSubhead: "各配额池满池参考基准（USD · 支持手动指定或自动校准）",
    calibManagerHint: "默认周池 $800 / 5小时池 $200。Google AI Ultra 20x 周池实测约 $1,500–$2,100（Ultra 5x 约 $400）；手动指定后将锁定基准并立即重算实时占比，点击「恢复自动」可切回动态中位数校准。",
    calibSampleUnit: " 样本",
    calibStatusCalibrated: "已校准",
    calibStatusLearning: "校准中",
    calibStatusManual: "手动锁定",
    calibStatusDefault: "默认基准",
    calibDefaultRefPrefix: "初始默认 ",
    calibUsdInputAria: "满池美元基准 (USD)",
    btnCalibSetUsd: "设定基准",
    btnCalibResetAuto: "恢复自动",

    auditTitle: "管理员操作记录",
    auditDesc: "记录成员变更、配额调整、设备吊销与密钥轮换等关键操作。",
    btnRefreshAudit: "刷新记录",
    thAuditTime: "时间（本机）",
    thAuditAction: "操作事件",
    thAuditActor: "执行席位",
    thAuditRev: "版本",
    auditEmpty: "暂无操作记录。",

    integrityWhitelistTitle: "插件版本校验白名单",
    integrityWhitelistDesc: "可选填入受信任的插件构建指纹（每行一条），留空表示不限制。",
    integrityHashesInputLabel: "受信任构建指纹（每行一条，最多 16 条）",
    integrityHashesPlaceholder: "每行粘贴一条构建指纹，留空则不限制",
    btnSaveIntegrityHashes: "保存白名单",
    minVersionTitle: "最低插件版本要求",
    minVersionDesc: "低于该版本的客户端将被提示升级后再同步，留空表示不限制。",
    minVersionUnset: "未限制",
    minVersionPlaceholder: "例如：0.7.0（留空关闭）",
    btnClearMinVersion: "清除限制",
    btnSaveMinVersion: "保存最低版本",

    footerNote: "agy-family-control v0.9.2 · 家庭 AI 配额协同控制台",

    relResettingSoon: "即将重置",
    relInMinutesPrefix: "",
    relInMinutesSuffix: " 分钟后",
    relInHoursMiddle: " 小时 ",
    relInHoursSuffix: " 分后",
    relInDaysMiddle: " 天 ",
    relInDaysHoursSuffix: " 小时",
    relInDaysSuffix: " 天后",

    modalPinTitle: "设置 6 位个人 PIN 码",
    modalPinDesc: "成员可用此 6 位 PIN 在网页认领席位，参与投票、排麦与群聊。",
    modalPinInputLabel: "6 位数字 PIN 码",
    modalPinGenBtn: "随机生成 6 位 PIN",
    modalPinCopyGuideBtn: "复制登录指引",
    modalPinSaveBtn: "保存 PIN 码",
    modalRemoveTitle: "高危操作：永久移除家庭席位",
    modalRemoveCooldownWarn: "重要警告（Google Play 12 个月跨组冷却期）：将成员移出 Google 家庭组后，该账号在 12 个月内无法加入其他任何新家庭组（期间仅可重回原家庭组）。移除席位同时会吊销其名下设备并释放 6 席位名额。",
    modalRemoveCheckLabel: "我已与该家庭成员沟通确认 Google Play 12 个月跨组冷却期影响，确认移除此席位。",
    modalRemoveConfirmBtn: "确认永久移除席位",
    modalRestrictTitle: "确认将该席位设为受限 (0%)",
    modalRestrictDesc: "设为受限后，该席位 Antigravity 配额将归零并自动拦截，且不再拥有投票资格。",
    modalRevokeDeviceTitle: "确认远程吊销该设备",
    modalRevokeDeviceDesc: "吊销后该设备将立即停止同步，如需恢复请重新生成绑定码加入。",
    modalTransferTitle: "两步确认：移交家庭主号所有权",
    modalTransferDesc: "移交后目标成员将升级为主号管理员，您仍需在线下安全交接或轮换主号密钥。",
    modalRevokeSessionsTitle: "确认注销全体网页会话",
    modalRevokeSessionsDesc: "将使所有成员当前已登录的网页会话与未使用的免密链接立即失效。",
    modalBackupTitle: "强制离线备份：双密钥与家庭组凭证",
    modalBackupWarn: "服务端不保存明文密钥，丢失无法找回！请先复制或导出备份文件。",
    modalBackupExportBtn: "导出 .txt 备份卡",
    modalBackupCheckLabel: "我已将上述密钥安全备份到离线密码管理器或安全位置。",
    modalBackupDoneBtn: "已完成备份，进入控制台",
    modalFamilyNameTitle: "设置家庭组名称",
    modalFamilyNameLabel: "家庭组显示名称",
    modalBindDeviceTitle: "为共享电脑绑定额外席位",
    modalBindDeviceDesc: "同一台共用电脑可绑定多个家庭席位，便于多账号各自上报用量。",
    modalDirectApproveTitle: "主号直接裁决提额申请",
    modalDirectApproveDesc: "主号直接通过将跳过剩余投票并立即生效，同时记入操作记录。",

    demoFamilyName: "星屿家庭 AI 共享组",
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

    keysPending: "家庭已创建，尚未启用密钥登录。请管理员用部署管理员令牌登录，在密钥箱完成一次配置。成员无需反复尝试原口令。",
    keySetupGuide: "首次启用网页登录：输入建组时备份的原始口令并解锁，再生成一对新密钥、备份并保存。已绑定设备可继续使用。新设备和成员登录使用保存后的家庭共享密钥。",
    originalKeyLabel: "建组时的原始口令（用于解密）",
    wrongVaultKey: "无法解密家庭资料。请核对家庭组 ID 和原口令，当前密钥未更改。",
    wrongFamilyKey: "家庭共享密钥未通过验证。请使用上次成功保存的家庭共享密钥，主号密钥请在主号入口输入。",
    wrongOwnerKey: "主号密钥未通过验证。请使用主号管理员密钥，家庭共享密钥请在成员入口输入。",
    msgInvalidAdminToken: "部署管理员令牌验证失败。请核对令牌，勿在此输入家庭或主号密钥。",
    keyGroupMismatch: "返回的家庭组与所选家庭组不一致，请核对家庭组 ID。",
    msgEnterAdminToken: "请输入家庭共享密钥、主号管理员密钥或部署管理员令牌，或点击「打开离线演示」。",
    msgApiStatusPrefix: "控制台接口提示：",
    msgApiStatusTip: "（可点击右上角「离线演示」直接体验完整交互）",
    msgTokenTooShort: "密钥或令牌长度不足，请核对完整粘贴。",
    msgTokenSaved: "正在验证登录凭证…",
    msgTokenCleared: "已安全退出并擦除本地内存中的所有密钥与会话。",
    msgPasskeyGenerated: "已生成建组口令草稿，请离线备份。建组后还需单独启用网页登录。",
    msgVaultLocked: "密钥箱已锁定并清除内存中的密钥。",
    msgVaultExtended: "本地密钥箱自动锁定时长已延长 15 分钟。",
    msgNeedIdAndPasskey: "请同时输入家庭组 ID 与家庭共享口令。",
    msgVaultUnlocked: "密钥箱已解锁，已自动解密页面内容。",
    msgDualKeysSaved: "双密钥已保存生效，请妥善保管离线备份。",
    msgDualKeysFail: "双密钥配置/轮换失败：",
    msgSeatClaimOk: "席位验证成功，您现在可以参与提额投票、排麦与加密群聊。",
    msgSeatClaimFail: "席位验证失败：",
    msgHandoffExpired: "免密认领链接已失效或已使用，请在插件重新生成或输入 6 位 PIN 码。",
    msgPinSaved: "已保存该成员的 6 位 PIN 码。",
    msgPinInvalid: "请输入准确的 6 位数字 PIN 码。",
    msgBootstrapOk: "家庭协同中心初始化成功，请先完成离线密钥备份。",
    msgBootstrapFail: "初始化失败：",
    msgEnrollFail: "生成设备绑定码失败：",
    msgEnrollCopied: "已将一次性设备绑定码复制到剪贴板。",
    msgJoinUriCopied: "已复制设备邀请，请单独发送家庭口令。",
    msgEnrollRevoked: "已撤销该绑定码。",
    msgStatusCardCopied: "已复制脱敏配额状态卡，可直接发到微信 / QQ / Telegram / Discord。",
    msgGrantDemoOk: "演示模式：投票已记录。",
    msgGrantLiveOk: "投票已提交并实时同步至家庭成员。",
    msgGrantWithdrawn: "提额申请已撤回。",
    msgGrantFail: "提额投票操作失败：",
    msgVotingSettingsSaved: "投票规则已更新。",
    msgChatRoomCreated: "群聊创建成功。",
    msgChatMemberUpdated: "群成员已更新。",
    msgChatFail: "群聊操作失败：",
    msgChatLimitMax6: "单个群聊最多只能邀请 6 位家庭成员。",
    msgPolicyDemoOk: "演示模式：成员配额策略已更新。",
    msgPolicyLiveOk: "成员与配额策略已保存并同步生效。",
    msgPolicyFail: "策略更新失败：",
    msgBatchPolicyNoAuth: "当前尚无已授权成员，请先添加或授权至少一个家庭席位。",
    msgRecommendedPolicyFilled: "已填入推荐三段式弹性配额默认值（25% 保底 / 35% 弹性 ≥60% / 40% 尾盘 >50%），点击保存后生效。",
    msgCalibSaved: "满池美元参考基准已更新并实时重算配额占比。",
    msgCalibResetOk: "已恢复该窗口的自动滚动校准模式。",
    msgCalibInvalidUsd: "请输入有效的满池美元金额（$1 – $20,000）。",
    msgCalibFail: "池容量基准更新失败：",
    msgMemberRemoved: "家庭席位已永久移除。",
    msgDeviceUpdated: "设备状态/绑定已更新。",
    msgNeedValidBlindId: "请先解锁密钥箱再输入邮箱，或直接填入成员匿名 ID。",
    msgMemberFail: "成员管理操作失败：",
    msgEventsFail: "加载事件明细失败：",
    msgExportedOk: "已导出本地解密对账文件。",
    msgLedgerSaved: "家庭台账、公约与组名已端到端加密保存。",
    msgLedgerLocked: "请先解锁本地密钥箱再编辑并加密保存家庭台账与公约。",
    msgRenewalNotified: "已向外部零 PII 推送渠道发送温和续费提醒。",
    msgDiplomacyCopied: "已复制温和沟通话术，建议先私信沟通再群内同步。",
    msgWebhookSaved: "外部零 PII 推送渠道已保存。",
    msgWebhookDeleted: "推送渠道已删除。",
    msgWebhookTestOk: "测试推送发送成功！",
    msgWebhookTestFail: "测试推送失败，请检查目标 HTTPS 地址或 Bot Token/Chat ID。",
    msgSlotReserved: "已成功加入错峰排麦队列。",
    msgSlotReleased: "已取消排麦预约。",
    msgSlotGraceSent: "已发送温和交接宽限请求，提示当前重型任务成员在阶段完成后平滑交接。",
    msgPriceSaved: "动态模型价目表已保存并递增版本号，正在推送至各客户端。",
    msgOwnerTransferred: "主号所有权已移交，请及时完成密钥交接或轮换。",
    msgSessionsRevoked: "已注销全部网页会话。",
    msgMemberEcdhSaved: "已登记本机私有群聊密钥。",
    msgAutoLocked: "已超过设定无操作时间，系统已自动锁定并清除内存密钥。",
    msgCopiedGeneric: "已复制到剪贴板。",
    msgIntegrityHashesSaved: "插件版本白名单已更新并生效。",
    msgIntegrityHashesInvalid: "请每行输入一条 64 位构建指纹，或留空关闭校验。",
    chatRekeyBannerText: "群成员有变动，需由群主刷新群密钥后才能继续发言。",
    btnChatRekeyRoom: "刷新群密钥",
    msgChatRekeyOk: "群聊密钥已刷新。",
    btnChatRefreshKeys: "刷新群密钥",
    modalReplaceEcdhTitle: "确认更换本机聊天密钥",
    modalReplaceEcdhDesc: "更换为本机后，私有子群需由群主刷新群密钥才能解密后续新消息。",
    trendsRangeAria: "趋势时间范围",
    range24h: "24h",
    range7d: "7天",
    range30d: "30天",
    chartTapHint: "点击或轻触任意数据点查看明细",
    trends24hEmpty: "近 24 小时暂无记录，可切换至 7 天或 30 天查看。",
    chartShareOfRange: "占比 ",
    btnSyncPricingNow: "立即同步价目",
    msgPricingSyncing: "正在同步最新模型参考单价…",
    msgPricingSyncUpdated: "价目同步完成，已更新模型数：",
    msgPricingSyncNotModified: "当前价目表已是最新，无需更新。",
    msgPricingSyncCooldown: "距离上次同步冷却期未满，请稍后再试或手动调整。",
    msgPricingSyncFail: "价目同步失败：",
    msgMinVersionSaved: "最低插件版本要求已更新。",
    msgMinVersionInvalid: "请输入有效版本号（例如 0.7.0），或留空关闭。",
    msgEpochRotatedOk: "已启用新加密纪元并注销全部旧会话，请妥善保存备份。",
    forensicsAlerts7dLabel: "近 7 天异常提醒",
    forensicsSoloFlaggedLabel: "燃速校准异常",
    forensicsDrops14dLabel: "14 天异常掉额",
    forensicsVersionBlockedLabel: "版本受限设备",
    forensicsBucketRollback: "用量回退异常",
    forensicsSessionWipe: "会话记录被清除",
    forensicsPayloadAnomaly: "上报数据异常",
    forensicsLockBypassed: "疑似绕过护栏",
    forensicsVersionDowngrade: "插件版本回退",
    forensicsSoloRate: "单人燃速偏离",
    forensicsDropIntersection: "多窗口异常掉额",
    forensicsAttestNonceMismatch: "设备校验未通过",
    forensicsHooksHashMismatch: "Hook 配置异常",
    forensicsIntegrityOmitted: "缺少完整性校验",
    memberDetailExpandAria: "展开或收起成员明细面板",
    memberDetailLoading: "正在加载成员详情与设备状态…",
    memberDetailError: "加载成员明细失败：",
    memberDetailBucketsTitle: "4 窗口用量与策略",
    memberDetailCadenceTitle: "活跃节律与设备",
    memberDetailDevicesTitle: "已绑定设备与版本状态",
    memberDetailForensicsTitle: "异常与安全提醒",
    memberDetailModelsTitle: "模型使用分布",
    memberDetailLockedBucket: "已锁定",
    memberDetailNoDevices: "该席位暂未绑定设备。",
    memberDetailNoForensics: "暂无异常或安全提醒。",
    memberDetailNoModels: "当前窗口暂无模型分布记录。",
    memberDetailOwnerOnlyModels: "需使用主号密钥解锁后查看模型分布。",
    memberDetailRefreshBtn: "刷新明细",
    versionRecoveryTitle: "需要更新插件版本",
    versionRecoveryDesc: "当前插件低于家庭最低版本要求，请更新后自动恢复同步。",
    soloRateLabel: "30天单人 $/1% 校准：",
    dropIntersectLabel: "14天掉额交集命中：",
    detailBucketPeakPrefix: "峰值窗口：",
    weeklyPolicyShort: "周 ",
    policyModeLabel: "分配方式",
    policyModeAuto: "自动均分剩余",
    policyModeFixed: "固定保底份额",
    policyModeExcluded: "不参与分配 (0%)",
    policyEffectiveModeLabel: "生效时机",
    policyEffectiveNextWindow: "下个重置窗口生效（推荐）",
    policyEffectiveImmediate: "立即生效",
    policyEffectiveForcedImmediate: "受限/停用将强制立即生效",
    btnAutoSplitSeats: "按当前人数精确均分",
    btnPreviewPolicyDiff: "预览份额变化",
    policyPreviewTitle: "份额调整预览",
    policyPreviewDesc: "核对各成员调整前后的精确份额（总和不超过 1,000,000 ppm），默认在下个重置窗口生效，避免窗口中途误锁。",
    policyPreviewLoading: "正在计算调整预览…",
    policyPreviewEmpty: "本次未检测到份额变更。",
    policyPreviewThMember: "成员",
    policyPreviewThBucket: "窗口",
    policyPreviewThMode: "方式",
    policyPreviewThDiff: "份额变化",
    policyPreviewThUsage: "当前已用",
    policyPreviewThImpact: "影响评估",
    policyPreviewImpactOk: "安全",
    policyPreviewImpactRestrict: "立即生效将触发超限",
    policyPreviewConfirmReduce: "我已确认上述提醒（包括固定份额变动或立即生效可能导致的限制），仍要保存。",
    policyPreviewBtnApply: "确认并保存策略",
    policyPreviewWarnFixedExceeds: "固定份额总和超过 100%（1,000,000 ppm），请先调低部分固定份额。",
    policyPreviewWarnNoAutoHeadroom: "固定份额已占满 100%，自动均分席位剩余可分配额度为 0%。",
    policyPreviewWarnImmediateOver: "存在成员当前已用量高于新上限，若选择立即生效将马上触发限额拦截；建议保持“下个重置窗口生效”。",
    policyPreviewWarnFixedReduced: "本次调整会下调部分固定保底份额，请核对后再保存。",
    policyPreviewFail: "生成份额预览失败：",
    policyTagFixed: "固定",
    policyTagExcluded: "0%不参与",
    policyTagNextWindowPrefix: "下窗口→",
    policyErrFixedExceedsPool: "固定份额之和超过 100%（1,000,000 ppm），请调低后再保存。",
    enrollSeatHintPrefix: "当前活跃授权席位：",
    enrollSeatHintSplit: "自动均分预估：",
    enrollSeatHintPreserved: "已设定的固定份额与 0% 不参与席位不会被自动缩减；精确底层合计 1,000,000 ppm。",
    verifDevicesLabel: "设备同步覆盖：",
    verifOfficialSampleLabel: "官方样本：",
    verifLastUploadLabel: "最近上报：",
    verifThroughLabel: "核实截止：",
    verifPendingSelfNotice: "你的设备有近期数据待同步，当前池用量为暂估，同步完成后将自动核实。",
    verifPendingNeutralNote: "部分设备待同步，当前用量为暂估，不影响已核实记录。",
    pricingValuationOwnerNote: "仅主号可见：以下参考单价与来源标签仅用于家庭内部配额权重估算，不代表实际账单费用。",
    btnRetireDevice: "退役设备",
    deviceStatusRetired: "已退役（保留历史账本）",
    modalRetireDeviceTitle: "确认退役离线设备",
    modalRetireDeviceDesc: "退役后，该离线设备不再计入池同步覆盖率要求，也不会阻塞校准核实；所有历史用量账本均会完整保留，不会被清空。",
    msgDeviceRetired: "设备已标记退役，历史账本已完整保留。",
    btnHistoricalAdjustment: "历史用量修正",
    modalAdjTitle: "历史用量修正（预览与幂等应用）",
    modalAdjDesc: "按所选原因对历史窗口执行只读预演，分项展示分叉去重与价目重估差额；确认后按唯一批次 ID 幂等写入，不会重复扣减。",
    adjReasonLabel: "修正范围",
    adjReasonBoth: "分叉去重 + 单价重估（推荐）",
    adjReasonForkDedup: "仅分叉/跨端重复去重",
    adjReasonPricing: "仅价目表重估",
    adjReasonBackfill: "补传回算校准",
    btnAdjPreview: "生成修正预览",
    btnAdjApply: "确认应用修正",
    adjLoadingPreview: "正在生成只读修正预览…",
    adjEmpty: "当前没有需要修正的历史窗口。",
    adjSummaryWindows: "受影响窗口",
    adjSummaryBeforeAfter: "修正前后估值",
    adjSummaryForkDelta: "分叉去重差额",
    adjSummaryPricingDelta: "价目重估差额",
    adjRevalNotNewSpendNote: "说明：价目重估差额仅反映参考单价口径修正，不计作新增消费；应用时系统会保留修正前快照。",
    adjThMember: "成员",
    adjThBucket: "窗口",
    adjThWindow: "重置周期",
    adjThPpmDiff: "占比变化",
    adjThForkDelta: "去重差额",
    adjThPricingDelta: "重估差额",
    adjThEvents: "事件数",
    adjAppliedOk: "历史用量修正已应用（保留快照），受影响窗口数：",
    adjAlreadyApplied: "该修正批次此前已应用，已自动跳过，未重复扣减。",
    adjFail: "历史用量修正失败：",
    btnToggleLegacyFamilyId: "旧版密钥？手动填家庭组 ID",
    btnCopyPortableKey: "复制单串登录密钥",
    msgPortableKeyCopied: "已复制单串自包含登录密钥（含家庭标识），下次直接粘贴这一串即可直登。",
    siteAdminFamiliesTitle: "站长多家庭管理",
    siteAdminSelectFamilyAria: "选择要管理的家庭组",
    btnSiteAdminRenameFamily: "本地备注",
    btnSiteAdminNewFamily: "+ 新建家庭组",
    modalRenameFamilyAliasTitle: "设置家庭本地备注（仅保存在当前浏览器）",
    modalRenameFamilyAliasDesc: "仅用于您自己区分多个家庭（例如：1号主力 / 2号车），绝不上传服务器。",
    modalRenameFamilyAliasLabel: "家庭本地备注名（留空则恢复默认序号）",
    btnSave: "保存",
    msgFamilyAliasSaved: "已保存本机家庭备注。",
    modalNewFamilyTitle: "新建家庭组（同站点多家庭）",
    modalNewFamilyDesc: "在同一站点内新建独立端到端加密家庭组，系统将自动生成新版单串自包含密钥，无需新建网站或容器。",
    btnCreateFamilySubmit: "创建家庭组",
    msgFamilyCreatedOk: "新家庭组已创建！请先完成离线密钥备份，再配置网页双密钥。",
    msgFamilyCreateFail: "创建家庭组失败：",
    msgLegacyKeyNeedFamilyId: "当前站点托管多个家庭，旧版密钥请填写家庭组 ID，或改用新版单串密钥直登。",
    authDetectOwnerPrefix: "已自动识别家庭组（",
    authDetectOwnerSuffix: "）· 主号管理员密钥，直接点击即可进入。",
    authDetectFamilyPrefix: "已自动识别家庭组（",
    authDetectFamilySuffix: "）· 家庭共享密钥，直接点击即可进入。",
    authDetectLegacyHint: "检测到旧版密钥（不含家庭标识），请补填一次家庭组 ID；登录后可在密钥箱一键复制单串密钥。",
  },

  en: {
    docTitle: "Family Quota & Guardrail Hub · Zero-Knowledge Console",
    brandTitle: "Family Control",
    brandSubtitle: "Precision Quota Instrument",
    logoAria: "Family Quota Control Emblem",
    navAria: "Primary navigation",
    navSectionsAria: "Dashboard sections",
    viewModeAria: "Console view mode",
    viewModeFocused: "Focused",
    viewModeAll: "All Views",
    navGroupDaily: "Daily Telemetry",
    navGroupAdmin: "Admin & Settings",
    collabAria: "Democratic voting and encrypted group chat",
    chatRoomsAria: "Encrypted chat rooms",
    tideMotion: "Star motion", tideTrend: "Usage", tideWeek: "7 days", tideMonth: "30 days", tideMembers: "Members", tideAll: "View all →",
    navOverview: "Overview",
    navSeats: "Seats",
    navVotes: "Votes",
    navChat: "Chat",
    navGovernance: "Ledger",
    navNotify: "Alerts",
    navOwner: "Insights",
    navKeyring: "Keyring",
    railPolicyLine1: "Flow credits excluded",
    railPolicyLine2: "Alerts only · No auto-downgrade",

    modeConnecting: "Connecting…",
    modeDemo: "Offline Demo Mode",
    modeNeedAdminToken: "Key Unlock Required",
    modeNeedBootstrapToken: "Setup Needed · Enter Admin Token",
    modeNeedBootstrap: "Awaiting Bootstrap",
    modeAdminTokenOk: "Admin Token Verified",
    modeOwnerKeyOk: "Owner Key Unlocked",
    modeFamilyKeyOk: "Family Key · Member View",
    modeCfAccessOk: "Cloudflare Access Verified",
    wsConnecting: "Live connecting…",
    wsConnected: "Live connected",
    wsDisconnected: "Live offline · Click to reconnect",
    wsReconnectingPrefix: "Reconnecting (",
    wsReconnectingSuffix: "s)…",
    wsReconnectTitle: "Click to reconnect real-time feed",
    lastUpdatedPrefix: "Synced ",
    vaultLocked: "Keyring Locked",
    vaultUnlocked: "Keyring Unlocked",
    keyringChipLocked: "Locked",
    keyringChipUnlocked: "Unlocked",
    btnExpand: "Expand",
    btnCollapse: "Collapse",
    btnCopyStatusCard: "Copy Status Card",
    btnCopyStatusCardTitle: "Copy anonymized quota summary for group chats",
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
    guideTitle: "User guides", guideAdmin: "Administrator handbook · PDF", guideMember: "Member guide · PDF",
    guideClose: "Close", guideLogin: "Sign in to open the guides available to your role.",
    guideError: "Download failed. Check your admin sign-in and the guide files on the server.",
    btnMoreMenu: "More",
    btnShow: "Show",
    btnHide: "Hide",
    btnClose: "Close",
    btnCancel: "Cancel",
    btnConfirm: "Confirm",
    btnCopyShort: "Copy",
    btnExtendVault15m: "Extend 15m",
    vaultAutoLockWarnPrefix: "Local keyring auto-locks and zeroizes RAM keys in ",
    vaultAutoLockWarnSuffix: "s.",

    adminAuthTitle: "Sign in to Family Hub",
    adminAuthSub: "Family Key · Owner Key · Admin Token",
    adminAuthDesc: "Keys decrypt locally in your browser and are never uploaded. Members see shared quotas and votes; Owners unlock full insights and settings.",
    handoffPendingHint: "Seat claim link detected. Unlock with your Family Key to bind your seat automatically.",
    authBootGuideTitle: "First-Time Setup · 3 Steps",
    authBootGuideSub: "No family group yet — start with your Deploy Admin Token:",
    authBootStep1: "Paste your deploy Admin Token below and click Unlock Dashboard.",
    authBootStep2: "Back up the creation key, then generate, back up and save both web login keys in the Keyring.",
    authBootStep3: "Generate a join string and paste it into the plugin's Sync & Safety tab.",
    kdfLabelAlgo: "Local Decrypt",
    kdfLabelCipher: "End-to-End Encrypted",
    authDemoHint: "Want to try the dashboard offline first?",
    btnOpenDemo: "Open Offline Demo",
    winClientGuide: "Plugin setup: run install-from-release.ps1 (or install.ps1) on Windows, or scripts/install.sh on macOS / Linux.",
    tabAuthFamily: "Family Shared Key",
    tabAuthOwner: "Owner Master Key",
    tabAuthToken: "Deploy Admin Token",
    familyKeyLoginLabel: "Family Shared Key",
    familyKeyLoginPlaceholder: "Enter agy-fam-v2-… / agy-own-v3-… (auto-detects family)",
    btnUnlockFamilyView: "Open Member View",
    ownerKeyLoginLabel: "Owner Master Key",
    ownerKeyLoginPlaceholder: "Enter agy-own-v3-… / agy-own-v2-… Owner Master Key",
    btnUnlockOwnerView: "Open Owner View",
    adminTokenLabel: "Deploy Admin Token",
    adminTokenPlaceholder: "Paste deploy admin token…",
    btnUnlockDashboard: "Unlock Dashboard",
    btnDerivingKey: "Verifying locally…",

    driftTitle: "Unattributed Usage Alert:",
    driftDesc: "Official usage dropped more than reported plugin totals — an unmonitored seat or device may be active.",

    keyringTitle: "Keyring & Security",
    keyringDesc: "Auto-lock clears decryption keys from this page. Login keys stay valid until the administrator changes them.",
    autoLockLabel: "Auto-Lock",
    btnGenPasskey: "Generate New Key",
    btnSetupDualKeys: "Setup / Rotate Dual Keys",
    btnLockVault: "Lock & Clear RAM",
    issueView:"Issue 15-minute view code (replaces prior code)", revokeView:"Revoke view code",
    otherFamilyTitle:"Other families (read only)", otherFamilyHelp:"Optionally view another family on this hub (read-only; cleared when closed).", otherFamilyAdd:"Authorize view",
    familyIdLabel: "Family ID",
    passkeyLabel: "Family Passkey",
    btnUnlockVault: "Unlock Keyring",
    memberEcdhTitle: "Private Chat Device Key",
    memberEcdhDesc: "Register this device to join private encrypted rooms cleanly.",
    btnRegisterMemberEcdh: "Generate & Register Key",
    memberEcdhRegistered: "Device key registered",
    dualKeySetupTitle: "Dual-Key Setup & Rotation",
    dualKeySetupDesc: "These are draft keys. Back them up offline and share only the family key after saving succeeds. Keep the owner key and complete backup private.",
    dualKeyFamilyOutLabel: "Family Shared Key (Share with members)",
    dualKeyOwnerOutLabel: "Owner Master Key (Keep strictly private)",
    btnGenDualKeys: "Generate Key Pair",
    btnSaveDualKeys: "Save & Activate",
    keyVersionsTitle: "Key Version History",
    epochRotateCheckboxLabel: "Start new encryption epoch (blocks removed members)",
    epochRotateHint: "Historical data stays readable while removed members cannot decrypt any future entries.",
    keyEpochsTitle: "Encryption Epochs",
    ownerTransferTitle: "Transfer Ownership",
    ownerTransferDesc: "Transfer family ownership to another active authorized member.",
    btnTransferOwner: "Transfer Owner",
    sessionsRevokeTitle: "Sign Out All Web Sessions",
    sessionsRevokeDesc: "Immediately expire all active web sessions and unused claim links.",
    btnRevokeAllSessions: "Revoke All Web Sessions",

    bootTitle: "Initialize Family Hub",
    bootDesc: "No family group exists yet. Enter your owner details to get started.",
    bootEmailLabel: "Your Antigravity email (anonymized locally, never uploaded)",
    bootNickLabel: "Admin Nickname",
    bootNickPlaceholder: "Admin (Owner)",
    bootFamilyNameLabel: "Family Group Name (Optional)",
    bootFamilyNamePlaceholder: "e.g. Home AI Quota Hub",
    bootPrivacyLabel: "Privacy Mode",
    bootPrivacyStrict: "End-to-End Encrypted (Recommended)",
    bootPrivacyStd: "Standard Mode (Coming Soon)",
    bootAdminAntigravityFieldLabel: "Admin Antigravity Permission",
    bootAdminAntigravityLabel: "Enable Antigravity AI permission for Admin",
    btnBootstrap: "Bootstrap Family Hub",

    kpiTodayCost: "Selected usage",
    kpiTodaySteps: "Reported / Unattributed",
    kpiReconHint: "Reconciled against official pool",
    kpiMembersCount: "Seats / Installed",
    kpiSeatsHintAllOk: "All authorized seats reporting",
    kpiSeatsHintMissingSuffix: " authorized seat missing plugin",
    kpiPendingGrants: "Pending votes",
    kpiGrantsHint: "Unlocks on majority approval",
    kpiGrantsHintQuorumPrefix: "Majority needed (",
    kpiGrantsHintQuorumSuffix: " votes)",

    poolTitleGemini: "Gemini",
    poolSubGemini: "Gemini Pro and Flash pool",
    poolTitle3p: "Claude / GPT",
    poolSub3p: "Shared by third-party models",
    poolTitleArgon: "Frontier Experimental",
    poolSubArgon: "Dedicated frontier experimental quota pool",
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

    bucketsTitle: "Model quotas",
    bucketsDesc: "Five-hour and weekly windows, excluding Flow credits.",
    calibPendingPill: "Pool Calibrating",
    calibReadyPill: "Pool Calibrated",
    policyRevPrefix: "Policy rev #",
    geminiFallbackTip: "Claude / GPT is running low while Gemini has plenty left. Consider switching routine tasks to Gemini (advisory only).",
    promptCreditsTitle: "Paid AI Credits (Tracked Separately)",
    promptCreditsStandby: "Waiting for desktop sync · Keep AI Credit Overages = Never in settings",
    promptCreditsGuardOk: "Hard-Lock Guard Ready",
    promptCreditsGuardActive: "1% Credit Hard-Lock Active",
    promptCreditsDropAlert: "Unexpected Paid Credits Drop",
    promptCreditsRemPrefix: "Available Credits: ",
    remainUnit: "left",
    usedPrefix: "Used ",
    unsampledPct: "--%",
    unsampledBadge: "Unsampled",
    unsampledFoot: "Awaiting desktop client telemetry for this window",
    bindingConstraintTag: "Lowest balance",
    creditHardLockReadyTag: "1% Credit Hard-Lock Ready",
    creditHardLockActiveTag: "Credit Hard-Lock Active",
    dailyPaceLabel: "Suggested daily pace",
    weeklyOverburnLabel: "Weekly overburn · Daily left",
    burnEtaPrefix: "Depletes in ",
    burnEtaSuffix: " (at current pace)",
    burnEtaSafe: "Burn rate steady · Safe until reset",
    resetsPrefix: "Resets ",
    resetTodayPrefix: "Today ",
    resetTomorrowPrefix: "Tomorrow ",
    untouchedFull: "Untouched (100% ready)",
    elasticFrozenTag: "Tightened to Base Floor",
    elasticFrozenDynamicFmt: "Elastic Frozen (<{floor}%)",
    tailReleaseDynamicFmt: "Tail Release ({cap}% · Pool>{floor}%)",
    gaugeLegendRemain: "Lit segments = remaining",
    gaugeLegendUsed: "Recessed slots = used",
    gaugeScaleCaption: "28 segments · No automatic downgrade",

    reconTitle: "Usage reconciliation",
    reconDesc: "Compare official usage with member reports. Hatched areas indicate unattributed usage.",
    btnJumpPoolCalib: "Calibrate Pool ($)",
    reconIsolationNote: "Unattributed Gap Isolation Active: Official pool drops from unmonitored or offline seats are isolated separately and never penalized onto reporting plugin members.",
    reconBaselineBadgePrefix: "Full-Pool Baseline ",
    reconBaselineManualTag: "Manual Pin",
    reconBaselineAutoTag: "Auto Calibrated",
    reconBaselineDefaultTag: "Default Baseline",
    btnAnonView: "Anonymized Shares",
    btnAnonViewOn: "Anonymized On",
    anonSeatPrefix: "Seat ",
    reconOkPill: "Reconciled",
    reconWarnPill: "Minor Drift",
    reconAlertPill: "Unattributed Drift",
    reconGhostPill: "Ghost Drop Alert",
    reconEmpty: "Waiting for installed plugin telemetry in the current Antigravity window.",
    reconOfficialLbl: "Official Used",
    reconReportedLbl: "Plugins Reported",
    reconGapLbl: "Unattributed Gap",
    reconSuspectHint: "Drift detected. Unmonitored seats: ",
    reconSuspectNote: ". Individual unmonitored usage is never guessed; remind them to install the plugin.",
    reconRulerAria: "Usage reconciliation bar",
    reconPendingInstallTitle: "Pending Plugin Installs",
    reconPendingInstallDesc: "These authorized seats have not installed the plugin yet:",
    reconActiveUnmonitoredTitle: "Unattributed Usage · Check Uninstalled Seats",
    reconActiveUnmonitoredDesc: "Official usage exceeds plugin reports. Authorized seats without the plugin: ",
    reconOfflineSuspectPrefix: "Offline or integrity-suspect authorized seats: ",
    reconRestrictedViolationPrefix: "Restricted seats with recorded usage: ",

    violationsTitle: "Violations & integrity",
    violationsDesc: "Public and read-only for everyone (cannot be deleted): tracks unauthorized usage and tamper alerts.",
    violationsEmpty: "All clear — no violations or alerts recorded.",
    violationActorAdmin: "Admin",
    violationActorMember: "Member",
    violationRestrictedAttempt: "Restricted Usage Attempt (Blocked)",
    violationRestrictedRecorded: "Restricted Usage Recorded",
    violationIntegrityMismatch: "Client Files Modified (Hash Mismatch)",
    violationAttestNonceMismatch: "Sync Nonce Mismatch (Not File Tampering)",
    violationOldVersion: "Outdated Client Version (Update Recommended)",
    violationStateTamper: "Local state check failed",
    violationHookSuspect: "Hook Bypass / Anomaly Suspect",

    leasesTitle: "Task leases & queue",
    leasesDesc: "Anonymously shows active heavy tasks and queued slots so members can stagger workloads.",
    leasesActiveSuffix: " Active",
    leasesEmpty: "No heavy tasks running right now.",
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
    btnSlotReserveToggle: "+ Reserve Slot",
    slotBucketLabel: "Target Pool",
    slotWorkloadLabel: "Workload",
    slotDurationLabel: "Duration",
    dur15m: "15 min",
    dur30m: "30 min",
    dur60m: "60 min",
    dur120m: "2 hours",
    dur240m: "4 hours",
    btnSlotReserveSubmit: "Join Queue",
    btnSlotRequestGrace: "Request Gentle Handover",
    slotQueueSubhead: "Upcoming Heavy-Task Slot Queue",
    slotQueueEmpty: "No reservations queued. Start now or reserve a slot ahead.",
    slotReleaseBtn: "Release",
    slotGraceRequested: "Grace handover requested",
    slotOwnTag: "Your Slot",
    slotOtherMemberTag: "Family Member Slot",

    enrollTitle: "Add a device",
    enrollDesc: "Paste the invitation in the plugin and enter the family passkey. One use per device, valid for 24 hours by default. Share the passkey separately.",
    enrollOptions: "Expiry, quantity and member",
    enrollTtlLabel: "Expires after",
    enrollTtl15m: "15 min",
    enrollTtl1h: "1 hour",
    enrollTtl24h: "24 hours",
    enrollCountLabel: "Batch",
    enrollBindSeatLabel: "Bind Target Seat (Recommended)",
    enrollUnboundSeatOpt: "Unbound (Any seat)",
    btnIssueEnroll: "Create invitation",
    enrollRawCodeLabel: "Invitation ready",
    btnCopyCode: "Copy Code",
    btnCopyJoinUri: "Copy invitation",
    enrollJoinDetailSummary: "QR, service address and legacy code",
    enrollApiHostLabel: "Sync Server URL",
    enrollActiveListSummary: "Manage unused invitations",
    enrollActiveEmpty: "No unused invitations.",
    enrollRevokeBtn: "Revoke",
    enrollStatusActive: "Active",
    enrollStatusConsumed: "Consumed",
    enrollStatusRevoked: "Revoked",
    enrollStatusExpired: "Expired",
    enrollCountdownPrefix: "Expires in ",
    enrollExpiredTag: "Expired",

    seatClaimTitle: "Claim Your Family Seat",
    seatClaimDesc: "Viewing quotas requires no seat claim. Claim your seat via the plugin link or your 6-digit PIN to vote, reserve slots, or chat.",
    seatClaimSelectLabel: "Select Your Seat",
    seatClaimPinLabel: "6-Digit Personal PIN",
    btnClaimSeat: "Verify & Bind Seat",

    grantsTitle: "Temporary Quota Votes",
    grantsDesc: "One vote per authorized member; majority approval unlocks extra quota immediately.",
    btnVotingSettings: "Voting Rules",
    votingQuorumLabel: "Quorum Mode",
    quorumAll: "All Authorized Members",
    quorumActive24h: "Active in Last 24h",
    quorumOnline: "Currently Online",
    votingTtlLabel: "Default Vote Timeout",
    btnSaveVotingSettings: "Save Voting Rules",
    btnNewGrant: "+ New Request",
    grantMemberSelectLabel: "Requesting Seat",
    grantBucketLabel: "Target Pool & Limit Window",
    grantResetLabel: "Window Reset Time",
    grantResetAdvanced: "Advanced: Adjust Timestamp",
    grantExtraPctLabel: "Extra (%)",
    grantReasonLabel: "Reason (Encrypted, optional)",
    grantReasonPlaceholder: "e.g. Finishing pre-release regression verification",
    grantVaultLockedWarn: "Keyring locked — unlock first if you want to attach an encrypted note.",
    btnSubmitGrant: "Submit Request",
    grantsEmpty: "No temporary quota votes in this window.",
    grantsNeedClaimHint: "Only authorized members can vote. Claim your seat above first.",
    grantWindowResetPrefix: "Resets: ",
    grantPoolRemPrefix: "Pool Left ",
    grantExpiresPrefix: "Vote ends: ",
    grantQuorumPrefix: "Quorum: ",
    grantNoteLocked: "E2EE purpose note locked",
    grantVoteTalliesPrefix: "Approve ",
    grantVoteTalliesNeed: " / Need ",
    grantVoteTalliesTotal: " (",
    grantVoteTalliesSuffix: " eligible · Reject ",
    grantMyVoteApprove: "You voted: Approve",
    grantMyVoteReject: "You voted: Reject",
    btnVoteApprove: "Approve",
    btnVoteReject: "Reject",
    btnVoteWithdraw: "Withdraw",
    btnAdminDirectApprove: "Owner Approve",
    grantStatusApproved: "Approved",
    grantStatusRejected: "Rejected",
    grantStatusExpired: "Expired",
    grantStatusWithdrawn: "Withdrawn",
    grantStatusPending: "Voting",

    chatTitle: "Family Encrypted Chat",
    chatDesc: "End-to-end encrypted group chat synced live with the desktop plugin.",
    chatE2eeBadge: "Encrypted",
    btnRoomMembers: "Members",
    btnNewChatRoom: "+ New Group",
    chatRoomNameLabel: "Group Name",
    chatRoomNamePlaceholder: "e.g. Release Sprint Squad",
    btnCreateChatRoom: "Create Group",
    chatSelectMembersLabel: "Select Members (Max 6)",
    btnChatAddMember: "Add Member",
    btnChatRemoveMember: "Remove",
    btnChatLeaveRoom: "Leave Room",
    chatMsgPlaceholder: "Type a message (Enter to send)…",
    btnChatShareQuota: "Share Quota",
    btnChatSend: "Send",
    chatRoomsEmpty: "No E2EE group chats yet. Click + New Group.",
    chatMsgsEmpty: "No messages yet. Say hello or share a quota snapshot.",
    chatMembersUnit: " members",
    chatQuotaCardPrefix: "[Quota Snapshot] ",
    chatErrLocked: "Unlock your local keyring first before sending encrypted messages.",
    chatErrNoRoom: "Select or create an encrypted group room on the left first.",
    chatErrEmptyName: "Enter a group name before creating.",
    chatErrNeedSeatClaim: "Claim your family seat (PIN-less link or 6-digit PIN) before sending messages.",
    chatNoCandidates: "All family members are already in this room",
    chatDecryptFailed: "[Ciphertext unreadable · Verify Family Key or room key version]",

    membersTitle: "Seats & permissions",
    membersDesc: "Members with conversation activity in the last 30 minutes appear online. This list refreshes every 30 minutes.",
    seatsViewOwnerPill: "Owner View",
    seatsViewMemberPill: "Member View",
    seatsFootOwner: "Owner view with policy controls. Members cannot see model breakdowns or timestamps.",
    seatsFootMember: "Member view shows overall seat usage and plugin status only.",
    btnBatchFamilyPolicy: "Batch Family Quota Policy",
    btnAddMember: "+ Add / Edit Seat",
    memberFormTitleAdd: "Add Family Seat",
    memberFormTitleEdit: "Edit Family Seat",
    memberFormTitleBatch: "Batch Configure 4-Window Dynamic Elastic Policy (All Authorized Seats)",
    memberEmailLabel: "Member Email (anonymized locally)",
    memberEmailMaskedPrefix: "Local masked preview: ",
    memberPermsSectionTitle: "Shared Permissions & Tags (Visible to All)",
    permAntigravity: "Antigravity AI",
    permGoogleOne: "Google One Storage",
    permYoutubePremium: "YouTube Premium",
    permGeminiPro: "Gemini Pro / Ultra",
    permPlayFamily: "Play Family Library",
    permShortAntigravity: "Antigravity",
    permShortGoogleOne: "Google One",
    permShortYoutubePremium: "YouTube",
    permShortGeminiPro: "Gemini Pro",
    permShortPlayFamily: "Play Family",
    permYes: "Yes",
    permNo: "No",
    memberTagsInputLabel: "Custom Tags (comma-separated, up to 8)",
    memberTagsPlaceholder: "e.g. Core Dev, Media Share, Night Shift",
    memberRestrictedAdminHint: "Restricted admins keep dashboard access, but their own Antigravity usage is still blocked and logged publicly.",
    memberBlindIdLabel: "Or Anonymous Seat ID",
    memberBlindIdPlaceholder: "Auto-filled from email when keyring unlocked",
    memberNickLabel: "Nickname",
    memberNickPlaceholder: "e.g. Lin Qi (Backend)",
    memberPolicyLabel: "Antigravity Access",
    memberPolicyAuthOpt: "Authorized (Floor + Burst)",
    memberPolicyRestOpt: "Restricted (0% · Blocked)",
    memberRoleLabel: "Role",
    roleMemberOpt: "Member",
    roleAdminOpt: "Admin",
    memberStatusLabel: "Seat Status",
    memberStatusActive: "Active",
    memberStatusPaused: "Paused",
    memberStatusExpired: "Expired",
    memberExpiresDateLabel: "Auto-Expiry Date (Optional)",
    member4BucketTitle: "Dynamic elastic quota policy (% of family pool, synced live to client plugins). One self-boost per 5h window; weekly increases require a vote.",
    btnFillRecommendedPolicy: "Fill Defaults (25% / 35% / Tail 40%)",
    memberPolicyApplyAllLabel: "Apply to all authorized members",
    policyFieldBase: "Base Floor (%)",
    policyFieldBurst: "Elastic Burst Cap (%)",
    policyFieldFreezeFloor: "Pool Freeze Floor (≥%)",
    policyFieldTailBurst: "Tail Burst Cap (%)",
    policyFieldTailFloor: "Tail Pool (>%)",
    policyFieldTailMins: "Tail Window (m)",
    policyFieldHardBlock: "Enable client hard-lock guardrail when exceeded",
    policyErrBurstBelowFloor: "Burst cap cannot be lower than guaranteed floor.",
    policyErrTailBelowBurst: "Tail burst cap cannot be lower than elastic burst cap (set equal to burst cap or tail window = 0 to disable extra tail release).",
    policyErrSumExceeds100: "Family guaranteed floor sum exceeds 100% for one or more windows.",
    btnSaveMember: "Save Member & Policy",
    thMember: "Member",
    thRolePolicy: "Access & Tags",
    thPluginInstalled: "Plugin Status",
    thFloorBurst: "Base / Elastic Policy",
    thTodayUsage: "Current Usage",
    thQuickTune: "Actions",
    blindPrefix: "Blind #",
    roleAdmin: "Admin",
    roleRestrictedAdmin: "Restricted Admin (0%)",
    roleMember: "Member",
    policyAuthorized: "Authorized",
    policyRestricted: "Restricted (0%)",
    statusBadgePaused: "Paused",
    statusBadgeExpired: "Expired",
    pluginInstalledOnline: "Installed · Online",
    pluginInstalledActive: "Installed · Online",
    pluginInstalledIdle: "Installed · Idle",
    pluginInstalledOffline: "Installed · Offline",
    pluginNotInstalled: "Not Installed",
    pluginNotRequired: "Restricted · Optional",
    integrityVerified: "Verified",
    integrityMismatch: "Files Modified",
    integrityStateTampered: "Local state check failed",
    integrityTime: "Last integrity check ",
    integrityStateHelp: "The device reported a local signature failure. Recheck integrity in Sync & Safety on that device, then refresh quota.",
    integrityHookSuspect: "Hook Anomaly",
    integrityUnknown: "Unverified",
    integrityOldVersion: "Old Version",
    integrityUpdateNeeded: "Update Needed",
    integrityOtherDevicePrefix: "Other device",
    integrityLatestVerifiedPrefix: "Latest verified",
    deviceCountSuffix: " devices",
    restrictedGuardText: "0% Hard Guardrail (No Access)",
    floorLabel: "Floor ",
    burstLabel: " / Cap ",
    tailLabelShort: " · Tail ",
    defaultFloorBurstText: "Default 25.0% Base / 35.0% Elastic (≥60%) / 40.0% Tail",
    detailPolicyRuleFmt: "Base {base} · Elastic {burst} (Pool≥{floor}) · Tail {tail} (Pool>{tailFloor}, ≤{mins}m)",
    detailPolicyNoTailFmt: "Base {base} · Elastic {burst} (Pool≥{floor})",
    detailTailActivePill: "Tail Release",
    detailFrozenPill: "Frozen to Base",
    stepsUnit: " steps",
    btnEditMember: "Edit",
    btnPauseMember: "Pause",
    btnResumeMember: "Resume",
    btnRestrictZero: "Restrict 0%",
    btnSetPin: "Set 6-PIN",
    btnRemoveSeat: "Remove Seat",
    devicesSubhead: "Bound Devices (No hostnames or IPs · Bind or revoke anytime)",
    devicesEmpty: "No bound devices yet. Generate an enrollment code on the Overview tab.",
    devicePrefix: "Device ",
    deviceStatusActive: "Active",
    deviceStatusRevoked: "Revoked",
    deviceOwnerPrefix: "Owner: ",
    deviceLastSeenPrefix: "Last seen: ",
    deviceBindSeatBtn: "Bind Extra Seat",
    deviceUnbindBtn: "Unbind",
    deviceRevokeBtn: "Revoke",

    govTitle: "Ledger, Covenant & Templates",
    govDesc: "Track join dates, cooldowns, cost sharing, and family rules — all encrypted locally.",
    btnEditFamilyName: "Set Family Name",
    btnSaveLedger: "Save Ledger",
    pitfallTitle: "Google One Family Notes",
    pitfallRule1: "Separate AI subscriptions in the same family group may not stack quotas — verify before paying twice.",
    pitfallRule2: "Leaving triggers a 12-month Google Play cooldown before joining another family group.",
    pitfallRule3: "Share only with trusted family; Gmail, Drive, and AI chat histories stay private.",
    ledgerCardTitle: "Seat Lifecycle & Cost Ledger",
    ledgerLockedPill: "Unlock Keyring",
    ledgerSyncedPill: "Decrypted",
    ledgerCycleLabel: "Billing Cycle",
    cycleMonthly: "Monthly",
    cycleYearly: "Yearly",
    ledgerCurrencyLabel: "Currency",
    ledgerRenewalDayLabel: "Renewal Day",
    ledgerJoinDateLabel: "Join Date",
    ledgerCostShareLabel: "Share Amount",
    ledgerPaidThroughLabel: "Paid Through",
    ledgerCooldownLockedPrefix: "12m Cooldown · ",
    ledgerCooldownLockedSuffix: "d left (unlocks ",
    ledgerCooldownUnlocked: "12m Cooldown Cleared",
    ledgerCooldownUnset: "Join date unset",
    ledgerPaidOk: "Settled",
    ledgerPaidDue: "Due",
    renewalQuickSendLabel: "Send gentle renewal reminder:",
    btnNotifyT7: "T-7 Remind",
    btnNotifyT3: "T-3 Remind",
    btnNotifyT1: "T-1 Remind",
    covenantCardTitle: "Shared Family Covenant",
    overageNeverBadge: "Suggested Overages = Never",
    overageAskBadge: "Agreed Overages = Ask",
    overageCustomBadge: "Custom Overage Rule",
    btnEditCovenant: "Edit Covenant",
    covenantRulesInputLabel: "Covenant Rules (One per line)",
    covenantOverageLabel: "Suggested AI Credit Overages Setting",
    overageOptNever: "Never (Disable paid credit overages · Recommended)",
    overageOptAsk: "Ask (Confirm before paid overages)",
    overageOptCustom: "Custom (Family-defined agreement)",
    covenantQuietNoteLabel: "Quiet Hours & Staggering Note",
    btnSaveCovenant: "Save Covenant",
    diplomacyTitle: "Gentle Message Templates",
    scopePrivateFirst: "Private DM First",
    scopeGroupNeutral: "Neutral Group Update",
    diplomacyScenarioLabel: "Choose Scenario",
    scenBudgetNudge: "Gentle Personal Budget Pace Nudge",
    scenRenewal: "Neutral Subscription Renewal Reminder",
    scenPoolBroadcast: "Neutral Group Pool Waterline Update",
    scenCooldown: "Pre-Removal 12-Month Cooldown Check",
    scenHandover: "Polite Concurrency Slot Handover Request",
    btnCopyDiplomacy: "Copy Message",
    btnSendToChat: "Post to Active Room",

    whTitle: "External Notifications",
    whDesc: "Get offline alerts on Telegram, Discord, Feishu, DingTalk, WeCom, or any HTTPS Webhook.",
    btnAddWebhook: "+ Add Channel",
    whZeroPiiNote: "Sends only event status, remaining %, and reset time — never emails, names, code, or chat text.",
    whChannelLabel: "Channel Type",
    whChanGeneric: "Generic Webhook (HTTPS JSON)",
    whChanTelegram: "Telegram Bot",
    whChanFeishu: "Feishu / Lark Bot",
    whChanDingtalk: "DingTalk Bot",
    whChanWecom: "WeCom Bot",
    whChanDiscord: "Discord Webhook",
    whLabelField: "Channel Label",
    whLabelPlaceholder: "e.g. Family Alerts Bot",
    whUrlLabel: "HTTPS Target URL",
    whUrlPlaceholder: "https://example.com/webhook or https://api.telegram.org/bot.../sendMessage",
    whSecretLabel: "HMAC Secret / Telegram Chat ID (Optional)",
    whSecretPlaceholder: "HMAC secret or Telegram group chat_id",
    whCooldownLabel: "Cooldown (sec, 30-86400)",
    whEventsLabel: "Subscribed Events",
    whEvGrantCreated: "Vote Created",
    whEvGrantDecided: "Vote Decided",
    whEvPoolThreshold: "Pool Threshold",
    whEvReconAlert: "Recon Drift Alert",
    whEvQuotaReset: "Quota Reset Refill",
    whEvCreditsDrop: "Paid Credits Drop",
    whEvSlotReady: "Slot Queue Ready",
    whEvRenewal: "Renewal Reminder",
    whEvPolicyViolation: "Policy Violation Alert",
    whEvIntegrityAlert: "Plugin Integrity Alert",
    whEvForensicsAlert: "Safety Forensics Alert",
    btnSaveWebhook: "Save Channel",
    whEmpty: "No external channels configured yet. Owners can add Webhook, Telegram, Feishu, DingTalk, WeCom, or Discord.",
    whMemberReadOnly: "External channels are managed by the Owner. You can enable browser desktop alerts on the right.",
    whEnabledTag: "Enabled",
    whDisabledTag: "Disabled",
    whBtnTest: "Test Ping",
    whBtnToggleOff: "Disable",
    whBtnToggleOn: "Enable",
    whBtnDelete: "Delete",
    whCooldownShortPrefix: "Cooldown ",
    whCooldownShortSuffix: "s",

    browserNotifyTitle: "Browser Alerts & Quiet Hours",
    browserNotifyDesc: "Gentle background desktop alerts for votes, slot turns, and new chat messages.",
    notifyOffPill: "Off",
    notifyOnPill: "Desktop Alerts On",
    notifyDeniedPill: "Permission Denied",
    notifyUnsupportedPill: "Unsupported",
    browserNotifySwitchDesc: "Allow browser desktop notifications",
    btnEnableBrowserNotify: "Enable Alerts",
    btnDisableBrowserNotify: "Disable Alerts",
    dndEnableLabel: "Enable Local Quiet Hours",
    btnFocusMute1h: "Focus Mute 1h",
    btnCancelFocusMute: "End Focus Mute",
    dndStartLabel: "Start Time",
    dndEndLabel: "End Time",
    dndStatusActive: "Quiet hours active — desktop popups silenced; in-page badges keep updating.",
    dndStatusIdle: "Outside quiet hours — gentle browser alerts allowed.",

    ownerLockedTitle: "Owner Insights Locked",
    ownerLockedDesc: "Per-member model breakdown, usage trends, audit logs, and version controls require the Owner Master Key.",
    ownerLockedBadge: "Owner Only",
    trendsTitle: "Usage Trends",
    trendsDesc: "Hourly and daily family usage history; visible to Owner only.",
    trendsEmpty: "No usage records in the last 30 days.",
    trendsAria: "30-day usage trend chart",
    modelsTitle: "Member Model Breakdown",
    modelsDesc: "Per-member model share across devices (zero chat content); visible to Owner only.",
    modelsLockedHint: "Unlock with the Owner Master Key to view member model breakdown.",
    member30dSuffix: " (30d total)",

    eventsTitle: "Usage Log & Export",
    eventsDesc: "Filter synced usage events by member, pool, or date and export locally as CSV or JSON.",
    btnExportCsv: "Export CSV",
    btnExportJson: "Export JSON",
    btnLoadEvents: "Query Events",
    evFilterMemberAria: "Filter by member",
    evFilterBucketAria: "Filter by pool",
    evFilterFromAria: "From date",
    evFilterToAria: "To date",
    filterAllMembers: "All Family Members",
    filterAllBuckets: "All Quota Windows",
    thEvTime: "Occurred (Local Time)",
    thEvMember: "Member",
    thEvBucket: "Pool & Limit Window",
    thEvTokensCost: "Tokens / Cost",
    thEvDetail: "Details / Status",
    eventsEmpty: "Click “Query Events” to load usage records.",
    eventsNoneRecorded: "No usage records match the current filter.",
    btnPrevPage: "Prev",
    btnNextPage: "Next",
    pageLabelFmt: "Page {n}",
    pricingPriced: "Priced",
    pricingProvisional: "Estimated",
    eventBlobLocked: "Locked",

    priceTitle: "Model Pricing & Calibration",
    priceDesc: "Maintain model rates for fair share estimates and automatic pool calibration.",
    btnAddPrice: "+ Edit Rate",
    priceModelLabel: "Model Name",
    priceGroupLabel: "Quota Pool",
    priceInLabel: "Input ($/1M)",
    priceOutLabel: "Output ($/1M)",
    priceCrLabel: "Cache Rd ($/1M)",
    priceCwLabel: "Cache Wr ($/1M)",
    btnSavePrice: "Save Rate",
    thPriceModel: "Model",
    thPriceGroup: "Pool",
    thPriceRates: "In / Out / CacheRd ($/1M)",
    priceEmpty: "Using built-in model rates. Click + Edit Rate to add or adjust a model.",
    calibManagerSubhead: "Full-Pool USD Reference Baselines (Manual Pin or Auto Calibration)",
    calibManagerHint: "Defaults: $800 weekly / $200 5h. Google AI Ultra 20x weekly pools typically calibrate around $1,500–$2,100 (~$400 on Ultra 5x). Manual USD overrides lock the baseline and recompute live shares immediately; Reset restores rolling auto-calibration.",
    calibSampleUnit: " samples",
    calibStatusCalibrated: "Calibrated",
    calibStatusLearning: "Calibrating",
    calibStatusManual: "Manual Pin",
    calibStatusDefault: "Default Baseline",
    calibDefaultRefPrefix: "Default ",
    calibUsdInputAria: "Full-pool USD baseline",
    btnCalibSetUsd: "Set USD",
    btnCalibResetAuto: "Reset Auto",

    auditTitle: "Admin Activity Log",
    auditDesc: "Logs member changes, quota updates, device revocations, and key rotations.",
    btnRefreshAudit: "Refresh Log",
    thAuditTime: "Time (Local)",
    thAuditAction: "Action",
    thAuditActor: "Actor Seat",
    thAuditRev: "Rev",
    auditEmpty: "No activity recorded yet.",

    integrityWhitelistTitle: "Trusted Plugin Builds",
    integrityWhitelistDesc: "Optional list of trusted plugin build hashes (one per line); leave empty to allow any build.",
    integrityHashesInputLabel: "Trusted build hashes (one per line, max 16)",
    integrityHashesPlaceholder: "Paste one build hash per line, or leave empty",
    btnSaveIntegrityHashes: "Save Whitelist",
    minVersionTitle: "Minimum Plugin Version",
    minVersionDesc: "Older plugin versions will be asked to upgrade before syncing; leave empty to disable.",
    minVersionUnset: "Disabled",
    minVersionPlaceholder: "e.g. 0.7.0 (empty to disable)",
    btnClearMinVersion: "Clear Gate",
    btnSaveMinVersion: "Save Min Version",

    footerNote: "agy-family-control v0.9.2 · Family AI Quota Console",

    relResettingSoon: "resetting soon",
    relInMinutesPrefix: "in ",
    relInMinutesSuffix: "m",
    relInHoursMiddle: "h ",
    relInHoursSuffix: "m",
    relInDaysMiddle: "d ",
    relInDaysHoursSuffix: "h",
    relInDaysSuffix: "d",

    modalPinTitle: "Set 6-Digit Personal PIN",
    modalPinDesc: "Members use this 6-digit PIN to claim their seat for voting, slots, and chat.",
    modalPinInputLabel: "6-Digit Numeric PIN",
    modalPinGenBtn: "Generate Random 6-PIN",
    modalPinCopyGuideBtn: "Copy Sign-In Guide",
    modalPinSaveBtn: "Save PIN",
    modalRemoveTitle: "Destructive Action: Remove Family Seat",
    modalRemoveCooldownWarn: "CRITICAL WARNING (Google Play 12-Month Cross-Family Cooldown): Removing a member from a Google Family Group prevents them from joining any other family group for 12 months (only rejoining the original group is allowed). This also revokes their devices and frees one of the 6 seat slots.",
    modalRemoveCheckLabel: "I have discussed the 12-month Google Play cross-family cooldown with this member and confirm seat removal.",
    modalRemoveConfirmBtn: "Permanently Remove Seat",
    modalRestrictTitle: "Confirm Restricting Seat to 0%",
    modalRestrictDesc: "Restricting sets Antigravity quotas to 0%, blocks usage automatically, and revokes voting rights.",
    modalRevokeDeviceTitle: "Confirm Remote Device Revocation",
    modalRevokeDeviceDesc: "Revoking stops this device from syncing immediately; re-enroll with a new code to restore.",
    modalTransferTitle: "Two-Step Confirmation: Transfer Family Owner",
    modalTransferDesc: "Transfers ownership to the selected active authorized seat (promoting them to Admin). Hand over or rotate the Owner Master Key offline afterward.",
    modalRevokeSessionsTitle: "Confirm Revoking All Web Sessions",
    modalRevokeSessionsDesc: "Immediately invalidates all active web sessions and unused claim links.",
    modalBackupTitle: "Mandatory Offline Backup: Dual Keys & Family ID",
    modalBackupWarn: "Plaintext keys are never saved on the server and cannot be recovered if lost. Back them up now.",
    modalBackupExportBtn: "Export .txt Backup Card",
    modalBackupCheckLabel: "I have backed up these keys securely offline.",
    modalBackupDoneBtn: "Backup Confirmed · Continue",
    modalFamilyNameTitle: "Set Family Group Name",
    modalFamilyNameLabel: "Family Display Name",
    modalBindDeviceTitle: "Bind Additional Seat to Shared Computer",
    modalBindDeviceDesc: "A shared computer can bind multiple family seats so each account reports independently.",
    modalDirectApproveTitle: "Owner Direct Approval Override",
    modalDirectApproveDesc: "Direct approval skips remaining votes, takes effect immediately, and is logged.",

    demoFamilyName: "Starlight Family AI Group",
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

    keysPending: "This family exists but key login is not enabled. The administrator must sign in with the deployment token and set up both keys in the Keyring.",
    keySetupGuide: "To enable web login, unlock with the original family creation key, generate a pair, back it up and save. Existing devices stay bound. Use the saved family key for new devices and member sign-ins.",
    originalKeyLabel: "Original family creation key (decryption only)",
    wrongVaultKey: "Cannot decrypt family data. Check the family ID and original key. No keys were changed.",
    wrongFamilyKey: "Use the last saved family key for member login, or switch to the owner tab for an owner key.",
    wrongOwnerKey: "Use the owner master key for owner login, or switch to the member tab for a family key.",
    msgInvalidAdminToken: "Deployment token rejected. Use the deployment token here, not a family or owner key.",
    keyGroupMismatch: "The returned family differs from the selection. Check the family ID.",
    msgEnterAdminToken: "Enter your Family Shared Key, Owner Master Key, or Admin Token below, or open Offline Demo.",
    msgApiStatusPrefix: "Dashboard API status: ",
    msgApiStatusTip: " (Tip: click Demo Preview to explore the full UI offline)",
    msgTokenTooShort: "Key or token looks too short — please paste the full value.",
    msgTokenSaved: "Checking login credentials…",
    msgTokenCleared: "Signed out and zeroized all keys and sessions from browser memory.",
    msgPasskeyGenerated: "Back up this draft creation key. Web login requires a separate setup after creating the family.",
    msgVaultLocked: "Keyring locked and keys cleared from memory.",
    msgVaultExtended: "Keyring auto-lock extended by 15 minutes.",
    msgNeedIdAndPasskey: "Enter both Family ID and Family Key.",
    msgVaultUnlocked: "Keyring unlocked and data decrypted locally.",
    msgDualKeysSaved: "Dual keys saved. Keep your offline backup safe.",
    msgDualKeysFail: "Failed to provision/rotate dual keys: ",
    msgSeatClaimOk: "Seat verified. You can now vote on overrides, reserve slots, and join encrypted chat.",
    msgSeatClaimFail: "Seat verification failed: ",
    msgHandoffExpired: "Seat claim link expired or already used. Re-open from the plugin or enter your 6-digit PIN.",
    msgPinSaved: "Saved 6-digit personal PIN.",
    msgPinInvalid: "Please enter an exact 6-digit numeric PIN.",
    msgBootstrapOk: "Family Hub initialized. Please complete offline key backup.",
    msgBootstrapFail: "Bootstrap failed: ",
    msgEnrollFail: "Failed to issue enrollment code: ",
    msgEnrollCopied: "Copied one-time enrollment code to clipboard.",
    msgJoinUriCopied: "Invitation copied. Send the passkey separately.",
    msgEnrollRevoked: "Enrollment code revoked.",
    msgStatusCardCopied: "Copied anonymized quota status card for WeChat / QQ / Telegram / Discord.",
    msgGrantDemoOk: "Demo: Vote recorded.",
    msgGrantLiveOk: "Vote recorded and synced live to family members.",
    msgGrantWithdrawn: "Grant request withdrawn.",
    msgGrantFail: "Grant vote failed: ",
    msgVotingSettingsSaved: "Voting rules saved.",
    msgChatRoomCreated: "Group chat created.",
    msgChatMemberUpdated: "Group members updated.",
    msgChatFail: "Group chat action failed: ",
    msgChatLimitMax6: "A group chat room can include at most 6 family members.",
    msgPolicyDemoOk: "Demo: Member quota policy updated.",
    msgPolicyLiveOk: "Member and quota policy saved and synced.",
    msgPolicyFail: "Policy update failed: ",
    msgBatchPolicyNoAuth: "No authorized family seats found yet. Add or authorize a seat first.",
    msgRecommendedPolicyFilled: "Filled recommended 3-stage elastic defaults (25% base / 35% elastic ≥60% / 40% tail >50%). Click Save to apply.",
    msgCalibSaved: "Full-pool USD baseline updated and live quota shares recomputed.",
    msgCalibResetOk: "Restored automatic rolling calibration for this quota pool.",
    msgCalibInvalidUsd: "Please enter a valid full-pool USD baseline ($1 – $20,000).",
    msgCalibFail: "Pool calibration update failed: ",
    msgMemberRemoved: "Family seat permanently removed.",
    msgDeviceUpdated: "Device status/binding updated.",
    msgNeedValidBlindId: "Unlock keyring to enter an email, or paste an anonymous seat ID.",
    msgMemberFail: "Member operation failed: ",
    msgEventsFail: "Failed to load events: ",
    msgExportedOk: "Exported locally decrypted reconciliation file.",
    msgLedgerSaved: "Family ledger, covenant, and display name encrypted & saved.",
    msgLedgerLocked: "Unlock your local keyring first before saving encrypted ledger or covenant.",
    msgRenewalNotified: "Neutral zero-PII renewal reminder sent to configured webhooks.",
    msgDiplomacyCopied: "Copied gentle message template (private DM first recommended).",
    msgWebhookSaved: "Zero-PII external notification channel saved.",
    msgWebhookDeleted: "Notification channel removed.",
    msgWebhookTestOk: "Test ping delivered successfully.",
    msgWebhookTestFail: "Test ping failed — verify HTTPS URL or Telegram Bot Token/Chat ID.",
    msgSlotReserved: "Slot reserved in cooperative queue.",
    msgSlotReleased: "Slot reservation released.",
    msgSlotGraceSent: "Gentle handover grace request sent to active heavy-task member.",
    msgPriceSaved: "Dynamic price catalog saved and version bumped.",
    msgOwnerTransferred: "Ownership transferred. Hand over or rotate the Owner Master Key offline.",
    msgSessionsRevoked: "All web sessions revoked.",
    msgMemberEcdhSaved: "Registered this device's private chat key.",
    msgAutoLocked: "Auto-locked after inactivity; keys cleared from memory.",
    msgCopiedGeneric: "Copied to clipboard.",
    msgIntegrityHashesSaved: "Trusted plugin build whitelist saved.",
    msgIntegrityHashesInvalid: "Enter one 64-char build hash per line, or leave empty to clear.",
    chatRekeyBannerText: "Room membership changed — refresh room keys before sending new messages.",
    btnChatRekeyRoom: "Refresh Room Keys",
    msgChatRekeyOk: "Room keys refreshed.",
    btnChatRefreshKeys: "Refresh Room Keys",
    modalReplaceEcdhTitle: "Replace Chat Device Key?",
    modalReplaceEcdhDesc: "Registering this device replaces your previous chat key. Private room owners will need to refresh room keys for this device.",
    trendsRangeAria: "Trend time range",
    range24h: "24h",
    range7d: "7d",
    range30d: "30d",
    chartTapHint: "Tap or click any point to inspect details",
    trends24hEmpty: "No 24-hour records available yet — switch to 7d or 30d view.",
    chartShareOfRange: "Share ",
    btnSyncPricingNow: "Sync Pricing Now",
    msgPricingSyncing: "Syncing latest model pricing…",
    msgPricingSyncUpdated: "Pricing catalog synced — updated models: ",
    msgPricingSyncNotModified: "Pricing catalog is already up to date.",
    msgPricingSyncCooldown: "Pricing sync is in cooldown — retry later or add a manual override.",
    msgPricingSyncFail: "Pricing sync failed: ",
    msgMinVersionSaved: "Minimum plugin version updated.",
    msgMinVersionInvalid: "Enter a valid version (e.g. 0.7.0), or leave empty to disable.",
    msgEpochRotatedOk: "New encryption epoch activated and old sessions signed out. Keep your backup safe.",
    forensicsAlerts7dLabel: "7d Safety Alerts",
    forensicsSoloFlaggedLabel: "Burn-Rate Outliers",
    forensicsDrops14dLabel: "14d Drop Samples",
    forensicsVersionBlockedLabel: "Outdated Devices",
    forensicsBucketRollback: "Usage Rollback",
    forensicsSessionWipe: "Session Cleared",
    forensicsPayloadAnomaly: "Report Anomaly",
    forensicsLockBypassed: "Guardrail Bypass",
    forensicsVersionDowngrade: "Version Downgrade",
    forensicsSoloRate: "Burn-Rate Outlier",
    forensicsDropIntersection: "Drop Suspect",
    forensicsAttestNonceMismatch: "Device Check Failed",
    forensicsHooksHashMismatch: "Hooks Config Mismatch",
    forensicsIntegrityOmitted: "Integrity Unverified",
    memberDetailExpandAria: "Expand or collapse member detail panel",
    memberDetailLoading: "Loading member details and devices…",
    memberDetailError: "Failed to load member detail: ",
    memberDetailBucketsTitle: "4-Bucket Usage & Policy",
    memberDetailCadenceTitle: "Activity Cadence & Devices",
    memberDetailDevicesTitle: "Bound Devices & Version Health",
    memberDetailForensicsTitle: "Safety & Integrity Alerts",
    memberDetailModelsTitle: "Model Distribution",
    memberDetailLockedBucket: "Locked",
    memberDetailNoDevices: "No devices bound to this seat yet.",
    memberDetailNoForensics: "No safety or integrity alerts for this seat.",
    memberDetailNoModels: "No model distribution recorded for this seat yet.",
    memberDetailOwnerOnlyModels: "Owner Master Key required to view model mix.",
    memberDetailRefreshBtn: "Refresh",
    versionRecoveryTitle: "Plugin Update Required",
    versionRecoveryDesc: "This plugin is below the family minimum version. Update to resume sync.",
    soloRateLabel: "30d Solo $/1% Calibration: ",
    dropIntersectLabel: "14d Drop Intersection Hits: ",
    detailBucketPeakPrefix: "Peak: ",
    weeklyPolicyShort: "7d ",
    policyModeLabel: "Allocation mode",
    policyModeAuto: "Auto-split remainder",
    policyModeFixed: "Fixed guaranteed share",
    policyModeExcluded: "Excluded (0%)",
    policyEffectiveModeLabel: "Effective timing",
    policyEffectiveNextWindow: "Next reset window (recommended)",
    policyEffectiveImmediate: "Apply immediately",
    policyEffectiveForcedImmediate: "Restricted seats always apply immediately",
    btnAutoSplitSeats: "Auto-split by active seats",
    btnPreviewPolicyDiff: "Preview allocation",
    policyPreviewTitle: "Share Allocation Preview",
    policyPreviewDesc: "Review exact before/after shares (total <= 1,000,000 ppm). Ordinary reductions default to next reset window to avoid mid-window lockouts.",
    policyPreviewLoading: "Computing allocation preview…",
    policyPreviewEmpty: "No allocation changes detected.",
    policyPreviewThMember: "Member",
    policyPreviewThBucket: "Bucket",
    policyPreviewThMode: "Mode",
    policyPreviewThDiff: "Share diff",
    policyPreviewThUsage: "Current used",
    policyPreviewThImpact: "Impact",
    policyPreviewImpactOk: "Safe",
    policyPreviewImpactRestrict: "Would restrict immediately",
    policyPreviewConfirmReduce: "I have reviewed the warnings above (fixed share change or immediate restriction) and confirm saving.",
    policyPreviewBtnApply: "Confirm & save policy",
    policyPreviewWarnFixedExceeds: "Sum of fixed shares exceeds 100% (1,000,000 ppm). Lower fixed shares before saving.",
    policyPreviewWarnNoAutoHeadroom: "Fixed shares consume 100%; auto-split seats have 0% remaining headroom.",
    policyPreviewWarnImmediateOver: "One or more members already exceed the proposed ceiling. Immediate mode will block them now; next reset window is recommended.",
    policyPreviewWarnFixedReduced: "This change reduces one or more fixed shares. Confirm before applying.",
    policyPreviewFail: "Allocation preview failed: ",
    policyTagFixed: "Fixed",
    policyTagExcluded: "0% excl",
    policyTagNextWindowPrefix: "Next→",
    policyErrFixedExceedsPool: "Fixed shares exceed 100% (1,000,000 ppm). Lower fixed shares before saving.",
    enrollSeatHintPrefix: "Active authorized seats: ",
    enrollSeatHintSplit: "Auto-split preview: ",
    enrollSeatHintPreserved: "Explicit fixed shares and 0% excluded seats are preserved; exact integer total is 1,000,000 ppm.",
    verifDevicesLabel: "Device coverage: ",
    verifOfficialSampleLabel: "Official sample: ",
    verifLastUploadLabel: "Last upload: ",
    verifThroughLabel: "Verified through: ",
    verifPendingSelfNotice: "Your device has pending usage sync; current pool usage is provisional until upload completes.",
    verifPendingNeutralNote: "Some devices have pending sync; current pool usage is provisional.",
    pricingValuationOwnerNote: "Owner-only: reference rates & valuation source badges are internal weight estimates only, not actual billing charges.",
    btnRetireDevice: "Retire device",
    deviceStatusRetired: "Retired (ledger preserved)",
    modalRetireDeviceTitle: "Retire Offline Device",
    modalRetireDeviceDesc: "Retiring removes this offline device from pool sync verification expectations while keeping all historical usage ledger records intact.",
    msgDeviceRetired: "Device marked as retired; historical usage ledger preserved.",
    btnHistoricalAdjustment: "Historical Adjustment",
    modalAdjTitle: "Historical Usage Adjustment (Preview & Apply)",
    modalAdjDesc: "Preview affected windows read-only with fork-dedup vs pricing-revaluation deltas separated. Applying uses a single idempotent batch ID so duplicates never deduct twice.",
    adjReasonLabel: "Adjustment reason",
    adjReasonBoth: "Fork dedup + pricing revaluation (recommended)",
    adjReasonForkDedup: "Fork / cross-endpoint dedup only",
    adjReasonPricing: "Pricing revaluation only",
    adjReasonBackfill: "Manual backfill reconciliation",
    btnAdjPreview: "Preview adjustment",
    btnAdjApply: "Apply adjustment",
    adjLoadingPreview: "Generating read-only adjustment preview…",
    adjEmpty: "No historical windows require adjustment.",
    adjSummaryWindows: "Affected windows",
    adjSummaryBeforeAfter: "Before → After",
    adjSummaryForkDelta: "Fork dedup delta",
    adjSummaryPricingDelta: "Pricing reval delta",
    adjRevalNotNewSpendNote: "Note: pricing revaluation reflects reference rate updates only and is never counted as new spend. A pre-correction snapshot is preserved.",
    adjThMember: "Member",
    adjThBucket: "Bucket",
    adjThWindow: "Reset window",
    adjThPpmDiff: "Share delta",
    adjThForkDelta: "Fork dedup",
    adjThPricingDelta: "Pricing reval",
    adjThEvents: "Events",
    adjAppliedOk: "Historical adjustment applied (snapshot preserved). Affected windows: ",
    adjAlreadyApplied: "This adjustment batch was already applied — skipped without duplicate deduction.",
    adjFail: "Historical adjustment failed: ",
    btnToggleLegacyFamilyId: "Legacy key? Enter Family ID",
    btnCopyPortableKey: "Copy single-string login key",
    msgPortableKeyCopied: "Copied self-contained login key (includes family ID). Paste this single string to sign in next time.",
    siteAdminFamiliesTitle: "Multi-Family Site Admin",
    siteAdminSelectFamilyAria: "Select hosted family",
    btnSiteAdminRenameFamily: "Local Label",
    btnSiteAdminNewFamily: "+ New Family",
    modalRenameFamilyAliasTitle: "Set Local Family Label (Browser-Only)",
    modalRenameFamilyAliasDesc: "Stored strictly in this browser to help you tell families apart; never uploaded to the server.",
    modalRenameFamilyAliasLabel: "Local label (leave blank for default numbering)",
    btnSave: "Save",
    msgFamilyAliasSaved: "Local family label saved.",
    modalNewFamilyTitle: "Create New Family (Multi-Family Hub)",
    modalNewFamilyDesc: "Creates an isolated E2EE family on this same site with a self-contained single-string key — no extra domain or container needed.",
    btnCreateFamilySubmit: "Create Family",
    msgFamilyCreatedOk: "New family created! Complete offline backup first, then configure Dual Keys.",
    msgFamilyCreateFail: "Failed to create family: ",
    msgLegacyKeyNeedFamilyId: "This hub hosts multiple families. Enter the Family ID for a legacy key, or use a self-contained single-string key.",
    authDetectOwnerPrefix: "Family detected (",
    authDetectOwnerSuffix: ") · Owner Master Key — click to enter directly.",
    authDetectFamilyPrefix: "Family detected (",
    authDetectFamilySuffix: ") · Family Shared Key — click to enter directly.",
    authDetectLegacyHint: "Legacy key detected (no embedded family ID). Enter the Family ID below, or copy a single-string key from Keyring after signing in.",
  },
};

// ============================================================================
// Bilingual Localized Error Dictionary (U25)
// ============================================================================
const ERROR_CODE_DICTIONARY = {
  invalid_admin_token: { zh: "管理员令牌无效，请核对完整内容。", en: "Invalid admin token. Please check and retry." },
  admin_token_required: { zh: "此操作仅限部署管理员令牌（站长）执行。", en: "Deployment Admin Token (site operator) is required." },
  family_already_exists: { zh: "该家庭组 ID 已存在，请更换后重试。", en: "That Family ID already exists." },
  family_not_found: { zh: "未找到指定的家庭组。", en: "Requested family was not found." },
  invalid_family_id: { zh: "家庭组 ID 格式无效（需标准 UUID）。", en: "Invalid Family ID format (canonical UUID expected)." },
  invalid_family_key_proof: { zh: "家庭共享密钥校验失败，请确认口令与家庭组 ID 匹配。", en: "Family Shared Key verification failed." },
  invalid_owner_key_proof: { zh: "主号管理员密钥校验失败，请核对主号密钥。", en: "Owner Master Key verification failed." },
  admin_required: { zh: "该操作仅限家庭主号或管理员执行。", en: "This action requires family Admin/Owner permission." },
  owner_key_required: { zh: "此区域仅限主号查看，请使用主号管理员密钥解锁。", en: "Owner Master Key required to access this view." },
  account_not_authorized: { zh: "您的席位尚未获授权或处于受限状态，无权执行此操作。", en: "Your seat is not authorized or is currently restricted." },
  seat_claim_required: { zh: "请先认领您的家庭席位（免 PIN 直达链接或 6 位 PIN）。", en: "Please claim your family seat first (PIN-less link or 6-digit PIN)." },
  family_seat_limit_exceeded: { zh: "家庭组已达 Google One 上限 6 个席位，请先移除空置席位再添加。", en: "Google One 6-seat family limit reached. Remove a seat first." },
  last_admin_cannot_be_demoted: { zh: "无法降级或停用最后一位活跃管理员，请先指定另一位管理员。", en: "Cannot demote or pause the last active admin." },
  last_admin_cannot_be_removed: { zh: "无法移除最后一位活跃管理员。", en: "Cannot remove the last active admin." },
  transfer_owner_before_removal: { zh: "当前席位为家庭主号，请先在密钥箱中移交主号所有权后再移除。", en: "Transfer family ownership before removing the Owner seat." },
  burst_below_allocated: { zh: "弹性上限 (Burst Cap) 不能低于保底比例 (Floor)。", en: "Burst cap cannot be lower than guaranteed floor." },
  tail_burst_below_allocated: { zh: "尾盘放宽上限不能低于保底份额。", en: "Tail burst cap cannot be lower than base guaranteed share." },
  tail_burst_below_burst: { zh: "尾盘放宽上限不能低于常规弹性上限。", en: "Tail burst cap cannot be lower than regular elastic burst cap." },
  allocated_sum_exceeds_pool: { zh: "全体家庭成员该窗口保底比例之和超过 100%，请调低后保存。", en: "Sum of guaranteed floors across members exceeds 100%." },
  no_authorized_members: { zh: "当前没有可批量应用策略的已授权成员。", en: "No authorized members available for batch policy update." },
  invalid_calibration_payload: { zh: "满池美元基准参数无效，请输入合理数值。", en: "Invalid pool calibration baseline payload." },
  pin_locked: { zh: "PIN 码连续输错过多，已临时锁定，请稍后再试。", en: "Too many invalid PIN attempts. Seat temporarily locked." },
  invalid_member_pin: { zh: "6 位个人 PIN 码不正确，请核对后重试。", en: "Incorrect 6-digit personal PIN." },
  pin_not_set: { zh: "该席位尚未设置 6 位 PIN 码，请联系主号在席位矩阵中配置。", en: "No 6-digit PIN configured for this seat yet. Ask the Owner to set one." },
  invalid_or_expired_handoff: { zh: "免 PIN 认领直达链接已过期或已被使用，请从插件重新打开。", en: "PIN-less Seat Claim Link expired or already used." },
  pending_grant_already_exists: { zh: "该席位在此窗口已有进行中的提额投票，请等待表决完成或先撤回。", en: "A pending override vote already exists for this seat and window." },
  grant_already_decided: { zh: "该提额申请已完成裁决，无法重复操作。", en: "This override vote has already been decided." },
  grant_expired: { zh: "该提额申请已超时失效。", en: "This override vote has expired." },
  cannot_withdraw_other_grant: { zh: "仅申请人本人或主号管理员可撤回该提额申请。", en: "Only the requester or an admin can withdraw this grant." },
  cannot_request_grant_for_other_member: { zh: "普通成员仅可为本人认领的席位发起提额申请。", en: "Members can only request overrides for their own claimed seat." },
  invalid_webhook_url: { zh: "推送地址不合规：仅允许公网 HTTPS，禁止内网 / 本地回环地址 (SSRF 防护)。", en: "Invalid webhook URL: public HTTPS required (private/loopback blocked)." },
  unsupported_webhook_channel: { zh: "不支持的推送渠道类型（支持 Generic / Telegram / 飞书 / 钉钉 / 企业微信 / Discord）。", en: "Unsupported webhook channel (supported: generic, telegram, feishu, dingtalk, wecom, discord)." },
  client_upgrade_required: { zh: "客户端插件版本低于家庭最低要求，请升级至最新版本后重试。", en: "Plugin version is below the family minimum client version. Please upgrade." },
  room_version_changed: { zh: "房间密钥版本已变更，请刷新群聊列表后重试。", en: "Room key version changed concurrently. Refresh and retry." },
  room_keys_required: { zh: "私有群聊需要为全体当前成员封装房间密钥。", en: "Private rooms require wrapped keys for all current members." },
  https_required: { zh: "服务端强制要求 HTTPS 加密传输。", en: "HTTPS transport is strictly required." },
  origin_forbidden: { zh: "请求来源 Origin 校验未通过。", en: "Request Origin validation failed." },
  webhook_limit_exceeded: { zh: "已达推送渠道数量上限，请删除旧渠道后再添加。", en: "Maximum webhook channel limit reached." },
  chat_room_member_limit_exceeded: { zh: "单个加密群聊最多仅支持 6 位成员。", en: "Chat rooms are limited to 6 family members." },
  not_a_room_member: { zh: "您不在该私有加密群聊的成员列表中。", en: "You are not a member of this private chat room." },
  invalid_timestamp_drift: { zh: "本机系统时钟与服务端偏差超过 60 秒，请校准 Windows 系统时间。", en: "Local clock drift exceeds 60 seconds. Please sync system time." },
  member_not_found: { zh: "未找到指定的家庭成员席位。", en: "Family member seat not found." },
  enroll_code_not_found: { zh: "未找到该绑定码或已被消费。", en: "Enrollment code not found or already consumed." },
  preview_hash_mismatch: { zh: "预览摘要已过期或内容发生变化，请重新生成预览后再应用。", en: "Preview hash mismatch — please refresh the preview before applying." },
  adjustment_already_applied: { zh: "该历史修正批次已应用过，未重复扣减。", en: "Adjustment batch was already applied." },
  sample_stale: { zh: "本池官方余额样本过旧，请先刷新配额后再试。", en: "Official pool sample is stale. Refresh quota first." },
  device_retired: { zh: "该设备已标记退役，无法执行远程刷新。", en: "This device is retired and cannot run remote refresh." },
  policy_fixed_exceeds_pool: { zh: "固定保底份额之和超过 100%（1,000,000 ppm）。", en: "Sum of fixed guaranteed shares exceeds 100% (1,000,000 ppm)." },
};

export function localizeErrorCode(codeOrMessage, lang = appState.locale, extra = null) {
  const key = String(codeOrMessage || "").trim();
  const entry = ERROR_CODE_DICTIONARY[key];
  let base = entry ? (lang === "en" ? entry.en : entry.zh) : key;
  if (key === "pin_locked" && extra && Number(extra.retryAfterSec) > 0) {
    const secs = Math.ceil(Number(extra.retryAfterSec));
    base += lang === "en" ? " (Retry in " + secs + "s)" : "（请 " + secs + " 秒后再试）";
  }
  return base;
}

const AUDIT_ACTION_LABELS = {
  member_upserted: { zh: "新增/更新席位", en: "Member Upserted" },
  member_updated: { zh: "修改席位属性", en: "Member Updated" },
  member_removed: { zh: "移除家庭席位", en: "Seat Removed" },
  owner_transferred: { zh: "移交主号所有权", en: "Owner Transferred" },
  sessions_revoked: { zh: "注销网页会话", en: "Sessions Revoked" },
  device_revoked: { zh: "吊销设备凭证", en: "Device Revoked" },
  device_binding_updated: { zh: "变更设备席位绑定", en: "Device Binding Changed" },
  policies_updated: { zh: "调整配额策略", en: "Policies Updated" },
  enroll_code_revoked: { zh: "撤销绑定码", en: "Enroll Code Revoked" },
  voting_settings_updated: { zh: "更新投票规则", en: "Voting Rules Updated" },
  grant_withdrawn: { zh: "撤回提额申请", en: "Grant Withdrawn" },
  grant_admin_decided: { zh: "主号直接裁决提额", en: "Grant Admin Decided" },
  keys_rotated: { zh: "轮换双密钥", en: "Dual Keys Rotated" },
  family_ledger_updated: { zh: "更新加密台账/公约", en: "E2EE Ledger Updated" },
  price_catalog_updated: { zh: "更新动态价目表", en: "Price Catalog Updated" },
  webhook_created: { zh: "新增推送渠道", en: "Webhook Added" },
  webhook_updated: { zh: "修改推送渠道", en: "Webhook Updated" },
  webhook_deleted: { zh: "删除推送渠道", en: "Webhook Deleted" },
  pin_lockout_triggered: { zh: "触发 PIN 暴力锁定", en: "PIN Lockout Triggered" },
  integrity_hashes_updated: { zh: "更新构建完整性白名单", en: "Integrity Whitelist Updated" },
  min_client_version_updated: { zh: "更新最低版本门禁 (426)", en: "Min Client Version Updated" },
  key_epoch_rotated: { zh: "前向保密纪元轮换", en: "Forward-Secret Epoch Rotated" },
  chat_room_rekeyed: { zh: "重封私有群聊房间密钥", en: "Private Chat Room Rekeyed" },
  pricing_synced: { zh: "云端 ETag 价目同步", en: "Live ETag Pricing Synced" },
  member_pin_updated: { zh: "更新成员 6 位 PIN", en: "Member 6-PIN Updated" },
  pool_calibration_updated: { zh: "手动设定满池美元基准", en: "Pool USD Baseline Pinned" },
  pool_calibration_reset: { zh: "恢复满池自动校准", en: "Pool Auto-Calibration Restored" },
  device_retired: { zh: "退役离线设备（保留历史账本）", en: "Offline Device Retired" },
  historical_adjustment_applied: { zh: "应用历史用量修正批次", en: "Historical Usage Adjustment Applied" },
};

function formatAuditAction(actionEnum) {
  const entry = AUDIT_ACTION_LABELS[String(actionEnum || "")];
  if (!entry) return String(actionEnum || "-");
  return appState.locale === "en" ? entry.en : entry.zh;
}

// ============================================================================
// Persistent Local Preferences & Volatile RAM Keyring State
// ============================================================================
export function resolveInitialLocale() {
  try {
    const requested = typeof window !== "undefined" && new URLSearchParams(window.location.search).get("guide");
    if (requested === "en" || requested === "zh-CN") return requested;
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
    if (typeof localStorage !== "undefined") localStorage.setItem(LOCALE_STORAGE_KEY, lang);
  } catch { /* ignore */ }
}

function readBoolPref(key, fallback = false) {
  try {
    if (typeof localStorage !== "undefined") {
      const v = localStorage.getItem(key);
      if (v === "1") return true;
      if (v === "0") return false;
    }
  } catch { /* ignore */ }
  return fallback;
}

function writeBoolPref(key, val) {
  try {
    if (typeof localStorage !== "undefined") localStorage.setItem(key, val ? "1" : "0");
  } catch { /* ignore */ }
}

function readAutoLockMinutes() {
  try {
    if (typeof localStorage !== "undefined") {
      const n = Number(localStorage.getItem(AUTOLOCK_MIN_STORAGE_KEY) || "15");
      if (n === 15 || n === 30 || n === 60) return n;
    }
  } catch { /* ignore */ }
  return 15;
}

function writeAutoLockMinutes(mins) {
  try {
    if (typeof localStorage !== "undefined") localStorage.setItem(AUTOLOCK_MIN_STORAGE_KEY, String(mins));
  } catch { /* ignore */ }
}

function readDndPrefs() {
  const def = { enabled: false, start: "23:00", end: "08:00", focusMuteUntilMs: 0 };
  try {
    if (typeof localStorage !== "undefined") {
      const raw = localStorage.getItem(DND_STORAGE_KEY);
      if (raw) {
        const p = JSON.parse(raw);
        return {
          enabled: Boolean(p.enabled),
          start: typeof p.start === "string" && /^\\d{2}:\\d{2}$/.test(p.start) ? p.start : "23:00",
          end: typeof p.end === "string" && /^\\d{2}:\\d{2}$/.test(p.end) ? p.end : "08:00",
          focusMuteUntilMs: Number(p.focusMuteUntilMs || 0),
        };
      }
    }
  } catch { /* ignore */ }
  return def;
}

function writeDndPrefs(prefs) {
  try {
    if (typeof localStorage !== "undefined") localStorage.setItem(DND_STORAGE_KEY, JSON.stringify(prefs));
  } catch { /* ignore */ }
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
  } catch { /* ignore */ }
}

function persistTheme(theme) {
  try {
    if (typeof localStorage !== "undefined") localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch { /* ignore */ }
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
  } catch { /* ignore */ }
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
  } catch { /* ignore */ }
}

function readStashedHandoff() {
  try {
    return typeof sessionStorage !== "undefined"
      ? (sessionStorage.getItem(HANDOFF_STASH_SESSION_KEY) || "").trim()
      : "";
  } catch {
    return "";
  }
}

function writeStashedHandoff(token) {
  try {
    if (typeof sessionStorage === "undefined") return;
    const clean = String(token || "").trim();
    if (clean) sessionStorage.setItem(HANDOFF_STASH_SESSION_KEY, clean);
    else sessionStorage.removeItem(HANDOFF_STASH_SESSION_KEY);
  } catch { /* ignore */ }
}

function readViewMode() {
  try {
    if (typeof localStorage !== "undefined") {
      const v = localStorage.getItem(VIEW_MODE_STORAGE_KEY);
      if (v === "focused" || v === "all") return v;
    }
  } catch { /* ignore */ }
  return "focused";
}

function writeViewMode(mode) {
  try {
    if (typeof localStorage !== "undefined") localStorage.setItem(VIEW_MODE_STORAGE_KEY, mode);
  } catch { /* ignore */ }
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
  authKE2ee: null,
  dataKeyUnwrapped: false,
  epochKeys: new Map(),
  ownerUnlocked: false,
  ownerAuthProofHex: "",
  kOwnerWrap: null,
  adminEcdhPrivateKey: null,
  memberEcdhPrivateKey: null,
  memberEcdhPublicJwk: "",
  rawLoginSecret: "",
  rawLoginKind: "",
};

let appState = {
  locale: resolveInitialLocale(),
  viewMode: readViewMode(),
  activeNav: "sec-overview",
  authTabUserPicked: false,
  selectedAdminFamilyId: "",
  adminFamilies: [],
  isDemo:
    new URLSearchParams(
      typeof window !== "undefined" ? window.location.search : "",
    ).get("demo") === "1",
  authMode: "none",
  familyInfo: null,
  needsAdminAuth: false,
  needsBootstrap: false,
  keyringExpanded: null,
  autoLockMinutes: readAutoLockMinutes(),
  summary: null,
  trends: null,
  trendsRange: "30d",
  trendsSelectedIdx: -1,
  ownerModels: null,
  membersData: null,
  expandedMemberBlindId: "",
  memberDetailCache: new Map(),
  memberDetailRange: "7d",
  grants: [],
  votingSettings: { votingQuorumMode: "all", votingTtlMinutes: 30 },
  requiresAuthorizedSeatClaim: false,
  chatRooms: [],
  chatFamilyMembers: [],
  activeChatRoomId: "",
  chatMessages: [],
  chatUnreadByRoom: new Map(),
  chatRoomKeyCache: new Map(),
  slotQueue: [],
  enrollmentCodes: [],
  latestIssuedCodes: [],
  familyLedgerBlobs: { e2eeLedgerBlob: null, e2eeCovenantBlob: null, e2eeFamilyNameBlob: null },
  decryptedLedger: null,
  decryptedCovenant: null,
  decryptedFamilyName: "",
  webhooks: [],
  editingWebhookId: "",
  priceCatalog: { priceCatalogVersion: 1, entries: [] },
  pricingSyncStatusText: "",
  keyVersions: [],
  keyEpochs: [],
  minClientVersion: null,
  forensicsSummary: null,
  eventsLoaded: false,
  events: [],
  eventsCurrentCursor: null,
  eventsPageStack: [],
  eventsNextCursor: null,
  demoEvents: [],
  auditEvents: [],
  auditCurrentCursor: null,
  auditPageStack: [],
  auditNextCursor: null,
  editingMemberBlindId: "",
  editingMemberPrevEmailMasked: "",
  batchPolicyOnly: false,
  lastPolicySyncReceipt: null,
  violations: [],
  expectedClientHashes: [],
  privacyBlur: readBoolPref(PRIVACY_BLUR_STORAGE_KEY, false),
  anonymizedShareView: readBoolPref(ANON_VIEW_STORAGE_KEY, false),
  browserNotifyEnabled: readBoolPref(BROWSER_NOTIFY_STORAGE_KEY, false),
  dndPrefs: readDndPrefs(),
  pinLockoutUntilMs: 0,
  lastSyncedAtMs: 0,
  ws: null,
  wsState: "idle",
  wsReconnectAttempt: 0,
  wsReconnectAtMs: 0,
  wsReconnectTimer: null,
  wsKeepaliveTimer: null,
};

let lastMemberNameMap = new Map();
let lastMemberProfileMap = new Map();
let dashboardGeneration = 0;
let chatRequest = 0;
let lastVisibleRefresh = 0;
let lastActivityMs = Date.now();
let activeModalCloseCb = null;
let modalInvokingElement = null;
let modalHideClose = false;
let sectionObserver = null;
let authTabSetter = null;

// ============================================================================
// v0.5.0 Masked Email, Structured Permissions & Custom Tags Helpers (E2EE v2)
// ============================================================================
export function maskEmailPrefix3(email) {
  const normalized = String(email || "").trim().toLowerCase();
  const atIdx = normalized.lastIndexOf("@");
  if (atIdx <= 0 || atIdx >= normalized.length - 1) return "";
  const local = normalized.slice(0, atIdx);
  const domain = normalized.slice(atIdx + 1);
  if (!local || !domain || !domain.includes(".")) return "";
  const keepLen = local.length >= 4 ? 3 : local.length === 3 ? 2 : 1;
  return local.slice(0, keepLen) + "***@" + domain;
}

export function parseCustomTagsInput(raw) {
  const parts = String(raw || "")
    .split(/[,，;\\r\\n]+/)
    .map((s) => s.trim().slice(0, 24))
    .filter(Boolean);
  const out = [];
  const seen = new Set();
  for (const tag of parts) {
    if (seen.has(tag)) continue;
    seen.add(tag);
    out.push(tag);
    if (out.length >= 8) break;
  }
  return out;
}

export function normalizeMemberProfile(decObj, accessPolicy = "authorized") {
  const obj = decObj && typeof decObj === "object" ? decObj : {};
  const permsIn = obj.permissions && typeof obj.permissions === "object" ? obj.permissions : {};
  const antigravity =
    accessPolicy === "restricted"
      ? false
      : accessPolicy === "authorized"
        ? true
        : Boolean(permsIn.antigravity ?? true);
  const tagsRaw = Array.isArray(obj.tags) ? obj.tags : [];
  const tags = [];
  const seen = new Set();
  for (const raw of tagsRaw) {
    const clean = String(raw || "").trim().slice(0, 24);
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    tags.push(clean);
    if (tags.length >= 8) break;
  }
  return {
    v: 2,
    nickname: typeof obj.nickname === "string" ? obj.nickname.trim() : "",
    emailMasked: typeof obj.emailMasked === "string" ? obj.emailMasked.trim() : "",
    permissions: {
      antigravity,
      googleOne: Boolean(permsIn.googleOne),
      youtubePremium: Boolean(permsIn.youtubePremium),
      geminiPro: Boolean(permsIn.geminiPro),
      playFamily: Boolean(permsIn.playFamily),
    },
    tags,
  };
}

export function t(key, lang = appState.locale) {
  const dict = I18N[lang] || I18N["zh-CN"];
  return dict[key] !== undefined ? dict[key] : I18N["zh-CN"][key] || key;
}

// ============================================================================
// Human-Readable Bilingual Bucket & Local Timezone Formatters
// Note: Check "argon" BEFORE "gemini" so argon pools are never misclassified.
// ============================================================================
function classifyBucketPoolKey(bucketId) {
  const low = String(bucketId || "").toLowerCase();
  if (low.includes("argon") || low.includes("frontier")) return "argon";
  if (low.includes("gemini")) return "gemini";
  if (low.startsWith("3p") || low.includes("claude") || low.includes("gpt") || low.includes("third")) {
    return "3p";
  }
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
  if (key === "argon") return t("poolTitleArgon", lang);
  if (key === "gemini") return t("poolTitleGemini", lang);
  if (key === "3p") return t("poolTitle3p", lang);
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
  const diffSec = Math.max(1, Math.floor((targetMs - nowMs) / 1000));
  if (diffSec < 3600) {
    const mins = Math.floor(diffSec / 60);
    const secs = diffSec % 60;
    const mmss = mins + ":" + pad2(secs);
    return lang === "en"
      ? t("resetsPrefix", lang) + "in " + mmss
      : mmss + " 后重置";
  }
  const totalMins = Math.max(1, Math.round(diffSec / 60));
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

function formatDurationShort(ms, lang = appState.locale) {
  const sec = Math.max(0, Math.floor(ms / 1000));
  if (sec < 60) return sec + (lang === "en" ? "s" : "秒");
  const mins = Math.floor(sec / 60);
  const remS = sec % 60;
  if (mins < 60) return mins + ":" + pad2(remS);
  const hrs = Math.floor(mins / 60);
  const remM = mins % 60;
  if (hrs < 24) return hrs + (lang === "en" ? "h " : "小时 ") + pad2(remM) + (lang === "en" ? "m" : "分");
  const days = Math.floor(hrs / 24);
  return days + (lang === "en" ? "d " : "天 ") + (hrs % 24) + (lang === "en" ? "h" : "小时");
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

function formatLocalDateTime(tsMs) {
  if (!tsMs) return "-";
  const d = new Date(Number(tsMs));
  return (
    d.getFullYear() +
    "-" +
    pad2(d.getMonth() + 1) +
    "-" +
    pad2(d.getDate()) +
    " " +
    pad2(d.getHours()) +
    ":" +
    pad2(d.getMinutes())
  );
}

function formatLocalDateKey(tsMs) {
  const d = new Date(Number(tsMs || Date.now()));
  return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
}

function isInLocalDndWindow(nowMs = Date.now()) {
  const p = appState.dndPrefs;
  if (p.focusMuteUntilMs > nowMs) return true;
  if (!p.enabled) return false;
  const dt = new Date(nowMs);
  const cur = dt.getHours() * 60 + dt.getMinutes();
  const [sh, sm] = String(p.start || "23:00").split(":").map(Number);
  const [eh, em] = String(p.end || "08:00").split(":").map(Number);
  const startMin = sh * 60 + sm;
  const endMin = eh * 60 + em;
  if (startMin <= endMin) return cur >= startMin && cur < endMin;
  return cur >= startMin || cur < endMin;
}

function maybeSendBrowserNotification(title, body) {
  if (typeof window === "undefined" || typeof Notification === "undefined") return;
  if (!appState.browserNotifyEnabled || Notification.permission !== "granted") return;
  if (isInLocalDndWindow(Date.now())) return;
  if (typeof document !== "undefined" && document.visibilityState === "visible") return;
  try {
    new Notification(title, { body, silent: false });
  } catch { /* ignore */ }
}

// ----------------------------------------------------------------------------
// Base64URL, Hex, Clipboard & Download Helpers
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
  const std = String(b64url || "").replace(/-/g, "+").replace(/_/g, "/");
  const pad = (4 - (std.length % 4)) % 4;
  const bin = atob(std + "=".repeat(pad));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

async function copyTextSafe(text) {
  const clean = String(text || "");
  if (!clean) return false;
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(clean);
      return true;
    }
  } catch { /* fallback below */ }
  try {
    const ta = document.createElement("textarea");
    ta.value = clean;
    ta.setAttribute("readonly", "readonly");
    ta.className = "is-hidden";
    document.body.appendChild(ta);
    ta.classList.remove("is-hidden");
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

function downloadBlobFile(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

// ============================================================================
// WebCrypto Dual-Key E2EE + ECDH P-256 Sealed-Box + Room Key Wrapping
// Byte-for-byte compatible with @agy-family-control/core!
// Supports self-contained single-string keys (agy-fam-v2-..., agy-own-v3-...,
// and portable legacy wrappers agy-fam-s1-..., agy-own-s1-...).
// ============================================================================
const CANONICAL_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const COMPACT_UUID_B64URL_RE = /^[A-Za-z0-9_-]{22}$/;
const SELF_CONTAINED_FAM_V2_RE = /^agy-fam-v2-([A-Za-z0-9_-]{22})\\.([A-Za-z0-9_-]{16,128})$/;
const SELF_CONTAINED_OWN_V3_RE = /^agy-own-v3-([A-Za-z0-9_-]{22})\\.([A-Za-z0-9_-]{16,128})$/;
const SELF_CONTAINED_FAM_S1_RE = /^agy-fam-s1-([A-Za-z0-9_-]{22})\\.(\\S{12,256})$/;
const SELF_CONTAINED_OWN_S1_RE = /^agy-own-s1-([A-Za-z0-9_-]{22})\\.(\\S{12,256})$/;

export function uuidToCompactB64Url(familyId) {
  const clean = String(familyId || "").trim().toLowerCase();
  if (!CANONICAL_UUID_RE.test(clean)) throw new Error("Expected canonical UUID");
  const hex = clean.replace(/-/g, "");
  const bytes = new Uint8Array(16);
  for (let i = 0; i < 16; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytesToBase64Url(bytes);
}

export function compactB64UrlToUuid(token) {
  const clean = String(token || "").trim();
  if (!COMPACT_UUID_B64URL_RE.test(clean)) return null;
  let bytes;
  try {
    bytes = base64UrlToBytes(clean);
  } catch {
    return null;
  }
  if (!bytes || bytes.byteLength !== 16) return null;
  const hex = bytesToHex(bytes);
  const uuid =
    hex.slice(0, 8) + "-" +
    hex.slice(8, 12) + "-" +
    hex.slice(12, 16) + "-" +
    hex.slice(16, 20) + "-" +
    hex.slice(20, 32);
  return uuidToCompactB64Url(uuid) === clean ? uuid : null;
}

export function parseSelfContainedKey(rawKey) {
  const trimmed = String(rawKey || "").trim();
  let m = SELF_CONTAINED_FAM_V2_RE.exec(trimmed);
  if (m) {
    const familyId = compactB64UrlToUuid(m[1]);
    if (familyId) return { kind: "family", familyId, secretForKdf: trimmed, selfContained: true, wrappedLegacy: false };
  }
  m = SELF_CONTAINED_OWN_V3_RE.exec(trimmed);
  if (m) {
    const familyId = compactB64UrlToUuid(m[1]);
    if (familyId) return { kind: "owner", familyId, secretForKdf: trimmed, selfContained: true, wrappedLegacy: false };
  }
  m = SELF_CONTAINED_FAM_S1_RE.exec(trimmed);
  if (m) {
    const familyId = compactB64UrlToUuid(m[1]);
    if (familyId) return { kind: "family", familyId, secretForKdf: m[2], selfContained: true, wrappedLegacy: true };
  }
  m = SELF_CONTAINED_OWN_S1_RE.exec(trimmed);
  if (m) {
    const familyId = compactB64UrlToUuid(m[1]);
    if (familyId) return { kind: "owner", familyId, secretForKdf: m[2], selfContained: true, wrappedLegacy: true };
  }
  if (trimmed.startsWith("agy-own-")) {
    return { kind: "owner", familyId: null, secretForKdf: trimmed, selfContained: false, wrappedLegacy: false };
  }
  if (trimmed.startsWith("agy-fam-")) {
    return { kind: "family", familyId: null, secretForKdf: trimmed, selfContained: false, wrappedLegacy: false };
  }
  return { kind: "unknown", familyId: null, secretForKdf: trimmed, selfContained: false, wrappedLegacy: false };
}

export function wrapKeyWithFamilyId(rawKey, familyId, kindHint = "") {
  const trimmed = String(rawKey || "").trim();
  const normalizedFamilyId = String(familyId || "").trim().toLowerCase();
  const compact = uuidToCompactB64Url(normalizedFamilyId);
  const parsed = parseSelfContainedKey(trimmed);
  if (parsed.selfContained) {
    if (parsed.familyId !== normalizedFamilyId) throw new Error("familyId_mismatch");
    return trimmed;
  }
  const kind = kindHint === "owner" || (!kindHint && parsed.kind === "owner") ? "owner" : "family";
  return (kind === "owner" ? "agy-own-s1-" : "agy-fam-s1-") + compact + "." + trimmed;
}

export function generateFamilyPasskey(familyId = "") {
  const entropy = new Uint8Array(32);
  crypto.getRandomValues(entropy);
  const cleanId = String(familyId || "").trim().toLowerCase();
  if (cleanId && CANONICAL_UUID_RE.test(cleanId)) {
    return "agy-fam-v2-" + uuidToCompactB64Url(cleanId) + "." + bytesToBase64Url(entropy);
  }
  return "agy-fam-v1-" + bytesToBase64Url(entropy);
}

export function generateOwnerMasterKey(familyId = "") {
  const entropy = new Uint8Array(32);
  crypto.getRandomValues(entropy);
  const cleanId = String(familyId || "").trim().toLowerCase();
  if (cleanId && CANONICAL_UUID_RE.test(cleanId)) {
    return "agy-own-v3-" + uuidToCompactB64Url(cleanId) + "." + bytesToBase64Url(entropy);
  }
  return "agy-own-v2-" + bytesToBase64Url(entropy);
}

export async function deriveFamilyKeys(passkey, familyId, iterations = 600000) {
  const normalizedFamilyId = String(familyId).trim().toLowerCase();
  const parsed = parseSelfContainedKey(passkey);
  if (parsed.selfContained && parsed.familyId && parsed.familyId !== normalizedFamilyId) {
    throw new Error("Self-contained key familyId mismatch");
  }
  const trimmedPasskey = parsed.secretForKdf;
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

  const [kBlind, kE2ee, kSess, memberProofBits, kChatBase] = await Promise.all([
    crypto.subtle.deriveKey(
      { name: "HKDF", hash: "SHA-256", salt: saltBytes, info: enc.encode("agy-fc/v1/account-blind") },
      hkdfBase,
      { name: "HMAC", hash: "SHA-256", length: 256 },
      false,
      ["sign"],
    ),
    crypto.subtle.deriveKey(
      { name: "HKDF", hash: "SHA-256", salt: saltBytes, info: enc.encode("agy-fc/v1/aes-256-gcm") },
      hkdfBase,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    ),
    crypto.subtle.deriveKey(
      { name: "HKDF", hash: "SHA-256", salt: saltBytes, info: enc.encode("agy-fc/v1/session-domain") },
      hkdfBase,
      { name: "HMAC", hash: "SHA-256", length: 256 },
      false,
      ["sign"],
    ),
    crypto.subtle.deriveBits(
      { name: "HKDF", hash: "SHA-256", salt: saltBytes, info: enc.encode("agy-fc/v2/member-web-auth") },
      hkdfBase,
      256,
    ),
    crypto.subtle.deriveKey(
      { name: "HKDF", hash: "SHA-256", salt: saltBytes, info: enc.encode("agy-fc/v2/family-chat") },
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

export function escCsvCell(value) {
  let str = String(value ?? "");
  if (/^[=+\\-@\\t\\r]/.test(str)) {
    str = "'" + str;
  }
  return '"' + str.replace(/"/g, '""') + '"';
}

export function needsLoginKeys(info) {
  return Boolean(info?.familyId && !info.needsBootstrap && info.v2KeysConfigured === false);
}

// A successful key derivation alone says nothing about whether the passphrase is correct.
export async function checkVaultProfile(keys, familyId, members) {
  const profile = members.find(m => m.role === "admin" && m.e2eeProfileBlob)
    || members.find(m => m.e2eeProfileBlob);
  if (!profile) return false;
  return Boolean(await decryptE2eeObject(keys.kE2ee, AAD_BUILDERS.memberProfile(familyId, profile.accountBlindId), profile.e2eeProfileBlob));
}

export async function unlockFamilyCredentials(passkey, familyId, explicitEnvelope = null, iterations = 600000) {
  const auth = await deriveFamilyKeys(passkey, familyId, iterations);
  const envelope = explicitEnvelope || appState.summary?.wrappedDataKeyBlob || appState.familyInfo?.wrappedDataKeyBlob || null;
  if (!envelope) {
    return { ...auth, authKE2ee: auth.kE2ee, dataKeyUnwrapped: false };
  }
  const stable =
    (await unwrapSecretWithOwnerKey(auth.kE2ee, familyId, "family_data_key", envelope)) ||
    (await unwrapSecretWithOwnerKey(auth.kE2ee, familyId, "family_epoch_key", envelope));
  if (!stable?.familyKey) throw new Error(t("wrongVaultKey"));
  return {
    ...(await deriveFamilyKeys(stable.familyKey, familyId, iterations)),
    memberAuthProofHex: auth.memberAuthProofHex,
    authKE2ee: null,
    dataKeyUnwrapped: true,
  };
}

async function unwrapPostAuthDataKeyEnvelope(familyId, summary) {
  if (!familyId || !summary) return;
  const epochs = Array.isArray(summary.keyEpochs) ? summary.keyEpochs : [];
  const latestEpochWrap =
    epochs.length > 0
      ? [...epochs].sort((a, b) => Number(b.epoch || 0) - Number(a.epoch || 0))[0]?.wrappedEpochKeyBlob
      : null;
  const envelope = summary.wrappedDataKeyBlob || latestEpochWrap || appState.familyInfo?.wrappedDataKeyBlob || null;
  if (envelope && vaultState.authKE2ee && !vaultState.dataKeyUnwrapped) {
    const stable =
      (await unwrapSecretWithOwnerKey(vaultState.authKE2ee, familyId, "family_data_key", envelope)) ||
      (await unwrapSecretWithOwnerKey(vaultState.authKE2ee, familyId, "family_epoch_key", envelope));
    if (stable?.familyKey) {
      const derived = await deriveFamilyKeys(stable.familyKey, familyId);
      vaultState = {
        ...vaultState,
        unlocked: true,
        familyId,
        ...derived,
        memberAuthProofHex: vaultState.memberAuthProofHex || derived.memberAuthProofHex,
        authKE2ee: null,
        dataKeyUnwrapped: true,
      };
    }
  }
  // Unwrap forward-secret key epochs chain if present
  appState.keyEpochs = epochs;
  if (epochs.length > 0 && vaultState.kE2ee) {
    const sortedDesc = [...epochs].sort((a, b) => Number(b.epoch || 0) - Number(a.epoch || 0));
    let curWrapKey = vaultState.kE2ee;
    const epochMap = new Map(vaultState.epochKeys || []);
    for (const ep of sortedDesc) {
      if (!ep?.wrappedPrevEpochKeyBlob || !curWrapKey) continue;
      const prevObj = await unwrapSecretWithOwnerKey(curWrapKey, familyId, "family_epoch_prev", ep.wrappedPrevEpochKeyBlob);
      if (prevObj?.familyKey) {
        const prevDerived = await deriveFamilyKeys(prevObj.familyKey, familyId);
        epochMap.set(Number(ep.epoch || 1) - 1, prevDerived);
        curWrapKey = prevDerived.kE2ee;
      } else {
        break;
      }
    }
    vaultState.epochKeys = epochMap;
  }
}

export async function deriveOwnerKeys(ownerMasterKey, familyId, iterations = 600000) {
  const normalizedFamilyId = String(familyId).trim().toLowerCase();
  const parsed = parseSelfContainedKey(ownerMasterKey);
  if (parsed.selfContained && parsed.familyId && parsed.familyId !== normalizedFamilyId) {
    throw new Error("Self-contained owner key familyId mismatch");
  }
  const saltDigest = await crypto.subtle.digest(
    "SHA-256",
    enc.encode("agy-fc-owner-salt-v2:" + normalizedFamilyId),
  );
  const saltBytes = new Uint8Array(saltDigest);

  const pbkdf2Base = await crypto.subtle.importKey(
    "raw",
    enc.encode(parsed.secretForKdf),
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
      { name: "HKDF", hash: "SHA-256", salt: saltBytes, info: enc.encode("agy-fc/v2/owner-web-auth") },
      hkdfBase,
      256,
    ),
    crypto.subtle.deriveKey(
      { name: "HKDF", hash: "SHA-256", salt: saltBytes, info: enc.encode("agy-fc/v2/owner-wrap") },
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
  const [spkiBuf, pkcs8Buf, pubJwk] = await Promise.all([
    crypto.subtle.exportKey("spki", kp.publicKey),
    crypto.subtle.exportKey("pkcs8", kp.privateKey),
    crypto.subtle.exportKey("jwk", kp.publicKey),
  ]);
  return {
    publicKey: kp.publicKey,
    privateKey: kp.privateKey,
    publicKeySpkiB64: bytesToBase64Url(new Uint8Array(spkiBuf)),
    privateKeyPkcs8B64: bytesToBase64Url(new Uint8Array(pkcs8Buf)),
    publicKeyJwkStr: JSON.stringify(pubJwk),
  };
}

export async function wrapSecretWithOwnerKey(kOwnerWrap, familyId, label, obj) {
  const aad = enc.encode(
    "agy-fc-owner-wrap-v2|" + String(familyId).trim().toLowerCase() + "|" + label,
  );
  return await encryptE2eeObject(kOwnerWrap, aad, obj);
}

export async function unwrapSecretWithOwnerKey(kOwnerWrap, familyId, label, blob) {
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

export async function unsealWithOwnerPrivateKey(privateKey, sealedBlob, aadBytes) {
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
    const hkdfKey = await crypto.subtle.importKey("raw", sharedSecret, "HKDF", false, ["deriveKey"]);
    const aesKey = await crypto.subtle.deriveKey(
      { name: "HKDF", hash: "SHA-256", salt: ephSpkiBytes, info: enc.encode("agy-fc/v2/owner-sealed-box") },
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

export async function wrapRoomKeyForMember(rawRoomKeyBytes, recipientPublicJwkStr, aadBytes) {
  const pubJwk = typeof recipientPublicJwkStr === "string" ? JSON.parse(recipientPublicJwkStr) : recipientPublicJwkStr;
  const recipientPub = await crypto.subtle.importKey(
    "jwk",
    pubJwk,
    { name: "ECDH", namedCurve: "P-256" },
    false,
    [],
  );
  const eph = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const ephSpkiBuf = await crypto.subtle.exportKey("spki", eph.publicKey);
  const ephSpkiBytes = new Uint8Array(ephSpkiBuf);
  const shared = await crypto.subtle.deriveBits({ name: "ECDH", public: recipientPub }, eph.privateKey, 256);
  const hkdfKey = await crypto.subtle.importKey("raw", shared, "HKDF", false, ["deriveKey"]);
  const wrapAes = await crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: ephSpkiBytes, info: enc.encode("agy-fc/v4/chat-room-key-wrap") },
    hkdfKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt"],
  );
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  const pt = enc.encode(JSON.stringify({ rk: bytesToBase64Url(rawRoomKeyBytes) }));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: aadBytes, tagLength: 128 }, wrapAes, pt);
  return "s1." + bytesToBase64Url(ephSpkiBytes) + "." + bytesToBase64Url(iv) + "." + bytesToBase64Url(new Uint8Array(ct));
}

export async function unwrapRoomKeyForMember(privateKey, wrappedBlob, aadBytes) {
  if (!privateKey || typeof wrappedBlob !== "string" || !wrappedBlob.startsWith("s1.")) return null;
  const parts = wrappedBlob.split(".");
  if (parts.length !== 4) return null;
  try {
    const ephSpkiBytes = base64UrlToBytes(parts[1]);
    const iv = base64UrlToBytes(parts[2]);
    const ct = base64UrlToBytes(parts[3]);
    const ephPub = await crypto.subtle.importKey("spki", ephSpkiBytes, { name: "ECDH", namedCurve: "P-256" }, false, []);
    const shared = await crypto.subtle.deriveBits({ name: "ECDH", public: ephPub }, privateKey, 256);
    const hkdfKey = await crypto.subtle.importKey("raw", shared, "HKDF", false, ["deriveKey"]);
    const wrapAes = await crypto.subtle.deriveKey(
      { name: "HKDF", hash: "SHA-256", salt: ephSpkiBytes, info: enc.encode("agy-fc/v4/chat-room-key-wrap") },
      hkdfKey,
      { name: "AES-GCM", length: 256 },
      false,
      ["decrypt"],
    );
    const ptBuf = await crypto.subtle.decrypt({ name: "AES-GCM", iv, additionalData: aadBytes, tagLength: 128 }, wrapAes, ct);
    const parsed = JSON.parse(dec.decode(new Uint8Array(ptBuf)));
    if (!parsed || typeof parsed.rk !== "string") return null;
    const rawBytes = base64UrlToBytes(parsed.rk);
    if (rawBytes.byteLength !== 32) return null;
    return await crypto.subtle.importKey("raw", rawBytes, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  } catch {
    return null;
  }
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
  leaseHint: (familyId, leaseId, bucketId) =>
    buildE2eeAad(
      familyId,
      "lease_hint",
      String(leaseId).toLowerCase() + ":" + bucketId,
      "0",
    ),
  leaseHintLegacy: (familyId, leaseId, bucketId, expiresAtMs) =>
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
  chatMsg: (familyId, roomId, msgId) =>
    buildE2eeAad(
      familyId,
      "chat_msg",
      String(roomId).toLowerCase() + ":" + String(msgId).toLowerCase(),
      "0",
    ),
  chatMsgLegacy: (familyId, roomId, msgId, sentAtMs) =>
    buildE2eeAad(
      familyId,
      "chat_msg",
      String(roomId).toLowerCase() + ":" + String(msgId).toLowerCase(),
      String(sentAtMs),
    ),
  chatRoomKey: (familyId, roomId, recipientAccountBlindId, keyVersion = 1) =>
    buildE2eeAad(
      familyId,
      "chat_room_key",
      String(roomId).toLowerCase() + ":" + String(recipientAccountBlindId).toLowerCase(),
      String(keyVersion),
    ),
  ownerModelSummary: (familyId, accountBlindId, bucketId, scopeKey) =>
    buildE2eeAad(
      familyId,
      "owner_model_summary",
      String(accountBlindId).toLowerCase() + ":" + bucketId,
      String(scopeKey),
    ),
  familyLedger: (familyId) =>
    buildE2eeAad(familyId, "family_ledger", String(familyId).trim().toLowerCase(), "0"),
  familyCovenant: (familyId) =>
    buildE2eeAad(familyId, "family_covenant", String(familyId).trim().toLowerCase(), "0"),
  familyName: (familyId) =>
    buildE2eeAad(familyId, "family_name", String(familyId).trim().toLowerCase(), "0"),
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

async function resolveRoomAesKey(familyId, roomObj, version = roomObj?.keyVersion || 1) {
  if (!roomObj || !vaultState.unlocked || vaultState.familyId !== familyId) return null;
  const roomId = roomObj.roomId;
  const kv = Number(version);
  const cacheKey = [familyId, appState.summary?.viewer?.accountBlindId, roomId, kv].join(":");
  if (appState.chatRoomKeyCache.has(cacheKey)) {
    return appState.chatRoomKeyCache.get(cacheKey);
  }
  const myBlind = (appState.summary?.viewer?.accountBlindId || "").toLowerCase();
  if (myBlind && Array.isArray(roomObj.roomKeyWraps) && roomObj.roomKeyWraps.length > 0) {
    const myWrap = roomObj.roomKeyWraps.find((w) => String(w.accountBlindId || "").toLowerCase() === myBlind && w.keyVersion === kv);
    if (myWrap && myWrap.wrappedKeyBlob) {
      const aad = AAD_BUILDERS.chatRoomKey(familyId, roomId, myBlind, kv);
      const deviceKey = await memberDeviceKey(familyId, myBlind);
      const priv = deviceKey?.privateKey || vaultState.memberEcdhPrivateKey || vaultState.adminEcdhPrivateKey;
      if (priv) {
        const unwrapped = await unwrapRoomKeyForMember(priv, myWrap.wrappedKeyBlob, aad);
        if (unwrapped) {
          appState.chatRoomKeyCache.set(cacheKey, unwrapped);
          return unwrapped;
        }
      }
    }
  }
  if ((roomObj.isDefaultFamilyRoom || appState.isDemo) && vaultState.unlocked && vaultState.kChatBase) {
    const derived = await deriveChatRoomKey(vaultState.kChatBase, roomId, kv);
    appState.chatRoomKeyCache.set(cacheKey, derived);
    return derived;
  }
  return null;
}

// ============================================================================
// One-Click Join Package (\`agy-join://v1/...\`) & Pure Inline SVG QR Generator
// Zero external libraries, strictly zero passkeys embedded!
// ============================================================================
export function encodeJoinPackage({ endpointUrl, familyId, enrollmentCode, dashboardUrl }) {
  const payload = {
    v: 1,
    endpointUrl: String(endpointUrl || "").trim().replace(/\\/+$/, ""),
    familyId: String(familyId || "").trim().toLowerCase(),
    enrollmentCode: String(enrollmentCode || "").trim(),
  };
  if (dashboardUrl) {
    payload.dashboardUrl = String(dashboardUrl).trim().replace(/\\/+$/, "");
  }
  return "agy-join://v1/" + bytesToBase64Url(enc.encode(JSON.stringify(payload)));
}

// Pure ISO/IEC 18004 Byte-Mode QR Encoder (ECC-L, Versions 1..12, max 367 bytes)
const QR_VER_TABLE = [
  // [ver, maxBytes, dataCws, ecPerBlock, g1Blocks, g1Data, g2Blocks, g2Data, align]
  [1, 17, 19, 7, 1, 19, 0, 0, []],
  [2, 32, 34, 10, 1, 34, 0, 0, [6, 18]],
  [3, 53, 55, 15, 1, 55, 0, 0, [6, 22]],
  [4, 78, 80, 20, 1, 80, 0, 0, [6, 26]],
  [5, 106, 108, 26, 1, 108, 0, 0, [6, 30]],
  [6, 134, 136, 18, 2, 68, 0, 0, [6, 34]],
  [7, 154, 156, 20, 2, 78, 0, 0, [6, 22, 38]],
  [8, 192, 194, 24, 2, 97, 0, 0, [6, 24, 42]],
  [9, 230, 232, 30, 2, 116, 0, 0, [6, 26, 46]],
  [10, 271, 274, 18, 2, 68, 2, 69, [6, 28, 50]],
  [11, 321, 324, 20, 4, 81, 0, 0, [6, 30, 54]],
  [12, 367, 370, 24, 2, 92, 2, 93, [6, 32, 58]],
];

const QR_GF_EXP = new Uint8Array(512);
const QR_GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    QR_GF_EXP[i] = x;
    QR_GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) QR_GF_EXP[i] = QR_GF_EXP[i - 255];
})();

function qrRsCompute(data, ecLen) {
  let gen = [1];
  for (let i = 0; i < ecLen; i++) {
    const next = new Array(gen.length + 1).fill(0);
    const factor = QR_GF_EXP[i];
    for (let j = 0; j < gen.length; j++) {
      next[j] ^= gen[j];
      next[j + 1] ^= gen[j] ? QR_GF_EXP[QR_GF_LOG[gen[j]] + QR_GF_LOG[factor]] : 0;
    }
    gen = next;
  }
  const rem = new Uint8Array(ecLen);
  for (let i = 0; i < data.length; i++) {
    const coef = data[i] ^ rem[0];
    rem.copyWithin(0, 1);
    rem[ecLen - 1] = 0;
    if (coef !== 0) {
      const logC = QR_GF_LOG[coef];
      for (let j = 0; j < ecLen; j++) {
        if (gen[j + 1] !== 0) rem[j] ^= QR_GF_EXP[logC + QR_GF_LOG[gen[j + 1]]];
      }
    }
  }
  return rem;
}

export function buildPureSvgQrMatrix(text) {
  const bytes = enc.encode(String(text || ""));
  const spec = QR_VER_TABLE.find((row) => bytes.length <= row[1]);
  if (!spec) return null;
  const [ver, , dataCws, ecLen, g1B, g1D, g2B, g2D, alignPos] = spec;
  const size = ver * 4 + 17;

  // 1. Bitstream: Byte mode (0100) + len (8b for v1..9, 16b for v10+) + data + terminator + pad
  const bits = [];
  const pushBits = (val, n) => {
    for (let i = n - 1; i >= 0; i--) bits.push((val >> i) & 1);
  };
  pushBits(0b0100, 4);
  pushBits(bytes.length, ver <= 9 ? 8 : 16);
  for (let i = 0; i < bytes.length; i++) pushBits(bytes[i], 8);
  const capBits = dataCws * 8;
  for (let i = 0; i < 4 && bits.length < capBits; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);
  const cws = new Uint8Array(dataCws);
  let cwIdx = 0;
  for (let i = 0; i < bits.length; i += 8) {
    let b = 0;
    for (let k = 0; k < 8; k++) b = (b << 1) | bits[i + k];
    cws[cwIdx++] = b;
  }
  const pads = [0xec, 0x11];
  let pIdx = 0;
  while (cwIdx < dataCws) cws[cwIdx++] = pads[pIdx++ & 1];

  // 2. Split into RS blocks & interleave
  const dataBlocks = [];
  const ecBlocks = [];
  let off = 0;
  for (let i = 0; i < g1B; i++) {
    const blk = cws.subarray(off, off + g1D);
    dataBlocks.push(blk);
    ecBlocks.push(qrRsCompute(blk, ecLen));
    off += g1D;
  }
  for (let i = 0; i < g2B; i++) {
    const blk = cws.subarray(off, off + g2D);
    dataBlocks.push(blk);
    ecBlocks.push(qrRsCompute(blk, ecLen));
    off += g2D;
  }
  const finalBytes = [];
  const maxD = Math.max(g1D, g2D);
  for (let i = 0; i < maxD; i++) {
    for (const b of dataBlocks) if (i < b.length) finalBytes.push(b[i]);
  }
  for (let i = 0; i < ecLen; i++) {
    for (const b of ecBlocks) finalBytes.push(b[i]);
  }

  // 3. Function pattern placement
  const mod = Array.from({ length: size }, () => new Uint8Array(size));
  const isFn = Array.from({ length: size }, () => new Uint8Array(size));
  const setFn = (r, c, dark) => {
    if (r >= 0 && r < size && c >= 0 && c < size) {
      mod[r][c] = dark ? 1 : 0;
      isFn[r][c] = 1;
    }
  };
  const placeFinder = (r0, c0) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const dark =
          dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6 &&
          (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
        setFn(r0 + dr, c0 + dc, dark);
      }
    }
  };
  placeFinder(0, 0);
  placeFinder(0, size - 7);
  placeFinder(size - 7, 0);

  for (let i = 8; i < size - 8; i++) {
    setFn(6, i, (i & 1) === 0);
    setFn(i, 6, (i & 1) === 0);
  }
  for (const r of alignPos) {
    for (const c of alignPos) {
      if (isFn[r][c]) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          setFn(r + dr, c + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
        }
      }
    }
  }
  // Reserve format info & dark module
  for (let i = 0; i < 9; i++) {
    if (i !== 6) { setFn(8, i, false); setFn(i, 8, false); }
  }
  for (let i = 0; i < 8; i++) {
    setFn(8, size - 1 - i, false);
    setFn(size - 1 - i, 8, false);
  }
  setFn(size - 8, 8, true);

  // Version info for v >= 7
  if (ver >= 7) {
    let remV = ver;
    for (let i = 0; i < 12; i++) remV = (remV << 1) ^ ((remV >> 11) * 0x1f25);
    const vBits = (ver << 12) | remV;
    for (let i = 0; i < 18; i++) {
      const dark = ((vBits >> i) & 1) === 1;
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      setFn(b, a, dark);
      setFn(a, b, dark);
    }
  }

  // 4. Zigzag data placement with Mask 0 ((r + c) % 2 === 0)
  const maskId = 0;
  let bitIdx = 0;
  const totalBits = finalBytes.length * 8;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    const upward = (((right + 1) >> 1) & 1) === 0;
    for (let step = 0; step < size; step++) {
      const r = upward ? size - 1 - step : step;
      for (let dx = 0; dx < 2; dx++) {
        const c = right - dx;
        if (isFn[r][c]) continue;
        let bit = 0;
        if (bitIdx < totalBits) {
          bit = (finalBytes[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1;
        }
        bitIdx += 1;
        if (((r + c) & 1) === 0) bit ^= 1;
        mod[r][c] = bit;
      }
    }
  }

  // 5. Write Format info (ECC-L = 01, Mask 0)
  const fmtData = (0b01 << 3) | maskId;
  let fmtRem = fmtData;
  for (let i = 0; i < 10; i++) fmtRem = (fmtRem << 1) ^ ((fmtRem >> 9) * 0x537);
  const fmtBits = ((fmtData << 10) | fmtRem) ^ 0x5412;
  for (let i = 0; i <= 5; i++) mod[8][i] = (fmtBits >> (14 - i)) & 1;
  mod[8][7] = (fmtBits >> 8) & 1;
  mod[8][8] = (fmtBits >> 7) & 1;
  mod[7][8] = (fmtBits >> 6) & 1;
  for (let i = 0; i <= 5; i++) mod[5 - i][8] = (fmtBits >> (5 - i)) & 1;
  for (let i = 0; i < 8; i++) mod[8][size - 1 - i] = (fmtBits >> i) & 1;
  for (let i = 0; i < 7; i++) mod[size - 7 + i][8] = (fmtBits >> (14 - i)) & 1;

  return { size, modules: mod };
}

function renderQrSvg(text) {
  const qr = buildPureSvgQrMatrix(text);
  if (!qr) return el("span", "meta-note", "QR overflow");
  const quiet = 2;
  const full = qr.size + quiet * 2;
  const svg = svgEl("svg", {
    class: "qr-svg",
    viewBox: "0 0 " + full + " " + full,
    role: "img",
    "aria-label": "Join Package QR Code",
  });
  svg.appendChild(svgEl("rect", { x: 0, y: 0, width: full, height: full, fill: "#FFFFFF" }));
  let d = "";
  for (let r = 0; r < qr.size; r++) {
    for (let c = 0; c < qr.size; c++) {
      if (qr.modules[r][c]) {
        d += "M" + (c + quiet) + "," + (r + quiet) + "h1v1h-1z";
      }
    }
  }
  svg.appendChild(svgEl("path", { d, fill: "#11151C" }));
  return svg;
}

// ============================================================================
// Google Play 12-Month Cooldown, Soft-Diplomacy & Zero-PII Status Card
// ============================================================================
export function computeGooglePlayCooldownUnlockDate(joinDateIso) {
  const match = /^(\\d{4})-(\\d{2})-(\\d{2})$/.exec(String(joinDateIso || "").trim());
  if (!match) return "";
  const year = Number(match[1]) + 1;
  const month = Number(match[2]);
  let day = Number(match[3]);
  if (month === 2 && day === 29) {
    const isLeap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
    if (!isLeap) day = 28;
  }
  return year + "-" + pad2(month) + "-" + pad2(day);
}

function evaluateGooglePlayCooldownStatus(joinDateIso, nowMs = Date.now()) {
  const unlockDate = computeGooglePlayCooldownUnlockDate(joinDateIso);
  if (!unlockDate) return { status: "unset", unlockDate: "", remainingDays: 0 };
  const unlockMs = Date.parse(unlockDate + "T00:00:00Z");
  const diffDays = Math.ceil((unlockMs - nowMs) / 86_400_000);
  if (diffDays <= 0) return { status: "unlocked", unlockDate, remainingDays: 0 };
  return { status: "locked", unlockDate, remainingDays: diffDays };
}

function defaultCovenantObject(lang = appState.locale) {
  if (lang === "en") {
    return {
      version: 1,
      updatedAtMs: Date.now(),
      suggestedOverageSetting: "never",
      rules: [
        "Keep AI Credit Overages = Never in Google/Antigravity settings to prevent accidental paid credit charges.",
        "Stagger heavy /swarm or /goal workloads using the 180s lease & slot queue so everyone stays smooth.",
        "Route routine questions to Gemini when Claude / GPT remaining pool drops below 25% (gentle convention, never forced).",
        "Request a majority override vote ahead of time if you need an extra single-window burst for deadlines.",
        "Respect the 12-month Google Play cross-family cooldown and give at least 7 days notice before leaving or rotating seats.",
      ],
      quietHoursNote: "Recommended quiet notification window: 23:00–08:00 local time.",
    };
  }
  return {
    version: 1,
    updatedAtMs: Date.now(),
    suggestedOverageSetting: "never",
    rules: [
      "建议全员在账号设置保持 AI Credit Overages = Never，避免意外消耗付费 Prompt Credits。",
      "发起重型 /swarm 或 /goal 任务前优先查看 180 秒租约与排麦队列，尽量错峰减少撞车。",
      "当 Claude / GPT 共享池余量偏紧且 Gemini 池充裕时，常规问答建议手动优先走 Gemini（绝不强制降档）。",
      "临近发版或需要单窗口额外额度时，通过「单窗口临时提额投票」公开透明过半同意开放。",
      "提前 7 天沟通续费与席位变动，充分留意 Google Play 12 个月跨组冷却期边界。",
    ],
    quietHoursNote: "建议夜间 23:00–08:00 开启本地免打扰，重要紧急事项优先私信沟通。",
  };
}

function buildSoftDiplomacyMessage(scenario, lang = appState.locale) {
  const byBucket = getBucketMapFromSummary();
  const b3p = byBucket.get("3p-5h");
  const bGem = byBucket.get("gemini-5h");
  const rem3p = b3p && b3p.officialRemPpm != null ? Math.round(b3p.officialRemPpm / 10_000) : 42;
  const remGem = bGem && bGem.officialRemPpm != null ? Math.round(bGem.officialRemPpm / 10_000) : 86;
  const reset3p = b3p?.windowResetAtMs ? formatResetWallClock(b3p.windowResetAtMs) : (lang === "en" ? "soon" : "稍后");
  const ledger = appState.decryptedLedger;
  const renewalDay = ledger?.renewalDay || 1;

  if (lang === "en") {
    switch (scenario) {
      case "personal_budget_nudge":
        return "Hi! Quick heads-up from our shared family quota board: the Claude / GPT 5-hour pool currently has about " + rem3p + "% left (resets " + reset3p + "), while Gemini still has " + remGem + "%. If convenient, routing lighter chats to Gemini for a bit would help keep everyone smooth. Thanks!";
      case "renewal_reminder":
        return "Hi! Friendly reminder that our shared Google One AI family plan renews on day " + renewalDay + " of the cycle. No rush — just confirming whether you'd like to continue for next cycle. Thanks!";
      case "pool_threshold_group_broadcast":
        return "[Quota Sync] Current shared pool snapshot — Claude / GPT 5h: " + rem3p + "% left (resets " + reset3p + "); Gemini 5h: " + remGem + "% left. Feel free to stagger heavy /swarm runs or route routine queries to Gemini.";
      case "pre_removal_cooldown_warning":
        return "Hi! Before making any family seat change, wanted to double-check with you first: Google Play applies a 12-month cross-family cooldown after leaving a group (only rejoining this same group is allowed during those 12 months). Let's confirm timing together before touching anything.";
      case "concurrency_handover":
        return "Hi! Saw an active heavy /swarm or /goal lease running right now — no rush at all, I queued a slot right after your current stage finishes so we don't collide on the 5-hour pool. Ping me whenever it's a good handover point!";
      default:
        return "";
    }
  }
  switch (scenario) {
    case "personal_budget_nudge":
      return "哈喽～同步一下家庭共享池的当前水位：Claude / GPT 5小时池目前还剩约 " + rem3p + "%（预计 " + reset3p + " 重置），Gemini 池还剩 " + remGem + "% 非常充裕。方便的话常规检索可以先走 Gemini，留一点余量到重置前，辛苦啦！";
    case "renewal_reminder":
      return "哈喽～温和提醒一下，咱们家庭共享订阅将在每月 " + renewalDay + " 日续费。不着急，有空确认一下下个周期是否继续参与分摊就好，谢谢！";
    case "pool_threshold_group_broadcast":
      return "【共享池水位同步】当前 Claude / GPT 5小时池剩余 " + rem3p + "%（重置：" + reset3p + "），Gemini 5小时池剩余 " + remGem + "%。重型 /swarm 或 /goal 任务建议看一眼排麦队列错峰运行，常规问答可优先用 Gemini。";
    case "pre_removal_cooldown_warning":
      return "哈喽～在调整家庭席位前想先和你当面确认一下：Google Play 退出家庭组后会有 12 个月跨组冷却期（期间不能加入其他新家庭组，仅可重回原组）。咱们确认好时间节奏后再操作，避免误伤你的账号权益。";
    case "concurrency_handover":
      return "哈喽～看到目前有重型 /swarm 或 /goal 任务正在跑，完全不急，我先在排麦队列里排在后面；等你当前这一步收尾方便交接时知会一声就行，咱们错峰跑更稳！";
    default:
      return "";
  }
}

function buildZeroPiiStatusCardText(lang = appState.locale) {
  const byBucket = getBucketMapFromSummary();
  const famName = appState.decryptedFamilyName || (lang === "en" ? "Family AI Hub" : "家庭 AI 共享池");
  const nowStr = formatLocalDateTime(Date.now());
  const lines = [];
  lines.push(lang === "en" ? "[Antigravity Shared Quota Snapshot]" : "【Antigravity 家庭共享配额状态卡】");
  lines.push((lang === "en" ? "Group: " : "家庭组：") + famName + " · " + nowStr);
  for (const id of CANONICAL_4_BUCKETS) {
    const row = byBucket.get(id);
    const lbl = formatBucketShortLabel(id, lang);
    if (!row || row.officialRemPpm == null) {
      lines.push("- " + lbl + ": " + t("unsampledPct", lang) + " (" + t("unsampledBadge", lang) + ")");
    } else {
      const remPct = Math.max(0, Math.min(100, Math.round(row.officialRemPpm / 10_000)));
      const tier = classifyQuotaAlertTier(100 - remPct);
      const tLbl = lang === "en" ? tier.en : tier.zh;
      const rst = row.windowResetAtMs ? formatResetWallClock(row.windowResetAtMs, Date.now(), lang) : t("untouchedFull", lang);
      lines.push("- " + lbl + ": " + remPct + "% " + t("remainUnit", lang) + " [" + tLbl + "] · " + rst);
    }
  }
  const activeLeases = appState.summary?.liveState?.activeLeases || [];
  const pendingVotes = (appState.grants || []).filter((g) => g.status === "pending").length;
  lines.push(
    lang === "en"
      ? "Active 180s Leases: " + activeLeases.length + " | Pending Votes: " + pendingVotes + " | Zero-PII Snapshot"
      : "活跃 180s 防撞车租约：" + activeLeases.length + " | 进行中投票：" + pendingVotes + " | 零 PII 脱敏卡片",
  );
  return lines.join("\\n");
}

// ============================================================================
// Safe DOM, Pure-SVG & Accessible Zero-Inline Modal Engine
// ============================================================================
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
    svg.appendChild(svgEl("path", { d: "M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" }));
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
  while (node && node.firstChild) node.removeChild(node.firstChild);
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

export function defaultBucketFullPoolMicroUsd(bucketId) {
  const b = String(bucketId || "").toLowerCase();
  return /-(weekly|7d)$/.test(b) || b.includes("weekly") ? 800_000_000 : 200_000_000;
}

export function defaultBucketTailWindowMinutes(bucketId) {
  const b = String(bucketId || "").toLowerCase();
  return /-(weekly|7d)$/.test(b) || b.includes("weekly") ? 1440 : 45;
}

export function evaluateWebDynamicBucketPolicy(params = {}) {
  const bucketId = String(params.bucketId || "3p-5h");
  const defTailMins = defaultBucketTailWindowMinutes(bucketId);
  const accessPolicy = params.accessPolicy === "restricted" ? "restricted" : "authorized";
  const rawAlloc = accessPolicy === "restricted" ? 0 : Number(params.allocatedPpm ?? 250_000);
  const allocatedPpm = Math.max(0, Math.min(1_000_000, Math.round(Number.isFinite(rawAlloc) ? rawAlloc : 250_000)));
  const approvedExtraPpm = Math.max(0, Math.round(Number(params.approvedExtraPpm || 0)));
  if (allocatedPpm <= 0) {
    return {
      allocatedPpm: 0,
      configuredBurstMaxPpm: 0,
      burstMaxPpm: 0,
      elasticFreezeFloorPpm: Number(params.elasticFreezeFloorPpm ?? 1_000_000),
      tailBurstMaxPpm: 0,
      tailPoolFloorPpm: Number(params.tailPoolFloorPpm ?? 500_000),
      tailWindowMinutes: params.tailWindowMinutes != null ? Number(params.tailWindowMinutes) : defTailMins,
      tailReleaseActive: false,
      elasticFrozen: true,
      effectiveCeilingPpm: Math.min(1_000_000, approvedExtraPpm),
    };
  }
  const configuredBurstMaxPpm = Math.max(
    allocatedPpm,
    Math.min(1_000_000, Math.round(Number(params.burstMaxPpm ?? 350_000))),
  );
  const elasticFreezeFloorPpm = Math.max(
    0,
    Math.min(1_000_000, Math.round(Number(params.elasticFreezeFloorPpm ?? 600_000))),
  );
  const tailWindowMinutes =
    params.tailWindowMinutes != null && Number.isFinite(Number(params.tailWindowMinutes))
      ? Math.max(0, Math.min(10080, Math.round(Number(params.tailWindowMinutes))))
      : defTailMins;
  const fallbackTailBurstMaxPpm =
    tailWindowMinutes > 0 && configuredBurstMaxPpm > allocatedPpm
      ? Math.max(configuredBurstMaxPpm, 400_000)
      : allocatedPpm;
  const tailBurstMaxPpm = Math.max(
    allocatedPpm,
    Math.min(
      1_000_000,
      Math.round(Number(params.tailBurstMaxPpm ?? fallbackTailBurstMaxPpm)),
    ),
  );
  const tailPoolFloorPpm = Math.max(
    0,
    Math.min(1_000_000, Math.round(Number(params.tailPoolFloorPpm ?? 500_000))),
  );
  const nowMs = Number(params.nowMs ?? Date.now());
  const resetMs = Number(params.windowResetAtMs || 0);
  const rem =
    params.poolOfficialRemainingPpm === null || params.poolOfficialRemainingPpm === undefined
      ? null
      : Number(params.poolOfficialRemainingPpm);
  const inTailTime = tailWindowMinutes > 0 && resetMs > nowMs && resetMs - nowMs <= tailWindowMinutes * 60_000;
  const candidateTailBurstPpm = Math.max(configuredBurstMaxPpm, tailBurstMaxPpm);
  const tailReleaseActive = Boolean(
    inTailTime &&
      candidateTailBurstPpm > allocatedPpm &&
      rem !== null &&
      Number.isFinite(rem) &&
      rem > tailPoolFloorPpm,
  );
  const elasticFrozen = tailReleaseActive
    ? false
    : Boolean(rem !== null && Number.isFinite(rem) && rem < elasticFreezeFloorPpm);
  const burstMaxPpm = tailReleaseActive
    ? candidateTailBurstPpm
    : elasticFrozen
      ? allocatedPpm
      : configuredBurstMaxPpm;
  const effectiveCeilingPpm = Math.min(1_000_000, burstMaxPpm + approvedExtraPpm);
  return {
    allocatedPpm,
    configuredBurstMaxPpm,
    burstMaxPpm,
    elasticFreezeFloorPpm,
    tailBurstMaxPpm,
    tailPoolFloorPpm,
    tailWindowMinutes,
    tailReleaseActive,
    elasticFrozen,
    effectiveCeilingPpm,
  };
}

function formatWorkloadKind(kind) {
  if (kind === "heavy_swarm") return t("workloadHeavySwarm");
  if (kind === "heavy_goal") return t("workloadHeavyGoal");
  return t("workloadInteractive");
}

function setButtonLabel(btn, text) {
  if (!btn) return;
  const span = btn.querySelector(".btn__label");
  if (span) span.textContent = text;
  else btn.textContent = text;
}

function showBanner(message, tone = "ok") {
  const banner = document.getElementById("status-banner");
  if (!banner) return;
  banner.className = "banner banner--" + tone;
  banner.textContent = message;
}

function getModalFocusableElements(container) {
  if (!container) return [];
  return Array.from(
    container.querySelectorAll(
      'button:not([disabled]):not(.is-hidden), [href]:not(.is-hidden), input:not([disabled]):not([type="hidden"]):not(.is-hidden), select:not([disabled]):not(.is-hidden), textarea:not([disabled]):not(.is-hidden), [tabindex]:not([tabindex="-1"]):not(.is-hidden)',
    ),
  ).filter((node) => node.offsetParent !== null || typeof window === "undefined");
}

function closeModal() {
  const bd = document.getElementById("app-modal-backdrop");
  if (bd) bd.classList.add("is-hidden");
  if (document.getElementById("modal-backup-ack-cb")) {
    document.getElementById("app-modal-body")?.replaceChildren();
    document.getElementById("app-modal-foot")?.replaceChildren();
  }
  modalHideClose = false;
  const invoker = modalInvokingElement;
  modalInvokingElement = null;
  if (invoker && typeof invoker.focus === "function" && invoker.isConnected) {
    try { invoker.focus(); } catch { /* ignore */ }
  }
  if (typeof activeModalCloseCb === "function") {
    const cb = activeModalCloseCb;
    activeModalCloseCb = null;
    cb();
  }
}

function openModal({ title, buildBody, buildFooter, hideClose = false, onClose = null }) {
  const bd = document.getElementById("app-modal-backdrop");
  const titleEl = document.getElementById("app-modal-title");
  const bodyEl = document.getElementById("app-modal-body");
  const footEl = document.getElementById("app-modal-foot");
  const closeBtn = document.getElementById("app-modal-close");
  if (!bd || !titleEl || !bodyEl || !footEl) return;
  if (bd.classList.contains("is-hidden")) {
    modalInvokingElement = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  }
  modalHideClose = Boolean(hideClose);
  titleEl.textContent = title;
  clearChildren(bodyEl);
  clearChildren(footEl);
  if (closeBtn) closeBtn.classList.toggle("is-hidden", modalHideClose);
  activeModalCloseCb = onClose;
  if (typeof buildBody === "function") buildBody(bodyEl);
  if (typeof buildFooter === "function") buildFooter(footEl);
  bd.classList.remove("is-hidden");
  const card = bd.querySelector(".modal-card");
  const bodyFocusables = getModalFocusableElements(bodyEl);
  const footFocusables = getModalFocusableElements(footEl);
  const initialTarget = bodyFocusables[0] || footFocusables[0] || (!modalHideClose ? closeBtn : null) || card;
  if (initialTarget && typeof initialTarget.focus === "function") {
    try { initialTarget.focus(); } catch { /* ignore */ }
  }
}

function openConfirmModal({ title, desc, danger = false, confirmLabel, onConfirm }) {
  openModal({
    title,
    buildBody: (body) => {
      body.appendChild(el("p", "", desc));
    },
    buildFooter: (foot) => {
      const cancelBtn = el("button", "btn btn--ghost", t("btnCancel"));
      cancelBtn.type = "button";
      cancelBtn.addEventListener("click", closeModal);
      const okBtn = el("button", danger ? "btn btn--danger" : "btn btn--primary", confirmLabel || t("btnConfirm"));
      okBtn.type = "button";
      okBtn.addEventListener("click", async () => {
        okBtn.disabled = true;
        closeModal();
        await onConfirm();
      });
      foot.appendChild(cancelBtn);
      foot.appendChild(okBtn);
    },
  });
}

function generateRandomSixDigitPin() {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return String(buf[0] % 1_000_000).padStart(6, "0");
}

function openPinModal(accountBlindId, memberName) {
  let currentPin = generateRandomSixDigitPin();
  openModal({
    title: t("modalPinTitle") + " · " + memberName,
    buildBody: (body) => {
      body.appendChild(el("p", "muted-small", t("modalPinDesc")));
      const preview = el("div", "pin-preview-code mono", currentPin);
      body.appendChild(preview);

      const field = el("label", "field");
      field.appendChild(el("span", "field__label", t("modalPinInputLabel")));
      const input = el("input", "input input--mono");
      input.type = "text";
      input.inputMode = "numeric";
      input.maxLength = 6;
      input.value = currentPin;
      input.addEventListener("input", () => {
        currentPin = input.value.replace(/\\D/g, "").slice(0, 6);
        input.value = currentPin;
        preview.textContent = currentPin || "••••••";
      });
      field.appendChild(input);
      body.appendChild(field);

      const helperRow = el("div", "btn-row");
      const genBtn = el("button", "btn btn--secondary btn--sm", t("modalPinGenBtn"));
      genBtn.type = "button";
      genBtn.addEventListener("click", () => {
        currentPin = generateRandomSixDigitPin();
        input.value = currentPin;
        preview.textContent = currentPin;
      });
      const copyGuideBtn = el("button", "btn btn--ghost btn--sm", t("modalPinCopyGuideBtn"));
      copyGuideBtn.type = "button";
      copyGuideBtn.addEventListener("click", async () => {
        const host = typeof window !== "undefined" ? window.location.origin : "https://agy.example.com";
        const guide =
          appState.locale === "en"
            ? "Dashboard: " + host + "\\nSeat: " + memberName + "\\nPersonal 6-Digit PIN: " + currentPin + "\\n(Enter Family Shared Key first, then claim seat with PIN)"
            : "控制台地址：" + host + "\\n家庭席位：" + memberName + "\\n6 位个人 PIN 码：" + currentPin + "\\n（先输入家庭共享密钥登录，再输入该 PIN 码认领席位）";
        if (await copyTextSafe(guide)) showBanner(t("msgCopiedGeneric"), "ok");
      });
      helperRow.appendChild(genBtn);
      helperRow.appendChild(copyGuideBtn);
      body.appendChild(helperRow);
    },
    buildFooter: (foot) => {
      const cancelBtn = el("button", "btn btn--ghost", t("btnCancel"));
      cancelBtn.type = "button";
      cancelBtn.addEventListener("click", closeModal);
      const saveBtn = el("button", "btn btn--primary", t("modalPinSaveBtn"));
      saveBtn.type = "button";
      saveBtn.addEventListener("click", async () => {
        if (!/^\\d{6}$/.test(currentPin)) {
          showBanner(t("msgPinInvalid"), "warn");
          return;
        }
        saveBtn.disabled = true;
        closeModal();
        await submitMemberPin(accountBlindId, currentPin);
      });
      foot.appendChild(cancelBtn);
      foot.appendChild(saveBtn);
    },
  });
}

function openRemoveSeatCooldownModal(accountBlindId, memberName) {
  const ledgerEntry = (appState.decryptedLedger?.members || []).find((x) => x.accountBlindId === accountBlindId);
  const cd = ledgerEntry?.joinDate ? evaluateGooglePlayCooldownStatus(ledgerEntry.joinDate) : null;
  openModal({
    title: t("modalRemoveTitle") + " · " + memberName,
    buildBody: (body) => {
      const warnBox = el("div", "modal-warning-box", t("modalRemoveCooldownWarn"));
      body.appendChild(warnBox);
      if (cd && cd.status === "locked") {
        body.appendChild(
          el(
            "div",
            "pill pill--danger mono",
            t("ledgerCooldownLockedPrefix") + cd.remainingDays + t("ledgerCooldownLockedSuffix") + cd.unlockDate + ")",
          ),
        );
      }
      const checkRow = el("label", "modal-check-row");
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.id = "modal-remove-confirm-cb";
      checkRow.appendChild(cb);
      checkRow.appendChild(el("span", "", t("modalRemoveCheckLabel")));
      body.appendChild(checkRow);
    },
    buildFooter: (foot) => {
      const cancelBtn = el("button", "btn btn--ghost", t("btnCancel"));
      cancelBtn.type = "button";
      cancelBtn.addEventListener("click", closeModal);
      const rmBtn = el("button", "btn btn--danger", t("modalRemoveConfirmBtn"));
      rmBtn.type = "button";
      rmBtn.disabled = true;
      const cb = document.getElementById("modal-remove-confirm-cb");
      cb?.addEventListener("change", () => { rmBtn.disabled = !cb.checked; });
      rmBtn.addEventListener("click", async () => {
        rmBtn.disabled = true;
        closeModal();
        await submitRemoveMember(accountBlindId);
      });
      foot.appendChild(cancelBtn);
      foot.appendChild(rmBtn);
    },
  });
}

function openMandatoryBackupModal({ familyId, familyKey, ownerKey = "", keyVersion = 1, onAck }) {
  openModal({
    title: t("modalBackupTitle"),
    hideClose: true,
    buildBody: (body) => {
      body.appendChild(el("div", "modal-warning-box", t("modalBackupWarn")));
      const addKeyBlock = (label, value) => {
        if (!value) return;
        const box = el("div", "backup-key-row");
        const top = el("div", "subpanel-head-row");
        top.appendChild(el("span", "field__label", label));
        const cpBtn = el("button", "btn btn--ghost btn--sm", t("btnCopyShort"));
        cpBtn.type = "button";
        cpBtn.addEventListener("click", async () => {
          if (await copyTextSafe(value)) showBanner(t("msgCopiedGeneric"), "ok");
        });
        top.appendChild(cpBtn);
        box.appendChild(top);
        box.appendChild(el("code", "mono-code", value));
        body.appendChild(box);
      };
      addKeyBlock(t("familyIdLabel"), familyId);
      addKeyBlock(t(ownerKey ? "dualKeyFamilyOutLabel" : "originalKeyLabel"), familyKey);
      if (ownerKey) addKeyBlock(t("dualKeyOwnerOutLabel"), ownerKey);

      const expBtn = el("button", "btn btn--secondary btn--sm", t("modalBackupExportBtn"));
      expBtn.type = "button";
      expBtn.addEventListener("click", () => {
        const host = typeof window !== "undefined" ? window.location.origin : "https://agy.example.com";
        const content = [
          "agy-family-control v0.9.2 Offline Zero-Knowledge Key Backup Card",
          "Created (Local): " + formatLocalDateTime(Date.now()),
          "Dashboard URL: " + host,
          "Family ID: " + familyId,
          ownerKey ? "Key Version: v" + keyVersion : "Family creation backup (web login not yet configured)",
          "",
          ownerKey ? "Family Shared Key (Share with trusted family members after activation):" : "Original creation key (keep private, required to enable web login):",
          familyKey,
          ownerKey ? "\\nOwner Master Key (STRICTLY PRIVATE - OWNER ONLY):\\n" + ownerKey : "",
          "",
          "Keep this file in an encrypted password manager and delete plain copies from Downloads.",
        ].join("\\n");
        downloadBlobFile(ownerKey ? "agy-family-keys-v" + keyVersion + ".txt" : "agy-family-creation.txt", content, "text/plain;charset=utf-8");
      });
      body.appendChild(expBtn);

      const checkRow = el("label", "modal-check-row");
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.id = "modal-backup-ack-cb";
      checkRow.appendChild(cb);
      checkRow.appendChild(el("span", "", t("modalBackupCheckLabel")));
      body.appendChild(checkRow);
    },
    buildFooter: (foot) => {
      const doneBtn = el("button", "btn btn--primary", t("modalBackupDoneBtn"));
      doneBtn.type = "button";
      doneBtn.disabled = true;
      const cb = document.getElementById("modal-backup-ack-cb");
      cb?.addEventListener("change", () => { doneBtn.disabled = !cb.checked; });
      doneBtn.addEventListener("click", async () => {
        closeModal();
        if (typeof onAck === "function") await onAck();
      });
      foot.appendChild(doneBtn);
    },
  });
}

function openFamilyNameModal() {
  let nameVal = appState.decryptedFamilyName || "";
  openModal({
    title: t("modalFamilyNameTitle"),
    buildBody: (body) => {
      const field = el("label", "field");
      field.appendChild(el("span", "field__label", t("modalFamilyNameLabel")));
      const inp = el("input", "input");
      inp.type = "text";
      inp.maxLength = 48;
      inp.value = nameVal;
      inp.addEventListener("input", () => { nameVal = inp.value; });
      field.appendChild(inp);
      body.appendChild(field);
    },
    buildFooter: (foot) => {
      const cancelBtn = el("button", "btn btn--ghost", t("btnCancel"));
      cancelBtn.type = "button";
      cancelBtn.addEventListener("click", closeModal);
      const saveBtn = el("button", "btn btn--primary", t("btnConfirm"));
      saveBtn.type = "button";
      saveBtn.addEventListener("click", async () => {
        closeModal();
        await saveFamilyLedgerAll({ overrideFamilyName: nameVal.trim() });
      });
      foot.appendChild(cancelBtn);
      foot.appendChild(saveBtn);
    },
  });
}

function openBindDeviceModal(deviceId, existingBoundIds) {
  const members = appState.membersData?.members || [];
  const candidates = members.filter((m) => !existingBoundIds.includes(m.accountBlindId));
  let selectedId = candidates[0]?.accountBlindId || "";
  openModal({
    title: t("modalBindDeviceTitle"),
    buildBody: (body) => {
      body.appendChild(el("p", "muted-small", t("modalBindDeviceDesc")));
      if (candidates.length === 0) {
        body.appendChild(el("div", "empty-hint", t("chatNoCandidates")));
        return;
      }
      const sel = el("select", "input");
      for (const m of candidates) {
        const opt = el("option", "", lastMemberNameMap.get(m.accountBlindId) || shortHex(m.accountBlindId));
        opt.value = m.accountBlindId;
        sel.appendChild(opt);
      }
      sel.addEventListener("change", () => { selectedId = sel.value; });
      body.appendChild(sel);
    },
    buildFooter: (foot) => {
      const cancelBtn = el("button", "btn btn--ghost", t("btnCancel"));
      cancelBtn.type = "button";
      cancelBtn.addEventListener("click", closeModal);
      foot.appendChild(cancelBtn);
      if (selectedId) {
        const okBtn = el("button", "btn btn--primary", t("btnConfirm"));
        okBtn.type = "button";
        okBtn.addEventListener("click", async () => {
          closeModal();
          await handleDeviceAction(deviceId, "bind_account", selectedId);
        });
        foot.appendChild(okBtn);
      }
    },
  });
}

// ============================================================================
// Pure-SVG Charts & Live UI Helpers
// ============================================================================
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
    document.body.classList.toggle("privacy-blur", appState.privacyBlur);
    setButtonLabel(blurBtn, appState.privacyBlur ? t("btnPrivacyBlurOn", lang) : t("btnPrivacyBlur", lang));
    blurBtn.classList.toggle("is-on", appState.privacyBlur);
    blurBtn.setAttribute("aria-pressed", appState.privacyBlur ? "true" : "false");
  }
  const anonBtn = document.getElementById("btn-toggle-anon-view");
  if (anonBtn) {
    anonBtn.textContent = appState.anonymizedShareView ? t("btnAnonViewOn", lang) : t("btnAnonView", lang);
    anonBtn.classList.toggle("is-on", appState.anonymizedShareView);
    anonBtn.setAttribute("aria-pressed", appState.anonymizedShareView ? "true" : "false");
  }
  const autoSel = document.getElementById("vault-autolock-select");
  if (autoSel) autoSel.value = String(appState.autoLockMinutes);
  updateWsStatusIndicator();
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
  const attrs = { x: 0, y: 0, width: fillW, height, rx: height / 2, fill: fillColor };
  if (dataFillAttr) attrs[dataFillAttr] = "1";
  svg.appendChild(svgEl("rect", attrs));
  return svg;
}

function renderTickGauge(remainingPct, tierId, ariaLabel, isSkeleton = false) {
  const gauge = el("div", "tick-gauge");
  gauge.setAttribute("role", "img");
  gauge.setAttribute("aria-label", ariaLabel);
  if (isSkeleton) {
    for (let i = 0; i < TICK_COUNT; i++) {
      gauge.appendChild(el("span", "tick-seg tick-seg--skeleton"));
    }
    return gauge;
  }
  const clamped = Math.max(0, Math.min(100, Number(remainingPct || 0)));
  let filled = Math.round((clamped / 100) * TICK_COUNT);
  if (clamped > 0 && filled === 0) filled = 1;
  if (clamped < 100 && filled === TICK_COUNT) filled = TICK_COUNT - 1;
  for (let i = 0; i < TICK_COUNT; i++) {
    gauge.appendChild(el("span", i < filled ? "tick-seg tick-seg--" + tierId : "tick-seg"));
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
  pat.appendChild(svgEl("rect", { x: 0, y: 0, width: 10, height: 10, fill: isGhost ? "#8f1d28" : "#a83b24" }));
  pat.appendChild(svgEl("rect", { x: 0, y: 0, width: 4, height: 10, fill: isGhost ? "#f47a7a" : "#f6a27b" }));
  defs.appendChild(pat);
  svg.appendChild(defs);
  svg.appendChild(svgEl("rect", { x: 0, y: 0, width, height, rx: 2, fill: "rgba(122,110,88,0.16)" }));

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
  for (const frac of [0.2, 0.4, 0.6, 0.8]) {
    const gx = (width * frac).toFixed(1);
    svg.appendChild(svgEl("line", { x1: gx, x2: gx, y1: 0, y2: height, stroke: "currentColor", "stroke-opacity": "0.18", "stroke-width": "1" }));
  }
  return svg;
}

function renderProportionalBarSvg(parts, scaleTotal = 0) {
  const width = 400;
  const height = 10;
  const sumParts = parts.reduce((sum, p) => sum + Math.max(0, p.value), 0);
  const denom = Math.max(scaleTotal > 0 ? scaleTotal : sumParts, 1);
  const svg = svgEl("svg", {
    class: "ruler-svg",
    viewBox: "0 0 " + width + " " + height,
    preserveAspectRatio: "none",
    role: "img",
  });
  svg.appendChild(svgEl("rect", { x: 0, y: 0, width, height, rx: 2, fill: "rgba(122,110,88,0.15)" }));
  let cursor = 0;
  for (const part of parts) {
    if (part.value <= 0) continue;
    const rawW = (width * part.value) / denom;
    const drawW = Math.min(width - cursor, Math.max(3, rawW - 1.5));
    const rect = svgEl("rect", {
      x: cursor.toFixed(1),
      y: 1,
      width: drawW.toFixed(1),
      height: height - 2,
      rx: 1.5,
      fill: part.color,
    });
    const ttl = svgEl("title");
    ttl.textContent = part.label;
    rect.appendChild(ttl);
    svg.appendChild(rect);
    cursor += drawW + 1.5;
    if (cursor >= width) break;
  }
  for (const frac of [0.25, 0.5, 0.75]) {
    const gx = (width * frac).toFixed(1);
    svg.appendChild(svgEl("line", { x1: gx, x2: gx, y1: 0, y2: height, stroke: "currentColor", "stroke-opacity": "0.16", "stroke-width": "1" }));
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
  const fallbackMs = 0;
  const resolvedMs =
    row && Number(row.windowResetAtMs || 0) > nowMs
      ? Number(row.windowResetAtMs)
      : fallbackMs;
  if (resetInput) resetInput.value = String(resolvedMs);
  if (resetDisplay) resetDisplay.textContent = resolvedMs ? formatResetCombined(resolvedMs, nowMs) : "—";
}

function applyKeyringDrawerState() {
  const section = document.getElementById("sec-keyring");
  const body = document.getElementById("keyring-body");
  const trigger = document.getElementById("btn-toggle-keyring");
  const toggleText = document.getElementById("keyring-toggle-text");
  const stateChip = document.getElementById("keyring-state-chip");
  if (!section || !body || !trigger) return;

  const isAuthScreen = appState.needsAdminAuth && !appState.isDemo;
  const pendingSetup = appState.summary?.viewer?.role === "admin" && appState.summary?.v2KeysConfigured === false;
  const shouldPriority = !isAuthScreen && (!vaultState.unlocked || appState.needsBootstrap || pendingSetup);
  const expanded = appState.keyringExpanded !== null ? appState.keyringExpanded : shouldPriority;

  section.classList.toggle("keyring-panel--priority", shouldPriority);
  body.classList.toggle("is-hidden", !expanded);
  trigger.setAttribute("aria-expanded", expanded ? "true" : "false");
  if (toggleText) toggleText.textContent = expanded ? t("btnCollapse") : t("btnExpand");
  if (stateChip) {
    stateChip.textContent = vaultState.unlocked ? t("keyringChipUnlocked") : t("keyringChipLocked");
    stateChip.className = vaultState.unlocked ? "pill pill--ok" : "pill pill--warn";
  }
}

// 1-Second Global Live Ticker: Leases, Bucket Resets, Votes, Enrollment, Slots, PIN Lockout & Vault 60s Warning
function tickLiveTimers() {
  if (typeof document === "undefined") return;
  const nowMs = Date.now();

  document.querySelectorAll("[data-lease-expires-ms]").forEach((card) => {
    const expMs = Number(card.getAttribute("data-lease-expires-ms") || 0);
    const remSec = Math.max(0, Math.round((expMs - nowMs) / 1000));
    const clockEl = card.querySelector("[data-lease-clock]");
    const secEl = card.querySelector("[data-lease-sec]");
    const barEl = card.querySelector("[data-lease-bar]");
    if (clockEl) clockEl.textContent = pad2(Math.floor(remSec / 60)) + ":" + pad2(remSec % 60);
    if (secEl) secEl.textContent = t("leaseRemainPrefix") + remSec + t("leaseRemainSuffix");
    if (barEl) {
      const pct = Math.max(0, Math.min(100, (remSec / LEASE_TOTAL_SEC) * 100));
      barEl.setAttribute("width", String(Math.round((240 * pct) / 100)));
    }
  });

  TideConsole.tickComparison(nowMs);
  document.querySelectorAll("[data-bucket-reset-ms]").forEach((node) => {
    const resetMs = Number(node.getAttribute("data-bucket-reset-ms") || 0);
    if (resetMs > 0) node.textContent = formatResetCountdown(resetMs, nowMs);
  });

  document.querySelectorAll("[data-vote-expires-ms]").forEach((node) => {
    const expMs = Number(node.getAttribute("data-vote-expires-ms") || 0);
    if (expMs > 0) {
      if (expMs <= nowMs) {
        node.closest(".enroll-code-row")?.remove();
        node.closest("#enroll-output")?.classList.add("is-hidden");
      }
      node.textContent =
        expMs > nowMs
          ? t("grantExpiresPrefix") + formatDurationShort(expMs - nowMs)
          : t("grantStatusExpired");
    }
  });

  document.querySelectorAll("[data-enroll-expires-ms]").forEach((node) => {
    const expMs = Number(node.getAttribute("data-enroll-expires-ms") || 0);
    if (expMs > 0) {
      if (expMs <= nowMs) {
        node.closest(".enroll-code-row")?.remove();
        node.closest("#enroll-output")?.classList.add("is-hidden");
      }
      node.textContent =
        expMs > nowMs
          ? t("enrollCountdownPrefix") + formatDurationShort(expMs - nowMs)
          : t("enrollExpiredTag");
    }
  });

  document.querySelectorAll("[data-slot-until-ms]").forEach((node) => {
    const untilMs = Number(node.getAttribute("data-slot-until-ms") || 0);
    if (untilMs > 0) {
      node.textContent = untilMs > nowMs ? formatDurationShort(untilMs - nowMs) : t("enrollExpiredTag");
    }
  });

  // WS reconnect countdown refresh
  if (appState.wsState === "reconnecting" && appState.wsReconnectAtMs > nowMs) {
    updateWsStatusIndicator();
  }

  // PIN Lockout countdown
  const lockNote = document.getElementById("seat-claim-lockout-note");
  const claimBtn = document.getElementById("btn-submit-seat-claim");
  if (lockNote && appState.pinLockoutUntilMs > 0) {
    const remSec = Math.ceil((appState.pinLockoutUntilMs - nowMs) / 1000);
    if (remSec > 0) {
      lockNote.textContent = localizeErrorCode("pin_locked", appState.locale, { retryAfterSec: remSec });
      lockNote.classList.remove("is-hidden");
      if (claimBtn) claimBtn.disabled = true;
    } else {
      appState.pinLockoutUntilMs = 0;
      lockNote.classList.add("is-hidden");
      if (claimBtn) claimBtn.disabled = false;
    }
  }

  // 60-second pre-auto-lock warning bar + automatic memory zeroization (U31)
  const lockBar = document.getElementById("vault-autolock-bar");
  const lockTxt = document.getElementById("vault-autolock-text");
  if (!appState.isDemo && (vaultState.unlocked || vaultState.ownerUnlocked)) {
    const timeoutMs = appState.autoLockMinutes * 60 * 1000;
    const remMs = timeoutMs - (nowMs - lastActivityMs);
    if (remMs <= 0) {
      if (lockBar) lockBar.classList.add("is-hidden");
      void zeroizeVaultAndSignOut("msgAutoLocked");
    } else if (remMs <= 60_000) {
      const remSec = Math.ceil(remMs / 1000);
      if (lockTxt) lockTxt.textContent = t("vaultAutoLockWarnPrefix") + remSec + t("vaultAutoLockWarnSuffix");
      lockBar?.classList.remove("is-hidden");
    } else {
      lockBar?.classList.add("is-hidden");
    }
  } else {
    lockBar?.classList.add("is-hidden");
  }
}

// ============================================================================
// API Client & Resilient WebSocket Engine (B-07 + U07)
// ============================================================================
async function apiFetch(path, options = {}, pdf = false) {
  const headers = new Headers(options.headers || {});
  headers.set("Accept", pdf ? "application/pdf" : "application/json");
  if (vaultState.ownerUnlocked && vaultState.ownerAuthProofHex) {
    headers.set("X-Agy-Owner-Proof", vaultState.ownerAuthProofHex);
  } else if (appState.authMode === "family_key" && vaultState.memberAuthProofHex) {
    headers.set("X-Agy-Family-Proof", vaultState.memberAuthProofHex);
    const mSess = readMemberSessionToken();
    if (mSess) headers.set("X-Agy-Member-Session", mSess);
  } else {
    const sessionToken = readSessionAdminToken();
    if (sessionToken) {
      headers.set("X-Agy-Admin-Token", sessionToken);
      if (appState.selectedAdminFamilyId && !String(path || "").startsWith("/api/v1/dashboard/admin/families")) {
        headers.set("X-Agy-Family-Id", appState.selectedAdminFamilyId);
      }
    }
  }
  if (options.method && options.method !== "GET") {
    headers.set("X-Requested-With", "agy-fc-dashboard");
    headers.set("Content-Type", "application/json");
  }
  const resp = await fetch(path, { ...options, redirect: "error", headers });
  if (pdf && resp.ok) {
    if (resp.headers.get("Content-Type")?.split(";")[0] !== "application/pdf") throw new Error("invalid_pdf");
    return resp.blob();
  }
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    const code = data.error || "HTTP_" + resp.status;
    const err = new Error(localizeErrorCode(code, appState.locale, data));
    err.status = resp.status;
    err.errorCode = code;
    err.data = data;
    throw err;
  }
  return data;
}

function updateWsStatusIndicator() {
  if (typeof document === "undefined") return;
  const btn = document.getElementById("ws-status-btn");
  const txt = document.getElementById("ws-status-text");
  if (!btn || !txt) return;
  const hide = appState.isDemo || appState.needsAdminAuth || appState.needsBootstrap || appState.wsState === "idle";
  btn.classList.toggle("is-hidden", hide);
  if (hide) return;
  const dot = btn.querySelector(".status-dot");
  if (appState.wsState === "connected") {
    btn.className = "pill pill--ok ws-pill";
    if (dot) dot.className = "status-dot status-dot--ok";
    txt.textContent = t("wsConnected");
  } else if (appState.wsState === "connecting") {
    btn.className = "pill pill--muted ws-pill";
    if (dot) dot.className = "status-dot status-dot--muted";
    txt.textContent = t("wsConnecting");
  } else if (appState.wsState === "reconnecting") {
    const remS = Math.max(1, Math.ceil((appState.wsReconnectAtMs - Date.now()) / 1000));
    btn.className = "pill pill--warn ws-pill";
    if (dot) dot.className = "status-dot status-dot--warn";
    txt.textContent = t("wsReconnectingPrefix") + remS + t("wsReconnectingSuffix");
  } else {
    btn.className = "pill pill--danger ws-pill";
    if (dot) dot.className = "status-dot status-dot--danger";
    txt.textContent = t("wsDisconnected");
  }
}

function teardownWebSocket() {
  if (appState.wsReconnectTimer) {
    clearTimeout(appState.wsReconnectTimer);
    appState.wsReconnectTimer = null;
  }
  if (appState.wsKeepaliveTimer) {
    clearInterval(appState.wsKeepaliveTimer);
    appState.wsKeepaliveTimer = null;
  }
  if (appState.ws) {
    const old = appState.ws;
    appState.ws = null;
    try { old.close(); } catch { /* ignore */ }
  }
}

function scheduleWsReconnect() {
  if (appState.isDemo || appState.needsAdminAuth || appState.needsBootstrap) {
    appState.wsState = "idle";
    updateWsStatusIndicator();
    return;
  }
  const delaySec = Math.min(30, Math.pow(2, Math.min(4, appState.wsReconnectAttempt)) * 2);
  appState.wsReconnectAttempt += 1;
  appState.wsState = "reconnecting";
  appState.wsReconnectAtMs = Date.now() + delaySec * 1000;
  updateWsStatusIndicator();
  if (appState.wsReconnectTimer) clearTimeout(appState.wsReconnectTimer);
  appState.wsReconnectTimer = setTimeout(() => {
    connectDashboardWebSocket(true);
  }, delaySec * 1000);
}

function connectDashboardWebSocket(isRetry = false) {
  if (appState.familyInfo?.realtimeAvailable === false) {
    teardownWebSocket();
    appState.wsState = "idle";
    updateWsStatusIndicator();
    return;
  }
  if (appState.isDemo || typeof WebSocket === "undefined") return;
  if (!isRetry) appState.wsReconnectAttempt = 0;
  teardownWebSocket();
  try {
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
      proofObj = {
        k: "admin",
        v: readSessionAdminToken(),
        ...(appState.selectedAdminFamilyId ? { f: appState.selectedAdminFamilyId } : {}),
      };
    }
    if (!proofObj) {
      appState.wsState = "idle";
      updateWsStatusIndicator();
      return;
    }
    appState.wsState = "connecting";
    updateWsStatusIndicator();
    const protoB64 = bytesToBase64Url(enc.encode(JSON.stringify(proofObj)));
    const wsProto = window.location.protocol === "https:" ? "wss:" : "ws:";
    const wsUrl = wsProto + "//" + window.location.host + "/api/v1/dashboard/ws";
    const ws = new WebSocket(wsUrl, ["agy-fc-dash-v2", "proof." + protoB64]);

    ws.addEventListener("open", () => {
      appState.wsState = "connected";
      appState.wsReconnectAttempt = 0;
      appState.wsReconnectAtMs = 0;
      updateWsStatusIndicator();
      appState.wsKeepaliveTimer = setInterval(() => {
        if (appState.ws === ws && ws.readyState === WebSocket.OPEN) {
          try { ws.send("ping"); } catch { /* ignore */ }
        }
      }, 30_000);
    });

    ws.addEventListener("close", () => {
      if (appState.ws !== ws) return;
      if (appState.wsKeepaliveTimer) {
        clearInterval(appState.wsKeepaliveTimer);
        appState.wsKeepaliveTimer = null;
      }
      appState.ws = null;
      scheduleWsReconnect();
    });

    ws.addEventListener("error", () => {
      if (appState.ws !== ws) return;
      appState.wsState = "disconnected";
      updateWsStatusIndicator();
    });

    ws.addEventListener("message", async (ev) => {
      const raw = String(ev.data || "");
      if (raw === "pong") return;
      try {
        const msg = JSON.parse(raw);
        if (msg.type === "SLOT_QUEUE_UPDATED" && Array.isArray(msg.slotQueue)) {
          appState.slotQueue = msg.slotQueue;
          if (appState.summary?.liveState) appState.summary.liveState.slotQueue = msg.slotQueue;
          renderSlotQueue();
          maybeSendBrowserNotification(t("brandTitle"), t("whEvSlotReady"));
        } else if (msg.type === "LEASE_UPDATED") {
          await loadLiveDashboard(true);
        } else if (
          msg.type === "GRANT_REQUEST_CREATED" ||
          msg.type === "GRANT_VOTE_UPDATED" ||
          msg.type === "GRANT_DECIDED" ||
          msg.type === "RECONCILIATION_ALERT" ||
          msg.type === "POLICY_UPDATED" ||
          msg.type === "ROSTER_UPDATED" ||
          msg.type === "VIOLATION_ALERT"
        ) {
          if (msg.type === "GRANT_REQUEST_CREATED") {
            maybeSendBrowserNotification(t("brandTitle"), t("whEvGrantCreated"));
          } else if (msg.type === "RECONCILIATION_ALERT") {
            maybeSendBrowserNotification(t("brandTitle"), t("whEvReconAlert"));
          } else if (msg.type === "VIOLATION_ALERT") {
            maybeSendBrowserNotification(t("brandTitle"), t("whEvPolicyViolation"));
          }
          await loadLiveDashboard(true);
        } else if (msg.type === "CHAT_MESSAGE_CREATED" && msg.message) {
          const rid = msg.roomId || msg.message.roomId;
          if (rid === appState.activeChatRoomId) {
            if (!appState.chatMessages.some((m) => m.msgId === msg.message.msgId)) {
              appState.chatMessages.push(msg.message);
              await renderChatMessages();
            }
          } else if (rid) {
            appState.chatUnreadByRoom.set(rid, (appState.chatUnreadByRoom.get(rid) || 0) + 1);
            await renderChatSection(appState.summary?.family?.familyId || vaultState.familyId, lastMemberNameMap);
          }
          const myBlind = appState.summary?.viewer?.accountBlindId || "";
          if (msg.message.senderAccountBlindId !== myBlind) {
            maybeSendBrowserNotification(t("chatTitle"), t("navChat"));
          }
        }
      } catch { /* ignore malformed frame */ }
    });
    appState.ws = ws;
  } catch {
    appState.wsState = "disconnected";
    updateWsStatusIndicator();
  }
}

async function resolveMemberProfile(familyId, accountBlindId, e2eeProfileBlob, accessPolicy = "authorized") {
  if (vaultState.unlocked && vaultState.familyId === familyId && e2eeProfileBlob) {
    const decProf = await decryptE2eeObject(
      vaultState.kE2ee,
      AAD_BUILDERS.memberProfile(familyId, accountBlindId),
      e2eeProfileBlob,
    );
    if (decProf) {
      return normalizeMemberProfile(decProf, accessPolicy);
    }
  }
  return normalizeMemberProfile(null, accessPolicy);
}

async function resolveMemberLabel(familyId, accountBlindId, e2eeProfileBlob, accessPolicy = "authorized") {
  const prof = await resolveMemberProfile(familyId, accountBlindId, e2eeProfileBlob, accessPolicy);
  if (prof.nickname) return prof.nickname;
  return t("blindPrefix") + shortHex(accountBlindId);
}

// ============================================================================
// Hash Handoff Capture & Post-Unlock Redemption (U04)
// ============================================================================
function captureHashHandoffOnBoot() {
  if (typeof window === "undefined") return;
  const hash = window.location.hash || "";
  const m = hash.match(/handoff=([A-Za-z0-9_-]{16,256})/);
  if (!m) return;
  writeStashedHandoff(m[1]);
  try {
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
  } catch { /* ignore */ }
}

async function redeemStashedHandoffIfPresent() {
  const handoffToken = readStashedHandoff();
  if (!handoffToken || appState.isDemo) return;
  if (!vaultState.memberAuthProofHex && !vaultState.ownerAuthProofHex && !readSessionAdminToken()) {
    return;
  }
  writeStashedHandoff("");
  try {
    const res = await apiFetch("/api/v1/dashboard/handoff/redeem", {
      method: "POST",
      body: JSON.stringify({ handoffToken }),
    });
    if (res.sessionToken) {
      writeMemberSessionToken(res.sessionToken);
      showBanner(t("msgSeatClaimOk"), "ok");
    }
  } catch (err) {
    showBanner(
      err.errorCode === "invalid_or_expired_handoff" ? t("msgHandoffExpired") : t("msgSeatClaimFail") + err.message,
      "warn",
    );
  }
}

// ============================================================================
// Offline Interactive ?demo=1 Dataset (Full v0.4.0 Modules + Real WebCrypto)
// ============================================================================
async function buildOfflineDemoDataset() {
  const demoFamilyId = "00000000-0000-4000-8000-000000000001";
  const demoPasskey = "agy-fam-v1-ZGVtb19mYW1pbHlfcGFzc2tleV8yNTZiaXRfZW50cm9weQ";
  const keys = await deriveFamilyKeys(demoPasskey, demoFamilyId, 10000);
  const ownerKp = await generateOwnerAsymmetricKeyPair();

  vaultState = {
    unlocked: true,
    familyId: demoFamilyId,
    ...keys,
    ownerUnlocked: true,
    ownerAuthProofHex: "demo",
    kOwnerWrap: null,
    adminEcdhPrivateKey: ownerKp.privateKey,
    memberEcdhPrivateKey: null,
    memberEcdhPublicJwk: "",
  };
  appState.chatRoomKeyCache.clear();

  const famInput = document.getElementById("input-family-id");
  const passInput = document.getElementById("input-passkey");
  if (famInput) famInput.value = demoFamilyId;
  if (passInput) passInput.value = demoPasskey;

  const nowMs = Date.now();
  const resetGem5hMs = nowMs + 285 * 60_000;
  const resetGemWeeklyMs = nowMs + (3 * 24 + 14) * 3_600_000;
  const reset3p5hMs = nowMs + 183 * 60_000;
  const reset3pWeeklyMs = nowMs + (4 * 24 + 8) * 3_600_000;

  const [s1Id, s2Id, s3Id, s4Id, s5Id, s6Id] = await Promise.all([
    computeAccountBlindId(keys.kBlind, "owner@example.com"),
    computeAccountBlindId(keys.kBlind, "member2@example.com"),
    computeAccountBlindId(keys.kBlind, "member3@example.com"),
    computeAccountBlindId(keys.kBlind, "member4@example.com"),
    computeAccountBlindId(keys.kBlind, "member5@example.com"),
    computeAccountBlindId(keys.kBlind, "member6@example.org"),
  ]);

  const seatDefs = [
    [s1Id, t("demoSeat1Name"), "owner@example.com", { antigravity: true, googleOne: true, youtubePremium: true, geminiPro: true, playFamily: true }, appState.locale === "en" ? ["Owner", "Core Dev"] : ["家庭主号", "主力开发"]],
    [s2Id, t("demoSeat2Name"), "linqi@example.com", { antigravity: true, googleOne: true, youtubePremium: true, geminiPro: true, playFamily: false }, appState.locale === "en" ? ["Backend", "Night Shift"] : ["后端开发", "夜间档"]],
    [s3Id, t("demoSeat3Name"), "shenyan@example.com", { antigravity: true, googleOne: true, youtubePremium: false, geminiPro: true, playFamily: true }, appState.locale === "en" ? ["Frontend"] : ["前端开发"]],
    [s4Id, t("demoSeat4Name"), "suhe@example.com", { antigravity: true, googleOne: true, youtubePremium: true, geminiPro: false, playFamily: false }, appState.locale === "en" ? ["Design"] : ["交互设计"]],
    [s5Id, t("demoSeat5Name"), "guyan@example.com", { antigravity: true, googleOne: false, youtubePremium: false, geminiPro: true, playFamily: false }, appState.locale === "en" ? ["Pending Setup"] : ["待装插件"]],
    [s6Id, t("demoSeat6Name"), "zhouming@example.org", { antigravity: false, googleOne: true, youtubePremium: true, geminiPro: false, playFamily: true }, appState.locale === "en" ? ["Media Only"] : ["影音专享"]],
  ];
  const profBlobs = await Promise.all(
    seatDefs.map(([id, nickname, email, permissions, tags]) =>
      encryptE2eeObject(keys.kE2ee, AAD_BUILDERS.memberProfile(demoFamilyId, id), {
        v: 2,
        nickname,
        emailMasked: maskEmailPrefix3(email),
        permissions,
        tags,
      }),
    ),
  );

  const devDefs = [
    ["10000000-0000-4000-8000-000000000011", t("demoDev1Label"), s1Id, nowMs - 45_000],
    ["10000000-0000-4000-8000-000000000022", t("demoDev2Label"), s2Id, nowMs - 120_000],
    ["10000000-0000-4000-8000-000000000033", t("demoDev3Label"), s3Id, nowMs - 240_000],
    ["10000000-0000-4000-8000-000000000044", t("demoDev4Label"), s4Id, nowMs - 3_900_000],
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
        AAD_BUILDERS.chatMsg(demoFamilyId, m.roomId, m.id),
        { text: m.text },
      ),
    })),
  );

  // Demo E2EE Lifecycle Ledger, Covenant & Family Name
  const demoLedger = {
    version: 1,
    updatedAtMs: nowMs,
    billingCycle: "monthly",
    defaultCurrency: appState.locale === "en" ? "USD" : "CNY",
    renewalDay: 15,
    members: [
      { accountBlindId: s1Id, joinDate: "2025-06-15", costShareAmount: appState.locale === "en" ? 5 : 35, paidThrough: "2027-01-15" },
      { accountBlindId: s2Id, joinDate: "2026-04-02", costShareAmount: appState.locale === "en" ? 5 : 35, paidThrough: "2027-01-15" },
      { accountBlindId: s3Id, joinDate: "2026-07-20", costShareAmount: appState.locale === "en" ? 5 : 35, paidThrough: "2027-01-15" },
      { accountBlindId: s4Id, joinDate: "2026-09-10", costShareAmount: appState.locale === "en" ? 5 : 35, paidThrough: "2026-12-15" },
      { accountBlindId: s5Id, joinDate: "2026-11-01", costShareAmount: appState.locale === "en" ? 5 : 35, paidThrough: "2026-12-15" },
    ],
  };
  appState.decryptedLedger = demoLedger;
  appState.decryptedCovenant = defaultCovenantObject(appState.locale);
  appState.decryptedFamilyName = t("demoFamilyName");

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

  const hourly24h = [];
  const hourCurve = [
    0.1, 0.05, 0.0, 0.0, 0.0, 0.08, 0.25, 0.6, 1.1, 1.45, 1.3, 0.95,
    0.72, 1.25, 1.68, 1.52, 1.18, 0.85, 0.62, 0.92, 1.34, 1.15, 0.78, 0.64,
  ];
  for (let h = 23; h >= 0; h--) {
    const ts = nowMs - h * 3_600_000;
    const dt = new Date(ts);
    const f = hourCurve[23 - h] || 0.2;
    hourly24h.push({
      hourKey: pad2(dt.getHours()) + ":00",
      hourStartMs: Math.floor(ts / 3_600_000) * 3_600_000,
      stepsCount: Math.round(12 * f),
      totalTokens: Math.round(210_000 * f),
      costMicroUsd: Math.round(320_000 * f),
    });
  }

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

  appState.slotQueue = [
    {
      queueId: "90000000-0000-4000-8000-000000000001",
      accountBlindId: s2Id,
      bucketId: "3p-5h",
      workloadKind: "heavy_goal",
      status: "waiting",
      reservedFromMs: nowMs + 180_000,
      reservedUntilMs: nowMs + 33 * 60_000,
      graceRequestedAtMs: null,
      isOwn: false,
    },
  ];

  appState.summary = {
    needsBootstrap: false,
    viewer: { accountBlindId: s1Id, role: "admin" },
    v2KeysConfigured: true,
    family: {
      familyId: demoFamilyId,
      privacyMode: "e2ee_strict",
      policyRevision: 11,
      ownerAccountBlindId: s1Id,
      votingQuorumMode: "all",
      votingTtlMinutes: 30,
      priceCatalogVersion: 3,
      hasE2eeLedger: true,
      hasE2eeCovenant: true,
    },
    todayKey: new Date(nowMs).toISOString().slice(0, 10),
    todayTotals: { stepsCount: 112, totalTokens: 2_310_000, costMicroUsd: 3_180_000, buckets: [] },
    calibrations: [
      { bucketId: "3p-5h", medianFullPoolMicroUsd: 320_000_000, defaultFullPoolMicroUsd: 200_000_000, sampleCount: 14, calibrated: true, manualOverride: false, updatedAtMs: nowMs },
      { bucketId: "3p-weekly", medianFullPoolMicroUsd: 1_650_000_000, defaultFullPoolMicroUsd: 800_000_000, sampleCount: 8, calibrated: true, manualOverride: false, updatedAtMs: nowMs },
      { bucketId: "gemini-5h", medianFullPoolMicroUsd: 240_000_000, defaultFullPoolMicroUsd: 200_000_000, sampleCount: 9, calibrated: true, manualOverride: false, updatedAtMs: nowMs },
      { bucketId: "gemini-weekly", medianFullPoolMicroUsd: 800_000_000, defaultFullPoolMicroUsd: 800_000_000, sampleCount: 2, calibrated: false, manualOverride: false, updatedAtMs: nowMs },
    ],
    pendingGrants: [],
    liveState: {
      serverTimeMs: nowMs,
      promptCredits: { available: 1000, monthly: 1000, unexpectedDrop: false },
      slotQueue: appState.slotQueue,
      liveLedger: [
        { accountBlindId: s1Id, bucketId: "gemini-5h", windowResetAtMs: resetGem5hMs, usedEstimatedPpm: 60_000, effectiveCeilingPpm: 400_000, officialRemPpm: 860_000, updatedAtMs: nowMs },
        { accountBlindId: s3Id, bucketId: "gemini-5h", windowResetAtMs: resetGem5hMs, usedEstimatedPpm: 50_000, effectiveCeilingPpm: 350_000, officialRemPpm: 860_000, updatedAtMs: nowMs },
        { accountBlindId: s4Id, bucketId: "gemini-5h", windowResetAtMs: resetGem5hMs, usedEstimatedPpm: 30_000, effectiveCeilingPpm: 300_000, officialRemPpm: 860_000, updatedAtMs: nowMs },
        { accountBlindId: s1Id, bucketId: "gemini-weekly", windowResetAtMs: resetGemWeeklyMs, usedEstimatedPpm: 140_000, effectiveCeilingPpm: 400_000, officialRemPpm: 740_000, updatedAtMs: nowMs },
        { accountBlindId: s1Id, bucketId: "3p-5h", windowResetAtMs: reset3p5hMs, usedEstimatedPpm: 240_000, effectiveCeilingPpm: 300_000, officialRemPpm: 220_000, updatedAtMs: nowMs },
        { accountBlindId: s2Id, bucketId: "3p-5h", windowResetAtMs: reset3p5hMs, usedEstimatedPpm: 200_000, effectiveCeilingPpm: 250_000, officialRemPpm: 220_000, updatedAtMs: nowMs },
        { accountBlindId: s3Id, bucketId: "3p-5h", windowResetAtMs: reset3p5hMs, usedEstimatedPpm: 150_000, effectiveCeilingPpm: 200_000, officialRemPpm: 220_000, updatedAtMs: nowMs },
        { accountBlindId: s4Id, bucketId: "3p-5h", windowResetAtMs: reset3p5hMs, usedEstimatedPpm: 90_000, effectiveCeilingPpm: 150_000, officialRemPpm: 220_000, updatedAtMs: nowMs },
        { accountBlindId: s1Id, bucketId: "3p-weekly", windowResetAtMs: reset3pWeeklyMs, usedEstimatedPpm: 260_000, effectiveCeilingPpm: 300_000, officialRemPpm: 280_000, updatedAtMs: nowMs },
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
          officialUsedPct: 78.0,
          reportedTotalUsedPct: 68.0,
          unattributedGapPct: 10.0,
          ghostDropPct: 0,
          status: "alert_unattributed",
          suspectCount: 1,
          authorizedNotInstalledBlindIds: [s5Id],
          authorizedOfflineOrSuspectBlindIds: [],
          restrictedViolationBlindIds: [],
          analysisSeverity: "critical_unattributed",
        },
        {
          bucketId: "gemini-5h",
          officialUsedPct: 14.0,
          reportedTotalUsedPct: 14.0,
          unattributedGapPct: 0.0,
          ghostDropPct: 0,
          status: "reconciled",
          suspectCount: 1,
          authorizedNotInstalledBlindIds: [s5Id],
          authorizedOfflineOrSuspectBlindIds: [],
          restrictedViolationBlindIds: [],
          analysisSeverity: "info_pending_install",
        },
      ],
      unmonitoredAnalysis: {
        analysisSeverity: "critical_unattributed",
        authorizedNotInstalledBlindIds: [s5Id],
        authorizedOfflineOrSuspectBlindIds: [],
        restrictedViolationBlindIds: [],
        worstBucketId: "3p-5h",
        officialUsedPct: 78.0,
        reportedTotalUsedPct: 68.0,
        unattributedGapPct: 10.0,
        ghostDropPct: 0,
      },
      recentViolations: [],
    },
  };

  appState.votingSettings = { votingQuorumMode: "all", votingTtlMinutes: 30 };
  appState.minClientVersion = "0.7.0";
  appState.forensicsSummary = {
    totalAlerts7d: 2,
    byKind: { "bucket.rollback": 0, "session.wipe": 1, "payload.anomaly": 0, "lock.bypassed": 0, "version.downgrade": 0 },
    flaggedSoloMembers: 0,
    dropSnapshots14d: 3,
    versionBlockedDevices: 0,
    recentEvents: [
      {
        eventId: "f-demo-1",
        accountBlindId: s5Id,
        kind: "session.wipe",
        bucketId: "3p-5h",
        detailCode: "watermark_drop",
        occurredAtMs: nowMs - 7_200_000,
      },
    ],
  };
  appState.keyEpochs = [
    { epoch: 1, reason: "initial", createdAtMs: nowMs - 86_400_000 * 30 },
  ];
  appState.violations = [
    {
      alertId: "v-demo-1",
      accountBlindId: s6Id,
      actorRole: "member",
      violationKind: "restricted_usage_attempt",
      bucketId: "3p-5h",
      detailCode: "hook_blocked",
      occurredAtMs: nowMs - 1_200_000,
    },
  ];
  appState.expectedClientHashes = [];

  const makeDemoPols = (allocPpm, burstPpm, tailPpm) => [
    { bucketId: "3p-5h", allocatedPpm: allocPpm, burstMaxPpm: burstPpm, elasticFreezeFloorPpm: 600_000, tailBurstMaxPpm: tailPpm, tailPoolFloorPpm: 500_000, tailWindowMinutes: 45, hardBlockEnabled: true },
    { bucketId: "3p-weekly", allocatedPpm: allocPpm, burstMaxPpm: burstPpm, elasticFreezeFloorPpm: 600_000, tailBurstMaxPpm: tailPpm, tailPoolFloorPpm: 500_000, tailWindowMinutes: 1440, hardBlockEnabled: true },
    { bucketId: "gemini-5h", allocatedPpm: allocPpm, burstMaxPpm: burstPpm, elasticFreezeFloorPpm: 600_000, tailBurstMaxPpm: tailPpm, tailPoolFloorPpm: 500_000, tailWindowMinutes: 45, hardBlockEnabled: true },
    { bucketId: "gemini-weekly", allocatedPpm: allocPpm, burstMaxPpm: burstPpm, elasticFreezeFloorPpm: 600_000, tailBurstMaxPpm: tailPpm, tailPoolFloorPpm: 500_000, tailWindowMinutes: 1440, hardBlockEnabled: true },
  ];
  appState.membersData = {
    todayKey: appState.summary.todayKey,
    members: [
      { accountBlindId: s1Id, role: "admin", accessPolicy: "authorized", status: "active", pluginInstalled: true, activeStatus: "installed_online", lastSeenMs: nowMs - 45_000, integrityStatus: "verified", clientVersion: "0.8.3", liveWindowUsedPct: 24.0, hasPin: true, e2eeProfileBlob: profBlobs[0], policies: makeDemoPols(300_000, 400_000, 450_000), todayUsage: { stepsCount: 44, totalTokens: 920_000, costMicroUsd: 1_260_000 } },
      { accountBlindId: s2Id, role: "member", accessPolicy: "authorized", status: "active", pluginInstalled: true, activeStatus: "installed_online", lastSeenMs: nowMs - 120_000, integrityStatus: "verified", clientVersion: "0.8.3", liveWindowUsedPct: 20.0, hasPin: true, e2eeProfileBlob: profBlobs[1], policies: makeDemoPols(250_000, 350_000, 400_000), todayUsage: { stepsCount: 33, totalTokens: 710_000, costMicroUsd: 1_040_000 } },
      { accountBlindId: s3Id, role: "member", accessPolicy: "authorized", status: "active", pluginInstalled: true, activeStatus: "installed_online", lastSeenMs: nowMs - 240_000, integrityStatus: "verified", clientVersion: "0.8.3", liveWindowUsedPct: 15.0, hasPin: true, e2eeProfileBlob: profBlobs[2], policies: makeDemoPols(200_000, 350_000, 400_000), todayUsage: { stepsCount: 22, totalTokens: 430_000, costMicroUsd: 560_000 } },
      { accountBlindId: s4Id, role: "member", accessPolicy: "authorized", status: "active", pluginInstalled: true, activeStatus: "installed_idle", lastSeenMs: nowMs - 3_900_000, integrityStatus: "verified", clientVersion: "0.8.3", liveWindowUsedPct: 9.0, hasPin: true, e2eeProfileBlob: profBlobs[3], policies: makeDemoPols(150_000, 300_000, 350_000), todayUsage: { stepsCount: 13, totalTokens: 250_000, costMicroUsd: 320_000 } },
      { accountBlindId: s5Id, role: "member", accessPolicy: "authorized", status: "active", pluginInstalled: false, activeStatus: "not_installed", lastSeenMs: null, integrityStatus: "unknown", clientVersion: null, liveWindowUsedPct: 0, hasPin: false, e2eeProfileBlob: profBlobs[4], policies: makeDemoPols(100_000, 250_000, 300_000), todayUsage: { stepsCount: 0, totalTokens: 0, costMicroUsd: 0 } },
      { accountBlindId: s6Id, role: "member", accessPolicy: "restricted", status: "active", pluginInstalled: false, activeStatus: "not_installed", lastSeenMs: null, integrityStatus: "unknown", clientVersion: null, liveWindowUsedPct: 0, hasPin: false, e2eeProfileBlob: profBlobs[5], policies: [], todayUsage: { stepsCount: 0, totalTokens: 0, costMicroUsd: 0 } },
    ],
    devices: devDefs.map(([deviceId, , boundId, lastSeen], idx) => ({
      deviceId,
      status: "active",
      boundAccountBlindId: boundId,
      boundAccountBlindIds: [boundId],
      lastFlushedAtMs: lastSeen,
      integrityStatus: "verified",
      clientVersion: "0.7.0",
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
      quorumMode: "all",
      bucketOfficialRemainingPpm: 220_000,
      myVote: null,
      expiresAtMs: nowMs + 25 * 60_000,
      createdAtMs: nowMs - 180_000,
    },
  ];

  appState.webhooks = [
    {
      webhookId: "70000000-0000-4000-8000-000000000001",
      channelType: "telegram",
      label: appState.locale === "en" ? "Family Alerts Telegram Bot" : "家庭通知 Telegram Bot",
      targetUrl: "https://api.telegram.org/bot<redacted>/sendMessage",
      hasSecret: true,
      events: ["grant_created", "pool_threshold", "quota_reset", "renewal_reminder"],
      enabled: true,
      cooldownSec: 300,
      lastSentAtMs: nowMs - 3_600_000,
      lastStatusCode: 200,
    },
    {
      webhookId: "70000000-0000-4000-8000-000000000002",
      channelType: "generic",
      label: appState.locale === "en" ? "Home Server Webhook" : "家庭自动化 Webhook",
      targetUrl: "https://hooks.example.com/agy-family",
      hasSecret: true,
      events: ["reconciliation_alert", "prompt_credits_drop", "slot_queue_ready"],
      enabled: true,
      cooldownSec: 600,
      lastSentAtMs: nowMs - 18_000_000,
      lastStatusCode: 200,
    },
  ];

  appState.priceCatalog = {
    priceCatalogVersion: 3,
    entries: [
      { modelPattern: "claude-opus-4-6", bucketGroup: "3p", inputPerM: 5, outputPerM: 25, cacheReadPerM: 0.5, cacheWritePerM: 6.25 },
      { modelPattern: "claude-sonnet-4-6", bucketGroup: "3p", inputPerM: 3, outputPerM: 15, cacheReadPerM: 0.3, cacheWritePerM: 3.75 },
      { modelPattern: "gemini-4-neon", bucketGroup: "gemini", inputPerM: 1.25, outputPerM: 10, cacheReadPerM: 0.125, cacheWritePerM: 1.5 },
      { modelPattern: "gemini-2.5-pro", bucketGroup: "gemini", inputPerM: 1.25, outputPerM: 10, cacheReadPerM: 0.31, cacheWritePerM: 1.5 },
      { modelPattern: "argon-frontier-v1", bucketGroup: "argon", inputPerM: 5, outputPerM: 25, cacheReadPerM: 0.5, cacheWritePerM: 6.25 },
    ],
  };

  appState.auditEvents = [
    { eventId: "a1", actorBlindId: s1Id, actionEnum: "policies_updated", targetId: "3p-5h", policyRevision: 11, occurredAtMs: nowMs - 900_000 },
    { eventId: "a2", actorBlindId: s1Id, actionEnum: "family_ledger_updated", targetId: "", policyRevision: 10, occurredAtMs: nowMs - 5_400_000 },
    { eventId: "a3", actorBlindId: s1Id, actionEnum: "webhook_created", targetId: "telegram", policyRevision: 9, occurredAtMs: nowMs - 21_600_000 },
  ];

  appState.enrollmentCodes = [
    {
      codeHash: "a".repeat(64),
      boundAccountBlindId: s5Id,
      status: "active",
      createdAtMs: nowMs - 120_000,
      expiresAtMs: nowMs + 780_000,
    },
  ];

  appState.keyVersions = [{ keyVersion: 1, createdAtMs: nowMs - 86_400_000 * 30 }];

  appState.trends = {
    dailySeries,
    hourly24h,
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
    { roomId: room1Id, e2eeRoomNameBlob: room1NameBlob, creatorAccountBlindId: s1Id, keyVersion: 1, isDefaultFamilyRoom: true, memberAccountBlindIds: [s1Id, s2Id, s3Id, s4Id, s5Id, s6Id], createdAtMs: nowMs - 86_400_000 },
    { roomId: room2Id, e2eeRoomNameBlob: room2NameBlob, creatorAccountBlindId: s1Id, keyVersion: 1, isDefaultFamilyRoom: false, memberAccountBlindIds: [s1Id, s2Id, s3Id], createdAtMs: nowMs - 7_200_000 },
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
  if (appState.eventsLoaded) appState.events = demoEvents;
  appState.lastSyncedAtMs = nowMs;
}

// ============================================================================
// Modular Rendering Pipeline (v0.4.0)
// ============================================================================
function buildChamberCard(bucketId, info, nowMs, isBinding = false) {
  const winName = formatBucketWindowName(bucketId);
  const unsampled = !info || info.unsampled === true || (info.officialRemPpm == null && info.usedEstimatedPpm == null);
  const chamber = el(
    "div",
    "chamber" + (unsampled ? " chamber--unsampled" : "") + (isBinding ? " chamber--binding" : ""),
  );

  const head = el("div", "chamber__head");
  head.appendChild(el("span", "chamber__name", winName));
  const badges = el("div", "btn-row");
  if (isBinding && !unsampled) {
    badges.appendChild(el("span", "pill pill--accent", t("bindingConstraintTag")));
  }
  if (unsampled) {
    badges.appendChild(el("span", "pill pill--muted", t("unsampledBadge")));
    head.appendChild(badges);
    chamber.appendChild(head);

    const metrics = el("div", "chamber__metrics");
    const bigWrap = el("div", "big-pct-wrap");
    bigWrap.appendChild(el("span", "big-pct mono", t("unsampledPct")));
    bigWrap.appendChild(el("span", "big-pct__unit", t("unsampledBadge")));
    metrics.appendChild(bigWrap);
    chamber.appendChild(metrics);

    const gaugeWrap = el("div", "tick-gauge-wrap");
    gaugeWrap.appendChild(renderTickGauge(0, "L1", formatBucketFullLabel(bucketId) + " " + t("unsampledBadge"), true));
    const scale = el("div", "tick-scale mono");
    for (const mark of ["0", "25", "50", "75", "100%"]) scale.appendChild(el("span", "", mark));
    gaugeWrap.appendChild(scale);
    chamber.appendChild(gaugeWrap);

    const foot = el("div", "chamber__foot");
    foot.appendChild(el("span", "", t("unsampledFoot")));
    chamber.appendChild(foot);
    return { chamber, tier: null, usedPct: -1, remPct: 100, unsampled: true };
  }

  const remPpm = info.officialRemPpm ?? Math.max(0, 1_000_000 - (info.usedEstimatedPpm || 0));
  const usedPct = Math.max(0, Math.min(100, (1_000_000 - remPpm) / 10_000));
  const remPct = Math.max(0, Math.min(100, 100 - usedPct));
  const tier = classifyQuotaAlertTier(usedPct);
  const tierLabel = appState.locale === "zh-CN" ? tier.zh : tier.en;

  badges.appendChild(makeDotPill("pill--tier-" + tier.id, "status-dot--" + tier.id, tierLabel));
  head.appendChild(badges);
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
    renderTickGauge(remPct, tier.id, formatBucketFullLabel(bucketId) + " " + Math.round(remPct) + "%", false),
  );
  const scale = el("div", "tick-scale mono");
  for (const mark of ["0", "25", "50", "75", "100%"]) scale.appendChild(el("span", "", mark));
  gaugeWrap.appendChild(scale);
  chamber.appendChild(gaugeWrap);

  const resetMs = Number(info.windowResetAtMs || 0);
  // Weekly pace + Overburn warning (\`U15\` matching MCP App!)
  if (isWeeklyBucket(bucketId) && resetMs > nowMs) {
    const daysLeft = Math.max(0.25, (resetMs - nowMs) / 86_400_000);
    const dailyAllowance = Math.min(remPct, remPct / daysLeft);
    const windowMs = 7 * 86_400_000;
    const elapsedFrac = Math.max(0.05, Math.min(1, 1 - (resetMs - nowMs) / windowMs));
    const isOverburn = usedPct / 100 > elapsedFrac + 0.12 || dailyAllowance < 10;
    const pace = el("div", isOverburn ? "chamber__pace chamber__pace--overburn" : "chamber__pace");
    pace.appendChild(el("span", "", isOverburn ? t("weeklyOverburnLabel") : t("dailyPaceLabel")));
    pace.appendChild(el("strong", "mono", dailyAllowance.toFixed(1) + "%/d"));
    chamber.appendChild(pace);
  } else if (remPct <= 1 && remPct > 0) {
    const lockWrap = el("div");
    lockWrap.appendChild(makeDotPill("pill--tier-L5", "status-dot--L5", t("creditHardLockReadyTag")));
    chamber.appendChild(lockWrap);
  } else if (remPct <= 0) {
    const lockWrap = el("div");
    lockWrap.appendChild(makeDotPill("pill--tier-L6", "status-dot--L6", t("creditHardLockActiveTag")));
    chamber.appendChild(lockWrap);
  }

  // Dynamic elastic freeze / tail-window release badge derived from live member policy
  if (remPct > 1) {
    const authActiveMembers = (appState.membersData?.members || []).filter(
      (m) => m.accessPolicy === "authorized" && (m.status || "active") === "active",
    );
    const refMember =
      authActiveMembers.find((m) => {
        const p = (m.policies || []).find((x) => x.bucketId === bucketId);
        return p && Number(p.allocatedPpm || 0) > 0;
      }) || authActiveMembers[0];
    const refPol = (refMember?.policies || []).find((p) => p.bucketId === bucketId);
    const dyn = evaluateWebDynamicBucketPolicy({
      bucketId,
      allocatedPpm: refPol?.allocatedPpm ?? 250_000,
      burstMaxPpm: refPol?.burstMaxPpm ?? 350_000,
      elasticFreezeFloorPpm: refPol?.elasticFreezeFloorPpm ?? 600_000,
      tailBurstMaxPpm: refPol?.tailBurstMaxPpm ?? 400_000,
      tailPoolFloorPpm: refPol?.tailPoolFloorPpm ?? 500_000,
      tailWindowMinutes: refPol?.tailWindowMinutes ?? defaultBucketTailWindowMinutes(bucketId),
      poolOfficialRemainingPpm: remPpm,
      windowResetAtMs: resetMs,
      nowMs,
    });
    if (dyn.tailReleaseActive) {
      const tailWrap = el("div");
      const tailTxt = t("tailReleaseDynamicFmt")
        .replace("{cap}", String(Math.round(dyn.burstMaxPpm / 10_000)))
        .replace("{floor}", String(Math.round(dyn.tailPoolFloorPpm / 10_000)));
      tailWrap.appendChild(makeDotPill("pill--ok", "status-dot--ok", tailTxt));
      chamber.appendChild(tailWrap);
    } else if (dyn.elasticFrozen && dyn.configuredBurstMaxPpm > dyn.allocatedPpm) {
      const frozenWrap = el("div");
      const floorTxt = t("elasticFrozenDynamicFmt").replace(
        "{floor}",
        String(Math.round(dyn.elasticFreezeFloorPpm / 10_000)),
      );
      frozenWrap.appendChild(makeDotPill("pill--tier-L4", "status-dot--L4", floorTxt));
      chamber.appendChild(frozenWrap);
    }
  }

  // Burn-rate ETA calculation (5h & 7d windows)
  if (resetMs > nowMs && usedPct >= 5) {
    const winLenMs = isWeeklyBucket(bucketId) ? 7 * 86_400_000 : 5 * 3_600_000;
    const elapsedMs = Math.max(5 * 60_000, winLenMs - Math.min(winLenMs, resetMs - nowMs));
    const burnPctPerMs = usedPct / elapsedMs;
    const etaMs = burnPctPerMs > 0 ? remPct / burnPctPerMs : Infinity;
    const etaRow = el("div", "chamber__eta");
    if (etaMs < resetMs - nowMs) {
      etaRow.appendChild(el("span", "", t("burnEtaPrefix") + formatDurationShort(etaMs) + t("burnEtaSuffix")));
    } else {
      etaRow.appendChild(el("span", "", t("burnEtaSafe")));
    }
    chamber.appendChild(etaRow);
  }

  const foot = el("div", "chamber__foot");
  if (resetMs > 0) {
    const cdSpan = el("span", "", formatResetCountdown(resetMs, nowMs));
    cdSpan.setAttribute("data-bucket-reset-ms", String(resetMs));
    foot.appendChild(cdSpan);
    const clk = el("span", "chamber__clock mono", formatResetWallClock(resetMs, nowMs));
    clk.setAttribute("title", new Date(resetMs).toISOString());
    foot.appendChild(clk);
  } else {
    foot.appendChild(el("span", "", t("untouchedFull")));
  }
  chamber.appendChild(foot);
  return { chamber, tier, usedPct, remPct, unsampled: false };
}

function renderSlotQueue() {
  const host = document.getElementById("slot-queue-list");
  const countPill = document.getElementById("slot-queue-count");
  const queue = appState.slotQueue || appState.summary?.liveState?.slotQueue || [];
  if (countPill) countPill.textContent = String(queue.length);
  if (!host) return;
  clearChildren(host);
  if (queue.length === 0) {
    host.appendChild(el("div", "meta-note", t("slotQueueEmpty")));
    return;
  }
  const nowMs = Date.now();
  const isAdmin = appState.isDemo || appState.summary?.viewer?.role === "admin";
  const myBlind = appState.summary?.viewer?.accountBlindId || "";
  for (const item of queue) {
    const row = el("div", "slot-item");
    const left = el("div");
    const isOwn = Boolean(item.isOwn || (myBlind && item.accountBlindId === myBlind));
    const whoText = isOwn
      ? t("slotOwnTag")
      : isAdmin
        ? (lastMemberNameMap.get(item.accountBlindId) || t("slotOtherMemberTag"))
        : t("slotOtherMemberTag");
    left.appendChild(el("strong", isOwn ? "" : "privacy-sensitive", whoText));
    left.appendChild(
      el("div", "meta-note", formatBucketShortLabel(item.bucketId) + " · " + formatWorkloadKind(item.workloadKind)),
    );
    row.appendChild(left);

    const right = el("div", "btn-row");
    if (item.status === "grace_requested" || item.graceRequestedAtMs) {
      right.appendChild(el("span", "pill pill--warn", t("slotGraceRequested")));
    }
    const timePill = el("span", "pill pill--muted mono", formatDurationShort(Math.max(0, (item.reservedUntilMs || nowMs) - nowMs)));
    timePill.setAttribute("data-slot-until-ms", String(item.reservedUntilMs || nowMs));
    right.appendChild(timePill);
    if (isOwn || isAdmin) {
      const relBtn = el("button", "btn btn--ghost btn--sm", t("slotReleaseBtn"));
      relBtn.type = "button";
      relBtn.addEventListener("click", () => handleSlotQueueAction({ op: "release", queueId: item.queueId }));
      right.appendChild(relBtn);
    }
    row.appendChild(right);
    host.appendChild(row);
  }
}

function renderEnrollmentPanel(familyId, memberNameMap) {
  const bindSel = document.getElementById("enroll-bound-seat-select");
  if (bindSel) {
    const prevVal = bindSel.value;
    clearChildren(bindSel);
    const anyOpt = el("option", "", t("enrollUnboundSeatOpt"));
    anyOpt.value = "";
    bindSel.appendChild(anyOpt);
    for (const m of appState.membersData?.members || []) {
      const opt = el("option", "", memberNameMap.get(m.accountBlindId) || shortHex(m.accountBlindId));
      opt.value = m.accountBlindId;
      bindSel.appendChild(opt);
    }
    bindSel.value = prevVal;
  }

  const endpointInput = document.getElementById("enroll-api-endpoint");
  if (endpointInput && !endpointInput.value) {
    let savedHost = "";
    try { savedHost = localStorage.getItem(ENROLL_API_HOST_STORAGE_KEY) || ""; } catch { /* ignore */ }
    if (savedHost) {
      endpointInput.value = savedHost;
    } else if (typeof window !== "undefined") {
      const h = window.location.host || "agy.example.com";
      endpointInput.value = appState.familyInfo?.singleOriginMode
        ? window.location.origin
        : window.location.protocol + "//" + h.replace(/^agy\\./, "agy-api.");
    }
  }

  // Render active unconsumed codes list
  const activeHost = document.getElementById("enroll-active-list");
  if (activeHost) {
    clearChildren(activeHost);
    const codes = (appState.enrollmentCodes || []).filter(c => c.status === "active" && c.expiresAtMs > Date.now());
    if (codes.length === 0) {
      activeHost.appendChild(el("div", "meta-note", t("enrollActiveEmpty")));
    } else {
      const nowMs = Date.now();
      for (const c of codes) {
        const row = el("div", "enroll-code-row");
        const left = el("div");
        const boundName = c.boundAccountBlindId
          ? (memberNameMap.get(c.boundAccountBlindId) || shortHex(c.boundAccountBlindId))
          : t("enrollUnboundSeatOpt");
        left.appendChild(el("span", "mono", c.codeHash.slice(0, 10) + "… · "));
        left.appendChild(el("span", "privacy-sensitive", boundName));
        row.appendChild(left);

        const right = el("div", "btn-row");
        const cd = el("span", "pill pill--ok mono", t("enrollCountdownPrefix") + formatDurationShort(c.expiresAtMs - nowMs));
        cd.setAttribute("data-enroll-expires-ms", String(c.expiresAtMs));
        right.appendChild(cd);
        const revBtn = el("button", "btn btn--danger btn--sm", t("enrollRevokeBtn"));
        revBtn.type = "button";
        revBtn.addEventListener("click", () => handleRevokeEnrollCode(c.codeHash));
        right.appendChild(revBtn);
        row.appendChild(right);
        activeHost.appendChild(row);
      }
    }
  }

  // v0.8.2 Unified 5-6 Seat Allocation Hint inside Invite / Enroll panel
  const enrollBtn = document.getElementById("btn-issue-enroll");
  if (enrollBtn && enrollBtn.parentElement) {
    let hintEl = document.getElementById("enroll-seat-allocation-hint");
    if (!hintEl) {
      hintEl = el("div", "enroll-seat-hint");
      hintEl.id = "enroll-seat-allocation-hint";
      enrollBtn.parentElement.insertBefore(hintEl, enrollBtn);
    }
    clearChildren(hintEl);
    const allMembers = appState.membersData?.members || [];
    const activeAuth = allMembers.filter(
      (m) => m.accessPolicy === "authorized" && (m.status || "active") === "active",
    );
    const seatInputs = activeAuth.map((m) => {
      const p = (m.policies || []).find((x) => x.bucketId === "3p-5h");
      const mode = p?.allocationMode || (p && Number(p.allocatedPpm || 0) <= 0 ? "excluded" : "auto");
      return {
        accountBlindId: m.accountBlindId,
        mode,
        requestedAllocatedPpm: p ? Number(p.allocatedPpm || 0) : undefined,
        isActiveEligible: true,
      };
    });
    const solvedNow = solveSeatAllocationsPpm(seatInputs);
    const nextSeatInputs =
      activeAuth.length < 6
        ? [...seatInputs, { accountBlindId: "next-seat-preview", mode: "auto", isActiveEligible: true }]
        : seatInputs;
    const solvedNext = solveSeatAllocationsPpm(nextSeatInputs);
    const sampleAutoNow = solvedNow.items.find((x) => x.mode === "auto");
    const sampleAutoNext = solvedNext.items.find((x) => x.mode === "auto");
    const line1 = el("div", "mono");
    line1.textContent =
      t("enrollSeatHintPrefix") +
      activeAuth.length +
      "/6" +
      (sampleAutoNow
        ? " · " +
          t("enrollSeatHintSplit") +
          formatSeatSharePct(sampleAutoNow.allocatedPpm) +
          (activeAuth.length < 6 && sampleAutoNext
            ? " → (" + (activeAuth.length + 1) + ") " + formatSeatSharePct(sampleAutoNext.allocatedPpm)
            : "")
        : "");
    hintEl.appendChild(line1);
    hintEl.appendChild(el("div", "meta-note", t("enrollSeatHintPreserved")));
  }

  refreshJoinUriAndQr(familyId);
}

function joinUriForCode(enrollmentCode, familyId) {
  const endpointUrl =
    document.getElementById("enroll-api-endpoint")?.value?.trim() ||
    (typeof window !== "undefined" ? window.location.origin : "https://agy-api.example.com");
  const dashboardUrl = typeof window !== "undefined" ? window.location.origin : undefined;
  const fid = familyId || appState.summary?.family?.familyId || vaultState.familyId || "00000000-0000-4000-8000-000000000001";
  return encodeJoinPackage({ endpointUrl, familyId: fid, enrollmentCode, dashboardUrl });
}

function refreshJoinUriAndQr(familyId) {
  const codeText = document.getElementById("enroll-code-text")?.textContent?.trim() || "";
  const uriEl = document.getElementById("enroll-join-uri");
  const qrHost = document.getElementById("enroll-qr-host");
  if (!codeText || !uriEl || !qrHost) return;
  const joinUri = joinUriForCode(codeText, familyId);
  const changed = uriEl.textContent !== joinUri;
  if (changed) uriEl.textContent = joinUri;
  if (!document.getElementById("enroll-advanced-output")?.open || (!changed && qrHost.childElementCount)) {
    if (changed) clearChildren(qrHost);
    return;
  }
  clearChildren(qrHost);
  qrHost.appendChild(renderQrSvg(joinUri));
}

// ============================================================================
// v0.8.2 Pure Helpers: Seat Solver (Q38), Policy Receipt, Verification & Refresh
// ============================================================================
export const POOL_TOTAL_PPM = 1_000_000;

export function solveSeatAllocationsPpm(seats, poolTotalPpm = POOL_TOTAL_PPM) {
  const poolTotal = Math.max(0, Math.min(POOL_TOTAL_PPM, Math.round(Number(poolTotalPpm) || POOL_TOTAL_PPM)));
  const deduped = new Map();
  for (const s of Array.isArray(seats) ? seats : []) {
    if (!s || !s.accountBlindId) continue;
    deduped.set(String(s.accountBlindId), s);
  }
  const ordered = Array.from(deduped.values());
  let fixedSumPpm = 0;
  const autoIds = [];
  const prelim = new Map();

  for (const seat of ordered) {
    const id = String(seat.accountBlindId);
    const eligible = seat.isActiveEligible !== false;
    const mode = seat.mode === "fixed" || seat.mode === "excluded" ? seat.mode : "auto";
    if (!eligible || mode === "excluded") {
      prelim.set(id, { mode: "excluded", ppm: 0 });
      continue;
    }
    if (mode === "fixed") {
      const pinned = Math.max(0, Math.min(poolTotal, Math.round(Number(seat.requestedAllocatedPpm) || 0)));
      fixedSumPpm += pinned;
      prelim.set(id, { mode: "fixed", ppm: pinned });
      continue;
    }
    autoIds.push(id);
    prelim.set(id, { mode: "auto", ppm: 0 });
  }

  const fixedExceedsPool = fixedSumPpm > poolTotal;
  const remainingPpm = Math.max(0, poolTotal - fixedSumPpm);
  const autoCount = autoIds.length;
  const noAutoHeadroom = autoCount > 0 && remainingPpm === 0;

  const autoBonusByAccount = new Map();
  if (autoCount > 0 && remainingPpm > 0) {
    const baseShare = Math.floor(remainingPpm / autoCount);
    const remainder = remainingPpm - baseShare * autoCount;
    const sortedAuto = [...autoIds].sort((a, b) => a.localeCompare(b));
    for (let i = 0; i < sortedAuto.length; i++) {
      const id = sortedAuto[i];
      const bonus = i < remainder ? 1 : 0;
      autoBonusByAccount.set(id, bonus);
      prelim.set(id, { mode: "auto", ppm: baseShare + bonus });
    }
  }

  const items = [];
  const byAccount = new Map();
  let totalAllocatedPpm = 0;
  for (const seat of ordered) {
    const id = String(seat.accountBlindId);
    const p = prelim.get(id) || { mode: "excluded", ppm: 0 };
    const item = {
      accountBlindId: id,
      mode: p.mode,
      allocatedPpm: p.ppm,
      autoRemainderBonus: autoBonusByAccount.get(id) || 0,
    };
    items.push(item);
    byAccount.set(id, item);
    totalAllocatedPpm += item.allocatedPpm;
  }

  return {
    items,
    byAccount,
    totalAllocatedPpm,
    fixedSumPpm,
    autoCount,
    fixedExceedsPool,
    noAutoHeadroom,
  };
}

export function formatSeatSharePct(ppm) {
  const n = Math.max(0, Math.round(Number(ppm) || 0));
  if (n % 10_000 === 0) return String(n / 10_000) + "%";
  if (n % 100 === 0) return (n / 10_000).toFixed(n % 1_000 === 0 ? 1 : 2) + "%";
  return "~" + (n / 10_000).toFixed(2) + "%";
}

export function formatPolicySyncReceipt(receipt, lang = appState.locale) {
  const synced = Math.max(0, Math.round(Number(receipt?.syncedDevices ?? 0)));
  const total = Math.max(synced, Math.round(Number(receipt?.totalActiveDevices ?? 0)));
  if (lang === "en") {
    return "Policy saved · synced to " + synced + "/" + total + " devices";
  }
  return "策略已保存，已同步 " + synced + "/" + total + " 台设备";
}

export function formatVerificationStateBadge(state, lang = appState.locale) {
  const zh = lang !== "en";
  if (state === "verified") {
    return { state: "verified", text: zh ? "已核实" : "Verified", pillCls: "pill--ok", dotCls: "status-dot--ok" };
  }
  if (state === "pending_peer_sync") {
    return {
      state: "pending_peer_sync",
      text: zh ? "部分设备待同步" : "Peer sync pending",
      pillCls: "pill--warn",
      dotCls: "status-dot--L3",
    };
  }
  if (state === "stale_official") {
    return {
      state: "stale_official",
      text: zh ? "官方样本过旧" : "Official sample stale",
      pillCls: "pill--danger",
      dotCls: "status-dot--L4",
    };
  }
  return { state: "unknown", text: zh ? "待采样" : "Unsampled", pillCls: "pill--muted", dotCls: "status-dot--muted" };
}

export function formatCalibrationModeBadge(mode, lang = appState.locale) {
  const zh = lang !== "en";
  switch (mode) {
    case "solo_verified":
      return { mode, text: zh ? "单人实测校准" : "Solo verified", pillCls: "pill--ok" };
    case "full_coverage_verified":
      return { mode, text: zh ? "全员覆盖校准" : "Full-coverage verified", pillCls: "pill--ok" };
    case "prior_cycle_baseline":
      return { mode, text: zh ? "上轮基线延续" : "Prior-cycle baseline", pillCls: "pill--accent" };
    case "manual_override":
      return { mode, text: zh ? "手动锁定基准" : "Manual override", pillCls: "pill--accent" };
    default:
      return { mode: "provisional_default", text: zh ? "默认暂估基准" : "Provisional default", pillCls: "pill--muted" };
  }
}

export function formatPricingSourceBadge(sourceOrEntry, lang = appState.locale) {
  const zh = lang !== "en";
  let source = "";
  if (typeof sourceOrEntry === "string") {
    source = sourceOrEntry.trim();
  } else if (sourceOrEntry && typeof sourceOrEntry === "object") {
    if (sourceOrEntry.pricingSource) {
      source = String(sourceOrEntry.pricingSource);
    } else if (sourceOrEntry.isFlagshipFallback || sourceOrEntry.pricingStatus === "provisional_priced") {
      source = "provisional_fallback";
    } else if (sourceOrEntry.source === "official_table" || sourceOrEntry.source === "official" || sourceOrEntry.source === "synced") {
      source = "official_table";
    } else if (sourceOrEntry.source === "provisional_fallback") {
      source = "provisional_fallback";
    } else {
      source = "hub_catalog";
    }
  }
  if (source === "official_table") {
    return { source: "official_table", text: zh ? "官方价目表" : "Official table", pillCls: "pill--ok" };
  }
  if (source === "provisional_fallback") {
    return { source: "provisional_fallback", text: zh ? "暂估兜底单价" : "Provisional fallback", pillCls: "pill--warn" };
  }
  return { source: "hub_catalog", text: zh ? "家庭自定义价目" : "Hub catalog", pillCls: "pill--accent" };
}

export function localizeRefreshFailureReason(reason, lang = appState.locale) {
  const zh = lang !== "en";
  const r = String(reason || "unknown").trim();
  const map = {
    account_switched: zh ? "账号已切换" : "Account switched",
    device_revoked: zh ? "设备已吊销" : "Device revoked",
    device_retired: zh ? "设备已退役" : "Device retired",
    ls_unavailable: zh ? "本地语言服务不可用" : "Local LS unavailable",
    quota_unavailable: zh ? "官方配额不可读取" : "Official quota unavailable",
    sync_failed: zh ? "同步上报失败" : "Sync upload failed",
    stale_sample: zh ? "未获取到新官方样本" : "Fresh sample not obtained",
    lease_expired: zh ? "任务租约已过期" : "Job lease expired",
    offline: zh ? "设备未在线" : "Device offline",
    cooldown: zh ? "冷却期内请稍后再试" : "In cooldown — retry later",
    unknown: zh ? "未知原因" : "Unknown error",
  };
  return map[r] || r || (zh ? "未知原因" : "Unknown error");
}

export function formatDeviceRefreshState(status, failureReason = null, sampleObservedAtMs = null, lang = appState.locale) {
  const zh = lang !== "en";
  const st = String(status || "unavailable").trim();
  if (st === "sending") {
    return { status: st, label: zh ? "正在发送…" : "Sending…", terminal: false, disabled: true, pillCls: "pill--muted" };
  }
  if (st === "queued" || st === "pending") {
    return { status: "queued", label: zh ? "等待领取" : "Queued", terminal: false, disabled: true, pillCls: "pill--warn" };
  }
  if (st === "running") {
    return { status: "running", label: zh ? "执行中" : "Running", terminal: false, disabled: true, pillCls: "pill--accent" };
  }
  if (st === "completed") {
    const timeStr = sampleObservedAtMs ? formatShortTime(Number(sampleObservedAtMs)) : "";
    return {
      status: "completed",
      label: (zh ? "已完成" : "Completed") + (timeStr ? " · " + timeStr : ""),
      terminal: true,
      disabled: false,
      pillCls: "pill--ok",
    };
  }
  if (st === "failed") {
    return {
      status: "failed",
      label: (zh ? "失败：" : "Failed: ") + localizeRefreshFailureReason(failureReason, lang),
      terminal: true,
      disabled: false,
      pillCls: "pill--danger",
    };
  }
  if (st === "expired") {
    return { status: "expired", label: zh ? "已超时" : "Expired", terminal: true, disabled: false, pillCls: "pill--danger" };
  }
  if (st === "cooldown") {
    return { status: st, label: zh ? "稍后重试" : "Try later", terminal: true, disabled: false, pillCls: "pill--warn" };
  }
  if (st === "offline") {
    return { status: st, label: zh ? "设备未连接" : "Device offline", terminal: true, disabled: false, pillCls: "pill--muted" };
  }
  return {
    status: "unavailable",
    label: (zh ? "失败：" : "Failed: ") + localizeRefreshFailureReason(failureReason || st, lang),
    terminal: true,
    disabled: false,
    pillCls: "pill--danger",
  };
}

function formatSignedUsdFromMicro(micro) {
  const n = Number(micro || 0);
  const absStr = "$" + (Math.abs(n) / 1_000_000).toFixed(2);
  if (n > 0) return "+" + absStr;
  if (n < 0) return "-" + absStr;
  return absStr;
}

function getPoolVerificationByBucket() {
  const map = new Map();
  const pvList = appState.summary?.liveState?.poolVerification || [];
  for (const pv of pvList) {
    if (pv && pv.bucketId) map.set(pv.bucketId, pv);
  }
  const recons = appState.summary?.liveState?.reconciliation || [];
  for (const r of recons) {
    if (!r || !r.bucketId) continue;
    if (!map.has(r.bucketId) && (r.verificationState || r.coveredDeviceCount != null || r.officialSampleAtMs != null)) {
      map.set(r.bucketId, {
        bucketId: r.bucketId,
        state: r.verificationState || "unknown",
        coveredDeviceCount: r.coveredDeviceCount ?? 0,
        expectedDeviceCount: r.expectedDeviceCount ?? 0,
        officialSampleAtMs: r.officialSampleAtMs ?? null,
        lastUploadAtMs: r.lastUploadAtMs ?? null,
        verifiedThroughAtMs: r.verifiedThroughAtMs ?? null,
        calibrationMode: r.calibrationMode ?? null,
      });
    }
  }
  return map;
}

const BUCKET_POLICY_DOM_SPEC = [
  {
    bucketId: "3p-5h",
    modeId: "member-mode-3p-5h",
    ppmReadoutId: "member-ppm-3p-5h",
    allocId: "member-alloc-pct",
    burstId: "member-burst-pct",
    freezeId: "member-freeze-3p-5h",
    tailBurstId: "member-tail-burst-3p-5h",
    tailFloorId: "member-tail-floor-3p-5h",
    tailMinsId: "member-tail-mins-3p-5h",
    hardBlockId: "member-hardblock-3p-5h",
    sumPillId: "sum-3p-5h",
    defTailMins: 45,
  },
  {
    bucketId: "3p-weekly",
    modeId: "member-mode-3p-weekly",
    ppmReadoutId: "member-ppm-3p-weekly",
    allocId: "member-alloc-3p-weekly",
    burstId: "member-burst-3p-weekly",
    freezeId: "member-freeze-3p-weekly",
    tailBurstId: "member-tail-burst-3p-weekly",
    tailFloorId: "member-tail-floor-3p-weekly",
    tailMinsId: "member-tail-mins-3p-weekly",
    hardBlockId: "member-hardblock-3p-weekly",
    sumPillId: "sum-3p-weekly",
    defTailMins: 1440,
  },
  {
    bucketId: "gemini-5h",
    modeId: "member-mode-gemini-5h",
    ppmReadoutId: "member-ppm-gemini-5h",
    allocId: "member-alloc-gemini-5h",
    burstId: "member-burst-gemini-5h",
    freezeId: "member-freeze-gemini-5h",
    tailBurstId: "member-tail-burst-gemini-5h",
    tailFloorId: "member-tail-floor-gemini-5h",
    tailMinsId: "member-tail-mins-gemini-5h",
    hardBlockId: "member-hardblock-gemini-5h",
    sumPillId: "sum-gemini-5h",
    defTailMins: 45,
  },
  {
    bucketId: "gemini-weekly",
    modeId: "member-mode-gemini-weekly",
    ppmReadoutId: "member-ppm-gemini-weekly",
    allocId: "member-alloc-gemini-weekly",
    burstId: "member-burst-gemini-weekly",
    freezeId: "member-freeze-gemini-weekly",
    tailBurstId: "member-tail-burst-gemini-weekly",
    tailFloorId: "member-tail-floor-gemini-weekly",
    tailMinsId: "member-tail-mins-gemini-weekly",
    hardBlockId: "member-hardblock-gemini-weekly",
    sumPillId: "sum-gemini-weekly",
    defTailMins: 1440,
  },
];

function ensureV082PolicyFormControls() {
  const wrap = document.getElementById("member-4bucket-wrap");
  if (!wrap) return;

  // Inject per-bucket allocationMode selector + exact ppm readout inside each policy-bucket-card
  for (const spec of BUCKET_POLICY_DOM_SPEC) {
    const allocIn = document.getElementById(spec.allocId);
    if (allocIn) allocIn.step = "0.01";
    const card = allocIn ? allocIn.closest(".policy-bucket-card") : null;
    if (card && !document.getElementById(spec.modeId)) {
      const head = card.querySelector(".policy-bucket-card__head");
      const modeRow = el("div", "policy-mode-row");
      const sel = el("select", "input input--sm policy-mode-select");
      sel.id = spec.modeId;
      sel.setAttribute("aria-label", formatBucketShortLabel(spec.bucketId) + " " + t("policyModeLabel"));
      const optAuto = el("option", "", t("policyModeAuto"));
      optAuto.value = "auto";
      const optFixed = el("option", "", t("policyModeFixed"));
      optFixed.value = "fixed";
      const optExcl = el("option", "", t("policyModeExcluded"));
      optExcl.value = "excluded";
      sel.append(optAuto, optFixed, optExcl);
      sel.addEventListener("change", () => {
        if (sel.value === "excluded" && allocIn) allocIn.value = "0";
        update4BucketPolicySums();
      });
      const readout = el("span", "policy-ppm-readout mono");
      readout.id = spec.ppmReadoutId;
      modeRow.append(sel, readout);
      if (head && head.nextSibling) {
        card.insertBefore(modeRow, head.nextSibling);
      } else {
        card.appendChild(modeRow);
      }
    } else if (document.getElementById(spec.modeId)) {
      const sel = document.getElementById(spec.modeId);
      const opts = sel.querySelectorAll("option");
      if (opts[0]) opts[0].textContent = t("policyModeAuto");
      if (opts[1]) opts[1].textContent = t("policyModeFixed");
      if (opts[2]) opts[2].textContent = t("policyModeExcluded");
    }
  }

  // Inject effectiveMode selector + auto-split + preview button bar above #policy-validation-msg
  let bar = document.getElementById("policy-v082-bar");
  const valMsg = document.getElementById("policy-validation-msg");
  if (!bar) {
    bar = el("div", "policy-v082-bar");
    bar.id = "policy-v082-bar";
    const effField = el("label", "field policy-v082-bar__field");
    const effLbl = el("span", "field__label", t("policyEffectiveModeLabel"));
    effLbl.id = "member-effective-mode-lbl";
    const effSel = el("select", "input input--sm");
    effSel.id = "member-policy-effective-mode";
    const optNext = el("option", "", t("policyEffectiveNextWindow"));
    optNext.value = "next_window";
    const optImm = el("option", "", t("policyEffectiveImmediate"));
    optImm.value = "immediate";
    effSel.append(optNext, optImm);
    effField.append(effLbl, effSel);

    const actions = el("div", "btn-row");
    const splitBtn = el("button", "btn btn--ghost btn--sm", t("btnAutoSplitSeats"));
    splitBtn.id = "btn-auto-split-seats";
    splitBtn.type = "button";
    splitBtn.addEventListener("click", () => {
      for (const spec of BUCKET_POLICY_DOM_SPEC) {
        const modeSel = document.getElementById(spec.modeId);
        if (modeSel) modeSel.value = "auto";
      }
      update4BucketPolicySums(true);
    });

    const previewBtn = el("button", "btn btn--secondary btn--sm", t("btnPreviewPolicyDiff"));
    previewBtn.id = "btn-preview-policy-diff";
    previewBtn.type = "button";
    previewBtn.addEventListener("click", () => void openPolicyPreviewModal());

    actions.append(splitBtn, previewBtn);
    bar.append(effField, actions);
    if (valMsg && valMsg.parentElement === wrap) {
      wrap.insertBefore(bar, valMsg);
    } else {
      wrap.appendChild(bar);
    }
  } else {
    const effLbl = document.getElementById("member-effective-mode-lbl");
    if (effLbl) effLbl.textContent = t("policyEffectiveModeLabel");
    const effSel = document.getElementById("member-policy-effective-mode");
    if (effSel) {
      const opts = effSel.querySelectorAll("option");
      if (opts[0]) opts[0].textContent = t("policyEffectiveNextWindow");
      if (opts[1]) opts[1].textContent = t("policyEffectiveImmediate");
    }
    const splitBtn = document.getElementById("btn-auto-split-seats");
    if (splitBtn) splitBtn.textContent = t("btnAutoSplitSeats");
    const previewBtn = document.getElementById("btn-preview-policy-diff");
    if (previewBtn) previewBtn.textContent = t("btnPreviewPolicyDiff");
  }
}

function solveBucketStateFromForm(spec, editingId, applyToAll, isRestricted) {
  const members = appState.membersData?.members || [];
  const activeAuthMembers = members.filter(
    (m) => m.accessPolicy === "authorized" && (m.status || "active") === "active",
  );
  const modeSel = document.getElementById(spec.modeId);
  const formMode = isRestricted
    ? "excluded"
    : modeSel && (modeSel.value === "fixed" || modeSel.value === "excluded" || modeSel.value === "auto")
      ? modeSel.value
      : "fixed";
  const rawPct = isRestricted ? 0 : Math.max(0, Math.min(100, Number(document.getElementById(spec.allocId)?.value || 0)));
  const requestedPpm = formMode === "excluded" ? 0 : Math.round(rawPct * 10_000);

  const seats = [];
  if (applyToAll) {
    const targets = activeAuthMembers.length > 0 ? activeAuthMembers : [{ accountBlindId: editingId || "seat-0" }];
    for (const m of targets) {
      seats.push({
        accountBlindId: m.accountBlindId,
        mode: formMode,
        requestedAllocatedPpm: requestedPpm,
        isActiveEligible: true,
      });
    }
  } else {
    let sawEditing = false;
    for (const m of members) {
      const id = m.accountBlindId;
      const isTarget = Boolean(editingId) && id.toLowerCase() === editingId;
      if (isTarget) {
        sawEditing = true;
        seats.push({
          accountBlindId: id,
          mode: formMode,
          requestedAllocatedPpm: requestedPpm,
          isActiveEligible: !isRestricted && (document.getElementById("member-status")?.value || "active") === "active",
        });
        continue;
      }
      const eligible = m.accessPolicy === "authorized" && (m.status || "active") === "active";
      const p = (m.policies || []).find((x) => x.bucketId === spec.bucketId);
      const otherMode = !eligible
        ? "excluded"
        : p?.allocationMode || (p ? (Number(p.allocatedPpm || 0) <= 0 ? "excluded" : "fixed") : "auto");
      seats.push({
        accountBlindId: id,
        mode: otherMode,
        requestedAllocatedPpm: p ? Number(p.allocatedPpm || 0) : undefined,
        isActiveEligible: eligible,
      });
    }
    if (!sawEditing) {
      const targetId = editingId || "new-seat-draft";
      seats.push({
        accountBlindId: targetId,
        mode: formMode,
        requestedAllocatedPpm: requestedPpm,
        isActiveEligible: !isRestricted && (document.getElementById("member-status")?.value || "active") === "active",
      });
    }
  }
  const solved = solveSeatAllocationsPpm(seats);
  const effectiveTargetId = applyToAll
    ? (activeAuthMembers[0]?.accountBlindId || editingId || "seat-0")
    : (editingId || "new-seat-draft");
  const targetItem = solved.byAccount.get(effectiveTargetId) || solved.items.find((x) => x.accountBlindId.toLowerCase() === effectiveTargetId) || null;
  return { solved, formMode, targetItem, requestedPpm };
}

function update4BucketPolicySums(syncAutoInputs = false) {
  const shouldSyncAuto = syncAutoInputs === true;
  ensureV082PolicyFormControls();
  const editingId = (document.getElementById("member-blind-id")?.value?.trim() || appState.editingMemberBlindId || "").toLowerCase();
  const applyToAll = Boolean(appState.batchPolicyOnly || document.getElementById("member-policy-apply-all")?.checked);
  const isRestricted = !applyToAll && document.getElementById("member-access-policy")?.value === "restricted";

  const effSel = document.getElementById("member-policy-effective-mode");
  if (effSel) {
    if (isRestricted) {
      effSel.value = "immediate";
      effSel.disabled = true;
    } else {
      effSel.disabled = false;
    }
  }

  let sumError = false;
  let fixedExceedsError = false;
  let burstBelowFloorError = false;
  let tailBelowBurstError = false;

  for (const spec of BUCKET_POLICY_DOM_SPEC) {
    const { solved, formMode, targetItem } = solveBucketStateFromForm(spec, editingId, applyToAll, isRestricted);
    const allocIn = document.getElementById(spec.allocId);
    const resolvedPpm = isRestricted ? 0 : (targetItem ? targetItem.allocatedPpm : 0);
    if (allocIn) {
      allocIn.disabled = isRestricted || formMode === "excluded";
      if (formMode === "excluded" || isRestricted) {
        allocIn.value = "0";
      } else if (formMode === "auto" && shouldSyncAuto) {
        allocIn.value = String(Math.round((resolvedPpm / 10_000) * 100) / 100);
      }
    }
    const readout = document.getElementById(spec.ppmReadoutId);
    if (readout) {
      readout.textContent =
        formatSeatSharePct(resolvedPpm) + " (" + resolvedPpm.toLocaleString("en-US") + " ppm)";
    }

    const floorPpm = resolvedPpm;
    const burstPpm = isRestricted ? 0 : Math.round(Math.max(0, Math.min(100, Number(document.getElementById(spec.burstId)?.value || 0))) * 10_000);
    const tailBurstPpm = isRestricted ? 0 : Math.round(Math.max(0, Math.min(100, Number(document.getElementById(spec.tailBurstId)?.value || 0))) * 10_000);
    const tailMins = Math.max(0, Math.min(10080, Number(document.getElementById(spec.tailMinsId)?.value ?? spec.defTailMins)));

    if (!isRestricted && formMode !== "excluded") {
      if (burstPpm + 100 < floorPpm) burstBelowFloorError = true;
      if (tailBurstPpm + 100 < floorPpm || (tailMins > 0 && tailBurstPpm + 100 < burstPpm)) {
        tailBelowBurstError = true;
      }
    }

    if (solved.fixedExceedsPool) fixedExceedsError = true;
    const totalPpm = solved.totalAllocatedPpm;
    if (totalPpm > POOL_TOTAL_PPM) sumError = true;

    const pill = document.getElementById(spec.sumPillId);
    if (pill) {
      const pctDisp = (totalPpm / 10_000).toFixed(totalPpm % 10_000 === 0 ? 0 : 2);
      pill.textContent = pctDisp + "% / 100% (" + totalPpm.toLocaleString("en-US") + " ppm)";
      pill.className = totalPpm > POOL_TOTAL_PPM || solved.fixedExceedsPool ? "pill pill--danger mono" : "pill pill--muted mono";
    }
  }

  const hasError = burstBelowFloorError || tailBelowBurstError || sumError || fixedExceedsError;
  const msgEl = document.getElementById("policy-validation-msg");
  const saveBtn = document.getElementById("btn-save-member");
  if (msgEl) {
    if (burstBelowFloorError) {
      msgEl.textContent = t("policyErrBurstBelowFloor");
      msgEl.classList.remove("is-hidden");
    } else if (tailBelowBurstError) {
      msgEl.textContent = t("policyErrTailBelowBurst");
      msgEl.classList.remove("is-hidden");
    } else if (fixedExceedsError) {
      msgEl.textContent = t("policyErrFixedExceedsPool");
      msgEl.classList.remove("is-hidden");
    } else if (sumError) {
      msgEl.textContent = t("policyErrSumExceeds100");
      msgEl.classList.remove("is-hidden");
    } else {
      msgEl.classList.add("is-hidden");
    }
  }
  if (saveBtn) saveBtn.disabled = hasError;
}

function buildPolicyFormSubmissionContext() {
  const isBatchOnly = Boolean(appState.batchPolicyOnly);
  const applyToAllAuthorized = Boolean(
    isBatchOnly || document.getElementById("member-policy-apply-all")?.checked,
  );
  const authMembers = (appState.membersData?.members || []).filter(
    (m) => m.accessPolicy === "authorized" && (m.status || "active") === "active",
  );
  const accessPolicy = isBatchOnly
    ? "authorized"
    : document.getElementById("member-access-policy")?.value || "authorized";
  const rawEffectiveMode = document.getElementById("member-policy-effective-mode")?.value || "next_window";
  const effectiveMode = accessPolicy === "restricted" ? "immediate" : (rawEffectiveMode === "immediate" ? "immediate" : "next_window");
  return { isBatchOnly, applyToAllAuthorized, authMembers, accessPolicy, effectiveMode };
}

function buildPoliciesFromForm(accountBlindId, accessPolicy, applyToAllAuthorized) {
  const isRestricted = accessPolicy === "restricted";
  return BUCKET_POLICY_DOM_SPEC.map((spec) => {
    if (isRestricted) {
      return {
        accountBlindId,
        bucketId: spec.bucketId,
        allocationMode: "excluded",
        allocatedPpm: 0,
        burstMaxPpm: 0,
        elasticFreezeFloorPpm: 1_000_000,
        tailBurstMaxPpm: 0,
        tailPoolFloorPpm: 1_000_000,
        tailWindowMinutes: spec.defTailMins,
        hardBlockEnabled: true,
      };
    }
    const { formMode, targetItem } = solveBucketStateFromForm(spec, accountBlindId.toLowerCase(), applyToAllAuthorized, false);
    const allocatedPpm = targetItem ? targetItem.allocatedPpm : 0;
    const bPct = Math.max(0, Math.min(100, Number(document.getElementById(spec.burstId)?.value || 0)));
    const frPct = Math.max(0, Math.min(100, Number(document.getElementById(spec.freezeId)?.value ?? 60)));
    const tbPct = Math.max(0, Math.min(100, Number(document.getElementById(spec.tailBurstId)?.value ?? 40)));
    const tfPct = Math.max(0, Math.min(100, Number(document.getElementById(spec.tailFloorId)?.value ?? 50)));
    const tMins = Math.max(0, Math.min(10080, Math.round(Number(document.getElementById(spec.tailMinsId)?.value ?? spec.defTailMins))));
    const hb = document.getElementById(spec.hardBlockId) ? Boolean(document.getElementById(spec.hardBlockId).checked) : true;
    const burstMaxPpm = formMode === "excluded" ? 0 : Math.max(allocatedPpm, Math.round(bPct * 10_000));
    const tailBurstMaxPpm = formMode === "excluded" ? 0 : Math.max(burstMaxPpm, Math.round(tbPct * 10_000));
    return {
      accountBlindId,
      bucketId: spec.bucketId,
      allocationMode: formMode,
      allocatedPpm,
      burstMaxPpm,
      elasticFreezeFloorPpm: Math.round(frPct * 10_000),
      tailBurstMaxPpm,
      tailPoolFloorPpm: Math.round(tfPct * 10_000),
      tailWindowMinutes: tMins,
      hardBlockEnabled: hb,
    };
  });
}

function buildDemoPolicyPreviewResponse(policies, applyToAllAuthorized, effectiveMode) {
  const members = appState.membersData?.members || [];
  const liveLedger = appState.summary?.liveState?.liveLedger || [];
  const items = [];
  const warnings = [];
  const bucketTotalsPpm = {};
  for (const spec of BUCKET_POLICY_DOM_SPEC) {
    const pSubmitted = policies.find((x) => x.bucketId === spec.bucketId);
    const editId = pSubmitted?.accountBlindId || "";
    const { solved } = solveBucketStateFromForm(spec, editId.toLowerCase(), applyToAllAuthorized, false);
    bucketTotalsPpm[spec.bucketId] = solved.totalAllocatedPpm;
    if (solved.fixedExceedsPool) warnings.push({ bucketId: spec.bucketId, reason: "fixed_sum_exceeds_pool" });
    if (solved.noAutoHeadroom) warnings.push({ bucketId: spec.bucketId, reason: "no_auto_headroom" });
    for (const solvedItem of solved.items) {
      const m = members.find((x) => x.accountBlindId === solvedItem.accountBlindId);
      const curPol = (m?.policies || []).find((x) => x.bucketId === spec.bucketId);
      const curAlloc = curPol ? Number(curPol.allocatedPpm || 0) : 250_000;
      const curCeil = curPol ? Number(curPol.burstMaxPpm || curAlloc) : curAlloc;
      const liveRow = liveLedger.find((l) => l.accountBlindId === solvedItem.accountBlindId && l.bucketId === spec.bucketId);
      const curUsed = Number(liveRow?.usedEstimatedPpm || 0);
      const propCeil = solvedItem.allocatedPpm;
      const wouldRestrict = effectiveMode === "immediate" && curUsed >= propCeil && propCeil < curCeil;
      if (wouldRestrict) {
        warnings.push({ bucketId: spec.bucketId, accountBlindId: solvedItem.accountBlindId, reason: "immediate_over_limit" });
      }
      if (curPol?.allocationMode === "fixed" && solvedItem.allocatedPpm < curAlloc) {
        warnings.push({ bucketId: spec.bucketId, accountBlindId: solvedItem.accountBlindId, reason: "fixed_share_reduced" });
      }
      items.push({
        accountBlindId: solvedItem.accountBlindId,
        bucketId: spec.bucketId,
        allocationMode: solvedItem.mode,
        currentAllocatedPpm: curAlloc,
        proposedAllocatedPpm: solvedItem.allocatedPpm,
        currentEffectiveCeilingPpm: curCeil,
        proposedEffectiveCeilingPpm: propCeil,
        currentUsedPpm: curUsed,
        wouldImmediatelyRestrict: wouldRestrict,
      });
    }
  }
  const activeDevices = (appState.membersData?.devices || []).filter((d) => d.status === "active" && !(d.retiredAtMs > 0));
  return {
    ok: true,
    effectiveMode,
    recommendedEffectiveMode: warnings.some((w) => w.reason === "immediate_over_limit") ? "next_window" : effectiveMode,
    bucketTotalsPpm,
    items,
    warnings,
    syncReceipt: {
      policyRevision: Number(appState.summary?.family?.policyRevision || 1),
      syncedDevices: activeDevices.length,
      totalActiveDevices: activeDevices.length,
    },
    serverTimeMs: Date.now(),
  };
}

async function openPolicyPreviewModal() {
  const ctx = buildPolicyFormSubmissionContext();
  let accountBlindId = document.getElementById("member-blind-id")?.value?.trim().toLowerCase() || "";
  if (ctx.isBatchOnly) {
    accountBlindId = ctx.authMembers[0]?.accountBlindId || "";
  } else if (!accountBlindId) {
    const email = document.getElementById("member-email-local")?.value?.trim() || "";
    if (email && vaultState.unlocked) {
      accountBlindId = await computeAccountBlindId(vaultState.kBlind, email);
    }
  }
  if (!/^[0-9a-f]{64}$/.test(accountBlindId)) {
    showBanner(ctx.isBatchOnly ? t("msgBatchPolicyNoAuth") : t("msgNeedValidBlindId"), "warn");
    return;
  }
  const policies = buildPoliciesFromForm(accountBlindId, ctx.accessPolicy, ctx.applyToAllAuthorized);

  let chosenMode = ctx.effectiveMode;
  let applyBtnRef = null;
  let confirmRequired = false;
  let confirmChecked = false;

  openModal({
    title: t("policyPreviewTitle"),
    buildBody: (body) => {
      body.appendChild(el("p", "muted-small", t("policyPreviewDesc")));
      const modeRow = el("label", "field");
      modeRow.appendChild(el("span", "field__label", t("policyEffectiveModeLabel")));
      const modeSel = el("select", "input input--sm");
      const oNext = el("option", "", t("policyEffectiveNextWindow"));
      oNext.value = "next_window";
      const oImm = el("option", "", t("policyEffectiveImmediate"));
      oImm.value = "immediate";
      modeSel.append(oNext, oImm);
      modeSel.value = chosenMode;
      modeSel.disabled = ctx.accessPolicy === "restricted";
      modeRow.appendChild(modeSel);
      body.appendChild(modeRow);

      const contentHost = el("div", "stack-list");
      contentHost.appendChild(el("div", "meta-note", t("policyPreviewLoading")));
      body.appendChild(contentHost);

      const refreshPreview = async () => {
        clearChildren(contentHost);
        contentHost.appendChild(el("div", "meta-note", t("policyPreviewLoading")));
        if (applyBtnRef) applyBtnRef.disabled = true;
        try {
          const preview = appState.isDemo
            ? buildDemoPolicyPreviewResponse(policies, ctx.applyToAllAuthorized, chosenMode)
            : await apiFetch("/api/v1/dashboard/policies/preview", {
                method: "POST",
                body: JSON.stringify({
                  policies,
                  ...(ctx.applyToAllAuthorized && ctx.accessPolicy !== "restricted" ? { applyToAllAuthorized: true } : {}),
                  effectiveMode: chosenMode,
                }),
              });
          clearChildren(contentHost);

          // Bucket exact ppm totals strip
          const totalsWrap = el("div", "policy-preview-summary");
          for (const [bid, totalPpm] of Object.entries(preview.bucketTotalsPpm || {})) {
            const over = Number(totalPpm) > POOL_TOTAL_PPM;
            totalsWrap.appendChild(
              el(
                "span",
                over ? "pill pill--danger mono" : "pill pill--ok mono",
                formatBucketShortLabel(bid) + ": " + Number(totalPpm).toLocaleString("en-US") + " / 1,000,000 ppm",
              ),
            );
          }
          contentHost.appendChild(totalsWrap);

          const warns = Array.isArray(preview.warnings) ? preview.warnings : [];
          const hasFatal = warns.some((w) => w.reason === "fixed_sum_exceeds_pool");
          confirmRequired = warns.some(
            (w) => w.reason === "fixed_share_reduced" || (chosenMode === "immediate" && w.reason === "immediate_over_limit"),
          );
          confirmChecked = !confirmRequired;

          if (warns.length > 0) {
            const warnBox = el("div", "policy-preview-warns");
            const seenReasons = new Set();
            for (const w of warns) {
              if (seenReasons.has(w.reason)) continue;
              seenReasons.add(w.reason);
              const txt =
                w.reason === "fixed_sum_exceeds_pool"
                  ? t("policyPreviewWarnFixedExceeds")
                  : w.reason === "no_auto_headroom"
                    ? t("policyPreviewWarnNoAutoHeadroom")
                    : w.reason === "immediate_over_limit"
                      ? t("policyPreviewWarnImmediateOver")
                      : t("policyPreviewWarnFixedReduced");
              warnBox.appendChild(
                el(
                  "div",
                  w.reason === "fixed_sum_exceeds_pool" || w.reason === "immediate_over_limit"
                    ? "policy-preview-warn policy-preview-warn--danger"
                    : "policy-preview-warn",
                  txt,
                ),
              );
            }
            contentHost.appendChild(warnBox);
          }

          const items = Array.isArray(preview.items) ? preview.items : [];
          if (items.length === 0) {
            contentHost.appendChild(el("div", "empty-hint", t("policyPreviewEmpty")));
          } else {
            const tw = el("div", "policy-preview-table-wrap");
            const tbl = el("table", "data-table data-table--dense");
            const thead = el("thead");
            const hr = el("tr");
            for (const key of [
              "policyPreviewThMember",
              "policyPreviewThBucket",
              "policyPreviewThMode",
              "policyPreviewThDiff",
              "policyPreviewThUsage",
              "policyPreviewThImpact",
            ]) {
              hr.appendChild(el("th", "", t(key)));
            }
            thead.appendChild(hr);
            tbl.appendChild(thead);

            const tb = el("tbody");
            for (const item of items) {
              const tr = el("tr");
              const nm = lastMemberNameMap.get(item.accountBlindId) || shortHex(item.accountBlindId);
              tr.appendChild(el("td", "privacy-sensitive", nm));
              tr.appendChild(el("td", "", formatBucketShortLabel(item.bucketId)));
              const modeTxt =
                item.allocationMode === "fixed"
                  ? t("policyTagFixed")
                  : item.allocationMode === "excluded"
                    ? t("policyTagExcluded")
                    : "auto";
              tr.appendChild(el("td", "mono", modeTxt));
              tr.appendChild(
                el(
                  "td",
                  "mono",
                  formatSeatSharePct(item.currentAllocatedPpm) + " → " + formatSeatSharePct(item.proposedAllocatedPpm),
                ),
              );
              tr.appendChild(el("td", "mono", formatPctFromPpm(item.currentUsedPpm)));
              const tdImp = el("td");
              tdImp.appendChild(
                el(
                  "span",
                  item.wouldImmediatelyRestrict ? "pill pill--danger" : "pill pill--ok",
                  item.wouldImmediatelyRestrict ? t("policyPreviewImpactRestrict") : t("policyPreviewImpactOk"),
                ),
              );
              tr.appendChild(tdImp);
              tb.appendChild(tr);
            }
            tbl.appendChild(tb);
            tw.appendChild(tbl);
            contentHost.appendChild(tw);
          }

          if (confirmRequired && !hasFatal) {
            const chkLbl = el("label", "policy-confirm-check");
            const chk = el("input");
            chk.type = "checkbox";
            chk.addEventListener("change", () => {
              confirmChecked = chk.checked;
              if (applyBtnRef) applyBtnRef.disabled = hasFatal || !confirmChecked;
            });
            chkLbl.append(chk, el("span", "", t("policyPreviewConfirmReduce")));
            contentHost.appendChild(chkLbl);
          }
          if (applyBtnRef) applyBtnRef.disabled = hasFatal || !confirmChecked;
        } catch (err) {
          clearChildren(contentHost);
          contentHost.appendChild(el("div", "policy-preview-warn policy-preview-warn--danger", t("policyPreviewFail") + err.message));
          if (applyBtnRef) applyBtnRef.disabled = true;
        }
      };

      modeSel.addEventListener("change", () => {
        chosenMode = modeSel.value === "immediate" ? "immediate" : "next_window";
        const formEff = document.getElementById("member-policy-effective-mode");
        if (formEff && !formEff.disabled) formEff.value = chosenMode;
        void refreshPreview();
      });
      void refreshPreview();
    },
    buildFooter: (foot) => {
      const cancelBtn = el("button", "btn btn--ghost", t("btnCancel"));
      cancelBtn.type = "button";
      cancelBtn.addEventListener("click", closeModal);
      const applyBtn = el("button", "btn btn--primary", t("policyPreviewBtnApply"));
      applyBtn.type = "button";
      applyBtn.disabled = true;
      applyBtnRef = applyBtn;
      applyBtn.addEventListener("click", () => {
        const formEff = document.getElementById("member-policy-effective-mode");
        if (formEff && !formEff.disabled) formEff.value = chosenMode;
        closeModal();
        const form = document.getElementById("form-add-member");
        if (form) form.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new Event("submit", { cancelable: true }));
      });
      foot.append(cancelBtn, applyBtn);
    },
  });
}

function openHistoricalAdjustmentModal() {
  let activePreview = null;
  let activeBatchId = "";
  let activeReasonKind = "fork_dedup_and_pricing";
  let appliedBatches = new Set();
  let applyBtnRef = null;

  openModal({
    title: t("modalAdjTitle"),
    buildBody: (body) => {
      body.appendChild(el("p", "muted-small", t("modalAdjDesc")));
      const controls = el("div", "inline-pair");
      const rField = el("label", "field");
      rField.appendChild(el("span", "field__label", t("adjReasonLabel")));
      const rSel = el("select", "input input--sm");
      rSel.id = "adj-reason-kind";
      const opts = [
        ["fork_dedup_and_pricing", t("adjReasonBoth")],
        ["fork_dedup", t("adjReasonForkDedup")],
        ["pricing_revaluation", t("adjReasonPricing")],
        ["manual_backfill", t("adjReasonBackfill")],
      ];
      for (const [val, txt] of opts) {
        const o = el("option", "", txt);
        o.value = val;
        rSel.appendChild(o);
      }
      rField.appendChild(rSel);

      const pBtnWrap = el("div", "field field--end");
      const prevBtn = el("button", "btn btn--secondary btn--sm", t("btnAdjPreview"));
      prevBtn.id = "btn-run-adj-preview";
      prevBtn.type = "button";
      pBtnWrap.appendChild(prevBtn);
      controls.append(rField, pBtnWrap);
      body.appendChild(controls);

      body.appendChild(el("div", "adj-reval-note", t("adjRevalNotNewSpendNote")));

      const host = el("div", "stack-list");
      host.id = "adj-preview-host";
      body.appendChild(host);

      const renderPreviewResult = (res) => {
        clearChildren(host);
        const windows = Array.isArray(res?.affectedWindows) ? res.affectedWindows : [];
        const totalForkDelta = windows.reduce((s, w) => s + Number(w.forkDedupDeltaMicroUsd || 0), 0);
        const totalPricingDelta = windows.reduce((s, w) => s + Number(w.pricingRevaluationDeltaMicroUsd || 0), 0);

        const grid = el("div", "adj-summary-grid");
        const addMetric = (k, v) => {
          const mc = el("div", "adj-metric-card");
          mc.appendChild(el("span", "adj-metric-card__k", k));
          mc.appendChild(el("span", "adj-metric-card__v mono", v));
          grid.appendChild(mc);
        };
        addMetric(t("adjSummaryWindows"), String(windows.length));
        addMetric(
          t("adjSummaryBeforeAfter"),
          formatUsdFromMicro(res?.totalBeforeCostMicroUsd || 0) + " → " + formatUsdFromMicro(res?.totalAfterCostMicroUsd || 0),
        );
        addMetric(t("adjSummaryForkDelta"), formatSignedUsdFromMicro(totalForkDelta));
        addMetric(t("adjSummaryPricingDelta"), formatSignedUsdFromMicro(totalPricingDelta));
        host.appendChild(grid);

        if (windows.length === 0) {
          host.appendChild(el("div", "empty-hint", t("adjEmpty")));
          if (applyBtnRef) applyBtnRef.disabled = true;
          return;
        }

        const tw = el("div", "policy-preview-table-wrap");
        const tbl = el("table", "data-table data-table--dense");
        const thead = el("thead");
        const hr = el("tr");
        for (const key of [
          "adjThMember",
          "adjThBucket",
          "adjThWindow",
          "adjThPpmDiff",
          "adjThForkDelta",
          "adjThPricingDelta",
          "adjThEvents",
        ]) {
          hr.appendChild(el("th", "", t(key)));
        }
        thead.appendChild(hr);
        tbl.appendChild(thead);

        const tb = el("tbody");
        for (const w of windows) {
          const tr = el("tr");
          const nm = lastMemberNameMap.get(w.accountBlindId) || shortHex(w.accountBlindId);
          tr.appendChild(el("td", "privacy-sensitive", nm));
          tr.appendChild(el("td", "", formatBucketShortLabel(w.bucketId)));
          tr.appendChild(el("td", "mono", formatLocalDateTime(w.windowResetAtMs)));
          tr.appendChild(el("td", "mono", formatPctFromPpm(w.beforeUsedPpm) + " → " + formatPctFromPpm(w.afterUsedPpm)));
          tr.appendChild(el("td", "mono", formatSignedUsdFromMicro(w.forkDedupDeltaMicroUsd)));
          tr.appendChild(el("td", "mono", formatSignedUsdFromMicro(w.pricingRevaluationDeltaMicroUsd)));
          tr.appendChild(el("td", "mono", String(w.affectedEventsCount || 0)));
          tb.appendChild(tr);
        }
        tbl.appendChild(tb);
        tw.appendChild(tbl);
        host.appendChild(tw);

        if (applyBtnRef) applyBtnRef.disabled = appliedBatches.has(activeBatchId);
      };

      const runPreview = async () => {
        activeReasonKind = rSel.value || "fork_dedup_and_pricing";
        activePreview = null;
        if (applyBtnRef) applyBtnRef.disabled = true;
        clearChildren(host);
        host.appendChild(el("div", "meta-note", t("adjLoadingPreview")));
        try {
          const res = appState.isDemo
            ? {
                ok: true,
                previewHash: "0".repeat(64),
                reasonKind: activeReasonKind,
                affectedWindows: [],
                totalBeforeCostMicroUsd: 0,
                totalAfterCostMicroUsd: 0,
                totalNetDeltaMicroUsd: 0,
                serverTimeMs: Date.now(),
              }
            : await apiFetch("/api/v1/dashboard/adjustments/preview", {
                method: "POST",
                body: JSON.stringify({ reasonKind: activeReasonKind }),
              });
          activePreview = res;
          // One deterministic UUID per preview so double-clicks / retries remain idempotent
          activeBatchId = crypto.randomUUID();
          renderPreviewResult(res);
        } catch (err) {
          clearChildren(host);
          host.appendChild(el("div", "policy-preview-warn policy-preview-warn--danger", t("adjFail") + err.message));
        }
      };

      prevBtn.addEventListener("click", () => void runPreview());
      void runPreview();
    },
    buildFooter: (foot) => {
      const cancelBtn = el("button", "btn btn--ghost", t("btnCancel"));
      cancelBtn.type = "button";
      cancelBtn.addEventListener("click", closeModal);
      const applyBtn = el("button", "btn btn--primary", t("btnAdjApply"));
      applyBtn.id = "btn-apply-adj-batch";
      applyBtn.type = "button";
      applyBtn.disabled = true;
      applyBtnRef = applyBtn;
      applyBtn.addEventListener("click", async () => {
        if (!activePreview || !activeBatchId || appliedBatches.has(activeBatchId)) return;
        applyBtn.disabled = true;
        try {
          const res = appState.isDemo
            ? { ok: true, alreadyApplied: false, affectedWindowsCount: 0, totalNetDeltaMicroUsd: 0 }
            : await apiFetch("/api/v1/dashboard/adjustments/apply", {
                method: "POST",
                body: JSON.stringify({
                  adjustmentBatchId: activeBatchId,
                  previewHash: activePreview.previewHash,
                  reasonKind: activeReasonKind,
                }),
              });
          appliedBatches.add(activeBatchId);
          closeModal();
          if (res.alreadyApplied) {
            showBanner(t("adjAlreadyApplied"), "ok");
          } else {
            showBanner(t("adjAppliedOk") + String(res.affectedWindowsCount ?? 0), "ok");
            if (!appState.isDemo) await loadLiveDashboard(true);
          }
        } catch (err) {
          showBanner(t("adjFail") + err.message, "danger");
          applyBtn.disabled = false;
        }
      });
      foot.append(cancelBtn, applyBtn);
    },
  });
}

function renderGovernanceModule(isAdmin, memberNameMap) {
  const familyNameChip = document.getElementById("family-name-chip");
  const railTitle = document.getElementById("rail-brand-title");
  if (appState.decryptedFamilyName) {
    if (familyNameChip) {
      familyNameChip.textContent = appState.decryptedFamilyName;
      familyNameChip.classList.remove("is-hidden");
    }
    if (railTitle) railTitle.textContent = appState.decryptedFamilyName;
  } else {
    familyNameChip?.classList.add("is-hidden");
    if (railTitle) railTitle.textContent = t("brandTitle");
  }

  document.getElementById("btn-edit-family-name")?.classList.toggle("is-hidden", !isAdmin || !vaultState.unlocked);
  document.getElementById("btn-save-ledger-all")?.classList.toggle("is-hidden", !isAdmin || !vaultState.unlocked);
  document.getElementById("btn-toggle-covenant-edit")?.classList.toggle("is-hidden", !isAdmin || !vaultState.unlocked);
  document.getElementById("ledger-renewal-actions")?.classList.toggle("is-hidden", !isAdmin);

  const ledgerPill = document.getElementById("ledger-status-pill");
  if (ledgerPill) {
    ledgerPill.textContent = vaultState.unlocked ? t("ledgerSyncedPill") : t("ledgerLockedPill");
    ledgerPill.className = vaultState.unlocked ? "pill pill--ok" : "pill pill--warn";
  }

  const ledger = appState.decryptedLedger || {
    version: 1,
    billingCycle: "monthly",
    defaultCurrency: appState.locale === "en" ? "USD" : "CNY",
    renewalDay: 1,
    members: [],
  };
  const cycleSel = document.getElementById("ledger-billing-cycle");
  const curSel = document.getElementById("ledger-default-currency");
  const dayIn = document.getElementById("ledger-renewal-day");
  if (cycleSel) { cycleSel.value = ledger.billingCycle || "monthly"; cycleSel.disabled = !isAdmin || !vaultState.unlocked; }
  if (curSel) { curSel.value = ledger.defaultCurrency || "CNY"; curSel.disabled = !isAdmin || !vaultState.unlocked; }
  if (dayIn) { dayIn.value = String(ledger.renewalDay || 1); dayIn.disabled = !isAdmin || !vaultState.unlocked; }

  const host = document.getElementById("ledger-members-host");
  if (host) {
    clearChildren(host);
    const members = appState.membersData?.members || [];
    if (!vaultState.unlocked) {
      host.appendChild(el("div", "empty-hint", t("msgLedgerLocked")));
    } else if (members.length === 0) {
      host.appendChild(el("div", "empty-hint", t("eventsNoneRecorded")));
    } else {
      const todayIso = formatLocalDateKey(Date.now());
      const curSym = (ledger.defaultCurrency || "CNY") === "USD" ? "$" : "¥";
      for (const m of members) {
        const entry = (ledger.members || []).find((x) => x.accountBlindId === m.accountBlindId) || {
          accountBlindId: m.accountBlindId,
          joinDate: "",
          costShareAmount: "",
          paidThrough: "",
        };
        const cd = evaluateGooglePlayCooldownStatus(entry.joinDate);
        const card = el("div", "ledger-member-card");
        card.setAttribute("data-ledger-member-id", m.accountBlindId);

        const hd = el("div", "ledger-member-card__head");
        const who = memberNameMap.get(m.accountBlindId) || shortHex(m.accountBlindId);
        hd.appendChild(el("strong", "privacy-sensitive", who));

        const pills = el("div", "btn-row");
        if (cd.status === "locked") {
          pills.appendChild(
            el("span", "pill pill--warn mono", t("ledgerCooldownLockedPrefix") + cd.remainingDays + t("ledgerCooldownLockedSuffix") + cd.unlockDate + ")"),
          );
        } else if (cd.status === "unlocked") {
          pills.appendChild(el("span", "pill pill--ok", t("ledgerCooldownUnlocked")));
        } else {
          pills.appendChild(el("span", "pill pill--muted", t("ledgerCooldownUnset")));
        }
        if (entry.paidThrough) {
          const isPaid = entry.paidThrough >= todayIso;
          pills.appendChild(el("span", isPaid ? "pill pill--ok" : "pill pill--danger", isPaid ? t("ledgerPaidOk") : t("ledgerPaidDue")));
        }
        hd.appendChild(pills);
        card.appendChild(hd);

        const grid = el("div", "ledger-member-card__grid ledger-sensitive");
        const fJoin = el("label", "field");
        fJoin.appendChild(el("span", "field__label", t("ledgerJoinDateLabel")));
        const inJoin = el("input", "input input--sm mono");
        inJoin.type = "date";
        inJoin.value = entry.joinDate || "";
        inJoin.disabled = !isAdmin;
        inJoin.setAttribute("data-ledger-field", "joinDate");
        fJoin.appendChild(inJoin);

        const fCost = el("label", "field");
        fCost.appendChild(el("span", "field__label", t("ledgerCostShareLabel") + " (" + curSym + ")"));
        const inCost = el("input", "input input--sm mono");
        inCost.type = "number";
        inCost.min = "0";
        inCost.step = "0.5";
        inCost.value = entry.costShareAmount !== undefined && entry.costShareAmount !== "" ? String(entry.costShareAmount) : "";
        inCost.disabled = !isAdmin;
        inCost.setAttribute("data-ledger-field", "costShareAmount");
        fCost.appendChild(inCost);

        const fPaid = el("label", "field");
        fPaid.appendChild(el("span", "field__label", t("ledgerPaidThroughLabel")));
        const inPaid = el("input", "input input--sm mono");
        inPaid.type = "date";
        inPaid.value = entry.paidThrough || "";
        inPaid.disabled = !isAdmin;
        inPaid.setAttribute("data-ledger-field", "paidThrough");
        fPaid.appendChild(inPaid);

        grid.appendChild(fJoin);
        grid.appendChild(fCost);
        grid.appendChild(fPaid);
        card.appendChild(grid);
        host.appendChild(card);
      }
    }
  }

  // Render Shared Family Covenant
  const cov = appState.decryptedCovenant || defaultCovenantObject(appState.locale);
  const covList = document.getElementById("covenant-rules-list");
  if (covList) {
    clearChildren(covList);
    for (const rule of cov.rules || []) {
      covList.appendChild(el("li", "", rule));
    }
  }
  const covNote = document.getElementById("covenant-notes-display");
  if (covNote) covNote.textContent = cov.quietHoursNote || "";
  const covPill = document.getElementById("covenant-overage-pill");
  if (covPill) {
    const mode = cov.suggestedOverageSetting || "never";
    covPill.textContent =
      mode === "never" ? t("overageNeverBadge") : mode === "ask" ? t("overageAskBadge") : t("overageCustomBadge");
    covPill.className = mode === "never" ? "pill pill--ok" : "pill pill--warn";
  }

  // Sync Soft-Diplomacy Preview
  syncSoftDiplomacyPreview();
}

function syncSoftDiplomacyPreview() {
  const sel = document.getElementById("diplomacy-scenario-select");
  const prev = document.getElementById("diplomacy-preview");
  const scopePill = document.getElementById("diplomacy-scope-pill");
  if (!sel || !prev) return;
  const scen = sel.value || "personal_budget_nudge";
  prev.value = buildSoftDiplomacyMessage(scen, appState.locale);
  if (scopePill) {
    const isGroup = scen === "pool_threshold_group_broadcast";
    scopePill.textContent = isGroup ? t("scopeGroupNeutral") : t("scopePrivateFirst");
    scopePill.className = isGroup ? "pill pill--muted" : "pill pill--accent";
  }
}

const SUPPORTED_WEBHOOK_CHANNELS = new Set(["generic", "telegram", "feishu", "dingtalk", "wecom", "discord"]);

function formatWebhookChannelLabel(channelType) {
  switch (String(channelType || "").toLowerCase()) {
    case "telegram": return "Telegram";
    case "feishu": return appState.locale === "en" ? "Feishu" : "飞书";
    case "dingtalk": return appState.locale === "en" ? "DingTalk" : "钉钉";
    case "wecom": return appState.locale === "en" ? "WeCom" : "企业微信";
    case "discord": return "Discord";
    default: return "Generic";
  }
}

function renderNotificationsModule(isAdmin) {
  document.getElementById("btn-toggle-wh-form")?.classList.toggle("is-hidden", !isAdmin);
  const whHost = document.getElementById("webhooks-list");
  if (whHost) {
    clearChildren(whHost);
    if (!isAdmin) {
      whHost.appendChild(el("div", "empty-hint", t("whMemberReadOnly")));
    } else if ((appState.webhooks || []).length === 0) {
      whHost.appendChild(el("div", "empty-hint", t("whEmpty")));
    } else {
      for (const w of appState.webhooks) {
        const card = el("div", "wh-card");
        const hd = el("div", "wh-card__head");
        const left = el("div", "btn-row");
        left.appendChild(el("strong", "", w.label));
        left.appendChild(el("span", "pill pill--accent mono", formatWebhookChannelLabel(w.channelType)));
        left.appendChild(
          makeDotPill(
            w.enabled ? "pill--ok" : "pill--muted",
            w.enabled ? "status-dot--ok" : "status-dot--muted",
            w.enabled ? t("whEnabledTag") : t("whDisabledTag"),
          ),
        );
        hd.appendChild(left);

        const acts = el("div", "btn-row");
        const testBtn = el("button", "btn btn--secondary btn--sm", t("whBtnTest"));
        testBtn.type = "button";
        testBtn.addEventListener("click", () => handleTestWebhook(w.webhookId));
        const togBtn = el("button", "btn btn--ghost btn--sm", w.enabled ? t("whBtnToggleOff") : t("whBtnToggleOn"));
        togBtn.type = "button";
        togBtn.addEventListener("click", () => handleToggleWebhook(w.webhookId, !w.enabled));
        const delBtn = el("button", "btn btn--danger btn--sm", t("whBtnDelete"));
        delBtn.type = "button";
        delBtn.addEventListener("click", () => handleDeleteWebhook(w.webhookId));
        acts.appendChild(testBtn);
        acts.appendChild(togBtn);
        acts.appendChild(delBtn);
        hd.appendChild(acts);
        card.appendChild(hd);

        const meta = el("div", "wh-card__meta mono");
        meta.appendChild(el("span", "privacy-sensitive", w.targetUrl));
        meta.appendChild(el("span", "", t("whCooldownShortPrefix") + (w.cooldownSec || 300) + t("whCooldownShortSuffix")));
        if (w.lastStatusCode) meta.appendChild(el("span", "", "HTTP " + w.lastStatusCode));
        card.appendChild(meta);

        const evTags = el("div", "wh-events-tags");
        for (const ev of w.events || []) {
          evTags.appendChild(el("span", "pill pill--muted mono", ev));
        }
        card.appendChild(evTags);
        whHost.appendChild(card);
      }
    }
  }

  // Browser Notification & DND UI
  const notifyPill = document.getElementById("browser-notify-pill");
  const notifyBtn = document.getElementById("btn-toggle-browser-notify");
  const supported = typeof Notification !== "undefined";
  const perm = supported ? Notification.permission : "denied";
  if (notifyPill) {
    if (!supported) {
      notifyPill.textContent = t("notifyUnsupportedPill");
      notifyPill.className = "pill pill--muted";
    } else if (perm === "denied") {
      notifyPill.textContent = t("notifyDeniedPill");
      notifyPill.className = "pill pill--danger";
    } else if (appState.browserNotifyEnabled && perm === "granted") {
      notifyPill.textContent = t("notifyOnPill");
      notifyPill.className = "pill pill--ok";
    } else {
      notifyPill.textContent = t("notifyOffPill");
      notifyPill.className = "pill pill--muted";
    }
  }
  if (notifyBtn) {
    notifyBtn.disabled = !supported || perm === "denied";
    notifyBtn.textContent =
      appState.browserNotifyEnabled && perm === "granted"
        ? t("btnDisableBrowserNotify")
        : t("btnEnableBrowserNotify");
  }

  const dndCb = document.getElementById("dnd-enabled");
  const dndStart = document.getElementById("dnd-start");
  const dndEnd = document.getElementById("dnd-end");
  const dndNote = document.getElementById("dnd-status-note");
  const muteBtn = document.getElementById("btn-focus-mute-1h");
  if (dndCb) dndCb.checked = Boolean(appState.dndPrefs.enabled);
  if (dndStart) dndStart.value = appState.dndPrefs.start || "23:00";
  if (dndEnd) dndEnd.value = appState.dndPrefs.end || "08:00";
  const isMutedNow = appState.dndPrefs.focusMuteUntilMs > Date.now();
  if (muteBtn) {
    muteBtn.textContent = isMutedNow ? t("btnCancelFocusMute") : t("btnFocusMute1h");
    muteBtn.classList.toggle("is-on", isMutedNow);
  }
  if (dndNote) {
    dndNote.textContent = isInLocalDndWindow() ? t("dndStatusActive") : t("dndStatusIdle");
  }
}

async function handlePoolCalibrationAction(op, bucketId, rawUsdStr) {
  let fullPoolMicroUsd = undefined;
  if (op === "set") {
    const usd = Number(rawUsdStr);
    if (!Number.isFinite(usd) || usd < 1 || usd > 20000) {
      showBanner(t("msgCalibInvalidUsd"), "warn");
      return;
    }
    fullPoolMicroUsd = Math.round(usd * 1_000_000);
  }
  if (appState.isDemo) {
    const list = Array.isArray(appState.summary?.calibrations) ? appState.summary.calibrations : [];
    const defMicro = defaultBucketFullPoolMicroUsd(bucketId);
    const idx = list.findIndex((c) => c.bucketId === bucketId);
    const nextItem =
      op === "set"
        ? {
            bucketId,
            medianFullPoolMicroUsd: fullPoolMicroUsd,
            defaultFullPoolMicroUsd: defMicro,
            sampleCount: idx >= 0 ? (list[idx].sampleCount || 0) : 0,
            calibrated: true,
            manualOverride: true,
            updatedAtMs: Date.now(),
          }
        : {
            bucketId,
            medianFullPoolMicroUsd: defMicro,
            defaultFullPoolMicroUsd: defMicro,
            sampleCount: 0,
            calibrated: false,
            manualOverride: false,
            updatedAtMs: Date.now(),
          };
    if (idx >= 0) list[idx] = nextItem;
    else list.push(nextItem);
    if (appState.summary) {
      appState.summary.calibrations = list;
      if (appState.summary.family) {
        appState.summary.family.policyRevision = Number(appState.summary.family.policyRevision || 1) + 1;
      }
    }
    showBanner(op === "set" ? t("msgCalibSaved") : t("msgCalibResetOk"), "ok");
    await renderAll();
    return;
  }
  try {
    await apiFetch("/api/v1/dashboard/pool-calibration", {
      method: "POST",
      body: JSON.stringify({
        op,
        bucketId,
        ...(op === "set" ? { fullPoolMicroUsd } : {}),
      }),
    });
    showBanner(op === "set" ? t("msgCalibSaved") : t("msgCalibResetOk"), "ok");
    await loadLiveDashboard(true);
  } catch (err) {
    showBanner(t("msgCalibFail") + err.message, "danger");
  }
}

function getNormalizedCalibrationsList() {
  const raw = Array.isArray(appState.summary?.calibrations) ? appState.summary.calibrations : [];
  const byId = new Map();
  for (const bid of CANONICAL_4_BUCKETS) {
    const defMicro = defaultBucketFullPoolMicroUsd(bid);
    byId.set(bid, {
      bucketId: bid,
      medianFullPoolMicroUsd: defMicro,
      defaultFullPoolMicroUsd: defMicro,
      sampleCount: 0,
      calibrated: false,
      manualOverride: false,
    });
  }
  for (const c of raw) {
    if (!c || !c.bucketId) continue;
    const defMicro = Number(c.defaultFullPoolMicroUsd || defaultBucketFullPoolMicroUsd(c.bucketId));
    const medMicro = Number(c.medianFullPoolMicroUsd) > 0 ? Number(c.medianFullPoolMicroUsd) : defMicro;
    byId.set(c.bucketId, {
      ...c,
      defaultFullPoolMicroUsd: defMicro,
      medianFullPoolMicroUsd: medMicro,
      sampleCount: Number(c.sampleCount || 0),
      calibrated: Boolean(c.calibrated || c.manualOverride),
      manualOverride: Boolean(c.manualOverride),
    });
  }
  return Array.from(byId.values());
}

function renderOwnerOpsPanels(memberNameMap) {
  // Pool Calibrations, Live Pricing Sync Meta & Price Catalog
  const verPill = document.getElementById("price-catalog-version-pill");
  if (verPill) verPill.textContent = "v" + (appState.priceCatalog?.priceCatalogVersion || appState.summary?.family?.priceCatalogVersion || 1);
  const syncMetaEl = document.getElementById("pricing-sync-meta");
  if (syncMetaEl) {
    syncMetaEl.textContent = appState.pricingSyncStatusText || "";
    syncMetaEl.classList.toggle("is-hidden", !appState.pricingSyncStatusText);
  }

  // Owner-only Historical Usage Adjustment button (Section 5)
  const priceCardHeadBtns = document.querySelector("#price-catalog-card .panel__head .btn-row");
  if (priceCardHeadBtns) {
    let adjBtn = document.getElementById("btn-open-historical-adjustment");
    if (!adjBtn) {
      adjBtn = el("button", "btn btn--ghost btn--sm", t("btnHistoricalAdjustment"));
      adjBtn.id = "btn-open-historical-adjustment";
      adjBtn.type = "button";
      adjBtn.addEventListener("click", () => openHistoricalAdjustmentModal());
      priceCardHeadBtns.appendChild(adjBtn);
    } else {
      adjBtn.textContent = t("btnHistoricalAdjustment");
    }
  }

  // Owner-only pricing valuation disclaimer (never shown on member cards)
  const priceCardBody = document.querySelector("#price-catalog-card .panel__body");
  if (priceCardBody) {
    let valNote = document.getElementById("pricing-valuation-owner-note");
    if (!valNote) {
      valNote = el("div", "pricing-valuation-note", t("pricingValuationOwnerNote"));
      valNote.id = "pricing-valuation-owner-note";
      const tableWrap = priceCardBody.querySelector(".table-wrap");
      if (tableWrap) priceCardBody.insertBefore(valNote, tableWrap);
      else priceCardBody.appendChild(valNote);
    } else {
      valNote.textContent = t("pricingValuationOwnerNote");
    }
  }

  const calHost = document.getElementById("pool-calibrations-host");
  const calibs = getNormalizedCalibrationsList();
  const verifByBucket = getPoolVerificationByBucket();
  if (calHost) {
    clearChildren(calHost);
    for (const c of calibs) {
      const isManual = Boolean(c.manualOverride);
      const isCalib = Boolean(c.calibrated);
      const calModeKey = c.calibrationMode || (isManual ? "manual_override" : isCalib ? "solo_verified" : "provisional_default");
      const calBadge = formatCalibrationModeBadge(calModeKey);
      const dotCls = isManual ? "status-dot--L2" : isCalib ? "status-dot--ok" : "status-dot--muted";

      const card = el("div", "calib-bucket-card");
      const head = el("div", "calib-bucket-card__head");
      head.appendChild(el("strong", "", formatBucketShortLabel(c.bucketId)));
      const headBadges = el("div", "btn-row");
      headBadges.appendChild(
        makeDotPill(
          calBadge.pillCls,
          dotCls,
          calBadge.text + ((c.sampleCount || 0) > 0 && !isManual ? " · " + c.sampleCount + t("calibSampleUnit") : ""),
        ),
      );
      const pv = verifByBucket.get(c.bucketId);
      if (pv) {
        const vb = formatVerificationStateBadge(pv.state);
        headBadges.appendChild(makeDotPill(vb.pillCls, vb.dotCls, vb.text));
      }
      head.appendChild(headBadges);
      card.appendChild(head);

      const valRow = el("div", "calib-bucket-card__head");
      valRow.appendChild(el("span", "calib-bucket-card__val mono", formatUsdFromMicro(c.medianFullPoolMicroUsd)));
      valRow.appendChild(
        el(
          "span",
          "meta-note mono",
          t("calibDefaultRefPrefix") + formatUsdFromMicro(c.defaultFullPoolMicroUsd),
        ),
      );
      card.appendChild(valRow);

      // Per-pool sync verification diagnostics (official sample, last upload, verified-through, covered/expected devices)
      if (pv) {
        const verifMeta = el("div", "pool-verif-meta mono");
        const r1 = el("div", "pool-verif-row");
        r1.appendChild(
          el("span", "", t("verifDevicesLabel") + (pv.coveredDeviceCount ?? 0) + "/" + (pv.expectedDeviceCount ?? 0)),
        );
        r1.appendChild(
          el("span", "", t("verifOfficialSampleLabel") + (pv.officialSampleAtMs ? formatLocalDateTime(pv.officialSampleAtMs) : "-")),
        );
        const r2 = el("div", "pool-verif-row");
        r2.appendChild(
          el("span", "", t("verifLastUploadLabel") + (pv.lastUploadAtMs ? formatLocalDateTime(pv.lastUploadAtMs) : "-")),
        );
        r2.appendChild(
          el("span", "", t("verifThroughLabel") + (pv.verifiedThroughAtMs ? formatLocalDateTime(pv.verifiedThroughAtMs) : "-")),
        );
        verifMeta.append(r1, r2);
        card.appendChild(verifMeta);
      }

      const ctrlRow = el("div", "calib-input-row");
      const usdIn = el("input", "input input--sm mono calib-usd-input");
      usdIn.type = "number";
      usdIn.min = "1";
      usdIn.max = "20000";
      usdIn.step = "1";
      usdIn.value = String(Math.round((Number(c.medianFullPoolMicroUsd || 0) / 1_000_000) * 100) / 100);
      usdIn.setAttribute("aria-label", formatBucketShortLabel(c.bucketId) + " " + t("calibUsdInputAria"));
      ctrlRow.appendChild(usdIn);

      const setBtn = el("button", "btn btn--secondary btn--sm", t("btnCalibSetUsd"));
      setBtn.type = "button";
      setBtn.addEventListener("click", () => void handlePoolCalibrationAction("set", c.bucketId, usdIn.value));
      ctrlRow.appendChild(setBtn);

      const resetBtn = el("button", "btn btn--ghost btn--sm", t("btnCalibResetAuto"));
      resetBtn.type = "button";
      resetBtn.disabled = !isManual && !isCalib && (c.sampleCount || 0) === 0;
      resetBtn.addEventListener("click", () => void handlePoolCalibrationAction("reset", c.bucketId, ""));
      ctrlRow.appendChild(resetBtn);

      card.appendChild(ctrlRow);
      calHost.appendChild(card);
    }
  }

  const priceTbody = document.getElementById("price-catalog-tbody");
  if (priceTbody) {
    clearChildren(priceTbody);
    const entries = appState.priceCatalog?.entries || [];
    if (entries.length === 0) {
      const tr = el("tr");
      const td = el("td", "empty-hint", t("priceEmpty"));
      td.colSpan = 3;
      tr.appendChild(td);
      priceTbody.appendChild(tr);
    } else {
      for (const e of entries) {
        const tr = el("tr");
        tr.appendChild(el("td", "mono", e.modelPattern));
        const grp = e.bucketGroup || e.familyBucket || "3p";
        tr.appendChild(el("td", "", grp === "gemini" ? t("poolShortGemini") : grp === "argon" ? t("poolTitleArgon") : t("poolShort3p")));
        const inR = e.inputPerM != null ? e.inputPerM : (Number(e.inMicroPer1M || 0) / 1_000_000);
        const outR = e.outputPerM != null ? e.outputPerM : (Number(e.outMicroPer1M || 0) / 1_000_000);
        const crR = e.cacheReadPerM != null ? e.cacheReadPerM : (Number(e.cacheReadMicroPer1M || 0) / 1_000_000);
        const tdRate = el("td");
        const rateWrap = el("div", "price-rate-cell");
        rateWrap.appendChild(el("span", "mono", "$" + inR + " / $" + outR + " / $" + crR));
        const srcBadge = formatPricingSourceBadge(e);
        rateWrap.appendChild(el("span", "pill " + srcBadge.pillCls, srcBadge.text));
        tdRate.appendChild(rateWrap);
        tr.appendChild(tdRate);
        priceTbody.appendChild(tr);
      }
    }
  }

  // Zero-PII Admin Audit Log
  const auditTbody = document.getElementById("audit-tbody");
  if (auditTbody) {
    clearChildren(auditTbody);
    const items = appState.auditEvents || [];
    if (items.length === 0) {
      const tr = el("tr");
      const td = el("td", "empty-hint", t("auditEmpty"));
      td.colSpan = 4;
      tr.appendChild(td);
      auditTbody.appendChild(tr);
    } else {
      for (const ev of items) {
        const tr = el("tr");
        const tdT = el("td", "mono", formatLocalDateTime(ev.occurredAtMs));
        tdT.setAttribute("title", new Date(ev.occurredAtMs).toISOString());
        tr.appendChild(tdT);
        tr.appendChild(el("td", "", formatAuditAction(ev.actionEnum)));
        const actor = ev.actorBlindId ? (memberNameMap.get(ev.actorBlindId) || shortHex(ev.actorBlindId)) : "-";
        tr.appendChild(el("td", "privacy-sensitive", actor));
        tr.appendChild(el("td", "mono", ev.policyRevision ? "#" + ev.policyRevision : "-"));
        auditTbody.appendChild(tr);
      }
    }
  }
  const auditPrev = document.getElementById("btn-audit-prev");
  const auditNext = document.getElementById("btn-audit-next");
  const auditPageLbl = document.getElementById("audit-page-label");
  if (auditPrev) auditPrev.disabled = appState.auditPageStack.length === 0;
  if (auditNext) auditNext.disabled = !appState.auditNextCursor;
  if (auditPageLbl) auditPageLbl.textContent = t("pageLabelFmt").replace("{n}", String(appState.auditPageStack.length + 1));

  // Key Versions, Forward-Secret Key Epochs & Owner Transfer Select
  const kvWrap = document.getElementById("key-versions-wrap");
  const kvList = document.getElementById("key-versions-list");
  if (kvWrap && kvList) {
    const vers = appState.keyVersions || [];
    kvWrap.classList.toggle("is-hidden", vers.length === 0);
    clearChildren(kvList);
    for (const v of vers) {
      kvList.appendChild(el("span", "pill pill--muted mono", "v" + v.keyVersion + " · " + formatLocalDateTime(v.createdAtMs)));
    }
  }

  const keWrap = document.getElementById("key-epochs-wrap");
  const keList = document.getElementById("key-epochs-list");
  if (keWrap && keList) {
    const epochs = appState.keyEpochs || [];
    keWrap.classList.toggle("is-hidden", epochs.length === 0);
    clearChildren(keList);
    for (const ep of epochs) {
      const lbl = "Epoch #" + (ep.epoch ?? 1) + (ep.reason ? " (" + ep.reason + ")" : "") + (ep.createdAtMs ? " · " + formatLocalDateTime(ep.createdAtMs) : "");
      keList.appendChild(el("span", "pill pill--accent mono", lbl));
    }
  }

  const transferSel = document.getElementById("owner-transfer-select");
  if (transferSel) {
    clearChildren(transferSel);
    const curOwner = appState.summary?.family?.ownerAccountBlindId || "";
    const eligible = (appState.membersData?.members || []).filter(
      (m) => (m.status || "active") === "active" && m.accountBlindId !== curOwner,
    );
    for (const m of eligible) {
      const opt = el("option", "", memberNameMap.get(m.accountBlindId) || shortHex(m.accountBlindId));
      opt.value = m.accountBlindId;
      transferSel.appendChild(opt);
    }
    const tBtn = document.getElementById("btn-owner-transfer");
    if (tBtn) tBtn.disabled = eligible.length === 0;
  }

  renderIntegrityHashesPanel();
}

function renderIntegrityHashesPanel() {
  const countPill = document.getElementById("integrity-hashes-count-pill");
  const textarea = document.getElementById("integrity-hashes-input");
  const hashes = Array.isArray(appState.expectedClientHashes) ? appState.expectedClientHashes : [];
  if (countPill) {
    countPill.textContent = String(hashes.length);
    countPill.className = hashes.length > 0 ? "pill pill--ok mono" : "pill pill--muted mono";
  }
  if (textarea && document.activeElement !== textarea) {
    textarea.value = hashes.join("\\n");
  }
  const minVerPill = document.getElementById("min-client-version-pill");
  const minVerInput = document.getElementById("min-client-version-input");
  const minVer = appState.minClientVersion || null;
  if (minVerPill) {
    minVerPill.textContent = minVer ? ">= v" + minVer : t("minVersionUnset");
    minVerPill.className = minVer ? "pill pill--accent mono" : "pill pill--muted mono";
  }
  if (minVerInput && document.activeElement !== minVerInput) {
    minVerInput.value = minVer || "";
  }
}

export function formatViolationKindLabel(kind, detail = "") {
  const k = String(kind || "");
  if (k === "restricted_usage_recorded") return { text: t("violationRestrictedRecorded"), cls: "pill--danger" };
  if (k === "integrity_mismatch") {
    const d = String(detail || "").trim();
    if (d.startsWith("old_version:")) return { text: t("violationOldVersion"), cls: "pill--warn" };
    if (d === "attest_nonce_mismatch" || d === "nonce_missing" || d === "nonce_wrong") {
      return { text: t("violationAttestNonceMismatch"), cls: "pill--warn" };
    }
    return { text: t("violationIntegrityMismatch"), cls: "pill--danger" };
  }
  if (k === "state_tamper_detected") return { text: t("violationStateTamper"), cls: "pill--danger" };
  if (k === "hook_bypass_suspect") return { text: t("violationHookSuspect"), cls: "pill--danger" };
  if (k === "bucket.rollback" || k === "bucket_rollback") return { text: t("forensicsBucketRollback"), cls: "pill--danger" };
  if (k === "session.wipe" || k === "session_wipe") return { text: t("forensicsSessionWipe"), cls: "pill--warn" };
  if (k === "payload.anomaly" || k === "payload_anomaly") return { text: t("forensicsPayloadAnomaly"), cls: "pill--danger" };
  if (k === "lock.bypassed" || k === "lock_bypassed") return { text: t("forensicsLockBypassed"), cls: "pill--danger" };
  if (k === "version.downgrade" || k === "version_downgrade") return { text: t("forensicsVersionDowngrade"), cls: "pill--warn" };
  if (k === "solo.underreport" || k === "solo-rate" || k === "solo_rate") return { text: t("forensicsSoloRate"), cls: "pill--warn" };
  if (k === "drop.suspect" || k === "drop-intersection" || k === "drop_intersection") return { text: t("forensicsDropIntersection"), cls: "pill--danger" };
  if (k === "attest.nonce_mismatch") return { text: t("forensicsAttestNonceMismatch"), cls: "pill--warn" };
  if (k === "hooks.hash_mismatch") return { text: t("forensicsHooksHashMismatch"), cls: "pill--danger" };
  if (k === "integrity.omitted") return { text: t("forensicsIntegrityOmitted"), cls: "pill--danger" };
  return { text: t("violationRestrictedAttempt"), cls: "pill--danger" };
}

export function formatViolationDetailExplain(detail = "", lang = appState.locale) {
  const code = String(detail || "").trim();
  if (!code) return "";
  const zh = lang !== "en";
  if (code === "events_without_hook_advance") {
    return zh
      ? "本地有新用量上报但 Hook 序号未推进（多步长任务或旧规则可能误报，已优化判定）"
      : "Local events reported without Hook sequence advancing (may be false-positive on multi-step turns under older rules)";
  }
  if (code === "hook_seq_stagnant_on_drop") {
    return zh
      ? "官方整池大幅下降但 Hook 序号未变（若存在未装插件成员，通常为他人消耗）"
      : "Official pool dropped while Hook sequence was unchanged (often another unmonitored seat)";
  }
  if (code === "hook_seq_rollback") {
    return zh
      ? "Hook 序号发生回退（疑似本地状态被重置或重放）"
      : "Hook sequence rolled back (possible local state reset or replay)";
  }
  if (code === "local_manifest_mismatch" || code === "manifest_hash_mismatch") {
    return zh
      ? "插件核心文件摘要与官方清单不一致（请核对版本或覆盖重装）"
      : "Plugin core file digest differs from official manifest (check version or reinstall)";
  }
  if (code === "hooks_config_hash_mismatch" || code === "hooks_hash_wrong" || code === "hooks_hash_missing") {
    return zh
      ? "hooks.json 摘要与家庭白名单不匹配"
      : "hooks.json digest does not match family allowlist";
  }
  if (code === "attest_nonce_mismatch" || code === "nonce_missing" || code === "nonce_wrong") {
    return zh
      ? "并发同步随机数不匹配（多设备或并发脉冲常见，升级至最新版可消除）"
      : "Sync attestation nonce mismatch (often concurrent pulses on older versions)";
  }
  if (code === "monotonic_floor_breach") {
    return zh
      ? "窗口累计用量回退（疑似本地记录被删改或跨窗漂移）"
      : "Window cumulative usage decreased (possible local deletion or window drift)";
  }
  if (code === "cost_floor_breach") {
    return zh
      ? "窗口累计金额回退（可能因价格表下调重算或本地记录回退）"
      : "Window cumulative cost decreased (possible price catalog revaluation or local rollback)";
  }
  if (code === "provisional_bucket_reclassified") {
    return zh
      ? "临时估算事件在模型定价目录更新后重归属至对应配额池（非记录删除）"
      : "Provisional event reclassified to its resolved quota pool after price catalog update (not deletion)";
  }
  if (code === "event_tokens_shrunk") {
    return zh
      ? "单条用量事件 Token 数被回退改小（可能因旧版步骤覆盖或本地记录被改小）"
      : "Single usage event token count decreased (possible legacy step overwrite or local reduction)";
  }
  if (code === "event_cost_shrunk") {
    return zh
      ? "已定价用量事件金额被异常下调（疑似本地价格或模型被篡改）"
      : "Priced usage event cost decreased unexpectedly (possible local pricing or model tampering)";
  }
  if (code.startsWith("old_version:")) {
    return zh
      ? "设备仍在运行旧版插件（待升级至最新版本）"
      : "Device is running an older plugin release (pending upgrade)";
  }
  return "";
}

function renderForensicsSummaryStrip() {
  const host = document.getElementById("forensics-summary-host");
  if (!host) return;
  const fs = appState.forensicsSummary || appState.summary?.forensicsSummary || null;
  if (!fs) {
    host.classList.add("is-hidden");
    clearChildren(host);
    return;
  }
  clearChildren(host);
  const cards = [
    [t("forensicsAlerts7dLabel"), Number(fs.totalAlerts7d || 0), Number(fs.totalAlerts7d || 0) > 0],
    [t("forensicsSoloFlaggedLabel"), Number(fs.flaggedSoloMembers || 0), Number(fs.flaggedSoloMembers || 0) > 0],
    [t("forensicsDrops14dLabel"), Number(fs.dropSnapshots14d || 0), false],
    [t("forensicsVersionBlockedLabel"), Number(fs.versionBlockedDevices || 0), Number(fs.versionBlockedDevices || 0) > 0],
  ];
  for (const [label, val, isAlert] of cards) {
    const cell = el("div", isAlert ? "forensics-metric-card forensics-metric-card--alert" : "forensics-metric-card");
    cell.appendChild(el("span", "forensics-metric-card__k", label));
    cell.appendChild(el("span", "forensics-metric-card__v mono", String(val)));
    host.appendChild(cell);
  }
  host.classList.remove("is-hidden");
}

function resolveCurrentHubReleaseVersion(refVersion = null) {
  if (refVersion) return String(refVersion).replace(/^v/i, "").trim();
  const fromApi = appState.summary?.version || appState.familyInfo?.version || "";
  if (fromApi) return String(fromApi).replace(/^v/i, "").trim();
  const match = String(I18N.en?.footerNote || "").match(/v((?:0|[1-9][0-9]{0,5})[.](?:0|[1-9][0-9]{0,5})[.](?:0|[1-9][0-9]{0,5})(?:[-+][0-9A-Za-z.-]+)?)/);
  return match ? match[1] : "";
}

export function isOlderClientVersion(clientVersion, refVersion = null) {
  if (!clientVersion) return false;
  const clean = String(clientVersion).replace(/^v/i, "").trim();
  if (!clean) return false;
  const target = resolveCurrentHubReleaseVersion(refVersion);
  if (target && isSemverLessThan(clean, target)) return true;
  if (appState.minClientVersion && isSemverLessThan(clean, appState.minClientVersion)) {
    return true;
  }
  return false;
}

export function resolveMemberMultiDeviceIntegrity(m, allDevices = null) {
  const devList = Array.isArray(allDevices)
    ? allDevices.filter(
        (d) =>
          d &&
          d.status === "active" &&
          (d.boundAccountBlindId === m.accountBlindId ||
            (Array.isArray(d.boundAccountBlindIds) && d.boundAccountBlindIds.includes(m.accountBlindId))),
      )
    : [];
  const sorted = [...devList].sort(
    (a, b) =>
      Number(b.lastIntegrityAtMs || b.lastFlushedAtMs || 0) -
      Number(a.lastIntegrityAtMs || a.lastFlushedAtMs || 0),
  );
  const activeDeviceCount = Math.max(Number(m?.activeDeviceCount || 0), sorted.length);
  const latestDev = sorted[0] || null;
  const latestClientVersion = m?.latestClientVersion || latestDev?.clientVersion || null;
  const inferredOtherDevice =
    sorted.length > 1 &&
    latestDev?.integrityStatus === "verified" &&
    Boolean(
      (m?.integrityStatus && m.integrityStatus !== "verified") ||
        (m?.clientVersion && latestClientVersion && isSemverLessThan(m.clientVersion, latestClientVersion)),
    );
  const issueOnOtherDevice = Boolean(m?.issueOnOtherDevice || inferredOtherDevice);
  return {
    activeDeviceCount,
    latestClientVersion,
    issueOnOtherDevice,
  };
}

export function describeIntegrityBadge(integrityStatus, clientVersion, opts = {}) {
  const lang = opts.lang || appState.locale || "zh-CN";
  const dict = I18N[lang] || I18N["zh-CN"];
  const tr = (key) => dict[key] ?? t(key);
  const cleanVer = clientVersion ? String(clientVersion).replace(/^v/i, "").trim() : "";
  const verSuffix = cleanVer ? " · v" + cleanVer : "";
  const otherDev = Boolean(opts.otherDevice);
  const otherPrefix = otherDev
    ? tr("integrityOtherDevicePrefix") + (cleanVer ? " (v" + cleanVer + ") · " : " · ")
    : "";
  const tailVer = otherDev ? "" : verSuffix;
  const older = isOlderClientVersion(cleanVer, opts.hubVersion || null);

  if (integrityStatus === "verified") {
    return {
      pillCls: "pill--ok",
      dotCls: "status-dot--ok",
      text: otherPrefix + tr("integrityVerified") + tailVer,
      title: "",
    };
  }
  if (integrityStatus === "mismatch") {
    return {
      pillCls: otherDev ? "pill--warn" : "pill--danger",
      dotCls: otherDev ? "status-dot--warn" : "status-dot--danger",
      text: otherPrefix + tr("integrityMismatch") + tailVer,
      title: "",
    };
  }
  if (integrityStatus === "state_tampered") {
    return {
      pillCls: "pill--danger",
      dotCls: "status-dot--danger",
      text: otherPrefix + tr("integrityStateTampered") + tailVer,
      title: tr("integrityStateHelp"),
    };
  }
  if (integrityStatus === "hook_suspect") {
    return {
      pillCls: otherDev ? "pill--warn" : "pill--danger",
      dotCls: otherDev ? "status-dot--warn" : "status-dot--danger",
      text: otherPrefix + tr("integrityHookSuspect") + tailVer,
      title: "",
    };
  }
  if (older) {
    return {
      pillCls: "pill--warn",
      dotCls: "status-dot--warn",
      text: otherPrefix + tr("integrityUpdateNeeded") + tailVer,
      title: "",
    };
  }
  if (otherDev) {
    return {
      pillCls: "pill--warn",
      dotCls: "status-dot--warn",
      text: otherPrefix + tr("integrityUnknown") + tailVer,
      title: "",
    };
  }
  return {
    pillCls: "pill--muted",
    dotCls: "",
    text: tr("integrityUnknown") + verSuffix,
    title: "",
  };
}

function buildPluginStatus(m) {
  const plugCol = el("div", "integrity-col");
  const rawStatus = m.activeStatus || (m.pluginInstalled ? "installed_online" : "not_installed");
  const normStatus = rawStatus === "installed_active" ? "installed_online" : rawStatus;
  const md = resolveMemberMultiDeviceIntegrity(m, appState.membersData?.devices || null);
  if (m.accessPolicy === "restricted" && !m.pluginInstalled) {
    plugCol.appendChild(el("span", "pill pill--muted", t("pluginNotRequired")));
  } else {
    const baseText =
      normStatus === "installed_online"
        ? t("pluginInstalledOnline")
        : normStatus === "installed_idle"
          ? t("pluginInstalledIdle")
          : normStatus === "installed_offline"
            ? t("pluginInstalledOffline")
            : t("pluginNotInstalled");
    const pText =
      md.activeDeviceCount > 1 && normStatus !== "not_installed"
        ? baseText + " · " + md.activeDeviceCount + t("deviceCountSuffix")
        : baseText;
    const pCls =
      normStatus === "installed_online"
        ? "pill--ok"
        : normStatus === "installed_idle"
          ? "pill--warn"
          : normStatus === "installed_offline"
            ? "pill--muted"
            : "pill--danger";
    const dCls =
      normStatus === "installed_online"
        ? "status-dot--ok"
        : normStatus === "installed_idle"
          ? "status-dot--warn"
          : normStatus === "installed_offline"
            ? "status-dot--muted"
            : "status-dot--danger";
    const stPill = makeDotPill(pCls, dCls, pText);
    if (m.lastSeenMs) {
      stPill.setAttribute("title", t("deviceLastSeenPrefix") + formatLocalDateTime(m.lastSeenMs));
    }
    plugCol.appendChild(stPill);
  }
  if (m.pluginInstalled || (m.integrityStatus && m.integrityStatus !== "unknown")) {
    if (md.issueOnOtherDevice) {
      const latestVerSuffix = md.latestClientVersion
        ? " · v" + String(md.latestClientVersion).replace(/^v/i, "").trim()
        : "";
      plugCol.appendChild(
        makeDotPill("pill--ok", "status-dot--ok", t("integrityLatestVerifiedPrefix") + latestVerSuffix),
      );
      plugCol.appendChild(
        buildIntegrityPill(m.integrityStatus || "unknown", m.clientVersion || null, { otherDevice: true }),
      );
    } else {
      plugCol.appendChild(buildIntegrityPill(m.integrityStatus || "unknown", m.clientVersion || null));
    }
  }
  plugCol.dataset.presenceId = m.accountBlindId;
  return plugCol;
}

// A presence update must not re-render open forms, chat or enrollment codes.
let checkingPresence = false;
async function refreshVisibleMembers() {
  if (checkingPresence || document.hidden || appState.isDemo || appState.needsAdminAuth ||
      !appState.summary?.family?.familyId || !appState.membersData?.members) return;
  const table = document.getElementById("members-tbody");
  if (!table || (!table.getClientRects().length && !document.getElementById("th-status")?.getClientRects().length)) return;
  const generation = dashboardGeneration;
  checkingPresence = true;
  try {
    const next = await apiFetch("/api/v1/dashboard/members");
    if (generation !== dashboardGeneration || appState.isDemo || !Array.isArray(next?.members)) return;
    if (Array.isArray(next.devices) && next.devices.length > 0) {
      appState.membersData.devices = next.devices;
    }
    const byId = new Map(next.members.map(m => [m.accountBlindId, m]));
    for (const m of appState.membersData.members) {
      const fresh = byId.get(m.accountBlindId);
      if (!fresh) continue;
      for (const key of [
        "pluginInstalled",
        "activeStatus",
        "lastSeenMs",
        "integrityStatus",
        "clientVersion",
        "activeDeviceCount",
        "latestClientVersion",
        "issueOnOtherDevice",
      ]) {
        m[key] = fresh[key];
      }
    }
    for (const cell of table.querySelectorAll("[data-presence-id]")) {
      const fresh = byId.get(cell.dataset.presenceId);
      if (fresh) cell.replaceWith(buildPluginStatus(fresh));
    }
    TideConsole.renderPresence({
      members: appState.membersData.members, locale: appState.locale,
      admin: appState.summary?.viewer?.role === "admin",
      last: appState.lastSyncedAtMs, time: formatShortTime,
    });
  } catch { /* Keep the last confirmed status until the next successful refresh. */ }
  finally { checkingPresence = false; }
}

function buildIntegrityPill(integrityStatus, clientVersion, opts = {}) {
  const desc = describeIntegrityBadge(integrityStatus, clientVersion, opts);
  const pill = desc.dotCls
    ? makeDotPill(desc.pillCls, desc.dotCls, desc.text)
    : el("span", "pill " + desc.pillCls, desc.text);
  if (desc.title) {
    pill.setAttribute("title", desc.title);
  }
  return pill;
}

function renderViolationsFeed(memberNameMap, memberProfileMap) {
  renderForensicsSummaryStrip();
  const host = document.getElementById("violations-list");
  const countPill = document.getElementById("violations-count-pill");
  const baseViolations =
    Array.isArray(appState.violations) && appState.violations.length > 0
      ? appState.violations
      : (appState.summary?.liveState?.recentViolations || appState.membersData?.recentViolations || []);
  const forensicEvents = (appState.forensicsSummary?.recentEvents || appState.summary?.forensicsSummary?.recentEvents || []).map((fe) => ({
    alertId: fe.eventId || ("f-" + (fe.occurredAtMs || 0)),
    accountBlindId: fe.accountBlindId || "",
    actorRole: fe.actorRole || "member",
    violationKind: fe.kind || fe.violationKind || "payload.anomaly",
    bucketId: fe.bucketId || "",
    detailCode: fe.detailCode || fe.kind || "",
    occurredAtMs: fe.occurredAtMs || 0,
  }));
  const seenIds = new Set();
  const rawList = [...baseViolations, ...forensicEvents]
    .filter((item) => {
      const k = String(item.alertId || (item.accountBlindId + ":" + item.violationKind + ":" + item.occurredAtMs));
      if (seenIds.has(k)) return false;
      seenIds.add(k);
      return true;
    })
    .sort((a, b) => Number(b.occurredAtMs || 0) - Number(a.occurredAtMs || 0));

  if (countPill) {
    countPill.textContent = String(rawList.length);
    countPill.className = rawList.length > 0 ? "pill pill--danger mono" : "pill pill--ok mono";
  }
  if (!host) return;
  clearChildren(host);
  if (rawList.length === 0) {
    host.appendChild(el("div", "empty-hint", t("violationsEmpty")));
    return;
  }

  for (const v of rawList.slice(0, 30)) {
    const isAdminActor = v.actorRole === "admin";
    const card = el("div", isAdminActor ? "violation-item violation-item--admin" : "violation-item");
    const hd = el("div", "violation-item__head");
    const left = el("div", "btn-row");
    const name = v.accountBlindId ? (memberNameMap.get(v.accountBlindId) || shortHex(v.accountBlindId)) : "-";
    const prof = v.accountBlindId ? memberProfileMap.get(v.accountBlindId) : null;
    const whoLabel = prof?.emailMasked ? name + " (" + prof.emailMasked + ")" : name;
    left.appendChild(el("strong", "privacy-sensitive", whoLabel));
    left.appendChild(
      el(
        "span",
        isAdminActor ? "pill pill--danger" : "pill pill--muted",
        isAdminActor ? t("violationActorAdmin") : t("violationActorMember"),
      ),
    );
    hd.appendChild(left);

    const detail = String(v.detailCode || "");
    const formatted = formatViolationKindLabel(v.violationKind, detail);
    hd.appendChild(makeDotPill(formatted.cls, formatted.cls === "pill--warn" ? "status-dot--warn" : "status-dot--danger", formatted.text));
    card.appendChild(hd);

    const meta = el("div", "violation-item__meta mono");
    if (v.bucketId) {
      meta.appendChild(el("span", "", formatBucketShortLabel(v.bucketId)));
    }
    if (detail) {
      const explain = formatViolationDetailExplain(detail, appState.locale);
      const detSpan = el("span", "", explain ? explain + " (" + detail + ")" : detail);
      meta.appendChild(detSpan);
    }
    if (v.occurredAtMs) {
      const ts = el("span", "", formatLocalDateTime(v.occurredAtMs));
      ts.setAttribute("title", new Date(v.occurredAtMs).toISOString());
      meta.appendChild(ts);
    }
    card.appendChild(meta);
    host.appendChild(card);
  }
}

function renderMemberTagsPreview() {
  const inp = document.getElementById("member-tags-input");
  const preview = document.getElementById("member-tags-preview");
  if (!inp || !preview) return;
  clearChildren(preview);
  const tags = parseCustomTagsInput(inp.value);
  tags.forEach((tag, idx) => {
    preview.appendChild(el("span", "tag-chip tag-chip--" + (idx % 4), tag));
  });
}

function syncRestrictedAdminHint() {
  const hint = document.getElementById("member-restricted-admin-hint");
  if (!hint) return;
  const isAdminRole = document.getElementById("member-role")?.value === "admin";
  const isRestricted = document.getElementById("member-access-policy")?.value === "restricted";
  hint.classList.toggle("is-hidden", !(isAdminRole && isRestricted));
}

const NAV_SECTION_IDS = [
  "sec-overview",
  "sec-seats",
  "sec-votes",
  "sec-chat",
  "sec-governance",
  "sec-notify",
  "sec-owner",
  "sec-keyring",
];

function setActiveNavHighlight(sectionId) {
  appState.activeNav = sectionId;
  document.querySelectorAll("#rail-nav .rail-nav__link").forEach((link) => {
    const isMatch = link.getAttribute("data-nav") === sectionId;
    link.classList.toggle("is-active", isMatch);
    if (isMatch) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
}

function setupSectionObserver() {
  if (sectionObserver) {
    sectionObserver.disconnect();
    sectionObserver = null;
  }
  if (typeof IntersectionObserver === "undefined" || appState.viewMode !== "all") return;
  const targets = NAV_SECTION_IDS.map((id) => document.getElementById(id)).filter(Boolean);
  if (targets.length === 0) return;
  sectionObserver = new IntersectionObserver(
    (entries) => {
      if (appState.viewMode !== "all") return;
      let best = null;
      for (const entry of entries) {
        if (entry.isIntersecting && (!best || entry.intersectionRatio > best.intersectionRatio)) {
          best = entry;
        }
      }
      if (best?.target?.id) {
        setActiveNavHighlight(best.target.id);
      }
    },
    { rootMargin: "-76px 0px -55% 0px", threshold: [0.1, 0.25, 0.5] },
  );
  for (const node of targets) sectionObserver.observe(node);
}

function applyDashboardViewMode() {
  if (typeof document === "undefined") return;
  const mode = appState.viewMode === "all" ? "all" : "focused";
  const btnFocused = document.getElementById("btn-view-focused");
  const btnAll = document.getElementById("btn-view-all");
  if (btnFocused) {
    btnFocused.classList.toggle("is-active", mode === "focused");
    btnFocused.setAttribute("aria-pressed", mode === "focused" ? "true" : "false");
  }
  if (btnAll) {
    btnAll.classList.toggle("is-active", mode === "all");
    btnAll.setAttribute("aria-pressed", mode === "all" ? "true" : "false");
  }

  const active = NAV_SECTION_IDS.includes(appState.activeNav) ? appState.activeNav : "sec-overview";
  setActiveNavHighlight(active);
  const cover = document.getElementById("th-cover");
  if (cover) {
    cover.hidden = mode === "all" || active === "sec-overview";
    cover.dataset.section = active;
    if (!cover.hidden) TideConsole.sectionCover(cover, active);
    document.getElementById("th-section").textContent = document.querySelector('[data-nav="' + active + '"] [data-i18n]')?.textContent || "";
  }

  const splitWrap = document.querySelector(".split-5-7");
  const isWorkspaceShown = !(appState.needsAdminAuth && !appState.isDemo) && !(appState.needsBootstrap && !appState.needsAdminAuth);

  if (mode === "all" || !isWorkspaceShown) {
    for (const id of NAV_SECTION_IDS) {
      document.getElementById(id)?.classList.remove("view-hidden");
    }
    if (splitWrap) {
      splitWrap.classList.remove("view-hidden");
      splitWrap.classList.remove("split-single");
    }
    setupSectionObserver();
    return;
  }

  if (sectionObserver) {
    sectionObserver.disconnect();
    sectionObserver = null;
  }

  const keyringPriority = document.getElementById("sec-keyring")?.classList.contains("keyring-panel--priority");
  for (const id of NAV_SECTION_IDS) {
    const node = document.getElementById(id);
    if (!node) continue;
    const keepVisible = id === active || (id === "sec-keyring" && Boolean(keyringPriority));
    node.classList.toggle("view-hidden", !keepVisible);
  }
  if (splitWrap) {
    const showSplit = active === "sec-votes" || active === "sec-chat";
    splitWrap.classList.toggle("view-hidden", !showSplit);
    splitWrap.classList.toggle("split-single", showSplit);
  }
}

// ============================================================================
// Master Renderer (\`renderAll\`) & Chat / Owner Sub-Renderers
// ============================================================================
function canDownloadAdminGuide() {
  return !appState.isDemo && !appState.needsAdminAuth && !appState.needsBootstrap &&
    appState.summary?.viewer?.role === "admin";
}
function openGuides() {
  document.getElementById("guide-admin").classList.toggle("is-hidden", !canDownloadAdminGuide());
  document.getElementById("guide-alert").textContent = "";
  const dialog = document.getElementById("guide-dialog");
  if (!dialog.open) dialog.showModal();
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
  document.getElementById("guide-admin")?.classList.toggle("is-hidden", !canDownloadAdminGuide());
  const guideLang = new URLSearchParams(window.location.search).get("guide");
  const requestedGuide = guideLang === "en" || guideLang === "zh-CN";
  document.getElementById("guide-login")?.classList.toggle("is-hidden", !requestedGuide || !showAuthCard);
  if (requestedGuide && !appState.isDemo && showWorkspace && summary?.viewer) {
    const here = new URL(window.location.href);
    here.searchParams.delete("guide");
    window.history.replaceState(null, "", here);
    openGuides();
  }
  const members = appState.membersData?.members || [];
  const devices = appState.membersData?.devices || [];
  const nowMs = Date.now();

  // Handoff pending hint & Unbootstrapped First-Time 3-Step Guide on Auth Card
  document.getElementById("auth-handoff-notice")?.classList.toggle("is-hidden", !readStashedHandoff());
  const isUnbootstrappedAuth = showAuthCard && Boolean(appState.familyInfo?.needsBootstrap);
  document.getElementById("auth-bootstrap-guide")?.classList.toggle("is-hidden", !isUnbootstrappedAuth);
  const pendingKeys = showAuthCard && needsLoginKeys(appState.familyInfo);
  document.getElementById("auth-keys-pending")?.classList.toggle("is-hidden", !pendingKeys);
  if (showAuthCard && !appState.authTabUserPicked && typeof authTabSetter === "function") {
    authTabSetter(isUnbootstrappedAuth || pendingKeys ? "token" : "family");
  }

  // Synced timestamp pill
  const syncPill = document.getElementById("last-updated-pill");
  if (syncPill) {
    if (appState.lastSyncedAtMs > 0 && showWorkspace) {
      syncPill.textContent = t("lastUpdatedPrefix") + formatShortTime(appState.lastSyncedAtMs);
      syncPill.classList.remove("is-hidden");
    } else {
      syncPill.classList.add("is-hidden");
    }
  }

  document.body.classList.toggle("th-demo", appState.isDemo);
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
      modeText = appState.familyInfo?.needsBootstrap ? t("modeNeedBootstrapToken") : t("modeNeedAdminToken");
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
  if (vaultBadge) {
    clearChildren(vaultBadge);
    vaultBadge.className = vaultState.unlocked ? "pill pill--ok" : "pill pill--warn";
    vaultBadge.appendChild(el("span", vaultState.unlocked ? "status-dot status-dot--ok" : "status-dot status-dot--warn"));
    vaultBadge.appendChild(el("span", "", vaultState.unlocked ? t("vaultUnlocked") : t("vaultLocked")));
  }
  document.getElementById("btn-lock-vault")?.classList.toggle("is-hidden", !vaultState.unlocked);
  const canManageKeys = isAdmin && showWorkspace;
  const firstSetup = canManageKeys && summary?.v2KeysConfigured === false;
  document.getElementById("key-setup-guide")?.classList.toggle("is-hidden", !firstSetup);
  document.getElementById("btn-generate-passkey")?.classList.toggle("is-hidden", !showBootstrap);
  document.getElementById("btn-copy-portable-key")?.classList.toggle(
    "is-hidden",
    appState.isDemo || !showWorkspace || !vaultState.rawLoginSecret || !vaultState.familyId,
  );
  document.getElementById("btn-open-v2-keys")?.classList.toggle("is-hidden", !canManageKeys || firstSetup);

  const isSiteAdmin = !appState.isDemo && !showAuthCard && (appState.authMode === "admin_token" || summary?.authScope === "admin_token");
  const siteAdminBar = document.getElementById("site-admin-families-bar");
  siteAdminBar?.classList.toggle("is-hidden", !isSiteAdmin);
  if (isSiteAdmin) {
    renderSiteAdminFamiliesBar(familyId);
  }
  const setupPanel = document.getElementById("v2-keys-setup-panel");
  if (!canManageKeys || firstSetup) setupPanel?.classList.toggle("is-hidden", !firstSetup);
  const vaultLabel = document.getElementById("vault-passkey-label");
  if (vaultLabel) vaultLabel.textContent = t(firstSetup ? "originalKeyLabel" : "passkeyLabel");
  const familyField = document.getElementById("input-family-id");
  if (familyField && summary?.family?.familyId) familyField.value = summary.family.familyId;
  if (familyField) familyField.readOnly = Boolean(summary?.family?.familyId);
  document.getElementById("member-ecdh-bar")?.classList.toggle("is-hidden", !showWorkspace || !summary?.viewer?.accountBlindId);
  const regEcdhBtn = document.getElementById("btn-register-member-ecdh");
  if (regEcdhBtn) {
    regEcdhBtn.textContent = vaultState.memberEcdhPublicJwk ? t("memberEcdhRegistered") : t("btnRegisterMemberEcdh");
  }
  applyKeyringDrawerState();
  applyDashboardViewMode();

  document.getElementById("btn-clear-admin-token")?.classList.toggle(
    "is-hidden",
    appState.isDemo || (!readSessionAdminToken() && !vaultState.unlocked && !vaultState.ownerUnlocked),
  );

  document.getElementById("admin-auth-card")?.classList.toggle("is-hidden", !showAuthCard);
  document.getElementById("bootstrap-card")?.classList.toggle("is-hidden", !showBootstrap);
  document.getElementById("dashboard-workspace")?.classList.toggle("is-hidden", !showWorkspace);

  // Strict role segregation in DOM
  document.getElementById("owner-only-section")?.classList.toggle("is-hidden", !isAdmin);
  document.getElementById("owner-events-section")?.classList.toggle("is-hidden", !isAdmin);
  document.getElementById("owner-ops-section")?.classList.toggle("is-hidden", !isAdmin);
  document.getElementById("integrity-hashes-card")?.classList.toggle("is-hidden", !isAdmin);
  document.getElementById("owner-member-locked")?.classList.toggle("is-hidden", isAdmin || showAuthCard || showBootstrap);
  document.getElementById("admin-enroll-wrap")?.classList.toggle("is-hidden", !isAdmin);
  document.getElementById("admin-devices-wrap")?.classList.toggle("is-hidden", !isAdmin);
  document.getElementById("btn-toggle-add-member")?.classList.toggle("is-hidden", !isAdmin);
  document.getElementById("btn-batch-family-policy")?.classList.toggle("is-hidden", !isAdmin);
  document.getElementById("btn-jump-pool-calib")?.classList.toggle("is-hidden", !isAdmin);
  document.getElementById("th-quick-tune")?.classList.toggle("is-hidden", !isAdmin);
  document.getElementById("btn-toggle-voting-settings")?.classList.toggle("is-hidden", !isAdmin);

  const seatsPrivacyPill = document.getElementById("seats-privacy-pill");
  if (seatsPrivacyPill) seatsPrivacyPill.textContent = isAdmin ? t("seatsViewOwnerPill") : t("seatsViewMemberPill");
  const seatsFoot = document.getElementById("seats-foot-text");
  if (seatsFoot) seatsFoot.textContent = isAdmin ? t("seatsFootOwner") : t("seatsFootMember");

  // Seat Claim card shown to Family Key members who haven't claimed a seat yet
  const showSeatClaim =
    !appState.isDemo &&
    !isAdmin &&
    !appState.needsAdminAuth &&
    !appState.needsBootstrap &&
    appState.authMode === "family_key" &&
    !summary?.viewer?.accountBlindId;
  document.getElementById("seat-claim-card")?.classList.toggle("is-hidden", !showSeatClaim);

  // Decrypt member v2 profiles (nickname + emailMasked + permissions + custom tags)
  const memberNameMap = new Map();
  const memberProfileMap = new Map();
  for (const m of members) {
    const prof = await resolveMemberProfile(familyId, m.accountBlindId, m.e2eeProfileBlob, m.accessPolicy);
    memberProfileMap.set(m.accountBlindId, prof);
    memberNameMap.set(m.accountBlindId, prof.nickname || (t("blindPrefix") + shortHex(m.accountBlindId)));
  }
  lastMemberNameMap = memberNameMap;
  lastMemberProfileMap = memberProfileMap;

  // Anonymized label helper (Seat A / Seat B / ...)
  const anonIndexMap = new Map();
  members.forEach((m, idx) => {
    anonIndexMap.set(m.accountBlindId, t("anonSeatPrefix") + String.fromCharCode(65 + (idx % 26)));
  });

  // Populate Member Nickname <select id="grant-blind-id"> (replacing raw 64-hex input!)
  const grantSelect = document.getElementById("grant-blind-id");
  if (grantSelect) {
    const prevVal = grantSelect.value;
    clearChildren(grantSelect);
    const myBlind = summary?.viewer?.accountBlindId || "";
    const eligibleMembers = members.filter((m) => m.accessPolicy === "authorized" && (isAdmin || !myBlind || m.accountBlindId === myBlind));
    for (const m of eligibleMembers) {
      const opt = el("option", "", memberNameMap.get(m.accountBlindId) || shortHex(m.accountBlindId));
      opt.value = m.accountBlindId;
      grantSelect.appendChild(opt);
    }
    if (prevVal && Array.from(grantSelect.options).some((o) => o.value === prevVal)) {
      grantSelect.value = prevVal;
    } else if (myBlind && Array.from(grantSelect.options).some((o) => o.value === myBlind)) {
      grantSelect.value = myBlind;
    }
  }
  document.getElementById("grant-vault-locked-warn")?.classList.toggle("is-hidden", vaultState.unlocked);

  // Populate Events member filter
  const evFilterMember = document.getElementById("ev-filter-member");
  if (evFilterMember) {
    const prevVal = evFilterMember.value;
    clearChildren(evFilterMember);
    const allOpt = el("option", "", t("filterAllMembers"));
    allOpt.value = "";
    evFilterMember.appendChild(allOpt);
    for (const m of members) {
      const opt = el("option", "", memberNameMap.get(m.accountBlindId) || shortHex(m.accountBlindId));
      opt.value = m.accountBlindId;
      evFilterMember.appendChild(opt);
    }
    evFilterMember.value = prevVal;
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

  // Populate Voting Settings form
  const qModeSel = document.getElementById("voting-quorum-mode");
  const qTtlSel = document.getElementById("voting-ttl-minutes");
  if (qModeSel) qModeSel.value = appState.votingSettings?.votingQuorumMode || summary?.family?.votingQuorumMode || "all";
  if (qTtlSel) qTtlSel.value = String(appState.votingSettings?.votingTtlMinutes || summary?.family?.votingTtlMinutes || 30);

  // KPI ledger & rail live counters
  const recons = summary?.liveState?.reconciliation || [];
  const authMemberCount = members.filter((m) => m.accessPolicy === "authorized").length;
  const installedCount = members.filter((m) => m.accessPolicy === "authorized" && m.pluginInstalled).length;
  const missingAuthPluginCount = members.filter((m) => m.accessPolicy === "authorized" && !m.pluginInstalled).length;
  const pendingGrantCount = (appState.grants || []).filter((g) => g.status === "pending").length;

  const railSeats = document.getElementById("rail-seats-count");
  if (railSeats) railSeats.textContent = String(members.length);
  const railVotes = document.getElementById("rail-vote-count");
  if (railVotes) {
    railVotes.textContent = String(pendingGrantCount);
    railVotes.classList.toggle("is-hidden", pendingGrantCount === 0);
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
      kpiGrantsHint.textContent = t("kpiGrantsHintQuorumPrefix") + quorum + t("kpiGrantsHintQuorumSuffix");
    } else {
      kpiGrantsHint.textContent = t("kpiGrantsHint");
    }
  }

  const revPill = document.getElementById("policy-rev-pill");
  if (revPill) {
    revPill.textContent = t("policyRevPrefix") + (summary?.family?.policyRevision ?? 1);
    const activeSyncReceipt = appState.lastPolicySyncReceipt || summary?.policySyncReceipt || null;
    let receiptPill = document.getElementById("policy-sync-receipt-pill");
    if (activeSyncReceipt && activeSyncReceipt.totalActiveDevices != null && revPill.parentElement) {
      if (!receiptPill) {
        receiptPill = el("span", "pill pill--ok mono");
        receiptPill.id = "policy-sync-receipt-pill";
        revPill.parentElement.insertBefore(receiptPill, revPill.nextSibling);
      }
      receiptPill.textContent = formatPolicySyncReceipt(activeSyncReceipt, appState.locale);
      const allSynced = Number(activeSyncReceipt.syncedDevices || 0) >= Number(activeSyncReceipt.totalActiveDevices || 0);
      receiptPill.className = allSynced ? "pill pill--ok mono" : "pill pill--warn mono";
      receiptPill.classList.remove("is-hidden");
    } else if (receiptPill) {
      receiptPill.classList.add("is-hidden");
    }
  }

  const calibs = summary?.calibrations || [];
  const calibPill = document.getElementById("calibration-status-pill");
  if (calibPill) {
    const anyCalib = calibs.some((c) => c.calibrated);
    calibPill.textContent = anyCalib ? t("calibReadyPill") : t("calibPendingPill");
    calibPill.className = anyCalib ? "pill pill--ok" : "pill pill--muted";
  }

  // 1. Dual-Cycle 28-Segment Precision Tick-Bar Gauges (NO FAKE 100% GREEN BARS! U07)
  const gaugeHost = document.getElementById("bucket-gauges");
  const byBucket = getBucketMapFromSummary();
  if (!showWorkspace) TideConsole.clearComparison();
  if (showWorkspace && document.getElementById("th-meter")) {
    TideConsole.renderOverview({
      records: byBucket, locale: appState.locale, admin: isAdmin, members, recons,
      ledger: summary?.liveState?.liveLedger || [],
      calibs,
      name: (!appState.anonymizedShareView && appState.decryptedFamilyName) || t("brandTitle"),
      names: appState.anonymizedShareView ? anonIndexMap : memberNameMap,
      last: appState.lastSyncedAtMs, time: formatShortTime,
      daily: isAdmin ? (appState.trends?.dailySeries || []) : [],
    });
  }
  if (gaugeHost) {
    clearChildren(gaugeHost);
    for (const defaultId of CANONICAL_4_BUCKETS) {
      if (!byBucket.has(defaultId)) {
        byBucket.set(defaultId, { bucketId: defaultId, unsampled: true });
      }
    }

    // Gemini Fallback Tip (\`3p\` low <= 25% & \`gemini\` healthy >= 60%)
    const b3p5h = byBucket.get("3p-5h");
    const bGem5h = byBucket.get("gemini-5h");
    const showFallback =
      b3p5h && !b3p5h.unsampled && bGem5h && !bGem5h.unsampled &&
      Number(b3p5h.officialRemPpm ?? 1_000_000) <= 250_000 &&
      Number(bGem5h.officialRemPpm ?? 0) >= 600_000;
    document.getElementById("gemini-fallback-banner")?.classList.toggle("is-hidden", !showFallback);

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

      // Identify Binding Constraint bucket (lowest remaining % among sampled buckets in this group)
      let bindingBucketId = "";
      let lowestRem = 101;
      for (const bid of grp.ids) {
        const info = byBucket.get(bid);
        if (!info || info.unsampled) continue;
        const rp = (info.officialRemPpm ?? Math.max(0, 1_000_000 - (info.usedEstimatedPpm || 0))) / 10_000;
        if (rp < lowestRem) {
          lowestRem = rp;
          bindingBucketId = bid;
        }
      }

      const section = el("div", "pool-group");
      section.dataset.pool = grp.key;
      const head = el("div", "pool-group__head");
      const titles = el("div");
      titles.appendChild(el("h2", "pool-group__title", grp.title));
      titles.appendChild(el("p", "pool-group__sub", grp.sub));
      head.appendChild(titles);

      const grid = el("div", "chambers-grid");
      let worstUsed = -1;
      let worstTier = null;
      for (const bucketId of grp.ids) {
        const isBinding = grp.ids.length > 1 && bucketId === bindingBucketId && lowestRem < 100;
        const res = buildChamberCard(bucketId, byBucket.get(bucketId), nowMs, isBinding);
        grid.appendChild(res.chamber);
        if (!res.unsampled && res.usedPct > worstUsed) {
          worstUsed = res.usedPct;
          worstTier = res.tier;
        }
      }
      if (worstTier) {
        head.appendChild(
          makeDotPill(
            "pill--tier-" + worstTier.id,
            "status-dot--" + worstTier.id,
            appState.locale === "zh-CN" ? worstTier.zh : worstTier.en,
          ),
        );
      } else {
        head.appendChild(el("span", "pill pill--muted", t("unsampledBadge")));
      }
      section.appendChild(head);
      section.appendChild(grid);
      gaugeHost.appendChild(section);
    }
  }

  // Strictly Separate Paid AI Credits (Prompt Credits) Panel
  const pcPanel = document.getElementById("prompt-credits-panel");
  const pcDetail = document.getElementById("prompt-credits-detail");
  const pcPill = document.getElementById("prompt-credits-pill");
  const pc = summary?.liveState?.promptCredits || null;
  const anyHardLock = Array.from(byBucket.values()).some(
    (b) => !b.unsampled && b.officialRemPpm != null && b.officialRemPpm <= 10_000,
  );
  if (pcPanel && pcDetail && pcPill) {
    pcPanel.classList.toggle("credits-strip--alert", Boolean(pc?.unexpectedDrop));
    if (pc && pc.available != null) {
      pcDetail.textContent =
        t("promptCreditsRemPrefix") +
        pc.available +
        (pc.monthly != null ? " / " + pc.monthly : "") +
        " · AI Credit Overages = Never";
      if (pc.unexpectedDrop) {
        pcPill.textContent = t("promptCreditsDropAlert");
        pcPill.className = "pill pill--danger";
      } else if (anyHardLock) {
        pcPill.textContent = t("promptCreditsGuardActive");
        pcPill.className = "pill pill--tier-L5";
      } else {
        pcPill.textContent = t("promptCreditsGuardOk");
        pcPill.className = "pill pill--ok";
      }
    } else {
      pcDetail.textContent = t("promptCreditsStandby");
      pcPill.textContent = anyHardLock ? t("promptCreditsGuardActive") : t("promptCreditsGuardOk");
      pcPill.className = anyHardLock ? "pill pill--tier-L5" : "pill pill--ok";
    }
  }

  // Keep grant form reset readout synced
  const grantBucketSel = document.getElementById("grant-bucket-id");
  if (grantBucketSel) syncGrantResetFieldFromBucket(grantBucketSel.value || "3p-5h");

  // 2. Anti-carpool drift banner, usage-linked unmonitored analysis & stacked optical calibration rulers
  const analysis = summary?.liveState?.unmonitoredAnalysis || appState.membersData?.unmonitoredAnalysis || null;
  const formatSeatWithMask = (blindId) => {
    if (appState.anonymizedShareView) {
      return anonIndexMap.get(blindId) || shortHex(blindId);
    }
    const nm = memberNameMap.get(blindId) || shortHex(blindId);
    const prof = memberProfileMap.get(blindId);
    return prof?.emailMasked ? nm + " (" + prof.emailMasked + ")" : nm;
  };
  const viewerBlindId = summary?.viewer?.accountBlindId || "";
  const hasAlertRecon =
    showWorkspace &&
    (recons.some((r) => r.status === "alert_unattributed" || r.status === "alert_ghost_drop") ||
      analysis?.analysisSeverity === "critical_unattributed" ||
      analysis?.analysisSeverity === "critical_violation");
  document.getElementById("drift-banner")?.classList.toggle("is-hidden", !hasAlertRecon);
  const driftDetailEl = document.getElementById("drift-banner-detail");
  if (driftDetailEl) {
    const notInstIds = analysis?.authorizedNotInstalledBlindIds || [];
    if (hasAlertRecon && isAdmin && notInstIds.length > 0) {
      driftDetailEl.textContent =
        t("reconActiveUnmonitoredDesc") + notInstIds.map(formatSeatWithMask).join(" / ");
    } else if (hasAlertRecon && !isAdmin) {
      driftDetailEl.textContent =
        viewerBlindId && notInstIds.includes(viewerBlindId)
          ? t("verifPendingSelfNotice")
          : t("verifPendingNeutralNote");
    } else {
      driftDetailEl.textContent = t("driftDesc");
    }
  }

  const reconAnalysisHost = document.getElementById("recon-analysis-banner");
  if (reconAnalysisHost) {
    clearChildren(reconAnalysisHost);
    if (analysis && analysis.analysisSeverity && analysis.analysisSeverity !== "ok") {
      const sev = analysis.analysisSeverity;
      const notInstIds = analysis.authorizedNotInstalledBlindIds || [];
      const offSuspectIds = analysis.authorizedOfflineOrSuspectBlindIds || [];
      const restViolIds = analysis.restrictedViolationBlindIds || [];
      const viewerInGap =
        Boolean(viewerBlindId) &&
        (notInstIds.includes(viewerBlindId) || offSuspectIds.includes(viewerBlindId));

      if (!isAdmin && restViolIds.length === 0) {
        // Avoid public family-wide shaming for unsynced/offline devices: notify gap owner or show neutral provisional notice
        const strip = el("div", "recon-analysis-strip recon-analysis-strip--info");
        strip.appendChild(makeIconSvg("alert", "icon icon--muted"));
        const body = el("div", "stack-list");
        body.appendChild(el("div", "", viewerInGap ? t("verifPendingSelfNotice") : t("verifPendingNeutralNote")));
        strip.appendChild(body);
        reconAnalysisHost.appendChild(strip);
      } else {
        const stripCls =
          sev === "info_pending_install"
            ? "recon-analysis-strip recon-analysis-strip--info"
            : sev === "warn_unattributed"
              ? "recon-analysis-strip recon-analysis-strip--warn"
              : "recon-analysis-strip recon-analysis-strip--danger";
        const strip = el("div", stripCls);
        strip.appendChild(makeIconSvg("alert", sev === "info_pending_install" ? "icon icon--muted" : "icon icon--warn"));
        const body = el("div", "stack-list");
        body.appendChild(
          el(
            "strong",
            "",
            sev === "info_pending_install" ? t("reconPendingInstallTitle") : t("reconActiveUnmonitoredTitle"),
          ),
        );
        if (isAdmin) {
          const notInst = notInstIds.map(formatSeatWithMask);
          if (notInst.length > 0) {
            const line = el("div");
            line.appendChild(
              document.createTextNode(
                sev === "info_pending_install" ? t("reconPendingInstallDesc") + " " : t("reconActiveUnmonitoredDesc"),
              ),
            );
            line.appendChild(el("strong", "privacy-sensitive", notInst.join(" / ")));
            body.appendChild(line);
          }
          const offSuspect = offSuspectIds.map(formatSeatWithMask);
          if (offSuspect.length > 0 && sev !== "info_pending_install") {
            const line = el("div");
            line.appendChild(document.createTextNode(t("reconOfflineSuspectPrefix")));
            line.appendChild(el("strong", "privacy-sensitive", offSuspect.join(" / ")));
            body.appendChild(line);
          }
        } else if (viewerInGap) {
          body.appendChild(el("div", "", t("verifPendingSelfNotice")));
        }
        const restViol = restViolIds.map(formatSeatWithMask);
        if (restViol.length > 0) {
          const line = el("div");
          line.appendChild(document.createTextNode(t("reconRestrictedViolationPrefix")));
          line.appendChild(el("strong", "privacy-sensitive", restViol.join(" / ")));
          body.appendChild(line);
        }
        strip.appendChild(body);
        reconAnalysisHost.appendChild(strip);
      }
    }
  }

  // 2b. Public Fair Violation & Anti-Tamper Integrity Feed (visible to ALL family members & admin)
  renderViolationsFeed(memberNameMap, memberProfileMap);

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
    const suspectNames = suspectPool.map((m) =>
      appState.anonymizedShareView
        ? (anonIndexMap.get(m.accountBlindId) || shortHex(m.accountBlindId))
        : (memberNameMap.get(m.accountBlindId) || shortHex(m.accountBlindId)),
    );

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
        const hdrBadges = el("div", "btn-row");
        const calibEntry = getNormalizedCalibrationsList().find((c) => c.bucketId === r.bucketId);
        const pvEntry = getPoolVerificationByBucket().get(r.bucketId) || null;
        if (calibEntry) {
          const calMode = r.calibrationMode || pvEntry?.calibrationMode || calibEntry.calibrationMode || (calibEntry.manualOverride ? "manual_override" : calibEntry.calibrated ? "solo_verified" : "provisional_default");
          const calBadge = formatCalibrationModeBadge(calMode);
          hdrBadges.appendChild(
            el(
              "span",
              "pill " + calBadge.pillCls + " mono",
              (isAdmin ? t("reconBaselineBadgePrefix") + formatUsdFromMicro(calibEntry.medianFullPoolMicroUsd) + " · " : "") + calBadge.text,
            ),
          );
        }
        const verifState = r.verificationState || pvEntry?.state || null;
        if (verifState) {
          const vb = formatVerificationStateBadge(verifState);
          hdrBadges.appendChild(makeDotPill(vb.pillCls, vb.dotCls, vb.text));
        }
        const badgeCls = isAlert ? "pill--danger" : isMinor ? "pill--warn" : "pill--ok";
        const dotCls = isAlert ? "status-dot--L4" : isMinor ? "status-dot--L3" : "status-dot--L1";
        const badgeTxt = isGhost
          ? t("reconGhostPill")
          : isAlert
            ? Number(r.unattributedGapPct || 0).toFixed(1) + "% · " + t("reconAlertPill")
            : isMinor
              ? Number(r.unattributedGapPct || 0).toFixed(1) + "% · " + t("reconWarnPill")
              : "0.0% · " + t("reconOkPill");
        hdrBadges.appendChild(makeDotPill(badgeCls, dotCls, badgeTxt));
        hdr.appendChild(hdrBadges);
        card.appendChild(hdr);

        const segments = [];
        const bucketLive = liveLedger.filter((l) => l.bucketId === r.bucketId && (l.usedEstimatedPpm || 0) > 0);
        bucketLive.forEach((l, idx) => {
          const lbl = appState.anonymizedShareView
            ? (anonIndexMap.get(l.accountBlindId) || (t("anonSeatPrefix") + String.fromCharCode(65 + idx)))
            : (memberNameMap.get(l.accountBlindId) || shortHex(l.accountBlindId));
          segments.push({
            label: lbl,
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
        for (const tk of ["0%", "20%", "40%", "60%", "80%", "100%"]) ticks.appendChild(el("span", "", tk));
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
            item.appendChild(el("span", seg.isGap ? "" : "privacy-sensitive", seg.label));
            item.appendChild(el("span", "mono", seg.pct.toFixed(1) + "%"));
            legend.appendChild(item);
          }
          card.appendChild(legend);
        }

        if (isAdmin && (pvEntry || r.officialSampleAtMs != null || r.coveredDeviceCount != null)) {
          const covCnt = r.coveredDeviceCount ?? pvEntry?.coveredDeviceCount ?? 0;
          const expCnt = r.expectedDeviceCount ?? pvEntry?.expectedDeviceCount ?? 0;
          const offTs = r.officialSampleAtMs ?? pvEntry?.officialSampleAtMs ?? null;
          const upTs = r.lastUploadAtMs ?? pvEntry?.lastUploadAtMs ?? null;
          const verTs = r.verifiedThroughAtMs ?? pvEntry?.verifiedThroughAtMs ?? null;
          const verifMeta = el("div", "pool-verif-meta mono");
          const vr1 = el("div", "pool-verif-row");
          vr1.appendChild(el("span", "", t("verifDevicesLabel") + covCnt + "/" + expCnt));
          vr1.appendChild(el("span", "", t("verifOfficialSampleLabel") + (offTs ? formatLocalDateTime(offTs) : "-")));
          const vr2 = el("div", "pool-verif-row");
          vr2.appendChild(el("span", "", t("verifLastUploadLabel") + (upTs ? formatLocalDateTime(upTs) : "-")));
          vr2.appendChild(el("span", "", t("verifThroughLabel") + (verTs ? formatLocalDateTime(verTs) : "-")));
          verifMeta.append(vr1, vr2);
          card.appendChild(verifMeta);
        }

        if (isAlert && isAdmin && suspectNames.length > 0) {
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

  // 3. Active 180s Cooperative Leases & Slot Queue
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
        const pct = Math.max(0, Math.min(100, (remSec / LEASE_TOTAL_SEC) * 100));
        card.setAttribute("data-lease-expires-ms", String(expMs));

        const clockRow = el("div", "lease-clock-row");
        const clockSpan = el("span", "lease-clock mono", pad2(Math.floor(remSec / 60)) + ":" + pad2(remSec % 60));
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
  renderSlotQueue();

  // 4. Enrollment Panel & v0.8.2 Policy Controls (Admin Only)
  if (isAdmin) {
    renderEnrollmentPanel(familyId, memberNameMap);
    ensureV082PolicyFormControls();
  }

  // 5. Democratic Majority-Vote Grants (\`U08\` + \`B-23\`)
  const grantsHost = document.getElementById("grants-list");
  if (grantsHost) {
    clearChildren(grantsHost);
    const myBlind = summary?.viewer?.accountBlindId || "";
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
              : g.status === "withdrawn"
                ? t("grantStatusWithdrawn")
                : g.status === "expired"
                  ? t("grantStatusExpired")
                  : t("grantStatusPending");
        const statusCls =
          g.status === "approved"
            ? "pill--ok"
            : g.status === "pending"
              ? "pill--accent"
              : g.status === "withdrawn"
                ? "pill--muted"
                : "pill--danger";
        head.appendChild(el("span", "pill " + statusCls, statusLabel));
        card.appendChild(head);

        // Target pool + current remaining % + extra grant %
        const targetBar = el("div", "vote-card__target");
        const bRow = byBucket.get(g.bucketId);
        const remPpm =
          g.bucketOfficialRemainingPpm != null
            ? g.bucketOfficialRemainingPpm
            : (bRow && !bRow.unsampled ? bRow.officialRemPpm : null);
        const leftTxt =
          formatBucketFullLabel(g.bucketId) +
          (remPpm != null ? " · " + t("grantPoolRemPrefix") + Math.round(remPpm / 10_000) + "%" : "");
        targetBar.appendChild(el("span", "", leftTxt));
        targetBar.appendChild(el("span", "vote-card__delta mono", "+" + formatPctFromPpm(g.extraPpm)));
        card.appendChild(targetBar);
        const usage = (summary?.liveState?.liveLedger || []).find(row => row.accountBlindId === (g.requesterAccountBlindId || g.accountBlindId) &&
          row.bucketId === g.bucketId && row.windowResetAtMs === g.windowResetAtMs && row.officialRemPpm != null);
        if (usage?.effectiveCeilingPpm > 0) {
          const personal = Math.floor(usage.usedEstimatedPpm * 1000 / usage.effectiveCeilingPpm) / 10;
          card.appendChild(el("div", "meta-note mono", (appState.locale === "zh-CN" ? "申请人个人已用（估算） " : "Requester usage (est.) ") + personal +
            "% · " + formatPctFromPpm(usage.usedEstimatedPpm) + " / " + formatPctFromPpm(usage.effectiveCeilingPpm)));
        }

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
        if (noteDisplay) card.appendChild(el("div", "vote-reason", noteDisplay));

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
              ")" +
              (g.quorumMode ? " · " + t("grantQuorumPrefix") + g.quorumMode : ""),
          ),
        );
        const rightMeta = el("div", "btn-row");
        if (g.windowResetAtMs) {
          const rstSpan = el("span", "mono", t("grantWindowResetPrefix") + formatResetWallClock(g.windowResetAtMs, nowMs));
          rstSpan.setAttribute("data-bucket-reset-ms", String(g.windowResetAtMs));
          rightMeta.appendChild(rstSpan);
        }
        if (g.status === "pending" && g.expiresAtMs) {
          const expSpan = el("span", "mono", t("grantExpiresPrefix") + formatDurationShort(Math.max(0, g.expiresAtMs - nowMs)));
          expSpan.setAttribute("data-vote-expires-ms", String(g.expiresAtMs));
          rightMeta.appendChild(expSpan);
        }
        meta.appendChild(rightMeta);
        card.appendChild(meta);

        if (g.status === "pending") {
          const actions = el("div", "btn-row btn-row--end");
          const isRequester = Boolean(myBlind && (g.accountBlindId === myBlind || g.requesterAccountBlindId === myBlind));
          if (isRequester || isAdmin) {
            const wdBtn = el("button", "btn btn--ghost btn--sm", t("btnVoteWithdraw"));
            wdBtn.type = "button";
            wdBtn.addEventListener("click", () => handleGrantWithdraw(g.grantId));
            actions.appendChild(wdBtn);
          }
          if (isAdmin && !/-(weekly|7d)$/i.test(g.bucketId)) {
            const dirBtn = el("button", "btn btn--secondary btn--sm", t("btnAdminDirectApprove"));
            dirBtn.type = "button";
            dirBtn.addEventListener("click", () =>
              openConfirmModal({
                title: t("modalDirectApproveTitle"),
                desc: t("modalDirectApproveDesc"),
                onConfirm: () => handleAdminDecideGrant(g.grantId, "approved"),
              }),
            );
            actions.appendChild(dirBtn);
          }

          if (g.myVote === "approve" || g.myVote === "reject") {
            actions.appendChild(
              el(
                "span",
                g.myVote === "approve" ? "pill pill--ok" : "pill pill--danger",
                g.myVote === "approve" ? t("grantMyVoteApprove") : t("grantMyVoteReject"),
              ),
            );
          } else {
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
          }
          card.appendChild(actions);
        }
        grantsHost.appendChild(card);
      }
    }
  }

  // 6. 6-Seat Family Authority & Plugin Matrix (with Click-to-Expand Member Drill-Down & Quick Controls)
  const tbody = document.getElementById("members-tbody");
  if (tbody) {
    clearChildren(tbody);
    const liveLedger = summary?.liveState?.liveLedger || [];
    const colCount = isAdmin ? 6 : 5;
    for (const m of members) {
      const isExpanded = appState.expandedMemberBlindId === m.accountBlindId;
      const tr = el("tr", "seat-row-expandable" + (isExpanded ? " is-expanded" : ""));
      const displayName = memberNameMap.get(m.accountBlindId) || shortHex(m.accountBlindId);
      const prof = memberProfileMap.get(m.accountBlindId) || normalizeMemberProfile(null, m.accessPolicy);
      const seatStatus = m.status || "active";

      const tdWho = el("td");
      tdWho.setAttribute("data-label", t("thMember"));
      const userBox = el("div", "seat-user");
      const expBtn = el("button", "seat-expand-btn");
      expBtn.type = "button";
      expBtn.setAttribute("aria-expanded", isExpanded ? "true" : "false");
      expBtn.setAttribute("aria-label", t("memberDetailExpandAria") + " · " + displayName);
      const chevSvg = svgEl("svg", { class: "icon-sm", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" });
      chevSvg.appendChild(svgEl("polyline", { points: "9 18 15 12 9 6" }));
      expBtn.appendChild(chevSvg);
      expBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        void handleToggleMemberDetail(m.accountBlindId);
      });
      userBox.appendChild(expBtn);
      userBox.appendChild(el("span", "monogram", monogramChar(displayName)));
      const nameCol = el("div");
      nameCol.appendChild(el("span", "seat-user__name privacy-sensitive", displayName));
      if (prof.emailMasked) {
        nameCol.appendChild(el("span", "seat-user__email mono privacy-sensitive", prof.emailMasked));
      }
      nameCol.appendChild(el("span", "seat-user__hash mono", shortHex(m.accountBlindId)));
      userBox.appendChild(nameCol);
      tdWho.appendChild(userBox);
      tdWho.addEventListener("click", () => void handleToggleMemberDetail(m.accountBlindId));
      tr.appendChild(tdWho);

      const tdRole = el("td");
      tdRole.setAttribute("data-label", t("thRolePolicy"));
      const roleWrap = el("div", "btn-row");
      const isRestrictedAdmin = m.role === "admin" && m.accessPolicy === "restricted";
      const roleText = isRestrictedAdmin
        ? t("roleRestrictedAdmin")
        : m.role === "admin"
          ? t("roleAdmin")
          : t("roleMember");
      const rolePillCls = isRestrictedAdmin
        ? "pill--warn"
        : m.role === "admin"
          ? "pill--accent"
          : "pill--muted";
      roleWrap.appendChild(el("span", "pill " + rolePillCls, roleText));
      if (seatStatus === "paused") roleWrap.appendChild(el("span", "pill pill--warn", t("statusBadgePaused")));
      else if (seatStatus === "expired") roleWrap.appendChild(el("span", "pill pill--danger", t("statusBadgeExpired")));
      tdRole.appendChild(roleWrap);

      // Explicit Yes/No structured shared permissions badges
      const permGrid = el("div", "perm-grid");
      const permDefs = [
        ["antigravity", t("permShortAntigravity"), m.accessPolicy === "authorized", true],
        ["googleOne", t("permShortGoogleOne"), Boolean(prof.permissions.googleOne), false],
        ["youtubePremium", t("permShortYoutubePremium"), Boolean(prof.permissions.youtubePremium), false],
        ["geminiPro", t("permShortGeminiPro"), Boolean(prof.permissions.geminiPro), false],
        ["playFamily", t("permShortPlayFamily"), Boolean(prof.permissions.playFamily), false],
      ];
      for (const [, lbl, granted, isCore] of permDefs) {
        const badgeCls = granted
          ? "perm-badge perm-badge--yes"
          : isCore
            ? "perm-badge perm-badge--no-strong"
            : "perm-badge perm-badge--no";
        const badge = el("span", badgeCls);
        badge.appendChild(makeIconSvg(granted ? "check" : "x", "icon-sm"));
        badge.appendChild(el("span", "", lbl + ": " + (granted ? t("permYes") : t("permNo"))));
        permGrid.appendChild(badge);
      }
      tdRole.appendChild(permGrid);

      if (prof.tags && prof.tags.length > 0) {
        const tagRow = el("div", "perm-grid");
        prof.tags.forEach((tg, idx) => {
          tagRow.appendChild(el("span", "tag-chip tag-chip--" + (idx % 4), tg));
        });
        tdRole.appendChild(tagRow);
      }
      tr.appendChild(tdRole);

      const tdPlugin = el("td");
      tdPlugin.setAttribute("data-label", t("thPluginInstalled"));
      const plugCol = buildPluginStatus(m);
      tdPlugin.appendChild(plugCol);
      tr.appendChild(tdPlugin);

      const tdPol = el("td");
      tdPol.setAttribute("data-label", t("thFloorBurst"));
      if (m.accessPolicy === "restricted") {
        tdPol.appendChild(el("span", "meta-note", t("restrictedGuardText")));
      } else if (m.policies && m.policies.length > 0) {
        const p3p = m.policies.find((x) => x.bucketId === "3p-5h") || m.policies[0];
        const p3pW = m.policies.find((x) => x.bucketId === "3p-weekly");
        const pGem = m.policies.find((x) => x.bucketId === "gemini-5h");
        const pGemW = m.policies.find((x) => x.bucketId === "gemini-weekly");
        const pm = el("div", "policy-matrix mono");
        const addPolRow = (tagTxt, rowObj, isPrimary) => {
          if (!rowObj) return;
          const r = el("div", isPrimary ? "policy-matrix__row policy-matrix__row--main" : "policy-matrix__row");
          r.appendChild(el("span", "policy-matrix__k", tagTxt));
          const allocTxt = formatSeatSharePct(rowObj.allocatedPpm);
          const burstPpm = Math.max(Number(rowObj.allocatedPpm || 0), Number(rowObj.burstMaxPpm ?? 350_000));
          const freezePct = Math.round(Number(rowObj.elasticFreezeFloorPpm ?? 600_000) / 10_000);
          const tailPpm = Math.max(burstPpm, Number(rowObj.tailBurstMaxPpm ?? 400_000));
          const tailMins =
            rowObj.tailWindowMinutes != null
              ? Number(rowObj.tailWindowMinutes)
              : defaultBucketTailWindowMinutes(rowObj.bucketId);
          let summaryTxt = allocTxt;
          if (rowObj.allocationMode === "fixed") {
            summaryTxt += " [" + t("policyTagFixed") + "]";
          } else if (rowObj.allocationMode === "excluded") {
            summaryTxt = "0% [" + t("policyTagExcluded") + "]";
          }
          if (burstPpm > Number(rowObj.allocatedPpm || 0) && rowObj.allocationMode !== "excluded") {
            summaryTxt += " → " + formatPctFromPpm(burstPpm) + " (≥" + freezePct + "%)";
          }
          if (tailMins > 0 && tailPpm > burstPpm && rowObj.allocationMode !== "excluded") {
            summaryTxt += t("tailLabelShort") + formatPctFromPpm(tailPpm);
          }
          if (rowObj.pendingAllocatedPpm != null && Number(rowObj.pendingEffectiveAfterResetMs || 0) > Date.now()) {
            summaryTxt += " · " + t("policyTagNextWindowPrefix") + formatSeatSharePct(rowObj.pendingAllocatedPpm);
          }
          r.appendChild(el("span", "policy-matrix__v", summaryTxt));
          pm.appendChild(r);
        };
        addPolRow(formatBucketShortLabel(p3p.bucketId), p3p, true);
        if (pGem && pGem !== p3p) addPolRow(formatBucketShortLabel(pGem.bucketId), pGem, false);
        if (p3pW) addPolRow(formatBucketShortLabel("3p-weekly"), p3pW, false);
        if (pGemW) addPolRow(formatBucketShortLabel("gemini-weekly"), pGemW, false);
        tdPol.appendChild(pm);
      } else {
        tdPol.textContent = t("defaultFloorBurstText");
      }
      tr.appendChild(tdPol);

      const tdUsage = el("td");
      tdUsage.setAttribute("data-label", t("thTodayUsage"));
      const memberLiveRows = liveLedger.filter((l) => l.accountBlindId === m.accountBlindId);
      let maxUsedPpm = 0;
      let peakBucketId = "";
      for (const lr of memberLiveRows) {
        const v = lr.effectiveCeilingPpm > 0 ? Math.floor(lr.usedEstimatedPpm * 1000000 / lr.effectiveCeilingPpm) : 0;
        if (v >= maxUsedPpm) {
          maxUsedPpm = v;
          peakBucketId = lr.bucketId || "";
        }
      }
      const usedPct = Math.min(
        100,
        memberLiveRows.length ? maxUsedPpm / 10_000 : Number(m.liveWindowUsedPct || 0),
      );
      const tier = classifyQuotaAlertTier(usedPct);
      const usageWrap = el("div", "usage-cell");
      usageWrap.appendChild(
        makeDotPill(
          "pill--tier-" + tier.id,
          "status-dot--" + tier.id,
          usedPct.toFixed(1) + "% · " + (appState.locale === "zh-CN" ? tier.zh : tier.en),
        ),
      );
      if (peakBucketId) {
        usageWrap.appendChild(el("span", "bucket-origin-tag mono", t("detailBucketPeakPrefix") + formatBucketShortLabel(peakBucketId)));
      }
      const barWrap = el("div", "usage-cell__bar");
      barWrap.appendChild(renderProgressBarSvg(usedPct, tier.colorHex, 120, 6));
      usageWrap.appendChild(barWrap);
      tdUsage.appendChild(usageWrap);
      tdUsage.addEventListener("click", () => void handleToggleMemberDetail(m.accountBlindId));
      tr.appendChild(tdUsage);

      if (isAdmin) {
        const tdAct = el("td");
        tdAct.setAttribute("data-label", t("thQuickTune"));
        const btnRow = el("div", "btn-row");

        const editBtn = el("button", "btn btn--secondary btn--sm", t("btnEditMember"));
        editBtn.type = "button";
        editBtn.addEventListener("click", () => openMemberEditDrawer(m, displayName));
        btnRow.appendChild(editBtn);

        const pauseBtn = el("button", "btn btn--ghost btn--sm", seatStatus === "paused" ? t("btnResumeMember") : t("btnPauseMember"));
        pauseBtn.type = "button";
        pauseBtn.addEventListener("click", () => handlePauseResumeMember(m.accountBlindId, seatStatus === "paused" ? "active" : "paused"));
        btnRow.appendChild(pauseBtn);

        if (m.accessPolicy !== "restricted") {
          const restBtn = el("button", "btn btn--ghost btn--sm", t("btnRestrictZero"));
          restBtn.type = "button";
          restBtn.addEventListener("click", () =>
            openConfirmModal({
              title: t("modalRestrictTitle") + " · " + displayName,
              desc: t("modalRestrictDesc"),
              danger: true,
              onConfirm: () => handleRestrictMember(m.accountBlindId),
            }),
          );
          btnRow.appendChild(restBtn);
        }

        const pinBtn = el("button", "btn btn--ghost btn--sm", t("btnSetPin"));
        pinBtn.type = "button";
        pinBtn.addEventListener("click", () => openPinModal(m.accountBlindId, displayName));
        btnRow.appendChild(pinBtn);

        const rmBtn = el("button", "btn btn--danger btn--sm", t("btnRemoveSeat"));
        rmBtn.type = "button";
        rmBtn.addEventListener("click", () => openRemoveSeatCooldownModal(m.accountBlindId, displayName));
        btnRow.appendChild(rmBtn);

        tdAct.appendChild(btnRow);
        tr.appendChild(tdAct);
      }
      tbody.appendChild(tr);

      if (isExpanded) {
        const detailRow = await buildMemberDetailRow(m, isAdmin, familyId, memberNameMap, colCount);
        tbody.appendChild(detailRow);
      }
    }
  }

  // Devices tray (Admin only — Owner, Last Seen, Bind/Unbind Extra Seat, Revoke Modal)
  const devicesHost = document.getElementById("devices-list");
  if (devicesHost && isAdmin) {
    clearChildren(devicesHost);
    if (devices.length === 0) {
      devicesHost.appendChild(el("div", "empty-hint", t("devicesEmpty")));
    } else {
      for (const d of devices) {
        const isRetired = Boolean(d.retiredAtMs && Number(d.retiredAtMs) > 0) || d.status === "retired";
        const chip = el("div", isRetired ? "device-chip device-chip--retired" : "device-chip");
        let label = t("devicePrefix") + d.deviceId.slice(0, 8);
        if (vaultState.unlocked && vaultState.familyId === familyId && d.e2eeDeviceLabel) {
          const decDev = await decryptE2eeObject(
            vaultState.kE2ee,
            AAD_BUILDERS.deviceLabel(familyId, d.deviceId),
            d.e2eeDeviceLabel,
          );
          if (decDev && decDev.label) label = decDev.label;
        }
        chip.appendChild(el("strong", "privacy-sensitive", label));
        chip.appendChild(
          makeDotPill(
            isRetired ? "pill--muted" : d.status === "active" ? "pill--ok" : "pill--danger",
            isRetired ? "status-dot--muted" : d.status === "active" ? "status-dot--ok" : "status-dot--danger",
            isRetired ? t("deviceStatusRetired") : d.status === "active" ? t("deviceStatusActive") : t("deviceStatusRevoked"),
          ),
        );
        if (d.integrityStatus || d.clientVersion) {
          chip.appendChild(buildIntegrityPill(d.integrityStatus || "unknown", d.clientVersion || null));
          if (d.lastIntegrityAtMs) chip.appendChild(el("span", "meta-note mono", t("integrityTime") + formatLocalDateTime(d.lastIntegrityAtMs)));
        }
        const boundIds = Array.from(
          new Set([...(d.boundAccountBlindIds || []), ...(d.boundAccountBlindId ? [d.boundAccountBlindId] : [])]),
        );
        if (boundIds.length > 0) {
          const boundNames = boundIds.map((id) => memberNameMap.get(id) || shortHex(id));
          chip.appendChild(el("span", "meta-note privacy-sensitive", t("deviceOwnerPrefix") + boundNames.join(", ")));
        }
        if (d.lastFlushedAtMs) {
          const ls = el("span", "meta-note mono", t("deviceLastSeenPrefix") + formatLocalDateTime(d.lastFlushedAtMs));
          ls.setAttribute("title", new Date(d.lastFlushedAtMs).toISOString());
          chip.appendChild(ls);
        }
        if (d.status === "active" && !isRetired) {
          const zh = appState.locale === "zh-CN";
          const seen = d.lastSeenMs || d.lastFlushedAtMs;
          const age = seen ? Math.max(0, Math.floor(((appState.summary?.serverTimeMs || Date.now()) - seen) / 60000)) : null;
          chip.appendChild(el("span", "meta-note", age === null ? (zh ? "暂无设备回执" : "No receipt") :
            (zh ? "最近回执 " : "Last receipt ") + age + (zh ? " 分钟前" : " min ago") + (age > 15 ? (zh ? " · 数据可能过期" : " · possibly stale") : "")));
          if (!appState.isDemo && boundIds.length) {
            const refresh = el("button", "btn btn--ghost btn--sm", zh ? "请求更新" : "Request refresh");
            refresh.type = "button";
            const statusPill = el("span", "device-refresh-status meta-note mono is-hidden");
            attachDeviceRefresh(refresh, familyId, d.deviceId, statusPill);
            chip.appendChild(refresh);
            chip.appendChild(statusPill);
          }
          const bindBtn = el("button", "btn btn--ghost btn--sm", t("deviceBindSeatBtn"));
          bindBtn.type = "button";
          bindBtn.addEventListener("click", () => openBindDeviceModal(d.deviceId, boundIds));
          chip.appendChild(bindBtn);

          if (boundIds.length > 1) {
            const extraId = boundIds[boundIds.length - 1];
            const unbindBtn = el("button", "btn btn--ghost btn--sm", t("deviceUnbindBtn"));
            unbindBtn.type = "button";
            unbindBtn.addEventListener("click", () => handleDeviceAction(d.deviceId, "unbind_account", extraId));
            chip.appendChild(unbindBtn);
          }

          const retireBtn = el("button", "btn btn--ghost btn--sm", t("btnRetireDevice"));
          retireBtn.type = "button";
          retireBtn.addEventListener("click", () =>
            openConfirmModal({
              title: t("modalRetireDeviceTitle") + " · " + label,
              desc: t("modalRetireDeviceDesc"),
              danger: false,
              confirmLabel: t("btnRetireDevice"),
              onConfirm: () => handleDeviceAction(d.deviceId, "retire"),
            }),
          );
          chip.appendChild(retireBtn);

          const revBtn = el("button", "btn btn--danger btn--sm", t("deviceRevokeBtn"));
          revBtn.type = "button";
          revBtn.addEventListener("click", () =>
            openConfirmModal({
              title: t("modalRevokeDeviceTitle") + " · " + label,
              desc: t("modalRevokeDeviceDesc"),
              danger: true,
              onConfirm: () => handleDeviceAction(d.deviceId, "revoke"),
            }),
          );
          chip.appendChild(revBtn);
        }
        devicesHost.appendChild(chip);
      }
    }
  }

  // 7. Standalone 6-Person E2EE Group Chat
  await renderChatSection(familyId, memberNameMap);

  // 8. E2EE Family Lifecycle Ledger, Covenant & Soft-Diplomacy Toolkit
  renderGovernanceModule(isAdmin, memberNameMap);

  // 9. Zero-PII External Notifications & Browser DND
  renderNotificationsModule(isAdmin);

  // 10. Owner-Only Insights (Trends, Multi-Device Aggregated Models, Cursor Events, Price Catalog, Audit Log)
  if (isAdmin) {
    renderTrendsSvgChart();
    await renderOwnerModelBreakdown(familyId, memberNameMap);
    await renderEventsTable(familyId, memberNameMap);
    renderOwnerOpsPanels(memberNameMap);
  }
}

function roomNeedsRekey(roomObj) {
  if (!roomObj || roomObj.isDefaultFamilyRoom) return false;
  if (roomObj.needsRekey === true) return true;
  if (Array.isArray(roomObj.roomKeyWraps) && Number(roomObj.keyVersion || 1) > 1) {
    return !roomObj.roomKeyWraps.some((w) => Number(w.keyVersion) === Number(roomObj.keyVersion));
  }
  return false;
}

const SEMVER_BASIC_RE = /^v?(0|[1-9][0-9]{0,5})[.](0|[1-9][0-9]{0,5})[.](0|[1-9][0-9]{0,5})(?:[-+][0-9A-Za-z.-]+)?$/;

export function compareSemverBasic(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return null;
  const ma = a.trim().match(SEMVER_BASIC_RE);
  const mb = b.trim().match(SEMVER_BASIC_RE);
  if (!ma || !mb) return null;
  for (let i = 1; i <= 3; i++) {
    const na = Number(ma[i]);
    const nb = Number(mb[i]);
    if (na !== nb) return na > nb ? 1 : -1;
  }
  return 0;
}

export function isSemverLessThan(a, b) {
  const cmp = compareSemverBasic(a, b);
  return cmp !== null && cmp < 0;
}

export function aggregateCadenceSeries(rows, mode = "7d") {
  const list = Array.isArray(rows) ? rows : [];
  if (list.length === 0) return [];
  const poolGroupOf = (bucketId) =>
    bucketId ? String(bucketId).toLowerCase().replace(/-(?:5h|weekly|7d)$/i, "") : "";
  const dedupeTwins = (items, keyOf) => {
    const byTwin = new Map();
    for (const r of items) {
      const k = keyOf(r);
      const pg = poolGroupOf(r?.bucketId);
      const twinKey = pg ? k + "|" + pg : k + "|row:" + byTwin.size;
      const prev = byTwin.get(twinKey);
      const steps = Math.max(0, Number(r?.stepsCount || 0));
      const tokens = Math.max(0, Number(r?.totalTokens || 0));
      const cost = Math.max(0, Number(r?.costMicroUsd || 0));
      if (!prev) {
        byTwin.set(twinKey, { ...r, stepsCount: steps, totalTokens: tokens, costMicroUsd: cost });
      } else {
        prev.stepsCount = Math.max(prev.stepsCount, steps);
        prev.totalTokens = Math.max(prev.totalTokens, tokens);
        prev.costMicroUsd = Math.max(prev.costMicroUsd, cost);
      }
    }
    return Array.from(byTwin.values());
  };
  const byKey = new Map();
  if (mode === "24h") {
    const deduped = dedupeTwins(list, (r) => {
      const ts = Number(r?.hourMs ?? r?.hourStartMs ?? 0);
      const formattedKey =
        typeof r?.hourKey === "string" && r.hourKey
          ? r.hourKey
          : ts > 0
            ? pad2(new Date(ts).getHours()) + ":00"
            : "";
      return ts > 0 ? "ms:" + ts : "k:" + (formattedKey || "unknown");
    });
    for (const r of deduped) {
      const ts = Number(r?.hourMs ?? r?.hourStartMs ?? 0);
      const formattedKey =
        typeof r?.hourKey === "string" && r.hourKey
          ? r.hourKey
          : ts > 0
            ? pad2(new Date(ts).getHours()) + ":00"
            : "";
      const mapKey = ts > 0 ? "ms:" + ts : "k:" + (formattedKey || "unknown");
      const prev = byKey.get(mapKey) || {
        hourMs: ts,
        hourKey: formattedKey || "--:--",
        stepsCount: 0,
        totalTokens: 0,
        costMicroUsd: 0,
      };
      prev.stepsCount += Number(r?.stepsCount || 0);
      prev.totalTokens += Number(r?.totalTokens || 0);
      prev.costMicroUsd += Number(r?.costMicroUsd || 0);
      byKey.set(mapKey, prev);
    }
    return Array.from(byKey.values()).sort(
      (a, b) => (a.hourMs - b.hourMs) || String(a.hourKey).localeCompare(String(b.hourKey)),
    );
  }
  const dedupedDays = dedupeTwins(list, (r) => String(r?.dayKey || ""));
  for (const r of dedupedDays) {
    const dk = String(r?.dayKey || "");
    if (!dk) continue;
    const prev = byKey.get(dk) || {
      dayKey: dk,
      stepsCount: 0,
      totalTokens: 0,
      costMicroUsd: 0,
    };
    prev.stepsCount += Number(r?.stepsCount || 0);
    prev.totalTokens += Number(r?.totalTokens || 0);
    prev.costMicroUsd += Number(r?.costMicroUsd || 0);
    byKey.set(dk, prev);
  }
  return Array.from(byKey.values()).sort((a, b) => String(a.dayKey).localeCompare(String(b.dayKey)));
}

function buildDemoMemberDetail(accountBlindId) {
  const nowMs = Date.now();
  const liveLedger = appState.summary?.liveState?.liveLedger || [];
  const memberRows = liveLedger.filter((r) => r.accountBlindId === accountBlindId);
  const buckets = CANONICAL_4_BUCKETS.map((bid) => {
    const lr = memberRows.find((r) => r.bucketId === bid);
    return {
      bucketId: bid,
      usedEstimatedPpm: lr ? lr.usedEstimatedPpm : 0,
      officialRemPpm: lr ? lr.officialRemPpm : null,
      windowResetAtMs: lr ? lr.windowResetAtMs : 0,
    };
  });
  const daily7d = (appState.trends?.dailySeries || []).slice(-7).map((d, idx) => ({
    dayKey: d.dayKey,
    stepsCount: Math.max(0, Math.round((d.stepsCount || 10) * (0.22 + (idx % 3) * 0.06))),
    totalTokens: Math.max(0, Math.round((d.totalTokens || 150_000) * 0.28)),
    costMicroUsd: Math.max(0, Math.round((d.costMicroUsd || 300_000) * 0.28)),
  }));
  const hourly24h = (appState.trends?.hourly24h || []).map((h) => ({
    ...h,
    stepsCount: Math.max(0, Math.round((h.stepsCount || 0) * 0.35)),
    totalTokens: Math.max(0, Math.round((h.totalTokens || 0) * 0.35)),
    costMicroUsd: Math.max(0, Math.round((h.costMicroUsd || 0) * 0.35)),
  }));
  const devices = (appState.membersData?.devices || []).filter(
    (d) => d.boundAccountBlindId === accountBlindId || (d.boundAccountBlindIds || []).includes(accountBlindId),
  );
  const violations = (appState.violations || []).filter((v) => v.accountBlindId === accountBlindId);
  const fEvents = (appState.forensicsSummary?.recentEvents || []).filter((e) => e.accountBlindId === accountBlindId);
  return {
    serverTimeMs: nowMs,
    accountBlindId,
    buckets,
    lockedBuckets: [],
    hourly24h,
    daily7d,
    devices,
    violations,
    forensics: {
      events: fEvents,
      soloRate: { usdPerPct: 0.42, samples: 6, flagged: false },
      dropCorrelation: { hits: fEvents.length, total: 3 },
    },
    e2eeDetailBlobs: [],
    ownerSealedModelBlobs: [],
  };
}

async function handleToggleMemberDetail(accountBlindId, forceRefresh = false) {
  if (!forceRefresh && appState.expandedMemberBlindId === accountBlindId) {
    appState.expandedMemberBlindId = "";
    await renderAll();
    return;
  }
  appState.expandedMemberBlindId = accountBlindId;
  if (!forceRefresh && appState.memberDetailCache.has(accountBlindId) && !appState.memberDetailCache.get(accountBlindId)?.loading) {
    await renderAll();
    return;
  }
  if (appState.isDemo) {
    appState.memberDetailCache.set(accountBlindId, { loading: false, error: "", data: buildDemoMemberDetail(accountBlindId) });
    await renderAll();
    return;
  }
  appState.memberDetailCache.set(accountBlindId, { loading: true, error: "", data: null });
  await renderAll();
  try {
    const data = await apiFetch("/api/v1/dashboard/members/" + encodeURIComponent(accountBlindId) + "/detail");
    appState.memberDetailCache.set(accountBlindId, { loading: false, error: "", data });
  } catch (err) {
    appState.memberDetailCache.set(accountBlindId, { loading: false, error: err.message || "Error", data: null });
  }
  if (appState.expandedMemberBlindId === accountBlindId) {
    await renderAll();
  }
}

function renderMiniCadenceSvg(points, popoverEl) {
  const width = 320;
  const height = 92;
  const padL = 8;
  const padR = 8;
  const padT = 10;
  const padB = 20;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const svg = svgEl("svg", { class: "detail-mini-svg", viewBox: "0 0 " + width + " " + height, role: "img" });
  const maxVal = Math.max(1, ...points.map((p) => Number(p.costMicroUsd || p.totalTokens || p.stepsCount || 0)));
  const count = Math.max(1, points.length);
  const gap = 3;
  const barW = Math.max(4, (plotW - gap * (count - 1)) / count);
  const barNodes = [];

  const formatPtLabel = (pt) => {
    if (pt.dayKey) return pt.dayKey.slice(5);
    if (pt.hourKey) return pt.hourKey;
    const ts = Number(pt.hourMs ?? pt.hourStartMs ?? 0);
    return ts > 0 ? pad2(new Date(ts).getHours()) + ":00" : "-";
  };

  const selectPoint = (idx) => {
    const pt = points[idx];
    if (!pt) return;
    barNodes.forEach((b, bi) => b.setAttribute("class", bi === idx ? "chart-bar chart-bar--active" : "chart-bar"));
    if (popoverEl) {
      popoverEl.textContent =
        formatPtLabel(pt) +
        " · " +
        formatUsdFromMicro(pt.costMicroUsd || 0) +
        " · " +
        formatCompactTokens(pt.totalTokens || 0) +
        " (" +
        Number(pt.stepsCount || 0) +
        t("stepsUnit") +
        ")";
    }
  };

  points.forEach((pt, idx) => {
    const val = Number(pt.costMicroUsd || pt.totalTokens || pt.stepsCount || 0);
    const barH = Math.max(2, (val / maxVal) * plotH);
    const x = padL + idx * (barW + gap);
    const y = padT + plotH - barH;
    const rect = svgEl("rect", {
      class: idx === points.length - 1 ? "chart-bar chart-bar--active" : "chart-bar",
      x: x.toFixed(1),
      y: y.toFixed(1),
      width: barW.toFixed(1),
      height: barH.toFixed(1),
      rx: 2,
    });
    barNodes.push(rect);
    svg.appendChild(rect);

    const hit = svgEl("rect", {
      class: "chart-hit",
      x: x.toFixed(1),
      y: padT,
      width: (barW + gap).toFixed(1),
      height: plotH,
      tabindex: "0",
      role: "button",
      "aria-label": formatPtLabel(pt) + " " + formatUsdFromMicro(pt.costMicroUsd || 0),
    });
    hit.addEventListener("pointerenter", () => selectPoint(idx));
    hit.addEventListener("click", () => selectPoint(idx));
    hit.addEventListener("touchstart", () => selectPoint(idx), { passive: true });
    hit.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); selectPoint(idx); }
    });
    svg.appendChild(hit);

    if (idx === 0 || idx === points.length - 1 || (points.length <= 8) || idx % Math.ceil(points.length / 4) === 0) {
      const lbl = svgEl("text", {
        class: "chart-axis-text",
        x: (x + barW / 2).toFixed(1),
        y: height - 4,
        "text-anchor": "middle",
        "font-size": "10",
      });
      lbl.textContent = pt.dayKey ? pt.dayKey.slice(5) : formatPtLabel(pt).slice(0, 2);
      svg.appendChild(lbl);
    }
  });
  if (points.length > 0) selectPoint(points.length - 1);
  return svg;
}

async function buildMemberDetailRow(member, isAdmin, familyId, memberNameMap, colCount) {
  const tr = el("tr", "member-detail-row");
  const td = el("td", "member-detail-cell");
  td.colSpan = colCount;
  const cached = appState.memberDetailCache.get(member.accountBlindId);

  if (!cached || cached.loading) {
    const box = el("div", "member-detail-panel");
    box.appendChild(el("div", "empty-hint", t("memberDetailLoading")));
    td.appendChild(box);
    tr.appendChild(td);
    return tr;
  }
  if (cached.error) {
    const box = el("div", "member-detail-panel");
    box.appendChild(el("div", "empty-hint", t("memberDetailError") + cached.error));
    td.appendChild(box);
    tr.appendChild(td);
    return tr;
  }

  const detail = cached.data || {};
  const panel = el("div", "member-detail-panel");

  // Column 1: 4-Bucket Breakdown & Policies
  const col1 = el("div", "detail-col");
  const c1Head = el("div", "detail-col__head");
  c1Head.appendChild(el("strong", "subhead", t("memberDetailBucketsTitle")));
  const refBtn = el("button", "btn btn--ghost btn--sm", t("memberDetailRefreshBtn"));
  refBtn.type = "button";
  refBtn.addEventListener("click", () => void handleToggleMemberDetail(member.accountBlindId, true));
  c1Head.appendChild(refBtn);
  col1.appendChild(c1Head);

  const lockedSet = new Set(Array.isArray(detail.lockedBuckets) ? detail.lockedBuckets : []);
  const detailBuckets = Array.isArray(detail.buckets) ? detail.buckets : [];
  const liveLedger = appState.summary?.liveState?.liveLedger || [];
  for (const bid of CANONICAL_4_BUCKETS) {
    const liveRow = liveLedger.find((l) => l.accountBlindId === member.accountBlindId && l.bucketId === bid);
    const dbRow = detailBuckets.find((b) => b.bucketId === bid) || liveRow;
    const pol = (member.policies || []).find((p) => p.bucketId === bid);
    const dyn = evaluateWebDynamicBucketPolicy({
      bucketId: bid,
      accessPolicy: member.accessPolicy,
      allocatedPpm: dbRow?.allocatedPpm ?? pol?.allocatedPpm ?? 250_000,
      burstMaxPpm: pol?.burstMaxPpm ?? dbRow?.burstMaxPpm ?? 350_000,
      elasticFreezeFloorPpm: dbRow?.elasticFreezeFloorPpm ?? pol?.elasticFreezeFloorPpm ?? 600_000,
      tailBurstMaxPpm: dbRow?.tailBurstMaxPpm ?? pol?.tailBurstMaxPpm ?? 400_000,
      tailPoolFloorPpm: dbRow?.tailPoolFloorPpm ?? pol?.tailPoolFloorPpm ?? 500_000,
      tailWindowMinutes: dbRow?.tailWindowMinutes ?? pol?.tailWindowMinutes ?? defaultBucketTailWindowMinutes(bid),
      poolOfficialRemainingPpm: dbRow?.officialRemPpm ?? liveRow?.officialRemPpm ?? null,
      windowResetAtMs: dbRow?.windowResetAtMs ?? liveRow?.windowResetAtMs ?? 0,
      nowMs: detail.serverTimeMs || Date.now(),
      approvedExtraPpm: dbRow?.approvedExtraPpm ?? liveRow?.approvedExtraPpm ?? 0,
    });
    const cap = liveRow?.effectiveCeilingPpm ?? dbRow?.effectiveCeilingPpm ?? dyn.effectiveCeilingPpm;
    const usedPct = cap > 0 ? Math.floor((dbRow?.usedEstimatedPpm ?? 0) * 1000 / cap) / 10 : 0;
    const tier = classifyQuotaAlertTier(usedPct);
    const item = el("div", "detail-bucket-item");
    const ih = el("div", "detail-bucket-item__head");
    ih.appendChild(el("span", "mono", formatBucketShortLabel(bid)));
    const rightBadges = el("div", "btn-row");
    if (lockedSet.has(bid)) {
      rightBadges.appendChild(el("span", "pill pill--danger", t("memberDetailLockedBucket")));
    } else if (dbRow?.tailReleaseActive || dyn.tailReleaseActive) {
      rightBadges.appendChild(el("span", "pill pill--ok", t("detailTailActivePill")));
    } else if ((dbRow?.elasticFrozen ?? dyn.elasticFrozen) && dyn.allocatedPpm > 0 && dyn.configuredBurstMaxPpm > dyn.allocatedPpm) {
      rightBadges.appendChild(el("span", "pill pill--warn", t("detailFrozenPill")));
    }
    rightBadges.appendChild(
      makeDotPill("pill--tier-" + tier.id, "status-dot--" + tier.id, usedPct.toFixed(1) + "%"),
    );
    ih.appendChild(rightBadges);
    item.appendChild(ih);
    item.appendChild(renderProgressBarSvg(usedPct, tier.colorHex, 240, 5));
    if (member.accessPolicy !== "restricted") {
      item.appendChild(
        el("span", "meta-note mono", t("floorLabel") + formatPctFromPpm(dyn.allocatedPpm) + t("burstLabel") + formatPctFromPpm(cap)),
      );
      const ruleTxt =
        dyn.tailWindowMinutes > 0
          ? t("detailPolicyRuleFmt")
              .replace("{base}", formatPctFromPpm(dyn.allocatedPpm))
              .replace("{burst}", formatPctFromPpm(dyn.configuredBurstMaxPpm))
              .replace("{floor}", Math.round(dyn.elasticFreezeFloorPpm / 10_000) + "%")
              .replace("{tail}", formatPctFromPpm(dyn.tailBurstMaxPpm))
              .replace("{tailFloor}", Math.round(dyn.tailPoolFloorPpm / 10_000) + "%")
              .replace("{mins}", String(dyn.tailWindowMinutes))
          : t("detailPolicyNoTailFmt")
              .replace("{base}", formatPctFromPpm(dyn.allocatedPpm))
              .replace("{burst}", formatPctFromPpm(dyn.configuredBurstMaxPpm))
              .replace("{floor}", Math.round(dyn.elasticFreezeFloorPpm / 10_000) + "%");
      item.appendChild(el("span", "meta-note mono", ruleTxt));
    }
    col1.appendChild(item);
  }
  panel.appendChild(col1);

  // Column 2: 7d / 24h Cadence + Bound Devices & Version Recovery
  const col2 = el("div", "detail-col");
  const c2Head = el("div", "detail-col__head");
  c2Head.appendChild(el("strong", "subhead", t("memberDetailCadenceTitle")));
  const rangeTabs = el("div", "seg-tabs");
  for (const rKey of ["24h", "7d"]) {
    const b = el("button", "seg-tab" + (appState.memberDetailRange === rKey ? " is-active" : ""), rKey === "24h" ? t("range24h") : t("range7d"));
    b.type = "button";
    b.addEventListener("click", () => {
      appState.memberDetailRange = rKey;
      void renderAll();
    });
    rangeTabs.appendChild(b);
  }
  c2Head.appendChild(rangeTabs);
  col2.appendChild(c2Head);

  const series = appState.memberDetailRange === "24h"
    ? aggregateCadenceSeries(detail.hourly24h, "24h")
    : aggregateCadenceSeries(detail.daily7d, "7d");
  if (series.length > 0) {
    const pop = el("div", "meta-note mono", t("chartTapHint"));
    col2.appendChild(pop);
    col2.appendChild(renderMiniCadenceSvg(series, pop));
  } else {
    col2.appendChild(el("div", "meta-note", t("trendsEmpty")));
  }

  col2.appendChild(el("strong", "subhead", t("memberDetailDevicesTitle")));
  const devs = Array.isArray(detail.devices) && detail.devices.length > 0
    ? detail.devices
    : (appState.membersData?.devices || []).filter(
        (d) => d.boundAccountBlindId === member.accountBlindId || (d.boundAccountBlindIds || []).includes(member.accountBlindId),
      );
  if (devs.length === 0) {
    col2.appendChild(el("div", "meta-note", t("memberDetailNoDevices")));
  } else {
    for (const d of devs) {
      let devLabel = t("devicePrefix") + String(d.deviceId || "").slice(0, 8);
      if (vaultState.unlocked && vaultState.familyId === familyId && d.e2eeDeviceLabel) {
        const decDev = await decryptE2eeObject(vaultState.kE2ee, AAD_BUILDERS.deviceLabel(familyId, d.deviceId), d.e2eeDeviceLabel);
        if (decDev?.label) devLabel = decDev.label;
      }
      const dCard = el("div", "detail-bucket-item");
      const dh = el("div", "detail-bucket-item__head");
      dh.appendChild(el("strong", "privacy-sensitive", devLabel));
      dh.appendChild(buildIntegrityPill(d.integrityStatus || "unknown", d.clientVersion || null));
      dCard.appendChild(dh);
      if (d.lastIntegrityAtMs) dCard.appendChild(el("span", "meta-note mono", t("integrityTime") + formatLocalDateTime(d.lastIntegrityAtMs)));
      if (d.lastFlushedAtMs || d.lastSeenMs) {
        dCard.appendChild(el("span", "meta-note mono", t("deviceLastSeenPrefix") + formatLocalDateTime(d.lastFlushedAtMs || d.lastSeenMs)));
      }
      const vr = d.versionRecovery || null;
      const vrBlocked = Boolean(vr && vr.recoveredAtMs == null && Number(vr.blockedCount || 0) > 0);
      const requiredVer = vr?.requiredVersion || appState.minClientVersion || null;
      const needsUpgrade =
        vrBlocked ||
        Boolean(d.versionBlocked || d.recoveryRequired || d.upgradeRequired) ||
        Boolean(requiredVer && d.clientVersion && isSemverLessThan(d.clientVersion, requiredVer));
      if (needsUpgrade) {
        const rec = el("div", "version-recovery-card");
        const verSuffix = requiredVer ? " (>= v" + String(requiredVer).replace(/^v/i, "") + ")" : "";
        const cntSuffix = vrBlocked ? " · #" + Number(vr.blockedCount) : "";
        rec.appendChild(el("strong", "", t("versionRecoveryTitle") + verSuffix + cntSuffix));
        rec.appendChild(el("span", "", t("versionRecoveryDesc")));
        dCard.appendChild(rec);
      }
      col2.appendChild(dCard);
    }
  }
  panel.appendChild(col2);

  // Column 3: Forensics Signals & Owner-Decrypted Model Breakdown
  const col3 = el("div", "detail-col");
  col3.appendChild(el("strong", "subhead", t("memberDetailForensicsTitle")));
  const mForensics = detail.forensics || {};
  if (mForensics.soloRate && mForensics.soloRate.usdPerPct != null) {
    const soloSamples = Number(mForensics.soloRate.samples ?? mForensics.soloRate.sampleCount ?? 0);
    col3.appendChild(
      el(
        "div",
        mForensics.soloRate.flagged ? "pill pill--warn mono" : "pill pill--muted mono",
        t("soloRateLabel") + "$" + Number(mForensics.soloRate.usdPerPct).toFixed(2) + "/1% (" + soloSamples + ")",
      ),
    );
  }
  const dropHits = Number(mForensics.dropCorrelation?.hits ?? mForensics.dropCorrelation?.hits14d ?? 0);
  const dropTotal = Number(mForensics.dropCorrelation?.total ?? mForensics.dropCorrelation?.totalDrops14d ?? dropHits);
  if (mForensics.dropCorrelation && dropHits > 0) {
    col3.appendChild(
      el(
        "div",
        "pill pill--danger mono",
        t("dropIntersectLabel") + dropHits + " / " + dropTotal,
      ),
    );
  }
  const fItems = [
    ...(Array.isArray(detail.violations) ? detail.violations : []),
    ...(Array.isArray(mForensics.events) ? mForensics.events : []),
  ];
  if (fItems.length === 0) {
    col3.appendChild(el("div", "meta-note", t("memberDetailNoForensics")));
  } else {
    for (const fi of fItems.slice(0, 5)) {
      const fFmt = formatViolationKindLabel(fi.kind || fi.violationKind, fi.detailCode);
      const row = el("div", "detail-bucket-item");
      const rh = el("div", "detail-bucket-item__head");
      rh.appendChild(makeDotPill(fFmt.cls, fFmt.cls === "pill--warn" ? "status-dot--warn" : "status-dot--danger", fFmt.text));
      if (fi.occurredAtMs) rh.appendChild(el("span", "meta-note mono", formatShortTime(fi.occurredAtMs)));
      row.appendChild(rh);
      if (fi.detailCode) row.appendChild(el("span", "meta-note mono", fi.detailCode));
      col3.appendChild(row);
    }
  }

  col3.appendChild(el("strong", "subhead", t("memberDetailModelsTitle")));
  if (!isAdmin) {
    col3.appendChild(el("div", "meta-note", t("memberDetailOwnerOnlyModels")));
  } else {
    const modelMap = new Map();
    if (appState.isDemo && appState.ownerModels?.demoDecrypted) {
      const demoM = appState.ownerModels.demoDecrypted.find((x) => x.accountBlindId === member.accountBlindId);
      if (demoM?.models) {
        for (const [mName, st] of Object.entries(demoM.models)) {
          modelMap.set(mName, { weight: Number(st.pct || 0), label: mName + " " + Number(st.pct || 0).toFixed(1) + "% (" + (st.steps || 0) + t("stepsUnit") + ")" });
        }
      }
    } else {
      const sealedList = Array.isArray(detail.ownerSealedModelBlobs) && detail.ownerSealedModelBlobs.length > 0
        ? detail.ownerSealedModelBlobs
        : (appState.ownerModels?.items || []).filter((x) => x.accountBlindId === member.accountBlindId);
      if (vaultState.adminEcdhPrivateKey && sealedList.length > 0) {
        for (const item of sealedList.slice(0, 16)) {
          const aad = AAD_BUILDERS.ownerModelSummary(familyId, item.accountBlindId || member.accountBlindId, item.bucketId, item.scopeKey);
          const plain = await unsealWithOwnerPrivateKey(vaultState.adminEcdhPrivateKey, item.sealedBlob || item.sealedModelBlob, aad);
          if (plain?.models) {
            for (const [mName, s] of Object.entries(plain.models)) {
              const prev = modelMap.get(mName) || { cost: 0, steps: 0 };
              prev.cost += Number(s.costMicroUsd || 0);
              prev.steps += Number(s.steps || 0);
              modelMap.set(mName, prev);
            }
          }
        }
      }
      if (modelMap.size === 0 && vaultState.unlocked && Array.isArray(detail.e2eeDetailBlobs)) {
        for (const b of detail.e2eeDetailBlobs.slice(0, 24)) {
          if (!b?.e2eeDetailBlob) continue;
          const decObj = await decryptE2eeObject(
            vaultState.kE2ee,
            AAD_BUILDERS.eventDetail(familyId, member.accountBlindId, b.eventId, b.occurredMinuteMs),
            b.e2eeDetailBlob,
          );
          if (decObj?.model) {
            const prev = modelMap.get(decObj.model) || { cost: 0, steps: 0 };
            prev.cost += Number(b.costMicroUsd || 0);
            prev.steps += 1;
            modelMap.set(decObj.model, prev);
          }
        }
      }
    }
    if (modelMap.size === 0) {
      col3.appendChild(el("div", "meta-note", vaultState.adminEcdhPrivateKey || appState.isDemo ? t("memberDetailNoModels") : t("modelsLockedHint")));
    } else {
      const entries = Array.from(modelMap.entries()).map(([mName, v]) => ({
        name: mName,
        weight: Math.max(1, Number(v.weight ?? v.cost ?? v.steps ?? 1)),
        chipText: v.label || (mName + " " + formatUsdFromMicro(v.cost || 0) + " (" + (v.steps || 0) + t("stepsUnit") + ")"),
      }));
      col3.appendChild(buildModelDistributionRow(memberNameMap.get(member.accountBlindId) || shortHex(member.accountBlindId), entries.length + "", entries));
    }
  }
  panel.appendChild(col3);

  td.appendChild(panel);
  tr.appendChild(td);
  return tr;
}

async function renderChatSection(familyId, memberNameMap) {
  const roomsHost = document.getElementById("chat-rooms-list");
  const cbHost = document.getElementById("chat-member-checkboxes");
  const allFam = appState.chatFamilyMembers?.length ? appState.chatFamilyMembers : (appState.membersData?.members || []);
  if (cbHost) {
    clearChildren(cbHost);
    for (const fm of allFam) {
      const lbl = el("label", "device-chip");
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.value = fm.accountBlindId;
      cb.className = "chat-member-cb";
      lbl.appendChild(cb);
      lbl.appendChild(el("span", "", memberNameMap.get(fm.accountBlindId) || shortHex(fm.accountBlindId)));
      cbHost.appendChild(lbl);
    }
  }

  // Total unread badge on rail
  let totalUnread = 0;
  for (const v of appState.chatUnreadByRoom.values()) totalUnread += v;
  const railUnread = document.getElementById("rail-chat-unread");
  if (railUnread) {
    railUnread.textContent = String(totalUnread);
    railUnread.classList.toggle("is-hidden", totalUnread === 0);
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
            AAD_BUILDERS.chatRoomName(familyId, rm.roomId, 1),
            rm.e2eeRoomNameBlob,
          );
          if (decName && decName.name) name = decName.name;
        }
        const btn = el(
          "button",
          rm.roomId === appState.activeChatRoomId ? "chat-room-btn chat-room-btn--active" : "chat-room-btn",
        );
        btn.type = "button";
        const topRow = el("div", "chat-room-btn__top");
        topRow.appendChild(el("span", "chat-room-btn__name", name));
        const unread = appState.chatUnreadByRoom.get(rm.roomId) || 0;
        if (unread > 0) topRow.appendChild(el("span", "chat-unread-badge mono", String(unread)));
        btn.appendChild(topRow);
        btn.appendChild(
          el("span", "meta-note", (rm.memberAccountBlindIds?.length || 0) + t("chatMembersUnit") + " · v" + (rm.keyVersion || 1)),
        );
        btn.addEventListener("click", async () => {

          if (!appState.isDemo) {
            try {
              const request = ++chatRequest;
              const epoch = dashboardGeneration;
              const res = await apiFetch("/api/v1/dashboard/chat/messages?roomId=" + encodeURIComponent(rm.roomId));
              if (epoch !== dashboardGeneration || request !== chatRequest) return;
              appState.chatMessages = res.messages || [];
            } catch (err) { showBanner(err.message, "warn"); return; }
          }
          appState.activeChatRoomId = rm.roomId;
          appState.chatUnreadByRoom.delete(rm.roomId);
          await renderChatSection(familyId, memberNameMap);
        });
        roomsHost.appendChild(btn);
      }
    }
  }

  // Room members management subpanel & Rekey Needed Banner
  const activeRoom = (appState.chatRooms || []).find((r) => r.roomId === appState.activeChatRoomId);
  const rekeyBanner = document.getElementById("chat-rekey-banner");
  if (rekeyBanner) {
    rekeyBanner.classList.toggle("is-hidden", !roomNeedsRekey(activeRoom));
  }
  const kvPill = document.getElementById("chat-room-keyver-pill");
  const addSel = document.getElementById("chat-add-member-select");
  const chipsHost = document.getElementById("chat-active-members-chips");
  if (activeRoom && kvPill && addSel && chipsHost) {
    kvPill.textContent = "Key v" + (activeRoom.keyVersion || 1);
    const inRoom = new Set(activeRoom.memberAccountBlindIds || []);
    clearChildren(addSel);
    const candidates = allFam.filter((m) => !inRoom.has(m.accountBlindId));
    if (candidates.length === 0) {
      const opt = el("option", "", t("chatNoCandidates"));
      opt.value = "";
      addSel.appendChild(opt);
    } else {
      for (const c of candidates) {
        const opt = el("option", "", memberNameMap.get(c.accountBlindId) || shortHex(c.accountBlindId));
        opt.value = c.accountBlindId;
        addSel.appendChild(opt);
      }
    }
    clearChildren(chipsHost);
    const myBlind = appState.summary?.viewer?.accountBlindId || "";
    const isAdmin = appState.isDemo || appState.summary?.viewer?.role === "admin";
    if (!activeRoom.isDefaultFamilyRoom && (isAdmin || myBlind === activeRoom.creatorAccountBlindId) && inRoom.size) {
      const refresh = el("button", "btn btn--ghost btn--sm", t("btnChatRefreshKeys"));
      refresh.type = "button";
      refresh.addEventListener("click", () => void handleRekeyChatRoom(activeRoom));
      chipsHost.appendChild(refresh);
    }
    for (const id of activeRoom.memberAccountBlindIds || []) {
      const chip = el("div", "device-chip");
      chip.appendChild(el("span", "privacy-sensitive", memberNameMap.get(id) || shortHex(id)));
      const canRemove = !activeRoom.isDefaultFamilyRoom && (isAdmin || activeRoom.creatorAccountBlindId === myBlind || id === myBlind);
      if (canRemove && (activeRoom.memberAccountBlindIds?.length || 0) > 1) {
        const rmBtn = el("button", "btn btn--ghost btn--sm", id === myBlind ? t("btnChatLeaveRoom") : t("btnChatRemoveMember"));
        rmBtn.type = "button";
        rmBtn.addEventListener("click", () => handleUpdateChatRoomMember(activeRoom, "remove", id));
        chip.appendChild(rmBtn);
      }
      chipsHost.appendChild(chip);
    }
  }

  await renderChatMessages(familyId, memberNameMap);
}

async function renderChatMessages(familyIdArg, memberNameMapArg) {
  const generation = dashboardGeneration;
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

  const activeRoom = (appState.chatRooms || []).find((r) => r.roomId === appState.activeChatRoomId);

  const myBlind = appState.summary?.viewer?.accountBlindId || "";

  let lastDateKey = "";
  for (const m of msgs) {
    if (m.sentAtMs) {
      const dk = formatLocalDateKey(m.sentAtMs);
      if (dk !== lastDateKey) {
        lastDateKey = dk;
        box.appendChild(el("div", "chat-date-divider mono", dk));
      }
    }
    const isMine = Boolean(myBlind && m.senderAccountBlindId === myBlind);
    const senderName = nameMap.get(m.senderAccountBlindId) || shortHex(m.senderAccountBlindId);
    const wrap = el("div", isMine ? "chat-msg chat-msg--mine" : "chat-msg");
    wrap.appendChild(el("span", "monogram monogram--sm", monogramChar(senderName)));

    const content = el("div", "chat-msg__content");
    const head = el("div", "chat-msg__head");
    head.appendChild(el("span", "chat-msg__author", senderName));
    if (m.sentAtMs) {
      const ts = el("span", "mono", formatShortTime(m.sentAtMs));
      ts.setAttribute("title", new Date(m.sentAtMs).toISOString());
      head.appendChild(ts);
    }
    content.appendChild(head);

    // B-06 Fix: Try fixed timeScope "0" FIRST, then fallback to legacy String(sentAtMs)!
    let bodyText = t("chatDecryptFailed");
    const historyVersions = m.keyVersion ? [m.keyVersion] : [...new Set([activeRoom?.keyVersion || 1, ...(activeRoom?.roomKeyWraps || []).map(w => w.keyVersion), 1])];
    for (const version of historyVersions) {
      let roomKey = activeRoom ? await resolveRoomAesKey(familyId, activeRoom, version) : null;
      if (!roomKey && m.keyVersion == null && vaultState.kChatBase) roomKey = await deriveChatRoomKey(vaultState.kChatBase, m.roomId, version);
      if (!roomKey) continue;
      let decBody = await decryptE2eeObject(
        roomKey,
        AAD_BUILDERS.chatMsg(familyId, m.roomId, m.msgId),
        m.e2eeBodyBlob,
      );
      if (!decBody && m.sentAtMs != null) {
        decBody = await decryptE2eeObject(
          roomKey,
          AAD_BUILDERS.chatMsgLegacy(familyId, m.roomId, m.msgId, m.sentAtMs),
          m.e2eeBodyBlob,
        );
      }
      if (decBody && typeof decBody.text === "string") { bodyText = decBody.text; break; }
    }
    if (generation !== dashboardGeneration) return;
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

  // Sync range tab highlight
  const range = appState.trendsRange || "30d";
  document.querySelectorAll("#trends-range-tabs [data-trends-range]").forEach((btn) => {
    const active = btn.getAttribute("data-trends-range") === range;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-selected", active ? "true" : "false");
  });

  const isHourly = range === "24h";
  let series = [];
  if (isHourly) {
    const aggHourly = aggregateCadenceSeries(appState.trends?.hourly24h || appState.summary?.hourly24h || [], "24h");
    series = aggHourly.map((h) => ({
      labelKey: h.hourKey,
      axisLabel: String(h.hourKey || "").slice(0, 5),
      costMicroUsd: Number(h.costMicroUsd || 0),
      totalTokens: Number(h.totalTokens || 0),
      stepsCount: Number(h.stepsCount || 0),
    }));
  } else {
    const rawDaily = appState.trends?.dailySeries || [];
    const sliced = range === "7d" ? rawDaily.slice(-7) : rawDaily;
    series = sliced.map((d) => ({
      labelKey: d.dayKey || "",
      axisLabel: String(d.dayKey || "").slice(5),
      costMicroUsd: Number(d.costMicroUsd || 0),
      totalTokens: Number(d.totalTokens || 0),
      stepsCount: Number(d.stepsCount || 0),
    }));
  }

  if (series.length === 0) {
    host.appendChild(el("div", "empty-hint", isHourly ? t("trends24hEmpty") : t("trendsEmpty")));
    if (totalPill) totalPill.textContent = "$0.00 · 0" + t("stepsUnit");
    return;
  }

  let totalCost = 0;
  let totalSteps = 0;
  let maxVal = 1;
  for (const pt of series) {
    totalCost += pt.costMicroUsd;
    totalSteps += pt.stepsCount;
    if (pt.costMicroUsd > maxVal) maxVal = pt.costMicroUsd;
  }
  if (totalPill) totalPill.textContent = formatUsdFromMicro(totalCost) + " · " + totalSteps + t("stepsUnit");

  // Touch/Click Interactive Detail Popover (zero hover-only <title>, zero inline styles!)
  const popover = el("div", "chart-popover");
  popover.id = "trends-chart-popover";
  popover.setAttribute("aria-live", "polite");
  const popLeft = el("strong", "mono", "");
  const popRight = el("span", "chart-popover__meta mono", t("chartTapHint"));
  popover.appendChild(popLeft);
  popover.appendChild(popRight);
  host.appendChild(popover);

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
  grad.appendChild(svgEl("stop", { offset: "0%", "stop-color": "#155875", "stop-opacity": "0.52" }));
  grad.appendChild(svgEl("stop", { offset: "45%", "stop-color": "#279486", "stop-opacity": "0.40" }));
  grad.appendChild(svgEl("stop", { offset: "86%", "stop-color": "#dbad65", "stop-opacity": "0.28" }));
  grad.appendChild(svgEl("stop", { offset: "100%", "stop-color": "#c76242", "stop-opacity": "0.14" }));
  defs.appendChild(grad);
  svg.appendChild(defs);

  const avgCost = series.length > 0 ? totalCost / series.length : 0;
  const avgY = padTop + plotH * (1 - Math.max(0, Math.min(1, avgCost / maxVal)));
  const zhLocale = appState.locale === "zh-CN";

  for (const frac of [0, 0.5, 1]) {
    const y = Math.round(padTop + plotH * (1 - frac)) + 0.5;
    svg.appendChild(svgEl("line", { class: "chart-grid-line", x1: padLeft, y1: y, x2: width - padRight, y2: y }));
    const yLbl = svgEl("text", { class: "chart-axis-text", x: padLeft - 8, y: y + 4, "text-anchor": "end", "font-size": "11" });
    yLbl.textContent = formatUsdFromMicro(maxVal * frac);
    svg.appendChild(yLbl);
  }

  const denom = Math.max(1, series.length - 1);
  const coords = series.map((pt, idx) => {
    const ratio = Math.max(0, pt.costMicroUsd / maxVal);
    const x = series.length === 1 ? padLeft + plotW / 2 : padLeft + (plotW * idx) / denom;
    const y = padTop + plotH * (1 - ratio);
    return { x, y, pt, idx };
  });

  const barRects = [];
  const baseYNum = padTop + plotH;
  if (isHourly) {
    const gap = 3;
    const barW = Math.max(6, (plotW - gap * (series.length - 1)) / series.length);
    for (const c of coords) {
      const bx = padLeft + c.idx * (barW + gap);
      const bh = Math.max(2, baseYNum - c.y);
      c.x = bx + barW / 2;
      const bar = svgEl("rect", {
        class: "chart-bar",
        x: bx.toFixed(1),
        y: (baseYNum - bh).toFixed(1),
        width: barW.toFixed(1),
        height: bh.toFixed(1),
        rx: 1.5,
      });
      barRects.push(bar);
      svg.appendChild(bar);
    }
  } else if (coords.length > 1) {
    const smoothD = coords.reduce((acc, c, idx) => {
      if (idx === 0) return "M " + c.x.toFixed(1) + " " + c.y.toFixed(1);
      const prev = coords[idx - 1];
      const midX = ((prev.x + c.x) / 2).toFixed(1);
      return acc + " C " + midX + " " + prev.y.toFixed(1) + " " + midX + " " + c.y.toFixed(1) + " " + c.x.toFixed(1) + " " + c.y.toFixed(1);
    }, "");
    const baseY = baseYNum.toFixed(1);
    const areaD =
      smoothD +
      " L " + coords[coords.length - 1].x.toFixed(1) + " " + baseY +
      " L " + coords[0].x.toFixed(1) + " " + baseY + " Z";
    svg.appendChild(svgEl("path", { d: areaD, fill: "url(#trend-area-grad)" }));
    for (let layer = 1; layer <= 14; layer++) {
      const k = 1 - layer / 15;
      svg.appendChild(svgEl("path", {
        d: smoothD,
        transform: "translate(0 " + (baseYNum * (1 - k)).toFixed(2) + ") scale(1 " + k.toFixed(4) + ")",
        fill: "none",
        stroke: layer % 4 === 0 ? "#f8e1a4" : "#fff9df",
        "stroke-width": "0.7",
        opacity: layer % 4 === 0 ? "0.42" : "0.22",
      }));
    }
    svg.appendChild(svgEl("path", { class: "chart-line", d: smoothD, fill: "none" }));
  }

  // Period average reference line
  if (avgCost > 0) {
    svg.appendChild(svgEl("line", {
      class: "chart-avg-line",
      x1: padLeft,
      x2: width - padRight,
      y1: avgY.toFixed(1),
      y2: avgY.toFixed(1),
    }));
    const avgTag = svgEl("text", {
      class: "chart-avg-label",
      x: width - padRight,
      y: (padTop - 4).toFixed(1),
      "text-anchor": "end",
      "font-size": "10.5",
    });
    avgTag.textContent = "— — " + (zhLocale ? "周期均值 " : "Avg ") + formatUsdFromMicro(avgCost);
    svg.appendChild(avgTag);
  }

  const crosshair = svgEl("line", {
    class: "chart-crosshair",
    x1: coords[coords.length - 1].x.toFixed(1),
    y1: padTop,
    x2: coords[coords.length - 1].x.toFixed(1),
    y2: padTop + plotH,
  });
  svg.appendChild(crosshair);

  const activeDot = svgEl("circle", {
    class: "chart-dot chart-dot--active",
    cx: coords[coords.length - 1].x.toFixed(1),
    cy: coords[coords.length - 1].y.toFixed(1),
    r: 4.8,
  });

  const selectIndex = (idx) => {
    const c = coords[idx];
    if (!c) return;
    appState.trendsSelectedIdx = idx;
    crosshair.setAttribute("x1", c.x.toFixed(1));
    crosshair.setAttribute("x2", c.x.toFixed(1));
    activeDot.setAttribute("cx", c.x.toFixed(1));
    activeDot.setAttribute("cy", c.y.toFixed(1));
    if (isHourly) {
      barRects.forEach((b, bi) => b.setAttribute("class", bi === idx ? "chart-bar chart-bar--active" : "chart-bar"));
    }
    const sharePct = totalCost > 0 ? ((c.pt.costMicroUsd / totalCost) * 100).toFixed(1) : "0.0";
    const deltaAvg = avgCost > 0 ? ((c.pt.costMicroUsd / avgCost - 1) * 100) : 0;
    const deltaStr = (zhLocale ? "较均值 " : "vs avg ") + (deltaAvg > 0 ? "+" : "") + deltaAvg.toFixed(0) + "%";
    popLeft.textContent = c.pt.labelKey + " · " + formatUsdFromMicro(c.pt.costMicroUsd) + " (" + deltaStr + ")";
    popRight.textContent =
      formatCompactTokens(c.pt.totalTokens) +
      " · " +
      c.pt.stepsCount +
      t("stepsUnit") +
      " · " +
      t("chartShareOfRange") +
      sharePct +
      "%";
  };

  const stepLabel = Math.max(1, Math.ceil(series.length / 6));
  const hitW = Math.max(12, plotW / Math.max(1, series.length));
  for (const c of coords) {
    if (!isHourly) {
      const showDot = c.idx === coords.length - 1 || c.idx % Math.max(1, Math.floor(series.length / 10)) === 0;
      if (showDot) {
        svg.appendChild(svgEl("circle", { class: "chart-dot", cx: c.x.toFixed(1), cy: c.y.toFixed(1), r: 3 }));
      }
    }
    const hit = svgEl("rect", {
      class: "chart-hit",
      x: Math.max(padLeft, c.x - hitW / 2).toFixed(1),
      y: padTop,
      width: hitW.toFixed(1),
      height: plotH,
      tabindex: "0",
      role: "button",
      "aria-label": c.pt.labelKey + " " + formatUsdFromMicro(c.pt.costMicroUsd),
    });
    hit.addEventListener("pointerenter", () => selectIndex(c.idx));
    hit.addEventListener("click", () => selectIndex(c.idx));
    hit.addEventListener("touchstart", () => selectIndex(c.idx), { passive: true });
    hit.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); selectIndex(c.idx); }
    });
    svg.appendChild(hit);

    if (c.idx === 0 || c.idx === series.length - 1 || (c.idx % stepLabel === 0 && series.length - 1 - c.idx >= 2)) {
      const lbl = svgEl("text", {
        class: "chart-axis-text",
        x: c.x.toFixed(1),
        y: height - 8,
        "text-anchor": c.idx === 0 ? "start" : c.idx === series.length - 1 ? "end" : "middle",
        "font-size": "12",
      });
      lbl.textContent = c.pt.axisLabel;
      svg.appendChild(lbl);
    }
  }
  if (!isHourly) svg.appendChild(activeDot);
  const initialIdx = appState.trendsSelectedIdx >= 0 && appState.trendsSelectedIdx < coords.length ? appState.trendsSelectedIdx : coords.length - 1;
  selectIndex(initialIdx);
  host.appendChild(svg);
}

function modelFamilyColor(modelName) {
  const low = String(modelName || "").toLowerCase();
  if (low.includes("argon")) return "#7a60a8";
  if (low.includes("gemini")) return "#1e8f82";
  if (low.includes("claude") || low.includes("gpt") || low.includes("o1") || low.includes("o3")) return "#2c6ea4";
  return "#c48435";
}

function buildModelDistributionRow(titleText, badgeText, entries, scaleTotal = 0) {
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
  track.appendChild(renderProportionalBarSvg(parts, scaleTotal));
  card.appendChild(track);

  const chips = el("div", "dist-card__chips mono");
  for (const entry of entries) {
    const chip = el("span", "legend-item");
    const low = entry.name.toLowerCase();
    const swCls = low.includes("argon")
      ? "swatch swatch--other"
      : low.includes("gemini")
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

  const appendRankings = () => {
    const ranks = (appState.trends?.memberRankings || []).slice(0, 6);
    if (ranks.length === 0) return;
    const maxCost = Math.max(1, ...ranks.map((r) => Number(r.costMicroUsd || 0)));
    const totalCostAll = ranks.reduce((s, r) => s + Number(r.costMicroUsd || 0), 0) || 1;
    const wrap = el("div", "owner-rank-list");
    const zh = appState.locale === "zh-CN";
    const hdr = el("div", "owner-rank-head");
    hdr.appendChild(el("span", "", zh ? "30 天成员消耗对比" : "30-day member comparison"));
    hdr.appendChild(el("span", "mono", formatUsdFromMicro(totalCostAll)));
    wrap.appendChild(hdr);
    ranks.forEach((rk, idx) => {
      const row = el("div", "owner-rank-row");
      const who = memberNameMap.get(rk.accountBlindId) || t("blindPrefix") + shortHex(rk.accountBlindId);
      const share = ((Number(rk.costMicroUsd || 0) / totalCostAll) * 100).toFixed(0) + "%";
      row.appendChild(el("span", "owner-rank-name privacy-sensitive", who));
      const barBox = el("div", "owner-rank-bar");
      barBox.appendChild(
        renderProportionalBarSvg(
          [{ label: who + " " + formatUsdFromMicro(rk.costMicroUsd), value: Number(rk.costMicroUsd || 0), color: MEMBER_PALETTE[idx % MEMBER_PALETTE.length] }],
          maxCost,
        ),
      );
      row.appendChild(barBox);
      row.appendChild(
        el("span", "owner-rank-val mono", formatUsdFromMicro(rk.costMicroUsd) + " · " + share + " · " + rk.stepsCount + t("stepsUnit")),
      );
      wrap.appendChild(row);
    });
    host.appendChild(wrap);
  };

  if (appState.isDemo && appState.ownerModels?.demoDecrypted) {
    const demoRows = appState.ownerModels.demoDecrypted.map((item) => {
      const entries = Object.entries(item.models).map(([mName, stats]) => ({
        name: mName,
        weight: Number(stats.pct || 0),
        chipText: mName + " " + Number(stats.pct || 0).toFixed(1) + "% (" + (stats.steps || 0) + t("stepsUnit") + ")",
      }));
      const totalWeight = entries.reduce((s, e) => s + e.weight, 0);
      const totalSteps = Object.values(item.models).reduce((s, x) => s + Number(x.steps || 0), 0);
      return { item, entries, totalWeight, totalSteps };
    });
    const maxWeight = Math.max(1, ...demoRows.map((r) => r.totalWeight));
    for (const r of demoRows) {
      const who = memberNameMap.get(r.item.accountBlindId) || shortHex(r.item.accountBlindId);
      host.appendChild(
        buildModelDistributionRow(
          who + " · " + formatBucketShortLabel(r.item.bucketId),
          r.totalWeight.toFixed(1) + "% · " + r.totalSteps + t("stepsUnit"),
          r.entries,
          maxWeight,
        ),
      );
    }
    appendRankings();
    return;
  }

  // Real Owner Master Key ECDH P-256 Unsealing with Multi-Device Aggregation (\`B-25\`)
  const sealedItems = appState.ownerModels?.items || [];
  let unsealedCount = 0;
  if (vaultState.adminEcdhPrivateKey && sealedItems.length > 0) {
    const grouped = new Map();
    for (const item of sealedItems.slice(0, 48)) {
      const aad = AAD_BUILDERS.ownerModelSummary(familyId, item.accountBlindId, item.bucketId, item.scopeKey);
      const plain = await unsealWithOwnerPrivateKey(vaultState.adminEcdhPrivateKey, item.sealedModelBlob, aad);
      if (plain && plain.models) {
        unsealedCount += 1;
        const gk = item.accountBlindId + "|" + item.bucketId + "|" + item.scopeKey;
        const agg = grouped.get(gk) || { accountBlindId: item.accountBlindId, bucketId: item.bucketId, scopeKey: item.scopeKey, models: {} };
        for (const [mName, s] of Object.entries(plain.models)) {
          const prev = agg.models[mName] || { costMicroUsd: 0, steps: 0 };
          prev.costMicroUsd += Number(s.costMicroUsd || 0);
          prev.steps += Number(s.steps || 0);
          agg.models[mName] = prev;
        }
        grouped.set(gk, agg);
      }
    }
    const aggRows = Array.from(grouped.values()).map((agg) => {
      const entries = Object.entries(agg.models).map(([mName, s]) => ({
        name: mName,
        weight: Math.max(1, Number(s.costMicroUsd || s.steps || 0)),
        chipText: mName + " " + formatUsdFromMicro(s.costMicroUsd) + " (" + s.steps + t("stepsUnit") + ")",
      }));
      const totalWeight = entries.reduce((sum, e) => sum + e.weight, 0);
      return { agg, entries, totalWeight };
    });
    const maxWeight = Math.max(1, ...aggRows.map((r) => r.totalWeight));
    for (const r of aggRows) {
      const who = memberNameMap.get(r.agg.accountBlindId) || shortHex(r.agg.accountBlindId);
      host.appendChild(
        buildModelDistributionRow(
          who + " · " + formatBucketShortLabel(r.agg.bucketId),
          r.agg.scopeKey,
          r.entries,
          maxWeight,
        ),
      );
    }
  }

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
          sorted.map(([mName, micro]) => ({ name: mName, weight: micro, chipText: mName + " " + formatUsdFromMicro(micro) })),
          totalMicro,
        ),
      );
    }
  }

  if (unsealedCount === 0) host.appendChild(el("div", "empty-hint", t("modelsLockedHint")));

  appendRankings();
}

async function renderEventsTable(familyId, memberNameMap) {
  const tbody = document.getElementById("events-tbody");
  const prevBtn = document.getElementById("btn-events-prev");
  const nextBtn = document.getElementById("btn-events-next");
  const pageLbl = document.getElementById("events-page-label");
  if (prevBtn) prevBtn.disabled = appState.eventsPageStack.length === 0;
  if (nextBtn) nextBtn.disabled = !appState.eventsNextCursor;
  if (pageLbl) pageLbl.textContent = t("pageLabelFmt").replace("{n}", String(appState.eventsPageStack.length + 1));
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
    const tdTime = el("td", "mono", formatLocalDateTime(ev.occurredMinuteMs));
    tdTime.setAttribute("title", new Date(ev.occurredMinuteMs).toISOString());
    tdTime.setAttribute("data-label", t("thEvTime"));
    tr.appendChild(tdTime);

    const tdMem = el("td", "", memberNameMap.get(ev.accountBlindId) || t("blindPrefix") + shortHex(ev.accountBlindId));
    tdMem.setAttribute("data-label", t("thEvMember"));
    tr.appendChild(tdMem);

    const tdB = el("td", "", formatBucketShortLabel(ev.bucketId));
    tdB.setAttribute("data-label", t("thEvBucket"));
    tr.appendChild(tdB);

    const tdTok = el("td", "mono", formatCompactTokens(ev.totalTokens) + " · " + formatUsdFromMicro(ev.costMicroUsd));
    tdTok.setAttribute("data-label", t("thEvTokensCost"));
    tr.appendChild(tdTok);

    const tdDet = el("td");
    tdDet.setAttribute("data-label", t("thEvDetail"));
    const srcBadge = formatPricingSourceBadge(
      ev.pricingSource || (ev.pricingStatus === "provisional_priced" ? "provisional_fallback" : "official_table"),
    );
    const priceTag = ev.pricingStatus === "provisional_priced" ? t("pricingProvisional") : t("pricingPriced");
    let detailStr = priceTag + " · " + srcBadge.text;
    if (ev.e2eeDetailBlob) {
      if (vaultState.unlocked && vaultState.familyId === familyId) {
        const decEv = await decryptE2eeObject(
          vaultState.kE2ee,
          AAD_BUILDERS.eventDetail(familyId, ev.accountBlindId, ev.eventId, ev.occurredMinuteMs),
          ev.e2eeDetailBlob,
        );
        if (decEv && decEv.model) detailStr = decEv.model + " (" + priceTag + " · " + srcBadge.text + ")";
      } else {
        detailStr = priceTag + " · " + srcBadge.text + " · " + t("eventBlobLocked");
      }
    }
    tdDet.textContent = detailStr;
    tr.appendChild(tdDet);
    tbody.appendChild(tr);
  }
}

// ============================================================================
// Live Data Loading & All Action Handlers
// ============================================================================
// Independent, memory-only authorizations. Never reuse the primary dashboard
// headers, decryption keys, member session or device identity for a second family.
const familyViews = new Map();
// Keep a status across device list re-renders, never across sign-out or family changes.
const deviceRefreshes = new Map();
function clearDeviceRefreshes() {
  for (const op of deviceRefreshes.values()) clearTimeout(op.timer);
  deviceRefreshes.clear();
}
function attachDeviceRefresh(button, familyId, deviceId, statusEl = null) {
  const key = familyId + "/" + deviceId;
  function paint(op) {
    const view = formatDeviceRefreshState(op.status, op.failureReason, op.sampleObservedAtMs, appState.locale);
    op.button.disabled = view.disabled;
    op.button.textContent = view.label;
    if (op.statusEl) {
      op.statusEl.textContent = view.label;
      op.statusEl.className = "pill " + view.pillCls + " device-refresh-status mono";
      op.statusEl.classList.remove("is-hidden");
    }
  }
  const last = deviceRefreshes.get(key);
  if (last) {
    last.button = button;
    last.statusEl = statusEl;
    paint(last);
  }
  button.onclick = async () => {
    const op = { button, statusEl, status: "sending", failureReason: null, sampleObservedAtMs: null, timer: null };
    deviceRefreshes.set(key, op);
    paint(op);
    const current = () =>
      deviceRefreshes.get(key) === op &&
      appState.summary?.family?.familyId === familyId &&
      appState.summary?.viewer?.role === "admin" &&
      !appState.isDemo;
    const send = (body) =>
      apiFetch("/api/v1/dashboard/devices", {
        method: "POST",
        body: JSON.stringify({ deviceId, ...body }),
        signal: AbortSignal.timeout(8000),
      });
    try {
      const result = await send({ action: "request_refresh" });
      if (!current()) return;
      if (!result.delivered) {
        op.status = result.status || result.reason || "unavailable";
        op.failureReason = result.failureReason || result.reason || null;
        paint(op);
        return;
      }
      op.status = result.status || "queued";
      paint(op);
      if (!result.requestId) {
        op.status = "unavailable";
        paint(op);
        return;
      }
      // Poll until terminal state (queued -> running -> completed | failed | expired)
      const pollDelays = [2000, 3000, 5000, 6000, 8000, 10000, 12000, 15000, 15000, 20000, 24000];
      for (const delay of pollDelays) {
        await new Promise((resolve) => {
          op.timer = setTimeout(resolve, delay);
        });
        if (!current()) return;
        const receipt = await send({ action: "refresh_status", requestId: result.requestId });
        if (!current()) return;
        const matched = !receipt.requestId || receipt.requestId === result.requestId;
        op.status = matched ? (receipt.status || "unavailable") : "unavailable";
        op.failureReason = receipt.failureReason || null;
        op.sampleObservedAtMs = receipt.sampleObservedAtMs || receipt.completedAtMs || null;
        paint(op);
        if (op.status === "completed") {
          void loadLiveDashboard(true);
          return;
        }
        if (op.status !== "queued" && op.status !== "pending" && op.status !== "running") {
          return;
        }
      }
      op.status = "expired";
    } catch {
      op.status = "unavailable";
      op.failureReason = "sync_failed";
    }
    if (current()) paint(op);
  };
}
let viewsEpoch = 0;
function clearFamilyViews() {
  ++viewsEpoch;
  for (const record of familyViews.values()) { clearTimeout(record.timer); record.abort?.abort(); }
  familyViews.clear();
  document.getElementById("family-view-list")?.replaceChildren();
  const output = document.getElementById("view-code");
  if (output) output.textContent="";
  const key = document.getElementById("view-family-key");
  if (key) key.value = "";
  const status = document.getElementById("family-view-status");
  if (status) status.textContent = "";
}
async function updateFamilyView(id, record) {
  if (document.hidden || document.visibilityState === "hidden") return;
  const zh = appState.locale === "zh-CN";
  const status = document.getElementById("family-view-status");
  record.abort?.abort();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  record.abort = controller;
  const current = () => familyViews.get(id) === record && record.abort === controller;
  try {
    const resp = await fetch("/api/v1/dashboard/usage-preview",{redirect:"error",cache:"no-store",signal:controller.signal,
      headers:{"X-Agy-View-Code":record.code,"X-Agy-View-Family":id,Accept:"application/json"}});
    const data = await resp.json();
    if (!current()) return;
    if (!resp.ok || data.familyId !== id) throw new Error("authorization");
    const card = record.card;
    card.replaceChildren(el("strong","mono",id.slice(0,8)+"…"+id.slice(-6)));
    card.appendChild(el("span","meta-note",data.todayKey+" · "+data.tokens+" tokens · "+data.steps+(zh?" 步":" steps")));
    card.appendChild(el("span","meta-note",(zh?"查询时间 ":"Fetched ")+formatLocalDateTime(data.serverTimeMs)));
    for (const b of data.buckets || []) {
      const stale = data.serverTimeMs-b.updatedAtMs > 900000;
      card.appendChild(el("span","meta-note",b.bucketId+" · "+(b.remainingPpm/10000).toFixed(1)+"% · "+
        formatLocalDateTime(b.updatedAtMs)+(stale?(zh?" · 已过期":" · stale"):"")));
    }
    const refresh = el("button","btn btn--ghost btn--sm",zh?"重新核对":"Refresh");
    refresh.type="button";
    refresh.onclick=()=>updateFamilyView(id,record);
    const remove = el("button","btn btn--ghost btn--sm",zh?"移除":"Remove");
    remove.type="button";
    remove.onclick=()=>{ familyViews.delete(id); clearTimeout(record.timer); record.abort?.abort(); card.remove(); };
    card.append(refresh,remove);
    clearTimeout(record.timer);
    record.card.hidden = false;
    record.timer=setTimeout(()=>{if(current() && document.visibilityState !== "hidden") void updateFamilyView(id,record);},60000);
    status.textContent="";
  } catch {
    if (!current()) return;
    record.card.remove();
    familyViews.delete(id);
    status.textContent=zh?"无法确认授权或网络不可用，已移除该家庭的数据。":"Unable to verify access. This view was cleared.";
  } finally { clearTimeout(timeout); }
}
function bindFamilyViews() {
  window.addEventListener("pagehide", clearDeviceRefreshes);
  for (const action of ["issue","revoke"]) {
    const button = document.getElementById(action+"-view");
    button?.addEventListener("click",async()=>{
      if (appState.isDemo || appState.summary?.viewer?.role!=="admin") return;
      const id = appState.summary.family.familyId;
      const output = document.getElementById("view-code");
      output.textContent="";
      button.disabled=true;
      try {
        const result=await apiFetch("/api/v1/dashboard/view-access",{method:"POST",body:JSON.stringify({action})});
        if (id!==appState.summary?.family?.familyId || id!==result.familyId) return;
        output.textContent=result.code || (appState.locale==="zh-CN"?"已撤销":"Revoked");
        setTimeout(()=>{if (output.textContent===result.code) output.textContent="";},60000);
      } catch (error) { showBanner(error.message,"warn"); }
      finally { button.disabled=false; }
    });
  }
  const panel = document.getElementById("family-views");
  panel?.addEventListener("toggle",()=>{
    document.getElementById("th-family")?.setAttribute("aria-expanded",String(panel.open));
    if(!panel.open) clearFamilyViews();
  });
  window.addEventListener("pagehide",clearFamilyViews);
  document.getElementById("family-view-form")?.addEventListener("submit",async event=>{
    event.preventDefault();
    const idInput=document.getElementById("view-family-id");
    const keyInput=document.getElementById("view-family-key");
    const id=idInput.value.trim().toLowerCase();
    const key=keyInput.value.trim();
    keyInput.value="";
    const epoch=viewsEpoch;
    const status=document.getElementById("family-view-status");
    const zh=appState.locale==="zh-CN";
    if (appState.isDemo || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id) ||
        id === appState.summary?.family?.familyId || familyViews.size >= 8 || familyViews.has(id)) {
      status.textContent=zh?"请在正式看板输入其他家庭的有效 ID，最多 8 个。":"Enter a different valid ID on the live dashboard (max 8).";
      return;
    }
    try {
      if (!/^fcv1-[a-f0-9-]{36}$/.test(key)) throw new Error("invalid_code");
      if (viewsEpoch !== epoch || !panel.open || familyViews.has(id) || familyViews.size>=8) return;
      const record={code:key,card:el("div","device-chip",zh?"核对中…":"Checking…")};
      familyViews.set(id,record);
      document.getElementById("family-view-list").appendChild(record.card);
      idInput.value="";
      await updateFamilyView(id,record);
    } catch { if (viewsEpoch===epoch) status.textContent=zh?"无法核对家庭。":"Unable to verify family."; }
  });
}

function readSiteAdminFamilyAliases() {
  try {
    if (typeof localStorage === "undefined") return {};
    const raw = localStorage.getItem(FAMILY_LOCAL_ALIASES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function writeSiteAdminFamilyAlias(familyId, label) {
  try {
    if (typeof localStorage === "undefined") return;
    const map = readSiteAdminFamilyAliases();
    const clean = String(label || "").trim().slice(0, 32);
    if (clean) map[familyId] = clean;
    else delete map[familyId];
    localStorage.setItem(FAMILY_LOCAL_ALIASES_KEY, JSON.stringify(map));
  } catch { /* ignore */ }
}

function switchSiteAdminFamily(nextId) {
  const clean = String(nextId || "").trim().toLowerCase();
  if (!clean || clean === appState.selectedAdminFamilyId) return;
  resetFamilyScopedStateForSwitch();
  appState.selectedAdminFamilyId = clean;
  void loadLiveDashboard(true);
}

function renderSiteAdminFamiliesBar(activeFamilyId) {
  const sel = document.getElementById("site-admin-family-select");
  const cnt = document.getElementById("site-admin-families-count");
  const pillsHost = document.getElementById("site-admin-family-pills");
  const list = Array.isArray(appState.adminFamilies) ? appState.adminFamilies : [];
  const aliases = readSiteAdminFamilyAliases();
  const zh = appState.locale !== "en";
  if (cnt) cnt.textContent = String(list.length) + (zh ? " 个家庭" : " families");
  const chosen = appState.selectedAdminFamilyId || activeFamilyId || list[0]?.familyId || "";
  if (sel) {
    clearChildren(sel);
    list.forEach((f, idx) => {
      const opt = document.createElement("option");
      opt.value = f.familyId;
      const label = aliases[f.familyId] || (zh ? "家庭 " + (idx + 1) : "Family " + (idx + 1));
      const stats = zh
        ? f.memberCount + " 席 / " + f.activeDeviceCount + " 设备"
        : f.memberCount + " seats / " + f.activeDeviceCount + " dev";
      const keyTag = f.v2KeysConfigured ? "" : (zh ? " · 未配双密钥" : " · keys pending");
      opt.textContent = label + " · " + f.familyId.slice(0, 8) + "… (" + stats + ")" + keyTag;
      sel.appendChild(opt);
    });
    if (chosen) sel.value = chosen;
  }
  if (pillsHost) {
    clearChildren(pillsHost);
    pillsHost.classList.toggle("is-hidden", list.length <= 1 || list.length > 10);
    if (list.length > 1 && list.length <= 10) {
      list.forEach((f, idx) => {
        const label = aliases[f.familyId] || (zh ? "家庭 " + (idx + 1) : "Family " + (idx + 1));
        const isCurrent = f.familyId === chosen;
        const btn = el("button", isCurrent ? "btn btn--primary btn--sm" : "btn btn--secondary btn--sm", label + " (" + f.memberCount + "/" + f.activeDeviceCount + ")");
        btn.type = "button";
        btn.setAttribute("aria-pressed", isCurrent ? "true" : "false");
        btn.addEventListener("click", () => switchSiteAdminFamily(f.familyId));
        pillsHost.appendChild(btn);
      });
    }
  }
}

function openRenameSiteAdminFamilyModal() {
  const familyId = appState.selectedAdminFamilyId || appState.summary?.family?.familyId || "";
  if (!familyId) return;
  const aliases = readSiteAdminFamilyAliases();
  let nextLabel = aliases[familyId] || "";
  openModal({
    title: t("modalRenameFamilyAliasTitle"),
    buildBody: (body) => {
      body.appendChild(el("p", "panel__desc", t("modalRenameFamilyAliasDesc")));
      body.appendChild(el("div", "meta-note mono", t("familyIdLabel") + ": " + familyId));
      const field = el("label", "field");
      field.appendChild(el("span", "field__label", t("modalRenameFamilyAliasLabel")));
      const inp = el("input", "input");
      inp.type = "text";
      inp.maxLength = 32;
      inp.value = nextLabel;
      inp.addEventListener("input", () => { nextLabel = inp.value; });
      field.appendChild(inp);
      body.appendChild(field);
    },
    buildFooter: (foot) => {
      const cancelBtn = el("button", "btn btn--ghost", t("btnCancel"));
      cancelBtn.type = "button";
      cancelBtn.addEventListener("click", closeModal);
      const saveBtn = el("button", "btn btn--primary", t("btnSave"));
      saveBtn.type = "button";
      saveBtn.addEventListener("click", () => {
        writeSiteAdminFamilyAlias(familyId, nextLabel);
        closeModal();
        renderSiteAdminFamiliesBar(familyId);
        showBanner(t("msgFamilyAliasSaved"), "ok");
      });
      foot.appendChild(cancelBtn);
      foot.appendChild(saveBtn);
    },
  });
}

function resetFamilyScopedStateForSwitch() {
  clearDeviceRefreshes();
  clearFamilyViews();
  teardownWebSocket();
  appState.wsState = "idle";
  updateWsStatusIndicator();
  vaultState = {
    unlocked: false,
    familyId: "",
    kBlind: null,
    kE2ee: null,
    kSess: null,
    kChatBase: null,
    memberAuthProofHex: "",
    authKE2ee: null,
    dataKeyUnwrapped: false,
    epochKeys: new Map(),
    ownerUnlocked: false,
    ownerAuthProofHex: "",
    kOwnerWrap: null,
    adminEcdhPrivateKey: null,
    memberEcdhPrivateKey: null,
    memberEcdhPublicJwk: "",
    rawLoginSecret: "",
    rawLoginKind: "",
  };
  appState.summary = null;
  appState.membersData = null;
  appState.expandedMemberBlindId = "";
  appState.memberDetailCache.clear();
  appState.chatMessages = [];
  appState.chatRooms = [];
  appState.chatRoomKeyCache.clear();
  appState.chatUnreadByRoom.clear();
  appState.decryptedLedger = null;
  appState.decryptedCovenant = null;
  appState.decryptedFamilyName = "";
  appState.enrollmentCodes = [];
  appState.latestIssuedCodes = [];
  appState.violations = [];
  appState.expectedClientHashes = [];
  appState.keyVersions = [];
  appState.keyEpochs = [];
  appState.eventsLoaded = false;
  appState.events = [];
  appState.auditEvents = [];
  appState.keyringExpanded = null;
  const famField = document.getElementById("input-family-id");
  if (famField) famField.value = "";
  const passField = document.getElementById("input-passkey");
  if (passField) passField.value = "";
}

function openCreateFamilyModal() {
  const newFamilyId = crypto.randomUUID().toLowerCase();
  const initialPasskey = generateFamilyPasskey(newFamilyId);
  let adminEmail = "";
  let adminNick = appState.locale === "en" ? "Admin (Owner)" : "管理员（主账号）";
  let familyName = "";
  let adminHasAgy = true;

  openModal({
    title: t("modalNewFamilyTitle"),
    buildBody: (body) => {
      body.appendChild(el("p", "panel__desc", t("modalNewFamilyDesc")));
      const idNote = el("div", "meta-note mono", t("familyIdLabel") + ": " + newFamilyId);
      body.appendChild(idNote);

      const fEmail = el("label", "field");
      fEmail.appendChild(el("span", "field__label", t("bootEmailLabel")));
      const inpEmail = el("input", "input");
      inpEmail.type = "email";
      inpEmail.placeholder = "admin@example.com";
      inpEmail.required = true;
      inpEmail.addEventListener("input", () => { adminEmail = inpEmail.value.trim(); });
      fEmail.appendChild(inpEmail);
      body.appendChild(fEmail);

      const fNick = el("label", "field");
      fNick.appendChild(el("span", "field__label", t("bootNickLabel")));
      const inpNick = el("input", "input");
      inpNick.type = "text";
      inpNick.maxLength = 48;
      inpNick.value = adminNick;
      inpNick.addEventListener("input", () => { adminNick = inpNick.value.trim(); });
      fNick.appendChild(inpNick);
      body.appendChild(fNick);

      const fName = el("label", "field");
      fName.appendChild(el("span", "field__label", t("bootFamilyNameLabel")));
      const inpName = el("input", "input");
      inpName.type = "text";
      inpName.maxLength = 48;
      inpName.placeholder = t("bootFamilyNamePlaceholder");
      inpName.addEventListener("input", () => { familyName = inpName.value.trim(); });
      fName.appendChild(inpName);
      body.appendChild(fName);

      const fAgy = el("label", "device-chip");
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = true;
      cb.addEventListener("change", () => { adminHasAgy = cb.checked; });
      fAgy.appendChild(cb);
      fAgy.appendChild(el("span", "", t("bootAdminAntigravityLabel")));
      body.appendChild(fAgy);
    },
    buildFooter: (foot) => {
      const cancelBtn = el("button", "btn btn--ghost", t("btnCancel"));
      cancelBtn.type = "button";
      cancelBtn.addEventListener("click", closeModal);
      const createBtn = el("button", "btn btn--primary", t("btnCreateFamilySubmit"));
      createBtn.type = "button";
      createBtn.addEventListener("click", async () => {
        if (!adminEmail || !adminEmail.includes("@")) {
          showBanner(t("msgNeedValidBlindId"), "warn");
          return;
        }
        createBtn.disabled = true;
        createBtn.textContent = t("btnDerivingKey");
        try {
          const keys = await deriveFamilyKeys(initialPasskey, newFamilyId, 600000);
          const adminAccountBlindId = await computeAccountBlindId(keys.kBlind, adminEmail);
          const emailMasked = maskEmailPrefix3(adminEmail);
          const e2eeProfileBlob = await encryptE2eeObject(
            keys.kE2ee,
            AAD_BUILDERS.memberProfile(newFamilyId, adminAccountBlindId),
            {
              v: 2,
              nickname: adminNick || "Admin",
              ...(emailMasked ? { emailMasked } : {}),
              permissions: {
                antigravity: adminHasAgy,
                googleOne: true,
                youtubePremium: false,
                geminiPro: adminHasAgy,
                playFamily: false,
              },
              tags: [],
            },
          );
          await apiFetch("/api/v1/dashboard/admin/families", {
            method: "POST",
            body: JSON.stringify({
              familyId: newFamilyId,
              adminAccountBlindId,
              adminAccessPolicy: adminHasAgy ? "authorized" : "restricted",
              privacyMode: "e2ee_strict",
              e2eeProfileBlob,
            }),
          });
          resetFamilyScopedStateForSwitch();
          appState.selectedAdminFamilyId = newFamilyId;
          vaultState = {
            ...vaultState,
            unlocked: true,
            familyId: newFamilyId,
            ...keys,
            rawLoginSecret: initialPasskey,
            rawLoginKind: "family",
          };
          if (familyName) {
            const e2eeFamilyNameBlob = await encryptE2eeObject(keys.kE2ee, AAD_BUILDERS.familyName(newFamilyId), { name: familyName });
            await apiFetch("/api/v1/dashboard/family-ledger", {
              method: "PUT",
              body: JSON.stringify({ e2eeFamilyNameBlob }),
            }).catch(() => {});
          }
          closeModal();
          showBanner(t("msgFamilyCreatedOk"), "ok");
          openMandatoryBackupModal({
            familyId: newFamilyId,
            familyKey: initialPasskey,
            keyVersion: 1,
            onAck: async () => { await loadLiveDashboard(true); },
          });
        } catch (err) {
          createBtn.disabled = false;
          createBtn.textContent = t("btnCreateFamilySubmit");
          showBanner(t("msgFamilyCreateFail") + err.message, "danger");
        }
      });
      foot.appendChild(cancelBtn);
      foot.appendChild(createBtn);
    },
  });
}

async function fetchFamilyInfoQuiet() {
  try {
    const resp = await fetch("/api/v1/dashboard/family-info", { headers: { Accept: "application/json" }, redirect: "error" });
    if (resp.ok) {
      appState.familyInfo = await resp.json();
      const multi = Boolean(appState.familyInfo.requiresFamilyId);
      document.getElementById("btn-toggle-legacy-family-id")?.classList.toggle("is-hidden", !multi);
      if (!multi) {
        document.getElementById("login-family-selector")?.classList.add("is-hidden");
      }
      const famInput = document.getElementById("input-family-id");
      if (famInput && !famInput.value && appState.familyInfo?.familyId) {
        famInput.value = appState.familyInfo.familyId;
      }
    }
  } catch { /* offline */ }
}

async function decryptFamilyLedgerBlobs(familyId) {
  const blobs = appState.familyLedgerBlobs || {};
  if (!vaultState.unlocked || vaultState.familyId !== familyId) return;
  if (blobs.e2eeLedgerBlob) {
    const decL = await decryptE2eeObject(vaultState.kE2ee, AAD_BUILDERS.familyLedger(familyId), blobs.e2eeLedgerBlob);
    if (decL) appState.decryptedLedger = decL;
  }
  if (blobs.e2eeCovenantBlob) {
    const decC = await decryptE2eeObject(vaultState.kE2ee, AAD_BUILDERS.familyCovenant(familyId), blobs.e2eeCovenantBlob);
    if (decC) appState.decryptedCovenant = decC;
  }
  const fnBlob = blobs.e2eeFamilyNameBlob || appState.summary?.family?.e2eeFamilyNameBlob;
  if (fnBlob) {
    const decN = await decryptE2eeObject(vaultState.kE2ee, AAD_BUILDERS.familyName(familyId), fnBlob);
    if (decN && typeof decN.name === "string") appState.decryptedFamilyName = decN.name;
  }
}

async function loadLiveDashboard(quiet = false) {
  const generation = ++dashboardGeneration;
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
    if (generation !== dashboardGeneration) return;
    appState.needsAdminAuth = false;
    const banner = document.getElementById("status-banner");
    if (banner?.textContent === t("msgTokenSaved")) banner.classList.add("is-hidden");
    if (summary.needsBootstrap) {
      appState.needsBootstrap = true;
      appState.summary = null;
      const famInput = document.getElementById("input-family-id");
      if (famInput && !famInput.value) famInput.value = crypto.randomUUID();
      const passInput = document.getElementById("input-passkey");
      if (passInput && !passInput.value) {
        passInput.value = generateFamilyPasskey(famInput?.value || "");
        passInput.type = "password";
      }
      await renderAll();
      return;
    }

    appState.needsBootstrap = false;
    if (summary?.authScope === "admin_token") {
      appState.authMode = "admin_token";
      if (!appState.selectedAdminFamilyId && summary?.family?.familyId) {
        appState.selectedAdminFamilyId = summary.family.familyId;
      }
      try {
        const listRes = await apiFetch("/api/v1/dashboard/admin/families");
        if (generation === dashboardGeneration && Array.isArray(listRes?.families)) {
          appState.adminFamilies = listRes.families;
        }
      } catch { /* ignore */ }
    }
    const returnedFamilyId = summary?.family?.familyId;
    if (vaultState.familyId && returnedFamilyId && vaultState.familyId !== returnedFamilyId) {
      await zeroizeVaultAndSignOut("keyGroupMismatch");
      return;
    }
    appState.summary = summary;
    if (summary?.policySyncReceipt) {
      appState.lastPolicySyncReceipt = summary.policySyncReceipt;
    }
    appState.slotQueue = summary?.liveState?.slotQueue || [];
    appState.minClientVersion = summary?.minClientVersion ?? null;
    appState.forensicsSummary = summary?.forensicsSummary ?? null;
    if (Array.isArray(summary?.keyEpochs)) {
      appState.keyEpochs = summary.keyEpochs;
    }
    const isAdmin = summary?.viewer?.role === "admin";
    const familyId = summary?.family?.familyId || "";

    // Post-auth wrappedDataKeyBlob unwrap (closed unauth offline cracking oracle!)
    await unwrapPostAuthDataKeyEnvelope(familyId, summary);

    if (isAdmin && vaultState.ownerUnlocked && vaultState.kOwnerWrap && !vaultState.unlocked && summary.wrappedFamilyKeyForOwnerBlob) {
      const unwrappedFam = await unwrapSecretWithOwnerKey(
        vaultState.kOwnerWrap,
        familyId,
        "owner_family_key",
        summary.wrappedFamilyKeyForOwnerBlob,
      );
      if (unwrappedFam && unwrappedFam.familyKey) {
        const famKeys = await deriveFamilyKeys(unwrappedFam.familyKey, familyId, 600000);
        vaultState = { ...vaultState, unlocked: true, familyId, ...famKeys, dataKeyUnwrapped: true };
        await unwrapPostAuthDataKeyEnvelope(familyId, summary);
      }
    }

    const reqs = [
      apiFetch("/api/v1/dashboard/members"),
      summary.viewerAccessPolicy === "restricted" && !isAdmin ? Promise.resolve({ grants: [], requiresAuthorizedSeatClaim: true }) : apiFetch("/api/v1/dashboard/grants"),
      apiFetch("/api/v1/dashboard/chat/rooms"),
      apiFetch("/api/v1/dashboard/family-ledger"),
      apiFetch("/api/v1/dashboard/voting-settings"),
      apiFetch("/api/v1/dashboard/violations?limit=50"),
    ];
    if (isAdmin) {
      reqs.push(apiFetch("/api/v1/dashboard/trends"));
      reqs.push(apiFetch("/api/v1/dashboard/owner/models"));
      reqs.push(apiFetch("/api/v1/dashboard/webhooks"));
      reqs.push(apiFetch("/api/v1/dashboard/price-catalog"));
      reqs.push(apiFetch("/api/v1/dashboard/enrollment-codes"));
      reqs.push(apiFetch("/api/v1/dashboard/audit-events?limit=25"));
      reqs.push(apiFetch("/api/v1/dashboard/keys/versions"));
      reqs.push(apiFetch("/api/v1/dashboard/integrity-hashes"));
    }

    const modules = ["members", "grants", "chat", "ledger", "voting", "violations", "trends", "models", "webhooks", "prices", "enrollment", "audit", "keys", "integrity"];
    const settled = await Promise.allSettled(reqs);
    if (generation !== dashboardGeneration) return;
    const failed = settled.flatMap((r, i) => r.status === "rejected" ? [modules[i]] : []);
    if (failed.length) {
      throw new Error((appState.locale === "en" ? "Refresh failed. Retry with Refresh: " : "刷新失败，请点刷新重试：") + failed.join(", "));
    }
    const results = settled.map(r => r.value);
    appState.lastSyncedAtMs = Date.now();
    appState.membersData = results[0];
    appState.grants = results[1]?.grants || [];
    appState.requiresAuthorizedSeatClaim = Boolean(results[1]?.requiresAuthorizedSeatClaim);
    appState.chatRooms = results[2]?.rooms || [];
    appState.chatFamilyMembers = results[2]?.familyMembers || [];
    appState.familyLedgerBlobs = {
      e2eeLedgerBlob: results[3]?.e2eeLedgerBlob ?? null,
      e2eeCovenantBlob: results[3]?.e2eeCovenantBlob ?? null,
      e2eeFamilyNameBlob: results[3]?.e2eeFamilyNameBlob ?? null,
    };
    appState.votingSettings = {
      votingQuorumMode: results[4]?.votingQuorumMode || "all",
      votingTtlMinutes: results[4]?.votingTtlMinutes || 30,
    };
    appState.violations = Array.isArray(results[5]?.violations)
      ? results[5].violations
      : (summary?.liveState?.recentViolations || []);

    await decryptFamilyLedgerBlobs(familyId);

    if (isAdmin) {
      appState.trends = results[6] || null;
      appState.ownerModels = results[7] || null;
      appState.webhooks = results[8]?.webhooks || [];
      appState.priceCatalog = results[9] || { priceCatalogVersion: 1, entries: [] };
      appState.enrollmentCodes = results[10]?.codes || [];
      appState.auditEvents = results[11]?.events || [];
      appState.auditNextCursor = results[11]?.nextBeforeMs
        ? { beforeMs: results[11].nextBeforeMs, beforeEventId: results[11].nextBeforeEventId || "" }
        : null;
      appState.keyVersions = results[12]?.versions || [];
      appState.expectedClientHashes = Array.isArray(results[13]?.expectedClientHashes)
        ? results[13].expectedClientHashes
        : [];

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
      appState.webhooks = [];
      appState.enrollmentCodes = [];
      appState.auditEvents = [];
      appState.keyVersions = [];
      appState.expectedClientHashes = [];
    }

    if (generation !== dashboardGeneration) return;
    if (appState.chatRooms.length > 0) {
      if (!appState.activeChatRoomId || !appState.chatRooms.some((r) => r.roomId === appState.activeChatRoomId)) {
        appState.activeChatRoomId = appState.chatRooms[0].roomId;
      }
      const request = ++chatRequest;
      const room = appState.activeChatRoomId;
      const messageCount = appState.chatMessages.length;
      const msgRes = await apiFetch(
        "/api/v1/dashboard/chat/messages?roomId=" + encodeURIComponent(appState.activeChatRoomId),
      );
      if (generation !== dashboardGeneration || request !== chatRequest || room !== appState.activeChatRoomId) return;
      const received = msgRes.messages || [];
      const incoming = appState.chatMessages.slice(messageCount).filter(m => m.roomId === room && !received.some(r => r.msgId === m.msgId));
      appState.chatMessages = received.concat(incoming);
    } else {
      appState.activeChatRoomId = null;
      appState.chatMessages = [];
    }

    if (!quiet || !appState.ws) connectDashboardWebSocket();
    await renderAll();
  } catch (err) {
    if (generation !== dashboardGeneration) return;
    if (
      err.status === 401 || err.status === 403 ||
      err.errorCode === "missing_access_jwt" ||
      err.errorCode === "admin_token_required" ||
      err.errorCode === "invalid_admin_token" ||
      err.errorCode === "invalid_family_key_proof" ||
      err.errorCode === "invalid_owner_key_proof"
    ) {
      clearDeviceRefreshes();
      clearFamilyViews();
      appState.needsAdminAuth = true;
      appState.needsBootstrap = false;
      appState.summary = null;
      teardownWebSocket();
      appState.wsState = "idle";
      if (
        err.errorCode === "invalid_admin_token" ||
        err.errorCode === "invalid_family_key_proof" ||
        err.errorCode === "invalid_owner_key_proof"
      ) {
        writeSessionAdminToken("");
        if (err.errorCode === "invalid_family_key_proof" || err.errorCode === "invalid_owner_key_proof") {
          vaultState.unlocked = false;
          vaultState.memberAuthProofHex = "";
          vaultState.authKE2ee = null;
          vaultState.dataKeyUnwrapped = false;
          vaultState.ownerUnlocked = false;
          vaultState.ownerAuthProofHex = "";
          vaultState.kOwnerWrap = null;
        }
        const reason = err.errorCode === "invalid_family_key_proof" ? "wrongFamilyKey"
          : err.errorCode === "invalid_owner_key_proof" ? "wrongOwnerKey" : "msgInvalidAdminToken";
        showBanner(t(reason), "danger");
      } else {
        showBanner(needsLoginKeys(appState.familyInfo) ? t("keysPending") : appState.familyInfo?.needsBootstrap ? t("authBootGuideSub") : t("msgEnterAdminToken"), "warn");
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
      g.myVote = vote;
      if (vote === "approve") g.approveCount += 1;
      else g.rejectCount += 1;
      if (g.approveCount >= g.requiredApprovals) g.status = "approved";
    }
    showBanner(t("msgGrantDemoOk"), "ok");
    await renderAll();
    return;
  }
  try {
    await apiFetch("/api/v1/dashboard/grants", { method: "POST", body: JSON.stringify({ op: "vote", grantId, vote }) });
    showBanner(t("msgGrantLiveOk"), "ok");
    await loadLiveDashboard(true);
  } catch (err) {
    showBanner(t("msgGrantFail") + err.message, "danger");
  }
}

async function handleGrantWithdraw(grantId) {
  if (appState.isDemo) {
    const g = appState.grants.find((x) => x.grantId === grantId);
    if (g) g.status = "withdrawn";
    showBanner(t("msgGrantWithdrawn"), "ok");
    await renderAll();
    return;
  }
  try {
    await apiFetch("/api/v1/dashboard/grants/" + encodeURIComponent(grantId) + "/withdraw", {
      method: "POST",
      body: "{}",
    });
    showBanner(t("msgGrantWithdrawn"), "ok");
    await loadLiveDashboard(true);
  } catch (err) {
    showBanner(t("msgGrantFail") + err.message, "danger");
  }
}

async function handleAdminDecideGrant(grantId, decision) {
  if (appState.isDemo) {
    const g = appState.grants.find((x) => x.grantId === grantId);
    if (g) g.status = decision;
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
    await loadLiveDashboard(true);
  } catch (err) {
    showBanner(t("msgGrantFail") + err.message, "danger");
  }
}

async function handleSlotQueueAction(payload) {
  if (appState.isDemo) {
    const nowMs = Date.now();
    if (payload.op === "reserve") {
      appState.slotQueue.push({
        queueId: crypto.randomUUID(),
        accountBlindId: appState.summary?.viewer?.accountBlindId || "",
        bucketId: payload.bucketId || "3p-5h",
        workloadKind: payload.workloadKind || "heavy_swarm",
        status: "waiting",
        reservedFromMs: nowMs,
        reservedUntilMs: nowMs + (payload.durationMinutes || 30) * 60_000,
        graceRequestedAtMs: null,
        isOwn: true,
      });
      showBanner(t("msgSlotReserved"), "ok");
    } else if (payload.op === "release") {
      appState.slotQueue = appState.slotQueue.filter((x) => x.queueId !== payload.queueId);
      showBanner(t("msgSlotReleased"), "ok");
    } else if (payload.op === "request_grace") {
      showBanner(t("msgSlotGraceSent"), "ok");
    }
    renderSlotQueue();
    return;
  }
  try {
    const res = await apiFetch("/api/v1/dashboard/slot-queue", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    if (Array.isArray(res.slotQueue)) appState.slotQueue = res.slotQueue;
    const msgKey =
      payload.op === "reserve" ? "msgSlotReserved" : payload.op === "release" ? "msgSlotReleased" : "msgSlotGraceSent";
    showBanner(t(msgKey), "ok");
    renderSlotQueue();
  } catch (err) {
    showBanner(t("msgApiStatusPrefix") + err.message, "danger");
  }
}

async function handleRevokeEnrollCode(codeHash) {
  if (appState.isDemo) {
    appState.enrollmentCodes = appState.enrollmentCodes.map((c) =>
      c.codeHash === codeHash ? { ...c, status: "revoked" } : c,
    );
    showBanner(t("msgEnrollRevoked"), "ok");
    renderEnrollmentPanel(appState.summary?.family?.familyId, lastMemberNameMap);
    return;
  }
  try {
    await apiFetch("/api/v1/dashboard/enrollment-codes/" + encodeURIComponent(codeHash), { method: "DELETE" });
    showBanner(t("msgEnrollRevoked"), "ok");
    await loadLiveDashboard(true);
  } catch (err) {
    showBanner(t("msgEnrollFail") + err.message, "danger");
  }
}

function populate4BucketPolicyInputs(policiesList) {
  ensureV082PolicyFormControls();
  const polMap = new Map((policiesList || []).map((p) => [p.bucketId, p]));
  const activeAuthCount = (appState.membersData?.members || []).filter(
    (m) => m.accessPolicy === "authorized" && (m.status || "active") === "active",
  ).length;
  const fallbackPct = activeAuthCount > 4 ? Math.round((100 / activeAuthCount) * 100) / 100 : 25;
  for (const spec of BUCKET_POLICY_DOM_SPEC) {
    const p = polMap.get(spec.bucketId);
    const allocPpm = p ? Number(p.allocatedPpm ?? 250_000) : Math.round(fallbackPct * 10_000);
    const allocMode = p?.allocationMode || (p ? (allocPpm <= 0 ? "excluded" : "fixed") : "auto");
    const allocPct = Math.round((allocPpm / 10_000) * 100) / 100;
    const burstPct = p ? Math.round((Number(p.burstMaxPpm ?? 350_000) / 10_000) * 100) / 100 : Math.max(allocPct, 35);
    const freezePct = p ? Math.round(Number(p.elasticFreezeFloorPpm ?? 600_000) / 10_000) : 60;
    const tailBurstPct = p
      ? Math.round((Number(p.tailBurstMaxPpm ?? Math.max(Number(p.burstMaxPpm ?? 350_000), 400_000)) / 10_000) * 100) / 100
      : Math.max(burstPct, 40);
    const tailFloorPct = p ? Math.round(Number(p.tailPoolFloorPpm ?? 500_000) / 10_000) : 50;
    const tailMins = p && p.tailWindowMinutes != null ? Number(p.tailWindowMinutes) : spec.defTailMins;
    const hardBlock = p && p.hardBlockEnabled != null ? Boolean(p.hardBlockEnabled) : true;

    const modeSel = document.getElementById(spec.modeId);
    if (modeSel) modeSel.value = allocMode;

    const setVal = (id, v) => {
      const n = document.getElementById(id);
      if (n) n.value = String(v);
    };
    setVal(spec.allocId, allocMode === "excluded" ? 0 : allocPct);
    setVal(spec.burstId, allocMode === "excluded" ? 0 : Math.max(allocPct, burstPct));
    setVal(spec.freezeId, freezePct);
    setVal(spec.tailBurstId, allocMode === "excluded" ? 0 : Math.max(allocPct, tailBurstPct));
    setVal(spec.tailFloorId, tailFloorPct);
    setVal(spec.tailMinsId, tailMins);
    const hbEl = document.getElementById(spec.hardBlockId);
    if (hbEl) hbEl.checked = hardBlock;
  }
  const effSel = document.getElementById("member-policy-effective-mode");
  if (effSel) effSel.value = "next_window";
}

function fillRecommendedElasticDefaults() {
  populate4BucketPolicyInputs([]);
  update4BucketPolicySums(true);
  showBanner(t("msgRecommendedPolicyFilled"), "ok");
}

function openBatchFamilyPolicyDrawer() {
  const members = appState.membersData?.members || [];
  const authMembers = members.filter((m) => m.accessPolicy === "authorized" && (m.status || "active") === "active");
  if (authMembers.length === 0) {
    showBanner(t("msgBatchPolicyNoAuth"), "warn");
    return;
  }
  const form = document.getElementById("form-add-member");
  if (!form) return;
  resetMemberFormDrawer();
  appState.batchPolicyOnly = true;
  appState.editingMemberBlindId = authMembers[0].accountBlindId;
  document.getElementById("member-identity-fields-wrap")?.classList.add("is-hidden");
  const titleEl = document.getElementById("member-form-mode-title");
  if (titleEl) titleEl.textContent = t("memberFormTitleBatch");
  const batchCb = document.getElementById("member-policy-apply-all");
  if (batchCb) {
    batchCb.checked = true;
    batchCb.disabled = true;
  }
  populate4BucketPolicyInputs(authMembers[0].policies || []);
  update4BucketPolicySums();
  form.classList.remove("is-hidden");
  form.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function openMemberEditDrawer(member, decryptedNickname) {
  const form = document.getElementById("form-add-member");
  if (!form) return;
  appState.batchPolicyOnly = false;
  document.getElementById("member-identity-fields-wrap")?.classList.remove("is-hidden");
  const batchCb = document.getElementById("member-policy-apply-all");
  if (batchCb) {
    batchCb.checked = false;
    batchCb.disabled = false;
  }
  appState.editingMemberBlindId = member.accountBlindId;
  const prof = lastMemberProfileMap.get(member.accountBlindId) || normalizeMemberProfile(null, member.accessPolicy);
  appState.editingMemberPrevEmailMasked = prof.emailMasked || "";
  form.classList.remove("is-hidden");
  const titleEl = document.getElementById("member-form-mode-title");
  if (titleEl) titleEl.textContent = t("memberFormTitleEdit") + " · " + decryptedNickname;
  const emailIn = document.getElementById("member-email-local");
  const maskedPreview = document.getElementById("member-email-masked-preview");
  const blindIn = document.getElementById("member-blind-id");
  const nickIn = document.getElementById("member-nickname");
  const polSel = document.getElementById("member-access-policy");
  const roleSel = document.getElementById("member-role");
  const stSel = document.getElementById("member-status");
  const expIn = document.getElementById("member-expires-date");

  if (emailIn) emailIn.value = "";
  if (maskedPreview) {
    maskedPreview.textContent = prof.emailMasked ? t("memberEmailMaskedPrefix") + prof.emailMasked : "";
  }
  if (blindIn) { blindIn.value = member.accountBlindId; blindIn.readOnly = true; }
  if (nickIn) nickIn.value = decryptedNickname.startsWith(t("blindPrefix")) ? "" : decryptedNickname;
  if (polSel) polSel.value = member.accessPolicy || "authorized";
  if (roleSel) roleSel.value = member.role || "member";
  if (stSel) stSel.value = member.status || "active";
  if (expIn) expIn.value = member.expiresAtMs ? formatLocalDateKey(member.expiresAtMs) : "";

  const setCb = (id, checked) => {
    const cb = document.getElementById(id);
    if (cb) cb.checked = Boolean(checked);
  };
  setCb("perm-antigravity", member.accessPolicy !== "restricted");
  setCb("perm-googleOne", prof.permissions.googleOne);
  setCb("perm-youtubePremium", prof.permissions.youtubePremium);
  setCb("perm-geminiPro", prof.permissions.geminiPro);
  setCb("perm-playFamily", prof.permissions.playFamily);
  const tagsIn = document.getElementById("member-tags-input");
  if (tagsIn) tagsIn.value = (prof.tags || []).join(", ");
  renderMemberTagsPreview();
  syncRestrictedAdminHint();

  populate4BucketPolicyInputs(member.policies || []);
  update4BucketPolicySums();
  form.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function resetMemberFormDrawer() {
  appState.batchPolicyOnly = false;
  appState.editingMemberBlindId = "";
  appState.editingMemberPrevEmailMasked = "";
  document.getElementById("member-identity-fields-wrap")?.classList.remove("is-hidden");
  const batchCb = document.getElementById("member-policy-apply-all");
  if (batchCb) {
    batchCb.checked = false;
    batchCb.disabled = false;
  }
  const titleEl = document.getElementById("member-form-mode-title");
  if (titleEl) titleEl.textContent = t("memberFormTitleAdd");
  const blindIn = document.getElementById("member-blind-id");
  if (blindIn) { blindIn.value = ""; blindIn.readOnly = false; }
  ["member-email-local", "member-nickname", "member-expires-date", "member-tags-input"].forEach((id) => {
    const n = document.getElementById(id);
    if (n) n.value = "";
  });
  const maskedPreview = document.getElementById("member-email-masked-preview");
  if (maskedPreview) maskedPreview.textContent = "";
  const stSel = document.getElementById("member-status");
  if (stSel) stSel.value = "active";
  const polSel = document.getElementById("member-access-policy");
  if (polSel) polSel.value = "authorized";
  const roleSel = document.getElementById("member-role");
  if (roleSel) roleSel.value = "member";
  const setCb = (id, checked) => {
    const cb = document.getElementById(id);
    if (cb) cb.checked = Boolean(checked);
  };
  setCb("perm-antigravity", true);
  setCb("perm-googleOne", true);
  setCb("perm-youtubePremium", false);
  setCb("perm-geminiPro", true);
  setCb("perm-playFamily", false);
  populate4BucketPolicyInputs([]);
  renderMemberTagsPreview();
  syncRestrictedAdminHint();
  update4BucketPolicySums();
}

async function handlePauseResumeMember(accountBlindId, nextStatus) {
  if (appState.isDemo) {
    const m = appState.membersData?.members?.find((x) => x.accountBlindId === accountBlindId);
    if (m) m.status = nextStatus;
    showBanner(t("msgPolicyDemoOk"), "ok");
    await renderAll();
    return;
  }
  try {
    await apiFetch("/api/v1/dashboard/members/" + encodeURIComponent(accountBlindId), {
      method: "PATCH",
      body: JSON.stringify({ status: nextStatus }),
    });
    showBanner(t("msgPolicyLiveOk"), "ok");
    await loadLiveDashboard(true);
  } catch (err) {
    showBanner(t("msgMemberFail") + err.message, "danger");
  }
}

async function handleRestrictMember(accountBlindId) {
  if (appState.isDemo) {
    const m = appState.membersData?.members?.find((x) => x.accountBlindId === accountBlindId);
    if (m) { m.accessPolicy = "restricted"; m.policies = []; }
    showBanner(t("msgPolicyDemoOk"), "ok");
    await renderAll();
    return;
  }
  try {
    await apiFetch("/api/v1/dashboard/members/" + encodeURIComponent(accountBlindId), {
      method: "PATCH",
      body: JSON.stringify({ accessPolicy: "restricted" }),
    });
    const res = await apiFetch("/api/v1/dashboard/policies", {
      method: "PUT",
      body: JSON.stringify({
        effectiveMode: "immediate",
        policies: CANONICAL_4_BUCKETS.map((bucketId) => ({
          accountBlindId,
          bucketId,
          allocationMode: "excluded",
          allocatedPpm: 0,
          burstMaxPpm: 0,
          elasticFreezeFloorPpm: 1_000_000,
          tailBurstMaxPpm: 0,
          tailPoolFloorPpm: 1_000_000,
          tailWindowMinutes: defaultBucketTailWindowMinutes(bucketId),
          hardBlockEnabled: true,
        })),
      }),
    });
    if (res?.syncReceipt) {
      appState.lastPolicySyncReceipt = res.syncReceipt;
      showBanner(formatPolicySyncReceipt(res.syncReceipt, appState.locale), "ok");
    } else {
      showBanner(t("msgPolicyLiveOk"), "ok");
    }
    await loadLiveDashboard(true);
  } catch (err) {
    showBanner(t("msgPolicyFail") + err.message, "danger");
  }
}

async function submitMemberPin(accountBlindId, memberPin) {
  if (appState.isDemo) {
    showBanner(t("msgPinSaved"), "ok");
    return;
  }
  try {
    await apiFetch("/api/v1/dashboard/member-pin", {
      method: "POST",
      body: JSON.stringify({ accountBlindId, memberPin }),
    });
    showBanner(t("msgPinSaved"), "ok");
    await loadLiveDashboard(true);
  } catch (err) {
    showBanner(t("msgMemberFail") + err.message, "danger");
  }
}

async function submitRemoveMember(accountBlindId) {
  if (appState.isDemo) {
    if (appState.membersData?.members) {
      appState.membersData.members = appState.membersData.members.filter((m) => m.accountBlindId !== accountBlindId);
    }
    showBanner(t("msgMemberRemoved"), "ok");
    await renderAll();
    return;
  }
  try {
    await apiFetch("/api/v1/dashboard/members/" + encodeURIComponent(accountBlindId), { method: "DELETE" });
    showBanner(t("msgMemberRemoved"), "ok");
    await loadLiveDashboard(true);
  } catch (err) {
    showBanner(t("msgMemberFail") + err.message, "danger");
  }
}

async function handleDeviceAction(deviceId, action, accountBlindId) {
  if (appState.isDemo) {
    const dev = appState.membersData?.devices?.find((d) => d.deviceId === deviceId);
    if (dev) {
      if (action === "revoke") dev.status = "revoked";
      else if (action === "retire") dev.retiredAtMs = Date.now();
      else if (action === "bind_account" && accountBlindId) {
        dev.boundAccountBlindIds = Array.from(new Set([...(dev.boundAccountBlindIds || []), accountBlindId]));
      } else if (action === "unbind_account" && accountBlindId) {
        dev.boundAccountBlindIds = (dev.boundAccountBlindIds || []).filter((x) => x !== accountBlindId);
      }
    }
    showBanner(action === "retire" ? t("msgDeviceRetired") : t("msgDeviceUpdated"), "ok");
    await renderAll();
    return;
  }
  try {
    await apiFetch("/api/v1/dashboard/devices", {
      method: "POST",
      body: JSON.stringify({ deviceId, action, ...(accountBlindId ? { accountBlindId } : {}) }),
    });
    showBanner(action === "retire" ? t("msgDeviceRetired") : t("msgDeviceUpdated"), "ok");
    await loadLiveDashboard(true);
  } catch (err) {
    showBanner(t("msgMemberFail") + err.message, "danger");
  }
}

async function makeRoomWraps(familyId, roomId, members, version) {
  const directory = new Map((appState.chatFamilyMembers || []).map(m => [m.accountBlindId, m.memberEcdhPublicJwk]));
  const missing = members.filter(id => !directory.get(id));
  if (missing.length) throw new Error((appState.locale === "en" ? "Register a chat key first: " : "这些成员需先登记聊天密钥：") + missing.map(id => lastMemberNameMap.get(id) || shortHex(id)).join(", "));
  const raw = crypto.getRandomValues(new Uint8Array(32));
  try {
    return await Promise.all(members.map(async id => ({
      accountBlindId: id,
      wrappedKeyBlob: await wrapRoomKeyForMember(raw, directory.get(id), AAD_BUILDERS.chatRoomKey(familyId, roomId, id, version)),
    })));
  } finally { raw.fill(0); }
}

async function handleRekeyChatRoom(roomObj) {
  if (!roomObj || roomObj.isDefaultFamilyRoom) return;
  const familyId = appState.summary?.family?.familyId || vaultState.familyId;
  const members = Array.isArray(roomObj.memberAccountBlindIds) ? roomObj.memberAccountBlindIds : [];
  if (members.length === 0) return;
  if (appState.isDemo) {
    roomObj.keyVersion = Number(roomObj.keyVersion || 1) + 1;
    roomObj.needsRekey = false;
    appState.chatRoomKeyCache.clear();
    showBanner(t("msgChatRekeyOk"), "ok");
    await renderChatSection(familyId, lastMemberNameMap);
    return;
  }
  try {
    const expectedKeyVersion = Number(roomObj.keyVersion || 1);
    const targetKeyVersion = expectedKeyVersion + 1;
    const roomKeyWraps = await makeRoomWraps(familyId, roomObj.roomId, members, targetKeyVersion);
    await apiFetch("/api/v1/dashboard/chat/rooms/" + encodeURIComponent(roomObj.roomId) + "/rekey", {
      method: "POST",
      body: JSON.stringify({ expectedKeyVersion, roomKeyWraps }),
    });
    appState.chatRoomKeyCache.clear();
    showBanner(t("msgChatRekeyOk"), "ok");
    const res = await apiFetch("/api/v1/dashboard/chat/rooms");
    appState.chatRooms = res.rooms || [];
    await renderChatSection(familyId, lastMemberNameMap);
  } catch (err) {
    showBanner(t("msgChatFail") + err.message, "danger");
  }
}

async function handlePricingSyncNow() {
  const btn = document.getElementById("btn-sync-pricing-now");
  if (btn) btn.disabled = true;
  showBanner(t("msgPricingSyncing"), "ok");
  try {
    if (appState.isDemo) {
      appState.priceCatalog.priceCatalogVersion = Number(appState.priceCatalog.priceCatalogVersion || 1) + 1;
      appState.pricingSyncStatusText = t("msgPricingSyncUpdated") + (appState.priceCatalog.entries?.length || 0) + " (models.dev · " + formatShortTime(Date.now()) + ")";
      showBanner(appState.pricingSyncStatusText, "ok");
      renderOwnerOpsPanels(lastMemberNameMap);
      return;
    }
    const res = await apiFetch("/api/v1/dashboard/pricing-sync", {
      method: "POST",
      body: JSON.stringify({ force: true, source: "auto" }),
    });
    if (res.skippedCooldown) {
      appState.pricingSyncStatusText = t("msgPricingSyncCooldown");
      showBanner(t("msgPricingSyncCooldown"), "warn");
    } else if (res.notModified) {
      appState.pricingSyncStatusText = t("msgPricingSyncNotModified") + (res.source ? " (" + res.source + ")" : "");
      showBanner(appState.pricingSyncStatusText, "ok");
    } else if (res.ok) {
      appState.pricingSyncStatusText =
        t("msgPricingSyncUpdated") +
        Number(res.syncedModelsCount || 0) +
        (res.source ? " · " + res.source : "") +
        " · " +
        formatShortTime(res.syncedAtMs || Date.now());
      showBanner(appState.pricingSyncStatusText, "ok");
      await loadLiveDashboard(true);
    } else {
      showBanner(t("msgPricingSyncFail") + (res.error || "unknown"), "warn");
    }
    renderOwnerOpsPanels(lastMemberNameMap);
  } catch (err) {
    showBanner(t("msgPricingSyncFail") + err.message, "danger");
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function handleSaveMinClientVersion(rawVal) {
  const clean = String(rawVal || "").trim().replace(/^v/i, "");
  if (clean && !/^\\d+\\.\\d+\\.\\d+(?:-[0-9A-Za-z.-]+)?$/.test(clean)) {
    showBanner(t("msgMinVersionInvalid"), "warn");
    return;
  }
  const minClientVersion = clean || null;
  if (appState.isDemo) {
    appState.minClientVersion = minClientVersion;
    renderIntegrityHashesPanel();
    showBanner(t("msgMinVersionSaved"), "ok");
    return;
  }
  try {
    const res = await apiFetch("/api/v1/dashboard/min-client-version", {
      method: "PUT",
      body: JSON.stringify({ minClientVersion }),
    });
    appState.minClientVersion = res.minClientVersion ?? minClientVersion;
    renderIntegrityHashesPanel();
    showBanner(t("msgMinVersionSaved"), "ok");
    await loadLiveDashboard(true);
  } catch (err) {
    showBanner(t("msgApiStatusPrefix") + err.message, "danger");
  }
}

async function handleUpdateChatRoomMember(roomObj, op, accountBlindId) {
  if (appState.isDemo) {
    if (op === "add") {
      if (!roomObj.memberAccountBlindIds.includes(accountBlindId)) {
        roomObj.memberAccountBlindIds.push(accountBlindId);
      }
    } else {
      roomObj.memberAccountBlindIds = roomObj.memberAccountBlindIds.filter((x) => x !== accountBlindId);
      roomObj.keyVersion = (roomObj.keyVersion || 1) + 1;
    }
    appState.chatRoomKeyCache.clear();
    showBanner(t("msgChatMemberUpdated"), "ok");
    await renderChatSection(appState.summary?.family?.familyId, lastMemberNameMap);
    return;
  }
  try {
    const next = op === "remove" ? roomObj.memberAccountBlindIds.filter(id => id !== accountBlindId) : [...new Set([...roomObj.memberAccountBlindIds, accountBlindId])];
    const roomKeyWraps = await makeRoomWraps(vaultState.familyId, roomObj.roomId, next, roomObj.keyVersion + 1);
    await apiFetch("/api/v1/dashboard/chat/rooms/members", {
      method: "POST",
      body: JSON.stringify({ roomId: roomObj.roomId, op, accountBlindId, roomKeyWraps, expectedKeyVersion: roomObj.keyVersion }),
    });
    appState.chatRoomKeyCache.clear();
    showBanner(t("msgChatMemberUpdated"), "ok");
    const res = await apiFetch("/api/v1/dashboard/chat/rooms");
    appState.chatRooms = res.rooms || [];
    await renderChatSection(appState.summary?.family?.familyId, lastMemberNameMap);
  } catch (err) {
    showBanner(t("msgChatFail") + err.message, "danger");
  }
}

async function saveFamilyLedgerAll(opts = {}) {
  const familyId = appState.summary?.family?.familyId || vaultState.familyId;
  if (!vaultState.unlocked || vaultState.familyId !== familyId) {
    showBanner(t("msgLedgerLocked"), "warn");
    return;
  }
  // Collect ledger state from DOM
  const cards = Array.from(document.querySelectorAll("[data-ledger-member-id]"));
  const memberEntries = cards.map((card) => {
    const accountBlindId = card.getAttribute("data-ledger-member-id");
    const joinDate = card.querySelector('[data-ledger-field="joinDate"]')?.value?.trim() || "";
    const costRaw = card.querySelector('[data-ledger-field="costShareAmount"]')?.value?.trim() || "";
    const paidThrough = card.querySelector('[data-ledger-field="paidThrough"]')?.value?.trim() || "";
    const entry = { accountBlindId, joinDate };
    if (joinDate) entry.cooldownUnlockDate = computeGooglePlayCooldownUnlockDate(joinDate);
    if (costRaw !== "" && Number.isFinite(Number(costRaw))) entry.costShareAmount = Number(costRaw);
    if (paidThrough) entry.paidThrough = paidThrough;
    return entry;
  });

  const nextLedger = {
    version: 1,
    updatedAtMs: Date.now(),
    billingCycle: document.getElementById("ledger-billing-cycle")?.value || "monthly",
    defaultCurrency: document.getElementById("ledger-default-currency")?.value || "CNY",
    renewalDay: Math.max(1, Math.min(31, Number(document.getElementById("ledger-renewal-day")?.value || 1))),
    members: memberEntries,
  };
  const nextCovenant = opts.overrideCovenant || appState.decryptedCovenant || defaultCovenantObject(appState.locale);
  const nextFamilyName = opts.overrideFamilyName !== undefined ? opts.overrideFamilyName : appState.decryptedFamilyName;

  appState.decryptedLedger = nextLedger;
  appState.decryptedCovenant = nextCovenant;
  appState.decryptedFamilyName = nextFamilyName;

  if (appState.isDemo) {
    showBanner(t("msgLedgerSaved"), "ok");
    renderGovernanceModule(true, lastMemberNameMap);
    return;
  }

  try {
    const [e2eeLedgerBlob, e2eeCovenantBlob, e2eeFamilyNameBlob] = await Promise.all([
      encryptE2eeObject(vaultState.kE2ee, AAD_BUILDERS.familyLedger(familyId), nextLedger),
      encryptE2eeObject(vaultState.kE2ee, AAD_BUILDERS.familyCovenant(familyId), nextCovenant),
      nextFamilyName
        ? encryptE2eeObject(vaultState.kE2ee, AAD_BUILDERS.familyName(familyId), { name: nextFamilyName })
        : Promise.resolve(null),
    ]);
    await apiFetch("/api/v1/dashboard/family-ledger", {
      method: "PUT",
      body: JSON.stringify({
        e2eeLedgerBlob,
        e2eeCovenantBlob,
        ...(nextFamilyName ? { e2eeFamilyNameBlob } : { e2eeFamilyNameBlob: null }),
      }),
    });
    showBanner(t("msgLedgerSaved"), "ok");
    renderGovernanceModule(true, lastMemberNameMap);
  } catch (err) {
    showBanner(t("msgApiStatusPrefix") + err.message, "danger");
  }
}

async function handleNotifyRenewal(daysRemaining) {
  if (appState.isDemo) {
    showBanner(t("msgRenewalNotified"), "ok");
    return;
  }
  try {
    await apiFetch("/api/v1/dashboard/webhooks/notify-renewal", {
      method: "POST",
      body: JSON.stringify({ daysRemaining }),
    });
    showBanner(t("msgRenewalNotified"), "ok");
  } catch (err) {
    showBanner(t("msgApiStatusPrefix") + err.message, "danger");
  }
}

async function handleTestWebhook(webhookId) {
  if (appState.isDemo) {
    showBanner(t("msgWebhookTestOk"), "ok");
    return;
  }
  try {
    const res = await apiFetch("/api/v1/dashboard/webhooks/" + encodeURIComponent(webhookId) + "/test", {
      method: "POST",
      body: "{}",
    });
    showBanner(res.delivered ? t("msgWebhookTestOk") : t("msgWebhookTestFail"), res.delivered ? "ok" : "warn");
  } catch (err) {
    showBanner(t("msgWebhookTestFail") + " " + err.message, "danger");
  }
}

async function handleToggleWebhook(webhookId, enabled) {
  if (appState.isDemo) {
    const w = appState.webhooks.find((x) => x.webhookId === webhookId);
    if (w) w.enabled = enabled;
    renderNotificationsModule(true);
    return;
  }
  try {
    await apiFetch("/api/v1/dashboard/webhooks/" + encodeURIComponent(webhookId), {
      method: "PATCH",
      body: JSON.stringify({ enabled }),
    });
    await loadLiveDashboard(true);
  } catch (err) {
    showBanner(t("msgApiStatusPrefix") + err.message, "danger");
  }
}

async function handleDeleteWebhook(webhookId) {
  if (appState.isDemo) {
    appState.webhooks = appState.webhooks.filter((x) => x.webhookId !== webhookId);
    showBanner(t("msgWebhookDeleted"), "ok");
    renderNotificationsModule(true);
    return;
  }
  try {
    await apiFetch("/api/v1/dashboard/webhooks/" + encodeURIComponent(webhookId), { method: "DELETE" });
    showBanner(t("msgWebhookDeleted"), "ok");
    await loadLiveDashboard(true);
  } catch (err) {
    showBanner(t("msgApiStatusPrefix") + err.message, "danger");
  }
}

async function loadEventsPage(cursor = null) {
  const memberFilter = document.getElementById("ev-filter-member")?.value || "";
  const bucketFilter = document.getElementById("ev-filter-bucket")?.value || "";
  const fromDate = document.getElementById("ev-filter-from")?.value || "";
  const toDate = document.getElementById("ev-filter-to")?.value || "";

  if (appState.isDemo) {
    appState.eventsLoaded = true;
    const fromMs = fromDate ? Date.parse(fromDate + "T00:00:00") : 0;
    const toMs = toDate ? Date.parse(toDate + "T23:59:59") : Infinity;
    appState.events = (appState.demoEvents || []).filter(
      (ev) =>
        (!memberFilter || ev.accountBlindId === memberFilter) &&
        (!bucketFilter || ev.bucketId === bucketFilter) &&
        ev.occurredMinuteMs >= fromMs &&
        ev.occurredMinuteMs <= toMs,
    );
    appState.eventsNextCursor = null;
    await renderEventsTable(appState.summary?.family?.familyId, lastMemberNameMap);
    return;
  }

  const params = new URLSearchParams({ limit: "25" });
  if (memberFilter) params.set("accountBlindId", memberFilter);
  if (bucketFilter) params.set("bucketId", bucketFilter);
  if (fromDate) params.set("fromMs", String(Date.parse(fromDate + "T00:00:00")));
  if (toDate) params.set("toMs", String(Date.parse(toDate + "T23:59:59")));
  if (cursor && cursor.beforeMinuteMs) {
    params.set("beforeMinuteMs", String(cursor.beforeMinuteMs));
    if (cursor.beforeEventId) params.set("beforeEventId", cursor.beforeEventId);
  }
  try {
    const res = await apiFetch("/api/v1/dashboard/events?" + params.toString());
    appState.eventsLoaded = true;
    appState.events = res.events || [];
    appState.eventsNextCursor = res.nextBeforeMinuteMs
      ? { beforeMinuteMs: res.nextBeforeMinuteMs, beforeEventId: res.nextBeforeEventId || "" }
      : null;
    await renderEventsTable(appState.summary?.family?.familyId, lastMemberNameMap);
  } catch (err) {
    showBanner(t("msgEventsFail") + err.message, "danger");
  }
}

async function exportDecryptedEvents(format) {
  if (!appState.eventsLoaded || (appState.events || []).length === 0) {
    await loadEventsPage(null);
  }
  const familyId = appState.summary?.family?.familyId || vaultState.familyId || "";
  const rows = [];
  for (const ev of appState.events || []) {
    let model = "";
    if (ev.e2eeDetailBlob && vaultState.unlocked && vaultState.familyId === familyId) {
      const decEv = await decryptE2eeObject(
        vaultState.kE2ee,
        AAD_BUILDERS.eventDetail(familyId, ev.accountBlindId, ev.eventId, ev.occurredMinuteMs),
        ev.e2eeDetailBlob,
      );
      if (decEv && decEv.model) model = decEv.model;
    }
    rows.push({
      localTime: formatLocalDateTime(ev.occurredMinuteMs),
      utcIso: new Date(ev.occurredMinuteMs).toISOString(),
      member: lastMemberNameMap.get(ev.accountBlindId) || shortHex(ev.accountBlindId),
      poolWindow: formatBucketShortLabel(ev.bucketId),
      totalTokens: ev.totalTokens,
      costUsd: (Number(ev.costMicroUsd || 0) / 1_000_000).toFixed(4),
      pricingStatus: ev.pricingStatus,
      model: model || "(locked)",
    });
  }
  const stamp = formatLocalDateKey(Date.now());
  if (format === "json") {
    downloadBlobFile("agy-reconciliation-" + stamp + ".json", JSON.stringify(rows, null, 2), "application/json;charset=utf-8");
  } else {
    const header = ["LocalTime", "UTC", "Member", "PoolWindow", "TotalTokens", "CostUSD", "PricingStatus", "Model"];
    const csvLines = [header.join(",")];
    for (const r of rows) {
      csvLines.push(
        [r.localTime, r.utcIso, r.member, r.poolWindow, r.totalTokens, r.costUsd, r.pricingStatus, r.model]
          .map(escCsvCell)
          .join(","),
      );
    }
    downloadBlobFile("agy-reconciliation-" + stamp + ".csv", "\\uFEFF" + csvLines.join("\\r\\n"), "text/csv;charset=utf-8");
  }
  showBanner(t("msgExportedOk"), "ok");
}

async function loadAuditPage(cursor = null) {
  if (appState.isDemo) {
    renderOwnerOpsPanels(lastMemberNameMap);
    return;
  }
  const params = new URLSearchParams({ limit: "25" });
  if (cursor && cursor.beforeMs) {
    params.set("beforeMs", String(cursor.beforeMs));
    if (cursor.beforeEventId) params.set("beforeEventId", cursor.beforeEventId);
  }
  try {
    const res = await apiFetch("/api/v1/dashboard/audit-events?" + params.toString());
    appState.auditEvents = res.events || [];
    appState.auditNextCursor = res.nextBeforeMs
      ? { beforeMs: res.nextBeforeMs, beforeEventId: res.nextBeforeEventId || "" }
      : null;
    renderOwnerOpsPanels(lastMemberNameMap);
  } catch (err) {
    showBanner(t("msgApiStatusPrefix") + err.message, "danger");
  }
}

async function memberDeviceKey(familyId, accountId, create = false) {
  if (!familyId || !accountId || typeof indexedDB === "undefined") return null;
  const db = await new Promise((resolve, reject) => {
    const req = indexedDB.open("agy-family-device-keys", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("keys");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  const id = familyId + "/" + accountId;
  try {
    const existing = await new Promise((resolve, reject) => {
      const req = db.transaction("keys").objectStore("keys").get(id);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    if (existing || !create) return existing;
    const pair = await generateOwnerAsymmetricKeyPair();
    const record = { publicKeyJwkStr: pair.publicKeyJwkStr, privateKey: await importOwnerEcdhPrivateKey(pair.privateKeyPkcs8B64) };
    await new Promise((resolve, reject) => {
      const tx = db.transaction("keys", "readwrite");
      tx.objectStore("keys").add(record, id);
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error);
    });
    return record;
  } finally { db.close(); }
}

async function commitMemberEcdhRegistration(kp, previousPublicKey) {
  try {
    await apiFetch("/api/v1/dashboard/members/ecdh-key", {
      method: "POST",
      body: JSON.stringify({ memberEcdhPublicJwk: kp.publicKeyJwkStr, previousPublicKey }),
    });
    showBanner(t("msgMemberEcdhSaved"), "ok");
    await renderAll();
  } catch (err) {
    showBanner(t("msgApiStatusPrefix") + err.message, "danger");
  }
}

async function handleRegisterMemberEcdh() {
  try {
    const kp = await memberDeviceKey(vaultState.familyId, appState.summary?.viewer?.accountBlindId, true);
    if (!kp) throw new Error(t("chatErrNeedSeatClaim"));
    vaultState.memberEcdhPrivateKey = kp.privateKey;
    vaultState.memberEcdhPublicJwk = kp.publicKeyJwkStr;
    if (appState.isDemo) {
      showBanner(t("msgMemberEcdhSaved"), "ok");
      await renderAll();
      return;
    }
    const previousPublicKey = appState.chatFamilyMembers?.find(m => m.accountBlindId === appState.summary?.viewer?.accountBlindId)?.memberEcdhPublicJwk || undefined;
    if (previousPublicKey && previousPublicKey !== kp.publicKeyJwkStr) {
      openConfirmModal({
        title: t("modalReplaceEcdhTitle"),
        desc: t("modalReplaceEcdhDesc"),
        danger: true,
        onConfirm: () => commitMemberEcdhRegistration(kp, previousPublicKey),
      });
      return;
    }
    await commitMemberEcdhRegistration(kp, previousPublicKey);
  } catch (err) {
    showBanner(t("msgApiStatusPrefix") + err.message, "danger");
  }
}

function clearKeyInputs() {
  for (const id of ["input-passkey", "v2-setup-family-key", "v2-setup-owner-key", "input-login-family-key", "input-login-owner-key", "input-admin-token", "login-family-id"]) {
    const field = document.getElementById(id);
    if (field) field.value = "";
  }
  const detectPill = document.getElementById("auth-key-detect-pill");
  if (detectPill) {
    detectPill.textContent = "";
    detectPill.classList.add("is-hidden");
  }
  for (const [id, btn] of [["input-passkey", "btn-toggle-passkey-vis"], ["input-login-family-key", "btn-toggle-family-key-vis"], ["input-login-owner-key", "btn-toggle-owner-key-vis"], ["input-admin-token", "btn-toggle-admin-token-vis"]]) {
    const field = document.getElementById(id);
    if (field) field.type = "password";
    const toggle = document.getElementById(btn);
    if (toggle) toggle.textContent = t("btnShow");
  }
}

async function zeroizeVaultAndSignOut(reasonKey) {
  clearDeviceRefreshes();
  clearFamilyViews();
  ++dashboardGeneration;
  const hasMemberSess = Boolean(readMemberSessionToken());
  if (!appState.isDemo && hasMemberSess) {
    void apiFetch("/api/v1/dashboard/logout", { method: "POST", body: "{}" }).catch(() => {});
  }
  clearKeyInputs();
  document.querySelectorAll('input[type="password"]').forEach(input => { input.value = ""; });
  closeModal();
  vaultState = {
    unlocked: false,
    familyId: "",
    kBlind: null,
    kE2ee: null,
    kSess: null,
    kChatBase: null,
    memberAuthProofHex: "",
    authKE2ee: null,
    dataKeyUnwrapped: false,
    epochKeys: new Map(),
    ownerUnlocked: false,
    ownerAuthProofHex: "",
    kOwnerWrap: null,
    adminEcdhPrivateKey: null,
    memberEcdhPrivateKey: null,
    memberEcdhPublicJwk: "",
    rawLoginSecret: "",
    rawLoginKind: "",
  };
  appState.authMode = "none";
  appState.authTabUserPicked = false;
  appState.selectedAdminFamilyId = "";
  appState.adminFamilies = [];
  appState.summary = null;
  appState.membersData = null;
  appState.expandedMemberBlindId = "";
  appState.memberDetailCache.clear();
  appState.chatMessages = [];
  appState.chatRooms = [];
  appState.needsAdminAuth = true;
  appState.lastSyncedAtMs = 0;
  lastMemberNameMap.clear();
  appState.keyringExpanded = null;
  appState.chatRoomKeyCache.clear();
  appState.chatUnreadByRoom.clear();
  appState.decryptedLedger = null;
  appState.decryptedCovenant = null;
  appState.decryptedFamilyName = "";
  appState.violations = [];
  appState.expectedClientHashes = [];
  appState.minClientVersion = null;
  appState.forensicsSummary = null;
  appState.keyEpochs = [];
  appState.pricingSyncStatusText = "";
  writeSessionAdminToken("");
  writeMemberSessionToken("");
  teardownWebSocket();
  appState.wsState = "idle";
  updateWsStatusIndicator();
  await renderAll();
  if (reasonKey) showBanner(t(reasonKey), reasonKey === "keyGroupMismatch" ? "danger" : "ok");
}

function openAndScrollToKeyring() {
  appState.activeNav = "sec-keyring";
  appState.keyringExpanded = true;
  applyKeyringDrawerState();
  applyDashboardViewMode();
  const prefersReduced = typeof window !== "undefined" && window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  document.getElementById("sec-keyring")?.scrollIntoView({ behavior: prefersReduced ? "auto" : "smooth", block: "start" });
}

async function runWithDerivingState(btnId, fn) {
  const btn = document.getElementById(btnId);
  const orig = btn ? btn.textContent : "";
  if (btn) {
    btn.disabled = true;
    btn.textContent = t("btnDerivingKey");
  }
  await new Promise((r) => setTimeout(r, 20));
  try {
    return await fn();
  } catch (err) {
    showBanner(err.message || t("msgNeedIdAndPasskey"), "danger");
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = orig;
    }
  }
}

function bindPasswordVisibilityToggle(btnId, inputId) {
  document.getElementById(btnId)?.addEventListener("click", (e) => {
    const inp = document.getElementById(inputId);
    if (!inp) return;
    inp.type = inp.type === "password" ? "text" : "password";
    e.currentTarget.textContent = inp.type === "password" ? t("btnShow") : t("btnHide");
  });
}

// ============================================================================
// Event Wiring & Application Bootstrap
// ============================================================================
function wireEvents() {
  TideConsole.bind();
  ["click", "keydown", "mousemove"].forEach((evt) => {
    document.addEventListener(evt, () => { lastActivityMs = Date.now(); }, { passive: true });
  });
  setInterval(tickLiveTimers, 1_000);
  setInterval(refreshVisibleMembers, 30 * 60_000);

  // Wake refresh & WS reconnect on tab visibility return (\`B-07\`)
  document.addEventListener("visibilitychange", () => {
    for (const [id, record] of familyViews) {
      clearTimeout(record.timer);
      if (document.visibilityState === "hidden") {
        record.card.hidden = true;
        const abort = record.abort;
        record.abort = null;
        abort?.abort();
      } else if (record.card.hidden) void updateFamilyView(id, record);
    }
    if (document.visibilityState === "visible" && !appState.isDemo && !appState.needsAdminAuth && !appState.needsBootstrap) {
      if (!appState.ws || appState.ws.readyState !== WebSocket.OPEN) {
        connectDashboardWebSocket();
      }
      if (Date.now() - lastVisibleRefresh > 3000) {
        lastVisibleRefresh = Date.now();
        void loadLiveDashboard(true);
      }
    }
  });

  // Accessible Modal close, Escape check on open backdrop & Tab / Shift+Tab Focus Trap
  document.getElementById("app-modal-close")?.addEventListener("click", closeModal);
  document.getElementById("app-modal-backdrop")?.addEventListener("click", (e) => {
    if (e.target === e.currentTarget && !modalHideClose) closeModal();
  });
  document.addEventListener("keydown", (e) => {
    const bd = document.getElementById("app-modal-backdrop");
    if (!bd || bd.classList.contains("is-hidden")) return;
    if (e.key === "Escape") {
      if (!modalHideClose) {
        e.preventDefault();
        closeModal();
      }
      return;
    }
    if (e.key === "Tab") {
      const card = bd.querySelector(".modal-card");
      const focusables = getModalFocusableElements(card);
      if (focusables.length === 0) {
        e.preventDefault();
        card?.focus();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey) {
        if (document.activeElement === first || !card?.contains(document.activeElement)) {
          e.preventDefault();
          last.focus();
        }
      } else if (document.activeElement === last || !card?.contains(document.activeElement)) {
        e.preventDefault();
        first.focus();
      }
    }
  });

  // Topbar Mobile "More" menu (\`U34\`)
  document.getElementById("btn-topbar-more")?.addEventListener("click", (e) => {
    const menu = document.getElementById("topbar-secondary");
    if (!menu) return;
    const isOpen = menu.classList.toggle("is-open");
    e.currentTarget.setAttribute("aria-expanded", isOpen ? "true" : "false");
  });

  // WS manual reconnect button
  document.getElementById("ws-status-btn")?.addEventListener("click", () => {
    connectDashboardWebSocket(false);
    loadLiveDashboard(true);
  });

  // Vault 60s Extend 15m button (\`U31\`)
  document.getElementById("btn-extend-vault")?.addEventListener("click", () => {
    lastActivityMs = Date.now();
    document.getElementById("vault-autolock-bar")?.classList.add("is-hidden");
    showBanner(t("msgVaultExtended"), "ok");
  });
  document.getElementById("vault-autolock-select")?.addEventListener("change", (e) => {
    const mins = Number(e.currentTarget.value || 15);
    appState.autoLockMinutes = mins === 30 || mins === 60 ? mins : 15;
    writeAutoLockMinutes(appState.autoLockMinutes);
    lastActivityMs = Date.now();
  });

  // Copy Zero-PII Status Card (\`U28\`)
  document.getElementById("btn-copy-status-card")?.addEventListener("click", async () => {
    const card = buildZeroPiiStatusCardText(appState.locale);
    if (await copyTextSafe(card)) showBanner(t("msgStatusCardCopied"), "ok");
  });

  // Anonymized Share View toggle
  document.getElementById("btn-toggle-anon-view")?.addEventListener("click", async () => {
    appState.anonymizedShareView = !appState.anonymizedShareView;
    writeBoolPref(ANON_VIEW_STORAGE_KEY, appState.anonymizedShareView);
    await renderAll();
  });

  // Rail View Switcher (Focused Tabs vs All Sections with IntersectionObserver)
  document.querySelectorAll(".rail-view-switch [data-view-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const mode = btn.getAttribute("data-view-mode") === "all" ? "all" : "focused";
      appState.viewMode = mode;
      writeViewMode(mode);
      applyDashboardViewMode();
    });
  });

  // Rail navigation links (Tab switch in Focused mode, smooth jump + scroll-spy in All mode)
  document.querySelectorAll("#rail-nav .rail-nav__link").forEach((link) => {
    link.addEventListener("click", (e) => {
      const targetId = link.getAttribute("data-nav") || "sec-overview";
      appState.activeNav = targetId;
      if (targetId === "sec-keyring") {
        appState.keyringExpanded = true;
        applyKeyringDrawerState();
      }
      if (appState.viewMode === "focused") {
        e.preventDefault();
        applyDashboardViewMode();
        const prefersReduced = typeof window !== "undefined" && window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        window.scrollTo({ top: 0, behavior: prefersReduced ? "auto" : "smooth" });
      } else {
        setActiveNavHighlight(targetId);
      }
    });
  });

  if (typeof window !== "undefined") {
    const syncHashNav = () => {
      const hashId = String(window.location.hash || "").replace(/^#/, "");
      if (NAV_SECTION_IDS.includes(hashId)) {
        appState.activeNav = hashId;
        if (hashId === "sec-keyring") {
          appState.keyringExpanded = true;
          applyKeyringDrawerState();
        }
        applyDashboardViewMode();
      }
    };
    window.addEventListener("hashchange", syncHashNav);
    syncHashNav();
  }

  // Keyring drawer toggles
  document.getElementById("btn-toggle-keyring")?.addEventListener("click", () => {
    const currentlyExpanded = document.getElementById("btn-toggle-keyring")?.getAttribute("aria-expanded") === "true";
    appState.keyringExpanded = !currentlyExpanded;
    applyKeyringDrawerState();
    applyDashboardViewMode();
  });
  document.getElementById("btn-toggle-keyring-rail")?.addEventListener("click", openAndScrollToKeyring);

  // Password show/hide toggles
  bindPasswordVisibilityToggle("btn-toggle-family-key-vis", "input-login-family-key");
  bindPasswordVisibilityToggle("btn-toggle-owner-key-vis", "input-login-owner-key");
  bindPasswordVisibilityToggle("btn-toggle-admin-token-vis", "input-admin-token");
  bindPasswordVisibilityToggle("btn-toggle-passkey-vis", "input-passkey");
  bindPasswordVisibilityToggle("btn-toggle-claim-pin-vis", "claim-seat-pin");
  bindPasswordVisibilityToggle("btn-toggle-wh-secret-vis", "wh-secret-token");

  // Auth segmented tabs
  const setAuthTab = (mode) => {
    document.getElementById("form-family-key-login")?.classList.toggle("is-hidden", mode !== "family");
    document.getElementById("form-owner-key-login")?.classList.toggle("is-hidden", mode !== "owner");
    document.getElementById("form-admin-token")?.classList.toggle("is-hidden", mode !== "token");
    for (const [id, active] of [["tab-auth-family", mode === "family"], ["tab-auth-owner", mode === "owner"], ["tab-auth-token", mode === "token"]]) {
      const btn = document.getElementById(id);
      if (btn) {
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-selected", active ? "true" : "false");
      }
    }
  };
  authTabSetter = setAuthTab;
  document.getElementById("tab-auth-family")?.addEventListener("click", () => { appState.authTabUserPicked = true; setAuthTab("family"); });
  document.getElementById("tab-auth-owner")?.addEventListener("click", () => { appState.authTabUserPicked = true; setAuthTab("owner"); });
  document.getElementById("tab-auth-token")?.addEventListener("click", () => { appState.authTabUserPicked = true; setAuthTab("token"); });

  const updateAuthKeyDetectUi = (rawValue) => {
    const pill = document.getElementById("auth-key-detect-pill");
    const sel = document.getElementById("login-family-selector");
    const trimmed = String(rawValue || "").trim();
    if (!trimmed) {
      pill?.classList.add("is-hidden");
      if (pill) pill.textContent = "";
      return;
    }
    const parsed = parseSelfContainedKey(trimmed);
    if (parsed.selfContained && parsed.familyId) {
      sel?.classList.add("is-hidden");
      if (pill) {
        const shortId = parsed.familyId.slice(0, 8) + "…";
        pill.textContent = parsed.kind === "owner"
          ? t("authDetectOwnerPrefix") + shortId + t("authDetectOwnerSuffix")
          : t("authDetectFamilyPrefix") + shortId + t("authDetectFamilySuffix");
        pill.classList.remove("is-hidden");
      }
    } else if (appState.familyInfo?.requiresFamilyId && trimmed.length >= 12) {
      sel?.classList.remove("is-hidden");
      if (pill) {
        pill.textContent = t("authDetectLegacyHint");
        pill.classList.remove("is-hidden");
      }
    } else {
      pill?.classList.add("is-hidden");
    }
  };

  document.getElementById("input-login-family-key")?.addEventListener("input", (e) => updateAuthKeyDetectUi(e.currentTarget.value));
  document.getElementById("input-login-owner-key")?.addEventListener("input", (e) => updateAuthKeyDetectUi(e.currentTarget.value));
  document.getElementById("btn-toggle-legacy-family-id")?.addEventListener("click", () => {
    const sel = document.getElementById("login-family-selector");
    sel?.classList.toggle("is-hidden");
    if (sel && !sel.classList.contains("is-hidden")) {
      document.getElementById("login-family-id")?.focus();
    }
  });

  const loginWithSmartKey = async (rawKey, preferredKind, submitBtnId) => {
    const trimmed = String(rawKey || "").trim();
    if (trimmed.length < 16) { showBanner(t("msgTokenTooShort"), "warn"); return; }
    await fetchFamilyInfoQuiet();
    if (needsLoginKeys(appState.familyInfo)) { showBanner(t("keysPending"), "warn"); return; }
    const parsed = parseSelfContainedKey(trimmed);
    const effectiveKind = parsed.kind === "owner" ? "owner" : parsed.kind === "family" ? "family" : preferredKind;
    const familyId =
      parsed.familyId ||
      appState.familyInfo?.familyId ||
      document.getElementById("login-family-id")?.value?.trim().toLowerCase() ||
      document.getElementById("input-family-id")?.value?.trim().toLowerCase() ||
      "";
    if (!familyId) {
      document.getElementById("login-family-selector")?.classList.remove("is-hidden");
      document.getElementById("login-family-id")?.focus();
      showBanner(t("msgLegacyKeyNeedFamilyId"), "warn");
      return;
    }
    await runWithDerivingState(submitBtnId, async () => {
      if (effectiveKind === "owner") {
        const ownerKeys = await deriveOwnerKeys(trimmed, familyId, 600000);
        vaultState = {
          ...vaultState,
          unlocked: false,
          familyId,
          ownerUnlocked: true,
          ownerAuthProofHex: ownerKeys.ownerAuthProofHex,
          kOwnerWrap: ownerKeys.kOwnerWrap,
          rawLoginSecret: parsed.secretForKdf,
          rawLoginKind: "owner",
        };
        appState.authMode = "owner_key";
      } else {
        const keys = await unlockFamilyCredentials(trimmed, familyId);
        vaultState = {
          ...vaultState,
          unlocked: true,
          familyId,
          ...keys,
          ownerUnlocked: false,
          ownerAuthProofHex: "",
          rawLoginSecret: parsed.secretForKdf,
          rawLoginKind: "family",
        };
        appState.authMode = "family_key";
      }
      appState.selectedAdminFamilyId = "";
      appState.adminFamilies = [];
      appState.isDemo = false;
      appState.keyringExpanded = null;
      await redeemStashedHandoffIfPresent();
      showBanner(t("msgTokenSaved"), "ok");
      await loadLiveDashboard();
    });
  };

  document.getElementById("form-family-key-login")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const rawKey = document.getElementById("input-login-family-key")?.value?.trim() || "";
    await loginWithSmartKey(rawKey, "family", "btn-submit-family-login");
  });

  document.getElementById("form-owner-key-login")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const rawKey = document.getElementById("input-login-owner-key")?.value?.trim() || "";
    await loginWithSmartKey(rawKey, "owner", "btn-submit-owner-login");
  });

  document.getElementById("form-admin-token")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const tok = document.getElementById("input-admin-token")?.value?.trim() || "";
    if (tok.length < 24) { showBanner(t("msgTokenTooShort"), "warn"); return; }
    if (tok.startsWith("agy-fam-") || tok.startsWith("agy-own-")) {
      showBanner(needsLoginKeys(appState.familyInfo) ? t("keysPending") : t("msgInvalidAdminToken"), "warn");
      return;
    }
    writeSessionAdminToken(tok);
    appState.selectedAdminFamilyId = "";
    appState.adminFamilies = [];
    appState.authMode = "admin_token";
    appState.isDemo = false;
    appState.keyringExpanded = null;
    await redeemStashedHandoffIfPresent();
    showBanner(t("msgTokenSaved"), "ok");
    await loadLiveDashboard();
  });

  document.getElementById("site-admin-family-select")?.addEventListener("change", (e) => {
    switchSiteAdminFamily(e.currentTarget.value);
  });

  document.getElementById("btn-site-admin-rename-family")?.addEventListener("click", () => {
    openRenameSiteAdminFamilyModal();
  });

  document.getElementById("btn-site-admin-new-family")?.addEventListener("click", () => {
    openCreateFamilyModal();
  });

  document.getElementById("btn-copy-portable-key")?.addEventListener("click", async () => {
    if (!vaultState.rawLoginSecret || !vaultState.familyId) return;
    const portable = wrapKeyWithFamilyId(vaultState.rawLoginSecret, vaultState.familyId, vaultState.rawLoginKind || "family");
    if (await copyTextSafe(portable)) {
      showBanner(t("msgPortableKeyCopied"), "ok");
    }
  });

  document.getElementById("btn-privacy-blur")?.addEventListener("click", () => {
    appState.privacyBlur = !appState.privacyBlur;
    writeBoolPref(PRIVACY_BLUR_STORAGE_KEY, appState.privacyBlur);
    applyStaticI18nToDom();
  });

  document.getElementById("btn-guides")?.addEventListener("click", openGuides);
  document.getElementById("close-guides")?.addEventListener("click", () => document.getElementById("guide-dialog").close());
  document.querySelectorAll("[data-guide-lang]").forEach((btn) => btn.addEventListener("click", async () => {
    if (!canDownloadAdminGuide()) return;
    btn.disabled = true;
    const status = document.getElementById("guide-alert");
    status.textContent = "";
    try {
      const lang = btn.dataset.guideLang;
      const blob = await apiFetch("/api/v1/dashboard/admin-guide?lang=" + lang, { cache: "no-store" }, true);
      if (canDownloadAdminGuide()) downloadBlobFile("AGY-admin-" + lang + ".pdf", blob, "application/pdf");
    } catch {
      status.textContent = t("guideError");
    } finally { btn.disabled = false; }
  }));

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
    appState.eventsPageStack = [];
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

  document.getElementById("btn-clear-admin-token")?.addEventListener("click", async () => {
    await zeroizeVaultAndSignOut("msgTokenCleared");
    await loadLiveDashboard();
  });

  bindFamilyViews();
  document.getElementById("btn-refresh")?.addEventListener("click", () => {
    void loadLiveDashboard(true);
    for (const [id,record] of familyViews) void updateFamilyView(id,record);
  });

  // Keyring, Dual-Key Rotation, Owner Transfer, Session Revocation
  document.getElementById("btn-generate-passkey")?.addEventListener("click", () => {
    if (!appState.needsBootstrap || appState.needsAdminAuth) return;
    const passInput = document.getElementById("input-passkey");
    const famInput = document.getElementById("input-family-id");
    if (famInput && !famInput.value) famInput.value = crypto.randomUUID();
    if (passInput) { passInput.value = generateFamilyPasskey(famInput?.value || ""); passInput.type = "password"; }
    showBanner(t("msgPasskeyGenerated"), "ok");
  });

  document.getElementById("btn-open-v2-keys")?.addEventListener("click", () => {
    document.getElementById("v2-keys-setup-panel")?.classList.toggle("is-hidden");
  });

  document.getElementById("btn-gen-dual-keys")?.addEventListener("click", () => {
    const famOut = document.getElementById("v2-setup-family-key");
    const ownOut = document.getElementById("v2-setup-owner-key");
    const fid = appState.summary?.family?.familyId || document.getElementById("input-family-id")?.value?.trim() || "";
    if (famOut) famOut.value = generateFamilyPasskey(fid);
    if (ownOut) ownOut.value = generateOwnerMasterKey(fid);
  });

  document.getElementById("btn-copy-v2-fam")?.addEventListener("click", async () => {
    const v = document.getElementById("v2-setup-family-key")?.value || "";
    if (await copyTextSafe(v)) showBanner(t("msgCopiedGeneric"), "ok");
  });
  document.getElementById("btn-copy-v2-own")?.addEventListener("click", async () => {
    const v = document.getElementById("v2-setup-owner-key")?.value || "";
    if (await copyTextSafe(v)) showBanner(t("msgCopiedGeneric"), "ok");
  });

  document.getElementById("btn-save-dual-keys")?.addEventListener("click", async () => {
    const familyId = appState.summary?.family?.familyId || document.getElementById("input-family-id")?.value?.trim() || "";
    const famKey = document.getElementById("v2-setup-family-key")?.value?.trim() || "";
    const ownKey = document.getElementById("v2-setup-owner-key")?.value?.trim() || "";
    if (!familyId || !famKey || !ownKey) { showBanner(t("msgNeedIdAndPasskey"), "warn"); return; }

    const isRotation = Boolean(appState.summary?.v2KeysConfigured);
    const useEpochRotation = isRotation && Boolean(document.getElementById("v2-rotate-epoch-cb")?.checked);
    const nextVersion = (appState.summary?.keyVersion ?? appState.familyInfo?.keyVersion ?? 0) + 1;
    let stablePasskey = famKey;
    let prevEpochKeyForWrap = "";
    let preservedPair = null;
    if (isRotation) {
      if (!vaultState.ownerUnlocked) { showBanner(t("msgNeedIdAndPasskey"), "warn"); return; }
      const oldFamily = await unwrapSecretWithOwnerKey(vaultState.kOwnerWrap, familyId, "owner_family_key", appState.summary.wrappedFamilyKeyForOwnerBlob || appState.ownerModels?.wrappedFamilyKeyForOwnerBlob);
      const oldPrivate = await unwrapSecretWithOwnerKey(vaultState.kOwnerWrap, familyId, "owner_ecdh_priv", appState.ownerModels?.wrappedAdminPrivateKeyBlob);
      if (!oldFamily?.familyKey || !oldPrivate?.pkcs8B64 || !appState.ownerModels?.adminPublicKeySpkiB64) {
        showBanner(appState.locale === "en" ? "Sign in with the current owner key before rotating." : "请用当前管理员主密钥登录后再轮换。", "warn");
        return;
      }
      if (useEpochRotation) {
        prevEpochKeyForWrap = oldFamily.familyKey;
        stablePasskey = famKey;
      } else {
        stablePasskey = oldFamily.familyKey;
      }
      preservedPair = { privateKeyPkcs8B64: oldPrivate.pkcs8B64, privateKey: await importOwnerEcdhPrivateKey(oldPrivate.pkcs8B64), publicKeySpkiB64: appState.ownerModels.adminPublicKeySpkiB64 };
    } else {
      const originalPass = document.getElementById("input-passkey")?.value?.trim() || "";
      if (!originalPass) { showBanner(t("keySetupGuide"), "warn"); return; }
      const initialKeys = await deriveFamilyKeys(originalPass, familyId);
      if (!await checkVaultProfile(initialKeys, familyId, appState.membersData?.members || [])) {
        showBanner(t("wrongVaultKey"), "warn");
        return;
      }
      stablePasskey = originalPass;
    }

    openMandatoryBackupModal({
      familyId,
      familyKey: famKey,
      ownerKey: ownKey,
      keyVersion: nextVersion,
      onAck: async () => {
        if (appState.isDemo) {
          if (useEpochRotation) {
            appState.keyEpochs.push({ epoch: (appState.keyEpochs.length || 1) + 1, reason: "owner_epoch_rotation", createdAtMs: Date.now() });
            showBanner(t("msgEpochRotatedOk"), "ok");
            renderOwnerOpsPanels(lastMemberNameMap);
          } else {
            showBanner(t("msgDualKeysSaved"), "ok");
          }
          return;
        }
        await runWithDerivingState("btn-save-dual-keys", async () => {
          try {
            const [famDerived, ownDerived, ecdhPair] = await Promise.all([
              deriveFamilyKeys(famKey, familyId, 600000),
              deriveOwnerKeys(ownKey, familyId, 600000),
              preservedPair || generateOwnerAsymmetricKeyPair(),
            ]);
            const [wrappedAdminPrivateKeyBlob, wrappedFamilyKeyForOwnerBlob] = await Promise.all([
              wrapSecretWithOwnerKey(ownDerived.kOwnerWrap, familyId, "owner_ecdh_priv", { pkcs8B64: ecdhPair.privateKeyPkcs8B64 }),
              wrapSecretWithOwnerKey(ownDerived.kOwnerWrap, familyId, "owner_family_key", { familyKey: stablePasskey }),
            ]);
            if (useEpochRotation) {
              const [wrappedEpochKeyBlob, wrappedPrevEpochKeyBlob] = await Promise.all([
                wrapSecretWithOwnerKey(famDerived.kE2ee, familyId, "family_epoch_key", { familyKey: stablePasskey }),
                prevEpochKeyForWrap
                  ? wrapSecretWithOwnerKey(famDerived.kE2ee, familyId, "family_epoch_prev", { familyKey: prevEpochKeyForWrap })
                  : Promise.resolve(null),
              ]);
              await apiFetch("/api/v1/dashboard/keys/rotate-epoch", {
                method: "POST",
                body: JSON.stringify({
                  previousKeyVersion: nextVersion - 1,
                  wrappedEpochKeyBlob,
                  wrappedPrevEpochKeyBlob,
                  memberAuthProofHex: famDerived.memberAuthProofHex,
                  ownerAuthProofHex: ownDerived.ownerAuthProofHex,
                  adminPublicKeySpkiB64: ecdhPair.publicKeySpkiB64,
                  wrappedAdminPrivateKeyBlob,
                  wrappedFamilyKeyForOwnerBlob,
                  ...(ecdhPair.publicKeyJwkStr ? { ownerEcdhPublicJwk: ecdhPair.publicKeyJwkStr } : {}),
                  reason: "owner_epoch_rotation",
                }),
              });
            } else {
              const endpoint = isRotation ? "/api/v1/dashboard/keys/rotate" : "/api/v1/dashboard/v2-keys";
              await apiFetch(endpoint, {
                method: "POST",
                body: JSON.stringify({
                  ...(isRotation || stablePasskey !== famKey ? { wrappedDataKeyBlob: await wrapSecretWithOwnerKey(famDerived.kE2ee, familyId, "family_data_key", { familyKey: stablePasskey }) } : {}),
                  ...(isRotation ? { previousKeyVersion: nextVersion - 1 } : {}),
                  memberAuthProofHex: famDerived.memberAuthProofHex,
                  ownerAuthProofHex: ownDerived.ownerAuthProofHex,
                  adminPublicKeySpkiB64: ecdhPair.publicKeySpkiB64,
                  wrappedAdminPrivateKeyBlob,
                  wrappedFamilyKeyForOwnerBlob,
                  ...(ecdhPair.publicKeyJwkStr ? { ownerEcdhPublicJwk: ecdhPair.publicKeyJwkStr } : {}),
                  keyVersion: nextVersion,
                }),
              });
            }
            vaultState = {
              ...vaultState,
              unlocked: true,
              familyId,
              ...await deriveFamilyKeys(stablePasskey, familyId),
              memberAuthProofHex: famDerived.memberAuthProofHex,
              authKE2ee: null,
              dataKeyUnwrapped: true,
              ownerUnlocked: true,
              ownerAuthProofHex: ownDerived.ownerAuthProofHex,
              kOwnerWrap: ownDerived.kOwnerWrap,
              adminEcdhPrivateKey: ecdhPair.privateKey,
              rawLoginSecret: ownKey,
              rawLoginKind: "owner",
            };
            appState.authMode = "owner_key";
            writeSessionAdminToken("");
            clearKeyInputs();
            document.getElementById("v2-keys-setup-panel")?.classList.add("is-hidden");
            showBanner(useEpochRotation ? t("msgEpochRotatedOk") : t("msgDualKeysSaved"), "ok");
            await loadLiveDashboard(true);
          } catch (err) {
            showBanner(t("msgDualKeysFail") + err.message, "danger");
          }
        });
      },
    });
  });

  document.getElementById("form-owner-transfer")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const targetAccountBlindId = document.getElementById("owner-transfer-select")?.value || "";
    if (!targetAccountBlindId) return;
    const who = lastMemberNameMap.get(targetAccountBlindId) || shortHex(targetAccountBlindId);
    openConfirmModal({
      title: t("modalTransferTitle") + " → " + who,
      desc: t("modalTransferDesc"),
      danger: true,
      onConfirm: async () => {
        if (appState.isDemo) { showBanner(t("msgOwnerTransferred"), "ok"); return; }
        try {
          await apiFetch("/api/v1/dashboard/owner/transfer", {
            method: "POST",
            body: JSON.stringify({ targetAccountBlindId }),
          });
          showBanner(t("msgOwnerTransferred"), "ok");
          await loadLiveDashboard(true);
        } catch (err) {
          showBanner(t("msgMemberFail") + err.message, "danger");
        }
      },
    });
  });

  document.getElementById("btn-revoke-all-sessions")?.addEventListener("click", () => {
    openConfirmModal({
      title: t("modalRevokeSessionsTitle"),
      desc: t("modalRevokeSessionsDesc"),
      danger: true,
      onConfirm: async () => {
        if (appState.isDemo) { showBanner(t("msgSessionsRevoked"), "ok"); return; }
        try {
          await apiFetch("/api/v1/dashboard/sessions/revoke-all", { method: "POST", body: "{}" });
          showBanner(t("msgSessionsRevoked"), "ok");
          await loadLiveDashboard(true);
        } catch (err) {
          showBanner(t("msgApiStatusPrefix") + err.message, "danger");
        }
      },
    });
  });

  document.getElementById("btn-register-member-ecdh")?.addEventListener("click", handleRegisterMemberEcdh);

  document.getElementById("btn-lock-vault")?.addEventListener("click", async () => {
    await zeroizeVaultAndSignOut("msgVaultLocked");
  });

  document.getElementById("form-unlock-vault")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const familyId = document.getElementById("input-family-id")?.value?.trim() || "";
    const passkey = document.getElementById("input-passkey")?.value?.trim() || "";
    if (!familyId || !passkey) { showBanner(t("msgNeedIdAndPasskey"), "warn"); return; }
    await runWithDerivingState("btn-unlock-vault", async () => {
      const keys = await unlockFamilyCredentials(passkey, familyId);
      if (!appState.needsBootstrap && !await checkVaultProfile(keys, familyId, appState.membersData?.members || [])) {
        showBanner(t("wrongVaultKey"), "danger");
        return;
      }
      vaultState = { ...vaultState, unlocked: true, familyId: familyId.toLowerCase(), ...keys };
      appState.keyringExpanded = null;
      await decryptFamilyLedgerBlobs(familyId.toLowerCase());
      await redeemStashedHandoffIfPresent();
      if (appState.summary?.v2KeysConfigured === false) openAndScrollToKeyring();
      showBanner(t("msgVaultUnlocked"), "ok");
      await renderAll();
    });
  });

  document.getElementById("form-seat-claim")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const accountBlindId = document.getElementById("claim-seat-select")?.value || "";
    const memberPin = document.getElementById("claim-seat-pin")?.value?.trim() || "";
    if (!/^\\d{6}$/.test(memberPin)) { showBanner(t("msgPinInvalid"), "warn"); return; }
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
      if (err.status === 429 && err.data?.retryAfterSec) {
        appState.pinLockoutUntilMs = Date.now() + Number(err.data.retryAfterSec) * 1000;
        tickLiveTimers();
      }
      showBanner(t("msgSeatClaimFail") + err.message, "danger");
    }
  });

  // First-Run Bootstrap with Mandatory Backup Modal (\`U20\`) & v0.5.0 Fair Admin Option
  document.getElementById("form-bootstrap")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const familyId = (document.getElementById("input-family-id")?.value?.trim() || crypto.randomUUID()).toLowerCase();
    const passkey = document.getElementById("input-passkey")?.value?.trim() || generateFamilyPasskey(familyId);
    const adminEmail = document.getElementById("boot-admin-email")?.value?.trim() || "";
    const nickname = document.getElementById("boot-admin-nickname")?.value?.trim() || "Admin";
    const familyName = document.getElementById("boot-family-name")?.value?.trim() || "";
    const adminHasAntigravity = document.getElementById("boot-admin-antigravity")?.checked !== false;
    const adminAccessPolicy = adminHasAntigravity ? "authorized" : "restricted";
    const privacyMode = "e2ee_strict";

    await runWithDerivingState("btn-submit-bootstrap", async () => {
      const keys = await deriveFamilyKeys(passkey, familyId, 600000);
      vaultState = { ...vaultState, unlocked: true, familyId, ...keys };
      const adminAccountBlindId = await computeAccountBlindId(keys.kBlind, adminEmail);
      const emailMasked = maskEmailPrefix3(adminEmail);
      const e2eeProfileBlob = await encryptE2eeObject(
        keys.kE2ee,
        AAD_BUILDERS.memberProfile(familyId, adminAccountBlindId),
        {
          v: 2,
          nickname,
          ...(emailMasked ? { emailMasked } : {}),
          permissions: {
            antigravity: adminHasAntigravity,
            googleOne: true,
            youtubePremium: false,
            geminiPro: adminHasAntigravity,
            playFamily: false,
          },
          tags: [],
        },
      );
      try {
        await apiFetch("/api/v1/dashboard/bootstrap", {
          method: "POST",
          body: JSON.stringify({
            familyId,
            adminAccountBlindId,
            adminAccessPolicy,
            privacyMode,
            e2eeProfileBlob,
          }),
        });
        if (familyName) {
          const e2eeFamilyNameBlob = await encryptE2eeObject(keys.kE2ee, AAD_BUILDERS.familyName(familyId), { name: familyName });
          await apiFetch("/api/v1/dashboard/family-ledger", {
            method: "PUT",
            body: JSON.stringify({ e2eeFamilyNameBlob }),
          }).catch(() => {});
        }
        appState.keyringExpanded = null;
        showBanner(t("msgBootstrapOk"), "ok");
        openMandatoryBackupModal({
          familyId,
          familyKey: passkey,
          keyVersion: 1,
          onAck: async () => { await loadLiveDashboard(); },
        });
      } catch (err) {
        showBanner(t("msgBootstrapFail") + err.message, "danger");
      }
    });
  });

  // Slot Queue Form
  document.getElementById("btn-toggle-slot-form")?.addEventListener("click", () => {
    document.getElementById("form-slot-reserve")?.classList.toggle("is-hidden");
  });
  document.getElementById("form-slot-reserve")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const bucketId = document.getElementById("slot-bucket-select")?.value || "3p-5h";
    const workloadKind = document.getElementById("slot-workload-select")?.value || "heavy_swarm";
    const durationMinutes = Number(document.getElementById("slot-duration-select")?.value || 30);
    await handleSlotQueueAction({ op: "reserve", bucketId, workloadKind, durationMinutes });
    document.getElementById("form-slot-reserve")?.classList.add("is-hidden");
  });
  document.getElementById("btn-slot-request-grace")?.addEventListener("click", async () => {
    const activeLease = (appState.summary?.liveState?.activeLeases || [])[0];
    await handleSlotQueueAction({
      op: "request_grace",
      ...(activeLease?.leaseId ? { targetLeaseId: activeLease.leaseId } : {}),
      graceSeconds: 120,
    });
  });

  // Enrollment Codes + One-Click Join String + Pure Inline SVG QR (\`U32\`)
  document.getElementById("enroll-advanced-output")?.addEventListener("toggle", () => {
    refreshJoinUriAndQr(appState.summary?.family?.familyId);
  });
  document.getElementById("enroll-api-endpoint")?.addEventListener("input", (e) => {
    const val = e.currentTarget.value.trim();
    try { localStorage.setItem(ENROLL_API_HOST_STORAGE_KEY, val); } catch { /* ignore */ }
    refreshJoinUriAndQr(appState.summary?.family?.familyId || vaultState.familyId);
  });

  document.getElementById("btn-issue-enroll")?.addEventListener("click", async (event) => {
    const issueButton = event.currentTarget;
    const outBox = document.getElementById("enroll-output");
    const codeEl = document.getElementById("enroll-code-text");
    const expEl = document.getElementById("enroll-expiry-text");
    const batchHost = document.getElementById("enroll-batch-list");
    const ttlSeconds = Number(document.getElementById("enroll-ttl-select")?.value || 86400);
    const count = Number(document.getElementById("enroll-count-select")?.value || 1);
    const boundAccountBlindId = document.getElementById("enroll-bound-seat-select")?.value || "";

    const renderIssued = (codes) => {
      const first = codes[0];
      const advanced = document.getElementById("enroll-advanced-output");
      if (advanced) advanced.open = false;
      document.getElementById("btn-copy-join-uri")?.classList.toggle("is-hidden", codes.length > 1);
      if (codeEl) codeEl.textContent = first.enrollmentCode;
      if (expEl) {
        expEl.setAttribute("data-enroll-expires-ms", String(first.expiresAtMs));
        expEl.textContent = t("enrollCountdownPrefix") + formatDurationShort(Math.max(0, first.expiresAtMs - Date.now()));
      }
      if (batchHost) {
        clearChildren(batchHost);
        if (codes.length > 1) {
          batchHost.classList.remove("is-hidden");
          codes.forEach((c, i) => {
            const row = el("div", "enroll-code-row");
            row.appendChild(el("span", "meta-note", "#" + (i + 1)));
            const copyJoin = el("button", "btn btn--secondary btn--sm", t("btnCopyJoinUri") + " #" + (i + 1));
            copyJoin.type = "button";
            copyJoin.addEventListener("click", async () => {
              if (codeEl) codeEl.textContent = c.enrollmentCode;
              refreshJoinUriAndQr(appState.summary?.family?.familyId || vaultState.familyId);
              if (await copyTextSafe(joinUriForCode(c.enrollmentCode))) {
                showBanner("#" + (i + 1) + " · " + t("msgJoinUriCopied"), "ok");
              }
            });
            row.appendChild(copyJoin);
            batchHost.appendChild(row);
          });
        } else {
          batchHost.classList.add("is-hidden");
        }
      }
      outBox?.classList.remove("is-hidden");
      refreshJoinUriAndQr(appState.summary?.family?.familyId || vaultState.familyId);
    };

    if (appState.isDemo) {
      const nowMs = Date.now();
      const codes = [];
      for (let i = 0; i < count; i++) {
        const bytes = new Uint8Array(24);
        crypto.getRandomValues(bytes);
        codes.push({ enrollmentCode: "agy-enroll-v1-" + bytesToBase64Url(bytes), codeHash: bytesToHex(bytes).padEnd(64, "0"), expiresAtMs: nowMs + ttlSeconds * 1000 });
      }
      renderIssued(codes);
      return;
    }

    try {
      issueButton.disabled = true;
      const body = { ttlSeconds, count };
      if (boundAccountBlindId) body.boundAccountBlindId = boundAccountBlindId;
      const res = await apiFetch("/api/v1/dashboard/enroll-code", { method: "POST", body: JSON.stringify(body) });
      const codes = Array.isArray(res.codes) && res.codes.length > 0 ? res.codes : [res];
      renderIssued(codes);
      const listRes = await apiFetch("/api/v1/dashboard/enrollment-codes").catch(() => null);
      if (listRes?.codes) {
        appState.enrollmentCodes = listRes.codes;
        renderEnrollmentPanel(appState.summary?.family?.familyId, lastMemberNameMap);
      }
    } catch (err) {
      showBanner(t("msgEnrollFail") + err.message, "danger");
    } finally {
      issueButton.disabled = false;
    }
  });

  document.getElementById("btn-copy-enroll")?.addEventListener("click", async () => {
    const text = document.getElementById("enroll-code-text")?.textContent?.trim() || "";
    if (await copyTextSafe(text)) showBanner(t("msgEnrollCopied"), "ok");
  });
  document.getElementById("btn-copy-join-uri")?.addEventListener("click", async () => {
    const text = document.getElementById("enroll-join-uri")?.textContent?.trim() || "";
    if (await copyTextSafe(text)) showBanner(t("msgJoinUriCopied"), "ok");
  });

  // Voting Rules & Grant Request Form
  document.getElementById("btn-toggle-voting-settings")?.addEventListener("click", () => {
    document.getElementById("form-voting-settings")?.classList.toggle("is-hidden");
  });
  document.getElementById("form-voting-settings")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const votingQuorumMode = document.getElementById("voting-quorum-mode")?.value || "all";
    const votingTtlMinutes = Number(document.getElementById("voting-ttl-minutes")?.value || 30);
    if (appState.isDemo) {
      appState.votingSettings = { votingQuorumMode, votingTtlMinutes };
      document.getElementById("form-voting-settings")?.classList.add("is-hidden");
      showBanner(t("msgVotingSettingsSaved"), "ok");
      return;
    }
    try {
      await apiFetch("/api/v1/dashboard/voting-settings", {
        method: "PUT",
        body: JSON.stringify({ votingQuorumMode, votingTtlMinutes }),
      });
      appState.votingSettings = { votingQuorumMode, votingTtlMinutes };
      document.getElementById("form-voting-settings")?.classList.add("is-hidden");
      showBanner(t("msgVotingSettingsSaved"), "ok");
    } catch (err) {
      showBanner(t("msgGrantFail") + err.message, "danger");
    }
  });

  document.getElementById("btn-open-grant-form")?.addEventListener("click", () => {
    document.getElementById("form-request-grant")?.classList.toggle("is-hidden");
    const bucketSel = document.getElementById("grant-bucket-id");
    syncGrantResetFieldFromBucket(bucketSel?.value || "3p-5h");
  });
  document.getElementById("grant-bucket-id")?.addEventListener("change", (e) => {
    syncGrantResetFieldFromBucket(e.currentTarget.value || "3p-5h");
  });
  document.getElementById("grant-reset-ms")?.addEventListener("input", (e) => {
    const val = Number(e.currentTarget.value || 0);
    const display = document.getElementById("grant-reset-display");
    if (display && val > 0) display.textContent = formatResetCombined(val, Date.now());
  });

  document.getElementById("form-request-grant")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const accountBlindId = document.getElementById("grant-blind-id")?.value?.trim() || "";
    const bucketId = document.getElementById("grant-bucket-id")?.value?.trim() || "3p-5h";
    const windowResetAtMs = Number(document.getElementById("grant-reset-ms")?.value);
    if (!(windowResetAtMs > Date.now())) {
      showBanner(appState.locale === "zh-CN" ? "请先刷新配额并确认重置时间。" : "Refresh quota to confirm the reset time.", "warn");
      return;
    }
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
        grantId, accountBlindId, bucketId, windowResetAtMs, extraPpm, status: "pending", e2eeReasonBlob,
        approveCount: 1, rejectCount: 0, requiredApprovals: Math.floor(authCnt / 2) + 1, eligibleVoterCount: authCnt,
        quorumMode: appState.votingSettings.votingQuorumMode, myVote: "approve",
        expiresAtMs: Date.now() + appState.votingSettings.votingTtlMinutes * 60_000, createdAtMs: Date.now(),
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
          op: "request", grantId, accountBlindId, bucketId, windowResetAtMs, extraPpm,
          ...(e2eeReasonBlob ? { e2eeReasonBlob } : {}),
        }),
      });
      const reasonEl = document.getElementById("grant-reason-note");
      if (reasonEl) reasonEl.value = "";
      document.getElementById("form-request-grant")?.classList.add("is-hidden");
      await loadLiveDashboard(true);
    } catch (err) {
      showBanner(t("msgGrantFail") + err.message, "danger");
    }
  });

  // 6-Person E2EE Group Chat (\`B-06\` + \`B-03\` + \`U10\`: timeScope "0", real keyVersion, draft preserved on fail, single-room refresh, live 1000-char counter)
  const updateChatCharCounter = () => {
    const inp = document.getElementById("chat-msg-input");
    const cnt = document.getElementById("chat-char-counter");
    if (!inp || !cnt) return;
    const len = inp.value.length;
    cnt.textContent = len + "/" + CHAT_MAX_CHARS;
    cnt.classList.toggle("chat-char-counter--warn", len >= 900);
  };
  document.getElementById("chat-msg-input")?.addEventListener("input", updateChatCharCounter);

  document.getElementById("btn-toggle-new-room")?.addEventListener("click", () => {
    document.getElementById("form-new-chat-room")?.classList.toggle("is-hidden");
  });
  document.getElementById("btn-toggle-room-members")?.addEventListener("click", () => {
    document.getElementById("chat-room-members-panel")?.classList.toggle("is-hidden");
  });
  document.getElementById("btn-chat-add-member")?.addEventListener("click", async () => {
    const activeRoom = (appState.chatRooms || []).find((r) => r.roomId === appState.activeChatRoomId);
    const memberId = document.getElementById("chat-add-member-select")?.value || "";
    if (!activeRoom || !memberId) return;
    await handleUpdateChatRoomMember(activeRoom, "add", memberId);
  });
  document.getElementById("btn-chat-rekey-room")?.addEventListener("click", async () => {
    const activeRoom = (appState.chatRooms || []).find((r) => r.roomId === appState.activeChatRoomId);
    if (!activeRoom) return;
    await handleRekeyChatRoom(activeRoom);
  });

  document.getElementById("form-new-chat-room")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const roomName = document.getElementById("chat-new-room-name")?.value?.trim() || "";
    if (!roomName) { showBanner(t("chatErrEmptyName"), "warn"); return; }
    if (!vaultState.unlocked) { showBanner(t("chatErrLocked"), "warn"); return; }
    const checked = Array.from(document.querySelectorAll(".chat-member-cb:checked")).map((n) => n.value);
    const myBlind = appState.summary?.viewer?.accountBlindId || checked[0] || "";
    const memberIds = Array.from(new Set([myBlind, ...checked].filter(Boolean)));
    if (memberIds.length > 6) { showBanner(t("msgChatLimitMax6"), "warn"); return; }
    const familyId = appState.summary?.family?.familyId || vaultState.familyId;
    const roomId = crypto.randomUUID();
    const e2eeRoomNameBlob = await encryptE2eeObject(
      vaultState.kE2ee,
      AAD_BUILDERS.chatRoomName(familyId, roomId, 1),
      { name: roomName },
    );

    let roomKeyWraps;
    try {
      if (!appState.isDemo) roomKeyWraps = await makeRoomWraps(familyId, roomId, memberIds, 1);
    } catch (err) { showBanner(err.message, "warn"); return; }

    if (appState.isDemo) {
      appState.chatRooms.unshift({
        roomId, e2eeRoomNameBlob, creatorAccountBlindId: myBlind, keyVersion: 1,
        isDefaultFamilyRoom: false, memberAccountBlindIds: memberIds, createdAtMs: Date.now(),
      });
      appState.activeChatRoomId = roomId;
      const nameInput = document.getElementById("chat-new-room-name");
      if (nameInput) nameInput.value = "";
      document.getElementById("form-new-chat-room")?.classList.add("is-hidden");
      showBanner(t("msgChatRoomCreated"), "ok");
      await renderChatSection(familyId, lastMemberNameMap);
      return;
    }
    try {
      await apiFetch("/api/v1/dashboard/chat/rooms", {
        method: "POST",
        body: JSON.stringify({
          roomId, e2eeRoomNameBlob, memberAccountBlindIds: memberIds,
          ...(roomKeyWraps ? { roomKeyWraps } : {}),
        }),
      });
      appState.activeChatRoomId = roomId;
      const nameInput = document.getElementById("chat-new-room-name");
      if (nameInput) nameInput.value = "";
      document.getElementById("form-new-chat-room")?.classList.add("is-hidden");
      showBanner(t("msgChatRoomCreated"), "ok");
      const res = await apiFetch("/api/v1/dashboard/chat/rooms");
      appState.chatRooms = res.rooms || [];
      appState.chatMessages = [];
      await renderChatSection(familyId, lastMemberNameMap);
    } catch (err) {
      showBanner(t("msgChatFail") + err.message, "danger");
    }
  });

  const sendChatText = async (text, msgKind = "text") => {
    const familyId = appState.summary?.family?.familyId || vaultState.familyId;
    const roomId = appState.activeChatRoomId;
    if (!vaultState.unlocked || !vaultState.kChatBase) { showBanner(t("chatErrLocked"), "warn"); return false; }
    if (!roomId) { showBanner(t("chatErrNoRoom"), "warn"); return false; }
    if (!appState.isDemo && !appState.summary?.viewer?.accountBlindId) { showBanner(t("chatErrNeedSeatClaim"), "warn"); return false; }
    const activeRoom = (appState.chatRooms || []).find((r) => r.roomId === roomId);
    const roomKey = await resolveRoomAesKey(familyId, activeRoom);
    if (!roomKey) { showBanner(appState.locale === "en" ? "This device has no private room key. Ask the room owner to refresh membership keys." : "此设备缺少私聊密钥，请登记本机密钥，再让群主更新成员密钥。", "warn"); return false; }

    const trimmed = String(text || "").slice(0, CHAT_MAX_CHARS);
    if (!trimmed) return false;
    const msgId = crypto.randomUUID();
    const sentAtMs = Date.now();
    // B-06 Fix: Encrypt with deterministic timeScope "0"!
    const e2eeBodyBlob = await encryptE2eeObject(roomKey, AAD_BUILDERS.chatMsg(familyId, roomId, msgId), { text: trimmed });

    if (appState.isDemo) {
      appState.chatMessages.push({
        msgId, roomId, senderAccountBlindId: appState.summary?.viewer?.accountBlindId || "",
        msgKind, e2eeBodyBlob, sentAtMs,
      });
      await renderChatMessages();
      return true;
    }
    try {
      const res = await apiFetch("/api/v1/dashboard/chat/messages", {
        method: "POST",
        body: JSON.stringify({ roomId, msgId, msgKind, e2eeBodyBlob, keyVersion: activeRoom.keyVersion, clientSentAtMs: sentAtMs }),
      });
      const created = {
        msgId: res.msgId || msgId,
        roomId,
        senderAccountBlindId: appState.summary?.viewer?.accountBlindId || "",
        msgKind,
        e2eeBodyBlob,
        sentAtMs: res.sentAtMs || sentAtMs,
      };
      if (!appState.chatMessages.some((m) => m.msgId === created.msgId)) {
        appState.chatMessages.push(created);
      }
      await renderChatMessages();
      return true;
    } catch (err) {
      showBanner(t("msgChatFail") + err.message, "danger");
      return false;
    }
  };

  document.getElementById("form-chat-send")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const input = document.getElementById("chat-msg-input");
    const sendBtn = document.getElementById("btn-chat-send");
    const text = input?.value?.trim() || "";
    if (!text) return;
    if (sendBtn) sendBtn.disabled = true;
    try {
      const ok = await sendChatText(text, "text");
      // Clear draft ONLY when send succeeded!
      if (ok && input) {
        input.value = "";
        updateChatCharCounter();
      }
    } finally {
      if (sendBtn) sendBtn.disabled = false;
    }
  });

  document.getElementById("btn-chat-share-quota")?.addEventListener("click", async () => {
    await sendChatText(buildZeroPiiStatusCardText(appState.locale), "quota_card");
  });

  // Jump from Overview Reconciliation directly to Pool USD Calibration manager
  document.getElementById("btn-jump-pool-calib")?.addEventListener("click", () => {
    appState.activeNav = "sec-owner";
    applyDashboardViewMode();
    const card = document.getElementById("price-catalog-card");
    if (card) {
      card.scrollIntoView({ behavior: "smooth", block: "start" });
      card.focus?.({ preventScroll: true });
    }
  });

  // Member 4-Bucket Dynamic Elastic Form Wiring
  document.getElementById("btn-batch-family-policy")?.addEventListener("click", () => {
    openBatchFamilyPolicyDrawer();
  });
  document.getElementById("btn-fill-recommended-policy")?.addEventListener("click", () => {
    fillRecommendedElasticDefaults();
  });
  document.getElementById("member-policy-apply-all")?.addEventListener("change", () => update4BucketPolicySums(false));
  document.getElementById("btn-toggle-add-member")?.addEventListener("click", () => {
    const form = document.getElementById("form-add-member");
    if (!form) return;
    const willOpen = form.classList.contains("is-hidden") || appState.batchPolicyOnly;
    resetMemberFormDrawer();
    form.classList.toggle("is-hidden", !willOpen);
  });
  document.getElementById("btn-cancel-member-edit")?.addEventListener("click", () => {
    resetMemberFormDrawer();
    document.getElementById("form-add-member")?.classList.add("is-hidden");
  });
  document.getElementById("member-email-local")?.addEventListener("input", async (e) => {
    const email = e.currentTarget.value.trim();
    const maskedPreview = document.getElementById("member-email-masked-preview");
    const masked = maskEmailPrefix3(email);
    if (maskedPreview) {
      maskedPreview.textContent = masked
        ? t("memberEmailMaskedPrefix") + masked
        : appState.editingMemberPrevEmailMasked
          ? t("memberEmailMaskedPrefix") + appState.editingMemberPrevEmailMasked
          : "";
    }
    const blindInput = document.getElementById("member-blind-id");
    if (email && vaultState.unlocked && blindInput && !blindInput.readOnly) {
      blindInput.value = await computeAccountBlindId(vaultState.kBlind, email);
      update4BucketPolicySums();
    }
  });
  document.getElementById("perm-antigravity")?.addEventListener("change", (e) => {
    const polSel = document.getElementById("member-access-policy");
    if (polSel) polSel.value = e.currentTarget.checked ? "authorized" : "restricted";
    syncRestrictedAdminHint();
    update4BucketPolicySums();
  });
  document.getElementById("member-access-policy")?.addEventListener("change", (e) => {
    const cb = document.getElementById("perm-antigravity");
    if (cb) cb.checked = e.currentTarget.value !== "restricted";
    syncRestrictedAdminHint();
    update4BucketPolicySums();
  });
  document.getElementById("member-role")?.addEventListener("change", syncRestrictedAdminHint);
  document.getElementById("member-tags-input")?.addEventListener("input", renderMemberTagsPreview);
  for (const spec of BUCKET_POLICY_DOM_SPEC) {
    const onAllocManualEdit = () => {
      const modeSel = document.getElementById(spec.modeId);
      if (modeSel && modeSel.value === "auto") {
        modeSel.value = "fixed";
      }
      update4BucketPolicySums(false);
    };
    document.getElementById(spec.allocId)?.addEventListener("input", onAllocManualEdit);
    document.getElementById(spec.allocId)?.addEventListener("change", onAllocManualEdit);
    for (const id of [
      spec.burstId,
      spec.freezeId,
      spec.tailBurstId,
      spec.tailFloorId,
      spec.tailMinsId,
      spec.hardBlockId,
    ]) {
      document.getElementById(id)?.addEventListener("input", () => update4BucketPolicySums(false));
      document.getElementById(id)?.addEventListener("change", () => update4BucketPolicySums(false));
    }
  }

  document.getElementById("form-add-member")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const isBatchOnly = Boolean(appState.batchPolicyOnly);
    const applyToAllAuthorized = Boolean(
      isBatchOnly || document.getElementById("member-policy-apply-all")?.checked,
    );
    const authMembers = (appState.membersData?.members || []).filter(
      (m) => m.accessPolicy === "authorized" && (m.status || "active") === "active",
    );

    const email = document.getElementById("member-email-local")?.value?.trim() || "";
    let accountBlindId = document.getElementById("member-blind-id")?.value?.trim().toLowerCase() || "";
    if (isBatchOnly) {
      accountBlindId = authMembers[0]?.accountBlindId || "";
      if (!/^[0-9a-f]{64}$/.test(accountBlindId)) {
        showBanner(t("msgBatchPolicyNoAuth"), "warn");
        return;
      }
    } else {
      if (!accountBlindId && email && vaultState.unlocked) {
        accountBlindId = await computeAccountBlindId(vaultState.kBlind, email);
      }
      if (!/^[0-9a-f]{64}$/.test(accountBlindId)) {
        showBanner(t("msgNeedValidBlindId"), "warn");
        return;
      }
    }

    const nickname = document.getElementById("member-nickname")?.value?.trim() || "";
    const accessPolicy = isBatchOnly
      ? "authorized"
      : document.getElementById("member-access-policy")?.value || "authorized";
    const role = document.getElementById("member-role")?.value || "member";
    const status = document.getElementById("member-status")?.value || "active";
    const expDateStr = document.getElementById("member-expires-date")?.value?.trim() || "";
    const expiresAtMs = expDateStr ? Date.parse(expDateStr + "T23:59:59Z") : null;
    const emailMasked = maskEmailPrefix3(email) || appState.editingMemberPrevEmailMasked || "";
    const permissions = {
      antigravity: accessPolicy !== "restricted",
      googleOne: Boolean(document.getElementById("perm-googleOne")?.checked),
      youtubePremium: Boolean(document.getElementById("perm-youtubePremium")?.checked),
      geminiPro: Boolean(document.getElementById("perm-geminiPro")?.checked),
      playFamily: Boolean(document.getElementById("perm-playFamily")?.checked),
    };
    const tags = parseCustomTagsInput(document.getElementById("member-tags-input")?.value || "");

    const rawEffectiveMode = document.getElementById("member-policy-effective-mode")?.value || "next_window";
    const effectiveMode =
      accessPolicy === "restricted" ? "immediate" : (rawEffectiveMode === "immediate" ? "immediate" : "next_window");
    const policies = buildPoliciesFromForm(accountBlindId, accessPolicy, applyToAllAuthorized);
    for (const p of policies) {
      if (p.burstMaxPpm < p.allocatedPpm) {
        showBanner(t("policyErrBurstBelowFloor"), "warn");
        return;
      }
      if (p.tailBurstMaxPpm < p.allocatedPpm || (p.tailWindowMinutes > 0 && p.tailBurstMaxPpm < p.burstMaxPpm)) {
        showBanner(t("policyErrTailBelowBurst"), "warn");
        return;
      }
    }

    const familyId = appState.summary?.family?.familyId || vaultState.familyId;
    let e2eeProfileBlob;
    if (!isBatchOnly && vaultState.unlocked && vaultState.familyId === familyId) {
      e2eeProfileBlob = await encryptE2eeObject(
        vaultState.kE2ee,
        AAD_BUILDERS.memberProfile(familyId, accountBlindId),
        {
          v: 2,
          nickname: nickname || shortHex(accountBlindId),
          ...(emailMasked ? { emailMasked } : {}),
          permissions,
          tags,
        },
      );
    }

    if (appState.isDemo) {
      if (!isBatchOnly) {
        const existing = appState.membersData?.members?.find((m) => m.accountBlindId === accountBlindId);
        if (existing) {
          existing.role = role; existing.accessPolicy = accessPolicy; existing.status = status; existing.expiresAtMs = expiresAtMs;
          if (e2eeProfileBlob) existing.e2eeProfileBlob = e2eeProfileBlob;
          existing.policies = accessPolicy === "restricted" ? [] : policies;
        } else {
          appState.membersData?.members?.push({
            accountBlindId, role, accessPolicy, status, expiresAtMs, pluginInstalled: false, activeStatus: "not_installed",
            hasPin: false, e2eeProfileBlob, policies: accessPolicy === "restricted" ? [] : policies, todayUsage: { stepsCount: 0, totalTokens: 0, costMicroUsd: 0 },
          });
        }
      }
      if (applyToAllAuthorized && accessPolicy !== "restricted") {
        for (const spec of BUCKET_POLICY_DOM_SPEC) {
          const { solved } = solveBucketStateFromForm(spec, accountBlindId, true, false);
          const tmpl = policies.find((x) => x.bucketId === spec.bucketId);
          for (const m of appState.membersData?.members || []) {
            if (m.accessPolicy === "authorized" && (m.status || "active") === "active") {
              const sItem = solved.byAccount.get(m.accountBlindId);
              const nextP = { ...(tmpl || {}), accountBlindId: m.accountBlindId, allocatedPpm: sItem ? sItem.allocatedPpm : (tmpl?.allocatedPpm || 0) };
              m.policies = [...(m.policies || []).filter((x) => x.bucketId !== spec.bucketId), nextP];
            }
          }
        }
      }
      const activeDevs = (appState.membersData?.devices || []).filter((d) => d.status === "active" && !(d.retiredAtMs > 0));
      appState.lastPolicySyncReceipt = {
        policyRevision: Number(appState.summary?.family?.policyRevision || 1) + 1,
        syncedDevices: activeDevs.length,
        totalActiveDevices: activeDevs.length,
      };
      resetMemberFormDrawer();
      document.getElementById("form-add-member")?.classList.add("is-hidden");
      showBanner(formatPolicySyncReceipt(appState.lastPolicySyncReceipt, appState.locale), "ok");
      await renderAll();
      return;
    }

    try {
      if (!isBatchOnly) {
        await apiFetch("/api/v1/dashboard/members", {
          method: "POST",
          body: JSON.stringify({
            accountBlindId, role, accessPolicy, status, expiresAtMs,
            ...(e2eeProfileBlob ? { e2eeProfileBlob } : {}),
          }),
        });
      }
      const polRes = await apiFetch("/api/v1/dashboard/policies", {
        method: "PUT",
        body: JSON.stringify({
          policies,
          effectiveMode,
          ...(applyToAllAuthorized && accessPolicy !== "restricted" ? { applyToAllAuthorized: true } : {}),
        }),
      });
      if (polRes?.syncReceipt) {
        appState.lastPolicySyncReceipt = polRes.syncReceipt;
      }
      resetMemberFormDrawer();
      document.getElementById("form-add-member")?.classList.add("is-hidden");
      showBanner(
        polRes?.syncReceipt ? formatPolicySyncReceipt(polRes.syncReceipt, appState.locale) : t("msgPolicyLiveOk"),
        "ok",
      );
      await loadLiveDashboard(true);
    } catch (err) {
      showBanner(t("msgMemberFail") + err.message, "danger");
    }
  });

  // Governance: Ledger, Covenant, Family Name & Soft-Diplomacy
  document.getElementById("btn-edit-family-name")?.addEventListener("click", openFamilyNameModal);
  document.getElementById("btn-save-ledger-all")?.addEventListener("click", () => saveFamilyLedgerAll());
  document.querySelectorAll("[data-renewal-days]").forEach((btn) => {
    btn.addEventListener("click", () => handleNotifyRenewal(Number(btn.getAttribute("data-renewal-days") || 3)));
  });

  document.getElementById("btn-toggle-covenant-edit")?.addEventListener("click", () => {
    const form = document.getElementById("form-covenant-edit");
    if (!form) return;
    const willShow = form.classList.contains("is-hidden");
    if (willShow) {
      const cov = appState.decryptedCovenant || defaultCovenantObject(appState.locale);
      const rIn = document.getElementById("covenant-rules-input");
      const oSel = document.getElementById("covenant-overage-select");
      const qIn = document.getElementById("covenant-quiet-input");
      if (rIn) rIn.value = (cov.rules || []).join("\\n");
      if (oSel) oSel.value = cov.suggestedOverageSetting || "never";
      if (qIn) qIn.value = cov.quietHoursNote || "";
    }
    form.classList.toggle("is-hidden");
  });

  document.getElementById("form-covenant-edit")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const rawRules = document.getElementById("covenant-rules-input")?.value || "";
    const rules = rawRules.split(/\\r?\\n/).map((s) => s.trim()).filter(Boolean);
    const suggestedOverageSetting = document.getElementById("covenant-overage-select")?.value || "never";
    const quietHoursNote = document.getElementById("covenant-quiet-input")?.value?.trim() || "";
    await saveFamilyLedgerAll({
      overrideCovenant: { version: 1, updatedAtMs: Date.now(), rules, suggestedOverageSetting, quietHoursNote },
    });
    document.getElementById("form-covenant-edit")?.classList.add("is-hidden");
  });

  document.getElementById("diplomacy-scenario-select")?.addEventListener("change", syncSoftDiplomacyPreview);
  document.getElementById("btn-diplomacy-copy")?.addEventListener("click", async () => {
    const text = document.getElementById("diplomacy-preview")?.value || "";
    if (await copyTextSafe(text)) showBanner(t("msgDiplomacyCopied"), "ok");
  });
  document.getElementById("btn-diplomacy-send-chat")?.addEventListener("click", async () => {
    const text = document.getElementById("diplomacy-preview")?.value?.trim() || "";
    if (!text) return;
    if (await sendChatText(text, "text")) showBanner(t("msgCopiedGeneric"), "ok");
  });

  // Zero-PII Webhooks (6 Platforms: Generic, Telegram, Feishu, DingTalk, WeCom, Discord) & Browser DND
  document.getElementById("btn-toggle-wh-form")?.addEventListener("click", () => {
    document.getElementById("form-webhook")?.classList.toggle("is-hidden");
  });
  document.getElementById("btn-cancel-wh-edit")?.addEventListener("click", () => {
    document.getElementById("form-webhook")?.classList.add("is-hidden");
  });
  document.getElementById("form-webhook")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const rawChan = String(document.getElementById("wh-channel-type")?.value || "generic").toLowerCase();
    const channelType = SUPPORTED_WEBHOOK_CHANNELS.has(rawChan) ? rawChan : "generic";
    const label = document.getElementById("wh-label")?.value?.trim() || "";
    const targetUrl = document.getElementById("wh-target-url")?.value?.trim() || "";
    const secretToken = document.getElementById("wh-secret-token")?.value?.trim() || "";
    const cooldownSec = Math.max(30, Math.min(86400, Number(document.getElementById("wh-cooldown-sec")?.value || 300)));
    const events = Array.from(document.querySelectorAll(".wh-ev-cb:checked")).map((cb) => cb.value);
    if (!label || !targetUrl || events.length === 0) return;

    if (appState.isDemo) {
      appState.webhooks.unshift({
        webhookId: crypto.randomUUID(), channelType, label, targetUrl, hasSecret: Boolean(secretToken),
        events, enabled: true, cooldownSec, lastStatusCode: 200,
      });
      document.getElementById("form-webhook")?.classList.add("is-hidden");
      showBanner(t("msgWebhookSaved"), "ok");
      renderNotificationsModule(true);
      return;
    }
    try {
      await apiFetch("/api/v1/dashboard/webhooks", {
        method: "POST",
        body: JSON.stringify({
          channelType, label, targetUrl,
          ...(secretToken ? { secretToken } : {}),
          events, enabled: true, cooldownSec,
        }),
      });
      document.getElementById("form-webhook")?.classList.add("is-hidden");
      ["wh-label", "wh-target-url", "wh-secret-token"].forEach((id) => {
        const n = document.getElementById(id);
        if (n) n.value = "";
      });
      showBanner(t("msgWebhookSaved"), "ok");
      await loadLiveDashboard(true);
    } catch (err) {
      showBanner(t("msgApiStatusPrefix") + err.message, "danger");
    }
  });

  document.getElementById("btn-toggle-browser-notify")?.addEventListener("click", async () => {
    if (typeof Notification === "undefined") return;
    if (appState.browserNotifyEnabled && Notification.permission === "granted") {
      appState.browserNotifyEnabled = false;
      writeBoolPref(BROWSER_NOTIFY_STORAGE_KEY, false);
    } else {
      const perm = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
      appState.browserNotifyEnabled = perm === "granted";
      writeBoolPref(BROWSER_NOTIFY_STORAGE_KEY, appState.browserNotifyEnabled);
    }
    renderNotificationsModule(appState.isDemo || appState.summary?.viewer?.role === "admin");
  });

  const saveDndFromDom = () => {
    appState.dndPrefs.enabled = Boolean(document.getElementById("dnd-enabled")?.checked);
    appState.dndPrefs.start = document.getElementById("dnd-start")?.value || "23:00";
    appState.dndPrefs.end = document.getElementById("dnd-end")?.value || "08:00";
    writeDndPrefs(appState.dndPrefs);
    renderNotificationsModule(appState.isDemo || appState.summary?.viewer?.role === "admin");
  };
  document.getElementById("dnd-enabled")?.addEventListener("change", saveDndFromDom);
  document.getElementById("dnd-start")?.addEventListener("change", saveDndFromDom);
  document.getElementById("dnd-end")?.addEventListener("change", saveDndFromDom);
  document.getElementById("btn-focus-mute-1h")?.addEventListener("click", () => {
    const nowMs = Date.now();
    appState.dndPrefs.focusMuteUntilMs = appState.dndPrefs.focusMuteUntilMs > nowMs ? 0 : nowMs + 3_600_000;
    writeDndPrefs(appState.dndPrefs);
    renderNotificationsModule(appState.isDemo || appState.summary?.viewer?.role === "admin");
  });

  // Owner Events Pagination, Filters & Export (\`U30\`, \`B-26\`)
  const queryEventsFirstPage = async () => {
    appState.eventsPageStack = [];
    appState.eventsCurrentCursor = null;
    await loadEventsPage(null);
  };
  document.getElementById("btn-load-events")?.addEventListener("click", queryEventsFirstPage);
  ["ev-filter-member", "ev-filter-bucket", "ev-filter-from", "ev-filter-to"].forEach((id) => {
    document.getElementById(id)?.addEventListener("change", () => {
      if (appState.eventsLoaded) queryEventsFirstPage();
    });
  });
  document.getElementById("btn-events-next")?.addEventListener("click", async () => {
    if (!appState.eventsNextCursor) return;
    appState.eventsPageStack.push(appState.eventsCurrentCursor);
    appState.eventsCurrentCursor = appState.eventsNextCursor;
    await loadEventsPage(appState.eventsCurrentCursor);
  });
  document.getElementById("btn-events-prev")?.addEventListener("click", async () => {
    if (appState.eventsPageStack.length === 0) return;
    appState.eventsCurrentCursor = appState.eventsPageStack.pop() ?? null;
    await loadEventsPage(appState.eventsCurrentCursor);
  });
  document.getElementById("btn-export-events-csv")?.addEventListener("click", () => exportDecryptedEvents("csv"));
  document.getElementById("btn-export-events-json")?.addEventListener("click", () => exportDecryptedEvents("json"));

  // Interactive Trends Quick Range Tabs (24h / 7d / 30d)
  document.querySelectorAll("#trends-range-tabs [data-trends-range]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const nextRange = btn.getAttribute("data-trends-range") || "30d";
      appState.trendsRange = nextRange;
      appState.trendsSelectedIdx = -1;
      renderTrendsSvgChart();
    });
  });

  // Dynamic Price Catalog, Live ETag Sync & Audit Log Pagination
  document.getElementById("btn-sync-pricing-now")?.addEventListener("click", () => void handlePricingSyncNow());
  document.getElementById("btn-toggle-price-edit")?.addEventListener("click", () => {
    document.getElementById("form-price-entry")?.classList.toggle("is-hidden");
  });
  document.getElementById("form-price-entry")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const entry = {
      modelPattern: document.getElementById("price-model-pattern")?.value?.trim().toLowerCase() || "",
      bucketGroup: document.getElementById("price-bucket-group")?.value || "3p",
      inputPerM: Number(document.getElementById("price-in-per-m")?.value || 0),
      outputPerM: Number(document.getElementById("price-out-per-m")?.value || 0),
      cacheReadPerM: Number(document.getElementById("price-cr-per-m")?.value || 0),
      cacheWritePerM: Number(document.getElementById("price-cw-per-m")?.value || 0),
    };
    if (!entry.modelPattern) return;
    if (appState.isDemo) {
      appState.priceCatalog.priceCatalogVersion += 1;
      appState.priceCatalog.entries = [
        entry,
        ...(appState.priceCatalog.entries || []).filter((x) => x.modelPattern !== entry.modelPattern),
      ];
      document.getElementById("form-price-entry")?.classList.add("is-hidden");
      showBanner(t("msgPriceSaved"), "ok");
      renderOwnerOpsPanels(lastMemberNameMap);
      return;
    }
    try {
      const res = await apiFetch("/api/v1/dashboard/price-catalog", {
        method: "PUT",
        body: JSON.stringify({ entries: [entry] }),
      });
      document.getElementById("form-price-entry")?.classList.add("is-hidden");
      if (res.priceCatalogVersion) appState.priceCatalog.priceCatalogVersion = res.priceCatalogVersion;
      showBanner(t("msgPriceSaved"), "ok");
      await loadLiveDashboard(true);
    } catch (err) {
      showBanner(t("msgApiStatusPrefix") + err.message, "danger");
    }
  });

  document.getElementById("btn-load-audit")?.addEventListener("click", async () => {
    appState.auditPageStack = [];
    appState.auditCurrentCursor = null;
    await loadAuditPage(null);
  });
  document.getElementById("btn-audit-next")?.addEventListener("click", async () => {
    if (!appState.auditNextCursor) return;
    appState.auditPageStack.push(appState.auditCurrentCursor);
    appState.auditCurrentCursor = appState.auditNextCursor;
    await loadAuditPage(appState.auditCurrentCursor);
  });
  document.getElementById("btn-audit-prev")?.addEventListener("click", async () => {
    if (appState.auditPageStack.length === 0) return;
    appState.auditCurrentCursor = appState.auditPageStack.pop() ?? null;
    await loadAuditPage(appState.auditCurrentCursor);
  });

  // v0.5.0 Admin Client Build Integrity Hash Whitelist
  document.getElementById("form-integrity-hashes")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const raw = document.getElementById("integrity-hashes-input")?.value || "";
    const lines = raw
      .split(/[\\r\\n,;\\s]+/)
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    const deduped = Array.from(new Set(lines));
    if (deduped.some((h) => !/^[0-9a-f]{64}$/.test(h)) || deduped.length > 16) {
      showBanner(t("msgIntegrityHashesInvalid"), "warn");
      return;
    }
    if (appState.isDemo) {
      appState.expectedClientHashes = deduped;
      renderIntegrityHashesPanel();
      showBanner(t("msgIntegrityHashesSaved"), "ok");
      return;
    }
    try {
      const res = await apiFetch("/api/v1/dashboard/integrity-hashes", {
        method: "PUT",
        body: JSON.stringify({ expectedClientHashes: deduped }),
      });
      appState.expectedClientHashes = Array.isArray(res.expectedClientHashes) ? res.expectedClientHashes : deduped;
      renderIntegrityHashesPanel();
      showBanner(t("msgIntegrityHashesSaved"), "ok");
      await loadLiveDashboard(true);
    } catch (err) {
      showBanner(t("msgApiStatusPrefix") + err.message, "danger");
    }
  });

  // v0.7.0 Minimum Client Version Gate (HTTP 426)
  document.getElementById("form-min-client-version")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const raw = document.getElementById("min-client-version-input")?.value || "";
    await handleSaveMinClientVersion(raw);
  });
  document.getElementById("btn-clear-min-version")?.addEventListener("click", async () => {
    const inp = document.getElementById("min-client-version-input");
    if (inp) inp.value = "";
    await handleSaveMinClientVersion("");
  });
}

if (typeof document !== "undefined") {
  captureHashHandoffOnBoot();
  applyInitialTheme();
  applyStaticI18nToDom();
  wireEvents();
  redeemStashedHandoffIfPresent().then(() => loadLiveDashboard());
}
`;
