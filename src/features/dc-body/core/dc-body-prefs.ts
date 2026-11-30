import * as fs from "node:fs";
import * as path from "node:path";
import { getPiCodingAgentDir } from "../../../core/dc-paths.ts";
import { type DcBodyPrefs, STATE_FILE } from "./dc-body-types.ts";

const MAX_PREFS_CACHE_ENTRIES = 32;
const bodyPrefsCache = new Map<string, DcBodyPrefs>();

export function resolveBodyPrefsPath(customPath?: string): string {
  if (customPath && customPath.trim().length > 0) {
    return customPath.trim();
  }
  if (process.env.PI_CODING_AGENT_DIR?.trim() || process.env.HOME?.trim()) {
    return path.join(getPiCodingAgentDir(), "dc-studio", "body.json");
  }
  return STATE_FILE;
}

export function invalidateBodyPrefsCache(filePath?: string): void {
  if (filePath !== undefined) {
    bodyPrefsCache.delete(resolveBodyPrefsPath(filePath));
  } else {
    bodyPrefsCache.clear();
  }
}

function setCachedBodyPrefs(target: string, prefs: DcBodyPrefs): void {
  if (bodyPrefsCache.has(target)) {
    bodyPrefsCache.delete(target);
  } else if (bodyPrefsCache.size >= MAX_PREFS_CACHE_ENTRIES) {
    const oldestKey = bodyPrefsCache.keys().next().value;
    if (oldestKey !== undefined) {
      bodyPrefsCache.delete(oldestKey);
    }
  }
  bodyPrefsCache.set(target, { frame: prefs.frame });
}

export function readBodyPrefs(filePath?: string): DcBodyPrefs {
  const target = resolveBodyPrefsPath(filePath);
  const cached = bodyPrefsCache.get(target);
  if (cached) {
    return { frame: cached.frame };
  }

  let prefs: DcBodyPrefs = { frame: true };
  try {
    const raw = fs.readFileSync(target, "utf8");
    const j = JSON.parse(raw);
    prefs = {
      frame: j.frame !== false,
    };
  } catch {
    prefs = { frame: true };
  }

  setCachedBodyPrefs(target, prefs);
  return { frame: prefs.frame };
}

export function writeBodyPrefs(p: Partial<DcBodyPrefs>, filePath?: string): void {
  const target = resolveBodyPrefsPath(filePath);
  try {
    const current = readBodyPrefs(target);
    const updated: DcBodyPrefs = { ...current, ...p };
    bodyPrefsCache.delete(target);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, JSON.stringify(updated, null, 2), "utf8");
    setCachedBodyPrefs(target, updated);
  } catch {
    bodyPrefsCache.delete(target);
    /* best-effort */
  }
}
