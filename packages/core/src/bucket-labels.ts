import type { UiLocale } from "./schemas.ts";

export type BucketGroupKind = "gemini" | "3p" | "argon" | "other";
export type BucketWindowKind = "5h" | "weekly" | "other";

export interface BucketDisplayMeta {
  readonly bucketId: string;
  readonly group: BucketGroupKind;
  readonly windowKind: BucketWindowKind;
  readonly titleZh: string;
  readonly titleEn: string;
  readonly shortZh: string;
  readonly shortEn: string;
  readonly windowZh: string;
  readonly windowEn: string;
  readonly modelsZh: string;
  readonly modelsEn: string;
}

export interface DualResetTimeDisplay {
  readonly countdown: string;
  readonly exact: string;
  readonly combined: string;
  readonly elapsed: boolean;
  readonly untouched: boolean;
}

const KNOWN_BUCKETS: Readonly<Record<string, BucketDisplayMeta>> = {
  "gemini-5h": {
    bucketId: "gemini-5h",
    group: "gemini",
    windowKind: "5h",
    titleZh: "Gemini 模型 · 5小时限额",
    titleEn: "Gemini · 5-Hour Limit",
    shortZh: "Gemini 5小时",
    shortEn: "Gemini 5h",
    windowZh: "5小时限额",
    windowEn: "5-Hour Limit",
    modelsZh: "Gemini 4 Neon、Gemini Pro、Flash 等 Google 模型",
    modelsEn: "Gemini 4 Neon, Gemini Pro, Flash & Google models",
  },
  "gemini-weekly": {
    bucketId: "gemini-weekly",
    group: "gemini",
    windowKind: "weekly",
    titleZh: "Gemini 模型 · 周限额（7天滚动）",
    titleEn: "Gemini · Weekly Limit (7d Rolling)",
    shortZh: "Gemini 周限额",
    shortEn: "Gemini Weekly",
    windowZh: "周限额（7天滚动）",
    windowEn: "Weekly Limit (7d Rolling)",
    modelsZh: "Gemini 4 Neon、Gemini Pro、Flash 等 Google 模型",
    modelsEn: "Gemini 4 Neon, Gemini Pro, Flash & Google models",
  },
  "3p-5h": {
    bucketId: "3p-5h",
    group: "3p",
    windowKind: "5h",
    titleZh: "Claude / GPT 第三方模型 · 5小时限额",
    titleEn: "Claude / GPT · 5-Hour Limit",
    shortZh: "Claude/GPT 5小时",
    shortEn: "Claude/GPT 5h",
    windowZh: "5小时限额",
    windowEn: "5-Hour Limit",
    modelsZh: "Claude Opus / Sonnet、GPT 等第三方模型",
    modelsEn: "Claude Opus / Sonnet, GPT & third-party models",
  },
  "3p-weekly": {
    bucketId: "3p-weekly",
    group: "3p",
    windowKind: "weekly",
    titleZh: "Claude / GPT 第三方模型 · 周限额（7天滚动）",
    titleEn: "Claude / GPT · Weekly Limit (7d Rolling)",
    shortZh: "Claude/GPT 周限额",
    shortEn: "Claude/GPT Weekly",
    windowZh: "周限额（7天滚动）",
    windowEn: "Weekly Limit (7d Rolling)",
    modelsZh: "Claude Opus / Sonnet、GPT 等第三方模型",
    modelsEn: "Claude Opus / Sonnet, GPT & third-party models",
  },
  "argon-5h": {
    bucketId: "argon-5h",
    group: "argon",
    windowKind: "5h",
    titleZh: "前沿实验模型 · 5小时限额",
    titleEn: "Frontier Experimental · 5-Hour Limit",
    shortZh: "实验模型 5小时",
    shortEn: "Experimental 5h",
    windowZh: "5小时限额",
    windowEn: "5-Hour Limit",
    modelsZh: "Gemini 4 Argon 等前沿实验模型",
    modelsEn: "Gemini 4 Argon & frontier experimental models",
  },
  "argon-weekly": {
    bucketId: "argon-weekly",
    group: "argon",
    windowKind: "weekly",
    titleZh: "前沿实验模型 · 周限额（7天滚动）",
    titleEn: "Frontier Experimental · Weekly Limit (7d Rolling)",
    shortZh: "实验模型 周限额",
    shortEn: "Experimental Weekly",
    windowZh: "周限额（7天滚动）",
    windowEn: "Weekly Limit (7d Rolling)",
    modelsZh: "Gemini 4 Argon 等前沿实验模型",
    modelsEn: "Gemini 4 Argon & frontier experimental models",
  },
};

export const UNIFIED_ARGON_BUCKET_LABELS = Object.freeze({
  zh: {
    groupName: "前沿实验模型",
    shortGroup: "实验模型",
    fiveHourTitle: "前沿实验模型 · 5小时限额",
    weeklyTitle: "前沿实验模型 · 周限额（7天滚动）",
    models: "Gemini 4 Argon 等前沿实验模型",
  },
  en: {
    groupName: "Frontier Experimental",
    shortGroup: "Experimental",
    fiveHourTitle: "Frontier Experimental · 5-Hour Limit",
    weeklyTitle: "Frontier Experimental · Weekly Limit (7d Rolling)",
    models: "Gemini 4 Argon & frontier experimental models",
  },
});

const WINDOW_LABELS: Readonly<
  Record<
    BucketWindowKind,
    { fullZh: string; fullEn: string; shortZh: string; shortEn: string }
  >
> = {
  "5h": {
    fullZh: "5小时限额",
    fullEn: "5-Hour Limit",
    shortZh: "5小时",
    shortEn: "5h",
  },
  weekly: {
    fullZh: "周限额（7天滚动）",
    fullEn: "Weekly Limit (7d Rolling)",
    shortZh: "周限额",
    shortEn: "Weekly",
  },
  other: {
    fullZh: "配额限额",
    fullEn: "Quota Limit",
    shortZh: "限额",
    shortEn: "Limit",
  },
};

const UPPERCASE_TOKENS = new Set(["gpt", "ai", "oss", "llm", "api"]);
const EN_MONTH_SHORT = [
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
  "Dec",
] as const;

const DAY_MS = 86_400_000;

function formatSlugTokens(slug: string): string {
  return slug
    .split(/[._-]+/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0 && part !== "3p")
    .map((part) => {
      const lower = part.toLowerCase();
      if (UPPERCASE_TOKENS.has(lower)) {
        return lower.toUpperCase();
      }
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(" ");
}

function detectBucketGroup(normalized: string): BucketGroupKind {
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

function detectWindowKind(normalized: string): BucketWindowKind {
  if (/(?:^|[._-])(?:5h|5hr|5-hour|hourly)(?:$|[._-])/.test(normalized)) {
    return "5h";
  }
  if (/(?:^|[._-])(?:weekly|week|7d)(?:$|[._-])/.test(normalized)) {
    return "weekly";
  }
  return "other";
}

/**
 * Returns `true` for Flow credit buckets, which are strictly excluded from Antigravity model quota surfaces.
 */
export function isFlowBucket(bucketId: string): boolean {
  if (typeof bucketId !== "string") {
    return false;
  }
  return bucketId.trim().toLowerCase().includes("flow");
}

/**
 * Returns clear bilingual display metadata for known and dynamically discovered Antigravity quota buckets,
 * stripping cryptic internal prefixes (such as `3p-`) on unknown dynamic pools.
 */
export function describeBucket(bucketId: string): BucketDisplayMeta {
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
    "",
  );
  const readableBase = formatSlugTokens(withoutWindow);

  if (group === "gemini") {
    const labelEn = readableBase
      ? /^gemini\b/i.test(readableBase)
        ? readableBase
        : `Gemini ${readableBase}`
      : "Gemini";
    return {
      bucketId: normalized,
      group,
      windowKind,
      titleZh: `${labelEn} 模型 · ${win.fullZh}`,
      titleEn: `${labelEn} · ${win.fullEn}`,
      shortZh: `${labelEn} ${win.shortZh}`,
      shortEn: `${labelEn} ${win.shortEn}`,
      windowZh: win.fullZh,
      windowEn: win.fullEn,
      modelsZh: "Gemini 4 Neon、Gemini Pro、Flash 等 Google 模型",
      modelsEn: "Gemini 4 Neon, Gemini Pro, Flash & Google models",
    };
  }

  if (group === "3p") {
    const labelZh = readableBase
      ? `${readableBase} 第三方模型`
      : "Claude / GPT 第三方模型";
    const shortBaseZh = readableBase || "Claude/GPT";
    const labelEn = readableBase || "Claude / GPT";
    const shortBaseEn = readableBase || "Claude/GPT";
    return {
      bucketId: normalized,
      group,
      windowKind,
      titleZh: `${labelZh} · ${win.fullZh}`,
      titleEn: `${labelEn} · ${win.fullEn}`,
      shortZh: `${shortBaseZh} ${win.shortZh}`,
      shortEn: `${shortBaseEn} ${win.shortEn}`,
      windowZh: win.fullZh,
      windowEn: win.fullEn,
      modelsZh: "Claude Opus / Sonnet、GPT 等第三方模型",
      modelsEn: "Claude Opus / Sonnet, GPT & third-party models",
    };
  }

  if (group === "argon") {
    const suffix = readableBase.replace(/^argon\s*/i, "").trim();
    const labelZh = suffix ? `前沿实验模型 (${suffix})` : "前沿实验模型";
    const labelEn = suffix
      ? `Frontier Experimental (${suffix})`
      : "Frontier Experimental";
    return {
      bucketId: normalized,
      group,
      windowKind,
      titleZh: `${labelZh} · ${win.fullZh}`,
      titleEn: `${labelEn} · ${win.fullEn}`,
      shortZh: `实验模型 ${win.shortZh}`,
      shortEn: `Experimental ${win.shortEn}`,
      windowZh: win.fullZh,
      windowEn: win.fullEn,
      modelsZh: "Argon 等前沿实验模型",
      modelsEn: "Argon & frontier experimental models",
    };
  }

  const genericZh = readableBase ? `${readableBase} 模型` : "模型配额池";
  const genericShortZh = readableBase || "模型池";
  const genericEn = readableBase || "Model Pool";
  return {
    bucketId: normalized,
    group: "other",
    windowKind,
    titleZh: `${genericZh} · ${win.fullZh}`,
    titleEn: `${genericEn} · ${win.fullEn}`,
    shortZh: `${genericShortZh} ${win.shortZh}`,
    shortEn: `${genericEn} ${win.shortEn}`,
    windowZh: win.fullZh,
    windowEn: win.fullEn,
    modelsZh: readableBase ? `${readableBase} 系列模型` : "Antigravity 动态配额池模型",
    modelsEn: readableBase ? `${readableBase} models` : "Antigravity dynamic quota pool models",
  };
}

/**
 * Formats a human-readable bilingual title for a quota bucket ID.
 */
export function formatBucketTitle(
  bucketId: string,
  locale: UiLocale,
  variant: "full" | "short" = "full",
): string {
  const meta = describeBucket(bucketId);
  if (locale === "en") {
    return variant === "short" ? meta.shortEn : meta.titleEn;
  }
  return variant === "short" ? meta.shortZh : meta.titleZh;
}

interface CalendarParts {
  readonly year: number;
  readonly month: number;
  readonly day: number;
  readonly hour: number;
  readonly minute: number;
}

function getCalendarParts(epochMs: number, timeZone?: string): CalendarParts | null {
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
        hourCycle: "h23",
      }).formatToParts(date);
      const map = new Map<string, number>();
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
      if (
        year !== undefined &&
        month !== undefined &&
        day !== undefined &&
        rawHour !== undefined &&
        minute !== undefined
      ) {
        return { year, month, day, hour: rawHour === 24 ? 0 : rawHour, minute };
      }
    } catch {
      // Fall back to runtime local timezone if an invalid IANA zone is provided
    }
  }
  return {
    year: date.getFullYear(),
    month: date.getMonth() + 1,
    day: date.getDate(),
    hour: date.getHours(),
    minute: date.getMinutes(),
  };
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

/**
 * Formats an absolute reset clock timestamp relative to `nowMs`:
 * - `zh-CN`: `"今日 23:45"`, `"次日 02:35"`, `"12月13日 12:00"`
 * - `en`: `"Today 23:45"`, `"Tomorrow 02:35"`, `"Dec 13 12:00"`
 * Returns `""` when `resetAtMs` is `null` (untouched window).
 */
export function formatExactResetTime(
  resetAtMs: number | null,
  nowMs: number,
  locale: UiLocale,
  timeZone?: string,
): string {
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

  if (dayDiff === 0) return `今日 ${clock}`;
  if (dayDiff === 1) return `次日 ${clock}`;
  return `${target.month}月${target.day}日 ${clock}`;
}

/**
 * Formats both relative countdown and exact wall-clock reset timestamp together,
 * covering untouched (`null`), elapsed (`<= 0`), `<60m`, `<24h`, and `>=24h` windows.
 */
export function formatDualResetTime(
  resetAtMs: number | null,
  nowMs: number,
  locale: UiLocale,
  timeZone?: string,
): DualResetTimeDisplay {
  const isEn = locale === "en";
  if (resetAtMs === null || !Number.isFinite(resetAtMs)) {
    const label = isEn ? "Untouched (full)" : "满额未使用";
    return {
      countdown: label,
      exact: "",
      combined: label,
      elapsed: false,
      untouched: true,
    };
  }

  const exact = formatExactResetTime(resetAtMs, nowMs, locale, timeZone);
  const diffMs = resetAtMs - nowMs;

  if (!Number.isFinite(diffMs) || diffMs <= 0) {
    const countdown = isEn ? "Reset due" : "已到重置点";
    return {
      countdown,
      exact,
      combined: exact ? (isEn ? `${countdown} (${exact})` : `${countdown}（${exact}）`) : countdown,
      elapsed: true,
      untouched: false,
    };
  }

  const totalMin = Math.max(1, Math.ceil(diffMs / 60_000));
  let countdown: string;

  if (totalMin < 60) {
    countdown = isEn ? `Resets in ${totalMin}m` : `${totalMin}分钟后重置`;
  } else if (totalMin < 24 * 60) {
    const hours = Math.floor(totalMin / 60);
    const mins = totalMin % 60;
    if (isEn) {
      countdown = mins > 0 ? `Resets in ${hours}h ${mins}m` : `Resets in ${hours}h`;
    } else {
      countdown = mins > 0 ? `${hours}小时 ${mins}分后重置` : `${hours}小时后重置`;
    }
  } else {
    const days = Math.floor(totalMin / (24 * 60));
    const hours = Math.floor((totalMin % (24 * 60)) / 60);
    if (isEn) {
      countdown = hours > 0 ? `Resets in ${days}d ${hours}h` : `Resets in ${days}d`;
    } else {
      countdown = hours > 0 ? `${days}天 ${hours}小时后重置` : `${days}天后重置`;
    }
  }

  const combined = exact
    ? isEn
      ? `${countdown} (${exact})`
      : `${countdown}（${exact}）`
    : countdown;

  return {
    countdown,
    exact,
    combined,
    elapsed: false,
    untouched: false,
  };
}
