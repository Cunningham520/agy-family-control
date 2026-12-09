import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from "@modelcontextprotocol/ext-apps";
import type {
  LocalQuotaBucketState,
  OutboundAuditEntry,
  PanelTabId,
  UiAppViewState,
  UiBudgetFloorBarView,
  UiLocale,
  UiWeeklyPaceView,
} from "../types.ts";
import {
  DEFAULT_UI_LOCALE,
  formatCountdownLocalized,
  localizePaceBadge,
  normalizeUiLocale,
  t,
  UI_LOCALE_STORAGE_KEY,
} from "./i18n.ts";
import { APP_CSS } from "./styles.ts";

type HostCapabilities = ReturnType<App["getHostCapabilities"]>;

// ============================================================================
// Safe HTML Escaping & Storage Helpers (Zero innerHTML XSS)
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

function colorForRemainingPct(pct: number): string {
  if (pct <= 5) {
    return "var(--fc-coral)";
  }
  if (pct <= 20) {
    return "var(--fc-amber)";
  }
  return "var(--fc-emerald)";
}

function buildOfflineSwitchSteps(safeToSwitch: boolean, locale: UiLocale): string[] {
  if (locale === "zh-CN") {
    return safeToSwitch
      ? [
          "1. 确认所有编辑器对话标签页已结束流式输出，且 Stop 后台钩子已完成增量同步。",
          "2. 打开 Antigravity 官方账号菜单 -> 点击 Sign Out 退出登录，随后使用目标 Google 账号重新登录。",
          "3. 若切入非家庭组个人账号，插件将在 0 秒内自动进入「私人号静默直通」（0 网络发包、0 配额归集）。",
        ]
      : [
          "1. 请先等待当前运行中的代理回复与本地文件锁释放，再在当前系统账户内登出切号。",
          "2. 若需家庭号与个人号同时在线：请采用方案二（Tier 2），使用第二个 Windows 10/11 本地系统用户（Win + L）或独立 WSL2 环境。",
          "3. 切勿在 Antigravity.exe 或 language_server_windows_x64.exe 存活时热替换 state.vscdb 或浏览器 Cookie。",
        ];
  }
  return safeToSwitch
    ? [
        "1. Confirm all editor tabs have finished streaming and Stop hook synced the latest turn.",
        "2. Open Antigravity Account menu -> click official Sign Out, then Sign In with your target Google account.",
        "3. If switching to a personal non-family account, agy-family-control enters 0-second Personal Bypass (0 network bytes).",
      ]
    : [
        "1. Wait for active agent turns / presence locks to clear before signing out in this Windows session.",
        "2. Need both accounts active simultaneously? Use Tier 2: switch to a second Windows 10/11 OS local user account (Win + L) or separate WSL2 profile.",
        "3. Never hot-swap state.vscdb or Chromium cookies while Antigravity.exe or language_server_windows_x64.exe is running.",
      ];
}

function createInitialOfflineViewState(
  locale: UiLocale = DEFAULT_UI_LOCALE,
): UiAppViewState {
  const nowMs = Date.now();
  const fiveHours = nowMs + 5 * 3_600_000;
  const fiveDays = nowMs + 5 * 86_400_000;
  return {
    serverTimeMs: nowMs,
    locale,
    activeTab: "quota",
    snapshot: {
      schemaVersion: 2,
      locale,
      updatedAtMs: nowMs,
      lsVersion: null,
      mode: "local_only",
      activeAccountBlindId: null,
      confirmedAccountFingerprint: null,
      pendingSwitch: false,
      zeroCreditBurnEnabled: true,
      economyAutopilotEnabled: true,
      economyAutoActivateBelowPpm: 150_000,
      economyTargetModel: "gemini-2.5-pro",
      swarmPreflightMinRemainingPpm: 200_000,
      softWarn80Ppm: 800_000,
      sprintWarn95Ppm: 950_000,
      hardBlock100Ppm: 1_000_000,
      runawayLoopHardCapPpm: 1_050_000,
      credits: null,
      buckets: [
        {
          bucketId: "gemini-5h",
          displayName: "Gemini Pro & Flash (5h)",
          groupName: "Gemini",
          window: "5h",
          remainingFraction: 1,
          remainingPpm: 1_000_000,
          resetTimeIso: new Date(fiveHours).toISOString(),
          resetAtMs: fiveHours,
          untouched: true,
          likelyReset: false,
        },
        {
          bucketId: "gemini-weekly",
          displayName: "Gemini Pro & Flash (7d)",
          groupName: "Gemini",
          window: "7d",
          remainingFraction: 1,
          remainingPpm: 1_000_000,
          resetTimeIso: new Date(fiveDays).toISOString(),
          resetAtMs: fiveDays,
          untouched: true,
          likelyReset: false,
        },
        {
          bucketId: "3p-5h",
          displayName: "Claude & 3P Models (5h)",
          groupName: "Claude / 3P",
          window: "5h",
          remainingFraction: 1,
          remainingPpm: 1_000_000,
          resetTimeIso: new Date(fiveHours).toISOString(),
          resetAtMs: fiveHours,
          untouched: true,
          likelyReset: false,
        },
        {
          bucketId: "3p-weekly",
          displayName: "Claude & 3P Models (7d)",
          groupName: "Claude / 3P",
          window: "7d",
          remainingFraction: 1,
          remainingPpm: 1_000_000,
          resetTimeIso: new Date(fiveDays).toISOString(),
          resetAtMs: fiveDays,
          untouched: true,
          likelyReset: false,
        },
      ],
      myBucketBudgets: [
        {
          bucketId: "gemini-5h",
          windowResetAtMs: fiveHours,
          allocatedPpm: 250_000,
          burstMaxPpm: 500_000,
          approvedExtraPpm: 0,
          myUsedPpm: 0,
          poolOfficialRemainingPpm: 1_000_000,
          elasticFrozen: false,
          hardBlockEnabled: true,
        },
        {
          bucketId: "3p-5h",
          windowResetAtMs: fiveHours,
          allocatedPpm: 250_000,
          burstMaxPpm: 500_000,
          approvedExtraPpm: 0,
          myUsedPpm: 0,
          poolOfficialRemainingPpm: 1_000_000,
          elasticFrozen: false,
          hardBlockEnabled: true,
        },
      ],
      peerActiveLeases: [],
    },
    policy: {
      locale,
      zeroCreditBurnEnabled: true,
      longTaskGuardEnabled: true,
      swarmPreflightMinRemainingPpm: 200_000,
      autoDowngradeSwarmModel: true,
      fallbackModel: "gemini-2.5-pro",
      economyAutoActivateBelowPpm: 150_000,
      switchTier3ExperimentalEnabled: false,
    },
    hub: {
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
        displayName: "Gemini Pro & Flash (7d)",
        badge: "Ahead",
        rawStatus: "untouched",
        remainingPct: 100,
        usedPct: 0,
        elapsedPct: 0,
        paceDeltaPct: 0,
        daysUntilReset: 7,
        dailyBudgetPct: 14.3,
        projectedDaysLeft: null,
        willExhaustEarly: false,
      },
      {
        bucketId: "3p-weekly",
        displayName: "Claude & 3P Models (7d)",
        badge: "Ahead",
        rawStatus: "untouched",
        remainingPct: 100,
        usedPct: 0,
        elapsedPct: 0,
        paceDeltaPct: 0,
        daysUntilReset: 7,
        dailyBudgetPct: 14.3,
        projectedDaysLeft: null,
        willExhaustEarly: false,
      },
    ],
    memberBars: [
      {
        bucketId: "gemini-5h",
        allocatedPct: 25,
        burstMaxPct: 50,
        approvedExtraPct: 0,
        effectiveCeilingPct: 50,
        myUsedOfPoolPct: 0,
        utilizationOfCeilingPct: 0,
        poolOfficialRemainingPct: 100,
        elasticFrozen: false,
        hardBlockEnabled: true,
        windowResetAtMs: fiveHours,
      },
      {
        bucketId: "3p-5h",
        allocatedPct: 25,
        burstMaxPct: 50,
        approvedExtraPct: 0,
        myUsedOfPoolPct: 0,
        effectiveCeilingPct: 50,
        utilizationOfCeilingPct: 0,
        poolOfficialRemainingPct: 100,
        elasticFrozen: false,
        hardBlockEnabled: true,
        windowResetAtMs: fiveHours,
      },
    ],
    activePeerLeases: [],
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
        ? "[家庭配额省流护航模式] 请优先按精确行号读取文件、合并并行工具调用并保持精炼输出，以节约家庭共享配额。"
        : "[Family Quota Token-Saver Mode] Prefer surgical line-range reads, batch tool calls, and concise output to conserve shared family pool budget.",
  };
}

// ============================================================================
// Dual Concentric SVG Ring Builder (`5h` Outer Ring + `7d` Inner Ring)
// ============================================================================

function renderDualQuotaRingSvg(
  fiveHourPct: number,
  weeklyPct: number,
  locale: UiLocale,
): string {
  const clamp5h = Math.min(100, Math.max(0, fiveHourPct));
  const clamp7d = Math.min(100, Math.max(0, weeklyPct));

  const outerR = 40;
  const innerR = 29;
  const outerC = 2 * Math.PI * outerR;
  const innerC = 2 * Math.PI * innerR;
  const outerOffset = outerC * (1 - clamp5h / 100);
  const innerOffset = innerC * (1 - clamp7d / 100);

  const outerColor = colorForRemainingPct(clamp5h);
  const innerColor = colorForRemainingPct(clamp7d);

  const ariaLabel =
    locale === "zh-CN"
      ? `5小时窗口剩余 ${clamp5h.toFixed(0)}%, 7天窗口剩余 ${clamp7d.toFixed(0)}%`
      : `5h ${clamp5h.toFixed(0)}% remaining, 7d ${clamp7d.toFixed(0)}% remaining`;

  return `
    <div class="fc-ring-svg-wrap" role="img" aria-label="${escapeHtml(ariaLabel)}">
      <svg width="96" height="96" viewBox="0 0 96 96">
        <circle cx="48" cy="48" r="${outerR}" fill="none" stroke="var(--fc-bg-tertiary)" stroke-width="7" />
        <circle
          cx="48"
          cy="48"
          r="${outerR}"
          fill="none"
          stroke="${outerColor}"
          stroke-width="7"
          stroke-linecap="round"
          stroke-dasharray="${outerC.toFixed(2)}"
          stroke-dashoffset="${outerOffset.toFixed(2)}"
          transform="rotate(-90 48 48)"
        />
        <circle cx="48" cy="48" r="${innerR}" fill="none" stroke="var(--fc-bg-tertiary)" stroke-width="5.5" />
        <circle
          cx="48"
          cy="48"
          r="${innerR}"
          fill="none"
          stroke="${innerColor}"
          stroke-width="5.5"
          stroke-linecap="round"
          stroke-dasharray="${innerC.toFixed(2)}"
          stroke-dashoffset="${innerOffset.toFixed(2)}"
          transform="rotate(-90 48 48)"
          opacity="0.88"
        />
      </svg>
      <div class="fc-ring-center">
        <span class="fc-ring-pct">${clamp5h.toFixed(0)}%</span>
        <span class="fc-ring-sub">5h · ${clamp7d.toFixed(0)}% 7d</span>
      </div>
    </div>
  `;
}

// ============================================================================
// Application Controller
// ============================================================================

class FamilyControlUiController {
  private readonly app: App;
  private readonly rootEl: HTMLElement;
  private locale: UiLocale;
  private view: UiAppViewState;
  private activeTab: PanelTabId = "quota";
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
  private userExplicitlySwitchedLocale = false;

  constructor(rootEl: HTMLElement) {
    this.rootEl = rootEl;
    // Strictly default to "zh-CN" unless user previously chose "en"
    this.locale = readStoredLocale();
    this.view = createInitialOfflineViewState(this.locale);
    this.syncDocumentLanguage();

    this.app = new App(
      {
        name: "家庭配额与护栏控制 (Family Control)",
        version: "0.1.2",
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

    // Register MCP App lifecycle handlers BEFORE connect() so zero notifications are missed (`SKILL.md` §Lifecycle)
    this.app.ontoolinput = (params) => {
      const tabArg = params.arguments?.tab;
      if (
        tabArg === "quota" ||
        tabArg === "guardrails" ||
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
        this.ingestServerState(result.structuredContent);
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

    // Connect to host iframe bridge when embedded inside Antigravity
    if (
      typeof window !== "undefined" &&
      window.parent &&
      window.parent !== window
    ) {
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

        // When launched via sidebar/aux_pane or reopened, fetch live state immediately if no tool result arrived yet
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
      const timerNodes =
        this.rootEl.querySelectorAll<HTMLElement>("[data-reset-ms]");
      timerNodes.forEach((node) => {
        const raw = node.getAttribute("data-reset-ms");
        const ms = raw && raw.length > 0 ? Number(raw) : Number.NaN;
        node.textContent = Number.isFinite(ms)
          ? formatCountdownLocalized(ms, nowMs, this.locale)
          : t(this.locale, "countdown_untouched");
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
    if (drafts.size === 0) {
      return;
    }
    drafts.forEach((val, id) => {
      const el = this.rootEl.querySelector<
        HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
      >(`#${id}`);
      if (el && val !== "") {
        el.value = val;
      }
    });
  }

  private applyLocaleLocalOnly(
    nextLocale: UiLocale,
    persistServer: boolean,
  ): void {
    const normalized = normalizeUiLocale(nextLocale);
    this.locale = normalized;
    this.userExplicitlySwitchedLocale = true;
    writeStoredLocale(normalized);
    this.syncDocumentLanguage();

    // Immediately update local view state so 0ms re-render reflects the chosen language across all tabs
    this.view = {
      ...this.view,
      locale: normalized,
      policy: {
        ...this.view.policy,
        locale: normalized,
      },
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
    this.render(true);

    if (persistServer && this.connected && this.hostCaps?.serverTools) {
      void this.app
        .callServerTool({
          name: "ui_set_policy",
          arguments: {
            locale: normalized,
            tab: this.activeTab,
          },
        })
        .then((res) => {
          if (!res.isError && res.structuredContent) {
            this.ingestServerState(
              res.structuredContent as Record<string, unknown>,
            );
          }
        })
        .catch(() => {
          // Local UI switch already succeeded cleanly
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
      this.view = {
        ...candidateState,
        locale: this.locale,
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
        this.setToast("warning", t(this.locale, "toast_standalone_preview"));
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
      const structured = (res.structuredContent ?? {}) as Record<
        string,
        unknown
      >;
      this.ingestServerState(structured);
      return structured;
    } catch (err) {
      this.busyAction = null;
      const msg = err instanceof Error ? err.message : String(err);
      if (!silent) {
        this.setToast(
          "danger",
          t(this.locale, "toast_tool_failed", { msg }),
        );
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

  private bindDelegatedEvents(): void {
    this.rootEl.addEventListener("click", (ev) => {
      const target = (ev.target as HTMLElement | null)?.closest<HTMLElement>(
        "[data-action]",
      );
      if (!target) {
        return;
      }
      const action = target.getAttribute("data-action");
      if (!action) {
        return;
      }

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
          this.render(false);
        }
        return;
      }

      if (action === "dismiss-toast") {
        this.statusToast = null;
        this.render(true);
        return;
      }

      if (action === "refresh") {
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
        if (!key) {
          return;
        }
        const current = Boolean(
          (this.view.policy as unknown as Record<string, unknown>)[key],
        );
        void this.callUiTool("ui_set_policy", {
          [key]: !current,
          locale: this.locale,
          tab: this.activeTab,
        }).then((res) => {
          if (res) {
            this.setToast(
              "success",
              t(this.locale, "toast_policy_updated", { key }),
            );
            this.render(true);
          }
        });
        return;
      }

      if (action === "run-switch-check") {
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
        return;
      }
    });

    this.rootEl.addEventListener("change", (ev) => {
      const target = ev.target as HTMLElement | null;
      if (target && target.id === "fc-fallback-model-select") {
        const modelVal = (target as HTMLSelectElement).value;
        void this.callUiTool("ui_set_policy", {
          fallbackModel: modelVal,
          locale: this.locale,
          tab: "guardrails",
        }).then((res) => {
          if (res) {
            this.setToast(
              "success",
              t(this.locale, "toast_model_updated", { model: modelVal }),
            );
            this.render(true);
          }
        });
      }
    });

    this.rootEl.addEventListener("submit", (ev) => {
      const form = ev.target as HTMLFormElement | null;
      if (!form) {
        return;
      }
      ev.preventDefault();

      if (form.id === "fc-grant-form") {
        const bucketId = (
          form.querySelector<HTMLSelectElement>("#fc-grant-bucket")?.value ??
          "3p-5h"
        ).trim();
        const extraPpm = Number(
          form.querySelector<HTMLSelectElement>("#fc-grant-ppm")?.value ??
            "200000",
        );
        const reasonInput =
          form.querySelector<HTMLInputElement>("#fc-grant-reason");
        const reason = reasonInput?.value.trim() || undefined;
        void this.callUiTool("ui_request_grant", {
          bucketId,
          extraPpm,
          reason,
        }).then((res) => {
          if (res?.grantResult) {
            const gr = res.grantResult as {
              requested: boolean;
              message: string;
            };
            this.setToast(gr.requested ? "success" : "warning", gr.message);
            this.render(false);
          }
        });
        return;
      }

      if (form.id === "fc-enroll-form") {
        const endpointInput =
          form.querySelector<HTMLInputElement>("#fc-enroll-endpoint");
        const familyIdInput =
          form.querySelector<HTMLInputElement>("#fc-enroll-family");
        const passkeyInput =
          form.querySelector<HTMLInputElement>("#fc-enroll-passkey");
        const codeInput =
          form.querySelector<HTMLInputElement>("#fc-enroll-code");
        const labelInput =
          form.querySelector<HTMLInputElement>("#fc-enroll-label");

        const endpointUrl = endpointInput?.value.trim() ?? "";
        const familyId = familyIdInput?.value.trim() ?? "";
        const familyPasskey = passkeyInput?.value ?? "";
        const enrollmentCode = codeInput?.value.trim() ?? "";
        const deviceLabel = labelInput?.value.trim() || undefined;

        // Immediately wipe passkey input from DOM before awaiting network roundtrip!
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
  // Section Renderers (100% Bilingual zh-CN / EN)
  // ==========================================================================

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
      return `<span class="fc-badge fc-badge-success"><span class="fc-dot"></span>${escapeHtml(t(this.locale, "mode_family_e2ee"))}</span>`;
    }
    return `<span class="fc-badge fc-badge-neutral"><span class="fc-dot"></span>${escapeHtml(t(this.locale, "mode_local_only"))}</span>`;
  }

  private renderLanguageTogglePill(): string {
    const isZh = this.locale === "zh-CN";
    return `
      <div class="fc-lang-pill" role="group" aria-label="${escapeHtml(t(this.locale, "lang_switch_aria"))}">
        <button
          type="button"
          class="fc-lang-opt"
          data-action="set-locale"
          data-locale="zh-CN"
          aria-pressed="${isZh ? "true" : "false"}"
          title="${escapeHtml(t(this.locale, "lang_zh_title"))}"
        >中文</button>
        <button
          type="button"
          class="fc-lang-opt"
          data-action="set-locale"
          data-locale="en"
          aria-pressed="${!isZh ? "true" : "false"}"
          title="${escapeHtml(t(this.locale, "lang_en_title"))}"
        >EN</button>
      </div>
    `;
  }

  private renderPeerLeaseAlertBanner(): string {
    const leases = this.view.activePeerLeases;
    if (leases.length === 0) {
      return "";
    }
    const nowMs = Date.now();
    const items = leases
      .map((l) => {
        const burnPctMin = (l.estBurnPpmPerMin / 10_000).toFixed(2);
        const expText = formatCountdownLocalized(
          l.expiresAtMs,
          nowMs,
          this.locale,
        );
        const kindLabel =
          l.workloadKind === "heavy_swarm"
            ? t(this.locale, "lease_kind_swarm")
            : t(this.locale, "lease_kind_goal");
        return `<strong>${escapeHtml(l.bucketId)}</strong> (${escapeHtml(kindLabel)} · ~${burnPctMin}%${escapeHtml(t(this.locale, "lease_burn_per_min"))} · ${escapeHtml(t(this.locale, "lease_expires_in"))} <span data-reset-ms="${l.expiresAtMs}">${escapeHtml(expText)}</span>)`;
      })
      .join(" · ");

    return `
      <div class="fc-banner fc-banner-warning" role="alert">
        <div class="fc-banner-title">
          <span>${escapeHtml(t(this.locale, "lease_alert_title"))} (${leases.length})</span>
          <span class="fc-badge fc-badge-warning">${escapeHtml(t(this.locale, "lease_alert_badge"))}</span>
        </div>
        <div class="fc-banner-body">
          ${items}<br/>${escapeHtml(t(this.locale, "lease_alert_hint"))}
        </div>
      </div>
    `;
  }

  private findBucket(id: string): LocalQuotaBucketState | undefined {
    return this.view.snapshot.buckets.find((b) => b.bucketId === id);
  }

  private renderPoolRingCard(params: {
    poolTitle: string;
    poolDesc: string;
    fiveHour: LocalQuotaBucketState | undefined;
    weekly: LocalQuotaBucketState | undefined;
    pace: UiWeeklyPaceView | undefined;
    floorBar: UiBudgetFloorBarView | undefined;
  }): string {
    const nowMs = Date.now();
    const pct5h = params.fiveHour
      ? Number((params.fiveHour.remainingPpm / 10_000).toFixed(1))
      : 100;
    const pct7d = params.weekly
      ? Number((params.weekly.remainingPpm / 10_000).toFixed(1))
      : 100;

    const rawBadge = params.pace?.badge ?? "Ahead";
    const paceBadgeClass =
      rawBadge === "Overburn"
        ? "fc-badge-danger"
        : rawBadge === "Ahead"
          ? "fc-badge-success"
          : "fc-badge-info";
    const paceLabel = localizePaceBadge(rawBadge, this.locale);
    const paceTip =
      rawBadge === "Overburn"
        ? t(this.locale, "pace_tip_overburn")
        : rawBadge === "Ahead"
          ? t(this.locale, "pace_tip_ahead")
          : t(this.locale, "pace_tip_on_track");

    const reset5hMs = params.fiveHour?.resetAtMs ?? null;
    const reset7dMs = params.weekly?.resetAtMs ?? null;

    const floorHtml = params.floorBar
      ? this.renderFloorBarBlock(params.floorBar)
      : "";

    return `
      <section class="fc-card">
        <div class="fc-card-header">
          <div>
            <h3 class="fc-card-title">${escapeHtml(params.poolTitle)}</h3>
            <p class="fc-card-desc">${escapeHtml(params.poolDesc)}</p>
          </div>
          <span class="fc-badge ${paceBadgeClass}" title="${escapeHtml(paceTip)}">
            ${escapeHtml(t(this.locale, "pace_prefix"))} ${escapeHtml(paceLabel)}
          </span>
        </div>

        <div class="fc-ring-layout">
          ${renderDualQuotaRingSvg(pct5h, pct7d, this.locale)}
          <div class="fc-ring-metrics">
            <div class="fc-metric-row">
              <div class="fc-metric-top">
                <span>${escapeHtml(t(this.locale, "window_5h_label"))} (${escapeHtml(params.fiveHour?.bucketId ?? "5h")})</span>
                <span>${pct5h.toFixed(1)}% ${escapeHtml(t(this.locale, "pct_left_suffix"))}</span>
              </div>
              <div class="fc-metric-bottom">
                <span>${escapeHtml(params.fiveHour?.likelyReset ? t(this.locale, "likely_reset_label") : t(this.locale, "resets_in_label"))}</span>
                <span data-reset-ms="${reset5hMs ?? ""}">${escapeHtml(formatCountdownLocalized(reset5hMs, nowMs, this.locale))}</span>
              </div>
            </div>

            <div class="fc-metric-row">
              <div class="fc-metric-top">
                <span>${escapeHtml(t(this.locale, "window_7d_label"))} (${escapeHtml(params.weekly?.bucketId ?? "7d")})</span>
                <span>${pct7d.toFixed(1)}% ${escapeHtml(t(this.locale, "pct_left_suffix"))}</span>
              </div>
              <div class="fc-metric-bottom">
                <span>${escapeHtml(t(this.locale, "daily_allowance_label"))}: ${params.pace ? `${params.pace.dailyBudgetPct.toFixed(1)}%${escapeHtml(t(this.locale, "per_day_suffix"))}` : `14.3%${escapeHtml(t(this.locale, "per_day_suffix"))}`}</span>
                <span data-reset-ms="${reset7dMs ?? ""}">${escapeHtml(formatCountdownLocalized(reset7dMs, nowMs, this.locale))}</span>
              </div>
            </div>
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
        ? "var(--fc-coral)"
        : bar.utilizationOfCeilingPct >= 80
          ? "var(--fc-amber)"
          : "var(--fc-accent)";

    return `
      <div class="fc-floor-bar-wrap">
        <div class="fc-metric-top">
          <span>${escapeHtml(t(this.locale, "floor_bar_title"))}</span>
          ${
            bar.elasticFrozen
              ? `<span class="fc-badge fc-badge-warning">${escapeHtml(t(this.locale, "floor_frozen_badge"))}</span>`
              : `<span class="fc-badge fc-badge-neutral">${escapeHtml(t(this.locale, "floor_ceiling_prefix"))} ${bar.effectiveCeilingPct.toFixed(0)}%</span>`
          }
        </div>
        <div class="fc-bar-track" title="${escapeHtml(t(this.locale, "floor_guaranteed_prefix"))}: ${bar.allocatedPct}% | ${escapeHtml(t(this.locale, "floor_burst_prefix"))}: ${bar.burstMaxPct}%">
          ${
            !bar.elasticFrozen && elasticWidth > 0
              ? `<div class="fc-bar-elastic-zone" style="left:${floorLeft}%;width:${elasticWidth}%;"></div>`
              : ""
          }
          <div class="fc-bar-floor-marker" style="left:${floorLeft}%;"></div>
          <div class="fc-bar-fill" style="width:${fillWidth}%;background:${fillColor};"></div>
        </div>
        <div class="fc-bar-legend">
          <span>${escapeHtml(t(this.locale, "floor_my_used_prefix"))} <strong>${bar.myUsedOfPoolPct.toFixed(1)}%</strong> (${bar.utilizationOfCeilingPct.toFixed(0)}% ${escapeHtml(t(this.locale, "floor_of_cap_suffix"))})</span>
          <span>${escapeHtml(t(this.locale, "floor_guaranteed_prefix"))} ${bar.allocatedPct.toFixed(0)}% · ${escapeHtml(t(this.locale, "floor_burst_prefix"))} ${bar.burstMaxPct.toFixed(0)}%${bar.approvedExtraPct > 0 ? ` (+${bar.approvedExtraPct.toFixed(0)}% ${escapeHtml(t(this.locale, "floor_grant_suffix"))})` : ""}</span>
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

    const geminiBar = this.view.memberBars.find(
      (m) => m.bucketId === "gemini-5h",
    );
    const claudeBar = this.view.memberBars.find((m) => m.bucketId === "3p-5h");

    const extraBuckets = this.view.snapshot.buckets.filter(
      (b) =>
        b.bucketId !== "gemini-5h" &&
        b.bucketId !== "gemini-weekly" &&
        b.bucketId !== "3p-5h" &&
        b.bucketId !== "3p-weekly",
    );

    // Strictly gate updateModelContext on app.getHostCapabilities() (`SKILL.md` §What the app can ask for)
    const canAttachContextPill = Boolean(
      this.connected && this.hostCaps?.updateModelContext,
    );
    const pillDisabledTitle = canAttachContextPill
      ? t(this.locale, "pill_tooltip_enabled")
      : t(this.locale, "pill_tooltip_disabled_global");

    const ctxTokens = this.view.snapshot.activeLocalContextTokens;
    const cacheRatio = this.view.snapshot.activeLocalCacheHitRatio;
    const ctxTokensText =
      typeof ctxTokens === "number"
        ? `${(ctxTokens / 1000).toFixed(1)}k tokens`
        : t(this.locale, "swarm_ctx_not_sampled");
    const cacheRatioText =
      typeof cacheRatio === "number"
        ? `${(cacheRatio * 100).toFixed(0)}%`
        : t(this.locale, "swarm_ctx_not_sampled");

    const extraBucketsHtml =
      extraBuckets.length > 0
        ? `
        <section class="fc-card">
          <div class="fc-card-header">
            <h3 class="fc-card-title">${escapeHtml(t(this.locale, "pool_extra_title"))} (${extraBuckets.length})</h3>
          </div>
          <div class="fc-grid-2">
            ${extraBuckets
              .map((b) => {
                const pct = (b.remainingPpm / 10_000).toFixed(1);
                return `
                  <div class="fc-metric-row">
                    <div class="fc-metric-top">
                      <span>${escapeHtml(b.displayName)} (<code>${escapeHtml(b.bucketId)}</code>)</span>
                      <span>${pct}% ${escapeHtml(t(this.locale, "pct_left_suffix"))}</span>
                    </div>
                    <div class="fc-metric-bottom">
                      <span>${escapeHtml(t(this.locale, "window_generic_label"))}: ${escapeHtml(b.window)}</span>
                      <span data-reset-ms="${b.resetAtMs ?? ""}">${escapeHtml(formatCountdownLocalized(b.resetAtMs, nowMs, this.locale))}</span>
                    </div>
                  </div>
                `;
              })
              .join("")}
          </div>
        </section>
      `
        : "";

    return `
      ${this.renderPeerLeaseAlertBanner()}

      <div class="fc-grid-2">
        ${this.renderPoolRingCard({
          poolTitle: t(this.locale, "pool_gemini_title"),
          poolDesc: t(this.locale, "pool_gemini_desc"),
          fiveHour: gemini5h,
          weekly: gemini7d,
          pace: geminiPace,
          floorBar: geminiBar,
        })}
        ${this.renderPoolRingCard({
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
        <div class="fc-card-header">
          <h3 class="fc-card-title">${escapeHtml(t(this.locale, "swarm_ctx_card_title"))}</h3>
        </div>
        <div class="fc-grid-2">
          <div class="fc-metric-row">
            <div class="fc-metric-top">
              <span>${escapeHtml(t(this.locale, "swarm_ctx_tokens_label"))}</span>
              <span class="fc-mono">${escapeHtml(ctxTokensText)}</span>
            </div>
            <div class="fc-metric-bottom">
              <span>${escapeHtml(t(this.locale, "swarm_ctx_cache_label"))}</span>
              <span class="fc-mono">${escapeHtml(cacheRatioText)}</span>
            </div>
          </div>
          <div class="fc-metric-row">
            <div class="fc-metric-top">
              <span>${escapeHtml(t(this.locale, "swarm_ctx_leases_label"))}</span>
              <span>${
                this.view.activePeerLeases.length > 0
                  ? `${this.view.activePeerLeases.length}`
                  : escapeHtml(t(this.locale, "swarm_ctx_idle_val"))
              }</span>
            </div>
            <div class="fc-metric-bottom">
              <span>Zero-Credit-Burn</span>
              <span>${this.view.policy.zeroCreditBurnEnabled ? "ON" : "OFF"}</span>
            </div>
          </div>
        </div>
      </section>

      <section class="fc-card">
        <div class="fc-card-header">
          <div>
            <h3 class="fc-card-title">${escapeHtml(t(this.locale, "autopilot_card_title"))}</h3>
            <p class="fc-card-desc">${escapeHtml(t(this.locale, "autopilot_card_desc"))}</p>
          </div>
          ${
            canAttachContextPill
              ? `<span class="fc-badge fc-badge-success">${escapeHtml(t(this.locale, "surface_chat_active"))}</span>`
              : `<span class="fc-badge fc-badge-neutral">${escapeHtml(t(this.locale, "surface_global_inactive"))}</span>`
          }
        </div>

        <div class="fc-grid-2">
          ${this.view.weeklyPace
            .map((p) => {
              const deltaSign = p.paceDeltaPct > 0 ? "+" : "";
              const badgeCls =
                p.badge === "Overburn"
                  ? "fc-badge-danger"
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
                <div class="fc-metric-row" title="${escapeHtml(paceTip)}">
                  <div class="fc-metric-top">
                    <span>${escapeHtml(p.displayName)}</span>
                    <span class="fc-badge ${badgeCls}">${escapeHtml(localizePaceBadge(p.badge, this.locale))}</span>
                  </div>
                  <div class="fc-metric-bottom">
                    <span>${escapeHtml(statsLine)}</span>
                    <span>${escapeHtml(projLine)}</span>
                  </div>
                </div>
              `;
            })
            .join("")}
        </div>

        <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;padding-top:2px;">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <button
              type="button"
              class="fc-btn fc-btn-primary"
              data-action="inject-pill"
              ${canAttachContextPill && this.busyAction !== "context_pill" ? "" : "disabled"}
              title="${escapeHtml(pillDisabledTitle)}"
            >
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
          <span style="font-size:11px;color:var(--fc-text-secondary);">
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

  private renderTabGuardrails(): string {
    const p = this.view.policy;
    const credits = this.view.snapshot.credits;
    const bucketOptions =
      this.view.snapshot.buckets.length > 0
        ? this.view.snapshot.buckets.map((b) => b.bucketId)
        : ["3p-5h", "gemini-5h", "3p-weekly", "gemini-weekly"];

    const modelChoices = [
      "gemini-2.5-pro",
      "gemini-2.5-flash",
      "claude-sonnet-4-5",
    ];
    if (!modelChoices.includes(p.fallbackModel)) {
      modelChoices.unshift(p.fallbackModel);
    }

    const preflightPct = (
      p.swarmPreflightMinRemainingPpm > 0
        ? p.swarmPreflightMinRemainingPpm / 10_000
        : 20
    ).toFixed(0);
    const economyPct = (p.economyAutoActivateBelowPpm / 10_000).toFixed(0);

    return `
      <section class="fc-card">
        <div class="fc-card-header">
          <div>
            <h3 class="fc-card-title">${escapeHtml(t(this.locale, "guard_card_title"))}</h3>
            <p class="fc-card-desc">${escapeHtml(t(this.locale, "guard_card_desc"))}</p>
          </div>
          <span class="fc-badge ${p.zeroCreditBurnEnabled ? "fc-badge-success" : "fc-badge-warning"}">
            ${escapeHtml(
              p.zeroCreditBurnEnabled
                ? t(this.locale, "guard_credits_locked")
                : t(this.locale, "guard_credits_unlocked"),
            )}
          </span>
        </div>

        ${
          credits
            ? `
          <div class="fc-metric-row">
            <div class="fc-metric-top">
              <span>${escapeHtml(t(this.locale, "guard_tier_label"))} ${escapeHtml(credits.userTierName ?? credits.userTierId ?? t(this.locale, "guard_tier_standard"))}</span>
              <span>${escapeHtml(
                t(this.locale, "guard_credits_summary", {
                  prompt: credits.availablePromptCredits ?? "N/A",
                  flow: credits.availableFlowCredits ?? "N/A",
                }),
              )}</span>
            </div>
          </div>
        `
            : ""
        }

        <div class="fc-switch-row">
          <div class="fc-switch-info">
            <span class="fc-switch-label">${escapeHtml(t(this.locale, "guard_sw_zero_credit_title"))}</span>
            <span class="fc-switch-hint">${escapeHtml(t(this.locale, "guard_sw_zero_credit_hint"))}</span>
          </div>
          <button
            type="button"
            role="switch"
            class="fc-toggle"
            aria-checked="${p.zeroCreditBurnEnabled ? "true" : "false"}"
            aria-label="${escapeHtml(t(this.locale, "guard_sw_zero_credit_title"))}"
            data-action="toggle-policy"
            data-policy-key="zeroCreditBurnEnabled"
          ></button>
        </div>

        <div class="fc-switch-row">
          <div class="fc-switch-info">
            <span class="fc-switch-label">${escapeHtml(t(this.locale, "guard_sw_preflight_title"))}</span>
            <span class="fc-switch-hint">${escapeHtml(t(this.locale, "guard_sw_preflight_hint", { pct: preflightPct }))}</span>
          </div>
          <button
            type="button"
            role="switch"
            class="fc-toggle"
            aria-checked="${p.longTaskGuardEnabled ? "true" : "false"}"
            aria-label="${escapeHtml(t(this.locale, "guard_sw_preflight_title"))}"
            data-action="toggle-policy"
            data-policy-key="longTaskGuardEnabled"
          ></button>
        </div>

        <div class="fc-switch-row">
          <div class="fc-switch-info">
            <span class="fc-switch-label">${escapeHtml(t(this.locale, "guard_sw_downgrade_title"))}</span>
            <span class="fc-switch-hint">${escapeHtml(t(this.locale, "guard_sw_downgrade_hint", { pct: economyPct }))}</span>
          </div>
          <button
            type="button"
            role="switch"
            class="fc-toggle"
            aria-checked="${p.autoDowngradeSwarmModel ? "true" : "false"}"
            aria-label="${escapeHtml(t(this.locale, "guard_sw_downgrade_title"))}"
            data-action="toggle-policy"
            data-policy-key="autoDowngradeSwarmModel"
          ></button>
        </div>

        <div class="fc-field">
          <label class="fc-label" for="fc-fallback-model-select">${escapeHtml(t(this.locale, "guard_fallback_label"))}</label>
          <select id="fc-fallback-model-select" class="fc-select fc-mono">
            ${modelChoices
              .map(
                (m) =>
                  `<option value="${escapeHtml(m)}" ${m === p.fallbackModel ? "selected" : ""}>${escapeHtml(m)}</option>`,
              )
              .join("")}
          </select>
        </div>

        <div style="font-size:11px;color:var(--fc-text-secondary);">
          ${escapeHtml(t(this.locale, "guard_thresholds_strip"))}
        </div>
      </section>

      <section class="fc-card">
        <div class="fc-card-header">
          <div>
            <h3 class="fc-card-title">${escapeHtml(t(this.locale, "grant_card_title"))}</h3>
            <p class="fc-card-desc">${escapeHtml(t(this.locale, "grant_card_desc"))}</p>
          </div>
        </div>

        <form id="fc-grant-form" class="fc-form-grid">
          <div class="fc-field">
            <label class="fc-label" for="fc-grant-bucket">${escapeHtml(t(this.locale, "grant_bucket_label"))}</label>
            <select id="fc-grant-bucket" class="fc-select fc-mono">
              ${bucketOptions
                .map(
                  (id) =>
                    `<option value="${escapeHtml(id)}" ${id === "3p-5h" ? "selected" : ""}>${escapeHtml(id)}</option>`,
                )
                .join("")}
            </select>
          </div>

          <div class="fc-field">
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

          <div class="fc-field fc-field-full" style="flex-direction:row;justify-content:flex-end;">
            <button
              type="submit"
              class="fc-btn fc-btn-primary"
              ${this.busyAction === "ui_request_grant" ? "disabled" : ""}
            >
              ${escapeHtml(t(this.locale, "btn_submit_grant"))}
            </button>
          </div>
        </form>
      </section>
    `;
  }

  private renderCheckRow(label: string, ok: boolean, detail: string): string {
    return `
      <div class="fc-check-item">
        <div>
          <div style="font-weight:600;">${escapeHtml(label)}</div>
          <div style="font-size:10.5px;color:var(--fc-text-secondary);">${escapeHtml(detail)}</div>
        </div>
        <span class="fc-badge ${ok ? "fc-badge-success" : "fc-badge-warning"}">
          ${escapeHtml(ok ? t(this.locale, "check_status_clear") : t(this.locale, "check_status_busy"))}
        </span>
      </div>
    `;
  }

  private renderTabSwitch(): string {
    const s = this.view.switchSafety;
    const topIdle = s.activeLocalConversations === 0;
    const childrenIdle = s.activeChildConversations === 0;
    const locksClear = s.activePresenceLocks === 0;
    const leaseClear = s.peerActiveLeases === 0;

    return `
      <section class="fc-card">
        <div class="fc-card-header">
          <div>
            <h3 class="fc-card-title">${escapeHtml(t(this.locale, "switch_card_title"))}</h3>
            <p class="fc-card-desc">${escapeHtml(t(this.locale, "switch_card_desc"))}</p>
          </div>
          <div style="display:flex;align-items:center;gap:6px;">
            <span class="fc-badge ${s.safeToSwitch ? "fc-badge-success" : "fc-badge-warning"}">
              ${escapeHtml(
                s.safeToSwitch
                  ? t(this.locale, "switch_badge_safe")
                  : t(this.locale, "switch_badge_hold", {
                      tier: s.recommendedTier,
                    }),
              )}
            </span>
            <button
              type="button"
              class="fc-btn fc-btn-sm"
              data-action="run-switch-check"
              ${this.busyAction === "ui_switch_check" ? "disabled" : ""}
            >
              ${escapeHtml(t(this.locale, "btn_recheck"))}
            </button>
          </div>
        </div>

        <div class="fc-check-list">
          ${this.renderCheckRow(
            t(this.locale, "check_top_conv"),
            topIdle,
            t(this.locale, "check_top_conv_detail", {
              n: s.activeLocalConversations,
            }),
          )}
          ${this.renderCheckRow(
            t(this.locale, "check_child_conv"),
            childrenIdle,
            t(this.locale, "check_child_conv_detail", {
              n: s.activeChildConversations,
            }),
          )}
          ${this.renderCheckRow(
            t(this.locale, "check_presence_lock"),
            locksClear,
            t(this.locale, "check_presence_lock_detail", {
              n: s.activePresenceLocks,
            }),
          )}
          ${this.renderCheckRow(
            t(this.locale, "check_family_lease"),
            leaseClear,
            t(this.locale, "check_family_lease_detail", {
              n: s.peerActiveLeases,
            }),
          )}
        </div>

        ${
          s.blockers.length > 0
            ? `
          <div class="fc-banner fc-banner-warning">
            <div class="fc-banner-title">${escapeHtml(t(this.locale, "switch_blockers_title"))}</div>
            <div class="fc-banner-body">${s.blockers.map((b) => escapeHtml(b)).join("<br/>")}</div>
          </div>
        `
            : ""
        }

        <ol class="fc-steps-list">
          ${s.steps.map((step) => `<li>${escapeHtml(step.replace(/^\d+\.\s*/, ""))}</li>`).join("")}
        </ol>
      </section>

      <div class="fc-grid-2">
        <section class="fc-card">
          <div class="fc-card-header">
            <h3 class="fc-card-title">${escapeHtml(t(this.locale, "tier1_title"))}</h3>
            <span class="fc-badge fc-badge-success">${escapeHtml(t(this.locale, "tier1_badge"))}</span>
          </div>
          <p class="fc-card-desc">${escapeHtml(t(this.locale, "tier1_desc"))}</p>
        </section>

        <section class="fc-card">
          <div class="fc-card-header">
            <h3 class="fc-card-title">${escapeHtml(t(this.locale, "tier2_title"))}</h3>
            <span class="fc-badge fc-badge-info">${escapeHtml(t(this.locale, "tier2_badge"))}</span>
          </div>
          <p class="fc-card-desc">${escapeHtml(t(this.locale, "tier2_desc"))}</p>
        </section>
      </div>

      <section class="fc-card">
        <div class="fc-card-header">
          <div>
            <h3 class="fc-card-title">${escapeHtml(t(this.locale, "tier3_title"))}</h3>
            <p class="fc-card-desc">${escapeHtml(t(this.locale, "tier3_desc"))}</p>
          </div>
          <span class="fc-badge ${this.view.policy.switchTier3ExperimentalEnabled ? "fc-badge-warning" : "fc-badge-neutral"}">
            ${escapeHtml(
              this.view.policy.switchTier3ExperimentalEnabled
                ? t(this.locale, "tier3_unlocked")
                : t(this.locale, "tier3_locked"),
            )}
          </span>
        </div>

        <div class="fc-switch-row">
          <div class="fc-switch-info">
            <span class="fc-switch-label">${escapeHtml(t(this.locale, "tier3_sw_title"))}</span>
            <span class="fc-switch-hint">${escapeHtml(t(this.locale, "tier3_sw_hint"))}</span>
          </div>
          <button
            type="button"
            role="switch"
            class="fc-toggle"
            aria-checked="${this.view.policy.switchTier3ExperimentalEnabled ? "true" : "false"}"
            aria-label="${escapeHtml(t(this.locale, "tier3_sw_title"))}"
            data-action="toggle-policy"
            data-policy-key="switchTier3ExperimentalEnabled"
          ></button>
        </div>
      </section>
    `;
  }

  private renderTabPrivacy(): string {
    const hub = this.view.hub;
    const audit = this.view.auditSummary;
    const dryRun = this.view.dryRunPreview;

    return `
      <section class="fc-card">
        <div class="fc-card-header">
          <div>
            <h3 class="fc-card-title">${escapeHtml(t(this.locale, "privacy_card_title"))}</h3>
            <p class="fc-card-desc">${escapeHtml(t(this.locale, "privacy_card_desc"))}</p>
          </div>
          <span class="fc-badge ${audit.zeroPiiVerified ? "fc-badge-success" : "fc-badge-danger"}">
            ${escapeHtml(
              audit.zeroPiiVerified
                ? t(this.locale, "privacy_zero_pii_ok")
                : t(this.locale, "privacy_zero_pii_fail"),
            )}
          </span>
        </div>

        <div class="fc-grid-2">
          <div class="fc-metric-row">
            <div class="fc-metric-top">
              <span>${escapeHtml(t(this.locale, "privacy_sync_mode_label"))}</span>
              <span>${escapeHtml(
                hub.enrolled
                  ? t(this.locale, "privacy_sync_mode_cloud")
                  : t(this.locale, "privacy_sync_mode_local"),
              )}</span>
            </div>
            <div class="fc-metric-bottom">
              <span>${escapeHtml(t(this.locale, "privacy_hub_origin_label"))} <code>${escapeHtml(hub.endpointOrigin ?? t(this.locale, "privacy_hub_none"))}</code></span>
              <span>${escapeHtml(t(this.locale, "privacy_family_label"))} <code>${escapeHtml(hub.familyIdMasked ?? t(this.locale, "privacy_not_enrolled"))}</code></span>
            </div>
          </div>

          <div class="fc-metric-row">
            <div class="fc-metric-top">
              <span>${escapeHtml(t(this.locale, "privacy_identity_label"))}</span>
              <span><code>${escapeHtml(hub.privacyMode)}</code></span>
            </div>
            <div class="fc-metric-bottom">
              <span>${escapeHtml(t(this.locale, "privacy_blind_id_label"))} <code>${escapeHtml(hub.accountBlindShort ?? t(this.locale, "privacy_local_only_val"))}</code></span>
              <span>${escapeHtml(t(this.locale, "privacy_device_label"))} <code>${escapeHtml(hub.deviceIdMasked)}</code></span>
            </div>
          </div>
        </div>
      </section>

      <section class="fc-card">
        <div class="fc-card-header">
          <div>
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
            <div style="display:flex;gap:6px;">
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

          <div class="fc-field fc-field-full" style="flex-direction:row;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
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
              ${escapeHtml(t(this.locale, "btn_enroll_submit"))}
            </button>
          </div>
        </form>

        ${
          dryRun
            ? `
          <div style="display:flex;flex-direction:column;gap:5px;">
            <div class="fc-metric-top">
              <span>${escapeHtml(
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
        <div class="fc-card-header">
          <div>
            <h3 class="fc-card-title">${escapeHtml(t(this.locale, "audit_card_title"))}</h3>
            <p class="fc-card-desc">${escapeHtml(t(this.locale, "audit_card_desc", { bytes: audit.totalBytes }))}</p>
          </div>
          <button
            type="button"
            class="fc-btn fc-btn-sm"
            data-action="refresh-audit"
            ${this.busyAction === "ui_audit_log" ? "disabled" : ""}
          >
            ${escapeHtml(t(this.locale, "btn_reload_audit"))}
          </button>
        </div>

        ${
          audit.recentEntries.length === 0
            ? `<div class="fc-metric-row"><span style="color:var(--fc-text-secondary);">${escapeHtml(t(this.locale, "audit_empty_hint"))}</span></div>`
            : `<div style="display:flex;flex-direction:column;gap:6px;">
                ${audit.recentEntries
                  .map((entry) => {
                    const tsIso = new Date(entry.timestampMs).toISOString();
                    return `
                      <details class="fc-audit-item">
                        <summary class="fc-audit-summary">
                          <span><code>${escapeHtml(entry.method)} ${escapeHtml(entry.endpointPath)}</code> · ${entry.byteLength} B</span>
                          <span class="fc-badge ${entry.dryRun ? "fc-badge-info" : "fc-badge-success"}">
                            ${entry.dryRun ? escapeHtml(t(this.locale, "audit_tag_dry_run")) : `HTTP ${entry.statusCode ?? "ERR"}`} · ${escapeHtml(tsIso.slice(11, 19))}Z
                          </span>
                        </summary>
                        <pre class="fc-code-box" style="margin-top:6px;">${escapeHtml(JSON.stringify(entry.payload, null, 2))}</pre>
                      </details>
                    `;
                  })
                  .join("")}
              </div>`
        }
      </section>

      <section class="fc-card">
        <div class="fc-card-header">
          <div>
            <h3 class="fc-card-title">${escapeHtml(t(this.locale, "erase_card_title"))}</h3>
            <p class="fc-card-desc">${escapeHtml(t(this.locale, "erase_card_desc"))}</p>
          </div>
        </div>
        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;">
          ${
            !this.selfEraseArmed
              ? `<button type="button" class="fc-btn fc-btn-danger" data-action="arm-self-erase">${escapeHtml(t(this.locale, "btn_arm_erase"))}</button>`
              : `
                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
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
          <span style="font-size:11px;color:var(--fc-text-secondary);">${escapeHtml(t(this.locale, "erase_footer_hint"))}</span>
        </div>
      </section>
    `;
  }

  public render(preserveFormDrafts = true): void {
    const drafts = preserveFormDrafts ? this.captureFormDrafts() : null;

    const updatedIso = new Date(this.view.snapshot.updatedAtMs)
      .toISOString()
      .slice(11, 19);

    const toastHtml = this.statusToast
      ? `
        <div class="fc-banner fc-banner-${this.statusToast.kind}" role="status">
          <div class="fc-banner-title">
            <span>${escapeHtml(this.statusToast.text)}</span>
            <button type="button" class="fc-btn fc-btn-sm" data-action="dismiss-toast">${escapeHtml(t(this.locale, "btn_dismiss"))}</button>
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
      case "switch":
        bodyHtml = this.renderTabSwitch();
        break;
      case "privacy":
        bodyHtml = this.renderTabPrivacy();
        break;
    }

    this.rootEl.innerHTML = `
      <div class="fc-shell">
        <header class="fc-header">
          <div class="fc-brand">
            <span class="fc-brand-icon" aria-hidden="true">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
                <path d="M9 12l2 2 4-4"/>
              </svg>
            </span>
            <div class="fc-brand-titles">
              <span class="fc-title">${escapeHtml(t(this.locale, "app_title"))}</span>
              <span class="fc-subtitle">
                <span>${escapeHtml(t(this.locale, "updated_prefix"))} ${escapeHtml(updatedIso)}Z</span>
                ${this.view.snapshot.lsVersion ? `<span>· LS v${escapeHtml(this.view.snapshot.lsVersion)}</span>` : ""}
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
            >
              ${escapeHtml(
                this.busyAction === "ui_refresh"
                  ? t(this.locale, "btn_refreshing")
                  : t(this.locale, "btn_refresh"),
              )}
            </button>
          </div>
        </header>

        <nav class="fc-tabs" role="tablist" aria-label="Family Control Sections">
          <button
            type="button"
            role="tab"
            class="fc-tab-btn"
            aria-selected="${this.activeTab === "quota" ? "true" : "false"}"
            data-action="switch-tab"
            data-tab="quota"
          >
            <span class="fc-tab-label-long">${escapeHtml(t(this.locale, "tab_quota_long"))}</span>
            <span class="fc-tab-label-short">${escapeHtml(t(this.locale, "tab_quota_short"))}</span>
          </button>
          <button
            type="button"
            role="tab"
            class="fc-tab-btn"
            aria-selected="${this.activeTab === "guardrails" ? "true" : "false"}"
            data-action="switch-tab"
            data-tab="guardrails"
          >
            <span class="fc-tab-label-long">${escapeHtml(t(this.locale, "tab_guardrails_long"))}</span>
            <span class="fc-tab-label-short">${escapeHtml(t(this.locale, "tab_guardrails_short"))}</span>
          </button>
          <button
            type="button"
            role="tab"
            class="fc-tab-btn"
            aria-selected="${this.activeTab === "switch" ? "true" : "false"}"
            data-action="switch-tab"
            data-tab="switch"
          >
            <span class="fc-tab-label-long">${escapeHtml(t(this.locale, "tab_switch_long"))}</span>
            <span class="fc-tab-label-short">${escapeHtml(t(this.locale, "tab_switch_short"))}</span>
          </button>
          <button
            type="button"
            role="tab"
            class="fc-tab-btn"
            aria-selected="${this.activeTab === "privacy" ? "true" : "false"}"
            data-action="switch-tab"
            data-tab="privacy"
          >
            <span class="fc-tab-label-long">${escapeHtml(t(this.locale, "tab_privacy_long"))}</span>
            <span class="fc-tab-label-short">${escapeHtml(t(this.locale, "tab_privacy_short"))}</span>
          </button>
        </nav>

        ${toastHtml}

        <main style="display:flex;flex-direction:column;gap:10px;">
          ${bodyHtml}
        </main>
      </div>
    `;

    if (drafts) {
      this.restoreFormDrafts(drafts);
    }
  }
}

function boot(): void {
  const root = document.getElementById("app");
  if (!root) {
    return;
  }
  const controller = new FamilyControlUiController(root);
  void controller.init();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", boot, { once: true });
} else {
  boot();
}
