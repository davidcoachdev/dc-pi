/**
 * dc-model-calibration.ts — Calibración defensiva de ventanas de contexto,
 * límites de tokens de salida y niveles de reasoning effort para CLIProxyAPI/CPAM.
 *
 * Directiva 1 de DC Studio: Código puro de TypeScript, sin dependencias de Pi UI.
 */

export const DEFAULT_MAX_TOKENS = 16_384;
export const MAX_SAFE_OUTPUT_TOKENS = 65_536;

/**
 * Techos máximos seguros de contexto por familia de modelo para prevenir
 * timeouts de red, desbordes de buffer y fallos de streaming en CLIProxyAPI.
 *
 * NOTA DE CALIBRACIÓN DE INGENIERÍA DE CONTEXTO (Gemini / Antigravity):
 * Aunque Gemini 3.8 y Gemini 4 anuncian hasta 1.048.576 tokens de ventana teórica,
 * la investigación empírica en sistemas de agentes (Lost-in-the-Middle y "Dumb Zone")
 * demuestra que el razonamiento y la precisión en llamadas a herramientas comienzan
 * a degradarse (context rot) al superar los ~350.000 - 400.000 tokens acumulados.
 *
 * Calibramos la ventana útil efectiva de Gemini en 370.000 tokens para que Pi
 * ejecute la compactación y poda de memoria ANTES de entrar en la zona de degradación,
 * asegurando la máxima fiabilidad en tareas agenticas complejas.
 */
export const RECOMMENDED_CONTEXT_CAPS: Record<string, number> = {
  zerolimit: 1_000_000,
  gemini: 370_000,
  gpt: 272_000,
  codex: 272_000,
  openai: 272_000,
  claude: 200_000,
  // Anthropic auto-compacts 1M Claude models near ~367K tokens; with Pi's
  // reserveTokens = 16_384, 384_000 triggers compaction at 367_616 tokens.
  claude1m: 384_000,
  nvidia: 256_000,
  deepseek: 256_000,
  default: 128_000,
};

const CLAUDE_1M_MODEL_RE =
  /claude-(?:fable-5(?:-\d+)?|sonnet-5(?:-\d+)?|haiku-5-5|opus-4-(?:[6-9]|\d{2,3})|opus-5(?:-\d+)?)(?:\b|$)/i;

/** Returns true for Claude model IDs that support a 1M native context window. */
export function isClaude1mModel(modelId: string): boolean {
  return CLAUDE_1M_MODEL_RE.test(modelId);
}

/**
 * Resuelve la ventana de contexto recomendada y segura para un modelo.
 * Si el backend reporta un contexto mayor al techo seguro, se recorta al techo defensivo.
 */
export function resolveRecommendedContextWindow(modelId: string, reportedContext?: number, provider?: string): number {
  if (!modelId) return RECOMMENDED_CONTEXT_CAPS.default;

  const id = modelId.toLowerCase();
  const prov = (provider ?? "").toLowerCase();
  const hasReportedContext =
    typeof reportedContext === "number" && Number.isFinite(reportedContext) && reportedContext > 0;
  let recommendedCap = RECOMMENDED_CONTEXT_CAPS.default;

  if (
    id.includes("zerolimit") ||
    id.startsWith("zero-") ||
    id.includes("/zero-") ||
    id === "zero" ||
    prov.includes("zerolimit")
  ) {
    recommendedCap = RECOMMENDED_CONTEXT_CAPS.zerolimit;
  } else if (id.includes("gemini")) {
    recommendedCap = RECOMMENDED_CONTEXT_CAPS.gemini;
  } else if (id.includes("gpt") || id.includes("codex") || id.includes("openai")) {
    recommendedCap = RECOMMENDED_CONTEXT_CAPS.gpt;
  } else if (id.includes("claude")) {
    recommendedCap =
      isClaude1mModel(id) && hasReportedContext && reportedContext > RECOMMENDED_CONTEXT_CAPS.claude
        ? RECOMMENDED_CONTEXT_CAPS.claude1m
        : RECOMMENDED_CONTEXT_CAPS.claude;
  } else if (
    id.includes("nemotron") ||
    id.includes("nvidia") ||
    prov.includes("nvidia")
  ) {
    recommendedCap = RECOMMENDED_CONTEXT_CAPS.nvidia;
  } else if (
    id.includes("deepseek") ||
    prov.includes("deepseek")
  ) {
    recommendedCap = RECOMMENDED_CONTEXT_CAPS.deepseek;
  }

  if (hasReportedContext) {
    return Math.min(Math.floor(reportedContext), recommendedCap);
  }

  return recommendedCap;
}

/**
 * Resuelve el límite seguro de tokens de salida (maxTokens) sin exceder el cap defensivo.
 */
export function resolveSafeMaxTokens(reportedMaxTokens?: number): number {
  if (typeof reportedMaxTokens === "number" && Number.isFinite(reportedMaxTokens) && reportedMaxTokens > 0) {
    return Math.min(Math.floor(reportedMaxTokens), MAX_SAFE_OUTPUT_TOKENS);
  }
  return DEFAULT_MAX_TOKENS;
}

/**
 * Construye un mapa estricto de niveles de razonamiento (thinkingLevelMap)
 * a partir de los niveles reportados por el modelo en CLIProxyAPI (/v1/models?client_version=1).
 * Si un nivel no está soportado por el modelo, se asigna a null para evitar HTTP 400.
 *
 * Mapeo defensivo de "off":
 * En CLIProxyAPI, el valor compatible para desactivar reasoning en openai-completions es "none"
 * (enviar el literal "off" provoca error 400: 'level "off" not supported').
 * Asignar off: "none" permite que Pi mantenga "off" en su lista de niveles soportados (no lo filtre)
 * y que al aplicarse se envíe "none" desactivando el razonamiento sin error.
 */
export function buildStrictThinkingLevelMap(
  levels?: (string | { effort?: string })[],
  options: { allowOff?: boolean; isFixedReasoning?: boolean } = {},
): Record<string, string | null> {
  const allowOff = options.allowOff ?? !options.isFixedReasoning;
  const offVal = allowOff ? "none" : null;

  if (!levels || levels.length === 0) {
    return {
      off: offVal,
      minimal: null,
      low: "low",
      medium: "medium",
      high: "high",
      xhigh: null,
      max: null,
    };
  }

  const rawStrings = levels
    .map((lvl) => (typeof lvl === "string" ? lvl : lvl?.effort ?? "").toLowerCase())
    .filter(Boolean);

  const set = new Set(rawStrings);
  const hasMax = set.has("max") || set.has("ultra") || set.has("persistent");

  return {
    off: offVal,
    minimal: set.has("minimal") ? "minimal" : null,
    low: set.has("low") ? "low" : null,
    medium: set.has("medium") ? "medium" : null,
    high: set.has("high") ? "high" : null,
    xhigh: set.has("xhigh") ? "xhigh" : null,
    max: hasMax ? "max" : null,
  };
}
