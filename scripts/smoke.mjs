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

const transport = new StdioClientTransport({
  command: process.execPath,
  args: [fileURLToPath(new URL("../dist/index.js", import.meta.url))],
  cwd: tmpdir(),
  env,
  stderr: "pipe",
});
const client = new Client({ name: "osrs-mcp-smoke", version: "1.0.0" });
let stderr = "";
transport.stderr?.on("data", chunk => { stderr += chunk.toString(); });

try {
  await client.connect(transport);
  const { tools } = await client.listTools();
  assert.equal(tools.length, 31);
  for (const name of ["get_stats", "analyze_screen", "wiki_search", "calculate_profit"]) {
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
  console.log(`MCP smoke passed: ${tools.length} tools, tool calls, validation, and error results from ${tmpdir()}.`);
} catch (error) {
  if (stderr) process.stderr.write(stderr);
  throw error;
} finally {
  await client.close();
}
