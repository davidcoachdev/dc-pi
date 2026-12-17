import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { syncBuiltinESMExports } from "node:module";
import { getEffectiveTodoTasks, createTodoCard } from "../src/features/dc-sidebar/components/dc-sidebar-todo-card.ts";
import { getEffectiveAgents, createAgentsCard, openSubagentsView } from "../src/features/dc-sidebar/components/dc-sidebar-agents-card.ts";
import { createStatusCard, createMemoryVaultCard, TaxiUnitList } from "../src/features/dc-sidebar/components/dc-sidebar-status-card.ts";
import { createSuperAgentsSidebarCard } from "../src/features/dc-sidebar/components/dc-sidebar-super-agents-card.ts";
import { DcPadding, DcSidebarPagedBody } from "../src/features/dc-sidebar/views/dc-sidebar-body.ts";
import { dcSupervisorBus } from "../src/features/dc-control/core/dc-supervisor-bus.ts";
import { DcSuperAgentRegistry, dcSuperAgentRegistry } from "../src/features/dc-agents/core/dc-super-agent-registry.ts";
import { createSuperAgent } from "../src/features/dc-agents/core/dc-super-agent-factory.ts";
import { getCachedAccountQuotas, clearCachedQuotasForTesting } from "../src/features/dc-sidebar/providers/dc-quota-provider.ts";
import {
  formatFleetSummaryText,
  formatElapsedDuration,
  formatPassengerRole,
  getSidebarTaxiFleet,
  clearSidebarTaxiFleetCache,
  CACHE_TTL_MS,
} from "../src/features/dc-sidebar/providers/dc-taxi-provider.ts";

test("getEffectiveTodoTasks returns tasks and createTodoCard renders valid card", () => {
  const { tasks } = getEffectiveTodoTasks();
  assert.ok(Array.isArray(tasks));

  const card = createTodoCard();
  const lines = card.render(50);
  assert.ok(lines.length >= 4);
  // Contiene título con glifo
  assert.ok(lines.some((l) => l.includes("🧰") || l.includes("Todo")));
});

test("getEffectiveAgents returns agents and createAgentsCard renders valid card with click support", () => {
  const { agents } = getEffectiveAgents();
  assert.ok(Array.isArray(agents));
  assert.ok(agents.length >= 1);

  let clicked = false;
  const card = createAgentsCard();
  // Sobrescribimos temporalmente onTitleClick para verificar el despacho
  (card as any).options.onTitleClick = () => { clicked = true; };

  const lines = card.render(50);
  assert.ok(lines.length >= 5);
  // Contiene título con glifo
  assert.ok(lines.some((l) => l.includes("👨‍💼") || l.includes("Subagents")));
  // Contiene nombres de agentes o estado de tareas
  assert.ok(lines.some((l) => l.includes("gentle-ai-explore") || l.includes("gentle-ai-worker") || l.includes("ready") || l.includes("listo") || l.includes("activos") || l.includes("running")));

  // Simular clic en la barra de título (y = 1)
  const res = (card as any).handleMouse?.({ type: "click", button: "left", x: 10, y: 1 });
  assert.deepEqual(res, { handled: true });
  assert.equal(clicked, true);
});

test("openSubagentsView invokes shortcut handler or notifies gracefully", () => {
  let notified = false;
  const mockCtx = {
    ui: {
      notify: (msg: string) => {
        notified = true;
        assert.ok(msg.includes("Subagentes") || msg.includes("Alt+A"));
      },
    },
  } as any;

  openSubagentsView(mockCtx);
  assert.equal(notified, true);
});

test("Status sidebar refreshes quota values on the same card instance", async () => {
  clearCachedQuotasForTesting();
  const originalFetch = globalThis.fetch;
  const originalExistsSync = fs.existsSync;
  const originalHomedir = os.homedir;
  const testHome = "/__dc-pi-sidebar-card-test-home__";
  os.homedir = () => testHome;
  const settingsPath = path.join(testHome, ".pi", "agent", "settings.json");
  fs.existsSync = ((filePath: fs.PathLike) => {
    const p = String(filePath);
    if (p === settingsPath || p.endsWith(path.join(".pi", "agent", "settings.json"))) return false;
    return originalExistsSync(filePath);
  }) as typeof fs.existsSync;
  syncBuiltinESMExports();
  globalThis.fetch = (async (input: string | URL | Request) => {
    assert.match(String(input), /^http:\/\/127\.0\.0\.1:8325\/quota\//);
    return {
      ok: true,
      status: 200,
      statusText: "OK",
      headers: { get: () => null },
      text: async () => JSON.stringify({
        entries: [
          { label: "Five-hour", percentRemaining: 42, resetTimeIso: new Date(Date.now() + 60 * 60 * 1000).toISOString() },
          { label: "Weekly", percentRemaining: 73, resetTimeIso: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString() },
        ],
      }),
    } as unknown as Response;
  }) as typeof fetch;

  try {
    let onRefresh!: () => void;
    const refreshed = new Promise<void>((resolve) => {
      onRefresh = resolve;
    });
    const card = createStatusCard(() => onRefresh());
    const cardContent = (card as any).options.content;
    const quota = cardContent.children.find((child: any) => child.options?.title?.includes("Quota:"));
    assert.ok(quota, "Quota collapsible should be present");
    assert.match(quota.options.titleRight, /\[↗\]/);
    assert.equal(typeof quota.options.onTitleRightClick, "function");
    const providerList = quota.options.children[0];
    const firstProvider = providerList.children[0];
    assert.match(firstProvider.options.title, /ac06/);
    quota.expanded = true;
    firstProvider.expanded = true;

    card.render(120);
    const fallback = providerList.render(120).join("\n");
    assert.match(fallback, /100%/);
    assert.doesNotMatch(fallback, /left|used|reset/i);

    await refreshed;
    assert.equal(getCachedAccountQuotas()[0]?.entries[0]?.pctLeft, 42);
    card.render(120);
    const live = providerList.render(120).join("\n");
    assert.match(live, /42%/);
    assert.match(live, /73%/);
    assert.ok(live.indexOf("5h:") < live.indexOf("Sem:"), "quota windows should retain their order");
    assert.match(live, /▰/);
    assert.doesNotMatch(live, /left|used|reset/i);
    assert.equal(quota.expanded, true);
    assert.equal(firstProvider.expanded, true);
    assert.deepEqual(quota.handleMouse({ type: "click", button: "left", x: 5, y: 1 }), { handled: true });
    assert.equal(firstProvider.expanded, false);
    assert.deepEqual(quota.handleMouse({ type: "click", button: "left", x: 5, y: 1 }), { handled: true });
    assert.equal(firstProvider.expanded, true);

    quota.expanded = false;
    assert.match(card.render(120).join("\n"), /ac06-42%-73%/);

    providerList.update([
      {
        prefix: "ac06",
        family: "Claude",
        entries: [
          { label: "5h", pctLeft: 98, pctUsed: 2, resetStr: "" },
          { label: "Sem", pctLeft: 74, pctUsed: 26, resetStr: "" },
          { label: "Monthly", pctLeft: 64, pctUsed: 36, resetStr: "" },
        ],
        collapsedSummary: "ac06-98%-74%-64%",
      },
    ]);
    firstProvider.expanded = false;
    const collapsedRestante = providerList.render(120).filter((l: string) => l.includes("Restante")).join("\n");
    assert.match(collapsedRestante, /Restante/);
    assert.match(collapsedRestante, /98%\/74%\/64%/);
    assert.doesNotMatch(collapsedRestante, /sem/i);

    providerList.update([
      {
        prefix: "ac06",
        family: "Claude",
        entries: [
          { label: "5h", pctLeft: 98, pctUsed: 2, resetStr: "" },
          { label: "Sem", pctLeft: 74, pctUsed: 26, resetStr: "" },
        ],
        collapsedSummary: "ac06-98%-74%",
      },
    ]);
    const collapsedWithoutMonthly = providerList.render(120).filter((l: string) => l.includes("Restante")).join("\n");
    assert.match(collapsedWithoutMonthly, /Restante/);
    assert.match(collapsedWithoutMonthly, /98%\/74%/);
    assert.doesNotMatch(collapsedWithoutMonthly, /sem/i);

    providerList.update([
      {
        prefix: "ac07",
        family: "Gemini",
        entries: [
          { label: "5h", pctLeft: 1, pctUsed: 99, resetStr: "" },
          { label: "Sem", pctLeft: 2, pctUsed: 98, resetStr: "" },
          { label: "5h", pctLeft: 3, pctUsed: 97, resetStr: "" },
          { label: "Sem", pctLeft: 4, pctUsed: 96, resetStr: "" },
        ],
        collapsedSummary: "ac07-1%-2%-3%-4%",
      },
    ]);
    providerList.children[0].expanded = false;
    const collapsedFourEntries = providerList.render(120).filter((l: string) => l.includes("Restante")).join("\n");
    assert.match(collapsedFourEntries, /Restante/);
    assert.match(collapsedFourEntries, /1%\/2%\/3%\/4%/);
    assert.doesNotMatch(collapsedFourEntries, /sem/i);

    providerList.update([
      {
        prefix: "ac08",
        family: "Empty",
        entries: [],
        collapsedSummary: "ac08-100%",
      },
    ]);
    providerList.children[0].expanded = false;
    const collapsedEmptyEntries = providerList.render(120).filter((l: string) => l.includes("Restante")).join("\n");
    assert.match(collapsedEmptyEntries, /Restante/);
    assert.match(collapsedEmptyEntries, /100%/);
  } finally {
    clearCachedQuotasForTesting();
    globalThis.fetch = originalFetch;
    fs.existsSync = originalExistsSync;
    os.homedir = originalHomedir;
    syncBuiltinESMExports();
  }
});

test("dc-taxi-provider: formatters and fleet summary helper", () => {
  // Summary text format
  assert.equal(formatFleetSummaryText(5, 0), "0 ocupados · 5 libres");
  assert.equal(formatFleetSummaryText(1, 1), "1 ocupado · 1 libre");
  assert.equal(formatFleetSummaryText(4, 2, 1), "2 ocupados · 4 libres · 1 recargando");
  assert.equal(formatFleetSummaryText(3, 1, 1, 2), "1 ocupado · 3 libres · 1 recargando · 2 taller");

  // Elapsed duration format
  assert.equal(formatElapsedDuration(0), "0s");
  const now = Date.now();
  assert.equal(formatElapsedDuration(now - 15000), "15s");
  assert.ok(formatElapsedDuration(now - 130000).includes("2m"));
  assert.ok(formatElapsedDuration(now - 3700000).includes("1h"));

  // Passenger role format
  assert.equal(formatPassengerRole({ type: "orchestrator", sessionId: "s1", pid: 1234, startedAt: now, heartbeatAt: now }), "orquestador");
  assert.equal(formatPassengerRole({ type: "subagent", agentName: "dc-researcher", sessionId: "s2", pid: 1235, startedAt: now, heartbeatAt: now }), "dc-researcher");
  assert.equal(formatPassengerRole({ type: "ephemeral_subagent", sessionId: "s3", pid: 1236, startedAt: now, heartbeatAt: now }), "efímero");

  // Fleet data safe retrieval
  const fleetInfo = getSidebarTaxiFleet();
  assert.equal(typeof fleetInfo.total, "number");
  assert.equal(typeof fleetInfo.libres, "number");
  assert.equal(typeof fleetInfo.ocupados, "number");
  assert.ok(Array.isArray(fleetInfo.units));
  assert.ok(typeof fleetInfo.summaryText === "string");
});

test("dc-taxi-provider: in-memory cache with 5s TTL, forceReload, and cache clear", () => {
  assert.equal(CACHE_TTL_MS, 5000);

  clearSidebarTaxiFleetCache();

  // Primera invocación puebla la caché
  const ref1 = getSidebarTaxiFleet();
  assert.ok(ref1);

  // Segunda invocación inmediata reutiliza la misma referencia en memoria (sin I/O adicional)
  const ref2 = getSidebarTaxiFleet();
  assert.equal(ref2, ref1, "Llamadas sucesivas dentro del TTL deben devolver la misma referencia");

  // forceReload = true debe invalidar y refrescar la caché devolviendo una nueva referencia
  const ref3 = getSidebarTaxiFleet(true);
  assert.notEqual(ref3, ref1, "forceReload = true debe generar una nueva instancia");

  // Llamada subsiguiente reutiliza la nueva instancia
  const ref4 = getSidebarTaxiFleet();
  assert.equal(ref4, ref3, "Llamadas tras forceReload deben devolver la nueva referencia cacheada");

  // clearSidebarTaxiFleetCache() invalida la caché
  clearSidebarTaxiFleetCache();
  const ref5 = getSidebarTaxiFleet();
  assert.notEqual(ref5, ref3, "clearSidebarTaxiFleetCache() debe invalidar la referencia en caché");

  // Expiración por TTL (> 5000ms)
  const originalDateNow = Date.now;
  try {
    let mockTime = 1000000;
    Date.now = () => mockTime;

    clearSidebarTaxiFleetCache();
    const timeRef1 = getSidebarTaxiFleet();

    // 4.99 segundos después: dentro del TTL
    mockTime += 4990;
    const timeRef2 = getSidebarTaxiFleet();
    assert.equal(timeRef2, timeRef1, "Dentro de los 5 segundos debe reutilizar la caché");

    // 5.01 segundos después del primer fetch (total > 5000ms): expira TTL
    mockTime += 20;
    const timeRef3 = getSidebarTaxiFleet();
    assert.notEqual(timeRef3, timeRef1, "Al superar CACHE_TTL_MS debe refrescar la caché");
  } finally {
    Date.now = originalDateNow;
    clearSidebarTaxiFleetCache();
  }
});

test("Status sidebar: Taxis collapsible renders right after Quota with expandable units and fleet launcher", () => {
  const card = createStatusCard(() => {});
  const cardContent = (card as any).options.content;
  const children = cardContent.children;

  // Verify order: Quota -> separator -> Taxis -> separator -> Profile
  const quotaIdx = children.findIndex((c: any) => c.options?.title?.includes("Quota:"));
  const taxisIdx = children.findIndex((c: any) => c.options?.title?.includes("Taxis:"));
  const profileIdx = children.findIndex((c: any) => c.options?.title?.includes("Profile:"));

  assert.ok(quotaIdx >= 0, "Quota collapsible must exist");
  assert.ok(taxisIdx >= 0, "Taxis collapsible must exist");
  assert.ok(profileIdx >= 0, "Profile collapsible must exist");
  assert.equal(taxisIdx, quotaIdx + 2, "Taxis must be positioned immediately after Quota (separated by a divider)");
  assert.equal(profileIdx, taxisIdx + 2, "Profile must be positioned after Taxis (separated by a divider)");

  const taxisCollapsible = children[taxisIdx];
  assert.match(taxisCollapsible.options.title, /Taxis:/);
  assert.match(taxisCollapsible.options.titleRight, /\[↗\]/);
  assert.equal(typeof taxisCollapsible.options.onTitleRightClick, "function");

  // Render collapsed: should show summary info
  const collapsedLines = card.render(80);
  assert.ok(collapsedLines.some((l: string) => l.includes("Taxis:") || l.includes("libres") || l.includes("ocupado")));

  // Render expanded: should show units list and manager link
  taxisCollapsible.expanded = true;
  const expandedLines = card.render(80);
  assert.ok(expandedLines.some((l: string) => l.includes("Gestor /dc-taxis") || l.includes("Alt+Shift+T")));
  assert.ok(expandedLines.some((l: string) => l.includes("ac01") || l.includes("disponible") || l.includes("libre") || l.includes("ocupado")));
});

test("TaxiUnitList: pestañas Activas, Taller y VIP filtran correctamente las unidades", () => {
  let renders = 0;
  const list = new TaxiUnitList(() => {
    renders++;
  });

  const mockUnits = [
    { account: "ac01", status: "libre" as const, tier: "standard" as const, passenger: null },
    {
      account: "ac02",
      status: "ocupado" as const,
      tier: "standard" as const,
      passenger: {
        type: "subagent" as const,
        sessionId: "s1",
        pid: process.pid,
        startedAt: Date.now(),
        heartbeatAt: Date.now(),
      },
    },
    { account: "ac03", status: "en_taller" as const, tier: "standard" as const, passenger: null, workshopReason: "Permiso Denegado" },
    { account: "ac04", status: "recargando" as const, tier: "standard" as const, passenger: null },
    { account: "cc1", status: "libre" as const, tier: "vip" as const, passenger: null },
    { account: "uc01", status: "libre" as const, tier: "vip" as const, passenger: null },
  ];

  list.update(mockUnits);

  const tabsComp = (list as any).tabsComponent;
  let renderedTabs = tabsComp.options.tabs;
  assert.equal(renderedTabs.length, 3);
  // Al estar "active" seleccionada por defecto:
  assert.ok(renderedTabs[0].label.includes("Activas (2)"), "Activa seleccionada debe tener texto completo");
  assert.equal(renderedTabs[1].label, "🛠️ 2", "Taller no seleccionada debe ser compacta: icono y conteo");
  assert.equal(renderedTabs[2].label, "👑 2", "VIP no seleccionada debe ser compacta: icono y conteo");

  // 1. Por defecto: pestaña "active" (deben mostrarse solo ac01 y ac02)
  assert.equal(list.children.length, 2);
  assert.ok(list.children.some((c) => c.options.title.includes("ac01")));
  assert.ok(list.children.some((c) => c.options.title.includes("ac02")));
  assert.ok(!list.children.some((c) => c.options.title.includes("ac03")), "No debe mostrar taller en activas");
  assert.ok(!list.children.some((c) => c.options.title.includes("cc1")), "No debe mostrar vip en activas");

  // 2. Cambiar a pestaña "workshop" (deben mostrarse solo ac03 y ac04 y expandir su texto)
  tabsComp.options.onSelect("workshop");
  renderedTabs = tabsComp.options.tabs;
  assert.equal(renderedTabs[0].label, "🚕 2", "Activa no seleccionada pasa a compacta");
  assert.ok(renderedTabs[1].label.includes("Taller (2)"), "Taller seleccionada pasa a completa");
  assert.equal(renderedTabs[2].label, "👑 2", "VIP sigue compacta");

  assert.equal(list.children.length, 2);
  assert.ok(list.children.some((c) => c.options.title.includes("ac03")));
  assert.ok(list.children.some((c) => c.options.title.includes("ac04")));
  assert.ok(!list.children.some((c) => c.options.title.includes("ac01")));

  // 3. Cambiar a pestaña "vip" (deben mostrarse cc1 y uc01 y expandir VIP)
  tabsComp.options.onSelect("vip");
  renderedTabs = tabsComp.options.tabs;
  assert.equal(renderedTabs[0].label, "🚕 2");
  assert.equal(renderedTabs[1].label, "🛠️ 2");
  assert.ok(renderedTabs[2].label.includes("VIP (2)"));

  assert.equal(list.children.length, 2);
  assert.ok(list.children.some((c) => c.options.title.includes("cc1")));
  assert.ok(list.children.some((c) => c.options.title.includes("uc01")));
  assert.ok(!list.children.some((c) => c.options.title.includes("ac01")));
  assert.ok(!list.children.some((c) => c.options.title.includes("ac03")));
});

function stripAnsi(text: string): string {
  return text.replace(/\x1b\[[0-9;]*m/g, "");
}

test("DcSuperAgentsSidebarCard: renderiza sub-tabs [#86], [#99], dinámicos y [⚙ CONFIG] y permite cambiar entre vistas", () => {
  const registry = new DcSuperAgentRegistry({ withDefaults: true });
  createSuperAgent({
    agentNumber: 42,
    name: "Docs Auditor",
    role: "docs_auditor",
    description: "Revisa consistencia de documentación",
    eventTriggers: ["pull_request", "chat"],
    icon: "📚",
    registry,
  });

  let renderRequests = 0;
  const card = createSuperAgentsSidebarCard(() => {
    renderRequests++;
  }, registry);

  // 1. Sub-tabs construidas dinámicamente desde el registry
  const subTabs = card.getSubTabs();
  assert.deepEqual(
    subTabs.map((t) => t.label),
    ["[#42]", "[#86]", "[#99]", "[⚙ CONFIG]"],
  );
  assert.equal(card.getActiveSubTab(), "agent:86");

  // 2. Render por defecto: barra de sub-tabs + vista en vivo de #86 + lista federada Gateway Ingress
  const defaultLines = card.render(64).map(stripAnsi);
  const defaultRendered = defaultLines.join("\n");
  assert.match(defaultLines[3] ?? "", /\[#42\]/);
  assert.match(defaultLines[3] ?? "", /\[#86\]/);
  assert.match(defaultLines[3] ?? "", /\[#99\]/);
  assert.match(defaultLines[3] ?? "", /\[⚙ CONFIG\]/);
  assert.match(defaultRendered, /Misión #86:/);
  assert.match(defaultRendered, /Gateway Ingress:/);
  assert.match(defaultRendered, /Agente #86/);
  assert.match(defaultRendered, /Agente #99/);
  assert.match(defaultRendered, /#42 Docs Auditor/);

  // 3. Clic de ratón en la sub-tab [#99] sobre la fila de pestañas (y = 3)
  const tabRow = defaultLines[3]!;
  const col99 = tabRow.indexOf("[#99]") + 2;
  const click99 = card.handleMouse({ type: "click", button: "left", x: col99, y: 3 } as any);
  assert.equal(click99?.handled, true);
  assert.equal(card.getActiveSubTab(), "agent:99");
  assert.ok(renderRequests >= 1);

  const rendered99 = stripAnsi(card.render(64).join("\n"));
  assert.match(rendered99, /Inspección #99:/);
  assert.match(rendered99, /pr_inspector/);
  assert.doesNotMatch(rendered99, /Misión #86:/);

  // 4. Clic de ratón en la sub-tab [⚙ CONFIG]
  const lines99 = card.render(64).map(stripAnsi);
  const colConfig = lines99[3]!.indexOf("[⚙ CONFIG]") + 3;
  const clickConfig = card.handleMouse({ type: "click", button: "left", x: colConfig, y: 3 } as any);
  assert.equal(clickConfig?.handled, true);
  assert.equal(card.getActiveSubTab(), "config");

  const renderedConfig = stripAnsi(card.render(64).join("\n"));
  assert.match(renderedConfig, /Salud de Binarios/);
  assert.match(renderedConfig, /GitHub CLI \(gh\):/);
  assert.match(renderedConfig, /Daemon Hub:/);
  assert.match(renderedConfig, /Gateway Ingress:/);
  assert.match(renderedConfig, /Receptor Local:/);
  assert.match(renderedConfig, /\[\/dc-control ↗\]/);
  assert.match(renderedConfig, /\[Iniciar\]|\[Detener\]/);
  assert.doesNotMatch(renderedConfig, /Misión #86:/);
  assert.doesNotMatch(renderedConfig, /Inspección #99:/);

  // 5. Cambio programático y por teclado hacia agente dinámico #42 y fallback si se desregistra
  assert.equal(card.setActiveSubTab("#42"), true);
  assert.equal(card.getActiveSubTab(), "agent:42");
  const rendered42 = stripAnsi(card.render(64).join("\n"));
  assert.match(rendered42, /#42 Docs Auditor/);
  assert.match(rendered42, /Misión #42:/);
  assert.match(rendered42, /Revisa consistencia de documentación/);

  assert.equal(card.setActiveSubTab("agent:999"), false);
  assert.equal(card.getActiveSubTab(), "agent:42");

  // Navegación por teclado: Tab avanza a #86, 'c' salta a config
  card.handleInput("\t");
  assert.equal(card.getActiveSubTab(), "agent:86");
  card.handleInput("c");
  assert.equal(card.getActiveSubTab(), "config");

  // Al desregistrar #42 estando activo, hace fallback al agente #86
  assert.equal(card.setActiveSubTab("agent:42"), true);
  registry.unregisterAgent(42);
  assert.equal(card.getActiveSubTab(), "agent:86");

  card.dispose();
});

test("DcSuperAgentsSidebarCard and DcSidebarPagedBody remove all 6 global listeners on dispose and tab switches", () => {
  const supervisorEvents = [
    "session:discovered",
    "session:state_changed",
    "session:hung",
    "session:terminated",
  ] as const;
  const registryEvents = ["agent_registered", "agent_unregistered"] as const;

  const customRegistry = new DcSuperAgentRegistry({ withDefaults: true });
  const baseBusCounts = Object.fromEntries(
    supervisorEvents.map((ev) => [ev, dcSupervisorBus.listenerCount(ev)]),
  );
  const baseCustomRegCounts = Object.fromEntries(
    registryEvents.map((ev) => [ev, customRegistry.listenerCount(ev)]),
  );

  // Repeatedly instantiate & dispose DcSuperAgentsSidebarCard (idempotent dispose)
  for (let i = 0; i < 4; i++) {
    const card = createSuperAgentsSidebarCard(() => {}, customRegistry);
    for (const ev of supervisorEvents) {
      assert.equal(dcSupervisorBus.listenerCount(ev), baseBusCounts[ev]! + 1);
    }
    for (const ev of registryEvents) {
      assert.equal(customRegistry.listenerCount(ev), baseCustomRegCounts[ev]! + 1);
    }

    card.dispose();
    card.dispose(); // idempotent

    for (const ev of supervisorEvents) {
      assert.equal(dcSupervisorBus.listenerCount(ev), baseBusCounts[ev]!);
    }
    for (const ev of registryEvents) {
      assert.equal(customRegistry.listenerCount(ev), baseCustomRegCounts[ev]!);
    }
  }

  // Repeatedly switch into and out of tab CTRL via DcSidebarPagedBody
  const baseGlobalRegCounts = Object.fromEntries(
    registryEvents.map((ev) => [ev, dcSuperAgentRegistry.listenerCount(ev)]),
  );
  const mockTui = { requestRender() {}, terminal: { columns: 160, rows: 40 } };
  const body = new DcSidebarPagedBody(mockTui);
  try {
    body.setTab("main");
    for (let i = 0; i < 4; i++) {
      body.setTab("ctrl");
      for (const ev of supervisorEvents) {
        assert.equal(dcSupervisorBus.listenerCount(ev), baseBusCounts[ev]! + 1);
      }
      for (const ev of registryEvents) {
        assert.equal(dcSuperAgentRegistry.listenerCount(ev), baseGlobalRegCounts[ev]! + 1);
      }

      body.setTab("main");
      for (const ev of supervisorEvents) {
        assert.equal(dcSupervisorBus.listenerCount(ev), baseBusCounts[ev]!);
      }
      for (const ev of registryEvents) {
        assert.equal(dcSuperAgentRegistry.listenerCount(ev), baseGlobalRegCounts[ev]!);
      }
    }

    // Leave CTRL active and dispose body directly
    body.setTab("ctrl");
    assert.equal(dcSupervisorBus.listenerCount("session:discovered"), baseBusCounts["session:discovered"]! + 1);
  } finally {
    body.dispose();
    body.dispose(); // idempotent
  }

  for (const ev of supervisorEvents) {
    assert.equal(dcSupervisorBus.listenerCount(ev), baseBusCounts[ev]!);
  }
  for (const ev of registryEvents) {
    assert.equal(dcSuperAgentRegistry.listenerCount(ev), baseGlobalRegCounts[ev]!);
  }
});

test("createMemoryVaultCard exposes idempotent dispose() and closes SentinelDatabase on unmount", () => {
  let closeCalls = 0;
  const mockSentinelDb = {
    getStats: () => ({
      framesCount: 2,
      notesCount: 3,
      proceduresCount: 1,
      relationsCount: 0,
      activeProjects: ["dc-pi"],
      dbPath: ":memory:",
    }),
    listNotes: () => [],
    close: () => {
      closeCalls++;
    },
  };

  const memCard = createMemoryVaultCard(() => {}, { sentinelDb: mockSentinelDb });
  assert.equal(typeof memCard.dispose, "function");
  assert.equal(closeCalls, 0);

  // Wrap in DcPadding just like DcSidebarPagedBody does for tab MEM
  const padded = new DcPadding(memCard, 0, 0, 1);
  const lines = padded.render(60);
  assert.ok(lines.length > 0);
  assert.equal(closeCalls, 0);

  // Disposing container disposes child card and closes SentinelDatabase once
  padded.dispose();
  assert.equal(closeCalls, 1);

  // Subsequent dispose calls are strictly idempotent
  memCard.dispose();
  padded.dispose();
  assert.equal(closeCalls, 1);
});

test("DcSuperAgentsSidebarCard: el clic en Iniciar Gateway captura errores sin unhandled rejection", async () => {
  const card = createSuperAgentsSidebarCard(() => {});
  card.setActiveSubTab("config");
  const lines = card.render(64).map(stripAnsi);
  const startRowIdx = lines.findIndex((l) => l.includes("[Iniciar]"));
  assert.ok(startRowIdx >= 0, "Debe existir la fila [Iniciar]");

  const clickResult = card.handleMouse({
    type: "click",
    button: "left",
    x: lines[startRowIdx]!.indexOf("[Iniciar]") + 2,
    y: startRowIdx,
  } as any);

  assert.equal(clickResult?.handled, true);
  // Esperar a que la promesa asíncrona de start() se resuelva en el catch
  await new Promise((r) => setTimeout(r, 60));
  card.dispose();
});


