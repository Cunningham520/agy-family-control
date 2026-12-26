/**
 * Strictly LOCAL-ONLY Session Context Window & Throughput Telemetry Collector.
 *
 * PRIVACY INVARIANT (HARD BOUNDARY):
 *   - All data computed here stays 100% on the local Windows machine in
 *     `${PLUGIN_DATA}/local-session-telemetry.json`.
 *   - NEVER transmitted to Cloudflare, NEVER logged to `outbound-audit.jsonl`,
 *     and physically blocked by `FORBIDDEN_KEY_CATEGORY_MAP` in `schemas.ts`.
 *
 * Uses lock-free `openReadOnlyDatabase` (`immutable=1` / `%TEMP%` WAL snapshot)
 * so Antigravity's live Go `language_server` SQLite writes are never blocked.
 */

import fs from "node:fs";
import { createHash } from "node:crypto";
import os from "node:os";
import path from "node:path";
import { priceTokenUsage } from "./pricing-catalog.ts";
import { decodeFullGenerationMetrics, decodeStepDirectUsageMetadata, decodeToolExecutionMs } from "./protobuf-lite.ts";
import {
  openReadOnlyDatabase,
  readConversationSummariesIndex,
  type SqliteScanBatchBudget,
} from "./sqlite-calibrator.ts";
import { discoverAntigravityUsageRoots } from "./transcript-scanner.ts";
import { atomicWriteFileSync } from "./win32-fs-safe.ts";

export interface LocalContextCategoryDisplay {
  readonly key: string;
  readonly labelZh: string;
  readonly labelEn: string;
  readonly colorHex: string;
  readonly tokens: number;
  readonly pct: number;
}

export interface LocalThroughputPoint {
  readonly index: number;
  readonly tps: number;
  readonly cacheHitPct: number;
  readonly outputTokens: number;
  readonly ttftMs: number | null;
  readonly streaming: boolean;
  readonly streamingMs?: number;
}

export const MAX_TELEMETRY_CONVERSATIONS = 12;

export interface LocalSessionTelemetrySnapshot {
  readonly localOnly: true;
  readonly updatedAtMs: number;
  readonly conversationId: string | null;
  readonly actualModel: string;
  readonly turnsCount: number;
  readonly stepsCount: number;
  readonly generationCount?: number;
  readonly cumulativeTokens: number;
  readonly apiReferenceCostUsd: number;
  readonly avgSpeedTps: number | null;
  readonly peakSpeedTps: number | null;
  readonly latestSpeedTps: number | null;
  readonly cacheHitPct: number;
  readonly modelTimeMs: number;
  readonly toolTimeMs: number | null;
  readonly toolCount?: number;
  readonly timedToolCount?: number;
  readonly recentAvgSpeedTps?: number | null;
  readonly peakStreamMs?: number | null;
  readonly checkpointTokens?: number;
  readonly costMicroUsd?: number;
  readonly cacheReadTokens?: number;
  readonly promptTokens?: number;
  readonly outputTokens?: number;
  readonly incomplete?: boolean;
  readonly agentStats?: {
    readonly linked: number;
    readonly missing: number;
    readonly available: boolean;
    readonly agents: readonly AgentTelemetry[];
  };
  readonly firstTokenLatencyMs: number | null;
  readonly latestOutputTokens: number | null;
  readonly latestTtftMs: number | null;
  readonly recentSeries: readonly LocalThroughputPoint[];
  readonly contextWindow: {
    readonly usedTokens: number;
    readonly maxTokens: number;
    readonly usedPct: number;
    readonly remainingTokens: number;
    readonly remainingPct: number;
    readonly categories: readonly LocalContextCategoryDisplay[];
    readonly cacheReuseTokens: number;
    readonly cacheReusePct: number;
    readonly newInputTokens: number;
    readonly newInputPct: number;
  } | null;
  /** Per-conversation snapshots for up to the 12 most recently modified active conversations, keyed by conversation UUID. */
  readonly byConversation?: Readonly<
    Record<string, Omit<LocalSessionTelemetrySnapshot, "byConversation">>
  >;
}

export type LocalConversationTelemetrySnapshot = Omit<
  LocalSessionTelemetrySnapshot,
  "byConversation"
>;
export type LocalSessionTelemetry = LocalSessionTelemetrySnapshot;
type AgentTelemetry = Omit<LocalConversationTelemetrySnapshot, "agentStats" | "contextWindow" | "conversationId"> & {readonly scopeKey: string};

const CATEGORY_MAP: ReadonlyArray<{
  match: RegExp;
  key: string;
  labelZh: string;
  labelEn: string;
  colorHex: string;
}> = [
  { match: /message|chat|history|user|turn/i, key: "messages", labelZh: "消息", labelEn: "Messages", colorHex: "#2563EB" },
  { match: /system\s*prompt|instruction|preamble/i, key: "system_prompt", labelZh: "系统提示", labelEn: "System Prompt", colorHex: "#EA580C" },
  { match: /system\s*tool|builtin.*tool|tool\s*decl/i, key: "system_tools", labelZh: "系统工具", labelEn: "System Tools", colorHex: "#10B981" },
  { match: /skill/i, key: "skills", labelZh: "技能", labelEn: "Skills", colorHex: "#78716C" },
  { match: /rule|agents\.md|gemini\.md/i, key: "rules", labelZh: "规则", labelEn: "Rules", colorHex: "#64748B" },
  { match: /subagent|agent|swarm/i, key: "subagents", labelZh: "子智能体", labelEn: "Subagents", colorHex: "#3B82F6" },
  { match: /plugin/i, key: "plugins", labelZh: "插件", labelEn: "Plugins", colorHex: "#8B5CF6" },
  { match: /mcp/i, key: "mcp_tools", labelZh: "MCP 工具", labelEn: "MCP Tools", colorHex: "#6B7280" },
];

const FALLBACK_COLORS = [
  "#2563EB",
  "#EA580C",
  "#10B981",
  "#78716C",
  "#64748B",
  "#3B82F6",
  "#8B5CF6",
  "#06B6D4",
];

function localizeCategory(rawLabel: string, idx: number): {
  key: string;
  labelZh: string;
  labelEn: string;
  colorHex: string;
} {
  for (const entry of CATEGORY_MAP) {
    if (entry.match.test(rawLabel)) {
      return entry;
    }
  }
  const clean = rawLabel.trim() || `Category ${idx + 1}`;
  return {
    key: `cat_${idx}`,
    labelZh: clean,
    labelEn: clean,
    colorHex: FALLBACK_COLORS[idx % FALLBACK_COLORS.length]!,
  };
}

function toUint8Array(val: unknown): Uint8Array | null {
  if (val instanceof Uint8Array) return val;
  if (Buffer.isBuffer(val)) return new Uint8Array(val);
  return null;
}

function listRecentConversationDbs(
  conversationsDir: string,
): Array<{ conversationId: string; dbPath: string; mtimeMs: number }> {
  if (!fs.existsSync(conversationsDir)) {
    return [];
  }
  const candidates: Array<{ conversationId: string; dbPath: string; mtimeMs: number }> = [];
  try {
    for (const ent of fs.readdirSync(conversationsDir, { withFileTypes: true })) {
      if (!ent.isFile() || !ent.name.endsWith(".db")) continue;
      const conversationId = ent.name.slice(0, -3);
      if (!conversationId) continue;
      const fullPath = path.join(conversationsDir, ent.name);
      let mtimeMs = 0;
      try {
        const st = fs.statSync(fullPath);
        mtimeMs = st.mtimeMs;
        const walPath = `${fullPath}-wal`;
        if (fs.existsSync(walPath)) {
          const wst = fs.statSync(walPath);
          if (wst.mtimeMs > mtimeMs) mtimeMs = wst.mtimeMs;
        }
      } catch {
        continue;
      }
      candidates.push({ conversationId, dbPath: fullPath, mtimeMs });
    }
  } catch {
    return [];
  }

  return candidates;
}

function collectSingleConversationTelemetry(
  target: { conversationId: string; dbPath: string },
  nowMs: number,
  batchBudget?: SqliteScanBatchBudget,
): LocalConversationTelemetrySnapshot | null {
  try {
    return openReadOnlyDatabase(
      target.dbPath,
      (db) => {
      const tables = new Set(
        (
          db
            .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
            .all() as Array<{ name?: string }>
        ).map((r) => String(r.name ?? "")),
      );

      let turnsCount = 0;
      let stepsCount = 0;
      let toolCount = 0, timedToolCount = 0, toolMs = 0;
      const checkpoints: NonNullable<ReturnType<typeof decodeStepDirectUsageMetadata>>[] = [];
      if (tables.has("steps")) {
        const columns = db.prepare("PRAGMA table_info(steps)").all() as Array<{ name: string }>;
        const meta = columns.some(c => c.name === "metadata")
          ? "CASE WHEN step_type IN (23,132) THEN metadata END" : "NULL";
        const stepRows = db.prepare(`SELECT step_type, ${meta} AS meta FROM steps`).iterate();
        let legacyTurns = 0;
        for (const row of stepRows) {
          stepsCount++;
          if (row.step_type === 14) turnsCount++; // desktop USER_INPUT
          if (row.step_type === 1) legacyTurns++;
          if (row.step_type !== 132 && row.step_type !== 23) continue;
          const bytes = toUint8Array(row.meta);
          if (row.step_type === 23) {
            const usage = bytes && decodeStepDirectUsageMetadata(bytes);
            if (usage) checkpoints.push(usage);
          } else {
            toolCount++;
            const duration = bytes && decodeToolExecutionMs(bytes);
            if (duration !== null) { timedToolCount++; toolMs += duration; }
          }
        }
        if (!turnsCount) turnsCount = legacyTurns;
      }

      const genRows = tables.has("gen_metadata") ? db
        .prepare("SELECT idx, data FROM gen_metadata ORDER BY idx ASC")
        .all() as Array<{ idx?: number; data?: unknown }> : [];
      // A turn can run tools long before the first generation is persisted.
      if (!genRows.length && !stepsCount) return null;

      let actualModel = "unknown";
      let cumulativeTokens = 0;
      let totalCostMicroUsd = 0;
      let totalInputAll = 0;
      let totalCacheReadAll = 0;
      let modelTimeMs = 0;
      let streamOutSum = 0;
      let streamDurSum = 0;
      let peakSpeedTps = 0;
      let peakStreamMs: number | null = null;
      let checkpointTokens = 0, outputTokens = 0;
      let incomplete = false;
      const usageKey = (m: {inputTokens:number; cacheReadTokens:number; outputTokens:number}) =>
        `${m.inputTokens}/${m.cacheReadTokens}/${m.outputTokens}`;
      const generationUsage = new Set<string>();
      let latestSpeedTps: number | null = null;
      let latestOutputTokens: number | null = null;
      let latestTtftMs: number | null = null;
      let firstTokenLatencyMs: number | null = null;

      let latestContext: NonNullable<ReturnType<typeof decodeFullGenerationMetrics>>["context"] =
        null;
      let latestInputTokens = 0;
      let latestCacheReadTokens = 0;
      const seriesAll: LocalThroughputPoint[] = [];

      for (let i = 0; i < genRows.length; i++) {
        const bytes = toUint8Array(genRows[i]?.data);
        const m = bytes && decodeFullGenerationMetrics(bytes);
        if (!m) {
          incomplete = true;
          if (i === genRows.length - 1) {
            latestContext = null;
            latestTtftMs = latestSpeedTps = null;
            latestOutputTokens = null;
            actualModel = "unknown";
          }
          continue;
        }
        generationUsage.add(usageKey(m));
        actualModel = m.responseModel || m.modelName || "unknown";

        const inTok = m.inputTokens;
        const crTok = m.cacheReadTokens;
        const outTok = m.outputTokens;
        const stepTotal = inTok + crTok + outTok;
        cumulativeTokens += stepTotal;
        totalInputAll += inTok + crTok;
        totalCacheReadAll += crTok;

        latestInputTokens = inTok;
        latestCacheReadTokens = crTok;
        outputTokens += outTok;
        latestContext = m.context;

        const priced = priceTokenUsage({
          model: actualModel,
          usage: {
            inputTokens: inTok,
            outputTokens: outTok,
            cacheReadTokens: crTok,
            thinkingTokens: m.thinkingTokens,
            thinkingAlreadyInOutput: true,
          },
          occurredAtMs: nowMs,
        });
        totalCostMicroUsd += priced.costMicroUsd;

        const ttft = m.ttftMs;
        const streamMs = m.streamingMs;
        if (i === 0) firstTokenLatencyMs = ttft;
        latestTtftMs = ttft;
        const durMs = (ttft ?? 0) + (streamMs ?? 0);
        if (durMs > 0) {
          modelTimeMs += durMs;
        }

        // Stream duration excludes the pre-response reasoning phase. Billing
        // counts the full output once, but throughput counts response tokens.
        const effectiveOut = m.responseTokens > 0 && m.responseTokens <= outTok
          ? m.responseTokens : Math.max(0, outTok - m.thinkingTokens);
        latestOutputTokens = effectiveOut;
        const speedDur = streamMs ?? 0;
        latestSpeedTps = null;
        let tps = 0;
        if (effectiveOut > 0 && speedDur > 50) {
          tps = Number(((effectiveOut * 1000) / speedDur).toFixed(1));
          if (tps > peakSpeedTps) { peakSpeedTps = tps; peakStreamMs = speedDur; }
          latestSpeedTps = tps;
          streamOutSum += effectiveOut;
          streamDurSum += speedDur;
        }

        const stepPromptTotal = inTok + crTok;
        const stepCachePct =
          stepPromptTotal > 0 ? Number(((crTok / stepPromptTotal) * 100).toFixed(1)) : 0;

        seriesAll.push({
          index: seriesAll.length + 1,
          tps,
          cacheHitPct: stepCachePct,
          outputTokens: effectiveOut,
          ttftMs: ttft,
          streaming: Boolean(streamMs && streamMs > 0),
          streamingMs: speedDur,
        });
      }

      // Only independently metered CHECKPOINT usage is additive. Planner steps
      // already mirror gen_metadata and must never be charged twice.
      for (const cp of checkpoints) {
        if (generationUsage.has(usageKey(cp))) { incomplete = true; continue; }
        const priced = priceTokenUsage({model: cp.modelName, usage: {...cp, thinkingAlreadyInOutput:true},
          occurredAtMs: cp.timestampMs ?? nowMs});
        checkpointTokens += priced.totalTokens;
        totalCostMicroUsd += priced.costMicroUsd;
        totalInputAll += cp.inputTokens + cp.cacheReadTokens;
        totalCacheReadAll += cp.cacheReadTokens;
        outputTokens += cp.outputTokens;
      }
      cumulativeTokens += checkpointTokens;
      const recentSeries = seriesAll.slice(-16);
      const timed = recentSeries.filter(p => p.tps > 0 && p.streamingMs);
      const recentMs = timed.reduce((n, p) => n + (p.streamingMs ?? 0), 0);
      const recentAvgSpeedTps = recentMs > 0
        ? Number((timed.reduce((n, p) => n + p.outputTokens, 0) * 1000 / recentMs).toFixed(1)) : null;
      const avgSpeedTps =
        streamDurSum > 0
          ? Number(((streamOutSum * 1000) / streamDurSum).toFixed(1))
          : latestSpeedTps;
      const cacheHitPct =
        totalInputAll > 0
          ? Number(((totalCacheReadAll / totalInputAll) * 100).toFixed(1))
          : 0;

      let contextWindow: LocalSessionTelemetrySnapshot["contextWindow"] = null;
      if (latestContext && latestContext.maxTokens > 0) {
        const maxTokens = latestContext.maxTokens;
        const usedTokens = Math.min(maxTokens, latestContext.usedTokens);
        const remainingTokens = Math.max(0, maxTokens - usedTokens);
        const usedPct = Number(((usedTokens / maxTokens) * 100).toFixed(1));
        const remainingPct = Number(Math.max(0, 100 - usedPct).toFixed(1));

        const categories: LocalContextCategoryDisplay[] = latestContext.categories
          .filter((c) => c.tokens > 0)
          .map((c, idx) => {
            const meta = localizeCategory(c.label, idx);
            return {
              key: meta.key,
              labelZh: meta.labelZh,
              labelEn: meta.labelEn,
              colorHex: meta.colorHex,
              tokens: c.tokens,
              pct: Number(((c.tokens / maxTokens) * 100).toFixed(1)),
            };
          });

        const promptSum = latestInputTokens + latestCacheReadTokens;
        const cacheReusePct =
          promptSum > 0
            ? Number(((latestCacheReadTokens / promptSum) * 100).toFixed(1))
            : 0;
        const newInputPct =
          promptSum > 0 ? Number(Math.max(0, 100 - cacheReusePct).toFixed(1)) : 0;

        contextWindow = {
          usedTokens,
          maxTokens,
          usedPct,
          remainingTokens,
          remainingPct,
          categories,
          cacheReuseTokens: latestCacheReadTokens,
          cacheReusePct,
          newInputTokens: latestInputTokens,
          newInputPct,
        };
      }

      return {
        localOnly: true,
        updatedAtMs: nowMs,
        conversationId: target.conversationId,
        actualModel,
        turnsCount,
        generationCount: genRows.length,
        stepsCount,
        cumulativeTokens,
        apiReferenceCostUsd: Number((totalCostMicroUsd / 1_000_000).toFixed(2)),
        avgSpeedTps,
        peakSpeedTps: peakSpeedTps > 0 ? peakSpeedTps : null,
        latestSpeedTps,
        cacheHitPct,
        modelTimeMs,
        toolTimeMs: timedToolCount ? toolMs : null,
        toolCount, timedToolCount, checkpointTokens, costMicroUsd: totalCostMicroUsd,
        promptTokens: totalInputAll, cacheReadTokens: totalCacheReadAll, outputTokens,
        recentAvgSpeedTps, peakStreamMs, incomplete,
        firstTokenLatencyMs,
        latestOutputTokens,
        latestTtftMs,
        recentSeries,
        contextWindow,
      };
    },
    batchBudget,
  );
  } catch {
    return null;
  }
}

/**
 * Lock-freely inspects up to the 12 most recently modified active Antigravity session SQLite DBs
 * to produce the strictly local-only Context Window & Session Speed snapshot (plus `byConversation`)
 * for multi-window / multi-tab Composer HUD instances.
 */
export function collectLocalSessionTelemetry(opts?: {
  conversationId?: string | null;
  userHomeDir?: string;
  env?: NodeJS.ProcessEnv;
  nowMs?: number;
  maxConversations?: number;
  visibleConversationIds?: readonly string[];
  visibleOnly?: boolean;
}): LocalSessionTelemetrySnapshot | null {
  const nowMs = opts?.nowMs ?? Date.now();
  const env = opts?.env ?? process.env;
  const envHome =
    process.platform === "win32"
      ? (env.USERPROFILE?.trim() || env.HOME?.trim())
      : (env.HOME?.trim() || env.USERPROFILE?.trim());
  const home = opts?.userHomeDir || envHome || os.homedir();
  const limit = Math.max(
    1,
    Math.min(
      24,
      Math.floor(opts?.maxConversations ?? MAX_TELEMETRY_CONVERSATIONS),
    ),
  );
  const preferred = new Set([opts?.conversationId, ...(opts?.visibleConversationIds ?? [])]
    .filter(Boolean).map(id => id!.toLowerCase()));
  const candidates = discoverAntigravityUsageRoots({
    userHomeDir: home,
    env: opts?.env,
  })
    .flatMap(root => {
      const folder = root.conversationsDir;
      if (!opts?.visibleOnly) return listRecentConversationDbs(folder);
      if (!fs.existsSync(folder)) return [];
      return [...preferred].slice(0, MAX_TELEMETRY_CONVERSATIONS).flatMap(conversationId => {
        if (!/^[a-z0-9_-]{8,128}$/i.test(conversationId)) return [];
        const dbPath = path.join(folder, conversationId + ".db");
        try {
          const st = fs.lstatSync(dbPath, { throwIfNoEntry: false });
          if (!st?.isFile()) return [];
          const wal = fs.statSync(dbPath + "-wal", { throwIfNoEntry: false });
          return [{ conversationId, dbPath, mtimeMs: Math.max(st.mtimeMs, wal?.mtimeMs ?? 0) }];
        } catch { return []; }
      });
    })
    .sort((a, b) => Number(preferred.has(b.conversationId.toLowerCase())) -
      Number(preferred.has(a.conversationId.toLowerCase())) || b.mtimeMs - a.mtimeMs);
  if (candidates.length === 0) {
    return null;
  }

  const maxScan = Math.max(limit * 2, 24);
  // Share a single WAL snapshot budget across all inspected DBs (`B-31`)
  const batchBudget: SqliteScanBatchBudget = { bytesCopiedSoFar: 0 };
  const byConversation: Record<string, LocalConversationTelemetrySnapshot> = Object.create(null);
  let primary: LocalConversationTelemetrySnapshot | null = null;
  // Cache raw snapshots only for this collection. A child viewed in a separate
  // window remains an independent scope and never inherits its parent's totals.
  const raw = new Map<string, LocalConversationTelemetrySnapshot | null>();
  function readOne(target: {conversationId: string; dbPath: string}) {
    if (!raw.has(target.dbPath)) raw.set(target.dbPath, collectSingleConversationTelemetry(target, nowMs, batchBudget));
    return raw.get(target.dbPath) ?? null;
  }
  const indexes = new Map<string, ReturnType<typeof readConversationSummariesIndex>>();
  function addAgents(item: LocalConversationTelemetrySnapshot, folder: string): LocalConversationTelemetrySnapshot {
    if (!item.conversationId) return item;
    if (!indexes.has(folder)) indexes.set(folder, readConversationSummariesIndex(
      path.join(path.dirname(folder), "conversation_summaries.db"), batchBudget));
    const index = indexes.get(folder)!;
    const agents: AgentTelemetry[] = [];
    const root = item.conversationId.toLowerCase();
    const ids = new Set([root]);
    const children = new Map<string, string[]>();
    for (const [child, parent] of index.parentByConversationId) {
      if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(child)) continue;
      const p = parent.toLowerCase();
      if (!children.has(p)) children.set(p, []);
      children.get(p)!.push(child.toLowerCase());
    }
    let available = !!index.hasParentIndex;
    for (const parent of ids) {
      for (const id of children.get(parent) ?? []) {
        if (id === root) available = false;
        ids.add(id);
      }
    }
    ids.delete(root);
    const selected = available ? [...ids].sort().slice(0, 64) : [];
    for (const conversationId of selected) {
      const dbPath = path.join(folder, conversationId + ".db");
      try {
        if (!fs.lstatSync(dbPath, {throwIfNoEntry:false})?.isFile()) continue;
        const agent = readOne({conversationId, dbPath});
        if (agent) {
          const {conversationId: _id, contextWindow: _context, agentStats: _nested, ...stats} = agent;
          const scopeKey = createHash("sha256").update(root + "/" + conversationId).digest("hex").slice(0, 16);
          agents.push({...stats, scopeKey});
        }
      } catch { /* Missing or busy agent is reported as incomplete below. */ }
    }
    return {...item, agentStats:{linked:ids.size, missing:ids.size-agents.length, agents, available}};
  }
  let collectedCount = 0;

  for (let i = 0; i < candidates.length && i < maxScan && collectedCount < limit; i++) {
    const candidate = candidates[i]!;
    if (Object.hasOwn(byConversation, candidate.conversationId)) continue;
    const single = readOne(candidate);
    if (!single) continue;
    const item = addAgents(single, path.dirname(candidate.dbPath));
    byConversation[candidate.conversationId] = item;
    if (!primary) {
      primary = item;
    }
    collectedCount += 1;
  }

  if (!primary) {
    return null;
  }

  return {
    ...primary,
    byConversation,
  };
}

export function saveLocalSessionTelemetry(
  pluginDataDir: string,
  telemetry: LocalSessionTelemetrySnapshot,
): void {
  const outPath = path.join(pluginDataDir, "local-session-telemetry.json");
  const existing = readLocalSessionTelemetry(pluginDataDir)?.byConversation;
  if (!existing || !telemetry.byConversation) {
    atomicWriteFileSync(outPath, JSON.stringify(telemetry, null, 2));
    return;
  }
  // Slow background scans can finish after a live read. Keep each conversation's
  // newest snapshot, and preserve other open windows within the shared limit.
  const merged = {...telemetry.byConversation};
  for (const [id, item] of Object.entries(existing)) {
    if (!/^[a-z0-9_-]{8,128}$/i.test(id) || item?.conversationId !== id) continue;
    if (Object.hasOwn(merged, id) ? item.updatedAtMs > merged[id]!.updatedAtMs :
        Object.keys(merged).length < MAX_TELEMETRY_CONVERSATIONS) merged[id] = item;
  }
  const primary = merged[telemetry.conversationId ?? ""] ?? telemetry;
  atomicWriteFileSync(outPath, JSON.stringify({...primary, byConversation:merged}, null, 2));
}

export function readLocalSessionTelemetry(
  pluginDataDir: string,
): LocalSessionTelemetrySnapshot | null {
  const outPath = path.join(pluginDataDir, "local-session-telemetry.json");
  if (!fs.existsSync(outPath)) return null;
  try {
    return JSON.parse(fs.readFileSync(outPath, "utf8")) as LocalSessionTelemetrySnapshot;
  } catch {
    return null;
  }
}
