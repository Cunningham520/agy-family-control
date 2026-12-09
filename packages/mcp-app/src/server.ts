import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  registerAppResource,
  registerAppTool,
  RESOURCE_MIME_TYPE,
} from "@modelcontextprotocol/ext-apps/server";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import {
  BucketIdSchema,
  stripForbiddenKeysRecursive,
  UuidV4Schema,
} from "@agy-family-control/core";
import {
  buildUiAppViewState,
  createDefaultRuntimeAdapter,
  generateDryRunPreview,
  loadOrCreateLocalConfig,
  persistExtendedUiPrefs,
  readExtendedUiPrefs,
  readLocalAccountProfilesSafe,
  resolveEffectiveLocale,
  resolveRuntimeDirectories,
  setLocalAccountAliasSafe,
  verifyAuditEntriesZeroPii,
  type RuntimeAdapterOptions,
} from "./runtime-adapter.ts";
import {
  APP_RESOURCE_URI,
  MCP_PLUGIN_TOOL_PREFIX,
  type PanelTabId,
  type RuntimeAdapter,
  type UiAppViewState,
  type UiLocale,
} from "./types.ts";
import {
  formatBucketLabel,
  formatCountdownLocalized,
  formatExactResetLocalized,
  localizePaceBadge,
} from "./ui/i18n.ts";

export const MAX_APP_HTML_BYTES = 10 * 1024 * 1024; // 10 MiB Antigravity MCP App cap
export const AUDIT_PATH_DISPLAY_LABEL =
  "%LOCALAPPDATA%\\agy-family-control\\audit\\outbound-audit.jsonl";

export const MODEL_VISIBLE_TOOL_NAMES = [
  "panel",
  "quota_status",
  "switch_check",
  "privacy_audit",
] as const;

export const UI_ONLY_TOOL_NAMES = [
  "ui_get_state",
  "ui_refresh",
  "ui_set_policy",
  "ui_set_alias",
  "ui_enroll_hub",
  "ui_switch_check",
  "ui_request_grant",
  "ui_list_grants",
  "ui_vote_grant",
  "ui_chat_rooms",
  "ui_chat_create",
  "ui_chat_msgs",
  "ui_chat_send",
  "ui_web_handoff",
  "ui_local_stats",
  "ui_audit_log",
  "ui_dry_run_pulse",
  "ui_self_erase",
] as const;

const PanelTabSchema = z.enum([
  "quota",
  "guardrails",
  "chat",
  "switch",
  "privacy",
]);
const UiLocaleParamSchema = z.enum(["zh-CN", "en"]);

export interface CreateFamilyControlMcpServerOptions
  extends RuntimeAdapterOptions {
  runtime?: RuntimeAdapter;
  appHtmlPath?: string;
  pluginRootDir?: string;
  onPolicyUpdated?: () => void;
}

export function resolveAppHtmlPath(
  opts?: Pick<
    CreateFamilyControlMcpServerOptions,
    "appHtmlPath" | "pluginRootDir"
  >,
  env: NodeJS.ProcessEnv = process.env,
): string {
  const candidates: string[] = [];

  if (opts?.appHtmlPath) {
    candidates.push(path.resolve(opts.appHtmlPath));
  }
  if (env.AGY_FC_APP_HTML) {
    candidates.push(path.resolve(env.AGY_FC_APP_HTML));
  }
  if (opts?.pluginRootDir) {
    candidates.push(
      path.resolve(opts.pluginRootDir, "dist", "mcp-app", "app.html"),
    );
  }
  if (env.AGY_FC_PLUGIN_ROOT) {
    candidates.push(
      path.resolve(env.AGY_FC_PLUGIN_ROOT, "dist", "mcp-app", "app.html"),
    );
  }

  const selfDir = path.dirname(fileURLToPath(import.meta.url));
  candidates.push(
    path.resolve(selfDir, "app.html"),
    path.resolve(selfDir, "..", "..", "dist", "mcp-app", "app.html"),
    path.resolve(selfDir, "..", "..", "..", "dist", "mcp-app", "app.html"),
  );

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return candidates[0]!;
}

export function readValidatedAppHtml(htmlPath: string): string {
  if (!fs.existsSync(htmlPath)) {
    throw new Error(
      `MCP App UI bundle not found at "${path.basename(htmlPath)}". Run build.mjs first.`,
    );
  }
  const html = fs.readFileSync(htmlPath, "utf8");
  const byteLength = Buffer.byteLength(html, "utf8");
  if (byteLength === 0) {
    throw new Error("MCP App UI HTML document is empty");
  }
  if (byteLength >= MAX_APP_HTML_BYTES) {
    throw new Error(
      `MCP App UI HTML exceeds 10 MiB limit (${byteLength} bytes)`,
    );
  }
  return html;
}

function summarizeQuotaText(view: UiAppViewState): string {
  const locale = view.locale;
  const isZh = locale === "zh-CN";
  const lines: string[] = [];

  const modeLabel =
    view.snapshot.mode === "personal_bypass"
      ? isZh
        ? "私人号静默直通 (0 字节出境)"
        : "Personal Bypass (0-byte Air-Gap)"
      : view.hub.enrolled
        ? isZh
          ? "家庭端到端加密协同中心"
          : "Enrolled Family E2EE Hub"
        : isZh
          ? "纯本地离线模式"
          : "Air-Gapped Local Mode";

  if (isZh) {
    lines.push(
      `家庭配额与护栏控制 [${modeLabel}] | 防超额硬锁: ${view.policy.zeroCreditBurnEnabled ? "已开启" : "已关闭"}`,
    );
    for (const b of view.snapshot.buckets) {
      const pct = (b.remainingPpm / 10_000).toFixed(1);
      const usedPct = Math.max(0, 100 - b.remainingPpm / 10_000).toFixed(1);
      const label = formatBucketLabel(b.bucketId, locale);
      const timer = formatCountdownLocalized(
        b.resetAtMs,
        view.serverTimeMs,
        locale,
      );
      const exact = formatExactResetLocalized(
        b.resetAtMs,
        view.serverTimeMs,
        locale,
      );
      const resetNote = exact ? `${timer} / 精确重置 ${exact}` : timer;
      lines.push(`- ${label}: 剩余 ${pct}% / 已用 ${usedPct}% (${resetNote})`);
    }
    if (view.weeklyPace.length > 0) {
      const paceParts = view.weeklyPace.map(
        (p) =>
          `${formatBucketLabel(p.bucketId, locale, true)}: ${localizePaceBadge(p.badge, locale)} (日均可用 ${p.dailyBudgetPct.toFixed(1)}%/天)`,
      );
      lines.push(`7 天匀速领航: ${paceParts.join(" | ")}`);
    }
    if (view.activePeerLeases.length > 0) {
      lines.push(
        `家庭活跃高负载租约 (${view.activePeerLeases.length}): ${view.activePeerLeases
          .map((l) => `${formatBucketLabel(l.bucketId, locale, true)} [${l.workloadKind}]`)
          .join(", ")}`,
      );
    } else {
      lines.push("家庭活跃高负载租约: 0 (无 /swarm 或 /goal 并发撞车)");
    }
    return lines.join("\n");
  }

  lines.push(
    `Family Quota Control [${modeLabel}] | Zero-Credit-Burn: ${view.policy.zeroCreditBurnEnabled ? "ON" : "OFF"}`,
  );
  for (const b of view.snapshot.buckets) {
    const pct = (b.remainingPpm / 10_000).toFixed(1);
    const usedPct = Math.max(0, 100 - b.remainingPpm / 10_000).toFixed(1);
    const label = formatBucketLabel(b.bucketId, locale);
    const timer = formatCountdownLocalized(
      b.resetAtMs,
      view.serverTimeMs,
      locale,
    );
    const exact = formatExactResetLocalized(
      b.resetAtMs,
      view.serverTimeMs,
      locale,
    );
    const resetNote = exact ? `${timer} / resets at ${exact}` : timer;
    lines.push(`- ${label}: ${pct}% left / ${usedPct}% used (${resetNote})`);
  }
  if (view.weeklyPace.length > 0) {
    const paceParts = view.weeklyPace.map(
      (p) =>
        `${formatBucketLabel(p.bucketId, locale, true)}: ${localizePaceBadge(p.badge, locale)} (${p.dailyBudgetPct.toFixed(1)}%/day left)`,
    );
    lines.push(`Weekly Pace Autopilot: ${paceParts.join(" | ")}`);
  }
  if (view.activePeerLeases.length > 0) {
    lines.push(
      `Peer Active Leases (${view.activePeerLeases.length}): ${view.activePeerLeases
        .map((l) => `${formatBucketLabel(l.bucketId, locale, true)} [${l.workloadKind}]`)
        .join(", ")}`,
    );
  } else {
    lines.push("Peer Active Leases: 0 (no /swarm or /goal collision)");
  }
  return lines.join("\n");
}

function toStructuredToolResult(
  text: string,
  structured: Record<string, unknown>,
): CallToolResult {
  const safeStructured = stripForbiddenKeysRecursive(structured) as Record<
    string,
    unknown
  >;
  return {
    content: [{ type: "text", text }],
    structuredContent: safeStructured,
  };
}

/**
 * Local-only UI iframe result helper strictly for `visibility: ["app"]` tools.
 * Scrubs forbidden fields across the envelope while keeping sanitized local-only
 * cached account profiles (never exposed to model-visible tools or the network).
 */
function toAppViewToolResult(
  text: string,
  structured: Record<string, unknown>,
): CallToolResult {
  const safeStructured = stripForbiddenKeysRecursive(structured) as Record<
    string,
    unknown
  >;
  if ("accountProfiles" in structured) {
    safeStructured.accountProfiles = structured.accountProfiles;
  }
  if (
    structured.state &&
    typeof structured.state === "object" &&
    "accountProfiles" in (structured.state as Record<string, unknown>) &&
    safeStructured.state &&
    typeof safeStructured.state === "object"
  ) {
    (safeStructured.state as Record<string, unknown>).accountProfiles = (
      structured.state as Record<string, unknown>
    ).accountProfiles;
  }
  return {
    content: [{ type: "text", text }],
    structuredContent: safeStructured,
  };
}

function toErrorToolResult(err: unknown): CallToolResult {
  const msg = err instanceof Error ? err.message : String(err);
  return {
    isError: true,
    content: [{ type: "text", text: `Family Control Error: ${msg}` }],
    structuredContent: {
      ok: false,
      message: msg,
    },
  };
}

export async function createFamilyControlMcpServer(
  options?: CreateFamilyControlMcpServerOptions,
): Promise<{
  server: McpServer;
  runtime: RuntimeAdapter;
  pluginDataDir: string;
  auditFilePath: string;
  appHtmlPath: string;
}> {
  const dirs = resolveRuntimeDirectories(options);
  const runtime =
    options?.runtime ?? (await createDefaultRuntimeAdapter(options));
  const appHtmlPath = resolveAppHtmlPath(options);

  async function currentLocale(explicit?: UiLocale): Promise<UiLocale> {
    if (explicit) {
      return explicit;
    }
    const config = loadOrCreateLocalConfig(dirs.pluginDataDir);
    const snap = await runtime.getSnapshot();
    return resolveEffectiveLocale({
      pluginDataDir: dirs.pluginDataDir,
      snapshot: snap,
      config,
    });
  }

  const server = new McpServer(
    {
      name: "agy-family-control-fc",
      version: "0.2.0",
    },
    {
      capabilities: {
        resources: {},
        tools: {},
      },
    },
  );

  // --------------------------------------------------------------------------
  // 1. Register Self-Contained 3-Surface MCP App HTML Resource
  // --------------------------------------------------------------------------
  registerAppResource(
    server,
    "家庭配额与护栏控制 (Family Control)",
    APP_RESOURCE_URI,
    {
      description:
        "三面一体主题自适应家庭配额、7天匀速领航、付费 AI Credits 硬锁、合规切号与零知识隐私审计面板 (zh-CN / EN)",
      mimeType: RESOURCE_MIME_TYPE,
      _meta: {
        ui: {
          prefersBorder: false,
          csp: {
            connectDomains: [],
            resourceDomains: [],
            frameDomains: [],
            baseUriDomains: [],
          },
        },
      },
    },
    async () => {
      const htmlText = readValidatedAppHtml(appHtmlPath);
      return {
        contents: [
          {
            uri: APP_RESOURCE_URI,
            mimeType: RESOURCE_MIME_TYPE,
            text: htmlText,
            _meta: {
              ui: {
                prefersBorder: false,
                csp: {
                  connectDomains: [],
                  resourceDomains: [],
                  frameDomains: [],
                  baseUriDomains: [],
                },
              },
            },
          },
        ],
      };
    },
  );

  // --------------------------------------------------------------------------
  // 2. Model-Visible Tools (Concise names <= 16 chars -> full name <= 42 chars)
  // --------------------------------------------------------------------------

  // Tool 1: `panel` -> mounts on inline conversation card, `aux_pane` right panel, and `global` left sidebar cabin!
  registerAppTool(
    server,
    "panel",
    {
      title: "家庭配额控制面板 (Family Quota)",
      description:
        "打开家庭配额与护栏控制交互面板（默认中文，支持中文/英文自由切换；含双窗口 20 段刻度条、7天匀速领航、防超额硬锁、本地账号与合规切号预检及零知识隐私审计）。",
      inputSchema: {
        tab: PanelTabSchema.optional().describe(
          "初始打开标签页: quota (实时配额), guardrails (警醒与投票), chat (家庭群聊), switch (账号与切号), privacy (隐私与云同步)",
        ),
        refresh: z
          .boolean()
          .optional()
          .describe("渲染前是否立即刷新本地配额采样"),
        locale: UiLocaleParamSchema.optional().describe(
          "可选界面语言覆盖: zh-CN (默认中文) 或 en (English)",
        ),
      },
      _meta: {
        ui: {
          resourceUri: APP_RESOURCE_URI,
          visibility: ["model", "app"],
        },
        "com.google.antigravity/ui": {
          entrypoints: [
            { type: "aux_pane", title: "家庭配额" },
            { type: "global", title: "家庭配额控制" },
          ],
        },
      },
    },
    async (args) => {
      try {
        if (args?.locale) {
          await runtime.updateLocalPolicy({ locale: args.locale });
        }
        const snapshotOverride = args?.refresh
          ? await runtime.refreshNow()
          : undefined;
        const view = await buildUiAppViewState({
          runtime,
          pluginDataDir: dirs.pluginDataDir,
          activeTab: (args?.tab as PanelTabId | undefined) ?? "quota",
          explicitLocale: args?.locale,
          snapshotOverride,
        });
        return toStructuredToolResult(
          summarizeQuotaText(view),
          view as unknown as Record<string, unknown>,
        );
      } catch (err) {
        return toErrorToolResult(err);
      }
    },
  );

  // Tool 2: `quota_status` -> fast text + JSON quota & weekly pace summary
  server.registerTool(
    "quota_status",
    {
      title: "家庭配额实时状态 (Quota Status)",
      description:
        "返回 5 小时与 7 天滚动模型池实时余量、精确重置时间、7天匀速领航状态、防超额硬锁及家庭同伴活跃 /swarm 租约摘要。",
      inputSchema: {
        refresh: z
          .boolean()
          .optional()
          .describe("查询前是否立即刷新本地配额采样"),
        locale: UiLocaleParamSchema.optional().describe("输出语言: zh-CN 或 en"),
      },
    },
    async (args) => {
      try {
        const snapshotOverride = args?.refresh
          ? await runtime.refreshNow()
          : undefined;
        const view = await buildUiAppViewState({
          runtime,
          pluginDataDir: dirs.pluginDataDir,
          explicitLocale: args?.locale,
          snapshotOverride,
        });
        return toStructuredToolResult(summarizeQuotaText(view), {
          serverTimeMs: view.serverTimeMs,
          locale: view.locale,
          mode: view.snapshot.mode,
          zeroCreditBurnEnabled: view.policy.zeroCreditBurnEnabled,
          longTaskGuardEnabled: view.policy.longTaskGuardEnabled,
          fallbackModel: view.policy.fallbackModel,
          credits: view.snapshot.credits,
          buckets: view.snapshot.buckets.map((b) => ({
            bucketId: b.bucketId,
            window: b.window,
            remainingPct: Number((b.remainingPpm / 10_000).toFixed(1)),
            remainingPpm: b.remainingPpm,
            resetAtMs: b.resetAtMs,
            likelyReset: b.likelyReset,
          })),
          weeklyPace: view.weeklyPace,
          memberBars: view.memberBars,
          activePeerLeases: view.activePeerLeases,
        });
      } catch (err) {
        return toErrorToolResult(err);
      }
    },
  );

  // Tool 3: `switch_check` -> Windows Tier 1-3 compliant account switch preflight
  server.registerTool(
    "switch_check",
    {
      title: "合规切号安全预检 (Switch Check)",
      description:
        "执行 Windows Tier 1-3 合规切号四项实时预检（顶层会话空闲、Swarm/子代理子会话空闲、本地文件锁释放、家庭共享池租约检查）。",
      inputSchema: {
        locale: UiLocaleParamSchema.optional().describe("输出语言: zh-CN 或 en"),
      },
    },
    async (args) => {
      try {
        const loc = await currentLocale(args?.locale);
        const isZh = loc === "zh-CN";
        const report = await runtime.checkSwitchSafety({ locale: loc });

        const detailLines = isZh
          ? [
              report.safeToSwitch
                ? `可安全切号（推荐方案 Tier ${report.recommendedTier}：官方安全登出重登就绪）`
                : `建议暂缓切号 —— 检测到活跃任务（推荐采用方案 Tier ${report.recommendedTier}）`,
              `- 运行中顶层会话数: ${report.activeLocalConversations}`,
              `- 运行中 Swarm/子代理子会话数: ${report.activeChildConversations}`,
              `- 活跃本地会话文件锁: ${report.activePresenceLocks}`,
              `- 家庭共享池同伴重型租约: ${report.peerActiveLeases}`,
              ...(report.blockers.length > 0
                ? [`阻塞提示: ${report.blockers.join(" | ")}`]
                : []),
              "操作指引:",
              ...report.steps.map((s) => `  ${s}`),
            ]
          : [
              report.safeToSwitch
                ? `SAFE TO SWITCH (Tier ${report.recommendedTier} Official Sign-Out/In Ready)`
                : `HOLD SWITCH — Active activity detected (Recommended: Tier ${report.recommendedTier})`,
              `- Top Conversations Running: ${report.activeLocalConversations}`,
              `- Swarm/Subagent Children Running: ${report.activeChildConversations}`,
              `- Active Presence Locks: ${report.activePresenceLocks}`,
              `- Peer Shared Pool Leases: ${report.peerActiveLeases}`,
              ...(report.blockers.length > 0
                ? [`Blockers: ${report.blockers.join(" | ")}`]
                : []),
              "Steps:",
              ...report.steps.map((s) => `  ${s}`),
            ];

        return toStructuredToolResult(detailLines.join("\n"), {
          locale: loc,
          ...(report as unknown as Record<string, unknown>),
        });
      } catch (err) {
        return toErrorToolResult(err);
      }
    },
  );

  // Tool 4: `privacy_audit` -> inspects local outbound-audit.jsonl & verifies Zero-PII
  server.registerTool(
    "privacy_audit",
    {
      title: "本机外发隐私审计 (Privacy Audit)",
      description:
        "检视本机 outbound-audit.jsonl 最近外发报文并验证 12 类零隐私外泄合规状态。",
      inputSchema: {
        limit: z
          .number()
          .int()
          .min(1)
          .max(100)
          .optional()
          .describe("最多检视最近条数（默认 20）"),
        locale: UiLocaleParamSchema.optional().describe("输出语言: zh-CN 或 en"),
      },
    },
    async (args) => {
      try {
        const loc = await currentLocale(args?.locale);
        const isZh = loc === "zh-CN";
        const limit = args?.limit ?? 20;
        const audit = await runtime.readOutboundAuditLog(limit);
        const check = verifyAuditEntriesZeroPii(audit.entries);

        const summaryText = isZh
          ? [
              `本机外发隐私审计: ${check.verified ? "通过 (12/12 类敏感隐私零外泄)" : "检测到违规字段"}`,
              `- 审计日志路径: ${AUDIT_PATH_DISPLAY_LABEL}`,
              `- 已核验记录条数: ${check.checkedCount} (日志总字节: ${audit.totalBytes} B)`,
              ...(check.violationDetail
                ? [`- 异常详情: ${check.violationDetail}`]
                : []),
            ].join("\n")
          : [
              `Outbound Privacy Audit: ${check.verified ? "PASS (0 PII across 12 forbidden categories)" : "VIOLATION DETECTED"}`,
              `- Audit Log Location: ${AUDIT_PATH_DISPLAY_LABEL}`,
              `- Inspected Entries: ${check.checkedCount} (Total Log Size: ${audit.totalBytes} bytes)`,
              ...(check.violationDetail
                ? [`- Violation: ${check.violationDetail}`]
                : []),
            ].join("\n");

        return toStructuredToolResult(summaryText, {
          locale: loc,
          zeroPiiVerified: check.verified,
          checkedCount: check.checkedCount,
          totalBytes: audit.totalBytes,
          auditPathLabel: AUDIT_PATH_DISPLAY_LABEL,
          entries: audit.entries,
        });
      } catch (err) {
        return toErrorToolResult(err);
      }
    },
  );

  // --------------------------------------------------------------------------
  // 3. UI-Private Tools (`visibility: ["app"]` — hidden from LLM tool list!)
  // --------------------------------------------------------------------------
  const APP_ONLY_META = {
    ui: {
      visibility: ["app" as const],
    },
  };

  registerAppTool(
    server,
    "ui_get_state",
    {
      title: "UI Get State",
      description: "Load current Family Control UI view state.",
      inputSchema: {
        tab: PanelTabSchema.optional(),
        locale: UiLocaleParamSchema.optional(),
      },
      _meta: APP_ONLY_META,
    },
    async (args) => {
      try {
        const view = await buildUiAppViewState({
          runtime,
          pluginDataDir: dirs.pluginDataDir,
          activeTab: args?.tab ?? "quota",
          explicitLocale: args?.locale,
        });
        return toAppViewToolResult(
          "ok",
          view as unknown as Record<string, unknown>,
        );
      } catch (err) {
        return toErrorToolResult(err);
      }
    },
  );

  registerAppTool(
    server,
    "ui_refresh",
    {
      title: "UI Refresh Telemetry",
      description: "Force an immediate local quota refresh.",
      inputSchema: {
        tab: PanelTabSchema.optional(),
        locale: UiLocaleParamSchema.optional(),
      },
      _meta: APP_ONLY_META,
    },
    async (args) => {
      try {
        const snap = await runtime.refreshNow();
        const view = await buildUiAppViewState({
          runtime,
          pluginDataDir: dirs.pluginDataDir,
          activeTab: args?.tab ?? "quota",
          explicitLocale: args?.locale,
          snapshotOverride: snap,
        });
        return toAppViewToolResult(
          "refreshed",
          view as unknown as Record<string, unknown>,
        );
      } catch (err) {
        return toErrorToolResult(err);
      }
    },
  );

  registerAppTool(
    server,
    "ui_set_policy",
    {
      title: "UI Update Guardrail, HUD & Language Policy",
      description:
        "Persist local language (zh-CN / en), Composer HUD, coexist mode, sidebar account switcher, vote popup, and alert guardrails.",
      inputSchema: {
        locale: UiLocaleParamSchema.optional(),
        zeroCreditBurnEnabled: z.boolean().optional(),
        longTaskGuardEnabled: z.boolean().optional(),
        autoDowngradeSwarmModel: z.boolean().optional(),
        fallbackModel: z.string().min(1).max(128).optional(),
        composerHudEnabled: z.boolean().optional(),
        composerCoexistCompact: z.boolean().optional(),
        composerLocalStatsEnabled: z.boolean().optional(),
        sidebarAccountSwitcherEnabled: z.boolean().optional(),
        votePopupEnabled: z.boolean().optional(),
        switchTier3ExperimentalEnabled: z.boolean().optional(),
        tab: PanelTabSchema.optional(),
      },
      _meta: APP_ONLY_META,
    },
    async (args) => {
      try {
        const snap = await runtime.updateLocalPolicy({
          locale: args?.locale,
          zeroCreditBurnEnabled: args?.zeroCreditBurnEnabled,
          longTaskGuardEnabled: args?.longTaskGuardEnabled,
          autoDowngradeSwarmModel: args?.autoDowngradeSwarmModel,
          fallbackModel: args?.fallbackModel,
          composerHudEnabled: args?.composerHudEnabled,
          composerCoexistCompact: args?.composerCoexistCompact,
          composerLocalStatsEnabled: args?.composerLocalStatsEnabled,
          sidebarAccountSwitcherEnabled: args?.sidebarAccountSwitcherEnabled,
          votePopupEnabled: args?.votePopupEnabled,
          switchTier3ExperimentalEnabled: args?.switchTier3ExperimentalEnabled,
        });
        const extPrefs = persistExtendedUiPrefs(dirs.pluginDataDir, {
          composerCoexistCompact: args?.composerCoexistCompact,
          sidebarAccountSwitcherEnabled: args?.sidebarAccountSwitcherEnabled,
        });
        const view = await buildUiAppViewState({
          runtime,
          pluginDataDir: dirs.pluginDataDir,
          activeTab: args?.tab ?? "guardrails",
          explicitLocale: args?.locale,
          snapshotOverride: snap,
        });
        view.policy.composerCoexistCompact = extPrefs.composerCoexistCompact;
        view.policy.sidebarAccountSwitcherEnabled =
          extPrefs.sidebarAccountSwitcherEnabled;
        options?.onPolicyUpdated?.();
        return toAppViewToolResult(
          "policy_updated",
          view as unknown as Record<string, unknown>,
        );
      } catch (err) {
        return toErrorToolResult(err);
      }
    },
  );

  registerAppTool(
    server,
    "ui_set_alias",
    {
      title: "UI Set Local Account Alias",
      description:
        "Save a friendly local-only alias label (<=32 chars) for a cached account profile on disk.",
      inputSchema: {
        profileKey: z.string().regex(/^[a-f0-9]{8,64}$/i),
        alias: z.string().max(32),
      },
      _meta: APP_ONLY_META,
    },
    async (args) => {
      try {
        const accountProfiles = setLocalAccountAliasSafe(
          dirs.pluginDataDir,
          args.profileKey,
          args.alias,
        );
        const state = await buildUiAppViewState({
          runtime,
          pluginDataDir: dirs.pluginDataDir,
          activeTab: "switch",
        });
        state.accountProfiles = accountProfiles;
        options?.onPolicyUpdated?.();
        return toAppViewToolResult("alias_updated", {
          ok: true,
          accountProfiles,
          state,
        });
      } catch (err) {
        return toErrorToolResult(err);
      }
    },
  );

  registerAppTool(
    server,
    "ui_enroll_hub",
    {
      title: "UI Enroll Family E2EE Hub",
      description:
        "Derive E2EE subkeys into Win32 CredMan/DPAPI and enroll Ed25519 public key with Family Hub.",
      inputSchema: {
        endpointUrl: z.string().url().max(256),
        familyId: UuidV4Schema,
        familyPasskey: z.string().min(12).max(256),
        enrollmentCode: z.string().min(12).max(128),
        deviceLabel: z.string().max(64).optional(),
      },
      _meta: APP_ONLY_META,
    },
    async (args) => {
      try {
        const enrollment = await runtime.enrollFamilyHub({
          endpointUrl: args.endpointUrl,
          familyId: args.familyId,
          familyPasskey: args.familyPasskey,
          enrollmentCode: args.enrollmentCode,
          deviceLabel: args.deviceLabel,
        });
        const state = await buildUiAppViewState({
          runtime,
          pluginDataDir: dirs.pluginDataDir,
          activeTab: "privacy",
        });
        return toAppViewToolResult("enrolled", {
          enrollment,
          state,
        });
      } catch (err) {
        return toErrorToolResult(err);
      }
    },
  );

  registerAppTool(
    server,
    "ui_switch_check",
    {
      title: "UI Switch Safety Check",
      description: "Run live Tier 1-3 compliant switch preflight from the UI.",
      inputSchema: {
        locale: UiLocaleParamSchema.optional(),
      },
      _meta: APP_ONLY_META,
    },
    async (args) => {
      try {
        const loc = await currentLocale(args?.locale);
        const switchSafety = await runtime.checkSwitchSafety({ locale: loc });
        const state = await buildUiAppViewState({
          runtime,
          pluginDataDir: dirs.pluginDataDir,
          activeTab: "switch",
          explicitLocale: loc,
        });
        return toAppViewToolResult("checked", {
          switchSafety,
          state: {
            ...state,
            switchSafety,
          },
        });
      } catch (err) {
        return toErrorToolResult(err);
      }
    },
  );

  registerAppTool(
    server,
    "ui_request_grant",
    {
      title: "UI Request Temporary Quota Override",
      description:
        "Submit an E2EE temporary quota override request for the current window.",
      inputSchema: {
        bucketId: BucketIdSchema,
        extraPpm: z.number().int().min(10_000).max(1_000_000),
        reason: z.string().max(240).optional(),
      },
      _meta: APP_ONLY_META,
    },
    async (args) => {
      try {
        const grantResult = await runtime.requestQuotaOverride({
          bucketId: args.bucketId,
          extraPpm: args.extraPpm,
          reason: args.reason,
        });
        const state = await buildUiAppViewState({
          runtime,
          pluginDataDir: dirs.pluginDataDir,
          activeTab: "guardrails",
        });
        return toStructuredToolResult(grantResult.message, {
          grantResult,
          state,
        });
      } catch (err) {
        return toErrorToolResult(err);
      }
    },
  );

  registerAppTool(
    server,
    "ui_list_grants",
    {
      title: "UI List Majority-Vote Override Grants",
      description: "Fetch decrypted pending/recent quota override grants for authorized family members.",
      inputSchema: {},
      _meta: APP_ONLY_META,
    },
    async () => {
      try {
        const grants = (await runtime.listGrantsDecrypted?.()) ?? [];
        return toStructuredToolResult("grants_loaded", { grants });
      } catch (err) {
        return toErrorToolResult(err);
      }
    },
  );

  registerAppTool(
    server,
    "ui_vote_grant",
    {
      title: "UI Vote on Quota Override Grant",
      description: "Cast a signed 1-person-1-vote approve/reject decision on a pending family override grant.",
      inputSchema: {
        grantId: UuidV4Schema,
        vote: z.enum(["approve", "reject"]),
      },
      _meta: APP_ONLY_META,
    },
    async (args) => {
      try {
        if (!runtime.voteOnGrant) {
          throw new Error("Vote transport unavailable in current adapter");
        }
        const voteResult = await runtime.voteOnGrant(args.grantId, args.vote);
        const state = await buildUiAppViewState({
          runtime,
          pluginDataDir: dirs.pluginDataDir,
          activeTab: "guardrails",
        });
        return toStructuredToolResult("voted", { voteResult, state });
      } catch (err) {
        return toErrorToolResult(err);
      }
    },
  );

  registerAppTool(
    server,
    "ui_chat_rooms",
    {
      title: "UI List 6-Member E2EE Chat Rooms",
      description: "Fetch decrypted family E2EE group chat rooms and family seat roster.",
      inputSchema: {},
      _meta: APP_ONLY_META,
    },
    async () => {
      try {
        const data = (await runtime.listChatRoomsDecrypted?.()) ?? {
          rooms: [],
          familyMembers: [],
        };
        return toStructuredToolResult("chat_rooms_loaded", data);
      } catch (err) {
        return toErrorToolResult(err);
      }
    },
  );

  registerAppTool(
    server,
    "ui_chat_create",
    {
      title: "UI Create E2EE Group Chat Room",
      description: "Create a standalone E2EE group chat room inviting up to 6 family members.",
      inputSchema: {
        roomName: z.string().min(1).max(64),
        memberAccountBlindIds: z.array(z.string().regex(/^[0-9a-f]{64}$/)).min(1).max(6),
      },
      _meta: APP_ONLY_META,
    },
    async (args) => {
      try {
        if (!runtime.createChatRoomEncrypted) {
          throw new Error("Group chat unavailable in air-gapped local mode");
        }
        const res = await runtime.createChatRoomEncrypted({
          roomName: args.roomName,
          memberAccountBlindIds: args.memberAccountBlindIds,
        });
        return toStructuredToolResult("chat_room_created", res);
      } catch (err) {
        return toErrorToolResult(err);
      }
    },
  );

  registerAppTool(
    server,
    "ui_chat_msgs",
    {
      title: "UI List E2EE Chat Messages",
      description: "Fetch and locally decrypt messages for a family E2EE group chat room.",
      inputSchema: {
        roomId: UuidV4Schema,
        keyVersion: z.number().int().min(1).max(1000).optional(),
        limit: z.number().int().min(1).max(100).optional(),
      },
      _meta: APP_ONLY_META,
    },
    async (args) => {
      try {
        const messages =
          (await runtime.listChatMessagesDecrypted?.(
            args.roomId,
            args.keyVersion ?? 1,
            args.limit ?? 50,
          )) ?? [];
        return {
          content: [{ type: "text", text: "chat_messages_loaded" }],
          structuredContent: { messages },
        };
      } catch (err) {
        return toErrorToolResult(err);
      }
    },
  );

  registerAppTool(
    server,
    "ui_chat_send",
    {
      title: "UI Send E2EE Chat Message",
      description: "Encrypt and send a message to a 6-member E2EE family group chat room.",
      inputSchema: {
        roomId: UuidV4Schema,
        text: z.string().min(1).max(1500),
        msgKind: z.enum(["text", "quota_card", "grant_ref"]).optional(),
        keyVersion: z.number().int().min(1).max(1000).optional(),
      },
      _meta: APP_ONLY_META,
    },
    async (args) => {
      try {
        if (!runtime.sendChatMessageEncrypted) {
          throw new Error("Group chat unavailable in air-gapped local mode");
        }
        const res = await runtime.sendChatMessageEncrypted({
          roomId: args.roomId,
          text: args.text,
          msgKind: args.msgKind,
          keyVersion: args.keyVersion,
        });
        return toStructuredToolResult("chat_sent", res);
      } catch (err) {
        return toErrorToolResult(err);
      }
    },
  );

  registerAppTool(
    server,
    "ui_web_handoff",
    {
      title: "UI Issue Web Dashboard Handoff Link",
      description: "Generate a single-use 5-minute handoff URL to open the Family Web Dashboard with bound seat identity.",
      inputSchema: {},
      _meta: APP_ONLY_META,
    },
    async () => {
      try {
        const res = (await runtime.issueWebHandoffLink?.()) ?? {
          handoffToken: "",
          expiresAtMs: Date.now(),
          dashboardUrl: null,
        };
        return toStructuredToolResult("handoff_issued", res);
      } catch (err) {
        return toErrorToolResult(err);
      }
    },
  );

  registerAppTool(
    server,
    "ui_local_stats",
    {
      title: "UI Read Local-Only Session Stats",
      description: "Read local-only context window & speed stats (never uploaded to any server).",
      inputSchema: {},
      _meta: APP_ONLY_META,
    },
    async () => {
      try {
        const telemetry = runtime.getLocalSessionTelemetry?.() ?? null;
        return toStructuredToolResult("local_stats_loaded", {
          localOnly: true,
          neverUploaded: true,
          telemetry,
        });
      } catch (err) {
        return toErrorToolResult(err);
      }
    },
  );

  registerAppTool(
    server,
    "ui_audit_log",
    {
      title: "UI Read Outbound Audit Log",
      description:
        "Read recent outbound-audit.jsonl packets for transparency inspection.",
      inputSchema: {
        limit: z.number().int().min(1).max(100).optional(),
      },
      _meta: APP_ONLY_META,
    },
    async (args) => {
      try {
        const limit = args?.limit ?? 25;
        const report = await runtime.readOutboundAuditLog(limit);
        const check = verifyAuditEntriesZeroPii(report.entries);
        return toStructuredToolResult("audit_loaded", {
          entries: report.entries,
          totalBytes: report.totalBytes,
          auditPathLabel: AUDIT_PATH_DISPLAY_LABEL,
          zeroPiiVerified: check.verified,
          checkedCount: check.checkedCount,
        });
      } catch (err) {
        return toErrorToolResult(err);
      }
    },
  );

  registerAppTool(
    server,
    "ui_dry_run_pulse",
    {
      title: "UI Dry-Run Sync Pulse Preview",
      description:
        "Generate a zero-network dry-run /api/v1/sync/pulse envelope and log it to outbound-audit.jsonl.",
      inputSchema: {},
      _meta: APP_ONLY_META,
    },
    async () => {
      try {
        const dryRunPreview = await generateDryRunPreview({
          runtime,
          pluginDataDir: dirs.pluginDataDir,
          auditFilePath: dirs.auditFilePath,
        });
        const state = await buildUiAppViewState({
          runtime,
          pluginDataDir: dirs.pluginDataDir,
          activeTab: "privacy",
          dryRunPreview,
        });
        return toStructuredToolResult("dry_run_generated", {
          dryRunPreview,
          state,
        });
      } catch (err) {
        return toErrorToolResult(err);
      }
    },
  );

  registerAppTool(
    server,
    "ui_self_erase",
    {
      title: "UI Cryptographic Self-Erase & Leave Family",
      description:
        "Execute signed remote device erasure and shred local Win32 CredMan/DPAPI keys.",
      inputSchema: {
        confirmErase: z.literal(true),
      },
      _meta: APP_ONLY_META,
    },
    async () => {
      try {
        const eraseResult = await runtime.selfEraseAndLeaveFamily();
        const state = await buildUiAppViewState({
          runtime,
          pluginDataDir: dirs.pluginDataDir,
          activeTab: "privacy",
        });
        return toAppViewToolResult("erased", {
          eraseResult,
          state,
        });
      } catch (err) {
        return toErrorToolResult(err);
      }
    },
  );

  // Sanity guard: assert every full Antigravity tool identifier fits well under strict 46-char budget
  for (const name of [...MODEL_VISIBLE_TOOL_NAMES, ...UI_ONLY_TOOL_NAMES]) {
    const fullName = `${MCP_PLUGIN_TOOL_PREFIX}${name}`;
    if (fullName.length > 46) {
      throw new Error(
        `MCP tool identifier "${fullName}" (${fullName.length} chars) exceeds 46-char strict budget`,
      );
    }
  }

  return {
    server,
    runtime,
    pluginDataDir: dirs.pluginDataDir,
    auditFilePath: dirs.auditFilePath,
    appHtmlPath,
  };
}

export async function startStdioMcpServer(
  options?: CreateFamilyControlMcpServerOptions,
): Promise<void> {
  let hudBridge: { pushNow?: () => void; stop?: () => void } | null = null;
  const created = await createFamilyControlMcpServer({
    ...options,
    onPolicyUpdated: () => {
      options?.onPolicyUpdated?.();
      hudBridge?.pushNow?.();
    },
  });
  const { server, runtime, pluginDataDir } = created;

  // Auto-attach Composer Input Box HUD in live Antigravity sessions (skip hermetic temp test dirs)
  const tmpNorm = path.resolve(os.tmpdir()).toLowerCase();
  const dataNorm = path.resolve(pluginDataDir).toLowerCase();
  const isTempTest = dataNorm.startsWith(tmpNorm);
  if (!isTempTest && process.env.AGY_FC_DISABLE_COMPOSER_HUD !== "1") {
    const pluginRoot = path.resolve(
      options?.pluginRootDir ||
        process.env.AGY_FC_PLUGIN_ROOT ||
        path.join(path.dirname(fileURLToPath(import.meta.url)), "..", ".."),
    );
    const bridgePath = path.join(pluginRoot, "sidecars", "monitor", "composer-hud-bridge.mjs");
    const sidecarMainPath = path.join(pluginRoot, "sidecars", "monitor", "main.mjs");
    if (fs.existsSync(bridgePath) && fs.existsSync(sidecarMainPath)) {
      try {
        const [bridgeMod, sidecarMod] = await Promise.all([
          import(pathToFileURL(bridgePath).href) as Promise<{
            startComposerHudBridge?: (opts: Record<string, unknown>) => {
              pushNow?: () => void;
              stop?: () => void;
            };
          }>,
          import(pathToFileURL(sidecarMainPath).href) as Promise<{
            readQuotaStateSummary?: (opts: { statePath: string }) => Record<string, unknown>;
          }>,
        ]);
        if (typeof bridgeMod.startComposerHudBridge === "function") {
          const statePath = path.join(pluginDataDir, "quota-state.json");
          const readJsonSafe = (p: string): unknown => {
            if (!fs.existsSync(p)) return null;
            try {
              return JSON.parse(fs.readFileSync(p, "utf8"));
            } catch {
              return null;
            }
          };
          hudBridge = bridgeMod.startComposerHudBridge({
            pluginDataDir,
            pluginRootDir: pluginRoot,
            getHudPayload: () => {
              const summary = sidecarMod.readQuotaStateSummary?.({ statePath }) ?? null;
              const rawState = (readJsonSafe(statePath) as Record<string, unknown> | null) ?? {};
              const localTelemetry = readJsonSafe(
                path.join(pluginDataDir, "local-session-telemetry.json"),
              );
              const grantsView = readJsonSafe(
                path.join(pluginDataDir, "local-grants-view.json"),
              ) as { grants?: unknown[] } | null;
              const pendingGrants = Array.isArray(grantsView?.grants)
                ? grantsView.grants
                : Array.isArray(rawState.pendingGrants)
                  ? rawState.pendingGrants
                  : [];
              const reconciliation = Array.isArray(rawState.reconciliation)
                ? rawState.reconciliation
                : [];
              const extPrefs = readExtendedUiPrefs(pluginDataDir);
              const baseSettings =
                (summary?.settings as Record<string, unknown> | undefined) ?? {};
              const accountProfiles = readLocalAccountProfilesSafe(pluginDataDir);
              const switchPreflight = readJsonSafe(
                path.join(pluginDataDir, "switch-preflight.json"),
              );
              return {
                locale: (summary?.locale as string | undefined) ?? "zh-CN",
                settings: {
                  composerHudEnabled: true,
                  composerLocalStatsEnabled: true,
                  votePopupEnabled: true,
                  ...baseSettings,
                  composerCoexistCompact:
                    typeof baseSettings.composerCoexistCompact === "boolean"
                      ? baseSettings.composerCoexistCompact
                      : extPrefs.composerCoexistCompact,
                  sidebarAccountSwitcherEnabled:
                    typeof baseSettings.sidebarAccountSwitcherEnabled === "boolean"
                      ? baseSettings.sidebarAccountSwitcherEnabled
                      : extPrefs.sidebarAccountSwitcherEnabled,
                },
                summary,
                localTelemetry,
                accountProfiles,
                switchPreflight,
                pendingGrants,
                reconciliation,
              };
            },
            onSettingsPatch: (patch: Record<string, unknown>) => {
              const extPatch = {
                ...(typeof patch.composerCoexistCompact === "boolean"
                  ? { composerCoexistCompact: patch.composerCoexistCompact }
                  : {}),
                ...(typeof patch.sidebarAccountSwitcherEnabled === "boolean"
                  ? {
                      sidebarAccountSwitcherEnabled:
                        patch.sidebarAccountSwitcherEnabled,
                    }
                  : {}),
              };
              void runtime
                .updateLocalPolicy({
                  ...(typeof patch.composerHudEnabled === "boolean"
                    ? { composerHudEnabled: patch.composerHudEnabled }
                    : {}),
                  ...extPatch,
                  ...(typeof patch.composerLocalStatsEnabled === "boolean"
                    ? { composerLocalStatsEnabled: patch.composerLocalStatsEnabled }
                    : {}),
                  ...(typeof patch.votePopupEnabled === "boolean"
                    ? { votePopupEnabled: patch.votePopupEnabled }
                    : {}),
                })
                .then(() => {
                  persistExtendedUiPrefs(pluginDataDir, extPatch);
                  hudBridge?.pushNow?.();
                })
                .catch(() => {});
            },
          });
          process.once("exit", () => {
            hudBridge?.stop?.();
          });
        }
      } catch {
        // Degrade silently if sidecar HUD bridge is unavailable
      }
    }
  }

  const transport = new StdioServerTransport();
  await server.connect(transport);
}

const isDirectEntrypoint = (() => {
  if (!process.argv[1]) {
    return false;
  }
  try {
    return (
      path.resolve(fileURLToPath(import.meta.url)).toLowerCase() ===
      path.resolve(process.argv[1]).toLowerCase()
    );
  } catch {
    return false;
  }
})();

if (isDirectEntrypoint) {
  startStdioMcpServer().catch((err) => {
    const msg = err instanceof Error ? err.message : String(err);
    process.stderr.write(
      `[agy-family-control/mcp-app] Fatal startup error: ${msg}\n`,
    );
    process.exitCode = 1;
  });
}
