import { persistReviewResponse, persistProcessedReview, validateReviewResponse, restoredReviewForRole } from "./review-response-recovery.js";
import { persistWebDeliveryReceipt, markWebDeliveryAcknowledged } from "./web-delivery-receipts.js";
import { randomUUID } from "node:crypto";
import { parseFinalControllerPacketJsonEnvelope } from "../domain/controller-packet-envelope.js";
import { evaluateCodeReview, validateAuditResponse } from "../domain/code-review.js";
import { canonicalJson } from "../domain/canonical-json.js";
import { createAuditManifest } from "../domain/audit-manifest.js";
import { aggregateReviewReports, createAgreedWorkOrder, createPlanBasis, freezePlan, reviewReportsDisagree,
  validatePlanProposal, validatePlanResponse } from "../domain/review-coordination.js";
import { evidenceRecord, excerpt, executeVerification } from "../evidence/candidate-evidence.js";
import { redactForEvidence } from "../security/redaction.js";
import { canonicalConversationUrl, createWebSessionBinding, extractConversationId } from "../runtime/web/binding.js";
import { webConversationProviderForUrl } from "../runtime/web/provider-registry.js";
import { buildCodeReviewPrompt, buildPlanProposalPrompt, buildPlanReviewPrompt } from "./code-change-prompts.js";

const REVIEW_ROLES = Object.freeze(["JUDGE", "CRITIC"]);
const MAX_PLAN_ROUNDS = 2;
const BINDING_WAIT_CODES = new Set(["NEEDS_REBIND","AMBIGUOUS","STORED_AMBIGUOUS_REBIND_REQUIRED","AUTH_REQUIRED","EXPLICIT_REBIND_REQUIRED","WEB_SESSION_BINDING_MISMATCH","WEB_DOCUMENT_CHANGED","ROOT_NOT_READY","SESSION_AUTH_REQUIRED","EXTENSION_NOT_AUTHENTICATED","WEB_RESPONSE_TIMEOUT","CONTENT_SCRIPT_MESSAGE_TIMEOUT","CONTENT_SCRIPT_UNAVAILABLE"]);
const REVIEW_TAB_SELECTION_CODES = new Set(["AMBIGUOUS","STORED_AMBIGUOUS_REBIND_REQUIRED"]);

/**
 * @param {unknown} error
 * @returns {Error & {code?: string, role?: string, bindingCode?: string, missingInformation?: unknown[], bindingCandidates?: unknown[]}}
 */
function coordinationError(error) {
  return /** @type {Error & {code?: string, role?: string, bindingCode?: string, missingInformation?: unknown[], bindingCandidates?: unknown[]}} */ (
    error instanceof Error ? error : new Error(String(error))
  );
}

function selectableReviewTabs(error, record) {
  if (!REVIEW_TAB_SELECTION_CODES.has(error?.code)) return [];
  const source = Array.isArray(error?.details?.candidates) ? error.details.candidates : [];
  const seen = new Set(), candidates = [];
  for (const candidate of source) {
    if (!Number.isSafeInteger(candidate?.tabId) || candidate.tabId < 0 || seen.has(candidate.tabId)) continue;
    const url = canonicalConversationUrl(candidate.canonicalUrl ?? candidate.url);
    const provider = webConversationProviderForUrl(url)?.provider ?? null;
    const declaredProvider = typeof candidate.provider === "string" ? candidate.provider : provider;
    const conversationId = candidate.conversationId ?? extractConversationId(url);
    if (!provider || declaredProvider !== provider || provider !== record.provider
      || url !== record.conversationUrl || conversationId !== record.conversationId) continue;
    seen.add(candidate.tabId);
    candidates.push({
      tabId:candidate.tabId,
      windowId:Number.isSafeInteger(candidate.windowId) ? candidate.windowId : null,
      provider,
      url,
    });
  }
  return candidates;
}

function roleSessionId(runId, role) {
  return role === "JUDGE" ? `web_${runId}` : `web_${runId}_${role.toLowerCase()}`;
}

function reviewerRuntimeIdentity(service, role) {
  const identity = service.reviewerWeb(role)?.runtimeIdentity;
  return {
    actor:typeof identity?.actor === "string" && identity.actor ? identity.actor : "CHATGPT_WEB_AGENT",
    provider:typeof identity?.provider === "string" && identity.provider ? identity.provider : null,
    providerEvidence:typeof identity?.providerEvidence === "string" && identity.providerEvidence
      ? identity.providerEvidence : "UNAVAILABLE",
    model:typeof identity?.model === "string" && identity.model ? identity.model : null,
    modelEvidence:typeof identity?.modelEvidence === "string" && identity.modelEvidence
      ? identity.modelEvidence : "UNOBSERVED",
  };
}

export function initialBinding(run, role, at, runtimeIdentity) {
  const reusePreparation = role === "JUDGE" && runtimeIdentity.provider === "CHATGPT_WEB";
  return {
    bindingId:`binding_${run.runId}_${role.toLowerCase()}`, runId:run.runId, actor:runtimeIdentity.actor, role,
    required:true, provider:runtimeIdentity.provider, providerEvidence:runtimeIdentity.providerEvidence,
    model:runtimeIdentity.model, modelEvidence:runtimeIdentity.modelEvidence,
    sessionId:roleSessionId(run.runId, role),
    conversationUrl:reusePreparation ? run.conversationUrl : null,
    conversationId:reusePreparation ? run.conversationId : null,
    tabId:null, windowId:null, documentId:null, frameId:null, activeDeliveryId:null,
    historyAnchor:{ lastObservedUserMessageId:null, lastObservedAssistantMessageId:null },
    bindingStatus:"NEEDS_REBIND", createdAt:at, updatedAt:at,
  };
}

function sameReviewerConversation(left, right) {
  return Boolean(left?.conversationId && right?.conversationId
    && (left.provider ?? null) === (right.provider ?? null)
    && left.conversationId === right.conversationId);
}

function ensureBindings(service, run, at) {
  const bindings = [...(run.conversationBindings ?? [])];
  for (const role of REVIEW_ROLES) if (!bindings.some((item) => item.role === role)) {
    bindings.push(initialBinding(run, role, at, reviewerRuntimeIdentity(service, role)));
  }
  const judge = bindings.find((item) => item.role === "JUDGE");
  const critic = bindings.find((item) => item.role === "CRITIC");
  if (!judge || !critic) throw new Error("Required reviewer bindings are unavailable.");
  if (sameReviewerConversation(judge, critic)) {
    throw new Error("Judge and Critic must use different reviewer conversations.");
  }
  return bindings;
}

function bindingForRole(run, role) {
  const matches = (run.conversationBindings ?? []).filter((item) => item.role === role);
  if (matches.length !== 1) throw new Error(`Expected exactly one ${role} conversation binding.`);
  return matches[0];
}

function observeUnconfirmedAck(service, receipt, owner) {
  if (!service.outcome) return;
  try {
    const run = service.get(owner.runId);
    const current = bindingForRole(run, owner.role);
    const matches = run.webDeliveryReceipts.filter(row => row.deliveryId === receipt.deliveryId);
    const [saved] = matches;
    assertDeliveryOwner(current, owner, receipt.deliveryId);
    if (matches.length !== 1 || saved.state !== "ACK_PENDING" || saved.role !== current.role
      || saved.sessionId !== current.sessionId || saved.conversationUrl !== current.conversationUrl
      || current.conversationId !== owner.conversationId || current.conversationUrl !== owner.conversationUrl
      || saved.responseRef.sha256 !== receipt.responseRef.sha256 || saved.packetRef.sha256 !== receipt.packetRef.sha256) return;
    service.outcome.unconfirmedAck(saved, current);
  } catch { /* Preserve the original error if observation cannot verify ownership. */ }
}

function assertDeliveryOwner(current, expected, deliveryId) {
  if (current.activeDeliveryId !== deliveryId || current.sessionId !== expected.sessionId
    || current.runId !== expected.runId) {
    throw Object.assign(new Error("The reviewer delivery owner changed while awaiting its response or ACK."), {
      code:"DELIVERY_BINDING_MISMATCH",
    });
  }
}

export function webBinding(record) {
  return createWebSessionBinding({
    sessionId:record.sessionId, runId:record.runId, tabId:record.tabId, windowId:record.windowId,
    documentId:record.documentId, frameId:record.frameId, conversationUrl:record.conversationUrl,
    conversationId:record.conversationId, title:null,
    lastObservedUserMessageId:record.historyAnchor?.lastObservedUserMessageId ?? null,
    lastObservedAssistantMessageId:record.historyAnchor?.lastObservedAssistantMessageId ?? null,
    bindingStatus:record.bindingStatus,
  });
}

function recordFromReturned(current, returned, at, activeDeliveryId = null) {
  return { ...current, tabId:returned.tabId, windowId:returned.windowId, documentId:returned.documentId,
    frameId:returned.frameId, conversationUrl:returned.conversationUrl, conversationId:returned.conversationId,
    bindingStatus:returned.bindingStatus, activeDeliveryId,
    historyAnchor:{ lastObservedUserMessageId:returned.lastObservedUserMessageId,
      lastObservedAssistantMessageId:returned.lastObservedAssistantMessageId }, updatedAt:at };
}

function replaceBinding(bindings, next) {
  return bindings.map((item) => item.bindingId === next.bindingId ? next : item);
}

function reviewerIndependenceSnapshot(run) {
  const bindings = REVIEW_ROLES.map((role) => bindingForRole(run, role));
  const judge = bindings.find((item) => item.role === "JUDGE");
  const critic = bindings.find((item) => item.role === "CRITIC");
  const providerSeparated = Boolean(judge?.provider && critic?.provider && judge.provider !== critic.provider);
  return {
    contractVersion:1,
    roleSeparation:"VERIFIED",
    sessionSeparation:judge?.sessionId && critic?.sessionId && judge.sessionId !== critic.sessionId ? "VERIFIED" : "FAILED",
    conversationSeparation:judge?.conversationId && critic?.conversationId
      && !sameReviewerConversation(judge, critic) ? "VERIFIED" : "FAILED",
    providerSeparation:providerSeparated ? "VERIFIED" : "NOT_ENFORCED",
    modelIdentity:"UNOBSERVED",
    accountIsolation:"UNVERIFIED",
    round0PeerArtifacts:"NONE",
    crossReviewPeerArtifacts:"PUBLISHED_ONLY",
    bindings:bindings.map((item) => ({
      role:item.role,
      bindingId:item.bindingId,
      sessionId:item.sessionId,
      conversationId:item.conversationId,
      provider:item.provider ?? null,
      providerEvidence:item.providerEvidence ?? "UNAVAILABLE",
      model:item.model ?? null,
      modelEvidence:item.modelEvidence ?? "UNOBSERVED",
    })),
  };
}

async function activateRole(service, runId, role) {
  let run = service.get(runId);
  const record = bindingForRole(run, role);
  if (record.activeDeliveryId) throw Object.assign(new Error(`${role} has an unresolved delivery; inspect or discard it before another review.`), {
    code:"WEB_DELIVERY_RECOVERY_REQUIRED", details:{ deliveryId:record.activeDeliveryId, sessionId:record.sessionId, runId },
  });
  const web = service.reviewerWeb(role, record.provider ?? null);
  let returned;
  try {
    returned = await service.wait(runId, web.resume({
      binding:webBinding(record),
      createNewConversation:record.conversationId === null,
      ...(role === "JUDGE" && run.preparationId && run.conversationId === record.conversationId
        ? { sourcePreparationSessionId:`web_${run.preparationId}`, focus:record.tabId == null } : {}),
      ...(run.reviewerTabCleanup?.[role]?.status === "CLOSED" ? { openSavedConversation:true } : {}),
    }));
  } catch (error) {
    const typedError = coordinationError(error);
    if (!typedError.code || !BINDING_WAIT_CODES.has(typedError.code)) throw error;
    const bindingStatus = ["AMBIGUOUS","AUTH_REQUIRED","SESSION_AUTH_REQUIRED"].includes(typedError.code) ? (typedError.code === "SESSION_AUTH_REQUIRED" ? "AUTH_REQUIRED" : typedError.code) : "NEEDS_REBIND";
    const failed = { ...record, bindingStatus, updatedAt:new Date().toISOString() };
    const bindingCandidates = selectableReviewTabs(typedError, record);
    run = service.update(runId, { conversationBindings:replaceBinding(run.conversationBindings, failed) });
    throw Object.assign(new Error(`${role} conversation requires rebind before review can continue.`), {
      code:"WEB_BINDING_REQUIRED",
      role,
      bindingCode:typedError.code,
      bindingCandidates,
    });
  }
  const next = recordFromReturned(record, returned, new Date().toISOString(), record.activeDeliveryId);
  run = service.update(runId, { conversationBindings:replaceBinding(run.conversationBindings, next) });
  return bindingForRole(run, role);
}

export async function rebindReviewRole(service, runId, { role, tabId }) {
  const run = service.get(runId);
  if (!run || run.stage !== "HOLD" || run.terminationReason !== "WEB_BINDING_REQUIRED"
    || !REVIEW_ROLES.includes(role) || run.coordination?.activeRole !== role) {
    throw Object.assign(new Error("Reviewer binding recovery is no longer available for this role."), {
      code:"REVIEW_BINDING_RECOVERY_UNAVAILABLE",
    });
  }
  const selected = (run.coordination?.bindingCandidates ?? []).find((candidate) => candidate.tabId === tabId);
  if (!selected) {
    throw Object.assign(new Error("The selected Web tab is not an eligible reviewer recovery target."), {
      code:"DELIVERY_RECOVERY_MISMATCH",
    });
  }
  const record = bindingForRole(run, role);
  if (!record?.provider || selected.provider !== record.provider) {
    throw Object.assign(new Error("The selected reviewer tab belongs to a different Web provider."), {
      code:"WEB_SESSION_PROVIDER_MISMATCH",
    });
  }
  const web = service.reviewerWeb(role, record.provider);
  if (typeof web?.rebind !== "function") {
    throw Object.assign(new Error("The Web adapter does not support explicit reviewer tab selection."), {
      code:"WEB_REBIND_UNAVAILABLE",
    });
  }
  if (!record.conversationUrl || !record.conversationId) {
    throw Object.assign(new Error(`${role} does not have an exact conversation identity to recover.`), {
      code:"REVIEW_BINDING_RECOVERY_UNAVAILABLE",
    });
  }
  const requested = { ...record, tabId:null, windowId:null, documentId:null, frameId:null,
    bindingStatus:"NEEDS_REBIND", activeDeliveryId:null };
  const returned = await web.rebind({ binding:webBinding(requested), tabId:selected.tabId, focus:true });
  if (returned.sessionId !== record.sessionId || returned.runId !== runId
    || returned.conversationUrl !== record.conversationUrl || returned.conversationId !== record.conversationId
    || returned.bindingStatus !== "BOUND") {
    throw Object.assign(new Error("Explicit reviewer rebind returned a different conversation identity."), {
      code:"DELIVERY_RECOVERY_MISMATCH",
    });
  }
  const next = recordFromReturned(record, returned, new Date().toISOString(), record.activeDeliveryId);
  const bindings = replaceBinding(run.conversationBindings, next);
  const other = bindings.find((item) => item.role !== role && REVIEW_ROLES.includes(item.role));
  if (sameReviewerConversation(other, next)) {
    throw Object.assign(new Error("Judge and Critic cannot resolve to the same reviewer conversation."), {
      code:"DELIVERY_RECOVERY_MISMATCH",
    });
  }
  const at = new Date().toISOString();
  const updated = service.update(runId, {
    conversationBindings:bindings, error:null,
    coordination:{ ...run.coordination, phase:"ROLE_BINDING_RECOVERED", activeRole:role,
      bindingCode:null, bindingCandidates:[] },
    events:[...(run.events ?? []), { eventId:`event_${randomUUID()}`, type:"REVIEWER_BINDING_RECOVERED",
      createdAt:at, payload:{ role, tabId:next.tabId, conversationId:next.conversationId } }],
  });
  return { runId, role, tabId:next.tabId, conversationId:next.conversationId,
    status:"REBOUND", version:updated.version };
}

function parseControl(raw) {
  try {
    const parsed = parseFinalControllerPacketJsonEnvelope(raw);
    return { body:parsed.body, packetText:parsed.packetText, packet:parsed.parsed };
  } catch (error) {
    const code = /^[A-Z0-9_]+$/u.test(error.code ?? "") ? error.code : "INVALID_CONTROLLER_PACKET";
    // Parser messages can contain raw response fragments. Retain those bytes privately.
    return { body:raw, packetText:raw, packet:{ type:"INVALID_RESPONSE", error:`Controller packet rejected (${code}).` } };
  }
}

function publishArtifact(run, artifactId) {
  return (run.reviewArtifacts ?? []).map((item) =>
    item.reviewArtifactId === artifactId ? { ...item, visibility:"SHARED" } : item);
}

function materializeSharedArtifacts(service, artifacts) {
  return artifacts.map((artifact) => {
    service.artifactStore.verify(artifact.contentRef.sha256);
    const content = service.artifactStore.read(artifact.contentRef.sha256).toString("utf8");
    let controlPacket = null, packetHash = null;
    if (artifact.packetRef?.sha256) {
      service.artifactStore.verify(artifact.packetRef.sha256);
      packetHash = artifact.packetRef.sha256;
      controlPacket = JSON.parse(service.artifactStore.read(artifact.packetRef.sha256).toString("utf8"));
    }
    return { reviewArtifactId:artifact.reviewArtifactId, role:artifact.role, kind:artifact.kind,
      contentHash:artifact.contentRef.sha256, packetHash, content, controlPacket };
  });
}

function workerPosition(service, run) {
  const evidence = [...(run.evidence ?? [])].reverse().find((item) =>
    item.candidateId === run.candidate?.candidateId && item.kind === "AGENT_CLAIM");
  if (!evidence) return null;
  service.artifactStore.verify(evidence.contentRef.sha256);
  return { evidenceId:evidence.evidenceId, kind:evidence.kind, contentHash:evidence.contentRef.sha256,
    content:service.artifactStore.read(evidence.contentRef.sha256).toString("utf8") };
}

async function submitRoleTurn(service, runId, role, requestId, prompt, parseResponse = parseControl) {
  let run = service.get(runId);
  let binding = await activateRole(service, runId, role);
  const web = service.reviewerWeb(role, binding.provider ?? null);
  const active = { ...binding, activeDeliveryId:requestId, updatedAt:new Date().toISOString() };
  service.update(runId, { conversationBindings:replaceBinding(service.get(runId).conversationBindings, active) });
  const step = service.outcome?.step ?? ((_name, work) => work());
  const sync = service.outcome?.sync ?? ((_name, work) => work());
  const handle = await step("요청전송", async () => {
    try {
      return await web.submitTurn({ runId, turnId:requestId, controllerMessageId:requestId, text:prompt,
        timeoutMs:run.policy.turnTimeoutMs, parseResponse });
    } catch (error) {
      run = service.get(runId); binding = bindingForRole(run, role);
      if (binding.activeDeliveryId === requestId && binding.sessionId === active.sessionId
        && binding.runId === active.runId && error?.details?.browserDispatchStarted === false) {
        service.outcome?.event("NOT_SENT", {role,turnId:requestId}, "FAIL");
        const reverted = { ...binding, activeDeliveryId:null, updatedAt:new Date().toISOString() };
        service.update(runId, { conversationBindings:replaceBinding(run.conversationBindings, reverted) });
      }
      throw error;
    }
  });
  const response = await step("응답수집", () => service.wait(runId, handle.completion));
  if (response.turnId !== requestId || response.binding?.runId !== runId) throw new Error(`${role} review turn identity changed.`);
  if (response.binding?.conversationId === null) throw new Error(`${role} did not establish an exact conversation.`);
  run = service.get(runId);
  const current = bindingForRole(run, role);
  assertDeliveryOwner(current, binding, requestId);
  const returned = recordFromReturned(current, response.binding, new Date().toISOString(), requestId);
  const bindings = replaceBinding(run.conversationBindings, returned);
  const judge = bindings.find((item) => item.role === "JUDGE"), critic = bindings.find((item) => item.role === "CRITIC");
  if (sameReviewerConversation(judge, critic)) {
    throw new Error("Judge and Critic resolved to the same reviewer conversation.");
  }
  service.update(runId, { conversationBindings:bindings });
  service.outcome?.event("COLLECTED", {role,turnId:requestId});
  const receipt = sync("응답저장", () => {
    const stored = persistWebDeliveryReceipt(service, runId, role, requestId, response);
    service.outcome?.event(role+"_SAVED", stored);
    return stored;
  });
  await step("ACK확인", async () => {
    let acknowledgement;
    try {
      acknowledgement = await service.wait(runId, web.acknowledgeDelivery({ turnId:requestId }));
    } catch (error) {
      observeUnconfirmedAck(service, receipt, returned);
      throw error;
    }
    if (acknowledgement?.currentDeliveryId !== null
      || acknowledgement?.sessionId !== returned.sessionId
      || acknowledgement?.runId !== runId
      || acknowledgement?.conversationUrl !== returned.conversationUrl) {
      observeUnconfirmedAck(service, receipt, returned);
      throw Object.assign(new Error("Delivery acknowledgement did not confirm the exact reviewer binding."), {
        code:"ACK_UNCONFIRMED",
      });
    }
    run = service.get(runId); binding = bindingForRole(run, role);
    assertDeliveryOwner(binding, returned, requestId);
    const settled = { ...binding, activeDeliveryId:null, updatedAt:new Date().toISOString(),
      historyAnchor:{ lastObservedUserMessageId:response.binding.lastObservedUserMessageId,
        lastObservedAssistantMessageId:response.binding.lastObservedAssistantMessageId } };
    service.update(runId, { conversationBindings:replaceBinding(run.conversationBindings, settled),
      ...markWebDeliveryAcknowledged(service, runId, requestId, acknowledgement) });
    service.outcome?.event(role+"_ACK", receipt);
  });
  if (receipt.validation === "REJECTED_FORMAT") service.outcome?.event("REJECTED_FORMAT",receipt,"WARN");
  return response;
}

async function waitSettledReviewTurn(service, runId, promise) {
  const timeoutMs = service.get(runId)?.policy?.turnTimeoutMs ?? 600000;
  let timer;
  try {
    return await Promise.race([promise, new Promise((_, reject) => {
      timer = setTimeout(() => reject(Object.assign(
        new Error("Reviewer discussion timed out; delivery outcome requires confirmation before another send."),
        { code:"WEB_RESPONSE_TIMEOUT" },
      )), timeoutMs);
    })]);
  } finally {
    clearTimeout(timer);
  }
}

async function activateSettledRole(service, runId, role) {
  let run = service.get(runId);
  const record = bindingForRole(run, role);
  if (record.activeDeliveryId) throw Object.assign(new Error(`${role} has an unresolved delivery.`), { code:"REVIEW_DISCUSSION_RECOVERY_REQUIRED" });
  if (!record.conversationUrl || !record.conversationId) {
    throw Object.assign(new Error(`${role} does not have an exact existing conversation for free-form discussion.`), {
      code:"REVIEW_DISCUSSION_BINDING_REQUIRED",
    });
  }
  const web = service.reviewerWeb(role, record.provider ?? null);
  let returned;
  try {
    returned = await waitSettledReviewTurn(service, runId, web.resume({
      binding:webBinding(record),
      createNewConversation:false,
      ...(run.reviewerTabCleanup?.[role]?.status === "CLOSED" ? { openSavedConversation:true } : {}),
    }));
  } catch (error) {
    const typedError = coordinationError(error);
    const bindingStatus = ["AMBIGUOUS","AUTH_REQUIRED","SESSION_AUTH_REQUIRED"].includes(typedError.code) ? (typedError.code === "SESSION_AUTH_REQUIRED" ? "AUTH_REQUIRED" : typedError.code) : "NEEDS_REBIND";
    const failed = { ...record, bindingStatus, updatedAt:new Date().toISOString() };
    run = service.update(runId, { conversationBindings:replaceBinding(run.conversationBindings, failed) });
    throw Object.assign(new Error(`${role} conversation could not be rebound for discussion: ${typedError.message}`), {
      code:typedError.code ?? "REVIEW_DISCUSSION_BINDING_REQUIRED",
      discussionDispatchStarted:false,
    });
  }
  const next = recordFromReturned(record, returned, new Date().toISOString(), record.activeDeliveryId);
  run = service.update(runId, { conversationBindings:replaceBinding(run.conversationBindings, next) });
  return bindingForRole(run, role);
}

export async function discussReviewRole(service, runId, { role, discussionId, text }) {
  if (!REVIEW_ROLES.includes(role)) throw Object.assign(new Error("Reviewer role must be JUDGE or CRITIC."), { code:"REVIEW_DISCUSSION_ROLE_INVALID" });
  const run = service.get(runId);
  if (!run?.candidate?.candidateId) throw Object.assign(new Error("A frozen candidate is required for reviewer discussion."), { code:"REVIEW_DISCUSSION_UNAVAILABLE" });
  let binding = await activateSettledRole(service, runId, role);
  const web = service.reviewerWeb(role, binding.provider ?? null);
  const active = { ...binding, activeDeliveryId:discussionId, updatedAt:new Date().toISOString() };
  service.update(runId, { conversationBindings:replaceBinding(service.get(runId).conversationBindings, active) });
  const current = service.get(runId);
  let handle;
  try {
    handle = await web.submitTurn({
      runId, turnId:discussionId, controllerMessageId:discussionId, text, plainText:true,
      timeoutMs:current.policy.turnTimeoutMs,
      parseResponse:(raw) => ({ body:raw, packetText:"", packet:{ type:"REVIEW_DISCUSSION_TEXT" } }),
    });
  } catch (error) {
    const latest = service.get(runId), record = bindingForRole(latest, role);
    if (record.activeDeliveryId === discussionId && record.sessionId === active.sessionId
      && record.runId === active.runId && error?.details?.browserDispatchStarted === false) {
      service.update(runId, { conversationBindings:replaceBinding(latest.conversationBindings,
        { ...record, activeDeliveryId:null, updatedAt:new Date().toISOString() }) });
    }
    throw Object.assign(new Error(error.message), { code:error.code ?? "REVIEW_DISCUSSION_FAILED", discussionDispatchStarted:error?.details?.browserDispatchStarted !== false });
  }
  let response;
  try {
    response = await waitSettledReviewTurn(service, runId, handle.completion);
    if (response.turnId !== discussionId || response.binding?.runId !== runId
      || response.binding?.conversationId !== binding.conversationId) {
      throw Object.assign(new Error("Reviewer discussion returned a different conversation identity."), { code:"DELIVERY_BINDING_MISMATCH" });
    }
    let latest = service.get(runId), record = bindingForRole(latest, role);
    assertDeliveryOwner(record, binding, discussionId);
    const returned = recordFromReturned(record, response.binding, new Date().toISOString(), discussionId);
    service.update(runId, { conversationBindings:replaceBinding(latest.conversationBindings, returned) });
    const receipt = persistWebDeliveryReceipt(service, runId, role, discussionId, response);
    let acknowledgement;
    try {
      acknowledgement = await waitSettledReviewTurn(service, runId, web.acknowledgeDelivery({ turnId:discussionId }));
    } catch (error) {
      observeUnconfirmedAck(service, receipt, returned);
      throw error;
    }
    if (acknowledgement?.currentDeliveryId !== null
      || acknowledgement?.sessionId !== returned.sessionId
      || acknowledgement?.runId !== runId
      || acknowledgement?.conversationUrl !== returned.conversationUrl) {
      observeUnconfirmedAck(service, receipt, returned);
      throw Object.assign(new Error("Reviewer discussion acknowledgement did not confirm the exact binding."), { code:"ACK_UNCONFIRMED" });
    }
    latest = service.get(runId); record = bindingForRole(latest, role);
    assertDeliveryOwner(record, returned, discussionId);
    service.update(runId, { ...markWebDeliveryAcknowledged(service, runId, discussionId, acknowledgement), conversationBindings:replaceBinding(latest.conversationBindings, {
      ...record, activeDeliveryId:null, updatedAt:new Date().toISOString(),
      historyAnchor:{ lastObservedUserMessageId:response.binding.lastObservedUserMessageId,
        lastObservedAssistantMessageId:response.binding.lastObservedAssistantMessageId },
    }) });
    return { discussionId, role, response:response.rawText ?? response.text ?? response.body ?? "" };
  } catch (error) {
    throw Object.assign(new Error(error.message), {
      code:error.code ?? "REVIEW_DISCUSSION_FAILED",
      discussionDispatchStarted:true,
      discussionResponse:response?.rawText ?? response?.text ?? response?.body ?? null,
    });
  }
}

function observeReview(service, runId, workspace, role, manifest, phase, shared = []) {
  const review = () => reviewRole(service, runId, workspace, role, manifest, phase, shared);
  return service.outcome
    ? service.outcome.step(role === "JUDGE" ? "Judge검토" : "Critic검토", review, role.toLowerCase())
    : review();
}

async function reviewRole(service, runId, workspace, role, auditManifest, phase, sharedArtifacts = []) {
  service.outcome?.event("REVIEW",{role,phase,candidateId:auditManifest.candidateId,auditManifestHash:auditManifest.auditManifestHash});
  const restored = restoredReviewForRole(service, runId, role, auditManifest, phase);
  if (restored) return restored;
  let alternateEnvelope = role === "CRITIC" && phase === "ROUND0"
    && service.get(runId).reviewRecovery?.alternateEnvelope === true;
  let repairs = 0, feedback = null;
  while (true) {
    service.assertActive(runId);
    let run = service.get(runId);
    const requestId = `audit_${role.toLowerCase()}_${randomUUID()}`;
    const context = { ...auditContext(run, requestId), auditManifestHash:auditManifest.auditManifestHash };
    const candidateDiffHash = run.capture?.artifact?.sha256 ?? null;
    if (!candidateDiffHash || candidateDiffHash !== run.candidate?.patchHash) throw new Error("Candidate diff artifact does not match candidate patch hash.");
    service.artifactStore.verify(candidateDiffHash);
    const candidateDiff = service.artifactStore.read(candidateDiffHash).toString("utf8");
    const evidence = run.evidence.filter((item) => item.candidateId === context.candidateId).map((item) => {
      try { return { ...item, excerpt:excerpt(service.artifactStore.read(item.contentRef.sha256).toString("utf8"), 1, 80) }; }
      catch (error) { return { ...item, unavailable:error.message }; }
    });
    const evidenceIds = new Set(evidence.map((item) => item.evidenceId));
    const evidenceSupplements = (run.supplementResults ?? []).flatMap(({ candidateId, requestId, role, results }) =>
      (candidateId == null || candidateId === context.candidateId)
        ? [{ requestId, role, results:(results ?? []).filter((item) => evidenceIds.has(item.evidenceId)) }]
        : []).filter((item) => item.results.length > 0);
    const data = { role, phase, context, auditManifest, objective:run.objective, candidate:run.candidate,
      userDecisions:(run.userDecisions ?? []).filter((item) => item.candidateId === context.candidateId),
      userReviewDiscussions:(run.reviewDiscussions ?? []).filter((item) =>
        item.candidateId === context.candidateId && item.status === "DELIVERED")
        .map(({ discussionId, role:discussionRole, text, response, createdAt }) =>
          ({ discussionId, role:discussionRole, text, response, createdAt })),
      candidateDiff, candidateDiffHash, evidence, evidenceSupplements, sharedArtifacts,
      registeredVerifications:run.verifications.map(({ verificationId,purpose }) => ({ verificationId,purpose })), feedback };
    const prompt = buildCodeReviewPrompt(redactForEvidence(data), { alternateEnvelope });
    const promptRef = service.artifactStore.put(prompt, { mimeType:"text/plain", redacted:true });
    run = service.update(runId, { stage:feedback?.kind === "REPORT_REPAIR" ? "REPORT_REPAIR" : "REVIEW_RUNNING", reviewTurnId:requestId,
      coordination:{ phase, activeRole:role, auditManifestHash:auditManifest.auditManifestHash },
      requests:[...run.requests, { requestId, role, phase, candidateId:context.candidateId,
        auditManifestId:auditManifest.auditManifestId, auditManifestHash:auditManifest.auditManifestHash,
        requirementsRef:context.requirementsRef, patchHash:candidateDiffHash, status:"INTENT", promptRef,
        ...(alternateEnvelope ? { alternateEnvelope:true } : {}),
        createdAt:new Date().toISOString() }] });
    const response = await submitRoleTurn(service, runId, role, requestId, prompt);
    service.assertActive(runId);
    run = service.get(runId);
    if (run.candidate.candidateId !== context.candidateId || run.candidate.patchHash !== candidateDiffHash) throw new Error("Review candidate changed after submission.");
    const artifact = persistReviewResponse(service, runId, context, role, auditManifest, phase, response);
    let report;
    try {
      report = validateReviewResponse(response, context, role, artifact.reviewArtifactId);
    } catch (error) {
      const missingEnvelope = error.message === "Controller packet rejected (CONTROLLER_PACKET_MISSING).";
      if (role === "CRITIC" && missingEnvelope && !alternateEnvelope && repairs < run.policy.maxFormatRepairs) {
        alternateEnvelope = true;
        repairs++;
        feedback = { kind:"REPORT_REPAIR", error:error.message,
          candidateId:context.candidateId, auditManifestHash:auditManifest.auditManifestHash, candidateDiffHash };
        continue;
      }
      feedback = { kind:"REPORT_REPAIR", error:error.message,
        instruction:"Keep the same candidate and auditManifestHash. Return corrected reasoning and final control packet.",
        candidateId:context.candidateId, auditManifestHash:auditManifest.auditManifestHash, candidateDiffHash,
        previousResponse:service.artifactStore.read(artifact.responseRef.sha256).toString("utf8") };
      if (alternateEnvelope || repairs++ >= run.policy.maxFormatRepairs) {
        service.outcome?.event("REPORT_REPAIR_LIMIT", {role,phase}, "FAIL");
        throw Object.assign(new Error(error.message), { code:"REPORT_REPAIR_LIMIT" });
      }
      continue;
    }
    if (report) {
      persistProcessedReview(service, runId, requestId, report);
      return { report, artifact };
    }
    run = service.get(runId);
    const nextEvidenceRound = (run.evidenceRounds ?? 0) + 1;
    if (nextEvidenceRound > run.policy.maxEvidenceRounds) {
      throw Object.assign(new Error("Evidence supplement limit reached."), { code:"EVIDENCE_LIMIT", missingInformation:response.packet.requests });
    }
    service.update(runId, { stage:"EVIDENCE_SUPPLEMENT", evidenceRounds:nextEvidenceRound });
    feedback = { kind:"EVIDENCE_RESULTS", results:await supplement(service, runId, workspace, response.packet) };
    service.update(runId, { supplementResults:[...service.get(runId).supplementResults, {
      requestId, role, candidateId:context.candidateId, auditManifestHash:auditManifest.auditManifestHash, ...feedback,
    }] });
    if (feedback.results.some((item) => item.status === "NEEDS_USER_DECISION")) throw Object.assign(new Error("Reviewer requires a user decision."), { code:"USER_DECISION_REQUIRED", missingInformation:feedback.results });
    const refreshedManifest = createAuditManifest(service.get(runId));
    if (refreshedManifest.auditManifestHash !== auditManifest.auditManifestHash) {
      throw Object.assign(new Error("Evidence changed; restart independent Round 0 on a new AuditManifest."), { code:"AUDIT_MANIFEST_INVALIDATED" });
    }
  }
}

async function planPacket(service, runId, role, prefix, promptFactory, validate) {
  let feedback = null;
  const maxRepairs = service.get(runId).policy.maxFormatRepairs;
  for (let attempt = 0; attempt <= maxRepairs; attempt++) {
    const turnId = `${prefix}_${randomUUID()}`;
    const prompt = promptFactory(feedback);
    const response = await submitRoleTurn(service, runId, role, turnId, prompt);
    const reasoningRef = service.artifactStore.put(redactForEvidence(response.body ?? ""), { mimeType:"text/plain", redacted:true });
    const packetRef = service.artifactStore.put(canonicalJson(redactForEvidence(response.packet)), { mimeType:"application/json", redacted:true });
    const controlEvent = { controlEventId:`coord_${randomUUID()}`, type:response.packet?.type ?? "INVALID_RESPONSE",
      role, bindingId:bindingForRole(service.get(runId), role).bindingId,
      turnId, packetRef, reasoningRef, createdAt:new Date().toISOString() };
    const run = service.get(runId);
    service.update(runId, { coordinationEvents:[...(run.coordinationEvents ?? []), controlEvent] });
    try {
      validate(response.packet);
      return { response, reasoningRef, packetRef, controlEvent };
    } catch (error) {
      feedback = { kind:"PLAN_REPAIR", error:error.message, previousPacket:response.packet,
        instruction:"Preserve every supplied identity field and return only a schema-corrected final packet." };
      if (attempt >= maxRepairs) {
        throw Object.assign(new Error(error.message), { code:"PLAN_REPAIR_LIMIT" });
      }
    }
  }
  throw Object.assign(new Error("Plan packet repair limit reached."), { code:"PLAN_REPAIR_LIMIT" });
}

async function planRework(service, runId, auditManifest, artifacts, findings) {
  let previousCritique = null;
  for (let round = 1; round <= MAX_PLAN_ROUNDS; round++) {
    let run = service.get(runId);
    const planId = `plan_${randomUUID()}`;
    const publishedArtifacts = materializeSharedArtifacts(service, artifacts);
    const basisArtifacts = previousCritique
      ? [...publishedArtifacts, { reviewArtifactId:previousCritique.reviewArtifactId, role:"CRITIC",
          kind:"PLAN_CRITIQUE", contentHash:previousCritique.contentHash, packetHash:previousCritique.packetHash,
          content:previousCritique.content, controlPacket:previousCritique.controlPacket }]
      : publishedArtifacts;
    const position = workerPosition(service, run);
    const planBasis = createPlanBasis({ auditManifestHash:auditManifest.auditManifestHash,
      candidateId:run.candidate.candidateId, findings, publishedArtifacts:basisArtifacts, workerPosition:position });
    const expected = { runId, candidateId:run.candidate.candidateId, auditManifestHash:auditManifest.auditManifestHash,
      planBasisHash:planBasis.planBasisHash, planId };
    const proposal = await planPacket(service, runId, "JUDGE", "plan_judge",
      (feedback) => buildPlanProposalPrompt(redactForEvidence({ ...expected, round, findings, planBasis,
        publishedArtifacts:basisArtifacts, workerPosition:position, previousCritique, feedback })),
      (packet) => validatePlanProposal(packet, expected));
    const frozen = freezePlan(proposal.response.packet);
    const proposalArtifact = { planArtifactId:`plan_artifact_${randomUUID()}`, planId, planHash:frozen.planHash,
      planBasisHash:planBasis.planBasisHash, candidateId:run.candidate.candidateId,
      auditManifestHash:auditManifest.auditManifestHash, authorRole:"JUDGE", visibility:"SHARED",
      contentRef:proposal.reasoningRef, packetRef:proposal.packetRef, plan:frozen, createdAt:new Date().toISOString() };
    run = service.update(runId, { plans:[...(service.get(runId).plans ?? []), proposalArtifact],
      coordination:{ phase:"PLAN_REVIEW", activeRole:"CRITIC", activePlanId:planId,
        auditManifestHash:auditManifest.auditManifestHash, planBasisHash:planBasis.planBasisHash } });
    const responseExpected = { runId, candidateId:run.candidate.candidateId, planId,
      planHash:frozen.planHash, planBasisHash:planBasis.planBasisHash };
    const critique = await planPacket(service, runId, "CRITIC", "plan_critic",
      (feedback) => buildPlanReviewPrompt(redactForEvidence({ ...responseExpected, plan:frozen, planBasis,
        findings, publishedArtifacts:basisArtifacts, feedback })),
      (packet) => validatePlanResponse(packet, responseExpected));
    const critiqueArtifact = { reviewArtifactId:`review_artifact_${randomUUID()}`, requestId:critique.controlEvent.turnId,
      candidateId:run.candidate.candidateId, auditManifestId:auditManifest.auditManifestId,
      auditManifestHash:auditManifest.auditManifestHash, bindingId:bindingForRole(service.get(runId),"CRITIC").bindingId,
      role:"CRITIC", phase:"PLAN_REVIEW", kind:"PLAN_CRITIQUE", visibility:"SHARED",
      contentRef:critique.reasoningRef, packetRef:critique.packetRef, responseRef:critique.packetRef, createdAt:new Date().toISOString() };
    run = service.update(runId, { reviewArtifacts:[...(service.get(runId).reviewArtifacts ?? []), critiqueArtifact] });
    previousCritique = { reviewArtifactId:critiqueArtifact.reviewArtifactId, contentHash:critiqueArtifact.contentRef.sha256,
      packetHash:critique.packetRef.sha256, controlPacket:critique.response.packet,
      content:service.artifactStore.read(critiqueArtifact.contentRef.sha256).toString("utf8") };
    if (critique.response.packet.decision === "ACCEPT") {
      const workOrder = createAgreedWorkOrder({ runId, baseCandidateId:run.candidate.candidateId,
        auditManifestHash:auditManifest.auditManifestHash, planBasisHash:planBasis.planBasisHash, plan:frozen,
        acceptedByBindingId:bindingForRole(run,"CRITIC").bindingId,
        acceptedControlEventId:critique.controlEvent.controlEventId });
      return service.update(runId, { agreedWorkOrders:[...(run.agreedWorkOrders ?? []), workOrder],
        coordination:{ phase:"READY_TO_EXECUTE", activeRole:null, activePlanId:planId,
          agreedWorkOrderId:workOrder.workOrderId, auditManifestHash:auditManifest.auditManifestHash,
          planBasisHash:planBasis.planBasisHash } }).agreedWorkOrders.at(-1);
    }
  }
  throw Object.assign(new Error("Critic did not explicitly accept a frozen rework plan."), { code:"PLAN_CONSENSUS_NOT_REACHED" });
}


export function auditContext(run, requestId) {
  return { runId: run.runId, requestId, candidateId: run.candidate.candidateId, requirementsRef: run.requirementsRef,
    requirements: run.requirements, evidence: run.evidence, findings: run.findings };
}

export async function performVerification(service, runId, workspace, verification) {
  service.assertActive(runId);
  let run = service.get(runId);
  const intent = { requestId: `verification_${randomUUID()}`, verificationId: verification.verificationId, candidateId: run.candidate.candidateId, status: "INTENT", at: new Date().toISOString() };
  service.update(runId, { verificationIntents: [...run.verificationIntents, intent] });
  const result = await executeVerification({ workspace, capture: run.capture, candidateId: run.candidate.candidateId,
    verification, artifactStore: service.artifactStore, signal: service.controls.get(runId)?.signal });
  run = service.get(runId);
  service.update(runId, { evidence: [...run.evidence, result.evidence, ...result.artifacts],
    verificationIntents: run.verificationIntents.map((i) => i.requestId === intent.requestId ? { ...i, status: "COMPLETED", evidenceId: result.evidence.evidenceId } : i),
    events: [...run.events, { eventId: `event_${randomUUID()}`, type: "VERIFICATION_FINISHED", createdAt: result.record.finishedAt,
      payload: { verificationId: verification.verificationId, evidenceId: result.evidence.evidenceId, result: result.evidence.result } }] });
  service.assertActive(runId);
  if (!result.record.terminationConfirmed) throw new Error("Verification process resource closure failed; recovery required.");
  if (!result.record.candidateUnchanged) throw new Error("Verification changed the candidate or could not establish candidate identity; recovery required.");
  service.outcome?.event("VERIFICATION_COMPLETED",intent);
  return result;
}

async function supplement(service, runId, workspace, packet) {
  const results = [];
  for (const request of packet.requests) {
    service.assertActive(runId);
    const run = service.get(runId);
    try {
      let content;
      if (request.kind === "CODE") {
        content = workspace.readCode(run.capture, request.path);
        const evidence = evidenceRecord(service.artifactStore, run.candidate.candidateId, "CODE_SNAPSHOT", content, { path: request.path });
        service.update(runId, { evidence: [...run.evidence, evidence] });
        results.push({ requestItemId: request.requestItemId, evidenceId: evidence.evidenceId,
          ...excerpt(redactForEvidence(content), request.startLine, request.endLine) });
      } else if (request.kind === "EVIDENCE") {
        const evidence = run.evidence.find((e) => e.evidenceId === request.evidenceId && e.candidateId === run.candidate.candidateId);
        if (!evidence) throw new Error("Evidence does not belong to this candidate.");
        content = service.artifactStore.read(evidence.contentRef.sha256).toString("utf8");
        results.push({ requestItemId: request.requestItemId, evidenceId: evidence.evidenceId, ...excerpt(content, request.startLine, request.endLine) });
      } else if (request.kind === "VERIFY") {
        const verification = run.verifications.find((v) => v.verificationId === request.verificationId);
        if (!verification) throw new Error("Verification ID is not registered; request was not executed.");
        const result = await performVerification(service, runId, workspace, verification);
        results.push({ requestItemId: request.requestItemId, evidenceId: result.evidence.evidenceId, result: result.evidence.result,
          ...excerpt(service.artifactStore.read(result.evidence.contentRef.sha256).toString("utf8")) });
      } else {
        results.push({ requestItemId: request.requestItemId, status: "NEEDS_USER_DECISION", reason: request.question ?? request.purpose });
      }
    } catch (error) {
      service.assertActive(runId);
      results.push({ requestItemId: request.requestItemId, status: "UNAVAILABLE", reason: error.message });
      if (/candidate.*changed|changed.*candidate/iu.test(error.message)) throw error;
    }
  }
  return results;
}

export async function auditCandidate(service, runId, workspace) {
  service.assertActive(runId);
  let run = service.get(runId);
  const now = new Date().toISOString();
  const bindings = ensureBindings(service, run, now);
  if (canonicalJson(bindings) !== canonicalJson(run.conversationBindings ?? [])) run = service.update(runId, { conversationBindings:bindings });
  let auditManifest = createAuditManifest(run);
  const manifestRef = service.artifactStore.put(canonicalJson(auditManifest), { mimeType:"application/json", redacted:true });
  const manifestRecord = { auditManifestId:auditManifest.auditManifestId, auditManifestHash:auditManifest.auditManifestHash,
    candidateId:run.candidate.candidateId, contentRef:manifestRef, createdAt:now };
  if (!(run.auditManifests ?? []).some((item) => item.auditManifestHash === auditManifest.auditManifestHash)) {
    run = service.update(runId, { auditManifests:[...(run.auditManifests ?? []), manifestRecord] });
  }
  try {
    service.outcome?.event("ROUND0",auditManifest);
    const round0 = [];
    for (const role of REVIEW_ROLES) round0.push(await observeReview(service, runId, workspace, role, auditManifest, "ROUND0", []));
    run = service.get(runId);
    let reports = round0.map((item) => item.report);
    let artifacts = round0.map((item) => item.artifact);
    const aggregateContext = auditContext(run, `aggregate_${randomUUID()}`);
    let aggregate = aggregateReviewReports(reports.map((report) => ({ ...report, requestId:aggregateContext.requestId })), aggregateContext);
    if (reviewReportsDisagree(reports) || aggregate.assessments.some((item) => item.verdict !== "SATISFIED")) {
      for (const artifact of artifacts) run = service.update(runId, { reviewArtifacts:publishArtifact(service.get(runId), artifact.reviewArtifactId) });
      const sharedArtifacts = materializeSharedArtifacts(service, artifacts);
      service.outcome?.event("ROUND1",auditManifest);
      const cross = [];
      for (const role of REVIEW_ROLES) cross.push(await observeReview(service, runId, workspace, role, auditManifest, "ROUND1", sharedArtifacts));
      reports = cross.map((item) => item.report);
      artifacts = cross.map((item) => item.artifact);
      run = service.get(runId);
      const crossContext = auditContext(run, `aggregate_${randomUUID()}`);
      aggregate = aggregateReviewReports(reports.map((report) => ({ ...report, requestId:crossContext.requestId })), crossContext);
    }
    run = service.get(runId);
    const context = auditContext(run, aggregate.requestId);
    validateAuditResponse(aggregate, context);
    const result = evaluateCodeReview(aggregate, context);
    if (result.decision === "REWORK" && run.iteration < run.policy.maxIterations) {
      for (const artifact of artifacts) run = service.update(runId, { reviewArtifacts:publishArtifact(service.get(runId), artifact.reviewArtifactId) });
      const shared = (service.get(runId).reviewArtifacts ?? []).filter((item) =>
        item.candidateId === run.candidate.candidateId && item.visibility === "SHARED").map((item) => ({
          reviewArtifactId:item.reviewArtifactId, role:item.role, kind:item.kind, contentRef:item.contentRef, packetRef:item.packetRef,
        }));
      await planRework(service, runId, auditManifest, shared, result.findings.filter((item) => ["OPEN","FIX_SUBMITTED"].includes(item.status)));
    }
    run = service.get(runId);
    const reviewerIndependence = reviewerIndependenceSnapshot(run);
    service.update(runId, { ...(run.reviewRecovery?.status === "RESUMING"
      ? { reviewRecovery:{ ...run.reviewRecovery, status:"COMPLETED" } } : {}),
      findings:result.findings, auditResult:result.decision,
      reviews:[...run.reviews, { ...result, createdAt:new Date().toISOString(), candidateId:context.candidateId, requirementsRef:context.requirementsRef,
        requestId:context.requestId, auditManifestId:auditManifest.auditManifestId,
        auditManifestHash:auditManifest.auditManifestHash, reviewerRoles:[...REVIEW_ROLES],
        reviewerIndependence }],
      captures:[...run.captures, { capture:run.capture, review:result.report, reviewId:result.reviewId, decision:result.decision }],
      coordination:{ phase:result.decision === "PASS" ? "ACCEPTED" : result.decision === "REWORK" ? "READY_TO_EXECUTE" : "BLOCKED",
        activeRole:null, auditManifestHash:auditManifest.auditManifestHash,
        agreedWorkOrderId:service.get(runId).agreedWorkOrders?.at(-1)?.workOrderId ?? null },
      stage:result.decision === "PASS" ? "AWAITING_APPLY" : result.decision === "HOLD" ? "HOLD"
        : run.iteration >= run.policy.maxIterations ? "INCONCLUSIVE" : "REWORK",
      terminationReason:result.decision === "REWORK" && run.iteration >= run.policy.maxIterations ? "ITERATION_LIMIT" : null });
    service.outcome?.event(result.decision, auditManifest);
    await closeSettledReviewerTabs(service, runId);
  } catch (error) {
    const typedError = coordinationError(error);
    if (typedError.code === "AUDIT_MANIFEST_INVALIDATED") {
      service.update(runId, { coordination:{ phase:"ROUND0_RESTART", activeRole:null, auditManifestHash:null } });
      return auditCandidate(service, runId, workspace);
    }
    if (typedError.code === "WEB_BINDING_REQUIRED") {
      service.update(runId, { stage:"HOLD", auditResult:"HOLD", terminationReason:"WEB_BINDING_REQUIRED", error:typedError.message,
        coordination:{ phase:"WAITING_FOR_ROLE_BINDING", activeRole:typedError.role ?? null,
          bindingCode:typedError.bindingCode ?? null, bindingCandidates:typedError.bindingCandidates ?? [],
          auditManifestHash:auditManifest.auditManifestHash } });
      return;
    }
    const reason = typedError.code
      && ["REPORT_REPAIR_LIMIT","EVIDENCE_LIMIT","USER_DECISION_REQUIRED","PLAN_REPAIR_LIMIT","PLAN_CONSENSUS_NOT_REACHED"].includes(typedError.code)
      ? typedError.code : null;
    if (reason) {
      service.update(runId, { stage:"HOLD", auditResult:"HOLD", terminationReason:reason, error:typedError.message,
        missingInformation:typedError.missingInformation ?? [],
        coordination:{ phase:"BLOCKED", activeRole:null, auditManifestHash:auditManifest.auditManifestHash } });
      return;
    }
    throw error;
  }
}

export async function closeSettledReviewerTabs(service, runId) {
  const run = service.get(runId);
  const finalReview = run.reviews.at(-1);
  const receipts = run.webDeliveryReceipts ?? [];
  if (!["AWAITING_APPLY", "INCONCLUSIVE"].includes(run.stage) || !["PASS", "REWORK"].includes(finalReview?.decision)
    || finalReview.candidateId !== run.candidate?.candidateId || run.stopRequested
    || !REVIEW_ROLES.every(role => finalReview.reviewerRoles?.includes(role))
    || run.conversationBindings.some(binding => binding.activeDeliveryId)
    || receipts.some(receipt => !["ACKNOWLEDGED", "RECOVERY_DISCARDED"].includes(receipt.state))) return;
  for (const role of REVIEW_ROLES) {
    const current = service.get(runId);
    if (current.stage !== run.stage || current.candidate?.candidateId !== run.candidate?.candidateId
      || current.stopRequested || current.conversationBindings.some(binding => binding.activeDeliveryId)) return;
    const binding = bindingForRole(run, role);
    const receipt = receipts.findLast(item => item.role === role && item.sessionId === binding.sessionId);
    if (receipt?.state !== "ACKNOWLEDGED" || receipt.bridgeOwnedTab !== true || !receipt.responseRef?.sha256
      || receipt.conversationUrl !== binding.conversationUrl
      || run.reviewerTabCleanup?.[role]?.deliveryId === receipt.deliveryId) continue;
    const web = service.reviewerWeb(role, binding.provider ?? null);
    if (typeof web?.closePreparationTab !== "function") continue;
    let result;
    try {
      result = await web.closePreparationTab({ runId, sessionId:binding.sessionId, deliveryId:receipt.deliveryId,
        tabId:binding.tabId, windowId:binding.windowId, documentId:binding.documentId,
        conversationId:binding.conversationId, conversationUrl:binding.conversationUrl });
    } catch (error) { result = { status:"UNCONFIRMED", reason:coordinationError(error).code ?? "CLOSE_UNCONFIRMED" }; }
    try {
      const latest = service.get(runId);
      service.update(runId, { reviewerTabCleanup:{ ...latest.reviewerTabCleanup,
        [role]:{ ...result, deliveryId:receipt.deliveryId, at:new Date().toISOString() } } });
    } catch { /* Tab cleanup cannot change a committed audit result. */ }
  }
}
