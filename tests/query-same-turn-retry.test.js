import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID, createHash } from "node:crypto";
import { mkdtemp, rm, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createPlainSequentialQuery, findAcknowledgedPromptDraftCopy } from "../src/orchestration/plain-sequential-query.js";

const rootUrl = "https://chatgpt.com/";
const hash = text => createHash("sha256").update(text).digest("hex");
async function fixture(t, reuse = false, immediate = false) {
  const root = await mkdtemp(path.join(os.tmpdir(),"same-turn-"));
  t.after(() => rm(root,{recursive:true,force:true}));
  const target = {tabId:55,documentId:randomUUID()};
  const scopes = Array.from({length:4},(_,i)=>({deliveryId:randomUUID(),sessionId:randomUUID(),runId:randomUUID(),
    tabId:100+i,documentId:randomUUID(),frameId:0,conversationUrl:rootUrl}));
  const state = {calls:[],rebinds:0,empty:!reuse,scopes,reads:0};
  let active, owner, starts = 0;
  const bind = (binding, tabId, documentId) => active = {...binding,tabId,documentId,windowId:1,frameId:0,
    conversationUrl:rootUrl,conversationId:null,bindingStatus:"ROOT_READY"};
  const web = {
    inspectDelivery:async () => state.held ?? ({extensionBusy:false,currentDeliveryId:null,scopedDeliveries:state.scopes,
      scopedDeliveriesTruncated:false,tabId:active?.tabId}),
    inspect:async () => ({binding:active}),
    resume:async ({binding}) => {
      if (++starts === 2 && !immediate) {
        owner = binding.sessionId;
        throw Object.assign(new Error("restored"),{code:"ROOT_INPUT_NOT_EMPTY",
          details:{tabId:22,documentId:randomUUID(),windowId:1,composerEmpty:false,attachmentCount:0}});
      }
      return bind(binding,starts,randomUUID());
    },
    rebind:async ({binding,tabId}) => {
      state.rebinds++;
      if (state.handoff) state.owner = binding.sessionId;
      return bind(binding,tabId,target.documentId);
    },
    submitTurn:async input => {
      state.calls.push(input);
      if (state.mismatch) {
        const userMessageId=randomUUID(),text=state.mismatch;
        const captureId=randomUUID();
        if (state.hold) {
          const assistantMessageId=randomUUID(),conversationId=randomUUID(),rawText="held answer";
          active={...active,conversationId,conversationUrl:rootUrl+"c/"+conversationId,bindingStatus:"BOUND",
            lastObservedUserMessageId:userMessageId,lastObservedAssistantMessageId:assistantMessageId};
          state.held={...active,currentDeliveryId:input.turnId,scopedDeliveries:state.scopes,scopedDeliveriesTruncated:false,
            completedDelivery:{turnId:input.turnId,binding:active,rawText,confidence:"CONFIRMED_BY_UI_STATE",
              evidence:{userMessageIdentity:{kind:"PROVIDER_STABLE",id:userMessageId},userMessageId,assistantMessageId,
                documentId:active.documentId,frameId:0,conversationId,conversationUrl:active.conversationUrl,
                pendingPrompt:{source:state.source,sha256:hash(text),utf8Bytes:Buffer.byteLength(text)},responseAssociation:"DIRECT_DOM_ORDER",
                decisionEvidence:{status:"PERSISTED",phase:"COMPLETED",deliveryId:input.turnId,captureId,persistedAt:Date.now(),
                  response:{sha256:hash(rawText),utf8Bytes:rawText.length}}}}};
        }
        return {completion:Promise.reject(Object.assign(new Error("mismatch"),{code:"PLAIN_PROMPT_MISMATCH",
          ...(state.hold ? {queryObservation:{status:"HELD",captureId}} : {}),
          details:{sendAttempted:true,observedMessageId:userMessageId,documentId:active.documentId,frameId:0},
          queryCopy:{userMessageId,text,source:state.source,runId:input.runId,turnId:input.turnId,sha256:hash(text),utf8Bytes:Buffer.byteLength(text)}}))};
      }
      if (state.calls.length === 1) return {completion:Promise.reject(Object.assign(new Error("focus"),{
        code:"DOCUMENT_NOT_FOCUSED",details:{dispatchStatus:"NOT_DISPATCHED",browserDispatchStarted:false,
          sendAttempted:false,documentId:active.documentId,frameId:0,stage:"SEND_CONTROL"}}))};
      const rawText = "verified answer", conversationId = randomUUID();
      active = {...active,conversationId,conversationUrl:rootUrl+"c/"+conversationId,bindingStatus:"BOUND",
        lastObservedUserMessageId:randomUUID(),lastObservedAssistantMessageId:randomUUID()};
      return {completion:Promise.resolve({turnId:input.turnId,rawText,binding:active,confidence:"CONFIRMED_BY_UI_STATE",
        evidence:{responseAssociation:"DIRECT_DOM_ORDER",conversationId,decisionEvidence:{status:"PERSISTED",phase:"COMPLETED",
          deliveryId:input.turnId,captureId:randomUUID(),persistedAt:Date.now(),response:{sha256:hash(rawText),utf8Bytes:rawText.length}}}})};
    },
    acknowledgeDelivery:async ({expected}) => {
      if (state.held) {
        assert.equal(expected.promptApproval.captureId,state.held.completedDelivery.evidence.decisionEvidence.captureId);
        state.ack=expected.promptApproval;
        state.held=null;
      }
      return {...active,currentDeliveryId:null};
    },
  };
  const check = async ({binding,reuseDraft}) => ({...binding,verified:true,composerEmpty:!reuseDraft,attachmentsPresent:false,
    busy:false,generating:false,visible:true,hasFocus:true,conflictOwnership:false,ownershipFingerprint:"a".repeat(64)});
  const queries = createPlainSequentialQuery({root,web,preflight:check,finalPreflight:check,
    inspectDraftTabs:async () => ({delivery:await web.inspectDelivery(),tabs:[{...target,windowId:1,url:rootUrl,frameId:0,
      pageStatus:"READY",composerPresent:true,transport:{status:"RESPONDED"},
      composerEmpty:state.empty,attachmentsPresent:false,busy:false,generating:false}],
      preparationTabs:[{...target,sessionId:state.owner ?? owner,windowId:1,acknowledged:false,
        reason:state.empty ? "ACK_UNVERIFIED" : "DRAFT_OR_COMPOSER_UNCONFIRMED"}]}),
    inspectUnsentDraft:async () => {
      const text = state.calls[0].text;
      const value = {...target, reuseSupported:true,editGuard:null,editHistory:{observedAt:1234,reason:null,changedAt:null},
        metrics:{editable:{utf8Bytes:Buffer.byteLength(text),sha256:hash(text)},hidden:{utf8Bytes:0},nonEditable:{utf8Bytes:0}}};
      state.mutate?.(value,++state.reads);
      return value;
    },
    verifyEmptyDraft:async () => {
      state.duringCheck?.();
      return state.empty;
    }, preflightTarget:async () => assert.fail("must not clear a draft")});
  const {run} = await queries.create({requestId:randomUUID(),question:"Inspect the evidence",evidence:"local\r\ntest\rdata"});
  const first = await queries.resume(run.runId);
  assert.match(first.roles.CRITIC.text, /과설계.*수동 처리.*최소 수정.*다시 검토할 조건/u);
  assert.equal(first.roles.CRITIC.state,"NOT_DISPATCHED",first.error);
  if (!immediate) {
    const pending = await queries.resume(run.runId);
    assert.equal(pending.roles.CRITIC.pendingDraft?.tabId,22,pending.error);
  }
  const request = {requestId:run.requestId,role:"CRITIC",turnId:first.roles.CRITIC.turnId,target};
  if (reuse) request.reuseUnsent = true;
  return {root,run,queries,state,request,resume:()=>queries.resume(run.runId,request)};
}

for (const source of ["PROVIDER_USER_COPY","USER_MESSAGE_TEXT"]) test("only matching approval releases an observed answer without another submit or DOM inspection "+source,async t=>{
  const f=await fixture(t,true,true);
  Object.assign(f.state,{owner:"web_plain_"+randomUUID()+"_CRITIC",handoff:true,mismatch:"different rendering",hold:true,source});
  const pending=await f.resume(), role=pending.roles.CRITIC;
  assert.equal(role.queryObservation.status,"HELD");
  assert.equal(role.promptReview.source,source);
  assert.ok(!role.response);
  assert.equal((await f.queries.resume(f.run.runId)).roles.CRITIC.promptReview.status,"PENDING");
  assert.ok(!f.state.ack);
  await f.queries.approve(f.run.runId,{requestId:f.run.requestId,role:"CRITIC",turnId:role.turnId,
    reviewId:role.promptReview.id,scope:"TURN"});
  f.state.mismatch=null;
  const receipt=f.state.held.completedDelivery.evidence.decisionEvidence;
  const id=receipt.captureId;
  receipt.captureId=randomUUID();
  assert.equal((await f.queries.resume(f.run.runId)).roles.CRITIC.recovery,"HELD_RESPONSE_UNCONFIRMED");
  assert.ok(!f.state.ack);
  receipt.captureId=id;
  const originalDocument=f.state.held.documentId;
  f.state.held.documentId=randomUUID();
  assert.equal((await f.queries.resume(f.run.runId)).roles.CRITIC.recovery,"HELD_RESPONSE_UNCONFIRMED");
  assert.ok(!f.state.ack);
  f.state.held.documentId=originalDocument;
  const final=await f.queries.resume(f.run.runId);
  assert.equal(final.roles.CRITIC.state,"ACK_CONFIRMED",final.error ?? final.roles.CRITIC.recovery);
  assert.equal(final.roles.CRITIC.response,"held answer");
  assert.equal(f.state.ack.reviewId,role.promptReview.id);
  assert.equal(f.state.calls.filter(c=>c.turnId===role.turnId).length,2); // unsent preflight + one submission
});

test("post-send mismatch exposes review paths without another dispatch",async t=>{
  const f=await fixture(t,true,true);
  f.state.owner="web_plain_"+randomUUID()+"_CRITIC";
  f.state.handoff=true;
  f.state.mismatch="Observed\\*\n  exact copy";
  const result=await f.resume();
  assert.equal(result.status,"RECOVERY_REQUIRED");
  const role=result.roles.CRITIC;
  assert.equal(role.recovery,"QUERY_PROMPT_REVIEW_REQUIRED");
  assert.equal(await readFile(role.promptReview.expectedPath,"utf8"),f.state.calls[1].text);
  assert.equal(await readFile(role.promptReview.observedPath,"utf8"),f.state.mismatch);
  const saved=await f.queries.resume(f.run.runId);
  assert.equal(saved.roles.CRITIC.promptReview.status,"PENDING");
  assert.equal(f.state.calls.length,2);
  assert.equal(saved.roles.JUDGE.state,"NOT_STARTED");
});

test("a verified retry can begin directly from NOT_DISPATCHED without allocating another tab",async t=>{
  const f = await fixture(t,true,true);
  f.state.owner = "web_plain_" + randomUUID() + "_CRITIC";
  f.state.handoff = true;
  const result = await f.resume();
  assert.equal(result.status,"COMPLETED",result.error);
  assert.equal(f.state.calls[1].reuseDraft.turnId,f.state.calls[0].turnId);
});

test("explicit retry uses the restored prompt only for the proven unsent Turn",async t=>{
  const f = await fixture(t,true);
  f.state.owner = `web_plain_${randomUUID()}_CRITIC`;
  f.state.handoff = true;
  const result = await f.resume();
  assert.equal(result.status,"COMPLETED",result.error);
  const [first,retry,judge] = f.state.calls;
  for (const call of [first,retry,judge]) {
    assert.ok(call.text.includes("local\ntest\ndata"));
    assert.ok(!call.text.includes("\r"));
  }
  assert.equal(result.roles.CRITIC.transmission.sha256,hash(first.text));
  assert.notEqual(result.roles.CRITIC.transmission.originalSha256,hash(first.text));
  assert.equal(result.roles.JUDGE.transmission.sha256,hash(judge.text));
  assert.equal(retry.turnId,first.turnId);
  assert.equal(retry.reuseDraft.sha256,hash(first.text));
  assert.equal(retry.reuseDraft.documentId,f.request.target.documentId);
  assert.equal(judge.reuseDraft,undefined);
  const {turns} = await f.queries.get(f.run.runId);
  assert.equal(turns.filter(e=>e.event==="UNSENT_QUERY_DOCUMENT_REVERIFIED").length,1);
  assert.equal(turns.filter(e=>e.event==="TAB_PREFLIGHT_CONFIRMED" && e.composerEmpty===false).length,1);
});

for (const fault of ["edited","hidden","missing","wrong-text","empty","changed-after-bind","changed-before-send","old-script","no-opt-in"]) {
  test("restored prompt fails closed on "+fault,async t=>{
    const f = await fixture(t,true);
    if (fault==="empty") f.state.empty=true;
    if (fault==="no-opt-in") delete f.request.reuseUnsent;
    f.state.mutate=(value,n)=>{
      if (fault==="edited") value.editGuard="COMPOSER_USER_EDITED";
      if (fault==="hidden") value.metrics.hidden.utf8Bytes=1;
      if (fault==="missing") delete value.editHistory;
      if (fault==="old-script") delete value.reuseSupported;
      if (fault==="wrong-text") value.metrics.editable.sha256="f".repeat(64);
      if (fault==="changed-after-bind" && n>1) value.editHistory.observedAt++;
      if (fault==="changed-before-send" && n>=3) value.metrics.nonEditable.utf8Bytes++;
    };
    assert.equal((await f.resume()).status,"RECOVERY_REQUIRED");
    assert.equal(f.state.calls.length,1);
  });
}

test("proved unsent attempt can rebind to a different empty document with four unrelated deliveries",async t=>{
  const f = await fixture(t);
  const before = structuredClone(f.state.scopes);
  const result = await f.resume();
  assert.equal(result.status,"COMPLETED",result.error);
  assert.deepEqual(f.state.scopes,before);
  assert.equal(f.state.rebinds,1);
  const [first,second] = f.state.calls;
  assert.equal(first.turnId,second.turnId);
  assert.equal(first.text,second.text);
  const proof = await findAcknowledgedPromptDraftCopy(f.root,{tabId:90,documentId:randomUUID()},
    {composerFingerprint:{metrics:{editable:{sha256:hash(first.text),utf8Bytes:Buffer.byteLength(first.text)}}}},f.run.runId);
  assert.equal(proof?.sourceTurnId,first.turnId);
});

test("same-role staged tab is accepted only after the extension confirms the transfer",async t=>{
  const f = await fixture(t);
  f.state.owner = `web_plain_${randomUUID()}_CRITIC`;
  f.state.handoff = true;
  const result = await f.resume();
  assert.equal(result.status,"COMPLETED",result.error);
  assert.equal(f.state.owner,result.roles.CRITIC.sessionId);
});

for (const fault of ["draft","owner","conflict","missing","ambiguous","wrong-document","duplicate",
  "owner-race","scope-race","session","bad-scope","uncertain","changed-input","wrong-role","stale-request"]) {
  test("same-turn retry preserves the draft and stops on "+fault,async t=>{
    const f = await fixture(t);
    if (fault === "draft") f.state.empty = false;
    else if (fault === "owner") f.state.owner = "foreign";
    else if (fault === "conflict") f.state.scopes[0].tabId = f.request.target.tabId;
    else if (fault === "owner-race") f.state.duringCheck = () => { f.state.owner = `web_plain_${randomUUID()}_CRITIC`; };
    else if (fault === "scope-race") f.state.duringCheck = () => { f.state.scopes[0].deliveryId = randomUUID(); };
    else if (fault === "session") f.state.scopes[0].sessionId = `web_${f.run.runId}_CRITIC`;
    else if (fault === "bad-scope") f.state.scopes[0].documentId = null;
    else if (fault === "stale-request") f.request.requestId = randomUUID();
    else if (fault === "wrong-role") f.state.owner = `web_plain_${randomUUID()}_JUDGE`;
    else {
      const file = path.join(f.root,"plain-query-"+f.run.runId,"transcript.jsonl");
      const rows = (await readFile(file,"utf8")).trim().split("\n").map(JSON.parse);
      const index = rows.findIndex(row=>row.event==="TURN_NOT_DISPATCHED");
      if (fault === "missing") rows.splice(index,1);
      if (fault === "ambiguous") rows[index].sendAttempted=true;
      if (fault === "wrong-document") rows[index].documentId=randomUUID();
      if (fault === "duplicate") rows.splice(index,0,rows[index]);
      if (fault === "uncertain") rows.push({...rows[index],event:"TURN_OUTCOME_UNCERTAIN"});
      if (fault === "changed-input") rows.find(e=>e.event==="TURN_CALL_STARTED").sent += "!";
      await writeFile(file,rows.map(row=>JSON.stringify(row)).join("\n")+"\n");
    }
    assert.equal((await f.resume()).status,"RECOVERY_REQUIRED");
    assert.equal(f.state.rebinds,0);
    assert.equal(f.state.calls.length,1);
  });
}
