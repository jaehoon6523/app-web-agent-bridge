import assert from "node:assert/strict";
import test from "node:test";
import { classifyLiveTodoApproval } from "../src/domain/plain-todo-ledger.js";

const first = {todoId:"123e4567-e89b-42d3-a456-426614174000", title:"Audit marker"};
const second = {todoId:"223e4567-e89b-42d3-a456-426614174000", title:"Preserve unrelated files"};

test("an exact TODO ID heading owns its following standalone verdict", () => {
  assert.equal(classifyLiveTodoApproval(`### TODO ${first.todoId} — ${first.title}\nApproved.`, first), "APPROVED");
  assert.equal(classifyLiveTodoApproval(`### ${first.title} · ${first.todoId}\nApproved.`, first), "APPROVED");
});

test("the existing same-sentence ID or title verdict format remains supported", () => {
  assert.equal(classifyLiveTodoApproval(`TODO ${first.todoId}: approved.`, first), "APPROVED");
  assert.equal(classifyLiveTodoApproval(`TODO ${first.title}: needs work because evidence is missing.`, first), "NEEDS_WORK");
});

test("adjacent TODO and section verdicts stay scoped to their own item", () => {
  const answer = [
    `### TODO ${first.todoId} — ${first.title}`,
    "Approved.",
    "## Overall summary",
    "All TODOs need work.",
    `### TODO ${second.todoId} — ${second.title}`,
    "Needs work because one unrelated file changed.",
  ].join("\n");
  assert.equal(classifyLiveTodoApproval(answer, first), "APPROVED");
  assert.equal(classifyLiveTodoApproval(answer, second), "NEEDS_WORK");
});

test("conflicting verdicts within one TODO scope remain insufficient", () => {
  const answer = `### TODO ${first.todoId} — ${first.title}\nApproved.\nHowever, the marker is still missing.`;
  assert.equal(classifyLiveTodoApproval(answer, first), "INSUFFICIENT");
});

test("a verdict explicitly referring to multiple TODOs is not assigned to one TODO", () => {
  const answer = `### TODO ${first.todoId} — ${first.title}\nBoth TODOs are approved.`;
  assert.equal(classifyLiveTodoApproval(answer, first), "INSUFFICIENT");
});

test("an ID heading without a verdict stays insufficient", () => {
  const answer = `### TODO ${first.todoId} — ${first.title}\nThe current Diff changes status.txt.`;
  assert.equal(classifyLiveTodoApproval(answer, first), "INSUFFICIENT");
});

test("an explicit modification request remains needs-work", () => {
  const answer = `### TODO ${first.todoId} — ${first.title}\nThe required second-line marker is missing and needs work.`;
  assert.equal(classifyLiveTodoApproval(answer, first), "NEEDS_WORK");
});
