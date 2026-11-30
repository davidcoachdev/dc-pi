import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { execFileSync } from "node:child_process";
import {
  DcWorktreeManager,
  assertValidGitRef,
  sanitizeBranchSlug,
} from "../src/features/dc-agents/core/dc-worktree-manager.ts";

test("sanitizeBranchSlug strips illegal git branch characters and normalizes", () => {
  assert.equal(sanitizeBranchSlug("fix: header overflow (mobile)"), "fix-header-overflow-mobile");
  assert.equal(sanitizeBranchSlug("  Feat/New_Feature!  "), "feat-new_feature");
  assert.equal(sanitizeBranchSlug("---test---"), "test");
  assert.equal(sanitizeBranchSlug(""), "task");
  assert.equal(sanitizeBranchSlug("###$$$@@@"), "task");
});

test("DcWorktreeManager creates, symlinks and cleanly disposes a real Git worktree", async () => {
  // 1. Preparar un repositorio Git de prueba en un directorio temporal aislado
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "dc-worktree-test-"));
  const repoRoot = path.join(tempDir, "main-repo");
  fs.mkdirSync(repoRoot, { recursive: true });

  execFileSync("git", ["init", "-b", "master", repoRoot], { stdio: "ignore" });
  execFileSync("git", ["-C", repoRoot, "config", "user.name", "Tester"], { stdio: "ignore" });
  execFileSync("git", ["-C", repoRoot, "config", "user.email", "tester@test.local"], { stdio: "ignore" });

  // Crear archivo inicial y commit para que HEAD sea válido
  fs.writeFileSync(path.join(repoRoot, "README.md"), "# Test Repo\n", "utf8");
  execFileSync("git", ["-C", repoRoot, "add", "README.md"], { stdio: "ignore" });
  execFileSync("git", ["-C", repoRoot, "commit", "-m", "initial commit"], { stdio: "ignore" });

  // Crear node_modules dummy en el repo padre
  const parentNodeModules = path.join(repoRoot, "node_modules");
  fs.mkdirSync(parentNodeModules, { recursive: true });
  fs.writeFileSync(path.join(parentNodeModules, "package.json"), "{}", "utf8");

  // 2. Instanciar manager y crear worktree
  const manager = new DcWorktreeManager();
  const customWorktreeDir = path.join(tempDir, "worker-task-1");

  const handle = await manager.createForTask({
    repoRoot,
    taskId: "task-uuid-12345678",
    taskSlug: "fix-auth-token",
    baseBranch: "master",
    customWorktreeDir,
    useSymlinkNodeModules: true,
  });

  try {
    assert.equal(handle.taskId, "task-uuid-12345678");
    assert.equal(handle.taskSlug, "fix-auth-token");
    assert.equal(handle.branchName, "feat/fix-auth-token-taskuuid");
    assert.equal(handle.worktreePath, customWorktreeDir);
    assert.equal(fs.existsSync(customWorktreeDir), true);

    // Verificar que el symlink de node_modules existe en el worktree
    const worktreeNodeModules = path.join(customWorktreeDir, "node_modules");
    assert.equal(fs.existsSync(worktreeNodeModules), true);
    assert.equal(fs.lstatSync(worktreeNodeModules).isSymbolicLink(), true);

    // Verificar que el worktree está en la rama correcta
    const currentBranch = execFileSync(
      "git",
      ["-C", customWorktreeDir, "branch", "--show-current"],
      { encoding: "utf8" }
    ).trim();
    assert.equal(currentBranch, "feat/fix-auth-token-taskuuid");

    // Verificar que un cambio en el worktree no afecta al repo padre
    fs.writeFileSync(path.join(customWorktreeDir, "NEW_FILE.txt"), "isolated content\n", "utf8");
    assert.equal(fs.existsSync(path.join(repoRoot, "NEW_FILE.txt")), false);
  } finally {
    // 3. Ejecutar limpieza
    await handle.dispose();
  }

  // 4. Validar que la carpeta del worktree fue removida y limpiada
  assert.equal(handle.isCleanedUp, true);
  assert.equal(fs.existsSync(customWorktreeDir), false);

  // 5. S7: Validar que la rama temporal fue eliminada y master sigue intacta
  const branchesAfterDispose = execFileSync(
    "git",
    ["-C", repoRoot, "branch", "--list"],
    { encoding: "utf8" },
  );
  assert.equal(branchesAfterDispose.includes("feat/fix-auth-token-taskuuid"), false);
  assert.equal(branchesAfterDispose.includes("master"), true);

  // Limpiar directorio temporal
  fs.rmSync(tempDir, { recursive: true, force: true });
});

test("S7: removeWorktree cleans up temporary task branch and never deletes main or master", async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "dc-worktree-branch-cleanup-"));
  const repoRoot = path.join(tempDir, "repo");
  fs.mkdirSync(repoRoot, { recursive: true });

  execFileSync("git", ["init", "-b", "main", repoRoot], { stdio: "ignore" });
  execFileSync("git", ["-C", repoRoot, "config", "user.name", "Tester"], { stdio: "ignore" });
  execFileSync("git", ["-C", repoRoot, "config", "user.email", "tester@test.local"], { stdio: "ignore" });
  fs.writeFileSync(path.join(repoRoot, "README.md"), "# Branch Cleanup\n", "utf8");
  execFileSync("git", ["-C", repoRoot, "add", "README.md"], { stdio: "ignore" });
  execFileSync("git", ["-C", repoRoot, "commit", "-m", "init"], { stdio: "ignore" });
  execFileSync("git", ["-C", repoRoot, "branch", "master"], { stdio: "ignore" });

  const manager = new DcWorktreeManager();
  const customWorktreeDir = path.join(tempDir, "wt-branch-test");

  try {
    const handle = await manager.createForTask({
      repoRoot,
      taskId: "abc12345",
      taskSlug: "temp-cleanup",
      baseBranch: "main",
      customWorktreeDir,
      useSymlinkNodeModules: false,
    });

    const beforeBranches = execFileSync("git", ["-C", repoRoot, "branch", "--list", handle.branchName], {
      encoding: "utf8",
    }).trim();
    assert.ok(beforeBranches.includes(handle.branchName));

    // Llamar removeWorktree directamente (sin pasar branchName) debe limpiar la rama rastreada
    await manager.removeWorktree(repoRoot, customWorktreeDir);

    assert.equal(fs.existsSync(customWorktreeDir), false);
    const afterBranches = execFileSync("git", ["-C", repoRoot, "branch", "--list", handle.branchName], {
      encoding: "utf8",
    }).trim();
    assert.equal(afterBranches, "", "temporary branch must be deleted on removeWorktree");

    // Intentar pasar explícitamente 'main' o 'master' JAMÁS debe borrarlas
    await manager.removeWorktree(repoRoot, path.join(tempDir, "nonexistent-1"), "main");
    await manager.removeWorktree(repoRoot, path.join(tempDir, "nonexistent-2"), "master");

    const remainingMain = execFileSync("git", ["-C", repoRoot, "branch", "--list", "main"], {
      encoding: "utf8",
    }).trim();
    const remainingMaster = execFileSync("git", ["-C", repoRoot, "branch", "--list", "master"], {
      encoding: "utf8",
    }).trim();
    assert.ok(remainingMain.includes("main"), "main branch must never be deleted");
    assert.ok(remainingMaster.includes("master"), "master branch must never be deleted");
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test("S8: assertValidGitRef accepts safe refs and rejects option injection and illegal ref syntax", () => {
  for (const valid of ["master", "main", "HEAD", "feat/fix-1", "release/v1.2.3", "fix/ola1b_sec"]) {
    assert.equal(assertValidGitRef(valid), valid);
  }

  const invalidRefs = [
    "",
    "-f",
    "--upload-pack=sh -c id",
    "--orphan",
    "-b",
    "+master",
    "+HEAD",
    "+feat/force",
    "main..HEAD",
    "feat/..evil",
    "main@{0}",
    "feat/with space",
    "feat/line\nbreak",
    "feat/nul\0byte",
    "HEAD~1",
    "HEAD^2",
    "a:b",
    "feat/a?b",
    "feat/*",
    "feat/[a]",
    "feat\\bar",
    "feat/foo.lock",
    "feat/foo.lock/bar",
    "feat/",
    "/feat",
    "feat.",
    ".hidden",
    "feat/.hidden",
    "feat//double",
    "@",
  ];

  for (const bad of invalidRefs) {
    assert.throws(() => assertValidGitRef(bad), /inválido/i, `expected rejection for "${bad}"`);
  }
});

test("S8: DcWorktreeManager.createForTask rejects malicious baseBranch, prefixBranch and taskSlug before git runs", async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "dc-worktree-sec-"));
  const manager = new DcWorktreeManager();

  try {
    await assert.rejects(
      () =>
        manager.createForTask({
          repoRoot: tempDir,
          taskId: "task-1",
          taskSlug: "valid-slug",
          baseBranch: "--upload-pack=sh -c id",
        }),
      /baseBranch inválido/i,
    );

    await assert.rejects(
      () =>
        manager.createForTask({
          repoRoot: tempDir,
          taskId: "task-1",
          taskSlug: "valid-slug",
          baseBranch: "-f",
        }),
      /baseBranch inválido/i,
    );

    await assert.rejects(
      () =>
        manager.createForTask({
          repoRoot: tempDir,
          taskId: "task-1",
          taskSlug: "valid-slug",
          baseBranch: "+master",
        }),
      /baseBranch inválido/i,
    );

    await assert.rejects(
      () =>
        manager.createForTask({
          repoRoot: tempDir,
          taskId: "task-1",
          taskSlug: "valid-slug",
          prefixBranch: "+feat/",
        }),
      /branchName inválido/i,
    );

    await assert.rejects(
      () =>
        manager.createForTask({
          repoRoot: tempDir,
          taskId: "task-1",
          taskSlug: "valid-slug",
          prefixBranch: "--upload-pack=evil/",
        }),
      /branchName inválido/i,
    );

    await assert.rejects(
      () =>
        manager.createForTask({
          repoRoot: tempDir,
          taskId: "task-1",
          taskSlug: "--upload-pack=evil",
        }),
      /taskSlug inválido/i,
    );

    await assert.rejects(
      () =>
        manager.createForTask({
          repoRoot: tempDir,
          taskId: "task-1",
          taskSlug: "-f",
        }),
      /taskSlug inválido/i,
    );
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});
