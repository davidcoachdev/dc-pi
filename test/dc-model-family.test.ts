import { test } from "node:test";
import assert from "node:assert/strict";
import {
  inferModelFamily,
  checkFamilyIndependence,
} from "../src/features/dc-models/core/dc-model-family.ts";

test("dc-model-family: inferModelFamily detects flagship model families by ID", () => {
  assert.equal(inferModelFamily("anthropic/claude-3-5-sonnet"), "anthropic");
  assert.equal(inferModelFamily("claude-opus-4"), "anthropic");
  assert.equal(inferModelFamily("openai/gpt-4o"), "openai");
  assert.equal(inferModelFamily("codex-cli"), "openai");
  assert.equal(inferModelFamily("o3-mini"), "openai");
  assert.equal(inferModelFamily("google/gemini-2.0-flash"), "google");
  assert.equal(inferModelFamily("gemini-3.8-flash-tiered"), "google");
  assert.equal(inferModelFamily("gemma-2-9b"), "google");
  assert.equal(inferModelFamily("xai/grok-2"), "xai");
  assert.equal(inferModelFamily("deepseek/deepseek-chat"), "deepseek");
  assert.equal(inferModelFamily("dsh-coder"), "deepseek");
  assert.equal(inferModelFamily("qwen/qwen-2.5-coder"), "qwen");
  assert.equal(inferModelFamily("mistral/codestral-latest"), "mistral");
  assert.equal(inferModelFamily("meta/llama-3.3-70b"), "meta");
  assert.equal(inferModelFamily("moonshot/kimi-v1"), "moonshot");
  assert.equal(inferModelFamily("zhipu/glm-4"), "zhipu");
  assert.equal(inferModelFamily("custom-unknown-model"), "unknown");
});

test("dc-model-family: inferModelFamily falls back to provider when modelId is ambiguous", () => {
  assert.equal(inferModelFamily("my-custom-endpoint", "anthropic"), "anthropic");
  assert.equal(inferModelFamily("corporate-llm", "google-vertex"), "google");
  assert.equal(inferModelFamily("internal-proxy", "openai"), "openai");
  assert.equal(inferModelFamily("local-endpoint", "ollama"), "unknown");
});

test("dc-model-family: checkFamilyIndependence verifies cognitive divergence between candidates", () => {
  // Divergent families -> independent
  const res1 = checkFamilyIndependence("gemini-3.8-flash", "claude-3-5-sonnet");
  assert.equal(res1.isIndependent, true);
  assert.equal(res1.familyA, "google");
  assert.equal(res1.familyB, "anthropic");
  assert.equal(res1.warning, undefined);

  // Same family (e.g. Anthropic vs Claude via Cursor/OpenCode) -> warning of bias
  const res2 = checkFamilyIndependence("cursor/claude-3-5-sonnet", "anthropic/claude-3-7-sonnet");
  assert.equal(res2.isIndependent, false);
  assert.equal(res2.familyA, "anthropic");
  assert.equal(res2.familyB, "anthropic");
  assert.ok(res2.warning?.includes("ANTHROPIC"));
  assert.ok(res2.warning?.includes("sesgo inductivo"));

  // Two OpenAI models -> not independent
  const res3 = checkFamilyIndependence("gpt-4o", "o3-mini");
  assert.equal(res3.isIndependent, false);
  assert.equal(res3.familyA, "openai");
  assert.equal(res3.familyB, "openai");
  assert.ok(res3.warning?.includes("OPENAI"));
});
