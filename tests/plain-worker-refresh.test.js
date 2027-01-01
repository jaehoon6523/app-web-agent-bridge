import assert from "node:assert/strict";
import test from "node:test";
import { bindPlainWorkspace, workerSessionSummary } from "../public/plain-workspace.js";

test("late Worker refresh failures cannot overwrite the latest Run status", async () => {
  const nodes = new Map();
  function $(id) {
    if (!nodes.has(id)) nodes.set(id, {
      addEventListener(event, callback) { this[event] = callback; },
    });
    return nodes.get(id);
  }
  const messages = [];
  const pending = [];
  bindPlainWorkspace({
    $,
    text(id, message) { if (id === "plainWorkerStatus") messages.push(message); },
    request(url) {
      return new Promise((resolve, reject) => pending.push({ url, reject }));
    },
  });
  const select = $("plainWorkerRunSelect");
  const first = select.change({ target: { value: "A" } });
  const second = select.change({ target: { value: "B" } });
  assert.deepEqual(pending.map(item => item.url), [
    "/api/plain-worker-loop?runId=A", "/api/plain-worker-loop?runId=B",
  ]);
  pending[1].reject(new Error("B failed"));
  await second;
  assert.deepEqual(messages, ["B failed"]);
  pending[0].reject(new Error("A failed"));
  await first;
  assert.deepEqual(messages, ["B failed"]);
});

test("session comparison is not a Worker execution stage", () => {
  const turn = { role:"WORKER", threadId:"t" };
  const summary = (status,...turns) => workerSessionSummary({status,turns});
  assert.match(summary("FAILED"), /실패/);
  assert.match(summary("RUNNING"), /미기록/);
  assert.match(summary("COMPLETED",turn), /비교 대상 없음/);
  assert.match(summary("COMPLETED",turn,turn), /세션 일치/);
  assert.match(summary("COMPLETED",turn,{...turn,threadId:"u"}), /불일치/);
});
