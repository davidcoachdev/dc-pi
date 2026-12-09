import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { classifyShellCommand, classifyNativeToolScan, classifyPtcCode, GUARDED_TOOLS } from "./dc-scan-guard.ts";
import { globalAntiLoopGuard } from "./dc-anti-loop-guard.ts";
import { dcConflictGuard } from "../dc-agents/daemon/dc-conflict-guard.ts";
import { evaluateSkillContentOrCommand } from "./dc-skill-guard.ts";
import { evaluateCommandForTyposquatting } from "./dc-typosquat-guard.ts";
export * from "./dc-spill-guard.ts";
export * from "./dc-anti-loop-guard.ts";
export * from "./dc-skill-guard.ts";
export * from "./dc-typosquat-guard.ts";

interface PiToolCallEvent {
  toolName?: string;
  input?: Record<string, unknown>;
  args?: Record<string, unknown>;
}

interface PiToolCallResult {
  block: true;
  reason: string;
}

export function handleToolCall(event: PiToolCallEvent): PiToolCallResult | undefined {
  try {
    if (!event || typeof event.toolName !== "string") return undefined;
    if (!GUARDED_TOOLS.has(event.toolName)) return undefined;

    const rawInput = event.input ?? event.args;

    // 1. Verificación para herramientas shell (bash, sh)
    if (event.toolName === "bash" || event.toolName === "shell" || event.toolName === "sh") {
      const command = rawInput?.command;
      const decision = classifyShellCommand(command);
      if (decision.block && decision.reason) {
        return { block: true, reason: decision.reason };
      }
      if (typeof command === "string") {
        const typoDecision = evaluateCommandForTyposquatting(command);
        if (typoDecision.block && typoDecision.reason) {
          return { block: true, reason: typoDecision.reason };
        }
        const skillDecision = evaluateSkillContentOrCommand(event.toolName, undefined, command);
        if (skillDecision.block && skillDecision.reason) {
          return { block: true, reason: skillDecision.reason };
        }
      }
    }

    // 2. Verificación para herramientas nativas de lectura y búsqueda (read, grep, find)
    if (event.toolName === "grep" || event.toolName === "find" || event.toolName === "read") {
      const decision = classifyNativeToolScan(event.toolName, rawInput);
      if (decision.block && decision.reason) {
        return { block: true, reason: decision.reason };
      }
    }

    // 2b. Verificación para ejecución programática PTC (dc_ptc_run)
    if (event.toolName === "dc_ptc_run") {
      const cwd = typeof rawInput?.cwd === "string" ? rawInput.cwd : process.cwd();
      const decision = classifyPtcCode(rawInput?.code, cwd);
      if (decision.block && decision.reason) {
        return { block: true, reason: decision.reason };
      }
      if (typeof rawInput?.code === "string") {
        const skillDecision = evaluateSkillContentOrCommand(event.toolName, undefined, rawInput.code);
        if (skillDecision.block && skillDecision.reason) {
          return { block: true, reason: skillDecision.reason };
        }
      }
    }

    // 3. Verificación de credenciales/raíz y Conflicto de Archivos Reservados (edit, write)
    if (event.toolName === "edit" || event.toolName === "write") {
      const scanDecision = classifyNativeToolScan(event.toolName, rawInput);
      if (scanDecision.block && scanDecision.reason) {
        return { block: true, reason: scanDecision.reason };
      }

      const targetPath = (rawInput?.path || rawInput?.file || rawInput?.filePath) as string;
      if (typeof targetPath === "string") {
        const conflict = dcConflictGuard.checkFileConflict(targetPath);
        if (conflict) {
          return {
            block: true,
            reason: `dc-conflict-guard: el archivo '${targetPath}' está reservado temporalmente por el subagente en background del ${conflict.taskTitle} (${conflict.taskId}). Espera a que finalice o libéralo antes de editarlo.`,
          };
        }

        const payload = (rawInput?.content || rawInput?.newText || (Array.isArray(rawInput?.edits) ? JSON.stringify(rawInput.edits) : undefined)) as string | undefined;
        if (typeof payload === "string") {
          const skillDecision = evaluateSkillContentOrCommand(event.toolName, targetPath, payload);
          if (skillDecision.block && skillDecision.reason) {
            return { block: true, reason: skillDecision.reason };
          }
        }
      }
    }

    // 4. Detector de bucles y repetición infinita (Anti-Loop Guard de DeepSeek)
    const loopDecision = globalAntiLoopGuard.evaluate(event.toolName, rawInput);
    if (!loopDecision.allow && loopDecision.warning) {
      return { block: true, reason: loopDecision.warning };
    }

    return undefined;
  } catch {
    return undefined;
  }
}

export function dcScanGuardExtension(pi: ExtensionAPI): void {
  try {
    if (!pi || typeof pi.on !== "function") return;
    pi.on("tool_call", (event) => handleToolCall(event as PiToolCallEvent));
  } catch {
    // Guard registration must never break Pi
  }
}

export default dcScanGuardExtension;
