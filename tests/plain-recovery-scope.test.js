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

test("manual ACK recovery may persist evidence for its saved response in preservation mode", async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "bridge-refresh-scope-"));
  const runId = `plain_${randomUUID()}`, deliveryId = `plain_turn_${randomUUID()}`;
  const sessionId = `web_${runId}_CRITIC`, conversationId = randomUUID(), documentId = randomUUID();
  const conversationUrl = `https://chatgpt.com/c/${conversationId}`;
  const userMessageId = randomUUID(), assistantMessageId = randomUUID(), text = "Saved response";
  const token = "refresh-scope-dashboard-012345678901", secret = "refresh-scope-extension-012345678901";
  await savePlainRun(root, {runId, status:"FAILED", turns:[]});
  const base = {runId, sessionId, turnId:deliveryId, role:"CRITIC", conversationId, conversationUrl, documentId, frameId:0, tabId:7};
  await fs.appendFile(path.join(plainRunDirectory(root, runId), "transcript.jsonl"), [
    {...base, receipt:"DISPATCH_PENDING"},
    {...base, receipt:"RESPONSE_SAVED", received:text, userMessageId, assistantMessageId},
  ].map(JSON.stringify).join("\n")+"\n");
  const bridge = createBridgeServer({preservePendingDeliveries:true, runtimeConfig:{
    host:"127.0.0.1", port:0, baseUrl:"http://127.0.0.1:0", workspace:root, demoMode:false,
    persistence:{databasePath:path.join(root,"controller.sqlite")}, dashboard:{token},
    webExtension:{enabled:true, sharedSecret:secret, expectedExtensionIdentity:"scope-test"},
    relay:{webResponseTimeoutMs:1000},
  }, createLiveRuntime:async()=>({codeChanges:{list:()=>[],jobs:new Map(),workers:new Map(),reviewerWebBusy:()=>false},
    store:{listRuns:()=>[],getDelivery:()=>null},close:async()=>{}})});
  t.after(async()=>{try { await bridge.close(); } finally { await fs.rm(root,{recursive:true,force:true}); }});
  const socket = new FakeSocket();
  const send = message => socket.receive({protocolVersion:2,...message});
  bridge.extensionTransport.attach(socket);
  const challenge=socket.sent[0];
  send({type:"extension.auth.response",challengeId:challenge.challengeId,extensionIdentity:"scope-test",
    hmacSha256:computeWebChallengeHmac(challenge.nonce,secret)});
  let prepareReply = null;
  const observed = {currentDeliveryId:deliveryId,sessionId,runId,conversationUrl,conversationId,documentId,tabId:7,frameId:0,
    pageReachable:true,observedDocumentId:documentId,observedConversationUrl:conversationUrl,extensionBusy:false,pageBusy:false,
    generating:false,hasCompletedDelivery:true,scopedDeliveries:[],
    completedDelivery:{turnId:deliveryId,rawText:text,binding:{runId,sessionId,tabId:7,documentId,conversationId,conversationUrl},
      evidence:{userMessageId,assistantMessageId}}};
  bridge.webSession.inspectDelivery=async options=>{
    if (options?.refreshCompleted) {
      const requestId=randomUUID();
      send({type:"extension.decision-evidence.prepare",requestId,payload:{context:{
        runId,turnId:deliveryId,conversationId,userMessageId,documentId,phase:"COMPLETED"}}});
      await new Promise(resolve=>setImmediate(resolve));
      prepareReply = socket.sent.find(m=>m.type==="controller.decision-evidence.receipt" && m.requestId===requestId)?.payload;
    }
    return observed;
  };
  const {port}=await bridge.listen();
  const response=await fetch(`http://127.0.0.1:${port}/api/delivery-review/ack`,{method:"POST",
    headers:{authorization:`Bearer ${token}`,origin:"http://127.0.0.1:0","content-type":"application/json"},
    body:JSON.stringify({runId,sessionId,currentDeliveryId:deliveryId,conversationUrl})});
  const body=await response.json();
  console.log("prepare:",prepareReply?.status,prepareReply?.code??"","| ack:",response.status,body.code);
  assert.equal(prepareReply?.status,"READY");
});
