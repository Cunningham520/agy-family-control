import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  callConnectJsonRpc,
  type LocalLsConnection,
  type LsClientOptions,
} from "./ls-client.ts";

export const DEFAULT_CONVERSATIONS_WARN_BYTES = 2 * 1024 * 1024 * 1024; // 2 GiB
export const DEFAULT_STALE_CONVERSATION_DAYS = 30;
const DAY_MS = 86_400_000;

export interface ConversationDiskUsageItem {
  readonly conversationId: string;
  readonly conversationsBytes: number;
  readonly brainBytes: number;
  readonly totalBytes: number;
  readonly mtimeMs: number;
  readonly ageDays: number;
  readonly isOlderThanStaleDays: boolean;
}

export interface ConversationsDiskUsageReport {
  readonly totalBytes: number;
  readonly conversationsBytes: number;
  readonly brainBytes: number;
  readonly thresholdBytes: number;
  readonly exceedsThreshold: boolean;
  readonly staleDays: number;
  readonly totalConversationsCount: number;
  readonly staleCount: number;
  readonly staleTotalBytes: number;
  readonly conversations: readonly ConversationDiskUsageItem[];
}

export interface ScanConversationsDiskUsageOptions {
  readonly userHomeDir?: string;
  readonly thresholdBytes?: number;
  readonly staleDays?: number;
  readonly nowMs?: number;
  readonly maxItems?: number;
}

function measureDirRecursive(
  dirPath: string,
  depth = 0,
  budget = { files: 0, maxFiles: 4000 },
): { bytes: number; newestMtimeMs: number } {
  if (depth > 6 || budget.files >= budget.maxFiles) {
    return { bytes: 0, newestMtimeMs: 0 };
  }
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dirPath, { withFileTypes: true });
  } catch {
    return { bytes: 0, newestMtimeMs: 0 };
  }
  let bytes = 0;
  let newestMtimeMs = 0;
  for (const ent of entries) {
    if (budget.files >= budget.maxFiles) break;
    const full = path.join(dirPath, ent.name);
    if (ent.isFile()) {
      budget.files += 1;
      try {
        const st = fs.statSync(full);
        bytes += st.size;
        if (st.mtimeMs > newestMtimeMs) {
          newestMtimeMs = st.mtimeMs;
        }
      } catch {
        // Ignore transient file removal
      }
    } else if (ent.isDirectory()) {
      const sub = measureDirRecursive(full, depth + 1, budget);
      bytes += sub.bytes;
      if (sub.newestMtimeMs > newestMtimeMs) {
        newestMtimeMs = sub.newestMtimeMs;
      }
    }
  }
  return { bytes, newestMtimeMs };
}

function stripConversationExt(fileName: string): string | null {
  const match = fileName.match(/^([A-Za-z0-9._-]{8,128})\.(?:db|pb|sqlite|sqlite3)(?:-wal|-shm)?$/i);
  return match ? match[1]! : null;
}

/**
 * Scans local Antigravity `conversations/` and `brain/` directories for disk footprint and stale (>30d)
 * conversations (`v0.4.0` non-destructive storage governance).
 */
export function scanConversationsDiskUsage(
  opts?: ScanConversationsDiskUsageOptions,
): ConversationsDiskUsageReport {
  const home = opts?.userHomeDir ?? os.homedir();
  const thresholdBytes = Math.max(
    1,
    Math.floor(opts?.thresholdBytes ?? DEFAULT_CONVERSATIONS_WARN_BYTES),
  );
  const staleDays = Math.max(1, Math.floor(opts?.staleDays ?? DEFAULT_STALE_CONVERSATION_DAYS));
  const nowMs = opts?.nowMs ?? Date.now();
  const maxItems = Math.max(1, Math.floor(opts?.maxItems ?? 200));

  const agyRoot = path.join(home, ".gemini", "antigravity");
  const convDir = path.join(agyRoot, "conversations");
  const brainDir = path.join(agyRoot, "brain");

  const byId = new Map<
    string,
    { conversationsBytes: number; brainBytes: number; mtimeMs: number }
  >();

  let totalConversationsBytes = 0;
  let totalBrainBytes = 0;

  if (fs.existsSync(convDir)) {
    try {
      const entries = fs.readdirSync(convDir, { withFileTypes: true });
      for (const ent of entries) {
        const full = path.join(convDir, ent.name);
        if (ent.isFile()) {
          let st: fs.Stats;
          try {
            st = fs.statSync(full);
          } catch {
            continue;
          }
          totalConversationsBytes += st.size;
          const convId = stripConversationExt(ent.name);
          if (!convId) continue;
          const cur = byId.get(convId) ?? {
            conversationsBytes: 0,
            brainBytes: 0,
            mtimeMs: 0,
          };
          cur.conversationsBytes += st.size;
          cur.mtimeMs = Math.max(cur.mtimeMs, Math.round(st.mtimeMs));
          byId.set(convId, cur);
        }
      }
    } catch {
      // Ignore unreadable conversations directory
    }
  }

  if (fs.existsSync(brainDir)) {
    try {
      const entries = fs.readdirSync(brainDir, { withFileTypes: true });
      for (const ent of entries) {
        if (!ent.isDirectory()) continue;
        const full = path.join(brainDir, ent.name);
        let dirMtimeMs = 0;
        try {
          dirMtimeMs = Math.round(fs.statSync(full).mtimeMs);
        } catch {
          continue;
        }
        const stats = measureDirRecursive(full);
        totalBrainBytes += stats.bytes;
        const cur = byId.get(ent.name) ?? {
          conversationsBytes: 0,
          brainBytes: 0,
          mtimeMs: 0,
        };
        cur.brainBytes += stats.bytes;
        cur.mtimeMs = Math.max(cur.mtimeMs, dirMtimeMs, Math.round(stats.newestMtimeMs));
        byId.set(ent.name, cur);
      }
    } catch {
      // Ignore unreadable brain directory
    }
  }

  const allItems: ConversationDiskUsageItem[] = [];
  let staleCount = 0;
  let staleTotalBytes = 0;

  for (const [conversationId, entry] of byId.entries()) {
    const totalBytes = entry.conversationsBytes + entry.brainBytes;
    const ageDays =
      entry.mtimeMs > 0 ? Math.max(0, (nowMs - entry.mtimeMs) / DAY_MS) : 0;
    const isOlderThanStaleDays = ageDays >= staleDays;
    if (isOlderThanStaleDays) {
      staleCount += 1;
      staleTotalBytes += totalBytes;
    }
    allItems.push({
      conversationId,
      conversationsBytes: entry.conversationsBytes,
      brainBytes: entry.brainBytes,
      totalBytes,
      mtimeMs: entry.mtimeMs,
      ageDays: Math.round(ageDays * 10) / 10,
      isOlderThanStaleDays,
    });
  }

  allItems.sort((a, b) => b.totalBytes - a.totalBytes || a.mtimeMs - b.mtimeMs);
  const totalBytes = totalConversationsBytes + totalBrainBytes;

  return {
    totalBytes,
    conversationsBytes: totalConversationsBytes,
    brainBytes: totalBrainBytes,
    thresholdBytes,
    exceedsThreshold: totalBytes >= thresholdBytes,
    staleDays,
    totalConversationsCount: allItems.length,
    staleCount,
    staleTotalBytes,
    conversations: allItems.slice(0, maxItems),
  };
}

export interface ArchiveConversationItemResult {
  readonly conversationId: string;
  readonly ok: boolean;
  readonly archived: boolean;
  readonly existingTags: readonly string[];
  readonly mergedTags: readonly string[];
  readonly error?: string;
}

export interface ArchiveOldConversationsResult {
  readonly dryRun: boolean;
  readonly processedCount: number;
  readonly archivedCount: number;
  readonly failedCount: number;
  readonly items: readonly ArchiveConversationItemResult[];
}

export interface ArchiveOldConversationsParams {
  readonly conn: LocalLsConnection;
  readonly conversationIds: readonly string[];
  /** Tags to merge onto existing `annotations.tags` without overwriting user tags. */
  readonly addTags?: readonly string[];
  /** Defaults to `true` (reversible archive flag). NEVER calls `DeleteConversation`! */
  readonly archive?: boolean;
  readonly dryRun?: boolean;
  readonly lsOptions?: LsClientOptions;
}

interface GetConversationRpcLike {
  readonly conversation?: {
    readonly annotations?: {
      readonly tags?: unknown;
      readonly [key: string]: unknown;
    };
  };
  readonly annotations?: {
    readonly tags?: unknown;
    readonly [key: string]: unknown;
  };
}

function extractExistingAnnotations(raw: GetConversationRpcLike): {
  annotationsObj: Record<string, unknown>;
  tags: string[];
} {
  const annotationsRaw =
    raw?.conversation?.annotations ?? raw?.annotations ?? {};
  const annotationsObj: Record<string, unknown> =
    annotationsRaw && typeof annotationsRaw === "object"
      ? { ...(annotationsRaw as Record<string, unknown>) }
      : {};
  const rawTags = Array.isArray(annotationsObj.tags) ? annotationsObj.tags : [];
  const tags = rawTags
    .filter((t): t is string => typeof t === "string" && t.trim().length > 0)
    .map((t) => t.trim());
  return { annotationsObj, tags };
}

function mergeTagsPreservingOrder(
  existing: readonly string[],
  additions: readonly string[],
): string[] {
  const seen = new Set<string>();
  const merged: string[] = [];
  for (const tag of [...existing, ...additions]) {
    const cleaned = tag.trim();
    if (!cleaned || seen.has(cleaned)) continue;
    seen.add(cleaned);
    merged.push(cleaned);
  }
  return merged;
}

/**
 * Safely archives old conversations via local LS Connect RPC:
 * 1) Reads existing metadata via `ConversationService/GetConversation`;
 * 2) Read-merges existing `annotations.tags` with `addTags` (so user tags are NEVER clobbered);
 * 3) Calls `ConversationService/UpdateConversation` with reversible `archived: true`.
 *
 * STRICTLY NEVER calls `DeleteConversation`!
 */
export async function archiveOldConversationsSafely(
  params: ArchiveOldConversationsParams,
): Promise<ArchiveOldConversationsResult> {
  const dryRun = params.dryRun === true;
  const archive = params.archive !== false;
  const addTags =
    params.addTags && params.addTags.length > 0
      ? params.addTags
      : ["archived-by-agy-family-control"];

  const items: ArchiveConversationItemResult[] = [];
  let archivedCount = 0;
  let failedCount = 0;

  for (const rawId of params.conversationIds) {
    const conversationId = rawId.trim();
    if (!conversationId) continue;

    try {
      const fetched = await callConnectJsonRpc<GetConversationRpcLike>({
        conn: params.conn,
        servicePath: "/exa.language_server_pb.ConversationService/GetConversation",
        csrfHeaderName: "x-codeium-csrf-token",
        body: { conversationId },
        fetchImpl: params.lsOptions?.fetchImpl,
        timeoutMs: params.lsOptions?.rpcTimeoutMs ?? 1500,
      });

      const { annotationsObj, tags: existingTags } = extractExistingAnnotations(fetched);
      const mergedTags = mergeTagsPreservingOrder(existingTags, addTags);

      if (!dryRun) {
        await callConnectJsonRpc<Record<string, unknown>>({
          conn: params.conn,
          servicePath: "/exa.language_server_pb.ConversationService/UpdateConversation",
          csrfHeaderName: "x-codeium-csrf-token",
          body: {
            conversationId,
            archived: archive,
            annotations: {
              ...annotationsObj,
              tags: mergedTags,
            },
          },
          fetchImpl: params.lsOptions?.fetchImpl,
          timeoutMs: params.lsOptions?.rpcTimeoutMs ?? 1500,
        });
      }

      if (archive) {
        archivedCount += 1;
      }
      items.push({
        conversationId,
        ok: true,
        archived: archive,
        existingTags,
        mergedTags,
      });
    } catch (err) {
      failedCount += 1;
      items.push({
        conversationId,
        ok: false,
        archived: false,
        existingTags: [],
        mergedTags: [],
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return {
    dryRun,
    processedCount: items.length,
    archivedCount,
    failedCount,
    items,
  };
}
