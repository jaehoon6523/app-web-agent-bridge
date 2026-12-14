import { backgroundRequest } from './helpers/background-request.mjs';
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";

const ROOT = path.resolve(import.meta.dirname, "..");
const SELECTOR_FILES = [
  "selector-version.js",
  "composer-selectors.js",
  "send-button-selectors.js",
  "stop-button-selectors.js",
  "message-selectors.js",
];

test("selector scripts build an ordered, versioned registry without orchestration dependencies", async () => {
  const context = {};
  context.globalThis = context;
  vm.createContext(context);
  for (const file of SELECTOR_FILES) {
    const source = await readFile(path.join(ROOT, "extension", "selectors", file), "utf8");
    vm.runInContext(source, context, { filename: file });
  }
  const registry = context.ChatGptBridgeSelectors;
  assert.match(registry.version, /^\d{4}-\d{2}-\d{2}\.\d+$/);
  for (const group of ["composer", "sendButton", "stopButton", "message", "messageContainer", "messageContent"]) {
    assert.ok(Array.isArray(registry.groups[group]));
    assert.ok(registry.groups[group].length > 0);
  }
  assert.equal(registry.groups.composer[0], "#prompt-textarea");
  assert.equal(registry.groups.sendButton[0], "button[data-testid='send-button']");
  assert.equal(registry.groups.message[0], "[data-testid^='conversation-turn-']");
  assert.ok(registry.groups.message.includes(".user-turn, .agent-turn, .assistant-turn"));
  const calls = [];
  const fallback = registry.resolveFirst("composer", (selector) => {
    calls.push(selector);
    return selector === registry.groups.composer[1] ? [{ id: "fallback" }] : [];
  });
  assert.equal(fallback.selector, registry.groups.composer[1]);
  assert.deepEqual(calls, [...registry.groups.composer].slice(0, 2));
  assert.equal(registry.resolveFirst("composer", () => []), null);
});

test("extension manifest targets registered Web providers and loads selectors before content logic", async () => {
  const manifest = JSON.parse(await readFile(path.join(ROOT, "extension", "manifest.json"), "utf8"));
  assert.deepEqual(manifest.host_permissions, ["https://chatgpt.com/*", "https://claude.ai/*"]);
  assert.deepEqual(manifest.content_scripts[0].matches, ["https://chatgpt.com/*", "https://claude.ai/*"]);
  assert.deepEqual(manifest.content_scripts[0].js.slice(0, 5), SELECTOR_FILES.map((file) => `selectors/${file}`));
  assert.ok(manifest.content_scripts[0].js.includes("runtime/providers/chatgpt-page.js"));
  assert.ok(manifest.content_scripts[0].js.includes("runtime/providers/claude-page.js"));
  assert.equal(manifest.content_scripts[0].js.at(-1), "content.js");
});

test('pairing opens exactly one local page and rejects unsafe controller settings',async()=>{
  for (const [url,expected] of [
    ['ws://127.0.0.1:8813/ws/extension','http://127.0.0.1:8813/extension-pairing.html'],
    ['ws://localhost:9876/other','http://localhost:9876/extension-pairing.html'],
    ['ws://remote.invalid/ws'],['ws://localhost/ws?secret=x'],['ws://localhost/ws#data'],
    ['ws://user@localhost/ws'],['https://localhost/ws']
  ]) {
    const {reply,created,sent}=await backgroundRequest({controllerUrl:url,message:{type:'bridge.openPairing'}});
    assert.equal(reply.ok,Boolean(expected),url);
    assert.deepEqual(created,expected?[{url:expected}]:[],url);
    assert.deepEqual(sent,[]);
  }
});

// Keep the architectural boundary separate from the URL behavior above.
// Provider navigation belongs to the provider modules. The background layer
// may have at most one direct creation site (local pairing).
test('background navigation boundary excludes provider bootstrap and credential forwarding',async()=>{
  let sites=0;
  for (const name of ['background.js','controller-connection.js']) {
    const text=await readFile(path.join(ROOT,'extension',name),'utf8');
    // Structural dependency policy only. The event test checks the actual URL
    // and tab effect, without requiring a particular handler name or layout.
    assert.doesNotMatch(text,/controllerToken|selectedTabId/);
    assert.doesNotMatch(text,/searchParams\s*\.\s*set\b/);
    sites+=(text.match(/\bchrome\s*\.\s*tabs\s*\.\s*create\b/g)??[]).length;
  }
  assert.ok(sites<=1,'Unexpected direct tab creation sites: '+sites);
});
