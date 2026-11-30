import type { Component, TuiMouseEvent, TuiMouseEventResult } from "@earendil-works/pi-tui";
import * as os from "node:os";
import * as path from "node:path";
import { DcSidebarCard } from "../../../ui/dc-sidebar-card.ts";
import { DcVStack } from "../../../ui/dc-vstack.ts";
import { DcText } from "../../../ui/dc-text.ts";
import { DcCollapsible } from "../../../ui/dc-collapsible.ts";
import { renderProgressBar } from "../../../ui/dc-progress-bar.ts";
import { DcJustifiedRow } from "../views/dc-sidebar-body.ts";
import { getProjectInfo } from "../providers/dc-project-provider.ts";
import { getProjectObservations, isProjectEnrolled, resolveEngramProjectName } from "../../dc-engram/dc-engram-db.ts";
import { getCachedAccountQuotas } from "../providers/dc-quota-provider.ts";
import { readProfilesInfo, switchActiveProfile } from "../providers/dc-profile-provider.ts";
import { getMcpServersInfo } from "../providers/dc-mcp-provider.ts";
import { executeSlashCommand } from "../../../core/dc-command-executor.ts";
import { openChangesViewer } from "../../dc-changes/dc-changes.ts";
import { openGitGraphViewer } from "../../dc-git-graph/index.ts";
import { openPreviewDirectionMenu } from "../../dc-preview/index.ts";
import { openQuotaViewer } from "../../dc-quota/dc-quota.ts";
import { DcTabs } from "../../../ui/dc-tabs.ts";
import { openTaxisViewer } from "../../dc-agents/dc-agents.ts";
import { openEngramExplorer, openEngramEnrollModal, openProjectDashboard } from "../../dc-engram/dc-engram.ts";
import { openSentinelViewer } from "../../dc-sentinel/views/dc-sentinel-modal.ts";
import { SentinelDatabase } from "../../dc-sentinel/core/dc-sentinel-db.ts";
import type { SentinelStats, SentinelNote } from "../../dc-sentinel/core/dc-sentinel-types.ts";
import {
  getSidebarTaxiFleet,
  formatFleetSummaryText,
  formatElapsedDuration,
  formatPassengerRole,
} from "../providers/dc-taxi-provider.ts";
import type { DcTaxiUnit } from "../../dc-agents/core/dc-ephemeral-types.ts";
import { isVipAccount } from "../../dc-agents/core/dc-taxi-accounts.ts";
import { dcNotifier } from "../../../integrations/dc-notify/dc-notifier.ts";
import { getSidebarContext } from "../dc-sidebar.ts";

const dim = (s: string) => `\x1b[2m${s}\x1b[22m`;
const bloodBrightAnsi = "\x1b[38;2;255;51;51m";
const bloodBright = (s: string) => `${bloodBrightAnsi}${s}\x1b[0m`;
const bloodSoft = (s: string) => `\x1b[38;2;255;128;128m${s}\x1b[0m`;
const bloodWhite = (s: string) => `\x1b[38;2;255;204;204m${s}\x1b[0m`;

export const STATUS_DB_CACHE_TTL_MS = 3000;
const MAX_SNAPSHOT_CACHE_ENTRIES = 16;

interface CachedEngramSnapshot {
  observations: ReturnType<typeof getProjectObservations>;
  enrolled: boolean;
  cachedAt: number;
}

interface CachedSentinelSnapshot {
  stats: SentinelStats;
  recentNotes: SentinelNote[];
  cachedAt: number;
}

const engramSnapshotCache = new Map<string, CachedEngramSnapshot>();
const sentinelSnapshotCache = new Map<string, CachedSentinelSnapshot>();

function setBoundedSnapshot<V>(map: Map<string, V>, key: string, value: V): void {
  if (!map.has(key) && map.size >= MAX_SNAPSHOT_CACHE_ENTRIES) {
    const oldestKey = map.keys().next().value;
    if (oldestKey !== undefined) {
      map.delete(oldestKey);
    }
  }
  map.set(key, value);
}

function getCachedEngramSnapshot(projectName: string): CachedEngramSnapshot {
  const now = Date.now();
  const cached = engramSnapshotCache.get(projectName);
  if (cached && now - cached.cachedAt < STATUS_DB_CACHE_TTL_MS) {
    return cached;
  }
  const snapshot: CachedEngramSnapshot = {
    observations: getProjectObservations(5, projectName),
    enrolled: isProjectEnrolled(projectName),
    cachedAt: now,
  };
  setBoundedSnapshot(engramSnapshotCache, projectName, snapshot);
  return snapshot;
}

function getCachedSentinelSnapshot(projName: string, projCwd?: string): CachedSentinelSnapshot {
  const cacheKey = `${projName}\0${projCwd ?? ""}`;
  const now = Date.now();
  const cached = sentinelSnapshotCache.get(cacheKey);
  if (cached && now - cached.cachedAt < STATUS_DB_CACHE_TTL_MS) {
    return cached;
  }

  let db: SentinelDatabase | null = null;
  let stats: SentinelStats = {
    framesCount: 0,
    notesCount: 0,
    proceduresCount: 0,
    relationsCount: 0,
    activeProjects: [],
    dbPath: "",
  };
  let recentNotes: SentinelNote[] = [];

  try {
    db = new SentinelDatabase(projName, projCwd);
    stats = db.getStats(projName);
    recentNotes = db.listNotes({ project: projName, limit: 3 });
  } catch {
    /* fallback limpio */
  } finally {
    db?.close();
  }

  const snapshot: CachedSentinelSnapshot = { stats, recentNotes, cachedAt: now };
  setBoundedSnapshot(sentinelSnapshotCache, cacheKey, snapshot);
  return snapshot;
}

export function clearStatusCardSnapshotsForTesting(): void {
  engramSnapshotCache.clear();
  sentinelSnapshotCache.clear();
}

export function formatTokens(count: number): string {
  if (count < 1000) return count.toString();
  if (count < 10000) return `${(count / 1000).toFixed(1)}k`;
  if (count < 1000000) return `${Math.round(count / 1000)}k`;
  if (count < 10000000) return `${(count / 1000000).toFixed(1)}M`;
  return `${Math.round(count / 1000000)}M`;
}

export function createTaxiUnitRows(unit: DcTaxiUnit): DcJustifiedRow[] {
  if (unit.status === "ocupado" && unit.passenger) {
    const p = unit.passenger;
    const role = formatPassengerRole(p);
    const rawTask = p.taskLabel || "tarea en ejecución";
    const taskShort = rawTask.length > 20 ? rawTask.slice(0, 19) + "…" : rawTask;
    const modelRaw = p.model || "gemini-3.8-flash";
    const modelClean = modelRaw.split("/").pop() || modelRaw;
    const elapsed = formatElapsedDuration(p.startedAt);
    const plateRaw = p.plate || `DC-${p.pid}`;
    // Permitir hasta 22 caracteres (10 caracteres más de margen) sin corchetes
    const plate = plateRaw.length > 22 ? `${plateRaw.slice(0, 20)}..` : plateRaw;

    const tokensNum = typeof p.tokens === "number"
      ? p.tokens
      : (typeof p.tokens === "object" && p.tokens !== null ? p.tokens.total : undefined);
    const costNum = typeof p.cost === "number"
      ? p.cost
      : (typeof p.costEstimated === "number" ? p.costEstimated : undefined);

    let taximeterText: string;
    if (tokensNum !== undefined && tokensNum !== null && costNum !== undefined && costNum !== null) {
      taximeterText = `${elapsed} - ${formatTokens(tokensNum)} - $${costNum.toFixed(2)}`;
    } else if (tokensNum !== undefined && tokensNum !== null) {
      taximeterText = `${elapsed} - ${formatTokens(tokensNum)}`;
    } else if (costNum !== undefined && costNum !== null) {
      taximeterText = `${elapsed} - $${costNum.toFixed(2)}`;
    } else {
      taximeterText = elapsed;
    }

    return [
      new DcJustifiedRow(`      ${bloodSoft("Pasajero:")}`, `${bloodWhite(role)} `),
      new DcJustifiedRow(`      ${bloodSoft("Circuito:")}`, `${bloodWhite(taskShort)} `),
      new DcJustifiedRow(`      ${bloodSoft("Conductor:")}`, `${bloodSoft(modelClean)} `),
      new DcJustifiedRow(`      ${bloodSoft("Placa:")}`, `${bloodWhite(plate)} `),
      new DcJustifiedRow(`      ${bloodSoft("Taxímetro:")}`, `${dim(taximeterText)} `),
      new DcJustifiedRow(
        `      ${dim("Telemetría en vivo")}`,
        `${bloodBright("[Alt+Shift+T ↗]")} `,
        () => {
          const currentCtx = getSidebarContext();
          if (currentCtx) void openTaxisViewer(currentCtx);
        }
      ),
    ];
  }

  if (unit.status === "en_taller") {
    const reason = unit.workshopReason || "Google Auth Error / Deshabilitada";
    return [
      new DcJustifiedRow(`      ${bloodSoft("Estado:")}`, `${bloodBright("🛠️ EN TALLER")} `),
      new DcJustifiedRow(`      ${bloodSoft("Motivo:")}`, `${bloodWhite(reason)} `),
      new DcJustifiedRow(
        `      ${dim("Gestor Taxis")}`,
        `${bloodBright("[Alt+Shift+T ↗]")} `,
        () => {
          const currentCtx = getSidebarContext();
          if (currentCtx) void openTaxisViewer(currentCtx);
        }
      ),
    ];
  }

  if (unit.status === "recargando") {
    return [
      new DcJustifiedRow(`      ${bloodSoft("Estado:")}`, `${bloodBright("cuota baja (<5%)")} `),
      new DcJustifiedRow(`      ${bloodSoft("Recarga:")}`, `${dim("esperando cuota >=60%")} `),
    ];
  }

  // Libre
  return [
    new DcJustifiedRow(`      ${bloodSoft("Estado:")}`, `${bloodWhite("disponible")} `),
    new DcJustifiedRow(`      ${bloodSoft("Asignación:")}`, `${dim("sin pasajero activo")} `),
  ];
}

// --- Clases Reutilizables de Quota y Taxis para StatusCard y Pestaña FLEET ---

const bold = (s: string) => `\x1b[1m${s}\x1b[22m`;
const grayLight = (s: string) => `\x1b[38;2;150;150;150m${s}\x1b[0m`;
type QuotaAccount = ReturnType<typeof getCachedAccountQuotas>[number];

function createQuotaRowsHelper(initial: QuotaAccount, collapsed: boolean) {
  let account = initial;
  return {
    setAccount(next: QuotaAccount) {
      account = next;
    },
    render(width: number) {
      if (collapsed) {
        const available = account.entries
          .filter((entry) => typeof entry?.pctLeft === "number")
          .map((entry) => `${entry.pctLeft}%`);
        const summaryText = available.length > 0 ? available.join("/") : "100%";
        const collapsedRestante = `${bloodBright("▰▰▱▱▱▱▱▱")} ${bloodWhite(summaryText)} `;
        return new DcVStack([
          new DcJustifiedRow(`      ${bloodSoft("Restante")}`, collapsedRestante),
        ]).render(width);
      }

      return new DcVStack(account.entries.map((entry) => {
        const isFallback = entry.pctLeft === 100 && entry.pctUsed === 0 && !entry.resetStr;
        const barColor = isFallback ? "\x1b[38;2;100;100;100m" : bloodBrightAnsi;
        const bar = renderProgressBar(entry.pctLeft, 8, "▰", "▱", barColor);
        const valueStr = `${entry.pctLeft}%`;
        return new DcJustifiedRow(
          `      ${bloodSoft(entry.label + ":")}`,
          `${bar} ${bloodWhite(valueStr)} `
        );
      })).render(width);
    },
    invalidate() {},
  };
}

class QuotaProviderList implements Component {
  public children: DcCollapsible[] = [];
  private stack = new DcVStack([]);
  private reqRender: () => void;
  private providers = new Map<string, {
    collapsible: DcCollapsible;
    rows: ReturnType<typeof createQuotaRowsHelper>;
    summary: ReturnType<typeof createQuotaRowsHelper>;
  }>();

  constructor(reqRender: () => void) {
    this.reqRender = reqRender;
  }

  update(accounts: QuotaAccount[]) {
    this.children = accounts.map((account, idx) => {
      let provider = this.providers.get(account.prefix);
      if (!provider) {
        const rows = createQuotaRowsHelper(account, false);
        const summary = createQuotaRowsHelper(account, true);
        provider = {
          rows,
          summary,
          collapsible: new DcCollapsible({
            title: `   🎚️ ${bloodWhite(bold(account.prefix))} ${bloodSoft("(" + account.family + ")")}`,
            titleRight: "5h / semanal",
            expanded: idx === 0,
            children: [rows],
            collapsedChildren: [summary],
            requestRender: this.reqRender,
          }),
        };
        this.providers.set(account.prefix, provider);
      }
      provider.rows.setAccount(account);
      provider.summary.setAccount(account);
      provider.collapsible.options.title = `   🎚️ ${bloodWhite(bold(account.prefix))} ${bloodSoft("(" + account.family + ")")}`;
      return provider.collapsible;
    });
    this.stack.children = this.children;
  }

  render(width: number) {
    return this.stack.render(width);
  }

  handleMouse(event: TuiMouseEvent): TuiMouseEventResult | undefined {
    return this.stack.handleMouse(event);
  }

  invalidate() {
    this.stack.invalidate();
  }
}

export class TaxiUnitList implements Component {
  public children: DcCollapsible[] = [];
  private stack = new DcVStack([]);
  private activeTab: "active" | "workshop" | "vip" = "active";
  private allUnits: DcTaxiUnit[] = [];
  private tabsComponent: DcTabs;
  private reqRender: () => void;
  private unitsMap = new Map<string, {
    collapsible: DcCollapsible;
    rowsStack: DcVStack;
  }>();

  constructor(reqRender: () => void) {
    this.reqRender = reqRender;
    this.tabsComponent = new DcTabs({
      tabs: [
        { id: "active", label: "Activas" },
        { id: "workshop", label: "Taller" },
        { id: "vip", label: "VIP" },
      ],
      activeId: "active",
      paddingX: 0,
      separator: "│",
      onSelect: (id) => {
        this.activeTab = id as "active" | "workshop" | "vip";
        this.rebuildDisplayList();
        this.reqRender();
      },
    });
  }

  update(units: DcTaxiUnit[]) {
    this.allUnits = units;
    this.rebuildTabs();
    this.rebuildDisplayList();
  }

  private rebuildTabs() {
    let activeCount = 0;
    let workshopCount = 0;
    let vipCount = 0;

    for (const u of this.allUnits) {
      const isVip = u.tier === "vip" || isVipAccount(u.account);
      if (isVip) {
        vipCount++;
      } else if (u.status === "en_taller" || u.status === "recargando") {
        workshopCount++;
      } else {
        activeCount++;
      }
    }

    // Pestaña seleccionada: texto completo con icono y conteo
    // Pestañas no seleccionadas: compactas con solo icono y conteo
    const activeLabel = this.activeTab === "active" ? `🚕 Activas (${activeCount})` : `🚕 ${activeCount}`;
    const workshopLabel = this.activeTab === "workshop" ? `🛠️ Taller (${workshopCount})` : `🛠️ ${workshopCount}`;
    const vipLabel = this.activeTab === "vip" ? `👑 VIP (${vipCount})` : `👑 ${vipCount}`;

    this.tabsComponent.options.tabs = [
      { id: "active", label: activeLabel },
      { id: "workshop", label: workshopLabel },
      { id: "vip", label: vipLabel },
    ];
  }

  private rebuildDisplayList() {
    this.rebuildTabs();
    const filtered = this.allUnits.filter((unit) => {
      const isVip = unit.tier === "vip" || isVipAccount(unit.account);
      if (this.activeTab === "vip") {
        return isVip;
      }
      if (this.activeTab === "workshop") {
        return !isVip && (unit.status === "en_taller" || unit.status === "recargando");
      }
      // "active": unidades estándar funcionales (libre u ocupado)
      return !isVip && unit.status !== "en_taller" && unit.status !== "recargando";
    });

    this.children = filtered.map((unit) => {
      let entry = this.unitsMap.get(unit.account);
      const rows = createTaxiUnitRows(unit);
      
      const isVip = unit.tier === "vip" || isVipAccount(unit.account);
      let titleBadge = isVip ? bloodBright("👑 VIP") : bloodSoft("○ libre");
      let titleExtra = isVip ? bloodBright("[VIP]") : dim("(libre)");
      if (unit.status === "ocupado") {
        const role = unit.passenger ? formatPassengerRole(unit.passenger) : "ocupado";
        titleBadge = isVip ? bloodBright("👑 VIP ●") : bloodBright("● ocupado");
        titleExtra = bloodSoft(`[${role}]`);
      } else if (unit.status === "recargando") {
        titleBadge = bloodBright("◐ recarga");
        titleExtra = dim("(<5%)");
      } else if (unit.status === "en_taller") {
        titleBadge = bloodBright("🛠️ EN TALLER");
        titleExtra = bloodBright("[avería]");
      }

      const titleText = `   🚕 ${bloodWhite(bold(unit.account))} ${titleExtra}`;

      if (!entry) {
        const rowsStack = new DcVStack(rows);
        const collapsible = new DcCollapsible({
          title: titleText,
          titleRight: titleBadge,
          expanded: unit.status === "ocupado",
          children: [rowsStack],
          requestRender: this.reqRender,
        });
        entry = { collapsible, rowsStack };
        this.unitsMap.set(unit.account, entry);
      } else {
        entry.rowsStack.children = rows;
        entry.collapsible.options.title = titleText;
        entry.collapsible.options.titleRight = titleBadge;
      }

      return entry.collapsible;
    });

    this.stack.children = [this.tabsComponent, ...this.children];
  }

  render(width: number) {
    return this.stack.render(width);
  }

  handleMouse(event: TuiMouseEvent): TuiMouseEventResult | undefined {
    return this.stack.handleMouse(event);
  }

  invalidate() {
    this.stack.invalidate();
  }
}

export function createStatusCard(reqRender: () => void): Component {
  const bold = (s: string) => `\x1b[1m${s}\x1b[22m`;
  const grayLight = (s: string) => `\x1b[38;2;150;150;150m${s}\x1b[0m`;

  // --- Bloque 1: Proyecto (Datos Reales de Git) ---
  const proj = getProjectInfo();
  const changesDisplay = proj.changesCount > 0 
    ? bloodBright(bold(proj.changesText)) 
    : dim("sin cambios");

  // Soporte RDD / Review Authority de Gentle-Pi
  const rddSnapshot = (globalThis as any)[Symbol.for("gentle-ai.review-sidebar.snapshot")];
  const rddRows = rddSnapshot ? [
    new DcJustifiedRow(
      ` 🌹 ${bloodBright(bold("RDD"))}`,
      `${bloodBright(rddSnapshot.state || "Active")} ${dim(rddSnapshot.scope ? `(${rddSnapshot.scope})` : "")} `
    )
  ] : [];

  const projectRows = [
    new DcJustifiedRow(
      ` 📁 ${bloodBright(bold("Project"))}`,
      () => {
        const p = getProjectInfo();
        return `${bloodWhite(p.displayCwd)} `;
      },
      () => {
        const ctx = getSidebarContext();
        if (ctx) {
          const p = getProjectInfo();
          void openPreviewDirectionMenu(ctx, "yazi", p.cwd);
        }
      },
    ),
    new DcJustifiedRow(
      ` 🗂️ ${bloodSoft("Branch")}`,
      () => {
        const p = getProjectInfo();
        return `${bloodWhite(`» ${p.branch}`)} `;
      },
      () => {
        const ctx = getSidebarContext();
        if (ctx) {
          const p = getProjectInfo();
          void openGitGraphViewer(ctx, p.cwd);
        }
      },
    ),
    ...rddRows,
    new DcJustifiedRow(
      ` 📂 ${bloodBright(bold("Changes"))}`, 
      () => {
        const p = getProjectInfo();
        const display = p.changesCount > 0 
          ? bloodBright(bold(p.changesText)) 
          : dim("sin cambios");
        return `${display} ${bloodBright("[↗]")} `;
      },
      () => {
        const ctx = getSidebarContext();
        if (ctx) {
          void openChangesViewer(ctx);
        }
      }
    )
  ];

  // --- Bloque 2: Engram (Desplegable interactivo con Local y Cloud) ---
  const currentProjectName = resolveEngramProjectName(undefined, proj.cwd);

  const createEngramRows = (projName: string) => {
    const snapshot = getCachedEngramSnapshot(projName);
    const engramObs = snapshot.observations;
    const latestId = engramObs[0]?.id ? `#${engramObs[0].id}` : "#0";

    const rows: DcJustifiedRow[] = [
      new DcJustifiedRow(`     ${bloodSoft("Health:")} ${bloodBright("ok")}`, `${dim("daemon activo")} `),
      new DcJustifiedRow(
        `     ${bloodSoft("Memoria:")}`,
        `${bloodWhite(`${engramObs.length} obs`)} ${dim("·")} ${bloodSoft(`${latestId} última`)} `,
        () => {
          const ctx = getSidebarContext();
          if (ctx) void openEngramExplorer(ctx, projName);
        }
      ),
    ];

    if (engramObs.length === 0) {
      rows.push(
        new DcJustifiedRow(
          `     ${dim("•")} ${dim("(sin memorias)")}`,
          `${dim("[abrir ↗]")} `,
          () => {
            const ctx = getSidebarContext();
            if (ctx) void openEngramExplorer(ctx, projName);
          }
        )
      );
    } else {
      for (const obs of engramObs.slice(0, 2)) {
        const tShort = obs.title.length > 18 ? obs.title.slice(0, 17) + "…" : obs.title;
        rows.push(
          new DcJustifiedRow(
            `     ${dim("•")} ${bloodWhite(tShort)}`,
            `${dim(`[${obs.type}]`)} `,
            () => {
              const ctx = getSidebarContext();
              if (ctx) void openEngramExplorer(ctx, projName);
            }
          )
        );
      }
    }

    rows.push(
      new DcJustifiedRow(
        `    ⚙️ ${dim("Gestor /dc-engram")}`,
        `${bloodBright("[Alt+Shift+G ↗]")} `,
        () => {
          const ctx = getSidebarContext();
          if (ctx) void openEngramExplorer(ctx, projName);
        }
      ),
      new DcJustifiedRow(
        `    💻 ${dim("TUI nativa")}`,
        `${bloodBright("[engram tui ↗]")} `,
        () => {
          const ctx = getSidebarContext();
          if (ctx) {
            const p = getProjectInfo();
            void openPreviewDirectionMenu(ctx, "engram", p.cwd);
          }
        }
      )
    );

    return { rows, count: engramObs.length, latestId, enrolled: snapshot.enrolled };
  };

  const initialEngramData = createEngramRows(currentProjectName);
  const isEnrolled = initialEngramData.enrolled;

  // 2.1 Sub-desplegable Local
  const localCollapsible = new DcCollapsible({
    title: `   🖧  ${bloodWhite(bold("Local"))}`,
    collapsedInfo: dim("(127.0.0.1:7437)"),
    titleRight: (expanded) => (expanded ? dim("[↗]") : bloodSoft(initialEngramData.count ? `${initialEngramData.count} obs` : "0 obs")),
    onTitleRightClick: () => {
      const ctx = getSidebarContext();
      if (ctx) void openEngramExplorer(ctx, resolveEngramProjectName(undefined, getProjectInfo().cwd));
    },
    expanded: true,
    children: initialEngramData.rows,
    requestRender: reqRender,
  });

  // 2.2 Sub-desplegable Cloud
  const cloudHost = process.env.ENGRAM_CLOUD_SERVER ? "engram.davidcoach.dev" : "sin config";
  const autoSync = process.env.ENGRAM_CLOUD_AUTOSYNC === "1" ? bloodBright("Activo (1)") : dim("off");

  const cloudCollapsible = new DcCollapsible({
    title: `   ☁  ${bloodWhite(bold("Cloud"))}`,
    collapsedInfo: dim(`(${cloudHost})`),
    titleRight: isEnrolled ? bloodSoft("on") : bloodBright("off"),
    expanded: false,
    children: [
      new DcJustifiedRow(`     ${bloodSoft("Autosync:")}`, `${autoSync} `),
      new DcJustifiedRow(
        `     ${bloodSoft("Enroll:")}`,
        isEnrolled ? `${bloodBright("on")} ` : `${bloodBright(bold("[⚡ Enrolar]"))} ${bloodBright("off")} `,
        () => {
          const ctx = getSidebarContext();
          const targetProj = resolveEngramProjectName(undefined, getProjectInfo().cwd);
          if (ctx) void openEngramEnrollModal(ctx, targetProj);
        }
      ),
      new DcJustifiedRow(
        `     ${bloodSoft("Target:")}`,
        `${bloodBright("[↗ sync]")} `,
        () => {
          const ctx = getSidebarContext();
          const targetProj = resolveEngramProjectName(undefined, getProjectInfo().cwd);
          if (ctx) void openEngramEnrollModal(ctx, targetProj);
        }
      ),
    ],
    requestRender: reqRender,
  });

  // Cabecera Principal de Engram Reactiva
  class LiveEngramCollapsible extends DcCollapsible {
    render(width: number) {
      const liveProject = resolveEngramProjectName(undefined, getProjectInfo().cwd);
      const freshData = createEngramRows(liveProject);
      const freshEnrolled = freshData.enrolled;

      (localCollapsible as any).childrenStack.children = freshData.rows;
      localCollapsible.options.titleRight = (expanded) =>
        expanded ? dim("[↗]") : bloodSoft(freshData.count ? `${freshData.count} obs` : "0 obs");

      const badge = freshEnrolled ? bloodSoft("🌐 ok") : dim("🌐 off");
      this.options.titleRight = (expanded) => (expanded ? dim("[↗]") : `${badge} ${dim("[↗]")}`);
      this.options.collapsedInfo = `${bloodWhite(bold(liveProject))} ${bloodBright(`✓ ${freshData.latestId}`)}`;

      return super.render(width);
    }
  }

  const engramRightBadge = isEnrolled ? bloodSoft("🌐 ok") : dim("🌐 off");
  const engramCollapsible = new LiveEngramCollapsible({
    title: `🧠 ${bloodBright(bold("Engram:"))}`,
    collapsedInfo: `${bloodWhite(bold(currentProjectName))} ${bloodBright(`✓ ${initialEngramData.latestId}`)}`,
    titleRight: (expanded) => (expanded ? dim("[↗]") : `${engramRightBadge} ${dim("[↗]")}`),
    onTitleRightClick: () => {
      const ctx = getSidebarContext();
      const targetProj = resolveEngramProjectName(undefined, getProjectInfo().cwd);
      if (ctx) void openEngramExplorer(ctx, targetProj);
    },
    expanded: true,
    children: [
      localCollapsible,
      cloudCollapsible,
    ],
    requestRender: reqRender,
  });

  // --- Bloque 2.5: Centinela Soberano v2.0 (Líneas de Metro, Smart Frames y Procedimientos) ---
  const createSentinelRows = (projName: string, projCwd?: string) => {
    const { stats, recentNotes } = getCachedSentinelSnapshot(projName, projCwd);

    const rows: DcJustifiedRow[] = [
      new DcJustifiedRow(
        `     ${bloodSoft("Motor:")} ${bloodBright("node:sqlite")}`,
        `${dim("WAL · soberano")} `
      ),
      new DcJustifiedRow(
        `     ${bloodSoft("Memoria:")}`,
        `${bloodWhite(`${stats.notesCount} notas`)} ${dim("·")} ${bloodSoft(`${stats.framesCount} frames`)} `,
        () => {
          const ctx = getSidebarContext();
          if (ctx) void openSentinelViewer(ctx, "metro");
        }
      ),
    ];

    if (recentNotes.length === 0) {
      rows.push(
        new DcJustifiedRow(
          `     ${dim("•")} ${dim("(sin notas guardadas)")}`,
          `${dim("[abrir ↗]")} `,
          () => {
            const ctx = getSidebarContext();
            if (ctx) void openSentinelViewer(ctx, "metro");
          }
        )
      );
    } else {
      for (const n of recentNotes.slice(0, 2)) {
        const glyph = n.glyph || "•";
        const tShort = n.title.length > 18 ? n.title.slice(0, 17) + "…" : n.title;
        rows.push(
          new DcJustifiedRow(
            `     ${glyph} ${bloodWhite(tShort)}`,
            `${dim(`[${n.type}]`)} `,
            () => {
              const ctx = getSidebarContext();
              if (ctx) void openSentinelViewer(ctx, "metro");
            }
          )
        );
      }
    }

    if (stats.proceduresCount > 0) {
      rows.push(
        new DcJustifiedRow(
          `     ${bloodSoft("Recetas:")} ${bloodWhite(`${stats.proceduresCount} auto-skills`)}`,
          `${bloodBright("[ver ↗]")} `,
          () => {
            const ctx = getSidebarContext();
            if (ctx) void openSentinelViewer(ctx, "procedures");
          }
        )
      );
    }

    rows.push(
      new DcJustifiedRow(
        `    🚇 ${dim("Líneas de Metro")}`,
        `${bloodBright("[Alt+Shift+S ↗]")} `,
        () => {
          const ctx = getSidebarContext();
          if (ctx) void openSentinelViewer(ctx, "metro");
        }
      ),
      new DcJustifiedRow(
        `    📜 ${dim("Registro de Vuelo")}`,
        `${bloodBright("[turno ↗]")} `,
        () => {
          const ctx = getSidebarContext();
          if (ctx) void openSentinelViewer(ctx, "session");
        }
      )
    );

    return { rows, stats };
  };

  class LiveSentinelCollapsible extends DcCollapsible {
    render(width: number) {
      const liveCwd = getProjectInfo().cwd;
      const liveProject = path.basename(liveCwd) || "default";
      const freshData = createSentinelRows(liveProject, liveCwd);

      (this as any).childrenStack.children = freshData.rows;
      this.options.titleRight = (expanded) =>
        expanded ? dim("[↗]") : bloodSoft(`${freshData.stats.notesCount} notas · ${freshData.stats.framesCount} frames`);
      this.options.collapsedInfo = `${bloodWhite(bold(liveProject))} ${bloodBright(`✓ ${freshData.stats.notesCount} notas`)}`;

      return super.render(width);
    }
  }

  const initialSentinelData = createSentinelRows(currentProjectName, proj.cwd);

  const sentinelCollapsible = new LiveSentinelCollapsible({
    title: `⛩️ ${bloodBright(bold("Centinela:"))}`,
    collapsedInfo: `${bloodWhite(bold(currentProjectName))} ${bloodBright(`✓ ${initialSentinelData.stats.notesCount} notas`)}`,
    titleRight: (expanded) =>
      expanded ? dim("[↗]") : bloodSoft(`${initialSentinelData.stats.notesCount} notas · ${initialSentinelData.stats.framesCount} frames`),
    onTitleRightClick: () => {
      const ctx = getSidebarContext();
      if (ctx) void openSentinelViewer(ctx, "metro");
    },
    expanded: true,
    children: initialSentinelData.rows,
    requestRender: reqRender,
  });

  // --- Bloque 3: Quota (Conectado al bridge :8325) ---

  const quotaAccounts = getCachedAccountQuotas(reqRender);
  const providerList = new QuotaProviderList(reqRender);
  providerList.update(quotaAccounts);

  class LiveQuotaCollapsible extends DcCollapsible {
    render(width: number) {
      const latestAccounts = getCachedAccountQuotas(reqRender);
      providerList.update(latestAccounts);
      const primaryCollapsed = latestAccounts[0]?.collapsedSummary ?? "ac06-100%-100%";
      this.options.collapsedInfo = bloodWhite(bold(primaryCollapsed));
      return super.render(width);
    }
  }

  const quotaCollapsible = new LiveQuotaCollapsible({
    title: `🧮 ${bloodBright(bold("Quota:"))}`,
    collapsedInfo: bloodWhite(bold(quotaAccounts[0]?.collapsedSummary ?? "ac06-100%-100%")),
    titleRight: dim("[↗]"),
    onTitleRightClick: () => {
      const ctx = getSidebarContext();
      if (ctx) {
        void openQuotaViewer(ctx);
      }
    },
    expanded: false,
    children: [
      providerList,
      new DcJustifiedRow(
        `    ⚙️ ${dim("Gestor /quota")}`, 
        `${dim("[abrir ↗]")} `,
        () => {
          const ctx = getSidebarContext();
          if (ctx) {
            void openQuotaViewer(ctx);
          }
        }
      )
    ],
    requestRender: reqRender
  });

  // --- Bloque 4: Taxis (Flota de subagentes y orquestador) ---

  const initialFleet = getSidebarTaxiFleet();
  const taxiUnitList = new TaxiUnitList(reqRender);
  taxiUnitList.update(initialFleet.units);

  class LiveTaxisCollapsible extends DcCollapsible {
    render(width: number) {
      const latestFleet = getSidebarTaxiFleet();
      taxiUnitList.update(latestFleet.units);
      this.options.collapsedInfo = bloodWhite(bold(latestFleet.summaryText));
      return super.render(width);
    }
  }

  const taxisCollapsible = new LiveTaxisCollapsible({
    title: `🚕 ${bloodBright(bold("Taxis:"))}`,
    collapsedInfo: bloodWhite(bold(initialFleet.summaryText)),
    titleRight: dim("[↗]"),
    onTitleRightClick: () => {
      const ctx = getSidebarContext();
      if (ctx) {
        void openTaxisViewer(ctx);
      }
    },
    expanded: false,
    children: [
      taxiUnitList,
      new DcJustifiedRow(
        `    ⚙️ ${dim("Gestor /dc-taxis")}`,
        `${bloodBright("[Alt+Shift+T ↗]")} `,
        () => {
          const ctx = getSidebarContext();
          if (ctx) {
            void openTaxisViewer(ctx);
          }
        }
      )
    ],
    requestRender: reqRender,
  });

  // --- Bloque 5: Profile (Desplegable y switch interactivo) ---
  const profilesInfo = readProfilesInfo();
  const profileRows = profilesInfo.profiles.map((p) => {
    if (p.isActive) {
      return new DcJustifiedRow(
        `    ${bloodBright("●")} ${bloodBright(bold(p.name))}`,
        `${bloodBright("[activo]")} `
      );
    }
    return new DcJustifiedRow(
      `    ${dim("○")} ${bloodSoft(p.name)}`,
      `${dim("[cambiar]")} `,
      () => {
        const success = switchActiveProfile(p.name);
        if (success) {
          reqRender();
        }
      }
    );
  });

  const profileCollapsible = new DcCollapsible({
    title: `🎛️ ${bloodBright(bold("Profile:"))}`,
    collapsedInfo: bloodWhite(profilesInfo.activeProfile || "default"),
    titleRight: dim("[↗]"),
    onTitleRightClick: () => {
      const ctx = getSidebarContext();
      void executeSlashCommand(ctx, "/gentle:profiles", "Perfiles");
    },
    expanded: true,
    children: [
      ...profileRows,
      new DcJustifiedRow(
        `    ⚙️ ${dim("Gestor /gentle:profiles")}`, 
        `${dim("[abrir ↗]")} `,
        () => {
          const ctx = getSidebarContext();
          void executeSlashCommand(ctx, "/gentle:profiles", "Perfiles");
        }
      )
    ],
    requestRender: reqRender
  });

  // --- Bloque 6: MCP (Desplegable) ---
  const mcpInfo = getMcpServersInfo();
  const mcpRows = mcpInfo.servers.map((s) => {
    if (s.disabled) {
      return new DcJustifiedRow(
        `    ${grayLight("○")} ${grayLight(s.name)}`,
        `${grayLight("disabled")} `
      );
    }
    const toolsStr = typeof s.toolsCount === "number"
      ? `${s.toolsCount} tool${s.toolsCount === 1 ? "" : "s"}`
      : "ready";
    return new DcJustifiedRow(
      `    ${bloodSoft("●")} ${bloodWhite(s.name)}`,
      `${dim(toolsStr)} `
    );
  });

  const mcpCollapsedSummary = mcpInfo.disabledCount > 0
    ? `${mcpInfo.enabledCount} enabled · ${mcpInfo.disabledCount} disabled`
    : `${mcpInfo.enabledCount} servers enabled`;

  const mcpCollapsible = new DcCollapsible({
    title: `🔌 ${bloodBright(bold("MCP:"))}`,
    collapsedInfo: bloodSoft(mcpCollapsedSummary),
    titleRight: dim("[↗]"),
    onTitleRightClick: () => {
      const ctx = getSidebarContext();
      void executeSlashCommand(ctx, "/mcp", "MCP");
    },
    expanded: true,
    children: [
      ...mcpRows,
      new DcJustifiedRow(
        `    ⚙️ ${dim("Gestor /mcp")}`, 
        `${dim("[abrir ↗]")} `,
        () => {
          const ctx = getSidebarContext();
          void executeSlashCommand(ctx, "/mcp", "MCP");
        }
      )
    ],
    requestRender: reqRender
  });

  const statusContent = new DcVStack([
    ...projectRows,
    new DcText("─"),
    engramCollapsible,
    new DcText("─"),
    sentinelCollapsible,
    new DcText("─"),
    quotaCollapsible,
    new DcText("─"),
    taxisCollapsible,
    new DcText("─"),
    profileCollapsible,
    new DcText("─"),
    mcpCollapsible
  ]);

  return new DcSidebarCard({
    glyph: "🗃 ",
    title: "Status",
    content: statusContent,
    paddingX: 1,
  });
}

/**
 * Tarjeta dedicada de Proyecto y Entorno Base para la pestaña MAIN
 */
export function createProjectStatusCard(requestRender?: () => void): DcSidebarCard {
  const reqRender = requestRender || (() => {});
  const bold = (s: string) => `\x1b[1m${s}\x1b[22m`;
  const project = getProjectInfo();
  const branchText = project.branch ? `${project.branch}` : "sin git";
  const changesCount = project.changesCount ?? 0;
  const changesDisplay = changesCount > 0 ? bloodBright(bold(project.changesText)) : dim("sin cambios");

  const projectRows: Component[] = [
    new DcJustifiedRow(
      `  📂 ${bloodBright(bold("Path:"))}`,
      `${bloodWhite(project.displayCwd)} `,
      () => {
        const ctx = getSidebarContext();
        if (ctx) {
          void openPreviewDirectionMenu(ctx, "yazi", project.cwd);
        }
      }
    ),
    new DcJustifiedRow(
      `  🌱 ${bloodBright(bold("Branch:"))}`,
      `${dim(branchText)} `,
      () => {
        const ctx = getSidebarContext();
        if (ctx) {
          void openGitGraphViewer(ctx, project.cwd);
        }
      }
    ),
    new DcJustifiedRow(
      `  📊 ${bloodBright(bold("Changes:"))}`,
      `${changesDisplay} `,
      () => {
        const ctx = getSidebarContext();
        if (ctx) {
          void openChangesViewer(ctx);
        }
      }
    )
  ];

  return new DcSidebarCard({
    glyph: "📂 ",
    title: "Proyecto",
    content: new DcVStack(projectRows),
    paddingX: 1,
  });
}

/**
 * Tarjeta dedicada de Quotas de Proveedores para la pestaña WORK o MAIN
 */
export function createQuotaOnlyCard(requestRender?: () => void): DcSidebarCard {
  const reqRender = requestRender || (() => {});
  const bold = (s: string) => `\x1b[1m${s}\x1b[22m`;

  const quotaAccounts = getCachedAccountQuotas(reqRender);
  const providerList = new QuotaProviderList(reqRender);
  providerList.update(quotaAccounts);

  class LiveQuotaCollapsible extends DcCollapsible {
    render(width: number) {
      const latestAccounts = getCachedAccountQuotas(reqRender);
      providerList.update(latestAccounts);
      const primaryCollapsed = latestAccounts[0]?.collapsedSummary ?? "ac06-100%-100%";
      this.options.collapsedInfo = bloodWhite(bold(primaryCollapsed));
      return super.render(width);
    }
  }

  const quotaCollapsible = new LiveQuotaCollapsible({
    title: `🧮 ${bloodBright(bold("Quota:"))}`,
    collapsedInfo: bloodWhite(bold(quotaAccounts[0]?.collapsedSummary ?? "ac06-100%-100%")),
    titleRight: dim("[↗]"),
    onTitleRightClick: () => {
      const ctx = getSidebarContext();
      if (ctx) {
        void openQuotaViewer(ctx);
      }
    },
    expanded: true,
    children: [
      providerList,
      new DcJustifiedRow(
        `    ⚙️ ${dim("Gestor /quota")}`, 
        `${dim("[abrir ↗]")} `,
        () => {
          const ctx = getSidebarContext();
          if (ctx) {
            void openQuotaViewer(ctx);
          }
        }
      )
    ],
    requestRender: reqRender
  });

  return new DcSidebarCard({
    glyph: "🧮 ",
    title: "Cuotas de Proveedores",
    content: new DcVStack([quotaCollapsible]),
    paddingX: 1,
  });
}

/**
 * Tarjeta dedicada exclusivamente a la Flota de Taxis para la pestaña TAXIS
 */
export function createTaxisOnlyCard(requestRender?: () => void): DcSidebarCard {
  const reqRender = requestRender || (() => {});
  const bold = (s: string) => `\x1b[1m${s}\x1b[22m`;

  const initialFleet = getSidebarTaxiFleet();
  const taxiUnitList = new TaxiUnitList(reqRender);
  taxiUnitList.update(initialFleet.units);

  class LiveTaxisCollapsible extends DcCollapsible {
    render(width: number) {
      const latestFleet = getSidebarTaxiFleet();
      taxiUnitList.update(latestFleet.units);
      this.options.collapsedInfo = bloodWhite(bold(latestFleet.summaryText));
      return super.render(width);
    }
  }

  const taxisCollapsible = new LiveTaxisCollapsible({
    title: `🚕 ${bloodBright(bold("Taxis:"))}`,
    collapsedInfo: bloodWhite(bold(initialFleet.summaryText)),
    titleRight: dim("[↗]"),
    onTitleRightClick: () => {
      const ctx = getSidebarContext();
      if (ctx) {
        void openTaxisViewer(ctx);
      }
    },
    expanded: true,
    children: [
      taxiUnitList,
      new DcJustifiedRow(
        `    ⚙️ ${dim("Gestor /taxis")}`, 
        `${dim("[abrir ↗]")} `,
        () => {
          const ctx = getSidebarContext();
          if (ctx) {
            void openTaxisViewer(ctx);
          }
        }
      )
    ],
    requestRender: reqRender
  });

  return new DcSidebarCard({
    glyph: "🚖 ",
    title: "Flota de Taxis",
    content: new DcVStack([taxisCollapsible]),
    paddingX: 1,
  });
}

/**
 * Tarjeta dedicada de Flota de Taxis y Quotas de Proveedores (combinada por compatibilidad)
 */
export function createFleetQuotaCard(requestRender?: () => void): DcSidebarCard {
  const reqRender = requestRender || (() => {});
  const bold = (s: string) => `\x1b[1m${s}\x1b[22m`;

  const quotaAccounts = getCachedAccountQuotas(reqRender);
  const providerList = new QuotaProviderList(reqRender);
  providerList.update(quotaAccounts);

  class LiveQuotaCollapsible extends DcCollapsible {
    render(width: number) {
      const latestAccounts = getCachedAccountQuotas(reqRender);
      providerList.update(latestAccounts);
      const primaryCollapsed = latestAccounts[0]?.collapsedSummary ?? "ac06-100%-100%";
      this.options.collapsedInfo = bloodWhite(bold(primaryCollapsed));
      return super.render(width);
    }
  }

  const quotaCollapsible = new LiveQuotaCollapsible({
    title: `🧮 ${bloodBright(bold("Quota:"))}`,
    collapsedInfo: bloodWhite(bold(quotaAccounts[0]?.collapsedSummary ?? "ac06-100%-100%")),
    titleRight: dim("[↗]"),
    onTitleRightClick: () => {
      const ctx = getSidebarContext();
      if (ctx) {
        void openQuotaViewer(ctx);
      }
    },
    expanded: true,
    children: [
      providerList,
      new DcJustifiedRow(
        `    ⚙️ ${dim("Gestor /quota")}`, 
        `${dim("[abrir ↗]")} `,
        () => {
          const ctx = getSidebarContext();
          if (ctx) {
            void openQuotaViewer(ctx);
          }
        }
      )
    ],
    requestRender: reqRender
  });

  const initialFleet = getSidebarTaxiFleet();
  const taxiUnitList = new TaxiUnitList(reqRender);
  taxiUnitList.update(initialFleet.units);

  class LiveTaxisCollapsible extends DcCollapsible {
    render(width: number) {
      const latestFleet = getSidebarTaxiFleet();
      taxiUnitList.update(latestFleet.units);
      this.options.collapsedInfo = bloodWhite(bold(latestFleet.summaryText));
      return super.render(width);
    }
  }

  const taxisCollapsible = new LiveTaxisCollapsible({
    title: `🚕 ${bloodBright(bold("Taxis:"))}`,
    collapsedInfo: bloodWhite(bold(initialFleet.summaryText)),
    titleRight: dim("[↗]"),
    onTitleRightClick: () => {
      const ctx = getSidebarContext();
      if (ctx) {
        void openTaxisViewer(ctx);
      }
    },
    expanded: true,
    children: [
      taxiUnitList,
      new DcJustifiedRow(
        `    ⚙️ ${dim("Gestor /taxis")}`, 
        `${dim("[abrir ↗]")} `,
        () => {
          const ctx = getSidebarContext();
          if (ctx) {
            void openTaxisViewer(ctx);
          }
        }
      )
    ],
    requestRender: reqRender
  });

  return new DcSidebarCard({
    glyph: "🚖 ",
    title: "Flota & Cuotas",
    content: new DcVStack([
      quotaCollapsible,
      new DcText("─"),
      taxisCollapsible
    ]),
    paddingX: 1,
  });
}

export interface MemoryVaultCardOptions {
  sentinelDb?: Pick<SentinelDatabase, "getStats" | "listNotes" | "close">;
}

export type DisposableSidebarCard = DcSidebarCard & { dispose(): void };

/**
 * Tarjeta dedicada de Memoria (Engram Daemon + Centinela Soberano) para la pestaña MEM
 */
export function createMemoryVaultCard(
  requestRender?: () => void,
  options?: MemoryVaultCardOptions,
): DisposableSidebarCard {
  const reqRender = requestRender || (() => {});
  const engramProjectName = resolveEngramProjectName();
  const engramObservations = getProjectObservations(50, engramProjectName);
  const enrolled = isProjectEnrolled();
  const engramStatus = enrolled ? bloodWhite("online") : bloodWhite("cloud sync");

  const engramRows: Component[] = [
    new DcJustifiedRow(
      `    ${bloodSoft("●")} ${bloodBright("Daemon:")}`,
      `${bloodWhite("localhost:7437")} `,
      () => {
        const ctx = getSidebarContext();
        if (ctx) void openEngramExplorer(ctx, engramProjectName);
      }
    ),
    new DcJustifiedRow(
      `    📁 ${bloodBright("Project:")}`,
      `${bloodWhite(engramProjectName)} `,
      () => {
        const ctx = getSidebarContext();
        if (ctx) void openEngramExplorer(ctx, engramProjectName);
      }
    ),
    new DcJustifiedRow(
      `    🧠 ${bloodBright("Memories:")}`,
      `${bloodWhite(String(engramObservations.length))} `,
      () => {
        const ctx = getSidebarContext();
        if (ctx) void openEngramExplorer(ctx, engramProjectName);
      }
    ),
    new DcJustifiedRow(
      `    ⚙️ ${dim("Dashboard")}`,
      `${dim("[abrir ↗]")} `,
      () => {
        void openProjectDashboard(engramProjectName);
      }
    ),
  ];

  if (!enrolled) {
    engramRows.push(
      new DcJustifiedRow(
        `    ☁️ ${bloodSoft("Vincular Nube")}`,
        `${bloodBright("[enrolar]")} `,
        () => {
          const ctx = getSidebarContext();
          if (ctx) void openEngramEnrollModal(ctx);
        }
      )
    );
  }

  const engramCollapsible = new DcCollapsible({
    title: `🧠 ${bloodBright(bold("Engram:"))}`,
    collapsedInfo: bloodSoft(engramStatus),
    titleRight: dim("[↗]"),
    onTitleRightClick: () => {
      const ctx = getSidebarContext();
      if (ctx) void openEngramExplorer(ctx, engramProjectName);
    },
    expanded: true,
    children: engramRows,
    requestRender: reqRender
  });

  let sentinelDb: Pick<SentinelDatabase, "getStats" | "listNotes" | "close"> | null = null;
  let sentinelStats: SentinelStats = {
    framesCount: 0,
    notesCount: 0,
    proceduresCount: 0,
    relationsCount: 0,
    activeProjects: [],
    dbPath: "",
  };
  let recentSentinelNotes: SentinelNote[] = [];

  try {
    sentinelDb = options?.sentinelDb ?? new SentinelDatabase();
    sentinelStats = sentinelDb.getStats();
    recentSentinelNotes = sentinelDb.listNotes({ limit: 3 });
  } catch {
    /* fallback limpio */
  }

  let disposed = false;
  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    try {
      sentinelDb?.close();
    } catch {
      /* best-effort */
    } finally {
      sentinelDb = null;
    }
  };

  const sentinelRows: Component[] = [
    new DcJustifiedRow(
      `    🚇 ${bloodBright("Metro Lines:")}`,
      `${bloodWhite(String(sentinelStats.framesCount))} `,
      () => {
        const ctx = getSidebarContext();
        if (ctx) void openSentinelViewer(ctx, "metro");
      }
    ),
    new DcJustifiedRow(
      `    📜 ${bloodBright("Chronicles:")}`,
      `${bloodWhite(String(sentinelStats.notesCount))} `,
      () => {
        const ctx = getSidebarContext();
        if (ctx) void openSentinelViewer(ctx, "chronicle");
      }
    ),
    new DcJustifiedRow(
      `    ⚙️ ${dim("Bitácora /dc-sentinel")}`,
      `${dim("[abrir ↗]")} `,
      () => {
        const ctx = getSidebarContext();
        if (ctx) void openSentinelViewer(ctx, "session");
      }
    )
  ];

  if (recentSentinelNotes.length > 0) {
    for (const note of recentSentinelNotes) {
      const cleanTitle = note.title.length > 20 ? note.title.substring(0, 18) + ".." : note.title;
      sentinelRows.push(
        new DcJustifiedRow(
          `    📌 ${dim(cleanTitle)}`,
          `${bloodSoft(note.type)} `
        )
      );
    }
  }

  const sentinelSummary = `${sentinelStats.notesCount} notas · ${sentinelStats.framesCount} frames`;
  const sentinelCollapsible = new DcCollapsible({
    title: `⛩️ ${bloodBright(bold("Centinela:"))}`,
    collapsedInfo: bloodSoft(sentinelSummary),
    titleRight: dim("[↗]"),
    onTitleRightClick: () => {
      const ctx = getSidebarContext();
      if (ctx) void openSentinelViewer(ctx, "session");
    },
    expanded: true,
    children: sentinelRows,
    requestRender: reqRender
  });

  const card = new DcSidebarCard({
    glyph: "🧠 ",
    title: "Memoria & Bitácora",
    content: new DcVStack([
      engramCollapsible,
      new DcText("─"),
      sentinelCollapsible
    ]),
    paddingX: 1,
  }) as DisposableSidebarCard;

  card.dispose = dispose;
  return card;
}

/**
 * Tarjeta dedicada de Sistema (Perfiles de Modelo + MCP) para la pestaña SYS
 */
export function createSystemCard(requestRender?: () => void): DcSidebarCard {
  const reqRender = requestRender || (() => {});
  const profilesInfo = readProfilesInfo();
  const profileRows = profilesInfo.profiles.map((p) => {
    const isCurrent = p.name === profilesInfo.activeProfile;
    const bullet = isCurrent ? bloodSoft("●") : grayLight("○");
    const nameColor = isCurrent ? bloodWhite(bold(p.name)) : grayLight(p.name);
    return new DcJustifiedRow(
      `    ${bullet} ${nameColor}`,
      `${dim("[cambiar]")} `,
      () => {
        const success = switchActiveProfile(p.name);
        if (success) {
          reqRender();
        }
      }
    );
  });

  const profileCollapsible = new DcCollapsible({
    title: `🎛️ ${bloodBright(bold("Profile:"))}`,
    collapsedInfo: bloodWhite(profilesInfo.activeProfile || "default"),
    titleRight: dim("[↗]"),
    onTitleRightClick: () => {
      const ctx = getSidebarContext();
      void executeSlashCommand(ctx, "/gentle:profiles", "Perfiles");
    },
    expanded: true,
    children: [
      ...profileRows,
      new DcJustifiedRow(
        `    ⚙️ ${dim("Gestor /gentle:profiles")}`, 
        `${dim("[abrir ↗]")} `,
        () => {
          const ctx = getSidebarContext();
          void executeSlashCommand(ctx, "/gentle:profiles", "Perfiles");
        }
      )
    ],
    requestRender: reqRender
  });

  const mcpInfo = getMcpServersInfo();
  const mcpRows = mcpInfo.servers.map((s) => {
    if (s.disabled) {
      return new DcJustifiedRow(
        `    ${grayLight("○")} ${grayLight(s.name)}`,
        `${grayLight("disabled")} `
      );
    }
    const toolsStr = typeof s.toolsCount === "number"
      ? `${s.toolsCount} tool${s.toolsCount === 1 ? "" : "s"}`
      : "ready";
    return new DcJustifiedRow(
      `    ${bloodSoft("●")} ${bloodWhite(s.name)}`,
      `${dim(toolsStr)} `
    );
  });

  const mcpCollapsedSummary = mcpInfo.disabledCount > 0
    ? `${mcpInfo.enabledCount} enabled · ${mcpInfo.disabledCount} disabled`
    : `${mcpInfo.enabledCount} servers enabled`;

  const mcpCollapsible = new DcCollapsible({
    title: `🔌 ${bloodBright(bold("MCP:"))}`,
    collapsedInfo: bloodSoft(mcpCollapsedSummary),
    titleRight: dim("[↗]"),
    onTitleRightClick: () => {
      const ctx = getSidebarContext();
      void executeSlashCommand(ctx, "/mcp", "MCP");
    },
    expanded: true,
    children: [
      ...mcpRows,
      new DcJustifiedRow(
        `    ⚙️ ${dim("Gestor /mcp")}`, 
        `${dim("[abrir ↗]")} `,
        () => {
          const ctx = getSidebarContext();
          void executeSlashCommand(ctx, "/mcp", "MCP");
        }
      )
    ],
    requestRender: reqRender
  });

  return new DcSidebarCard({
    glyph: "🔌 ",
    title: "Sistema & Entorno",
    content: new DcVStack([
      profileCollapsible,
      new DcText("─"),
      mcpCollapsible
    ]),
    paddingX: 1,
  });
}
