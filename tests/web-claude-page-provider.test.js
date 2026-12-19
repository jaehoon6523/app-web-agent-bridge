import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { webcrypto } from "node:crypto";

const registrySource = fs.readFileSync(new URL("../extension/runtime/page-provider-registry.js", import.meta.url), "utf8");
const claudeSource = fs.readFileSync(new URL("../extension/runtime/providers/claude-page.js", import.meta.url), "utf8");
const learnedSource = fs.readFileSync(new URL("../extension/runtime/learned-composer.js", import.meta.url), "utf8");
const manifest = JSON.parse(fs.readFileSync(new URL("../extension/manifest.json", import.meta.url), "utf8"));

function loadClaudeProvider(pageContext = {}) {
  const context = { URL, WeakMap, Map, Object, TypeError, console, setTimeout, clearTimeout, DOMException,
    ...pageContext };
  context.globalThis = context;
  vm.runInNewContext(registrySource, context, { filename:"page-provider-registry.js" });
  if (pageContext.chrome) vm.runInNewContext(learnedSource, context);
  vm.runInNewContext(claudeSource, context, { filename:"claude-page.js" });
  return context.WebBridgePageProviders.provider("CLAUDE_WEB");
}

test("Claude page provider uses the strict /new and /chat/{id} URL contract", () => {
  const provider = loadClaudeProvider();
  assert.ok(provider);
  assert.equal(provider.rootUrl, "https://claude.ai/new");
  assert.equal(provider.canonicalizeUrl("https://claude.ai/new?x=1#y"), "https://claude.ai/new");
  assert.equal(provider.canonicalizeUrl("https://claude.ai/chat/abc/?x=1"), "https://claude.ai/chat/abc");
  assert.equal(provider.conversationIdFromUrl("https://claude.ai/chat/abc"), "abc");
  assert.equal(provider.conversationIdFromUrl("https://claude.ai/new"), null);
  assert.equal(provider.canonicalizeUrl("https://claude.ai/"), null);
  assert.equal(provider.canonicalizeUrl("https://claude.ai/settings"), null);
  assert.equal(provider.canonicalizeUrl("https://claude.ai/project/example"), null);
  assert.equal(provider.canonicalizeUrl("https://example.com/chat/abc"), null);
});

test("Claude composer discovery stages only verified rules and rolls back without reloading", async () => {
  const data = {};
  const storage = {
    async get(key) { return structuredClone({ [key]:data[key] }); },
    async set(update) { Object.assign(data, structuredClone(update)); },
  };
  let pending = Promise.resolve();
  const locks = { request(_key, callback) {
    const result = pending.then(callback);
    pending = result.catch(() => {});
    return result;
  } };
  const context = { crypto:webcrypto, TextEncoder, navigator:{locks} };
  context.globalThis = context;
  vm.runInNewContext(learnedSource, context);
  const manager = context.BridgeLearnedComposer.create("CLAUDE_WEB", storage, { failureLimit:2 });
  class Composer {
    localName = "textarea";
    value = "";
    focus() {}
    dispatchEvent() {}
    closest() { return null; }
    matches(selector) { return selector === "main textarea, main [contenteditable='true']"; }
    getAttribute(name) { return name === "data-testid" ? "fixture-new-editor" : null; }
    getBoundingClientRect() { return { width:200, height:40 }; }
  }
  const composer = new Composer();
  Object.defineProperty(Composer.prototype, "value", {
    get() { return this.text; }, set(value) { this.text = value; },
  });
  delete composer.value;
  composer.value = "";
  class Button extends Composer {
    click() { submitted = composer.value; }
  }
  const button = new Button();
  const selector = 'textarea[data-testid="fixture-new-editor"]';
  let present = true;
  let submitted = null;
  const document = { querySelectorAll(query) {
    if (query === selector || query.startsWith("main textarea")) return present ? [composer] : [];
    return query === 'button[data-testid="chat-input-send"]' ? [button] : [];
  } };
  const provider = loadClaudeProvider({
    chrome:{storage:{local:storage}}, navigator:{locks}, HTMLElement:Composer, HTMLTextAreaElement:Composer,
    HTMLInputElement:class {}, getComputedStyle:() => ({ visibility:"visible", display:"block" }),
    InputEvent:class {}, Event:class {}, TextEncoder, crypto:webcrypto, document,
    location:{href:"https://claude.ai/new"},
  });
  assert.equal(provider.inspectPageState().composerFailure.candidate, selector);
  await assert.rejects(manager.stage(selector, "a".repeat(64), async ({version}) => ({
    version, fixturePassed:true, livePairVerified:false, evidenceRef:"fixture-only",
  })), /COMPOSER_VERIFICATION_REQUIRED/);
  assert.equal(Object.keys(data).length, 0);
  // Simulated trusted receipt exercises the lifecycle independently of Claude authentication.
  const version = await manager.stage(selector, "a".repeat(64), async ({version}) => ({
    version, fixturePassed:true, livePairVerified:true, evidenceRef:"simulated-receipt",
  }));
  assert.equal(await manager.active(), null);
  await manager.approve(version);
  await provider.submitPrompt("fixture prompt", new AbortController().signal, { attemptId:"turn-1" });
  assert.equal(submitted, "fixture prompt");
  const page = provider.inspectPageState();
  assert.equal(page.composerEmpty, !composer.value.trim());
  assert.equal(page.attachmentCount, 0);
  assert.equal(page.attachmentsPresent, false);
  present = false;
  await manager.recordAttempt(version, "turn-2", false);
  await manager.recordAttempt(version, "turn-3", true);
  await manager.recordAttempt(version, "turn-4", false);
  await manager.recordAttempt(version, "turn-2", false);
  assert.equal((await manager.active()).version, version);
  await Promise.all([
    manager.recordAttempt(version, "turn-5", false),
    manager.recordAttempt(version, "turn-6", false),
  ]);
  assert.equal(await manager.active(), null);
  assert.equal(data["bridge.learnedComposer.CLAUDE_WEB"].history[0].version, version);
  const concurrentVersion = await manager.stage(selector, "b".repeat(64), async ({version}) => ({
    version, fixturePassed:true, livePairVerified:true, evidenceRef:"simulated-receipt",
  }));
  await manager.approve(concurrentVersion);
  const otherManager = context.BridgeLearnedComposer.create("CLAUDE_WEB", storage, {failureLimit:3});
  await Promise.all([
    otherManager.recordAttempt(concurrentVersion, "A", false),
    otherManager.recordAttempt(concurrentVersion, "B", false),
    otherManager.recordAttempt(concurrentVersion, "C", false),
  ]);
  const rolledBack = data["bridge.learnedComposer.CLAUDE_WEB"].versions.find(rule => rule.version === concurrentVersion);
  assert.equal(rolledBack.failures, 3);
  assert.deepEqual(rolledBack.observedAttemptIds, ["A", "B", "C"]);
  assert.equal(rolledBack.status, "ROLLED_BACK");
  assert.equal(data["bridge.learnedComposer.CLAUDE_WEB"].history.filter(row => row.version === concurrentVersion).length, 1);

});

test("manifest loads the Claude page provider before shared content orchestration", () => {
  assert.ok(manifest.host_permissions.includes("https://claude.ai/*"));
  const script = manifest.content_scripts.find((entry) => entry.matches.includes("https://claude.ai/*"));
  assert.ok(script);
  const registryIndex = script.js.indexOf("runtime/page-provider-registry.js");
  const chatGptIndex = script.js.indexOf("runtime/providers/chatgpt-page.js");
  const claudeIndex = script.js.indexOf("runtime/providers/claude-page.js");
  const contentIndex = script.js.indexOf("content.js");
  assert.ok(registryIndex >= 0);
  assert.ok(chatGptIndex > registryIndex);
  assert.ok(claudeIndex > chatGptIndex);
  assert.ok(contentIndex > claudeIndex);
});

test("Claude adapter keeps mutation guarded and message identity element-scoped", () => {
  assert.ok(claudeSource.includes('[data-testid="chat-input"][contenteditable="true"]'));
  assert.ok(claudeSource.includes('[data-testid="user-message"]'));
  assert.ok(claudeSource.includes('.font-claude-response'));
  assert.ok(claudeSource.includes('button[aria-label="Send message"]'));
  assert.ok(claudeSource.includes("const ephemeralMessageIds = new WeakMap();"));
  assert.equal((claudeSource.match(/assertCanMutate\?\.\(\);/gu) ?? []).length, 2);
  assert.ok(claudeSource.includes('path !== "/new"'));
  assert.ok(claudeSource.includes('!/^\\/chat\\/[^/]+$/u.test(path)'));
});

test("Claude submission preserves an existing composer draft", async () => {
  class FakeHTMLElement {
    constructor(text) { this.innerText = text; this.textContent = text; this.focusCalls = 0; }
    getBoundingClientRect() { return { width:400, height:80 }; }
    getAttribute() { return null; }
    focus() { this.focusCalls += 1; }
  }
  const composer = new FakeHTMLElement("user draft");
  const provider = loadClaudeProvider({
    HTMLElement:FakeHTMLElement,
    HTMLTextAreaElement:class HTMLTextAreaElement {},
    HTMLInputElement:class HTMLInputElement {},
    getComputedStyle:() => ({ visibility:"visible", display:"block" }),
    document:{ querySelectorAll:() => [composer] },
  });
  let sendAttempted = false;
  await assert.rejects(provider.submitPrompt("Bridge prompt", new AbortController().signal, {
    observe:stage => { if (stage === "SEND_ATTEMPTED") sendAttempted = true; },
  }), { code:"COMPOSER_NOT_EMPTY" });
  assert.equal(composer.innerText, "user draft");
  assert.equal(composer.textContent, "user draft");
  assert.equal(composer.focusCalls, 1);
  assert.equal(sendAttempted, false);
});
test("Claude verifies the final composer and keeps edited or replaced drafts unsent", async () => {
  for (const mode of ["normal", "edited", "replaced"]) {
    class Element {
      innerText = "";
      isConnected = true;
      focus() {}
      getAttribute() { return null; }
      getBoundingClientRect() { return {width:300, height:50}; }
    }
    let editor = new Element();
    const clicks = [];
    const button = new Element();
    button.click = () => clicks.push(editor.innerText);
    const document = {
      querySelectorAll(q) {
        if (q === '[data-testid="chat-input"][contenteditable="true"]') return [editor];
        if (q === 'button[data-testid="chat-input-send"]') return [button];
        return [];
      },
      createRange:() => ({selectNodeContents() {}}),
      execCommand(_cmd, _ui, text) { editor.innerText = text; return true; },
    };
    const provider = loadClaudeProvider({ document,
      window:{getSelection:() => ({removeAllRanges(){}, addRange(){}})},
      HTMLElement:Element, HTMLTextAreaElement:class {}, HTMLInputElement:class {},
      getComputedStyle:() => ({visibility:"visible", display:"block"}),
    });
    const text = "Bridge prompt";
    const result = provider.submitPrompt(text, new AbortController().signal, { observe(stage) {
      if (stage !== "SEND_CONTROL") return;
      if (mode === "edited") editor.innerText = "user draft";
      if (mode === "replaced") {
        editor.isConnected = false;
        editor = new Element();
        editor.innerText = text;
      }
    } });
    if (mode === "normal") {
      await result;
      assert.deepEqual(clicks, [text]);
    } else {
      await assert.rejects(result, {code:"COMPOSER_OR_SEND_CONTROL_CHANGED"});
      assert.deepEqual(clicks, []);
      assert.equal(editor.innerText, mode === "edited" ? "user draft" : text);
    }
  }
});

test("one service-worker listener serializes attempts from different Claude tabs", async () => {
  const version = "b".repeat(64), key = "bridge.learnedComposer.CLAUDE_WEB";
  const data = {[key]:{versions:[{version,status:"ACTIVE",failures:0}],history:[]}};
  let listener;
  const ctx = {URL}; ctx.globalThis = ctx;
  vm.runInNewContext(learnedSource,ctx);
  ctx.BridgeLearnedComposer.installAttemptWriter({
    runtime:{id:"bridge",onMessage:{addListener(fn){listener=fn;}}},
    storage:{local:{async get(k){return structuredClone({[k]:data[k]});},
      async set(update){Object.assign(data,structuredClone(update));}}},
  });
  const receipts = await Promise.all([1,2,3].map(id => new Promise(resolve => {
    listener({type:"bridge.claude.composer-attempt",version,matched:false,
      attemptId:"plain_turn_00000000-0000-0000-0000-00000000000"+id},
    {id:"bridge",frameId:0,url:"https://claude.ai/new",tab:{id}},resolve);
  })));
  assert.ok(receipts.every(receipt => receipt.ok));
  assert.equal(data[key].versions[0].failures,3);
  assert.equal(data[key].versions[0].status,"ROLLED_BACK");
  assert.equal(data[key].history.length,1);
});

test("Claude provides plain submission fingerprints and preserves paragraph breaks", async () => {
  class Editor {}
  const editor = Object.assign(new Editor(), {
    childNodes:["A", "", "B"].map(text => ({nodeName:"P", childNodes:text
      ? [{nodeType:3, textContent:text}] : [{nodeName:"BR"}]})),
    getBoundingClientRect:() => ({width:200,height:60}),
    querySelectorAll:() => [], isConnected:true, innerText:"A\n\n\n\nB", textContent:"AB",
  });
  const context = {TextEncoder, crypto:webcrypto};
  context.globalThis = context;
  vm.runInNewContext(fs.readFileSync(new URL("../extension/runtime/response-text.js", import.meta.url), "utf8"), context);
  const provider = loadClaudeProvider({WebBridgeResponseText:context.WebBridgeResponseText,
    HTMLElement:Editor, HTMLTextAreaElement:class {}, HTMLInputElement:class {},
    getComputedStyle:() => ({visibility:"visible",display:"block",content:"none"}),
    document:{querySelectorAll:selector => selector.startsWith('[data-testid="chat-input"]') ? [editor] : []}});
  const fingerprint = await provider.inspectComposerFingerprint();
  assert.equal(fingerprint.metrics.editable.sha256, (await provider.utf8Fingerprint("A\n\nB")).sha256);
  assert.equal(await provider.receivedDiff("A\n\nB"), null);
});
