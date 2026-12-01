import fs from "node:fs";
import path from "node:path";
import { cliProxyClient, type CliProxyModelItem } from "../../../integrations/dc-cliproxy/dc-cliproxy-client.ts";
import { resolveRecommendedContextWindow, resolveSafeMaxTokens } from "./dc-model-calibration.ts";
import { getPiCodingAgentDir, writeFileAtomicSync } from "../../../core/dc-paths.ts";

export interface ModelItem {
  id: string;
  name?: string;
  provider: string;
  reasoning?: boolean;
  contextWindow?: number;
  maxTokens?: number;
  [key: string]: unknown;
}

export function resolveModelsJsonPath(): string {
  return path.join(getPiCodingAgentDir(), "models.json");
}

/**
 * Formatea un ID de modelo a un nombre legible, ej:
 * "ac01/claude-sonnet-4-6" -> "AC01 · Claude Sonnet 4 6"
 */
export function formatModelDisplayName(modelId: string): string {
  const parts = modelId.split("/");
  if (parts.length > 1) {
    const prefix = parts[0].toUpperCase();
    const rest = parts.slice(1).join("/");
    const cleanRest = rest
      .split(/[-_]/)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(" ");
    return `${prefix} · ${cleanRest}`;
  }
  return modelId
    .split(/[-_]/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

/**
 * Convierte un item de /v1/models de CLIProxy a la estructura de ModelItem de Pi.
 */
export function convertCliProxyToModelItem(raw: CliProxyModelItem, provider = "cpam"): ModelItem {
  const id = raw.id;
  const isReasoning =
    /thinking|reasoning|opus|o1|o3|gemini|flash|argon|hydrogen|carbon|tiered/i.test(id);

  const contextWindow = resolveRecommendedContextWindow(id, typeof raw.context_window === "number" ? raw.context_window : undefined, provider);
  const maxTokens = resolveSafeMaxTokens(typeof raw.max_tokens === "number" ? raw.max_tokens : undefined);

  return {
    id,
    name: formatModelDisplayName(id),
    provider,
    reasoning: isReasoning,
    input: ["text", "image"],
    contextWindow,
    maxTokens,
    modalities: {
      input: ["text", "image", "pdf"],
    },
    thinkingLevelMap: {
      minimal: null,
      low: "low",
      medium: "medium",
      high: "high",
      max: "max",
      off: null,
      xhigh: null,
    },
    options: {
      thinkingLevelMap: {
        minimal: null,
        low: "low",
        medium: "medium",
        high: "high",
        max: "max",
        off: null,
        xhigh: null,
      },
    },
  };
}

/**
 * Sincroniza dinámicamente los modelos en vivo de CLIProxy con la lista en memoria.
 * Opcionalmente persiste en ~/.pi/agent/models.json para que todo Pi conozca el catálogo completo.
 */
export async function syncLiveCliProxyModels(
  existingModels: ModelItem[],
  options: {
    persistToDisk?: boolean;
    apiKey?: string;
    client?: typeof cliProxyClient;
    replaceCpamModels?: boolean;
    modelsJsonPath?: string;
  } = {},
): Promise<{ merged: ModelItem[]; addedCount: number }> {
  if (options.replaceCpamModels) {
    const res = await reloadLiveCliProxyModels(options);
    return { merged: res.models, addedCount: res.addedCount };
  }
  try {
    const client = options.client ?? cliProxyClient;
    const rawList = await client.getModels(options.apiKey);
    if (!rawList || rawList.length === 0) {
      return { merged: existingModels, addedCount: 0 };
    }

    const existingIds = new Set(existingModels.map((m) => m.id));
    const newItems: ModelItem[] = [];

    for (const raw of rawList) {
      if (!raw.id || existingIds.has(raw.id)) continue;
      const converted = convertCliProxyToModelItem(raw, "cpam");
      newItems.push(converted);
      existingIds.add(raw.id);
    }

    if (newItems.length === 0) {
      return { merged: existingModels, addedCount: 0 };
    }

    const merged = [...existingModels, ...newItems];

    if (options.persistToDisk) {
      const modelsJsonPath = resolveModelsJsonPath();
      try {
        if (fs.existsSync(modelsJsonPath)) {
          const content = fs.readFileSync(modelsJsonPath, "utf8");
          const parsed = JSON.parse(content);
          if (parsed?.providers?.cpam) {
            const currentList = Array.isArray(parsed.providers.cpam.models) ? parsed.providers.cpam.models : [];
            const diskIds = new Set(currentList.map((m: any) => m.id));
            let diskAdded = 0;

            for (const item of newItems) {
              if (!diskIds.has(item.id)) {
                currentList.push(item);
                diskIds.add(item.id);
                diskAdded++;
              }
            }

            if (diskAdded > 0) {
              parsed.providers.cpam.models = currentList;
              writeFileAtomicSync(modelsJsonPath, JSON.stringify(parsed, null, 2) + "\n");
            }
          }
        }
      } catch (err) {
        console.error(`[dc-models-sync] Error al persistir modelos en ${modelsJsonPath}:`, err);
      }
    }

    return { merged, addedCount: newItems.length };
  } catch (err) {
    console.error("[dc-models-sync] Error al sincronizar modelos de CLIProxy:", err);
    return { merged: existingModels, addedCount: 0 };
  }
}

export interface ReloadLiveCliProxyResult {
  models: ModelItem[];
  count: number;
  previousCount: number;
  removedCount: number;
  addedCount: number;
}

/**
 * Recarga por completo el catálogo de modelos de CPAM desde CLIProxy (/v1/models).
 * Elimina modelos obsoletos de cuentas borradas o versiones viejas y preserva
 * atributos personalizados existentes (como .cost) de los modelos activos.
 * Si persistToDisk es true, actualiza atómicamente ~/.pi/agent/models.json conservando
 * otros proveedores (ej. zerolimit) intactos.
 */
export async function reloadLiveCliProxyModels(
  options: {
    persistToDisk?: boolean;
    apiKey?: string;
    client?: typeof cliProxyClient;
    modelsJsonPath?: string;
  } = {},
): Promise<ReloadLiveCliProxyResult> {
  const client = options.client ?? cliProxyClient;
  const rawList = await client.getModels(options.apiKey);
  if (!rawList || rawList.length === 0) {
    return { models: [], count: 0, previousCount: 0, removedCount: 0, addedCount: 0 };
  }

  const modelsJsonPath = options.modelsJsonPath ?? resolveModelsJsonPath();
  let previousCpamModels: ModelItem[] = [];
  const existingCostMap = new Map<string, unknown>();
  let parsedJson: any = null;

  if (fs.existsSync(modelsJsonPath)) {
    try {
      const content = fs.readFileSync(modelsJsonPath, "utf8");
      parsedJson = JSON.parse(content);
      if (Array.isArray(parsedJson?.providers?.cpam?.models)) {
        previousCpamModels = parsedJson.providers.cpam.models;
        for (const m of previousCpamModels) {
          if (m?.id && (m as any).cost) {
            existingCostMap.set(m.id, (m as any).cost);
          }
        }
      }
    } catch (err) {
      console.error(`[dc-models-sync] Error al leer ${modelsJsonPath}:`, err);
    }
  }

  const newModels: ModelItem[] = [];
  const seenIds = new Set<string>();

  for (const raw of rawList) {
    if (!raw.id || seenIds.has(raw.id)) continue;
    seenIds.add(raw.id);
    const converted = convertCliProxyToModelItem(raw, "cpam");
    if (existingCostMap.has(raw.id)) {
      (converted as any).cost = existingCostMap.get(raw.id);
    }
    newModels.push(converted);
  }

  const previousCount = previousCpamModels.length;
  const count = newModels.length;
  const previousIds = new Set(previousCpamModels.map((m) => m.id));
  const removedCount = [...previousIds].filter((id) => !seenIds.has(id)).length;
  const addedCount = [...seenIds].filter((id) => !previousIds.has(id)).length;

  if (options.persistToDisk && parsedJson?.providers?.cpam) {
    parsedJson.providers.cpam.models = newModels;
    writeFileAtomicSync(modelsJsonPath, JSON.stringify(parsedJson, null, 2) + "\n");
  }

  return {
    models: newModels,
    count,
    previousCount,
    removedCount,
    addedCount,
  };
}
