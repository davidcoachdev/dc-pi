/**
 * src/features/dc-triage/dc-triage.ts — Extensión principal de DC Studio para DC Triage.
 */

import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { registerDcTriageTools } from "./tools/dc-triage-tools.ts";
import { evaluateDcTriage } from "./core/dc-triage-evaluator.ts";

export function dcTriageExtension(pi: ExtensionAPI): void {
  // 1. Registrar herramientas agénticas
  registerDcTriageTools(pi);

  // 2. Registrar comando canónico /dc-triage
  pi.registerCommand("dc-triage", {
    description: "Evalúa una tarea bajo el protocolo DC Triage (Sala de Emergencias / Right-Sizing: VERDE, AMARILLO, ROJO).",
    handler: async (args: string | undefined, ctx: ExtensionContext) => {
      const task = (args ?? "").trim();

      if (!task) {
        ctx.ui?.notify?.("Uso: /dc-triage <descripción de la tarea o requerimiento>", "warning");
        return;
      }

      const verdict = evaluateDcTriage({ task });

      const notifyType = verdict.code === "GREEN" ? "info" : verdict.code === "YELLOW" ? "warning" : "error";
      ctx.ui?.notify?.(`[DC Triage: ${verdict.code}] ${verdict.title} -> ${verdict.executionPath}`, notifyType as any);

      // Si está disponible el método de inserción o respuesta en chat, mostrar el resumen
      if (typeof (ctx as any)?.reply === "function") {
        (ctx as any).reply(verdict.summaryBlock);
      }
    },
  });
}

export default dcTriageExtension;
