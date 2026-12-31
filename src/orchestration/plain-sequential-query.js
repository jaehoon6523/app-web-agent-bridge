import { criticScopeCheck } from "../review-prompt.js";
import { assertNoTurnDeliveryEvidence, currentAttempt, rebindQueryDocument, verifyRestoredQuery } from "./query-attempts.js";
import { CHATGPT_WEB_PROVIDER, webConversationProvider } from "../runtime/web/provider-registry.js";
import { queryDiscardLedger, activeQueries } from "./query-discard.js";
import { randomUUID } from "node:crypto";
import { appendFile, mkdir, readFile, readdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { createWebSessionBinding } from "../runtime/web/binding.js";
import { createRoleRoot } from "./query-detached-root.js";
import { submissionWitness } from "./query-submission-witness.js";
import { sentPrefix } from "../domain/query-recovery-proof.js";
import { matchingReviewApproval, approvedHeldResponse, isRecoveredQuery, responseReceipt, validResponse, sha256, queryWireText, queryFingerprint } from "./query-response-receipt.js";
import { inspectPromptOnly, inspectQueryRecovery } from "./inspect-query-recovery.js";
import { createPromptApprover, promptApprovals, recordPromptMismatch } from "./query-prompt-review.js";

const validRunId = /^query_[0-9a-f-]{36}$/u;
const roles = ["CRITIC", "JUDGE"];

export async function cleanupAcknowledgedRoleTab(web, root, run, roleName) {
  const role = run.roles?.[roleName];
  if (role?.tabCleanup?.status === "CLOSED" || role?.state !== "ACK_CONFIRMED") return;
  // A later role's resume cannot confer ownership of an already skipped tab.
  if (role.tabCleanup?.status === "SKIPPED" && role.tabCleanup.reason === "TAB_NOT_BRIDGE_OWNED") return;
  const binding = role.binding;
  let cleanup = { status:"SKIPPED", reason:"CLEANUP_BINDING_UNAVAILABLE" };
  if (typeof web?.closePreparationTab === "function" && binding?.sessionId === role.sessionId
    && binding?.runId === run.runId && Number.isSafeInteger(binding?.tabId)
    && Number.isSafeInteger(binding?.windowId) && typeof binding?.documentId === "string"
    && typeof binding?.conversationUrl === "string") {
    try {
      cleanup = await web.closePreparationTab({ runId:run.runId, sessionId:role.sessionId,
        deliveryId:role.turnId, tabId:binding.tabId, windowId:binding.windowId,
        documentId:binding.documentId, conversationId:binding.conversationId,
        conversationUrl:binding.conversationUrl });
    } catch (error) { cleanup = { status:"UNCONFIRMED", reason:error.code ?? "CLOSE_UNCONFIRMED" }; }
  }
  role.tabCleanup = { status:cleanup?.status ?? "UNCONFIRMED", reason:cleanup?.reason ?? null,
    tabId:binding?.tabId ?? null, documentId:binding?.documentId ?? null, at:new Date().toISOString() };
  await saveRun(root, run);
  await record(root, run, { event:"TAB_CLEANUP", role:roleName, turnId:role.turnId,
    tabId:role.tabCleanup.tabId, documentId:role.tabCleanup.documentId,
    status:role.tabCleanup.status, reason:role.tabCleanup.reason });
}

function queryRecoveryIdentity(run, role, event) {
  const id = event?.observedUserMessageId;
  if (typeof id !== "string" || !id || id.length > 256 || /[\u0000-\u001f\u007f]/u.test(id)
    || event.sendAttempted !== true || event.documentId !== role.binding?.documentId) return null;
  const provider = webConversationProvider(run?.provider);
  return provider?.resolveRecoveryMessageIdentity?.({id, identity:event.userMessageIdentity,
    contentScriptInstanceId:event.documentId}) ?? null;
}
function directory(root, runId) {
  if (!validRunId.test(runId)) throw Object.assign(new Error("Invalid query Run ID."), { code:"INVALID_QUERY_RUN_ID" });
  return path.join(root, `plain-query-${runId}`);
}
async function readRun(root, runId) {
  try {
    const run = JSON.parse(await readFile(path.join(directory(root, runId), "run.json"), "utf8"));
    if (run.runId !== runId) throw new Error("Query Run identity mismatch.");
    return run;
  } catch (error) { if (error.code === "ENOENT") return null; throw error; }
}

export async function detachedQueryLedger(root,{runId,sessionId,turnId,userId}) {
  const run=await readRun(root,runId), name=roles.find(n=>run?.roles?.[n]?.turnId===turnId);
  const role=run?.roles?.[name], b=role?.binding;
  if (!name || run.provider!=="CHATGPT_WEB" || run.status!=="RECOVERY_REQUIRED" || role.state!=="SUBMITTING"
    || role.runId!==runId || role.sessionId!==sessionId || sessionId!=="web_"+runId+"_"+name || role.response || role.discardIntent
    || b?.bindingStatus!=="ROOT_READY" || b.runId!==runId || b.sessionId!==sessionId || b.conversationId!==null
    || b.conversationUrl!=="https://chatgpt.com/" || b.frameId!==0 || !b.documentId || !Number.isSafeInteger(b.tabId)) return null;
  const log=await readFile(path.join(directory(root,runId),"transcript.jsonl"),"utf8");
  const sent=log.trim().split(/\r?\n/u).map(line=>JSON.parse(line)).filter(e=>e.turnId===turnId && e.event==="UI_SEND_ATTEMPT_CONFIRMED");
  const id=sent.length===1 && sent[0].runId===runId && sent[0].role===name && queryRecoveryIdentity(run,role,sent[0]);
  return id?.kind==="PROVIDER_STABLE" && (!userId || userId===id.id) ? sha256(JSON.stringify(run)+log) : null;
}
export async function pendingQueryDraftTurn(root, runId, name, target) {
  const role = (await readRun(root, runId))?.roles?.[name];
  const draft = role?.pendingDraft;
  return draft && role.sessionId === target.sessionId && draft.turnId === role.turnId
    && draft.tabId === target.tabId && draft.documentId === target.documentId && draft.windowId === target.windowId
    ? draft.turnId : null;
}

export async function readQueryPromptInspectionTarget(root, runId, turnId, conversationUrl, reload = null) {
  if (!validRunId.test(runId)) return null;
  const run = await readRun(root, runId);
  const provider = webConversationProvider(run?.provider ?? CHATGPT_WEB_PROVIDER.provider);
  if (!provider?.conversationIdFromUrl(conversationUrl) || provider.canonicalize(conversationUrl) !== conversationUrl) return null;
  const roleName = roles.find(name => run?.roles?.[name]?.turnId === turnId);
  const role = run?.roles?.[roleName];
  if (!role || typeof role.text !== "string" || !Number.isSafeInteger(role.binding?.tabId)
    || ![conversationUrl, provider.rootUrl].includes(role.binding.conversationUrl)) return null;
  const transcript = await readFile(path.join(directory(root, runId), "transcript.jsonl"), "utf8");
  const sent = transcript.trim().split(/\r?\n/u).filter(Boolean).map(line => JSON.parse(line))
    .filter(event => event.runId === runId && event.role === roleName && event.turnId === turnId
      && event.event === "UI_SEND_ATTEMPT_CONFIRMED" && event.sendAttempted === true);
  const identity = sent.length === 1 ? queryRecoveryIdentity(run, role, sent[0]) : null;
  if (!identity) return null;
  if (reload && (run.runId !== runId || role.state !== "SUBMITTING" || role.response
    || role.binding.documentId !== reload.documentId || role.binding.tabId !== reload.tabId
    || role.binding.windowId !== reload.windowId || role.sessionId !== reload.sessionId
    || identity.kind !== "PROVIDER_STABLE" || identity.provider !== "CHATGPT_WEB" || identity.id !== reload.userId)) return null;
  const wire = queryFingerprint(role.text, provider.provider);
  return { runId, controllerMessageId:turnId, conversationUrl, tabId:role.binding.tabId,
    userMessageId:identity.id, userMessageIdentity:identity, expectedBodySha256:[wire.sha256], expectedUserBodySha256:wire.sha256, expectedUserBodyUtf8Bytes:wire.utf8Bytes };
}

export const { findAbandonableQueryDelivery, recordQueryDiscard } = queryDiscardLedger({ readRun, saveRun, directory, roles, validRunId });

export async function readAcknowledgedCriticDraftCopy(root, runId, turnId, target) {
  const run = await readRun(root, runId);
  if (target?.workspace !== undefined && run?.workspace !== target.workspace) return null;
  const critic = run?.roles?.CRITIC;
  const judge = run?.roles?.JUDGE;
  if (run?.status !== "RECOVERY_REQUIRED" || critic?.state !== "ACK_CONFIRMED"
    || critic.turnId !== turnId || critic.runId !== runId || critic.binding?.runId !== runId
    || critic.binding.sessionId !== critic.sessionId || critic.binding.bindingStatus !== "BOUND"
    || !critic.binding.conversationId || typeof critic.response !== "string" || !critic.response.trim()
    || judge?.state !== "READY_TO_SUBMIT" || !critic.binding.documentId || !judge.binding?.documentId
    || [critic.binding, judge.binding].some(binding => binding.tabId === target.tabId
      || binding.documentId === target.documentId)) return null;

  const transcript = await readFile(path.join(directory(root, runId), "transcript.jsonl"), "utf8");
  const history = transcript.trimEnd().split("\n").map(line => JSON.parse(line));
  try { inspectReadyRolePreflightHistory(run, history, "JUDGE", judge.turnId, target); }
  catch (error) { if (error.code === "QUERY_REBIND_PROOF_UNVERIFIED") return null; throw error; }

  const events = currentAttempt(run, "CRITIC", history, "receipt");
  const [call, persisted, ack] = ["TURN_CALL_STARTED", "PERSISTED", "ACK_CONFIRMED"]
    .map(kind => events.filter(event => event.event === kind));
  if ([call, persisted, ack].some(matches => matches.length !== 1)
    || [call[0], persisted[0], ack[0]].some(event => event.runId !== runId || event.role !== "CRITIC")
    || events.indexOf(call[0]) >= events.indexOf(persisted[0]) || events.indexOf(persisted[0]) >= events.indexOf(ack[0])
    || call[0].sessionId !== critic.sessionId || call[0].documentId !== critic.binding.documentId
    || persisted[0].conversationId !== critic.binding.conversationId || persisted[0].received !== critic.response
    || typeof critic.text !== "string" || !critic.text.trim() || call[0].sent !== critic.text) return null;

  const receipt = persisted[0].browserReceipt;
  if (!receipt || receipt.captureId !== critic.browserReceipt?.captureId
    || !responseReceipt({ turnId, binding:critic.binding, rawText:critic.response,
      evidence:{ conversationId:persisted[0].conversationId, decisionEvidence:receipt } })) return null;
  const fingerprint = queryFingerprint(critic.text, run.provider);
  const unique = await resolvePromptSource(root, run, target, fingerprint);
  return unique?.sourceRunId === runId && unique.sourceTurnId === turnId ? fingerprint : null;
}

export async function readAcknowledgedRoleDraftCopy(root, runId, roleName, turnId, target) {
  const run = await readRun(root, runId);
  if (!["COMPLETED", "RECOVERY_REQUIRED"].includes(run?.status)) return null;
  return acknowledgedPrompt(root, run, roleName, turnId, target);
}

async function acknowledgedPrompt(root, run, roleName, turnId, target) {
  const { runId } = run;
  const role = run?.roles?.[roleName];
  const binding = role?.binding;
  if (!roles.includes(roleName)
    || role?.state !== "ACK_CONFIRMED" || role.runId !== runId || role.turnId !== turnId
    || !role.sessionId || binding?.runId !== runId || binding.sessionId !== role.sessionId
    || binding.bindingStatus !== "BOUND" || !binding.conversationId || !binding.documentId
    || !Number.isSafeInteger(binding.tabId) || binding.tabId === target?.tabId
    || binding.documentId === target?.documentId || typeof role.text !== "string" || !role.text.trim()
    || typeof role.response !== "string" || !role.response.trim() || role.browserReceipt?.status !== "PERSISTED") return null;

  const transcript = await readFile(path.join(directory(root, runId), "transcript.jsonl"), "utf8");
  const history = transcript.trimEnd().split("\n").map(line => JSON.parse(line));
  const events = currentAttempt(run, roleName, history, "receipt");
  const [calls, persisted, acknowledgements] = ["TURN_CALL_STARTED", "PERSISTED", "ACK_CONFIRMED"]
    .map(kind => events.filter(event => event.event === kind));
  if ([calls, persisted, acknowledgements].some(matches => matches.length !== 1)
    || events.indexOf(calls[0]) >= events.indexOf(persisted[0])
    || events.indexOf(persisted[0]) >= events.indexOf(acknowledgements[0])
    || calls[0].sessionId !== role.sessionId || calls[0].documentId !== binding.documentId || calls[0].sent !== role.text
    || persisted[0].conversationId !== binding.conversationId || persisted[0].received !== role.response
    || persisted[0].browserReceipt?.captureId !== role.browserReceipt.captureId
    || !responseReceipt({ turnId, binding, rawText:role.response,
      evidence:{ conversationId:binding.conversationId, decisionEvidence:persisted[0].browserReceipt } })) return null;
  return { sourceRunId:runId, sourceRole:roleName, sourceTurnId:turnId,
    ...queryFingerprint(role.text, run.provider) };
}

// Automatic cleanup is confined to this workspace's current and adjacent query.
async function adjacentCompletedQuery(root, current) {
  const started = Date.parse(current.startedAt);
  let previous;
  for (const entry of await readdir(root, { withFileTypes:true })) {
    if (!entry.isDirectory() || !entry.name.startsWith("plain-query-query_")) continue;
    const id = entry.name.slice("plain-query-".length);
    if (id === current.runId || !validRunId.test(id)) continue;
    const prior = await readRun(root, id);
    if (prior?.workspace !== current.workspace) continue;
    const time = Date.parse(prior?.startedAt);
    if (!(time < started) || time === previous?.time) return null;
    if (!previous || time > previous.time) previous = { time, prior };
  }
  const source = previous?.prior;
  if (source?.status !== "COMPLETED" || !(Date.parse(source.completedAt) >= previous.time
    && Date.parse(source.completedAt) <= started)
    || !roles.every(name => source.roles?.[name]?.state === "ACK_CONFIRMED")) return null;
  return source;
}

async function resolvePromptSource(root, current, target, editable) {
  if (!/^[a-f0-9]{64}$/u.test(editable?.sha256 ?? "")
    || !Number.isSafeInteger(editable?.utf8Bytes) || editable.utf8Bytes <= 0) return null;
  const previous = await adjacentCompletedQuery(root, current);
  let match = null;
  for (const source of [current, previous]) {
    if (!source) continue;
    for (const name of roles) {
      const turn = source.roles?.[name];
      if (turn?.state !== "ACK_CONFIRMED" || !turn.turnId
        || turn.sessionId !== `web_${source.runId}_${name}`
        || typeof turn.text !== "string") continue;
      const fp = queryFingerprint(turn.text, source.provider);
      if (fp.utf8Bytes !== editable.utf8Bytes || fp.sha256 !== editable.sha256) continue;
      // Identical acknowledged requests cannot identify a unique source turn.
      if (match) return null;
      match = await acknowledgedPrompt(root, source, name, turn.turnId, target);
      if (!match) return null;
    }
  }
  return match;
}

export async function findAcknowledgedPromptDraftCopy(root, target, fingerprint, currentRunId) {
  if (!validRunId.test(currentRunId ?? "")) return null;
  const current = await readRun(root, currentRunId);
  return current && (target.workspace === undefined || current.workspace === target.workspace)
    ? resolvePromptSource(root, current, target, fingerprint?.composerFingerprint?.metrics?.editable) : null;
}

async function saveRun(root, run) {
  const target = directory(root, run.runId);
  await mkdir(target, { recursive:true });
  const temporary = path.join(target, "run.json.tmp");
  await writeFile(temporary, JSON.stringify(run));
  const destination = path.join(target, "run.json");
  for (let attempt = 0; ; attempt++) {
    try { await rename(temporary, destination); return; }
    catch (error) {
      if (!['EPERM', 'EBUSY'].includes(error.code) || attempt >= 5) throw error;
      await new Promise(resolve => setTimeout(resolve, 20 * (attempt + 1)));
    }
  }
}
async function record(root, run, event) {
  const target = directory(root, run.runId);
  await appendFile(path.join(target, "transcript.jsonl"), JSON.stringify({ ...event, runId:run.runId, at:new Date().toISOString() }) + "\n");
}
function rolePrompt(run, role) {
  const common = `근거:\n${run.evidence}\n\n쟁점:\n${run.question}`;
  return role === "CRITIC"
    ? `${common}\n\n내 판단이 틀릴 수 있는 반례는 무엇이며, 이를 가를 최소 검증은 무엇인가? 관련 파일·함수·호출부와 관측값을 구체적으로 제시하라.` + (run.criticScopeCheck ? "\n\n" + criticScopeCheck : "")
    : `${common}\n\nCritic 반론:\n${run.roles.CRITIC.response}\n\n지금 실행할 다음 행동 하나와 성공·실패 판정 기준을 정하라. 코드·관측 근거에 묶어 답하라.`;
}
async function persistSubmissionFailure(root, run, roleName, role, error) {
  const details = error?.details ?? {};
  const notDispatched = details.dispatchStatus === "NOT_DISPATCHED" && details.browserDispatchStarted === false
    && details.sendAttempted === false && details.userMessageId == null && details.observedMessageId == null
    && details.documentId === role.binding.documentId && details.frameId === 0
    && (details.runId == null || details.runId === run.runId)
    && (details.turnId == null || details.turnId === role.turnId)
    && ["BASELINE_CAPTURE", "COMPOSER_INPUT", "SEND_CONTROL"].includes(details.stage);
  run.status = "RECOVERY_REQUIRED"; run.state = "RECOVERY_REQUIRED";
  if (notDispatched) {
    role.state = "NOT_DISPATCHED";
    role.notDispatched = { status:"NOT_DISPATCHED", runId:run.runId, role:roleName, turnId:role.turnId,
      sessionId:role.sessionId, tabId:role.binding.tabId, documentId:details.documentId,
      frameId:details.frameId, stage:details.stage, code:error.code ?? null,
      dispatchStatus:details.dispatchStatus, browserDispatchStarted:false,
      sendAttempted:false, userMessageId:null, observedMessageId:null,
      observedAt:new Date().toISOString() };
    role.recovery = "SAME_TURN_REBIND_REQUIRED";
    await saveRun(root, run);
    await record(root, run, { event:"TURN_NOT_DISPATCHED", ...role.notDispatched });
    return run;
  }
  role.state = "SUBMITTING";
  role.recovery = "TURN_OUTCOME_UNCERTAIN";
  if (details.sendAttempted === true || details.userMessageId != null || details.observedMessageId != null) {
    await record(root, run, { event:"UI_SEND_ATTEMPT_CONFIRMED", role:roleName, turnId:role.turnId,
      runId:run.runId, documentId:details.documentId ?? role.binding.documentId,
      sendAttempted:details.sendAttempted ?? null,
      observedUserMessageId:details.userMessageId ?? details.observedMessageId ?? null,
      userMessageIdentity:details.userMessageIdentity ?? null,
      stage:details.stage ?? null });
  }
  if (error.code === "PLAIN_PROMPT_MISMATCH" && details.sendAttempted === true && details.documentId === role.binding.documentId
    && error.queryObservation) {
    const {status,captureId,code}=error.queryObservation;
    role.queryObservation=status==="HELD" && /^[a-f0-9-]{36}$/u.test(captureId ?? "")
      ? {status,captureId} : {status:"FAILED",code:/^[A-Z_]{1,80}$/u.test(code ?? "") ? code : "RESPONSE_FAILED"};
    await record(root,run,{event:"QUERY_RESPONSE_OBSERVED",role:roleName,turnId:role.turnId,...role.queryObservation});
  }
  // Only the current attempt may supply diagnostics. They never authorize a review.
  delete role.copyCheck;
  if (error.code === "PLAIN_PROMPT_MISMATCH" && details.copyCheck) {
    const {stage,reason} = details.copyCheck;
    const stages = ["PRECONDITION","CAPTURE_REQUEST","OWNER_READ","CAPTURE","OWNER_RECHECK","CAPTURE_REPLY","VERIFY","COMPARE"];
    const reasons = ["NOT_CHATGPT_QUERY","HAS_ATTACHMENT","COMPOSER_UNCONFIRMED","USER_ID_UNSTABLE","NO_WITNESS",
      "OWNER_OR_SENDER_REJECTED","OWNER_CHANGED","CAPTURE_THREW","MESSAGE_NOT_UNIQUE","COPY_CONTROL_NOT_UNIQUE",
      "COPY_CAPTURE_UNAVAILABLE","COPY_OUTPUT_NOT_UNIQUE","TAB_CHANGED","QUERY_PROMPT_COPY_UNCONFIRMED","NO_REPLY",
      "USER_ID_MISMATCH","DOM_CHANGED","DIFFERENT","ABORTED","TIMEOUT","NOT_ALLOWED","SECURITY_ERROR","TYPE_ERROR",
      "INVALID_STATE","THREW"];
    role.copyCheck = {stage:stages.includes(stage) ? stage : "UNKNOWN",reason:reasons.includes(reason) ? reason : "UNKNOWN"};
  }
  if (error.code === "PLAIN_PROMPT_MISMATCH" && details.sendAttempted === true && details.documentId === role.binding.documentId
    && await recordPromptMismatch(root,run,role,error.queryCopy,details.userMessageId ?? details.observedMessageId)) {
    await record(root,run,{event:"QUERY_PROMPT_REVIEW_REQUIRED",role:roleName,turnId:role.turnId,review:role.promptReview});
  }
  await saveRun(root, run);
  // The run already contains the reason if the supplementary event cannot be appended.
  if (role.copyCheck) {
    try {
      await record(root,run,{event:"QUERY_PROMPT_COPY_CHECK",role:roleName,turnId:role.turnId,...role.copyCheck});
    } catch {
      console.warn("[bridge] QUERY_PROMPT_COPY_CHECK append failed after saving run");
    }
  }
  await record(root, run, { event:"TURN_OUTCOME_UNCERTAIN", role:roleName, turnId:role.turnId,
    documentId:role.binding.documentId, code:error.code ?? null,
    transportReason:["RESPONSE_TIMEOUT","SESSION_DISCONNECTED","TRANSPORT_DISCONNECTED"].includes(details.reason)
      ? details.reason : null,
    dispatchStatus:details.dispatchStatus ?? null,
    browserDispatchStarted:details.browserDispatchStarted ?? null,
    sendAttempted:details.sendAttempted ?? null,
    observedUserMessageId:details.userMessageId ?? details.observedMessageId ?? null });
  return run;
}

const SEND_EVENTS = new Set(["TURN_CALL_STARTED", "BROWSER_PROMPT_REQUEST_ACCEPTED", "UI_SEND_ATTEMPT_CONFIRMED",
  "TURN_OUTCOME_UNCERTAIN", "RESPONSE_RECOVERED", "PERSISTED", "ACK_CONFIRMED", "ACK_CONFIRMED_RECOVERED"]);

function sameTarget(left, right) {
  return left?.tabId === right?.tabId && left?.documentId === right?.documentId;
}

function inspectReadyRolePreflightHistory(run, turns, roleName, turnId, rebindTarget = null) {
  const role = run?.roles?.[roleName];
  const critic = run?.roles?.CRITIC;
  const criticPersistedIndex = turns.findIndex(event => event.event === "PERSISTED" && event.role === "CRITIC"
    && event.turnId === critic?.turnId);
  const criticAckIndex = turns.findIndex((event, index) => index > criticPersistedIndex
    && event.event === "ACK_CONFIRMED" && event.role === "CRITIC" && event.turnId === critic?.turnId);
  const runCreatedEvents = turns.filter(event => event.event === "RUN_CREATED");
  const runCreated = runCreatedEvents.length === 1 && turns[0] === runCreatedEvents[0]
    && turns[0].runId === run?.runId && turns[0].inputSha256 === run?.inputSha256
    && /^[a-f0-9]{64}$/u.test(run?.inputSha256 ?? "");
  const retryingBindingInspection = run?.error === "QUERY_BINDING_CHANGED"
    && turns.some((event, index) => event.runId === run.runId && event.event === "RUN_RECOVERY_REQUIRED"
      && event.code === "PLAIN_START_TAB_NOT_VERIFIED" && turns.slice(0,index).some(prior =>
        prior.event === "ROLE_DOCUMENT_BOUND" && prior.role === roleName && prior.turnId === turnId
        && sameTarget(prior,role?.binding)));
  if (!runCreated || !role || !["READY_TO_SUBMIT", "REBINDING"].includes(role.state) || role.turnId !== turnId
    || (!role.preSendFailureProof && (run.status !== "RECOVERY_REQUIRED"
      || (run.error !== "PLAIN_START_TAB_NOT_VERIFIED" && !retryingBindingInspection)))
    || !role.binding?.documentId || !Number.isSafeInteger(role.binding.tabId)
    || role.response || role.browserReceipt
    || (roleName === "JUDGE" && (critic?.state !== "ACK_CONFIRMED"
      || critic.browserReceipt?.status !== "PERSISTED" || criticPersistedIndex < 0 || criticAckIndex < 0))) {
    throw Object.assign(new Error("The saved role does not prove a pre-send tab-preflight failure."), { code:"QUERY_REBIND_PROOF_UNVERIFIED" });
  }
  const preparingEvents = turns.filter(event => event.event === "ROLE_PREPARING" && event.role === roleName);
  const preparing = turns.findIndex(event => event.event === "ROLE_PREPARING" && event.role === roleName
    && event.turnId === turnId && event.sessionId === role.sessionId);
  const boundEvents = turns.filter(event => event.event === "ROLE_DOCUMENT_BOUND" && event.role === roleName);
  const bound = turns.findIndex((event, index) => index > preparing && event.event === "ROLE_DOCUMENT_BOUND" && event.role === roleName
    && event.turnId === turnId && event.sessionId === role.sessionId
    && event.tabId === role.binding.tabId && event.documentId === role.binding.documentId);
  const failure = turns.findIndex((event, index) => index > bound && event.event === "ROLE_PREFLIGHT_FAILED"
    && event.runId === run.runId && event.role === roleName && event.turnId === turnId
    && event.sessionId === role.sessionId && event.tabId === role.binding.tabId
    && event.documentId === role.binding.documentId && event.code === "PLAIN_START_TAB_NOT_VERIFIED"
    && event.beforeSend === true && event.sendAttempted === false
    && event.browserDispatchStarted === false && event.userMessageObserved === false);
  const failureEvents = turns.filter(event => event.event === "ROLE_PREFLIGHT_FAILED" && event.role === roleName);
  const turnEvents = turns.filter(event => event.turnId === turnId);
  const roleEvents = turns.filter(event => event.role === roleName);
  const conflictingHistory = roleEvents.some(event => (event.turnId !== undefined && event.turnId !== turnId)
    || SEND_EVENTS.has(event.event));
  const startedRebinds = roleEvents.filter(event => event.event === "ROLE_REBIND_STARTED");
  const confirmedProofs = roleEvents.filter(event => event.event === "PRE_SEND_REBIND_PROOF_CONFIRMED");
  const allowedConfirmedProof = rebindTarget && confirmedProofs.length === 1
    && confirmedProofs[0].runId === run.runId && confirmedProofs[0].turnId === turnId
    && confirmedProofs[0].sessionId === role.sessionId && confirmedProofs[0].documentId === role.binding.documentId
    && JSON.stringify(confirmedProofs[0].proof) === JSON.stringify(role.preSendFailureProof);
  const allowedStartedRebind = rebindTarget && startedRebinds.length === 1
    && run.roles?.[roleName]?.rebindIntent?.state === "STARTED"
    && sameTarget(run.roles[roleName].rebindIntent.target, rebindTarget)
    && startedRebinds[0].runId === run.runId && startedRebinds[0].turnId === turnId
    && startedRebinds[0].sessionId === role.sessionId
    && startedRebinds[0].targetTabId === rebindTarget.tabId
    && startedRebinds[0].targetDocumentId === rebindTarget.documentId
    && JSON.stringify(startedRebinds[0].proof) === JSON.stringify(role.preSendFailureProof);
  const conflictingRoleTransition = roleEvents.some(event => event.event === "ROLE_REBOUND")
    || (confirmedProofs.length > 0 && !allowedConfirmedProof)
    || (startedRebinds.length > 0 && !allowedStartedRebind);
  if (preparingEvents.length !== 1 || boundEvents.length !== 1 || preparing < 0 || bound < 0
    || failureEvents.length > 1 || (failureEvents.length === 1 && failure < 0)
    || conflictingRoleTransition || conflictingHistory || turnEvents.some(event => SEND_EVENTS.has(event.event))) {
    throw Object.assign(new Error("Saved run history is incomplete or includes a send/response event."), { code:"QUERY_REBIND_PROOF_UNVERIFIED" });
  }
  return { roleName, role, preparing, bound, failure, criticPersistedIndex, criticAckIndex };
}

export function proveReadyRolePreflightFailure(run, turns, roleName, turnId) {
  const history = inspectReadyRolePreflightHistory(run, turns, roleName, turnId);
  if (history.failure < 0 || turns.slice(history.failure + 1).some(event => event.role === roleName
    && ["ROLE_PREPARING", "ROLE_DOCUMENT_BOUND", "ROLE_PREFLIGHT_FAILED", "TAB_PREFLIGHT_CONFIRMED"].includes(event.event))) {
    throw Object.assign(new Error("Saved run history lacks an exact attributable pre-send preflight failure."), {
      code:"QUERY_REBIND_PROOF_UNVERIFIED",
    });
  }
  return { role:roleName, turnId, runId:run.runId, requestId:run.requestId,
    failedDocumentId:history.role.binding.documentId, failureCode:"PLAIN_START_TAB_NOT_VERIFIED",
    preflightFailedBeforeSend:true, browserDispatchStarted:false, sendAttempted:false,
    userMessageObserved:false, responseObserved:false, receiptObserved:false,
    preparingEventIndex:history.preparing, boundEventIndex:history.bound, failureEventIndex:history.failure };
}

async function recordRolePreflightFailure(root, run, roleName, role, error) {
  role.lastPreflightFailure = { turnId:role.turnId, sessionId:role.sessionId,
    tabId:role.binding.tabId, documentId:role.binding.documentId,
    code:error.code ?? "QUERY_TAB_PREFLIGHT_FAILED", failedChecks:error.failedChecks ?? null,
    beforeSend:true, sendAttempted:false, browserDispatchStarted:false,
    userMessageObserved:false, observedAt:new Date().toISOString() };
  run.status = "RECOVERY_REQUIRED"; run.state = "RECOVERY_REQUIRED";
  run.error = role.lastPreflightFailure.code;
  await saveRun(root, run);
  await record(root, run, { event:"ROLE_PREFLIGHT_FAILED", role:roleName, ...role.lastPreflightFailure });
}

/** @param {{root:string,web:any,workspace?:string,inspectDraftTabs?:(target?:any)=>Promise<any>,inspectQueryRecoveryTabs?:()=>Promise<any>,inspectUnsentDraft?:(target:any)=>Promise<any>,verifyEmptyDraft?:(target:any)=>Promise<boolean>,onTurn?:(runId:string,role:string,turnId:string)=>void,preflight?:any,preflightReadOnly?:any,preflightTarget?:any,finalPreflight?:any,clearPromptCopy?:(input:{binding:any,target:any,resolveSource:(editable:any)=>Promise<any>})=>Promise<any>}} options */
export function createPlainSequentialQuery({ root, web, workspace = undefined, onTurn = () => {}, preflight, preflightReadOnly, preflightTarget, finalPreflight, clearPromptCopy, inspectDraftTabs, inspectQueryRecoveryTabs, verifyEmptyDraft, inspectUnsentDraft }) {
  const provider = webConversationProvider(web.runtimeIdentity?.provider ?? CHATGPT_WEB_PROVIDER.provider);
  if (!provider) throw new Error("Unregistered query provider");
  const active = activeQueries(root);

  async function pinDraft(run, role, target, failure) {
    const windowId = target.windowId ?? role.pendingDraft?.windowId;
    if (run.preferredWindowId != null && windowId != null && run.preferredWindowId !== windowId) throw failure;
    role.pendingDraft = {turnId:role.turnId,tabId:target.tabId,documentId:target.documentId,
      ...(Number.isSafeInteger(windowId) && windowId >= 0 ? {windowId} : {})};
    await saveRun(root, run);
  }

  // Recovery can rebind only the persisted target. It never creates a tab.
  async function recoverRoleRoot(run, role, roleName, binding) {
    const pending = role.pendingDraft;
    const changed = Object.assign(new Error("Cannot verify the pending query document."), {code:"WEB_DOCUMENT_CHANGED"});
    if (pending.turnId !== role.turnId || !Number.isSafeInteger(binding.windowId)) throw changed;
    const snapshot = await inspectDraftTabs?.();
    const tabId = pending.tabId ?? snapshot?.delivery?.tabId;
    const tab = snapshot?.tabs?.find(item => item.tabId === tabId);
    const owner = snapshot?.preparationTabs?.find(item => item.tabId === tabId);
    if (!tab || !owner || owner.sessionId !== role.sessionId || owner.acknowledged !== false
      || owner.windowId !== binding.windowId || !owner.documentId
      || (pending.documentId && pending.documentId !== owner.documentId)) throw changed;
    if (owner.documentId !== tab.documentId) {
      const delivery = snapshot.delivery;
      if (owner.reason !== "DOCUMENT_CHANGED_OR_UNREADABLE" || role.replacementStarted
        || delivery?.tabId !== tabId || delivery.currentDeliveryId !== null
        || delivery.scopedDeliveriesTruncated !== false || delivery.scopedDeliveries?.length !== 0) throw changed;
      return {replaceStaleTab:tabId};
    }
    if (tab.url !== provider.rootUrl || tab.frameId !== 0) throw changed;
    await pinDraft(run, role, {...tab,windowId:owner.windowId}, changed);
    if (tab.composerEmpty === false) {
      if (role.priorNotDispatched) throw changed;
      return {binding:await recoverPromptCopy(run, role, binding, tab, changed)};
    }
    if (!role.priorNotDispatched && snapshot.delivery?.tabId !== tabId) throw changed;
    const {bound:rebound} = await rebindQueryDocument({web, role, name:roleName, target:role.pendingDraft,
      windowId:binding.windowId, rootUrl:provider.rootUrl, inspect:inspectDraftTabs, verifyEmpty:verifyEmptyDraft, explicit:false});
    await record(root,run,{event:"EMPTY_QUERY_DOCUMENT_REVERIFIED",role:roleName,turnId:role.turnId,
      tabId,documentId:tab.documentId});
    return {binding:rebound};
  }

  async function prepareRoleRoot(run, role, roleName, windowId) {
    const binding = createWebSessionBinding({ sessionId:role.sessionId, runId:run.runId, bindingStatus:"NEEDS_REBIND",
      tabId:null, windowId, conversationId:null, conversationUrl:null, title:null,
      lastObservedUserMessageId:null, lastObservedAssistantMessageId:null });
    if (role.pendingDraft) {
      const recovered = await recoverRoleRoot(run, role, roleName, binding);
      if (recovered.binding) return recovered.binding;
      // Commit the single replacement attempt before invoking Chrome.
      role.replacementStarted = true;
      await saveRun(root, run);
      await record(root,run,{event:"STALE_DRAFT_TAB_PRESERVED",role:roleName,turnId:role.turnId,tabId:recovered.replaceStaleTab});
    }
    const created = await createRoleRoot({web,run,role,binding,rootUrl:provider.rootUrl});
    const {criticWindow} = created;
    const target = created.draft ?? created.binding;
    if (criticWindow && target?.windowId === criticWindow.windowId) {
      if (!created.draft && (target.runId !== run.runId || target.sessionId !== role.sessionId
        || target.bindingStatus !== "ROOT_READY" || target.conversationUrl !== provider.rootUrl
        || !Number.isSafeInteger(target.tabId) || !target.documentId)) {
        throw Object.assign(new Error("Unverified Judge window."), {code:"QUERY_TAB_PREFLIGHT_FAILED"});
      }
      if (target.tabId === criticWindow.tabId) throw Object.assign(new Error("Expected a fresh Judge tab."), {code:"QUERY_TAB_PREFLIGHT_FAILED"});
      run.preferredWindowId = target.windowId;
      await record(root,run,{event:"ROLE_WINDOW_SELECTED",role:roleName,turnId:role.turnId,
        sessionId:role.sessionId,previousWindowId:windowId,windowId:target.windowId,source:"ACKNOWLEDGED_CRITIC"});
    }
    if (!created.draft) return created.binding;
    const {draft, failure} = created;
    await pinDraft(run, role, draft, failure);
    if (role.priorNotDispatched || draft.composerEmpty !== false || (draft.attachmentCount != null && draft.attachmentCount !== 0)) throw failure;
    return recoverPromptCopy(run, role, {...binding,windowId:run.preferredWindowId ?? windowId}, draft, failure);
  }

  async function recoverPromptCopy(run, role, binding, target, failure) {
    if (run.workspace !== workspace) throw failure;
    const roleName = roles.find(name => run.roles[name] === role);
    const windowId = role.pendingDraft?.windowId ?? binding.windowId;
    if (!clearPromptCopy || !roleName || !Number.isSafeInteger(target?.tabId) || target.tabId < 0
      || !/^[a-f0-9-]{36}$/iu.test(target.documentId ?? "") || !role.turnId
      || !Number.isSafeInteger(windowId) || windowId < 0
      || role.sessionId !== `web_${run.runId}_${roleName}`
      || binding.runId !== run.runId || binding.sessionId !== role.sessionId) throw failure;
    const candidate = { tabId:target.tabId, windowId, documentId:target.documentId, conversationUrl:provider.rootUrl };
    let bound, proof;
    try {
      ({binding:bound, clearedDraft:proof} = await clearPromptCopy({ binding, target:candidate,
        resolveSource:editable => resolvePromptSource(root, run, candidate, editable) }));
    }
    catch (error) {
      // Preserve the original preflight failure for manual recovery of unrelated drafts.
      if (error.code === "COMPOSER_DRAFT_CHANGED") throw failure;
      throw error;
    }
    if (!proof || bound?.runId !== run.runId || bound.sessionId !== role.sessionId || bound.windowId !== windowId
      || bound.tabId !== candidate.tabId || bound.documentId !== candidate.documentId) throw failure;
    await record(root, run, { event:"ACKNOWLEDGED_PROMPT_COPY_CLEARED", role:roleName,
      turnId:role.turnId, sourceRunId:proof.sourceRunId, sourceRole:proof.sourceRole,
      sourceTurnId:proof.sourceTurnId, sha256:proof.sha256, utf8Bytes:proof.utf8Bytes,
      tabId:bound.tabId, documentId:bound.documentId });
    return bound;
  }

  async function findByRequestId(requestId, question, evidence) {
    if (typeof requestId !== "string" || !/^[a-f0-9-]{36}$/u.test(requestId)) return null;
    const rootEntries = await readdir(root, { withFileTypes:true }).catch(error => error.code === "ENOENT" ? [] : Promise.reject(error));
    for (const entry of rootEntries.filter(item => item.isDirectory() && item.name.startsWith("plain-query-query_"))) {
      const prior = await readRun(root, entry.name.slice("plain-query-".length));
      if (prior?.requestId === requestId) {
        if ((prior.provider ?? CHATGPT_WEB_PROVIDER.provider) !== provider.provider || prior.inputSha256 !== sha256(JSON.stringify([question.trim(), evidence]))) {
          throw Object.assign(new Error("requestId was already used with different input."), { code:"QUERY_REQUEST_CONFLICT" });
        }
        return prior;
      }
    }
    return null;
  }

  async function get(runId) {
    const run = await readRun(root, runId);
    if (!run) return null;
    const transcript = await readFile(path.join(directory(root, runId), "transcript.jsonl"), "utf8").catch(error => {
      if (error.code === "ENOENT") return "";
      throw error;
    });
    return { ...run, turns:transcript.trim() ? transcript.trim().split(/\r?\n/u).map(line => JSON.parse(line)) : [] };
  }

  async function bindSavedRole(run, role) {
    const current = (await web.inspect())?.binding;
    if (current?.sessionId === role.sessionId && current.runId === run.runId
      && current.conversationId === role.binding?.conversationId
      && current.conversationUrl === role.binding?.conversationUrl && current.bindingStatus === "BOUND") return current;
    if (role.binding?.bindingStatus !== "BOUND") throw Object.assign(new Error("Saved reviewer conversation is not exact."), { code:"QUERY_BINDING_UNAVAILABLE" });
    const requested = createWebSessionBinding({ ...role.binding, tabId:null, windowId:null, documentId:null,
      frameId:null, bindingStatus:"NEEDS_REBIND" });
    const rebound = await web.resume({ binding:requested, focus:false });
    if (rebound.sessionId !== role.sessionId || rebound.runId !== run.runId
      || rebound.conversationId !== role.binding.conversationId || rebound.conversationUrl !== role.binding.conversationUrl
      || rebound.bindingStatus !== "BOUND") throw Object.assign(new Error("Saved reviewer conversation changed."), { code:"QUERY_BINDING_UNAVAILABLE" });
    role.binding = rebound;
    await saveRun(root, run);
    return rebound;
  }

  async function create({ requestId, question, evidence }) {
    if (typeof requestId !== "string" || !/^[a-f0-9-]{36}$/u.test(requestId)
      || typeof question !== "string" || !question.trim() || question.length > 12_000
      || typeof evidence !== "string" || !evidence.trim() || evidence.length > 512_000) {
      throw Object.assign(new Error("Question, evidence, and a UUID requestId are required."), { code:"INVALID_QUERY_INPUT" });
    }
    const prior = await findByRequestId(requestId, question, evidence);
    if (prior) return { run:prior, duplicate:true };
    const runId = `query_${randomUUID()}`;
    const run = { runId, requestId, provider:provider.provider, workspace, status:"RUNNING", state:"CREATED", startedAt:new Date().toISOString(),
      question:question.trim(), evidence, criticScopeCheck:true, inputSha256:sha256(JSON.stringify([question.trim(), evidence])),
      roles:Object.fromEntries(roles.map(role => [role, { state:"NOT_STARTED" }])) };
    await saveRun(root, run);
    await record(root, run, { event:"RUN_CREATED", provider:provider.provider, inputSha256:run.inputSha256 });
    return { run, duplicate:false };
  }

  const inspectPrompt = (runId,request) => inspectPromptOnly({runId,request,root,active,web,provider,readRun,
    inspectQueryRecoveryTabs,readQueryPromptInspectionTarget,saveRun,record});
  const approve = createPromptApprover({root,active,provider,readRun,saveRun,record});

  async function resume(runId, rebindRequest = null) {
    if (active.has(runId)) return { ...await readRun(root, runId), state:"RUNNING" };
    active.add(runId);
    try { return await resumeLocked(runId, rebindRequest); } finally { active.delete(runId); }
  }

  async function resumeLocked(runId, rebindRequest) {
    let run = await readRun(root, runId);
    if (!run) throw Object.assign(new Error("Query Run not found."), { code:"QUERY_RUN_NOT_FOUND" });
    if ((run.provider ?? CHATGPT_WEB_PROVIDER.provider) !== provider.provider)
      throw Object.assign(new Error("Saved provider mismatch"), {code:"QUERY_PROVIDER_MISMATCH"});
    if (roles.some(name => run.roles?.[name]?.discardIntent)) {
      throw Object.assign(new Error("Query delivery was marked for discard."), { code:"QUERY_DELIVERY_ABANDONED" });
    }
    try {
      const reuse = rebindRequest?.reuseUnsent === true;
      const selected = run.roles[rebindRequest?.role];
      const replacement = reuse && selected?.state === "NOT_DISPATCHED" ? selected.notDispatched
        : (selected?.state === "PREPARING" || (reuse && selected?.state === "READY_TO_SUBMIT" && selected.reuseTarget))
          && selected.priorNotDispatched;
      if (reuse && (!replacement || provider.provider !== "CHATGPT_WEB")) {
        throw Object.assign(new Error("No proven unsent query to reuse."),{code:"QUERY_REBIND_REQUEST_INVALID"});
      }
      if (replacement) {
        const role = run.roles[rebindRequest.role];
        if (run.status !== "RECOVERY_REQUIRED" || rebindRequest.requestId !== run.requestId
          || role.runId !== runId || !roles.includes(rebindRequest.role) || role.rebindIntent?.state === "STARTED"
          || !Number.isSafeInteger(run.preferredWindowId) || rebindRequest.target?.tabId < 0
          || run.inputSha256 !== sha256(JSON.stringify([run.question, run.evidence]))
          || role.text !== (role.transmission ? queryWireText(rolePrompt(run,rebindRequest.role), run.provider)
            : rolePrompt(run,rebindRequest.role))
          || rebindRequest.turnId !== role.turnId || !Number.isSafeInteger(rebindRequest.target?.tabId)
          || !/^[a-f0-9-]{36}$/iu.test(rebindRequest.target.documentId ?? "")
          || rebindRequest.target.documentId === replacement.documentId
          || (rebindRequest.role === "JUDGE" && run.roles.CRITIC.state !== "ACK_CONFIRMED")) {
          throw Object.assign(new Error("Invalid replacement document."), {code:"QUERY_REBIND_REQUEST_INVALID"});
        }
      } else if (rebindRequest) {
        let role = run.roles?.[rebindRequest.role];
        if (rebindRequest.requestId !== run.requestId || !Number.isSafeInteger(rebindRequest.target?.tabId)
          || !/^[a-f0-9-]{36}$/iu.test(rebindRequest.target?.documentId ?? "") || typeof preflightTarget !== "function") {
          throw Object.assign(new Error("Same-turn rebind request is incomplete or does not match the saved Run."), { code:"QUERY_REBIND_REQUEST_INVALID" });
        }
        const target = { tabId:rebindRequest.target.tabId, documentId:rebindRequest.target.documentId };
        if (!role?.rebindIntent && sameTarget(role?.binding, target)) {
          throw Object.assign(new Error("Same-turn rebind requires a different verified document."), {
            code:"QUERY_REBIND_TARGET_INVALID",
          });
        }
        let turns = (await get(runId)).turns;
        if (role?.rebindIntent?.state === "COMPLETED") {
          if (!sameTarget(role.rebindIntent.target, target)) {
            throw Object.assign(new Error("A different target is already recorded for this turn."), { code:"QUERY_REBIND_TARGET_CONFLICT" });
          }
        } else {
          if (role.rebindIntent && !sameTarget(role.rebindIntent.target, target)) {
            throw Object.assign(new Error("A different target is already recorded for this turn."), { code:"QUERY_REBIND_TARGET_CONFLICT" });
          }
          let proof = role.preSendFailureProof;
          if (!proof) {
            try {
              proof = proveReadyRolePreflightFailure(run, turns, rebindRequest.role, rebindRequest.turnId);
            } catch (historyError) {
              if (historyError.code !== "QUERY_REBIND_PROOF_UNVERIFIED") throw historyError;
              inspectReadyRolePreflightHistory(run, turns, rebindRequest.role, rebindRequest.turnId);
              assertNoTurnDeliveryEvidence(await web.inspectDelivery(), role);
              if (typeof preflightReadOnly !== "function") {
                throw Object.assign(new Error("Read-only preflight is unavailable for the saved reviewer document."), {
                  code:"QUERY_PREFLIGHT_UNAVAILABLE",
                });
              }
              const observed = await preflightReadOnly({ runId, role:rebindRequest.role, turnId:role.turnId,
                sessionId:role.sessionId, binding:structuredClone(role.binding), replacementTarget:target });
              if (!observed || observed.runId !== runId || observed.role !== rebindRequest.role
                || observed.turnId !== role.turnId || observed.sessionId !== role.sessionId
                || observed.tabId !== role.binding.tabId || observed.documentId !== role.binding.documentId) {
                throw Object.assign(new Error("Read-only preflight did not identify the exact saved role document."), {
                  code:"QUERY_REBIND_PROOF_UNVERIFIED",
                });
              }
              if (observed.verified === true) {
                throw Object.assign(new Error("The saved document passed read-only preflight; rebind failure was not observed."), {
                  code:"QUERY_REBIND_PREFLIGHT_NOT_FAILED",
                });
              }
              if (observed.code !== "PLAIN_START_TAB_NOT_VERIFIED") {
                throw Object.assign(new Error("Read-only preflight failed outside the safe composer/tab check."), {
                  code:observed.code ?? "QUERY_REBIND_PROOF_UNVERIFIED", failedChecks:observed.failedChecks ?? null,
                });
              }
              const observedFailure = Object.assign(new Error("The saved document did not pass read-only pre-send preflight."), {
                code:observed.code, failedChecks:observed.failedChecks ?? null,
              });              await recordRolePreflightFailure(root, run, rebindRequest.role, role, observedFailure);
              if (observedFailure.code !== "PLAIN_START_TAB_NOT_VERIFIED") throw observedFailure;
              const refreshed = await get(runId);
              ({ turns } = refreshed);
              delete refreshed.turns;
              run = refreshed;
              role = run.roles?.[rebindRequest.role];
              proof = proveReadyRolePreflightFailure(run, turns, rebindRequest.role, rebindRequest.turnId);
            }
            assertNoTurnDeliveryEvidence(await web.inspectDelivery(), role);
            role.preSendFailureProof = proof;
            await saveRun(root, run);
            await record(root, run, { event:"PRE_SEND_REBIND_PROOF_CONFIRMED", role:rebindRequest.role,
              turnId:role.turnId, sessionId:role.sessionId, documentId:role.binding.documentId, proof });
          } else if (proof.runId !== runId || proof.role !== rebindRequest.role || proof.turnId !== role.turnId
            || proof.failedDocumentId !== role.binding.documentId || proof.sendAttempted !== false
            || proof.browserDispatchStarted !== false || proof.userMessageObserved !== false) {
            throw Object.assign(new Error("Persisted pre-send proof does not match this turn."), { code:"QUERY_REBIND_PROOF_UNVERIFIED" });
          }
          if (!role.rebindIntent) {
            role.rebindIntent = { target, proof, state:"STARTED", startedAt:new Date().toISOString() };
            await saveRun(root, run);
            await record(root, run, { event:"ROLE_REBIND_STARTED", role:rebindRequest.role, turnId:role.turnId,
              sessionId:role.sessionId, previousTabId:role.binding.tabId, previousDocumentId:role.binding.documentId,
              targetTabId:target.tabId, targetDocumentId:target.documentId, proof });
          }
          const inspectedBeforeRebind = (await web.inspect())?.binding;
          const alreadyRebound = inspectedBeforeRebind?.runId === runId && inspectedBeforeRebind?.sessionId === role.sessionId
            && inspectedBeforeRebind?.tabId === target.tabId && inspectedBeforeRebind?.documentId === target.documentId;
          if (!alreadyRebound) {
            const verified = await preflightTarget({ runId, role:rebindRequest.role, turnId:role.turnId,
              sessionId:role.sessionId, priorBinding:structuredClone(role.binding), target });
            if (verified?.verified !== true || verified.tabId !== target.tabId || verified.documentId !== target.documentId
              || verified.composerEmpty !== true || verified.attachmentsPresent !== false || verified.busy !== false
            || verified.generating !== false || verified.conflictOwnership !== false || verified.visible !== true
            || verified.hasFocus !== true) {
              throw Object.assign(new Error("Replacement document failed Bridge preflight."), { code:"QUERY_REBIND_PREFLIGHT_FAILED" });
            }
            if (verified.clearedDraft) await record(root, run, { event:"VERIFIED_PROMPT_COPY_CLEARED",
              role:rebindRequest.role, turnId:role.turnId, sourceRunId:verified.clearedDraft.sourceRunId,
              sourceRole:verified.clearedDraft.sourceRole, sourceTurnId:verified.clearedDraft.sourceTurnId,
              tabId:target.tabId, documentId:target.documentId, utf8Bytes:verified.clearedDraft.utf8Bytes,
              sha256:verified.clearedDraft.sha256 });
          }
          const inspectedBinding = (await web.inspect())?.binding;
          let rebound = inspectedBinding?.runId === runId && inspectedBinding?.sessionId === role.sessionId
            && inspectedBinding?.tabId === target.tabId && inspectedBinding?.documentId === target.documentId
            ? inspectedBinding : null;
          if (!rebound) {
            const oldBinding = role.rebindIntent.previousBinding ?? role.binding;
            if (!inspectedBinding || inspectedBinding.runId !== runId || inspectedBinding.sessionId !== role.sessionId
              || (inspectedBinding.documentId !== oldBinding.documentId
                && inspectedBinding.documentId !== target.documentId)) {
              throw Object.assign(new Error("Active Bridge binding changed during same-turn rebind."), { code:"QUERY_BINDING_CHANGED" });
            }
            const requested = createWebSessionBinding({ ...role.binding, tabId:null, windowId:null, documentId:null,
              frameId:null, ...(role.binding.conversationId === null ? { conversationUrl:null, conversationId:null, title:null } : {}),
              bindingStatus:"NEEDS_REBIND" });
            rebound = await web.rebind({ binding:requested, tabId:target.tabId, focus:false });
          }
          if (rebound?.runId !== runId || rebound.sessionId !== role.sessionId
            || rebound.tabId !== target.tabId || rebound.documentId !== target.documentId
            || rebound.conversationUrl !== (role.binding.conversationUrl ?? provider.rootUrl)
            || !["ROOT_READY", "BOUND"].includes(rebound.bindingStatus)) {
            throw Object.assign(new Error("Bridge did not confirm the requested replacement document."), { code:"QUERY_REBIND_UNCONFIRMED" });
          }
          role.binding = rebound;
          role.rebindIntent = { ...role.rebindIntent, state:"COMPLETED", completedAt:new Date().toISOString() };
          role.state = "READY_TO_SUBMIT";
          run.priorRecoveryError ??= run.error;
          run.error = null;
          await saveRun(root, run);
          await record(root, run, { event:"ROLE_REBOUND", role:rebindRequest.role, turnId:role.turnId,
            sessionId:role.sessionId, tabId:target.tabId, documentId:target.documentId,
            bindingStatus:rebound.bindingStatus, proof:role.rebindIntent.proof });
        }
      }
      run.status = "RUNNING";
      for (const roleName of roles) {
        const role = run.roles[roleName];
        if (role.state === "ACK_CONFIRMED") {
          await cleanupAcknowledgedRoleTab(web, root, run, roleName);
          continue;
        }
        const reuseUnsent = reuse && rebindRequest.role === roleName;
        let reuseDraft = null;
        const initialState = role.state;
        role.runId = run.runId;
        if (role.transmission) {
          const original = rolePrompt(run, roleName);
          const fp = queryFingerprint(original, provider.provider);
          if (role.transmission.provider !== provider.provider || role.transmission.originalSha256 !== sha256(original)
            || role.transmission.originalUtf8Bytes !== Buffer.byteLength(original)
            || role.text !== queryWireText(original, provider.provider)
            || fp.sha256 !== role.transmission.sha256 || fp.utf8Bytes !== role.transmission.utf8Bytes) {
            throw Object.assign(new Error("Query transmission changed."), {code:"QUERY_TRANSMISSION_MISMATCH"});
          }
        }
        if (role.turnId) onTurn(runId, roleName, role.turnId);
        if (role.state === "NOT_STARTED") {
          role.sessionId = `web_${runId}_${roleName}`;
          role.turnId = `plain_turn_${randomUUID()}`;
          onTurn(runId, roleName, role.turnId);
          const original = rolePrompt(run, roleName);
          role.text = queryWireText(original, provider.provider);
          role.transmission = { provider:provider.provider, originalSha256:sha256(original),
            originalUtf8Bytes:Buffer.byteLength(original), ...queryFingerprint(role.text, provider.provider) };
          role.pendingDraft = null;
          role.state = "PREPARING";
          await saveRun(root, run);
          await record(root, run, { event:"ROLE_PREPARING", role:roleName, turnId:role.turnId, sessionId:role.sessionId });
        }
        if (role.state === "NOT_DISPATCHED") {
          const proof = role.notDispatched;
          const delivery = await web.inspectDelivery();
          currentAttempt(run, roleName, (await get(runId)).turns, "retry");
          assertNoTurnDeliveryEvidence(delivery, role);
          delete role.reuseTarget;
          role.priorNotDispatched = proof;
          role.pendingDraft = null;
          role.state = "PREPARING";
          await saveRun(root, run);
          await record(root, run, { event:"TURN_NOT_DISPATCHED_REBIND_STARTED", role:roleName,
            turnId:role.turnId, previousDocumentId:proof.documentId });
        }
        if (role.state === "PREPARING" || reuseUnsent) {
          // Older ledgers omitted the target even after a failed document check.
          // Only migrate them once. Explicit null means no document was allocated.
          if (!Object.hasOwn(role,"pendingDraft")) {
            role.pendingDraft = ["WEB_DOCUMENT_CHANGED","TAB_NAVIGATION_IN_PROGRESS"].includes(run.error)
              ? {turnId:role.turnId} : null;
            await saveRun(root,run);
          }
          const windowId = run.preferredWindowId ?? role.pendingDraft?.windowId ?? null;
          if (initialState === "PREPARING" || reuseUnsent) currentAttempt(run, roleName, (await get(runId)).turns, "prepare");
          if (replacement && roleName === rebindRequest.role) {
            const {tabId,documentId} = rebindRequest.target;
            const result = await rebindQueryDocument({web,role,name:roleName,target:{tabId,documentId},windowId,reuseUnsent,inspectUnsentDraft,
              rootUrl:provider.rootUrl,inspect:inspectDraftTabs,verifyEmpty:verifyEmptyDraft,explicit:true});
            role.binding = result.bound;
            reuseDraft = result.restored;
            if (reuseDraft) role.reuseTarget = {tabId,documentId};
            await record(root,run,{event:reuseDraft ? "UNSENT_QUERY_DOCUMENT_REVERIFIED" : "EMPTY_QUERY_DOCUMENT_REVERIFIED",role:roleName,turnId:role.turnId,
              tabId,documentId,previousTabId:role.pendingDraft?.tabId,previousDocumentId:role.pendingDraft?.documentId});
          } else role.binding = await prepareRoleRoot(run, role, roleName, windowId);
          const expectedWindow = run.preferredWindowId ?? windowId ?? role.pendingDraft?.windowId;
          if (role.binding?.sessionId !== role.sessionId || role.binding.runId !== runId
            || !["ROOT_READY", "BOUND"].includes(role.binding.bindingStatus)
            || !Number.isSafeInteger(role.binding.tabId) || typeof role.binding.documentId !== "string"
            || !Number.isSafeInteger(role.binding.windowId) || role.binding.windowId < 0
            || (expectedWindow != null && role.binding.windowId !== expectedWindow)) {
            throw Object.assign(new Error("Tab preparation did not confirm the exact reviewer document."), { code:"QUERY_TAB_PREFLIGHT_FAILED" });
          }
          delete role.pendingDraft;
          if (run.preferredWindowId == null) {
            run.preferredWindowId = role.binding.windowId;
            await record(root,run,{event:"ROLE_WINDOW_SELECTED",role:roleName,sessionId:role.sessionId,
              windowId:role.binding.windowId,source:"VERIFIED_ROLE_DOCUMENT"});
          }
          role.state = "READY_TO_SUBMIT";
          await saveRun(root, run);
          await record(root, run, { event:"ROLE_DOCUMENT_BOUND", role:roleName, turnId:role.turnId,
            sessionId:role.sessionId, tabId:role.binding.tabId, documentId:role.binding.documentId,
            bindingStatus:role.binding.bindingStatus });
        }
        if (role.state === "SUBMITTING") {
          const approvals = await promptApprovals(root,run,role);
          if (role.promptReview?.status === "PENDING" && !matchingReviewApproval(role.promptReview, approvals)) {
            run.status = run.state = "RECOVERY_REQUIRED";
            // Cleanup of an acknowledged role may already have persisted RUNNING.
            // Approval reads the ledger again, including after a process restart.
            await saveRun(root, run);
            return run;
          }
          const inspected = await web.inspectDelivery();
          if (inspected.lastAcknowledgedDelivery?.deliveryId === role.turnId) {
            if (role.stateBeforeAck !== "RESPONSE_SAVED" || !role.response) {
              run.status = "RECOVERY_REQUIRED"; run.state = "RECOVERY_REQUIRED"; role.recovery = "ACK_WITHOUT_DURABLE_RESPONSE";
              await saveRun(root, run); return run;
            }
            role.state = "ACK_CONFIRMED";
            await saveRun(root, run);
            await record(root, run, { event:"ACK_CONFIRMED_RECOVERED", role:roleName, turnId:role.turnId });
            await cleanupAcknowledgedRoleTab(web, root, run, roleName);
            continue;
          }
          let response = inspected.completedDelivery;
          const cached = response?.turnId === role.turnId;
          let userMessageIdentity = null;
          const held = role.queryObservation?.status==="HELD" || response?.evidence?.pendingPrompt;
          const failedCapture = cached && !held && response.evidence?.decisionEvidence?.status === "FAILED"
            && response.evidence.decisionEvidence.code === "EVIDENCE_INVALID_RECORD";
          if (held || !cached || failedCapture || isRecoveredQuery(response, role)) {
            const turns = (await get(runId)).turns;
            const sent = turns.filter(event => event.runId === runId && event.role === roleName
              && event.turnId === role.turnId && event.event === "UI_SEND_ATTEMPT_CONFIRMED");
            if (held) {
              response = cached && approvedHeldResponse(response,role,inspected,sent,approvals,provider);
              if (!response) {
                run.status=run.state="RECOVERY_REQUIRED";
                role.recovery="HELD_RESPONSE_UNCONFIRMED";
                await saveRun(root,run);
                return run;
              }
            } else if (sent.length === 1) userMessageIdentity = queryRecoveryIdentity(run, role, sent[0]);
            else if (!sent.length && failedCapture) {
              const witness = submissionWitness(run,roleName,turns,inspected);
              if (witness && (!role.submissionWitness || JSON.stringify(role.submissionWitness)===JSON.stringify(witness))) {
                if (!role.submissionWitness) {
                  role.submissionWitness = witness;
                  await saveRun(root,run);
                  await record(root,run,{event:"QUERY_SUBMISSION_WITNESS_VERIFIED",role:roleName,turnId:role.turnId,
                    source:"COMPOSER_AND_SUBMITTED_USER",wire:witness.wire,responseSha256:witness.responseSha256});
                }
                userMessageIdentity = witness.identity;
              }
            } else if (!sent.length && role.submissionWitness && response?.evidence?.savedResponseRecovery
              && response.evidence.assistantMessageId===role.submissionWitness.assistantId
              && sha256(response.rawText)===role.submissionWitness.responseSha256
              && sha256(response.binding.conversationUrl)===role.submissionWitness.route) {
              userMessageIdentity = role.submissionWitness.identity;
            }
          }
          if (failedCapture && (!userMessageIdentity || userMessageIdentity.id !== response.evidence.userMessageId
            || response.binding?.runId !== runId || response.binding.sessionId !== role.sessionId
            || response.evidence.responseAssociation !== "DIRECT_DOM_ORDER"
            || !response.evidence.assistantMessageId || !response.rawText?.trim())) {
            run.status = run.state = "RECOVERY_REQUIRED";
            role.recovery = "EVIDENCE_RECAPTURE_IDENTITY_UNCONFIRMED";
            await saveRun(root, run);
            return run;
          }
          if (!cached || failedCapture) {
            const recovered = await inspectQueryRecovery({root,run,roleName,web,provider,inspected,userMessageIdentity,
              approvals:role.promptReview?.source==="USER_MESSAGE_TEXT" ? [] : approvals,inspectQueryRecoveryTabs,saveRun,record});
            if (!recovered) return run;
            const fresh = recovered.completedDelivery;
            if (failedCapture && (fresh?.rawText !== response.rawText
              || fresh?.evidence?.userMessageId !== response.evidence.userMessageId
              || fresh?.evidence?.assistantMessageId !== response.evidence.assistantMessageId
              || !fresh?.evidence?.savedResponseRecovery)) {
              run.status = run.state = "RECOVERY_REQUIRED";
              role.recovery = "EVIDENCE_RECAPTURE_MISMATCH";
              await saveRun(root, run);
              return run;
            }
            response = fresh;
          }
          if (!validResponse(response, role, userMessageIdentity, approvals)) {
            run.status = "RECOVERY_REQUIRED"; run.state = "RECOVERY_REQUIRED";
            role.recovery = cached ? "SAME_TURN_RESPONSE_INVALID" : "SAME_TURN_RESPONSE_NOT_CONFIRMED";
            await saveRun(root, run); return run;
          }
          if (role.promptReview) role.promptReview.status = response.evidence?.promptApproval?.sha256 === role.promptReview.observed.sha256
            ? "APPLIED" : "SUPERSEDED";
          if (response.evidence?.promptApproval) {
            role.appliedPromptApproval = response.evidence.promptApproval;
            await record(root,run,{event:"QUERY_PROMPT_APPROVAL_APPLIED",role:roleName,turnId:role.turnId,approval:role.appliedPromptApproval});
          }
          role.response = response.rawText; role.browserReceipt = responseReceipt(response);
          role.binding = response.binding; role.state = "RESPONSE_SAVED"; role.stateBeforeAck = "RESPONSE_SAVED";
          await saveRun(root, run);
          await record(root, run, { event:"RESPONSE_RECOVERED", role:roleName, turnId:role.turnId, browserReceipt:role.browserReceipt });
          await record(root, run, { event:"PERSISTED", role:roleName, turnId:role.turnId,
            conversationId:role.binding.conversationId, browserReceipt:role.browserReceipt,
            responseSha256:role.browserReceipt.response?.sha256, responseUtf8Bytes:role.browserReceipt.response?.utf8Bytes });
        }
        if (role.state === "READY_TO_SUBMIT") {
          if (role.reuseTarget && !reuseDraft) throw Object.assign(new Error("Explicit restored draft request required."),{code:"QUERY_REBIND_REQUEST_INVALID"});
          if (initialState === "READY_TO_SUBMIT" && !reuseDraft) currentAttempt(run, roleName, (await get(runId)).turns, "prepare");
          if (typeof preflight !== "function" || typeof finalPreflight !== "function") throw Object.assign(new Error("Role-specific Bridge preflight is required."), { code:"QUERY_PREFLIGHT_UNAVAILABLE" });
          let verified;
          try {
            const inspect = () => preflight({ runId, role:roleName, turnId:role.turnId, reuseDraft,
              sessionId:role.sessionId, binding:structuredClone(role.binding) });
            try { verified = await inspect(); }
            catch (error) {
              if (error.code !== "PLAIN_START_TAB_NOT_VERIFIED" || error.failedChecks?.length !== 1
                || error.failedChecks[0] !== "composerEmpty") throw error;
              if (role.priorNotDispatched) throw error;
              await recoverPromptCopy(run, role, role.binding, role.binding, error);
              verified = await inspect();
            }
          } catch (error) {
            await recordRolePreflightFailure(root, run, roleName, role, error);
            throw error;
          }
          if (verified?.verified !== true || verified.tabId !== role.binding.tabId
            || verified.documentId !== role.binding.documentId || verified.composerEmpty !== !reuseDraft
            || verified.attachmentsPresent !== false || verified.conflictOwnership !== false
            || verified.visible !== true || verified.hasFocus !== true
            || verified.busy !== false || verified.generating !== false
            || !/^[a-f0-9]{64}$/u.test(verified.ownershipFingerprint ?? "")) {
            throw Object.assign(new Error("The exact reviewer document did not pass the Bridge preflight."), { code:"QUERY_TAB_PREFLIGHT_FAILED" });
          }
          role.lastPreflight = { at:new Date().toISOString(), tabId:verified.tabId,
            documentId:verified.documentId, composerEmpty:!reuseDraft, attachmentsPresent:false, conflictOwnership:false,
            visible:true, hasFocus:true, busy:false, generating:false,
            ownershipFingerprint:verified.ownershipFingerprint };
          await record(root, run, { event:"TAB_PREFLIGHT_CONFIRMED", role:roleName, turnId:role.turnId,
            sessionId:role.sessionId, tabId:verified.tabId, documentId:verified.documentId,
            composerEmpty:!reuseDraft, attachmentsPresent:false, conflictOwnership:false });
          try {
            const finalCheck = await finalPreflight({ runId, role:roleName, turnId:role.turnId, reuseDraft,
              sessionId:role.sessionId, binding:structuredClone(role.binding) });
            if (finalCheck?.verified !== true || finalCheck.tabId !== role.binding.tabId
              || finalCheck.documentId !== role.binding.documentId || finalCheck.visible !== true
              || finalCheck.hasFocus !== true || finalCheck.composerEmpty !== !reuseDraft
              || finalCheck.attachmentsPresent !== false || finalCheck.busy !== false
              || finalCheck.generating !== false || finalCheck.conflictOwnership !== false
              || finalCheck.ownershipFingerprint !== role.lastPreflight.ownershipFingerprint) {
              throw Object.assign(new Error("The exact reviewer document changed after preflight."), { code:"QUERY_FINAL_PREFLIGHT_FAILED" });
            }
          } catch (error) {
            await recordRolePreflightFailure(root, run, roleName, role, error);
            throw error;
          }
          if (reuseDraft) await verifyRestoredQuery(role,role.binding,inspectUnsentDraft,reuseDraft);
          const approvals = await promptApprovals(root,run,role);
          const immediatelyBeforeSend = (await web.inspect())?.binding;
          if (!immediatelyBeforeSend || immediatelyBeforeSend.runId !== runId
            || immediatelyBeforeSend.sessionId !== role.sessionId
            || immediatelyBeforeSend.tabId !== verified.tabId
            || immediatelyBeforeSend.documentId !== verified.documentId
            || immediatelyBeforeSend.bindingStatus !== role.binding.bindingStatus) {
            throw Object.assign(new Error("The Bridge-verified document changed before the send call."), { code:"QUERY_BINDING_CHANGED" });
          }
          role.state = "SUBMITTING";
          await saveRun(root, run);
          await record(root, run, { event:"TURN_CALL_STARTED", role:roleName, turnId:role.turnId,
            sessionId:role.sessionId, conversationId:role.binding.conversationId, documentId:role.binding.documentId,
            dispatchStatus:"CALL_STARTED_NOT_SEND_PROOF", sent:role.text, ...(reuseDraft ? {reusedDraft:true} : {}) });
          let handle;
          try {
            const text = queryWireText(role.text, provider.provider);
            handle = await web.submitTurn({ runId, turnId:role.turnId, controllerMessageId:role.turnId,
              text, plainText:true,
              ...(provider.provider === "CHATGPT_WEB" ? {sentPrefix:sentPrefix(text)} : {}),
              ...(approvals.length ? {promptApprovals:approvals} : {}), ...(reuseDraft ? {reuseDraft} : {}),
              parseResponse:raw => ({ body:raw, packetText:raw, packet:{} }) });
          } catch (error) {
            return await persistSubmissionFailure(root, run, roleName, role, error);
          }
          const completion = Promise.allSettled([handle.completion]); // Observe rejection before transcript I/O.
          await record(root, run, { event:"BROWSER_PROMPT_REQUEST_ACCEPTED", role:roleName, turnId:role.turnId,
            documentId:role.binding.documentId, tabId:role.binding.tabId });
          const [result] = await completion;
          if (result.status === "rejected") return await persistSubmissionFailure(root, run, roleName, role, result.reason);
          const response = result.value;
          const submitted = response?.evidence?.promptSubmission?.submitted;
          if (submitted?.submittedBodySource === "PILOT_APPROVED_COPY") {
            const applied = approvals.find(a=>a.reviewId === submitted.promptApproval?.reviewId
              && a.sha256 === submitted.submittedBodySha256 && a.utf8Bytes === submitted.submittedBodyUtf8Bytes);
            if (!applied) throw Object.assign(new Error("No matching approval"),{code:"QUERY_REVIEW_INVALID"});
            role.appliedPromptApproval = applied;
            await record(root,run,{event:"QUERY_PROMPT_APPROVAL_APPLIED",role:roleName,turnId:role.turnId,approval:applied});
          }
          if (!validResponse(response, role) || response.binding.sessionId !== role.sessionId) {
            throw Object.assign(new Error("Reviewer response could not be attributed to its turn."), { code:"QUERY_RESPONSE_UNCONFIRMED" });
          }
          await record(root, run, { event:"UI_SEND_ATTEMPT_CONFIRMED", role:roleName, turnId:role.turnId,
            documentId:role.binding.documentId, tabId:role.binding.tabId,
            observedUserMessageId:response.binding.lastObservedUserMessageId ?? null,
            userMessageIdentity:response.evidence?.userMessageIdentity ?? null,
            source:"same-turn-confirmed-reviewer-response" });
          role.response = response.rawText; role.browserReceipt = responseReceipt(response);
          role.responseCapture = role.browserReceipt.responseCapture;
          role.binding = response.binding; role.state = "RESPONSE_SAVED"; role.stateBeforeAck = "RESPONSE_SAVED";
          await saveRun(root, run);
          await record(root, run, { event:"PERSISTED", role:roleName, turnId:role.turnId,
            conversationId:role.binding.conversationId, received:role.response, responseCapture:role.responseCapture,
            browserReceipt:role.browserReceipt });
        }
        if (role.state === "RESPONSE_SAVED") {
          const delivery = await web.inspectDelivery();
          const ackReceipt = delivery.lastAcknowledgedDelivery;
          if (ackReceipt?.deliveryId === role.turnId && ackReceipt.sessionId === role.sessionId
            && ackReceipt.runId === runId && ackReceipt.conversationUrl === role.binding?.conversationUrl) {
            role.state = "ACK_CONFIRMED";
            await saveRun(root, run);
            await record(root, run, { event:"ACK_CONFIRMED_RECOVERED", role:roleName, turnId:role.turnId });
            await cleanupAcknowledgedRoleTab(web, root, run, roleName);
            continue;
          }
          const heldAck = role.queryObservation?.status==="HELD";
          const completed = delivery.completedDelivery;
          const receipt = completed?.rawText && completed.rawText===role.response && responseReceipt(completed);
          // A late response may have completed on the extension while the server
          // still owns an ambiguous Turn. ACK that exact saved delivery without
          // starting another session operation.
          const exactAck = !heldAck && receipt && receipt.captureId===role.browserReceipt?.captureId
            && receipt.manifestSha256 && receipt.manifestSha256===role.browserReceipt.manifestSha256
            && receipt.response.sha256===role.browserReceipt.response?.sha256
            && completed.turnId===role.turnId && delivery.currentDeliveryId===role.turnId
            && delivery.extensionBusy===false && delivery.sessionId===role.sessionId && delivery.runId===runId
            && role.binding?.bindingStatus==="BOUND" && role.binding.sessionId===role.sessionId && role.binding.runId===runId
            && ["runId","sessionId","conversationUrl","conversationId","documentId","tabId","frameId"].every(key=>
              role.binding[key]!=null && delivery[key]===role.binding[key] && completed.binding[key]===role.binding[key]);
          if (!heldAck && !exactAck) await bindSavedRole(run, role);
          const ack = await web.acknowledgeDelivery({ turnId:role.turnId,
            ...(heldAck ? {expected:{...role.binding,
              promptApproval:{...role.appliedPromptApproval,captureId:role.browserReceipt.captureId}}}
              : exactAck ? {expected:role.binding} : {}) });
          if (ack?.currentDeliveryId !== null || ack.runId !== runId || ack.sessionId !== role.sessionId
            || ack.conversationUrl !== role.binding.conversationUrl) {
            run.status = "RECOVERY_REQUIRED"; run.state = "RECOVERY_REQUIRED"; role.recovery = "ACK_UNCONFIRMED";
            await saveRun(root, run); return run;
          }
          await web.confirmDeliveryAcknowledgement?.({ turnId:role.turnId, sessionId:role.sessionId,
            runId, conversationUrl:role.binding.conversationUrl });
          role.state = "ACK_CONFIRMED";
          await saveRun(root, run);
          await record(root, run, { event:"ACK_CONFIRMED", role:roleName, turnId:role.turnId });
        }
        if (role.state !== "ACK_CONFIRMED") {
          run.status = "RECOVERY_REQUIRED"; run.state = "RECOVERY_REQUIRED";
          await saveRun(root, run); return run;
        }
        await cleanupAcknowledgedRoleTab(web, root, run, roleName);
      }
      if (run.error) {
        run.priorRecoveryError = run.error;
        run.error = null;
      }
      run.status = "COMPLETED"; run.state = "COMPLETED"; run.completedAt = new Date().toISOString();
      await saveRun(root, run);
      await record(root, run, { event:"RUN_COMPLETED" });
      return run;
    } catch (error) {
      run.status = "RECOVERY_REQUIRED"; run.state = "RECOVERY_REQUIRED"; run.error = error.code ?? "QUERY_FAILED";
      await saveRun(root, run);
      await record(root, run, { event:"RUN_RECOVERY_REQUIRED", code:run.error });
      return run;
    }
  }

  return Object.freeze({ create, findByRequestId, get, resume, approve, inspectPrompt, isActive:runId => active.has(runId) });
}
