import { dcSupervisorBus, type SupervisorSessionInfo, type SessionHungEvent } from "./dc-supervisor-bus.ts";
import type { DcSessionRegistry } from "./dc-session-registry.ts";

export interface WatchdogOptions {
  checkIntervalMs?: number;    // Intervalo de evaluación (default: 10_000ms = 10s)
  hungThresholdMs?: number;     // Tiempo en estado 'busy' sin actividad para clasificar como 'hung' (default: 180_000ms = 3m)
  idleThresholdMs?: number;     // Tiempo tras el cual una sesión pasa de 'busy' a 'idle' si no hay actividad (default: 60_000ms = 1m)
}

interface HungCandidate {
  lastActivityAt: number;
  lastBusyState: SupervisorSessionInfo["state"];
}

function isActiveWorkingState(state: string): boolean {
  return state === "busy" || state === "thinking" || state === "tool_call";
}

export class DcSupervisorWatchdog {
  private registry: DcSessionRegistry;
  private checkIntervalMs: number;
  private hungThresholdMs: number;
  private idleThresholdMs: number;
  private timer?: NodeJS.Timeout;
  private isRunning = false;
  private hungCandidates = new Map<string, HungCandidate>();

  constructor(registry: DcSessionRegistry, options?: WatchdogOptions) {
    this.registry = registry;
    this.checkIntervalMs = options?.checkIntervalMs ?? 10_000;
    this.hungThresholdMs = options?.hungThresholdMs ?? 180_000;
    this.idleThresholdMs = options?.idleThresholdMs ?? 60_000;
  }

  public start(): void {
    if (this.isRunning) return;
    this.isRunning = true;
    this.timer = setInterval(() => {
      this.evaluateSessions().catch(() => {
        // Safe watchdog tick
      });
    }, this.checkIntervalMs);
    // Desacoplar del event loop para no bloquear terminación de procesos en tests
    if (this.timer.unref) {
      this.timer.unref();
    }
  }

  public stop(): void {
    this.isRunning = false;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
  }

  public get active(): boolean {
    return this.isRunning;
  }

  /**
   * Evalúa la salud de las sesiones registradas y detecta cuelgues de manera out-of-band.
   * Mantiene rastreadas las sesiones que pasaron de estado activo ('busy'/'thinking'/'tool_call')
   * a 'idle' por inactividad sin un heartbeat explícito de cierre, de modo que hungThresholdMs
   * siga siendo alcanzable en ticks periódicos.
   */
  public async evaluateSessions(now: number = Date.now()): Promise<SessionHungEvent[]> {
    const sessions = this.registry.listSessions({ onlyActive: true });
    const activeIds = new Set<string>();
    const hungAlerts: SessionHungEvent[] = [];

    for (const session of sessions) {
      activeIds.add(session.sessionId);
      const elapsedSinceActivity = now - session.lastActivityAt;
      const isWorking = isActiveWorkingState(session.state);
      const existingCandidate = this.hungCandidates.get(session.sessionId);

      // Si la sesión ya recibió nueva actividad o dejó de estar en idle/working, descartar candidato previo
      if (existingCandidate && existingCandidate.lastActivityAt !== session.lastActivityAt) {
        this.hungCandidates.delete(session.sessionId);
      }

      const activeCandidate =
        isWorking
          ? { lastActivityAt: session.lastActivityAt, lastBusyState: session.state }
          : session.state === "idle"
          ? this.hungCandidates.get(session.sessionId)
          : undefined;

      if (!activeCandidate) {
        this.hungCandidates.delete(session.sessionId);
        continue;
      }

      // 1. Detección de cuelgue: la sesión activa (o degradada a idle sin heartbeat) superó hungThresholdMs
      if (elapsedSinceActivity >= this.hungThresholdMs) {
        const prev = activeCandidate.lastBusyState;
        session.state = "hung";
        this.hungCandidates.delete(session.sessionId);
        this.registry.upsertSession(session);

        const hungEvent: SessionHungEvent = {
          sessionId: session.sessionId,
          pid: session.pid,
          durationMs: elapsedSinceActivity,
          thresholdMs: this.hungThresholdMs,
          lastState: prev,
          detectedAt: now,
        };

        hungAlerts.push(hungEvent);
        dcSupervisorBus.emitHung(hungEvent);
      }
      // 2. Transición visual de working a idle al superar idleThresholdMs, manteniendo el candidato a hung
      else if (isWorking && elapsedSinceActivity >= this.idleThresholdMs) {
        this.hungCandidates.set(session.sessionId, activeCandidate);
        session.state = "idle";
        this.registry.upsertSession(session);
      } else if (isWorking) {
        this.hungCandidates.set(session.sessionId, activeCandidate);
      }
    }

    // Podar candidatos de sesiones que ya no están activas
    for (const candidateId of this.hungCandidates.keys()) {
      if (!activeIds.has(candidateId)) {
        this.hungCandidates.delete(candidateId);
      }
    }

    return hungAlerts;
  }

  /**
   * Recibe un latido directo de un orquestador o subagente y actualiza su estado.
   */
  public recordHeartbeat(sessionId: string, state: SupervisorSessionInfo["state"] = "busy", now: number = Date.now()): void {
    const session = this.registry.getSession(sessionId);
    if (session) {
      session.lastActivityAt = now;
      session.state = state;
      if (isActiveWorkingState(state)) {
        this.hungCandidates.set(sessionId, { lastActivityAt: now, lastBusyState: state });
      } else {
        this.hungCandidates.delete(sessionId);
      }
      this.registry.upsertSession(session);
      dcSupervisorBus.emitHeartbeat({
        sessionId,
        state,
        timestamp: now,
      });
    }
  }
}
