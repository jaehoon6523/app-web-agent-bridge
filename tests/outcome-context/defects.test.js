import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { ok, definite } from "../../src/diagnostics/outcome/context.js";
import { exercise } from "./fixture.js";
const defect=(code,values)=>definite(code,values,{kind:"DEFECT"});
const producer=changed=>changed?{content:"synthetic response"}:{rawText:"synthetic response"};
function fingerprint(result){
  const value=result.rawText;
  if(typeof value!=="string")return defect("RESPONSE_CONTRACT_MISMATCH",{expected:"string",actual:typeof value,dependency:"result.rawText"});
  return ok(createHash("sha256").update(value).digest("hex"));
}
async function pipeline({run,core,spy,data},changed){
  const report=await run(async()=>{
    const patch=Buffer.from("synthetic");
    await core.step("Diff",()=>ok(undefined,{bytes:patch.length}));
    const judge=await core.step("Judge검토",async()=>{
      const response=await core.step("응답수집",()=>ok(producer(changed),{count:1}));
      const saved=await core.step("응답저장",async()=>{
        const hash=await core.step("지문생성",()=>fingerprint(response.value));
        if(hash.state==="SUCCESS"){spy("save");data.ledger.sha=hash.value;}
        return ok();
      });
      if(saved.state==="SUCCESS")spy("ack");
      return ok();
    },{scope:"judge"});
    if(judge.state==="SUCCESS"){spy("critic");spy("todo");}
    return ok();
  });
  assert.equal(report.executionStatus,"RETURNED");
  if(changed){
    assert.equal(report.state,"FAIL");
    assert.deepEqual(data.calls,[]);
    assert.equal(report.root.children[1].children[1].children[0].failure,"RESPONSE_CONTRACT_MISMATCH");
    assert.ok(data.journal.some(e=>e.event==="Diff성공" && e.values.bytes>0));
    if(data.mode==="RELEASE"){
      assert.equal(data.lines.length,4);
      assert.ok(data.lines.every(l=>l.startsWith("[ERROR]")));
      assert.match(data.lines[0],/expected=string actual=undefined dependency=result.rawText/u);
    }
  }else{
    assert.equal(report.hasError,false);
    assert.equal(data.ledger.sha,createHash("sha256").update("synthetic response").digest("hex"));
  }
}
test("D01 T22 changed producer",()=>exercise("D01",f=>pipeline(f,true)));
test("T22 unchanged producer",()=>exercise("control",f=>pipeline(f,false)));
function inspect(row){
  if(row.state==="ACKNOWLEDGED"&&!row.saved)return defect("ACK_WITHOUT_SAVE");
  if(row.owner!==row.source)return defect("CROSS_RUN_COMMITTED");
  return ok();
}
for(const [id,row] of [["D02",{state:"ACKNOWLEDGED",saved:false}],["D03",{state:"ACKNOWLEDGED",saved:true,owner:"B",source:"A"}]]){
  test(id+" T24",()=>exercise(id,async({run,core,data})=>{
    data.ledger=row;
    const result=await run(async()=>{await core.step("검사",()=>inspect(row));return ok();});
    assert.equal(result.root.failureKind,"DEFECT");
  }));
}
