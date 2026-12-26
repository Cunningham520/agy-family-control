/**
 * v0.7.0 MCP App Regression Suite (`P1-U5`, `P1-8`, `P0-8`, `03-P1-4`, `P2-5`):
 *   - Offline `lease_manage` returns clear `ok: false` offline guidance (never silently succeeds)
 *   - Offline `budget_preflight` prominently warns that peer heavy-lease visibility is blind
 *   - `panel` passes `reportingPaused` consistently with `quota_status`
 *   - `ui_chat_msgs` routes through 1 MiB `clampPayloadToOneMiB`
 *   - Non-sticky `stateTamperDetected` & `ui_clear_tamper_state` recovery tool (app-only visibility)
 *   - `dist/mcp-app/app.html` defense-in-depth `<meta Content-Security-Policy>`, zero external CDNs,
 *     zero `zod` in browser bundle, lean size (< 300 KiB), `@media (prefers-reduced-motion: reduce)`,
 *     IME composition/focus/caret/scroll guards & offline UX CTAs
 *   - Sidecar `< 30s` ownership check & canonical `resolveRuntimeDirectories` Desktop/CLI unification
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import {
  atomicWriteFileSync,
  computeStateSealMac,
  deriveLocalSealKey,
  extractQuotaStateSecurityFields,
  InMemoryVaultProvider,
  QuotaStateSnapshotSchema,
  recordLocalTamperEventSync,
  safeRemoveRecursiveSync,
  SyncHttpError,
  writeLocalSealKeySync,
} from "@agy-family-control/core";
import {
  FallbackLocalRuntimeAdapter,
  resolveRuntimeDirectories,
} from "../src/runtime-adapter.ts";
import {
  createFamilyControlMcpServer,
  isSidecarHeartbeatFreshForOwnership,
  MAX_TOOL_RESULT_BYTES,
  SIDECAR_OWNERSHIP_STALE_MS,
  UI_ONLY_TOOL_NAMES,
} from "../src/server.ts";
import type {
  DecryptedChatMessageItem,
  RuntimeAdapter,
} from "../src/types.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..", "..", "..");
const distAppHtmlPath = path.join(repoRoot, "dist", "mcp-app", "app.html");
const distServerMjsPath = path.join(repoRoot, "dist", "mcp-app", "server.mjs");

describe("@agy-family-control/mcp-app v0.7.0 Offline Correctness, CSP, Bundle Weight & Recovery Suite", () => {
  let tempRootDir = "";
  let pluginDataDir = "";
  let localAppDataDir = "";

  before(() => {
    tempRootDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-fc-mcp-v070-"));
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

  it("1. verifies app.html defense-in-depth CSP, zero external CDNs, zero zod, lean size (<300 KiB), reduced motion & UX markers", () => {
    assert.equal(fs.existsSync(distAppHtmlPath), true);
    assert.equal(fs.existsSync(distServerMjsPath), true);

    const html = fs.readFileSync(distAppHtmlPath, "utf8");
    const htmlBytes = Buffer.byteLength(html, "utf8");

    // Defense-in-depth CSP meta tag
    assert.ok(
      html.includes(
        '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; script-src \'unsafe-inline\'; img-src data:;" />',
      ),
      "app.html MUST include strict defense-in-depth <meta http-equiv='Content-Security-Policy'>",
    );

    // Lean bundle size after stripping unused browser-side zod (~505 KiB -> <300 KiB)
    assert.equal(html.includes("ZodError"), false, "app.html MUST NOT bundle zod");
    assert.ok(
      htmlBytes < 300 * 1024,
      `Expected lean zero-zod app.html strictly < 300 KiB, got ${(htmlBytes / 1024).toFixed(1)} KiB`,
    );

    // Zero external CDN URLs
    assert.equal(/<script\b[^>]*\bsrc\s*=\s*["']https?:\/\//i.test(html), false);
    assert.equal(/<link\b[^>]*\bhref\s*=\s*["']https?:\/\//i.test(html), false);
    for (const cdn of [
      "fonts.googleapis.com",
      "fonts.gstatic.com",
      "unpkg.com",
      "esm.sh",
      "cdn.jsdelivr.net",
      "cdnjs.cloudflare.com",
    ]) {
      assert.equal(html.toLowerCase().includes(cdn), false);
    }

    // Accessibility reduced motion & v0.7.0 UX markers
    assert.ok(html.includes("prefers-reduced-motion: reduce"));
    for (const marker of [
      "go-to-enroll",
      "dismiss-offline-banner",
      "clear-tamper-state",
      "ui_clear_tamper_state",
      "compositionstart",
      "compositionend",
      "setSelectionRange",
      "fc-offline-callout",
      "fc-badge-clickable",
      "绑定与安全",
      "Sync & Safety",
      "HTTP 426",
      "Rekey",
      "overall-quota-matrix",
      "family-pool-overview",
      "fc-violation-explain",
      "events_without_hook_advance",
    ]) {
      assert.ok(html.includes(marker), `app.html missing v0.7.0 marker '${marker}'`);
    }

    // Server bundle imports ONLY node:* built-ins
    const srv = fs.readFileSync(distServerMjsPath, "utf8");
    const srvImports = [...srv.matchAll(/from\s*["']([^"']+)["']/g)].map((m) => m[1]!);
    for (const spec of srvImports) {
      assert.ok(
        spec.startsWith("node:"),
        `dist/mcp-app/server.mjs MUST ONLY import node:* built-ins, found '${spec}'`,
      );
    }
  });

  it("2. enforces offline lease_manage rejection, offline budget_preflight peer-blindness warning, panel reportingPaused & ui_chat_msgs 1 MiB clamp", async () => {
    const vault = new InMemoryVaultProvider();
    const baseRuntime = new FallbackLocalRuntimeAdapter({
      pluginDataDir,
      localAppDataDir,
      vaultProvider: vault,
    });

    // Seed unenrolled local-only snapshot with reportingPaused: true to test panel parity
    const nowMs = Date.now();
    const snap = QuotaStateSnapshotSchema.parse({
      schemaVersion: 2,
      locale: "en",
      updatedAtMs: nowMs,
      lsVersion: "2.39.0",
      mode: "local_only",
      activeAccountBlindId: null,
      confirmedAccountFingerprint: null,
      pendingSwitch: false,
      reportingPaused: true,
      zeroCreditBurnEnabled: true,
      economyAutopilotEnabled: false,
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
          bucketId: "3p-5h",
          displayName: "Claude 5h",
          groupName: "3p",
          window: "5h",
          remainingFraction: 0.75,
          remainingPpm: 750_000,
          resetTimeIso: new Date(nowMs + 3_600_000).toISOString(),
          resetAtMs: nowMs + 3_600_000,
          untouched: false,
          likelyReset: false,
        },
      ],
      myBucketBudgets: [],
      peerActiveLeases: [],
    });
    atomicWriteFileSync(
      path.join(pluginDataDir, "quota-state.json"),
      JSON.stringify(snap, null, 2),
    );

    // Wrap adapter so ui_chat_msgs returns >1 MiB payload to verify clampPayloadToOneMiB
    const hugeMessages: DecryptedChatMessageItem[] = Array.from({ length: 120 }, (_, i) => ({
      msgId: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
      roomId: "11111111-2222-4333-8444-555555555555",
      senderAccountBlindId: "a".repeat(64),
      msgKind: "text" as const,
      text: `msg-${i}-` + "X".repeat(12_000),
      sentAtMs: nowMs + i,
    }));
    const wrappedRuntime: RuntimeAdapter = {
      getSnapshot: () => baseRuntime.getSnapshot(),
      refreshNow: (o) => baseRuntime.refreshNow(o),
      updateLocalPolicy: (p) => baseRuntime.updateLocalPolicy(p),
      enrollFamilyHub: async () => {
        throw new SyncHttpError("HTTP 409", 409, "enrollment_code_already_consumed");
      },
      checkSwitchSafety: (o) => baseRuntime.checkSwitchSafety(o),
      requestQuotaOverride: (i) => baseRuntime.requestQuotaOverride(i),
      readOutboundAuditLog: (l) => baseRuntime.readOutboundAuditLog(l),
      selfEraseAndLeaveFamily: (o) => baseRuntime.selfEraseAndLeaveFamily(o),
      getLocalSessionTelemetry: () => baseRuntime.getLocalSessionTelemetry(),
      listGrantsDecrypted: () => baseRuntime.listGrantsDecrypted(),
      voteOnGrant: (i) => baseRuntime.voteOnGrant(i),
      withdrawGrant: (g) => baseRuntime.withdrawGrant(g),
      getSlotQueue: () => baseRuntime.getSlotQueue(),
      slotQueueAction: (i) => baseRuntime.slotQueueAction(i),
      getSwarmTreeRollups: (l) => baseRuntime.getSwarmTreeRollups(l),
      getFamilyRoster: () => baseRuntime.getFamilyRoster(),
      listChatRoomsDecrypted: () => baseRuntime.listChatRoomsDecrypted(),
      createChatRoomEncrypted: (i) => baseRuntime.createChatRoomEncrypted(i),
      listChatMessagesDecrypted: async () => hugeMessages,
      sendChatMessageEncrypted: (i) => baseRuntime.sendChatMessageEncrypted(i),
      issueWebHandoffLink: () => baseRuntime.issueWebHandoffLink(),
      clearRecoveredTamperState: () => baseRuntime.clearRecoveredTamperState(),
    };

    const { server } = await createFamilyControlMcpServer({
      runtime: wrappedRuntime,
      pluginDataDir,
      localAppDataDir,
      appHtmlPath: distAppHtmlPath,
    });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "v070-test", version: "1.0.0" });
    await Promise.all([
      server.connect(serverTransport),
      client.connect(clientTransport),
    ]);

    try {
      const invitation = "agy-join://v1/" + Buffer.from(JSON.stringify({
        v: 1, familyId: "11111111-2222-4333-8444-555555555555", endpointUrl: "https://hub.example.com",
        enrollmentCode: "already-used-code",
      })).toString("base64url");
      const invited = await client.callTool({ name: "ui_enroll_hub", arguments: {
        joinPackage: invitation, familyPasskey: "test-only-passkey",
      }});
      assert.equal((invited.structuredContent as { errorCode: string }).errorCode, "enrollment_code_already_consumed");
      const duplicate = await client.callTool({
        name: "ui_enroll_hub",
        arguments: {
          familyId: "11111111-2222-4333-8444-555555555555",
          endpointUrl: "https://hub.example.com",
          familyPasskey: "test-only-passkey",
          enrollmentCode: "already-used-code",
        },
      });
      assert.equal(duplicate.isError, true);
      const conflict = duplicate.structuredContent as { errorCode: string; recoveryHint: string };
      assert.equal(conflict.errorCode, "enrollment_code_already_consumed");
      assert.match(conflict.recoveryHint, /new join string|新的加入串/);

      // (a) Offline lease_manage (`acquire`, `renew`, `release`, `reserve`, `request_grace`) -> ok: false + clear guidance!
      for (const action of ["acquire", "renew", "release", "reserve", "request_grace"] as const) {
        const res = await client.callTool({
          name: "lease_manage",
          arguments: { action, bucketId: "3p-5h", locale: "en" },
        });
        assert.notEqual(res.isError, true);
        const struct = res.structuredContent as {
          ok: boolean;
          offline: boolean;
          enrolled: boolean;
          reason: string;
        };
        assert.equal(struct.ok, false, `Offline lease_manage(${action}) MUST return ok: false`);
        assert.equal(struct.offline, true);
        assert.equal(struct.enrolled, false);
        assert.equal(struct.reason, "not_enrolled");
        const firstText = (res.content as Array<{ text?: string }>)[0]?.text ?? "";
        assert.ok(
          firstText.includes("Local-Only") || firstText.includes("Sync & Safety"),
          `Expected clear offline guidance for ${action}, got: ${firstText}`,
        );
      }

      // (b) Offline budget_preflight prominently warns peer collision visibility is blind!
      const preflightRes = await client.callTool({
        name: "budget_preflight",
        arguments: { model: "claude-opus-4-6", workerCount: 2, locale: "en" },
      });
      const preflight = preflightRes.structuredContent as {
        enrolled: boolean;
        peerVisibilityBlind: boolean;
        offlineWarning: string | null;
        summary: string;
      };
      assert.equal(preflight.enrolled, false);
      assert.equal(preflight.peerVisibilityBlind, true);
      assert.ok(
        (preflight.offlineWarning ?? "").toUpperCase().includes("BLIND"),
        "Offline budget_preflight must warn about peer collision blindness",
      );
      assert.ok(
        preflight.summary.toUpperCase().includes("BLIND"),
        `Summary must include offline peer blindness warning: ${preflight.summary}`,
      );

      // (c) panel passes reportingPaused consistently with quota_status!
      const panelRes = await client.callTool({
        name: "panel",
        arguments: { locale: "en" },
      });
      const statusRes = await client.callTool({
        name: "quota_status",
        arguments: { locale: "en" },
      });
      const panelText = (panelRes.content as Array<{ text?: string }>)[0]?.text ?? "";
      const statusText = (statusRes.content as Array<{ text?: string }>)[0]?.text ?? "";
      assert.ok(
        panelText.includes("Reporting Paused"),
        `panel text must reflect reportingPaused consistently with quota_status, got: ${panelText}`,
      );
      assert.ok(
        statusText.includes("Reporting Paused"),
        `quota_status text must reflect reportingPaused, got: ${statusText}`,
      );
      assert.equal(
        panelText.split("\n")[0],
        statusText.split("\n")[0],
        "panel and quota_status header lines must match on reportingPaused",
      );

      // (d) ui_chat_msgs routes through clampPayloadToOneMiB (< 1 MiB)
      const chatRes = await client.callTool({
        name: "ui_chat_msgs",
        arguments: { roomId: "11111111-2222-4333-8444-555555555555" },
      });
      const chatStruct = chatRes.structuredContent as {
        messages: DecryptedChatMessageItem[];
        messagesTruncated?: boolean;
      };
      const serializedBytes = Buffer.byteLength(JSON.stringify(chatStruct), "utf8");
      assert.ok(
        serializedBytes < MAX_TOOL_RESULT_BYTES,
        `ui_chat_msgs payload (${serializedBytes} B) must be clamped below 1 MiB`,
      );
      assert.equal(chatStruct.messagesTruncated, true);
      assert.ok(chatStruct.messages.length < hugeMessages.length);

      // (e) All ui_* tools including ui_clear_tamper_state keep `_meta.ui.visibility: ["app"]`
      const { tools } = await client.listTools();
      assert.ok(UI_ONLY_TOOL_NAMES.includes("ui_clear_tamper_state"));
      const clearTool = tools.find((t) => t.name === "ui_clear_tamper_state");
      assert.ok(clearTool);
      assert.deepEqual(
        (clearTool._meta as { ui?: { visibility?: string[] } } | undefined)?.ui?.visibility,
        ["app"],
      );
    } finally {
      await client.close();
      await server.close();
    }
  });

  it("3. supports non-sticky ui_clear_tamper_state recovery, sidecar <30s ownership detection & Desktop/CLI dir unification", async () => {
    const recoveryDataDir = path.join(tempRootDir, "tamper_recovery");
    fs.mkdirSync(recoveryDataDir, { recursive: true });

    const sealKey = deriveLocalSealKey(
      new Uint8Array(32).fill(4),
      "11111111-2222-4333-8444-555555555555",
    );
    writeLocalSealKeySync(recoveryDataDir, sealKey);

    const baseSnap = QuotaStateSnapshotSchema.parse({
      schemaVersion: 2,
      locale: "zh-CN",
      updatedAtMs: Date.now(),
      lsVersion: "2.39.0",
      mode: "local_only",
      activeAccountBlindId: null,
      confirmedAccountFingerprint: null,
      pendingSwitch: false,
      stateTamperDetected: true,
      zeroCreditBurnEnabled: true,
      economyAutopilotEnabled: false,
      economyAutoActivateBelowPpm: 150_000,
      economyTargetModel: "gemini-2.5-pro",
      swarmPreflightMinRemainingPpm: 200_000,
      softWarn80Ppm: 800_000,
      sprintWarn95Ppm: 950_000,
      hardBlock100Ppm: 1_000_000,
      runawayLoopHardCapPpm: 1_050_000,
      credits: null,
      buckets: [],
      myBucketBudgets: [],
      peerActiveLeases: [],
    });
    const signedSnap = {
      ...baseSnap,
      sealMac: computeStateSealMac(
        sealKey,
        "quota-state",
        extractQuotaStateSecurityFields(baseSnap),
      ),
    };
    atomicWriteFileSync(
      path.join(recoveryDataDir, "quota-state.json"),
      JSON.stringify(signedSnap, null, 2),
    );
    recordLocalTamperEventSync(recoveryDataDir, "quota_state_seal_stripped", Date.now());

    const runtime = new FallbackLocalRuntimeAdapter({
      pluginDataDir: recoveryDataDir,
      localAppDataDir,
      vaultProvider: new InMemoryVaultProvider(),
    });
    const { server } = await createFamilyControlMcpServer({
      runtime,
      pluginDataDir: recoveryDataDir,
      localAppDataDir,
      appHtmlPath: distAppHtmlPath,
    });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "v070-tamper-test", version: "1.0.0" });
    await Promise.all([
      server.connect(serverTransport),
      client.connect(clientTransport),
    ]);

    try {
      const beforeState = await client.callTool({ name: "ui_get_state", arguments: {} });
      const beforeIntegrity = (
        beforeState.structuredContent as {
          localIntegrity: { stateTamperDetected: boolean; status: string };
        }
      ).localIntegrity;
      assert.equal(beforeIntegrity.stateTamperDetected, true);
      assert.equal(beforeIntegrity.status, "state_tampered");

      // Invoke ui_clear_tamper_state -> clears stale flag since seal verifies cleanly!
      const clearRes = await client.callTool({ name: "ui_clear_tamper_state", arguments: {} });
      assert.notEqual(clearRes.isError, true);
      const clearedStruct = clearRes.structuredContent as {
        ok: boolean;
        cleared: boolean;
        stateTamperDetected: boolean;
        state: { localIntegrity: { stateTamperDetected: boolean; status: string } | null };
      };
      assert.equal(clearedStruct.ok, true);
      assert.equal(clearedStruct.cleared, true);
      assert.equal(clearedStruct.stateTamperDetected, false);
      assert.equal(clearedStruct.state.localIntegrity?.stateTamperDetected ?? false, false);
    } finally {
      await client.close();
      await server.close();
    }

    // Sidecar ownership check (<30s fresh vs >=30s stale failover)
    const nowMs = Date.now();
    const hbPath = path.join(recoveryDataDir, "sidecar-heartbeat.json");
    assert.equal(isSidecarHeartbeatFreshForOwnership(recoveryDataDir, nowMs), false);
    atomicWriteFileSync(
      hbPath,
      JSON.stringify({ pid: process.pid, version: "0.7.0", heartbeatMs: nowMs - 5_000 }),
    );
    assert.equal(isSidecarHeartbeatFreshForOwnership(recoveryDataDir, nowMs), true);
    // Live PID remains owned cleanly without needing a 30s polling loop; dead PID + stale timestamp triggers failover
    atomicWriteFileSync(
      hbPath,
      JSON.stringify({
        pid: process.pid,
        version: "0.7.0",
        heartbeatMs: nowMs - SIDECAR_OWNERSHIP_STALE_MS - 1_000,
      }),
    );
    assert.equal(isSidecarHeartbeatFreshForOwnership(recoveryDataDir, nowMs), true);
    atomicWriteFileSync(
      hbPath,
      JSON.stringify({
        pid: 999_999_999,
        version: "0.7.0",
        heartbeatMs: nowMs - SIDECAR_OWNERSHIP_STALE_MS - 1_000,
      }),
    );
    assert.equal(isSidecarHeartbeatFreshForOwnership(recoveryDataDir, nowMs), false);

    // Desktop vs CLI/ACP/Remote/T3/Orca surface-scoped AGY_FC_PLUGIN_DATA unification
    const fakeHome = path.join(tempRootDir, "fake_home");
    const isoHomeEnv = { HOME: fakeHome, USERPROFILE: fakeHome, LOCALAPPDATA: localAppDataDir };
    const desktopDirs = resolveRuntimeDirectories(
      { localAppDataDir },
      {
        ...isoHomeEnv,
        AGY_FC_PLUGIN_DATA: path.join(
          fakeHome,
          ".gemini",
          "antigravity",
          "plugin_data",
          "agy-family-control",
        ),
      },
    );
    const cliDirs = resolveRuntimeDirectories(
      { localAppDataDir },
      {
        ...isoHomeEnv,
        AGY_FC_PLUGIN_DATA: path.join(
          fakeHome,
          ".gemini",
          "antigravity-cli",
          "plugin_data",
          "agy-family-control",
        ),
      },
    );
    const t3Slot = "0123456789abcdef".repeat(4);
    const t3AcpDirs = resolveRuntimeDirectories(
      { localAppDataDir },
      {
        ...isoHomeEnv,
        PLUGIN_DATA: path.join(
          fakeHome,
          ".t3",
          "userdata",
          "providers",
          "antigravity",
          t3Slot,
          "antigravity-acp",
          "plugin_data",
          "agy-family-control",
        ),
      },
    );
    const orcaSessionDirs = resolveRuntimeDirectories(
      { localAppDataDir },
      {
        ...isoHomeEnv,
        PLUGIN_DATA: path.join(
          fakeHome,
          ".config",
          "orca",
          "agy-sessions",
          "abcdef0123456789".repeat(2),
          "plugin_data",
          "agy-family-control",
        ),
      },
    );
    const orcaWinCrossDriveDirs = resolveRuntimeDirectories(
      { localAppDataDir },
      {
        ...isoHomeEnv,
        PLUGIN_DATA: path.join(
          fakeHome,
          ".gemini",
          "sessions",
          "abcdef0123456789".repeat(2),
          "plugin_data",
          "agy-family-control",
        ),
      },
    );
    const remoteDirs = resolveRuntimeDirectories(
      { localAppDataDir },
      {
        ...isoHomeEnv,
        AGY_FC_PLUGIN_DATA: path.join(
          fakeHome,
          ".gemini",
          "antigravity-remote",
          "plugin_data",
          "agy-family-control",
        ),
      },
    );
    assert.equal(desktopDirs.pluginDataDir, cliDirs.pluginDataDir);
    assert.equal(desktopDirs.pluginDataDir, t3AcpDirs.pluginDataDir);
    assert.equal(desktopDirs.pluginDataDir, orcaSessionDirs.pluginDataDir);
    assert.equal(desktopDirs.pluginDataDir, orcaWinCrossDriveDirs.pluginDataDir);
    assert.equal(desktopDirs.pluginDataDir, remoteDirs.pluginDataDir);

    // Pre-v0.9.0 populated Remote-SSH / T3 Code / Orca dir migrates automatically into empty canonical dir
    const migLocalAppData = path.join(tempRootDir, "mig_local_appdata");
    const migHome = path.join(tempRootDir, "mig_fake_home");
    const preV090T3Data = path.join(
      migHome,
      ".t3",
      "userdata",
      "providers",
      "antigravity",
      t3Slot,
      "antigravity-acp",
      "plugin_data",
      "agy-family-control",
    );
    fs.mkdirSync(preV090T3Data, { recursive: true });
    fs.writeFileSync(path.join(preV090T3Data, "config.json"), JSON.stringify({ deviceId: "t3-pre-v090" }), "utf8");
    const migratedDirs = resolveRuntimeDirectories(
      { localAppDataDir: migLocalAppData },
      {
        HOME: migHome,
        USERPROFILE: migHome,
        LOCALAPPDATA: migLocalAppData,
        PLUGIN_DATA: preV090T3Data,
      },
    );
    assert.equal(
      JSON.parse(fs.readFileSync(path.join(migratedDirs.pluginDataDir, "config.json"), "utf8")).deviceId,
      "t3-pre-v090",
    );

    // Custom non-surface test sandboxes must NOT be redirected
    const customSandbox = path.join(tempRootDir, "custom-sandbox");
    const tmpPluginData = path.join(tempRootDir, "tmp", "plugin_data");
    assert.equal(
      resolveRuntimeDirectories(
        { localAppDataDir },
        { LOCALAPPDATA: localAppDataDir, PLUGIN_DATA: customSandbox },
      ).pluginDataDir,
      path.resolve(customSandbox),
    );
    assert.equal(
      resolveRuntimeDirectories(
        { localAppDataDir },
        { LOCALAPPDATA: localAppDataDir, PLUGIN_DATA: tmpPluginData },
      ).pluginDataDir,
      path.resolve(tmpPluginData),
    );

    // Honor AGY_FC_STATE_DIR override alongside AGY_FC_DATA_DIR_OVERRIDE
    const customStateDir = path.join(tempRootDir, "custom_state_dir");
    const stateDirOverride = resolveRuntimeDirectories(
      { localAppDataDir },
      { LOCALAPPDATA: localAppDataDir, AGY_FC_STATE_DIR: customStateDir },
    );
    assert.equal(stateDirOverride.pluginDataDir, path.resolve(customStateDir));
  });
});
