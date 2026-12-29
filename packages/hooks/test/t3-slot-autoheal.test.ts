import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import {
  maybeHealIsolatedHostPluginLinks,
  T3_SLOT_LINKS_HEAL_STAMP_FILENAME,
} from "../src/sync-detached.ts";

function makeTempDir(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

describe("T3 Code isolated slot mtime-throttled auto-heal in sync-detached", () => {
  it("links new T3 Code slots, throttles steady-state reruns, and heals immediately when a new slot bumps providers mtime", (t) => {
    const tmpRoot = makeTempDir("fc-hooks-t3-heal-");
    t.after(() => fs.rmSync(tmpRoot, { recursive: true, force: true }));

    const homeDir = path.join(tmpRoot, "home");
    const pluginRootDir = path.join(homeDir, ".gemini", "config", "plugins", "agy-family-control");
    const pluginDataDir = path.join(tmpRoot, "state");
    fs.mkdirSync(pluginRootDir, { recursive: true });
    fs.mkdirSync(pluginDataDir, { recursive: true });
    fs.writeFileSync(path.join(pluginRootDir, "plugin.json"), '{"name":"agy-family-control"}', "utf8");

    // 1. When no T3 directory exists -> no-op, zero stamp file created
    const noT3 = maybeHealIsolatedHostPluginLinks({
      pluginDataDir,
      pluginRootDir,
      userHomeDir: homeDir,
      env: { HOME: homeDir },
      nowMs: 1_700_000_000_000,
    });
    assert.equal(noT3.ran, false);
    assert.equal(fs.existsSync(path.join(pluginDataDir, T3_SLOT_LINKS_HEAL_STAMP_FILENAME)), false);

    // 2. Create first T3 Code <64-hex> slot -> first run links it and writes stamp
    const providersDir = path.join(homeDir, ".t3", "userdata", "providers", "antigravity");
    const slot1 = "a".repeat(64);
    fs.mkdirSync(path.join(providersDir, slot1), { recursive: true });
    const t0 = Math.trunc(fs.statSync(providersDir).mtimeMs) + 1_000;

    const first = maybeHealIsolatedHostPluginLinks({
      pluginDataDir,
      pluginRootDir,
      userHomeDir: homeDir,
      env: { HOME: homeDir },
      nowMs: t0,
    });
    assert.equal(first.ran, true);
    assert.equal(first.linkedCount, 1);
    assert.equal(first.scannedSlots, 1);
    assert.equal(
      fs.lstatSync(path.join(providersDir, slot1, "config", "plugins", "agy-family-control")).isSymbolicLink(),
      true,
    );

    // 3. Within minIntervalMs with unchanged providersDir mtime -> throttled!
    const throttled = maybeHealIsolatedHostPluginLinks({
      pluginDataDir,
      pluginRootDir,
      userHomeDir: homeDir,
      env: { HOME: homeDir },
      nowMs: t0 + 10_000,
    });
    assert.equal(throttled.ran, false);

    // 4. Add second T3 Code <64-hex> slot and bump providersDir mtime past stamp -> immediate heal!
    const slot2 = "b".repeat(64);
    fs.mkdirSync(path.join(providersDir, slot2), { recursive: true });
    const bumped = new Date(t0 + 20_000);
    fs.utimesSync(providersDir, bumped, bumped);

    const healed = maybeHealIsolatedHostPluginLinks({
      pluginDataDir,
      pluginRootDir,
      userHomeDir: homeDir,
      env: { HOME: homeDir },
      nowMs: t0 + 25_000,
    });
    assert.equal(healed.ran, true);
    assert.equal(healed.linkedCount, 1);
    assert.equal(healed.scannedSlots, 2);
    assert.equal(
      fs.lstatSync(path.join(providersDir, slot2, "config", "plugins", "agy-family-control")).isSymbolicLink(),
      true,
    );
  });
});
