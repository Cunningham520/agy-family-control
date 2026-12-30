import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { it, type TestContext } from "node:test";

import { computeV2KeyAuthHashHex } from "../src/access-jwt.ts";
import {
  consumeEnrollmentCodeAndRegisterDevice,
  getDeviceBoundAccounts,
  getPriceCatalogForFamily,
  issueOneTimeEnrollmentCodes,
} from "../src/d1-storage.ts";
import worker from "../src/index.ts";
import type { Env } from "../src/types.ts";

const familyA = "11111111-1111-4111-8111-111111111111";
const familyB = "22222222-2222-4222-8222-222222222222";
const device = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const seatA = "a".repeat(64);
const seatB = "b".repeat(64);
const now = Date.UTC(2026, 11, 30);

// Run the production SQL against real SQLite. Keep batch synchronous inside
// the transaction, just like the server adapter, including error rollback.
function database(t: TestContext, legacy = false) {
  const sql = new DatabaseSync(":memory:");
  t.after(() => sql.close());
  const dir = new URL("../migrations/", import.meta.url);
  for (const name of readdirSync(dir).filter(n => /^\d{4}_.+\.sql$/.test(n)).sort()) {
    sql.exec(readFileSync(new URL(name, dir), "utf8"));
    if (legacy) break;
  }
  const prepare = (query: string, args: SQLInputValue[] = []) => ({
    bind(...values: SQLInputValue[]) { return prepare(query, values); },
    async first() { return sql.prepare(query).get(...args) ?? null; },
    async all() { return { success: true, results: sql.prepare(query).all(...args) }; },
    runSync() {
      const info = sql.prepare(query).run(...args);
      return { success: true, meta: { changes: Number(info.changes) } };
    },
    async run() { return this.runSync(); },
  });
  const db = {
    prepare,
    async batch(stmts: Array<ReturnType<typeof prepare>>) {
      sql.exec("BEGIN IMMEDIATE");
      try {
        const results = stmts.map(stmt => stmt.runSync());
        sql.exec("COMMIT");
        return results;
      } catch (error) {
        sql.exec("ROLLBACK");
        throw error;
      }
    },
  } as unknown as D1Database;
  const invite = async (familyId: string, seat?: string) =>
    (await issueOneTimeEnrollmentCodes(db, familyId, now, { boundAccountBlindId: seat }))[0]!;
  const enroll = (code: string, key: string, deviceId = device) =>
    consumeEnrollmentCodeAndRegisterDevice(db, {
      deviceId, enrollmentCode: code, publicKeySpkiB64: key.repeat(44),
    }, now);
  return { sql, db, enroll, invite };
}

for (const legacy of [false, true]) {
  it(`keeps the original device and the unused invitation on a family conflict (legacy=${legacy})`, async t => {
    const { sql, db, invite, enroll } = database(t, legacy);
    const a = await invite(familyA, seatA);
    const b = await invite(familyB, seatB);
    assert.ok((await enroll(a.enrollmentCode, "A")).ok);
    const before = sql.prepare("SELECT * FROM devices").get();
    assert.deepEqual(await enroll(b.enrollmentCode, "B", device.toUpperCase()), {
      ok: false, status: 409, errorCode: "device_id_conflict",
    });
    assert.deepEqual(sql.prepare("SELECT * FROM devices").get(), before);
    assert.deepEqual(await getDeviceBoundAccounts(db, device), legacy ? [] : [seatA]);
    const unclaimed = sql.prepare("SELECT * FROM enrollment_codes WHERE code_sha256=?").get(b.codeHash);
    assert.equal(unclaimed?.consumed_at_ms, null);
    assert.equal(unclaimed?.consumed_by_device_id, null);
    assert.ok((await enroll(b.enrollmentCode, "B", crypto.randomUUID())).ok);
  });
}

it("a device ID registered concurrently in two families only consumes the winning code", async t => {
  const { sql, db, invite, enroll } = database(t);
  const a = await invite(familyA, seatA);
  const b = await invite(familyB, seatB);
  const results = await Promise.all([enroll(a.enrollmentCode, "A"), enroll(b.enrollmentCode, "B")]);
  assert.equal(results.filter(r => r.ok).length, 1);
  const winner = results[0]!.ok ? 0 : 1;
  assert.deepEqual(results[1 - winner], { ok: false, status: 409, errorCode: "device_id_conflict" });
  const winningSeat = winner === 0 ? seatA : seatB;
  const other = winner === 0 ? familyB : familyA;
  const otherCode = winner === 0 ? b : a;
  // Old hubs may have left a binding behind after incorrectly moving a device.
  sql.prepare("INSERT INTO device_bound_accounts VALUES (?, ?, ?, ?)").run(device, other, "c".repeat(64), now);
  assert.deepEqual(await getDeviceBoundAccounts(db, device), [winningSeat]);
  assert.ok((await enroll(otherCode.enrollmentCode, "C", crypto.randomUUID())).ok);
});

it("two concurrent registrations cannot share a code or carry old seats to a new key", async t => {
  const { sql, db, invite, enroll } = database(t);
  const code = (await invite(familyA, seatA)).enrollmentCode;
  const results = await Promise.all([enroll(code, "A"), enroll(code, "B")]);
  const winner = results.findIndex(r => r.ok);
  assert.equal(results.filter(r => r.ok).length, 1);
  assert.equal(sql.prepare("SELECT public_key_spki_b64 AS key FROM devices").get()?.key,
    (winner === 0 ? "A" : "B").repeat(44));
  sql.prepare("INSERT INTO device_bound_accounts VALUES (?, ?, ?, ?)").run(device, familyA, seatB, now);
  const next = await invite(familyA, seatB);
  assert.ok((await enroll(next.enrollmentCode, "C")).ok);
  assert.deepEqual(await getDeviceBoundAccounts(db, device), [seatB]);
  assert.ok((await enroll((await invite(familyA)).enrollmentCode, "D")).ok);
  assert.deepEqual(await getDeviceBoundAccounts(db, device), []);
  assert.equal(sql.prepare("SELECT bound_account_blind_id AS seat FROM devices").get()?.seat, null);
});

it("rolls back the entire enrollment when a binding write fails", async t => {
  const { sql, db, invite, enroll } = database(t);
  assert.ok((await enroll((await invite(familyA, seatA)).enrollmentCode, "A")).ok);
  const before = sql.prepare("SELECT * FROM devices").get();
  const code = await invite(familyA, seatB);
  sql.exec(`CREATE TRIGGER fail_bind BEFORE INSERT ON device_bound_accounts
            BEGIN SELECT RAISE(ABORT, 'binding unavailable'); END`);
  await assert.rejects(enroll(code.enrollmentCode, "B"), /binding unavailable/);
  assert.deepEqual(sql.prepare("SELECT * FROM devices").get(), before);
  assert.deepEqual(await getDeviceBoundAccounts(db, device), [seatA]);
  sql.exec("DROP TRIGGER fail_bind");
  assert.ok((await enroll(code.enrollmentCode, "B")).ok);
});

const model = "gemini-test-catalog";
const manual = { entries: [{
  modelPattern: model, bucketGroup: "gemini", inputPerM: 1.1,
  outputPerM: 5, cacheReadPerM: 0.11, cacheWritePerM: 1.1,
}] };

async function dashboard(t: TestContext) {
  const { sql, db } = database(t);
  const proof = "1".repeat(64);
  const pepper = "synthetic-hub-test-pepper";
  const admin = "synthetic-hub-test-site-admin";
  const addFamily = (id: string, seat: string, version: number) => {
    sql.prepare(`INSERT INTO families
      (family_id, singleton_key, owner_account_blind_id, created_at_ms, policy_revision, price_catalog_version)
      VALUES (?, ?, ?, ?, ?, ?)`).run(id, id === familyA ? 1 : null, seat, now, version + 10, version);
    sql.prepare(`INSERT INTO family_accounts
      (account_blind_id, family_id, role, access_policy, updated_at_ms)
      VALUES (?, ?, 'admin', 'authorized', ?)`).run(seat, id, now);
  };
  addFamily(familyA, seatA, 1);
  sql.prepare(`INSERT INTO family_v2_keys (family_id, member_auth_hash, owner_auth_hash,
    admin_public_key_spki_b64, wrapped_admin_private_key_blob, wrapped_family_key_for_owner_blob,
    key_version, updated_at_ms) VALUES (?, ?, ?, 'test', 'test', 'test', 1, ?)`)
    .run(familyA, "2".repeat(64), await computeV2KeyAuthHashHex(pepper, "owner", proof), now);

  const notified: string[] = [];
  let fetches = 0;
  const env: Env = {
    DB: db,
    FAMILY_HUB: {
      idFromName: (name: string) => name,
      get: (id: string) => ({
        async fetch(_url: string, init: RequestInit) {
          const body = JSON.parse(String(init.body));
          if (body.reason === "price_catalog_updated" && body.familyId === id) {
            notified.push(`${id}:${body.policyRevision}`);
          }
          return new Response("{}");
        },
      }),
    } as unknown as DurableObjectNamespace,
    DASHBOARD_HOST: "agy.example.com",
    AGENT_API_HOST: "agent.example.com",
    SERVER_ACCESS_PEPPER: pepper,
    DASHBOARD_ADMIN_TOKEN: admin,
    __TEST_NOW_MS: () => now,
    __TEST_PRICING_FETCHER: async () => {
      fetches++;
      return Response.json({ google: { models: {
        [model]: { cost: { input: fetches === 1 ? 3.5 : 4, output: 8 } },
        "gemini-test-other": { cost: { input: 2, output: 6 } },
        "gemini-test-third": { cost: { input: 1, output: 3 } },
      } } });
    },
  };
  function mutate(site: boolean, operation: "sync" | "put") {
    const sync = operation === "sync";
    const path = sync ? "pricing-sync" : "price-catalog";
    return worker.fetch(new Request(`https://agy.example.com/api/v1/dashboard/${path}`, {
      method: sync ? "POST" : "PUT",
      headers: {
        Host: "agy.example.com",
        "Content-Type": "application/json",
        "X-Requested-With": "agy-fc-dashboard",
        ...(site ? { "X-Agy-Admin-Token": admin, "X-Agy-Family-Id": familyB }
          : { "X-Agy-Owner-Proof": proof }),
      },
      body: JSON.stringify(sync ? { source: "models.dev", force: true } : manual),
    }), env);
  }
  return { db, mutate, notified, addFamily, fetches: () => fetches };
}

it("keeps owner pricing on a single family and requires site admin once a second family exists", async t => {
  const h = await dashboard(t);
  assert.equal((await h.mutate(false, "sync")).status, 200);
  assert.equal((await h.mutate(false, "put")).status, 200);
  assert.deepEqual(h.notified, [`${familyA}:12`, `${familyA}:13`]);
  h.addFamily(familyB, seatB, 8);
  for (const op of ["put", "sync"] as const) {
    const res = await h.mutate(false, op);
    assert.equal(res.status, 403);
    assert.equal((await res.json() as { error: string }).error, "site_admin_required_on_multi_family_hub");
  }
  assert.equal(h.fetches(), 1);
  assert.equal(h.notified.length, 2);
});

it("notifies every family at its own revision and keeps the web override after a second upstream sync", async t => {
  const h = await dashboard(t);
  h.addFamily(familyB, seatB, 8);
  for (const [op, version] of [["sync", 9], ["put", 10], ["sync", 10]] as const) {
    const response = await h.mutate(true, op);
    assert.equal(response.status, 200);
    assert.equal((await response.json() as { priceCatalogVersion: number }).priceCatalogVersion, version);
    for (const id of [familyA, familyB]) {
      const catalog = await getPriceCatalogForFamily(h.db, id);
      assert.equal(catalog.priceCatalogVersion, id === familyA ? version - 7 : version);
      const rates = catalog.wireCatalog.filter(row => row.modelPattern === model);
      assert.equal(rates.length, 1);
      assert.equal(rates[0]!.effectiveFromMs, 1735689600000);
      assert.equal(rates[0]!.inputPerM, version === 9 ? 3.5 : 1.1);
    }
  }
  assert.equal(h.fetches(), 2);
  assert.deepEqual(h.notified.sort(), [
    `${familyA}:12`, `${familyA}:13`, `${familyB}:19`, `${familyB}:20`,
  ]);
});
