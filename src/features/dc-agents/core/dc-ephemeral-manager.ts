/**
 * dc-ephemeral-manager.ts — Gestor del Ciclo de Vida de Subagentes Efímeros (Fresh Context Loop).
 *
 * Crea dinámicamente definiciones transitorias de agentes, arrienda unidades de la Flota de Taxis,
 * aísla herramientas mediante presets y limpia todo rastro al finalizar (cero suciedad en disco).
 * Cumple con la Directiva 1 (cero dependencias de Pi) y Directiva 2 (aislado en dc-studio/).
 */

import * as fs from "node:fs";
import * as path from "node:path";
import * as os from "node:os";
import { randomUUID } from "node:crypto";
import type {
  DcEphemeralTaskOptions,
  DcReasoningEffort,
  DcTaxiTripRecord,
  DcAgentArchetype,
  DcArchetypeDefinition,
  DcGrantedScope,
} from "./dc-ephemeral-types.ts";
import {
  DC_TOOL_PRESETS,
  DC_TOOL_BRICKS,
  DC_TOOL_BRICK_GUIDELINES,
  DC_BEHAVIOR_BRICKS,
  DC_AGENT_ARCHETYPES,
  DC_ARCHETYPE_ALIASES,
} from "./dc-ephemeral-types.ts";
import { leaseTaxi, releaseTaxi } from "./dc-taxi-dispatcher.ts";
import { calibrateEffortForTask, loadDcAgentsConfig, resolveExecutionModel } from "./dc-effort-policy.ts";
import { recordTaxiTrip } from "./dc-taxi-history.ts";
import { appendTaxiLog } from "./dc-taxi-logger.ts";

function getAgentsDirectory(): string {
  return path.join(os.homedir(), ".pi", "agent", "agents");
}

export interface EphemeralAgentLaunchPlan {
  ephemeralId: string;
  agentName: string;
  agentFilePath: string;
  leasedAccount: string;
  fullModelRef: string;
  effectiveEffort: DcReasoningEffort;
  tools: string[];
  mode: "task" | "background";
  plate?: string;
}

export interface AssembledLegoPlan {
  tools: string[];
  directives: string[];
  archetype?: DcAgentArchetype;
  recommendedModel?: string;
  defaultEffort?: DcReasoningEffort;
}

/**
 * Motor de Ensamblaje de Legos (Lego Assembler):
 * Compone de forma determinista el toolset y las directivas de comportamiento
 * a partir de un Arquetipo Canónico o de bloques individuales (toolBricks + behaviorBricks).
 */
export function assembleLegoAgentPlan(options: DcEphemeralTaskOptions): AssembledLegoPlan {
  // 1. Resolver Arquetipo Canónico si fue solicitado (normalizando alias al canónico dc-*)
  const canonicalArchetype = options.archetype
    ? (DC_ARCHETYPE_ALIASES[options.archetype] || options.archetype)
    : undefined;

  let archetypeDef: DcArchetypeDefinition | undefined;
  if (canonicalArchetype && DC_AGENT_ARCHETYPES[canonicalArchetype]) {
    archetypeDef = DC_AGENT_ARCHETYPES[canonicalArchetype];
  }

  // Comprobar si se proporcionó una receta explícita (bloques de herramientas o herramientas directas)
  const hasExplicitRecipe =
    (Array.isArray(options.toolBricks) && options.toolBricks.length > 0) ||
    (Array.isArray(options.tools) && options.tools.length > 0) ||
    Boolean(options.toolPreset && DC_TOOL_PRESETS[options.toolPreset]);

  // Si se solicitó un arquetipo inexistente sin proporcionar receta explícita, se rechaza tajantemente.
  // En DC Studio no se asume nada por defecto: si la receta no está en la carta, el orquestador debe crearla.
  if (options.archetype && !archetypeDef && !hasExplicitRecipe) {
    const available = Object.keys(DC_AGENT_ARCHETYPES).join(", ");
    throw new Error(
      `El arquetipo "${options.archetype}" no existe en el catálogo. En DC Studio no se asume nada por defecto. ` +
      `Para crear un subagente con un rol nuevo debes definir su receta explícita especificando 'toolBricks' ` +
      `(ej: ['fs-read', 'web-search']) y 'behaviorBricks' (ej: ['read-only-analyst']), o utilizar un arquetipo canónico registrado: [${available}].`
    );
  }

  // 2. Resolver herramientas aisladas
  const toolSet = new Set<string>();

  // Si hay arquetipo, incorporar sus toolBricks y extraTools
  if (archetypeDef) {
    for (const brick of archetypeDef.toolBricks) {
      const tools = DC_TOOL_BRICKS[brick];
      if (tools) {
        for (const t of tools) toolSet.add(t);
      }
    }
    if (archetypeDef.extraTools) {
      for (const t of archetypeDef.extraTools) toolSet.add(t);
    }
  }

  // Incorporar toolBricks explícitos
  if (options.toolBricks && Array.isArray(options.toolBricks)) {
    for (const brick of options.toolBricks) {
      const tools = DC_TOOL_BRICKS[brick];
      if (tools) {
        for (const t of tools) toolSet.add(t);
      }
    }
  }

  // Incorporar preset retrocompatible si existe
  if (options.toolPreset && DC_TOOL_PRESETS[options.toolPreset]) {
    for (const t of DC_TOOL_PRESETS[options.toolPreset]) {
      toolSet.add(t);
    }
  }

  // Incorporar lista explícita de herramientas
  if (options.tools && Array.isArray(options.tools)) {
    for (const t of options.tools) {
      toolSet.add(t);
    }
  }

  // Si grantedScope restringe a solo lectura, depurar herramientas de mutación
  if (options.grantedScope?.readOnly) {
    toolSet.delete("edit");
    toolSet.delete("write");
  }

  // Fallback si no hay herramientas
  if (toolSet.size === 0) {
    toolSet.add("read");
  }

  // 3. Resolver Directivas de Comportamiento (Behavior Bricks)
  const directiveSet = new Set<string>();

  // Directivas universales mínimas
  directiveSet.add("Usa exclusivamente las herramientas asignadas en tu toolset.");
  directiveSet.add("No supongas información no provista. Si necesitas una consulta externa al padre, usa subagent_parent_message con kind: 'query'.");

  // Inyectar directivas de alcance Zero-Trust si están presentes
  if (options.grantedScope?.readOnly) {
    directiveSet.add("[Zero-Trust Scope] Modo estrictamente readOnly: prohibida cualquier mutación de archivos o configuraciones.");
  }
  if (options.grantedScope?.paths?.length) {
    directiveSet.add(`[Zero-Trust Scope] Superficie de lectura/trabajo autorizada: ${options.grantedScope.paths.join(", ")}.`);
  }
  if (options.grantedScope?.forbiddenPaths?.length) {
    directiveSet.add(`[Zero-Trust Scope] Rutas estrictamente prohibidas: ${options.grantedScope.forbiddenPaths.join(", ")}.`);
  }

  // Inyectar guías operativas concisas de las herramientas asignadas (Lego Tool Guidelines)
  const activeBricks = new Set<string>();
  if (archetypeDef) {
    for (const b of archetypeDef.toolBricks) activeBricks.add(b);
  }
  if (options.toolBricks && Array.isArray(options.toolBricks)) {
    for (const b of options.toolBricks) activeBricks.add(b);
  }
  for (const brick of activeBricks) {
    const guideline = (DC_TOOL_BRICK_GUIDELINES as Record<string, string>)[brick];
    if (guideline) {
      directiveSet.add(`[Tool: ${brick}] ${guideline}`);
    }
  }

  // Si hay arquetipo, incorporar sus behaviorBricks
  if (archetypeDef) {
    for (const brick of archetypeDef.behaviorBricks) {
      const text = DC_BEHAVIOR_BRICKS[brick];
      if (text) directiveSet.add(text);
    }
  }

  // Incorporar behaviorBricks explícitos
  if (options.behaviorBricks && Array.isArray(options.behaviorBricks)) {
    for (const brick of options.behaviorBricks) {
      const text = DC_BEHAVIOR_BRICKS[brick];
      if (text) directiveSet.add(text);
    }
  }

  // Asegurar siempre contrato de artefacto, directiva de texto visible y búsqueda acotada anti-hang
  directiveSet.add(DC_BEHAVIOR_BRICKS["artifact-contract"]);
  directiveSet.add(DC_BEHAVIOR_BRICKS["non-empty-response"]);
  directiveSet.add(DC_BEHAVIOR_BRICKS["scoped-search"]);

  return {
    tools: Array.from(toolSet),
    directives: Array.from(directiveSet),
    archetype: canonicalArchetype || options.archetype,
    recommendedModel: archetypeDef?.recommendedModel,
    defaultEffort: archetypeDef?.defaultEffort,
  };
}

/**
 * Deriva un slug semántico conciso y amigable para el usuario basado en el arquetipo, rol o tarea.
 * Ejemplo: 'dc-sub-search-a1b2', 'dc-sub-verify-c3d4', 'dc-sub-security-e5f6'.
 */
export function deriveSemanticSubagentName(
  options: DcEphemeralTaskOptions,
  hash: string = randomUUID().slice(0, 6),
): string {
  const shortHash = hash.slice(0, 6);

  // 1. Derivar por Arquetipo
  if (options.archetype) {
    const arch = String(options.archetype).toLowerCase();
    if (arch.includes("discovery") || arch.includes("scout")) return `dc-sub-discovery-${shortHash}`;
    if (arch.includes("planning") || arch.includes("planner")) return `dc-sub-plan-${shortHash}`;
    if (arch.includes("apply") || arch.includes("worker")) return `dc-sub-worker-${shortHash}`;
    if (arch.includes("verify") || arch.includes("verifier")) return `dc-sub-verify-${shortHash}`;
    if (arch.includes("researcher") || arch.includes("search")) return `dc-sub-search-${shortHash}`;
    if (arch.includes("lens") || arch.includes("risk") || arch.includes("resilience")) return `dc-sub-lens-${shortHash}`;
    if (arch.includes("security") || arch.includes("owasp")) return `dc-sub-security-${shortHash}`;
    if (arch.includes("api")) return `dc-sub-api-${shortHash}`;
    if (arch.includes("news")) return `dc-sub-news-${shortHash}`;
    if (arch.includes("ui") || arch.includes("browser")) return `dc-sub-ui-${shortHash}`;
    if (arch.includes("media") || arch.includes("audio") || arch.includes("youtube")) return `dc-sub-media-${shortHash}`;
    if (arch.includes("service")) return `dc-sub-services-${shortHash}`;
    if (arch.includes("smoke")) return `dc-sub-smoke-${shortHash}`;
  }

  // 2. Derivar por Preset de herramientas
  if (options.toolPreset) {
    const preset = String(options.toolPreset).toLowerCase();
    if (preset === "research" || preset === "docs") return `dc-sub-search-${shortHash}`;
    if (preset === "verifier") return `dc-sub-verify-${shortHash}`;
    if (preset === "worker") return `dc-sub-worker-${shortHash}`;
    if (preset === "browser") return `dc-sub-ui-${shortHash}`;
    if (preset === "youtube" || preset === "audio") return `dc-sub-media-${shortHash}`;
    if (preset === "api") return `dc-sub-api-${shortHash}`;
    if (preset === "services") return `dc-sub-services-${shortHash}`;
    if (preset === "scout") return `dc-sub-discovery-${shortHash}`;
  }

  // 3. Derivar por Rol explícito
  if (options.role) {
    const r = options.role.toLowerCase().replace(/[^a-z0-9]/g, "-").replace(/^-+|-+$/g, "");
    const cleanRole = r.replace(/^dc-sub-|^dc-ephem-|^dc-/, "").slice(0, 12);
    if (cleanRole) return `dc-sub-${cleanRole}-${shortHash}`;
  }

  // 4. Derivar heurísticamente de palabras clave en la tarea
  const t = options.task.toLowerCase();
  if (/investig|busc|search|find|revisar.*repo|averigua/i.test(t)) return `dc-sub-search-${shortHash}`;
  if (/verific|audit|comprob|test|check/i.test(t)) return `dc-sub-verify-${shortHash}`;
  if (/seguridad|vulnerab|owasp|token|secret/i.test(t)) return `dc-sub-security-${shortHash}`;
  if (/endpoint|swagger|graphql|rest|api/i.test(t)) return `dc-sub-api-${shortHash}`;
  if (/arregl|fix|implement|escrib|modific|crea/i.test(t)) return `dc-sub-worker-${shortHash}`;

  // Fallback estándar
  return `dc-sub-task-${shortHash}`;
}

/**
 * Expresión canónica para detectar el encabezado de superficies permitidas.
 */
export const ALLOWED_EDIT_SURFACES_REGEX = /^## Allowed edit surfaces[ \t]*$/im;

export interface BoundedWriterValidationResult {
  valid: boolean;
  surfaces?: string[];
  reason?: string;
}

/**
 * Compuerta de Admisión Bounded (Bounded Writer Admission Gate):
 * Valida que cualquier subagente con permisos de escritura contenga explícitamente
 * el bloque delimitado '## Allowed edit surfaces' para evitar derivas de código.
 */
export function validateBoundedWriterAdmission(
  task: string,
  seedContext?: string,
  tools?: string[],
  grantedScope?: DcGrantedScope,
): BoundedWriterValidationResult {
  const hasMutationTools = tools?.some((t) => t === "write" || t === "edit" || t === "bash");
  if (!hasMutationTools) {
    return { valid: true };
  }

  // Si grantedScope está configurado como readOnly y tiene herramientas de mutación
  if (grantedScope?.readOnly && tools?.some((t) => t === "write" || t === "edit")) {
    return {
      valid: false,
      reason:
        "Error de Admisión de Scope (DC Studio): El subagente tiene un 'grantedScope' de solo lectura (readOnly: true) pero posee herramientas de mutación ('write'/'edit').",
    };
  }

  const combined = `${task}\n\n${seedContext || ""}`;
  let surfaces: string[] = [];
  const match = combined.match(ALLOWED_EDIT_SURFACES_REGEX);

  if (!match || match.index === undefined) {
    // Si no hay encabezado en el texto pero se proveyó grantedScope.paths válido, adoptarlo automáticamente
    if (grantedScope?.paths && Array.isArray(grantedScope.paths) && grantedScope.paths.length > 0) {
      surfaces = [...grantedScope.paths];
    } else {
      return {
        valid: false,
        reason:
          "Error de Admisión de Worker (DC Studio): Todo subagente con herramientas de escritura ('write'/'edit') requiere especificar obligatoriamente el encabezado Markdown '## Allowed edit surfaces' en 'task' o 'seedContext' con las rutas relativas o globs autorizados (uno por línea). Esto previene sobreescrituras accidentales fuera de alcance.",
      };
    }
  } else {
    // Extraer las líneas de rutas posteriores al encabezado
    const linesAfterHeading = combined.slice(match.index + match[0].length).split(/\r?\n/);
    for (const line of linesAfterHeading) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      if (/^#{1,6}\s/.test(trimmed)) break; // El siguiente encabezado Markdown cierra la sección
      // Limpiar marcadores de lista o comillas inversas
      const cleanPath = trimmed.replace(/^[-*+]\s+/, "").replace(/^`|`$/g, "").trim();
      if (cleanPath) {
        surfaces.push(cleanPath);
      }
    }

    if (surfaces.length === 0) {
      if (grantedScope?.paths && Array.isArray(grantedScope.paths) && grantedScope.paths.length > 0) {
        surfaces = [...grantedScope.paths];
      } else {
        return {
          valid: false,
          reason:
            "Error de Admisión de Worker (DC Studio): La sección '## Allowed edit surfaces' está presente pero vacía. Debes listar al menos una ruta relativa o glob permitido.",
        };
      }
    }
  }

  for (const surface of surfaces) {
    // Comprobar si intersecta con forbiddenPaths de Zero-Trust prioritariamente
    if (grantedScope?.forbiddenPaths && Array.isArray(grantedScope.forbiddenPaths)) {
      for (const forbidden of grantedScope.forbiddenPaths) {
        const cleanForbidden = forbidden.replace(/^\/+|\/+$/g, "");
        if (surface === cleanForbidden || surface.startsWith(`${cleanForbidden}/`)) {
          return {
            valid: false,
            reason: `Error de Admisión de Scope (DC Studio): La superficie autorizada '${surface}' viola la restricción Zero-Trust 'forbiddenPaths' ('${forbidden}').`,
          };
        }
      }
    }

    const segments = surface.split("/");
    if (!/^[a-zA-Z0-9_-]/.test(surface) || surface.includes("\\") ||
        segments.some((segment) => !segment || segment === "." || segment === "..") ||
        /^[a-zA-Z]:/.test(surface)) {
      return { valid: false, reason: "Allowed edit surfaces must be narrow repository-relative paths or globs without traversal." };
    }
  }

  return { valid: true, surfaces };
}

/**
 * Sweeper de arranque y mantenimiento: elimina archivos residuales dc-sub-*.md y dc-ephem-*.md
 * huérfanos de sesiones anteriores que hayan crasheado.
 */
export function dcCleanOrphanedEphemeralAgents(maxAgeMs: number = 15 * 60 * 1000): number {
  const agentsDir = getAgentsDirectory();
  if (!fs.existsSync(agentsDir)) return 0;

  let cleaned = 0;
  try {
    const files = fs.readdirSync(agentsDir);
    const now = Date.now();

    for (const file of files) {
      if ((file.startsWith("dc-sub-") || file.startsWith("dc-ephem-")) && file.endsWith(".md")) {
        const fullPath = path.join(agentsDir, file);
        try {
          const stats = fs.statSync(fullPath);
          if (now - stats.mtimeMs > maxAgeMs) {
            fs.unlinkSync(fullPath);
            cleaned++;
            appendTaxiLog("INFO", "ORPHANED_EPHEMERAL_AGENT_PURGED", { file });
          }
        } catch {
          /* ignore unlink errors */
        }
      }
    }
  } catch {
    /* ignore readdir errors */
  }

  return cleaned;
}

/**
 * Prepara el lanzamiento de un subagente efímero:
 * 1. Resuelve modelo y effort adaptativo.
 * 2. Arrienda un Taxi libre en la flota global.
 * 3. Escribe el archivo Markdown temporal con frontmatter y prompt semilla virgen.
 */
export function prepareEphemeralAgent(
  options: DcEphemeralTaskOptions,
  contextMeta: {
    sessionId: string;
    parentModel?: string;
    parentEffort?: string;
    pid?: number;
  },
): EphemeralAgentLaunchPlan {
  const config = loadDcAgentsConfig();
  const pid = contextMeta.pid || process.pid;
  const uuidShort = randomUUID().slice(0, 6);
  const agentName = deriveSemanticSubagentName(options, uuidShort);
  const agentsDir = getAgentsDirectory();

  if (!fs.existsSync(agentsDir)) {
    fs.mkdirSync(agentsDir, { recursive: true });
  }

  // Purgar proactivamente cualquier definición huérfana de más de 15 min antes de crear una nueva
  dcCleanOrphanedEphemeralAgents();

  const agentFilePath = path.join(agentsDir, `${agentName}.md`);

  // 1. Ensamblar plan de herramientas y directivas vía Motor de Legos
  const legoPlan = assembleLegoAgentPlan(options);
  const tools = legoPlan.tools;

  // 1b. Compuerta de Admisión Bounded (Bounded Writer Admission Gate):
  // Si el subagente posee herramientas de mutación de código ('write' o 'edit'),
  // se exige obligatoriamente delimitar las superficies de edición en task o seedContext
  // mediante el encabezado canónico '## Allowed edit surfaces' o declarativamente en grantedScope.
  const admission = validateBoundedWriterAdmission(options.task, options.seedContext, tools, options.grantedScope);
  if (!admission.valid && options.enforceEditSurfaces !== false) {
    throw new Error(admission.reason);
  }

  // 2. Resolver modelo base y arriendo de Taxi
  const requestedModel = options.model || legoPlan.recommendedModel;
  const resolvedModel = resolveExecutionModel({
    requestedModel,
    parentModel: contextMeta.parentModel,
    config,
  });

  // 3. Calibrar esfuerzo adaptativo (anclado a high para modelos de razonamiento)
  const explicitEffort = options.effort || legoPlan.defaultEffort;
  const effectiveEffort = calibrateEffortForTask(
    options.task,
    options.toolPreset,
    explicitEffort,
    contextMeta.parentEffort,
    resolvedModel.baseModelName,
  );

  const leaseResult = leaseTaxi(
    {
      type: "ephemeral_subagent",
      sessionId: contextMeta.sessionId,
      pid,
      agentName,
      model: resolvedModel.baseModelName,
      taskLabel: options.label || options.role || options.archetype || options.task.slice(0, 40),
      plate: `DC-${uuidShort.toUpperCase()}`,
    },
    resolvedModel.requestedAccount,
  );

  if (!leaseResult) {
    throw new Error(
      `Flota de Taxis agotada: no hay cuentas libres disponibles en CPAM para ejecutar el agente efímero. Por favor esperá que termine otra tarea o liberá unidades con /dc-taxis.`,
    );
  }

  const leasedAccount = leaseResult.account;
  const fullModelRef = `${resolvedModel.provider}/${leasedAccount}/${resolvedModel.baseModelName}`;

  // 4. Generar archivo de definición efímera en disco (Fresh Context Loop)
  const archetypeHeader = options.archetype ? ` (Arquetipo: ${options.archetype})` : "";
  const roleLabel = options.role || options.archetype || options.label || "tarea aislada";

  const frontmatter = [
    "---",
    `name: ${agentName}`,
    `description: Agente efímero temporal de DC Studio para ${roleLabel}.`,
    `tools: ${tools.join(", ")}`,
    `model: ${fullModelRef}`,
    `effort: ${effectiveEffort}`,
    `mode: ${options.mode || "task"}`,
    "---",
    "",
    "# System Prompt",
    `Eres un subagente virtual efímero de DC Studio con contexto virgen${archetypeHeader}. Tu misión es única y estrictamente acotada a:`,
    `> ${options.task}`,
    "",
    "## Directivas de Operación",
    ...legoPlan.directives.map((d, idx) => `${idx + 1}. ${d}`),
    ...(admission.surfaces && !options.task.includes("## Allowed edit surfaces") && (tools.includes("write") || tools.includes("edit"))
      ? ["", "## Allowed edit surfaces", ...admission.surfaces.map((s) => `- ${s}`)]
      : []),
    "",
    ...(options.seedContext
      ? ["## Contexto Semilla (Seed Context)", options.seedContext, ""]
      : []),
  ].join("\n");

  try {
    fs.writeFileSync(agentFilePath, frontmatter, "utf8");
  } catch (fsErr) {
    // Si falla la escritura en disco, liberar el taxi inmediatamente para evitar fugas
    releaseTaxi(leasedAccount, contextMeta.sessionId);
    throw fsErr;
  }

  appendTaxiLog("INFO", "EPHEMERAL_AGENT_PREPARED", {
    agentName,
    leasedAccount,
    fullModelRef,
    effectiveEffort,
    toolsCount: tools.length,
    sessionId: contextMeta.sessionId,
  });

  const plate = leaseResult.unit.passenger?.plate || `DC-${uuidShort.toUpperCase()}`;

  return {
    ephemeralId: uuidShort,
    agentName,
    agentFilePath,
    leasedAccount,
    fullModelRef,
    effectiveEffort,
    tools,
    mode: options.mode || "task",
    plate,
  };
}

/**
 * Limpia los recursos efímeros y registra el viaje en el historial.
 */
export function cleanupEphemeralAgent(
  plan: EphemeralAgentLaunchPlan,
  executionResult: {
    sessionId: string;
    startedAt: number;
    endedAt: number;
    status: "completed" | "failed" | "cancelled" | "timeout";
    taskId?: string;
    tokens?: { input?: number; output?: number; reasoning?: number; total?: number };
    costEstimated?: number;
    error?: string;
  },
  fleetPath?: string,
  historyPath?: string,
): boolean {
  // 1. Eliminar archivo de definición en disco
  try {
    if (fs.existsSync(plan.agentFilePath)) {
      fs.unlinkSync(plan.agentFilePath);
    }
  } catch {
    /* defensive */
  }

  // 2. Liberar el Taxi a la flota
  const released = releaseTaxi(plan.leasedAccount, executionResult.sessionId, fleetPath, undefined, undefined, {
    plate: plan.plate,
  });

  if (!released) {
    appendTaxiLog("WARN", "TAXI_CLEANUP_OWNERSHIP_REJECTED", {
      agentName: plan.agentName,
      account: plan.leasedAccount,
      plate: plan.plate,
      sessionId: executionResult.sessionId,
      status: executionResult.status,
      reason: "release_taxi_rejected_or_stale",
    });
    return false;
  }

  // 3. Registrar el viaje en el historial persistente
  const durationMs = Math.max(0, executionResult.endedAt - executionResult.startedAt);
  const tripRecord: DcTaxiTripRecord = {
    tripId: `trip-${plan.ephemeralId}-${Date.now()}`,
    account: plan.leasedAccount,
    passengerType: "ephemeral_subagent",
    model: plan.fullModelRef,
    effort: plan.effectiveEffort,
    taskId: executionResult.taskId,
    sessionId: executionResult.sessionId,
    startedAt: executionResult.startedAt,
    endedAt: executionResult.endedAt,
    durationMs,
    tokens: executionResult.tokens,
    costEstimated: executionResult.costEstimated,
    status: executionResult.status,
    error: executionResult.error,
  };

  recordTaxiTrip(tripRecord, historyPath);

  appendTaxiLog("INFO", "EPHEMERAL_AGENT_CLEANED", {
    agentName: plan.agentName,
    account: plan.leasedAccount,
    durationMs,
    status: executionResult.status,
  });

  return true;
}

/**
 * Aísla las herramientas especializadas de DC Studio del System Prompt del orquestador principal.
 * Mantiene todas las herramientas registradas en Pi para que los subagentes puedan invocarlas
 * con `--tools`, pero deja activo en el padre únicamente su set esencial y `dc_ephemeral_agent_run`.
 * Esto elimina entre 7.000 y 10.000 tokens de overhead en cada turno del orquestador.
 */
export function isolateSpecializedToolsForOrchestrator(pi: any): { removedCount: number; activeCount: number } {
  try {
    if (typeof pi?.getActiveTools !== "function" || typeof pi?.setActiveTools !== "function") {
      return { removedCount: 0, activeCount: 0 };
    }

    const currentActive: string[] = pi.getActiveTools();
    if (!Array.isArray(currentActive) || currentActive.length === 0) {
      return { removedCount: 0, activeCount: 0 };
    }

    // Recolectar todas las tools especializadas de DC Studio y bricks para subagentes
    const specializedTools = new Set<string>();
    for (const tools of Object.values(DC_TOOL_PRESETS)) {
      for (const t of tools) {
        if (t.startsWith("dc_") && t !== "dc_ephemeral_agent_run" && t !== "dc_triage_evaluate") {
          specializedTools.add(t);
        }
      }
    }
    for (const tools of Object.values(DC_TOOL_BRICKS)) {
      for (const t of tools) {
        if (t.startsWith("dc_") && t !== "dc_ephemeral_agent_run" && t !== "dc_triage_evaluate") {
          specializedTools.add(t);
        }
      }
    }

    // Aislar explícitamente herramientas redundantes o pesadas (ej: codegraph genérico de Gentle AI)
    specializedTools.add("codegraph");

    // Filtrar fuera del orquestador principal las herramientas especializadas
    const parentTools = currentActive.filter((t) => !specializedTools.has(t));
    if (!parentTools.includes("dc_ephemeral_agent_run")) {
      parentTools.push("dc_ephemeral_agent_run");
    }
    if (currentActive.includes("dc_triage_evaluate") && !parentTools.includes("dc_triage_evaluate")) {
      parentTools.push("dc_triage_evaluate");
    }

    const removedCount = currentActive.length - (parentTools.length - 1);
    pi.setActiveTools(parentTools);

    return {
      removedCount: Math.max(0, removedCount),
      activeCount: parentTools.length,
    };
  } catch {
    return { removedCount: 0, activeCount: 0 };
  }
}
