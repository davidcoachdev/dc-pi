import * as fs from "node:fs";
import * as path from "node:path";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { openDcModal } from "../../ui/dc-modal.ts";
import { cliProxyClient } from "../../integrations/dc-cliproxy/dc-cliproxy-client.ts";
import { accountCoordinator } from "../../integrations/dc-cliproxy/dc-account-coordinator.ts";
import { fetchJson } from "../../integrations/dc-http/dc-fetch.ts";
import { dcNotifier } from "../../integrations/dc-notify/dc-notifier.ts";
import { getPiCodingAgentDir } from "../../core/dc-paths.ts";
import { DcQuotaPanel } from "./dc-quota-panel.ts";
import {
  type QuotaRow,
  type QuotaSection,
  normalizeCliProxyName,
} from "./dc-quota-types.ts";

export const ZEN_USAGE_URL = "https://opencode.ai/zen/go/v1/usage";
export const ZEN_API_USAGE_URL = "https://opencode.ai/api/usage";
export const MWAPI_USAGE_URL = "https://api.mwapi.dev/v1/usage";
export const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";

/**
 * Lee la clave de MWAPI desde models.json si existe.
 */
export function readMwapiApiKey(modelsPath?: string): string | null {
  try {
    const filePath = modelsPath || path.join(getPiCodingAgentDir(), "models.json");
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, "utf8");
    const data = JSON.parse(raw);
    const key = data?.providers?.mwapi?.apiKey;
    return typeof key === "string" && key.trim() ? key.trim() : null;
  } catch {
    return null;
  }
}

/**
 * Consulta la cuota y saldo de MWAPI.
 */
export async function fetchMwapiQuota(apiKey: string): Promise<QuotaSection> {
  const section: QuotaSection = { id: "mwapi", title: "[MWAPI]", rows: [] };
  try {
    const data: any = await fetchJson(MWAPI_USAGE_URL, {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "User-Agent": BROWSER_UA,
      },
      timeoutMs: 4000,
    });

    if (data && typeof data.remaining === "number") {
      const balance = Number(data.remaining);
      const unit = data.unit || "USD";
      // MWAPI es un saldo de billetera sin tope: no existe un porcentaje real.
      section.rows.push({
        label: `Saldo (${balance.toFixed(2)} ${unit})`,
        pctLeft: 0,
        noPercent: true,
        resetMs: null,
      });
    }

    if (Array.isArray(data?.model_stats)) {
      for (const m of data.model_stats) {
        if (!m || !m.model) continue;
        const totalTokens = Number(m.total_tokens || 0);
        const reqs = Number(m.requests || 0);
        const cost = Number(m.actual_cost || 0);
        const tokensStr = totalTokens >= 1_000_000
          ? `${(totalTokens / 1_000_000).toFixed(1)}M`
          : totalTokens >= 1_000
          ? `${(totalTokens / 1_000).toFixed(0)}k`
          : `${totalTokens}`;
        section.rows.push({
          label: `${m.model} (${reqs} reqs, ${tokensStr} tokens, $${cost.toFixed(2)})`,
          pctLeft: 0,
          noPercent: true,
          resetMs: null,
        });
      }
    }

    if (data?.error) {
      section.error = typeof data.error === "object" ? data.error.message : String(data.error);
    } else if (!section.rows.length) {
      section.error = "sin datos de uso";
    }
  } catch (err: any) {
    section.error = String(err?.message ?? err).slice(0, 80);
  }
  return section;
}

/**
 * Lee la clave de OpenCode Go / Zen desde <PI_CODING_AGENT_DIR>/auth.json (~/.pi/agent/auth.json).
 */
export function readPiAuthKey(authPath?: string): string | null {
  try {
    const filePath = authPath || path.join(getPiCodingAgentDir(), "auth.json");
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, "utf8");
    const auth = JSON.parse(raw) as Record<string, any>;
    return (
      auth["opencode-go"]?.key?.trim() ||
      auth["opencode"]?.key?.trim() ||
      auth["zen"]?.key?.trim() ||
      auth["opencode-go"]?.apiKey?.trim() ||
      null
    );
  } catch {
    return null;
  }
}

/**
 * Consulta la cuota o créditos de OpenCode Go (Zen).
 */
export async function fetchZenQuota(apiKey: string): Promise<QuotaSection> {
  const section: QuotaSection = { id: "zen", title: "[OpenCode Go]", rows: [] };
  try {
    let data: any = null;
    try {
      data = await fetchJson(ZEN_API_USAGE_URL, {
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "User-Agent": BROWSER_UA,
        },
        timeoutMs: 4000,
      });
    } catch {
      data = await fetchJson(ZEN_USAGE_URL, {
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "User-Agent": BROWSER_UA,
        },
        timeoutMs: 4000,
      });
    }

    if (data && (typeof data.balance === "number" || typeof data.credits === "number")) {
      const balance = data.balance ?? data.credits ?? 0;
      const limit = typeof data.limit === "number" && data.limit > 0 ? data.limit : 100;
      const pctLeft = limit > 0 ? Math.max(0, Math.min(100, Math.round((balance / limit) * 100))) : balance;
      section.rows.push({
        label: "Credits / Balance",
        pctLeft,
        resetMs: null,
      });
    }

    if (data?.usage && typeof data.usage === "object") {
      const windows: Array<[string, string]> = [
        ["rolling", "Five-hour"],
        ["weekly", "Weekly"],
        ["monthly", "Monthly"],
      ];
      for (const [key, label] of windows) {
        const w = data.usage[key];
        if (!w) continue;
        const used = Number(w.percent ?? 0);
        const resetMs = w.resetsAt ? Date.parse(w.resetsAt) - Date.now() : null;
        section.rows.push({ label, pctLeft: Math.max(0, 100 - used), resetMs });
      }
    }

    if (data?.error) {
      section.error = typeof data.error === "object" ? data.error.message : String(data.error);
    } else if (!section.rows.length) {
      section.error = "sin ventanas de uso o balance";
    }
  } catch (err: any) {
    section.error = String(err?.message ?? err).slice(0, 80);
  }
  return section;
}

function parseBody<T>(body: unknown): T | null {
  if (typeof body === "string") {
    try {
      return JSON.parse(body) as T;
    } catch {
      return null;
    }
  }
  return body as T;
}

/** Consulta cuotas de Google Antigravity a través de CLIProxy management API. */
async function fetchAntigravityRows(
  authIndex: string,
  prefix: string,
): Promise<QuotaRow[]> {
  const urls = [
    "https://daily-cloudcode-pa.googleapis.com/v1internal:retrieveUserQuotaSummary",
    "https://daily-cloudcode-pa.sandbox.googleapis.com/v1internal:retrieveUserQuotaSummary",
    "https://cloudcode-pa.googleapis.com/v1internal:retrieveUserQuotaSummary",
  ];
  for (const url of urls) {
    try {
      const r = await cliProxyClient.postManagementApiCall<{ body?: unknown }>({
        authIndex,
        method: "POST",
        url,
        header: {
          Authorization: "Bearer $TOKEN$",
          "Content-Type": "application/json",
          "User-Agent": "antigravity/cli/1.0.13",
        },
        data: JSON.stringify({ project: "aicode-consumers" }),
      });
      const body = parseBody<{
        groups?: Array<{
          displayName?: string;
          buckets?: Array<{
            bucketId?: string;
            window?: string;
            remainingFraction?: number;
            resetTime?: string;
          }>;
        }>;
      }>(r?.body);

      if (!body?.groups?.length) continue;
      const rows: QuotaRow[] = [];
      for (const group of body.groups) {
        const g = group.displayName ?? "";
        for (const b of group.buckets ?? []) {
          const low = g.toLowerCase();
          const family =
            low.includes("claude") || b.bucketId?.startsWith("3p")
              ? "Claude"
              : low.includes("gemini") || b.bucketId?.startsWith("gemini")
              ? "Gemini"
              : g;
          const five = b.window === "5h";
          rows.push({
            label: normalizeCliProxyName(`${family} (${five ? "5h" : "Weekly"})`, ""),
            pctLeft: Math.max(0, Math.min(100, Math.round((b.remainingFraction ?? 1) * 1000) / 10)),
            resetMs: b.resetTime ? Date.parse(b.resetTime) - Date.now() : null,
          });
        }
      }
      void prefix;

      // Si el grupo incluye Claude/GPT pero no expone Gemini explícitamente (Antigravity quota pool compartido),
      // duplicar filas bajo la etiqueta Gemini para visibilidad clara del usuario
      const hasClaude = rows.some((r) => r.label.toLowerCase().includes("claude"));
      const hasGemini = rows.some((r) => r.label.toLowerCase().includes("gemini"));
      if (hasClaude && !hasGemini) {
        const claudeRows = rows.filter((r) => r.label.toLowerCase().includes("claude"));
        for (const cr of claudeRows) {
          rows.push({
            label: cr.label.replace(/Claude/i, "Gemini"),
            pctLeft: cr.pctLeft,
            resetMs: cr.resetMs,
          });
        }
      }

      if (rows.length) return rows;
    } catch {
      /* probar siguiente URL */
    }
  }
  throw new Error("antigravity sin respuesta");
}

/** Consulta cuotas y resets de OpenAI Codex / ChatGPT a través de CLIProxy management API. */
async function fetchCodexData(
  authIndex: string,
  chatgptAccountId?: string,
): Promise<{ rows: QuotaRow[]; resetCredits: number | null; limitReached: boolean }> {
  const headers: Record<string, string> = {
    Authorization: "Bearer $TOKEN$",
    "Content-Type": "application/json",
    "OpenAI-Beta": "codex-1",
    Originator: "Codex Desktop",
    "User-Agent": "codex-tui/0.149.1 (Mac OS 26.5.2; arm64)",
  };
  if (chatgptAccountId) headers["Chatgpt-Account-Id"] = chatgptAccountId;

  const r = await cliProxyClient.postManagementApiCall<{ body?: unknown }>({
    authIndex,
    method: "GET",
    url: "https://chatgpt.com/backend-api/wham/usage",
    header: headers,
  });

  const body = parseBody<{
    rate_limit?: {
      primary_window?: { used_percent?: number; reset_at?: number };
      secondary_window?: { used_percent?: number; reset_at?: number };
      limit_reached?: boolean;
    };
    rate_limit_reset_credits?: {
      available_count?: number;
    };
  }>(r?.body);

  const rows: QuotaRow[] = [];
  const pw = body?.rate_limit?.primary_window;
  if (pw) {
    rows.push({
      label: "Primary (Five-hour)",
      pctLeft: Math.max(0, Math.min(100, 100 - (pw.used_percent ?? 0))),
      resetMs: pw.reset_at ? pw.reset_at * 1000 - Date.now() : null,
    });
  }
  const sw = body?.rate_limit?.secondary_window;
  if (sw) {
    rows.push({
      label: "Weekly",
      pctLeft: Math.max(0, Math.min(100, 100 - (sw.used_percent ?? 0))),
      resetMs: sw.reset_at ? sw.reset_at * 1000 - Date.now() : null,
    });
  }

  const resetCredits = typeof body?.rate_limit_reset_credits?.available_count === "number"
    ? body.rate_limit_reset_credits.available_count
    : null;
  const limitReached = Boolean(body?.rate_limit?.limit_reached);

  if (!rows.length) throw new Error("wham sin ventanas");
  return { rows, resetCredits, limitReached };
}

/** Extrae filas de cuota de Claude leyendo señales unificadas de rate limit desde CLIProxy management API. */
async function fetchClaudeRows(
  authIndex: string,
  prefix: string,
  rawMeta?: Record<string, unknown>,
): Promise<QuotaRow[]> {
  let signals = (rawMeta?.quota as any)?.signals as Record<string, string> | undefined;

  if (!signals || Object.keys(signals).length === 0) {
    try {
      const data = await cliProxyClient.getAuthFiles();
      const f = (data.files || []).find(
        (x: any) => x.auth_index === authIndex || (x.id && x.id.includes("claude")),
      ) as any;
      if (f?.quota?.signals) {
        signals = f.quota.signals;
      }
    } catch {
      /* ignore */
    }
  }

  const rows: QuotaRow[] = [];
  if (signals) {
    const util5h = signals["Anthropic-Ratelimit-Unified-5h-Utilization"];
    const reset5h = signals["Anthropic-Ratelimit-Unified-5h-Reset"];
    const util7d = signals["Anthropic-Ratelimit-Unified-7d-Utilization"];
    const reset7d = signals["Anthropic-Ratelimit-Unified-7d-Reset"];

    if (util5h !== undefined) {
      const remainingPct = Math.max(0, Math.min(100, Math.round((1 - parseFloat(util5h)) * 1000) / 10));
      rows.push({
        label: normalizeCliProxyName("Claude 5h", prefix),
        pctLeft: remainingPct,
        resetMs: reset5h ? parseInt(reset5h, 10) * 1000 - Date.now() : null,
      });
    }

    if (util7d !== undefined) {
      const remainingPct = Math.max(0, Math.min(100, Math.round((1 - parseFloat(util7d)) * 1000) / 10));
      rows.push({
        label: normalizeCliProxyName("Claude Weekly", prefix),
        pctLeft: remainingPct,
        resetMs: reset7d ? parseInt(reset7d, 10) * 1000 - Date.now() : null,
      });
    }
  }

  return rows;
}

/** Consulta opcional al bridge local de cuotas :8325 */
export async function fetchBridgeQuota(prefix: string): Promise<QuotaRow[] | null> {
  try {
    const res = await fetchJson(`http://127.0.0.1:8325/quota/${encodeURIComponent(prefix)}`, {
      timeoutMs: 1500,
    });
    const d = res as {
      version?: string;
      entries?: Array<{
        kind?: string;
        label?: string;
        name?: string;
        percentRemaining?: number;
        resetTimeIso?: string;
      }>;
    };
    if (!Array.isArray(d?.entries) || d.entries.length === 0) return null;
    const isDirectPercentPayload = d.version === "quota-v1";
    const rows = d.entries.map((e) => {
      const rawPct = e.percentRemaining ?? 0;
      const isDirectPercent = isDirectPercentPayload || e.kind === "percent";
      const pct = !isDirectPercent && rawPct > 0 && rawPct <= 1 ? rawPct * 100 : rawPct;
      const pctLeft = Math.max(0, Math.min(100, Math.round(pct * 10) / 10));
      return {
        label: normalizeCliProxyName(e.label || e.name || "Quota", prefix),
        pctLeft,
        resetMs: e.resetTimeIso ? Date.parse(e.resetTimeIso) - Date.now() : null,
      };
    });

    // Si la respuesta del bridge contiene entradas de Claude pero ninguna de Gemini (típico de Antigravity compartido),
    // reflejar de forma transparente la cuota compartida solo si el prefijo NO es una cuenta pura de Claude (como ap-01)
    const hasClaude = rows.some((r) => r.label.toLowerCase().includes("claude"));
    const hasGemini = rows.some((r) => r.label.toLowerCase().includes("gemini"));
    const isPureClaudeAccount = prefix.toLowerCase().startsWith("ap");

    if (hasClaude && !hasGemini && !isPureClaudeAccount) {
      const claudeRows = rows.filter((r) => r.label.toLowerCase().includes("claude"));
      for (const cr of claudeRows) {
        rows.push({
          label: cr.label.replace(/Claude/i, "Gemini"),
          pctLeft: cr.pctLeft,
          resetMs: cr.resetMs,
        });
      }
    }

    return rows;
  } catch {
    return null;
  }
}

/**
 * Consulta las filas de cuota para una cuenta específica:
 * 1. Intenta bridge local :8325 si responde con datos.
 * 2. Si no responde o está caído, hace fallback directo a CLIProxy management API.
 * Usa accountCoordinator.getCachedQuota con deduplicación y TTL de 15s.
 */
export async function fetchAccountQuotaRows(
  prefix: string,
  forceRefresh = false,
  metadataHint?: any,
): Promise<QuotaRow[] | null> {
  const normPrefix = prefix.toLowerCase();
  return accountCoordinator.getCachedQuota(
    normPrefix,
    async () => {
      // 1. Intentar bridge local si está disponible
      try {
        const bridgeRows = await fetchBridgeQuota(normPrefix);
        if (bridgeRows && bridgeRows.length > 0) {
          return bridgeRows;
        }
      } catch {
        /* fallback directo */
      }

      // 2. Fallback directo a CLIProxy Management API
      let meta = metadataHint;
      if (!meta) {
        const accounts = await accountCoordinator.getAccounts(forceRefresh);
        meta = accounts.get(normPrefix);
      }
      if (!meta || meta.disabled) return [];

      const raw = meta.raw ?? {};
      const authIndex = meta.authIndex ?? raw.auth_index ?? "";
      if (!authIndex) return [];

      const provider = (meta.provider ?? raw.provider ?? "").toLowerCase();
      if (provider === "antigravity") {
        return await fetchAntigravityRows(authIndex, normPrefix);
      } else if (provider === "codex") {
        const chatgptAccountId = raw.id_token?.chatgpt_account_id;
        const codexRes = await fetchCodexData(authIndex, chatgptAccountId);
        return codexRes.rows;
      } else if (provider === "claude" || provider === "anthropic") {
        return await fetchClaudeRows(authIndex, normPrefix, raw);
      }
      return [];
    },
    forceRefresh,
  );
}

/** Consulta las secciones de cuentas de CLIProxy */
export async function fetchCliProxySections(forceRefresh = false): Promise<QuotaSection[]> {
  if (!cliProxyClient.hasManagementKey()) {
    return [
      {
        id: "cliproxy-no-key",
        title: "[CLIProxy]",
        rows: [],
        error: "falta la key: guardala en ~/.config/cliproxy/mgmt-key o export CLIPROXY_MGMT_KEY",
      },
    ];
  }

  let accounts: Map<string, any>;
  try {
    accounts = await accountCoordinator.getAccounts(forceRefresh);
  } catch (e: any) {
    return [
      {
        id: "cliproxy-offline",
        title: "[CLIProxy]",
        rows: [],
        error: `no conecta al :8317 (${String(e?.message ?? e).slice(0, 70)})`,
      },
    ];
  }

  const accountList = Array.from(accounts.values()).filter((a) => !a.disabled);

  const discovered = await Promise.all(
    accountList.map(async (a: any) => {
      const prefix = a.prefix.toLowerCase();
      const provider = (a.provider ?? a.raw?.provider ?? "").toLowerCase();
      const raw = a.raw ?? {};
      const chatgptAccountId = raw.id_token?.chatgpt_account_id;
      const email = a.email ?? raw.id_token?.email;
      const authIndex = a.authIndex ?? raw.auth_index ?? "";

      const section: QuotaSection = {
        id: `cliproxy-${prefix}`,
        title: email ? `[${prefix.toUpperCase()} - ${email}]` : `[${prefix.toUpperCase()}]`,
        rows: [],
      };

      try {
        const rows = await fetchAccountQuotaRows(prefix, forceRefresh, a);
        if (rows && rows.length > 0) {
          section.rows = rows;
          if (provider === "codex") {
            if (raw.id_token?.chatgpt_subscription_active_until) {
              section.resetRenewalDate = raw.id_token.chatgpt_subscription_active_until;
            }
          }
        } else if (!authIndex) {
          section.error = `sin auth_index para ${prefix}`;
        } else {
          section.error = `sin cuotas registradas para ${prefix}`;
        }
      } catch (e: any) {
        section.error = String(e?.message ?? e).slice(0, 80);
      }

      return section;
    }),
  );

  return (discovered.filter(Boolean) as QuotaSection[])
    .filter((x) => x.rows.length || x.error)
    .sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }));
}

/** Fetch live quotas across OpenCode Go, MWAPI, and CLIProxy accounts. */
export async function fetchAllQuotas(forceRefresh = false): Promise<QuotaSection[]> {
  const [zenRes, cliproxyRes, mwapiRes] = await Promise.allSettled([
    (async () => {
      const key = readPiAuthKey();
      if (!key) {
        return {
          id: "zen",
          title: "[OpenCode Go]",
          rows: [],
          error: "sin key en auth.json",
        } as QuotaSection;
      }
      return fetchZenQuota(key);
    })(),
    fetchCliProxySections(forceRefresh),
    (async () => {
      const key = readMwapiApiKey();
      if (!key) return null;
      return fetchMwapiQuota(key);
    })(),
  ]);

  const sections: QuotaSection[] = [];

  if (cliproxyRes.status === "fulfilled") {
    sections.push(...cliproxyRes.value);
  } else {
    sections.push({
      id: "cliproxy",
      title: "[CLIProxy]",
      rows: [],
      error: String(cliproxyRes.reason?.message ?? cliproxyRes.reason).slice(0, 90),
    });
  }

  if (zenRes.status === "fulfilled") {
    sections.push(zenRes.value);
  } else {
    sections.push({
      id: "zen",
      title: "[OpenCode Go]",
      rows: [],
      error: String(zenRes.reason?.message ?? zenRes.reason).slice(0, 90),
    });
  }

  if (mwapiRes.status === "fulfilled" && mwapiRes.value) {
    sections.push(mwapiRes.value);
  }

  // Ordenar: primero las que tienen cuotas válidas sin error, y luego alfabético
  return sections
    .filter((x) => x.rows.length > 0 || x.error)
    .sort((a, b) => {
      const aErr = Boolean(a.error);
      const bErr = Boolean(b.error);
      if (aErr !== bErr) return aErr ? 1 : -1;
      return a.id.localeCompare(b.id, undefined, { numeric: true });
    });
}

/**
 * Open the DC Studio Token Quota monitor in a 2-panel modal.
 * Opens instantly without blocking on network requests, rendering
 * a responsive skeleton while fetchAllQuotas resolves in the background.
 */
export async function openQuotaViewer(ctx: ExtensionContext): Promise<void> {
  let panelRef: DcQuotaPanel | undefined;

  const loadQuotas = async (panel?: DcQuotaPanel, forceRefresh = false) => {
    try {
      if (forceRefresh) {
        accountCoordinator.invalidateAll();
      }
      const data = await fetchAllQuotas(forceRefresh);
      panel?.setSections(data);
    } catch (err: any) {
      panel?.setSections([
        {
          id: "error",
          title: "Error al consultar cuotas",
          rows: [],
          error: String(err?.message ?? err),
        },
      ]);
    }
  };

  await openDcModal<void>(ctx, {
    title: "Dc Studio - Cuotas",
    glyph: "⛩ ",
    frame: "double",
    paddingX: 0,
    width: "55%",
    maxHeight: "82%",
    footer: () => panelRef?.getFooterInfo() ?? {
      left: "  Cargando cuotas...",
      right: "[ Refrescando... ]  ",
    },
    onFooterRightClick: async () => {
      if (panelRef) {
        panelRef.setLoading(true);
        await loadQuotas(panelRef, true);
        dcNotifier.notify(ctx, "Cuotas", "Cuotas actualizadas en vivo", "info");
      }
    },
    onReload: async () => {
      if (panelRef) {
        panelRef.setLoading(true);
        await loadQuotas(panelRef, true);
        dcNotifier.notify(ctx, "Cuotas", "Cuotas actualizadas en vivo", "info");
      }
    },
    onClose: () => {
      panelRef?.destroy();
    },
    content: (done, theme, tui) => {
      const panel = new DcQuotaPanel({
        theme,
        loading: true,
        currentModelId: ctx.model?.id,
        currentModelProvider: ctx.model?.provider ? String(ctx.model.provider) : undefined,
        onRefresh: async () => {
          await loadQuotas(panel, true);
          tui.requestRender();
        },
        requestRender: () => tui.requestRender(),
      });
      panelRef = panel;

      // Iniciar carga en segundo plano
      void loadQuotas(panel, false).then(() => {
        tui.requestRender();
      });

      return panel;
    },
  });
}

export default function dcQuotaExtension(pi: ExtensionAPI): void {
  async function showQuota(ctx: ExtensionContext): Promise<void> {
    if (!ctx.hasUI) {
      dcNotifier.notify(ctx, "DC Cuotas", "dc-quota necesita TUI (no hay UI en este modo).", "error");
      return;
    }
    await openQuotaViewer(ctx);
  }

  pi.registerCommand("dc-quota", {
    description: "Monitor de cuotas de tokens, límites y tiempos de reset (CLIProxy)",
    handler: async (_args, ctx) => {
      await showQuota(ctx);
    },
  });

  try {
    pi.registerShortcut("alt+shift+q" as never, {
      description: "Monitor de cuotas de tokens (DC Studio)",
      handler: async (ctx) => {
        await showQuota(ctx);
      },
    });
  } catch {
    // Graceful fallback
  }
}
