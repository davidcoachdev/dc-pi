import * as fs from "node:fs";
import * as path from "node:path";
import { DcWorktreeManager, type WorktreeHandle } from "../core/dc-worktree-manager.ts";
import { dcConflictGuard } from "./dc-conflict-guard.ts";
import { resolveIssueBaseBranch, type RepoIdentity } from "./dc-repo-resolver.ts";
import { CollaboratorsDatabase, getCollaboratorsDatabase } from "./dc-collaborators-db.ts";
import { dcWorkerRunner } from "./dc-worker-runner.ts";
import { dcIssueNotifier } from "./dc-issue-notifier.ts";
import { DcApprovalCoordinator, dcApprovalCoordinator } from "../../dc-approval/core/dc-approval-coordinator.ts";

export type IssueAuthorizationDecision =
  | "allowed-once"
  | "allowed-permanent"
  | "denied"
  | "rejected"
  | "cancelled"
  | boolean;

export type IssueAuthorizationCallback = (
  author: string,
  issueNumber: number,
  title: string,
  requestId: string,
) => Promise<IssueAuthorizationDecision>;

export interface DcIssueDispatcherOptions {
  approvalCoordinator?: DcApprovalCoordinator;
  collaboratorsDb?: CollaboratorsDatabase;
}

export function buildIssueGrantScope(repoNwo: string, issueNumber: number, author: string): string {
  const cleanAuthor = author.replace(/^@/, "").toLowerCase().trim();
  return `issue:${repoNwo.toLowerCase()}#${issueNumber}:${cleanAuthor}`;
}

export interface GitHubIssuePayload {
  action: string;
  issue: {
    number: number;
    title: string;
    body?: string;
    state?: string;
    user: {
      login: string;
    };
    html_url: string;
    labels?: Array<{ name: string }>;
  };
  repository: {
    name: string;
    full_name: string;
    owner: {
      login: string;
    };
    html_url: string;
  };
  sender?: {
    login: string;
  };
}

export interface DispatchedIssueTask {
  issueNumber: number;
  issueTitle: string;
  issueUrl: string;
  taskSlug: string;
  repoRoot?: string;
  worktreePath: string;
  branchName: string;
  baseBranch?: string;
  dispatchedAt: number;
  handle: WorktreeHandle;
}

/**
 * Despachador de Issues a Worktrees aislados para DC Studio.
 * Recibe el evento del Issue, crea el worktree temporal aislado,
 * asienta la especificación inicial del requerimiento y registra el lock.
 */
export class DcIssueDispatcher {
  private worktreeManager = new DcWorktreeManager();
  // Key compuesto repoNwo:issueNumber -> DispatchedIssueTask
  private activeDispatches = new Map<string, DispatchedIssueTask>();
  private pendingDispatches = new Set<string>();
  private approvalCoordinator: DcApprovalCoordinator;
  private collaboratorsDb?: CollaboratorsDatabase;

  constructor(options?: DcIssueDispatcherOptions) {
    this.approvalCoordinator = options?.approvalCoordinator ?? dcApprovalCoordinator;
    this.collaboratorsDb = options?.collaboratorsDb;
  }

  public clear(): void {
    this.activeDispatches.clear();
  }

  public async dispatchIssue(
    payload: GitHubIssuePayload,
    repoIdentity: RepoIdentity,
    onProgress?: (message: string) => void,
    onPendingAuthorization?: IssueAuthorizationCallback,
  ): Promise<DispatchedIssueTask | null> {
    const issue = payload.issue;
    if (!issue || payload.action !== "opened") {
      return null;
    }

    const issueNumber = issue.number;
    const dispatchKey = `${repoIdentity.fullNwo.toLowerCase()}:${issueNumber}`;
    if (this.pendingDispatches.has(dispatchKey) || this.activeDispatches.has(dispatchKey)) {
      onProgress?.(`Issue #${issueNumber} already claimed; inspect its existing roadmap for execution/failure state.`);
      return null;
    }
    this.pendingDispatches.add(dispatchKey);
    let approvalRequestId: string | undefined;
    try {
      const authorLogin = (issue.user?.login || "anónimo").replace(/^@/, "").toLowerCase().trim();
      const collabDb = this.collaboratorsDb ?? getCollaboratorsDatabase();

      // Notificación 1: Issue Recibido (solo si no es un test sintético con autor fixture)
      void dcIssueNotifier.notifyIssue(
        { repoRoot: repoIdentity.repoRoot, repoNwo: repoIdentity.fullNwo, issueNumber },
        `🤖 **DC Super-Agent 86**: Issue recibido. Verificando identidad de @${authorLogin} y permisos de ejecución autónoma...`,
      );

      // ── Doble Validación Soberana de Seguridad ──
      const record = collabDb.getCollaborator(authorLogin);
      let isAllowed = record?.status === "ALLOW";

      if (!record) {
        // Usuario no registrado en la base de datos local
        collabDb.setCollaborator(authorLogin, "PENDING", "EXTERNAL", `Detectado en Issue #${issueNumber}`);
        collabDb.log({
          level: "SECURITY",
          category: "SECURITY",
          actor: authorLogin,
          message: `Nuevo colaborador @${authorLogin} detectado en Issue #${issueNumber} -> Estado PENDING`,
        });
      }

      if ((!record || record.status === "PENDING") && onPendingAuthorization) {
        if (!record) {
          onProgress?.(`Solicitando autorización interactiva para @${authorLogin}...`);
        }
        void dcIssueNotifier.notifyIssue(
          { repoRoot: repoIdentity.repoRoot, repoNwo: repoIdentity.fullNwo, issueNumber },
          `🤖 **DC Super-Agent 86**: ⏳ Autorización pendiente. El autor @${authorLogin} requiere aprobación interactiva en el Centro de Control de DC Studio.`,
        );

        const grantScope = buildIssueGrantScope(repoIdentity.fullNwo, issueNumber, authorLogin);
        const approvalRequest = this.approvalCoordinator.createRequest(
          "GitHub Issue Webhook",
          `Autorizar a @${authorLogin} para despacho autónomo en Issue #${issueNumber}`,
          `Usuario en estado PENDING abrió el Issue #${issueNumber}.`,
          grantScope,
        );
        approvalRequestId = approvalRequest.id;

        const decision = await onPendingAuthorization(authorLogin, issueNumber, issue.title, approvalRequest.id);

        if (decision === "allowed-permanent") {
          this.approvalCoordinator.revokeGrant(approvalRequest.id);
          collabDb.setCollaborator(
            authorLogin,
            "ALLOW",
            record ? record.role : "CONTRIBUTOR",
            "Aprobado permanentemente por el usuario",
          );
          isAllowed = true;
        } else if (decision === "allowed-once" || decision === true) {
          // Concesión unitaria: NO persistir ALLOW permanente en SQLite; consumir grant una sola vez.
          if (!this.approvalCoordinator.hasGrant(approvalRequest.id, grantScope)) {
            this.approvalCoordinator.grantOnce(approvalRequest.id, { scope: grantScope });
          }
          isAllowed = this.approvalCoordinator.consumeGrant(approvalRequest.id, grantScope);
          if (isAllowed) {
            collabDb.log({
              level: "SECURITY",
              category: "SECURITY",
              actor: authorLogin,
              message: `Concesión unitaria (allowed-once) consumida para @${authorLogin} en Issue #${issueNumber} sin escalar a ALLOW permanente`,
            });
          }
        } else {
          // "denied" | "rejected" | "cancelled" | false -> fail-closed sin persistir ALLOW ni fugar grants
          this.approvalCoordinator.revokeGrant(approvalRequest.id);
          isAllowed = false;
        }
      }

      if (!isAllowed) {
        collabDb.log({
          level: "WARN",
          category: "SECURITY",
          actor: authorLogin,
          message: `Despacho autónomo rechazado para @${authorLogin} en Issue #${issueNumber} (Estado: ${record?.status || "PENDING"})`,
        });
        void dcIssueNotifier.notifyIssue(
          { repoRoot: repoIdentity.repoRoot, repoNwo: repoIdentity.fullNwo, issueNumber },
          `🤖 **DC Super-Agent 86**: ⛔ Ejecución no autorizada para @${authorLogin} (Estado: ${record?.status || "PENDING"}). El issue no procederá a resolución autónoma.`,
          "SECURITY",
        );
        onProgress?.(`⚠️ Despacho autónomo bloqueado: @${authorLogin} no tiene permiso de ejecución (Estado: ${record?.status || "PENDING"}).`);
        return null;
      }

      // Notificación 2: Autorizado y aceptado
      void dcIssueNotifier.notifyIssue(
        { repoRoot: repoIdentity.repoRoot, repoNwo: repoIdentity.fullNwo, issueNumber },
        `🤖 **DC Super-Agent 86**: ✅ Autorizado. Autor @${authorLogin} validado. Procediendo a crear rama Git y worktree aislado...`,
      );

      const issueTitle = issue.title ? issue.title.trim() : `issue-${issueNumber}`;
      const taskSlug = `issue-${issueNumber}`;

      collabDb.log({
        level: "INFO",
        category: "DISPATCH",
        actor: authorLogin,
        message: `Iniciando despacho autónomo para Issue #${issueNumber} (${issueTitle})`,
      });

      onProgress?.(`Creando worktree aislado para Issue #${issueNumber}...`);

      // 1. Crear el Worktree de Git aislado a partir de la rama base del issue
      const baseBranch = resolveIssueBaseBranch(repoIdentity.repoRoot);
      const handle = await this.worktreeManager.createForTask({
        repoRoot: repoIdentity.repoRoot,
        taskId: `gh-issue-${issueNumber}`,
        taskSlug,
        prefixBranch: "feat/",
        useSymlinkNodeModules: true,
        baseBranch,
        reuseExisting: true,
      });

      // 1b. Publicar la rama inmediatamente en el repositorio remoto de GitHub (push inicial de tracking)
      try {
        await dcWorkerRunner.runInWorktree(handle.worktreePath, "git", [
          "push", "-u", "origin", handle.branchName,
        ], { timeoutMs: 15000 });
      } catch {
        /* best-effort en entornos desconectados o pruebas sintéticas */
      }

      // 2. Crear documento de especificación dentro del worktree (ODD/DeepSeek Ticket)
      const author = issue.user?.login ? `@${issue.user.login}` : "anónimo";
      const bodyText = typeof issue.body === "string" ? issue.body : "(Sin descripción proporcionada)";

      // 3. Registrar conflicto preventivo para este issue
      const reservation = dcConflictGuard.reserveFiles(
        [`odd/tasks/${taskSlug}.md`],
        `issue-${issueNumber}`,
        issueTitle,
      );
      if (!reservation.ok) throw new Error(`Issue #${issueNumber} spec reservation conflict`);

      const dispatched: DispatchedIssueTask = {
        issueNumber,
        issueTitle,
        issueUrl: issue.html_url || "",
        taskSlug,
        repoRoot: handle.repoRoot || repoIdentity.repoRoot,
        worktreePath: handle.worktreePath,
        branchName: handle.branchName,
        baseBranch,
        dispatchedAt: Date.now(),
        handle,
      };

      // 4. Inicializar tareas y roadmap ODD estructurado en el worktree preservando autor y requerimiento verbatim
      if (!fs.existsSync(path.join(handle.worktreePath, "odd", "tasks", `${taskSlug}.md`))) {
        dcWorkerRunner.initializeOddSpec(dispatched, author, bodyText);
      }

      // Notificación 3: Rama creada, publicada en remoto y entorno aislado montado
      void dcIssueNotifier.notifyIssue(
        { repoRoot: handle.worktreePath, repoNwo: repoIdentity.fullNwo, issueNumber },
        `🤖 **DC Super-Agent 86**: 🌿 Rama creada y publicada en GitHub: \`${handle.branchName}\`. Worktree aislado montado. Especificación inicial ODD asentada.`,
      );

      this.activeDispatches.set(dispatchKey, dispatched);
      return dispatched;
    } finally {
      if (approvalRequestId) {
        this.approvalCoordinator.revokeGrant(approvalRequestId);
      }
      this.pendingDispatches.delete(dispatchKey);
    }
  }

  public getActiveDispatches(): DispatchedIssueTask[] {
    return Array.from(this.activeDispatches.values());
  }

  public getDispatch(repoNwo: string, issueNumber: number): DispatchedIssueTask | undefined {
    return this.activeDispatches.get(`${repoNwo.toLowerCase()}:${issueNumber}`);
  }

  public async cleanupDispatch(repoNwo: string, issueNumber: number): Promise<void> {
    const key = `${repoNwo.toLowerCase()}:${issueNumber}`;
    const task = this.activeDispatches.get(key);
    if (task) {
      dcConflictGuard.releaseTask(`issue-${issueNumber}`);
      await task.handle.dispose();
      this.activeDispatches.delete(key);
      try {
        // Eliminar rama efímera creada para la tarea contra la raíz del repo objetivo (no process.cwd())
        const targetRepoRoot = task.repoRoot || task.handle.repoRoot;
        const normalizedBranch = task.branchName.trim();
        const lowerBranch = normalizedBranch.toLowerCase();
        if (
          targetRepoRoot &&
          normalizedBranch &&
          lowerBranch !== "main" &&
          lowerBranch !== "master" &&
          normalizedBranch !== "HEAD"
        ) {
          const { execFile } = await import("node:child_process");
          const { promisify } = await import("node:util");
          const execAsync = promisify(execFile);
          await execAsync("git", ["-C", targetRepoRoot, "branch", "-D", "--", normalizedBranch]);
        }
      } catch {
        /* best-effort */
      }
    }
  }
}

export const dcIssueDispatcher = new DcIssueDispatcher();
