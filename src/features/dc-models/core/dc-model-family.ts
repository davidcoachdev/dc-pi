/**
 * dc-model-family.ts — Inferencia Semántica de Familias Cognitivas de Modelos.
 *
 * Clasifica modelos y proveedores de IA en sus familias biológicas/arquitectónicas
 * subyacentes (Anthropic, OpenAI, Google, Meta, DeepSeek, etc.) para garantizar
 * independencia cognitiva real en competiciones de arena, revisiones adversariales
 * y validaciones cruzadas.
 */

export type ModelFamily =
  | "anthropic"
  | "openai"
  | "google"
  | "meta"
  | "deepseek"
  | "xai"
  | "qwen"
  | "mistral"
  | "moonshot"
  | "zhipu"
  | "unknown";

interface FamilyRule {
  family: ModelFamily;
  pattern: RegExp;
}

const FAMILY_PATTERNS: FamilyRule[] = [
  { family: "anthropic", pattern: /\b(?:anthropic|claude|opus|sonnet|haiku|fable)\b/i },
  { family: "openai", pattern: /\b(?:openai|codex|chatgpt\d*|gpt\d*[a-z]?|o1|o3|o4)\b/i },
  { family: "google", pattern: /\b(?:google|antigravity|gemini\d*|gemma\d*)\b/i },
  { family: "xai", pattern: /\b(?:xai|grok\d*)\b/i },
  { family: "deepseek", pattern: /\b(?:deepseek\d*|dsh)\b/i },
  { family: "qwen", pattern: /\bqwen\d*\b/i },
  { family: "mistral", pattern: /\b(?:mistral|mixtral|codestral)\d*\b/i },
  { family: "moonshot", pattern: /\b(?:moonshot|kimi\d*)\b/i },
  { family: "zhipu", pattern: /\b(?:zhipu|glm\d*)\b/i },
  { family: "meta", pattern: /\b(?:meta|llama\d*|codellama\d*)\b/i },
];

/**
 * Infiere la familia cognitiva del modelo analizando primero el modelId
 * y complementándolo con el provider en caso de proxys o wrappers.
 */
export function inferModelFamily(modelId: string, provider?: string): ModelFamily {
  const normalizedModel = (modelId || "").toLowerCase().replace(/[/_.-]+/g, " ");
  const normalizedProvider = (provider || "").toLowerCase().replace(/[/_.-]+/g, " ");

  // 1. Chequeo por identificador del modelo (más específico)
  for (const { family, pattern } of FAMILY_PATTERNS) {
    if (pattern.test(normalizedModel)) {
      return family;
    }
  }

  // 2. Chequeo por proveedor si no hubo coincidencia previa
  for (const { family, pattern } of FAMILY_PATTERNS) {
    if (pattern.test(normalizedProvider)) {
      return family;
    }
  }

  return "unknown";
}

export interface FamilyIndependenceResult {
  isIndependent: boolean;
  familyA: ModelFamily;
  familyB: ModelFamily;
  warning?: string;
}

/**
 * Valida si dos modelos pertenecen a familias cognitivas diferentes para
 * eliminar el sesgo de autor o sesgo inductivo compartido.
 */
export function checkFamilyIndependence(
  modelA: string,
  modelB: string,
  providerA?: string,
  providerB?: string
): FamilyIndependenceResult {
  const familyA = inferModelFamily(modelA, providerA);
  const familyB = inferModelFamily(modelB, providerB);

  const isIndependent = familyA !== familyB || familyA === "unknown";

  let warning: string | undefined;
  if (!isIndependent) {
    warning = `Ambos modelos pertenecen a la misma familia cognitiva (${familyA.toUpperCase()}). Se pierde la independencia cognitiva (sesgo inductivo compartido).`;
  }

  return {
    isIndependent,
    familyA,
    familyB,
    warning,
  };
}
