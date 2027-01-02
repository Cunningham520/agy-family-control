import assert from "node:assert/strict";
import type { ChildProcess } from "node:child_process";
import { EventEmitter } from "node:events";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import {
  ACTIVE_ANTIGRAVITY_CRED_TARGET,
  ACTIVE_UNIFIED_ANTIGRAVITY_CRED_TARGET,
  analyzeQuotaCheckpointSegment,
  buildPosixProcessMatchers,
  completeAddLocalAccount,
  computeAccountBlindId,
  computeEffectiveMemberBudget,
  convertPowertoolsGroupsToQuotaSlots,
  createAccountCredentialVault,
  deriveFamilyKeys,
  deriveLocalProfileKey,
  extractAccountCredentialMeta,
  FamilyControlRuntime,
  fcVaultTargetForProfileKey,
  generateFamilyPasskey,
  InMemoryAccountCredentialVault,
  InMemoryVaultProvider,
  parsePosixPsOutput,
  prepareAddLocalAccount,
  ptVaultTargetForAccountId,
  readLocalAccountProfiles,
  refreshInactiveLocalAccountQuotas,
  resolvePowertoolsPluginDataDir,
  resolveSubscriptionTierLabel,
  runRelaunchWorkerJob,
  sanitizeAvatarDataUrl,
  scheduleAntigravityRelaunchJob,
  switchLocalAccount,
  syncLocalAccountVaultAndPowertoolsInterop,
  upsertLocalAccountProfile,
} from "../src/index.ts";

function makeJwtForEmail(email: string): string {
  const header = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(JSON.stringify({ email, sub: "12345" })).toString("base64url");
  const sig = Buffer.from("signature-bytes").toString("base64url");
  return `${header}.${payload}.${sig}`;
}

function makeCredBlob(email: string, refreshToken: string): string {
  return JSON.stringify({
    id_token_email: email,
    id_token: makeJwtForEmail(email),
    token: {
      access_token: "mock_access_token_test_only",
      refresh_token: refreshToken,
      id_token: makeJwtForEmail(email),
    },
  });
}

describe("v0.8.0 OS-keyring account switching, avatars, Ultra 20x/5x tiers & multi-account quotas", () => {
  it("Windows starts exactly one hidden dispatcher bound to the current job, without a batch console", async (t) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "agy switch "));
    t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 4 }));
    const data = path.join(root, "agy-family-control", "state");
    const worker = path.join(root, "dist", "hooks", "sync-detached.mjs");
    const batch = path.join(root, "sidecars", "monitor", "relaunch-antigravity.cmd");
    for (const file of [worker, batch]) {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, "");
    }
    for (const ready of [true, false]) {
      const calls: string[] = [];
      const result = await scheduleAntigravityRelaunchJob({
        platform: "win32", env: { LOCALAPPDATA: root }, userHomeDir: root,
        pluginDataDir: data, pluginRootDir: root, targetOverride: path.join(root, "Antigravity.exe"),
        credentialSwitch: null, ackTimeoutMs: 100,
        spawnProcess: ((bin: string, args: string[], options: import("node:child_process").SpawnOptions) => {
          calls.push(bin);
          const { nonce } = JSON.parse(fs.readFileSync(args[3]!, "utf8"));
          assert.deepEqual(args, [worker, "--action", "relaunch-worker", path.join(fs.realpathSync.native(data), "relaunch-job.json"), nonce, "dispatch"]);
          assert.equal(options.windowsHide, true);
          assert.equal(options.shell, false);
          assert.equal(options.detached, true);
          assert.equal(options.stdio, "ignore");
          if (ready) fs.writeFileSync(path.join(data, "relaunch-ack.json"), JSON.stringify({ nonce, state: "ready" }));
          return Object.assign(new EventEmitter(), { unref() {} });
        }) as unknown as typeof import("node:child_process").spawn,
      });
      assert.equal(calls.length, 1);
      assert.match(path.basename(calls[0]!), /^(agy-)?node(\.exe)?$/i);
      assert.equal(result.confirmed, ready);
      assert.equal(result.manualRestartRequired, !ready);
      assert.equal(result.launchMethod, "node-worker");
      if (!ready) {
        assert.equal(result.reason, "relaunch-ack-timeout");
        assert.equal(fs.existsSync(path.join(data, "relaunch-job.json")), false);
      }
    }
  });

  it("Windows only closes owner-verified exact images, including renamed language servers", async (t) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "agy-owners-"));
    t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 4 }));
    const target = path.join(root, "Antigravity.exe");
    const job = path.join(root, "relaunch-job.json");
    fs.writeFileSync(target, "");
    fs.writeFileSync(job, JSON.stringify({
      format: 1, nonce: "12345678-1234-4123-8123-123456789abc", requestedAt: Date.now(),
      target, args: ["--remote-debugging-port=0"], credentialSwitch: null,
      profileDir: root, appStoragePath: "", clearScopePath: "", clearDictationToken: false,
      pluginDataDir: root, userHomeDir: root, ackPath: path.join(root, "relaunch-ack.json"),
      logPath: path.join(root, "relaunch-worker.log"),
    }));
    const closed: number[] = [];
    const queries: string[][] = [];
    const res = await runRelaunchWorkerJob(job, {
      platform: "win32", env: { USERNAME: "tester" }, settleMs: 0, postExitSettleMs: 0, pollMs: 1,
      gracefulClosePids(pids) { closed.push(...pids); },
      forceKillPid(pid) { closed.push(pid); },
      runCommand: ((_exe: string, args: string[]) => {
        queries.push(args);
        // PID 99 belongs to another user. Only the second, scoped query is actionable.
        const stdout = !args.includes("/FI") ? '"language_server_x64.exe","99","Console"\n"editor.exe","71","Console"'
          : args[1] === "IMAGENAME eq language_server_x64.exe" && !closed.length
            ? '"language_server_x64.exe","5012345","Console"' : "";
        return { status: 0, stdout };
      }) as unknown as typeof import("node:child_process").spawnSync,
      spawnProcess: (() => Object.assign(new EventEmitter(), { pid: 123, unref() {} })) as unknown as typeof import("node:child_process").spawn,
    });
    assert.equal(res.ok, true);
    assert.deepEqual(closed, [5012345]);
    for (const args of queries.filter(q => q.includes("/FI"))) {
      assert.match(args[1]!, /^IMAGENAME eq (Antigravity|language_server_x64)\.exe$/);
      assert.equal(args[3], "USERNAME eq tester");
    }
  });

  for (const platform of ["linux", "darwin"] as const) {
    it(`${platform} schedules a detached account worker without opening a terminal`, async (t) => {
      const root = fs.mkdtempSync(path.join(os.tmpdir(), "agy switch "));
      t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 4 }));
      const worker = path.join(root, "dist", "hooks", "sync-detached.mjs");
      fs.mkdirSync(path.dirname(worker), { recursive: true });
      fs.writeFileSync(worker, "");
      const res = await scheduleAntigravityRelaunchJob({
        platform, userHomeDir: root, pluginRootDir: root, pluginDataDir: root,
        env: { HOME: root, DISPLAY: ":0" }, credentialSwitch: null,
        targetOverride: path.join(root, platform === "darwin" ? "Antigravity.app" : "antigravity-app"),
        spawnProcess: ((bin: string, args: string[], options: import("node:child_process").SpawnOptions) => {
          assert.equal(bin, "/bin/sh");
          assert.equal(options.stdio, "ignore");
          assert.equal(options.detached, true);
          assert.equal(options.env?.AGY_FC_WORKER, worker);
          assert.match(args[1]!, /relaunch-worker.*<\/dev\/null >\/dev\/null 2>&1/);
          const { nonce } = JSON.parse(fs.readFileSync(options.env!.AGY_FC_JOB!, "utf8"));
          fs.writeFileSync(path.join(root, "relaunch-ack.json"), JSON.stringify({ nonce, state: "ready" }));
          return Object.assign(new EventEmitter(), { unref() {} });
        }) as unknown as typeof import("node:child_process").spawn,
      });
      assert.equal(res.confirmed, true);
      assert.equal(res.launchMethod, "posix-double-fork");
    });
  }

  it("distinguishes Ultra 20x vs Ultra 5x subscription tiers and sanitizes data-URI avatars", () => {
    assert.equal(
      resolveSubscriptionTierLabel({
        id: "g1-ultra-tier",
        name: "Google AI Ultra",
        upgradeSubscriptionText: "You are subscribed to the best Google AI plan.",
      }),
      "Ultra 20x",
    );
    assert.equal(
      resolveSubscriptionTierLabel({
        id: "g1-ultra-lite-tier",
        name: "Google AI Ultra",
        upgradeSubscriptionText: "Upgrade to higher Google AI Ultra for highest rate limits.",
        upgradeSubscriptionUri: "https://one.google.com/explore-plan/ai-ultra",
      }),
      "Ultra 5x",
    );
    assert.equal(
      resolveSubscriptionTierLabel({ id: "pro-tier", name: "Google AI Pro" }),
      "Pro",
    );

    const validPng = `data:image/png;base64,${Buffer.from("png-bytes").toString("base64")}`;
    assert.equal(sanitizeAvatarDataUrl(validPng), validPng);
    assert.equal(sanitizeAvatarDataUrl("https://example.com/avatar.png"), "");
    assert.equal(
      sanitizeAvatarDataUrl(`data:image/svg+xml;base64,${Buffer.from("<svg/>").toString("base64")}`),
      "",
    );
    assert.equal(
      sanitizeAvatarDataUrl(`data:image/png;base64,${"A".repeat(50_000)}`),
      "",
    );
  });

  it("supports 16 profiles with 32KB base64 avatars under 2 MiB store cap and promotes elapsed inactive resets", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "agy-fc-v080-avatars-"));
    const profilesPath = path.join(tmpDir, "account-profiles.json");
    const nowMs = 1_780_000_000_000;
    const bigAvatar = `data:image/jpeg;base64,${"QUJD".repeat(7500)}`; // 30,000 base64 chars

    try {
      for (let i = 0; i < 16; i++) {
        upsertLocalAccountProfile(
          profilesPath,
          {
            email: `member${i}@example.com`,
            displayName: `Member ${i}`,
            planTier: i % 2 === 0 ? "Ultra 20x" : "Ultra 5x",
            avatarDataUrl: bigAvatar,
            setActive: i === 0,
            buckets: [
              {
                bucketId: "gemini-5h",
                window: "5h",
                remainingPpm: 420_000,
                resetAtMs: nowMs - 60_000,
              },
              {
                bucketId: "3p-weekly",
                window: "weekly",
                remainingPpm: 750_000,
                resetAtMs: nowMs + 86_400_000,
              },
            ],
          },
          nowMs - 120_000 + i,
        );
      }

      const loaded = readLocalAccountProfiles(profilesPath);
      assert.equal(loaded.profiles.length, 16);
      assert.equal(loaded.profiles[0]?.avatarDataUrl, bigAvatar);

      const diskText = fs.readFileSync(profilesPath, "utf8");
      assert.equal(diskText.includes("member0@example.com"), false);

      // Inactive accounts have elapsed 5h reset promoted to 100%, while active account and future weekly stay unchanged
      const refreshed = refreshInactiveLocalAccountQuotas(profilesPath, nowMs);
      assert.equal(refreshed.updatedBuckets, 15);
      for (const prof of refreshed.store.profiles) {
        const g5 = prof.buckets.find((b) => b.bucketId === "gemini-5h");
        const c7 = prof.buckets.find((b) => b.bucketId === "3p-weekly");
        if (prof.profileKey === refreshed.store.activeProfileKey) {
          assert.equal(g5?.remainingPpm, 420_000);
        } else {
          assert.equal(g5?.remainingPpm, 1_000_000);
        }
        assert.equal(c7?.remainingPpm, 750_000);
      }
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("extracts credential metadata across go-keyring-base64 and rejects chimera email conflicts", () => {
    const email = "alpha.user@example.com";
    const blob = makeCredBlob(email, "1//refresh-alpha");
    const wrapped = `go-keyring-base64:${Buffer.from(blob, "utf8").toString("base64")}`;
    const meta = extractAccountCredentialMeta(wrapped);
    assert.equal(meta.email, email);
    assert.equal(meta.profileKey, deriveLocalProfileKey(email));
    assert.equal(meta.emailConflict, false);
    assert.match(meta.refreshHash, /^[0-9a-f]{12}$/);

    const conflictBlob = JSON.stringify({
      id_token_email: "alpha.user@example.com",
      id_token: makeJwtForEmail("other.user@example.com"),
      refresh_token: "1//refresh-conflict",
    });
    const conflictMeta = extractAccountCredentialMeta(conflictBlob);
    assert.equal(conflictMeta.emailConflict, true);
    assert.equal(conflictMeta.email, "");
  });

  it("syncs OS keyring backups + co-installed agy-powertools avatars/tiers/quotas and executes full detached account switch", async () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "agy-fc-v080-switch-"));
    const dataDir = path.join(tmpRoot, "fc-state");
    const ptDir = path.join(tmpRoot, "pt-state");
    const homeDir = path.join(tmpRoot, "home");
    const appData = path.join(tmpRoot, "appdata");
    const agyAppDir = path.join(appData, "Antigravity");
    const fakeExe = path.join(tmpRoot, "Antigravity.exe");
    const nowMs = 1_780_500_000_000;

    fs.mkdirSync(dataDir, { recursive: true });
    fs.mkdirSync(ptDir, { recursive: true });
    fs.mkdirSync(path.join(homeDir, ".gemini"), { recursive: true });
    fs.mkdirSync(agyAppDir, { recursive: true });
    fs.writeFileSync(fakeExe, "stub-exe", "utf8");
    fs.writeFileSync(
      path.join(homeDir, ".gemini", "jetski-standalone-oauth-token"),
      "stale-dictation-token",
      "utf8",
    );
    fs.writeFileSync(
      path.join(agyAppDir, "credential-user-scope"),
      "stale-scope",
      "utf8",
    );
    fs.writeFileSync(
      path.join(agyAppDir, "app_storage.json"),
      JSON.stringify({ "agy.onboarding.lastLoginUsername": "active.one@example.com" }, null, 2),
      "utf8",
    );

    const email1 = "active.one@example.com";
    const email2 = "family.two@example.com";
    const email3 = "backup.three@example.com";
    const key1 = deriveLocalProfileKey(email1);
    const key2 = deriveLocalProfileKey(email2);
    const key3 = deriveLocalProfileKey(email3);
    const avatar1 = `data:image/png;base64,${Buffer.from("av1").toString("base64")}`;
    const avatar2 = `data:image/jpeg;base64,${Buffer.from("av2").toString("base64")}`;
    const avatar3 = `data:image/webp;base64,${Buffer.from("av3").toString("base64")}`;

    try {
      const vault = new InMemoryAccountCredentialVault();
      // Active account is live in gemini:antigravity, while account 2 & 3 exist in agy-powertools slots
      vault.seedTarget(ACTIVE_ANTIGRAVITY_CRED_TARGET, makeCredBlob(email1, "1//rt-account-1"));
      vault.seedTarget(ptVaultTargetForAccountId("acct-22222222"), makeCredBlob(email2, "1//rt-account-2"));
      // Account 3 intentionally collides refresh token with Account 2 to test anti-chimera rejection!
      vault.seedTarget(ptVaultTargetForAccountId("acct-33333333"), makeCredBlob(email3, "1//rt-account-2"));

      fs.writeFileSync(
        path.join(ptDir, "accounts.json"),
        JSON.stringify(
          {
            activeId: "acct-11111111",
            accounts: [
              {
                id: "acct-11111111",
                email: email1,
                name: "Active One",
                alias: "",
                avatarUrl: avatar1,
                hasCredential: false,
                tier: {
                  id: "g1-ultra-tier",
                  name: "Google AI Ultra",
                  upgradeSubscriptionText: "You are subscribed to the best Google AI plan.",
                },
                syncedAtMs: nowMs - 10_000,
                groups: [
                  {
                    displayName: "Gemini",
                    buckets: [{ bucketId: "gemini-5h", window: "5h", remainingFraction: 0.85, resetTimeMs: nowMs + 3_600_000 }],
                  },
                ],
              },
              {
                id: "acct-22222222",
                email: email2,
                name: "Family Two",
                alias: "主号",
                avatarUrl: avatar2,
                hasCredential: true,
                tier: {
                  id: "g1-ultra-lite-tier",
                  name: "Google AI Ultra",
                  upgradeSubscriptionUri: "https://one.google.com/explore-plan/ai-ultra",
                },
                syncedAtMs: nowMs - 86_400_000,
                groups: [
                  {
                    displayName: "Gemini",
                    buckets: [{ bucketId: "gemini-5h", window: "5h", remainingFraction: 0.4, resetTimeMs: nowMs - 3_600_000 }],
                  },
                  {
                    displayName: "Claude / GPT",
                    buckets: [{ bucketId: "claude-5h", window: "5h", remainingFraction: 1, resetTimeMs: null }],
                  },
                ],
              },
              {
                id: "acct-33333333",
                email: email3,
                name: "Collision Three",
                alias: "副号",
                avatarUrl: avatar3,
                hasCredential: true,
                tier: { id: "pro", name: "Pro" },
                syncedAtMs: nowMs - 50_000,
                groups: [],
              },
            ],
          },
          null,
          2,
        ),
        "utf8",
      );

      const slotsCheck = convertPowertoolsGroupsToQuotaSlots([
        {
          displayName: "Claude / GPT",
          buckets: [{ bucketId: "c", window: "weekly", remainingFraction: 0.25, resetTimeMs: nowMs + 90_000 }],
        },
      ]);
      assert.equal(slotsCheck[0]?.bucketId, "3p-weekly");
      assert.equal(slotsCheck[0]?.remainingPpm, 250_000);

      // Seed active profile in agy-family-control first
      upsertLocalAccountProfile(
        path.join(dataDir, "account-profiles.json"),
        {
          email: email1,
          displayName: "Active One",
          mode: "personal_bypass",
          isFamilyAccount: false,
          buckets: [],
        },
        nowMs - 20_000,
      );

      const syncRes = syncLocalAccountVaultAndPowertoolsInterop({
        pluginDataDir: dataDir,
        userHomeDir: homeDir,
        powertoolsDataDir: ptDir,
        activeEmailHint: email1,
        vault,
        nowMs,
      });

      assert.equal(syncRes.activeBackedUp, true);
      assert.equal(syncRes.store.profiles.length, 3);

      // Verify zero plaintext emails on disk in account-profiles.json
      const profilesRaw = fs.readFileSync(path.join(dataDir, "account-profiles.json"), "utf8");
      assert.equal(profilesRaw.includes(email1), false);
      assert.equal(profilesRaw.includes(email2), false);
      assert.equal(profilesRaw.includes(email3), false);

      const p1 = syncRes.store.profiles.find((p) => p.profileKey === key1);
      const p2 = syncRes.store.profiles.find((p) => p.profileKey === key2);
      const p3 = syncRes.store.profiles.find((p) => p.profileKey === key3);
      assert.equal(p1?.planTier, "Ultra 20x");
      assert.equal(p1?.avatarDataUrl, avatar1);
      assert.equal(p1?.hasCredential, true);
      assert.equal(p1?.needsRelogin, false);

      assert.equal(p2?.planTier, "Ultra 5x");
      assert.equal(p2?.alias, "主号");
      assert.equal(p2?.avatarDataUrl, avatar2);
      assert.equal(p2?.hasCredential, true);
      assert.equal(p2?.needsRelogin, false);
      // Elapsed 5h bucket on inactive account 2 was promoted to 100%
      assert.equal(p2?.buckets.find((b) => b.bucketId === "gemini-5h")?.remainingPpm, 1_000_000);

      // Account 3 had colliding refreshHash with Account 2 -> flagged needsRelogin!
      assert.equal(p3?.hasCredential, false);
      assert.equal(p3?.needsRelogin, true);

      // Co-installed agy-powertools active account was healed too!
      const healedPt = JSON.parse(fs.readFileSync(path.join(ptDir, "accounts.json"), "utf8")) as {
        accounts: Array<{ id: string; hasCredential: boolean }>;
      };
      assert.equal(
        healedPt.accounts.find((a) => a.id === "acct-11111111")?.hasCredential,
        true,
      );

      // Attempt switching to colliding Account 3 fails closed with needsRelogin
      const blockedSwitch = await switchLocalAccount({
        pluginDataDir: dataDir,
        pluginRootDir: tmpRoot,
        profileKey: key3,
        userHomeDir: homeDir,
        appDataDir: appData,
        powertoolsDataDir: ptDir,
        vault,
        nowMs,
      });
      assert.equal(blockedSwitch.ok, false);
      assert.equal(blockedSwitch.needsRelogin, true);

      // Switch to valid Account 2 writes zero-PII relaunch-job.json & executes worker cleanly
      let appRunning = true;
      let lsRunning = true;
      let relaunchedTarget = "";
      let relaunchedArgs: string[] = [];

      const mockWorkerLauncher = ((
        _cmd: string,
        _args: readonly string[],
      ): ChildProcess => {
        const jobFile = path.join(dataDir, "relaunch-job.json");
        // Verify zero plaintext email in relaunch-job.json BEFORE worker consumes it!
        const jobDisk = fs.readFileSync(jobFile, "utf8");
        assert.equal(jobDisk.includes(email2), false);
        assert.equal(jobDisk.includes("expectedEmail"), false);

        void runRelaunchWorkerJob(jobFile, {
          now: () => nowMs,
          vault,
          allowAnyTargetForTest: true,
          powertoolsDataDir: ptDir,
          settleMs: 10,
          postExitSettleMs: 10,
          pollMs: 10,
          listTargetPids: () => (appRunning ? [42424] : []),
          listLanguageServerPids: () => (lsRunning ? [42425] : []),
          gracefulClosePids: (pids) => {
            // Confirm active CredMan was NOT touched while processes were still alive!
            assert.equal(vault.inspectTarget(ACTIVE_ANTIGRAVITY_CRED_TARGET).profileKey, key1);
            if (pids.includes(42424)) appRunning = false;
            if (pids.includes(42425)) lsRunning = false;
          },
          spawnProcess: ((targetBin: string, targetArgs: readonly string[]) => {
            relaunchedTarget = targetBin;
            relaunchedArgs = [...targetArgs];
            const fake = new EventEmitter() as ChildProcess;
            Object.assign(fake, { pid: 55555, unref: () => fake });
            return fake;
          }) as typeof import("node:child_process").spawn,
        });

        const fakeChild = new EventEmitter() as ChildProcess;
        Object.assign(fakeChild, { pid: 51515, unref: () => fakeChild });
        return fakeChild;
      }) as typeof import("node:child_process").spawn;

      // Create dummy worker script so scheduleAntigravityRelaunchJob sees workerScript exists
      fs.mkdirSync(path.join(tmpRoot, "dist", "hooks"), { recursive: true });
      fs.writeFileSync(path.join(tmpRoot, "dist", "hooks", "sync-detached.mjs"), "// stub", "utf8");

      const switchRes = await switchLocalAccount({
        pluginDataDir: dataDir,
        pluginRootDir: tmpRoot,
        profileKey: key2,
        userHomeDir: homeDir,
        appDataDir: appData,
        powertoolsDataDir: ptDir,
        env: { APPDATA: appData, LOCALAPPDATA: tmpRoot },
        vault,
        targetOverride: fakeExe,
        spawnProcess: mockWorkerLauncher,
        ackTimeoutMs: 2000,
        nowMs,
      });

      assert.equal(switchRes.ok, true);
      assert.equal(switchRes.relaunching, true);

      // Wait briefly for detached worker promise to finish launch step
      for (let i = 0; i < 40 && !relaunchedTarget; i++) {
        await new Promise((r) => setTimeout(r, 20));
      }

      assert.equal(relaunchedTarget, fakeExe);
      assert.deepEqual(relaunchedArgs, ["--remote-debugging-port=0"]);
      assert.equal(vault.inspectTarget(ACTIVE_ANTIGRAVITY_CRED_TARGET).profileKey, key2);
      assert.equal(fs.existsSync(path.join(agyAppDir, "credential-user-scope")), false);
      assert.equal(
        fs.existsSync(path.join(homeDir, ".gemini", "jetski-standalone-oauth-token")),
        false,
      );
      const updatedAppStorage = JSON.parse(
        fs.readFileSync(path.join(agyAppDir, "app_storage.json"), "utf8"),
      ) as Record<string, string>;
      assert.equal(updatedAppStorage["agy.onboarding.lastLoginUsername"], email2);
      assert.equal(
        readLocalAccountProfiles(path.join(dataDir, "account-profiles.json")).activeProfileKey,
        key2,
      );
      const syncedPtAfterSwitch = JSON.parse(
        fs.readFileSync(path.join(ptDir, "accounts.json"), "utf8"),
      ) as { activeId: string };
      assert.equal(syncedPtAfterSwitch.activeId, "acct-22222222");

      // Antigravity 2.41.1+ unified credential target (`gemini:antigravity-unified`): backs up active account even when legacy `gemini:antigravity` is absent, and updates BOTH targets on switch!
      const emailUnifiedOnly = "unified.only@example.com";
      const keyUnifiedOnly = deriveLocalProfileKey(emailUnifiedOnly);
      vault.removeTarget(ACTIVE_ANTIGRAVITY_CRED_TARGET);
      vault.seedTarget(
        ACTIVE_UNIFIED_ANTIGRAVITY_CRED_TARGET,
        makeCredBlob(emailUnifiedOnly, "1//rt-unified-only"),
      );
      upsertLocalAccountProfile(
        path.join(dataDir, "account-profiles.json"),
        { email: emailUnifiedOnly, planTier: "Ultra 20x", setActive: true, buckets: [] },
        nowMs + 1000,
      );
      const unifiedSync = syncLocalAccountVaultAndPowertoolsInterop({
        pluginDataDir: dataDir,
        userHomeDir: homeDir,
        powertoolsDataDir: ptDir,
        vault,
        nowMs: nowMs + 1000,
      });
      assert.equal(unifiedSync.activeBackedUp, true);
      const unifiedProf = unifiedSync.store.profiles.find((p) => p.profileKey === keyUnifiedOnly);
      assert.equal(unifiedProf?.hasCredential, true);
      assert.equal(unifiedProf?.needsRelogin, false);

      relaunchedTarget = "";
      const switchBackRes = await switchLocalAccount({
        pluginDataDir: dataDir,
        pluginRootDir: tmpRoot,
        profileKey: key2,
        userHomeDir: homeDir,
        appDataDir: appData,
        powertoolsDataDir: ptDir,
        env: { APPDATA: appData, LOCALAPPDATA: tmpRoot },
        vault,
        targetOverride: fakeExe,
        spawnProcess: mockWorkerLauncher,
        ackTimeoutMs: 2000,
        nowMs: nowMs + 2000,
      });
      assert.equal(switchBackRes.ok, true);
      for (let i = 0; i < 40 && !relaunchedTarget; i++) {
        await new Promise((r) => setTimeout(r, 20));
      }
      assert.equal(vault.inspectTarget(ACTIVE_ANTIGRAVITY_CRED_TARGET).profileKey, key2);
      assert.equal(vault.inspectTarget(ACTIVE_UNIFIED_ANTIGRAVITY_CRED_TARGET).profileKey, key2);

      // Test prepareAddLocalAccount + completeAddLocalAccount for a brand-new 4th account
      const prep = prepareAddLocalAccount({
        pluginDataDir: dataDir,
        pendingAlias: "新工作号",
        userHomeDir: homeDir,
        powertoolsDataDir: ptDir,
        vault,
        nowMs: nowMs + 1000,
      });
      assert.equal(prep.ok, true);
      assert.equal(prep.prevProfileKey, key2);

      const email4 = "brand.new@example.com";
      const key4 = deriveLocalProfileKey(email4);
      vault.seedTarget(ACTIVE_ANTIGRAVITY_CRED_TARGET, makeCredBlob(email4, "1//rt-account-4"));

      const added = await completeAddLocalAccount({
        pluginDataDir: dataDir,
        pluginRootDir: tmpRoot,
        userHomeDir: homeDir,
        appDataDir: appData,
        powertoolsDataDir: ptDir,
        vault,
        triggerRelaunch: false,
        nowMs: nowMs + 2000,
      });
      assert.equal(added.ok, true);
      assert.equal(added.profileKey, key4);
      assert.equal(added.accountChanged, true);
      assert.equal(vault.inspectTarget(fcVaultTargetForProfileKey(key4)).exists, true);
      assert.equal(
        added.store.profiles.find((p) => p.profileKey === key4)?.alias,
        "新工作号",
      );
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  it("evaluates v0.8.1 dynamic elastic quotas (25% / 35% >=60% / 40% tail >50% + custom Web-Admin policies) and 0.5% Ultra 20x calibration segments", () => {
    const nowMs = 1_781_000_000_000;

    // 1) Normal elastic active (pool = 62% >= 60%, 2h left on 5h bucket) -> 35% ceiling
    const normalElastic = computeEffectiveMemberBudget({
      bucketId: "3p-5h",
      windowResetAtMs: nowMs + 120 * 60_000,
      nowMs,
      allocatedPpm: 250_000,
      burstMaxPpm: 350_000,
      myUsedPpm: 175_000,
      poolOfficialRemainingPpm: 620_000,
    });
    assert.equal(normalElastic.elasticFrozen, false);
    assert.equal(normalElastic.tailReleaseActive, false);
    assert.equal(normalElastic.effectiveCeilingPpm, 350_000);
    assert.equal(normalElastic.utilizationPpm, 500_000);

    // 2) Normal elastic frozen outside tail window (pool = 55% < 60%, 2h left on 5h bucket) -> snaps back to 25% base
    const normalFrozen = computeEffectiveMemberBudget({
      bucketId: "3p-5h",
      windowResetAtMs: nowMs + 120 * 60_000,
      nowMs,
      allocatedPpm: 250_000,
      burstMaxPpm: 350_000,
      myUsedPpm: 250_000,
      poolOfficialRemainingPpm: 550_000,
    });
    assert.equal(normalFrozen.elasticFrozen, true);
    assert.equal(normalFrozen.tailReleaseActive, false);
    assert.equal(normalFrozen.effectiveCeilingPpm, 250_000);
    assert.equal(normalFrozen.utilizationPpm, 1_000_000);

    // 3) Tail-Window Precedence Rule: inside last 45m (5h) or last 24h (weekly) with pool = 55% (>50% even though <60%!)
    //    MUST unfreeze (`elasticFrozen === false`) and expand to 40% (`400_000` PPM)!
    const tailPrecedence5h = computeEffectiveMemberBudget({
      bucketId: "3p-5h",
      windowResetAtMs: nowMs + 30 * 60_000,
      nowMs,
      allocatedPpm: 250_000,
      burstMaxPpm: 350_000,
      tailBurstMaxPpm: 400_000,
      tailPoolFloorPpm: 500_000,
      elasticFreezeFloorPpm: 600_000,
      serverElasticFrozen: true, // Even if pre-tail snapshot had serverElasticFrozen=true!
      myUsedPpm: 200_000,
      poolOfficialRemainingPpm: 550_000,
    });
    assert.equal(tailPrecedence5h.tailReleaseActive, true);
    assert.equal(tailPrecedence5h.elasticFrozen, false);
    assert.equal(tailPrecedence5h.effectiveCeilingPpm, 400_000);

    const tailPrecedenceWeekly = computeEffectiveMemberBudget({
      bucketId: "gemini-weekly",
      windowResetAtMs: nowMs + 18 * 3_600_000, // 18h <= 24h weekly tail window
      nowMs,
      allocatedPpm: 250_000,
      burstMaxPpm: 350_000,
      myUsedPpm: 100_000,
      poolOfficialRemainingPpm: 501_000, // > 50%
    });
    assert.equal(tailPrecedenceWeekly.tailReleaseActive, true);
    assert.equal(tailPrecedenceWeekly.elasticFrozen, false);
    assert.equal(tailPrecedenceWeekly.effectiveCeilingPpm, 400_000);

    // 4) Inside tail window when pool <= 50% (500,000 PPM) -> tail release inactive, <60% freeze snaps back to 25% base
    const tailFrozen = computeEffectiveMemberBudget({
      bucketId: "3p-5h",
      windowResetAtMs: nowMs + 20 * 60_000,
      nowMs,
      allocatedPpm: 250_000,
      burstMaxPpm: 350_000,
      myUsedPpm: 250_000,
      poolOfficialRemainingPpm: 500_000,
    });
    assert.equal(tailFrozen.tailReleaseActive, false);
    assert.equal(tailFrozen.elasticFrozen, true);
    assert.equal(tailFrozen.effectiveCeilingPpm, 250_000);

    // 5) Custom dynamic Web-Admin overrides (e.g. 20% base, 48% burst >=55% pool, 62% tail >42% pool in last 90m)
    const customAdmin = computeEffectiveMemberBudget({
      bucketId: "3p-5h",
      windowResetAtMs: nowMs + 75 * 60_000,
      nowMs,
      allocatedPpm: 200_000,
      burstMaxPpm: 480_000,
      elasticFreezeFloorPpm: 550_000,
      tailBurstMaxPpm: 620_000,
      tailPoolFloorPpm: 420_000,
      tailWindowMinutes: 90,
      myUsedPpm: 310_000,
      poolOfficialRemainingPpm: 450_000,
    });
    assert.equal(customAdmin.tailReleaseActive, true);
    assert.equal(customAdmin.elasticFrozen, false);
    assert.equal(customAdmin.effectiveCeilingPpm, 620_000);

    // 5b) Legacy fixed-share policy (allocated = burst = 25%, tailBurstMaxPpm omitted) stays 25% inside tail window (parity with HUD personalMeter)
    const fixedShareInTail = computeEffectiveMemberBudget({
      bucketId: "3p-5h",
      windowResetAtMs: nowMs + 20 * 60_000,
      nowMs,
      allocatedPpm: 250_000,
      burstMaxPpm: 250_000,
      myUsedPpm: 150_000,
      poolOfficialRemainingPpm: 800_000,
    });
    assert.equal(fixedShareInTail.tailReleaseActive, false);
    assert.equal(fixedShareInTail.effectiveCeilingPpm, 250_000);

    // Explicit server tailReleaseActive:true (even when tailBurstMaxPpm omitted) still expands to 40%
    const serverExplicitTail = computeEffectiveMemberBudget({
      bucketId: "3p-5h",
      nowMs,
      allocatedPpm: 250_000,
      burstMaxPpm: 250_000,
      tailReleaseActive: true,
      myUsedPpm: 150_000,
      poolOfficialRemainingPpm: 800_000,
    });
    assert.equal(serverExplicitTail.tailReleaseActive, true);
    assert.equal(serverExplicitTail.effectiveCeilingPpm, 400_000);

    // 6) Calibration parity: 0.5% (5,000 PPM) weekly drop on Google AI Ultra 20x ($1,800 weekly pool -> $9.00 for 0.5%) qualifies!
    const ultra20xWeeklySeg = analyzeQuotaCheckpointSegment({
      bucketId: "3p-weekly",
      window: "7d",
      prevRemainingPpm: 900_000,
      prevResetAtMs: nowMs + 5 * 86_400_000,
      currRemainingPpm: 895_000, // 5,000 PPM = 0.5%
      currResetAtMs: nowMs + 5 * 86_400_000,
      localSegmentStepsCount: 4,
      localSegmentCostMicroUsd: 9_000_000, // $9.00 -> impliedFull = $1,800.00 (1,800,000,000 micro-USD <= $5,000 ceiling)
    });
    assert.equal(ultra20xWeeklySeg.eligibleForLocalCalibration, true);
    assert.equal(ultra20xWeeklySeg.estimatedFullPoolMicroUsd, 1_800_000_000);

    // 5h bucket requires >= 1.5% (15,000 PPM); 1.0% (10,000 PPM) waits to accumulate
    const sub5hSeg = analyzeQuotaCheckpointSegment({
      bucketId: "3p-5h",
      window: "5h",
      prevRemainingPpm: 900_000,
      prevResetAtMs: nowMs + 3 * 3_600_000,
      currRemainingPpm: 890_000, // 10,000 PPM < 15,000 PPM
      currResetAtMs: nowMs + 3 * 3_600_000,
      localSegmentStepsCount: 4,
      localSegmentCostMicroUsd: 3_500_000,
    });
    assert.equal(sub5hSeg.eligibleForLocalCalibration, false);

    // Sanity bound rejects corrupt > $5,000 implied full pool
    const corruptSeg = analyzeQuotaCheckpointSegment({
      bucketId: "3p-weekly",
      window: "7d",
      prevRemainingPpm: 900_000,
      prevResetAtMs: nowMs + 5 * 86_400_000,
      currRemainingPpm: 895_000,
      currResetAtMs: nowMs + 5 * 86_400_000,
      localSegmentStepsCount: 4,
      localSegmentCostMicroUsd: 40_000_000, // $40 / 0.5% = $8,000 > $5,000 ceiling
    });
    assert.equal(corruptSeg.eligibleForLocalCalibration, false);
  });

  it("accumulates multi-turn Ultra 20x sub-0.5% drops in FamilyControlRuntime without checkpoint overwrite starvation", async () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "agy-fc-v081-cp-accum-"));
    const pluginDataDir = path.join(tmpRoot, "state");
    const homeDir = path.join(tmpRoot, "home");
    const appDataDir = path.join(tmpRoot, "appdata");
    const brainDir = path.join(homeDir, ".gemini", "antigravity", "brain", "11111111-1111-4111-8111-111111111111", ".system_generated", "logs");
    fs.mkdirSync(pluginDataDir, { recursive: true });
    fs.mkdirSync(path.join(appDataDir, "Antigravity"), { recursive: true });
    fs.mkdirSync(brainDir, { recursive: true });

    const familyEmail = "family.ultra@example.com";
    fs.writeFileSync(
      path.join(appDataDir, "Antigravity", "app_storage.json"),
      JSON.stringify({ "agy.onboarding.lastLoginUsername": familyEmail }),
      "utf8",
    );

    const familyId = "00000000-0000-4000-8000-000000000081";
    const passkey = generateFamilyPasskey();
    const derived = await deriveFamilyKeys(passkey, familyId);
    const blindId = await computeAccountBlindId(derived.kBlind, familyEmail);

    let currentWeeklyRemainingFraction = 0.900; // Starts at 90.0%
    const baseNowMs = Date.now();
    const weeklyResetIso = new Date(baseNowMs + 5 * 86_400_000).toISOString();
    const capturedCalibrationBatches: Array<unknown[]> = [];
    let stepCounter = 0;

    const appendBilledStep = (tokens?: { inputTokens: number; outputTokens: number }) => {
      stepCounter++;
      const line = JSON.stringify({
        type: "PLANNER_RESPONSE",
        status: "DONE",
        step_index: stepCounter,
        model: "claude-opus-4-6-thinking",
        created_at: new Date().toISOString(),
        input_tokens: tokens?.inputTokens ?? 40_000,
        output_tokens: tokens?.outputTokens ?? 12_000,
      });
      fs.appendFileSync(path.join(brainDir, "transcript.jsonl"), `${line}\n`, "utf8");
    };

    const lsServer = http.createServer((req, res) => {
      if (req.url === "/healthz") {
        res.writeHead(200).end("ok");
        return;
      }
      if (req.url?.endsWith("/GetUserStatus")) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            userStatus: {
              email: familyEmail,
              name: "Ultra Member",
              planStatus: { planInfo: { planName: "Google AI Ultra" } },
            },
          }),
        );
        return;
      }
      if (req.url?.endsWith("/RetrieveUserQuotaSummary")) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            response: {
              groups: [
                {
                  groupName: "Claude",
                  buckets: [
                    {
                      bucketId: "3p-weekly",
                      window: "7d",
                      remainingFraction: currentWeeklyRemainingFraction,
                      resetTime: weeklyResetIso,
                    },
                  ],
                },
              ],
            },
          }),
        );
        return;
      }
      res.writeHead(404).end();
    });
    await new Promise<void>((resolve) => lsServer.listen(0, "127.0.0.1", () => resolve()));
    const lsPort = (lsServer.address() as AddressInfo).port;

    const mockFetch: typeof globalThis.fetch = async (input, init) => {
      const urlStr = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (urlStr.startsWith(`http://127.0.0.1:${lsPort}`)) {
        return globalThis.fetch(input, init);
      }
      const parsed = new URL(urlStr);
      if (parsed.hostname === "hub.example.com") {
        if (parsed.pathname === "/api/v1/agent/enroll") {
          return new Response(
            JSON.stringify({
              ok: true,
            }),
            { status: 200 },
          );
        }
        if (parsed.pathname === "/api/v1/agent/identity-probe") {
          return new Response(
            JSON.stringify({
              ok: true,
              serverTimeMs: Date.now(),
              accountMatched: true,
              accessPolicy: "authorized",
            }),
            { status: 200 },
          );
        }
        if (parsed.pathname === "/api/v1/sync/pulse") {
          const body = JSON.parse(String(init?.body ?? "{}")) as { calibrationSamples?: unknown[] };
          if (Array.isArray(body.calibrationSamples) && body.calibrationSamples.length > 0) {
            capturedCalibrationBatches.push(body.calibrationSamples);
          }
          return new Response(
            JSON.stringify({
              serverTimeMs: baseNowMs,
              accountMatched: true,
              accessPolicy: "authorized",
              policyRevision: 1,
              ack: { inserted: 1, updated: 0, unchanged: 0 },
              myBucketBudgets: [
                {
                  bucketId: "3p-weekly",
                  windowResetAtMs: Date.parse(weeklyResetIso),
                  allocatedPpm: 250_000,
                  burstMaxPpm: 350_000,
                  tailBurstMaxPpm: 400_000,
                  tailPoolFloorPpm: 500_000,
                  tailWindowMinutes: 1440,
                  elasticFreezeFloorPpm: 600_000,
                  approvedExtraPpm: 0,
                  myUsedPpm: 20_000,
                  poolOfficialRemainingPpm: Math.round(currentWeeklyRemainingFraction * 1_000_000),
                  elasticFrozen: false,
                  hardBlockEnabled: true,
                },
              ],
              peerActiveLeases: [],
            }),
            { status: 200 },
          );
        }
      }
      return new Response("not found", { status: 404 });
    };

    const runtime = new FamilyControlRuntime({
      pluginDataDir,
      userHomeDir: homeDir,
      appDataDir,
      env: {
        ANTIGRAVITY_LS_ADDRESS: `http://127.0.0.1:${lsPort}`,
        ANTIGRAVITY_CSRF_TOKEN: "csrf-test",
        APPDATA: appDataDir,
      },
      vaultProvider: new InMemoryVaultProvider(),
      fetchImpl: mockFetch,
    });

    try {
      const enrolled = await runtime.enrollFamilyHub({
        endpointUrl: "https://hub.example.com",
        familyId,
        enrollmentCode: "TEST-JOIN-081",
        familyPasskey: passkey,
      });
      assert.equal(enrolled.enrolled, true);
      assert.equal((await runtime.refreshNow()).activeAccountBlindId, blindId);

      // Pulse 2: +2 steps, -0.2% (2,000 PPM < 5,000 PPM) -> must NOT emit yet AND must NOT overwrite baseline checkpoint!
      appendBilledStep();
      appendBilledStep();
      currentWeeklyRemainingFraction = 0.898;
      await runtime.refreshNow();
      assert.equal(capturedCalibrationBatches.length, 0);

      // Pulse 3: +1 step (total 3 steps), -0.2% more (cumulative -0.4% = 4,000 PPM < 5,000 PPM) -> still accumulating!
      appendBilledStep();
      currentWeeklyRemainingFraction = 0.896;
      await runtime.refreshNow();
      assert.equal(capturedCalibrationBatches.length, 0);

      // Pulse 4: +1 step (total 4 steps), -0.15% more (cumulative -0.55% = 5,500 PPM >= 5,000 PPM) -> emits clean sample!
      appendBilledStep();
      currentWeeklyRemainingFraction = 0.8945;
      await runtime.refreshNow();
      assert.equal(capturedCalibrationBatches.length, 1);
      const emitted = capturedCalibrationBatches[0]?.[0] as {
        bucketId: string;
        deltaRemainingPpm: number;
        deltaCostMicroUsd: number;
      };
      assert.equal(emitted.bucketId, "3p-weekly");
      assert.equal(emitted.deltaRemainingPpm, 5_500);
      assert.ok(emitted.deltaCostMicroUsd > 0);

      // Pulse 5: Sub-1% remote peer drop (-0.7% = 7,000 PPM < 10,000 PPM) with 0 local steps -> advances baseline checkpoint so peer usage NEVER pollutes subsequent local steps!
      currentWeeklyRemainingFraction = 0.8875; // 89.45% -> 88.75% (-7,000 PPM, 0 local steps)
      await runtime.refreshNow();
      assert.equal(capturedCalibrationBatches.length, 1);

      // Pulse 6: 3 small local steps with only -0.1% local drop (88.75% -> 88.65% = 1,000 PPM < 5,000 PPM) -> must NOT inherit peer's 0.7% drop!
      appendBilledStep();
      appendBilledStep();
      appendBilledStep();
      currentWeeklyRemainingFraction = 0.8865;
      await runtime.refreshNow();
      assert.equal(capturedCalibrationBatches.length, 1);

      // Pulse 7: Tainted segment (>= 3 huge steps costing >$40 for only -0.5% total drop -> implied >$8,000 > $5,000 sanity ceiling) -> rejected AND advances checkpoint instead of deadlocking!
      appendBilledStep({ inputTokens: 3_000_000, outputTokens: 800_000 });
      currentWeeklyRemainingFraction = 0.8825; // cumulative from 88.75% is 5,000 PPM >= 5,000 PPM with 4 steps, cost > $35 -> implied > $7,000
      await runtime.refreshNow();
      assert.equal(capturedCalibrationBatches.length, 1);

      // Pulse 8: Clean 3-step normal Ultra 20x segment (-0.55% = 5,500 PPM from 88.25% -> 87.70%) recovers immediately and emits cleanly!
      appendBilledStep();
      appendBilledStep();
      appendBilledStep();
      currentWeeklyRemainingFraction = 0.877;
      await runtime.refreshNow();
      assert.equal(capturedCalibrationBatches.length, 2);
      const recovered = capturedCalibrationBatches[1]?.[0] as {
        bucketId: string;
        deltaRemainingPpm: number;
      };
      assert.equal(recovered.bucketId, "3p-weekly");
      assert.equal(recovered.deltaRemainingPpm, 5_500);
    } finally {
      runtime.close();
      lsServer.close();
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  it("verifies Cross-OS parity across macOS (darwin) and Linux (desktop Secret Service + headless Remote-SSH degradation)", async () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "agy-fc-v081-cross-os-"));
    const nowMs = 1_781_500_000_000;
    const emailA = "mac.one@example.com";
    const emailB = "mac.two@example.com";
    const keyA = deriveLocalProfileKey(emailA);
    const keyB = deriveLocalProfileKey(emailB);

    try {
      // --- A. macOS (darwin) Keychain, ~/Library/Application Support paths, top-level quota-snapshots.json & POSIX ps drain ---
      const macHome = path.join(tmpRoot, "mac-home");
      const macDataDir = path.join(macHome, "Library", "Application Support", "agy-family-control", "state");
      const macAgyProfileDir = path.join(macHome, "Library", "Application Support", "Antigravity");
      const macPtAppSupportDir = path.join(macHome, "Library", "Application Support", "agy-powertools");
      const macAppBundle = path.join(macHome, "Applications", "Antigravity.app");
      fs.mkdirSync(macDataDir, { recursive: true });
      fs.mkdirSync(macAgyProfileDir, { recursive: true });
      fs.mkdirSync(macPtAppSupportDir, { recursive: true });
      fs.mkdirSync(macAppBundle, { recursive: true });
      fs.mkdirSync(path.join(macHome, ".gemini"), { recursive: true });
      fs.writeFileSync(path.join(macAgyProfileDir, "credential-user-scope"), "mac-stale-scope", "utf8");
      fs.writeFileSync(
        path.join(macAgyProfileDir, "app_storage.json"),
        JSON.stringify({ "agy.onboarding.lastLoginUsername": emailA }),
        "utf8",
      );

      // Verify macOS powertools data dir resolution & real v2.20.8 top-level `quota-snapshots.json` (`observedAt`)
      fs.writeFileSync(
        path.join(macPtAppSupportDir, "accounts.json"),
        JSON.stringify({
          activeId: "pt-mac-a",
          accounts: [
            { id: "pt-mac-a", email: emailA, name: "Mac One", hasCredential: true, syncedAtMs: nowMs - 60_000, groups: [] },
            { id: "pt-mac-b", email: emailB, name: "Mac Two", hasCredential: true, syncedAtMs: nowMs - 120_000, groups: [] },
          ],
        }),
        "utf8",
      );
      fs.writeFileSync(
        path.join(macPtAppSupportDir, "quota-snapshots.json"),
        JSON.stringify({
          [emailB.toUpperCase()]: {
            email: emailB,
            observedAt: nowMs - 5_000,
            groups: [
              {
                displayName: "Gemini",
                buckets: [{ bucketId: "gemini-weekly", window: "weekly", remainingFraction: 0.72, resetTimeMs: nowMs + 86_400_000 }],
              },
            ],
          },
        }),
        "utf8",
      );
      assert.equal(
        resolvePowertoolsPluginDataDir(macHome, undefined, { platform: "darwin", env: {} }),
        macPtAppSupportDir,
      );

      // Mock `/usr/bin/security` (`find-generic-password` + `-i` stdin write) for `darwin-keychain`
      const macKeychainStore = new Map<string, string>();
      macKeychainStore.set("gemini:antigravity", makeCredBlob(emailA, "mock_rt_mac_a"));
      macKeychainStore.set("agy-powertools-account:pt-mac-b", makeCredBlob(emailB, "mock_rt_mac_b"));

      const mockMacSpawnSync = ((cmd: string, args?: readonly string[], opts?: { input?: string | Buffer }) => {
        const argv = args ?? [];
        if (cmd === "/usr/bin/security" && argv[0] === "find-generic-password") {
          const svc = argv[argv.indexOf("-s") + 1] ?? "";
          const acc = argv[argv.indexOf("-a") + 1] ?? "";
          const val = macKeychainStore.get(`${svc}:${acc}`);
          if (val === undefined) {
            return { status: 44, stdout: "", stderr: "The specified item could not be found in the keychain." };
          }
          return { status: 0, stdout: `${val}\n`, stderr: "" };
        }
        if (cmd === "/usr/bin/security" && argv[0] === "-i") {
          const stdinLine = String(opts?.input ?? "").trim();
          // Verify zero secrets in argv; stdin carries `-X <hex>`
          const match = /add-generic-password -U -s "([^"]+)" -a "([^"]+)" -X ([0-9a-fA-F]+)$/.exec(stdinLine);
          assert.ok(match, `Expected security -i hex stdin command, got: ${stdinLine}`);
          macKeychainStore.set(`${match[1]}:${match[2]}`, Buffer.from(match[3]!, "hex").toString("utf8"));
          return { status: 0, stdout: "", stderr: "" };
        }
        return { status: 1, stdout: "", stderr: "unexpected command" };
      }) as unknown as typeof import("node:child_process").spawnSync;

      const macVault = createAccountCredentialVault({
        platform: "darwin",
        env: { HOME: macHome },
        runSpawn: mockMacSpawnSync,
      });
      assert.equal(macVault.backend, "darwin-keychain");
      assert.equal(macVault.isSupported(), true);

      const macSynced = syncLocalAccountVaultAndPowertoolsInterop({
        pluginDataDir: macDataDir,
        userHomeDir: macHome,
        platform: "darwin",
        env: { HOME: macHome },
        activeEmailHint: emailA,
        vault: macVault,
        nowMs,
      });
      assert.equal(macSynced.activeBackedUp, true);
      const macProfB = macSynced.store.profiles.find((p) => p.profileKey === keyB);
      assert.equal(macProfB?.hasCredential, true);
      // Adopted top-level `quota-snapshots.json` (`observedAt`) for emailB!
      assert.equal(macProfB?.buckets.find((b) => b.bucketId === "gemini-weekly")?.remainingPpm, 720_000);

      // Test macOS relaunch + POSIX `ps` draining (`Antigravity.app/Contents/MacOS/Antigravity` + `language_server_macos_arm64`)
      const macPluginRoot = path.join(tmpRoot, "mac-plugin");
      fs.mkdirSync(path.join(macPluginRoot, "dist", "hooks"), { recursive: true });
      fs.writeFileSync(path.join(macPluginRoot, "dist", "hooks", "sync-detached.mjs"), "// stub", "utf8");

      let macAppAlive = true;
      let macLsAlive = true;
      const closedMacPids: number[] = [];
      let macOpenCmd = "";
      let macOpenArgs: string[] = [];

      const mockMacPs = (() => {
        const lines = [
          "501 99900 /opt/homebrew/bin/node /tmp/relaunch-worker",
          "502 77777 /Applications/Antigravity.app/Contents/MacOS/Antigravity", // Other UID 502 must be ignored!
        ];
        if (macAppAlive) {
          lines.push(`501 61001 ${macAppBundle}/Contents/MacOS/Antigravity --remote-debugging-port=0`);
        }
        if (macLsAlive) {
          lines.push(`501 61002 ${macAppBundle}/Contents/Resources/app/extensions/antigravity/bin/language_server_macos_arm64 --port 42000`);
        }
        return { status: 0, stdout: `${lines.join("\n")}\n`, stderr: "" };
      }) as unknown as typeof import("node:child_process").spawnSync;

      const macSwitchRes = await switchLocalAccount({
        pluginDataDir: macDataDir,
        pluginRootDir: macPluginRoot,
        profileKey: keyB,
        userHomeDir: macHome,
        platform: "darwin",
        env: { HOME: macHome },
        vault: macVault,
        ackTimeoutMs: 2000,
        nowMs,
        spawnProcess: ((_sh: string, _shArgs: readonly string[], shOpts?: { env?: NodeJS.ProcessEnv }) => {
          const jobFile = String(shOpts?.env?.AGY_FC_JOB ?? "");
          const jobJson = JSON.parse(fs.readFileSync(jobFile, "utf8")) as { clearScopePath: string; appStoragePath: string };
          // Verify macOS clears `~/Library/Application Support/Antigravity/credential-user-scope`!
          assert.equal(jobJson.clearScopePath, path.join(macAgyProfileDir, "credential-user-scope"));
          assert.equal(jobJson.appStoragePath, path.join(macAgyProfileDir, "app_storage.json"));

          void runRelaunchWorkerJob(jobFile, {
            platform: "darwin",
            ownPid: 99900,
            ownUid: 501,
            now: () => nowMs,
            vault: macVault,
            runCommand: mockMacPs,
            settleMs: 5,
            postExitSettleMs: 5,
            pollMs: 5,
            gracefulClosePids: (pids) => {
              // Keychain MUST still hold emailA while processes are alive!
              assert.equal(macVault.inspectTarget(ACTIVE_ANTIGRAVITY_CRED_TARGET).profileKey, keyA);
              closedMacPids.push(...pids);
              if (pids.includes(61001)) macAppAlive = false;
              if (pids.includes(61002)) macLsAlive = false;
            },
            spawnProcess: ((bin: string, binArgs: readonly string[]) => {
              macOpenCmd = bin;
              macOpenArgs = [...binArgs];
              const fake = new EventEmitter() as ChildProcess;
              Object.assign(fake, { pid: 62000, unref: () => fake });
              return fake;
            }) as typeof import("node:child_process").spawn,
          });
          const fakeSh = new EventEmitter() as ChildProcess;
          Object.assign(fakeSh, { pid: 61999, unref: () => fakeSh });
          return fakeSh;
        }) as typeof import("node:child_process").spawn,
      });

      assert.equal(macSwitchRes.ok, true);
      for (let i = 0; i < 40 && !macOpenCmd; i++) {
        await new Promise((r) => setTimeout(r, 20));
      }
      assert.deepEqual(closedMacPids, [61001, 61002]);
      assert.equal(macOpenCmd, "/usr/bin/open");
      assert.deepEqual(macOpenArgs, ["-a", macAppBundle, "--args", "--remote-debugging-port=0"]);
      assert.equal(macVault.inspectTarget(ACTIVE_ANTIGRAVITY_CRED_TARGET).profileKey, keyB);
      assert.equal(fs.existsSync(path.join(macAgyProfileDir, "credential-user-scope")), false);
      assert.equal(
        (JSON.parse(fs.readFileSync(path.join(macAgyProfileDir, "app_storage.json"), "utf8")) as Record<string, string>)[
          "agy.onboarding.lastLoginUsername"
        ],
        emailB,
      );

      // --- B. Linux (`secret-tool` desktop + `~/.local/share/agy-powertools` + POSIX `ps` + Headless Remote-SSH graceful degradation) ---
      const linuxHome = path.join(tmpRoot, "linux-home");
      const linuxDataDir = path.join(linuxHome, ".local", "state", "agy-family-control");
      const linuxConfigDir = path.join(linuxHome, ".config");
      const linuxAgyDir = path.join(linuxConfigDir, "Antigravity");
      const linuxPtShareDir = path.join(linuxHome, ".local", "share", "agy-powertools");
      fs.mkdirSync(linuxDataDir, { recursive: true });
      fs.mkdirSync(linuxAgyDir, { recursive: true });
      fs.mkdirSync(linuxPtShareDir, { recursive: true });
      fs.writeFileSync(path.join(linuxPtShareDir, "accounts.json"), JSON.stringify({ accounts: [] }), "utf8");

      assert.equal(
        resolvePowertoolsPluginDataDir(linuxHome, undefined, {
          platform: "linux",
          env: { HOME: linuxHome, XDG_CONFIG_HOME: linuxConfigDir },
        }),
        linuxPtShareDir,
      );

      // Verify Linux POSIX matcher & fail-closed `parsePosixPsOutput`
      const linuxMatchers = buildPosixProcessMatchers("linux", "/opt/Antigravity/antigravity");
      const matchedLinuxApp = parsePosixPsOutput(
        [
          "1000 88001 /usr/bin/node /home/dev/relaunch-worker",
          "1000 88010 /opt/Antigravity/antigravity --remote-debugging-port=0",
          "1000 88011 /opt/Antigravity/resources/app/bin/language_server_linux_x64 --stdio",
        ].join("\n"),
        { ownPid: 88001, ownUid: 1000, matcher: linuxMatchers.isTargetApp },
      );
      const matchedLinuxLs = parsePosixPsOutput(
        [
          "1000 88001 /usr/bin/node /home/dev/relaunch-worker",
          "1000 88010 /opt/Antigravity/antigravity --remote-debugging-port=0",
          "1000 88011 /opt/Antigravity/resources/app/bin/language_server_linux_x64 --stdio",
        ].join("\n"),
        { ownPid: 88001, ownUid: 1000, matcher: linuxMatchers.isLanguageServer },
      );
      assert.deepEqual(matchedLinuxApp, [88010]);
      assert.deepEqual(matchedLinuxLs, [88011]);
      assert.throws(
        () => parsePosixPsOutput("", { ownPid: 88001, ownUid: 1000, matcher: linuxMatchers.isTargetApp }),
        /process-list-unavailable/,
      );

      // Headless Linux / Remote-SSH (no DBUS_SESSION_BUS_ADDRESS / DISPLAY / WAYLAND_DISPLAY) degrades cleanly with localized guidance!
      upsertLocalAccountProfile(
        path.join(linuxDataDir, "account-profiles.json"),
        { email: emailA, displayName: "Linux User", buckets: [] },
        nowMs,
      );
      const headlessVault = createAccountCredentialVault({
        platform: "linux",
        env: { HOME: linuxHome, SSH_CONNECTION: "10.0.0.1 55555 10.0.0.2 22" },
      });
      assert.equal(headlessVault.isSupported(), false);
      assert.equal(headlessVault.unsupportedReasonCode, "linux_headless_no_keyring");

      const headlessSwitchZh = await switchLocalAccount({
        pluginDataDir: linuxDataDir,
        pluginRootDir: macPluginRoot,
        profileKey: keyA,
        userHomeDir: linuxHome,
        platform: "linux",
        locale: "zh-CN",
        env: { HOME: linuxHome, SSH_CONNECTION: "10.0.0.1 55555 10.0.0.2 22" },
        vault: headlessVault,
        nowMs,
      });
      assert.equal(headlessSwitchZh.ok, false);
      assert.equal(headlessSwitchZh.errorCode, "linux_headless_no_keyring");
      assert.match(headlessSwitchZh.message ?? "", /Remote-SSH/);

      const headlessSwitchEn = await switchLocalAccount({
        pluginDataDir: linuxDataDir,
        pluginRootDir: macPluginRoot,
        profileKey: keyA,
        userHomeDir: linuxHome,
        platform: "linux",
        locale: "en",
        env: { HOME: linuxHome, SSH_CONNECTION: "10.0.0.1 55555 10.0.0.2 22" },
        vault: headlessVault,
        nowMs,
      });
      assert.equal(headlessSwitchEn.ok, false);
      assert.match(headlessSwitchEn.message ?? "", /Headless Linux \/ Remote-SSH/);
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });
});
