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
  atomicWriteFileSync,
  generateFamilyPasskey,
  InMemoryVaultProvider,
  QuotaStateSnapshotSchema,
  resolveSafeNodeExecutable,
  safeRemoveRecursiveSync,
  SyncPulseRequestSchema,
} from "@agy-family-control/core";
import { FallbackLocalRuntimeAdapter } from "../src/runtime-adapter.ts";
import {
  createFamilyControlMcpServer,
  MAX_APP_HTML_BYTES,
  MODEL_VISIBLE_TOOL_NAMES,
  UI_ONLY_TOOL_NAMES,
} from "../src/server.ts";
import { APP_RESOURCE_URI, MCP_PLUGIN_TOOL_PREFIX } from "../src/types.ts";
import {
  DEFAULT_UI_LOCALE,
  formatBucketLabel,
  formatCountdownLocalized,
  formatExactResetLocalized,
  I18N_DICTIONARIES,
} from "../src/ui/i18n.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..", "..", "..");
const distAppHtmlPath = path.join(repoRoot, "dist", "mcp-app", "app.html");
const distServerMjsPath = path.join(repoRoot, "dist", "mcp-app", "server.mjs");

describe("@agy-family-control/mcp-app Bilingual (zh-CN Default + zh-CN/EN Switch) Suite", () => {
  let tempRootDir = "";
  let pluginDataDir = "";
  let localAppDataDir = "";

  before(() => {
    tempRootDir = fs.mkdtempSync(
      path.join(os.tmpdir(), "agy-fc-mcp-app-test-"),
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

  it("1. verifies single-file dist/mcp-app/app.html (<10 MiB, zh-CN default, 100% zh-CN/EN key parity, 0 external CDNs)", () => {
    assert.equal(DEFAULT_UI_LOCALE, "zh-CN");

    const zhKeys = Object.keys(I18N_DICTIONARIES["zh-CN"]).sort();
    const enKeys = Object.keys(I18N_DICTIONARIES.en).sort();
    assert.deepEqual(
      zhKeys,
      enKeys,
      "zh-CN and en dictionaries must have 100% identical key sets",
    );
    for (const k of zhKeys) {
      const zhVal =
        I18N_DICTIONARIES["zh-CN"][k as keyof (typeof I18N_DICTIONARIES)["zh-CN"]];
      const enVal =
        I18N_DICTIONARIES.en[k as keyof typeof I18N_DICTIONARIES.en];
      assert.ok(zhVal.trim().length > 0, `Empty zh-CN translation for ${k}`);
      assert.ok(enVal.trim().length > 0, `Empty en translation for ${k}`);
    }

    // Verify localized countdown formatter
    const sampleNow = 1_765_000_000_000;
    assert.equal(
      formatCountdownLocalized(null, sampleNow, "zh-CN"),
      "未使用 (满额)",
    );
    assert.equal(
      formatCountdownLocalized(null, sampleNow, "en"),
      "Untouched (full)",
    );
    assert.match(
      formatCountdownLocalized(sampleNow + 3 * 3_600_000 + 125_000, sampleNow, "zh-CN"),
      /3小时 02分 05秒/,
    );
    assert.match(
      formatCountdownLocalized(sampleNow + 3 * 3_600_000 + 125_000, sampleNow, "en"),
      /3h 02m 05s/,
    );

    // Verify human-readable bilingual bucket names & exact local reset helper
    assert.equal(
      formatBucketLabel("gemini-5h", "zh-CN"),
      "Gemini 模型 · 5小时限额",
    );
    assert.equal(
      formatBucketLabel("3p-weekly", "zh-CN"),
      "Claude / GPT 第三方模型 · 周限额（7天滚动）",
    );
    assert.equal(
      formatBucketLabel("3p-5h", "en"),
      "Claude / GPT · 5-Hour Limit",
    );
    assert.equal(formatBucketLabel("3p-5h", "zh-CN", true), "Claude/GPT 5小时");
    assert.equal(formatBucketLabel("argon-weekly", "zh-CN"), "前沿实验模型 · 周限额（7天滚动）");
    assert.equal(formatExactResetLocalized(null, sampleNow, "zh-CN"), "");
    const localMidday = new Date(2026, 11, 10, 12, 0, 0).getTime();
    assert.equal(
      formatExactResetLocalized(new Date(2026, 11, 10, 18, 30, 0).getTime(), localMidday, "zh-CN"),
      "今日 18:30",
    );
    assert.equal(
      formatExactResetLocalized(new Date(2026, 11, 11, 2, 35, 0).getTime(), localMidday, "zh-CN"),
      "次日 02:35",
    );
    assert.equal(
      formatExactResetLocalized(new Date(2026, 11, 11, 2, 35, 0).getTime(), localMidday, "en"),
      "Tomorrow 02:35",
    );

    assert.equal(
      fs.existsSync(distAppHtmlPath),
      true,
      "dist/mcp-app/app.html must exist",
    );
    assert.equal(
      fs.existsSync(distServerMjsPath),
      true,
      "dist/mcp-app/server.mjs must exist",
    );

    const html = fs.readFileSync(distAppHtmlPath, "utf8");
    const htmlBytes = Buffer.byteLength(html, "utf8");

    assert.ok(htmlBytes > 10_000, "app.html should contain full bundled UI");
    assert.ok(
      htmlBytes < 512 * 1024 && htmlBytes < MAX_APP_HTML_BYTES,
      `app.html (${htmlBytes} B) must be strictly under 0.5 MiB`,
    );
    assert.ok(
      html.includes('<html lang="zh-CN">'),
      "app.html must default to <html lang=\"zh-CN\"> for zero-flash Chinese initial load",
    );

    // Zero external script, stylesheet, @import, Google Fonts, unpkg, esm.sh, jsdelivr, or cloudflare CDN links
    assert.equal(
      /<script\b[^>]*\bsrc\s*=\s*["']https?:\/\//i.test(html),
      false,
      "app.html must contain 0 external https:// <script src=...> tags",
    );
    assert.equal(
      /<link\b[^>]*\bhref\s*=\s*["']https?:\/\//i.test(html),
      false,
      "app.html must contain 0 external https:// <link href=...> tags",
    );
    assert.equal(
      /@import\s+(?:url\()?["']?https?:\/\//i.test(html),
      false,
      "app.html must contain 0 external CSS @import URLs",
    );
    for (const forbiddenCdn of [
      "fonts.googleapis.com",
      "fonts.gstatic.com",
      "unpkg.com",
      "esm.sh",
      "cdn.jsdelivr.net",
      "cdnjs.cloudflare.com",
    ]) {
      assert.equal(
        html.toLowerCase().includes(forbiddenCdn),
        false,
        `app.html must not reference external CDN "${forbiddenCdn}"`,
      );
    }

    // Verify both Chinese default strings & English toggle strings + segmented language pill are bundled
    assert.ok(html.includes("--color-background-primary"));
    assert.ok(html.includes("家庭配额与护栏控制"));
    assert.ok(html.includes("注入省流上下文胶囊"));
    assert.ok(html.includes("Inject Token-Saving Context Pill"));
    assert.ok(html.includes("set-locale"));
    assert.ok(html.includes("Zero-Credit-Burn"));
    assert.ok(html.includes("outbound-audit.jsonl"));
    // Verify Slate Instrument Direction 1 tokens, tick-bar classes, embedded dark CNC emblem, and zero raw emoji chrome
    assert.ok(html.includes("#0C0E12"));
    assert.ok(html.includes("#2DD4BF"));
    assert.ok(html.includes("tick-track"));
    assert.ok(html.includes("tick-seg"));
    assert.ok(html.includes("data:image/jpeg;base64,"));
    assert.ok(html.includes("Gemini 4 Neon"));
    for (const forbiddenEmoji of ["✅", "❌", "📊", "🟢", "⚠"]) {
      assert.equal(
        html.includes(forbiddenEmoji),
        false,
        `app.html must not contain raw emoji chrome "${forbiddenEmoji}"`,
      );
    }
  });

  it("2. registers UI resource, <=46-char namespaced tools, 3-surface entrypoints, and strict visibility:['app'] isolation", async () => {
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

    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "test-host", version: "1.0.0" });

    await Promise.all([
      server.connect(serverTransport),
      client.connect(clientTransport),
    ]);

    try {
      const { tools } = await client.listTools();
      const expectedCount =
        MODEL_VISIBLE_TOOL_NAMES.length + UI_ONLY_TOOL_NAMES.length;
      assert.equal(tools.length, expectedCount);

      for (const tool of tools) {
        assert.ok(
          tool.name.length <= 16,
          `Tool short name "${tool.name}" (${tool.name.length}) must be <= 16 chars`,
        );
        const fullNamespaced = `${MCP_PLUGIN_TOOL_PREFIX}${tool.name}`;
        assert.ok(
          fullNamespaced.length <= 46,
          `Namespaced tool "${fullNamespaced}" (${fullNamespaced.length}) must be <= 46 chars`,
        );
      }

      const panelTool = tools.find((t) => t.name === "panel");
      assert.ok(panelTool, "panel tool must be registered");
      const panelMeta = panelTool._meta as Record<string, unknown>;
      const panelUi = panelMeta.ui as {
        resourceUri?: string;
        visibility?: string[];
      };
      assert.equal(panelUi.resourceUri, APP_RESOURCE_URI);
      assert.equal(panelMeta["ui/resourceUri"], APP_RESOURCE_URI);

      const agyUi = panelMeta["com.google.antigravity/ui"] as {
        entrypoints: Array<{ type: string; title: string }>;
      };
      assert.ok(Array.isArray(agyUi.entrypoints));
      assert.equal(
        agyUi.entrypoints.some((e) => e.type === "aux_pane"),
        true,
      );
      assert.equal(
        agyUi.entrypoints.some((e) => e.type === "global"),
        true,
      );

      for (const modelToolName of MODEL_VISIBLE_TOOL_NAMES) {
        const t = tools.find((item) => item.name === modelToolName);
        assert.ok(t);
        const vis =
          (t._meta as { ui?: { visibility?: string[] } } | undefined)?.ui
            ?.visibility ?? ["model", "app"];
        assert.equal(vis.includes("model"), true);
      }

      for (const uiToolName of UI_ONLY_TOOL_NAMES) {
        const t = tools.find((item) => item.name === uiToolName);
        assert.ok(t);
        const vis = (
          t._meta as { ui?: { visibility?: string[] } } | undefined
        )?.ui?.visibility;
        assert.deepEqual(vis, ["app"]);
      }

      const { resources } = await client.listResources();
      const appResource = resources.find((r) => r.uri === APP_RESOURCE_URI);
      assert.ok(appResource);
      assert.equal(appResource.mimeType, RESOURCE_MIME_TYPE);

      const readRes = await client.readResource({ uri: APP_RESOURCE_URI });
      assert.equal(readRes.contents.length, 1);
      const firstContent = readRes.contents[0]!;
      assert.equal(firstContent.uri, APP_RESOURCE_URI);
      assert.equal(firstContent.mimeType, RESOURCE_MIME_TYPE);
      assert.ok(
        "text" in firstContent &&
          typeof firstContent.text === "string" &&
          firstContent.text.includes('<html lang="zh-CN">'),
      );
    } finally {
      await client.close();
      await server.close();
    }
  });

  it("3. defaults to zh-CN, switches zh-CN <-> en via ui_set_policy, and roundtrips all 13 tools with Zero-PII", async () => {
    const networkCalls: Array<{
      url: string;
      method: string;
      bodyText: string;
      headers: Record<string, string>;
    }> = [];

    const mockFetch: typeof globalThis.fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      const method = init?.method ?? "GET";
      const bodyText = typeof init?.body === "string" ? init.body : "";
      const headers = (init?.headers ?? {}) as Record<string, string>;
      networkCalls.push({ url, method, bodyText, headers });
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

    // Seed legacy snapshot WITHOUT `locale` field to prove automatic "zh-CN" default!
    const nowMs = Date.now();
    const seededSnapshot = QuotaStateSnapshotSchema.parse({
      schemaVersion: 2,
      updatedAtMs: nowMs,
      lsVersion: "2.38.4",
      mode: "local_only",
      activeAccountBlindId: "a".repeat(64),
      confirmedAccountFingerprint: "a".repeat(64),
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
      credits: {
        userTierId: "pro",
        userTierName: "Google AI Pro",
        availablePromptCredits: 500,
        availableFlowCredits: 1200,
        monthlyPromptCredits: 500,
        monthlyFlowCredits: 1200,
      },
      buckets: [
        {
          bucketId: "gemini-5h",
          displayName: "Gemini Pro & Flash (5h)",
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
          bucketId: "gemini-weekly",
          displayName: "Gemini Pro & Flash (7d)",
          groupName: "Gemini",
          window: "7d",
          remainingFraction: 0.78,
          remainingPpm: 780_000,
          resetTimeIso: new Date(nowMs + 4 * 86_400_000).toISOString(),
          resetAtMs: nowMs + 4 * 86_400_000,
          untouched: false,
          likelyReset: false,
        },
        {
          bucketId: "3p-5h",
          displayName: "Claude & 3P Models (5h)",
          groupName: "Claude / 3P",
          window: "5h",
          remainingFraction: 0.18,
          remainingPpm: 180_000,
          resetTimeIso: new Date(nowMs + 75 * 60_000).toISOString(),
          resetAtMs: nowMs + 75 * 60_000,
          untouched: false,
          likelyReset: false,
        },
        {
          bucketId: "3p-weekly",
          displayName: "Claude & 3P Models (7d)",
          groupName: "Claude / 3P",
          window: "7d",
          remainingFraction: 0.32,
          remainingPpm: 320_000,
          resetTimeIso: new Date(nowMs + 5.5 * 86_400_000).toISOString(),
          resetAtMs: nowMs + 5.5 * 86_400_000,
          untouched: false,
          likelyReset: false,
        },
      ],
      myBucketBudgets: [
        {
          bucketId: "3p-5h",
          windowResetAtMs: nowMs + 75 * 60_000,
          allocatedPpm: 250_000,
          burstMaxPpm: 500_000,
          approvedExtraPpm: 0,
          myUsedPpm: 210_000,
          poolOfficialRemainingPpm: 180_000,
          elasticFrozen: true,
          hardBlockEnabled: true,
        },
      ],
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

    const { server } = await createFamilyControlMcpServer({
      runtime,
      pluginDataDir,
      localAppDataDir,
      appHtmlPath: distAppHtmlPath,
    });
    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "test-roundtrip", version: "1.0.0" });
    await Promise.all([
      server.connect(serverTransport),
      client.connect(clientTransport),
    ]);

    try {
      // (1) `panel` called with `{}` -> MUST default to `locale: "zh-CN"` & Chinese summary!
      const panelRes = await client.callTool({ name: "panel", arguments: {} });
      assert.notEqual(panelRes.isError, true);
      const panelData = panelRes.structuredContent as Record<string, unknown>;
      assert.equal(panelData.locale, "zh-CN");
      assert.equal(panelData.activeTab, "quota");
      const panelText = (
        panelRes.content as Array<{ type: string; text: string }>
      )[0]!.text;
      assert.ok(
        panelText.includes("家庭配额与护栏控制"),
        "Default panel summary must render in Simplified Chinese",
      );
      assert.ok(panelText.includes("Gemini 模型 · 5小时限额"));
      assert.ok(panelText.includes("Claude / GPT 第三方模型 · 5小时限额"));
      for (const rawId of ["3p-5h", "3p-weekly", "gemini-5h", "gemini-weekly"]) {
        assert.equal(
          panelText.includes(rawId),
          false,
          `Human-readable panel text must not expose raw bucketId "${rawId}"`,
        );
      }

      // (2) `quota_status` in default `zh-CN`
      const statusRes = await client.callTool({
        name: "quota_status",
        arguments: { refresh: false },
      });
      assert.notEqual(statusRes.isError, true);
      const statusData = statusRes.structuredContent as {
        locale: string;
        weeklyPace: Array<{ bucketId: string; badge: string }>;
        memberBars: Array<{ bucketId: string; elasticFrozen: boolean }>;
      };
      assert.equal(statusData.locale, "zh-CN");
      const claudePace = statusData.weeklyPace.find(
        (p) => p.bucketId === "3p-weekly",
      );
      assert.equal(claudePace?.badge, "Overburn");
      assert.equal(statusData.memberBars[0]?.elasticFrozen, true);

      // (3) `switch_check` in default `zh-CN`
      const switchZhRes = await client.callTool({
        name: "switch_check",
        arguments: {},
      });
      assert.notEqual(switchZhRes.isError, true);
      const switchZhText = (
        switchZhRes.content as Array<{ type: string; text: string }>
      )[0]!.text;
      assert.ok(switchZhText.includes("建议暂缓切号"));

      // (4) Switch language `zh-CN -> en` via `ui_set_policy({ locale: "en" })` and verify v2.0 switches!
      const setEnRes = await client.callTool({
        name: "ui_set_policy",
        arguments: {
          locale: "en",
          zeroCreditBurnEnabled: false,
          longTaskGuardEnabled: false,
          autoDowngradeSwarmModel: true,
          composerHudEnabled: false,
          composerCoexistCompact: false,
          composerLocalStatsEnabled: false,
          sidebarAccountSwitcherEnabled: false,
          votePopupEnabled: false,
          switchTier3ExperimentalEnabled: true,
        },
      });
      assert.notEqual(setEnRes.isError, true);
      const enView = setEnRes.structuredContent as {
        locale: string;
        tokenSaverDirective: string;
        snapshot: { credits: unknown };
        policy: {
          locale: string;
          zeroCreditBurnEnabled: boolean;
          longTaskGuardEnabled: boolean;
          autoDowngradeSwarmModel: boolean;
          composerHudEnabled: boolean;
          composerCoexistCompact: boolean;
          composerLocalStatsEnabled: boolean;
          sidebarAccountSwitcherEnabled: boolean;
          votePopupEnabled: boolean;
          switchTier3ExperimentalEnabled: boolean;
        };
      };
      assert.equal(enView.locale, "en");
      assert.equal(enView.policy.locale, "en");
      assert.equal(enView.snapshot.credits, null, "Flow/AI credits must be stripped in v2.0");
      assert.ok(
        enView.tokenSaverDirective.includes("[Family Quota Token-Saver Mode"),
      );
      assert.equal(enView.tokenSaverDirective.includes("3p-5h"), false);
      assert.equal(enView.policy.zeroCreditBurnEnabled, false);
      assert.equal(enView.policy.longTaskGuardEnabled, false);
      assert.equal(
        enView.policy.autoDowngradeSwarmModel,
        false,
        "Auto-downgrade model must remain permanently disabled in v2.0",
      );
      assert.equal(enView.policy.composerHudEnabled, false);
      assert.equal(enView.policy.composerCoexistCompact, false);
      assert.equal(enView.policy.composerLocalStatsEnabled, false);
      assert.equal(enView.policy.sidebarAccountSwitcherEnabled, false);
      assert.equal(enView.policy.votePopupEnabled, false);
      assert.equal(enView.policy.switchTier3ExperimentalEnabled, true);

      // Re-enable HUD defaults
      await client.callTool({
        name: "ui_set_policy",
        arguments: {
          composerHudEnabled: true,
          composerCoexistCompact: true,
          composerLocalStatsEnabled: true,
          sidebarAccountSwitcherEnabled: true,
          votePopupEnabled: true,
        },
      });

      // Verify local-only account profiles load in ui_get_state, rename via ui_set_alias,
      // and strip plaintext email from model-visible `panel` response.
      atomicWriteFileSync(
        path.join(pluginDataDir, "account-profiles.json"),
        JSON.stringify(
          {
            version: 1,
            activeProfileKey: "a1b2c3d4e5f60718",
            updatedAtMs: nowMs,
            profiles: [
              {
                profileKey: "a1b2c3d4e5f60718",
                displayName: "Alex Lin",
                email: "alex.lin@example.com",
                planTier: "AI Ultra",
                alias: "Primary",
                isFamilyAccount: true,
                mode: "authorized_family",
                needsRelogin: false,
                syncedAtMs: nowMs,
                buckets: [
                  { bucketId: "gemini-5h", window: "5h", remainingPpm: 800_000, resetAtMs: nowMs + 3_600_000 },
                  { bucketId: "flow-credits", window: "other", remainingPpm: 500_000, resetAtMs: null },
                ],
              },
            ],
          },
          null,
          2,
        ),
      );
      const aliasRes = await client.callTool({
        name: "ui_set_alias",
        arguments: { profileKey: "a1b2c3d4e5f60718", alias: "主开发机" },
      });
      assert.notEqual(aliasRes.isError, true);
      const aliasStruct = aliasRes.structuredContent as {
        accountProfiles: {
          profiles: Array<{ alias: string; email: string; buckets: Array<{ bucketId: string }> }>;
        };
      };
      assert.equal(aliasStruct.accountProfiles.profiles[0]?.alias, "主开发机");
      assert.equal(aliasStruct.accountProfiles.profiles[0]?.email, "alex.lin@example.com");
      assert.equal(aliasStruct.accountProfiles.profiles[0]?.buckets.length, 1);

      const panelAfterProfile = await client.callTool({ name: "panel", arguments: {} });
      assert.equal(
        JSON.stringify(panelAfterProfile.structuredContent).includes("alex.lin@example.com"),
        false,
        "Model-visible panel structuredContent must never include raw email addresses",
      );

      // Verify v2.0 local-only stats, majority grants, chat rooms & handoff tools
      const localStatsRes = await client.callTool({
        name: "ui_local_stats",
        arguments: {},
      });
      assert.notEqual(localStatsRes.isError, true);
      const listGrantsRes = await client.callTool({
        name: "ui_list_grants",
        arguments: {},
      });
      assert.notEqual(listGrantsRes.isError, true);
      const voteRes = await client.callTool({
        name: "ui_vote_grant",
        arguments: {
          grantId: "11111111-2222-4333-8444-555555555555",
          vote: "approve",
        },
      });
      assert.notEqual(voteRes.isError, true);
      const chatRoomsRes = await client.callTool({
        name: "ui_chat_rooms",
        arguments: {},
      });
      assert.notEqual(chatRoomsRes.isError, true);
      const handoffRes = await client.callTool({
        name: "ui_web_handoff",
        arguments: {},
      });
      assert.notEqual(handoffRes.isError, true);

      // Subsequent calls without explicit locale now return English (`en`)!
      const switchEnRes = await client.callTool({
        name: "switch_check",
        arguments: {},
      });
      const switchEnText = (
        switchEnRes.content as Array<{ type: string; text: string }>
      )[0]!.text;
      assert.ok(switchEnText.includes("HOLD SWITCH"));

      // Switch back `en -> zh-CN` via `ui_set_policy({ locale: "zh-CN" })`
      const setZhBackRes = await client.callTool({
        name: "ui_set_policy",
        arguments: { locale: "zh-CN" },
      });
      assert.notEqual(setZhBackRes.isError, true);
      assert.equal(
        (setZhBackRes.structuredContent as { locale: string }).locale,
        "zh-CN",
      );

      // Verify `config.json` & `quota-state.json` on disk hold `"locale": "zh-CN"`
      const diskConfig = JSON.parse(
        fs.readFileSync(path.join(pluginDataDir, "config.json"), "utf8"),
      ) as { locale: string };
      const diskSnap = JSON.parse(
        fs.readFileSync(path.join(pluginDataDir, "quota-state.json"), "utf8"),
      ) as { locale: string };
      assert.equal(diskConfig.locale, "zh-CN");
      assert.equal(diskSnap.locale, "zh-CN");

      // (5) `ui_get_state` & (6) `ui_refresh`
      const uiGetRes = await client.callTool({
        name: "ui_get_state",
        arguments: { tab: "guardrails" },
      });
      assert.notEqual(uiGetRes.isError, true);

      const uiRefreshRes = await client.callTool({
        name: "ui_refresh",
        arguments: { tab: "quota" },
      });
      assert.notEqual(uiRefreshRes.isError, true);

      // (7) `ui_dry_run_pulse` (0 network calls, zero `locale` field leaked into outbound wire schema!)
      const dryRunRes = await client.callTool({
        name: "ui_dry_run_pulse",
        arguments: {},
      });
      assert.notEqual(dryRunRes.isError, true);
      assert.equal(networkCalls.length, 0);
      const dryPreview = (
        dryRunRes.structuredContent as {
          dryRunPreview: {
            envelope: Record<string, unknown>;
            byteLength: number;
          };
        }
      ).dryRunPreview;
      assert.ok(dryPreview.byteLength > 50);
      assert.equal("locale" in dryPreview.envelope, false);
      assert.doesNotThrow(() =>
        SyncPulseRequestSchema.parse(dryPreview.envelope),
      );

      // (8) `ui_enroll_hub`
      const secretPasskey = generateFamilyPasskey();
      const familyId = "11111111-2222-4333-8444-666666666666";
      const enrollRes = await client.callTool({
        name: "ui_enroll_hub",
        arguments: {
          endpointUrl: "https://agy-api.example.com",
          familyId,
          familyPasskey: secretPasskey,
          enrollmentCode: "ENROLL-CODE-99887766",
          deviceLabel: "SECRET_STUDY_WORKSTATION_LABEL",
        },
      });
      assert.notEqual(enrollRes.isError, true);
      assert.equal(networkCalls.length, 1);
      assert.equal(
        networkCalls[0]!.url,
        "https://agy-api.example.com/api/v1/agent/enroll",
      );
      assert.equal(networkCalls[0]!.bodyText.includes(secretPasskey), false);
      assert.equal(
        networkCalls[0]!.bodyText.includes("SECRET_STUDY_WORKSTATION_LABEL"),
        false,
      );

      // (9) `ui_switch_check`
      const uiSwitchRes = await client.callTool({
        name: "ui_switch_check",
        arguments: {},
      });
      assert.notEqual(uiSwitchRes.isError, true);

      // (10) `ui_request_grant`
      const grantReasonCanary = "CANARY_GRANT_REASON_RELEASE_SPRINT";
      const grantRes = await client.callTool({
        name: "ui_request_grant",
        arguments: {
          bucketId: "3p-5h",
          extraPpm: 200_000,
          reason: grantReasonCanary,
        },
      });
      assert.notEqual(grantRes.isError, true);
      assert.equal(networkCalls.length, 2);
      assert.equal(
        networkCalls[1]!.url,
        "https://agy-api.example.com/api/v1/agent/grant-request",
      );
      assert.equal(
        networkCalls[1]!.bodyText.includes(grantReasonCanary),
        false,
      );
      assert.ok(networkCalls[1]!.headers["X-Agy-Signature"]);

      // (11) `privacy_audit` & (12) `ui_audit_log`
      const privacyRes = await client.callTool({
        name: "privacy_audit",
        arguments: { limit: 10 },
      });
      assert.notEqual(privacyRes.isError, true);
      const privacyText = (
        privacyRes.content as Array<{ type: string; text: string }>
      )[0]!.text;
      assert.ok(privacyText.includes("本机外发隐私审计: 通过"));

      const uiAuditRes = await client.callTool({
        name: "ui_audit_log",
        arguments: { limit: 10 },
      });
      assert.notEqual(uiAuditRes.isError, true);
      const auditStruct = uiAuditRes.structuredContent as {
        zeroPiiVerified: boolean;
        checkedCount: number;
      };
      assert.equal(auditStruct.zeroPiiVerified, true);
      assert.equal(auditStruct.checkedCount, 3);

      // (13) `ui_self_erase`
      const eraseRes = await client.callTool({
        name: "ui_self_erase",
        arguments: { confirmErase: true },
      });
      assert.notEqual(eraseRes.isError, true);
      const eraseStruct = eraseRes.structuredContent as {
        eraseResult: { remoteErased: boolean; localVaultCleared: boolean };
        state: { hub: { enrolled: boolean } };
      };
      assert.equal(eraseStruct.eraseResult.remoteErased, true);
      assert.equal(eraseStruct.eraseResult.localVaultCleared, true);
      assert.equal(eraseStruct.state.hub.enrolled, false);
      assert.equal(vault.loadFamilyVault(familyId), null);
    } finally {
      await client.close();
      await server.close();
    }
  });

  it("4. boots standalone bundled dist/mcp-app/server.mjs (with FamilyControlRuntime) over stdio in zh-CN & toggles en", async () => {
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
        LOCALAPPDATA: stdioAppDataDir,
      },
      stderr: "pipe",
    });

    const client = new Client({ name: "stdio-smoke-test", version: "1.0.0" });
    await client.connect(transport);
    try {
      const { tools } = await client.listTools();
      assert.equal(
        tools.length,
        MODEL_VISIBLE_TOOL_NAMES.length + UI_ONLY_TOOL_NAMES.length,
      );

      const htmlRes = await client.readResource({ uri: APP_RESOURCE_URI });
      assert.equal(htmlRes.contents[0]?.mimeType, RESOURCE_MIME_TYPE);

      // Default stdio `panel` call must be `zh-CN`
      const callZh = await client.callTool({ name: "panel", arguments: {} });
      assert.notEqual(callZh.isError, true);
      assert.equal(
        (callZh.structuredContent as { locale: string }).locale,
        "zh-CN",
      );

      // Toggle via `ui_set_policy({ locale: "en" })` through bundled FamilyControlRuntime
      const callEn = await client.callTool({
        name: "ui_set_policy",
        arguments: { locale: "en" },
      });
      assert.notEqual(callEn.isError, true);
      assert.equal(
        (callEn.structuredContent as { locale: string }).locale,
        "en",
      );

      // Switch back to `zh-CN`
      const callZhBack = await client.callTool({
        name: "ui_set_policy",
        arguments: { locale: "zh-CN" },
      });
      assert.notEqual(callZhBack.isError, true);
      assert.equal(
        (callZhBack.structuredContent as { locale: string }).locale,
        "zh-CN",
      );
    } finally {
      await client.close();
    }
  });
});
