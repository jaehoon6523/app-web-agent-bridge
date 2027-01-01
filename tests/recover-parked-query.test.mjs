import assert from "node:assert/strict";
import test from "node:test";
import { assertParkedScope, projectOwnerEvidence } from "../scripts/recover-parked-query.mjs";

const run={runId:"query_fixture",status:"RECOVERY_REQUIRED",roles:{CRITIC:{state:"SUBMITTING",sessionId:"session_fixture",
  turnId:"delivery_fixture",text:"synthetic prompt",binding:{conversationUrl:"https://claude.ai/new"}},JUDGE:{state:"NOT_STARTED"}}};
const review={server:{status:"MATCHED",otherActive:false,records:[{kind:"QUERY",runStatus:"RECOVERY_REQUIRED",
  runId:"query_fixture",sessionId:"session_fixture",deliveryId:"delivery_fixture",conversationUrl:"https://claude.ai/new",
  active:true,responseStored:false}]},extension:{currentDeliveryId:"delivery_fixture",runId:"query_fixture",sessionId:"session_fixture",
  conversationUrl:"https://claude.ai/new",exact:true,ackConfirmed:false,hasCompletedDelivery:false,otherActive:false,
  extensionBusy:false,pageBusy:false,generating:false,activeRequestId:null}};

test("handoff preflight binds the exact server and extension owner without exposing prompt text",()=>{
  const evidence=projectOwnerEvidence(run,review);
  assert.equal(evidence.ownerMatches,true);
  assert.equal(evidence.recoverable,true);
  assert.equal(evidence.promptEvidence.utf8Bytes,16);
  assert.equal(evidence.promptEvidence.sha256.length,64);
  assert.equal(JSON.stringify(evidence).includes("synthetic prompt"),false);
});

for(const [name,patch] of [["wrong delivery",{extension:{currentDeliveryId:"other"}}],
  ["other active owner",{server:{otherActive:true}}],["stored response",{record:{responseStored:true}}],
  ["ack already confirmed",{extension:{ackConfirmed:true}}]]) {
  test(`handoff preflight rejects ${name}`,()=>{
    const changed=structuredClone(review);
    if(patch.extension) changed.extension={...changed.extension,...patch.extension};
    if(patch.server) changed.server={...changed.server,...patch.server};
    if(patch.record) changed.server.records[0]={...changed.server.records[0],...patch.record};
    assert.equal(projectOwnerEvidence(run,changed).recoverable,false);
  });
}

test("parked scope confirmation requires exact tab and document continuity",()=>{
  const owner={runId:"query_fixture",sessionId:"session_fixture",currentDeliveryId:"delivery_fixture",conversationUrl:"https://claude.ai/new"};
  const scope={runId:owner.runId,sessionId:owner.sessionId,deliveryId:owner.currentDeliveryId,
    conversationUrl:owner.conversationUrl,tabId:11,documentId:"document-a",frameId:0};
  assert.equal(assertParkedScope({currentDeliveryId:null,completedDelivery:null,extensionBusy:false,scopedDeliveries:[scope]},owner,
    {expectedTabId:11,expectedDocumentId:"document-a"}),scope);
  assert.throws(()=>assertParkedScope({currentDeliveryId:null,completedDelivery:null,extensionBusy:false,scopedDeliveries:[scope]},owner,
    {expectedTabId:11,expectedDocumentId:"document-b"}),{code:"PARKED_OWNER_CHANGED"});
});
