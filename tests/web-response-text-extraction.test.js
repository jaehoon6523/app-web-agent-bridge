import assert from "node:assert/strict";
import { createHash, webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

test("assistant extraction selects the full response over a short matching child", () => {
  const manifest = JSON.parse(readFileSync(new URL("../extension/manifest.json", import.meta.url), "utf8"));
  const scripts = manifest.content_scripts[0].js;
  assert.ok(scripts.indexOf("runtime/response-text.js") >= 0);
  assert.ok(scripts.indexOf("runtime/response-text.js") < scripts.indexOf("content.js"));
  const source = readFileSync(new URL("../extension/runtime/response-text.js", import.meta.url), "utf8");
  class HTMLElement {
    constructor(text = "") { this.innerText = text; this.textContent = text; }
  }
  const full = "판정\nCONTROLLER_PACKET_BEGIN\n{\"type\":\"REVIEW_ASSERTIONS\"}\nCONTROLLER_PACKET_END";
  const short = new HTMLElement("답");
  const long = new HTMLElement(full);
  const container = new HTMLElement(full);
  container.matches = () => false;
  container.querySelectorAll = (selector) => selector === ".markdown" ? [short, long] : [];
  const context = { HTMLElement, selectorTelemetry:new Map(), TextEncoder, crypto:webcrypto };
  vm.createContext(context);
  vm.runInContext(source, context, { filename:"extension/runtime/response-text.js" });
  assert.equal(context.ChatGptBridgeResponseText.elementText(container, [".markdown"], context.selectorTelemetry), full);
  assert.equal(context.selectorTelemetry.get("messageContent"), ".markdown");
  container.querySelectorAll = () => [short];
  assert.equal(context.ChatGptBridgeResponseText.elementText(container, [".markdown"], context.selectorTelemetry), full);
  assert.equal(context.selectorTelemetry.get("messageContent"), "messageContainer:packet");
  const localized = full.replace("CONTROLLER_PACKET_BEGIN", "답변시작").replace("CONTROLLER_PACKET_END", "답변끝");
  container.innerText = localized;
  context.selectorTelemetry.clear();
  assert.equal(context.ChatGptBridgeResponseText.elementText(container, [".markdown"], context.selectorTelemetry), localized);
  assert.equal(context.selectorTelemetry.get("messageContent"), "messageContainer:packet");
  const json = JSON.stringify({ type: "REQUIREMENTS_PROPOSAL", summary: "첫 줄 변경" }, null, 2);
  container.innerText = json;
  context.selectorTelemetry.clear();
  assert.equal(context.ChatGptBridgeResponseText.elementText(container, [".markdown"], context.selectorTelemetry), json);
  assert.equal(context.selectorTelemetry.get("messageContent"), "messageContainer:packet");
});

test("received Diff falls back to the full stored user message when selected text is truncated", async () => {
  const source = readFileSync(new URL("../extension/runtime/response-text.js", import.meta.url), "utf8");
  const context = { TextEncoder, crypto:webcrypto };
  vm.createContext(context);
  vm.runInContext(source, context, { filename:"extension/runtime/response-text.js" });
  const diff = "diff --git a/a.js b/a.js\n+한글\n";
  const full = `prompt\n--- Git Diff 시작 ---\n${diff}--- Git Diff 끝 ---\n끝`;
  const result = await context.ChatGptBridgeResponseText.receivedDiff(full.slice(0, 40))
    ?? await context.ChatGptBridgeResponseText.receivedDiff(full);
  assert.deepEqual(JSON.parse(JSON.stringify(result)), {
    utf8Bytes:Buffer.byteLength(diff), sha256:createHash("sha256").update(diff).digest("hex"),
  });
});
