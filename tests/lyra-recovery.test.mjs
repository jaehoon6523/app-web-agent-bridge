import assert from "node:assert/strict";
import {randomUUID,createHash} from "node:crypto";
import {readFile,mkdtemp,rm,writeFile,cp,unlink} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import vm from "node:vm";
import test from "node:test";
import {bundle} from "../provider-sdk/build.mjs";
import {execFileSync} from "node:child_process";
import {pathToFileURL} from "node:url";
import {approved} from "../src/domain/approved-web-providers.js";
import {fixture} from "../provider-sdk/conformance-tests/lyra/lyra-fixture.mjs";
import {createWebProviderCatalog} from "../src/domain/web-provider-catalog.js";
import {installDecisionEvidenceStorage} from "../src/evidence/decision-evidence-store.js";
class ExtensionOperationError extends Error {
  constructor(code,message){super(message);this.code=code}
}
test("declarative SDK route, isolated registration and synthetic delivery lifecycle",async t=>{
  const root=await mkdtemp(join(tmpdir(),"route-evidence-"));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const {spec,source}=await bundle("provider-sdk/conformance-tests/lyra");
  const {provider,rootUrl,conversationPrefix:route}=spec;
  const stage=join(root,"stage");
  const script="runtime/providers/candidate.js";
  for(const path of ["src/domain","src/runtime/web/provider-registry.js","scripts/sync-provider-catalog.mjs","extension"])
    await cp(path,join(stage,path),{recursive:true});
  await writeFile(join(stage,"package.json"),'{"type":"module"}');
  const entry={provider,rootUrl,route,idGrammar:spec.idGrammar,recovery:"exact-pair",
    enabledWorkflows:["plain","review"],scripts:[script]};
  await writeFile(join(stage,"extension",script),source);
  const approve=candidate=>writeFile(join(stage,"src/domain/approved-web-providers.js"),
    "export const approved="+JSON.stringify([...approved,candidate])+";");
  const sync=(...args)=>execFileSync(process.execPath,["scripts/sync-provider-catalog.mjs",...args],{cwd:stage,stdio:"pipe"});
  await t.test("sync rejects drift before writing generated files",async()=>{
    const manifest=join(stage,"extension/manifest.json");
    const original=await readFile(manifest,"utf8");
    await approve({...entry,idGrammar:"segment"});
    assert.throws(()=>sync("--write"),/bundle route differs/);
    assert.equal(await readFile(manifest,"utf8"),original);
  });
  await approve(entry);
  sync("--write");
  sync();
  const load=path=>import(pathToFileURL(join(stage,path)).href);
  const {webConversationProvider}=await load("src/runtime/web/provider-registry.js");
  const server=webConversationProvider(provider);
  const {defaultWebTargetProviderRegistry}=await load("extension/runtime/provider-target.js");
  const target=defaultWebTargetProviderRegistry.provider(provider);
  const {createExtensionStateStore}=await load("extension/runtime/storage.js");
  const {recoverSubmittedQueryResponse}=await load("extension/runtime/bootstrap-recovery.js");
  const {createDecisionEvidenceRelay}=await load("extension/runtime/decision-evidence.js");
  const {handleDeliveryAcknowledgement}=await load("extension/runtime/delivery-ack.js");
  const origin=new URL(rootUrl).origin;
  const manifest=JSON.parse(await readFile(join(stage,"extension/manifest.json"),"utf8"));
  const groups=manifest.content_scripts.filter(g=>g.matches.includes(origin+"/*"));
  assert.equal(groups.length,1);
  const env=fixture(spec),document=env.doc,window={};
  window.top=window;
  let listener;
  const context=vm.createContext({window,document,location:document.location,URL,crypto,TextEncoder,AbortController,
    setTimeout,clearTimeout,chrome:{runtime:{onMessage:{addListener(fn){listener=fn}}}}});
  for(const name of groups[0].js)
    vm.runInContext(await readFile(join(stage,"extension",name),"utf8"),context,{filename:name});
  const page=context.WebBridgePageProviders.resolve(rootUrl);
  await t.test("Server, generated extension and Page consume identical route constraints",()=>{
    const base=origin+route;
    const cases=[[rootUrl,rootUrl,null],[base+"123?x=1#h",base+"123","123"],
      ...["a0b","9".repeat(16)].map(id=>[base+id,base+id,id]),
      ...["","ab","a!","Aaa","a_1","a".repeat(17),"abc/","abc/def","%61bc","a%2Fb"].map(id=>[base+id,null,null]),
      [rootUrl+"/",null,null],[origin+".invalid"+route+"abc",null,null],
      [base.replace("https://","https://user@")+"abc",null,null]];
    for(const [url,canonical,id] of cases){
      for(const registry of [server,target]){
        assert.equal(registry.canonicalize(url),canonical,url);
        assert.equal(registry.conversationIdFromUrl(url),id,url);
      }
      assert.equal(page.matches(url),canonical!==null,url);
      assert.equal(page.canonicalizeUrl(url),canonical,url);
      assert.equal(page.conversationIdFromUrl(url),id,url);
    }
    console.log("URL_PARITY",cases.length,"cases x 3 consumers");
  });
  const {prompt,answer}=env.expected;
  await page.submitPrompt(prompt,undefined,env.context);
  const runId="query_"+randomUUID(),turnId="plain_turn_"+randomUUID(),sessionId="web_"+runId+"_CRITIC";
  const trace=(stage,info)=>console.log(JSON.stringify({at:new Date(),provider,turnId,stage,...info}));
  const sendMessage=async(id,message)=>new Promise((resolve,reject)=>{
    listener(message,{},reply=>{
      if(!reply.ok)reject(Error(message.type+" "+JSON.stringify(reply)));
      else resolve(structuredClone(reply));
    });
  });
  const {documentId,conversationId,url:conversationUrl}=await sendMessage(17,{type:"agent.ping"});
  const [user,assistant]=page.readMessages();
  assert.equal(user.text,prompt);
  assert.equal(assistant.text,answer);
  const proof={id:user.id,contentScriptInstanceId:documentId,identity:{...user.identity,provider,contentScriptInstanceId:documentId}};
  assert.equal(user.identity.kind,"PROVIDER_STABLE");
  const resolve=server.resolveRecoveryMessageIdentity;
  assert.equal(resolve({...proof,identity:null}),null);
  assert.equal(resolve({...proof,identity:{...proof.identity,provider:"OTHER_WEB"}}),null);
  assert.equal(resolve({...proof,contentScriptInstanceId:randomUUID()}),null);
  const expected={runId,turnId,sessionId,priorTabId:17,priorDocumentId:documentId,conversationId,conversationUrl,
    userMessageId:user.id,userMessageIdentity:resolve(proof),expectedUserBodyUtf8Bytes:Buffer.byteLength(prompt),
    expectedUserBodySha256:createHash("sha256").update(prompt).digest("hex")};
  const data={webProvider:provider,controllerUrl:"ws://127.0.0.1:8787/ws/extension",extensionIdentity:randomUUID(),
    currentDeliveryId:turnId,lastBoundRunId:runId,lastBoundSessionId:sessionId,tabId:17,windowId:3,documentId,
    frameId:0,conversationId,conversationUrl,bindingStatus:"BOUND"};
  const area={get:async()=>structuredClone(data),set:async patch=>Object.assign(data,structuredClone(patch))};
  const store=createExtensionStateStore(area);
  const callbacks=new Map();
  const transport={on:(key,fn)=>callbacks.set(key,fn),send:m=>{
    queueMicrotask(()=>m.type==="controller.decision-evidence.receipt"?relay.accept(m):callbacks.get("message")(m));
    return true;
  }};
  const connection={authenticated:true};
  const relay=createDecisionEvidenceRelay({store,send:transport.send,getConnection:()=>connection,isAuthenticated:()=>true});
  const evidenceRoot=join(root,"evidence");
  installDecisionEvidenceStorage(transport,evidenceRoot,undefined,{allowPrepare:ctx=>ctx.runId===runId});
  const tab={id:17,windowId:3,url:conversationUrl,incognito:false};
  const turnGate={reserve:id=>id,release(){}};
  let reply;
  const send=m=>{reply=m};
  const recover=async (owner=expected)=>recoverSubmittedQueryResponse({requestId:randomUUID(),payload:{recoverQuery:owner}},{
    chrome:{tabs:{sendMessage,get:async()=>tab,query:async()=>[tab]}},store,turnGate,send,ExtensionOperationError,
    deliveryDetails:async s=>s,errorPayload:e=>({code:e.code,message:e.message,stack:e.stack}),
    persistRecovered:(capture,saved,id)=>{
      assert.equal(capture.extracted,answer);
      trace("CAPTURED",{captureId:capture.captureId,documentId,conversationId});
      return relay.persistRecovered(capture,saved,id);
    }});
  const ack=async (owner,respond=send)=>handleDeliveryAcknowledgement({store:createExtensionStateStore(area),
    turnGate,send:respond,broadcastPopupState(){},
    message:{requestId:turnId,payload:{sessionId:owner.sessionId,expected:owner}}});
  await t.test("M20 same stable keys and prompt in a different conversation cannot satisfy recovery",async()=>{
    const other={...expected,conversationId:"123",conversationUrl:origin+route+"123"};
    const original=document.location.href;
    try {
      document.location.href=other.conversationUrl;
      assert.equal(page.readMessages()[0].id,user.id);
      assert.equal(page.readConversationIdentity().conversationId,other.conversationId);
      await recover(other);
      assert.equal(reply.payload.code,"DELIVERY_RECOVERY_MISMATCH");
      assert.equal((await store.read()).completedDelivery,null);
      trace("M20_FOREIGN_CONVERSATION_REJECTED",{code:reply.payload.code});
    } finally {document.location.href=original}
  });
  await t.test("M16 failed disk write blocks premature ACK and preserves the owner",async()=>{
    await writeFile(evidenceRoot,"not a directory");
    try {
      await recover();
      assert.equal(reply.type,"web.session.error",JSON.stringify(reply));
      assert.equal(reply.payload.code,"EVIDENCE_STORAGE_FAILED",JSON.stringify(reply));
      trace("M16_STORAGE_FAILED",{code:reply.payload.code});
      const held=await store.read();
      assert.equal(held.completedDelivery.evidence.decisionEvidence,null);
      assert.equal(held.lastAcknowledgedDelivery,null);
      await ack(expected);
      assert.equal(reply.type,"web.prompt.error",JSON.stringify(reply));
      assert.equal(reply.payload.code,"EVIDENCE_STORAGE_UNCONFIRMED");
      assert.equal((await store.read()).currentDeliveryId,turnId);
      trace("M16_PREMATURE_ACK_REJECTED",{code:reply.payload.code,ownerRetained:true});
    } finally {await unlink(evidenceRoot)}
  });
  await recover();
  assert.equal(reply.type,"web.delivery.inspected",JSON.stringify(reply.payload));
  const before=await createExtensionStateStore(area).read();
  assert.equal(before.currentDeliveryId,turnId);
  const receipt=before.completedDelivery.evidence.decisionEvidence;
  assert.equal(receipt.status,"PERSISTED");
  assert.equal(receipt.deliveryId,turnId);
  const file=join(evidenceRoot,receipt.relativePath,"response-extracted.txt");
  assert.equal(await readFile(file,"utf8"),answer);
  trace("PERSISTED",{captureId:receipt.captureId,bytes:Buffer.byteLength(answer),readBack:true});
  await t.test("incorrect recovery receipt cannot clear the same pending delivery",async()=>{
    for(const field of ["captureId","deliveryId","phase"]){
      const corrupted=structuredClone(before);
      corrupted.completedDelivery.evidence.decisionEvidence[field]=randomUUID();
      const isolated=createExtensionStateStore({get:async()=>structuredClone(corrupted),
        set:async()=>assert.fail("invalid receipt cannot be committed")});
      await assert.rejects(isolated.clearDelivery(turnId,sessionId,expected),{code:"EVIDENCE_STORAGE_UNCONFIRMED"});
    }
  });
  await t.test("M15 reject cross-run and cross-session ACK",async()=>{
    for(const field of ["runId","sessionId"]){
      await ack({...expected,[field]:randomUUID()});
      assert.equal(reply.type,"web.prompt.error");
      assert.equal(reply.payload.code,"DELIVERY_ACK_MISMATCH");
      assert.equal((await store.read()).currentDeliveryId,turnId);
      trace("M15_FOREIGN_ACK_REJECTED",{field,code:reply.payload.code,ownerRetained:true});
    }
  });
  await t.test("M17 lost ACK reply is retried idempotently after store reopen",async()=>{
    let lost;
    await ack(expected,m=>{lost=m});
    assert.equal(lost.type,"web.delivery.acknowledged");
    const first=await store.read();
    assert.equal(first.currentDeliveryId,null);
    trace("M17_ACK_REPLY_DROPPED",{captureId:receipt.captureId});
    reply=null;
    await ack(expected);
    assert.deepEqual((await store.read()).lastAcknowledgedDelivery,first.lastAcknowledgedDelivery);
  });
  assert.equal(reply.type,"web.delivery.acknowledged",JSON.stringify(reply));
  assert.equal(reply.requestId,turnId);
  const after=await createExtensionStateStore(area).read();
  assert.equal(after.lastAcknowledgedDelivery.deliveryId,turnId);
  trace("ACK",{runId});
  assert.equal(after.currentDeliveryId,null);
  assert.equal(after.completedDelivery,null);
  assert.equal(await readFile(file,"utf8"),answer);
  assert.equal(env.state.sendClicks,1);
  if(process.env.BRIDGE_SYNTHETIC_OUTPUT){
    const out=process.env.BRIDGE_SYNTHETIC_OUTPUT;
    await cp(join(evidenceRoot,receipt.relativePath),join(out,"stored"),{recursive:true,force:false,errorOnExist:true});
    await writeFile(join(out,"receipt.json"),JSON.stringify({receipt,ack:after.lastAcknowledgedDelivery,
      currentDeliveryId:after.currentDeliveryId,completedDelivery:after.completedDelivery},null,2),{flag:"wx"});
  }
  trace("RELEASED",{currentDeliveryId:after.currentDeliveryId,completedDelivery:after.completedDelivery,sendCount:1});
});


test("custom ID alphabets, first-character and length constraints fail closed",()=>{
  const entry={provider:"SAMPLE_WEB",rootUrl:"https://sample.invalid/start",route:"/t/",
    enabledWorkflows:["plain"],scripts:["runtime/providers/sample.js"]};
  const rule={alphabet:"abc123-",first:"abc",minLength:2,maxLength:4};
  const catalog=idGrammar=>createWebProviderCatalog([{...entry,idGrammar}])[0];
  const base="https://sample.invalid/t/";
  const spec=catalog(rule);
  assert.equal(spec.conversationIdFromUrl(base+"b-12"),"b-12");
  for(const id of ["1a","b","abc1a","b%41","ac/"])assert.equal(spec.canonicalize(base+id),null);
  for(const patch of [{first:"d"},{first:""},{alphabet:"a-z.*"},{minLength:0},{minLength:5},
    {maxLength:2049},{minLength:1.5},{typo:true}])
    assert.throws(()=>catalog({...rule,...patch}),TypeError);
  assert.throws(()=>catalog(null),TypeError);
});
