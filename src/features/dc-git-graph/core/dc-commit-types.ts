/**
 * dc-commit-types.ts — Tipos y colores semánticos de Conventional Commits.
 * Capa core pura (Cero dependencias de Pi / pi-tui). Directiva 1 de DC Studio.
 */

export const COMMIT_TYPE_COLORS: Record<string, string> = {
  feat: "\x1b[38;2;120;230;140m",     // Emerald green
  fix: "\x1b[38;2;255;120;120m",      // Coral red
  merge: "\x1b[38;2;250;150;90m",     // Warm amber
  style: "\x1b[38;2;215;160;195m",    // Plum pink
  refactor: "\x1b[38;2;175;120;245m", // Lavender purple
  test: "\x1b[38;2;245;210;90m",      // Golden yellow
  docs: "\x1b[38;2;120;190;255m",     // Sky blue
  chore: "\x1b[38;2;160;160;170m",    // Slate gray
  perf: "\x1b[38;2;80;230;220m",      // Cyan turquoise
  ci: "\x1b[38;2;140;200;180m",       // Teal
  build: "\x1b[38;2;200;170;140m",    // Sand
};

export const DEFAULT_COMMIT_COLOR = "\x1b[38;2;200;195;200m";

export interface CommitTypeInfo {
  type: string;
  scope?: string;
  colorAnsi: string;
  isMerge: boolean;
}

/**
 * Extrae el tipo de commit convencional y asigna color semántico ANSI.
 */
export function getCommitTypeInfo(subject: string): CommitTypeInfo {
  const trimmed = (subject || "").trim();
  if (trimmed.toLowerCase().startsWith("merge ")) {
    return {
      type: "merge",
      colorAnsi: COMMIT_TYPE_COLORS.merge!,
      isMerge: true,
    };
  }

  const match = trimmed.match(/^([a-z]+)(?:\(([^)]+)\))?!?:/i);
  if (match) {
    const rawType = match[1]!.toLowerCase();
    const scope = match[2]?.trim();
    const colorAnsi = COMMIT_TYPE_COLORS[rawType] || DEFAULT_COMMIT_COLOR;
    return {
      type: rawType,
      scope,
      colorAnsi,
      isMerge: false,
    };
  }

  return {
    type: "other",
    colorAnsi: DEFAULT_COMMIT_COLOR,
    isMerge: false,
  };
}
