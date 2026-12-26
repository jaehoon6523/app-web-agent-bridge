import { preparePageRuntime } from "./page-runtime-fixture.mjs";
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
  preparePageRuntime(context);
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

test("Claude assistant-message container is read as a role-scoped response candidate", () => {
  class Element {
    constructor(text, attrs = {}, order = 0) {
      this.textContent = text; this.innerText = text; this.attrs = attrs; this.order = order;
      this.parentElement = null; this.isConnected = true;
    }
    matches() { return false; }
    getAttribute(name) { return this.attrs[name] ?? null; }
    closest(selector) {
      for (let node = this; node; node = node.parentElement) {
        if (selector === "article" && node.tagName === "ARTICLE") return node;
      }
      return null;
    }
    getBoundingClientRect() { return {width:100,height:30}; }
    compareDocumentPosition(other) { return this.order < other.order ? 4 : this.order > other.order ? 2 : 0; }
    contains(node) { for (let item=node; item; item=item.parentElement) if (item===this) return true; return false; }
    querySelector() { return null; }
  }
  class Article extends Element { constructor(text, order) { super(text, {role:"article"}, order); this.tagName="ARTICLE"; } }
  Object.setPrototypeOf(Element.prototype, class HTMLElement {}.prototype);
  Object.setPrototypeOf(Article.prototype, Element.prototype);
  const userArticle = new Article("prompt",1), user = new Element("prompt",{"data-testid":"user-message"},1);
  user.parentElement = userArticle;
  const assistantArticle = new Article("answer",2), assistant = new Element("answer",{"data-testid":"assistant-message"},2);
  assistant.parentElement = assistantArticle;
  const selectorNodes = new Map([
    ['[data-testid="user-message"]',[user]], ['[data-testid="human-message"]',[]],
    ['[data-user-message-bubble="true"]',[]], ['[data-testid="assistant-message"]',[assistant]],
    ['.font-claude-response',[]], ['[data-testid="chat-message-content"]',[]],
    ['[data-testid="ai-message"]',[]], ['.font-claude-message',[]], ['[data-message-author-role]',[]],
  ]);
  const provider=loadClaudeProvider({HTMLElement:Element,
    getComputedStyle:()=>({visibility:"visible",display:"block"}),
    document:{querySelectorAll:selector=>selectorNodes.get(selector)??[]}});
  const messages=provider.readMessages();
  assert.deepEqual(Array.from(messages,({role,text,index})=>({role,text,index})),[
    {role:"user",text:"prompt",index:0},{role:"assistant",text:"answer",index:1},
  ]);
  assert.notEqual(messages[0].id,messages[1].id);
  assert.equal(messages[1].element,assistant);
  assert.equal(messages[0].id,"claude-dom:1");
  assert.deepEqual(JSON.parse(JSON.stringify(messages[0].identity)),{
    id:"claude-dom:1",kind:"DOCUMENT_LOCAL",source:"ELEMENT_WEAKMAP",
  });
  assert.equal(provider.identifyMessage(userArticle).kind,"DOCUMENT_LOCAL");
});

test("Claude assistant body extraction excludes its accessibility heading and surrounding controls", () => {
  class Element {
    constructor(text, attrs = {}, order = 0) { this.textContent=text; this.innerText=text; this.attrs=attrs; this.order=order; this.parentElement=null; this.isConnected=true; }
    matches() { return false; }
    getAttribute(name) { return this.attrs[name] ?? null; }
    closest(selector) { for(let node=this;node;node=node.parentElement) if(selector==="article"&&node.tagName==="ARTICLE") return node; return null; }
    getBoundingClientRect() { return {width:100,height:30}; }
    compareDocumentPosition(other) { return this.order<other.order?4:this.order>other.order?2:0; }
    contains(node) { for(let item=node;item;item=item.parentElement) if(item===this)return true; return false; }
    querySelector() { return null; }
    querySelectorAll(selector) { return selector===".prose"&&this.prose?[this.prose]:[]; }
  }
  class Article extends Element { constructor(text,order){super(text,{role:"article"},order);this.tagName="ARTICLE";} }
  const body=new Element("answer only");
  const userArticle=new Article("prompt",1),user=new Element("prompt",{"data-testid":"user-message"},1); user.parentElement=userArticle;
  const assistantArticle=new Article("Claude response: answer only Copy",2);
  const assistant=new Element("Claude response: answer only Copy",{"data-testid":"assistant-message"},2);
  assistant.parentElement=assistantArticle; assistant.prose=body; body.parentElement=assistant;
  const selectorNodes=new Map([
    ['[data-testid="user-message"]',[user]],['[data-testid="human-message"]',[]],['[data-user-message-bubble="true"]',[]],
    ['[data-testid="assistant-message"]',[assistant]],['.font-claude-response',[]],['[data-testid="chat-message-content"]',[]],
    ['[data-testid="ai-message"]',[]],['.font-claude-message',[]],['[data-message-author-role]',[]],
  ]);
  const responseText={messageBodyText:element=>element.innerText};
  const provider=loadClaudeProvider({HTMLElement:Element,WebBridgeResponseText:responseText,
    getComputedStyle:()=>({visibility:"visible",display:"block"}),
    document:{querySelectorAll:selector=>selectorNodes.get(selector)??[]}});
  assert.equal(provider.readMessages()[1].text,"answer only");
});

test("Claude recovery completion requires the observed provider completion status", () => {
  class Element {
    constructor(text="",attrs={}){this.textContent=text;this.attrs=attrs;this.isConnected=true;this.parentElement=null;}
    getAttribute(name){return this.attrs[name]??null;}
    closest(){return null;}
    querySelector(){return null;}
    matches(){return false;}
    getBoundingClientRect(){return {width:100,height:20};}
  }
  const assistant=new Element("answer");
  const complete=new Element("Claude가 응답을 완료했습니다",{role:"status"});
  const nodes=new Map([['[role="status"]',[complete]]]);
  const responseText={responseCompletion:()=>"AWAIT_COPY_CONFIRMATION"};
  const provider=loadClaudeProvider({HTMLElement:Element,WebBridgeResponseText:responseText,
    getComputedStyle:()=>({visibility:"visible",display:"block"}),
    document:{querySelectorAll:selector=>nodes.get(selector)??[]}});
  assert.equal(provider.assistantCompletion(assistant),"PROVIDER_COMPLETION_STATUS");
  nodes.set('[role="status"]',[new Element("Unrelated status",{role:"status"})]);
  assert.equal(provider.assistantCompletion(assistant),"AWAIT_COPY_CONFIRMATION");
});

test("Claude page errors remain visible to preflight even when the composer still exists", () => {
  class Element {
    parentElement = null;
    files = undefined;
    closest() { return null; }
    querySelectorAll() { return []; }
    getBoundingClientRect() { return {width:200,height:40}; }
  }
  const composer=new Element();
  const document={title:"Claude",body:{innerText:"Something went wrong. Internal server error."},
    querySelectorAll(selector) {
      if (selector.includes("[contenteditable=\"true\"]")) return [composer];
      return [];
    }};
  const provider=loadClaudeProvider({HTMLElement:Element,HTMLTextAreaElement:class {},HTMLInputElement:class {},
    getComputedStyle:()=>({visibility:"visible",display:"block"}),document,location:{href:"https://claude.ai/chat/synthetic"}});
  const state=provider.inspectPageState();
  assert.equal(state.status,"CLAUDE_ERROR_PAGE");
  assert.equal(state.composerPresent,true);
  assert.equal(state.composerEmpty,true);
  assert.equal(state.attachmentsPresent,false);
});

test("Claude response diagnostics count assistant nodes and error shells without reading their text", () => {
  const assistant={};
  const document={querySelectorAll(selector) {
    if (selector === ".font-claude-response" || selector === '[data-message-author-role="assistant"]'
      || selector === '[data-testid*="message"]' || selector === '[data-message-id], [data-message-uuid], [data-test-render-count]') return [assistant];
    if (selector === '[data-message-author-role]' || selector === '[data-testid*="assistant"], [data-testid*="response"], [data-testid*="ai-message"]'
      || selector === '[data-testid*="chat-message"]') return [assistant];
    return [];
  }};
  const provider=loadClaudeProvider({document,location:{href:"https://claude.ai/chat/synthetic"}});
  assert.deepEqual({...provider.responseDiagnostics()}, {
    assistantSelectorNodeCount:1,assistantSemanticNodeCount:1,messageAuthorRoleNodeCount:1,
    assistantLikeTestIdNodeCount:1,chatMessageTestIdNodeCount:1,messageTestIdNodeCount:1,
    messageIdentityNodeCount:1,alertNodeCount:0,
  });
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
  assert.ok(claudeSource.includes("function userMessageIdentity(node)"));
  assert.equal((claudeSource.match(/assertCanMutate\?\.\(\);/gu) ?? []).length, 2);
  const page = loadClaudeProvider();
  assert.equal(page.matches("https://claude.ai/new"),true);
  for (const path of ["/new/x","/chat/","/chat/a/b","/chat/a%20b"]) {
    assert.equal(page.matches("https://claude.ai"+path),false);
  }

});

test("Claude user message identity is separate from exact body extraction", () => {
  class MessageElement {
    constructor(text, attributes = {}, order = 1, buttonText = []) {
      this.textContent = text;
      this.innerText = text;
      this.attributes = attributes;
      this.parentElement = null;
      this.order = order;
      this.buttonText = buttonText;
      this.id = attributes.id ?? "";
    }
    getAttribute(name) { return this.attributes[name] ?? null; }
    closest(selector) {
      for (let node = this; node; node = node.parentElement) {
        if (selector === "[data-message-id]" && node.getAttribute("data-message-id")) return node;
        if (selector === "[data-message-uuid]" && node.getAttribute("data-message-uuid")) return node;
        if (selector === "[data-test-render-count]" && node.getAttribute("data-test-render-count")) return node;
      }
      return null;
    }
    contains(node) { return node === this || node.parentElement === this; }
    compareDocumentPosition(other) { return this.order < other.order ? 4 : this.order > other.order ? 2 : 0; }
    querySelector(selector) { return selector.includes("button") && this.buttonText.length ? {} : null; }
    querySelectorAll(selector) {
      if (selector.includes("button")) return this.buttonText.map(text => ({ text, remove() {
        this.owner.textContent = this.owner.textContent.replace(this.text, "");
      }, owner:this }));
      return [];
    }
    cloneNode() {
      const copy = new MessageElement(this.textContent, this.attributes, this.order, [...this.buttonText]);
      return copy;
    }
  }
  const prompt = "synthetic exact prompt";
  const makeMessage = ({order, wrapperAttributes, wrapperText, selectorNodes, buttonText = ["복사", "입력 작업"]}) => {
    const wrapper = new MessageElement(wrapperText ?? "주변 UI", wrapperAttributes, order, buttonText);
    const nodes = selectorNodes.map(({selector, text = prompt, attributes = {}}) => {
      const node = new MessageElement(text, attributes, order);
      node.parentElement = wrapper;
      return {selector, node};
    });
    return {wrapper, nodes};
  };
  const cases = [
    makeMessage({order:1, wrapperAttributes:{"data-test-render-count":"1"},
      wrapperText:`앞 UI${prompt}뒤 UI`, selectorNodes:[{selector:'[data-testid="user-message"]'}]}),
    makeMessage({order:2, wrapperAttributes:{"data-message-id":"msg-id-1"},
      wrapperText:`버튼 전${prompt}버튼 후`, selectorNodes:[{selector:'[data-testid="human-message"]'}]}),
    makeMessage({order:3, wrapperAttributes:{"data-message-uuid":"msg-uuid-1"},
      wrapperText:`도구${prompt}더 보기`, selectorNodes:[{selector:'[data-user-message-bubble="true"]'}]}),
    makeMessage({order:4, wrapperAttributes:{"data-message-id":"msg-duplicate-selector"},
      wrapperText:`중복 UI${prompt}`, selectorNodes:[
        {selector:'[data-testid="user-message"]'},
        {selector:'[data-testid="human-message"]', text:`다른 selector ${prompt}`},
      ]}),
    makeMessage({order:5, wrapperAttributes:{"data-message-id":"msg-same-body-a"},
      wrapperText:prompt, selectorNodes:[{selector:'[data-testid="user-message"]'}]}),
    makeMessage({order:6, wrapperAttributes:{"data-message-id":"msg-same-body-b"},
      wrapperText:prompt, selectorNodes:[{selector:'[data-testid="user-message"]'}]}),
  ];
  const selectorResults = new Map();
  for (const item of cases.flatMap(item => item.nodes)) {
    selectorResults.set(item.selector, [...(selectorResults.get(item.selector) ?? []), item.node]);
  }
  const responseTextContext = {URL, Object, String, Map, WeakMap, setTimeout, clearTimeout, console};
  responseTextContext.globalThis = responseTextContext;
  vm.runInNewContext(fs.readFileSync(new URL("../extension/runtime/response-text.js", import.meta.url), "utf8"), responseTextContext);
  class HTMLElement { }
  Object.setPrototypeOf(MessageElement.prototype, HTMLElement.prototype);
  const provider = loadClaudeProvider({
    WebBridgeResponseText:responseTextContext.WebBridgeResponseText,
    HTMLElement,
    document:{ querySelectorAll(selector) { return selectorResults.get(selector) ?? []; } },
  });

  const messages = provider.readMessages();
  assert.equal(messages.length, 6, "multiple selectors for one stable message deduplicate; distinct same-body messages remain separate");
  assert.deepEqual(Array.from(messages, message => message.text), Array(6).fill(prompt));
  assert.equal(messages[0].id, "claude-dom:1", "render-count wrapper is not treated as the body or stable ID");
  assert.equal(messages[1].id, "msg-id-1");
  assert.equal(messages[2].id, "msg-uuid-1");
  assert.equal(messages[3].id, "msg-duplicate-selector");
  assert.equal(messages[4].id, "msg-same-body-a");
  assert.equal(messages[5].id, "msg-same-body-b");
  assert.ok(messages.every(message => message.element !== cases.find(item => item.wrapper.getAttribute("data-message-id") === message.id)?.wrapper));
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
