---
name: dc-triage
description: "Protocolo de Sala de Emergencias y Right-Sizing para clasificación agéntica en DC Studio. Clasifica solicitudes en CÓDIGO VERDE (Inline en orquestador), CÓDIGO AMARILLO (Cirugía Menor / Incremento Vertical / EGM-Lite) o CÓDIGO ROJO (Quirófano Mayor / ODD Large Path). Trigger: triage, dc-triage, clasificar tarea, right-sizing, que camino tomar, sala de emergencias, codigo verde, codigo amarillo, codigo rojo, evaluar requerimiento."
license: MIT
metadata:
  author: dc-studio
  version: "1.0"
---

# DC Triage — Protocolo de Sala de Emergencias y Right-Sizing

Inspirado en:
- **Lance Martin / Anthropic** (*"Unhobbling agent harnesses: Common anti-patterns to avoid"*): Eliminar la micro-delegación y rituales redundantes.
- **Everything Claude Code (ECC)**: *Step 0 — Right-Sizing* (Clasificación por blast-radius antes de la primera línea de código).
- **Google Elephant-Goldfish Model (EGM / EGM-Lite)**: *Elefante* (Orquestador con contexto de proyecto) + *Goldfish* (Subagentes efímeros con contexto fresco y libre de sesgos).
- **Specification-Driven Workflow (ODD / OpenSpec)**: Separación formal entre el *Small Path* y el *Large Path*.

---

## La Tesis Central: Clasificación en Puerta de Entrada

No todas las solicitudes requieren la misma ceremonia ni el mismo consumo de contexto. Un agente que trata un resfriado (un cambio de 2 líneas) como una cirugía a corazón abierto (4 subagentes, 4 archivos `.md` de fases) colapsa por burocracia agéntica.
Por el contrario, un orquestador que intenta operar una cirugía a corazón abierto (autenticación o migraciones de base de datos) en su propio hilo principal se convierte en un *God Agent* y colapsa por intoxicación de contexto (*context rot*).

**DC Triage** actúa como el médico de guardia en la sala de emergencias, evaluando en 1 paso lógico antes de tocar código:

```text
               [ Requerimiento del Usuario ]
                            │
               ┌────────────▼────────────┐
               │        DC TRIAGE        │
               │   (Paso 0 Right-Sizing) │
               └────────────┬────────────┘
                            │
         ┌──────────────────┼──────────────────┐
         │                  │                  │
         ▼                  ▼                  ▼
   [ CÓDIGO VERDE ]   [ CÓDIGO AMARILLO ] [ CÓDIGO ROJO ]
  Atención Ambulatoria  Cirugía Menor      Quirófano Mayor
    (Inline Elefante)  (Incremento Vert.) (ODD / SDD Full)
```

---

## Los 3 Códigos de Triage

### 1. CÓDIGO VERDE — Atención Ambulatoria (Inline en Orquestador)
* **Criterio**:
  - Preguntas explicativas, auditorías de solo lectura o búsquedas de código (`isReadOnlyOrInquiry`).
  - Micro-ajustes cosméticos de 1 solo archivo (< 5 líneas: typos, documentación, comentarios).
  - Cero impacto en lógica de negocio, contratos públicos o seguridad.
* **Ruta de Ejecución**: `inline-orchestrator`.
* **Reglas de Entrega**:
  - Resuelto directamente por el orquestador (Elefante) usando herramientas de lectura (`read`, `bash`).
  - **Prohibido**: No instanciar subagentes efímeros, no crear archivos `odd/tasks/` ni redactar bitácoras burocráticas.
  - Velocidad pura: Respuesta en 1-2 turnos.

---

### 2. CÓDIGO AMARILLO — Cirugía Menor / Incremento Vertical (EGM-Lite)
* **Criterio**:
  - Bugfix puntual o nueva característica acotada (1 a 3 archivos).
  - Requisitos claros sin ambigüedad de diseño.
  - No toca triggers de alto riesgo (sin auth, sin DB migrations, sin romper contratos públicos).
* **Ruta de Ejecución**: `vertical-slice-worker`.
* **Reglas de Entrega**:
  - El orquestador extrae el **Incremento Vertical** (un único caso de uso de extremo a extremo).
  - Define estrictamente la cabecera `## Allowed edit surfaces` con rutas relativas específicas.
  - Despacha a **1 solo subagente Goldfish efímero** (`dc_ephemeral_agent_run`).
  - El Goldfish trabaja en contexto 100% fresco con TDD estricto (RED -> GREEN -> REFACTOR) y demuestra éxito con el código de salida `0` de las pruebas.
  - Al terminar, el Goldfish se autodestruye; el orquestador recibe el resumen limpio sin intoxicar su ventana de contexto.

---

### 3. CÓDIGO ROJO — Quirófano Mayor (ODD / SDD Full)
* **Criterio**:
  - Tareas de alto riesgo según directivas de DC Studio:
    1. Autenticación, contraseñas, sesiones, tokens o seguridad (OWASP).
    2. Migraciones de bases de datos o alteración de esquemas/tablas.
    3. Modificación de contratos públicos, APIs externas o CLI flags.
    4. Concurrencia, colas o impacto en SLO.
    5. Blast-radius transversal extenso (> 5 archivos).
    6. Ambigüedad de diseño o incertidumbre de producto.
* **Ruta de Ejecución**: `odd-large-path` / `dc-plan`.
* **Reglas de Entrega**:
  - **Prohibición estricta de escritura inmediata**: El orquestador no programa código.
  - **Fase de Elefante**: Se genera la especificación formal en `odd/tasks/<feature>.md` u `openspec/changes/<slug>/`.
  - **Fase de Goldfish**: Se lanza un subagente auditor en contexto limpio para revisión adversarial (Shootdown Swarm) detectando supuestos ocultos y fallos de runtime.
  - **Human Gate**: El usuario debe aprobar explícitamente el plan antes de implementar.
  - **Implementación por Slices**: Subagentes confinados implementan rebanada a rebanada con verificación determinista final.

---

## Uso de la Herramienta y Comando

### Herramienta Agéntica:
```typescript
dc_triage_evaluate({
  task: "Implementar endpoint de reset de contraseña con token expirable",
  touchesSecurityOrAuth: true,
  filesTouchedEstimate: 3
})
```

### Comando en la Terminal de Pi:
```bash
/dc-triage "Corregir padding en botón del modal de ayuda"
/dc-triage "Migrar tabla de usuarios para agregar soporte a organizaciones"
```
