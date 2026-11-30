import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import {
  isProcessAlive,
  parseLinuxProcStatState,
  isLinuxProcStatAlive,
} from "../src/core/dc-process.ts";

test("S6: isProcessAlive accepts current process PID and rejects invalid or non-existent PIDs", () => {
  assert.equal(isProcessAlive(process.pid), true);

  assert.equal(isProcessAlive(0), false);
  assert.equal(isProcessAlive(-1), false);
  assert.equal(isProcessAlive(-42), false);
  assert.equal(isProcessAlive(Number.NaN), false);
  assert.equal(isProcessAlive(Number.POSITIVE_INFINITY), false);
  assert.equal(isProcessAlive(Number.NEGATIVE_INFINITY), false);
  assert.equal(isProcessAlive(12.34), false);
  assert.equal(isProcessAlive(undefined), false);
  assert.equal(isProcessAlive(null), false);
  assert.equal(isProcessAlive(99999999), false);
});

test("S6: isProcessAlive never invokes process.kill for 0, negative, float, NaN, or nullish PIDs", () => {
  const originalKill = process.kill;
  const calledPids: number[] = [];

  (process as { kill: typeof process.kill }).kill = ((pid: number, signal?: string | number) => {
    calledPids.push(pid);
    return originalKill.call(process, pid, signal as never);
  }) as typeof process.kill;

  try {
    for (const bad of [0, -1, -999, Number.NaN, 1.5, undefined, null]) {
      assert.equal(isProcessAlive(bad), false);
    }
    assert.deepEqual(calledPids, []);
  } finally {
    (process as { kill: typeof process.kill }).kill = originalKill;
  }
});

test("S6: parseLinuxProcStatState and isLinuxProcStatAlive safely parse comm with spaces/parens and reject Z/X states", () => {
  const runningSimple = "1234 (node) R 1 1234 1234 0 -1 4194304";
  assert.equal(parseLinuxProcStatState(runningSimple), "R");
  assert.equal(isLinuxProcStatAlive(runningSimple), true);

  const sleepingWithSpaces = "4242 (my worker process) S 1 4242 4242 0 -1 4194304";
  assert.equal(parseLinuxProcStatState(sleepingWithSpaces), "S");
  assert.equal(isLinuxProcStatAlive(sleepingWithSpaces), true);

  const zombieWithSpacesAndParens = "7777 (Web Content (isolated) worker) Z 1 7777 7777 0 -1";
  assert.equal(parseLinuxProcStatState(zombieWithSpacesAndParens), "Z");
  assert.equal(isLinuxProcStatAlive(zombieWithSpacesAndParens), false);

  const deadX = "8888 (exiting worker (bg)) X 1 8888 8888 0 -1";
  assert.equal(parseLinuxProcStatState(deadX), "X");
  assert.equal(isLinuxProcStatAlive(deadX), false);

  const deadLowerX = "8889 (exiting worker) x 1 8889 8889 0 -1";
  assert.equal(parseLinuxProcStatState(deadLowerX), "x");
  assert.equal(isLinuxProcStatAlive(deadLowerX), false);

  assert.equal(parseLinuxProcStatState(""), undefined);
  assert.equal(parseLinuxProcStatState("malformed-stat-without-paren"), undefined);
});

test("S6: src/core/dc-process.ts obeys Directive #1 (zero Pi/pi-tui imports)", () => {
  const sourcePath = path.resolve("src/core/dc-process.ts");
  const content = fs.readFileSync(sourcePath, "utf8");
  const importSpecifiers = Array.from(
    content.matchAll(/(?:import|export)\s+(?:[^'"]*from\s+)?["']([^"']+)["']/g),
    (m) => m[1],
  );
  assert.deepEqual(importSpecifiers, ["node:fs"]);
});
