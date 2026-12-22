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

test("CliProxyClient.getModels parses >5.5MB client_version=1 response without falling back and getModelDefinitions handles management payloads", async () => {
  const http = await import("node:http");
  const { CliProxyClient, DEFAULT_MODELS_MAX_SIZE_BYTES } = await import(
    "../src/integrations/dc-cliproxy/dc-cliproxy-client.ts"
  );

  assert.equal(DEFAULT_MODELS_MAX_SIZE_BYTES, 20 * 1024 * 1024);

  const requestedUrls: string[] = [];
  const padding = "x".repeat(60_000);
  const modelsPayload = {
    models: [
      {
        slug: "ap-01/claude-opus-5-5",
        display_name: "AP-01 · Claude Opus 5.5",
        context_window: 1_000_000,
        max_tokens: 128_000,
        supported_reasoning_levels: ["low", "medium", "high", "xhigh", "max"],
      },
      ...Array.from({ length: 100 }, (_, i) => ({
        slug: `filler-${i}`,
        display_name: `Filler ${i}`,
        description: padding,
      })),
    ],
  };
  const largeBody = JSON.stringify(modelsPayload);
  assert.ok(Buffer.byteLength(largeBody, "utf8") > 5.5 * 1024 * 1024, "Test payload must exceed 5.5MB");

  let mgmtMode: "ok" | "missing-array" | "error" = "ok";
  const server = http.createServer((req, res) => {
    const reqUrl = req.url ?? "";
    requestedUrls.push(reqUrl);

    if (reqUrl === "/v1/models?client_version=1") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(largeBody);
      return;
    }
    if (reqUrl === "/v1/models") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ data: [{ id: "fallback-model" }] }));
      return;
    }
    if (reqUrl === "/v0/management/model-definitions/claude") {
      if (mgmtMode === "error") {
        res.writeHead(500, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: "boom" }));
        return;
      }
      if (mgmtMode === "missing-array") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ channel: "claude" }));
        return;
      }
      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          channel: "claude",
          models: [
            {
              id: "claude-opus-5-5",
              display_name: "Claude Opus 5.5",
              context_length: 1_000_000,
              max_completion_tokens: 128_000,
              thinking: {
                dynamic_allowed: true,
                levels: ["low", "medium", "high", "xhigh", "max"],
              },
            },
          ],
        }),
      );
      return;
    }
    res.writeHead(404);
    res.end();
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");

  try {
    const client = new CliProxyClient({
      baseUrl: `http://127.0.0.1:${address.port}`,
      managementKey: "test-key",
      timeoutMs: 10_000,
    });

    const models = await client.getModels("test-api-key");
    assert.equal(models.length, 101);
    assert.equal(models[0]?.id, "ap-01/claude-opus-5-5");
    assert.equal(models[0]?.context_window, 1_000_000);
    assert.equal(models[0]?.max_tokens, 128_000);
    assert.deepEqual(models[0]?.supported_reasoning_levels, ["low", "medium", "high", "xhigh", "max"]);
    assert.deepEqual(requestedUrls, ["/v1/models?client_version=1"], "Must not fall back to plain /v1/models");

    const defs = await client.getModelDefinitions("claude");
    assert.equal(defs.length, 1);
    assert.equal(defs[0]?.id, "claude-opus-5-5");
    assert.equal(defs[0]?.context_length, 1_000_000);

    mgmtMode = "missing-array";
    assert.deepEqual(await client.getModelDefinitions("claude"), []);

    mgmtMode = "error";
    assert.deepEqual(await client.getModelDefinitions("claude"), []);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
  }
});

test("isClaude1mModel and resolveRecommendedContextWindow calibrate 128k, 200k, and 1M Claude models", async () => {
  const {
    isClaude1mModel,
    resolveRecommendedContextWindow,
    RECOMMENDED_CONTEXT_CAPS,
  } = await import("../src/features/dc-models/core/dc-model-calibration.ts");

  assert.equal(RECOMMENDED_CONTEXT_CAPS.claude, 200_000);
  assert.equal(RECOMMENDED_CONTEXT_CAPS.claude1m, 384_000);

  // Non-1M models
  for (const id of [
    "claude-3-5-haiku-20241022",
    "claude-3-7-sonnet-20250219",
    "claude-sonnet-4-20250514",
    "claude-sonnet-4-5-20250929",
    "claude-sonnet-4-6",
    "claude-haiku-4-5-20251001",
    "claude-opus-4-20250514",
    "claude-opus-4-1-20250805",
    "claude-opus-4-5-20251101",
  ]) {
    assert.equal(isClaude1mModel(id), false, `${id} should not match 1M Claude regex`);
  }

  // 1M models (unprefixed and ap-01 prefixed)
  for (const id of [
    "claude-opus-4-6",
    "claude-opus-4-7",
    "claude-opus-4-8",
    "claude-opus-5",
    "claude-opus-5-5",
    "claude-sonnet-5",
    "claude-sonnet-5-5",
    "claude-haiku-5-5",
    "claude-fable-5",
    "claude-fable-5-1",
    "claude-fable-5-2",
    "ap-01/claude-opus-5-5",
  ]) {
    assert.equal(isClaude1mModel(id), true, `${id} should match 1M Claude regex`);
  }

  // 128k models stay at 128k
  assert.equal(resolveRecommendedContextWindow("claude-3-5-haiku-20241022", 128_000), 128_000);
  assert.equal(resolveRecommendedContextWindow("claude-3-7-sonnet-20250219", 128_000), 128_000);

  // 200k models (and 1M model without >200k reportedContext) stay at 200k
  assert.equal(resolveRecommendedContextWindow("claude-sonnet-4-6", 200_000), 200_000);
  assert.equal(resolveRecommendedContextWindow("claude-haiku-4-5-20251001", 200_000), 200_000);
  assert.equal(resolveRecommendedContextWindow("claude-opus-4-5-20251101", 200_000), 200_000);
  assert.equal(resolveRecommendedContextWindow("claude-opus-4-6", 200_000), 200_000);
  assert.equal(resolveRecommendedContextWindow("claude-opus-4-6", undefined), 200_000);

  // 1M models reporting 1M resolve to 384_000
  for (const id of [
    "claude-opus-4-6",
    "claude-opus-4-7",
    "claude-opus-5-5",
    "claude-sonnet-5-5",
    "claude-fable-5-2",
    "claude-haiku-5-5",
    "ap-01/claude-opus-5-5",
  ]) {
    assert.equal(resolveRecommendedContextWindow(id, 1_000_000), 384_000, `${id} at 1M must cap at 384_000`);
  }
});

test("reloadLiveCliProxyModels applies authoritative Claude model definitions across all 4 categories", async () => {
  const { reloadLiveCliProxyModels, syncLiveCliProxyModels } = await import(
    "../src/features/dc-models/core/dc-models-sync.ts"
  );

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "dc-models-claude-defs-"));
  const modelsJsonPath = path.join(tmpDir, "models.json");
  fs.writeFileSync(
    modelsJsonPath,
    JSON.stringify({ providers: { cpam: { models: [] } } }, null, 2),
    "utf8",
  );

  try {
    let defCalls = 0;
    const definitions = [
      {
        id: "claude-3-5-haiku-20241022",
        display_name: "Claude 3.5 Haiku",
        context_length: 128_000,
        max_completion_tokens: 8_192,
      },
      {
        id: "claude-fable-5-2",
        display_name: "Claude Fable 5.2",
        context_length: 1_000_000,
        max_completion_tokens: 128_000,
        thinking: { dynamic_allowed: true, levels: ["low", "medium", "high", "xhigh", "max"] },
      },
      {
        id: "claude-opus-5-5",
        display_name: "Claude Opus 5.5",
        context_length: 1_000_000,
        max_completion_tokens: 128_000,
        thinking: { dynamic_allowed: true, levels: ["low", "medium", "high", "xhigh", "max"] },
      },
      {
        id: "claude-sonnet-5-5",
        display_name: "Claude Sonnet 5.5",
        context_length: 1_000_000,
        max_completion_tokens: 128_000,
        thinking: {
          zero_allowed: true,
          dynamic_allowed: true,
          disable_type: "between_tools",
          levels: ["low", "medium", "high", "xhigh", "max"],
        },
      },
      {
        id: "claude-opus-4-7",
        display_name: "Claude Opus 4.7",
        context_length: 1_000_000,
        max_completion_tokens: 128_000,
        thinking: {
          zero_allowed: true,
          dynamic_allowed: true,
          levels: ["low", "medium", "high", "xhigh", "max"],
        },
      },
      {
        id: "claude-sonnet-4-6",
        display_name: "Claude Sonnet 4.6",
        context_length: 200_000,
        max_completion_tokens: 64_000,
        thinking: {
          min: 1024,
          max: 128_000,
          zero_allowed: true,
          levels: ["low", "medium", "high", "max"],
        },
      },
      {
        id: "claude-opus-4-5-20251101",
        display_name: "Claude Opus 4.5",
        context_length: 200_000,
        max_completion_tokens: 64_000,
        thinking: { min: 1024, max: 128_000, zero_allowed: true },
      },
      {
        id: "claude-opus-4-1-20250805",
        display_name: "Claude Opus 4.1",
        context_length: 200_000,
        max_completion_tokens: 32_000,
        thinking: { min: 1024, max: 128_000 },
      },
    ];

    const mockClient = {
      getModels: async () => [
        {
          id: "claude-3-5-haiku-20241022",
          context_window: 200_000,
          max_tokens: 16_384,
          supported_reasoning_levels: ["low", "medium", "high", "xhigh", "max"],
        },
        { id: "claude-fable-5-2" },
        { id: "ap-01/claude-opus-5-5" },
        { id: "claude-sonnet-5-5" },
        { id: "claude-opus-4-7" },
        { id: "claude-sonnet-4-6" },
        { id: "claude-opus-4-5-20251101" },
        { id: "claude-opus-4-1-20250805" },
      ],
      getModelDefinitions: async (channel?: string) => {
        defCalls++;
        assert.equal(channel, "claude");
        return definitions;
      },
    } as any;

    const res = await reloadLiveCliProxyModels({
      persistToDisk: false,
      client: mockClient,
      modelsJsonPath,
    });
    assert.equal(defCalls, 1);

    const byId = new Map(res.models.map((m) => [m.id, m]));

    // Category 1: no thinking (erroneous /v1/models levels overridden)
    const haiku35 = byId.get("claude-3-5-haiku-20241022") as any;
    assert.equal(haiku35.reasoning, false);
    assert.deepEqual(haiku35.thinkingLevelMap, { off: "none" });
    assert.equal(haiku35.contextWindow, 128_000);
    assert.equal(haiku35.maxTokens, 8_192);
    assert.equal(haiku35.name, "Claude 3.5 Haiku");

    // Category 2: levels low..max, NO zero_allowed
    for (const id of ["claude-fable-5-2", "ap-01/claude-opus-5-5"]) {
      const m = byId.get(id) as any;
      assert.equal(m.reasoning, true, id);
      assert.equal(m.contextWindow, 384_000, id);
      assert.equal(m.maxTokens, 65_536, id);
      assert.deepEqual(m.thinkingLevelMap, {
        off: null,
        minimal: null,
        low: "low",
        medium: "medium",
        high: "high",
        xhigh: "xhigh",
        max: "max",
      }, id);
    }

    // Category 3: levels low..max, zero_allowed: true
    for (const id of ["claude-sonnet-5-5", "claude-opus-4-7"]) {
      const m = byId.get(id) as any;
      assert.equal(m.reasoning, true, id);
      assert.equal(m.contextWindow, 384_000, id);
      assert.equal(m.maxTokens, 65_536, id);
      assert.deepEqual(m.thinkingLevelMap, {
        off: "none",
        minimal: null,
        low: "low",
        medium: "medium",
        high: "high",
        xhigh: "xhigh",
        max: "max",
      }, id);
    }

    // Category 4: levels low..high,max, zero_allowed: true, 200k/64k
    const sonnet46 = byId.get("claude-sonnet-4-6") as any;
    assert.equal(sonnet46.reasoning, true);
    assert.equal(sonnet46.contextWindow, 200_000);
    assert.equal(sonnet46.maxTokens, 64_000);
    assert.deepEqual(sonnet46.thinkingLevelMap, {
      off: "none",
      minimal: null,
      low: "low",
      medium: "medium",
      high: "high",
      xhigh: null,
      max: "max",
    });

    // Legacy budget-only with zero_allowed: true
    const opus45 = byId.get("claude-opus-4-5-20251101") as any;
    assert.equal(opus45.reasoning, true);
    assert.equal(opus45.contextWindow, 200_000);
    assert.equal(opus45.maxTokens, 64_000);
    assert.deepEqual(opus45.thinkingLevelMap, {
      off: "none",
      minimal: null,
      low: "low",
      medium: "medium",
      high: "high",
      xhigh: null,
      max: null,
    });

    // Legacy budget-only without zero_allowed
    const opus41 = byId.get("claude-opus-4-1-20250805") as any;
    assert.equal(opus41.reasoning, true);
    assert.equal(opus41.contextWindow, 200_000);
    assert.equal(opus41.maxTokens, 32_000);
    assert.deepEqual(opus41.thinkingLevelMap, {
      off: null,
      minimal: null,
      low: "low",
      medium: "medium",
      high: "high",
      xhigh: null,
      max: null,
    });

    // Guard: syncLiveCliProxyModels must skip getModelDefinitions when no claude- model is present
    let nonClaudeDefCalls = 0;
    const nonClaudeClient = {
      getModels: async () => [{ id: "cc-01/gpt-5-codex", context_window: 200_000, max_tokens: 16_384 }],
      getModelDefinitions: async () => {
        nonClaudeDefCalls++;
        return definitions;
      },
    } as any;
    const nonClaudeRes = await syncLiveCliProxyModels([], {
      persistToDisk: false,
      client: nonClaudeClient,
      modelsJsonPath,
    });
    assert.equal(nonClaudeRes.addedCount, 1);
    assert.equal(nonClaudeDefCalls, 0);

    // syncLiveCliProxyModels also applies Claude definitions when claude- models are present
    const syncClaudeRes = await syncLiveCliProxyModels([], {
      persistToDisk: false,
      client: mockClient,
      modelsJsonPath,
    });
    const syncedHaiku = syncClaudeRes.merged.find((m) => m.id === "claude-3-5-haiku-20241022") as any;
    assert.equal(syncedHaiku.reasoning, false);
    assert.equal(syncedHaiku.contextWindow, 128_000);
    assert.equal(syncedHaiku.maxTokens, 8_192);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("formatModelDisplayName and DcModelsPanel strip ap-01 prefix and fallback cleanly without definitions", async () => {
  const { formatModelDisplayName, reloadLiveCliProxyModels, isReasoningModel } = await import(
    "../src/features/dc-models/core/dc-models-sync.ts"
  );

  assert.equal(
    formatModelDisplayName("ap-01/claude-opus-5-5", "AP-01 · Claude Opus 5.5"),
    "AP-01 · Claude Opus 5.5",
  );

  const panel = new DcModelsPanel({
    theme: dummyTheme,
    models: [{ id: "ap-01/claude-opus-5-5", provider: "cpam", name: "AP-01 · Claude Opus 5.5" }],
    tabs: [{ id: "ap-01", title: "AP-01" }],
    onApply: () => {},
    onCancel: () => {},
    requestRender: () => {},
  });
  const lines = panel.render(80);
  assert.ok(lines.some((l) => l.includes("Claude Opus 5.5") && !l.includes("AP-01 · Claude")));

  // Fallback regex excludes claude-3-5-haiku and recognizes sonnet-4/5, fable-5, haiku-4-5/5-5, opus
  assert.equal(isReasoningModel("claude-3-5-haiku-20241022"), false);
  assert.equal(isReasoningModel("claude-sonnet-4-6"), true);
  assert.equal(isReasoningModel("claude-sonnet-5-5"), true);
  assert.equal(isReasoningModel("claude-fable-5-2"), true);
  assert.equal(isReasoningModel("claude-haiku-4-5-20251001"), true);
  assert.equal(isReasoningModel("claude-haiku-5-5"), true);
  assert.equal(isReasoningModel("ap-01/claude-opus-5-5"), true);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "dc-models-claude-fallback-"));
  const modelsJsonPath = path.join(tmpDir, "models.json");
  fs.writeFileSync(
    modelsJsonPath,
    JSON.stringify({ providers: { cpam: { models: [] } } }, null, 2),
    "utf8",
  );

  try {
    // Fallback when getModelDefinitions returns []
    const emptyDefsRes = await reloadLiveCliProxyModels({
      persistToDisk: false,
      modelsJsonPath,
      client: {
        getModels: async () => [
          { id: "claude-3-5-haiku-20241022" },
          { id: "claude-sonnet-4-6" },
          { id: "claude-fable-5-2" },
          { id: "claude-haiku-4-5-20251001" },
          { id: "claude-haiku-5-5" },
        ],
        getModelDefinitions: async () => [],
      } as any,
    });
    const emptyById = new Map(emptyDefsRes.models.map((m) => [m.id, m as any]));
    assert.equal(emptyById.get("claude-3-5-haiku-20241022").reasoning, false);
    for (const id of ["claude-sonnet-4-6", "claude-fable-5-2", "claude-haiku-4-5-20251001", "claude-haiku-5-5"]) {
      assert.equal(emptyById.get(id).reasoning, true, id);
      assert.deepEqual(emptyById.get(id).thinkingLevelMap, {
        off: "none",
        minimal: null,
        low: "low",
        medium: "medium",
        high: "high",
        xhigh: null,
        max: null,
      }, id);
    }

    // Fallback when getModelDefinitions is absent on mock client
    const absentDefsRes = await reloadLiveCliProxyModels({
      persistToDisk: false,
      modelsJsonPath,
      client: {
        getModels: async () => [{ id: "claude-sonnet-5-5" }],
      } as any,
    });
    assert.equal(absentDefsRes.models[0]?.reasoning, true);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});



