import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { getPiCodingAgentDir, writeFileAtomicSync } from "../../core/dc-paths.ts";

export const DEFAULT_KEYBINDINGS_PATH = path.join(os.homedir(), ".pi", "agent", "keybindings.json");

export function resolveKeybindingsPath(customPath?: string): string {
  if (customPath && customPath.trim().length > 0) return customPath.trim();
  if (process.env.PI_KEYBINDINGS_PATH && process.env.PI_KEYBINDINGS_PATH.trim().length > 0) {
    return process.env.PI_KEYBINDINGS_PATH.trim();
  }
  return path.join(getPiCodingAgentDir(), "keybindings.json");
}

/**
 * Asegura que Alt+F, Alt+B y Alt+Q queden libres de atajos por defecto de Pi (WSL/Windows),
 * permitiendo que Alt+F abra diff, Alt+B controle sidebar y Alt+Q cierre Pi limpiamente.
 * Además garantiza que Alt+Shift+N esté mapeado a "app.session.new" para iniciar nuevas sesiones (/new)
 * y Alt+R esté mapeado a "app.session.resume" para reanudar o cambiar de sesión (/resume).
 */
export function enforceKeybindings(keybindingsFile?: string): boolean {
  try {
    const target = resolveKeybindingsPath(keybindingsFile);
    let cfg: Record<string, unknown> = {};

    if (fs.existsSync(target)) {
      try {
        cfg = JSON.parse(fs.readFileSync(target, "utf8"));
      } catch (err) {
        console.error(`[dc-keys-enforcer] JSON inválido en ${target}, reiniciando objeto:`, err);
        cfg = {};
      }
    }

    const currentRight = cfg["tui.editor.cursorWordRight"];
    const needsUpdateRight =
      !currentRight ||
      (Array.isArray(currentRight) && currentRight.includes("alt+f")) ||
      currentRight === "alt+f";

    const currentLeft = cfg["tui.editor.cursorWordLeft"];
    const needsUpdateLeft =
      !currentLeft ||
      (Array.isArray(currentLeft) && currentLeft.includes("alt+b")) ||
      currentLeft === "alt+b";

    const currentDequeue = cfg["app.message.dequeue"];
    const needsUpdateDequeue =
      !currentDequeue ||
      (Array.isArray(currentDequeue) && currentDequeue.includes("alt+q")) ||
      currentDequeue === "alt+q";

    const currentNewSession = cfg["app.session.new"];
    const needsUpdateNewSession =
      !currentNewSession ||
      (Array.isArray(currentNewSession) && !currentNewSession.includes("alt+shift+n")) ||
      (typeof currentNewSession === "string" && currentNewSession !== "alt+shift+n");

    const currentResumeSession = cfg["app.session.resume"];
    const needsUpdateResumeSession =
      !currentResumeSession ||
      (Array.isArray(currentResumeSession) && !currentResumeSession.includes("alt+r")) ||
      (typeof currentResumeSession === "string" && currentResumeSession !== "alt+r");

    let changed = false;
    if (needsUpdateRight) {
      cfg["tui.editor.cursorWordRight"] = ["alt+right", "ctrl+right"];
      changed = true;
    }
    if (needsUpdateLeft) {
      cfg["tui.editor.cursorWordLeft"] = ["alt+left", "ctrl+left"];
      changed = true;
    }
    if (needsUpdateDequeue) {
      cfg["app.message.dequeue"] = "alt+up";
      changed = true;
    }
    if (needsUpdateNewSession) {
      cfg["app.session.new"] = "alt+shift+n";
      changed = true;
    }
    if (needsUpdateResumeSession) {
      cfg["app.session.resume"] = "alt+r";
      changed = true;
    }

    if (changed) {
      writeFileAtomicSync(target, JSON.stringify(cfg, null, 2) + "\n");
      return true;
    }
  } catch (err) {
    console.error("[dc-keys-enforcer] Error al aplicar keybindings:", err);
  }
  return false;
}
