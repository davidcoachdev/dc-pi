import test from "node:test";
import assert from "node:assert/strict";
import {
  evaluateBlastRadius,
  DC_PROTECTED_CONFIG_PATTERNS,
  DC_DESTRUCTIVE_COMMAND_PATTERNS,
} from "../src/features/dc-approval/core/dc-blast-radius-guard.ts";

test("Blast-Radius Guard: clasifica operaciones de solo lectura como riesgo LOW (autónomo)", () => {
  const result = evaluateBlastRadius({
    toolName: "read",
    files: ["src/core/index.ts"],
  });

  assert.equal(result.riskLevel, "low");
  assert.equal(result.requiresTakeover, false);
  assert.equal(result.requiresApproval, false);
});

test("Blast-Radius Guard: clasifica modificación de código fuente en src/ como riesgo MEDIUM", () => {
  const result = evaluateBlastRadius({
    toolName: "edit",
    files: ["src/features/dc-agents/core/dc-ephemeral-manager.ts"],
  });

  assert.equal(result.riskLevel, "medium");
  assert.equal(result.requiresTakeover, false);
  assert.equal(result.requiresApproval, true);
  assert.ok(result.reasons.some((r) => r.includes("src/")));
});

test("Blast-Radius Guard: bloquea como CRITICAL cualquier mutación a package.json o .env (Directiva 8)", () => {
  // 1. package.json
  const pkgResult = evaluateBlastRadius({
    toolName: "edit",
    files: ["package.json"],
  });

  assert.equal(pkgResult.riskLevel, "critical");
  assert.equal(pkgResult.requiresTakeover, true);
  assert.ok(pkgResult.reasons.some((r) => r.includes("Directiva 8")));

  // 2. .env.local
  const envResult = evaluateBlastRadius({
    toolName: "write",
    files: [".env.local"],
  });

  assert.equal(envResult.riskLevel, "critical");
  assert.equal(envResult.requiresTakeover, true);
  assert.ok(envResult.reasons.some((r) => r.includes("Directiva 8")));
});

test("Blast-Radius Guard: detecta comandos destructivos en shell como CRITICAL", () => {
  const destructiveCommands = [
    "rm -rf /",
    "rm -rf .",
    "git push origin main --force",
    "git push -f origin feat",
    "git reset --hard HEAD~1",
  ];

  for (const cmd of destructiveCommands) {
    const result = evaluateBlastRadius({
      toolName: "bash",
      command: cmd,
    });

    assert.equal(result.riskLevel, "critical", `Comando '${cmd}' debe ser crítico`);
    assert.equal(result.requiresTakeover, true);
    assert.ok(result.reasons.some((r) => r.includes("destructivo")));
  }
});

test("Blast-Radius Guard: bloquea modificaciones directas sobre rama protegida 'main'/'master' (Directiva 3)", () => {
  const result = evaluateBlastRadius({
    toolName: "edit",
    files: ["src/index.ts"],
    branch: "master",
  });

  assert.equal(result.riskLevel, "critical");
  assert.equal(result.requiresTakeover, true);
  assert.ok(result.reasons.some((r) => r.includes("rama protegida")));
});
