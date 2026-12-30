import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { RESOURCE_MIME_TYPE } from "@modelcontextprotocol/ext-apps/server";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import {
  assertZeroForbiddenOutboundData,
  atomicWriteFileSync,
  deriveFamilyKeys,
  computeAccountBlindId,
  deriveLocalProfileKey,
  encodeJoinPackage,
  encryptE2eeBlob,
  FamilyControlRuntime,
  generateFamilyPasskey,
  InMemoryVaultProvider,
  maskEmailPrefix3,
  QUOTA_ALERT_TIERS,
  QuotaStateSnapshotSchema,
  resolveSafeNodeExecutable,
  safeRemoveRecursiveSync,
  SyncPulseRequestSchema,
  UNIFIED_ARGON_BUCKET_LABELS,
} from "@agy-family-control/core";
import {
  CoreRuntimeAdapter,
  FallbackLocalRuntimeAdapter,
} from "../src/runtime-adapter.ts";
import {
  createFamilyControlMcpServer,
  MAX_APP_HTML_BYTES,
  MODEL_VISIBLE_TOOL_NAMES,
  UI_ONLY_TOOL_NAMES,
} from "../src/server.ts";
import {
  APP_RESOURCE_URI,
  APP_VERSION,
  MCP_PLUGIN_TOOL_PREFIX,
  QUOTA_CURRENT_RESOURCE_URI,
} from "../src/types.ts";
import {
  compareClientSemver,
  DEFAULT_UI_LOCALE,
  evaluateRosterMemberCardPresentation,
  formatBucketLabel,
  formatCountdownLocalized,
  formatExactResetLocalized,
  getAlertTierMeta,
  I18N_DICTIONARIES,
  normalizeUiLocale,
} from "../src/ui/i18n.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..", "..", "..");
const distAppHtmlPath = path.join(repoRoot, "dist", "mcp-app", "app.html");
const distServerMjsPath = path.join(repoRoot, "dist", "mcp-app", "server.mjs");

describe("@agy-family-control/mcp-app v0.5.0 Full Contract, Roster, Isolation & UI Suite", () => {
  let tempRootDir = "";
  let pluginDataDir = "";
  let localAppDataDir = "";

  before(() => {
    tempRootDir = fs.mkdtempSync(
      path.join(os.tmpdir(), "agy-fc-mcp-app-v05-test-"),
    );
    pluginDataDir = path.join(tempRootDir, "plugin_data");
    localAppDataDir = path.join(tempRootDir, "local_appdata");
    fs.mkdirSync(pluginDataDir, { recursive: true });
    fs.mkdirSync(localAppDataDir, { recursive: true });
  });

  after(() => {
    if (tempRootDir && fs.existsSync(tempRootDir)) {
      safeRemoveRecursiveSync(tempRootDir);
    }
  });

  it("1. verifies single-file dist/mcp-app/app.html (<512 KiB), v0.5.0 roster UI, zero Tier 3/blocker/reportingPaused bloat, maskEmailPrefix3 & Sidecar/HUD v0.5.0", () => {
    assert.equal(APP_VERSION, "0.9.2");
    assert.equal(DEFAULT_UI_LOCALE, "zh-CN");

    // v0.5.0 uniform first-3-char email masking
    assert.equal(maskEmailPrefix3("alex.chen@example.com"), "ale***@example.com");
    assert.equal(maskEmailPrefix3("abc@example.org"), "ab***@example.org");
    assert.equal(maskEmailPrefix3("ab@example.com"), "a***@example.com");
    assert.equal(maskEmailPrefix3("a@example.com"), "a***@example.com");

    // `U37`: `normalizeUiLocale` matches any `en*` variant
    assert.equal(normalizeUiLocale("en"), "en");
    assert.equal(normalizeUiLocale("en-US"), "en");
    assert.equal(normalizeUiLocale("en-AU"), "en");
    assert.equal(normalizeUiLocale("en_CA"), "en");
    assert.equal(normalizeUiLocale("zh-CN"), "zh-CN");
    assert.equal(normalizeUiLocale("fr-FR"), "zh-CN");
    assert.equal(normalizeUiLocale(undefined), "zh-CN");

    // `U14`: Exact parity with `QUOTA_ALERT_TIERS` from `@agy-family-control/core`
    assert.equal(getAlertTierMeta(75, "zh-CN").label, `L1 ${QUOTA_ALERT_TIERS.L1_ABUNDANT.labelZh}`);
    assert.equal(getAlertTierMeta(40, "zh-CN").label, `L2 ${QUOTA_ALERT_TIERS.L2_STEADY.labelZh}`);
    assert.equal(getAlertTierMeta(40, "en").label, `L2 ${QUOTA_ALERT_TIERS.L2_STEADY.labelEn}`);
    assert.equal(getAlertTierMeta(25, "zh-CN").label, `L3 ${QUOTA_ALERT_TIERS.L3_NOTICE.labelZh}`);
    assert.equal(getAlertTierMeta(10, "zh-CN").label, `L4 ${QUOTA_ALERT_TIERS.L4_WARNING.labelZh}`);
    assert.equal(getAlertTierMeta(3, "zh-CN").label, `L5 ${QUOTA_ALERT_TIERS.L5_CRITICAL.labelZh}`);
    assert.equal(getAlertTierMeta(1, "zh-CN").creditHardLockActive, true);
    assert.equal(getAlertTierMeta(0, "zh-CN").label, `L6 ${QUOTA_ALERT_TIERS.L6_LOCKED.labelZh}`);
    assert.equal(getAlertTierMeta(50, "en", true).level, 6);

    // 100% zh-CN / en dictionary parity
    const zhKeys = Object.keys(I18N_DICTIONARIES["zh-CN"]).sort();
    const enKeys = Object.keys(I18N_DICTIONARIES.en).sort();
    assert.deepEqual(zhKeys, enKeys);
    for (const k of zhKeys) {
      const zhVal =
        I18N_DICTIONARIES["zh-CN"][k as keyof (typeof I18N_DICTIONARIES)["zh-CN"]];
      const enVal =
        I18N_DICTIONARIES.en[k as keyof typeof I18N_DICTIONARIES.en];
      assert.ok(zhVal.trim().length > 0, `Empty zh-CN translation for ${k}`);
      assert.ok(enVal.trim().length > 0, `Empty en translation for ${k}`);
    }

    // Unified bucket labels (`U14` argon + `U37` o4)
    assert.equal(
      formatBucketLabel("argon-5h", "zh-CN"),
      UNIFIED_ARGON_BUCKET_LABELS.zh.fiveHourTitle,
    );
    assert.equal(
      formatBucketLabel("argon-weekly", "zh-CN"),
      UNIFIED_ARGON_BUCKET_LABELS.zh.weeklyTitle,
    );
    assert.equal(formatBucketLabel("argon-5h", "zh-CN", true), "实验模型 5小时");
    assert.equal(formatBucketLabel("o4-5h", "zh-CN", true), "O4 模型 5小时");

    // Localized countdown & exact reset formatters
    const sampleNow = 1_765_000_000_000;
    assert.equal(formatCountdownLocalized(null, sampleNow, "zh-CN"), "未使用 (满额)");
    assert.equal(formatCountdownLocalized(null, sampleNow, "en"), "Untouched (full)");
    assert.match(
      formatCountdownLocalized(sampleNow + 3 * 3_600_000 + 125_000, sampleNow, "zh-CN"),
      /3小时 02分 05秒/,
    );
    const localMidday = new Date(2026, 11, 10, 12, 0, 0).getTime();
    assert.equal(
      formatExactResetLocalized(new Date(2026, 11, 10, 18, 30, 0).getTime(), localMidday, "zh-CN"),
      "今日 18:30",
    );

    assert.equal(fs.existsSync(distAppHtmlPath), true);
    assert.equal(fs.existsSync(distServerMjsPath), true);

    const html = fs.readFileSync(distAppHtmlPath, "utf8");
    assert.doesNotMatch(html, /Personal 100%|个人直通 100%/, "Personal mode must not imply a full meter");
    const htmlBytes = Buffer.byteLength(html, "utf8");
    assert.ok(htmlBytes > 10_000);
    assert.ok(
      htmlBytes < 512 * 1024 && htmlBytes < MAX_APP_HTML_BYTES,
      `app.html (${htmlBytes} B) must be strictly under 512 KiB and << 10 MiB`,
    );
    assert.ok(html.includes('<html lang="zh-CN">'));

    // Zero external scripts, styles, or CDNs
    assert.equal(/<script\b[^>]*\bsrc\s*=\s*["']https?:\/\//i.test(html), false);
    assert.equal(/<link\b[^>]*\bhref\s*=\s*["']https?:\/\//i.test(html), false);
    assert.equal(/@import\s+(?:url\()?["']?https?:\/\//i.test(html), false);
    for (const forbiddenCdn of [
      "fonts.googleapis.com",
      "fonts.gstatic.com",
      "unpkg.com",
      "esm.sh",
      "cdn.jsdelivr.net",
      "cdnjs.cloudflare.com",
    ]) {
      assert.equal(html.toLowerCase().includes(forbiddenCdn), false);
    }

    // Verify v0.5.0 UI markers: light media query, color-mix, privacy blur, scrollable tabs,
    // adaptive SVG emblem, real-time family roster & permissions/tags UI, collapsible more-ops, zero raw emoji chrome
    assert.ok(html.includes("prefers-color-scheme: light"));
    assert.ok(html.includes("color-mix("));
    assert.ok(html.includes("fc-privacy-blur"));
    assert.ok(html.includes("overflow-x: auto"));
    assert.ok(html.includes("fc-emblem"));
    assert.equal(html.includes("data:image/jpeg;base64,"), false);
    assert.ok(html.includes("0.9.2"));
    assert.ok(html.includes("family-control://quota/current"));
    assert.ok(html.includes("Zero-Credit-Burn"));
    assert.ok(html.includes("Generic Webhook"));
    assert.ok(html.includes("Telegram Bot"));

    // v0.5.0 Family Roster, Permissions, Online/Install, Integrity & Collapsible More-Ops
    for (const requiredMarker of [
      "ui_get_roster",
      "家庭成员",
      "Antigravity AI",
      "Google One 云盘",
      "YouTube Premium",
      "Gemini Pro/Ultra",
      "Play 家庭媒体库",
      "近期活跃",
      "插件运行状态待确认",
      "仅本面板收起",
      "无安装记录",
      "插件被修改",
      "本地状态校验异常",
      "Hook 异常",
      "换号实时隔离中",
      "fc-more-ops",
      "更多诊断与运维",
    ]) {
      assert.ok(
        html.includes(requiredMarker),
        `app.html must contain v0.5.0 marker "${requiredMarker}"`,
      );
    }

    // v0.5.0 Removals: ZERO Tier 3, ZERO switch blocker essays, ZERO reportingPaused bypass button
    for (const forbiddenLegacy of [
      "Windows 合规切号实时安全预检",
      "当前切号阻塞提示",
      "申请解锁 Tier 3",
      "tier3UnlockArmed",
      "presence/*.lock",
      "toggle-reporting-paused",
      "ui_toggle_reporting_paused",
      "暂停上报",
    ]) {
      assert.equal(
        html.includes(forbiddenLegacy),
        false,
        `app.html must NOT contain removed legacy string "${forbiddenLegacy}"`,
      );
    }

    for (const forbiddenEmoji of ["✅", "❌", "📊", "🟢", "⚠"]) {
      assert.equal(
        html.includes(forbiddenEmoji),
        false,
        `app.html must not contain raw emoji chrome "${forbiddenEmoji}"`,
      );
    }

    // Build hardening: no .map files emitted alongside dist/mcp-app/server.mjs or app.html
    assert.equal(fs.existsSync(`${distServerMjsPath}.map`), false);
    assert.equal(fs.existsSync(`${distAppHtmlPath}.map`), false);

    // Sidecar & HUD v0.5.0 contract: version 0.5.0, no 4-check preflight blocking modal, lightweight watcher present
    const hudClientSrc = fs.readFileSync(
      path.join(repoRoot, "sidecars", "monitor", "composer-hud-client.js"),
      "utf8",
    );
    assert.ok(hudClientSrc.includes("HUD_VERSION = '0.9.2'"));
    assert.equal(hudClientSrc.includes("renderSwitchPreflightModal"), false);
    assert.equal(hudClientSrc.includes("pfCheckLocks"), false);
    assert.ok(hudClientSrc.includes("triggerOfficialAccountMenu"));

    const sidecarMainSrc = fs.readFileSync(
      path.join(repoRoot, "sidecars", "monitor", "main.mjs"),
      "utf8",
    );
    assert.ok(sidecarMainSrc.includes("SIDECAR_VERSION = '0.9.2'"));
    assert.ok(sidecarMainSrc.includes("startLightweightIdentityWatcher"));
  });

  it("2. registers v0.5.0 server, ui_get_roster (app-only), removes ui_toggle_reporting_paused, and enforces visibility/length caps", async () => {
    const vault = new InMemoryVaultProvider();
    const runtime = new FallbackLocalRuntimeAdapter({
      pluginDataDir,
      localAppDataDir,
      vaultProvider: vault,
    });

    const { server } = await createFamilyControlMcpServer({
      runtime,
      pluginDataDir,
      localAppDataDir,
      appHtmlPath: distAppHtmlPath,
    });

    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "test-host", version: "1.0.0" });
    await Promise.all([
      server.connect(serverTransport),
      client.connect(clientTransport),
    ]);

    try {
      // Version check
      assert.equal(client.getServerVersion()?.version, "0.9.2");

      const { tools } = await client.listTools();
      assert.equal(
        tools.length,
        MODEL_VISIBLE_TOOL_NAMES.length + UI_ONLY_TOOL_NAMES.length,
      );
      assert.ok(
        tools.some((item) => item.name === "ui_get_roster"),
        "ui_get_roster must be registered",
      );
      assert.equal(
        tools.some((item) => item.name === "ui_toggle_reporting_paused"),
        false,
        "ui_toggle_reporting_paused bypass tool must be removed",
      );

      for (const modelToolName of MODEL_VISIBLE_TOOL_NAMES) {
        const tool = tools.find((item) => item.name === modelToolName);
        assert.ok(tool, `Model-visible tool ${modelToolName} missing`);
        const fullName = `${MCP_PLUGIN_TOOL_PREFIX}${tool.name}`;
        assert.ok(
          fullName.length <= 46,
          `Model-visible tool "${fullName}" (${fullName.length}) exceeds 46 chars`,
        );
        const vis =
          (tool._meta as { ui?: { visibility?: string[] } } | undefined)?.ui
            ?.visibility ?? ["model", "app"];
        assert.equal(vis.includes("model"), true);
      }

      for (const uiToolName of UI_ONLY_TOOL_NAMES) {
        const tool = tools.find((item) => item.name === uiToolName);
        assert.ok(tool, `UI-only tool ${uiToolName} missing`);
        const fullName = `${MCP_PLUGIN_TOOL_PREFIX}${tool.name}`;
        assert.ok(
          fullName.length <= 64,
          `UI-only tool "${fullName}" (${fullName.length}) exceeds 64 chars`,
        );
        const vis = (
          tool._meta as { ui?: { visibility?: string[] } } | undefined
        )?.ui?.visibility;
        assert.deepEqual(vis, ["app"]);
      }

      // Verify `U09`: aux_pane title renamed to "家庭配额控制"
      const panelTool = tools.find((item) => item.name === "panel");
      assert.ok(panelTool);
      const panelMeta = panelTool._meta as Record<string, unknown>;
      const agyUi = panelMeta["com.google.antigravity/ui"] as {
        entrypoints: Array<{ type: string; title: string }>;
      };
      const auxEp = agyUi.entrypoints.find((e) => e.type === "aux_pane");
      assert.ok(auxEp);
      assert.equal(auxEp.title, "家庭配额控制");
      assert.equal(
        agyUi.entrypoints.some((e) => e.type === "global"),
        true,
      );

      // Verify both UI resource and read-only `family-control://quota/current` resource (`N-07`)
      const { resources } = await client.listResources();
      const appRes = resources.find((r) => r.uri === APP_RESOURCE_URI);
      const quotaRes = resources.find((r) => r.uri === QUOTA_CURRENT_RESOURCE_URI);
      assert.ok(appRes);
      assert.equal(appRes.mimeType, RESOURCE_MIME_TYPE);
      assert.ok(quotaRes);
      assert.equal(quotaRes.mimeType, "application/json");

      const readQuota = await client.readResource({ uri: QUOTA_CURRENT_RESOURCE_URI });
      const first = readQuota.contents[0]!;
      assert.ok("text" in first && typeof first.text === "string");
      const parsedQuota = JSON.parse(first.text) as Record<string, unknown>;
      assert.equal(parsedQuota.schemaVersion, 2);
      assert.doesNotThrow(() => assertZeroForbiddenOutboundData(parsedQuota, "$.quotaRes"));
    } finally {
      await client.close();
      await server.close();
    }
  });

  it("3. enforces B-28 LLM data isolation, B-22 Prompt Credits preservation, new model tools & new UI-private tools", async () => {
    const mockFetch: typeof globalThis.fetch = async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/healthz")) {
        return new Response(JSON.stringify({ ok: true, version: "0.7.0" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    };

    const vault = new InMemoryVaultProvider();
    const runtime = new FallbackLocalRuntimeAdapter({
      pluginDataDir,
      localAppDataDir,
      vaultProvider: vault,
      fetchImpl: mockFetch,
    });

    const nowMs = Date.now();
    // Seed snapshot WITH Paid Prompt Credits + Flow Credits (must keep Prompt Credits `B-22` and strip Flow!)
    const seededSnapshot = QuotaStateSnapshotSchema.parse({
      schemaVersion: 2,
      locale: "zh-CN",
      updatedAtMs: nowMs,
      lsVersion: "2.41.0",
      mode: "authorized_family",
      activeAccountBlindId: "a".repeat(64),
      confirmedAccountFingerprint: "a".repeat(64),
      pendingSwitch: false,
      zeroCreditBurnEnabled: true,
      economyAutopilotEnabled: false,
      economyAutoActivateBelowPpm: 150_000,
      economyTargetModel: "gemini-3-5-pro",
      swarmPreflightMinRemainingPpm: 200_000,
      softWarn80Ppm: 800_000,
      sprintWarn95Ppm: 950_000,
      hardBlock100Ppm: 1_000_000,
      runawayLoopHardCapPpm: 1_050_000,
      credits: {
        userTierId: "pro",
        userTierName: "Google AI Pro",
        availablePromptCredits: 500,
        availableFlowCredits: 1200,
        monthlyPromptCredits: 1000,
        monthlyFlowCredits: 2400,
      },
      bindingBucketId: "3p-5h",
      burnRateByBucket: {
        "3p-5h": {
          bucketId: "3p-5h",
          estBurnPpmPerMin: 9_000,
          projectedExhaustAtMs: nowMs + 20 * 60_000,
          minutesToExhaust: 20,
          willExhaustBeforeReset: true,
          sampleCount: 5,
        },
      },
      buckets: [
        {
          bucketId: "gemini-5h",
          displayName: "Gemini (5h)",
          groupName: "Gemini",
          window: "5h",
          remainingFraction: 0.84,
          remainingPpm: 840_000,
          resetTimeIso: new Date(nowMs + 3 * 3_600_000).toISOString(),
          resetAtMs: nowMs + 3 * 3_600_000,
          untouched: false,
          likelyReset: false,
        },
        {
          bucketId: "3p-5h",
          displayName: "Claude & 3P (5h)",
          groupName: "Claude / 3P",
          window: "5h",
          remainingFraction: 0.18,
          remainingPpm: 180_000,
          resetTimeIso: new Date(nowMs + 75 * 60_000).toISOString(),
          resetAtMs: nowMs + 75 * 60_000,
          untouched: false,
          likelyReset: false,
        },
      ],
      myBucketBudgets: [],
      peerActiveLeases: [
        {
          leaseId: "11111111-2222-4333-8444-555555555555",
          bucketId: "3p-5h",
          workloadKind: "heavy_swarm",
          estBurnPpmPerMin: 9_000,
          expiresAtMs: nowMs + 120_000,
          e2eeHintBlob: null,
        },
      ],
    });
    atomicWriteFileSync(
      path.join(pluginDataDir, "quota-state.json"),
      JSON.stringify(seededSnapshot, null, 2),
    );

    // Seed local-only account profiles with deterministic `deriveLocalProfileKey` keys
    const activeKey = deriveLocalProfileKey("secret.alex@example.com");
    const standbyKey = deriveLocalProfileKey("standby@example.org");
    atomicWriteFileSync(
      path.join(pluginDataDir, "account-profiles.json"),
      JSON.stringify(
        {
          version: 1,
          activeProfileKey: activeKey,
          updatedAtMs: nowMs,
          profiles: [
            {
              profileKey: activeKey,
              displayName: "SECRET_LOCAL_NAME",
              email: "secret.alex@example.com",
              planTier: "AI Ultra",
              alias: "SECRET_FAMILY_ALIAS",
              isFamilyAccount: true,
              mode: "authorized_family",
              needsRelogin: false,
              syncedAtMs: nowMs,
              buckets: [
                { bucketId: "gemini-5h", window: "5h", remainingPpm: 840_000, resetAtMs: nowMs + 3_600_000 },
              ],
            },
            {
              profileKey: standbyKey,
              displayName: "Standby User",
              email: "standby@example.org",
              planTier: "AI Pro",
              alias: "Standby",
              isFamilyAccount: false,
              mode: "personal_bypass",
              needsRelogin: false,
              syncedAtMs: nowMs - 60_000,
              buckets: [],
            },
          ],
        },
        null,
        2,
      ),
    );

    // Seed sidecar-heartbeat.json with honest passive-CDP `hudAttached: true`
    atomicWriteFileSync(
      path.join(pluginDataDir, "sidecar-heartbeat.json"),
      JSON.stringify({
        pid: process.pid,
        version: "0.7.0",
        heartbeatMs: nowMs,
        hudAttached: true,
        activeTargets: 2,
      }),
    );

    const { server } = await createFamilyControlMcpServer({
      runtime,
      pluginDataDir,
      localAppDataDir,
      userHomeDir: tempRootDir,
      appDataDir: localAppDataDir,
      appHtmlPath: distAppHtmlPath,
      fetchImpl: mockFetch,
      liveHudBridgeProvider: () => ({
        isAttached: () => true,
        getAttachedTargetCount: () => 3,
      }),
    });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "test-v04", version: "1.0.0" });
    await Promise.all([
      server.connect(serverTransport),
      client.connect(clientTransport),
    ]);

    try {
      // (A) `B-28`: Model-visible `panel` strips `accountProfiles` COMPLETELY!
      const panelRes = await client.callTool({ name: "panel", arguments: {} });
      assert.notEqual(panelRes.isError, true);
      const panelData = panelRes.structuredContent as Record<string, unknown>;
      assert.equal("accountProfiles" in panelData, false, "panel must strip accountProfiles completely");
      assert.equal("localTelemetry" in panelData, false, "panel must strip localTelemetry");
      const panelJson = JSON.stringify(panelData);
      assert.equal(panelJson.includes("secret.alex@example.com"), false);
      assert.equal(panelJson.includes("SECRET_FAMILY_ALIAS"), false);
      assert.equal(panelJson.includes("SECRET_LOCAL_NAME"), false);

      // (B) `B-22`: Paid Prompt Credits preserved, Flow Credits nulled!
      const snapCredits = (panelData.snapshot as { credits: Record<string, unknown> }).credits;
      assert.equal(snapCredits.availablePromptCredits, 500);
      assert.equal(snapCredits.monthlyPromptCredits, 1000);
      assert.equal(snapCredits.availableFlowCredits, null);
      assert.equal(snapCredits.monthlyFlowCredits, null);

      const statusRes = await client.callTool({ name: "quota_status", arguments: { refresh: false } });
      const statusData = statusRes.structuredContent as {
        credits: { availablePromptCredits: number; availableFlowCredits: null };
        bindingBucketId: string;
        etaMinutes: number | null;
      };
      assert.equal(statusData.credits.availablePromptCredits, 500);
      assert.equal(statusData.credits.availableFlowCredits, null);
      assert.equal(statusData.bindingBucketId, "3p-5h");
      assert.equal(statusData.etaMinutes, 20);

      // (C) `B-28`: UI-private tools (`ui_get_state`, `ui_dry_run_pulse`, `ui_vote_grant`, `ui_request_grant`) keep `accountProfiles[].email`!
      const uiStateRes = await client.callTool({ name: "ui_get_state", arguments: {} });
      const uiState = uiStateRes.structuredContent as {
        accountProfiles: { profiles: Array<{ email: string }> };
      };
      assert.equal(uiState.accountProfiles.profiles[0]?.email, "secret.alex@example.com");

      const dryRunRes = await client.callTool({ name: "ui_dry_run_pulse", arguments: {} });
      assert.notEqual(dryRunRes.isError, true);
      const dryStruct = dryRunRes.structuredContent as {
        dryRunPreview: { envelope: Record<string, unknown> };
        state: { accountProfiles: { profiles: Array<{ email: string }> } };
      };
      assert.doesNotThrow(() => SyncPulseRequestSchema.parse(dryStruct.dryRunPreview.envelope));
      assert.equal(dryStruct.state.accountProfiles.profiles[0]?.email, "secret.alex@example.com");

      // A target survives panel reloads, but never leaves the app-only tool boundary.
      const select = await client.callTool({
        name: "ui_switch_check", arguments: { targetProfile: standbyKey },
      });
      assert.notEqual(select.isError, true);
      const reload = await client.callTool({ name: "ui_get_state", arguments: {} });
      assert.equal((reload.structuredContent as {switchIntent: {target: string}}).switchIntent.target, standbyKey);
      const redacted = await client.callTool({ name: "panel", arguments: {} });
      assert.equal("switchIntent" in (redacted.structuredContent as object), false);
      assert.equal(JSON.stringify(redacted.structuredContent).includes(standbyKey), false);
      const cancel = await client.callTool({ name: "ui_switch_check", arguments: { cancel: true } });
      assert.notEqual(cancel.isError, true);
      const dismissed = await client.callTool({ name: "ui_get_state", arguments: {} });
      assert.equal((dismissed.structuredContent as { switchIntent: unknown }).switchIntent, null);

      // (D) `U33`: `ui_remove_profile` deletes non-active profile safely
      const rmRes = await client.callTool({
        name: "ui_remove_profile",
        arguments: { profileKey: standbyKey, confirmRemove: true },
      });
      assert.notEqual(rmRes.isError, true);
      const rmProfiles = (
        rmRes.structuredContent as { accountProfiles: { profiles: Array<{ profileKey: string }> } }
      ).accountProfiles.profiles;
      assert.equal(rmProfiles.length, 1);

      // (E) New model-visible tools: `budget_preflight`, `swarm_cost_summary`, `lease_manage`
      const preflightRes = await client.callTool({
        name: "budget_preflight",
        arguments: { model: "claude-opus-4-6", workerCount: 4, estimatedDurationMin: 30 },
      });
      assert.notEqual(preflightRes.isError, true);
      const preflight = preflightRes.structuredContent as {
        recommendation: string;
        bindingBucketId: string;
        remainingPct: number;
        etaMinutes: number;
        peerActiveLeases: number;
      };
      assert.equal(preflight.recommendation, "defer");
      assert.equal(preflight.bindingBucketId, "3p-5h");
      assert.equal(preflight.remainingPct, 18);
      assert.equal(preflight.etaMinutes, 20);
      assert.equal(preflight.peerActiveLeases, 1);

      const swarmCostRes = await client.callTool({ name: "swarm_cost_summary", arguments: {} });
      assert.notEqual(swarmCostRes.isError, true);
      assert.doesNotThrow(() =>
        assertZeroForbiddenOutboundData(swarmCostRes.structuredContent, "$.swarmCost"),
      );

      const leaseStatusRes = await client.callTool({
        name: "lease_manage",
        arguments: { action: "status" },
      });
      assert.notEqual(leaseStatusRes.isError, true);
      assert.equal(
        ((leaseStatusRes.structuredContent as { activeLeases: unknown[] }).activeLeases).length,
        1,
      );

      // (F) New UI-private tools: join package parse + `/healthz` test, reporting pause, status card, health doctor, disk scan, safety stats
      const joinUri = encodeJoinPackage({
        endpointUrl: "https://agy-api.example.com",
        familyId: "11111111-2222-4333-8444-555555555555",
        enrollmentCode: "JOIN-CODE-1234567890",
        dashboardUrl: "https://agy.example.com",
      });
      const parseRes = await client.callTool({
        name: "ui_parse_join_package",
        arguments: { raw: joinUri, testConnection: true },
      });
      assert.notEqual(parseRes.isError, true);
      const parsedJoin = parseRes.structuredContent as {
        parsed: { endpointUrl: string; familyId: string; enrollmentCode: string };
        connectionTest: { reachable: boolean; statusCode: number };
      };
      assert.equal(parsedJoin.parsed.endpointUrl, "https://agy-api.example.com");
      assert.equal(parsedJoin.parsed.enrollmentCode, "JOIN-CODE-1234567890");
      assert.equal(parsedJoin.connectionTest.reachable, true);
      assert.equal(parsedJoin.connectionTest.statusCode, 200);

      // Dashboard URL misconfiguration warning
      const dashWarnRes = await client.callTool({
        name: "ui_parse_join_package",
        arguments: { endpointUrl: "https://agy.example.com", testConnection: false },
      });
      assert.equal(
        (dashWarnRes.structuredContent as { likelyDashboardUrl: boolean }).likelyDashboardUrl,
        true,
      );

      const switchRes = await client.callTool({
        name: "switch_check",
        arguments: { targetMode: "family", locale: "zh-CN" },
      });
      assert.notEqual(switchRes.isError, true);
      const switchStruct = switchRes.structuredContent as {
        status: string;
        safeToSwitch: boolean;
        blockers: string[];
      };
      assert.equal(switchStruct.status, "safe");
      assert.equal(switchStruct.safeToSwitch, true);
      assert.equal(switchStruct.blockers.length, 0);

      const cardRes = await client.callTool({
        name: "ui_copy_status_card",
        arguments: { locale: "zh-CN" },
      });
      assert.notEqual(cardRes.isError, true);
      const cardText = (cardRes.structuredContent as { text: string }).text;
      assert.ok(cardText.length > 20);
      assert.doesNotThrow(() => assertZeroForbiddenOutboundData({ cardText }, "$.statusCard"));

      const doctorRes = await client.callTool({
        name: "ui_health_doctor",
        arguments: { checkCloud: false, locale: "zh-CN" },
      });
      assert.notEqual(doctorRes.isError, true);
      const doctorStruct = doctorRes.structuredContent as {
        hudAttached: boolean;
        sidecarHud: { activeTargets: number };
        redactedDiagnosticsJson: string;
      };
      assert.equal(doctorStruct.hudAttached, true);
      assert.equal(doctorStruct.sidecarHud.activeTargets, 3);
      assert.doesNotThrow(() =>
        assertZeroForbiddenOutboundData(
          JSON.parse(doctorStruct.redactedDiagnosticsJson),
          "$.doctor",
        ),
      );

      const diskRes = await client.callTool({ name: "ui_disk_cleanup_scan", arguments: {} });
      assert.notEqual(diskRes.isError, true);
      assert.equal(typeof (diskRes.structuredContent as { totalBytes: number }).totalBytes, "number");

      const safetyRes = await client.callTool({ name: "ui_safety_stats", arguments: {} });
      assert.notEqual(safetyRes.isError, true);
      assert.equal((safetyRes.structuredContent as { localOnly: boolean }).localOnly, true);
    } finally {
      await client.close();
      await server.close();
    }
  });

  it("4. runs REAL non-mock FamilyControlRuntime contract tests for v0.5.0 ui_get_roster (E2EE v2 profile + admin fair violation), grants, handoff, slot-queue & self-erase", async () => {
    const realDataDir = path.join(tempRootDir, "real_rt_data");
    const realAppDataDir = path.join(tempRootDir, "real_rt_appdata");
    fs.mkdirSync(realDataDir, { recursive: true });
    fs.mkdirSync(realAppDataDir, { recursive: true });

    const familyId = "22222222-3333-4444-8555-666666666666";

    const notInstalledBlindId = "d".repeat(64);
    const restrictedAdminBlindId = "e".repeat(64);
    const grantId = "33333333-4444-4555-8666-777777777777";
    const windowResetAtMs = Date.now() + 3 * 3_600_000;
    const passkey = generateFamilyPasskey();
    const secretGrantReason = "REAL_E2EE_REASON_MILESTONE_VERIFY";

    // Pre-encrypt grant reason & v2 member profile blobs using exact family passkey & AAD!
    const derived = await deriveFamilyKeys(passkey, familyId);
    const accountBlindId = await computeAccountBlindId(derived.kBlind,"real.member@example.com");
    fs.mkdirSync(path.join(realAppDataDir,"Antigravity"),{recursive:true});
    fs.writeFileSync(path.join(realAppDataDir,"Antigravity","app_storage.json"), JSON.stringify({"agy.onboarding.lastLoginUsername":"real.member@example.com"}));
    const encryptedReasonBlob = await encryptE2eeBlob(
      derived.kE2ee,
      { reason: secretGrantReason },
      {
        familyId,
        recordType: "grant_note",
        grantId,
        accountBlindId,
        windowResetAtMs,
      },
    );
    const memberProfileV2Blob = await encryptE2eeBlob(
      derived.kE2ee,
      {
        v: 2,
        nickname: "林晨",
        emailMasked: maskEmailPrefix3("alex.chen@example.com"),
        permissions: {
          antigravity: true,
          googleOne: true,
          youtubePremium: false,
          geminiPro: true,
          playFamily: false,
        },
        tags: ["主力开发", "云盘共享"],
      },
      {
        familyId,
        recordType: "member_profile",
        accountBlindId,
      },
    );
    const pendingProfileV2Blob = await encryptE2eeBlob(
      derived.kE2ee,
      {
        v: 2,
        nickname: "周远",
        emailMasked: maskEmailPrefix3("liam.dev@example.org"),
        permissions: {
          antigravity: true,
          googleOne: false,
          youtubePremium: true,
          geminiPro: false,
          playFamily: true,
        },
        tags: ["待装插件"],
      },
      {
        familyId,
        recordType: "member_profile",
        accountBlindId: notInstalledBlindId,
      },
    );

    const hubCalls: Array<{ method: string; url: string; body: Record<string, unknown> | null }> = [];
    let simulateEraseOutage = true;

    const mockHubFetch: typeof globalThis.fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("127.0.0.1") || url.includes("localhost")) {
        if (url.includes("GetUserStatus")) return Response.json({userStatus:{email:"real.member@example.com"}});
        if (url.includes("RetrieveUserQuotaSummary")) return Response.json({response:{groups:[{buckets:[{bucketId:"3p-5h",remainingFraction:0.24}]}]}});
        return Response.json({});
      }
      const method = (init?.method ?? "GET").toUpperCase();
      const bodyStr = typeof init?.body === "string" ? init.body : "";
      const bodyJson = bodyStr ? (JSON.parse(bodyStr) as Record<string, unknown>) : null;
      hubCalls.push({ method, url, body: bodyJson });

      if (url.endsWith("/api/v1/agent/enroll")) {
        return new Response(
          JSON.stringify({ ok: true, familyId, deviceId: bodyJson?.deviceId }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("/api/v1/agent/roster")) {
        return new Response(
          JSON.stringify({
            serverTimeMs: Date.now(),
            familyId,
            policyRevision: 3,
            members: [
              {
                accountBlindId,
                role: "member",
                accessPolicy: "authorized",
                status: "active",
                e2eeProfileBlob: memberProfileV2Blob,
                pluginInstalled: true,
                activeStatus: "installed_online",
                lastSeenMs: Date.now() - 15_000,
                integrityStatus: "verified",
                clientVersion: "0.5.0",
                todayUsage: { stepsCount: 12, totalTokens: 84_000, costMicroUsd: 950_000 },
                liveWindowUsedPct: 18.5,
              },
              {
                accountBlindId: notInstalledBlindId,
                role: "member",
                accessPolicy: "authorized",
                status: "active",
                e2eeProfileBlob: pendingProfileV2Blob,
                pluginInstalled: false,
                activeStatus: "not_installed",
                lastSeenMs: null,
                integrityStatus: "unknown",
                clientVersion: null,
                todayUsage: { stepsCount: 0, totalTokens: 0, costMicroUsd: 0 },
                liveWindowUsedPct: null,
              },
            ],
            reconciliation: [
              {
                bucketId: "3p-5h",
                officialUsedPct: 50,
                reportedTotalUsedPct: 20,
                unattributedGapPct: 30,
                ghostDropPct: 0,
                status: "alert_unattributed",
                suspectCount: 1,
                authorizedNotInstalledBlindIds: [notInstalledBlindId],
                authorizedOfflineOrSuspectBlindIds: [],
                restrictedViolationBlindIds: [],
                analysisSeverity: "critical_unattributed",
              },
            ],
            unmonitoredAnalysis: {
              analysisSeverity: "critical_unattributed",
              authorizedNotInstalledBlindIds: [notInstalledBlindId],
              authorizedOfflineOrSuspectBlindIds: [],
              restrictedViolationBlindIds: [],
              worstBucketId: "3p-5h",
              officialUsedPct: 50,
              reportedTotalUsedPct: 20,
              unattributedGapPct: 30,
              ghostDropPct: 0,
            },
            recentViolations: [
              {
                alertId: "vio-admin-01",
                accountBlindId: restrictedAdminBlindId,
                actorRole: "admin",
                violationKind: "restricted_usage_attempt",
                bucketId: "3p-5h",
                detailCode: "admin_restricted_block",
                occurredAtMs: Date.now() - 5_000,
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("/api/v1/agent/grants")) {
        return new Response(
          JSON.stringify({
            grants: [
              {
                grantId,
                accountBlindId,
                requesterAccountBlindId: accountBlindId,
                bucketId: "3p-5h",
                bucketOfficialRemainingPpm: 240_000,
                windowResetAtMs,
                extraPpm: 200_000,
                status: "pending",
                e2eeReasonBlob: encryptedReasonBlob,
                approveCount: 1,
                rejectCount: 0,
                requiredApprovals: 2,
                eligibleVoterCount: 3,
                myVote: null,
                expiresAtMs: windowResetAtMs,
                quorumMode: "active_24h",
                createdAtMs: Date.now() - 30_000,
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/api/v1/agent/grant-vote")) {
        return new Response(
          JSON.stringify({
            ok: true,
            grantId: bodyJson?.grantId,
            status: "approved",
            approveCount: 2,
            rejectCount: 0,
            requiredApprovals: 2,
            eligibleVoterCount: 3,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/api/v1/agent/grant-withdraw")) {
        return new Response(
          JSON.stringify({ ok: true, grantId: bodyJson?.grantId, status: "withdrawn" }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/api/v1/agent/web-handoff")) {
        return new Response(
          JSON.stringify({
            ok: true,
            handoffToken: "tok-pinless-5min-xyz",
            expiresAtMs: Date.now() + 300_000,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/api/v1/sync/pulse")) {
        return new Response(
          JSON.stringify({
            serverTimeMs: Date.now(),
            accountMatched: true,
            accessPolicy: "authorized",
            policyRevision: 1,
            ack: { inserted: 0, updated: 0, unchanged: 0 },
            myBucketBudgets: [],
            peerActiveLeases: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/api/v1/agent/identity-probe")) {
        return new Response(
          JSON.stringify({
            ok: true,
            accountMatched: true,
            accessPolicy: "authorized",
            serverTimeMs: Date.now(),
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("/api/v1/agent/slot-queue")) {
        if (method === "POST") {
          return new Response(
            JSON.stringify({
              ok: true,
              queueId: "44444444-5555-4666-8777-888888888888",
              slotQueue: [
                {
                  queueId: "44444444-5555-4666-8777-888888888888",
                  accountBlindId,
                  bucketId: "3p-5h",
                  workloadKind: "heavy_swarm",
                  status: "reserved",
                  reservedFromMs: Date.now(),
                  reservedUntilMs: Date.now() + 30 * 60_000,
                  isOwn: true,
                },
              ],
              serverTimeMs: Date.now(),
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        return new Response(
          JSON.stringify({ slotQueue: [], serverTimeMs: Date.now() }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/api/v1/agent/self-erase")) {
        if (simulateEraseOutage) {
          return new Response(JSON.stringify({ error: "hub_unavailable" }), {
            status: 503,
            headers: { "Content-Type": "application/json" },
          });
        }
        return new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    };

    const vault = new InMemoryVaultProvider();
    const realCoreRuntime = new FamilyControlRuntime({
      pluginDataDir: realDataDir,
      env: {ANTIGRAVITY_LS_ADDRESS:"127.0.0.1:48101",ANTIGRAVITY_CSRF_TOKEN:"test"},
      localAppDataDir: realAppDataDir,
      userHomeDir: realAppDataDir,
      appDataDir: realAppDataDir,
      vaultProvider: vault,
      fetchImpl: mockHubFetch,
      enableRealtimeWs: false,
    });
    const realAdapter = new CoreRuntimeAdapter(realCoreRuntime);

    const { server } = await createFamilyControlMcpServer({
      runtime: realAdapter,
      pluginDataDir: realDataDir,
      localAppDataDir: realAppDataDir,
      userHomeDir: realAppDataDir,
      appDataDir: realAppDataDir,
      appHtmlPath: distAppHtmlPath,
      fetchImpl: mockHubFetch,
    });

    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "real-rt-test", version: "1.0.0" });
    await Promise.all([
      server.connect(serverTransport),
      client.connect(clientTransport),
    ]);

    try {
      // 1) Enroll via real `FamilyControlRuntime`
      const enrollRes = await client.callTool({
        name: "ui_enroll_hub",
        arguments: {
          endpointUrl: "https://agy-api.example.com",
          dashboardUrl: "https://agy.example.com",
          familyId,
          familyPasskey: passkey,
          enrollmentCode: "REAL-ENROLL-CODE-998877",
        },
      });
      assert.notEqual(enrollRes.isError, true);

      const seededSnap = await realCoreRuntime.getSnapshot();
      assert.equal(seededSnap.mode,"authorized_family");
      assert.equal(seededSnap.activeAccountBlindId,accountBlindId);

      // 1b) v0.5.0: `ui_get_roster` decrypts real AES-256-GCM v2 member profiles (emailMasked, permissions, tags) + fair violations!
      const rosterRes = await client.callTool({ name: "ui_get_roster", arguments: {} });
      assert.notEqual(
        rosterRes.isError,
        true,
        `ui_get_roster failed: ${JSON.stringify(rosterRes.structuredContent)}`,
      );
      const roster = (
        rosterRes.structuredContent as {
          roster: {
            enrolled: boolean;
            members: Array<{
              accountBlindId: string;
              nickname: string;
              emailMasked: string;
              permissions: { antigravity: boolean; googleOne: boolean; youtubePremium: boolean };
              tags: string[];
              activeStatus: string;
              integrityStatus: string;
            }>;
            unmonitoredAnalysis: {
              analysisSeverity: string;
              authorizedNotInstalledBlindIds: string[];
              unattributedGapPct: number;
            } | null;
            recentViolations: Array<{
              actorRole: string;
              violationKind: string;
            }>;
          };
        }
      ).roster;
      assert.equal(roster.enrolled, true);
      assert.equal(roster.members.length, 2);
      const firstMember = roster.members.find((m) => m.accountBlindId === accountBlindId);
      assert.ok(firstMember);
      assert.equal(firstMember.nickname, "林晨");
      assert.equal(firstMember.emailMasked, "ale***@example.com");
      assert.equal(firstMember.permissions.antigravity, true);
      assert.equal(firstMember.permissions.googleOne, true);
      assert.equal(firstMember.permissions.youtubePremium, false);
      assert.deepEqual(firstMember.tags, ["主力开发", "云盘共享"]);
      assert.equal(firstMember.activeStatus, "installed_online");
      assert.equal(firstMember.integrityStatus, "verified");

      const pendingMember = roster.members.find((m) => m.accountBlindId === notInstalledBlindId);
      assert.ok(pendingMember);
      assert.equal(pendingMember.emailMasked, "lia***@example.org");
      assert.equal(pendingMember.activeStatus, "not_installed");

      assert.equal(roster.unmonitoredAnalysis?.analysisSeverity, "critical_unattributed");
      assert.deepEqual(roster.unmonitoredAnalysis?.authorizedNotInstalledBlindIds, [
        notInstalledBlindId,
      ]);
      assert.equal(roster.recentViolations[0]?.actorRole, "admin");
      assert.equal(roster.recentViolations[0]?.violationKind, "restricted_usage_attempt");

      // 2) `B-05` + `U08`: `ui_list_grants` decrypts real AES-256-GCM reason into BOTH `reasonText` and `decryptedReason`!
      const listRes = await client.callTool({ name: "ui_list_grants", arguments: {} });
      assert.notEqual(listRes.isError, true);
      const grants = (
        listRes.structuredContent as {
          grants: Array<{
            grantId: string;
            reasonText: string | null;
            decryptedReason: string | null;
            bucketOfficialRemainingPpm: number;
            quorumMode: string;
          }>;
        }
      ).grants;
      assert.equal(grants.length, 1);
      assert.equal(grants[0]?.grantId, grantId);
      assert.equal(grants[0]?.reasonText, secretGrantReason);
      assert.equal(grants[0]?.decryptedReason, secretGrantReason);
      assert.equal(grants[0]?.bucketOfficialRemainingPpm, 240_000);
      assert.equal(grants[0]?.quorumMode, "active_24h");

      // 3) `B-05` + `B-28`: `ui_vote_grant` hits real `FamilyControlRuntime.voteOnGrant({ grantId, vote })` without crashing!
      const voteRes = await client.callTool({
        name: "ui_vote_grant",
        arguments: { grantId, vote: "approve" },
      });
      assert.notEqual(voteRes.isError, true);
      const voteStruct = voteRes.structuredContent as {
        voteResult: { ok: boolean; status: string; approveCount: number };
        state: { accountProfiles: { profiles: Array<{ email: string }> } };
      };
      assert.equal(voteStruct.voteResult.ok, true);
      assert.equal(voteStruct.voteResult.status, "approved");
      assert.equal(voteStruct.voteResult.approveCount, 2);
      // Verify `B-28`: UI iframe keeps `accountProfiles[].email` after `ui_vote_grant`!
      assert.equal(voteStruct.state.accountProfiles.profiles[0]?.email, "rea***@example.com");
      const voteReq = hubCalls.find((c) => c.url.endsWith("/api/v1/agent/grant-vote"));
      assert.ok(voteReq);
      assert.equal(voteReq.body?.grantId, grantId);
      assert.equal(voteReq.body?.vote, "approve");
      assert.equal(voteReq.body?.voterAccountBlindId, accountBlindId);

      // 4) `ui_withdraw_grant` hits real `FamilyControlRuntime.withdrawGrant(grantId)`
      const wdRes = await client.callTool({
        name: "ui_withdraw_grant",
        arguments: { grantId },
      });
      assert.notEqual(
        wdRes.isError,
        true,
        `ui_withdraw_grant failed: ${JSON.stringify(wdRes.structuredContent)}`,
      );
      assert.equal(
        (wdRes.structuredContent as { withdrawResult: { status: string } }).withdrawResult.status,
        "withdrawn",
      );

      // 5) `B-05` + `U04`: `ui_web_handoff` returns `{ url, expiresAtMs }` with `#handoff=` fragment!
      const handoffRes = await client.callTool({ name: "ui_web_handoff", arguments: {} });
      assert.notEqual(handoffRes.isError, true);
      const handoff = handoffRes.structuredContent as {
        url: string;
        dashboardUrl: string;
        handoffToken: string;
        expiresAtMs: number;
      };
      assert.ok(handoff.url.startsWith("https://agy.example.com/#handoff=tok-pinless-5min-xyz"));
      assert.equal(handoff.handoffToken, "tok-pinless-5min-xyz");
      assert.ok(handoff.expiresAtMs > Date.now());

      // 6) Slot queue reserve via real runtime
      const sqRes = await client.callTool({
        name: "ui_slot_queue_action",
        arguments: { op: "reserve", bucketId: "3p-5h", workloadKind: "heavy_swarm", durationMinutes: 30 },
      });
      assert.notEqual(sqRes.isError, true);
      assert.equal(
        ((sqRes.structuredContent as { slotQueue: unknown[] }).slotQueue).length,
        1,
      );

      // 7) `B-19`: Self-erase retains vault when hub returns 503, then shreds on `forceLocalOnly: true`
      const eraseRetryRes = await client.callTool({
        name: "ui_self_erase",
        arguments: { confirmErase: true },
      });
      assert.notEqual(eraseRetryRes.isError, true);
      const eraseRetry = (
        eraseRetryRes.structuredContent as {
          eraseResult: { remoteErased: boolean; localVaultCleared: boolean; retainedLocalVaultForRetry: boolean };
        }
      ).eraseResult;
      assert.equal(eraseRetry.remoteErased, false);
      assert.equal(eraseRetry.localVaultCleared, false);
      assert.equal(eraseRetry.retainedLocalVaultForRetry, true);
      assert.notEqual(vault.loadFamilyVault(familyId), null);

      const forceEraseRes = await client.callTool({
        name: "ui_self_erase",
        arguments: { confirmErase: true, forceLocalOnly: true },
      });
      assert.notEqual(forceEraseRes.isError, true);
      assert.equal(vault.loadFamilyVault(familyId), null);
    } finally {
      await client.close();
      await server.close();
      realAdapter.close();
    }
  });

  it("reports missing Remote-SSH credentials in both tools without declaring a safe switch", async () => {
    const dir = path.join(tempRootDir, "remote-no-address");
    fs.mkdirSync(dir);
    const adapter = new CoreRuntimeAdapter(new FamilyControlRuntime({
      pluginDataDir: dir, userHomeDir: dir, appDataDir: dir, localAppDataDir: dir,
      env: { ANTIGRAVITY_LS_VERSION: "hub-2.41.1" },
      vaultProvider: new InMemoryVaultProvider(), enableRealtimeWs: false,
    }));
    const { server } = await createFamilyControlMcpServer({
      runtime: adapter, pluginDataDir: dir, userHomeDir: dir, localAppDataDir: dir,
    });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "test-remote", version: "1.0.0" });
    try {
      await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
      const quota = await client.callTool({name:"quota_status", arguments:{refresh:true, locale:"zh-CN"}});
      assert.equal((quota.structuredContent as {identityError:string}).identityError, "remote_ls_auth_missing");
      assert.match(JSON.stringify(quota.content), /Remote-SSH/);
      const check = await client.callTool({name:"switch_check", arguments:{locale:"en"}});
      assert.equal((check.structuredContent as {safeToSwitch:boolean}).safeToSwitch, false);
      assert.match(JSON.stringify(check.content), /remote_ls_auth_missing/);
      assert.doesNotMatch(JSON.stringify(check.content), /READY TO SWITCH/);
    } finally {
      await client.close();
      await server.close();
      adapter.close();
    }
  });

  it("5. boots standalone bundled dist/mcp-app/server.mjs over stdio with v0.5.0 tools & quota resource", async () => {
    const stdioDataDir = path.join(tempRootDir, "stdio_plugin_data");
    const stdioAppDataDir = path.join(tempRootDir, "stdio_local_appdata");
    fs.mkdirSync(stdioDataDir, { recursive: true });
    fs.mkdirSync(stdioAppDataDir, { recursive: true });

    const nodeExe = resolveSafeNodeExecutable();
    const transport = new StdioClientTransport({
      command: nodeExe,
      args: [distServerMjsPath],
      env: {
        PATH: process.env.PATH ?? "",
        SystemRoot: process.env.SystemRoot ?? "C:\\Windows",
        AGY_FC_PLUGIN_ROOT: repoRoot,
        AGY_FC_PLUGIN_DATA: stdioDataDir,
        AGY_FC_DISABLE_HUD_BRIDGE: "1",
        LOCALAPPDATA: stdioAppDataDir,
        APPDATA: stdioAppDataDir,
        USERPROFILE: tempRootDir,
        HOME: tempRootDir,
      },
      stderr: "pipe",
    });

    const client = new Client({ name: "stdio-smoke-test", version: "1.0.0" });
    await client.connect(transport);
    try {
      assert.equal(client.getServerVersion()?.version, "0.9.2");
      const { tools } = await client.listTools();
      assert.equal(
        tools.length,
        MODEL_VISIBLE_TOOL_NAMES.length + UI_ONLY_TOOL_NAMES.length,
      );

      const htmlRes = await client.readResource({ uri: APP_RESOURCE_URI });
      assert.equal(htmlRes.contents[0]?.mimeType, RESOURCE_MIME_TYPE);

      const quotaRes = await client.readResource({ uri: QUOTA_CURRENT_RESOURCE_URI });
      assert.equal(quotaRes.contents[0]?.mimeType, "application/json");

      const callZh = await client.callTool({ name: "panel", arguments: {} });
      assert.notEqual(callZh.isError, true);
      assert.equal((callZh.structuredContent as { locale: string }).locale, "zh-CN");
      assert.equal("accountProfiles" in (callZh.structuredContent as Record<string, unknown>), false);

      const preflightRes = await client.callTool({ name: "budget_preflight", arguments: {} });
      assert.notEqual(preflightRes.isError, true);

      const callEn = await client.callTool({
        name: "ui_set_policy",
        arguments: { locale: "en" },
      });
      assert.notEqual(callEn.isError, true);
      assert.equal((callEn.structuredContent as { locale: string }).locale, "en");
    } finally {
      await client.close();
    }
  });

  it("6. differentiates multi-device roster integrity attribution (this PC verified vs secondary device outdated/flagged, online device counts, and state_tampered danger)", () => {
    const myBlind = "a".repeat(64);
    const peerBlind = "b".repeat(64);

    assert.ok(compareClientSemver("0.7.9", "0.8.0") < 0);
    assert.equal(compareClientSemver("v0.8.0", "0.8.0"), 0);
    assert.ok(compareClientSemver("0.8.1", "0.8.0") > 0);

    // 1) Own active seat: current PC is verified v0.8.0, secondary machine reported v0.7.9 mismatch/unknown -> amber warn (NOT red danger!), reassuring self multi-device note + online device count
    const selfMultiZh = evaluateRosterMemberCardPresentation({
      locale: "zh-CN",
      appVersion: "0.8.0",
      activeAccountBlindId: myBlind,
      localIntegrityStatus: "verified",
      member: {
        accountBlindId: myBlind,
        pluginInstalled: true,
        activeStatus: "installed_online",
        integrityStatus: "mismatch",
        clientVersion: "0.7.9",
        activeDeviceCount: 3,
        latestClientVersion: "0.8.0",
        issueOnOtherDevice: true,
        antigravityPermitted: true,
        stepsToday: 18,
      },
    });
    assert.equal(selfMultiZh.isDangerCard, false);
    assert.equal(selfMultiZh.isWarnCard, true);
    assert.equal(selfMultiZh.cardExtraCls, " fc-roster-card-warn");
    assert.equal(selfMultiZh.badgeVariant, "warning");
    assert.equal(selfMultiZh.displayVersion, "0.8.0");
    assert.equal(selfMultiZh.runtimeStatusLine, "在线 · 3 台设备 · 今日步骤 18");
    assert.match(selfMultiZh.multiDeviceNote ?? "", /本机 v0\.8\.0 已校验 · 另一台设备异常\/待更新 \(v0\.7\.9\)/);

    const selfMultiEn = evaluateRosterMemberCardPresentation({
      locale: "en",
      appVersion: "0.8.1",
      activeAccountBlindId: myBlind,
      localIntegrityStatus: "verified",
      member: {
        accountBlindId: myBlind,
        pluginInstalled: true,
        activeStatus: "installed_online",
        integrityStatus: "unknown",
        clientVersion: "0.7.9",
        activeDeviceCount: 2,
        antigravityPermitted: true,
        stepsToday: 7,
      },
    });
    assert.equal(selfMultiEn.isDangerCard, false);
    assert.equal(selfMultiEn.cardExtraCls, " fc-roster-card-warn");
    assert.equal(selfMultiEn.badgeLabel, "Other device outdated");
    assert.equal(selfMultiEn.runtimeStatusLine, "Online · 2 devices · Steps today 7");
    assert.match(
      selfMultiEn.multiDeviceNote ?? "",
      /This device v0\.8\.1 verified · Another device needs update\/check \(v0\.7\.9\)/,
    );

    // 2) Single-device older client with `integrityStatus: "unknown"` -> `旧版待更新 v0.7.9` / `Update needed v0.7.9` (never "插件被修改")
    const outdatedZh = evaluateRosterMemberCardPresentation({
      locale: "zh-CN",
      appVersion: "0.8.1",
      activeAccountBlindId: myBlind,
      localIntegrityStatus: "verified",
      member: {
        accountBlindId: peerBlind,
        pluginInstalled: true,
        activeStatus: "installed_idle",
        integrityStatus: "unknown",
        clientVersion: "0.7.9",
        activeDeviceCount: 1,
        antigravityPermitted: true,
        stepsToday: 3,
      },
    });
    assert.equal(outdatedZh.isDangerCard, false);
    assert.equal(outdatedZh.cardExtraCls, " fc-roster-card-warn");
    assert.equal(outdatedZh.badgeLabel, "旧版待更新 v0.7.9");
    assert.equal(outdatedZh.displayVersion, null);
    assert.equal(outdatedZh.runtimeStatusLine, "后台待机 · 今日步骤 3");

    // 3) Current-device `mismatch` or any `state_tampered` MUST stay red `fc-roster-card-danger`
    const tamperedSelf = evaluateRosterMemberCardPresentation({
      locale: "zh-CN",
      appVersion: "0.8.1",
      activeAccountBlindId: myBlind,
      localIntegrityStatus: "verified",
      member: {
        accountBlindId: myBlind,
        pluginInstalled: true,
        activeStatus: "installed_online",
        integrityStatus: "state_tampered",
        clientVersion: "0.8.1",
        issueOnOtherDevice: true,
        antigravityPermitted: true,
        stepsToday: 5,
      },
    });
    assert.equal(tamperedSelf.isDangerCard, true);
    assert.equal(tamperedSelf.cardExtraCls, " fc-roster-card-danger");
    assert.equal(tamperedSelf.badgeVariant, "danger");

    const singleMismatch = evaluateRosterMemberCardPresentation({
      locale: "zh-CN",
      appVersion: "0.8.1",
      activeAccountBlindId: myBlind,
      localIntegrityStatus: "mismatch",
      member: {
        accountBlindId: myBlind,
        pluginInstalled: true,
        activeStatus: "installed_online",
        integrityStatus: "mismatch",
        clientVersion: "0.8.1",
        antigravityPermitted: true,
        stepsToday: 5,
      },
    });
    assert.equal(singleMismatch.isDangerCard, true);
    assert.equal(singleMismatch.cardExtraCls, " fc-roster-card-danger");
    assert.equal(singleMismatch.badgeLabel, "插件被修改");
  });
});
