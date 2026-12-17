import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { evaluateDcTriage } from "../src/features/dc-triage/core/dc-triage-evaluator.ts";
import { registerDcTriageTools } from "../src/features/dc-triage/tools/dc-triage-tools.ts";
import { dcTriageExtension } from "../src/features/dc-triage/dc-triage.ts";
import type { DcTriageRequest } from "../src/features/dc-triage/types.ts";

describe("DC Triage Engine (Emergency Room Protocol & Right-Sizing)", () => {
  describe("CÓDIGO VERDE — Atención Ambulatoria (Inline en Orquestador)", () => {
    it("debe clasificar consultas de solo lectura como CÓDIGO VERDE", () => {
      const request: DcTriageRequest = {
        task: "¿En qué archivo está definida la función authenticateUser?",
        isReadOnlyOrInquiry: true,
      };

      const verdict = evaluateDcTriage(request);

      assert.equal(verdict.code, "GREEN");
      assert.equal(verdict.executionPath, "inline-orchestrator");
      assert.equal(verdict.requiresSpecDoc, false);
      assert.equal(verdict.boundedSurfacesRequired, false);
      assert.match(verdict.summaryBlock, /CÓDIGO VERDE/);
    });

    it("debe clasificar tareas triviales de 1 archivo (< 5 líneas) sin riesgo como CÓDIGO VERDE", () => {
      const request: DcTriageRequest = {
        task: "Corregir un error tipográfico en el README.md",
        filesTouchedEstimate: 1,
        touchesSecurityOrAuth: false,
        touchesDatabaseMigration: false,
        touchesPublicContracts: false,
      };

      const verdict = evaluateDcTriage(request);

      assert.equal(verdict.code, "GREEN");
      assert.equal(verdict.executionPath, "inline-orchestrator");
      assert.equal(verdict.requiresSpecDoc, false);
    });
  });

  describe("CÓDIGO AMARILLO — Cirugía Menor / Incremento Vertical (EGM-Lite)", () => {
    it("debe clasificar un bugfix localizado de 1-3 archivos como CÓDIGO AMARILLO", () => {
      const request: DcTriageRequest = {
        task: "Arreglar cálculo de porcentaje de cuota en dc-sidebar cuando el total es cero",
        filesTouchedEstimate: 2,
        touchesSecurityOrAuth: false,
        touchesDatabaseMigration: false,
        touchesPublicContracts: false,
        hasDesignAmbiguity: false,
      };

      const verdict = evaluateDcTriage(request);

      assert.equal(verdict.code, "YELLOW");
      assert.equal(verdict.executionPath, "vertical-slice-worker");
      assert.equal(verdict.requiresSpecDoc, false);
      assert.equal(verdict.boundedSurfacesRequired, true);
      assert.match(verdict.summaryBlock, /CÓDIGO AMARILLO/);
    });

    it("debe clasificar un nuevo feature acotado sin alto riesgo como CÓDIGO AMARILLO", () => {
      const request: DcTriageRequest = {
        task: "Añadir botón de copiar log en la tarjeta de estado",
        filesTouchedEstimate: 2,
      };

      const verdict = evaluateDcTriage(request);

      assert.equal(verdict.code, "YELLOW");
      assert.equal(verdict.executionPath, "vertical-slice-worker");
      assert.equal(verdict.boundedSurfacesRequired, true);
    });
  });

  describe("CÓDIGO ROJO — Quirófano Mayor / EGM Full (ODD Large Path)", () => {
    it("debe clasificar cualquier tarea de autenticación o seguridad como CÓDIGO ROJO", () => {
      const request: DcTriageRequest = {
        task: "Implementar login con email y contraseña para la app",
        touchesSecurityOrAuth: true,
      };

      const verdict = evaluateDcTriage(request);

      assert.equal(verdict.code, "RED");
      assert.equal(verdict.executionPath, "odd-large-path");
      assert.equal(verdict.requiresSpecDoc, true);
      assert.equal(verdict.requiresHumanApproval, true);
      assert.match(verdict.summaryBlock, /CÓDIGO ROJO/);
    });

    it("debe clasificar cambios en contratos públicos o migraciones de base de datos como CÓDIGO ROJO", () => {
      const request: DcTriageRequest = {
        task: "Migrar tabla de usuarios para soportar multi-tenancy",
        touchesDatabaseMigration: true,
      };

      const verdict = evaluateDcTriage(request);

      assert.equal(verdict.code, "RED");
      assert.equal(verdict.executionPath, "odd-large-path");
      assert.equal(verdict.requiresSpecDoc, true);
    });

    it("debe clasificar tareas transversales (> 5 archivos) como CÓDIGO ROJO", () => {
      const request: DcTriageRequest = {
        task: "Refactorizar todo el sistema de notificaciones en 8 submódulos",
        filesTouchedEstimate: 8,
      };

      const verdict = evaluateDcTriage(request);

      assert.equal(verdict.code, "RED");
      assert.equal(verdict.executionPath, "odd-large-path");
      assert.equal(verdict.requiresSpecDoc, true);
    });

    it("debe detectar palabras clave críticas en el texto si no se envían flags explícitas", () => {
      const request: DcTriageRequest = {
        task: "Actualizar schema alter table y migración de base de datos de usuarios",
      };

      const verdict = evaluateDcTriage(request);

      assert.equal(verdict.code, "RED");
      assert.equal(verdict.executionPath, "odd-large-path");
    });
  });

  describe("Herramientas y Extensión de Pi", () => {
    it("debe registrar y ejecutar la herramienta dc_triage_evaluate", async () => {
      let registeredTool: any = null;
      const mockPi: any = {
        registerTool: (tool: any) => {
          registeredTool = tool;
        },
      };

      registerDcTriageTools(mockPi);
      assert.ok(registeredTool, "La herramienta debe registrarse");
      assert.equal(registeredTool.name, "dc_triage_evaluate");

      // Error cuando task falta
      const errRes = await registeredTool.execute("test-id", {});
      assert.equal(errRes.isError, true);

      // Éxito con tarea válida
      const res = await registeredTool.execute("test-id", {
        task: "Implementar reset de contraseña por token",
        touchesSecurityOrAuth: true,
      });

      assert.equal(res.details.code, "RED");
      assert.match(res.content[0].text, /Quirófano Mayor/);
    });

    it("debe registrar el comando canónico /dc-triage", async () => {
      let registeredCommand: any = null;
      let registeredTool: any = null;
      const mockPi: any = {
        registerTool: (tool: any) => {
          registeredTool = tool;
        },
        registerCommand: (name: string, cmd: any) => {
          if (name === "dc-triage") {
            registeredCommand = cmd;
          }
        },
      };

      dcTriageExtension(mockPi);
      assert.ok(registeredTool);
      assert.ok(registeredCommand, "El comando /dc-triage debe estar registrado");

      let notification = "";
      const mockCtx: any = {
        ui: {
          notify: (msg: string) => {
            notification = msg;
          },
        },
      };

      // Invocación sin argumentos
      await registeredCommand.handler("", mockCtx);
      assert.match(notification, /Uso:/);

      // Invocación con tarea
      await registeredCommand.handler("Arreglar bug de CSS en el header", mockCtx);
      assert.match(notification, /DC Triage: YELLOW/);
    });
  });
});
