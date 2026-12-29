import {
  type Env,
  PIN_PBKDF2_ITERATIONS,
  UuidLikeSchema,
  base64OrUrlToBytes,
  bytesToBase64Url,
  bytesToHex,
  getNowMs,
  hexToBytes,
  hmacSha256Bytes,
  hmacSha256Hex,
  sha256Hex,
  timingSafeEqualBytes,
  timingSafeEqualStrings,
  toArrayBuffer,
  utf8Bytes,
} from "./types.ts";

interface JwtHeader {
  alg?: unknown;
  kid?: unknown;
  typ?: unknown;
}

interface JwtPayload {
  aud?: unknown;
  iss?: unknown;
  email?: unknown;
  sub?: unknown;
  exp?: unknown;
  iat?: unknown;
  nbf?: unknown;
}

interface JwkRsaKey extends JsonWebKey {
  kid?: string;
  kty?: string;
  alg?: string;
  use?: string;
  n?: string;
  e?: string;
}

interface JwksCacheEntry {
  fetchedAtMs: number;
  keysByKid: Map<string, CryptoKey>;
}

const JWKS_CACHE_TTL_MS = 10 * 60_000; // 10 minutes
const jwksIsolateCache = new Map<string, JwksCacheEntry>();

function normalizeTeamIssuer(rawTeamDomain: string): string | null {
  const trimmed = rawTeamDomain.trim().replace(/\/+$/g, "");
  if (!trimmed) return null;
  if (trimmed.startsWith("https://")) {
    return trimmed;
  }
  if (trimmed.startsWith("http://")) {
    return null; // Access issuer MUST be HTTPS
  }
  return `https://${trimmed}`;
}

function decodeJwtJsonPart<T>(b64Url: string): T | null {
  const bytes = base64OrUrlToBytes(b64Url);
  if (!bytes) return null;
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

async function loadCloudflareAccessKeys(
  issuer: string,
  nowMs: number,
  forceRefresh: boolean,
  customFetcher?: (url: string) => Promise<Response>,
): Promise<Map<string, CryptoKey> | null> {
  const cached = jwksIsolateCache.get(issuer);
  if (
    !forceRefresh &&
    cached &&
    nowMs - cached.fetchedAtMs < JWKS_CACHE_TTL_MS
  ) {
    return cached.keysByKid;
  }

  const certsUrl = `${issuer}/cdn-cgi/access/certs`;
  let resp: Response;
  try {
    resp = customFetcher
      ? await customFetcher(certsUrl)
      : await fetch(certsUrl, {
          method: "GET",
          redirect: "error",
          headers: { Accept: "application/json" },
        });
  } catch {
    return cached ? cached.keysByKid : null;
  }

  if (!resp.ok) {
    return cached ? cached.keysByKid : null;
  }

  let body: { keys?: unknown };
  try {
    body = (await resp.json()) as { keys?: unknown };
  } catch {
    return null;
  }

  if (!Array.isArray(body.keys)) {
    return null;
  }

  const keysByKid = new Map<string, CryptoKey>();
  for (const rawKey of body.keys) {
    if (!rawKey || typeof rawKey !== "object") continue;
    const jwk = rawKey as JwkRsaKey;
    if (jwk.kty !== "RSA" || typeof jwk.kid !== "string" || !jwk.kid) {
      continue;
    }
    try {
      const imported = await crypto.subtle.importKey(
        "jwk",
        jwk,
        { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
        false,
        ["verify"],
      );
      keysByKid.set(jwk.kid, imported);
    } catch {
      // Skip non-RS256 keys (e.g. EC keys if any)
    }
  }

  if (keysByKid.size === 0) {
    return null;
  }

  jwksIsolateCache.set(issuer, {
    fetchedAtMs: nowMs,
    keysByKid,
  });
  return keysByKid;
}

export function clearJwksCacheForTests(): void {
  jwksIsolateCache.clear();
}

export interface AuthenticatedDashboardMember {
  kind: "member";
  validUntilMs?: number;
  familyId: string;
  accountBlindId: string;
  role: "admin" | "member";
  accessPolicy: "authorized" | "restricted" | null;
  authScope: "cloudflare_access_jwt" | "admin_token" | "owner_key" | "family_key";
  loginHashHex: string;
}

export interface BootstrapAdminCandidate {
  kind: "bootstrap_needed";
  loginHashHex: string;
}

export type DashboardAuthOutcome =
  | {
      ok: true;
      principal: AuthenticatedDashboardMember | BootstrapAdminCandidate;
      authMode:
        | "cloudflare_access_jwt"
        | "admin_token"
        | "owner_key"
        | "family_key";
    }
  | {
      ok: false;
      status: 400 | 401 | 403 | 404 | 500;
      errorCode:
        | "server_misconfigured"
        | "cloudflare_access_edge_required"
        | "missing_access_jwt"
        | "admin_token_required"
        | "invalid_admin_token"
        | "invalid_family_id"
        | "family_not_found"
        | "invalid_family_key_proof"
        | "invalid_owner_key_proof"
        | "invalid_access_jwt"
        | "access_aud_mismatch"
        | "access_jwt_expired"
        | "access_jwks_unavailable"
        | "access_member_not_authorized";
    };

export function getAllServerAccessPeppers(env: Pick<Env, "SERVER_ACCESS_PEPPER" | "LEGACY_SERVER_ACCESS_PEPPERS">): string[] {
  const primary = env.SERVER_ACCESS_PEPPER?.trim() ?? "";
  if (primary.length < 16) return [];
  const seen = new Set<string>([primary]);
  const out = [primary];
  const rawLegacy = env.LEGACY_SERVER_ACCESS_PEPPERS?.trim() ?? "";
  if (rawLegacy) {
    for (const part of rawLegacy.split(",")) {
      const p = part.trim();
      if (p.length >= 16 && !seen.has(p)) {
        seen.add(p);
        out.push(p);
        if (out.length >= 9) break;
      }
    }
  }
  return out;
}

export function isCloudflareAccessJwtConfigured(env: Env): boolean {
  const expectedAud = env.CF_ACCESS_AUD?.trim() ?? "";
  const issuer = normalizeTeamIssuer(env.CF_ACCESS_TEAM_DOMAIN ?? "");
  return Boolean(expectedAud && !/^0+$/.test(expectedAud) && issuer);
}

export function isDashboardAdminTokenConfigured(env: Env): boolean {
  const tok = env.DASHBOARD_ADMIN_TOKEN?.trim() ?? "";
  return tok.length >= 24;
}

export function isCloudflareAccessEdgeRequired(env: Env): boolean {
  return (
    (env.REQUIRE_CLOUDFLARE_ACCESS_EDGE ?? "").trim().toLowerCase() === "true"
  );
}

/**
 * Resolves a deterministic, non-drifting admin principal for `admin_token` and
 * `owner_key` sessions (fixing B-16 where `ORDER BY updated_at_ms ASC` drifted on edits).
 * Prefers `families.owner_account_blind_id` when present, falling back to
 * deterministic `ORDER BY account_blind_id ASC`.
 */
async function resolveStableFamilyAdmin(
  db: D1Database,
  familyId?: string,
  nowMs?: number,
): Promise<{
  account_blind_id: string;
  family_id: string;
  access_policy: "authorized" | "restricted";
} | null> {
  // 1. Try explicit owner_account_blind_id (0003+ migration; v0.5.0 decouples role='admin' from access_policy)
  try {
    const ownerQuery = familyId
      ? db
          .prepare(
            `SELECT a.account_blind_id, a.family_id, a.access_policy
             FROM families f
             JOIN family_accounts a
               ON a.family_id = f.family_id AND a.account_blind_id = f.owner_account_blind_id
             WHERE f.family_id = ?
               AND a.role = 'admin'
               AND a.status = 'active'
               AND (a.expires_at_ms IS NULL OR a.expires_at_ms > ?)
             LIMIT 1`,
          )
          .bind(familyId, nowMs ?? Date.now())
      : db
          .prepare(
            `SELECT a.account_blind_id, a.family_id, a.access_policy
             FROM families f
             JOIN family_accounts a
               ON a.family_id = f.family_id AND a.account_blind_id = f.owner_account_blind_id
             WHERE a.role = 'admin'
               AND a.status = 'active'
               AND (a.expires_at_ms IS NULL OR a.expires_at_ms > ?)
             LIMIT 1`,
          )
          .bind(nowMs ?? Date.now());
    const ownerRow = await ownerQuery.first<{
      account_blind_id: string;
      family_id: string;
      access_policy: "authorized" | "restricted";
    }>();
    if (ownerRow) return ownerRow;
  } catch {
    // Pre-0003 schema: fall through to deterministic admin lookup
  }

  // 2. Deterministic active admin lookup (with 0003 status check; allowed even when restricted!)
  try {
    const q = familyId
      ? db
          .prepare(
            `SELECT account_blind_id, family_id, access_policy
             FROM family_accounts
             WHERE family_id = ?
               AND role = 'admin'
               AND status = 'active'
               AND (expires_at_ms IS NULL OR expires_at_ms > ?)
             ORDER BY account_blind_id ASC
             LIMIT 1`,
          )
          .bind(familyId, nowMs ?? Date.now())
      : db
          .prepare(
            `SELECT account_blind_id, family_id, access_policy
             FROM family_accounts
             WHERE role = 'admin'
               AND status = 'active'
               AND (expires_at_ms IS NULL OR expires_at_ms > ?)
             ORDER BY account_blind_id ASC
             LIMIT 1`,
          )
          .bind(nowMs ?? Date.now());
    const row = await q.first<{
      account_blind_id: string;
      family_id: string;
      access_policy: "authorized" | "restricted";
    }>();
    if (row) return row;
  } catch {
    // Pre-0003 schema fallback without status/expires_at_ms columns
  }

  const fallbackQuery = familyId
    ? db
        .prepare(
          `SELECT account_blind_id, family_id, access_policy
           FROM family_accounts
           WHERE family_id = ? AND role = 'admin'
           ORDER BY account_blind_id ASC
           LIMIT 1`,
        )
        .bind(familyId)
    : db.prepare(
        `SELECT account_blind_id, family_id, access_policy
         FROM family_accounts
         WHERE role = 'admin'
         ORDER BY account_blind_id ASC
         LIMIT 1`,
      );
  return await fallbackQuery.first<{
    account_blind_id: string;
    family_id: string;
    access_policy: "authorized" | "restricted";
  }>();
}

async function verifyCloudflareAccessJwtAssertion(
  jwtAssertion: string,
  env: Env,
): Promise<
  | { ok: true; normalizedEmail: string }
  | {
      ok: false;
      status: 401 | 403;
      errorCode:
        | "invalid_access_jwt"
        | "access_aud_mismatch"
        | "access_jwt_expired"
        | "access_jwks_unavailable";
    }
> {
  if (!isCloudflareAccessJwtConfigured(env)) {
    return { ok: false, status: 401, errorCode: "invalid_access_jwt" };
  }

  const expectedAud = env.CF_ACCESS_AUD!.trim();
  const issuer = normalizeTeamIssuer(env.CF_ACCESS_TEAM_DOMAIN ?? "")!;

  const segments = jwtAssertion.split(".");
  if (segments.length !== 3) {
    return { ok: false, status: 401, errorCode: "invalid_access_jwt" };
  }

  const [headerB64, payloadB64, sigB64] = segments as [string, string, string];
  const header = decodeJwtJsonPart<JwtHeader>(headerB64);
  const payload = decodeJwtJsonPart<JwtPayload>(payloadB64);
  const sigBytes = base64OrUrlToBytes(sigB64);

  if (
    !header ||
    !payload ||
    !sigBytes ||
    header.alg !== "RS256" ||
    typeof header.kid !== "string" ||
    !header.kid
  ) {
    return { ok: false, status: 401, errorCode: "invalid_access_jwt" };
  }

  if (
    typeof payload.iss !== "string" ||
    !timingSafeEqualStrings(payload.iss.replace(/\/+$/g, ""), issuer)
  ) {
    return { ok: false, status: 401, errorCode: "invalid_access_jwt" };
  }

  const audList = Array.isArray(payload.aud)
    ? payload.aud.filter((x): x is string => typeof x === "string")
    : typeof payload.aud === "string"
      ? [payload.aud]
      : [];
  let audMatched = false;
  for (const candidateAud of audList) {
    if (timingSafeEqualStrings(candidateAud, expectedAud)) {
      audMatched = true;
    }
  }
  if (!audMatched) {
    return { ok: false, status: 403, errorCode: "access_aud_mismatch" };
  }

  const nowMs = getNowMs(env);
  const nowSec = Math.floor(nowMs / 1000);
  if (typeof payload.exp !== "number" || nowSec >= payload.exp + 30) {
    return { ok: false, status: 401, errorCode: "access_jwt_expired" };
  }
  if (typeof payload.nbf === "number" && nowSec + 30 < payload.nbf) {
    return { ok: false, status: 401, errorCode: "invalid_access_jwt" };
  }
  if (typeof payload.iat === "number" && nowSec + 60 < payload.iat) {
    return { ok: false, status: 401, errorCode: "invalid_access_jwt" };
  }

  if (typeof payload.email !== "string" || !payload.email.includes("@")) {
    return { ok: false, status: 401, errorCode: "invalid_access_jwt" };
  }

  let keysByKid = await loadCloudflareAccessKeys(
    issuer,
    nowMs,
    false,
    env.__TEST_JWKS_FETCHER,
  );
  if (keysByKid && !keysByKid.has(header.kid)) {
    keysByKid = await loadCloudflareAccessKeys(
      issuer,
      nowMs,
      true,
      env.__TEST_JWKS_FETCHER,
    );
  }
  if (!keysByKid) {
    return { ok: false, status: 401, errorCode: "access_jwks_unavailable" };
  }

  const rsaPubKey = keysByKid.get(header.kid);
  if (!rsaPubKey) {
    return { ok: false, status: 401, errorCode: "invalid_access_jwt" };
  }

  const signingInputBytes = utf8Bytes(`${headerB64}.${payloadB64}`);
  let signatureValid = false;
  try {
    signatureValid = await crypto.subtle.verify(
      { name: "RSASSA-PKCS1-v1_5" },
      rsaPubKey,
      toArrayBuffer(sigBytes),
      toArrayBuffer(signingInputBytes),
    );
  } catch {
    signatureValid = false;
  }

  if (!signatureValid) {
    return { ok: false, status: 401, errorCode: "invalid_access_jwt" };
  }

  return { ok: true, normalizedEmail: payload.email.trim().toLowerCase() };
}

/**
 * Multi-Mode Zero-Trust Dashboard Authenticator with optional mandatory Cloudflare Access Edge gate (`B-46`).
 */
export async function authenticateDashboardAccessRequest(
  request: Request,
  env: Env,
): Promise<DashboardAuthOutcome> {
  const pepper = env.SERVER_ACCESS_PEPPER?.trim() ?? "";
  if (pepper.length < 16) {
    return {
      ok: false,
      status: 500,
      errorCode: "server_misconfigured",
    };
  }

  const nowMs = getNowMs(env);
  const jwtAssertion =
    request.headers.get("Cf-Access-Jwt-Assertion")?.trim() ?? "";
  const providedAdminToken =
    request.headers.get("X-Agy-Admin-Token")?.trim() ?? "";
  const providedOwnerProof =
    request.headers.get("X-Agy-Owner-Proof")?.trim().toLowerCase() ?? "";
  const providedFamilyProof =
    request.headers.get("X-Agy-Family-Proof")?.trim().toLowerCase() ?? "";
  const providedMemberSession =
    request.headers.get("X-Agy-Member-Session")?.trim() ?? "";

  const accessConfigured = isCloudflareAccessJwtConfigured(env);
  const adminTokenConfigured = isDashboardAdminTokenConfigured(env);
  const requireAccessEdge = isCloudflareAccessEdgeRequired(env);

  // B-46: When `REQUIRE_CLOUDFLARE_ACCESS_EDGE === "true"`, require valid Cf-Access-Jwt-Assertion
  // even if static owner/family proofs or admin token are also supplied!
  let verifiedEdgeEmail: string | null = null;
  if (requireAccessEdge) {
    if (!accessConfigured) {
      return {
        ok: false,
        status: 500,
        errorCode: "server_misconfigured",
      };
    }
    if (!jwtAssertion) {
      return {
        ok: false,
        status: 401,
        errorCode: "cloudflare_access_edge_required",
      };
    }
    const edgeCheck = await verifyCloudflareAccessJwtAssertion(
      jwtAssertion,
      env,
    );
    if (!edgeCheck.ok) {
      return edgeCheck;
    }
    verifiedEdgeEmail = edgeCheck.normalizedEmail;
  }

  if (
    !accessConfigured &&
    !adminTokenConfigured &&
    !providedOwnerProof &&
    !providedFamilyProof
  ) {
    return {
      ok: false,
      status: 500,
      errorCode: "server_misconfigured",
    };
  }

  // --------------------------------------------------------------------------
  // Mode 1: Cloudflare Access Edge RS256 JWT
  // --------------------------------------------------------------------------
  if (jwtAssertion) {
    let normalizedEmail = verifiedEdgeEmail;
    if (!normalizedEmail) {
      const jwtCheck = await verifyCloudflareAccessJwtAssertion(
        jwtAssertion,
        env,
      );
      if (!jwtCheck.ok) {
        return jwtCheck;
      }
      normalizedEmail = jwtCheck.normalizedEmail;
    }

    const allPeppers = getAllServerAccessPeppers(env);
    const rawHintedFamilyId =
      request.headers.get("X-Agy-Family-Id")?.trim().toLowerCase() ?? "";
    const hintedFamilyId =
      rawHintedFamilyId && UuidLikeSchema.safeParse(rawHintedFamilyId).success
        ? rawHintedFamilyId
        : "";

    const candidateList: Array<{
      hex: string;
      bytes: Uint8Array;
      scoped: boolean;
      priority: number;
    }> = [];
    const seenHashes = new Set<string>();
    if (hintedFamilyId) {
      for (const p of allPeppers) {
        const bytes = await hmacSha256Bytes(
          p,
          `${hintedFamilyId}:${normalizedEmail}`,
        );
        const hex = bytesToHex(bytes);
        if (!seenHashes.has(hex)) {
          seenHashes.add(hex);
          candidateList.push({
            hex,
            bytes,
            scoped: true,
            priority: candidateList.length,
          });
        }
      }
    }
    for (const p of allPeppers) {
      const bytes = await hmacSha256Bytes(p, normalizedEmail);
      const hex = bytesToHex(bytes);
      if (!seenHashes.has(hex)) {
        seenHashes.add(hex);
        candidateList.push({
          hex,
          bytes,
          scoped: false,
          priority: candidateList.length,
        });
      }
    }

    const legacyPrimaryHex =
      candidateList.find((c) => !c.scoped)?.hex ?? candidateList[0]!.hex;
    const candidateByHex = new Map(candidateList.map((c) => [c.hex, c]));
    const placeholders = candidateList.map(() => "?").join(", ");
    const candidateHexes = candidateList.map((c) => c.hex);

    type AccessAccountRow = {
      account_blind_id: string;
      family_id: string;
      role: "admin" | "member";
      access_policy: "authorized" | "restricted";
      access_login_hash: string | null;
      status?: "active" | "paused" | "expired";
      expires_at_ms?: number | null;
    };

    let candidateRows: AccessAccountRow[] = [];
    try {
      const res = await env.DB.prepare(
        `SELECT account_blind_id, family_id, role, access_policy, access_login_hash, status, expires_at_ms
         FROM family_accounts
         WHERE access_login_hash IN (${placeholders})`,
      )
        .bind(...candidateHexes)
        .all<AccessAccountRow>();
      candidateRows = res.results ?? [];
    } catch {
      const res = await env.DB.prepare(
        `SELECT account_blind_id, family_id, role, access_policy, access_login_hash
         FROM family_accounts
         WHERE access_login_hash IN (${placeholders})`,
      )
        .bind(...candidateHexes)
        .all<AccessAccountRow>();
      candidateRows = res.results ?? [];
    }

    // Prefer family-matched scoped hash, then family-matched legacy hash, then legacy unscoped.
    let accountRow: AccessAccountRow | null = null;
    let matchedCandidate: (typeof candidateList)[number] | null = null;
    let bestScore = Infinity;
    for (const row of candidateRows) {
      if (!row.access_login_hash) continue;
      const cand = candidateByHex.get(row.access_login_hash.toLowerCase());
      if (!cand) continue;
      const familyMatches =
        hintedFamilyId !== "" &&
        row.family_id.toLowerCase() === hintedFamilyId;
      let score: number;
      if (cand.scoped && familyMatches) {
        score = cand.priority;
      } else if (!cand.scoped && familyMatches) {
        score = 100 + cand.priority;
      } else if (!cand.scoped && !hintedFamilyId) {
        score = 200 + cand.priority;
      } else {
        // Explicit X-Agy-Family-Id fails closed instead of falling back to another family's legacy row.
        continue;
      }
      if (score < bestScore) {
        bestScore = score;
        accountRow = row;
        matchedCandidate = cand;
      }
    }

    const loginHashHex = matchedCandidate?.hex ?? legacyPrimaryHex;
    const loginHashBytes = matchedCandidate?.bytes ?? candidateList[0]!.bytes;

    if (accountRow && accountRow.access_login_hash && matchedCandidate) {
      const storedHashBytes = hexToBytes(accountRow.access_login_hash);
      const isActive =
        (accountRow.status ?? "active") === "active" &&
        (accountRow.expires_at_ms == null || accountRow.expires_at_ms > nowMs);
      // v0.5.0 Fair Admin Decoupling: an active admin with `access_policy = 'restricted'`
      // retains full Web Dashboard administrative login while having 0% Antigravity access.
      const allowedDashboardLogin =
        accountRow.role === "admin" || accountRow.access_policy === "authorized";
      if (
        !storedHashBytes ||
        !timingSafeEqualBytes(loginHashBytes, storedHashBytes) ||
        !allowedDashboardLogin ||
        !isActive
      ) {
        return {
          ok: false,
          status: 403,
          errorCode: "access_member_not_authorized",
        };
      }

      return {
        ok: true,
        authMode: "cloudflare_access_jwt",
        principal: {
          kind: "member",
          familyId: accountRow.family_id,
          validUntilMs: accountRow.expires_at_ms ?? undefined,
          accountBlindId: accountRow.account_blind_id,
          role: accountRow.role,
          accessPolicy: accountRow.access_policy,
          authScope: "cloudflare_access_jwt",
          loginHashHex,
        },
      };
    }

    const existingFamily = await env.DB.prepare(
      `SELECT family_id FROM families LIMIT 1`,
    ).first<{ family_id: string }>();

    if (!existingFamily) {
      return {
        ok: true,
        authMode: "cloudflare_access_jwt",
        principal: {
          kind: "bootstrap_needed",
          loginHashHex,
        },
      };
    }

    // Defense-in-depth: if Access edge JWT passed and caller ALSO provided Dual-Key proof,
    // allow falling through to Dual-Key verification below!
    if (!providedOwnerProof && !providedFamilyProof && !providedAdminToken) {
      return {
        ok: false,
        status: 403,
        errorCode: "access_member_not_authorized",
      };
    }
  }

  // --------------------------------------------------------------------------
  // Mode 2: Self-Hosted Admin Token (`X-Agy-Admin-Token` vs `DASHBOARD_ADMIN_TOKEN`)
  // --------------------------------------------------------------------------
  if (providedAdminToken) {
    if (!adminTokenConfigured) {
      return {
        ok: false,
        status: 401,
        errorCode: "invalid_admin_token",
      };
    }

    const configuredAdminToken = env.DASHBOARD_ADMIN_TOKEN!.trim();
    const [providedMac, expectedMac] = await Promise.all([
      hmacSha256Bytes(pepper, `agy-admin-verify:${providedAdminToken}`),
      hmacSha256Bytes(pepper, `agy-admin-verify:${configuredAdminToken}`),
    ]);

    if (!timingSafeEqualBytes(providedMac, expectedMac)) {
      return {
        ok: false,
        status: 401,
        errorCode: "invalid_admin_token",
      };
    }

    const tokenSha = await sha256Hex(configuredAdminToken);
    const loginHashHex = await hmacSha256Hex(pepper, `admin-token:${tokenSha}`);
    const requestedFamilyId =
      request.headers.get("X-Agy-Family-Id")?.trim().toLowerCase() ?? "";

    // Multi-family site-admin targeting: when `X-Agy-Family-Id` is supplied with a valid
    // `DASHBOARD_ADMIN_TOKEN`, scope this request strictly to that hosted family.
    if (requestedFamilyId) {
      if (!UuidLikeSchema.safeParse(requestedFamilyId).success) {
        return {
          ok: false,
          status: 400,
          errorCode: "invalid_family_id",
        };
      }
      const targetFamily = await env.DB.prepare(
        `SELECT family_id FROM families WHERE family_id = ? LIMIT 1`,
      )
        .bind(requestedFamilyId)
        .first<{ family_id: string }>();
      if (!targetFamily) {
        return {
          ok: false,
          status: 404,
          errorCode: "family_not_found",
        };
      }
      const targetAdmin = await resolveStableFamilyAdmin(
        env.DB,
        requestedFamilyId,
        nowMs,
      );
      return {
        ok: true,
        authMode: "admin_token",
        principal: {
          kind: "member",
          familyId: targetFamily.family_id,
          accountBlindId: targetAdmin?.account_blind_id ?? "",
          role: "admin",
          accessPolicy: targetAdmin?.access_policy ?? "authorized",
          authScope: "admin_token",
          loginHashHex,
        },
      };
    }

    let directRow: {
      account_blind_id: string;
      family_id: string;
      role: "admin" | "member";
      access_policy: "authorized" | "restricted";
      status?: "active" | "paused" | "expired";
      expires_at_ms?: number | null;
    } | null = null;
    try {
      directRow = await env.DB.prepare(
        `SELECT account_blind_id, family_id, role, access_policy, status, expires_at_ms
         FROM family_accounts
         WHERE access_login_hash = ?
         LIMIT 1`,
      )
        .bind(loginHashHex)
        .first();
    } catch {
      directRow = await env.DB.prepare(
        `SELECT account_blind_id, family_id, role, access_policy
         FROM family_accounts
         WHERE access_login_hash = ?
         LIMIT 1`,
      )
        .bind(loginHashHex)
        .first();
    }

    const directIsActive =
      Boolean(directRow) &&
      (directRow!.status ?? "active") === "active" &&
      (directRow!.expires_at_ms == null || directRow!.expires_at_ms > nowMs);
    if (
      directRow &&
      directIsActive &&
      (directRow.role === "admin" || directRow.access_policy === "authorized")
    ) {
      return {
        ok: true,
        authMode: "admin_token",
        principal: {
          kind: "member",
          familyId: directRow.family_id,
          accountBlindId: directRow.account_blind_id,
          role: "admin",
          accessPolicy: directRow.access_policy,
          authScope: "admin_token",
          loginHashHex,
        },
      };
    }

    // Break-glass compatibility using stable owner/admin lookup (B-16, v0.5.0 restricted-admin aware)
    const existingAdmin = await resolveStableFamilyAdmin(
      env.DB,
      undefined,
      nowMs,
    );

    if (existingAdmin) {
      return {
        ok: true,
        authMode: "admin_token",
        principal: {
          kind: "member",
          familyId: existingAdmin.family_id,
          accountBlindId: existingAdmin.account_blind_id,
          role: "admin",
          accessPolicy: existingAdmin.access_policy,
          authScope: "admin_token",
          loginHashHex,
        },
      };
    }

    const existingFamily = await env.DB.prepare(
      `SELECT family_id FROM families LIMIT 1`,
    ).first<{ family_id: string }>();

    if (!existingFamily) {
      return {
        ok: true,
        authMode: "admin_token",
        principal: {
          kind: "bootstrap_needed",
          loginHashHex,
        },
      };
    }

    return {
      ok: false,
      status: 403,
      errorCode: "access_member_not_authorized",
    };
  }

  // --------------------------------------------------------------------------
  // Mode 3: Owner Master Key Zero-Knowledge Proof (`X-Agy-Owner-Proof`)
  // --------------------------------------------------------------------------
  if (providedOwnerProof) {
    if (!/^[0-9a-f]{64}$/.test(providedOwnerProof)) {
      return {
        ok: false,
        status: 401,
        errorCode: "invalid_owner_key_proof",
      };
    }
    const allPeppers = getAllServerAccessPeppers(env);
    const candidateHashes = await Promise.all(
      allPeppers.map(async (p) => {
        const bytes = await hmacSha256Bytes(p, `v2-owner:${providedOwnerProof}`);
        return { bytes, hex: bytesToHex(bytes) };
      }),
    );
    let keyRow: { family_id: string; owner_auth_hash: string } | null = null;
    try {
      const placeholders = candidateHashes.map(() => "?").join(", ");
      keyRow = await env.DB.prepare(
        `SELECT family_id, owner_auth_hash
         FROM family_v2_keys
         WHERE owner_auth_hash IN (${placeholders})
         LIMIT 1`,
      )
        .bind(...candidateHashes.map((c) => c.hex))
        .first<{ family_id: string; owner_auth_hash: string }>();
    } catch {
      keyRow = null;
    }

    if (!keyRow) {
      return {
        ok: false,
        status: 401,
        errorCode: "invalid_owner_key_proof",
      };
    }
    const storedBytes = hexToBytes(keyRow.owner_auth_hash);
    const matchedCandidate = storedBytes
      ? candidateHashes.find((c) => timingSafeEqualBytes(c.bytes, storedBytes))
      : undefined;
    if (!matchedCandidate) {
      return {
        ok: false,
        status: 401,
        errorCode: "invalid_owner_key_proof",
      };
    }

    const adminRow = await resolveStableFamilyAdmin(
      env.DB,
      keyRow.family_id,
      nowMs,
    );

    return {
      ok: true,
      authMode: "owner_key",
      principal: {
        kind: "member",
        familyId: keyRow.family_id,
        accountBlindId: adminRow?.account_blind_id ?? "",
        role: "admin",
        accessPolicy: adminRow?.access_policy ?? "authorized",
        authScope: "owner_key",
        loginHashHex: matchedCandidate.hex,
      },
    };
  }

  // --------------------------------------------------------------------------
  // Mode 4: Family Shared Key Zero-Knowledge Proof (`X-Agy-Family-Proof`)
  // --------------------------------------------------------------------------
  if (providedFamilyProof) {
    if (!/^[0-9a-f]{64}$/.test(providedFamilyProof)) {
      return {
        ok: false,
        status: 401,
        errorCode: "invalid_family_key_proof",
      };
    }
    const allPeppers = getAllServerAccessPeppers(env);
    const candidateHashes = await Promise.all(
      allPeppers.map(async (p) => {
        const bytes = await hmacSha256Bytes(p, `v2-member:${providedFamilyProof}`);
        return { bytes, hex: bytesToHex(bytes) };
      }),
    );
    let keyRow: { family_id: string; member_auth_hash: string } | null = null;
    try {
      const placeholders = candidateHashes.map(() => "?").join(", ");
      keyRow = await env.DB.prepare(
        `SELECT family_id, member_auth_hash
         FROM family_v2_keys
         WHERE member_auth_hash IN (${placeholders})
         LIMIT 1`,
      )
        .bind(...candidateHashes.map((c) => c.hex))
        .first<{ family_id: string; member_auth_hash: string }>();
    } catch {
      keyRow = null;
    }

    if (!keyRow) {
      return {
        ok: false,
        status: 401,
        errorCode: "invalid_family_key_proof",
      };
    }
    const storedBytes = hexToBytes(keyRow.member_auth_hash);
    const matchedCandidate = storedBytes
      ? candidateHashes.find((c) => timingSafeEqualBytes(c.bytes, storedBytes))
      : undefined;
    if (!matchedCandidate) {
      return {
        ok: false,
        status: 401,
        errorCode: "invalid_family_key_proof",
      };
    }

    const memberHashHex = matchedCandidate.hex;

    let sessionExpiresAt: number | undefined;
    let boundAccountBlindId = "";
    let boundAccessPolicy: "authorized" | "restricted" | null = null;
    if (providedMemberSession) {
      const sessHash = await hmacSha256Hex(
        pepper,
        `web-sess:${providedMemberSession}`,
      );
      try {
        let sessRow: {
          session_expiry: number;
          account_blind_id: string;
          access_policy: "authorized" | "restricted";
          status?: "active" | "paused" | "expired";
          expires_at_ms?: number | null;
        } | null = null;
        try {
          sessRow = await env.DB.prepare(
            `SELECT s.expires_at_ms AS session_expiry, s.account_blind_id, a.access_policy, a.status, a.expires_at_ms
             FROM web_member_sessions s
             JOIN family_accounts a
               ON a.family_id = s.family_id AND a.account_blind_id = s.account_blind_id
             WHERE s.session_hash = ? AND s.family_id = ? AND s.expires_at_ms > ?
             LIMIT 1`,
          )
            .bind(sessHash, keyRow.family_id, nowMs)
            .first();
        } catch {
          sessRow = await env.DB.prepare(
            `SELECT s.expires_at_ms AS session_expiry, s.account_blind_id, a.access_policy
             FROM web_member_sessions s
             JOIN family_accounts a
               ON a.family_id = s.family_id AND a.account_blind_id = s.account_blind_id
             WHERE s.session_hash = ? AND s.family_id = ? AND s.expires_at_ms > ?
             LIMIT 1`,
          )
            .bind(sessHash, keyRow.family_id, nowMs)
            .first();
        }
        if (sessRow) {
          const isActive =
            (sessRow.status ?? "active") === "active" &&
            (sessRow.expires_at_ms == null || sessRow.expires_at_ms > nowMs);
          if (isActive) {
            sessionExpiresAt = Math.min(sessRow.session_expiry, sessRow.expires_at_ms ?? Infinity);
            boundAccountBlindId = sessRow.account_blind_id;
            boundAccessPolicy = sessRow.access_policy;
          }
        }
      } catch {
        // Ignore if v2 session table unavailable
      }
    }

    return {
      ok: true,
      authMode: "family_key",
      principal: {
        kind: "member",
        familyId: keyRow.family_id,
        validUntilMs: sessionExpiresAt,
        accountBlindId: boundAccountBlindId,
        role: "member",
        accessPolicy: boundAccessPolicy,
        authScope: "family_key",
        loginHashHex: memberHashHex,
      },
    };
  }

  return {
    ok: false,
    status: 401,
    errorCode:
      adminTokenConfigured && !accessConfigured
        ? "admin_token_required"
        : "missing_access_jwt",
  };
}

export async function computeAccessLoginHashHex(
  pepper: string,
  rawEmail: string,
  familyId?: string,
): Promise<string> {
  const normalizedEmail = rawEmail.trim().toLowerCase();
  const input = familyId
    ? `${familyId.trim().toLowerCase()}:${normalizedEmail}`
    : normalizedEmail;
  const bytes = await hmacSha256Bytes(pepper, input);
  return bytesToHex(bytes);
}

export async function computeV2KeyAuthHashHex(
  pepper: string,
  kind: "member" | "owner",
  proofHex: string,
): Promise<string> {
  return await hmacSha256Hex(
    pepper,
    `v2-${kind}:${proofHex.trim().toLowerCase()}`,
  );
}

/**
 * Legacy single-round HMAC-SHA256 member PIN hash (kept strictly for backward-compatible
 * verification + automatic upgrade to PBKDF2-SHA256 on successful login).
 */
export async function computeMemberPinHashHex(
  pepper: string,
  familyId: string,
  accountBlindId: string,
  pin: string,
): Promise<string> {
  return await hmacSha256Hex(
    pepper,
    `v2-pin:${familyId.toLowerCase()}:${accountBlindId.toLowerCase()}:${pin.trim()}`,
  );
}

/**
 * v0.4.0 PBKDF2-SHA256 (100,000 iterations + 16-byte random salt) member PIN hash (`B-04`).
 * Stored format: `pbkdf2$<iterations>$<salt_b64url>$<derived_hex>`
 */
export async function hashMemberPinPbkdf2(
  pepper: string,
  familyId: string,
  accountBlindId: string,
  pin: string,
  iterations = PIN_PBKDF2_ITERATIONS,
): Promise<string> {
  const saltBytes = new Uint8Array(16);
  crypto.getRandomValues(saltBytes);
  const saltB64Url = bytesToBase64Url(saltBytes);
  const passwordMaterial = `${pepper}:v4-pin:${familyId.toLowerCase()}:${accountBlindId.toLowerCase()}:${pin.trim()}`;
  const baseKey = await crypto.subtle.importKey(
    "raw",
    toArrayBuffer(utf8Bytes(passwordMaterial)),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt: toArrayBuffer(saltBytes),
      iterations,
    },
    baseKey,
    256,
  );
  const derivedHex = bytesToHex(new Uint8Array(derivedBits));
  return `pbkdf2$${iterations}$${saltB64Url}$${derivedHex}`;
}

export async function verifyMemberPinHash(
  pepperOrPeppers: string | readonly string[],
  familyId: string,
  accountBlindId: string,
  pin: string,
  storedHash: string,
): Promise<{ valid: boolean; needsUpgrade: boolean }> {
  const peppers = Array.isArray(pepperOrPeppers)
    ? pepperOrPeppers
    : [pepperOrPeppers];

  if (storedHash.startsWith("pbkdf2$")) {
    const parts = storedHash.split("$");
    if (parts.length !== 4) {
      return { valid: false, needsUpgrade: false };
    }
    const iterations = Number(parts[1]);
    const saltBytes = base64OrUrlToBytes(parts[2]!);
    const expectedHex = parts[3]!;
    if (
      !Number.isSafeInteger(iterations) ||
      iterations < 10_000 ||
      iterations > 1_000_000 ||
      !saltBytes ||
      !/^[0-9a-f]{64}$/.test(expectedHex)
    ) {
      return { valid: false, needsUpgrade: false };
    }
    for (let i = 0; i < peppers.length; i++) {
      const candidatePepper = peppers[i]!;
      const passwordMaterial = `${candidatePepper}:v4-pin:${familyId.toLowerCase()}:${accountBlindId.toLowerCase()}:${pin.trim()}`;
      const baseKey = await crypto.subtle.importKey(
        "raw",
        toArrayBuffer(utf8Bytes(passwordMaterial)),
        "PBKDF2",
        false,
        ["deriveBits"],
      );
      const derivedBits = await crypto.subtle.deriveBits(
        {
          name: "PBKDF2",
          hash: "SHA-256",
          salt: toArrayBuffer(saltBytes),
          iterations,
        },
        baseKey,
        256,
      );
      const actualHex = bytesToHex(new Uint8Array(derivedBits));
      if (timingSafeEqualStrings(actualHex, expectedHex)) {
        return { valid: true, needsUpgrade: i > 0 };
      }
    }
    return { valid: false, needsUpgrade: false };
  }

  // Legacy HMAC-SHA256 fallback (auto-upgraded to PBKDF2 with primary pepper on successful login)
  for (const candidatePepper of peppers) {
    const legacyHex = await computeMemberPinHashHex(
      candidatePepper,
      familyId,
      accountBlindId,
      pin,
    );
    if (timingSafeEqualStrings(legacyHex, storedHash)) {
      return { valid: true, needsUpgrade: true };
    }
  }
  return { valid: false, needsUpgrade: false };
}

export async function computeWebSessionHashHex(
  pepper: string,
  rawSessionToken: string,
): Promise<string> {
  return await hmacSha256Hex(pepper, `web-sess:${rawSessionToken.trim()}`);
}

export async function computeWebHandoffHashHex(
  pepper: string,
  rawHandoffToken: string,
): Promise<string> {
  return await hmacSha256Hex(pepper, `web-handoff:${rawHandoffToken.trim()}`);
}
