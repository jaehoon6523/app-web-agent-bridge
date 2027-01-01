import { assertNoTurnDeliveryEvidence } from "./query-attempts.js";
import { sha256 } from "./query-response-receipt.js";
import { randomUUID } from "node:crypto";
import { createWebSessionBinding } from "../runtime/web/binding.js";

const fail = (code, message) => Object.assign(new Error(message), { code });
const unresolved = () => fail("PLAIN_START_TAB_OWNERSHIP_UNKNOWN", "Delivery ownership is unresolved.");

// Only a fresh Judge may follow the window of the acknowledged Critic.
// A pending draft or a retry already has its own document constraints.
function criticWindowForJudge(run, role) {
  const critic = run.roles.CRITIC, bound = critic.binding, receipt = critic.browserReceipt;
  if (role !== run.roles.JUDGE || role.state !== "PREPARING" || role.binding || role.pendingDraft
    || role.priorNotDispatched || role.notDispatched || role.rebindIntent || role.replacementStarted
    || role.sessionId !== `web_${run.runId}_JUDGE` || critic.state !== "ACK_CONFIRMED"
    || critic.sessionId !== `web_${run.runId}_CRITIC` || bound?.sessionId !== critic.sessionId
    || bound.runId !== run.runId || bound.bindingStatus !== "BOUND" || !bound.conversationUrl
    || !Number.isSafeInteger(bound.tabId) || bound.tabId < 0 || !Number.isSafeInteger(bound.windowId)
    || bound.windowId < 0 || !Number.isSafeInteger(run.preferredWindowId) || run.preferredWindowId < 0
    || bound.windowId === run.preferredWindowId || receipt?.status !== "PERSISTED"
    || receipt.deliveryId !== critic.turnId || typeof critic.response !== "string" || !critic.response
    || receipt.response?.sha256 !== sha256(critic.response)
    || receipt.response.utf8Bytes !== Buffer.byteLength(critic.response)) return null;
  return {windowId:bound.windowId,tabId:bound.tabId,conversationUrl:bound.conversationUrl,
    deliveryId:critic.turnId,closed:critic.tabCleanup?.status === "CLOSED"
      && critic.tabCleanup.tabId === bound.tabId && critic.tabCleanup.documentId === bound.documentId};
}

// Creation has no old-tab lookup. A returned draft is a newly allocated
// document, not permission to adopt another session's tab.
export async function createRoleRoot({web, run, role, binding, rootUrl}) {
  const delivery = await web.inspectDelivery();
  assertNoTurnDeliveryEvidence(delivery, role);
  const detached = await detachedRoleRoot({web, role, binding, delivery, rootUrl, assertUnsent:assertNoTurnDeliveryEvidence});
  if (detached) return detached;
  const criticWindow = criticWindowForJudge(run, role);
  try {
    const created = await web.resume({ binding, focus:false, createNewConversation:true,
      ...(criticWindow ? {criticWindow} : {}) });
    return {binding:created,criticWindow};
  } catch (error) {
    const target = error.details;
    if (error.code !== "ROOT_INPUT_NOT_EMPTY" || !Number.isSafeInteger(target?.tabId)
      || target.tabId < 0 || !/^[a-f0-9-]{36}$/iu.test(target.documentId ?? "")) throw error;
    return {draft:target,failure:error,criticWindow};
  }
}

/** Returns null when nothing is pending. Otherwise stages a separate tab and lets
 * the explicit rebind park the other session's delivery, which is never discarded.
 * @param {{web:any,role:any,binding:any,delivery:any,rootUrl:string,assertUnsent:(delivery:any,role:any)=>void}} input */
export async function detachedRoleRoot({ web, role, binding, delivery, rootUrl, assertUnsent }) {
  const owners = delivery.scopedDeliveries;
  if (delivery.scopedDeliveriesTruncated !== false
    || owners.some(slot => !Number.isSafeInteger(slot.tabId))) throw unresolved();
  if (delivery.currentDeliveryId === null) return null;
  if (delivery.detachedReviewProtocol !== 1 || !Number.isSafeInteger(delivery.tabId) || !delivery.runId
    || !delivery.sessionId || delivery.sessionId === binding.sessionId || !delivery.documentId
    || delivery.frameId !== 0 || !delivery.conversationUrl || owners.some(slot =>
      slot.sessionId === delivery.sessionId || slot.deliveryId === delivery.currentDeliveryId
        || slot.tabId === delivery.tabId)) throw unresolved();
  const changed = () => fail("PLAIN_START_TAB_OWNERSHIP_CHANGED", "The staged reviewer tab changed.");
  const stagingRunId = `plain_${randomUUID()}`;
  const roleName = binding.sessionId.endsWith("_JUDGE") ? "JUDGE" : "CRITIC";
  const staged = await web.prepareDetachedReviewTab(createWebSessionBinding({ ...binding,
    runId:stagingRunId, sessionId:`web_${stagingRunId}_${roleName}`, windowId:null }));
  if (staged.bindingStatus !== "ROOT_READY" || staged.conversationUrl !== rootUrl
    || (binding.windowId !== null && staged.windowId !== binding.windowId)) throw changed();
  const rebound = await web.rebind({ binding, tabId:staged.tabId, focus:true });
  if (rebound?.sessionId !== binding.sessionId || rebound.runId !== binding.runId
    || rebound.tabId !== staged.tabId || rebound.documentId !== staged.documentId) throw changed();
  const after = await web.inspectDelivery();
  assertUnsent(after, role);
  if (after.currentDeliveryId !== null || !after.scopedDeliveries.some(slot =>
    slot.sessionId === delivery.sessionId && slot.deliveryId === delivery.currentDeliveryId
      && slot.tabId === delivery.tabId)) throw changed();
  return { binding:rebound };
}
