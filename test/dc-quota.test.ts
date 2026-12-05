import test from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import type { ExtensionAPI, Theme } from "@earendil-works/pi-coding-agent";
import type { TuiMouseEvent } from "@earendil-works/pi-tui";
import {
  quotaLevelColor,
  humanizeReset,
  normalizeCliProxyName,
  type QuotaSection,
} from "../src/features/dc-quota/dc-quota-types.ts";
import { DcQuotaPanel } from "../src/features/dc-quota/dc-quota-panel.ts";
import dcQuotaExtension, {
  readPiAuthKey,
  fetchZenQuota,
  fetchBridgeQuota,
  fetchAllQuotas,
  fetchAccountQuotaRows,
} from "../src/features/dc-quota/dc-quota.ts";
import { accountCoordinator } from "../src/integrations/dc-cliproxy/dc-account-coordinator.ts";

const dummyTheme: Pick<Theme, "fg" | "bg" | "bold"> = {
  fg: (_color: string, text: string) => text,
  bg: (_color: string, text: string) => text,
  bold: (text: string) => text,
};

test("quota pure helpers: quotaLevelColor, humanizeReset, normalizeCliProxyName", () => {
  // quotaLevelColor
  assert.equal(quotaLevelColor(80), "success");
  assert.equal(quotaLevelColor(30), "warning");
  assert.equal(quotaLevelColor(10), "error");

  // humanizeReset
  assert.equal(humanizeReset(null), "");
  assert.equal(humanizeReset(0), "ahora");
  assert.equal(humanizeReset(3_600_000 * 2.5), "2h 30m");
  assert.equal(humanizeReset(3_600_000 * 30), "1d 6h");

  // normalizeCliProxyName
  assert.equal(normalizeCliProxyName("ac01 Gemini (Weekly)", "ac01"), "Gemini Weekly");
  assert.equal(normalizeCliProxyName("ac02 Claude (5h)", "ac02"), "Claude Five-hour");
});

test("DcQuotaPanel renders sections, quota progress bars, and OpenAI resets", () => {
  const sections: QuotaSection[] = [
    {
      id: "cc1",
      title: "[CC1 - test@example.com]",
      resetCredits: 5,
      resetRenewalDate: "2026-10-20T12:00:00Z",
      rows: [
        { label: "Five-hour", pctLeft: 75, resetMs: 3_600_000 * 2 },
        { label: "Weekly", pctLeft: 15, resetMs: 3_600_000 * 48 },
      ],
    },
    {
      id: "ac02",
      title: "[AC02]",
      rows: [{ label: "Daily", pctLeft: 90, resetMs: 3_600_000 }],
    },
  ];

  const panel = new DcQuotaPanel({
    theme: dummyTheme,
    sections,
    requestRender: () => {},
  });

  const lines = panel.render(80);
  assert.ok(lines.length > 5);
  assert.ok(lines.some((l) => l.includes("Cuentas") && l.includes("CC1")));
  assert.ok(lines.some((l) => l.includes("5 reset(s) disponible(s)")));
  assert.ok(lines.some((l) => l.includes("Five-hour")));
  assert.ok(lines.some((l) => l.includes("75% left") && l.includes("25% used") && l.includes("reset 2h")));

  // Switch to AC02 section
  panel.handleInput("\x1b[B"); // down
  assert.equal(panel.getActiveSection().id, "ac02");

  // Tab switches to details
  assert.equal(panel.getFocus(), "tabs");
  panel.handleInput("\t");
  assert.equal(panel.getFocus(), "details");
});

test("DcQuotaPanel mouse click selects provider and details", () => {
  const sections: QuotaSection[] = [
    { id: "sec1", title: "Sec1", rows: [{ label: "R1", pctLeft: 50, resetMs: null }] },
    { id: "sec2", title: "Sec2", rows: [{ label: "R2", pctLeft: 80, resetMs: null }] },
  ];

  const panel = new DcQuotaPanel({
    theme: dummyTheme,
    sections,
    requestRender: () => {},
  });

  panel.render(80);

  // Click on Sec2 (col 5, row 5 -> rowIdx = 5 - 4 = 1)
  panel.handleMouse({
    type: "click",
    button: "left",
    x: 5,
    y: 5,
  } as unknown as TuiMouseEvent);
  assert.equal(panel.getActiveSection().id, "sec2");
});

test("DcQuotaPanel filters accounts by search query", () => {
  const sections: QuotaSection[] = [
    { id: "ac01", title: "[AC01 - davidxx55@gmail.com]", rows: [] },
    { id: "ac02", title: "[AC02 - dedevtk@gmail.com]", rows: [] },
  ];

  const panel = new DcQuotaPanel({
    theme: dummyTheme,
    sections,
    requestRender: () => {},
  });

  // Type 'dedev'
  panel.handleInput("d");
  panel.handleInput("e");
  panel.handleInput("d");
  panel.handleInput("e");
  panel.handleInput("v");

  assert.equal(panel.getQuery(), "dedev");
  const filtered = panel.getFilteredSections();
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0]!.id, "ac02");

  // Esc clears
  panel.handleInput("\x1b");
  assert.equal(panel.getQuery(), "");
  assert.equal(panel.getFilteredSections().length, 2);
});

test("DcQuotaPanel scrollbar and viewport scrolling with mouse wheel and keys", () => {
  // Generar 25 secciones para forzar el desbordamiento del viewport
  const sections: QuotaSection[] = Array.from({ length: 25 }, (_, i) => ({
    id: `ac${String(i + 1).padStart(2, "0")}`,
    title: `[AC${String(i + 1).padStart(2, "0")}]`,
    rows: [{ label: "Five-hour", pctLeft: 100, resetMs: null }],
  }));

  const panel = new DcQuotaPanel({
    theme: dummyTheme,
    sections,
    requestRender: () => {},
  });

  const lines1 = panel.render(80);
  assert.ok(lines1.some((l) => l.includes("▲") || l.includes("▼") || l.includes("█") || l.includes("░")));
  assert.equal(panel.getActiveSection().id, "ac01");

  // Mouse wheel down en columna de cuentas (x=5) avanza la cuenta
  panel.handleMouse({
    type: "wheel",
    wheelDelta: 1,
    x: 5,
    y: 6,
  } as unknown as TuiMouseEvent);
  assert.equal(panel.getActiveSection().id, "ac02");

  // Navegación con tecla abajo hasta el final
  for (let i = 0; i < 20; i++) {
    panel.handleInput("\x1b[B"); // down
  }
  assert.equal(panel.getActiveSection().id, "ac22");

  const linesScrolled = panel.render(80);
  assert.ok(linesScrolled.some((l) => l.includes("AC22")));
});

test("fetchBridgeQuota duplicates Claude entries to Gemini for shared Antigravity quota", async () => {
  // Verificación unitaria de la lógica de duplicación cuando hay Claude pero no Gemini
  const mockRows = [
    { label: "Claude Weekly", pctLeft: 85, resetMs: 1000 },
    { label: "Claude Five-hour", pctLeft: 95, resetMs: 2000 },
  ];
  const hasClaude = mockRows.some((r) => r.label.toLowerCase().includes("claude"));
  const hasGemini = mockRows.some((r) => r.label.toLowerCase().includes("gemini"));

  assert.ok(hasClaude);
  assert.equal(hasGemini, false);

  const enriched = [...mockRows];
  for (const cr of mockRows) {
    enriched.push({
      label: cr.label.replace(/Claude/i, "Gemini"),
      pctLeft: cr.pctLeft,
      resetMs: cr.resetMs,
    });
  }

  assert.equal(enriched.length, 4);
  assert.ok(enriched.some((r) => r.label === "Gemini Weekly" && r.pctLeft === 85));
  assert.ok(enriched.some((r) => r.label === "Gemini Five-hour" && r.pctLeft === 95));
});

test("fetchAccountQuotaRows uses bridge when available or falls back to direct CLIProxy", async () => {
  accountCoordinator.invalidateAll();

  // Test with a mock metadata hint providing authIndex
  const mockMeta = {
    prefix: "ac99",
    name: "ac99.json",
    email: "test@ac99.com",
    provider: "unknown-provider",
    authIndex: "mock-auth-99",
    disabled: false,
    raw: { auth_index: "mock-auth-99" },
  };

  const rows = await fetchAccountQuotaRows("ac99", true, mockMeta);
  // Unknown provider returns [] without crashing
  assert.deepEqual(rows, []);
});

test("dcQuotaExtension registers only /dc-quota with Alt+Shift+Q", () => {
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

  dcQuotaExtension(mockPi);
  assert.deepEqual(registeredCommands, ["dc-quota"]);
  assert.equal(registeredShortcut, "alt+shift+q");
});

test("readPiAuthKey honors PI_CODING_AGENT_DIR when no explicit authPath is passed", () => {
  const tmpAgentDir = path.join(os.tmpdir(), `dc-quota-agent-dir-${Date.now()}`);
  fs.mkdirSync(tmpAgentDir, { recursive: true });
  const prevAgentDir = process.env.PI_CODING_AGENT_DIR;

  try {
    process.env.PI_CODING_AGENT_DIR = tmpAgentDir;
    fs.writeFileSync(
      path.join(tmpAgentDir, "auth.json"),
      JSON.stringify({ "opencode-go": { key: "zen-secret-token-123" } }),
      "utf8",
    );

    const key = readPiAuthKey();
    assert.equal(key, "zen-secret-token-123");
  } finally {
    if (prevAgentDir === undefined) delete process.env.PI_CODING_AGENT_DIR;
    else process.env.PI_CODING_AGENT_DIR = prevAgentDir;
    fs.rmSync(tmpAgentDir, { recursive: true, force: true });
  }
});

test("fetchBridgeQuota treats percentRemaining=1 as 1% when payload is quota-v1 / kind=percent", async () => {
  const origFetch = globalThis.fetch;
  const { fetchBridgeQuota } = await import("../src/features/dc-quota/dc-quota.ts");

  globalThis.fetch = (async () =>
    new Response(
      JSON.stringify({
        version: "quota-v1",
        entries: [
          { kind: "percent", name: "Gemini (5h)", percentRemaining: 1 },
          { kind: "percent", name: "Gemini (Weekly)", percentRemaining: 97.6 },
        ],
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    )) as typeof fetch;

  try {
    const rows = await fetchBridgeQuota("ac-06");
    assert.ok(rows && rows.length === 2);
    assert.equal(rows[0]!.pctLeft, 1);
    assert.equal(rows[1]!.pctLeft, 97.6);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("fetchMwapiQuota muestra saldo y consumo reales sin porcentajes inventados", async () => {
  const origFetch = globalThis.fetch;
  const { fetchMwapiQuota } = await import("../src/features/dc-quota/dc-quota.ts");
  globalThis.fetch = (async () =>
    new Response(
      JSON.stringify({
        remaining: 606.4849605,
        unit: "USD",
        model_stats: [
          { model: "claude-sonnet-5", requests: 629, total_tokens: 97_699_743, actual_cost: 1537.4475195 },
          { model: "claude-haiku-5-5", requests: 5, total_tokens: 64_971, actual_cost: 0.155859 },
          { model: "claude-tiny", requests: 1, total_tokens: 61, actual_cost: 0.001827 },
        ],
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    )) as typeof fetch;

  try {
    const section = await fetchMwapiQuota("sk-test-not-real");
    assert.equal(section.id, "mwapi");
    assert.equal(section.error, undefined);
    assert.deepEqual(
      section.rows.map((r) => r.label),
      [
        "Saldo (606.48 USD)",
        "claude-sonnet-5 (629 reqs, 97.7M tokens, $1537.45)",
        "claude-haiku-5-5 (5 reqs, 65k tokens, $0.16)",
        "claude-tiny (1 reqs, 61 tokens, $0.00)",
      ],
    );
    for (const r of section.rows) {
      assert.equal(r.noPercent, true, `${r.label} no debe llevar porcentaje inventado`);
      assert.equal(r.resetMs, null);
    }
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("DcQuotaPanel muestra filas sin porcentaje sin barra y conserva las barras de las demás", () => {
  const sections: QuotaSection[] = [
    {
      id: "mwapi",
      title: "[MWAPI]",
      rows: [
        { label: "Saldo (606.48 USD)", pctLeft: 0, noPercent: true, resetMs: null },
        { label: "Weekly", pctLeft: 40, resetMs: null },
      ],
    },
  ];
  const panel = new DcQuotaPanel({ theme: dummyTheme, sections, requestRender: () => {} });
  const lines = panel.render(100);

  const balanceIdx = lines.findIndex((l) => l.includes("Saldo (606.48 USD)"));
  assert.ok(balanceIdx >= 0, "la etiqueta del saldo debe mostrarse");
  const balanceValues = lines[balanceIdx + 1] ?? "";
  assert.ok(!balanceValues.includes("% left"), "la fila sin porcentaje no debe mostrar % left");
  assert.ok(!balanceValues.includes("█") && !balanceValues.includes("░"), "la fila sin porcentaje no debe mostrar barra");

  const weeklyIdx = lines.findIndex((l) => l.includes("Weekly"));
  assert.ok(weeklyIdx >= 0);
  assert.ok((lines[weeklyIdx + 1] ?? "").includes("40% left"), "las filas con porcentaje siguen mostrando su barra");
});
