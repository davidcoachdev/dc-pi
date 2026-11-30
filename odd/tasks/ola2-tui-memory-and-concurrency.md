# Feature: Ola 2 — Rendimiento TUI, Fugas de Memoria/Recursos y Concurrencia (CRIT-05 + Hallazgos ALTOS)

Branch: `fix/ola2-tui-memory-and-concurrency`
Risk: item 4 (concurrency — fleet lock, pipe draining, worktree lifecycle, watchdog state transitions)

## Specs
- S1: Eliminar I/O síncrono por frame en `render()` de `dc-sidebar` (`dc-sidebar-prefs`, `dc-quota-provider` + quitar `console.error`, `dc-mcp-provider`, `dc-project-provider`, `dc-sidebar-tree-card`, `dc-sidebar-super-agents-card`, `dc-sidebar-status-card` evitando SQLite open+close por frame) usando caché acotado en memoria con invalidación limpia.
- S2: Corregir fugas de recursos al cambiar de pestaña en `dc-sidebar-body.ts`: invocar `dispose()` de los componentes activos al cambiar/desmontar, limpiando los 6 listeners globales en `DcSuperAgentsSidebarCard` (tab `CTRL`) y cerrando `SentinelDatabase` en `createMemoryVaultCard` (tab `MEM`).
- S3: Eliminar doble/triple wrap de widgets en `dc-sidebar-widgets.ts` y `dc-dock-widgets-interceptor.ts` usando símbolos `Symbol.for(...)` y `WeakMap` (Dir #8).
- S4: Eliminar I/O síncrono por frame y doble render en `dc-body-prefs.ts`, `dc-user-store.ts` y `dc-user-box-patch.ts`, y corregir el colapso roto de bloques de código en `dc-code-block-box.ts` (IDs deterministas estables en lugar de `nextCodeId++` por render + mapa acotado sin fuga).
- S5: Corregir bugs de runtime verificados: `dc-git-graph-panel.ts` (teclas `t`/`T` no bloquean el buscador + scroll con rueda usa lista filtrada), `dc-agent-state.ts` (no desactivar permanentemente el singleton en `session_shutdown`, `.unref?.()` en sus 3 `setTimeout` y corregir typo `"retying"` manteniendo compatibilidad si aplica), `dc-supervisor-watchdog.ts` (`hungThresholdMs` alcanzable para sesiones `"busy"` antes de degradarlas a `"idle"`), `dc-control-lifecycle.ts` (no emitir `session:state_changed` con `(null, null)`), y `dc-process-scanner.ts` (parseo seguro de `/proc/[pid]/stat` usando `lastIndexOf(")")` para `comm` con espacios).
- S6: Extraer `isProcessAlive(pid)` canónico en `src/core/dc-process.ts` (guard `pid <= 0` + rechazo de zombies/dead `'Z'`/`'X'` en Linux `/proc/<pid>/stat`, 0 imports de Pi/`pi-tui`), reutilizarlo en `dc-taxi-dispatcher.ts` y `dc-mobile-viewer.ts`, y mitigar congelación de event-loop (`Atomics.wait`) en `dc-taxi-dispatcher.ts`.
- S7: Corregir deadlocks de pipes y fugas de worktrees/ramas: drenar/acotar `stdout`/`stderr` en `dc-pr-conflict-resolver.ts`, invocar `worktreeHandle.dispose()` en `sweepBackgroundPlansOnce` (`dc-ephemeral-tools.ts`), detener sweeper y llamar `disposeAll()` en `session_shutdown` (`dc-agents.ts`), borrar rama temporal `feat/<slug>-<shortId>` en `removeWorktree()` (`dc-worktree-manager.ts`), y ejecutar `git branch -D` sobre la raíz del repo objetivo en `dc-issue-dispatcher.ts` (no `process.cwd()`).

## Tasks
- [x] T1 | S1, S2, S3 | worker | Sidebar TUI: caché fuera de `render()`, `dispose()` en cambio de tab (`CTRL`/`MEM`) y blindaje anti doble-wrap (`Symbol.for` + `WeakMap`) + tests
- [x] T2 | S4, S5 | worker | Body/User/Markdown (`dc-code-block-box` estable) + bugs de runtime (`dc-git-graph-panel`, `dc-agent-state`, `dc-supervisor-watchdog`, `dc-control-lifecycle`, `dc-process-scanner`) + tests
- [x] T3 | S6, S7 | worker | Extraer `src/core/dc-process.ts`, mitigar `Atomics.wait`, drenar pipes en `dc-pr-conflict-resolver` y cerrar fugas de worktrees/ramas + tests
- [x] T4 | S1-S7 | parent+verify | Compilar (`npm run typecheck && npm run build`), correr suites enfocadas y ejecutar verificación independiente (`gentle-ai-verify`, Risk: item 4)

## Log
- L1: Continuación autorizada tras merge `--no-ff` y push de Ola 1B (`24f9918`, 149/149 PASS). Apertura de `fix/ola2-tui-memory-and-concurrency` para ejecutar Ola 2.
- L2: Implementadas tareas T1-T3. Verificada compilación TypeScript (0 errores) y suite completa de tests (149/149 PASS). Purga de soporte residual para asiento VIP en favor de zerolimit / uc01..uc05.

