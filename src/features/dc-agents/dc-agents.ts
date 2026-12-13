import { AgentSession, type ExtensionAPI, type ExtensionContext } from "@earendil-works/pi-coding-agent";
import fs from "node:fs";
import { getDcTaxisPaths } from "../../core/dc-paths.ts";
import { openDcModal } from "../../ui/dc-modal.ts";
import { dcNotifier } from "../../integrations/dc-notify/dc-notifier.ts";
import { syncDcAgents, syncDcSkills, type DcAgentsSyncResult } from "./core/dc-agents-sync.ts";
import {
  dcCleanOrphanedEphemeralAgents,
  isolateSpecializedToolsForOrchestrator,
} from "./core/dc-ephemeral-manager.ts";
import {
  acquireOrchestratorTaxi,
  releaseOrchestratorTaxi,
  leaseTaxi,
  releaseTaxi,
  syncOrchestratorTaxi,
  sendTaxiToWorkshop as dispatcherSendTaxiToWorkshop,
  repairTaxiFromWorkshop,
  loadFleetState,
  saveFleetState,
  withFleetLock,
  getFleetStatusSummary,
  updateTaxiPassengerUsage,
  updateTaxiRechargingState,
} from "./core/dc-taxi-dispatcher.ts";
import { getCachedTaxiQuota, fetchTaxiQuota, probeTaxiQuotaDiagnostic, type DcTaxiQuotaInfo, type DcTaxiQuotaDiagnosticResult } from "./core/dc-taxi-quota.ts";
import { appendTaxiLog } from "./core/dc-taxi-logger.ts";
import { getContextUsageInfo } from "../dc-sidebar/providers/dc-context-provider.ts";
import { fetchJson } from "../../integrations/dc-http/dc-fetch.ts";
import { cliProxyClient } from "../../integrations/dc-cliproxy/dc-cliproxy-client.ts";
import { registerDcEphemeralTools, stopBackgroundSweeper } from "./tools/dc-ephemeral-tools.ts";
import { dcWorktreeManager } from "./core/dc-worktree-manager.ts";
import { TaxiWorkshopCoordinator } from "./core/dc-taxi-workshop.ts";
import { installSubagentInboxInterceptor, uninstallSubagentInboxInterceptor } from "./core/dc-subagent-inbox.ts";
import { registerSubagentInboxTools } from "./tools/dc-subagent-inbox-tools.ts";
import { isVipAccount } from "./core/dc-taxi-accounts.ts";
import { getTaxiLedgerDb, closeTaxiLedgerDb } from "./core/dc-taxi-ledger-db.ts";
import { closeCollaboratorsDatabase } from "./daemon/dc-collaborators-db.ts";
import { closeChatDatabase } from "./daemon/dc-chat-sqlite-db.ts";
import { DcAgentsPanel } from "./views/dc-agents-panel.ts";
import { registerControlDaemonCommands } from "./daemon/dc-control-commands.ts";
import { DcTaxisPanel } from "./views/dc-taxis-panel.ts";

export let activeWorkshopCoordinator: TaxiWorkshopCoordinator | null = null;
export const KNOWN_FATAL_AUTH_ACCOUNTS = new Set<string>();
let extensionLifecycleGeneration = 0;
const activeHandoverSessions = new Set<string>();

// Guardián para distinguir cambios internos de modelo (startup/failover/handover) de selecciones manuales humanas
let isInternalModelSwitch = false;
let exitHandlerRegistered = false;
let latestFleetPathForExit: string | undefined;
let activeHeadlessTaxiLease: {
  account: string;
  sessionId: string;
  plate: string;
  fleetPath?: string;
} | null = null;

function releaseActiveHeadlessTaxiLease(): void {
  const lease = activeHeadlessTaxiLease;
  if (!lease) return;
  activeHeadlessTaxiLease = null;
  try {
    releaseTaxi(
      lease.account,
      lease.sessionId,
      lease.fleetPath,
      undefined,
      undefined,
      { pid: process.pid, plate: lease.plate },
    );
  } catch {
    /* noop */
  }
}

export async function resolveModelForTaxiAccount(
  account: string,
  ctxModel: { provider?: string; id?: string } | undefined,
  modelRegistry:
    | {
        getAvailable?: () => Promise<any[]> | any[];
        find?: (provider: string, id: string) => any;
      }
    | undefined,
  preferredBaseModel?: string,
): Promise<any | undefined> {
  if (!modelRegistry) return undefined;
  const targetProvider = "cpam";
  const rawCtxProvider = ctxModel?.provider?.trim().toLowerCase();
  const rawCtxId = ctxModel?.id?.trim();
  const slashIdx = rawCtxId ? rawCtxId.indexOf("/") : -1;
  const baseSuffix = slashIdx >= 0 ? rawCtxId!.slice(slashIdx + 1) : rawCtxId;

  const availableRaw = await modelRegistry.getAvailable?.();
  const available = Array.isArray(availableRaw) ? availableRaw : [];

  const findCandidate = (candidateId: string) => {
    const byFind = modelRegistry.find?.(targetProvider, candidateId);
    if (byFind) return byFind;
    return available.find(
      (m: any) =>
        (m?.provider === targetProvider || !m?.provider) &&
        (m?.id === candidateId || m?.id === `${targetProvider}/${candidateId}`),
    );
  };

  const candidates: string[] = [];
  if (preferredBaseModel?.trim()) {
    candidates.push(`${account}/${preferredBaseModel.trim()}`);
  }
  if (baseSuffix && (!rawCtxProvider || rawCtxProvider === "cpam")) {
    const ctxCandidate = `${account}/${baseSuffix}`;
    if (!candidates.includes(ctxCandidate)) {
      candidates.push(ctxCandidate);
    }
  }
  for (const fallbackBase of ["gemini-3.8-flash-tiered", "gemini-3.8-flash-high"]) {
    const id = `${account}/${fallbackBase}`;
    if (!candidates.includes(id)) {
      candidates.push(id);
    }
  }

  for (const candidateId of candidates) {
    const found = findCandidate(candidateId);
    if (found) return found;
  }

  return available.find(
    (m: any) =>
      typeof m?.id === "string" &&
      (m.id.startsWith(`${account}/`) || m.id.startsWith(`${targetProvider}/${account}/`)),
  );
}

function handleProcessExit(): void {
  try {
    extensionLifecycleGeneration++;
    stopBackgroundSweeper();
    activeWorkshopCoordinator?.dispose();
    if (!process.argv.includes("rpc")) {
      releaseOrchestratorTaxi(undefined, process.pid, latestFleetPathForExit);
      releaseActiveHeadlessTaxiLease();
    }
  } catch {
    /* noop */
  }
}

export function extractAccountFromModelId(modelId?: string): string | undefined {
  if (!modelId) return undefined;
  const match = modelId.match(/(?:^|\/|\b)(ac-?\d+|cc-?\d+|uc[-_]?\d+|ap[-_]?\d+|zerolimit|mwapi|nvidia|deepseek)(?:\/|\b|$)/i);
  if (match) return match[1].toLowerCase();
  for (const part of modelId.split("/")) {
    const lower = part.trim().toLowerCase();
    if (/^ac-?\d+$/.test(lower) || isVipAccount(lower)) {
      return lower;
    }
  }
  return undefined;
}

/**
 * Resume cualquier motivo de error o fallo a máximo 3 palabras concisas.
 */
export function sanitizeWorkshopReason(reason?: string): string {
  if (!reason || typeof reason !== "string") {
    return "Google Auth Error";
  }

  const clean = reason.replace(/[^\w\s-]/g, " ").trim();
  const words = clean.split(/\s+/).filter(Boolean);

  if (words.length === 0) {
    return "Google Auth Error";
  }

  // Si ya tiene <= 3 palabras y contiene un identificador de cuenta (ej: "Auth Error ac-17"), respetarlo
  const lower = reason.toLowerCase();
  const acMatch = lower.match(/\bac-?\d+\b/);
  if (words.length <= 3 && acMatch) {
    return words.slice(0, 3).join(" ");
  }

  // Mapeos canónicos a motivos breves (máximo 3 palabras)
  if (
    lower.includes("tos_violation") ||
    lower.includes("terms of service") ||
    lower.includes("violation of terms")
  ) {
    return "Violacion ToS";
  }
  if (lower.includes("google auth") || lower.includes("auth error") || lower.includes("fatal_auth")) {
    return "Google Auth Error";
  }
  if (
    lower.includes("account disabled") ||
    lower.includes("deshabilitada") ||
    lower.includes("cuenta deshabilitada")
  ) {
    return "Cuenta Deshabilitada";
  }
  if (lower.includes("token revoked") || lower.includes("revocad")) {
    return "Token Revocado";
  }
  if (
    lower.includes("permission_denied") ||
    lower.includes("permission denied") ||
    lower.includes("permiso denegado") ||
    lower.includes("forbidden") ||
    /\b403\b/.test(lower)
  ) {
    return "Permiso Denegado";
  }
  if (
    lower.includes("invalid_grant") ||
    lower.includes("credencial invalida") ||
    lower.includes("invalid credential") ||
    lower.includes("api key")
  ) {
    return "Credencial Invalida";
  }
  if (
    lower.includes("unauthorized") ||
    lower.includes("authentication") ||
    /\b401\b/.test(lower)
  ) {
    return "Google Auth Error";
  }

  // Fallback para cualquier otro error: resumir a máximo 3 palabras limpias
  return words.slice(0, 3).join(" ");
}

/**
 * Envía una unidad de taxi al taller asegurando que el motivo no supere 3 palabras.
 */
export function sendTaxiToWorkshop(
  account: string,
  reason: string,
  fleetPath?: string,
): boolean {
  let existingAccounts: string[] | undefined;
  try {
    if (fleetPath && fs.existsSync(fleetPath)) {
      const raw = JSON.parse(fs.readFileSync(fleetPath, "utf8"));
      if (raw?.fleet) existingAccounts = Object.keys(raw.fleet);
    }
  } catch {
    /* defensive */
  }
  return dispatcherSendTaxiToWorkshop(account, sanitizeWorkshopReason(reason), fleetPath, existingAccounts);
}

export function isProviderAuthError(errorMessage?: string, statusCode?: number): boolean {
  if (!errorMessage && !statusCode) return false;

  // 1. Un timeout (ej: 'Request timed out after 400ms', ECONNREFUSED, ETIMEDOUT) NO debe mandar un taxi al taller.
  if (errorMessage) {
    const msg = errorMessage.toLowerCase();
    if (
      msg.includes("timed out") ||
      msg.includes("timeout") ||
      msg.includes("econnrefused") ||
      msg.includes("etimedout") ||
      msg.includes("econnreset") ||
      msg.includes("enotfound") ||
      msg.includes("network error")
    ) {
      return false;
    }
  }

  // 2. Solo errores fatales de autenticación (401, 403, invalid_grant, token revoked, account disabled)
  if (statusCode === 401 || statusCode === 403) return true;
  if (statusCode === 400) {
    if (!errorMessage) return false;
    const msg = errorMessage.toLowerCase();
    return (
      msg.includes("invalid_grant") ||
      msg.includes("unauthorized") ||
      msg.includes("fatal_auth") ||
      msg.includes("auth error") ||
      msg.includes("authentication") ||
      msg.includes("token revoked") ||
      msg.includes("account disabled") ||
      msg.includes("deshabilitada") ||
      msg.includes("api key")
    );
  }

  if (!errorMessage) return false;
  const msg = errorMessage.toLowerCase();

  return (
    /\b(401|403)\b/.test(msg) ||
    msg.includes("tos_violation") ||
    msg.includes("terms of service") ||
    msg.includes("unauthorized") ||
    msg.includes("forbidden") ||
    msg.includes("fatal_auth") ||
    msg.includes("auth error") ||
    msg.includes("authentication") ||
    msg.includes("permission_denied") ||
    msg.includes("permission denied") ||
    msg.includes("token revoked") ||
    msg.includes("account disabled") ||
    msg.includes("deshabilitada") ||
    msg.includes("invalid_grant") ||
    msg.includes("invalid api key") ||
    msg.includes("api key")
  );
}

export async function auditAccountForWorkshop(
  account: string,
  fleetPath?: string,
  fetcher?: (account: string) => Promise<any>,
): Promise<boolean> {
  const normAc = account.toLowerCase();
  const entryGen = extensionLifecycleGeneration;

  // Snapshot de workshopSince para asegurar reparación condicional contra colisiones de generación
  let snapshotWorkshopSince: number | undefined;
  let isCurrentlyInWorkshop = false;
  try {
    const fleetSummary = getFleetStatusSummary(fleetPath);
    const unit = fleetSummary.units.find((u) => u.account === account);
    if (unit && unit.status === "en_taller") {
      isCurrentlyInWorkshop = true;
      snapshotWorkshopSince = unit.workshopSince;
    }
  } catch {
    /* defensive */
  }

  const initialFatal = KNOWN_FATAL_AUTH_ACCOUNTS.has(normAc);
  const auditStillCurrent = (): boolean => {
    if (entryGen !== extensionLifecycleGeneration || KNOWN_FATAL_AUTH_ACCOUNTS.has(normAc) !== initialFatal) return false;
    const unit = getFleetStatusSummary(fleetPath).units.find((u) => u.account === account);
    return isCurrentlyInWorkshop
      ? unit?.status === "en_taller" && unit.workshopSince === snapshotWorkshopSince
      : unit?.status !== "en_taller";
  };

  // Si se provee fetcher (sonda diagnóstica de prueba o inyectada)
  if (fetcher) {
    try {
      const diag = await probeTaxiQuotaDiagnostic(account, {
        fetcher: async () => fetcher(account),
        canCommit: auditStillCurrent,
      });

      if (!auditStillCurrent()) {
        return false;
      }

      if (diag && diag.isValid) {
        if (isCurrentlyInWorkshop) {
          const repaired = repairTaxiFromWorkshop(
            account,
            fleetPath,
            undefined,
            () => diag,
            { expectedWorkshopSince: snapshotWorkshopSince },
          );
          if (repaired) {
            KNOWN_FATAL_AUTH_ACCOUNTS.delete(normAc);
          }
        } else {
          KNOWN_FATAL_AUTH_ACCOUNTS.delete(normAc);
        }
        return false;
      }
      // An injected diagnostic is the complete probe; invalid results must not
      // fall through to an unrelated live management request.
      return false;
    } catch (err: any) {
      if (entryGen !== extensionLifecycleGeneration) {
        return false;
      }
      const status = err?.status || err?.statusCode;
      const msg = (err?.message || String(err)).toLowerCase();

      if (isProviderAuthError(msg, status)) {
        KNOWN_FATAL_AUTH_ACCOUNTS.add(normAc);
        const rawReason = err?.message || `HTTP ${status || 401}`;
        const reason = sanitizeWorkshopReason(rawReason);
        sendTaxiToWorkshop(account, reason, fleetPath);
        return true;
      }

      // A transient injected probe failure is not fresh authentication evidence.
      return false;
    }
  }

  // 1. Consulta de diagnóstico de cuota / autenticación contra CLIProxy (:8317)
  try {
    const res = await cliProxyClient.getManagement<any>(`/auth-files`, {
      timeoutMs: 1500,
    }).catch(() => null);

    if (entryGen !== extensionLifecycleGeneration) {
      return false;
    }

    if (res && Array.isArray(res.files)) {
      // Si el archivo de cuenta existe en CLIProxy y está marcado como disabled o status no active
      const disabledFile = res.files.find(
        (f: any) =>
          (f.name?.includes(account) || f.id?.includes(account) || f.account?.includes(account)) &&
          (f.disabled === true || f.status === "disabled" || f.unavailable === true),
      );
      if (disabledFile) {
        KNOWN_FATAL_AUTH_ACCOUNTS.add(normAc);
        sendTaxiToWorkshop(account, "Cuenta Deshabilitada", fleetPath);
        return true;
      }
    }

    // 2. Sonda diagnóstica en producción (camino real sin fetcher) para validación de recuperación fresca
    let diag: DcTaxiQuotaDiagnosticResult | undefined;
    try {
      diag = await probeTaxiQuotaDiagnostic(account, {
        canCommit: auditStillCurrent,
      });
    } catch (probeErr: any) {
      if (entryGen !== extensionLifecycleGeneration) {
        return false;
      }
      const pStatus = probeErr?.status || probeErr?.statusCode;
      const pMsg = (probeErr?.message || String(probeErr)).toLowerCase();
      if (isProviderAuthError(pMsg, pStatus)) {
        KNOWN_FATAL_AUTH_ACCOUNTS.add(normAc);
        sendTaxiToWorkshop(account, sanitizeWorkshopReason(probeErr?.message || `HTTP ${pStatus || 401}`), fleetPath);
        return true;
      }
      if (KNOWN_FATAL_AUTH_ACCOUNTS.has(normAc)) {
        sendTaxiToWorkshop(account, sanitizeWorkshopReason(`Auth Error ${account}`), fleetPath);
        return true;
      }
      return false;
    }

    if (!auditStillCurrent()) {
      return false;
    }

    if (diag && diag.isValid) {
      if (isCurrentlyInWorkshop) {
        const repaired = repairTaxiFromWorkshop(
          account,
          fleetPath,
          undefined,
          () => diag,
          { expectedWorkshopSince: snapshotWorkshopSince },
        );
        if (repaired) {
          KNOWN_FATAL_AUTH_ACCOUNTS.delete(normAc);
        }
      } else {
        KNOWN_FATAL_AUTH_ACCOUNTS.delete(normAc);
      }
      return false;
    }

    if (KNOWN_FATAL_AUTH_ACCOUNTS.has(normAc)) {
      sendTaxiToWorkshop(account, sanitizeWorkshopReason(`Auth Error ${account}`), fleetPath);
      return true;
    }
  } catch (err: any) {
    if (entryGen !== extensionLifecycleGeneration) {
      return false;
    }
    const status = err?.status || err?.statusCode;
    const msg = (err?.message || String(err)).toLowerCase();

    if (isProviderAuthError(msg, status)) {
      KNOWN_FATAL_AUTH_ACCOUNTS.add(normAc);
      const rawReason = err?.message || `HTTP ${status || 401}`;
      const reason = sanitizeWorkshopReason(rawReason);
      sendTaxiToWorkshop(account, reason, fleetPath);
      return true;
    }

    if (KNOWN_FATAL_AUTH_ACCOUNTS.has(normAc)) {
      sendTaxiToWorkshop(account, sanitizeWorkshopReason(`Auth Error ${account}`), fleetPath);
      return true;
    }

    return false;
  }

  return false;
}

export async function auditFleetAccountsForWorkshop(
  accounts: string[],
  fleetPath?: string,
  fetcher?: (account: string) => Promise<any>,
): Promise<string[]> {
  const entryGen = extensionLifecycleGeneration;
  const sentToWorkshop: string[] = [];
  for (const ac of accounts) {
    if (entryGen !== extensionLifecycleGeneration) break;
    const sent = await auditAccountForWorkshop(ac, fleetPath, fetcher);
    if (entryGen !== extensionLifecycleGeneration) break;
    if (sent) {
      sentToWorkshop.push(ac);
    }
  }
  return sentToWorkshop;
}

export function handleTurnEndForWorkshop(
  event: any,
  ctx: Partial<ExtensionContext> & { model?: any; fleetPath?: string },
  fleetPath?: string,
): { sent: boolean; account?: string; reason?: string } {
  const resolvedFleetPath = fleetPath || (ctx as any)?.fleetPath;
  const message = event?.message;
  const stopReason = message?.stopReason;
  const errorMessage = message?.errorMessage || message?.error || "";
  const status = message?.status ?? message?.statusCode;

  const isAuthError =
    (stopReason === "error" || Boolean(status)) &&
    (isProviderAuthError(errorMessage, status) ||
      status === 401 ||
      status === 403);

  if (!isAuthError) {
    return { sent: false };
  }

  // Identificar la cuenta del taxi activo
  const currentModelId = ctx.model ? `${ctx.model.provider || "cpam"}/${ctx.model.id}` : undefined;
  let account: string | undefined;

  if (currentModelId) {
    const match = currentModelId.match(/(ac-?\d+)/i);
    if (match) {
      account = match[1].toLowerCase();
    }
  }

  if (!account) {
    let existingAccounts: string[] | undefined;
    try {
      if (resolvedFleetPath && fs.existsSync(resolvedFleetPath)) {
        const raw = JSON.parse(fs.readFileSync(resolvedFleetPath, "utf8"));
        if (raw?.fleet) existingAccounts = Object.keys(raw.fleet);
      }
    } catch {
      /* defensive */
    }
    const sessionId = (ctx as any)?.sessionManager?.getSessionId?.() || `ambient-${Date.now()}`;
    const fleetSummary = getFleetStatusSummary(resolvedFleetPath, existingAccounts);
    const myTaxi = fleetSummary.units.find(
      (u) => u.passenger && (u.passenger.sessionId === sessionId || u.passenger.pid === process.pid),
    );
    if (myTaxi) {
      account = myTaxi.account;
    }
  }

  if (account) {
    const rawReason = errorMessage || `HTTP ${status || 401}`;
    const reason = sanitizeWorkshopReason(rawReason);
    sendTaxiToWorkshop(account, reason, resolvedFleetPath);
    return { sent: true, account, reason };
  }

  return { sent: false };
}

/**
 * Relevo automático por avería del orquestador en turn_end:
 * Exclusivo para terminales interactivas TUI, con reserva transaccional y rollback
 * completo si el modelo de destino no existe o setModel devuelve false/rechaza.
 */
async function restoreRuntimeModel(pi: ExtensionAPI, ctx: Partial<ExtensionContext>, model: any): Promise<boolean> {
  try {
    isInternalModelSwitch = true;
    if (await pi.setModel(model) !== false) return true;
  } catch {
    // A failed compensation must remain visible to the caller and operator.
  } finally {
    isInternalModelSwitch = false;
  }
  appendTaxiLog("ERROR", "TAXI_ORCHESTRATOR_COMPENSATION_FAILED", { model: model?.id });
  if (ctx.hasUI) {
    dcNotifier.notify(ctx as ExtensionContext, "Desalineación de modelo", "No se pudo restaurar el modelo anterior. Revisa la reserva antes de continuar.", "error");
  }
  return false;
}

export async function handleTurnEndFailover(
  failedAccount: string,
  ctx: Partial<ExtensionContext> & { model?: any; sessionManager?: any; modelRegistry?: any; mode?: string; hasUI?: boolean; fleetPath?: string },
  pi?: ExtensionAPI,
  fleetPath?: string,
): Promise<{ performed: boolean; candidateAccount?: string; compensationFailed?: boolean }> {
  // 1. Guardián interactivo estricto: solo terminal interactiva TUI puede adquirir/relevar taxi de orquestador
  const isInteractiveTerminal = Boolean(ctx.hasUI && ctx.mode === "tui" && !process.argv.includes("rpc"));
  if (!isInteractiveTerminal) {
    return { performed: false };
  }

  const entryGen = extensionLifecycleGeneration;

  const resolvedFleetPath = fleetPath || (ctx as any)?.fleetPath || getDcTaxisPaths().fleetState;
  const sessionId = ctx.sessionManager?.getSessionId?.() || `ambient-${Date.now()}`;
  const previousModel = ctx.model;
  const currentModelId = ctx.model ? `${ctx.model.provider || "cpam"}/${ctx.model.id}` : undefined;

  let existingAccounts: string[] | undefined;
  try {
    if (resolvedFleetPath && fs.existsSync(resolvedFleetPath)) {
      const raw = JSON.parse(fs.readFileSync(resolvedFleetPath, "utf8"));
      if (raw?.fleet) existingAccounts = Object.keys(raw.fleet);
    }
  } catch {
    /* defensive */
  }

  // 2. Adquirir candidato libre excluyendo la cuenta averiada
  const taxiResult = acquireOrchestratorTaxi(
    sessionId,
    currentModelId,
    resolvedFleetPath,
    process.pid,
    existingAccounts,
    "gemini-3.8-flash-tiered",
    "cpam",
    [failedAccount],
  );

  if (!taxiResult || taxiResult.account === failedAccount || !taxiResult.modelId) {
    return { performed: false };
  }

  const candidateAccount = taxiResult.account;
  let candidatePlate: string | undefined;
  let candidateStartedAt: number | undefined;

  // 3. Snapshot atómico bajo fleet lock para validación de titularidad en rollback (Risk: item 4)
  withFleetLock(resolvedFleetPath, () => {
    const state = loadFleetState(resolvedFleetPath, existingAccounts);
    const cand = state.fleet[candidateAccount];
    if (
      cand &&
      cand.status === "ocupado" &&
      cand.passenger &&
      cand.passenger.type === "orchestrator" &&
      cand.passenger.sessionId === sessionId &&
      cand.passenger.pid === process.pid
    ) {
      candidatePlate = cand.passenger.plate;
      candidateStartedAt = cand.passenger.startedAt;
    }
  });

  const isCandidateStillOwned = (): boolean => {
    let owned = false;
    withFleetLock(resolvedFleetPath, () => {
      const state = loadFleetState(resolvedFleetPath, existingAccounts);
      const cand = state.fleet[candidateAccount];
      if (
        cand &&
        cand.status === "ocupado" &&
        cand.passenger &&
        cand.passenger.type === "orchestrator" &&
        cand.passenger.sessionId === sessionId &&
        cand.passenger.pid === process.pid &&
        (!candidatePlate || cand.passenger.plate === candidatePlate) &&
        (candidateStartedAt === undefined || cand.passenger.startedAt === candidateStartedAt)
      ) {
        owned = true;
      }
    });
    return owned;
  };

  const rollbackCandidate = () => {
    withFleetLock(resolvedFleetPath, () => {
      const state = loadFleetState(resolvedFleetPath, existingAccounts);
      const candUnit = state.fleet[candidateAccount];
      if (
        candUnit &&
        candUnit.status === "ocupado" &&
        candUnit.passenger &&
        candUnit.passenger.type === "orchestrator" &&
        candUnit.passenger.sessionId === sessionId &&
        candUnit.passenger.pid === process.pid &&
        (!candidatePlate || candUnit.passenger.plate === candidatePlate) &&
        (candidateStartedAt === undefined || candUnit.passenger.startedAt === candidateStartedAt)
      ) {
        candUnit.passenger = null;
        candUnit.status = "libre";
        const quota = getCachedTaxiQuota(candidateAccount);
        updateTaxiRechargingState(candUnit, quota);
        saveFleetState(state, resolvedFleetPath);
        appendTaxiLog("INFO", "TAXI_ORCHESTRATOR_FAILOVER_ROLLBACK", {
          candidateAccount,
          failedAccount,
          sessionId,
          pid: process.pid,
          plate: candidatePlate,
          startedAt: candidateStartedAt,
        });
      } else {
        appendTaxiLog("WARN", "TAXI_ORCHESTRATOR_FAILOVER_ROLLBACK_SKIPPED_GENERATION_MISMATCH", {
          candidateAccount,
          expectedStartedAt: candidateStartedAt,
          actualStartedAt: candUnit?.passenger?.startedAt,
          expectedPlate: candidatePlate,
          actualPlate: candUnit?.passenger?.plate,
        });
      }
    });
  };

  // 4. Si no existe pi runtime o setModel, abortar y revertir candidato
  if (!pi || typeof (pi as any).setModel !== "function") {
    rollbackCandidate();
    appendTaxiLog("WARN", "TAXI_ORCHESTRATOR_FAILOVER_UNSUPPORTED", {
      reason: "no_pi_runtime_api",
      candidateAccount,
      failedAccount,
    });
    return { performed: false };
  }

  // 5. Resolver modelo destino en modelRegistry
  const slashIdx = taxiResult.modelId.indexOf("/");
  const targetProvider = slashIdx > 0 ? taxiResult.modelId.slice(0, slashIdx) : "cpam";
  const targetId = slashIdx > 0 ? taxiResult.modelId.slice(slashIdx + 1) : taxiResult.modelId;

  let foundModel: any = undefined;
  try {
    const available = await (ctx as any).modelRegistry?.getAvailable?.();
    foundModel = ctx.modelRegistry?.find?.(targetProvider, targetId)
      || (Array.isArray(available) ? available.find((m: any) => m.id === targetId || m.id === taxiResult.modelId) : undefined);

    if (!foundModel) {
      const fallbackId = `${taxiResult.account}/gemini-3.8-flash-tiered`;
      foundModel = ctx.modelRegistry?.find?.(targetProvider, fallbackId)
        || (Array.isArray(available) ? available.find((m: any) => m.id === fallbackId || m.id === `${targetProvider}/${fallbackId}`) : undefined);
    }
  } catch {
    /* defensive */
  }

  // Validación de titularidad y ciclo de vida tras await getAvailable (sin locks cruzando await)
  if (entryGen !== extensionLifecycleGeneration || !isCandidateStillOwned()) {
    appendTaxiLog("WARN", "TAXI_ORCHESTRATOR_FAILOVER_ABORTED_OWNERSHIP_LOST", {
      candidateAccount,
      failedAccount,
      sessionId,
      pid: process.pid,
    });
    return { performed: false };
  }

  // 6. Si no se encuentra el modelo destino, rollback
  if (!foundModel) {
    rollbackCandidate();
    appendTaxiLog("WARN", "TAXI_ORCHESTRATOR_FAILOVER_FAILED", {
      reason: "missing_target_model",
      candidateAccount,
      targetModelId: taxiResult.modelId,
    });
    return { performed: false };
  }

  // 7. Intentar setModel: rollback si devuelve false o rechaza
  let switchConfirmed = false;
  try {
    isInternalModelSwitch = true;
    const switchRes = await (pi as any).setModel(foundModel);
    if (switchRes !== false) {
      switchConfirmed = true;
      if (foundModel.id?.includes("gemini-3.8-flash-tiered") || foundModel.id?.includes("gemini-3.8-flash-high")) {
        try {
          (pi as any).setThinkingLevel?.("medium");
        } catch {
          /* optional */
        }
      }
    }
  } catch (err: any) {
    switchConfirmed = false;
    appendTaxiLog("WARN", "TAXI_ORCHESTRATOR_FAILOVER_REJECTED", {
      candidateAccount,
      failedAccount,
      error: err?.message || String(err),
    });
  } finally {
    isInternalModelSwitch = false;
  }

  // Validación de titularidad y ciclo de vida tras await setModel (sin locks cruzando await)
  // Si se confirmó setModel pero se perdió la titularidad o finalizó el ciclo de vida, compensar al modelo previo
  if (entryGen !== extensionLifecycleGeneration || !isCandidateStillOwned()) {
    if (switchConfirmed && previousModel && entryGen === extensionLifecycleGeneration && typeof (pi as any).setModel === "function") {
      if (!await restoreRuntimeModel(pi!, ctx, previousModel)) {
        return { performed: false, candidateAccount, compensationFailed: true };
      }
    }
    appendTaxiLog("WARN", "TAXI_ORCHESTRATOR_FAILOVER_ABORTED_OWNERSHIP_LOST_POST_SETMODEL", {
      candidateAccount,
      failedAccount,
      sessionId,
      pid: process.pid,
    });
    return { performed: false };
  }

  if (!switchConfirmed) {
    rollbackCandidate();
    return { performed: false };
  }

  if (ctx.model) {
    ctx.model = foundModel;
  }

  if (ctx.hasUI) {
    dcNotifier.notify(
      ctx as ExtensionContext,
      "🚕 Supervisor de Taxis",
      `Relevo automático por avería: ${failedAccount.toUpperCase()} → ${candidateAccount.toUpperCase()} (${foundModel.id})`,
      "warning",
    );
  }

  return { performed: true, candidateAccount };
}

/**
 * Supervisor de cuota para el orquestador: si la cuota cae < 10%, realiza relevo
 * automático a una nueva unidad libre de CPAM y manda la unidad anterior a 'recargando'.
 */
export async function handleOrchestratorQuotaHandover(
  ctx: Partial<ExtensionContext> & { model?: any; mode?: string; hasUI?: boolean },
  pi?: ExtensionAPI,
  fleetPath?: string,
  quotaGetter?: (account: string) => DcTaxiQuotaInfo | undefined,
): Promise<{ performed: boolean; previousAccount?: string; newAccount?: string; compensationFailed?: boolean }> {
  // Guardián interactivo estricto: solo terminal interactiva TUI puede adquirir/relevar taxi de orquestador
  const isInteractiveTerminal = Boolean(ctx.hasUI && ctx.mode === "tui" && !process.argv.includes("rpc"));
  if (!isInteractiveTerminal) {
    return { performed: false };
  }

  const sessionId = ctx.sessionManager?.getSessionId?.() || `ambient-${Date.now()}`;
  if (activeHandoverSessions.has(sessionId)) {
    return { performed: false };
  }
  activeHandoverSessions.add(sessionId);

  try {
    return await doHandleOrchestratorQuotaHandover(ctx, pi, fleetPath, quotaGetter, sessionId);
  } finally {
    activeHandoverSessions.delete(sessionId);
  }
}

async function doHandleOrchestratorQuotaHandover(
  ctx: Partial<ExtensionContext> & { model?: any; mode?: string; hasUI?: boolean },
  pi?: ExtensionAPI,
  fleetPath?: string,
  quotaGetter?: (account: string) => DcTaxiQuotaInfo | undefined,
  sessionId?: string,
): Promise<{ performed: boolean; previousAccount?: string; newAccount?: string; compensationFailed?: boolean }> {
  const entryGen = extensionLifecycleGeneration;
  const resolvedFleetPath = fleetPath || getDcTaxisPaths().fleetState;
  const previousModel = ctx.model;

  // Identificar la cuenta activa del orquestador
  const currentModelId = ctx.model ? `${ctx.model.provider || "cpam"}/${ctx.model.id}` : undefined;
  let account: string | undefined;

  if (currentModelId) {
    const match = currentModelId.match(/(ac-?\d+)/i);
    if (match) {
      account = match[1].toLowerCase();
    }
  }

  const resolvedSessionId = sessionId || ctx.sessionManager?.getSessionId?.() || `ambient-${Date.now()}`;

  if (!account) {
    const fleetSummary = getFleetStatusSummary(resolvedFleetPath);
    const myTaxi = fleetSummary.units.find(
      (u) => u.passenger && u.passenger.sessionId === resolvedSessionId && u.passenger.pid === process.pid,
    );
    if (myTaxi) {
      account = myTaxi.account;
    }
  }

  if (!account) {
    return { performed: false };
  }

  let qInfo: DcTaxiQuotaInfo | undefined;
  if (quotaGetter) {
    qInfo = quotaGetter(account);
  } else {
    try {
      qInfo = await fetchTaxiQuota(account, { canCommit: () => entryGen === extensionLifecycleGeneration });
    } catch {
      qInfo = getCachedTaxiQuota(account);
    }
  }

  if (entryGen !== extensionLifecycleGeneration) {
    return { performed: false };
  }

  // Evaluar cuota según la familia del modelo activo (Claude vs Gemini)
  let effectivePct = qInfo?.gemini5hPct;
  if (currentModelId && /claude/i.test(currentModelId)) {
    effectivePct = qInfo?.claude5hPct ?? qInfo?.gemini5hPct;
  }

  if (typeof effectivePct !== "number") {
    return { performed: false };
  }

  if (effectivePct >= 10) {
    return { performed: false };
  }

  const previousAccount = account;

  // 1. Cargar las cuentas existentes en el fleetPath para no inventar cuentas de CPAM externas en tests
  let existingAccounts: string[] | undefined;
  try {
    if (resolvedFleetPath && fs.existsSync(resolvedFleetPath)) {
      const raw = JSON.parse(fs.readFileSync(resolvedFleetPath, "utf8"));
      if (raw?.fleet) existingAccounts = Object.keys(raw.fleet);
    }
  } catch {
    /* defensive */
  }

  // Inspeccionar y registrar la placa de reserva actual bajo lock (estricto sessionId AND pid)
  let previousPlate: string | undefined;
  withFleetLock(resolvedFleetPath, () => {
    const state = loadFleetState(resolvedFleetPath, existingAccounts);
    const prevUnit = state.fleet[previousAccount];
    if (
      prevUnit &&
      prevUnit.status === "ocupado" &&
      prevUnit.passenger &&
      prevUnit.passenger.type === "orchestrator" &&
      prevUnit.passenger.sessionId === sessionId &&
      prevUnit.passenger.pid === process.pid
    ) {
      previousPlate = prevUnit.passenger.plate;
    }
  });

  // 2. Intentar reservar candidato libre excluyendo el actual
  const handoverModelId = currentModelId && currentModelId.includes(previousAccount)
    ? currentModelId
    : `cpam/${previousAccount}/gemini-3.8-flash-tiered`;

  if (entryGen !== extensionLifecycleGeneration) {
    return { performed: false, previousAccount };
  }

  const taxiResult = acquireOrchestratorTaxi(
    resolvedSessionId,
    handoverModelId,
    resolvedFleetPath,
    process.pid,
    existingAccounts,
    /claude/i.test(handoverModelId) ? handoverModelId.split("/").pop()! : "gemini-3.8-flash-tiered",
    "cpam",
    [previousAccount],
  );

  if (taxiResult && taxiResult.account !== previousAccount) {
    const candidateAccount = taxiResult.account;
    let candidatePlate: string | undefined;
    let candidateStartedAt: number | undefined;

    // Snapshot atómico de la generación e identidad exacta del candidato asignado
    withFleetLock(resolvedFleetPath, () => {
      const state = loadFleetState(resolvedFleetPath, existingAccounts);
      const cand = state.fleet[candidateAccount];
      if (
        cand &&
        cand.status === "ocupado" &&
        cand.passenger &&
        cand.passenger.type === "orchestrator" &&
        cand.passenger.sessionId === resolvedSessionId &&
        cand.passenger.pid === process.pid
      ) {
        candidatePlate = cand.passenger.plate;
        candidateStartedAt = cand.passenger.startedAt;
      }
    });

    const rollbackCandidate = () => {
      withFleetLock(resolvedFleetPath, () => {
        const state = loadFleetState(resolvedFleetPath, existingAccounts);
        const candUnit = state.fleet[candidateAccount];
        // Validar titularidad y generación exacta antes de revertir
        if (
          candUnit &&
          candUnit.status === "ocupado" &&
          candUnit.passenger &&
          candUnit.passenger.type === "orchestrator" &&
          candUnit.passenger.sessionId === resolvedSessionId &&
          candUnit.passenger.pid === process.pid &&
          (!candidatePlate || candUnit.passenger.plate === candidatePlate) &&
          (candidateStartedAt === undefined || candUnit.passenger.startedAt === candidateStartedAt)
        ) {
          candUnit.passenger = null;
          candUnit.status = "libre";
          const quota = quotaGetter ? quotaGetter(candidateAccount) : getCachedTaxiQuota(candidateAccount);
          updateTaxiRechargingState(candUnit, quota);
          saveFleetState(state, resolvedFleetPath);
          appendTaxiLog("INFO", "TAXI_ORCHESTRATOR_HANDOVER_ROLLBACK", {
            candidateAccount,
            previousAccount,
            sessionId: resolvedSessionId,
            pid: process.pid,
            plate: candidatePlate,
            startedAt: candidateStartedAt,
          });
        } else {
          appendTaxiLog("WARN", "TAXI_ORCHESTRATOR_ROLLBACK_SKIPPED_GENERATION_MISMATCH", {
            candidateAccount,
            expectedStartedAt: candidateStartedAt,
            actualStartedAt: candUnit?.passenger?.startedAt,
            expectedPlate: candidatePlate,
            actualPlate: candUnit?.passenger?.plate,
          });
        }
      });
    };

    // Si no existe API de Pi o setModel no es una función, abortar y revertir candidato
    if (!pi || typeof (pi as any).setModel !== "function" || entryGen !== extensionLifecycleGeneration) {
      rollbackCandidate();
      appendTaxiLog("WARN", "TAXI_ORCHESTRATOR_HANDOVER_UNSUPPORTED", {
        reason: "no_pi_runtime_api_or_disposed",
        candidateAccount,
        previousAccount,
      });
      return { performed: false, previousAccount };
    }

    // Resolver modelo destino en modelRegistry
    const slashIdx = taxiResult.modelId.indexOf("/");
    const targetProvider = slashIdx > 0 ? taxiResult.modelId.slice(0, slashIdx) : "cpam";
    const targetId = slashIdx > 0 ? taxiResult.modelId.slice(slashIdx + 1) : taxiResult.modelId;

    let foundModel: any = undefined;
    try {
      const available = await (ctx as any).modelRegistry?.getAvailable?.();
      foundModel = ctx.modelRegistry?.find?.(targetProvider, targetId)
        || (Array.isArray(available) ? available.find((m: any) => m.id === targetId || m.id === taxiResult.modelId) : undefined);

      if (!foundModel) {
        const fallbackId = `${candidateAccount}/gemini-3.8-flash-tiered`;
        foundModel = ctx.modelRegistry?.find?.(targetProvider, fallbackId)
          || (Array.isArray(available) ? available.find((m: any) => m.id === fallbackId || m.id === `${targetProvider}/${fallbackId}`) : undefined);
      }
    } catch {
      /* defensive */
    }

    const candidateOwned = withFleetLock(resolvedFleetPath, () => {
      const unit = loadFleetState(resolvedFleetPath, existingAccounts).fleet[candidateAccount];
      return Boolean(candidatePlate && candidateStartedAt !== undefined && unit?.passenger &&
        unit.status === "ocupado" && unit.passenger.type === "orchestrator" &&
        unit.passenger.sessionId === resolvedSessionId && unit.passenger.pid === process.pid &&
        unit.passenger.plate === candidatePlate && unit.passenger.startedAt === candidateStartedAt);
    });
    if (entryGen !== extensionLifecycleGeneration || !foundModel || !candidateOwned) {
      rollbackCandidate();
      appendTaxiLog("WARN", "TAXI_ORCHESTRATOR_HANDOVER_FAILED", {
        reason: entryGen !== extensionLifecycleGeneration ? "lifecycle_ended" : "missing_target_model",
        candidateAccount,
        targetModelId: taxiResult.modelId,
      });
      return { performed: false, previousAccount };
    }

    // Confirmar éxito de setModel SIN retener el fleet lock a través de await
    let switchConfirmed = false;
    try {
      isInternalModelSwitch = true;
      const switchRes = await (pi as any).setModel(foundModel);
      if (switchRes !== false) {
        switchConfirmed = true;
        if (foundModel.id?.includes("gemini-3.8-flash-tiered") || foundModel.id?.includes("gemini-3.8-flash-high")) {
          try {
            (pi as any).setThinkingLevel?.("medium");
          } catch {
            /* optional */
          }
        }
      }
    } catch (err: any) {
      switchConfirmed = false;
      appendTaxiLog("WARN", "TAXI_ORCHESTRATOR_HANDOVER_REJECTED", {
        candidateAccount,
        previousAccount,
        error: err?.message || String(err),
      });
    } finally {
      isInternalModelSwitch = false;
    }

    if (!switchConfirmed) {
      rollbackCandidate();
      return { performed: false, previousAccount };
    }

    // setModel confirmado con éxito: verificar que el ciclo de vida siga activo y el candidato siga perteneciendo a nuestra generación
    if (entryGen !== extensionLifecycleGeneration) {
      if (switchConfirmed && previousModel && typeof (pi as any).setModel === "function") {
        if (!await restoreRuntimeModel(pi!, ctx, previousModel)) {
          return { performed: false, previousAccount, compensationFailed: true };
        }
      }
      return { performed: false, previousAccount };
    }

    let alignmentGuaranteed = false;
    withFleetLock(resolvedFleetPath, () => {
      if (entryGen !== extensionLifecycleGeneration) {
        return;
      }
      const state = loadFleetState(resolvedFleetPath, existingAccounts);
      const candUnit = state.fleet[candidateAccount];
      const prevUnit = state.fleet[previousAccount];

      const candidateStillOurs = Boolean(
        candUnit &&
        candUnit.status === "ocupado" &&
        candUnit.passenger &&
        candUnit.passenger.type === "orchestrator" &&
        candUnit.passenger.sessionId === resolvedSessionId &&
        candUnit.passenger.pid === process.pid &&
        (!candidatePlate || candUnit.passenger.plate === candidatePlate) &&
        (candidateStartedAt === undefined || candUnit.passenger.startedAt === candidateStartedAt),
      );

      if (!candidateStillOurs) {
        appendTaxiLog("WARN", "TAXI_ORCHESTRATOR_HANDOVER_CANDIDATE_LOST", {
          candidateAccount,
          previousAccount,
          sessionId: resolvedSessionId,
          pid: process.pid,
          expectedStartedAt: candidateStartedAt,
          actualStartedAt: candUnit?.passenger?.startedAt,
        });
        return;
      }

      alignmentGuaranteed = true;

      if (
        prevUnit &&
        prevUnit.passenger &&
        prevUnit.passenger.type === "orchestrator" &&
        prevUnit.passenger.sessionId === resolvedSessionId &&
        prevUnit.passenger.pid === process.pid &&
        (!previousPlate || prevUnit.passenger.plate === previousPlate)
      ) {
        prevUnit.status = "recargando";
        prevUnit.passenger = null;
        saveFleetState(state, resolvedFleetPath);
        appendTaxiLog("INFO", "TAXI_ORCHESTRATOR_HANDOVER_FINALIZED", {
          previousAccount,
          newAccount: candidateAccount,
          sessionId: resolvedSessionId,
          pid: process.pid,
        });
      } else {
        appendTaxiLog("WARN", "TAXI_ORCHESTRATOR_HANDOVER_OLD_LEASE_MISMATCH", {
          previousAccount,
          newAccount: candidateAccount,
          sessionId: resolvedSessionId,
          pid: process.pid,
          expectedPlate: previousPlate,
          actualPlate: prevUnit?.passenger?.plate,
        });
      }
    });

    if (!alignmentGuaranteed) {
      if (switchConfirmed && previousModel && typeof (pi as any).setModel === "function") {
        if (!await restoreRuntimeModel(pi!, ctx, previousModel)) {
          return { performed: false, previousAccount, compensationFailed: true };
        }
      }
      return { performed: false, previousAccount };
    }

    if (ctx.hasUI) {
      dcNotifier.notify(
        ctx as ExtensionContext,
        "🚕 Flota de Taxis",
        `Taxi orquestador relevado por cuota baja (< 10%): ${previousAccount.toUpperCase()} → ${candidateAccount.toUpperCase()}. Unidad anterior en recarga.`,
        "warning",
      );
    }

    return {
      performed: true,
      previousAccount,
      newAccount: candidateAccount,
    };
  }

  const stillOwnsPrevious = (): boolean => {
    if (entryGen !== extensionLifecycleGeneration || !previousPlate) return false;
    return withFleetLock(resolvedFleetPath, () => {
      const unit = loadFleetState(resolvedFleetPath, existingAccounts).fleet[previousAccount];
      return Boolean(unit?.passenger && unit.status === "ocupado" &&
        unit.passenger.sessionId === resolvedSessionId && unit.passenger.pid === process.pid &&
        unit.passenger.plate === previousPlate);
    });
  };

  // 4. Si no se pudo cambiar de cuenta (flota saturada): cambiar de modelo a gemini-3.8-flash-tiered con effort medium
  if (pi && typeof (pi as any).setModel === "function") {
    try {
      const available = await (ctx as any).modelRegistry?.getAvailable?.();
      const fallbackId = `${account}/gemini-3.8-flash-tiered`;
      const matchesOwnedFallback = (model: any): boolean => model?.provider === "cpam" &&
        (model.id === fallbackId || model.id === `cpam/${fallbackId}`);
      const registeredFallback = ctx.modelRegistry?.find?.("cpam", fallbackId);
      const fallbackModel = matchesOwnedFallback(registeredFallback) ? registeredFallback
        : (Array.isArray(available) ? available.find(matchesOwnedFallback) : undefined);

      if (fallbackModel && stillOwnsPrevious()) {
        let fallbackRes: any = false;
        try {
          isInternalModelSwitch = true;
          fallbackRes = await (pi as any).setModel(fallbackModel);
        } finally {
          isInternalModelSwitch = false;
        }
        if (fallbackRes !== false && !stillOwnsPrevious()) {
          if (entryGen === extensionLifecycleGeneration && previousModel &&
              !await restoreRuntimeModel(pi, ctx, previousModel)) {
            return { performed: false, previousAccount: account, compensationFailed: true };
          }
          return { performed: false, previousAccount: account };
        }
        if (fallbackRes !== false && stillOwnsPrevious()) {
          try {
            (pi as any).setThinkingLevel?.("medium");
          } catch {
            /* optional */
          }
          if (ctx.hasUI) {
            dcNotifier.notify(
              ctx as ExtensionContext,
              "🚕 Supervisor de Taxis",
              `No se pudo cambiar de cuenta. Modelo ajustado a ${fallbackModel.id} con effort medium.`,
              "warning",
            );
          }
          return { performed: true, previousAccount: account, newAccount: account };
        }
      }
    } catch {
      /* defensive */
    }
  }

  return { performed: false, previousAccount: account };
}

/**
 * Abre el visor interactivo de la Flota de Taxis (Libre / Ocupado), tokens y logs.
 */
export function openTaxisViewer(ctx: ExtensionContext): void {
  if (!ctx.hasUI || ctx.mode !== "tui") {
    dcNotifier.notify(ctx, "Taxis (Alt+Shift+T): visor solo disponible en modo TUI interactivo", "warning");
    return;
  }

  // Sincronizar el orquestador activo antes de abrir la modal
  const currentModelId = ctx.model ? `${ctx.model.provider || "cpam"}/${ctx.model.id}` : undefined;
  const sessionId = ctx.sessionManager?.getSessionId?.() || `ambient-${Date.now()}`;
  if (currentModelId) {
    syncOrchestratorTaxi(sessionId, currentModelId);
  }

  let panelRef: DcTaxisPanel | undefined;

  openDcModal(ctx, {
    title: "🚕 Flota de Taxis & Consumo de Tokens (DC Studio)",
    width: "88%",
    maxHeight: "82%",
    paddingX: 0,
    footer: () => panelRef?.getFooterInfo() ?? {
      left: "  Sincronizando estado de Taxis...",
      right: "[ Refrescando... ]  ",
    },
    onFooterRightClick: async () => {
      if (panelRef) {
        panelRef.setLoading(true);
        panelRef.reloadData();
        await new Promise((r) => setTimeout(r, 600));
        panelRef.setLoading(false);
        dcNotifier.notify(ctx, "Taxis", "Flota de Taxis sincronizada", "info");
      }
    },
    onReload: async () => {
      if (panelRef) {
        panelRef.setLoading(true);
        panelRef.reloadData();
        await new Promise((r) => setTimeout(r, 600));
        panelRef.setLoading(false);
        dcNotifier.notify(ctx, "Taxis", "Flota de Taxis sincronizada", "info");
      }
    },
    onClose: () => {
      panelRef?.destroy();
    },
    frame: "double",
    content: (done, theme, tui) => {
      const panel = new DcTaxisPanel({
        theme,
        onDone: () => done(undefined),
        onRefresh: async () => {
          panel.reloadData();
          await new Promise((r) => setTimeout(r, 600));
          tui.requestRender();
        },
        requestRender: () => tui.requestRender(),
      });
      panelRef = panel;
      return panel;
    },
  });
}

/**
 * Abre el visor interactivo de subagentes y ejecuciones en DcWindow (2 paneles).
 */
export function openAgentsViewer(ctx: ExtensionContext): void {
  if (!ctx.hasUI || ctx.mode !== "tui") {
    dcNotifier.notify(ctx, "Subagentes (Alt+A): visor solo disponible en modo TUI interactivo", "warning");
    return;
  }

  let panelRef: DcAgentsPanel | undefined;

  openDcModal(ctx, {
    title: "Subagentes y Ejecuciones (DC Studio)",
    width: "86%",
    maxHeight: "80%",
    footer: {
      left: " [Tab] Alternar   [↑/↓] Navegar   [r] Recargar ",
      right: "[Esc] Salir ",
    },
    frame: "double",
    content: (done, theme) => {
      panelRef = new DcAgentsPanel(theme, () => done(undefined), ctx);
      return panelRef;
    },
    onReload: () => {
      panelRef?.reloadData();
    },
  });
}

/**
 * Extensión dc-agents para Pi y DC Studio.
 * - Registra la herramienta dc_ephemeral_agent_run para delegación con Fresh Context Loop.
 * - Sincroniza e instala los subagentes propios de DC Studio en ~/.pi/agent/agents/.
 * - Sincroniza de forma recursiva e idempotente las skills de DC Studio en ~/.pi/agent/skills/.
 * - Ejecuta el sweeper de agentes efímeros huérfanos al arrancar sesión.
 * - Registra los comandos /agents, /dc-agents, /dc-taxis y el atajo Alt+Shift+T.
 */
export default function dcAgentsExtension(
  pi: ExtensionAPI,
  options?: { coordinator?: TaxiWorkshopCoordinator; fleetPath?: string },
): void {
  // Inicialización del coordinador persistente de taller de la flota
  if (activeWorkshopCoordinator && !activeWorkshopCoordinator.isDisposed()) {
    activeWorkshopCoordinator.dispose();
  }
  activeWorkshopCoordinator = options?.coordinator || new TaxiWorkshopCoordinator({
    fleetPath: options?.fleetPath,
    knownFatalAccounts: KNOWN_FATAL_AUTH_ACCOUNTS,
  });

  // Instalar el interceptor de buzón pasivo para subagentes en background (evita secuestro por triggerTurn)
  installSubagentInboxInterceptor(AgentSession);

  // Registrar herramientas de agentes efímeros y buzón para el orquestador
  registerDcEphemeralTools(pi);
  registerSubagentInboxTools(pi);

  // Al arrancar sesión, verifica y restaura subagentes y skills si faltan, y purga huérfanos
  pi.on("session_start", async (_event, ctx) => {
    const entryGen = extensionLifecycleGeneration;
    try {
      const resolvedFleetPath =
        (ctx as any)?.fleetPath ||
        options?.fleetPath ||
        process.env.PI_TAXI_FLEET_PATH?.trim() ||
        undefined;
      const isInteractiveTerminal = ctx.hasUI && ctx.mode === "tui" && !process.argv.includes("rpc");
      const isHeadlessTaxi =
        !isInteractiveTerminal &&
        (process.env.DC_TAXI_HEADLESS === "1" || process.env.DC_TAXI_HEADLESS === "true") &&
        !process.argv.includes("rpc");

      if (isHeadlessTaxi) {
        const sessionId = ctx.sessionManager?.getSessionId?.() || `headless-${Date.now()}`;
        const agentName = process.env.DC_TAXI_AGENT_NAME?.trim() || "headless";
        const taskLabel = process.env.DC_TAXI_TASK_LABEL?.trim() || "headless";
        const leased = leaseTaxi(
          {
            type: "subagent",
            sessionId,
            pid: process.pid,
            agentName,
            taskLabel,
          },
          undefined,
          resolvedFleetPath,
        );

        if (leased && entryGen === extensionLifecycleGeneration) {
          activeHeadlessTaxiLease = {
            account: leased.account,
            sessionId,
            plate: leased.unit.passenger?.plate || "",
            fleetPath: resolvedFleetPath,
          };
          const preferredBaseModel =
            process.env.DC_TAXI_BASE_MODEL?.trim() || "gemini-3.8-flash-tiered";
          const foundModel = await resolveModelForTaxiAccount(
            leased.account,
            ctx.model as any,
            (ctx as any).modelRegistry,
            preferredBaseModel,
          );
          if (foundModel && entryGen === extensionLifecycleGeneration) {
            try {
              isInternalModelSwitch = true;
              await (pi as any).setModel(foundModel);
            } finally {
              isInternalModelSwitch = false;
            }
          }
        }
        return;
      }

      // Reconciliación continua de unidades en taller
      activeWorkshopCoordinator?.reconcileWorkshopUnits(resolvedFleetPath).catch(() => {});

      // 0. Diagnóstico inicial de cuotas y cuentas con fallos de autenticación (fatal_auth / 400/401/403)
      try {
        const fleetState = loadFleetState(resolvedFleetPath);
        const accountsToAudit = Object.keys(fleetState.fleet);
        const disabled = await auditFleetAccountsForWorkshop(accountsToAudit, resolvedFleetPath);
        if (disabled.length > 0 && ctx.hasUI) {
          dcNotifier.notify(
            ctx,
            "🛠️ Taller de Taxis",
            `Unidades averiadas enviadas a taller: ${disabled.join(", ").toUpperCase()}`,
            "warning",
          );
        }
      } catch {
        /* best-effort diagnóstico inicial */
      }

      if (entryGen !== extensionLifecycleGeneration) return;

      // 1. Sweeper de agentes efímeros huérfanos
      dcCleanOrphanedEphemeralAgents();

      // Guardián anti-fantasma estricto: solo una terminal interactiva real del usuario
      // (ctx.mode === 'tui' con ctx.hasUI === true) puede adquirir un taxi de orquestador.
      // Los subagentes corren en modo 'rpc' (donde ctx.hasUI es true pero ctx.mode es 'rpc'),
      // print mode, o procesos spawned con flags de subagente.
      if (!isInteractiveTerminal) {
        return;
      }

      // 2. Sistema de Taxis: Adquirir taxi libre para este orquestador
      const currentModelId = ctx.model ? `${ctx.model.provider || "cpam"}/${ctx.model.id}` : undefined;
      const sessionId = ctx.sessionManager?.getSessionId?.() || `ambient-${Date.now()}`;
      
      const taxiResult = acquireOrchestratorTaxi(sessionId, currentModelId);
      if (taxiResult && taxiResult.modelId) {
        try {
          const slashIdx = taxiResult.modelId.indexOf("/");
          const targetProvider = slashIdx > 0 ? taxiResult.modelId.slice(0, slashIdx) : "cpam";
          const targetId = slashIdx > 0 ? taxiResult.modelId.slice(slashIdx + 1) : taxiResult.modelId;

          const currentEffectiveId = ctx.model ? `${ctx.model.provider || "cpam"}/${ctx.model.id}` : undefined;
          const isModelMismatch = !currentEffectiveId || currentEffectiveId !== taxiResult.modelId;

          if (taxiResult.changed || isModelMismatch) {
            const available = await (ctx as any).modelRegistry?.getAvailable?.();
            let foundModel = ctx.modelRegistry?.find?.(targetProvider, targetId)
              || (Array.isArray(available) ? available.find((m: any) => m.id === targetId || m.id === taxiResult.modelId) : undefined);

            if (!foundModel) {
              const fallbackId = `${taxiResult.account}/gemini-3.8-flash-tiered`;
              foundModel = ctx.modelRegistry?.find?.(targetProvider, fallbackId)
                || (Array.isArray(available) ? available.find((m: any) => m.id === fallbackId || m.id === `${targetProvider}/${fallbackId}`) : undefined);
            }

            if (foundModel && entryGen === extensionLifecycleGeneration) {
              try {
                isInternalModelSwitch = true;
                await (pi as any).setModel(foundModel);
              } finally {
                isInternalModelSwitch = false;
              }
              if (entryGen !== extensionLifecycleGeneration) return;
              if (foundModel.id?.includes("gemini-3.8-flash-tiered") || foundModel.id?.includes("gemini-3.8-flash-high")) {
                try {
                  (pi as any).setThinkingLevel?.("medium");
                } catch {
                  /* optional */
                }
              }
              if (ctx.hasUI) {
                dcNotifier.notify(
                  ctx,
                  "🚕 Flota de Taxis",
                  `Taxi ${taxiResult.account.toUpperCase()} asignado a esta terminal (${targetId})`,
                  "info",
                );
              }
            }
          }
        } catch {
          /* ignore fallback */
        }
      }

      if (entryGen !== extensionLifecycleGeneration) return;

      // 3. Aislamiento de Herramientas Especializadas: aliviar el System Prompt del padre
      // dejando las 35 tools en el catálogo para ser usadas exclusivamente por subagentes efímeros
      isolateSpecializedToolsForOrchestrator(pi);

      // 4. Sincronización de skills estáticos (los subagentes de DC Studio ahora son 100% efímeros bajo demanda)
      const skillsReport: DcAgentsSyncResult = syncDcSkills();

      if (skillsReport.synced.length > 0) {
        if (ctx.hasUI) {
          dcNotifier.notify(
            ctx,
            "DC Ecosystem",
            `Skills restauradas: ${skillsReport.synced.join(", ")}`,
            "info",
          );
        }
        dcNotifier.notifyHerdr(`DC Studio: ${skillsReport.synced.length} skills sincronizadas en Pi`);
      }
    } catch {
      /* noop en startup */
    }
  });

  // Al cerrar o apagar sesión, liberar el taxi del orquestador, detener sweeper y disponer worktrees/coordinador
  pi.on("session_shutdown", (_event, ctx) => {
    try {
      extensionLifecycleGeneration++;
      activeHandoverSessions.clear();
      stopBackgroundSweeper();
      activeWorkshopCoordinator?.dispose();
      uninstallSubagentInboxInterceptor(AgentSession);
      closeCollaboratorsDatabase();
      closeTaxiLedgerDb();
      closeChatDatabase();
      if (exitHandlerRegistered) {
        process.off("exit", handleProcessExit);
        exitHandlerRegistered = false;
      }
      const disposeWorktreesPromise = dcWorktreeManager.disposeAll().catch(() => {});
      if (ctx?.hasUI && ctx.mode === "tui" && !process.argv.includes("rpc")) {
        const resolvedFleetPath =
          (ctx as any)?.fleetPath ||
          options?.fleetPath ||
          process.env.PI_TAXI_FLEET_PATH?.trim() ||
          undefined;
        const sessionId = ctx.sessionManager?.getSessionId?.() || `ambient-${Date.now()}`;
        releaseOrchestratorTaxi(sessionId, process.pid, resolvedFleetPath);
      }
      releaseActiveHeadlessTaxiLease();
      return disposeWorktreesPromise;
    } catch {
      /* noop */
    }
  });

  // Salida de proceso limpia (anti-zombi)
  latestFleetPathForExit = options?.fleetPath || process.env.PI_TAXI_FLEET_PATH?.trim() || undefined;
  if (!exitHandlerRegistered) {
    exitHandlerRegistered = true;
    process.on("exit", handleProcessExit);
  }

  // En before_agent_start: Supervisor Pre-Vuelo del Orquestador (Pre-Prompt Quota Gate).
  // Si la cuenta activa del orquestador tiene cuota crítica (< 10%), realiza el relevo
  // a una unidad con mayor cuota ANTES de iniciar el turno para evitar fallos a mitad de llamada.
  pi.on("before_agent_start", async (_event: any, ctx: ExtensionContext) => {
    try {
      const resolvedFleetPath =
        (ctx as any)?.fleetPath ||
        options?.fleetPath ||
        process.env.PI_TAXI_FLEET_PATH?.trim() ||
        undefined;
      activeWorkshopCoordinator?.reconcileWorkshopUnits(resolvedFleetPath).catch(() => {});
      if (!ctx.hasUI || ctx.mode !== "tui" || process.argv.includes("rpc")) return;
      await handleOrchestratorQuotaHandover(ctx, pi, resolvedFleetPath);
    } catch {
      /* defensive */
    }
  });

  // En turn_end: si hubo error de autenticación con proveedor, enviar el taxi a taller.
  // Reconciliación de taller, relevo transaccional ante avería y sincronización continua.
  pi.on("turn_end", async (event: any, ctx: ExtensionContext) => {
    try {
      const resolvedFleetPath =
        (ctx as any)?.fleetPath ||
        options?.fleetPath ||
        process.env.PI_TAXI_FLEET_PATH?.trim() ||
        getDcTaxisPaths().fleetState;
      activeWorkshopCoordinator?.reconcileWorkshopUnits(resolvedFleetPath).catch(() => {});

      // 1. Auditoría de taller por fallos fatales de auth
      const outcome = handleTurnEndForWorkshop(event, ctx, resolvedFleetPath);
      if (outcome.sent && outcome.account) {
        if (ctx.hasUI) {
          dcNotifier.notify(
            ctx,
            "🛠️ Flota de Taxis",
            `Taxi ${outcome.account.toUpperCase()} enviado a taller: ${outcome.reason}`,
            "error",
          );
        }

        // Si la unidad que falló con error fatal de autenticación era la del orquestador activo,
        // relevarla de inmediato a una nueva unidad libre operativa mediante failover transaccional
        try {
          await handleTurnEndFailover(outcome.account, ctx, pi, resolvedFleetPath);
        } catch {
          /* best-effort auto-failover */
        }
      }

      // 2. Sincronización continua de tokens y costo en el Pasajero del Orquestador
      try {
        const usageInfo = getContextUsageInfo();
        const currentModelId = ctx.model ? `${ctx.model.provider || "cpam"}/${ctx.model.id}` : undefined;
        let activeAccount: string | undefined;
        if (currentModelId) {
          const match = currentModelId.match(/(ac-?\d+|cc\d+|uc[-_]?\d+)/i);
          activeAccount = match ? match[1].toLowerCase() : extractAccountFromModelId(currentModelId);
        }
        if (!activeAccount) {
          const sessionId = ctx.sessionManager?.getSessionId?.() || `ambient-${Date.now()}`;
          const fleetSummary = getFleetStatusSummary(resolvedFleetPath);
          const myTaxi = fleetSummary.units.find(
            (u) => u.passenger && (u.passenger.sessionId === sessionId || u.passenger.pid === process.pid),
          );
          if (myTaxi) activeAccount = myTaxi.account;
        }
        if (activeAccount && usageInfo) {
          const tokens = usageInfo.tokensUsed || (usageInfo.inTokens + usageInfo.outTokens) || 0;
          const cost = usageInfo.costTotal;
          updateTaxiPassengerUsage(activeAccount, tokens, cost, resolvedFleetPath);
        }
      } catch {
        /* best-effort sync */
      }

      // 3. Supervisor de Cuota para el Orquestador (Orchestrator Shift Handover)
      if (ctx.hasUI && ctx.mode === "tui" && !process.argv.includes("rpc")) {
        try {
          await handleOrchestratorQuotaHandover(ctx, pi, resolvedFleetPath);
        } catch {
          /* best-effort handover */
        }
      }
    } catch {
      /* defensive */
    }
  });

  // Sincronizar el taxi si cambia el modelo en caliente
  pi.on("model_select", async (_event: any, ctx: ExtensionContext) => {
    try {
      if (!ctx.hasUI || ctx.mode !== "tui" || process.argv.includes("rpc")) return;
      if (isInternalModelSwitch) return;
      if (_event?.source === "restore") return;

      const currentModelId = ctx.model ? `${ctx.model.provider || "cpam"}/${ctx.model.id}` : undefined;
      const sessionId = ctx.sessionManager?.getSessionId?.() || `ambient-${Date.now()}`;

      let requestedAccount: string | undefined;
      if (currentModelId && currentModelId.includes("/")) {
        for (const part of currentModelId.split("/")) {
          const lower = part.toLowerCase();
          if (
            lower.startsWith("ac") ||
            lower.startsWith("cc") ||
            lower.startsWith("uc") ||
            isVipAccount(lower)
          ) {
            requestedAccount = lower;
            break;
          }
        }
      }

      const isVipRequested = isVipAccount(requestedAccount);

      if (isVipRequested) {
        // Selección manual explícita de modelo VIP (cc1..cc4)
        const taxiResult = acquireOrchestratorTaxi(
          sessionId,
          currentModelId,
          undefined,
          process.pid,
          undefined,
          "gemini-3.8-flash-tiered",
          "cpam",
          undefined,
          { isExplicitSelection: true },
        );

        if (!taxiResult) {
          // La unidad VIP solicitada está ocupada o no disponible:
          if (ctx.hasUI) {
            dcNotifier.notify(
              ctx,
              "🚕 Flota de Taxis VIP",
              `Taxi VIP ${requestedAccount?.toUpperCase()} no disponible (ocupado o en recarga). Revisa /dc-taxis.`,
              "warning",
            );
          }
          if (_event?.previousModel) {
            try {
              isInternalModelSwitch = true;
              await (pi as any).setModel(_event.previousModel);
            } finally {
              isInternalModelSwitch = false;
            }
          }
        } else if (ctx.hasUI) {
          dcNotifier.notify(
            ctx,
            "🚕 Flota de Taxis VIP",
            `Taxi VIP ${taxiResult.account.toUpperCase()} asignado a esta terminal (${ctx.model?.id})`,
            "info",
          );
        }
      } else {
        syncOrchestratorTaxi(sessionId, currentModelId);
      }
    } catch {
      /* noop */
    }
  });

  // Comando /dc-taxis (abre el monitor de la Flota de Taxis, historial de tokens y logs)
  pi.registerCommand("dc-taxis", {
    description: "DC Studio: monitor interactivo de la Flota de Taxis, historial de tokens y auditoría",
    handler: async (_args: string | undefined, ctx: ExtensionContext) => {
      openTaxisViewer(ctx);
    },
  });

  // Shortcut Alt+Shift+T para abrir el visor de Taxis rápidamente
  pi.registerShortcut("alt+shift+t", {
    description: "DC Studio: abrir monitor de Flota de Taxis y tokens",
    handler: async (ctx: ExtensionContext) => {
      openTaxisViewer(ctx);
    },
  });

  // Comando /dc-cost (muestra el ranking de consumo, costos y fallos por cuenta desde SQLite)
  pi.registerCommand("dc-cost", {
    description: "DC Studio: ranking de costo acumulado en USD, tokens y fallos por cuenta de taxi",
    handler: async (_args: string | undefined, ctx: ExtensionContext) => {
      try {
        const ledger = getTaxiLedgerDb();
        const ranked = ledger.getAllAccountsRankedByCost(50);
        if (ranked.length === 0) {
          if (ctx.hasUI) {
            dcNotifier.notify(ctx, "DC Cost", "No hay registros de viajes o consumo acumulado en el ledger SQLite.", "info");
          }
          return;
        }

        const lines = [
          "📊 Ranking de Consumo y Costos por Cuenta (DC Taxi Ledger):",
          "-------------------------------------------------------------",
          "CUENTA   VIAJES   COSTO TOTAL      TOKENS TOTALES   FALLOS",
        ];

        let totalFleetCost = 0;
        let totalFleetTokens = 0;
        for (const item of ranked) {
          totalFleetCost += item.totalCost;
          totalFleetTokens += item.totalTokens;
          const acStr = item.account.toUpperCase().padEnd(8);
          const tripsStr = String(item.totalTrips).padEnd(8);
          const costStr = `$${item.totalCost.toFixed(4)} USD`.padEnd(16);
          const tokensStr = item.totalTokens.toLocaleString("es-ES").padEnd(16);
          const failedStr = item.failedTrips > 0 ? `✖ ${item.failedTrips}` : "✓ 0";
          lines.push(`${acStr} ${tripsStr} ${costStr} ${tokensStr} ${failedStr}`);
        }

        lines.push("-------------------------------------------------------------");
        lines.push(`TOTAL FLOTA: $${totalFleetCost.toFixed(4)} USD  ·  ${totalFleetTokens.toLocaleString("es-ES")} tokens`);

        if (ctx.hasUI) {
          dcNotifier.notify(
            ctx,
            "DC Cost Ranking",
            `Total Flota: $${totalFleetCost.toFixed(4)} USD (${ranked.length} cuentas con consumo)`,
            "info",
          );
        }
      } catch (err: any) {
        if (ctx.hasUI) {
          dcNotifier.notify(ctx, "DC Cost Error", err?.message || String(err), "error");
        }
      }
    },
  });

  // Comando /dc-agents
  pi.registerCommand("dc-agents", {
    description: "DC Studio: visor de subagentes (/dc-agents --sync para forzar sincronización)",
    handler: async (args: string | undefined, ctx: ExtensionContext) => {
      const trimmed = (args || "").trim().toLowerCase();
      if (trimmed === "--sync" || trimmed === "sync") {
        const agentsReport = syncDcAgents();
        const skillsReport = syncDcSkills();

        const summary = [
          `Agentes: ${agentsReport.synced.length} sync / ${agentsReport.skipped.length} al día`,
          `Skills: ${skillsReport.synced.length} sync / ${skillsReport.skipped.length} al día`,
        ];

        const allErrors = [...agentsReport.errors, ...skillsReport.errors];
        if (allErrors.length > 0) {
          summary.push(`Errores: ${allErrors.join("; ")}`);
        }

        if (ctx.hasUI) {
          dcNotifier.notify(
            ctx,
            "DC Ecosystem",
            summary.join("  ·  "),
            allErrors.length > 0 ? "warning" : "info",
          );
        }
        dcNotifier.notifyHerdr(`DC Sync: ${agentsReport.synced.length} agentes, ${skillsReport.synced.length} skills actualizados`);
        return;
      }

      openAgentsViewer(ctx);
    },
  });

  // Registro de comandos del Centro de Control y Daemon Autónomo para resolución de issues
  registerControlDaemonCommands(pi);
}

