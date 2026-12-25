import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import {
  FamilyControlRuntime,
  type LocalAccountProfilesStore,
  type QuotaStateSnapshot,
} from "@agy-family-control/core";
import {
  buildUiAppViewState,
  CoreRuntimeAdapter,
} from "../src/runtime-adapter.ts";
import { t } from "../src/ui/i18n.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function makeBaseSnapshot(overrides: Partial<QuotaStateSnapshot> = {}): QuotaStateSnapshot {
  const nowMs = Date.now();
  return {
    schemaVersion: 2,
    locale: "zh-CN",
    updatedAtMs: nowMs,
    quotaUpdatedAtMs: nowMs,
    lsVersion: "1.6.4",
    mode: "authorized_family",
    activeAccountBlindId: "a".repeat(64),
    confirmedAccountFingerprint: "b".repeat(64),
    pendingSwitch: false,
    zeroCreditBurnEnabled: true,
    economyAutopilotEnabled: false,
    economyAutoActivateBelowPpm: 150_000,
    economyTargetModel: "gemini-2.5-pro",
    swarmPreflightMinRemainingPpm: 200_000,
    softWarn80Ppm: 800_000,
    sprintWarn95Ppm: 950_000,
    hardBlock100Ppm: 1_000_000,
    runawayLoopHardCapPpm: 1_050_000,
    composerHudEnabled: true,
    composerLocalStatsEnabled: true,
    composerCoexistCompact: true,
    sidebarAccountSwitcherEnabled: true,
    votePopupEnabled: true,
    credits: null,
    buckets: [],
    myBucketBudgets: [],
    peerActiveLeases: [],
    ...overrides,
  };
}

describe("MCP App CLI activeProfileKey retention & violation label separation", () => {
  it("preserves accountProfiles.activeProfileKey for verified CLI daemon sessions while clearing it for unverified CLI fallback", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "fc-mcp-cli-ux-"));
    try {
      const profiles: LocalAccountProfilesStore = {
        version: 1,
        activeProfileKey: "0123456789abcdef",
        updatedAtMs: Date.now(),
        profiles: [
          {
            profileKey: "0123456789abcdef",
            email: "c***@example.test",
            displayName: "CLI User",
            alias: "",
            avatarDataUrl: "",
            planTier: "Ultra 20x",
            isFamilyAccount: true,
            mode: "authorized_family",
            needsRelogin: false,
            syncedAtMs: Date.now(),
            buckets: [],
          },
        ],
      };
      fs.writeFileSync(
        path.join(tmpDir, "account-profiles.json"),
        JSON.stringify(profiles),
        "utf8",
      );

      const coreRuntime = new FamilyControlRuntime({
        pluginDataDir: tmpDir,
        userHomeDir: tmpDir,
        appDataDir: tmpDir,
        localAppDataDir: tmpDir,
        env: {},
      });
      const runtime = new CoreRuntimeAdapter(coreRuntime);
      try {
        const verifiedCliView = await buildUiAppViewState({
          runtime,
          pluginDataDir: tmpDir,
          snapshotOverride: makeBaseSnapshot({
            quotaSource: "cli",
            activeSurface: "cli",
            confirmedAccountFingerprint: "b".repeat(64),
          }),
        });
        assert.equal(verifiedCliView.accountProfiles?.activeProfileKey, "0123456789abcdef");

        const unverifiedCliView = await buildUiAppViewState({
          runtime,
          pluginDataDir: tmpDir,
          snapshotOverride: makeBaseSnapshot({
            mode: "local_only",
            quotaSource: "cli",
            activeSurface: "cli",
            activeAccountBlindId: null,
            confirmedAccountFingerprint: null,
          }),
        });
        assert.equal(unverifiedCliView.accountProfiles?.activeProfileKey, null);
      } finally {
        coreRuntime.close();
      }
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("separates attest_nonce_mismatch and old_version from plugin-file-modified labels in i18n and app.ts", () => {
    assert.equal(t("zh-CN", "violation_attest_nonce_mismatch"), "同步随机数校验异常");
    assert.equal(t("en", "violation_attest_nonce_mismatch"), "Sync Nonce Mismatch");
    assert.equal(t("zh-CN", "violation_old_version"), "旧版本插件");
    assert.equal(t("en", "violation_old_version"), "Outdated Plugin");
    assert.equal(t("zh-CN", "violation_integrity_mismatch"), "插件文件被修改");

    const appSrc = fs.readFileSync(path.resolve(__dirname, "..", "src", "ui", "app.ts"), "utf8");
    assert.match(appSrc, /localizeViolationKind\(v\.violationKind,\s*v\.detailCode\)/);
    assert.match(appSrc, /d === "attest_nonce_mismatch"/);
    assert.match(appSrc, /d\.startsWith\("old_version:"\)/);
  });
});
