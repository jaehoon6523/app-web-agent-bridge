import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createBridgeServer } from "../src/server.js";
import { computeWebChallengeHmac } from "../src/runtime/web/auth.js";
import { plainRunDirectory, readPlainRun, savePlainRun } from "../src/plain-run-history.js";
import { createPromotionRecheckHandler } from "../extension/runtime/promotion-recheck.js";
import { createDecisionEvidenceRelay } from "../extension/runtime/decision-evidence.js";
import { FakeSocket } from "./helpers/web-runtime-socket.js";

for (const [mode,preserve] of [["1",true],["0",true],["0",false]]) {
test(`promotion persists extension evidence before ACK recovery (isolated=${mode}, preserve=${preserve})`, async t => {
  const previous = process.env.BRIDGE_ISOLATED_PLAIN_WORKER;
  process.env.BRIDGE_ISOLATED_PLAIN_WORKER = mode;
  t.after(() => {
    if (previous === undefined) delete process.env.BRIDGE_ISOLATED_PLAIN_WORKER;
    else process.env.BRIDGE_ISOLATED_PLAIN_WORKER = previous;
  });
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "bridge-promotion-preserved-"));
  const runId = `plain_${randomUUID()}`, deliveryId = `plain_turn_${randomUUID()}`;
  const sessionId = `web_${runId}_CRITIC`, conversationId = randomUUID(), documentId = randomUUID();
  const conversationUrl = `https://chatgpt.com/c/${conversationId}`;
  const userMessageId = randomUUID(), assistantMessageId = randomUUID(), text = "Completed synthetic response";
  const token = "promotion-preserved-dashboard-0123456789", secret = "promotion-preserved-extension-0123456789";
  await savePlainRun(root, {runId, status:"FAILED", turns:[]});
  await fs.appendFile(path.join(plainRunDirectory(root, runId), "transcript.jsonl"), [
    {runId, sessionId, turnId:deliveryId, role:"CRITIC", receipt:"DISPATCH_PENDING",
      conversationId, conversationUrl, documentId, frameId:0},
    {runId, sessionId, turnId:deliveryId, role:"CRITIC", receipt:"TURN_FAILED", code:"WEB_TURN_AMBIGUOUS"},
  ].map(JSON.stringify).join("\n")+"\n");
  const captureId=randomUUID(), evidenceDir=path.join(root,".agent-controller",`decision-evidence-${randomUUID()}`,captureId);
  await fs.mkdir(evidenceDir,{recursive:true});
  const partial=Buffer.from("partial response"), files={"response-extracted.txt":{
    utf8Bytes:partial.length,sha256:createHash("sha256").update(partial).digest("hex")}};
  const decision=JSON.stringify({captureId,deliveryId,phase:"UNCONFIRMED",runId,sessionId,role:"CRITIC",
    documentId,conversationId,userMessageId,assistantMessageId,files},null,2)+"\n";
  await fs.writeFile(path.join(evidenceDir,"response-extracted.txt"),partial);
  await fs.writeFile(path.join(evidenceDir,"decision.json"),decision);
  await fs.writeFile(path.join(evidenceDir,"manifest.sha256"),Object.entries({...files,
    "decision.json":{sha256:createHash("sha256").update(decision).digest("hex")}})
    .map(([name,file])=>`${file.sha256}  ${name}\n`).join(""));
  const jobs=new Map();
  const bridge = createBridgeServer({preservePendingDeliveries:preserve, runtimeConfig:{
    host:"127.0.0.1", port:0, baseUrl:"http://127.0.0.1:0", workspace:root, demoMode:false,
    persistence:{databasePath:path.join(root,"controller.sqlite")}, dashboard:{token},
    webExtension:{enabled:true, sharedSecret:secret, expectedExtensionIdentity:"preserved-test"},
    relay:{webResponseTimeoutMs:1000},
  }, createLiveRuntime:async()=>({codeChanges:{list:()=>[],jobs,workers:new Map(),reviewerWebBusy:()=>false},
    store:{listRuns:()=>[],getDelivery:()=>null},close:async()=>{}})});
  t.after(async()=>{try { await bridge.close(); } finally { await fs.rm(root,{recursive:true,force:true}); }});
  const state = {currentDeliveryId:deliveryId,lastBoundSessionId:sessionId,lastBoundRunId:runId,
    conversationUrl,conversationId,documentId,tabId:7,windowId:2,frameId:0,bindingStatus:"BOUND",completedDelivery:null};
  const socket = new FakeSocket();
  const send = message => { socket.receive({protocolVersion:2,...message}); return true; };
  const store = {read:async()=>({...state}),updateIf:async(expected,patch)=>{
    if (Object.entries(expected).some(([key,value])=>state[key]!==value)) return false;
    Object.assign(state,patch); return true;
  }};
  const relay = createDecisionEvidenceRelay({store,send,getConnection:()=>socket});
  const chrome = {tabs:{get:async id=>({id}),sendMessage:async (_id,message)=>({ok:true,capture:{
    phase:"COMPLETED",captureId:message.payload.captureId,capturedAt:Date.now(),documentId,conversationId,
    userMessageId,assistantMessageId,extracted:text,pageHtml:"<html></html>",bodyHtml:[],
    observation:{completionSignal:"ASSISTANT_TURN_COMPLETE"},
  }})}};
  const handler = createPromotionRecheckHandler({store,chrome,decisionEvidence:relay,send,
    turnGate:{reserve:()=>true,release:()=>{}},readDeliveryPage:async()=>({
      ok:true,documentId,url:conversationUrl,conversationId,busy:false,generating:false}),
    deliveryDetails:async s=>({currentDeliveryId:s.currentDeliveryId,sessionId,runId,conversationUrl,conversationId,
      documentId,tabId:7,frameId:0,completedDelivery:s.completedDelivery}),
    ExtensionOperationError:class extends Error {constructor(code,message){super(message);this.code=code;}},
    errorPayload:error=>({code:error.code??"TEST_ERROR"}),
  });
  const originalSend = socket.send.bind(socket);
  socket.send = raw => {
    originalSend(raw);
    const message = JSON.parse(raw);
    if (message.type === "controller.decision-evidence.receipt") queueMicrotask(()=>relay.accept(message));
    if (message.type === "web.delivery.promote-recheck" || message.type === "web.delivery.promote-record-completed")
      queueMicrotask(()=>void handler(message,message.type.endsWith("record-completed")));
  };
  bridge.extensionTransport.attach(socket);
  const challenge=socket.sent[0];
  send({type:"extension.auth.response",challengeId:challenge.challengeId,extensionIdentity:"preserved-test",
    hmacSha256:computeWebChallengeHmac(challenge.nonce,secret)});
  assert.equal(bridge.extensionTransport.authenticated,true);
  // Stop at the ACK boundary after exercising the real extension relay and server persistence.
  let inspections=0;
  bridge.webSession.inspectDelivery=async()=>{
    if (++inspections > 1) throw Object.assign(new Error("ACK boundary"),{code:"TEST_ACK_BOUNDARY"});
    return {currentDeliveryId:deliveryId,sessionId,runId,conversationUrl,conversationId,documentId,tabId:7,frameId:0};
  };
  const {port}=await bridge.listen();
  const promote=()=>fetch(`http://127.0.0.1:${port}/api/delivery/promote-unconfirmed`,{method:"POST",
    headers:{authorization:`Bearer ${token}`,origin:"http://127.0.0.1:0","content-type":"application/json"},
    body:JSON.stringify({runId,deliveryId,sessionId,conversationUrl,conversationId,documentId,
      userMessageId,assistantMessageId,role:"CRITIC",operator:"test",reason:"verified response"})});
  jobs.set("busy",true);
  const busy=await promote();
  assert.equal(busy.status,409);
  assert.equal((await busy.json()).code,"PROMOTION_BUSY");
  jobs.clear();
  const response=await promote();
  assert.equal(response.status,409);
  assert.equal((await response.json()).code,"DELIVERY_RESPONSE_REQUIRED");
  assert.equal(state.completedDelivery?.decisionEvidence?.status,"PERSISTED");
  assert.equal(state.completedDelivery?.rawText,text);
  assert.equal(state.completedDelivery?.decisionEvidence?.response?.sha256,createHash("sha256").update(text).digest("hex"));
  const run=await readPlainRun(root,runId);
  assert.equal(run.turns.find(turn=>turn.receipt==="RESPONSE_SAVED")?.received,text);
  if (!preserve) return;
  const unrelated=randomUUID();
  send({type:"extension.decision-evidence.prepare",requestId:unrelated,payload:{context:{
    runId,turnId:deliveryId,conversationId,userMessageId,documentId,phase:"COMPLETED"}}});
  await new Promise(resolve=>setImmediate(resolve));
  const denied=socket.sent.find(message=>message.type==="controller.decision-evidence.receipt" && message.requestId===unrelated);
  assert.equal(denied?.payload?.code,"EVIDENCE_PRESERVATION_DEFERRED","authorization ends after promotion write");
});
}
