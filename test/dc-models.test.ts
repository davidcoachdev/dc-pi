import test from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import type { ExtensionAPI, Theme } from "@earendil-works/pi-coding-agent";
import type { TuiMouseEvent } from "@earendil-works/pi-tui";
import { DcModelsPanel, type ModelItem } from "../src/features/dc-models/dc-models-panel.ts";
import dcModelsExtension, { openModelsSelector, persistDefaultModel } from "../src/features/dc-models/dc-models.ts";
import { cliProxyClient } from "../src/integrations/dc-cliproxy/dc-cliproxy-client.ts";

const dummyTheme: Pick<Theme, "fg" | "bg" | "bold"> = {
  fg: (_color: string, text: string) => text,
  bg: (_color: string, text: string) => text,
  bold: (text: string) => text,
};

const mockModels: ModelItem[] = [
  { id: "ac01/gemini-3-flash", provider: "cpam", name: "Gemini 3 Flash", reasoning: true },
  { id: "ac01/claude-3-7-sonnet", provider: "cpam", name: "Claude 3.7 Sonnet", reasoning: true },
  { id: "ac07/qwen-2.5-coder", provider: "cpam", name: "Qwen 2.5 Coder", reasoning: false },
  { id: "cc1/gpt-4o", provider: "cpam", name: "GPT-4o", reasoning: false },
  { id: "anthropic/claude-3-opus", provider: "anthropic", name: "Claude 3 Opus", reasoning: false },
];

test("DcModelsPanel renders 3 columns and filters by account tab", () => {
  const panel = new DcModelsPanel({
    theme: dummyTheme,
    models: mockModels,
    tabs: [
      { id: "ac01", title: "AC01", email: "user@example.com" },
      { id: "ac07", title: "AC07", email: "dev7@example.com" },
      { id: "cc1", title: "CC1" },
    ],
    onApply: () => {},
    onCancel: () => {},
    requestRender: () => {},
  });

  const lines = panel.render(80);
  assert.ok(lines.length > 5);
  assert.ok(lines.some((l) => l.includes("Cuentas") && l.includes("Effort")));

  // Initial tab is "ac01", contains 2 models (sorted alphabetically by model name)
  assert.equal(panel.getFilteredModels().length, 2);
  assert.equal(panel.getFilteredModels()[0]!.id, "ac01/claude-3-7-sonnet");
  assert.equal(panel.getFilteredModels()[1]!.id, "ac01/gemini-3-flash");

  // Switch to "ac07" tab (Down arrow when focus is tabs)
  panel.setFocus("tabs");
  panel.handleInput("\x1b[B"); // Key.down
  assert.equal(panel.getFilteredModels().length, 1);
  assert.equal(panel.getFilteredModels()[0]!.id, "ac07/qwen-2.5-coder");
});

test("DcModelsPanel context-aware search: filters accounts when focus is tabs, and models when focus is models", () => {
  const panel = new DcModelsPanel({
    theme: dummyTheme,
    models: mockModels,
    tabs: [
      { id: "ac01", title: "AC01", email: "user@example.com" },
      { id: "ac07", title: "AC07", email: "dev7@example.com" },
      { id: "cc1", title: "CC1" },
    ],
    onApply: () => {},
    onCancel: () => {},
    requestRender: () => {},
  });

  // 1. Focus on tabs -> Search by account (ej. "ac07")
  panel.setFocus("tabs");
  panel.handleInput("a");
  panel.handleInput("c");
  panel.handleInput("0");
  panel.handleInput("7");

  const visibleTabs = panel.getFilteredTabs();
  assert.equal(visibleTabs.length, 1);
  assert.equal(visibleTabs[0]!.id, "ac07");
  // Pressing Enter on the filtered tab moves focus to models
  panel.handleInput("\r");
  assert.equal(panel.getFocus(), "models");
  assert.equal(panel.getFilteredModels()[0]!.id, "ac07/qwen-2.5-coder");

  // 2. Focus on models -> Search by model name (ej. "qwen")
  panel.handleInput("q");
  panel.handleInput("w");
  panel.handleInput("e");
  panel.handleInput("n");

  const filteredModels = panel.getFilteredModels();
  assert.equal(filteredModels.length, 1);
  assert.equal(filteredModels[0]!.name, "Qwen 2.5 Coder");
});

test("DcModelsPanel navigates between panels with Tab and applies with Enter", () => {
  let appliedModel: ModelItem | undefined;
  let appliedEffort: string | undefined;

  const panel = new DcModelsPanel({
    theme: dummyTheme,
    models: mockModels,
    tabs: [{ id: "ac01", title: "AC01" }],
    onApply: (m, eff) => {
      appliedModel = m;
      appliedEffort = eff;
    },
    onCancel: () => {},
    requestRender: () => {},
  });

  assert.equal(panel.getFocus(), "models");

  // Tab moves to effort panel (because gemini-3-flash has reasoning)
  panel.handleInput("\t");
  assert.equal(panel.getFocus(), "effort");

  // Select another effort level with down arrow
  panel.handleInput("\x1b[B");
  const selectedEff = panel.getSelectedEffort();
  assert.ok(selectedEff);

  // Enter applies selected model with effort (first model is claude-3-7-sonnet after consistent alphabetical sorting)
  panel.handleInput("\r");
  assert.equal(appliedModel?.id, "ac01/claude-3-7-sonnet");
  assert.equal(appliedEffort, selectedEff);
});

test("DcModelsPanel mouse click selects tab, model, and effort", () => {
  const panel = new DcModelsPanel({
    theme: dummyTheme,
    models: mockModels,
    tabs: [
      { id: "ac01", title: "AC01" },
      { id: "cc1", title: "CC1" },
    ],
    onApply: () => {},
    onCancel: () => {},
    requestRender: () => {},
  });

  panel.render(80);

  // Click on CC1 tab (left column: col 5, row 5 -> rowIdx = 5 - 4 = 1)
  panel.handleMouse({
    type: "click",
    button: "left",
    x: 5,
    y: 5,
  } as unknown as TuiMouseEvent);
  assert.equal(panel.getFocus(), "tabs");
  assert.equal(panel.getFilteredModels().length, 1);
  assert.equal(panel.getFilteredModels()[0]!.id, "cc1/gpt-4o");
});

test("DcModelsPanel toggles detailed info view with Spacebar", () => {
  const panel = new DcModelsPanel({
    theme: dummyTheme,
    models: mockModels,
    tabs: [{ id: "ac01", title: "AC01" }],
    onApply: () => {},
    onCancel: () => {},
    requestRender: () => {},
  });

  assert.equal(panel.isShowingInfo(), false);

  // Press Spacebar -> shows detailed info
  panel.handleInput(" ");
  assert.equal(panel.isShowingInfo(), true);

  const lines = panel.render(80);
  assert.ok(lines.some((l) => l.includes("Identificación del Modelo")));
  assert.ok(lines.some((l) => l.includes("Límites y Capacidades")));
  assert.ok(lines.some((l) => l.includes("ac01/claude-3-7-sonnet")));

  // Press Spacebar again -> returns to 3 panels
  panel.handleInput(" ");
  assert.equal(panel.isShowingInfo(), false);
});

test("dcModelsExtension registers only /dc-models with Alt+M", () => {
  const registeredCommands: string[] = [];
  let registeredShortcut: string | undefined;

  const mockPi = {
    registerCommand(name: string) {
      registeredCommands.push(name);
    },
    registerShortcut(name: string) {
      registeredShortcut = name;
    },
  } as unknown as ExtensionAPI;

  dcModelsExtension(mockPi);
  assert.deepEqual(registeredCommands, ["dc-models"]);
  assert.equal(registeredShortcut, "alt+m");
});

test("persistDefaultModel persists defaultProvider, defaultModel and modelThinkingLevels", () => {
  const tmpDir = path.join(os.tmpdir(), `dc-models-test-${Date.now()}`);
  fs.mkdirSync(tmpDir, { recursive: true });
  const settingsFile = path.join(tmpDir, "settings.json");

  try {
    fs.writeFileSync(settingsFile, JSON.stringify({ defaultProvider: "old", defaultModel: "old-model" }), "utf8");

    const model: ModelItem = { id: "ac03/gemini-2.5-flash", provider: "cpam" };
    let errorMsg: string | undefined;

    persistDefaultModel(model, "high", (err) => { errorMsg = err; }, settingsFile);

    assert.equal(errorMsg, undefined);
    const updated = JSON.parse(fs.readFileSync(settingsFile, "utf8"));
    assert.equal(updated.defaultProvider, "cpam");
    assert.equal(updated.defaultModel, "ac03/gemini-2.5-flash");
    assert.equal(updated.modelThinkingLevels?.["cpam/ac03/gemini-2.5-flash"], "high");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("DcModelsPanel clean model name removes account prefix", () => {
  const panel = new DcModelsPanel({
    theme: dummyTheme,
    models: [
      { id: "ac03/gemini-3.8-flash-high", provider: "cpam", name: "AC03 · Gemini 3.8 Flash High" },
      { id: "ac-02/gemini-3.8-flash-tiered", provider: "cpam", name: "AC-02 · Gemini 3.8 Flash Tiered" },
      { id: "cc-01/gpt-6.1-sol", provider: "cpam", name: "CC-01 · GPT 6.1 Sol" },
      { id: "uc-03/claude-opus-4-6", provider: "cpam", name: "UC-03 · Claude Opus 4 6" },
    ],
    tabs: [
      { id: "ac03", title: "AC03" },
      { id: "ac-02", title: "AC-02" },
      { id: "cc-01", title: "CC-01" },
      { id: "uc-03", title: "UC-03" },
    ],
    onApply: () => {},
    onCancel: () => {},
    requestRender: () => {},
  });

  let lines = panel.render(80);
  assert.ok(lines.some((l) => l.includes("Gemini 3.8 Flash High") && !l.includes("AC03 · Gemini")));

  panel.setFocus("tabs");
  panel.handleInput("\x1b[B");
  lines = panel.render(80);
  assert.ok(lines.some((l) => l.includes("Gemini 3.8 Flash Tiered") && !l.includes("AC-02 · Gemini")));

  panel.handleInput("\x1b[B");
  lines = panel.render(80);
  assert.ok(lines.some((l) => l.includes("GPT 6.1 Sol") && !l.includes("CC-01 · GPT")));

  panel.handleInput("\x1b[B");
  lines = panel.render(80);
  assert.ok(lines.some((l) => l.includes("Claude Opus 4 6") && !l.includes("UC-03 · Claude")));
});

test("openModelsSelector replaces stale cpam models with live CLIProxy reload while preserving other providers", async () => {
  const tmpAgentDir = fs.mkdtempSync(path.join(os.tmpdir(), "dc-models-selector-test-"));
  const prevAgentDir = process.env.PI_CODING_AGENT_DIR;
  const origGetModels = cliProxyClient.getModels.bind(cliProxyClient);
  const origGetAuthFiles = cliProxyClient.getAuthFiles.bind(cliProxyClient);

  try {
    process.env.PI_CODING_AGENT_DIR = tmpAgentDir;
    fs.writeFileSync(
      path.join(tmpAgentDir, "models.json"),
      JSON.stringify({
        providers: {
          cpam: {
            models: [
              { id: "ac01/legacy-stale-model", name: "AC01 · Legacy Stale Model" },
            ],
          },
          zerolimit: {
            models: [{ id: "zero-code", name: "Zero Code" }],
          },
        },
      }),
      "utf8",
    );

    cliProxyClient.getAuthFiles = async () => ({ files: [] });
    cliProxyClient.getModels = async () => [
      { id: "ac-02/gemini-3.8-flash-tiered", context_window: 200000, max_tokens: 16384 },
    ];

    let onlineLines: string[] = [];
    const mockCtx = {
      hasUI: true,
      mode: "tui",
      modelRegistry: {
        refresh: async () => {},
        getAvailable: async () => [
          { id: "ac01/legacy-stale-model", provider: "cpam", name: "AC01 · Legacy Stale Model" },
          { id: "zero-code", provider: "zerolimit", name: "Zero Code" },
        ],
      },
      ui: {
        custom: async (factory: any) => {
          const mockTui = { terminal: { rows: 40, columns: 100 }, requestRender: () => {} };
          const comp = factory(mockTui, dummyTheme, {}, () => {});
          onlineLines = comp.render(100);
          return undefined;
        },
      },
    } as any;
    const mockPi = { setModel: async () => true, getThinkingLevel: () => "medium" } as any;

    await openModelsSelector(mockCtx, mockPi);

    // Disk models.json should have stale ac01 purged and only ac-02 live
    const diskModels = JSON.parse(fs.readFileSync(path.join(tmpAgentDir, "models.json"), "utf8"));
    assert.deepEqual(
      diskModels.providers.cpam.models.map((m: any) => m.id),
      ["ac-02/gemini-3.8-flash-tiered"],
    );
    assert.equal(diskModels.providers.zerolimit.models[0].id, "zero-code");

    // And in-memory rendered panel must NOT include AC01 while preserving AC-02 and ZEROLIMIT
    const onlineRendered = onlineLines.join("\n");
    assert.ok(!onlineRendered.includes("AC01"), `Stale ac01 tab must be removed in-memory: ${onlineRendered}`);
    assert.ok(onlineRendered.includes("AC-02"), "Live ac-02 tab must be present");
    assert.ok(onlineRendered.includes("ZEROLIMIT"), "Non-cpam zerolimit provider must be preserved");

    // Also verify offline CLIProxy (returns 0 models) leaves models unchanged
    cliProxyClient.getModels = async () => [];
    let offlineLines: string[] = [];
    const offlineCtx = {
      ...mockCtx,
      ui: {
        custom: async (factory: any) => {
          const mockTui = { terminal: { rows: 40, columns: 100 }, requestRender: () => {} };
          const comp = factory(mockTui, dummyTheme, {}, () => {});
          offlineLines = comp.render(100);
          return undefined;
        },
      },
    };
    await openModelsSelector(offlineCtx, mockPi);
    assert.ok(offlineLines.some((l) => l.includes("AC01")), "When CLIProxy is offline (0 models), existing models remain");
  } finally {
    cliProxyClient.getModels = origGetModels;
    cliProxyClient.getAuthFiles = origGetAuthFiles;
    if (prevAgentDir === undefined) {
      delete process.env.PI_CODING_AGENT_DIR;
    } else {
      process.env.PI_CODING_AGENT_DIR = prevAgentDir;
    }
    fs.rmSync(tmpAgentDir, { recursive: true, force: true });
  }
});

test("DcModelsPanel viewport autoscrolls long model lists (e.g. opencode) to keep active item and last item visible", () => {
  const manyModels: ModelItem[] = Array.from({ length: 60 }, (_, i) => ({
    id: `opencode/model-${String(i).padStart(2, "0")}`,
    provider: "opencode",
    name: `Opencode Model ${i}`,
  }));

  const panel = new DcModelsPanel({
    theme: dummyTheme,
    models: manyModels,
    tabs: [{ id: "opencode", title: "OPENCODE" }],
    maxRows: 15,
    onApply: () => {},
    onCancel: () => {},
    requestRender: () => {},
  });

  // Initial state: cursor 0, offset 0
  assert.equal(panel.getModelCursor(), 0);
  assert.equal(panel.getModelScrollOffset(), 0);

  let lines = panel.render(80);
  // Header: searchLine (0) + border (1) + cols (2) + sep (3) = 4 lines. Body: 15 rows = 19 lines total.
  assert.equal(lines.length, 19);
  assert.ok(lines.some((l) => l.includes("Opencode Model 0")), "First item must be visible initially");
  assert.ok(!lines.some((l) => l.includes("Opencode Model 59")), "Last item must not be rendered when at top");

  // Navigate with Key.down past the initial viewport
  for (let i = 0; i < 20; i++) {
    panel.handleInput("\x1b[B"); // Key.down
  }
  assert.equal(panel.getModelCursor(), 20);
  assert.ok(panel.getModelScrollOffset() > 0, "Viewport offset must scroll down automatically");

  lines = panel.render(80);
  assert.ok(lines.some((l) => l.includes("Opencode Model 20")), "Cursor item 20 must remain visible");

  // Jump to the very end with Key.end
  panel.handleInput("\x1b[F"); // Key.end
  assert.equal(panel.getModelCursor(), 59, "Cursor must jump to last model");

  lines = panel.render(80);
  assert.ok(lines.some((l) => l.includes("Opencode Model 59")), "Last model (item 59) must be fully visible");
  assert.equal(panel.getModelScrollOffset(), 45, "Scroll offset must be models.length - maxRows (60 - 15 = 45)");

  // Verify headers remain pinned at lines 0..3
  assert.ok(lines[2]?.includes("Cuentas") && lines[2]?.includes("OPENCODE"), "Column headers must remain at line 2");

  // Jump back to top with Key.home
  panel.handleInput("\x1b[H"); // Key.home
  assert.equal(panel.getModelCursor(), 0);
  assert.equal(panel.getModelScrollOffset(), 0);

  lines = panel.render(80);
  assert.ok(lines.some((l) => l.includes("Opencode Model 0")), "Item 0 visible after Home");

  // PageDown advances by viewport size
  panel.handleInput("\x1b[6~"); // Key.pageDown
  assert.equal(panel.getModelCursor(), 15);
  lines = panel.render(80);
  assert.ok(lines.some((l) => l.includes("Opencode Model 15")));

  // PageUp returns to 0
  panel.handleInput("\x1b[5~"); // Key.pageUp
  assert.equal(panel.getModelCursor(), 0);
  assert.equal(panel.getModelScrollOffset(), 0);
});

test("DcModelsPanel renders retro scrollbar when models exceed viewport budget", () => {
  const manyModels: ModelItem[] = Array.from({ length: 50 }, (_, i) => ({
    id: `opencode/item-${i}`,
    provider: "opencode",
    name: `Item ${i}`,
  }));

  const panel = new DcModelsPanel({
    theme: dummyTheme,
    models: manyModels,
    tabs: [{ id: "opencode", title: "OPENCODE" }],
    maxRows: 14,
    onApply: () => {},
    onCancel: () => {},
    requestRender: () => {},
  });

  // At top: bottom row has ▼ indicating more below
  let lines = panel.render(80);
  assert.ok(lines.some((l) => l.includes("▼")), "Must render down arrow indicator when items exceed viewport");

  // Jump to middle
  for (let i = 0; i < 25; i++) {
    panel.handleInput("\x1b[B");
  }
  lines = panel.render(80);
  assert.ok(lines.some((l) => l.includes("▲")), "Must render up arrow indicator when scrolled past top");
  assert.ok(lines.some((l) => l.includes("▼")), "Must render down arrow indicator when more below");

  // Jump to end
  panel.handleInput("\x1b[F"); // End
  lines = panel.render(80);
  assert.ok(lines.some((l) => l.includes("▲")), "Must render up arrow indicator when at bottom");
});

test("DcModelsPanel mouse click and wheel work correctly with viewport scroll offset", () => {
  const manyModels: ModelItem[] = Array.from({ length: 50 }, (_, i) => ({
    id: `opencode/model-${i}`,
    provider: "opencode",
    name: `Model ${i}`,
  }));

  const panel = new DcModelsPanel({
    theme: dummyTheme,
    models: manyModels,
    tabs: [{ id: "opencode", title: "OPENCODE" }],
    maxRows: 15,
    onApply: () => {},
    onCancel: () => {},
    requestRender: () => {},
  });

  panel.render(80);

  // Jump to offset via End
  panel.handleInput("\x1b[F"); // End
  assert.equal(panel.getModelScrollOffset(), 35); // 50 - 15 = 35

  // Click on visual row 2 of center column (header is 4 lines, so y = 4 + 2 = 6, x = 35)
  panel.handleMouse({
    type: "click",
    button: "left",
    x: 35,
    y: 6,
  } as unknown as TuiMouseEvent);

  // Selected item should be modelScrollOffset + rowIdx = 35 + 2 = 37
  assert.equal(panel.getModelCursor(), 37, "Click on row 2 with offset 35 must select item 37");
  assert.equal(panel.getSelectedModel()?.id, "opencode/model-37");

  // Mouse wheel up scrolls up by 3
  panel.handleMouse({
    type: "wheel",
    wheelDelta: -1,
    x: 35,
    y: 6,
  } as unknown as TuiMouseEvent);

  assert.equal(panel.getModelCursor(), 34, "Mouse wheel up must rewind cursor by 3");

  // Mouse wheel down scrolls down by 3
  panel.handleMouse({
    type: "wheel",
    wheelDelta: 1,
    x: 35,
    y: 6,
  } as unknown as TuiMouseEvent);

  assert.equal(panel.getModelCursor(), 37, "Mouse wheel down must advance cursor by 3");
});

test("dc-model-calibration: resolves recommended caps and safe max tokens", async () => {
  const {
    resolveRecommendedContextWindow,
    resolveSafeMaxTokens,
    buildStrictThinkingLevelMap,
    RECOMMENDED_CONTEXT_CAPS,
    MAX_SAFE_OUTPUT_TOKENS,
  } = await import("../src/features/dc-models/core/dc-model-calibration.ts");

  // 1. Context Window Caps
  assert.equal(resolveRecommendedContextWindow("zero-code", 1_000_000), 1_000_000);
  assert.equal(resolveRecommendedContextWindow("zerolimit/zero-code", 2_000_000), RECOMMENDED_CONTEXT_CAPS.zerolimit);
  assert.equal(resolveRecommendedContextWindow("zero-fast", undefined), 1_000_000);
  assert.equal(resolveRecommendedContextWindow("custom-model", 1_000_000, "zerolimit"), 1_000_000);
  assert.equal(resolveRecommendedContextWindow("gemini-3.8-flash-high", 2_000_000), RECOMMENDED_CONTEXT_CAPS.gemini);
  assert.equal(resolveRecommendedContextWindow("gpt-5-codex", 1_000_000), RECOMMENDED_CONTEXT_CAPS.gpt);
  assert.equal(resolveRecommendedContextWindow("claude-3.7-sonnet", 500_000), RECOMMENDED_CONTEXT_CAPS.claude);
  assert.equal(resolveRecommendedContextWindow("llama-3-70b", 100_000), 100_000); // menor al cap se respeta

  // 2. Safe Max Output Tokens
  assert.equal(resolveSafeMaxTokens(128_000), MAX_SAFE_OUTPUT_TOKENS);
  assert.equal(resolveSafeMaxTokens(8_192), 8_192);
  assert.equal(resolveSafeMaxTokens(undefined), 16_384);

  // 3. Strict Thinking Level Map
  const mapGemini = buildStrictThinkingLevelMap(["low", "high"]);
  assert.equal(mapGemini.low, "low");
  assert.equal(mapGemini.high, "high");
  assert.equal(mapGemini.medium, null); // no soportado -> null para evitar HTTP 400
});

test("dc-paths and dc-models honor PI_CODING_AGENT_DIR and perform atomic writes", async () => {
  const { getDcStudioDir, resolveDcConfigPath } = await import("../src/core/dc-paths.ts");
  const { syncLiveCliProxyModels } = await import("../src/features/dc-models/core/dc-models-sync.ts");

  const tmpAgentDir = path.join(os.tmpdir(), `dc-pi-agent-dir-${Date.now()}`);
  fs.mkdirSync(tmpAgentDir, { recursive: true });
  const prevAgentDir = process.env.PI_CODING_AGENT_DIR;

  try {
    process.env.PI_CODING_AGENT_DIR = tmpAgentDir;

    assert.equal(getDcStudioDir(), path.join(tmpAgentDir, "dc-studio"));
    assert.equal(resolveDcConfigPath("sample"), path.join(tmpAgentDir, "dc-studio", "sample.json"));

    // Create settings.json and models.json inside PI_CODING_AGENT_DIR
    const settingsPath = path.join(tmpAgentDir, "settings.json");
    fs.writeFileSync(settingsPath, JSON.stringify({ defaultProvider: "old", defaultModel: "old-id" }), "utf8");

    // persistDefaultModel without explicit path should use PI_CODING_AGENT_DIR/settings.json
    let errObserved: string | undefined;
    persistDefaultModel({ id: "ac01/claude-sonnet-4-6", provider: "cpam" }, "high", (msg) => {
      errObserved = msg;
    });
    assert.equal(errObserved, undefined);

    const savedSettings = JSON.parse(fs.readFileSync(settingsPath, "utf8"));
    assert.equal(savedSettings.defaultModel, "ac01/claude-sonnet-4-6");
    assert.equal(savedSettings.modelThinkingLevels?.["cpam/ac01/claude-sonnet-4-6"], "high");

    // Verify no leftover .tmp files in directory
    const filesAfterSettings = fs.readdirSync(tmpAgentDir);
    assert.ok(!filesAfterSettings.some((f) => f.endsWith(".tmp")), "Atomic write must not leave .tmp files behind");

    // syncLiveCliProxyModels with persistToDisk should update PI_CODING_AGENT_DIR/models.json atomically
    const modelsJsonPath = path.join(tmpAgentDir, "models.json");
    fs.writeFileSync(
      modelsJsonPath,
      JSON.stringify({ providers: { cpam: { models: [] } } }, null, 2),
      "utf8",
    );

    const mockClient = {
      getModels: async () => [{ id: "ac02/gpt-5-codex", context_window: 200000, max_tokens: 16384 }],
    } as any;

    const syncRes = await syncLiveCliProxyModels([], { persistToDisk: true, client: mockClient });
    assert.equal(syncRes.addedCount, 1);

    const savedModelsJson = JSON.parse(fs.readFileSync(modelsJsonPath, "utf8"));
    assert.equal(savedModelsJson.providers.cpam.models.length, 1);
    assert.equal(savedModelsJson.providers.cpam.models[0].id, "ac02/gpt-5-codex");

    const filesAfterModels = fs.readdirSync(tmpAgentDir);
    assert.ok(!filesAfterModels.some((f) => f.endsWith(".tmp")), "Atomic write must not leave .tmp files behind");
  } finally {
    if (prevAgentDir === undefined) {
      delete process.env.PI_CODING_AGENT_DIR;
    } else {
      process.env.PI_CODING_AGENT_DIR = prevAgentDir;
    }
    fs.rmSync(tmpAgentDir, { recursive: true, force: true });
  }
});

test("reloadLiveCliProxyModels purges stale models, preserves cost, and keeps other providers", async () => {
  const { reloadLiveCliProxyModels } = await import("../src/features/dc-models/core/dc-models-sync.ts");

  const tmpDir = path.join(os.tmpdir(), `dc-models-reload-test-${Date.now()}`);
  fs.mkdirSync(tmpDir, { recursive: true });
  const modelsJsonPath = path.join(tmpDir, "models.json");

  try {
    // Configuración previa con modelos viejos y otro proveedor
    const initialData = {
      providers: {
        cpam: {
          baseUrl: "http://127.0.0.1:8317/v1",
          api: "openai-completions",
          models: [
            {
              id: "ac01/existing-model",
              name: "AC01 · Existing Model",
              cost: { input: 3, output: 15 },
            },
            {
              id: "ac99/obsolete-ghost-model",
              name: "AC99 · Obsolete Ghost Model",
            },
          ],
        },
        zerolimit: {
          baseUrl: "https://zerolimit.example/v1",
          models: [{ id: "zero-code" }],
        },
      },
    };
    fs.writeFileSync(modelsJsonPath, JSON.stringify(initialData, null, 2), "utf8");

    const mockClient = {
      getModels: async () => [
        { id: "ac01/existing-model", context_window: 128000, max_tokens: 8192 },
        { id: "ac02/new-live-model", context_window: 200000, max_tokens: 16384 },
      ],
    } as any;

    const res = await reloadLiveCliProxyModels({
      persistToDisk: true,
      client: mockClient,
      modelsJsonPath,
    });

    assert.equal(res.previousCount, 2);
    assert.equal(res.count, 2);
    assert.equal(res.removedCount, 1, "Debe remover el modelo obsoleto ac99");
    assert.equal(res.addedCount, 1, "Debe agregar el nuevo modelo ac02");

    const updated = JSON.parse(fs.readFileSync(modelsJsonPath, "utf8"));

    // 1. Proveedor zerolimit se mantiene intacto
    assert.ok(updated.providers.zerolimit, "Debe preservar otros proveedores");
    assert.equal(updated.providers.zerolimit.models[0].id, "zero-code");

    // 2. CPAM contiene únicamente los 2 modelos vivos
    const cpamModels = updated.providers.cpam.models;
    assert.equal(cpamModels.length, 2);
    const ids = cpamModels.map((m: any) => m.id);
    assert.ok(ids.includes("ac01/existing-model"));
    assert.ok(ids.includes("ac02/new-live-model"));
    assert.ok(!ids.includes("ac99/obsolete-ghost-model"), "El modelo fantasma debe haber sido purgado");

    // 3. El costo del modelo existente debe haberse preservado
    const existingModel = cpamModels.find((m: any) => m.id === "ac01/existing-model");
    assert.deepEqual(existingModel.cost, { input: 3, output: 15 });
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("reloadLiveCliProxyModels and syncLiveCliProxyModels attach provider/model transport fields in memory while keeping disk models.json clean", async () => {
  const { reloadLiveCliProxyModels, syncLiveCliProxyModels } = await import("../src/features/dc-models/core/dc-models-sync.ts");

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "dc-models-sync-transport-"));
  const modelsJsonPath = path.join(tmpDir, "models.json");

  try {
    fs.writeFileSync(
      modelsJsonPath,
      JSON.stringify({
        providers: {
          cpam: {
            baseUrl: "http://127.0.0.1:8317/v1",
            api: "openai-completions",
            models: [
              {
                id: "ac01/existing-model",
                name: "AC01 · Existing Model",
                cost: { input: 3, output: 15 },
              },
              {
                id: "cc-04/override-model",
                name: "CC-04 · Override Model",
                api: "openai-responses",
                baseUrl: "http://127.0.0.1:9999/v1",
              },
            ],
          },
        },
      }, null, 2),
      "utf8",
    );

    const mockClient = {
      getModels: async () => [
        { id: "ac01/existing-model", context_window: 128000, max_tokens: 8192 },
        { id: "cc-04/gpt-6.2-sol", context_window: 200000, max_tokens: 16384 },
        { id: "cc-04/override-model", context_window: 200000, max_tokens: 16384 },
      ],
    } as any;

    const reloadRes = await reloadLiveCliProxyModels({
      persistToDisk: true,
      client: mockClient,
      modelsJsonPath,
    });

    const gptMem = reloadRes.models.find((m) => m.id === "cc-04/gpt-6.2-sol");
    const existingMem = reloadRes.models.find((m) => m.id === "ac01/existing-model");
    const overrideMem = reloadRes.models.find((m) => m.id === "cc-04/override-model");

    assert.equal(gptMem?.api, "openai-completions");
    assert.equal(gptMem?.baseUrl, "http://127.0.0.1:8317/v1");
    assert.equal(existingMem?.api, "openai-completions");
    assert.equal(existingMem?.baseUrl, "http://127.0.0.1:8317/v1");
    assert.deepEqual((existingMem as any)?.cost, { input: 3, output: 15 });
    assert.equal(overrideMem?.api, "openai-responses");
    assert.equal(overrideMem?.baseUrl, "http://127.0.0.1:9999/v1");

    const diskAfterReload = JSON.parse(fs.readFileSync(modelsJsonPath, "utf8"));
    const diskGpt = diskAfterReload.providers.cpam.models.find((m: any) => m.id === "cc-04/gpt-6.2-sol");
    const diskExisting = diskAfterReload.providers.cpam.models.find((m: any) => m.id === "ac01/existing-model");
    const diskOverride = diskAfterReload.providers.cpam.models.find((m: any) => m.id === "cc-04/override-model");
    assert.equal(diskGpt.api, undefined, "Provider-level api should not be duplicated onto disk entries");
    assert.equal(diskGpt.baseUrl, undefined, "Provider-level baseUrl should not be duplicated onto disk entries");
    assert.deepEqual(diskExisting.cost, { input: 3, output: 15 });
    assert.equal(diskOverride.api, "openai-responses", "Model-level api override should be preserved on disk");
    assert.equal(diskOverride.baseUrl, "http://127.0.0.1:9999/v1", "Model-level baseUrl override should be preserved on disk");

    const syncClient = {
      getModels: async () => [
        { id: "cc-04/sync-only-model", context_window: 200000, max_tokens: 16384 },
      ],
    } as any;
    const syncRes = await syncLiveCliProxyModels([], {
      persistToDisk: true,
      client: syncClient,
      modelsJsonPath,
    });
    const syncedMem = syncRes.merged.find((m) => m.id === "cc-04/sync-only-model");
    assert.equal(syncedMem?.api, "openai-completions");
    assert.equal(syncedMem?.baseUrl, "http://127.0.0.1:8317/v1");

    const diskAfterSync = JSON.parse(fs.readFileSync(modelsJsonPath, "utf8"));
    const diskSynced = diskAfterSync.providers.cpam.models.find((m: any) => m.id === "cc-04/sync-only-model");
    assert.equal(diskSynced.api, undefined);
    assert.equal(diskSynced.baseUrl, undefined);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("openModelsSelector hydrates refreshed registry transport metadata and passes api/baseUrl to pi.setModel", async () => {
  const tmpAgentDir = fs.mkdtempSync(path.join(os.tmpdir(), "dc-models-refresh-apply-"));
  const prevAgentDir = process.env.PI_CODING_AGENT_DIR;
  const origGetModels = cliProxyClient.getModels.bind(cliProxyClient);
  const origGetAuthFiles = cliProxyClient.getAuthFiles.bind(cliProxyClient);

  try {
    process.env.PI_CODING_AGENT_DIR = tmpAgentDir;
    const modelsJsonPath = path.join(tmpAgentDir, "models.json");
    fs.writeFileSync(
      modelsJsonPath,
      JSON.stringify({
        providers: {
          cpam: {
            baseUrl: "http://127.0.0.1:8317/v1",
            api: "openai-completions",
            models: [
              { id: "ac01/legacy-model", name: "AC01 · Legacy Model" },
            ],
          },
        },
      }),
      "utf8",
    );

    cliProxyClient.getAuthFiles = async () => ({ files: [] });
    cliProxyClient.getModels = async () => [
      { id: "cc-04/gpt-6.2-sol", context_window: 1_048_576, max_tokens: 128_000 },
    ];

    let refreshCalls = 0;
    let registryModels: any[] = [
      {
        id: "ac01/legacy-model",
        provider: "cpam",
        name: "AC01 · Legacy Model",
        api: "openai-completions",
        baseUrl: "http://127.0.0.1:8317/v1",
      },
    ];

    const mockCtx = {
      hasUI: true,
      mode: "tui",
      modelRegistry: {
        refresh: async () => {
          refreshCalls++;
          const parsed = JSON.parse(fs.readFileSync(modelsJsonPath, "utf8"));
          const cpam = parsed.providers.cpam;
          registryModels = (cpam.models ?? []).map((m: any) => ({
            ...m,
            provider: "cpam",
            api: m.api ?? cpam.api,
            baseUrl: m.baseUrl ?? cpam.baseUrl,
            headers: { "X-Refreshed": "yes" },
            compat: { supportsStore: false },
          }));
        },
        getAvailable: async () => registryModels,
        find: (provider: string, id: string) =>
          registryModels.find((m) => m.provider === provider && m.id === id),
      },
      ui: {
        custom: async (factory: any) => {
          let resolveDone!: () => void;
          const donePromise = new Promise<void>((resolve) => { resolveDone = resolve; });
          const mockTui = { terminal: { rows: 40, columns: 100 }, requestRender: () => {} };
          const comp = factory(mockTui, dummyTheme, {}, () => { resolveDone(); });
          comp.render(100);
          comp.handleInput("\r");
          await donePromise;
          return undefined;
        },
      },
    } as any;

    let appliedModel: any;
    let resolveSetModel!: () => void;
    const setModelPromise = new Promise<void>((resolve) => { resolveSetModel = resolve; });
    const mockPi = {
      setModel: async (model: any) => {
        appliedModel = model;
        resolveSetModel();
        return true;
      },
      getThinkingLevel: () => "medium",
    } as any;

    await openModelsSelector(mockCtx, mockPi);
    await setModelPromise;
    await new Promise((r) => setTimeout(r, 0));

    assert.ok(refreshCalls >= 2, `Expected modelRegistry.refresh to run both before and after reload (got ${refreshCalls})`);
    assert.equal(appliedModel?.id, "cc-04/gpt-6.2-sol");
    assert.equal(appliedModel?.provider, "cpam");
    assert.equal(appliedModel?.api, "openai-completions");
    assert.equal(appliedModel?.baseUrl, "http://127.0.0.1:8317/v1");
    assert.deepEqual(appliedModel?.headers, { "X-Refreshed": "yes" });
    assert.deepEqual(appliedModel?.compat, { supportsStore: false });
    assert.equal(appliedModel?.contextWindow, 272_000, "Calibrated contextWindow should be preserved");
    assert.equal(appliedModel?.maxTokens, 65_536, "Calibrated maxTokens should be preserved");
  } finally {
    cliProxyClient.getModels = origGetModels;
    cliProxyClient.getAuthFiles = origGetAuthFiles;
    if (prevAgentDir === undefined) {
      delete process.env.PI_CODING_AGENT_DIR;
    } else {
      process.env.PI_CODING_AGENT_DIR = prevAgentDir;
    }
    fs.rmSync(tmpAgentDir, { recursive: true, force: true });
  }
});

test("openModelsSelector preserves api and baseUrl for newly reloaded cpam model when modelRegistry.refresh/find is a no-op or unavailable", async () => {
  const tmpAgentDir = fs.mkdtempSync(path.join(os.tmpdir(), "dc-models-noop-apply-"));
  const prevAgentDir = process.env.PI_CODING_AGENT_DIR;
  const origGetModels = cliProxyClient.getModels.bind(cliProxyClient);
  const origGetAuthFiles = cliProxyClient.getAuthFiles.bind(cliProxyClient);

  try {
    process.env.PI_CODING_AGENT_DIR = tmpAgentDir;
    const modelsJsonPath = path.join(tmpAgentDir, "models.json");
    cliProxyClient.getAuthFiles = async () => ({ files: [] });
    cliProxyClient.getModels = async () => [
      { id: "cc-04/gpt-6.2-sol", context_window: 200000, max_tokens: 16384 },
    ];

    // Case A: models.json has provider-level api/baseUrl, refresh is no-op, find is missing
    fs.writeFileSync(
      modelsJsonPath,
      JSON.stringify({
        providers: {
          cpam: {
            baseUrl: "http://127.0.0.1:8317/v1",
            api: "openai-completions",
            models: [{ id: "ac01/legacy-stale-model", name: "AC01 · Legacy Stale Model" }],
          },
        },
      }),
      "utf8",
    );

    const runApply = async (modelRegistry: any) => {
      let appliedModel: any;
      let resolveSetModel!: () => void;
      const setModelPromise = new Promise<void>((resolve) => { resolveSetModel = resolve; });
      const mockCtx = {
        hasUI: true,
        mode: "tui",
        modelRegistry,
        ui: {
          custom: async (factory: any) => {
            let resolveDone!: () => void;
            const donePromise = new Promise<void>((resolve) => { resolveDone = resolve; });
            const mockTui = { terminal: { rows: 40, columns: 100 }, requestRender: () => {} };
            const comp = factory(mockTui, dummyTheme, {}, () => { resolveDone(); });
            comp.render(100);
            comp.handleInput("\r");
            await donePromise;
            return undefined;
          },
        },
      } as any;
      const mockPi = {
        setModel: async (model: any) => {
          appliedModel = model;
          resolveSetModel();
          return true;
        },
        getThinkingLevel: () => "medium",
      } as any;
      await openModelsSelector(mockCtx, mockPi);
      await setModelPromise;
      await new Promise((r) => setTimeout(r, 0));
      return appliedModel;
    };

    const appliedA = await runApply({
      refresh: async () => {},
      getAvailable: async () => [
        {
          id: "ac01/legacy-stale-model",
          provider: "cpam",
          name: "AC01 · Legacy Stale Model",
          api: "openai-completions",
          baseUrl: "http://127.0.0.1:8317/v1",
        },
      ],
    });
    assert.equal(appliedA?.id, "cc-04/gpt-6.2-sol");
    assert.equal(appliedA?.api, "openai-completions");
    assert.equal(appliedA?.baseUrl, "http://127.0.0.1:8317/v1");

    // Case B: models.json lacks api/baseUrl, refresh/find are no-op/missing, pre-reload cpam model carries transport metadata
    fs.writeFileSync(
      modelsJsonPath,
      JSON.stringify({
        providers: {
          cpam: {
            models: [{ id: "ac01/legacy-stale-model", name: "AC01 · Legacy Stale Model" }],
          },
        },
      }),
      "utf8",
    );
    const appliedB = await runApply({
      refresh: async () => {},
      getAvailable: async () => [
        {
          id: "ac01/legacy-stale-model",
          provider: "cpam",
          name: "AC01 · Legacy Stale Model",
          api: "openai-completions",
          baseUrl: "http://127.0.0.1:8317/v1",
          headers: { "X-Pre": "1" },
          compat: { supportsUsageInStreaming: false },
        },
      ],
    });
    assert.equal(appliedB?.id, "cc-04/gpt-6.2-sol");
    assert.equal(appliedB?.api, "openai-completions");
    assert.equal(appliedB?.baseUrl, "http://127.0.0.1:8317/v1");
    assert.deepEqual(appliedB?.headers, { "X-Pre": "1" });
    assert.deepEqual(appliedB?.compat, { supportsUsageInStreaming: false });

    // Case C: onApply fallback resolves missing metadata via find when initial hydration had none
    let findCalls = 0;
    const appliedC = await runApply({
      refresh: async () => {},
      getAvailable: async () => [],
      find: (provider: string, id: string) => {
        findCalls++;
        if (findCalls === 1) return undefined;
        if (provider === "cpam" && id === "cc-04/gpt-6.2-sol") {
          return {
            id: "cc-04/gpt-6.2-sol",
            provider: "cpam",
            api: "openai-completions",
            baseUrl: "http://127.0.0.1:8317/v1",
            headers: { "X-Apply": "1" },
            compat: { supportsStore: false },
          };
        }
        return undefined;
      },
    });
    assert.equal(appliedC?.id, "cc-04/gpt-6.2-sol");
    assert.equal(appliedC?.api, "openai-completions");
    assert.equal(appliedC?.baseUrl, "http://127.0.0.1:8317/v1");
    assert.deepEqual(appliedC?.headers, { "X-Apply": "1" });
    assert.deepEqual(appliedC?.compat, { supportsStore: false });
  } finally {
    cliProxyClient.getModels = origGetModels;
    cliProxyClient.getAuthFiles = origGetAuthFiles;
    if (prevAgentDir === undefined) {
      delete process.env.PI_CODING_AGENT_DIR;
    } else {
      process.env.PI_CODING_AGENT_DIR = prevAgentDir;
    }
    fs.rmSync(tmpAgentDir, { recursive: true, force: true });
  }
});

test("convertCliProxyToModelItem correctly configures reasoning and effort for Codex (cc- accounts) and Antigravity models", async () => {
  const { convertCliProxyToModelItem, isReasoningModel } = await import(
    "../src/features/dc-models/core/dc-models-sync.ts"
  );
  const { buildStrictThinkingLevelMap } = await import(
    "../src/features/dc-models/core/dc-model-calibration.ts"
  );

  // 1. Codex / CC accounts reasoning models
  const codexSol = convertCliProxyToModelItem({
    id: "cc-06/gpt-5.6-sol",
    display_name: "GPT-5.6 Sol",
    supported_reasoning_levels: [
      { effort: "low" },
      { effort: "medium" },
      { effort: "high" },
      { effort: "xhigh" },
      { effort: "max" },
      { effort: "ultra" },
    ],
  });
  assert.equal(codexSol.reasoning, true, "cc-06/gpt-5.6-sol must be recognized as reasoning");
  assert.equal((codexSol as any).thinkingLevelMap?.off, "none", "off must map to 'none'");
  assert.equal((codexSol as any).thinkingLevelMap?.low, "low");
  assert.equal((codexSol as any).thinkingLevelMap?.medium, "medium");
  assert.equal((codexSol as any).thinkingLevelMap?.high, "high");
  assert.equal((codexSol as any).thinkingLevelMap?.xhigh, "xhigh");
  assert.equal((codexSol as any).thinkingLevelMap?.max, "max");

  // 2. CC Codex Astra with persistent
  const codexAstra = convertCliProxyToModelItem({
    id: "cc-07/gpt-6.3-astra",
    display_name: "GPT 6.3 Astra",
    supported_reasoning_levels: [
      { effort: "low" },
      { effort: "medium" },
      { effort: "high" },
      { effort: "persistent" },
    ],
  });
  assert.equal(codexAstra.reasoning, true);
  assert.equal((codexAstra as any).thinkingLevelMap?.off, "none");
  assert.equal((codexAstra as any).thinkingLevelMap?.max, "max", "persistent maps to max");

  // 3. CC Image model should NOT be marked as reasoning
  const codexImage = convertCliProxyToModelItem({
    id: "cc-01/gpt-image-2",
    display_name: "GPT Image 2",
  });
  assert.equal(codexImage.reasoning, false, "Image models must have reasoning: false");
  assert.equal(isReasoningModel("cc-01/gpt-image-2"), false);

  // 4. Fixed Antigravity high-only model
  const fixedHigh = convertCliProxyToModelItem({
    id: "ac-11/gemini-4-hydrogen-high",
    supported_reasoning_levels: [{ effort: "high" }],
  });
  assert.equal(fixedHigh.reasoning, true);
  assert.equal((fixedHigh as any).thinkingLevelMap?.high, "high");
  assert.equal((fixedHigh as any).thinkingLevelMap?.low, null);
  assert.equal((fixedHigh as any).thinkingLevelMap?.medium, null);
  assert.equal((fixedHigh as any).thinkingLevelMap?.off, null, "Fixed single-level reasoning does not allow off");

  // 5. Tiered Antigravity model
  const tieredFlash = convertCliProxyToModelItem({
    id: "ac-10/gemini-3.8-flash-tiered",
    supported_reasoning_levels: [{ effort: "low" }, { effort: "medium" }, { effort: "high" }],
  });
  assert.equal(tieredFlash.reasoning, true);
  assert.equal((tieredFlash as any).thinkingLevelMap?.low, "low");
  assert.equal((tieredFlash as any).thinkingLevelMap?.medium, "medium");
  assert.equal((tieredFlash as any).thinkingLevelMap?.high, "high");
  assert.equal((tieredFlash as any).thinkingLevelMap?.max, null);
  assert.equal((tieredFlash as any).thinkingLevelMap?.off, "none");

  // 6. Direct calibration builder tests
  const mapWithUltra = buildStrictThinkingLevelMap(["low", "medium", "ultra"]);
  assert.equal(mapWithUltra.max, "max");
  assert.equal(mapWithUltra.off, "none");
  assert.equal(mapWithUltra.high, null);
});

test("sortModelsConsistently and DcModelsPanel order models identically across ac-* and cc-* accounts", async () => {
  const { sortModelsConsistently } = await import(
    "../src/features/dc-models/core/dc-models-sync.ts"
  );
  const { DcModelsPanel } = await import(
    "../src/features/dc-models/dc-models-panel.ts"
  );

  const unorderedModels = [
    { id: "ac-19/gemini-4-hydrogen-high" },
    { id: "ac-11/gemini-3-flash" },
    { id: "cc-06/gpt-5.6-sol" },
    { id: "ac-19/gemini-3-flash" },
    { id: "cc-01/gpt-6.2-sol" },
    { id: "cc-06/codex-auto-review" },
    { id: "ac-11/gemini-4-hydrogen-high" },
    { id: "cc-01/gpt-5.6-sol" },
    { id: "cc-01/codex-auto-review" },
    { id: "cc-06/gpt-6.2-sol" },
  ];

  const sorted = sortModelsConsistently(unorderedModels);
  const ac11List = sorted.filter((m) => m.id.startsWith("ac-11/")).map((m) => m.id.replace("ac-11/", ""));
  const ac19List = sorted.filter((m) => m.id.startsWith("ac-19/")).map((m) => m.id.replace("ac-19/", ""));
  const cc01List = sorted.filter((m) => m.id.startsWith("cc-01/")).map((m) => m.id.replace("cc-01/", ""));
  const cc06List = sorted.filter((m) => m.id.startsWith("cc-06/")).map((m) => m.id.replace("cc-06/", ""));

  assert.deepEqual(ac11List, ac19List, "AC accounts must have the exact same model sequence");
  assert.deepEqual(cc01List, cc06List, "CC accounts must have the exact same model sequence");
  assert.deepEqual(ac11List, ["gemini-3-flash", "gemini-4-hydrogen-high"]);
  assert.deepEqual(cc01List, ["codex-auto-review", "gpt-5.6-sol", "gpt-6.2-sol"]);

  // Test inside DcModelsPanel
  const tabs = [
    { id: "ac-11", title: "AC-11" },
    { id: "ac-19", title: "AC-19" },
    { id: "cc-01", title: "CC-01" },
    { id: "cc-06", title: "CC-06" },
  ];
  const panel = new DcModelsPanel({
    theme: dummyTheme,
    models: unorderedModels as any,
    tabs,
    onApply: () => {},
    onCancel: () => {},
    requestRender: () => {},
  });

  // Switch to cc-01
  (panel as any).activeTabId = "cc-01";
  const cc01PanelList = panel.getFilteredModels().map((m) => m.id.replace("cc-01/", ""));

  // Switch to cc-06
  (panel as any).activeTabId = "cc-06";
  const cc06PanelList = panel.getFilteredModels().map((m) => m.id.replace("cc-06/", ""));

  assert.deepEqual(cc01PanelList, cc06PanelList);
  assert.deepEqual(cc01PanelList, ["codex-auto-review", "gpt-5.6-sol", "gpt-6.2-sol"]);
});



