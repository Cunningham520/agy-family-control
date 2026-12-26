import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DASHBOARD_CSS, DASHBOARD_HTML, DASHBOARD_JS } from "../src/web-assets.ts";

const WEB_INDEX_HTML_PATH = resolve(import.meta.dirname, "..", "web", "index.html");

async function importSpaModule() {
  const appModuleUrl = `data:text/javascript;base64,${Buffer.from(DASHBOARD_JS, "utf8").toString("base64")}`;
  return (await import(appModuleUrl)) as {
    QUOTA_ALERT_TIERS: Array<{ id: string; maxExclusivePct: number; colorHex: string; zh: string; en: string }>;
    classifyQuotaAlertTier: (usedPct: number) => { id: string; zh: string; en: string };
    I18N: Record<"zh-CN" | "en", Record<string, string>>;
    formatBucketPoolName: (id: string, lang?: string) => string;
    formatBucketShortLabel: (id: string, lang?: string) => string;
    localizeErrorCode: (code: string, lang?: string, extra?: Record<string, unknown>) => string;
    deriveFamilyKeys: (passkey: string, familyId: string, iter?: number) => Promise<{
      kBlind: CryptoKey;
      kE2ee: CryptoKey;
      kSess: CryptoKey;
      kChatBase: CryptoKey;
      memberAuthProofHex: string;
    }>;
    generateOwnerAsymmetricKeyPair: () => Promise<{
      publicKey: CryptoKey;
      privateKey: CryptoKey;
      publicKeySpkiB64: string;
      privateKeyPkcs8B64: string;
      publicKeyJwkStr: string;
    }>;
    deriveChatRoomKey: (kChatBase: CryptoKey, roomId: string, keyVersion?: number) => Promise<CryptoKey>;
    wrapRoomKeyForMember: (rawRoomKey: Uint8Array, recipientPubJwk: string, aad: Uint8Array) => Promise<string>;
    unwrapRoomKeyForMember: (privKey: CryptoKey, wrapped: string, aad: Uint8Array) => Promise<CryptoKey | null>;
    needsLoginKeys: (info: Record<string, unknown> | null) => boolean;
    checkVaultProfile: (keys: { kE2ee: CryptoKey }, familyId: string, members: Array<Record<string, unknown>>) => Promise<boolean>;
    AAD_BUILDERS: {
      memberProfile: (familyId: string, accountBlindId: string) => Uint8Array;
      chatMsg: (familyId: string, roomId: string, msgId: string) => Uint8Array;
      chatMsgLegacy: (familyId: string, roomId: string, msgId: string, sentAtMs: number) => Uint8Array;
      chatRoomKey: (familyId: string, roomId: string, recipient: string, keyVersion?: number) => Uint8Array;
      familyLedger: (familyId: string) => Uint8Array;
      familyCovenant: (familyId: string) => Uint8Array;
      familyName: (familyId: string) => Uint8Array;
    };
    encryptE2eeObject: (key: CryptoKey, aad: Uint8Array, obj: unknown) => Promise<string>;
    decryptE2eeObject: (key: CryptoKey, aad: Uint8Array, blob: string) => Promise<Record<string, unknown> | null>;
    encodeJoinPackage: (input: { endpointUrl: string; familyId: string; enrollmentCode: string; dashboardUrl?: string }) => string;
    buildPureSvgQrMatrix: (text: string) => { size: number; modules: Uint8Array[] } | null;
    computeGooglePlayCooldownUnlockDate: (joinDateIso: string) => string;
    escCsvCell: (value: unknown) => string;
    formatViolationKindLabel: (kind: string, detail?: string) => { text: string; cls: string };
    aggregateCadenceSeries: (
      rows: Array<Record<string, unknown>>,
      mode?: "24h" | "7d",
    ) => Array<{
      hourMs?: number;
      hourKey?: string;
      dayKey?: string;
      stepsCount: number;
      totalTokens: number;
      costMicroUsd: number;
    }>;
    wrapSecretWithOwnerKey: (kWrap: CryptoKey, familyId: string, label: string, obj: unknown) => Promise<string>;
    unlockFamilyCredentials: (
      passkey: string,
      familyId: string,
      explicitEnvelope?: string | null,
      iterations?: number,
    ) => Promise<{
      kBlind: CryptoKey;
      kE2ee: CryptoKey;
      kSess: CryptoKey;
      kChatBase: CryptoKey;
      memberAuthProofHex: string;
      authKE2ee: CryptoKey | null;
      dataKeyUnwrapped: boolean;
    }>;
  };
}

describe("v0.7.0 Web Console Upgrade Invariants & Core Crypto Interop", () => {
  it("distinguishes an existing family without login keys from bootstrap and multi-family discovery", async () => {
    const spa = await importSpaModule();
    assert.equal(spa.needsLoginKeys(null), false);
    assert.equal(spa.needsLoginKeys({ requiresFamilyId: true, familyId: null }), false);
    assert.equal(spa.needsLoginKeys({ needsBootstrap: true, v2KeysConfigured: false }), false);
    assert.equal(spa.needsLoginKeys({ familyId: "demo", v2KeysConfigured: false }), true);
    assert.equal(spa.needsLoginKeys({ familyId: "demo", v2KeysConfigured: true }), false);
  });

  it("only accepts a vault key that decrypts the existing family profile before first setup", async () => {
    const spa = await importSpaModule();
    const familyId = crypto.randomUUID();
    const accountBlindId = "a".repeat(64);
    const original = await spa.deriveFamilyKeys("original-test-key", familyId, 10000);
    const draft = await spa.deriveFamilyKeys("new-draft-test-key", familyId, 10000);
    const aad = spa.AAD_BUILDERS.memberProfile(familyId, accountBlindId);
    const e2eeProfileBlob = await spa.encryptE2eeObject(original.kE2ee, aad, { nickname: "Demo" });
    const members = [{ role: "admin", accountBlindId, e2eeProfileBlob }];
    assert.equal(await spa.checkVaultProfile(original, familyId, members), true);
    assert.equal(await spa.checkVaultProfile(draft, familyId, members), false);
    assert.equal(await spa.checkVaultProfile(original, crypto.randomUUID(), members), false);
    assert.equal(await spa.checkVaultProfile(original, familyId, []), false);
  });

  it("1. enforces unified 6-tier quota labels, argon pool priority, 1000-char chat cap, disabled pseudonymous_standard, and all 6 Zero-PII webhook channels", async () => {
    const spa = await importSpaModule();

    // Exact normalized LF sync with disk web/index.html
    assert.equal(
      readFileSync(WEB_INDEX_HTML_PATH, "utf8").replace(/\r\n/g, "\n"),
      DASHBOARD_HTML.replace(/\r\n/g, "\n"),
    );

    // Unified 6-tier thresholds & bilingual labels
    assert.deepEqual(
      spa.QUOTA_ALERT_TIERS.map((x) => [x.id, x.zh, x.en]),
      [
        ["L1", "L1 充裕", "L1 Plenty"],
        ["L2", "L2 正常", "L2 Normal"],
        ["L3", "L3 注意", "L3 Notice"],
        ["L4", "L4 预警", "L4 Warning"],
        ["L5", "L5 危急", "L5 Critical"],
        ["L6", "L6 已锁定", "L6 Locked"],
      ],
    );
    assert.equal(spa.classifyQuotaAlertTier(49.9).id, "L1");
    assert.equal(spa.classifyQuotaAlertTier(50).id, "L2");
    assert.equal(spa.classifyQuotaAlertTier(70).id, "L3");
    assert.equal(spa.classifyQuotaAlertTier(85).id, "L4");
    assert.equal(spa.classifyQuotaAlertTier(95).id, "L5");
    assert.equal(spa.classifyQuotaAlertTier(99).id, "L5");
    assert.equal(spa.classifyQuotaAlertTier(100).id, "L6");

    // Unified argon detection BEFORE gemini
    assert.equal(spa.formatBucketPoolName("argon-5h", "zh-CN"), "前沿实验模型");
    assert.equal(spa.formatBucketPoolName("argon-5h", "en"), "Frontier Experimental");
    assert.equal(spa.formatBucketPoolName("gemini-argon-preview-5h", "en"), "Frontier Experimental");

    // Unified chat limit 1000 chars
    assert.match(DASHBOARD_HTML, /id="chat-msg-input"[^>]*maxlength="1000"/);
    assert.ok(DASHBOARD_HTML.includes('id="chat-char-counter"'));

    // pseudonymous_standard marked Coming Soon & disabled
    assert.match(DASHBOARD_HTML, /<option\s+value="pseudonymous_standard"\s+disabled\b/);

    // All 6 Zero-PII webhook channels supported in v0.7.0
    const whSelect = DASHBOARD_HTML.match(/<select\b[^>]*id="wh-channel-type"[^>]*>([\s\S]*?)<\/select>/);
    assert.ok(whSelect, "Expected <select id=\"wh-channel-type\">");
    const whOptions = Array.from(whSelect[1]!.matchAll(/value="([^"]+)"/g)).map((m) => m[1]);
    assert.deepEqual(whOptions, ["generic", "telegram", "feishu", "dingtalk", "wecom", "discord"]);

    // No window.prompt() / window.confirm() anywhere & no fake 100% green bar fallback for missing buckets
    assert.equal(/\bwindow\.prompt\s*\(/.test(DASHBOARD_JS), false);
    assert.equal(/\bwindow\.confirm\s*\(/.test(DASHBOARD_JS), false);
    assert.equal(DASHBOARD_JS.includes("officialRemPpm: 1_000_000, windowResetAtMs: 0"), false);
    assert.ok(DASHBOARD_JS.includes("unsampled: true"));
    assert.ok(DASHBOARD_JS.includes("captureHashHandoffOnBoot"));
    assert.ok(DASHBOARD_JS.includes("redeemStashedHandoffIfPresent"));

    // Privacy blur preserves clickable last table column
    assert.ok(DASHBOARD_CSS.includes(".data-table td:not(:last-child)"));
  });

  it("2. verifies byte-for-byte WebCrypto interop with @agy-family-control/core for chat_msg (timeScope 0 + legacy), ECDH room key wraps, family ledger, covenant & join package", async () => {
    const spa = await importSpaModule();
    const coreCrypto = await import("../../core/src/crypto-e2ee.ts");
    const coreJoin = await import("../../core/src/join-package.ts");

    const familyId = "00000000-0000-4000-8000-000000004040";
    const passkey = coreCrypto.generateFamilyPasskey();
    const [webKeys, coreKeys] = await Promise.all([
      spa.deriveFamilyKeys(passkey, familyId, 10000),
      coreCrypto.deriveFamilyKeys(passkey, familyId, 10000),
    ]);
    assert.equal(webKeys.memberAuthProofHex, coreKeys.memberAuthProofHex);

    // 1) chat_msg fixed timeScope "0" encrypt in Web -> decrypt in Core
    const roomId = "44444444-aaaa-4bbb-8ccc-dddddddd0001";
    const msgId = "55555555-aaaa-4bbb-8ccc-dddddddd0001";
    const [webRoomKey, coreRoomKey] = await Promise.all([
      spa.deriveChatRoomKey(webKeys.kChatBase, roomId, 2),
      coreCrypto.deriveChatRoomKey(coreKeys.kChatBase, roomId, 2),
    ]);
    const webChatBlob = await spa.encryptE2eeObject(
      webRoomKey,
      spa.AAD_BUILDERS.chatMsg(familyId, roomId, msgId),
      { text: "Hello v0.4.0 fixed AAD!" },
    );
    const coreDecChat = await coreCrypto.decryptE2eeBlob<{ text: string }>(
      coreRoomKey,
      webChatBlob,
      { familyId, recordType: "chat_msg", roomId, msgId, sentAtMs: 1799999999000 },
    );
    assert.equal(coreDecChat?.text, "Hello v0.4.0 fixed AAD!");

    // Legacy chat_msg fallback: encrypted with String(sentAtMs) still decrypts via chatMsgLegacy
    const legacySentAt = 1799999000123;
    const legacyBlob = await spa.encryptE2eeObject(
      webRoomKey,
      spa.AAD_BUILDERS.chatMsgLegacy(familyId, roomId, msgId, legacySentAt),
      { text: "Legacy message" },
    );
    assert.equal(
      await spa.decryptE2eeObject(webRoomKey, spa.AAD_BUILDERS.chatMsg(familyId, roomId, msgId), legacyBlob),
      null,
    );
    const decLegacy = await spa.decryptE2eeObject(
      webRoomKey,
      spa.AAD_BUILDERS.chatMsgLegacy(familyId, roomId, msgId, legacySentAt),
      legacyBlob,
    );
    assert.equal(decLegacy?.text, "Legacy message");

    // 2) Per-member ECDH room key wrap round-trip (Web wrap -> Web unwrap)
    const memberKp = await spa.generateOwnerAsymmetricKeyPair();
    const rawRoomKey = new Uint8Array(32);
    crypto.getRandomValues(rawRoomKey);
    const recipientBlind = "b".repeat(64);
    const wrapAad = spa.AAD_BUILDERS.chatRoomKey(familyId, roomId, recipientBlind, 3);
    const wrapped = await spa.wrapRoomKeyForMember(rawRoomKey, memberKp.publicKeyJwkStr, wrapAad);
    assert.ok(wrapped.startsWith("s1."));
    const unwrappedKey = await spa.unwrapRoomKeyForMember(memberKp.privateKey, wrapped, wrapAad);
    assert.ok(unwrappedKey, "Expected unwrapped AES-GCM room key");
    const msgEncryptedWithWrapped = await spa.encryptE2eeObject(
      unwrappedKey!,
      spa.AAD_BUILDERS.chatMsg(familyId, roomId, msgId),
      { text: "Private sub-room message" },
    );
    const directKey = await crypto.subtle.importKey("raw", rawRoomKey, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
    const decSub = await spa.decryptE2eeObject(directKey, spa.AAD_BUILDERS.chatMsg(familyId, roomId, msgId), msgEncryptedWithWrapped);
    assert.equal(decSub?.text, "Private sub-room message");

    // 3) Family Lifecycle Ledger & Covenant E2EE interop with Core
    const ledgerObj = {
      version: 1 as const,
      updatedAtMs: 1799999999000,
      billingCycle: "monthly" as const,
      defaultCurrency: "CNY" as const,
      renewalDay: 15,
      members: [{ accountBlindId: recipientBlind, joinDate: "2026-04-02", cooldownUnlockDate: "2027-04-02" }],
    };
    const webLedgerBlob = await spa.encryptE2eeObject(webKeys.kE2ee, spa.AAD_BUILDERS.familyLedger(familyId), ledgerObj);
    const coreLedger = await coreCrypto.decryptFamilyLedgerBlob(coreKeys.kE2ee, familyId, webLedgerBlob);
    assert.equal(coreLedger.renewalDay, 15);
    assert.equal(coreLedger.members[0]?.cooldownUnlockDate, "2027-04-02");

    const covObj = {
      version: 1 as const,
      updatedAtMs: 1799999999000,
      rules: ["Keep Overages = Never"],
      suggestedOverageSetting: "never" as const,
    };
    const webCovBlob = await spa.encryptE2eeObject(webKeys.kE2ee, spa.AAD_BUILDERS.familyCovenant(familyId), covObj);
    const coreCov = await coreCrypto.decryptFamilyCovenantBlob(coreKeys.kE2ee, familyId, webCovBlob);
    assert.equal(coreCov.suggestedOverageSetting, "never");
    assert.deepEqual(coreCov.rules, ["Keep Overages = Never"]);

    // 4) One-click Join Package interop & Pure Inline SVG QR Matrix
    const joinUri = spa.encodeJoinPackage({
      endpointUrl: "https://agy-api.example.com",
      familyId,
      enrollmentCode: "agy-enroll-v1-testcode1234567890abcdef",
      dashboardUrl: "https://agy.example.com",
    });
    const decoded = coreJoin.decodeJoinPackage(joinUri);
    assert.equal(decoded.version, 1);
    assert.equal(decoded.familyId, familyId);
    assert.equal(decoded.endpointUrl, "https://agy-api.example.com");
    assert.equal(decoded.enrollmentCode, "agy-enroll-v1-testcode1234567890abcdef");
    assert.equal("familyPasskey" in decoded, false);

    const qr = spa.buildPureSvgQrMatrix(joinUri);
    assert.ok(qr && qr.size >= 41 && qr.modules.length === qr.size);
    // Verify top-left 7x7 finder pattern outer ring is dark
    for (let i = 0; i < 7; i++) {
      assert.equal(qr.modules[0]![i], 1);
      assert.equal(qr.modules[6]![i], 1);
      assert.equal(qr.modules[i]![0], 1);
      assert.equal(qr.modules[i]![6], 1);
    }
  });

  it("3. verifies Google Play 12-month cooldown calculation & bilingual localized error dictionary", async () => {
    const spa = await importSpaModule();

    assert.equal(spa.computeGooglePlayCooldownUnlockDate("2026-04-02"), "2027-04-02");
    assert.equal(spa.computeGooglePlayCooldownUnlockDate("2024-02-29"), "2025-02-28");
    assert.equal(spa.computeGooglePlayCooldownUnlockDate("2027-02-28"), "2028-02-28");
    assert.equal(spa.computeGooglePlayCooldownUnlockDate("invalid"), "");

    assert.match(spa.localizeErrorCode("last_admin_cannot_be_demoted", "zh-CN"), /最后一位活跃管理员/);
    assert.match(spa.localizeErrorCode("last_admin_cannot_be_demoted", "en"), /last active admin/i);
    assert.match(spa.localizeErrorCode("pin_locked", "zh-CN", { retryAfterSec: 120 }), /120 秒/);
    assert.match(spa.localizeErrorCode("pin_locked", "en", { retryAfterSec: 120 }), /120s/);
    assert.match(spa.localizeErrorCode("allocated_sum_exceeds_pool", "en"), /100%/);
    assert.match(spa.localizeErrorCode("invalid_webhook_url", "zh-CN"), /HTTPS/);
    assert.match(spa.localizeErrorCode("client_upgrade_required", "en"), /upgrade/i);
    assert.match(spa.localizeErrorCode("client_upgrade_required", "zh-CN"), /升级/);
  });

  it("4. enforces ZERO undefined var(--*) in DASHBOARD_CSS, WCAG light-theme tokens, prefers-reduced-motion, and mobile nav fixes", () => {
    const definedVars = new Set(Array.from(DASHBOARD_CSS.matchAll(/(--[a-zA-Z0-9_-]+)\s*:/g)).map((m) => m[1]!));
    const usedVars = Array.from(
      new Set(Array.from(DASHBOARD_CSS.matchAll(/var\(\s*(--[a-zA-Z0-9_-]+)/g)).map((m) => m[1]!)),
    );
    const undefinedVars = usedVars.filter((v) => !definedVars.has(v));
    assert.deepEqual(undefinedVars, [], `Found undefined CSS variables: ${undefinedVars.join(", ")}`);

    // Regression guard against all 8 previously broken v0.5.0 variable names
    for (const badVar of [
      "--ink-secondary",
      "--border-subtle",
      "--surface-recessed",
      "--ink-primary",
      "--tier-L1",
      "--tier-L2",
      "--tier-L3",
      "--tier-L5",
    ]) {
      assert.equal(DASHBOARD_CSS.includes(`var(${badVar})`), false, `Broken CSS var ${badVar} must not exist`);
    }

    // WCAG AA violet tag token defined for light & dark themes
    assert.ok(definedVars.has("--tag-violet-ink"), "Expected --tag-violet-ink token");
    assert.match(DASHBOARD_CSS, /\.tag-chip--2\s*\{[^}]*var\(--tag-violet-ink\)/);
    assert.match(DASHBOARD_CSS, /html\[data-theme="light"\][\s\S]*--tag-violet-ink:\s*#4338CA/i);

    // Reduced-motion & mobile responsive guards
    assert.match(DASHBOARD_CSS, /@media\s*\(\s*prefers-reduced-motion:\s*reduce\s*\)/);
    assert.match(DASHBOARD_CSS, /\.telemetry-bar\s+\.v-sep\s*\{\s*display:\s*none;/);
  });

  it("5. enforces ZERO innerHTML/outerHTML/insertAdjacentHTML/eval/window.confirm/inline style/on*= handlers and accessible modal focus trap", () => {
    // Strict CSP & DOM-API-only invariants
    assert.equal(/\binnerHTML\b/.test(DASHBOARD_JS), false, "DASHBOARD_JS must not reference innerHTML");
    assert.equal(/\bouterHTML\b/.test(DASHBOARD_JS), false, "DASHBOARD_JS must not reference outerHTML");
    assert.equal(/\binsertAdjacentHTML\b/.test(DASHBOARD_JS), false, "DASHBOARD_JS must not reference insertAdjacentHTML");
    assert.equal(/\beval\s*\(/.test(DASHBOARD_JS), false, "DASHBOARD_JS must not call eval()");
    assert.equal(/\bwindow\.confirm\s*\(/.test(DASHBOARD_JS), false, "DASHBOARD_JS must not call window.confirm()");
    assert.equal(/\bwindow\.prompt\s*\(/.test(DASHBOARD_JS), false, "DASHBOARD_JS must not call window.prompt()");
    assert.equal(/\.style\./.test(DASHBOARD_JS), false, "DASHBOARD_JS must not assign inline .style.* properties");

    assert.equal(/<style\b/i.test(DASHBOARD_HTML), false, "DASHBOARD_HTML must not contain inline <style>");
    assert.equal(/\sstyle\s*=/i.test(DASHBOARD_HTML), false, "DASHBOARD_HTML must not contain inline style= attributes");
    assert.equal(/\son[a-z]+\s*=/i.test(DASHBOARD_HTML), false, "DASHBOARD_HTML must not contain inline on*= handlers");

    // Accessible modal focus trap & restoration checks
    assert.ok(DASHBOARD_JS.includes("getModalFocusableElements"));
    assert.ok(DASHBOARD_JS.includes("modalInvokingElement"));
    assert.ok(DASHBOARD_JS.includes('e.key === "Tab"'));
    assert.ok(DASHBOARD_JS.includes("e.shiftKey"));
    assert.match(DASHBOARD_HTML, /class="modal-card"[^>]*tabindex="-1"/);
  });

  it("6. enforces 100% zh-CN / en i18n key parity, zero missing HTML data-i18n or JS t() keys, and v0.7.0 version sync", async () => {
    const spa = await importSpaModule();
    const zhKeys = new Set(Object.keys(spa.I18N["zh-CN"]));
    const enKeys = new Set(Object.keys(spa.I18N.en));

    const onlyZh = Array.from(zhKeys).filter((k) => !enKeys.has(k));
    const onlyEn = Array.from(enKeys).filter((k) => !zhKeys.has(k));
    assert.deepEqual(onlyZh, [], `Keys only in zh-CN: ${onlyZh.join(", ")}`);
    assert.deepEqual(onlyEn, [], `Keys only in en: ${onlyEn.join(", ")}`);

    const htmlKeys = Array.from(
      new Set(Array.from(DASHBOARD_HTML.matchAll(/data-i18n(?:-[a-z-]+)?="([^"]+)"/g)).map((m) => m[1]!)),
    );
    const missingHtml = htmlKeys.filter((k) => !zhKeys.has(k) || !enKeys.has(k));
    assert.deepEqual(missingHtml, [], `Missing HTML data-i18n keys: ${missingHtml.join(", ")}`);

    const jsTKeys = Array.from(
      new Set(Array.from(DASHBOARD_JS.matchAll(/(?<![a-zA-Z0-9_$.])t\(\s*"([^"]+)"/g)).map((m) => m[1]!)),
    );
    const missingJs = jsTKeys.filter((k) => !zhKeys.has(k) || !enKeys.has(k));
    assert.deepEqual(missingJs, [], `Missing JS t() keys: ${missingJs.join(", ")}`);

    // v0.9.0 version sync across HTML footer, zh/en i18n footers, and key backup card
    assert.match(DASHBOARD_HTML, /agy-family-control v0\.9\.0/);
    assert.match(spa.I18N["zh-CN"].footerNote!, /v0\.9\.0/);
    assert.match(spa.I18N.en.footerNote!, /v0\.9\.0/);
    assert.match(DASHBOARD_JS, /agy-family-control v0\.9\.0 Offline Zero-Knowledge Key Backup Card/);
  });

  it("7. verifies CSV DDE formula neutralization, post-auth wrappedDataKeyBlob unlock flow, and v0.7.0 dashboard contract", async () => {
    const spa = await importSpaModule();

    // CSV DDE neutralization for =, +, -, @, \t, \r
    assert.equal(spa.escCsvCell("=CMD|' /C calc'!A0"), "\"'=CMD|' /C calc'!A0\"");
    assert.equal(spa.escCsvCell("+1+1"), "\"'+1+1\"");
    assert.equal(spa.escCsvCell("-2+3"), "\"'-2+3\"");
    assert.equal(spa.escCsvCell("@SUM(1,2)"), "\"'@SUM(1,2)\"");
    assert.equal(spa.escCsvCell("\t=1+1"), "\"'\t=1+1\"");
    assert.equal(spa.escCsvCell("\r=1+1"), "\"'\r=1+1\"");
    assert.equal(spa.escCsvCell('Alice "Admin"'), '"Alice ""Admin"""');
    assert.equal(spa.escCsvCell("normal-text"), '"normal-text"');

    // Post-auth wrappedDataKeyBlob unlock flow (pre-auth returns memberAuthProofHex + authKE2ee without needing unauth blob)
    const familyId = "00000000-0000-4000-8000-000000007070";
    const originalPasskey = "agy-fam-v1-b3JpZ2luYWxfZGF0YV9rZXlfMzJieXRlc18xMjM0NTY";
    const rotatedPasskey = "agy-fam-v1-cm90YXRlZF9sb2dpbl9rZXlfMzJieXRlc18xMjM0NTY";

    const preAuth = await spa.unlockFamilyCredentials(rotatedPasskey, familyId, null, 10000);
    assert.equal(preAuth.dataKeyUnwrapped, false);
    assert.ok(preAuth.authKE2ee, "Expected non-extractable authKE2ee for post-auth unwrap");
    assert.match(preAuth.memberAuthProofHex, /^[0-9a-f]{64}$/);

    // Post-auth envelope unwrap derives original data keys while retaining rotated memberAuthProofHex
    const envelope = await spa.wrapSecretWithOwnerKey(preAuth.authKE2ee!, familyId, "family_data_key", {
      familyKey: originalPasskey,
    });
    const postAuth = await spa.unlockFamilyCredentials(rotatedPasskey, familyId, envelope, 10000);
    assert.equal(postAuth.dataKeyUnwrapped, true);
    assert.equal(postAuth.authKE2ee, null);
    assert.equal(postAuth.memberAuthProofHex, preAuth.memberAuthProofHex);

    const directOrig = await spa.deriveFamilyKeys(originalPasskey, familyId, 10000);
    const aad = spa.AAD_BUILDERS.familyName(familyId);
    const ct = await spa.encryptE2eeObject(directOrig.kE2ee, aad, { name: "Post-Auth Verified" });
    const pt = await spa.decryptE2eeObject(postAuth.kE2ee, aad, ct);
    assert.equal(pt?.name, "Post-Auth Verified");

    // Verify v0.7.0 endpoints, onboarding guide, drill-down, touch charts & forensics UI hooks exist
    assert.ok(DASHBOARD_HTML.includes('id="auth-bootstrap-guide"'));
    assert.ok(DASHBOARD_HTML.includes("install-from-release.ps1"));
    assert.ok(DASHBOARD_HTML.includes("install.sh"));
    assert.ok(DASHBOARD_HTML.includes('id="chat-rekey-banner"'));
    assert.ok(DASHBOARD_HTML.includes('id="trends-range-tabs"'));
    assert.ok(DASHBOARD_HTML.includes('id="btn-sync-pricing-now"'));
    assert.ok(DASHBOARD_HTML.includes('id="form-min-client-version"'));
    assert.ok(DASHBOARD_HTML.includes('id="v2-rotate-epoch-cb"'));
    assert.ok(DASHBOARD_HTML.includes('id="forensics-summary-host"'));
    assert.ok(DASHBOARD_JS.includes("IntersectionObserver"));
    assert.ok(DASHBOARD_JS.includes("/api/v1/dashboard/members/"));
    assert.ok(DASHBOARD_JS.includes("/detail"));
    assert.ok(DASHBOARD_JS.includes("/rekey"));
    assert.ok(DASHBOARD_JS.includes("/api/v1/dashboard/keys/rotate-epoch"));
    assert.ok(DASHBOARD_JS.includes("/api/v1/dashboard/min-client-version"));
    assert.ok(DASHBOARD_JS.includes("/api/v1/dashboard/pricing-sync"));

    // Cross-package backend contract alignment checks (members/:blindId/detail & forensics.ts)
    const h1 = Date.UTC(2026, 11, 11, 10, 0, 0);
    const h2 = Date.UTC(2026, 11, 11, 11, 0, 0);
    const agg24 = spa.aggregateCadenceSeries(
      [
        { hourMs: h2, bucketId: "3p-5h", stepsCount: 3, totalTokens: 1000, costMicroUsd: 200 },
        { hourMs: h1, bucketId: "3p-5h", stepsCount: 2, totalTokens: 500, costMicroUsd: 100 },
        { hourMs: h1, bucketId: "gemini-5h", stepsCount: 4, totalTokens: 700, costMicroUsd: 150 },
      ],
      "24h",
    );
    assert.equal(agg24.length, 2);
    assert.equal(agg24[0]!.hourMs, h1);
    assert.equal(agg24[0]!.stepsCount, 6);
    assert.equal(agg24[0]!.totalTokens, 1200);
    assert.equal(agg24[0]!.costMicroUsd, 250);
    assert.match(agg24[0]!.hourKey!, /^\d{2}:00$/);

    const agg7d = spa.aggregateCadenceSeries(
      [
        { dayKey: "2026-12-11", bucketId: "3p-5h", stepsCount: 5, totalTokens: 2000, costMicroUsd: 400 },
        { dayKey: "2026-12-10", bucketId: "gemini-5h", stepsCount: 1, totalTokens: 300, costMicroUsd: 50 },
        { dayKey: "2026-12-11", bucketId: "gemini-5h", stepsCount: 2, totalTokens: 600, costMicroUsd: 100 },
      ],
      "7d",
    );
    assert.equal(agg7d.length, 2);
    assert.equal(agg7d[0]!.dayKey, "2026-12-10");
    assert.equal(agg7d[1]!.dayKey, "2026-12-11");
    assert.equal(agg7d[1]!.stepsCount, 7);
    assert.equal(agg7d[1]!.costMicroUsd, 500);

    // All 10 live ForensicsEventKind values must map explicitly (never fall through to violationRestrictedAttempt)
    const fallbackLabel = spa.I18N["zh-CN"].violationRestrictedAttempt;
    for (const fKind of [
      "bucket.rollback",
      "session.wipe",
      "payload.anomaly",
      "lock.bypassed",
      "version.downgrade",
      "solo.underreport",
      "drop.suspect",
      "attest.nonce_mismatch",
      "hooks.hash_mismatch",
      "integrity.omitted",
    ]) {
      const mapped = spa.formatViolationKindLabel(fKind);
      assert.notEqual(mapped.text, fallbackLabel, `Forensics kind ${fKind} must not fall through to default`);
    }

    // Backend member detail field alignment checks
    assert.ok(DASHBOARD_JS.includes("item.sealedBlob || item.sealedModelBlob"));
    assert.ok(DASHBOARD_JS.includes("d.versionRecovery"));
    assert.ok(DASHBOARD_JS.includes("vr.recoveredAtMs == null"));
    assert.ok(DASHBOARD_JS.includes("vr?.requiredVersion"));
    assert.ok(DASHBOARD_JS.includes("mForensics.soloRate.samples"));
    assert.ok(DASHBOARD_JS.includes("mForensics.dropCorrelation?.hits"));
    assert.ok(DASHBOARD_JS.includes("mForensics.dropCorrelation?.total"));
  });
});
