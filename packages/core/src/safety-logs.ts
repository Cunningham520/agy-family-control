import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export interface SafetyLogFileCursor {
  readonly offset: number;
  readonly size: number;
  readonly mtimeMs: number;
}

export interface SafetyLogCursorState {
  readonly version: 1;
  /** Keyed by opaque SHA-256 hex digest of the file path — NEVER raw paths! */
  readonly files: Readonly<Record<string, SafetyLogFileCursor>>;
  readonly totals: {
    readonly total429Count: number;
    readonly sirFlashLiteCount: number;
    readonly severeInternalRisksAgyCount: number;
    readonly toolSafetyTriggeredCount: number;
    readonly rateLimitedClassifierCount: number;
  };
  readonly lastEventAtMs: number | null;
}

export interface SafetyClassifierLogSummary {
  readonly localOnly: true;
  readonly scannedFilesCount: number;
  readonly scannedBytes: number;
  readonly total429Count: number;
  readonly sirFlashLiteCount: number;
  readonly severeInternalRisksAgyCount: number;
  readonly toolSafetyTriggeredCount: number;
  readonly rateLimitedClassifierCount: number;
  readonly delta429Count: number;
  readonly deltaSirFlashLiteCount: number;
  readonly deltaSevereInternalRisksAgyCount: number;
  readonly deltaToolSafetyTriggeredCount: number;
  readonly deltaRateLimitedClassifierCount: number;
  readonly lastEventAtMs: number | null;
  readonly nextState: SafetyLogCursorState;
}

export interface ParseSafetyClassifierLogsOptions {
  /** Optional explicit log files to inspect (useful for tests or custom installations). */
  readonly logPaths?: readonly string[];
  readonly userHomeDir?: string;
  readonly appDataDir?: string;
  readonly localAppDataDir?: string;
  readonly env?: NodeJS.ProcessEnv;
  /** Previously returned `nextState` for incremental byte-offset scanning. */
  readonly state?: SafetyLogCursorState | null;
  /** Maximum bytes read per file per call (default 2 MiB to keep sidecar/hook latency minimal). */
  readonly maxBytesPerFile?: number;
  readonly nowMs?: number;
}

const DEFAULT_MAX_BYTES_PER_FILE = 2 * 1024 * 1024;
const MAX_DISCOVERED_LOG_FILES = 16;

const HTTP_429_LINE_RE =
  /(?:\bstatus(?:_code)?[=:\s]+429\b|\bhttp\s+429\b|\b429\s+too\s+many\s+requests\b|\bRESOURCE_EXHAUSTED\b)/i;
const SIR_FLASH_LITE_RE = /\bsir_flash_lite\b/i;
const SEVERE_INTERNAL_RISKS_AGY_RE = /\bsevere_internal_risks_agy\b/i;
const TOOL_SAFETY_TRIGGERED_RE =
  /(?:\bagy_tool_safety\b|\btool_safety_(?:blocked|triggered|denied)\b|\bsafety_classifier_(?:blocked|triggered)\b)/i;
const CLASSIFIER_CONTEXT_RE =
  /(?:\bsir_flash_lite\b|\bsevere_internal_risks_agy\b|\bagy_tool_safety\b|\bsafety_classifier\b|\bclassifier\b)/i;

function hashOpaqueFileId(filePath: string): string {
  return createHash("sha256")
    .update(path.resolve(filePath).toLowerCase(), "utf8")
    .digest("hex")
    .slice(0, 32);
}

function collectCandidateLogFilesInDir(dirPath: string, out: Array<{ fullPath: string; mtimeMs: number }>): void {
  if (!fs.existsSync(dirPath)) {
    return;
  }
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dirPath, { withFileTypes: true });
  } catch {
    return;
  }
  for (const ent of entries) {
    const fullPath = path.join(dirPath, ent.name);
    if (ent.isFile() && /^language_server.*\.log$/i.test(ent.name)) {
      try {
        const st = fs.statSync(fullPath);
        out.push({ fullPath, mtimeMs: st.mtimeMs });
      } catch {
        // Ignore transient log rotation error
      }
    } else if (ent.isDirectory() && out.length < MAX_DISCOVERED_LOG_FILES * 2) {
      // Check 1 nested date/session log subfolder (Antigravity stores logs in timestamped folders)
      try {
        const nested = fs.readdirSync(fullPath, { withFileTypes: true });
        for (const sub of nested) {
          if (sub.isFile() && /^language_server.*\.log$/i.test(sub.name)) {
            const subPath = path.join(fullPath, sub.name);
            const st = fs.statSync(subPath);
            out.push({ fullPath: subPath, mtimeMs: st.mtimeMs });
          }
        }
      } catch {
        // Ignore unreadable subdir
      }
    }
  }
}

function discoverDefaultLanguageServerLogs(opts?: ParseSafetyClassifierLogsOptions): string[] {
  const env = opts?.env ?? process.env;
  const home = opts?.userHomeDir ?? os.homedir();
  const appData = opts?.appDataDir ?? env.APPDATA ?? path.join(home, "AppData", "Roaming");
  const localAppData =
    opts?.localAppDataDir ?? env.LOCALAPPDATA ?? path.join(home, "AppData", "Local");

  const searchDirs = [
    path.join(home, ".gemini", "antigravity", "logs"),
    path.join(home, ".gemini", "antigravity", "daemon"),
    path.join(appData, "Antigravity", "logs"),
    path.join(localAppData, "Antigravity", "logs"),
  ];

  const found: Array<{ fullPath: string; mtimeMs: number }> = [];
  for (const dir of searchDirs) {
    collectCandidateLogFilesInDir(dir, found);
  }
  found.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return found.slice(0, MAX_DISCOVERED_LOG_FILES).map((item) => item.fullPath);
}

function readChunkFromOffset(
  filePath: string,
  offset: number,
  bytesToRead: number,
): string {
  if (bytesToRead <= 0) {
    return "";
  }
  const fd = fs.openSync(filePath, "r");
  try {
    const buf = Buffer.allocUnsafe(bytesToRead);
    let totalRead = 0;
    while (totalRead < bytesToRead) {
      const n = fs.readSync(fd, buf, totalRead, bytesToRead - totalRead, offset + totalRead);
      if (n <= 0) break;
      totalRead += n;
    }
    return buf.subarray(0, totalRead).toString("utf8");
  } finally {
    fs.closeSync(fd);
  }
}

export function createEmptySafetyLogCursorState(): SafetyLogCursorState {
  return {
    version: 1,
    files: {},
    totals: {
      total429Count: 0,
      sirFlashLiteCount: 0,
      severeInternalRisksAgyCount: 0,
      toolSafetyTriggeredCount: 0,
      rateLimitedClassifierCount: 0,
    },
    lastEventAtMs: null,
  };
}

/**
 * Local-only incremental parser for Antigravity `language_server.log` files (`v0.4.0`).
 * Strictly returns ONLY enum counters + opaque hashed file cursors — ZERO log text, ZERO raw file paths,
 * and NEVER transmits anything over the network.
 */
export function parseSafetyClassifierLogs(
  opts?: ParseSafetyClassifierLogsOptions,
): SafetyClassifierLogSummary {
  const nowMs = opts?.nowMs ?? Date.now();
  const maxBytesPerFile = Math.max(
    4096,
    opts?.maxBytesPerFile ?? DEFAULT_MAX_BYTES_PER_FILE,
  );
  const prevState = opts?.state ?? createEmptySafetyLogCursorState();
  const nextFiles: Record<string, SafetyLogFileCursor> = { ...prevState.files };

  const targetPaths = opts?.logPaths
    ? [...opts.logPaths]
    : discoverDefaultLanguageServerLogs(opts);

  let scannedFilesCount = 0;
  let scannedBytes = 0;
  let delta429Count = 0;
  let deltaSirFlashLiteCount = 0;
  let deltaSevereInternalRisksAgyCount = 0;
  let deltaToolSafetyTriggeredCount = 0;
  let deltaRateLimitedClassifierCount = 0;
  let lastEventAtMs = prevState.lastEventAtMs;

  for (const filePath of targetPaths) {
    let stat: fs.Stats;
    try {
      stat = fs.statSync(filePath);
      if (!stat.isFile()) {
        continue;
      }
    } catch {
      continue;
    }

    const fileId = hashOpaqueFileId(filePath);
    const prevCursor = nextFiles[fileId];
    let startOffset =
      prevCursor && stat.size >= prevCursor.offset ? prevCursor.offset : 0;

    // If a fresh/rotated file is larger than maxBytesPerFile, scan its tail window
    if (stat.size - startOffset > maxBytesPerFile) {
      startOffset = Math.max(0, stat.size - maxBytesPerFile);
    }

    const bytesToRead = Math.max(0, stat.size - startOffset);
    scannedFilesCount += 1;

    if (bytesToRead > 0) {
      let chunk = "";
      try {
        chunk = readChunkFromOffset(filePath, startOffset, bytesToRead);
      } catch {
        continue;
      }
      scannedBytes += Buffer.byteLength(chunk, "utf8");

      const lines = chunk.split(/\r?\n/);
      let matchedInFile = false;

      for (const line of lines) {
        if (!line) continue;
        const is429 = HTTP_429_LINE_RE.test(line);
        const isSir = SIR_FLASH_LITE_RE.test(line);
        const isSevere = SEVERE_INTERNAL_RISKS_AGY_RE.test(line);
        const isToolSafety = TOOL_SAFETY_TRIGGERED_RE.test(line);

        if (is429) {
          delta429Count += 1;
          matchedInFile = true;
          if (CLASSIFIER_CONTEXT_RE.test(line)) {
            deltaRateLimitedClassifierCount += 1;
          }
        }
        if (isSir) {
          deltaSirFlashLiteCount += 1;
          matchedInFile = true;
        }
        if (isSevere) {
          deltaSevereInternalRisksAgyCount += 1;
          matchedInFile = true;
        }
        if (isToolSafety) {
          deltaToolSafetyTriggeredCount += 1;
          matchedInFile = true;
        }
      }

      if (matchedInFile) {
        const candidateTs = Math.min(nowMs, Math.max(0, Math.round(stat.mtimeMs)));
        lastEventAtMs =
          lastEventAtMs === null ? candidateTs : Math.max(lastEventAtMs, candidateTs);
      }
    }

    nextFiles[fileId] = {
      offset: stat.size,
      size: stat.size,
      mtimeMs: Math.round(stat.mtimeMs),
    };
  }

  const total429Count = prevState.totals.total429Count + delta429Count;
  const sirFlashLiteCount = prevState.totals.sirFlashLiteCount + deltaSirFlashLiteCount;
  const severeInternalRisksAgyCount =
    prevState.totals.severeInternalRisksAgyCount + deltaSevereInternalRisksAgyCount;
  const toolSafetyTriggeredCount =
    prevState.totals.toolSafetyTriggeredCount + deltaToolSafetyTriggeredCount;
  const rateLimitedClassifierCount =
    prevState.totals.rateLimitedClassifierCount + deltaRateLimitedClassifierCount;

  const nextState: SafetyLogCursorState = {
    version: 1,
    files: nextFiles,
    totals: {
      total429Count,
      sirFlashLiteCount,
      severeInternalRisksAgyCount,
      toolSafetyTriggeredCount,
      rateLimitedClassifierCount,
    },
    lastEventAtMs,
  };

  return {
    localOnly: true,
    scannedFilesCount,
    scannedBytes,
    total429Count,
    sirFlashLiteCount,
    severeInternalRisksAgyCount,
    toolSafetyTriggeredCount,
    rateLimitedClassifierCount,
    delta429Count,
    deltaSirFlashLiteCount,
    deltaSevereInternalRisksAgyCount,
    deltaToolSafetyTriggeredCount,
    deltaRateLimitedClassifierCount,
    lastEventAtMs,
    nextState,
  };
}
