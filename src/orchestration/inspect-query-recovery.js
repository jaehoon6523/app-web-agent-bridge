import { randomUUID } from "node:crypto";
import { queryFingerprint, sha256 } from "./query-response-receipt.js";
import { promptApprovals, recordPromptMismatch } from "./query-prompt-review.js";

// Explicit inspection cannot enter the response capture, ACK or next-role loop.
export async function inspectPromptOnly({runId,request,root,active,web,provider,readRun,
  inspectQueryRecoveryTabs,readQueryPromptInspectionTarget,saveRun,record}) {
  const reject = () => { throw Object.assign(new Error("Invalid inspection owner"),{code:"QUERY_INSPECTION_INVALID"}); };
  if (active.has(runId) || !["CRITIC","JUDGE"].includes(request?.role)) reject();
  active.add(runId);
  try {
    const run = await readRun(root,runId), role = run?.roles?.[request.role];
    if (provider.provider !== "CHATGPT_WEB" || run?.provider !== provider.provider || role?.state !== "SUBMITTING"
      || run.status !== "RECOVERY_REQUIRED" || role.discardIntent || role.response || role.runId !== runId
      || request.requestId !== run.requestId || request.turnId !== role.turnId) reject();
    if (role.promptReview?.status === "PENDING") return {review:role.promptReview,cached:true};
    const inspected = await web.inspectDelivery();
    if (inspected.currentDeliveryId !== role.turnId || inspected.runId !== runId || inspected.sessionId !== role.sessionId
      || inspected.completedDelivery || inspected.lastAcknowledgedDelivery?.deliveryId === role.turnId) reject();
    const binding = role.binding;
    const {tabs} = await inspectQueryRecoveryTabs();
    const original = tabs.find(t=>t.tabId===binding.tabId);
    const candidates = tabs.filter(t=>provider.conversationIdFromUrl(t.url) && provider.canonicalize(t.url)===t.url);
    const tab = original ?? (candidates.length===1 ? candidates[0] : null);
    if (!tab?.ready || tab.busy !== false || tab.generating !== false || tab.composerEmpty !== true
      || tab.attachmentsPresent !== false || tab.frameId !== 0 || (original ? tab.windowId !== binding.windowId : tab.pageUrl !== tab.url)) reject();
    const target = await readQueryPromptInspectionTarget(root,runId,role.turnId,tab.url);
    if (target?.userMessageIdentity?.kind !== "PROVIDER_STABLE") reject();
    const approved = role.promptReview?.status === "APPROVED";
    const approval = approved && (await promptApprovals(root,run,role)).find(a=>a.reviewId===role.promptReview.id);
    if (approved && !approval?.anchor) reject();
    const {queryCopy:copy,verifiedReview} = await web.inspectDelivery({queryOwner:{binding,inspected},recoverQuery:{
      runId,turnId:role.turnId,sessionId:role.sessionId,inspectPromptOnly:true,inspectionTabId:tab.tabId,
      ...(approved ? {verifyApproval:true,promptApprovals:[approval]} : {}),
      conversationUrl:tab.url,conversationId:provider.conversationIdFromUrl(tab.url),
      priorTabId:binding.tabId,priorDocumentId:binding.documentId,
      userMessageId:target.userMessageId,userMessageIdentity:target.userMessageIdentity,
      expectedUserBodySha256:target.expectedUserBodySha256,expectedUserBodyUtf8Bytes:target.expectedUserBodyUtf8Bytes,
    }},randomUUID());
    if (approved) {
      if (verifiedReview?.reviewId!==approval.reviewId || verifiedReview.source!=="APPROVED_TURN_DOM"
        || verifiedReview.turnId!==role.turnId || verifiedReview.tabId!==tab.tabId
        || verifiedReview.sha256!==approval.anchor.body.sha256 || verifiedReview.utf8Bytes!==approval.anchor.body.utf8Bytes) reject();
      return {verifiedReview};
    }
    if (copy?.status !== "CAPTURED" || copy.runId !== runId || copy.turnId !== role.turnId
      || copy.userMessageId !== target.userMessageId || typeof copy.text !== "string" || !copy.text.trim()
      || sha256(copy.text) !== copy.sha256 || Buffer.byteLength(copy.text) !== copy.utf8Bytes) reject();
    if (copy.sha256 === target.expectedUserBodySha256 && copy.utf8Bytes === target.expectedUserBodyUtf8Bytes)
      return {exact:true,sha256:copy.sha256,utf8Bytes:copy.utf8Bytes};
    if (!await recordPromptMismatch(root,run,role,copy,target.userMessageId)) reject();
    await saveRun(root,run);
    await record(root,run,{event:"QUERY_PROMPT_REVIEW_REQUIRED",role:request.role,turnId:role.turnId,review:role.promptReview});
    return {review:role.promptReview};
  } finally { active.delete(runId); }
}

export async function inspectQueryRecovery({root,run,roleName,web,provider,inspected,userMessageIdentity,
  approvals,inspectQueryRecoveryTabs,saveRun,record}) {
  const runId = run.runId, role = run.roles[roleName];
  try {
    const userMessageId = userMessageIdentity?.id ?? null;
    const wire = userMessageId ? queryFingerprint(role.text, provider.provider) : null;
    const expectedUserBodySha256 = wire?.sha256 ?? null;
    const expectedUserBodyUtf8Bytes = wire?.utf8Bytes ?? null;
    let conversationUrl = role.binding?.conversationUrl;
    let conversationId = role.binding?.conversationId;
    if ((!conversationUrl || !conversationId) && userMessageId && role.binding?.bindingStatus === "ROOT_READY"
      && role.binding.conversationUrl === provider.rootUrl && role.binding.conversationId === null
      && typeof inspectQueryRecoveryTabs === "function") {
      const snapshot = await inspectQueryRecoveryTabs();
      const candidates = (snapshot?.tabs ?? []).filter(tab => provider.canonicalize(tab.url) === tab.url && provider.conversationIdFromUrl(tab.url));
      if (candidates.length === 1) {
        const [candidate] = candidates;
        if (candidate.pageUrl === candidate.url && candidate.pageStatus === "READY" && candidate.ready === true
          && candidate.busy === false && candidate.generating === false && candidate.composerEmpty === true
          && candidate.attachmentsPresent === false && candidate.frameId === 0
          && /^[a-f0-9-]{36}$/u.test(candidate.documentId ?? "")) {
          conversationUrl = candidate.url;
          conversationId = provider.conversationIdFromUrl(candidate.url);
        }
      }
    }
    if (userMessageId && inspected.currentDeliveryId === role.turnId
      && inspected.sessionId === role.sessionId && inspected.runId === runId
      && inspected.lastAcknowledgedDelivery?.deliveryId !== role.turnId && conversationUrl && conversationId) {
      if (role.promptReview?.status==="APPROVED" && !approvals.some(a=>a.reviewId===role.promptReview.id))
        throw Object.assign(new Error("Missing approved review"),{code:"QUERY_REVIEW_INVALID"});
      const diagnosticRequestId = randomUUID();
      const recoveryStartedAt = Date.now();
      role.recoveryAttempt = { diagnosticRequestId, startedAt:recoveryStartedAt };
      await saveRun(root, run);
      await record(root, run, { event:"QUERY_RESPONSE_RECOVERY_ATTEMPT_STARTED", role:roleName,
        turnId:role.turnId, diagnosticRequestId, startedAt:recoveryStartedAt });
      return await web.inspectDelivery({ queryOwner:{binding:role.binding, inspected},
        recoverQuery:{ runId, sessionId:role.sessionId, turnId:role.turnId,
        ...(provider.provider === "CHATGPT_WEB" ? {reviewMismatch:true,promptApprovals:approvals} : {}),
        userMessageId, userMessageIdentity, expectedUserBodySha256, expectedUserBodyUtf8Bytes,
        allowDocumentLocalRebind:userMessageIdentity.kind === "DOCUMENT_LOCAL",
        conversationUrl, conversationId,
        priorTabId:role.binding.tabId, priorDocumentId:role.binding.documentId } }, diagnosticRequestId);
    } else return await web.inspectDelivery({ refreshCompleted:true });
  } catch (error) {
    run.status = "RECOVERY_REQUIRED"; run.state = "RECOVERY_REQUIRED"; role.recovery = error.code ?? "SAME_TURN_INSPECTION_FAILED";
    if (error.code === "QUERY_PROMPT_REVIEW_REQUIRED") {
      if (await recordPromptMismatch(root,run,role,error.queryCopy,userMessageIdentity?.id)) {
        await record(root,run,{event:"QUERY_PROMPT_REVIEW_REQUIRED",role:roleName,turnId:role.turnId,review:role.promptReview});
      } else role.recovery = "QUERY_PROMPT_COPY_UNCONFIRMED";
    }
    if (error.receiptDiagnostics) {
      role.recoveryDiagnostics = structuredClone(error.receiptDiagnostics);
      await record(root, run, { event:"QUERY_RESPONSE_RECOVERY_DIAGNOSTICS", role:roleName,
        turnId:role.turnId, diagnostics:role.recoveryDiagnostics });
    }
    await saveRun(root, run);
    return null;
  }
}
