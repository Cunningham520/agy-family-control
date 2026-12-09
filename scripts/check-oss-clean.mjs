#!/usr/bin/env node
/**
 * 6-Rule Open-Source Cleanliness, Zero-PII, Domain Neutrality & Strict Plugin Gate (v0.4.0).
 *
 * Enforces:
 *   Rule 1: No local developer Windows/macOS user paths
 *           ([A-Z]:\Users\(?!Public|Default|<) or /Users/(?!shared|<))
 *   Rule 2: No non-example email addresses
 *           (only @example.com, @example.org, @users.noreply.github.com allowed)
 *   Rule 3: Domain neutrality & optional local blocklist
 *           - Irreversible SHA-256 domain checks (zero hardcoded private fragments in source)
 *           - Optional git-ignored `.local-ops/oss-blocklist.txt` (or `--blocklist <path>`)
 *           - Non-placeholder `*.cloudflareaccess.com` / `*.workers.dev` URLs
 *           - Non-example `DASHBOARD_HOST` / `AGENT_API_HOST` / `routes[].pattern` in `wrangler.*`
 *   Rule 4: No OAuth / API / JWT / PEM / Telegram Bot token literals
 *   Rule 5: No non-zero `database_id` UUIDs or non-zero `CF_ACCESS_AUD` in `wrangler.*`
 *           and no tracked/unignored `.db` / `.sqlite` / real `wrangler.jsonc` files
 *   Rule 6: Runs `agy.exe plugin validate --strict` (when present on Windows)
 *           and asserts exit code 0 AND zero warning symbols (⚠)
 */

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = resolve(__dirname, '..');

const IGNORED_DIRS = new Set([
  '.git',
  'node_modules',
  '.pnpm-store',
  '.wrangler',
  'private-ops',
  '.local-ops',
]);

const TEXT_EXTENSIONS = new Set([
  '.md',
  '.json',
  '.jsonc',
  '.ts',
  '.tsx',
  '.mts',
  '.cts',
  '.js',
  '.mjs',
  '.cjs',
  '.ps1',
  '.sh',
  '.yml',
  '.yaml',
  '.sql',
  '.html',
  '.css',
  '.svg',
  '.txt',
  '.toml',
]);

const TEXT_BASENAMES = new Set(['LICENSE', '.gitignore', '.gitattributes']);

const ZERO_UUID = '00000000-0000-0000-0000-000000000000';
const ZERO_AUD_64 = '0'.repeat(64);
const DOMAIN_HASH_PREFIX = 'agy-oss-domain-v1:';

// Irreversible salted SHA-256 hashes of eTLD+1 roots (zero private domain fragments in public source).
const LEGACY_DOMAIN_HASHES = new Set([
  '1bd0090525e2a650762d162b9e915cdde6d4f2d894b121eaefba748478fcf18b',
]);

const PRIVATE_DOMAIN_HASHES = new Set([
  'd9bcb1237c8486b395a903463a5b3a6a94e8acc11d1c74e2fd71681c6cd79413',
  'b3870af4b41e4da5a580785830c9af5143000ba982f1381c0b8567065aa203b7',
]);

const TOKEN_SIGNATURES = [
  { label: 'Google OAuth Access Token', literal: ['ya29', '.'].join('') },
  { label: 'Google OAuth Refresh Token', literal: ['1//', '0'].join('') },
  { label: 'Google Cloud API Key', literal: ['AIza', 'Sy'].join('') },
  { label: 'GitHub Classic PAT', literal: ['ghp', '_'].join('') },
  { label: 'GitHub Fine-Grained PAT', literal: ['github_pat', '_'].join('') },
  { label: 'Cloudflare User Token', literal: ['cfut', '_'].join('') },
  { label: 'Cloudflare Account Token', literal: ['cfat', '_'].join('') },
  { label: 'Encoded JWT Header', literal: ['eyJhbG', 'ciOi'].join('') },
  { label: 'PEM Private Key Block', literal: ['PRIVATE ', 'KEY-----'].join('') },
];

const TELEGRAM_BOT_TOKEN_RE = /\b\d{8,11}:AA[A-Za-z0-9_-]{30,}\b/g;

const ALLOWED_EMAIL_EXACT_DOMAINS = new Set([
  'example.com',
  'example.org',
  'example.net',
  'example.test',
  'users.noreply.github.com',
]);

function isAllowedEmailDomain(domain) {
  const lower = String(domain).trim().toLowerCase();
  if (ALLOWED_EMAIL_EXACT_DOMAINS.has(lower)) return true;
  if (
    lower.endsWith('.example.com') ||
    lower.endsWith('.example.org') ||
    lower.endsWith('.example.net') ||
    lower.endsWith('.example.test')
  ) {
    return true;
  }
  return false;
}

const OWNER_RUNBOOK_ALLOWED_PREFIXES = [
  'docs/01',
  'docs/03',
  'audit/03',
  'audit/04',
];

const FORBIDDEN_DB_OR_SECRET_FILE_RE = /\.(?:db|db-wal|db-shm|db-journal|sqlite|sqlite3)$/i;
const FORBIDDEN_REAL_WRANGLER_BASENAMES = new Set([
  'wrangler.jsonc',
  'wrangler.json',
  'wrangler.toml',
]);

const WIN_USER_PATH_RE = new RegExp(
  '[A-Z]:(?:\\\\+|\\/+)' +
    'Users' +
    '(?:\\\\+|\\/+)' +
    '(?!Public(?:[\\\\/]|$|\\b)|Default(?:[\\\\/]|$|\\b)|<)' +
    '[^\\s\\\\/:*?"<>|\'`$%{}()[\\],;]+',
  'g'
);

const MAC_USER_PATH_RE = new RegExp(
  '(?<![A-Za-z0-9_.-])\\/Users\\/' +
    '(?!shared(?:[\\\\/]|$|\\b)|Shared(?:[\\\\/]|$|\\b)|<)' +
    '[^\\s\\\\/:*?"<>|\'`$%{}()[\\],;]+',
  'g'
);

const EMAIL_RE = /(?<![A-Za-z0-9._%+-])([A-Za-z0-9._%+-]+@([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}))\b/g;
const HOSTNAME_TOKEN_RE = /\b([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+)\b/gi;
const CF_ACCESS_DOMAIN_RE = /\b([A-Za-z0-9-]+)\.cloudflareaccess\.com\b/gi;
const WORKERS_DEV_URL_RE = /https?:\/\/([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+)\.workers\.dev\b/gi;

function hashDomainLabel(domain) {
  return createHash('sha256')
    .update(`${DOMAIN_HASH_PREFIX}${String(domain).trim().toLowerCase()}`)
    .digest('hex');
}

function toPosixPath(relPath) {
  return relPath.replace(/\\/g, '/');
}

function isAllowedOwnerRunbookFile(posixRelPath) {
  return OWNER_RUNBOOK_ALLOWED_PREFIXES.some(
    (prefix) =>
      posixRelPath === prefix ||
      posixRelPath.startsWith(`${prefix}-`) ||
      posixRelPath.startsWith(`${prefix}.`) ||
      posixRelPath.startsWith(`${prefix}/`)
  );
}

function isLegacyDomainAllowedFile(posixRelPath) {
  return (
    posixRelPath === 'audit/01' ||
    posixRelPath.startsWith('audit/01-') ||
    posixRelPath.startsWith('audit/01.') ||
    posixRelPath.startsWith('audit/01/')
  );
}

function isNeutralExampleHostname(host) {
  const lower = String(host).trim().toLowerCase();
  if (!lower) return true;
  if (lower === 'localhost' || lower === '127.0.0.1') return true;
  if (
    lower === 'example.com' ||
    lower.endsWith('.example.com') ||
    lower === 'example.org' ||
    lower.endsWith('.example.org') ||
    lower === 'example.net' ||
    lower.endsWith('.example.net')
  ) {
    return true;
  }
  return false;
}

function loadOptionalLocalBlocklist(rootDir, explicitBlocklistPath, extraDomains) {
  const blocked = new Set();
  const addDomain = (raw) => {
    const cleaned = String(raw)
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/\/.*$/, '')
      .replace(/^\*\./, '')
      .replace(/^\./, '');
    if (cleaned && cleaned.includes('.')) {
      blocked.add(cleaned);
    }
  };

  if (Array.isArray(extraDomains)) {
    for (const d of extraDomains) addDomain(d);
  }

  const candidateFiles = [];
  if (explicitBlocklistPath) {
    candidateFiles.push(resolve(explicitBlocklistPath));
  }
  if (process.env.AGY_OSS_BLOCKLIST_FILE) {
    candidateFiles.push(resolve(process.env.AGY_OSS_BLOCKLIST_FILE));
  }
  candidateFiles.push(join(rootDir, '.local-ops', 'oss-blocklist.txt'));
  candidateFiles.push(join(rootDir, 'private-ops', 'oss-blocklist.txt'));

  for (const filePath of candidateFiles) {
    if (!existsSync(filePath)) continue;
    try {
      const lines = readFileSync(filePath, 'utf8').split(/\r?\n/);
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        addDomain(trimmed);
      }
    } catch {
      // Ignore unreadable optional local blocklist
    }
  }
  return blocked;
}

function collectRepoFiles(dir, out = []) {
  const entries = readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (IGNORED_DIRS.has(entry.name)) {
      continue;
    }
    const fullPath = join(dir, entry.name);
    if (entry.isSymbolicLink()) {
      continue;
    }
    if (entry.isDirectory()) {
      collectRepoFiles(fullPath, out);
    } else if (entry.isFile()) {
      out.push(fullPath);
    }
  }
  return out;
}

function loadRootGitignoreRules(rootDir) {
  const gitignorePath = join(rootDir, '.gitignore');
  if (!existsSync(gitignorePath)) {
    return new Set();
  }
  try {
    const lines = readFileSync(gitignorePath, 'utf8')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0 && !l.startsWith('#'))
      .map((l) => l.replace(/^\/+/, '').replace(/\/+$/, ''));
    return new Set(lines);
  } catch {
    return new Set();
  }
}

function isUntrackedGitignoredLocalFile(posixRelPath, baseName, trackedSet, gitignoreRules) {
  if (trackedSet.has(posixRelPath)) {
    return false;
  }
  if (gitignoreRules.size === 0) {
    return false;
  }
  if (gitignoreRules.has(posixRelPath) || gitignoreRules.has(baseName)) {
    return true;
  }
  if (
    baseName.endsWith('.local.md') &&
    (gitignoreRules.has('*.local.md') || gitignoreRules.has('**/*.local.md'))
  ) {
    return true;
  }
  if (
    (baseName === '.dev.vars' || baseName.startsWith('.dev.vars.')) &&
    (gitignoreRules.has('.dev.vars') || gitignoreRules.has('.dev.vars.*'))
  ) {
    return true;
  }
  return false;
}

function collectGitTrackedFiles(rootDir) {
  if (!existsSync(join(rootDir, '.git'))) {
    return [];
  }
  const res = spawnSync('git', ['ls-files'], {
    cwd: rootDir,
    encoding: 'utf8',
    shell: false,
    windowsHide: true,
  });
  if (res.status !== 0 || typeof res.stdout !== 'string') {
    return [];
  }
  return res.stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function isScannableTextFile(fullPath) {
  const base = basename(fullPath);
  const ext = extname(fullPath).toLowerCase();
  if (TEXT_BASENAMES.has(base) || TEXT_EXTENSIONS.has(ext) || base.startsWith('wrangler.')) {
    return true;
  }
  try {
    const stat = statSync(fullPath);
    if (stat.size > 2 * 1024 * 1024) return false;
    const sample = readFileSync(fullPath);
    return !sample.includes(0);
  } catch {
    return false;
  }
}

function lineNumberAt(text, index) {
  let line = 1;
  for (let i = 0; i < index && i < text.length; i++) {
    if (text.charCodeAt(i) === 10) line++;
  }
  return line;
}

function scanDatabaseIdsAndWranglerVars(text, posixRelPath, isWranglerFile, violations) {
  const dbIdRegex = /["']?database_id["']?\s*[:=]\s*["']([^"'\r\n]+)["']/gi;
  let match;
  while ((match = dbIdRegex.exec(text)) !== null) {
    const value = match[1].trim();
    const isUuidLike = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
    if (isWranglerFile) {
      if (value !== ZERO_UUID) {
        violations.push({
          rule: 'Rule 5 (Wrangler/DB Hygiene)',
          file: posixRelPath,
          line: lineNumberAt(text, match.index),
          detail: `Non-zero database_id '${value}' in ${posixRelPath} (must be '${ZERO_UUID}')`,
        });
      }
    } else if (isUuidLike && value.toLowerCase() !== ZERO_UUID) {
      violations.push({
        rule: 'Rule 5 (Wrangler/DB Hygiene)',
        file: posixRelPath,
        line: lineNumberAt(text, match.index),
        detail: `Non-zero database_id UUID '${value}' found in ${posixRelPath}`,
      });
    }
  }

  if (isWranglerFile) {
    const audRegex = /["']?CF_ACCESS_AUD["']?\s*[:=]\s*["']([^"'\r\n]+)["']/gi;
    while ((match = audRegex.exec(text)) !== null) {
      const val = match[1].trim();
      if (val !== ZERO_AUD_64) {
        violations.push({
          rule: 'Rule 5 (Wrangler/DB Hygiene)',
          file: posixRelPath,
          line: lineNumberAt(text, match.index),
          detail: `Non-placeholder CF_ACCESS_AUD in ${posixRelPath} (must be 64 zeros)`,
        });
      }
    }

    const hostVarRegex = /["']?(DASHBOARD_HOST|AGENT_API_HOST|pattern)["']?\s*[:=]\s*["']([^"'\r\n]+)["']/gi;
    while ((match = hostVarRegex.exec(text)) !== null) {
      const key = match[1];
      const hostVal = match[2].trim();
      if (hostVal.includes('.') && !isNeutralExampleHostname(hostVal)) {
        violations.push({
          rule: 'Rule 3 (Domain Neutrality)',
          file: posixRelPath,
          line: lineNumberAt(text, match.index),
          detail: `Non-example hostname '${hostVal}' in ${key} inside ${posixRelPath} (use *.example.com / *.example.org)`,
        });
      }
    }
  }
}

export function resolveDefaultAgyExecutable(env = process.env) {
  if (process.platform !== 'win32') return null;
  const localAppData = typeof env.LOCALAPPDATA === 'string' ? env.LOCALAPPDATA.trim() : '';
  if (!localAppData) return null;
  const candidate = join(localAppData, 'agy', 'bin', 'agy.exe');
  return existsSync(candidate) ? candidate : null;
}

/**
 * Runs all 6 OSS cleanliness gates against `rootDir`.
 */
export function runOssCleanCheck({
  rootDir = DEFAULT_ROOT,
  allowOwnerRunbook = false,
  skipAgyValidate = false,
  agyExePath = resolveDefaultAgyExecutable(),
  blocklistPath = null,
  blocklistDomains = [],
} = {}) {
  const resolvedRoot = resolve(rootDir);
  const violations = [];
  const localBlocklist = loadOptionalLocalBlocklist(resolvedRoot, blocklistPath, blocklistDomains);

  // Check git-tracked filenames first (catches git-tracked .db / .sqlite / wrangler.jsonc / private-ops even if in IGNORED_DIRS)
  const trackedRelFiles = collectGitTrackedFiles(resolvedRoot);
  const trackedRelSet = new Set(trackedRelFiles.map(toPosixPath));
  const gitignoreRules = loadRootGitignoreRules(resolvedRoot);
  const seenForbiddenFileSet = new Set();
  for (const posixRel of trackedRelSet) {
    const baseLower = basename(posixRel).toLowerCase();
    if (
      posixRel.startsWith('private-ops/') ||
      posixRel.startsWith('.local-ops/') ||
      baseLower.endsWith('.local.md')
    ) {
      seenForbiddenFileSet.add(posixRel);
      violations.push({
        rule: 'Rule 5 (Wrangler/DB Hygiene)',
        file: posixRel,
        line: 1,
        detail: `Private local-only ops file must NEVER be tracked in git: ${posixRel}`,
      });
      continue;
    }
    if (FORBIDDEN_DB_OR_SECRET_FILE_RE.test(baseLower) || FORBIDDEN_REAL_WRANGLER_BASENAMES.has(baseLower)) {
      seenForbiddenFileSet.add(posixRel);
      violations.push({
        rule: 'Rule 5 (Wrangler/DB Hygiene)',
        file: posixRel,
        line: 1,
        detail: `Forbidden database or private Wrangler config tracked in git: ${posixRel}`,
      });
    }
  }

  const allFiles = collectRepoFiles(resolvedRoot);
  const diskFileSet = new Set(allFiles.map((f) => toPosixPath(relative(resolvedRoot, f))));
  for (const posixRel of trackedRelSet) {
    if (!diskFileSet.has(posixRel)) {
      const candidateFull = join(resolvedRoot, posixRel);
      if (existsSync(candidateFull)) {
        allFiles.push(candidateFull);
      }
    }
  }

  for (const fullPath of allFiles) {
    const posixRel = toPosixPath(relative(resolvedRoot, fullPath));
    const base = basename(posixRel);
    const baseLower = base.toLowerCase();

    // Skip untracked local-only files explicitly ignored by root .gitignore (e.g. packages/cf-hub/wrangler.jsonc, *.local.md)
    if (isUntrackedGitignoredLocalFile(posixRel, base, trackedRelSet, gitignoreRules)) {
      continue;
    }

    // Rule 5a: Prohibited .db / .sqlite / unignored wrangler.jsonc files on disk
    if (
      !seenForbiddenFileSet.has(posixRel) &&
      (FORBIDDEN_DB_OR_SECRET_FILE_RE.test(baseLower) || FORBIDDEN_REAL_WRANGLER_BASENAMES.has(baseLower))
    ) {
      violations.push({
        rule: 'Rule 5 (Wrangler/DB Hygiene)',
        file: posixRel,
        line: 1,
        detail: `Forbidden database or non-example Wrangler config file present in repository: ${posixRel}`,
      });
      continue;
    }

    if (!isScannableTextFile(fullPath)) {
      continue;
    }

    let text = '';
    try {
      text = readFileSync(fullPath, 'utf8');
    } catch {
      continue;
    }

    // Rule 1: Windows & macOS developer user paths
    WIN_USER_PATH_RE.lastIndex = 0;
    let m;
    while ((m = WIN_USER_PATH_RE.exec(text)) !== null) {
      violations.push({
        rule: 'Rule 1 (Local User Paths)',
        file: posixRel,
        line: lineNumberAt(text, m.index),
        detail: `Local Windows user path literal detected: '${m[0]}'`,
      });
    }

    MAC_USER_PATH_RE.lastIndex = 0;
    while ((m = MAC_USER_PATH_RE.exec(text)) !== null) {
      violations.push({
        rule: 'Rule 1 (Local User Paths)',
        file: posixRel,
        line: lineNumberAt(text, m.index),
        detail: `Local macOS user path literal detected: '${m[0]}'`,
      });
    }

    // Rule 2: Non-example emails
    EMAIL_RE.lastIndex = 0;
    while ((m = EMAIL_RE.exec(text)) !== null) {
      const fullEmail = m[1];
      const domain = m[2].toLowerCase();
      if (!isAllowedEmailDomain(domain)) {
        violations.push({
          rule: 'Rule 2 (Email Neutrality)',
          file: posixRel,
          line: lineNumberAt(text, m.index),
          detail: `Non-example email address detected: '${fullEmail}'`,
        });
      }
    }

    // Rule 3: Domain neutrality via SHA-256 eTLD+1 checks + optional local blocklist + CF Access / workers.dev
    const legacyAllowedHere = isLegacyDomainAllowedFile(posixRel);
    const ownerDomainAllowedHere = allowOwnerRunbook && isAllowedOwnerRunbookFile(posixRel);

    HOSTNAME_TOKEN_RE.lastIndex = 0;
    while ((m = HOSTNAME_TOKEN_RE.exec(text)) !== null) {
      const host = m[1].toLowerCase();
      const parts = host.split('.');
      if (parts.length < 2) continue;
      const tld = parts[parts.length - 1];
      if (!/^[a-z]{2,24}$/.test(tld)) continue;
      const etldPlusOne = parts.slice(-2).join('.');
      const etldHash = hashDomainLabel(etldPlusOne);

      if (!legacyAllowedHere && LEGACY_DOMAIN_HASHES.has(etldHash)) {
        violations.push({
          rule: 'Rule 3 (Domain Neutrality)',
          file: posixRel,
          line: lineNumberAt(text, m.index),
          detail: `Legacy deployment domain '${host}' is forbidden outside audit/01`,
        });
        continue;
      }

      if (!ownerDomainAllowedHere && PRIVATE_DOMAIN_HASHES.has(etldHash)) {
        violations.push({
          rule: 'Rule 3 (Domain Neutrality)',
          file: posixRel,
          line: lineNumberAt(text, m.index),
          detail: `Private deployment domain '${host}' is forbidden${allowOwnerRunbook ? ' outside docs/01, docs/03, audit/03, audit/04' : ''}`,
        });
        continue;
      }

      if (localBlocklist.size > 0 && !ownerDomainAllowedHere) {
        let matchedBlocked = null;
        for (const blocked of localBlocklist) {
          if (host === blocked || host.endsWith(`.${blocked}`)) {
            matchedBlocked = blocked;
            break;
          }
        }
        if (matchedBlocked) {
          violations.push({
            rule: 'Rule 3 (Domain Neutrality)',
            file: posixRel,
            line: lineNumberAt(text, m.index),
            detail: `Domain '${host}' matched local OSS blocklist entry '${matchedBlocked}'`,
          });
        }
      }
    }

    CF_ACCESS_DOMAIN_RE.lastIndex = 0;
    while ((m = CF_ACCESS_DOMAIN_RE.exec(text)) !== null) {
      const teamSlug = m[1].toLowerCase();
      if (teamSlug !== 'your-team' && teamSlug !== 'example' && teamSlug !== 'example-team') {
        violations.push({
          rule: 'Rule 3 (Domain Neutrality)',
          file: posixRel,
          line: lineNumberAt(text, m.index),
          detail: `Non-placeholder Cloudflare Access team domain detected: '${m[0]}'`,
        });
      }
    }

    WORKERS_DEV_URL_RE.lastIndex = 0;
    while ((m = WORKERS_DEV_URL_RE.exec(text)) !== null) {
      const sub = m[1].toLowerCase();
      if (!sub.includes('example')) {
        violations.push({
          rule: 'Rule 3 (Domain Neutrality)',
          file: posixRel,
          line: lineNumberAt(text, m.index),
          detail: `Live *.workers.dev deployment URL detected: '${m[0]}'`,
        });
      }
    }

    // Rule 4: OAuth / API / JWT / PEM / Telegram Bot token literals
    for (const sig of TOKEN_SIGNATURES) {
      let searchFrom = 0;
      while (true) {
        const idx = text.indexOf(sig.literal, searchFrom);
        if (idx === -1) break;
        violations.push({
          rule: 'Rule 4 (Zero Secret Literals)',
          file: posixRel,
          line: lineNumberAt(text, idx),
          detail: `Forbidden ${sig.label} prefix '${sig.literal}' detected`,
        });
        searchFrom = idx + sig.literal.length;
      }
    }

    TELEGRAM_BOT_TOKEN_RE.lastIndex = 0;
    while ((m = TELEGRAM_BOT_TOKEN_RE.exec(text)) !== null) {
      violations.push({
        rule: 'Rule 4 (Zero Secret Literals)',
        file: posixRel,
        line: lineNumberAt(text, m.index),
        detail: 'Forbidden Telegram Bot token literal detected',
      });
    }

    // Rule 5b: Non-zero database_id UUIDs / non-placeholder Wrangler vars
    const isWranglerTemplate = baseLower.startsWith('wrangler.');
    const isConfigFile =
      isWranglerTemplate || baseLower.endsWith('.json') || baseLower.endsWith('.jsonc') || baseLower.endsWith('.toml');
    if (isConfigFile) {
      scanDatabaseIdsAndWranglerVars(text, posixRel, isWranglerTemplate, violations);
    }
  }

  // Rule 6: Official Antigravity CLI strict plugin validation (0 errors, 0 warnings)
  let agyValidation = {
    executed: false,
    exitCode: 0,
    output: '',
  };

  const manifestPath = join(resolvedRoot, 'plugin.json');
  if (!skipAgyValidate && agyExePath && existsSync(agyExePath) && existsSync(manifestPath)) {
    const res = spawnSync(agyExePath, ['plugin', 'validate', resolvedRoot, '--strict'], {
      cwd: resolvedRoot,
      encoding: 'utf8',
      shell: false,
      windowsHide: true,
    });
    const combinedOutput = `${res.stdout || ''}${res.stderr || ''}`.trim();
    const exitCode = typeof res.status === 'number' ? res.status : 1;
    const hasWarningSymbol = combinedOutput.includes('\u26A0');

    agyValidation = {
      executed: true,
      exitCode,
      output: combinedOutput,
    };

    if (exitCode !== 0 || hasWarningSymbol) {
      violations.push({
        rule: 'Rule 6 (agy plugin validate --strict)',
        file: 'plugin.json',
        line: 1,
        detail: `agy.exe plugin validate --strict failed (exit=${exitCode}, warnings=${hasWarningSymbol}):\n${combinedOutput}`,
      });
    }
  }

  return {
    ok: violations.length === 0,
    scannedFiles: allFiles.length,
    allowOwnerRunbook,
    agyValidation,
    violations,
  };
}

function parseCliArgs(argv) {
  let rootDir = DEFAULT_ROOT;
  let allowOwnerRunbook = false;
  let skipAgyValidate = false;
  let jsonOutput = false;
  let blocklistPath = null;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--allow-owner-runbook') {
      allowOwnerRunbook = true;
    } else if (arg === '--skip-agy-validate') {
      skipAgyValidate = true;
    } else if (arg === '--json') {
      jsonOutput = true;
    } else if (arg === '--blocklist' && argv[i + 1]) {
      blocklistPath = resolve(argv[i + 1]);
      i++;
    } else if (arg.startsWith('--blocklist=')) {
      blocklistPath = resolve(arg.slice('--blocklist='.length));
    } else if (arg === '--root' && argv[i + 1]) {
      rootDir = resolve(argv[i + 1]);
      i++;
    } else if (arg.startsWith('--root=')) {
      rootDir = resolve(arg.slice('--root='.length));
    }
  }
  return { rootDir, allowOwnerRunbook, skipAgyValidate, jsonOutput, blocklistPath };
}

const isDirectCli = (() => {
  if (!process.argv[1]) return false;
  return resolve(fileURLToPath(import.meta.url)).toLowerCase() === resolve(process.argv[1]).toLowerCase();
})();

if (isDirectCli) {
  const opts = parseCliArgs(process.argv.slice(2));
  const report = runOssCleanCheck(opts);

  if (opts.jsonOutput) {
    console.log(JSON.stringify(report, null, 2));
  } else if (report.ok) {
    console.log(
      `[check-oss-clean] PASS: Scanned ${report.scannedFiles} files` +
        (report.agyValidation.executed ? ' + agy.exe plugin validate --strict (0 errors, 0 warnings)' : '') +
        (report.allowOwnerRunbook ? ' [mode: --allow-owner-runbook]' : ' [mode: strict-public]')
    );
  } else {
    console.error(`[check-oss-clean] FAIL: ${report.violations.length} violation(s) detected:`);
    for (const v of report.violations) {
      console.error(`  - [${v.rule}] ${v.file}:${v.line} -> ${v.detail}`);
    }
  }

  process.exit(report.ok ? 0 : 1);
}
