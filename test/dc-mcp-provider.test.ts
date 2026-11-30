import test from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { getMcpServersInfo, clearMcpServersInfoCache } from "../src/features/dc-sidebar/providers/dc-mcp-provider.ts";

test("getMcpServersInfo reads real or default MCP configuration", () => {
  const info = getMcpServersInfo();
  assert.ok(typeof info.totalCount === "number");
  assert.ok(typeof info.enabledCount === "number");
  assert.ok(typeof info.disabledCount === "number");
  assert.ok(Array.isArray(info.servers));

  if (info.servers.length > 0) {
    const first = info.servers[0];
    assert.ok(typeof first.name === "string");
    assert.ok(typeof first.disabled === "boolean");
  }
});

test("getMcpServersInfo parses project overrides and disabled servers", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "dc-mcp-test-"));
  const prjMcp = path.join(tmpDir, "mcp.json");

  fs.writeFileSync(
    prjMcp,
    JSON.stringify({
      mcpServers: {
        testServer: {
          command: "node",
          args: ["test.js"],
        },
        disabledServer: {
          disabled: true,
        },
      },
    }),
    "utf8"
  );

  const info = getMcpServersInfo(tmpDir);
  assert.ok(info.totalCount >= 2);

  const testServer = info.servers.find((s) => s.name === "testServer");
  assert.ok(testServer);
  assert.equal(testServer.disabled, false);

  const disabledServer = info.servers.find((s) => s.name === "disabledServer");
  assert.ok(disabledServer);
  assert.equal(disabledServer.disabled, true);

  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test("getMcpServersInfo caches repeated calls per cwd and updates on forceRefresh", () => {
  clearMcpServersInfoCache();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "dc-mcp-cache-"));

  try {
    const first = getMcpServersInfo(tmpDir);
    const second = getMcpServersInfo(tmpDir);
    assert.equal(second, first, "Repeated calls within TTL must return cached McpInfoResult reference");

    // Adding a project mcp.json is picked up immediately when forceRefresh=true
    fs.writeFileSync(
      path.join(tmpDir, "mcp.json"),
      JSON.stringify({ mcpServers: { cachedProbe: { command: "node" } } }),
      "utf8",
    );

    const stillCached = getMcpServersInfo(tmpDir);
    assert.equal(stillCached, first, "Within TTL without forceRefresh must stay cached");

    const refreshed = getMcpServersInfo(tmpDir, true);
    assert.notEqual(refreshed, first);
    assert.ok(refreshed.servers.some((s) => s.name === "cachedProbe"));
  } finally {
    clearMcpServersInfoCache();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
