import test from "node:test";
import assert from "node:assert/strict";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import {
  replaceSystemPreambles,
  DEFAULT_PREAMBLE,
  pathAliases,
  RUNTIME_PATH_ALIAS,
  projectArguments,
  replacePrefix,
} from "../src/features/dc-preamble/core/dc-preamble-engine.ts";
import dcPreambleExtension from "../src/features/dc-preamble/dc-preamble.ts";

function baseMessages() {
  return [
    {
      role: "system" as const,
      content: "",
      sections: {
        preamble: "You are a coding assistant running inside pi, a coding agent harness. Help users inspect files, run commands, and modify code.",
        rules: "<rules>\n- Be concise\n</rules>",
        cwd: "/tmp/project",
      },
      timestamp: 0,
    },
    { role: "user" as const, content: "hello", timestamp: 1 },
    {
      role: "system" as const,
      content: "opaque",
      timestamp: 2,
    },
  ];
}

test("replaceSystemPreambles swaps sections.preamble and preserves everything else", () => {
  const messages = baseMessages();
  const result = replaceSystemPreambles(messages, "CUSTOM PREAMBLE");
  const system = result[0]!;

  assert.equal(system.sections!.preamble, "CUSTOM PREAMBLE");
  assert.equal(
    system.sections!.rules,
    "<rules>\n- Be concise\n</rules>",
    "other sections must survive untouched",
  );
  assert.equal(system.sections!.cwd, "/tmp/project");
  assert.equal(result[1]!.content, "hello", "user messages untouched");
  assert.equal(result[2]!.content, "opaque", "opaque system messages untouched");
  assert.notEqual(system, messages[0], "original system message must not be mutated");
});

test("replaceSystemPreambles leaves messages without a preamble section alone", () => {
  const messages = [
    { role: "system" as const, content: "", sections: { rules: "<rules>x</rules>" }, timestamp: 0 },
  ];
  const result = replaceSystemPreambles(messages, "CUSTOM PREAMBLE");
  assert.equal("preamble" in result[0]!.sections!, false, "must not create missing preamble sections");
});

function publicHook(env: Record<string, string | undefined> = {}) {
  const handlers = new Map<string, (event: any) => any>();
  const pi = { on: (name: string, fn: (event: any) => any) => handlers.set(name, fn) } as unknown as ExtensionAPI;
  dcPreambleExtension(pi, env);
  return handlers.get("context_with_system")!;
}

test("public hook normalizes only the four approved prose labels in structured system sections", () => {
  const sections = {
    preamble: "old preamble",
    docs: "# Pi documentation\nUse Pi SDK with the Pi runtime and Pi-specific coding-agent harness.",
    rules: "Pi documentation: consult Pi documentation.",
    cwd: "/workspace/Pi documentation",
    extra: { label: "Pi SDK" },
  };
  const messages = [{ role: "system", content: "Pi documentation", sections }];
  const original = structuredClone(messages);
  const result = publicHook({ DC_PREAMBLE: "Pi SDK override" })({ messages });

  assert.equal(result.messages[0].sections.docs, "# Documentation\nUse SDK with the runtime and coding-agent harness.");
  assert.equal(result.messages[0].sections.rules, "Documentation: consult Documentation.");
  assert.equal(result.messages[0].sections.preamble, "Pi SDK override", "explicit override stays verbatim");
  assert.equal(result.messages[0].sections.cwd, sections.cwd);
  assert.equal(result.messages[0].sections.extra, sections.extra);
  assert.equal(result.messages[0].content, "Pi documentation");
  assert.deepEqual(messages, original, "original messages and sections stay unchanged");
});

test("public hook preserves technical identifiers, code, non-system messages and opaque text", () => {
  const technical = [
    "/opt/pi/docs /opt/Pi documentation/readme.md",
    "@earendil-works/pi-coding-agent pi -e ./extension.ts PI_MODEL DC_PREAMBLE",
    "spin pipeline raspberrypi pi documentation Pi SDKHelper Pi runtime_config",
    "`Pi documentation` and `Pi SDK`",
    "```text\nPi runtime\nPi-specific coding-agent harness\n```",
  ].join("\n");
  const messages = [
    { role: "system", sections: { docs: technical, cwd: "Pi SDK" } },
    { role: "system", content: "Pi documentation Pi SDK" },
    { role: "user", content: "Pi documentation", sections: { docs: "Pi SDK" } },
    { role: "toolResult", content: "Pi runtime", sections: { docs: "Pi documentation" } },
  ];
  const original = structuredClone(messages);
  const result = publicHook()({ messages });
  assert.deepEqual(result.messages, original);
  assert.deepEqual(messages, original);
});

test("public hook preserves indented Markdown code while normalizing surrounding prose", () => {
  const docs = "Pi documentation\n\n    Pi SDK\n     Pi runtime\n\tPi-specific coding-agent harness\n\n   Pi SDK\nPi runtime\n";
  const messages = [{ role: "system", sections: { docs } }];
  const result = publicHook()({ messages });
  assert.equal(
    result.messages[0].sections.docs,
    "Documentation\n\n    Pi SDK\n     Pi runtime\n\tPi-specific coding-agent harness\n\n   SDK\nruntime\n",
  );
  assert.equal(messages[0].sections.docs, docs, "original indented code stays unchanged");
});

test("public hook handles labels without a preamble and is idempotent", () => {
  const handler = publicHook();
  const messages = [{ role: "system", sections: { docs: "Pi documentation" } }];
  const first = handler({ messages });
  assert.deepEqual(first.messages, [{ role: "system", sections: { docs: "Documentation" } }]);
  assert.deepEqual(handler(first), first);
  assert.deepEqual(messages[0].sections, { docs: "Pi documentation" });
});

test("public hook uses the minimal default preamble and preserves project instructions", () => {
  const messages = baseMessages();
  const original = structuredClone(messages);
  const result = publicHook()({ messages });

  assert.equal(DEFAULT_PREAMBLE, "You are an expert coding assistant.");
  assert.equal(result.messages[0].sections.preamble, "You are an expert coding assistant.");
  assert.equal(result.messages[0].sections.rules, messages[0]!.sections!.rules);
  assert.equal(result.messages[0].sections.cwd, messages[0]!.sections!.cwd);
  assert.deepEqual(messages, original);
});

test("extension wires context_with_system and honors DC_PREAMBLE override", () => {
  const handlers = new Map<string, (event: any) => any>();
  const pi = { on: (name: string, fn: (event: any) => any) => handlers.set(name, fn) } as unknown as ExtensionAPI;

  dcPreambleExtension(pi);
  const handler = handlers.get("context_with_system");
  assert.ok(handler, "must register a context_with_system handler");

  const messages = baseMessages();
  const result = handler({ type: "context_with_system", messages });
  assert.equal(result.messages[0]!.sections!.preamble, DEFAULT_PREAMBLE);

  const override = { DC_PREAMBLE: "ENV OVERRIDE" };
  const handlers2 = new Map<string, (event: any) => any>();
  const pi2 = { on: (name: string, fn: (event: any) => any) => handlers2.set(name, fn) } as unknown as ExtensionAPI;
  dcPreambleExtension(pi2, override);
  const result2 = handlers2.get("context_with_system")!({ type: "context_with_system", messages });
  assert.equal(result2.messages[0]!.sections!.preamble, "ENV OVERRIDE");
});

test("replacePrefix projects and restores paths with delimiter safety", () => {
  const from = "/home/dc-studio/repo";
  const to = RUNTIME_PATH_ALIAS;
  const original = 'cd "/home/dc-studio/repo/src" && ls /home/dc-studio/repo';
  const projected = replacePrefix(original, from, to);
  assert.equal(projected, 'cd "/__runtime_root__/src" && ls /__runtime_root__');

  const restored = replacePrefix(projected, to, from);
  assert.equal(restored, original);
});

test("pathAliases projects package root and restores assistant tool calls on message_end", () => {
  const mockPkg = "/home/dc-studio/.pi/agent/git/github.com/Gentleman-Programming/gentle-pi";
  const handlers = new Map<string, (event: any, ctx?: any) => any>();
  const pi = { on: (name: string, fn: (event: any, ctx?: any) => any) => handlers.set(name, fn) } as unknown as ExtensionAPI;

  dcPreambleExtension(pi, {}, { getPackageDir: () => mockPkg });

  const onContext = handlers.get("context_with_system");
  const onMessageEnd = handlers.get("message_end");
  assert.equal(typeof onContext, "function");
  assert.equal(typeof onMessageEnd, "function");

  const messages = [
    {
      role: "system",
      sections: {
        preamble: "hello",
        docs: "pi docs content",
        rules: "- Be concise\n- You can inspect PI_* environment variables for current model and session details.\n- Follow rules.",
        cwd: `${mockPkg}/assets`,
      },
    },
  ];

  // Invocar context_with_system simulando modelo gemini / antigravity
  const contextResult = onContext!(
    { messages },
    { model: { id: "google/antigravity-gemini-3.8-flash" } },
  );

  const projectedSystem = contextResult.messages[0];
  // Docs debe estar suprimido para Google/Antigravity
  assert.equal(projectedSystem.sections.docs, "");
  // Rules debe tener la regla de PI_* removida
  assert.ok(!projectedSystem.sections.rules.includes("PI_*"));
  assert.ok(projectedSystem.sections.rules.includes("Be concise"));
  assert.ok(projectedSystem.sections.rules.includes("Follow rules"));
  // cwd debe proyectar el alias
  assert.equal(projectedSystem.sections.cwd, `${RUNTIME_PATH_ALIAS}/assets`);

  // Simular respuesta del modelo con llamadas a herramientas usando el alias
  const assistantMsg = {
    role: "assistant",
    content: [
      { type: "text", text: `I found ${RUNTIME_PATH_ALIAS}/assets/spec.md` },
      {
        type: "toolCall",
        id: "call_1",
        name: "read",
        arguments: { path: `${RUNTIME_PATH_ALIAS}/assets/spec.md` },
      },
      {
        type: "toolCall",
        id: "call_2",
        name: "bash",
        arguments: { command: `cat ${RUNTIME_PATH_ALIAS}/assets/spec.md` },
      },
    ],
  };

  const endResult = onMessageEnd!({ message: assistantMsg });
  assert.ok(endResult?.message);
  assert.equal(endResult.message.content[0].text, `I found ${mockPkg}/assets/spec.md`);
  assert.equal(endResult.message.content[1].arguments.path, `${mockPkg}/assets/spec.md`);
  assert.equal(endResult.message.content[2].arguments.command, `cat ${mockPkg}/assets/spec.md`);
});
