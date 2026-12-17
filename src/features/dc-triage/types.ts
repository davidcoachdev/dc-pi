/**
 * src/features/dc-triage/types.ts
 *
 * Definición de tipos y contratos para el motor de triage agéntico DC Triage.
 * Basado en:
 * - Lance Martin (Unhobbling agent harnesses / Right-sizing).
 * - Everything Claude Code (ECC - Step 0 Classify size).
 * - Google Elephant-Goldfish Model (EGM / EGM-Lite).
 * - Specification-Driven Workflow (ODD / OpenSpec).
 */

export type DcTriageCode = "GREEN" | "YELLOW" | "RED";

export type DcTriageExecutionPath =
  | "inline-orchestrator"
  | "vertical-slice-worker"
  | "odd-large-path";

export interface DcTriageRequest {
  /** Descripción del requerimiento, objetivo o tarea a evaluar */
  task: string;
  /** Estimación del número de archivos a modificar (opcional) */
  filesTouchedEstimate?: number;
  /** Si afecta autenticación, contraseñas, credenciales, tokens o reglas de seguridad OWASP */
  touchesSecurityOrAuth?: boolean;
  /** Si involucra migraciones de bases de datos, cambios de schema o alteración destructiva de datos */
  touchesDatabaseMigration?: boolean;
  /** Si altera o rompe contratos públicos, esquemas de exportación, flags de CLI o APIs consumidas por terceros */
  touchesPublicContracts?: boolean;
  /** Si introduce concurrencia, colas, bloqueos, hilos o riesgo de SLO */
  touchesConcurrencyOrSLO?: boolean;
  /** Si existen preguntas abiertas de producto, modelo o arquitectura no resueltas */
  hasDesignAmbiguity?: boolean;
  /** Si se trata estrictamente de una consulta explicativa, búsqueda, inspección o lectura sin mutación */
  isReadOnlyOrInquiry?: boolean;
  /** Contexto técnico o archivos objetivo conocidos */
  context?: string;
}

export interface DcTriageVerdict {
  /** Código de triage asignado: GREEN, YELLOW o RED */
  code: DcTriageCode;
  /** Ruta técnica recomendada de ejecución */
  executionPath: DcTriageExecutionPath;
  /** Título humano del nivel de triage */
  title: string;
  /** Lista de justificaciones lógicas y señales observadas */
  reasons: string[];
  /** Si requiere confinamiento estricto de superficies (## Allowed edit surfaces) */
  boundedSurfacesRequired: boolean;
  /** Si requiere aprobación humana previa a la primera línea de código */
  requiresHumanApproval: boolean;
  /** Si requiere generación formal de especificación (odd/tasks/<feature>.md u openspec/) */
  requiresSpecDoc: boolean;
  /** Arquetipo de subagente recomendado para este nivel */
  recommendedArchetype?: string;
  /** Bloque Markdown formateado para emitir directamente en chat o bitácoras */
  summaryBlock: string;
}
