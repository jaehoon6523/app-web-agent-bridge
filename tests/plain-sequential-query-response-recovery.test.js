import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { loadConfig } from "../src/config.js";
import { createBridgeServer } from "../src/server.js";
import { detachedQueryLedger, readQueryPromptInspectionTarget, createPlainSequentialQuery } from "../src/orchestration/plain-sequential-query.js";

import { promptApprovals } from "../src/orchestration/query-prompt-review.js";
import { registerPlainRoutes } from "../src/plain-routes.js";
const digest = value => createHash("sha256").update(value).digest("hex");

const restarts = ["late-restart","restart","detached","partial","wrong-document","duplicate","conflict","race","bad-receipt"];
for (const [provider,cache,scope,anchored] of [["CHATGPT_WEB",null,"TURN",true],["CHATGPT_WEB",null,"TURN"],["CHATGPT_WEB",null,"PAIR"],["CHATGPT_WEB","late-good"],["CHATGPT_WEB","late-conflict"],["CHATGPT_WEB","recapture"],["CHATGPT_WEB","no-submit-proof"],...restarts.map(name=>["CHATGPT_WEB",name]),["CHATGPT_WEB"],["CLAUDE_WEB"],["CHATGPT_WEB","valid"],
  ["CHATGPT_WEB","wrong-user"],["CHATGPT_WEB","wrong-provider"],["CHATGPT_WEB","missing-event"],["CHATGPT_WEB","missing-proof"]])
test(provider+" post-dispatch recovery "+(anchored ? "approved DOM after restart" : scope ?? cache ?? "fresh"), async t => {
  const chat = provider === "CHATGPT_WEB";
  const legacyText = "sent\r\nquestion";
  const sentText = chat ? "sent\nquestion" : legacyText;
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "query-response-recovery-"));
  let restartedServer;
  t.after(async () => {
    await restartedServer?.close();
    await fs.rm(root, {recursive:true, force:true, maxRetries:5, retryDelay:100});
  });
  const web = { runtimeIdentity:{provider} };
  let recoveryTabs;
  const queries = createPlainSequentialQuery({ root, web, inspectQueryRecoveryTabs:async () => recoveryTabs });
  const { run } = await queries.create({ requestId:randomUUID(), question:"Review", evidence:"Measured evidence" });
  const runDir = path.join(root, `plain-query-${run.runId}`);
  const stored = JSON.parse(await fs.readFile(path.join(runDir, "run.json"), "utf8"));
  const turnId = `plain_turn_${randomUUID()}`;
  const userMessageId = chat ? randomUUID() : "claude-dom:1";
  const sessionId = `web_${run.runId}_CRITIC`;
  const conversationId = randomUUID();
  const conversationUrl = chat ? `https://chatgpt.com/c/${conversationId}` : `https://claude.ai/chat/${conversationId}`;
  const priorBinding = { runId:run.runId, sessionId, turnId, tabId:17, windowId:3, documentId:randomUUID(),
    frameId:0, conversationId:null, conversationUrl:chat ? "https://chatgpt.com/" : "https://claude.ai/new", bindingStatus:"ROOT_READY" };
  const recoveredBinding = { ...priorBinding, tabId:27, windowId:8, documentId:randomUUID(),
    conversationId, conversationUrl, bindingStatus:"BOUND" };
  recoveryTabs = { tabs:[{ tabId:recoveredBinding.tabId, windowId:8, url:conversationUrl, pageUrl:conversationUrl,
    documentId:recoveredBinding.documentId, frameId:0, pageStatus:"READY", ready:true, busy:false,
    generating:false, composerEmpty:true, attachmentsPresent:false }] };
  stored.status = "RECOVERY_REQUIRED";
  stored.state = "RECOVERY_REQUIRED";
  stored.roles.CRITIC = { runId:run.runId, sessionId, turnId, state:"SUBMITTING", text:legacyText,
    binding:priorBinding, response:"", browserReceipt:null };
  if (cache) stored.roles.CRITIC.recoveryAttempt = {diagnosticRequestId:randomUUID(),startedAt:Date.now()};
  stored.roles.JUDGE = { runId:run.runId, sessionId:`web_${run.runId}_JUDGE`, turnId:`plain_turn_${randomUUID()}`,
    state:"ACK_CONFIRMED", text:"", response:"" };
  await fs.writeFile(path.join(runDir, "run.json"), JSON.stringify(stored, null, 2) + "\n");
  await fs.appendFile(path.join(runDir, "transcript.jsonl"), JSON.stringify({ event:"UI_SEND_ATTEMPT_CONFIRMED",
    runId:run.runId, role:"CRITIC", turnId, documentId:priorBinding.documentId, sendAttempted:true,
    observedUserMessageId:userMessageId, at:new Date().toISOString() }) + "\n");

  if (chat) {
    const target = await readQueryPromptInspectionTarget(root,run.runId,turnId,conversationUrl);
    assert.deepEqual(target.expectedBodySha256,[digest(sentText)]);
    assert.equal(target.userMessageIdentity.kind,"PROVIDER_STABLE");
    const proof={...priorBinding,userId:userMessageId};
    assert.match(await detachedQueryLedger(root,proof),/^[a-f0-9]{64}$/u);
    for(const patch of [{sessionId:"wrong"},{turnId:"other"},{userId:"other"}])
      assert.equal(await detachedQueryLedger(root,{...proof,...patch}),null);
    const confirm=patch=>readQueryPromptInspectionTarget(root,run.runId,turnId,conversationUrl,{...proof,...patch});
    assert.ok(await confirm({}));
    for(const patch of [{documentId:"wrong"},{sessionId:"wrong"},{tabId:88},{windowId:9},{userId:"other"}]){
      assert.equal(await confirm(patch),null);
    }
  }
  const rawText = "Recovered Critic response from the exact adjacent assistant message.";
  const response = { turnId, rawText, binding:{ ...recoveredBinding, lastObservedUserMessageId:userMessageId,
    lastObservedAssistantMessageId:randomUUID() }, confidence:"CONFIRMED_BY_UI_STATE",
    evidence:{ responseAssociation:"DIRECT_DOM_ORDER", conversationId,
      userMessageId, decisionEvidence:{ status:"PERSISTED", phase:"COMPLETED", deliveryId:turnId,
        captureId:randomUUID(), persistedAt:Date.now(), response:{ utf8Bytes:Buffer.byteLength(rawText), sha256:digest(rawText) } } } };
  if (cache !== "missing-proof") {
    const id = cache === "wrong-user" ? randomUUID() : userMessageId;
    Object.assign(response.evidence, {savedResponseRecovery:true, userMessageId:id,
      userMessageIdentity:{id,kind:chat ? "PROVIDER_STABLE" : "DOCUMENT_LOCAL",provider:cache === "wrong-provider" ? "OTHER" : provider,
        contentScriptInstanceId:recoveredBinding.documentId},
      assistantMessageId:response.binding.lastObservedAssistantMessageId, identityVerifiedBy:chat
        ? "PROVIDER_STABLE_ID_AND_PROMPT" : "REBOUND_AFTER_CONTENT_SCRIPT_RELOAD_EXACT_PROMPT_UNIQUE_USER_AND_ADJACENT_ASSISTANT",
      promptFingerprint:{sha256:digest(sentText),utf8Bytes:Buffer.byteLength(sentText)}});
    if (cache === "missing-event" || cache === "no-submit-proof") await fs.writeFile(path.join(runDir,"transcript.jsonl"),"");
  }
  const late = cache?.startsWith("late-");
  const failed = late || ["recapture","no-submit-proof"].includes(cache);
  const retained = structuredClone(response);
  if (failed) retained.evidence.decisionEvidence = {status:"FAILED",code:"EVIDENCE_INVALID_RECORD"};
  let owner = {};
  if (late) {
    const documentId = priorBinding.documentId;
    const history = ["TURN_CALL_STARTED","BROWSER_PROMPT_REQUEST_ACCEPTED","TURN_OUTCOME_UNCERTAIN"]
      .map(event=>({event,role:"CRITIC",turnId,runId:run.runId,documentId,tabId:17,
        code:"WEB_TURN_AMBIGUOUS",dispatchStatus:"REMOTE_UNKNOWN"}));
    await fs.writeFile(path.join(runDir,"transcript.jsonl"),history.map(x=>JSON.stringify(x)).join("\n")+"\n");
    Object.assign(retained.binding,{documentId,tabId:17,windowId:3});
    owner={...retained.binding,extensionBusy:false,hasCompletedDelivery:true,scopedDeliveries:[],scopedDeliveriesTruncated:false};
    const proof=retained.evidence;
    proof.userMessageIdentity.contentScriptInstanceId=documentId;
    proof.userMessageIdentity.source="CHATGPT_SEARCH_MESSAGE_ID";
    Object.assign(proof,{conversationUrl,documentId,frameId:0,promptSubmission:{}});
    Object.assign(proof.decisionEvidence,{captureId:randomUUID(),phase:"COMPLETED",documentId,conversationId,userMessageId,turnId,runId:run.runId});
    for(const key of ["composer","submitted"]) proof.promptSubmission[key]={
      expectedBodySha256:digest(sentText),expectedBodyUtf8Bytes:Buffer.byteLength(sentText),
      [key+"BodySha256"]:digest(sentText),[key+"BodyUtf8Bytes"]:Buffer.byteLength(sentText),[key+"BodyMatches"]:true};
    if(cache==="late-conflict") proof.promptSubmission.submitted.submittedBodySha256=digest("other");
  }
  if (restarts.includes(cache)) {
    // Reopen the durable query with a new transport and adapter. Only the socket peer is simulated.
    const runtimeConfig={...loadConfig({cwd:root,env:{WEB_EXTENSION_SHARED_SECRET:randomUUID(),
      WEB_EXTENSION_EXPECTED_IDENTITY:randomUUID(),DASHBOARD_TOKEN:randomUUID()}}),port:0};
    const start=async()=>{
      const server=createBridgeServer({runtimeConfig,preservePendingDeliveries:true});
      await server.listen();
      return server;
    };
    const prior={...priorBinding};
    delete prior.turnId;
    const original={...prior,title:null,lastObservedUserMessageId:null,lastObservedAssistantMessageId:null};
    const first=await start();
    try { first.extensionTransport.setBinding(original); } finally { await first.close(); }
    const second=await start();
    restartedServer=second;
    const transport=second.extensionTransport;
    assert.equal(transport.snapshot.binding,null);
    const fresh=createPlainSequentialQuery({root,web:second.webSession,inspectQueryRecoveryTabs:async()=>recoveryTabs});
    const other={...original,sessionId:"web_"+run.runId+"_JUDGE"};
    if(cache==="conflict") transport.setBinding(other);
    const protectedScopes=Array.from({length:4},(_,i)=>({deliveryId:"other"+i,sessionId:"session"+i,tabId:100+i}));
    const observed={...original,currentDeliveryId:turnId,completedDelivery:null,scopedDeliveries:protectedScopes,
      scopedDeliveriesTruncated:false,extensionBusy:false,hasCompletedDelivery:false,lastAcknowledgedDelivery:null,acknowledgedDeliveries:[]};
    if(cache==="late-restart") Object.assign(observed,owner,{bindingStatus:"AMBIGUOUS",completedDelivery:retained,scopedDeliveries:protectedScopes});
    if(cache==="wrong-document") observed.documentId=randomUUID();
    if(["detached","partial"].includes(cache)) Object.assign(observed,{bindingStatus:"NEEDS_REBIND",
      tabId:null,frameId:null,documentId:cache==="partial"?priorBinding.documentId:null});
    if(cache==="duplicate") observed.scopedDeliveries[0].deliveryId=turnId;
    delete response.binding.turnId;
    response.binding.title=null;
    const requests=[];
    let acked=false;
    transport.send=message=>{
      requests.push(message.type);
      let type="web.delivery.inspected";
      if(message.type==="web.session.close-preparation"){
        assert.ok(acked);
        type="web.session.preparation-closed";
      } else if(message.type==="web.delivery.ack"){
        assert.equal(message.requestId,turnId);
        assert.equal(message.payload.sessionId,sessionId);
        type="web.delivery.acknowledged";
        Object.assign(observed,{currentDeliveryId:null,completedDelivery:null,
          lastAcknowledgedDelivery:{sessionId,runId:run.runId,deliveryId:turnId,conversationUrl,conversationId}});
        acked=true;
      } else {
        assert.equal(message.type,"web.delivery.inspect");
        if(message.payload?.recoverQuery){
          assert.deepEqual(Object.keys(message.payload),["recoverQuery"]);
          assert.equal(transport.snapshot.binding,null);
          assert.equal(message.payload.recoverQuery.turnId,turnId);
          if(cache==="race") transport.setBinding(other);
          if(cache==="bad-receipt") response.evidence.decisionEvidence.status="INVALID";
          Object.assign(observed,response.binding,{completedDelivery:response});
        }
      }
      queueMicrotask(()=>transport.emit("message",{type,requestId:message.requestId,payload:structuredClone(observed)}));
    };
    const result=await fresh.resume(run.runId);
    const saved=await fresh.get(run.runId);
    assert.equal(requests.some(type=>!["web.delivery.inspect","web.delivery.ack","web.session.close-preparation"].includes(type)),false);
    assert.equal(acked,["restart","detached","late-restart"].includes(cache),JSON.stringify([result.status,result.roles.CRITIC.recovery,result.roles.CRITIC.recoveryDiagnostics,requests]));
    if(!acked){
      assert.equal(result.status,"RECOVERY_REQUIRED");
      assert.equal(saved.roles.CRITIC.response,"");
      assert.equal(transport.snapshot.binding?.sessionId??null,["race","conflict"].includes(cache)?other.sessionId:null);
      assert.equal(requests.length,["race","bad-receipt"].includes(cache)?2:1);
      return;
    }
    assert.equal(transport.snapshot.binding.documentId,recoveredBinding.documentId);
    assert.equal(saved.roles.CRITIC.response,rawText);
    assert.equal(saved.roles.CRITIC.state,"ACK_CONFIRMED");
    assert.equal(requests.filter(type=>type==="web.delivery.ack").length,1);
    assert.deepEqual(saved.turns.filter(e=>["RESPONSE_RECOVERED","PERSISTED","ACK_CONFIRMED"].includes(e.event))
      .map(e=>e.event),["RESPONSE_RECOVERED","PERSISTED","ACK_CONFIRMED"]);
    return;
  }
  let recoverRequest;
  let sends = 0;
  let acknowledgements = 0;
  let inspections = 0;
  let activeBinding = cache ? response.binding : priorBinding;
  if (cache==="valid") {
    activeBinding=priorBinding;
    response.evidence.decisionEvidence.manifestSha256=digest("manifest");
    owner={...response.binding,extensionBusy:false};
  }
  Object.assign(web, {
    async inspect() { return { binding:activeBinding }; },
    async inspectDelivery(options = {}, diagnosticRequestId) {
      inspections++;
      if (options.recoverQuery) {
        recoverRequest = options.recoverQuery;
        assert.match(diagnosticRequestId, /^[a-f0-9-]{36}$/u);
        const inFlight = JSON.parse(await fs.readFile(path.join(runDir, "run.json"), "utf8"));
        assert.equal(inFlight.roles.CRITIC.recoveryAttempt.diagnosticRequestId, diagnosticRequestId);
        assert.ok(Number.isSafeInteger(inFlight.roles.CRITIC.recoveryAttempt.startedAt));
        assert.ok(inFlight.roles.CRITIC.recoveryAttempt.startedAt <= Date.now());
        const inFlightEvents = (await fs.readFile(path.join(runDir, "transcript.jsonl"), "utf8"))
          .trim().split(/\r?\n/u).map(line => JSON.parse(line));
        assert.ok(inFlightEvents.some(event => event.event === "QUERY_RESPONSE_RECOVERY_ATTEMPT_STARTED"
          && event.diagnosticRequestId === diagnosticRequestId));
        activeBinding = response.binding;
        return { currentDeliveryId:turnId, sessionId, runId:run.runId,
          completedDelivery:response, lastAcknowledgedDelivery:null };
      }
      if (inspections === 1 && !cache) return { currentDeliveryId:turnId, sessionId, runId:run.runId,
        completedDelivery:null, lastAcknowledgedDelivery:null };
      return { currentDeliveryId:turnId, sessionId, runId:run.runId,
        ...owner,completedDelivery:failed ? retained : response, lastAcknowledgedDelivery:null };
    },
    async submitTurn() { sends++; throw new Error("Recovery must never resend."); },
    async acknowledgeDelivery(options) {
      if (cache==="valid") assert.deepEqual(options.expected,response.binding);
      acknowledgements++;
      return { currentDeliveryId:null, runId:run.runId, sessionId, conversationUrl };
    },
    async confirmDeliveryAcknowledgement() {},
  });

  if (scope) {
    const text="\\*observed\\*\r\n";
    const observed={sha256:digest(text),utf8Bytes:Buffer.byteLength(text)};
    const anchor=anchored?{userId:userMessageId,assistantId:response.evidence.assistantMessageId,
      route:digest(conversationUrl),body:{sha256:digest("DOM"),utf8Bytes:3}}:undefined;
    const initial=web.inspectDelivery;
    web.inspectDelivery=async options=>{
      if(!options?.recoverQuery) return initial();
      assert.equal(options.recoverQuery.reviewMismatch,true);
      throw Object.assign(new Error("Mismatch"),{code:"QUERY_PROMPT_REVIEW_REQUIRED",
        queryCopy:{turnId,runId:run.runId,userMessageId,text,anchor,...observed}});
    };
    if(scope==="TURN"){
      const req={role:"CRITIC",turnId,requestId:run.requestId};
      const probe=createPlainSequentialQuery({root,web:{...web,inspectDelivery:async options=>{
        if(!options?.recoverQuery)return initial();
        assert.equal(options.recoverQuery.inspectPromptOnly,true);
        return {queryCopy:{status:"CAPTURED",turnId,runId:run.runId,userMessageId,text,anchor,...observed}};
      }},inspectQueryRecoveryTabs:async()=>({tabs:[{...recoveryTabs.tabs[0],tabId:17,windowId:3,documentId:priorBinding.documentId}]})});
      await assert.rejects(probe.inspectPrompt(run.runId,{...req,turnId:"other"}),{code:"QUERY_INSPECTION_INVALID"});
      assert.equal((await probe.inspectPrompt(run.runId,req)).review.status,"PENDING");
      assert.equal((await probe.inspectPrompt(run.runId,req)).cached,true);
    }
    const blocked=await queries.resume(run.runId);
    const review=blocked.roles.CRITIC.promptReview;
    assert.equal(review.status,"PENDING");
    assert.equal(await fs.readFile(review.expectedPath,"utf8"),sentText);
    assert.equal(await fs.readFile(review.observedPath,"utf8"),text);
    assert.equal(JSON.stringify(await queries.get(run.runId)).includes(JSON.stringify(text)),false);
    await queries.resume(run.runId);
    assert.equal(inspections,1);
    const req={requestId:run.requestId,role:"CRITIC",turnId,reviewId:review.id,scope};
    for(const patch of [{scope:"ALL"},{turnId:randomUUID()},{reviewId:"bad"},{requestId:randomUUID()}]){
      await assert.rejects(queries.approve(run.runId,{...req,...patch}),{code:"QUERY_REVIEW_INVALID"});
    }
    await fs.writeFile(review.observedPath,text+"!");
    await assert.rejects(queries.approve(run.runId,req),{code:"QUERY_REVIEW_INVALID"});
    await fs.writeFile(review.observedPath,text);
    const routes=new Map();
    registerPlainRoutes({app:{get(){},post(key,...handlers){routes.set(key,handlers.at(-1));}},
      plainRunRoot:root,runtime:{},webSession:web});
    let reply;
    await routes.get("/api/plain-sequential-query/:runId/approve-prompt")(
      {params:{runId:run.runId},body:req},{status(){return this;},json(v){reply=v;}});
    assert.equal(reply.review?.status,"APPROVED",JSON.stringify(reply));
    assert.equal(acknowledgements,0);
    const next={...run,runId:"query_"+randomUUID()};
    const other={...stored.roles.CRITIC,runId:next.runId,turnId:"plain_turn_"+randomUUID()};
    assert.equal((await promptApprovals(root,next,other)).length,scope==="PAIR"?1:0);
    assert.deepEqual(await promptApprovals(root,{...next,workspace:"other"},other),[]);
    assert.deepEqual(await promptApprovals(root,next,{...other,text:other.text+"!"}),[]);
    inspections=0;
    web.inspectDelivery=async (options,id)=>{
      if(options?.recoverQuery){
        const approval=options.recoverQuery.promptApprovals[0];
        assert.equal(approval.reviewId,review.id);
        assert.deepEqual(approval.anchor,anchor);
        Object.assign(response.evidence,{promptApproval:approval,promptFingerprint:anchor?.body??observed,
          promptBodySource:anchored?"APPROVED_TURN_DOM":"PROVIDER_USER_COPY"});
      }
      return initial(options,id);
    };
  }
  const restarted=createPlainSequentialQuery({root,web,inspectQueryRecoveryTabs:async()=>recoveryTabs});
  const result = await (scope?restarted:queries).resume(run.runId);
  if (scope) assert.equal(result.roles.CRITIC.appliedPromptApproval?.scope,scope,JSON.stringify(result.roles.CRITIC));
  if (cache === "no-submit-proof" || cache==="late-conflict") {
    assert.equal(result.roles.CRITIC.recovery,"EVIDENCE_RECAPTURE_IDENTITY_UNCONFIRMED");
    assert.equal(recoverRequest,undefined);
    assert.equal(sends+acknowledgements,0);
    return;
  }
  if (cache && !failed) {
    const saved = await queries.get(run.runId);
    assert.equal(sends,0);
    assert.equal(recoverRequest,undefined);
    assert.equal(acknowledgements,cache === "valid" ? 1 : 0);
    assert.equal(saved.turns.some(e=>e.event==="PERSISTED"),cache === "valid");
    if (cache !== "valid") {
      assert.equal(result.roles.CRITIC.recovery,"SAME_TURN_RESPONSE_INVALID");
      assert.equal(saved.roles.CRITIC.response,"");
    } else assert.equal(result.roles.CRITIC.state,"ACK_CONFIRMED");
    return;
  }
  assert.equal(result.status, "COMPLETED");
  assert.equal(result.roles.CRITIC.state, "ACK_CONFIRMED");
  assert.equal(result.roles.CRITIC.response, rawText);
  assert.equal(recoverRequest.runId, run.runId);
  assert.equal(recoverRequest.sessionId, sessionId);
  assert.equal(recoverRequest.turnId, turnId);
  assert.equal(recoverRequest.userMessageId, userMessageId);
  if (chat) assert.deepEqual(recoverRequest.userMessageIdentity,{id:userMessageId,kind:"PROVIDER_STABLE",
    source:late?"CHATGPT_SEARCH_MESSAGE_ID":"LEGACY_CHATGPT_MESSAGE_ID",provider,contentScriptInstanceId:priorBinding.documentId});
  else assert.deepEqual(recoverRequest.userMessageIdentity,{id:userMessageId,kind:"DOCUMENT_LOCAL",
    source:"LEGACY_ATTEMPT_ID_HINT",provider:"CLAUDE_WEB",contentScriptInstanceId:priorBinding.documentId,
    matchPolicy:"EXACT_PROMPT_UNIQUE_PAIR"});
  assert.equal(recoverRequest.expectedUserBodySha256,digest(sentText));
  assert.equal(recoverRequest.expectedUserBodyUtf8Bytes,Buffer.byteLength(sentText));
  assert.equal(recoverRequest.conversationUrl, conversationUrl);
  assert.equal(recoverRequest.conversationId, conversationId);
  assert.equal(recoverRequest.priorTabId, priorBinding.tabId);
  assert.equal(recoverRequest.priorDocumentId, priorBinding.documentId);
  assert.equal(sends, 0);
  assert.equal(acknowledgements, 1);

  const saved = await queries.get(run.runId);
  const events = saved.turns.filter(event => event.turnId === turnId).map(event => event.event);
  if (late) {
    assert.equal(events.includes("UI_SEND_ATTEMPT_CONFIRMED"),false);
    assert.equal(events.filter(e=>e==="QUERY_SUBMISSION_WITNESS_VERIFIED").length,1);
  }
  assert.ok(events.includes("QUERY_RESPONSE_RECOVERY_ATTEMPT_STARTED"));
  assert.ok(events.includes("RESPONSE_RECOVERED"));
  assert.ok(events.indexOf("QUERY_RESPONSE_RECOVERY_ATTEMPT_STARTED") < events.indexOf("RESPONSE_RECOVERED"));
  assert.ok(events.indexOf("RESPONSE_RECOVERED") < events.indexOf("ACK_CONFIRMED"));
  assert.equal(events.includes("QUERY_RESPONSE_RECOVERY_DIAGNOSTICS"), false);
  assert.equal(saved.roles.CRITIC.browserReceipt.status, "PERSISTED");
  assert.equal(saved.roles.CRITIC.browserReceipt.response.utf8Bytes, Buffer.byteLength(rawText));
  assert.equal(saved.roles.CRITIC.browserReceipt.response.sha256, digest(rawText));
});
