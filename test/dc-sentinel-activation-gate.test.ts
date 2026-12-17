import { describe, it } from "node:test";
import * as assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import * as os from "node:os";
import { SentinelDatabase } from "../src/features/dc-sentinel/core/dc-sentinel-db.ts";
import {
  calculateActivationCoverage,
  performPreFlightRecall,
} from "../src/features/dc-sentinel/core/dc-sentinel-recall.ts";
import type { SentinelProcedure } from "../src/features/dc-sentinel/core/dc-sentinel-types.ts";

describe("DC Sentinel Activation Evidence Gate & Procedural Memory", () => {
  it("calculateActivationCoverage correctly identifies token overlap and rejects zero-overlap surfaces", () => {
    const keywords = ["deshabilitado", "comando", "wpf"];

    // 1. Superficie con coincidencia en título y topicKey
    const match = calculateActivationCoverage(keywords, {
      title: "Diagnosticar comando WPF inactivo",
      topicKey: "wpf/command",
    });
    assert.equal(match.matchCount, 2);
    assert.ok(match.coverageRatio > 0.5);
    assert.deepEqual(match.matchedKeywords.sort(), ["comando", "wpf"].sort());

    // 2. Superficie sin ninguna coincidencia (falso positivo léxico)
    const noMatch = calculateActivationCoverage(keywords, {
      title: "Guía de instalación de Docker",
      topicKey: "docker/setup",
      concepts: ["container", "daemon"],
    });
    assert.equal(noMatch.matchCount, 0);
    assert.equal(noMatch.coverageRatio, 0);

    // 3. Superficie procedural con trigger_pattern
    const procMatch = calculateActivationCoverage(["boton", "deshabilitado"], {
      title: "Fix UI State",
      triggerPattern: "boton deshabilitado en panel principal",
    });
    assert.equal(procMatch.matchCount, 2);
    assert.equal(procMatch.coverageRatio, 1.0);
  });

  it("weighted BM25 ranks title and topic_key hits higher than body-only matches", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "dc-sentinel-bm25-"));
    try {
      const db = new SentinelDatabase("test-bm25", tmpDir);

      // Nota 1: el término 'deadlock' aparece únicamente en el cuerpo largo
      db.saveNote({
        project: "test-bm25",
        project_path: tmpDir,
        type: "discovery",
        glyph: "○",
        title: "Arquitectura de componentes y comunicación IPC",
        content: "En este módulo se detallan los canales y cómo evitar un deadlock de hilos en workers.",
        topicKey: "ipc/architecture",
        status: "active",
      });

      // Nota 2: el término 'deadlock' aparece en el título y en el topic_key
      db.saveNote({
        project: "test-bm25",
        project_path: tmpDir,
        type: "bugfix",
        glyph: "●",
        title: "Solución a deadlock recurrente en pool",
        content: "Ajustar el timeout de adquisición a 500ms.",
        topicKey: "sqlite/deadlock-fix",
        status: "active",
      });

      const results = db.searchNotes("deadlock", { project: "test-bm25" });
      assert.ok(results.length >= 2);
      // La nota 2 debe liderar la búsqueda gracias a los pesos 6.0 (title) y 5.0 (topic_key) frente a 1.0 (content)
      assert.equal(results[0].title, "Solución a deadlock recurrente en pool");

      db.close();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("performPreFlightRecall retrieves procedures with high priority and drops body-only false positives", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "dc-sentinel-recall-"));
    try {
      const db = new SentinelDatabase("test-recall", tmpDir);

      // 1. Guardar una nota falsa positiva (menciona 'migracion' en el texto, pero el título es irrelevante)
      db.saveNote({
        project: "test-recall",
        project_path: tmpDir,
        type: "discovery",
        glyph: "○",
        title: "Configuración de entorno de desarrollo",
        content: "Recuerda que para la base de datos se requiere una migracion inicial de prueba.",
        topicKey: "env/setup",
        status: "active",
      });

      // 2. Guardar un procedimiento real con triggers específicos
      const procedure: SentinelProcedure = {
        project: "test-recall",
        project_path: tmpDir,
        name: "ejecutar-migracion-sqlite",
        title: "Ejecutar migración de esquema SQLite",
        triggerPattern: "migracion de base de datos error de esquema prisma",
        symptoms: "Tablas no encontradas o versión desactualizada",
        preconditions: "Servicio detenido y backup generado",
        steps: [
          "Verificar versión actual con PRAGMA user_version",
          "Aplicar script SQL transaccional",
          "Actualizar PRAGMA user_version = N"
        ],
        verificationCmd: "npm run test:db-schema",
        successRate: 1.0,
      };
      db.saveProcedure(procedure);

      db.close();

      // Consultar recall con intención de migración
      const recall = performPreFlightRecall("necesito hacer la migracion de esquema de sqlite", {
        projectName: "test-recall",
        cwd: tmpDir,
      });

      assert.ok(recall.items.length > 0, "Debe retornar al menos 1 ítem");
      // El procedimiento debe ser el primer ítem recuperado
      const topItem = recall.items[0];
      assert.equal(topItem.type, "procedure");
      assert.ok(topItem.title.includes("migración"), "El procedimiento debe coincidir con la migración");
      assert.ok(topItem.content.includes("[Receta]"), "El contenido debe incluir la receta procedimental");

      // La nota falsa positiva (Configuración de entorno) no debe liderar ni superar al procedimiento
      const hasFalsePositiveAsTop = topItem.title.includes("Configuración de entorno de desarrollo");
      assert.equal(hasFalsePositiveAsTop, false, "La nota falsa positiva no debe liderar");
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
