import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import dcAgentsExtension, {
  resolveModelForTaxiAccount,
} from "../src/features/dc-agents/dc-agents.ts";
import { loadFleetState, saveFleetState } from "../src/features/dc-agents/core/dc-taxi-dispatcher.ts";
import type { DcTaxiFleetState } from "../src/features/dc-agents/core/dc-ephemeral-types.ts";

function createMockModelRegistry(models: Array<{ provider: string; id: string }>) {
  return {
    getAvailable: async () => models,
    find: (provider: string, id: string) =>
      models.find((m) => m.provider === provider && m.id === id),
  };
}

test("dc-taxi-headless: resolveModelForTaxiAccount evita modelos inexistentes y elige uno valido de la cuenta", async () => {
  const registry = createMockModelRegistry([
    { provider: "cpam", id: "ac-02/gemini-4-hydrogen-low" },
    { provider: "cpam", id: "ac-01/gemini-3.8-flash-tiered" },
    { provider: "cpam", id: "ac-03/gemini-2.5-flash" },
  ]);

  // ac-01 no tiene gemini-4-hydrogen-low -> debe resolver a ac-01/gemini-3.8-flash-tiered
  const m1 = await resolveModelForTaxiAccount(
    "ac-01",
    { provider: "cpam", id: "ac-02/gemini-4-hydrogen-low" },
    registry,
  );
  assert.equal(m1?.id, "ac-01/gemini-3.8-flash-tiered");

  // ac-03 solo tiene gemini-2.5-flash -> debe resolver al modelo disponible de ac-03
  const m3 = await resolveModelForTaxiAccount(
    "ac-03",
    { provider: "cpam", id: "ac-02/gemini-4-hydrogen-low" },
    registry,
  );
  assert.equal(m3?.id, "ac-03/gemini-2.5-flash");

  // ac-01 si tiene gemini-3.8-flash-tiered y ctxModel pide ese sufijo -> lo conserva
  const mSame = await resolveModelForTaxiAccount(
    "ac-01",
    { provider: "cpam", id: "ac-05/gemini-3.8-flash-tiered" },
    registry,
  );
  assert.equal(mSame?.id, "ac-01/gemini-3.8-flash-tiered");

  // Con preferredBaseModel (modo headless): prioriza gemini-3.8-flash-tiered sobre ctxModel pesado o VIP (zerolimit)
  const registryWithHeavy = createMockModelRegistry([
    { provider: "cpam", id: "ac-17/gemini-4-hydrogen-tiered-xhigh" },
    { provider: "cpam", id: "ac-17/gemini-3.8-flash-tiered" },
    { provider: "zerolimit", id: "zerolimit/zero-fast" },
  ]);
  const mHeadlessFromHeavy = await resolveModelForTaxiAccount(
    "ac-17",
    { provider: "cpam", id: "ac-17/gemini-4-hydrogen-tiered-xhigh" },
    registryWithHeavy,
    "gemini-3.8-flash-tiered",
  );
  assert.equal(mHeadlessFromHeavy?.id, "ac-17/gemini-3.8-flash-tiered");

  const mHeadlessFromVip = await resolveModelForTaxiAccount(
    "ac-17",
    { provider: "zerolimit", id: "zero-fast" },
    registryWithHeavy,
    "gemini-3.8-flash-tiered",
  );
  assert.equal(mHeadlessFromVip?.id, "ac-17/gemini-3.8-flash-tiered");
});

test("dc-taxi-headless: dcAgentsExtension asigna taxi + modelo en session_start cuando DC_TAXI_HEADLESS=1 y lo libera en session_shutdown", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "dc-taxi-headless-"));
  const fleetPath = path.join(tmpDir, "fleet.json");
  const prevHeadless = process.env.DC_TAXI_HEADLESS;
  const prevAgentName = process.env.DC_TAXI_AGENT_NAME;
  const prevTaskLabel = process.env.DC_TAXI_TASK_LABEL;
  const prevAgentDir = process.env.PI_CODING_AGENT_DIR;

  try {
    process.env.PI_CODING_AGENT_DIR = tmpDir;
    fs.writeFileSync(
      path.join(tmpDir, "models.json"),
      JSON.stringify({
        providers: {
          cpam: {
            models: [
              { id: "ac01/gemini-3.8-flash-tiered" },
              { id: "ac-17/gemini-3.8-flash-tiered" },
              { id: "ac-17/gemini-4-hydrogen-tiered-xhigh" },
            ],
          },
        },
      }),
      "utf8",
    );
    const state: DcTaxiFleetState = {
      fleet: {
        ac01: { account: "ac01", status: "libre", tier: "standard", passenger: null },
        "ac-17": { account: "ac-17", status: "libre", tier: "standard", passenger: null },
      },
      lastUpdated: Date.now(),
      cycleDispatched: [],
    };
    saveFleetState(state, fleetPath);

    process.env.DC_TAXI_HEADLESS = "1";
    process.env.DC_TAXI_AGENT_NAME = "dc-discord";
    process.env.DC_TAXI_TASK_LABEL = "discord-qa:#general";

    const handlers = new Map<string, Array<(event: any, ctx: any) => Promise<any> | any>>();
    const setModelCalls: Array<{ provider: string; id: string }> = [];

    const mockPi: any = {
      on: (event: string, fn: any) => {
        const list = handlers.get(event) ?? [];
        list.push(fn);
        handlers.set(event, list);
      },
      registerTool: () => {},
      registerCommand: () => {},
      registerShortcut: () => {},
      setModel: async (model: any) => {
        setModelCalls.push(model);
      },
      events: {
        on: () => () => {},
        emit: () => {},
      },
    };

    dcAgentsExtension(mockPi, {
      fleetPath,
      coordinator: {
        reconcileWorkshopUnits: async () => {},
        dispose: () => {},
        isDisposed: () => false,
      } as any,
    });

    const ctx: any = {
      hasUI: false,
      mode: "text",
      fleetPath,
      model: { provider: "cpam", id: "ac-02/gemini-4-hydrogen-low" },
      modelRegistry: createMockModelRegistry([
        { provider: "cpam", id: "ac-02/gemini-4-hydrogen-low" },
        { provider: "cpam", id: "ac-17/gemini-4-hydrogen-tiered-xhigh" },
        ...Array.from({ length: 50 }, (_, i) => ({
          provider: "cpam",
          id: `ac-${String(i + 1).padStart(2, "0")}/gemini-3.8-flash-tiered`,
        })),
      ]),
      sessionManager: {
        getSessionId: () => "headless-sess-1",
      },
    };

    for (const fn of handlers.get("session_start") ?? []) {
      await fn({}, ctx);
    }

    assert.equal(setModelCalls.length, 1);

    const afterStart = loadFleetState(fleetPath);
    const occupiedEntries = Object.entries(afterStart.fleet).filter(
      ([, unit]) => unit.status === "ocupado" && unit.passenger?.agentName === "dc-discord",
    );
    assert.equal(occupiedEntries.length, 1);
    const [leasedAccount, leasedUnit] = occupiedEntries[0];
    assert.ok(/^ac-\d+$/.test(leasedAccount), `Debe arrendar formato ac-XX, no ${leasedAccount}`);
    assert.equal(leasedUnit.passenger?.type, "subagent");
    assert.equal(setModelCalls[0]?.id, `${leasedAccount}/gemini-3.8-flash-tiered`);

    for (const fn of handlers.get("session_shutdown") ?? []) {
      await fn({}, ctx);
    }

    const afterShutdown = loadFleetState(fleetPath);
    assert.equal(afterShutdown.fleet[leasedAccount].status, "libre");
    assert.equal(afterShutdown.fleet[leasedAccount].passenger, null);
  } finally {
    if (prevHeadless === undefined) delete process.env.DC_TAXI_HEADLESS;
    else process.env.DC_TAXI_HEADLESS = prevHeadless;
    if (prevAgentName === undefined) delete process.env.DC_TAXI_AGENT_NAME;
    else process.env.DC_TAXI_AGENT_NAME = prevAgentName;
    if (prevTaskLabel === undefined) delete process.env.DC_TAXI_TASK_LABEL;
    else process.env.DC_TAXI_TASK_LABEL = prevTaskLabel;
    if (prevAgentDir === undefined) delete process.env.PI_CODING_AGENT_DIR;
    else process.env.PI_CODING_AGENT_DIR = prevAgentDir;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
