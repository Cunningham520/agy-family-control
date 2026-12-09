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
} from "./types.ts";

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

function formatCountdownShort(resetAtMs: number | null, nowMs: number): string {
  if (resetAtMs === null) {
    return "untouched";
  }
  const diffSec = Math.max(0, Math.floor((resetAtMs - nowMs) / 1000));
  if (diffSec === 0) {
    return "resetting";
  }
  const days = Math.floor(diffSec / 86_400);
  const hours = Math.floor((diffSec % 86_400) / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  if (days > 0) {
    return `${days}d ${hours}h`;
  }
  if (hours > 0) {
    return `${hours}h ${mins}m`;
  }
  return `${mins}m`;
}

function summarizeQuotaText(view: UiAppViewState): string {
  const lines: string[] = [];
  const modeLabel =
    view.snapshot.mode === "personal_bypass"
      ? "Personal Bypass (0-byte Air-Gap)"
      : view.hub.enrolled
        ? "Enrolled Family E2EE Hub"
        : "Air-Gapped Local Mode";

  lines.push(
    `Family Quota Control [${modeLabel}] | Zero-Credit-Burn: ${view.policy.zeroCreditBurnEnabled ? "LOCKED (ON)" : "OFF"}`,
  );

  for (const b of view.snapshot.buckets) {
    const pct = (b.remainingPpm / 10_000).toFixed(1);
    const timer = formatCountdownShort(b.resetAtMs, view.serverTimeMs);
    lines.push(`- ${b.bucketId} (${b.window}): ${pct}% left (resets in ${timer})`);
  }

  if (view.weeklyPace.length > 0) {
    const paceParts = view.weeklyPace.map(
      (p) =>
        `${p.bucketId}: ${p.badge} (${p.dailyBudgetPct.toFixed(1)}%/day left)`,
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

  const server = new McpServer(
    {
      name: "agy-family-control-fc",
      version: "0.1.0",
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
    "Family Quota & Guardrail Control",
    APP_RESOURCE_URI,
    {
      description:
        "3-surface theme-adaptive Family Quota, AI Credits Lock, Compliant Account Switch & Zero-Knowledge Privacy Audit panel",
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
      title: "Family Quota & Guardrail Control",
      description:
        "Open the interactive Family Quota, Weekly Pace Autopilot, AI Credits Lock, Compliant Account Switch, and Zero-Knowledge Privacy Audit panel.",
      inputSchema: {
        tab: PanelTabSchema.optional().describe(
          "Initial section to open: quota, guardrails, switch, or privacy",
        ),
        refresh: z
          .boolean()
          .optional()
          .describe("Refresh local quota telemetry before rendering"),
      },
      _meta: {
        ui: {
          resourceUri: APP_RESOURCE_URI,
          visibility: ["model", "app"],
        },
        "com.google.antigravity/ui": {
          entrypoints: [
            { type: "aux_pane", title: "Family Quota" },
            { type: "global", title: "Family Quota Control" },
          ],
        },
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
          activeTab: (args?.tab as PanelTabId | undefined) ?? "quota",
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
      title: "Family Quota Status",
      description:
        "Return a concise summary of 5h and 7d bucket quotas, 7-day weekly pace autopilot, paid AI Credits lock status, and active peer /swarm leases.",
      inputSchema: {
        refresh: z
          .boolean()
          .optional()
          .describe("Refresh local quota sample first"),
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
          snapshotOverride,
        });
        return toStructuredToolResult(summarizeQuotaText(view), {
          serverTimeMs: view.serverTimeMs,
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
      title: "Account Switch Safety Check",
      description:
        "Run Windows Tier 1-3 compliant Antigravity account switch preflight (top conversations idle, subagent/swarm children idle, presence locks clear, peer leases).",
      inputSchema: {},
    },
    async () => {
      try {
        const report = await runtime.checkSwitchSafety();
        const headline = report.safeToSwitch
          ? `SAFE TO SWITCH (Tier ${report.recommendedTier} Official Sign-Out/In Ready)`
          : `HOLD SWITCH — Active activity detected (Recommended: Tier ${report.recommendedTier})`;
        const detailLines = [
          headline,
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
        return toStructuredToolResult(
          detailLines.join("\n"),
          report as unknown as Record<string, unknown>,
        );
      } catch (err) {
        return toErrorToolResult(err);
      }
    },
  );

  // Tool 4: `privacy_audit` -> inspects local outbound-audit.jsonl & verifies Zero-PII
  server.registerTool(
    "privacy_audit",
    {
      title: "Zero-PII Outbound Privacy Audit",
      description:
        "Inspect recent local outbound-audit.jsonl entries and verify 12-category Zero-PII compliance.",
      inputSchema: {
        limit: z
          .number()
          .int()
          .min(1)
          .max(100)
          .optional()
          .describe("Maximum recent audit entries to inspect (default 20)"),
      },
    },
    async (args) => {
      try {
        const limit = args?.limit ?? 20;
        const audit = await runtime.readOutboundAuditLog(limit);
        const check = verifyAuditEntriesZeroPii(audit.entries);
        const summaryText = [
          `Outbound Privacy Audit: ${check.verified ? "PASS (0 PII across 12 forbidden categories)" : "VIOLATION DETECTED"}`,
          `- Audit Log Location: ${AUDIT_PATH_DISPLAY_LABEL}`,
          `- Inspected Entries: ${check.checkedCount} (Total Log Size: ${audit.totalBytes} bytes)`,
          ...(check.violationDetail
            ? [`- Violation: ${check.violationDetail}`]
            : []),
        ].join("\n");

        return toStructuredToolResult(summaryText, {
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
      },
      _meta: APP_ONLY_META,
    },
    async (args) => {
      try {
        const view = await buildUiAppViewState({
          runtime,
          pluginDataDir: dirs.pluginDataDir,
          activeTab: args?.tab ?? "quota",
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
      title: "UI Update Guardrail Policy",
      description: "Persist local guardrail, AI Credits lock, and model downgrade settings.",
      inputSchema: {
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
      inputSchema: {},
      _meta: APP_ONLY_META,
    },
    async () => {
      try {
        const switchSafety = await runtime.checkSwitchSafety();
        const state = await buildUiAppViewState({
          runtime,
          pluginDataDir: dirs.pluginDataDir,
          activeTab: "switch",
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
      description: "Submit an E2EE temporary quota override request for the current window.",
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
      description: "Read recent outbound-audit.jsonl packets for transparency inspection.",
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
    process.stderr.write(`[agy-family-control/mcp-app] Fatal startup error: ${msg}\n`);
    process.exitCode = 1;
  });
}
