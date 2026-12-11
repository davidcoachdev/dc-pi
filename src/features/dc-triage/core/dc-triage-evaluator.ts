/**
 * src/features/dc-triage/core/dc-triage-evaluator.ts
 *
 * Motor de evaluación y clasificación rápida (Step 0) para DC Triage.
 * Aplica los principios de Right-Sizing y triage médico de emergencias:
 * - VERDE: Atención Ambulatoria (Elefante / Inline Orquestador) -> Trivial, lectura o micro-ajuste.
 * - AMARILLO: Cirugía Menor (Incremento Vertical / EGM-Lite) -> Worker confinado en contexto limpio con TDD.
 * - ROJO: Quirófano Mayor (ODD / SDD Full) -> Spec previa, comités de revisión Goldfish y human gates.
 */

import type { DcTriageRequest, DcTriageVerdict } from "../types.ts";

const SECURITY_KEYWORDS = [
  "login",
  "password",
  "contraseña",
  "jwt",
  "token",
  "credencial",
  "credentials",
  "session",
  "sesion",
  "cookie",
  "owasp",
  "cve",
  "vulnerability",
  "sanitize",
  "cors",
  "csrf",
  "xss",
  "sql injection",
];

const MIGRATION_KEYWORDS = [
  "migration",
  "migracion",
  "alter table",
  "drop table",
  "schema alter",
  "schema change",
  "database migration",
  "migrar tabla",
];

const CONTRACT_KEYWORDS = [
  "breaking change",
  "public api",
  "api publica",
  "contrato publico",
  "export signature",
  "cli flag change",
];

const INQUIRY_KEYWORDS = [
  "explica",
  "como funciona",
  "dónde está",
  "donde esta",
  "qué es",
  "que es",
  "buscar",
  "busca",
  "analiza",
  "lee",
  "opinión",
  "opinion",
];

export function evaluateDcTriage(request: DcTriageRequest): DcTriageVerdict {
  const taskText = (request.task || "").toLowerCase();
  const reasons: string[] = [];

  // 1. Detección Temprana de Atención Ambulatoria (CÓDIGO VERDE)
  // Si es explícitamente solo lectura o una consulta de información, no hay riesgo de mutación
  const isExplicitInquiry = request.isReadOnlyOrInquiry ?? false;
  const isZeroFiles = request.filesTouchedEstimate === 0;
  const isTextInquiry =
    taskText.endsWith("?") || INQUIRY_KEYWORDS.some((kw) => taskText.includes(kw));

  if (isExplicitInquiry || isZeroFiles || (isTextInquiry && !request.touchesSecurityOrAuth && !request.touchesDatabaseMigration)) {
    reasons.push("Operación de solo lectura, consulta técnica o indagación sin mutación de código");

    const summary = [
      "> **[DC Triage: CÓDIGO VERDE — Atención Ambulatoria (Inline)]**",
      `> * Tarea: ${request.task}`,
      ...reasons.map((r) => `> * Señal: ${r}`),
      "> * Acción: Ejecución directa por el orquestador sin burocracia de subagentes ni archivos de spec.",
    ].join("\n");

    return {
      code: "GREEN",
      executionPath: "inline-orchestrator",
      title: "Atención Ambulatoria (Inline Orquestador)",
      reasons,
      boundedSurfacesRequired: false,
      requiresHumanApproval: false,
      requiresSpecDoc: false,
      summaryBlock: summary,
    };
  }

  // 2. Tarea trivial de 1 archivo (< 5 líneas) sin riesgo
  const isTrivialOneFile =
    request.filesTouchedEstimate === 1 &&
    !request.touchesSecurityOrAuth &&
    !request.touchesDatabaseMigration &&
    !request.touchesPublicContracts &&
    (taskText.includes("typo") ||
      taskText.includes("tipográfico") ||
      taskText.includes("readme") ||
      taskText.includes("comentario") ||
      taskText.includes("doc"));

  if (isTrivialOneFile) {
    reasons.push("Micro-ajuste trivial de 1 archivo sin riesgo lógico ni de contratos");

    const summary = [
      "> **[DC Triage: CÓDIGO VERDE — Atención Ambulatoria (Inline)]**",
      `> * Tarea: ${request.task}`,
      ...reasons.map((r) => `> * Señal: ${r}`),
      "> * Acción: Ejecución directa por el orquestador sin burocracia de subagentes ni archivos de spec.",
    ].join("\n");

    return {
      code: "GREEN",
      executionPath: "inline-orchestrator",
      title: "Atención Ambulatoria (Inline Orquestador)",
      reasons,
      boundedSurfacesRequired: false,
      requiresHumanApproval: false,
      requiresSpecDoc: false,
      summaryBlock: summary,
    };
  }

  // 3. Detección de Señales de Alto Riesgo (CÓDIGO ROJO)
  let isSecurity = request.touchesSecurityOrAuth ?? false;
  if (!isSecurity && (SECURITY_KEYWORDS.some((kw) => taskText.includes(kw)) || taskText.includes("auth"))) {
    isSecurity = true;
    reasons.push("Detectada temática de autenticación / credenciales / seguridad (OWASP High-Risk)");
  } else if (isSecurity) {
    reasons.push("Marcado explícitamente con impacto en seguridad o autenticación");
  }

  let isMigration = request.touchesDatabaseMigration ?? false;
  if (!isMigration && MIGRATION_KEYWORDS.some((kw) => taskText.includes(kw))) {
    isMigration = true;
    reasons.push("Detectada alteración de schema o migración de datos (Data High-Risk)");
  } else if (isMigration) {
    reasons.push("Marcado explícitamente con impacto en base de datos o migración de datos");
  }

  let isContract = request.touchesPublicContracts ?? false;
  if (!isContract && CONTRACT_KEYWORDS.some((kw) => taskText.includes(kw))) {
    isContract = true;
    reasons.push("Detectada modificación o rotura de contratos públicos / APIs");
  } else if (isContract) {
    reasons.push("Marcado explícitamente con cambio de contratos públicos");
  }

  let isConcurrency = request.touchesConcurrencyOrSLO ?? false;
  if (isConcurrency) {
    reasons.push("Marcado con concurrencia, colas o impacto en SLO");
  }

  const isCrossCutting = (request.filesTouchedEstimate ?? 0) > 5;
  if (isCrossCutting) {
    reasons.push(`Blast radius extenso estimado (> 5 archivos: ${request.filesTouchedEstimate})`);
  }

  const hasAmbiguity = request.hasDesignAmbiguity ?? false;
  if (hasAmbiguity) {
    reasons.push("Existen preguntas abiertas de diseño o decisiones de producto no resueltas");
  }

  // Si se activa cualquier trigger de alto riesgo o extensión transversal -> ROJO
  if (isSecurity || isMigration || isContract || isConcurrency || isCrossCutting || hasAmbiguity) {
    const summary = [
      "> **[DC Triage: CÓDIGO ROJO — Quirófano Mayor / ODD Large Path]**",
      `> * Tarea: ${request.task}`,
      ...reasons.map((r) => `> * Señal: ${r}`),
      "> * Acción: Se prohíbe escritura inmediata. Requiere especificación formal previa, human approval y revisión Goldfish.",
    ].join("\n");

    return {
      code: "RED",
      executionPath: "odd-large-path",
      title: "Quirófano Mayor (ODD / SDD Full)",
      reasons,
      boundedSurfacesRequired: true,
      requiresHumanApproval: true,
      requiresSpecDoc: true,
      recommendedArchetype: "dc-phase-discovery",
      summaryBlock: summary,
    };
  }

  // 4. Por defecto para tareas acotadas de desarrollo estándar -> CÓDIGO AMARILLO
  reasons.push(
    `Tarea de implementación acotada (estimado: ${request.filesTouchedEstimate ?? "1-3"} archivos, sin triggers de alto riesgo)`
  );

  const summary = [
    "> **[DC Triage: CÓDIGO AMARILLO — Cirugía Menor / Incremento Vertical]**",
    `> * Tarea: ${request.task}`,
    ...reasons.map((r) => `> * Señal: ${r}`),
    "> * Acción: Despachar a 1 Goldfish Worker confinado (## Allowed edit surfaces) con TDD y verificación determinista por tests.",
  ].join("\n");

  return {
    code: "YELLOW",
    executionPath: "vertical-slice-worker",
    title: "Cirugía Menor (Incremento Vertical / EGM-Lite)",
    reasons,
    boundedSurfacesRequired: true,
    requiresHumanApproval: false,
    requiresSpecDoc: false,
    recommendedArchetype: "dc-odd-worker",
    summaryBlock: summary,
  };
}
