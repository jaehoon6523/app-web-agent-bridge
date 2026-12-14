import assert from "node:assert/strict";
import test from "node:test";
import { plainCliReviewResult, submitPlainCliWorkerTurn } from "../scripts/plain-role-loop-worker.mjs";

test("standalone CLI sends no output schema and preserves free-form response bytes", async () => {
  const text = "Review the change";
  const answer = '  # Result\n\n```json\n{"example":true}\n```\n\n| A | B |\n|---|---|\n| x | y |\n';
  const result = { text: answer, threadId: "thread", turnId: "turn" };
  const calls = [];
  const worker = { submitTurn: async input => { calls.push(input); return { completion: Promise.resolve(result) }; } };
  const actual = await submitPlainCliWorkerTurn(worker, text);
  assert.deepEqual(calls, [{ text }]);
  assert.equal(actual.result, result);
  assert.deepEqual(Buffer.from(actual.answer), Buffer.from(answer));
});

test("standalone CLI does not reinterpret a voluntary JSON response", async () => {
  const text = '{"answer":"example only"}';
  const worker = { submitTurn: async () => ({ completion: Promise.resolve({ text }) }) };
  assert.equal((await submitPlainCliWorkerTurn(worker, "question")).answer, text);
});

test("standalone CLI refuses a missing or whitespace-only response", async () => {
  for (const text of [undefined, null, "", "  \n"]) {
    const worker = { submitTurn: async () => ({ completion: Promise.resolve({ text }) }) };
    await assert.rejects(submitPlainCliWorkerTurn(worker, "question"), /no answer/);
  }
});

import { createHash } from "node:crypto";

test("CLI returns verified original Diff bytes and content address for reviewer attachment", () => {
  const diff = Buffer.from("diff --git a/status.txt b/status.txt\r\n-PENDING\r\n+READY\r\n");
  const sha256 = `sha256:${createHash("sha256").update(diff).digest("hex")}`;
  const store = { read(key) { assert.equal(key, sha256); return diff; } };
  const result = plainCliReviewResult("prose", { artifact:{sha256} }, store, true);
  assert.deepEqual(result, { received:"prose", diff:diff.toString("utf8"), diffBytes:diff, diffSha256:sha256 });
  assert.throws(() => plainCliReviewResult("prose", { artifact:{sha256} }, { read:()=>Buffer.from("changed") }, true), /failed verification/);
});

test("CLI rejects an empty or non-UTF-8 initial Diff even when its hash matches", () => {
  for (const bytes of [Buffer.alloc(0), Buffer.from([0xff])]) {
    const sha256 = `sha256:${createHash("sha256").update(bytes).digest("hex")}`;
    assert.throws(() => plainCliReviewResult("prose", {artifact:{sha256}}, {read:()=>bytes}, true), /nonempty UTF-8/);
  }
});
