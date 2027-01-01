import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { setupAudit } from "./helpers/audit-fixtures.js";
import { bindCodeChangeCapture } from "../src/runtime/code-change-worker.js";
import { normal, withoutInner, createGenericJsonlWorker, hashes, counters, measureThreadSave } from "./h04-f02-probes.mjs";

const traceRoot = path.join(process.cwd(), "workflow-evidence", "h04-f02-measured");
const measurements=new Map();
fs.mkdirSync(traceRoot, { recursive: true });
fs.writeFileSync(path.join(traceRoot,"sources.json"),JSON.stringify(hashes,null,2));
const shimSource = (mode, traceFile) => `
const fs=require('node:fs');
const path=require('node:path');
const mode=${JSON.stringify(mode)};
const trace=${JSON.stringify(traceFile)};
fs.appendFileSync(trace, JSON.stringify({event:'process-start',mode})+'\\n');
let buffer='';
process.stdin.on('data',chunk=>{
 buffer+=String(chunk);
 const end=buffer.indexOf('\\n'); if(end<0)return;
 const turn=JSON.parse(buffer.slice(0,end));
 const file=path.join(turn.workspaceRoot,'file.txt');
 fs.writeFileSync(file,'revision 1\\n');
 const report={summary:'implemented',requirementClaims:[{requirementId:'R1',claim:'changed'}],findingResponses:[],unverified:[]};
 const completion={type:'completion',turnId:mode==='wrong-turn'?turn.turnId+'-wrong':turn.turnId,text:mode==='bad-report'?'not-json':JSON.stringify(report)};
 if(mode!=='missing-session')completion.sessionId=mode==='session-mismatch'?'S2':turn.sessionId;
 if(mode!=='missing-status')completion.status='completed';
 process.stdout.write(JSON.stringify(completion)+'\\n');
});
setInterval(()=>{},1000);
`;

function setupGeneric(t, mode, { wrapCapture, skipServiceStart = false, skipInner = false, wrapThreadId } = {}) {
  const traceFile = path.join(traceRoot, `${mode}-${Date.now()}-${Math.random().toString(16).slice(2)}.jsonl`);
  const f = setupAudit(t, { reviewVerdicts:["SATISFIED"] });
  f.service.createWorker = skipInner ? withoutInner : normal;
  f.service.workerConfig = { provider:"qwen", model:null, executablePath:process.execPath,
    args:["-e", shimSource(mode, traceFile)] };
  const observed=counters();
  measurements.set(traceFile,observed);
  f.service.workerConfig.probe=observed;
  const db=f.service.store.database;
  const run=f.run.bind(f);
  f.run=async()=>{
    const record=await run();
    const stored=JSON.parse(db.prepare("SELECT record_json FROM code_change_runs WHERE run_id=?").get(record.runId).record_json);
    for(const k of ["workerThread","workerTurnId","stage","worker","workerTurns","candidate"])
      assert.deepEqual(stored[k],record[k],k);
    observed.persistedStage=stored.stage;
    assert.equal(observed.startCalls,skipServiceStart||skipInner?1:2);
    assert.equal(observed.sessionIdInitBranchCalls,1);
    assert.equal(observed.processSpawnCalls,1);
    assert.equal(summary(record,traceFile).processStarts,1);
    assert.equal(observed.submitted.length,1);
    assert.equal(observed.submitted[0].turnId,record.workerTurnId);
    if(mode==="thread-persistence-omitted"){
      assert.equal(observed.workerThreadSqlRowWrites,0);
    } else {
      assert.equal(observed.submitted[0].sessionId,stored.workerThread);
      assert.equal(observed.workerThreadSaveTransactions,1);
      const ops=observed.sql.map(e=>e.table??e.op);
      const firstWrite=ops.indexOf("BEGIN IMMEDIATE");
      assert.ok(firstWrite>=0);
      const tail=ops.slice(firstWrite+4);
      for(const reads of [ops.slice(0,firstWrite),tail]){
        for(let i=0;i<reads.length;i+=2) assert.deepEqual(reads.slice(i,i+2),["BEGIN","ROLLBACK"]);
      }
      observed.readProbes={before:firstWrite/2,after:tail.length/2};
      assert.deepEqual(ops.slice(firstWrite,firstWrite+4),["BEGIN IMMEDIATE","code_change_runs","code_change_history","COMMIT"]);
      assert.deepEqual(observed.sql.filter(e=>e.table).map(e=>e.changes),[1,1]);
      assert.equal(observed.workerThreadSqlRowWrites,2);
    }
    fs.writeFileSync(path.join(traceRoot,mode+"-metrics.json"),JSON.stringify(observed,null,2));
    return record;
  };
  const actual = f.service.createWorker;
  f.service.createWorker = async (args) => {
    const capture=args.workspace.capture.bind(args.workspace);
    args.workspace.capture=(options)=>{observed.workspaceCaptureCalls++;return capture(options);};
    const worker = await actual({ ...args,
      persistThreadId: async value=>{observed.persistThreadCalls++;const save=async v=>{observed.persistThreadWrites++;return measureThreadSave(db,observed,()=>args.persistThreadId(v));};return wrapThreadId ? wrapThreadId(value,save) : save(value);},
      persistCapture: async value=>{observed.persistCaptureCalls++;observed.captureThread=value.threadId;return wrapCapture ? wrapCapture(value,args.persistCapture) : args.persistCapture(value);} });
    return skipServiceStart ? { ...worker, start:async()=>({skippedOuterServiceStart:true}) } : worker;
  };
  return { f, traceFile, observed };
}

function summary(run, traceFile) {
  return { metrics:measurements.get(traceFile),provider:run.worker?.provider ?? run.workerTurns?.at(-1)?.provider ?? "qwen",
    workerThread:run.workerThread ?? null, workerSessionId:run.worker?.sessionId ?? null,
    workerTurnId:run.workerTurnId ?? null, workerTurns:run.workerTurns?.map(x=>({turnId:x.turnId,sessionId:x.sessionId,status:x.status})) ?? [],
    captureSaved:Boolean(run.capture), candidateId:run.candidate?.candidateId ?? null,
    stage:run.stage,error:run.error ?? null, terminationReason:run.terminationReason ?? null,
    processStarts:fs.existsSync(traceFile)?fs.readFileSync(traceFile,"utf8").trim().split(/\r?\n/u).length:0 };
}

test("T01 Generic normal completion persists S1 capture and candidate", async t => {
  const { f, traceFile, observed } = setupGeneric(t,"normal");
  const run=await f.run();
  assert.ok(run.capture); assert.ok(run.candidate?.candidateId);
  assert.equal(run.workerThread,run.worker.sessionId);
  assert.equal(run.worker.sessionId,run.workerTurns.at(-1).sessionId);
  fs.writeFileSync(path.join(traceRoot,"T01.json"),JSON.stringify({ ...summary(run,traceFile),...observed },null,2));
});

test("T02 Generic completion session S2 is accepted for submitted S1 and remains internally split", async t => {
  const { f, traceFile, observed } = setupGeneric(t,"session-mismatch");
  const run=await f.run();
  assert.ok(run.capture); assert.ok(run.candidate?.candidateId);
  assert.notEqual(run.workerThread,run.worker.sessionId);
  assert.equal(run.worker.sessionId,run.workerTurns.at(-1).sessionId);
  assert.equal(observed.captureThread,"S2");
  assert.equal(observed.received[0].turnId,observed.submitted[0].turnId);
  fs.writeFileSync(path.join(traceRoot,"T02.json"),JSON.stringify({ ...summary(run,traceFile),...observed },null,2));
});

test("T03 normal Generic run after mismatch remains S1-consistent", async t => {
  const { f, traceFile } = setupGeneric(t,"normal-after-mismatch");
  const run=await f.run();
  assert.ok(run.candidate?.candidateId);
  assert.equal(run.workerThread,run.worker.sessionId);
  assert.equal(run.worker.sessionId,run.workerTurns.at(-1).sessionId);
  fs.writeFileSync(path.join(traceRoot,"T03.json"),JSON.stringify(summary(run,traceFile),null,2));
});

test("T04 Codex capture adapter rejects a changed completion thread before capture", async () => {
  let captures=0,persisted=0;
  const session={externalSessionId:"S1",async start(){return{threadId:"S1"};},async submitTurn(){return{turnId:"T1",completion:Promise.resolve({threadId:"S2",turnId:"T1",status:"completed",text:"ok"})};}};
  const worker=bindCodeChangeCapture({session,workspace:{capture(){captures++;return{};}},persistCapture:async()=>{persisted++;},close:async()=>{}});
  const handle=await worker.submitTurn({text:"fixture"});
  await assert.rejects(handle.completion,/does not match/u);
  assert.deepEqual({captures,persisted},{captures:0,persisted:0});
  fs.writeFileSync(path.join(traceRoot,"T04.json"),JSON.stringify({provider:"codex",submittedSessionId:"S1",completionSessionId:"S2",turnId:"T1",captures,persisted}));
});

test("T05 Generic missing completion sessionId falls back to submitted S1", async t => {
  const { f, traceFile } = setupGeneric(t,"missing-session"); const run=await f.run();
  assert.ok(run.candidate?.candidateId); assert.equal(run.workerThread,run.worker.sessionId);
  fs.writeFileSync(path.join(traceRoot,"T05.json"),JSON.stringify(summary(run,traceFile),null,2));
});

test("T06 Generic missing completion status is normalized to completed", async t => {
  const { f, traceFile } = setupGeneric(t,"missing-status"); const run=await f.run();
  assert.ok(run.candidate?.candidateId); assert.equal(run.workerTurns.at(-1).status,"completed");
  fs.writeFileSync(path.join(traceRoot,"T06.json"),JSON.stringify(summary(run,traceFile),null,2));
});

test("T07 wrong-turn completion is ignored, bounded by timeout, and leaves no candidate", async t => {
  const { f, traceFile } = setupGeneric(t,"wrong-turn"); const run=await f.run();
  assert.equal(run.candidate,null); assert.equal(run.stage,"RECOVERY_REQUIRED");
  assert.equal(run.capture,null);
  fs.writeFileSync(path.join(traceRoot,"T07.json"),JSON.stringify(summary(run,traceFile),null,2));
});

test("T08 validly captured work with invalid report persists capture but no candidate", async t => {
  const { f, traceFile } = setupGeneric(t,"bad-report"); const run=await f.run();
  assert.ok(run.capture); assert.equal(run.candidate,null); assert.equal(run.stage,"RECOVERY_REQUIRED");
  fs.writeFileSync(path.join(traceRoot,"T08.json"),JSON.stringify(summary(run,traceFile),null,2));
});

test("T10 registry callback threadId omission does not change service persistence", async t => {
  const observations=[];
  const { f, traceFile } = setupGeneric(t,"normal-thread-omitted",{wrapCapture:async(value,next)=>{
    observations.push({receivedThreadId:value.threadId,turnId:value.turnId});
    const {threadId,...withoutThreadId}=value;
    await next(withoutThreadId);
  }});
  const run=await f.run();
  assert.deepEqual(observations.map(o=>o.receivedThreadId),[run.worker.sessionId]);
  assert.ok(run.capture); assert.ok(run.candidate?.candidateId);
  assert.equal(run.workerThread,run.worker.sessionId);
  fs.writeFileSync(path.join(traceRoot,"T10.json"),JSON.stringify({ ...summary(run,traceFile),callback:observations },null,2));
});

test("T09 removing the outer service start keeps one process, one session persistence, and one capture", async t => {
  let persistThreadCalls=0,persistCaptureCalls=0;
  const { f, traceFile, observed } = setupGeneric(t,"skip-outer-start",{
    skipServiceStart:true,
    wrapThreadId:async(value,next)=>{persistThreadCalls++;await next(value);},
    wrapCapture:async(value,next)=>{persistCaptureCalls++;await next(value);},
  });
  const run=await f.run();
  assert.equal(persistThreadCalls,1); assert.equal(persistCaptureCalls,1);
  assert.equal(JSON.parse(fs.readFileSync(traceFile,"utf8")).event,"process-start");
  assert.ok(run.capture); assert.ok(run.candidate?.candidateId);
  fs.writeFileSync(path.join(traceRoot,"T09.json"),JSON.stringify({ ...summary(run,traceFile),...observed,
    variant:"isolated service wrapper skips first start()",persistThreadCalls,persistCaptureCalls },null,2));
});

test("T09b removing thread persistence leaves a candidate but loses workerThread correlation", async t => {
  const { f, traceFile, observed } = setupGeneric(t,"thread-persistence-omitted",{
    wrapThreadId:async()=>undefined,
  });
  const run=await f.run();
  assert.equal(run.workerThread ?? null,null);
  assert.ok(run.worker?.sessionId); assert.ok(run.candidate?.candidateId);
  assert.equal(observed.persistThreadCalls,1); assert.equal(observed.persistThreadWrites,0);
  fs.writeFileSync(path.join(traceRoot,"T09b.json"),JSON.stringify({ ...summary(run,traceFile),...observed,
    variant:"registry still starts and submits but persistence callback no-ops" },null,2));
});

test("T09c skip only registry start and persist externalSessionId",async t=>{
  const {f,observed,traceFile}=setupGeneric(t,"skip-inner-start",{skipInner:true});
  const run=await f.run();
  assert.ok(run.candidate?.candidateId);
  assert.equal(observed.persistThreadCalls,1);
  assert.equal(observed.persistCaptureCalls,1);
  assert.equal(run.workerThread,run.worker.sessionId);
  fs.writeFileSync(path.join(traceRoot,"T09c.json"),JSON.stringify({...summary(run,traceFile),...observed},null,2));
});

test("T10b changing only the callback thread leaves stored worker identity intact",async t=>{
  const {f,observed,traceFile}=setupGeneric(t,"changed-callback",{wrapCapture:(value,next)=>next({...value,threadId:"S3"})});
  const run=await f.run();
  assert.equal(observed.captureThread,run.workerThread);
  assert.notEqual(run.workerThread,"S3");
  assert.equal(run.worker.sessionId,run.workerThread);
  assert.ok(run.candidate?.candidateId);
  fs.writeFileSync(path.join(traceRoot,"T10b.json"),JSON.stringify({...summary(run,traceFile),...observed},null,2));
});

test("T03b same Generic instance carries the adopted session into its next turn", {timeout:15000},async t=>{
  const probe=counters();
  const child=[
    'const lines=require("node:readline").createInterface({input:process.stdin});let i=0;',
    'lines.on("line",line=>{const x=JSON.parse(line);console.log(JSON.stringify({',
    'type:"completion",turnId:x.turnId,sessionId:++i===1?"S2":x.sessionId,status:"completed",text:"ok"}))});'
  ].join("");
  const worker=await createGenericJsonlWorker({provider:"qwen",workspaceRoot:traceRoot,
    executablePath:process.execPath,args:["-e",child],probe});
  t.after(()=>worker.close());
  const first=await worker.start();
  for(const text of ["first","second"]){
    const {turnId,completion}=await worker.submitTurn({text});
    const value=await completion;
    assert.equal(value.turnId,turnId);
    assert.equal(value.sessionId,"S2");
  }
  assert.notEqual(first.sessionId,"S2");
  assert.equal(probe.processSpawnCalls,1);
  assert.equal(probe.sessionIdInitBranchCalls,1);
  assert.notEqual(probe.submitted[0].turnId,probe.submitted[1].turnId);
  assert.deepEqual(probe.submitted.map(x=>x.sessionId),[first.sessionId,"S2"]);
  fs.writeFileSync(path.join(traceRoot,"T03b.json"),JSON.stringify(probe,null,2));
});
