export interface ExtensionAPILike {
  on(event: string, handler: (...args: any[]) => void | Promise<void>): void;
  [key: string]: any;
}

export type AgentState =
  | "idle"        // feliz / listo en reposo
  | "typing"      // usuario escribiendo prompt
  | "thinking"    // pensando (agent_start, turn_start)
  | "writing"     // escribiendo / streaming de respuesta
  | "working"     // ejecutando tools (bash, read, etc.)
  | "retying"     // reintentando tras error de tool (mantenido en la unión por compatibilidad con Record<AgentState, ...> externos)
  | "compacting"  // compactando historial de contexto
  | "prompting"   // pidiendo confirmación o input al usuario
  | "talking"     // reproduciendo voz (TTS activo)
  | "dormant";    // dormido tras inactividad

export type AgentStateInput = AgentState | "retrying";

export type StateListener = (state: AgentState, previousState: AgentState) => void;

export interface StateStoreOptions {
  idleTimeoutMs?: number;
  errorFlashMs?: number;
}

/**
 * Centralized agent visual state store.
 * Listens once to Pi lifecycle events and publishes state transitions
 * to all subscribed DC Studio components (face, prompt, banner, etc.).
 */
export class AgentVisualStateStore {
  private state: AgentState = "idle";
  private toolsRunning = 0;
  private busy = false;
  private listeners = new Set<StateListener>();
  private idleTimer?: NodeJS.Timeout;
  private errorTimer?: NodeJS.Timeout;
  private compactErrorTimer?: NodeJS.Timeout;
  private disposed = false;
  private readonly idleTimeoutMs: number;
  private readonly errorFlashMs: number;

  constructor(options: StateStoreOptions = {}) {
    this.idleTimeoutMs = options.idleTimeoutMs ?? 60000;
    this.errorFlashMs = options.errorFlashMs ?? 2000;
    this.scheduleIdleTimer();
  }

  getState(): AgentState {
    return this.state;
  }

  isBusy(): boolean {
    return this.busy;
  }

  getToolsRunning(): number {
    return this.toolsRunning;
  }

  private scheduleIdleTimer(): void {
    if (this.disposed) return;
    if (this.state === "idle" && this.idleTimeoutMs > 0) {
      this.idleTimer = setTimeout(() => {
        this.idleTimer = undefined;
        if (!this.disposed && this.state === "idle") {
          this.setState("dormant");
        }
      }, this.idleTimeoutMs);
      this.idleTimer.unref?.();
    }
  }

  setState(newState: AgentStateInput): void {
    const normalized: AgentState = newState === "retrying" ? "retying" : newState;
    if (this.disposed || this.state === normalized) return;
    const prev = this.state;
    this.state = normalized;
    this.resetTimers();
    this.scheduleIdleTimer();

    for (const listener of this.listeners) {
      try {
        listener(normalized, prev);
      } catch {
        /* listener errors should not crash the store */
      }
    }
  }

  subscribe(listener: StateListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private resetTimers(): void {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = undefined;
    }
    if (this.errorTimer) {
      clearTimeout(this.errorTimer);
      this.errorTimer = undefined;
    }
    if (this.compactErrorTimer) {
      clearTimeout(this.compactErrorTimer);
      this.compactErrorTimer = undefined;
    }
  }

  dispose(): void {
    this.disposed = true;
    this.resetTimers();
    this.listeners.clear();
  }

  /**
   * Bind this store to official Pi lifecycle events.
   * Re-activates the store if it was previously disposed so the singleton
   * survives session_shutdown -> session_start cycles cleanly.
   */
  bind(pi: ExtensionAPILike): () => void {
    if (this.disposed) {
      this.disposed = false;
      this.toolsRunning = 0;
      this.busy = false;
      this.resetTimers();
      this.state = "idle";
      this.scheduleIdleTimer();
    }

    const onSessionStart = () => {
      this.disposed = false;
      this.toolsRunning = 0;
      this.busy = false;
      this.resetTimers();
      if (this.state !== "idle") {
        this.setState("idle");
      } else {
        this.scheduleIdleTimer();
      }
    };

    const onAgentStart = () => {
      this.busy = true;
      if (this.state === "dormant" || this.state === "idle") {
        this.setState("thinking");
      }
    };

    const onTurnStart = () => {
      this.busy = true;
      if (this.state !== "working") {
        this.setState("thinking");
      }
    };

    const onMessageStart = (event: unknown) => {
      const msg = (event as { message?: { role?: string } })?.message;
      if (msg?.role === "assistant" && this.state !== "working") {
        this.setState("thinking");
      }
    };

    const onMessageUpdate = () => {
      if (this.toolsRunning === 0) {
        this.setState("writing");
      }
    };

    const onToolStart = () => {
      this.toolsRunning += 1;
      this.busy = true;
      this.setState("working");
    };

    const onToolEnd = (event: unknown) => {
      this.toolsRunning = Math.max(0, this.toolsRunning - 1);
      const isError = (event as { isError?: boolean })?.isError;

      if (isError) {
        this.setState("retying");
        if (this.errorTimer) clearTimeout(this.errorTimer);
        this.errorTimer = setTimeout(() => {
          this.errorTimer = undefined;
          if (this.disposed) return;
          if (this.toolsRunning > 0) this.setState("working");
          else if (this.busy) this.setState("thinking");
          else this.setState("idle");
        }, this.errorFlashMs);
        this.errorTimer.unref?.();
      } else if (this.toolsRunning === 0) {
        this.setState(this.busy ? "thinking" : "idle");
      }
    };

    const onSessionCompact = () => {
      this.setState("compacting");
    };

    const onSessionCompactFailed = () => {
      if (this.disposed) return;
      this.setState("retying");
      if (this.compactErrorTimer) clearTimeout(this.compactErrorTimer);
      this.compactErrorTimer = setTimeout(() => {
        this.compactErrorTimer = undefined;
        if (this.disposed) return;
        if (this.busy) this.setState("thinking");
        else this.setState("idle");
      }, this.errorFlashMs);
      this.compactErrorTimer.unref?.();
    };

    const onAgentSettled = () => {
      this.busy = false;
      if (this.toolsRunning > 0) {
        this.setState("working");
      } else {
        this.setState("idle");
      }
    };

    const onSessionShutdown = () => {
      // Limpiar timers y resetear estado sin desactivar permanentemente el singleton
      this.toolsRunning = 0;
      this.busy = false;
      this.resetTimers();
      if (!this.disposed && this.state !== "idle") {
        this.setState("idle");
        this.resetTimers();
      }
    };

    const onUiPromptStart = () => {
      this.setState("prompting");
    };

    const onUiPromptEnd = () => {
      if (this.toolsRunning > 0) this.setState("working");
      else if (this.busy) this.setState("thinking");
      else this.setState("idle");
    };

    pi.on("session_start", onSessionStart);
    pi.on("agent_start", onAgentStart);
    pi.on("turn_start", onTurnStart);
    pi.on("message_start", onMessageStart as any);
    pi.on("message_update", onMessageUpdate);
    pi.on("tool_execution_start", onToolStart);
    pi.on("tool_execution_end", onToolEnd as any);
    pi.on("session_compact", onSessionCompact as any);
    pi.on("session_compact_failed", onSessionCompactFailed as any);
    pi.on("agent_settled", onAgentSettled);
    pi.on("ui_prompt_start", onUiPromptStart as any);
    pi.on("ui_prompt_end", onUiPromptEnd as any);
    pi.on("session_shutdown", onSessionShutdown);

    return () => {
      this.dispose();
    };
  }
}

export const G_AGENT_STATE_STORE = Symbol.for("dc.agent-state.store");

export const agentVisualStateStore: AgentVisualStateStore =
  (globalThis as any)[G_AGENT_STATE_STORE] ??
  ((globalThis as any)[G_AGENT_STATE_STORE] = new AgentVisualStateStore());
