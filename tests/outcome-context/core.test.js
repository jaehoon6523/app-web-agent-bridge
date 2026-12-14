import test from "node:test";
import assert from "node:assert/strict";
import {createLogger,ok,unknown,definite} from "../../src/diagnostics/outcome/context.js";
import {project} from "../../src/diagnostics/outcome/bridge-adapter.js";
import {exercise,capture} from "./fixture.js";

const defect=()=>definite("CHILD_DEFECT",{},{kind:"DEFECT"});
const scenarios={
  async C01(c){c.log("INFO","PASS");await c.step("export",()=>definite("EXPORT_FAILED"),{critical:false});return ok();},
  async C02(c){c.log("INFO","PASS");await c.step("export",()=>definite("EXPORT_DEFECT",{},{kind:"DEFECT"}),{critical:false});return ok();},
  async C03(c){await c.step("child",defect);c.log("WARN","DOMAIN");return definite("DOMAIN");},
  async C04(c){await c.step("child",defect);await c.step("other",()=>unknown("REMOTE_UNKNOWN"));return ok();},
  async C05(c){await c.step("other",()=>unknown("REMOTE_UNKNOWN"));c.log("WARN","DOMAIN");return definite("DOMAIN");},
  C06(c){c.log("ERROR","DIAGNOSTIC");return ok();},
  C07(c,err){throw err;},
  async C08(c){await c.step("broken",()=>undefined);return ok();},
  C09(c){const id=c.markPending("REMOTE_UNKNOWN");c.resolvePending(id,ok(),"evidence");return ok();},
  C10(c){c.log("INFO","DIFF");c.log("DEBUG","overflow");c.log("WARN","DOMAIN");return definite("DOMAIN");},
  C11(c){c.log("INFO","PASS");return ok();},
  C12(c){c.log("INFO","PASS");c.markMismatch("MISMATCH");return ok();}
};
for(const [id,scenario] of Object.entries(scenarios))test(id,()=>exercise(id,async({core,run,data})=>{
  const err=new TypeError();
  if(id==="C07"||id==="C08"){
    await assert.rejects(run(()=>scenario(core,err)),cause=>{
      data.ledger.sameError=cause===err;
      return id==="C07"?cause===err:cause.constructor.name==="Contract";
    });
  }else{
    const report=await run(()=>scenario(core));
    assert.equal(report.executionStatus,"RETURNED");
    if(id==="C05")assert.equal(report.root.self,"FAIL");
    if(id==="C09")assert.equal(report.root.reconciled.length,1);
    if(id==="C11")assert.equal(report.journalStatus,"FAILED");
  }
},{failFlush:id==="C11",config:id==="C10"?{maxBufferedEvents:2}:{}}));
test("C13 T02 cross-process barrier",()=>exercise("C13",async({core,run,data})=>{
  const gates=Array.from({length:4},()=>Promise.withResolvers());
  let started=0;
  function process(index){
    return run(async()=>{
      const children=["LEFT","RIGHT"].map((side,i)=>core.step("peer",async()=>{
        const before=core.getContext();
        started++;
        await gates[i*2+index].promise;
        assert.deepEqual(core.getContext(),before);
        core.log("INFO",side);
        return ok();
      }));
      await Promise.all(children);
      return ok();
    });
  }
  const both=Promise.all([process(0),process(1)]);
  assert.equal(started,4);
  for(const gate of gates){gate.resolve();await new Promise(resolve=>setImmediate(resolve));}
  const reports=await both;
  assert.equal(new Set(reports.flatMap(r=>r.root.children.map(n=>n.stepId))).size,4);
  const observed=data.journal.filter(e=>["LEFT","RIGHT"].includes(e.event));
  assert.deepEqual(observed.map(e=>e.event),["LEFT","LEFT","RIGHT","RIGHT"]);
  assert.notEqual(observed[0].processId,observed[1].processId);
  data.ledger.mixed=observed.filter((e,i)=>e.stepId!==reports[i%2].root.children[Math.floor(i/2)].stepId).length;
}));
test("C14 T12 projection",()=>exercise("C14",async({core,run,data})=>{
  let getters=0;
  const input={get bytes(){getters++;return 1;},rawText:"SYNTHETIC_SECRET",path:"/synthetic/SYNTHETIC_SECRET",
    nested:{password:"SYNTHETIC_SECRET"},role:"JUDGE",runId:"SYNTHETIC_SECRET\n"};
  await run(()=>{core.log("INFO","PROJECTED",{values:project(input)});return ok();});
  data.ledger.getters=getters;
  data.ledger.leaks=JSON.stringify([data.lines,data.journal]).split("SYNTHETIC_SECRET").length-1;
  assert.equal(getters+data.ledger.leaks,0);
}));
test("T01 T05 T06 T07 T15 obligations and scope",async()=>{
  const {core,run,data}=capture("DEBUG");
  const a=await run(async()=>{
    const id=core.markPending("X");
    core.deferReconcile(id,{owner:"ops",reason:"timeout"});
    await core.step("x",async()=>{
      assert.throws(()=>core.resolvePending(id,ok(),"x"));
      await core.step("x",()=>definite("D"));return ok();
    });
    return unknown("X");
  });
  assert.equal(a.root.children[0].children[0].state,"FAIL");
  assert.equal(a.unresolved.length,1);
  assert.equal(a.unresolved[0].owner,"ops");
  const old=JSON.stringify(a);
  const b=await run(()=>ok(),{related:{processId:a.processId}});
  assert.notEqual(a.processId,b.processId);
  assert.equal(data.journal.at(-1).related.processId,a.processId);
  assert.equal(JSON.stringify(a),old);
  await assert.rejects(run(()=>{
    const id=core.markPending("x");core.markPending("x");
    assert.throws(()=>core.resolvePending(id,ok(),""));
    core.resolvePending(id,definite("D"),"ev");
    assert.throws(()=>core.resolvePending(id,ok(),"ev"));
    return ok();
  }));
  assert.equal(data.journal.at(-1).values.unresolved_count,1);
});
test("T08 T14 detached child and original exception",async()=>{
  const {core,run,data}=capture("DEBUG");
  const err=new Error();
  await assert.rejects(run(async()=>{await core.step("a",()=>{throw err;});}),e=>e===err);
  assert.equal(data.journal.at(-1).values.unresolved_count,1);
  const gate=Promise.withResolvers();
  let late;
  const broken=run(()=>{
    core.step("child",async()=>{await gate.promise;return ok();});
    late=new Promise(resolve=>setImmediate(()=>{assert.throws(()=>core.log("INFO","late"));resolve();}));
    return ok();
  });
  await late;gate.resolve();await assert.rejects(broken);
  assert.equal(core.getContext(),null);
  assert.throws(()=>core.log("INFO","outside"));
  assert.equal((await run(()=>ok())).state,"SUCCESS");
});
test("T19 invalid data and context",async()=>{
  for(const opts of [{mode:"unknown"},{maxBufferedBytes:0},{journalRequired:true}])assert.throws(()=>createLogger(opts));
  const {core,run}=capture("DEBUG");
  const cycle={};cycle.self=cycle;
  for(const values of [{state:1},{a:1n},{a:()=>{}},cycle,{owner:1}])
    await assert.rejects(run(()=>{core.log("INFO","x",{values});return ok();},{correlation:{owner:2}}));
  await assert.rejects(run(()=>core.step("x",()=>ok(),{correlation:{owner:3}}),{correlation:{owner:2}}));
});
