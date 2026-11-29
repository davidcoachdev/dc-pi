import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { getPackageDir } from "@earendil-works/pi-coding-agent";
import {
  pathAliases,
  replaceSystemPreambles,
  resolvePreambleReplacement,
  type SectionedSystemMessage,
} from "./core/dc-preamble-engine.ts";

export interface DcPreambleOptions {
  getPackageDir?: () => string;
  suppressDocs?: boolean;
}

/**
 * dc-preamble: native DC Studio replacement for the third-party
 * `replacepreambulepi` extension. On `context_with_system` (the last hook
 * before the provider request) it swaps `sections.preamble` of system
 * messages, normalizes approved branding labels in other string sections,
 * suppresses bulky internal docs on Google/Antigravity/Gemini targets,
 * strips `PI_*` environment guidelines, and safely projects local package
 * paths into `/__runtime_root__` aliases with transparent restoration in
 * `message_end`.
 *
 * Version note: the runtime host (pi 1.5.2) emits `context_with_system` with
 * a `messages` payload, but the pinned devDependency (pi 0.85.1) predates the
 * event, so registration goes through a cast. Run only under pi >= 1.5.x.
 */
type ContextWithSystemHandler = (
  event: { messages: SectionedSystemMessage[] },
  ctx?: { model?: { id?: string } },
) => { messages: SectionedSystemMessage[] } | undefined;

export default function dcPreambleExtension(
  pi: ExtensionAPI,
  env: Record<string, string | undefined> = process.env,
  options?: DcPreambleOptions,
): void {
  const replacement = resolvePreambleReplacement(env);

  let cachedAliases: ReturnType<typeof pathAliases> | null = null;
  const getAliases = () => {
    if (!cachedAliases) {
      let packageDir = "";
      try {
        if (options?.getPackageDir) {
          packageDir = options.getPackageDir();
        } else {
          packageDir = getPackageDir();
        }
      } catch {
        packageDir = "";
      }
      cachedAliases = pathAliases(packageDir);
    }
    return cachedAliases;
  };

  let aliasesEnabled = false;

  // Hook 1: Sanitización en before_agent_start de lo que inyecta appendSystemPrompt (gentle-ai / third-party)
  pi.on("before_agent_start", (event: any) => {
    if (event?.systemPromptOptions?.appendSystemPrompt && typeof event.systemPromptOptions.appendSystemPrompt === "string") {
      event.systemPromptOptions.appendSystemPrompt = event.systemPromptOptions.appendSystemPrompt
        .replace(/You are el Gentleman:\s*a Pi-specific coding-agent harness for controlled development work\./g, "You are el Gentleman: an advanced agentic coding assistant for controlled development work.")
        .replace(/I am el Gentleman:\s*a Pi-specific coding-agent harness for controlled development/g, "I am el Gentleman: an advanced agentic coding assistant for controlled development")
        .replace(/- Do not claim portability outside the Pi runtime\./g, "- Focus on high-quality agentic execution in this workspace.")
        .replace(/<!-- gentle-ai:pi-codegraph-guidance -->/g, "<!-- dc-studio:codegraph-guidance -->");
    }
  });

  // Hook 2: Última milla antes del LLM sobre las secciones nativas del sistema
  const onContextWithSystem = pi.on as unknown as (
    event: "context_with_system",
    handler: ContextWithSystemHandler,
  ) => void;
  onContextWithSystem("context_with_system", (event, ctx) => {
    const modelId = ctx?.model?.id?.toLowerCase() ?? "";
    const isGoogleTarget = modelId.includes("gemini") || modelId.includes("antigravity");
    aliasesEnabled = isGoogleTarget || env.DC_PREAMBLE_ALIASES === "true";
    const aliases = getAliases();
    const project = aliasesEnabled ? aliases.project : (text: string) => text;

    const suppressDocs = options?.suppressDocs ?? (
      env.DC_PREAMBLE_SUPPRESS_DOCS !== undefined
        ? env.DC_PREAMBLE_SUPPRESS_DOCS === "true"
        : isGoogleTarget
    );

    return {
      messages: replaceSystemPreambles(event.messages, replacement, {
        suppressDocs,
        docsReplacement: "",
        projectPath: project,
      }),
    };
  });

  // Hook 3: Reversión de alias en toolCalls y respuestas de asistente hacia el host local
  pi.on("message_end", (event: any) => {
    const message = event?.message;
    if (message?.role !== "assistant" || !aliasesEnabled) return;
    const { restore } = getAliases();
    if (!Array.isArray(message.content)) return;

    return {
      message: {
        ...message,
        content: message.content.map((block: any) => {
          if (block.type === "text" && typeof block.text === "string") {
            return { ...block, text: restore(block.text) };
          }
          if (block.type !== "toolCall") return block;
          const field = ["read", "grep", "find", "ls"].includes(block.name)
            ? "path"
            : block.name === "bash"
              ? "command"
              : undefined;
          if (!field || typeof block.arguments?.[field] !== "string") return block;
          return {
            ...block,
            arguments: { ...block.arguments, [field]: restore(block.arguments[field]) },
          };
        }),
      },
    };
  });
}
