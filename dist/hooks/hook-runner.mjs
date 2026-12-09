// src/hook-runner.ts
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs3 from "node:fs";
import fsp2 from "node:fs/promises";
import os from "node:os";
import path3 from "node:path";
import { fileURLToPath } from "node:url";

// ../core/src/bucket-labels.ts
var KNOWN_BUCKETS = {
  "gemini-5h": {
    bucketId: "gemini-5h",
    group: "gemini",
    windowKind: "5h",
    titleZh: "Gemini \u6A21\u578B \xB7 5\u5C0F\u65F6\u9650\u989D",
    titleEn: "Gemini \xB7 5-Hour Limit",
    shortZh: "Gemini 5\u5C0F\u65F6",
    shortEn: "Gemini 5h",
    windowZh: "5\u5C0F\u65F6\u9650\u989D",
    windowEn: "5-Hour Limit",
    modelsZh: "Gemini 4 Neon\u3001Gemini Pro\u3001Flash \u7B49 Google \u6A21\u578B",
    modelsEn: "Gemini 4 Neon, Gemini Pro, Flash & Google models"
  },
  "gemini-weekly": {
    bucketId: "gemini-weekly",
    group: "gemini",
    windowKind: "weekly",
    titleZh: "Gemini \u6A21\u578B \xB7 \u5468\u9650\u989D\uFF087\u5929\u6EDA\u52A8\uFF09",
    titleEn: "Gemini \xB7 Weekly Limit (7d Rolling)",
    shortZh: "Gemini \u5468\u9650\u989D",
    shortEn: "Gemini Weekly",
    windowZh: "\u5468\u9650\u989D\uFF087\u5929\u6EDA\u52A8\uFF09",
    windowEn: "Weekly Limit (7d Rolling)",
    modelsZh: "Gemini 4 Neon\u3001Gemini Pro\u3001Flash \u7B49 Google \u6A21\u578B",
    modelsEn: "Gemini 4 Neon, Gemini Pro, Flash & Google models"
  },
  "3p-5h": {
    bucketId: "3p-5h",
    group: "3p",
    windowKind: "5h",
    titleZh: "Claude / GPT \u7B2C\u4E09\u65B9\u6A21\u578B \xB7 5\u5C0F\u65F6\u9650\u989D",
    titleEn: "Claude / GPT \xB7 5-Hour Limit",
    shortZh: "Claude/GPT 5\u5C0F\u65F6",
    shortEn: "Claude/GPT 5h",
    windowZh: "5\u5C0F\u65F6\u9650\u989D",
    windowEn: "5-Hour Limit",
    modelsZh: "Claude Opus / Sonnet\u3001GPT \u7B49\u7B2C\u4E09\u65B9\u6A21\u578B",
    modelsEn: "Claude Opus / Sonnet, GPT & third-party models"
  },
  "3p-weekly": {
    bucketId: "3p-weekly",
    group: "3p",
    windowKind: "weekly",
    titleZh: "Claude / GPT \u7B2C\u4E09\u65B9\u6A21\u578B \xB7 \u5468\u9650\u989D\uFF087\u5929\u6EDA\u52A8\uFF09",
    titleEn: "Claude / GPT \xB7 Weekly Limit (7d Rolling)",
    shortZh: "Claude/GPT \u5468\u9650\u989D",
    shortEn: "Claude/GPT Weekly",
    windowZh: "\u5468\u9650\u989D\uFF087\u5929\u6EDA\u52A8\uFF09",
    windowEn: "Weekly Limit (7d Rolling)",
    modelsZh: "Claude Opus / Sonnet\u3001GPT \u7B49\u7B2C\u4E09\u65B9\u6A21\u578B",
    modelsEn: "Claude Opus / Sonnet, GPT & third-party models"
  },
  "argon-5h": {
    bucketId: "argon-5h",
    group: "argon",
    windowKind: "5h",
    titleZh: "\u524D\u6CBF\u5B9E\u9A8C\u6A21\u578B \xB7 5\u5C0F\u65F6\u9650\u989D",
    titleEn: "Frontier Experimental \xB7 5-Hour Limit",
    shortZh: "\u5B9E\u9A8C\u6A21\u578B 5\u5C0F\u65F6",
    shortEn: "Experimental 5h",
    windowZh: "5\u5C0F\u65F6\u9650\u989D",
    windowEn: "5-Hour Limit",
    modelsZh: "Gemini 4 Argon \u7B49\u524D\u6CBF\u5B9E\u9A8C\u6A21\u578B",
    modelsEn: "Gemini 4 Argon & frontier experimental models"
  },
  "argon-weekly": {
    bucketId: "argon-weekly",
    group: "argon",
    windowKind: "weekly",
    titleZh: "\u524D\u6CBF\u5B9E\u9A8C\u6A21\u578B \xB7 \u5468\u9650\u989D\uFF087\u5929\u6EDA\u52A8\uFF09",
    titleEn: "Frontier Experimental \xB7 Weekly Limit (7d Rolling)",
    shortZh: "\u5B9E\u9A8C\u6A21\u578B \u5468\u9650\u989D",
    shortEn: "Experimental Weekly",
    windowZh: "\u5468\u9650\u989D\uFF087\u5929\u6EDA\u52A8\uFF09",
    windowEn: "Weekly Limit (7d Rolling)",
    modelsZh: "Gemini 4 Argon \u7B49\u524D\u6CBF\u5B9E\u9A8C\u6A21\u578B",
    modelsEn: "Gemini 4 Argon & frontier experimental models"
  }
};
var UNIFIED_ARGON_BUCKET_LABELS = Object.freeze({
  zh: {
    groupName: "\u524D\u6CBF\u5B9E\u9A8C\u6A21\u578B",
    shortGroup: "\u5B9E\u9A8C\u6A21\u578B",
    fiveHourTitle: "\u524D\u6CBF\u5B9E\u9A8C\u6A21\u578B \xB7 5\u5C0F\u65F6\u9650\u989D",
    weeklyTitle: "\u524D\u6CBF\u5B9E\u9A8C\u6A21\u578B \xB7 \u5468\u9650\u989D\uFF087\u5929\u6EDA\u52A8\uFF09",
    models: "Gemini 4 Argon \u7B49\u524D\u6CBF\u5B9E\u9A8C\u6A21\u578B"
  },
  en: {
    groupName: "Frontier Experimental",
    shortGroup: "Experimental",
    fiveHourTitle: "Frontier Experimental \xB7 5-Hour Limit",
    weeklyTitle: "Frontier Experimental \xB7 Weekly Limit (7d Rolling)",
    models: "Gemini 4 Argon & frontier experimental models"
  }
});
var WINDOW_LABELS = {
  "5h": {
    fullZh: "5\u5C0F\u65F6\u9650\u989D",
    fullEn: "5-Hour Limit",
    shortZh: "5\u5C0F\u65F6",
    shortEn: "5h"
  },
  weekly: {
    fullZh: "\u5468\u9650\u989D\uFF087\u5929\u6EDA\u52A8\uFF09",
    fullEn: "Weekly Limit (7d Rolling)",
    shortZh: "\u5468\u9650\u989D",
    shortEn: "Weekly"
  },
  other: {
    fullZh: "\u914D\u989D\u9650\u989D",
    fullEn: "Quota Limit",
    shortZh: "\u9650\u989D",
    shortEn: "Limit"
  }
};
var UPPERCASE_TOKENS = /* @__PURE__ */ new Set(["gpt", "ai", "oss", "llm", "api"]);
var EN_MONTH_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec"
];
var DAY_MS = 864e5;
function formatSlugTokens(slug) {
  return slug.split(/[._-]+/).map((part) => part.trim()).filter((part) => part.length > 0 && part !== "3p").map((part) => {
    const lower = part.toLowerCase();
    if (UPPERCASE_TOKENS.has(lower)) {
      return lower.toUpperCase();
    }
    return lower.charAt(0).toUpperCase() + lower.slice(1);
  }).join(" ");
}
function detectBucketGroup(normalized) {
  if (normalized.includes("argon")) {
    return "argon";
  }
  if (normalized.includes("gemini")) {
    return "gemini";
  }
  if (/^(?:3p|claude|gpt|openai|anthropic)(?:$|[._-])/.test(normalized)) {
    return "3p";
  }
  return "other";
}
function detectWindowKind(normalized) {
  if (/(?:^|[._-])(?:5h|5hr|5-hour|hourly)(?:$|[._-])/.test(normalized)) {
    return "5h";
  }
  if (/(?:^|[._-])(?:weekly|week|7d)(?:$|[._-])/.test(normalized)) {
    return "weekly";
  }
  return "other";
}
function isFlowBucket(bucketId) {
  if (typeof bucketId !== "string") {
    return false;
  }
  return bucketId.trim().toLowerCase().includes("flow");
}
function describeBucket(bucketId) {
  const normalized = typeof bucketId === "string" ? bucketId.trim().toLowerCase() : "";
  const known = KNOWN_BUCKETS[normalized];
  if (known) {
    return known;
  }
  const group = detectBucketGroup(normalized);
  const windowKind = detectWindowKind(normalized);
  const win = WINDOW_LABELS[windowKind];
  const withoutPrefix = normalized.replace(/^3p(?:[._-]+|$)/, "");
  const withoutWindow = withoutPrefix.replace(
    /(?:^|[._-]+)(?:5h|5hr|5-hour|hourly|weekly|week|7d)(?=$|[._-]+)/g,
    ""
  );
  const readableBase = formatSlugTokens(withoutWindow);
  if (group === "gemini") {
    const labelEn = readableBase ? /^gemini\b/i.test(readableBase) ? readableBase : `Gemini ${readableBase}` : "Gemini";
    return {
      bucketId: normalized,
      group,
      windowKind,
      titleZh: `${labelEn} \u6A21\u578B \xB7 ${win.fullZh}`,
      titleEn: `${labelEn} \xB7 ${win.fullEn}`,
      shortZh: `${labelEn} ${win.shortZh}`,
      shortEn: `${labelEn} ${win.shortEn}`,
      windowZh: win.fullZh,
      windowEn: win.fullEn,
      modelsZh: "Gemini 4 Neon\u3001Gemini Pro\u3001Flash \u7B49 Google \u6A21\u578B",
      modelsEn: "Gemini 4 Neon, Gemini Pro, Flash & Google models"
    };
  }
  if (group === "3p") {
    const labelZh = readableBase ? `${readableBase} \u7B2C\u4E09\u65B9\u6A21\u578B` : "Claude / GPT \u7B2C\u4E09\u65B9\u6A21\u578B";
    const shortBaseZh = readableBase || "Claude/GPT";
    const labelEn = readableBase || "Claude / GPT";
    const shortBaseEn = readableBase || "Claude/GPT";
    return {
      bucketId: normalized,
      group,
      windowKind,
      titleZh: `${labelZh} \xB7 ${win.fullZh}`,
      titleEn: `${labelEn} \xB7 ${win.fullEn}`,
      shortZh: `${shortBaseZh} ${win.shortZh}`,
      shortEn: `${shortBaseEn} ${win.shortEn}`,
      windowZh: win.fullZh,
      windowEn: win.fullEn,
      modelsZh: "Claude Opus / Sonnet\u3001GPT \u7B49\u7B2C\u4E09\u65B9\u6A21\u578B",
      modelsEn: "Claude Opus / Sonnet, GPT & third-party models"
    };
  }
  if (group === "argon") {
    const suffix = readableBase.replace(/^argon\s*/i, "").trim();
    const labelZh = suffix ? `\u524D\u6CBF\u5B9E\u9A8C\u6A21\u578B (${suffix})` : "\u524D\u6CBF\u5B9E\u9A8C\u6A21\u578B";
    const labelEn = suffix ? `Frontier Experimental (${suffix})` : "Frontier Experimental";
    return {
      bucketId: normalized,
      group,
      windowKind,
      titleZh: `${labelZh} \xB7 ${win.fullZh}`,
      titleEn: `${labelEn} \xB7 ${win.fullEn}`,
      shortZh: `\u5B9E\u9A8C\u6A21\u578B ${win.shortZh}`,
      shortEn: `Experimental ${win.shortEn}`,
      windowZh: win.fullZh,
      windowEn: win.fullEn,
      modelsZh: "Argon \u7B49\u524D\u6CBF\u5B9E\u9A8C\u6A21\u578B",
      modelsEn: "Argon & frontier experimental models"
    };
  }
  const genericZh = readableBase ? `${readableBase} \u6A21\u578B` : "\u6A21\u578B\u914D\u989D\u6C60";
  const genericShortZh = readableBase || "\u6A21\u578B\u6C60";
  const genericEn = readableBase || "Model Pool";
  return {
    bucketId: normalized,
    group: "other",
    windowKind,
    titleZh: `${genericZh} \xB7 ${win.fullZh}`,
    titleEn: `${genericEn} \xB7 ${win.fullEn}`,
    shortZh: `${genericShortZh} ${win.shortZh}`,
    shortEn: `${genericEn} ${win.shortEn}`,
    windowZh: win.fullZh,
    windowEn: win.fullEn,
    modelsZh: readableBase ? `${readableBase} \u7CFB\u5217\u6A21\u578B` : "Antigravity \u52A8\u6001\u914D\u989D\u6C60\u6A21\u578B",
    modelsEn: readableBase ? `${readableBase} models` : "Antigravity dynamic quota pool models"
  };
}
function formatBucketTitle(bucketId, locale, variant = "full") {
  const meta = describeBucket(bucketId);
  if (locale === "en") {
    return variant === "short" ? meta.shortEn : meta.titleEn;
  }
  return variant === "short" ? meta.shortZh : meta.titleZh;
}
function getCalendarParts(epochMs, timeZone) {
  const date = new Date(epochMs);
  if (!Number.isFinite(date.getTime())) {
    return null;
  }
  if (timeZone) {
    try {
      const parts = new Intl.DateTimeFormat("en-US", {
        timeZone,
        year: "numeric",
        month: "numeric",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23"
      }).formatToParts(date);
      const map = /* @__PURE__ */ new Map();
      for (const p of parts) {
        if (p.type !== "literal") {
          map.set(p.type, Number.parseInt(p.value, 10));
        }
      }
      const year = map.get("year");
      const month = map.get("month");
      const day = map.get("day");
      const rawHour = map.get("hour");
      const minute = map.get("minute");
      if (year !== void 0 && month !== void 0 && day !== void 0 && rawHour !== void 0 && minute !== void 0) {
        return { year, month, day, hour: rawHour === 24 ? 0 : rawHour, minute };
      }
    } catch {
    }
  }
  return {
    year: date.getFullYear(),
    month: date.getMonth() + 1,
    day: date.getDate(),
    hour: date.getHours(),
    minute: date.getMinutes()
  };
}
function pad2(value) {
  return String(value).padStart(2, "0");
}
function formatExactResetTime(resetAtMs, nowMs, locale, timeZone) {
  if (resetAtMs === null || !Number.isFinite(resetAtMs) || !Number.isFinite(nowMs)) {
    return "";
  }
  const target = getCalendarParts(resetAtMs, timeZone);
  const current = getCalendarParts(nowMs, timeZone);
  if (!target || !current) {
    return "";
  }
  const targetDayUtc = Date.UTC(target.year, target.month - 1, target.day);
  const currentDayUtc = Date.UTC(current.year, current.month - 1, current.day);
  const dayDiff = Math.round((targetDayUtc - currentDayUtc) / DAY_MS);
  const clock = `${pad2(target.hour)}:${pad2(target.minute)}`;
  if (locale === "en") {
    if (dayDiff === 0) return `Today ${clock}`;
    if (dayDiff === 1) return `Tomorrow ${clock}`;
    const monthLabel = EN_MONTH_SHORT[target.month - 1] ?? String(target.month);
    return `${monthLabel} ${target.day} ${clock}`;
  }
  if (dayDiff === 0) return `\u4ECA\u65E5 ${clock}`;
  if (dayDiff === 1) return `\u6B21\u65E5 ${clock}`;
  return `${target.month}\u6708${target.day}\u65E5 ${clock}`;
}
function formatDualResetTime(resetAtMs, nowMs, locale, timeZone) {
  const isEn = locale === "en";
  if (resetAtMs === null || !Number.isFinite(resetAtMs)) {
    const label = isEn ? "Untouched (full)" : "\u6EE1\u989D\u672A\u4F7F\u7528";
    return {
      countdown: label,
      exact: "",
      combined: label,
      elapsed: false,
      untouched: true
    };
  }
  const exact = formatExactResetTime(resetAtMs, nowMs, locale, timeZone);
  const diffMs = resetAtMs - nowMs;
  if (!Number.isFinite(diffMs) || diffMs <= 0) {
    const countdown2 = isEn ? "Reset due" : "\u5DF2\u5230\u91CD\u7F6E\u70B9";
    return {
      countdown: countdown2,
      exact,
      combined: exact ? isEn ? `${countdown2} (${exact})` : `${countdown2}\uFF08${exact}\uFF09` : countdown2,
      elapsed: true,
      untouched: false
    };
  }
  const totalMin = Math.max(1, Math.ceil(diffMs / 6e4));
  let countdown;
  if (totalMin < 60) {
    countdown = isEn ? `Resets in ${totalMin}m` : `${totalMin}\u5206\u949F\u540E\u91CD\u7F6E`;
  } else if (totalMin < 24 * 60) {
    const hours = Math.floor(totalMin / 60);
    const mins = totalMin % 60;
    if (isEn) {
      countdown = mins > 0 ? `Resets in ${hours}h ${mins}m` : `Resets in ${hours}h`;
    } else {
      countdown = mins > 0 ? `${hours}\u5C0F\u65F6 ${mins}\u5206\u540E\u91CD\u7F6E` : `${hours}\u5C0F\u65F6\u540E\u91CD\u7F6E`;
    }
  } else {
    const days = Math.floor(totalMin / (24 * 60));
    const hours = Math.floor(totalMin % (24 * 60) / 60);
    if (isEn) {
      countdown = hours > 0 ? `Resets in ${days}d ${hours}h` : `Resets in ${days}d`;
    } else {
      countdown = hours > 0 ? `${days}\u5929 ${hours}\u5C0F\u65F6\u540E\u91CD\u7F6E` : `${days}\u5929\u540E\u91CD\u7F6E`;
    }
  }
  const combined = exact ? isEn ? `${countdown} (${exact})` : `${countdown}\uFF08${exact}\uFF09` : countdown;
  return {
    countdown,
    exact,
    combined,
    elapsed: false,
    untouched: false
  };
}

// ../core/src/pricing-catalog.ts
import fs2 from "node:fs";
import path2 from "node:path";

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
function defaultWeeklyBucketForGroup(group) {
  switch (group) {
    case "gemini":
      return "gemini-weekly";
    case "argon":
      return "argon-weekly";
    case "3p":
      return "3p-weekly";
  }
}
function resolveEffectiveContextWindow(modelId, runtimeObservedMaxTokens) {
  if (typeof runtimeObservedMaxTokens === "number" && Number.isFinite(runtimeObservedMaxTokens) && runtimeObservedMaxTokens >= 1024) {
    const maxTokens2 = Math.trunc(runtimeObservedMaxTokens);
    return {
      maxTokens: maxTokens2,
      source: "runtime",
      bloatThresholdTokens: Math.min(2e5, Math.round(maxTokens2 * 0.75))
    };
  }
  const clean = (modelId ?? "").trim().split("::").at(-1).split("/").at(-1).toLowerCase();
  let maxTokens = 2e5;
  let source = "default";
  if (/^(?:gpt-6|gpt-5\.4|gpt-4\.1|gemini)(?=$|[-_.:])/.test(clean) || clean.includes("gemini")) {
    maxTokens = 1e6;
    source = "model_spec";
  } else if (/^gpt-5(?=$|[-_.:])/.test(clean)) {
    maxTokens = 4e5;
    source = "model_spec";
  } else if (/^(?:o3|o4|claude|glm-5|qwen3|kimi)(?=$|[-_.:])/.test(clean) || clean.includes("claude")) {
    maxTokens = 2e5;
    source = "model_spec";
  } else if (/^(?:gpt-4o|deepseek|glm|qwen\d*|minimax)(?=$|[-_.:])/.test(clean)) {
    maxTokens = 128e3;
    source = "model_spec";
  }
  return {
    maxTokens,
    source,
    bloatThresholdTokens: Math.min(2e5, Math.round(maxTokens * 0.75))
  };
}

// ../core/src/quota-engine.ts
var PPM_SCALE = 1e6;
var SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1e3;
var HARD_LOCK_CLOCK_GRACE_MS = 5 * 60 * 1e3;
var QUOTA_TIER_THRESHOLDS = Object.freeze({
  L1_MAX_EXCLUSIVE: 50,
  L2_MIN: 50,
  L3_MIN: 70,
  L4_MIN: 85,
  L5_MIN: 95,
  L6_MIN: 100
});
var QUOTA_ALERT_TIERS = {
  L1_ABUNDANT: {
    tier: "L1_ABUNDANT",
    levelNum: 1,
    minUsedPct: 0,
    maxUsedPct: 49,
    colorHex: "#10B981",
    bgTint: "rgba(16, 185, 129, 0.14)",
    emoji: "\u{1F7E2}",
    labelZh: "\u5145\u88D5",
    labelEn: "Plenty",
    shortHintZh: "\u989D\u5EA6\u5145\u88D5\uFF0C\u653E\u5FC3\u4F7F\u7528",
    shortHintEn: "Plenty of quota available"
  },
  L2_STEADY: {
    tier: "L2_STEADY",
    levelNum: 2,
    minUsedPct: 50,
    maxUsedPct: 69,
    colorHex: "#0EA5E9",
    bgTint: "rgba(14, 165, 233, 0.14)",
    emoji: "\u{1F535}",
    labelZh: "\u6B63\u5E38",
    labelEn: "Normal",
    shortHintZh: "\u8282\u594F\u6B63\u5E38\uFF0C\u5E73\u7A33\u63A8\u8FDB",
    shortHintEn: "Normal healthy pace"
  },
  L3_NOTICE: {
    tier: "L3_NOTICE",
    levelNum: 3,
    minUsedPct: 70,
    maxUsedPct: 84,
    colorHex: "#EAB308",
    bgTint: "rgba(234, 179, 8, 0.16)",
    emoji: "\u{1F7E1}",
    labelZh: "\u6CE8\u610F",
    labelEn: "Notice",
    shortHintZh: "\u5DF2\u7528\u8FC7\u4E03\u6210\uFF0C\u6CE8\u610F\u957F\u4EFB\u52A1\u4E0E\u5E76\u53D1",
    shortHintEn: "Over 70% used; watch concurrency"
  },
  L4_WARNING: {
    tier: "L4_WARNING",
    levelNum: 4,
    minUsedPct: 85,
    maxUsedPct: 94,
    colorHex: "#F97316",
    bgTint: "rgba(249, 115, 22, 0.16)",
    emoji: "\u{1F7E0}",
    labelZh: "\u9884\u8B66",
    labelEn: "Warning",
    shortHintZh: "\u8FDB\u5165\u9884\u8B66\u533A\uFF0C\u5EFA\u8BAE\u9519\u5CF0\u6216\u7CBE\u7B80\u8C03\u7528",
    shortHintEn: "Approaching limit; pace carefully"
  },
  L5_CRITICAL: {
    tier: "L5_CRITICAL",
    levelNum: 5,
    minUsedPct: 95,
    maxUsedPct: 99,
    colorHex: "#EF4444",
    bgTint: "rgba(239, 68, 68, 0.18)",
    emoji: "\u{1F534}",
    labelZh: "\u5371\u6025",
    labelEn: "Critical",
    shortHintZh: "\u5373\u5C06\u89E6\u9876\uFF01\u53EF\u63D0\u524D\u53D1\u8D77\u4E34\u65F6\u63D0\u989D\u5BA1\u6279",
    shortHintEn: "Critically low! Request temporary override if needed"
  },
  L6_LOCKED: {
    tier: "L6_LOCKED",
    levelNum: 6,
    minUsedPct: 100,
    maxUsedPct: null,
    colorHex: "#BE123C",
    bgTint: "rgba(190, 18, 60, 0.22)",
    emoji: "\u{1F7E3}",
    labelZh: "\u5DF2\u9501\u5B9A",
    labelEn: "Locked",
    shortHintZh: "\u5DF2\u8FBE\u9650\u989D\uFF0C\u53EF\u7533\u8BF7\u5BB6\u5EAD\u6295\u7968\u4E34\u65F6\u63D0\u989D",
    shortHintEn: "Limit reached; request family override vote"
  }
};
var QUOTA_TIER_SPEC = Object.freeze({
  version: "0.4.0",
  thresholds: QUOTA_TIER_THRESHOLDS,
  creditHardLockRemainingPpm: 1e4,
  orderedTiers: Object.freeze([
    QUOTA_ALERT_TIERS.L1_ABUNDANT,
    QUOTA_ALERT_TIERS.L2_STEADY,
    QUOTA_ALERT_TIERS.L3_NOTICE,
    QUOTA_ALERT_TIERS.L4_WARNING,
    QUOTA_ALERT_TIERS.L5_CRITICAL,
    QUOTA_ALERT_TIERS.L6_LOCKED
  ]),
  byId: QUOTA_ALERT_TIERS
});
function formatQuotaTierLabel(tierId, locale = "zh-CN") {
  const info = QUOTA_ALERT_TIERS[tierId];
  return locale === "en" ? info.labelEn : info.labelZh;
}
function classifyQuotaAlertTier(params) {
  const memberUsedPct = typeof params.utilizationPpm === "number" && Number.isFinite(params.utilizationPpm) ? Math.max(0, params.utilizationPpm / 1e4) : 0;
  const poolUsedPct = typeof params.officialRemainingPpm === "number" && Number.isFinite(params.officialRemainingPpm) ? Math.max(0, (PPM_SCALE - params.officialRemainingPpm) / 1e4) : 0;
  const effectiveUsedPct = Math.max(memberUsedPct, poolUsedPct);
  const creditHardLockActive = Boolean(params.promptCreditsUnexpectedDrop) || typeof params.officialRemainingPpm === "number" && Number.isFinite(params.officialRemainingPpm) && params.officialRemainingPpm <= 1e4;
  let base;
  if (params.hardLocked || effectiveUsedPct >= QUOTA_TIER_THRESHOLDS.L6_MIN) {
    base = QUOTA_ALERT_TIERS.L6_LOCKED;
  } else if (effectiveUsedPct >= QUOTA_TIER_THRESHOLDS.L5_MIN) {
    base = QUOTA_ALERT_TIERS.L5_CRITICAL;
  } else if (effectiveUsedPct >= QUOTA_TIER_THRESHOLDS.L4_MIN) {
    base = QUOTA_ALERT_TIERS.L4_WARNING;
  } else if (effectiveUsedPct >= QUOTA_TIER_THRESHOLDS.L3_MIN) {
    base = QUOTA_ALERT_TIERS.L3_NOTICE;
  } else if (effectiveUsedPct >= QUOTA_TIER_THRESHOLDS.L2_MIN) {
    base = QUOTA_ALERT_TIERS.L2_STEADY;
  } else {
    base = QUOTA_ALERT_TIERS.L1_ABUNDANT;
  }
  return {
    ...base,
    creditHardLockActive
  };
}
function computeBindingBucketAndFallbackHint(buckets, nowMs = Date.now()) {
  const active = buckets.filter(
    (b) => !isFlowBucket(b.bucketId) && !(b.resetAtMs !== null && b.resetAtMs + HARD_LOCK_CLOCK_GRACE_MS < nowMs && b.remainingPpm > 1e4)
  );
  if (active.length === 0) {
    return { bindingBucketId: null, geminiFallbackHint: null };
  }
  const sorted = [...active].sort((a, b) => {
    if (a.remainingPpm !== b.remainingPpm) {
      return a.remainingPpm - b.remainingPpm;
    }
    const aWeekly = a.window === "7d" || a.bucketId.includes("weekly") ? 0 : 1;
    const bWeekly = b.window === "7d" || b.bucketId.includes("weekly") ? 0 : 1;
    return aWeekly - bWeekly;
  });
  const bindingBucketId = sorted[0]?.bucketId ?? null;
  const thirdPartyCandidates = active.filter(
    (b) => b.bucketId.startsWith("3p")
  );
  const geminiCandidates = active.filter(
    (b) => b.bucketId.startsWith("gemini")
  );
  let geminiFallbackHint = null;
  if (thirdPartyCandidates.length > 0 && geminiCandidates.length > 0) {
    const tightest3p = [...thirdPartyCandidates].sort(
      (a, b) => a.remainingPpm - b.remainingPpm
    )[0];
    const tightestGemini = [...geminiCandidates].sort(
      (a, b) => a.remainingPpm - b.remainingPpm
    )[0];
    const tpPct = Number((tightest3p.remainingPpm / 1e4).toFixed(1));
    const gemPct = Number((tightestGemini.remainingPpm / 1e4).toFixed(1));
    if (tpPct < 25 && gemPct >= 60) {
      geminiFallbackHint = {
        recommended: true,
        thirdPartyBucketId: tightest3p.bucketId,
        geminiBucketId: tightestGemini.bucketId,
        thirdPartyRemainingPct: tpPct,
        geminiRemainingPct: gemPct,
        reasonZh: `Claude/GPT \u6C60\uFF08${tightest3p.bucketId}\uFF09\u4EC5\u5269 ${tpPct}%\uFF0C\u800C Gemini \u6C60\u4ECD\u4F59 ${gemPct}%\uFF0C\u53EF\u624B\u52A8\u5207\u81F3 Gemini \u6A21\u578B\u7EE7\u7EED\u5DE5\u4F5C\uFF08\u7EDD\u4E0D\u81EA\u52A8\u964D\u6863\uFF09\u3002`,
        reasonEn: `Claude/GPT pool (${tightest3p.bucketId}) is low at ${tpPct}% while Gemini has ${gemPct}% left\u2014you may switch manually to a Gemini model (never auto-downgraded).`
      };
    }
  }
  return { bindingBucketId, geminiFallbackHint };
}
function computeEffectiveMemberBudget(params) {
  const freezeFloor = params.elasticFreezeFloorPpm ?? 2e5;
  const approvedExtra = Math.max(0, params.approvedExtraPpm ?? 0);
  const localFrozen = params.poolOfficialRemainingPpm !== null && params.poolOfficialRemainingPpm < freezeFloor;
  const elasticFrozen = Boolean(params.serverElasticFrozen) || localFrozen;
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
function isWithinQuietHours(quietHours, nowMs) {
  if (!quietHours?.enabled) return false;
  const hour = new Date(nowMs).getHours();
  if (quietHours.startHour === quietHours.endHour) return true;
  if (quietHours.startHour < quietHours.endHour) {
    return hour >= quietHours.startHour && hour < quietHours.endHour;
  }
  return hour >= quietHours.startHour || hour < quietHours.endHour;
}
function selectTargetBucketsForModel(state, modelName) {
  const group = classifyModelBucketGroup(modelName);
  const preferred5hId = defaultFiveHourBucketForGroup(group);
  const preferredWeeklyId = defaultWeeklyBucketForGroup(group);
  const fiveHourBucket = state.buckets.find((b) => b.bucketId === preferred5hId) ?? state.buckets.find(
    (b) => b.bucketId.startsWith(group) && b.window === "5h"
  ) ?? (group === "argon" ? state.buckets.find((b) => b.bucketId === "3p-5h") : void 0);
  const weeklyBucket = state.buckets.find((b) => b.bucketId === preferredWeeklyId) ?? state.buckets.find(
    (b) => b.bucketId.startsWith(group) && (b.window === "7d" || b.bucketId.includes("weekly"))
  ) ?? (group === "argon" ? state.buckets.find((b) => b.bucketId === "3p-weekly") : void 0);
  const targetBucketId = fiveHourBucket?.bucketId ?? preferred5hId;
  const weeklyBucketId = weeklyBucket?.bucketId ?? preferredWeeklyId;
  const fiveHourMemberBudget = state.myBucketBudgets.find(
    (mb) => mb.bucketId === targetBucketId
  );
  const weeklyMemberBudget = state.myBucketBudgets.find(
    (mb) => mb.bucketId === weeklyBucketId
  );
  return {
    fiveHourBucket,
    weeklyBucket,
    fiveHourMemberBudget,
    weeklyMemberBudget,
    targetBucketId,
    weeklyBucketId
  };
}
function isBucketStillEnforceable(bucket, snapshotUpdatedAtMs, nowMs) {
  if (!bucket) return false;
  if (bucket.resetAtMs === null) return true;
  if (bucket.resetAtMs > nowMs) return true;
  if (bucket.remainingPpm <= 1e4) {
    const rpcConfirmedAfterReset = snapshotUpdatedAtMs > bucket.resetAtMs + 1e4;
    const pastGrace = nowMs - bucket.resetAtMs > HARD_LOCK_CLOCK_GRACE_MS;
    return !(rpcConfirmedAfterReset && pastGrace);
  }
  return false;
}
function evaluateTurnGuardrail(params) {
  const { state, invocationNum } = params;
  const nowMs = params.nowMs ?? Date.now();
  const snapshotQuotaTs = state.quotaUpdatedAtMs ?? state.updatedAtMs;
  if (state.mode === "personal_bypass") {
    return {
      action: "allow_silent_bypass",
      reasonCode: "PERSONAL_BYPASS",
      alertTier: { ...QUOTA_ALERT_TIERS.L1_ABUNDANT, creditHardLockActive: false },
      targetBucketId: "none",
      bindingBucketId: "none",
      creditHardLockActive: false,
      utilizationPpm: 0,
      officialRemainingPpm: null,
      resetAtMs: null,
      peerCollisionLeases: [],
      contextBloatWarning: false,
      geminiFallbackHint: null,
      shouldInjectEconomySteering: false,
      userMessage: null
    };
  }
  const {
    fiveHourBucket,
    weeklyBucket,
    fiveHourMemberBudget,
    weeklyMemberBudget,
    targetBucketId,
    weeklyBucketId
  } = selectTargetBucketsForModel(state, params.modelName);
  const locale = state.locale === "en" ? "en" : "zh-CN";
  const isEn = locale === "en";
  const activeFiveHour = isBucketStillEnforceable(
    fiveHourBucket,
    snapshotQuotaTs,
    nowMs
  ) ? fiveHourBucket : void 0;
  const activeWeekly = isBucketStillEnforceable(
    weeklyBucket,
    snapshotQuotaTs,
    nowMs
  ) ? weeklyBucket : void 0;
  const { geminiFallbackHint } = computeBindingBucketAndFallbackHint(
    state.buckets,
    nowMs
  );
  const peerCollisionLeases = state.peerActiveLeases.filter(
    (l) => !l.isOwnOtherDevice && (l.bucketId === targetBucketId || l.bucketId === weeklyBucketId) && l.expiresAtMs > nowMs && (l.workloadKind === "heavy_swarm" || l.workloadKind === "heavy_goal")
  );
  const ctxWindow = resolveEffectiveContextWindow(params.modelName);
  const contextBloatWarning = (state.activeLocalContextTokens ?? 0) > ctxWindow.bloatThresholdTokens && (state.activeLocalCacheHitRatio ?? 1) < 0.5;
  const shouldInjectEconomySteering = false;
  if (state.mode === "restricted_family") {
    return {
      action: "block_terminate",
      reasonCode: "RESTRICTED_ZERO_QUOTA_ACCOUNT",
      alertTier: { ...QUOTA_ALERT_TIERS.L6_LOCKED, creditHardLockActive: false },
      targetBucketId,
      bindingBucketId: targetBucketId,
      creditHardLockActive: false,
      utilizationPpm: PPM_SCALE,
      officialRemainingPpm: activeFiveHour?.remainingPpm ?? null,
      resetAtMs: activeFiveHour?.resetAtMs ?? fiveHourMemberBudget?.windowResetAtMs ?? null,
      peerCollisionLeases,
      contextBloatWarning,
      geminiFallbackHint,
      shouldInjectEconomySteering: false,
      userMessage: isEn ? "\u{1F7E3} [Family Quota Guard \xB7 0-Token Block] This shared family account does not have Antigravity access enabled (0 PPM). Use the compliant switch guide in the side panel to switch to your personal account (instant zero-network bypass), or ask your family owner to enable access." : "\u{1F7E3} [\u5BB6\u5EAD\u914D\u989D\u62A4\u680F \xB7 0-Token \u5B89\u5168\u62E6\u622A] \u5F53\u524D\u767B\u5F55\u7684\u5BB6\u5EAD\u7EC4\u8D26\u53F7\u672A\u5F00\u901A Antigravity \u5171\u4EAB\u4F7F\u7528\u6743\u9650\uFF080 PPM\uFF09\u3002\u8BF7\u5728\u53F3\u4FA7\u300C\u5BB6\u5EAD\u914D\u989D\u300D\u9762\u677F\u4F7F\u7528\u5408\u89C4\u5207\u53F7\u5411\u5BFC\u5207\u6362\u81F3\u60A8\u7684\u4E2A\u4EBA\u975E\u5BB6\u5EAD\u8D26\u53F7\uFF08\u5207\u6362\u540E 0 \u79D2\u8FDB\u5165\u7269\u7406\u65AD\u8FDE\u76F4\u901A\u6A21\u5F0F\uFF09\uFF0C\u6216\u8054\u7CFB\u5BB6\u5EAD\u4E3B\u53F7\u5F00\u901A\u6743\u9650\u3002"
    };
  }
  if (state.zeroCreditBurnEnabled && state.promptCreditsUnexpectedDrop) {
    const label = formatBucketTitle(targetBucketId, locale, "full");
    return {
      action: "block_terminate",
      reasonCode: "ZERO_CREDIT_BURN_HARD_LOCK",
      alertTier: { ...QUOTA_ALERT_TIERS.L6_LOCKED, creditHardLockActive: true },
      targetBucketId,
      bindingBucketId: targetBucketId,
      creditHardLockActive: true,
      utilizationPpm: PPM_SCALE,
      officialRemainingPpm: activeFiveHour?.remainingPpm ?? null,
      resetAtMs: activeFiveHour?.resetAtMs ?? activeWeekly?.resetAtMs ?? null,
      peerCollisionLeases,
      contextBloatWarning,
      geminiFallbackHint,
      shouldInjectEconomySteering: false,
      userMessage: isEn ? `\u{1F7E3} [Paid Prompt Credits Drop Lock \xB7 0-Token Block] Detected an unexpected drop in shared Prompt Credits while using ${label}. Protection hard lock engaged immediately\u2014verify AI Credit Overages is set to 'Never' before resuming.` : `\u{1F7E3} [\u4ED8\u8D39 AI Credits \u975E\u9884\u671F\u6263\u51CF\u786C\u9501 \xB7 0-Token \u62E6\u622A] \u68C0\u6D4B\u5230\u5171\u4EAB Prompt Credits \u4F59\u989D\u53D1\u751F\u975E\u9884\u671F\u4E0B\u8DCC\uFF08${label}\uFF09\uFF01\u5DF2\u7ACB\u5373\u89E6\u53D1\u6700\u9AD8\u4F18\u786C\u9501\u9632\u6B62\u7EE7\u7EED\u6263\u8D39\uFF0C\u8BF7\u68C0\u67E5 Antigravity \u7684 AI Credit Overages \u662F\u5426\u8BBE\u4E3A Never \u540E\u518D\u6062\u590D\u3002`
    };
  }
  const fiveHourExhausted = activeFiveHour !== void 0 && activeFiveHour.remainingPpm <= 1e4;
  const weeklyExhausted = activeWeekly !== void 0 && activeWeekly.remainingPpm <= 1e4;
  if (state.zeroCreditBurnEnabled && (fiveHourExhausted || weeklyExhausted)) {
    const exhaustedBucket = weeklyExhausted ? activeWeekly : activeFiveHour;
    const exhaustedId = exhaustedBucket.bucketId;
    const exhaustedLabel = formatBucketTitle(exhaustedId, locale, "full");
    return {
      action: "block_terminate",
      reasonCode: "ZERO_CREDIT_BURN_HARD_LOCK",
      alertTier: { ...QUOTA_ALERT_TIERS.L6_LOCKED, creditHardLockActive: true },
      targetBucketId: exhaustedId,
      bindingBucketId: exhaustedId,
      creditHardLockActive: true,
      utilizationPpm: PPM_SCALE,
      officialRemainingPpm: exhaustedBucket.remainingPpm,
      resetAtMs: exhaustedBucket.resetAtMs,
      peerCollisionLeases,
      contextBloatWarning,
      geminiFallbackHint,
      shouldInjectEconomySteering: false,
      userMessage: isEn ? `\u{1F7E3} [Antigravity Free-Pool Guard \xB7 0-Token Block] ${exhaustedLabel} has less than 1% remaining. Protection lock is engaged to prevent unintended extra credit burn. Wait for automatic reset or request a temporary override vote in the side panel.` : `\u{1F7E3} [Antigravity \u514D\u8D39\u6C60\u89C1\u5E95\u4FDD\u62A4 \xB7 0-Token \u62E6\u622A] \u68C0\u6D4B\u5230 Antigravity \u914D\u989D\u6C60\uFF08${exhaustedLabel}\uFF09\u5269\u4F59\u4E0D\u8DB3 1%\uFF0C\u5DF2\u89E6\u53D1\u4FDD\u62A4\u9501\u9632\u6B62\u4EA7\u751F\u989D\u5916\u8D85\u989D\u6263\u8D39\uFF01\u8BF7\u7B49\u5F85\u7A97\u53E3\u81EA\u52A8\u91CD\u7F6E\uFF0C\u6216\u5728\u53F3\u4FA7\u9762\u677F\u53D1\u8D77\u672C\u5468\u671F\u4E34\u65F6\u63D0\u989D\u6295\u7968\u3002`
    };
  }
  const inFlightReserve = Math.max(0, state.inFlightReservedPpm ?? 0);
  const fiveHourOfficialUtil = activeFiveHour !== void 0 ? PPM_SCALE - activeFiveHour.remainingPpm : 0;
  const weeklyOfficialUtil = activeWeekly !== void 0 ? PPM_SCALE - activeWeekly.remainingPpm : 0;
  let fiveHourUtil = fiveHourOfficialUtil;
  let weeklyUtil = weeklyOfficialUtil;
  let fiveHourHardBlock = true;
  let weeklyHardBlock = true;
  if (fiveHourMemberBudget && fiveHourMemberBudget.windowResetAtMs > nowMs) {
    const eff5h = computeEffectiveMemberBudget({
      allocatedPpm: fiveHourMemberBudget.allocatedPpm,
      burstMaxPpm: fiveHourMemberBudget.burstMaxPpm,
      approvedExtraPpm: fiveHourMemberBudget.approvedExtraPpm,
      myUsedPpm: fiveHourMemberBudget.myUsedPpm,
      poolOfficialRemainingPpm: fiveHourMemberBudget.poolOfficialRemainingPpm ?? activeFiveHour?.remainingPpm ?? null,
      elasticFreezeFloorPpm: fiveHourMemberBudget.elasticFreezeFloorPpm,
      serverElasticFrozen: fiveHourMemberBudget.elasticFrozen
    });
    fiveHourUtil = Math.max(fiveHourUtil, eff5h.utilizationPpm);
    fiveHourHardBlock = fiveHourMemberBudget.hardBlockEnabled;
  }
  if (weeklyMemberBudget && weeklyMemberBudget.windowResetAtMs > nowMs) {
    const effWk = computeEffectiveMemberBudget({
      allocatedPpm: weeklyMemberBudget.allocatedPpm,
      burstMaxPpm: weeklyMemberBudget.burstMaxPpm,
      approvedExtraPpm: weeklyMemberBudget.approvedExtraPpm,
      myUsedPpm: weeklyMemberBudget.myUsedPpm,
      poolOfficialRemainingPpm: weeklyMemberBudget.poolOfficialRemainingPpm ?? activeWeekly?.remainingPpm ?? null,
      elasticFreezeFloorPpm: weeklyMemberBudget.elasticFreezeFloorPpm,
      serverElasticFrozen: weeklyMemberBudget.elasticFrozen
    });
    weeklyUtil = Math.max(weeklyUtil, effWk.utilizationPpm);
    weeklyHardBlock = weeklyMemberBudget.hardBlockEnabled;
  }
  const weeklyIsBinding = weeklyUtil > fiveHourUtil && (activeWeekly !== void 0 || weeklyMemberBudget !== void 0);
  const bindingBucketId = weeklyIsBinding ? weeklyBucketId : targetBucketId;
  const bindingLabel = formatBucketTitle(bindingBucketId, locale, "full");
  const officialRemainingPpm = weeklyIsBinding ? activeWeekly?.remainingPpm ?? activeFiveHour?.remainingPpm ?? null : activeFiveHour?.remainingPpm ?? activeWeekly?.remainingPpm ?? null;
  const resetAtMs = weeklyIsBinding ? activeWeekly?.resetAtMs ?? weeklyMemberBudget?.windowResetAtMs ?? activeFiveHour?.resetAtMs ?? null : activeFiveHour?.resetAtMs ?? fiveHourMemberBudget?.windowResetAtMs ?? activeWeekly?.resetAtMs ?? null;
  const utilizationPpm = Math.min(
    2e6,
    Math.max(fiveHourUtil, weeklyUtil) + inFlightReserve
  );
  const hardBlockEnabled = weeklyIsBinding ? weeklyHardBlock : fiveHourHardBlock;
  const alertTier = classifyQuotaAlertTier({
    utilizationPpm,
    officialRemainingPpm,
    hardLocked: hardBlockEnabled && utilizationPpm >= state.hardBlock100Ppm,
    promptCreditsUnexpectedDrop: state.promptCreditsUnexpectedDrop
  });
  if (invocationNum === 0 && isWithinQuietHours(state.quietHours, nowMs) && state.quietHours && utilizationPpm >= state.quietHours.maxUtilizationPpm) {
    const capPct = (state.quietHours.maxUtilizationPpm / 1e4).toFixed(0);
    return {
      action: "block_terminate",
      reasonCode: "QUIET_HOURS_CAP_REACHED",
      alertTier: { ...QUOTA_ALERT_TIERS.L6_LOCKED, creditHardLockActive: alertTier.creditHardLockActive },
      targetBucketId: bindingBucketId,
      bindingBucketId,
      creditHardLockActive: alertTier.creditHardLockActive,
      utilizationPpm,
      officialRemainingPpm,
      resetAtMs,
      peerCollisionLeases,
      contextBloatWarning,
      geminiFallbackHint,
      shouldInjectEconomySteering: false,
      userMessage: isEn ? `\u{1F7E3} [Quiet-Hours Budget Cap \xB7 0-Token Block] ${bindingLabel} reached the configured quiet-hours limit (${capPct}%). Adjust quiet hours in settings or resume during normal hours.` : `\u{1F7E3} [\u591C\u95F4\u9759\u9ED8\u914D\u989D\u5E3D \xB7 0-Token \u62E6\u622A] \u5F53\u524D ${bindingLabel} \u5DF2\u89E6\u8FBE\u5DF2\u914D\u7F6E\u7684\u591C\u95F4\u9759\u9ED8\u9884\u7B97\u4E0A\u9650\uFF08${capPct}%\uFF09\uFF0C\u907F\u514D\u65E0\u4EBA\u503C\u5B88\u4EFB\u52A1\u8017\u5C3D\u5171\u4EAB\u6C60\u3002\u53EF\u5728\u9762\u677F\u8C03\u6574\u591C\u95F4\u914D\u989D\u5E3D\u6216\u7B49\u5F85\u767D\u5929\u6062\u590D\u3002`
    };
  }
  const isHeavyIntent = invocationNum === 0 && typeof params.lastUserInput === "string" && HEAVY_INTENT_RE.test(params.lastUserInput);
  const effectiveRemainingPpm = Math.max(0, PPM_SCALE - utilizationPpm);
  if (isHeavyIntent && effectiveRemainingPpm < state.swarmPreflightMinRemainingPpm) {
    const pctLeft = (effectiveRemainingPpm / 1e4).toFixed(1);
    return {
      action: "block_terminate",
      reasonCode: "HEAVY_TASK_LOW_QUOTA_PREFLIGHT",
      alertTier: { ...QUOTA_ALERT_TIERS.L6_LOCKED, creditHardLockActive: alertTier.creditHardLockActive },
      targetBucketId: bindingBucketId,
      bindingBucketId,
      creditHardLockActive: alertTier.creditHardLockActive,
      utilizationPpm,
      officialRemainingPpm,
      resetAtMs,
      peerCollisionLeases,
      contextBloatWarning,
      geminiFallbackHint,
      shouldInjectEconomySteering: false,
      userMessage: isEn ? `\u{1F7E3} [Heavy-Task Preflight Alert \xB7 0-Token Block] ${bindingLabel} has only ${pctLeft}% remaining (below the ${(state.swarmPreflightMinRemainingPpm / 1e4).toFixed(0)}% safety floor for /swarm or /goal). Request a temporary family override vote or wait for the window reset.` : `\u{1F7E3} [\u957F\u4EFB\u52A1\u542F\u52A8\u524D\u914D\u989D\u8B66\u9192 \xB7 0-Token \u62E6\u622A] \u5F53\u524D ${bindingLabel} \u53EF\u7528\u9650\u989D\u4EC5\u5269 ${pctLeft}%\uFF08\u4F4E\u4E8E\u957F\u4EFB\u52A1\u5B89\u5168\u6C34\u4F4D ${(state.swarmPreflightMinRemainingPpm / 1e4).toFixed(0)}%\uFF09\uFF0C\u6B64\u65F6\u542F\u52A8 /swarm \u6216 /goal \u6781\u6613\u4E2D\u9014\u8D85\u989D\u3002\u8BF7\u53D1\u8D77\u5BB6\u5EAD\u6295\u7968\u7533\u8BF7\u672C\u5468\u671F\u4E34\u65F6\u63D0\u989D\uFF0C\u6216\u7B49\u5F85\u7A97\u53E3\u91CD\u7F6E\u3002`
    };
  }
  if (hardBlockEnabled && utilizationPpm >= state.hardBlock100Ppm) {
    if (invocationNum === 0) {
      return {
        action: "block_terminate",
        reasonCode: "BUDGET_100_TURN_START",
        alertTier: { ...QUOTA_ALERT_TIERS.L6_LOCKED, creditHardLockActive: alertTier.creditHardLockActive },
        targetBucketId: bindingBucketId,
        bindingBucketId,
        creditHardLockActive: alertTier.creditHardLockActive,
        utilizationPpm,
        officialRemainingPpm,
        resetAtMs,
        peerCollisionLeases,
        contextBloatWarning,
        geminiFallbackHint,
        shouldInjectEconomySteering: false,
        userMessage: isEn ? `\u{1F7E3} [Family Quota Locked \xB7 0-Token Block] Your allocation for ${bindingLabel} has reached 100%. Options to continue: (1) request a single-window temporary override vote (>50% approval unlocks immediately); (2) switch cleanly to a personal non-family account (instant bypass); (3) wait for the window to reset.` : `\u{1F7E3} [\u5BB6\u5EAD\u914D\u989D\u5DF2\u9501\u5B9A \xB7 0-Token \u62E6\u622A] \u5F53\u524D ${bindingLabel} \u7684\u4E2A\u4EBA\u9650\u989D\u5DF2\u8FBE 100%\u3002\u60A8\u53EF\u901A\u8FC7\u4EE5\u4E0B\u51FA\u8DEF\u7ACB\u5373\u6062\u590D\uFF1A\u2460 \u4E00\u952E\u53D1\u8D77\u300C\u5355\u7A97\u53E3\u4E34\u65F6\u63D0\u989D\u7533\u8BF7\u300D\uFF08\u8D85\u8FC7\u534A\u6570\u6709\u6743\u9650\u5BB6\u5EAD\u6210\u5458\u540C\u610F\u5373\u79D2\u7EA7\u5F00\u653E\u9650\u989D\uFF09\uFF1B\u2461 \u5408\u89C4\u5207\u6362\u81F3\u4E2A\u4EBA\u975E\u5BB6\u5EAD\u8D26\u53F7\uFF080 \u79D2\u76F4\u901A\uFF09\uFF1B\u2462 \u7B49\u5F85\u672C\u7A97\u53E3\u81EA\u52A8\u91CD\u7F6E\u3002`
      };
    }
    if (utilizationPpm >= state.runawayLoopHardCapPpm) {
      return {
        action: "block_terminate",
        reasonCode: "RUNAWAY_LOOP_HARD_FUSE",
        alertTier: { ...QUOTA_ALERT_TIERS.L6_LOCKED, creditHardLockActive: alertTier.creditHardLockActive },
        targetBucketId: bindingBucketId,
        bindingBucketId,
        creditHardLockActive: alertTier.creditHardLockActive,
        utilizationPpm,
        officialRemainingPpm,
        resetAtMs,
        peerCollisionLeases,
        contextBloatWarning,
        geminiFallbackHint,
        shouldInjectEconomySteering: false,
        userMessage: isEn ? `\u{1F7E3} [Runaway Loop Hard Fuse Triggered] The unattended loop exceeded the hard buffer cap for ${bindingLabel} (${(utilizationPpm / 1e4).toFixed(1)}%). Stopped safely to protect the shared pool; code and conversation progress are preserved.` : `\u{1F7E3} [\u957F\u5FAA\u73AF\u786C\u7F13\u51B2\u4FDD\u9669\u4E1D\u89E6\u53D1] \u5F53\u524D\u65E0\u4EBA\u503C\u5B88\u5FAA\u73AF\u5DF2\u8D85\u51FA ${bindingLabel} \u786C\u7F13\u51B2\u4E0A\u9650 (${(utilizationPpm / 1e4).toFixed(1)}%)\uFF0C\u5DF2\u5B89\u5168\u505C\u673A\u4FDD\u62A4\u5BB6\u5EAD\u5171\u4EAB\u6C60\u3002\u5F53\u524D\u4EE3\u7801\u4E0E\u4F1A\u8BDD\u8FDB\u5EA6\u5DF2\u5B8C\u6574\u4FDD\u5B58\u3002`
      };
    }
    return {
      action: "allow_mid_turn_finish",
      reasonCode: "BUDGET_100_TURN_START",
      alertTier: { ...QUOTA_ALERT_TIERS.L6_LOCKED, creditHardLockActive: alertTier.creditHardLockActive },
      targetBucketId: bindingBucketId,
      bindingBucketId,
      creditHardLockActive: alertTier.creditHardLockActive,
      utilizationPpm,
      officialRemainingPpm,
      resetAtMs,
      peerCollisionLeases,
      contextBloatWarning,
      geminiFallbackHint,
      shouldInjectEconomySteering: false,
      userMessage: null
    };
  }
  if (alertTier.tier === "L5_CRITICAL" || utilizationPpm >= state.sprintWarn95Ppm) {
    const usedPct = (utilizationPpm / 1e4).toFixed(1);
    const fallbackNote = geminiFallbackHint ? isEn ? ` ${geminiFallbackHint.reasonEn}` : ` ${geminiFallbackHint.reasonZh}` : "";
    return {
      action: "warn_95_sprint",
      reasonCode: "BUDGET_95_SPRINT",
      alertTier: { ...QUOTA_ALERT_TIERS.L5_CRITICAL, creditHardLockActive: alertTier.creditHardLockActive },
      targetBucketId: bindingBucketId,
      bindingBucketId,
      creditHardLockActive: alertTier.creditHardLockActive,
      utilizationPpm,
      officialRemainingPpm,
      resetAtMs,
      peerCollisionLeases,
      contextBloatWarning,
      geminiFallbackHint,
      shouldInjectEconomySteering: false,
      userMessage: isEn ? `\u{1F534} **[L5 Critical \xB7 ${bindingLabel} ${usedPct}% used]**: Antigravity quota for this window is nearly exhausted. Request a temporary override vote in the panel or coordinate in family chat before launching heavy work.${fallbackNote}` : `\u{1F534} **[L5 \u5371\u6025\u8B66\u9192 \xB7 ${bindingLabel} \u5DF2\u7528 ${usedPct}%]**\uFF1AAntigravity \u672C\u7A97\u53E3\u9650\u989D\u5373\u5C06\u89E6\u9876\uFF01\u5982\u9700\u7EE7\u7EED\u5927\u4EFB\u52A1\uFF0C\u5EFA\u8BAE\u63D0\u524D\u5728\u5BB6\u5EAD\u914D\u989D\u9762\u677F\u53D1\u8D77\u300C\u4E34\u65F6\u63D0\u989D\u6295\u7968\u300D\u6216\u5728\u5BB6\u5EAD\u7FA4\u804A\u534F\u5546\u9519\u5CF0\u3002${fallbackNote}`
    };
  }
  if (alertTier.tier === "L4_WARNING" || utilizationPpm >= state.softWarn80Ppm) {
    const usedPct = (utilizationPpm / 1e4).toFixed(1);
    const bloatTip = contextBloatWarning ? isEn ? ` (Local telemetry detected >${Math.round(ctxWindow.bloatThresholdTokens / 1e3)}k step context with low cache hit ratio; consider \`/compact\`.)` : `\uFF08\u672C\u5730\u68C0\u6D4B\u5230\u5F53\u524D\u4F1A\u8BDD\u5355\u6B65\u4E0A\u4E0B\u6587\u8D85\u8FC7 ${Math.round(ctxWindow.bloatThresholdTokens / 1e3)}k \u4E14\u7F13\u5B58\u547D\u4E2D\u504F\u4F4E\uFF0C\u53EF\u8003\u8651 \`/compact\`\uFF09` : "";
    const fallbackNote = geminiFallbackHint ? isEn ? ` ${geminiFallbackHint.reasonEn}` : ` ${geminiFallbackHint.reasonZh}` : "";
    return {
      action: "warn_80_advisory",
      reasonCode: "BUDGET_80_ADVISORY",
      alertTier: { ...QUOTA_ALERT_TIERS.L4_WARNING, creditHardLockActive: alertTier.creditHardLockActive },
      targetBucketId: bindingBucketId,
      bindingBucketId,
      creditHardLockActive: alertTier.creditHardLockActive,
      utilizationPpm,
      officialRemainingPpm,
      resetAtMs,
      peerCollisionLeases,
      contextBloatWarning,
      geminiFallbackHint,
      shouldInjectEconomySteering: false,
      userMessage: isEn ? `\u{1F7E0} **[L4 Warning \xB7 ${bindingLabel} ${usedPct}% used]**: Entering Antigravity warning band; pace concurrency and long loops carefully.${bloatTip}${fallbackNote}` : `\u{1F7E0} **[L4 \u9884\u8B66\u63D0\u9192 \xB7 ${bindingLabel} \u5DF2\u7528 ${usedPct}%]**\uFF1A\u5DF2\u8FDB\u5165 Antigravity \u914D\u989D\u9884\u8B66\u533A\u95F4\uFF0C\u8BF7\u6CE8\u610F\u63A7\u5236\u5E76\u53D1\u4E0E\u957F\u5FAA\u73AF\u8282\u594F\u3002${bloatTip}${fallbackNote}`
    };
  }
  if (alertTier.tier === "L3_NOTICE") {
    const usedPct = (utilizationPpm / 1e4).toFixed(1);
    return {
      action: "warn_l3_notice",
      reasonCode: "BUDGET_L3_NOTICE",
      alertTier: { ...QUOTA_ALERT_TIERS.L3_NOTICE, creditHardLockActive: alertTier.creditHardLockActive },
      targetBucketId: bindingBucketId,
      bindingBucketId,
      creditHardLockActive: alertTier.creditHardLockActive,
      utilizationPpm,
      officialRemainingPpm,
      resetAtMs,
      peerCollisionLeases,
      contextBloatWarning,
      geminiFallbackHint,
      shouldInjectEconomySteering: false,
      userMessage: isEn ? `\u{1F7E1} **[L3 Notice \xB7 ${bindingLabel} ${usedPct}% used]**: Over 70% used for this Antigravity window. Watch live status indicators in the composer.` : `\u{1F7E1} **[L3 \u6CE8\u610F\u63D0\u9192 \xB7 ${bindingLabel} \u5DF2\u7528 ${usedPct}%]**\uFF1AAntigravity \u672C\u7A97\u53E3\u914D\u989D\u5DF2\u7528\u8FC7\u4E03\u6210\uFF0C\u53EF\u968F\u65F6\u5728\u8F93\u5165\u6846\u67E5\u770B\u5B9E\u65F6\u8272\u6807\u6C34\u4F4D\u3002`
    };
  }
  return {
    action: "allow",
    reasonCode: "OK",
    alertTier,
    targetBucketId: bindingBucketId,
    bindingBucketId,
    creditHardLockActive: alertTier.creditHardLockActive,
    utilizationPpm,
    officialRemainingPpm,
    resetAtMs,
    peerCollisionLeases,
    contextBloatWarning,
    geminiFallbackHint,
    shouldInjectEconomySteering: false,
    userMessage: null
  };
}

// src/hook-runner.ts
var HOOK_INTERNAL_TIMEOUT_MS = 280;
var SIDECAR_HEARTBEAT_STALE_MS = 9e4;
var LEASE_RENEW_INTERVAL_MS = 5e4;
var LEASE_MAX_TTL_MS = 18e4;
var MAX_STATE_FILE_BYTES = 128 * 1024;
var MAX_HEARTBEAT_FILE_BYTES = 8 * 1024;
var MAX_STDIN_BYTES = 256 * 1024;
var SESSION_WARMUP_STALE_MS = 6e4;
var POST_INVOCATION_REFRESH_STALE_MS = 3e4;
var RUNAWAY_LOOP_MIN_INVOCATIONS = 10;
var HEAVY_INTENT_RE2 = /(?:^|\s)\/(?:swarm|goal)\b/i;
var SWARM_INTENT_RE = /(?:^|\s)\/swarm\b/i;
var IMMEDIATE_HARD_BLOCK_REASONS = /* @__PURE__ */ new Set([
  "ZERO_CREDIT_BURN_HARD_LOCK",
  "PROMPT_CREDITS_DROP_LOCK",
  "RESTRICTED_ZERO_QUOTA_ACCOUNT"
]);
var lastHeartbeatWriteMemo = /* @__PURE__ */ new Map();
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
  return path3.join(home, ".gemini", "antigravity", "plugin_data", "agy-family-control");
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
function resolveAppStoragePath(env) {
  const home = (typeof env.USERPROFILE === "string" && env.USERPROFILE.trim().length > 0 ? env.USERPROFILE.trim() : "") || os.homedir();
  const appData = (typeof env.APPDATA === "string" && env.APPDATA.trim().length > 0 ? env.APPDATA.trim() : "") || path3.join(home, "AppData", "Roaming");
  return path3.join(appData, "Antigravity", "app_storage.json");
}
function hasAppStorageChangedSinceSnapshot(state, nowMs, env) {
  try {
    const storagePath = resolveAppStoragePath(env);
    const st = fs3.statSync(storagePath);
    if (!st.isFile()) {
      return false;
    }
    const stateTs = state.quotaUpdatedAtMs ?? state.updatedAtMs;
    return st.mtimeMs > stateTs && st.mtimeMs <= nowMs + 6e4;
  } catch {
    return false;
  }
}
function isSidecarHeartbeatFresh(pluginDataDir, nowMs = Date.now()) {
  try {
    const hbPath = path3.join(pluginDataDir, "sidecar-heartbeat.json");
    if (!fs3.existsSync(hbPath)) {
      return false;
    }
    const st = fs3.statSync(hbPath);
    if (!st.isFile() || st.size > MAX_HEARTBEAT_FILE_BYTES) {
      return false;
    }
    const parsed = JSON.parse(fs3.readFileSync(hbPath, "utf8"));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return false;
    }
    const rawTs = typeof parsed.heartbeatMs === "number" ? parsed.heartbeatMs : typeof parsed.heartbeatAtMs === "number" ? parsed.heartbeatAtMs : typeof parsed.updatedAtMs === "number" ? parsed.updatedAtMs : null;
    if (rawTs === null || !Number.isFinite(rawTs)) {
      return false;
    }
    return nowMs - rawTs < SIDECAR_HEARTBEAT_STALE_MS && rawTs <= nowMs + 6e4;
  } catch {
    return false;
  }
}
function recordHookHeartbeatBestEffort(pluginDataDir, eventName, nowMs) {
  if (!eventName) {
    return;
  }
  const memoKey = `${pluginDataDir}::${eventName}`;
  const wallNow = Date.now();
  const prev = lastHeartbeatWriteMemo.get(memoKey);
  if (prev && wallNow - prev.wallMs < 5e3 && prev.lastTriggeredAtMs === nowMs && prev.eventName === eventName) {
    return;
  }
  try {
    if (!fs3.existsSync(pluginDataDir)) {
      return;
    }
    const record = {
      version: "0.4.0",
      lastTriggeredAtMs: nowMs,
      lastEvent: eventName,
      pid: process.pid
    };
    atomicWriteFileSync(path3.join(pluginDataDir, "hook-heartbeat.json"), JSON.stringify(record));
    lastHeartbeatWriteMemo.set(memoKey, {
      wallMs: wallNow,
      lastTriggeredAtMs: nowMs,
      eventName
    });
  } catch {
  }
}
function resolveActiveLeaseFilePath(pluginDataDir) {
  return path3.join(pluginDataDir, "active-lease-state.json");
}
function readLocalActiveLease(pluginDataDir, nowMs, includeExpired = false) {
  try {
    const filePath = resolveActiveLeaseFilePath(pluginDataDir);
    if (!fs3.existsSync(filePath)) {
      return null;
    }
    const st = fs3.statSync(filePath);
    if (!st.isFile() || st.size > MAX_HEARTBEAT_FILE_BYTES) {
      return null;
    }
    const parsed = JSON.parse(fs3.readFileSync(filePath, "utf8"));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }
    if (typeof parsed.leaseId !== "string" || typeof parsed.bucketId !== "string" || typeof parsed.lastRenewedAtMs !== "number" || !Number.isFinite(parsed.lastRenewedAtMs)) {
      return null;
    }
    if (!includeExpired && nowMs - parsed.lastRenewedAtMs > LEASE_MAX_TTL_MS) {
      return null;
    }
    const workloadKind = parsed.workloadKind === "heavy_goal" ? "heavy_goal" : "heavy_swarm";
    return {
      leaseId: parsed.leaseId,
      conversationId: typeof parsed.conversationId === "string" ? parsed.conversationId : "",
      bucketId: parsed.bucketId,
      workloadKind,
      acquiredAtMs: typeof parsed.acquiredAtMs === "number" && Number.isFinite(parsed.acquiredAtMs) ? parsed.acquiredAtMs : parsed.lastRenewedAtMs,
      lastRenewedAtMs: parsed.lastRenewedAtMs,
      activeWorkers: typeof parsed.activeWorkers === "number" && Number.isFinite(parsed.activeWorkers) ? Math.max(0, Math.floor(parsed.activeWorkers)) : 1
    };
  } catch {
    return null;
  }
}
function writeLocalActiveLease(pluginDataDir, lease) {
  try {
    if (!fs3.existsSync(pluginDataDir)) {
      return;
    }
    atomicWriteFileSync(resolveActiveLeaseFilePath(pluginDataDir), JSON.stringify(lease));
  } catch {
  }
}
function clearLocalActiveLease(pluginDataDir) {
  try {
    const filePath = resolveActiveLeaseFilePath(pluginDataDir);
    if (fs3.existsSync(filePath)) {
      fs3.unlinkSync(filePath);
    }
  } catch {
  }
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
    if (typeof b.bucketId !== "string" || b.bucketId.length < 2 || isFlowBucket(b.bucketId)) {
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
      ...typeof mb.elasticFreezeFloorPpm === "number" && Number.isFinite(mb.elasticFreezeFloorPpm) ? { elasticFreezeFloorPpm: Math.max(0, Math.min(PPM_SCALE, Math.round(mb.elasticFreezeFloorPpm))) } : {},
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
      e2eeHintBlob: typeof l.e2eeHintBlob === "string" ? l.e2eeHintBlob : null,
      ...typeof l.isOwnOtherDevice === "boolean" ? { isOwnOtherDevice: l.isOwnOtherDevice } : {}
    });
  }
  const rawCredits = obj.credits && typeof obj.credits === "object" && !Array.isArray(obj.credits) ? obj.credits : null;
  const rawQuiet = obj.quietHours && typeof obj.quietHours === "object" && !Array.isArray(obj.quietHours) ? obj.quietHours : null;
  const quietHours = rawQuiet ? {
    enabled: Boolean(rawQuiet.enabled),
    startHour: typeof rawQuiet.startHour === "number" && Number.isFinite(rawQuiet.startHour) ? Math.max(0, Math.min(23, Math.floor(rawQuiet.startHour))) : 23,
    endHour: typeof rawQuiet.endHour === "number" && Number.isFinite(rawQuiet.endHour) ? Math.max(0, Math.min(23, Math.floor(rawQuiet.endHour))) : 8,
    maxUtilizationPpm: typeof rawQuiet.maxUtilizationPpm === "number" && Number.isFinite(rawQuiet.maxUtilizationPpm) ? Math.max(0, Math.min(PPM_SCALE, Math.round(rawQuiet.maxUtilizationPpm))) : 6e5
  } : void 0;
  const locale = obj.locale === "en" ? "en" : "zh-CN";
  const updatedAtMs = typeof obj.updatedAtMs === "number" && Number.isFinite(obj.updatedAtMs) ? obj.updatedAtMs : 0;
  return {
    schemaVersion: 2,
    locale,
    updatedAtMs,
    ...typeof obj.quotaUpdatedAtMs === "number" && Number.isFinite(obj.quotaUpdatedAtMs) ? { quotaUpdatedAtMs: obj.quotaUpdatedAtMs } : {},
    ...typeof obj.grantsUpdatedAtMs === "number" && Number.isFinite(obj.grantsUpdatedAtMs) ? { grantsUpdatedAtMs: obj.grantsUpdatedAtMs } : obj.grantsUpdatedAtMs === null ? { grantsUpdatedAtMs: null } : {},
    lsVersion: typeof obj.lsVersion === "string" ? obj.lsVersion : null,
    mode: rawMode,
    activeAccountBlindId: typeof obj.activeAccountBlindId === "string" ? obj.activeAccountBlindId : null,
    confirmedAccountFingerprint: typeof obj.confirmedAccountFingerprint === "string" ? obj.confirmedAccountFingerprint : null,
    pendingSwitch: Boolean(obj.pendingSwitch),
    ...typeof obj.storageUnverified === "boolean" ? { storageUnverified: obj.storageUnverified } : {},
    ...typeof obj.reportingPaused === "boolean" ? { reportingPaused: obj.reportingPaused } : {},
    ...typeof obj.inFlightReservedPpm === "number" && Number.isFinite(obj.inFlightReservedPpm) ? { inFlightReservedPpm: Math.max(0, Math.min(PPM_SCALE, Math.round(obj.inFlightReservedPpm))) } : {},
    ...typeof obj.promptCreditsUnexpectedDrop === "boolean" ? { promptCreditsUnexpectedDrop: obj.promptCreditsUnexpectedDrop } : {},
    ...typeof obj.previousAvailablePromptCredits === "number" && Number.isFinite(obj.previousAvailablePromptCredits) ? { previousAvailablePromptCredits: obj.previousAvailablePromptCredits } : obj.previousAvailablePromptCredits === null ? { previousAvailablePromptCredits: null } : {},
    zeroCreditBurnEnabled: obj.zeroCreditBurnEnabled !== false,
    economyAutopilotEnabled: false,
    economyAutoActivateBelowPpm: typeof obj.economyAutoActivateBelowPpm === "number" ? obj.economyAutoActivateBelowPpm : 15e4,
    economyTargetModel: typeof obj.economyTargetModel === "string" && obj.economyTargetModel.trim() ? obj.economyTargetModel.trim() : "gemini-2.5-pro",
    swarmPreflightMinRemainingPpm: typeof obj.swarmPreflightMinRemainingPpm === "number" ? obj.swarmPreflightMinRemainingPpm : 2e5,
    softWarn80Ppm: typeof obj.softWarn80Ppm === "number" ? obj.softWarn80Ppm : 8e5,
    sprintWarn95Ppm: typeof obj.sprintWarn95Ppm === "number" ? obj.sprintWarn95Ppm : 95e4,
    hardBlock100Ppm: typeof obj.hardBlock100Ppm === "number" ? obj.hardBlock100Ppm : 1e6,
    runawayLoopHardCapPpm: typeof obj.runawayLoopHardCapPpm === "number" ? obj.runawayLoopHardCapPpm : 105e4,
    ...quietHours ? { quietHours } : {},
    composerHudEnabled: obj.composerHudEnabled !== false,
    composerLocalStatsEnabled: obj.composerLocalStatsEnabled !== false,
    composerCoexistCompact: obj.composerCoexistCompact !== false,
    sidebarAccountSwitcherEnabled: obj.sidebarAccountSwitcherEnabled !== false,
    votePopupEnabled: obj.votePopupEnabled !== false,
    credits: rawCredits ? {
      userTierId: typeof rawCredits.userTierId === "string" ? rawCredits.userTierId : null,
      userTierName: typeof rawCredits.userTierName === "string" ? rawCredits.userTierName : null,
      availablePromptCredits: typeof rawCredits.availablePromptCredits === "number" ? rawCredits.availablePromptCredits : null,
      availableFlowCredits: null,
      monthlyPromptCredits: typeof rawCredits.monthlyPromptCredits === "number" ? rawCredits.monthlyPromptCredits : null,
      monthlyFlowCredits: null
    } : null,
    buckets,
    myBucketBudgets,
    peerActiveLeases,
    ...Array.isArray(obj.reconciliation) ? { reconciliation: obj.reconciliation } : {},
    ...Array.isArray(obj.pendingGrants) ? { pendingGrants: obj.pendingGrants } : {},
    ...Array.isArray(obj.slotQueue) ? { slotQueue: obj.slotQueue } : {},
    ...typeof obj.unreadChatCount === "number" ? { unreadChatCount: obj.unreadChatCount } : {},
    ...typeof obj.activeLocalContextTokens === "number" ? { activeLocalContextTokens: obj.activeLocalContextTokens } : {},
    ...typeof obj.activeLocalCacheHitRatio === "number" ? { activeLocalCacheHitRatio: obj.activeLocalCacheHitRatio } : {},
    ...obj.syncHealth && typeof obj.syncHealth === "object" ? { syncHealth: obj.syncHealth } : {},
    ...obj.lsSchemaHealth && typeof obj.lsSchemaHealth === "object" ? { lsSchemaHealth: obj.lsSchemaHealth } : {},
    ...obj.burnRateByBucket && typeof obj.burnRateByBucket === "object" ? { burnRateByBucket: obj.burnRateByBucket } : {},
    ...typeof obj.bindingBucketId === "string" || obj.bindingBucketId === null ? { bindingBucketId: obj.bindingBucketId } : {},
    ...obj.geminiFallbackHint && typeof obj.geminiFallbackHint === "object" ? { geminiFallbackHint: obj.geminiFallbackHint } : {},
    ...obj.spikeAlert && typeof obj.spikeAlert === "object" ? { spikeAlert: obj.spikeAlert } : {},
    ...Array.isArray(obj.swarmTreeRollups) ? { swarmTreeRollups: obj.swarmTreeRollups } : {},
    ...typeof obj.configWarning === "string" || obj.configWarning === null ? { configWarning: obj.configWarning } : {}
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
  return path3.join(artifactDirectoryPath.trim(), "scratch", ".agy-fc-notified.json");
}
function readNotifiedStore(notifiedPath) {
  try {
    if (!fs3.existsSync(notifiedPath)) {
      return {};
    }
    const raw = fs3.readFileSync(notifiedPath, "utf8");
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
  const {
    artifactDirectoryPath,
    debounceKey,
    additionalClearKeys,
    candidateBands,
    windowResetAtMs,
    allClearNow,
    nowMs
  } = params;
  const notifiedPath = resolveNotifiedFilePath(artifactDirectoryPath);
  if (!notifiedPath || !debounceKey) {
    return new Set(candidateBands);
  }
  const store = readNotifiedStore(notifiedPath);
  const existing = store[debounceKey];
  if (allClearNow) {
    let changed = false;
    for (const k of [debounceKey, ...additionalClearKeys ?? []]) {
      if (k && store[k]) {
        delete store[k];
        changed = true;
      }
    }
    if (changed) {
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
    store[debounceKey] = {
      notifiedBands: [...alreadyNotified],
      windowResetAtMs,
      updatedAtMs: nowMs
    };
    writeNotifiedStore(notifiedPath, store);
  }
  return newlyTriggered;
}
function formatResetCountdownHint(resetAtMs, nowMs, locale) {
  if (resetAtMs === null) {
    return locale === "en" ? "Awaiting reset window" : "\u5373\u5C06\u81EA\u52A8\u91CD\u7F6E";
  }
  return formatDualResetTime(resetAtMs, nowMs, locale).combined;
}
function wrapParenthetical(text, locale) {
  return locale === "en" ? ` (${text})` : `\uFF08${text}\uFF09`;
}
function buildTerminationMessage(baseMessage, targetBucketId, resetAtMs, nowMs, locale) {
  const isEn = locale === "en";
  const bucketLabel = formatBucketTitle(targetBucketId, locale, "full");
  const resetHint = formatResetCountdownHint(resetAtMs, nowMs, locale);
  const lockedEmoji = QUOTA_ALERT_TIERS.L6_LOCKED.emoji;
  const lockedLabel = formatQuotaTierLabel("L6_LOCKED", locale);
  if (baseMessage && (baseMessage.includes("\u51FA\u8DEF") || baseMessage.includes("Options to continue:"))) {
    return `${baseMessage}${wrapParenthetical(resetHint, locale)}`;
  }
  const header = baseMessage ? `${baseMessage}${resetAtMs !== null ? wrapParenthetical(resetHint, locale) : ""}` : isEn ? `${lockedEmoji} [Family Quota ${lockedLabel} \xB7 0-Token Block] Your allocation for ${bucketLabel} has reached its limit (${resetHint}).` : `${lockedEmoji} [\u5BB6\u5EAD\u914D\u989D${lockedLabel} \xB7 0-Token \u5B89\u5168\u62E6\u622A] \u5F53\u524D ${bucketLabel} \u7684\u4E2A\u4EBA\u9650\u989D\u5DF2\u8FBE\u4E0A\u9650\uFF08${resetHint}\uFF09\u3002`;
  if (isEn) {
    return `${header}

Choose any option in the Family Quota side panel to continue:
1. Request a single-window temporary override vote (>50% approval from eligible family members unlocks immediately);
2. Switch cleanly to a personal non-family account (instant zero-network bypass);
3. Wait for this window to reset automatically.`;
  }
  return `${header}

\u60A8\u53EF\u901A\u8FC7\u53F3\u4FA7\u300C\u5BB6\u5EAD\u914D\u989D\u63A7\u5236\u300D\u9762\u677F\u4EFB\u9009\u4EE5\u4E0B\u51FA\u8DEF\u7ACB\u5373\u6062\u590D\u5DE5\u4F5C\uFF1A
1. \u4E00\u952E\u53D1\u8D77\u300C\u5355\u7A97\u53E3\u4E34\u65F6\u63D0\u989D\u7533\u8BF7\u300D\uFF08\u8BF4\u660E\u7528\u9014\uFF0C\u8D85\u8FC7\u534A\u6570\u6709\u6743\u9650\u7684\u5BB6\u5EAD\u6210\u5458\u540C\u610F\u540E\u79D2\u7EA7\u5F00\u653E\u9650\u989D\uFF09\uFF1B
2. \u5408\u89C4\u5207\u6362\u81F3\u4E2A\u4EBA\u975E\u5BB6\u5EAD\u8D26\u53F7\uFF080 \u79D2\u8FDB\u5165\u7269\u7406\u65AD\u8FDE\u76F4\u901A\u6A21\u5F0F\uFF09\uFF1B
3. \u7B49\u5F85\u672C\u7A97\u53E3\u81EA\u52A8\u91CD\u7F6E\u3002`;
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
    const syncScriptPath = path3.resolve(req.pluginRootDir, "dist", "hooks", "sync-detached.mjs");
    if (!fs3.existsSync(syncScriptPath)) {
      return;
    }
    const cliArgs = [syncScriptPath];
    if (req.mode && req.mode !== "sync") {
      cliArgs.push("--mode", req.mode);
    }
    if (req.leaseOp && req.leaseOp !== "none") {
      cliArgs.push("--lease-op", req.leaseOp);
    }
    if (req.workload) {
      cliArgs.push("--workload", req.workload);
    }
    if (req.leaseId) {
      cliArgs.push("--lease-id", req.leaseId);
    }
    if (req.bucketId) {
      cliArgs.push("--bucket-id", req.bucketId);
    }
    if (req.transcriptPath) {
      cliArgs.push("--transcript", req.transcriptPath);
    }
    if (req.conversationId) {
      cliArgs.push("--conversation-id", req.conversationId);
    }
    const nodeExe = resolveSafeNodeExecutable({ envOverride: env });
    const child = spawn(nodeExe, cliArgs, {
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
    });
    child.unref();
  } catch {
  }
}
function isBucketStillEnforceable2(bucket, snapshotUpdatedAtMs, nowMs) {
  if (!bucket) return false;
  if (bucket.resetAtMs === null) return true;
  if (bucket.resetAtMs > nowMs) return true;
  if (bucket.remainingPpm <= 1e4) {
    const rpcConfirmedAfterReset = snapshotUpdatedAtMs > bucket.resetAtMs + 1e4;
    const pastGrace = nowMs - bucket.resetAtMs > HARD_LOCK_CLOCK_GRACE_MS;
    return !(rpcConfirmedAfterReset && pastGrace);
  }
  return false;
}
function evaluateSingleWindowBudget(params) {
  const activeBucket = isBucketStillEnforceable2(
    params.bucket,
    params.snapshotQuotaTs,
    params.nowMs
  ) ? params.bucket : void 0;
  const activeMemberBudget = params.memberBudget && params.memberBudget.windowResetAtMs > params.nowMs ? params.memberBudget : void 0;
  const officialRemainingPpm = activeBucket?.remainingPpm ?? null;
  const officialUtilPpm = officialRemainingPpm !== null ? PPM_SCALE - officialRemainingPpm : 0;
  let utilizationPpm = officialUtilPpm;
  let hardBlockEnabled = true;
  if (activeMemberBudget) {
    const eff = computeEffectiveMemberBudget({
      allocatedPpm: activeMemberBudget.allocatedPpm,
      burstMaxPpm: activeMemberBudget.burstMaxPpm,
      approvedExtraPpm: activeMemberBudget.approvedExtraPpm,
      myUsedPpm: activeMemberBudget.myUsedPpm,
      poolOfficialRemainingPpm: activeMemberBudget.poolOfficialRemainingPpm ?? officialRemainingPpm,
      elasticFreezeFloorPpm: activeMemberBudget.elasticFreezeFloorPpm,
      serverElasticFrozen: activeMemberBudget.elasticFrozen
    });
    utilizationPpm = Math.max(utilizationPpm, eff.utilizationPpm);
    hardBlockEnabled = activeMemberBudget.hardBlockEnabled;
  }
  const effectiveRemainingPpm = Math.max(0, PPM_SCALE - utilizationPpm);
  return {
    bucketId: activeBucket?.bucketId ?? params.bucketId,
    officialRemainingPpm,
    effectiveRemainingPpm,
    utilizationPpm,
    resetAtMs: activeBucket?.resetAtMs ?? activeMemberBudget?.windowResetAtMs ?? null,
    hardBlockEnabled,
    hasData: activeBucket !== void 0 || activeMemberBudget !== void 0
  };
}
function evaluatePreToolPoolState(state, modelName, isUnpinnedSchedule, nowMs) {
  const snapshotQuotaTs = state.quotaUpdatedAtMs ?? state.updatedAtMs;
  const bucketGroup = classifyModelBucketGroup(modelName);
  const preferred5h = defaultFiveHourBucketForGroup(bucketGroup);
  const preferredWeekly = defaultWeeklyBucketForGroup(bucketGroup);
  const fiveHourBucket = state.buckets.find((b) => b.bucketId === preferred5h) ?? state.buckets.find((b) => b.bucketId.startsWith(bucketGroup) && b.window === "5h") ?? (bucketGroup === "argon" ? state.buckets.find((b) => b.bucketId === "3p-5h") : void 0);
  const weeklyBucket = state.buckets.find((b) => b.bucketId === preferredWeekly) ?? state.buckets.find(
    (b) => b.bucketId.startsWith(bucketGroup) && (b.window === "7d" || b.bucketId.includes("weekly"))
  ) ?? (bucketGroup === "argon" ? state.buckets.find((b) => b.bucketId === "3p-weekly") : void 0);
  const fiveHourBucketId = fiveHourBucket?.bucketId ?? preferred5h;
  const weeklyBucketId = weeklyBucket?.bucketId ?? preferredWeekly;
  const eval5h = evaluateSingleWindowBudget({
    bucketId: fiveHourBucketId,
    bucket: fiveHourBucket,
    memberBudget: state.myBucketBudgets.find((mb) => mb.bucketId === fiveHourBucketId),
    snapshotQuotaTs,
    nowMs
  });
  const evalWeekly = evaluateSingleWindowBudget({
    bucketId: weeklyBucketId,
    bucket: weeklyBucket,
    memberBudget: state.myBucketBudgets.find((mb) => mb.bucketId === weeklyBucketId),
    snapshotQuotaTs,
    nowMs
  });
  const candidates = [eval5h, evalWeekly];
  if (isUnpinnedSchedule) {
    const seenIds = /* @__PURE__ */ new Set([fiveHourBucketId, weeklyBucketId]);
    for (const b of state.buckets) {
      if (isFlowBucket(b.bucketId) || seenIds.has(b.bucketId)) continue;
      seenIds.add(b.bucketId);
      candidates.push(
        evaluateSingleWindowBudget({
          bucketId: b.bucketId,
          bucket: b,
          memberBudget: state.myBucketBudgets.find((mb) => mb.bucketId === b.bucketId),
          snapshotQuotaTs,
          nowMs
        })
      );
    }
    for (const mb of state.myBucketBudgets) {
      if (isFlowBucket(mb.bucketId) || seenIds.has(mb.bucketId)) continue;
      seenIds.add(mb.bucketId);
      candidates.push(
        evaluateSingleWindowBudget({
          bucketId: mb.bucketId,
          bucket: state.buckets.find((b) => b.bucketId === mb.bucketId),
          memberBudget: mb,
          snapshotQuotaTs,
          nowMs
        })
      );
    }
  }
  const hardLockedCandidates = candidates.filter(
    (c) => c.officialRemainingPpm !== null && c.officialRemainingPpm <= 1e4
  );
  hardLockedCandidates.sort((a, b) => {
    const aWk = a.bucketId.includes("weekly") ? 0 : 1;
    const bWk = b.bucketId.includes("weekly") ? 0 : 1;
    if (aWk !== bWk) return aWk - bWk;
    return (a.officialRemainingPpm ?? 0) - (b.officialRemainingPpm ?? 0);
  });
  const hardLockWinner = hardLockedCandidates[0] ?? null;
  const activeCandidates = candidates.filter((c) => c.hasData);
  const poolToSort = activeCandidates.length > 0 ? activeCandidates : [eval5h];
  poolToSort.sort((a, b) => {
    if (a.effectiveRemainingPpm !== b.effectiveRemainingPpm) {
      return a.effectiveRemainingPpm - b.effectiveRemainingPpm;
    }
    const aWk = a.bucketId.includes("weekly") ? 0 : 1;
    const bWk = b.bucketId.includes("weekly") ? 0 : 1;
    return aWk - bWk;
  });
  const binding = poolToSort[0];
  return {
    fiveHourBucketId,
    weeklyBucketId,
    bindingBucketId: binding.bucketId,
    effectiveRemainingPpm: binding.effectiveRemainingPpm,
    officialRemainingPpm: binding.officialRemainingPpm,
    utilizationPpm: binding.utilizationPpm,
    resetAtMs: binding.resetAtMs,
    hardBlockEnabled: binding.hardBlockEnabled,
    freePoolHardLockBucketId: hardLockWinner?.bucketId ?? null,
    freePoolHardLockResetAtMs: hardLockWinner?.resetAtMs ?? null,
    bucketGroup
  };
}
function handleSessionStart(params) {
  const { input, state, pluginDataDir, pluginRootDir, nowMs, env, onSpawnDetached } = params;
  if (state?.mode === "personal_bypass") {
    spawnDetachedSyncWorker(
      {
        transcriptPath: input.transcriptPath ?? "",
        conversationId: input.conversationId ?? "",
        pluginDataDir,
        pluginRootDir,
        reason: "session_start_identity_probe",
        mode: "identity-probe",
        leaseOp: "none"
      },
      env,
      onSpawnDetached
    );
    return {};
  }
  const quotaTs = state ? state.quotaUpdatedAtMs ?? state.updatedAtMs : 0;
  if (!state || nowMs - quotaTs > SESSION_WARMUP_STALE_MS) {
    spawnDetachedSyncWorker(
      {
        transcriptPath: input.transcriptPath ?? "",
        conversationId: input.conversationId ?? "",
        pluginDataDir,
        pluginRootDir,
        reason: "session_start",
        mode: "sync",
        leaseOp: "none"
      },
      env,
      onSpawnDetached
    );
  }
  if (!state) {
    return {};
  }
  const activeHeavyPeerLeases = state.peerActiveLeases.filter(
    (l) => !l.isOwnOtherDevice && l.expiresAtMs > nowMs && (l.workloadKind === "heavy_swarm" || l.workloadKind === "heavy_goal")
  );
  const leaseDebounceKey = input.conversationId ? `lease:${input.conversationId}` : void 0;
  if (activeHeavyPeerLeases.length === 0) {
    filterAndRecordDebouncedBands({
      artifactDirectoryPath: input.artifactDirectoryPath,
      debounceKey: leaseDebounceKey,
      candidateBands: [],
      windowResetAtMs: null,
      allClearNow: true,
      nowMs
    });
    return {};
  }
  if (supportsUserMarkdownMetadata(state.lsVersion)) {
    const fired = filterAndRecordDebouncedBands({
      artifactDirectoryPath: input.artifactDirectoryPath,
      debounceKey: leaseDebounceKey,
      candidateBands: ["peer_lease"],
      windowResetAtMs: activeHeavyPeerLeases[0].expiresAtMs,
      allClearNow: false,
      nowMs
    });
    if (fired.has("peer_lease")) {
      const locale = state.locale === "en" ? "en" : "zh-CN";
      const bucketsText = [
        ...new Set(activeHeavyPeerLeases.map((l) => formatBucketTitle(l.bucketId, locale, "full")))
      ].join(locale === "en" ? ", " : "\u3001");
      const sidecarLive = isSidecarHeartbeatFresh(pluginDataDir, nowMs);
      const panelSuffix = sidecarLive ? locale === "en" ? "check the [Family Quota Panel](sidecar://agy-family-control/monitor/)." : "\u67E5\u770B\u53F3\u4FA7 [\u5BB6\u5EAD\u914D\u989D\u9762\u677F](sidecar://agy-family-control/monitor/)\u3002" : locale === "en" ? "call the `fc_panel` tool to inspect live quota and leases." : "\u8C03\u7528 `fc_panel` \u5DE5\u5177\u67E5\u770B\u5B9E\u65F6\u914D\u989D\u4E0E\u79DF\u7EA6\u72B6\u6001\u3002";
      return {
        injectSteps: [
          {
            systemMessage: {
              systemMessage: "",
              metadata: {
                user_markdown: locale === "en" ? `${QUOTA_ALERT_TIERS.L4_WARNING.emoji} **Shared Family Pool Busy**: Another family member is running a heavy task (\`/swarm\` or \`/goal\`) on **${bucketsText}**. Consider staggering concurrent runs or ${panelSuffix}` : `${QUOTA_ALERT_TIERS.L4_WARNING.emoji} **\u5BB6\u5EAD\u5171\u4EAB\u53F7\u5FD9\u788C\u63D0\u793A**\uFF1A\u5F53\u524D\u5176\u4ED6\u5BB6\u5EAD\u6210\u5458\u6B63\u5728 **${bucketsText}** \u8FD0\u884C\u9AD8\u8D1F\u8F7D\u4EFB\u52A1\uFF08\`/swarm\` \u6216 \`/goal\`\uFF09\u3002\u5EFA\u8BAE\u9519\u5CF0\u5E76\u53D1\u6216${panelSuffix}`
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
  const { input, state, pluginDataDir, pluginRootDir, nowMs, env, onSpawnDetached } = params;
  if (!state) {
    return {};
  }
  if (state.mode === "personal_bypass") {
    if (hasAppStorageChangedSinceSnapshot(state, nowMs, env)) {
      spawnDetachedSyncWorker(
        {
          transcriptPath: input.transcriptPath ?? "",
          conversationId: input.conversationId ?? "",
          pluginDataDir,
          pluginRootDir,
          reason: "session_start_identity_probe",
          mode: "identity-probe",
          leaseOp: "none"
        },
        env,
        onSpawnDetached
      );
    }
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
  const locale = state.locale === "en" ? "en" : "zh-CN";
  if (decision.action === "block_terminate") {
    const isImmediateHardBlock = IMMEDIATE_HARD_BLOCK_REASONS.has(decision.reasonCode);
    if (isImmediateHardBlock || invocationNum === 0 || invocationNum >= RUNAWAY_LOOP_MIN_INVOCATIONS && decision.reasonCode === "RUNAWAY_LOOP_HARD_FUSE") {
      return {
        injectSteps: [
          {
            errorMessage: {
              userMessage: buildTerminationMessage(
                decision.userMessage,
                decision.bindingBucketId || decision.targetBucketId,
                decision.resetAtMs,
                nowMs,
                locale
              )
            }
          }
        ],
        terminationBehavior: "terminate"
      };
    }
    return {};
  }
  if (invocationNum === 0 && state.mode === "authorized_family" && typeof input.lastUserInput === "string" && HEAVY_INTENT_RE2.test(input.lastUserInput)) {
    const workloadKind = SWARM_INTENT_RE.test(input.lastUserInput) ? "heavy_swarm" : "heavy_goal";
    const convId = input.conversationId ?? "";
    const existing = readLocalActiveLease(pluginDataDir, nowMs);
    const leaseId = existing && existing.conversationId === convId ? existing.leaseId : randomUUID();
    const bucketId = defaultFiveHourBucketForGroup(classifyModelBucketGroup(input.modelName));
    writeLocalActiveLease(pluginDataDir, {
      leaseId,
      conversationId: convId,
      bucketId,
      workloadKind,
      acquiredAtMs: existing?.acquiredAtMs ?? nowMs,
      lastRenewedAtMs: nowMs,
      activeWorkers: Math.max(1, existing?.activeWorkers ?? 1)
    });
    spawnDetachedSyncWorker(
      {
        transcriptPath: input.transcriptPath ?? "",
        conversationId: convId,
        pluginDataDir,
        pluginRootDir,
        reason: "pre_invocation_lease",
        mode: "sync",
        leaseOp: "acquire",
        workload: workloadKind,
        leaseId,
        bucketId
      },
      env,
      onSpawnDetached
    );
  }
  if (invocationNum > 0) {
    return {};
  }
  const bindingBucketId = decision.bindingBucketId || decision.targetBucketId;
  const modelGroup = classifyModelBucketGroup(input.modelName);
  const group5hBucketId = defaultFiveHourBucketForGroup(modelGroup);
  const groupWeeklyBucketId = defaultWeeklyBucketForGroup(modelGroup);
  const quotaDebounceKey = input.conversationId ? `${input.conversationId}:${bindingBucketId}` : void 0;
  const groupQuotaClearKeys = input.conversationId ? [`${input.conversationId}:${group5hBucketId}`, `${input.conversationId}:${groupWeeklyBucketId}`] : void 0;
  const leaseDebounceKey = input.conversationId ? `lease:${input.conversationId}` : void 0;
  const quotaCandidateBands = [];
  if (decision.action === "warn_95_sprint") {
    quotaCandidateBands.push("warn_l5");
  } else if (decision.action === "warn_80_advisory") {
    quotaCandidateBands.push("warn_l4");
  } else if (decision.action === "warn_l3_notice") {
    quotaCandidateBands.push("warn_l3");
  }
  const activeDriftAlert = (state.reconciliation ?? []).find(
    (r) => r.status === "alert_unattributed" || r.status === "alert_ghost_drop"
  );
  if (activeDriftAlert) {
    quotaCandidateBands.push("drift_alert");
  }
  const newlyTriggeredQuota = filterAndRecordDebouncedBands({
    artifactDirectoryPath: input.artifactDirectoryPath,
    debounceKey: quotaDebounceKey,
    additionalClearKeys: groupQuotaClearKeys,
    candidateBands: quotaCandidateBands,
    windowResetAtMs: decision.resetAtMs,
    allClearNow: quotaCandidateBands.length === 0,
    nowMs
  });
  const hasPeerLeases = decision.peerCollisionLeases.length > 0;
  const newlyTriggeredLease = filterAndRecordDebouncedBands({
    artifactDirectoryPath: input.artifactDirectoryPath,
    debounceKey: leaseDebounceKey,
    candidateBands: hasPeerLeases ? ["peer_lease"] : [],
    windowResetAtMs: decision.peerCollisionLeases[0]?.expiresAtMs ?? null,
    allClearNow: !hasPeerLeases,
    nowMs
  });
  if (newlyTriggeredQuota.size === 0 && newlyTriggeredLease.size === 0) {
    return {};
  }
  const markdownSegments = [];
  if ((newlyTriggeredQuota.has("warn_l5") || newlyTriggeredQuota.has("warn_l4") || newlyTriggeredQuota.has("warn_l3")) && decision.userMessage) {
    const resetHint = formatResetCountdownHint(decision.resetAtMs, nowMs, locale);
    markdownSegments.push(`${decision.userMessage}${wrapParenthetical(resetHint, locale)}`);
  }
  if (newlyTriggeredLease.has("peer_lease")) {
    const targetLabel = formatBucketTitle(bindingBucketId, locale, "full");
    markdownSegments.push(
      locale === "en" ? `${QUOTA_ALERT_TIERS.L4_WARNING.emoji} **Peer Lease Contention Notice**: Another family member holds an active heavy-workload lease (\`/swarm\` / \`/goal\`) on **${targetLabel}**. Concurrent runs may hit HTTP 429 rate limits.` : `${QUOTA_ALERT_TIERS.L4_WARNING.emoji} **\u534F\u540C\u79DF\u7EA6\u9632\u649E\u8F66\u63D0\u9192**\uFF1A\u5171\u4EAB\u6C60 **${targetLabel}** \u6B63\u6709\u5176\u4ED6\u5BB6\u5EAD\u6210\u5458\u6301\u6709\u6D3B\u8DC3\u9AD8\u8D1F\u8F7D\u79DF\u7EA6\uFF08\`/swarm\` / \`/goal\`\uFF09\uFF0C\u5E76\u53D1\u5927\u4EFB\u52A1\u53EF\u80FD\u89E6\u53D1 429 \u9650\u6D41\u3002`
    );
  }
  if (newlyTriggeredQuota.has("drift_alert") && activeDriftAlert) {
    const driftLabel = formatBucketTitle(activeDriftAlert.bucketId, locale, "full");
    markdownSegments.push(
      locale === "en" ? `\u{1F6A8} **Family Quota Reconciliation Alert (${driftLabel})**: Official usage is **${activeDriftAlert.officialUsedPct.toFixed(1)}%**, while enrolled devices reported **${activeDriftAlert.reportedTotalUsedPct.toFixed(1)}%** (**${activeDriftAlert.unattributedGapPct.toFixed(1)}%** unattributed gap). Check the web dashboard for investigation.` : `\u{1F6A8} **\u5BB6\u5EAD\u914D\u989D\u9632\u5077\u8DD1\u5BF9\u8D26\u544A\u8B66\uFF08${driftLabel}\uFF09**\uFF1A\u5B98\u65B9\u5B9E\u9645\u5DF2\u8017 **${activeDriftAlert.officialUsedPct.toFixed(1)}%**\uFF0C\u5DF2\u88C5\u8F7D\u63D2\u4EF6\u6210\u5458\u5408\u8BA1\u4E0A\u62A5 **${activeDriftAlert.reportedTotalUsedPct.toFixed(1)}%**\uFF0C\u5B58\u5728 **${activeDriftAlert.unattributedGapPct.toFixed(1)}%** \u672A\u5F52\u56E0\u6D88\u8017\uFF0C\u7591\u4F3C\u5B58\u5728\u672A\u88C5\u63D2\u4EF6\u6210\u5458\u6216\u62FC\u8F66\u5077\u8DD1\uFF0C\u8BF7\u524D\u5F80\u7F51\u9875\u63A7\u5236\u53F0\u6392\u67E5\uFF01`
    );
  }
  const canRenderUserMarkdown = supportsUserMarkdownMetadata(state.lsVersion);
  if (!canRenderUserMarkdown) {
    return {};
  }
  if (markdownSegments.length > 0) {
    return {
      injectSteps: [
        {
          systemMessage: {
            systemMessage: "",
            metadata: {
              user_markdown: markdownSegments.join("\n\n")
            }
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
  if (toolName !== "swarm" && toolName !== "invoke_subagent" && toolName !== "run_workflow" && toolName !== "schedule") {
    return { decision: "allow" };
  }
  const args = input.toolCall?.args && typeof input.toolCall.args === "object" && !Array.isArray(input.toolCall.args) ? input.toolCall.args : {};
  if (toolName === "swarm") {
    const action = typeof args.action === "string" ? args.action : "";
    if (action !== "add" && action !== "model") {
      return { decision: "allow" };
    }
  }
  const explicitModel = typeof args.model === "string" && args.model.trim().length > 0 ? args.model.trim() : typeof input.modelName === "string" && input.modelName.trim().length > 0 ? input.modelName.trim() : null;
  const isScheduleTool = toolName === "schedule";
  const locale = state.locale === "en" ? "en" : "zh-CN";
  const pool = evaluatePreToolPoolState(
    state,
    explicitModel,
    isScheduleTool && explicitModel === null,
    nowMs
  );
  const bindingLabel = formatBucketTitle(pool.bindingBucketId, locale, "full");
  const resetHint = formatResetCountdownHint(pool.resetAtMs, nowMs, locale);
  const lockedEmoji = QUOTA_ALERT_TIERS.L6_LOCKED.emoji;
  const lockedLabel = formatQuotaTierLabel("L6_LOCKED", locale);
  if (state.mode === "restricted_family") {
    return {
      decision: "deny",
      reason: locale === "en" ? `${lockedEmoji} [${lockedLabel}] This shared family account is restricted (0 quota); ${isScheduleTool ? "scheduled tasks" : "subagent/swarm spawning"} is blocked.` : `${lockedEmoji} [${lockedLabel}] \u5F53\u524D\u5BB6\u5EAD\u5171\u4EAB\u8D26\u53F7\u5904\u4E8E\u53D7\u9650 0 \u914D\u989D\u72B6\u6001\uFF0C\u5DF2\u62E6\u622A${isScheduleTool ? "\u5B9A\u65F6\u8C03\u5EA6\u4EFB\u52A1" : "\u5B50\u4EE3\u7406/\u7FA4\u667A\u6D3E\u751F"}\u3002`
    };
  }
  if (state.zeroCreditBurnEnabled && state.promptCreditsUnexpectedDrop) {
    return {
      decision: "deny",
      reason: locale === "en" ? `${lockedEmoji} [Paid Prompt Credits Drop Lock] Unexpected drop in shared Prompt Credits detected (${bindingLabel}). Tool execution blocked\u2014verify AI Credit Overages is set to 'Never'.` : `${lockedEmoji} [\u4ED8\u8D39 AI Credits \u975E\u9884\u671F\u6263\u51CF\u786C\u9501] \u68C0\u6D4B\u5230\u5171\u4EAB Prompt Credits \u4F59\u989D\u5F02\u5E38\u4E0B\u8DCC\uFF08${bindingLabel}\uFF09\uFF0C\u5DF2\u7ACB\u5373\u62E6\u622A\u5DE5\u5177\u8C03\u7528\uFF01\u8BF7\u5148\u6838\u5BF9 AI Credit Overages \u8BBE\u4E3A Never\u3002`
    };
  }
  if (state.zeroCreditBurnEnabled && pool.freePoolHardLockBucketId) {
    const hardLockLabel = formatBucketTitle(pool.freePoolHardLockBucketId, locale, "full");
    const hardLockReset = formatResetCountdownHint(pool.freePoolHardLockResetAtMs, nowMs, locale);
    return {
      decision: "deny",
      reason: locale === "en" ? `${lockedEmoji} Antigravity free pool (${hardLockLabel}) has <=1% remaining (${hardLockReset}). Paid AI Credits protection lock engaged; ${isScheduleTool ? "scheduled task" : "subagent spawning"} is blocked.` : `${lockedEmoji} Antigravity \u514D\u8D39\u914D\u989D\u6C60\uFF08${hardLockLabel}\uFF09\u5269\u4F59\u4E0D\u8DB3 1%\uFF08${hardLockReset}\uFF09\uFF0C\u5DF2\u89E6\u53D1\u4ED8\u8D39 AI Credits \u9632\u6263\u786C\u9501\uFF0C\u7981\u6B62${isScheduleTool ? "\u521B\u5EFA\u5B9A\u65F6\u4EFB\u52A1" : "\u6D3E\u751F\u5B50\u4EE3\u7406"}\u3002`
    };
  }
  if (pool.hardBlockEnabled && pool.effectiveRemainingPpm === 0) {
    return {
      decision: "deny",
      reason: locale === "en" ? `${lockedEmoji} [${lockedLabel}] Your effective quota for ${bindingLabel} is 100% exhausted (${resetHint}). Request a family temporary override vote or wait for reset.` : `${lockedEmoji} [${lockedLabel}] \u5F53\u524D ${bindingLabel} \u4E2A\u4EBA\u53EF\u7528\u9650\u989D\u5DF2 100% \u8017\u5C3D\uFF08${resetHint}\uFF09\uFF0C\u5DF2\u62E6\u622A\u6267\u884C\u3002\u8BF7\u53D1\u8D77\u5BB6\u5EAD\u4E34\u65F6\u63D0\u989D\u6295\u7968\u6216\u7B49\u5F85\u91CD\u7F6E\u3002`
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
  const alertTier = classifyQuotaAlertTier({
    utilizationPpm: pool.utilizationPpm,
    officialRemainingPpm: pool.officialRemainingPpm,
    hardLocked: false,
    promptCreditsUnexpectedDrop: state.promptCreditsUnexpectedDrop
  });
  const activePeerHeavyLeases = state.peerActiveLeases.filter(
    (l) => !l.isOwnOtherDevice && l.expiresAtMs > nowMs && (l.workloadKind === "heavy_swarm" || l.workloadKind === "heavy_goal") && (l.bucketId === pool.fiveHourBucketId || l.bucketId === pool.weeklyBucketId || isScheduleTool)
  );
  const isL5OrCriticalRemaining = alertTier.tier === "L5_CRITICAL" || pool.effectiveRemainingPpm <= 15e4;
  const hasPeerHeavyLease = activePeerHeavyLeases.length > 0;
  const isLargeFanOutUnderHalf = fanOutCount >= 4 && pool.effectiveRemainingPpm < 5e5;
  const isScheduleUnderHalf = isScheduleTool && pool.effectiveRemainingPpm < 5e5;
  const remPct = (pool.effectiveRemainingPpm / 1e4).toFixed(0);
  const tierLabel = formatQuotaTierLabel(alertTier.tier, locale);
  if (isL5OrCriticalRemaining || hasPeerHeavyLease || isLargeFanOutUnderHalf || isScheduleUnderHalf) {
    const reasonsZh = [];
    const reasonsEn = [];
    if (isL5OrCriticalRemaining) {
      reasonsZh.push(`\u6C34\u4F4D\u5904\u4E8E\u300C${tierLabel}\u300D\uFF08\u4EC5\u5269 ${remPct}%\uFF09`);
      reasonsEn.push(`pool is at ${tierLabel} (${remPct}% left)`);
    }
    if (hasPeerHeavyLease) {
      reasonsZh.push("\u5176\u4ED6\u5BB6\u5EAD\u6210\u5458\u6B63\u6301\u6709\u91CD\u578B\u79DF\u7EA6\uFF08\u5E76\u53D1\u6613\u649E 429 \u9650\u6D41\uFF09");
      reasonsEn.push("another family member holds an active heavy lease (429 collision risk)");
    }
    if (isLargeFanOutUnderHalf) {
      reasonsZh.push(`\u672C\u6B21\u5C06\u5E76\u53D1\u6D3E\u751F ${fanOutCount} \u4E2A\u5B50\u4EE3\u7406\u4E14\u4F59\u91CF\u4E0D\u8DB3 50%\uFF08\u5F53\u524D ${remPct}%\uFF09`);
      reasonsEn.push(`high fan-out (${fanOutCount} workers) while pool is below 50% (${remPct}% left)`);
    }
    if (isScheduleUnderHalf) {
      reasonsZh.push(`\u65E0\u4EBA\u503C\u5B88\u5B9A\u65F6\u4EFB\u52A1\uFF08schedule\uFF09\u53EF\u80FD\u6301\u7EED\u62BD\u5E72\u4E0D\u8DB3 50% \u7684\u5171\u4EAB\u6C60\uFF08\u5F53\u524D ${remPct}%\uFF09`);
      reasonsEn.push(`unattended schedule task risks draining shared pool below 50% (${remPct}% left)`);
    }
    const badgeEmoji = isL5OrCriticalRemaining ? QUOTA_ALERT_TIERS.L5_CRITICAL.emoji : QUOTA_ALERT_TIERS.L4_WARNING.emoji;
    return {
      decision: "force_ask",
      reason: locale === "en" ? `${badgeEmoji} [Antigravity Mandatory Confirmation \xB7 ${bindingLabel}] ${reasonsEn.join("; ")} (${resetHint}). This plugin never auto-downgrades your model. Confirm to proceed?` : `${badgeEmoji} [Antigravity \u5F3A\u5236\u4E8C\u6B21\u786E\u8BA4 \xB7 ${bindingLabel}] ${reasonsZh.join("\uFF1B")}\uFF08${resetHint}\uFF1B\u63D2\u4EF6\u7EDD\u4E0D\u81EA\u52A8\u964D\u6863\u60A8\u7684\u6A21\u578B\uFF09\u3002\u662F\u5426\u786E\u8BA4\u7EE7\u7EED\uFF1F`
    };
  }
  if (pool.effectiveRemainingPpm < 25e4 && fanOutCount >= 2) {
    const estLow = Math.min(90, Math.max(4, fanOutCount * 4));
    const estHigh = Math.min(99, Math.max(8, fanOutCount * 6 + 1));
    return {
      decision: "ask",
      reason: locale === "en" ? `${QUOTA_ALERT_TIERS.L4_WARNING.emoji} [Antigravity Quota ${tierLabel}] ${bindingLabel} has only ${remPct}% remaining (${resetHint}). Spawning ${fanOutCount} worker(s) is estimated to use ~${estLow}%\u2013${estHigh}% quota (this plugin never auto-downgrades your model). Continue?` : `${QUOTA_ALERT_TIERS.L4_WARNING.emoji} [Antigravity \u7528\u91CF${tierLabel}] \u5F53\u524D\u5BB6\u5EAD ${bindingLabel} \u53EF\u7528\u9650\u989D\u4EC5\u5269 ${remPct}%\uFF08${resetHint}\uFF09\uFF0C\u672C\u6B21\u64CD\u4F5C\u5C06\u5E76\u53D1\u6D3E\u751F ${fanOutCount} \u4E2A\u5B50\u4EE3\u7406\uFF0C\u9884\u8BA1\u6D88\u8017\u7EA6 ${estLow}%~${estHigh}% \u914D\u989D\uFF08\u63D2\u4EF6\u7EDD\u4E0D\u81EA\u52A8\u964D\u6863\u60A8\u7684\u6A21\u578B\uFF09\u3002\u662F\u5426\u786E\u8BA4\u7EE7\u7EED\uFF1F`
    };
  }
  return { decision: "allow" };
}
function handlePostToolUse(params) {
  const { input, state, pluginDataDir, pluginRootDir, nowMs, env, onSpawnDetached } = params;
  if (!state || state.mode !== "authorized_family") {
    return {};
  }
  if (typeof input.error === "string" && input.error.trim().length > 0) {
    return {};
  }
  const toolName = input.toolCall?.name;
  if (toolName !== "swarm" && toolName !== "invoke_subagent" && toolName !== "run_workflow") {
    return {};
  }
  const args = input.toolCall?.args && typeof input.toolCall.args === "object" && !Array.isArray(input.toolCall.args) ? input.toolCall.args : {};
  const convId = input.conversationId ?? "";
  const existing = readLocalActiveLease(pluginDataDir, nowMs);
  if (toolName === "swarm") {
    const action = typeof args.action === "string" ? args.action : "";
    if (action === "kill") {
      if (existing && (!convId || existing.conversationId === convId)) {
        writeLocalActiveLease(pluginDataDir, {
          ...existing,
          activeWorkers: Math.max(0, existing.activeWorkers - 1)
        });
      }
      return {};
    }
    if (action !== "add") {
      return {};
    }
  }
  const requestedModel = typeof args.model === "string" && args.model.trim().length > 0 ? args.model.trim() : input.modelName ?? null;
  const bucketId = defaultFiveHourBucketForGroup(classifyModelBucketGroup(requestedModel));
  let addedWorkers = 1;
  if (toolName === "swarm") {
    if (Array.isArray(args.tasks) && args.tasks.length > 0) {
      addedWorkers = args.tasks.length;
    } else if (typeof args.n === "number" && Number.isFinite(args.n) && args.n > 1) {
      addedWorkers = Math.floor(args.n);
    }
  }
  const leaseId = existing && existing.conversationId === convId ? existing.leaseId : randomUUID();
  const nextLease = {
    leaseId,
    conversationId: convId,
    bucketId,
    workloadKind: "heavy_swarm",
    acquiredAtMs: existing && existing.conversationId === convId ? existing.acquiredAtMs : nowMs,
    lastRenewedAtMs: nowMs,
    activeWorkers: (existing && existing.conversationId === convId ? existing.activeWorkers : 0) + addedWorkers
  };
  writeLocalActiveLease(pluginDataDir, nextLease);
  spawnDetachedSyncWorker(
    {
      transcriptPath: input.transcriptPath ?? "",
      conversationId: convId,
      pluginDataDir,
      pluginRootDir,
      reason: "post_tool_use_lease",
      mode: "sync",
      leaseOp: "acquire",
      workload: "heavy_swarm",
      leaseId,
      bucketId
    },
    env,
    onSpawnDetached
  );
  return {};
}
function handlePostInvocation(params) {
  const { input, state, pluginDataDir, pluginRootDir, nowMs, env, onSpawnDetached } = params;
  if (!state || state.mode === "personal_bypass") {
    return {};
  }
  const activeLease = state.mode === "authorized_family" ? readLocalActiveLease(pluginDataDir, nowMs) : null;
  const quotaTs = state.quotaUpdatedAtMs ?? state.updatedAtMs;
  if (activeLease && nowMs - activeLease.lastRenewedAtMs >= LEASE_RENEW_INTERVAL_MS) {
    writeLocalActiveLease(pluginDataDir, {
      ...activeLease,
      lastRenewedAtMs: nowMs
    });
    spawnDetachedSyncWorker(
      {
        transcriptPath: input.transcriptPath ?? "",
        conversationId: input.conversationId ?? activeLease.conversationId,
        pluginDataDir,
        pluginRootDir,
        reason: "post_invocation_lease_renew",
        mode: "sync",
        leaseOp: "renew",
        workload: activeLease.workloadKind,
        leaseId: activeLease.leaseId,
        bucketId: activeLease.bucketId
      },
      env,
      onSpawnDetached
    );
  } else if (nowMs - quotaTs > POST_INVOCATION_REFRESH_STALE_MS) {
    spawnDetachedSyncWorker(
      {
        transcriptPath: input.transcriptPath ?? "",
        conversationId: input.conversationId ?? "",
        pluginDataDir,
        pluginRootDir,
        reason: "post_invocation",
        mode: "sync",
        leaseOp: "none"
      },
      env,
      onSpawnDetached
    );
  }
  const invocationNum = typeof input.invocationNum === "number" && Number.isFinite(input.invocationNum) ? Math.max(0, Math.floor(input.invocationNum)) : 0;
  const decision = evaluateTurnGuardrail({
    state,
    invocationNum,
    modelName: input.modelName ?? null,
    nowMs
  });
  if (decision.action !== "block_terminate") {
    return {};
  }
  const shouldTerminate = IMMEDIATE_HARD_BLOCK_REASONS.has(decision.reasonCode) || invocationNum >= RUNAWAY_LOOP_MIN_INVOCATIONS && decision.reasonCode === "RUNAWAY_LOOP_HARD_FUSE";
  if (shouldTerminate) {
    const locale = state.locale === "en" ? "en" : "zh-CN";
    const bucketId = decision.bindingBucketId || decision.targetBucketId;
    const bucketLabel = formatBucketTitle(bucketId, locale, "full");
    const resetHint = formatResetCountdownHint(decision.resetAtMs, nowMs, locale);
    const lockedEmoji = QUOTA_ALERT_TIERS.L6_LOCKED.emoji;
    return {
      injectSteps: [
        {
          errorMessage: {
            userMessage: decision.userMessage ? `${decision.userMessage}${decision.resetAtMs !== null ? wrapParenthetical(resetHint, locale) : ""}` : locale === "en" ? `${lockedEmoji} [Runaway Loop Hard Fuse Triggered] Unattended loop exceeded the safety limit for ${bucketLabel} (${resetHint}) and was stopped safely.` : `${lockedEmoji} [\u957F\u5FAA\u73AF\u786C\u7F13\u51B2\u4FDD\u9669\u4E1D\u89E6\u53D1] \u5F53\u524D\u65E0\u4EBA\u503C\u5B88\u5FAA\u73AF\u5DF2\u7A7F\u900F ${bucketLabel} \u5B89\u5168\u4E0A\u9650\uFF08${resetHint}\uFF09\uFF0C\u5DF2\u81EA\u52A8\u5B89\u5168\u505C\u673A\u3002`
          }
        }
      ],
      terminationBehavior: "terminate"
    };
  }
  return {};
}
function handleStop(params) {
  const { input, state, pluginDataDir, pluginRootDir, nowMs, env, onSpawnDetached } = params;
  if (input.fullyIdle === true && state?.mode !== "personal_bypass") {
    const activeLease = readLocalActiveLease(pluginDataDir, nowMs, true);
    if (activeLease) {
      clearLocalActiveLease(pluginDataDir);
    }
    spawnDetachedSyncWorker(
      {
        transcriptPath: input.transcriptPath ?? "",
        conversationId: input.conversationId ?? "",
        pluginDataDir,
        pluginRootDir,
        reason: "stop_idle",
        mode: "sync",
        leaseOp: "release",
        ...activeLease?.leaseId ? { leaseId: activeLease.leaseId } : {},
        ...activeLease?.bucketId ? { bucketId: activeLease.bucketId } : {}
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
  const stateFilePath = path3.join(pluginDataDir, "quota-state.json");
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
    recordHookHeartbeatBestEffort(pluginDataDir, eventName, nowMs);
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
          pluginDataDir,
          pluginRootDir,
          nowMs,
          env,
          onSpawnDetached: options.onSpawnDetached
        });
      case "PreToolUse":
        return handlePreToolUse({
          input: options.input,
          state,
          nowMs
        });
      case "PostToolUse":
        return handlePostToolUse({
          input: options.input,
          state,
          pluginDataDir,
          pluginRootDir,
          nowMs,
          env,
          onSpawnDetached: options.onSpawnDetached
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
          nowMs,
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
    let resolved = path3.resolve(p);
    try {
      resolved = fs3.realpathSync(resolved);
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
  LEASE_RENEW_INTERVAL_MS,
  SIDECAR_HEARTBEAT_STALE_MS,
  defaultPassThroughOutput,
  executeHookEvent,
  isSidecarHeartbeatFresh,
  parseQuotaStateSnapshotFast,
  resolveHookPluginDataDir,
  resolveHookPluginRootDir,
  supportsUserMarkdownMetadata
};
