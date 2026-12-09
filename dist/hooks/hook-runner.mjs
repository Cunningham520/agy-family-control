// src/hook-runner.ts
import { spawn } from "node:child_process";
import fs2 from "node:fs";
import fsp2 from "node:fs/promises";
import os from "node:os";
import path2 from "node:path";
import { fileURLToPath } from "node:url";

// ../core/src/pricing-catalog.ts
var MAX_SAFE_BIG = BigInt(Number.MAX_SAFE_INTEGER);
function classifyModelBucketGroup(rawModel) {
  const norm = (rawModel ?? "").trim().toLowerCase();
  if (norm.includes("argon")) {
    return "argon";
  }
  if (norm.startsWith("gemini") || norm.includes("orchestrator") || norm.includes("hydrogen") || norm.includes("carbon") || norm.includes("neon") || norm.includes("flash")) {
    return "gemini";
  }
  return "3p";
}
function defaultFiveHourBucketForGroup(group) {
  switch (group) {
    case "gemini":
      return "gemini-5h";
    case "argon":
      return "argon-5h";
    case "3p":
      return "3p-5h";
  }
}

// ../core/src/quota-engine.ts
var PPM_SCALE = 1e6;
var SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1e3;
function computeEffectiveMemberBudget(params) {
  const freezeFloor = params.elasticFreezeFloorPpm ?? 2e5;
  const approvedExtra = Math.max(0, params.approvedExtraPpm ?? 0);
  const elasticFrozen = params.poolOfficialRemainingPpm !== null && params.poolOfficialRemainingPpm < freezeFloor;
  let baseCeiling;
  if (params.allocatedPpm <= 0) {
    baseCeiling = 0;
  } else if (elasticFrozen || params.burstMaxPpm <= params.allocatedPpm) {
    baseCeiling = params.allocatedPpm;
  } else {
    baseCeiling = params.burstMaxPpm;
  }
  const effectiveCeilingPpm = Math.min(2e6, baseCeiling + approvedExtra);
  const remainingMemberPpm = Math.max(0, effectiveCeilingPpm - params.myUsedPpm);
  const utilizationPpm = effectiveCeilingPpm <= 0 ? params.myUsedPpm > 0 ? 2e6 : PPM_SCALE : Math.round(params.myUsedPpm * PPM_SCALE / effectiveCeilingPpm);
  return {
    elasticFrozen,
    effectiveCeilingPpm,
    remainingMemberPpm,
    utilizationPpm
  };
}
var HEAVY_INTENT_RE = /(?:^|\s)\/(?:swarm|goal)\b/i;
function selectTargetBucketsForModel(state, modelName) {
  const group = classifyModelBucketGroup(modelName);
  const preferred5hId = defaultFiveHourBucketForGroup(group);
  const preferredWeeklyId = group === "gemini" ? "gemini-weekly" : "3p-weekly";
  const fiveHourBucket = state.buckets.find((b) => b.bucketId === preferred5hId) ?? state.buckets.find(
    (b) => b.bucketId.startsWith(group) && b.window === "5h"
  ) ?? (group === "argon" ? state.buckets.find((b) => b.bucketId === "3p-5h") : void 0);
  const weeklyBucket = state.buckets.find(
    (b) => b.bucketId === preferredWeeklyId
  );
  const targetBucketId = fiveHourBucket?.bucketId ?? preferred5hId;
  const memberBudget = state.myBucketBudgets.find(
    (mb) => mb.bucketId === targetBucketId
  );
  return { fiveHourBucket, weeklyBucket, memberBudget, targetBucketId };
}
function evaluateTurnGuardrail(params) {
  const { state, invocationNum } = params;
  const nowMs = params.nowMs ?? Date.now();
  if (state.mode === "personal_bypass") {
    return {
      action: "allow_silent_bypass",
      reasonCode: "PERSONAL_BYPASS",
      targetBucketId: "none",
      utilizationPpm: 0,
      officialRemainingPpm: null,
      resetAtMs: null,
      peerCollisionLeases: [],
      contextBloatWarning: false,
      shouldInjectEconomySteering: false,
      userMessage: null
    };
  }
  const { fiveHourBucket, weeklyBucket, memberBudget, targetBucketId } = selectTargetBucketsForModel(state, params.modelName);
  const activeFiveHour = fiveHourBucket && !(fiveHourBucket.resetAtMs !== null && fiveHourBucket.resetAtMs <= nowMs) ? fiveHourBucket : void 0;
  const activeWeekly = weeklyBucket && !(weeklyBucket.resetAtMs !== null && weeklyBucket.resetAtMs <= nowMs) ? weeklyBucket : void 0;
  const officialRemainingPpm = activeFiveHour?.remainingPpm ?? null;
  const resetAtMs = activeFiveHour?.resetAtMs ?? memberBudget?.windowResetAtMs ?? null;
  const peerCollisionLeases = state.peerActiveLeases.filter(
    (l) => l.bucketId === targetBucketId && l.expiresAtMs > nowMs && (l.workloadKind === "heavy_swarm" || l.workloadKind === "heavy_goal")
  );
  const contextBloatWarning = (state.activeLocalContextTokens ?? 0) > 15e4 && (state.activeLocalCacheHitRatio ?? 1) < 0.5;
  const shouldInjectEconomySteering = state.economyAutopilotEnabled && officialRemainingPpm !== null && officialRemainingPpm <= state.economyAutoActivateBelowPpm;
  if (state.mode === "restricted_family") {
    return {
      action: "block_terminate",
      reasonCode: "RESTRICTED_ZERO_QUOTA_ACCOUNT",
      targetBucketId,
      utilizationPpm: PPM_SCALE,
      officialRemainingPpm,
      resetAtMs,
      peerCollisionLeases,
      contextBloatWarning,
      shouldInjectEconomySteering: false,
      userMessage: "\u{1F6D1} [\u5BB6\u5EAD\u914D\u989D\u62A4\u680F \xB7 0-Token \u5B89\u5168\u62E6\u622A] \u5F53\u524D\u767B\u5F55\u7684\u5BB6\u5EAD\u7EC4\u8D26\u53F7\u672A\u5F00\u901A\u5171\u4EAB\u914D\u989D\u6743\u9650\uFF080 PPM\uFF09\u3002\u8BF7\u5728\u53F3\u4FA7\u300C\u5BB6\u5EAD\u914D\u989D\u300D\u9762\u677F\u4F7F\u7528\u5408\u89C4\u5207\u53F7\u5411\u5BFC\u5207\u6362\u81F3\u60A8\u7684\u4E2A\u4EBA\u975E\u5BB6\u5EAD\u8D26\u53F7\uFF08\u5207\u6362\u540E 0 \u79D2\u8FDB\u5165\u65E0\u9650\u5236\u76F4\u901A\u6A21\u5F0F\uFF09\uFF0C\u6216\u8054\u7CFB\u5BB6\u5EAD\u7BA1\u7406\u5458\u5F00\u901A\u6388\u6743\u3002"
    };
  }
  const fiveHourExhausted = activeFiveHour !== void 0 && activeFiveHour.remainingPpm <= 1e4;
  const weeklyExhausted = activeWeekly !== void 0 && activeWeekly.remainingPpm <= 1e4;
  if (state.zeroCreditBurnEnabled && (fiveHourExhausted || weeklyExhausted)) {
    const exhaustedId = fiveHourExhausted ? activeFiveHour.bucketId : activeWeekly.bucketId;
    return {
      action: "block_terminate",
      reasonCode: "ZERO_CREDIT_BURN_HARD_LOCK",
      targetBucketId: exhaustedId,
      utilizationPpm: PPM_SCALE,
      officialRemainingPpm: fiveHourExhausted ? activeFiveHour.remainingPpm : activeWeekly.remainingPpm,
      resetAtMs: fiveHourExhausted ? activeFiveHour.resetAtMs : activeWeekly.resetAtMs,
      peerCollisionLeases,
      contextBloatWarning,
      shouldInjectEconomySteering: false,
      userMessage: `\u{1F6D1} [\u4ED8\u8D39 AI Credits \u9632\u6263\u786C\u9501 \xB7 0-Token \u4FDD\u62A4\u62E6\u622A] \u68C0\u6D4B\u5230\u514D\u8D39\u914D\u989D\u6C60 (${exhaustedId}) \u5269\u4F59\u4E0D\u8DB3 1%\uFF0C\u5DF2\u89E6\u53D1\u300C\u4E25\u7981\u6D88\u8017\u4ED8\u8D39\u79EF\u5206 (Zero-Credit-Burn)\u300D\u5B89\u5168\u9501\uFF0C\u4E3A\u60A8\u5B88\u4F4F\u8D26\u6237 Prompt/Flow Credits \u4F59\u989D\uFF01\u8BF7\u6539\u7528\u4ECD\u6709\u4F59\u91CF\u7684\u5176\u4ED6\u6A21\u578B\u6C60\u3001\u5408\u89C4\u5207\u6362\u5907\u7528\u8D26\u53F7\u6216\u7B49\u5F85\u7A97\u53E3\u81EA\u52A8\u91CD\u7F6E\u3002`
    };
  }
  let utilizationPpm = officialRemainingPpm !== null ? PPM_SCALE - officialRemainingPpm : 0;
  let hardBlockEnabled = true;
  if (memberBudget && memberBudget.windowResetAtMs > nowMs) {
    const eff = computeEffectiveMemberBudget({
      allocatedPpm: memberBudget.allocatedPpm,
      burstMaxPpm: memberBudget.burstMaxPpm,
      approvedExtraPpm: memberBudget.approvedExtraPpm,
      myUsedPpm: memberBudget.myUsedPpm,
      poolOfficialRemainingPpm: memberBudget.poolOfficialRemainingPpm ?? officialRemainingPpm
    });
    utilizationPpm = Math.max(utilizationPpm, eff.utilizationPpm);
    hardBlockEnabled = memberBudget.hardBlockEnabled;
  }
  const isHeavyIntent = invocationNum === 0 && typeof params.lastUserInput === "string" && HEAVY_INTENT_RE.test(params.lastUserInput);
  const effectiveRemainingPpm = Math.max(0, PPM_SCALE - utilizationPpm);
  if (isHeavyIntent && effectiveRemainingPpm < state.swarmPreflightMinRemainingPpm) {
    const pctLeft = (effectiveRemainingPpm / 1e4).toFixed(1);
    return {
      action: "block_terminate",
      reasonCode: "HEAVY_TASK_LOW_QUOTA_PREFLIGHT",
      targetBucketId,
      utilizationPpm,
      officialRemainingPpm,
      resetAtMs,
      peerCollisionLeases,
      contextBloatWarning,
      shouldInjectEconomySteering: true,
      userMessage: `\u{1F6D1} [\u957F\u4EFB\u52A1\u542F\u52A8\u524D\u914D\u989D\u9884\u68C0 \xB7 0-Token \u62E6\u622A] \u5F53\u524D ${targetBucketId} \u53EF\u7528\u9884\u7B97\u4EC5\u5269 ${pctLeft}%\uFF08\u4F4E\u4E8E\u957F\u4EFB\u52A1\u5B89\u5168\u6C34\u4F4D ${(state.swarmPreflightMinRemainingPpm / 1e4).toFixed(0)}%\uFF09\uFF0C\u6B64\u65F6\u542F\u52A8 /swarm \u6216 /goal \u6781\u6613\u4E2D\u9014\u89E6\u53D1 429 \u65AD\u6D41\u3002\u5EFA\u8BAE\u5148\u5207\u6362\u7A7A\u95F2\u5907\u7528\u53F7\u3001\u7533\u8BF7\u672C\u5468\u671F\u4E34\u65F6\u52A0\u989D\u6216\u7B49\u5F85\u7A97\u53E3\u91CD\u7F6E\u3002`
    };
  }
  if (hardBlockEnabled && utilizationPpm >= state.hardBlock100Ppm) {
    if (invocationNum === 0) {
      return {
        action: "block_terminate",
        reasonCode: "BUDGET_100_TURN_START",
        targetBucketId,
        utilizationPpm,
        officialRemainingPpm,
        resetAtMs,
        peerCollisionLeases,
        contextBloatWarning,
        shouldInjectEconomySteering: false,
        userMessage: `\u{1F6D1} [\u5BB6\u5EAD\u914D\u989D\u62A4\u680F \xB7 0-Token \u5B89\u5168\u62E6\u622A] \u5F53\u524D\u5BB6\u5EAD\u5171\u4EAB\u8D26\u53F7\u5728 ${targetBucketId} \u7A97\u53E3\u7684\u5B50\u9884\u7B97\u5DF2\u8FBE 100%\u3002\u60A8\u53EF\u901A\u8FC7\u53F3\u4FA7\u300C\u5BB6\u5EAD\u914D\u989D\u300D\u9762\u677F\u4EFB\u9009\u4E09\u5927\u51FA\u8DEF\u6062\u590D\u5DE5\u4F5C\uFF1A\u2460 \u5408\u89C4\u5207\u6362\u81F3\u4E2A\u4EBA\u975E\u5BB6\u5EAD\u8D26\u53F7\uFF080 \u79D2\u76F4\u901A\uFF09\uFF1B\u2461 \u4E00\u952E\u5411\u7BA1\u7406\u5458\u7533\u8BF7\u672C\u5468\u671F\u4E34\u65F6\u52A0\u989D\uFF1B\u2462 \u6539\u7528\u5176\u4ED6\u5145\u88D5\u6A21\u578B\u6C60\u6216\u7B49\u5F85\u81EA\u52A8\u91CD\u7F6E\u3002`
      };
    }
    if (utilizationPpm >= state.runawayLoopHardCapPpm) {
      return {
        action: "block_terminate",
        reasonCode: "RUNAWAY_LOOP_HARD_FUSE",
        targetBucketId,
        utilizationPpm,
        officialRemainingPpm,
        resetAtMs,
        peerCollisionLeases,
        contextBloatWarning,
        shouldInjectEconomySteering: false,
        userMessage: `\u{1F6D1} [\u957F\u5FAA\u73AF\u786C\u7F13\u51B2\u4FDD\u9669\u4E1D\u89E6\u53D1] \u5F53\u524D\u65E0\u4EBA\u503C\u5B88\u5FAA\u73AF\u5DF2\u8D85\u51FA ${targetBucketId} \u786C\u7F13\u51B2\u4E0A\u9650 (${(utilizationPpm / 1e4).toFixed(1)}%)\uFF0C\u5DF2\u5B89\u5168\u505C\u673A\u4FDD\u62A4\u5BB6\u5EAD\u5171\u4EAB\u6C60\u3002\u5F53\u524D\u4EE3\u7801\u4E0E\u4F1A\u8BDD\u8FDB\u5EA6\u5DF2\u5B8C\u6574\u4FDD\u5B58\u3002`
      };
    }
    return {
      action: "allow_mid_turn_finish",
      reasonCode: "BUDGET_100_TURN_START",
      targetBucketId,
      utilizationPpm,
      officialRemainingPpm,
      resetAtMs,
      peerCollisionLeases,
      contextBloatWarning,
      shouldInjectEconomySteering: true,
      userMessage: null
    };
  }
  if (utilizationPpm >= state.sprintWarn95Ppm) {
    const usedPct = (utilizationPpm / 1e4).toFixed(1);
    return {
      action: "warn_95_sprint",
      reasonCode: "BUDGET_95_SPRINT",
      targetBucketId,
      utilizationPpm,
      officialRemainingPpm,
      resetAtMs,
      peerCollisionLeases,
      contextBloatWarning,
      shouldInjectEconomySteering: true,
      userMessage: `\u26A0\uFE0F **\u5BB6\u5EAD\u914D\u989D\u51B2\u523A\u63D0\u9192\uFF08${targetBucketId} \u5DF2\u7528 ${usedPct}%\uFF09**\uFF1A\u672C\u8F6E\u6536\u5C3E\u5DE5\u4F5C\u4E0D\u53D7\u5F71\u54CD\uFF0C\u5EFA\u8BAE\u5F00\u542F\u53F3\u4FA7 [\u5BB6\u5EAD\u914D\u989D\u9762\u677F](sidecar://agy-family-control/monitor/) \u7684\u300C\u7701\u6D41\u80F6\u56CA\u300D\u6216\u51C6\u5907\u5207\u6362\u5907\u7528\u53F7\u3002`
    };
  }
  if (utilizationPpm >= state.softWarn80Ppm) {
    const usedPct = (utilizationPpm / 1e4).toFixed(1);
    const bloatTip = contextBloatWarning ? " \u68C0\u6D4B\u5230\u5F53\u524D\u4F1A\u8BDD\u5355\u6B65\u4E0A\u4E0B\u6587\u8D85\u8FC7 150k Token \u4E14\u7F13\u5B58\u547D\u4E2D\u7387\u8F83\u4F4E\uFF0C\u5EFA\u8BAE\u6267\u884C `/compact` \u6216\u65B0\u5EFA\u4F1A\u8BDD\u7701\u6D41\u3002" : "";
    return {
      action: "warn_80_advisory",
      reasonCode: "BUDGET_80_ADVISORY",
      targetBucketId,
      utilizationPpm,
      officialRemainingPpm,
      resetAtMs,
      peerCollisionLeases,
      contextBloatWarning,
      shouldInjectEconomySteering,
      userMessage: `\u{1F4A1} **\u5BB6\u5EAD\u914D\u989D\u6E29\u548C\u63D0\u9192\uFF08${targetBucketId} \u5DF2\u7528 ${usedPct}%\uFF09**\uFF1A\u5171\u4EAB\u5B50\u9884\u7B97\u5DF2\u8FDB\u5165\u540E 20% \u533A\u95F4\u3002${bloatTip}`
    };
  }
  return {
    action: "allow",
    reasonCode: "OK",
    targetBucketId,
    utilizationPpm,
    officialRemainingPpm,
    resetAtMs,
    peerCollisionLeases,
    contextBloatWarning,
    shouldInjectEconomySteering,
    userMessage: null
  };
}

// ../core/src/win32-fs-safe.ts
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
var WIN32_FS_RETRY_DELAYS_MS = [15, 30, 60, 120];
var TRANSIENT_FS_CODES = /* @__PURE__ */ new Set([
  "EPERM",
  "EBUSY",
  "EACCES",
  "ENOTEMPTY",
  "EMFILE"
]);
function isTransientWindowsFsError(err) {
  if (!err || typeof err !== "object") {
    return false;
  }
  const code = err.code;
  return typeof code === "string" && TRANSIENT_FS_CODES.has(code);
}
var sharedSleepBuffer = new Int32Array(new SharedArrayBuffer(4));
function sleepSync(ms) {
  if (ms <= 0) {
    return;
  }
  Atomics.wait(sharedSleepBuffer, 0, 0, ms);
}
function withWindowsFsRetrySync(operation, delaysMs = WIN32_FS_RETRY_DELAYS_MS) {
  let lastErr;
  for (let attempt = 0; attempt <= delaysMs.length; attempt++) {
    try {
      return operation();
    } catch (err) {
      lastErr = err;
      if (!isTransientWindowsFsError(err) || attempt === delaysMs.length) {
        throw err;
      }
      sleepSync(delaysMs[attempt]);
    }
  }
  throw lastErr;
}
function ensureDirSync(dirPath) {
  if (fs.existsSync(dirPath)) {
    return;
  }
  withWindowsFsRetrySync(() => {
    fs.mkdirSync(dirPath, { recursive: true });
  });
}
function atomicWriteFileSync(targetPath, content) {
  const resolvedTarget = path.resolve(targetPath);
  const parentDir = path.dirname(resolvedTarget);
  ensureDirSync(parentDir);
  const randHex = randomBytes(6).toString("hex");
  const tempPath = path.join(
    parentDir,
    `.${path.basename(resolvedTarget)}.tmp-${process.pid}-${randHex}`
  );
  try {
    const fd = withWindowsFsRetrySync(
      () => fs.openSync(tempPath, fs.constants.O_CREAT | fs.constants.O_EXCL | fs.constants.O_WRONLY, 384)
    );
    try {
      if (typeof content === "string") {
        fs.writeFileSync(fd, content, { encoding: "utf8" });
      } else {
        fs.writeFileSync(fd, content);
      }
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    withWindowsFsRetrySync(() => {
      fs.renameSync(tempPath, resolvedTarget);
    });
  } catch (err) {
    try {
      if (fs.existsSync(tempPath)) {
        withWindowsFsRetrySync(() => fs.unlinkSync(tempPath));
      }
    } catch {
    }
    throw err;
  }
}
function isPureAscii(str) {
  for (let i = 0; i < str.length; i++) {
    if (str.charCodeAt(i) > 127) {
      return false;
    }
  }
  return true;
}
function resolveSafeNodeExecutable(options) {
  const env = options?.envOverride ?? process.env;
  const currentExec = options?.execPathOverride ?? process.execPath;
  const asciiCandidates = [];
  if (currentExec && /node(?:\.exe)?$/i.test(path.basename(currentExec)) && !/\.(?:cmd|bat)$/i.test(currentExec) && isPureAscii(currentExec)) {
    asciiCandidates.push(currentExec);
  }
  const progFiles = env.ProgramFiles || "C:\\Program Files";
  asciiCandidates.push(path.join(progFiles, "nodejs", "node.exe"));
  const progFilesX86 = env["ProgramFiles(x86)"];
  if (progFilesX86) {
    asciiCandidates.push(path.join(progFilesX86, "nodejs", "node.exe"));
  }
  if (env.PATH) {
    for (const dir of env.PATH.split(path.delimiter)) {
      const trimmed = dir.trim();
      if (!trimmed) {
        continue;
      }
      const candidate = path.join(trimmed, process.platform === "win32" ? "node.exe" : "node");
      if (isPureAscii(candidate)) {
        asciiCandidates.push(candidate);
      }
    }
  }
  for (const cand of asciiCandidates) {
    if (!/\.(?:cmd|bat)$/i.test(cand) && fs.existsSync(cand)) {
      return cand;
    }
  }
  if (currentExec && !/\.(?:cmd|bat)$/i.test(currentExec) && fs.existsSync(currentExec)) {
    return currentExec;
  }
  return process.platform === "win32" ? "node.exe" : "node";
}

// src/hook-runner.ts
var HOOK_INTERNAL_TIMEOUT_MS = 120;
var MAX_STATE_FILE_BYTES = 64 * 1024;
var MAX_STDIN_BYTES = 256 * 1024;
var SESSION_WARMUP_STALE_MS = 6e4;
var POST_INVOCATION_REFRESH_STALE_MS = 3e4;
var RUNAWAY_LOOP_MIN_INVOCATIONS = 10;
var ECONOMY_STEERING_PROMPT = "[Quota Guard] Remaining 5h quota is low. Prefer targeted line-range reads, concise answers, and zero subagents unless explicitly requested.";
function defaultPassThroughOutput(eventName) {
  const normalized = typeof eventName === "string" ? eventName.trim() : "";
  if (normalized === "PreToolUse" || normalized === "Stop") {
    return { decision: "allow" };
  }
  return {};
}
function resolveHookPluginDataDir(env = process.env) {
  const candidates = [env.PLUGIN_DATA, env.AGY_FC_PLUGIN_DATA];
  for (const c of candidates) {
    if (typeof c === "string" && c.trim().length > 0) {
      return c.trim();
    }
  }
  const home = (typeof env.USERPROFILE === "string" && env.USERPROFILE.trim().length > 0 ? env.USERPROFILE.trim() : "") || os.homedir();
  return path2.join(home, ".gemini", "antigravity", "plugin_data", "agy-family-control");
}
function resolveHookPluginRootDir(env = process.env) {
  const candidates = [env.PLUGIN_ROOT, env.AGY_FC_PLUGIN_ROOT];
  for (const c of candidates) {
    if (typeof c === "string" && c.trim().length > 0) {
      return c.trim();
    }
  }
  return process.cwd();
}
function supportsUserMarkdownMetadata(lsVersion) {
  if (typeof lsVersion !== "string") {
    return false;
  }
  const match = /^v?(\d+)\.(\d+)/.exec(lsVersion.trim());
  if (!match) {
    return false;
  }
  const major = Number.parseInt(match[1], 10);
  const minor = Number.parseInt(match[2], 10);
  if (!Number.isFinite(major) || !Number.isFinite(minor)) {
    return false;
  }
  return major > 2 || major === 2 && minor >= 38;
}
var VALID_MODES = /* @__PURE__ */ new Set([
  "local_only",
  "signed_out",
  "personal_bypass",
  "authorized_family",
  "restricted_family"
]);
function parseQuotaStateSnapshotFast(rawText) {
  if (!rawText || rawText.length > MAX_STATE_FILE_BYTES) {
    return null;
  }
  let raw;
  try {
    raw = JSON.parse(rawText);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }
  const obj = raw;
  if (obj.schemaVersion !== void 0 && obj.schemaVersion !== 2) {
    return null;
  }
  const rawMode = obj.mode;
  if (typeof rawMode !== "string" || !VALID_MODES.has(rawMode)) {
    return null;
  }
  if (obj.buckets !== void 0 && !Array.isArray(obj.buckets)) {
    return null;
  }
  const buckets = [];
  for (const item of obj.buckets ?? []) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      continue;
    }
    const b = item;
    if (typeof b.bucketId !== "string" || b.bucketId.length < 2) {
      continue;
    }
    const remainingPpm = typeof b.remainingPpm === "number" && Number.isFinite(b.remainingPpm) ? Math.max(0, Math.min(PPM_SCALE, Math.round(b.remainingPpm))) : typeof b.remainingFraction === "number" && Number.isFinite(b.remainingFraction) ? Math.max(0, Math.min(PPM_SCALE, Math.round(b.remainingFraction * PPM_SCALE))) : null;
    if (remainingPpm === null) {
      continue;
    }
    const remainingFraction = typeof b.remainingFraction === "number" && Number.isFinite(b.remainingFraction) ? Math.max(0, Math.min(1, b.remainingFraction)) : remainingPpm / PPM_SCALE;
    const resetAtMs = typeof b.resetAtMs === "number" && Number.isFinite(b.resetAtMs) && b.resetAtMs >= 0 ? b.resetAtMs : null;
    buckets.push({
      bucketId: b.bucketId,
      displayName: typeof b.displayName === "string" && b.displayName ? b.displayName : b.bucketId,
      groupName: typeof b.groupName === "string" && b.groupName ? b.groupName : "Models",
      window: typeof b.window === "string" && b.window ? b.window : b.bucketId.includes("weekly") ? "7d" : "5h",
      remainingFraction,
      remainingPpm,
      resetTimeIso: typeof b.resetTimeIso === "string" ? b.resetTimeIso : null,
      resetAtMs,
      untouched: Boolean(b.untouched),
      likelyReset: Boolean(b.likelyReset)
    });
  }
  const myBucketBudgets = [];
  for (const item of Array.isArray(obj.myBucketBudgets) ? obj.myBucketBudgets : []) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      continue;
    }
    const mb = item;
    if (typeof mb.bucketId !== "string" || typeof mb.windowResetAtMs !== "number") {
      continue;
    }
    myBucketBudgets.push({
      bucketId: mb.bucketId,
      windowResetAtMs: mb.windowResetAtMs,
      allocatedPpm: typeof mb.allocatedPpm === "number" ? mb.allocatedPpm : 25e4,
      burstMaxPpm: typeof mb.burstMaxPpm === "number" ? mb.burstMaxPpm : 5e5,
      approvedExtraPpm: typeof mb.approvedExtraPpm === "number" ? mb.approvedExtraPpm : 0,
      myUsedPpm: typeof mb.myUsedPpm === "number" ? mb.myUsedPpm : 0,
      poolOfficialRemainingPpm: typeof mb.poolOfficialRemainingPpm === "number" ? mb.poolOfficialRemainingPpm : null,
      elasticFrozen: Boolean(mb.elasticFrozen),
      hardBlockEnabled: mb.hardBlockEnabled !== false
    });
  }
  const peerActiveLeases = [];
  for (const item of Array.isArray(obj.peerActiveLeases) ? obj.peerActiveLeases : []) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      continue;
    }
    const l = item;
    if (typeof l.leaseId !== "string" || typeof l.bucketId !== "string" || typeof l.expiresAtMs !== "number") {
      continue;
    }
    const kind = l.workloadKind === "heavy_swarm" || l.workloadKind === "heavy_goal" ? l.workloadKind : "interactive";
    peerActiveLeases.push({
      leaseId: l.leaseId,
      bucketId: l.bucketId,
      workloadKind: kind,
      estBurnPpmPerMin: typeof l.estBurnPpmPerMin === "number" ? l.estBurnPpmPerMin : 0,
      expiresAtMs: l.expiresAtMs,
      e2eeHintBlob: typeof l.e2eeHintBlob === "string" ? l.e2eeHintBlob : null
    });
  }
  const rawCredits = obj.credits && typeof obj.credits === "object" && !Array.isArray(obj.credits) ? obj.credits : null;
  const locale = obj.locale === "en" ? "en" : "zh-CN";
  return {
    schemaVersion: 2,
    locale,
    updatedAtMs: typeof obj.updatedAtMs === "number" && Number.isFinite(obj.updatedAtMs) ? obj.updatedAtMs : 0,
    lsVersion: typeof obj.lsVersion === "string" ? obj.lsVersion : null,
    mode: rawMode,
    activeAccountBlindId: typeof obj.activeAccountBlindId === "string" ? obj.activeAccountBlindId : null,
    confirmedAccountFingerprint: typeof obj.confirmedAccountFingerprint === "string" ? obj.confirmedAccountFingerprint : null,
    pendingSwitch: Boolean(obj.pendingSwitch),
    zeroCreditBurnEnabled: obj.zeroCreditBurnEnabled !== false,
    economyAutopilotEnabled: obj.economyAutopilotEnabled !== false,
    economyAutoActivateBelowPpm: typeof obj.economyAutoActivateBelowPpm === "number" ? obj.economyAutoActivateBelowPpm : 15e4,
    economyTargetModel: typeof obj.economyTargetModel === "string" && obj.economyTargetModel.trim() ? obj.economyTargetModel.trim() : "gemini-2.5-pro",
    swarmPreflightMinRemainingPpm: typeof obj.swarmPreflightMinRemainingPpm === "number" ? obj.swarmPreflightMinRemainingPpm : 2e5,
    softWarn80Ppm: typeof obj.softWarn80Ppm === "number" ? obj.softWarn80Ppm : 8e5,
    sprintWarn95Ppm: typeof obj.sprintWarn95Ppm === "number" ? obj.sprintWarn95Ppm : 95e4,
    hardBlock100Ppm: typeof obj.hardBlock100Ppm === "number" ? obj.hardBlock100Ppm : 1e6,
    runawayLoopHardCapPpm: typeof obj.runawayLoopHardCapPpm === "number" ? obj.runawayLoopHardCapPpm : 105e4,
    credits: rawCredits ? {
      userTierId: typeof rawCredits.userTierId === "string" ? rawCredits.userTierId : null,
      userTierName: typeof rawCredits.userTierName === "string" ? rawCredits.userTierName : null,
      availablePromptCredits: typeof rawCredits.availablePromptCredits === "number" ? rawCredits.availablePromptCredits : null,
      availableFlowCredits: typeof rawCredits.availableFlowCredits === "number" ? rawCredits.availableFlowCredits : null,
      monthlyPromptCredits: typeof rawCredits.monthlyPromptCredits === "number" ? rawCredits.monthlyPromptCredits : null,
      monthlyFlowCredits: typeof rawCredits.monthlyFlowCredits === "number" ? rawCredits.monthlyFlowCredits : null
    } : null,
    buckets,
    myBucketBudgets,
    peerActiveLeases,
    ...typeof obj.activeLocalContextTokens === "number" ? { activeLocalContextTokens: obj.activeLocalContextTokens } : {},
    ...typeof obj.activeLocalCacheHitRatio === "number" ? { activeLocalCacheHitRatio: obj.activeLocalCacheHitRatio } : {}
  };
}
async function defaultReadStateFileAsync(stateFilePath, env = process.env) {
  const simulatedHangMs = Number.parseInt(String(env.AGY_FC_SIMULATE_HANG_MS ?? "0"), 10);
  if (Number.isFinite(simulatedHangMs) && simulatedHangMs > 0) {
    await new Promise((resolve) => setTimeout(resolve, simulatedHangMs));
  }
  try {
    const stat = await fsp2.stat(stateFilePath);
    if (!stat.isFile() || stat.size > MAX_STATE_FILE_BYTES) {
      return null;
    }
    return await fsp2.readFile(stateFilePath, "utf8");
  } catch {
    return null;
  }
}
function resolveNotifiedFilePath(artifactDirectoryPath) {
  if (typeof artifactDirectoryPath !== "string" || artifactDirectoryPath.trim().length === 0) {
    return null;
  }
  return path2.join(artifactDirectoryPath.trim(), "scratch", ".agy-fc-notified.json");
}
function readNotifiedStore(notifiedPath) {
  try {
    if (!fs2.existsSync(notifiedPath)) {
      return {};
    }
    const raw = fs2.readFileSync(notifiedPath, "utf8");
    if (!raw || raw.length > 64 * 1024) {
      return {};
    }
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    return parsed;
  } catch {
    return {};
  }
}
function writeNotifiedStore(notifiedPath, store) {
  try {
    atomicWriteFileSync(notifiedPath, JSON.stringify(store));
  } catch {
  }
}
function filterAndRecordDebouncedBands(params) {
  const { artifactDirectoryPath, conversationId, candidateBands, windowResetAtMs, allClearNow, nowMs } = params;
  const notifiedPath = resolveNotifiedFilePath(artifactDirectoryPath);
  if (!notifiedPath || !conversationId) {
    return new Set(candidateBands);
  }
  const store = readNotifiedStore(notifiedPath);
  const existing = store[conversationId];
  if (allClearNow) {
    if (existing) {
      delete store[conversationId];
      writeNotifiedStore(notifiedPath, store);
    }
    return /* @__PURE__ */ new Set();
  }
  const windowChanged = existing !== void 0 && existing.windowResetAtMs !== null && windowResetAtMs !== null && existing.windowResetAtMs !== windowResetAtMs;
  const alreadyNotified = new Set(
    !existing || windowChanged || !Array.isArray(existing.notifiedBands) ? [] : existing.notifiedBands
  );
  const newlyTriggered = /* @__PURE__ */ new Set();
  for (const band of candidateBands) {
    if (!alreadyNotified.has(band)) {
      newlyTriggered.add(band);
      alreadyNotified.add(band);
    }
  }
  if (newlyTriggered.size > 0 || windowChanged) {
    store[conversationId] = {
      notifiedBands: [...alreadyNotified],
      windowResetAtMs,
      updatedAtMs: nowMs
    };
    writeNotifiedStore(notifiedPath, store);
  }
  return newlyTriggered;
}
function formatResetCountdownHint(resetAtMs, nowMs) {
  if (resetAtMs === null || resetAtMs <= nowMs) {
    return "\u5373\u5C06\u81EA\u52A8\u91CD\u7F6E";
  }
  const diffMin = Math.max(1, Math.ceil((resetAtMs - nowMs) / 6e4));
  if (diffMin < 60) {
    return `\u8DDD\u91CD\u7F6E\u8FD8\u6709 ${diffMin} \u5206\u949F`;
  }
  const hours = Math.floor(diffMin / 60);
  const mins = diffMin % 60;
  return mins > 0 ? `\u8DDD\u91CD\u7F6E\u8FD8\u6709 ${hours} \u5C0F\u65F6 ${mins} \u5206\u949F` : `\u8DDD\u91CD\u7F6E\u8FD8\u6709 ${hours} \u5C0F\u65F6`;
}
function buildTerminationMessage(baseMessage, targetBucketId, resetAtMs, nowMs) {
  const resetHint = formatResetCountdownHint(resetAtMs, nowMs);
  if (baseMessage && baseMessage.includes("\u51FA\u8DEF")) {
    return `${baseMessage}\uFF08${resetHint}\uFF09`;
  }
  const header = baseMessage ?? `\u{1F6D1} [\u5BB6\u5EAD\u914D\u989D\u62A4\u680F \xB7 0-Token \u5B89\u5168\u62E6\u622A] \u5F53\u524D\u5BB6\u5EAD\u5171\u4EAB\u8D26\u53F7\u5728 ${targetBucketId} \u7A97\u53E3\u7684\u5B50\u9884\u7B97\u5DF2\u8FBE\u4E0A\u9650\uFF08${resetHint}\uFF09\u3002`;
  return `${header}

\u60A8\u53EF\u901A\u8FC7\u53F3\u4FA7\u300C\u5BB6\u5EAD\u914D\u989D\u300D\u9762\u677F\u4EFB\u9009\u4EE5\u4E0B\u51FA\u8DEF\u7ACB\u5373\u6062\u590D\u5DE5\u4F5C\uFF1A
1. \u5408\u89C4\u5207\u6362\u81F3\u4E2A\u4EBA\u975E\u5BB6\u5EAD\u8D26\u53F7\uFF080 \u79D2\u8FDB\u5165\u7269\u7406\u65AD\u8FDE\u76F4\u901A\u6A21\u5F0F\uFF09\uFF1B
2. \u4E00\u952E\u5411\u5BB6\u5EAD\u7BA1\u7406\u5458\u7533\u8BF7\u672C\u5468\u671F\u4E34\u65F6\u52A0\u989D\uFF1B
3. \u6539\u7528\u5F53\u524D\u4ECD\u6709\u4F59\u91CF\u7684\u5176\u4ED6\u6A21\u578B\u6C60\u6216\u7B49\u5F85\u81EA\u52A8\u91CD\u7F6E\u3002`;
}
function spawnDetachedSyncWorker(req, env, customSpawner) {
  if (customSpawner) {
    customSpawner(req);
    return;
  }
  if (env.AGY_FC_DISABLE_DETACHED_SPAWN === "1") {
    return;
  }
  try {
    const syncScriptPath = path2.resolve(req.pluginRootDir, "dist", "hooks", "sync-detached.mjs");
    if (!fs2.existsSync(syncScriptPath)) {
      return;
    }
    const nodeExe = resolveSafeNodeExecutable({ envOverride: env });
    const child = spawn(
      nodeExe,
      [syncScriptPath, req.transcriptPath, req.conversationId],
      {
        cwd: req.pluginRootDir,
        detached: true,
        stdio: "ignore",
        shell: false,
        windowsHide: true,
        env: {
          ...env,
          PLUGIN_DATA: req.pluginDataDir,
          PLUGIN_ROOT: req.pluginRootDir,
          AGY_FC_SYNC_REASON: req.reason
        }
      }
    );
    child.unref();
  } catch {
  }
}
function computeEffectiveRemainingForModel(state, modelName, nowMs) {
  const bucketGroup = classifyModelBucketGroup(modelName);
  const preferred5h = defaultFiveHourBucketForGroup(bucketGroup);
  const bucket = state.buckets.find((b) => b.bucketId === preferred5h) ?? state.buckets.find((b) => b.bucketId.startsWith(bucketGroup) && b.window === "5h") ?? (bucketGroup === "argon" ? state.buckets.find((b) => b.bucketId === "3p-5h") : void 0);
  const activeBucket = bucket && !(bucket.resetAtMs !== null && bucket.resetAtMs <= nowMs) ? bucket : void 0;
  const targetBucketId = activeBucket?.bucketId ?? preferred5h;
  const officialRemainingPpm = activeBucket?.remainingPpm ?? null;
  let effectiveRemainingPpm = officialRemainingPpm ?? PPM_SCALE;
  const memberBudget = state.myBucketBudgets.find(
    (mb) => mb.bucketId === targetBucketId && mb.windowResetAtMs > nowMs
  );
  if (memberBudget) {
    const eff = computeEffectiveMemberBudget({
      allocatedPpm: memberBudget.allocatedPpm,
      burstMaxPpm: memberBudget.burstMaxPpm,
      approvedExtraPpm: memberBudget.approvedExtraPpm,
      myUsedPpm: memberBudget.myUsedPpm,
      poolOfficialRemainingPpm: memberBudget.poolOfficialRemainingPpm ?? officialRemainingPpm
    });
    effectiveRemainingPpm = Math.min(
      effectiveRemainingPpm,
      Math.max(0, PPM_SCALE - eff.utilizationPpm)
    );
  }
  return {
    targetBucketId,
    effectiveRemainingPpm,
    officialRemainingPpm,
    bucketGroup
  };
}
function handleSessionStart(params) {
  const { input, state, pluginDataDir, pluginRootDir, nowMs, env, onSpawnDetached } = params;
  if (state?.mode === "personal_bypass") {
    return {};
  }
  if (!state || nowMs - state.updatedAtMs > SESSION_WARMUP_STALE_MS) {
    spawnDetachedSyncWorker(
      {
        transcriptPath: input.transcriptPath ?? "",
        conversationId: input.conversationId ?? "",
        pluginDataDir,
        pluginRootDir,
        reason: "session_start"
      },
      env,
      onSpawnDetached
    );
  }
  if (!state) {
    return {};
  }
  const activeHeavyPeerLeases = state.peerActiveLeases.filter(
    (l) => l.expiresAtMs > nowMs && (l.workloadKind === "heavy_swarm" || l.workloadKind === "heavy_goal")
  );
  if (activeHeavyPeerLeases.length > 0 && supportsUserMarkdownMetadata(state.lsVersion)) {
    const fired = filterAndRecordDebouncedBands({
      artifactDirectoryPath: input.artifactDirectoryPath,
      conversationId: input.conversationId,
      candidateBands: ["session_peer_lease"],
      windowResetAtMs: activeHeavyPeerLeases[0].expiresAtMs,
      allClearNow: false,
      nowMs
    });
    if (fired.has("session_peer_lease")) {
      const bucketsText = [...new Set(activeHeavyPeerLeases.map((l) => l.bucketId))].join(", ");
      return {
        injectSteps: [
          {
            systemMessage: {
              systemMessage: "",
              metadata: {
                user_markdown: `\u{1F7E0} **\u5BB6\u5EAD\u5171\u4EAB\u53F7\u5FD9\u788C\u63D0\u793A**\uFF1A\u5F53\u524D\u5176\u4ED6\u5BB6\u5EAD\u6210\u5458\u6B63\u5728 \`${bucketsText}\` \u8FD0\u884C\u9AD8\u8D1F\u8F7D\u4EFB\u52A1\uFF08\`/swarm\` \u6216 \`/goal\`\uFF09\u3002\u5EFA\u8BAE\u9519\u5CF0\u5E76\u53D1\u6216\u67E5\u770B\u53F3\u4FA7 [\u5BB6\u5EAD\u914D\u989D\u9762\u677F](sidecar://agy-family-control/monitor/)\u3002`
              }
            }
          }
        ]
      };
    }
  }
  return {};
}
function handlePreInvocation(params) {
  const { input, state, nowMs } = params;
  if (!state || state.mode === "personal_bypass") {
    return {};
  }
  const invocationNum = typeof input.invocationNum === "number" && Number.isFinite(input.invocationNum) ? Math.max(0, Math.floor(input.invocationNum)) : 0;
  const decision = evaluateTurnGuardrail({
    state,
    invocationNum,
    modelName: input.modelName ?? null,
    lastUserInput: input.lastUserInput ?? null,
    nowMs
  });
  if (decision.action === "allow_silent_bypass") {
    return {};
  }
  if (decision.action === "block_terminate") {
    if (invocationNum === 0 || invocationNum >= RUNAWAY_LOOP_MIN_INVOCATIONS && decision.reasonCode === "RUNAWAY_LOOP_HARD_FUSE") {
      return {
        injectSteps: [
          {
            errorMessage: {
              userMessage: buildTerminationMessage(
                decision.userMessage,
                decision.targetBucketId,
                decision.resetAtMs,
                nowMs
              )
            }
          }
        ],
        terminationBehavior: "terminate"
      };
    }
    return {};
  }
  if (invocationNum > 0) {
    return {};
  }
  const candidateBands = [];
  if (decision.action === "warn_95_sprint") {
    candidateBands.push("warn_95");
  } else if (decision.action === "warn_80_advisory") {
    candidateBands.push("warn_80");
  }
  if (decision.peerCollisionLeases.length > 0) {
    candidateBands.push("peer_lease");
  }
  if (state.economyAutopilotEnabled && decision.shouldInjectEconomySteering) {
    candidateBands.push("economy_steering");
  }
  const allClearNow = candidateBands.length === 0;
  const newlyTriggered = filterAndRecordDebouncedBands({
    artifactDirectoryPath: input.artifactDirectoryPath,
    conversationId: input.conversationId,
    candidateBands,
    windowResetAtMs: decision.resetAtMs,
    allClearNow,
    nowMs
  });
  if (newlyTriggered.size === 0) {
    return {};
  }
  const markdownSegments = [];
  if (newlyTriggered.has("warn_95") && decision.userMessage) {
    const resetHint = formatResetCountdownHint(decision.resetAtMs, nowMs);
    markdownSegments.push(`${decision.userMessage}\uFF08${resetHint}\uFF09`);
  } else if (newlyTriggered.has("warn_80") && decision.userMessage) {
    const resetHint = formatResetCountdownHint(decision.resetAtMs, nowMs);
    markdownSegments.push(`${decision.userMessage}\uFF08${resetHint}\uFF09`);
  }
  if (newlyTriggered.has("peer_lease")) {
    markdownSegments.push(
      `\u{1F7E0} **\u534F\u540C\u79DF\u7EA6\u9632\u649E\u8F66\u63D0\u9192**\uFF1A\u5171\u4EAB\u6C60 \`${decision.targetBucketId}\` \u6B63\u6709\u5176\u4ED6\u5BB6\u5EAD\u6210\u5458\u6301\u6709\u6D3B\u8DC3\u9AD8\u8D1F\u8F7D\u79DF\u7EA6\uFF08\`/swarm\` / \`/goal\`\uFF09\uFF0C\u5E76\u53D1\u5927\u4EFB\u52A1\u53EF\u80FD\u89E6\u53D1 429 \u9650\u6D41\u3002`
    );
  }
  const systemPromptText = newlyTriggered.has("economy_steering") ? ECONOMY_STEERING_PROMPT : "";
  const canRenderUserMarkdown = supportsUserMarkdownMetadata(state.lsVersion);
  if (!canRenderUserMarkdown) {
    if (systemPromptText.length > 0) {
      return {
        injectSteps: [
          {
            systemMessage: {
              systemMessage: systemPromptText
            }
          }
        ],
        terminationBehavior: ""
      };
    }
    return {};
  }
  if (markdownSegments.length > 0) {
    return {
      injectSteps: [
        {
          systemMessage: {
            systemMessage: systemPromptText,
            metadata: {
              user_markdown: markdownSegments.join("\n\n")
            }
          }
        }
      ],
      terminationBehavior: ""
    };
  }
  if (systemPromptText.length > 0) {
    return {
      injectSteps: [
        {
          systemMessage: {
            systemMessage: systemPromptText
          }
        }
      ],
      terminationBehavior: ""
    };
  }
  return {};
}
function handlePreToolUse(params) {
  const { input, state, nowMs } = params;
  if (!state || state.mode === "personal_bypass") {
    return { decision: "allow" };
  }
  const toolName = input.toolCall?.name;
  if (toolName !== "swarm" && toolName !== "invoke_subagent" && toolName !== "run_workflow") {
    return { decision: "allow" };
  }
  const args = input.toolCall?.args && typeof input.toolCall.args === "object" && !Array.isArray(input.toolCall.args) ? input.toolCall.args : {};
  if (toolName === "swarm") {
    const action = typeof args.action === "string" ? args.action : "";
    if (action !== "add" && action !== "model") {
      return { decision: "allow" };
    }
  }
  const requestedModel = typeof args.model === "string" && args.model.trim().length > 0 ? args.model.trim() : input.modelName ?? null;
  const { targetBucketId, effectiveRemainingPpm, officialRemainingPpm } = computeEffectiveRemainingForModel(state, requestedModel, nowMs);
  if (state.mode === "restricted_family") {
    return {
      decision: "deny",
      reason: "\u5F53\u524D\u5BB6\u5EAD\u5171\u4EAB\u8D26\u53F7\u5904\u4E8E\u53D7\u9650 0 \u914D\u989D\u72B6\u6001\uFF0C\u5DF2\u62E6\u622A\u5B50\u4EE3\u7406/\u7FA4\u667A\u6D3E\u751F\u3002"
    };
  }
  if (state.zeroCreditBurnEnabled && officialRemainingPpm !== null && officialRemainingPpm <= 1e4) {
    return {
      decision: "deny",
      reason: `\u514D\u8D39\u914D\u989D\u6C60 (${targetBucketId}) \u5269\u4F59\u4E0D\u8DB3 1%\uFF0C\u5DF2\u89E6\u53D1\u4ED8\u8D39 AI Credits \u9632\u6263\u786C\u9501\uFF0C\u7981\u6B62\u6D3E\u751F\u5B50\u4EE3\u7406\u3002`
    };
  }
  let fanOutCount = 1;
  if (toolName === "swarm") {
    if (Array.isArray(args.tasks) && args.tasks.length > 0) {
      fanOutCount = args.tasks.length;
    } else if (typeof args.n === "number" && Number.isFinite(args.n) && args.n > 1) {
      fanOutCount = Math.floor(args.n);
    }
  } else if (toolName === "run_workflow") {
    fanOutCount = 2;
  }
  const fallbackModel = state.economyTargetModel;
  const supportsModelArg = toolName === "swarm" || toolName === "invoke_subagent";
  const fallbackPool = computeEffectiveRemainingForModel(state, fallbackModel, nowMs);
  const alreadyOnFallback = typeof requestedModel === "string" && requestedModel.toLowerCase() === fallbackModel.toLowerCase();
  if (supportsModelArg && state.economyAutopilotEnabled && !alreadyOnFallback && effectiveRemainingPpm <= state.economyAutoActivateBelowPpm && fallbackPool.effectiveRemainingPpm > Math.max(25e4, effectiveRemainingPpm)) {
    return {
      decision: "allow",
      overwrite: {
        model: fallbackModel
      }
    };
  }
  if (effectiveRemainingPpm < 25e4 && (fanOutCount >= 2 || effectiveRemainingPpm < 12e4)) {
    const remPct = (effectiveRemainingPpm / 1e4).toFixed(0);
    const estLow = Math.min(90, Math.max(4, fanOutCount * 4));
    const estHigh = Math.min(99, Math.max(8, fanOutCount * 6 + 1));
    return {
      decision: "ask",
      reason: `\u5F53\u524D\u5BB6\u5EAD ${targetBucketId} \u5B50\u9884\u7B97\u4EC5\u5269 ${remPct}%\uFF0C\u672C\u6B21\u64CD\u4F5C\u5C06\u5E76\u53D1\u6D3E\u751F ${fanOutCount} \u4E2A\u5B50\u4EE3\u7406\uFF0C\u9884\u8BA1\u6D88\u8017\u7EA6 ${estLow}%~${estHigh}% \u914D\u989D\u3002\u662F\u5426\u786E\u8BA4\u7EE7\u7EED\uFF1F`
    };
  }
  return { decision: "allow" };
}
function handlePostInvocation(params) {
  const { input, state, pluginDataDir, pluginRootDir, nowMs, env, onSpawnDetached } = params;
  if (!state || state.mode === "personal_bypass") {
    return {};
  }
  if (nowMs - state.updatedAtMs > POST_INVOCATION_REFRESH_STALE_MS) {
    spawnDetachedSyncWorker(
      {
        transcriptPath: input.transcriptPath ?? "",
        conversationId: input.conversationId ?? "",
        pluginDataDir,
        pluginRootDir,
        reason: "post_invocation"
      },
      env,
      onSpawnDetached
    );
  }
  const invocationNum = typeof input.invocationNum === "number" && Number.isFinite(input.invocationNum) ? Math.max(0, Math.floor(input.invocationNum)) : 0;
  if (invocationNum < RUNAWAY_LOOP_MIN_INVOCATIONS) {
    return {};
  }
  const decision = evaluateTurnGuardrail({
    state,
    invocationNum,
    modelName: input.modelName ?? null,
    nowMs
  });
  if (decision.action === "block_terminate" && (decision.reasonCode === "RUNAWAY_LOOP_HARD_FUSE" || decision.reasonCode === "ZERO_CREDIT_BURN_HARD_LOCK")) {
    return {
      injectSteps: [
        {
          errorMessage: {
            userMessage: decision.userMessage ?? `\u{1F6D1} [\u957F\u5FAA\u73AF\u786C\u7F13\u51B2\u4FDD\u9669\u4E1D\u89E6\u53D1] \u5F53\u524D\u65E0\u4EBA\u503C\u5B88\u5FAA\u73AF\u5DF2\u7A7F\u900F ${decision.targetBucketId} \u5B89\u5168\u4E0A\u9650\uFF0C\u5DF2\u81EA\u52A8\u5B89\u5168\u505C\u673A\u3002`
          }
        }
      ],
      terminationBehavior: "terminate"
    };
  }
  return {};
}
function handleStop(params) {
  const { input, state, pluginDataDir, pluginRootDir, env, onSpawnDetached } = params;
  if (input.fullyIdle === true && state?.mode !== "personal_bypass") {
    spawnDetachedSyncWorker(
      {
        transcriptPath: input.transcriptPath ?? "",
        conversationId: input.conversationId ?? "",
        pluginDataDir,
        pluginRootDir,
        reason: "stop_idle"
      },
      env,
      onSpawnDetached
    );
  }
  return { decision: "allow" };
}
async function executeHookEvent(options) {
  const env = options.env ?? process.env;
  const timeoutMs = options.timeoutMs ?? HOOK_INTERNAL_TIMEOUT_MS;
  const nowMs = options.nowMs ?? Date.now();
  const pluginDataDir = options.pluginDataDir ?? resolveHookPluginDataDir(env);
  const pluginRootDir = options.pluginRootDir ?? resolveHookPluginRootDir(env);
  const stateFilePath = path2.join(pluginDataDir, "quota-state.json");
  const reader = options.readStateFileAsync ?? ((p) => defaultReadStateFileAsync(p, env));
  const initialEventName = (options.eventName || options.input?.hookEventName || "").trim();
  const failOpenPayload = defaultPassThroughOutput(initialEventName);
  let timerHandle;
  const timeoutFallback = new Promise((resolve) => {
    timerHandle = setTimeout(() => resolve(failOpenPayload), timeoutMs);
    timerHandle.unref?.();
  });
  const evaluationTask = (async () => {
    const rawStateText = await reader(stateFilePath);
    const state = rawStateText ? parseQuotaStateSnapshotFast(rawStateText) : null;
    const eventName = (options.eventName || options.input.hookEventName || "").trim();
    switch (eventName) {
      case "SessionStart":
        return handleSessionStart({
          input: options.input,
          state,
          pluginDataDir,
          pluginRootDir,
          nowMs,
          env,
          onSpawnDetached: options.onSpawnDetached
        });
      case "PreInvocation":
        return handlePreInvocation({
          input: options.input,
          state,
          nowMs
        });
      case "PreToolUse":
        return handlePreToolUse({
          input: options.input,
          state,
          nowMs
        });
      case "PostInvocation":
        return handlePostInvocation({
          input: options.input,
          state,
          pluginDataDir,
          pluginRootDir,
          nowMs,
          env,
          onSpawnDetached: options.onSpawnDetached
        });
      case "Stop":
        return handleStop({
          input: options.input,
          state,
          pluginDataDir,
          pluginRootDir,
          env,
          onSpawnDetached: options.onSpawnDetached
        });
      default:
        return defaultPassThroughOutput(eventName);
    }
  })().catch(() => failOpenPayload);
  try {
    return await Promise.race([evaluationTask, timeoutFallback]);
  } catch {
    return failOpenPayload;
  } finally {
    if (timerHandle !== void 0) {
      clearTimeout(timerHandle);
    }
  }
}
function readStdinWithLimit(maxBytes) {
  return new Promise((resolve) => {
    if (process.stdin.isTTY) {
      resolve("");
      return;
    }
    const chunks = [];
    let total = 0;
    let settled = false;
    const done = (text) => {
      if (settled) return;
      settled = true;
      resolve(text);
    };
    process.stdin.on("data", (chunk) => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, "utf8");
      total += buf.length;
      if (total > maxBytes) {
        done("");
        return;
      }
      chunks.push(buf);
    });
    process.stdin.on("end", () => {
      done(Buffer.concat(chunks).toString("utf8"));
    });
    process.stdin.on("error", () => {
      done("");
    });
  });
}
async function runCliMain() {
  const cliEventArg = (process.argv[2] ?? "").trim();
  let currentEventName = cliEventArg;
  let finalized = false;
  const finishAndExitZero = (payload) => {
    if (!finalized) {
      finalized = true;
      const effectivePayload = payload ?? defaultPassThroughOutput(currentEventName);
      let serialized = JSON.stringify(defaultPassThroughOutput(currentEventName));
      try {
        serialized = JSON.stringify(effectivePayload);
      } catch {
      }
      try {
        process.stdout.write(`${serialized}
`);
      } catch {
      }
    }
    process.exit(0);
  };
  process.on("uncaughtException", () => finishAndExitZero());
  process.on("unhandledRejection", () => finishAndExitZero());
  const hardDeadline = setTimeout(() => {
    finishAndExitZero();
  }, HOOK_INTERNAL_TIMEOUT_MS);
  hardDeadline.unref?.();
  try {
    const rawStdin = await readStdinWithLimit(MAX_STDIN_BYTES);
    let parsedInput = {};
    if (rawStdin.trim().length > 0) {
      try {
        const candidate = JSON.parse(rawStdin);
        if (candidate && typeof candidate === "object" && !Array.isArray(candidate)) {
          parsedInput = candidate;
          if (!currentEventName && typeof parsedInput.hookEventName === "string") {
            currentEventName = parsedInput.hookEventName.trim();
          }
        }
      } catch {
        clearTimeout(hardDeadline);
        finishAndExitZero();
      }
    }
    const result = await executeHookEvent({
      eventName: currentEventName,
      input: parsedInput
    });
    clearTimeout(hardDeadline);
    finishAndExitZero(result);
  } catch {
    clearTimeout(hardDeadline);
    finishAndExitZero();
  }
}
var isDirectCliExecution = (() => {
  const entryArg = process.argv[1];
  if (!entryArg || /sync-detached\.[cm]?[jt]s$/i.test(entryArg)) {
    return false;
  }
  const normalize = (p) => {
    let resolved = path2.resolve(p);
    try {
      resolved = fs2.realpathSync(resolved);
    } catch {
    }
    return process.platform === "win32" ? resolved.toLowerCase() : resolved;
  };
  return normalize(fileURLToPath(import.meta.url)) === normalize(entryArg);
})();
if (isDirectCliExecution) {
  void runCliMain();
}
export {
  HOOK_INTERNAL_TIMEOUT_MS,
  defaultPassThroughOutput,
  executeHookEvent,
  parseQuotaStateSnapshotFast,
  resolveHookPluginDataDir,
  resolveHookPluginRootDir,
  supportsUserMarkdownMetadata
};
