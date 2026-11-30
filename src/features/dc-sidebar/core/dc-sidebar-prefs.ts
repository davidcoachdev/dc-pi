import * as fs from "node:fs";
import * as path from "node:path";
import { getPiCodingAgentDir, resolveDcConfigPath } from "../../../core/dc-paths.ts";

export const DEFAULT_SIDEBAR_BREAKPOINT = 140;
export const PREFS_CACHE_TTL_MS = 5000;
const MAX_PREFS_CACHE_ENTRIES = 16;

export interface DcSidebarPrefs {
  hidden: boolean;
  frame: boolean;
  bodyFrame?: boolean;
  headerBar?: boolean;
  minWidth?: number;
  activeTab?: string;
}

interface CachedPrefsEntry {
  prefs: DcSidebarPrefs;
  cachedAt: number;
}

export const STATE_FILE = resolveDcConfigPath("sidebar");
const G_PREFS = Symbol.for("dc.sidebar.prefs");
const prefsCache = new Map<string, CachedPrefsEntry>();

function defaultSidebarPrefs(): DcSidebarPrefs {
  return {
    hidden: false,
    frame: true,
    bodyFrame: false,
    headerBar: false,
    minWidth: DEFAULT_SIDEBAR_BREAKPOINT,
    activeTab: "main",
  };
}

function normalizeSidebarPrefs(j: Record<string, unknown>): DcSidebarPrefs {
  const minWidth =
    typeof j.minWidth === "number" && j.minWidth > 0 ? j.minWidth : DEFAULT_SIDEBAR_BREAKPOINT;
  return {
    hidden: j.hidden === true,
    frame: j.frame !== false,
    bodyFrame: j.bodyFrame === true,
    headerBar: j.headerBar === true,
    minWidth,
    activeTab: typeof j.activeTab === "string" ? j.activeTab : "main",
  };
}

function getExpectedStateFilePath(): string {
  return path.join(getPiCodingAgentDir(), "dc-studio", "sidebar.json");
}

function setCachedPrefs(filePath: string, value: DcSidebarPrefs, now: number): void {
  if (!prefsCache.has(filePath) && prefsCache.size >= MAX_PREFS_CACHE_ENTRIES) {
    const oldestKey = prefsCache.keys().next().value;
    if (oldestKey !== undefined) {
      prefsCache.delete(oldestKey);
    }
  }
  prefsCache.set(filePath, { prefs: { ...value }, cachedAt: now });
}

export function clearSidebarPrefsCache(): void {
  prefsCache.clear();
}

export function readSidebarPrefs(): DcSidebarPrefs {
  const now = Date.now();
  const expectedPath = getExpectedStateFilePath();
  const cached = prefsCache.get(expectedPath);
  if (cached && now - cached.cachedAt < PREFS_CACHE_TTL_MS) {
    return { ...cached.prefs };
  }

  let resolvedPath = expectedPath;
  try {
    resolvedPath = resolveDcConfigPath("sidebar");
    const raw = fs.readFileSync(resolvedPath, "utf8");
    const parsed = normalizeSidebarPrefs(JSON.parse(raw) as Record<string, unknown>);
    setCachedPrefs(resolvedPath, parsed, now);
    if (resolvedPath !== expectedPath) {
      setCachedPrefs(expectedPath, parsed, now);
    }
    return { ...parsed };
  } catch {
    const fallback = defaultSidebarPrefs();
    setCachedPrefs(resolvedPath, fallback, now);
    if (resolvedPath !== expectedPath) {
      setCachedPrefs(expectedPath, fallback, now);
    }
    return { ...fallback };
  }
}

export function getSidebarBreakpoint(): number {
  const p = readSidebarPrefs();
  return typeof p.minWidth === "number" && p.minWidth > 0 ? p.minWidth : DEFAULT_SIDEBAR_BREAKPOINT;
}

export const prefs: DcSidebarPrefs =
  (globalThis as unknown as Record<symbol, DcSidebarPrefs>)[G_PREFS] ??
  ((globalThis as unknown as Record<symbol, DcSidebarPrefs>)[G_PREFS] = readSidebarPrefs());

export function writeSidebarPrefs(p: Partial<DcSidebarPrefs>): void {
  const now = Date.now();
  const current = readSidebarPrefs();
  const next = normalizeSidebarPrefs({ ...current, ...p } as Record<string, unknown>);
  Object.assign(prefs, next);

  const expectedPath = getExpectedStateFilePath();
  setCachedPrefs(expectedPath, next, now);

  try {
    const targetPath = resolveDcConfigPath("sidebar");
    setCachedPrefs(targetPath, next, now);
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.writeFileSync(targetPath, JSON.stringify(next, null, 2));
  } catch {
    /* best-effort */
  }
}
