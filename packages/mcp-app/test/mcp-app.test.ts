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

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..", "..", "..");
const distAppHtmlPath = path.join(repoRoot, "dist", "mcp-app", "app.html");
const distServerMjsPath = path.join(repoRoot, "dist", "mcp-app", "server.mjs");

describe("@agy-family-control/mcp-app Wave 2C Verification Suite", () => {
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

  it("1. verifies single-file dist/mcp-app/app.html (<10 MiB, 0 external CDN/script/font/style links, 3-surface UI)", () => {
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
      htmlBytes < MAX_APP_HTML_BYTES,
      `app.html (${htmlBytes} B) must be strictly under 10 MiB`,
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

    // Verify key 3-surface UI controls, host theme inheritance & capability gating exist in bundle
    assert.ok(html.includes("--color-background-primary"));
    assert.ok(html.includes("Inject Token-Saving Context Pill"));
    assert.ok(html.includes("Zero-Credit-Burn"));
    assert.ok(html.includes("Preview Dry-Run Pulse"));
    assert.ok(html.includes("Cryptographic Self-Erase"));
    assert.ok(html.includes("outbound-audit.jsonl"));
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

      // Check `panel` 3-surface metadata (inline resourceUri + aux_pane + global entrypoints)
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
        "panel must declare aux_pane right side panel entrypoint",
      );
      assert.equal(
        agyUi.entrypoints.some((e) => e.type === "global"),
        true,
        "panel must declare global left sidebar full-page cabin entrypoint",
      );

      // Verify all 4 model-visible tools are NOT hidden behind app-only visibility
      for (const modelToolName of MODEL_VISIBLE_TOOL_NAMES) {
        const t = tools.find((item) => item.name === modelToolName);
        assert.ok(t, `Model-visible tool "${modelToolName}" must exist`);
        const vis = (
          (t._meta as { ui?: { visibility?: string[] } } | undefined)?.ui
            ?.visibility ?? ["model", "app"]
        );
        assert.equal(
          vis.includes("model"),
          true,
          `Model tool "${modelToolName}" must remain visible to model`,
        );
      }

      // Verify all 9 UI-private tools strictly set visibility: ["app"]
      for (const uiToolName of UI_ONLY_TOOL_NAMES) {
        const t = tools.find((item) => item.name === uiToolName);
        assert.ok(t, `UI-private tool "${uiToolName}" must exist`);
        const vis = (
          t._meta as { ui?: { visibility?: string[] } } | undefined
        )?.ui?.visibility;
        assert.deepEqual(
          vis,
          ["app"],
          `UI-only tool "${uiToolName}" must strictly set _meta.ui.visibility = ["app"]`,
        );
      }

      // Verify UI HTML resource registration & read
      const { resources } = await client.listResources();
      const appResource = resources.find((r) => r.uri === APP_RESOURCE_URI);
      assert.ok(appResource, "ui://family-control/app.html resource must be listed");
      assert.equal(appResource.mimeType, RESOURCE_MIME_TYPE);

      const readRes = await client.readResource({ uri: APP_RESOURCE_URI });
      assert.equal(readRes.contents.length, 1);
      const firstContent = readRes.contents[0]!;
      assert.equal(firstContent.uri, APP_RESOURCE_URI);
      assert.equal(firstContent.mimeType, RESOURCE_MIME_TYPE);
      assert.ok(
        "text" in firstContent &&
          typeof firstContent.text === "string" &&
          firstContent.text.includes("<!DOCTYPE html>"),
      );
    } finally {
      await client.close();
      await server.close();
    }
  });

  it("3. executes full roundtrips across all 13 model & UI tools with Zero-PII E2EE verification", async () => {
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

    // Seed a realistic local snapshot with active peer `/swarm` lease & credits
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
      // (1) `panel` called with `{}` (exact entrypoint launch signature)
      const panelRes = await client.callTool({ name: "panel", arguments: {} });
      assert.notEqual(panelRes.isError, true);
      const panelData = panelRes.structuredContent as Record<string, unknown>;
      assert.equal(panelData.activeTab, "quota");
      assert.ok(Array.isArray(panelData.weeklyPace));
      assert.equal((panelData.activePeerLeases as unknown[]).length, 1);

      // (2) `quota_status`
      const statusRes = await client.callTool({
        name: "quota_status",
        arguments: { refresh: false },
      });
      assert.notEqual(statusRes.isError, true);
      const statusData = statusRes.structuredContent as {
        weeklyPace: Array<{ bucketId: string; badge: string }>;
        memberBars: Array<{ bucketId: string; elasticFrozen: boolean }>;
      };
      const claudePace = statusData.weeklyPace.find(
        (p) => p.bucketId === "3p-weekly",
      );
      assert.equal(claudePace?.badge, "Overburn");
      assert.equal(statusData.memberBars[0]?.elasticFrozen, true);

      // (3) `switch_check`
      const switchRes = await client.callTool({
        name: "switch_check",
        arguments: {},
      });
      assert.notEqual(switchRes.isError, true);
      const switchData = switchRes.structuredContent as {
        peerActiveLeases: number;
        safeToSwitch: boolean;
      };
      assert.equal(switchData.peerActiveLeases, 1);
      assert.equal(switchData.safeToSwitch, false);

      // (4) `ui_get_state` & (5) `ui_refresh`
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

      // (6) `ui_set_policy`
      const uiPolicyRes = await client.callTool({
        name: "ui_set_policy",
        arguments: {
          zeroCreditBurnEnabled: false,
          longTaskGuardEnabled: false,
          autoDowngradeSwarmModel: true,
          fallbackModel: "gemini-2.5-flash",
          switchTier3ExperimentalEnabled: true,
        },
      });
      assert.notEqual(uiPolicyRes.isError, true);
      const updatedPolicy = (
        uiPolicyRes.structuredContent as {
          policy: {
            zeroCreditBurnEnabled: boolean;
            longTaskGuardEnabled: boolean;
            fallbackModel: string;
            switchTier3ExperimentalEnabled: boolean;
          };
        }
      ).policy;
      assert.equal(updatedPolicy.zeroCreditBurnEnabled, false);
      assert.equal(updatedPolicy.longTaskGuardEnabled, false);
      assert.equal(updatedPolicy.fallbackModel, "gemini-2.5-flash");
      assert.equal(updatedPolicy.switchTier3ExperimentalEnabled, true);

      // (7) `ui_dry_run_pulse` (0 network calls, valid SyncPulseRequest logged to outbound-audit.jsonl)
      const dryRunRes = await client.callTool({
        name: "ui_dry_run_pulse",
        arguments: {},
      });
      assert.notEqual(dryRunRes.isError, true);
      assert.equal(
        networkCalls.length,
        0,
        "Dry-run pulse must transmit 0 network packets",
      );
      const dryPreview = (
        dryRunRes.structuredContent as {
          dryRunPreview: { envelope: unknown; byteLength: number };
        }
      ).dryRunPreview;
      assert.ok(dryPreview.byteLength > 50);
      assert.doesNotThrow(() => SyncPulseRequestSchema.parse(dryPreview.envelope));

      // (8) `ui_enroll_hub` (Passkey sealed in vault, never sent over network or returned)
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
      assert.equal(
        networkCalls[0]!.bodyText.includes(secretPasskey),
        false,
        "Family Passkey must NEVER touch the network",
      );
      assert.equal(
        networkCalls[0]!.bodyText.includes("SECRET_STUDY_WORKSTATION_LABEL"),
        false,
        "Plaintext device label must be E2EE encrypted before leaving device",
      );
      assert.equal(
        JSON.stringify(enrollRes).includes(secretPasskey),
        false,
        "Family Passkey must NEVER appear in MCP tool output",
      );

      // (9) `ui_switch_check`
      const uiSwitchRes = await client.callTool({
        name: "ui_switch_check",
        arguments: {},
      });
      assert.notEqual(uiSwitchRes.isError, true);

      // (10) `ui_request_grant` (E2EE grant_note + Ed25519 signature headers)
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
        "Grant reason note must be AES-256-GCM encrypted before network egress",
      );
      assert.ok(networkCalls[1]!.headers["X-Agy-Signature"]);

      // (11) `privacy_audit` & (12) `ui_audit_log`
      const privacyRes = await client.callTool({
        name: "privacy_audit",
        arguments: { limit: 10 },
      });
      assert.notEqual(privacyRes.isError, true);
      assert.equal(
        (privacyRes.structuredContent as { zeroPiiVerified: boolean })
          .zeroPiiVerified,
        true,
      );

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
      assert.equal(auditStruct.checkedCount, 3); // dry-run + enroll + grant

      // (13) `ui_self_erase` (Signed DELETE + cryptographic vault wipe)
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

  it("4. boots standalone bundled dist/mcp-app/server.mjs over real stdio pipes", async () => {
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

      const callRes = await client.callTool({ name: "panel", arguments: {} });
      assert.notEqual(callRes.isError, true);
    } finally {
      await client.close();
    }
  });
});
