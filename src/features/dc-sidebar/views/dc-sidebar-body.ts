import type { Component } from "@earendil-works/pi-tui";
import { justifyRow } from "../../../ui/dc-row.ts";
import { DcVStack } from "../../../ui/dc-vstack.ts";
import {
  createStatusCard,
  createProjectStatusCard,
  createFleetQuotaCard,
  createQuotaOnlyCard,
  createTaxisOnlyCard,
  createMemoryVaultCard,
  createSystemCard,
} from "../components/dc-sidebar-status-card.ts";
import { createTodoCard } from "../components/dc-sidebar-todo-card.ts";
import { createAgentsCard } from "../components/dc-sidebar-agents-card.ts";
import { createContextCard } from "../components/dc-sidebar-context-card.ts";
import { createProjectTreeCard } from "../components/dc-sidebar-tree-card.ts";
import { createSuperAgentsSidebarCard } from "../components/dc-sidebar-super-agents-card.ts";
import { createDcMobileSidebarCard } from "../../dc-mobile/views/dc-mobile-sidebar-card.ts";
import { readSidebarPrefs } from "../core/dc-sidebar-prefs.ts";

function disposeComponentTree(comp: unknown, visited = new WeakSet<object>()): void {
  if (!comp || typeof comp !== "object") return;
  if (visited.has(comp)) return;
  visited.add(comp);

  const disposable = comp as {
    dispose?: () => void;
    destroy?: () => void;
    children?: unknown[];
    options?: { content?: unknown };
  };

  if (typeof disposable.dispose === "function") {
    try {
      disposable.dispose();
    } catch {
      /* best-effort */
    }
  } else if (typeof disposable.destroy === "function") {
    try {
      disposable.destroy();
    } catch {
      /* best-effort */
    }
  }

  if (Array.isArray(disposable.children)) {
    for (const child of disposable.children) {
      disposeComponentTree(child, visited);
    }
  }

  if (disposable.options && typeof disposable.options === "object" && disposable.options.content) {
    disposeComponentTree(disposable.options.content, visited);
  }
}

export class DcPadding implements Component {
  private child: Component;
  private padTop: number;
  private padBottom: number;
  private padX: number;

  constructor(
    child: Component,
    padTop: number = 0,
    padBottom: number = 0,
    padX: number = 1,
  ) {
    this.child = child;
    this.padTop = padTop;
    this.padBottom = padBottom;
    this.padX = padX;
  }

  render(width: number): string[] {
    const innerWidth = Math.max(0, width - this.padX * 2);
    const lines = this.child.render(innerWidth) || [];

    const padStr = " ".repeat(this.padX);
    const paddedLines = lines.map(l => padStr + l + padStr);

    const empty = " ".repeat(width);
    const topPad = new Array(this.padTop).fill(empty);
    const botPad = new Array(this.padBottom).fill(empty);

    return [...topPad, ...paddedLines, ...botPad];
  }

  invalidate() { this.child.invalidate?.(); }

  dispose(): void {
    disposeComponentTree(this.child);
  }

  handleMouse(event: any) {
    if (event.y >= this.padTop) {
      const childEvent = { ...event, y: event.y - this.padTop };
      if (typeof childEvent.x === "number") {
        childEvent.x -= this.padX;
      }
      return (this.child as any).handleMouse?.(childEvent);
    }
    return undefined;
  }
}

export class DcJustifiedRow implements Component {
  public left: string | (() => string);
  public right: string | (() => string);
  public onClick?: () => void;

  constructor(
    left: string | (() => string),
    right: string | (() => string),
    onClick?: () => void,
  ) {
    this.left = left;
    this.right = right;
    this.onClick = onClick;
  }
  render(width: number): string[] {
    const leftText = typeof this.left === "function" ? this.left() : this.left;
    const rightText = typeof this.right === "function" ? this.right() : this.right;
    return [justifyRow(leftText, rightText, width)];
  }
  invalidate() {}
  handleMouse(event: any) {
    if (!this.onClick) return undefined;
    if (event.button !== undefined && event.button !== "left") return undefined;
    if (event.type === "press") {
      return { handled: true };
    }
    if (event.type === "click") {
      this.onClick();
      return { handled: true };
    }
    return undefined;
  }
}

/**
 * Ruteador reactivo de vistas por pestaña para el cuerpo del Sidebar.
 */
export class DcSidebarPagedBody implements Component {
  private activeTab: string;
  private currentComponent: Component;
  private tui: any;
  private reqRender: () => void;
  private projectRoot: string;
  private disposed = false;

  constructor(tui: any) {
    this.tui = tui;
    this.projectRoot = process.cwd();
    this.reqRender = () => {
      try {
        const cache = this.tui?.terminal?.[Symbol.for("gentle-pi.experimental-sidebar.cache")];
        if (cache) cache.revision = (cache.revision ?? 0) + 1;
        this.tui?.requestRender?.();
      } catch {}
    };

    const prefs = readSidebarPrefs();
    this.activeTab = prefs.activeTab || "main";
    this.currentComponent = this.buildTabComponent(this.activeTab);
  }

  setTab(tabId: string): void {
    if (this.activeTab !== tabId) {
      const previous = this.currentComponent;
      this.activeTab = tabId;
      disposeComponentTree(previous);
      this.currentComponent = this.buildTabComponent(tabId);
      this.reqRender();
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    disposeComponentTree(this.currentComponent);
  }

  getActiveTab(): string {
    return this.activeTab;
  }

  private buildTabComponent(tabId: string): Component {
    switch (tabId) {
      case "work": {
        // [2:WORK] Misiones y Capacidad: Tareas ODD + Cuotas de proveedores
        const todoCard = createTodoCard(this.tui, this.reqRender, { hideWhenEmpty: false });
        const quotaCard = createQuotaOnlyCard(this.reqRender);
        return new DcPadding(new DcVStack([todoCard, quotaCard]), 0, 0, 1);
      }
      case "taxis": {
        // [3:TAXIS] Flota de Taxis dedicada: Unidades, estados, taller y consumo
        const taxisCard = createTaxisOnlyCard(this.reqRender);
        return new DcPadding(taxisCard, 0, 0, 1);
      }
      case "ctrl": {
        // [4:CTRL] Torre de Control Unificada: Super-Agentes (#86) + Daemon Hub multisesión y Labs
        const ctrlCard = createSuperAgentsSidebarCard(this.reqRender);
        return new DcPadding(ctrlCard, 0, 0, 1);
      }
      case "mobile": {
        // [5:MOBILE] Supervisor dc-mobile: conexión, bitácora y visor
        const mobileCard = createDcMobileSidebarCard(this.reqRender);
        return new DcPadding(mobileCard, 0, 0, 1);
      }
      case "tree": {
        // [6:TREE] Explorador de Archivos del Proyecto
        const treeCard = createProjectTreeCard(this.projectRoot, undefined, this.reqRender);
        return new DcPadding(treeCard, 0, 0, 1);
      }
      case "mem": {
        // [7:MEM] Memoria Soberana: Engram Daemon + Centinela
        const memCard = createMemoryVaultCard(this.reqRender);
        return new DcPadding(memCard, 0, 0, 1);
      }
      case "sys": {
        // [8:SYS] Perfiles de Modelo + MCP Servers
        const sysCard = createSystemCard(this.reqRender);
        return new DcPadding(sysCard, 0, 0, 1);
      }
      case "main":
      default: {
        // [1:MAIN] Orquestador Local: Proyecto + Contexto + Subagentes efímeros & Jobs
        const projectCard = createProjectStatusCard(this.reqRender);
        const contextCard = createContextCard();
        const agentsCard = createAgentsCard(this.tui, this.reqRender, { hideWhenEmpty: false });
        return new DcPadding(new DcVStack([projectCard, contextCard, agentsCard]), 0, 0, 1);
      }
    }
  }

  render(width: number): string[] {
    return this.currentComponent.render(width);
  }

  invalidate(): void {
    this.currentComponent.invalidate?.();
  }

  handleMouse(event: any) {
    return (this.currentComponent as any).handleMouse?.(event);
  }
}

let activePagedBody: DcSidebarPagedBody | undefined;

export function getSidebarPagedBody(): DcSidebarPagedBody | undefined {
  return activePagedBody;
}

export function createSidebarBody(tui: any): Component {
  if (activePagedBody) {
    activePagedBody.dispose();
  }
  activePagedBody = new DcSidebarPagedBody(tui);
  return activePagedBody;
}
