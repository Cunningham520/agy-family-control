/**
 * Antigravity Composer Inline HUD + Floating Sidebar Account Switcher +
 * Local-Only Context/Speed Popovers + Compliant Switch Preflight & Vote Modals.
 *
 * Design language: Direction 1 ("Slate Instrument") — dark machined slate surfaces,
 * crisp 1px borders, cool brushed teal accent (#2DD4BF), tabular numerals, 6-tier
 * Antigravity quota alert scale (L1-L6), adaptive light mode, zero raw emoji chrome.
 *
 * Strictly zero external resources, zero HTML string injection sinks (100% DOM
 * createElement / createElementNS / textContent), zero V8 Debugger hooks, and zero
 * Google OAuth token/credential access. Account switching provides a compliant 4-point
 * preflight modal with official Antigravity Sign-Out / Sign-In guidance only.
 * Antigravity-only quotas (Flow buckets filtered out; never claims auto-downgrade).
 */
(function () {
  'use strict';

  var HUD_VERSION = 3;
  if (window.__agyFcHud && window.__agyFcHud.version === HUD_VERSION) {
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
  var UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
  var SAFE_ID_RE = /^[a-z0-9_-]{8,80}$/i;
  var MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var DEFAULT_BUCKET_ORDER = ['gemini-5h', 'gemini-weekly', '3p-5h', '3p-weekly', 'argon-5h', 'argon-weekly'];
  var CONV_ATTRS = ['data-conversation-id', 'data-cascade-id', 'data-thread-id', 'data-session-id', 'data-chat-id'];

  var TIERS = [
    { minUsed: 100, id: 'L6', color: '#BE123C', zh: '已锁定', en: 'Locked' },
    { minUsed: 95, id: 'L5', color: '#EF4444', zh: '临界', en: 'Critical' },
    { minUsed: 85, id: 'L4', color: '#F97316', zh: '警醒', en: 'Warning' },
    { minUsed: 70, id: 'L3', color: '#EAB308', zh: '注意', en: 'Notice' },
    { minUsed: 50, id: 'L2', color: '#0EA5E9', zh: '平稳', en: 'Steady' },
    { minUsed: 0, id: 'L1', color: '#10B981', zh: '充裕', en: 'Plenty' },
  ];

  var COPY = {
    'zh-CN': {
      quotaTitle: 'Antigravity 家庭配额',
      quotaSub: '不含 Flow 积分 / 不自动降档',
      localOnlyBadge: '仅本地 · 绝不上传',
      noData: '待机中',
      bypass: '私人直通',
      locked: '已锁定',
      currentModelTag: '当前模型',
      coexistToggleLabel: 'Powertools 共存精简',
      coexistToggleHint: '隐藏重复上下文与速率',
      inline5hFmt: function (pct, est) { return '5小时余 ' + (est ? '≈' : '') + pct + '%'; },
      inlineWeeklyFmt: function (pct, est) { return '周余 ' + (est ? '≈' : '') + pct + '%'; },
      usagePairFmt: function (rem, used, est) { return '余 ' + (est ? '≈' : '') + rem + '% / 用 ' + used + '%'; },
      ctxTitle: '上下文窗口',
      ctxUsed: '已使用',
      ctxRemaining: '剩余空间',
      ctxCacheReuse: '缓存复用上下文',
      ctxNewInput: '本步新增输入',
      ctxWaiting: '发送一轮对话后将自动显示本地上下文明细（绝不上传）',
      statsTitle: '会话统计',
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
      outputLbl: '输出',
      streaming: '流式',
      cacheHit: '缓存命中',
      modelTime: '模型用时',
      toolTime: '工具用时',
      ttft: '首 Token 延迟',
      statsWaiting: '暂无当前会话本地速率统计（数据仅留存本机，绝不上传）',
      driftWarn: '检测到未上报用量差额 / 疑似拼车消耗，请在网页端核对 6 席矩阵',
      reqGrantTitle: '申请单窗口临时提额',
      reqGrantBucketLabel: '目标配额窗口',
      reqGrantPlaceholder: '说明需要干什么（端到端加密，仅家庭成员可见）',
      reqGrantBtn: '+20% 发起表决',
      hideHudBtn: '隐藏输入框读数',
      refreshBtn: '刷新',
      voteModalTitle: '家庭临时提额民主表决',
      voteModalSub: '仅限有 Antigravity 权限的家庭成员可见，过半数同意即刻开放限额',
      voteReasonLabel: '申请用途：',
      voteProgressFmt: function (a, r, n) { return '已同意 ' + a + ' / 需过半 ' + r + ' 票（共 ' + n + ' 位成员）'; },
      voteApprove: '同意开放',
      voteReject: '拒绝',
      voteLater: '稍后',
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
      acctPrivacyTipOn: '关闭防窥隐匿',
      acctPrivacyTipOff: '开启防窥隐匿（遮蔽姓名与邮箱）',
      acctRefreshTip: '刷新当前账号配额',
      acctModeFamily: '家庭协同',
      acctModeBypass: '静默直通',
      acctModeRestricted: '受限零配额',
      acctModeLocal: '本地离线',
      acctNeedsRelogin: '需重新登录',
      acctPersonalZeroEgress: '非家庭号，切入后 0 上传',
      acctNoBuckets: '暂无缓存配额快照',
      acctEditAliasTip: '编辑本地别名',
      acctAliasPlaceholder: '例如：主号 / 副号 / 工作号',
      acctAliasSave: '保存',
      acctAliasCancel: '取消',
      acctFootGuide: '设置当前账号别名 / 添加账号引导',
      acctFootPreflight: '刷新安全预检',
      acctFootHide: '隐藏侧栏切换入口',
      // Switch Preflight Modal
      pfTitle: '合规切号安全预检确认',
      pfInspectTitle: '本地切号安全预检状态',
      pfZeroCredNote: '零凭据操作声明：本插件绝不提取、保存、修改或上传任何 Google OAuth 凭据，仅协助检查运行安全并引导使用官方账户菜单切换。',
      pfTargetFamilyNote: '家庭协同账号 · 切入登录后将自动恢复端到端加密配额同步。',
      pfTargetPersonalNote: '私人号静默直通（0 字节上传）· 切入后云同步自动物理断连，绝不采集或上传数据。',
      pfCheckTop: '顶层主对话空闲',
      pfCheckChild: '子代理与 Swarm 空闲',
      pfCheckLocks: '本地会话文件锁已释放',
      pfCheckPeers: '家庭他人无重型租约',
      pfStatusChecking: '检测中…',
      pfStatusPass: '已通过',
      pfStatusRunningFmt: function (n) { return n + ' 项运行中'; },
      pfStatusLocksFmt: function (n) { return n + ' 个锁占用'; },
      pfStatusLeasesFmt: function (n) { return n + ' 个租约活跃'; },
      pfSummarySafe: '4 项安全指标全部通过，可安全通过官方账户菜单切换。',
      pfSummaryBlocked: '检测到活跃任务或租约，建议等待结束后再退出当前账号。',
      pfSummaryPending: '正在读取本机实时运行状态，请稍候或点击重新检测。',
      pfStepsTitle: '官方合规切号步骤',
      pfSteps: [
        '核对上方 4 项安全预检均为「已通过」，防止中断正在进行的对话或 Swarm 子代理。',
        '点击下方「触发官方账户菜单」（或点击左下角官方设置图标），退出当前 Google 账号。',
        '在 Antigravity 官方登录流程中登入目标账号，插件将自动更新本地只读快照（私人号 0 上传直通）。',
      ],
      pfRecheckBtn: '重新检测',
      pfOpenMenuBtn: '触发官方账户菜单',
      pfCancelBtn: '关闭',
      // Add Account & Alias Guide Modal
      guideTitle: '账号别名与添加账号引导',
      guideAliasSection: '当前账号本地别名（仅留存本机，绝不上传）',
      guideAliasUnavailable: '请先刷新生成当前账号的本地快照后，即可为其设置本地别名标签。',
      guideSavedSection: '已缓存的本地账号快照',
      guideRemoveBtn: '移出缓存',
      guideStepsTitle: '如何合规添加第二个账号',
      guideSteps: [
        '使用 Antigravity 官方账户菜单退出当前账号，并登录你想纳管的另一 Google 账号。',
        '登录完成后等待数秒或点击刷新，插件会自动在本机生成只读配额摘要（不含任何 OAuth 令牌）。',
        '若该账号为非家庭私人号，插件自动进入静默直通模式（0 字节上传）。',
      ],
      genericPool: 'Antigravity 配额池',
      thirdPartyPrefix: '第三方模型 ',
      win5hFull: '（5小时限额）',
      winWeeklyFull: '（周限额，7天滚动）',
      win5hShort: ' 5小时',
      winWeeklyShort: ' 周限额',
      bucketsFull: {
        'gemini-5h': 'Gemini 模型（5小时限额）',
        'gemini-weekly': 'Gemini 模型（周限额，7天滚动）',
        '3p-5h': 'Claude / GPT 第三方模型（5小时限额）',
        '3p-weekly': 'Claude / GPT 第三方模型（周限额，7天滚动）',
        'argon-5h': '前沿实验模型（5小时限额）',
        'argon-weekly': '前沿实验模型（周限额，7天滚动）',
      },
      bucketsShort: {
        'gemini-5h': 'Gemini 5小时',
        'gemini-weekly': 'Gemini 周限额',
        '3p-5h': 'Claude/GPT 5小时',
        '3p-weekly': 'Claude/GPT 周限额',
        'argon-5h': '前沿模型 5小时',
        'argon-weekly': '前沿模型 周限额',
      },
    },
    en: {
      quotaTitle: 'Antigravity Family Quota',
      quotaSub: 'Excludes Flow credits / No auto-downgrade',
      localOnlyBadge: 'Local-Only · Never Uploaded',
      noData: 'Standby',
      bypass: 'Bypass',
      locked: 'Locked',
      currentModelTag: 'Active model',
      coexistToggleLabel: 'Powertools Compact Mode',
      coexistToggleHint: 'Hide duplicate context & speed',
      inline5hFmt: function (pct, est) { return '5h ' + (est ? '≈' : '') + pct + '%'; },
      inlineWeeklyFmt: function (pct, est) { return '7d ' + (est ? '≈' : '') + pct + '%'; },
      usagePairFmt: function (rem, used, est) { return (est ? '≈' : '') + rem + '% left / ' + used + '% used'; },
      ctxTitle: 'Context Window',
      ctxUsed: 'Used',
      ctxRemaining: 'Remaining',
      ctxCacheReuse: 'Cache Reused Context',
      ctxNewInput: 'New Input This Step',
      ctxWaiting: 'Local context breakdown appears after a turn (never uploaded)',
      statsTitle: 'Session Stats',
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
      outputLbl: 'Out',
      streaming: 'Stream',
      cacheHit: 'Cache Hit',
      modelTime: 'Model Time',
      toolTime: 'Tool Time',
      ttft: 'TTFT Latency',
      statsWaiting: 'No local session telemetry yet (stays strictly on-device)',
      driftWarn: 'Unattributed pool drop detected — inspect the 6-seat matrix on Web',
      reqGrantTitle: 'Request Window Temp Override',
      reqGrantBucketLabel: 'Target quota window',
      reqGrantPlaceholder: 'What is this for? (E2EE, authorized members only)',
      reqGrantBtn: '+20% Request Vote',
      hideHudBtn: 'Hide Input HUD',
      refreshBtn: 'Refresh',
      voteModalTitle: 'Family Temp Quota Majority Vote',
      voteModalSub: 'Visible to authorized members only; majority approval opens the ceiling immediately',
      voteReasonLabel: 'Purpose: ',
      voteProgressFmt: function (a, r, n) { return a + ' approved / ' + r + ' needed (' + n + ' authorized)'; },
      voteApprove: 'Approve',
      voteReject: 'Reject',
      voteLater: 'Later',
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
      acctPrivacyTipOn: 'Disable privacy masking',
      acctPrivacyTipOff: 'Mask names & emails',
      acctRefreshTip: 'Refresh current account quota',
      acctModeFamily: 'Family Sync',
      acctModeBypass: 'Silent Bypass',
      acctModeRestricted: 'Restricted',
      acctModeLocal: 'Local Offline',
      acctNeedsRelogin: 'Re-login',
      acctPersonalZeroEgress: 'Personal account · 0 egress',
      acctNoBuckets: 'No cached quota snapshot yet',
      acctEditAliasTip: 'Edit local alias',
      acctAliasPlaceholder: 'e.g. Primary / Backup / Work',
      acctAliasSave: 'Save',
      acctAliasCancel: 'Cancel',
      acctFootGuide: 'Set Alias / Add Account Guide',
      acctFootPreflight: 'Refresh Switch Preflight',
      acctFootHide: 'Hide Sidebar Switcher',
      // Switch Preflight Modal
      pfTitle: 'Compliant Switch Safety Preflight',
      pfInspectTitle: 'Local Switch Safety Preflight',
      pfZeroCredNote: 'Zero-credential guarantee: this plugin never reads, stores, alters, or uploads Google OAuth credentials. Switching uses Antigravity official Sign-Out / Sign-In only.',
      pfTargetFamilyNote: 'Family account · E2EE quota sync resumes automatically after official sign-in.',
      pfTargetPersonalNote: 'Personal silent bypass (0 bytes uploaded) · Cloud sync stays physically disconnected.',
      pfCheckTop: 'Top-level conversations idle',
      pfCheckChild: 'Subagents & Swarm idle',
      pfCheckLocks: 'Local session file locks clear',
      pfCheckPeers: 'No active peer heavy leases',
      pfStatusChecking: 'Checking...',
      pfStatusPass: 'Clear',
      pfStatusRunningFmt: function (n) { return n + ' running'; },
      pfStatusLocksFmt: function (n) { return n + ' locked'; },
      pfStatusLeasesFmt: function (n) { return n + ' active'; },
      pfSummarySafe: 'All 4 safety checks passed. Safe to switch via the official account menu.',
      pfSummaryBlocked: 'Active local runs or peer leases detected. Wait until clear before signing out.',
      pfSummaryPending: 'Reading live local execution state. Wait a moment or click Re-check.',
      pfStepsTitle: 'Official Switch Steps',
      pfSteps: [
        'Confirm all 4 preflight indicators above are Clear so running turns or Swarms are not interrupted.',
        'Click Open Official Account Menu below (or Antigravity Settings at bottom-left) and sign out.',
        'Sign in to your target account through the official flow. Local read-only snapshots update automatically.',
      ],
      pfRecheckBtn: 'Re-check',
      pfOpenMenuBtn: 'Open Official Account Menu',
      pfCancelBtn: 'Close',
      // Add Account & Alias Guide Modal
      guideTitle: 'Account Alias & Add Guide',
      guideAliasSection: 'Active Account Local Alias (on-device only, never uploaded)',
      guideAliasUnavailable: 'Refresh once to cache the active account snapshot before setting a local alias.',
      guideSavedSection: 'Cached Local Account Snapshots',
      guideRemoveBtn: 'Remove',
      guideStepsTitle: 'How to Add Another Account Safely',
      guideSteps: [
        'Sign out via Antigravity official account menu and sign in with another Google account.',
        'Wait a few seconds or click Refresh to cache its read-only quota snapshot locally (zero OAuth tokens stored).',
        'Non-family personal accounts stay in Silent Bypass automatically with 0 bytes uploaded.',
      ],
      genericPool: 'Antigravity Quota Pool',
      thirdPartyPrefix: 'Third-Party ',
      win5hFull: ' (5-Hour Limit)',
      winWeeklyFull: ' (Weekly Limit, 7d)',
      win5hShort: ' 5h',
      winWeeklyShort: ' Weekly',
      bucketsFull: {
        'gemini-5h': 'Gemini · 5-Hour Limit',
        'gemini-weekly': 'Gemini · Weekly Limit (7d Rolling)',
        '3p-5h': 'Claude / GPT · 5-Hour Limit',
        '3p-weekly': 'Claude / GPT · Weekly Limit (7d Rolling)',
        'argon-5h': 'Frontier Lab · 5-Hour Limit',
        'argon-weekly': 'Frontier Lab · Weekly Limit (7d Rolling)',
      },
      bucketsShort: {
        'gemini-5h': 'Gemini 5h',
        'gemini-weekly': 'Gemini Weekly',
        '3p-5h': 'Claude/GPT 5h',
        '3p-weekly': 'Claude/GPT Weekly',
        'argon-5h': 'Frontier 5h',
        'argon-weekly': 'Frontier Weekly',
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
    },
    summary: null,
    localTelemetry: null,
    accountProfiles: null,
    switchPreflight: null,
    pendingGrants: [],
    reconciliation: [],
  };

  var activePopover = null; // 'quota' | 'context' | 'stats' | 'account' | null
  var activeAnchorEl = null;
  var activeTriggerKey = '';
  var activeConversationId = '';
  var activeModelBucketId = '';
  var activeModal = null; // { kind: 'switch', profile: obj | null } | { kind: 'add-guide' } | null
  var acctWinMode = '5h'; // '5h' | 'weekly'
  var acctGeminiOnly = false;
  var acctPrivacyMode = false;
  var acctRefreshing = false;
  var quotaRefreshing = false;
  var editingAliasKey = null;
  var draftGrantBucket = '';
  var draftGrantReason = '';
  var dismissedGrantIds = Object.create(null);
  var observer = null;
  var syncScheduled = false;
  var spinTimers = [];
  var disposed = false;

  function sendToHost(payload) {
    try {
      if (typeof window.__agyFcSend === 'function') {
        window.__agyFcSend(JSON.stringify(payload));
      }
    } catch (_) {
      // Ignore if host binding is momentarily unavailable
    }
  }

  function getCopy() {
    return COPY[state.locale === 'en' ? 'en' : 'zh-CN'];
  }

  function isFlowBucket(bucketId) {
    return String(bucketId || '').toLowerCase().indexOf('flow') !== -1;
  }

  function isWeeklyBucket(bucketId, windowHint) {
    var w = String(windowHint || '').toLowerCase();
    var id = String(bucketId || '').toLowerCase();
    return w === 'weekly' || w === '7d' || id.indexOf('weekly') !== -1 || /-7d$/.test(id);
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
    return Math.max(0, Math.min(100, Math.round(n)));
  }

  function tierForRemainingPct(remainingPct, locked) {
    if (locked) return TIERS[0];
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
    if (typeof syncedAtMs !== 'number' || !isFinite(syncedAtMs) || syncedAtMs <= 0) return '';
    var t = getCopy();
    var diffSec = Math.max(0, Math.floor((Date.now() - syncedAtMs) / 1000));
    if (diffSec < 60) return t.relJustNow;
    var diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return t.relMinAgo(diffMin);
    var diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return t.relHourAgo(diffHr);
    return t.relDayAgo(Math.floor(diffHr / 24));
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
    var mins = Math.floor(totalSec / 60);
    var secs = Math.round(totalSec % 60);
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

  function maskEmail(email) {
    var raw = String(email || '').trim();
    if (!raw) return '';
    var at = raw.indexOf('@');
    if (at <= 0) return '***';
    return raw.charAt(0) + '***' + raw.slice(at);
  }

  function avatarInitial(name, email) {
    var src = String(name || email || 'A').trim();
    var chars = Array.from(src);
    return (chars[0] || 'A').toUpperCase();
  }

  function formatPlanLabel(planTier) {
    var raw = String(planTier || '').trim();
    if (!raw) return '';
    var low = raw.toLowerCase();
    if (low.indexOf('ultra') !== -1) return low.indexOf('5x') !== -1 ? 'Ultra 5x' : 'Ultra';
    if (low.indexOf('pro') !== -1) return 'Pro';
    if (low.indexOf('free') !== -1) return 'Free';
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
    return makeIcon([
      { d: 'M13.5 8 A5.5 5.5 0 1 1 11.9 4.1' },
      { d: 'M12.2 1.9 V4.5 H9.6' },
    ], size || 14);
  }

  function iconChevronVertical(size) {
    return makeIcon([
      { d: 'M5.2 6.2 L8 3.4 L10.8 6.2' },
      { d: 'M5.2 9.8 L8 12.6 L10.8 9.8' },
    ], size || 14);
  }

  function iconCheckCircle(size) {
    return makeIcon([
      { tag: 'circle', cx: 8, cy: 8, r: 6 },
      { d: 'M5.4 8.2 L7.2 10 L10.8 6.2' },
    ], size || 15);
  }

  function iconAlertTriangle(size) {
    return makeIcon([
      { d: 'M8 2.2 L14.2 13.2 H1.8 Z' },
      { d: 'M8 6.2 V9.4' },
      { d: 'M8 11.4 H8.01' },
    ], size || 14);
  }

  function iconShieldCheck(size) {
    return makeIcon([
      { d: 'M8 1.8 L13.2 3.9 V7.9 C13.2 11.1 11 13.3 8 14.4 C5 13.3 2.8 11.1 2.8 7.9 V3.9 Z' },
      { d: 'M5.7 8.1 L7.3 9.7 L10.5 6.4' },
    ], size || 16);
  }

  function iconEdit(size) {
    return makeIcon([
      { d: 'M10.8 2.8 L13.2 5.2 L5.4 13 H3 V10.6 Z' },
      { d: 'M9.2 4.4 L11.6 6.8' },
    ], size || 13);
  }

  function iconUserPlus(size) {
    return makeIcon([
      { tag: 'circle', cx: 6.2, cy: 5.2, r: 2.5 },
      { d: 'M2 13.2 C2.4 10.6 4.1 9.4 6.2 9.4 C8.3 9.4 10 10.6 10.4 13.2' },
      { d: 'M12.5 5.4 V9.6' },
      { d: 'M10.4 7.5 H14.6' },
    ], size || 14);
  }

  function iconEyeHide(size) {
    return iconEye(true, size || 14);
  }

  function iconClose(size) {
    return makeIcon([
      { d: 'M4 4 L12 12' },
      { d: 'M12 4 L4 12' },
    ], size || 14);
  }

  function iconClock(size) {
    return makeIcon([
      { tag: 'circle', cx: 8, cy: 8, r: 5.8 },
      { d: 'M8 4.8 V8.2 L10.3 9.6' },
    ], size || 12);
  }

  function iconTrash(size) {
    return makeIcon([
      { d: 'M2.8 4.5 H13.2' },
      { d: 'M6 4.5 V2.8 H10 V4.5' },
      { d: 'M4.5 4.5 L5.1 13.2 H10.9 L11.5 4.5' },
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

  function scheduleSpinReset(fn) {
    var id = setTimeout(function () {
      var idx = spinTimers.indexOf(id);
      if (idx !== -1) spinTimers.splice(idx, 1);
      if (!disposed) fn();
    }, 620);
    spinTimers.push(id);
  }

  function ensureStyle(rootNode) {
    var hostRoot = rootNode && rootNode.nodeType === 11 ? rootNode : document;
    if (hostRoot.getElementById ? hostRoot.getElementById(STYLE_ID) : hostRoot.querySelector('#' + STYLE_ID)) return;
    var style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = [
      ':root{',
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
      '  --agyfc-font:"PingFang SC","Microsoft YaHei UI","Inter","Segoe UI",system-ui,-apple-system,sans-serif;',
      '}',
      '@media (prefers-color-scheme: light){:root{',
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
      '}}',
      '@keyframes agyfcSpin{from{transform:rotate(0deg);}to{transform:rotate(360deg);}}',
      '.agyfc-ico{display:inline-block;flex-shrink:0;vertical-align:middle;}',
      '.agyfc-is-spinning .agyfc-ico{animation:agyfcSpin 0.58s cubic-bezier(0.22,1,0.36,1);}',
      /* Inline borderless native composer toolbar readout */
      '.agyfc-hud-bar{display:inline-flex;align-items:center;gap:2px;flex-wrap:nowrap;flex-shrink:0;margin-left:4px;vertical-align:middle;font-family:var(--agyfc-font);font-size:12px;line-height:1;user-select:none;z-index:10;}',
      '.agyfc-inline-btn{appearance:none;display:inline-flex;align-items:center;gap:5px;height:26px;padding:0 7px;margin:0;border-radius:6px;border:1px solid transparent;background:transparent;color:var(--agyfc-inline-ink);font-family:var(--agyfc-font);font-size:12px;font-weight:500;line-height:1;font-variant-numeric:tabular-nums;white-space:nowrap;cursor:pointer;transition:background 130ms ease,border-color 130ms ease,color 130ms ease;}',
      '.agyfc-inline-btn:hover{background:var(--agyfc-inline-hover);}',
      '.agyfc-inline-btn[aria-expanded="true"]{background:var(--agyfc-inline-active);border-color:var(--agyfc-border);}',
      '.agyfc-inline-btn:focus-visible,.agyfc-icon-btn:focus-visible,.agyfc-btn:focus-visible,.agyfc-acct-trigger:focus-visible,.agyfc-acct-card:focus-visible,.agyfc-acct-foot-btn:focus-visible{outline:2px solid var(--agyfc-accent);outline-offset:1px;}',
      '.agyfc-dot{width:8px;height:8px;border-radius:50%;flex-shrink:0;display:inline-block;}',
      '.agyfc-speed-btn{color:var(--agyfc-inline-speed);}',
      '.agyfc-speed-val{font-weight:600;font-variant-numeric:tabular-nums;}',
      '.agyfc-vote-badge{display:inline-flex;align-items:center;justify-content:center;min-width:16px;height:16px;padding:0 4px;border-radius:999px;background:#BE123C;color:#FFF1F2;font-size:12px;font-weight:700;line-height:1;font-variant-numeric:tabular-nums;}',
      /* Popover shell */
      '.agyfc-popover{position:fixed;z-index:2147483000;box-sizing:border-box;width:420px;max-width:calc(100vw - 20px);max-height:calc(100vh - 28px);overflow:hidden;background:var(--agyfc-surface);color:var(--agyfc-ink);border:1px solid var(--agyfc-border-strong);border-radius:12px;box-shadow:var(--agyfc-shadow),var(--agyfc-inset);font-family:var(--agyfc-font);font-size:12.5px;line-height:1.45;display:flex;flex-direction:column;-webkit-font-smoothing:antialiased;}',
      '.agyfc-popover *{box-sizing:border-box;}',
      '.agyfc-pop-head{flex-shrink:0;padding:10px 14px;border-bottom:1px solid var(--agyfc-border);display:flex;align-items:flex-start;justify-content:space-between;gap:10px;}',
      '.agyfc-pop-title-col{display:flex;flex-direction:column;gap:2px;min-width:0;}',
      '.agyfc-pop-title{font-size:13.5px;font-weight:600;color:var(--agyfc-ink);letter-spacing:-0.015em;}',
      '.agyfc-pop-sub{font-size:12px;color:var(--agyfc-ink-meta);}',
      '.agyfc-pop-body{flex:1 1 auto;min-height:0;overflow-y:auto;padding:10px 14px;display:flex;flex-direction:column;gap:7px;}',
      '.agyfc-pop-foot{flex-shrink:0;padding:8px 14px;border-top:1px solid var(--agyfc-border);display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;}',
      '.agyfc-chip{display:inline-flex;align-items:center;gap:5px;height:22px;padding:0 7px;border-radius:4px;border:1px solid var(--agyfc-border);background:var(--agyfc-well);color:var(--agyfc-ink-2);font-size:12px;font-weight:500;white-space:nowrap;flex-shrink:0;font-variant-numeric:tabular-nums;}',
      '.agyfc-chip-teal{border-color:var(--agyfc-accent-border);background:var(--agyfc-accent-dim);color:var(--agyfc-accent);}',
      '.agyfc-chip-warn{border-color:rgba(249,115,22,0.4);background:rgba(249,115,22,0.12);color:#F97316;}',
      '.agyfc-tag-sm{display:inline-flex;align-items:center;height:19px;padding:0 5px;border-radius:3px;border:1px solid var(--agyfc-border);background:var(--agyfc-elevated);color:var(--agyfc-ink-2);font-size:12px;font-weight:500;line-height:1;white-space:nowrap;flex-shrink:0;}',
      '.agyfc-tag-teal{border-color:var(--agyfc-accent-border);background:var(--agyfc-accent-dim);color:var(--agyfc-accent);}',
      '.agyfc-tag-warn{border-color:rgba(249,115,22,0.42);background:rgba(249,115,22,0.13);color:#F97316;}',
      /* Machined bucket card & 16-segment precision tick bar */
      '.agyfc-bucket-card{background:var(--agyfc-well);border:1px solid var(--agyfc-border);border-radius:7px;padding:7px 10px;display:flex;flex-direction:column;gap:5px;}',
      '.agyfc-bucket-card.is-followed{border-color:var(--agyfc-accent-border);}',
      '.agyfc-bucket-head{display:flex;align-items:center;justify-content:space-between;gap:8px;min-width:0;}',
      '.agyfc-bucket-title-wrap{display:flex;align-items:center;gap:6px;min-width:0;flex:1;}',
      '.agyfc-bucket-name{font-size:12.5px;font-weight:600;color:var(--agyfc-ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
      '.agyfc-tick-track{display:grid;grid-template-columns:repeat(16,minmax(0,1fr));gap:2.5px;padding:2.5px;border-radius:4px;background:var(--agyfc-surface);border:1px solid var(--agyfc-border);}',
      '.agyfc-tick-seg{height:7px;border-radius:1.5px;background:var(--agyfc-tick-off);transition:background 140ms ease;}',
      '.agyfc-bucket-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12px;font-variant-numeric:tabular-nums;}',
      '.agyfc-bucket-usage{font-weight:600;white-space:nowrap;}',
      '.agyfc-bucket-used-muted{color:var(--agyfc-ink-meta);font-weight:400;}',
      '.agyfc-bucket-reset{color:var(--agyfc-ink-meta);text-align:right;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
      /* Coexist switch row */
      '.agyfc-switch-row{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:7px 10px;border-radius:6px;border:1px solid var(--agyfc-border);background:var(--agyfc-well);cursor:pointer;}',
      '.agyfc-switch-text{display:flex;flex-direction:column;gap:1px;min-width:0;}',
      '.agyfc-switch-label{font-size:12px;font-weight:500;color:var(--agyfc-ink);}',
      '.agyfc-switch-hint{font-size:12px;color:var(--agyfc-ink-meta);}',
      '.agyfc-switch{position:relative;width:32px;height:18px;border-radius:999px;border:1px solid var(--agyfc-border-strong);background:var(--agyfc-elevated);flex-shrink:0;transition:background 140ms ease,border-color 140ms ease;padding:0;cursor:pointer;}',
      '.agyfc-switch::after{content:"";position:absolute;top:2px;left:2px;width:12px;height:12px;border-radius:50%;background:var(--agyfc-ink-2);transition:transform 140ms ease,background 140ms ease;}',
      '.agyfc-switch[aria-checked="true"]{background:var(--agyfc-accent);border-color:var(--agyfc-accent);}',
      '.agyfc-switch[aria-checked="true"]::after{transform:translateX(14px);background:var(--agyfc-accent-ink);}',
      /* Drift alert & forms */
      '.agyfc-alert-box{display:flex;align-items:flex-start;gap:7px;padding:8px 10px;border-radius:6px;background:rgba(239,68,68,0.12);border:1px solid rgba(239,68,68,0.38);color:#F87171;font-size:12px;line-height:1.4;}',
      '.agyfc-grant-box{padding:8px 10px;border-radius:7px;background:var(--agyfc-well);border:1px solid var(--agyfc-border);display:flex;flex-direction:column;gap:6px;}',
      '.agyfc-field-label{font-size:12px;font-weight:500;color:var(--agyfc-ink-2);}',
      '.agyfc-input,.agyfc-select{width:100%;height:30px;padding:0 9px;border-radius:6px;border:1px solid var(--agyfc-border-strong);background:var(--agyfc-surface);color:var(--agyfc-ink);font-family:var(--agyfc-font);font-size:12px;outline:none;}',
      '.agyfc-input:focus,.agyfc-select:focus{border-color:var(--agyfc-accent);}',
      '.agyfc-btn{appearance:none;display:inline-flex;align-items:center;justify-content:center;gap:5px;height:29px;padding:0 10px;border-radius:6px;border:1px solid var(--agyfc-border-strong);background:var(--agyfc-elevated);color:var(--agyfc-ink);font-family:var(--agyfc-font);font-size:12px;font-weight:500;white-space:nowrap;cursor:pointer;transition:background 130ms ease,border-color 130ms ease,opacity 130ms ease;}',
      '.agyfc-btn:hover{border-color:var(--agyfc-accent-border);}',
      '.agyfc-btn-ghost{background:transparent;border-color:var(--agyfc-border);color:var(--agyfc-ink-2);}',
      '.agyfc-btn-ghost:hover{background:var(--agyfc-elevated);color:var(--agyfc-ink);}',
      '.agyfc-btn-primary{background:var(--agyfc-accent);border-color:var(--agyfc-accent);color:var(--agyfc-accent-ink);font-weight:600;}',
      '.agyfc-btn-primary:hover{opacity:0.92;border-color:var(--agyfc-accent);}',
      '.agyfc-btn-warn{background:rgba(249,115,22,0.14);border-color:rgba(249,115,22,0.46);color:#F97316;font-weight:600;}',
      '.agyfc-btn-danger{background:rgba(239,68,68,0.13);border-color:rgba(239,68,68,0.44);color:#EF4444;font-weight:600;}',
      '.agyfc-btn-sm{height:25px;padding:0 8px;font-size:12px;}',
      '.agyfc-icon-btn{appearance:none;width:26px;height:26px;padding:0;border-radius:5px;border:1px solid transparent;background:transparent;color:var(--agyfc-ink-2);display:inline-flex;align-items:center;justify-content:center;cursor:pointer;transition:background 130ms ease,color 130ms ease,border-color 130ms ease;}',
      '.agyfc-icon-btn:hover{background:var(--agyfc-elevated);color:var(--agyfc-ink);border-color:var(--agyfc-border);}',
      '.agyfc-icon-btn[aria-pressed="true"]{background:var(--agyfc-accent-dim);color:var(--agyfc-accent);border-color:var(--agyfc-accent-border);}',
      /* Context & Session Stats recessed wells */
      '.agyfc-well{background:var(--agyfc-well);border:1px solid var(--agyfc-border);border-radius:7px;padding:9px 10px;}',
      '.agyfc-kv{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:3px 0;font-size:12px;font-variant-numeric:tabular-nums;}',
      '.agyfc-kv-k{color:var(--agyfc-ink-2);}',
      '.agyfc-kv-v{color:var(--agyfc-ink);font-weight:600;text-align:right;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
      '.agyfc-kpi-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;}',
      '.agyfc-kpi-cell{background:var(--agyfc-well);border:1px solid var(--agyfc-border);border-radius:6px;padding:7px 9px;display:flex;flex-direction:column;gap:2px;font-variant-numeric:tabular-nums;}',
      '.agyfc-kpi-lbl{font-size:12px;color:var(--agyfc-ink-meta);}',
      '.agyfc-kpi-val{font-size:13.5px;font-weight:600;color:var(--agyfc-ink);}',
      '.agyfc-speed-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;}',
      '.agyfc-seg-bar{display:flex;width:100%;height:9px;border-radius:4px;overflow:hidden;background:var(--agyfc-surface);border:1px solid var(--agyfc-border);padding:1.5px;gap:1.5px;margin:7px 0 8px;}',
      '.agyfc-seg-part{height:100%;min-width:2px;border-radius:2px;}',
      '.agyfc-cat-row{display:grid;grid-template-columns:12px 1fr auto 48px;align-items:center;gap:7px;padding:3px 0;font-size:12px;font-variant-numeric:tabular-nums;}',
      '.agyfc-cat-swatch{width:9px;height:9px;border-radius:2px;}',
      '.agyfc-cat-label{color:var(--agyfc-ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
      '.agyfc-cat-tok{color:var(--agyfc-ink-meta);text-align:right;}',
      '.agyfc-cat-pct{color:var(--agyfc-ink);font-weight:600;text-align:right;}',
      '.agyfc-divider{height:1px;background:var(--agyfc-border);margin:2px 0;}',
      '.agyfc-chart-head{display:flex;justify-content:space-between;align-items:center;font-size:12px;color:var(--agyfc-ink-2);margin-bottom:6px;font-variant-numeric:tabular-nums;gap:6px;}',
      '.agyfc-chart-legend{display:flex;justify-content:space-between;align-items:center;font-size:12px;margin-top:5px;}',
      '.agyfc-chart-foot{display:flex;justify-content:space-between;align-items:center;font-size:12px;color:var(--agyfc-ink-meta);margin-top:6px;padding-top:6px;border-top:1px solid var(--agyfc-border);font-variant-numeric:tabular-nums;}',
      '.agyfc-stream-tag{padding:1px 6px;border-radius:3px;border:1px solid var(--agyfc-accent-border);background:var(--agyfc-accent-dim);color:var(--agyfc-accent);font-size:12px;font-weight:500;}',
      '.agyfc-empty-note{font-size:12.5px;color:var(--agyfc-ink-meta);padding:4px 0;}',
      /* Bottom-left sidebar floating account switcher trigger */
      '.agyfc-acct-trigger-wrap{width:100%;box-sizing:border-box;padding:2px 0;margin-bottom:2px;font-family:var(--agyfc-font);}',
      '.agyfc-acct-trigger{appearance:none;width:100%;box-sizing:border-box;display:flex;align-items:center;justify-content:space-between;gap:7px;padding:6px 8px;border-radius:8px;border:1px solid transparent;background:transparent;color:var(--agyfc-inline-ink);font-family:var(--agyfc-font);font-size:12px;text-align:left;cursor:pointer;transition:background 130ms ease,border-color 130ms ease;}',
      '.agyfc-acct-trigger.is-compact{padding:5px 7px;gap:6px;border-radius:6px;}',
      '.agyfc-acct-trigger:hover,.agyfc-acct-trigger[aria-expanded="true"]{background:var(--agyfc-inline-hover);border-color:var(--agyfc-border);}',
      '.agyfc-avatar{width:26px;height:26px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;background:var(--agyfc-elevated);border:1px solid var(--agyfc-border-strong);color:var(--agyfc-ink);font-size:12px;font-weight:600;flex-shrink:0;}',
      '.agyfc-avatar.is-sm{width:22px;height:22px;font-size:12px;}',
      '.agyfc-avatar.is-active{border-color:var(--agyfc-accent-border);background:var(--agyfc-accent-dim);color:var(--agyfc-accent);}',
      '.agyfc-acct-trig-info{min-width:0;flex:1 1 auto;display:flex;flex-direction:column;gap:2px;overflow:hidden;}',
      '.agyfc-acct-trig-row{display:flex;align-items:center;gap:4px;min-width:0;overflow:hidden;}',
      '.agyfc-acct-trig-name{flex:0 1 auto;min-width:2.2em;font-size:12.5px;font-weight:600;color:var(--agyfc-inline-ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
      '.agyfc-acct-trig-badge{display:inline-block;height:18px;padding:0 5px;border-radius:3px;border:1px solid var(--agyfc-border);background:var(--agyfc-elevated);color:var(--agyfc-ink-2);font-size:12px;font-weight:500;line-height:16px;white-space:nowrap;flex:0 10 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;}',
      '.agyfc-acct-trig-sub{font-size:12px;color:var(--agyfc-ink-meta);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1 1 auto;min-width:0;}',
      '.agyfc-acct-trig-pct{display:inline-flex;align-items:center;gap:4px;font-size:12px;font-weight:600;font-variant-numeric:tabular-nums;flex-shrink:0;white-space:nowrap;}',
      /* Account switcher floating popover */
      '.agyfc-acct-pop{width:356px;}',
      '.agyfc-acct-pop-head{flex-shrink:0;padding:8px 10px;border-bottom:1px solid var(--agyfc-border);display:flex;align-items:center;justify-content:space-between;gap:6px;}',
      '.agyfc-acct-head-l{display:flex;align-items:center;gap:5px;min-width:0;flex-wrap:wrap;}',
      '.agyfc-seg-ctrl{display:inline-flex;align-items:center;padding:2px;gap:2px;border-radius:5px;background:var(--agyfc-well);border:1px solid var(--agyfc-border);}',
      '.agyfc-seg-btn{appearance:none;height:22px;padding:0 8px;border-radius:3px;border:1px solid transparent;background:transparent;color:var(--agyfc-ink-2);font-family:var(--agyfc-font);font-size:12px;font-weight:500;cursor:pointer;white-space:nowrap;}',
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
      '.agyfc-acct-mail-row{display:flex;align-items:center;justify-content:space-between;gap:6px;font-size:12px;color:var(--agyfc-ink-meta);min-width:0;}',
      '.agyfc-acct-mail{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0;flex:1;}',
      '.agyfc-acct-sync{flex-shrink:0;white-space:nowrap;font-size:12px;color:var(--agyfc-ink-meta);}',
      '.agyfc-acct-status{display:inline-flex;align-items:center;gap:3px;flex-shrink:0;color:var(--agyfc-accent);}',
      '.agyfc-acct-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px 10px;}',
      '.agyfc-acct-slot{display:flex;flex-direction:column;gap:3px;min-width:0;}',
      '.agyfc-acct-slot.is-full{grid-column:1 / -1;}',
      '.agyfc-acct-slot-head{display:flex;align-items:center;justify-content:space-between;gap:4px;font-size:12px;font-variant-numeric:tabular-nums;}',
      '.agyfc-acct-slot-lbl{color:var(--agyfc-ink-2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
      '.agyfc-acct-slot-pct{font-weight:600;flex-shrink:0;}',
      '.agyfc-mini-track{width:100%;height:5px;border-radius:3px;background:var(--agyfc-mini-track);overflow:hidden;}',
      '.agyfc-mini-fill{height:100%;border-radius:3px;transition:width 140ms ease;}',
      '.agyfc-acct-slot-reset{display:flex;align-items:center;gap:3px;font-size:12px;color:var(--agyfc-ink-meta);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-variant-numeric:tabular-nums;}',
      '.agyfc-acct-slot-reset span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
      '.agyfc-acct-personal-note{grid-column:1 / -1;font-size:12px;color:var(--agyfc-ink-2);background:var(--agyfc-surface);border:1px solid var(--agyfc-border);border-radius:5px;padding:4px 7px;}',
      '.agyfc-alias-editor{display:flex;align-items:center;gap:5px;padding-top:2px;}',
      '.agyfc-acct-foot{flex-shrink:0;padding:5px 6px;border-top:1px solid var(--agyfc-border);display:flex;flex-direction:column;gap:2px;}',
      '.agyfc-acct-foot-btn{appearance:none;width:100%;height:30px;padding:0 8px;border-radius:6px;border:1px solid transparent;background:transparent;color:var(--agyfc-ink-2);font-family:var(--agyfc-font);font-size:12px;font-weight:500;display:flex;align-items:center;gap:8px;text-align:left;cursor:pointer;transition:background 120ms ease,color 120ms ease;}',
      '.agyfc-acct-foot-btn:hover{background:var(--agyfc-elevated);color:var(--agyfc-ink);}',
      /* Modals */
      '.agyfc-modal-backdrop{position:fixed;inset:0;z-index:2147483500;background:var(--agyfc-backdrop);display:flex;align-items:center;justify-content:center;padding:16px;font-family:var(--agyfc-font);}',
      '.agyfc-modal-backdrop *{box-sizing:border-box;}',
      '.agyfc-modal{width:428px;max-width:100%;max-height:calc(100vh - 36px);overflow-y:auto;background:var(--agyfc-surface);color:var(--agyfc-ink);border:1px solid var(--agyfc-border-strong);border-radius:12px;box-shadow:0 24px 58px rgba(0,0,0,0.68),var(--agyfc-inset);display:flex;flex-direction:column;}',
      '.agyfc-modal-head{padding:13px 16px;border-bottom:1px solid var(--agyfc-border);display:flex;align-items:center;justify-content:space-between;gap:10px;}',
      '.agyfc-modal-title-wrap{display:flex;align-items:center;gap:8px;min-width:0;color:var(--agyfc-accent);}',
      '.agyfc-modal-title{font-size:14px;font-weight:600;color:var(--agyfc-ink);letter-spacing:-0.015em;}',
      '.agyfc-modal-body{padding:14px 16px;display:flex;flex-direction:column;gap:10px;font-size:12.5px;}',
      '.agyfc-modal-foot{padding:11px 16px;border-top:1px solid var(--agyfc-border);display:flex;align-items:center;justify-content:flex-end;gap:8px;flex-wrap:wrap;}',
      '.agyfc-check-list{display:flex;flex-direction:column;gap:6px;}',
      '.agyfc-check-row{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:7px 10px;border-radius:6px;background:var(--agyfc-well);border:1px solid var(--agyfc-border);font-size:12.5px;}',
      '.agyfc-check-left{display:flex;align-items:center;gap:8px;min-width:0;color:var(--agyfc-ink);}',
      '.agyfc-check-state{font-size:12px;font-weight:600;white-space:nowrap;font-variant-numeric:tabular-nums;}',
      '.agyfc-info-note{padding:8px 10px;border-radius:6px;background:var(--agyfc-well);border:1px solid var(--agyfc-border);color:var(--agyfc-ink-2);font-size:12px;line-height:1.45;}',
      '.agyfc-info-note.is-teal{border-color:var(--agyfc-accent-border);background:var(--agyfc-accent-dim);color:var(--agyfc-ink);}',
      '.agyfc-info-note.is-warn{border-color:rgba(249,115,22,0.42);background:rgba(249,115,22,0.12);color:#F97316;}',
      '.agyfc-steps{margin:0;padding-left:18px;display:flex;flex-direction:column;gap:5px;font-size:12px;color:var(--agyfc-ink-2);line-height:1.5;}',
      '.agyfc-reason-card{padding:10px 11px;border-radius:7px;background:var(--agyfc-well);border:1px solid var(--agyfc-border);color:var(--agyfc-ink);font-size:12.5px;line-height:1.5;word-break:break-word;}',
      '.agyfc-saved-row{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 9px;border-radius:6px;background:var(--agyfc-well);border:1px solid var(--agyfc-border);}',
    ].join('\n');
    if (hostRoot === document) {
      (document.head || document.documentElement).appendChild(style);
    } else {
      hostRoot.appendChild(style);
    }
  }

  function collectBySelector(root, selector, out) {
    if (!root || !root.querySelectorAll) return;
    var matches = root.querySelectorAll(selector);
    for (var i = 0; i < matches.length; i++) {
      if (out.indexOf(matches[i]) === -1) out.push(matches[i]);
    }
    var all = root.querySelectorAll('*');
    for (var j = 0; j < all.length; j++) {
      if (all[j].shadowRoot) {
        collectBySelector(all[j].shadowRoot, selector, out);
      }
    }
  }

  function findFirstBySelector(root, selector) {
    if (!root || !root.querySelector) return null;
    var direct = root.querySelector(selector);
    if (direct) return direct;
    var all = root.querySelectorAll('*');
    for (var i = 0; i < all.length; i++) {
      if (all[i].shadowRoot) {
        var found = findFirstBySelector(all[i].shadowRoot, selector);
        if (found) return found;
      }
    }
    return null;
  }

  function removeBySelectorEverywhere(selector) {
    var nodes = [];
    collectBySelector(document, selector, nodes);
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
    } catch (_) {
      // Ignore read-only React fiber inspection failures
    }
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
      var locSources = [window.location.pathname || '', window.location.hash || '', window.location.search || ''];
      for (var k = 0; k < locSources.length; k++) {
        var hit = locSources[k].match(UUID_RE);
        if (hit) return hit[0];
      }
    } catch (_) {
      // Ignore location access error
    }
    return '';
  }

  function resolveTelemetryForConversation(cid) {
    var root = state.localTelemetry;
    if (!root || typeof root !== 'object') return null;
    var map = root.byConversation;
    if (cid && map && typeof map === 'object') {
      if (map[cid] && typeof map[cid] === 'object') return map[cid];
      var lower = cid.toLowerCase();
      if (map[lower] && typeof map[lower] === 'object') return map[lower];
      var keys = Object.keys(map);
      for (var i = 0; i < keys.length; i++) {
        if (keys[i].toLowerCase() === lower && map[keys[i]] && typeof map[keys[i]] === 'object') {
          return map[keys[i]];
        }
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

  function pickBucketForModel(modelLabel, buckets) {
    var low = String(modelLabel || '').trim().toLowerCase();
    if (low.indexOf('gemini') !== -1 || low.indexOf('neon') !== -1) {
      return findBucketById(buckets, 'gemini-5h') || findBucketById(buckets, 'gemini-weekly') || null;
    }
    if (
      low.indexOf('claude') !== -1 ||
      low.indexOf('gpt') !== -1 ||
      low.indexOf('opus') !== -1 ||
      low.indexOf('sonnet') !== -1 ||
      low.indexOf('haiku') !== -1 ||
      /(^|[^a-z0-9])o[13]([^a-z0-9]|$)/.test(low)
    ) {
      return findBucketById(buckets, '3p-5h') || findBucketById(buckets, '3p-weekly') || null;
    }
    if (state.summary && state.summary.primaryBucketId && !isFlowBucket(state.summary.primaryBucketId)) {
      return findBucketById(buckets, state.summary.primaryBucketId);
    }
    return buckets[0] || null;
  }

  function effectiveSummaryBucket(b) {
    var estimated = Boolean(b.likelyReset || (typeof b.resetAtMs === 'number' && b.resetAtMs > 0 && b.resetAtMs <= Date.now()));
    var rem = estimated ? 100 : clampPct(typeof b.remainingPercent === 'number' ? b.remainingPercent : 100);
    return {
      bucketId: b.bucketId,
      window: b.window,
      remainingPercent: rem,
      usedPercent: Math.max(0, 100 - rem),
      resetAtMs: typeof b.resetAtMs === 'number' ? b.resetAtMs : null,
      estimatedReset: estimated,
    };
  }

  function effectiveProfileSlot(slot) {
    if (!slot || typeof slot !== 'object') return null;
    var resetAtMs = typeof slot.resetAtMs === 'number' && isFinite(slot.resetAtMs) && slot.resetAtMs > 0 ? slot.resetAtMs : null;
    var estimated = Boolean(resetAtMs !== null && resetAtMs <= Date.now());
    var rawPct =
      typeof slot.remainingPpm === 'number' && isFinite(slot.remainingPpm)
        ? (slot.remainingPpm / 1000000) * 100
        : typeof slot.remainingPercent === 'number' && isFinite(slot.remainingPercent)
          ? slot.remainingPercent
          : 100;
    return {
      bucketId: String(slot.bucketId || ''),
      window: slot.window || (isWeeklyBucket(slot.bucketId, '') ? 'weekly' : '5h'),
      pct: estimated ? 100 : clampPct(rawPct),
      resetAtMs: resetAtMs,
      estimatedReset: estimated,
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
      list.push({
        profileKey: key,
        synthetic: false,
        isActive: isAct,
        displayName: String(p.displayName || '').trim() || t.acctCurrentFallback,
        email: String(p.email || '').trim(),
        planTier: String(p.planTier || '').trim(),
        alias: String(p.alias || '').trim(),
        isFamilyAccount: p.isFamilyAccount !== false && p.mode !== 'personal_bypass',
        mode: isAct && summary && summary.mode ? summary.mode : String(p.mode || 'local_only'),
        needsRelogin: Boolean(p.needsRelogin),
        syncedAtMs: isAct && summary && typeof summary.updatedAtMs === 'number' ? summary.updatedAtMs : Number(p.syncedAtMs) || 0,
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
        isFamilyAccount: sMode === 'personal_bypass' ? false : isFam || sMode === 'local_standby' || sMode === 'local_only',
        mode: sMode,
        needsRelogin: false,
        syncedAtMs: summary && typeof summary.updatedAtMs === 'number' ? summary.updatedAtMs : 0,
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
    if (!profile.isFamilyAccount || profile.mode === 'personal_bypass') {
      return { text: t.acctModeBypass, cls: 'agyfc-tag-sm' };
    }
    if (profile.mode === 'restricted_family') {
      return { text: t.acctModeRestricted, cls: 'agyfc-tag-sm agyfc-tag-warn' };
    }
    if (profile.mode === 'authorized_family' || profile.mode === 'family_synced') {
      return { text: t.acctModeFamily, cls: 'agyfc-tag-sm agyfc-tag-teal' };
    }
    return { text: t.acctModeLocal, cls: 'agyfc-tag-sm' };
  }

  function getActivePrimary5hSummary(profile) {
    var summary = state.summary;
    if (summary && summary.personalBypass) {
      return { color: '#64748B', pctText: getCopy().bypass };
    }
    if (summary && summary.zeroCreditBurnLocked) {
      return { color: '#BE123C', pctText: getCopy().locked };
    }
    if (profile && Array.isArray(profile.buckets) && profile.buckets.length > 0) {
      var minSlot = null;
      for (var i = 0; i < profile.buckets.length; i++) {
        var eff = effectiveProfileSlot(profile.buckets[i]);
        if (!eff || isFlowBucket(eff.bucketId)) continue;
        if (!isWeeklyBucket(eff.bucketId, eff.window)) {
          if (!minSlot || eff.pct < minSlot.pct) minSlot = eff;
        }
      }
      if (minSlot) {
        return {
          color: tierForRemainingPct(minSlot.pct, false).color,
          pctText: (minSlot.estimatedReset ? '≈' : '') + minSlot.pct + '%',
        };
      }
    }
    if (summary && typeof summary.primaryPercent === 'number') {
      var pct = clampPct(summary.primaryPercent);
      return { color: tierForRemainingPct(pct, false).color, pctText: pct + '%' };
    }
    return { color: '#64748B', pctText: '--' };
  }

  function getActionablePendingGrants() {
    if (!Array.isArray(state.pendingGrants)) return [];
    return state.pendingGrants.filter(function (g) {
      return g && g.status === 'pending' && !g.myVote && !dismissedGrantIds[g.grantId];
    });
  }

  function isEditingInside(container) {
    if (!container) return false;
    var active = document.activeElement;
    if (!active || !container.contains(active)) return false;
    var tag = String(active.tagName || '').toUpperCase();
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
  }

  function updateExpandedAttrs() {
    var all = [];
    collectBySelector(document, '[data-agyfc-trigger-key]', all);
    for (var i = 0; i < all.length; i++) {
      var isOpen = Boolean(activePopover && all[i].getAttribute('data-agyfc-trigger-key') === activeTriggerKey);
      all[i].setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    }
  }

  function closePopover() {
    activePopover = null;
    activeAnchorEl = null;
    activeTriggerKey = '';
    editingAliasKey = null;
    var old = document.querySelector('[data-agyfc-root="popover"]');
    if (old && old.parentNode) old.parentNode.removeChild(old);
    updateExpandedAttrs();
  }

  function popoverWidthForKind(kind) {
    if (kind === 'account') return 356;
    if (kind === 'quota') return 420;
    return 344;
  }

  function positionPopover(pop, anchorEl, kind) {
    var targetW = Math.min(popoverWidthForKind(kind), Math.max(240, window.innerWidth - 20));
    pop.style.width = targetW + 'px';
    var anchor = anchorEl && anchorEl.isConnected ? anchorEl : activeTriggerKey ? findFirstBySelector(document, '[data-agyfc-trigger-key="' + activeTriggerKey + '"]') : null;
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

    var head = el('div', 'agyfc-pop-head');
    var titleCol = el('div', 'agyfc-pop-title-col');
    titleCol.appendChild(el('div', 'agyfc-pop-title', t.quotaTitle));
    titleCol.appendChild(el('div', 'agyfc-pop-sub', t.quotaSub));
    head.appendChild(titleCol);

    var tierChip = el('span', 'agyfc-chip');
    var tDot = el('span', 'agyfc-dot');
    tDot.style.background = primaryTier.color;
    tierChip.appendChild(tDot);
    tierChip.appendChild(el('span', '', primaryTier.id + ' · ' + (state.locale === 'en' ? primaryTier.en : primaryTier.zh)));
    tierChip.style.color = primaryTier.color;
    tierChip.style.borderColor = primaryTier.color;
    head.appendChild(tierChip);
    pop.appendChild(head);

    var body = el('div', 'agyfc-pop-body');

    var hasDrift = Array.isArray(state.reconciliation) && state.reconciliation.some(function (r) {
      return r && (r.status === 'alert_unattributed' || r.status === 'alert_ghost_drop');
    });
    if (hasDrift) {
      var drift = el('div', 'agyfc-alert-box');
      drift.appendChild(iconAlertTriangle(15));
      drift.appendChild(el('span', '', t.driftWarn));
      body.appendChild(drift);
    }

    if (summary && summary.personalBypass) {
      body.appendChild(el('div', 'agyfc-info-note', t.pfTargetPersonalNote));
    } else if (!buckets.length) {
      body.appendChild(el('div', 'agyfc-empty-note', t.noData));
    } else {
      for (var i = 0; i < buckets.length; i++) {
        var eff = effectiveSummaryBucket(buckets[i]);
        var tier = tierForRemainingPct(eff.remainingPercent, Boolean(summary && summary.zeroCreditBurnLocked && eff.remainingPercent <= 1));
        var isFollowed = Boolean(activeModelBucketId && String(eff.bucketId).toLowerCase() === activeModelBucketId.toLowerCase());
        var card = el('div', isFollowed ? 'agyfc-bucket-card is-followed' : 'agyfc-bucket-card');

        var bHead = el('div', 'agyfc-bucket-head');
        var bTitleWrap = el('div', 'agyfc-bucket-title-wrap');
        var nameEl = el('span', 'agyfc-bucket-name', formatBucketTitle(eff.bucketId, 'full'));
        nameEl.title = formatBucketTitle(eff.bucketId, 'full');
        bTitleWrap.appendChild(nameEl);
        if (isFollowed) {
          bTitleWrap.appendChild(el('span', 'agyfc-tag-sm agyfc-tag-teal', t.currentModelTag));
        }
        bHead.appendChild(bTitleWrap);

        var bTier = el('span', 'agyfc-tag-sm', tier.id + ' ' + (state.locale === 'en' ? tier.en : tier.zh));
        bTier.style.color = tier.color;
        bTier.style.borderColor = tier.color;
        bHead.appendChild(bTier);
        card.appendChild(bHead);

        card.appendChild(makeTickBar(eff.remainingPercent, tier.color, 16));

        var bFoot = el('div', 'agyfc-bucket-foot');
        var usage = el('span', 'agyfc-bucket-usage');
        var remSpan = el('span', '', state.locale === 'en' ? (eff.estimatedReset ? '≈' : '') + eff.remainingPercent + '% left' : '余 ' + (eff.estimatedReset ? '≈' : '') + eff.remainingPercent + '%');
        remSpan.style.color = tier.color;
        var usedSpan = el('span', 'agyfc-bucket-used-muted', state.locale === 'en' ? ' / ' + eff.usedPercent + '% used' : ' / 用 ' + eff.usedPercent + '%');
        usage.appendChild(remSpan);
        usage.appendChild(usedSpan);

        var resetInfo = formatDualReset(eff.resetAtMs, eff.estimatedReset);
        var resetEl = el('span', 'agyfc-bucket-reset', resetInfo.full);
        resetEl.title = resetInfo.full;
        bFoot.appendChild(usage);
        bFoot.appendChild(resetEl);
        card.appendChild(bFoot);
        body.appendChild(card);
      }
    }

    // Compact toggle for Powertools coexist mode
    var coexistOn = state.settings.composerCoexistCompact !== false;
    var swRow = el('div', 'agyfc-switch-row');
    var swText = el('div', 'agyfc-switch-text');
    swText.appendChild(el('span', 'agyfc-switch-label', t.coexistToggleLabel));
    swText.appendChild(el('span', 'agyfc-switch-hint', t.coexistToggleHint));
    var swBtn = el('button', 'agyfc-switch');
    swBtn.type = 'button';
    swBtn.setAttribute('role', 'switch');
    swBtn.setAttribute('aria-checked', coexistOn ? 'true' : 'false');
    swBtn.setAttribute('aria-label', t.coexistToggleLabel);
    var toggleCoexist = function (ev) {
      ev.stopPropagation();
      var next = state.settings.composerCoexistCompact === false;
      state.settings.composerCoexistCompact = next;
      sendToHost({ action: 'set_settings', composerCoexistCompact: next });
      syncDom();
      rerenderActivePopover();
    };
    swRow.addEventListener('click', toggleCoexist);
    swRow.appendChild(swText);
    swRow.appendChild(swBtn);
    body.appendChild(swRow);

    // Quick E2EE temporary override request (authorized family mode)
    if (summary && summary.mode === 'authorized_family') {
      var grantBox = el('div', 'agyfc-grant-box');
      grantBox.appendChild(el('div', 'agyfc-field-label', t.reqGrantTitle));

      var bucketSelect = el('select', 'agyfc-select');
      bucketSelect.setAttribute('aria-label', t.reqGrantBucketLabel);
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
      for (var oi = 0; oi < optionIds.length; oi++) {
        var opt = document.createElement('option');
        opt.value = optionIds[oi];
        opt.textContent = formatBucketTitle(optionIds[oi], 'full');
        if (optionIds[oi] === defaultBucket) opt.selected = true;
        bucketSelect.appendChild(opt);
      }
      bucketSelect.addEventListener('change', function () {
        draftGrantBucket = bucketSelect.value;
      });
      grantBox.appendChild(bucketSelect);

      var reasonInput = el('input', 'agyfc-input');
      reasonInput.type = 'text';
      reasonInput.maxLength = 160;
      reasonInput.placeholder = t.reqGrantPlaceholder;
      reasonInput.value = draftGrantReason;
      reasonInput.addEventListener('input', function () {
        draftGrantReason = reasonInput.value;
      });
      grantBox.appendChild(reasonInput);

      var reqBtn = el('button', 'agyfc-btn agyfc-btn-primary', t.reqGrantBtn);
      reqBtn.type = 'button';
      reqBtn.addEventListener('click', function () {
        sendToHost({
          action: 'request_grant',
          bucketId: bucketSelect.value || defaultBucket,
          extraPpm: 200000,
          reason: reasonInput.value.trim(),
        });
        draftGrantReason = '';
        draftGrantBucket = '';
        closePopover();
      });
      grantBox.appendChild(reqBtn);
      body.appendChild(grantBox);
    }

    pop.appendChild(body);

    var foot = el('div', 'agyfc-pop-foot');
    var refreshBtn = el('button', quotaRefreshing ? 'agyfc-btn agyfc-is-spinning' : 'agyfc-btn');
    refreshBtn.type = 'button';
    refreshBtn.appendChild(iconRefresh(13));
    refreshBtn.appendChild(el('span', '', t.refreshBtn));
    refreshBtn.addEventListener('click', function () {
      quotaRefreshing = true;
      rerenderActivePopover();
      sendToHost({ action: 'refresh' });
      scheduleSpinReset(function () {
        quotaRefreshing = false;
        if (activePopover === 'quota') rerenderActivePopover();
      });
    });
    var hideBtn = el('button', 'agyfc-btn agyfc-btn-ghost', t.hideHudBtn);
    hideBtn.type = 'button';
    hideBtn.addEventListener('click', function () {
      state.settings.composerHudEnabled = false;
      sendToHost({ action: 'set_settings', composerHudEnabled: false });
      closePopover();
      removeBySelectorEverywhere('[data-agyfc-root="hud-bar"]');
    });
    foot.appendChild(refreshBtn);
    foot.appendChild(hideBtn);
    pop.appendChild(foot);
  }

  function renderContextPopover(pop) {
    var t = getCopy();
    var head = el('div', 'agyfc-pop-head');
    head.appendChild(el('span', 'agyfc-pop-title', t.ctxTitle));
    head.appendChild(el('span', 'agyfc-chip agyfc-chip-teal', t.localOnlyBadge));
    pop.appendChild(head);

    var body = el('div', 'agyfc-pop-body');
    var tel = resolveTelemetryForConversation(activeConversationId);
    var ctx = tel && tel.contextWindow;
    if (!ctx) {
      body.appendChild(el('div', 'agyfc-empty-note', t.ctxWaiting));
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
    head.appendChild(el('span', 'agyfc-chip agyfc-chip-teal', t.localOnlyBadge));
    pop.appendChild(head);

    var body = el('div', 'agyfc-pop-body');
    var tel = resolveTelemetryForConversation(activeConversationId);
    if (!tel) {
      body.appendChild(el('div', 'agyfc-empty-note', t.statsWaiting));
      pop.appendChild(body);
      return;
    }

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
    kpiGrid.appendChild(makeKpi(t.cumTokens, fmtTokens(tel.cumulativeTokens || 0)));
    kpiGrid.appendChild(makeKpi(t.apiCost, '$' + Number(tel.apiReferenceCostUsd || 0).toFixed(2)));
    kpiGrid.appendChild(makeKpi(t.cacheHit, Number(tel.cacheHitPct || 0).toFixed(1) + '%', '#38BDF8'));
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
      var avgStr = tel.avgSpeedTps != null ? Number(tel.avgSpeedTps).toFixed(1) : '0.0';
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
      foot.appendChild(el('span', '', t.outputLbl + ' ' + fmtTokens(tel.latestOutputTokens || 0) + ' · TTFT ' + ttftStr));
      foot.appendChild(el('span', 'agyfc-stream-tag', t.streaming));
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
    addKv(t.modelTime, fmtDuration(tel.modelTimeMs || 0, t));
    addKv(t.toolTime, fmtDuration(tel.toolTimeMs || 0, t));
    addKv(t.ttft, tel.firstTokenLatencyMs != null ? fmtDuration(tel.firstTokenLatencyMs, t) : '--');
    body.appendChild(metaWell);

    pop.appendChild(body);
  }

  function selectAccountCardSlots(profile) {
    var map = Object.create(null);
    var raw = Array.isArray(profile.buckets) ? profile.buckets : [];
    for (var i = 0; i < raw.length; i++) {
      var eff = effectiveProfileSlot(raw[i]);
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
      rerenderActivePopover();
    });
    var btnW = el('button', !acctGeminiOnly && acctWinMode === 'weekly' ? 'agyfc-seg-btn is-active' : 'agyfc-seg-btn', t.acctWinWeekly);
    btnW.type = 'button';
    btnW.setAttribute('aria-pressed', !acctGeminiOnly && acctWinMode === 'weekly' ? 'true' : 'false');
    btnW.addEventListener('click', function () {
      acctGeminiOnly = false;
      acctWinMode = 'weekly';
      rerenderActivePopover();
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
      rerenderActivePopover();
    });
    headL.appendChild(gemBtn);

    var privBtn = el('button', 'agyfc-icon-btn');
    privBtn.type = 'button';
    privBtn.setAttribute('aria-pressed', acctPrivacyMode ? 'true' : 'false');
    privBtn.setAttribute('aria-label', acctPrivacyMode ? t.acctPrivacyTipOn : t.acctPrivacyTipOff);
    privBtn.title = acctPrivacyMode ? t.acctPrivacyTipOn : t.acctPrivacyTipOff;
    privBtn.appendChild(iconEye(acctPrivacyMode, 14));
    privBtn.addEventListener('click', function () {
      acctPrivacyMode = !acctPrivacyMode;
      syncSidebarAccountSwitcher();
      rerenderActivePopover();
    });
    headL.appendChild(privBtn);

    if (acctGeminiOnly) {
      headL.appendChild(el('span', 'agyfc-tag-sm agyfc-tag-teal', t.acctDualTag));
    }

    var refBtn = el('button', acctRefreshing ? 'agyfc-icon-btn agyfc-is-spinning' : 'agyfc-icon-btn');
    refBtn.type = 'button';
    refBtn.setAttribute('aria-label', t.acctRefreshTip);
    refBtn.title = t.acctRefreshTip;
    refBtn.appendChild(iconRefresh(14));
    refBtn.addEventListener('click', function () {
      acctRefreshing = true;
      rerenderActivePopover();
      sendToHost({ action: 'refresh' });
      scheduleSpinReset(function () {
        acctRefreshing = false;
        if (activePopover === 'account') rerenderActivePopover();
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
          if (profile.isActive) {
            closePopover();
            return;
          }
          closePopover();
          sendToHost({ action: 'switch_preflight' });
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

        var top = el('div', 'agyfc-acct-top');
        var idWrap = el('div', 'agyfc-acct-id');
        var av = el('span', profile.isActive ? 'agyfc-avatar is-active' : 'agyfc-avatar', avatarInitial(profile.displayName, profile.email));
        idWrap.appendChild(av);

        var meta = el('div', 'agyfc-acct-meta');
        var nameRow = el('div', 'agyfc-acct-name-row');
        nameRow.appendChild(el('span', 'agyfc-acct-name', shownName));
        if (planLabel) nameRow.appendChild(el('span', 'agyfc-tag-sm', planLabel));
        if (profile.alias) nameRow.appendChild(el('span', 'agyfc-tag-sm', profile.alias));
        nameRow.appendChild(el('span', modeBadge.cls, modeBadge.text));
        meta.appendChild(nameRow);

        if (shownEmail || relSync) {
          var mailRow = el('div', 'agyfc-acct-mail-row');
          mailRow.appendChild(el('span', 'agyfc-acct-mail', shownEmail || ''));
          if (relSync) mailRow.appendChild(el('span', 'agyfc-acct-sync', relSync));
          meta.appendChild(mailRow);
        }
        idWrap.appendChild(meta);
        top.appendChild(idWrap);

        var statusWrap = el('div', 'agyfc-acct-status');
        if (profile.isActive && !profile.synthetic && profile.profileKey) {
          var editBtn = el('button', 'agyfc-icon-btn');
          editBtn.type = 'button';
          editBtn.style.width = '22px';
          editBtn.style.height = '22px';
          editBtn.setAttribute('aria-label', t.acctEditAliasTip);
          editBtn.title = t.acctEditAliasTip;
          editBtn.appendChild(iconEdit(12));
          editBtn.addEventListener('click', function (ev) {
            ev.stopPropagation();
            editingAliasKey = editingAliasKey === profile.profileKey ? null : profile.profileKey;
            rerenderActivePopover();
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

        // Inline local alias editor for active saved account
        if (profile.isActive && !profile.synthetic && editingAliasKey === profile.profileKey) {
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
            rerenderActivePopover();
          };
          inp.addEventListener('keydown', function (ev) {
            if (ev.key === 'Enter') {
              ev.preventDefault();
              saveFn();
            } else if (ev.key === 'Escape') {
              ev.preventDefault();
              ev.stopPropagation();
              editingAliasKey = null;
              rerenderActivePopover();
            }
          });
          var saveBtn = el('button', 'agyfc-btn agyfc-btn-primary agyfc-btn-sm', t.acctAliasSave);
          saveBtn.type = 'button';
          saveBtn.addEventListener('click', saveFn);
          var cancelBtn = el('button', 'agyfc-btn agyfc-btn-ghost agyfc-btn-sm', t.acctAliasCancel);
          cancelBtn.type = 'button';
          cancelBtn.addEventListener('click', function () {
            editingAliasKey = null;
            rerenderActivePopover();
          });
          editor.appendChild(inp);
          editor.appendChild(saveBtn);
          editor.appendChild(cancelBtn);
          card.appendChild(editor);
          setTimeout(function () {
            try { inp.focus(); inp.select(); } catch (_) {}
          }, 0);
        }

        // Compact 2-column side-by-side mini quota grid
        var grid = el('div', 'agyfc-acct-grid');
        if (!profile.isFamilyAccount || profile.mode === 'personal_bypass') {
          grid.appendChild(el('div', 'agyfc-acct-personal-note', t.acctPersonalZeroEgress));
        }
        var slots = selectAccountCardSlots(profile);
        if (slots.length > 0) {
          for (var si = 0; si < slots.length; si++) {
            var sl = slots[si];
            var tier = tierForRemainingPct(sl.pct, false);
            var cell = el('div', slots.length === 1 ? 'agyfc-acct-slot is-full' : 'agyfc-acct-slot');
            var sHead = el('div', 'agyfc-acct-slot-head');
            sHead.appendChild(el('span', 'agyfc-acct-slot-lbl', formatBucketTitle(sl.bucketId, 'short')));
            var pctEl = el('span', 'agyfc-acct-slot-pct', (sl.estimatedReset ? '≈' : '') + sl.pct + '%');
            pctEl.style.color = tier.color;
            sHead.appendChild(pctEl);

            var track = el('div', 'agyfc-mini-track');
            var fill = el('div', 'agyfc-mini-fill');
            fill.style.width = sl.pct + '%';
            fill.style.background = tier.color;
            track.appendChild(fill);

            var rInfo = formatDualReset(sl.resetAtMs, sl.estimatedReset);
            var rLine = el('div', 'agyfc-acct-slot-reset');
            rLine.title = rInfo.full;
            rLine.appendChild(iconClock(11));
            rLine.appendChild(el('span', '', rInfo.compact));

            cell.appendChild(sHead);
            cell.appendChild(track);
            cell.appendChild(rLine);
            grid.appendChild(cell);
          }
        } else if (profile.isFamilyAccount && profile.mode !== 'personal_bypass') {
          var emptySlot = el('div', 'agyfc-acct-personal-note', t.acctNoBuckets);
          grid.appendChild(emptySlot);
        }
        card.appendChild(grid);
        listEl.appendChild(card);
      })(profiles[i]);
    }

    pop.appendChild(listEl);

    var foot = el('div', 'agyfc-acct-foot');
    var guideBtn = el('button', 'agyfc-acct-foot-btn');
    guideBtn.type = 'button';
    guideBtn.appendChild(iconUserPlus(14));
    guideBtn.appendChild(el('span', '', t.acctFootGuide));
    guideBtn.addEventListener('click', function () {
      closePopover();
      openModal({ kind: 'add-guide' });
    });

    var pfBtn = el('button', 'agyfc-acct-foot-btn');
    pfBtn.type = 'button';
    pfBtn.appendChild(iconShieldCheck(14));
    pfBtn.appendChild(el('span', '', t.acctFootPreflight));
    pfBtn.addEventListener('click', function () {
      closePopover();
      sendToHost({ action: 'switch_preflight' });
      openModal({ kind: 'switch', profile: null });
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
    });

    foot.appendChild(guideBtn);
    foot.appendChild(pfBtn);
    foot.appendChild(hideBtn);
    pop.appendChild(foot);
  }

  function populatePopover(pop, kind) {
    pop.className = 'agyfc-popover';
    pop.replaceChildren();
    if (kind === 'quota') renderQuotaPopover(pop);
    else if (kind === 'context') renderContextPopover(pop);
    else if (kind === 'stats') renderStatsPopover(pop);
    else if (kind === 'account') renderAccountPopover(pop);
  }

  function rerenderActivePopover() {
    if (!activePopover) return;
    var existingPop = document.querySelector('[data-agyfc-root="popover"]');
    if (!existingPop) return;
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

  function closeModal() {
    activeModal = null;
    var old = document.querySelector('[data-agyfc-root="action-modal"]');
    if (old && old.parentNode) old.parentNode.removeChild(old);
  }

  function openModal(spec) {
    closeModal();
    activeModal = spec;
    renderActionModal();
  }

  function renderSwitchPreflightModal(modal, profile) {
    var t = getCopy();
    var pf = state.switchPreflight && typeof state.switchPreflight === 'object' ? state.switchPreflight : null;

    var head = el('div', 'agyfc-modal-head');
    var titleWrap = el('div', 'agyfc-modal-title-wrap');
    titleWrap.appendChild(iconShieldCheck(17));
    titleWrap.appendChild(el('span', 'agyfc-modal-title', profile ? t.pfTitle : t.pfInspectTitle));
    var closeBtn = el('button', 'agyfc-icon-btn');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', t.pfCancelBtn);
    closeBtn.appendChild(iconClose(14));
    closeBtn.addEventListener('click', closeModal);
    head.appendChild(titleWrap);
    head.appendChild(closeBtn);
    modal.appendChild(head);

    var body = el('div', 'agyfc-modal-body');

    if (profile) {
      var targetWell = el('div', 'agyfc-well');
      var row = el('div', 'agyfc-acct-id');
      row.appendChild(el('span', 'agyfc-avatar', avatarInitial(profile.displayName, profile.email)));
      var mCol = el('div', 'agyfc-acct-meta');
      var nRow = el('div', 'agyfc-acct-name-row');
      nRow.appendChild(el('span', 'agyfc-acct-name', acctPrivacyMode ? maskName(profile.displayName) : profile.displayName));
      var pLbl = formatPlanLabel(profile.planTier);
      if (pLbl) nRow.appendChild(el('span', 'agyfc-tag-sm', pLbl));
      if (profile.alias) nRow.appendChild(el('span', 'agyfc-tag-sm', profile.alias));
      var mb = modeBadgeInfo(profile);
      nRow.appendChild(el('span', mb.cls, mb.text));
      mCol.appendChild(nRow);
      if (profile.email) {
        mCol.appendChild(el('div', 'agyfc-pop-sub', acctPrivacyMode ? maskEmail(profile.email) : profile.email));
      }
      row.appendChild(mCol);
      targetWell.appendChild(row);
      body.appendChild(targetWell);

      var isFamily = profile.isFamilyAccount && profile.mode !== 'personal_bypass';
      body.appendChild(el('div', isFamily ? 'agyfc-info-note is-teal' : 'agyfc-info-note', isFamily ? t.pfTargetFamilyNote : t.pfTargetPersonalNote));
    }

    var checks = [
      {
        label: t.pfCheckTop,
        count: pf && typeof pf.activeLocalConversations === 'number' ? pf.activeLocalConversations : null,
        busyText: t.pfStatusRunningFmt,
      },
      {
        label: t.pfCheckChild,
        count: pf && typeof pf.activeChildConversations === 'number' ? pf.activeChildConversations : null,
        busyText: t.pfStatusRunningFmt,
      },
      {
        label: t.pfCheckLocks,
        count: pf && typeof pf.activePresenceLocks === 'number' ? pf.activePresenceLocks : null,
        busyText: t.pfStatusLocksFmt,
      },
      {
        label: t.pfCheckPeers,
        count: pf && typeof pf.peerActiveLeases === 'number' ? pf.peerActiveLeases : null,
        busyText: t.pfStatusLeasesFmt,
      },
    ];

    var checkList = el('div', 'agyfc-check-list');
    var allClear = Boolean(pf);
    for (var i = 0; i < checks.length; i++) {
      var chk = checks[i];
      var cRow = el('div', 'agyfc-check-row');
      var cLeft = el('div', 'agyfc-check-left');
      var dot = el('span', 'agyfc-dot');
      var st = el('span', 'agyfc-check-state');
      if (chk.count === null) {
        allClear = false;
        dot.style.background = '#64748B';
        st.style.color = '#8B95A6';
        st.textContent = t.pfStatusChecking;
      } else if (chk.count === 0) {
        dot.style.background = '#10B981';
        st.style.color = '#10B981';
        st.textContent = t.pfStatusPass;
      } else {
        allClear = false;
        dot.style.background = '#F97316';
        st.style.color = '#F97316';
        st.textContent = chk.busyText(chk.count);
      }
      cLeft.appendChild(dot);
      cLeft.appendChild(el('span', '', chk.label));
      cRow.appendChild(cLeft);
      cRow.appendChild(st);
      checkList.appendChild(cRow);
    }
    body.appendChild(checkList);

    var safeNow = Boolean(pf && pf.safeToSwitch !== false && allClear);
    var checkedRel = pf && typeof pf.checkedAtMs === 'number' ? ' (' + formatRelativeSync(pf.checkedAtMs) + ')' : '';
    var summaryNote = el(
      'div',
      !pf ? 'agyfc-info-note' : safeNow ? 'agyfc-info-note is-teal' : 'agyfc-info-note is-warn',
      (!pf ? t.pfSummaryPending : safeNow ? t.pfSummarySafe : t.pfSummaryBlocked) + checkedRel
    );
    body.appendChild(summaryNote);

    if (pf && Array.isArray(pf.blockers) && pf.blockers.length > 0) {
      for (var bi = 0; bi < pf.blockers.length; bi++) {
        var bAlert = el('div', 'agyfc-alert-box');
        bAlert.appendChild(iconAlertTriangle(14));
        bAlert.appendChild(el('span', '', String(pf.blockers[bi])));
        body.appendChild(bAlert);
      }
    }

    body.appendChild(el('div', 'agyfc-field-label', t.pfStepsTitle));
    var ol = el('ol', 'agyfc-steps');
    for (var si = 0; si < t.pfSteps.length; si++) {
      ol.appendChild(el('li', '', t.pfSteps[si]));
    }
    body.appendChild(ol);
    body.appendChild(el('div', 'agyfc-info-note', t.pfZeroCredNote));
    modal.appendChild(body);

    var foot = el('div', 'agyfc-modal-foot');
    var recheckBtn = el('button', 'agyfc-btn');
    recheckBtn.type = 'button';
    recheckBtn.appendChild(iconRefresh(13));
    recheckBtn.appendChild(el('span', '', t.pfRecheckBtn));
    recheckBtn.addEventListener('click', function () {
      state.switchPreflight = null;
      renderActionModal();
      sendToHost({ action: 'switch_preflight' });
    });

    var cancelBtn = el('button', 'agyfc-btn agyfc-btn-ghost', t.pfCancelBtn);
    cancelBtn.type = 'button';
    cancelBtn.addEventListener('click', closeModal);

    var openMenuBtn = el('button', safeNow ? 'agyfc-btn agyfc-btn-primary' : 'agyfc-btn agyfc-btn-warn', t.pfOpenMenuBtn);
    openMenuBtn.type = 'button';
    openMenuBtn.addEventListener('click', function () {
      closeModal();
      try {
        var settingsBtn = findFirstBySelector(document, '[data-testid="settings-button"]');
        if (settingsBtn && typeof settingsBtn.click === 'function') {
          settingsBtn.click();
        }
      } catch (_) {
        // Safe fallback if native settings button cannot be clicked programmatically
      }
    });

    foot.appendChild(recheckBtn);
    foot.appendChild(cancelBtn);
    foot.appendChild(openMenuBtn);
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
    closeBtn.setAttribute('aria-label', t.pfCancelBtn);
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
          var info = el('div', 'agyfc-acct-meta');
          var lbl = (acctPrivacyMode ? maskName(item.displayName) : item.displayName) + (item.alias ? ' · ' + item.alias : '');
          info.appendChild(el('span', 'agyfc-switch-label', lbl));
          if (item.email) {
            info.appendChild(el('span', 'agyfc-pop-sub', acctPrivacyMode ? maskEmail(item.email) : item.email));
          }
          var rmBtn = el('button', 'agyfc-btn agyfc-btn-ghost agyfc-btn-sm');
          rmBtn.type = 'button';
          rmBtn.appendChild(iconTrash(12));
          rmBtn.appendChild(el('span', '', t.guideRemoveBtn));
          rmBtn.addEventListener('click', function () {
            sendToHost({ action: 'remove_account_profile', profileKey: item.profileKey });
            if (state.accountProfiles && Array.isArray(state.accountProfiles.profiles)) {
              state.accountProfiles.profiles = state.accountProfiles.profiles.filter(function (p) {
                return String(p.profileKey || '').toLowerCase() !== item.profileKey;
              });
            }
            renderActionModal();
          });
          sRow.appendChild(info);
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
    body.appendChild(el('div', 'agyfc-info-note', t.pfZeroCredNote));
    modal.appendChild(body);

    var foot = el('div', 'agyfc-modal-foot');
    var doneBtn = el('button', 'agyfc-btn', t.pfCancelBtn);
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
    if (existing && activeModal.kind === 'add-guide' && isEditingInside(existing)) {
      return;
    }
    var backdrop = existing;
    var modal = null;
    if (!backdrop) {
      backdrop = el('div', 'agyfc-modal-backdrop');
      backdrop.setAttribute(EXT_ATTR, EXT_VAL);
      backdrop.setAttribute(ROOT_ATTR, 'action-modal');
      backdrop.setAttribute('role', 'dialog');
      backdrop.setAttribute('aria-modal', 'true');
      backdrop.setAttribute('translate', 'no');
      backdrop.addEventListener('click', function (ev) {
        if (ev.target === backdrop) closeModal();
      });
      modal = el('div', 'agyfc-modal');
      backdrop.appendChild(modal);
      document.body.appendChild(backdrop);
    } else {
      modal = backdrop.firstElementChild || el('div', 'agyfc-modal');
      if (!modal.parentNode) backdrop.appendChild(modal);
      modal.replaceChildren();
    }
    if (activeModal.kind === 'switch') renderSwitchPreflightModal(modal, activeModal.profile);
    else if (activeModal.kind === 'add-guide') renderAddGuideModal(modal);
  }

  function renderVoteModalIfNeeded() {
    var existing = document.querySelector('[data-agyfc-root="vote-modal"]');
    if (state.settings.votePopupEnabled === false) {
      if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
      return;
    }
    var actionable = getActionablePendingGrants();
    if (!actionable.length) {
      if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
      return;
    }
    var grant = actionable[0];
    var voteSig = [grant.grantId, grant.approveCount || 0, grant.requiredApprovals || 1, grant.eligibleVoterCount || 1, state.locale].join('|');
    if (existing && existing.getAttribute('data-grant-sig') === voteSig) {
      return;
    }
    if (existing && existing.parentNode) existing.parentNode.removeChild(existing);

    var t = getCopy();
    var backdrop = el('div', 'agyfc-modal-backdrop');
    backdrop.setAttribute(EXT_ATTR, EXT_VAL);
    backdrop.setAttribute(ROOT_ATTR, 'vote-modal');
    backdrop.setAttribute('data-grant-id', grant.grantId);
    backdrop.setAttribute('data-grant-sig', voteSig);
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('translate', 'no');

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

    var metaWell = el('div', 'agyfc-well');
    var bucketRow = el('div', 'agyfc-kv');
    bucketRow.appendChild(el('span', 'agyfc-kv-k', t.reqGrantBucketLabel));
    bucketRow.appendChild(el('span', 'agyfc-kv-v', formatBucketTitle(grant.bucketId, 'full')));
    metaWell.appendChild(bucketRow);
    var progRow = el('div', 'agyfc-kv');
    progRow.appendChild(
      el('span', 'agyfc-kv-k', t.voteProgressFmt(grant.approveCount || 0, grant.requiredApprovals || 1, grant.eligibleVoterCount || 1))
    );
    metaWell.appendChild(progRow);
    body.appendChild(metaWell);

    var reasonText = grant.reasonText || grant.decryptedReason || '--';
    body.appendChild(el('div', 'agyfc-reason-card', t.voteReasonLabel + reasonText));
    modal.appendChild(body);

    var foot = el('div', 'agyfc-modal-foot');
    var laterBtn = el('button', 'agyfc-btn agyfc-btn-ghost', t.voteLater);
    laterBtn.type = 'button';
    laterBtn.addEventListener('click', function () {
      dismissedGrantIds[grant.grantId] = true;
      if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
      syncComposerHudBars();
    });

    var rejectBtn = el('button', 'agyfc-btn agyfc-btn-danger', t.voteReject);
    rejectBtn.type = 'button';
    rejectBtn.addEventListener('click', function () {
      dismissedGrantIds[grant.grantId] = true;
      sendToHost({ action: 'vote_grant', grantId: grant.grantId, vote: 'reject' });
      if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
      syncComposerHudBars();
    });

    var approveBtn = el('button', 'agyfc-btn agyfc-btn-primary', t.voteApprove);
    approveBtn.type = 'button';
    approveBtn.addEventListener('click', function () {
      dismissedGrantIds[grant.grantId] = true;
      sendToHost({ action: 'vote_grant', grantId: grant.grantId, vote: 'approve' });
      if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
      syncComposerHudBars();
    });

    foot.appendChild(laterBtn);
    foot.appendChild(rejectBtn);
    foot.appendChild(approveBtn);
    modal.appendChild(foot);
    backdrop.appendChild(modal);
    document.body.appendChild(backdrop);
  }

  function buildHudBar(opts) {
    var t = getCopy();
    var bar = el('div', 'agyfc-hud-bar');
    bar.setAttribute(EXT_ATTR, EXT_VAL);
    bar.setAttribute(ROOT_ATTR, 'hud-bar');
    bar.setAttribute('data-agyfc-sig', opts.sig);
    bar.setAttribute('data-agyfc-coexist', opts.compactCoexist ? 'true' : 'false');
    bar.setAttribute('translate', 'no');

    var qKey = 'quota-' + opts.cardIndex;
    var quotaBtn = el('button', 'agyfc-inline-btn');
    quotaBtn.type = 'button';
    quotaBtn.setAttribute('data-agyfc-trigger-key', qKey);
    quotaBtn.setAttribute('aria-expanded', activePopover === 'quota' && activeTriggerKey === qKey ? 'true' : 'false');
    if (opts.quotaTooltip) quotaBtn.title = opts.quotaTooltip;

    var dot = el('span', 'agyfc-dot');
    dot.style.background = opts.tierColor;
    quotaBtn.appendChild(dot);
    quotaBtn.appendChild(el('span', '', opts.quotaText));
    if (opts.pendingCount > 0) {
      quotaBtn.appendChild(el('span', 'agyfc-vote-badge', String(opts.pendingCount)));
    }
    quotaBtn.addEventListener('click', function (ev) {
      ev.stopPropagation();
      openOrTogglePopover('quota', quotaBtn, qKey, {
        conversationId: opts.conversationId,
        modelBucketId: opts.modelBucketId,
      });
    });
    bar.appendChild(quotaBtn);

    if (opts.showLocalStats) {
      var cKey = 'context-' + opts.cardIndex;
      var ctxBtn = el('button', 'agyfc-inline-btn');
      ctxBtn.type = 'button';
      ctxBtn.setAttribute('data-agyfc-trigger-key', cKey);
      ctxBtn.setAttribute('aria-expanded', activePopover === 'context' && activeTriggerKey === cKey ? 'true' : 'false');
      ctxBtn.title = t.ctxTitle + ' · ' + t.localOnlyBadge;
      ctxBtn.appendChild(makeRingSvg(opts.ctxPct != null ? opts.ctxPct : 0));
      ctxBtn.appendChild(el('span', '', opts.ctxPct != null ? opts.ctxPct.toFixed(1) + '%' : '--%'));
      ctxBtn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        openOrTogglePopover('context', ctxBtn, cKey, {
          conversationId: opts.conversationId,
          modelBucketId: opts.modelBucketId,
        });
      });
      bar.appendChild(ctxBtn);

      var sKey = 'stats-' + opts.cardIndex;
      var spdBtn = el('button', 'agyfc-inline-btn agyfc-speed-btn');
      spdBtn.type = 'button';
      spdBtn.setAttribute('data-agyfc-trigger-key', sKey);
      spdBtn.setAttribute('aria-expanded', activePopover === 'stats' && activeTriggerKey === sKey ? 'true' : 'false');
      spdBtn.title = t.statsTitle + ' · ' + t.localOnlyBadge;
      spdBtn.appendChild(makeSpeedSvg());
      spdBtn.appendChild(el('span', 'agyfc-speed-val', opts.tps != null ? Number(opts.tps).toFixed(1) + ' tok/s' : '-- tok/s'));
      spdBtn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        openOrTogglePopover('stats', spdBtn, sKey, {
          conversationId: opts.conversationId,
          modelBucketId: opts.modelBucketId,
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
      if (activePopover === 'quota' || activePopover === 'context' || activePopover === 'stats') {
        closePopover();
      }
      removeBySelectorEverywhere('[data-agyfc-root="hud-bar"]');
      return;
    }

    var triggers = [];
    collectBySelector(document, '[data-testid="model-selector-trigger"]', triggers);
    var seenCards = [];
    var keptBars = [];
    var t = getCopy();
    var summary = state.summary;
    var buckets = getSummaryBuckets();
    var pendingCount = getActionablePendingGrants().length;

    for (var i = 0; i < triggers.length; i++) {
      var modelBtn = triggers[i];
      var card = (modelBtn.closest && modelBtn.closest('.surface-composer-card')) || modelBtn.parentElement;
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
      var ctx = tel && tel.contextWindow;
      var ctxPct = ctx && typeof ctx.usedPct === 'number' && isFinite(ctx.usedPct) ? ctx.usedPct : null;
      var tps = tel && typeof tel.latestSpeedTps === 'number' && isFinite(tel.latestSpeedTps) ? tel.latestSpeedTps : null;

      var picked = pickBucketForModel(modelLabel, buckets);
      var modelBucketId = picked ? String(picked.bucketId || '') : (summary && summary.primaryBucketId) || '';
      var tierColor = '#64748B';
      var quotaText = t.noData;
      var quotaTooltip = t.quotaTitle;

      if (summary && summary.personalBypass) {
        quotaText = t.bypass;
        quotaTooltip = t.pfTargetPersonalNote;
      } else if (summary && summary.zeroCreditBurnLocked) {
        tierColor = '#BE123C';
        quotaText = t.locked;
        quotaTooltip = t.quotaTitle + ' · ' + t.locked;
      } else if (picked) {
        var eff = effectiveSummaryBucket(picked);
        var tier = tierForRemainingPct(eff.remainingPercent, false);
        tierColor = tier.color;
        quotaText = isWeeklyBucket(eff.bucketId, eff.window)
          ? t.inlineWeeklyFmt(eff.remainingPercent, eff.estimatedReset)
          : t.inline5hFmt(eff.remainingPercent, eff.estimatedReset);
        var resetInfo = formatDualReset(eff.resetAtMs, eff.estimatedReset);
        quotaTooltip = formatBucketTitle(eff.bucketId, 'full') + ' · ' + t.usagePairFmt(eff.remainingPercent, eff.usedPercent, eff.estimatedReset) + ' · ' + resetInfo.full;
      } else if (summary && typeof summary.primaryPercent === 'number') {
        var pct = clampPct(summary.primaryPercent);
        tierColor = tierForRemainingPct(pct, false).color;
        quotaText = t.inline5hFmt(pct, false);
      }

      var sig = [
        state.locale,
        cardIndex,
        compactCoexist ? '1' : '0',
        showLocalStats ? '1' : '0',
        cid,
        modelBucketId,
        tierColor,
        quotaText,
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
        compactCoexist: compactCoexist,
        showLocalStats: showLocalStats,
        conversationId: cid,
        modelBucketId: modelBucketId,
        tierColor: tierColor,
        quotaText: quotaText,
        quotaTooltip: quotaTooltip,
        pendingCount: pendingCount,
        ctxPct: ctxPct,
        tps: tps,
        sig: sig,
      });
      mount.toolbar.insertBefore(nextBar, mount.insertAfter.nextSibling);
      keptBars.push(nextBar);
    }

    var allBars = [];
    collectBySelector(document, '[data-agyfc-root="hud-bar"]', allBars);
    for (var r = 0; r < allBars.length; r++) {
      if (keptBars.indexOf(allBars[r]) === -1 && allBars[r].parentNode) {
        allBars[r].parentNode.removeChild(allBars[r]);
      }
    }
  }

  function syncSidebarAccountSwitcher() {
    if (state.settings.sidebarAccountSwitcherEnabled === false) {
      if (activePopover === 'account') closePopover();
      removeBySelectorEverywhere('[data-agyfc-root="acct-trigger-wrap"]');
      return;
    }

    var ptTrigger = findFirstBySelector(document, '[data-testid="agy-account-switcher-trigger"]');
    var settingsBtn = findFirstBySelector(document, '[data-testid="settings-button"]');
    var isCompact = Boolean(ptTrigger && ptTrigger.parentElement);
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
    } else if (settingsBtn && settingsBtn.parentElement) {
      refNode = settingsBtn;
    }

    if (!refNode || !refNode.parentElement) {
      removeBySelectorEverywhere('[data-agyfc-root="acct-trigger-wrap"]');
      return;
    }

    var t = getCopy();
    var profiles = resolveAccountProfilesList();
    var active = profiles[0];
    var shownName = acctPrivacyMode ? maskName(active.displayName) : active.displayName;
    var shownEmail = active.email ? (acctPrivacyMode ? maskEmail(active.email) : active.email) : modeBadgeInfo(active).text;
    var planLabel = formatPlanLabel(active.planTier);
    var badge5h = getActivePrimary5hSummary(active);
    var initChar = avatarInitial(active.displayName, active.email);

    var sig = [
      state.locale,
      isCompact ? 'compact' : 'full',
      shownName,
      shownEmail,
      active.alias || '',
      planLabel,
      badge5h.color,
      badge5h.pctText,
      initChar,
    ].join('|');

    var parent = refNode.parentElement;
    if (parent.getRootNode) ensureStyle(parent.getRootNode());
    var prev = refNode.previousElementSibling;
    if (
      prev &&
      prev.getAttribute(ROOT_ATTR) === 'acct-trigger-wrap' &&
      prev.getAttribute('data-agyfc-sig') === sig
    ) {
      var allExisting = [];
      collectBySelector(document, '[data-agyfc-root="acct-trigger-wrap"]', allExisting);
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

    var btn = el('button', isCompact ? 'agyfc-acct-trigger is-compact' : 'agyfc-acct-trigger');
    btn.type = 'button';
    btn.setAttribute('data-testid', 'agyfc-account-switcher-trigger');
    btn.setAttribute('data-agyfc-trigger-key', 'account-switcher');
    btn.setAttribute('aria-label', t.acctTriggerLabel);
    btn.setAttribute('aria-expanded', activePopover === 'account' ? 'true' : 'false');

    var titleParts = [shownName];
    if (active.alias) titleParts.push(active.alias);
    if (planLabel) titleParts.push(planLabel);
    titleParts.push(badge5h.pctText);
    btn.title = titleParts.join(' · ');

    btn.appendChild(el('span', isCompact ? 'agyfc-avatar is-sm is-active' : 'agyfc-avatar is-active', initChar));

    var info = el('div', 'agyfc-acct-trig-info');
    var topRow = el('div', 'agyfc-acct-trig-row');
    topRow.appendChild(el('span', 'agyfc-acct-trig-name', shownName));
    var primaryBadge = planLabel || active.alias;
    if (primaryBadge) topRow.appendChild(el('span', 'agyfc-acct-trig-badge', primaryBadge));
    info.appendChild(topRow);

    if (!isCompact) {
      var subRow = el('div', 'agyfc-acct-trig-row');
      var subText = active.alias && planLabel && shownEmail ? active.alias + ' · ' + shownEmail : shownEmail;
      subRow.appendChild(el('span', 'agyfc-acct-trig-sub', subText));
      info.appendChild(subRow);
    }
    btn.appendChild(info);

    var pctWrap = el('span', 'agyfc-acct-trig-pct');
    var pDot = el('span', 'agyfc-dot');
    pDot.style.background = badge5h.color;
    pctWrap.appendChild(pDot);
    pctWrap.appendChild(el('span', '', badge5h.pctText));
    pctWrap.style.color = badge5h.color;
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
  }

  function syncDom() {
    if (disposed) return;
    ensureStyle();
    renderVoteModalIfNeeded();
    if (activeModal) renderActionModal();
    syncComposerHudBars();
    syncSidebarAccountSwitcher();

    if (activePopover) {
      var existingPop = document.querySelector('[data-agyfc-root="popover"]');
      if (existingPop && !isEditingInside(existingPop)) {
        populatePopover(existingPop, activePopover);
        positionPopover(existingPop, activeAnchorEl, activePopover);
      }
    }
    updateExpandedAttrs();
  }

  function scheduleSync() {
    if (disposed || syncScheduled) return;
    syncScheduled = true;
    setTimeout(function () {
      syncScheduled = false;
      syncDom();
    }, 180);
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

  function handleKeyDown(ev) {
    if (ev.key !== 'Escape') return;
    if (activeModal) {
      ev.stopPropagation();
      closeModal();
    } else if (activePopover) {
      ev.stopPropagation();
      closePopover();
    }
  }

  function handleResize() {
    if (!activePopover) return;
    var existingPop = document.querySelector('[data-agyfc-root="popover"]');
    if (existingPop) positionPopover(existingPop, activeAnchorEl, activePopover);
  }

  document.addEventListener('click', handleDocClick, true);
  document.addEventListener('keydown', handleKeyDown, true);
  window.addEventListener('resize', handleResize);

  if (typeof MutationObserver === 'function' && document.body) {
    observer = new MutationObserver(function (mutations) {
      for (var i = 0; i < mutations.length; i++) {
        var rawTarget = mutations[i].target;
        var target = rawTarget && rawTarget.nodeType === 3 ? rawTarget.parentElement : rawTarget;
        if (target && target.closest && target.closest('[data-agyfc-root]')) continue;
        scheduleSync();
        break;
      }
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  }

  window.__agyFcHud = {
    version: HUD_VERSION,
    update: function (payload) {
      if (!payload || typeof payload !== 'object') return;
      if (payload.locale === 'en' || payload.locale === 'zh-CN') state.locale = payload.locale;
      if (payload.settings && typeof payload.settings === 'object') {
        state.settings = Object.assign({}, state.settings, payload.settings);
      }
      if ('summary' in payload) state.summary = payload.summary;
      if ('localTelemetry' in payload) state.localTelemetry = payload.localTelemetry;
      if ('accountProfiles' in payload) state.accountProfiles = payload.accountProfiles;
      if ('switchPreflight' in payload) state.switchPreflight = payload.switchPreflight;
      if (Array.isArray(payload.pendingGrants)) state.pendingGrants = payload.pendingGrants;
      if (Array.isArray(payload.reconciliation)) state.reconciliation = payload.reconciliation;
      syncDom();
    },
    destroy: function () {
      disposed = true;
      document.removeEventListener('click', handleDocClick, true);
      document.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('resize', handleResize);
      for (var i = 0; i < spinTimers.length; i++) {
        clearTimeout(spinTimers[i]);
      }
      spinTimers = [];
      if (observer) {
        try { observer.disconnect(); } catch (_) {}
      }
      closePopover();
      closeModal();
      removeBySelectorEverywhere('[data-agyfc-root="hud-bar"]');
      removeBySelectorEverywhere('[data-agyfc-root="acct-trigger-wrap"]');
      var voteModal = document.querySelector('[data-agyfc-root="vote-modal"]');
      if (voteModal && voteModal.parentNode) voteModal.parentNode.removeChild(voteModal);
      removeBySelectorEverywhere('#' + STYLE_ID);
    },
  };
})();
