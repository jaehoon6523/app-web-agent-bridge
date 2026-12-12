import assert from "node:assert/strict";
import { createHash, webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

test("assistant extraction preserves the message body's exact DOM text without trimming or longest-fragment selection", () => {
  const manifest = JSON.parse(readFileSync(new URL("../extension/manifest.json", import.meta.url), "utf8"));
  const scripts = manifest.content_scripts[0].js;
  assert.ok(scripts.indexOf("runtime/response-text.js") >= 0);
  assert.ok(scripts.indexOf("runtime/response-text.js") < scripts.indexOf("content.js"));
  const source = readFileSync(new URL("../extension/runtime/response-text.js", import.meta.url), "utf8");
  class HTMLElement {
    constructor(text = "") { this.innerText = text.trim(); this.textContent = text; }
    matches() { return false; }
    querySelector(selector) { return selector === ".markdown" ? this.child : null; }
  }
  const full = "  # 의견\n\n```js\nconst x = 1;\n```\n";
  const container = new HTMLElement(full);
  container.child = new HTMLElement("답");
  const context = { HTMLElement, selectorTelemetry:new Map(), crypto:webcrypto, TextEncoder };
  vm.createContext(context);
  vm.runInContext(source, context, { filename:"extension/runtime/response-text.js" });
  assert.equal(context.ChatGptBridgeResponseText.elementText(container, [".markdown"], context.selectorTelemetry), full);
  assert.equal(context.selectorTelemetry.get("messageContent"), ".markdown");
  container.child = null;
  context.selectorTelemetry.clear();
  assert.equal(context.ChatGptBridgeResponseText.elementText(container, [".markdown"], context.selectorTelemetry), full);
  assert.match(context.selectorTelemetry.get("messageContent"), /textContent/u);
});

test("browser-observed Diff hash is computed from the actual user message text", async () => {
  const source = readFileSync(new URL("../extension/runtime/response-text.js", import.meta.url), "utf8");
  const context = { crypto:webcrypto, TextEncoder };
  vm.createContext(context);
  vm.runInContext(source, context);
  const diff = "diff --git a/status.txt b/status.txt\n-PENDING\n+READY\n+--- Git Diff 시작 ---\n+--- Git Diff 끝 ---\nKEEP\n";
  const prompt = `review text\n--- Git Diff 시작 ---\n${diff}--- Git Diff 끝 ---\nclosing text`;
  const observed = await context.ChatGptBridgeResponseText.receivedDiff(prompt);
  assert.deepEqual(JSON.parse(JSON.stringify(observed)), {
    utf8Bytes:Buffer.byteLength(diff), sha256:createHash("sha256").update(diff).digest("hex"),
  });
  assert.equal(await context.ChatGptBridgeResponseText.receivedDiff("no Diff markers"), null);
  assert.equal(await context.ChatGptBridgeResponseText.receivedDiff(prompt + "\n--- Git Diff 끝 ---"), null);
});
