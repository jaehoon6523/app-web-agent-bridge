import assert from "node:assert/strict";
import { format } from "../../src/diagnostics/outcome/output.js";
// Ordinals alone repeat across fixture executions. Require the original delivery identity too.
// null means attribution is unavailable, false means a matched save lacks a receipt.
export function savedBrowserReceipt(ledger, submission) {
  if (!submission || submission.name !== "submit") return null;
  const {runId,role,turn,turnId,session,conversation}=submission;
  if (![runId,role,turnId,session,conversation].every(value=>typeof value==="string" && value.trim())
    || ledger.runId!==runId || !Number.isSafeInteger(turn) || turn<1 || !Array.isArray(ledger.turns)) return null;
  const matches=ledger.turns.filter(row=>row.receipt==="RESPONSE_SAVED" && row.runId===runId
    && row.role===role && row.turn===turn && row.turnId===turnId && row.session===session && row.conversation===conversation);
  if(matches.length!==1) return null;
  const saved=matches[0];
  if(saved.browser===false && saved.browserTurn===null && saved.browserDeliveryId===null) return false;
  return saved.browser===true && saved.browserTurn===turn && saved.browserDeliveryId===turnId ? true : null;
}

export function validateRaw(data) {
  const {lines,journal,reports,mode,calls}=data;
  assert.ok(journal.length);
  assert.doesNotMatch(JSON.stringify([lines,journal]),/SYNTHETIC_SECRET|privateResponseRef|https?:\/\//u);
  const parsed=lines.map(line=>{
    assert.doesNotMatch(line,/[\r\n\u2028\u2029]/u);
    const m=/^\[(TRACE|DEBUG|INFO|WARN|ERROR)\] \[([^\s\]]+)\] (\S+) chain=(\S+) trace_id=(\S+) process_id=(\S+) seq=(\d+) event_id=(\S+) step_id=(\S+) parent_step_id=(\S+) ts=(\S+)/u.exec(line);
    assert.ok(m);
    assert.equal(m[8],m[6]+":"+m[7]);
    return {level:m[1],event:m[3],pid:m[6],id:m[8],line};
  });
  const processes=new Set(journal.map(e=>e.processId));
  assert.ok(parsed.every(l=>processes.has(l.pid)));
  const results=[];
  for(const pid of processes) {
    const events=journal.filter(e=>e.processId===pid);
    const consoleEvents=parsed.filter(l=>l.pid===pid);
    const report=reports.find(r=>r.processId===pid);
    const end=events.at(-1);
    const root=events[0];
    assert.equal(root.parentStepId,null);
    assert.equal(end.stepId,root.stepId);
    assert.equal(end.event,"BridgeRun종료");
    assert.equal(consoleEvents.filter(l=>l.event===end.event).length,1);
    const nodes=new Map();
    function visit(node,parent){
      assert.equal(node.parentStepId,parent);
      assert.ok(!nodes.has(node.stepId));
      nodes.set(node.stepId,node);
      if(node.causeStepId)assert.ok(node.children.some(c=>c.stepId===node.causeStepId && c.failure===node.failure));
      node.children.forEach(c=>visit(c,node.stepId));
    }
    if(report) {
      visit(report.root,null);
      assert.equal(report.state,end.values.state);
      assert.equal(report.executionStatus,end.values.execution_status);
      assert.equal(report.unresolved.length,end.values.unresolved_count);
    }
    let links=0;
    for(const [i,e] of events.entries()){
      assert.equal(e.seq,i+1);
      assert.equal(e.eventId,pid+":"+(i+1));
      assert.equal(e.traceId,root.traceId);
      if(mode==="RELEASE")assert.notEqual(e.level,"TRACE");
      const n=nodes.get(e.stepId);
      if(report){
        assert.ok(n);
        assert.equal(e.parentStepId,n.parentStepId);
        const path=[];
        for(let p=nodes.get(n.parentStepId);p;p=nodes.get(p.parentStepId))path.unshift(p.name);
        assert.equal(e.chain,path.join(">")||"-");
      }
      if(e.values.cause_step_id){
        const child=events.find(child=>child.stepId===e.values.cause_step_id && child.values.code===e.values.code);
        assert.ok(child);
        assert.equal(child.parentStepId,e.stepId);
        if(n) {
          assert.equal(e.values.cause_step_id,n.causeStepId);
          assert.equal(e.values.code,n.failure);
        }
        links++;
      }
    }
    if(report)assert.equal(links,[...nodes.values()].filter(n=>n.causeStepId).length);
    const mid=events.slice(0,-1);
    const warnings=mid.filter(e=>["ERROR","WARN"].includes(e.level));
    const diagnostic=consoleEvents.find(l=>l.event==="저널종료기록실패");
    const detail=warnings.length || end.values.state!=="SUCCESS" || diagnostic || end.values.mismatch;
    const stream=mid.some(e=>e.event==="로그버퍼한도도달");
    const release=stream?"STREAM":end.values.state==="FAIL"?"FILTER":detail?"DETAIL":"ONE";
    const wanted=mode==="DEBUG"||stream?mid:release==="ONE"?[]:release==="FILTER"?warnings:mid;
    const actual=consoleEvents.slice(0,-1).filter(l=>l!==diagnostic);
    assert.deepEqual(actual.map(l=>l.line),wanted.map(format));
    const summary=structuredClone(end);
    if(diagnostic) {
      assert.equal(consoleEvents.at(-2),diagnostic);
      assert.equal(report.journalStatus,"FAILED");
      assert.equal(diagnostic.id,end.eventId);
      summary.values.journal_status="FAILED";
      summary.values.warning=true;
    }
    assert.equal(consoleEvents.at(-1).line,format(summary));
    const count=name=>calls.filter(c=>c.name===name).length;
    assert.equal(count("apply"),0);
    if(mid.some(e=>e.event==="OWNER_REJECTED"))assert.equal(count("ack"),0);
    if(mid.some(e=>e.event==="지문생성실패")){
      assert.equal(links,3);
      for(const name of ["ack","critic","todo","resend","save"])assert.equal(count(name),0);
    }
    results.push({release,links,releaseLines:consoleEvents.length,summaryCount:consoleEvents.filter(l=>l.event===end.event).length,
      releaseInfoDebug:actual.filter(l=>["INFO","DEBUG"].includes(l.level)).length,
      missingDetail:mid.filter(e=>!actual.some(l=>l.id===e.eventId)).length});
  }
  return results;
}
