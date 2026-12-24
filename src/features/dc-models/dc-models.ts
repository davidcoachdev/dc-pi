import * as fs from "node:fs";
import * as path from "node:path";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { openDcModal } from "../../ui/dc-modal.ts";
import { cliProxyClient } from "../../integrations/dc-cliproxy/dc-cliproxy-client.ts";
import { accountCoordinator } from "../../integrations/dc-cliproxy/dc-account-coordinator.ts";
import { reloadLiveCliProxyModels } from "./core/dc-models-sync.ts";
import { dcNotifier } from "../../integrations/dc-notify/dc-notifier.ts";
import { DcModelsPanel, type ModelAccountTab, type ModelItem, type EffortLevel } from "./dc-models-panel.ts";
import { resolveRecommendedContextWindow, resolveSafeMaxTokens } from "./core/dc-model-calibration.ts";
import { getPiCodingAgentDir, resolveSettingsFilePath, writeFileAtomicSync } from "../../core/dc-paths.ts";

export { resolveSettingsFilePath };

/**
 * Guarda el modelo y nivel de thinking seleccionados en settings.json para que
 * persista como default de forma permanente entre sesiones y reloads.
 */
export function persistDefaultModel(
  m: ModelItem,
  thinkingLevel?: string,
  onError?: (msg: string) => void,
  settingsFilePath?: string,
): void {
  const targetSettingsPath = settingsFilePath ?? resolveSettingsFilePath();
  try {
    if (!fs.existsSync(targetSettingsPath)) return;
    const raw = fs.readFileSync(targetSettingsPath, "utf8");
    const settings = JSON.parse(raw) as Record<string, unknown>;
    settings.defaultProvider = m.provider ? String(m.provider) : "cpam";
    settings.defaultModel = m.id;
    if (thinkingLevel !== undefined) {
      const map = ((settings.modelThinkingLevels as Record<string, string>) ?? {}) as Record<string, string>;
      const key = m.provider ? `${String(m.provider)}/${m.id}` : m.id;
      map[key] = thinkingLevel;
      settings.modelThinkingLevels = map;
    }
    writeFileAtomicSync(targetSettingsPath, JSON.stringify(settings, null, 2) + "\n");
  } catch (err) {
    const msg = `No se pudo guardar como default: ${err instanceof Error ? err.message : String(err)}`;
    console.error(`[dc-models] ${msg}`);
    onError?.(msg);
  }
}

export interface OpenModelsOptions {
  currentModelId?: string;
  currentThinkingLevel?: string;
}

interface TransportMetadata {
  api?: string;
  baseUrl?: string;
  headers?: Record<string, string>;
  compat?: unknown;
}

function extractTransportMetadata(m: ModelItem | undefined): TransportMetadata {
  if (!m || typeof m !== "object") return {};
  const meta: TransportMetadata = {};
  if (typeof (m as any).api === "string" && (m as any).api) meta.api = (m as any).api;
  if (typeof (m as any).baseUrl === "string" && (m as any).baseUrl) meta.baseUrl = (m as any).baseUrl;
  if ((m as any).headers && typeof (m as any).headers === "object") {
    meta.headers = (m as any).headers as Record<string, string>;
  }
  if ((m as any).compat !== undefined) meta.compat = (m as any).compat;
  return meta;
}

function applyMissingTransport(target: ModelItem, source?: TransportMetadata): ModelItem {
  if (!source) return target;
  if (!(target as any).api && source.api) (target as any).api = source.api;
  if (!(target as any).baseUrl && source.baseUrl) (target as any).baseUrl = source.baseUrl;
  if ((target as any).headers === undefined && source.headers !== undefined) (target as any).headers = source.headers;
  if ((target as any).compat === undefined && source.compat !== undefined) (target as any).compat = source.compat;
  return target;
}

async function findRegistryModel(
  ctx: ExtensionContext,
  provider: string,
  modelId: string,
  getAvailableOnce?: () => Promise<ModelItem[] | undefined>,
): Promise<ModelItem | undefined> {
  const registry = (ctx as any).modelRegistry;
  if (!registry) return undefined;
  try {
    const found = registry.find?.(provider, modelId);
    if (found) return found as ModelItem;
  } catch {
    /* ignore find error */
  }
  try {
    const available = getAvailableOnce
      ? await getAvailableOnce()
      : await registry.getAvailable?.();
    if (Array.isArray(available)) {
      const provLower = provider.toLowerCase();
      return available.find(
        (entry) => String(entry?.provider ?? "").toLowerCase() === provLower && entry?.id === modelId,
      ) as ModelItem | undefined;
    }
  } catch {
    /* ignore getAvailable error */
  }
  return undefined;
}

/**
 * Open the DC Studio 3-panel Model & Reasoning Selector modal.
 */
export async function openModelsSelector(
  ctx: ExtensionContext,
  pi: ExtensionAPI,
  options: OpenModelsOptions = {},
): Promise<void> {
  // 1. Fetch available models from Pi model registry / runtime (respetando scopedModels si existen)
  let models: ModelItem[] = [];
  try {
    await (ctx as any).modelRegistry?.refresh?.({ allowNetwork: false });
  } catch {
    /* ignore refresh error */
  }
  try {
    const scoped = (ctx as any).scopedModels as unknown as Array<{ model?: ModelItem } | ModelItem> | undefined;
    if (scoped && scoped.length) {
      models = scoped.map((s) => (s as { model?: ModelItem }).model ?? (s as ModelItem));
    } else {
      const available = await (ctx as any).modelRegistry?.getAvailable?.();
      if (Array.isArray(available)) {
        models = available;
      }
    }
  } catch {
    /* fallback to empty */
  }

  // Fallback: algunos providers builtin (como opencode-go) pueden no aparecer en
  // getAvailable() aunque tengan credenciales y modelos en models-store.json.
  // Completamos la lista leyendo el store directamente.
  const agentDir = getPiCodingAgentDir();
  const MODELS_STORE_FILE = path.join(agentDir, "models-store.json");
  const AUTH_FILE = path.join(agentDir, "auth.json");
  try {
    const providersInModels = new Set(models.map((m) => String(m.provider ?? "")));
    const rawStore = fs.readFileSync(MODELS_STORE_FILE, "utf8");
    const store = JSON.parse(rawStore) as Record<string, { models?: ModelItem[] }>;
    const rawAuth = fs.readFileSync(AUTH_FILE, "utf8");
    const auth = JSON.parse(rawAuth) as Record<string, unknown>;

    for (const [providerId, entry] of Object.entries(store)) {
      if (providersInModels.has(providerId)) continue;
      if (!auth[providerId]) continue;
      const storeModels = entry?.models ?? [];
      for (const m of storeModels) {
        if (!m.provider) (m as any).provider = providerId;
        models.push(m as ModelItem);
      }
    }
  } catch {
    /* si falla el fallback, seguimos con lo que tenemos */
  }

  // 2. Recargar dinámicamente el catálogo en vivo de CLIProxy (/v1/models), purgando obsoletos
  try {
    const preReloadCpamById = new Map<string, TransportMetadata>();
    const preReloadCpamFallback: TransportMetadata = {};
    for (const m of models) {
      if (String(m.provider ?? "").toLowerCase() !== "cpam") continue;
      const meta = extractTransportMetadata(m);
      if (m.id) preReloadCpamById.set(m.id, meta);
      if (!preReloadCpamFallback.api && meta.api) preReloadCpamFallback.api = meta.api;
      if (!preReloadCpamFallback.baseUrl && meta.baseUrl) preReloadCpamFallback.baseUrl = meta.baseUrl;
      if (preReloadCpamFallback.headers === undefined && meta.headers !== undefined) {
        preReloadCpamFallback.headers = meta.headers;
      }
      if (preReloadCpamFallback.compat === undefined && meta.compat !== undefined) {
        preReloadCpamFallback.compat = meta.compat;
      }
    }

    const reloadRes = await reloadLiveCliProxyModels({ persistToDisk: true });
    if (reloadRes.models.length > 0) {
      try {
        await (ctx as any).modelRegistry?.refresh?.({ allowNetwork: false });
      } catch {
        /* ignore refresh error */
      }

      let refreshedAvailableCache: ModelItem[] | undefined | null = null;
      const getAvailableOnce = async (): Promise<ModelItem[] | undefined> => {
        if (refreshedAvailableCache !== null) return refreshedAvailableCache;
        try {
          const available = await (ctx as any).modelRegistry?.getAvailable?.();
          refreshedAvailableCache = Array.isArray(available) ? available : undefined;
        } catch {
          refreshedAvailableCache = undefined;
        }
        return refreshedAvailableCache;
      };

      const hydratedCpamModels: ModelItem[] = [];
      for (const m of reloadRes.models) {
        const regModel = await findRegistryModel(ctx, "cpam", m.id, getAvailableOnce);
        const regMeta = extractTransportMetadata(regModel);
        const reloadMeta = extractTransportMetadata(m);
        const preMeta = preReloadCpamById.get(m.id);

        const hydrated: ModelItem = {
          ...(regModel ?? {}),
          ...m,
          contextWindow: m.contextWindow ?? regModel?.contextWindow,
          maxTokens: m.maxTokens ?? regModel?.maxTokens,
        };

        const fallbackMeta = regModel ? preMeta : (preMeta ?? preReloadCpamFallback);
        const api = regMeta.api ?? reloadMeta.api ?? preMeta?.api ?? preReloadCpamFallback.api;
        const baseUrl = regMeta.baseUrl ?? reloadMeta.baseUrl ?? preMeta?.baseUrl ?? preReloadCpamFallback.baseUrl;
        const headers = regMeta.headers ?? reloadMeta.headers ?? fallbackMeta?.headers;
        const compat = regMeta.compat ?? reloadMeta.compat ?? fallbackMeta?.compat;

        if (api) (hydrated as any).api = api;
        else delete (hydrated as any).api;
        if (baseUrl) (hydrated as any).baseUrl = baseUrl;
        else delete (hydrated as any).baseUrl;
        if (headers !== undefined) (hydrated as any).headers = headers;
        if (compat !== undefined) (hydrated as any).compat = compat;

        hydratedCpamModels.push(hydrated);
      }

      models = [
        ...models.filter((m) => String(m.provider ?? "").toLowerCase() !== "cpam"),
        ...hydratedCpamModels,
      ];
    }
  } catch {
    /* si CLIProxy no responde, conservar models sin cambios */
  }

  // 3. Calibrar ventanas de contexto defensivas y tokens de salida seguros (inspirado en Joker/CPAM)
  for (const m of models) {
    if (m.id) {
      m.contextWindow = resolveRecommendedContextWindow(m.id, m.contextWindow, (m as any).provider);
      m.maxTokens = resolveSafeMaxTokens(m.maxTokens);
    }
  }

  // 4. Discover accounts / prefixes via accountCoordinator (con caché y single-flight)
  const prefixEmails = await accountCoordinator.getPrefixEmails();
  const tabs: ModelAccountTab[] = [];

  // Group prefixes found in model IDs
  const discoveredPrefixes = new Set<string>();
  for (const m of models) {
    const parts = m.id.split("/");
    if (parts.length > 1 && parts[0]) {
      discoveredPrefixes.add(parts[0].toLowerCase());
    }
  }

  for (const prefix of Array.from(discoveredPrefixes).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))) {
    const email = prefixEmails.get(prefix);
    tabs.push({
      id: prefix,
      title: prefix.toUpperCase(),
      email,
    });
  }

  // 5. Discover providers without prefixes, o proveedores como CPAM que también tienen modelos raíz sin prefijo
  const providerHasUnprefixed = new Set<string>();
  for (const m of models) {
    if (m.provider && !m.id.includes("/")) {
      providerHasUnprefixed.add(m.provider);
    }
  }

  for (const provider of Array.from(providerHasUnprefixed).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))) {
    // Si ya existe un tab con este id (por ejemplo si un prefijo coincide con un provider), evitar duplicado
    if (!tabs.some((t) => t.id.toLowerCase() === provider.toLowerCase())) {
      tabs.push({
        id: provider,
        title: provider.toUpperCase(),
      });
    }
  }

  // Leer modelThinkingLevels de settings.json para pasarlos al panel
  let configuredThinkingLevels: Record<string, string> = {};
  const activeSettingsFile = resolveSettingsFilePath();
  try {
    if (fs.existsSync(activeSettingsFile)) {
      const raw = fs.readFileSync(activeSettingsFile, "utf8");
      const parsed = JSON.parse(raw);
      if (parsed.modelThinkingLevels && typeof parsed.modelThinkingLevels === "object") {
        configuredThinkingLevels = parsed.modelThinkingLevels;
      }
    }
  } catch (err) {
    console.error(`[dc-models] Error leyendo settings.json (${activeSettingsFile}):`, err);
  }

  let panelRef: DcModelsPanel | undefined;

  await openDcModal<void>(ctx, {
    title: () => panelRef?.isShowingInfo() ? "Dc Studio - Info del Modelo" : "Dc Studio - Modelos",
    glyph: "⛩ ",
    frame: "double",
    paddingX: 0,
    width: "62%",
    maxHeight: "85%",
    scrollable: false,
    footer: (theme) => ({
      left: ` [Tab/←→] Panel   [↑/↓] Elegir   [Espacio] Info   [Enter] Aplicar`,
      right: `[ Enter aplicar ] `,
    }),
    onFooterRightClick: () => {
      panelRef?.applyCurrentSelection();
    },
    content: (done, theme, tui) => {
      const panel = new DcModelsPanel({
        theme,
        models,
        tabs,
        currentModelId: options.currentModelId ?? ctx.model?.id,
        currentThinkingLevel: options.currentThinkingLevel,
        modelThinkingLevels: configuredThinkingLevels,
        maxRows: () => Math.max(6, Math.min(24, Math.floor((tui.terminal.rows || 40) * 0.85) - 10)),
        onApply: async (selectedModel: ModelItem, effort?: string) => {
          done();
          try {
            const modelToApply: ModelItem = { ...selectedModel };
            if (
              !(modelToApply as any).api ||
              !(modelToApply as any).baseUrl ||
              (modelToApply as any).headers === undefined ||
              (modelToApply as any).compat === undefined
            ) {
              const regModel = await findRegistryModel(
                ctx,
                modelToApply.provider || "cpam",
                modelToApply.id,
              );
              applyMissingTransport(modelToApply, extractTransportMetadata(regModel));
            }

            const ok = await (pi as any).setModel(modelToApply);
            if (ok) {
              if (effort) {
                try {
                  pi.setThinkingLevel(effort as any);
                } catch {
                  /* ignore */
                }
              }

              // Guardar de forma persistente en settings.json
              persistDefaultModel(modelToApply, effort, (msg) => {
                dcNotifier.notify(ctx, "Error default", msg, "error");
              });

              let effectiveLvl: string | undefined;
              try {
                effectiveLvl = pi.getThinkingLevel();
              } catch {
                /* ignore */
              }
              const effText = effectiveLvl && effectiveLvl !== "off" ? ` [🧠 ${effectiveLvl}]` : "";
              const providerStr = modelToApply.provider ? `${modelToApply.provider}/` : "";
              dcNotifier.notify(
                ctx,
                "Modelo default",
                `${providerStr}${modelToApply.id}${effText}`,
                "info",
              );
            } else {
              dcNotifier.notify(ctx, "Error de modelo", `No se pudo activar ${modelToApply.id}`, "error");
            }
          } catch (e: any) {
            dcNotifier.notify(ctx, "Error", String(e?.message ?? e), "error");
          }
        },
        onCancel: () => done(),
        requestRender: () => tui.requestRender(),
      });
      panelRef = panel;
      return panel;
    },
  });
}

export default function dcModelsExtension(pi: ExtensionAPI): void {
  async function showModels(ctx: ExtensionContext): Promise<void> {
    if (!ctx.hasUI) {
      dcNotifier.notify(ctx, "DC Modelos", "dc-modelos necesita TUI (no hay UI en este modo).", "error");
      return;
    }
    await openModelsSelector(ctx, pi);
  }

  pi.registerCommand("dc-models", {
    description: "Selector de modelos (cuentas CLIProxy, modelos y esfuerzo de razonamiento). Usa '/dc-models reload' para purgar obsoletos y recargar en vivo desde CPAM.",
    handler: async (args, ctx) => {
      const trimmed = (args || "").trim().toLowerCase();
      if (trimmed === "reload" || trimmed === "refresh") {
        try {
          const res = await reloadLiveCliProxyModels({ persistToDisk: true });
          dcNotifier.notify(
            ctx,
            "Modelos CPAM",
            `Catálogo sincronizado: ${res.count} modelos activos (${res.removedCount} obsoletos eliminados, ${res.addedCount} nuevos).`,
            "info",
          );
        } catch (e: any) {
          dcNotifier.notify(ctx, "Error", `No se pudieron recargar los modelos: ${e?.message ?? e}`, "error");
        }
        return;
      }
      await showModels(ctx);
    },
  });

  try {
    pi.registerShortcut("alt+m" as never, {
      description: "Selector de modelos DC Studio",
      handler: async (ctx) => {
        await showModels(ctx);
      },
    });
  } catch {
    // Graceful fallback
  }
}

export {
  inferModelFamily,
  checkFamilyIndependence,
  type ModelFamily,
  type FamilyIndependenceResult,
} from "./core/dc-model-family.ts";
