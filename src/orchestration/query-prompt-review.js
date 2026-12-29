import path from "node:path";
import { mkdir, readFile, writeFile, readdir, rename } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { queryWireText, sha256 } from "./query-response-receipt.js";

const fingerprint = text => ({sha256:sha256(text), utf8Bytes:Buffer.byteLength(text)});
const invalid = () => Object.assign(new Error("The reviewed query inputs changed."), {code:"QUERY_REVIEW_INVALID"});
const digest = value => sha256(JSON.stringify(value));

function context(root, run, role, source=role.promptReview?.source ?? "PROVIDER_USER_COPY") {
  if (run.provider !== "CHATGPT_WEB" || role.runId !== run.runId
    || !/^query_[a-f0-9-]{36}$/u.test(run.runId) || !/^plain_turn_[a-f0-9-]{36}$/u.test(role.turnId)) throw invalid();
  const wire = queryWireText(role.text, run.provider);
  const expected = fingerprint(wire);
  if (!["USER_MESSAGE_TEXT","PROVIDER_USER_COPY"].includes(source)) throw invalid();
  const key = digest([run.workspace ?? null,run.provider,source,expected.sha256]);
  return {wire,expected,key, rules:path.join(root,"query-prompt-approvals",key)};
}

function reviewFor(root, run, role, observed, source=role.promptReview?.source ?? "PROVIDER_USER_COPY") {
  const {expected,key} = context(root,run,role,source);
  const id = digest([key,run.runId,role.turnId,observed.sha256]);
  const dir = path.resolve(root,"plain-query-"+run.runId,"prompt-review",id);
  return {id,turnId:role.turnId,source,expected,observed,
    expectedPath:path.join(dir,"wire.txt"),observedPath:path.join(dir,"observed.txt")};
}

export async function recordPromptMismatch(root, run, role, copy, userId) {
  if (!copy || !userId || copy.userMessageId !== userId || typeof copy.text !== "string" || !copy.text.trim()
    || copy.turnId !== role.turnId || copy.runId !== run.runId) return false;
  const {wire} = context(root,run,role);
  const observed = fingerprint(copy.text);
  if (wire === copy.text || observed.sha256 !== copy.sha256 || observed.utf8Bytes !== copy.utf8Bytes) return false;
  const review = reviewFor(root,run,role,observed,copy.source==="USER_MESSAGE_TEXT" ? copy.source : "PROVIDER_USER_COPY");
  await mkdir(path.dirname(review.expectedPath),{recursive:true,mode:0o700});
  for (const [file,text] of [[review.expectedPath,wire],[review.observedPath,copy.text]]) {
    try { await writeFile(file,text,{flag:"wx",mode:0o600}); }
    catch (error) {
      if (error.code !== "EEXIST" || await readFile(file,"utf8") !== text) throw error;
    }
  }
  if (copy.anchor?.userId === userId && validAnchor(copy.anchor)) review.anchor = copy.anchor;
  role.promptReview = {...review,status:"PENDING"};
  role.recovery = "QUERY_PROMPT_REVIEW_REQUIRED";
  return true;
}

async function approvePromptReview(root,run,request) {
  const {role:name,turnId,reviewId,scope} = request ?? {};
  if (!["TURN","PAIR"].includes(scope) || !["CRITIC","JUDGE"].includes(name)
    || run?.status !== "RECOVERY_REQUIRED" || request.requestId !== run.requestId) throw invalid();
  const role = run.roles[name], pending = role?.promptReview;
  if (role?.state !== "SUBMITTING" || role.turnId !== turnId || role.discardIntent
    || pending?.status !== "PENDING" || pending.id !== reviewId) throw invalid();
  const {wire,key,rules} = context(root,run,role);
  const review = reviewFor(root,run,role,pending.observed);
  if (review.id !== reviewId || review.expectedPath !== pending.expectedPath || review.observedPath !== pending.observedPath
    || await readFile(review.expectedPath,"utf8") !== wire) throw invalid();
  const observed = fingerprint(await readFile(review.observedPath,"utf8"));
  if (observed.sha256 !== review.observed.sha256 || observed.utf8Bytes !== review.observed.utf8Bytes) throw invalid();
  const approval = {key,scope,reviewId,runId:run.runId,turnId,observed,approvedAt:new Date().toISOString(),
    ...(validAnchor(pending.anchor) ? {anchor:pending.anchor} : {})};
  await mkdir(rules,{recursive:true,mode:0o700});
  const tmp = path.join(rules,randomUUID()+".tmp");
  await writeFile(tmp,JSON.stringify(approval),{flag:"wx",mode:0o600});
  await rename(tmp,path.join(rules,reviewId+".json"));
  return approval;
}

function validAnchor(a) {
  return !!a && [a.route,a.body?.sha256].every(h=>/^[a-f0-9]{64}$/u.test(h))
    && Number.isSafeInteger(a.body.utf8Bytes) && a.body.utf8Bytes > 0
    && [a.userId,a.assistantId].every(id=>/^[a-f0-9-]{36}$/u.test(id)) && a.userId !== a.assistantId;
}

// Older reviews have no stored DOM evidence. Import only independently verified
// inspection + approval receipts, without changing the Run or the approval.
export async function attachReviewAnchor(root,run,role,anchor) {
  const v=role.promptReview;
  if (!validAnchor(anchor) || v?.status !== "APPROVED" || v.scope !== "TURN") throw invalid();
  if (!/^[a-f0-9]{64}$/u.test(v.id)) throw invalid();
  const {rules}=context(root,run,role);
  const a=JSON.parse(await readFile(path.join(rules,v.id+".json"),"utf8"));
  await verifyReviewedFiles(root,run,role,a);
  const file=path.join(rules,v.id+".anchor");
  const payload=JSON.stringify({reviewId:v.id,approvedAt:a.approvedAt,anchor});
  try { await writeFile(file,payload,{flag:"wx",mode:0o600}); }
  catch (e) { if (e.code !== "EEXIST" || await readFile(file,"utf8") !== payload) throw e; }
}

async function verifyReviewedFiles(root,run,role,a) {
  const v=role.promptReview,review=reviewFor(root,run,role,a.observed);
  const {wire,key}=context(root,run,role);
  if (a.key!==key || a.runId!==run.runId || a.turnId!==role.turnId || a.reviewId!==review.id
    || v.id!==a.reviewId || v.scope!==a.scope || v.approvedAt!==a.approvedAt
    || v.observed.sha256!==a.observed.sha256 || v.observed.utf8Bytes!==a.observed.utf8Bytes
    || await readFile(review.expectedPath,"utf8")!==wire) throw invalid();
  const fp=fingerprint(await readFile(review.observedPath,"utf8"));
  if (fp.sha256!==a.observed.sha256 || fp.utf8Bytes!==a.observed.utf8Bytes) throw invalid();
}

export async function promptApprovals(root,run,role) {
  if (run.provider !== "CHATGPT_WEB") return [];
  const {key,rules} = context(root,run,role);
  const names = await readdir(rules).catch(error => { if (error.code === "ENOENT") return []; throw error; });
  const result = [];
  for (const name of names) {
    if (!/^[a-f0-9]{64}\.json$/u.test(name)) continue;
    const a = JSON.parse(await readFile(path.join(rules,name),"utf8"));
    if (a.key !== key || a.reviewId+".json" !== name || a.reviewId !== digest([key,a.runId,a.turnId,a.observed?.sha256])
      || !(a.scope === "PAIR" || (a.scope === "TURN" && a.runId === run.runId && a.turnId === role.turnId))) continue;
    const entry={reviewId:a.reviewId,scope:a.scope,...a.observed};
    if (a.runId===run.runId && a.turnId===role.turnId && role.promptReview?.id===a.reviewId
      && ["APPROVED","APPLIED"].includes(role.promptReview.status)) {
      await verifyReviewedFiles(root,run,role,a);
      const legacy = a.anchor ? null : await readFile(path.join(rules,a.reviewId+".anchor"),"utf8")
        .then(JSON.parse).catch(e=>{if(e.code!=="ENOENT") throw e; return null;});
      if (legacy && (legacy.reviewId!==a.reviewId || legacy.approvedAt!==a.approvedAt)) throw invalid();
      const anchor=a.anchor ?? legacy?.anchor;
      if (anchor || legacy) {
        if (!validAnchor(anchor)) throw invalid();
        entry.anchor=anchor;
      }
    }
    result.push(entry);
  }
  return result;
}

export function createPromptApprover({root,active,provider,readRun,saveRun,record}) {
  return async function approve(runId, request) {
    if (active.has(runId)) throw Object.assign(new Error("Query active"),{code:"PLAIN_QUERY_BUSY"});
    active.add(runId);
    try {
      const run = await readRun(root,runId);
      if (!run || run.provider !== provider.provider) throw Object.assign(new Error("Wrong provider"),{code:"QUERY_PROVIDER_MISMATCH"});
      const approval = await approvePromptReview(root,run,request);
      const role = run.roles[request.role];
      role.promptReview = {...role.promptReview,status:"APPROVED",scope:approval.scope,approvedAt:approval.approvedAt};
      role.recovery = "QUERY_PROMPT_REVIEW_APPROVED";
      await saveRun(root,run);
      await record(root,run,{event:"QUERY_PROMPT_REVIEW_APPROVED",role:request.role,...approval});
      return role.promptReview;
    } finally { active.delete(runId); }
  };
}
