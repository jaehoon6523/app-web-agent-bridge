import assert from "node:assert/strict";
import {randomUUID,createHash} from "node:crypto";
import {readFile,mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import vm from "node:vm";
import test from "node:test";
import {bundle} from "../provider-sdk/build.mjs";
import {validate} from "../provider-sdk/conformance-tests/run.mjs";
import {fixture} from "../provider-sdk/conformance-tests/orbit-fixture.mjs";
import {createWebProviderCatalog} from "../src/domain/web-provider-catalog.js";
import {serverProviderSpecs,registerWebConversationProvider} from "../src/runtime/web/provider-registry.js";
import {defaultWebTargetProviderRegistry} from "../extension/runtime/provider-target.js";
import {createExtensionStateStore} from "../extension/runtime/storage.js";
import {recoverSubmittedQueryResponse} from "../extension/runtime/bootstrap-recovery.js";
import {createDecisionEvidenceRelay} from "../extension/runtime/decision-evidence.js";
import {installDecisionEvidenceStorage} from "../src/evidence/decision-evidence-store.js";
import {handleDeliveryAcknowledgement} from "../extension/runtime/delivery-ack.js";

class ExtensionOperationError extends Error {
  constructor(code,message){super(message);this.code=code}
}
test("ORBIT synthetic DOM -> recovery -> durable evidence -> ACK -> released owner",async t=>{
  const root=await mkdtemp(join(tmpdir(),"orbit-evidence-"));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const {spec,source}=await bundle("provider-sdk/conformance-tests/orbit");
  const {provider,rootUrl,conversationPrefix:route}=spec;
  const catalog=createWebProviderCatalog([{provider,rootUrl,route,idGrammar:"lower-alnum-3-16",
    recovery:"exact-pair",enabledWorkflows:["plain"],scripts:["runtime/providers/orbit-page.js"]}]);
  defaultWebTargetProviderRegistry.register(catalog[0]);
  const disabled=serverProviderSpecs([{...catalog[0],recovery:"none"}])[0];
  const server=registerWebConversationProvider(serverProviderSpecs(catalog)[0]);
  const env=fixture(spec),document=env.doc,window={};
  window.top=window;
  let listener;
  const context=vm.createContext({window,document,location:document.location,URL,crypto,TextEncoder,AbortController,
    setTimeout,clearTimeout,chrome:{runtime:{onMessage:{addListener(fn){listener=fn}}}}});
  for(const name of ["runtime/diagnostic-projection.js","runtime/page-sdk.js","runtime/provider-definitions.js","runtime/page-provider-registry.js","runtime/manual-followup.js",
    "runtime/turn-timeline.js","runtime/response-text.js",null,"runtime/assistant-response.js","content.js"]){
    vm.runInContext(name?await readFile("extension/"+name,"utf8"):source,context,{filename:name??"orbit-bundle.js"});
  }
  const page=context.WebBridgePageProviders.resolve(rootUrl);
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
  assert.equal(disabled.resolveRecoveryMessageIdentity(proof),null);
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
  installDecisionEvidenceStorage(transport,root,undefined,{allowPrepare:ctx=>ctx.runId===runId});
  const tab={id:17,windowId:3,url:conversationUrl,incognito:false};
  const turnGate={reserve:id=>id,release(){}};
  let reply;
  const send=m=>{reply=m};
  await recoverSubmittedQueryResponse({requestId:randomUUID(),payload:{recoverQuery:expected}},{
    chrome:{tabs:{sendMessage,get:async()=>tab,query:async()=>[tab]}},store,turnGate,send,ExtensionOperationError,
    deliveryDetails:async s=>s,errorPayload:e=>({code:e.code,message:e.message,stack:e.stack}),
    persistRecovered:(capture,saved,id)=>{
      assert.equal(capture.extracted,answer);
      trace("CAPTURED",{captureId:capture.captureId,documentId,conversationId});
      return relay.persistRecovered(capture,saved,id);
    }});
  assert.equal(reply.type,"web.delivery.inspected",JSON.stringify(reply.payload));
  const before=await createExtensionStateStore(area).read();
  assert.equal(before.currentDeliveryId,turnId);
  const receipt=before.completedDelivery.evidence.decisionEvidence;
  assert.equal(receipt.status,"PERSISTED");
  assert.equal(receipt.deliveryId,turnId);
  const file=join(root,receipt.relativePath,"response-extracted.txt");
  assert.equal(await readFile(file,"utf8"),answer);
  trace("PERSISTED",{captureId:receipt.captureId,bytes:Buffer.byteLength(answer),readBack:true});
  const ack=async owner=>handleDeliveryAcknowledgement({store,turnGate,send,broadcastPopupState(){},
    message:{requestId:turnId,payload:{sessionId,expected:{...owner}}}});
  await ack({...expected,runId:randomUUID()});
  assert.equal(reply.type,"web.prompt.error");
  assert.equal((await store.read()).currentDeliveryId,turnId);
  trace("FOREIGN_ACK_REJECTED",{code:reply.payload.code,ownerRetained:true});
  await ack(expected);
  assert.equal(reply.type,"web.delivery.acknowledged",JSON.stringify(reply));
  assert.equal(reply.requestId,turnId);
  const after=await createExtensionStateStore(area).read();
  assert.equal(after.lastAcknowledgedDelivery.deliveryId,turnId);
  trace("ACK",{runId});
  assert.equal(after.currentDeliveryId,null);
  assert.equal(after.completedDelivery,null);
  assert.equal(await readFile(file,"utf8"),answer);
  assert.equal(env.state.sendCount,1);
  trace("RELEASED",{currentDeliveryId:after.currentDeliveryId,completedDelivery:after.completedDelivery,sendCount:1});
});

test("document-scoped IDs renew on same-URL replacement and remain stable on retry",async()=>{
  const dir="provider-sdk/conformance-tests/orbit";
  await validate(dir,fixture);
  await assert.rejects(validate(dir,fixture,(page,tools,spec,env)=>{
    const read=page.readMessages;
    let previous;
    const replace=env.replaceDocument;
    env.replaceDocument=()=>{previous=read();replace()};
    page.readMessages=()=>previous??read();
  }),{code:"DOCUMENT_STALE_ID"});
});
