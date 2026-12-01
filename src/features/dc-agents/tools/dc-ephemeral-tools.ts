/**
 * dc-ephemeral-tools.ts — Herramienta de delegación a subagentes efímeros (Fresh Context Loop).
 *
 * Expone `dc_ephemeral_agent_run` en Pi para que el orquestador principal pueda lanzar
 * subagentes con toolsets aislados y unidades arrendadas de la Flota de Taxis.
 * Cumple con la Directiva 1 de DC Studio.
 */

import * as fs from "node:fs";
import * as path from "node:path";
import * as os from "node:os";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import {
  prepareEphemeralAgent,
  cleanupEphemeralAgent,
  assembleLegoAgentPlan,
  validateBoundedWriterAdmission,
} from "../core/dc-ephemeral-manager.ts";
import { executeResearchSwarm } from "../core/dc-research-swarm.ts";
import {
  DC_AGENT_ARCHETYPES,
  DC_ARCHETYPE_ALIASES,
  DC_TOOL_BRICKS,
  DC_BEHAVIOR_BRICKS,
  DC_TOOL_PRESETS,
} from "../core/dc-ephemeral-types.ts";
import type {
  DcEphemeralToolPreset,
  DcReasoningEffort,
  DcAgentArchetype,
  DcToolBrick,
  DcBehaviorBrick,
  DcBatchSubagentItem,
  TaxiHandoverPacket,
} from "../core/dc-ephemeral-types.ts";
import { appendTaxiLog } from "../core/dc-taxi-logger.ts";
import {
  heartbeatTaxi,
  updateTaxiPassengerUsage,
  isProcessAlive,
} from "../core/dc-taxi-dispatcher.ts";
import {
  evaluateTaxiHandoverRequired,
  executeTaxiHandover,
} from "../core/dc-taxi-supervisor.ts";
import { formatCanonicalFailureReport } from "../core/dc-subagent-failure-formatter.ts";
import { subagentInboxManager } from "../core/dc-subagent-inbox.ts";
import { dcWorktreeManager, type WorktreeHandle } from "../core/dc-worktree-manager.ts";
import { runArenaContest } from "../core/dc-arena-runner.ts";

export interface ExtractedSubagentMetrics {
  tokens?: {
    input?: number;
    output?: number;
    reasoning?: number;
    total?: number;
  };
  costEstimated?: number;
}

export interface BackgroundEphemeralTracking {
  plan: NonNullable<ReturnType<typeof prepareEphemeralAgent>>;
  sessionId: string;
  startedAt: number;
  taskId?: string;
  originalTaskId?: string;
  handoverPacket?: TaxiHandoverPacket;
  handoverCount?: number;
  unprovenCheckCount?: number;
  everObservedRunning?: boolean;
  worktreeHandle?: WorktreeHandle;
}

export const activeBackgroundPlans = new Map<string, BackgroundEphemeralTracking>();
let backgroundSweeperTimer: NodeJS.Timeout | undefined;
const MAX_UNPROVEN_SWEEP_RETRIES = 3;

export function stopBackgroundSweeper(): void {
  if (backgroundSweeperTimer) {
    clearInterval(backgroundSweeperTimer);
    backgroundSweeperTimer = undefined;
  }
}

function disposeTrackingWorktree(item: BackgroundEphemeralTracking): void {
  const handle = item.worktreeHandle;
  if (!handle) return;
  item.worktreeHandle = undefined;
  if (handle.isCleanedUp) return;
  try {
    Promise.resolve(handle.dispose()).catch(() => {
      /* defensive */
    });
  } catch {
    /* defensive */
  }
}

/**
 * Ejecuta un ciclo del sweeper para tareas en background:
 * 1. Verifica en gentle-agents/tasks/ el estado de cada tarea.
 * 2. Si la tarea cambió a completed/failed/stopped/aborted (o timeout defensivo), libera el taxi y limpia el agente.
 * 3. Mientras status === 'running', emite heartbeatTaxi(item.plan.leasedAccount) para prevenir que reapAbandonedTaxis
 *    la marque como zombi por TTL.
 */
export function sweepBackgroundPlansOnce(tasksDirOverride?: string, fleetPath?: string, historyPath?: string): void {
  if (activeBackgroundPlans.size === 0) {
    stopBackgroundSweeper();
    return;
  }

  const now = Date.now();
  const tasksDir = tasksDirOverride || path.join(os.homedir(), ".pi", "agent", "gentle-agents", "tasks");

  for (const [key, item] of Array.from(activeBackgroundPlans.entries())) {
    let isDone = false;
    let finalStatus: "completed" | "failed" | "timeout" = "completed";
    let observedRunning = false;
    let taskTokens: number | undefined;
    let taskCost: number | undefined;
    let reclaimBlocker: string | undefined;

    if (!item.taskId) {
      reclaimBlocker = "missing_task_id";
    } else if (!fs.existsSync(tasksDir)) {
      reclaimBlocker = "tasks_dir_not_found";
    } else {
      const taskFilePath = path.join(tasksDir, `${item.taskId}.json`);
      if (!fs.existsSync(taskFilePath)) {
        if (item.everObservedRunning) {
          isDone = true;
          finalStatus = "completed";
        } else {
          reclaimBlocker = "task_file_not_found";
        }
      } else {
        try {
          const raw = fs.readFileSync(taskFilePath, "utf8");
          const parsed = JSON.parse(raw);
          const parsedStatus = parsed?.task?.status || parsed?.status;
          const parsedPid = parsed?.task?.pid ?? parsed?.task?.workerPid ?? parsed?.pid;

          if (typeof parsed?.task?.tokens === "number") {
            taskTokens = parsed.task.tokens;
          } else if (typeof parsed?.tokens === "number") {
            taskTokens = parsed.tokens;
          }
          if (typeof parsed?.task?.cost === "number") {
            taskCost = parsed.task.cost;
          } else if (typeof parsed?.cost === "number") {
            taskCost = parsed.cost;
          }

          // Authoritative termination evidence 1: task file contains explicit terminal status
          if (
            parsedStatus === "completed" ||
            parsedStatus === "failed" ||
            parsedStatus === "stopped" ||
            parsedStatus === "aborted" ||
            parsedStatus === "cancelled"
          ) {
            isDone = true;
            finalStatus = parsedStatus === "completed" ? "completed" : "failed";
          } else if (typeof parsedPid === "number" && !isProcessAlive(parsedPid)) {
            // Authoritative termination evidence 2: specific worker PID is confirmed dead in OS
            isDone = true;
            finalStatus = "failed";
          } else if (parsedStatus === "running") {
            // Positively observed running in task file (and PID not dead)
            observedRunning = true;
          } else {
            reclaimBlocker = `task_status_unrecognized:${parsedStatus || "undefined"}`;
          }
        } catch {
          reclaimBlocker = "task_file_unreadable";
        }
      }
    }

    if (isDone) {
      activeBackgroundPlans.delete(key);
      try {
        cleanupEphemeralAgent(
          item.plan,
          {
            sessionId: item.sessionId,
            startedAt: item.startedAt,
            endedAt: now,
            status: finalStatus,
            taskId: item.taskId,
          },
          fleetPath,
          historyPath,
        );
        if (isDone && finalStatus !== "completed") {
          try {
            const canonicalReport = formatCanonicalFailureReport({
              taskTitleOrSummary: `Fallo en subagente ${item.plan.agentName} (ID: ${item.taskId})`,
              error: `El worker terminó con estado "${finalStatus}" en disco o proceso finalizado`,
              rootCause: `La tarea en segundo plano no concluyó satisfactoriamente (status: ${finalStatus})`,
              falsifiedPremises: [
                "La tarea se ejecutaría hasta completarse con éxito en el subproceso",
              ],
              recoverySteps: [
                "Consultar el archivo de estado de la tarea en ~/.pi/agent/gentle-agents/tasks/",
                "Revisar si el modelo o la cuota del taxi asignado se agotaron",
              ],
              diagnostics: {
                taskId: item.taskId,
                account: item.plan.leasedAccount,
                agent: item.plan.agentName,
                durationMs: now - item.startedAt,
              },
            });

            subagentInboxManager.deposit({
              id: `failure-${Date.now()}-${item.taskId}`,
              taskId: item.taskId || `unknown-${Date.now()}`,
              agent: item.plan.agentName,
              label: `Fallo de ejecución: ${item.plan.agentName}`,
              status: finalStatus,
              outcomeText: canonicalReport.formattedMarkdown,
              receivedAt: now,
              read: false,
              errorDetails: {
                summary: canonicalReport.summary,
                rootCause: canonicalReport.rootCause,
                falsifiedPremises: canonicalReport.falsifiedPremises,
                recoverySteps: canonicalReport.recoverySteps,
              },
            });
          } catch {
            /* defensive */
          }
        }
      } catch {
        /* defensive */
      } finally {
        disposeTrackingWorktree(item);
      }
    } else if (observedRunning) {
      item.everObservedRunning = true;
      item.unprovenCheckCount = 0;
      // Genuinely observed running worker:
      // Keep running past 12 min without timeout
      // Sincronizar en caliente los tokens y el costo en el pasajero del taxi para que el taxímetro se vea en vivo
      if (taskTokens !== undefined || taskCost !== undefined) {
        try {
          updateTaxiPassengerUsage(item.plan.leasedAccount, taskTokens || 0, taskCost, fleetPath, {
            plate: item.plan.plate,
            sessionId: item.sessionId,
          });
        } catch {
          /* defensive */
        }
      }

      // Evaluar relevo de guardia (Taxi Shift Handover) por superación de tokens (>120k) o cuota (<10%)
      try {
        const handoverEval = evaluateTaxiHandoverRequired({
          account: item.plan.leasedAccount,
          tokens: taskTokens,
          transferredTokens: item.handoverPacket?.transferredTokens,
          taskId: item.taskId,
          tasksDir,
          fleetPath,
        });

        if (handoverEval.required) {
          executeTaxiHandover({
            trackingItem: item,
            plan: item.plan,
            sessionId: item.sessionId,
            originalTaskId: item.originalTaskId || item.taskId,
            previousAccount: item.plan.leasedAccount,
            plate: item.plan.plate,
            reason: handoverEval.reason || "token_limit_90",
            tokens: handoverEval.tokens,
            tasksDir,
            fleetPath,
          });
        }
      } catch (handoverErr) {
        appendTaxiLog("WARN", "TAXI_HANDOVER_EVALUATION_ERROR", {
          agent: item.plan.agentName,
          account: item.plan.leasedAccount,
          taskId: item.taskId,
          error: String(handoverErr),
        });
      }

      // Emitir pulso de vida (heartbeat) ONLY for positively observed running workers
      try {
        heartbeatTaxi(item.plan.leasedAccount, fleetPath, {
          plate: item.plan.plate,
          sessionId: item.sessionId,
        });
      } catch {
        /* defensive */
      }
    } else {
      // Unproven worker (missing task file, unreadable JSON, unrecognized status):
      // 1. DO NOT assume missing file proves terminated or automatically kill/release still running worker.
      // 2. STOP perpetually heartbeating unproven worker.
      // 3. Report exact blocker.
      item.unprovenCheckCount = (item.unprovenCheckCount ?? 0) + 1;
      if (reclaimBlocker) {
        appendTaxiLog("WARN", "TAXI_SWEEPER_CANNOT_RECLAIM", {
          agent: item.plan.agentName,
          account: item.plan.leasedAccount,
          plate: item.plan.plate,
          taskId: item.taskId,
          blocker: reclaimBlocker,
          attempt: item.unprovenCheckCount,
        });
      }
      if (item.unprovenCheckCount >= MAX_UNPROVEN_SWEEP_RETRIES) {
        activeBackgroundPlans.delete(key);
        disposeTrackingWorktree(item);
        try {
          if (item.plan.agentFilePath && fs.existsSync(item.plan.agentFilePath)) {
            fs.unlinkSync(item.plan.agentFilePath);
          }
        } catch {
          /* defensive */
        }
      }
    }
  }

  if (activeBackgroundPlans.size === 0) {
    stopBackgroundSweeper();
  }
}

/**
 * Sweeper periódico de tareas en background: verifica gentle-agents/tasks/
 * y libera el taxi a la flota apenas la tarea cambia a 'completed', 'failed' o 'stopped'.
 * Emite heartbeatTaxi(item.plan.leasedAccount) cada 5 segundos para tareas en activeBackgroundPlans
 * mientras status === 'running', previniendo que reapAbandonedTaxis las marque como zombis por TTL.
 */
export function ensureBackgroundSweeper(): void {
  if (backgroundSweeperTimer) return;

  backgroundSweeperTimer = setInterval(() => {
    sweepBackgroundPlansOnce();
  }, 5000);

  backgroundSweeperTimer.unref?.();
}

/**
 * Extrae de forma resiliente el consumo de tokens y el costo estimado
 * a partir de las diversas variantes en las que Pi o subagent_run empaquetan los datos.
 */
export function extractSubagentMetrics(rawOutcome: any, unwrapped?: any): ExtractedSubagentMetrics {
  const tokenSources = [
    rawOutcome?.result?.details?.tokens,
    rawOutcome?.result?.details?.usage,
    rawOutcome?.result?.usage,
    rawOutcome?.result?.tokens,
    rawOutcome?.details?.tokens,
    rawOutcome?.details?.usage,
    rawOutcome?.usage,
    rawOutcome?.tokens,
    unwrapped?.details?.tokens,
    unwrapped?.details?.usage,
    unwrapped?.usage,
    unwrapped?.tokens,
  ];

  let input: number | undefined;
  let output: number | undefined;
  let reasoning: number | undefined;
  let total: number | undefined;

  for (const src of tokenSources) {
    if (src && typeof src === "object") {
      const inVal = src.input ?? src.inputTokens ?? src.promptTokens ?? src.prompt_tokens;
      const outVal = src.output ?? src.outputTokens ?? src.completionTokens ?? src.completion_tokens;
      const reasonVal = src.reasoning ?? src.reasoningTokens ?? src.reasoning_tokens;
      const totVal = src.total ?? src.totalTokens ?? src.total_tokens;

      if (typeof inVal === "number" && !Number.isNaN(inVal) && input === undefined) input = inVal;
      if (typeof outVal === "number" && !Number.isNaN(outVal) && output === undefined) output = outVal;
      if (typeof reasonVal === "number" && !Number.isNaN(reasonVal) && reasoning === undefined) reasoning = reasonVal;
      if (typeof totVal === "number" && !Number.isNaN(totVal) && total === undefined) total = totVal;

      if (input !== undefined || output !== undefined || reasoning !== undefined || total !== undefined) {
        break;
      }
    }
  }

  let tokens: { input?: number; output?: number; reasoning?: number; total?: number } | undefined;
  if (input !== undefined || output !== undefined || reasoning !== undefined || total !== undefined) {
    const computedTotal = total !== undefined
      ? total
      : ((input ?? 0) + (output ?? 0) + (reasoning ?? 0));
    tokens = {
      ...(input !== undefined ? { input } : {}),
      ...(output !== undefined ? { output } : {}),
      ...(reasoning !== undefined ? { reasoning } : {}),
      total: computedTotal,
    };
  }

  const costSources = [
    rawOutcome?.result?.details?.costEstimated,
    rawOutcome?.result?.details?.cost,
    rawOutcome?.result?.costEstimated,
    rawOutcome?.result?.cost,
    rawOutcome?.details?.costEstimated,
    rawOutcome?.details?.cost,
    rawOutcome?.costEstimated,
    rawOutcome?.cost,
    unwrapped?.details?.costEstimated,
    unwrapped?.details?.cost,
    unwrapped?.costEstimated,
    unwrapped?.cost,
  ];

  let costEstimated: number | undefined;
  for (const c of costSources) {
    if (typeof c === "number" && !Number.isNaN(c)) {
      costEstimated = c;
      break;
    }
  }

  return { tokens, costEstimated };
}

export function registerDcEphemeralTools(pi: ExtensionAPI): void {
  try {
    (pi as any).on?.("session_shutdown", () => {
      stopBackgroundSweeper();
    });
  } catch {
    /* optional if mock pi does not expose on */
  }

  pi.registerTool({
    name: "dc_ephemeral_agent_run",
    label: "DC Ephemeral Agent Run",
    description: "Delega una tarea especializada a un subagente virtual efímero de una sola vida (Fresh Context Loop) con herramientas aisladas y una cuenta arrendada de la Flota de Taxis. Al finalizar, la cuenta se libera y el agente se autodestruye.",
    parameters: {
      type: "object",
      properties: {
        task: {
          type: "string",
          description: "Instrucción concreta, autocontenida y detallada que debe ejecutar el agente efímero.",
        },
        archetype: {
          type: "string",
          description: "Arquetipo canónico de subagente listo para usar del catálogo oficial de DC Studio (ej: 'dc-researcher', 'dc-tech-analyst', 'dc-odd-worker', 'dc-odd-scout', 'dc-security-auditor', 'dc-api-tester', etc.). Úsalo exclusivamente para recetas preconfiguradas del catálogo. Si necesitas un agente a medida o rol especializado no catalogado, omite archetype y define su receta explícita con 'role', 'toolBricks' y 'behaviorBricks'.",
        },
        toolBricks: {
          type: "array",
          items: {
            type: "string",
            enum: Object.keys(DC_TOOL_BRICKS),
          },
          description: "Bloques de Lego de herramientas para ensamblar un agente a medida sin desperdiciar tokens.",
        },
        behaviorBricks: {
          type: "array",
          items: {
            type: "string",
            enum: Object.keys(DC_BEHAVIOR_BRICKS),
          },
          description: "Bloques de Lego de comportamiento y directivas operativas.",
        },
        role: {
          type: "string",
          description: "Nombre o función del agente (string libre, ej: 'tech-analyst', 'browser-auditor', 'perf-analyzer'). Obligatorio o recomendado al ensamblar agentes a medida sin archetype.",
        },
        toolPreset: {
          type: "string",
          enum: Object.keys(DC_TOOL_PRESETS),
          description: "Preset de herramientas aislado (retrocompatibilidad).",
        },
        tools: {
          type: "array",
          items: { type: "string" },
          description: "Lista explícita de herramientas permitidas (anula o complementa al preset).",
        },
        seedContext: {
          type: "string",
          description: "Contexto semilla sintetizado (rutas de archivos, variables, specs) sin volcar todo el historial del chat.",
        },
        model: {
          type: "string",
          description: "Override opcional de modelo (ej: 'gemini-3.8-flash-tiered'). Si se omite, aplica la política de routing o hereda del padre.",
        },
        effort: {
          type: "string",
          enum: ["low", "medium", "high", "off"],
          description: "Nivel de reasoning effort. Si se omite, se calibra automáticamente según la complejidad de la tarea.",
        },
        mode: {
          type: "string",
          enum: ["task", "background"],
          description: "Modo de ejecución: 'task' espera el resultado (default); 'background' retorna inmediatamente.",
        },
        isolateWorktree: {
          type: "boolean",
          description: "Si es true, crea un Git worktree temporal aislado para que el subagente trabaje sin tocar el working directory del usuario ni interferir con otros agentes concurrentes.",
        },
      },
      required: ["task"],
    } as any,
    async execute(_id, params: any, _signal, _onUpdate, ctx?: ExtensionContext): Promise<any> {
      const sessionId = ctx?.sessionManager?.getSessionId?.() || `ambient-${Date.now()}`;
      const parentModel = ctx?.model ? `${ctx.model.provider || "cpam"}/${ctx.model.id}` : undefined;
      let parentEffort: string | undefined;

      try {
        if (typeof (pi as any).getThinkingLevel === "function") {
          parentEffort = (pi as any).getThinkingLevel();
        }
      } catch {
        /* ignore */
      }

      const startedAt = Date.now();
      let plan: ReturnType<typeof prepareEphemeralAgent> | undefined;

      try {
        // 1. Preparar agente efímero y arrendar Taxi
        plan = prepareEphemeralAgent(
          {
            task: params.task,
            role: params.role,
            label: params.role || params.archetype || params.task.slice(0, 30),
            archetype: params.archetype as DcAgentArchetype,
            toolBricks: params.toolBricks as DcToolBrick[],
            behaviorBricks: params.behaviorBricks as DcBehaviorBrick[],
            toolPreset: params.toolPreset as DcEphemeralToolPreset,
            tools: params.tools,
            seedContext: params.seedContext,
            model: params.model,
            effort: params.effort as DcReasoningEffort,
            mode: params.mode || "task",
            sessionId,
          },
          {
            sessionId,
            parentModel,
            parentEffort,
            pid: process.pid,
          },
        );

        appendTaxiLog("INFO", "EPHEMERAL_AGENT_DISPATCHED", {
          agent: plan.agentName,
          account: plan.leasedAccount,
          model: plan.fullModelRef,
          effort: plan.effectiveEffort,
          mode: plan.mode,
          archetype: params.archetype || "custom-lego",
          toolBricks: params.toolBricks,
        });

        // 2. Crear worktree aislado si fue solicitado
        let worktreeHandle: WorktreeHandle | undefined;
        if (params.isolateWorktree) {
          try {
            worktreeHandle = await dcWorktreeManager.createForTask({
              repoRoot: process.cwd(),
              taskId: plan.agentName,
              taskSlug: params.role || params.archetype || "agent-task",
            });
          } catch (wtErr: any) {
            appendTaxiLog("WARN", "WORKTREE_CREATION_FAILED", { error: wtErr.message });
          }
        }

        // 3. Ejecutar atómicamente el subagente vía ctx.executeTool si está disponible
        let subagentResult: any;
        let heartbeatTimer: NodeJS.Timeout | undefined;
        let taskStatus: "completed" | "failed" | "cancelled" | "timeout" = "completed";
        let executionError: string | undefined;
        let tokens: { input?: number; output?: number; reasoning?: number; total?: number } | undefined;
        let costEstimated: number | undefined;

        try {
          // Activar pulso de vida (heartbeat) cada 45 segundos para que la tarea nunca sea reapeada por TTL (solo modo síncrono)
          if (plan.mode !== "background") {
            heartbeatTimer = setInterval(() => {
              if (plan) {
                heartbeatTaxi(plan.leasedAccount, undefined, {
                  plate: plan.plate,
                  sessionId,
                });
              }
            }, 45000);
            heartbeatTimer.unref?.();
          }

          if (typeof (ctx as any)?.executeTool === "function") {
            const rawOutcome = await (ctx as any).executeTool(
              "subagent_run",
              {
                agent: plan.agentName,
                task: params.task,
                mode: plan.mode,
                label: params.role || params.task.slice(0, 30),
                ...(worktreeHandle?.worktreePath ? { workspace_root: worktreeHandle.worktreePath } : {}),
              },
              { signal: _signal, onUpdate: _onUpdate },
            );

            // Pi retorna NestedToolOutcome: { toolCall, result: { content, details }, isError }
            // Desenvolvemos para obtener el ToolResult canónico con .content en la raíz
            let unwrapped: any = rawOutcome;
            if (rawOutcome && typeof rawOutcome === "object" && "result" in rawOutcome && rawOutcome.result) {
              unwrapped = { ...rawOutcome.result };
              if (rawOutcome.isError) {
                unwrapped.isError = true;
              }
            }

            // Asegurar que unwrapped tenga siempre la forma canónica de ToolResult (content como Array)
            if (!unwrapped || typeof unwrapped !== "object") {
              unwrapped = {
                content: [{ type: "text", text: String(unwrapped ?? "") }],
              };
            } else if (!Array.isArray(unwrapped.content)) {
              if (typeof unwrapped.content === "string") {
                unwrapped.content = [{ type: "text", text: unwrapped.content }];
              } else if (typeof unwrapped.text === "string") {
                unwrapped.content = [{ type: "text", text: unwrapped.text }];
              } else {
                unwrapped.content = [{ type: "text", text: "" }];
              }
            }

            subagentResult = unwrapped;

            // Extraer tokens y costo estimado de subagent_run para métricas persistentes
            const metrics = extractSubagentMetrics(rawOutcome, unwrapped);
            tokens = metrics.tokens;
            costEstimated = metrics.costEstimated;

            if (subagentResult?.isError) {
              taskStatus = "failed";
              executionError = subagentResult?.content?.[0]?.text || "Error en ejecución de subagente";
            }
          } else {
            // Fallback si el host no expone executeTool
            subagentResult = {
              content: [
                {
                  type: "text",
                  text: [
                    `🚕 **Subagente Efímero Preparado:** \`${plan.agentName}\``,
                    `- **Unidad Taxi Arrendada:** \`${plan.leasedAccount}\` (Estado: OCUPADO)`,
                    `- **Modelo Activo:** \`${plan.fullModelRef}\``,
                    `- **Esfuerzo Adaptativo:** \`${plan.effectiveEffort}\``,
                    `- **Toolset Aislado:** ${plan.tools.map((t) => `\`${t}\``).join(", ")}`,
                    `- **Modo:** \`${plan.mode}\``,
                    "",
                    `*La definición transitoria está activa en \`${plan.agentFilePath}\`. Ejecútalo con subagent_run.*`,
                  ].join("\n"),
                },
              ],
              details: {
                agentName: plan.agentName,
                leasedAccount: plan.leasedAccount,
                model: plan.fullModelRef,
                effort: plan.effectiveEffort,
                tools: plan.tools,
                mode: plan.mode,
              },
            };
          }
        } catch (execErr: any) {
          taskStatus = "failed";
          executionError = execErr?.message || String(execErr);
          throw execErr;
        } finally {
          if (heartbeatTimer) clearInterval(heartbeatTimer);

          if (plan) {
            if (plan.mode === "background") {
              // Extraer el taskId asignado por subagent_run para el seguimiento de background
              const extractedTaskId =
                subagentResult?.details?.taskId ||
                subagentResult?.details?.task_id ||
                (typeof subagentResult?.content?.[0]?.text === "string"
                  ? subagentResult.content[0].text.match(/[a-z0-9]{8}-[0-9]-[a-z0-9]+/i)?.[0]
                  : undefined);

              activeBackgroundPlans.set(plan.ephemeralId, {
                plan,
                sessionId,
                startedAt,
                taskId: extractedTaskId,
                worktreeHandle,
              });
              ensureBackgroundSweeper();

              appendTaxiLog("INFO", "EPHEMERAL_AGENT_BACKGROUND_DELEGATED", {
                agent: plan.agentName,
                account: plan.leasedAccount,
                model: plan.fullModelRef,
                sessionId,
                taskId: extractedTaskId,
              });
            } else {
              // Limpieza garantizada sincrónica: libera el taxi, borra el markdown y anota el viaje en el histórico
              if (worktreeHandle) {
                try {
                  await worktreeHandle.dispose();
                } catch {
                  /* defensive */
                }
              }
              cleanupEphemeralAgent(plan, {
                sessionId,
                startedAt,
                endedAt: Date.now(),
                status: taskStatus,
                error: executionError,
                tokens,
                costEstimated,
              });
            }
          }
        }

        return subagentResult;
      } catch (err: any) {
        appendTaxiLog("ERROR", "EPHEMERAL_AGENT_DISPATCH_FAILED", {
          error: err.message,
          sessionId,
        });

        const canonicalReport = formatCanonicalFailureReport({
          taskTitleOrSummary: `Fallo al despachar subagente efímero`,
          error: err,
          rootCause: err.message,
          falsifiedPremises: [
            "El subagente y su toolset se inicializarían sin error de sintaxis ni de entorno",
          ],
          recoverySteps: [
            "Verificar si la cuenta de taxi asignada tiene cuota disponible",
            "Comprobar los argumentos pasados en la llamada de la herramienta",
          ],
        });

        return {
          content: [
            {
              type: "text",
              text: `Error al despachar subagente efímero.\n\n${canonicalReport.formattedMarkdown}`,
            },
          ],
          details: { error: err.message, canonicalReport },
          isError: true,
        };
      }
    },
  });

  // 2. dc_research_swarm — Enjambre de Becarios Efímeros para Investigación Paralela
  pi.registerTool({
    name: "dc_research_swarm",
    label: "DC Research Swarm",
    description: "Despliega en paralelo un enjambre de subagentes becarios efímeros (Fan-Out / Fan-In) para investigar en simultáneo por canales especializados (web, docs oficiales, discusiones de comunidad, GitHub, papers y YouTube), cada uno con un taxi libre de la flota, consolidando un informe unificado.",
    parameters: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "Tema o pregunta técnica de investigación profunda a distribuir entre los becarios.",
        },
        channels: {
          type: "array",
          items: {
            type: "string",
            enum: ["web", "docs", "discussions", "github", "academic", "youtube"],
          },
          description: "Canales especializados a consultar en paralelo (por defecto: ['web', 'docs', 'discussions', 'github']).",
        },
        outputDir: {
          type: "string",
          description: "Directorio opcional donde escribir report.md y sources.md (ej: './noticias/2026-10-07-tema/').",
        },
        model: {
          type: "string",
          description: "Override opcional de modelo para los becarios (default: gemini-3.8-flash-tiered).",
        },
        effort: {
          type: "string",
          enum: ["low", "medium", "high", "off"],
          description: "Nivel de reasoning effort para los becarios.",
        },
      },
      required: ["query"],
    } as any,
    async execute(_id, params: any, _signal, _onUpdate, ctx?: ExtensionContext): Promise<any> {
      const sessionId = ctx?.sessionManager?.getSessionId?.() || `ambient-${Date.now()}`;
      const parentModel = ctx?.model ? `${ctx.model.provider || "cpam"}/${ctx.model.id}` : undefined;
      let parentEffort: string | undefined;

      try {
        if (typeof (pi as any).getThinkingLevel === "function") {
          parentEffort = (pi as any).getThinkingLevel();
        }
      } catch {
        /* ignore */
      }

      try {
        const swarmResult = await executeResearchSwarm(
          {
            query: params.query,
            channels: params.channels,
            outputDir: params.outputDir,
            model: params.model,
            effort: params.effort,
            sessionId,
          },
          {
            sessionId,
            parentModel,
            parentEffort,
            pid: process.pid,
            signal: _signal,
            executeToolFn: typeof (ctx as any)?.executeTool === "function"
              ? (name, p, execution) => (ctx as any).executeTool(name, p, { ...execution, onUpdate: _onUpdate })
              : undefined,
          },
        );

        return {
          content: [{ type: "text", text: swarmResult.reportMarkdown }],
          details: swarmResult,
        };
      } catch (err: any) {
        return {
          content: [{ type: "text", text: `Error en dc_research_swarm: ${err.message}` }],
          details: { error: err.message },
          isError: true,
        };
      }
    },
  });

  // 3. dc_ephemeral_batch_run — Fan-Out Masivo de Subagentes Concurrentes
  pi.registerTool({
    name: "dc_ephemeral_batch_run",
    label: "DC Ephemeral Batch Run",
    description: "Despacha múltiples tareas a subagentes efímeros concurrentes en paralelo puro (Fan-Out / Fan-In) en el mismo milisegundo, asignando una unidad de la Flota de Taxis a cada uno sin bloquear turnos intermedios.",
    parameters: {
      type: "object",
      properties: {
        items: {
          type: "array",
          description: "Lista de tareas independientes a ejecutar en paralelo con subagentes dedicados.",
          items: {
            type: "object",
            properties: {
              task: { type: "string", description: "Instrucción autocontenida que ejecutará el subagente." },
              role: { type: "string", description: "Nombre o función del worker (ej: 'scanner-1', 'doc-auditor', 'tech-analyst')." },
              label: { type: "string", description: "Etiqueta breve para la tarjeta de seguimiento." },
              archetype: {
                type: "string",
                description: "Arquetipo canónico listo para usar del catálogo oficial de DC Studio (ej: 'dc-researcher', 'dc-tech-analyst', 'dc-odd-worker', etc.). Para agentes a medida, omite archetype y especifica 'role', 'toolBricks' y 'behaviorBricks'.",
              },
              toolBricks: {
                type: "array",
                items: { type: "string", enum: Object.keys(DC_TOOL_BRICKS) },
                description: "Bloques de Lego de herramientas.",
              },
              behaviorBricks: {
                type: "array",
                items: { type: "string", enum: Object.keys(DC_BEHAVIOR_BRICKS) },
                description: "Directivas de comportamiento.",
              },
              model: { type: "string", description: "Override opcional de modelo para este worker." },
              effort: { type: "string", enum: ["low", "medium", "high", "off"], description: "Esfuerzo de razonamiento." },
              seedContext: { type: "string", description: "Contexto inicial resumido para el subagente." },
            },
            required: ["task"],
          },
        },
        mode: {
          type: "string",
          enum: ["task", "background"],
          description: "Modo de ejecución: 'task' espera a todos los workers y consolida resultados (default); 'background' los lanza en paralelo y retorna inmediatamente.",
        },
      },
      required: ["items"],
    } as any,
    async execute(_id, params: any, _signal, _onUpdate, ctx?: ExtensionContext): Promise<any> {
      const items: DcBatchSubagentItem[] = Array.isArray(params.items) ? params.items : [];
      if (items.length === 0) {
        return {
          content: [{ type: "text", text: "No se proporcionaron tareas en el lote (items vacío)." }],
          details: { count: 0 },
          isError: true,
        };
      }

      const mode: "task" | "background" = params.mode || "task";
      const sessionId = ctx?.sessionManager?.getSessionId?.() || `batch-${Date.now()}`;
      const parentModel = ctx?.model ? `${ctx.model.provider || "cpam"}/${ctx.model.id}` : undefined;
      let parentEffort: string | undefined;

      try {
        if (typeof (pi as any).getThinkingLevel === "function") {
          parentEffort = (pi as any).getThinkingLevel();
        }
      } catch {}

      appendTaxiLog("INFO", "BATCH_RUN_DISPATCHING", {
        itemsCount: items.length,
        mode,
        sessionId,
      });

      // Validate the whole batch before acquiring any lease or launching workers.
      try {
        const claimed: Array<{ root: string; item: number }> = [];
        for (const [index, item] of items.entries()) {
          const recipe = assembleLegoAgentPlan(item);
          const admission = validateBoundedWriterAdmission(item.task, item.seedContext, recipe.tools);
          if (!admission.valid) throw new Error(admission.reason);
          for (const surface of admission.surfaces || []) {
            const wildcard = surface.search(/[*?{[!]/);
            const prefix = wildcard < 0 ? surface : surface.slice(0, wildcard);
            const root = wildcard < 0 ? prefix : prefix.slice(0, prefix.lastIndexOf("/") + 1).replace(/\/$/, "");
            if (claimed.some((claim) => claim.item !== index &&
                (!root || !claim.root || root === claim.root || root.startsWith(`${claim.root}/`) || claim.root.startsWith(`${root}/`)))) {
              throw new Error("Allowed edit surfaces overlap between parallel writers; use disjoint paths or separate batches.");
            }
            claimed.push({ root, item: index });
          }
        }
      } catch (error: any) {
        return {
          content: [{ type: "text", text: error.message }],
          details: { total: items.length, completed: 0, failed: items.length, results: [] },
          isError: true,
        };
      }

      // Ejecutar el abanico de subagentes concurrentemente mediante Promise.allSettled
      const promises = items.map(async (item, index) => {
        const itemRole = item.role || `worker-${index + 1}`;
        let plan: ReturnType<typeof prepareEphemeralAgent> | undefined;
        let heartbeatTimer: NodeJS.Timeout | undefined;

        try {
          plan = prepareEphemeralAgent(
            {
              task: item.task,
              role: itemRole,
              label: item.label || itemRole,
              archetype: item.archetype,
              toolBricks: item.toolBricks,
              behaviorBricks: item.behaviorBricks,
              toolPreset: item.toolPreset,
              tools: item.tools,
              seedContext: item.seedContext,
              model: item.model,
              effort: item.effort,
              mode,
              sessionId,
            },
            {
              sessionId,
              parentModel,
              parentEffort,
              pid: process.pid,
            },
          );

          if (typeof (ctx as any)?.executeTool !== "function") {
            cleanupEphemeralAgent(plan, {
              sessionId, startedAt: Date.now(), endedAt: Date.now(),
              status: "failed", error: "executeTool no disponible en host",
            });
            plan = undefined;
            throw new Error("executeTool no disponible en host");
          }

          if (mode === "task") {
            heartbeatTimer = setInterval(() => {
              if (plan) heartbeatTaxi(plan.leasedAccount, undefined, { plate: plan.plate, sessionId });
            }, 45000);
            heartbeatTimer.unref?.();
          }
          const rawOutcome = await (ctx as any).executeTool(
            "subagent_run",
            {
              agent: plan.agentName,
              task: item.task,
              mode,
              label: item.label || itemRole,
            },
            { signal: _signal, onUpdate: _onUpdate },
          );

          let executionFailed = !rawOutcome || !!(rawOutcome.isError || rawOutcome.result?.isError);
          let textOutput = "";
          if (rawOutcome?.result?.content?.[0]?.text) {
            textOutput = rawOutcome.result.content[0].text;
          } else if (rawOutcome?.content?.[0]?.text) {
            textOutput = rawOutcome.content[0].text;
          } else if (typeof rawOutcome?.result === "string") {
            textOutput = rawOutcome.result;
          } else if (typeof rawOutcome === "string") {
            textOutput = rawOutcome;
          }
          if (mode === "task" && !textOutput.trim()) {
            executionFailed = true;
            textOutput = "Runner returned no task content";
          }

          if (mode === "background") {
            // Extraer el taskId asignado por subagent_run para el seguimiento de background
            const extractedTaskId =
              rawOutcome?.result?.details?.taskId ||
              rawOutcome?.result?.details?.task_id ||
              rawOutcome?.details?.taskId ||
              rawOutcome?.details?.task_id ||
              (typeof textOutput === "string"
                ? textOutput.match(/[a-z0-9]{8}-[0-9]-[a-z0-9]+/i)?.[0]
                : undefined);

            activeBackgroundPlans.set(plan.ephemeralId, {
              plan,
              sessionId,
              startedAt: Date.now(),
              taskId: extractedTaskId,
            });
            ensureBackgroundSweeper();

            appendTaxiLog("INFO", "EPHEMERAL_AGENT_BACKGROUND_DELEGATED", {
              agent: plan.agentName,
              account: plan.leasedAccount,
              model: plan.fullModelRef,
              sessionId,
              taskId: extractedTaskId,
            });
          } else {
            cleanupEphemeralAgent(plan, {
              sessionId,
              startedAt: Date.now(),
              endedAt: Date.now(),
              status: executionFailed ? "failed" : "completed",
            });
          }

          return {
            itemRole,
            agentName: plan.agentName,
            account: plan.leasedAccount,
            status: executionFailed ? "failed" : "completed",
            output: textOutput,
          };
        } catch (itemErr: any) {
          if (plan && mode === "background") {
            activeBackgroundPlans.set(plan.ephemeralId, {
              plan, sessionId, startedAt: Date.now(), taskId: undefined,
            });
            ensureBackgroundSweeper();
            appendTaxiLog("ERROR", "BATCH_BACKGROUND_LAUNCH_UNCERTAIN", {
              agent: plan.agentName, account: plan.leasedAccount, sessionId,
              error: itemErr.message,
            });
          }
          if (plan && mode !== "background") {
            cleanupEphemeralAgent(plan, {
              sessionId,
              startedAt: Date.now(),
              endedAt: Date.now(),
              status: "failed",
              error: itemErr.message,
            });
          }
          return {
            itemRole,
            agentName: plan?.agentName || "unknown",
            account: plan?.leasedAccount || "unknown",
            status: "failed",
            output: `Error: ${itemErr.message}`,
          };
        } finally {
          if (heartbeatTimer) clearInterval(heartbeatTimer);
        }
      });

      const settled = await Promise.allSettled(promises);
      const results = settled.map((s, idx) => {
        if (s.status === "fulfilled") return s.value;
        return {
          itemRole: items[idx]?.role || `worker-${idx + 1}`,
          agentName: "unknown",
          account: "unknown",
          status: "failed",
          output: `Error fatal de promesa: ${s.reason}`,
        };
      });

      const completedCount = results.filter((r) => r.status === "completed" || r.status === "prepared").length;
      const failedCount = results.filter((r) => r.status === "failed").length;

      const reportLines: string[] = [
        `### Reporte de Despacho Masivo en Paralelo (Fan-Out: ${items.length} Subagentes)`,
        `- **Modo:** \`${mode}\``,
        `- **Tareas Exitosas / Despachadas:** ${completedCount} / ${items.length}`,
        failedCount > 0 ? `- **Tareas con Fallo:** ${failedCount}` : "",
        "",
        "#### Detalle por Subagente Concurrente:",
      ].filter(Boolean);

      results.forEach((r, idx) => {
        reportLines.push(
          `**[${idx + 1}/${items.length}] ${r.itemRole}** (\`${r.agentName}\` · Taxi: \`${r.account}\` · Estado: \`${r.status.toUpperCase()}\`)`,
        );
        reportLines.push(`> ${r.output.split("\n").slice(0, 5).join("\n> ")}`);
        reportLines.push("");
      });

      return {
        content: [{ type: "text", text: reportLines.join("\n") }],
        isError: failedCount > 0,
        details: {
          total: items.length,
          completed: completedCount,
          failed: failedCount,
          results,
        },
      };
    },
  });

  // 4. dc_arena_run — Competición Multi-Modelo en Git Worktrees Aislados (Agent Arena)
  pi.registerTool({
    name: "dc_arena_run",
    label: "DC Agent Arena Run",
    description: "Compara en paralelo dos modelos o enfoques de IA resolviendo la misma tarea en Git worktrees aislados. Corre pruebas, audita el blast-radius (git diff --stat) y genera una tarjeta de puntuación objetiva (Scorecard) determinando el ganador bajo el principio KISS.",
    parameters: {
      type: "object",
      properties: {
        task: {
          type: "string",
          description: "Tarea o requerimiento técnico que resolverán los dos contendientes.",
        },
        candidateA: {
          type: "object",
          description: "Configuración del primer contendiente.",
          properties: {
            name: { type: "string", description: "Nombre de fantasía (ej: 'Contender-Flash')." },
            model: { type: "string", description: "Identificador del modelo (ej: 'gemini-3.8-flash-tiered')." },
            role: { type: "string", description: "Rol asignado." },
            archetype: { type: "string", description: "Arquetipo de subagente opcional." },
            effort: { type: "string", enum: ["low", "medium", "high", "off"] },
          },
          required: ["name", "model"],
        },
        candidateB: {
          type: "object",
          description: "Configuración del segundo contendiente.",
          properties: {
            name: { type: "string", description: "Nombre de fantasía (ej: 'Contender-Sonnet')." },
            model: { type: "string", description: "Identificador del modelo (ej: 'anthropic/claude-3-5-sonnet')." },
            role: { type: "string", description: "Rol asignado." },
            archetype: { type: "string", description: "Arquetipo de subagente opcional." },
            effort: { type: "string", enum: ["low", "medium", "high", "off"] },
          },
          required: ["name", "model"],
        },
        verificationCommand: {
          type: "string",
          description: "Comando de prueba para verificar los cambios en el worktree (ej: 'npm run test:fast'). Si se omite, se evalúa únicamente por adherencia a KISS y blast-radius.",
        },
        seedContext: {
          type: "string",
          description: "Contexto inicial resumido para ambos candidatos.",
        },
      },
      required: ["task", "candidateA", "candidateB"],
    } as any,
    async execute(_id, params: any, _signal, _onUpdate, ctx?: ExtensionContext): Promise<any> {
      const task = String(params.task || "").trim();
      if (!task) {
        return {
          content: [{ type: "text", text: "La tarea no puede estar vacía." }],
          isError: true,
        };
      }

      const candA = params.candidateA;
      const candB = params.candidateB;
      const sessionId = ctx?.sessionManager?.getSessionId?.() || `arena-${Date.now()}`;

      appendTaxiLog("INFO", "ARENA_CONTEST_STARTED", {
        task,
        candA: `${candA.name} (${candA.model})`,
        candB: `${candB.name} (${candB.model})`,
        sessionId,
      });

      const contest = await runArenaContest({
        repoRoot: process.cwd(),
        task,
        verificationCommand: params.verificationCommand,
        candidates: [
          {
            name: candA.name,
            model: candA.model,
            role: candA.role,
            archetype: candA.archetype,
            seedContext: params.seedContext,
            workerFn: async (worktreeDir) => {
              if (typeof (ctx as any)?.executeTool === "function") {
                const plan = prepareEphemeralAgent(
                  {
                    task,
                    role: candA.role || candA.name,
                    label: candA.name,
                    archetype: candA.archetype,
                    model: candA.model,
                    effort: candA.effort,
                    seedContext: params.seedContext,
                    mode: "task",
                    sessionId,
                  },
                  { sessionId, pid: process.pid }
                );
                try {
                  await (ctx as any).executeTool(
                    "subagent_run",
                    {
                      agent: plan.agentName,
                      task,
                      mode: "task",
                      label: `Arena: ${candA.name}`,
                      workspace_root: worktreeDir,
                    },
                    { signal: _signal, onUpdate: _onUpdate }
                  );
                } finally {
                  cleanupEphemeralAgent(plan, {
                    sessionId,
                    startedAt: Date.now(),
                    endedAt: Date.now(),
                    status: "completed",
                  });
                }
              }
            },
          },
          {
            name: candB.name,
            model: candB.model,
            role: candB.role,
            archetype: candB.archetype,
            seedContext: params.seedContext,
            workerFn: async (worktreeDir) => {
              if (typeof (ctx as any)?.executeTool === "function") {
                const plan = prepareEphemeralAgent(
                  {
                    task,
                    role: candB.role || candB.name,
                    label: candB.name,
                    archetype: candB.archetype,
                    model: candB.model,
                    effort: candB.effort,
                    seedContext: params.seedContext,
                    mode: "task",
                    sessionId,
                  },
                  { sessionId, pid: process.pid }
                );
                try {
                  await (ctx as any).executeTool(
                    "subagent_run",
                    {
                      agent: plan.agentName,
                      task,
                      mode: "task",
                      label: `Arena: ${candB.name}`,
                      workspace_root: worktreeDir,
                    },
                    { signal: _signal, onUpdate: _onUpdate }
                  );
                } finally {
                  cleanupEphemeralAgent(plan, {
                    sessionId,
                    startedAt: Date.now(),
                    endedAt: Date.now(),
                    status: "completed",
                  });
                }
              }
            },
          },
        ],
      });

      appendTaxiLog("INFO", "ARENA_CONTEST_FINISHED", {
        task,
        winner: contest.winner,
        reason: contest.evaluationReason,
      });

      return {
        content: [{ type: "text", text: contest.markdownScorecard }],
        details: {
          winner: contest.winner,
          reason: contest.evaluationReason,
          candidates: contest.candidates.map((c) => ({
            name: c.name,
            model: c.model,
            diffStat: c.diffStat,
            verificationStatus: c.verificationStatus,
            durationMs: c.durationMs,
          })),
        },
      };
    },
  });
}
