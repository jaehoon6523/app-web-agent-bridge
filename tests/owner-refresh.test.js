import {test} from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {EventEmitter} from "node:events";
import {installDeliveryOwnershipInspection} from "../src/orchestration/delivery-ownership.js";
import {createDeliveryReview,createServerDeliveryInspector} from "../extension/runtime/delivery-review.js";
import {createExtensionStateStore} from "../extension/runtime/storage.js";
import {createActiveTurnGate} from "../extension/runtime/turn-guard.js";

function setup(t,mode) {
  const dir=mkdtempSync(join(tmpdir(),"owner-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const files=["live","origin"].map(x=>join(dir,x+".sqlite"));
  const delivery={deliveryId:"delivery_example",state:"RECOVERY_DISCARDED",sessionId:"s"};
  const webSession={sessionId:"s",conversationUrl:"https://chatgpt.com/c/test",activeDeliveryId:null,tabId:22,documentId:"old"};
  const context={preparationId:"prep_example",webSession,deliveries:[delivery]};
  let saved={lastBoundSessionId:"s",lastBoundRunId:context.preparationId,conversationUrl:webSession.conversationUrl,
    conversationId:"test",tabId:33,documentId:"new",frameId:0,currentDeliveryId:delivery.deliveryId,bindingStatus:"AMBIGUOUS"};
  if(mode==="active")webSession.activeDeliveryId=delivery.deliveryId;
  if(mode==="response")delivery.response={rawText:"private"};
  if(mode==="ack")delivery.processingState="ACK_PENDING";
  if(mode==="session")saved.lastBoundSessionId="other";
  if(mode==="run")saved.lastBoundRunId="prep_other";
  if(mode==="url")saved.conversationUrl+="-other";
  if(mode==="pending")delivery.state="RECOVERY_REQUIRED";
  for(const [i,file] of files.entries()){
    if(mode==="unreadable" && i)continue;
    const db=new DatabaseSync(file);
    db.exec("create table preparation_state(id integer primary key,json text)");
    const found=(i && mode!=="missing")||mode==="duplicate";
    db.prepare("insert into preparation_state values(1,?)").run(JSON.stringify({contexts:found?{context}:{}}));
    db.close();
  }
  const store=createExtensionStateStore({get:async()=>structuredClone(saved),set:async data=>{saved=structuredClone(data);}});
  const transport=new EventEmitter();
  const inspector=createServerDeliveryInspector({send:m=>transport.emit("message",m),timeoutMs:1000});
  transport.send=m=>{
    if(mode==="race")saved.currentDeliveryId="new-owner";
    assert.ok(!JSON.stringify(m).includes("private"));
    inspector.accept(m);
  };
  installDeliveryOwnershipInspection({transport,preservePendingDeliveries:true,preparationFiles:files});
  return {store,review:createDeliveryReview({store,turnGate:createActiveTurnGate(),inspectServer:x=>inspector.inspect(x)})};
}
test("refresh resolves discarded origin with different tab and document, repeat is idle",async t=>{
  const {store,review}=setup(t);
  assert.equal((await review.inspect()).phase,"IDLE");
  assert.equal((await store.read()).currentDeliveryId,null);
  assert.equal((await store.read()).bindingStatus,"NEEDS_REBIND");
  assert.equal(await review.refreshDiscarded(),null);
});
for(const mode of ["active","response","ack","session","run","url","pending","missing","duplicate","unreadable"]){
  test("preserve "+mode,async t=>{
    const {store,review}=setup(t,mode);
    const before=await store.read();
    await review.refreshDiscarded();
    assert.deepEqual(await store.read(),before);
  });
}
test("a newer owner survives stale reply",async t=>{
  const {review,store}=setup(t,"race");
  await assert.rejects(review.refreshDiscarded(),{code:"DELIVERY_RECOVERY_MISMATCH"});
  assert.equal((await store.read()).currentDeliveryId,"new-owner");
});
