import {
  type Env,
  base64OrUrlToBytes,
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
  familyId: string;
  accountBlindId: string;
  role: "admin" | "member";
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
      authMode: "cloudflare_access_jwt" | "admin_token";
    }
  | {
      ok: false;
      status: 401 | 403 | 500;
      errorCode:
        | "server_misconfigured"
        | "missing_access_jwt"
        | "admin_token_required"
        | "invalid_admin_token"
        | "invalid_access_jwt"
        | "access_aud_mismatch"
        | "access_jwt_expired"
        | "access_jwks_unavailable"
        | "access_member_not_authorized";
    };

export function isCloudflareAccessJwtConfigured(env: Env): boolean {
  const expectedAud = env.CF_ACCESS_AUD?.trim() ?? "";
  const issuer = normalizeTeamIssuer(env.CF_ACCESS_TEAM_DOMAIN ?? "");
  return Boolean(expectedAud && !/^0+$/.test(expectedAud) && issuer);
}

export function isDashboardAdminTokenConfigured(env: Env): boolean {
  const tok = env.DASHBOARD_ADMIN_TOKEN?.trim() ?? "";
  return tok.length >= 24;
}

/**
 * Dual-Mode Zero-Trust Dashboard Authenticator:
 *
 * Mode 1 (Cloudflare Access Edge JWT):
 *   When `Cf-Access-Jwt-Assertion` is present and `CF_ACCESS_TEAM_DOMAIN` / `CF_ACCESS_AUD`
 *   are configured, validates RS256 JWKS signature, `aud`, `iss`, `exp`/`nbf`, and performs
 *   constant-time `HMAC-SHA256(SERVER_ACCESS_PEPPER, email)` lookup in `family_accounts`.
 *
 * Mode 2 (Self-Hosted `DASHBOARD_ADMIN_TOKEN` Secret):
 *   When `env.DASHBOARD_ADMIN_TOKEN` (>= 24 chars) is configured and request carries
 *   `X-Agy-Admin-Token`, performs constant-time `HMAC-SHA256` `timingSafeEqual` verification
 *   and resolves admin/bootstrap principal using deterministic
 *   `HMAC-SHA256(SERVER_ACCESS_PEPPER, "admin-token:" + sha256Hex(token))`.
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

  const accessConfigured = isCloudflareAccessJwtConfigured(env);
  const adminTokenConfigured = isDashboardAdminTokenConfigured(env);

  if (!accessConfigured && !adminTokenConfigured) {
    return {
      ok: false,
      status: 500,
      errorCode: "server_misconfigured",
    };
  }

  const jwtAssertion =
    request.headers.get("Cf-Access-Jwt-Assertion")?.trim() ?? "";
  const providedAdminToken =
    request.headers.get("X-Agy-Admin-Token")?.trim() ?? "";

  // --------------------------------------------------------------------------
  // Mode 1: Cloudflare Access Edge RS256 JWT
  // --------------------------------------------------------------------------
  if (jwtAssertion) {
    if (!accessConfigured) {
      return {
        ok: false,
        status: 401,
        errorCode: "invalid_access_jwt",
      };
    }

    const expectedAud = env.CF_ACCESS_AUD!.trim();
    const issuer = normalizeTeamIssuer(env.CF_ACCESS_TEAM_DOMAIN ?? "")!;

    const segments = jwtAssertion.split(".");
    if (segments.length !== 3) {
      return {
        ok: false,
        status: 401,
        errorCode: "invalid_access_jwt",
      };
    }

    const [headerB64, payloadB64, sigB64] = segments as [
      string,
      string,
      string,
    ];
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
      return {
        ok: false,
        status: 401,
        errorCode: "invalid_access_jwt",
      };
    }

    if (
      typeof payload.iss !== "string" ||
      !timingSafeEqualStrings(payload.iss.replace(/\/+$/g, ""), issuer)
    ) {
      return {
        ok: false,
        status: 401,
        errorCode: "invalid_access_jwt",
      };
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
      return {
        ok: false,
        status: 403,
        errorCode: "access_aud_mismatch",
      };
    }

    const nowMs = getNowMs(env);
    const nowSec = Math.floor(nowMs / 1000);
    if (typeof payload.exp !== "number" || nowSec >= payload.exp + 30) {
      return {
        ok: false,
        status: 401,
        errorCode: "access_jwt_expired",
      };
    }
    if (typeof payload.nbf === "number" && nowSec + 30 < payload.nbf) {
      return {
        ok: false,
        status: 401,
        errorCode: "invalid_access_jwt",
      };
    }
    if (typeof payload.iat === "number" && nowSec + 60 < payload.iat) {
      return {
        ok: false,
        status: 401,
        errorCode: "invalid_access_jwt",
      };
    }

    if (typeof payload.email !== "string" || !payload.email.includes("@")) {
      return {
        ok: false,
        status: 401,
        errorCode: "invalid_access_jwt",
      };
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
      return {
        ok: false,
        status: 401,
        errorCode: "access_jwks_unavailable",
      };
    }

    const rsaPubKey = keysByKid.get(header.kid);
    if (!rsaPubKey) {
      return {
        ok: false,
        status: 401,
        errorCode: "invalid_access_jwt",
      };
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
      return {
        ok: false,
        status: 401,
        errorCode: "invalid_access_jwt",
      };
    }

    const normalizedEmail = payload.email.trim().toLowerCase();
    const loginHashBytes = await hmacSha256Bytes(pepper, normalizedEmail);
    const loginHashHex = bytesToHex(loginHashBytes);

    const accountRow = await env.DB.prepare(
      `SELECT account_blind_id, family_id, role, access_policy, access_login_hash
       FROM family_accounts
       WHERE access_login_hash = ?
       LIMIT 1`,
    )
      .bind(loginHashHex)
      .first<{
        account_blind_id: string;
        family_id: string;
        role: "admin" | "member";
        access_policy: "authorized" | "restricted";
        access_login_hash: string | null;
      }>();

    if (accountRow && accountRow.access_login_hash) {
      const storedHashBytes = hexToBytes(accountRow.access_login_hash);
      if (
        !storedHashBytes ||
        !timingSafeEqualBytes(loginHashBytes, storedHashBytes) ||
        accountRow.access_policy !== "authorized"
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
          accountBlindId: accountRow.account_blind_id,
          role: accountRow.role,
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

    return {
      ok: false,
      status: 403,
      errorCode: "access_member_not_authorized",
    };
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

    const directRow = await env.DB.prepare(
      `SELECT account_blind_id, family_id, role, access_policy
       FROM family_accounts
       WHERE access_login_hash = ?
       LIMIT 1`,
    )
      .bind(loginHashHex)
      .first<{
        account_blind_id: string;
        family_id: string;
        role: "admin" | "member";
        access_policy: "authorized" | "restricted";
      }>();

    if (directRow && directRow.access_policy === "authorized") {
      return {
        ok: true,
        authMode: "admin_token",
        principal: {
          kind: "member",
          familyId: directRow.family_id,
          accountBlindId: directRow.account_blind_id,
          role: "admin",
          loginHashHex,
        },
      };
    }

    // Break-glass compatibility if family was previously bootstrapped via Cloudflare Access email
    const existingAdmin = await env.DB.prepare(
      `SELECT account_blind_id, family_id
       FROM family_accounts
       WHERE role = 'admin' AND access_policy = 'authorized'
       ORDER BY updated_at_ms ASC
       LIMIT 1`,
    ).first<{ account_blind_id: string; family_id: string }>();

    if (existingAdmin) {
      return {
        ok: true,
        authMode: "admin_token",
        principal: {
          kind: "member",
          familyId: existingAdmin.family_id,
          accountBlindId: existingAdmin.account_blind_id,
          role: "admin",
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
): Promise<string> {
  const bytes = await hmacSha256Bytes(pepper, rawEmail.trim().toLowerCase());
  return bytesToHex(bytes);
}
