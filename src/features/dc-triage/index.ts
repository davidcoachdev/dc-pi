/**
 * src/features/dc-triage/index.ts — Punto de entrada para el módulo DC Triage.
 */

export * from "./types.ts";
export * from "./core/dc-triage-evaluator.ts";
export * from "./tools/dc-triage-tools.ts";
export * from "./dc-triage.ts";

import { dcTriageExtension } from "./dc-triage.ts";
export default dcTriageExtension;
