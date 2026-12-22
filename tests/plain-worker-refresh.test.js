import assert from "node:assert/strict";
import test from "node:test";
import { bindPlainWorkspace } from "../public/plain-workspace.js";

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
