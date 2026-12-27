import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID, createHash } from "node:crypto";
import { mkdtemp, rm, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createPlainSequentialQuery, findAcknowledgedPromptDraftCopy } from "../src/orchestration/plain-sequential-query.js";

const rootUrl = "https://chatgpt.com/";
const hash = text => createHash("sha256").update(text).digest("hex");
async function fixture(t) {
  const root = await mkdtemp(path.join(os.tmpdir(),"same-turn-"));
  t.after(() => rm(root,{recursive:true,force:true}));
  const target = {tabId:55,documentId:randomUUID()};
  const scopes = Array.from({length:4},(_,i)=>({deliveryId:randomUUID(),sessionId:randomUUID(),runId:randomUUID(),
    tabId:100+i,documentId:randomUUID(),frameId:0,conversationUrl:rootUrl}));
  const state = {calls:[],rebinds:0,empty:true,scopes};
  let active, owner, starts = 0;
  const bind = (binding, tabId, documentId) => active = {...binding,tabId,documentId,windowId:1,frameId:0,
    conversationUrl:rootUrl,conversationId:null,bindingStatus:"ROOT_READY"};
  const web = {
    inspectDelivery:async () => ({extensionBusy:false,currentDeliveryId:null,scopedDeliveries:state.scopes,
      scopedDeliveriesTruncated:false,tabId:active?.tabId}),
    inspect:async () => ({binding:active}),
    resume:async ({binding}) => {
      if (++starts === 2) {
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
    acknowledgeDelivery:async () => ({...active,currentDeliveryId:null}),
  };
  const check = async ({binding}) => ({...binding,verified:true,composerEmpty:true,attachmentsPresent:false,
    busy:false,generating:false,visible:true,hasFocus:true,conflictOwnership:false,ownershipFingerprint:"a".repeat(64)});
  const queries = createPlainSequentialQuery({root,web,preflight:check,finalPreflight:check,
    inspectDraftTabs:async () => ({delivery:await web.inspectDelivery(),tabs:[{...target,windowId:1,url:rootUrl,frameId:0,
      pageStatus:"READY",composerPresent:true,transport:{status:"RESPONDED"},
      composerEmpty:state.empty,attachmentsPresent:false,busy:false,generating:false}],
      preparationTabs:[{...target,sessionId:state.owner ?? owner,windowId:1,acknowledged:false,reason:"ACK_UNVERIFIED"}]}),
    verifyEmptyDraft:async () => {
      state.duringCheck?.();
      return state.empty;
    }, preflightTarget:async () => assert.fail("must not clear a draft")});
  const {run} = await queries.create({requestId:randomUUID(),question:"Inspect the evidence",evidence:"local test"});
  const first = await queries.resume(run.runId);
  assert.equal(first.roles.CRITIC.state,"NOT_DISPATCHED",first.error);
  const pending = await queries.resume(run.runId);
  assert.equal(pending.roles.CRITIC.pendingDraft?.tabId,22,pending.error);
  const request = {requestId:run.requestId,role:"CRITIC",turnId:first.roles.CRITIC.turnId,target};
  return {root,run,queries,state,request,resume:()=>queries.resume(run.runId,request)};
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
