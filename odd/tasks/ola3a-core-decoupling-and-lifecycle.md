# Feature: Ola 3A — Desacoplamiento Core, Persistencia Aislada y Ciclo de Vida Anti-Zombis

Branch: `refactor/ola3a-core-decoupling-and-lifecycle`
Risk: item 1 (persistencia SQLite) y item 3 (desacoplamiento de contratos internos)

## Specs
- S1: Eliminar imports de `@earendil-works/pi-coding-agent` y `@earendil-works/pi-tui` en `src/features/*/core/`:
  - `src/features/dc-agents/core/dc-subagent-inbox.ts`: Desacoplar `AgentSession` hacia un tipo o interfaz pura en `dc-ephemeral-types.ts`.
  - `src/features/dc-sentinel/core/dc-sentinel-sliding-tabs.ts`: Mover a `src/features/dc-sentinel/views/` o renderers, o extraer el cálculo visual fuera de `core/`.
  - `src/features/dc-git-graph/core/dc-git-diff-formatter.ts`: Mover formateador visual con `visibleWidth`/`truncateToWidth` a `src/features/dc-git-graph/views/` o desacoplar a helper puro.
  - `src/features/dc-git-graph/core/dc-git-graph-types.ts`: Reemplazar `import type { Theme }` por interfaz pura de tema local sin dependencia de Pi.
- S2: Persistencia Aislada y Blast Radius Cero en SQLite y reportes:
  - `src/features/dc-agents/daemon/dc-collaborators-db.ts`: Usar `getDcAgentsPaths().dir + "/collaborators.db"` con migración automática desde `~/.pi/agent/dc-studio/dc-collaborators.db`.
  - `src/features/dc-sentinel/core/dc-sentinel-shared.ts`: Usar `getDcSentinelPaths().catalogueDb` con migración automática desde `~/.pi/agent/dc-studio/sentinel-shared.db`.
  - `src/features/dc-doctor/dc-doctor-inspector.ts`: Guardar informe diagnóstico en `getDcStudioDir() + "/doctor/diagnostic.txt"` en lugar de `/tmp/dc-doctor.txt`.
- S3: Ciclo de vida anti-zombis y limpieza de recursos:
  - `src/features/dc-mobile/scripts/dc-mobile-viewer.mjs`: Agregar `.unref?.()` a timers de captura de frames.
  - Estandarizar `dispose()` en componentes TUI (`dc-progress-bar.ts`, `dc-quota-panel.ts`, `dc-taxis-panel.ts`, `dc-mobile-connect-modal.ts`, `dc-prompt-editor.ts`) exponiendo `destroy()` y `dispose()`.
  - Exponer método `close()` en singletons SQLite (`CollaboratorsDatabase`, `DcChatSqliteDb`, `TaxiLedgerDatabase`, `SentinelDatabase`, `SentinelSharedDatabase`) y conectarlos al evento `session_shutdown`.

## Tasks
- [x] T1 | S1 | parent | Desacoplar imports de Pi/pi-tui en capas core/ (subagent-inbox, sentinel, git-graph)
- [x] T2 | S2 | parent | Rutas canónicas SQLite con migración transparente y reubicación de dc-doctor
- [x] T3 | S3 | parent | Timers .unref(), estandarización de dispose() y teardown de SQLite en session_shutdown
- [x] T4 | S1-S3 | parent | Compilación (`tsc --noEmit`), suite de pruebas (`npm test`) y reporte de auditoría actualizado

## Log
- L1: Apertura de rama `refactor/ola3a-core-decoupling-and-lifecycle` tras auditoría completa de arquitectura.
- L2: Desacoplados imports de Pi/pi-tui en capas core/. Creado `src/features/dc-git-graph/core/dc-commit-types.ts`, movido `dc-git-diff-formatter.ts` a `renderers/`, movido `dc-sentinel-sliding-tabs.ts` a `views/`. Desacoplado `dc-subagent-inbox.ts` y `dc-command-executor.ts`.
- L3: Rutas canónicas SQLite con migración transparente (`collaborators.db`, `catalogue.db`, `sentinel-*.db` en subcarpetas dedicadas de `~/.pi/agent/dc-studio/`). Reubicado reporte de diagnóstico de `dc-doctor` fuera de `/tmp/`.
- L4: Estandarizado `dispose()` en componentes TUI (`dc-progress-bar`, `dc-quota-panel`, `dc-taxis-panel`, `dc-mobile-connect-modal`, `dc-prompt-editor`), `.unref?.()` en `dc-mobile-viewer.mjs` y cierre explícito de bases SQLite en `session_shutdown`.
- L5: Suite completa de pruebas ejecutada: 149/149 PASS. Typecheck limpio: 0 errores.

