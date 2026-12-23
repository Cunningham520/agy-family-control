import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { mock, test } from "node:test";

import {
  computeStateSealMac,
  deriveDevicePseudonymKey,
  deriveFamilyKeys,
  extractActiveIdentitySecurityFields,
  FamilyControlRuntime,
  hasSubstantialDecodedBytesSync,
  InMemoryVaultProvider,
  inspectActiveConversationsAndSwarmTree,
  isBlockedWindowsSpecialPath,
  LocalStateDatabase,
  parseSafetyClassifierLogs,
  readActiveIdentityFastSync,
  readAppStorageAccountInfoFastSync,
  readBoundedUtf8File,
  readBoundedUtf8FileSync,
  readLocalAccountProfiles,
  readLocalSealKeySync,
  scanTranscriptIncremental,
  upsertLocalAccountProfile,
  writeLocalSealKeySync,
} from "../src/index.ts";

test("v0.8.6: readBoundedUtf8FileSync/Async tolerate both statSync and fstatSync +4096 DLP headers while enforcing decoded byte caps and large chunking", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fc-v086-dlp-both-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const sealKey = Buffer.alloc(32, 0x3e);
  writeLocalSealKeySync(dir, sealKey);

  const realStatSync = fs.statSync.bind(fs);
  const realFstatSync = fs.fstatSync.bind(fs);
  mock.method(fs, "statSync", ((p: fs.PathLike, opts?: fs.StatOptions) => {
    const st = realStatSync(p, opts as never) as fs.Stats;
    return Object.assign(Object.create(Object.getPrototypeOf(st)), st, { size: Number(st.size) + 4096 });
  }) as typeof fs.statSync);
  mock.method(fs, "fstatSync", ((fd: number, opts?: fs.StatOptions) => {
    const st = realFstatSync(fd, opts as never) as fs.Stats;
    return Object.assign(Object.create(Object.getPrototypeOf(st)), st, { size: Number(st.size) + 4096 });
  }) as typeof fs.fstatSync);
  t.after(() => mock.restoreAll());

  // Even when BOTH statSync and fstatSync report 4161 bytes (> 256), actual 65-byte decoded key succeeds.
  assert.ok(readLocalSealKeySync(dir)?.equals(sealKey));

  // Boundary checks on sync and async readers (small <= 64 KiB and multi-chunk > 64 KiB)
  const smallOk = path.join(dir, "small-256.txt");
  const smallTooBig = path.join(dir, "small-257.txt");
  fs.writeFileSync(smallOk, "k".repeat(256), "utf8");
  fs.writeFileSync(smallTooBig, "k".repeat(257), "utf8");
  assert.equal(readBoundedUtf8FileSync(smallOk, 256)?.length, 256);
  assert.equal(readBoundedUtf8FileSync(smallTooBig, 256), null);
  assert.equal((await readBoundedUtf8File(smallOk, 256))?.length, 256);
  assert.equal(await readBoundedUtf8File(smallTooBig, 256), null);

  const largeLimit = 150 * 1024;
  const largeOk = path.join(dir, "large-exact.txt");
  const largeTooBig = path.join(dir, "large-over.txt");
  fs.writeFileSync(largeOk, "L".repeat(largeLimit), "utf8");
  fs.writeFileSync(largeTooBig, "L".repeat(largeLimit + 1), "utf8");
  assert.equal(readBoundedUtf8FileSync(largeOk, largeLimit)?.length, largeLimit);
  assert.equal(readBoundedUtf8FileSync(largeTooBig, largeLimit), null);
  assert.equal((await readBoundedUtf8File(largeOk, largeLimit))?.length, largeLimit);
  assert.equal(await readBoundedUtf8File(largeTooBig, largeLimit), null);

  // Directory must return null cleanly
  assert.equal(readBoundedUtf8FileSync(dir, 1024), null);
  assert.equal(await readBoundedUtf8File(dir, 1024), null);

  // hasSubstantialDecodedBytesSync ignores +4096 DLP headers on empty / `{}` files
  const tinyEmptyJson = path.join(dir, "tiny.json");
  fs.writeFileSync(tinyEmptyJson, "{}", "utf8");
  assert.equal(hasSubstantialDecodedBytesSync(tinyEmptyJson, 33), false);
  const substantialJson = path.join(dir, "substantial.json");
  fs.writeFileSync(substantialJson, JSON.stringify({ mode: "authorized_family", ok: true }), "utf8");
  assert.equal(hasSubstantialDecodedBytesSync(substantialJson, 33), true);
});

test("v0.8.6: Windows device/pipe path guard and POSIX O_NONBLOCK FIFO protection", async (t) => {
  assert.equal(isBlockedWindowsSpecialPath("\\\\.\\pipe\\agy-test"), true);
  assert.equal(isBlockedWindowsSpecialPath("\\\\?\\pipe\\agy-test"), true);
  assert.equal(isBlockedWindowsSpecialPath("\\\\.\\GLOBALROOT\\Device\\ConDrv"), true);
  assert.equal(isBlockedWindowsSpecialPath("C:\\temp\\CON"), true);
  assert.equal(isBlockedWindowsSpecialPath("C:\\temp\\NUL.json"), true);
  assert.equal(isBlockedWindowsSpecialPath("C:\\temp\\COM1"), true);
  assert.equal(isBlockedWindowsSpecialPath("\\\\?\\C:\\temp\\config.json"), false);
  assert.equal(isBlockedWindowsSpecialPath("C:\\temp\\config.json"), false);

  if (process.platform !== "win32") {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fc-v086-fifo-"));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const fifoPath = path.join(dir, "state.fifo");
    const mk = spawnSync("mkfifo", [fifoPath]);
    if (mk.status === 0) {
      // Must return null immediately without blocking on a writerless FIFO!
      assert.equal(readBoundedUtf8FileSync(fifoPath, 256), null);
      assert.equal(await readBoundedUtf8File(fifoPath, 256), null);
      assert.equal(hasSubstantialDecodedBytesSync(fifoPath, 33), false);
    }
  }
});

test("v0.8.6: active-identity, app_storage, account-profiles, and presence locks succeed under +16KiB/+4KiB DLP stat headers", async (t) => {
  const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), "fc-v086-ident-lock-"));
  t.after(() => fs.rmSync(sandbox, { recursive: true, force: true }));

  const dataDir = path.join(sandbox, "state");
  const homeDir = path.join(sandbox, "home");
  const appDataDir = path.join(sandbox, "appdata");
  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(path.join(appDataDir, "Antigravity"), { recursive: true });
  const presenceDir = path.join(homeDir, ".gemini", "antigravity", "presence");
  fs.mkdirSync(presenceDir, { recursive: true });

  const sealKey = Buffer.alloc(32, 0x91);
  const identCore = {
    localFingerprint: "a".repeat(64),
    accountBlindId: "b".repeat(64),
    mode: "authorized_family" as const,
    detectedAtMs: 1_797_900_000_000,
    appStorageMtimeMs: 1_797_899_000_000,
  };
  const identPayload = {
    ...identCore,
    sealMac: computeStateSealMac(
      sealKey,
      "active-identity",
      extractActiveIdentitySecurityFields(identCore),
    ),
  };
  fs.writeFileSync(path.join(dataDir, "active-identity.json"), JSON.stringify(identPayload), "utf8");
  fs.writeFileSync(
    path.join(appDataDir, "Antigravity", "app_storage.json"),
    "\uFEFF" + JSON.stringify({ "agy.onboarding.lastLoginUsername": "member@example.com" }),
    "utf8",
  );

  const profilesPath = path.join(dataDir, "account-profiles.json");
  upsertLocalAccountProfile(profilesPath, {
    email: "member@example.com",
    displayName: "Member Demo",
    planTier: "Ultra 20x",
    isFamilyAccount: true,
    mode: "authorized_family",
    buckets: [{ bucketId: "gemini-5h", remainingPpm: 800_000, resetAtMs: 1_797_910_000_000 }],
  });

  // Live PID lock (no PID in filename, 6-8 bytes on disk) + stale 0-byte lock WITH live PID in filename
  const liveConvId = randomUUID();
  const staleZeroConvId = randomUUID();
  fs.writeFileSync(path.join(presenceDir, `${liveConvId}.lock`), `${process.pid}\n`, "utf8");
  fs.writeFileSync(path.join(presenceDir, `${staleZeroConvId}_${process.pid}.lock`), "", "utf8");

  const realStatSync = fs.statSync.bind(fs);
  const realFstatSync = fs.fstatSync.bind(fs);
  mock.method(fs, "statSync", ((p: fs.PathLike, opts?: fs.StatOptions) => {
    const st = realStatSync(p, opts as never) as fs.Stats;
    return Object.assign(Object.create(Object.getPrototypeOf(st)), st, { size: Number(st.size) + 20_480 });
  }) as typeof fs.statSync);
  mock.method(fs, "fstatSync", ((fd: number, opts?: fs.StatOptions) => {
    const st = realFstatSync(fd, opts as never) as fs.Stats;
    return Object.assign(Object.create(Object.getPrototypeOf(st)), st, { size: Number(st.size) + 20_480 });
  }) as typeof fs.fstatSync);
  t.after(() => mock.restoreAll());

  const fastIdent = readActiveIdentityFastSync(dataDir, sealKey);
  assert.equal(fastIdent.tampered, false);
  assert.equal(fastIdent.identity?.accountBlindId, "b".repeat(64));

  const appInfo = readAppStorageAccountInfoFastSync({ appDataDir, userHomeDir: homeDir });
  assert.ok(appInfo.localIdentityFingerprint && appInfo.localIdentityFingerprint.length === 64);

  const profiles = readLocalAccountProfiles(profilesPath);
  assert.equal(profiles.profiles.length, 1);

  const activity = await inspectActiveConversationsAndSwarmTree({
    conn: null,
    lsOptions: { userHomeDir: homeDir, appDataDir },
  });
  assert.deepEqual(activity.activePresenceLockFiles, [`${liveConvId}.lock`]);
});

test("v0.8.6: transcript-scanner preserves O(1) checkpoint skip, avoids false tailCapped, and detects prefix truncation under +4096 DLP statSync headers", async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "fc-v086-scanner-dlp-"));
  const stateDb = new LocalStateDatabase(path.join(tmpDir, "state-db"));
  const familyId = randomUUID();
  const keys = await deriveFamilyKeys("v086-dlp-test-passphrase", familyId, 10_000);
  const devKey = await deriveDevicePseudonymKey(keys.kSess, randomUUID());
  const blindId = "c".repeat(64);
  const t0 = Date.parse("2026-12-23T08:00:00Z");
  stateDb.recordAccountTimelineTransition(blindId, t0 - 60_000);

  t.after(() => {
    stateDb.close();
    keys.kMasterRaw.fill(0);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  const stepLine = (idx: number, padLen: number) =>
    JSON.stringify({
      type: "PLANNER_RESPONSE",
      status: "DONE",
      step_index: idx,
      model: "gemini-3.1-pro",
      created_at: new Date(t0 + idx * 1000).toISOString(),
      input_tokens: 2000 + idx,
      output_tokens: 300,
      cache_read_tokens: 500,
      cache_write_tokens: 0,
      pad: "p".repeat(padLen),
    }) + "\n";

  const transcriptPath = path.join(tmpDir, "transcript.jsonl");
  const line1 = stepLine(1, 2200);
  const line2 = stepLine(2, 2200);
  const line3 = stepLine(3, 2200);
  fs.writeFileSync(transcriptPath, line1 + line2 + line3, "utf8");
  const fullDecodedBytes = Buffer.byteLength(line1 + line2 + line3, "utf8");
  assert.ok(fullDecodedBytes > 6000);

  const realStatSync = fs.statSync.bind(fs);
  mock.method(fs, "statSync", ((p: fs.PathLike, opts?: fs.StatOptions) => {
    const st = realStatSync(p, opts as never) as fs.Stats;
    if (String(p).endsWith(".jsonl")) {
      return Object.assign(Object.create(Object.getPrototypeOf(st)), st, { size: Number(st.size) + 4096 });
    }
    return st;
  }) as typeof fs.statSync);
  t.after(() => mock.restoreAll());

  // 1. Initial scan with maxTailBytes slightly above decoded size (`fullDecodedBytes + 100`),
  //    even though `statSync().size` (`fullDecodedBytes + 4096`) exceeds `maxTailBytes`!
  const s1 = await scanTranscriptIncremental({
    stateDb,
    transcriptPath,
    sessionId: "dlp-sess-1",
    fallbackAccountOrBypass: blindId,
    familyId,
    devicePseudonymKey: devKey,
    kE2ee: keys.kE2ee,
    maxTailBytes: fullDecodedBytes + 100,
    nowMs: t0 + 10_000,
  });
  assert.equal(s1.scanCompleted, true, "Decoded EOF within maxTailBytes must NOT falsely trigger tailCapped");
  assert.equal(s1.newScannedStepsCount, 3);
  assert.equal(s1.safeNewlineOffset, fullDecodedBytes);

  // 2. Unchanged second scan MUST hit O(1) fast checkpoint skip despite `file_len` having +4096 DLP offset!
  const fastIdx = stateDb.preloadCheckpointFastIndex();
  const s2 = await scanTranscriptIncremental({
    stateDb,
    transcriptPath,
    sessionId: "dlp-sess-1",
    fallbackAccountOrBypass: blindId,
    familyId,
    devicePseudonymKey: devKey,
    kE2ee: keys.kE2ee,
    fastCheckpointIndex: fastIdx,
    nowMs: t0 + 15_000,
  });
  assert.equal(s2.skippedO1, true, "O(1) checkpoint skip must work when logical_eof matches safe_newline_offset");

  // 3. Truncate line3 (keeping identical >4KiB prefix line1+line2 so head_sha256 is unchanged, while
  //    inflated `statSync().size` is `len(line1+line2) + 4096 > fullDecodedBytes`!).
  fs.writeFileSync(transcriptPath, line1 + line2, "utf8");
  const s3 = await scanTranscriptIncremental({
    stateDb,
    transcriptPath,
    sessionId: "dlp-sess-1",
    fallbackAccountOrBypass: blindId,
    familyId,
    devicePseudonymKey: devKey,
    kE2ee: keys.kE2ee,
    nowMs: t0 + 20_000,
  });
  assert.equal(s3.fullRescanned, true, "Decoded EOF probe must detect prefix truncation despite +4096 statSync header");
  assert.equal(stateDb.queryLocalTotalSummary(blindId).stepsCount, 2);
});

test("v0.8.6: parseSafetyClassifierLogs advances by actual decoded bytes and never drops incremental 429 lines under +4096 DLP headers", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fc-v086-safety-dlp-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const logFile = path.join(dir, "language_server.log");
  fs.writeFileSync(logFile, "2026-12-23T08:00:00Z ERROR HTTP 429 Too Many Requests classifier\n", "utf8");

  const realStatSync = fs.statSync.bind(fs);
  const realFstatSync = fs.fstatSync.bind(fs);
  mock.method(fs, "statSync", ((p: fs.PathLike, opts?: fs.StatOptions) => {
    const st = realStatSync(p, opts as never) as fs.Stats;
    return Object.assign(Object.create(Object.getPrototypeOf(st)), st, { size: Number(st.size) + 4096 });
  }) as typeof fs.statSync);
  mock.method(fs, "fstatSync", ((fd: number, opts?: fs.StatOptions) => {
    const st = realFstatSync(fd, opts as never) as fs.Stats;
    return Object.assign(Object.create(Object.getPrototypeOf(st)), st, { size: Number(st.size) + 4096 });
  }) as typeof fs.fstatSync);
  t.after(() => mock.restoreAll());

  const first = parseSafetyClassifierLogs({ logPaths: [logFile], nowMs: 1_797_900_000_000 });
  assert.equal(first.delta429Count, 1);
  assert.equal(first.total429Count, 1);

  // Append a second 429 line (decoded total ~130 bytes << 4096) and bump mtime so cursor advances cleanly
  fs.appendFileSync(logFile, "2026-12-23T08:01:00Z WARN status=429 rate limit exceeded\n", "utf8");
  const nextSec = Math.floor(Date.now() / 1000) + 5;
  fs.utimesSync(logFile, nextSec, nextSec);

  const second = parseSafetyClassifierLogs({
    logPaths: [logFile],
    state: first.nextState,
    nowMs: 1_797_900_060_000,
  });
  assert.equal(second.delta429Count, 1);
  assert.equal(second.total429Count, 2);
});

test("v0.8.6: FamilyControlRuntime.loadOrCreateConfig never wipes enrolled config on transient EBUSY lock and seals salvaged configs", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fc-v086-cfg-lock-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const vault = new InMemoryVaultProvider();
  const sealKey = Buffer.alloc(32, 0x77);
  writeLocalSealKeySync(dir, sealKey);

  const enrolledDeviceId = randomUUID();
  const enrolledFamilyId = randomUUID();
  const configPath = path.join(dir, "config.json");

  // 1. Salvage of schema-invalid config preserves deviceId/familyId AND attaches valid sealMac!
  fs.writeFileSync(
    configPath,
    JSON.stringify({
      schemaVersion: 999,
      deviceId: enrolledDeviceId,
      familyId: enrolledFamilyId,
      hubApiBaseUrl: "https://agy.example.com",
      dashboardBaseUrl: "https://agy.example.com",
    }),
    "utf8",
  );
  const rt = new FamilyControlRuntime({ pluginDataDir: dir, vaultProvider: vault });
  t.after(() => rt.close());

  const salvaged = rt.loadOrCreateConfig();
  assert.equal(salvaged.deviceId, enrolledDeviceId);
  assert.equal(salvaged.familyId, enrolledFamilyId);
  assert.equal(typeof salvaged.sealMac, "string");
  assert.equal(salvaged.sealMac?.length, 64);

  // 2. Persistent EBUSY lock throws rather than clobbering enrolled config.json on disk!
  const realReadFileSync = fs.readFileSync.bind(fs);
  mock.method(fs, "readFileSync", ((p: fs.PathOrFileDescriptor, opts?: unknown) => {
    if (typeof p === "string" && path.resolve(p) === path.resolve(configPath)) {
      throw Object.assign(new Error("EBUSY: resource busy or locked"), { code: "EBUSY" });
    }
    return realReadFileSync(p, opts as never);
  }) as typeof fs.readFileSync);
  try {
    assert.throws(() => rt.loadOrCreateConfig(), /EBUSY/);
  } finally {
    mock.restoreAll();
  }

  // Enrolled config on disk remains intact after lock clears!
  const afterLock = rt.loadOrCreateConfig();
  assert.equal(afterLock.deviceId, enrolledDeviceId);
  assert.equal(afterLock.familyId, enrolledFamilyId);
});
