import { execFile } from "node:child_process";
import * as crypto from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import { promisify } from "node:util";
import { getDcAgentsPaths } from "../../../core/dc-paths.ts";

const execFileAsync = promisify(execFile);

export interface WorktreeHandle {
  taskId: string;
  taskSlug: string;
  repoRoot: string;
  worktreePath: string;
  branchName: string;
  isCleanedUp: boolean;
  dispose: () => Promise<void>;
}

export interface WorktreeFreezeManifest {
  version: 1;
  frozenUtc: string;
  worktreePath: string;
  files: Record<string, { sha256: string; bytes: number }>;
}

export interface WorktreeDriftResult {
  hasDrift: boolean;
  mismatches: Array<{ file: string; reason: string; expectedSha?: string; actualSha?: string }>;
  verifiedFilesCount: number;
}

export interface CreateWorktreeOptions {
  repoRoot: string;
  taskId: string;
  taskSlug: string;
  baseBranch?: string;
  prefixBranch?: string;
  useSymlinkNodeModules?: boolean;
  customWorktreeDir?: string;
  reuseExisting?: boolean;
}

const GIT_REF_FORBIDDEN_RE = /[\u0000-\u001f\u007f\s~^:?*[\\]|@\{|\.\.|\/\//;
const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f]/;

/**
 * Valida estrictamente un nombre de rama o ref de Git para evitar inyección de opciones
 * (prefijo `-`), operadores force-refspec (prefijo `+`) y secuencias inválidas según `git-check-ref-format`.
 */
export function assertValidGitRef(ref: string, label = "git ref"): string {
  if (typeof ref !== "string" || ref.length === 0) {
    throw new Error(`${label} inválido: vacío.`);
  }
  if (ref.startsWith("-") || ref.startsWith("+")) {
    throw new Error(`${label} inválido (posible inyección de opción o refspec): "${ref}"`);
  }
  if (
    ref === "@" ||
    ref.startsWith("/") ||
    ref.startsWith(".") ||
    ref.endsWith("/") ||
    ref.endsWith(".") ||
    ref.endsWith(".lock") ||
    GIT_REF_FORBIDDEN_RE.test(ref)
  ) {
    throw new Error(`${label} inválido: "${ref}"`);
  }
  for (const segment of ref.split("/")) {
    if (
      segment.length === 0 ||
      segment.startsWith(".") ||
      segment.endsWith(".") ||
      segment.endsWith(".lock")
    ) {
      throw new Error(`${label} inválido: "${ref}"`);
    }
  }
  return ref;
}

/**
 * Sanitiza un string para que sea seguro como nombre de rama y directorio de Git.
 */
export function sanitizeBranchSlug(slug: string): string {
  const sanitized = slug
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return sanitized || "task";
}

/**
 * Gestor del ciclo de vida de Git Worktrees aislados para subagentes en DC Studio.
 * Permite ejecutar tareas en paralelo sin tocar el directorio de trabajo activo ni las ramas del usuario.
 */
export class DcWorktreeManager {
  private activeWorktrees = new Map<string, WorktreeHandle>();

  /**
   * Ejecuta un comando git de forma segura mediante execFile (evitando inyecciones de shell).
   */
  private async runGit(repoRoot: string, args: string[]): Promise<string> {
    const { stdout } = await execFileAsync("git", ["-C", repoRoot, ...args], {
      encoding: "utf8",
      maxBuffer: 10 * 1024 * 1024,
    });
    return stdout.trim();
  }

  /**
   * Crea un worktree temporal aislado para una tarea específica.
   */
  async createForTask(options: CreateWorktreeOptions): Promise<WorktreeHandle> {
    const {
      repoRoot,
      taskId,
      taskSlug,
      baseBranch,
      prefixBranch = "feat/",
      useSymlinkNodeModules = true,
      customWorktreeDir,
    } = options;

    // 0. Validar estrictamente refs/slugs antes de invocar git
    if (baseBranch !== undefined) {
      assertValidGitRef(baseBranch, "baseBranch");
    }
    if (
      typeof taskSlug === "string" &&
      (CONTROL_CHARS_RE.test(taskSlug) || taskSlug.trim().startsWith("-"))
    ) {
      throw new Error(`taskSlug inválido (posible inyección de opción o caracteres de control): "${taskSlug}"`);
    }

    const safeSlug = sanitizeBranchSlug(taskSlug);
    const shortId = taskId.replace(/[^a-zA-Z0-9]/g, "").slice(0, 8) || "run";
    const branchName = assertValidGitRef(`${prefixBranch}${safeSlug}-${shortId}`, "branchName");

    // 1. Validar que repoRoot es un repositorio Git válido
    const canonicalRoot = await this.runGit(repoRoot, ["rev-parse", "--show-toplevel"]);
    const repoName = path.basename(canonicalRoot);

    // 2. Determinar la rama base
    let targetBaseBranch = baseBranch;
    if (!targetBaseBranch) {
      targetBaseBranch = await this.runGit(canonicalRoot, ["branch", "--show-current"]);
      if (!targetBaseBranch) {
        targetBaseBranch = "HEAD";
      }
    }
    targetBaseBranch = assertValidGitRef(targetBaseBranch, "baseBranch");

    // 3. Generar ruta de worktree
    const worktreePath =
      customWorktreeDir ||
      path.join(getDcAgentsPaths().worktreesDir, repoName, `${safeSlug}-${shortId}`);

    let retained = false;
    if (options.reuseExisting) {
      const listing = await this.runGit(canonicalRoot, ["worktree", "list", "--porcelain"]);
      const entries = listing.split(/\n\n/).map(block => ({
        directory: block.match(/^worktree (.+)$/m)?.[1],
        branch: block.match(/^branch (.+)$/m)?.[1],
        locked: /^locked(?: |$)/m.test(block),
        prunable: /^prunable(?: |$)/m.test(block),
      }));
      const occupied = entries.filter(entry => entry.directory === worktreePath || entry.branch === `refs/heads/${branchName}`);
      if (occupied.length) {
        const entry = occupied[0];
        if (occupied.length !== 1 || entry.directory !== worktreePath || entry.branch !== `refs/heads/${branchName}` || entry.locked || entry.prunable) {
          throw new Error("Worktree ownership/occupancy mismatch; retained data was not changed");
        }
        const actualRoot = await this.runGit(worktreePath, ["rev-parse", "--show-toplevel"]);
        const common = await this.runGit(worktreePath, ["rev-parse", "--path-format=absolute", "--git-common-dir"]);
        const expectedCommon = await this.runGit(canonicalRoot, ["rev-parse", "--path-format=absolute", "--git-common-dir"]);
        if (actualRoot !== worktreePath || common !== expectedCommon) {
          throw new Error("Worktree ownership mismatch; retained data was not changed");
        }
        retained = true;
      } else {
        const branchExists = await this.runGit(canonicalRoot, ["branch", "--list", "--", branchName]);
        if (fs.existsSync(worktreePath) || branchExists) {
          throw new Error("Worktree occupancy mismatch; retained data was not changed");
        }
      }
    }

    // Asegurar directorio padre
    await fs.promises.mkdir(path.dirname(worktreePath), { recursive: true });

    // 4. Crear el worktree en Git
    if (!retained) await this.runGit(canonicalRoot, [
      "worktree",
      "add",
      "-b",
      branchName,
      "--",
      worktreePath,
      targetBaseBranch,
    ]);

    // 5. Vincular node_modules mediante symlink para velocidad instantánea
    if (useSymlinkNodeModules && !retained) {
      const parentNodeModules = path.join(canonicalRoot, "node_modules");
      const targetNodeModules = path.join(worktreePath, "node_modules");

      try {
        const stat = await fs.promises.stat(parentNodeModules).catch(() => null);
        if (stat && stat.isDirectory()) {
          // Usamos junction en Windows o dir en POSIX
          await fs.promises.symlink(parentNodeModules, targetNodeModules, "junction");
        }
      } catch {
        /* best-effort: si falla el symlink, no bloquea el worktree */
      }
    }

    // 6. Construir el handle con método de limpieza
    const handle: WorktreeHandle = {
      taskId,
      taskSlug: safeSlug,
      repoRoot: canonicalRoot,
      worktreePath,
      branchName,
      isCleanedUp: false,
      dispose: async () => {
        if (handle.isCleanedUp) return;
        await this.removeWorktree(canonicalRoot, worktreePath, branchName);
        handle.isCleanedUp = true;
        this.activeWorktrees.delete(worktreePath);
      },
    };

    this.activeWorktrees.set(worktreePath, handle);
    return handle;
  }

  /**
   * Elimina un worktree, poda referencias huérfanas y borra la rama temporal de la tarea
   * (best-effort; jamás elimina `main`, `master` ni `HEAD`).
   */
  async removeWorktree(repoRoot: string, worktreePath: string, branchName?: string): Promise<void> {
    const trackedHandle = this.activeWorktrees.get(worktreePath);
    let targetBranch = branchName ?? trackedHandle?.branchName;

    if (!targetBranch) {
      try {
        const detected = await this.runGit(worktreePath, ["branch", "--show-current"]);
        if (detected && /^feat\/.+-[a-zA-Z0-9]+$/.test(detected)) {
          targetBranch = detected;
        }
      } catch {
        /* best-effort */
      }
    }

    // 1. Si existe un symlink de node_modules, borrarlo primero para evitar que git lo traverse
    const symlinkPath = path.join(worktreePath, "node_modules");
    try {
      const lstat = await fs.promises.lstat(symlinkPath).catch(() => null);
      if (lstat && (lstat.isSymbolicLink() || lstat.isDirectory())) {
        await fs.promises.unlink(symlinkPath).catch(() => {});
      }
    } catch {
      /* ignore */
    }

    // 2. Remover worktree con Git
    try {
      await this.runGit(repoRoot, ["worktree", "remove", "--force", "--", worktreePath]);
    } catch {
      // Fallback si la carpeta fue borrada manualmente
      await fs.promises.rm(worktreePath, { recursive: true, force: true }).catch(() => {});
    }

    // 3. Podar referencias huérfanas
    await this.pruneOrphans(repoRoot);

    // 4. Eliminar rama temporal creada para la tarea (best-effort; jamás tocar main/master/HEAD)
    if (targetBranch) {
      const normalized = targetBranch.trim();
      const lower = normalized.toLowerCase();
      if (normalized && lower !== "main" && lower !== "master" && normalized !== "HEAD") {
        try {
          const safeBranch = assertValidGitRef(normalized, "branchName");
          await this.runGit(repoRoot, ["branch", "-D", "--", safeBranch]);
        } catch {
          /* best-effort: ignorar si ya fue borrada, mergeada o está en checkout en otro worktree */
        }
      }
    }

    if (trackedHandle) {
      trackedHandle.isCleanedUp = true;
      this.activeWorktrees.delete(worktreePath);
    }
  }

  /**
   * Poda worktrees huérfanos registrados en el repositorio.
   */
  async pruneOrphans(repoRoot: string): Promise<void> {
    try {
      await this.runGit(repoRoot, ["worktree", "prune"]);
    } catch {
      /* best-effort */
    }
  }

  /**
   * Limpia todos los worktrees activos administrados por esta instancia.
   */
  async disposeAll(): Promise<void> {
    for (const handle of this.activeWorktrees.values()) {
      await handle.dispose().catch(() => {});
    }
    this.activeWorktrees.clear();
  }

  /**
   * Obtiene la lista de archivos modificados o nuevos en un worktree mediante `git status --porcelain -uall`.
   */
  async getModifiedFiles(worktreePath: string): Promise<string[]> {
    // -c core.quotePath=false preserva caracteres UTF-8 literales sin escapar (ej. año.ts)
    // -uall garantiza que subdirectorios nuevos se expandan a sus archivos individuales en vez de dir/
    const statusOutput = await this.runGit(worktreePath, [
      "-c",
      "core.quotePath=false",
      "status",
      "--porcelain",
      "-uall",
    ]);
    if (!statusOutput) return [];

    const files: string[] = [];
    const lines = statusOutput.split("\n");
    for (const line of lines) {
      if (!line.trim()) continue;
      // Status format: XY PATH (or XY PATH1 -> PATH2); soporta cuando runGit recorta espacios líderes
      const match = line.match(/^[A-Z? ]{1,2}\s+(.+)$/);
      const rawPath = match ? match[1]!.trim() : line.trim();
      const actualPath = rawPath.includes(" -> ") ? rawPath.split(" -> ")[1]! : rawPath;
      if (
        actualPath &&
        actualPath !== "node_modules" &&
        !actualPath.startsWith("node_modules/") &&
        !actualPath.startsWith("node_modules\\")
      ) {
        files.push(actualPath.replace(/^["']|["']$/g, ""));
      }
    }
    return files.sort();
  }

  /**
   * Congela el estado criptográfico (SHA-256) de los archivos tocados en un worktree
   * para prevenir 'tail edits' (ediciones de cola) no autorizadas tras la validación.
   */
  async freezeStagedFiles(
    worktreePath: string,
    relativePaths?: string[]
  ): Promise<WorktreeFreezeManifest> {
    const targets = relativePaths && relativePaths.length > 0
      ? relativePaths
      : await this.getModifiedFiles(worktreePath);

    const fileMap: Record<string, { sha256: string; bytes: number }> = {};
    const resolvedWorktree = path.resolve(worktreePath);

    for (const relPath of targets) {
      const fullPath = path.resolve(worktreePath, relPath);
      // Seguridad: prevenir path traversal fuera del worktree usando path.relative
      const relToRoot = path.relative(resolvedWorktree, fullPath);
      if (
        relToRoot === ".." ||
        relToRoot.startsWith(".." + path.sep) ||
        relToRoot.startsWith("../") ||
        path.isAbsolute(relToRoot)
      ) {
        throw new Error(`Ruta fuera del límite del worktree: ${relPath}`);
      }

      // Obtener lstat sin seguir symlinks; si no existe en disco (ENOENT), registrar como DELETED
      let lstat: fs.Stats | null = null;
      try {
        lstat = await fs.promises.lstat(fullPath);
      } catch (err: any) {
        if (err?.code === "ENOENT") {
          fileMap[relPath] = { sha256: "DELETED", bytes: 0 };
          continue;
        }
        throw err;
      }

      // Blindaje de enlaces simbólicos (incluso enlaces rotos / dangling links): registrar target sin seguirlo
      if (lstat.isSymbolicLink()) {
        const linkTarget = await fs.promises.readlink(fullPath);
        fileMap[relPath] = { sha256: `SYMLINK:${linkTarget}`, bytes: 0 };
        continue;
      }

      if (!lstat.isFile()) continue;

      const fileBuffer = await fs.promises.readFile(fullPath);
      const sha256 = crypto.createHash("sha256").update(fileBuffer).digest("hex");
      fileMap[relPath] = { sha256, bytes: lstat.size };
    }

    return {
      version: 1,
      frozenUtc: new Date().toISOString(),
      worktreePath,
      files: fileMap,
    };
  }

  /**
   * Verifica que los archivos en el worktree coincidan exactamente con el manifiesto congelado.
   * Detecta tanto modificaciones/borrados de archivos congelados como adición de archivos no auditados.
   */
  async verifyStagedDrift(
    worktreePath: string,
    manifest: WorktreeFreezeManifest
  ): Promise<WorktreeDriftResult> {
    const mismatches: Array<{ file: string; reason: string; expectedSha?: string; actualSha?: string }> = [];
    let verifiedCount = 0;

    // 1. Verificar cada archivo en el manifiesto
    for (const [relPath, meta] of Object.entries(manifest.files)) {
      const fullPath = path.resolve(worktreePath, relPath);
      let lstat: fs.Stats | null = null;
      try {
        lstat = await fs.promises.lstat(fullPath);
      } catch (err: any) {
        if (err?.code !== "ENOENT") throw err;
      }

      // Si estaba congelado como DELETED
      if (meta.sha256 === "DELETED") {
        if (lstat !== null) {
          mismatches.push({ file: relPath, reason: "reappeared_after_deletion" });
        } else {
          verifiedCount++;
        }
        continue;
      }

      if (lstat === null) {
        mismatches.push({ file: relPath, reason: "missing" });
        continue;
      }

      // Verificación de symlinks (incluso dangling)
      if (meta.sha256.startsWith("SYMLINK:")) {
        if (!lstat.isSymbolicLink()) {
          mismatches.push({ file: relPath, reason: "symlink_replaced_by_file" });
          continue;
        }
        const linkTarget = await fs.promises.readlink(fullPath);
        if (`SYMLINK:${linkTarget}` !== meta.sha256) {
          mismatches.push({ file: relPath, reason: "symlink_target_mismatch" });
          continue;
        }
        verifiedCount++;
        continue;
      }

      if (lstat.size !== meta.bytes) {
        mismatches.push({
          file: relPath,
          reason: "size_mismatch",
          expectedSha: meta.sha256,
        });
        continue;
      }

      const fileBuffer = await fs.promises.readFile(fullPath);
      const currentSha = crypto.createHash("sha256").update(fileBuffer).digest("hex");

      if (currentSha !== meta.sha256) {
        mismatches.push({
          file: relPath,
          reason: "sha256_mismatch",
          expectedSha: meta.sha256,
          actualSha: currentSha,
        });
      } else {
        verifiedCount++;
      }
    }

    // 2. Detectar archivos nuevos no incluidos en el manifiesto (tail additions)
    const currentFiles = await this.getModifiedFiles(worktreePath);
    for (const curFile of currentFiles) {
      if (!(curFile in manifest.files)) {
        mismatches.push({ file: curFile, reason: "untracked_tail_addition" });
      }
    }

    return {
      hasDrift: mismatches.length > 0,
      mismatches,
      verifiedFilesCount: verifiedCount,
    };
  }

  /**
   * Lanza un error estricto de violación si se detecta cualquier deriva o 'tail edit'.
   */
  async assertNoTailEdits(worktreePath: string, manifest: WorktreeFreezeManifest): Promise<void> {
    const result = await this.verifyStagedDrift(worktreePath, manifest);
    if (result.hasDrift) {
      const summary = result.mismatches.map((m) => `${m.file} (${m.reason})`).join(", ");
      throw new Error(`Violación de Zero Unvalidated Tail Edits: se detectó deriva en el worktree [${summary}].`);
    }
  }
}

export const dcWorktreeManager = new DcWorktreeManager();
