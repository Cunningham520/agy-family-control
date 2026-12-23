import { randomBytes } from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";

/**
 * Exponential backoff delays (`15ms -> 30ms -> 60ms -> 120ms`) for transient Windows AV / indexer locks (`docs/03` §1.2(5)).
 */
export const WIN32_FS_RETRY_DELAYS_MS = [15, 30, 60, 120] as const;

/**
 * Ultra-short backoff delays (`5ms -> 10ms`) for `<280ms` synchronous/async Hook and fast state file reads on Windows.
 */
export const WIN32_FAST_STATE_RETRY_DELAYS_MS = [5, 10] as const;

export function defaultFastStateRetryDelays(
  platform: NodeJS.Platform = process.platform,
): readonly number[] {
  return platform === "win32" ? WIN32_FAST_STATE_RETRY_DELAYS_MS : [];
}

const TRANSIENT_FS_CODES = new Set([
  "EPERM",
  "EBUSY",
  "EACCES",
  "ENOTEMPTY",
  "EMFILE",
]);

function isTransientWindowsFsError(err: unknown): boolean {
  if (!err || typeof err !== "object") {
    return false;
  }
  const code = (err as NodeJS.ErrnoException).code;
  return typeof code === "string" && TRANSIENT_FS_CODES.has(code);
}

const sharedSleepBuffer = new Int32Array(new SharedArrayBuffer(4));

function sleepSync(ms: number): void {
  if (ms <= 0) {
    return;
  }
  Atomics.wait(sharedSleepBuffer, 0, 0, ms);
}

function sleepAsync(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function withWindowsFsRetrySync<T>(
  operation: () => T,
  delaysMs: readonly number[] = WIN32_FS_RETRY_DELAYS_MS,
): T {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= delaysMs.length; attempt++) {
    try {
      return operation();
    } catch (err) {
      lastErr = err;
      if (!isTransientWindowsFsError(err) || attempt === delaysMs.length) {
        throw err;
      }
      sleepSync(delaysMs[attempt]!);
    }
  }
  throw lastErr;
}

export async function withWindowsFsRetry<T>(
  operation: () => Promise<T>,
  delaysMs: readonly number[] = WIN32_FS_RETRY_DELAYS_MS,
): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= delaysMs.length; attempt++) {
    try {
      return await operation();
    } catch (err) {
      lastErr = err;
      if (!isTransientWindowsFsError(err) || attempt === delaysMs.length) {
        throw err;
      }
      await sleepAsync(delaysMs[attempt]!);
    }
  }
  throw lastErr;
}

export function ensureDirSync(dirPath: string): void {
  if (fs.existsSync(dirPath)) {
    return;
  }
  withWindowsFsRetrySync(() => {
    fs.mkdirSync(dirPath, { recursive: true });
  });
}

/**
 * Atomic file write safe under non-ASCII `%USERPROFILE%` (Chinese/spaces/parentheses) and Windows Defender real-time scanning:
 * writes to sibling `.tmp-<pid>-<rand>` and atomically renames over target with `15->30->60->120ms` retry.
 */
export function atomicWriteFileSync(
  targetPath: string,
  content: string | Uint8Array,
): void {
  const resolvedTarget = path.resolve(targetPath);
  const parentDir = path.dirname(resolvedTarget);
  ensureDirSync(parentDir);

  const randHex = randomBytes(6).toString("hex");
  const tempPath = path.join(
    parentDir,
    `.${path.basename(resolvedTarget)}.tmp-${process.pid}-${randHex}`,
  );

  try {
    const fd = withWindowsFsRetrySync(() =>
      fs.openSync(tempPath, fs.constants.O_CREAT | fs.constants.O_EXCL | fs.constants.O_WRONLY, 0o600),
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
      // Best-effort temp cleanup
    }
    throw err;
  }
}

export async function atomicWriteFile(
  targetPath: string,
  content: string | Uint8Array,
): Promise<void> {
  const resolvedTarget = path.resolve(targetPath);
  const parentDir = path.dirname(resolvedTarget);
  await withWindowsFsRetry(() => fsp.mkdir(parentDir, { recursive: true }));

  const randHex = randomBytes(6).toString("hex");
  const tempPath = path.join(
    parentDir,
    `.${path.basename(resolvedTarget)}.tmp-${process.pid}-${randHex}`,
  );

  try {
    const fh = await withWindowsFsRetry(() => fsp.open(tempPath, "wx", 0o600));
    try {
      if (typeof content === "string") {
        await fh.writeFile(content, "utf8");
      } else {
        await fh.writeFile(content);
      }
      await fh.sync();
    } finally {
      await fh.close();
    }
    await withWindowsFsRetry(() => fsp.rename(tempPath, resolvedTarget));
  } catch (err) {
    try {
      await withWindowsFsRetry(() => fsp.unlink(tempPath));
    } catch {
      // Ignore missing temp file
    }
    throw err;
  }
}

export function safeUnlinkSync(filePath: string): boolean {
  if (!fs.existsSync(filePath)) {
    return false;
  }
  withWindowsFsRetrySync(() => {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  });
  return true;
}

export function safeCopyFileSync(srcPath: string, destPath: string): void {
  ensureDirSync(path.dirname(path.resolve(destPath)));
  withWindowsFsRetrySync(() => {
    fs.copyFileSync(srcPath, destPath);
  });
}

const WIN32_RESERVED_DEVICE_BASENAME_RE =
  /^(?:CON|PRN|AUX|NUL|CONIN\$|CONOUT\$|COM[1-9]|LPT[1-9])(?:\..*)?$/i;
const BOUNDED_READ_CHUNK_BYTES = 64 * 1024;

export function isBlockedWindowsSpecialPath(filePath: string): boolean {
  const trimmed = filePath.trim();
  if (!trimmed) return true;
  if (/^\\\\[.?]\\/i.test(trimmed)) {
    // Allow extended-length drive paths (`\\?\C:\...`) and UNC shares (`\\?\UNC\...`),
    // while blocking named pipes (`\\.\pipe\...`, `\\?\pipe\...`) and raw device namespaces.
    if (!/^\\\\\?\\(?:[A-Za-z]:\\|UNC\\)/i.test(trimmed)) {
      return true;
    }
  }
  const base = path.win32.basename(trimmed);
  return WIN32_RESERVED_DEVICE_BASENAME_RE.test(base);
}

export interface BoundedUtf8FileReadResult {
  readonly content: string;
  readonly mtimeMs: number;
  readonly byteLength: number;
}

/**
 * Reads a bounded UTF-8 control/state file together with descriptor `mtimeMs` using an opened
 * descriptor (`fstatSync(fd)` + bounded `readSync` loop) instead of path-based `statSync(path)`:
 *   - Eliminates Windows transparent-encryption / DLP filter header offsets (`+4096` bytes on
 *     `statSync().size`, as well as drivers that retain filter headers on `fstatSync().size`
 *     until `IRP_MJ_READ`) and Linux/macOS FUSE/virtual size discrepancies.
 *   - Prevents FIFO/device hangs via `O_NONBLOCK` on POSIX and device/pipe path guards on Windows.
 *   - Eliminates path-swap TOCTOU races and avoids multi-MiB upfront allocations on large caps.
 */
export function readBoundedUtf8FileWithMetaSync(
  filePath: string,
  maxBytes: number,
  retryDelaysMs: readonly number[] = [],
): BoundedUtf8FileReadResult | null {
  if (!filePath || !Number.isFinite(maxBytes) || maxBytes < 0) {
    return null;
  }
  if (process.platform === "win32" && isBlockedWindowsSpecialPath(filePath)) {
    return null;
  }
  const limit = Math.floor(maxBytes);
  const openFlags = fs.constants.O_RDONLY | (fs.constants.O_NONBLOCK ?? 0);
  const readNoIntrSync = (
    fd: number,
    buffer: Buffer,
    offset: number,
    length: number,
  ): number => {
    for (;;) {
      try {
        return fs.readSync(fd, buffer, offset, length, null);
      } catch (err) {
        if ((err as NodeJS.ErrnoException)?.code === "EINTR") {
          continue;
        }
        throw err;
      }
    }
  };

  try {
    const readOnce = (): BoundedUtf8FileReadResult | null => {
      const fd = fs.openSync(filePath, openFlags);
      try {
        const st = fs.fstatSync(fd);
        if (!st.isFile()) {
          return null;
        }
        const mtimeMs = Number.isFinite(st.mtimeMs) ? Math.trunc(st.mtimeMs) : 0;

        if (limit <= BOUNDED_READ_CHUNK_BYTES) {
          const buf = Buffer.allocUnsafe(limit + 1);
          let offset = 0;
          while (offset <= limit) {
            const bytesRead = readNoIntrSync(fd, buf, offset, limit + 1 - offset);
            if (bytesRead === 0) {
              return {
                content: buf.subarray(0, offset).toString("utf8"),
                mtimeMs,
                byteLength: offset,
              };
            }
            offset += bytesRead;
          }
          return null;
        }

        const chunks: Buffer[] = [];
        let totalRead = 0;
        while (totalRead <= limit) {
          const want = Math.min(BOUNDED_READ_CHUNK_BYTES, limit + 1 - totalRead);
          const chunk = Buffer.allocUnsafe(want);
          const bytesRead = readNoIntrSync(fd, chunk, 0, want);
          if (bytesRead === 0) {
            const content =
              totalRead === 0
                ? ""
                : chunks.length === 1
                  ? chunks[0]!.toString("utf8")
                  : Buffer.concat(chunks, totalRead).toString("utf8");
            return {
              content,
              mtimeMs,
              byteLength: totalRead,
            };
          }
          totalRead += bytesRead;
          if (totalRead > limit) {
            return null;
          }
          chunks.push(bytesRead === want ? chunk : chunk.subarray(0, bytesRead));
        }
        return null;
      } finally {
        fs.closeSync(fd);
      }
    };
    return retryDelaysMs.length > 0
      ? withWindowsFsRetrySync(readOnce, retryDelaysMs)
      : readOnce();
  } catch {
    return null;
  }
}

/**
 * Reads a bounded UTF-8 control/state file using an opened descriptor (`fstatSync(fd)` +
 * bounded `readSync`), avoiding Windows transparent-encryption / DLP filter header offsets
 * and preventing path-swap TOCTOU races across Windows, Linux, and macOS.
 */
export function readBoundedUtf8FileSync(
  filePath: string,
  maxBytes: number,
  retryDelaysMs: readonly number[] = [],
): string | null {
  return readBoundedUtf8FileWithMetaSync(filePath, maxBytes, retryDelaysMs)?.content ?? null;
}

/**
 * Asynchronous counterpart to `readBoundedUtf8FileSync` for Hook / runtime state reads.
 */
export async function readBoundedUtf8File(
  filePath: string,
  maxBytes: number,
  retryDelaysMs: readonly number[] = [],
): Promise<string | null> {
  if (!filePath || !Number.isFinite(maxBytes) || maxBytes < 0) {
    return null;
  }
  if (process.platform === "win32" && isBlockedWindowsSpecialPath(filePath)) {
    return null;
  }
  const limit = Math.floor(maxBytes);
  const openFlags = fs.constants.O_RDONLY | (fs.constants.O_NONBLOCK ?? 0);

  try {
    const readOnce = async (): Promise<string | null> => {
      const fh = await fsp.open(filePath, openFlags);
      try {
        const st = await fh.stat();
        if (!st.isFile()) {
          return null;
        }
        if (limit <= BOUNDED_READ_CHUNK_BYTES) {
          const buf = Buffer.allocUnsafe(limit + 1);
          let offset = 0;
          while (offset <= limit) {
            const { bytesRead } = await fh.read(buf, offset, limit + 1 - offset, null);
            if (bytesRead === 0) {
              return buf.subarray(0, offset).toString("utf8");
            }
            offset += bytesRead;
          }
          return null;
        }
        const chunks: Buffer[] = [];
        let totalRead = 0;
        while (totalRead <= limit) {
          const want = Math.min(BOUNDED_READ_CHUNK_BYTES, limit + 1 - totalRead);
          const chunk = Buffer.allocUnsafe(want);
          const { bytesRead } = await fh.read(chunk, 0, want, null);
          if (bytesRead === 0) {
            return totalRead === 0
              ? ""
              : chunks.length === 1
                ? chunks[0]!.toString("utf8")
                : Buffer.concat(chunks, totalRead).toString("utf8");
          }
          totalRead += bytesRead;
          if (totalRead > limit) {
            return null;
          }
          chunks.push(bytesRead === want ? chunk : chunk.subarray(0, bytesRead));
        }
        return null;
      } finally {
        await fh.close();
      }
    };
    return retryDelaysMs.length > 0
      ? await withWindowsFsRetry(readOnce, retryDelaysMs)
      : await readOnce();
  } catch {
    return null;
  }
}

/**
 * Checks whether a regular file contains at least `minDecodedBytes` of actual readable payload
 * (immune to `+4096` DLP encryption headers that would falsely satisfy `statSync(path).size > 32`
 * on empty or `{}` files).
 */
export function hasSubstantialDecodedBytesSync(
  filePath: string,
  minDecodedBytes: number = 33,
  retryDelaysMs: readonly number[] = defaultFastStateRetryDelays(),
): boolean {
  if (!filePath || !Number.isFinite(minDecodedBytes) || minDecodedBytes <= 0) {
    return false;
  }
  if (process.platform === "win32" && isBlockedWindowsSpecialPath(filePath)) {
    return false;
  }
  const target = Math.max(1, Math.min(4096, Math.floor(minDecodedBytes)));
  const openFlags = fs.constants.O_RDONLY | (fs.constants.O_NONBLOCK ?? 0);
  try {
    const checkOnce = (): boolean => {
      const fd = fs.openSync(filePath, openFlags);
      try {
        const st = fs.fstatSync(fd);
        if (!st.isFile()) {
          return false;
        }
        const buf = Buffer.allocUnsafe(target);
        let offset = 0;
        while (offset < target) {
          let bytesRead = 0;
          try {
            bytesRead = fs.readSync(fd, buf, offset, target - offset, null);
          } catch (err) {
            if ((err as NodeJS.ErrnoException)?.code === "EINTR") {
              continue;
            }
            throw err;
          }
          if (bytesRead === 0) {
            return false;
          }
          offset += bytesRead;
        }
        return true;
      } finally {
        fs.closeSync(fd);
      }
    };
    return retryDelaysMs.length > 0
      ? withWindowsFsRetrySync(checkOnce, retryDelaysMs)
      : checkOnce();
  } catch {
    return false;
  }
}

/**
 * Primitive-based recursive removal (`readdirSync` + `unlinkSync` + `rmdirSync`) avoiding
 * Node 24 non-ASCII `%USERPROFILE%` `fs.rmSync(..., { recursive: true })` encoding issues (`audit/02` §1.5).
 */
export function safeRemoveRecursiveSync(targetPath: string): void {
  const resolved = path.resolve(targetPath);
  if (!fs.existsSync(resolved)) {
    return;
  }
  const stat = withWindowsFsRetrySync(() => fs.lstatSync(resolved));
  if (stat.isDirectory() && !stat.isSymbolicLink()) {
    const entries = withWindowsFsRetrySync(() => fs.readdirSync(resolved));
    for (const entry of entries) {
      safeRemoveRecursiveSync(path.join(resolved, entry));
    }
    withWindowsFsRetrySync(() => {
      if (fs.existsSync(resolved)) {
        fs.rmdirSync(resolved);
      }
    });
  } else {
    withWindowsFsRetrySync(() => {
      if (fs.existsSync(resolved)) {
        fs.unlinkSync(resolved);
      }
    });
  }
}

function isPureAscii(str: string): boolean {
  for (let i = 0; i < str.length; i++) {
    if (str.charCodeAt(i) > 127) {
      return false;
    }
  }
  return true;
}

/**
 * Resolves a direct binary `node.exe` executable suitable for `spawn(nodeExe, args, { shell: false })`.
 * Strictly rejects `.cmd` / `.bat` batch wrappers (like `agy-node.cmd`) and prefers pure-ASCII system paths
 * so child-process spawning never suffers `cmd.exe` escaping crashes under Chinese/special-char Windows usernames.
 */
export function resolveSafeNodeExecutable(options?: {
  execPathOverride?: string;
  envOverride?: NodeJS.ProcessEnv;
}): string {
  const env = options?.envOverride ?? process.env;
  const currentExec = options?.execPathOverride ?? process.execPath;

  const asciiCandidates: string[] = [];
  if (
    currentExec &&
    /node(?:\.exe)?$/i.test(path.basename(currentExec)) &&
    !/\.(?:cmd|bat)$/i.test(currentExec) &&
    isPureAscii(currentExec)
  ) {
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

  // Fallback to non-ASCII direct node.exe (still safe when invoked with `shell: false`, never `.cmd`)
  if (
    currentExec &&
    !/\.(?:cmd|bat)$/i.test(currentExec) &&
    fs.existsSync(currentExec)
  ) {
    return currentExec;
  }

  return process.platform === "win32" ? "node.exe" : "node";
}
