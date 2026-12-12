import assert from "node:assert/strict";
import test from "node:test";

import {
  CHATGPT_WEB_PROVIDER,
  CLAUDE_WEB_PROVIDER,
  canonicalWebConversationUrl,
  createWebConversationProviderRegistry,
  extractWebConversationId,
  isWebProviderRootUrl,
  webConversationProviderForUrl,
  webConversationProvider,
} from "../src/runtime/web/provider-registry.js";
import {
  canonicalChatGptUrl,
  conversationIdFromUrl,
  createWebTargetProviderRegistry,
} from "../extension/runtime/conversation.js";
import { CLAUDE_WEB_TARGET_PROVIDER } from "../extension/runtime/provider-target.js";

test("default Web provider registry preserves the existing ChatGPT URL contract", () => {
  assert.equal(canonicalWebConversationUrl("https://chatgpt.com/c/example/?x=1#part"),
    "https://chatgpt.com/c/example");
  assert.equal(extractWebConversationId("https://chatgpt.com/uc/example"), "example");
  assert.equal(extractWebConversationId("https://chatgpt.com/c/WEB:temporary"), null);
  assert.equal(isWebProviderRootUrl("https://chatgpt.com/"), true);
  assert.equal(webConversationProviderForUrl("https://chatgpt.com/c/example")?.provider, "CHATGPT_WEB");
  assert.equal(canonicalChatGptUrl("https://chatgpt.com/c/example/?x=1"), "https://chatgpt.com/c/example");
  assert.equal(conversationIdFromUrl("https://chatgpt.com/c/example"), "example");
});

test("server and extension do not bind temporary local ChatGPT conversation IDs", () => {
  for (const parse of [extractWebConversationId, conversationIdFromUrl]) {
    for (const id of ["local-chatgpt:temporary", "local-chatgpt%3Atemporary", "WEB%3Atemporary"]) {
      assert.equal(parse("https://chatgpt.com/c/" + id), null);
    }
    assert.equal(parse("https://chatgpt.com/c/6aeb2853-0a84-83ee-9660-b67ccbd58ee9"),
      "6aeb2853-0a84-83ee-9660-b67ccbd58ee9");
  }
});


test("default Web provider registries include Claude without accepting unrelated Claude pages", () => {
  assert.equal(CLAUDE_WEB_PROVIDER.rootUrl, "https://claude.ai/new");
  assert.equal(CLAUDE_WEB_TARGET_PROVIDER.rootUrl, "https://claude.ai/new");
  assert.equal(webConversationProvider("CLAUDE_WEB")?.provider, "CLAUDE_WEB");
  assert.equal(canonicalWebConversationUrl("https://claude.ai/chat/example/?x=1#part"),
    "https://claude.ai/chat/example");
  assert.equal(extractWebConversationId("https://claude.ai/chat/example"), "example");
  assert.equal(isWebProviderRootUrl("https://claude.ai/new"), true);
  assert.equal(webConversationProviderForUrl("https://claude.ai/settings"), null);

  const extensionRegistry = createWebTargetProviderRegistry();
  assert.equal(extensionRegistry.providerForUrl("https://claude.ai/chat/example")?.provider, "CLAUDE_WEB");
  assert.equal(extensionRegistry.canonicalize("https://claude.ai/chat/example/?x=1"), "https://claude.ai/chat/example");
  assert.equal(extensionRegistry.conversationIdFromUrl("https://claude.ai/chat/example"), "example");
  assert.equal(extensionRegistry.providerForUrl("https://claude.ai/settings"), null);
});

test("provider registries accept a distinct future provider without weakening unknown-host rejection", () => {
  const testProvider = Object.freeze({
    provider:"TEST_WEB",
    rootUrl:"https://example.test/",
    urlPatterns:Object.freeze(["https://example.test/*"]),
    canonicalize(value) {
      let url;
      try { url = new URL(value); } catch { return null; }
      if (url.protocol !== "https:" || url.hostname !== "example.test") return null;
      url.search = ""; url.hash = ""; url.username = ""; url.password = "";
      const path = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, "") : url.pathname;
      return `${url.origin}${path}`;
    },
    conversationIdFromUrl(value) {
      const canonical = this.canonicalize(value);
      if (!canonical) return null;
      const parts = new URL(canonical).pathname.split("/").filter(Boolean);
      return parts[0] === "chat" && parts[1] ? decodeURIComponent(parts[1]) : null;
    },
  });

  const controllerRegistry = createWebConversationProviderRegistry([
    CHATGPT_WEB_PROVIDER,
  CLAUDE_WEB_PROVIDER,
    testProvider,
  ]);
  assert.equal(controllerRegistry.providerForUrl("https://example.test/chat/abc")?.provider, "TEST_WEB");
  assert.equal(controllerRegistry.canonicalize("https://example.test/chat/abc/?q=1"), "https://example.test/chat/abc");
  assert.equal(controllerRegistry.conversationIdFromUrl("https://example.test/chat/abc"), "abc");
  assert.equal(controllerRegistry.providerForUrl("https://unknown.test/chat/abc"), null);

  const extensionRegistry = createWebTargetProviderRegistry([testProvider]);
  assert.equal(extensionRegistry.providerForUrl("https://example.test/chat/abc")?.provider, "TEST_WEB");
  assert.equal(extensionRegistry.conversationIdFromUrl("https://example.test/chat/abc"), "abc");
  assert.equal(extensionRegistry.providerForUrl("https://unknown.test/chat/abc"), null);
});
