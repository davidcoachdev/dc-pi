import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { getSidebarContext } from "../dc-sidebar.ts";

export interface McpServerDetail {
  name: string;
  disabled: boolean;
  toolsCount?: number;
}

export interface McpInfoResult {
  totalCount: number;
  enabledCount: number;
  disabledCount: number;
  servers: McpServerDetail[];
}

export const MCP_CACHE_TTL_MS = 3000;
const MAX_MCP_RESULT_CACHE_ENTRIES = 32;
const MAX_MCP_FILE_CACHE_ENTRIES = 64;

interface CachedMcpResultEntry {
  result: McpInfoResult;
  cachedAt: number;
}

interface CachedJsonFileEntry {
  mtimeNs: bigint;
  size: bigint;
  data: any;
}

const mcpInfoCache = new Map<string, CachedMcpResultEntry>();
const mcpJsonFileCache = new Map<string, CachedJsonFileEntry>();

const EMPTY_MCP_INFO: McpInfoResult = {
  totalCount: 0,
  enabledCount: 0,
  disabledCount: 0,
  servers: [],
};

export function clearMcpServersInfoCache(): void {
  mcpInfoCache.clear();
  mcpJsonFileCache.clear();
}

function setBoundedEntry<K, V>(map: Map<K, V>, key: K, value: V, maxSize: number): void {
  if (!map.has(key) && map.size >= maxSize) {
    const oldestKey = map.keys().next().value;
    if (oldestKey !== undefined) {
      map.delete(oldestKey);
    }
  }
  map.set(key, value);
}

function readJsonFileCached(filePath: string, forceRefresh?: boolean): any | null {
  try {
    if (!fs.existsSync(filePath)) {
      mcpJsonFileCache.delete(filePath);
      return null;
    }
    const stat = fs.statSync(filePath, { bigint: true });
    const cached = mcpJsonFileCache.get(filePath);
    if (!forceRefresh && cached && cached.mtimeNs === stat.mtimeNs && cached.size === stat.size) {
      return cached.data;
    }
    const data = JSON.parse(fs.readFileSync(filePath, "utf8"));
    setBoundedEntry(
      mcpJsonFileCache,
      filePath,
      { mtimeNs: stat.mtimeNs, size: stat.size, data },
      MAX_MCP_FILE_CACHE_ENTRIES,
    );
    return data;
  } catch {
    return null;
  }
}

/**
 * Inspecciona los archivos de configuración de MCP (globales y de proyecto)
 * y la caché de herramientas de Pi para obtener el estado de cada servidor.
 */
export function getMcpServersInfo(cwd?: string, forceRefresh?: boolean): McpInfoResult {
  const now = Date.now();
  const ctx = getSidebarContext();
  const currentDir = cwd || (ctx as any)?.sessionManager?.getCwd?.() || process.cwd();
  const homeDir = os.homedir();
  const cacheKey = `${homeDir}\0${currentDir}`;

  const cachedEntry = mcpInfoCache.get(cacheKey);
  if (!forceRefresh && cachedEntry && now - cachedEntry.cachedAt < MCP_CACHE_TTL_MS) {
    return cachedEntry.result;
  }

  try {
    const mcpGlobalPath = path.join(homeDir, ".pi", "agent", "mcp.json");
    const mcpHomePath = path.join(homeDir, ".mcp.json");
    const projectMcpPath = path.join(currentDir, "mcp.json");
    const projectPiPath = path.join(currentDir, ".pi", "mcp.json");
    const cachePath = path.join(homeDir, ".pi", "agent", "mcp-cache.json");

    const serverDefs: Record<string, any> = {};

    // 1. Fuentes globales
    for (const p of [mcpHomePath, mcpGlobalPath]) {
      const cfg = readJsonFileCached(p, forceRefresh);
      if (cfg?.mcpServers && typeof cfg.mcpServers === "object") {
        Object.assign(serverDefs, cfg.mcpServers);
      }
    }

    // 2. Fuentes locales de proyecto (tienen precedencia sobre disabled)
    for (const p of [projectMcpPath, projectPiPath]) {
      const prj = readJsonFileCached(p, forceRefresh);
      if (prj?.mcpServers && typeof prj.mcpServers === "object") {
        for (const [name, def] of Object.entries(prj.mcpServers)) {
          serverDefs[name] = { ...(serverDefs[name] || {}), ...(def as object) };
        }
      }
    }

    // 3. Caché de herramientas
    let cacheServers: Record<string, { tools?: unknown[] }> = {};
    const cache = readJsonFileCached(cachePath, forceRefresh);
    if (cache?.servers && typeof cache.servers === "object") {
      cacheServers = cache.servers;
    }

    const servers: McpServerDetail[] = Object.keys(serverDefs).map((name) => {
      const def = serverDefs[name];
      const disabled = def?.disabled === true;
      const toolsCount = Array.isArray(cacheServers[name]?.tools)
        ? cacheServers[name].tools.length
        : undefined;
      return {
        name,
        disabled,
        toolsCount,
      };
    });

    const enabledCount = servers.filter((s) => !s.disabled).length;
    const disabledCount = servers.filter((s) => s.disabled).length;

    const result: McpInfoResult = {
      totalCount: servers.length,
      enabledCount,
      disabledCount,
      servers,
    };
    setBoundedEntry(mcpInfoCache, cacheKey, { result, cachedAt: now }, MAX_MCP_RESULT_CACHE_ENTRIES);
    return result;
  } catch {
    return cachedEntry?.result ?? EMPTY_MCP_INFO;
  }
}
