import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { rejectContaminatedPatch, buildBlindInput, approveBlindInput, stageBlindInput, blindObjective } from "../src/orchestration/blind-input.js";
import { runPlainRoleLoop } from "../src/orchestration/plain-role-loop.js";

test("pin only public code in a new Git history and reject hidden or changed inputs", t=>{
  const dir=mkdtempSync(path.join(tmpdir(),"blind-test-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const git=(...args)=>execFileSync("git",args,{cwd:dir,encoding:"utf8",windowsHide:true}).trim();
  git("init","--quiet");
  function commit() {
    git("add","-A");
    git("-c","user.name=Test","-c","user.email=test@localhost","-c","commit.gpgSign=false","commit","-qm","test");
    return git("rev-parse","HEAD");
  }
  writeFileSync(path.join(dir,"PR_HISTORY.md"),"old");
  const base=commit();
  mkdirSync(path.join(dir,"src"));
  writeFileSync(path.join(dir,"src","page.js"),"export const a=1;");
  writeFileSync(path.join(dir,"src","audit-evidence.js"),"prior findings");
  writeFileSync(path.join(dir,"BRIDGE_RUNBOOK.md"),"prior answer");
  const target=commit();
  const input=buildBlindInput(dir,base,target);
  assert.deepEqual(input.manifest.files,["src/page.js"]);
  assert.equal(input.manifest.excluded.length,2);
  assert.doesNotMatch(input.bytes.toString(),/prior/);
  assert.throws(()=>approveBlindInput(dir,{base,target,sha256:"0".repeat(64)}),{code:"BLIND_INPUT_MISMATCH"});
  const separate=mkdtempSync(path.join(tmpdir(),"blind-staging-"));
  t.after(()=>rmSync(separate,{recursive:true,force:true}));
  const staged=stageBlindInput(separate,approveBlindInput(dir,input.manifest));
  assert.deepEqual(readdirSync(staged).sort(),[".git","review.diff"]);
  assert.equal(git("-C",staged,"rev-list","--count","HEAD"),"1");
  writeFileSync(path.join(dir,"src","page.js"),"// audit-evidence/leak");
  assert.throws(()=>buildBlindInput(dir,base,commit()),{code:"BLIND_INPUT_UNSAFE"});
});

test("blind attachment never copies Worker patch; preserve first fault before owner mismatch",async()=>{
  const bytes=Buffer.from("diff --git a/src/page.js b/src/page.js\n");
  const manifest={sha256:createHash("sha256").update(bytes).digest("hex"),utf8Bytes:bytes.length};
  const turns=[],events=[],sent=[];
  const web={
    async resume({binding}) {return {...binding,tabId:1,frameId:0,documentId:"doc",conversationId:"critic",conversationUrl:"https://chatgpt.com/c/critic"};},
    async submitTurn(input) {
      sent.push(input);
      return {completion:Promise.reject(Object.assign(new Error("timeout"),{code:"WEB_TURN_AMBIGUOUS",
        details:{boundary:"TRANSPORT",reason:"RESPONSE_TIMEOUT"}}))};
    },
    async inspectDelivery(){events.push("inspect");return {currentDeliveryId:"other"};},
    async confirmDeliveryAcknowledgement(){assert.fail("must not ACK");},
  };
  await assert.rejects(runPlainRoleLoop(web,blindObjective,t=>turns.push(t),async()=>({
    received:"private finding",diffBytes:Buffer.from("private patch"),diffSha256:"wrong"
  }),undefined,{reviewerOrder:"CRITIC_INDEPENDENT_FIRST",blindInput:{bytes,manifest},
    onAmbiguity:e=>events.push(e.reason)}),{code:"WEB_TURN_AMBIGUOUS"});
  assert.equal(sent.length,1);
  assert.equal(sent[0].attachment.base64,bytes.toString("base64"));
  assert.doesNotMatch(sent[0].text,/private/);
  assert.deepEqual(events,["RESPONSE_TIMEOUT","inspect","OWNER_MISMATCH"]);
  assert.equal(turns.at(-1).diagnostics.recoveryReason,"OWNER_MISMATCH");
  assert.equal(turns.at(-1).firstFailure.reason,"RESPONSE_TIMEOUT");
});

test("legacy independent submissions reject audit output before reviewer selection",async()=>{
  const patch=Buffer.from("diff --git a/audit-evidence/x.js b/audit-evidence/x.js");
  assert.throws(()=>rejectContaminatedPatch(patch),{code:"BLIND_INPUT_UNSAFE"});
  await assert.rejects(runPlainRoleLoop({},blindObjective,()=>{},async()=>({received:"ok",diffBytes:patch}),
    undefined,{reviewerOrder:"CRITIC_INDEPENDENT_FIRST"}),{code:"BLIND_INPUT_UNSAFE"});
});
