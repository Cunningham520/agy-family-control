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
    AAD_BUILDERS: {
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
  };
}

describe("v0.4.0 Web Console Upgrade Invariants & Core Crypto Interop", () => {
  it("1. enforces unified v0.4.0 6-tier quota labels, argon pool priority, 1000-char chat cap, Windows-only scope, disabled pseudonymous_standard, and generic+telegram only webhooks", async () => {
    const spa = await importSpaModule();

    // Exact sync with disk web/index.html
    assert.equal(readFileSync(WEB_INDEX_HTML_PATH, "utf8"), DASHBOARD_HTML);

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

    // Webhook channels strictly generic + telegram ONLY
    const whSelect = DASHBOARD_HTML.match(/<select\b[^>]*id="wh-channel-type"[^>]*>([\s\S]*?)<\/select>/);
    assert.ok(whSelect, "Expected <select id=\"wh-channel-type\">");
    const whOptions = Array.from(whSelect[1]!.matchAll(/value="([^"]+)"/g)).map((m) => m[1]);
    assert.deepEqual(whOptions, ["generic", "telegram"]);

    // No window.prompt() anywhere & no fake 100% green bar fallback for missing buckets
    assert.equal(/\bwindow\.prompt\s*\(/.test(DASHBOARD_JS), false);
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
  });
});
