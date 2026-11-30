import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { execFileSync } from "node:child_process";
import {
  activeBackgroundPlans,
  registerDcEphemeralTools,
  stopBackgroundSweeper,
  sweepBackgroundPlansOnce,
} from "../src/features/dc-agents/tools/dc-ephemeral-tools.ts";
import { createInitialFleetState, saveFleetState } from "../src/features/dc-agents/core/dc-taxi-dispatcher.ts";
import type { WorktreeHandle } from "../src/features/dc-agents/core/dc-worktree-manager.ts";

test("dc_ephemeral_agent_run: creates isolated git worktree when isolateWorktree is true", async () => {
  // 1. Setup dummy git repo
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "dc-ephemeral-worktree-test-"));
  const repoRoot = path.join(tempDir, "repo");
  fs.mkdirSync(repoRoot, { recursive: true });

  execFileSync("git", ["init", "-b", "master", repoRoot], { stdio: "ignore" });
  execFileSync("git", ["-C", repoRoot, "config", "user.name", "Tester"], { stdio: "ignore" });
  execFileSync("git", ["-C", repoRoot, "config", "user.email", "tester@test.local"], { stdio: "ignore" });
  fs.writeFileSync(path.join(repoRoot, "README.md"), "# Init\n", "utf8");
  execFileSync("git", ["-C", repoRoot, "add", "README.md"], { stdio: "ignore" });
  execFileSync("git", ["-C", repoRoot, "commit", "-m", "init"], { stdio: "ignore" });

  const oldCwd = process.cwd();
  process.chdir(repoRoot);

  try {
    let capturedToolName: string | undefined;
    let capturedParams: any = undefined;

    const registeredTools = new Map<string, any>();
    const mockPi: any = {
      registerTool(tool: any) {
        registeredTools.set(tool.name, tool);
      },
      on() {},
    };

    registerDcEphemeralTools(mockPi);
    const ephemeralTool = registeredTools.get("dc_ephemeral_agent_run");
    assert.ok(ephemeralTool, "dc_ephemeral_agent_run should be registered");

    // Check schema exposes isolateWorktree
    assert.equal(ephemeralTool.parameters.properties.isolateWorktree?.type, "boolean");

    const mockCtx: any = {
      sessionManager: { getSessionId: () => "test-session-wt" },
      executeTool: async (name: string, params: any) => {
        capturedToolName = name;
        capturedParams = params;
        return {
          result: {
            content: [{ type: "text", text: "Subagent completed work" }],
          },
        };
      },
    };

    const result = await ephemeralTool.execute(
      "call-1",
      {
        task: "Refactor database query",
        role: "db-specialist",
        isolateWorktree: true,
      },
      undefined,
      undefined,
      mockCtx
    );

    assert.equal(capturedToolName, "subagent_run");
    assert.ok(capturedParams, "should have called subagent_run");
    assert.ok(capturedParams.workspace_root, "should pass workspace_root to subagent_run");
    assert.ok(
      capturedParams.workspace_root.includes("dc-studio") || capturedParams.workspace_root.includes("worktree"),
      "workspace_root should point to an isolated worktree directory"
    );
  } finally {
    process.chdir(oldCwd);
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  }
});

test("S7: sweepBackgroundPlansOnce disposes worktreeHandle on completed and failed background plans without double-disposing", async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "dc-bg-worktree-sweep-"));
  const tasksDir = path.join(tempDir, "tasks");
  const fleetPath = path.join(tempDir, "fleet.json");
  const historyPath = path.join(tempDir, "history.jsonl");
  fs.mkdirSync(tasksDir, { recursive: true });

  const state = createInitialFleetState(["ac01", "ac02"]);
  saveFleetState(state, fleetPath);

  const createMockHandle = (taskId: string) => {
    let disposeCalls = 0;
    const handle: WorktreeHandle = {
      taskId,
      taskSlug: taskId,
      repoRoot: tempDir,
      worktreePath: path.join(tempDir, taskId),
      branchName: `feat/${taskId}-1234`,
      isCleanedUp: false,
      dispose: async () => {
        disposeCalls++;
        handle.isCleanedUp = true;
      },
    };
    return { handle, getDisposeCalls: () => disposeCalls };
  };

  const makeMockPlan = (ephemeralId: string, account: string) => ({
    ephemeralId,
    agentName: `dc-ephemeral-${ephemeralId}`,
    agentFilePath: path.join(tempDir, `${ephemeralId}.md`),
    leasedAccount: account,
    plate: `DC-${ephemeralId.toUpperCase()}`,
    fullModelRef: `cpam/${account}/gemini-3.8-flash-high`,
    effectiveEffort: "medium" as const,
    tools: ["read"],
    mode: "background" as const,
  });

  try {
    activeBackgroundPlans.clear();

    const completedMock = createMockHandle("bg-completed");
    const failedMock = createMockHandle("bg-failed");

    fs.writeFileSync(
      path.join(tasksDir, "task-completed.json"),
      JSON.stringify({ task: { status: "completed" } }),
      "utf8",
    );
    fs.writeFileSync(
      path.join(tasksDir, "task-failed.json"),
      JSON.stringify({ task: { status: "failed" } }),
      "utf8",
    );

    activeBackgroundPlans.set("eph-completed", {
      plan: makeMockPlan("eph-completed", "ac01") as any,
      sessionId: "sess-bg-1",
      startedAt: Date.now() - 1000,
      taskId: "task-completed",
      worktreeHandle: completedMock.handle,
    });

    activeBackgroundPlans.set("eph-failed", {
      plan: makeMockPlan("eph-failed", "ac02") as any,
      sessionId: "sess-bg-2",
      startedAt: Date.now() - 1000,
      taskId: "task-failed",
      worktreeHandle: failedMock.handle,
    });

    sweepBackgroundPlansOnce(tasksDir, fleetPath, historyPath);
    // Allow microtask promise resolution for dispose()
    await new Promise((r) => setTimeout(r, 10));

    assert.equal(activeBackgroundPlans.size, 0, "completed/failed plans must be removed");
    assert.equal(completedMock.getDisposeCalls(), 1, "completed plan worktreeHandle.dispose() must be called once");
    assert.equal(failedMock.getDisposeCalls(), 1, "failed plan worktreeHandle.dispose() must be called once");
    assert.equal(completedMock.handle.isCleanedUp, true);
    assert.equal(failedMock.handle.isCleanedUp, true);

    // Sweeping again must never double-dispose
    sweepBackgroundPlansOnce(tasksDir, fleetPath, historyPath);
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(completedMock.getDisposeCalls(), 1);
    assert.equal(failedMock.getDisposeCalls(), 1);
  } finally {
    activeBackgroundPlans.clear();
    stopBackgroundSweeper();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});
