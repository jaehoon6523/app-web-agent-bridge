import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { persistPreparation } from "./preparation-persistence.js";
import { canonicalJson } from "../domain/canonical-json.js";
import { createWebSessionBinding } from "../runtime/web/binding.js";
import { projectedError, selectableTabsFor, USER_TAB_SELECTION_ERRORS } from "./preparation-diagnostics.js";
import { submittedRootRecovery, bindSubmittedRootRecovery } from "./submitted-root-recovery.js";
import { PLAIN_TEXT_DISCUSSION } from "./preparation-plain-text.js";

export function fail(message, code = "PREPARATION_CONFLICT", details = null) { throw Object.assign(new Error(message), { code, details }); }
export const stamp = () => new Date().toISOString();
export const TAB_RECHECK_ERRORS = new Set(["WEB_DOCUMENT_CHANGED", "WEB_TAB_INVENTORY_CHANGED"]);
export function isUnsentFailure(delivery, error) {
  return delivery?.state === "FAILED" && (delivery.unsent === true || error?.details?.browserDispatchStarted === false);
}

export async function executePreparationWebCommand(service, context, type, input) {
  let session = context.webSession;
  for (const [key, value] of Object.entries({ sessionId: session.sessionId, conversationId: session.conversationId,
    conversationUrl: session.conversationUrl, deliveryId: session.activeDeliveryId })) {
    if (input[key] !== value) fail("Web identity mismatch: " + key, "DELIVERY_RECOVERY_MISMATCH");
  }
  const recoverSubmitted = type === "web.reconcile" ? submittedRootRecovery(context, input.recoveryTarget) : null;
  if (type === "web.reconcile" && input.recoveryTarget !== undefined && !recoverSubmitted?.documentId) {
    fail("The supplied root recovery identity is unavailable.", "DELIVERY_RECOVERY_MISMATCH");
  }
  if (!service.capabilities().includes(type)
    && !(recoverSubmitted?.documentId && context === service.current && service.available() && !service.jobs.has(context.preparationId))) {
    fail("Web operation is unavailable.");
  }
  const pendingDelivery = context.deliveries.find(item => item.deliveryId === session.activeDeliveryId);
  if (type === "web.reconcile" && isUnsentFailure(pendingDelivery, context.error)
    && pendingDelivery.tabRecheck && TAB_RECHECK_ERRORS.has(context.error?.code)) {
    context.error = null; context.diagnostics = null; context.state = "INITIALIZING";
    pendingDelivery.state = "RESERVED";
    await service.touch(context);
    service.launchDelivery(context, pendingDelivery.deliveryId);
    return service.snapshot();
  }
  if (type === "web.rebind") {
    const delivery = context.deliveries.find((item) => item.deliveryId === session.activeDeliveryId);
    const candidates = context.error?.code === "WEB_TAB_SELECTION_REQUIRED"
      ? context.error?.details?.candidates ?? []
      : [];
    const selected = candidates.find((candidate) => candidate.tabId === input.selectedTabId);
    if (!delivery || delivery.state !== "FAILED" || context.error?.details?.browserDispatchStarted !== false
      || !selected || service.jobs.has(context.preparationId)) {
      fail("The selected ChatGPT tab is no longer an eligible unsent recovery target.", "DELIVERY_RECOVERY_MISMATCH");
    }
    if (typeof service.web?.rebind !== "function") fail("The Web adapter does not support explicit tab selection.", "WEB_REBIND_UNAVAILABLE");
    const bootstrap = session.conversationUrl === null && session.conversationId === null;
    let rebound;
    try { rebound = await service.web.rebind({
      tabId: selected.tabId,
      focus: true,
      binding: createWebSessionBinding({
        sessionId: session.sessionId, runId: context.preparationId,
        tabId: null, windowId: null, documentId: null, frameId: null,
        conversationUrl: session.conversationUrl, conversationId: session.conversationId,
        title: null, lastObservedUserMessageId: session.lastObservedUserMessageId,
        lastObservedAssistantMessageId: session.lastObservedAssistantMessageId,
        bindingStatus: "NEEDS_REBIND",
      }),
    }); } catch (rawError) {
      const error = projectedError(rawError);
      if (error.details?.browserDispatchStarted === false && USER_TAB_SELECTION_ERRORS.has(error.code)) {
        const currentCandidates = selectableTabsFor(error, session);
        context.error = {
          code: currentCandidates.length ? "WEB_TAB_SELECTION_REQUIRED" : error.code,
          message: error.message,
          details: { ...error.details, candidates:currentCandidates },
        };
        await service.touch(context);
      }
      throw rawError;
    }
    if (rebound.sessionId !== session.sessionId || rebound.runId !== context.preparationId
      || (!bootstrap && (rebound.conversationUrl !== session.conversationUrl || rebound.conversationId !== session.conversationId))
      || (bootstrap && (rebound.bindingStatus !== "ROOT_READY" || rebound.conversationUrl !== "https://chatgpt.com/" || rebound.conversationId !== null))) {
      fail("Explicit rebind returned a different ChatGPT session.", "DELIVERY_RECOVERY_MISMATCH");
    }
    service.checkVersion(context, input.expectedVersion);
    Object.assign(session, {
      conversationUrl: rebound.conversationUrl, conversationId: rebound.conversationId,
      tabId: rebound.tabId, windowId: rebound.windowId, documentId: rebound.documentId, frameId: rebound.frameId,
      bindingState: rebound.bindingStatus,
    });
    context.conversationUrl = rebound.conversationUrl;
    context.error = null; context.diagnostics = null; context.state = "INITIALIZING";
    delivery.state = "RESERVED"; delivery.conversationId = rebound.conversationId;
    await service.touch(context);
    service.launchDelivery(context, delivery.deliveryId, rebound);
    return service.snapshot();
  }
  // Explicit reconcile is the user-authorized refresh path, including an
  // ACK_PENDING response that may have one manually completed follow-up.
  const refreshCompleted = type === "web.reconcile" && !pendingDelivery?.cancelRequestedAt;
  const recoveryBefore = recoverSubmitted ? canonicalJson(context) : null;
  const observed = await service.web.inspectDelivery(recoverSubmitted ? { recoverSubmitted } : { refreshCompleted, adoptManualFollowup: refreshCompleted && type === "web.reconcile" }, type === "web.reconcile" ? input.requestId : null);
  if (recoverSubmitted) {
    if (service.jobs.has(context.preparationId) || canonicalJson(context) !== recoveryBefore) {
      fail("Preparation changed during recovery.", "DELIVERY_RECOVERY_MISMATCH");
    }
    const next = structuredClone(context);
    bindSubmittedRootRecovery(next, next.webSession, observed, recoverSubmitted);
    service.setDiagnostics(next, observed);
    const delivery = next.deliveries.find(item => item.deliveryId === next.webSession.activeDeliveryId);
    if (!delivery || delivery.response) fail("Recovery delivery changed.", "DELIVERY_RECOVERY_MISMATCH");
    delivery.conversationId = observed.completedDelivery.binding.conversationId;
    delivery.trace = structuredClone(observed.completedDelivery.trace);
    delivery.response = structuredClone(observed.completedDelivery);
    delivery.state = "RESPONSE_COMPLETED";
    next.version++; next.updatedAt = stamp();
    try {
      await persistPreparation(service.db, () => {
        if (service.data.contexts[context.preparationId] !== context || canonicalJson(context) !== recoveryBefore
          || service.jobs.has(context.preparationId)) {
          fail("Preparation changed during recovery.", "DELIVERY_RECOVERY_MISMATCH");
        }
        return canonicalJson({ ...service.data, contexts:{ ...service.data.contexts, [context.preparationId]:next } });
      }, () => { Object.assign(context, next); }, () => service.closed);
    } catch (error) {
      if (error instanceof AggregateError) {
        // Do not overwrite an unknown transaction outcome with a failed receipt.
        service.closed = true;
        throw Object.assign(new Error("Recovery persistence outcome is unknown; further writes are blocked.", { cause:error }),
          { code:"RECOVERY_PERSISTENCE_UNCERTAIN" });
      }
      throw error;
    }
    session = context.webSession;
  } else {
    service.checkVersion(context, input.expectedVersion);
    service.setDiagnostics(context, observed); await service.touch(context);
  }
  const completed = observed.completedDelivery;
  if (!recoverSubmitted && completed && completed.turnId === session.activeDeliveryId && completed.binding?.sessionId === session.sessionId
    && completed.binding?.runId === context.preparationId && completed.binding?.conversationId === session.conversationId) {
    const delivery = context.deliveries.find((d) => d.deliveryId === session.activeDeliveryId);
    if (delivery && (!delivery.response || refreshCompleted)) {
      if (delivery.response) (delivery.responseHistory ??= []).push(delivery.response);
      if (recoverSubmitted) { delivery.conversationId = completed.binding.conversationId; delivery.trace = completed.trace; }
      if (delivery.validation?.format === PLAIN_TEXT_DISCUSSION && !isDeepStrictEqual(delivery.response, completed)) {
        delete delivery.validation;
        delete delivery.processingState;
      }
      delivery.response = completed; delivery.state = "RESPONSE_COMPLETED"; await service.touch(context);
    }
  }
  if (type === "web.inspect") return service.snapshot();
  if (session.activeDeliveryId !== input.deliveryId) fail("Delivery changed while inspecting.", "DELIVERY_RECOVERY_MISMATCH");
  const expected = { ...input, runId: context.preparationId, currentDeliveryId: input.deliveryId };
  if (!context.diagnostics.exactConversation) fail("Conversation is ambiguous.", "DELIVERY_RECOVERY_MISMATCH");
  if (type === "web.focus") await service.web.focusDelivery(expected);
  else if (type === "web.stop") {
    if (!context.diagnostics.canStop) fail("Generating delivery is not confirmed.");
    const ownsDelivery = () => context === service.current && context.webSession === session
      && session.activeDeliveryId === input.deliveryId && session.conversationId === input.conversationId
      && session.conversationUrl === input.conversationUrl;
    const stopped = await service.web.stopDelivery(expected);
    if (!ownsDelivery()) fail("Delivery changed while stopping.", "DELIVERY_RECOVERY_MISMATCH");
    service.setDiagnostics(context, stopped); await service.touch(context);
    const delivery = ownsDelivery() && context.deliveries.find((d) => d.deliveryId === input.deliveryId);
    if (delivery) { delivery.stopped = true; await service.touch(context); }
  } else if (type === "web.reconcile") {
    const delivery = context.deliveries.find((d) => d.deliveryId === session.activeDeliveryId);
    if (!delivery?.response || service.jobs.has(context.preparationId)) fail("No durable completed response; inspect the conversation. No clear or resend.", "RECOVERY_REQUIRED");

    // The durable preparation owns the conversation identity. Rebind only
    // when the live adapter cannot prove that it still owns that exact
    // session/run/conversation binding.
    const adapterState = typeof service.web.inspect === "function"
      ? await service.web.inspect()
      : null;
    const localBinding = adapterState?.binding ?? null;
    const hasExactLocalBinding = localBinding !== null
      && localBinding.sessionId === session.sessionId
      && localBinding.runId === context.preparationId
      && localBinding.conversationUrl === session.conversationUrl
      && localBinding.conversationId === session.conversationId
      && localBinding.bindingStatus === "BOUND";

    if (!hasExactLocalBinding) {
      const rebound = await service.web.resume({
        focus:false,
        binding:createWebSessionBinding({
          sessionId:session.sessionId,
          runId:context.preparationId,
          tabId:null,
          windowId:null,
          documentId:null,
          frameId:null,
          conversationUrl:session.conversationUrl,
          conversationId:session.conversationId,
          title:null,
          lastObservedUserMessageId:session.lastObservedUserMessageId,
          lastObservedAssistantMessageId:session.lastObservedAssistantMessageId,
          bindingStatus:"NEEDS_REBIND",
        }),
      });
      if (rebound.sessionId !== session.sessionId
        || rebound.runId !== context.preparationId
        || rebound.conversationUrl !== session.conversationUrl
        || rebound.conversationId !== session.conversationId
        || rebound.bindingStatus !== "BOUND") {
        fail("Reconcile restored a different Web session binding.", "DELIVERY_RECOVERY_MISMATCH");
      }
      Object.assign(session, {
        tabId:rebound.tabId,
        windowId:rebound.windowId,
        documentId:rebound.documentId,
        frameId:rebound.frameId,
        bindingState:rebound.bindingStatus,
        lastObservedUserMessageId:rebound.lastObservedUserMessageId,
        lastObservedAssistantMessageId:rebound.lastObservedAssistantMessageId,
      });
      await service.touch(context);
    }
    await service.complete(context, delivery);
  }
  return service.snapshot();
}
