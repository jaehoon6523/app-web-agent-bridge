import test from "node:test";
import assert from "node:assert/strict";
import { createLogger,ok,definite } from "../../src/diagnostics/outcome/context.js";
import { createBridgeObserver } from "../../src/diagnostics/outcome/bridge-adapter.js";
import {capture} from "./fixture.js";

test("T09 T10 T12 TRACE, snapshot, escaping and redaction",async()=>{
  for(const mode of ["DEBUG","RELEASE"]){
    const {data,core,run}=capture(mode);
    const values={text:"one\ntwo",nested:{card_number:"synthetic"}};
    await run(()=>{
      core.log("TRACE","detail");
      core.log("INFO","saved",{values});
      assert.equal(data.lines.length,mode==="DEBUG"?3:0);
      values.text="changed";return ok();
    });
    assert.equal(data.lines.length,mode==="DEBUG"?4:1);
    assert.equal(data.journal.length,mode==="DEBUG"?4:3);
    const stored=data.journal.at(-2).values;
    assert.equal(stored.text,"one\ntwo");
    assert.equal(stored.nested.card_number,"[REDACTED]");
    assert.ok(data.lines.every(l=>!l.includes("\n")));
  }
});
test("T11 exact UTF8 and event thresholds",async()=>{
  async function sample(config){
    const f=capture("RELEASE",{config});
    await f.run(()=>{f.core.log("INFO","한글",{values:{text:"안녕"}});return ok();});
    return f.data;
  }
  const normal=await sample({});
  const bytes=normal.journal.slice(0,-1).reduce((n,e)=>n+Buffer.byteLength(JSON.stringify(e)),0);
  for(const delta of [-1,0,1]){
    for(const config of [{maxBufferedEvents:2+delta},{maxBufferedBytes:bytes+delta}]){
      const data=await sample(config);
      assert.equal(data.reports[0].outputDegraded,delta<0);
      assert.equal(data.lines.length,delta<0?data.journal.length:1);
    }
  }
  assert.equal((await sample({maxBufferedBytes:1})).journal.filter(e=>e.event==="로그버퍼한도도달").length,1);
});
test("T13 optional and required sink errors",async()=>{
  const error=new Error();
  for(const method of ["write","flush"]){
    let flushes=0;
    const journal={write(){if(method==="write")throw new Error();},flush(){flushes++;if(method==="flush")throw new Error();}};
    const logger=createLogger({journal,journalRequired:true,output:()=>{}});
    await assert.rejects(logger.runProcess("x",()=>ok()));
    assert.equal(flushes,1);
    const optional=createLogger({journal,output:()=>{throw new Error();}});
    await assert.rejects(optional.runProcess("x",()=>{throw error;}),e=>e===error);
    const result=await optional.runProcess("x",()=>ok());
    assert.equal(result.journalStatus,"FAILED");
    assert.equal(result.outputDegraded,true);
    assert.equal(result.state,"SUCCESS");
    const calls=[];
    const observer=createBridgeObserver({mode:"RELEASE",journal,output(){throw new Error();}});
    const obj={};
    assert.equal(await observer.observe("x",()=>{calls.push(1);return obj;}),obj);
    await assert.rejects(observer.observe("x",()=>{calls.push(2);throw error;}),e=>e===error);
    assert.deepEqual(calls,[1,2]);
  }
  const f=capture("RELEASE",{failFlush:true});
  await f.run(()=>{f.core.log("INFO","before");return definite("FAILURE");});
  assert.equal(f.data.lines.length,2);
  assert.match(f.data.lines[0],/저널종료기록실패/u);
  const asyncSink=createLogger({output(){},journal:{async write(){},flush(){}}});
  assert.equal((await asyncSink.runProcess("x",()=>ok())).hasError,true);
});
test("T20 describeResult guarded",async()=>{
  const {run,data}=capture("RELEASE");
  const result=await run(()=>ok(),{describeResult:r=>{r.state="FAIL";throw new Error();}});
  assert.equal(result.result,"SUCCESS");
  assert.equal(result.hasWarning,true);
  assert.equal(data.lines.filter(l=>l.includes("BridgeRun종료")).length,1);
  assert.equal((await run(()=>ok(),{describeResult:()=>null})).hasError,true);
});
