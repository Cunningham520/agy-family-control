import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from "@modelcontextprotocol/ext-apps";
import type {
  LocalAccountProfile,
  LocalAccountProfilesStore,
  LocalAccountQuotaSlot,
  LocalQuotaBucketState,
  OutboundAuditEntry,
  PanelTabId,
  UiAppViewState,
  UiBudgetFloorBarView,
  UiLocale,
  UiWeeklyPaceView,
} from "../types.ts";
import { EMBLEM_DARK_DATA_URI } from "./emblem.ts";
import {
  DEFAULT_UI_LOCALE,
  formatBucketLabel,
  formatCountdownLocalized,
  formatCountdownShortLocalized,
  formatExactResetLocalized,
  getAlertTierMeta,
  localizePaceBadge,
  normalizeUiLocale,
  t,
  UI_LOCALE_STORAGE_KEY,
} from "./i18n.ts";
import { APP_CSS } from "./styles.ts";

type HostCapabilities = ReturnType<App["getHostCapabilities"]>;
type AccountWindowKey = "5h" | "weekly";

interface LoadedGrantItem {
  grantId: string;
  accountBlindId: string;
  bucketId: string;
  extraPpm: number;
  status: string;
  approveCount: number;
  rejectCount: number;
  requiredApprovals: number;
  eligibleVoterCount: number;
  myVote?: string | null;
  decryptedReason?: string | null;
}

interface ChatRoomItem {
  roomId: string;
  roomName: string;
  keyVersion: number;
  memberAccountBlindIds: string[];
}

interface ChatFamilyMemberItem {
  accountBlindId: string;
  nickname: string;
  accessPolicy: string;
}

interface ChatMessageItem {
  msgId: string;
  senderAccountBlindId: string;
  senderLabel?: string;
  msgKind?: "text" | "quota_card" | "grant_ref";
  text: string;
  sentAtMs: number;
}

// ============================================================================
// Safe HTML Escaping, Formatting & Inline Monochrome SVG Icons
// ============================================================================

function escapeHtml(raw: unknown): string {
  const str = raw === null || raw === undefined ? "" : String(raw);
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatPctCompact(val: number): string {
  const clamped = Math.min(100, Math.max(0, val));
  const rounded = Math.round(clamped * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

function maskEmailAddress(email: string): string {
  const trimmed = email.trim();
  const atIdx = trimmed.indexOf("@");
  if (atIdx <= 0) {
    return trimmed;
  }
  const local = trimmed.slice(0, atIdx);
  const domain = trimmed.slice(atIdx + 1);
  const visible = local.length <= 2 ? local.slice(0, 1) : local.slice(0, 2);
  return `${visible}***@${domain}`;
}

function formatClockHm(tsMs: number): string {
  const d = new Date(tsMs);
  if (Number.isNaN(d.getTime())) return "--:--";
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function isFlowBucketId(bucketId: string): boolean {
  return bucketId.toLowerCase().includes("flow");
}

function initialMonogram(name: string): string {
  const clean = name.trim();
  if (!clean) return "A";
  return Array.from(clean)[0]!.toUpperCase();
}

type IconName =
  | "refresh"
  | "check"
  | "x"
  | "alert"
  | "shield"
  | "eye"
  | "eyeOff"
  | "edit"
  | "copy"
  | "send"
  | "layers"
  | "lock"
  | "link"
  | "plus"
  | "clock";

function fcIcon(name: IconName, size = 14): string {
  let body = "";
  switch (name) {
    case "refresh":
      body =
        '<polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>';
      break;
    case "check":
      body = '<polyline points="20 6 9 17 4 12"/>';
      break;
    case "x":
      body = '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>';
      break;
    case "alert":
      body =
        '<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>';
      break;
    case "shield":
      body =
        '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><polyline points="9 12 11 14 15 10"/>';
      break;
    case "eye":
      body =
        '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>';
      break;
    case "eyeOff":
      body =
        '<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/>';
      break;
    case "edit":
      body =
        '<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>';
      break;
    case "copy":
      body =
        '<rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>';
      break;
    case "send":
      body =
        '<line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/>';
      break;
    case "layers":
      body =
        '<polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/>';
      break;
    case "lock":
      body =
        '<rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>';
      break;
    case "link":
      body =
        '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>';
      break;
    case "plus":
      body = '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>';
      break;
    case "clock":
      body = '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>';
      break;
  }
  return `<svg class="fc-icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

function renderTickBar(
  remainingPct: number,
  color: string,
  ariaLabel: string,
  compact = false,
): string {
  const clamped = Math.min(100, Math.max(0, remainingPct));
  const total = 20;
  const filled =
    clamped <= 0 ? 0 : Math.max(1, Math.min(total, Math.round((clamped / 100) * total)));
  let segments = "";
  for (let i = 0; i < total; i++) {
    segments +=
      i < filled
        ? `<span class="tick-seg on" style="--seg-color:${escapeHtml(color)};"></span>`
        : '<span class="tick-seg"></span>';
  }
  return `<div class="tick-track${compact ? " tick-track-sm" : ""}" role="img" aria-label="${escapeHtml(ariaLabel)}">${segments}</div>`;
}

function readStoredLocale(): UiLocale {
  try {
    const raw = window.localStorage.getItem(UI_LOCALE_STORAGE_KEY);
    if (raw === "zh-CN" || raw === "en") {
      return raw;
    }
  } catch {
    // Sandboxed iframe origin may restrict localStorage — default strictly to zh-CN
  }
  return DEFAULT_UI_LOCALE;
}

function writeStoredLocale(locale: UiLocale): void {
  try {
    window.localStorage.setItem(UI_LOCALE_STORAGE_KEY, locale);
  } catch {
    // Ignore storage restriction in opaque iframe sandbox
  }
}

function buildOfflineSwitchSteps(safeToSwitch: boolean, locale: UiLocale): string[] {
  if (locale === "zh-CN") {
    return safeToSwitch
      ? [
          "确认所有编辑器对话标签页已停止流式输出，且后台钩子已完成增量同步。",
          "打开 Antigravity 官方账号菜单，点击 Sign Out 退出登录后使用目标 Google 账号重新登录。",
          "若切入非家庭组个人账号，插件将在 0 秒内自动进入「静默直通」（0 网络发包、0 配额归集）。",
        ]
      : [
          "先等待当前运行中的代理回复与本地会话文件锁释放，再在本系统账户内执行登出切号。",
          "若需家庭号与个人号同时在线，请采用 Tier 2：使用第二个 Windows 本地账户（Win + L）或独立 WSL2 环境。",
          "切勿在 Antigravity 进程存活期间热替换 state.vscdb 或浏览器 Cookie。",
        ];
  }
  return safeToSwitch
    ? [
        "Confirm all editor tabs have finished streaming and the Stop hook synced the latest turn.",
        "Open Antigravity's official Account menu, click Sign Out, then Sign In with your target Google account.",
        "Personal non-family accounts enter 0-second Silent Bypass (0 network bytes, 0 quota tracking).",
      ]
    : [
        "Wait for active agent turns and presence locks to clear before signing out in this session.",
        "Need both accounts active simultaneously? Use Tier 2: a second Windows local user (Win + L) or isolated WSL2 distro.",
        "Never hot-swap state.vscdb or browser cookies while Antigravity processes are running.",
      ];
}

// ============================================================================
// Standalone Browser Preview Seed (Zero PII, Example Domains Only)
// ============================================================================

function createPreviewAccountProfiles(
  nowMs: number,
  locale: UiLocale,
): LocalAccountProfilesStore {
  const isZh = locale === "zh-CN";
  const g5h = nowMs + 4 * 3_600_000 + 45 * 60_000;
  const g7d = nowMs + 3 * 86_400_000 + 14 * 3_600_000;
  const c5h = nowMs + 3 * 3_600_000 + 3 * 60_000;
  const c7d = nowMs + 5 * 86_400_000 + 8 * 3_600_000;
  const elapsedReset = nowMs - 25 * 60_000;

  return {
    version: 1,
    activeProfileKey: "a1b2c3d4e5f60718",
    updatedAtMs: nowMs,
    profiles: [
      {
        profileKey: "a1b2c3d4e5f60718",
        displayName: "Alex Lin",
        email: "alex.lin@example.com",
        planTier: "AI Ultra",
        alias: isZh ? "主开发号" : "Primary Dev",
        isFamilyAccount: true,
        mode: "authorized_family",
        needsRelogin: false,
        syncedAtMs: nowMs - 40_000,
        buckets: [
          { bucketId: "gemini-5h", window: "5h", remainingPpm: 860_000, resetAtMs: g5h },
          { bucketId: "gemini-weekly", window: "weekly", remainingPpm: 740_000, resetAtMs: g7d },
          { bucketId: "3p-5h", window: "5h", remainingPpm: 420_000, resetAtMs: c5h },
          { bucketId: "3p-weekly", window: "weekly", remainingPpm: 310_000, resetAtMs: c7d },
        ],
      },
      {
        profileKey: "b2c3d4e5f6071829",
        displayName: "Maya Chen",
        email: "maya.chen@example.org",
        planTier: "AI Pro",
        alias: isZh ? "协作备用号" : "Standby Seat",
        isFamilyAccount: true,
        mode: "authorized_family",
        needsRelogin: false,
        syncedAtMs: nowMs - 6 * 3_600_000,
        buckets: [
          { bucketId: "gemini-5h", window: "5h", remainingPpm: 540_000, resetAtMs: elapsedReset },
          { bucketId: "gemini-weekly", window: "weekly", remainingPpm: 820_000, resetAtMs: g7d },
          { bucketId: "3p-5h", window: "5h", remainingPpm: 280_000, resetAtMs: elapsedReset },
          { bucketId: "3p-weekly", window: "weekly", remainingPpm: 640_000, resetAtMs: c7d },
        ],
      },
      {
        profileKey: "c3d4e5f60718293a",
        displayName: "Personal Dev",
        email: "personal.dev@example.com",
        planTier: "Personal",
        alias: isZh ? "私人学习号" : "Personal Lab",
        isFamilyAccount: false,
        mode: "personal_bypass",
        needsRelogin: false,
        syncedAtMs: nowMs - 12 * 3_600_000,
        buckets: [
          { bucketId: "gemini-5h", window: "5h", remainingPpm: 1_000_000, resetAtMs: null },
          { bucketId: "gemini-weekly", window: "weekly", remainingPpm: 950_000, resetAtMs: g7d },
          { bucketId: "3p-5h", window: "5h", remainingPpm: 900_000, resetAtMs: c5h },
          { bucketId: "3p-weekly", window: "weekly", remainingPpm: 880_000, resetAtMs: c7d },
        ],
      },
    ],
  };
}

function createInitialPreviewViewState(
  locale: UiLocale = DEFAULT_UI_LOCALE,
  standalone = false,
): UiAppViewState {
  const nowMs = Date.now();
  const g5h = nowMs + 4 * 3_600_000 + 45 * 60_000;
  const g7d = nowMs + 3 * 86_400_000 + 14 * 3_600_000;
  const c5h = nowMs + 3 * 3_600_000 + 3 * 60_000;
  const c7d = nowMs + 5 * 86_400_000 + 8 * 3_600_000;

  const isPreview = standalone;

  return {
    serverTimeMs: nowMs,
    locale,
    activeTab: "quota",
    snapshot: {
      schemaVersion: 2,
      locale,
      updatedAtMs: nowMs,
      lsVersion: isPreview ? "2.41.0" : null,
      mode: isPreview ? "authorized_family" : "local_only",
      activeAccountBlindId: isPreview ? "a".repeat(64) : null,
      confirmedAccountFingerprint: isPreview ? "a".repeat(64) : null,
      pendingSwitch: false,
      zeroCreditBurnEnabled: true,
      economyAutopilotEnabled: false,
      economyAutoActivateBelowPpm: 150_000,
      economyTargetModel: "gemini-4-pro",
      swarmPreflightMinRemainingPpm: 200_000,
      softWarn80Ppm: 800_000,
      sprintWarn95Ppm: 950_000,
      hardBlock100Ppm: 1_000_000,
      runawayLoopHardCapPpm: 1_050_000,
      composerHudEnabled: true,
      composerCoexistCompact: true,
      composerLocalStatsEnabled: true,
      sidebarAccountSwitcherEnabled: true,
      votePopupEnabled: true,
      activeLocalContextTokens: isPreview ? 48_200 : undefined,
      activeLocalCacheHitRatio: isPreview ? 0.78 : undefined,
      credits: null,
      buckets: [
        {
          bucketId: "gemini-5h",
          displayName: formatBucketLabel("gemini-5h", locale),
          groupName: "Gemini",
          window: "5h",
          remainingFraction: isPreview ? 0.86 : 1,
          remainingPpm: isPreview ? 860_000 : 1_000_000,
          resetTimeIso: new Date(g5h).toISOString(),
          resetAtMs: g5h,
          untouched: !isPreview,
          likelyReset: false,
        },
        {
          bucketId: "gemini-weekly",
          displayName: formatBucketLabel("gemini-weekly", locale),
          groupName: "Gemini",
          window: "7d",
          remainingFraction: isPreview ? 0.74 : 1,
          remainingPpm: isPreview ? 740_000 : 1_000_000,
          resetTimeIso: new Date(g7d).toISOString(),
          resetAtMs: g7d,
          untouched: !isPreview,
          likelyReset: false,
        },
        {
          bucketId: "3p-5h",
          displayName: formatBucketLabel("3p-5h", locale),
          groupName: "Claude / GPT",
          window: "5h",
          remainingFraction: isPreview ? 0.42 : 1,
          remainingPpm: isPreview ? 420_000 : 1_000_000,
          resetTimeIso: new Date(c5h).toISOString(),
          resetAtMs: c5h,
          untouched: !isPreview,
          likelyReset: false,
        },
        {
          bucketId: "3p-weekly",
          displayName: formatBucketLabel("3p-weekly", locale),
          groupName: "Claude / GPT",
          window: "7d",
          remainingFraction: isPreview ? 0.31 : 1,
          remainingPpm: isPreview ? 310_000 : 1_000_000,
          resetTimeIso: new Date(c7d).toISOString(),
          resetAtMs: c7d,
          untouched: !isPreview,
          likelyReset: false,
        },
      ],
      myBucketBudgets: [
        {
          bucketId: "gemini-5h",
          windowResetAtMs: g5h,
          allocatedPpm: 250_000,
          burstMaxPpm: 500_000,
          approvedExtraPpm: 0,
          myUsedPpm: isPreview ? 110_000 : 0,
          poolOfficialRemainingPpm: isPreview ? 860_000 : 1_000_000,
          elasticFrozen: false,
          hardBlockEnabled: true,
        },
        {
          bucketId: "3p-5h",
          windowResetAtMs: c5h,
          allocatedPpm: 250_000,
          burstMaxPpm: 500_000,
          approvedExtraPpm: 0,
          myUsedPpm: isPreview ? 220_000 : 0,
          poolOfficialRemainingPpm: isPreview ? 420_000 : 1_000_000,
          elasticFrozen: false,
          hardBlockEnabled: true,
        },
      ],
      peerActiveLeases: isPreview
        ? [
            {
              leaseId: "11111111-2222-4333-8444-555555555555",
              bucketId: "3p-5h",
              workloadKind: "heavy_swarm",
              estBurnPpmPerMin: 6_500,
              expiresAtMs: nowMs + 134_000,
              e2eeHintBlob: null,
            },
          ]
        : [],
    },
    policy: {
      locale,
      zeroCreditBurnEnabled: true,
      longTaskGuardEnabled: true,
      swarmPreflightMinRemainingPpm: 200_000,
      autoDowngradeSwarmModel: false,
      fallbackModel: "gemini-4-pro",
      economyAutoActivateBelowPpm: 150_000,
      composerHudEnabled: true,
      composerCoexistCompact: true,
      composerLocalStatsEnabled: true,
      sidebarAccountSwitcherEnabled: true,
      votePopupEnabled: true,
      switchTier3ExperimentalEnabled: false,
    },
    hub: isPreview
      ? {
          enrolled: true,
          airGapped: false,
          privacyMode: "e2ee_strict",
          endpointOrigin: "https://agy-api.example.com",
          familyIdMasked: "4f8c2a10...9e3b",
          deviceIdMasked: "7d91b204...c41a",
          accountBlindShort: "8c31f0a92d...41be7c",
        }
      : {
          enrolled: false,
          airGapped: true,
          privacyMode: "e2ee_strict",
          endpointOrigin: null,
          familyIdMasked: null,
          deviceIdMasked: "local-airgap",
          accountBlindShort: null,
        },
    weeklyPace: [
      {
        bucketId: "gemini-weekly",
        displayName: formatBucketLabel("gemini-weekly", locale),
        badge: "Ahead",
        rawStatus: isPreview ? "surplus" : "untouched",
        remainingPct: isPreview ? 74 : 100,
        usedPct: isPreview ? 26 : 0,
        elapsedPct: isPreview ? 48.8 : 0,
        paceDeltaPct: isPreview ? -22.8 : 0,
        daysUntilReset: isPreview ? 3.58 : 7,
        dailyBudgetPct: isPreview ? 20.7 : 14.3,
        projectedDaysLeft: isPreview ? 10.2 : null,
        willExhaustEarly: false,
      },
      {
        bucketId: "3p-weekly",
        displayName: formatBucketLabel("3p-weekly", locale),
        badge: isPreview ? "Overburn" : "Ahead",
        rawStatus: isPreview ? "fast" : "untouched",
        remainingPct: isPreview ? 31 : 100,
        usedPct: isPreview ? 69 : 0,
        elapsedPct: isPreview ? 23.8 : 0,
        paceDeltaPct: isPreview ? 45.2 : 0,
        daysUntilReset: isPreview ? 5.33 : 7,
        dailyBudgetPct: isPreview ? 5.8 : 14.3,
        projectedDaysLeft: isPreview ? 1.1 : null,
        willExhaustEarly: isPreview,
      },
    ],
    memberBars: [
      {
        bucketId: "gemini-5h",
        allocatedPct: 25,
        burstMaxPct: 50,
        approvedExtraPct: 0,
        effectiveCeilingPct: 50,
        myUsedOfPoolPct: isPreview ? 11 : 0,
        utilizationOfCeilingPct: isPreview ? 22 : 0,
        poolOfficialRemainingPct: isPreview ? 86 : 100,
        elasticFrozen: false,
        hardBlockEnabled: true,
        windowResetAtMs: g5h,
      },
      {
        bucketId: "3p-5h",
        allocatedPct: 25,
        burstMaxPct: 50,
        approvedExtraPct: 0,
        effectiveCeilingPct: 50,
        myUsedOfPoolPct: isPreview ? 22 : 0,
        utilizationOfCeilingPct: isPreview ? 44 : 0,
        poolOfficialRemainingPct: isPreview ? 42 : 100,
        elasticFrozen: false,
        hardBlockEnabled: true,
        windowResetAtMs: c5h,
      },
    ],
    activePeerLeases: isPreview
      ? [
          {
            leaseId: "11111111-2222-4333-8444-555555555555",
            bucketId: "3p-5h",
            workloadKind: "heavy_swarm",
            estBurnPpmPerMin: 6_500,
            expiresAtMs: nowMs + 134_000,
            e2eeHintBlob: null,
          },
        ]
      : [],
    reconciliation: [],
    pendingGrants: [],
    localTelemetry: null,
    accountProfiles: isPreview ? createPreviewAccountProfiles(nowMs, locale) : null,
    switchSafety: {
      safeToSwitch: true,
      tier1Ready: true,
      activeLocalConversations: 0,
      activeChildConversations: 0,
      activePresenceLocks: 0,
      peerActiveLeases: 0,
      blockers: [],
      recommendedTier: 1,
      steps: buildOfflineSwitchSteps(true, locale),
    },
    auditSummary: {
      entryCount: 0,
      totalBytes: 0,
      zeroPiiVerified: true,
      recentEntries: [],
    },
    dryRunPreview: null,
    tokenSaverDirective:
      locale === "zh-CN"
        ? `[家庭配额省流护航模式 — ${formatBucketLabel("3p-5h", locale, true)}] 请优先按精确行号读取文件、合并并行工具调用并保持精炼输出，以节约家庭共享配额。`
        : `[Family Quota Token-Saver Mode — ${formatBucketLabel("3p-5h", locale, true)}] Prefer surgical line-range reads, batch tool calls, and concise output to conserve shared family budget.`,
  };
}

function createPreviewGrants(locale: UiLocale): LoadedGrantItem[] {
  return [
    {
      grantId: "22222222-3333-4444-8555-666666666666",
      accountBlindId: "b".repeat(64),
      bucketId: "3p-5h",
      extraPpm: 200_000,
      status: "pending",
      approveCount: 1,
      rejectCount: 0,
      requiredApprovals: 3,
      eligibleVoterCount: 5,
      myVote: null,
      decryptedReason:
        locale === "zh-CN"
          ? "需要完成发布前的集成回归验证，预计 40 分钟内收尾。"
          : "Finishing pre-release integration regression run; wrapping up within 40 minutes.",
    },
  ];
}

function createPreviewChat(
  locale: UiLocale,
  nowMs: number,
): {
  rooms: ChatRoomItem[];
  members: ChatFamilyMemberItem[];
  activeRoomId: string;
  messages: ChatMessageItem[];
} {
  const isZh = locale === "zh-CN";
  const mainId = "33333333-4444-4555-8666-777777777777";
  const sprintId = "44444444-5555-4666-8777-888888888888";
  return {
    rooms: [
      {
        roomId: mainId,
        roomName: isZh ? "家庭主协同群" : "Family Main Room",
        keyVersion: 1,
        memberAccountBlindIds: ["a".repeat(64), "b".repeat(64), "c".repeat(64)],
      },
      {
        roomId: sprintId,
        roomName: isZh ? "发版冲刺小组" : "Release Sprint",
        keyVersion: 1,
        memberAccountBlindIds: ["a".repeat(64), "b".repeat(64)],
      },
    ],
    members: [
      { accountBlindId: "a".repeat(64), nickname: isZh ? "林晨" : "Alex", accessPolicy: "authorized" },
      { accountBlindId: "b".repeat(64), nickname: isZh ? "陈漫" : "Maya", accessPolicy: "authorized" },
      { accountBlindId: "c".repeat(64), nickname: isZh ? "周远" : "Liam", accessPolicy: "authorized" },
    ],
    activeRoomId: mainId,
    messages: [
      {
        msgId: "m1",
        senderAccountBlindId: "b".repeat(64),
        senderLabel: isZh ? "陈漫" : "Maya",
        msgKind: "text",
        text: isZh
          ? "我在跑一轮并发测试，大约 2 分钟后释放租约。"
          : "Running a short concurrent suite; releasing the lease in ~2 minutes.",
        sentAtMs: nowMs - 4 * 60_000,
      },
      {
        msgId: "m2",
        senderAccountBlindId: "a".repeat(64),
        senderLabel: isZh ? "林晨" : "Alex",
        msgKind: "quota_card",
        text: isZh
          ? `${t(locale, "chat_quota_card_prefix")} · ${formatBucketLabel("gemini-5h", locale, true)} 剩余 86% / 已用 14%`
          : `${t(locale, "chat_quota_card_prefix")} · ${formatBucketLabel("gemini-5h", locale, true)} 86% left / 14% used`,
        sentAtMs: nowMs - 2 * 60_000,
      },
    ],
  };
}

// ============================================================================
// Application Controller
// ============================================================================

class FamilyControlUiController {
  private readonly app: App;
  private readonly rootEl: HTMLElement;
  private readonly isStandalone: boolean;
  private locale: UiLocale;
  private view: UiAppViewState;
  private activeTab: PanelTabId = "quota";
  private accountWindow: AccountWindowKey = "5h";
  private maskEmails = true;
  private editingAliasKey: string | null = null;
  private connected = false;
  private hostCaps: HostCapabilities;
  private busyAction: string | null = null;
  private statusToast: {
    kind: "info" | "success" | "warning" | "danger";
    text: string;
  } | null = null;
  private pillAttached = false;
  private selfEraseArmed = false;
  private showPasskeyPlain = false;
  private receivedInitialResult = false;
  private hydratedPrivateProfiles = false;
  private userExplicitlySwitchedLocale = false;
  private loadedGrants: LoadedGrantItem[] = [];
  private chatRooms: ChatRoomItem[] = [];
  private chatFamilyMembers: ChatFamilyMemberItem[] = [];
  private activeChatRoomId = "";
  private chatMessages: ChatMessageItem[] = [];
  private lastHandoffUrl: string | null = null;

  constructor(rootEl: HTMLElement) {
    this.rootEl = rootEl;
    this.isStandalone =
      typeof window === "undefined" || !window.parent || window.parent === window;
    this.locale = readStoredLocale();
    this.view = createInitialPreviewViewState(this.locale, this.isStandalone);
    if (this.isStandalone) {
      this.loadedGrants = createPreviewGrants(this.locale);
      const chat = createPreviewChat(this.locale, Date.now());
      this.chatRooms = chat.rooms;
      this.chatFamilyMembers = chat.members;
      this.activeChatRoomId = chat.activeRoomId;
      this.chatMessages = chat.messages;
    }
    this.syncDocumentLanguage();

    this.app = new App(
      {
        name: "家庭配额与护栏控制 (Family Control)",
        version: "0.3.0",
      },
      {},
      { autoResize: true },
    );
  }

  private syncDocumentLanguage(): void {
    document.documentElement.lang = this.locale;
    document.title = t(this.locale, "app_title");
  }

  public async init(): Promise<void> {
    this.ensureInlineStyleMounted();

    // Register MCP App lifecycle handlers BEFORE connect()
    this.app.ontoolinput = (params) => {
      const tabArg = params.arguments?.tab;
      if (
        tabArg === "quota" ||
        tabArg === "guardrails" ||
        tabArg === "chat" ||
        tabArg === "switch" ||
        tabArg === "privacy"
      ) {
        this.activeTab = tabArg;
      }
      const locArg = params.arguments?.locale;
      if (locArg === "zh-CN" || locArg === "en") {
        this.applyLocaleLocalOnly(locArg, false);
      } else {
        this.render();
      }
    };

    this.app.ontoolresult = (result) => {
      this.receivedInitialResult = true;
      if (result.structuredContent) {
        this.ingestServerState(result.structuredContent as Record<string, unknown>);
      }
    };

    this.app.ontoolcancelled = (params) => {
      this.busyAction = null;
      if (params.reason) {
        this.setToast(
          "warning",
          t(this.locale, "toast_cancelled", { reason: params.reason }),
        );
      }
      this.render();
    };

    this.app.onhostcontextchanged = (ctx) => {
      if (ctx.theme) {
        applyDocumentTheme(ctx.theme);
      }
      if (ctx.styles?.variables) {
        applyHostStyleVariables(ctx.styles.variables);
      }
    };

    this.bindDelegatedEvents();
    this.render();
    this.startCountdownTicker();

    if (!this.isStandalone) {
      try {
        await this.app.connect();
        this.connected = true;
        this.hostCaps = this.app.getHostCapabilities();
        const hostCtx = this.app.getHostContext();
        if (hostCtx?.theme) {
          applyDocumentTheme(hostCtx.theme);
        }
        if (hostCtx?.styles?.variables) {
          applyHostStyleVariables(hostCtx.styles.variables);
        }
        this.render();

        setTimeout(() => {
          if (!this.receivedInitialResult && this.hostCaps?.serverTools) {
            void this.callUiTool("ui_get_state", { tab: this.activeTab }, true);
          }
        }, 120);
      } catch {
        this.connected = false;
        this.render();
      }
    }
  }

  private ensureInlineStyleMounted(): void {
    if (!document.getElementById("fc-app-inline-styles")) {
      const styleEl = document.createElement("style");
      styleEl.id = "fc-app-inline-styles";
      styleEl.textContent = APP_CSS;
      document.head.appendChild(styleEl);
    }
  }

  private startCountdownTicker(): void {
    setInterval(() => {
      const nowMs = Date.now();
      this.rootEl.querySelectorAll<HTMLElement>("[data-reset-ms]").forEach((node) => {
        const raw = node.getAttribute("data-reset-ms");
        const ms = raw && raw.length > 0 ? Number(raw) : Number.NaN;
        node.textContent = Number.isFinite(ms)
          ? formatCountdownLocalized(ms, nowMs, this.locale)
          : t(this.locale, "countdown_untouched");
      });
      this.rootEl
        .querySelectorAll<HTMLElement>("[data-reset-short-ms]")
        .forEach((node) => {
          const raw = node.getAttribute("data-reset-short-ms");
          const ms = raw && raw.length > 0 ? Number(raw) : Number.NaN;
          node.textContent = Number.isFinite(ms)
            ? formatCountdownShortLocalized(ms, nowMs, this.locale)
            : formatCountdownShortLocalized(null, nowMs, this.locale);
        });
      this.rootEl
        .querySelectorAll<HTMLElement>("[data-reset-exact-ms]")
        .forEach((node) => {
          const raw = node.getAttribute("data-reset-exact-ms");
          const ms = raw && raw.length > 0 ? Number(raw) : Number.NaN;
          const exact = Number.isFinite(ms)
            ? formatExactResetLocalized(ms, nowMs, this.locale)
            : "";
          node.textContent = exact ? `${t(this.locale, "exact_reset_label")} ${exact}` : "";
        });
    }, 1000);
  }

  private captureFormDrafts(): Map<string, string> {
    const drafts = new Map<string, string>();
    const controls = this.rootEl.querySelectorAll<
      HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
    >("input[id], select[id], textarea[id]");
    controls.forEach((el) => {
      if (el.id) {
        drafts.set(el.id, el.value);
      }
    });
    return drafts;
  }

  private restoreFormDrafts(drafts: Map<string, string>): void {
    if (drafts.size === 0) return;
    drafts.forEach((val, id) => {
      const el = this.rootEl.querySelector<
        HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
      >(`#${CSS.escape(id)}`);
      if (el && val !== "") {
        el.value = val;
      }
    });
  }

  private applyLocaleLocalOnly(nextLocale: UiLocale, persistServer: boolean): void {
    const normalized = normalizeUiLocale(nextLocale);
    this.locale = normalized;
    this.userExplicitlySwitchedLocale = true;
    writeStoredLocale(normalized);
    this.syncDocumentLanguage();

    if (this.isStandalone && !this.receivedInitialResult) {
      const prevPolicy = this.view.policy;
      const prevProfiles = this.view.accountProfiles;
      const prevDryRun = this.view.dryRunPreview;
      this.view = {
        ...createInitialPreviewViewState(normalized, true),
        policy: { ...prevPolicy, locale: normalized },
        accountProfiles: prevProfiles,
        dryRunPreview: prevDryRun ?? null,
      };
      this.loadedGrants = createPreviewGrants(normalized);
      const chat = createPreviewChat(normalized, Date.now());
      this.chatRooms = chat.rooms;
      this.chatFamilyMembers = chat.members;
      if (!this.chatRooms.some((r) => r.roomId === this.activeChatRoomId)) {
        this.activeChatRoomId = chat.activeRoomId;
      }
      this.chatMessages = chat.messages;
    } else {
      this.view = {
        ...this.view,
        locale: normalized,
        policy: { ...this.view.policy, locale: normalized },
        switchSafety: !this.receivedInitialResult
          ? {
              ...this.view.switchSafety,
              steps: buildOfflineSwitchSteps(
                this.view.switchSafety.safeToSwitch,
                normalized,
              ),
            }
          : this.view.switchSafety,
      };
    }
    this.render(true);

    if (persistServer && this.connected && this.hostCaps?.serverTools) {
      void this.app
        .callServerTool({
          name: "ui_set_policy",
          arguments: { locale: normalized, tab: this.activeTab },
        })
        .then((res) => {
          if (!res.isError && res.structuredContent) {
            this.ingestServerState(res.structuredContent as Record<string, unknown>);
          }
        })
        .catch(() => {
          // Local UI switch already succeeded
        });
    }
  }

  private ingestServerState(payload: Record<string, unknown>): void {
    const candidateState =
      payload.snapshot && payload.policy && payload.hub
        ? (payload as unknown as UiAppViewState)
        : payload.state && typeof payload.state === "object"
          ? (payload.state as UiAppViewState)
          : null;

    if (candidateState) {
      const serverLocale = normalizeUiLocale(
        candidateState.locale ??
          candidateState.policy?.locale ??
          (candidateState.snapshot as { locale?: unknown })?.locale ??
          DEFAULT_UI_LOCALE,
      );

      if (!this.userExplicitlySwitchedLocale || serverLocale === this.locale) {
        this.locale = serverLocale;
        writeStoredLocale(serverLocale);
        this.syncDocumentLanguage();
      }

      const prevDryRun = this.view.dryRunPreview;
      const incomingProfiles =
        candidateState.accountProfiles !== undefined
          ? candidateState.accountProfiles
          : this.view.accountProfiles ?? null;

      if (incomingProfiles?.profiles.some((p) => typeof p.email === "string" && p.email.length > 0)) {
        this.hydratedPrivateProfiles = true;
      }

      this.view = {
        ...candidateState,
        locale: this.locale,
        policy: {
          ...candidateState.policy,
          composerCoexistCompact: candidateState.policy.composerCoexistCompact ?? true,
          sidebarAccountSwitcherEnabled:
            candidateState.policy.sidebarAccountSwitcherEnabled ?? true,
        },
        accountProfiles: incomingProfiles,
        dryRunPreview: candidateState.dryRunPreview ?? prevDryRun ?? null,
      };
      if (
        candidateState.activeTab &&
        candidateState.activeTab !== this.activeTab &&
        !this.busyAction
      ) {
        this.activeTab = candidateState.activeTab;
      }
    }
    this.render(true);
  }

  private setToast(
    kind: "info" | "success" | "warning" | "danger",
    text: string,
  ): void {
    this.statusToast = { kind, text };
  }

  private async callUiTool(
    toolName: string,
    args: Record<string, unknown> = {},
    silent = false,
  ): Promise<Record<string, unknown> | null> {
    if (!this.connected || !this.hostCaps?.serverTools) {
      if (!silent) {
        this.setToast("info", t(this.locale, "toast_standalone_readonly"));
        this.render(true);
      }
      return null;
    }

    this.busyAction = toolName;
    this.render(true);
    try {
      const res = await this.app.callServerTool({
        name: toolName,
        arguments: args,
      });
      this.busyAction = null;
      if (res.isError) {
        const errMsg =
          (res.structuredContent?.message as string | undefined) ??
          t(this.locale, "toast_tool_error");
        this.setToast("danger", errMsg);
        this.render(true);
        return null;
      }
      const structured = (res.structuredContent ?? {}) as Record<string, unknown>;
      this.ingestServerState(structured);
      return structured;
    } catch (err) {
      this.busyAction = null;
      const msg = err instanceof Error ? err.message : String(err);
      if (!silent) {
        this.setToast("danger", t(this.locale, "toast_tool_failed", { msg }));
      }
      this.render(true);
      return null;
    }
  }

  private async handleInjectTokenSaverPill(clear = false): Promise<void> {
    if (!this.connected || !this.hostCaps?.updateModelContext) {
      this.setToast("info", t(this.locale, "toast_pill_need_chat"));
      this.render(true);
      return;
    }

    this.busyAction = "context_pill";
    this.render(true);
    try {
      if (clear) {
        await this.app.updateModelContext({ content: [] });
        this.pillAttached = false;
        this.setToast("info", t(this.locale, "toast_pill_cleared"));
      } else {
        await this.app.updateModelContext({
          content: [
            {
              type: "text",
              text: this.view.tokenSaverDirective,
              _meta: {
                "com.google.antigravity/ui": {
                  label: t(this.locale, "pill_ui_label"),
                },
              },
            },
          ],
        });
        this.pillAttached = true;
        this.setToast("success", t(this.locale, "toast_pill_attached"));
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.setToast("danger", t(this.locale, "toast_pill_error", { msg }));
    } finally {
      this.busyAction = null;
      this.render(true);
    }
  }

  private buildShareQuotaCardText(): string {
    const nonFlow = this.view.snapshot.buckets.filter(
      (b) => !isFlowBucketId(b.bucketId),
    );
    const fiveHourBuckets = nonFlow.filter((b) => b.window === "5h");
    const chosen = fiveHourBuckets.length > 0 ? fiveHourBuckets.slice(0, 2) : nonFlow.slice(0, 1);
    if (chosen.length === 0) {
      return t(this.locale, "chat_quota_card_empty");
    }
    const nowMs = Date.now();
    const parts = chosen.map((b) => {
      const rem = formatPctCompact(b.remainingPpm / 10_000);
      const used = formatPctCompact(100 - b.remainingPpm / 10_000);
      const label = formatBucketLabel(b.bucketId, this.locale, true);
      const exact = formatExactResetLocalized(b.resetAtMs, nowMs, this.locale);
      const metric = t(this.locale, "rem_used_label", { rem, used });
      return exact ? `${label}: ${metric} (${exact})` : `${label}: ${metric}`;
    });
    return `${t(this.locale, "chat_quota_card_prefix")} · ${parts.join(" | ")}`;
  }

  private bindDelegatedEvents(): void {
    this.rootEl.addEventListener("click", (ev) => {
      const target = (ev.target as HTMLElement | null)?.closest<HTMLElement>(
        "[data-action]",
      );
      if (!target) return;
      const action = target.getAttribute("data-action");
      if (!action) return;

      if (action === "set-locale") {
        const nextLoc = target.getAttribute("data-locale");
        if (nextLoc === "zh-CN" || nextLoc === "en") {
          this.applyLocaleLocalOnly(nextLoc, true);
        }
        return;
      }

      if (action === "switch-tab") {
        const tab = target.getAttribute("data-tab") as PanelTabId | null;
        if (tab) {
          this.activeTab = tab;
          this.selfEraseArmed = false;
          this.editingAliasKey = null;
          this.render(false);
          if (
            tab === "switch" &&
            this.connected &&
            this.hostCaps?.serverTools &&
            !this.hydratedPrivateProfiles
          ) {
            void this.callUiTool("ui_get_state", { tab: "switch" }, true);
          }
        }
        return;
      }

      if (action === "set-acct-window") {
        const win = target.getAttribute("data-win");
        if (win === "5h" || win === "weekly") {
          this.accountWindow = win;
          this.render(true);
        }
        return;
      }

      if (action === "toggle-email-mask") {
        this.maskEmails = !this.maskEmails;
        this.render(true);
        return;
      }

      if (action === "start-edit-alias") {
        const key = target.getAttribute("data-profile-key");
        if (key) {
          this.editingAliasKey = key;
          this.render(false);
          const input = this.rootEl.querySelector<HTMLInputElement>("#fc-alias-input");
          input?.focus();
          input?.select();
        }
        return;
      }

      if (action === "cancel-edit-alias") {
        this.editingAliasKey = null;
        this.render(false);
        return;
      }

      if (action === "dismiss-toast") {
        this.statusToast = null;
        this.render(true);
        return;
      }

      if (action === "refresh") {
        if (!this.connected) {
          this.view = {
            ...this.view,
            serverTimeMs: Date.now(),
            snapshot: { ...this.view.snapshot, updatedAtMs: Date.now() },
          };
          this.setToast("success", t(this.locale, "toast_refreshed"));
          this.render(true);
          return;
        }
        void this.callUiTool("ui_refresh", {
          tab: this.activeTab,
          locale: this.locale,
        }).then((res) => {
          if (res) {
            this.setToast("success", t(this.locale, "toast_refreshed"));
            this.render(true);
          }
        });
        return;
      }

      if (action === "inject-pill") {
        void this.handleInjectTokenSaverPill(false);
        return;
      }

      if (action === "clear-pill") {
        void this.handleInjectTokenSaverPill(true);
        return;
      }

      if (action === "toggle-policy") {
        const key = target.getAttribute("data-policy-key");
        if (!key) return;
        const current = Boolean(
          (this.view.policy as unknown as Record<string, unknown>)[key],
        );
        if (!this.connected) {
          this.view = {
            ...this.view,
            policy: {
              ...this.view.policy,
              [key]: !current,
            },
          };
          this.setToast("info", t(this.locale, "toast_standalone_preview"));
          this.render(true);
          return;
        }
        void this.callUiTool("ui_set_policy", {
          [key]: !current,
          locale: this.locale,
          tab: this.activeTab,
        }).then((res) => {
          if (res) {
            this.setToast("success", t(this.locale, "toast_policy_updated"));
            this.render(true);
          }
        });
        return;
      }

      if (action === "run-switch-check") {
        if (!this.connected) {
          this.setToast("info", t(this.locale, "toast_switch_checked"));
          this.render(true);
          return;
        }
        void this.callUiTool("ui_switch_check", { locale: this.locale }).then(
          (res) => {
            if (res) {
              this.setToast("info", t(this.locale, "toast_switch_checked"));
              this.render(true);
            }
          },
        );
        return;
      }

      if (action === "toggle-passkey-vis") {
        this.showPasskeyPlain = !this.showPasskeyPlain;
        const input = this.rootEl.querySelector<HTMLInputElement>(
          "#fc-enroll-passkey",
        );
        if (input) {
          input.type = this.showPasskeyPlain ? "text" : "password";
          target.textContent = this.showPasskeyPlain
            ? t(this.locale, "btn_hide")
            : t(this.locale, "btn_show");
        }
        return;
      }

      if (action === "dry-run-pulse") {
        if (!this.connected) {
          const nowMs = Date.now();
          const minuteMs = Math.floor(nowMs / 60_000) * 60_000;
          const envelope = {
            schemaVersion: 2 as const,
            familyId: "00000000-0000-4000-8000-000000000000",
            activeAccountBlindId: "0".repeat(64),
            knownPolicyRevision: 1,
            quotaSample: {
              sampledAtMinuteMs: minuteMs,
              buckets: this.view.snapshot.buckets
                .filter((b) => !isFlowBucketId(b.bucketId))
                .map((b) => ({
                  bucketId: b.bucketId,
                  remainingPpm: b.remainingPpm,
                  resetAtMs: b.resetAtMs,
                })),
            },
            leaseAction: { op: "none" as const },
            eventsBatch: [],
          };
          this.view = {
            ...this.view,
            dryRunPreview: {
              generatedAtMs: nowMs,
              byteLength: JSON.stringify(envelope).length,
              endpointPath: "/api/v1/sync/pulse",
              envelope,
            },
          };
          this.setToast("success", t(this.locale, "toast_dry_run_ok"));
          this.render(true);
          return;
        }
        void this.callUiTool("ui_dry_run_pulse", {}).then((res) => {
          if (res?.dryRunPreview) {
            this.view = {
              ...this.view,
              dryRunPreview:
                res.dryRunPreview as UiAppViewState["dryRunPreview"],
            };
            this.setToast("success", t(this.locale, "toast_dry_run_ok"));
            this.render(true);
          }
        });
        return;
      }

      if (action === "refresh-audit") {
        void this.callUiTool("ui_audit_log", { limit: 25 }).then((res) => {
          if (res) {
            this.view = {
              ...this.view,
              auditSummary: {
                entryCount: Array.isArray(res.entries) ? res.entries.length : 0,
                totalBytes: Number(res.totalBytes ?? 0),
                zeroPiiVerified: Boolean(res.zeroPiiVerified ?? true),
                recentEntries: (res.entries as OutboundAuditEntry[]) ?? [],
              },
            };
            this.setToast("info", t(this.locale, "toast_audit_reloaded"));
            this.render(true);
          }
        });
        return;
      }

      if (action === "reload-votes") {
        void this.callUiTool("ui_list_grants", {}).then((res) => {
          if (res && Array.isArray(res.grants)) {
            this.loadedGrants = res.grants as LoadedGrantItem[];
            this.render(true);
          }
        });
        return;
      }

      if (action === "vote-grant") {
        const grantId = target.getAttribute("data-grant-id");
        const vote = target.getAttribute("data-vote");
        if (!grantId || (vote !== "approve" && vote !== "reject")) return;
        if (!this.connected) {
          this.loadedGrants = this.loadedGrants.map((g) => {
            if (g.grantId !== grantId) return g;
            const approveCount = g.approveCount + (vote === "approve" ? 1 : 0);
            const rejectCount = g.rejectCount + (vote === "reject" ? 1 : 0);
            const status =
              approveCount >= g.requiredApprovals
                ? "approved"
                : rejectCount >= g.requiredApprovals
                  ? "rejected"
                  : "pending";
            return { ...g, approveCount, rejectCount, status, myVote: vote };
          });
          this.setToast("info", t(this.locale, "toast_standalone_preview"));
          this.render(true);
          return;
        }
        void this.callUiTool("ui_vote_grant", { grantId, vote }).then((res) => {
          if (res?.voteResult) {
            const vr = res.voteResult as {
              status: string;
              approveCount: number;
              requiredApprovals: number;
            };
            this.setToast(
              "success",
              t(this.locale, "toast_vote_ok", {
                status: this.localizeVoteStatus(vr.status),
                approve: vr.approveCount,
                req: vr.requiredApprovals,
              }),
            );
            void this.callUiTool("ui_list_grants", {}, true).then((lr) => {
              if (lr && Array.isArray(lr.grants)) {
                this.loadedGrants = lr.grants as LoadedGrantItem[];
              }
              this.render(true);
            });
          }
        });
        return;
      }

      if (action === "issue-web-handoff") {
        if (!this.connected) {
          this.lastHandoffUrl = "https://agy.example.com/#handoff=preview-5m-token";
          this.setToast("success", t(this.locale, "toast_handoff_ok"));
          this.render(true);
          return;
        }
        void this.callUiTool("ui_web_handoff", {}).then((res) => {
          if (res && typeof res.dashboardUrl === "string" && res.dashboardUrl) {
            const tok = typeof res.handoffToken === "string" ? res.handoffToken : "";
            this.lastHandoffUrl = tok
              ? `${res.dashboardUrl.replace(/\/+$/, "")}/#handoff=${tok}`
              : res.dashboardUrl;
            this.setToast("success", t(this.locale, "toast_handoff_ok"));
            this.render(true);
          }
        });
        return;
      }

      if (action === "copy-handoff") {
        if (this.lastHandoffUrl && navigator.clipboard?.writeText) {
          void navigator.clipboard.writeText(this.lastHandoffUrl).then(() => {
            this.setToast("success", t(this.locale, "toast_copied"));
            this.render(true);
          });
        }
        return;
      }

      if (action === "reload-chat") {
        void this.callUiTool("ui_chat_rooms", {}).then((res) => {
          if (res) {
            this.chatRooms = (res.rooms as ChatRoomItem[]) ?? [];
            this.chatFamilyMembers =
              (res.familyMembers as ChatFamilyMemberItem[]) ?? [];
            if (!this.activeChatRoomId && this.chatRooms[0]) {
              this.activeChatRoomId = this.chatRooms[0].roomId;
            }
            if (this.activeChatRoomId) {
              void this.callUiTool(
                "ui_chat_msgs",
                { roomId: this.activeChatRoomId },
                true,
              ).then((mr) => {
                if (mr && Array.isArray(mr.messages)) {
                  this.chatMessages = mr.messages as ChatMessageItem[];
                }
                this.render(true);
              });
            } else {
              this.render(true);
            }
          }
        });
        return;
      }

      if (action === "select-chat-room") {
        const rid = target.getAttribute("data-room-id") || "";
        if (!rid) return;
        this.activeChatRoomId = rid;
        if (!this.connected) {
          this.render(true);
          return;
        }
        void this.callUiTool("ui_chat_msgs", { roomId: rid }).then((mr) => {
          if (mr && Array.isArray(mr.messages)) {
            this.chatMessages = mr.messages as ChatMessageItem[];
          }
          this.render(true);
        });
        return;
      }

      if (action === "chat-share-quota") {
        if (!this.activeChatRoomId) return;
        const txt = this.buildShareQuotaCardText();
        if (!this.connected) {
          this.chatMessages = [
            ...this.chatMessages,
            {
              msgId: `preview-${Date.now()}`,
              senderAccountBlindId: "a".repeat(64),
              senderLabel: this.locale === "zh-CN" ? "林晨" : "Alex",
              msgKind: "quota_card",
              text: txt,
              sentAtMs: Date.now(),
            },
          ];
          this.setToast("success", t(this.locale, "toast_chat_sent"));
          this.render(true);
          return;
        }
        void this.callUiTool("ui_chat_send", {
          roomId: this.activeChatRoomId,
          text: txt,
          msgKind: "quota_card",
        }).then((res) => {
          if (res) {
            this.setToast("success", t(this.locale, "toast_chat_sent"));
            void this.callUiTool(
              "ui_chat_msgs",
              { roomId: this.activeChatRoomId },
              true,
            ).then((mr) => {
              if (mr && Array.isArray(mr.messages)) {
                this.chatMessages = mr.messages as ChatMessageItem[];
              }
              this.render(true);
            });
          }
        });
        return;
      }

      if (action === "arm-self-erase") {
        this.selfEraseArmed = !this.selfEraseArmed;
        this.render(true);
        return;
      }

      if (action === "confirm-self-erase") {
        this.selfEraseArmed = false;
        void this.callUiTool("ui_self_erase", { confirmErase: true }).then(
          (res) => {
            if (res) {
              this.setToast("success", t(this.locale, "toast_erase_ok"));
              this.render(false);
            }
          },
        );
      }
    });

    this.rootEl.addEventListener("submit", (ev) => {
      const form = ev.target as HTMLFormElement | null;
      if (!form) return;
      ev.preventDefault();

      if (form.id === "fc-alias-form") {
        const profileKey = form.getAttribute("data-profile-key") || "";
        const aliasInput = form.querySelector<HTMLInputElement>("#fc-alias-input");
        const alias = (aliasInput?.value ?? "").trim().slice(0, 32);
        if (!profileKey) return;
        this.editingAliasKey = null;
        if (!this.connected) {
          if (this.view.accountProfiles) {
            this.view = {
              ...this.view,
              accountProfiles: {
                ...this.view.accountProfiles,
                updatedAtMs: Date.now(),
                profiles: this.view.accountProfiles.profiles.map((p) =>
                  p.profileKey === profileKey ? { ...p, alias } : p,
                ),
              },
            };
          }
          this.setToast("success", t(this.locale, "toast_alias_saved"));
          this.render(false);
          return;
        }
        void this.callUiTool("ui_set_alias", { profileKey, alias }).then((res) => {
          if (res) {
            this.setToast("success", t(this.locale, "toast_alias_saved"));
            this.render(false);
          }
        });
        return;
      }

      if (form.id === "fc-chat-create-form") {
        const nameIn = form.querySelector<HTMLInputElement>("#fc-chat-room-name");
        const roomName = nameIn?.value.trim() || "";
        const checked = Array.from(
          form.querySelectorAll<HTMLInputElement>("input.fc-chat-cb:checked"),
        ).map((el) => el.value);
        if (!roomName || checked.length === 0 || checked.length > 6) return;
        if (!this.connected) {
          const rid = `preview-room-${Date.now()}`;
          this.chatRooms = [
            ...this.chatRooms,
            { roomId: rid, roomName, keyVersion: 1, memberAccountBlindIds: checked },
          ];
          this.activeChatRoomId = rid;
          if (nameIn) nameIn.value = "";
          this.render(false);
          return;
        }
        void this.callUiTool("ui_chat_create", {
          roomName,
          memberAccountBlindIds: checked,
        }).then((res) => {
          if (res?.roomId) {
            this.activeChatRoomId = String(res.roomId);
            if (nameIn) nameIn.value = "";
            void this.callUiTool("ui_chat_rooms", {}, true).then((rr) => {
              if (rr) {
                this.chatRooms = (rr.rooms as ChatRoomItem[]) ?? [];
                this.chatFamilyMembers =
                  (rr.familyMembers as ChatFamilyMemberItem[]) ?? [];
              }
              this.render(true);
            });
          }
        });
        return;
      }

      if (form.id === "fc-chat-send-form") {
        const msgIn = form.querySelector<HTMLInputElement>("#fc-chat-msg-input");
        const text = msgIn?.value.trim() || "";
        if (!this.activeChatRoomId || !text) return;
        if (msgIn) msgIn.value = "";
        if (!this.connected) {
          this.chatMessages = [
            ...this.chatMessages,
            {
              msgId: `preview-msg-${Date.now()}`,
              senderAccountBlindId: "a".repeat(64),
              senderLabel: this.locale === "zh-CN" ? "林晨" : "Alex",
              msgKind: "text",
              text,
              sentAtMs: Date.now(),
            },
          ];
          this.render(true);
          return;
        }
        void this.callUiTool("ui_chat_send", {
          roomId: this.activeChatRoomId,
          text,
          msgKind: "text",
        }).then((res) => {
          if (res) {
            this.setToast("success", t(this.locale, "toast_chat_sent"));
            void this.callUiTool(
              "ui_chat_msgs",
              { roomId: this.activeChatRoomId },
              true,
            ).then((mr) => {
              if (mr && Array.isArray(mr.messages)) {
                this.chatMessages = mr.messages as ChatMessageItem[];
              }
              this.render(true);
            });
          }
        });
        return;
      }

      if (form.id === "fc-grant-form") {
        const bucketId = (
          form.querySelector<HTMLSelectElement>("#fc-grant-bucket")?.value ?? "3p-5h"
        ).trim();
        const extraPpm = Number(
          form.querySelector<HTMLSelectElement>("#fc-grant-ppm")?.value ?? "200000",
        );
        const reasonInput = form.querySelector<HTMLInputElement>("#fc-grant-reason");
        const reason = reasonInput?.value.trim() || undefined;
        if (!this.connected) {
          this.loadedGrants = [
            {
              grantId: `preview-grant-${Date.now()}`,
              accountBlindId: "a".repeat(64),
              bucketId,
              extraPpm,
              status: "pending",
              approveCount: 1,
              rejectCount: 0,
              requiredApprovals: 3,
              eligibleVoterCount: 5,
              decryptedReason: reason ?? null,
            },
            ...this.loadedGrants,
          ];
          this.setToast("info", t(this.locale, "toast_standalone_preview"));
          this.render(false);
          return;
        }
        void this.callUiTool("ui_request_grant", {
          bucketId,
          extraPpm,
          reason,
        }).then((res) => {
          if (res?.grantResult) {
            const gr = res.grantResult as { requested: boolean; message: string };
            this.setToast(gr.requested ? "success" : "warning", gr.message);
            this.render(false);
          }
        });
        return;
      }

      if (form.id === "fc-enroll-form") {
        const endpointUrl =
          form.querySelector<HTMLInputElement>("#fc-enroll-endpoint")?.value.trim() ??
          "";
        const familyId =
          form.querySelector<HTMLInputElement>("#fc-enroll-family")?.value.trim() ??
          "";
        const passkeyInput =
          form.querySelector<HTMLInputElement>("#fc-enroll-passkey");
        const familyPasskey = passkeyInput?.value ?? "";
        const enrollmentCode =
          form.querySelector<HTMLInputElement>("#fc-enroll-code")?.value.trim() ?? "";
        const deviceLabel =
          form.querySelector<HTMLInputElement>("#fc-enroll-label")?.value.trim() ||
          undefined;

        if (passkeyInput) {
          passkeyInput.value = "";
        }
        this.showPasskeyPlain = false;

        void this.callUiTool("ui_enroll_hub", {
          endpointUrl,
          familyId,
          familyPasskey,
          enrollmentCode,
          deviceLabel,
        }).then((res) => {
          if (res?.enrollment) {
            this.setToast("success", t(this.locale, "toast_enrolled_ok"));
            this.render(false);
          }
        });
      }
    });
  }

  // ==========================================================================
  // Section Renderers
  // ==========================================================================

  private localizeVoteStatus(status: string): string {
    if (status === "approved") return t(this.locale, "vote_status_approved");
    if (status === "rejected") return t(this.locale, "vote_status_rejected");
    return t(this.locale, "vote_status_pending");
  }

  private getVisibleGrants(): LoadedGrantItem[] {
    const raw =
      this.loadedGrants.length > 0
        ? this.loadedGrants
        : (this.view.pendingGrants ?? []).map((g) => ({
            ...g,
            decryptedReason: null,
          }));
    return raw.filter((g) => !isFlowBucketId(g.bucketId));
  }

  private renderModeBadge(): string {
    const mode = this.view.snapshot.mode;
    if (mode === "personal_bypass") {
      return `<span class="fc-badge fc-badge-info"><span class="fc-dot"></span>${escapeHtml(t(this.locale, "mode_personal_bypass"))}</span>`;
    }
    if (mode === "restricted_family") {
      return `<span class="fc-badge fc-badge-danger"><span class="fc-dot"></span>${escapeHtml(t(this.locale, "mode_restricted"))}</span>`;
    }
    if (mode === "signed_out") {
      return `<span class="fc-badge fc-badge-neutral"><span class="fc-dot"></span>${escapeHtml(t(this.locale, "mode_signed_out"))}</span>`;
    }
    if (this.view.hub.enrolled) {
      return `<span class="fc-badge fc-badge-accent"><span class="fc-dot"></span>${escapeHtml(t(this.locale, "mode_family_e2ee"))}</span>`;
    }
    return `<span class="fc-badge fc-badge-neutral"><span class="fc-dot"></span>${escapeHtml(t(this.locale, "mode_local_only"))}</span>`;
  }

  private renderLanguageTogglePill(): string {
    const isZh = this.locale === "zh-CN";
    return `
      <div class="fc-seg" role="group" aria-label="${escapeHtml(t(this.locale, "lang_switch_aria"))}">
        <button
          type="button"
          class="fc-seg-btn"
          data-action="set-locale"
          data-locale="zh-CN"
          aria-pressed="${isZh ? "true" : "false"}"
          title="${escapeHtml(t(this.locale, "lang_zh_title"))}"
        >中文</button>
        <button
          type="button"
          class="fc-seg-btn"
          data-action="set-locale"
          data-locale="en"
          aria-pressed="${!isZh ? "true" : "false"}"
          title="${escapeHtml(t(this.locale, "lang_en_title"))}"
        >EN</button>
      </div>
    `;
  }

  private renderReconciliationBanner(): string {
    const alerts = (this.view.reconciliation || []).filter(
      (r) =>
        !isFlowBucketId(r.bucketId) &&
        (r.status === "alert_unattributed" || r.status === "alert_ghost_drop"),
    );
    if (alerts.length === 0) return "";
    return `
      <div class="fc-banner fc-banner-danger" role="alert">
        <div class="fc-banner-top">
          <span class="fc-banner-title">${fcIcon("alert", 15)}${escapeHtml(t(this.locale, "recon_alert_title"))}</span>
        </div>
        <div class="fc-banner-body">
          ${alerts
            .map((r) =>
              escapeHtml(
                t(this.locale, "recon_alert_body", {
                  bucket: formatBucketLabel(r.bucketId, this.locale),
                  official: r.officialUsedPct.toFixed(1),
                  reported: r.reportedTotalUsedPct.toFixed(1),
                  gap: r.unattributedGapPct.toFixed(1),
                }),
              ),
            )
            .join("<br/>")}
        </div>
      </div>
    `;
  }

  private renderPeerLeaseAlertBanner(): string {
    const leases = (this.view.activePeerLeases || []).filter(
      (l) => !isFlowBucketId(l.bucketId),
    );
    if (leases.length === 0) return "";
    const nowMs = Date.now();
    const rows = leases
      .map((l) => {
        const burnPctMin = (l.estBurnPpmPerMin / 10_000).toFixed(2);
        const expText = formatCountdownLocalized(l.expiresAtMs, nowMs, this.locale);
        const kindLabel =
          l.workloadKind === "heavy_swarm"
            ? t(this.locale, "lease_kind_swarm")
            : t(this.locale, "lease_kind_goal");
        const bucketLabel = formatBucketLabel(l.bucketId, this.locale);
        return `
          <div class="fc-lease-row">
            <span><strong>${escapeHtml(bucketLabel)}</strong> (${escapeHtml(kindLabel)})</span>
            <span class="fc-badge fc-badge-warning fc-mono">
              ${fcIcon("clock", 12)}~${escapeHtml(burnPctMin)}%${escapeHtml(t(this.locale, "lease_burn_per_min"))} / <span data-reset-ms="${l.expiresAtMs}">${escapeHtml(expText)}</span>
            </span>
          </div>
        `;
      })
      .join("");

    return `
      <div class="fc-banner fc-banner-info" role="alert">
        <div class="fc-banner-top">
          <span class="fc-banner-title">
            <span class="fc-dot" style="color:var(--l2);"></span>
            ${escapeHtml(t(this.locale, "lease_alert_title"))} (${leases.length})
          </span>
          <span class="fc-badge fc-badge-info">${escapeHtml(t(this.locale, "lease_alert_badge"))}</span>
        </div>
        <div class="fc-lease-list">${rows}</div>
        <div class="fc-banner-body">${escapeHtml(t(this.locale, "lease_alert_hint"))}</div>
      </div>
    `;
  }

  private findBucket(id: string): LocalQuotaBucketState | undefined {
    return this.view.snapshot.buckets.find(
      (b) => b.bucketId === id && !isFlowBucketId(b.bucketId),
    );
  }

  private renderPoolCard(params: {
    poolTitle: string;
    poolDesc: string;
    fiveHour: LocalQuotaBucketState | undefined;
    weekly: LocalQuotaBucketState | undefined;
    pace: UiWeeklyPaceView | undefined;
    floorBar: UiBudgetFloorBarView | undefined;
  }): string {
    const nowMs = Date.now();
    const pct5h = params.fiveHour
      ? Math.min(100, Math.max(0, params.fiveHour.remainingPpm / 10_000))
      : 100;
    const used5h = 100 - pct5h;
    const pct7d = params.weekly
      ? Math.min(100, Math.max(0, params.weekly.remainingPpm / 10_000))
      : 100;
    const used7d = 100 - pct7d;

    const tier5h = getAlertTierMeta(pct5h, this.locale);
    const tier7d = getAlertTierMeta(pct7d, this.locale);
    const worstTier = tier5h.level >= tier7d.level ? tier5h : tier7d;

    const reset5hMs = params.fiveHour?.resetAtMs ?? null;
    const reset7dMs = params.weekly?.resetAtMs ?? null;
    const exact5h = formatExactResetLocalized(reset5hMs, nowMs, this.locale);
    const exact7d = formatExactResetLocalized(reset7dMs, nowMs, this.locale);

    const rawBadge = params.pace?.badge ?? "Ahead";
    const paceLabel = localizePaceBadge(rawBadge, this.locale);
    const paceTip =
      rawBadge === "Overburn"
        ? t(this.locale, "pace_tip_overburn")
        : rawBadge === "Ahead"
          ? t(this.locale, "pace_tip_ahead")
          : t(this.locale, "pace_tip_on_track");
    const paceStyle =
      rawBadge === "Overburn"
        ? "background:var(--warn-bg);border-color:var(--warn-border);color:var(--warn-ink);"
        : "";
    const dailyPct = params.pace ? params.pace.dailyBudgetPct.toFixed(1) : "14.3";

    const rem5hStr = formatPctCompact(pct5h);
    const used5hStr = formatPctCompact(used5h);
    const rem7dStr = formatPctCompact(pct7d);
    const used7dStr = formatPctCompact(used7d);
    const suffix5h =
      this.locale === "zh-CN"
        ? `剩余 / 已用 ${used5hStr}%`
        : `left / ${used5hStr}% used`;
    const suffix7d =
      this.locale === "zh-CN"
        ? `剩余 / 已用 ${used7dStr}%`
        : `left / ${used7dStr}% used`;

    const floorHtml = params.floorBar
      ? this.renderFloorBarBlock(params.floorBar)
      : "";

    return `
      <section class="fc-card">
        <div class="fc-card-head">
          <div class="fc-card-titles">
            <h3 class="fc-card-title">${escapeHtml(params.poolTitle)}</h3>
            <p class="fc-meta-note">${escapeHtml(params.poolDesc)}</p>
          </div>
          <span class="fc-tier-badge">
            <span class="fc-dot" style="color:${escapeHtml(worstTier.color)};"></span>
            ${escapeHtml(worstTier.label)}
          </span>
        </div>

        <div class="fc-window-block">
          <div class="fc-line-split">
            <span class="fc-window-name">${escapeHtml(t(this.locale, "window_5h_label"))}</span>
            <span class="fc-pct-readout">
              <span class="fc-pct-hero">${escapeHtml(rem5hStr)}%</span>
              <span>${escapeHtml(suffix5h)}</span>
            </span>
          </div>
          ${renderTickBar(
            pct5h,
            tier5h.color,
            `${params.poolTitle} ${t(this.locale, "window_5h_label")} ${rem5hStr}%`,
          )}
          <div class="fc-reset-line">
            <span data-reset-short-ms="${reset5hMs ?? ""}">${escapeHtml(formatCountdownShortLocalized(reset5hMs, nowMs, this.locale))}</span>
            <span class="fc-mono" data-reset-exact-ms="${reset5hMs ?? ""}">${exact5h ? escapeHtml(`${t(this.locale, "exact_reset_label")} ${exact5h}`) : ""}</span>
          </div>
        </div>

        <div class="fc-window-block fc-window-divider">
          <div class="fc-line-split">
            <span class="fc-window-name">${escapeHtml(t(this.locale, "window_7d_label"))}</span>
            <span class="fc-pct-readout">
              <span class="fc-pct-hero">${escapeHtml(rem7dStr)}%</span>
              <span>${escapeHtml(suffix7d)}</span>
            </span>
          </div>
          ${renderTickBar(
            pct7d,
            tier7d.color,
            `${params.poolTitle} ${t(this.locale, "window_7d_label")} ${rem7dStr}%`,
          )}
          <div class="fc-reset-line">
            <span data-reset-short-ms="${reset7dMs ?? ""}">${escapeHtml(formatCountdownShortLocalized(reset7dMs, nowMs, this.locale))}</span>
            <span class="fc-mono" data-reset-exact-ms="${reset7dMs ?? ""}">${exact7d ? escapeHtml(`${t(this.locale, "exact_reset_label")} ${exact7d}`) : ""}</span>
          </div>
          <div class="fc-pace-strip" style="${paceStyle}" title="${escapeHtml(paceTip)}">
            <span>${escapeHtml(t(this.locale, "pace_prefix"))}：<strong>${escapeHtml(paceLabel)}</strong></span>
            <span class="fc-mono">${escapeHtml(t(this.locale, "daily_allowance_label"))} <strong>${escapeHtml(dailyPct)}%${escapeHtml(t(this.locale, "per_day_suffix"))}</strong></span>
          </div>
        </div>

        ${floorHtml}
      </section>
    `;
  }

  private renderFloorBarBlock(bar: UiBudgetFloorBarView): string {
    const floorLeft = Math.min(100, Math.max(0, bar.allocatedPct));
    const elasticWidth = Math.max(
      0,
      Math.min(100, bar.effectiveCeilingPct) - floorLeft,
    );
    const fillWidth = Math.min(100, Math.max(0, bar.myUsedOfPoolPct));
    const fillColor =
      bar.utilizationOfCeilingPct >= 95
        ? "var(--l5)"
        : bar.utilizationOfCeilingPct >= 80
          ? "var(--l4)"
          : "var(--l1)";

    return `
      <div class="fc-floor-box">
        <div class="fc-row-between">
          <span class="fc-label" style="color:var(--ink);">${escapeHtml(t(this.locale, "floor_bar_title"))}</span>
          ${
            bar.elasticFrozen
              ? `<span class="fc-badge fc-badge-warning">${escapeHtml(t(this.locale, "floor_frozen_badge"))}</span>`
              : `<span class="fc-badge fc-badge-neutral fc-mono">${escapeHtml(t(this.locale, "floor_ceiling_prefix"))} ${bar.effectiveCeilingPct.toFixed(0)}%</span>`
          }
        </div>
        <div class="fc-elastic-track" role="img" aria-label="${escapeHtml(t(this.locale, "floor_my_used_prefix"))} ${bar.myUsedOfPoolPct.toFixed(0)}%, ${escapeHtml(t(this.locale, "floor_guaranteed_prefix"))} ${bar.allocatedPct.toFixed(0)}%, ${escapeHtml(t(this.locale, "floor_burst_prefix"))} ${bar.burstMaxPct.toFixed(0)}%">
          ${
            !bar.elasticFrozen && elasticWidth > 0
              ? `<div class="fc-elastic-zone" style="left:${floorLeft}%;width:${elasticWidth}%;"></div>`
              : ""
          }
          <div class="fc-elastic-floor" style="left:${floorLeft}%;"></div>
          <div class="fc-elastic-fill" style="width:${fillWidth}%;background:${fillColor};"></div>
        </div>
        <div class="fc-legend-row">
          <span>${escapeHtml(t(this.locale, "floor_my_used_prefix"))} <strong class="fc-mono" style="color:var(--ink);">${bar.myUsedOfPoolPct.toFixed(1)}%</strong> (${bar.utilizationOfCeilingPct.toFixed(0)}% ${escapeHtml(t(this.locale, "floor_of_cap_suffix"))})</span>
          <span class="fc-mono">${escapeHtml(t(this.locale, "floor_guaranteed_prefix"))} ${bar.allocatedPct.toFixed(0)}% / ${escapeHtml(t(this.locale, "floor_burst_prefix"))} ${bar.burstMaxPct.toFixed(0)}%${bar.approvedExtraPct > 0 ? ` (+${bar.approvedExtraPct.toFixed(0)}% ${escapeHtml(t(this.locale, "floor_grant_suffix"))})` : ""}</span>
        </div>
      </div>
    `;
  }

  private renderTabQuota(): string {
    const nowMs = Date.now();
    const gemini5h = this.findBucket("gemini-5h");
    const gemini7d = this.findBucket("gemini-weekly");
    const claude5h = this.findBucket("3p-5h");
    const claude7d = this.findBucket("3p-weekly");

    const geminiPace = this.view.weeklyPace.find(
      (p) => p.bucketId === "gemini-weekly",
    );
    const claudePace = this.view.weeklyPace.find(
      (p) => p.bucketId === "3p-weekly",
    );
    const geminiBar = this.view.memberBars.find((m) => m.bucketId === "gemini-5h");
    const claudeBar = this.view.memberBars.find((m) => m.bucketId === "3p-5h");

    const extraBuckets = this.view.snapshot.buckets.filter(
      (b) =>
        !isFlowBucketId(b.bucketId) &&
        b.bucketId !== "gemini-5h" &&
        b.bucketId !== "gemini-weekly" &&
        b.bucketId !== "3p-5h" &&
        b.bucketId !== "3p-weekly",
    );

    const canAttachContextPill = Boolean(
      this.connected && this.hostCaps?.updateModelContext,
    );
    const pillDisabledTitle = canAttachContextPill
      ? t(this.locale, "pill_tooltip_enabled")
      : t(this.locale, "pill_tooltip_disabled_global");

    const ctxTokens =
      this.view.snapshot.activeLocalContextTokens ??
      this.view.localTelemetry?.contextWindow?.usedTokens;
    const cachePct =
      typeof this.view.snapshot.activeLocalCacheHitRatio === "number" &&
      Number.isFinite(this.view.snapshot.activeLocalCacheHitRatio)
        ? Math.round(this.view.snapshot.activeLocalCacheHitRatio * 100)
        : typeof this.view.localTelemetry?.cacheHitPct === "number" &&
            Number.isFinite(this.view.localTelemetry.cacheHitPct)
          ? Math.round(this.view.localTelemetry.cacheHitPct)
          : null;
    const ctxTokensText =
      typeof ctxTokens === "number" && Number.isFinite(ctxTokens)
        ? `${(ctxTokens / 1000).toFixed(1)}k tokens`
        : t(this.locale, "swarm_ctx_not_sampled");
    const cacheRatioText =
      cachePct !== null
        ? `${cachePct}%`
        : t(this.locale, "swarm_ctx_not_sampled");
    const leaseCount = (this.view.activePeerLeases || []).filter(
      (l) => !isFlowBucketId(l.bucketId),
    ).length;

    const extraBucketsHtml =
      extraBuckets.length > 0
        ? `
        <section class="fc-card">
          <div class="fc-card-head">
            <h3 class="fc-card-title">${escapeHtml(t(this.locale, "pool_extra_title"))} (${extraBuckets.length})</h3>
          </div>
          <div class="fc-grid-2">
            ${extraBuckets
              .map((b) => {
                const rem = Math.min(100, Math.max(0, b.remainingPpm / 10_000));
                const remStr = formatPctCompact(rem);
                const usedStr = formatPctCompact(100 - rem);
                const tier = getAlertTierMeta(rem, this.locale);
                const label = formatBucketLabel(b.bucketId, this.locale);
                const exact = formatExactResetLocalized(b.resetAtMs, nowMs, this.locale);
                return `
                  <div class="fc-well-row">
                    <div class="fc-line-split">
                      <span class="fc-window-name">${escapeHtml(label)}</span>
                      <span class="fc-mono" style="font-size:12.5px;"><strong>${escapeHtml(remStr)}%</strong> / ${escapeHtml(usedStr)}%</span>
                    </div>
                    ${renderTickBar(rem, tier.color, `${label} ${remStr}%`, true)}
                    <div class="fc-reset-line">
                      <span data-reset-short-ms="${b.resetAtMs ?? ""}">${escapeHtml(formatCountdownShortLocalized(b.resetAtMs, nowMs, this.locale))}</span>
                      <span class="fc-mono" data-reset-exact-ms="${b.resetAtMs ?? ""}">${exact ? escapeHtml(`${t(this.locale, "exact_reset_label")} ${exact}`) : ""}</span>
                    </div>
                  </div>
                `;
              })
              .join("")}
          </div>
        </section>
      `
        : "";

    const visiblePace = (this.view.weeklyPace || []).filter(
      (p) => !isFlowBucketId(p.bucketId),
    );

    return `
      ${this.renderReconciliationBanner()}
      ${this.renderPeerLeaseAlertBanner()}

      <div class="fc-grid-2">
        ${this.renderPoolCard({
          poolTitle: t(this.locale, "pool_gemini_title"),
          poolDesc: t(this.locale, "pool_gemini_desc"),
          fiveHour: gemini5h,
          weekly: gemini7d,
          pace: geminiPace,
          floorBar: geminiBar,
        })}
        ${this.renderPoolCard({
          poolTitle: t(this.locale, "pool_claude_title"),
          poolDesc: t(this.locale, "pool_claude_desc"),
          fiveHour: claude5h,
          weekly: claude7d,
          pace: claudePace,
          floorBar: claudeBar,
        })}
      </div>

      ${extraBucketsHtml}

      <section class="fc-card">
        <div class="fc-card-head">
          <h3 class="fc-card-title">${escapeHtml(t(this.locale, "swarm_ctx_card_title"))}</h3>
          <span class="fc-badge fc-badge-neutral">${fcIcon("lock", 12)}${escapeHtml(t(this.locale, "swarm_ctx_local_badge"))}</span>
        </div>
        <div class="fc-grid-3">
          <div class="fc-stat-cell">
            <span class="fc-stat-label">${escapeHtml(t(this.locale, "swarm_ctx_tokens_label"))}</span>
            <span class="fc-stat-val fc-mono">${escapeHtml(ctxTokensText)}</span>
          </div>
          <div class="fc-stat-cell">
            <span class="fc-stat-label">${escapeHtml(t(this.locale, "swarm_ctx_cache_label"))}</span>
            <span class="fc-stat-val fc-mono">${escapeHtml(cacheRatioText)}</span>
          </div>
          <div class="fc-stat-cell">
            <span class="fc-stat-label">${escapeHtml(t(this.locale, "swarm_ctx_leases_label"))}</span>
            <span class="fc-stat-val fc-mono">${leaseCount > 0 ? String(leaseCount) : escapeHtml(t(this.locale, "swarm_ctx_idle_val"))}</span>
          </div>
        </div>
        <p class="fc-meta-note">${escapeHtml(t(this.locale, "no_flow_note"))}</p>
      </section>

      <section class="fc-card">
        <div class="fc-card-head">
          <div class="fc-card-titles">
            <h3 class="fc-card-title">${escapeHtml(t(this.locale, "autopilot_card_title"))}</h3>
            <p class="fc-card-desc">${escapeHtml(t(this.locale, "autopilot_card_desc"))}</p>
          </div>
          <span class="fc-badge ${canAttachContextPill ? "fc-badge-success" : "fc-badge-neutral"}">
            ${escapeHtml(
              canAttachContextPill
                ? t(this.locale, "surface_chat_active")
                : t(this.locale, "surface_global_inactive"),
            )}
          </span>
        </div>

        <div class="fc-grid-2">
          ${visiblePace
            .map((p) => {
              const deltaSign = p.paceDeltaPct > 0 ? "+" : "";
              const badgeCls =
                p.badge === "Overburn"
                  ? "fc-badge-warning"
                  : p.badge === "Ahead"
                    ? "fc-badge-success"
                    : "fc-badge-info";
              const paceTip =
                p.badge === "Overburn"
                  ? t(this.locale, "pace_tip_overburn")
                  : p.badge === "Ahead"
                    ? t(this.locale, "pace_tip_ahead")
                    : t(this.locale, "pace_tip_on_track");
              const statsLine = t(this.locale, "pace_used_vs_elapsed", {
                used: p.usedPct.toFixed(1),
                elapsed: p.elapsedPct.toFixed(1),
                delta: `${deltaSign}${p.paceDeltaPct.toFixed(1)}`,
              });
              const projLine =
                p.projectedDaysLeft !== null
                  ? t(this.locale, "pace_proj_days", {
                      days: p.projectedDaysLeft.toFixed(1),
                    })
                  : t(this.locale, "pace_steady_label");
              return `
                <div class="fc-well-row" title="${escapeHtml(paceTip)}">
                  <div class="fc-row-between">
                    <span class="fc-window-name">${escapeHtml(formatBucketLabel(p.bucketId, this.locale, true))}</span>
                    <span class="fc-badge ${badgeCls}">${escapeHtml(localizePaceBadge(p.badge, this.locale))}</span>
                  </div>
                  <div class="fc-reset-line">
                    <span>${escapeHtml(statsLine)}</span>
                    <span class="fc-mono">${escapeHtml(projLine)}</span>
                  </div>
                </div>
              `;
            })
            .join("")}
        </div>

        <div class="fc-row-between">
          <div class="fc-row-actions">
            <button
              type="button"
              class="fc-btn fc-btn-primary"
              data-action="inject-pill"
              ${canAttachContextPill && this.busyAction !== "context_pill" ? "" : "disabled"}
              title="${escapeHtml(pillDisabledTitle)}"
            >
              ${fcIcon("layers", 14)}
              ${escapeHtml(
                this.pillAttached
                  ? t(this.locale, "btn_update_pill")
                  : t(this.locale, "btn_inject_pill"),
              )}
            </button>
            ${
              canAttachContextPill && this.pillAttached
                ? `<button type="button" class="fc-btn fc-btn-sm" data-action="clear-pill">${escapeHtml(t(this.locale, "btn_clear_pill"))}</button>`
                : ""
            }
          </div>
          <span class="fc-meta-note">
            ${escapeHtml(
              canAttachContextPill
                ? t(this.locale, "pill_helper_enabled")
                : t(this.locale, "pill_helper_disabled"),
            )}
          </span>
        </div>
      </section>
    `;
  }

  private renderPolicySwitchRow(
    policyKey: string,
    checked: boolean,
    label: string,
    hint: string,
  ): string {
    return `
      <div class="fc-switch-row">
        <div class="fc-switch-info">
          <span class="fc-switch-label">${escapeHtml(label)}</span>
          <span class="fc-switch-hint">${escapeHtml(hint)}</span>
        </div>
        <button
          type="button"
          role="switch"
          class="fc-toggle"
          aria-checked="${checked ? "true" : "false"}"
          aria-label="${escapeHtml(label)}"
          data-action="toggle-policy"
          data-policy-key="${escapeHtml(policyKey)}"
        ></button>
      </div>
    `;
  }

  private renderTabGuardrails(): string {
    const p = this.view.policy;
    const rawBuckets = this.view.snapshot.buckets
      .filter((b) => !isFlowBucketId(b.bucketId))
      .map((b) => b.bucketId);
    const bucketOptions =
      rawBuckets.length > 0
        ? rawBuckets
        : ["3p-5h", "3p-weekly", "gemini-5h", "gemini-weekly"];

    const preflightPct = (
      p.swarmPreflightMinRemainingPpm > 0
        ? p.swarmPreflightMinRemainingPpm / 10_000
        : 20
    ).toFixed(0);

    const grantsToShow = this.getVisibleGrants();
    const tiers: Array<{ color: string; nameKey: Parameters<typeof t>[1]; rangeKey: Parameters<typeof t>[1] }> = [
      { color: "#10B981", nameKey: "tier_l1_name", rangeKey: "tier_l1_range" },
      { color: "#0EA5E9", nameKey: "tier_l2_name", rangeKey: "tier_l2_range" },
      { color: "#EAB308", nameKey: "tier_l3_name", rangeKey: "tier_l3_range" },
      { color: "#F97316", nameKey: "tier_l4_name", rangeKey: "tier_l4_range" },
      { color: "#EF4444", nameKey: "tier_l5_name", rangeKey: "tier_l5_range" },
      { color: "#BE123C", nameKey: "tier_l6_name", rangeKey: "tier_l6_range" },
    ];

    return `
      ${this.renderReconciliationBanner()}

      <section class="fc-card">
        <div class="fc-card-head">
          <h3 class="fc-card-title">${escapeHtml(t(this.locale, "tier_legend_title"))}</h3>
        </div>
        <div class="fc-tier-legend">
          ${tiers
            .map(
              (item) => `
              <div class="fc-tier-chip" style="border-top-color:${item.color};">
                <span class="fc-tier-chip-name">${escapeHtml(t(this.locale, item.nameKey))}</span>
                <span class="fc-tier-chip-range fc-mono">${escapeHtml(t(this.locale, item.rangeKey))}</span>
              </div>
            `,
            )
            .join("")}
        </div>
      </section>

      <section class="fc-card">
        <div class="fc-card-head">
          <div class="fc-card-titles">
            <h3 class="fc-card-title">${escapeHtml(t(this.locale, "guard_card_title"))}</h3>
            <p class="fc-card-desc">${escapeHtml(t(this.locale, "guard_card_desc"))}</p>
          </div>
          <span class="fc-badge ${p.zeroCreditBurnEnabled ? "fc-badge-success" : "fc-badge-warning"}">
            <span class="fc-dot"></span>
            ${escapeHtml(
              p.zeroCreditBurnEnabled
                ? t(this.locale, "guard_credits_locked")
                : t(this.locale, "guard_credits_unlocked"),
            )}
          </span>
        </div>

        <div class="fc-switch-list">
          ${this.renderPolicySwitchRow(
            "zeroCreditBurnEnabled",
            p.zeroCreditBurnEnabled,
            t(this.locale, "guard_sw_zero_credit_title"),
            t(this.locale, "guard_sw_zero_credit_hint"),
          )}
          ${this.renderPolicySwitchRow(
            "longTaskGuardEnabled",
            p.longTaskGuardEnabled,
            t(this.locale, "guard_sw_preflight_title"),
            t(this.locale, "guard_sw_preflight_hint", { pct: preflightPct }),
          )}
          ${this.renderPolicySwitchRow(
            "composerHudEnabled",
            p.composerHudEnabled,
            t(this.locale, "guard_sw_hud_title"),
            t(this.locale, "guard_sw_hud_hint"),
          )}
          ${this.renderPolicySwitchRow(
            "composerCoexistCompact",
            p.composerCoexistCompact,
            t(this.locale, "guard_sw_coexist_title"),
            t(this.locale, "guard_sw_coexist_hint"),
          )}
          ${this.renderPolicySwitchRow(
            "composerLocalStatsEnabled",
            p.composerLocalStatsEnabled,
            t(this.locale, "guard_sw_local_stats_title"),
            t(this.locale, "guard_sw_local_stats_hint"),
          )}
          ${this.renderPolicySwitchRow(
            "sidebarAccountSwitcherEnabled",
            p.sidebarAccountSwitcherEnabled,
            t(this.locale, "guard_sw_sidebar_switcher_title"),
            t(this.locale, "guard_sw_sidebar_switcher_hint"),
          )}
          ${this.renderPolicySwitchRow(
            "votePopupEnabled",
            p.votePopupEnabled,
            t(this.locale, "guard_sw_vote_popup_title"),
            t(this.locale, "guard_sw_vote_popup_hint"),
          )}
        </div>
      </section>

      <div class="fc-grid-2">
        <section class="fc-card">
          <div class="fc-card-head">
            <div class="fc-card-titles">
              <h3 class="fc-card-title">${escapeHtml(t(this.locale, "votes_card_title"))}</h3>
              <p class="fc-card-desc">${escapeHtml(t(this.locale, "votes_card_desc"))}</p>
            </div>
            <button type="button" class="fc-btn fc-btn-sm" data-action="reload-votes">
              ${fcIcon("refresh", 13)}${escapeHtml(t(this.locale, "btn_reload_votes"))}
            </button>
          </div>

          ${
            grantsToShow.length === 0
              ? `<div class="fc-well-row"><span class="fc-meta-note">${escapeHtml(t(this.locale, "votes_empty"))}</span></div>`
              : grantsToShow
                  .map((g) => {
                    const req = Math.max(1, g.requiredApprovals);
                    const pct = Math.min(100, Math.round((g.approveCount / req) * 100));
                    const statusCls =
                      g.status === "approved"
                        ? "fc-badge-success"
                        : g.status === "rejected"
                          ? "fc-badge-danger"
                          : "fc-badge-warning";
                    return `
                      <div class="fc-well-row">
                        <div class="fc-row-between">
                          <span class="fc-window-name">${escapeHtml(formatBucketLabel(g.bucketId, this.locale))} <strong class="fc-mono" style="color:var(--accent-text);">+${(g.extraPpm / 10_000).toFixed(0)}%</strong></span>
                          <span class="fc-badge ${statusCls}">${escapeHtml(this.localizeVoteStatus(g.status))}</span>
                        </div>
                        ${g.decryptedReason ? `<p class="fc-card-desc">${escapeHtml(g.decryptedReason)}</p>` : ""}
                        <div class="fc-vote-bar"><div class="fc-vote-bar-fill" style="width:${pct}%;"></div></div>
                        <div class="fc-meta-note fc-mono">${escapeHtml(t(this.locale, "vote_progress_label", { approve: g.approveCount, req, total: g.eligibleVoterCount }))}</div>
                        ${
                          g.status === "pending"
                            ? `<div class="fc-row-actions" style="padding-top:4px;">
                                 <button type="button" class="fc-btn fc-btn-primary fc-btn-sm" data-action="vote-grant" data-grant-id="${escapeHtml(g.grantId)}" data-vote="approve">${fcIcon("check", 13)}${escapeHtml(t(this.locale, "btn_vote_approve"))}</button>
                                 <button type="button" class="fc-btn fc-btn-danger fc-btn-sm" data-action="vote-grant" data-grant-id="${escapeHtml(g.grantId)}" data-vote="reject">${fcIcon("x", 13)}${escapeHtml(t(this.locale, "btn_vote_reject"))}</button>
                               </div>`
                            : ""
                        }
                      </div>
                    `;
                  })
                  .join("")
          }

          <div class="fc-well-row" style="margin-top:auto;">
            <div class="fc-row-between">
              <span class="fc-meta-note">${escapeHtml(t(this.locale, "handoff_hint"))}</span>
              <button type="button" class="fc-btn fc-btn-sm" data-action="issue-web-handoff">
                ${fcIcon("link", 13)}${escapeHtml(t(this.locale, "btn_open_web_handoff"))}
              </button>
            </div>
            ${
              this.lastHandoffUrl
                ? `<div class="fc-handoff-bay">
                     <span class="fc-handoff-url">${escapeHtml(this.lastHandoffUrl)}</span>
                     <button type="button" class="fc-btn fc-btn-sm fc-btn-ghost" data-action="copy-handoff">${fcIcon("copy", 12)}${escapeHtml(t(this.locale, "btn_copy"))}</button>
                   </div>`
                : ""
            }
          </div>
        </section>

        <section class="fc-card">
          <div class="fc-card-head">
            <div class="fc-card-titles">
              <h3 class="fc-card-title">${escapeHtml(t(this.locale, "grant_card_title"))}</h3>
              <p class="fc-card-desc">${escapeHtml(t(this.locale, "grant_card_desc"))}</p>
            </div>
          </div>

          <form id="fc-grant-form" class="fc-form-grid">
            <div class="fc-field fc-field-full">
              <label class="fc-label" for="fc-grant-bucket">${escapeHtml(t(this.locale, "grant_bucket_label"))}</label>
              <select id="fc-grant-bucket" class="fc-select">
                ${bucketOptions
                  .map(
                    (id) =>
                      `<option value="${escapeHtml(id)}" ${id === "3p-5h" ? "selected" : ""}>${escapeHtml(formatBucketLabel(id, this.locale))}</option>`,
                  )
                  .join("")}
              </select>
            </div>

            <div class="fc-field fc-field-full">
              <label class="fc-label" for="fc-grant-ppm">${escapeHtml(t(this.locale, "grant_ppm_label"))}</label>
              <select id="fc-grant-ppm" class="fc-select">
                <option value="100000">${escapeHtml(t(this.locale, "grant_opt_10"))}</option>
                <option value="200000" selected>${escapeHtml(t(this.locale, "grant_opt_20"))}</option>
                <option value="350000">${escapeHtml(t(this.locale, "grant_opt_35"))}</option>
                <option value="500000">${escapeHtml(t(this.locale, "grant_opt_50"))}</option>
              </select>
            </div>

            <div class="fc-field fc-field-full">
              <label class="fc-label" for="fc-grant-reason">${escapeHtml(t(this.locale, "grant_reason_label"))}</label>
              <input
                id="fc-grant-reason"
                type="text"
                maxlength="240"
                class="fc-input"
                placeholder="${escapeHtml(t(this.locale, "grant_reason_placeholder"))}"
              />
            </div>

            <div class="fc-field fc-field-full" style="align-items:flex-end;">
              <button
                type="submit"
                class="fc-btn fc-btn-primary"
                ${this.busyAction === "ui_request_grant" ? "disabled" : ""}
              >
                ${fcIcon("send", 13)}${escapeHtml(t(this.locale, "btn_submit_grant"))}
              </button>
            </div>
          </form>
        </section>
      </div>
    `;
  }

  private renderTabChat(): string {
    const nicknameMap = new Map(
      this.chatFamilyMembers.map((m) => [m.accountBlindId, m.nickname]),
    );

    return `
      <section class="fc-card">
        <div class="fc-card-head">
          <div class="fc-card-titles">
            <h3 class="fc-card-title">${escapeHtml(t(this.locale, "chat_card_title"))}</h3>
            <p class="fc-card-desc">${escapeHtml(t(this.locale, "chat_card_desc"))}</p>
          </div>
          <button type="button" class="fc-btn fc-btn-sm" data-action="reload-chat">
            ${fcIcon("refresh", 13)}${escapeHtml(t(this.locale, "btn_reload_chat"))}
          </button>
        </div>

        <div class="fc-room-rail">
          ${
            this.chatRooms.length === 0
              ? `<span class="fc-meta-note">${escapeHtml(t(this.locale, "chat_empty_rooms"))}</span>`
              : this.chatRooms
                  .map(
                    (rm) => `
                    <button
                      type="button"
                      class="fc-btn fc-btn-sm ${rm.roomId === this.activeChatRoomId ? "fc-btn-primary" : "fc-btn-ghost"}"
                      data-action="select-chat-room"
                      data-room-id="${escapeHtml(rm.roomId)}"
                    >${escapeHtml(rm.roomName)} (${escapeHtml(t(this.locale, "chat_member_count", { n: rm.memberAccountBlindIds.length }))})</button>
                  `,
                  )
                  .join("")
          }
        </div>

        <form id="fc-chat-create-form" class="fc-well-row">
          <div class="fc-chat-compose">
            <input
              id="fc-chat-room-name"
              type="text"
              maxlength="48"
              class="fc-input fc-input-sm"
              placeholder="${escapeHtml(t(this.locale, "chat_new_room_placeholder"))}"
            />
            <button type="submit" class="fc-btn fc-btn-sm">
              ${fcIcon("plus", 13)}${escapeHtml(t(this.locale, "btn_create_room"))}
            </button>
          </div>
          ${
            this.chatFamilyMembers.length > 0
              ? `<div class="fc-member-checks">
                  ${this.chatFamilyMembers
                    .slice(0, 6)
                    .map(
                      (fm) => `
                      <label class="fc-member-check">
                        <input type="checkbox" class="fc-chat-cb" value="${escapeHtml(fm.accountBlindId)}" checked />
                        <span>${escapeHtml(fm.nickname)}</span>
                      </label>
                    `,
                    )
                    .join("")}
                </div>`
              : ""
          }
        </form>

        <div class="fc-chat-feed" role="log" aria-live="polite">
          ${
            this.chatMessages.length === 0
              ? `<span class="fc-meta-note">${escapeHtml(t(this.locale, "chat_empty_msgs"))}</span>`
              : this.chatMessages
                  .map((m) => {
                    const sender =
                      m.senderLabel ??
                      nicknameMap.get(m.senderAccountBlindId) ??
                      m.senderAccountBlindId.slice(0, 8);
                    const isCard = m.msgKind === "quota_card";
                    return `
                      <div class="fc-chat-msg${isCard ? " fc-chat-msg-card" : ""}">
                        <div class="fc-chat-meta">
                          <strong style="color:var(--ink);">${escapeHtml(sender)}</strong>
                          <span class="fc-mono">${escapeHtml(formatClockHm(m.sentAtMs))}</span>
                        </div>
                        <div class="fc-chat-text">${escapeHtml(m.text)}</div>
                      </div>
                    `;
                  })
                  .join("")
          }
        </div>

        <form id="fc-chat-send-form" class="fc-chat-compose">
          <input
            id="fc-chat-msg-input"
            type="text"
            maxlength="1000"
            class="fc-input"
            placeholder="${escapeHtml(t(this.locale, "chat_msg_placeholder"))}"
          />
          <button type="button" class="fc-btn fc-btn-sm" data-action="chat-share-quota">
            ${fcIcon("layers", 13)}${escapeHtml(t(this.locale, "btn_send_quota_card"))}
          </button>
          <button type="submit" class="fc-btn fc-btn-primary fc-btn-sm">
            ${fcIcon("send", 13)}${escapeHtml(t(this.locale, "btn_send_chat"))}
          </button>
        </form>
      </section>
    `;
  }

  private renderAccountSlotRow(
    slot: LocalAccountQuotaSlot,
    nowMs: number,
  ): string {
    const estimatedReset = slot.resetAtMs !== null && slot.resetAtMs <= nowMs;
    const remPct = estimatedReset
      ? 100
      : Math.min(100, Math.max(0, slot.remainingPpm / 10_000));
    const remStr = formatPctCompact(remPct);
    const tier = getAlertTierMeta(remPct, this.locale);
    const label = formatBucketLabel(slot.bucketId, this.locale, true);
    const exact = estimatedReset
      ? ""
      : formatExactResetLocalized(slot.resetAtMs, nowMs, this.locale);

    return `
      <div class="fc-acct-slot">
        <div class="fc-row-between" style="font-size:12.5px;">
          <span style="color:var(--ink-2);">${escapeHtml(label)}</span>
          ${
            estimatedReset
              ? `<span class="fc-badge fc-badge-success fc-mono">${escapeHtml(t(this.locale, "accounts_est_reset"))}</span>`
              : `<span class="fc-mono" style="color:var(--ink);font-weight:600;">${escapeHtml(remStr)}%</span>`
          }
        </div>
        ${renderTickBar(remPct, tier.color, `${label} ${remStr}%`, true)}
        ${
          !estimatedReset
            ? `<div class="fc-reset-line">
                 <span data-reset-short-ms="${slot.resetAtMs ?? ""}">${escapeHtml(formatCountdownShortLocalized(slot.resetAtMs, nowMs, this.locale))}</span>
                 <span class="fc-mono">${escapeHtml(exact)}</span>
               </div>`
            : ""
        }
      </div>
    `;
  }

  private renderAccountProfileCard(
    profile: LocalAccountProfile,
    isActive: boolean,
    nowMs: number,
    allowEdit: boolean,
  ): string {
    const primaryTitle = profile.alias.trim() || profile.displayName.trim() || profile.profileKey.slice(0, 8);
    const emailRaw = (profile.email || "").trim();
    const emailShown = emailRaw
      ? this.maskEmails
        ? maskEmailAddress(emailRaw)
        : emailRaw
      : profile.displayName && profile.alias
        ? profile.displayName
        : profile.profileKey.slice(0, 12);

    const matchingSlots = profile.buckets.filter(
      (b) =>
        !isFlowBucketId(b.bucketId) &&
        (this.accountWindow === "5h"
          ? b.window === "5h" || b.bucketId.endsWith("-5h")
          : b.window === "weekly" || b.bucketId.includes("weekly") || b.bucketId.endsWith("-7d")),
    );

    const isEditing = allowEdit && this.editingAliasKey === profile.profileKey;

    return `
      <article class="fc-acct-card${isActive ? " fc-acct-card-active" : ""}">
        <div class="fc-acct-top">
          <div class="fc-acct-ident">
            <span class="fc-monogram" aria-hidden="true">${escapeHtml(initialMonogram(primaryTitle))}</span>
            <div class="fc-brand-titles">
              <div class="fc-acct-name-row">
                <span class="fc-acct-name">${escapeHtml(primaryTitle)}</span>
                ${
                  allowEdit && !isEditing
                    ? `<button type="button" class="fc-btn fc-btn-ghost fc-btn-icon" data-action="start-edit-alias" data-profile-key="${escapeHtml(profile.profileKey)}" title="${escapeHtml(t(this.locale, "accounts_alias_edit"))}" aria-label="${escapeHtml(t(this.locale, "accounts_alias_edit"))}">${fcIcon("edit", 12)}</button>`
                    : ""
                }
              </div>
              <span class="fc-acct-email fc-mono">${escapeHtml(emailShown)}</span>
            </div>
          </div>
          ${profile.planTier ? `<span class="fc-badge fc-badge-neutral">${escapeHtml(profile.planTier)}</span>` : ""}
        </div>

        ${
          isEditing
            ? `<form id="fc-alias-form" class="fc-alias-form" data-profile-key="${escapeHtml(profile.profileKey)}">
                 <input id="fc-alias-input" type="text" maxlength="32" class="fc-input fc-input-sm" value="${escapeHtml(profile.alias)}" placeholder="${escapeHtml(t(this.locale, "accounts_alias_placeholder"))}" />
                 <button type="submit" class="fc-btn fc-btn-primary fc-btn-sm">${escapeHtml(t(this.locale, "accounts_alias_save"))}</button>
                 <button type="button" class="fc-btn fc-btn-ghost fc-btn-sm" data-action="cancel-edit-alias">${escapeHtml(t(this.locale, "accounts_alias_cancel"))}</button>
               </form>`
            : ""
        }

        <div class="fc-acct-badges">
          ${isActive ? `<span class="fc-badge fc-badge-accent"><span class="fc-dot"></span>${escapeHtml(t(this.locale, "accounts_badge_active"))}</span>` : ""}
          <span class="fc-badge ${profile.isFamilyAccount ? "fc-badge-success" : "fc-badge-info"}">
            ${escapeHtml(profile.isFamilyAccount ? t(this.locale, "accounts_badge_family") : t(this.locale, "accounts_badge_bypass"))}
          </span>
          ${profile.needsRelogin ? `<span class="fc-badge fc-badge-danger">${escapeHtml(t(this.locale, "accounts_badge_relogin"))}</span>` : ""}
        </div>

        ${matchingSlots.map((slot) => this.renderAccountSlotRow(slot, nowMs)).join("")}

        ${!profile.isFamilyAccount ? `<span class="fc-meta-note">${escapeHtml(t(this.locale, "accounts_personal_note"))}</span>` : ""}
      </article>
    `;
  }

  private renderAccountsOverviewCard(): string {
    const nowMs = Date.now();
    const store = this.view.accountProfiles;
    const hasSaved = Boolean(store && store.profiles.length > 0);
    const profiles: LocalAccountProfile[] = hasSaved
      ? [...store!.profiles]
      : [
          {
            profileKey: "active-session",
            displayName:
              this.locale === "zh-CN" ? "当前活跃会话" : "Current Active Session",
            email: "",
            planTier: "",
            alias: "",
            isFamilyAccount: this.view.snapshot.mode !== "personal_bypass",
            mode: this.view.snapshot.mode,
            needsRelogin: false,
            syncedAtMs: this.view.snapshot.updatedAtMs,
            buckets: this.view.snapshot.buckets
              .filter((b) => !isFlowBucketId(b.bucketId))
              .map((b) => ({
                bucketId: b.bucketId,
                window:
                  b.window === "5h"
                    ? "5h"
                    : b.window === "7d" || b.bucketId.includes("weekly")
                      ? "weekly"
                      : "other",
                remainingPpm: b.remainingPpm,
                resetAtMs: b.resetAtMs,
              })),
          },
        ];
    const activeKey = hasSaved ? store!.activeProfileKey : "active-session";

    return `
      <section class="fc-card">
        <div class="fc-card-head">
          <div class="fc-card-titles">
            <h3 class="fc-card-title">${escapeHtml(t(this.locale, "accounts_card_title"))}</h3>
            <p class="fc-card-desc">${escapeHtml(t(this.locale, "accounts_card_desc"))}</p>
          </div>
          <div class="fc-row-actions">
            <button
              type="button"
              class="fc-btn fc-btn-sm fc-btn-ghost"
              data-action="toggle-email-mask"
              aria-pressed="${this.maskEmails ? "true" : "false"}"
            >
              ${fcIcon(this.maskEmails ? "eye" : "eyeOff", 13)}
              ${escapeHtml(t(this.locale, this.maskEmails ? "accounts_show_emails" : "accounts_mask_emails"))}
            </button>
            <div class="fc-seg" role="group">
              <button
                type="button"
                class="fc-seg-btn"
                data-action="set-acct-window"
                data-win="5h"
                aria-pressed="${this.accountWindow === "5h" ? "true" : "false"}"
              >${escapeHtml(t(this.locale, "accounts_win_5h"))}</button>
              <button
                type="button"
                class="fc-seg-btn"
                data-action="set-acct-window"
                data-win="weekly"
                aria-pressed="${this.accountWindow === "weekly" ? "true" : "false"}"
              >${escapeHtml(t(this.locale, "accounts_win_weekly"))}</button>
            </div>
          </div>
        </div>

        <div class="fc-grid-2">
          ${profiles
            .map((prof) =>
              this.renderAccountProfileCard(
                prof,
                prof.profileKey === activeKey,
                nowMs,
                hasSaved,
              ),
            )
            .join("")}
        </div>
        ${!hasSaved ? `<p class="fc-meta-note">${escapeHtml(t(this.locale, "accounts_empty_hint"))}</p>` : ""}
      </section>
    `;
  }

  private renderCheckRow(label: string, ok: boolean, detail: string): string {
    return `
      <div class="fc-check-item">
        <div style="min-width:0;">
          <div class="fc-check-title">${escapeHtml(label)}</div>
          <div class="fc-check-detail">${escapeHtml(detail)}</div>
        </div>
        <span class="fc-badge ${ok ? "fc-badge-success" : "fc-badge-warning"}">
          ${fcIcon(ok ? "check" : "alert", 12)}
          ${escapeHtml(ok ? t(this.locale, "check_status_clear") : t(this.locale, "check_status_busy"))}
        </span>
      </div>
    `;
  }

  private renderTabSwitch(): string {
    const s = this.view.switchSafety;
    return `
      ${this.renderAccountsOverviewCard()}

      <section class="fc-card">
        <div class="fc-card-head">
          <div class="fc-card-titles">
            <h3 class="fc-card-title">${escapeHtml(t(this.locale, "switch_card_title"))}</h3>
            <p class="fc-card-desc">${escapeHtml(t(this.locale, "switch_card_desc"))}</p>
          </div>
          <div class="fc-row-actions">
            <span class="fc-badge ${s.safeToSwitch ? "fc-badge-success" : "fc-badge-warning"}">
              <span class="fc-dot"></span>
              ${escapeHtml(
                s.safeToSwitch
                  ? t(this.locale, "switch_badge_safe")
                  : t(this.locale, "switch_badge_hold", { tier: s.recommendedTier }),
              )}
            </span>
            <button
              type="button"
              class="fc-btn fc-btn-sm"
              data-action="run-switch-check"
              ${this.busyAction === "ui_switch_check" ? "disabled" : ""}
            >
              ${fcIcon("refresh", 13)}${escapeHtml(t(this.locale, "btn_recheck"))}
            </button>
          </div>
        </div>

        <div class="fc-grid-2">
          ${this.renderCheckRow(
            t(this.locale, "check_top_conv"),
            s.activeLocalConversations === 0,
            t(this.locale, "check_top_conv_detail", { n: s.activeLocalConversations }),
          )}
          ${this.renderCheckRow(
            t(this.locale, "check_child_conv"),
            s.activeChildConversations === 0,
            t(this.locale, "check_child_conv_detail", { n: s.activeChildConversations }),
          )}
          ${this.renderCheckRow(
            t(this.locale, "check_presence_lock"),
            s.activePresenceLocks === 0,
            t(this.locale, "check_presence_lock_detail", { n: s.activePresenceLocks }),
          )}
          ${this.renderCheckRow(
            t(this.locale, "check_family_lease"),
            s.peerActiveLeases === 0,
            t(this.locale, "check_family_lease_detail", { n: s.peerActiveLeases }),
          )}
        </div>

        ${
          s.blockers.length > 0
            ? `
          <div class="fc-banner fc-banner-warning">
            <div class="fc-banner-top">
              <span class="fc-banner-title">${fcIcon("alert", 14)}${escapeHtml(t(this.locale, "switch_blockers_title"))}</span>
            </div>
            <div class="fc-banner-body">${s.blockers.map((b) => escapeHtml(b)).join("<br/>")}</div>
          </div>
        `
            : ""
        }

        <ol class="fc-steps-list">
          ${s.steps.map((step) => `<li>${escapeHtml(step.replace(/^\d+\.\s*/, ""))}</li>`).join("")}
        </ol>
      </section>

      <div class="fc-grid-3">
        <section class="fc-card">
          <div class="fc-card-head">
            <h3 class="fc-card-title">${escapeHtml(t(this.locale, "tier1_title"))}</h3>
            <span class="fc-badge fc-badge-accent">${escapeHtml(t(this.locale, "tier1_badge"))}</span>
          </div>
          <p class="fc-card-desc">${escapeHtml(t(this.locale, "tier1_desc"))}</p>
        </section>

        <section class="fc-card">
          <div class="fc-card-head">
            <h3 class="fc-card-title">${escapeHtml(t(this.locale, "tier2_title"))}</h3>
            <span class="fc-badge fc-badge-info">${escapeHtml(t(this.locale, "tier2_badge"))}</span>
          </div>
          <p class="fc-card-desc">${escapeHtml(t(this.locale, "tier2_desc"))}</p>
        </section>

        <section class="fc-card fc-card-danger">
          <div class="fc-card-head">
            <h3 class="fc-card-title">${escapeHtml(t(this.locale, "tier3_title"))}</h3>
            <span class="fc-badge ${this.view.policy.switchTier3ExperimentalEnabled ? "fc-badge-warning" : "fc-badge-neutral"}">
              ${fcIcon("lock", 12)}
              ${escapeHtml(
                this.view.policy.switchTier3ExperimentalEnabled
                  ? t(this.locale, "tier3_unlocked")
                  : t(this.locale, "tier3_locked"),
              )}
            </span>
          </div>
          <p class="fc-card-desc">${escapeHtml(t(this.locale, "tier3_desc"))}</p>
          <div class="fc-row-between" style="padding-top:6px;border-top:1px solid var(--border);margin-top:auto;">
            <span class="fc-meta-note">${escapeHtml(t(this.locale, "tier3_sw_title"))}</span>
            <button
              type="button"
              role="switch"
              class="fc-toggle"
              aria-checked="${this.view.policy.switchTier3ExperimentalEnabled ? "true" : "false"}"
              aria-label="${escapeHtml(t(this.locale, "tier3_sw_title"))}"
              title="${escapeHtml(t(this.locale, "tier3_sw_hint"))}"
              data-action="toggle-policy"
              data-policy-key="switchTier3ExperimentalEnabled"
            ></button>
          </div>
        </section>
      </div>
    `;
  }

  private renderTabPrivacy(): string {
    const hub = this.view.hub;
    const audit = this.view.auditSummary;
    const dryRun = this.view.dryRunPreview;
    const invKeys = [
      "inv_1",
      "inv_2",
      "inv_3",
      "inv_4",
      "inv_5",
      "inv_6",
      "inv_7",
      "inv_8",
      "inv_9",
      "inv_10",
      "inv_11",
      "inv_12",
    ] as const;

    return `
      <section class="fc-card ${audit.zeroPiiVerified ? "fc-card-ok" : "fc-card-danger"}">
        <div class="fc-card-head">
          <div class="fc-card-titles">
            <h3 class="fc-card-title">${escapeHtml(t(this.locale, "privacy_card_title"))}</h3>
            <p class="fc-card-desc">${escapeHtml(t(this.locale, "privacy_card_desc"))}</p>
          </div>
          <span class="fc-badge ${audit.zeroPiiVerified ? "fc-badge-success" : "fc-badge-danger"}">
            ${fcIcon(audit.zeroPiiVerified ? "shield" : "alert", 13)}
            ${escapeHtml(
              audit.zeroPiiVerified
                ? t(this.locale, "privacy_zero_pii_ok")
                : t(this.locale, "privacy_zero_pii_fail"),
            )}
          </span>
        </div>

        <div class="fc-inv-grid">
          ${invKeys
            .map(
              (k) =>
                `<div class="fc-inv-item"><span class="fc-dot" style="color:var(--l1);width:6px;height:6px;"></span><span>${escapeHtml(t(this.locale, k))}</span></div>`,
            )
            .join("")}
        </div>

        <div class="fc-grid-2">
          <div class="fc-well-row">
            <div class="fc-row-between">
              <span class="fc-meta-note">${escapeHtml(t(this.locale, "privacy_sync_mode_label"))}</span>
              <strong style="font-size:13px;">${escapeHtml(
                hub.enrolled
                  ? t(this.locale, "privacy_sync_mode_cloud")
                  : t(this.locale, "privacy_sync_mode_local"),
              )}</strong>
            </div>
            <div class="fc-reset-line">
              <span>${escapeHtml(t(this.locale, "privacy_hub_origin_label"))} <code>${escapeHtml(hub.endpointOrigin ?? t(this.locale, "privacy_hub_none"))}</code></span>
              <span>${escapeHtml(t(this.locale, "privacy_family_label"))} <code>${escapeHtml(hub.familyIdMasked ?? t(this.locale, "privacy_not_enrolled"))}</code></span>
            </div>
          </div>

          <div class="fc-well-row">
            <div class="fc-row-between">
              <span class="fc-meta-note">${escapeHtml(t(this.locale, "privacy_identity_label"))}</span>
              <code>${escapeHtml(hub.privacyMode)}</code>
            </div>
            <div class="fc-reset-line">
              <span>${escapeHtml(t(this.locale, "privacy_blind_id_label"))} <code>${escapeHtml(hub.accountBlindShort ?? t(this.locale, "privacy_local_only_val"))}</code></span>
              <span>${escapeHtml(t(this.locale, "privacy_device_label"))} <code>${escapeHtml(hub.deviceIdMasked)}</code></span>
            </div>
          </div>
        </div>
      </section>

      <section class="fc-card">
        <div class="fc-card-head">
          <div class="fc-card-titles">
            <h3 class="fc-card-title">${escapeHtml(t(this.locale, "enroll_card_title"))}</h3>
            <p class="fc-card-desc">${escapeHtml(t(this.locale, "enroll_card_desc"))}</p>
          </div>
        </div>

        <form id="fc-enroll-form" class="fc-form-grid" autocomplete="off">
          <div class="fc-field">
            <label class="fc-label" for="fc-enroll-endpoint">${escapeHtml(t(this.locale, "enroll_endpoint_label"))}</label>
            <input
              id="fc-enroll-endpoint"
              type="url"
              required
              class="fc-input fc-mono"
              placeholder="https://agy-api.example.com"
              value="${escapeHtml(hub.endpointOrigin ?? "")}"
            />
          </div>

          <div class="fc-field">
            <label class="fc-label" for="fc-enroll-family">${escapeHtml(t(this.locale, "enroll_family_label"))}</label>
            <input
              id="fc-enroll-family"
              type="text"
              required
              class="fc-input fc-mono"
              placeholder="00000000-0000-4000-8000-000000000000"
            />
          </div>

          <div class="fc-field">
            <label class="fc-label" for="fc-enroll-passkey">${escapeHtml(t(this.locale, "enroll_passkey_label"))}</label>
            <div class="fc-alias-form">
              <input
                id="fc-enroll-passkey"
                type="${this.showPasskeyPlain ? "text" : "password"}"
                required
                minlength="12"
                class="fc-input fc-mono"
                placeholder="agy-fam-v1-..."
              />
              <button type="button" class="fc-btn fc-btn-sm" data-action="toggle-passkey-vis">${escapeHtml(this.showPasskeyPlain ? t(this.locale, "btn_hide") : t(this.locale, "btn_show"))}</button>
            </div>
          </div>

          <div class="fc-field">
            <label class="fc-label" for="fc-enroll-code">${escapeHtml(t(this.locale, "enroll_code_label"))}</label>
            <input
              id="fc-enroll-code"
              type="text"
              required
              minlength="12"
              class="fc-input fc-mono"
              placeholder="${escapeHtml(t(this.locale, "enroll_code_placeholder"))}"
            />
          </div>

          <div class="fc-field fc-field-full">
            <label class="fc-label" for="fc-enroll-label">${escapeHtml(t(this.locale, "enroll_device_label"))}</label>
            <input
              id="fc-enroll-label"
              type="text"
              maxlength="64"
              class="fc-input"
              placeholder="${escapeHtml(t(this.locale, "enroll_device_placeholder"))}"
            />
          </div>

          <div class="fc-field fc-field-full">
            <div class="fc-row-between">
              <button
                type="button"
                class="fc-btn"
                data-action="dry-run-pulse"
                ${this.busyAction === "ui_dry_run_pulse" ? "disabled" : ""}
              >
                ${escapeHtml(t(this.locale, "btn_dry_run"))}
              </button>
              <button
                type="submit"
                class="fc-btn fc-btn-primary"
                ${this.busyAction === "ui_enroll_hub" ? "disabled" : ""}
              >
                ${fcIcon("lock", 13)}${escapeHtml(t(this.locale, "btn_enroll_submit"))}
              </button>
            </div>
          </div>
        </form>

        ${
          dryRun
            ? `
          <div class="fc-window-block">
            <div class="fc-row-between">
              <span class="fc-meta-note fc-mono">${escapeHtml(
                t(this.locale, "dry_run_title", {
                  path: dryRun.endpointPath,
                  bytes: dryRun.byteLength,
                }),
              )}</span>
              <span class="fc-badge fc-badge-info">${escapeHtml(t(this.locale, "dry_run_badge"))}</span>
            </div>
            <pre class="fc-code-box">${escapeHtml(JSON.stringify(dryRun.envelope, null, 2))}</pre>
          </div>
        `
            : ""
        }
      </section>

      <section class="fc-card">
        <div class="fc-card-head">
          <div class="fc-card-titles">
            <h3 class="fc-card-title">${escapeHtml(t(this.locale, "audit_card_title"))}</h3>
            <p class="fc-card-desc">${escapeHtml(t(this.locale, "audit_card_desc", { bytes: audit.totalBytes }))}</p>
          </div>
          <button
            type="button"
            class="fc-btn fc-btn-sm"
            data-action="refresh-audit"
            ${this.busyAction === "ui_audit_log" ? "disabled" : ""}
          >
            ${fcIcon("refresh", 13)}${escapeHtml(t(this.locale, "btn_reload_audit"))}
          </button>
        </div>

        ${
          audit.recentEntries.length === 0
            ? `<div class="fc-well-row"><span class="fc-meta-note">${escapeHtml(t(this.locale, "audit_empty_hint"))}</span></div>`
            : `<div class="fc-switch-list">
                ${audit.recentEntries
                  .map((entry) => {
                    const tsIso = new Date(entry.timestampMs).toISOString().slice(11, 19);
                    return `
                      <details class="fc-audit-item">
                        <summary class="fc-audit-summary">
                          <span><code>${escapeHtml(entry.method)} ${escapeHtml(entry.endpointPath)}</code> ${entry.byteLength} B</span>
                          <span class="fc-badge ${entry.dryRun ? "fc-badge-info" : "fc-badge-success"} fc-mono">
                            ${entry.dryRun ? escapeHtml(t(this.locale, "audit_tag_dry_run")) : `HTTP ${entry.statusCode ?? "ERR"}`} ${escapeHtml(tsIso)}Z
                          </span>
                        </summary>
                        <pre class="fc-code-box" style="margin-top:8px;">${escapeHtml(JSON.stringify(entry.payload, null, 2))}</pre>
                      </details>
                    `;
                  })
                  .join("")}
              </div>`
        }
      </section>

      <section class="fc-card fc-card-danger">
        <div class="fc-card-head">
          <div class="fc-card-titles">
            <h3 class="fc-card-title">${escapeHtml(t(this.locale, "erase_card_title"))}</h3>
            <p class="fc-card-desc">${escapeHtml(t(this.locale, "erase_card_desc"))}</p>
          </div>
        </div>
        <div class="fc-row-between">
          ${
            !this.selfEraseArmed
              ? `<button type="button" class="fc-btn fc-btn-danger" data-action="arm-self-erase">${escapeHtml(t(this.locale, "btn_arm_erase"))}</button>`
              : `
                <div class="fc-row-actions">
                  <button
                    type="button"
                    class="fc-btn fc-btn-danger"
                    data-action="confirm-self-erase"
                    ${this.busyAction === "ui_self_erase" ? "disabled" : ""}
                  >
                    ${escapeHtml(t(this.locale, "btn_confirm_erase"))}
                  </button>
                  <button type="button" class="fc-btn fc-btn-sm" data-action="arm-self-erase">${escapeHtml(t(this.locale, "btn_cancel"))}</button>
                </div>
              `
          }
          <span class="fc-meta-note">${escapeHtml(t(this.locale, "erase_footer_hint"))}</span>
        </div>
      </section>
    `;
  }

  public render(preserveFormDrafts = true): void {
    const drafts = preserveFormDrafts ? this.captureFormDrafts() : null;
    const updatedClock = formatClockHm(this.view.snapshot.updatedAtMs);
    const pendingVoteCount = this.getVisibleGrants().filter(
      (g) => g.status === "pending",
    ).length;

    const toastHtml = this.statusToast
      ? `
        <div class="fc-banner fc-banner-${this.statusToast.kind}" role="status">
          <div class="fc-banner-top">
            <span class="fc-banner-title">${escapeHtml(this.statusToast.text)}</span>
            <button type="button" class="fc-btn fc-btn-sm fc-btn-ghost" data-action="dismiss-toast">${escapeHtml(t(this.locale, "btn_dismiss"))}</button>
          </div>
        </div>
      `
      : "";

    let bodyHtml = "";
    switch (this.activeTab) {
      case "quota":
        bodyHtml = this.renderTabQuota();
        break;
      case "guardrails":
        bodyHtml = this.renderTabGuardrails();
        break;
      case "chat":
        bodyHtml = this.renderTabChat();
        break;
      case "switch":
        bodyHtml = this.renderTabSwitch();
        break;
      case "privacy":
        bodyHtml = this.renderTabPrivacy();
        break;
    }

    const tabs: Array<{
      id: PanelTabId;
      longKey: Parameters<typeof t>[1];
      shortKey: Parameters<typeof t>[1];
      count?: number;
    }> = [
      { id: "quota", longKey: "tab_quota_long", shortKey: "tab_quota_short" },
      {
        id: "guardrails",
        longKey: "tab_guardrails_long",
        shortKey: "tab_guardrails_short",
        count: pendingVoteCount,
      },
      { id: "chat", longKey: "tab_chat_long", shortKey: "tab_chat_short" },
      { id: "switch", longKey: "tab_switch_long", shortKey: "tab_switch_short" },
      { id: "privacy", longKey: "tab_privacy_long", shortKey: "tab_privacy_short" },
    ];

    this.rootEl.innerHTML = `
      <div class="fc-viewport">
        <div class="fc-shell">
          <header class="fc-header">
            <div class="fc-brand">
              <img class="fc-emblem" src="${EMBLEM_DARK_DATA_URI}" width="28" height="28" alt="${escapeHtml(t(this.locale, "app_title"))}" />
              <div class="fc-brand-titles">
                <h1 class="fc-title">${escapeHtml(t(this.locale, "app_title"))}</h1>
                <span class="fc-subtitle">
                  <span>${escapeHtml(t(this.locale, "updated_prefix"))} ${escapeHtml(updatedClock)}</span>
                  ${this.view.snapshot.lsVersion ? `<span>LS v${escapeHtml(this.view.snapshot.lsVersion)}</span>` : ""}
                </span>
              </div>
            </div>

            <div class="fc-header-actions">
              ${this.renderModeBadge()}
              ${this.renderLanguageTogglePill()}
              <button
                type="button"
                class="fc-btn fc-btn-sm"
                data-action="refresh"
                ${this.busyAction === "ui_refresh" ? "disabled" : ""}
                title="${escapeHtml(t(this.locale, "btn_refresh_title"))}"
                aria-label="${escapeHtml(t(this.locale, "btn_refresh"))}"
              >
                ${fcIcon("refresh", 14)}
                <span class="fc-btn-refresh-text">${escapeHtml(
                  this.busyAction === "ui_refresh"
                    ? t(this.locale, "btn_refreshing")
                    : t(this.locale, "btn_refresh"),
                )}</span>
              </button>
            </div>
          </header>

          <nav class="fc-tabs" role="tablist" aria-label="Family Control Sections">
            ${tabs
              .map(
                (tab) => `
                <button
                  type="button"
                  role="tab"
                  class="fc-tab-btn"
                  aria-selected="${this.activeTab === tab.id ? "true" : "false"}"
                  data-action="switch-tab"
                  data-tab="${tab.id}"
                >
                  <span class="fc-tab-label-long">${escapeHtml(t(this.locale, tab.longKey))}</span>
                  <span class="fc-tab-label-short">${escapeHtml(t(this.locale, tab.shortKey))}</span>
                  ${tab.count && tab.count > 0 ? `<span class="fc-count-chip">${tab.count}</span>` : ""}
                </button>
              `,
              )
              .join("")}
          </nav>

          <main class="fc-main">
            ${toastHtml}
            ${bodyHtml}
          </main>
        </div>
      </div>
    `;

    if (drafts) {
      this.restoreFormDrafts(drafts);
    }
  }
}

function boot(): void {
  const root = document.getElementById("app");
  if (!root) return;
  const controller = new FamilyControlUiController(root);
  void controller.init();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", boot, { once: true });
} else {
  boot();
}
