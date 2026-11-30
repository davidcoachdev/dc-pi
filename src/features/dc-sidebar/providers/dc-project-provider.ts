import { execFileSync } from "node:child_process";
import * as os from "node:os";
import { getGitChanges } from "../../../integrations/dc-git/dc-git.ts";

export interface ProjectInfo {
  cwd: string;
  displayCwd: string;
  branch: string;
  changesCount: number;
  changesText: string;
}

export const PROJECT_INFO_CACHE_TTL_MS = 2500;
const MAX_PROJECT_INFO_CACHE_ENTRIES = 32;

interface CachedProjectInfoEntry {
  info: ProjectInfo;
  cachedAt: number;
}

const projectInfoCache = new Map<string, CachedProjectInfoEntry>();

export function clearProjectInfoCache(cwd?: string): void {
  if (cwd) {
    projectInfoCache.delete(cwd);
  } else {
    projectInfoCache.clear();
  }
}

/**
 * Obtiene la información real del proyecto actual:
 * - Path con sustitución de ~ para el home.
 * - Rama git real vía git rev-parse --abbrev-ref HEAD.
 * - Conteo de archivos modificados/untracked vía git status.
 */
export function getProjectInfo(cwd?: string, force = false): ProjectInfo {
  const actualCwd = cwd || process.cwd();
  const now = Date.now();
  const cached = projectInfoCache.get(actualCwd);
  if (!force && cached && now - cached.cachedAt < PROJECT_INFO_CACHE_TTL_MS) {
    return cached.info;
  }

  const home = os.homedir();
  const displayCwd = actualCwd.startsWith(home)
    ? "~" + actualCwd.slice(home.length)
    : actualCwd;

  let branch = "master";
  try {
    const out = execFileSync("git", ["rev-parse", "--abbrev-ref", "HEAD"], {
      cwd: actualCwd,
      encoding: "utf8",
      timeout: 2000,
      stdio: ["ignore", "pipe", "pipe"],
    });
    branch = out.trim() || "master";
  } catch {
    branch = "master";
  }

  const changes = getGitChanges(actualCwd);
  const changesCount = changes.length;
  const changesText = changesCount === 0
    ? "sin cambios"
    : `${changesCount} ${changesCount === 1 ? "file" : "files"}`;

  const info: ProjectInfo = {
    cwd: actualCwd,
    displayCwd,
    branch,
    changesCount,
    changesText,
  };

  if (!projectInfoCache.has(actualCwd) && projectInfoCache.size >= MAX_PROJECT_INFO_CACHE_ENTRIES) {
    const oldestKey = projectInfoCache.keys().next().value;
    if (oldestKey !== undefined) {
      projectInfoCache.delete(oldestKey);
    }
  }
  projectInfoCache.set(actualCwd, { info, cachedAt: now });

  return info;
}
