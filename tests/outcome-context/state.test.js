import test from "node:test";
import assert from "node:assert/strict";
import { aggregate } from "../../src/diagnostics/outcome/state.js";

test("T03 exhaustive self and ordered child pairs", () => {
  const variants = ["SUCCESS","PARTIAL","PENDING","DOMAIN","DEFECT"].flatMap(s =>
    [true,false].map(critical => ({critical, state:["DOMAIN","DEFECT"].includes(s) ? "FAIL" : s, failureKind:s})));
  for (const self of ["OK","FAIL","PENDING"]) for (const first of variants) for (const last of variants) {
    const children = [first,last].map((c,i) => ({...c,stepId:String(i)}));
    const scores = children.map(c => c.state === "PENDING" ? 3 : c.state === "SUCCESS" ? 0 : c.state === "FAIL" && c.critical ? 2 : 1);
    const expected = self === "OK" ? ["SUCCESS","PARTIAL","FAIL","PENDING"][Math.max(...scores)] : self;
    const result = aggregate(self,"DOMAIN",children);
    assert.equal(result.state,expected);
    if (expected === "FAIL") {
      const index = children.findIndex(c => c.critical && c.failureKind === "DEFECT");
      assert.equal(result.failureKind,self === "FAIL" || index < 0 ? "DOMAIN" : "DEFECT");
      if (self === "OK") assert.equal(result.causeStepId,String(index < 0 ? scores.indexOf(2) : index));
    }
  }
});
