import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createPlainSequentialQuery } from "../src/orchestration/plain-sequential-query.js";

test("sequential query pins the provider across restart and request replay", async t => {
  const root = await mkdtemp(path.join(tmpdir(), "query-provider-"));
  t.after(() => rm(root, {recursive:true, force:true}));
  const service = provider => createPlainSequentialQuery({root, web:{runtimeIdentity:{provider}}});
  const input = {requestId:randomUUID(), question:"test", evidence:"synthetic"};
  const {run} = await service("CLAUDE_WEB").create(input);
  assert.equal((await service("CLAUDE_WEB").get(run.runId)).provider, "CLAUDE_WEB");
  assert.equal((await service("CLAUDE_WEB").create(input)).duplicate, true);
  await assert.rejects(service("CHATGPT_WEB").create(input), {code:"QUERY_REQUEST_CONFLICT"});
  await assert.rejects(service("CHATGPT_WEB").resume(run.runId), {code:"QUERY_PROVIDER_MISMATCH"});
});
