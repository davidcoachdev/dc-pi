import { describe, it } from "node:test";
import * as assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { SentinelDatabase } from "../src/features/dc-sentinel/core/dc-sentinel-db.ts";
import dcSentinelExtension from "../src/features/dc-sentinel/dc-sentinel.ts";

describe("DC-Sentinel Historical Prompts & Read-Only Tool", () => {
  it("indexa y busca prompts de usuario con FTS5 trigrams excluyendo otros actores", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "prompts-test-"));
    const db = new SentinelDatabase("test-proj", tmp);

    try {
      // 1. Frame de usuario (debe ser indexado)
      db.recordFrame({
        sessionId: "sess-1",
        turnId: "turn-1",
        actor: "[USER]",
        eventType: "user_prompt",
        title: "Prompt del Usuario",
        content: "Por favor migrar la base de datos a PostgreSQL con pool de conexiones",
        project_path: tmp,
      });

      // 2. Frame del asistente (NO debe aparecer en searchHistoricalPrompts)
      db.recordFrame({
        sessionId: "sess-1",
        turnId: "turn-1",
        actor: "[ORCHESTRATOR]",
        eventType: "assistant_settled",
        title: "Respuesta del Asistente",
        content: "Entendido, procedo a configurar el pool de PostgreSQL",
        project_path: tmp,
      });

      // 3. Otro frame de usuario diferente
      db.recordFrame({
        sessionId: "sess-1",
        turnId: "turn-2",
        actor: "[USER]",
        eventType: "user_prompt",
        title: "Prompt del Usuario",
        content: "Agregar endpoints de autenticación JWT y roles de usuario",
        project_path: tmp,
      });

      // Búsqueda de término en prompt de usuario
      const results1 = db.searchHistoricalPrompts("PostgreSQL pool", { projectPath: tmp });
      assert.equal(results1.length, 1);
      assert.equal(results1[0].actor, "[USER]");
      assert.ok(results1[0].content.includes("PostgreSQL con pool de conexiones"));

      // Búsqueda de término del segundo prompt
      const results2 = db.searchHistoricalPrompts("autenticación JWT", { projectPath: tmp });
      assert.equal(results2.length, 1);
      assert.ok(results2[0].content.includes("autenticación JWT"));

      // Término inexistente
      const results3 = db.searchHistoricalPrompts("Kubernetes cluster", { projectPath: tmp });
      assert.equal(results3.length, 0);
    } finally {
      db.close();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("registra la herramienta read-only dc_sentinel_recall y responde consultas del agente", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tool-test-"));
    const proj = path.basename(tmp);
    const db = new SentinelDatabase(proj, tmp);

    try {
      db.saveNote({
        project: proj,
        type: "decision",
        glyph: "⚖",
        title: "Arquitectura Hexagonal",
        content: "Separación estricta entre dominio, puertos y adaptadores de infraestructura.",
      });
    } finally {
      db.close();
    }

    let registeredTool: any = null;
    const mockPi: any = {
      on: () => {},
      registerCommand: () => {},
      registerShortcut: () => {},
      registerTool: (toolDef: any) => {
        if (toolDef.name === "dc_sentinel_recall") {
          registeredTool = toolDef;
        }
      },
    };

    dcSentinelExtension(mockPi);

    assert.ok(registeredTool, "La herramienta dc_sentinel_recall debe estar registrada");
    assert.equal(registeredTool.name, "dc_sentinel_recall");
    assert.ok(registeredTool.description.includes("solo lectura"));

    // Ejecutar búsqueda con query que coincide
    const ctx = { cwd: tmp } as any;
    const res = await registeredTool.execute("call-1", { query: "Arquitectura Hexagonal" }, undefined, undefined, ctx);

    assert.ok(!res.isError);
    assert.ok(res.content && res.content[0]?.text);
    assert.ok(res.content[0].text.includes("Arquitectura Hexagonal"));
    assert.equal(res.details.count, 1);

    // Ejecutar búsqueda vacía (debe arrojar error de validación)
    const errRes = await registeredTool.execute("call-2", { query: "   " }, undefined, undefined, ctx);
    assert.ok(errRes.isError);
    assert.ok(errRes.content[0].text.includes("no puede estar vacío"));

    fs.rmSync(tmp, { recursive: true, force: true });
  });
});
