/**
 * src/features/dc-triage/tools/dc-triage-tools.ts — Herramienta `dc_triage_evaluate` expuesta a Pi.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { evaluateDcTriage } from "../core/dc-triage-evaluator.ts";
import type { DcTriageRequest } from "../types.ts";

export function registerDcTriageTools(pi: ExtensionAPI): void {
  pi.registerTool({
    name: "dc_triage_evaluate",
    label: "DC Triage Classifier",
    description:
      "Evalúa y clasifica cualquier requerimiento o tarea bajo el protocolo DC Triage (Step 0 Right-Sizing y Sala de Emergencias). Determina si debe resolverse en CÓDIGO VERDE (Inline en orquestador sin burocracia), CÓDIGO AMARILLO (Cirugía Menor / Incremento Vertical / EGM-Lite con worker confinado y TDD) o CÓDIGO ROJO (Quirófano Mayor / ODD Large Path con especificación formal y revisión Goldfish).",
    parameters: {
      type: "object",
      properties: {
        task: {
          type: "string",
          description: "Descripción concreta del requerimiento, bugfix o funcionalidad a clasificar.",
        },
        filesTouchedEstimate: {
          type: "number",
          description: "Estimación del número de archivos que se verán afectados.",
        },
        touchesSecurityOrAuth: {
          type: "boolean",
          description: "Si afecta autenticación, credenciales, tokens, permisos o reglas OWASP.",
        },
        touchesDatabaseMigration: {
          type: "boolean",
          description: "Si involucra migraciones de datos, cambios de schema o alteración de tablas.",
        },
        touchesPublicContracts: {
          type: "boolean",
          description: "Si modifica o rompe interfaces públicas, flags de CLI o contratos consumidos por terceros.",
        },
        touchesConcurrencyOrSLO: {
          type: "boolean",
          description: "Si introduce concurrencia, colas, bloqueos o riesgos de SLO.",
        },
        hasDesignAmbiguity: {
          type: "boolean",
          description: "Si existen preguntas abiertas de producto o decisiones no resueltas.",
        },
        isReadOnlyOrInquiry: {
          type: "boolean",
          description: "Si es estrictamente una consulta explicativa, búsqueda o inspección sin mutación.",
        },
        context: {
          type: "string",
          description: "Contexto técnico adicional o rutas de archivos.",
        },
      },
      required: ["task"],
    } as any,
    async execute(_id, params: any, _signal, _onUpdate, _ctx): Promise<any> {
      const task = params?.task?.trim();
      if (!task) {
        return {
          content: [{ type: "text", text: "❌ Parámetro requerido faltante: 'task' no puede estar vacío." }],
          details: { error: "Missing task" },
          isError: true,
        };
      }

      const request: DcTriageRequest = {
        task,
        filesTouchedEstimate: params.filesTouchedEstimate,
        touchesSecurityOrAuth: params.touchesSecurityOrAuth,
        touchesDatabaseMigration: params.touchesDatabaseMigration,
        touchesPublicContracts: params.touchesPublicContracts,
        touchesConcurrencyOrSLO: params.touchesConcurrencyOrSLO,
        hasDesignAmbiguity: params.hasDesignAmbiguity,
        isReadOnlyOrInquiry: params.isReadOnlyOrInquiry,
        context: params.context,
      };

      const verdict = evaluateDcTriage(request);

      const emoji = verdict.code === "GREEN" ? "🟢" : verdict.code === "YELLOW" ? "🟡" : "🔴";
      const lines = [
        `### ${emoji} DC Triage Verdict: ${verdict.title}`,
        `**Código:** \`${verdict.code}\` | **Ruta:** \`${verdict.executionPath}\``,
        `\n**📋 Razones y Señales:**`,
        ...verdict.reasons.map((r) => `- ${r}`),
        `\n**🛡️ Parámetros de Control:**`,
        `- Superficies Confinadas Requeridas: ${verdict.boundedSurfacesRequired ? "Sí (## Allowed edit surfaces obligatorio)" : "No"}`,
        `- Requiere Documento de Spec (ODD): ${verdict.requiresSpecDoc ? "Sí (odd/tasks/<feature>.md u openspec/)" : "No"}`,
        `- Aprobación Humana Previa: ${verdict.requiresHumanApproval ? "Sí (Gate innegociable antes del código)" : "No (Proceder con tests)"}`,
      ];

      if (verdict.recommendedArchetype) {
        lines.push(`- Arquetipo Recomendado: \`${verdict.recommendedArchetype}\``);
      }

      lines.push(`\n**Bloque de Resumen para el Hilo:**\n${verdict.summaryBlock}`);

      return {
        content: [{ type: "text", text: lines.join("\n") }],
        details: verdict,
      };
    },
  });
}
