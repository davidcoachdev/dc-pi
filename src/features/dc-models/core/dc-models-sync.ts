import fs from "node:fs";
import path from "node:path";
import {
  cliProxyClient,
  type CliProxyModelDefinition,
  type CliProxyModelItem,
} from "../../../integrations/dc-cliproxy/dc-cliproxy-client.ts";
import {
  resolveRecommendedContextWindow,
  resolveSafeMaxTokens,
  buildStrictThinkingLevelMap,
} from "./dc-model-calibration.ts";
import { getPiCodingAgentDir, writeFileAtomicSync } from "../../../core/dc-paths.ts";

export interface ModelItem {
  id: string;
  name?: string;
  provider: string;
  api?: string;
  baseUrl?: string;
  headers?: Record<string, string>;
  compat?: unknown;
  reasoning?: boolean;
  contextWindow?: number;
  maxTokens?: number;
  [key: string]: unknown;
}

interface CpamProviderConfig {
  api?: string;
  baseUrl?: string;
  compat?: unknown;
  models?: unknown[];
}

function mergeCompatObjects(baseCompat: unknown, modelCompat: unknown): unknown {
  if (
    baseCompat &&
    typeof baseCompat === "object" &&
    !Array.isArray(baseCompat) &&
    modelCompat &&
    typeof modelCompat === "object" &&
    !Array.isArray(modelCompat)
  ) {
    return { ...(baseCompat as Record<string, unknown>), ...(modelCompat as Record<string, unknown>) };
  }
  return modelCompat ?? baseCompat;
}

function preserveModelOverrides(target: ModelItem, previous: any): void {
  if (!previous || typeof previous !== "object") return;
  if (previous.cost !== undefined) target.cost = previous.cost;
  if (typeof previous.api === "string" && previous.api) target.api = previous.api;
  if (typeof previous.baseUrl === "string" && previous.baseUrl) target.baseUrl = previous.baseUrl;
  if (previous.headers && typeof previous.headers === "object") {
    target.headers = previous.headers as Record<string, string>;
  }
  if (previous.compat !== undefined) target.compat = previous.compat;
}

function hydrateInMemoryModel(diskModel: ModelItem, cpamProvider?: CpamProviderConfig): ModelItem {
  const inMemory: ModelItem = { ...diskModel };
  if (!inMemory.api && typeof cpamProvider?.api === "string" && cpamProvider.api) {
    inMemory.api = cpamProvider.api;
  }
  if (!inMemory.baseUrl && typeof cpamProvider?.baseUrl === "string" && cpamProvider.baseUrl) {
    inMemory.baseUrl = cpamProvider.baseUrl;
  }
  const mergedCompat = mergeCompatObjects(cpamProvider?.compat, inMemory.compat);
  if (mergedCompat !== undefined) {
    inMemory.compat = mergedCompat;
  }
  return inMemory;
}

export function resolveModelsJsonPath(): string {
  return path.join(getPiCodingAgentDir(), "models.json");
}

/**
 * Formatea un ID de modelo a un nombre legible, ej:
 * "ac01/claude-sonnet-4-6" -> "AC01 · Claude Sonnet 4 6"
 */
export function formatModelDisplayName(modelId: string, rawDisplayName?: string): string {
  const parts = modelId.split("/");
  if (parts.length > 1) {
    const prefix = parts[0].toUpperCase();
    if (rawDisplayName) {
      const clean = rawDisplayName.replace(/^(?:ac-?\d+|ap-?\d+|cc-?\d+|uc[-_]?\d+)\s*[·\-\/]\s*/i, "").trim();
      return `${prefix} · ${clean}`;
    }
    const rest = parts.slice(1).join("/");
    const cleanRest = rest
      .split(/[-_]/)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(" ");
    return `${prefix} · ${cleanRest}`;
  }
  return rawDisplayName || modelId
    .split(/[-_]/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

/**
 * Ordena modelos de forma predecible y consistente.
 * Si pertenecen a cuentas con prefijo (ej. ac-11, cc-01), agrupa por prefijo
 * y ordena los modelos dentro de cada cuenta exactamente en el mismo orden
 * usando el ID base del modelo.
 */
export function sortModelsConsistently<T extends { id: string }>(models: T[]): T[] {
  return [...models].sort((a, b) => {
    const partsA = a.id.split("/");
    const partsB = b.id.split("/");
    const prefixA = partsA.length > 1 ? partsA[0] : "";
    const prefixB = partsB.length > 1 ? partsB[0] : "";
    const baseA = partsA.length > 1 ? partsA.slice(1).join("/") : a.id;
    const baseB = partsB.length > 1 ? partsB.slice(1).join("/") : b.id;

    if (prefixA !== prefixB) {
      return prefixA.localeCompare(prefixB, undefined, { numeric: true, sensitivity: "base" });
    }
    return baseA.localeCompare(baseB, undefined, { numeric: true, sensitivity: "base" });
  });
}

function getBaseModelId(modelId: string): string {
  const slashIndex = modelId.indexOf("/");
  return slashIndex >= 0 ? modelId.slice(slashIndex + 1) : modelId;
}

function hasClaudeModel(rawList: CliProxyModelItem[]): boolean {
  return rawList.some((m) => m.id && getBaseModelId(m.id).toLowerCase().startsWith("claude-"));
}

function buildClaudeDefMap(definitions: CliProxyModelDefinition[]): Map<string, CliProxyModelDefinition> {
  const map = new Map<string, CliProxyModelDefinition>();
  for (const def of definitions) {
    if (def?.id) {
      map.set(def.id.toLowerCase(), def);
    }
  }
  return map;
}

async function fetchClaudeDefMap(
  client: typeof cliProxyClient,
  rawList: CliProxyModelItem[],
): Promise<Map<string, CliProxyModelDefinition>> {
  if (!hasClaudeModel(rawList) || typeof client.getModelDefinitions !== "function") {
    return new Map();
  }
  try {
    const definitions = await client.getModelDefinitions("claude");
    return Array.isArray(definitions) ? buildClaudeDefMap(definitions) : new Map();
  } catch {
    return new Map();
  }
}

function applyClaudeModelDefinition(
  raw: CliProxyModelItem,
  defMap?: Map<string, CliProxyModelDefinition>,
): { raw: CliProxyModelItem; definition?: CliProxyModelDefinition } {
  if (!defMap || defMap.size === 0 || !raw.id) {
    return { raw };
  }
  const baseId = getBaseModelId(raw.id).toLowerCase();
  if (!baseId.startsWith("claude-")) {
    return { raw };
  }
  const def = defMap.get(baseId);
  if (!def) {
    return { raw };
  }

  const merged: CliProxyModelItem = { ...raw };
  if (typeof def.context_length === "number" && Number.isFinite(def.context_length) && def.context_length > 0) {
    merged.context_window = def.context_length;
  }
  if (
    typeof def.max_completion_tokens === "number" &&
    Number.isFinite(def.max_completion_tokens) &&
    def.max_completion_tokens > 0
  ) {
    merged.max_tokens = def.max_completion_tokens;
  }
  if (!merged.display_name && def.display_name) {
    merged.display_name = def.display_name;
  }
  return { raw: merged, definition: def };
}

/**
 * Determina con precisión si un modelo de CLIProxy soporta razonamiento / effort.
 * Da soporte prioritario a cuentas CC (CloudCode / Codex), Gemini Antigravity, O-series y Claude.
 */
export function isReasoningModel(id: string, raw?: CliProxyModelItem): boolean {
  if (id.includes("gpt-image") || id.includes("image-") || id.startsWith("tab_")) {
    return false;
  }
  if (Array.isArray(raw?.supported_reasoning_levels) && raw.supported_reasoning_levels.length > 0) {
    return true;
  }
  return /thinking|reasoning|opus|sonnet-(?:4|5)|fable-5|haiku-(?:4-5|5-5)|o1|o3|o4|gemini|flash|argon|hydrogen|carbon|tiered|gpt-5|gpt-6|codex|astra|sol|luna|terra|sonar/i.test(id);
}

/**
 * Convierte un item de /v1/models de CLIProxy a la estructura de ModelItem de Pi.
 */
export function convertCliProxyToModelItem(
  raw: CliProxyModelItem,
  provider = "cpam",
  claudeDef?: CliProxyModelDefinition,
): ModelItem {
  const id = raw.id;
  let isReasoning: boolean;
  let thinkingLevelMap: Record<string, string | null>;

  if (claudeDef) {
    if (!claudeDef.thinking) {
      isReasoning = false;
      thinkingLevelMap = { off: "none" };
    } else {
      isReasoning = true;
      const rawLevels =
        Array.isArray(claudeDef.thinking.levels) && claudeDef.thinking.levels.length > 0
          ? claudeDef.thinking.levels
          : Array.isArray(raw.supported_reasoning_levels) && raw.supported_reasoning_levels.length > 0
            ? raw.supported_reasoning_levels
            : ["low", "medium", "high"];
      thinkingLevelMap = buildStrictThinkingLevelMap(rawLevels, {
        allowOff: Boolean(claudeDef.thinking.zero_allowed),
      });
    }
  } else {
    isReasoning = isReasoningModel(id, raw);

    let rawLevels: (string | { effort?: string })[] = [];
    if (Array.isArray(raw.supported_reasoning_levels) && raw.supported_reasoning_levels.length > 0) {
      rawLevels = raw.supported_reasoning_levels;
    }

    // Fallback adaptativo por familia de modelo si el backend omitió el array detallado
    if (rawLevels.length === 0 && isReasoning) {
      if (id.includes("gpt-5") || id.includes("gpt-6") || id.includes("codex") || id.startsWith("cc-")) {
        rawLevels = ["low", "medium", "high", "xhigh", "max"];
      } else if (id.includes("hydrogen-high") || id.includes("tiered-high")) {
        rawLevels = ["high"];
      } else if (id.includes("hydrogen-medium")) {
        rawLevels = ["medium"];
      } else if (id.includes("hydrogen-low") || id.includes("sonar")) {
        rawLevels = ["low"];
      } else if (id.includes("hydrogen-xhigh") || id.includes("tiered-xhigh")) {
        rawLevels = ["xhigh"];
      } else {
        rawLevels = ["low", "medium", "high"];
      }
    }

    const isFixedSingleLevel = rawLevels.length === 1 && !id.startsWith("cc-") && !id.includes("codex");
    thinkingLevelMap = isReasoning
      ? buildStrictThinkingLevelMap(rawLevels, { isFixedReasoning: isFixedSingleLevel })
      : { off: "none" };
  }

  const contextWindow = resolveRecommendedContextWindow(
    id,
    typeof raw.context_window === "number" ? raw.context_window : undefined,
    provider,
  );
  const maxTokens = resolveSafeMaxTokens(
    typeof raw.max_tokens === "number" ? raw.max_tokens : undefined,
  );

  return {
    id,
    name: formatModelDisplayName(id, raw.display_name),
    provider,
    reasoning: isReasoning,
    input: ["text", "image"],
    contextWindow,
    maxTokens,
    modalities: {
      input: ["text", "image", "pdf"],
    },
    thinkingLevelMap,
    options: {
      thinkingLevelMap,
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
    const claudeDefMap = await fetchClaudeDefMap(client, rawList);

    const modelsJsonPath = options.modelsJsonPath ?? resolveModelsJsonPath();
    let parsedJson: any = null;
    let cpamProvider: CpamProviderConfig | undefined;
    const diskModelsById = new Map<string, any>();

    if (fs.existsSync(modelsJsonPath)) {
      try {
        const content = fs.readFileSync(modelsJsonPath, "utf8");
        parsedJson = JSON.parse(content);
        cpamProvider = parsedJson?.providers?.cpam as CpamProviderConfig | undefined;
        if (Array.isArray(cpamProvider?.models)) {
          for (const entry of cpamProvider.models as any[]) {
            if (entry?.id) diskModelsById.set(entry.id, entry);
          }
        }
      } catch (err) {
        console.error(`[dc-models-sync] Error al leer ${modelsJsonPath}:`, err);
      }
    }

    const existingIds = new Set(existingModels.map((m) => m.id));
    const diskNewItems: ModelItem[] = [];
    const inMemoryNewItems: ModelItem[] = [];

    for (const raw of rawList) {
      if (!raw.id || existingIds.has(raw.id)) continue;
      const { raw: enriched, definition } = applyClaudeModelDefinition(raw, claudeDefMap);
      const diskItem = convertCliProxyToModelItem(enriched, "cpam", definition);
      preserveModelOverrides(diskItem, diskModelsById.get(raw.id));
      diskNewItems.push(diskItem);
      inMemoryNewItems.push(hydrateInMemoryModel(diskItem, cpamProvider));
      existingIds.add(raw.id);
    }

    if (inMemoryNewItems.length === 0) {
      return { merged: existingModels, addedCount: 0 };
    }

    const merged = sortModelsConsistently([...existingModels, ...inMemoryNewItems]);

    if (options.persistToDisk && parsedJson?.providers?.cpam) {
      try {
        const currentList = Array.isArray(parsedJson.providers.cpam.models) ? parsedJson.providers.cpam.models : [];
        const diskIds = new Set(currentList.map((m: any) => m.id));
        let diskAdded = 0;

        for (const item of diskNewItems) {
          if (!diskIds.has(item.id)) {
            currentList.push(item);
            diskIds.add(item.id);
            diskAdded++;
          }
        }

        if (diskAdded > 0) {
          parsedJson.providers.cpam.models = sortModelsConsistently(currentList);
          writeFileAtomicSync(modelsJsonPath, JSON.stringify(parsedJson, null, 2) + "\n");
        }
      } catch (err) {
        console.error(`[dc-models-sync] Error al persistir modelos en ${modelsJsonPath}:`, err);
      }
    }

    return { merged, addedCount: inMemoryNewItems.length };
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
  const claudeDefMap = await fetchClaudeDefMap(client, rawList);

  const modelsJsonPath = options.modelsJsonPath ?? resolveModelsJsonPath();
  let previousCpamModels: ModelItem[] = [];
  const previousModelMap = new Map<string, any>();
  let parsedJson: any = null;
  let cpamProvider: CpamProviderConfig | undefined;

  if (fs.existsSync(modelsJsonPath)) {
    try {
      const content = fs.readFileSync(modelsJsonPath, "utf8");
      parsedJson = JSON.parse(content);
      cpamProvider = parsedJson?.providers?.cpam as CpamProviderConfig | undefined;
      if (Array.isArray(cpamProvider?.models)) {
        previousCpamModels = cpamProvider.models as ModelItem[];
        for (const m of previousCpamModels) {
          if (m?.id) {
            previousModelMap.set(m.id, m);
          }
        }
      }
    } catch (err) {
      console.error(`[dc-models-sync] Error al leer ${modelsJsonPath}:`, err);
    }
  }

  const diskModels: ModelItem[] = [];
  const inMemoryModels: ModelItem[] = [];
  const seenIds = new Set<string>();

  for (const raw of rawList) {
    if (!raw.id || seenIds.has(raw.id)) continue;
    seenIds.add(raw.id);
    const { raw: enriched, definition } = applyClaudeModelDefinition(raw, claudeDefMap);
    const diskItem = convertCliProxyToModelItem(enriched, "cpam", definition);
    preserveModelOverrides(diskItem, previousModelMap.get(raw.id));
    diskModels.push(diskItem);
    inMemoryModels.push(hydrateInMemoryModel(diskItem, cpamProvider));
  }

  const previousCount = previousCpamModels.length;
  const count = inMemoryModels.length;
  const previousIds = new Set(previousCpamModels.map((m) => m.id));
  const removedCount = [...previousIds].filter((id) => !seenIds.has(id)).length;
  const addedCount = [...seenIds].filter((id) => !previousIds.has(id)).length;

  const sortedDiskModels = sortModelsConsistently(diskModels);
  const sortedInMemoryModels = sortModelsConsistently(inMemoryModels);

  if (options.persistToDisk && parsedJson?.providers?.cpam) {
    parsedJson.providers.cpam.models = sortedDiskModels;
    writeFileAtomicSync(modelsJsonPath, JSON.stringify(parsedJson, null, 2) + "\n");
  }

  return {
    models: sortedInMemoryModels,
    count,
    previousCount,
    removedCount,
    addedCount,
  };
}
