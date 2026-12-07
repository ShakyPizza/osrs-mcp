import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const env = Object.fromEntries(Object.entries(process.env).filter(([key, value]) =>
  value !== undefined && !["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "VISION_PROVIDER"].includes(key)
));

// Isolate configuration fixtures so a developer's own .env is never modified.
const fixture = mkdtempSync(join(tmpdir(), "osrs-config-"));
try {
  mkdirSync(join(fixture, "dist"));
  writeFileSync(join(fixture, ".env"), "OSRS_CONFIG_SMOKE=file-value\n");
  copyFileSync(fileURLToPath(new URL("../dist/config.js", import.meta.url)), join(fixture, "dist", "config.mjs"));
  symlinkSync(fileURLToPath(new URL("../node_modules", import.meta.url)), join(fixture, "node_modules"), "junction");
  const code = `await import(${JSON.stringify(pathToFileURL(join(fixture, "dist", "config.mjs")).href)}); process.stdout.write(process.env.OSRS_CONFIG_SMOKE);`;
  const configEnv = { ...env };
  delete configEnv.OSRS_CONFIG_SMOKE;
  assert.equal(execFileSync(process.execPath, ["--input-type=module", "-e", code], { cwd: tmpdir(), env: configEnv, encoding: "utf8" }), "file-value");
  assert.equal(execFileSync(process.execPath, ["--input-type=module", "-e", code], { cwd: tmpdir(), env: { ...configEnv, OSRS_CONFIG_SMOKE: "host-value" }, encoding: "utf8" }), "host-value");
} finally {
  rmSync(fixture, { recursive: true, force: true });
}

const characterFixture = mkdtempSync(join(tmpdir(), "osrs-character-"));
const snapshotPath = join(characterFixture, "character.json");
const facettePath = join(characterFixture, "state-v5.json");
const snapshot = {
  schemaVersion: 2,
  lastUpdated: "2026-01-01T12:00:00Z",
  sectionUpdated: { bank: "2026-01-01T10:00:00Z" },
  player: { username: "Test player", world: 301, combatLevel: 50 },
  location: { x: 3222, y: 3218, plane: 0, regionId: 12850, instanced: true },
  bank: { totalItems: 1, items: [{ itemId: 995, name: "Coins", quantity: 1200 }] },
  equipment: {},
};
writeFileSync(snapshotPath, JSON.stringify(snapshot));

const transport = new StdioClientTransport({
  command: process.execPath,
  args: [fileURLToPath(new URL("../dist/index.js", import.meta.url))],
  cwd: tmpdir(),
  env: { ...env, OSRS_CHARACTER_SNAPSHOT_PATH: snapshotPath, OSRS_FACETTE_STATE_PATH: facettePath },
  stderr: "pipe",
});
const client = new Client({ name: "osrs-mcp-smoke", version: "1.0.0" });
let stderr = "";
transport.stderr?.on("data", chunk => { stderr += chunk.toString(); });

try {
  await client.connect(transport);
  const { tools } = await client.listTools();
  assert.equal(tools.length, 33);
  for (const name of ["get_live_character_context", "get_character_context", "get_stats", "analyze_screen", "wiki_search", "calculate_profit"]) {
    assert(tools.some(tool => tool.name === name), `Missing tool: ${name}`);
  }
  const profit = await client.callTool({ name: "calculate_profit", arguments: {
    item_name: "Test", buy_price: 100, sell_price: 110, quantity: 1,
  } });
  assert.equal(JSON.parse(profit.content[0].text).profit_per_item, 8);
  const xp = await client.callTool({ name: "skill_xp_info", arguments: { current_xp: 13_034_431 } });
  assert.equal(JSON.parse(xp.content[0].text).current_level, 99);
  const missing = await client.callTool({ name: "ge_price", arguments: {} });
  assert.equal(missing.isError, true);
  const invalid = await client.callTool({ name: "calculate_profit", arguments: {
    item_name: "Test", buy_price: -1, sell_price: 100, quantity: 1,
  } });
  assert.equal(invalid.isError, true);
  const character = await client.callTool({ name: "get_character_context", arguments: {} });
  const context = JSON.parse(character.content[0].text);
  assert.deepEqual(context.sections.location, { captured_at: snapshot.lastUpdated, data: snapshot.location });
  assert.deepEqual(context.sections.equipment, { captured_at: null, data: {} });
  assert.equal(context.login_status, "unknown");
  assert(context.snapshot_age_seconds > 60);
  assert.equal(context.sections.bank, undefined);
  assert.ok(context.unavailable.inventory);

  // The file is read again on each call, so the tool sees a new plugin export.
  writeFileSync(snapshotPath, JSON.stringify({ ...snapshot, location: { ...snapshot.location, x: 3223 } }));
  const updated = await client.callTool({ name: "get_character_context", arguments: { sections: ["location", "bank"] } });
  const updatedContext = JSON.parse(updated.content[0].text);
  assert.deepEqual(Object.keys(updatedContext.sections), ["location", "bank"]);
  assert.equal(updatedContext.sections.location.data.x, 3223);
  assert.equal(updatedContext.sections.bank.captured_at, snapshot.sectionUpdated.bank);

  writeFileSync(snapshotPath, JSON.stringify({ ...snapshot, schemaVersion: 3 }));
  const unsupported = await client.callTool({ name: "get_character_context", arguments: {} });
  assert.equal(unsupported.isError, true);

  const emittedAt = Date.now();
  const observedAt = emittedAt - 15_000;
  const facette = {
    schema: 5,
    source: "runelite",
    emittedAt,
    session: {
      pluginActive: true, loggedIn: true, gameState: "LOGGED_IN", world: 301,
      characterSessionId: "a6edbb01-9462-449c-b4d5-114a87128a6c",
    },
    groups: {
      vitals: { availability: "current", observedAt },
      inventory: { availability: "observed", observedAt },
      equipment: { availability: "not_observed", observedAt: null },
    },
    vitals: {
      hitpointsCurrent: 47, hitpointsBase: 50, prayerCurrent: 10, prayerBase: 40,
      runEnergyPercent: 0, specialAttackPercent: 50, weightKg: null,
    },
    inventory: {
      usedSlots: 0, freeSlots: 28,
      slots: Array.from({ length: 28 }, (_, slot) => ({ slot, itemId: null, name: null, quantity: null })),
    },
    equipment: { slots: null },
  };
  const readLive = () => client.callTool({ name: "get_live_character_context", arguments: {
    sections: ["vitals", "inventory", "equipment"],
  } });
  writeFileSync(facettePath, JSON.stringify(facette));
  const live = JSON.parse((await readLive()).content[0].text);
  assert.equal(live.sections.vitals.data.runEnergyPercent, 0);
  assert.equal(live.sections.vitals.availability, "current");
  assert.equal(live.sections.inventory.availability, "observed");
  assert.equal(live.sections.inventory.observed_at, new Date(observedAt).toISOString());
  assert.equal(live.sections.inventory.data.freeSlots, 28);
  assert.equal(live.unavailable.equipment, "not_observed");

  writeFileSync(facettePath, JSON.stringify({ ...facette, emittedAt: emittedAt - 6_000 }));
  const stale = await readLive();
  assert.equal(stale.isError, true);
  assert.match(stale.content[0].text, /stale/);
  writeFileSync(facettePath, JSON.stringify({
    ...facette, session: { ...facette.session, loggedIn: false, gameState: "HOPPING" },
  }));
  const hopping = await readLive();
  assert.equal(hopping.isError, true);
  assert.match(hopping.content[0].text, /no active logged-in/);
  console.log(`MCP smoke passed: ${tools.length} tools, tool calls, validation, and error results from ${tmpdir()}.`);
} catch (error) {
  if (stderr) process.stderr.write(stderr);
  throw error;
} finally {
  try {
    await client.close();
  } finally {
    rmSync(characterFixture, { recursive: true, force: true });
  }
}
