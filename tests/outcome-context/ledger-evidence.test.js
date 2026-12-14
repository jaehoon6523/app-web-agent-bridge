import test from "node:test";
import assert from "node:assert/strict";
import { createBridgeObserver } from "../../src/diagnostics/outcome/bridge-adapter.js";

test("audit requires a PASS review for the current candidate in the saved run", async () => {
  const reports = [], lines = [];
  const observer = createBridgeObserver({mode:"RELEASE", onReport:r=>reports.push(r), output:line=>lines.push(line)});
  const run = {
    runId:"run", stage:"AWAITING_APPLY", auditResult:"PASS", candidate:{candidateId:"current"},
    reviews:[{candidateId:"old",decision:"PASS"}],
  };
  const completion = {returned:true};
  const checks = [
    [()=>{ throw new Error("fixture ledger read failed"); },"PENDING","RUN_LEDGER_UNAVAILABLE"],
    [()=>run,"PENDING","RUN_OUTCOME_UNCONFIRMED"],
    [()=>({...run,stage:"RECOVERY_REQUIRED"}),"PENDING","RECOVERY_REQUIRED"],
    [()=>({...run,stage:"REWORK"}),"PENDING","REWORK"],
    [()=>({...run,reviews:[{candidateId:"current",decision:"PASS"}]}),"SUCCESS",null],
  ];
  for (const [readRun,state,reason] of checks) {
    lines.length=0;
    assert.equal(await observer.observeAudit("run",()=>completion,readRun),completion);
    assert.equal(reports.at(-1).state,state);
    assert.equal(reports.at(-1).journalStatus,"NOT_CONFIGURED");
    assert.ok(lines.at(-1).includes("journal_status=NOT_CONFIGURED"));
    if (reason) assert.ok(lines.some(line=>line.startsWith("[WARN]") && line.includes(reason)));
    else assert.equal(lines.length,1);
  }
});
