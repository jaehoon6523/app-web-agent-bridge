import { settledRun } from './helpers/audit-fixtures.js';
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { setupAudit, assertionsFor } from "./helpers/audit-fixtures.js";
import { dashboard as dashboardUi } from "./helpers/dashboard-ui.mjs";
import { workflowForRun } from "../src/orchestration/preparation-service.js";
import { CodeChangeService } from "../src/orchestration/code-change-service.js";
import { createAgreedWorkOrder, freezePlan } from "../src/domain/review-coordination.js";
import { readSettledRoleAssessments } from "../src/orchestration/review-response-recovery.js";

test("a timed-out audit preserves its candidate without holding the next start", () => {
  const oldConversation = "https://chatgpt.com/c/old";
  const run = {
    runId:"old", stage:"RECOVERY_REQUIRED", terminationReason:"TOTAL_TIME_LIMIT",
    workerTurns:[{ status:"completed" }], candidate:{ patchHash:"patch" },
    capture:{ artifact:{ sha256:"patch" } }, application:null,
    conversationBindings:[{ activeDeliveryId:"old-review", conversationUrl:oldConversation }],
  };
  const service = Object.assign(Object.create(CodeChangeService.prototype), {
    jobs:new Map(), workers:new Map(), list:() => [run],
    reviewerWebAdapters:() => [],
  });
  assert.equal(service.busy(), false);
  assert.equal(service.pendingReviewFor("https://chatgpt.com/c/new"), false);
  assert.equal(service.pendingReviewFor(oldConversation), true);
  run.stage = "CANCELLED";
  assert.equal(service.pendingReviewFor(oldConversation), true);
  run.stage = "RECOVERY_REQUIRED";
  assert.equal(run.conversationBindings[0].activeDeliveryId, "old-review");
  service.jobs.set(run.runId, {});
  assert.equal(service.busy(), true);
  service.jobs.clear();
  service.reviewerWebAdapters = () => [{ activeTurnId:"old-review" }];
  assert.equal(service.busy(), true);
  service.reviewerWebAdapters = () => [];
  assert.equal(service.blocksNewRun({ ...run, candidate:null }), true);
  assert.equal(service.blocksNewRun({ ...run, application:{ status:"UNCERTAIN" } }), true);
  assert.equal(service.blocksNewRun({ ...run, workerTurns:[{ status:"failed" }] }), true);
});

test("an applied-pending candidate permits preparation but still blocks approval", () => {
  const run = { runId:"pending", stage:"AWAITING_APPLY", candidate:{patchHash:"patch"} };
  const service = Object.assign(Object.create(CodeChangeService.prototype), {
    jobs:new Map(), workers:new Map(), list:() => [run], reviewerWebAdapters:() => [],
  });
  assert.equal(service.busy({ preparationOnly:true }), false);
  assert.equal(service.busy(), true);
  service.jobs.set(run.runId, {});
  assert.equal(service.busy({ preparationOnly:true }), true);
});

test("a confirmed failed worker only releases approval for an independent repository", (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "bridge-independent-"));
  t.after(() => fs.rmSync(root, { recursive:true, force:true }));
  const prior = path.join(root, "prior"), next = path.join(root, "next");
  const workspace = path.join(root, "workspace"), linked = path.join(root, "linked");
  for (const repo of [prior, next, workspace, linked]) fs.mkdirSync(repo);
  for (const repo of [prior, next, workspace]) fs.mkdirSync(path.join(repo, ".git"));
  fs.writeFileSync(path.join(linked, ".git"), "gitdir: ../prior/.git/worktrees/linked\n");
  const event = { type:"WORKER_RUNTIME_EVENT", payload:{ runtimeType:"TURN_FAILED", sourceMethod:"turn/completed", turnId:"failed" } };
  const run = {
    runId:"prior", stage:"RECOVERY_REQUIRED", terminationReason:"EXECUTION_UNCERTAIN",
    targetRoot:prior, workspaceRoot:workspace, workerTurnId:"failed", events:[event],
    workerTurns:[{ turnId:"failed", status:"failed", finishedAt:"2026-11-23T00:00:00Z" }],
  };
  const service = Object.assign(Object.create(CodeChangeService.prototype), {
    jobs:new Map(), workers:new Map(), list:() => [run], reviewerWebAdapters:() => [],
  });
  assert.equal(service.busy(), true);
  for (const targetRoot of [prior, workspace, linked]) assert.equal(service.busy({ targetRoot }), true);
  assert.equal(service.busy({ targetRoot:next }), false);
  assert.equal(service.blocksNewRun({ ...run, events:[] }, next), true);
  assert.equal(service.blocksNewRun({ ...run, conversationBindings:[{activeDeliveryId:"pending"}] }, next), true);
  assert.equal(service.blocksNewRun({ ...run, application:{status:"UNCERTAIN"} }, next), true);
  service.workers.set(run.runId, {});
  assert.equal(service.busy({ targetRoot:next }), true);
});

test("VAL-01/13/16: implement, find, fix, re-audit, persist, and separately apply exactly the reviewed candidate",async(t)=>{
  const f=setupAudit(t,{reviewVerdicts:["UNSATISFIED","SATISFIED"]}),run=await f.run();
  assert.equal(run.stage,"AWAITING_APPLY",run.error);assert.equal(f.starts(),2);
  assert.ok(f.acknowledgements.length>=4,"every reviewer/plan delivery must be acknowledged");
  const independence=run.reviews.at(-1).reviewerIndependence;
  assert.equal(independence.roleSeparation,"VERIFIED");
  assert.equal(independence.sessionSeparation,"VERIFIED");
  assert.equal(independence.conversationSeparation,"VERIFIED");
  assert.equal(independence.providerSeparation,"NOT_ENFORCED");
  assert.equal(independence.modelIdentity,"UNOBSERVED");
  assert.equal(independence.accountIsolation,"UNVERIFIED");
  assert.equal(independence.round0PeerArtifacts,"NONE");
  assert.equal(independence.crossReviewPeerArtifacts,"PUBLISHED_ONLY");
  assert.equal(independence.bindings.length,2);
  assert.notEqual(independence.bindings[0].sessionId,independence.bindings[1].sessionId);
  assert.notEqual(independence.bindings[0].conversationId,independence.bindings[1].conversationId);
  assert.deepEqual(independence.bindings.map((item)=>item.provider),["CHATGPT_WEB","CHATGPT_WEB"]);
  assert.deepEqual(independence.bindings.map((item)=>item.providerEvidence),["ADAPTER_IMPLEMENTATION","ADAPTER_IMPLEMENTATION"]);
  assert.deepEqual(independence.bindings.map((item)=>item.model),[null,null]);
  assert.deepEqual(independence.bindings.map((item)=>item.modelEvidence),["UNOBSERVED","UNOBSERVED"]);
  assert.equal(run.findings[0].status,"RESOLVED");assert.equal(f.briefs[1].unresolvedFindings[0].findingId,run.findings[0].findingId);
  assert.ok(run.evidence.some((e)=>e.candidateId===run.candidate.candidateId
    && e.kind==="CODE_SNAPSHOT"&&e.result?.path==="file.txt"));
  const state = await f.dashboard.snapshot(run.runId);
  const ui = await dashboardUi({ ...state, workflow:workflowForRun(state.run) });
  ui.elements.get("showAudit").listeners.click();
  assert.equal(ui.elements.get("auditPanel").hidden, false);
  assert.equal(ui.elements.get("candidateHistoryEmpty").hidden, true);
  const [latest, previous] = ui.elements.get("candidateHistoryList").children;
  assert.equal(latest.children[0].textContent, "2회차 후보 · 현재 후보 · 감사 통과");
  assert.equal(latest.children[1].textContent, run.candidate.candidateId);
  assert.equal(latest.children[2].textContent, "변경 파일 1개");
  assert.equal(previous.children[0].textContent, "1회차 후보 · 수정 필요");
  assert.equal(previous.children[1].textContent, run.candidates[0].candidateId);
  assert.equal(fs.readFileSync(path.join(f.target,"file.txt"),"utf8"),"base\n");
  await f.reopen(); const current=f.service.get(run.runId);const payload=f.applyPayload(current);
  await assert.rejects(f.dashboard.execute({type:"code.apply",payload:{...payload,candidateId:"wrong"}}),/candidate/);
  const applied=await f.dashboard.execute({type:"code.apply",payload});assert.equal(applied.stage,"APPLIED");
  assert.equal(fs.readFileSync(path.join(f.target,"file.txt"),"utf8"),"revision 2\n");
  await assert.rejects(f.dashboard.execute({type:"code.apply",payload}),/changed/);
});

test("real audit workflow commits PASS and both response ACKs before sending tab closures",async(t)=>{
  const f = setupAudit(t,{reviewVerdicts:["SATISFIED"]});
  const web = f.options.webSession, acknowledge = web.acknowledgeDelivery;
  const closures = [];
  web.acknowledgeDelivery = async function(input) {
    return { ...await acknowledge.call(this,input), bridgeOwnedTab:true };
  };
  web.closePreparationTab = async target => {
    const run = f.service.get(target.runId);
    assert.equal(run.stage,"AWAITING_APPLY");
    assert.ok(run.webDeliveryReceipts.every(receipt => receipt.state === "ACKNOWLEDGED"));
    assert.ok(run.webDeliveryReceipts.find(receipt => receipt.deliveryId === target.deliveryId)?.responseRef.sha256);
    closures.push(target.sessionId);
    return {status:"CLOSED",tabId:target.tabId};
  };
  const run = await f.run();
  assert.equal(run.stage,"AWAITING_APPLY");
  assert.deepEqual(closures,run.conversationBindings.map(binding => binding.sessionId));
  assert.equal(run.reviewerTabCleanup.JUDGE.status,"CLOSED");
  assert.equal(run.reviewerTabCleanup.CRITIC.status,"CLOSED");
});

test("apply authority rejects a PASS whose recorded reviewer independence contract is weakened",async(t)=>{
  const f=setupAudit(t,{reviewVerdicts:["SATISFIED"]});
  let run=await f.run();
  assert.equal(run.stage,"AWAITING_APPLY");
  const review=run.reviews.at(-1);
  const weakened={...review,reviewerIndependence:{...review.reviewerIndependence,conversationSeparation:"FAILED"}};
  run=f.service.update(run.runId,{reviews:[...run.reviews.slice(0,-1),weakened]});
  const caps=f.service.snapshot(run.runId,{}).commandCapabilities;
  assert.ok(!caps.includes("code.apply"));
  assert.ok(caps.includes("code.review.retry"),"same frozen candidate can be re-audited to regain authority");
  await assert.rejects(f.dashboard.execute({type:"code.apply",payload:f.applyPayload(run)}),
    /valid independently reviewed candidate/u);
});

test("VAL-14/21: restart reconciles APPLYING and never redispatches active work",async(t)=>{
  const f=setupAudit(t,{reviewVerdicts:["UNSATISFIED","SATISFIED"]}),run=await f.run();
  await f.dashboard.execute({type:"code.apply",payload:f.applyPayload(run)});f.service.update(run.runId,{stage:"APPLYING"});
  await f.reopen();assert.equal(f.service.get(run.runId).stage,"APPLIED");assert.equal(f.starts(),2);
  f.service.update(run.runId,{stage:"WORKER_RUNNING"});await f.reopen();assert.equal(f.service.get(run.runId).stage,"RECOVERY_REQUIRED");assert.equal(f.starts(),2);
});
test("VAL-07: requested code ranges remain available to later reviews on the same candidate",async(t)=>{
  const f=setupAudit(t,{review(data,n){const c=data.context;if(n===1)return{type:"EVIDENCE_REQUEST",runId:c.runId,requestId:c.requestId,candidateId:c.candidateId,requirementsRef:c.requirementsRef,requests:[{requestItemId:"code",kind:"CODE",path:"file.txt",startLine:1,endLine:2,purpose:"Check surrounding code"}]};return assertionsFor(c);}});
  const run=await f.run();assert.equal(run.stage,"AWAITING_APPLY",run.error);assert.equal(f.starts(),1);
  assert.equal(run.candidates.length,1);
  assert.ok(f.prompts[1].evidence.some((e)=>e.kind==="CODE_SNAPSHOT"),"manifest restart must expose the supplemented evidence");
  assert.equal(f.reviewPrompts[1].evidenceSupplements[0].results[0].content,"revision 1\n");
  assert.equal(f.reviewPrompts[1].evidenceSupplements[0].results[0].startLine,1);
  assert.ok(run.evidence.some((e)=>e.kind==="CODE_SNAPSHOT"));
});

test("Critic receives Controller-collected evidence on the frozen candidate before an independent report", async t => {
  let original;
  const f = setupAudit(t, { review(data) {
    const context = data.context;
    if (data.role !== "CRITIC" || original) return assertionsFor(context);
    original = {requestId:context.requestId, candidateId:context.candidateId, hash:data.candidateDiffHash,
      manifestHash:context.auditManifestHash};
    return {type:"EVIDENCE_REQUEST", runId:context.runId, requestId:context.requestId, candidateId:context.candidateId,
      requirementsRef:context.requirementsRef, requests:[{requestItemId:"critic-code", kind:"CODE", path:"file.txt",
        startLine:1, endLine:2, purpose:"Verify the changed file"}]};
  }});
  const run = await f.run();
  assert.equal(run.stage, "AWAITING_APPLY", run.error);
  assert.equal(f.starts(), 1);
  assert.equal(run.candidates.length, 1);
  assert.equal(run.candidate.candidateId, original.candidateId);
  assert.equal(run.candidate.patchHash, original.hash);
  const result = run.supplementResults.find(item => item.requestId === original.requestId);
  assert.equal(result.role, "CRITIC");
  assert.equal(result.candidateId, original.candidateId);
  assert.equal(result.auditManifestHash, original.manifestHash);
  assert.equal(result.results[0].requestItemId, "critic-code");
  const continuation = f.reviewPrompts.find(item => item.role === "CRITIC"
    && item.evidenceSupplements.some(supplement => supplement.requestId === original.requestId));
  assert.notEqual(continuation.context.auditManifestHash, original.manifestHash);
  assert.equal(continuation.candidateDiffHash, original.hash);
  const projected = f.service.snapshot(run.runId, {}).run;
  const report = projected.requests.find(item => item.requestId === continuation.context.requestId);
  assert.equal(report.status, "PROCESSED");
  assert.equal(report.role, "CRITIC");
  assert.equal(report.report, undefined);
  f.service.artifactStore.verify(report.reportRef.sha256);
});

test("settled role reads preserve state and refuse unverified reports", async t => {
  const f = setupAudit(t, {review(data) {
    return assertionsFor(data.context, data.role === "CRITIC" ? "UNDETERMINED" : "SATISFIED");
  }});
  const run = await f.run();
  const review = run.reviews.at(-1);
  assert.equal(run.stage,"HOLD",run.error);
  const historyCount = f.service.store.history(run.runId).length;
  const before = f.service.snapshot(run.runId,{});
  const result = readSettledRoleAssessments(f.service,run,review);
  assert.equal(result.status,"AVAILABLE");
  assert.deepEqual(result.roles.map(item=>[item.role,item.assessments[0].verdict]),
    [["JUDGE","SATISFIED"],["CRITIC","UNDETERMINED"]]);
  assert.deepEqual(readSettledRoleAssessments(f.service,run,review),result);
  assert.deepEqual(f.service.get(run.runId),run);
  assert.equal(f.service.store.history(run.runId).length,historyCount);
  assert.deepEqual(f.service.snapshot(run.runId,{}).commandCapabilities,before.commandCapabilities);
  assert.equal(readSettledRoleAssessments(f.service,{...run,candidate:{...run.candidate,candidateId:"other"}},review).status,"UNAVAILABLE");
  const report = run.requests.find(item=>item.role==="CRITIC" && item.phase==="ROUND1" && item.status==="PROCESSED");
  fs.writeFileSync(path.join(f.service.artifactStore.rootDirectory,report.reportRef.sha256.slice(7)),"damaged report");
  assert.equal(readSettledRoleAssessments(f.service,run,review).status,"UNAVAILABLE");
  assert.equal(f.service.store.history(run.runId).length,historyCount);
});

test("an evidence-only HOLD with acknowledged reviews can retry without changing its candidate",async(t)=>{
  const f=setupAudit(t,{review(data,n){return assertionsFor(data.context,n<=4?"UNDETERMINED":"SATISFIED");}});
  const held=await f.run();
  assert.equal(held.stage,"HOLD");assert.equal(held.terminationReason,null);
  assert.equal(held.reviews.at(-1).decision,"HOLD");
  assert.ok(f.service.snapshot(held.runId,{}).commandCapabilities.includes("code.review.retry"));
  const {candidateId,patchHash}=held.candidate;
  const accepted=await f.dashboard.executeDurable({type:"code.review.retry",requestId:"retry-undetermined-review",
    payload:{runId:held.runId,expectedVersion:held.version}});
  assert.equal(accepted.candidateId,candidateId);
  await settledRun(f.service,held.runId);
  const reviewed=f.service.get(held.runId);
  assert.equal(reviewed.stage,"AWAITING_APPLY",reviewed.error);
  assert.equal(reviewed.candidate.candidateId,candidateId);
  assert.equal(reviewed.candidate.patchHash,patchHash);
  assert.equal(f.starts(),1);
});
test("VAL-04: malformed report is repaired without starting another worker",async(t)=>{
  const f=setupAudit(t,{review(data,n){return n===1?{...assertionsFor(data.context),assessments:[]}:assertionsFor(data.context);}});
  const run=await f.run();assert.equal(run.stage,"AWAITING_APPLY",run.error);assert.equal(f.starts(),1);assert.equal(f.prompts[1].feedback.kind,"REPORT_REPAIR");
});
test("VAL-12: iteration and evidence limits retain unresolved work, never success",async(t)=>{
  const f=setupAudit(t,{reviewVerdicts:["UNSATISFIED"],configure(p){p.policy.maxIterations=1;}});const run=await f.run();
  assert.equal(run.stage,"INCONCLUSIVE");assert.equal(run.terminationReason,"ITERATION_LIMIT");assert.equal(run.findings[0].status,"OPEN");
  assert.equal(f.service.snapshot(run.runId,{}).run.phase,"INCONCLUSIVE");
});
test("VAL-10: command receipts survive restart and conflicting request IDs fail",async(t)=>{
  const f=setupAudit(t,{reviewVerdicts:["UNSATISFIED","SATISFIED"]}), run=await f.run();const command={type:"code.apply",requestId:"apply-once",payload:f.applyPayload(run)};
  const first=await f.dashboard.executeDurable(command);await f.reopen();
  assert.deepEqual(await f.dashboard.executeDurable(command),first);
  await assert.rejects(f.dashboard.executeDurable({...command,type:"run.stop"}),/different command/);
});

test("rework authority binds executable work items and constraints to the approved Plan", () => {
  const plan = freezePlan({ type:"PLAN_PROPOSAL", runId:"run", candidateId:"candidate",
    auditManifestHash:"audit", planBasisHash:"basis", planId:"plan",
    workItems:[{workItemId:"item",objective:"Approved local fixture",acceptanceCriteria:"Fixture passes"}],
    constraints:["approved constraint"] });
  const approval = { type:"PLAN_RESPONSE", decision:"ACCEPT", runId:plan.runId,
    candidateId:plan.candidateId, planId:plan.planId, planHash:plan.planHash, planBasisHash:plan.planBasisHash };
  const run = { runId:plan.runId, candidate:{candidateId:plan.candidateId},
    plans:[{plan,planId:plan.planId,planHash:plan.planHash,planBasisHash:plan.planBasisHash}],
    coordinationEvents:[{controlEventId:"event",type:"PLAN_RESPONSE",role:"CRITIC",bindingId:"critic",packetRef:{sha256:"approval"}}] };
  const request = { runId:plan.runId, baseCandidateId:plan.candidateId,
    auditManifestHash:plan.auditManifestHash,planBasisHash:plan.planBasisHash,acceptedByBindingId:"critic",acceptedControlEventId:"event" };
  const service = { artifactStore:{ verify:() => true, read:() => Buffer.from(JSON.stringify(approval)) } };
  function authorize(workOrder) {
    run.agreedWorkOrders = [workOrder];
    run.coordination = {agreedWorkOrderId:workOrder.workOrderId};
    return CodeChangeService.prototype.assertReworkAuthority.call(service,run);
  }
  assert.equal(authorize(createAgreedWorkOrder({...request,plan})).planId,plan.planId);
  const drifted = {...plan,workItems:[{...plan.workItems[0],objective:"Different local fixture"}]};
  assert.throws(() => authorize(createAgreedWorkOrder({...request,plan:drifted})), /approved plan content/i);
  run.plans[0].plan = drifted;
  assert.throws(() => authorize(createAgreedWorkOrder({...request,plan:drifted})), /approved plan content/i);
});
