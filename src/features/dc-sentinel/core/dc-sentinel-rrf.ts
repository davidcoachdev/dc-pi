/**
 * Módulo de Fusión de Rangos Recíprocos (RRF) y Álgebra Vectorial para DC Sentinel.
 * 100% puro JavaScript/TypeScript, cero dependencias C compiladas, resistente a fallos.
 */

export const DEFAULT_RRF_K = 60;
export const DEFAULT_EMBEDDING_ENDPOINT = "http://127.0.0.1:8000/v1/embeddings";
export const DEFAULT_CIRCUIT_BREAKER_COOLDOWN_MS = 30_000;
export const DEFAULT_EMBEDDING_TIMEOUT_MS = 350;

/**
 * Calcula la similitud de cosenos entre dos vectores de punto flotante.
 * Retorna un valor en el rango [-1.0, 1.0]. Retorna 0 si los vectores no coinciden en dimensión o son nulos.
 */
export function cosineSimilarity(
  a: number[] | Float32Array,
  b: number[] | Float32Array,
): number {
  if (!a || !b || a.length !== b.length || a.length === 0) {
    return 0;
  }

  let dotProduct = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < a.length; i++) {
    const valA = a[i]!;
    const valB = b[i]!;
    dotProduct += valA * valB;
    normA += valA * valA;
    normB += valB * valB;
  }

  if (normA === 0 || normB === 0) {
    return 0;
  }

  return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
}

/**
 * Normaliza un vector L2 (vector unitario).
 */
export function normalizeVector(vec: number[]): number[] {
  if (!vec || vec.length === 0) return [];
  let sumSq = 0;
  for (let i = 0; i < vec.length; i++) {
    sumSq += vec[i]! * vec[i]!;
  }
  const norm = Math.sqrt(sumSq);
  if (norm === 0) return vec.slice();
  return vec.map((v) => v / norm);
}

export interface RankedList<T> {
  items: T[];
  weight?: number;
  name?: string;
}

export interface FusedItem<T> {
  item: T;
  rrfScore: number;
  ranks: Record<string, number>;
}

/**
 * Aplica el algoritmo de Fusión de Rangos Recíprocos (RRF):
 * RRF(d) = sum_m [ weight_m / (k + rank_m(d)) ]
 * k = constante de suavizado (por defecto 60).
 */
export function reciprocalRankFusion<T>(
  rankedLists: RankedList<T>[],
  keyFn: (item: T) => string | number,
  k: number = DEFAULT_RRF_K,
): FusedItem<T>[] {
  const scores = new Map<string | number, { item: T; score: number; ranks: Record<string, number> }>();

  for (const [listIdx, list] of rankedLists.entries()) {
    const weight = list.weight ?? 1.0;
    const listName = list.name || `source_${listIdx}`;

    for (let rank = 0; rank < list.items.length; rank++) {
      const item = list.items[rank]!;
      const key = keyFn(item);
      const contribution = weight / (k + rank + 1);

      const existing = scores.get(key);
      if (existing) {
        existing.score += contribution;
        existing.ranks[listName] = rank + 1;
      } else {
        scores.set(key, {
          item,
          score: contribution,
          ranks: { [listName]: rank + 1 },
        });
      }
    }
  }

  const result: FusedItem<T>[] = [];
  for (const entry of scores.values()) {
    result.push({
      item: entry.item,
      rrfScore: entry.score,
      ranks: entry.ranks,
    });
  }

  // Ordenar de mayor a menor RRF Score
  result.sort((a, b) => b.rrfScore - a.rrfScore);
  return result;
}

/**
 * Circuit Breaker para el servicio de embeddings.
 * Evita llamadas bloqueantes si el servicio local (e.g. E5 en port 8000) está apagado o falla.
 */
export class EmbeddingCircuitBreaker {
  private failureCount = 0;
  private lastFailureTime = 0;
  private state: "CLOSED" | "OPEN" | "HALF_OPEN" = "CLOSED";

  constructor(
    private readonly threshold = 2,
    private readonly cooldownMs = DEFAULT_CIRCUIT_BREAKER_COOLDOWN_MS,
  ) {}

  canAttempt(): boolean {
    if (this.state === "CLOSED") return true;
    if (this.state === "OPEN") {
      const elapsed = Date.now() - this.lastFailureTime;
      if (elapsed > this.cooldownMs) {
        this.state = "HALF_OPEN";
        return true;
      }
      return false;
    }
    // HALF_OPEN: permite 1 intento de prueba
    return true;
  }

  recordSuccess(): void {
    this.failureCount = 0;
    this.state = "CLOSED";
  }

  recordFailure(): void {
    this.failureCount++;
    this.lastFailureTime = Date.now();
    if (this.failureCount >= this.threshold) {
      this.state = "OPEN";
    }
  }

  getState(): "CLOSED" | "OPEN" | "HALF_OPEN" {
    return this.state;
  }

  reset(): void {
    this.failureCount = 0;
    this.lastFailureTime = 0;
    this.state = "CLOSED";
  }
}

export const globalEmbeddingCircuitBreaker = new EmbeddingCircuitBreaker();

/**
 * Cliente HTTP desacoplado y resiliente para consultar embeddings locales (E5 o similar).
 * Timeout agresivo de 350ms para no demorar el Pre-Flight Recall.
 */
export async function fetchLocalEmbedding(
  text: string,
  options: {
    endpoint?: string;
    timeoutMs?: number;
    circuitBreaker?: EmbeddingCircuitBreaker;
    fetchFn?: typeof fetch;
  } = {},
): Promise<number[] | null> {
  const cb = options.circuitBreaker || globalEmbeddingCircuitBreaker;
  if (!cb.canAttempt()) {
    return null;
  }

  const endpoint = options.endpoint || DEFAULT_EMBEDDING_ENDPOINT;
  const timeoutMs = options.timeoutMs || DEFAULT_EMBEDDING_TIMEOUT_MS;
  const doFetch = options.fetchFn || globalThis.fetch;

  if (typeof doFetch !== "function") {
    return null;
  }

  try {
    const res = await doFetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ input: text }),
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!res.ok) {
      cb.recordFailure();
      return null;
    }

    const data = await res.json() as any;
    let embedding: number[] | undefined;

    if (Array.isArray(data.embedding)) {
      embedding = data.embedding;
    } else if (Array.isArray(data.data) && Array.isArray(data.data[0]?.embedding)) {
      embedding = data.data[0].embedding;
    } else if (Array.isArray(data.embeddings) && Array.isArray(data.embeddings[0])) {
      embedding = data.embeddings[0];
    }

    if (Array.isArray(embedding) && embedding.length > 0 && typeof embedding[0] === "number") {
      cb.recordSuccess();
      return normalizeVector(embedding);
    }

    cb.recordFailure();
    return null;
  } catch {
    cb.recordFailure();
    return null;
  }
}
