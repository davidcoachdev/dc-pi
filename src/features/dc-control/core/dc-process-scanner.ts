import * as fs from "node:fs";
import * as path from "node:path";
import { execSync } from "node:child_process";

export type ProcessRole = "orchestrator" | "super_agent_86" | "super_agent_99" | "worker";

export interface RunningPiProcess {
  pid: number;
  cwd: string;
  projectName: string;
  isCurrent: boolean;
  role: ProcessRole;
  displayLabel: string;
  osState?: "running" | "sleeping" | "stopped" | "zombie";
}

export interface ParsedProcStat {
  comm: string;
  stateChar: string;
  osState: RunningPiProcess["osState"];
  ppid: number;
}

function parseLinuxProcessState(stateChar: string): RunningPiProcess["osState"] {
  switch (stateChar) {
    case "R": return "running";
    case "S":
    case "D": return "sleeping";
    case "T":
    case "t": return "stopped";
    case "Z": return "zombie";
    default: return "running";
  }
}

/**
 * Parsea de forma segura Linux `/proc/[pid]/stat`.
 * El campo `comm` va entre paréntesis `(...)` y puede contener espacios o paréntesis anidados,
 * por lo que se localiza el último `)` y solo se divide la porción posterior.
 */
export function parseProcStat(statRaw: string): ParsedProcStat | null {
  const firstParen = statRaw.indexOf("(");
  const lastParen = statRaw.lastIndexOf(")");
  if (firstParen === -1 || lastParen === -1 || lastParen <= firstParen) {
    return null;
  }

  const comm = statRaw.slice(firstParen + 1, lastParen);
  const remainder = statRaw.slice(lastParen + 1).trimStart();
  if (!remainder) {
    return null;
  }

  const fields = remainder.split(/\s+/);
  const stateChar = fields[0];
  if (!stateChar) {
    return null;
  }

  const parsedPpid = parseInt(fields[1] || "0", 10);
  const ppid = Number.isFinite(parsedPpid) ? parsedPpid : 0;

  return {
    comm,
    stateChar,
    osState: parseLinuxProcessState(stateChar),
    ppid,
  };
}

function classifyProcessRole(cwd: string, cmdline: string, isCurrent: boolean): { role: ProcessRole; displayLabel: string } {
  const normCwd = cwd.toLowerCase();
  const normCmd = cmdline.toLowerCase();

  // 1. Detectar Super-Agente #86
  if (normCmd.includes("dc-super-agente-86") || normCmd.includes("super_agent_86") || normCwd.includes("issue-16") || normCwd.includes("issue-86")) {
    const issueMatch = cwd.match(/issue-(\d+)/i);
    const label = issueMatch ? `🤖 Agente #86 (#${issueMatch[1]})` : "🤖 Agente #86";
    return { role: "super_agent_86", displayLabel: label };
  }

  // 2. Detectar Super-Agente #99 (Auditor)
  if (normCmd.includes("dc-super-agente-99") || normCmd.includes("super_agent_99") || normCwd.includes("issue-99")) {
    return { role: "super_agent_99", displayLabel: "🤖 Agente #99 (Auditor)" };
  }

  // 3. Detectar si corre dentro de un worktree aislado de un Issue
  if (normCwd.includes("worktrees") || normCwd.includes("ghissue") || normCwd.includes("/issue-")) {
    const issueMatch = cwd.match(/issue-(\d+)/i);
    const label = issueMatch ? `🤖 Worker Issue #${issueMatch[1]}` : "🤖 Worker Worktree";
    return { role: "worker", displayLabel: label };
  }

  // 4. Orquestador interactivo (sesión de usuario en un lab)
  const baseName = cwd ? path.basename(cwd) : "lab";
  const label = isCurrent ? `${baseName} (este)` : baseName;
  return { role: "orchestrator", displayLabel: label };
}

/**
 * Escanea y clasifica todos los procesos vivos de Pi en el sistema operativo (Debian/WSL Linux)
 * leyendo directamente desde /proc/<pid>.
 * Distingue de forma inteligente entre:
 * - Orquestadores interactivos (ej. dc-pi, lab-cli-proxy-api).
 * - Super-Agente #86 / #99.
 * - Workers en worktrees de issues.
 * - Procesos suspendidos (Ctrl+Z) vs activos.
 */
export function scanRunningPiProcesses(): RunningPiProcess[] {
  const results: RunningPiProcess[] = [];
  const currentPid = process.pid;

  // Estrategia 1: Leer /proc directamente (Linux nativo en <2ms)
  if (fs.existsSync("/proc")) {
    try {
      const pids = fs.readdirSync("/proc");
      const candidatePids = new Map<number, { ppid: number; comm: string; cmdline: string; cwd: string; osState: RunningPiProcess["osState"] }>();

      for (const entry of pids) {
        if (!/^\d+$/.test(entry)) continue;
        const pid = parseInt(entry, 10);
        const commPath = path.join("/proc", entry, "comm");
        const cmdlinePath = path.join("/proc", entry, "cmdline");
        const statPath = path.join("/proc", entry, "stat");
        const cwdLink = path.join("/proc", entry, "cwd");

        try {
          let isPi = false;
          let cmdline = "";

          if (fs.existsSync(commPath)) {
            const comm = fs.readFileSync(commPath, "utf-8").trim();
            if (comm === "pi" || comm.includes("pi-coding-agent")) {
              isPi = true;
            }
          }

          if (fs.existsSync(cmdlinePath)) {
            cmdline = fs.readFileSync(cmdlinePath, "utf-8");
            if (!isPi && (cmdline.includes("pi-coding-agent") || cmdline.split("\0")[0]?.endsWith("/pi"))) {
              isPi = true;
            }
          }

          if (isPi) {
            let cwd = "";
            try {
              cwd = fs.readlinkSync(cwdLink);
            } catch {
              cwd = process.cwd();
            }

            let osState: RunningPiProcess["osState"] = "running";
            let ppid = 0;
            if (fs.existsSync(statPath)) {
              try {
                const statRaw = fs.readFileSync(statPath, "utf-8");
                const parsed = parseProcStat(statRaw);
                if (parsed) {
                  osState = parsed.osState;
                  ppid = parsed.ppid;
                }
              } catch {}
            }

            candidatePids.set(pid, { ppid, comm: "pi", cmdline, cwd, osState });
          }
        } catch {
          // El proceso pudo terminar mientras se escaneaba
        }
      }

      // Filtrar subprocesos hijos de Pi (workers internos o helpers como pty/language-server)
      // Si el PPID de un proceso 'pi' es OTRO proceso 'pi' candidato, es un worker hijo interno,
      // no una sesión de terminal independiente.
      for (const [pid, data] of candidatePids.entries()) {
        if (candidatePids.has(data.ppid)) {
          // Es un hijo interno de otra sesión Pi ya contabilizada
          continue;
        }

        const isCurrent = pid === currentPid;
        const projectName = data.cwd ? path.basename(data.cwd) : `PID ${pid}`;
        const { role, displayLabel } = classifyProcessRole(data.cwd, data.cmdline, isCurrent);

        results.push({
          pid,
          cwd: data.cwd,
          projectName,
          isCurrent,
          role,
          displayLabel,
          osState: data.osState,
        });
      }

      if (results.length > 0) {
        // Ordenar: primero orquestadores activos, luego workers/super-agentes, y suspendidos al final
        return results.sort((a, b) => {
          if (a.isCurrent) return -1;
          if (b.isCurrent) return 1;
          if (a.osState === "stopped" && b.osState !== "stopped") return 1;
          if (b.osState === "stopped" && a.osState !== "stopped") return -1;
          return a.pid - b.pid;
        });
      }
    } catch {
      // Fallback a pgrep si /proc no permite readdir
    }
  }

  // Estrategia 2: Fallback mediante pgrep -x pi
  try {
    const stdout = execSync("pgrep -x pi 2>/dev/null", { encoding: "utf-8" }).trim();
    if (stdout) {
      const lines = stdout.split("\n");
      for (const line of lines) {
        const pid = parseInt(line.trim(), 10);
        if (isNaN(pid)) continue;

        let cwd = "";
        try {
          cwd = fs.readlinkSync(`/proc/${pid}/cwd`);
        } catch {
          cwd = process.cwd();
        }

        const isCurrent = pid === currentPid;
        const projectName = cwd ? path.basename(cwd) : `PID ${pid}`;
        const { role, displayLabel } = classifyProcessRole(cwd, "", isCurrent);

        results.push({
          pid,
          cwd,
          projectName,
          isCurrent,
          role,
          displayLabel,
          osState: "running",
        });
      }
    }
  } catch {}

  return results;
}
