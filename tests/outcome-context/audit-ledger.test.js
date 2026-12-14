import assert from "node:assert/strict";
import test from "node:test";
import { exercise } from "./fixture.js";
import { audit } from "./audit-fixture.js";

test("real audit repairs format before PASS",t=>exercise("audit-repaired",f=>audit(t,f,"corrected"),{},true));

for (const fault of ["hold","limit"]) {
  test("ledger " + fault + " retains RELEASE evidence", t=>exercise("ledger-"+fault,async fixture=>{
    await audit(t,fixture,fault);
    if (!fixture.observer) return;
    const [report]=fixture.data.reports;
    assert.ok(report);
    assert.notEqual(report.state,"SUCCESS");
    assert.ok(fixture.data.lines.length>1);
    const reason=fault === "limit" ? "ITERATION_LIMIT" : "REPORT_REPAIR_LIMIT";
    assert.ok(fixture.data.lines.some(line=>line.startsWith("[WARN]") && line.includes(reason)));
  },{},true));
}
