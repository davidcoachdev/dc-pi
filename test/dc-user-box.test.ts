import test from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { UserMessageComponent } from "@earendil-works/pi-coding-agent";
import {
  getCachedUserName,
  invalidateUserCache,
  saveUserName,
} from "../src/features/dc-user/dc-user-store.ts";
import {
  installUserBoxPatch,
  isUserBoxEnabled,
  isUserBoxVerticalPadding,
  resolveCurrentUserName,
  setUserBoxEnabled,
  setUserBoxVerticalPadding,
} from "../src/features/dc-user-box/dc-user-box-patch.ts";
import dcUserBoxExtension from "../src/features/dc-user-box/dc-user-box.ts";

test("user-box config manages enabled and vertical padding states", () => {
  setUserBoxEnabled(true);
  assert.equal(isUserBoxEnabled(), true);

  setUserBoxEnabled(false);
  assert.equal(isUserBoxEnabled(), false);

  setUserBoxVerticalPadding(true);
  assert.equal(isUserBoxVerticalPadding(), true);

  setUserBoxVerticalPadding(false);
  assert.equal(isUserBoxVerticalPadding(), false);

  // Restore default
  setUserBoxEnabled(true);
});

test("resolveCurrentUserName retrieves name or falls back to User", () => {
  const name = resolveCurrentUserName();
  assert.ok(typeof name === "string");
  assert.ok(name.length > 0);
});

test("installUserBoxPatch wraps UserMessageComponent.prototype.render", () => {
  const installed = installUserBoxPatch();
  assert.equal(installed, true);

  // Mock instance of UserMessageComponent
  const mockInstance: any = Object.create(UserMessageComponent.prototype);
  mockInstance.message = {
    role: "user",
    content: "Please refactor my code.",
  };
  mockInstance[Symbol.for("dc.user-message.orig-render")] = () => [
    "Please refactor my code.",
  ];

  setUserBoxEnabled(true);
  setUserBoxVerticalPadding(false);

  const lines = mockInstance.render(60);
  assert.ok(lines.length >= 3);
  // Header with Torii and name
  assert.ok(lines.some((l: string) => l.includes("╭") && l.includes("⛩")));
  // Footer with copy button
  assert.ok(lines.some((l: string) => l.includes("╰") && l.includes("📋")));
  // Content line
  assert.ok(lines.some((l: string) => l.includes("Please refactor my code.")));

  // Test with vertical padding enabled
  setUserBoxVerticalPadding(true);
  const paddedLines = mockInstance.render(60);
  assert.equal(paddedLines.length, lines.length + 2);

  // Restore defaults
  setUserBoxVerticalPadding(false);
});

test("installUserBoxPatch trims extraneous empty Box padding from native Pi", () => {
  const mockInstance: any = Object.create(UserMessageComponent.prototype);
  mockInstance.message = {
    role: "user",
    content: "Clean prompt without extra pad.",
  };
  // Simular las líneas vacías que inyecta el Box nativo de Pi en los extremos
  mockInstance[Symbol.for("dc.user-message.orig-render")] = () => [
    "\x1b[48;2;26;26;26m          \x1b[49m",
    "Clean prompt without extra pad.",
    "\x1b[48;2;26;26;26m          \x1b[49m",
  ];

  setUserBoxEnabled(true);
  setUserBoxVerticalPadding(false);

  const lines = mockInstance.render(60);
  // Debe contener exactamente 3 filas: topBorder, la línea de contenido y bottomBorder
  assert.equal(lines.length, 3);
  assert.ok(lines[0].includes("╭") && lines[0].includes("⛩"));
  assert.ok(lines[1].includes("Clean prompt without extra pad."));
  assert.ok(lines[2].includes("╰") && lines[2].includes("📋"));
});

test("dcUserBoxExtension registers only single command /dc-user-box", async () => {
  const commands = new Map<string, { description?: string; handler: Function }>();

  const mockPi = {
    registerCommand(name: string, def: any) {
      commands.set(name, def);
    },
  } as unknown as ExtensionAPI;

  dcUserBoxExtension(mockPi);

  assert.equal(commands.size, 1);
  assert.ok(commands.has("dc-user-box"));

  let notifiedMsg = "";
  const mockCtx = {
    hasUI: true,
    ui: {
      notify(msg: string) {
        notifiedMsg = msg;
      },
    },
  } as unknown as ExtensionContext;

  const handler = commands.get("dc-user-box")!.handler;

  // 1. Off
  await handler("off", mockCtx);
  assert.equal(isUserBoxEnabled(), false);
  assert.ok(notifiedMsg.includes("disabled"));

  // 2. On
  await handler("on", mockCtx);
  assert.equal(isUserBoxEnabled(), true);
  assert.ok(notifiedMsg.includes("enabled"));

  // 3. Pad toggle
  await handler("pad", mockCtx);
  assert.equal(isUserBoxVerticalPadding(), true);
  assert.ok(notifiedMsg.includes("vertical padding enabled"));

  // Restore defaults
  setUserBoxVerticalPadding(false);
});

test("installUserBoxPatch invokes orig.render only once per render and preserves bgAnsi detection", () => {
  installUserBoxPatch();

  let origRenderCalls = 0;
  const capturedWidths: number[] = [];
  const mockInstance: any = Object.create(UserMessageComponent.prototype);
  mockInstance.message = {
    role: "user",
    content: "Single render verification",
  };
  mockInstance[Symbol.for("dc.user-message.orig-render")] = (w: number) => {
    origRenderCalls++;
    capturedWidths.push(w);
    return ["\x1b[48;2;42;12;18mSingle render verification\x1b[49m"];
  };

  setUserBoxEnabled(true);
  setUserBoxVerticalPadding(false);

  const lines = mockInstance.render(60);
  assert.equal(origRenderCalls, 1, "orig.render must be called exactly once per frame");
  assert.deepEqual(capturedWidths, [54]);
  assert.ok(lines[0]?.includes("\x1b[48;2;42;12;18m"), "Detected bgAnsi must be applied to top border");
});

test("dc-user-store caches reads per path and invalidates on saveUserName", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "dc-user-cache-"));
  const fileA = path.join(tmpDir, "user-a.json");
  const fileB = path.join(tmpDir, "user-b.json");
  const prevEnv = process.env.DC_USER_CONFIG_PATH;

  try {
    invalidateUserCache();
    assert.equal(saveUserName("Trinity", fileA), true);
    assert.equal(saveUserName("Morpheus", fileB), true);

    process.env.DC_USER_CONFIG_PATH = fileA;
    assert.equal(resolveCurrentUserName(), "Trinity");
    assert.equal(getCachedUserName(fileA), "Trinity");

    // External overwrite does not trigger disk read on hot cache path
    fs.writeFileSync(fileA, JSON.stringify({ name: "StaleDiskValue" }), "utf8");
    assert.equal(resolveCurrentUserName(), "Trinity");

    // Switching env path isolates cache cleanly
    process.env.DC_USER_CONFIG_PATH = fileB;
    assert.equal(resolveCurrentUserName(), "Morpheus");

    // Writing via saveUserName invalidates and updates cache immediately
    assert.equal(saveUserName("Neo", fileB), true);
    assert.equal(resolveCurrentUserName(), "Neo");
  } finally {
    invalidateUserCache();
    if (prevEnv !== undefined) {
      process.env.DC_USER_CONFIG_PATH = prevEnv;
    } else {
      delete process.env.DC_USER_CONFIG_PATH;
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
