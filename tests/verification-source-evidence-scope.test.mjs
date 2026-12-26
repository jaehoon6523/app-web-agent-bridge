import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { execFileSync } from "node:child_process";
import { sourceManifest } from "../scripts/verification-source.mjs";

test("workflow evidence can be appended during a verification run without changing the source manifest", async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "verification-source-evidence-"));
  t.after(() => fs.rm(root, {recursive:true,force:true}));
  const git = (...args) => execFileSync("git",args,{cwd:root,stdio:"ignore"});
  await git("init","--quiet");
  await fs.writeFile(path.join(root,"source.js"),"export const value = 1;\n");
  await git("add","source.js");
  const before = sourceManifest(root);
  await fs.mkdir(path.join(root,"workflow-evidence","cycle"),{recursive:true});
  await fs.writeFile(path.join(root,"workflow-evidence","cycle","report.md"),"test evidence\n");
  const after = sourceManifest(root);
  assert.equal(after.sha256,before.sha256);
  assert.deepEqual(after.files,before.files);
});
