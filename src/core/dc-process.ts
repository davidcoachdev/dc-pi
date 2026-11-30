/**
 * dc-process.ts — Utilidades puras de verificación de procesos del OS (Directiva 1).
 *
 * Cero imports de Pi o pi-tui; únicamente módulos nativos de Node.js.
 */

import * as fs from "node:fs";

/**
 * Extrae el carácter de estado de proceso desde `/proc/<pid>/stat` en Linux.
 *
 * Usa `lastIndexOf(")")` en lugar de dividir por espacios porque el campo `comm`
 * puede contener espacios e incluso paréntesis anidados, p.ej.:
 * `1234 (my worker (v2)) Z 1 ...`
 */
export function parseLinuxProcStatState(statRaw: string): string | undefined {
  if (typeof statRaw !== "string" || statRaw.length === 0) return undefined;
  const lastParen = statRaw.lastIndexOf(")");
  if (lastParen < 0) return undefined;
  const rest = statRaw.slice(lastParen + 1).trimStart();
  if (rest.length === 0) return undefined;
  return rest.charAt(0);
}

/**
 * Indica si un contenido de `/proc/<pid>/stat` corresponde a un proceso vivo
 * (descarta procesos Zombie `'Z'` y Dead `'X'`/`'x'`).
 */
export function isLinuxProcStatAlive(statRaw: string): boolean {
  const stateChar = parseLinuxProcStatState(statRaw);
  return stateChar !== "Z" && stateChar !== "X" && stateChar !== "x";
}

/**
 * Comprueba si un proceso sigue vivo en el sistema operativo sin enviarle señal destructiva.
 *
 * - Rechaza valores no enteros o `<= 0` (jamás invoca `process.kill(0, 0)` ni `process.kill(-1, 0)`).
 * - Trata `EPERM` como vivo y `ESRCH` como muerto.
 * - En Linux inspecciona `/proc/<pid>/stat` para descartar procesos Zombie (`'Z'`) o Dead (`'X'`).
 */
export function isProcessAlive(pid: number | undefined | null): boolean {
  if (typeof pid !== "number" || !Number.isInteger(pid) || pid <= 0) {
    return false;
  }

  try {
    process.kill(pid, 0);
  } catch (error: unknown) {
    const code =
      error && typeof error === "object" && "code" in error
        ? (error as { code?: unknown }).code
        : undefined;
    if (code !== "EPERM") {
      return false;
    }
  }

  if (process.platform === "linux") {
    const statPath = `/proc/${pid}/stat`;
    try {
      const statRaw = fs.readFileSync(statPath, "utf8");
      if (!isLinuxProcStatAlive(statRaw)) {
        return false;
      }
    } catch (error: unknown) {
      const code =
        error && typeof error === "object" && "code" in error
          ? (error as { code?: unknown }).code
          : undefined;
      if ((code === "ENOENT" || code === "ESRCH") && fs.existsSync("/proc")) {
        return false;
      }
      // EACCES/EPERM (p.ej. hidepid) o entornos sin /proc: confiar en process.kill(pid, 0)
    }
  }

  return true;
}
