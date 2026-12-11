import type { Theme } from "@earendil-works/pi-coding-agent";
import {
  Key,
  matchesKey,
  truncateToWidth,
  visibleWidth,
  type Component,
  type TuiMouseEvent,
  type TuiMouseEventResult,
} from "@earendil-works/pi-tui";

export interface ShortcutRow {
  key: string;
  action: string;
}

export interface ShortcutCategory {
  title: string;
  rows: ShortcutRow[];
}

export function getDefaultCategories(): ShortcutCategory[] {
  return [
    {
      title: "DC Studio",
      rows: [
        { key: "Alt+Shift+G", action: "visor de memorias Engram (Engram Manager)" },
        { key: "Alt+S", action: "monitor en vivo de Centinela, subagentes y worktrees (Sentinel Live)" },
        { key: "Alt+H", action: "visor de historial Git y grafo (Git Graph)" },
        { key: "Alt+O", action: "explorador de seguridad OWASP (OWASP Cheat Sheets)" },
        { key: "Alt+Shift+F", action: "control de cambios y diff Git (Changes)" },
        { key: "Alt+M", action: "selector de modelos y reasoning (Models)" },
        { key: "Alt+Shift+Q", action: "monitor de cuotas de modelos (Quota)" },
        { key: "Alt+Shift+B", action: "alternar visibilidad del sidebar DC Studio" },
        { key: "Alt+1", action: "ir a pestaña [1 MAIN] del sidebar (Proyecto / Contexto / Subagentes & Jobs)" },
        { key: "Alt+2", action: "ir a pestaña [2 WORK] del sidebar (Tareas ODD / Todos / Cuotas)" },
        { key: "Alt+3", action: "ir a pestaña [3 TAXIS] del sidebar (Flota de Taxis / Taller / Costos)" },
        { key: "Alt+4", action: "ir a pestaña [4 CTRL] del sidebar (Torre de Control / Super-Agentes #86 / Labs)" },
        { key: "Alt+5", action: "ir a pestaña [5 MOBILE] del sidebar (Dispositivos Android / Visor / Bitácora)" },
        { key: "Alt+6", action: "ir a pestaña [6 TREE] del sidebar (Explorador de Archivos)" },
        { key: "Alt+7", action: "ir a pestaña [7 MEM] del sidebar (Memoria Soberana Engram / Centinela)" },
        { key: "Alt+8", action: "ir a pestaña [8 SYS] del sidebar (Perfiles de Modelos / MCPs)" },
        { key: "Alt+9", action: "ir a pestaña adicional 9 del sidebar (dinámica)" },
        { key: "Alt+Shift+V", action: "lanzador de herramientas split en terminal (Preview)" },
        { key: "Alt+C", action: "duelo de perfiles (dcdev vs cubis)" },
        { key: "Alt+U", action: "control de voz TTS y Asistente (TTS Monitor)" },
        { key: "Alt+P", action: "pausar / reanudar lectura TTS en vivo" },
        { key: "Alt+V", action: "dictar comando por voz (dc-transcription)" },
        { key: "Alt+Shift+C", action: "picker de kaomojis (caritas)" },
        { key: "Alt+T", action: "visor de planes ODD y tareas (Plan)" },
        { key: "Alt+Shift+T", action: "monitor de Flota de Taxis y tokens" },
        { key: "Alt+Shift+N", action: "iniciar nueva sesión en limpio (/new)" },
        { key: "Alt+R", action: "reanudar o cambiar de sesión (/resume)" },
        { key: "Alt+Q", action: "cerrar y salir limpiamente de Pi (Exit)" },
        { key: "Alt+?", action: "visor de atajos de teclado (Keyboard Shortcuts)" },
        { key: "/dc-plan", action: "abrir visor interactivo de planificación ODD y tareas" },
        { key: "/dc-sentinel-live", action: "abrir monitor en vivo de Centinela, diffs y worktrees" },
        { key: "/dc-agents", action: "abrir visor de subagentes y ejecuciones" },
        { key: "/dc-taxis", action: "abrir monitor interactivo de Flota de Taxis y tokens" },
        { key: "/dc-body", action: "activar/desactivar marco doble en chat (/dc-body [on|off])" },
        { key: "/dc-engram", action: "abrir visor interactivo de memorias Engram" },
        { key: "/dc-owasp", action: "abrir explorador interactivo OWASP Cheat Sheets" },
        { key: "/dc-preview", action: "abrir herramienta split (manager|nvim|fzf|yazi|dc|engram)" },
        { key: "/dc-faces", action: "abrir duelo de perfiles" },
        { key: "/dc-tts", action: "abrir monitor de control TTS y Asistente de Voz" },
        { key: "/dc-caritas", action: "abrir selector de kaomojis" },
        { key: "/dc-window-demo", action: "ver demo de la ventana clásica con scroll" },
        { key: "/dc-state-test", action: "inspeccionar o simular estados del agente" },
        { key: "/dc-notify-test", action: "probar sistema de notificaciones" },
      ],
    },
    {
      title: "General",
      rows: [
        { key: "Up / Down", action: "Browse command / prompt history" },
        { key: "PageUp / PageDown", action: "Scroll message transcript by page" },
        { key: "Home / End", action: "Jump to start / latest message in transcript" },
        { key: "Ctrl+Shift+Up/Down", action: "Jump to previous / next marked message" },
        { key: "Ctrl+Shift+F", action: "Search rendered message transcript" },
        { key: "Enter / Ctrl+G", action: "Next match while searching transcript" },
        { key: "Shift+Enter", action: "Previous match while searching transcript" },
        { key: "Escape", action: "Close transcript search" },
      ],
    },
    {
      title: "TUI Input",
      rows: [
        { key: "Left / Right", action: "Move cursor left / right" },
        { key: "Alt+Left / Alt+Right", action: "Move cursor word left / right" },
        { key: "Home / End", action: "Move to line start / line end" },
        { key: "Ctrl+A / Ctrl+E", action: "Move to line start / line end (emacs)" },
        { key: "Enter", action: "Send message" },
        { key: "Shift+Enter / Ctrl+J", action: "New line in prompt" },
        { key: "Ctrl+C", action: "Cancel current turn or clear input" },
        { key: "Ctrl+D", action: "Exit Pi session when prompt is empty" },
      ],
    },
    {
      title: "Comandos Pi",
      rows: [
        { key: "/new (Alt+Shift+N)", action: "Start a fresh new session" },
        { key: "/resume (Alt+R)", action: "Switch to or resume a saved session" },
        { key: "/model", action: "Select or switch AI model" },
        { key: "/thinking", action: "Cycle thinking / reasoning level" },
        { key: "/quit", action: "Exit Pi coding agent cleanly" },
        { key: "/reload", action: "Reload keybindings, extensions, skills & themes" },
      ],
    },
  ];
}

export class DcKeysPanel implements Component {
  private categories: ShortcutCategory[];
  private activeCategoryIndex = 0;
  private selectedRowIndex = 0;
  private scrollOffset = 0;
  private lastRowCount = 0;
  private filter = "";
  private tabClickBounds: Array<{ start: number; end: number }> = [];
  private lastWidth = 0;
  private readonly theme: Pick<Theme, "fg" | "bg" | "bold">;
  private readonly requestRender: () => void;
  private readonly maxRowsOption?: number | (() => number);

  constructor(
    theme: Pick<Theme, "fg" | "bg" | "bold">,
    requestRender: () => void,
    categories: ShortcutCategory[] = getDefaultCategories(),
    maxRows?: number | (() => number),
  ) {
    this.theme = theme;
    this.requestRender = requestRender;
    this.categories = categories;
    this.maxRowsOption = maxRows;
  }

  invalidate(): void {}

  getActiveCategory(): ShortcutCategory {
    return this.categories[this.activeCategoryIndex]!;
  }

  getSelectedRowIndex(): number {
    return this.selectedRowIndex;
  }

  getScrollOffset(): number {
    return this.scrollOffset;
  }

  public getMaxRows(): number {
    if (typeof this.maxRowsOption === "function") {
      return Math.max(6, this.maxRowsOption());
    }
    if (typeof this.maxRowsOption === "number") {
      return Math.max(6, this.maxRowsOption);
    }
    const termRows = process.stdout?.rows ?? 40;
    return Math.max(10, Math.min(26, Math.floor(termRows * 0.85) - 8));
  }

  private ensureCursorVisible(rowCount: number): void {
    const rows = this.getFilteredRows();
    if (rows.length === 0) {
      this.selectedRowIndex = 0;
      this.scrollOffset = 0;
      return;
    }
    this.selectedRowIndex = Math.max(0, Math.min(rows.length - 1, this.selectedRowIndex));
    const maxScroll = Math.max(0, rows.length - rowCount);
    if (this.selectedRowIndex < this.scrollOffset) {
      this.scrollOffset = this.selectedRowIndex;
    } else if (this.selectedRowIndex >= this.scrollOffset + rowCount) {
      this.scrollOffset = this.selectedRowIndex - rowCount + 1;
    }
    this.scrollOffset = Math.max(0, Math.min(maxScroll, this.scrollOffset));
  }

  setFilter(filter: string): void {
    this.filter = filter.trim().toLowerCase();
    this.selectedRowIndex = 0;
    this.scrollOffset = 0;
    this.requestRender();
  }

  getFilter(): string {
    return this.filter;
  }

  nextCategory(): void {
    this.activeCategoryIndex = (this.activeCategoryIndex + 1) % this.categories.length;
    this.selectedRowIndex = 0;
    this.scrollOffset = 0;
    this.requestRender();
  }

  prevCategory(): void {
    this.activeCategoryIndex =
      (this.activeCategoryIndex - 1 + this.categories.length) % this.categories.length;
    this.selectedRowIndex = 0;
    this.scrollOffset = 0;
    this.requestRender();
  }

  private getFilteredRows(): ShortcutRow[] {
    const currentCat = this.getActiveCategory();
    if (!this.filter) return currentCat.rows;
    return currentCat.rows.filter(
      (r) =>
        r.key.toLowerCase().includes(this.filter) ||
        r.action.toLowerCase().includes(this.filter),
    );
  }

  render(width: number): string[] {
    const t = this.theme;
    const safeW = Math.max(30, width);
    this.lastWidth = safeW;

    // 1. Search line aligned to the right
    const searchContent = this.filter
      ? `${t.fg("accent", "🔍")} ${t.bold(t.fg("text", this.filter))}  ${t.fg("dim", "(Esc limpia)")} `
      : `${t.fg("accent", "🔍")} ${t.fg("dim", "Escribí para buscar atajos...")} `;

    const searchW = visibleWidth(searchContent);
    const searchPad = " ".repeat(Math.max(0, safeW - searchW - 2));
    const searchLine = searchPad + searchContent;

    // 2. Tabs line below search
    let col = 1;
    this.tabClickBounds = [];
    const tabParts: string[] = [];

    for (let i = 0; i < this.categories.length; i++) {
      const cat = this.categories[i]!;
      const isSelected = i === this.activeCategoryIndex;
      const label = ` ${cat.title} `;
      const len = visibleWidth(label);

      this.tabClickBounds.push({ start: col, end: col + len });
      col += len;

      if (isSelected) {
        tabParts.push(t.bg("selectedBg", t.bold(t.fg("accent", label))));
      } else {
        tabParts.push(t.fg("dim", label));
      }

      if (i < this.categories.length - 1) {
        tabParts.push(t.fg("dim", "│"));
        col += 1;
      }
    }

    const tabsLine = " " + tabParts.join("");
    // Línea divisoria bajo los tabs como borde de separación
    const tabsBorderBottom = " " + t.fg("border", "─".repeat(Math.max(0, safeW - 2)));

    const lines: string[] = [
      "",
      truncateToWidth(searchLine, safeW, ""),
      "",
      truncateToWidth(tabsLine, safeW, ""),
      truncateToWidth(tabsBorderBottom, safeW, ""),
      "",
    ];

    // 3. Render shortcut rows with selectable highlighting (like caritas) and autoscroll viewport
    const rowsToRender = this.getFilteredRows();

    if (rowsToRender.length === 0) {
      lines.push(`  ${t.fg("dim", "No se encontraron atajos para esta búsqueda.")}`);
      return lines.map((l) => truncateToWidth(l, safeW, ""));
    }

    const maxRows = this.getMaxRows();
    const rowCount = Math.max(6, Math.min(maxRows, rowsToRender.length));
    this.lastRowCount = rowCount;

    // Clamp selectedRowIndex and ensure cursor is visible within viewport
    this.ensureCursorVisible(rowCount);

    const hasScrollbar = rowsToRender.length > rowCount;
    const contentW = hasScrollbar ? Math.max(16, safeW - 2) : safeW;

    // Determine left column width (key shortcut)
    const maxKeyW = Math.min(26, Math.max(14, ...rowsToRender.map((r) => visibleWidth(r.key))));
    const actionW = Math.max(10, contentW - maxKeyW - 8);

    const visibleRows = rowsToRender.slice(this.scrollOffset, this.scrollOffset + rowCount);

    for (let i = 0; i < visibleRows.length; i++) {
      const rowIndex = this.scrollOffset + i;
      const row = visibleRows[i]!;
      const isSelected = rowIndex === this.selectedRowIndex;

      const bullet = isSelected ? t.fg("accent", "●") : t.fg("dim", "○");
      const keyPadded =
        visibleWidth(row.key) >= maxKeyW
          ? truncateToWidth(row.key, maxKeyW, "")
          : row.key + " ".repeat(maxKeyW - visibleWidth(row.key));

      const actionClipped = truncateToWidth(row.action, actionW, "");
      const formattedKey = isSelected ? t.bold(t.fg("accent", keyPadded)) : t.fg("accent", keyPadded);
      const formattedAction = isSelected ? t.bold(t.fg("text", actionClipped)) : t.fg("text", actionClipped);

      const rawContent = ` ${bullet}  ${formattedKey}  ${t.fg("dim", "→")}  ${formattedAction}`;
      const vLen = visibleWidth(rawContent);
      const paddedRow = vLen < contentW ? rawContent + " ".repeat(contentW - vLen) : truncateToWidth(rawContent, contentW, "");

      let scrollChar = "";
      if (hasScrollbar) {
        if (i === 0) {
          scrollChar = this.scrollOffset > 0 ? t.fg("accent", "▲") : t.fg("dim", "─");
        } else if (i === visibleRows.length - 1) {
          const hasMore = this.scrollOffset + visibleRows.length < rowsToRender.length;
          scrollChar = hasMore ? t.fg("accent", "▼") : t.fg("dim", "─");
        } else {
          const maxScroll = rowsToRender.length - rowCount;
          const trackHeight = Math.max(1, visibleRows.length - 2);
          const thumbRow = Math.min(trackHeight - 1, Math.round((this.scrollOffset / maxScroll) * (trackHeight - 1)));
          const isThumb = (i - 1) === thumbRow;
          scrollChar = isThumb ? t.fg("accent", "█") : t.fg("dim", "░");
        }
      }

      const rowText = isSelected ? t.bg("selectedBg", paddedRow) : paddedRow;
      const fullLine = hasScrollbar ? `${rowText} ${scrollChar}` : rowText;

      lines.push(fullLine);
    }

    return lines.map((l) => truncateToWidth(l, safeW, ""));
  }

  handleInput(data: string): boolean {
    const rows = this.getFilteredRows();
    const rowCount = this.lastRowCount || this.getMaxRows();

    // Up / Down navigate between shortcuts with autoscroll
    if (matchesKey(data, Key.up)) {
      if (this.selectedRowIndex > 0) {
        this.selectedRowIndex--;
        this.ensureCursorVisible(rowCount);
        this.requestRender();
      }
      return true;
    }
    if (matchesKey(data, Key.down)) {
      if (this.selectedRowIndex < rows.length - 1) {
        this.selectedRowIndex++;
        this.ensureCursorVisible(rowCount);
        this.requestRender();
      }
      return true;
    }

    // PageUp / PageDown scroll by page
    if (matchesKey(data, Key.pageUp)) {
      const pageSize = Math.max(1, rowCount - 1);
      this.selectedRowIndex = Math.max(0, this.selectedRowIndex - pageSize);
      this.ensureCursorVisible(rowCount);
      this.requestRender();
      return true;
    }
    if (matchesKey(data, Key.pageDown)) {
      const pageSize = Math.max(1, rowCount - 1);
      this.selectedRowIndex = Math.min(rows.length - 1, this.selectedRowIndex + pageSize);
      this.ensureCursorVisible(rowCount);
      this.requestRender();
      return true;
    }

    // Left / Right / Tab switch categories
    if (matchesKey(data, Key.left) || matchesKey(data, "shift+tab") || matchesKey(data, Key.shift("tab"))) {
      this.prevCategory();
      return true;
    }
    if (matchesKey(data, Key.right) || matchesKey(data, Key.tab)) {
      this.nextCategory();
      return true;
    }

    if (matchesKey(data, Key.home)) {
      this.selectedRowIndex = 0;
      this.ensureCursorVisible(rowCount);
      this.requestRender();
      return true;
    }
    if (matchesKey(data, Key.end)) {
      this.selectedRowIndex = Math.max(0, rows.length - 1);
      this.ensureCursorVisible(rowCount);
      this.requestRender();
      return true;
    }

    if (matchesKey(data, Key.backspace)) {
      if (this.filter.length > 0) {
        this.filter = this.filter.slice(0, -1);
        this.selectedRowIndex = 0;
        this.scrollOffset = 0;
        this.requestRender();
        return true;
      }
    }
    if (matchesKey(data, Key.escape)) {
      if (this.filter.length > 0) {
        this.filter = "";
        this.selectedRowIndex = 0;
        this.scrollOffset = 0;
        this.requestRender();
        return true;
      }
      return false; // let modal close
    }

    // Direct search typing (printable characters)
    if (data.length === 1 && data.charCodeAt(0) >= 32 && data.charCodeAt(0) <= 126) {
      this.filter += data;
      this.selectedRowIndex = 0;
      this.scrollOffset = 0;
      this.requestRender();
      return true;
    }

    return false;
  }

  handleMouse(event: TuiMouseEvent): TuiMouseEventResult | undefined {
    const rows = this.getFilteredRows();
    const rowCount = this.lastRowCount || this.getMaxRows();
    const hasScrollbar = rows.length > rowCount;

    if (event.type === "click" && event.button === "left") {
      // Row 3 is the tabs line (y = 3)
      if (event.y === 3) {
        for (let i = 0; i < this.tabClickBounds.length; i++) {
          const bound = this.tabClickBounds[i]!;
          if (event.x >= bound.start && event.x < bound.end) {
            this.activeCategoryIndex = i;
            this.selectedRowIndex = 0;
            this.scrollOffset = 0;
            this.requestRender();
            return { handled: true, render: true };
          }
        }
      }

      const clickedRow = event.y - 6;

      // Scrollbar click on the right edge
      if (hasScrollbar && event.x >= this.lastWidth - 2) {
        if (clickedRow === 0) {
          if (this.selectedRowIndex > 0) {
            this.selectedRowIndex = Math.max(0, this.selectedRowIndex - 1);
            this.ensureCursorVisible(rowCount);
            this.requestRender();
            return { handled: true, render: true };
          }
        } else if (clickedRow === rowCount - 1) {
          if (this.selectedRowIndex < rows.length - 1) {
            this.selectedRowIndex = Math.min(rows.length - 1, this.selectedRowIndex + 1);
            this.ensureCursorVisible(rowCount);
            this.requestRender();
            return { handled: true, render: true };
          }
        } else if (clickedRow > 0 && clickedRow < rowCount - 1) {
          const trackHeight = Math.max(1, rowCount - 2);
          const ratio = (clickedRow - 1) / trackHeight;
          this.selectedRowIndex = Math.max(0, Math.min(rows.length - 1, Math.round(ratio * (rows.length - 1))));
          this.ensureCursorVisible(rowCount);
          this.requestRender();
          return { handled: true, render: true };
        }
      }

      // Click on a shortcut row (y >= 6 due to tabsBorderBottom)
      if (clickedRow >= 0 && clickedRow < rowCount) {
        const clickedIndex = this.scrollOffset + clickedRow;
        if (clickedIndex >= 0 && clickedIndex < rows.length) {
          this.selectedRowIndex = clickedIndex;
          this.ensureCursorVisible(rowCount);
          this.requestRender();
          return { handled: true, render: true };
        }
      }
    }

    if (event.type === "wheel") {
      const delta = event.wheelDelta ?? ((event as any).deltaY > 0 ? 1 : -1);
      if (rows.length === 0) return undefined;
      const nextIndex = Math.max(0, Math.min(rows.length - 1, this.selectedRowIndex + (delta > 0 ? 1 : -1)));
      if (nextIndex !== this.selectedRowIndex) {
        this.selectedRowIndex = nextIndex;
        this.ensureCursorVisible(rowCount);
        this.requestRender();
        return { handled: true, render: true };
      }
      return { handled: true };
    }

    return undefined;
  }
}
