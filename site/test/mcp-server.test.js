import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const serverPath = fileURLToPath(new URL("../../toolkit/plugins/a4e/mcp/server.mjs", import.meta.url));

// Drive the server: write a list of request objects, collect one response line each
// (notifications produce no line). Resolves when `expected` response lines arrive.
function driveServer(requests, expected, { server = serverPath, cwd = undefined } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [server], { cwd, stdio: ["pipe", "pipe", "inherit"] });
    const responses = [];
    let buf = "";
    const timer = setTimeout(() => { child.kill(); reject(new Error("timeout")); }, 15000);
    child.stdout.on("data", (d) => {
      buf += d.toString();
      let nl;
      while ((nl = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (line) responses.push(JSON.parse(line));
        if (responses.length >= expected) {
          clearTimeout(timer);
          child.stdin.end();
          child.once("close", () => resolve(responses)); // wait for exit so a cwd is released on Windows
          child.kill();
        }
      }
    });
    child.on("error", reject);
    for (const r of requests) child.stdin.write(JSON.stringify(r) + "\n");
  });
}

test("initialize, tools/list and a4e_search return an empty result list when no index is built", async () => {
  const requests = [
    { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "test", version: "0" } } },
    { jsonrpc: "2.0", method: "notifications/initialized" },
    { jsonrpc: "2.0", id: 2, method: "tools/list" },
    { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "a4e_search", arguments: { query: "heading aware chunking", k: 3 } } }
  ];
  const [init, list, call] = await driveServer(requests, 3);

  assert.equal(init.id, 1);
  assert.equal(init.result.protocolVersion, "2024-11-05");
  assert.equal(init.result.serverInfo.name, "a4e");

  assert.equal(list.id, 2);
  const names = list.result.tools.map((t) => t.name).sort();
  assert.deepEqual(names, ["a4e_answer", "a4e_search"]);
  for (const t of list.result.tools) assert.ok(t.inputSchema && t.inputSchema.type === "object");

  assert.equal(call.id, 3);
  assert.ok(Array.isArray(call.result.structuredContent.results));
  assert.deepEqual(call.result.structuredContent.results, []); // no contributions in the corpus yet
});

test("a4e_answer returns citations; unknown tool errors -32602", async () => {
  const requests = [
    { jsonrpc: "2.0", id: 1, method: "initialize", params: {} },
    { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "a4e_answer", arguments: { question: "how do I cut eval cost?" } } },
    { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "nope_tool", arguments: {} } },
    { jsonrpc: "2.0", id: 4, method: "bogus/method" }
  ];
  const [, answer, badTool, badMethod] = await driveServer(requests, 4);
  assert.ok(Array.isArray(answer.result.structuredContent.citations));
  assert.equal(badTool.error.code, -32602);
  assert.equal(badMethod.error.code, -32601);
});

test("with no built index the server answers that none is built, and never imports from site/", async () => {
  // A copy of the plugin outside the repository has no platform.config.json above it and no site/public.
  const tmp = mkdtempSync(join(tmpdir(), "a4e-mcp-"));
  try {
    const pluginDir = fileURLToPath(new URL("../../toolkit/plugins/a4e/", import.meta.url));
    cpSync(join(pluginDir, "mcp"), join(tmp, "plugin", "mcp"), { recursive: true });
    cpSync(join(pluginDir, "lib"), join(tmp, "plugin", "lib"), { recursive: true });
    const requests = [
      { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "a4e_search", arguments: { query: "anything" } } },
      { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "a4e_answer", arguments: { question: "anything" } } }
    ];
    const [search, answer] = await driveServer(requests, 2, { server: join(tmp, "plugin", "mcp", "server.mjs"), cwd: tmp });
    const message = "No search index is built here; run npm run site:build.";
    assert.equal(search.result.content[0].text, message);
    assert.deepEqual(search.result.structuredContent.results, []);
    assert.equal(answer.result.content[0].text, message);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
