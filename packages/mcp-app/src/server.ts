import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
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
  resolveEffectiveLocale,
  resolveRuntimeDirectories,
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
  formatCountdownLocalized,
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
  "ui_enroll_hub",
  "ui_switch_check",
  "ui_request_grant",
  "ui_audit_log",
  "ui_dry_run_pulse",
  "ui_self_erase",
] as const;

const PanelTabSchema = z.enum(["quota", "guardrails", "switch", "privacy"]);
const UiLocaleParamSchema = z.enum(["zh-CN", "en"]);

export interface CreateFamilyControlMcpServerOptions
  extends RuntimeAdapterOptions {
  runtime?: RuntimeAdapter;
  appHtmlPath?: string;
  pluginRootDir?: string;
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
      `家庭配额与护栏控制 [${modeLabel}] | 付费 AI Credits 防扣硬锁: ${view.policy.zeroCreditBurnEnabled ? "已开启 (LOCKED)" : "已关闭 (OFF)"}`,
    );
    for (const b of view.snapshot.buckets) {
      const pct = (b.remainingPpm / 10_000).toFixed(1);
      const timer = formatCountdownLocalized(
        b.resetAtMs,
        view.serverTimeMs,
        locale,
      );
      lines.push(`- ${b.bucketId} (${b.window}): 剩余 ${pct}% (重置状态: ${timer})`);
    }
    if (view.weeklyPace.length > 0) {
      const paceParts = view.weeklyPace.map(
        (p) =>
          `${p.bucketId}: ${localizePaceBadge(p.badge, locale)} (日均可用 ${p.dailyBudgetPct.toFixed(1)}%/天)`,
      );
      lines.push(`7 天匀速领航: ${paceParts.join(" | ")}`);
    }
    if (view.activePeerLeases.length > 0) {
      lines.push(
        `家庭活跃高负载租约 (${view.activePeerLeases.length}): ${view.activePeerLeases
          .map((l) => `${l.bucketId} [${l.workloadKind}]`)
          .join(", ")}`,
      );
    } else {
      lines.push("家庭活跃高负载租约: 0 (无 /swarm 或 /goal 并发撞车)");
    }
    return lines.join("\n");
  }

  lines.push(
    `Family Quota Control [${modeLabel}] | Zero-Credit-Burn: ${view.policy.zeroCreditBurnEnabled ? "LOCKED (ON)" : "OFF"}`,
  );
  for (const b of view.snapshot.buckets) {
    const pct = (b.remainingPpm / 10_000).toFixed(1);
    const timer = formatCountdownLocalized(
      b.resetAtMs,
      view.serverTimeMs,
      locale,
    );
    lines.push(`- ${b.bucketId} (${b.window}): ${pct}% left (reset: ${timer})`);
  }
  if (view.weeklyPace.length > 0) {
    const paceParts = view.weeklyPace.map(
      (p) =>
        `${p.bucketId}: ${localizePaceBadge(p.badge, locale)} (${p.dailyBudgetPct.toFixed(1)}%/day left)`,
    );
    lines.push(`Weekly Pace Autopilot: ${paceParts.join(" | ")}`);
  }
  if (view.activePeerLeases.length > 0) {
    lines.push(
      `Peer Active Leases (${view.activePeerLeases.length}): ${view.activePeerLeases
        .map((l) => `${l.bucketId} [${l.workloadKind}]`)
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
      version: "0.1.2",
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
        "打开家庭配额与护栏控制交互面板（默认中文，支持中文/英文自由切换；含实时配额环、7天匀速领航、付费积分锁、合规切号向导与隐私审计）。",
      inputSchema: {
        tab: PanelTabSchema.optional().describe(
          "初始打开标签页: quota (实时配额), guardrails (预算护栏), switch (合规切号), privacy (隐私与云同步)",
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
        "返回 5h 与 7d 模型池实时余量、7天匀速领航状态、付费 AI Credits 硬锁状态及家庭同伴活跃 /swarm 租约摘要。",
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
        return toStructuredToolResult(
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
        return toStructuredToolResult(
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
      title: "UI Update Guardrail & Language Policy",
      description:
        "Persist local language (zh-CN / en), guardrail, AI Credits lock, and model downgrade settings.",
      inputSchema: {
        locale: UiLocaleParamSchema.optional(),
        zeroCreditBurnEnabled: z.boolean().optional(),
        longTaskGuardEnabled: z.boolean().optional(),
        autoDowngradeSwarmModel: z.boolean().optional(),
        fallbackModel: z.string().min(1).max(128).optional(),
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
          switchTier3ExperimentalEnabled: args?.switchTier3ExperimentalEnabled,
        });
        const view = await buildUiAppViewState({
          runtime,
          pluginDataDir: dirs.pluginDataDir,
          activeTab: args?.tab ?? "guardrails",
          explicitLocale: args?.locale,
          snapshotOverride: snap,
        });
        return toStructuredToolResult(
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
        return toStructuredToolResult("enrolled", {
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
        return toStructuredToolResult("checked", {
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
        return toStructuredToolResult("erased", {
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
  const { server } = await createFamilyControlMcpServer(options);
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
