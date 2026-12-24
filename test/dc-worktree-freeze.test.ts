import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { execFileSync } from "node:child_process";
import { DcWorktreeManager } from "../src/features/dc-agents/core/dc-worktree-manager.ts";

test("dc-worktree-freeze: freezeStagedFiles and verifyStagedDrift protect against tail edits", async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "dc-freeze-test-"));
  const repoRoot = path.join(tempDir, "test-repo");
  fs.mkdirSync(repoRoot, { recursive: true });

  execFileSync("git", ["init", "-b", "master", repoRoot], { stdio: "ignore" });
  execFileSync("git", ["-C", repoRoot, "config", "user.name", "FreezeTester"], { stdio: "ignore" });
  execFileSync("git", ["-C", repoRoot, "config", "user.email", "freeze@test.local"], { stdio: "ignore" });

  fs.writeFileSync(path.join(repoRoot, "base.txt"), "base content\n", "utf8");
  execFileSync("git", ["-C", repoRoot, "add", "base.txt"], { stdio: "ignore" });
  execFileSync("git", ["-C", repoRoot, "commit", "-m", "initial commit"], { stdio: "ignore" });

  const manager = new DcWorktreeManager();
  const worktree = await manager.createForTask({
    repoRoot,
    taskId: "task-freeze-1",
    taskSlug: "freeze-audit",
  });

  try {
    // 1. Worker simula modificación de un archivo y creación de otro
    fs.writeFileSync(path.join(worktree.worktreePath, "base.txt"), "modified content by worker\n", "utf8");
    fs.writeFileSync(path.join(worktree.worktreePath, "new-file.txt"), "brand new feature\n", "utf8");

    // 2. Congelar estado con SHA-256 (Pre-Validation Freeze)
    const manifest = await manager.freezeStagedFiles(worktree.worktreePath);
    assert.equal(manifest.version, 1);
    assert.ok(manifest.files["base.txt"]);
    assert.ok(manifest.files["new-file.txt"]);
    assert.equal(typeof manifest.files["base.txt"]!.sha256, "string");
    assert.equal(manifest.files["base.txt"]!.sha256.length, 64);

    // 3. Verificación sin modificaciones -> Cero deriva
    const driftClean = await manager.verifyStagedDrift(worktree.worktreePath, manifest);
    assert.equal(driftClean.hasDrift, false);
    assert.equal(driftClean.mismatches.length, 0);
    assert.equal(driftClean.verifiedFilesCount, 2);

    // assertNoTailEdits no debe arrojar error
    await manager.assertNoTailEdits(worktree.worktreePath, manifest);

    // 4. Simulación de un 'tail edit' que altera el contenido manteniendo el mismo tamaño (sha256_mismatch)
    fs.writeFileSync(path.join(worktree.worktreePath, "base.txt"), "Xodified content by worker\n", "utf8");

    const driftDetected = await manager.verifyStagedDrift(worktree.worktreePath, manifest);
    assert.equal(driftDetected.hasDrift, true);
    assert.equal(driftDetected.mismatches.length, 1);
    assert.equal(driftDetected.mismatches[0]!.file, "base.txt");
    assert.equal(driftDetected.mismatches[0]!.reason, "sha256_mismatch");

    // assertNoTailEdits debe abortar lanzando una excepción
    await assert.rejects(
      async () => manager.assertNoTailEdits(worktree.worktreePath, manifest),
      /Violación de Zero Unvalidated Tail Edits/
    );

    // 4b. Simulación de 'tail edit' que altera tamaño (size_mismatch)
    fs.appendFileSync(path.join(worktree.worktreePath, "base.txt"), "// extra line\n", "utf8");
    const driftSize = await manager.verifyStagedDrift(worktree.worktreePath, manifest);
    assert.equal(driftSize.hasDrift, true);
    assert.equal(driftSize.mismatches[0]!.reason, "size_mismatch");

    // 5. Simulación de un archivo nuevo añadido a escondidas (tail addition)
    // Restaurar base.txt para aislar la adición
    fs.writeFileSync(path.join(worktree.worktreePath, "base.txt"), "modified content by worker\n", "utf8");
    fs.writeFileSync(path.join(worktree.worktreePath, "untracked-sneaky.txt"), "sneaky file\n", "utf8");

    const driftAddition = await manager.verifyStagedDrift(worktree.worktreePath, manifest);
    assert.equal(driftAddition.hasDrift, true);
    assert.ok(driftAddition.mismatches.some((m) => m.file === "untracked-sneaky.txt" && m.reason === "untracked_tail_addition"));
    fs.unlinkSync(path.join(worktree.worktreePath, "untracked-sneaky.txt"));

    // 6. Subdirectorios nuevos (-uall expansión)
    fs.mkdirSync(path.join(worktree.worktreePath, "nested-dir"), { recursive: true });
    fs.writeFileSync(path.join(worktree.worktreePath, "nested-dir", "deep.ts"), "export const x = 1;\n");
    const manifestWithDir = await manager.freezeStagedFiles(worktree.worktreePath);
    assert.ok(manifestWithDir.files["nested-dir/deep.ts"], "nested file must be frozen individually rather than dir/");

    // 7. Borrado de archivos (deletions no rompen el freeze)
    fs.unlinkSync(path.join(worktree.worktreePath, "base.txt"));
    const manifestWithDelete = await manager.freezeStagedFiles(worktree.worktreePath);
    assert.equal(manifestWithDelete.files["base.txt"]?.sha256, "DELETED");
    const verifyDelete = await manager.verifyStagedDrift(worktree.worktreePath, manifestWithDelete);
    assert.equal(verifyDelete.hasDrift, false);

    // 8. Path Traversal Guard
    await assert.rejects(
      async () => manager.freezeStagedFiles(worktree.worktreePath, ["../evil.txt"]),
      /Ruta fuera del límite del worktree/
    );

    // 9. Non-ASCII filename y archivos legítimos con prefijo de punto (ej. año.ts, ..foo.txt)
    fs.writeFileSync(path.join(worktree.worktreePath, "año-nuevo.ts"), "const feliz = true;\n", "utf8");
    fs.writeFileSync(path.join(worktree.worktreePath, "..legit.txt"), "dot dot name\n", "utf8");
    const manifestUnicode = await manager.freezeStagedFiles(worktree.worktreePath);
    assert.ok(manifestUnicode.files["año-nuevo.ts"], "UTF-8 filename must be detected and hashed without octal escape mangling");
    assert.ok(manifestUnicode.files["..legit.txt"], "Legitimate filename starting with '..' inside worktree must not be rejected");
    const verifyUnicode = await manager.verifyStagedDrift(worktree.worktreePath, manifestUnicode);
    assert.equal(verifyUnicode.hasDrift, false);

    // 10. Enlaces simbólicos (symlinks normales y rotos / dangling)
    fs.symlinkSync("non-existent-target.txt", path.join(worktree.worktreePath, "dangling-link.txt"));
    fs.symlinkSync("año-nuevo.ts", path.join(worktree.worktreePath, "valid-link.txt"));
    const manifestSymlinks = await manager.freezeStagedFiles(worktree.worktreePath);
    assert.equal(manifestSymlinks.files["dangling-link.txt"]?.sha256, "SYMLINK:non-existent-target.txt");
    assert.equal(manifestSymlinks.files["valid-link.txt"]?.sha256, "SYMLINK:año-nuevo.ts");
    const verifySymlinks = await manager.verifyStagedDrift(worktree.worktreePath, manifestSymlinks);
    assert.equal(verifySymlinks.hasDrift, false);
  } finally {
    await worktree.dispose();
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  }
});
