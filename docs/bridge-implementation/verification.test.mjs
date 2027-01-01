import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { setupAudit } from "../../tests/helpers/audit-fixtures.js";
import { GitChangeWorkspace } from "../../src/repository/git-change-workspace.js";
import { registerDashboardRoutes } from "../../src/dashboard-routes.js";
import { createPlainSequentialQuery } from "../../src/orchestration/plain-sequential-query.js";

test("V02 reviewed identity and apply count", async t => {
  const f = setupAudit(t, {reviewVerdicts:["SATISFIED"]});
  const run = await f.run();
  const payload = f.applyPayload(run);
  const calls = t.mock.method(GitChangeWorkspace.prototype, "apply");
  const before = f.git("write-tree").toString();
  for (const key of ["candidateId","reviewId","artifactHash","baseCommit"]) {
    await assert.rejects(f.service.command("code.apply", {...payload,[key]:"mismatch"}),
      /Approval does not identify the reviewed candidate/);
    assert.equal(f.git("write-tree").toString(), before);
    assert.equal(f.service.get(run.runId).stage, "AWAITING_APPLY");
  }
  assert.equal(calls.mock.callCount(), 0);
  const applied = await f.service.command("code.apply",payload);
  assert.equal(calls.mock.callCount(), 1);
  assert.equal(applied.stage, "APPLIED");
  assert.equal(applied.application.status, "APPLIED");
  assert.equal(f.git("write-tree").toString().trim(),run.capture.candidateTree);
});

test("V04 different commands in HTTP receipt cache", async () => {
  let handler;
  const app = {get(){},put(){},all(){},post(path,...callbacks) {
    if (path === "/api/commands") handler = callbacks.at(-1);
  }};
  let executions = 0;
  const dashboard = {async executeDurable() { executions++; return {ok:true}; }};
  registerDashboardRoutes({app, dashboard, runtime:{}, commandReceipts:new Map(), diagnostics:{stage(){}}});
  const requestId="v04-duplicate-command";
  async function send(type) {
    const res = {statusCode:200, status(n){this.statusCode=n;return this;},json(value){this.body=value;}};
    await handler({body:{type,requestId,payload:{}}},res);
    return res;
  }
  assert.equal((await send("state.get")).statusCode,200);
  const conflict=await send("run.pause");
  assert.equal(conflict.statusCode,409);
  assert.deepEqual(conflict.body,{error:"requestId was already used for a different command."});
  assert.equal(executions,1);
});

for (const mode of ["V06","V07"]) test(mode+" resume saved Judge response", async t => {
  const root = await mkdtemp(join(tmpdir(),"bridge-ack-contract-"));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const web = {runtimeIdentity:{provider:"CHATGPT_WEB"}};
  const query=createPlainSequentialQuery({root,web});
  const {run}=await query.create({requestId:randomUUID(),question:"fixture",evidence:"fixture"});
  const runId=run.runId, sessionId="web_"+runId+"_JUDGE", turnId="plain_turn_"+randomUUID();
  const conversationId=randomUUID(), conversationUrl="https://chatgpt.com/c/"+conversationId;
  const binding={runId,sessionId,conversationId,conversationUrl,bindingStatus:"BOUND"};
  for (const role of Object.values(run.roles)) role.tabCleanup={status:"CLOSED"};
  run.roles.CRITIC.state="ACK_CONFIRMED";
  Object.assign(run.roles.JUDGE,{state:"RESPONSE_SAVED",stateBeforeAck:"RESPONSE_SAVED",turnId,sessionId,binding,response:"saved"});
  const dir=join(root,"plain-query-"+runId);
  await writeFile(join(dir,"run.json"),JSON.stringify(run));
  const actions=[];
  Object.assign(web,{
    async inspectDelivery(){actions.push("inspectDelivery");return {lastAcknowledgedDelivery:mode==="V06"
      ? {deliveryId:turnId,sessionId,runId,conversationUrl}:null};},
    async inspect(){actions.push("inspect");return {binding};},
    async acknowledgeDelivery(input){
      actions.push("acknowledgeDelivery");
      assert.deepEqual(input,{turnId});
      return {currentDeliveryId:null,sessionId,runId:"wrong",conversationUrl};
    },
    async confirmDeliveryAcknowledgement(){actions.push("confirm");},
    async submitTurn(){actions.push("submitTurn");throw new Error("Unexpected dispatch");}
  });
  const result=await query.resume(runId);
  const saved=JSON.parse(await readFile(join(dir,"run.json"),"utf8"));
  assert.equal(result.status,saved.status);
  const events=(await readFile(join(dir,"transcript.jsonl"),"utf8")).trim().split(/\r?\n/u).map(l=>JSON.parse(l).event);
  if(mode==="V06"){
    assert.deepEqual(actions,["inspectDelivery"]);
    assert.equal(saved.roles.JUDGE.state,"ACK_CONFIRMED");
    assert.equal(saved.status,"COMPLETED");
    assert.deepEqual(events.slice(-2),["ACK_CONFIRMED_RECOVERED","RUN_COMPLETED"]);
  } else {
    assert.deepEqual(actions,["inspectDelivery","inspect","acknowledgeDelivery"]);
    assert.equal(saved.roles.JUDGE.recovery,"ACK_UNCONFIRMED");
    assert.equal(saved.state,"RECOVERY_REQUIRED");
    assert.equal(saved.status,saved.state);
    assert.equal(events.includes("RUN_COMPLETED"),false);
  }
});
