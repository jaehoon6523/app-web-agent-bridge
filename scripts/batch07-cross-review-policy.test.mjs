import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { crossReviewAction } from "./batch07-cross-review-policy.js";

test("an existing same-source review is read only", () => {
  assert.equal(crossReviewAction({ existingRun:{ runId:"plain_existing" }, preflightPassed:true, apiReady:true }), "READ_EXISTING");
});

test("ambiguous or submitted attempts can only be looked up", () => {
  for (const requestState of ["SENT", "UNKNOWN", "ACK_PENDING"]) {
    assert.equal(crossReviewAction({ requestState, preflightPassed:true, apiReady:true }), "LOOKUP_ONLY");
  }
});

test("candidate API readiness gates any submit decision", async () => {
  const candidateRoot = process.env.B07_CANDIDATE_ROOT;
  assert.ok(candidateRoot, "test must inspect the isolated candidate copy");
  const server = await readFile(`${candidateRoot}/src/server.js`, "utf8");
  const apiReady = server.includes('app.post("/api/plain-worker-loop/tab-preflight"')
    && server.includes('app.post("/api/plain-worker-loop/:runId/cross-review"')
    && server.includes('app.get("/api/plain-worker-loop/:runId/cross-review-source"')
    && server.includes("readPlainCrossReviewSource");
  assert.equal(crossReviewAction({ preflightPassed:true, apiReady }), apiReady ? "SUBMIT_ONCE" : "BLOCK_API_NOT_READY");
});

test("a sent attempt with an unknown result is never sent twice", () => {
  let sends = 0;
  const first = crossReviewAction({ requestState:"NOT_SENT", preflightPassed:true, apiReady:true });
  if (first === "SUBMIT_ONCE") sends++;
  const afterUnknown = crossReviewAction({ requestState:"UNKNOWN", preflightPassed:true, apiReady:true });
  assert.equal(afterUnknown, "LOOKUP_ONLY");
  assert.equal(sends, 1);
});

test("failed preflight or unavailable API blocks a fresh submit", () => {
  assert.equal(crossReviewAction({ preflightPassed:false, apiReady:true }), "BLOCK_PREFLIGHT");
  assert.equal(crossReviewAction({ preflightPassed:true, apiReady:false }), "BLOCK_API_NOT_READY");
});
