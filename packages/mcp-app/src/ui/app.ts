import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from "@modelcontextprotocol/ext-apps";

type HostCapabilities = ReturnType<App["getHostCapabilities"]>;
import type {
  LocalQuotaBucketState,
  OutboundAuditEntry,
  PanelTabId,
  UiAppViewState,
  UiBudgetFloorBarView,
  UiWeeklyPaceView,
} from "../types.ts";
import { APP_CSS } from "./styles.ts";

// ============================================================================
// Safe HTML Escaping & Formatting Helpers (Zero innerHTML XSS)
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

function formatCountdownLive(
  resetAtMs: number | null,
  nowMs: number = Date.now(),
): string {
  if (resetAtMs === null || !Number.isFinite(resetAtMs)) {
    return "Untouched (full)";
  }
  const diffMs = resetAtMs - nowMs;
  if (diffMs <= 0) {
    return "Window elapsed · awaiting RPC";
  }
  const totalSec = Math.floor(diffMs / 1000);
  const days = Math.floor(totalSec / 86_400);
  const hours = Math.floor((totalSec % 86_400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (days > 0) {
    return `${days}d ${hours}h ${mins}m`;
  }
  if (hours > 0) {
    return `${hours}h ${String(mins).padStart(2, "0")}m ${String(secs).padStart(2, "0")}s`;
  }
  return `${mins}m ${String(secs).padStart(2, "0")}s`;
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

function createInitialOfflineViewState(): UiAppViewState {
  const nowMs = Date.now();
  const fiveHours = nowMs + 5 * 3_600_000;
  const fiveDays = nowMs + 5 * 86_400_000;
  return {
    serverTimeMs: nowMs,
    activeTab: "quota",
    snapshot: {
      schemaVersion: 2,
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
    memberBars: [],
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
      steps: [
        "1. Verify all active conversations have finished streaming.",
        "2. Sign Out via official Antigravity account menu, then Sign In to target Google account.",
      ],
    },
    auditSummary: {
      entryCount: 0,
      totalBytes: 0,
      zeroPiiVerified: true,
      recentEntries: [],
    },
    dryRunPreview: null,
    tokenSaverDirective:
      "[Family Quota Token-Saver Mode] Prefer surgical line-range reads, batch tool calls, and concise output to conserve shared family pool budget.",
  };
}

// ============================================================================
// Dual Concentric SVG Ring Builder (`5h` Outer Ring + `7d` Inner Ring)
// ============================================================================

function renderDualQuotaRingSvg(
  fiveHourPct: number,
  weeklyPct: number,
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

  return `
    <div class="fc-ring-svg-wrap" role="img" aria-label="5h ${clamp5h.toFixed(0)}% remaining, 7d ${clamp7d.toFixed(0)}% remaining">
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
  private view: UiAppViewState = createInitialOfflineViewState();
  private activeTab: PanelTabId = "quota";
  private connected = false;
  private hostCaps: HostCapabilities;
  private busyAction: string | null = null;
  private statusToast: { kind: "info" | "success" | "warning" | "danger"; text: string } | null = null;
  private pillAttached = false;
  private selfEraseArmed = false;
  private showPasskeyPlain = false;
  private receivedInitialResult = false;

  constructor(rootEl: HTMLElement) {
    this.rootEl = rootEl;
    this.app = new App(
      {
        name: "Family Quota & Guardrail Control",
        version: "0.1.0",
      },
      {},
      { autoResize: true },
    );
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
        this.setToast("warning", `Operation cancelled: ${params.reason}`);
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
    if (typeof window !== "undefined" && window.parent && window.parent !== window) {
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
      const timerNodes = this.rootEl.querySelectorAll<HTMLElement>("[data-reset-ms]");
      timerNodes.forEach((node) => {
        const raw = node.getAttribute("data-reset-ms");
        const ms = raw && raw.length > 0 ? Number(raw) : Number.NaN;
        node.textContent = Number.isFinite(ms)
          ? formatCountdownLive(ms, nowMs)
          : "Untouched (full)";
      });
    }, 1000);
  }

  private ingestServerState(payload: Record<string, unknown>): void {
    const candidateState =
      payload.snapshot && payload.policy && payload.hub
        ? (payload as unknown as UiAppViewState)
        : payload.state && typeof payload.state === "object"
          ? (payload.state as UiAppViewState)
          : null;

    if (candidateState) {
      const prevDryRun = this.view.dryRunPreview;
      this.view = {
        ...candidateState,
        dryRunPreview: candidateState.dryRunPreview ?? prevDryRun ?? null,
      };
      if (
        !this.receivedInitialResult &&
        candidateState.activeTab &&
        candidateState.activeTab !== this.activeTab
      ) {
        this.activeTab = candidateState.activeTab;
      }
    }
    this.render();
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
        this.setToast(
          "warning",
          "Standalone preview active — open inside Antigravity to execute live MCP server tools.",
        );
        this.render();
      }
      return null;
    }

    this.busyAction = toolName;
    this.render();
    try {
      const res = await this.app.callServerTool({
        name: toolName,
        arguments: args,
      });
      this.busyAction = null;
      if (res.isError) {
        const errMsg =
          (res.structuredContent?.message as string | undefined) ??
          "Server tool returned an error.";
        this.setToast("danger", errMsg);
        this.render();
        return null;
      }
      const structured = (res.structuredContent ?? {}) as Record<string, unknown>;
      this.ingestServerState(structured);
      return structured;
    } catch (err) {
      this.busyAction = null;
      const msg = err instanceof Error ? err.message : String(err);
      if (!silent) {
        this.setToast("danger", `Tool call failed: ${msg}`);
      }
      this.render();
      return null;
    }
  }

  private async handleInjectTokenSaverPill(clear = false): Promise<void> {
    if (!this.connected || !this.hostCaps?.updateModelContext) {
      this.setToast(
        "info",
        "Context pills require an active conversation (unavailable in Global Sidebar Cabin).",
      );
      this.render();
      return;
    }

    this.busyAction = "context_pill";
    this.render();
    try {
      if (clear) {
        await this.app.updateModelContext({ content: [] });
        this.pillAttached = false;
        this.setToast("info", "Cleared Token-Saving Context Pill from next message.");
      } else {
        await this.app.updateModelContext({
          content: [
            {
              type: "text",
              text: this.view.tokenSaverDirective,
              _meta: {
                "com.google.antigravity/ui": {
                  label: "Family Quota: Token-Saver Mode",
                },
              },
            },
          ],
        });
        this.pillAttached = true;
        this.setToast(
          "success",
          "Attached Token-Saving Context Pill to your next conversation message.",
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.setToast("danger", `Unable to update model context: ${msg}`);
    } finally {
      this.busyAction = null;
      this.render();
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

      if (action === "switch-tab") {
        const tab = target.getAttribute("data-tab") as PanelTabId | null;
        if (tab) {
          this.activeTab = tab;
          this.selfEraseArmed = false;
          this.render();
        }
        return;
      }

      if (action === "dismiss-toast") {
        this.statusToast = null;
        this.render();
        return;
      }

      if (action === "refresh") {
        void this.callUiTool("ui_refresh", { tab: this.activeTab }).then(
          (res) => {
            if (res) {
              this.setToast("success", "Quota & guardrail snapshot refreshed.");
              this.render();
            }
          },
        );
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
          tab: this.activeTab,
        }).then((res) => {
          if (res) {
            this.setToast("success", `Updated guardrail setting (${key}).`);
            this.render();
          }
        });
        return;
      }

      if (action === "run-switch-check") {
        void this.callUiTool("ui_switch_check", {}).then((res) => {
          if (res) {
            this.setToast("info", "Completed live Windows switch safety check.");
            this.render();
          }
        });
        return;
      }

      if (action === "toggle-passkey-vis") {
        this.showPasskeyPlain = !this.showPasskeyPlain;
        const input = this.rootEl.querySelector<HTMLInputElement>(
          "#fc-enroll-passkey",
        );
        if (input) {
          input.type = this.showPasskeyPlain ? "text" : "password";
          target.textContent = this.showPasskeyPlain ? "Hide" : "Show";
        }
        return;
      }

      if (action === "dry-run-pulse") {
        void this.callUiTool("ui_dry_run_pulse", {}).then((res) => {
          if (res?.dryRunPreview) {
            this.view = {
              ...this.view,
              dryRunPreview: res.dryRunPreview as UiAppViewState["dryRunPreview"],
            };
            this.setToast(
              "success",
              "Generated verified Dry-Run pulse envelope (0 network bytes transmitted).",
            );
            this.render();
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
            this.setToast("info", "Reloaded local outbound-audit.jsonl entries.");
            this.render();
          }
        });
        return;
      }

      if (action === "arm-self-erase") {
        this.selfEraseArmed = !this.selfEraseArmed;
        this.render();
        return;
      }

      if (action === "confirm-self-erase") {
        this.selfEraseArmed = false;
        void this.callUiTool("ui_self_erase", { confirmErase: true }).then(
          (res) => {
            if (res) {
              this.setToast(
                "success",
                "Cryptographic Self-Erase complete: local Win32 CredMan/DPAPI keys destroyed & returned to Air-Gapped Local Mode.",
              );
              this.render();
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
          tab: "guardrails",
        }).then((res) => {
          if (res) {
            this.setToast(
              "success",
              `Updated PreToolUse auto-downgrade target model to ${modelVal}.`,
            );
            this.render();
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
        const bucketId =
          (form.querySelector<HTMLSelectElement>("#fc-grant-bucket")?.value ??
            "3p-5h").trim();
        const extraPpm = Number(
          form.querySelector<HTMLSelectElement>("#fc-grant-ppm")?.value ??
            "150000",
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
            this.render();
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
            this.setToast(
              "success",
              "Enrolled with Cloudflare E2EE Hub. Subkeys sealed in Win32 CredMan/DPAPI.",
            );
            this.render();
          }
        });
      }
    });
  }

  // ==========================================================================
  // Section Renderers
  // ==========================================================================

  private renderModeBadge(): string {
    const mode = this.view.snapshot.mode;
    if (mode === "personal_bypass") {
      return `<span class="fc-badge fc-badge-info"><span class="fc-dot"></span>Personal Bypass · 0-Byte Air-Gap</span>`;
    }
    if (mode === "restricted_family") {
      return `<span class="fc-badge fc-badge-danger"><span class="fc-dot"></span>Restricted 0-Quota Account</span>`;
    }
    if (this.view.hub.enrolled) {
      return `<span class="fc-badge fc-badge-success"><span class="fc-dot"></span>E2EE Family Hub Synced</span>`;
    }
    return `<span class="fc-badge fc-badge-neutral"><span class="fc-dot"></span>Air-Gapped Local Mode</span>`;
  }

  private renderPeerLeaseAlertBanner(): string {
    const leases = this.view.activePeerLeases;
    if (leases.length === 0) {
      return "";
    }
    const items = leases
      .map((l) => {
        const burnPctMin = (l.estBurnPpmPerMin / 10_000).toFixed(2);
        const expText = formatCountdownLive(l.expiresAtMs);
        const kindLabel =
          l.workloadKind === "heavy_swarm" ? "/swarm fan-out" : "/goal loop";
        return `<strong>${escapeHtml(l.bucketId)}</strong> (${escapeHtml(kindLabel)} · ~${burnPctMin}%/min · lease expires in <span data-reset-ms="${l.expiresAtMs}">${escapeHtml(expText)}</span>)`;
      })
      .join(" · ");

    return `
      <div class="fc-banner fc-banner-warning" role="alert">
        <div class="fc-banner-title">
          <span>Active Family Shared Pool Lease Detected (${leases.length})</span>
          <span class="fc-badge fc-badge-warning">Anti-Collision Advisory</span>
        </div>
        <div class="fc-banner-body">
          Another family device is running a high-load workload on ${items}. Avoid launching concurrent multi-agent <code>/swarm</code> runs on the same pool to prevent 429 rate-limiting.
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
    const pct5h = params.fiveHour
      ? Number((params.fiveHour.remainingPpm / 10_000).toFixed(1))
      : 100;
    const pct7d = params.weekly
      ? Number((params.weekly.remainingPpm / 10_000).toFixed(1))
      : 100;

    const paceBadgeClass =
      params.pace?.badge === "Overburn"
        ? "fc-badge-danger"
        : params.pace?.badge === "Ahead"
          ? "fc-badge-success"
          : "fc-badge-info";
    const paceLabel = params.pace?.badge ?? "Ahead";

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
          <span class="fc-badge ${paceBadgeClass}" title="7-Day Weekly Pace Autopilot">
            7d Pace: ${escapeHtml(paceLabel)}
          </span>
        </div>

        <div class="fc-ring-layout">
          ${renderDualQuotaRingSvg(pct5h, pct7d)}
          <div class="fc-ring-metrics">
            <div class="fc-metric-row">
              <div class="fc-metric-top">
                <span>5h Window (${escapeHtml(params.fiveHour?.bucketId ?? "5h")})</span>
                <span>${pct5h.toFixed(1)}% left</span>
              </div>
              <div class="fc-metric-bottom">
                <span>${params.fiveHour?.likelyReset ? "Likely Reset" : "Resets in"}</span>
                <span data-reset-ms="${reset5hMs ?? ""}">${escapeHtml(formatCountdownLive(reset5hMs))}</span>
              </div>
            </div>

            <div class="fc-metric-row">
              <div class="fc-metric-top">
                <span>7d Window (${escapeHtml(params.weekly?.bucketId ?? "7d")})</span>
                <span>${pct7d.toFixed(1)}% left</span>
              </div>
              <div class="fc-metric-bottom">
                <span>Allowance: ${params.pace ? `${params.pace.dailyBudgetPct.toFixed(1)}%/day` : "14.3%/day"}</span>
                <span data-reset-ms="${reset7dMs ?? ""}">${escapeHtml(formatCountdownLive(reset7dMs))}</span>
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
          <span>6-Choose-N Member Sub-Budget</span>
          ${
            bar.elasticFrozen
              ? `<span class="fc-badge fc-badge-warning">Elastic Frozen (&lt;20% Pool)</span>`
              : `<span class="fc-badge fc-badge-neutral">Ceiling ${bar.effectiveCeilingPct.toFixed(0)}%</span>`
          }
        </div>
        <div class="fc-bar-track" title="Guaranteed Floor: ${bar.allocatedPct}% | Elastic Burst Ceiling: ${bar.burstMaxPct}%">
          ${
            !bar.elasticFrozen && elasticWidth > 0
              ? `<div class="fc-bar-elastic-zone" style="left:${floorLeft}%;width:${elasticWidth}%;"></div>`
              : ""
          }
          <div class="fc-bar-floor-marker" style="left:${floorLeft}%;"></div>
          <div class="fc-bar-fill" style="width:${fillWidth}%;background:${fillColor};"></div>
        </div>
        <div class="fc-bar-legend">
          <span>My Used: <strong>${bar.myUsedOfPoolPct.toFixed(1)}%</strong> (${bar.utilizationOfCeilingPct.toFixed(0)}% of my cap)</span>
          <span>Floor ${bar.allocatedPct.toFixed(0)}% · Burst ${bar.burstMaxPct.toFixed(0)}%${bar.approvedExtraPct > 0 ? ` (+${bar.approvedExtraPct.toFixed(0)}% grant)` : ""}</span>
        </div>
      </div>
    `;
  }

  private renderTabQuota(): string {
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
      ? "Attach surgical token-saving guidance pill to your next chat turn"
      : "Unavailable in Global Sidebar Cabin (open panel inside an active conversation or right side pane to attach a context pill)";

    const extraBucketsHtml =
      extraBuckets.length > 0
        ? `
        <section class="fc-card">
          <div class="fc-card-header">
            <h3 class="fc-card-title">Additional Model Buckets (${extraBuckets.length})</h3>
          </div>
          <div class="fc-grid-2">
            ${extraBuckets
              .map((b) => {
                const pct = (b.remainingPpm / 10_000).toFixed(1);
                return `
                  <div class="fc-metric-row">
                    <div class="fc-metric-top">
                      <span>${escapeHtml(b.displayName)} (<code>${escapeHtml(b.bucketId)}</code>)</span>
                      <span>${pct}% left</span>
                    </div>
                    <div class="fc-metric-bottom">
                      <span>Window: ${escapeHtml(b.window)}</span>
                      <span data-reset-ms="${b.resetAtMs ?? ""}">${escapeHtml(formatCountdownLive(b.resetAtMs))}</span>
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
          poolTitle: "Gemini Pool (5h & 7d)",
          poolDesc: "Gemini 2.5 Pro & Flash family buckets",
          fiveHour: gemini5h,
          weekly: gemini7d,
          pace: geminiPace,
          floorBar: geminiBar,
        })}
        ${this.renderPoolRingCard({
          poolTitle: "Claude & 3P Pool (5h & 7d)",
          poolDesc: "Claude Sonnet / Opus & third-party model buckets",
          fiveHour: claude5h,
          weekly: claude7d,
          pace: claudePace,
          floorBar: claudeBar,
        })}
      </div>

      ${extraBucketsHtml}

      <section class="fc-card">
        <div class="fc-card-header">
          <div>
            <h3 class="fc-card-title">7-Day Weekly Pace Autopilot &amp; Token-Saver Context Pill</h3>
            <p class="fc-card-desc">
              Attach a zero-pollution token-saving steering pill to your next user turn when shared family pools tighten.
            </p>
          </div>
          ${
            canAttachContextPill
              ? `<span class="fc-badge fc-badge-success">Conversation Surface Active</span>`
              : `<span class="fc-badge fc-badge-neutral">Global / Non-Chat Surface</span>`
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
              return `
                <div class="fc-metric-row">
                  <div class="fc-metric-top">
                    <span>${escapeHtml(p.displayName)}</span>
                    <span class="fc-badge ${badgeCls}">${escapeHtml(p.badge)}</span>
                  </div>
                  <div class="fc-metric-bottom">
                    <span>Used ${p.usedPct.toFixed(1)}% vs ${p.elapsedPct.toFixed(1)}% week elapsed (${deltaSign}${p.paceDeltaPct.toFixed(1)}%)</span>
                    <span>${p.projectedDaysLeft !== null ? `Proj. ${p.projectedDaysLeft.toFixed(1)}d` : "Steady"}</span>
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
              ${this.pillAttached ? "Update Token-Saving Context Pill" : "Inject Token-Saving Context Pill"}
            </button>
            ${
              canAttachContextPill && this.pillAttached
                ? `<button type="button" class="fc-btn fc-btn-sm" data-action="clear-pill">Clear Pill</button>`
                : ""
            }
          </div>
          <span style="font-size:11px;color:var(--fc-text-secondary);">
            ${
              canAttachContextPill
                ? "Attaches cleanly as a labeled pill on your next prompt."
                : "Disabled cleanly in Global View (no active conversation context)."
            }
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

    return `
      <section class="fc-card">
        <div class="fc-card-header">
          <div>
            <h3 class="fc-card-title">0-Token Lifecycle Guardrails &amp; Paid AI Credits Lock</h3>
            <p class="fc-card-desc">
              Enforced synchronously in <code>&lt;20ms</code> at turn start (<code>invocationNum === 0</code>) without interrupting mid-turn file edits.
            </p>
          </div>
          <span class="fc-badge ${p.zeroCreditBurnEnabled ? "fc-badge-success" : "fc-badge-warning"}">
            ${p.zeroCreditBurnEnabled ? "AI Credits Protected" : "Credits Lock Off"}
          </span>
        </div>

        ${
          credits
            ? `
          <div class="fc-metric-row">
            <div class="fc-metric-top">
              <span>Detected Account Tier: ${escapeHtml(credits.userTierName ?? credits.userTierId ?? "Standard")}</span>
              <span>Prompt Credits: ${credits.availablePromptCredits ?? "N/A"} · Flow Credits: ${credits.availableFlowCredits ?? "N/A"}</span>
            </div>
          </div>
        `
            : ""
        }

        <div class="fc-switch-row">
          <div class="fc-switch-info">
            <span class="fc-switch-label">Zero-Credit-Burn (Protect Paid Prompt / Flow Credits)</span>
            <span class="fc-switch-hint">
              Automatically triggers a 0-Token circuit-breaker when free model pool drops to &le; 1%, preventing silent fallback charges against paid AI Credits.
            </span>
          </div>
          <button
            type="button"
            role="switch"
            class="fc-toggle"
            aria-checked="${p.zeroCreditBurnEnabled ? "true" : "false"}"
            aria-label="Toggle Zero-Credit-Burn"
            data-action="toggle-policy"
            data-policy-key="zeroCreditBurnEnabled"
          ></button>
        </div>

        <div class="fc-switch-row">
          <div class="fc-switch-info">
            <span class="fc-switch-label"><code>/goal</code> &amp; <code>/swarm</code> &lt;20% Low-Quota Preflight Block</span>
            <span class="fc-switch-hint">
              Blocks launching new heavy autonomous loops when remaining 5h pool is below ${(p.swarmPreflightMinRemainingPpm > 0 ? p.swarmPreflightMinRemainingPpm / 10_000 : 20).toFixed(0)}%, preventing mid-run 429 stalls.
            </span>
          </div>
          <button
            type="button"
            role="switch"
            class="fc-toggle"
            aria-checked="${p.longTaskGuardEnabled ? "true" : "false"}"
            aria-label="Toggle Long Task Preflight Guard"
            data-action="toggle-policy"
            data-policy-key="longTaskGuardEnabled"
          ></button>
        </div>

        <div class="fc-switch-row">
          <div class="fc-switch-info">
            <span class="fc-switch-label">Automatic <code>PreToolUse</code> Subagent / Swarm Model Downgrade</span>
            <span class="fc-switch-hint">
              Uses native <code>overwrite.model</code> when shared budget enters the economy band (&le; ${(p.economyAutoActivateBelowPpm / 10_000).toFixed(0)}% left).
            </span>
          </div>
          <button
            type="button"
            role="switch"
            class="fc-toggle"
            aria-checked="${p.autoDowngradeSwarmModel ? "true" : "false"}"
            aria-label="Toggle Auto Downgrade Swarm Model"
            data-action="toggle-policy"
            data-policy-key="autoDowngradeSwarmModel"
          ></button>
        </div>

        <div class="fc-field">
          <label class="fc-label" for="fc-fallback-model-select">Economy Fallback Target Model (<code>PreToolUse</code> <code>overwrite</code>)</label>
          <select id="fc-fallback-model-select" class="fc-select fc-mono">
            ${modelChoices
              .map(
                (m) =>
                  `<option value="${escapeHtml(m)}" ${m === p.fallbackModel ? "selected" : ""}>${escapeHtml(m)}</option>`,
              )
              .join("")}
          </select>
        </div>
      </section>

      <section class="fc-card">
        <div class="fc-card-header">
          <div>
            <h3 class="fc-card-title">1-Click Temporary Quota Override Request</h3>
            <p class="fc-card-desc">
              Request an single-window burst boost from your family admin. Optional note is AES-256-GCM E2EE encrypted locally (<code>grant_note</code> AAD).
            </p>
          </div>
        </div>

        <form id="fc-grant-form" class="fc-form-grid">
          <div class="fc-field">
            <label class="fc-label" for="fc-grant-bucket">Target Quota Bucket</label>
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
            <label class="fc-label" for="fc-grant-ppm">Requested Extra Allowance</label>
            <select id="fc-grant-ppm" class="fc-select">
              <option value="100000">+10% Window Boost (100,000 PPM)</option>
              <option value="200000" selected>+20% Window Boost (200,000 PPM)</option>
              <option value="350000">+35% Sprint Boost (350,000 PPM)</option>
              <option value="500000">+50% Full Release Boost (500,000 PPM)</option>
            </select>
          </div>

          <div class="fc-field fc-field-full">
            <label class="fc-label" for="fc-grant-reason">Optional E2EE Note for Family Admin (Encrypted Before Egress)</label>
            <input
              id="fc-grant-reason"
              type="text"
              maxlength="240"
              class="fc-input"
              placeholder="e.g. Finishing milestone release test run before 18:00"
            />
          </div>

          <div class="fc-field fc-field-full" style="flex-direction:row;justify-content:flex-end;">
            <button
              type="submit"
              class="fc-btn fc-btn-primary"
              ${this.busyAction === "ui_request_grant" ? "disabled" : ""}
            >
              Request Temporary Quota Override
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
          ${ok ? "CLEAR" : "BUSY"}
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
            <h3 class="fc-card-title">Live Account Switch Pre-Flight Checklist</h3>
            <p class="fc-card-desc">
              Verifies top-level conversations, Swarm/Subagent child trees, presence locks, and <code>canRecordQuota</code> anti-Chimera guard.
            </p>
          </div>
          <div style="display:flex;align-items:center;gap:6px;">
            <span class="fc-badge ${s.safeToSwitch ? "fc-badge-success" : "fc-badge-warning"}">
              ${s.safeToSwitch ? "SAFE TO SWITCH" : `HOLD · TIER ${s.recommendedTier}`}
            </span>
            <button
              type="button"
              class="fc-btn fc-btn-sm"
              data-action="run-switch-check"
              ${this.busyAction === "ui_switch_check" ? "disabled" : ""}
            >
              Re-Check
            </button>
          </div>
        </div>

        <div class="fc-check-list">
          ${this.renderCheckRow(
            "Top Conversations Idle",
            topIdle,
            `RUN_STATE_RUNNING = ${s.activeLocalConversations}`,
          )}
          ${this.renderCheckRow(
            "Swarm / Subagent Children Idle",
            childrenIdle,
            `Active child workers = ${s.activeChildConversations}`,
          )}
          ${this.renderCheckRow(
            "Presence Locks Clear",
            locksClear,
            `Active presence/*.lock = ${s.activePresenceLocks}`,
          )}
          ${this.renderCheckRow(
            "Family Shared Lease Clear",
            leaseClear,
            `Peer /swarm leases = ${s.peerActiveLeases}`,
          )}
        </div>

        ${
          s.blockers.length > 0
            ? `
          <div class="fc-banner fc-banner-warning">
            <div class="fc-banner-title">Active Pre-Flight Blockers</div>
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
            <h3 class="fc-card-title">Tier 1 · Official Sign-Out / Sign-In</h3>
            <span class="fc-badge fc-badge-success">Recommended</span>
          </div>
          <p class="fc-card-desc">
            Zero file tampering. Once all 4 pre-flight indicators read <strong>CLEAR</strong>, sign out from Antigravity's official Account menu and sign in with your personal or secondary Google account. Non-family personal accounts enter <strong>0-second Personal Bypass</strong> (0 network packets, 0 quota attribution).
          </p>
        </section>

        <section class="fc-card">
          <div class="fc-card-header">
            <h3 class="fc-card-title">Tier 2 · Windows OS User / WSL2 Isolation</h3>
            <span class="fc-badge fc-badge-info">Concurrent Safe</span>
          </div>
          <p class="fc-card-desc">
            Need family and personal accounts running simultaneously? Use a second Windows 10/11 Local OS User Account (<code>Win + L</code> Fast User Switching) or an isolated WSL2 distro so each instance owns a physically separate <code>%APPDATA%</code>, <code>state.vscdb</code>, and Language Server daemon.
          </p>
        </section>
      </div>

      <section class="fc-card">
        <div class="fc-card-header">
          <div>
            <h3 class="fc-card-title">Tier 3 · Experimental Cold Vault Notice (Locked by Default)</h3>
            <p class="fc-card-desc">
              Hot-swapping <code>state.vscdb</code> or Chromium session cookies while <code>Antigravity.exe</code> or <code>language_server_windows_x64.exe</code> is alive corrupts SQLite WAL and causes Chimera cross-account quota misattribution. Cold offline archival requires <code>tasklist === 0</code>.
            </p>
          </div>
          <span class="fc-badge ${this.view.policy.switchTier3ExperimentalEnabled ? "fc-badge-warning" : "fc-badge-neutral"}">
            ${this.view.policy.switchTier3ExperimentalEnabled ? "Unlocked" : "Locked"}
          </span>
        </div>

        <div class="fc-switch-row">
          <div class="fc-switch-info">
            <span class="fc-switch-label">Enable Tier 3 Cold-Only Process-Drained Vault Check</span>
            <span class="fc-switch-hint">Keep OFF for daily usage. Even when unlocked, any live Antigravity process strictly aborts cold vault operations.</span>
          </div>
          <button
            type="button"
            role="switch"
            class="fc-toggle"
            aria-checked="${this.view.policy.switchTier3ExperimentalEnabled ? "true" : "false"}"
            aria-label="Toggle Experimental Tier 3 Cold Vault"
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
            <h3 class="fc-card-title">Zero-Knowledge Sync Posture &amp; Win32 DPAPI Vault</h3>
            <p class="fc-card-desc">
              Prompts, code diffs, file paths, raw/masked emails, OAuth tokens, OS usernames, IPs, and raw session UUIDs are physically blocked by 12-category closed Zod schemas.
            </p>
          </div>
          <span class="fc-badge ${audit.zeroPiiVerified ? "fc-badge-success" : "fc-badge-danger"}">
            ${audit.zeroPiiVerified ? "12/12 Zero-PII Verified" : "Audit Alert"}
          </span>
        </div>

        <div class="fc-grid-2">
          <div class="fc-metric-row">
            <div class="fc-metric-top">
              <span>Current Sync Mode</span>
              <span>${hub.enrolled ? "Cloudflare E2EE Hub" : "Air-Gapped Local (0 Egress)"}</span>
            </div>
            <div class="fc-metric-bottom">
              <span>Hub Origin: <code>${escapeHtml(hub.endpointOrigin ?? "none (offline)")}</code></span>
              <span>Family: <code>${escapeHtml(hub.familyIdMasked ?? "not enrolled")}</code></span>
            </div>
          </div>

          <div class="fc-metric-row">
            <div class="fc-metric-top">
              <span>Blinded Identity &amp; Device</span>
              <span><code>${escapeHtml(hub.privacyMode)}</code></span>
            </div>
            <div class="fc-metric-bottom">
              <span>Blind ID: <code>${escapeHtml(hub.accountBlindShort ?? "local-only")}</code></span>
              <span>Device: <code>${escapeHtml(hub.deviceIdMasked)}</code></span>
            </div>
          </div>
        </div>
      </section>

      <section class="fc-card">
        <div class="fc-card-header">
          <div>
            <h3 class="fc-card-title">Cloudflare E2EE Family Hub Enrollment Wizard</h3>
            <p class="fc-card-desc">
              <code>Family Passkey</code> derives <code>K_blind</code> / <code>K_e2ee</code> / <code>K_sess</code> locally via PBKDF2-HMAC-SHA256 (600,000 iter) and seals exclusively in Windows Credential Manager / CurrentUser DPAPI.
            </p>
          </div>
        </div>

        <form id="fc-enroll-form" class="fc-form-grid" autocomplete="off">
          <div class="fc-field">
            <label class="fc-label" for="fc-enroll-endpoint">Agent Sync HTTPS Endpoint</label>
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
            <label class="fc-label" for="fc-enroll-family">Family Group UUID</label>
            <input
              id="fc-enroll-family"
              type="text"
              required
              class="fc-input fc-mono"
              placeholder="00000000-0000-4000-8000-000000000000"
            />
          </div>

          <div class="fc-field">
            <label class="fc-label" for="fc-enroll-passkey">Family Passkey (DPAPI-Sealed · Never Transmitted)</label>
            <div style="display:flex;gap:6px;">
              <input
                id="fc-enroll-passkey"
                type="password"
                required
                minlength="12"
                class="fc-input fc-mono"
                placeholder="agy-fam-v1-..."
              />
              <button type="button" class="fc-btn fc-btn-sm" data-action="toggle-passkey-vis">Show</button>
            </div>
          </div>

          <div class="fc-field">
            <label class="fc-label" for="fc-enroll-code">15-Minute One-Time Enrollment Code</label>
            <input
              id="fc-enroll-code"
              type="text"
              required
              minlength="12"
              class="fc-input fc-mono"
              placeholder="One-time admin enrollment code"
            />
          </div>

          <div class="fc-field fc-field-full">
            <label class="fc-label" for="fc-enroll-label">Optional Friendly Device Label (AES-256-GCM Encrypted Locally)</label>
            <input
              id="fc-enroll-label"
              type="text"
              maxlength="64"
              class="fc-input"
              placeholder="e.g. Study Room Workstation"
            />
          </div>

          <div class="fc-field fc-field-full" style="flex-direction:row;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
            <button
              type="button"
              class="fc-btn"
              data-action="dry-run-pulse"
              ${this.busyAction === "ui_dry_run_pulse" ? "disabled" : ""}
            >
              Preview Dry-Run Pulse (0 Network Bytes)
            </button>
            <button
              type="submit"
              class="fc-btn fc-btn-primary"
              ${this.busyAction === "ui_enroll_hub" ? "disabled" : ""}
            >
              Seal DPAPI Vault &amp; Enroll Device
            </button>
          </div>
        </form>

        ${
          dryRun
            ? `
          <div style="display:flex;flex-direction:column;gap:5px;">
            <div class="fc-metric-top">
              <span>Dry-Run Envelope Preview (<code>POST ${escapeHtml(dryRun.endpointPath)}</code> · ${dryRun.byteLength} bytes · 0 bytes sent)</span>
              <span class="fc-badge fc-badge-info">Strict Schema Passed</span>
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
            <h3 class="fc-card-title">Live <code>outbound-audit.jsonl</code> Packet Inspector</h3>
            <p class="fc-card-desc">
              Every outbound or dry-run packet is logged to <code>%LOCALAPPDATA%\\agy-family-control\\audit\\outbound-audit.jsonl</code> (${audit.totalBytes} bytes total).
            </p>
          </div>
          <button
            type="button"
            class="fc-btn fc-btn-sm"
            data-action="refresh-audit"
            ${this.busyAction === "ui_audit_log" ? "disabled" : ""}
          >
            Reload Log
          </button>
        </div>

        ${
          audit.recentEntries.length === 0
            ? `<div class="fc-metric-row"><span style="color:var(--fc-text-secondary);">0 outbound packets recorded yet (100% Air-Gapped). Click "Preview Dry-Run Pulse" above to inspect an exact wire envelope.</span></div>`
            : `<div style="display:flex;flex-direction:column;gap:6px;">
                ${audit.recentEntries
                  .map((entry) => {
                    const tsIso = new Date(entry.timestampMs).toISOString();
                    return `
                      <details class="fc-audit-item">
                        <summary class="fc-audit-summary">
                          <span><code>${escapeHtml(entry.method)} ${escapeHtml(entry.endpointPath)}</code> · ${entry.byteLength} B</span>
                          <span class="fc-badge ${entry.dryRun ? "fc-badge-info" : "fc-badge-success"}">
                            ${entry.dryRun ? "DRY-RUN (0 NET)" : `HTTP ${entry.statusCode ?? "ERR"}`} · ${escapeHtml(tsIso.slice(11, 19))}Z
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
            <h3 class="fc-card-title">Cryptographic Self-Erase &amp; Leave Family</h3>
            <p class="fc-card-desc">
              Sends an Ed25519-signed <code>DELETE /api/v1/agent/self-erase</code> to purge remote device records and permanently destroys local Win32 CredMan / DPAPI keys (cryptographic erasure).
            </p>
          </div>
        </div>
        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;">
          ${
            !this.selfEraseArmed
              ? `<button type="button" class="fc-btn fc-btn-danger" data-action="arm-self-erase">Cryptographic Self-Erase &amp; Leave Family...</button>`
              : `
                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                  <button
                    type="button"
                    class="fc-btn fc-btn-danger"
                    data-action="confirm-self-erase"
                    ${this.busyAction === "ui_self_erase" ? "disabled" : ""}
                  >
                    Confirm Permanent Cryptographic Self-Erase
                  </button>
                  <button type="button" class="fc-btn fc-btn-sm" data-action="arm-self-erase">Cancel</button>
                </div>
              `
          }
          <span style="font-size:11px;color:var(--fc-text-secondary);">Returns plugin immediately to Air-Gapped Local Mode.</span>
        </div>
      </section>
    `;
  }

  public render(): void {
    const updatedIso = new Date(this.view.snapshot.updatedAtMs)
      .toISOString()
      .slice(11, 19);

    const toastHtml = this.statusToast
      ? `
        <div class="fc-banner fc-banner-${this.statusToast.kind}" role="status">
          <div class="fc-banner-title">
            <span>${escapeHtml(this.statusToast.text)}</span>
            <button type="button" class="fc-btn fc-btn-sm" data-action="dismiss-toast">Dismiss</button>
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
              <span class="fc-title">Family Quota &amp; Guardrail Control</span>
              <span class="fc-subtitle">
                <span>Updated ${escapeHtml(updatedIso)}Z</span>
                ${this.view.snapshot.lsVersion ? `<span>· LS v${escapeHtml(this.view.snapshot.lsVersion)}</span>` : ""}
              </span>
            </div>
          </div>

          <div class="fc-header-actions">
            ${this.renderModeBadge()}
            <button
              type="button"
              class="fc-btn fc-btn-sm"
              data-action="refresh"
              ${this.busyAction === "ui_refresh" ? "disabled" : ""}
              title="Refresh local quota &amp; lease telemetry"
            >
              ${this.busyAction === "ui_refresh" ? "Refreshing..." : "Refresh"}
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
            <span class="fc-tab-label-long">Live Quota &amp; Pace</span>
            <span class="fc-tab-label-short">Quota</span>
          </button>
          <button
            type="button"
            role="tab"
            class="fc-tab-btn"
            aria-selected="${this.activeTab === "guardrails" ? "true" : "false"}"
            data-action="switch-tab"
            data-tab="guardrails"
          >
            <span class="fc-tab-label-long">Guardrails &amp; Credits</span>
            <span class="fc-tab-label-short">Guards</span>
          </button>
          <button
            type="button"
            role="tab"
            class="fc-tab-btn"
            aria-selected="${this.activeTab === "switch" ? "true" : "false"}"
            data-action="switch-tab"
            data-tab="switch"
          >
            <span class="fc-tab-label-long">Account Switch (T1–T3)</span>
            <span class="fc-tab-label-short">Switch</span>
          </button>
          <button
            type="button"
            role="tab"
            class="fc-tab-btn"
            aria-selected="${this.activeTab === "privacy" ? "true" : "false"}"
            data-action="switch-tab"
            data-tab="privacy"
          >
            <span class="fc-tab-label-long">E2EE Sync &amp; Audit</span>
            <span class="fc-tab-label-short">Privacy</span>
          </button>
        </nav>

        ${toastHtml}

        <main style="display:flex;flex-direction:column;gap:10px;">
          ${bodyHtml}
        </main>
      </div>
    `;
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
