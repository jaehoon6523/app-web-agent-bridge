import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { createBridgeServer } from "../src/server.js";
import { plainRunDirectory, readPlainRun, savePlainRun, recordPlainEvidence, recordPlainAckFromAcknowledgement } from "../src/plain-run-history.js";
import { createPlainDeliveryPromotionService } from "../src/orchestration/promotion-service.js";

test("UNRESOLVED promotion verifies immutable timeline, rechecks completed response, and resumes through ACK", async t => {
  const root=await fs.mkdtemp(path.join(process.cwd(),".plain-promotion-unresolved-"));
  const evidenceRoot=path.join(root,"controller");
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const runId=`plain_${randomUUID()}`, deliveryId=`plain_turn_${randomUUID()}`;
  const sessionId=`web_${runId}_CRITIC`, conversationId=randomUUID(), documentId=randomUUID();
  const conversationUrl=`https://chatgpt.com/c/${conversationId}`, userMessageId=randomUUID(), assistantMessageId=randomUUID();
  const partial="partial response before timeout", complete="complete response observed after timeout";
  const captureId=randomUUID(), responseSha256=createHash("sha256").update(complete).digest("hex");
  await savePlainRun(root,{runId,status:"FAILED",reviewerOrder:"CRITIC_INDEPENDENT_FIRST",turns:[]});
  await fs.appendFile(path.join(plainRunDirectory(root,runId),"transcript.jsonl"),[
    {runId,sessionId,turnId:deliveryId,role:"CRITIC",receipt:"DISPATCH_PENDING",conversationUrl,conversationId,documentId,frameId:0},
    {runId,sessionId,turnId:deliveryId,role:"CRITIC",receipt:"TURN_FAILED",code:"WEB_TURN_AMBIGUOUS"},
  ].map(JSON.stringify).join("\n")+"\n");
  const evidenceDir=path.join(evidenceRoot,`decision-evidence-${randomUUID()}`,captureId);
  await fs.mkdir(evidenceDir,{recursive:true});
  const responseBytes=Buffer.from(partial,"utf8");
  const files={"response-extracted.txt":{utf8Bytes:responseBytes.length,sha256:createHash("sha256").update(responseBytes).digest("hex")}};
  await fs.writeFile(path.join(evidenceDir,"response-extracted.txt"),responseBytes);
  const decision={captureId,deliveryId,phase:"UNCONFIRMED",runId,sessionId,role:"CRITIC",documentId,
    conversationId,userMessageId,assistantMessageId,persistedAt:Date.now(),files};
  const decisionText=JSON.stringify(decision,null,2)+"\n";
  await fs.writeFile(path.join(evidenceDir,"decision.json"),decisionText);
  const manifest=[...Object.entries(files),["decision.json",{sha256:createHash("sha256").update(decisionText).digest("hex")}]]
    .map(([name,file])=>`${file.sha256}  ${name}\n`).join("");
  await fs.writeFile(path.join(evidenceDir,"manifest.sha256"),manifest);
  let rechecks=0, completedWrites=0, acknowledgements=0, evidenceWrites=0, completedDelivery=null;
  const web={
    async inspectDelivery(){return {currentDeliveryId:deliveryId,sessionId,runId,conversationUrl,conversationId,documentId,tabId:8,frameId:0,completedDelivery};},
    async recheckTabResponse(){rechecks++;return {deliveryId,sessionId,runId,conversationUrl,conversationId,documentId,
      userMessageId,assistantMessageId,responseText:complete,responseSha256,completionSignal:"ASSISTANT_TURN_COMPLETE"};},
    async recordCompletedDelivery(){completedWrites++;completedDelivery={turnId:deliveryId,rawText:complete,evidence:{userMessageId,assistantMessageId,decisionEvidence:{
      status:"PERSISTED",phase:"COMPLETED",deliveryId,captureId:randomUUID(),persistedAt:Date.now(),manifestSha256:"a".repeat(64),
      userMessageId,assistantMessageId,response:{utf8Bytes:Buffer.byteLength(complete),sha256:responseSha256}}}};return completedDelivery;},
    async confirmDeliveryAcknowledgement(){},
  };
  const deliveryRecovery={async acknowledge(owner){acknowledgements++;
    await recordPlainAckFromAcknowledgement(root,{...owner,role:"CRITIC"},{deliveryId,sessionId,runId,conversationUrl,conversationId});
    return {acknowledged:true};}};
  const service=createPlainDeliveryPromotionService({root,evidenceRoot,web,deliveryRecovery,
    recordEvidence:async(owner,role,evidence)=>{if(++evidenceWrites===1)throw new Error("simulated stop after RESPONSE_SAVED");
      return recordPlainEvidence(root,owner,role,evidence);}});
  const input={deliveryId,runId,sessionId,conversationUrl,conversationId,documentId,userMessageId,assistantMessageId,
    role:"CRITIC",operator:"test-operator",reason:"response rechecked after timeout"};
  await assert.rejects(service.promote(input),/simulated stop after RESPONSE_SAVED/u);
  const result=await service.promote(input);
  assert.equal(result.ackConfirmed,true);
  assert.equal(rechecks,1);
  assert.equal(completedWrites,1);
  assert.equal(evidenceWrites,2);
  assert.equal(acknowledgements,1);
  const run=await readPlainRun(root,runId);
  const promoted=run.turns.find(turn=>turn.receipt==="RESPONSE_SAVED");
  assert.equal(promoted?.received,complete);
  assert.equal(promoted.promotion.method,"PROMOTE_UNCONFIRMED_TIMELINE");
  assert.equal(promoted.promotion.operator,"test-operator");
  assert.match(promoted.promotion.sourceTimelineRef,/^decision-evidence-[^/]+\/[a-f0-9-]{36}$/u);
  assert.equal(run.turns.filter(turn=>turn.receipt==="BROWSER_RECEIPT_PERSISTED").length,1);
  assert.equal(run.turns.filter(turn=>turn.receipt==="ACK_CONFIRMED").length,1);
  assert.equal((await fs.readFile(path.join(evidenceDir,"response-extracted.txt"),"utf8")),partial);
});

test("POST promotion serializes concurrent requests and releases its lock after the first attempt", async t => {
  const root=await fs.mkdtemp(path.join(process.cwd(),".plain-promotion-lock-"));
  await fs.mkdir(path.join(root,"diagnostics"),{recursive:true});
  const hardlinkSource=path.join(root,"hardlink-probe"), hardlinkTarget=`${hardlinkSource}.link`;
  await fs.writeFile(hardlinkSource,"probe");
  try { await fs.link(hardlinkSource,hardlinkTarget); }
  catch (error) {
    await fs.rm(root,{recursive:true,force:true});
    if (["EPERM","ENOTSUP","EOPNOTSUPP"].includes(error.code)) {
      t.skip(`The diagnostics store requires filesystem hard links (${error.code}).`);
      return;
    }
    throw error;
  }
  const runId=`plain_${randomUUID()}`, deliveryId=`plain_turn_${randomUUID()}`;
  const sessionId=`web_${runId}_CRITIC`, conversationId=randomUUID(), documentId=randomUUID();
  const conversationUrl=`https://chatgpt.com/c/${conversationId}`, userMessageId=randomUUID(), assistantMessageId=randomUUID();
  await savePlainRun(root,{runId,status:"FAILED",turns:[]});
  await fs.appendFile(path.join(plainRunDirectory(root,runId),"transcript.jsonl"),[
    {runId,sessionId,turnId:deliveryId,role:"CRITIC",receipt:"DISPATCH_PENDING",conversationUrl,conversationId,documentId,frameId:0},
    {runId,sessionId,turnId:deliveryId,role:"CRITIC",receipt:"RESPONSE_SAVED",conversationUrl,conversationId,documentId,
      userMessageId,assistantMessageId,received:"stored response"},
  ].map(JSON.stringify).join("\n")+"\n");
  const token="plain-promotion-dashboard-token-0123456789";
  const config={host:"127.0.0.1",port:0,baseUrl:"http://127.0.0.1:0",workspace:root,demoMode:false,
    persistence:{databasePath:path.join(root,"controller.sqlite")},dashboard:{token},
    webExtension:{enabled:true,expectedExtensionIdentity:"promotion-fixture",sharedSecret:"plain-promotion-extension-secret-0123456789"},
    relay:{webResponseTimeoutMs:1000}};
  const bridge=createBridgeServer({runtimeConfig:config,createLiveRuntime:async()=>({codeChanges:{list:()=>[],jobs:new Map(),workers:new Map(),
    reviewerWebBusy:()=>false},store:{listRuns:()=>[],getDelivery:()=>null},close:async()=>{}})});
  t.after(async()=>{try{await bridge.close();}finally{await fs.rm(root,{recursive:true,force:true});}});
  let releaseInspect, inspectStarted;
  const started=new Promise(resolve=>{inspectStarted=resolve;});
  let inspectionCount=0;
  bridge.webSession.inspectDelivery=()=>++inspectionCount === 1
    ? new Promise(resolve=>{releaseInspect=resolve;inspectStarted();})
    : Promise.resolve({currentDeliveryId:null,acknowledgedDeliveries:[]});
  const address=await bridge.listen(), base=`http://127.0.0.1:${address.port}`;
  const headers={Authorization:`Bearer ${token}`,Origin:config.baseUrl,"Content-Type":"application/json"};
  const input={deliveryId,runId,sessionId,conversationUrl,conversationId,documentId,userMessageId,assistantMessageId,
    role:"CRITIC",operator:"test-operator",reason:"concurrency fixture"};
  const post=()=>fetch(`${base}/api/delivery/promote-unconfirmed`,{method:"POST",headers,body:JSON.stringify(input)});
  const first=post();
  await started;
  const second=await post();
  assert.equal(second.status,409);
  assert.equal((await second.json()).code,"PROMOTION_BUSY");
  releaseInspect({currentDeliveryId:null,acknowledgedDeliveries:[]});
  const firstResponse=await first;
  assert.equal(firstResponse.status,409);
  assert.equal((await firstResponse.json()).code,"PROMOTION_OWNER_MISMATCH");
  const third=await post();
  assert.equal(third.status,409);
  assert.notEqual((await third.json()).code,"PROMOTION_BUSY");
});
