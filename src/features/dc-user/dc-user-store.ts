import * as fs from "node:fs";
import * as path from "node:path";
import { resolveDcConfigPath } from "../../core/dc-paths.ts";

export const DEFAULT_DC_USER_FILE = resolveDcConfigPath("user");

export interface DcUserData {
  name?: string;
}

interface UserStatCacheEntry {
  name: string;
  mtimeMs: number;
  size: number;
}

const MAX_USER_CACHE_ENTRIES = 64;
const userStatCache = new Map<string, UserStatCacheEntry>();
const userHotCache = new Map<string, string>();

function setBoundedMap<K, V>(map: Map<K, V>, key: K, value: V, maxSize: number): void {
  if (map.has(key)) {
    map.delete(key);
  } else if (map.size >= maxSize) {
    const oldestKey = map.keys().next().value;
    if (oldestKey !== undefined) {
      map.delete(oldestKey);
    }
  }
  map.set(key, value);
}

export function invalidateUserCache(filePath?: string): void {
  if (filePath !== undefined) {
    const target = resolveUserFilePath(filePath);
    userStatCache.delete(target);
    userHotCache.delete(target);
  } else {
    userStatCache.clear();
    userHotCache.clear();
  }
}

/**
 * Resuelve la ruta efectiva del archivo de configuración del usuario.
 * Prioridad: argumento explícito > DC_USER_CONFIG_PATH env > ~/.pi/agent/dc-user.json.
 */
export function resolveUserFilePath(customPath?: string): string {
  if (customPath && customPath.trim().length > 0) {
    return customPath.trim();
  }
  if (process.env.DC_USER_CONFIG_PATH && process.env.DC_USER_CONFIG_PATH.trim().length > 0) {
    return process.env.DC_USER_CONFIG_PATH.trim();
  }
  return DEFAULT_DC_USER_FILE;
}

/**
 * Obtiene el nombre del usuario guardado en la configuración.
 * Usa caché en memoria indexado por ruta + (mtimeMs, size) para evitar readFileSync/JSON.parse repetidos
 * y al mismo tiempo detectar modificaciones externas en disco.
 * Retorna string vacío si el archivo no existe, no es legible o tiene formato inválido.
 */
export function getUserName(filePath?: string): string {
  const target = resolveUserFilePath(filePath);
  try {
    const stat = fs.statSync(target);
    const cached = userStatCache.get(target);
    if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) {
      setBoundedMap(userHotCache, target, cached.name, MAX_USER_CACHE_ENTRIES);
      return cached.name;
    }
    const content = fs.readFileSync(target, "utf8");
    const parsed = JSON.parse(content) as DcUserData;
    const name = typeof parsed.name === "string" ? parsed.name.trim() : "";
    setBoundedMap(userStatCache, target, { name, mtimeMs: stat.mtimeMs, size: stat.size }, MAX_USER_CACHE_ENTRIES);
    setBoundedMap(userHotCache, target, name, MAX_USER_CACHE_ENTRIES);
    return name;
  } catch {
    userStatCache.delete(target);
    setBoundedMap(userHotCache, target, "", MAX_USER_CACHE_ENTRIES);
    return "";
  }
}

/**
 * Lectura caliente en memoria sin syscalls de FS por frame para render().
 * Se invalida automáticamente al guardar con saveUserName() o cambiar la ruta resuelta.
 */
export function getCachedUserName(filePath?: string): string {
  const target = resolveUserFilePath(filePath);
  const cached = userHotCache.get(target);
  if (cached !== undefined) {
    return cached;
  }
  return getUserName(target);
}

/**
 * Alias compatible con la versión original de dc-user.
 */
export const userName = getUserName;

/**
 * Guarda el nombre del usuario en el archivo de configuración.
 * Crea los directorios padre de forma recursiva si no existen.
 */
export function saveUserName(name: string, filePath?: string): boolean {
  const target = resolveUserFilePath(filePath);
  try {
    userStatCache.delete(target);
    userHotCache.delete(target);
    const dir = path.dirname(target);
    fs.mkdirSync(dir, { recursive: true });
    const trimmed = name.trim();
    const payload: DcUserData = { name: trimmed };
    fs.writeFileSync(target, JSON.stringify(payload, null, 2), "utf8");
    try {
      const stat = fs.statSync(target);
      setBoundedMap(userStatCache, target, { name: trimmed, mtimeMs: stat.mtimeMs, size: stat.size }, MAX_USER_CACHE_ENTRIES);
    } catch {
      userStatCache.delete(target);
    }
    setBoundedMap(userHotCache, target, trimmed, MAX_USER_CACHE_ENTRIES);
    return true;
  } catch {
    userStatCache.delete(target);
    userHotCache.delete(target);
    return false;
  }
}
