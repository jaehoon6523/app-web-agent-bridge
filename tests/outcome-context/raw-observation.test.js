import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validateRaw } from "./raw.js";
function reject(id,name,change){
  test(id+" rejects "+name,()=>{
    const raw=JSON.parse(readFileSync("artifacts/outcome-raw/"+id+"-RELEASE.json","utf8"));
    validateRaw(raw);change(raw);assert.throws(()=>validateRaw(raw),assert.AssertionError);
  });
}
for(const id of ["P02","P05"])reject(id,"summary only",r=>r.lines=r.lines.slice(-1));
reject("P01","extra warning",r=>r.journal.splice(1,0,{...r.journal[0],level:"WARN"}));
reject("D01","grandchild",r=>{
  const root=r.journal.at(-1);
  root.values.cause_step_id=r.journal.find(e=>e.event==="지문생성실패").stepId;
});
reject("D01","info",r=>r.lines.unshift(r.lines[0].replace("ERROR","INFO")));
reject("D01","lost error",r=>r.lines.shift());
reject("D01","duplicate summary",r=>r.lines.push(r.lines.at(-1)));
reject("C13","foreign parent",r=>r.journal.find(e=>e.parentStepId).parentStepId="foreign");
reject("C13","duplicate seq",r=>r.journal.at(-1).seq=1);
reject("C14","secret",r=>r.lines[0]+=" SYNTHETIC_SECRET");
reject("C14","newline",r=>r.lines[0]+="\n");
for(const id of ["P04","R03"])reject(id,"ack",r=>r.calls.push({name:"ack"}));
