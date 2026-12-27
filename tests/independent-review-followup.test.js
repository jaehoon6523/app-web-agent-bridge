import assert from "node:assert/strict";
import { createHash, webcrypto } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";
import { cleanupAcknowledgedRoleTab } from "../src/orchestration/plain-sequential-query.js";
import { responseCaptureProvenance } from "../src/orchestration/response-capture-provenance.js";
import { registerCreatedReviewDocument, closeFinishedPreparationTab, cleanupEligiblePreparationTabs,
  inspectOwnedPreparationTabs, recordOwnedTabAcknowledgement, rememberPreparationTab } from "../extension/runtime/preparation-tab-ownership.js";
import { captureAssistantResponseCopy } from "../extension/runtime/message-dom-inspection.js";

function ownedFixture({ tabId=41, pinned=false, second=false }={}) {
  const runId="query_11111111-1111-4111-8111-111111111111", sessionId=`web_${runId}_CRITIC`;
  const state={ tabId, windowId:5, runId, lastBoundRunId:runId, sessionId, lastBoundSessionId:sessionId,
    documentId:"doc-41", conversationUrl:"https://chatgpt.com/c/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    conversationId:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", bindingStatus:"BOUND", currentDeliveryId:null,
    deliveryScopes:{}, lastAcknowledgedDelivery:{ tabId, windowId:5, runId, sessionId,
      deliveryId:"plain_turn_22222222-2222-4222-8222-222222222222",
      conversationUrl:"https://chatgpt.com/c/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      conversationId:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", documentId:"doc-41" } };
  const pages=new Map([[tabId,{ ok:true,frameId:0,documentId:"doc-41",url:state.conversationUrl,
    conversationId:state.conversationId,busy:false,generating:false,composerEmpty:true,attachmentsPresent:false }]]);
  const tabs=new Map([[tabId,{id:tabId,windowId:5,url:state.conversationUrl,pinned}]]);
  if(second) {
    pages.set(42,{...pages.get(tabId),documentId:"doc-42"}); tabs.set(42,{id:42,windowId:5,url:state.conversationUrl});
  }
  const records={}, removed=[];
  const chrome={ storage:{local:{get:async key=>key===null?{...records}:{[key]:records[key]},
    set:async patch=>Object.assign(records,patch),remove:async key=>delete records[key]}},
    tabs:{query:async()=>[...tabs.values()],get:async id=>tabs.get(id),remove:async id=>{removed.push(id);tabs.delete(id);},
      sendMessage:async (id, request)=>request.includeDiagnostics?pages.get(id):pages.get(id)} };
  const expected={tabId,windowId:5,sessionId,runId,deliveryId:state.lastAcknowledgedDelivery.deliveryId,
    conversationUrl:state.conversationUrl,conversationId:state.conversationId,documentId:"doc-41"};
  return {chrome,state,expected,records,removed,tabs,pages};
}

test("query-role session ownership, ACK evidence, and actual close validator work end to end", async()=>{
  const f=ownedFixture();
  assert.equal(await rememberPreparationTab(f.chrome,{id:41,windowId:5},f.expected.sessionId),true);
  await registerCreatedReviewDocument(f.chrome,{id:41,windowId:5},f.expected.sessionId,f.expected.documentId);
  assert.equal(f.records["bridge-preparation-tab:41"].documentId,"doc-41");
  assert.equal(await recordOwnedTabAcknowledgement(f.chrome,f.state),true);
  const root=await mkdtemp(path.join(os.tmpdir(),"bridge-query-owned-close-"));
  try {
    const role={state:"ACK_CONFIRMED",turnId:f.expected.deliveryId,sessionId:f.expected.sessionId,
      binding:{...f.expected}};
    const run={runId:f.expected.runId,roles:{CRITIC:role}};
    await cleanupAcknowledgedRoleTab({closePreparationTab:target=>closeFinishedPreparationTab(f.chrome,
      {read:async()=>f.state},target)},root,run,"CRITIC");
    assert.equal(role.tabCleanup.status,"CLOSED");
    assert.deepEqual(f.removed,[41]);
    assert.equal((await closeFinishedPreparationTab(f.chrome,{read:async()=>f.state},{...f.expected,sessionId:"web_query_query_11111111-1111-4111-8111-111111111111_WORKER"})).reason,
      "IDENTITY_UNCONFIRMED");
  } finally { await rm(root,{recursive:true,force:true}); }
});

test("owned pinned tabs are classified protected before bulk cleanup", async()=>{
  const f=ownedFixture({pinned:true});
  await rememberPreparationTab(f.chrome,{id:41,windowId:5},f.expected.sessionId);
  await recordOwnedTabAcknowledgement(f.chrome,f.state);
  const inventory=await inspectOwnedPreparationTabs(f.chrome,f.state);
  assert.equal(inventory.find(item=>item.tabId===41).state,"PROTECTED");
  assert.equal(inventory.find(item=>item.tabId===41).reason,"PINNED_TAB");
});

test("bulk cleanup is restricted to the exact confirmed tab and document list", async()=>{
  const f=ownedFixture({second:true});
  await rememberPreparationTab(f.chrome,{id:41,windowId:5},f.expected.sessionId);
  await recordOwnedTabAcknowledgement(f.chrome,f.state);
  const target={...f.expected};
  const result=await cleanupEligiblePreparationTabs(f.chrome,{read:async()=>f.state},[target]);
  assert.equal(result.closedCount,1);
  assert.deepEqual(f.removed,[41]);
  assert.ok(f.tabs.has(42));
  const stale=await cleanupEligiblePreparationTabs(f.chrome,{read:async()=>f.state},[{...target,documentId:"stale-doc"}]);
  assert.equal(stale.results[0].status,"SKIPPED");
  assert.ok(f.tabs.has(42));
});

test("response provenance distinguishes provider copy from DOM fallback and validates bytes",()=>{
  const raw="  **verbatim**\n```js\nconst x=1\n```\n";
  const fingerprint={utf8Bytes:Buffer.byteLength(raw),sha256:createHash("sha256").update(raw).digest("hex")};
  const copied=responseCaptureProvenance(raw,{responseTextSource:"PROVIDER_COPY_BUTTON",responseFingerprint:fingerprint});
  assert.equal(copied.source,"PROVIDER_COPY_BUTTON"); assert.equal(copied.fingerprintMatched,true);
  assert.equal(copied.unrelatedClipboardWriteExcluded,false);
  const fallback=responseCaptureProvenance(raw,{responseTextSource:"DOM_TEXT_ONLY",responseTextUnavailable:"COPY_TIMEOUT"});
  assert.equal(fallback.source,"DOM_TEXT_ONLY"); assert.equal(fallback.fingerprintMatched,false);
  assert.equal(fallback.fallbackReason,"COPY_TIMEOUT");
  assert.equal(responseCaptureProvenance(raw,{responseTextSource:"PROVIDER_COPY_BUTTON",responseFingerprint:{...fingerprint,sha256:"0".repeat(64)}}).fingerprintMatched,false);
  assert.equal(responseCaptureProvenance(null,{responseTextSource:"PROVIDER_COPY_BUTTON"}).fingerprintStatus,"UNAVAILABLE");
  assert.equal(responseCaptureProvenance(null,null).source,"UNKNOWN");
  const unknown=responseCaptureProvenance(raw,{});
  assert.equal(unknown.source,"UNKNOWN"); assert.equal(unknown.sourceAttribution,"UNKNOWN");
  assert.equal(unknown.fingerprintStatus,"UNAVAILABLE");
});

test("multiple clipboard writes during one provider-copy capture fail closed",async()=>{
  const url="https://chatgpt.com/c/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", clipboard={writeText:async()=>{},write:async()=>{}};
  const assistant={getAttribute:key=>({"data-message-id":"assistant-1","data-message-author-role":"assistant"})[key]??null,
    matches:()=>false,querySelector:()=>null,closest:()=>scope};
  const button={type:"button",disabled:false,getAttribute:key=>key==="data-testid"?"copy-turn-action-button":null,
    click(){void clipboard.writeText("provider text");void clipboard.writeText("unrelated clipboard write");}};
  const scope={isConnected:true,querySelectorAll:selector=>selector==="button"?[button]:[],
    querySelector:selector=>selector==="[data-talvt-turn-state]"?{getAttribute:()=>"complete"}:null};
  const result=await vm.runInNewContext(`(${captureAssistantResponseCopy.toString()})(request,url)`,{
    request:{assistantMessageId:"assistant-1"},url,location:{href:url},document:{querySelectorAll:selector=>selector.includes("stop-button")?[]:[assistant]},
    navigator:{clipboard},TextEncoder,crypto:webcrypto,setTimeout,clearTimeout});
  assert.deepEqual({...result},{status:"COPY_OUTPUT_MULTIPLE",stage:"copy_capture",code:"COPY_OUTPUT_MULTIPLE"});
});

test("provider copy is bound to the requested assistant message and unique scoped button",async()=>{
  const url="https://chatgpt.com/c/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  let clicked=0;
  const button={type:"button",disabled:false,getAttribute:key=>key==="data-testid"?"copy-turn-action-button":null,
    click(){clicked++;}};
  const scope={isConnected:true,querySelectorAll:()=>[button]};
  const wrongMessage={getAttribute:key=>({"data-message-id":"assistant-other","data-message-author-role":"assistant"})[key]??null,
    matches:()=>false,querySelector:()=>null,closest:()=>scope};
  const result=await vm.runInNewContext(`(${captureAssistantResponseCopy.toString()})(request,url)`,{
    request:{assistantMessageId:"assistant-expected"},url,location:{href:url},document:{querySelectorAll:()=>[wrongMessage]},
    navigator:{clipboard:{writeText:async()=>{},write:async()=>{}}},TextEncoder,crypto:webcrypto,setTimeout,clearTimeout});
  assert.deepEqual({...result},{status:"ASSISTANT_ID_NOT_FOUND",stage:"assistant_target",code:"ASSISTANT_ID_NOT_FOUND"});
  assert.equal(clicked,0);
});

test("every recovered sequential ACK branch requests the real tab cleanup contract",async()=>{
  const source=await readFile(new URL("../src/orchestration/plain-sequential-query.js",import.meta.url),"utf8");
  const branches=[...source.matchAll(/event:"ACK_CONFIRMED_RECOVERED"[\s\S]*?continue;/gu)].map(match=>match[0]);
  assert.equal(branches.length,2);
  for(const branch of branches) assert.match(branch,/cleanupAcknowledgedRoleTab\(web, root, run, roleName\)/u);
});
