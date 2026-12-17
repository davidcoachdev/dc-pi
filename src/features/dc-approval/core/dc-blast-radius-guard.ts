/**
 * dc-blast-radius-guard.ts — Evaluador determinista de riesgo por Blast-Radius para compuertas HITL.
 *
 * Clasifica cualquier acción o llamada a herramienta en 3 niveles de riesgo (Verde/Amarillo/Rojo):
 * - LOW (Verde): Operaciones de solo lectura, tests o docs. 100% autónomas sin fricción.
 * - MEDIUM (Amarillo): Modificación de código fuente o scripts. Requiere registro/aprobación ágil.
 * - CRITICAL (Rojo): Configs protegidas (.env, package.json), comandos destructivos o push forzado.
 *                     Freno Manual innegociable vía dc_takeover_request.
 *
 * Cumple con la Directiva 1 de DC Studio (cero dependencias de Pi).
 */

export type DcRiskLevel = "low" | "medium" | "critical";

export interface DcActionAssessmentTarget {
  toolName: string;
  command?: string;
  files?: string[];
  branch?: string;
}

export interface DcRiskAssessmentResult {
  riskLevel: DcRiskLevel;
  requiresTakeover: boolean;
  requiresApproval: boolean;
  reasons: string[];
}

/**
 * Archivos de configuración y secretos protegidos bajo la Directiva 8 de DC Studio.
 */
export const DC_PROTECTED_CONFIG_PATTERNS: RegExp[] = [
  /^\.env(\..+)?$/i,
  /^package\.json$/i,
  /^package-lock\.json$/i,
  /^pnpm-lock\.yaml$/i,
  /^bun\.lockb?$/i,
  /^yarn\.lock$/i,
  /^tsconfig(\..+)?\.json$/i,
  /\.github\/workflows\/.+\.ya?ml$/i,
  /\.(pem|key|cert|p12)$/i,
];

/**
 * Comandos de shell destructivos de riesgo crítico.
 */
export const DC_DESTRUCTIVE_COMMAND_PATTERNS: RegExp[] = [
  /\brm\s+(-[a-zA-Z]*r[a-zA-Z]*\s+|--recursive\s+)(\/|~|\.|\*)/,
  /\bgit\s+push\s+.*(--force|-f)\b/,
  /\bgit\s+reset\s+--hard\b/,
  /\bgit\s+clean\s+(-[a-zA-Z]*f[a-zA-Z]*)/,
  /\b(drop\s+database|drop\s+table|truncate\s+table)\b/i,
];

/**
 * Herramientas intrínsecamente de solo lectura.
 */
const READ_ONLY_TOOLS = new Set<string>([
  "read",
  "grep",
  "find",
  "dc_codegraph_status",
  "dc_codegraph_node",
  "dc_codegraph_impact",
  "dc_codegraph_explore",
  "dc_web_search",
  "dc_web_fetch",
  "dc_sentinel_recall",
  "dc_grounding_audit",
  "dc_subagent_inbox_list",
  "dc_subagent_inbox_get",
  "dc_services_list",
  "dc_service_status",
  "dc_service_logs",
]);

/**
 * Evalúa deterministamente el nivel de riesgo de una acción propuesta.
 */
export function evaluateBlastRadius(target: DcActionAssessmentTarget): DcRiskAssessmentResult {
  const reasons: string[] = [];
  let isCritical = false;
  let isMedium = false;

  const tool = target.toolName.trim().toLowerCase();

  // 1. Verificación de rama protegida (Directiva 3: Git Branching Workflow)
  if (target.branch && (target.branch === "main" || target.branch === "master")) {
    if (tool === "write" || tool === "edit" || (tool === "bash" && target.command && !target.command.startsWith("git checkout"))) {
      isCritical = true;
      reasons.push(`Modificación directa en rama protegida '${target.branch}' prohibida por protocolo estricto.`);
    }
  }

  // 2. Verificación de archivos protegidos (Directiva 8: Configuration Lock)
  if (target.files && target.files.length > 0) {
    for (const file of target.files) {
      const normalizedPath = file.replace(/\\/g, "/").replace(/^\.\//, "");
      const fileName = normalizedPath.split("/").pop() || "";

      for (const pattern of DC_PROTECTED_CONFIG_PATTERNS) {
        if (pattern.test(fileName) || pattern.test(normalizedPath)) {
          isCritical = true;
          reasons.push(`Acceso o modificación a archivo protegido por Directiva 8: '${normalizedPath}'.`);
          break;
        }
      }

      // Si no es crítico, evaluar si es código fuente (medio) o test/doc (bajo)
      if (!isCritical) {
        if (
          normalizedPath.startsWith("src/") ||
          normalizedPath.startsWith("lib/") ||
          normalizedPath.startsWith("app/")
        ) {
          isMedium = true;
          reasons.push(`Modificación de código fuente en '${normalizedPath}'.`);
        }
      }
    }
  }

  // 3. Verificación de comandos de shell destructivos
  if (tool === "bash" && target.command) {
    const cmd = target.command.trim();

    for (const pattern of DC_DESTRUCTIVE_COMMAND_PATTERNS) {
      if (pattern.test(cmd)) {
        isCritical = true;
        reasons.push(`Comando con impacto destructivo detectado: '${cmd}'.`);
        break;
      }
    }

    // Comandos de instalación de dependencias nuevas (Riesgo medio)
    if (!isCritical && /\b(npm\s+i(nstall)?\s+[a-zA-Z@]|pnpm\s+add\s+[a-zA-Z@]|bun\s+add\s+[a-zA-Z@])\b/.test(cmd)) {
      isMedium = true;
      reasons.push(`Instalación de nueva dependencia en lockfile: '${cmd}'.`);
    }
  }

  // 4. Si la herramienta es de solo lectura y no hay factores críticos
  if (READ_ONLY_TOOLS.has(tool) && !isCritical) {
    return {
      riskLevel: "low",
      requiresTakeover: false,
      requiresApproval: false,
      reasons: reasons.length > 0 ? reasons : ["Operación segura de solo lectura."],
    };
  }

  // 5. Determinar veredicto final
  if (isCritical) {
    return {
      riskLevel: "critical",
      requiresTakeover: true,
      requiresApproval: true,
      reasons,
    };
  }

  if (isMedium || tool === "write" || tool === "edit") {
    return {
      riskLevel: "medium",
      requiresTakeover: false,
      requiresApproval: true,
      reasons: reasons.length > 0 ? reasons : ["Modificación controlada de superficies de código."],
    };
  }

  return {
    riskLevel: "low",
    requiresTakeover: false,
    requiresApproval: false,
    reasons: reasons.length > 0 ? reasons : ["Operación de bajo impacto sin riesgo estructural."],
  };
}
