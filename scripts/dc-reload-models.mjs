#!/usr/bin/env node
/**
 * scripts/dc-reload-models.mjs
 *
 * Utilidad CLI para purgar modelos obsoletos en ~/.pi/agent/models.json
 * y recargar el catálogo vivo completo desde CLIProxyAPI (CPAM).
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT_DIR = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

// Usar el módulo compilado en .test-build
const { cliProxyClient } = await import(path.join(ROOT_DIR, ".test-build/src/integrations/dc-cliproxy/dc-cliproxy-client.js"));
const { reloadLiveCliProxyModels, resolveModelsJsonPath } = await import(path.join(ROOT_DIR, ".test-build/src/features/dc-models/core/dc-models-sync.js"));

async function main() {
  console.log("\x1b[36m[DC Models Reload]\x1b[0m Iniciando sincronización limpia con CLIProxy (CPAM)...");

  const baseUrl = cliProxyClient.getBaseUrl();
  console.log(`[DC Models Reload] Conectando a CLIProxy en ${baseUrl}...`);

  const modelsJsonPath = resolveModelsJsonPath();
  if (!fs.existsSync(modelsJsonPath)) {
    console.error(`\x1b[31m[ERROR]\x1b[0m No se encontró ${modelsJsonPath}`);
    process.exit(1);
  }

  // Backup defensivo antes de sobrescribir
  const backupPath = `${modelsJsonPath}.bak_${Date.now()}`;
  try {
    fs.copyFileSync(modelsJsonPath, backupPath);
    console.log(`[DC Models Reload] Backup creado en: ${backupPath}`);
  } catch (err) {
    console.warn(`[DC Models Reload] No se pudo crear backup previo:`, err);
  }

  try {
    const res = await reloadLiveCliProxyModels({
      persistToDisk: true,
      client: cliProxyClient,
      modelsJsonPath,
    });

    console.log("\n\x1b[32m=== RESUMEN DE RECARGA DE MODELOS CPAM ===\x1b[0m");
    console.log(`- Modelos anteriores en disco: ${res.previousCount}`);
    console.log(`- Modelos obsoletos eliminados: \x1b[33m${res.removedCount}\x1b[0m`);
    console.log(`- Modelos nuevos incorporados:  \x1b[32m${res.addedCount}\x1b[0m`);
    console.log(`- Total modelos activos CPAM:   \x1b[36m${res.count}\x1b[0m`);
    console.log(`- Destino actualizado:          ${modelsJsonPath}\n`);

    if (res.count === 0) {
      console.warn("\x1b[33m[ADVERTENCIA]\x1b[0m CLIProxy no retornó modelos. Revisa si el contenedor está corriendo.");
      process.exit(1);
    }

    console.log("\x1b[32m✔ Catálogo de modelos sincronizado con éxito.\x1b[0m");
  } catch (err) {
    console.error("\x1b[31m[ERROR]\x1b[0m Falló la recarga de modelos:", err);
    process.exit(1);
  }
}

main();
