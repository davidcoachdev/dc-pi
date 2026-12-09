import test from "node:test";
import assert from "node:assert/strict";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { Markdown } from "@earendil-works/pi-tui";
import {
  blendWithBackground,
  getHeadingPrefix,
  getLangIcon,
  prettifyErrorContent,
  installMarkdownPatch,
  isCodeBoxEnabled,
  setCodeBoxEnabled,
  renderCodeBlockBox,
  storeCodeBlock,
  getStoredCodeBlock,
  clearCodeStore,
  clearRenderedBlockQueue,
  codeBlockCollapseState,
  takeRenderedBlock,
  MAX_CODE_BLOCK_COLLAPSE_ENTRIES,
  resolveStableCodeBlockId,
  createAgentResultRenderer,
  installErrorBoxPatch,
  dcMarkdownExtension,
} from "../src/features/dc-markdown/index.ts";

test("getHeadingPrefix and getLangIcon return appropriate symbols", () => {
  assert.equal(getHeadingPrefix(1), "");
  assert.equal(getHeadingPrefix(2), "");
  assert.equal(getHeadingPrefix(3), "◆ ");
  assert.equal(getHeadingPrefix(4), "▸ ");
  assert.equal(getHeadingPrefix(5), "▪ ");

  assert.equal(getLangIcon("ts"), "");
  assert.equal(getLangIcon("typescript"), "");
  assert.equal(getLangIcon("py"), "");
  assert.equal(getLangIcon("rust"), "");
  assert.equal(getLangIcon("bash"), "📟");
  assert.equal(getLangIcon("unknown"), "");
});

test("blendWithBackground computes darker background with base panel color", () => {
  const original = "\x1b[48;2;100;50;50m";
  const blended = blendWithBackground(original, 0.5);
  assert.ok(blended.startsWith("\x1b[48;2;"));
  assert.notEqual(blended, original);

  // Invalid ANSI returns original verbatim
  assert.equal(blendWithBackground("invalid"), "invalid");
});

test("prettifyErrorContent formats embedded JSON cleanly", () => {
  const raw = "Error calling provider: {\"error\":{\"code\":503,\"message\":\"Overloaded\"}} at endpoint";
  const pretty = prettifyErrorContent(raw);
  assert.ok(pretty.includes("Overloaded"));
  assert.ok(pretty.includes("  \"code\": 503"));
});

test("renderCodeBlockBox produces clean card with title and copy button without APC leaks", () => {
  const lines = renderCodeBlockBox({
    text: "const a = 123;",
    lang: "ts",
    width: 60,
    indent: "  ",
  });

  assert.ok(lines.length >= 3);
  // Header with rounded corner ╭─, icon and arrow
  assert.ok(lines[0]!.includes("╭─") && lines[0]!.includes("ts") && lines[0]!.includes("▲"));
  // No APC escape leakage in rendered strings to protect terminal layout
  assert.ok(!lines[0]!.includes("\x1b_dc:code:"), "Top row must not leak APC sequence");
  // Code block includes line numbers for code
  assert.ok(lines.some((l: string) => l.includes("1 │")));
  // Bottom border with copy button
  assert.ok(lines[lines.length - 1]!.includes("╰") && lines[lines.length - 1]!.includes("📋"));
  assert.ok(!lines[lines.length - 1]!.includes(":bot\x1b\\"), "Bottom row must not leak APC sequence");
});

test("renderCodeBlockBox for markdown (lang: 'markdown' | 'md') renders formatted headings and bullet points", () => {
  const lines = renderCodeBlockBox({
    text: "# Documento Markdown\n\n- Lista item 1\n- Lista item 2",
    lang: "markdown",
    width: 60,
    indent: "  ",
  });

  assert.ok(lines.length >= 3);
  // Header displays markdown tag
  assert.ok(lines[0]!.includes("markdown"));
  // Must NOT include code gutter numbers (1 │)
  assert.ok(!lines.some((l: string) => l.includes("1 │")), "Markdown blocks must not have line numbers");
  // Must render formatted heading without literal '#' prefix
  assert.ok(!lines.some((l: string) => l.includes("# Documento")), "Must not show literal '#' character");
  assert.ok(lines.some((l: string) => l.includes("Documento Markdown")), "Must show formatted heading text");
  // Must render bullet point '•' instead of raw dash '-'
  assert.ok(lines.some((l: string) => l.includes("•")), "Must render bullet point symbol");
});

test("storeCodeBlock stores and retrieves clean code by id", () => {
  const id = storeCodeBlock("console.log('test');", "js");
  const stored = getStoredCodeBlock(id);
  assert.ok(stored);
  assert.equal(stored!.code, "console.log('test');");
  assert.equal(stored!.lang, "js");
});

test("installMarkdownPatch formats code blocks into rounded boxes", () => {
  installMarkdownPatch();

  // Mock Markdown instance
  const mockMarkdown: any = Object.create(Markdown.prototype);
  mockMarkdown.theme = {
    codeBlockIndent: "  ",
    highlightCode: (text: string) => [text],
  };
  mockMarkdown[Symbol.for("dc.markdown.orig-render-token")] = () => [
    "```typescript",
    "const x = 1;",
    "```",
  ];

  setCodeBoxEnabled(true);
  const token = {
    type: "code",
    lang: "ts",
    text: "const x = 1;",
  };

  const lines = mockMarkdown.renderToken(token, 60);
  assert.ok(lines.length >= 3);
  // Header with rounded corner ╭─ and icon
  assert.ok(lines.some((l: string) => l.includes("╭─") && l.includes("ts")));
  // Footer with rounded corner ╰─ and copy button
  assert.ok(lines.some((l: string) => l.includes("╰") && l.includes("📋")));
  // Content with indent
  assert.ok(lines.some((l: string) => l.includes("const x = 1;")));
});

test("createAgentResultRenderer formats agent messages with header and copy button", () => {
  const renderer = createAgentResultRenderer(false);
  const comp = renderer(
    {
      details: { gentleAgents: { agent: "gentle-ai-worker", status: "completed", taskId: "t1" } },
      content: "Task completed successfully",
    },
    { expanded: false },
    {},
  );

  const lines = comp.render(60);
  assert.ok(lines.length >= 3);
  assert.ok(lines.some((l: string) => l.includes("gentle-ai-worker")));
  assert.ok(lines.some((l: string) => l.includes("Task completed successfully")));
  assert.ok(lines.some((l: string) => l.includes("📋")));
});

test("installErrorBoxPatch executes defensively without throwing", () => {
  const ok = installErrorBoxPatch();
  assert.equal(ok, true);
});

test("dcMarkdownExtension registers only single command /dc-markdown", async () => {
  const commands = new Map<string, { description?: string; handler: Function }>();

  const mockPi = {
    registerCommand(name: string, def: any) {
      commands.set(name, def);
    },
    registerMessageRenderer() {},
    on() {},
  } as unknown as ExtensionAPI;

  dcMarkdownExtension(mockPi);

  assert.equal(commands.size, 1);
  assert.ok(commands.has("dc-markdown"));

  let notifiedMsg = "";
  const mockCtx = {
    hasUI: true,
    ui: {
      notify(msg: string) {
        notifiedMsg = msg;
      },
    },
  } as unknown as ExtensionContext;

  const handler = commands.get("dc-markdown")!.handler;

  // 1. Off
  await handler("off", mockCtx);
  assert.equal(isCodeBoxEnabled(), false);
  assert.ok(notifiedMsg.includes("desactivadas"));

  // 2. On
  await handler("on", mockCtx);
  assert.equal(isCodeBoxEnabled(), true);
  assert.ok(notifiedMsg.includes("activadas"));
});

test("renderCodeBlockBox preserves collapse state reliably across re-renders with deterministic block IDs", () => {
  clearCodeStore();
  clearRenderedBlockQueue();

  const sampleCode = [
    "const line1 = 1;",
    "const line2 = 2;",
    "const line3 = 3;",
    "const line4 = 4;",
    "const line5 = 5;",
    "const line6 = 6;",
  ].join("\n");

  // Render 1: initially expanded (▲) with all 6 lines
  const expanded1 = renderCodeBlockBox({
    text: sampleCode,
    lang: "ts",
    width: 60,
    indent: "  ",
  });
  const id1 = takeRenderedBlock();
  assert.ok(id1 !== undefined);
  assert.ok(expanded1[0]!.includes("▲"), "Initially expanded header must show ▲");
  assert.ok(expanded1.some((l) => l.includes("const line6 = 6;")));

  // Simulate user click on ▲ -> collapse
  codeBlockCollapseState.set(id1!, true);

  // Render 2: re-render same block must keep same ID and render collapsed (▼)
  const collapsed = renderCodeBlockBox({
    text: sampleCode,
    lang: "ts",
    width: 60,
    indent: "  ",
  });
  const id2 = takeRenderedBlock();
  assert.equal(id2, id1, "Stable ID must persist across re-renders");
  assert.ok(collapsed[0]!.includes("▼"), "Collapsed header must show ▼");
  assert.ok(!collapsed.some((l) => l.includes("const line6 = 6;")), "Collapsed block must hide lines beyond preview");
  assert.ok(collapsed.some((l) => l.includes("3 líneas más")));

  // Simulate user click on ▼ -> expand again
  codeBlockCollapseState.set(id2!, false);
  const expanded2 = renderCodeBlockBox({
    text: sampleCode,
    lang: "ts",
    width: 60,
    indent: "  ",
  });
  const id3 = takeRenderedBlock();
  assert.equal(id3, id1);
  assert.ok(expanded2[0]!.includes("▲"), "Re-expanded header must show ▲");
  assert.ok(expanded2.some((l) => l.includes("const line6 = 6;")));
});

test("codeBlockCollapseState enforces LRU cap and never grows unbounded", () => {
  clearCodeStore();
  clearRenderedBlockQueue();

  const totalBlocks = MAX_CODE_BLOCK_COLLAPSE_ENTRIES + 35;
  const firstId = resolveStableCodeBlockId("unique-block-0", "ts");
  codeBlockCollapseState.set(firstId, true);

  for (let i = 1; i < totalBlocks; i++) {
    const id = resolveStableCodeBlockId(`unique-block-${i}`, "ts");
    codeBlockCollapseState.set(id, true);
  }
  // Trigger one more resolution to ensure eviction pass runs after final set
  resolveStableCodeBlockId(`unique-block-${totalBlocks}`, "ts");

  assert.ok(
    codeBlockCollapseState.size <= MAX_CODE_BLOCK_COLLAPSE_ENTRIES,
    `codeBlockCollapseState size (${codeBlockCollapseState.size}) must be <= ${MAX_CODE_BLOCK_COLLAPSE_ENTRIES}`,
  );
  assert.equal(
    codeBlockCollapseState.has(firstId),
    false,
    "Oldest collapse state entry should have been evicted by LRU cap",
  );
});

test("Markdown renderToken handles heading gracefully when theme.heading is undefined", () => {
  const theme = {
    fg: (_c: string, text: string) => text,
    bg: (_c: string, text: string) => text,
    bold: (text: string) => text,
    underline: (text: string) => text,
  };
  const md = new Markdown("", 0, 0, theme as any);

  const lines = (md as any).renderToken(
    { type: "heading", depth: 1, tokens: [{ type: "text", text: "Hello Title" }] },
    60,
    undefined,
    {},
  );
  assert.ok(lines.length >= 1);
  assert.ok(lines[0].includes("Hello Title"));
});
