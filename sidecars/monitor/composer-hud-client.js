/**
 * Antigravity Optional Passive-CDP Composer Inline HUD + Floating Sidebar Account Switcher +
 * Local-Only Context/Speed Popovers + Direct Account Actions & Vote Modals (`v0.7.0`).
 *
 * Cloud & Tide companion surfaces. Host-aware ink, brass, quiet teal highlights,
 * tabular numerals and a unified 6-tier Antigravity
 * quota alert scale (`50/70/85/95/100%`: 充裕/正常/注意/预警/危急/已锁定) with WCAG AA
 * theme-aware ink tokens, dynamic host background luminance theme detection,
 * `prefers-reduced-motion` support, and zero raw emoji chrome in toolbar buttons.
 *
 * Strictly zero external resources, zero HTML string injection sinks (100% DOM
 * createElement / createElementNS / textContent), zero V8 Debugger hooks, zero global
 * renderer bridge binding exposure (uses a per-session non-enumerable closure token), and zero
 * Google OAuth token/credential access. Account switching is non-blocking (Antigravity
 * supports mid-conversation switching seamlessly) with direct official menu triggers.
 * Antigravity-only quotas (Flow buckets filtered out; never claims auto-downgrade).
 */
(function (bridgeBootstrap) {
  'use strict';

  var HUD_VERSION = '0.9.2';
  var _sessionToken =
    bridgeBootstrap && typeof bridgeBootstrap.sessionToken === 'string'
      ? bridgeBootstrap.sessionToken
      : '';
  var _bindingName =
    bridgeBootstrap && typeof bridgeBootstrap.bindingName === 'string'
      ? bridgeBootstrap.bindingName
      : '';
  var _hostSendFn = null;
  if (_bindingName && typeof window[_bindingName] === 'function') {
    _hostSendFn = window[_bindingName];
    try {
      delete window[_bindingName];
    } catch (_) {
      try {
        Object.defineProperty(window, _bindingName, {
          value: undefined,
          enumerable: false,
          configurable: true,
          writable: false,
        });
      } catch (__) {
        // Ignore non-configurable binding cleanup error
      }
    }
  }

  if (window.__agyFcHud && window.__agyFcHud.version === HUD_VERSION && !_hostSendFn) {
    return;
  }
  if (window.__agyFcHud && typeof window.__agyFcHud.destroy === 'function') {
    try {
      window.__agyFcHud.destroy();
    } catch (_) {
      // Ignore prior teardown errors
    }
  }

  var SVG_NS = 'http://www.w3.org/2000/svg';
  var STYLE_ID = 'agyfc-composer-hud-style';
  var EXT_ATTR = 'data-agy-ext-root';
  var EXT_VAL = 'agy-family-control';
  var ROOT_ATTR = 'data-agyfc-root';
  var THEME_ATTR = 'data-agyfc-theme';
  var UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
  var SAFE_ID_RE = /^[a-z0-9_-]{8,80}$/i;
  var MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var DEFAULT_BUCKET_ORDER = ['gemini-5h', 'gemini-weekly', '3p-5h', '3p-weekly', 'argon-5h', 'argon-weekly'];
  var CONV_ATTRS = ['data-conversation-id', 'data-cascade-id', 'data-thread-id', 'data-session-id', 'data-chat-id'];
  var GRANT_EXTRA_OPTIONS = [10, 15, 20, 35];

  // Multi-selector fallback lists (`U35`)
  var MODEL_SELECTOR_CANDIDATES = [
    '[data-testid="model-selector-trigger"]',
    '[data-testid*="model-selector"]',
    '[data-testid*="model-picker"]',
    'button[aria-label*="model" i]',
    'button[aria-label*="模型"]',
  ];
  var SETTINGS_BUTTON_CANDIDATES = [
    '[data-testid="settings-button"]',
    '[data-testid="sidebar-settings-button"]',
    'button[aria-label="账号"]',
    '[data-testid="account-button"]',
    'button[aria-label*="Settings" i]',
    'button[aria-label*="设置"]',
    'button[aria-label*="Account" i]',
    'button[aria-label*="账户"]',
  ];
  // Display anchors only. Never pass a text/role fallback to the native login action.
  var SIDEBAR_REGION = 'aside,nav,[role="navigation"],[data-testid*="sidebar" i]';
  var SIDEBAR_CONTROL = ':is(' + SIDEBAR_REGION + ') :is(button,[role="button"])';
  var SIDEBAR_EXCLUDE = '[data-agy-ext-root],[data-agy-powertools-root],[data-agyfc-root],' +
    '[role="dialog"],dialog,[role="menu"],[role="listbox"],[data-testid="settings-page"],' +
    '.surface-composer-card,[data-testid="composer-card"],[data-testid="chat-composer"]';
  var SIDEBAR_LABEL = /^(?:settings|account|设置|設定|账号|帐号|账户|帳戶)$/i;

  // Unified `@agy-family-control/core` 6-tier SSOT (`U14`) with WCAG AA theme-aware ink tokens
  var TIERS = [
    { minUsed: 100, id: 'L6', color: 'var(--agyfc-tier-l6)', ink: 'var(--agyfc-tier-l6-ink)', zh: '已锁定', en: 'Locked' },
    { minUsed: 95, id: 'L5', color: 'var(--agyfc-tier-l5)', ink: 'var(--agyfc-tier-l5-ink)', zh: '危急', en: 'Critical' },
    { minUsed: 85, id: 'L4', color: 'var(--agyfc-tier-l4)', ink: 'var(--agyfc-tier-l4-ink)', zh: '预警', en: 'Warning' },
    { minUsed: 70, id: 'L3', color: 'var(--agyfc-tier-l3)', ink: 'var(--agyfc-tier-l3-ink)', zh: '注意', en: 'Notice' },
    { minUsed: 50, id: 'L2', color: 'var(--agyfc-tier-l2)', ink: 'var(--agyfc-tier-l2-ink)', zh: '正常', en: 'Normal' },
    { minUsed: 0, id: 'L1', color: 'var(--agyfc-tier-l1)', ink: 'var(--agyfc-tier-l1-ink)', zh: '充裕', en: 'Plenty' },
  ];

  var COPY = {
    'zh-CN': {
      quotaTitle: 'Antigravity 家庭配额',
      quotaSub: '不含 Flow 积分 / 绝不自动降档',
      localOnlyEnrollBadge: '本地离线 · 绑定家庭组',
      localOnlyEnrollTitle: '当前为纯本地离线模式',
      localOnlyEnrollDesc: '本机配额监测与防扣硬锁已就绪。绑定自托管家庭中枢后可实时同步成员名册、提额投票与 180s 并发租约。',
      localOnlyEnrollBtn: '查看绑定步骤',
      localOnlyEnrollHideBtn: '收起指引',
      localOnlyEnrollSteps: '打开 MCP App「家庭配额控制」->「绑定与安全」标签页，粘贴管理员发来的 agy-join://v1/... 加入串与家庭口令；或在终端运行：agy-family-control join "agy-join://v1/..."',
      localOnlyEnrollCopyBtn: '复制 CLI 命令',
      localOnlyEnrollCopied: '已复制 CLI 绑定命令模板',
      noData: '待机中',
      bypass: '个人直通',
      locked: '已锁定',
      hardLockReady: '防扣硬锁就绪',
      hardLockActive: '防扣硬锁激活',
      currentModelTag: '当前模型',
      bindingTag: '瓶颈池',
      etaFmt: function (m) { return '预计 ~' + Math.round(m) + 'm 耗尽'; },
      swarmReadyGreen: '/swarm 绿灯 · 可安全并发',
      swarmReadyAmber: '/swarm 黄灯 · 建议谨慎并发',
      swarmReadyRed: '/swarm 红灯 · 建议暂缓重型并发',
      peerLeaseBannerFmt: function (n) { return '当前有 ' + n + ' 个同伴 180s 重型并发租约运行中，建议错峰'; },
      peerLeaseHudTipFmt: function (n) { return n + ' 个同伴重型租约'; },
      remindReset: '重置提醒',
      remindResetOn: '已订提醒',
      remindLease: '释放提醒',
      remindLeaseOn: '已订释放',
      copyCardBtn: '复制零隐私状态卡',
      copyCardOk: '已复制脱敏配额状态卡（可直接粘贴到群聊）',
      copyCardFail: '复制失败，请手动复制或检查剪贴板权限',
      coexistToggleLabel: 'Powertools 共存精简',
      coexistToggleHintActive: '已检测到 Powertools · 隐藏重复上下文与速率',
      coexistToggleHintStandby: '未检测到 Powertools · 待生效',
      localStatsToggleLabel: '显示本地上下文与速率',
      localStatsToggleHint: '仅读本机对话数据，绝不上传云端',
      inline5hFmt: function (pct, est) { return '5小时余 ' + (est ? '≈' : '') + pct + '%'; },
      inlineWeeklyFmt: function (pct, est) { return '周余 ' + (est ? '≈' : '') + pct + '%'; },
      usagePairFmt: function (rem, used, est) { return '余 ' + (est ? '≈' : '') + rem + '% / 用 ' + used + '%'; },
      statusReadyPersonalFmt: function (name, rem) { return name + ' 可用，个人额度还剩 ' + rem + '%'; },
      statusReadyLocalFmt: function (name, rem) { return name + ' 可用，余 ' + rem + '%'; },
      statusResumedFmt: function (name, rem) { return name + ' 已恢复，个人额度还剩 ' + rem + '%'; },
      statusNearLimitFmt: function (name, rem) { return name + ' 可用，接近用完（余 ' + rem + '%）'; },
      statusDeferredFmt: function (name) { return name + ' 可用（部分设备待同步，暂估）'; },
      statusElasticFrozenFmt: function (name) { return name + ' 暂停，弹性额度已收回'; },
      statusExactLimitFmt: function (name) { return name + ' 暂停，本轮份额已用完'; },
      statusExceededFmt: function (name) { return name + ' 暂停，已超出本轮份额'; },
      statusPoolExhaustedFmt: function (name) { return name + ' 暂停，家庭共享池已耗尽'; },
      statusRestrictedFmt: function (name) { return name + ' 暂停，当前席位受限'; },
      statusResetExpectedFmt: function (name) { return name + ' 预计已重置，等待读数'; },
      limitingWin5hTag: '当前受限于 5 小时窗口',
      limitingWinWeeklyTag: '当前受限于周窗口',
      limitingActiveWin5hTag: '当前关注：5 小时窗口',
      limitingActiveWinWeeklyTag: '当前关注：周窗口',
      ctaSelfBoost50: '一键提额 50%',
      ctaSelfBoosting: '正在提额…',
      ctaRequestWeekly: '申请周提额',
      ctaRequestGrant: '申请临时提额',
      ctaRefreshQuota: '刷新配额',
      fallbackNeedsRefreshNote: '另一池待刷新，刷新后再确认是否可切池',
      exactLimitLabel: '本轮份额已用完',
      exceededLabel: '已超出本轮份额',
      nearLimitLabel: '接近用完',
      deferredSyncLabel: '部分设备待同步，暂估',
      elasticReclaimedLabel: '弹性额度已收回',
      heroCauseFmt: function (used, cap, poolRem, extra) { return '本轮个人已用 ' + used + '%（当前上限 ' + cap + '%）· 家庭池余 ' + poolRem + '%' + (extra ? ' · ' + extra : ''); },
      heroLocalCauseFmt: function (poolRem) { return '当前池余 ' + poolRem + '%（本机读数）'; },
      heroWeeklyPriorityHint: '周额度已达上限，请先申请周提额，避免浪费本轮 5 小时一键提额机会。',
      ctxTitle: '上下文窗口',
      ctxUsed: '已使用',
      ctxRemaining: '剩余空间',
      ctxCacheReuse: '缓存复用上下文',
      ctxNewInput: '本步新增输入',
      ctxWaiting: '等待宿主写入上下文',
      running: '对话进行中，等待读数',
      connecting: '正在连接当前对话',
      waitingOutput: '等待输出',
      pendingQuota: '预计已重置，等待读数',
      chooseLogin: '账户页已打开，请在 Antigravity 中选择登录账号。',
      disconnected: '连接已断开，等待重新连接',
      statsTitle: '会话统计',
      statsRead: '本机读取',
      turnsSteps: '轮次 / 步数',
      actualModel: '实际模型',
      cumTokens: '累计 Token',
      apiCost: 'API 参考费用',
      avgSpeed: '平均速度',
      peakSpeed: '峰值速度',
      latestSpeed: '最近速度',
      recentChartTitle: '近期吞吐与缓存',
      recentAvgFmt: function (n, avg) { return '近 ' + n + ' 次 · 均值 ' + avg + ' tok/s'; },
      legendSpeed: '速度 (tok/s)',
      legendCache: '缓存命中率 (%)',
      outputLbl: '最近响应',
      streaming: '流式',
      cacheHit: '缓存命中',
      modelTime: '模型累计用时',
      toolTime: '工具累计用时',
      ttft: '首次生成 TTFT',
      statsWaiting: '等待宿主写入生成统计',
      driftWarn: '检测到未上报用量差额 / 疑似拼车消耗，请在网页端核对 6 席矩阵',
      pendingVotesHeader: '待处理提额表决',
      ownGrantTag: '我发起的申请',
      votedApproveTag: '你已投：同意',
      votedRejectTag: '你已投：拒绝',
      requesterFallback: '家庭成员',
      requesterLabel: '申请人',
      poolRemainingFmt: function (pct) { return pct != null ? '当前余 ' + pct + '%' : '余量 --%'; },
      reqGrantTitle: '申请单窗口临时提额',
      reqGrantBucketLabel: '目标配额窗口',
      reqGrantAmountLabel: '追加幅度',
      reqGrantPlaceholder: '说明需要干什么（端到端加密，仅家庭成员可见）',
      reqGrantBtnFmt: function (pct) { return '+' + pct + '% 发起表决'; },
      hideHudBtn: '隐藏输入框读数',
      hideHudUndoMsg: '已隐藏输入框读数（可在右侧「配额简栏」或「家庭配额控制」重新开启）',
      hideSwitcherUndoMsg: '已隐藏侧栏账号切换入口（可在右侧「配额简栏」重新开启）',
      undoBtn: '撤销',
      refreshBtn: '刷新',
      voteModalTitle: '家庭临时提额民主表决',
      voteModalSub: '仅限有 Antigravity 权限的家庭成员可见，过半数同意即刻开放限额（按 Esc 稍后提醒）',
      voteReasonLabel: '申请用途：',
      voteProgressFmt: function (a, rej, r, n) {
        return '赞成 ' + a + ' · 反对 ' + rej + ' · 需过半 ' + r + ' / ' + n + ' 票';
      },
      voteCountdownLabel: '表决剩余有效期',
      voteApprove: '同意开放',
      voteReject: '拒绝',
      voteSnooze10m: '10 分钟后再提醒',
      voteMuteSession: '本次不弹窗',
      untouched: '满额未使用',
      untouchedCompact: '满额未使用',
      resetDue: '已到重置点',
      likelyReset: '预计已重置',
      todayPrefix: '今日 ',
      tomorrowPrefix: '次日 ',
      dateFmt: function (m, d, hm) { return m + '月' + d + '日 ' + hm; },
      resetMin: function (m) { return m + '分钟后'; },
      resetMinCompact: function (m) { return m + '分'; },
      resetHm: function (h, m) { return h + '小时 ' + m + '分后'; },
      resetHmCompact: function (h, m) { return h + '时' + m + '分'; },
      resetDh: function (d, h) { return d + '天 ' + h + '小时后'; },
      resetDhCompact: function (d, h) { return d + '天' + h + '时'; },
      relJustNow: '刚刚更新',
      relMinAgo: function (m) { return '更新于 ' + m + ' 分钟前'; },
      relHourAgo: function (h) { return '更新于 ' + h + ' 小时前'; },
      relDayAgo: function (d) { return '更新于 ' + d + ' 天前'; },
      secFmt: function (s) { return s.toFixed(1) + '秒'; },
      minSecFmt: function (m, s) { return m + '分' + s + '秒'; },
      // Account Switcher
      acctCurrentFallback: '当前账号',
      acctTriggerLabel: '家庭配额账号切换',
      acctWin5h: '5小时',
      acctWinWeekly: '周限额',
      acctDualTag: 'Gemini 5小时 + 周限额',
      acctGeminiOnlyTip: '仅看 Gemini（并排双窗口）',
      acctPrivacyTipOn: '关闭防窥隐匿（持久化）',
      acctPrivacyTipOff: '开启防窥隐匿（遮蔽姓名、邮箱与头像）',
      acctRefreshTip: '刷新当前账号配额',
      acctPoolPersonal: '个人独享',
      acctPoolFamily: '家庭共享',
      acctModeFamily: '家庭共享',
      acctModeBypass: '个人独享',
      acctModeRestricted: '受限零配额',
      acctModeLocal: '本地离线',
      acctNeedsRelogin: '需重新登录',
      acctPersonalZeroEgress: '当前为个人直通，不上报家庭用量',
      acctCachedMode: '缓存',
      acctNoBuckets: '暂无缓存配额快照',
      acctEditAliasTip: '编辑本地别名',
      acctAliasPlaceholder: '例如：主号 / 副号 / 工作号',
      acctAliasSave: '保存',
      acctAliasCancel: '取消',
      acctFootAdd: '添加账号',
      acctFootGuide: '编辑别名 / 管理缓存',
      acctFootOpenMenu: '触发官方账户菜单',
      acctFootHide: '隐藏侧栏切换入口',
      // Direct Account Quick Actions & OS-Keyring Switch Modals
      switchModalTitle: '确认切换账号',
      switchIsolationBadge: '换号实时隔离中',
      switchZeroCredNote: '凭据仅加密保存在系统凭据库（OS Keyring），个人号自动 0 字节物理直通，绝不外传任何令牌。',
      switchCachedNote: '账号类型来自本机缓存。登录后会重新核对，若属于家庭将恢复配额同步。',
      switchTargetRestrictedNote: '缓存显示该家庭账号受限。登录后会重新核对权限，受限时调用将被拦截。',
      switchTargetPersonalNote: '个人独享号 · 切换后自动物理断连家庭云（0 字节上传）。',
      switchConfirmBtn: '确认切换',
      switchSwitchingBtn: '正在切换…',
      switchRestartHint: '切换会重启 Antigravity。请先保存工作，等正在运行的任务结束。',
      switchRunningWarn: '当前窗口仍有生成中的对话，切换账号会中断本轮生成，请确认后继续。',
      switchReloginHint: '该账号尚未保存有效系统凭据或需更新登录，点击下方按钮登录一次即可一键切换。',
      switchReloginBtn: '立即重新登录',
      switchOpenMenuBtn: '触发官方账户菜单',
      switchRefreshBtn: '刷新账号',
      switchEditAliasBtn: '编辑别名',
      switchOpenMenuFallbackMsg: '未找到官方账户按钮，请直接点击左下角 Antigravity 账户/设置图标切换。',
      switchCloseBtn: '关闭',
      // Add Account Modal
      addModalTitle: '添加或重新登录账号',
      addModalDesc: '将先自动备份当前账号的系统凭据，随后拉起 Antigravity 官方 Google 登录流程；登录完成后自动保存新凭据并安全重启生效。',
      addModalAliasLabel: '账号本地别名（可选）',
      addModalSubmitBtn: '备份并开始登录',
      addModalWaitingBtn: '等待浏览器登录…',
      // Add Account & Alias Modal
      guideTitle: '管理本地账号别名与缓存',
      guideAliasSection: '当前账号本地别名（仅存本机）',
      guideAliasUnavailable: '点击「刷新账号」后即可设置本地别名。',
      guideSavedSection: '已缓存的本机账号',
      guideRemoveBtn: '移出记录',
      guideRemoveConfirmBtn: '确认移出',
      guideStepsTitle: '添加其他账号',
      guideSteps: [
        '通过 Antigravity 官方账户菜单登录其他 Google 账号，无需关闭当前对话。',
        '点击「刷新账号」自动更新本机只读配额快照（零 OAuth 凭据读取）。',
      ],
      genericPool: 'Antigravity 配额池',
      thirdPartyPrefix: '第三方模型 ',
      win5hFull: ' · 5小时限额',
      winWeeklyFull: ' · 周限额（7天滚动）',
      win5hShort: ' 5小时',
      winWeeklyShort: ' 周限额',
      bucketsFull: {
        'gemini-5h': 'Gemini 模型 · 5小时限额',
        'gemini-weekly': 'Gemini 模型 · 周限额（7天滚动）',
        '3p-5h': 'Claude / GPT 第三方模型 · 5小时限额',
        '3p-weekly': 'Claude / GPT 第三方模型 · 周限额（7天滚动）',
        'argon-5h': '前沿实验模型 · 5小时限额',
        'argon-weekly': '前沿实验模型 · 周限额（7天滚动）',
      },
      bucketsShort: {
        'gemini-5h': 'Gemini 5小时',
        'gemini-weekly': 'Gemini 周限额',
        '3p-5h': 'Claude/GPT 5小时',
        '3p-weekly': 'Claude/GPT 周限额',
        'argon-5h': '实验模型 5小时',
        'argon-weekly': '实验模型 周限额',
      },
    },
    en: {
      quotaTitle: 'Antigravity Family Quota',
      quotaSub: 'Excludes Flow credits / Never auto-downgrades',
      localOnlyEnrollBadge: 'Local Only · Connect Hub',
      localOnlyEnrollTitle: 'Running in Local-Only Mode',
      localOnlyEnrollDesc: 'Local quota tracking and Zero-Credit hard-lock are active. Connect your self-hosted Family Hub to sync roster, override votes, and 180s leases.',
      localOnlyEnrollBtn: 'Connect Family Hub',
      localOnlyEnrollHideBtn: 'Hide Steps',
      localOnlyEnrollSteps: 'Open the "Family Quota Control" MCP App -> "Sync & Safety" tab and paste your agy-join://v1/... join string + Family Passkey, or run: agy-family-control join "agy-join://v1/..."',
      localOnlyEnrollCopyBtn: 'Copy CLI Command',
      localOnlyEnrollCopied: 'Copied CLI join command template',
      noData: 'Standby',
      bypass: 'Personal',
      locked: 'Locked',
      hardLockReady: 'Hard-Lock Armed',
      hardLockActive: 'Hard-Lock Active',
      currentModelTag: 'Active model',
      bindingTag: 'Binding',
      etaFmt: function (m) { return 'ETA ~' + Math.round(m) + 'm'; },
      swarmReadyGreen: '/swarm Ready · Clear to run',
      swarmReadyAmber: '/swarm Caution · Pace concurrency',
      swarmReadyRed: '/swarm Defer · Low quota or busy',
      peerLeaseBannerFmt: function (n) { return n + ' peer 180s heavy lease(s) active — stagger recommended'; },
      peerLeaseHudTipFmt: function (n) { return n + ' peer lease(s)'; },
      remindReset: 'Notify reset',
      remindResetOn: 'Reset armed',
      remindLease: 'Notify free',
      remindLeaseOn: 'Free armed',
      copyCardBtn: 'Copy Zero-PII Card',
      copyCardOk: 'Zero-PII status card copied to clipboard',
      copyCardFail: 'Clipboard unavailable — copy blocked by host',
      coexistToggleLabel: 'Powertools Compact Mode',
      coexistToggleHintActive: 'Powertools detected · hides duplicate context & speed',
      coexistToggleHintStandby: 'Powertools not detected · standby',
      localStatsToggleLabel: 'Show Local Context & Speed',
      localStatsToggleHint: 'Strictly local session data, never uploaded',
      inline5hFmt: function (pct, est) { return '5h ' + (est ? '≈' : '') + pct + '%'; },
      inlineWeeklyFmt: function (pct, est) { return '7d ' + (est ? '≈' : '') + pct + '%'; },
      usagePairFmt: function (rem, used, est) { return (est ? '≈' : '') + rem + '% left / ' + used + '% used'; },
      statusReadyPersonalFmt: function (name, rem) { return name + ' ready · ' + rem + '% left'; },
      statusReadyLocalFmt: function (name, rem) { return name + ' ready · ' + rem + '% left'; },
      statusResumedFmt: function (name, rem) { return name + ' resumed · ' + rem + '% left'; },
      statusNearLimitFmt: function (name, rem) { return name + ' ready · near limit (' + rem + '% left)'; },
      statusDeferredFmt: function (name) { return name + ' ready (sync pending, est.)'; },
      statusElasticFrozenFmt: function (name) { return name + ' paused · elastic reclaimed'; },
      statusExactLimitFmt: function (name) { return name + ' paused · share reached'; },
      statusExceededFmt: function (name) { return name + ' paused · over share'; },
      statusPoolExhaustedFmt: function (name) { return name + ' paused · pool exhausted'; },
      statusRestrictedFmt: function (name) { return name + ' paused · seat restricted'; },
      statusResetExpectedFmt: function (name) { return name + ' reset expected'; },
      limitingWin5hTag: 'Limited by 5h window',
      limitingWinWeeklyTag: 'Limited by weekly window',
      limitingActiveWin5hTag: 'Active: 5h window',
      limitingActiveWinWeeklyTag: 'Active: weekly window',
      ctaSelfBoost50: 'One-Click Boost 50%',
      ctaSelfBoosting: 'Boosting…',
      ctaRequestWeekly: 'Request Weekly Override',
      ctaRequestGrant: 'Request Override',
      ctaRefreshQuota: 'Refresh Quota',
      fallbackNeedsRefreshNote: 'Other pool needs refresh before switching',
      exactLimitLabel: 'Share reached',
      exceededLabel: 'Over share',
      nearLimitLabel: 'Near limit',
      deferredSyncLabel: 'Sync pending, est.',
      elasticReclaimedLabel: 'Elastic reclaimed',
      heroCauseFmt: function (used, cap, poolRem, extra) { return 'Used ' + used + '% of ' + cap + '% ceiling · Pool ' + poolRem + '% left' + (extra ? ' · ' + extra : ''); },
      heroLocalCauseFmt: function (poolRem) { return 'Pool ' + poolRem + '% left (local reading)'; },
      heroWeeklyPriorityHint: 'Weekly share is exhausted — request a weekly override first instead of spending your 5h boost.',
      ctxTitle: 'Context Window',
      ctxUsed: 'Used',
      ctxRemaining: 'Remaining',
      ctxCacheReuse: 'Cache Reused Context',
      ctxNewInput: 'New Input This Step',
      ctxWaiting: 'Waiting for context data from Antigravity',
      running: 'Conversation in progress, waiting for data',
      connecting: 'Connecting to this conversation',
      waitingOutput: 'Waiting for output',
      pendingQuota: 'Reset expected, awaiting a reading',
      chooseLogin: 'Account is open. Select your login in Antigravity.',
      disconnected: 'Connection lost. Reconnecting…',
      statsTitle: 'Session Stats',
      statsRead: 'Local read',
      turnsSteps: 'Turns / Steps',
      actualModel: 'Actual Model',
      cumTokens: 'Cumulative Tokens',
      apiCost: 'API Ref Cost',
      avgSpeed: 'Avg Speed',
      peakSpeed: 'Peak Speed',
      latestSpeed: 'Latest Speed',
      recentChartTitle: 'Recent Throughput & Cache',
      recentAvgFmt: function (n, avg) { return 'Last ' + n + ' · Avg ' + avg + ' tok/s'; },
      legendSpeed: 'Speed (tok/s)',
      legendCache: 'Cache Hit (%)',
      outputLbl: 'Last response',
      streaming: 'Stream',
      cacheHit: 'Cache Hit',
      modelTime: 'Model Time',
      toolTime: 'Tool Time',
      ttft: 'First generation TTFT',
      statsWaiting: 'Waiting for generation data from Antigravity',
      driftWarn: 'Unattributed pool drop detected — inspect the 6-seat matrix on Web',
      pendingVotesHeader: 'Pending Override Votes',
      ownGrantTag: 'Your Request',
      votedApproveTag: 'You voted: Approve',
      votedRejectTag: 'You voted: Reject',
      requesterFallback: 'Family Member',
      requesterLabel: 'Requester',
      poolRemainingFmt: function (pct) { return pct != null ? pct + '% left' : '--% left'; },
      reqGrantTitle: 'Request Window Temp Override',
      reqGrantBucketLabel: 'Target quota window',
      reqGrantAmountLabel: 'Extra amount',
      reqGrantPlaceholder: 'What is this for? (E2EE, authorized members only)',
      reqGrantBtnFmt: function (pct) { return '+' + pct + '% Request Vote'; },
      hideHudBtn: 'Hide Input HUD',
      hideHudUndoMsg: 'Input HUD hidden (re-enable anytime in "Quota Mini" or "Family Quota Control")',
      hideSwitcherUndoMsg: 'Sidebar switcher hidden (re-enable anytime in "Quota Mini")',
      undoBtn: 'Undo',
      refreshBtn: 'Refresh',
      voteModalTitle: 'Family Temp Quota Majority Vote',
      voteModalSub: 'Visible to authorized members only; majority approval opens the ceiling immediately (Esc snoozes 10m)',
      voteReasonLabel: 'Purpose: ',
      voteProgressFmt: function (a, rej, r, n) {
        return a + ' approve · ' + rej + ' reject · ' + r + ' of ' + n + ' required';
      },
      voteCountdownLabel: 'Vote expires in',
      voteApprove: 'Approve',
      voteReject: 'Reject',
      voteSnooze10m: 'Snooze 10m',
      voteMuteSession: 'Mute Session',
      untouched: 'Untouched (full)',
      untouchedCompact: 'Full (untouched)',
      resetDue: 'Reset due',
      likelyReset: 'Likely reset',
      todayPrefix: 'Today ',
      tomorrowPrefix: 'Tomorrow ',
      dateFmt: function (m, d, hm) { return MONTHS_EN[m - 1] + ' ' + d + ' ' + hm; },
      resetMin: function (m) { return m + 'm'; },
      resetMinCompact: function (m) { return m + 'm'; },
      resetHm: function (h, m) { return h + 'h ' + m + 'm'; },
      resetHmCompact: function (h, m) { return h + 'h ' + m + 'm'; },
      resetDh: function (d, h) { return d + 'd ' + h + 'h'; },
      resetDhCompact: function (d, h) { return d + 'd ' + h + 'h'; },
      relJustNow: 'Updated just now',
      relMinAgo: function (m) { return 'Updated ' + m + 'm ago'; },
      relHourAgo: function (h) { return 'Updated ' + h + 'h ago'; },
      relDayAgo: function (d) { return 'Updated ' + d + 'd ago'; },
      secFmt: function (s) { return s.toFixed(1) + 's'; },
      minSecFmt: function (m, s) { return m + 'm ' + s + 's'; },
      // Account Switcher
      acctCurrentFallback: 'Current Account',
      acctTriggerLabel: 'Family quota account switcher',
      acctWin5h: '5h',
      acctWinWeekly: 'Weekly',
      acctDualTag: 'Gemini 5h + Weekly',
      acctGeminiOnlyTip: 'Gemini only (5h + Weekly side-by-side)',
      acctPrivacyTipOn: 'Disable privacy masking (saved)',
      acctPrivacyTipOff: 'Mask names, emails & avatars (saved)',
      acctRefreshTip: 'Refresh current account quota',
      acctPoolPersonal: 'Personal',
      acctPoolFamily: 'Family Pool',
      acctModeFamily: 'Family Pool',
      acctModeBypass: 'Personal',
      acctModeRestricted: 'Restricted',
      acctModeLocal: 'Local Offline',
      acctNeedsRelogin: 'Re-login',
      acctPersonalZeroEgress: 'Personal mode is active. No usage is sent to the Family Hub.',
      acctCachedMode: 'Cached',
      acctNoBuckets: 'No cached quota snapshot yet',
      acctEditAliasTip: 'Edit local alias',
      acctAliasPlaceholder: 'e.g. Primary / Backup / Work',
      acctAliasSave: 'Save',
      acctAliasCancel: 'Cancel',
      acctFootAdd: 'Add Account',
      acctFootGuide: 'Edit Aliases / Saved Accounts',
      acctFootOpenMenu: 'Open Official Account Menu',
      acctFootHide: 'Hide Sidebar Switcher',
      // Direct Account Quick Actions & OS-Keyring Switch Modals
      switchModalTitle: 'Confirm Account Switch',
      switchIsolationBadge: 'Live Switch Isolation',
      switchZeroCredNote: 'Credentials stay strictly inside your local OS Keyring; personal accounts remain 0-byte air-gapped.',
      switchCachedNote: 'Account type is cached. Membership is checked after sign-in. Family accounts resume quota sync.',
      switchTargetRestrictedNote: 'The cached family seat is restricted. Access is checked again after sign-in. Restrictions may block requests.',
      switchTargetPersonalNote: 'Personal solo account · Physically disconnected from Family Hub (0 bytes uploaded).',
      switchConfirmBtn: 'Switch Now',
      switchSwitchingBtn: 'Switching…',
      switchRestartHint: 'Switching restarts Antigravity. Save your work and let running tasks finish first.',
      switchRunningWarn: 'A turn is currently running in this window; switching now will interrupt it.',
      switchReloginHint: 'This account needs a fresh Google sign-in once to enable one-click OS-keyring switching.',
      switchReloginBtn: 'Sign In Now',
      switchOpenMenuBtn: 'Open Official Account Menu',
      switchRefreshBtn: 'Refresh Account',
      switchEditAliasBtn: 'Edit Alias',
      switchOpenMenuFallbackMsg: 'Account button not matched — click the bottom-left Antigravity Settings / Account icon directly.',
      switchCloseBtn: 'Close',
      // Add Account Modal
      addModalTitle: 'Add or Re-authenticate Account',
      addModalDesc: 'Current account credentials will be backed up to your OS Keyring first, followed by official Google sign-in and a clean restart.',
      addModalAliasLabel: 'Local alias for account (optional)',
      addModalSubmitBtn: 'Back Up & Start Sign-In',
      addModalWaitingBtn: 'Waiting for Google Sign-In…',
      // Add Account & Alias Modal
      guideTitle: 'Local Account Aliases & Cache',
      guideAliasSection: 'Active Account Local Alias (On-Device Only)',
      guideAliasUnavailable: 'Click Refresh Account first to cache the active account snapshot.',
      guideSavedSection: 'Cached Local Accounts',
      guideRemoveBtn: 'Remove',
      guideRemoveConfirmBtn: 'Confirm',
      guideStepsTitle: 'Add Another Account',
      guideSteps: [
        'Sign in with another Google account via Antigravity official Account menu anytime (no need to close chats).',
        'Click Refresh Account to update local read-only quota snapshots (zero OAuth tokens stored).',
      ],
      genericPool: 'Antigravity Quota Pool',
      thirdPartyPrefix: 'Third-Party ',
      win5hFull: ' · 5-Hour Limit',
      winWeeklyFull: ' · Weekly Limit (7d Rolling)',
      win5hShort: ' 5h',
      winWeeklyShort: ' Weekly',
      bucketsFull: {
        'gemini-5h': 'Gemini · 5-Hour Limit',
        'gemini-weekly': 'Gemini · Weekly Limit (7d Rolling)',
        '3p-5h': 'Claude / GPT · 5-Hour Limit',
        '3p-weekly': 'Claude / GPT · Weekly Limit (7d Rolling)',
        'argon-5h': 'Frontier Experimental · 5-Hour Limit',
        'argon-weekly': 'Frontier Experimental · Weekly Limit (7d Rolling)',
      },
      bucketsShort: {
        'gemini-5h': 'Gemini 5h',
        'gemini-weekly': 'Gemini Weekly',
        '3p-5h': 'Claude/GPT 5h',
        '3p-weekly': 'Claude/GPT Weekly',
        'argon-5h': 'Experimental 5h',
        'argon-weekly': 'Experimental Weekly',
      },
    },
  };

  var state = {
    locale: 'zh-CN',
    settings: {
      composerHudEnabled: true,
      composerLocalStatsEnabled: true,
      composerCoexistCompact: true,
      sidebarAccountSwitcherEnabled: true,
      votePopupEnabled: true,
      privacyBlurEnabled: false,
    },
    summary: null,
    localTelemetry: null,
    accountProfiles: null,
    recentProfileRemovalAtMs: 0,
    pendingGrants: [],
    reconciliation: [],
    reminders: [],
    dndUntilMs: null,
  };

  var activePopover = null; // 'quota' | 'context' | 'stats' | 'account' | null
  var activeAnchorEl = null;
  var statsScope = '';
  var activeTriggerKey = '';
  var activeConversationId = '';
  var activeModelBucketId = '';
  var activeModelLabel = '';
  var activeCardOtherPluginPresent = false;
  var activeModal = null; // { kind: 'switch', profile: obj | null } | { kind: 'add-account', alias?: string } | { kind: 'add-guide' } | null
  var previousFocusEl = null;
  var acctWinMode = '5h'; // '5h' | 'weekly'
  var acctGeminiOnly = false;
  var acctPrivacyMode = false;
  var acctRefreshing = false;
  var acctSwitchingKey = '';
  var addAccountWaiting = false;
  var pendingAddAliasDraft = '';
  var quotaRefreshing = false;
  var selfBoosting = false;
  var editingAliasKey = null;
  var pendingRemoveConfirmKey = null;
  var draftGrantBucket = '';
  var draftGrantExtraPct = 20;
  var draftGrantReason = '';
  var localEnrollGuideOpen = false;
  // Split snooze vs session mute (`U03`) — NEVER removes pending vote red badge!
  var snoozedGrantUntilMs = Object.create(null);
  var mutedSessionGrantIds = Object.create(null);
  // Account-switch & recovery state tracking
  var lastAccountIdentityKey = '';
  var activeToastMeta = null;
  var bucketBlockedByKey = Object.create(null);
  var recoveredAtByKey = Object.create(null);
  var hostTheme = 'dark';
  var observer = null;
  var sidebarWrap = null;
  var syncTimer = null;
  var syncDue = 0;
  var resizeObserver = null;
  var anchorVisibility = new Map();
  var nextAnchors = null;
  var refreshFallbackTimers = [];
  var toastTimer = null;
  var disposed = false;

  function sendToHost(payload) {
    try {
      if (typeof _hostSendFn === 'function' && _sessionToken) {
        _hostSendFn(JSON.stringify({ __agyFcToken: _sessionToken, payload: payload }));
      }
    } catch (_) {
      // Ignore if host binding is momentarily unavailable
    }
  }

  function getCopy() {
    return COPY[state.locale === 'en' ? 'en' : 'zh-CN'];
  }

  function parseCssColorRgb(str) {
    if (typeof str !== 'string') return null;
    var m = str.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/i);
    if (!m) return null;
    var a = m[4] !== undefined ? Number(m[4]) : 1;
    if (!isFinite(a) || a < 0.12) return null;
    return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]) };
  }

  /**
   * Detects the actual Antigravity host theme (`U13`) by sampling computed background luminance
   * and host theme classes/attributes, with fallback to `prefers-color-scheme`.
   */
  function detectHostTheme() {
    try {
      var nodes = [document.body, document.documentElement];
      for (var i = 0; i < nodes.length; i++) {
        var n = nodes[i];
        if (!n) continue;
        var bg = parseCssColorRgb(getComputedStyle(n).backgroundColor);
        if (bg) {
          var lum = 0.2126 * bg.r + 0.7152 * bg.g + 0.0722 * bg.b;
          return lum >= 140 ? 'light' : 'dark';
        }
      }
      var cls = ((document.body && document.body.className) || '') + ' ' + ((document.documentElement && document.documentElement.className) || '');
      var attr =
        ((document.documentElement && document.documentElement.getAttribute('data-theme')) || '') +
        ' ' +
        ((document.body && document.body.getAttribute('data-theme')) || '');
      var combined = (cls + ' ' + attr).toLowerCase();
      if (combined.indexOf('vscode-light') !== -1 || /\blight\b/.test(combined)) return 'light';
      if (combined.indexOf('vscode-dark') !== -1 || /\bdark\b/.test(combined)) return 'dark';
    } catch (_) {
      // Fall through to media query
    }
    try {
      if (window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches) {
        return 'light';
      }
    } catch (_) {}
    return 'dark';
  }

  function applyThemeAttr(node) {
    if (node && node.setAttribute) {
      node.setAttribute(THEME_ATTR, hostTheme);
    }
  }

  function isFlowBucket(bucketId) {
    return String(bucketId || '').toLowerCase().indexOf('flow') !== -1;
  }

  function isWeeklyBucket(bucketId, windowHint) {
    var w = String(windowHint || '').toLowerCase();
    var id = String(bucketId || '').toLowerCase();
    return w === 'weekly' || w === '7d' || id.indexOf('weekly') !== -1 || /-7d$/.test(id);
  }

  function bucketAbbrev(bucketId) {
    var low = String(bucketId || '').trim().toLowerCase();
    if (low.indexOf('argon') !== -1) return 'A';
    if (low.indexOf('gemini') !== -1) return 'G';
    if (low.indexOf('3p') === 0 || low.indexOf('claude') !== -1 || low.indexOf('gpt') !== -1) return 'C';
    return 'Q';
  }

  function formatBucketTitle(bucketId, variant) {
    var t = getCopy();
    var key = String(bucketId || '').trim().toLowerCase();
    var isShort = variant === 'short';
    var map = isShort ? t.bucketsShort : t.bucketsFull;
    if (map[key]) return map[key];
    var weekly = isWeeklyBucket(key, '');
    var fiveH = /-5h$/.test(key);
    var cleaned = key
      .replace(/^3p[-_]?/, t.thirdPartyPrefix)
      .replace(/-(5h|weekly|7d)$/, '')
      .replace(/[-_]+/g, ' ')
      .trim();
    var base = cleaned || t.genericPool;
    if (weekly) return base + (isShort ? t.winWeeklyShort : t.winWeeklyFull);
    if (fiveH) return base + (isShort ? t.win5hShort : t.win5hFull);
    return base;
  }

  function clampPct(n) {
    if (typeof n !== 'number' || !isFinite(n)) return 0;
    return Math.max(0, Math.min(100, Math.round(n * 10) / 10));
  }

  // Unified 6-tier classifier (`U14`): `<=1%` stays `L5` unless `hardLocked === true || remainingPct <= 0`
  function tierForRemainingPct(remainingPct, hardLocked) {
    if (hardLocked) return TIERS[0];
    var used = Math.max(0, Math.min(100, 100 - (typeof remainingPct === 'number' ? remainingPct : 100)));
    for (var i = 0; i < TIERS.length; i++) {
      if (used >= TIERS[i].minUsed) return TIERS[i];
    }
    return TIERS[TIERS.length - 1];
  }

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function formatExactClock(resetAtMs, nowMs, t) {
    var target = new Date(resetAtMs);
    var now = new Date(nowMs);
    var hm = pad2(target.getHours()) + ':' + pad2(target.getMinutes());
    var startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    var startTarget = new Date(target.getFullYear(), target.getMonth(), target.getDate()).getTime();
    var dayDiff = Math.round((startTarget - startToday) / 86400000);
    if (dayDiff === 0) return t.todayPrefix + hm;
    if (dayDiff === 1) return t.tomorrowPrefix + hm;
    return t.dateFmt(target.getMonth() + 1, target.getDate(), hm);
  }

  function formatDualReset(resetAtMs, likelyReset) {
    var t = getCopy();
    if (typeof resetAtMs !== 'number' || !isFinite(resetAtMs) || resetAtMs <= 0) {
      return {
        untouched: true,
        elapsed: false,
        full: likelyReset ? t.likelyReset : t.untouched,
        compact: likelyReset ? t.likelyReset : t.untouchedCompact,
      };
    }
    var nowMs = Date.now();
    var diffMs = resetAtMs - nowMs;
    if (diffMs <= 0) {
      return {
        untouched: false,
        elapsed: true,
        full: t.likelyReset,
        compact: t.likelyReset,
      };
    }
    var diffMin = Math.max(1, Math.round(diffMs / 60000));
    var cdFull = '';
    var cdCompact = '';
    if (diffMin < 60) {
      cdFull = t.resetMin(diffMin);
      cdCompact = t.resetMinCompact(diffMin);
    } else {
      var h = Math.floor(diffMin / 60);
      var m = diffMin % 60;
      if (h < 24) {
        cdFull = t.resetHm(h, pad2(m));
        cdCompact = t.resetHmCompact(h, pad2(m));
      } else {
        var d = Math.floor(h / 24);
        var remH = h % 24;
        cdFull = t.resetDh(d, remH);
        cdCompact = t.resetDhCompact(d, remH);
      }
    }
    var exact = formatExactClock(resetAtMs, nowMs, t);
    return {
      untouched: false,
      elapsed: false,
      full: cdFull + ' · ' + exact,
      compact: cdCompact + ' · ' + exact,
    };
  }

  function formatRelativeSync(syncedAtMs) {
    if (typeof syncedAtMs !== 'number' || !isFinite(syncedAtMs) || syncedAtMs <= 0) return { text: '', stale: false };
    var t = getCopy();
    var diffSec = Math.max(0, Math.floor((Date.now() - syncedAtMs) / 1000));
    if (diffSec < 60) return { text: t.relJustNow, stale: false };
    var diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return { text: t.relMinAgo(diffMin), stale: diffMin >= 10 };
    var diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return { text: t.relHourAgo(diffHr), stale: true };
    return { text: t.relDayAgo(Math.floor(diffHr / 24)), stale: true };
  }

  function fmtTokens(n) {
    if (typeof n !== 'number' || !isFinite(n) || n < 0) return '0';
    if (n >= 1000000) return (n / 1000000).toFixed(1) + 'M';
    if (n >= 1000) return (n / 1000).toFixed(1) + 'k';
    return String(Math.round(n));
  }

  function fmtDuration(ms, t) {
    if (typeof ms !== 'number' || !isFinite(ms) || ms <= 0) return t.secFmt(0);
    var totalSec = ms / 1000;
    if (totalSec < 60) return totalSec < 10 ? t.secFmt(totalSec) : Math.round(totalSec) + (state.locale === 'en' ? 's' : '秒');
    var mins = Math.floor(Math.round(totalSec) / 60);
    var secs = Math.round(totalSec) % 60;
    return t.minSecFmt(mins, secs);
  }

  function maskName(name) {
    var raw = String(name || '').trim();
    if (!raw) return '--';
    var chars = Array.from(raw);
    if (chars.length <= 2) return chars[0] + '*';
    if (/^[\u4e00-\u9fff]/.test(chars[0])) return chars[0] + '*'.repeat(Math.min(2, chars.length - 1));
    return chars[0] + '***';
  }

  // Unified `maskEmailPrefix3` rule: local >=4 -> first 3 + ***@domain; len 3 -> first 2; len <=2 -> first 1
  function maskEmail(email) {
    var raw = String(email || '').trim();
    if (!raw) return '';
    var at = raw.indexOf('@');
    if (at <= 0) return '***';
    var local = raw.slice(0, at);
    var domain = raw.slice(at + 1);
    var keep = local.length >= 4 ? 3 : local.length === 3 ? 2 : 1;
    return local.slice(0, keep) + '***@' + domain;
  }

  var AVATAR_DATA_URL_RE = /^data:image\/(?:jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/i;

  // `U27`: Mask avatar initial as `•` when privacy blur is enabled!
  function avatarInitial(name, email) {
    if (acctPrivacyMode) return '•';
    var src = String(name || email || 'A').trim();
    var chars = Array.from(src);
    return (chars[0] || 'A').toUpperCase();
  }

  function hasValidAvatarPhoto(profile) {
    if (acctPrivacyMode || !profile || typeof profile.avatarDataUrl !== 'string') return false;
    var url = profile.avatarDataUrl.trim();
    return url.length > 0 && url.length <= 49152 && AVATAR_DATA_URL_RE.test(url);
  }

  function makeAvatarEl(profile, cls) {
    var baseCls = cls || 'agyfc-avatar';
    if (hasValidAvatarPhoto(profile)) {
      var wrap = el('span', baseCls + ' has-photo');
      var img = document.createElement('img');
      img.className = 'agyfc-avatar-img';
      img.src = profile.avatarDataUrl.trim();
      img.alt = '';
      img.draggable = false;
      img.addEventListener('error', function () {
        wrap.classList.remove('has-photo');
        wrap.replaceChildren();
        wrap.textContent = avatarInitial(profile.displayName, profile.email);
      });
      wrap.appendChild(img);
      return wrap;
    }
    return el('span', baseCls, avatarInitial(profile && profile.displayName, profile && profile.email));
  }

  function formatPlanLabel(planTier) {
    var raw = String(planTier || '').trim();
    if (!raw) return '';
    var low = raw.toLowerCase();
    if (low.indexOf('ultra') !== -1) {
      if (/(?:^|[\s_-])20\s*[x×](?:$|[\W_])/i.test(raw)) return 'Ultra 20x';
      if (/(?:^|[\s_-])5\s*[x×](?:$|[\W_])/i.test(raw) || /ultra[\s_-]*lite/i.test(raw)) return 'Ultra 5x';
      return 'Ultra';
    }
    if (/\bpro\b/i.test(low)) return 'Pro';
    if (/\bplus\b/i.test(low)) return 'Plus';
    if (/\b(?:team|business|enterprise)\b/i.test(low)) return 'Team';
    if (/\b(?:free|standard|default)\b/i.test(low)) return 'Free';
    return raw.slice(0, 14);
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function svgEl(tag, attrs) {
    var node = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      var keys = Object.keys(attrs);
      for (var i = 0; i < keys.length; i++) {
        node.setAttribute(keys[i], String(attrs[keys[i]]));
      }
    }
    return node;
  }

  function makeIcon(paths, size) {
    var s = size || 14;
    var svg = svgEl('svg', {
      width: s,
      height: s,
      viewBox: '0 0 16 16',
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': '1.6',
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      'aria-hidden': 'true',
      class: 'agyfc-ico',
    });
    for (var i = 0; i < paths.length; i++) {
      var spec = paths[i];
      var attrs = {};
      var keys = Object.keys(spec);
      for (var k = 0; k < keys.length; k++) {
        if (keys[k] !== 'tag') attrs[keys[k]] = spec[keys[k]];
      }
      svg.appendChild(svgEl(spec.tag || 'path', attrs));
    }
    return svg;
  }

  function iconSparkle(size) {
    return makeIcon([{ d: 'M8 1.8 L9.5 6.5 L14.2 8 L9.5 9.5 L8 14.2 L6.5 9.5 L1.8 8 L6.5 6.5 Z' }], size || 14);
  }
  function iconEye(off, size) {
    var items = [
      { d: 'M1.5 8 C3.1 4.9 5.4 3.5 8 3.5 C10.6 3.5 12.9 4.9 14.5 8 C12.9 11.1 10.6 12.5 8 12.5 C5.4 12.5 3.1 11.1 1.5 8 Z' },
      { tag: 'circle', cx: 8, cy: 8, r: 2.1 },
    ];
    if (off) items.push({ d: 'M2.2 13.8 L13.8 2.2' });
    return makeIcon(items, size || 14);
  }
  function iconRefresh(size) {
    return makeIcon([{ d: 'M13.5 8 A5.5 5.5 0 1 1 11.9 4.1' }, { d: 'M12.2 1.9 V4.5 H9.6' }], size || 14);
  }
  function iconChevronVertical(size) {
    return makeIcon([{ d: 'M5.2 6.2 L8 3.4 L10.8 6.2' }, { d: 'M5.2 9.8 L8 12.6 L10.8 9.8' }], size || 14);
  }
  function iconCheckCircle(size) {
    return makeIcon([{ tag: 'circle', cx: 8, cy: 8, r: 6 }, { d: 'M5.4 8.2 L7.2 10 L10.8 6.2' }], size || 15);
  }
  function iconAlertTriangle(size) {
    return makeIcon([{ d: 'M8 2.2 L14.2 13.2 H1.8 Z' }, { d: 'M8 6.2 V9.4' }, { d: 'M8 11.4 H8.01' }], size || 14);
  }
  function iconShieldCheck(size) {
    return makeIcon([
      { d: 'M8 1.8 L13.2 3.9 V7.9 C13.2 11.1 11 13.3 8 14.4 C5 13.3 2.8 11.1 2.8 7.9 V3.9 Z' },
      { d: 'M5.7 8.1 L7.3 9.7 L10.5 6.4' },
    ], size || 16);
  }
  function iconEdit(size) {
    return makeIcon([{ d: 'M10.8 2.8 L13.2 5.2 L5.4 13 H3 V10.6 Z' }, { d: 'M9.2 4.4 L11.6 6.8' }], size || 13);
  }
  function iconUserPlus(size) {
    return makeIcon([
      { tag: 'circle', cx: 6.2, cy: 5.2, r: 2.5 },
      { d: 'M2 13.2 C2.4 10.6 4.1 9.4 6.2 9.4 C8.3 9.4 10 10.6 10.4 13.2' },
      { d: 'M12.5 5.4 V9.6' },
      { d: 'M10.4 7.5 H14.6' },
    ], size || 14);
  }
  function iconEyeHide(size) { return iconEye(true, size || 14); }
  function iconClose(size) { return makeIcon([{ d: 'M4 4 L12 12' }, { d: 'M12 4 L4 12' }], size || 14); }
  function iconClock(size) { return makeIcon([{ tag: 'circle', cx: 8, cy: 8, r: 5.8 }, { d: 'M8 4.8 V8.2 L10.3 9.6' }], size || 12); }
  function iconTrash(size) {
    return makeIcon([{ d: 'M2.8 4.5 H13.2' }, { d: 'M6 4.5 V2.8 H10 V4.5' }, { d: 'M4.5 4.5 L5.1 13.2 H10.9 L11.5 4.5' }], size || 13);
  }
  function iconBell(active, size) {
    var items = [
      { d: 'M4.2 7 A3.8 3.8 0 0 1 11.8 7 C11.8 9.8 12.8 10.8 13.4 11.5 H2.6 C3.2 10.8 4.2 9.8 4.2 7 Z' },
      { d: 'M6.6 13.2 A1.5 1.5 0 0 0 9.4 13.2' },
    ];
    if (active) items.push({ tag: 'circle', cx: 12.2, cy: 3.4, r: 1.6, fill: 'currentColor', stroke: 'none' });
    return makeIcon(items, size || 13);
  }
  function iconCopy(size) {
    return makeIcon([
      { tag: 'rect', x: 5.2, y: 5.2, width: 8, height: 8.6, rx: 1.4 },
      { d: 'M3.2 10.8 H2.8 C2.2 10.8 1.8 10.4 1.8 9.8 V3.2 C1.8 2.6 2.2 2.2 2.8 2.2 H9.4 C10 2.2 10.4 2.6 10.4 3.2 V3.6' },
    ], size || 13);
  }

  function makeRingSvg(usedPct) {
    var pct = Math.max(0, Math.min(100, typeof usedPct === 'number' ? usedPct : 0));
    var r = 5.4;
    var c = 2 * Math.PI * r;
    var offset = c * (1 - pct / 100);
    var stroke = pct >= 90 ? '#EF4444' : pct >= 75 ? '#EAB308' : '#2DD4BF';
    var svg = svgEl('svg', { width: 14, height: 14, viewBox: '0 0 14 14', 'aria-hidden': 'true' });
    svg.appendChild(svgEl('circle', { cx: 7, cy: 7, r: r, fill: 'none', stroke: 'currentColor', 'stroke-opacity': '0.24', 'stroke-width': 1.7 }));
    svg.appendChild(
      svgEl('circle', {
        cx: 7,
        cy: 7,
        r: r,
        fill: 'none',
        stroke: stroke,
        'stroke-width': 1.7,
        'stroke-linecap': 'round',
        'stroke-dasharray': c.toFixed(2),
        'stroke-dashoffset': offset.toFixed(2),
        transform: 'rotate(-90 7 7)',
      })
    );
    return svg;
  }

  function makeSpeedSvg() {
    var svg = svgEl('svg', { width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true' });
    svg.appendChild(svgEl('circle', { cx: 8, cy: 8, r: 5.9, stroke: 'currentColor', 'stroke-opacity': '0.85', 'stroke-width': 1.5 }));
    svg.appendChild(svgEl('path', { d: 'M8 8 L11.3 5.1', stroke: 'currentColor', 'stroke-width': 1.6, 'stroke-linecap': 'round' }));
    svg.appendChild(svgEl('circle', { cx: 8, cy: 8, r: 1.1, fill: 'currentColor' }));
    return svg;
  }

  function makeTickBar(remainingPct, color, count) {
    var total = count || 16;
    var pct = clampPct(remainingPct);
    var lit = Math.round((pct / 100) * total);
    if (pct > 0 && lit === 0) lit = 1;
    var track = el('div', 'agyfc-tick-track');
    track.setAttribute('aria-hidden', 'true');
    for (var i = 0; i < total; i++) {
      var seg = el('span', i < lit ? 'agyfc-tick-seg is-on' : 'agyfc-tick-seg');
      if (i < lit) seg.style.background = color;
      track.appendChild(seg);
    }
    return track;
  }

  function buildSmoothPath(points) {
    if (!points.length) return '';
    if (points.length === 1) return 'M ' + points[0][0].toFixed(1) + ' ' + points[0][1].toFixed(1);
    var d = 'M ' + points[0][0].toFixed(1) + ' ' + points[0][1].toFixed(1);
    for (var i = 1; i < points.length; i++) {
      var prev = points[i - 1];
      var cur = points[i];
      var cx = ((prev[0] + cur[0]) / 2).toFixed(1);
      d += ' C ' + cx + ' ' + prev[1].toFixed(1) + ', ' + cx + ' ' + cur[1].toFixed(1) + ', ' + cur[0].toFixed(1) + ' ' + cur[1].toFixed(1);
    }
    return d;
  }

  function scheduleRefreshFallback(fn) {
    var id = setTimeout(function () {
      var idx = refreshFallbackTimers.indexOf(id);
      if (idx !== -1) refreshFallbackTimers.splice(idx, 1);
      if (!disposed) fn();
    }, 15000);
    refreshFallbackTimers.push(id);
  }

  function clearRefreshFallbackTimers() {
    for (var i = 0; i < refreshFallbackTimers.length; i++) {
      clearTimeout(refreshFallbackTimers[i]);
    }
    refreshFallbackTimers = [];
  }

  function copyTextSafe(text) {
    return new Promise(function (resolveCopy) {
      try {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          navigator.clipboard
            .writeText(text)
            .then(function () { resolveCopy(true); })
            .catch(function () {
              resolveCopy(copyViaTextareaFallback(text));
            });
          return;
        }
      } catch (_) {}
      resolveCopy(copyViaTextareaFallback(text));
    });
  }

  function copyViaTextareaFallback(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-9999px';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return Boolean(ok);
    } catch (_) {
      return false;
    }
  }

  function clearToast() {
    if (toastTimer) {
      clearTimeout(toastTimer);
      toastTimer = null;
    }
    activeToastMeta = null;
    var old = document.querySelector('[data-agyfc-root="toast"]');
    if (old && old.parentNode) old.parentNode.removeChild(old);
  }

  /**
   * Shows a non-intrusive floating Toast (`U16` undo hide, `U17` real action feedback, `U28` copy status).
   */
  function showToast(opts) {
    if (disposed) return;
    clearToast();
    activeToastMeta = {
      isAlert: Boolean(opts && opts.isAlert),
      bucketId: String((opts && opts.bucketId) || '').toLowerCase(),
      action: String((opts && opts.action) || ''),
    };

    var toast = el('div', 'agyfc-toast' + (opts && opts.tone === 'error' ? ' is-error' : opts && opts.tone === 'warn' ? ' is-warn' : ''));
    toast.setAttribute(EXT_ATTR, EXT_VAL);
    toast.setAttribute(ROOT_ATTR, 'toast');
    if (activeToastMeta.isAlert) toast.setAttribute('data-agyfc-alert', 'true');
    if (activeToastMeta.bucketId) toast.setAttribute('data-agyfc-bucket', activeToastMeta.bucketId);
    toast.setAttribute('role', 'status');
    toast.setAttribute('translate', 'no');
    applyThemeAttr(toast);

    var msgSpan = el('span', 'agyfc-toast-msg', (opts && opts.message) || '');
    toast.appendChild(msgSpan);

    if (opts && opts.actionLabel && typeof opts.onAction === 'function') {
      var actBtn = el('button', 'agyfc-btn agyfc-btn-primary agyfc-btn-sm', opts.actionLabel);
      actBtn.type = 'button';
      actBtn.addEventListener('click', function () {
        clearToast();
        opts.onAction();
      });
      toast.appendChild(actBtn);
    }

    var closeX = el('button', 'agyfc-icon-btn');
    closeX.type = 'button';
    closeX.appendChild(iconClose(12));
    closeX.addEventListener('click', function () {
      clearToast();
    });
    toast.appendChild(closeX);

    document.body.appendChild(toast);
    var dur = (opts && opts.durationMs) || 4500;
    toastTimer = setTimeout(function () {
      clearToast();
    }, dur);
  }

  function ensureStyle(rootNode) {
    var hostRoot = rootNode && rootNode.nodeType === 11 ? rootNode : document;
    if (hostRoot.getElementById ? hostRoot.getElementById(STYLE_ID) : hostRoot.querySelector('#' + STYLE_ID)) return;
    var style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = [
      ':root,[data-agyfc-theme="dark"]{',
      '  --agyfc-ground:#0C0E12;',
      '  --agyfc-surface:#13161C;',
      '  --agyfc-elevated:#1A1E26;',
      '  --agyfc-well:#0D1015;',
      '  --agyfc-border:rgba(255,255,255,0.09);',
      '  --agyfc-border-strong:rgba(255,255,255,0.18);',
      '  --agyfc-inset:inset 0 1px 0 rgba(255,255,255,0.045);',
      '  --agyfc-ink:#EEF1F6;',
      '  --agyfc-ink-2:#A4AEBE;',
      '  --agyfc-ink-meta:#8B95A6;',
      '  --agyfc-accent:#2DD4BF;',
      '  --agyfc-accent-ink:#071412;',
      '  --agyfc-accent-dim:rgba(45,212,191,0.12);',
      '  --agyfc-accent-border:rgba(45,212,191,0.38);',
      '  --agyfc-inline-ink:rgba(238,241,246,0.9);',
      '  --agyfc-inline-hover:rgba(255,255,255,0.08);',
      '  --agyfc-inline-active:rgba(255,255,255,0.12);',
      '  --agyfc-inline-speed:#2DD4BF;',
      '  --agyfc-tick-off:rgba(255,255,255,0.09);',
      '  --agyfc-mini-track:#1D232E;',
      '  --agyfc-card-active:#11181B;',
      '  --agyfc-card-hover:#151A23;',
      '  --agyfc-shadow:0 18px 44px rgba(0,0,0,0.62);',
      '  --agyfc-backdrop:rgba(6,8,11,0.62);',
      '  --agyfc-tier-l1:#10B981;',
      '  --agyfc-tier-l2:#0EA5E9;',
      '  --agyfc-tier-l3:#EAB308;',
      '  --agyfc-tier-l4:#F97316;',
      '  --agyfc-tier-l5:#EF4444;',
      '  --agyfc-tier-l6:#BE123C;',
      '  --agyfc-tier-l1-ink:#34D399;',
      '  --agyfc-tier-l2-ink:#38BDF8;',
      '  --agyfc-tier-l3-ink:#FACC15;',
      '  --agyfc-tier-l4-ink:#FB923C;',
      '  --agyfc-tier-l5-ink:#F87171;',
      '  --agyfc-tier-l6-ink:#FB7185;',
      '  --agyfc-font:"Microsoft YaHei UI","PingFang SC","Inter","Segoe UI",system-ui,-apple-system,sans-serif;',
      '}',
      '[data-agyfc-theme="light"]{',
      '  --agyfc-ground:#F2F4F7;',
      '  --agyfc-surface:#FFFFFF;',
      '  --agyfc-elevated:#E9EDF3;',
      '  --agyfc-well:#F5F7FA;',
      '  --agyfc-border:rgba(15,23,42,0.11);',
      '  --agyfc-border-strong:rgba(15,23,42,0.22);',
      '  --agyfc-inset:inset 0 1px 0 rgba(255,255,255,0.75);',
      '  --agyfc-ink:#11151C;',
      '  --agyfc-ink-2:#475161;',
      '  --agyfc-ink-meta:#606B7D;',
      '  --agyfc-accent:#0D9488;',
      '  --agyfc-accent-ink:#FFFFFF;',
      '  --agyfc-accent-dim:rgba(13,148,136,0.10);',
      '  --agyfc-accent-border:rgba(13,148,136,0.36);',
      '  --agyfc-inline-ink:rgba(17,21,28,0.88);',
      '  --agyfc-inline-hover:rgba(0,0,0,0.06);',
      '  --agyfc-inline-active:rgba(0,0,0,0.09);',
      '  --agyfc-inline-speed:#0F766E;',
      '  --agyfc-tick-off:rgba(15,23,42,0.11);',
      '  --agyfc-mini-track:rgba(15,23,42,0.11);',
      '  --agyfc-card-active:rgba(13,148,136,0.07);',
      '  --agyfc-card-hover:#EEF2F6;',
      '  --agyfc-shadow:0 16px 38px rgba(15,23,42,0.18);',
      '  --agyfc-backdrop:rgba(15,23,42,0.38);',
      '  --agyfc-tier-l1:#059669;',
      '  --agyfc-tier-l2:#0284C7;',
      '  --agyfc-tier-l3:#CA8A04;',
      '  --agyfc-tier-l4:#EA580C;',
      '  --agyfc-tier-l5:#DC2626;',
      '  --agyfc-tier-l6:#BE123C;',
      '  --agyfc-tier-l1-ink:#047857;',
      '  --agyfc-tier-l2-ink:#0369A1;',
      '  --agyfc-tier-l3-ink:#854D0E;',
      '  --agyfc-tier-l4-ink:#C2410C;',
      '  --agyfc-tier-l5-ink:#B91C1C;',
      '  --agyfc-tier-l6-ink:#9F1239;',
      '}',
      '@keyframes agyfcSpin{from{transform:rotate(0deg);}to{transform:rotate(360deg);}}',
      '.agyfc-ico{display:inline-block;flex-shrink:0;vertical-align:middle;}',
      '.agyfc-is-spinning .agyfc-ico{animation:agyfcSpin 0.8s linear infinite;}',
      '.agyfc-hud-bar{container-type:inline-size;contain-intrinsic-inline-size:420px;flex:0 1 420px;width:420px;max-width:100%;min-width:0;overflow:hidden;display:inline-flex;align-items:center;gap:2px;flex-wrap:nowrap;margin-left:4px;vertical-align:middle;font-family:var(--agyfc-font);font-size:12px;line-height:1;user-select:none;z-index:10;}',
      '.agyfc-inline-btn{appearance:none;display:inline-flex;align-items:center;gap:5px;height:28px;padding:0 7px;margin:0;border-radius:6px;border:1px solid transparent;background:transparent;color:var(--agyfc-inline-ink);font-family:var(--agyfc-font);font-size:12px;font-weight:500;line-height:1;font-variant-numeric:tabular-nums;white-space:nowrap;cursor:pointer;transition:background 130ms ease,border-color 130ms ease,color 130ms ease;}',
      '.agyfc-quota-btn{min-width:0;max-width:100%;flex:0 1 auto;}',
      '.agyfc-quota-label{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0;}',
      '.agyfc-inline-btn:hover{background:var(--agyfc-inline-hover);}',
      '.agyfc-inline-btn[aria-expanded="true"]{background:var(--agyfc-inline-active);border-color:var(--agyfc-border);}',
      '.agyfc-inline-btn:focus-visible,.agyfc-icon-btn:focus-visible,.agyfc-btn:focus-visible,.agyfc-acct-trigger:focus-visible,.agyfc-acct-card:focus-visible,.agyfc-acct-foot-btn:focus-visible{outline:2px solid var(--agyfc-accent);outline-offset:1px;}',
      '.agyfc-dot{width:8px;height:8px;border-radius:50%;flex-shrink:0;display:inline-block;}',
      '.agyfc-speed-btn{color:var(--agyfc-inline-speed);}',
      '@container (max-width: 260px){.agyfc-speed-btn .agyfc-speed-val{display:none}}',
      '@container (max-width: 190px){.agyfc-hud-bar .agyfc-inline-btn:not(:first-child) span{display:none}}',
      '.agyfc-speed-val{font-weight:600;font-variant-numeric:tabular-nums;}',
      '.agyfc-vote-badge{display:inline-flex;align-items:center;justify-content:center;min-width:17px;height:17px;padding:0 5px;border-radius:999px;background:#BE123C;color:#FFF1F2;font-size:11px;font-weight:700;line-height:1;font-variant-numeric:tabular-nums;}',
      '.agyfc-lease-pill{display:inline-flex;align-items:center;gap:3px;height:17px;padding:0 5px;border-radius:999px;background:rgba(249,115,22,0.18);border:1px solid rgba(249,115,22,0.46);color:var(--agyfc-tier-l4-ink);font-size:11px;font-weight:600;line-height:1;}',
      /* Floating toast */
      '.agyfc-toast{position:fixed;right:18px;bottom:20px;z-index:2147483600;max-width:440px;padding:9px 12px;border-radius:9px;border:1px solid var(--agyfc-accent-border);background:var(--agyfc-surface);color:var(--agyfc-ink);box-shadow:var(--agyfc-shadow);font-family:var(--agyfc-font);font-size:12.5px;line-height:1.4;display:flex;align-items:center;gap:9px;}',
      '.agyfc-toast.is-error{border-color:rgba(239,68,68,0.52);}',
      '.agyfc-toast.is-warn{border-color:rgba(249,115,22,0.52);}',
      '.agyfc-toast-msg{flex:1 1 auto;min-width:0;word-break:break-word;}',
      /* Popover shell */
      '.agyfc-popover{position:fixed;z-index:2147483000;box-sizing:border-box;width:436px;max-width:calc(100vw - 20px);max-height:calc(100vh - 28px);overflow:hidden;background:var(--agyfc-surface);color:var(--agyfc-ink);border:1px solid var(--agyfc-border-strong);border-radius:12px;box-shadow:var(--agyfc-shadow),var(--agyfc-inset);font-family:var(--agyfc-font);font-size:12.5px;line-height:1.45;display:flex;flex-direction:column;-webkit-font-smoothing:antialiased;}',
      '.agyfc-popover *{box-sizing:border-box;}',
      '.agyfc-pop-head{flex-shrink:0;padding:10px 14px;border-bottom:1px solid var(--agyfc-border);display:flex;align-items:flex-start;justify-content:space-between;gap:10px;}',
      '.agyfc-pop-title-col{display:flex;flex-direction:column;gap:2px;min-width:0;}',
      '.agyfc-pop-title{font-size:13.5px;font-weight:600;color:var(--agyfc-ink);letter-spacing:-0.015em;}',
      '.agyfc-pop-sub{font-size:11.5px;color:var(--agyfc-ink-meta);display:flex;align-items:center;gap:6px;flex-wrap:wrap;}',
      '.agyfc-stale{color:var(--agyfc-tier-l4-ink);font-weight:600;}',
      '.agyfc-pop-body{flex:1 1 auto;min-height:0;overflow-y:auto;padding:10px 14px;display:flex;flex-direction:column;gap:7px;}',
      '.agyfc-pop-foot{flex-shrink:0;padding:8px 14px;border-top:1px solid var(--agyfc-border);display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;}',
      '.agyfc-chip{display:inline-flex;align-items:center;gap:5px;min-height:22px;padding:1px 7px;border-radius:4px;border:1px solid var(--agyfc-border);background:var(--agyfc-well);color:var(--agyfc-ink-2);font-size:11.5px;font-weight:600;white-space:nowrap;flex-shrink:0;font-variant-numeric:tabular-nums;}',
      '.agyfc-chip-teal{border-color:var(--agyfc-accent-border);background:var(--agyfc-accent-dim);color:var(--agyfc-accent);}',
      '.agyfc-chip-green{border-color:rgba(16,185,129,0.42);background:rgba(16,185,129,0.12);color:var(--agyfc-tier-l1-ink);}',
      '.agyfc-chip-warn{border-color:rgba(249,115,22,0.42);background:rgba(249,115,22,0.12);color:var(--agyfc-tier-l4-ink);}',
      '.agyfc-chip-danger{border-color:rgba(239,68,68,0.44);background:rgba(239,68,68,0.12);color:var(--agyfc-tier-l5-ink);}',
      '.agyfc-tag-sm{display:inline-flex;align-items:center;min-height:20px;padding:1px 6px;border-radius:4px;border:1px solid var(--agyfc-border);background:var(--agyfc-elevated);color:var(--agyfc-ink-2);font-size:11.5px;font-weight:500;line-height:1.1;white-space:nowrap;flex-shrink:0;}',
      '.agyfc-tag-teal{border-color:var(--agyfc-accent-border);background:var(--agyfc-accent-dim);color:var(--agyfc-accent);}',
      '.agyfc-tag-green{border-color:rgba(16,185,129,0.4);background:rgba(16,185,129,0.12);color:var(--agyfc-tier-l1-ink);}',
      '.agyfc-tag-warn{border-color:rgba(249,115,22,0.42);background:rgba(249,115,22,0.13);color:var(--agyfc-tier-l4-ink);}',
      '.agyfc-tag-danger{border-color:rgba(239,68,68,0.44);background:rgba(239,68,68,0.13);color:var(--agyfc-tier-l5-ink);}',
      /* Prioritized limiting-window hero card inside quota popover */
      '.agyfc-hero-card{padding:9px 10px;border-radius:7px;background:var(--agyfc-well);border:1px solid var(--agyfc-border-strong);display:flex;flex-direction:column;gap:5px;}',
      '.agyfc-hero-card.is-blocked{border-color:rgba(239,68,68,0.48);background:rgba(239,68,68,0.08);}',
      '.agyfc-hero-card.is-warn{border-color:rgba(249,115,22,0.46);background:rgba(249,115,22,0.08);}',
      '.agyfc-hero-card.is-ok{border-color:var(--agyfc-accent-border);background:var(--agyfc-accent-dim);}',
      '.agyfc-hero-head{display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;}',
      '.agyfc-hero-line{font-size:13px;font-weight:600;color:var(--agyfc-ink);line-height:1.35;}',
      '.agyfc-hero-cause{font-size:11.5px;color:var(--agyfc-ink-2);line-height:1.4;font-variant-numeric:tabular-nums;}',
      '.agyfc-hero-actions{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:2px;}',
      /* Pending vote inline card inside quota popover */
      '.agyfc-vote-card{padding:8px 10px;border-radius:7px;background:rgba(190,18,60,0.09);border:1px solid rgba(239,68,68,0.38);display:flex;flex-direction:column;gap:5px;}',
      '.agyfc-vote-card-head{display:flex;align-items:center;justify-content:space-between;gap:6px;font-size:12px;font-weight:600;}',
      '.agyfc-vote-card-meta{font-size:11.5px;color:var(--agyfc-ink-2);}',
      '.agyfc-vote-card-actions{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:2px;}',
      /* Machined bucket card & 16-segment precision tick bar */
      '.agyfc-bucket-card{background:var(--agyfc-well);border:1px solid var(--agyfc-border);border-radius:7px;padding:8px 10px;display:flex;flex-direction:column;gap:5px;}',
      '.agyfc-bucket-card.is-followed{border-color:var(--agyfc-accent-border);}',
      '.agyfc-bucket-head{display:flex;align-items:center;justify-content:space-between;gap:6px;min-width:0;}',
      '.agyfc-bucket-title-wrap{display:flex;align-items:center;gap:5px;min-width:0;flex:1;flex-wrap:wrap;}',
      '.agyfc-bucket-name{font-size:12.5px;font-weight:600;color:var(--agyfc-ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
      '.agyfc-bucket-right{display:flex;align-items:center;gap:5px;flex-shrink:0;}',
      '.agyfc-tick-track{display:grid;grid-template-columns:repeat(16,minmax(0,1fr));gap:2.5px;padding:2.5px;border-radius:4px;background:var(--agyfc-surface);border:1px solid var(--agyfc-border);}',
      '.agyfc-tick-seg{height:7px;border-radius:1.5px;background:var(--agyfc-tick-off);transition:background 140ms ease;}',
      '.agyfc-bucket-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:11.5px;font-variant-numeric:tabular-nums;}',
      '.agyfc-bucket-usage{font-weight:600;white-space:nowrap;}',
      '.agyfc-bucket-used-muted{color:var(--agyfc-ink-meta);font-weight:400;}',
      '.agyfc-bucket-reset{color:var(--agyfc-ink-meta);text-align:right;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
      /* Switches */
      '.agyfc-switch-row{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:7px 10px;border-radius:6px;border:1px solid var(--agyfc-border);background:var(--agyfc-well);cursor:pointer;min-height:36px;}',
      '.agyfc-switch-row.is-disabled{opacity:0.58;cursor:not-allowed;}',
      '.agyfc-switch-text{display:flex;flex-direction:column;gap:1px;min-width:0;}',
      '.agyfc-switch-label{font-size:12px;font-weight:500;color:var(--agyfc-ink);}',
      '.agyfc-switch-hint{font-size:11.5px;color:var(--agyfc-ink-meta);}',
      '.agyfc-switch{position:relative;width:34px;height:20px;border-radius:999px;border:1px solid var(--agyfc-border-strong);background:var(--agyfc-elevated);flex-shrink:0;transition:background 140ms ease,border-color 140ms ease;padding:0;cursor:pointer;}',
      '.agyfc-switch::after{content:"";position:absolute;top:2px;left:2px;width:14px;height:14px;border-radius:50%;background:var(--agyfc-ink-2);transition:transform 140ms ease,background 140ms ease;}',
      '.agyfc-switch[aria-checked="true"]{background:var(--agyfc-accent);border-color:var(--agyfc-accent);}',
      '.agyfc-switch[aria-checked="true"]::after{transform:translateX(14px);background:var(--agyfc-accent-ink);}',
      '.agyfc-switch:disabled{cursor:not-allowed;}',
      /* Alerts, forms, >=28px touch targets (`U34`) */
      '.agyfc-alert-box{display:flex;align-items:flex-start;justify-content:space-between;gap:7px;padding:8px 10px;border-radius:6px;background:rgba(239,68,68,0.12);border:1px solid rgba(239,68,68,0.38);color:var(--agyfc-tier-l5-ink);font-size:12px;line-height:1.4;}',
      '.agyfc-alert-box.is-warn{background:rgba(249,115,22,0.12);border-color:rgba(249,115,22,0.4);color:var(--agyfc-tier-l4-ink);}',
      '.agyfc-alert-left{display:flex;align-items:flex-start;gap:7px;min-width:0;flex:1;}',
      '.agyfc-grant-box{padding:8px 10px;border-radius:7px;background:var(--agyfc-well);border:1px solid var(--agyfc-border);display:flex;flex-direction:column;gap:6px;}',
      '.agyfc-field-label{font-size:12px;font-weight:500;color:var(--agyfc-ink-2);display:flex;align-items:center;justify-content:space-between;gap:6px;}',
      '.agyfc-input,.agyfc-select{width:100%;height:30px;padding:0 9px;border-radius:6px;border:1px solid var(--agyfc-border-strong);background:var(--agyfc-surface);color:var(--agyfc-ink);font-family:var(--agyfc-font);font-size:12px;outline:none;}',
      '.agyfc-input:focus,.agyfc-select:focus{border-color:var(--agyfc-accent);}',
      '.agyfc-btn{appearance:none;display:inline-flex;align-items:center;justify-content:center;gap:5px;min-height:30px;padding:0 10px;border-radius:6px;border:1px solid var(--agyfc-border-strong);background:var(--agyfc-elevated);color:var(--agyfc-ink);font-family:var(--agyfc-font);font-size:12px;font-weight:500;white-space:nowrap;cursor:pointer;transition:background 130ms ease,border-color 130ms ease,opacity 130ms ease;}',
      '.agyfc-btn:hover{border-color:var(--agyfc-accent-border);}',
      '.agyfc-btn:disabled{opacity:0.5;cursor:not-allowed;}',
      '.agyfc-btn-ghost{background:transparent;border-color:var(--agyfc-border);color:var(--agyfc-ink-2);}',
      '.agyfc-btn-ghost:hover{background:var(--agyfc-elevated);color:var(--agyfc-ink);}',
      '.agyfc-btn-primary{background:var(--agyfc-accent);border-color:var(--agyfc-accent);color:var(--agyfc-accent-ink);font-weight:600;}',
      '.agyfc-btn-primary:hover{opacity:0.92;border-color:var(--agyfc-accent);}',
      '.agyfc-btn-warn{background:rgba(249,115,22,0.14);border-color:rgba(249,115,22,0.46);color:var(--agyfc-tier-l4-ink);font-weight:600;}',
      '.agyfc-btn-danger{background:rgba(239,68,68,0.13);border-color:rgba(239,68,68,0.44);color:var(--agyfc-tier-l5-ink);font-weight:600;}',
      '.agyfc-btn-sm{min-height:28px;padding:0 8px;font-size:11.5px;}',
      '.agyfc-icon-btn{appearance:none;min-width:28px;min-height:28px;padding:0 4px;border-radius:6px;border:1px solid transparent;background:transparent;color:var(--agyfc-ink-2);display:inline-flex;align-items:center;justify-content:center;gap:3px;cursor:pointer;transition:background 130ms ease,color 130ms ease,border-color 130ms ease;}',
      '.agyfc-icon-btn:hover{background:var(--agyfc-elevated);color:var(--agyfc-ink);border-color:var(--agyfc-border);}',
      '.agyfc-icon-btn[aria-pressed="true"]{background:var(--agyfc-accent-dim);color:var(--agyfc-accent);border-color:var(--agyfc-accent-border);}',
      '.agyfc-pct-seg{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:4px;}',
      '.agyfc-pct-seg-btn{appearance:none;min-height:28px;border-radius:5px;border:1px solid var(--agyfc-border-strong);background:var(--agyfc-surface);color:var(--agyfc-ink-2);font-family:var(--agyfc-font);font-size:12px;font-weight:600;cursor:pointer;}',
      '.agyfc-pct-seg-btn.is-active{border-color:var(--agyfc-accent);background:var(--agyfc-accent-dim);color:var(--agyfc-accent);}',
      /* Context & Session Stats recessed wells */
      '.agyfc-well{background:var(--agyfc-well);border:1px solid var(--agyfc-border);border-radius:7px;padding:9px 10px;}',
      '.agyfc-kv{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:3px 0;font-size:12px;font-variant-numeric:tabular-nums;}',
      '.agyfc-kv-k{color:var(--agyfc-ink-2);}',
      '.agyfc-kv-v{color:var(--agyfc-ink);font-weight:600;text-align:right;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
      '.agyfc-kpi-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;}',
      '.agyfc-kpi-cell{background:var(--agyfc-well);border:1px solid var(--agyfc-border);border-radius:6px;padding:7px 9px;display:flex;flex-direction:column;gap:2px;font-variant-numeric:tabular-nums;}',
      '.agyfc-kpi-lbl{font-size:11.5px;color:var(--agyfc-ink-meta);}',
      '.agyfc-kpi-val{font-size:13.5px;font-weight:600;color:var(--agyfc-ink);}',
      '.agyfc-scope{width:100%;min-width:0;padding:5px 8px;border:1px solid var(--agyfc-border);border-radius:6px;background:var(--agyfc-well);color:var(--agyfc-ink);font:inherit;}',
      '.agyfc-speed-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;}',
      '.agyfc-seg-bar{display:flex;width:100%;height:9px;border-radius:4px;overflow:hidden;background:var(--agyfc-surface);border:1px solid var(--agyfc-border);padding:1.5px;gap:1.5px;margin:7px 0 8px;}',
      '.agyfc-seg-part{height:100%;min-width:2px;border-radius:2px;}',
      '.agyfc-cat-row{display:grid;grid-template-columns:12px 1fr auto 48px;align-items:center;gap:7px;padding:3px 0;font-size:12px;font-variant-numeric:tabular-nums;}',
      '.agyfc-cat-swatch{width:9px;height:9px;border-radius:2px;}',
      '.agyfc-cat-label{color:var(--agyfc-ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
      '.agyfc-cat-tok{color:var(--agyfc-ink-meta);text-align:right;}',
      '.agyfc-cat-pct{color:var(--agyfc-ink);font-weight:600;text-align:right;}',
      '.agyfc-chart-head{display:flex;justify-content:space-between;align-items:center;font-size:12px;color:var(--agyfc-ink-2);margin-bottom:6px;font-variant-numeric:tabular-nums;gap:6px;}',
      '.agyfc-chart-legend{display:flex;justify-content:space-between;align-items:center;font-size:11.5px;margin-top:5px;}',
      '.agyfc-chart-foot{display:flex;justify-content:space-between;align-items:center;font-size:11.5px;color:var(--agyfc-ink-meta);margin-top:6px;padding-top:6px;border-top:1px solid var(--agyfc-border);font-variant-numeric:tabular-nums;}',
      '.agyfc-stream-tag{padding:1px 6px;border-radius:3px;border:1px solid var(--agyfc-accent-border);background:var(--agyfc-accent-dim);color:var(--agyfc-accent);font-size:11.5px;font-weight:500;}',
      '.agyfc-empty-note{font-size:12.5px;color:var(--agyfc-ink-meta);padding:4px 0;}',
      /* Bottom-left sidebar floating account switcher trigger */
      '.agyfc-acct-trigger-wrap{width:100%;box-sizing:border-box;padding:2px 0;margin-bottom:2px;font-family:var(--agyfc-font);}',
      '.agyfc-acct-trigger{appearance:none;width:100%;box-sizing:border-box;display:flex;align-items:center;justify-content:space-between;gap:7px;padding:6px 8px;border-radius:8px;border:1px solid transparent;background:transparent;color:var(--agyfc-inline-ink);font-family:var(--agyfc-font);font-size:12px;text-align:left;cursor:pointer;transition:background 130ms ease,border-color 130ms ease;}',
      '.agyfc-acct-trigger.is-compact{padding:5px 7px;gap:6px;border-radius:6px;}',
      '.agyfc-acct-trigger:hover,.agyfc-acct-trigger[aria-expanded="true"]{background:var(--agyfc-inline-hover);border-color:var(--agyfc-border);}',
      '.agyfc-avatar{width:28px;height:28px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;background:var(--agyfc-elevated);border:1px solid var(--agyfc-border-strong);color:var(--agyfc-ink);font-size:12px;font-weight:600;flex-shrink:0;overflow:hidden;}',
      '.agyfc-avatar.is-sm{width:22px;height:22px;font-size:12px;}',
      '.agyfc-avatar.is-active{border-color:var(--agyfc-accent-border);background:var(--agyfc-accent-dim);color:var(--agyfc-accent);}',
      '.agyfc-avatar.has-photo{padding:0;background:transparent;}',
      '.agyfc-avatar-img{width:100%;height:100%;object-fit:cover;border-radius:50%;display:block;}',
      '.agyfc-acct-trig-info{min-width:0;flex:1 1 auto;display:flex;flex-direction:column;gap:2px;overflow:hidden;}',
      '.agyfc-acct-trig-row{display:flex;align-items:center;gap:4px;min-width:0;overflow:hidden;}',
      '.agyfc-acct-trig-name{flex:0 1 auto;min-width:2.2em;font-size:12.5px;font-weight:600;color:var(--agyfc-inline-ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
      '.agyfc-acct-trig-badge{display:inline-block;height:18px;padding:0 5px;border-radius:3px;border:1px solid var(--agyfc-border);background:var(--agyfc-elevated);color:var(--agyfc-ink-2);font-size:11px;font-weight:600;line-height:16px;white-space:nowrap;flex:0 10 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;}',
      '.agyfc-acct-trig-badge.is-family{border-color:var(--agyfc-accent-border);background:var(--agyfc-accent-dim);color:var(--agyfc-accent);}',
      '.agyfc-acct-trig-badge.is-personal{border-color:rgba(16,185,129,0.4);background:rgba(16,185,129,0.12);color:#10B981;}',
      '.agyfc-acct-trig-sub{font-size:11.5px;color:var(--agyfc-ink-meta);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1 1 auto;min-width:0;}',
      '.agyfc-acct-trig-pct{display:inline-flex;align-items:center;gap:4px;font-size:12px;font-weight:600;font-variant-numeric:tabular-nums;flex-shrink:0;white-space:nowrap;}',
      /* Account switcher floating popover */
      '.agyfc-acct-pop{width:372px;}',
      '.agyfc-acct-pop-head{flex-shrink:0;padding:8px 10px;border-bottom:1px solid var(--agyfc-border);display:flex;align-items:center;justify-content:space-between;gap:6px;}',
      '.agyfc-acct-head-l{display:flex;align-items:center;gap:5px;min-width:0;flex-wrap:wrap;}',
      '.agyfc-seg-ctrl{display:inline-flex;align-items:center;padding:2px;gap:2px;border-radius:6px;background:var(--agyfc-well);border:1px solid var(--agyfc-border);}',
      '.agyfc-seg-btn{appearance:none;min-height:24px;padding:0 8px;border-radius:4px;border:1px solid transparent;background:transparent;color:var(--agyfc-ink-2);font-family:var(--agyfc-font);font-size:12px;font-weight:500;cursor:pointer;white-space:nowrap;}',
      '.agyfc-seg-btn.is-active{background:var(--agyfc-elevated);color:var(--agyfc-ink);border-color:var(--agyfc-border-strong);}',
      '.agyfc-acct-list{flex:1 1 auto;min-height:0;padding:7px;display:flex;flex-direction:column;gap:6px;overflow-y:auto;}',
      '.agyfc-acct-card{width:100%;padding:8px 9px;border-radius:8px;background:var(--agyfc-well);border:1px solid var(--agyfc-border);display:flex;flex-direction:column;gap:6px;cursor:pointer;transition:background 130ms ease,border-color 130ms ease;}',
      '.agyfc-acct-card:hover{background:var(--agyfc-card-hover);border-color:var(--agyfc-border-strong);}',
      '.agyfc-acct-card.is-active{background:var(--agyfc-card-active);border-color:var(--agyfc-accent-border);}',
      '.agyfc-acct-top{display:flex;align-items:flex-start;justify-content:space-between;gap:7px;}',
      '.agyfc-acct-id{display:flex;align-items:flex-start;gap:8px;min-width:0;flex:1;}',
      '.agyfc-acct-meta{display:flex;flex-direction:column;gap:2px;min-width:0;flex:1;}',
      '.agyfc-acct-name-row{display:flex;align-items:center;gap:4px;min-width:0;flex-wrap:wrap;}',
      '.agyfc-acct-name{font-size:13px;font-weight:600;color:var(--agyfc-ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:132px;}',
      '.agyfc-acct-mail-row{display:flex;align-items:center;justify-content:space-between;gap:6px;font-size:11.5px;color:var(--agyfc-ink-meta);min-width:0;}',
      '.agyfc-acct-mail{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0;flex:1;}',
      '.agyfc-acct-sync{flex-shrink:0;white-space:nowrap;font-size:11.5px;color:var(--agyfc-ink-meta);}',
      '.agyfc-acct-status{display:inline-flex;align-items:center;gap:4px;flex-shrink:0;color:var(--agyfc-accent);}',
      '.agyfc-acct-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px 10px;}',
      '.agyfc-acct-slot{display:flex;flex-direction:column;gap:3px;min-width:0;}',
      '.agyfc-acct-slot.is-full{grid-column:1 / -1;}',
      '.agyfc-acct-slot-head{display:flex;align-items:center;justify-content:space-between;gap:4px;font-size:12px;font-variant-numeric:tabular-nums;}',
      '.agyfc-acct-slot-lbl{color:var(--agyfc-ink-2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
      '.agyfc-acct-slot-pct{font-weight:600;flex-shrink:0;}',
      '.agyfc-mini-track{width:100%;height:5px;border-radius:3px;background:var(--agyfc-mini-track);overflow:hidden;}',
      '.agyfc-mini-fill{height:100%;border-radius:3px;transition:width 140ms ease;}',
      '.agyfc-acct-slot-reset{display:flex;align-items:center;gap:3px;font-size:11.5px;color:var(--agyfc-ink-meta);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-variant-numeric:tabular-nums;}',
      '.agyfc-acct-slot-reset span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
      '.agyfc-acct-personal-note{grid-column:1 / -1;font-size:12px;color:var(--agyfc-ink-2);background:var(--agyfc-surface);border:1px solid var(--agyfc-border);border-radius:5px;padding:4px 7px;}',
      '.agyfc-alias-editor{display:flex;align-items:center;gap:5px;padding-top:2px;}',
      '.agyfc-acct-foot{flex-shrink:0;padding:5px 6px;border-top:1px solid var(--agyfc-border);display:flex;flex-direction:column;gap:2px;}',
      '.agyfc-acct-foot-btn{appearance:none;width:100%;min-height:30px;padding:0 8px;border-radius:6px;border:1px solid transparent;background:transparent;color:var(--agyfc-ink-2);font-family:var(--agyfc-font);font-size:12px;font-weight:500;display:flex;align-items:center;gap:8px;text-align:left;cursor:pointer;transition:background 120ms ease,color 120ms ease;}',
      '.agyfc-acct-foot-btn:hover{background:var(--agyfc-elevated);color:var(--agyfc-ink);}',
      /* Modals */
      '.agyfc-modal-backdrop{position:fixed;inset:0;z-index:2147483500;background:var(--agyfc-backdrop);display:flex;align-items:center;justify-content:center;padding:16px;font-family:var(--agyfc-font);}',
      '.agyfc-modal-backdrop *{box-sizing:border-box;}',
      '.agyfc-modal{width:448px;max-width:100%;max-height:calc(100vh - 36px);overflow-y:auto;background:var(--agyfc-surface);color:var(--agyfc-ink);border:1px solid var(--agyfc-border-strong);border-radius:12px;box-shadow:0 24px 58px rgba(0,0,0,0.68),var(--agyfc-inset);display:flex;flex-direction:column;}',
      '.agyfc-modal-head{padding:13px 16px;border-bottom:1px solid var(--agyfc-border);display:flex;align-items:center;justify-content:space-between;gap:10px;}',
      '.agyfc-modal-title-wrap{display:flex;align-items:center;gap:8px;min-width:0;color:var(--agyfc-accent);}',
      '.agyfc-modal-title{font-size:14px;font-weight:600;color:var(--agyfc-ink);letter-spacing:-0.015em;}',
      '.agyfc-modal-body{padding:14px 16px;display:flex;flex-direction:column;gap:10px;font-size:12.5px;}',
      '.agyfc-modal-foot{padding:11px 16px;border-top:1px solid var(--agyfc-border);display:flex;align-items:center;justify-content:flex-end;gap:7px;flex-wrap:wrap;}',
      '.agyfc-check-list{display:flex;flex-direction:column;gap:6px;}',
      '.agyfc-check-row{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:7px 10px;border-radius:6px;background:var(--agyfc-well);border:1px solid var(--agyfc-border);font-size:12.5px;}',
      '.agyfc-check-left{display:flex;align-items:center;gap:8px;min-width:0;color:var(--agyfc-ink);}',
      '.agyfc-check-state{font-size:12px;font-weight:600;white-space:nowrap;font-variant-numeric:tabular-nums;}',
      '.agyfc-info-note{padding:8px 10px;border-radius:6px;background:var(--agyfc-well);border:1px solid var(--agyfc-border);color:var(--agyfc-ink-2);font-size:12px;line-height:1.45;}',
      '.agyfc-info-note.is-teal{border-color:var(--agyfc-accent-border);background:var(--agyfc-accent-dim);color:var(--agyfc-ink);}',
      '.agyfc-info-note.is-warn{border-color:rgba(249,115,22,0.42);background:rgba(249,115,22,0.12);color:var(--agyfc-tier-l4-ink);}',
      '.agyfc-enroll-banner{padding:8px 10px;border-radius:7px;border:1px solid var(--agyfc-accent-border);background:var(--agyfc-accent-dim);display:flex;flex-direction:column;gap:6px;}',
      '.agyfc-enroll-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;}',
      '.agyfc-enroll-title{font-size:12px;font-weight:600;color:var(--agyfc-ink);}',
      '.agyfc-enroll-desc{font-size:11.5px;color:var(--agyfc-ink-2);line-height:1.45;}',
      '.agyfc-enroll-steps{padding:6px 8px;border-radius:6px;background:var(--agyfc-surface);border:1px solid var(--agyfc-border);font-size:11.5px;color:var(--agyfc-ink);line-height:1.5;word-break:break-word;}',
      '.agyfc-enroll-actions{display:flex;align-items:center;gap:6px;flex-wrap:wrap;}',
      '.agyfc-steps{margin:0;padding-left:18px;display:flex;flex-direction:column;gap:5px;font-size:12px;color:var(--agyfc-ink-2);line-height:1.5;}',
      '.agyfc-reason-card{padding:10px 11px;border-radius:7px;background:var(--agyfc-well);border:1px solid var(--agyfc-border);color:var(--agyfc-ink);font-size:12.5px;line-height:1.5;word-break:break-word;}',
      '.agyfc-saved-row{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 9px;border-radius:6px;background:var(--agyfc-well);border:1px solid var(--agyfc-border);}',
      /* Cloud & Tide. Scope all surface overrides to our own UI, never the composer. */
      '[data-agyfc-root][data-agyfc-theme="dark"]{--agyfc-surface:#112531;--agyfc-elevated:#1e3945;--agyfc-well:#0e202c;--agyfc-accent:#8acdc6;--agyfc-accent-border:#80b8ac69;--agyfc-ink-meta:#adbec3;--agyfc-metal:#e1bc81}',
      '[data-agyfc-root][data-agyfc-theme="light"]{--agyfc-surface:#fff9ed;--agyfc-elevated:#efe6d6;--agyfc-well:#f6efe1;--agyfc-accent:#165569;--agyfc-accent-border:#20566a59;--agyfc-ink-meta:#62584c;--agyfc-metal:#956234}',
      '.agyfc-popover{background-image:repeating-radial-gradient(circle at 97% 2%,transparent 0 8px,#bc955911 8.5px 9px);border-radius:9px}',
      '.agyfc-acct-pop-head,.agyfc-pop-head{background:linear-gradient(95deg,#0c2536fa,#0b23349c 74%,#10152155),repeating-radial-gradient(ellipse at 88% 140%,#c99361 0 1px,transparent 1px 6px),linear-gradient(110deg,#173653,#993724 72%,#147987),#102837;border-bottom:1px solid #c59d67;color:#fae2b6;--agyfc-ink:#fff0ce;--agyfc-ink-2:#d4e1e2;--agyfc-ink-meta:#d0dbdb;--agyfc-well:#112432;--agyfc-elevated:#254554;--agyfc-accent:#efc580;--agyfc-border:#d2b78066}',
      '.agyfc-acct-pop-head{flex-wrap:wrap}.agyfc-acct-pop-head:before{content:"AGY Family";flex-basis:100%;font:600 16px/24px Georgia,serif;letter-spacing:.015em;padding-left:31px;background:repeating-radial-gradient(circle at 50% 100%,#efca88 0 1px,transparent 1px 3px) left center/22px 16px no-repeat}',
      '.agyfc-pop-title{font-family:Georgia,"Songti SC",serif;font-size:15px;letter-spacing:.025em}.agyfc-acct-card{border-radius:5px}.agyfc-acct-card.is-active{background-image:linear-gradient(108deg,#609d9c1c,#daa34e18);border-color:var(--agyfc-metal)}',
      '.agyfc-inline-btn[aria-expanded="true"],.agyfc-acct-trigger[aria-expanded="true"]{box-shadow:inset 0 -1px var(--agyfc-metal)}',
      '@media(prefers-reduced-motion:no-preference){.agyfc-acct-card:hover{transform:translateY(-1px)}.agyfc-acct-card{transition:transform .18s,background .18s}.agyfc-popover{animation:agyfc-ink-in .15s ease-out}}',
      '@keyframes agyfc-ink-in{from{opacity:.3;translate:0 3px}}',
      '@media (prefers-reduced-motion: reduce){',
      '  .agyfc-is-spinning .agyfc-ico{animation:none !important;}',
      '  .agyfc-inline-btn,.agyfc-tick-seg,.agyfc-switch,.agyfc-switch::after,.agyfc-btn,.agyfc-icon-btn,.agyfc-acct-trigger,.agyfc-acct-card,.agyfc-mini-fill,.agyfc-acct-foot-btn{transition:none !important;}',
      '}',
    ].join('\n');
    if (hostRoot === document) {
      (document.head || document.documentElement).appendChild(style);
    } else {
      hostRoot.appendChild(style);
    }
  }

  // Scoped shadow-aware selector helpers (`U06`: avoid redundant full-tree scans)
  // Discover open shadow roots once per render, even when none of the fallback
  // selectors exist (for example on Antigravity's plugin catalog page).
  var shadowCache = null;
  function childShadows(root) {
    if (shadowCache && shadowCache.has(root)) return shadowCache.get(root);
    var roots = [];
    var all = root.querySelectorAll('*');
    for (var i = 0; i < all.length; i++) {
      if (all[i].shadowRoot) roots.push(all[i].shadowRoot);
    }
    if (shadowCache) shadowCache.set(root, roots);
    return roots;
  }
  function collectBySelector(root, selector, out, depth) {
    if (!root || !root.querySelectorAll || (depth || 0) > 4) return;
    try {
      var matches = root.querySelectorAll(selector);
      for (var i = 0; i < matches.length; i++) {
        if (out.indexOf(matches[i]) === -1) out.push(matches[i]);
      }
      if (out.length > 0 && root === document) return; // Fast-path when light DOM matched!
      var roots = childShadows(root);
      for (var j = 0; j < roots.length; j++) {
        collectBySelector(roots[j], selector, out, (depth || 0) + 1);
      }
    } catch (_) {
      // Ignore unsupported selector syntax
    }
  }

  function findFirstBySelector(root, selector, depth) {
    if (!root || !root.querySelector || (depth || 0) > 4) return null;
    try {
      var direct = root.querySelector(selector);
      if (direct) return direct;
      var roots = childShadows(root);
      for (var i = 0; i < roots.length; i++) {
        var found = findFirstBySelector(roots[i], selector, (depth || 0) + 1);
        if (found) return found;
      }
    } catch (_) {}
    return null;
  }

  // Track host controls, including temporary zero-layout nodes. A workspace can
  // become visible again without adding a single DOM node or writing a snapshot.
  function anchorVisible(node) {
    return !!node.getClientRects().length && !node.closest('[inert]');
  }
  function trackAnchor(node) {
    var visible = anchorVisible(node);
    if (nextAnchors) nextAnchors.set(node, visible);
    return visible;
  }
  function collectModelTriggers() {
    var out = [];
    // A cached, hidden composer can match the first selector while the active
    // one uses another. Preserve selector priority separately for each card.
    var matches = [];
    collectBySelector(document, MODEL_SELECTOR_CANDIDATES.join(','), matches, 0);
    for (var i = 0; i < MODEL_SELECTOR_CANDIDATES.length; i++) {
      for (var j = 0; j < matches.length; j++) {
        var node = matches[j];
        if (node.matches(MODEL_SELECTOR_CANDIDATES[i]) && out.indexOf(node) < 0) out.push(node);
      }
    }
    return out;
  }

  function findSettingsButton() {
    for (var i = 0; i < SETTINGS_BUTTON_CANDIDATES.length; i++) {
      var hits = [];
      collectBySelector(document, SETTINGS_BUTTON_CANDIDATES[i], hits, 0);
      for (var j = 0; j < hits.length; j++) {
        var hit = hits[j];
        if (!hit.closest('[data-agy-ext-root], [data-agy-powertools-root], [role="dialog"], dialog') && trackAnchor(hit) && !hit.disabled) return hit;
      }
    }
    return null;
  }

  function findSidebarAnchor() {
    var hits = [];
    collectBySelector(document, SETTINGS_BUTTON_CANDIDATES.concat(SIDEBAR_CONTROL).join(','), hits, 0);
    var best = null;
    var bestScore = 0;
    for (var i = 0; i < hits.length; i++) {
      var hit = hits[i];
      if (!hit.parentElement || hit.closest(SIDEBAR_EXCLUDE)) continue;
      var inSidebar = hit.matches(SIDEBAR_CONTROL);
      var id = hit.getAttribute('data-testid') || '';
      var exact = id === 'settings-button' || id === 'sidebar-settings-button';
      if (!exact && id !== 'account-button' &&
          !SIDEBAR_LABEL.test((hit.getAttribute('aria-label') || '').trim()) &&
          !(inSidebar && (SIDEBAR_LABEL.test((hit.getAttribute('title') || '').trim()) ||
            SIDEBAR_LABEL.test((hit.textContent || '').trim())))) continue;
      if (!trackAnchor(hit) || hit.closest('[aria-hidden="true"],[hidden]')) continue;
      // A disabled settings button is still a safe *position* for our own button.
      var score = (inSidebar ? 4 : 0) + (exact ? 3 : id === 'account-button' ? 2 : 1);
      if (score > bestScore) {
        best = hit;
        bestScore = score;
      }
    }
    if (!best) return null;
    var row = best.parentElement;
    if (!row.parentElement || row.matches(SIDEBAR_REGION)) return best;
    // Host class names change. Keep the entire trigger above a horizontal footer.
    var style = window.getComputedStyle(row);
    if (/^(inline-)?flex$/.test(style.display) && /^row/.test(style.flexDirection)) {
      var container = window.getComputedStyle(row.parentElement);
      if (container.flexDirection === 'column' || row.parentElement.matches(SIDEBAR_REGION)) return row;
    }
    return best;
  }

  function removeBySelectorEverywhere(selector) {
    var nodes = [];
    collectBySelector(document, selector, nodes, 0);
    for (var i = 0; i < nodes.length; i++) {
      if (nodes[i].parentNode) nodes[i].parentNode.removeChild(nodes[i]);
    }
  }

  function hasOtherPluginInCard(card) {
    if (!card || !card.querySelector) return false;
    return Boolean(
      card.querySelector('[data-agy-powertools-root]') ||
        card.querySelector('[data-agy-ext-root]:not([data-agy-ext-root="' + EXT_VAL + '"])')
    );
  }

  function isPowertoolsSibling(node) {
    if (!node || node.nodeType !== 1) return false;
    if (node.getAttribute && node.getAttribute(EXT_ATTR) === EXT_VAL) return false;
    if (node.hasAttribute && node.hasAttribute('data-agy-powertools-root')) return true;
    if (
      node.children &&
      node.children.length === 1 &&
      node.firstElementChild &&
      node.firstElementChild.hasAttribute &&
      node.firstElementChild.hasAttribute('data-agy-powertools-root')
    ) {
      return true;
    }
    return false;
  }

  function readFiberCascadeId(node) {
    if (!node || typeof node !== 'object') return '';
    try {
      var keys = Object.keys(node);
      var fiber = null;
      for (var i = 0; i < keys.length; i++) {
        if (keys[i].indexOf('__reactFiber$') === 0 || keys[i].indexOf('__reactInternalInstance$') === 0) {
          fiber = node[keys[i]];
          break;
        }
      }
      var depth = 0;
      while (fiber && depth < 40) {
        var p = fiber.memoizedProps;
        if (p && typeof p === 'object') {
          var cand =
            p.conversationId ||
            p.effectiveCascadeId ||
            p.cascadeId ||
            (p.value &&
              (p.value.cascadeId ||
                (p.value.cascadeContext &&
                  (p.value.cascadeContext.cascadeId ||
                    (p.value.cascadeContext.state && p.value.cascadeContext.state.conversationId)))));
          if (typeof cand === 'string' && cand.trim()) return cand.trim();
        }
        fiber = fiber.return;
        depth++;
      }
    } catch (_) {}
    return '';
  }

  function extractConversationIdFromAttr(val) {
    if (typeof val !== 'string') return '';
    var trimmed = val.trim();
    if (!trimmed) return '';
    var m = trimmed.match(UUID_RE);
    if (m) return m[0];
    if (SAFE_ID_RE.test(trimmed)) return trimmed;
    return '';
  }

  function resolveConversationId(modelBtn, card) {
    var cur = modelBtn || card;
    var hops = 0;
    while (cur && hops < 24) {
      if (cur.getAttribute) {
        for (var i = 0; i < CONV_ATTRS.length; i++) {
          var extracted = extractConversationIdFromAttr(cur.getAttribute(CONV_ATTRS[i]));
          if (extracted) return extracted;
        }
      }
      if (cur.parentElement) {
        cur = cur.parentElement;
      } else if (cur.getRootNode) {
        var rn = cur.getRootNode();
        cur = rn && rn.host ? rn.host : null;
      } else {
        cur = null;
      }
      hops++;
    }
    var fromFiber = readFiberCascadeId(modelBtn) || (card && card !== modelBtn ? readFiberCascadeId(card) : '');
    if (fromFiber) return fromFiber;
    try {
      // A project UUID is not a conversation. Never bind an empty composer to it.
      var locSources = [window.location.pathname || '', window.location.hash || ''];
      for (var k = 0; k < locSources.length; k++) {
        var hit = locSources[k].match(UUID_RE);
        if (hit) return hit[0];
      }
    } catch (_) {}
    return '';
  }

  /**
   * `U17`: When `cid` is non-empty and `byConversation` exists, NEVER fall back to stale `root` telemetry!
   * Unknown conversation IDs must never inherit another window’s metrics.
   */
  var runningTurns = new Map();
  var lastActivity = '';
  var stopSelector = '[aria-label="Stop" i],[aria-label^="Stop generating" i],[aria-label^="停止"],[data-testid="stop-button"],[data-testid="stop-generation-button"]';
  function waitingMessage(cid, t, speed) {
    if (runningTurns.has(cid)) return speed ? t.waitingOutput : t.running;
    if (!cid) return t.connecting;
    return speed ? t.statsWaiting : t.ctxWaiting;
  }
  function resolveTelemetryForConversation(cid) {
    if (!cid || state.settings.composerLocalStatsEnabled === false) return null;
    var root = state.localTelemetry;
    if (!root || typeof root !== 'object') return null;
    var map = root.byConversation;
    function matches(item) {
      return item && typeof item === 'object' && (!item.conversationId ||
        String(item.conversationId).toLowerCase() === cid.toLowerCase());
    }
    if (cid) {
      if (map && typeof map === 'object') {
        if (matches(map[cid])) return map[cid];
        var lower = cid.toLowerCase();
        if (matches(map[lower])) return map[lower];
        var keys = Object.keys(map);
        for (var i = 0; i < keys.length; i++) {
          if (keys[i].toLowerCase() === lower && matches(map[keys[i]])) {
            return map[keys[i]];
          }
        }
        return null;
      }
      if (!root.conversationId || String(root.conversationId).toLowerCase() !== cid.toLowerCase()) {
        return null;
      }
    }
    return root;
  }

  function getSummaryBuckets() {
    var summary = state.summary;
    if (!summary || !Array.isArray(summary.buckets)) return [];
    var out = [];
    for (var i = 0; i < summary.buckets.length; i++) {
      var b = summary.buckets[i];
      if (!b || isFlowBucket(b.bucketId)) continue;
      out.push(b);
    }
    out.sort(function (a, b) {
      var ia = DEFAULT_BUCKET_ORDER.indexOf(String(a.bucketId || '').toLowerCase());
      var ib = DEFAULT_BUCKET_ORDER.indexOf(String(b.bucketId || '').toLowerCase());
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    });
    return out;
  }

  function findBucketById(buckets, id) {
    var target = String(id || '').toLowerCase();
    for (var i = 0; i < buckets.length; i++) {
      if (String(buckets[i].bucketId || '').toLowerCase() === target) return buckets[i];
    }
    return null;
  }

  // `U14` & `U33`: Check `argon` BEFORE `gemini` and include `o4` (`o4-mini`)!
  function pickBucketForModel(modelLabel, buckets) {
    var low = String(modelLabel || '').trim().toLowerCase();
    if (low.indexOf('argon') !== -1 || low.indexOf('frontier') !== -1) {
      return findBucketById(buckets, 'argon-5h') || findBucketById(buckets, 'argon-weekly') || null;
    }
    if (
      low.indexOf('gemini') !== -1 ||
      low.indexOf('neon') !== -1 ||
      low.indexOf('carbon') !== -1 ||
      low.indexOf('hydrogen') !== -1
    ) {
      return findBucketById(buckets, 'gemini-5h') || findBucketById(buckets, 'gemini-weekly') || null;
    }
    if (
      low.indexOf('claude') !== -1 ||
      low.indexOf('gpt') !== -1 ||
      low.indexOf('opus') !== -1 ||
      low.indexOf('sonnet') !== -1 ||
      low.indexOf('haiku') !== -1 ||
      /(^|[^a-z0-9])o[134]([^a-z0-9]|$)/.test(low)
    ) {
      return findBucketById(buckets, '3p-5h') || findBucketById(buckets, '3p-weekly') || null;
    }
    if (state.summary && state.summary.primaryBucketId && !isFlowBucket(state.summary.primaryBucketId)) {
      return findBucketById(buckets, state.summary.primaryBucketId);
    }
    return buckets[0] || null;
  }

  function formatCleanPct(val) {
    if (typeof val !== 'number' || !isFinite(val)) return '0';
    var rounded = Math.round(val * 10) / 10;
    return Math.floor(rounded) === rounded ? String(rounded) : rounded.toFixed(1);
  }

  function resolvePoolFamilyForModel(modelLabel, buckets, summary) {
    var low = String(modelLabel || '').trim().toLowerCase();
    var family = '';
    if (low.indexOf('argon') !== -1 || low.indexOf('frontier') !== -1) {
      family = 'argon';
    } else if (
      low.indexOf('gemini') !== -1 ||
      low.indexOf('neon') !== -1 ||
      low.indexOf('carbon') !== -1 ||
      low.indexOf('hydrogen') !== -1
    ) {
      family = 'gemini';
    } else if (
      low.indexOf('claude') !== -1 ||
      low.indexOf('gpt') !== -1 ||
      low.indexOf('opus') !== -1 ||
      low.indexOf('sonnet') !== -1 ||
      low.indexOf('haiku') !== -1 ||
      /(^|[^a-z0-9])o[134]([^a-z0-9]|$)/.test(low) ||
      low.indexOf('3p') === 0
    ) {
      family = '3p';
    } else {
      var primary = String((summary && summary.primaryBucketId) || (buckets && buckets[0] && buckets[0].bucketId) || '').toLowerCase();
      if (primary.indexOf('argon') === 0) family = 'argon';
      else if (primary.indexOf('gemini') === 0) family = 'gemini';
      else if (primary.indexOf('3p') === 0) family = '3p';
      else family = 'gemini';
    }
    var en = state.locale === 'en';
    var name =
      family === '3p'
        ? 'Claude/GPT'
        : family === 'argon'
          ? (en ? 'Frontier' : '实验模型')
          : 'Gemini';
    return {
      family: family,
      name: name,
      b5h: findBucketById(buckets, family + '-5h'),
      bWeekly: findBucketById(buckets, family + '-weekly'),
    };
  }

  function classifyBucketHudState(b, summary) {
    if (!b) return null;
    var eff = effectiveSummaryBucket(b);
    var hasPersonal = b.personalRemainingPercent != null && b.poolRemainingPercent != null;
    var poolRem = hasPersonal ? Number(b.poolRemainingPercent) : eff.remainingPercent;
    var personalRem = hasPersonal
      ? Number(
          typeof b.personalDisplayRemainingPercent === 'number'
            ? b.personalDisplayRemainingPercent
            : b.personalRemainingPercent
        )
      : null;
    var limitStatus = typeof b.limitStatus === 'string' && b.limitStatus ? b.limitStatus : '';
    if (!limitStatus) {
      if (summary && summary.mode === 'restricted_family') limitStatus = 'restricted';
      else if ((summary && summary.zeroCreditBurnLocked) || (!eff.estimatedReset && poolRem <= 0)) limitStatus = 'pool_exhausted';
      else if (hasPersonal && b.personalElasticFrozen && personalRem <= 0) limitStatus = 'elastic_frozen';
      else if (hasPersonal && personalRem <= 0) limitStatus = 'at_exact_limit';
      else if (hasPersonal && personalRem > 0 && personalRem <= 5) limitStatus = 'near_limit';
      else limitStatus = 'usable';
    }
    var deferred = Boolean(b.deferredPersonalLock && limitStatus !== 'pool_exhausted' && limitStatus !== 'restricted');
    var isBlocked =
      !deferred &&
      !eff.estimatedReset &&
      (limitStatus === 'restricted' ||
        limitStatus === 'pool_exhausted' ||
        limitStatus === 'elastic_frozen' ||
        limitStatus === 'at_exact_limit' ||
        limitStatus === 'exceeded');
    var effectiveRem = hasPersonal ? personalRem : poolRem;
    var weekly = isWeeklyBucket(b.bucketId, b.window);
    return {
      bucket: b,
      eff: eff,
      bucketId: String(b.bucketId || ''),
      isWeekly: weekly,
      estimatedReset: eff.estimatedReset,
      hasPersonal: hasPersonal,
      poolRem: poolRem,
      personalRem: personalRem,
      effectiveRem: effectiveRem,
      limitStatus: limitStatus,
      deferredPersonalLock: deferred,
      isBlocked: isBlocked,
    };
  }

  function computeModelHudStatus(modelLabel, buckets, summary) {
    var t = getCopy();
    if (summary && summary.personalBypass) {
      return {
        family: 'personal',
        name: t.bypass,
        limiting: null,
        limitingBucket: null,
        limitingWindow: null,
        s5h: null,
        sWeekly: null,
        statusCode: 'personal_bypass',
        usable: true,
        dotColor: 'var(--agyfc-tier-l1)',
        line: t.bypass,
        primaryCta: null,
      };
    }
    var fam = resolvePoolFamilyForModel(modelLabel, buckets, summary);
    var s5h = classifyBucketHudState(fam.b5h, summary);
    var sWeekly = classifyBucketHudState(fam.bWeekly, summary);
    var chosen = null;
    if (sWeekly && sWeekly.isBlocked) {
      chosen = sWeekly;
    } else if (s5h && s5h.isBlocked) {
      chosen = s5h;
    } else if (s5h && sWeekly) {
      if (sWeekly.deferredPersonalLock && !s5h.deferredPersonalLock) {
        chosen = sWeekly;
      } else if (s5h.deferredPersonalLock && !sWeekly.deferredPersonalLock) {
        chosen = s5h;
      } else {
        chosen = sWeekly.effectiveRem < s5h.effectiveRem ? sWeekly : s5h;
      }
    } else {
      chosen = s5h || sWeekly || (buckets && buckets[0] ? classifyBucketHudState(buckets[0], summary) : null);
    }

    if (!chosen) {
      return {
        family: fam.family,
        name: fam.name,
        limiting: null,
        limitingBucket: null,
        limitingWindow: null,
        s5h: s5h,
        sWeekly: sWeekly,
        statusCode: 'standby',
        usable: true,
        dotColor: '#64748B',
        line: t.noData,
        primaryCta: { action: 'refresh', label: t.ctaRefreshQuota, bucketId: '' },
      };
    }

    var nowMs = Date.now();
    var receipt = summary && summary.lastSelfBoostReceipt ? summary.lastSelfBoostReceipt : null;
    var receiptMatches = Boolean(
      receipt &&
        receipt.usableNow === true &&
        receipt.bucketId &&
        String(receipt.bucketId).toLowerCase() === chosen.bucketId.toLowerCase() &&
        (!summary.activeAccountBlindId || !receipt.accountBlindId || receipt.accountBlindId === summary.activeAccountBlindId) &&
        (!chosen.bucket.resetAtMs || !receipt.windowResetAtMs || Math.abs(receipt.windowResetAtMs - chosen.bucket.resetAtMs) <= 150000)
    );
    var recTs = Number(recoveredAtByKey[chosen.bucketId.toLowerCase()] || 0);
    var recentlyRecovered = Boolean(!chosen.isBlocked && (receiptMatches || (recTs > 0 && nowMs - recTs < 300000)));
    var remStr = formatCleanPct(chosen.hasPersonal ? chosen.personalRem : chosen.poolRem);

    var statusCode = chosen.limitStatus;
    var usable = !chosen.isBlocked;
    var line = '';
    var dotColor = tierForRemainingPct(chosen.effectiveRem, chosen.isBlocked).color;

    if (chosen.limitStatus === 'restricted') {
      dotColor = 'var(--agyfc-tier-l6)';
      line = t.statusRestrictedFmt(fam.name);
    } else if (chosen.limitStatus === 'pool_exhausted' || (summary && summary.zeroCreditBurnLocked)) {
      statusCode = 'pool_exhausted';
      usable = false;
      dotColor = 'var(--agyfc-tier-l6)';
      line = t.statusPoolExhaustedFmt(fam.name);
    } else if (chosen.deferredPersonalLock) {
      statusCode = 'deferred_personal_lock';
      usable = true;
      dotColor = 'var(--agyfc-tier-l3)';
      line = t.statusDeferredFmt(fam.name);
    } else if (chosen.limitStatus === 'elastic_frozen') {
      dotColor = 'var(--agyfc-tier-l5)';
      line = t.statusElasticFrozenFmt(fam.name);
    } else if (chosen.limitStatus === 'at_exact_limit') {
      dotColor = 'var(--agyfc-tier-l5)';
      line = t.statusExactLimitFmt(fam.name);
    } else if (chosen.limitStatus === 'exceeded') {
      dotColor = 'var(--agyfc-tier-l6)';
      line = t.statusExceededFmt(fam.name);
    } else if (chosen.estimatedReset) {
      statusCode = 'estimated_reset';
      usable = true;
      dotColor = 'var(--agyfc-tier-l2)';
      line = t.statusResetExpectedFmt(fam.name);
    } else if (chosen.hasPersonal) {
      if (recentlyRecovered) {
        statusCode = 'recovered';
        dotColor = 'var(--agyfc-tier-l1)';
        line = t.statusResumedFmt(fam.name, remStr);
      } else if (chosen.limitStatus === 'near_limit') {
        dotColor = 'var(--agyfc-tier-l4)';
        line = t.statusNearLimitFmt(fam.name, remStr);
      } else {
        line = t.statusReadyPersonalFmt(fam.name, remStr);
      }
    } else {
      line = t.statusReadyLocalFmt(fam.name, remStr);
    }

    // Compute ONE clear primary CTA for the prioritized popover
    var sampleTime = Number((summary && summary.quotaUpdatedAtMs) || 0);
    var sampleStale = !sampleTime || nowMs - sampleTime > 900000;
    var hint = summary && summary.geminiFallbackHint ? summary.geminiFallbackHint : null;
    var fallbackNeedsRefresh = Boolean(hint && (hint.needsRefresh === true || hint.targetFresh === false));
    var primaryCta = null;
    if (summary && summary.mode === 'authorized_family') {
      if (sampleStale) {
        primaryCta = { action: 'refresh', label: t.ctaRefreshQuota, bucketId: chosen.bucketId };
      } else if (sWeekly && sWeekly.isBlocked && sWeekly.limitStatus !== 'pool_exhausted' && sWeekly.limitStatus !== 'restricted') {
        primaryCta = { action: 'focus_weekly_grant', label: t.ctaRequestWeekly, bucketId: sWeekly.bucketId };
      } else if (
        !chosen.isWeekly &&
        (chosen.isBlocked || chosen.limitStatus === 'near_limit') &&
        chosen.limitStatus !== 'pool_exhausted' &&
        chosen.limitStatus !== 'restricted' &&
        Number(chosen.bucket.personalCapPercent || 0) < 50 &&
        chosen.poolRem > 1
      ) {
        primaryCta = { action: 'self_boost', label: t.ctaSelfBoost50, bucketId: chosen.bucketId };
      } else if (chosen.isBlocked && chosen.limitStatus !== 'pool_exhausted' && chosen.limitStatus !== 'restricted') {
        primaryCta = {
          action: chosen.isWeekly ? 'focus_weekly_grant' : 'focus_grant',
          label: chosen.isWeekly ? t.ctaRequestWeekly : t.ctaRequestGrant,
          bucketId: chosen.bucketId,
        };
      } else if (fallbackNeedsRefresh) {
        primaryCta = { action: 'refresh', label: t.ctaRefreshQuota, bucketId: chosen.bucketId };
      }
    }

    return {
      family: fam.family,
      name: fam.name,
      limiting: chosen,
      limitingBucket: chosen.bucket,
      limitingWindow: chosen.isWeekly ? 'weekly' : '5h',
      s5h: s5h,
      sWeekly: sWeekly,
      statusCode: statusCode,
      usable: usable,
      dotColor: dotColor,
      line: line,
      primaryCta: primaryCta,
    };
  }

  function prioritizeBucketsForPopover(modelLabel, buckets, summary) {
    if (!Array.isArray(buckets) || buckets.length <= 1) return buckets || [];
    var status = computeModelHudStatus(modelLabel, buckets, summary);
    var limitingId = status.limitingBucket ? String(status.limitingBucket.bucketId || '').toLowerCase() : '';
    var famPrefix = (status.family || 'gemini') + '-';
    var copy = buckets.slice();
    copy.sort(function (a, b) {
      var idA = String(a.bucketId || '').toLowerCase();
      var idB = String(b.bucketId || '').toLowerCase();
      function rank(id) {
        if (limitingId && id === limitingId) return 0;
        if (id.indexOf(famPrefix) === 0) return 1;
        var idx = DEFAULT_BUCKET_ORDER.indexOf(id);
        return 2 + (idx === -1 ? 99 : idx);
      }
      return rank(idA) - rank(idB);
    });
    return copy;
  }

  function computeAccountIdentityKey(summary) {
    if (!summary || typeof summary !== 'object') return '';
    return String(summary.activeAccountBlindId || '') + '|' + String(summary.mode || '') + '|' + (summary.personalBypass ? '1' : '0');
  }

  function purgeTransientAccountState() {
    clearToast();
    closePopover();
    closeModal();
    removeBySelectorEverywhere('[data-agyfc-root="vote-modal"]');
    removeBySelectorEverywhere('[data-agyfc-root="alert-banner"]');
    draftGrantBucket = '';
    draftGrantExtraPct = 20;
    draftGrantReason = '';
    editingAliasKey = null;
    pendingRemoveConfirmKey = null;
    localEnrollGuideOpen = false;
    quotaRefreshing = false;
    selfBoosting = false;
    acctRefreshing = false;
    acctSwitchingKey = '';
    addAccountWaiting = false;
    pendingAddAliasDraft = '';
    snoozedGrantUntilMs = Object.create(null);
    mutedSessionGrantIds = Object.create(null);
    bucketBlockedByKey = Object.create(null);
    recoveredAtByKey = Object.create(null);
  }

  function reconcileBucketRecovery(summary) {
    if (!summary || !Array.isArray(summary.buckets)) return;
    var nowMs = Date.now();
    for (var i = 0; i < summary.buckets.length; i++) {
      var b = summary.buckets[i];
      if (!b || !b.bucketId || isFlowBucket(b.bucketId)) continue;
      var cls = classifyBucketHudState(b, summary);
      if (!cls) continue;
      var bKey = cls.bucketId.toLowerCase();
      if (bucketBlockedByKey[bKey] === true && !cls.isBlocked) {
        recoveredAtByKey[bKey] = nowMs;
        if (activeToastMeta && activeToastMeta.isAlert && (!activeToastMeta.bucketId || activeToastMeta.bucketId === bKey)) {
          clearToast();
        }
      }
      bucketBlockedByKey[bKey] = cls.isBlocked;
    }
  }

  function personalCaption(b) {
    if (b.poolRemainingPercent == null) return '';
    var t = getCopy();
    var en = state.locale === 'en';
    var hasElastic =
      typeof b.personalBurstPercent === 'number' &&
      typeof b.personalBasePercent === 'number' &&
      b.personalBurstPercent > b.personalBasePercent;
    var capTag = b.personalTailReleaseActive
      ? en
        ? ' (Tail ' + b.personalCapPercent + '%)'
        : '（尾盘放宽 ' + b.personalCapPercent + '%）'
      : b.personalElasticFrozen && hasElastic
        ? en
          ? ' (Base ' + b.personalCapPercent + '%, <' + b.personalFreezeFloorPercent + '%)'
          : '（收紧保底 ' + b.personalCapPercent + '%）'
        : hasElastic
          ? en
            ? ' (Elastic ' + b.personalCapPercent + '%)'
            : '（弹性 ' + b.personalCapPercent + '%）'
          : '';
    var remShown =
      typeof b.personalDisplayRemainingPercent === 'number'
        ? formatCleanPct(b.personalDisplayRemainingPercent)
        : formatCleanPct(b.personalRemainingPercent);
    var statusTag = '';
    if (b.deferredPersonalLock) {
      statusTag = ' · ' + t.deferredSyncLabel;
    } else if (b.limitStatus === 'at_exact_limit') {
      statusTag = ' · ' + t.exactLimitLabel;
    } else if (b.limitStatus === 'exceeded') {
      statusTag = ' · ' + t.exceededLabel;
    } else if (b.limitStatus === 'elastic_frozen') {
      statusTag = ' · ' + t.elasticReclaimedLabel;
    } else if (b.limitStatus === 'near_limit') {
      statusTag = ' · ' + t.nearLimitLabel;
    }
    return en
      ? ' · My share left ' + remShown + '%' + capTag + statusTag + ' · Pool left ' + b.poolRemainingPercent + '%'
      : ' · 本人份额剩余 ' + remShown + '%' + capTag + statusTag + ' · 全家剩余 ' + b.poolRemainingPercent + '%';
  }

  function effectiveSummaryBucket(b) {
    var estimated = Boolean(b.likelyReset || (typeof b.resetAtMs === 'number' && b.resetAtMs > 0 && b.resetAtMs <= Date.now()));
    var rem = clampPct(typeof b.remainingPercent === 'number' ? b.remainingPercent : 100);
    return {
      bucketId: b.bucketId,
      window: b.window,
      remainingPercent: rem,
      usedPercent: clampPct(100 - rem),
      resetAtMs: typeof b.resetAtMs === 'number' ? b.resetAtMs : null,
      estimatedReset: estimated,
    };
  }

  function effectiveProfileSlot(slot, isActive, syncedAtMs) {
    if (!slot || typeof slot !== 'object') return null;
    var nowMs = Date.now();
    var resetAtMs = typeof slot.resetAtMs === 'number' && isFinite(slot.resetAtMs) && slot.resetAtMs > 0 ? slot.resetAtMs : null;
    var rawPct =
      typeof slot.remainingPpm === 'number' && isFinite(slot.remainingPpm)
        ? (slot.remainingPpm / 1000000) * 100
        : typeof slot.remainingPercent === 'number' && isFinite(slot.remainingPercent)
          ? slot.remainingPercent
          : 100;
    var clampedRaw = clampPct(rawPct);
    var elapsed = Boolean(resetAtMs !== null && resetAtMs <= nowMs);
    var snapshotAfterReset =
      typeof syncedAtMs === 'number' && isFinite(syncedAtMs) && resetAtMs !== null && syncedAtMs >= resetAtMs;
    var inactivePromoted = Boolean(!isActive && elapsed && !snapshotAfterReset && clampedRaw < 100);
    var activePending = Boolean(isActive && elapsed && clampedRaw < 100);
    return {
      bucketId: String(slot.bucketId || ''),
      window: slot.window || (isWeeklyBucket(slot.bucketId, '') ? 'weekly' : '5h'),
      pct: inactivePromoted ? 100 : clampedRaw,
      approxResetFull: inactivePromoted,
      resetAtMs: resetAtMs,
      estimatedReset: activePending,
    };
  }

  function summaryBucketsToSlots() {
    var live = getSummaryBuckets();
    var out = [];
    for (var i = 0; i < live.length; i++) {
      var b = live[i];
      out.push({
        bucketId: b.bucketId,
        window: isWeeklyBucket(b.bucketId, b.window) ? 'weekly' : '5h',
        remainingPpm: clampPct(b.remainingPercent) * 10000,
        resetAtMs: typeof b.resetAtMs === 'number' ? b.resetAtMs : null,
      });
    }
    return out;
  }

  function resolveAccountProfilesList() {
    var t = getCopy();
    var store = state.accountProfiles && typeof state.accountProfiles === 'object' ? state.accountProfiles : null;
    var activeKey = store && typeof store.activeProfileKey === 'string' ? store.activeProfileKey.toLowerCase() : '';
    var rawList = store && Array.isArray(store.profiles) ? store.profiles : [];
    var liveSlots = summaryBucketsToSlots();
    var summary = state.summary;
    var list = [];
    var hasActive = false;

    for (var i = 0; i < rawList.length; i++) {
      var p = rawList[i];
      if (!p || typeof p !== 'object') continue;
      var key = String(p.profileKey || '').toLowerCase();
      var isAct = Boolean(activeKey && key && key === activeKey);
      if (isAct) hasActive = true;
      var rawBuckets = Array.isArray(p.buckets)
        ? p.buckets.filter(function (slot) { return slot && !isFlowBucket(slot.bucketId); })
        : [];
      var fusedBuckets = isAct && liveSlots.length > 0 ? liveSlots : rawBuckets;
      var liveTs = Number(summary && summary.quotaUpdatedAtMs) || 0;
      var storedTs = Number(p.syncedAtMs) || 0;
      list.push({
        profileKey: key,
        synthetic: false,
        isActive: isAct,
        displayName: String(p.displayName || '').trim() || t.acctCurrentFallback,
        email: String(p.email || '').trim(),
        planTier: String(p.planTier || '').trim(),
        alias: String(p.alias || '').trim(),
        avatarDataUrl: typeof p.avatarDataUrl === 'string' ? p.avatarDataUrl.trim() : '',
        hasCredential: typeof p.hasCredential === 'boolean' ? p.hasCredential : !p.needsRelogin,
        isFamilyAccount: p.isFamilyAccount !== false && p.mode !== 'personal_bypass',
        mode: isAct && summary && summary.mode ? summary.mode : String(p.mode || 'local_only'),
        needsRelogin: Boolean(p.needsRelogin),
        syncedAtMs: isAct && liveSlots.length > 0 && liveTs > storedTs ? liveTs : storedTs,
        buckets: fusedBuckets,
      });
    }

    if (!hasActive) {
      var sMode = summary && summary.mode ? summary.mode : 'local_standby';
      var isFam = sMode === 'authorized_family' || sMode === 'family_synced' || sMode === 'restricted_family';
      list.unshift({
        profileKey: '',
        synthetic: true,
        isActive: true,
        displayName: (summary && summary.activeDisplayName) || t.acctCurrentFallback,
        email: (summary && summary.activeEmail) || '',
        planTier: (summary && summary.planTier) || '',
        alias: '',
        avatarDataUrl: '',
        hasCredential: true,
        isFamilyAccount: sMode === 'personal_bypass' ? false : isFam,
        mode: sMode,
        needsRelogin: false,
        syncedAtMs: Number(summary && summary.quotaUpdatedAtMs) || 0,
        buckets: liveSlots,
      });
    } else {
      list.sort(function (a, b) {
        if (a.isActive && !b.isActive) return -1;
        if (!a.isActive && b.isActive) return 1;
        return (b.syncedAtMs || 0) - (a.syncedAtMs || 0);
      });
    }
    return list;
  }

  function modeBadgeInfo(profile) {
    var t = getCopy();
    if (profile.mode === 'local_only' || profile.mode === 'local_standby') {
      return { text: t.acctModeLocal, cls: 'agyfc-tag-sm', kind: 'local' };
    }
    if (!profile.isFamilyAccount || profile.mode === 'personal_bypass') {
      return { text: t.acctModeBypass, cls: 'agyfc-tag-sm agyfc-tag-green', kind: 'personal' };
    }
    if (profile.mode === 'restricted_family') {
      return { text: t.acctModeRestricted, cls: 'agyfc-tag-sm agyfc-tag-warn', kind: 'restricted' };
    }
    if (profile.mode === 'authorized_family' || profile.mode === 'family_synced') {
      return { text: t.acctModeFamily, cls: 'agyfc-tag-sm agyfc-tag-teal', kind: 'family' };
    }
    return { text: t.acctModeLocal, cls: 'agyfc-tag-sm', kind: 'local' };
  }

  // `U19`: Include bucket abbreviation (`C 42%`, `G 86%`, `A 75%`) + full multi-pool hover tooltip!
  function getActivePrimary5hSummary(profile) {
    var summary = state.summary;
    var t = getCopy();
    if (summary && summary.zeroCreditBurnLocked) {
      return { color: 'var(--agyfc-tier-l6)', ink: 'var(--agyfc-tier-l6-ink)', pctText: t.locked, poolTooltip: t.hardLockActive };
    }
    var poolLines = [];
    if (profile && Array.isArray(profile.buckets) && profile.buckets.length > 0) {
      var minSlot = null;
      for (var i = 0; i < profile.buckets.length; i++) {
        var eff = effectiveProfileSlot(profile.buckets[i], true, profile.syncedAtMs);
        if (!eff || isFlowBucket(eff.bucketId)) continue;
        poolLines.push(formatBucketTitle(eff.bucketId, 'short') + ': ' + (eff.estimatedReset ? t.pendingQuota : eff.pct + '%') + personalCaption(findBucketById(summary?.buckets || [],eff.bucketId) || {}));
        if (!isWeeklyBucket(eff.bucketId, eff.window)) {
          if (!minSlot || eff.pct < minSlot.pct) minSlot = eff;
        }
      }
      if (minSlot) {
        var abbr = bucketAbbrev(minSlot.bucketId);
        var minTier = tierForRemainingPct(minSlot.pct, minSlot.pct <= 0);
        return {
          color: minTier.color,
          ink: minTier.ink,
          pctText: abbr + ' ' + (minSlot.estimatedReset ? '—' : minSlot.pct + '%'),
          poolTooltip: poolLines.join(' | '),
        };
      }
    }
    if (summary && summary.personalBypass) {
      return { color: 'var(--agyfc-tier-l1)', ink: 'var(--agyfc-tier-l1-ink)', pctText: t.bypass, poolTooltip: t.switchTargetPersonalNote };
    }
    if (summary && typeof summary.primaryPercent === 'number') {
      var pct = clampPct(summary.primaryPercent);
      var pAbbr = summary.primaryBucketId ? bucketAbbrev(summary.primaryBucketId) + ' ' : '';
      var pTier = tierForRemainingPct(pct, pct <= 0);
      return {
        color: pTier.color,
        ink: pTier.ink,
        pctText: pAbbr + pct + '%',
        poolTooltip: poolLines.join(' | '),
      };
    }
    return { color: '#64748B', ink: 'var(--agyfc-ink-2)', pctText: '--', poolTooltip: '' };
  }

  // `U03`: ALL pending grants for badge & quota popover list (NEVER cleared by snooze/mute!)
  function getAllPendingGrants() {
    if (!Array.isArray(state.pendingGrants)) return [];
    return state.pendingGrants.filter(function (g) {
      return g && g.status === 'pending';
    });
  }

  function getUnvotedPendingGrantsForBadge() {
    return getAllPendingGrants().filter(function (g) {
      return !g.myVote && !g.isOwnRequest;
    });
  }

  function getPopupActionablePendingGrants() {
    var now = Date.now();
    return getUnvotedPendingGrantsForBadge().filter(function (g) {
      if (mutedSessionGrantIds[g.grantId]) return false;
      var until = snoozedGrantUntilMs[g.grantId] || 0;
      if (until > now) return false;
      return true;
    });
  }

  function computeSwarmReadiness() {
    var t = getCopy();
    var summary = state.summary;
    if (!summary || summary.status === 'standby') {
      return { level: 'amber', cls: 'agyfc-chip agyfc-chip-warn', text: t.swarmReadyAmber };
    }
    if (summary.zeroCreditBurnLocked || summary.mode === 'restricted_family') {
      return { level: 'red', cls: 'agyfc-chip agyfc-chip-danger', text: t.swarmReadyRed };
    }
    var buckets = getSummaryBuckets();
    var lowestPct = 100;
    for (var i = 0; i < buckets.length; i++) {
      var eff = effectiveSummaryBucket(buckets[i]);
      if (eff.remainingPercent < lowestPct) lowestPct = eff.remainingPercent;
    }
    var peerLeases = typeof summary.peerLeaseCount === 'number' ? summary.peerLeaseCount : 0;
    if (lowestPct <= 15) {
      return { level: 'red', cls: 'agyfc-chip agyfc-chip-danger', text: t.swarmReadyRed };
    }
    if (lowestPct < 35 || peerLeases > 0) {
      return { level: 'amber', cls: 'agyfc-chip agyfc-chip-warn', text: t.swarmReadyAmber };
    }
    return { level: 'green', cls: 'agyfc-chip agyfc-chip-green', text: t.swarmReadyGreen };
  }

  function hasReminderArmed(kind, bucketId) {
    var list = Array.isArray(state.reminders) ? state.reminders : [];
    var id = kind + ':' + String(bucketId || '*').toLowerCase();
    for (var i = 0; i < list.length; i++) {
      if (list[i] && list[i].id === id) return true;
    }
    return false;
  }

  // `U28`: Zero-PII copyable status card (zero emails, zero nicknames, zero IDs, zero URLs!)
  function buildZeroPiiStatusCardText() {
    var isEn = state.locale === 'en';
    var summary = state.summary;
    var buckets = getSummaryBuckets();
    var lines = [isEn ? '[Antigravity Family Quota Status]' : '【Antigravity 家庭共享配额速报】'];

    if (!buckets.length) {
      lines.push(isEn ? '• Quota buckets: No active sample yet' : '• 配额池：暂无可用配额采样');
    } else {
      for (var i = 0; i < buckets.length; i++) {
        var eff = effectiveSummaryBucket(buckets[i]);
        var tier = tierForRemainingPct(eff.remainingPercent, eff.remainingPercent <= 0);
        var tierLbl = isEn ? tier.en : tier.zh;
        var bTitle = formatBucketTitle(eff.bucketId, 'short');
        var reset = formatDualReset(eff.resetAtMs, eff.estimatedReset);
        lines.push(
          isEn
            ? '• ' + bTitle + ': ' + eff.remainingPercent + '% left [' + tierLbl + '] · ' + reset.full
            : '• ' + bTitle + '：剩余 ' + eff.remainingPercent + '% [' + tierLbl + '] · ' + reset.full
        );
      }
    }
    if (summary && summary.bindingBucketId) {
      lines.push(
        isEn
          ? '• Bottleneck: ' + formatBucketTitle(summary.bindingBucketId, 'short')
          : '• 当前瓶颈池：' + formatBucketTitle(summary.bindingBucketId, 'short')
      );
    }
    if (
      summary &&
      summary.geminiFallbackHint &&
      summary.geminiFallbackHint.recommended &&
      summary.geminiFallbackHint.targetFresh !== false &&
      !summary.geminiFallbackHint.needsRefresh
    ) {
      lines.push(
        isEn
          ? '• Tip: ' + summary.geminiFallbackHint.reasonEn
          : '• 建议：' + summary.geminiFallbackHint.reasonZh
      );
    }
    var peerCount = summary && typeof summary.peerLeaseCount === 'number' ? summary.peerLeaseCount : 0;
    lines.push(
      isEn
        ? '• Concurrency: ' + (peerCount === 0 ? 'Clear (0 active peer heavy tasks)' : 'Busy (' + peerCount + ' active peer heavy task(s))')
        : '• 并发状态：' + (peerCount === 0 ? '空闲可跑重任务（0 个同组重任务）' : '并发繁忙（' + peerCount + ' 个同组重任务运行中，建议错峰）')
    );
    return lines.join('\n');
  }

  function isEditingInside(container) {
    if (!container) return false;
    var active = document.activeElement;
    if (!active || !container.contains(active)) return false;
    var tag = String(active.tagName || '').toUpperCase();
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
  }

  function getFocusableElements(container) {
    if (!container || !container.querySelectorAll) return [];
    var raw = container.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])');
    var out = [];
    for (var i = 0; i < raw.length; i++) {
      if (raw[i].offsetParent !== null) out.push(raw[i]);
    }
    return out;
  }

  function updateExpandedAttrs() {
    var all = [];
    collectBySelector(document, '[data-agyfc-trigger-key]', all, 0);
    for (var i = 0; i < all.length; i++) {
      var isOpen = Boolean(activePopover && all[i].getAttribute('data-agyfc-trigger-key') === activeTriggerKey);
      all[i].setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    }
  }

  function closePopover() {
    if (!disposed && (activePopover === 'stats' || activePopover === 'context')) scheduleSync();
    activePopover = null;
    statsScope = '';
    activeAnchorEl = null;
    activeTriggerKey = '';
    editingAliasKey = null;
    var old = document.querySelector('[data-agyfc-root="popover"]');
    if (old && old.parentNode) old.parentNode.removeChild(old);
    updateExpandedAttrs();
  }

  function popoverWidthForKind(kind) {
    if (kind === 'account') return 372;
    if (kind === 'quota') return 436;
    return 350;
  }

  function positionPopover(pop, anchorEl, kind) {
    var targetW = Math.min(popoverWidthForKind(kind), Math.max(240, window.innerWidth - 20));
    pop.style.width = targetW + 'px';
    var anchor =
      anchorEl && anchorEl.isConnected
        ? anchorEl
        : activeTriggerKey
          ? findFirstBySelector(document, '[data-agyfc-trigger-key="' + activeTriggerKey + '"]', 0)
          : null;
    if (anchor) activeAnchorEl = anchor;
    var rect = anchor && anchor.getBoundingClientRect ? anchor.getBoundingClientRect() : null;
    if (!rect || (rect.width === 0 && rect.height === 0)) {
      pop.style.left = '12px';
      pop.style.top = '';
      pop.style.bottom = '68px';
      pop.style.maxHeight = Math.max(180, window.innerHeight - 96) + 'px';
      return;
    }
    var actualW = pop.offsetWidth || targetW;
    var left = Math.max(10, Math.min(window.innerWidth - actualW - 10, rect.left));
    pop.style.left = Math.round(left) + 'px';

    var availAbove = rect.top - 16;
    var availBelow = window.innerHeight - rect.bottom - 16;
    if (availAbove >= 220 || availAbove >= availBelow) {
      pop.style.top = '';
      pop.style.bottom = Math.round(Math.max(12, window.innerHeight - rect.top + 8)) + 'px';
      pop.style.maxHeight = Math.round(Math.max(180, Math.min(780, availAbove))) + 'px';
    } else {
      pop.style.bottom = '';
      pop.style.top = Math.round(Math.max(12, rect.bottom + 8)) + 'px';
      pop.style.maxHeight = Math.round(Math.max(180, Math.min(780, availBelow))) + 'px';
    }
  }

  function resolveGrantRemainingPct(grant) {
    if (typeof grant.bucketOfficialRemainingPpm === 'number' && isFinite(grant.bucketOfficialRemainingPpm)) {
      return clampPct(grant.bucketOfficialRemainingPpm / 10000);
    }
    var b = findBucketById(getSummaryBuckets(), grant.bucketId);
    if (b) return effectiveSummaryBucket(b).remainingPercent;
    return null;
  }

  function renderQuotaPopover(pop) {
    var t = getCopy();
    var summary = state.summary;
    var buckets = getSummaryBuckets();
    var followed = activeModelBucketId ? findBucketById(buckets, activeModelBucketId) : null;
    var primaryPct = followed
      ? effectiveSummaryBucket(followed).remainingPercent
      : summary && typeof summary.primaryPercent === 'number'
        ? clampPct(summary.primaryPercent)
        : 100;
    var primaryTier = tierForRemainingPct(primaryPct, Boolean(summary && summary.zeroCreditBurnLocked));
    var syncAge = formatRelativeSync((summary && (summary.quotaUpdatedAtMs)) || 0);

    var head = el('div', 'agyfc-pop-head');
    var titleCol = el('div', 'agyfc-pop-title-col');
    titleCol.appendChild(el('div', 'agyfc-pop-title', t.quotaTitle));
    var subLine = el('div', 'agyfc-pop-sub');
    subLine.appendChild(el('span', '', t.quotaSub));
    if (syncAge.text) {
      subLine.appendChild(el('span', '', '·'));
      subLine.appendChild(el('span', syncAge.stale ? 'agyfc-stale' : '', syncAge.text));
    }
    if (summary && summary.lastSyncAtMs) {
      subLine.appendChild(el('span', '', (state.locale === 'en' ? 'Sync ' : '同步 ') + new Date(summary.lastSyncAtMs).toLocaleTimeString()));
    }
    titleCol.appendChild(subLine);
    head.appendChild(titleCol);

    var tierChip = el('span', 'agyfc-chip');
    var tDot = el('span', 'agyfc-dot');
    tDot.style.background = primaryTier.color;
    tierChip.appendChild(tDot);
    tierChip.appendChild(el('span', '', primaryTier.id + ' · ' + (state.locale === 'en' ? primaryTier.en : primaryTier.zh)));
    tierChip.style.color = primaryTier.ink;
    tierChip.style.borderColor = primaryTier.color;
    head.appendChild(tierChip);
    pop.appendChild(head);

    var body = el('div', 'agyfc-pop-body');

    // `/swarm` ready traffic light + hard-lock indicator (`U14`, `U19`)
    var statusRow = el('div', 'agyfc-pop-sub');
    var swarmLight = computeSwarmReadiness();
    statusRow.appendChild(el('span', swarmLight.cls, swarmLight.text));
    if (summary && (summary.zeroCreditBurnLocked || summary.creditHardLockActive)) {
      statusRow.appendChild(
        el(
          'span',
          summary.zeroCreditBurnLocked ? 'agyfc-chip agyfc-chip-danger' : 'agyfc-chip agyfc-chip-warn',
          summary.zeroCreditBurnLocked ? t.hardLockActive : t.hardLockReady
        )
      );
    }
    body.appendChild(statusRow);

    // Prioritized active-model limiting-window hero card with ONE clear primary CTA
    var modelStatus = computeModelHudStatus(activeModelLabel || activeModelBucketId, buckets, summary);
    if (summary && !summary.personalBypass && modelStatus.limiting) {
      var lim = modelStatus.limiting;
      var heroCls = !modelStatus.usable
        ? 'agyfc-hero-card is-blocked'
        : modelStatus.statusCode === 'near_limit' || modelStatus.statusCode === 'deferred_personal_lock'
          ? 'agyfc-hero-card is-warn'
          : 'agyfc-hero-card is-ok';
      var heroCard = el('div', heroCls);
      heroCard.setAttribute('data-agyfc-hero-bucket', lim.bucketId);

      var heroHead = el('div', 'agyfc-hero-head');
      heroHead.appendChild(el('span', 'agyfc-hero-line', modelStatus.line));
      var winTagText = !modelStatus.usable
        ? (lim.isWeekly ? t.limitingWinWeeklyTag : t.limitingWin5hTag)
        : (lim.isWeekly ? t.limitingActiveWinWeeklyTag : t.limitingActiveWin5hTag);
      heroHead.appendChild(el('span', !modelStatus.usable ? 'agyfc-tag-sm agyfc-tag-danger' : 'agyfc-tag-sm agyfc-tag-teal', winTagText));
      heroCard.appendChild(heroHead);

      var causeText = '';
      if (lim.hasPersonal) {
        var usedPctNum =
          typeof lim.bucket.personalUsedPercent === 'number'
            ? lim.bucket.personalUsedPercent
            : Math.max(0, Math.round((100 - lim.personalRem) * 10) / 10);
        if (lim.limitStatus === 'near_limit' && usedPctNum >= 100) usedPctNum = 99.9;
        var extraNote = '';
        if (lim.deferredPersonalLock) extraNote = t.deferredSyncLabel;
        else if (lim.limitStatus === 'elastic_frozen') extraNote = t.elasticReclaimedLabel;
        else if (lim.limitStatus === 'at_exact_limit') extraNote = t.exactLimitLabel;
        else if (lim.limitStatus === 'exceeded') extraNote = t.exceededLabel;
        else if (lim.limitStatus === 'near_limit') extraNote = t.nearLimitLabel;
        causeText = t.heroCauseFmt(
          formatCleanPct(usedPctNum),
          formatCleanPct(Number(lim.bucket.personalCapPercent || 0)),
          formatCleanPct(lim.poolRem),
          extraNote
        );
      } else {
        causeText = t.heroLocalCauseFmt(formatCleanPct(lim.poolRem));
      }
      heroCard.appendChild(el('div', 'agyfc-hero-cause', causeText));

      if (modelStatus.primaryCta && modelStatus.primaryCta.action === 'focus_weekly_grant' && modelStatus.sWeekly && modelStatus.sWeekly.isBlocked) {
        heroCard.appendChild(el('div', 'agyfc-hero-cause', t.heroWeeklyPriorityHint));
      }

      if (modelStatus.primaryCta) {
        (function (cta) {
          var heroActs = el('div', 'agyfc-hero-actions');
          var ctaBtn = el('button', 'agyfc-btn agyfc-btn-primary agyfc-btn-sm', cta.action === 'self_boost' && selfBoosting ? t.ctaSelfBoosting : cta.label);
          ctaBtn.type = 'button';
          ctaBtn.setAttribute('data-agyfc-primary-cta', cta.action);
          ctaBtn.disabled = (cta.action === 'self_boost' && selfBoosting) || (cta.action === 'refresh' && quotaRefreshing);
          ctaBtn.addEventListener('click', function (ev) {
            ev.stopPropagation();
            if (cta.action === 'self_boost' && cta.bucketId) {
              selfBoosting = true;
              rerenderActivePopover(true);
              sendToHost({ action: 'self_boost', bucketId: cta.bucketId });
              scheduleRefreshFallback(function () {
                selfBoosting = false;
                if (activePopover === 'quota') rerenderActivePopover(true);
              });
            } else if (cta.action === 'focus_weekly_grant' || cta.action === 'focus_grant') {
              draftGrantBucket = cta.bucketId || draftGrantBucket;
              rerenderActivePopover(true);
              setTimeout(function () {
                var inp = document.querySelector('[data-agyfc-grant-reason="1"]');
                if (inp && typeof inp.focus === 'function') {
                  try { inp.focus(); } catch (_) {}
                }
              }, 0);
            } else if (cta.action === 'refresh') {
              quotaRefreshing = true;
              rerenderActivePopover(true);
              sendToHost({ action: 'refresh' });
              scheduleRefreshFallback(function () {
                quotaRefreshing = false;
                if (activePopover === 'quota') rerenderActivePopover(true);
              });
            }
          });
          heroActs.appendChild(ctaBtn);
          heroCard.appendChild(heroActs);
        })(modelStatus.primaryCta);
      }

      body.appendChild(heroCard);
    }

    // `U03` & `U08`: List ALL pending votes at the top of the `quota` popover!
    var allPending = getAllPendingGrants();
    if (allPending.length > 0) {
      for (var pi = 0; pi < allPending.length; pi++) {
        (function (g) {
          var vc = el('div', 'agyfc-vote-card');
          var vHead = el('div', 'agyfc-vote-card-head');
          var reqName = g.requesterName || t.requesterFallback;
          var extraPct = Math.round((g.extraPpm || 0) / 10000);
          var remPct = resolveGrantRemainingPct(g);
          vHead.appendChild(el('span', '', reqName + ' · +' + extraPct + '% · ' + formatBucketTitle(g.bucketId, 'short')));
          vHead.appendChild(el('span', 'agyfc-tag-sm agyfc-tag-warn', t.poolRemainingFmt(remPct)));
          vc.appendChild(vHead);

          var expInfo = formatDualReset(g.expiresAtMs || g.windowResetAtMs, false);
          vc.appendChild(
            el(
              'div',
              'agyfc-vote-card-meta',
              t.voteProgressFmt(g.approveCount || 0, g.rejectCount || 0, g.requiredApprovals || 1, g.eligibleVoterCount || 1) +
                ' · ' +
                expInfo.compact
            )
          );
          if (g.reasonText || g.decryptedReason) {
            vc.appendChild(el('div', 'agyfc-vote-card-meta', t.voteReasonLabel + (g.reasonText || g.decryptedReason)));
          }

          var acts = el('div', 'agyfc-vote-card-actions');
          if (g.isOwnRequest) {
            acts.appendChild(el('span', 'agyfc-tag-sm agyfc-tag-teal', t.ownGrantTag));
          } else if (g.myVote) {
            acts.appendChild(el('span', 'agyfc-tag-sm agyfc-tag-teal', g.myVote === 'approve' ? t.votedApproveTag : t.votedRejectTag));
          } else {
            var aBtn = el('button', 'agyfc-btn agyfc-btn-primary agyfc-btn-sm', t.voteApprove);
            aBtn.type = 'button';
            aBtn.addEventListener('click', function () {
              sendToHost({ action: 'vote_grant', grantId: g.grantId, vote: 'approve' });
            });
            var rBtn = el('button', 'agyfc-btn agyfc-btn-danger agyfc-btn-sm', t.voteReject);
            rBtn.type = 'button';
            rBtn.addEventListener('click', function () {
              sendToHost({ action: 'vote_grant', grantId: g.grantId, vote: 'reject' });
            });
            acts.appendChild(aBtn);
            acts.appendChild(rBtn);
          }
          vc.appendChild(acts);
          body.appendChild(vc);
        })(allPending[pi]);
      }
    }

    // `U19` & `U29`: Peer 180s active lease banner + lease release reminder bell
    var peerCount = summary && typeof summary.peerLeaseCount === 'number' ? summary.peerLeaseCount : 0;
    if (peerCount > 0) {
      var leaseAlert = el('div', 'agyfc-alert-box is-warn');
      var lLeft = el('div', 'agyfc-alert-left');
      lLeft.appendChild(iconAlertTriangle(15));
      lLeft.appendChild(el('span', '', t.peerLeaseBannerFmt(peerCount)));
      leaseAlert.appendChild(lLeft);

      var leaseArmed = hasReminderArmed('lease_release', '*');
      var lBell = el('button', 'agyfc-btn agyfc-btn-sm' + (leaseArmed ? ' agyfc-btn-primary' : ''));
      lBell.type = 'button';
      lBell.appendChild(iconBell(leaseArmed, 12));
      lBell.appendChild(el('span', '', leaseArmed ? t.remindLeaseOn : t.remindLease));
      lBell.addEventListener('click', function (ev) {
        ev.stopPropagation();
        sendToHost({ action: 'set_reminder', kind: 'lease_release', bucketId: '*', toggle: true });
      });
      leaseAlert.appendChild(lBell);
      body.appendChild(leaseAlert);
    }

    // Safe bidirectional alternative-pool hint (never promises availability if target pool is stale!)
    if (summary && summary.geminiFallbackHint) {
      var fbHint = summary.geminiFallbackHint;
      if (fbHint.needsRefresh === true || fbHint.targetFresh === false) {
        body.appendChild(el('div', 'agyfc-info-note is-warn', t.fallbackNeedsRefreshNote));
      } else if (fbHint.recommended === true) {
        body.appendChild(
          el(
            'div',
            'agyfc-info-note is-teal',
            state.locale === 'en' ? fbHint.reasonEn : fbHint.reasonZh
          )
        );
      }
    }

    var hasDrift = Array.isArray(state.reconciliation) && state.reconciliation.some(function (r) {
      return r && (r.status === 'alert_unattributed' || r.status === 'alert_ghost_drop');
    });
    if (hasDrift) {
      var drift = el('div', 'agyfc-alert-box');
      var dLeft = el('div', 'agyfc-alert-left');
      dLeft.appendChild(iconAlertTriangle(15));
      dLeft.appendChild(el('span', '', t.driftWarn));
      drift.appendChild(dLeft);
      body.appendChild(drift);
    }

    if (summary && summary.personalBypass) {
      body.appendChild(el('div', 'agyfc-info-note', t.switchTargetPersonalNote));
    } else if (!buckets.length) {
      body.appendChild(el('div', 'agyfc-empty-note', t.noData));
    } else {
      var orderedBuckets = prioritizeBucketsForPopover(activeModelLabel || activeModelBucketId, buckets, summary);
      for (var i = 0; i < orderedBuckets.length; i++) {
        (function (rawBucket) {
          var eff = effectiveSummaryBucket(rawBucket);
          // `U14`: `<= 1%` stays `L5` unless `0%`!
          var tier = tierForRemainingPct(eff.remainingPercent, eff.remainingPercent <= 0);
          var isFollowed = Boolean(
            (modelStatus.limitingBucket && String(eff.bucketId).toLowerCase() === String(modelStatus.limitingBucket.bucketId || '').toLowerCase()) ||
              (!modelStatus.limitingBucket && activeModelBucketId && String(eff.bucketId).toLowerCase() === activeModelBucketId.toLowerCase())
          );
          var isBinding = Boolean(summary && summary.bindingBucketId && String(summary.bindingBucketId).toLowerCase() === String(eff.bucketId).toLowerCase());
          var burnInfo = summary && summary.burnRateByBucket && summary.burnRateByBucket[eff.bucketId];

          var card = el('div', isFollowed ? 'agyfc-bucket-card is-followed' : 'agyfc-bucket-card');
          var bHead = el('div', 'agyfc-bucket-head');
          var bTitleWrap = el('div', 'agyfc-bucket-title-wrap');
          var nameEl = el('span', 'agyfc-bucket-name', formatBucketTitle(eff.bucketId, 'full'));
          nameEl.title = formatBucketTitle(eff.bucketId, 'full') + personalCaption(rawBucket);
          bTitleWrap.appendChild(nameEl);
          if (isFollowed) bTitleWrap.appendChild(el('span', 'agyfc-tag-sm agyfc-tag-teal', t.currentModelTag));
          if (isBinding) bTitleWrap.appendChild(el('span', 'agyfc-tag-sm agyfc-tag-warn', t.bindingTag));
          bHead.appendChild(bTitleWrap);

          var bRight = el('div', 'agyfc-bucket-right');
          var bTier = el('span', 'agyfc-tag-sm', tier.id + ' ' + (state.locale === 'en' ? tier.en : tier.zh));
          bTier.style.color = tier.ink;
          bTier.style.borderColor = tier.color;
          if (!eff.estimatedReset) bRight.appendChild(bTier);

          // `U29`: Bucket reset reminder bell on non-full active buckets
          if (!eff.estimatedReset && eff.remainingPercent < 100 && eff.resetAtMs && eff.resetAtMs > Date.now()) {
            var armed = hasReminderArmed('bucket_reset', eff.bucketId);
            var bellBtn = el('button', 'agyfc-icon-btn');
            bellBtn.type = 'button';
            bellBtn.setAttribute('aria-pressed', armed ? 'true' : 'false');
            bellBtn.setAttribute('aria-label', armed ? t.remindResetOn : t.remindReset);
            bellBtn.title = armed ? t.remindResetOn : t.remindReset;
            bellBtn.appendChild(iconBell(armed, 13));
            bellBtn.addEventListener('click', function (ev) {
              ev.stopPropagation();
              sendToHost({
                action: 'set_reminder',
                kind: 'bucket_reset',
                bucketId: eff.bucketId,
                targetAtMs: eff.resetAtMs,
                toggle: true,
              });
            });
            bRight.appendChild(bellBtn);
          }

          bHead.appendChild(bRight);
          card.appendChild(bHead);

          if (!eff.estimatedReset) card.appendChild(makeTickBar(eff.remainingPercent, tier.color, 16));

          var bFoot = el('div', 'agyfc-bucket-foot');
          var usage = el('span', 'agyfc-bucket-usage');
          var remSpan = el(
            'span',
            '',
            state.locale === 'en'
              ? (eff.estimatedReset ? t.pendingQuota : eff.remainingPercent + '% left')
              : (eff.estimatedReset ? t.pendingQuota : '余 ' + eff.remainingPercent + '%')
          );
          remSpan.style.color = tier.ink;
          var usedExtra =
            burnInfo && typeof burnInfo.minutesToExhaust === 'number' && burnInfo.minutesToExhaust > 0 && burnInfo.willExhaustBeforeReset
              ? ' · ' + t.etaFmt(burnInfo.minutesToExhaust)
              : '';
          var usedSpan = el(
            'span',
            'agyfc-bucket-used-muted',
            (state.locale === 'en' ? ' / ' + eff.usedPercent + '% used' : ' / 用 ' + eff.usedPercent + '%') + usedExtra
          );
          usage.appendChild(remSpan);
          if (!eff.estimatedReset) usage.appendChild(usedSpan);

          var resetInfo = formatDualReset(eff.resetAtMs, eff.estimatedReset);
          var resetEl = el('span', 'agyfc-bucket-reset', resetInfo.full);
          resetEl.title = resetInfo.full;
          bFoot.appendChild(usage);
          bFoot.appendChild(resetEl);
          card.appendChild(bFoot);
          if (rawBucket.poolRemainingPercent != null) {
            card.appendChild(el('div', 'agyfc-bucket-used-muted', personalCaption(rawBucket).slice(3)));
          }
          body.appendChild(card);
        })(orderedBuckets[i]);
      }
    }

    // `U16`: Honest `Powertools 共存精简` switch + direct `显示本地上下文与速率` switch!
    var localStatsOn = state.settings.composerLocalStatsEnabled !== false;
    var lsRow = el('div', 'agyfc-switch-row');
    var lsText = el('div', 'agyfc-switch-text');
    lsText.appendChild(el('span', 'agyfc-switch-label', t.localStatsToggleLabel));
    lsText.appendChild(el('span', 'agyfc-switch-hint', t.localStatsToggleHint));
    var lsBtn = el('button', 'agyfc-switch');
    lsBtn.type = 'button';
    lsBtn.setAttribute('role', 'switch');
    lsBtn.setAttribute('aria-checked', localStatsOn ? 'true' : 'false');
    lsBtn.setAttribute('aria-label', t.localStatsToggleLabel);
    lsRow.addEventListener('click', function (ev) {
      ev.stopPropagation();
      var next = state.settings.composerLocalStatsEnabled === false;
      state.settings.composerLocalStatsEnabled = next;
      sendToHost({ action: 'set_settings', composerLocalStatsEnabled: next });
      syncDom();
      rerenderActivePopover(true);
    });
    lsRow.appendChild(lsText);
    lsRow.appendChild(lsBtn);
    body.appendChild(lsRow);

    var coexistOn = state.settings.composerCoexistCompact !== false;
    var swRow = el('div', activeCardOtherPluginPresent ? 'agyfc-switch-row' : 'agyfc-switch-row is-disabled');
    var swText = el('div', 'agyfc-switch-text');
    swText.appendChild(el('span', 'agyfc-switch-label', t.coexistToggleLabel));
    swText.appendChild(
      el('span', 'agyfc-switch-hint', activeCardOtherPluginPresent ? t.coexistToggleHintActive : t.coexistToggleHintStandby)
    );
    var swBtn = el('button', 'agyfc-switch');
    swBtn.type = 'button';
    swBtn.disabled = !activeCardOtherPluginPresent;
    swBtn.setAttribute('role', 'switch');
    swBtn.setAttribute('aria-checked', coexistOn ? 'true' : 'false');
    swBtn.setAttribute('aria-label', t.coexistToggleLabel);
    if (activeCardOtherPluginPresent) {
      swRow.addEventListener('click', function (ev) {
        ev.stopPropagation();
        var next = state.settings.composerCoexistCompact === false;
        state.settings.composerCoexistCompact = next;
        sendToHost({ action: 'set_settings', composerCoexistCompact: next });
        syncDom();
        rerenderActivePopover(true);
      });
    }
    swRow.appendChild(swText);
    swRow.appendChild(swBtn);
    body.appendChild(swRow);

    // Quick E2EE temporary override request with `10%/15%/20%/35%` selector (`U33`)
    if (summary && summary.mode === 'authorized_family') {
      var grantBox = el('div', 'agyfc-grant-box');
      var optionIds = ['gemini-5h', 'gemini-weekly', '3p-5h', '3p-weekly'];
      for (var bi = 0; bi < buckets.length; bi++) {
        var bid = String(buckets[bi].bucketId || '');
        if (bid && !isFlowBucket(bid) && optionIds.indexOf(bid) === -1) optionIds.push(bid);
      }
      var defaultBucket =
        (draftGrantBucket && optionIds.indexOf(draftGrantBucket) !== -1 && draftGrantBucket) ||
        (activeModelBucketId && optionIds.indexOf(activeModelBucketId) !== -1 && activeModelBucketId) ||
        (summary.primaryBucketId && optionIds.indexOf(summary.primaryBucketId) !== -1 && summary.primaryBucketId) ||
        '3p-5h';

      var targetBucketObj = findBucketById(buckets, defaultBucket);
      var targetResetHint = targetBucketObj
        ? formatDualReset(targetBucketObj.resetAtMs, targetBucketObj.likelyReset).compact
        : '';

      var gTitleRow = el('div', 'agyfc-field-label');
      gTitleRow.appendChild(el('span', '', t.reqGrantTitle));
      if (targetResetHint) gTitleRow.appendChild(el('span', 'agyfc-pop-sub', targetResetHint));
      grantBox.appendChild(gTitleRow);

      var bucketSelect = el('select', 'agyfc-select');
      bucketSelect.setAttribute('aria-label', t.reqGrantBucketLabel);
      for (var oi = 0; oi < optionIds.length; oi++) {
        var opt = document.createElement('option');
        opt.value = optionIds[oi];
        opt.textContent = formatBucketTitle(optionIds[oi], 'full');
        if (optionIds[oi] === defaultBucket) opt.selected = true;
        bucketSelect.appendChild(opt);
      }
      bucketSelect.addEventListener('change', function () {
        draftGrantBucket = bucketSelect.value;
        rerenderActivePopover(true);
      });
      grantBox.appendChild(bucketSelect);

      // Extra % selector (`10% / 15% / 20% / 35%`)
      var pctSeg = el('div', 'agyfc-pct-seg');
      for (var xi = 0; xi < GRANT_EXTRA_OPTIONS.length; xi++) {
        (function (val) {
          var pBtn = el('button', draftGrantExtraPct === val ? 'agyfc-pct-seg-btn is-active' : 'agyfc-pct-seg-btn', '+' + val + '%');
          pBtn.type = 'button';
          pBtn.addEventListener('click', function () {
            draftGrantExtraPct = val;
            rerenderActivePopover(true);
          });
          pctSeg.appendChild(pBtn);
        })(GRANT_EXTRA_OPTIONS[xi]);
      }
      grantBox.appendChild(pctSeg);

      var reasonInput = el('input', 'agyfc-input');
      reasonInput.type = 'text';
      reasonInput.maxLength = 160;
      reasonInput.setAttribute('data-agyfc-grant-reason', '1');
      reasonInput.placeholder = t.reqGrantPlaceholder;
      reasonInput.value = draftGrantReason;
      reasonInput.addEventListener('input', function () {
        draftGrantReason = reasonInput.value;
      });
      grantBox.appendChild(reasonInput);

      var reqBtn = el('button', 'agyfc-btn agyfc-btn-primary', t.reqGrantBtnFmt(draftGrantExtraPct));
      reqBtn.type = 'button';
      reqBtn.addEventListener('click', function () {
        sendToHost({
          action: 'request_grant',
          bucketId: bucketSelect.value || defaultBucket,
          extraPpm: draftGrantExtraPct * 10000,
          reason: reasonInput.value.trim(),
        });
        draftGrantReason = '';
        draftGrantBucket = '';
        closePopover();
      });
      grantBox.appendChild(reqBtn);
      body.appendChild(grantBox);
    } else if (!summary || summary.mode === 'local_only') {
      // Clear clickable Local-Only enrollment guidance inside popover when unenrolled
      var enrollBanner = el('div', 'agyfc-enroll-banner');
      var enrollHead = el('div', 'agyfc-enroll-head');
      enrollHead.appendChild(el('span', 'agyfc-enroll-title', t.localOnlyEnrollTitle));
      var enrollToggleBtn = el(
        'button',
        'agyfc-btn agyfc-btn-primary agyfc-btn-sm',
        localEnrollGuideOpen ? t.localOnlyEnrollHideBtn : t.localOnlyEnrollBtn
      );
      enrollToggleBtn.type = 'button';
      enrollToggleBtn.setAttribute('aria-expanded', localEnrollGuideOpen ? 'true' : 'false');
      enrollToggleBtn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        localEnrollGuideOpen = !localEnrollGuideOpen;
        rerenderActivePopover(true);
      });
      enrollHead.appendChild(enrollToggleBtn);
      enrollBanner.appendChild(enrollHead);
      enrollBanner.appendChild(el('div', 'agyfc-enroll-desc', t.localOnlyEnrollDesc));
      if (localEnrollGuideOpen) {
        enrollBanner.appendChild(el('div', 'agyfc-enroll-steps', t.localOnlyEnrollSteps));
        var enrollActs = el('div', 'agyfc-enroll-actions');
        var copyJoinBtn = el('button', 'agyfc-btn agyfc-btn-sm', t.localOnlyEnrollCopyBtn);
        copyJoinBtn.type = 'button';
        copyJoinBtn.addEventListener('click', function (ev) {
          ev.stopPropagation();
          copyTextSafe('agy-family-control join "agy-join://v1/..."').then(function (ok) {
            showToast({ message: ok ? t.localOnlyEnrollCopied : t.copyCardFail, tone: ok ? 'ok' : 'warn' });
          });
        });
        enrollActs.appendChild(copyJoinBtn);
        enrollBanner.appendChild(enrollActs);
      }
      body.appendChild(enrollBanner);
    }

    pop.appendChild(body);

    var foot = el('div', 'agyfc-pop-foot');
    var footL = el('div', 'agyfc-bucket-right');
    var refreshBtn = el('button', quotaRefreshing ? 'agyfc-btn agyfc-btn-sm agyfc-is-spinning' : 'agyfc-btn agyfc-btn-sm');
    refreshBtn.type = 'button';
    refreshBtn.disabled = quotaRefreshing;
    refreshBtn.appendChild(iconRefresh(13));
    refreshBtn.appendChild(el('span', '', t.refreshBtn));
    refreshBtn.addEventListener('click', function () {
      quotaRefreshing = true;
      rerenderActivePopover(true);
      sendToHost({ action: 'refresh' });
      scheduleRefreshFallback(function () {
        quotaRefreshing = false;
        if (activePopover === 'quota') rerenderActivePopover(true);
      });
    });

    // `U28`: One-click Copy Zero-PII Status Card
    var copyBtn = el('button', 'agyfc-btn agyfc-btn-sm');
    copyBtn.type = 'button';
    copyBtn.appendChild(iconCopy(13));
    copyBtn.appendChild(el('span', '', t.copyCardBtn));
    copyBtn.addEventListener('click', function () {
      var text = buildZeroPiiStatusCardText();
      copyTextSafe(text).then(function (ok) {
        showToast({ message: ok ? t.copyCardOk : t.copyCardFail, tone: ok ? 'ok' : 'warn' });
      });
    });

    footL.appendChild(refreshBtn);
    footL.appendChild(copyBtn);

    // `U16`: Hide HUD with 5-second Undo Toast + restore path!
    var hideBtn = el('button', 'agyfc-btn agyfc-btn-ghost agyfc-btn-sm', t.hideHudBtn);
    hideBtn.type = 'button';
    hideBtn.addEventListener('click', function () {
      state.settings.composerHudEnabled = false;
      sendToHost({ action: 'set_settings', composerHudEnabled: false });
      closePopover();
      removeBySelectorEverywhere('[data-agyfc-root="hud-bar"]');
      showToast({
        message: t.hideHudUndoMsg,
        actionLabel: t.undoBtn,
        durationMs: 5000,
        onAction: function () {
          state.settings.composerHudEnabled = true;
          sendToHost({ action: 'set_settings', composerHudEnabled: true });
          syncDom();
        },
      });
    });
    foot.appendChild(footL);
    foot.appendChild(hideBtn);
    pop.appendChild(foot);
  }

  function renderContextPopover(pop) {
    var t = getCopy();
    var head = el('div', 'agyfc-pop-head');
    head.appendChild(el('span', 'agyfc-pop-title', t.ctxTitle));
    pop.appendChild(head);

    var body = el('div', 'agyfc-pop-body');
    var tel = resolveTelemetryForConversation(activeConversationId);
    var ctx = tel && tel.contextWindow;
    if (!ctx) {
      body.appendChild(el('div', 'agyfc-empty-note', waitingMessage(activeConversationId, t, false)));
      pop.appendChild(body);
      return;
    }

    var mainWell = el('div', 'agyfc-well');
    var topRow = el('div', 'agyfc-kv');
    topRow.appendChild(el('span', 'agyfc-kv-v', t.ctxUsed + ' ' + Number(ctx.usedPct || 0).toFixed(1) + '%'));
    topRow.appendChild(el('span', 'agyfc-kv-k', fmtTokens(ctx.usedTokens) + ' / ' + fmtTokens(ctx.maxTokens)));
    mainWell.appendChild(topRow);

    var segBar = el('div', 'agyfc-seg-bar');
    var cats = Array.isArray(ctx.categories) ? ctx.categories : [];
    for (var i = 0; i < cats.length; i++) {
      if (cats[i].pct > 0) {
        var part = el('div', 'agyfc-seg-part');
        part.style.width = Math.max(0.6, cats[i].pct) + '%';
        part.style.background = cats[i].colorHex || '#2DD4BF';
        segBar.appendChild(part);
      }
    }
    mainWell.appendChild(segBar);

    for (var j = 0; j < cats.length; j++) {
      var cat = cats[j];
      var row = el('div', 'agyfc-cat-row');
      var sw = el('span', 'agyfc-cat-swatch');
      sw.style.background = cat.colorHex || '#2DD4BF';
      row.appendChild(sw);
      row.appendChild(el('span', 'agyfc-cat-label', state.locale === 'en' ? (cat.labelEn || cat.key) : (cat.labelZh || cat.key)));
      row.appendChild(el('span', 'agyfc-cat-tok', fmtTokens(cat.tokens)));
      row.appendChild(el('span', 'agyfc-cat-pct', Number(cat.pct || 0).toFixed(1) + '%'));
      mainWell.appendChild(row);
    }

    var remRow = el('div', 'agyfc-cat-row');
    var remSw = el('span', 'agyfc-cat-swatch');
    remSw.style.background = '#475569';
    remRow.appendChild(remSw);
    remRow.appendChild(el('span', 'agyfc-cat-label', t.ctxRemaining));
    remRow.appendChild(el('span', 'agyfc-cat-tok', fmtTokens(ctx.remainingTokens)));
    remRow.appendChild(el('span', 'agyfc-cat-pct', Number(ctx.remainingPct || 0).toFixed(1) + '%'));
    mainWell.appendChild(remRow);
    body.appendChild(mainWell);

    var splitWell = el('div', 'agyfc-well');
    var splitBar = el('div', 'agyfc-seg-bar');
    splitBar.style.marginTop = '2px';
    var cachePart = el('div', 'agyfc-seg-part');
    cachePart.style.width = Math.max(0, Math.min(100, Number(ctx.cacheReusePct || 0))) + '%';
    cachePart.style.background = '#2DD4BF';
    var newPart = el('div', 'agyfc-seg-part');
    newPart.style.width = Math.max(0, Math.min(100, Number(ctx.newInputPct || 0))) + '%';
    newPart.style.background = '#EAB308';
    splitBar.appendChild(cachePart);
    splitBar.appendChild(newPart);
    splitWell.appendChild(splitBar);

    var cacheRow = el('div', 'agyfc-cat-row');
    var cDot = el('span', 'agyfc-dot');
    cDot.style.background = '#2DD4BF';
    cacheRow.appendChild(cDot);
    cacheRow.appendChild(el('span', 'agyfc-cat-label', t.ctxCacheReuse));
    cacheRow.appendChild(el('span', 'agyfc-cat-tok', fmtTokens(ctx.cacheReuseTokens)));
    cacheRow.appendChild(el('span', 'agyfc-cat-pct', Number(ctx.cacheReusePct || 0).toFixed(1) + '%'));
    splitWell.appendChild(cacheRow);

    var newRow = el('div', 'agyfc-cat-row');
    var nDot = el('span', 'agyfc-dot');
    nDot.style.background = '#EAB308';
    newRow.appendChild(nDot);
    newRow.appendChild(el('span', 'agyfc-cat-label', t.ctxNewInput));
    newRow.appendChild(el('span', 'agyfc-cat-tok', fmtTokens(ctx.newInputTokens)));
    newRow.appendChild(el('span', 'agyfc-cat-pct', Number(ctx.newInputPct || 0).toFixed(1) + '%'));
    splitWell.appendChild(newRow);
    body.appendChild(splitWell);

    pop.appendChild(body);
  }

  function renderStatsPopover(pop) {
    var t = getCopy();
    var head = el('div', 'agyfc-pop-head');
    head.appendChild(el('span', 'agyfc-pop-title', t.statsTitle));
    pop.appendChild(head);

    var body = el('div', 'agyfc-pop-body');
    var tel = resolveTelemetryForConversation(activeConversationId);
    if (tel && Number.isFinite(tel.updatedAtMs)) {
      var time = new Date(tel.updatedAtMs).toTimeString().slice(0, 8);
      head.appendChild(el('span', 'agyfc-meta', t.statsRead + ' ' + time));
    }
    if (!tel) {
      body.appendChild(el('div', 'agyfc-empty-note', waitingMessage(activeConversationId, t, true)));
      pop.appendChild(body);
      return;
    }

    var en = state.locale === 'en';
    var related = tel.agentStats;
    var agents = related && Array.isArray(related.agents) ? related.agents : [];
    function exact(n) { return Number(n).toLocaleString(en ? 'en-US' : 'zh-CN'); }
    if (related && !related.available) {
      statsScope = '';
      body.appendChild(el('div','agyfc-meta',en ? 'Subagent links unavailable' : '子代理关联暂不可用'));
    } else if (related && related.linked) {
      var scopes = [tel].concat(agents);
      var picker = el('select', 'agyfc-scope');
      picker.setAttribute('aria-label', en ? 'Statistics scope' : '统计范围');
      scopes.forEach(function (item, i) {
        var label = i ? (en ? 'Subagent ' : '子代理 ') + i : (en ? 'Current conversation' : '当前对话');
        var opt = el('option', '', label + ' · ' + (item.actualModel || '--') + ' · ' + fmtTokens(item.cumulativeTokens) + ' Token');
        opt.value = item.scopeKey || '';
        picker.appendChild(opt);
      });
      if (!agents.some(function (item) { return item.scopeKey === statsScope; })) statsScope = '';
      picker.value = statsScope;
      picker.addEventListener('change', function () {
        statsScope = picker.value;
        rerenderActivePopover(true);
      });
      body.appendChild(picker);
      var partial = related.missing || scopes.some(function (item) { return item.incomplete; });
      var total = scopes.reduce(function (sum, item) { return sum + item.cumulativeTokens; }, 0);
      var cost = scopes.reduce(function (sum, item) { return sum + item.costMicroUsd; }, 0);
      var caption = partial ? (en ? 'Partial total' : '已读取小计') : (en ? 'Combined' : '合计');
      var note = el('div','agyfc-meta',caption + ' · ' + (en ? 'Subagents ' : '子代理 ') + agents.length + '/' + related.linked +
        ' · ' + fmtTokens(total) + ' Token · ~$' + (cost / 1000000).toFixed(2));
      note.title = exact(total) + ' Token';
      body.appendChild(note);
      tel = agents.find(function (item) { return item.scopeKey === statsScope; }) || tel;
    } else { statsScope = ''; }
    if (tel.incomplete) body.appendChild(el('div','agyfc-meta',en ? 'Some usage records are unavailable' : '存在未确认记录，仅显示已核对数据'));

    function makeKpi(label, value, color) {
      var cell = el('div', 'agyfc-kpi-cell');
      cell.appendChild(el('span', 'agyfc-kpi-lbl', label));
      var valEl = el('span', 'agyfc-kpi-val', value);
      if (color) valEl.style.color = color;
      cell.appendChild(valEl);
      return cell;
    }

    var kpiGrid = el('div', 'agyfc-kpi-grid');
    kpiGrid.appendChild(makeKpi(t.turnsSteps, String(tel.turnsCount || 0) + ' / ' + String(tel.stepsCount || 0)));
    if (tel.generationCount === 0 && !tel.checkpointTokens) {
      body.appendChild(kpiGrid);
      body.appendChild(el('div', 'agyfc-empty-note', t.waitingOutput));
      pop.appendChild(body);
      return;
    }
    // Keep accumulated totals visible while the next output is pending.
    if (!statsScope && runningTurns.has(activeConversationId) && runningTurns.get(activeConversationId) === tel.generationCount) {
      body.appendChild(el('div', 'agyfc-empty-note', t.running));
    }
    var tokensCell = makeKpi(t.cumTokens, fmtTokens(tel.cumulativeTokens || 0));
    tokensCell.title = exact(tel.cumulativeTokens || 0) + ' Token';
    kpiGrid.appendChild(tokensCell);
    kpiGrid.appendChild(makeKpi(t.apiCost, '$' + Number(tel.apiReferenceCostUsd || 0).toFixed(2)));
    kpiGrid.appendChild(makeKpi(t.cacheHit, tel.promptTokens === 0 ? '--' : Number(tel.cacheHitPct || 0).toFixed(1) + '%', '#38BDF8'));
    body.appendChild(kpiGrid);

    var spdGrid = el('div', 'agyfc-speed-grid');
    spdGrid.appendChild(makeKpi(t.avgSpeed, tel.avgSpeedTps != null ? Number(tel.avgSpeedTps).toFixed(1) : '--'));
    spdGrid.appendChild(makeKpi(t.peakSpeed, tel.peakSpeedTps != null ? Number(tel.peakSpeedTps).toFixed(1) : '--'));
    spdGrid.appendChild(makeKpi(t.latestSpeed, tel.latestSpeedTps != null ? Number(tel.latestSpeedTps).toFixed(1) : '--', '#2DD4BF'));
    body.appendChild(spdGrid);

    var series = Array.isArray(tel.recentSeries) ? tel.recentSeries : [];
    if (series.length > 0) {
      var box = el('div', 'agyfc-well');
      var cHead = el('div', 'agyfc-chart-head');
      cHead.appendChild(el('span', '', t.recentChartTitle));
      var avgStr = tel.recentAvgSpeedTps != null ? Number(tel.recentAvgSpeedTps).toFixed(1) : '--';
      cHead.appendChild(el('span', '', t.recentAvgFmt(series.length, avgStr)));
      box.appendChild(cHead);

      var W = 290;
      var H = 74;
      var maxTps = 10;
      for (var i = 0; i < series.length; i++) {
        if (series[i].tps > maxTps) maxTps = series[i].tps;
      }
      maxTps = maxTps * 1.15;

      var speedPts = [];
      var cachePts = [];
      var denom = Math.max(1, series.length - 1);
      for (var k = 0; k < series.length; k++) {
        var x = 6 + (k / denom) * (W - 12);
        var sy = H - 8 - (Math.max(0, Number(series[k].tps) || 0) / maxTps) * (H - 16);
        var cy = H - 8 - (Math.max(0, Math.min(100, Number(series[k].cacheHitPct) || 0)) / 100) * (H - 16);
        speedPts.push([x, sy]);
        cachePts.push([x, cy]);
      }

      var svg = svgEl('svg', { width: '100%', height: H, viewBox: '0 0 ' + W + ' ' + H });
      svg.appendChild(svgEl('line', { x1: 6, y1: Math.round(H / 2), x2: W - 6, y2: Math.round(H / 2), stroke: 'currentColor', 'stroke-opacity': '0.1', 'stroke-dasharray': '3 3', 'stroke-width': 1 }));
      svg.appendChild(svgEl('line', { x1: 6, y1: H - 10, x2: W - 6, y2: H - 10, stroke: 'currentColor', 'stroke-opacity': '0.14', 'stroke-width': 1 }));
      var speedD = buildSmoothPath(speedPts);
      var areaD = speedD + ' L ' + speedPts[speedPts.length - 1][0].toFixed(1) + ' ' + (H - 4) + ' L ' + speedPts[0][0].toFixed(1) + ' ' + (H - 4) + ' Z';
      svg.appendChild(svgEl('path', { d: areaD, fill: 'rgba(45,212,191,0.16)' }));
      svg.appendChild(svgEl('path', { d: speedD, fill: 'none', stroke: '#2DD4BF', 'stroke-width': 2, 'stroke-linecap': 'round' }));
      svg.appendChild(svgEl('path', { d: buildSmoothPath(cachePts), fill: 'none', stroke: '#38BDF8', 'stroke-width': 1.7, 'stroke-linecap': 'round' }));
      var lastS = speedPts[speedPts.length - 1];
      var lastC = cachePts[cachePts.length - 1];
      svg.appendChild(svgEl('circle', { cx: lastS[0].toFixed(1), cy: lastS[1].toFixed(1), r: 3, fill: '#2DD4BF' }));
      svg.appendChild(svgEl('circle', { cx: lastC[0].toFixed(1), cy: lastC[1].toFixed(1), r: 2.8, fill: '#38BDF8' }));
      box.appendChild(svg);

      var leg = el('div', 'agyfc-chart-legend');
      var l1 = el('span', '', t.legendSpeed);
      l1.style.color = '#2DD4BF';
      var l2 = el('span', '', t.legendCache);
      l2.style.color = '#38BDF8';
      leg.appendChild(l1);
      leg.appendChild(l2);
      box.appendChild(leg);

      var foot = el('div', 'agyfc-chart-foot');
      var ttftStr = tel.latestTtftMs != null ? t.secFmt(tel.latestTtftMs / 1000) : '--';
      foot.appendChild(el('span', '', t.outputLbl + ' ' + (tel.latestOutputTokens == null ? '--' : fmtTokens(tel.latestOutputTokens)) + (en ? ' · Last TTFT ' : ' · 最近 TTFT ') + ttftStr));
      // `U33`: Show "流式" badge ONLY when genuinely streaming!
      var lastPoint = series[series.length - 1];
      if (tel.latestOutputTokens != null && lastPoint && lastPoint.streaming === true) {
        foot.appendChild(el('span', 'agyfc-stream-tag', t.streaming));
      }
      box.appendChild(foot);
      body.appendChild(box);
    }

    var metaWell = el('div', 'agyfc-well');
    function addKv(k, v) {
      var row = el('div', 'agyfc-kv');
      row.appendChild(el('span', 'agyfc-kv-k', k));
      row.appendChild(el('span', 'agyfc-kv-v', v));
      metaWell.appendChild(row);
    }
    addKv(t.actualModel, tel.actualModel || '--');
    addKv(t.modelTime, tel.modelTimeMs > 0 ? fmtDuration(tel.modelTimeMs, t) : '--');
    var coverage = tel.toolCount ? ' (' + tel.timedToolCount + '/' + tel.toolCount + ')' : '';
    addKv(t.toolTime + coverage, tel.toolTimeMs != null ? fmtDuration(tel.toolTimeMs, t) : '--');
    addKv(t.ttft, tel.firstTokenLatencyMs != null ? t.secFmt(tel.firstTokenLatencyMs / 1000) : '--');
    if (tel.peakStreamMs) addKv(en ? 'Peak sample duration' : '峰值样本时长', exact(tel.peakStreamMs) + ' ms');
    if (tel.promptTokens != null) {
      addKv(en ? 'New input / Cache read' : '新输入 / 缓存读取', exact(tel.promptTokens - tel.cacheReadTokens) + ' / ' + exact(tel.cacheReadTokens));
      addKv(en ? 'Output incl. reasoning' : '输出（含推理）', exact(tel.outputTokens));
      if (tel.checkpointTokens) addKv(en ? 'Including checkpoints' : '其中压缩用量', exact(tel.checkpointTokens));
    }
    body.appendChild(metaWell);

    pop.appendChild(body);
  }

  function selectAccountCardSlots(profile) {
    var map = Object.create(null);
    var raw = Array.isArray(profile.buckets) ? profile.buckets : [];
    for (var i = 0; i < raw.length; i++) {
      var eff = effectiveProfileSlot(raw[i], profile.isActive, profile.syncedAtMs);
      if (!eff || isFlowBucket(eff.bucketId)) continue;
      map[eff.bucketId.toLowerCase()] = eff;
    }
    var desired = acctGeminiOnly
      ? ['gemini-5h', 'gemini-weekly']
      : acctWinMode === 'weekly'
        ? ['gemini-weekly', '3p-weekly']
        : ['gemini-5h', '3p-5h'];

    var slots = [];
    for (var j = 0; j < desired.length; j++) {
      if (map[desired[j]]) slots.push(map[desired[j]]);
    }
    var argonKey = acctGeminiOnly ? '' : acctWinMode === 'weekly' ? 'argon-weekly' : 'argon-5h';
    if (argonKey && map[argonKey]) slots.push(map[argonKey]);
    return slots;
  }

  function renderAccountPopover(pop) {
    var t = getCopy();
    pop.classList.add('agyfc-acct-pop');

    var head = el('div', 'agyfc-acct-pop-head');
    var headL = el('div', 'agyfc-acct-head-l');

    var seg = el('div', 'agyfc-seg-ctrl');
    seg.setAttribute('role', 'group');
    var btn5h = el('button', !acctGeminiOnly && acctWinMode === '5h' ? 'agyfc-seg-btn is-active' : 'agyfc-seg-btn', t.acctWin5h);
    btn5h.type = 'button';
    btn5h.setAttribute('aria-pressed', !acctGeminiOnly && acctWinMode === '5h' ? 'true' : 'false');
    btn5h.addEventListener('click', function () {
      acctGeminiOnly = false;
      acctWinMode = '5h';
      rerenderActivePopover(true);
    });
    var btnW = el('button', !acctGeminiOnly && acctWinMode === 'weekly' ? 'agyfc-seg-btn is-active' : 'agyfc-seg-btn', t.acctWinWeekly);
    btnW.type = 'button';
    btnW.setAttribute('aria-pressed', !acctGeminiOnly && acctWinMode === 'weekly' ? 'true' : 'false');
    btnW.addEventListener('click', function () {
      acctGeminiOnly = false;
      acctWinMode = 'weekly';
      rerenderActivePopover(true);
    });
    seg.appendChild(btn5h);
    seg.appendChild(btnW);
    headL.appendChild(seg);

    var gemBtn = el('button', 'agyfc-icon-btn');
    gemBtn.type = 'button';
    gemBtn.setAttribute('aria-pressed', acctGeminiOnly ? 'true' : 'false');
    gemBtn.setAttribute('aria-label', t.acctGeminiOnlyTip);
    gemBtn.title = t.acctGeminiOnlyTip;
    gemBtn.appendChild(iconSparkle(14));
    gemBtn.addEventListener('click', function () {
      acctGeminiOnly = !acctGeminiOnly;
      rerenderActivePopover(true);
    });
    headL.appendChild(gemBtn);

    // `U27`: Persist privacy blur to config.json!
    var privBtn = el('button', 'agyfc-icon-btn');
    privBtn.type = 'button';
    privBtn.setAttribute('aria-pressed', acctPrivacyMode ? 'true' : 'false');
    privBtn.setAttribute('aria-label', acctPrivacyMode ? t.acctPrivacyTipOn : t.acctPrivacyTipOff);
    privBtn.title = acctPrivacyMode ? t.acctPrivacyTipOn : t.acctPrivacyTipOff;
    privBtn.appendChild(iconEye(acctPrivacyMode, 14));
    privBtn.addEventListener('click', function () {
      acctPrivacyMode = !acctPrivacyMode;
      state.settings.privacyBlurEnabled = acctPrivacyMode;
      sendToHost({ action: 'set_settings', privacyBlurEnabled: acctPrivacyMode });
      syncSidebarAccountSwitcher();
      rerenderActivePopover(true);
    });
    headL.appendChild(privBtn);

    if (acctGeminiOnly) {
      headL.appendChild(el('span', 'agyfc-tag-sm agyfc-tag-teal', t.acctDualTag));
    }

    var refBtn = el('button', acctRefreshing ? 'agyfc-icon-btn agyfc-is-spinning' : 'agyfc-icon-btn');
    refBtn.type = 'button';
    refBtn.disabled = acctRefreshing;
    refBtn.setAttribute('aria-label', t.acctRefreshTip);
    refBtn.title = t.acctRefreshTip;
    refBtn.appendChild(iconRefresh(14));
    refBtn.addEventListener('click', function () {
      acctRefreshing = true;
      rerenderActivePopover(true);
      sendToHost({ action: 'refresh' });
      scheduleRefreshFallback(function () {
        acctRefreshing = false;
        if (activePopover === 'account') rerenderActivePopover(true);
      });
    });

    head.appendChild(headL);
    head.appendChild(refBtn);
    pop.appendChild(head);

    var listEl = el('div', 'agyfc-acct-list');
    var profiles = resolveAccountProfilesList();

    for (var i = 0; i < profiles.length; i++) {
      (function (profile) {
        var card = el('div', profile.isActive ? 'agyfc-acct-card is-active' : 'agyfc-acct-card');
        card.setAttribute('role', 'button');
        card.setAttribute('tabindex', '0');

        var activateCard = function () {
          if (editingAliasKey && editingAliasKey === profile.profileKey) return;
          closePopover();
          if (profile.isActive) {
            if (profile.needsRelogin) {
              openModal({ kind: 'add-account', alias: profile.alias || '' });
            } else {
              triggerOfficialAccountMenu(t);
            }
            return;
          }
          if (profile.synthetic || !profile.profileKey) {
            triggerOfficialAccountMenu(t);
            return;
          }
          openModal({ kind: 'switch', profile: profile });
        };

        card.addEventListener('click', activateCard);
        card.addEventListener('keydown', function (ev) {
          if (ev.key === 'Enter' || ev.key === ' ') {
            if (isEditingInside(card)) return;
            ev.preventDefault();
            activateCard();
          }
        });

        var shownName = acctPrivacyMode ? maskName(profile.displayName) : profile.displayName;
        var shownEmail = profile.email ? (acctPrivacyMode ? maskEmail(profile.email) : profile.email) : '';
        var planLabel = formatPlanLabel(profile.planTier);
        var modeBadge = modeBadgeInfo(profile);
        var relSync = formatRelativeSync(profile.syncedAtMs);
        if (relSync.text && profile.isActive) relSync.text = (state.locale === 'en' ? 'Sample · ' : '采样 · ') + relSync.text;

        var top = el('div', 'agyfc-acct-top');
        var idWrap = el('div', 'agyfc-acct-id');
        var av = makeAvatarEl(profile, profile.isActive ? 'agyfc-avatar is-active' : 'agyfc-avatar');
        idWrap.appendChild(av);

        var meta = el('div', 'agyfc-acct-meta');
        var nameRow = el('div', 'agyfc-acct-name-row');
        nameRow.appendChild(el('span', 'agyfc-acct-name', shownName));
        if (planLabel) nameRow.appendChild(el('span', 'agyfc-tag-sm', planLabel));
        if (profile.alias) nameRow.appendChild(el('span', 'agyfc-tag-sm', profile.alias));
        var modeTagEl = el('span', modeBadge.cls, profile.isActive ? modeBadge.text : t.acctCachedMode + ' · ' + modeBadge.text);
        if (!profile.isActive) modeTagEl.title = t.switchCachedNote;
        else if (modeBadge.kind === 'personal') modeTagEl.title = t.acctPersonalZeroEgress;
        nameRow.appendChild(modeTagEl);
        meta.appendChild(nameRow);

        if (shownEmail || relSync.text) {
          var mailRow = el('div', 'agyfc-acct-mail-row');
          mailRow.appendChild(el('span', 'agyfc-acct-mail', shownEmail || ''));
          if (relSync.text) {
            mailRow.appendChild(el('span', relSync.stale ? 'agyfc-acct-sync agyfc-stale' : 'agyfc-acct-sync', relSync.text));
          }
          meta.appendChild(mailRow);
        }
        idWrap.appendChild(meta);
        top.appendChild(idWrap);

        var statusWrap = el('div', 'agyfc-acct-status');
        // `U33` & `U34`: Allow editing BOTH active and inactive account aliases with >=28px target!
        if (!profile.synthetic && profile.profileKey) {
          var editBtn = el('button', 'agyfc-icon-btn');
          editBtn.type = 'button';
          editBtn.setAttribute('aria-label', t.acctEditAliasTip);
          editBtn.title = t.acctEditAliasTip;
          editBtn.appendChild(iconEdit(13));
          editBtn.addEventListener('click', function (ev) {
            ev.stopPropagation();
            editingAliasKey = editingAliasKey === profile.profileKey ? null : profile.profileKey;
            rerenderActivePopover(true);
          });
          statusWrap.appendChild(editBtn);
        }
        if (profile.needsRelogin) {
          statusWrap.appendChild(el('span', 'agyfc-tag-sm agyfc-tag-warn', t.acctNeedsRelogin));
        } else if (profile.isActive) {
          statusWrap.appendChild(iconCheckCircle(15));
        }
        top.appendChild(statusWrap);
        card.appendChild(top);

        // Inline local alias editor for ANY saved account (active or inactive!)
        if (!profile.synthetic && editingAliasKey === profile.profileKey) {
          var editor = el('div', 'agyfc-alias-editor');
          editor.addEventListener('click', function (ev) { ev.stopPropagation(); });
          var inp = el('input', 'agyfc-input');
          inp.type = 'text';
          inp.maxLength = 32;
          inp.value = profile.alias || '';
          inp.placeholder = t.acctAliasPlaceholder;
          var saveFn = function () {
            var nextAlias = inp.value.trim().slice(0, 32);
            editingAliasKey = null;
            sendToHost({ action: 'set_account_alias', profileKey: profile.profileKey, alias: nextAlias });
            if (state.accountProfiles && Array.isArray(state.accountProfiles.profiles)) {
              for (var pi = 0; pi < state.accountProfiles.profiles.length; pi++) {
                if (String(state.accountProfiles.profiles[pi].profileKey || '').toLowerCase() === profile.profileKey) {
                  state.accountProfiles.profiles[pi].alias = nextAlias;
                }
              }
            }
            syncSidebarAccountSwitcher();
            rerenderActivePopover(true);
          };
          inp.addEventListener('keydown', function (ev) {
            if (ev.key === 'Enter') {
              ev.preventDefault();
              saveFn();
            } else if (ev.key === 'Escape') {
              ev.preventDefault();
              ev.stopPropagation();
              editingAliasKey = null;
              rerenderActivePopover(true);
            }
          });
          var saveBtn = el('button', 'agyfc-btn agyfc-btn-primary agyfc-btn-sm', t.acctAliasSave);
          saveBtn.type = 'button';
          saveBtn.addEventListener('click', saveFn);
          var cancelBtn = el('button', 'agyfc-btn agyfc-btn-ghost agyfc-btn-sm', t.acctAliasCancel);
          cancelBtn.type = 'button';
          cancelBtn.addEventListener('click', function () {
            editingAliasKey = null;
            rerenderActivePopover(true);
          });
          editor.appendChild(inp);
          editor.appendChild(saveBtn);
          editor.appendChild(cancelBtn);
          card.appendChild(editor);
          setTimeout(function () {
            try { inp.focus(); inp.select(); } catch (_) {}
          }, 0);
        }

        // Compact 2-column side-by-side mini quota grid (zero bulky filler notes so 4+ accounts stay visible!)
        var grid = el('div', 'agyfc-acct-grid');
        var slots = selectAccountCardSlots(profile);
        if (slots.length > 0) {
          for (var si = 0; si < slots.length; si++) {
            var sl = slots[si];
            var tier = tierForRemainingPct(sl.pct, sl.pct <= 0);
            var cell = el('div', slots.length === 1 ? 'agyfc-acct-slot is-full' : 'agyfc-acct-slot');
            var sHead = el('div', 'agyfc-acct-slot-head');
            sHead.appendChild(el('span', 'agyfc-acct-slot-lbl', formatBucketTitle(sl.bucketId, 'short')));
            var pctLabel = sl.estimatedReset ? '—' : (sl.approxResetFull ? '≈' : '') + sl.pct + '%';
            var pctEl = el('span', 'agyfc-acct-slot-pct', pctLabel);
            pctEl.style.color = tier.ink;
            sHead.appendChild(pctEl);

            var track = el('div', 'agyfc-mini-track');
            var fill = el('div', 'agyfc-mini-fill');
            fill.style.width = sl.pct + '%';
            fill.style.background = tier.color;
            track.appendChild(fill);

            var hasFutureReset = typeof sl.resetAtMs === 'number' && sl.resetAtMs > Date.now();
            var rInfo = formatDualReset(hasFutureReset ? sl.resetAtMs : null, sl.estimatedReset);
            if (sl.estimatedReset) rInfo.full = rInfo.compact = t.pendingQuota;
            else if (sl.approxResetFull) rInfo.full = rInfo.compact = t.likelyReset;
            var rLine = el('div', 'agyfc-acct-slot-reset');
            rLine.title = rInfo.full;
            rLine.appendChild(iconClock(11));
            rLine.appendChild(el('span', '', rInfo.compact));

            cell.appendChild(sHead);
            if (!sl.estimatedReset) cell.appendChild(track);
            if (profile.isActive || hasFutureReset || sl.estimatedReset) {
              cell.appendChild(rLine);
            }
            var current = profile.isActive && findBucketById(getSummaryBuckets(), sl.bucketId);
            if (current && !sl.estimatedReset && current.personalRemainingPercent != null) {
              cell.appendChild(el('div', 'agyfc-acct-slot-reset', (state.locale === 'en' ? 'My share left ' : '本人份额剩余 ') + current.personalRemainingPercent + '%'));
            }
            grid.appendChild(cell);
          }
        } else {
          grid.appendChild(el('div', 'agyfc-acct-personal-note', t.acctNoBuckets));
        }
        card.appendChild(grid);
        listEl.appendChild(card);
      })(profiles[i]);
    }

    pop.appendChild(listEl);

    var foot = el('div', 'agyfc-acct-foot');
    var addAcctBtn = el('button', 'agyfc-acct-foot-btn');
    addAcctBtn.type = 'button';
    addAcctBtn.appendChild(iconUserPlus(14));
    addAcctBtn.appendChild(el('span', '', '+ ' + t.acctFootAdd));
    addAcctBtn.addEventListener('click', function () {
      closePopover();
      openModal({ kind: 'add-account', alias: '' });
    });

    var openMenuFootBtn = el('button', 'agyfc-acct-foot-btn');
    openMenuFootBtn.type = 'button';
    openMenuFootBtn.appendChild(iconShieldCheck(14));
    openMenuFootBtn.appendChild(el('span', '', t.acctFootOpenMenu));
    openMenuFootBtn.addEventListener('click', function () {
      closePopover();
      triggerOfficialAccountMenu(t);
    });

    var guideBtn = el('button', 'agyfc-acct-foot-btn');
    guideBtn.type = 'button';
    guideBtn.appendChild(iconEdit(14));
    guideBtn.appendChild(el('span', '', t.acctFootGuide));
    guideBtn.addEventListener('click', function () {
      closePopover();
      openModal({ kind: 'add-guide' });
    });

    var hideBtn = el('button', 'agyfc-acct-foot-btn');
    hideBtn.type = 'button';
    hideBtn.appendChild(iconEyeHide(14));
    hideBtn.appendChild(el('span', '', t.acctFootHide));
    hideBtn.addEventListener('click', function () {
      state.settings.sidebarAccountSwitcherEnabled = false;
      sendToHost({ action: 'set_settings', sidebarAccountSwitcherEnabled: false });
      closePopover();
      removeBySelectorEverywhere('[data-agyfc-root="acct-trigger-wrap"]');
      showToast({
        message: t.hideSwitcherUndoMsg,
        actionLabel: t.undoBtn,
        durationMs: 5000,
        onAction: function () {
          state.settings.sidebarAccountSwitcherEnabled = true;
          sendToHost({ action: 'set_settings', sidebarAccountSwitcherEnabled: true });
          syncDom();
        },
      });
    });

    foot.appendChild(addAcctBtn);
    foot.appendChild(guideBtn);
    foot.appendChild(openMenuFootBtn);
    foot.appendChild(hideBtn);
    pop.appendChild(foot);
  }

  // `U06`: Compact popover data signature so streaming never destroys clicks or scroll positions!
  function computePopoverSignature(kind) {
    if (kind === 'quota') {
      var s = state.summary || {};
      var bSig = getSummaryBuckets()
        .map(function (b) {
          return (
            b.bucketId +
            ':' +
            b.remainingPercent +
            ':' +
            (b.personalRemainingPercent != null ? b.personalRemainingPercent : '') +
            ':' +
            (b.personalCapPercent != null ? b.personalCapPercent : '') +
            ':' +
            (b.limitStatus || '') +
            ':' +
            (b.deferredPersonalLock ? 1 : 0) +
            ':' +
            (b.resetAtMs || 0)
          );
        })
        .join(',');
      var gSig = getAllPendingGrants()
        .map(function (g) { return g.grantId + ':' + g.approveCount + ':' + g.rejectCount + ':' + (g.myVote || ''); })
        .join(',');
      var rSig = (state.reminders || []).map(function (r) { return r.id; }).join(',');
      return [
        hostTheme,
        state.locale,
        s.mode,
        s.activeAccountBlindId || '',
        s.zeroCreditBurnLocked ? 1 : 0,
        s.creditHardLockActive ? 1 : 0,
        s.peerLeaseCount || 0,
        s.bindingBucketId || '',
        Math.floor(((s.quotaUpdatedAtMs || 0)) / 30000),
        state.settings.composerLocalStatsEnabled ? 1 : 0,
        state.settings.composerCoexistCompact ? 1 : 0,
        activeCardOtherPluginPresent ? 1 : 0,
        quotaRefreshing ? 1 : 0,
        selfBoosting ? 1 : 0,
        activeModelLabel,
        (s.lastSelfBoostReceipt && s.lastSelfBoostReceipt.grantId) || '',
        s.geminiFallbackHint
          ? (s.geminiFallbackHint.recommended ? '1' : '0') +
            (s.geminiFallbackHint.needsRefresh ? '1' : '0') +
            (s.geminiFallbackHint.targetFresh === false ? '0' : '1')
          : '',
        draftGrantBucket,
        draftGrantExtraPct,
        bSig,
        gSig,
        rSig,
      ].join('|');
    }
    if (kind === 'context' || kind === 'stats') {
      var tel = resolveTelemetryForConversation(activeConversationId);
      return [
        hostTheme,
        state.locale,
        activeConversationId,
        runningTurns.has(activeConversationId),
        statsScope,
        tel ? JSON.stringify(tel) : 'null',
      ].join('|');
    }
    if (kind === 'account') {
      var profs = resolveAccountProfilesList();
      var pSig = profs
        .map(function (p) {
          return JSON.stringify([
            p.profileKey,
            p.isActive,
            p.alias,
            p.planTier,
            p.mode,
            p.needsRelogin,
            p.hasCredential,
            p.avatarDataUrl ? p.avatarDataUrl.length : 0,
            p.syncedAtMs,
            p.buckets.map(function (b) { return effectiveProfileSlot(b, p.isActive, p.syncedAtMs); }),
          ]);
        })
        .join(',');
      return [
        hostTheme,
        state.locale,
        acctWinMode,
        acctGeminiOnly ? 1 : 0,
        acctPrivacyMode ? 1 : 0,
        acctRefreshing ? 1 : 0,
        editingAliasKey || '',
        pSig,
      ].join('|');
    }
    return '';
  }

  function populatePopover(pop, kind) {
    // Preserve scrollTop across legitimate data redraws (`U06`)
    var scroller = pop.querySelector('.agyfc-pop-body, .agyfc-acct-list');
    var prevScrollTop = scroller ? scroller.scrollTop : 0;

    pop.className = 'agyfc-popover';
    applyThemeAttr(pop);
    pop.replaceChildren();
    if (kind === 'quota') renderQuotaPopover(pop);
    else if (kind === 'context') renderContextPopover(pop);
    else if (kind === 'stats') renderStatsPopover(pop);
    else if (kind === 'account') renderAccountPopover(pop);

    pop.setAttribute('data-agyfc-pop-sig', computePopoverSignature(kind));

    if (prevScrollTop > 0) {
      var nextScroller = pop.querySelector('.agyfc-pop-body, .agyfc-acct-list');
      if (nextScroller) nextScroller.scrollTop = prevScrollTop;
    }
  }

  function rerenderActivePopover(force) {
    if (!activePopover) return;
    var existingPop = document.querySelector('[data-agyfc-root="popover"]');
    if (!existingPop) return;
    if (!force) {
      var nextSig = computePopoverSignature(activePopover);
      if (existingPop.getAttribute('data-agyfc-pop-sig') === nextSig) {
        return;
      }
    }
    populatePopover(existingPop, activePopover);
    positionPopover(existingPop, activeAnchorEl, activePopover);
  }

  function openOrTogglePopover(kind, anchorEl, triggerKey, meta) {
    if (activePopover === kind && activeTriggerKey === triggerKey) {
      closePopover();
      return;
    }
    closePopover();
    activePopover = kind;
    activeAnchorEl = anchorEl;
    activeTriggerKey = triggerKey || kind;
    if (meta) {
      activeConversationId = meta.conversationId || '';
      activeModelBucketId = meta.modelBucketId || '';
      activeModelLabel = meta.modelLabel || '';
      activeCardOtherPluginPresent = Boolean(meta.otherPluginPresent);
    }
    if ((kind === 'stats' || kind === 'context') && state.settings.composerLocalStatsEnabled !== false) {
      // A user opening the card should not have to wait for the next hook.
      scheduleSync();
    }
    if (kind === 'quota') {
      draftGrantBucket = activeModelBucketId || '';
    }

    var pop = el('div', 'agyfc-popover');
    pop.setAttribute(EXT_ATTR, EXT_VAL);
    pop.setAttribute(ROOT_ATTR, 'popover');
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('translate', 'no');
    populatePopover(pop, kind);
    document.body.appendChild(pop);
    positionPopover(pop, anchorEl, kind);
    updateExpandedAttrs();
  }

  function restorePreviousFocus() {
    if (previousFocusEl && previousFocusEl.isConnected && typeof previousFocusEl.focus === 'function') {
      try { previousFocusEl.focus(); } catch (_) {}
    }
    previousFocusEl = null;
  }

  function closeModal() {
    activeModal = null;
    pendingRemoveConfirmKey = null;
    acctSwitchingKey = '';
    var old = document.querySelector('[data-agyfc-root="action-modal"]');
    if (old && old.parentNode) old.parentNode.removeChild(old);
    restorePreviousFocus();
  }

  function openModal(spec) {
    previousFocusEl = document.activeElement;
    closeModal();
    activeModal = spec;
    renderActionModal();
  }

  function findNativeReactContextProviders() {
    try {
      var anchor =
        document.querySelector('[aria-label="Message input"],[data-agy-original-aria-label="Message input"]') ||
        document.querySelector('a[href="/customizations"]') ||
        (document.querySelector('#root') && document.querySelector('#root').firstElementChild) ||
        (document.body && document.body.firstElementChild);
      if (!anchor) return [];
      var keys = Object.keys(anchor);
      var fiber = null;
      for (var i = 0; i < keys.length; i++) {
        if (keys[i].indexOf('__reactFiber$') === 0) {
          fiber = anchor[keys[i]];
          break;
        }
      }
      var list = [];
      var hops = 0;
      while (fiber && hops < 160) {
        if (fiber.tag === 10 && fiber.memoizedProps && fiber.memoizedProps.value !== undefined) {
          list.push(fiber.memoizedProps.value);
        }
        fiber = fiber.return;
        hops++;
      }
      return list;
    } catch (_) {
      return [];
    }
  }

  function readNativeCurrentEmail(providersList) {
    try {
      var list = providersList || findNativeReactContextProviders();
      for (var i = 0; i < list.length; i++) {
        var st = list[i] && list[i].store;
        if (st && typeof st.getState === 'function') {
          var s = st.getState();
          var em = s && s.userStatus && typeof s.userStatus.email === 'string' ? s.userStatus.email.trim().toLowerCase() : '';
          if (em) return em;
        }
      }
    } catch (_) {}
    return '';
  }

  function startNativeAntigravityAccountLogin(t) {
    var list = findNativeReactContextProviders();
    var auth = null;
    var enableBusinessLogin = true;
    for (var i = 0; i < list.length; i++) {
      var v = list[i];
      if (!auth && v && v.core && v.core.authService && typeof v.core.authService.loginWithRedirect === 'function') {
        auth = v.core.authService;
      }
      if (v && typeof v.getCache === 'function' && v.featureNames && typeof v.get === 'function') {
        try {
          var opt = v.get('loginOptions');
          if (opt && typeof opt.enableBusinessLogin === 'boolean') enableBusinessLogin = opt.enableBusinessLogin;
        } catch (_) {}
      }
    }
    if (!auth) {
      addAccountWaiting = false;
      closeModal();
      triggerOfficialAccountMenu(t);
      return;
    }
    var prevEmail = readNativeCurrentEmail(list);
    Promise.resolve()
      .then(function () {
        return auth.loginWithRedirect({
          isGcpTos: false,
          enableBusinessLogin: enableBusinessLogin,
          additionalScopes: ['https://www.googleapis.com/auth/aicode'],
        });
      })
      .then(function () {
        return Promise.resolve(auth.refreshUserStatus && auth.refreshUserStatus()).catch(function () {});
      })
      .then(function () {
        return Promise.resolve(auth.checkCurrentAuthStatus && auth.checkCurrentAuthStatus()).catch(function () {});
      })
      .then(function () {
        return new Promise(function (resolveWait) {
          var deadline = Date.now() + 5000;
          function poll() {
            var cur = readNativeCurrentEmail();
            if ((cur && cur !== prevEmail) || Date.now() >= deadline) {
              resolveWait();
              return;
            }
            setTimeout(poll, 250);
          }
          poll();
        });
      })
      .then(function () {
        addAccountWaiting = false;
        pendingAddAliasDraft = '';
        closeModal();
        sendToHost({ action: 'complete_add_account' });
      })
      .catch(function (err) {
        addAccountWaiting = false;
        if (activeModal && activeModal.kind === 'add-account') renderActionModal();
        var msg = err && err.message ? String(err.message) : '';
        if (msg && !/cancel/i.test(msg)) {
          showToast({ message: msg, tone: 'error', durationMs: 4800 });
        }
      });
  }

  function isOfficialAccountDialogOpen() {
    var dialogs = [];
    collectBySelector(document, '[role="dialog"]:not([data-agyfc-root]), dialog[open]:not([data-agyfc-root])', dialogs, 0);
    for (var i = 0; i < dialogs.length; i++) {
      var dlg = dialogs[i];
      if (!dlg.getClientRects().length || getComputedStyle(dlg).visibility === 'hidden') continue;
      var headings = [];
      collectBySelector(dlg, 'h1, h2, h3, [role="heading"]', headings, 0);
      for (var h = 0; h < headings.length; h++) {
        var hTxt = String(headings[h].textContent || '').trim();
        if (/^(?:Account|账号|账户)(?:\s|$)/i.test(hTxt) && headings[h].getClientRects().length) {
          return true;
        }
      }
      var btns = [];
      collectBySelector(dlg, 'button', btns, 0);
      for (var b = 0; b < btns.length; b++) {
        var bTxt = String(btns[b].textContent || '').trim();
        if (/^(?:Sign Out|Sign in|Log Out|退出登录|登录)$/i.test(bTxt) && btns[b].getClientRects().length) {
          return true;
        }
      }
    }
    return false;
  }

  function findAccountItemInsideOpenDialog() {
    var navSel = '[data-testid*="settings-nav-item-Account" i], [role="dialog"] [role="tab"][aria-label*="Account" i], [role="dialog"] [role="tab"][aria-label*="账号"], [role="dialog"] [role="tab"][aria-label*="账户"]';
    var hits = [];
    collectBySelector(document, navSel, hits, 0);
    for (var i = 0; i < hits.length; i++) {
      var item = hits[i];
      if (!item.disabled && item.getAttribute('aria-disabled') !== 'true' && item.getClientRects().length && getComputedStyle(item).visibility !== 'hidden') {
        return item;
      }
    }
    var dialogs = [];
    collectBySelector(document, '[role="dialog"]:not([data-agyfc-root]), dialog[open]:not([data-agyfc-root])', dialogs, 0);
    for (var d = 0; d < dialogs.length; d++) {
      var dlg = dialogs[d];
      if (!dlg.getClientRects().length) continue;
      var cands = [];
      collectBySelector(dlg, 'button, [role="button"], a', cands, 0);
      for (var c = 0; c < cands.length; c++) {
        var btn = cands[c];
        if (!btn.getClientRects().length || btn.disabled) continue;
        var txt = String(btn.textContent || '').trim();
        if (txt.length > 0 && txt.length <= 160 && (/@/.test(txt) || /^(?:Account|账号|账户)$/i.test(txt))) {
          if (!/^(?:Sign Out|Delete All Data|Manage)$/i.test(txt)) {
            return btn;
          }
        }
      }
    }
    return null;
  }

  function triggerOfficialAccountMenu(t) {
    var clicked = null;
    function check(attempt) {
      if (disposed) return;
      if (isOfficialAccountDialogOpen()) {
        showToast({ message: t.chooseLogin, tone: 'ok', durationMs: 4000 });
        return;
      }
      var tab = findAccountItemInsideOpenDialog();
      if (tab && (tab.getAttribute('aria-selected') === 'true' || tab.getAttribute('data-state') === 'active')) {
        showToast({ message: t.chooseLogin, tone: 'ok', durationMs: 4000 });
        return;
      }
      if (tab && !clicked) {
        clicked = tab;
        tab.click();
      }
      if (!tab && !attempt) {
        var settings = findSettingsButton();
        if (settings) settings.click();
      }
      if (attempt < 20) setTimeout(function () { check(attempt + 1); }, 100);
      else if (isOfficialAccountDialogOpen()) showToast({ message: t.chooseLogin, tone: 'ok', durationMs: 4000 });
      else showToast({ message: t.switchOpenMenuFallbackMsg, tone: 'warn', durationMs: 5000 });
    }
    check(0);
  }

  function renderQuickSwitchModal(modal, profile) {
    var t = getCopy();
    var canDirectSwitch = Boolean(profile && profile.profileKey && !profile.isActive && !profile.needsRelogin && profile.hasCredential !== false);
    var isSwitching = Boolean(profile && acctSwitchingKey && acctSwitchingKey === profile.profileKey);

    var head = el('div', 'agyfc-modal-head');
    var titleWrap = el('div', 'agyfc-modal-title-wrap');
    titleWrap.appendChild(iconShieldCheck(17));
    titleWrap.appendChild(el('span', 'agyfc-modal-title', t.switchModalTitle));
    var closeBtn = el('button', 'agyfc-icon-btn');
    closeBtn.type = 'button';
    closeBtn.disabled = isSwitching;
    closeBtn.setAttribute('aria-label', t.switchCloseBtn);
    closeBtn.appendChild(iconClose(14));
    closeBtn.addEventListener('click', closeModal);
    head.appendChild(titleWrap);
    head.appendChild(closeBtn);
    modal.appendChild(head);

    var body = el('div', 'agyfc-modal-body');

    if (profile) {
      var targetWell = el('div', 'agyfc-well');
      var row = el('div', 'agyfc-acct-id');
      row.appendChild(makeAvatarEl(profile, 'agyfc-avatar'));
      var mCol = el('div', 'agyfc-acct-meta');
      var nRow = el('div', 'agyfc-acct-name-row');
      nRow.appendChild(el('span', 'agyfc-acct-name', acctPrivacyMode ? maskName(profile.displayName) : profile.displayName));
      var pLbl = formatPlanLabel(profile.planTier);
      if (pLbl) nRow.appendChild(el('span', 'agyfc-tag-sm', pLbl));
      if (profile.alias) nRow.appendChild(el('span', 'agyfc-tag-sm', profile.alias));
      var mb = modeBadgeInfo(profile);
      nRow.appendChild(el('span', mb.cls, t.acctCachedMode + ' · ' + mb.text));
      nRow.appendChild(el('span', 'agyfc-tag-sm agyfc-tag-green', t.switchIsolationBadge));
      mCol.appendChild(nRow);
      if (profile.email) {
        mCol.appendChild(el('div', 'agyfc-pop-sub', maskEmail(profile.email)));
      }
      row.appendChild(mCol);
      targetWell.appendChild(row);
      body.appendChild(targetWell);

      var isRestricted = profile.mode === 'restricted_family';
      var isFamily = profile.isFamilyAccount && profile.mode !== 'personal_bypass';
      body.appendChild(
        el(
          'div',
          isRestricted ? 'agyfc-info-note is-warn' : isFamily ? 'agyfc-info-note is-teal' : 'agyfc-info-note',
          isRestricted ? t.switchTargetRestrictedNote : t.switchCachedNote
        )
      );
    }

    if (runningTurns.size > 0 && canDirectSwitch) {
      body.appendChild(el('div', 'agyfc-info-note is-warn', t.switchRunningWarn));
    }

    if (canDirectSwitch) {
      body.appendChild(el('div', 'agyfc-info-note', t.switchRestartHint));
    } else if (profile && !profile.isActive) {
      body.appendChild(el('div', 'agyfc-info-note is-warn', t.switchReloginHint));
    }
    body.appendChild(el('div', 'agyfc-info-note', t.switchZeroCredNote));
    modal.appendChild(body);

    var foot = el('div', 'agyfc-modal-foot');

    var cancelBtn = el('button', 'agyfc-btn agyfc-btn-ghost', t.acctAliasCancel);
    cancelBtn.type = 'button';
    cancelBtn.disabled = isSwitching;
    cancelBtn.addEventListener('click', closeModal);
    foot.appendChild(cancelBtn);

    if (canDirectSwitch) {
      var confirmSwitchBtn = el('button', 'agyfc-btn agyfc-btn-primary', isSwitching ? t.switchSwitchingBtn : t.switchConfirmBtn);
      confirmSwitchBtn.type = 'button';
      confirmSwitchBtn.disabled = isSwitching;
      confirmSwitchBtn.addEventListener('click', function () {
        if (!profile || !profile.profileKey || acctSwitchingKey || !confirmSwitchBtn.isConnected) return;
        acctSwitchingKey = profile.profileKey;
        renderActionModal();
        sendToHost({ action: 'switch_account', profileKey: profile.profileKey });
      });
      foot.appendChild(confirmSwitchBtn);
    } else {
      var reloginBtn = el('button', 'agyfc-btn agyfc-btn-primary', t.switchReloginBtn);
      reloginBtn.type = 'button';
      reloginBtn.addEventListener('click', function () {
        openModal({ kind: 'add-account', alias: (profile && profile.alias) || '' });
      });
      foot.appendChild(reloginBtn);
    }
    modal.appendChild(foot);
  }

  function renderAddAccountModal(modal, initialAlias) {
    var t = getCopy();
    var head = el('div', 'agyfc-modal-head');
    var titleWrap = el('div', 'agyfc-modal-title-wrap');
    titleWrap.appendChild(iconUserPlus(16));
    titleWrap.appendChild(el('span', 'agyfc-modal-title', t.addModalTitle));
    var closeBtn = el('button', 'agyfc-icon-btn');
    closeBtn.type = 'button';
    closeBtn.disabled = addAccountWaiting;
    closeBtn.setAttribute('aria-label', t.switchCloseBtn);
    closeBtn.appendChild(iconClose(14));
    closeBtn.addEventListener('click', function () {
      addAccountWaiting = false;
      closeModal();
    });
    head.appendChild(titleWrap);
    head.appendChild(closeBtn);
    modal.appendChild(head);

    var body = el('div', 'agyfc-modal-body');
    body.appendChild(el('div', 'agyfc-info-note is-teal', t.addModalDesc));
    if (runningTurns.size > 0) {
      body.appendChild(el('div', 'agyfc-info-note is-warn', t.switchRunningWarn));
    }
    body.appendChild(el('div', 'agyfc-field-label', t.addModalAliasLabel));
    var aliasInput = el('input', 'agyfc-input');
    aliasInput.type = 'text';
    aliasInput.maxLength = 32;
    aliasInput.disabled = addAccountWaiting;
    aliasInput.value = pendingAddAliasDraft || initialAlias || '';
    aliasInput.placeholder = t.acctAliasPlaceholder;
    aliasInput.addEventListener('input', function () {
      pendingAddAliasDraft = aliasInput.value;
    });
    body.appendChild(aliasInput);
    body.appendChild(el('div', 'agyfc-info-note', t.switchZeroCredNote));
    modal.appendChild(body);

    var foot = el('div', 'agyfc-modal-foot');
    var cancelBtn = el('button', 'agyfc-btn agyfc-btn-ghost', t.acctAliasCancel);
    cancelBtn.type = 'button';
    cancelBtn.disabled = addAccountWaiting;
    cancelBtn.addEventListener('click', function () {
      addAccountWaiting = false;
      pendingAddAliasDraft = '';
      closeModal();
    });

    var startBtn = el('button', 'agyfc-btn agyfc-btn-primary', addAccountWaiting ? t.addModalWaitingBtn : t.addModalSubmitBtn);
    startBtn.type = 'button';
    startBtn.disabled = addAccountWaiting;
    startBtn.addEventListener('click', function () {
      if (addAccountWaiting) return;
      addAccountWaiting = true;
      var chosenAlias = aliasInput.value.trim().slice(0, 32);
      pendingAddAliasDraft = chosenAlias;
      renderActionModal();
      sendToHost({ action: 'prepare_add_account', alias: chosenAlias });
    });

    foot.appendChild(cancelBtn);
    foot.appendChild(startBtn);
    modal.appendChild(foot);
  }

  function renderAddGuideModal(modal) {
    var t = getCopy();
    var profiles = resolveAccountProfilesList();
    var active = profiles.length > 0 && profiles[0].isActive ? profiles[0] : null;
    var inactiveSaved = profiles.filter(function (p) { return !p.isActive && !p.synthetic && p.profileKey; });

    var head = el('div', 'agyfc-modal-head');
    var titleWrap = el('div', 'agyfc-modal-title-wrap');
    titleWrap.appendChild(iconUserPlus(16));
    titleWrap.appendChild(el('span', 'agyfc-modal-title', t.guideTitle));
    var closeBtn = el('button', 'agyfc-icon-btn');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', t.switchCloseBtn);
    closeBtn.appendChild(iconClose(14));
    closeBtn.addEventListener('click', closeModal);
    head.appendChild(titleWrap);
    head.appendChild(closeBtn);
    modal.appendChild(head);

    var body = el('div', 'agyfc-modal-body');
    body.appendChild(el('div', 'agyfc-field-label', t.guideAliasSection));
    if (active && !active.synthetic && active.profileKey) {
      var editor = el('div', 'agyfc-alias-editor');
      var inp = el('input', 'agyfc-input');
      inp.type = 'text';
      inp.maxLength = 32;
      inp.value = active.alias || '';
      inp.placeholder = t.acctAliasPlaceholder;
      var saveBtn = el('button', 'agyfc-btn agyfc-btn-primary', t.acctAliasSave);
      saveBtn.type = 'button';
      saveBtn.addEventListener('click', function () {
        var nextAlias = inp.value.trim().slice(0, 32);
        sendToHost({ action: 'set_account_alias', profileKey: active.profileKey, alias: nextAlias });
        if (state.accountProfiles && Array.isArray(state.accountProfiles.profiles)) {
          for (var i = 0; i < state.accountProfiles.profiles.length; i++) {
            if (String(state.accountProfiles.profiles[i].profileKey || '').toLowerCase() === active.profileKey) {
              state.accountProfiles.profiles[i].alias = nextAlias;
            }
          }
        }
        syncSidebarAccountSwitcher();
        closeModal();
      });
      editor.appendChild(inp);
      editor.appendChild(saveBtn);
      body.appendChild(editor);
    } else {
      body.appendChild(el('div', 'agyfc-info-note', t.guideAliasUnavailable));
    }

    if (inactiveSaved.length > 0) {
      body.appendChild(el('div', 'agyfc-field-label', t.guideSavedSection));
      for (var k = 0; k < inactiveSaved.length; k++) {
        (function (item) {
          var sRow = el('div', 'agyfc-saved-row');
          var leftWrap = el('div', 'agyfc-acct-id');
          leftWrap.appendChild(makeAvatarEl(item, 'agyfc-avatar is-sm'));
          var info = el('div', 'agyfc-acct-meta');
          var lbl = (acctPrivacyMode ? maskName(item.displayName) : item.displayName) + (item.alias ? ' · ' + item.alias : '');
          info.appendChild(el('span', 'agyfc-switch-label', lbl));
          if (item.email) {
            info.appendChild(el('span', 'agyfc-pop-sub', acctPrivacyMode ? maskEmail(item.email) : item.email));
          }
          leftWrap.appendChild(info);
          // `U33`: Two-step confirmation before deleting cached profile!
          var armed = pendingRemoveConfirmKey === item.profileKey;
          var rmBtn = el('button', armed ? 'agyfc-btn agyfc-btn-danger agyfc-btn-sm' : 'agyfc-btn agyfc-btn-ghost agyfc-btn-sm');
          rmBtn.type = 'button';
          rmBtn.appendChild(iconTrash(12));
          rmBtn.appendChild(el('span', '', armed ? t.guideRemoveConfirmBtn : t.guideRemoveBtn));
          rmBtn.addEventListener('click', function () {
            if (pendingRemoveConfirmKey !== item.profileKey) {
              pendingRemoveConfirmKey = item.profileKey;
              renderActionModal();
              return;
            }
            pendingRemoveConfirmKey = null;
            state.recentProfileRemovalAtMs = Date.now();
            sendToHost({ action: 'remove_account_profile', profileKey: item.profileKey });
            if (state.accountProfiles && Array.isArray(state.accountProfiles.profiles)) {
              state.accountProfiles.profiles = state.accountProfiles.profiles.filter(function (p) {
                return String(p.profileKey || '').toLowerCase() !== item.profileKey;
              });
            }
            renderActionModal();
          });
          sRow.appendChild(leftWrap);
          sRow.appendChild(rmBtn);
          body.appendChild(sRow);
        })(inactiveSaved[k]);
      }
    }

    body.appendChild(el('div', 'agyfc-field-label', t.guideStepsTitle));
    var ol = el('ol', 'agyfc-steps');
    for (var si = 0; si < t.guideSteps.length; si++) {
      ol.appendChild(el('li', '', t.guideSteps[si]));
    }
    body.appendChild(ol);
    body.appendChild(el('div', 'agyfc-info-note', t.switchZeroCredNote));
    modal.appendChild(body);

    var foot = el('div', 'agyfc-modal-foot');
    var doneBtn = el('button', 'agyfc-btn', t.switchCloseBtn);
    doneBtn.type = 'button';
    doneBtn.addEventListener('click', closeModal);
    foot.appendChild(doneBtn);
    modal.appendChild(foot);
  }

  function renderActionModal() {
    var existing = document.querySelector('[data-agyfc-root="action-modal"]');
    if (!activeModal) {
      if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
      return;
    }
    if (existing && (activeModal.kind === 'add-guide' || activeModal.kind === 'add-account') && isEditingInside(existing)) {
      return;
    }
    if (activeModal.kind === 'switch') {
      // Unrelated quota/telemetry pushes must not destroy a focused or pressed
      // confirm button. Re-resolve the target in case its eligibility changed.
      var key = activeModal.profile.profileKey;
      var current = resolveAccountProfilesList().find(function (p) { return p.profileKey === key; });
      if (!current || current.isActive) {
        closeModal();
        return;
      }
      var switchView = [state.locale, hostTheme, acctPrivacyMode, runningTurns.size > 0, acctSwitchingKey,
        current.displayName, current.email, current.alias, current.planTier, current.avatarDataUrl,
        current.hasCredential, current.needsRelogin, current.isFamilyAccount, current.mode];
      var lastView = activeModal.renderedView;
      if (existing && existing === activeModal.backdrop && lastView &&
          switchView.every(function (value, i) { return value === lastView[i]; })) return;
      activeModal.profile = current;
      activeModal.renderedView = switchView;
    }
    var backdrop = existing;
    var modal = null;
    var isNew = false;
    if (!backdrop) {
      isNew = true;
      backdrop = el('div', 'agyfc-modal-backdrop');
      backdrop.setAttribute(EXT_ATTR, EXT_VAL);
      backdrop.setAttribute(ROOT_ATTR, 'action-modal');
      backdrop.setAttribute('role', 'dialog');
      backdrop.setAttribute('aria-modal', 'true');
      backdrop.setAttribute('translate', 'no');
      backdrop.addEventListener('click', function (ev) {
        if (ev.target === backdrop && !acctSwitchingKey && !addAccountWaiting) closeModal();
      });
      modal = el('div', 'agyfc-modal');
      backdrop.appendChild(modal);
      document.body.appendChild(backdrop);
    } else {
      modal = backdrop.firstElementChild || el('div', 'agyfc-modal');
      if (!modal.parentNode) backdrop.appendChild(modal);
      modal.replaceChildren();
    }
    applyThemeAttr(backdrop);
    if (activeModal.kind === 'switch') {
      activeModal.backdrop = backdrop;
      renderQuickSwitchModal(modal, activeModal.profile);
    }
    else if (activeModal.kind === 'add-account') renderAddAccountModal(modal, activeModal.alias || '');
    else if (activeModal.kind === 'add-guide') renderAddGuideModal(modal);

    if (isNew) {
      setTimeout(function () {
        var focusables = getFocusableElements(modal);
        if (focusables.length > 0) {
          try { focusables[0].focus(); } catch (_) {}
        }
      }, 0);
    }
  }

  function dismissVoteModalWithSnooze(grantId, mode) {
    if (mode === 'dismiss_session') {
      mutedSessionGrantIds[grantId] = true;
    } else {
      snoozedGrantUntilMs[grantId] = Date.now() + 600000;
    }
    sendToHost({ action: 'snooze_grant', grantId: grantId, mode: mode });
    var existing = document.querySelector('[data-agyfc-root="vote-modal"]');
    if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
    restorePreviousFocus();
    syncComposerHudBars();
  }

  function renderVoteModalIfNeeded() {
    var existing = document.querySelector('[data-agyfc-root="vote-modal"]');
    if (state.settings.votePopupEnabled === false) {
      if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
      return;
    }
    var actionable = getPopupActionablePendingGrants();
    if (!actionable.length) {
      if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
      return;
    }
    var grant = actionable[0];
    var remPct = resolveGrantRemainingPct(grant);
    var voteSig = [
      hostTheme,
      grant.grantId,
      grant.approveCount || 0,
      grant.rejectCount || 0,
      grant.requiredApprovals || 1,
      grant.eligibleVoterCount || 1,
      grant.myVote || '',
      remPct != null ? remPct : '',
      state.locale,
    ].join('|');
    if (existing && existing.getAttribute('data-grant-sig') === voteSig) {
      return;
    }
    var wasOpen = Boolean(existing);
    if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
    if (!wasOpen) previousFocusEl = document.activeElement;

    var t = getCopy();
    var backdrop = el('div', 'agyfc-modal-backdrop');
    backdrop.setAttribute(EXT_ATTR, EXT_VAL);
    backdrop.setAttribute(ROOT_ATTR, 'vote-modal');
    backdrop.setAttribute('data-grant-id', grant.grantId);
    backdrop.setAttribute('data-grant-sig', voteSig);
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('translate', 'no');
    applyThemeAttr(backdrop);

    var modal = el('div', 'agyfc-modal');
    var head = el('div', 'agyfc-modal-head');
    var titleWrap = el('div', 'agyfc-modal-title-wrap');
    titleWrap.appendChild(iconShieldCheck(17));
    titleWrap.appendChild(el('span', 'agyfc-modal-title', t.voteModalTitle));
    head.appendChild(titleWrap);
    head.appendChild(el('span', 'agyfc-chip agyfc-chip-teal', '+' + Math.round((grant.extraPpm || 0) / 10000) + '%'));
    modal.appendChild(head);

    var body = el('div', 'agyfc-modal-body');
    body.appendChild(el('div', 'agyfc-pop-sub', t.voteModalSub));

    // `U08`: Rich voting context (requester nickname, target pool + remaining %, countdown, approve/reject/required)
    var metaWell = el('div', 'agyfc-well');
    var reqRow = el('div', 'agyfc-kv');
    reqRow.appendChild(el('span', 'agyfc-kv-k', t.requesterLabel));
    reqRow.appendChild(el('span', 'agyfc-kv-v', grant.requesterName || t.requesterFallback));
    metaWell.appendChild(reqRow);

    var bucketRow = el('div', 'agyfc-kv');
    bucketRow.appendChild(el('span', 'agyfc-kv-k', t.reqGrantBucketLabel));
    bucketRow.appendChild(
      el('span', 'agyfc-kv-v', formatBucketTitle(grant.bucketId, 'short') + ' (' + t.poolRemainingFmt(remPct) + ')')
    );
    metaWell.appendChild(bucketRow);

    var cdInfo = formatDualReset(grant.expiresAtMs || grant.windowResetAtMs, false);
    var cdRow = el('div', 'agyfc-kv');
    cdRow.appendChild(el('span', 'agyfc-kv-k', t.voteCountdownLabel));
    cdRow.appendChild(el('span', 'agyfc-kv-v', cdInfo.full));
    metaWell.appendChild(cdRow);

    var progRow = el('div', 'agyfc-kv');
    progRow.appendChild(
      el(
        'span',
        'agyfc-kv-k',
        t.voteProgressFmt(grant.approveCount || 0, grant.rejectCount || 0, grant.requiredApprovals || 1, grant.eligibleVoterCount || 1)
      )
    );
    metaWell.appendChild(progRow);
    body.appendChild(metaWell);

    var reasonText = grant.reasonText || grant.decryptedReason || '--';
    body.appendChild(el('div', 'agyfc-reason-card', t.voteReasonLabel + reasonText));
    modal.appendChild(body);

    var foot = el('div', 'agyfc-modal-foot');
    var alreadyVoted = Boolean(grant.myVote);

    // Safe default focus on `10 分钟后再提醒` (`snooze_10m`), NEVER Approve!
    var snoozeBtn = el('button', 'agyfc-btn', t.voteSnooze10m);
    snoozeBtn.type = 'button';
    snoozeBtn.addEventListener('click', function () {
      dismissVoteModalWithSnooze(grant.grantId, 'snooze_10m');
    });

    var muteBtn = el('button', 'agyfc-btn agyfc-btn-ghost', t.voteMuteSession);
    muteBtn.type = 'button';
    muteBtn.addEventListener('click', function () {
      dismissVoteModalWithSnooze(grant.grantId, 'dismiss_session');
    });

    var rejectBtn = el('button', 'agyfc-btn agyfc-btn-danger', t.voteReject);
    rejectBtn.type = 'button';
    rejectBtn.disabled = alreadyVoted;
    rejectBtn.addEventListener('click', function () {
      mutedSessionGrantIds[grant.grantId] = true;
      sendToHost({ action: 'vote_grant', grantId: grant.grantId, vote: 'reject' });
      if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
      restorePreviousFocus();
      syncComposerHudBars();
    });

    var approveBtn = el('button', 'agyfc-btn agyfc-btn-primary', t.voteApprove);
    approveBtn.type = 'button';
    approveBtn.disabled = alreadyVoted;
    approveBtn.addEventListener('click', function () {
      mutedSessionGrantIds[grant.grantId] = true;
      sendToHost({ action: 'vote_grant', grantId: grant.grantId, vote: 'approve' });
      if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
      restorePreviousFocus();
      syncComposerHudBars();
    });

    foot.appendChild(snoozeBtn);
    foot.appendChild(muteBtn);
    if (alreadyVoted) {
      foot.appendChild(el('span', 'agyfc-tag-sm agyfc-tag-teal', grant.myVote === 'approve' ? t.votedApproveTag : t.votedRejectTag));
    } else {
      foot.appendChild(rejectBtn);
      foot.appendChild(approveBtn);
    }
    modal.appendChild(foot);
    backdrop.appendChild(modal);
    document.body.appendChild(backdrop);

    setTimeout(function () {
      try { snoozeBtn.focus(); } catch (_) {}
    }, 0);
  }

  function buildHudBar(opts) {
    var t = getCopy();
    var bar = el('div', 'agyfc-hud-bar');
    bar.setAttribute(EXT_ATTR, EXT_VAL);
    bar.setAttribute(ROOT_ATTR, 'hud-bar');
    bar.setAttribute('data-agyfc-sig', opts.sig);
    bar.setAttribute('data-agyfc-coexist', opts.compactCoexist ? 'true' : 'false');
    bar.setAttribute('translate', 'no');
    applyThemeAttr(bar);

    var qKey = 'quota-' + opts.cardIndex;
    var quotaBtn = el('button', 'agyfc-inline-btn agyfc-quota-btn');
    quotaBtn.type = 'button';
    quotaBtn.setAttribute('data-agyfc-trigger-key', qKey);
    quotaBtn.setAttribute('aria-expanded', activePopover === 'quota' && activeTriggerKey === qKey ? 'true' : 'false');
    if (opts.quotaTooltip) quotaBtn.title = opts.quotaTooltip;

    var dot = el('span', 'agyfc-dot');
    dot.style.background = opts.tierColor;
    quotaBtn.appendChild(dot);
    quotaBtn.appendChild(el('span', 'agyfc-quota-label', opts.quotaText));
    if (opts.peerLeaseCount > 0) {
      var lPill = el('span', 'agyfc-lease-pill', 'L:' + opts.peerLeaseCount);
      lPill.title = t.peerLeaseHudTipFmt(opts.peerLeaseCount);
      quotaBtn.appendChild(lPill);
    }
    if (opts.pendingCount > 0) {
      quotaBtn.appendChild(el('span', 'agyfc-vote-badge', String(opts.pendingCount)));
    }
    quotaBtn.addEventListener('click', function (ev) {
      ev.stopPropagation();
      openOrTogglePopover('quota', quotaBtn, qKey, {
        conversationId: opts.conversationId,
        modelBucketId: opts.modelBucketId,
        modelLabel: opts.modelLabel,
        otherPluginPresent: opts.otherPluginPresent,
      });
    });
    bar.appendChild(quotaBtn);

    if (opts.showLocalStats) {
      var cKey = 'context-' + opts.cardIndex;
      var ctxBtn = el('button', 'agyfc-inline-btn');
      ctxBtn.type = 'button';
      ctxBtn.setAttribute('data-agyfc-trigger-key', cKey);
      ctxBtn.setAttribute('aria-expanded', activePopover === 'context' && activeTriggerKey === cKey ? 'true' : 'false');
      ctxBtn.title = t.ctxTitle;
      ctxBtn.appendChild(makeRingSvg(opts.ctxPct != null ? opts.ctxPct : 0));
      ctxBtn.appendChild(el('span', '', opts.ctxPct != null ? opts.ctxPct.toFixed(1) + '%' : opts.busy ? (state.locale === 'en' ? 'Running' : '进行中') : '--%'));
      ctxBtn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        openOrTogglePopover('context', ctxBtn, cKey, {
          conversationId: opts.conversationId,
          modelBucketId: opts.modelBucketId,
          otherPluginPresent: opts.otherPluginPresent,
        });
      });
      bar.appendChild(ctxBtn);

      var sKey = 'stats-' + opts.cardIndex;
      var spdBtn = el('button', 'agyfc-inline-btn agyfc-speed-btn');
      spdBtn.type = 'button';
      spdBtn.setAttribute('data-agyfc-trigger-key', sKey);
      spdBtn.setAttribute('aria-expanded', activePopover === 'stats' && activeTriggerKey === sKey ? 'true' : 'false');
      spdBtn.title = t.statsTitle;
      spdBtn.appendChild(makeSpeedSvg());
      spdBtn.appendChild(el('span', 'agyfc-speed-val', opts.tps != null ? Number(opts.tps).toFixed(1) + ' tok/s' : opts.busy ? t.waitingOutput : '-- tok/s'));
      spdBtn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        openOrTogglePopover('stats', spdBtn, sKey, {
          conversationId: opts.conversationId,
          modelBucketId: opts.modelBucketId,
          otherPluginPresent: opts.otherPluginPresent,
        });
      });
      bar.appendChild(spdBtn);
    }

    return bar;
  }

  function resolveInlineMountPoint(modelBtn, card) {
    var anchor = modelBtn;
    while (
      anchor.parentElement &&
      anchor.parentElement !== card &&
      String((getComputedStyle(anchor.parentElement).display || '')).indexOf('flex') === -1
    ) {
      anchor = anchor.parentElement;
    }
    var toolbar = anchor.parentElement;
    if (!toolbar) return null;
    if (toolbar === card && card !== modelBtn.parentElement) {
      var cardStyle = getComputedStyle(toolbar);
      if (String(cardStyle.display || '').indexOf('flex') !== -1 && String(cardStyle.flexDirection || '').indexOf('column') === 0) {
        anchor = modelBtn;
        toolbar = modelBtn.parentElement;
      }
    }
    if (!toolbar) return null;

    var insertAfter = anchor;
    var cursor = anchor.nextElementSibling;
    while (cursor) {
      if (cursor.getAttribute && cursor.getAttribute(ROOT_ATTR) === 'hud-bar') {
        cursor = cursor.nextElementSibling;
        continue;
      }
      if (isPowertoolsSibling(cursor)) {
        insertAfter = cursor;
        cursor = cursor.nextElementSibling;
        continue;
      }
      break;
    }
    return { toolbar: toolbar, insertAfter: insertAfter };
  }

  function syncComposerHudBars() {
    if (state.settings.composerHudEnabled === false) {
      clearVisibleActivity();
      if (activePopover === 'quota' || activePopover === 'context' || activePopover === 'stats') {
        closePopover();
      }
      removeBySelectorEverywhere('[data-agyfc-root="hud-bar"]');
      return;
    }

    var triggers = collectModelTriggers();
    var visibleIds = [];
    var running = new Map();
    var hostDialog = document.querySelector('[role="dialog"]:not([data-agyfc-root]),dialog[open]');
    if (hostDialog && hostDialog.getClientRects().length && ['stats','context','quota'].includes(activePopover)) closePopover();
    var seenCards = [];
    var keptBars = [];
    var t = getCopy();
    var summary = state.summary;
    var buckets = getSummaryBuckets();
    // `U03`: Red dot badge ALWAYS shows all unvoted pending grants (even if snoozed/muted!)
    var pendingCount = getUnvotedPendingGrantsForBadge().length;
    var peerLeaseCount = summary && typeof summary.peerLeaseCount === 'number' ? summary.peerLeaseCount : 0;

    for (var i = 0; i < triggers.length; i++) {
      var modelBtn = triggers[i];
      if (!trackAnchor(modelBtn)) continue;
      if (!modelBtn.closest || modelBtn.closest('[role="dialog"],dialog,[role="listbox"],[role="option"],[role="menu"],[role="menuitem"],[data-testid="settings-page"], [inert]')) continue;
      var card = modelBtn.closest('.surface-composer-card,[data-testid="composer-card"],[data-testid="chat-composer"]');
      if (!card || seenCards.indexOf(card) !== -1) continue;
      seenCards.push(card);

      var mount = resolveInlineMountPoint(modelBtn, card);
      if (!mount) continue;
      if (mount.toolbar.getRootNode) ensureStyle(mount.toolbar.getRootNode());

      var cardIndex = seenCards.length - 1;
      var otherPluginPresent = hasOtherPluginInCard(card);
      var compactCoexist = Boolean(otherPluginPresent && state.settings.composerCoexistCompact !== false);
      var showLocalStats = Boolean(!compactCoexist && state.settings.composerLocalStatsEnabled !== false);
      var modelLabel = (modelBtn.textContent || '').trim();
      var cid = resolveConversationId(modelBtn, card);
      var tel = showLocalStats ? resolveTelemetryForConversation(cid) : null;
      var stop = card.querySelector(stopSelector);
      var busy = Boolean(stop && stop.getClientRects().length && !stop.disabled);
      if (showLocalStats && cid) visibleIds.push(cid);
      if (busy && showLocalStats) running.set(cid, runningTurns.has(cid) ? runningTurns.get(cid) : tel ? tel.generationCount : 0);
      var ctx = tel && tel.contextWindow;
      var ctxPct = ctx && typeof ctx.usedPct === 'number' && isFinite(ctx.usedPct) ? ctx.usedPct : null;
      var tps = tel && typeof tel.latestSpeedTps === 'number' && isFinite(tel.latestSpeedTps) ? tel.latestSpeedTps : null;

      if (busy && tel && tel.generationCount != null && running.get(cid) === tel.generationCount) tps = null;
      if (activeTriggerKey === 'stats-' + cardIndex || activeTriggerKey === 'context-' + cardIndex) {
        if (!showLocalStats || activeConversationId !== cid) closePopover();
      }
      var modelStatus = computeModelHudStatus(modelLabel, buckets, summary);
      var picked = modelStatus.limitingBucket || pickBucketForModel(modelLabel, buckets);
      var modelBucketId = picked ? String(picked.bucketId || '') : (summary && summary.primaryBucketId) || '';
      var tierColor = modelStatus.dotColor || '#64748B';
      var quotaText = modelStatus.line || t.noData;
      var quotaTooltip = t.quotaTitle;

      if (summary && summary.personalBypass) {
        tierColor = '#10B981';
        quotaText = t.bypass;
        quotaTooltip = t.switchTargetPersonalNote;
      } else if (picked) {
        var eff = effectiveSummaryBucket(picked);
        var resetInfo = formatDualReset(eff.resetAtMs, eff.estimatedReset);
        quotaTooltip =
          modelStatus.line +
          ' · ' +
          formatBucketTitle(eff.bucketId, 'full') +
          personalCaption(picked) +
          ' · ' +
          resetInfo.full;
      } else if (summary && summary.zeroCreditBurnLocked) {
        tierColor = '#BE123C';
        quotaText = t.locked;
        quotaTooltip = t.quotaTitle + ' · ' + t.hardLockActive;
      } else if (summary && typeof summary.primaryPercent === 'number') {
        var pct = clampPct(summary.primaryPercent);
        tierColor = tierForRemainingPct(pct, pct <= 0).color;
        quotaText = t.inline5hFmt(pct, false);
      }

      var sig = [
        hostTheme,
        state.locale,
        cardIndex,
        otherPluginPresent ? '1' : '0',
        compactCoexist ? '1' : '0',
        showLocalStats ? '1' : '0',
        cid,
        modelLabel,
        modelBucketId,
        tierColor,
        quotaText, quotaTooltip, busy,
        peerLeaseCount,
        pendingCount,
        ctxPct != null ? ctxPct.toFixed(1) : '',
        tps != null ? tps.toFixed(1) : '',
      ].join('|');

      var existingSibling = mount.insertAfter.nextElementSibling;
      if (
        existingSibling &&
        existingSibling.getAttribute(ROOT_ATTR) === 'hud-bar' &&
        existingSibling.getAttribute('data-agyfc-sig') === sig
      ) {
        keptBars.push(existingSibling);
        continue;
      }

      var nextBar = buildHudBar({
        cardIndex: cardIndex,
        otherPluginPresent: otherPluginPresent,
        compactCoexist: compactCoexist,
        showLocalStats: showLocalStats,
        conversationId: cid,
        modelBucketId: modelBucketId,
        modelLabel: modelLabel,
        tierColor: tierColor,
        quotaText: quotaText,
        quotaTooltip: quotaTooltip,
        peerLeaseCount: peerLeaseCount,
        pendingCount: pendingCount,
        busy: busy,
        ctxPct: ctxPct,
        tps: tps,
        sig: sig,
      });
      mount.toolbar.insertBefore(nextBar, mount.insertAfter.nextSibling);
      keptBars.push(nextBar);
    }

    runningTurns = running;
    var ids = document.hidden ? [] : visibleIds.filter(function (id) {
      return /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id);
    }).slice(0, 12);
    var report = {action:'conversation_activity', ids:ids, running:ids.length > 0 && running.size > 0,
      watching:ids.length > 0 && (activePopover === 'stats' || activePopover === 'context')};
    var activity = JSON.stringify(report);
    if (activity !== lastActivity) {
      lastActivity = activity;
      sendToHost(report);
    }
    var allBars = [];
    collectBySelector(document, '[data-agyfc-root="hud-bar"]', allBars, 0);
    for (var r = 0; r < allBars.length; r++) {
      if (keptBars.indexOf(allBars[r]) === -1 && allBars[r].parentNode) {
        allBars[r].parentNode.removeChild(allBars[r]);
      }
    }
  }

  function syncSidebarAccountSwitcher() {
    if (state.settings.sidebarAccountSwitcherEnabled === false) {
      if (activePopover === 'account') closePopover();
      sidebarWrap = null;
      removeBySelectorEverywhere('[data-agyfc-root="acct-trigger-wrap"]');
      return;
    }

    var ptTrigger = findFirstBySelector(document, '[data-testid="agy-account-switcher-trigger"]', 0);
    var isCompact = Boolean(ptTrigger && ptTrigger.parentElement && trackAnchor(ptTrigger) &&
      !ptTrigger.closest('[aria-hidden="true"],[hidden],[role="dialog"],dialog'));
    var refNode = null;

    if (isCompact) {
      refNode = ptTrigger;
      while (
        refNode.parentElement &&
        refNode.parentElement.hasAttribute &&
        refNode.parentElement.hasAttribute('data-agy-powertools-root')
      ) {
        refNode = refNode.parentElement;
      }
    } else {
      refNode = findSidebarAnchor();
    }

    if (!refNode || !refNode.parentElement) {
      sidebarWrap = null;
      if (activePopover === 'account') closePopover();
      removeBySelectorEverywhere('[data-agyfc-root="acct-trigger-wrap"]');
      return;
    }

    var t = getCopy();
    var profiles = resolveAccountProfilesList();
    var active = profiles[0];
    var shownName = acctPrivacyMode ? maskName(active.displayName) : active.displayName;
    var modeBadge = modeBadgeInfo(active);
    var shownEmail = active.email ? (acctPrivacyMode ? maskEmail(active.email) : active.email) : modeBadge.text;
    var planLabel = formatPlanLabel(active.planTier);
    var badge5h = getActivePrimary5hSummary(active);
    var initChar = avatarInitial(active.displayName, active.email);
    var isLocalUnenrolled =
      !active.isFamilyAccount &&
      (active.mode === 'local_only' || active.mode === 'local_standby');
    var poolIdentityLabel = isLocalUnenrolled
      ? t.acctModeLocal
      : !active.isFamilyAccount || active.mode === 'personal_bypass'
        ? t.acctPoolPersonal
        : t.acctPoolFamily;
    var poolIdentityCls = isLocalUnenrolled
      ? 'agyfc-acct-trig-badge'
      : !active.isFamilyAccount || active.mode === 'personal_bypass'
        ? 'agyfc-acct-trig-badge is-personal'
        : 'agyfc-acct-trig-badge is-family';

    var sig = [
      hostTheme,
      state.locale,
      isCompact ? 'compact' : 'full',
      shownName,
      shownEmail,
      active.alias || '',
      planLabel,
      poolIdentityLabel,
      badge5h.color,
      badge5h.pctText,
      initChar,
      hasValidAvatarPhoto(active) ? active.avatarDataUrl.length : 0,
    ].join('|');

    var parent = refNode.parentElement;
    if (parent.getRootNode) ensureStyle(parent.getRootNode());
    var prev = refNode.previousElementSibling;
    if (
      prev && prev === sidebarWrap &&
      prev.getAttribute(ROOT_ATTR) === 'acct-trigger-wrap' &&
      prev.querySelector('[data-testid="agyfc-account-switcher-trigger"]') &&
      prev.getAttribute('data-agyfc-sig') === sig
    ) {
      var allExisting = [];
      collectBySelector(document, '[data-agyfc-root="acct-trigger-wrap"]', allExisting, 0);
      for (var k = 0; k < allExisting.length; k++) {
        if (allExisting[k] !== prev && allExisting[k].parentNode) {
          allExisting[k].parentNode.removeChild(allExisting[k]);
        }
      }
      return;
    }

    removeBySelectorEverywhere('[data-agyfc-root="acct-trigger-wrap"]');

    var wrap = el('div', 'agyfc-acct-trigger-wrap');
    wrap.setAttribute(EXT_ATTR, EXT_VAL);
    wrap.setAttribute(ROOT_ATTR, 'acct-trigger-wrap');
    wrap.setAttribute('data-agyfc-sig', sig);
    wrap.setAttribute('translate', 'no');
    applyThemeAttr(wrap);

    var btn = el('button', isCompact ? 'agyfc-acct-trigger is-compact' : 'agyfc-acct-trigger');
    btn.type = 'button';
    btn.setAttribute('data-testid', 'agyfc-account-switcher-trigger');
    btn.setAttribute('data-agyfc-trigger-key', 'account-switcher');
    btn.setAttribute('aria-label', t.acctTriggerLabel);
    btn.setAttribute('aria-expanded', activePopover === 'account' ? 'true' : 'false');

    var titleParts = [shownName, '[' + poolIdentityLabel + ']'];
    if (active.alias) titleParts.push(active.alias);
    if (planLabel) titleParts.push(planLabel);
    if (badge5h.poolTooltip) titleParts.push(badge5h.poolTooltip);
    else titleParts.push(badge5h.pctText);
    btn.title = titleParts.join(' · ');

    btn.appendChild(makeAvatarEl(active, isCompact ? 'agyfc-avatar is-sm is-active' : 'agyfc-avatar is-active'));

    var info = el('div', 'agyfc-acct-trig-info');
    var topRow = el('div', 'agyfc-acct-trig-row');
    topRow.appendChild(el('span', 'agyfc-acct-trig-name', shownName));
    // `U19`: Clear color-coded `[个人独享]` vs `[家庭共享]` identity badge!
    topRow.appendChild(el('span', poolIdentityCls, poolIdentityLabel));
    info.appendChild(topRow);

    if (!isCompact) {
      var subRow = el('div', 'agyfc-acct-trig-row');
      var subText = (active.alias ? active.alias + ' · ' : '') + (planLabel ? planLabel + ' · ' : '') + shownEmail;
      subRow.appendChild(el('span', 'agyfc-acct-trig-sub', subText));
      info.appendChild(subRow);
    }
    btn.appendChild(info);

    var pctWrap = el('span', 'agyfc-acct-trig-pct');
    var pDot = el('span', 'agyfc-dot');
    pDot.style.background = badge5h.color;
    pctWrap.appendChild(pDot);
    pctWrap.appendChild(el('span', '', badge5h.pctText));
    pctWrap.style.color = badge5h.ink || badge5h.color;
    btn.appendChild(pctWrap);

    var chev = iconChevronVertical(14);
    chev.style.opacity = '0.7';
    btn.appendChild(chev);

    btn.addEventListener('click', function (ev) {
      ev.stopPropagation();
      openOrTogglePopover('account', btn, 'account-switcher', null);
    });

    wrap.appendChild(btn);
    parent.insertBefore(wrap, refNode);
    // cloneNode(true) copies our signature but drops the click listener.
    sidebarWrap = wrap;
  }

  var mountedOnce = false;
  function syncDom() {
    if (disposed || (document.hidden && mountedOnce)) return;
    mountedOnce = true;
    shadowCache = new WeakMap();
    nextAnchors = new Map();
    try { syncVisibleDom(); } finally {
      shadowCache = null;
      if (resizeObserver) {
        anchorVisibility.forEach(function (_, node) {
          if (!nextAnchors.has(node)) resizeObserver.unobserve(node);
        });
        nextAnchors.forEach(function (_, node) {
          if (!anchorVisibility.has(node)) resizeObserver.observe(node);
        });
      }
      anchorVisibility = nextAnchors;
      nextAnchors = null;
    }
  }

  function syncVisibleDom() {
    hostTheme = detectHostTheme();
    ensureStyle();
    renderVoteModalIfNeeded();
    syncSidebarAccountSwitcher();
    syncComposerHudBars();
    if (activeModal) renderActionModal();

    // `U06`: Diff popover signature & preserve `scrollTop` — NEVER swallow clicks on unchanged data!
    if (activePopover) {
      var existingPop = document.querySelector('[data-agyfc-root="popover"]');
      if (existingPop && !isEditingInside(existingPop)) {
        rerenderActivePopover(false);
      }
    }
    updateExpandedAttrs();
  }

  // Coalesce host redraws. Later resize events must never postpone a repair.
  function scheduleSync(delay) {
    if (disposed || document.hidden) return;
    delay = typeof delay === 'number' ? delay : 60;
    var due = Date.now() + delay;
    if (syncTimer !== null && syncDue <= due) return;
    clearTimeout(syncTimer);
    syncDue = due;
    syncTimer = setTimeout(function () {
      syncTimer = null;
      syncDom();
    }, delay);
  }

  function handleDocClick(ev) {
    if (!activePopover) return;
    var path = typeof ev.composedPath === 'function' ? ev.composedPath() : null;
    if (path) {
      for (var i = 0; i < path.length; i++) {
        var item = path[i];
        if (item && item.getAttribute && item.getAttribute(ROOT_ATTR)) return;
      }
    } else {
      var target = ev.target;
      if (target && target.closest && target.closest('[data-agyfc-root]')) return;
    }
    closePopover();
  }

  // `U08` & `U34`: Escape closes/snoozes vote-modal, action-modal & popover + Tab focus trap!
  function handleKeyDown(ev) {
    var voteModalBackdrop = document.querySelector('[data-agyfc-root="vote-modal"]');
    var actionModalBackdrop = document.querySelector('[data-agyfc-root="action-modal"]');
    var topModal = voteModalBackdrop || actionModalBackdrop;

    if (ev.key === 'Tab' && topModal) {
      var focusables = getFocusableElements(topModal);
      if (focusables.length > 0) {
        var first = focusables[0];
        var last = focusables[focusables.length - 1];
        if (ev.shiftKey && document.activeElement === first) {
          ev.preventDefault();
          last.focus();
        } else if (!ev.shiftKey && document.activeElement === last) {
          ev.preventDefault();
          first.focus();
        }
      }
      return;
    }

    if (ev.key !== 'Escape') return;
    if (voteModalBackdrop) {
      ev.stopPropagation();
      var gid = voteModalBackdrop.getAttribute('data-grant-id');
      if (gid) dismissVoteModalWithSnooze(gid, 'snooze_10m');
      else if (voteModalBackdrop.parentNode) voteModalBackdrop.parentNode.removeChild(voteModalBackdrop);
    } else if (activeModal) {
      ev.stopPropagation();
      closeModal();
    } else if (activePopover) {
      ev.stopPropagation();
      closePopover();
    }
  }

  function handleResize() {
    scheduleSync();
    if (!activePopover) return;
    var existingPop = document.querySelector('[data-agyfc-root="popover"]');
    if (existingPop) positionPopover(existingPop, activeAnchorEl, activePopover);
  }

  document.addEventListener('click', handleDocClick, true);
  document.addEventListener('keydown', handleKeyDown, true);
  window.addEventListener('resize', handleResize);

  var mountSelector = MODEL_SELECTOR_CANDIDATES.concat(SETTINGS_BUTTON_CANDIDATES, SIDEBAR_CONTROL,
    [stopSelector, '[role="dialog"]', '[data-testid="agy-account-switcher-trigger"]', '[data-agyfc-root="hud-bar"]', '[data-agyfc-root="acct-trigger-wrap"]']).join(',');
  function touchesMount(nodes) {
    for (var i = 0; i < nodes.length; i++) {
      var node = nodes[i];
      if (node.nodeType !== 1) continue;
      if (node.shadowRoot || node.matches(mountSelector) || node.querySelector(mountSelector)) return true;
    }
    return false;
  }
  function clearVisibleActivity() {
    if (lastActivity) sendToHost({action:'conversation_activity', ids:[], running:false});
    lastActivity = '';
    runningTurns.clear();
  }
  function handleVisibility() {
    if (document.hidden) clearVisibleActivity();
    else syncDom();
  }
  document.addEventListener('visibilitychange', handleVisibility);
  var navigation = window.navigation;
  var viewport = window.visualViewport;
  window.addEventListener('focus', scheduleSync);
  window.addEventListener('pageshow', scheduleSync);
  window.addEventListener('popstate', scheduleSync);
  if (navigation) navigation.addEventListener('currententrychange', scheduleSync);
  if (viewport) viewport.addEventListener('resize', handleResize);
  if (typeof ResizeObserver === 'function') {
    resizeObserver = new ResizeObserver(function (entries) {
      for (var i = 0; i < entries.length; i++) {
        var node = entries[i].target;
        if (anchorVisibility.has(node) && anchorVisibility.get(node) !== anchorVisible(node)) {
          scheduleSync();
          break;
        }
      }
    });
  }

  // Ignore streaming text and style/class churn. Hosts may reuse the composer across turns.
  if (typeof MutationObserver === 'function' && document.documentElement) {
    observer = new MutationObserver(function (mutations) {
      for (var i = 0; i < mutations.length; i++) {
        var rawTarget = mutations[i].target;
        var target = rawTarget && rawTarget.nodeType === 3 ? rawTarget.parentElement : rawTarget;
        if (target && target.closest && target.closest('[data-agyfc-root]')) {
          if (target === sidebarWrap && !sidebarWrap.firstElementChild) scheduleSync();
          continue;
        }
        if (document.hidden) continue;
        if (mutations[i].type === 'attributes') {
          if (/^(aria-label|title)$/.test(mutations[i].attributeName)) {
            if (anchorVisibility.has(target) || target.matches(SIDEBAR_CONTROL)) scheduleSync();
            continue;
          }
          if (anchorVisibility.has(target) || touchesMount([target])) scheduleSync();
          continue;
        }
        if (target && target.closest && target.closest(SIDEBAR_CONTROL)) {
          scheduleSync();
          continue;
        }
        if (!touchesMount(mutations[i].addedNodes) && !touchesMount(mutations[i].removedNodes)) continue;
        scheduleSync();
        break;
      }
    });
    observer.observe(document.documentElement, {childList: true, subtree: true, attributes: true,
      attributeFilter: CONV_ATTRS.concat(['hidden', 'inert', 'data-testid', 'aria-hidden', 'aria-label', 'title', 'role'])});
  }

  // Each attached window receives a lease. A dead bridge cannot leave stale controls behind.
  var leaseTimer = null;
  var hudApi = {
    version: HUD_VERSION,
    update: function (payload) {
      if (disposed || !payload || typeof payload !== 'object') return;
      clearTimeout(leaseTimer);
      if (_hostSendFn) leaseTimer = setTimeout(function () {
        hudApi.destroy();
        if (window.__agyFcHud === hudApi) delete window.__agyFcHud;
        var note = el('div', 'agyfc-toast', getCopy().disconnected);
        note.setAttribute(ROOT_ATTR, 'disconnected');
        note.setAttribute('role','status');
        note.style.cssText = 'position:fixed;bottom:12px;left:12px;pointer-events:none;z-index:9999';
        document.body.appendChild(note);
        setTimeout(function () { note.remove(); }, 5000);
      }, 75000);
      if (payload.locale === 'en' || payload.locale === 'zh-CN') state.locale = payload.locale;
      if (payload.settings && typeof payload.settings === 'object') {
        state.settings = Object.assign({}, state.settings, payload.settings);
        if (typeof payload.settings.privacyBlurEnabled === 'boolean') {
          acctPrivacyMode = payload.settings.privacyBlurEnabled;
        }
      }
      if ('summary' in payload) {
        var nextAcctKey = computeAccountIdentityKey(payload.summary);
        if (lastAccountIdentityKey && nextAcctKey && nextAcctKey !== lastAccountIdentityKey) {
          purgeTransientAccountState();
        }
        if (nextAcctKey) lastAccountIdentityKey = nextAcctKey;
        state.summary = payload.summary;
        reconcileBucketRecovery(state.summary);
      }
      if ('localTelemetry' in payload) state.localTelemetry = payload.localTelemetry;
      if ('accountProfiles' in payload) {
        var prevList =
          state.accountProfiles && Array.isArray(state.accountProfiles.profiles)
            ? state.accountProfiles.profiles
            : [];
        var nextList =
          payload.accountProfiles && Array.isArray(payload.accountProfiles.profiles)
            ? payload.accountProfiles.profiles
            : [];
        var incomingMode =
          payload.summary && payload.summary.mode ? payload.summary.mode : '';
        var recentlyRemoved =
          Date.now() - (Number(state.recentProfileRemovalAtMs) || 0) <= 8000;
        var shouldRetainCachedProfiles =
          prevList.length > 0 &&
          nextList.length === 0 &&
          !recentlyRemoved &&
          (!payload.summary ||
            incomingMode === 'local_only' ||
            incomingMode === 'local_standby');
        if (!shouldRetainCachedProfiles) {
          state.accountProfiles = payload.accountProfiles;
        }
      }
      if (Array.isArray(payload.pendingGrants)) state.pendingGrants = payload.pendingGrants;
      if (Array.isArray(payload.reconciliation)) state.reconciliation = payload.reconciliation;
      if (Array.isArray(payload.reminders)) state.reminders = payload.reminders;
      if ('dndUntilMs' in payload) state.dndUntilMs = payload.dndUntilMs;
      if (state.settings.composerLocalStatsEnabled === false) {
        state.localTelemetry = null;
        if (activePopover === 'context' || activePopover === 'stats') closePopover();
      }
      syncDom();
      var report = !document.hidden && lastActivity ? JSON.parse(lastActivity) : {ids:[], running:false};
      return {visibility:document.hidden ? 'background' : 'visible', ids:report.ids, running:report.running, watching:!!report.watching};
    },
    // `U17`: Real completion & error feedback from `composer-hud-bridge.mjs`!
    notify: function (event) {
      if (disposed || !event || typeof event !== 'object') return;
      if (event.action === 'account_switched') {
        purgeTransientAccountState();
        syncDom();
        return;
      }
      if (event.action === 'clear_alert_banner') {
        var recKey = String(event.bucketId || '').toLowerCase();
        if (recKey) recoveredAtByKey[recKey] = Date.now();
        if (activeToastMeta && activeToastMeta.isAlert && (!recKey || !activeToastMeta.bucketId || activeToastMeta.bucketId === recKey)) {
          clearToast();
        }
        syncDom();
        return;
      }
      if (event.action === 'quota_alert') {
        if (event.message) {
          var isSevere = (typeof event.tier === 'number' && event.tier >= 100) || event.limitReason === 'elastic_frozen';
          showToast({
            message: String(event.message),
            tone: isSevere ? 'error' : 'warn',
            durationMs: isSevere ? 5600 : 4500,
            isAlert: true,
            bucketId: String(event.bucketId || ''),
            action: 'quota_alert',
          });
        }
        return;
      }
      if (event.action === 'self_boost') {
        selfBoosting = false;
        quotaRefreshing = false;
        clearRefreshFallbackTimers();
        var boostedKey = String(event.bucketId || '').toLowerCase();
        if (event.ok && event.usableNow !== false && boostedKey) {
          recoveredAtByKey[boostedKey] = Date.now();
          if (activeToastMeta && activeToastMeta.isAlert && (!activeToastMeta.bucketId || activeToastMeta.bucketId === boostedKey)) {
            clearToast();
          }
        }
        if ((event.blockingReason === 'weekly_exhausted' || event.boostStatus === 'weekly_exhausted') && boostedKey) {
          draftGrantBucket = boostedKey.replace(/-5h$/, '-weekly');
        }
        if (activePopover === 'quota') {
          rerenderActivePopover(true);
        }
      } else if (event.action === 'refresh') {
        quotaRefreshing = false;
        acctRefreshing = false;
        clearRefreshFallbackTimers();
        if (activePopover === 'quota' || activePopover === 'account') {
          rerenderActivePopover(true);
        }
      } else if (event.action === 'prepare_add_account') {
        if (event.ok) {
          startNativeAntigravityAccountLogin(getCopy());
          return;
        }
        addAccountWaiting = false;
        if (activeModal && activeModal.kind === 'add-account') renderActionModal();
      } else if (event.action === 'switch_account') {
        if (event.ok && (event.relaunching || event.unchanged)) {
          acctSwitchingKey = '';
          closeModal();
        } else {
          acctSwitchingKey = '';
          if (event.needsRelogin) {
            openModal({ kind: 'add-account', alias: '' });
          } else if (activeModal) {
            renderActionModal();
          }
        }
      } else if (event.action === 'complete_add_account') {
        addAccountWaiting = false;
        pendingAddAliasDraft = '';
        if (event.ok) closeModal();
        else if (activeModal) renderActionModal();
      }
      if (event.message) {
        showToast({
          message: String(event.message),
          tone: event.ok ? 'ok' : 'error',
          durationMs: event.ok ? 3600 : 5200,
        });
      }
    },
    destroy: function () {
      clearTimeout(leaseTimer);
      disposed = true;
      document.removeEventListener('click', handleDocClick, true);
      document.removeEventListener('keydown', handleKeyDown, true);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('focus', scheduleSync);
      window.removeEventListener('pageshow', scheduleSync);
      window.removeEventListener('popstate', scheduleSync);
      if (navigation) navigation.removeEventListener('currententrychange', scheduleSync);
      if (viewport) viewport.removeEventListener('resize', handleResize);
      clearTimeout(syncTimer);
      if (resizeObserver) resizeObserver.disconnect();
      sidebarWrap = null;
      anchorVisibility.clear();
      clearRefreshFallbackTimers();
      if (toastTimer) {
        clearTimeout(toastTimer);
        toastTimer = null;
      }
      if (observer) {
        try { observer.disconnect(); } catch (_) {}
      }
      closePopover();
      closeModal();
      removeBySelectorEverywhere('[data-agyfc-root="hud-bar"]');
      removeBySelectorEverywhere('[data-agyfc-root="acct-trigger-wrap"]');
      removeBySelectorEverywhere('[data-agyfc-root="toast"]');
      var voteModal = document.querySelector('[data-agyfc-root="vote-modal"]');
      if (voteModal && voteModal.parentNode) voteModal.parentNode.removeChild(voteModal);
      removeBySelectorEverywhere('#' + STYLE_ID);
    },
  };

  try {
    Object.defineProperty(window, '__agyFcHud', {
      value: hudApi,
      enumerable: false,
      configurable: true,
      writable: false,
    });
  } catch (_) {
    window.__agyFcHud = hudApi;
  }
})(typeof __agyFcBootstrap !== 'undefined' ? __agyFcBootstrap : null);
