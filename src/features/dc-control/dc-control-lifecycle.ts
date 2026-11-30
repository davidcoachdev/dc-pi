import type { ExtensionContext, ExtensionAPI } from "@earendil-works/pi-coding-agent";
import {
  dcSupervisorBus,
  type SupervisorSessionInfo,
  type SupervisorSessionState,
} from "./core/dc-supervisor-bus.ts";
import { DcSupervisorIpcClient } from "./core/dc-supervisor-ipc-client.ts";
import { DcSupervisorLauncher } from "./core/dc-supervisor-launcher.ts";

const VALID_SESSION_STATES = new Set<SupervisorSessionState>([
  "idle",
  "busy",
  "waiting_human",
  "hung",
  "terminated",
]);

function isSupervisorSessionState(value: unknown): value is SupervisorSessionState {
  return typeof value === "string" && VALID_SESSION_STATES.has(value as SupervisorSessionState);
}

export class DcControlSupervisorLifecycle {
  private static instance?: DcControlSupervisorLifecycle;
  private client?: DcSupervisorIpcClient;
  private launcher: DcSupervisorLauncher;
  private currentSessionId?: string;
  private sessionStates = new Map<string, SupervisorSessionState>();

  constructor() {
    this.launcher = new DcSupervisorLauncher();
  }

  public static getInstance(): DcControlSupervisorLifecycle {
    if (!DcControlSupervisorLifecycle.instance) {
      DcControlSupervisorLifecycle.instance = new DcControlSupervisorLifecycle();
    }
    return DcControlSupervisorLifecycle.instance;
  }

  public async onSessionStart(ctx: ExtensionContext): Promise<void> {
    try {
      const sessionId = ctx.sessionManager?.getSessionId?.() || `session-${Date.now()}`;
      const cwd = ctx.cwd || process.cwd();
      const model = ctx.model ? `${ctx.model.provider || "cpam"}/${ctx.model.id}` : undefined;
      this.currentSessionId = sessionId;
      this.sessionStates.set(sessionId, "idle");

      // 1. Garantizar que el Daemon Hub esté corriendo en background (auto-spawn silencioso)
      await this.launcher.ensureDaemonRunning();

      // 2. Conectar el cliente IPC de esta sesión
      this.client = new DcSupervisorIpcClient({
        sessionId,
        role: "orchestrator",
        cwd,
        model,
      });

      await this.client.connect();

      // Escuchar eventos en vivo del socket para propagar a la sesión local con estados reales
      this.client.on("sessions_changed", (msg: {
        sessionId?: string;
        action?: "connected" | "disconnected" | "state_changed";
        state?: unknown;
        previousState?: unknown;
        cwd?: unknown;
        role?: string;
        timestamp?: number;
      }) => {
        if (!msg || typeof msg.sessionId !== "string" || msg.sessionId.trim().length === 0) {
          return;
        }

        const nextState: SupervisorSessionState | undefined = isSupervisorSessionState(msg.state)
          ? msg.state
          : msg.action === "connected"
          ? "idle"
          : msg.action === "disconnected"
          ? "terminated"
          : undefined;

        if (!nextState) {
          return;
        }

        const previousState: SupervisorSessionState = isSupervisorSessionState(msg.previousState)
          ? msg.previousState
          : this.sessionStates.get(msg.sessionId) ?? "idle";

        if (nextState === "terminated") {
          this.sessionStates.delete(msg.sessionId);
        } else {
          this.sessionStates.set(msg.sessionId, nextState);
        }

        const timestamp = typeof msg.timestamp === "number" ? msg.timestamp : Date.now();
        const sessionInfo: SupervisorSessionInfo = {
          sessionId: msg.sessionId,
          cwd: typeof msg.cwd === "string" && msg.cwd.trim().length > 0 ? msg.cwd : cwd,
          state: nextState,
          lastActivityAt: timestamp,
          startedAt: timestamp,
          metadata: msg.role ? { role: msg.role } : undefined,
        };

        dcSupervisorBus.emitStateChanged(sessionInfo, previousState);
      });
    } catch {
      // Respaldo silencioso innegociable: jamás bloquear ni romper el arranque de Pi
    }
  }

  public onTurnStart(currentTask?: string): void {
    if (this.currentSessionId) {
      this.sessionStates.set(this.currentSessionId, "busy");
    }
    if (this.client?.connected) {
      this.client.sendHeartbeat("busy", currentTask);
    }
  }

  public onTurnEnd(): void {
    if (this.currentSessionId) {
      this.sessionStates.set(this.currentSessionId, "idle");
    }
    if (this.client?.connected) {
      this.client.sendHeartbeat("idle");
    }
  }

  public onSessionClose(): void {
    if (this.client?.connected) {
      this.client.disconnect();
      this.client = undefined;
    }
    this.sessionStates.clear();
    this.currentSessionId = undefined;
  }

  public getIpcClient(): DcSupervisorIpcClient | undefined {
    return this.client;
  }

  public async queryConnectedSessions(): Promise<Array<{
    sessionId: string;
    pid?: number;
    cwd: string;
    projectName?: string;
    model?: string;
    state: any;
    role?: string;
    lastActivityAt: number;
  }>> {
    if (this.client?.connected) {
      return this.client.querySessions();
    }
    return [];
  }
}

export const dcControlSupervisorLifecycle = DcControlSupervisorLifecycle.getInstance();

export function registerDcControlLifecycle(pi: ExtensionAPI): void {
  pi.on("session_start", async (_event, ctx) => {
    await dcControlSupervisorLifecycle.onSessionStart(ctx);
  });

  pi.on("turn_start", async (_event) => {
    dcControlSupervisorLifecycle.onTurnStart();
  });

  pi.on("turn_end", async (_event) => {
    dcControlSupervisorLifecycle.onTurnEnd();
  });

  pi.on("session_shutdown", (_event) => {
    dcControlSupervisorLifecycle.onSessionClose();
  });
}
