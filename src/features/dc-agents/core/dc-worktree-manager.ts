import { execFile } from "node:child_process";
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
}

export const dcWorktreeManager = new DcWorktreeManager();
