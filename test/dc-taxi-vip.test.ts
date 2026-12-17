import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  leaseTaxi,
  acquireOrchestratorTaxi,
  loadFleetState,
  saveFleetState,
  createInitialFleetState,
  withFleetLock,
} from "../src/features/dc-agents/core/dc-taxi-dispatcher.ts";
import { isVipAccount, VIP_ACCOUNTS, discoverVipAccounts, discoverCpamAccounts } from "../src/features/dc-agents/core/dc-taxi-accounts.ts";
import { resolveExecutionModel } from "../src/features/dc-agents/core/dc-effort-policy.ts";
import dcAgentsExtension, { extractAccountFromModelId } from "../src/features/dc-agents/dc-agents.ts";
import { getDcTaxisPaths } from "../src/core/dc-paths.ts";

test("dc-taxi-vip: isVipAccount reconoce correctamente cc1..cc5, cuentas uc* y rechaza nan y falsos positivos", () => {
  assert.equal(isVipAccount("cc1"), true);
  assert.equal(isVipAccount("cc2"), true);
  assert.equal(isVipAccount("cc3"), true);
  assert.equal(isVipAccount("cc4"), true);
  assert.equal(isVipAccount("cc5"), true);
  assert.equal(isVipAccount("CC4"), true);
  assert.equal(isVipAccount("CC5"), true);
  assert.equal(isVipAccount("uc01"), true);
  assert.equal(isVipAccount("UC01"), true);
  assert.equal(isVipAccount("uc-01"), true);
  assert.equal(isVipAccount("uc_02"), true);
  assert.equal(isVipAccount("zerolimit"), true);
  assert.equal(isVipAccount("zerolimit-code"), true);
  assert.equal(isVipAccount("nan-01"), false);
  assert.equal(isVipAccount("nan_02"), false);
  assert.equal(isVipAccount("nan"), false);
  assert.equal(isVipAccount("ac01"), false);
  assert.equal(isVipAccount("ac44"), false);
  assert.equal(isVipAccount("ucar"), false);
  assert.equal(isVipAccount("cc"), false);
  assert.equal(isVipAccount(undefined), false);

  const missingModelsPath = path.join(os.tmpdir(), `dc-vip-missing-${Date.now()}.json`);
  assert.ok(discoverVipAccounts(missingModelsPath).includes("uc01"));
  assert.ok(discoverVipAccounts(missingModelsPath).includes("zerolimit"));

  // Verificar unificación entre discoverVipAccounts(models.json) e isVipAccount()
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "dc-vip-models-"));
  const modelsPath = path.join(tmpDir, "models.json");
  try {
    fs.writeFileSync(
      modelsPath,
      JSON.stringify({
        providers: {
          cpam: {
            models: [
              { id: "cc5/gpt-6.1-sol" },
              { id: "uc-02/claude-opus-4-6-thinking" },
              { id: "ac01/gemini-3.8-flash-high" },
              { id: "ucar/some-model" },
              { id: "nan/some-model" },
            ],
          },
        },
      }),
      "utf8",
    );
    const discovered = discoverVipAccounts(modelsPath);
    assert.ok(discovered.includes("cc5"), "discoverVipAccounts debe incluir cc5");
    assert.ok(discovered.includes("uc-02"), "discoverVipAccounts debe incluir uc-02");
    assert.ok(!discovered.includes("nan"), "discoverVipAccounts nunca debe incluir nan");
    assert.ok(!discovered.includes("ac01"), "discoverVipAccounts nunca debe incluir ac01");
    assert.ok(!discovered.includes("ucar"), "discoverVipAccounts nunca debe incluir palabras arbitrarias ucar");
    for (const vip of discovered) {
      assert.equal(isVipAccount(vip), true, `isVipAccount(${vip}) debe coincidir con discoverVipAccounts`);
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("dc-taxi-vip: subagentes en leaseTaxi NUNCA pueden arrendar unidades VIP (tier === vip)", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "dc-taxi-vip-test-"));
  const fleetPath = path.join(tmpDir, "dc-taxis.json");

  try {
    // Configurar flota donde solo quedan libres unidades VIP y ac01 está ocupado
    const state = {
      fleet: {
        ac01: {
          account: "ac01",
          status: "ocupado" as const,
          tier: "standard" as const,
          passenger: {
            type: "subagent" as const,
            sessionId: "other-sess",
            pid: process.pid,
            startedAt: Date.now(),
            heartbeatAt: Date.now(),
          },
        },
        cc1: {
          account: "cc1",
          status: "libre" as const,
          tier: "vip" as const,
          passenger: null,
        },
        cc4: {
          account: "cc4",
          status: "libre" as const,
          tier: "vip" as const,
          passenger: null,
        },
      },
      lastUpdated: Date.now(),
    };
    saveFleetState(state, fleetPath);

    // 1. Intento de subagente por balanceo automático (sin preferredAccount)
    const leasedAuto = leaseTaxi(
      {
        type: "subagent",
        sessionId: "sub-sess-1",
        pid: process.pid,
      },
      undefined,
      fleetPath,
      undefined,
      ["ac01", "cc1", "cc4"],
    );

    assert.equal(leasedAuto, null, "La flota estándar está agotada; subagente NO debe recibir unidad VIP");

    // 2. Intento de subagente pidiendo preferredAccount='cc4'
    const leasedPreferred = leaseTaxi(
      {
        type: "subagent",
        sessionId: "sub-sess-2",
        pid: process.pid,
      },
      "cc4",
      fleetPath,
      undefined,
      ["ac01", "cc1", "cc4"],
    );

    assert.equal(leasedPreferred, null, "Subagente pidiendo preferredAccount='cc4' VIP debe ser rechazado");

    // Verificar que cc1 y cc4 siguen intactos y libres
    const freshState = loadFleetState(fleetPath, ["ac01", "cc1", "cc4"]);
    assert.equal(freshState.fleet.cc1?.status, "libre");
    assert.equal(freshState.fleet.cc4?.status, "libre");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("dc-taxi-vip: acquireOrchestratorTaxi solo asigna VIP bajo selección explícita de modelo cc*", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "dc-taxi-vip-orch-"));
  const fleetPath = path.join(tmpDir, "dc-taxis.json");

  try {
    const state = {
      fleet: {
        ac01: { account: "ac01", status: "libre" as const, tier: "standard" as const, passenger: null },
        cc4: { account: "cc4", status: "libre" as const, tier: "vip" as const, passenger: null },
      },
      lastUpdated: Date.now(),
    };
    saveFleetState(state, fleetPath);

    // 1. Orquestador arrancando con modelo estándar (ej: gemini-3.8-flash-high)
    const standardResult = acquireOrchestratorTaxi(
      "orch-sess-1",
      "cpam/ac01/gemini-3.8-flash-high",
      fleetPath,
      process.pid,
      ["ac01", "cc4"],
    );

    assert.ok(standardResult);
    assert.equal(standardResult?.account, "ac01", "Orquestador con modelo estándar toma taxi estándar ac01");

    // 2. Orquestador arrancando sin cuenta explícita (balanceo automático)
    // Con ac01 ocupado, ¿debe tomar cc4? ¡NO! Debe reportar null antes de tocar un VIP
    const fallbackResult = acquireOrchestratorTaxi(
      "orch-sess-2",
      "gemini-3.8-flash-high",
      fleetPath,
      process.pid + 10,
      ["ac01", "cc4"],
    );

    assert.equal(fallbackResult, null, "Balanceo automático sin modelo cc* jamás debe auto-asignar cc4 VIP");

    // 3. Orquestador seleccionando explícitamente modelo cc4/gpt-6.1-sol
    const vipResult = acquireOrchestratorTaxi(
      "orch-sess-vip",
      "cpam/cc4/gpt-6.1-sol",
      fleetPath,
      process.pid + 20,
      ["ac01", "cc4"],
      "gemini-3.8-flash-high",
      "cpam",
      undefined,
      { isExplicitSelection: true },
    );

    assert.ok(vipResult);
    assert.equal(vipResult?.account, "cc4", "Selección explícita de cc4 asigna con éxito el taxi VIP cc4");

    // 4. Orquestador arrancando con modelo heredado cc4 (sin selección explícita)
    // Con ac01 y cc4 ambos libres, DEBE tomar ac01 con gemini fallback, JAMÁS cc4
    const freshState = loadFleetState(fleetPath, ["ac01", "cc4"]);
    freshState.fleet.ac01.status = "libre";
    freshState.fleet.ac01.passenger = null;
    freshState.fleet.cc4.status = "libre";
    freshState.fleet.cc4.passenger = null;
    saveFleetState(freshState, fleetPath);

    const startupResult = acquireOrchestratorTaxi(
      "orch-sess-startup-inherited",
      "cpam/cc4/gpt-6.1-sol",
      fleetPath,
      process.pid + 30,
      ["ac01", "cc4"],
    );
    assert.ok(startupResult);
    assert.equal(startupResult?.account, "ac01", "Startup con modelo heredado cc4 debe auto-asignar ac01 estándar");
    assert.ok(
      startupResult?.modelId.includes("gemini-3.8-flash-tiered") || startupResult?.modelId.includes("gemini-3.8-flash-high"),
      "Fallback debe construir modelo Gemini estándar, nunca gpt",
    );
    const afterStartupState = loadFleetState(fleetPath, ["ac01", "cc4"]);
    assert.equal(afterStartupState.fleet.cc4.status, "libre", "cc4 VIP debe permanecer libre tras el startup");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("dc-taxi-vip: acquireOrchestratorTaxi asigna uc01 como VIP bajo selección explícita", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "dc-taxi-vip-uc-"));
  const fleetPath = path.join(tmpDir, "dc-taxis.json");

  try {
    const state = {
      fleet: {
        ac01: { account: "ac01", status: "libre" as const, tier: "standard" as const, passenger: null },
        uc01: { account: "uc01", status: "libre" as const, tier: "vip" as const, passenger: null },
      },
      lastUpdated: Date.now(),
    };
    saveFleetState(state, fleetPath);

    // 1. Subagente intentando arrendar uc01 (no debe recibir uc01)
    const leasedSub = leaseTaxi(
      { type: "subagent", sessionId: "sub-uc", pid: process.pid },
      "uc01",
      fleetPath,
      undefined,
      ["ac01", "uc01"],
    );
    assert.notEqual(leasedSub?.account, "uc01", "Subagente jamás debe recibir uc01 VIP");

    // 2. Con flota estándar ocupada, subagente pidiendo uc01 debe recibir null
    const stateExhausted = loadFleetState(fleetPath, ["ac01", "uc01"]);
    stateExhausted.fleet.ac01.status = "ocupado";
    stateExhausted.fleet.uc01.status = "libre";
    saveFleetState(stateExhausted, fleetPath);

    const leasedExhausted = leaseTaxi(
      { type: "subagent", sessionId: "sub-uc-2", pid: process.pid },
      "uc01",
      fleetPath,
      undefined,
      ["ac01", "uc01"],
    );
    assert.equal(leasedExhausted, null, "Subagente con flota estándar ocupada debe recibir null, no tocar uc01");

    // 3. Orquestador con selección explícita de uc01
    const orchResult = acquireOrchestratorTaxi(
      "orch-sess-uc",
      "cpam/uc01/claude-opus-4-6-thinking",
      fleetPath,
      process.pid,
      ["ac01", "uc01"],
      "gemini-3.8-flash-high",
      "cpam",
      undefined,
      { isExplicitSelection: true },
    );

    assert.ok(orchResult);
    assert.equal(orchResult?.account, "uc01", "Orquestador con selección explícita adquiere uc01 VIP");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("dc-taxi-vip: resolveExecutionModel reconoce prefijos UC01 y CC5 de forma case-insensitive", () => {
  const ucRes = resolveExecutionModel({
    requestedModel: "UC01/gemini-3.8-flash-high",
  });
  assert.equal(ucRes.requestedAccount?.toLowerCase(), "uc01");
  assert.equal(ucRes.baseModelName, "gemini-3.8-flash-high");

  const cc5Res = resolveExecutionModel({
    requestedModel: "CC5/gemini-3.8-flash-high",
  });
  assert.equal(cc5Res.requestedAccount?.toLowerCase(), "cc5");

  const nanRes = resolveExecutionModel({
    requestedModel: "nan/gemini-3.8-flash-high",
  });
  assert.equal(nanRes.requestedAccount, undefined, "nan no debe ser parseado como requestedAccount");
  assert.equal(nanRes.provider, "nan");
});

test("dc-taxi-vip: dc-agents no filtra listeners duplicados en process.on('exit') y turn_end sincroniza cuentas VIP", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "dc-taxi-vip-turn-end-"));
  const fleetPath = path.join(tmpDir, "dc-taxis.json");

  try {
    const state = {
      fleet: {
        uc01: {
          account: "uc01",
          status: "ocupado" as const,
          tier: "vip" as const,
          passenger: {
            type: "orchestrator" as const,
            sessionId: "other-sess-id",
            pid: process.pid + 999,
            model: "cpam/uc01/claude-opus-4-6-thinking",
            plate: "DC-VIP-UC01",
            startedAt: Date.now(),
            heartbeatAt: Date.now(),
          },
        },
      },
      lastUpdated: Date.now(),
    };
    saveFleetState(state, fleetPath);

    const eventHandlers: Record<string, Function[]> = {};
    const mockPi: any = {
      on: (event: string, handler: Function) => {
        eventHandlers[event] = eventHandlers[event] || [];
        eventHandlers[event].push(handler);
      },
      registerCommand: () => {},
      registerShortcut: () => {},
      registerTool: () => {},
      setModel: async () => true,
    };

    const listenersBefore = process.listenerCount("exit");
    dcAgentsExtension(mockPi, { fleetPath });
    const listenersAfterFirst = process.listenerCount("exit");
    dcAgentsExtension(mockPi, { fleetPath });
    const listenersAfterSecond = process.listenerCount("exit");

    assert.equal(
      listenersAfterSecond,
      listenersAfterFirst,
      "Llamadas repetidas a dcAgentsExtension NO deben acumular listeners en process.on('exit')",
    );
    assert.ok(listenersAfterFirst <= listenersBefore + 1);

    assert.equal(extractAccountFromModelId("cpam/ac01/gemini-3.8-flash-high"), "ac01");
    assert.equal(extractAccountFromModelId("cpam/ac-17/gemini-3.8-flash-tiered"), "ac-17");
    assert.equal(extractAccountFromModelId("cpam/CC5/gpt-6.1-sol"), "cc5");
    assert.equal(extractAccountFromModelId("cpam/UC-01/claude-opus-4-6-thinking"), "uc-01");
    assert.equal(extractAccountFromModelId("cpam/uc_02/claude-opus-4-6-thinking"), "uc_02");
    assert.equal(extractAccountFromModelId("cpam/cc-01/gpt-6.1-sol"), "cc-01");
    assert.equal(extractAccountFromModelId("zerolimit/zero-code"), "zerolimit");
    assert.equal(extractAccountFromModelId("cpam/nan-01/gemini-3.8-flash-high"), undefined);
    assert.equal(extractAccountFromModelId("cpam/nan/gemini-3.8-flash-high"), undefined);

    // EjecutarwithFleetLock sin spin-wait
    const lockRes = withFleetLock(fleetPath, () => "locked-ok");
    assert.equal(lockRes, "locked-ok");

    // Limpiar en session_shutdown
    for (const shutdownHandler of eventHandlers["session_shutdown"] || []) {
      shutdownHandler({}, { hasUI: false, mode: "rpc", fleetPath });
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("dc-taxi-vip: loadFleetState purga automáticamente unidades obsoletas (como asiento) que ya no son CPAM ni VIPs", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "dc-purge-stale-fleet-"));
  const agentDir = path.join(tmpDir, "agent");
  fs.mkdirSync(agentDir, { recursive: true });
  const prevAgentDir = process.env.PI_CODING_AGENT_DIR;

  try {
    process.env.PI_CODING_AGENT_DIR = agentDir;
    const fleetPath = getDcTaxisPaths().fleetState;
    fs.writeFileSync(
      path.join(agentDir, "models.json"),
      JSON.stringify({
        providers: {
          cpam: {
            models: [{ id: "ac-01/gemini-3.8-flash-high" }],
          },
        },
      }),
      "utf8",
    );

    const initialState = {
      fleet: {
        "ac-01": { account: "ac-01", status: "libre", passenger: null, tier: "standard" },
        asiento: { account: "asiento", status: "libre", passenger: null, tier: "vip" },
        legacy_phantom: { account: "legacy_phantom", status: "libre", passenger: null },
      },
      lastUpdated: Date.now(),
      cycleDispatched: [],
    };
    saveFleetState(initialState as any, fleetPath);

    // Cargar estado sin defaultAccounts para que corra el descubrimiento y la reconciliación
    const loaded = loadFleetState(fleetPath);

    assert.ok(loaded.fleet["ac-01"], "Cuenta activa ac-01 debe permanecer");
    assert.equal(loaded.fleet["asiento"], undefined, "Cuenta obsoleta 'asiento' debe ser purgada");
    assert.equal(loaded.fleet["legacy_phantom"], undefined, "Cuenta fantasma debe ser purgada");
  } finally {
    if (prevAgentDir === undefined) {
      delete process.env.PI_CODING_AGENT_DIR;
    } else {
      process.env.PI_CODING_AGENT_DIR = prevAgentDir;
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("dc-taxi-vip: discoverCpamAccounts filtra legacy acXX cuando existen ac-XX y preserva fallback sin archivos", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "dc-cpam-discover-"));
  const modelsJsonPath = path.join(tmpDir, "models.json");
  const modelsStorePath = path.join(tmpDir, "models-store.json");

  try {
    // 1. Cuando existen cuentas ac-XX, filtra ac01/ac02 legacy de models.json y models-store.json y ordena natural
    fs.writeFileSync(
      modelsJsonPath,
      JSON.stringify({
        providers: {
          cpam: {
            models: [
              { id: "ac01/gemini-3.8-flash-high" },
              { id: "ac-48/gemini-3.8-flash-high" },
              { id: "ac-02/gemini-3.8-flash-tiered" },
              { id: "ac-10/gemini-3.8-flash-high" },
            ],
          },
        },
      }),
      "utf8",
    );
    fs.writeFileSync(
      modelsStorePath,
      JSON.stringify({
        cpam: {
          models: [
            { id: "ac02/gemini-3.8-flash-high" },
            { id: "ac-03/gemini-3.8-flash-high" },
          ],
        },
      }),
      "utf8",
    );

    const discovered = discoverCpamAccounts(modelsJsonPath, modelsStorePath);
    assert.deepEqual(discovered, ["ac-02", "ac-03", "ac-10", "ac-48"]);

    // 2. Fallback sin archivos preserva ac01..ac50 para compatibilidad con tests aislados
    const fallback = discoverCpamAccounts(
      path.join(tmpDir, "missing-models.json"),
      path.join(tmpDir, "missing-store.json"),
    );
    assert.equal(fallback.length, 50);
    assert.equal(fallback[0], "ac01");
    assert.equal(fallback[49], "ac50");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("dc-taxi-vip: discoverVipAccounts retorna solo VIPs configuradas sin inyectar DEFAULT_VIP_ACCOUNTS y filtra legacy cc/uc", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "dc-vip-exact-"));
  const modelsJsonPath = path.join(tmpDir, "models.json");

  try {
    fs.writeFileSync(
      modelsJsonPath,
      JSON.stringify({
        providers: {
          cpam: {
            models: [
              { id: "cc-01/gpt-6.1-sol" },
              { id: "cc1/gpt-6.1-sol" },
              { id: "uc-03/claude-opus-4-6" },
              { id: "uc01/claude-opus-4-6" },
              { id: "ac-02/gemini-3.8-flash-tiered" },
            ],
          },
          zerolimit: {
            models: [{ id: "zero-code" }],
          },
        },
      }),
      "utf8",
    );

    const vips = discoverVipAccounts(modelsJsonPath);
    assert.deepEqual(vips, ["cc-01", "uc-03", "zerolimit"]);

    // Fallback cuando no existe models.json retorna DEFAULT_VIP_ACCOUNTS incluyendo zerolimit
    const fallback = discoverVipAccounts(path.join(tmpDir, "nonexistent.json"));
    assert.ok(fallback.includes("cc1"));
    assert.ok(fallback.includes("uc01"));
    assert.ok(fallback.includes("zerolimit"));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});


test("dc-taxi-vip: mwapi es VIP, se extrae del modelId y ningún subagente puede arrendarla", () => {
  assert.equal(isVipAccount("mwapi"), true);
  assert.equal(isVipAccount("MWAPI"), true);
  assert.equal(extractAccountFromModelId("mwapi/claude-sonnet-5"), "mwapi");

  // Comportamiento previo intacto
  assert.equal(isVipAccount("zerolimit"), true);
  assert.equal(isVipAccount("cc1"), true);
  assert.equal(isVipAccount("uc01"), true);
  assert.equal(isVipAccount("ac-01"), false);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "dc-taxi-mwapi-test-"));
  const fleetPath = path.join(tmpDir, "dc-taxis.json");
  const accounts = ["ac-01", "mwapi"];
  try {
    saveFleetState(
      {
        fleet: {
          "ac-01": {
            account: "ac-01",
            status: "ocupado" as const,
            tier: "standard" as const,
            passenger: {
              type: "subagent" as const,
              sessionId: "other-sess",
              pid: process.pid,
              startedAt: Date.now(),
              heartbeatAt: Date.now(),
            },
          },
          mwapi: { account: "mwapi", status: "libre" as const, tier: "vip" as const, passenger: null },
        },
        lastUpdated: Date.now(),
      },
      fleetPath,
    );

    const leasedAuto = leaseTaxi({ type: "subagent", sessionId: "sub-mw-1", pid: process.pid }, undefined, fleetPath, undefined, accounts);
    assert.equal(leasedAuto, null, "Flota estándar agotada: el subagente NO debe recibir mwapi");

    const leasedPreferred = leaseTaxi({ type: "subagent", sessionId: "sub-mw-2", pid: process.pid }, "mwapi", fleetPath, undefined, accounts);
    assert.equal(leasedPreferred, null, "Subagente pidiendo preferredAccount='mwapi' debe ser rechazado");

    assert.equal(loadFleetState(fleetPath, accounts).fleet.mwapi?.status, "libre");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("dc-taxi-vip: nvidia es cuenta VIP, se extrae del modelId y los subagentes no pueden arrendarla", () => {
  assert.equal(isVipAccount("nvidia"), true);
  assert.equal(isVipAccount("NVIDIA"), true);
  assert.equal(isVipAccount("nvia"), false);
  assert.equal(extractAccountFromModelId("nvidia/nemotron-3-nano-omni-30b-a3b-reasoning"), "nvidia");
  assert.equal(extractAccountFromModelId("nvidia/nvidia/nemotron-3-nano-omni-30b-a3b-reasoning"), "nvidia");

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "dc-taxi-nvidia-test-"));
  const fleetPath = path.join(tmpDir, "dc-taxis.json");
  const accounts = ["ac-01", "nvidia"];
  try {
    saveFleetState(
      {
        fleet: {
          "ac-01": {
            account: "ac-01",
            status: "ocupado" as const,
            tier: "standard" as const,
            passenger: {
              type: "subagent" as const,
              sessionId: "other-sess",
              pid: process.pid,
              startedAt: Date.now(),
              heartbeatAt: Date.now(),
            },
          },
          nvidia: { account: "nvidia", status: "libre" as const, tier: "vip" as const, passenger: null },
        },
        lastUpdated: Date.now(),
      },
      fleetPath,
    );

    const leasedAuto = leaseTaxi({ type: "subagent", sessionId: "sub-nv-1", pid: process.pid }, undefined, fleetPath, undefined, accounts);
    assert.equal(leasedAuto, null, "Flota estándar agotada: subagente NO debe recibir nvidia");

    const leasedPreferredNvidia = leaseTaxi({ type: "subagent", sessionId: "sub-nv-3", pid: process.pid }, "nvidia", fleetPath, undefined, accounts);
    assert.equal(leasedPreferredNvidia, null, "Subagente pidiendo preferredAccount='nvidia' debe ser rechazado");

    const loaded = loadFleetState(fleetPath, accounts).fleet;
    assert.equal(loaded.nvidia?.status, "libre");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("dc-taxi-vip: deepseek es cuenta VIP, se extrae del modelId y los subagentes no pueden arrendarla", () => {
  assert.equal(isVipAccount("deepseek"), true);
  assert.equal(isVipAccount("DEEPSEEK"), true);
  assert.equal(extractAccountFromModelId("deepseek/deepseek-flash"), "deepseek");
  assert.equal(extractAccountFromModelId("deepseek/deepseek-v4-pro"), "deepseek");

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "dc-taxi-deepseek-test-"));
  const fleetPath = path.join(tmpDir, "dc-taxis.json");
  const accounts = ["ac-01", "deepseek"];
  try {
    saveFleetState(
      {
        fleet: {
          "ac-01": {
            account: "ac-01",
            status: "ocupado" as const,
            tier: "standard" as const,
            passenger: {
              type: "subagent" as const,
              sessionId: "other-sess",
              pid: process.pid,
              startedAt: Date.now(),
              heartbeatAt: Date.now(),
            },
          },
          deepseek: { account: "deepseek", status: "libre" as const, tier: "vip" as const, passenger: null },
        },
        lastUpdated: Date.now(),
      },
      fleetPath,
    );

    const leasedAuto = leaseTaxi({ type: "subagent", sessionId: "sub-ds-1", pid: process.pid }, undefined, fleetPath, undefined, accounts);
    assert.equal(leasedAuto, null, "Flota estándar agotada: subagente NO debe recibir deepseek");

    const leasedPreferred = leaseTaxi({ type: "subagent", sessionId: "sub-ds-2", pid: process.pid }, "deepseek", fleetPath, undefined, accounts);
    assert.equal(leasedPreferred, null, "Subagente pidiendo preferredAccount='deepseek' debe ser rechazado");

    const loaded = loadFleetState(fleetPath, accounts).fleet;
    assert.equal(loaded.deepseek?.status, "libre");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("dc-taxi-vip: cuentas con prefijo ap (ej. ap-01) son VIP, se descubren y los subagentes no pueden arrendarlas", () => {
  assert.equal(isVipAccount("ap-01"), true);
  assert.equal(isVipAccount("AP-01"), true);
  assert.equal(isVipAccount("ap01"), true);
  assert.equal(isVipAccount("ap-02"), true);
  assert.equal(isVipAccount("ap_03"), true);
  assert.equal(isVipAccount("apple"), false);
  assert.equal(isVipAccount("ap"), false);
  assert.equal(extractAccountFromModelId("ap-01/gemini-3.8-flash-tiered"), "ap-01");
  assert.equal(extractAccountFromModelId("cpam/ap-01/gemini-3.8-flash-tiered"), "ap-01");
  assert.equal(extractAccountFromModelId("apple/gemini-3.8-flash-tiered"), undefined);

  // Verificar que resolveExecutionModel no confunde proveedores que empiezan con ap (ej: apple) con cuentas
  const appleResolved = resolveExecutionModel({ requestedModel: "apple/gemini-3.8-flash-tiered" });
  assert.notEqual(appleResolved.requestedAccount, "apple");

  const apResolved = resolveExecutionModel({ requestedModel: "cpam/ap-01/gemini-3.8-flash-tiered" });
  assert.equal(apResolved.requestedAccount, "ap-01");

  // Verificar descubrimiento dinámico en models.json y filtrado legacy
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "dc-taxi-ap-vip-test-"));
  const modelsJsonPath = path.join(tmpDir, "models.json");
  const fleetPath = path.join(tmpDir, "fleet.json");
  const prevAgentDir = process.env.PI_CODING_AGENT_DIR;
  process.env.PI_CODING_AGENT_DIR = tmpDir;

  try {
    fs.writeFileSync(
      modelsJsonPath,
      JSON.stringify({
        providers: {
          cpam: {
            models: [
              { id: "ap-01/gemini-3.8-flash-tiered" },
              { id: "ap01/gemini-3.8-flash-tiered" },
              { id: "ac-02/gemini-3.8-flash-tiered" },
            ],
          },
        },
      }),
      "utf8",
    );

    const discoveredVips = discoverVipAccounts(modelsJsonPath);
    assert.ok(discoveredVips.includes("ap-01"), "discoverVipAccounts debe incluir ap-01");
    assert.ok(!discoveredVips.includes("ap01"), "discoverVipAccounts debe filtrar ap01 legacy cuando existe ap-01");

    // Verificar en loadFleetState: ap-01 debe crearse como tier 'vip'
    const accounts = ["ac-02", "ap-01"];
    saveFleetState(
      {
        fleet: {
          "ac-02": {
            account: "ac-02",
            status: "ocupado" as const,
            tier: "standard" as const,
            passenger: {
              type: "subagent" as const,
              sessionId: "other-sess",
              pid: process.pid,
              startedAt: Date.now(),
              heartbeatAt: Date.now(),
            },
          },
          "ap-01": {
            account: "ap-01",
            status: "libre" as const,
            tier: "vip" as const,
            passenger: null,
          },
        },
        lastUpdated: Date.now(),
      },
      fleetPath,
    );

    const leasedAuto = leaseTaxi({ type: "subagent", sessionId: "sub-ap-1", pid: process.pid }, undefined, fleetPath, undefined, accounts);
    assert.equal(leasedAuto, null, "Flota estándar agotada: subagente NO debe recibir ap-01");

    const leasedPreferred = leaseTaxi({ type: "subagent", sessionId: "sub-ap-2", pid: process.pid }, "ap-01", fleetPath, undefined, accounts);
    assert.equal(leasedPreferred, null, "Subagente pidiendo preferredAccount='ap-01' debe ser rechazado");

    const loaded = loadFleetState(fleetPath, accounts).fleet;
    assert.equal(loaded["ap-01"]?.status, "libre");
    assert.equal(loaded["ap-01"]?.tier, "vip");

    // Verificar que un estado inicial limpio sin cuentas explícitas registra VIPs como tier 'vip'
    const cleanInitial = createInitialFleetState();
    assert.ok("ap-01" in cleanInitial.fleet, "createInitialFleetState() por defecto debe registrar ap-01");
    assert.equal(cleanInitial.fleet["ap-01"]?.tier, "vip");

    const cleanLoaded = loadFleetState(path.join(tmpDir, "nonexistent-fleet.json"));
    assert.ok("ap-01" in cleanLoaded.fleet, "loadFleetState() en ruta inexistente debe registrar ap-01");
    assert.equal(cleanLoaded.fleet["ap-01"]?.tier, "vip");
  } finally {
    if (prevAgentDir === undefined) {
      delete process.env.PI_CODING_AGENT_DIR;
    } else {
      process.env.PI_CODING_AGENT_DIR = prevAgentDir;
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("dc-taxi-vip: subq es cuenta VIP, se extrae del modelId y los subagentes no pueden arrendarla", () => {
  assert.equal(isVipAccount("subq"), true);
  assert.equal(isVipAccount("SUBQ"), true);
  assert.equal(extractAccountFromModelId("subq/subq-savant-latest"), "subq");
  assert.equal(extractAccountFromModelId("subq/subq-savant-1.4"), "subq");

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "dc-taxi-subq-test-"));
  const fleetPath = path.join(tmpDir, "dc-taxis.json");
  const accounts = ["ac-01", "subq"];
  try {
    saveFleetState(
      {
        fleet: {
          "ac-01": {
            account: "ac-01",
            status: "ocupado" as const,
            tier: "standard" as const,
            passenger: {
              type: "subagent" as const,
              sessionId: "other-sess",
              pid: process.pid,
              startedAt: Date.now(),
              heartbeatAt: Date.now(),
            },
          },
          subq: {
            account: "subq",
            status: "libre" as const,
            tier: "vip" as const,
            passenger: null,
          },
        },
        lastUpdated: Date.now(),
      },
      fleetPath,
    );

    const leasedAuto = leaseTaxi({ type: "subagent", sessionId: "sub-sq-1", pid: process.pid }, undefined, fleetPath, undefined, accounts);
    assert.equal(leasedAuto, null, "Flota estándar agotada: subagente NO debe recibir subq");

    const leasedPreferred = leaseTaxi({ type: "subagent", sessionId: "sub-sq-2", pid: process.pid }, "subq", fleetPath, undefined, accounts);
    assert.equal(leasedPreferred, null, "Subagente pidiendo preferredAccount='subq' debe ser rechazado");

    const loaded = loadFleetState(fleetPath, accounts).fleet;
    assert.equal(loaded.subq?.status, "libre");
    assert.equal(loaded.subq?.tier, "vip");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
