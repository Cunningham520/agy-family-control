import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { startNodeServer } from "../src/server.mjs";
import * as coreCrypto from "../../core/src/crypto-e2ee.ts";
import { DASHBOARD_JS } from "../../cf-hub/src/web-assets.ts";
import { computeV2KeyAuthHashHex } from "../../cf-hub/src/access-jwt.ts";

async function importSpaModule() {
  const url = `data:text/javascript;base64,${Buffer.from(DASHBOARD_JS, "utf8").toString("base64")}`;
  return await import(url);
}

describe("Multi-Family Single-Hub & Self-Contained Single-String Keys", () => {
  it("1. self-contained key codecs (v2, v3, s1) are byte-for-byte compatible between core, web SPA, and legacy v0.9.0 clients", async () => {
    const spa = await importSpaModule();
    const fid = "c8fc09ce-8c07-4edf-88e8-952a76e95827";
    const otherFid = "7c7386d3-fa23-4824-a638-0458b2570d32";

    // Compact UUID roundtrip + exact parity between core & SPA
    const coreCompact = coreCrypto.uuidToCompactB64Url(fid);
    const spaCompact = spa.uuidToCompactB64Url(fid);
    assert.equal(coreCompact.length, 22);
    assert.equal(coreCompact, spaCompact);
    assert.equal(coreCrypto.compactB64UrlToUuid(coreCompact), fid);
    assert.equal(spa.compactB64UrlToUuid(spaCompact), fid);
    assert.equal(coreCrypto.compactB64UrlToUuid("not-a-valid-token"), null);
    assert.equal(spa.compactB64UrlToUuid("not-a-valid-token"), null);

    // Newly generated self-contained keys embed familyId cleanly
    const famV2 = spa.generateFamilyPasskey(fid);
    const ownV3 = spa.generateOwnerMasterKey(fid);
    assert.match(famV2, /^agy-fam-v2-[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}$/);
    assert.match(ownV3, /^agy-own-v3-[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}$/);

    const parsedFamCore = coreCrypto.parseSelfContainedKey(famV2);
    const parsedFamSpa = spa.parseSelfContainedKey(famV2);
    assert.deepEqual(parsedFamCore, parsedFamSpa);
    assert.equal(parsedFamCore.kind, "family");
    assert.equal(parsedFamCore.familyId, fid);
    assert.equal(parsedFamCore.secretForKdf, famV2);
    assert.equal(parsedFamCore.selfContained, true);
    assert.equal(parsedFamCore.wrappedLegacy, false);

    const parsedOwnSpa = spa.parseSelfContainedKey(ownV3);
    assert.equal(parsedOwnSpa.kind, "owner");
    assert.equal(parsedOwnSpa.familyId, fid);
    assert.equal(parsedOwnSpa.secretForKdf, ownV3);

    // Core <-> Web SPA crypto parity for self-contained v2/v3 keys
    const [coreFamKeys, spaFamKeys, coreOwnKeys, spaOwnKeys] = await Promise.all([
      coreCrypto.deriveFamilyKeys(famV2, fid, 10_000),
      spa.deriveFamilyKeys(famV2, fid, 10_000),
      coreCrypto.deriveOwnerKeys(ownV3, fid, 10_000),
      spa.deriveOwnerKeys(ownV3, fid, 10_000),
    ]);
    assert.equal(coreFamKeys.memberAuthProofHex, spaFamKeys.memberAuthProofHex);
    assert.equal(coreOwnKeys.ownerAuthProofHex, spaOwnKeys.ownerAuthProofHex);
    coreFamKeys.zeroizeMasterKey();

    // Portable s1 wrapper for EXISTING legacy v1/v2 keys derives IDENTICAL proofs without rotation!
    const legacyFam = coreCrypto.generateFamilyPasskey();
    const legacyOwn = coreCrypto.generateOwnerMasterKey();
    assert.ok(legacyFam.startsWith("agy-fam-v1-"));
    assert.ok(legacyOwn.startsWith("agy-own-v2-"));

    const wrappedFam = spa.wrapKeyWithFamilyId(legacyFam, fid, "family");
    const wrappedOwn = spa.wrapKeyWithFamilyId(legacyOwn, fid, "owner");
    assert.ok(wrappedFam.startsWith("agy-fam-s1-"));
    assert.ok(wrappedOwn.startsWith("agy-own-s1-"));
    assert.equal(coreCrypto.wrapKeyWithFamilyId(legacyFam, fid, "family"), wrappedFam);
    // Wrapping an already self-contained key is idempotent (no double-wrap)
    assert.equal(spa.wrapKeyWithFamilyId(famV2, fid), famV2);
    assert.equal(spa.wrapKeyWithFamilyId(wrappedFam, fid), wrappedFam);

    const [origFamDerived, wrappedFamDerivedCore, wrappedFamDerivedSpa] = await Promise.all([
      coreCrypto.deriveFamilyKeys(legacyFam, fid, 10_000),
      coreCrypto.deriveFamilyKeys(wrappedFam, fid, 10_000),
      spa.deriveFamilyKeys(wrappedFam, fid, 10_000),
    ]);
    assert.equal(wrappedFamDerivedCore.memberAuthProofHex, origFamDerived.memberAuthProofHex);
    assert.equal(wrappedFamDerivedSpa.memberAuthProofHex, origFamDerived.memberAuthProofHex);
    origFamDerived.zeroizeMasterKey();
    wrappedFamDerivedCore.zeroizeMasterKey();

    const [origOwnDerived, wrappedOwnDerivedCore, wrappedOwnDerivedSpa] = await Promise.all([
      coreCrypto.deriveOwnerKeys(legacyOwn, fid, 10_000),
      coreCrypto.deriveOwnerKeys(wrappedOwn, fid, 10_000),
      spa.deriveOwnerKeys(wrappedOwn, fid, 10_000),
    ]);
    assert.equal(wrappedOwnDerivedCore.ownerAuthProofHex, origOwnDerived.ownerAuthProofHex);
    assert.equal(wrappedOwnDerivedSpa.ownerAuthProofHex, origOwnDerived.ownerAuthProofHex);

    // Mismatched familyId MUST reject fail-closed
    await assert.rejects(() => coreCrypto.deriveFamilyKeys(famV2, otherFid, 10_000), /does not match/);
    await assert.rejects(() => spa.deriveOwnerKeys(ownV3, otherFid, 10_000), /mismatch/i);
  });

  it("2. hosts 3 isolated families on 1 single-origin Hub with site-admin switcher, self-contained login, legacy pepper compatibility & separate DOs", async () => {
    const tmpDir = mkdtempSync(join(tmpdir(), "agy-multifam-test-"));
    const dbPath = join(tmpDir, "hub.db");
    const primaryPepper = "p".repeat(64);
    const legacyPepper2 = "2".repeat(64);
    const legacyPepper3 = "3".repeat(64);
    const adminToken = "t".repeat(48);

    const inst = await startNodeServer({
      port: 0,
      host: "127.0.0.1",
      dbPath,
      dashboardAdminToken: adminToken,
      serverAccessPepper: primaryPepper,
      legacyServerAccessPeppers: `${legacyPepper2},${legacyPepper3}`,
      singleOriginMode: "true",
      allowInsecureHttp: "true",
      disableBackgroundJobs: true,
    });

    try {
      const baseUrl = `http://127.0.0.1:${inst.port}`;
      const dashHeaders = (extra = {}) => ({
        "Content-Type": "application/json",
        "X-Requested-With": "agy-fc-dashboard",
        Origin: baseUrl,
        ...extra,
      });

      // Verify migration 0010 applied
      const migRows = (await inst.d1.prepare("SELECT filename FROM _agy_migrations").all()).results;
      assert.ok(migRows.some((r) => r.filename === "0010_multi_family.sql"));

      const f1 = "11111111-1111-4111-8111-111111111111";
      const f2 = "22222222-2222-4222-8222-222222222222";
      const f3 = "33333333-3333-4333-8333-333333333333";

      // 1) Initial bootstrap Family 1 (preserves P1-13 singleton bootstrap 409)
      const boot1 = await fetch(`${baseUrl}/api/v1/dashboard/bootstrap`, {
        method: "POST",
        headers: dashHeaders({ "X-Agy-Admin-Token": adminToken }),
        body: JSON.stringify({
          familyId: f1,
          adminAccountBlindId: "1".repeat(64),
          adminAccessPolicy: "authorized",
          privacyMode: "e2ee_strict",
        }),
      });
      assert.equal(boot1.status, 201);

      const bootDup = await fetch(`${baseUrl}/api/v1/dashboard/bootstrap`, {
        method: "POST",
        headers: dashHeaders({ "X-Agy-Admin-Token": adminToken }),
        body: JSON.stringify({
          familyId: f2,
          adminAccountBlindId: "2".repeat(64),
        }),
      });
      assert.equal(bootDup.status, 409);

      // 2) Site Admin creates Family 2 & Family 3 via POST /api/v1/dashboard/admin/families
      const create2 = await fetch(`${baseUrl}/api/v1/dashboard/admin/families`, {
        method: "POST",
        headers: dashHeaders({ "X-Agy-Admin-Token": adminToken }),
        body: JSON.stringify({
          familyId: f2,
          adminAccountBlindId: "2".repeat(64),
          adminAccessPolicy: "authorized",
          privacyMode: "e2ee_strict",
        }),
      });
      assert.equal(create2.status, 201);

      const create2Dup = await fetch(`${baseUrl}/api/v1/dashboard/admin/families`, {
        method: "POST",
        headers: dashHeaders({ "X-Agy-Admin-Token": adminToken }),
        body: JSON.stringify({
          familyId: f2,
          adminAccountBlindId: "a".repeat(64),
        }),
      });
      assert.equal(create2Dup.status, 409);

      const create3 = await fetch(`${baseUrl}/api/v1/dashboard/admin/families`, {
        method: "POST",
        headers: dashHeaders({ "X-Agy-Admin-Token": adminToken }),
        body: JSON.stringify({
          familyId: f3,
          adminAccountBlindId: "3".repeat(64),
          adminAccessPolicy: "restricted",
          privacyMode: "e2ee_strict",
        }),
      });
      assert.equal(create3.status, 201);

      // 3) Unauthenticated /family-info MUST NOT leak family IDs when >1 families exist
      const famInfo = await (await fetch(`${baseUrl}/api/v1/dashboard/family-info`)).json();
      assert.equal(famInfo.needsBootstrap, false);
      assert.equal(famInfo.familyId, null);
      assert.equal(famInfo.requiresFamilyId, true);
      assert.equal(famInfo.singleOriginMode, true);

      // 4) Site Admin lists all 3 families & can target each via X-Agy-Family-Id
      const listResp = await fetch(`${baseUrl}/api/v1/dashboard/admin/families`, {
        headers: { "X-Agy-Admin-Token": adminToken },
      });
      assert.equal(listResp.status, 200);
      const listJson = await listResp.json();
      assert.equal(listJson.families.length, 3);
      assert.deepEqual(
        listJson.families.map((x) => x.familyId),
        [f1, f2, f3],
      );

      for (const fid of [f1, f2, f3]) {
        const sumResp = await fetch(`${baseUrl}/api/v1/dashboard/summary`, {
          headers: { "X-Agy-Admin-Token": adminToken, "X-Agy-Family-Id": fid },
        });
        assert.equal(sumResp.status, 200);
        const sumJson = await sumResp.json();
        assert.equal(sumJson.family.familyId, fid);
        assert.equal(sumJson.authScope, "admin_token");
      }

      // Invalid / unknown X-Agy-Family-Id returns 400 / 404
      const badIdResp = await fetch(`${baseUrl}/api/v1/dashboard/summary`, {
        headers: { "X-Agy-Admin-Token": adminToken, "X-Agy-Family-Id": "not-uuid" },
      });
      assert.equal(badIdResp.status, 400);
      const missingIdResp = await fetch(`${baseUrl}/api/v1/dashboard/summary`, {
        headers: {
          "X-Agy-Admin-Token": adminToken,
          "X-Agy-Family-Id": "99999999-9999-4999-8999-999999999999",
        },
      });
      assert.equal(missingIdResp.status, 404);

      // 5) Provision self-contained Dual Keys for Family 1 (primary pepper) &
      //    simulate merged Family 2/3 Dual Keys hashed under legacy peppers!
      const f1FamKey = coreCrypto.generateFamilyPasskey(f1);
      const f1OwnKey = coreCrypto.generateOwnerMasterKey(f1);
      const [f1FamDerived, f1OwnDerived, kp1] = await Promise.all([
        coreCrypto.deriveFamilyKeys(f1FamKey, f1, 10_000),
        coreCrypto.deriveOwnerKeys(f1OwnKey, f1, 10_000),
        coreCrypto.generateOwnerAsymmetricKeyPair(),
      ]);
      const fakeBlob = "v1.AAAAAAAAAAAAAAAA.BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB";
      const setupF1 = await fetch(`${baseUrl}/api/v1/dashboard/v2-keys`, {
        method: "POST",
        headers: dashHeaders({ "X-Agy-Admin-Token": adminToken, "X-Agy-Family-Id": f1 }),
        body: JSON.stringify({
          memberAuthProofHex: f1FamDerived.memberAuthProofHex,
          ownerAuthProofHex: f1OwnDerived.ownerAuthProofHex,
          adminPublicKeySpkiB64: kp1.publicKeySpkiB64,
          wrappedAdminPrivateKeyBlob: fakeBlob,
          wrappedFamilyKeyForOwnerBlob: fakeBlob,
          keyVersion: 1,
        }),
      });
      assert.equal(setupF1.status, 200);

      // Family 2 & 3: simulate merged rows hashed with legacyPepper2 & legacyPepper3
      const f2LegacyFam = coreCrypto.generateFamilyPasskey();
      const f2LegacyOwn = coreCrypto.generateOwnerMasterKey();
      const f2PortableFam = coreCrypto.wrapKeyWithFamilyId(f2LegacyFam, f2, "family");
      const f2PortableOwn = coreCrypto.wrapKeyWithFamilyId(f2LegacyOwn, f2, "owner");
      const [f2FamDerived, f2OwnDerived] = await Promise.all([
        coreCrypto.deriveFamilyKeys(f2PortableFam, f2, 10_000),
        coreCrypto.deriveOwnerKeys(f2PortableOwn, f2, 10_000),
      ]);
      await inst.d1
        .prepare(
          `INSERT INTO family_v2_keys (
             family_id, member_auth_hash, owner_auth_hash,
             admin_public_key_spki_b64, wrapped_admin_private_key_blob,
             wrapped_family_key_for_owner_blob, key_version, updated_at_ms
           ) VALUES (?, ?, ?, ?, ?, ?, 1, ?)`,
        )
        .bind(
          f2,
          await computeV2KeyAuthHashHex(legacyPepper2, "member", f2FamDerived.memberAuthProofHex),
          await computeV2KeyAuthHashHex(legacyPepper2, "owner", f2OwnDerived.ownerAuthProofHex),
          kp1.publicKeySpkiB64,
          fakeBlob,
          fakeBlob,
          Date.now(),
        )
        .run();

      const f3LegacyOwn = coreCrypto.generateOwnerMasterKey();
      const f3OwnDerived = await coreCrypto.deriveOwnerKeys(f3LegacyOwn, f3, 10_000);
      await inst.d1
        .prepare(
          `INSERT INTO family_v2_keys (
             family_id, member_auth_hash, owner_auth_hash,
             admin_public_key_spki_b64, wrapped_admin_private_key_blob,
             wrapped_family_key_for_owner_blob, key_version, updated_at_ms
           ) VALUES (?, ?, ?, ?, ?, ?, 1, ?)`,
        )
        .bind(
          f3,
          await computeV2KeyAuthHashHex(legacyPepper3, "member", "c".repeat(64)),
          await computeV2KeyAuthHashHex(legacyPepper3, "owner", f3OwnDerived.ownerAuthProofHex),
          kp1.publicKeySpkiB64,
          fakeBlob,
          fakeBlob,
          Date.now(),
        )
        .run();

      // 6) Verify single-key login routes directly to exact family + enforces strict cross-family isolation!
      // Family 1 owner key (even with spoofed X-Agy-Family-Id: f2) MUST ONLY see Family 1!
      const f1OwnSum = await fetch(`${baseUrl}/api/v1/dashboard/summary`, {
        headers: {
          "X-Agy-Owner-Proof": f1OwnDerived.ownerAuthProofHex,
          "X-Agy-Family-Id": f2,
        },
      });
      assert.equal(f1OwnSum.status, 200);
      assert.equal((await f1OwnSum.json()).family.familyId, f1);

      // Family 2 member key (hashed with legacyPepper2!) MUST ONLY see Family 2!
      const f2FamSum = await fetch(`${baseUrl}/api/v1/dashboard/summary`, {
        headers: {
          "X-Agy-Family-Proof": f2FamDerived.memberAuthProofHex,
          "X-Agy-Family-Id": f1,
        },
      });
      assert.equal(f2FamSum.status, 200);
      assert.equal((await f2FamSum.json()).family.familyId, f2);

      // Family 3 owner key (hashed with legacyPepper3!) MUST ONLY see Family 3!
      const f3OwnSum = await fetch(`${baseUrl}/api/v1/dashboard/summary`, {
        headers: { "X-Agy-Owner-Proof": f3OwnDerived.ownerAuthProofHex },
      });
      assert.equal(f3OwnSum.status, 200);
      assert.equal((await f3OwnSum.json()).family.familyId, f3);

      // Security gate: per-family owner_key and family_key MUST get 403 on /admin/families!
      const ownListDenied = await fetch(`${baseUrl}/api/v1/dashboard/admin/families`, {
        headers: { "X-Agy-Owner-Proof": f1OwnDerived.ownerAuthProofHex },
      });
      assert.equal(ownListDenied.status, 403);
      const famListDenied = await fetch(`${baseUrl}/api/v1/dashboard/admin/families`, {
        headers: { "X-Agy-Family-Proof": f2FamDerived.memberAuthProofHex },
      });
      assert.equal(famListDenied.status, 403);
      const ownCreateDenied = await fetch(`${baseUrl}/api/v1/dashboard/admin/families`, {
        method: "POST",
        headers: dashHeaders({ "X-Agy-Owner-Proof": f1OwnDerived.ownerAuthProofHex }),
        body: JSON.stringify({
          familyId: "44444444-4444-4444-8444-444444444444",
          adminAccountBlindId: "4".repeat(64),
        }),
      });
      assert.equal(ownCreateDenied.status, 403);

      // 7) Verify agent enrollment + Ed25519 device routing works for multiple families on the SAME URL!
      for (const [fid, blindId] of [[f1, "1".repeat(64)], [f2, "2".repeat(64)]]) {
        const codeResp = await fetch(`${baseUrl}/api/v1/dashboard/enroll-code`, {
          method: "POST",
          headers: dashHeaders({ "X-Agy-Admin-Token": adminToken, "X-Agy-Family-Id": fid }),
          body: JSON.stringify({ boundAccountBlindId: blindId }),
        });
        assert.equal(codeResp.status, 200);
        const { enrollmentCode } = await codeResp.json();
        const devKp = await coreCrypto.generateDeviceEd25519KeyPair();
        const deviceId = crypto.randomUUID();
        const enrollResp = await fetch(`${baseUrl}/api/v1/agent/enroll`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            deviceId,
            enrollmentCode,
            publicKeySpkiB64: devKp.publicKeySpkiB64,
          }),
        });
        assert.equal(enrollResp.status, 200);
        const enrollJson = await enrollResp.json();
        assert.equal(enrollJson.enrolled, true);
        assert.equal(enrollJson.familyId, fid);
      }

      f1FamDerived.zeroizeMasterKey();
      f2FamDerived.zeroizeMasterKey();
      kp1.zeroizePrivateKey();
    } finally {
      await inst.close();
      rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5 });
    }
  });
});
