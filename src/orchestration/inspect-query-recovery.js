import { randomUUID } from "node:crypto";
import { queryFingerprint, sha256 } from "./query-response-receipt.js";
import { promptApprovals, recordPromptMismatch } from "./query-prompt-review.js";

function selectTarget(run,role,provider,inspected,tabs=[],anchor) {
  const binding = role.binding;
  const fail = code => { throw Object.assign(new Error(code),{code}); };
  if (inspected.runId !== run.runId || inspected.sessionId !== role.sessionId || inspected.currentDeliveryId !== role.turnId
    || inspected.lastDeliveryDiscard?.deliveryId === role.turnId || inspected.scopedDeliveriesTruncated
    || ["tabId","documentId","frameId"].some(k=>inspected[k]!=null && inspected[k]!==binding[k]))
    fail("DELIVERY_RECOVERY_MISMATCH");
  const original = tabs.find(t=>t.tabId===binding.tabId);
  const others = Object.values(run.roles).filter(other=>other!==role).map(other=>other.binding).filter(Boolean);
  const candidates = tabs.filter(t=>provider.conversationIdFromUrl(t.url) && provider.canonicalize(t.url)===t.url
    && (!binding.conversationId || t.url===binding.conversationUrl) && (!anchor || sha256(t.url)===anchor.route)
    && !others.some(other=>other.conversationUrl===t.url || other.tabId===t.tabId));
  if (original && (!candidates.includes(original) || original.windowId!==binding.windowId
    || original.documentId!==binding.documentId)) fail("QUERY_RECOVERY_TARGET_CHANGED");
  if (!candidates.length) fail("QUERY_RECOVERY_TARGET_MISSING");
  const tab = original ?? candidates[0];
  if ((!original && candidates.length!==1) || tabs.filter(t=>provider.canonicalize(t.url)===tab.url).length!==1)
    fail("QUERY_RECOVERY_TARGET_AMBIGUOUS");
  if (inspected.scopedDeliveries?.some(s=>s.deliveryId===role.turnId || s.sessionId===role.sessionId
    || s.tabId===tab.tabId || s.conversationUrl===tab.url)) fail("DELIVERY_RECOVERY_MISMATCH");
  if (!Number.isSafeInteger(tab.tabId) || !Number.isSafeInteger(tab.windowId)
    || tab.pageUrl!==tab.url || tab.pageStatus!=="READY" || tab.ready!==true
    || tab.busy!==false || tab.generating!==false || tab.composerEmpty!==true || tab.attachmentsPresent!==false
    || tab.frameId!==0 || !/^[a-f0-9-]{36}$/u.test(tab.documentId ?? "")) fail("QUERY_RECOVERY_PAGE_NOT_READY");
  const {tabId,windowId,documentId,frameId} = tab;
  const detachedRoot = inspected.bindingStatus==="NEEDS_REBIND" && binding.bindingStatus==="ROOT_READY";
  if (detachedRoot && (provider.provider!=="CHATGPT_WEB" || inspected.conversationUrl!==provider.rootUrl
    || inspected.conversationId!==null || inspected.tabId!==null || inspected.documentId!==null || inspected.frameId!==null
    || inspected.completedDelivery!==null || inspected.hasCompletedDelivery!==false || inspected.extensionBusy!==false
    || inspected.scopedDeliveriesTruncated!==false || !Array.isArray(inspected.scopedDeliveries)))
    fail("DELIVERY_RECOVERY_MISMATCH");
  return {conversationUrl:tab.url,conversationId:provider.conversationIdFromUrl(tab.url),
    recoveryTarget:{tabId,windowId,documentId,frameId,detachedRoot}};
}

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
    const approved = role.promptReview?.status === "APPROVED";
    const approval = approved && (await promptApprovals(root,run,role)).find(a=>a.reviewId===role.promptReview.id);
    if (approved && !approval?.anchor) reject();
    const selected = selectTarget(run,role,provider,inspected,tabs,approval?.anchor);
    const tab = selected.recoveryTarget;
    const target = await readQueryPromptInspectionTarget(root,runId,role.turnId,selected.conversationUrl);
    if (target?.userMessageIdentity?.kind !== "PROVIDER_STABLE") reject();
    const {queryCopy:copy,verifiedReview} = await web.inspectDelivery({queryOwner:{binding,inspected},recoverQuery:{
      runId,turnId:role.turnId,sessionId:role.sessionId,inspectPromptOnly:true,inspectionTabId:tab.tabId,
      ...(approved ? {verifyApproval:true,promptApprovals:[approval]} : {}),
      ...selected,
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
    let recoveryTarget;
    if ((!conversationUrl || !conversationId) && userMessageId && role.binding?.bindingStatus === "ROOT_READY"
      && role.binding.conversationUrl === provider.rootUrl && role.binding.conversationId === null
      && typeof inspectQueryRecoveryTabs === "function") {
      const snapshot = await inspectQueryRecoveryTabs();
      ({conversationUrl,conversationId,recoveryTarget}=selectTarget(run,role,provider,inspected,snapshot?.tabs,
        role.submissionWitness ?? approvals.find(a=>a.reviewId===role.promptReview?.id)?.anchor));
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
      return await web.inspectDelivery({ queryOwner:{binding:role.binding, inspected, witness:role.submissionWitness},
        recoverQuery:{ runId, sessionId:role.sessionId, turnId:role.turnId,
        ...(provider.provider === "CHATGPT_WEB" ? {reviewMismatch:true,promptApprovals:approvals} : {}),
        userMessageId, userMessageIdentity, expectedUserBodySha256, expectedUserBodyUtf8Bytes,
        allowDocumentLocalRebind:userMessageIdentity.kind === "DOCUMENT_LOCAL",
        conversationUrl, conversationId, recoveryTarget,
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
