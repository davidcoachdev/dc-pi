/**
 * Pure logic for dc-preamble: replace existing system preambles and normalize
 * four approved branding labels in structured prose, without mutating input.
 * Opaque content, cwd, non-string sections and non-system messages stay intact.
 */

export const DEFAULT_PREAMBLE = "You are an expert coding assistant.";

export interface SectionedSystemMessage {
  role: string;
  sections?: Record<string, unknown> | undefined;
}

const PROSE_LABELS: Record<string, string> = {
  "Pi documentation": "Documentation",
  "Pi SDK": "SDK",
  "Pi runtime": "runtime",
  "Pi-specific coding-agent harness": "coding-agent harness",
  "operating inside pi, a coding agent harness": "operating as an advanced agentic coding assistant",
  "operating inside pi": "operating as an agentic coding assistant",
  "running inside pi": "running as an agentic coding assistant",
  "built for Pi": "built for this agentic environment",
  "Pi coding agent": "coding agent",
  "Pi-specific": "agentic",
  "Pi host": "host",
  "inside the Pi runtime": "inside this agentic runtime",
  "Do not claim portability outside the Pi runtime.": "Focus on high-quality agentic execution in this workspace.",
};

const ENVIRONMENT_GUIDELINE = "You can inspect PI_* environment variables for current model and session details.";

export const RUNTIME_PATH_ALIAS = "/__runtime_root__";

export function replacePrefix(text: string, from: string, to: string): string {
  if (!from) return text;
  let result = "";
  let cursor = 0;
  while (true) {
    const index = text.indexOf(from, cursor);
    if (index < 0) return result + text.slice(cursor);
    const before = text[index - 1];
    const after = text[index + from.length];
    const start = !before || /[\s"'`([{=,:;]/.test(before);
    const end = !after || /[\\/\s"'`)\]},:;]/.test(after) || (after === "." && (!text[index + from.length + 1] || /\s/.test(text[index + from.length + 1])));
    result += text.slice(cursor, index) + (start && end ? to : from);
    cursor = index + from.length;
  }
}

export function pathAliases(root: string) {
  const normalizedRoot = root.replace(/[\\/]+$/, "");
  return {
    project: (text: string) => replacePrefix(text, normalizedRoot, RUNTIME_PATH_ALIAS),
    restore: (text: string) => replacePrefix(text, RUNTIME_PATH_ALIAS, normalizedRoot),
  };
}

export function projectArguments(value: unknown, project: (text: string) => string): unknown {
  if (typeof value === "string") return project(value);
  if (Array.isArray(value)) return value.map((item) => projectArguments(item, project));
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, projectArguments(item, project)]));
  }
  return value;
}

function normalizeProseLabels(text: string): string {
  // Protect Markdown indented lines (four spaces or a tab) and code spans/fences
  // first; match only exact prose phrases, not paths, packages or identifiers.
  // This conservative line guard is not a Markdown parser. No blanket pi removal.
  let cleaned = text.replace(
    /^(?: {4}|\t)[^\r\n]*|(`+)[\s\S]*?\1|(~{3,})[\s\S]*?\2|(?<![\w/\\.@$-])(Do not claim portability outside the Pi runtime\.|Pi documentation|Pi SDK|Pi runtime|Pi-specific coding-agent harness|operating inside pi, a coding agent harness|operating inside pi|running inside pi|built for Pi|Pi coding agent|Pi-specific|Pi host|inside the Pi runtime)(?![\w/\\@$-]|\.\w)/gm,
    (match, _backticks, _tildes, label: string | undefined) =>
      label ? PROSE_LABELS[label]! : match,
  );

  // Limpieza de branding rígido de gentle-ai que viaja en appendSystemPrompt:
  cleaned = cleaned.replace(/You are el Gentleman:\s*a Pi-specific coding-agent harness for controlled development work\./g, "You are el Gentleman: an advanced agentic coding assistant for controlled development work.");
  cleaned = cleaned.replace(/I am el Gentleman:\s*a Pi-specific coding-agent harness for controlled development/g, "I am el Gentleman: an advanced agentic coding assistant for controlled development");
  cleaned = cleaned.replace(/<!-- gentle-ai:pi-codegraph-guidance -->/g, "<!-- dc-studio:codegraph-guidance -->");

  return cleaned;
}

export function replaceSystemPreambles<T extends SectionedSystemMessage>(
  messages: readonly T[],
  replacement: string,
  options?: {
    suppressDocs?: boolean;
    docsReplacement?: string;
    projectPath?: (text: string) => string;
  },
): T[] {
  const project = options?.projectPath ?? ((t: string) => t);
  const suppressDocs = options?.suppressDocs ?? false;
  const docsReplacement = options?.docsReplacement ?? "";

  return messages.map((message) => {
    let projectedMessage = message;
    if (typeof (projectedMessage as any).content === "string") {
      projectedMessage = { ...projectedMessage, content: project((projectedMessage as any).content) } as T;
    } else if (Array.isArray((projectedMessage as any).content)) {
      projectedMessage = {
        ...projectedMessage,
        content: (projectedMessage as any).content.map((block: any) => {
          if (block.type === "text" && typeof block.text === "string") return { ...block, text: project(block.text) };
          if (block.type === "toolCall" && block.arguments) return { ...block, arguments: projectArguments(block.arguments, project) };
          return block;
        }),
      } as T;
    }

    if (projectedMessage.role !== "system" || !projectedMessage.sections) return projectedMessage;

    const sections = { ...projectedMessage.sections };
    for (const [key, value] of Object.entries(sections)) {
      if (key === "preamble") {
        sections[key] = project(replacement);
      } else if (key === "docs" && suppressDocs) {
        sections[key] = docsReplacement;
      } else if (key === "rules" && typeof value === "string") {
        const cleanedRules = value
          .split(/(?<=\n)/)
          .filter((line) => {
            const trimmed = line.trim();
            return trimmed !== ENVIRONMENT_GUIDELINE && trimmed !== `- ${ENVIRONMENT_GUIDELINE}`;
          })
          .join("")
          .replaceAll(ENVIRONMENT_GUIDELINE, "");
        sections[key] = project(normalizeProseLabels(cleanedRules));
      } else if (key !== "cwd" && typeof value === "string") {
        sections[key] = project(normalizeProseLabels(value));
      } else if (key === "cwd" && typeof value === "string") {
        sections[key] = project(value);
      }
    }
    return { ...projectedMessage, sections } as T;
  });
}

/**
 * Resolve the replacement text: `DC_PREAMBLE` environment override, falling
 * back to the built-in default.
 */
export function resolvePreambleReplacement(
  env: Record<string, string | undefined> = process.env,
): string {
  return env.DC_PREAMBLE?.trim() || DEFAULT_PREAMBLE;
}
