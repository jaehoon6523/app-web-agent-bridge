import { preparePageRuntime } from "./page-runtime-fixture.mjs";
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import vm from "node:vm";
import {fixtureMessage} from "./helpers/aud14-dom.js";
import {webProviderCatalog} from "../src/domain/web-provider-catalog.js";

const registrySource = fs.readFileSync(new URL("../extension/runtime/page-provider-registry.js", import.meta.url), "utf8");
const contentSource = fs.readFileSync(new URL("../extension/content.js", import.meta.url), "utf8");
const manifest = JSON.parse(fs.readFileSync(new URL("../extension/manifest.json", import.meta.url), "utf8"));

function contract(provider, host) {
  const noop = () => null;
  return {
    provider,
    rootUrl:`https://${host}/`,
    matches:(value) => {
      try { return new URL(value).hostname === host; } catch { return false; }
    },
    assertContract:() => true,
    identifyPage:noop,
    detectAuthentication:noop,
    detectComposer:noop,
    readConversationIdentity:noop,
    readMessages:() => [],
    findSendControl:noop,
    submitPrompt:async () => {},
    detectGeneration:() => false,
    cancelGeneration:() => false,
    extractAssistantResponse:() => "",
    inspectPageState:noop,
    evidence:() => ({}),
    resetEvidence:() => {},
    mutationRoot:noop,
    canonicalizeUrl:(value) => {
      try {
        const url = new URL(value);
        if (url.hostname !== host || url.protocol !== "https:") return null;
        url.search = "";
        url.hash = "";
        return url.href;
      } catch { return null; }
    },
    conversationIdFromUrl:() => null,
  };
}

test("page provider registry resolves by URL and fails closed on duplicate providers", () => {
  const context = { URL };
  context.globalThis = context;
  preparePageRuntime(context);
  vm.runInNewContext(registrySource, context, { filename:"page-provider-registry.js" });
  const registry = context.WebBridgePageProviders;
  assert.ok(registry);
  const first = registry.register(contract("TEST_A", "a.example"));
  assert.equal(registry.resolve("https://a.example/chat"), first);
  assert.equal(registry.resolve("https://unknown.example/"), null);
  assert.throws(() => registry.register(contract("TEST_A", "other.example")), /already registered/u);

  const overlap = contract("TEST_B", "b.example");
  overlap.matches = () => true;
  registry.register(overlap);
  assert.throws(() => registry.resolve("https://a.example/chat"), /more than one provider/u);
});

test("manifest loads the provider contract and ChatGPT page adapter before content orchestration", () => {
  const scripts = manifest.content_scripts[0].js;
  const registryIndex = scripts.indexOf("runtime/page-provider-registry.js");
  const adapterIndex = scripts.indexOf("runtime/providers/chatgpt-page.js");
  const contentIndex = scripts.indexOf("content.js");
  assert.ok(registryIndex >= 0);
  assert.ok(adapterIndex > registryIndex);
  assert.ok(contentIndex > adapterIndex);
  assert.ok(scripts.indexOf("runtime/page-sdk.js") < registryIndex);
  assert.ok(scripts.indexOf("runtime/provider-definitions.js") < registryIndex);
});

test("actual ChatGPT and Claude pages register through the shared SDK contract", () => {
  const context = { URL, document:{querySelectorAll:()=>[],querySelector:()=>null}, HTMLElement:class HTMLElement {} };
  context.globalThis = context;
  const read = name => fs.readFileSync(new URL(`../extension/runtime/${name}`, import.meta.url), "utf8");
  const utils = {utf8Fingerprint:async()=>({utf8Bytes:0,sha256:"0".repeat(64)}),receivedDiff:async()=>null,
    elementText:node=>node.textContent ?? "",copyTarget:()=>null,responseRules:()=>({})};
  context.WebBridgeResponseText = utils;
  context.ChatGptBridgeResponseText = utils;
  context.ChatGptBridgeSelectors = {version:"test",groups:Object.fromEntries(
    ["composer","sendButton","stopButton","message","messageContainer","messageContent"].map(key=>[key,["test"]])),
    resolveSendButtonState:()=>({})};
  for (const file of ["page-sdk.js","provider-definitions.js","page-provider-registry.js","providers/chatgpt-page.js","providers/claude-page.js"])
    vm.runInNewContext(read(file),context,{filename:file});
  const pages=context.WebBridgePageProviders.list();
  assert.deepEqual(JSON.parse(JSON.stringify(pages.map(page=>page.provider))),["CHATGPT_WEB","CLAUDE_WEB"]);
  for (const page of pages) {
    assert.equal(typeof page.utf8Fingerprint,"function");
    assert.equal(typeof page.receivedDiff,"function");
    assert.equal(page.assertContract(),true);
  }
  const chatgpt=context.WebBridgePageProviders.provider("CHATGPT_WEB");
  const claude=context.WebBridgePageProviders.provider("CLAUDE_WEB");
  assert.equal(chatgpt.canonicalizeUrl("https://user@chatgpt.com/c/id"),null);
  assert.equal(chatgpt.canonicalizeUrl("https://chatgpt.com:8443/c/id"),null);
  assert.equal(claude.canonicalizeUrl("https://user@claude.ai/chat/id"),null);
  assert.equal(claude.canonicalizeUrl("https://claude.ai:8443/chat/id"),null);
  const byId=Object.fromEntries(webProviderCatalog.map(item=>[item.provider,item]));
  for(const [id,urls] of Object.entries({CHATGPT_WEB:["https://chatgpt.com/","https://chatgpt.com/c/abc","https://chatgpt.com/uc/abc","https://chatgpt.com/c/%ZZ","https://chatgpt.com/c/a%2Fb"],
    CLAUDE_WEB:["https://claude.ai/new","https://claude.ai/chat/abc","https://claude.ai/chat/%ZZ","https://claude.ai/chat/a%2Fb"]})) {
    const page=context.WebBridgePageProviders.provider(id),catalog=byId[id];
    for(const url of urls) assert.equal(page.canonicalizeUrl(url),catalog.canonicalize(url),`${id} ${url}`);
  }
});

test("ChatGPT page adapter waits for a persistent conversation ID", () => {
  const context = { URL };
  context.globalThis = context;
  preparePageRuntime(context);
  vm.runInNewContext(registrySource, context);
  vm.runInNewContext(fs.readFileSync(new URL("../extension/runtime/providers/chatgpt-page.js", import.meta.url), "utf8"), context);
  const provider = context.WebBridgePageProviders.provider("CHATGPT_WEB");
  for (const id of ["local-chatgpt:temporary", "local-chatgpt%3Atemporary", "WEB:temporary"]) {
    assert.equal(provider.conversationIdFromUrl("https://chatgpt.com/c/" + id), null);
  }
  assert.equal(provider.conversationIdFromUrl("https://chatgpt.com/c/created"), "created");
});

test("ChatGPT search message units preserve marker text, order and unique stable IDs", () => {
  const units=[['user','u1','[controller_message_id:d1]\n[run_id:prep_r1]'],['assistant','a1 a1','확인 질문']]
    .map(([role,id,text])=>fixtureMessage(role,text,{search:true,explicit:false,id}).node);
  const groups=Object.fromEntries(['composer','sendButton','stopButton','message','messageContainer','messageContent'].map(k=>[k,['test']]));
  const context={URL,document:{querySelectorAll:()=>units},ChatGptBridgeSelectors:{version:'test',groups,resolveSendButtonState(){}},
    ChatGptBridgeResponseText:{elementText:el=>el.textContent}};
  context.globalThis=context;
  preparePageRuntime(context);
  vm.runInNewContext(registrySource,context);
  vm.runInNewContext(fs.readFileSync(new URL('../extension/runtime/providers/chatgpt-page.js',import.meta.url),'utf8'),context);
  const provider=context.WebBridgePageProviders.provider('CHATGPT_WEB');
  assert.deepEqual(JSON.parse(JSON.stringify(provider.readMessages().map(({id,role,text,index})=>({id,role,text,index})))),[
    {id:'u1',role:'user',text:'[controller_message_id:d1]\n[run_id:prep_r1]',index:0},
    {id:'a1',role:'assistant',text:'확인 질문',index:1}]);
  units[1].attrs['data-chatgpt-search-message-ids']='a1 a2';
  assert.throws(()=>provider.readMessages(),{code:'AMBIGUOUS_PROMPT_BINDING'});
});

test("content orchestration no longer embeds ChatGPT DOM or URL rules", () => {
  for (const token of [
    "ChatGptBridgeSelectors",
    "ChatGptBridgeResponseText",
    "CHATGPT_HOSTS",
    "#prompt-textarea",
    "data-message-author-role",
    "selectorTelemetry",
    "https://chatgpt.com/",
    "document.querySelector(",
  ]) assert.equal(contentSource.includes(token), false, token);
  assert.match(contentSource, /WebBridgePageProviders/u);
  assert.match(contentSource, /provider\.submitPrompt\(text, signal, \{ assertCanMutate, observe, attachment,\s+attemptId:expected\?\.controllerMessageId \}\)/u);
});

test("the ChatGPT response adapter reads observed line breaks without altering user message text",()=>{
  const user=fixtureMessage("user","request raw",{search:true,explicit:false,id:"u"});
  const assistant=fixtureMessage("assistant","BRIDGE-VERIFY12 + 34 = 46",{search:true,explicit:false,id:"a"});
  Object.defineProperty(user.content,"innerText",{value:"request rendered"});
  Object.defineProperty(assistant.content,"innerText",{value:"BRIDGE-VERIFY\n12 + 34 = 46"});
  const groups=Object.fromEntries(["composer","sendButton","stopButton","message","messageContainer","messageContent"].map(k=>[k,["test"]]));
  const context={URL,document:{querySelectorAll:()=>[user.node,assistant.node]},
    ChatGptBridgeSelectors:{version:"test",groups,resolveSendButtonState(){}},
    ChatGptBridgeResponseText:{elementText:el=>el.textContent}};
  preparePageRuntime(context);
  vm.runInNewContext(registrySource,context);
  vm.runInNewContext(fs.readFileSync(new URL("../extension/runtime/providers/chatgpt-page.js",import.meta.url),"utf8"),context);
  const messages=context.WebBridgePageProviders.provider("CHATGPT_WEB").readMessages();
  assert.equal(messages[0].text,"request raw");
  assert.equal(messages[1].text,"BRIDGE-VERIFY\n12 + 34 = 46");
});
