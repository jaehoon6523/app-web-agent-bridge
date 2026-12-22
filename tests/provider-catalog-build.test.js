import assert from "node:assert/strict";
import test from "node:test";
import {execFileSync} from "node:child_process";
import {cpSync,readFileSync,mkdtempSync,writeFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";
import vm from "node:vm";
import {bundle} from "../provider-sdk/build.mjs";
import {fixture} from "../provider-sdk/conformance-tests/nova/fixture.mjs";
import {approved} from "../src/domain/approved-web-providers.js";
import {createWebProviderCatalog} from "../src/domain/web-provider-catalog.js";

const root=fileURLToPath(new URL("../",import.meta.url));
const nova={provider:"NOVA_WEB",rootUrl:"https://nova.invalid/new",route:"/thread/",
  idGrammar:"lower-alnum-3-16",scripts:["runtime/providers/nova-page.js"],enabledWorkflows:["plain"]};

test("catalog rejects conflicting or unsafe provider definitions",()=>{
  for(const patch of [{provider:approved[0].provider},{rootUrl:approved[1].rootUrl},
    {rootUrl:"https://*.invalid/new"},{rootUrl:"http://nova.invalid/new"},
    {scripts:["../not-a-provider.js"]},{recovery:"claude-pair"},{enabledWorkflows:["review"]}]) {
    assert.throws(()=>createWebProviderCatalog([...approved,{...nova,...patch}]),TypeError);
  }
});

test("checked-in extension is synchronized with the server catalog",()=>{
  execFileSync(process.execPath,["scripts/sync-provider-catalog.mjs"],{cwd:root});
});

test("one extra approval and its bundle reach domain, server, target, manifest and actual content listener",async t=>{
  const dir=mkdtempSync(join(tmpdir(),"catalog-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const read=file=>readFileSync(join(dir,file),"utf8");
  const load=file=>import(pathToFileURL(join(dir,file)).href);
  for(const file of ["provider-sdk/page-sdk.js","src/domain","src/runtime/web/provider-registry.js","scripts/sync-provider-catalog.mjs","extension"])
    cpSync(join(root,file),join(dir,file),{recursive:true});
  writeFileSync(join(dir,"package.json"),'{"type":"module"}');
  const {source,spec}=await bundle(join(root,"provider-sdk/conformance-tests/nova/nova-web"));
  writeFileSync(join(dir,"extension",nova.scripts[0]),source);
  writeFileSync(join(dir,"src/domain/approved-web-providers.js"),"export const approved="+JSON.stringify([...approved,nova])+";");
  const sync=(...args)=>execFileSync(process.execPath,["scripts/sync-provider-catalog.mjs",...args],{cwd:dir,stdio:"pipe"});
  assert.throws(()=>sync(),/differs from the approved catalog/);
  const previous=read("extension/build-id.js");
  sync("--write");
  assert.notEqual(read("extension/build-id.js"),previous);
  sync();
  const url="https://nova.invalid/thread/nv7";
  const {createAgentSessionRecord}=await load("src/domain/contracts.js");
  const record=createAgentSessionRecord({sessionId:"s",runId:"r",actor:"CHATGPT_WEB_AGENT",provider:nova.provider,
    externalSessionId:"nv7",externalLocator:url,status:"READY",activeTurnId:null,lastCompletedTurnId:null,lastObservedAt:null,version:1});
  const server=await load("src/runtime/web/provider-registry.js");
  const {defaultWebTargetProviderRegistry:target}=await load("extension/runtime/provider-target.js");
  assert.equal(server.webConversationProviderForUrl(url).provider,record.provider);
  assert.equal(target.providerForUrl(url).provider,record.provider);
  assert.equal(server.webProvidersForWorkflow("review").some(x=>x.provider===record.provider),false);
  assert.equal(server.webConversationProviderForUrl(url).resolveRecoveryMessageIdentity({id:"a".repeat(36)}),null);
  const manifest=JSON.parse(read("extension/manifest.json"));
  const origin="https://nova.invalid/*";
  assert.ok(manifest.host_permissions.includes(origin));
  const groups=manifest.content_scripts.filter(g=>g.matches.includes(origin));
  assert.equal(groups.length,1);
  assert.deepEqual(groups[0].matches,[origin]);
  assert.deepEqual(groups[0].js.filter(f=>f.startsWith("runtime/providers/")),nova.scripts);
  // The bundle embeds SDK helpers, so a successful ping alone cannot prove bootstrap order.
  const required=["runtime/response-text.js","runtime/page-sdk.js","runtime/provider-definitions.js",
    "runtime/page-provider-registry.js",...nova.scripts,"content.js"];
  assert.deepEqual(groups[0].js.filter(file=>required.includes(file)),required);
  const {doc}=fixture(spec);
  const win={};win.top=win;
  let listener;
  const ctx=vm.createContext({document:doc,window:win,location:doc.location,URL,crypto:globalThis.crypto,TextEncoder,
    chrome:{runtime:{onMessage:{addListener(fn){listener=fn}}}}});
  for(const f of groups[0].js)vm.runInContext(read("extension/"+f),ctx,{filename:f});
  for(const address of [nova.rootUrl,url]){
    doc.location.href=address;
    let reply;
    listener({type:"agent.ping"},{},value=>reply=value);
    assert.equal(reply.provider,record.provider);
    assert.equal(reply.ready,true);
    assert.equal(reply.url,address);
    assert.equal(reply.conversationId,target.conversationIdFromUrl(address));
  }
});
