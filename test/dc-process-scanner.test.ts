import test from "node:test";
import assert from "node:assert/strict";
import { parseProcStat, scanRunningPiProcesses } from "../src/features/dc-control/core/dc-process-scanner.ts";

test("parseProcStat maneja comm con espacios y paréntesis anidados correctamente", () => {
  const webContent = parseProcStat("12345 (Web Content) S 1000 12345 12345 0 -1 4194304");
  assert.ok(webContent);
  assert.equal(webContent.comm, "Web Content");
  assert.equal(webContent.stateChar, "S");
  assert.equal(webContent.osState, "sleeping");
  assert.equal(webContent.ppid, 1000);

  const workerWithSpaces = parseProcStat("22222 (my pi worker) R 11111 22222 22222 0 -1");
  assert.ok(workerWithSpaces);
  assert.equal(workerWithSpaces.comm, "my pi worker");
  assert.equal(workerWithSpaces.stateChar, "R");
  assert.equal(workerWithSpaces.osState, "running");
  assert.equal(workerWithSpaces.ppid, 11111);

  const nestedParens = parseProcStat("33333 (my pi worker (v2)) T 9876 33333 33333");
  assert.ok(nestedParens);
  assert.equal(nestedParens.comm, "my pi worker (v2)");
  assert.equal(nestedParens.stateChar, "T");
  assert.equal(nestedParens.osState, "stopped");
  assert.equal(nestedParens.ppid, 9876);

  const zombie = parseProcStat("44444 (pi helper) Z 1 44444");
  assert.ok(zombie);
  assert.equal(zombie.stateChar, "Z");
  assert.equal(zombie.osState, "zombie");
  assert.equal(zombie.ppid, 1);

  assert.equal(parseProcStat("malformed stat line"), null);
  assert.equal(parseProcStat("12345 (truncated)"), null);
});

test("scanRunningPiProcesses detecta el proceso actual de Node/Pi o retorna array válido", () => {
  const processes = scanRunningPiProcesses();
  assert.ok(Array.isArray(processes));
  // Si hay procesos vivos, validar su estructura
  for (const p of processes) {
    assert.equal(typeof p.pid, "number");
    assert.equal(typeof p.cwd, "string");
    assert.equal(typeof p.projectName, "string");
    assert.equal(typeof p.isCurrent, "boolean");
    assert.ok(["orchestrator", "super_agent_86", "super_agent_99", "worker"].includes(p.role));
    assert.equal(typeof p.displayLabel, "string");
    if (p.osState) {
      assert.ok(["running", "sleeping", "stopped", "zombie"].includes(p.osState));
    }
  }
});
