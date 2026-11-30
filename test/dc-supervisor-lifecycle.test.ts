import test from "node:test";
import assert from "node:assert/strict";
import * as path from "node:path";
import * as os from "node:os";

import { DcControlSupervisorLifecycle } from "../src/features/dc-control/dc-control-lifecycle.ts";
import { DcControlDaemonHub } from "../src/features/dc-control/core/dc-control-daemon-hub.ts";
import { DcSessionRegistry } from "../src/features/dc-control/core/dc-session-registry.ts";
import {
  dcSupervisorBus,
  type SupervisorSessionInfo,
  type SupervisorSessionState,
} from "../src/features/dc-control/core/dc-supervisor-bus.ts";

test("DcControlSupervisorLifecycle - onSessionStart conecta y envía turn_start/turn_end/close", async () => {
  const tmpPrefix = path.join(os.tmpdir(), `test-life-${Date.now()}`);
  const socketPath = `${tmpPrefix}.sock`;
  const pidPath = `${tmpPrefix}.pid`;

  const hub = new DcControlDaemonHub({ socketPath, pidPath });
  await hub.start();

  const lifecycle = new DcControlSupervisorLifecycle();
  // Sobrescribir socketPath para la prueba
  (lifecycle as any).launcher = {
    ensureDaemonRunning: async () => true,
  };

  const fakeCtx: any = {
    cwd: "/home/dc-studio/dc-lab/lab-lifecycle-test",
    sessionManager: {
      getSessionId: () => "sess-lifecycle-test-1",
    },
    model: {
      provider: "google",
      id: "gemini-3.8-flash-high",
    },
  };

  // Simular arranque de sesión
  await lifecycle.onSessionStart(fakeCtx);
  const client = (lifecycle as any).client;
  // Conectar con el socketPath del test
  (client as any).socketPath = socketPath;
  const connected = await client.connect();
  assert.equal(connected, true);

  await new Promise((r) => setTimeout(r, 40));

  // Simular turn_start y turn_end
  lifecycle.onTurnStart("Analizando código");
  lifecycle.onTurnEnd();

  // Simular session_close
  lifecycle.onSessionClose();
  assert.equal(lifecycle.getIpcClient(), undefined);

  await hub.stop();
});

test("DcControlSupervisorLifecycle - sessions_changed emite estados reales y nunca (null, null)", async () => {
  const lifecycle = new DcControlSupervisorLifecycle();
  (lifecycle as any).launcher = {
    ensureDaemonRunning: async () => true,
  };

  const fakeCtx: any = {
    cwd: "/home/dc-studio/dc-lab/lab-state-events",
    sessionManager: {
      getSessionId: () => "sess-local-1",
    },
  };

  await lifecycle.onSessionStart(fakeCtx);
  const client = lifecycle.getIpcClient();
  assert.ok(client, "IPC client should be created during onSessionStart");

  const received: Array<{ session: SupervisorSessionInfo; previousState: SupervisorSessionState }> = [];
  const onStateChanged = (session: SupervisorSessionInfo, previousState: SupervisorSessionState) => {
    received.push({ session, previousState });
  };
  dcSupervisorBus.on("session:state_changed", onStateChanged);

  try {
    // 1. Mensaje incompleto / sin sessionId -> NO debe emitir (null, null)
    client.emit("sessions_changed", { type: "sessions_changed", action: "state_changed" });
    client.emit("sessions_changed", { type: "sessions_changed", action: "state_changed", sessionId: "peer-1" });
    assert.equal(received.length, 0);

    // 2. Peer conectado -> idle (prev: idle)
    client.emit("sessions_changed", {
      type: "sessions_changed",
      action: "connected",
      sessionId: "peer-1",
      role: "worker",
      timestamp: 1000,
    });
    assert.equal(received.length, 1);
    assert.equal(received[0]!.session.sessionId, "peer-1");
    assert.equal(received[0]!.session.state, "idle");
    assert.equal(received[0]!.previousState, "idle");

    // 3. Peer cambia a busy -> busy (prev: idle)
    client.emit("sessions_changed", {
      type: "sessions_changed",
      action: "state_changed",
      sessionId: "peer-1",
      state: "busy",
      timestamp: 2000,
    });
    assert.equal(received.length, 2);
    assert.equal(received[1]!.session.state, "busy");
    assert.equal(received[1]!.previousState, "idle");

    // 4. Peer desconectado -> terminated (prev: busy)
    client.emit("sessions_changed", {
      type: "sessions_changed",
      action: "disconnected",
      sessionId: "peer-1",
      timestamp: 3000,
    });
    assert.equal(received.length, 3);
    assert.equal(received[2]!.session.state, "terminated");
    assert.equal(received[2]!.previousState, "busy");
  } finally {
    dcSupervisorBus.off("session:state_changed", onStateChanged);
    lifecycle.onSessionClose();
  }
});
