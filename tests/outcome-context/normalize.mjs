import { readFileSync, writeFileSync } from "node:fs";
import {savedBrowserReceipt,validateRaw} from "./raw.js";
import path from "node:path";
const rawDirectory=process.env.BRIDGE_OUTCOME_RAW_DIR ?? "artifacts/outcome-raw";
import assert from "node:assert/strict";
const names={"Diff성공":"DIFF","응답수집성공":"COLLECTED","지문생성실패":"FINGERPRINT","응답저장실패":"SAVE","Judge검토실패":"JUDGE",
  복구의무확정:"RESOLVED",업무증거불일치:"MISMATCH",로그버퍼한도도달:"BUFFER_LIMIT"};
function normalize(id) {
  const read=mode=>JSON.parse(readFileSync(path.join(rawDirectory,id+"-"+mode+".json"),"utf8"));
  const raw=read("RELEASE"), debug=read("DEBUG");
  validateRaw(debug);
  const checks=validateRaw(raw);
  const {calls,ledger,journal,reports}=raw;
  const processIds=new Set(journal.map(e=>e.processId));
  const events=journal.filter(e=>e.processId===journal[0].processId);
  const end=events.pop();
  const count=name=>calls.filter(c=>c.name===name).length;
  const rows=events.filter(e=>["INFO","WARN","ERROR"].includes(e.level)).map(e=>{
    const tag=names[e.event]??e.values.code??(/^[A-Z0-9_]+$/u.test(e.event)?e.event:"OTHER");
    return e.level[0]+":"+tag;
  });
  if(raw.lines.some(l=>l.includes("] 저널종료기록실패 ")))rows.push("W:JOURNAL_FINAL_FAILED");
  const submits=calls.filter(c=>c.name==="submit"&&c.role==="JUDGE");
  const turns=ledger.turns??[];
  const result={...ledger,id,...checks[0],events:rows,state:end.values.state,level:end.level,open:end.values.unresolved_count,
    execution:end.values.execution_status,kind:reports[0]?.root.failureKind,processes:processIds.size,flush:raw.flush,
    degraded:end.values.output_degraded,mismatch:end.values.mismatch,journal:reports[0]?.journalStatus,
    bytes:events.find(e=>e.event==="DIFF")?.values.bytes,runStatus:ledger.status,sameError:ledger.sameError,
    saved:turns.filter(t=>t.receipt==="RESPONSE_SAVED").length,confirmed:turns.filter(t=>t.receipt==="ACK_CONFIRMED").length,
    browserReceipt:submits.length===1 ? savedBrowserReceipt(ledger,submits[0]) : null,sameConversation:submits.length>1&&new Set(submits.map(s=>s.conversation)).size===1,
    ledgerState:ledger.state};
  delete result.turns;
  for(const key of ["submit","worker","ack","critic","todo","resend","apply"])result[key]=count(key);
  assert.equal(result.state,debug.journal.at(-1).values.state);
  return result;
}
const rows=[];
for(const [group,total] of Object.entries({P:8,A:6,R:3,D:3,C:14})){
  for(let n=1;n<=total;n++) rows.push(normalize(group+String(n).padStart(2,"0")));
}
writeFileSync(process.env.BRIDGE_OUTCOME_ACTUAL_PATH ?? "artifacts/outcome-actual.jsonl",rows.map(row=>JSON.stringify(row)).join("\n")+"\n");
console.log("Raw console, journal and report checks:",rows.length);
