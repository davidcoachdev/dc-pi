import { describe, it } from "node:test";
import * as assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { SentinelDatabase } from "../src/features/dc-sentinel/core/dc-sentinel-db.ts";
import {
  cosineSimilarity,
  normalizeVector,
  reciprocalRankFusion,
  EmbeddingCircuitBreaker,
  fetchLocalEmbedding,
} from "../src/features/dc-sentinel/core/dc-sentinel-rrf.ts";
import { performHybridRecall } from "../src/features/dc-sentinel/core/dc-sentinel-recall.ts";

describe("DC-Sentinel RRF & Hybrid Search Engine", () => {
  it("calcula similitud de cosenos y normalización vectorial con precisión matemática", () => {
    const v1 = [1, 0, 0];
    const v2 = [1, 0, 0];
    const v3 = [0, 1, 0];
    const v4 = [-1, 0, 0];

    assert.equal(Math.round(cosineSimilarity(v1, v2) * 1000) / 1000, 1.0);
    assert.equal(cosineSimilarity(v1, v3), 0.0);
    assert.equal(Math.round(cosineSimilarity(v1, v4) * 1000) / 1000, -1.0);

    // Vectores de dimensión distinta o vacíos deben dar 0 de forma segura
    assert.equal(cosineSimilarity([1, 2], [1, 2, 3]), 0);
    assert.equal(cosineSimilarity([], []), 0);

    // Normalización L2
    const norm = normalizeVector([3, 4]); // Magnitud 5 -> [0.6, 0.8]
    assert.equal(Math.round(norm[0] * 10) / 10, 0.6);
    assert.equal(Math.round(norm[1] * 10) / 10, 0.8);
  });

  it("fusiona rankings independientes mediante Reciprocal Rank Fusion (k=60)", () => {
    // Lista A (lexical): doc1 (rank 1), doc2 (rank 2), doc3 (rank 3)
    // Lista B (semantic): doc2 (rank 1), doc1 (rank 2), doc4 (rank 3)
    const fused = reciprocalRankFusion(
      [
        { items: [{ id: "doc1" }, { id: "doc2" }, { id: "doc3" }], weight: 1.0, name: "lex" },
        { items: [{ id: "doc2" }, { id: "doc1" }, { id: "doc4" }], weight: 1.0, name: "sem" },
      ],
      (i) => i.id,
      60,
    );

    // doc1 score: 1/(60+1) + 1/(60+2) = 1/61 + 1/62 = 0.016393 + 0.016129 = 0.032522
    // doc2 score: 1/(60+2) + 1/(60+1) = 0.032522 (empate técnico de contribuciones)
    // doc3 score: 1/(60+3) = 1/63 = 0.015873
    // doc4 score: 1/(60+3) = 1/63 = 0.015873
    assert.equal(fused.length, 4);
    assert.ok(fused[0].item.id === "doc1" || fused[0].item.id === "doc2");
    assert.ok(fused[1].item.id === "doc1" || fused[1].item.id === "doc2");
    assert.ok(fused[0].rrfScore > fused[2].rrfScore);
    assert.ok(fused[1].rrfScore > fused[2].rrfScore);
  });

  it("EmbeddingCircuitBreaker frena llamadas tras fallos repetidos y se recupera en cooldown", () => {
    const cb = new EmbeddingCircuitBreaker(2, 50); // umbral 2, cooldown 50ms
    assert.equal(cb.getState(), "CLOSED");
    assert.equal(cb.canAttempt(), true);

    cb.recordFailure();
    assert.equal(cb.getState(), "CLOSED");
    assert.equal(cb.canAttempt(), true);

    cb.recordFailure(); // Segundo fallo -> OPEN
    assert.equal(cb.getState(), "OPEN");
    assert.equal(cb.canAttempt(), false, "Debe rechazar llamadas inmediatas mientras esté OPEN");

    // Simular paso del tiempo
    return new Promise<void>((resolve) => {
      setTimeout(() => {
        assert.equal(cb.canAttempt(), true, "Tras el cooldown debe permitir intento de prueba");
        assert.equal(cb.getState(), "HALF_OPEN");

        cb.recordSuccess();
        assert.equal(cb.getState(), "CLOSED");
        assert.equal(cb.canAttempt(), true);
        resolve();
      }, 70);
    });
  });

  it("almacena y busca vectores por similitud coseno en SQLite sin dependencias C", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rrf-test-"));
    const db = new SentinelDatabase("test-proj", tmp);

    try {
      const n1 = db.saveNote({
        project: "test-proj",
        type: "decision",
        glyph: "⚖",
        title: "Motor de Autenticación OAuth",
        content: "Tokens y scopes OAuth2.",
      });

      const n2 = db.saveNote({
        project: "test-proj",
        type: "bugfix",
        glyph: "●",
        title: "Fix de Renderizado de Botones",
        content: "Estilos CSS de botones.",
      });

      // Guardar embeddings (3 dimensiones simplificadas)
      const embAuth = normalizeVector([0.9, 0.1, 0.0]);
      const embCss = normalizeVector([0.0, 0.1, 0.9]);

      db.saveNoteEmbedding(n1.id!, embAuth);
      db.saveNoteEmbedding(n2.id!, embCss);

      // Verificar que getNoteEmbedding recupera el array
      const retrieved = db.getNoteEmbedding(n1.id!);
      assert.ok(retrieved);
      assert.equal(retrieved.length, 3);
      assert.equal(Math.round(retrieved[0] * 10) / 10, Math.round(embAuth[0] * 10) / 10);

      // Búsqueda vectorial con query afín a OAuth: [0.85, 0.15, 0.0]
      const queryEmb = normalizeVector([0.85, 0.15, 0.0]);
      const vectorResults = db.searchNotesVector(queryEmb, {
        minSimilarity: 0.70,
        project: "test-proj",
      });

      assert.equal(vectorResults.length, 1);
      assert.equal(vectorResults[0].note.id, n1.id);
      assert.ok(vectorResults[0].similarity > 0.95);
    } finally {
      db.close();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("performHybridRecall degrada grácilmente a FTS5 si el servicio de embeddings no responde", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rrf-test-"));
    const db = new SentinelDatabase("test-proj", tmp);

    try {
      db.saveNote({
        project: "test-proj",
        type: "discovery",
        glyph: "○",
        title: "Optimización de Consultas SQL",
        content: "Indices compuestos en SQLite reducen latencia.",
      });
    } finally {
      db.close();
    }

    // Endpoint inalcanzable intencional para verificar degradación
    const recall = await performHybridRecall("Optimización de Consultas", {
      cwd: tmp,
      projectName: "test-proj",
      embeddingEndpoint: "http://127.0.0.1:59999/unreachable", // puerto no en uso
    });

    // Debe devolver el resultado mediante FTS5 sin colapsar ni demorar
    assert.ok(recall.items.length >= 1);
    assert.equal(recall.items[0].title, "Optimización de Consultas SQL");
    assert.ok(recall.formattedBlock?.includes("Optimización de Consultas SQL"));

    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it("performHybridRecall fusiona semántica vectorial con FTS5 cuando se inyecta embedding", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rrf-test-"));
    const db = new SentinelDatabase("test-proj", tmp);
    let noteId: number;

    try {
      const n = db.saveNote({
        project: "test-proj",
        type: "decision",
        glyph: "⚖",
        title: "Tokens de Acceso JWT",
        content: "Firma con clave asimétrica para microservicios.",
      });
      noteId = n.id!;
      // Asociar embedding afín a autenticación
      db.saveNoteEmbedding(noteId, normalizeVector([0.8, 0.2, 0.0]));
    } finally {
      db.close();
    }

    // Consulta que no comparte palabras exactas ("Login Seguro Credenciales")
    // pero aporta un vector afín [0.75, 0.25, 0.0]
    const recall = await performHybridRecall("Login Seguro Credenciales", {
      cwd: tmp,
      projectName: "test-proj",
      queryEmbedding: normalizeVector([0.75, 0.25, 0.0]),
    });

    assert.ok(recall.items.length >= 1);
    assert.equal(recall.items[0].id, noteId);
    assert.equal(recall.items[0].title, "Tokens de Acceso JWT");

    fs.rmSync(tmp, { recursive: true, force: true });
  });
});
