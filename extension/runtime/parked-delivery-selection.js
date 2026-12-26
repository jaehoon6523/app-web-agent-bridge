import { ExtensionStateError } from "./storage.js";

export async function selectParkedDelivery({ store, turnGate, message, send, broadcastPopupState }) {
  const requestId = message?.requestId;
  let held;
  try {
    if (typeof requestId !== "string" || !requestId) throw new ExtensionStateError("INVALID_REQUEST", "A request ID is required.");
    held = turnGate.reserve(requestId);
    const expected = message.payload ?? {};
    const state = await store.read();
    const slot = state.deliveryScopes?.[expected.sessionId];
    const activeScopes = Object.entries(state.deliveryScopes ?? {}).filter(([, value]) => value?.currentDeliveryId);
    if (!slot || slot.currentDeliveryId !== expected.deliveryId
      || state.currentDeliveryId !== null || state.completedDelivery !== null
      || state.lastBoundSessionId !== expected.maintenanceSessionId || state.lastBoundRunId !== expected.maintenanceRunId
      || state.webProvider !== expected.provider || state.extensionIdentity !== expected.extensionIdentity
      || state.bindingStatus !== "ROOT_READY" || state.conversationUrl !== expected.maintenanceRootUrl
      || state.conversationId !== null || activeScopes.length !== 1 || activeScopes[0][0] !== expected.sessionId
      || slot.lastBoundRunId !== expected.runId || slot.webProvider !== expected.provider
      || slot.conversationUrl !== expected.conversationUrl || slot.conversationId !== expected.conversationId
      || slot.tabId !== expected.slot?.tabId || slot.windowId !== expected.slot?.windowId
      || slot.documentId !== expected.slot?.documentId || slot.frameId !== expected.slot?.frameId
      || slot.completedDelivery !== null) {
      throw new ExtensionStateError("DELIVERY_SCOPE_OWNER_UNCONFIRMED", "The parked delivery and maintenance owner do not match the authenticated handoff request.");
    }
    const selected = await store.selectDeliveryScope({ sessionId:expected.sessionId,
      deliveryId:expected.deliveryId, expectedParked:expected });
    send({ type:"extension.delivery.scope-selected", requestId, payload:{
      currentDeliveryId:selected.currentDeliveryId, sessionId:selected.lastBoundSessionId,
      runId:selected.lastBoundRunId, provider:selected.webProvider, conversationUrl:selected.conversationUrl,
      conversationId:selected.conversationId, tabId:selected.tabId, documentId:selected.documentId,
      frameId:selected.frameId, bindingStatus:selected.bindingStatus,
      maintenanceSessionId:expected.maintenanceSessionId,
    } });
  } catch (error) {
    send({ type:"extension.delivery.scope-selected", requestId, payload:{
      status:"REJECTED", code:error?.code ?? "DELIVERY_SCOPE_OWNER_UNCONFIRMED",
    } });
  } finally {
    if (held) turnGate.release(held);
    broadcastPopupState?.();
  }
}
