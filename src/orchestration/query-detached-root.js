import { randomUUID } from "node:crypto";
import { createWebSessionBinding } from "../runtime/web/binding.js";

const fail = (code, message) => Object.assign(new Error(message), { code });
const unresolved = () => fail("PLAIN_START_TAB_OWNERSHIP_UNKNOWN", "Delivery ownership is unresolved.");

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
