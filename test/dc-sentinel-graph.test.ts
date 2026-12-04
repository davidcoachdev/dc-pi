import { describe, it } from "node:test";
import * as assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { SentinelDatabase } from "../src/features/dc-sentinel/core/dc-sentinel-db.ts";
import {
  canonicalizeFilePath,
  syncNoteEntitiesToGraph,
} from "../src/features/dc-sentinel/core/dc-sentinel-deterministic-extractor.ts";
import { performPreFlightRecall } from "../src/features/dc-sentinel/core/dc-sentinel-recall.ts";

describe("DC-Sentinel Knowledge Graph & Traversal", () => {
  it("normaliza rutas de archivos canónicos de forma segura", () => {
    const root = "/home/user/project";
    assert.equal(canonicalizeFilePath("src/core/db.ts", root), "src/core/db.ts");
    assert.equal(canonicalizeFilePath("src//core/../core/db.ts", root), "src/core/db.ts");
    assert.equal(canonicalizeFilePath("src\\core\\db.ts", root), "src/core/db.ts");
    assert.equal(canonicalizeFilePath("/home/user/project/src/core/db.ts", root), "src/core/db.ts");
    assert.equal(canonicalizeFilePath("./src/core/db.ts", root), "src/core/db.ts");
    assert.equal(canonicalizeFilePath("", root), "");
  });

  it("persiste y deduplica entidades canónicas (upsertEntity)", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "graph-test-"));
    const db = new SentinelDatabase("test-proj", tmp);

    try {
      const e1 = db.upsertEntity({
        project: "test-proj",
        project_path: tmp,
        type: "file",
        canonicalName: "src/core/db.ts",
        displayName: "db.ts",
      });
      assert.ok(e1.id && e1.id > 0);
      assert.equal(e1.canonicalName, "src/core/db.ts");

      // Segunda inserción de la misma entidad debe actualizar sin duplicar ID
      const e2 = db.upsertEntity({
        project: "test-proj",
        project_path: tmp,
        type: "file",
        canonicalName: "src/core/db.ts",
        displayName: "db.ts (actualizado)",
      });
      assert.equal(e2.id, e1.id);
      assert.equal(e2.displayName, "db.ts (actualizado)");

      const fetched = db.getEntity("test-proj", "file", "src/core/db.ts");
      assert.ok(fetched);
      assert.equal(fetched.id, e1.id);
    } finally {
      db.close();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("vincula notas con entidades y resuelve relaciones bidireccionales", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "graph-test-"));
    const db = new SentinelDatabase("test-proj", tmp);

    try {
      const note = db.saveNote({
        project: "test-proj",
        type: "decision",
        glyph: "⚖",
        title: "Migración a SQLite WAL",
        content: "Se implementó WAL mode en db.ts para evitar locks.",
      });
      assert.ok(note.id);

      const entity = db.upsertEntity({
        project: "test-proj",
        project_path: tmp,
        type: "file",
        canonicalName: "src/core/db.ts",
        displayName: "db.ts",
      });
      assert.ok(entity.id);

      db.linkNoteToEntity(note.id!, entity.id!, "modifies");

      // Verificar entidades vinculadas a la nota
      const entities = db.getEntitiesForNote(note.id!);
      assert.equal(entities.length, 1);
      assert.equal(entities[0].canonicalName, "src/core/db.ts");
      assert.equal(entities[0].role, "modifies");

      // Verificar notas vinculadas a la entidad
      const notes = db.getNotesForEntity(entity.id!);
      assert.equal(notes.length, 1);
      assert.equal(notes[0].id, note.id);
      assert.equal(notes[0].title, "Migración a SQLite WAL");
    } finally {
      db.close();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("recorre el grafo con BFS acotado (máx. 2 saltos) previniendo ciclos", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "graph-test-"));
    const db = new SentinelDatabase("test-proj", tmp);

    try {
      // Crear 3 entidades conectadas: A -> B -> C -> A (Ciclo cerrado)
      const entA = db.upsertEntity({ project: "test-proj", type: "file", canonicalName: "src/a.ts", displayName: "a.ts" });
      const entB = db.upsertEntity({ project: "test-proj", type: "file", canonicalName: "src/b.ts", displayName: "b.ts" });
      const entC = db.upsertEntity({ project: "test-proj", type: "file", canonicalName: "src/c.ts", displayName: "c.ts" });
      const entD = db.upsertEntity({ project: "test-proj", type: "file", canonicalName: "src/d.ts", displayName: "d.ts" }); // 3 saltos desde A

      // Conexiones: A -> B -> C -> D, con ciclo entre C y B (C -> B)
      db.saveEntityRelation({ sourceEntityId: entA.id!, targetEntityId: entB.id!, relationType: "references" });
      db.saveEntityRelation({ sourceEntityId: entB.id!, targetEntityId: entC.id!, relationType: "depends_on" });
      db.saveEntityRelation({ sourceEntityId: entC.id!, targetEntityId: entB.id!, relationType: "relates_to" }); // Ciclo hacia B
      db.saveEntityRelation({ sourceEntityId: entC.id!, targetEntityId: entD.id!, relationType: "references" }); // D está a 3 saltos de A (A->B->C->D)

      // Vincular una nota a entC
      const noteC = db.saveNote({
        project: "test-proj",
        type: "bugfix",
        glyph: "●",
        title: "Fix en c.ts",
        content: "Resuelto problema en c.ts.",
      });
      db.linkNoteToEntity(noteC.id!, entC.id!, "fixes");

      // Traversal BFS desde entA con maxHops = 2
      const neighbors = db.traverseEntityGraph(entA.id!, 2, 10);

      // Debe encontrar a B (distancia 1) y a C (distancia 2), pero NO a D (distancia 3)
      assert.equal(neighbors.length, 2);
      const foundNames = neighbors.map((n) => n.entity.canonicalName);
      assert.ok(foundNames.includes("src/b.ts"));
      assert.ok(foundNames.includes("src/c.ts"));
      assert.ok(!foundNames.includes("src/d.ts"), "entD no debe aparecer a 2 saltos de distancia");

      // El vecino C debe tener vinculada la nota noteC
      const neighborC = neighbors.find((n) => n.entity.canonicalName === "src/c.ts");
      assert.ok(neighborC);
      assert.equal(neighborC.distance, 2);
      assert.equal(neighborC.linkedNotes.length, 1);
      assert.equal(neighborC.linkedNotes[0].id, noteC.id);
    } finally {
      db.close();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("sincroniza automáticamente notas, entidades y relaciones con syncNoteEntitiesToGraph", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "graph-test-"));
    const db = new SentinelDatabase("test-proj", tmp);

    try {
      const note = db.saveNote({
        project: "test-proj",
        type: "feature",
        glyph: "◆",
        title: "Nuevo módulo de autenticación",
        content: "Implementación en auth.ts y user.ts con token JWT.",
        filesAffected: ["src/auth.ts", "src/user.ts"],
        concepts: ["how-it-works", "what-changed"],
      });

      const syncResult = syncNoteEntitiesToGraph(db, note, tmp);
      assert.equal(syncResult.fileEntities, 2);
      assert.equal(syncResult.conceptEntities, 2);
      assert.equal(syncResult.relationsCreated, 1); // Relación entre auth.ts y user.ts

      // Verificar entidades creadas
      const entities = db.getEntitiesForNote(note.id!);
      assert.equal(entities.length, 4); // 2 archivos + 2 conceptos
      const fileEntities = entities.filter((e) => e.type === "file");
      assert.equal(fileEntities.length, 2);
      const conceptEntities = entities.filter((e) => e.type === "concept");
      assert.equal(conceptEntities.length, 2);
    } finally {
      db.close();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("Pre-Flight Recall recupera notas relacionadas mediante el Grafo al consultar un archivo", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "graph-test-"));
    // Crear archivo físico en disco para que pase el Grounding Gate
    fs.mkdirSync(path.join(tmp, "src"), { recursive: true });
    fs.writeFileSync(path.join(tmp, "src", "payment.ts"), "// payment logic");

    const db = new SentinelDatabase("test-proj", tmp);
    try {
      const note = db.saveNote({
        project: "test-proj",
        type: "decision",
        glyph: "⚖",
        title: "Arquitectura del Motor de Pagos",
        content: "Reglas críticas de transacciones.",
        filesAffected: ["src/payment.ts"],
        concepts: ["why-it-exists"],
      });
      syncNoteEntitiesToGraph(db, note, tmp);
    } finally {
      db.close();
    }

    // Consulta del usuario mencionando src/payment.ts
    const recall = performPreFlightRecall("Necesito modificar src/payment.ts para añadir Stripe", {
      cwd: tmp,
      projectName: "test-proj",
    });

    assert.ok(recall.items.length >= 1);
    assert.equal(recall.items[0].title, "Arquitectura del Motor de Pagos");
    assert.ok(recall.items[0].score >= 8, "Debe tener un alto score por coincidencia directa de Grafo");
    assert.ok(recall.formattedBlock?.includes("Arquitectura del Motor de Pagos"));

    fs.rmSync(tmp, { recursive: true, force: true });
  });
});
