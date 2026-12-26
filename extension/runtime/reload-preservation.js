function sortedValue(value) {
  if (Array.isArray(value)) return value.map(sortedValue);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.keys(value).sort().map(key => [key, sortedValue(value[key])]));
}

export async function parkedReloadDigest(state) {
  if (!state?.extensionIdentity || state.currentDeliveryId !== null || state.completedDelivery !== null
    || !state.deliveryScopes || Object.values(state.deliveryScopes).some(scope =>
      !scope.currentDeliveryId || !scope.lastBoundRunId || scope.frameId !== 0
      || !Number.isSafeInteger(scope.tabId) || !scope.documentId || !scope.conversationUrl)) return null;
  const snapshot = sortedValue({
    extensionIdentity:state.extensionIdentity, controllerUrl:state.controllerUrl,
    currentDeliveryId:state.currentDeliveryId, deliveryScopes:state.deliveryScopes,
    lastAcknowledgedDelivery:state.lastAcknowledgedDelivery, lastDeliveryDiscard:state.lastDeliveryDiscard,
    invalidDeliveryArchives:state.invalidDeliveryArchives,
  });
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(snapshot)));
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, "0")).join("");
}

// v1 stays byte-compatible so an already installed service worker can upgrade.
export async function pendingReloadDigest(state, tabs = null) {
  if (!state?.extensionIdentity || !state.controllerUrl || !state.deliveryScopes
    || (!state.currentDeliveryId && state.completedDelivery != null)) return null;
  const owners = Object.entries(state.deliveryScopes);
  if (state.currentDeliveryId) owners.push([state.lastBoundSessionId,state]);
  const sessions = new Set(), deliveries = new Set(), targets = new Set();
  for (const [session,slot] of owners) {
    if (!session || !slot?.currentDeliveryId || !slot.lastBoundRunId || !slot.documentId
      || !slot.conversationUrl || !Number.isSafeInteger(slot.tabId) || slot.tabId < 0 || slot.frameId !== 0
      || sessions.has(session) || deliveries.has(slot.currentDeliveryId) || targets.has(slot.tabId)
      || (slot.completedDelivery && slot.completedDelivery.turnId !== slot.currentDeliveryId)) return null;
    sessions.add(session);
    deliveries.add(slot.currentDeliveryId);
    targets.add(slot.tabId);
  }
  // An active document may still hold the only response and document-local IDs.
  // Only the extension can establish absence, both at reservation and at commit.
  if (tabs && state.currentDeliveryId) {
    const inventory = await tabs.query({});
    if (!Array.isArray(inventory) || inventory.some(tab => tab.id === state.tabId)) return null;
  }
  const current = state.currentDeliveryId ? Object.fromEntries([
    "currentDeliveryId","lastBoundSessionId","lastBoundRunId","webProvider","conversationUrl","conversationId",
    "tabId","windowId","documentId","frameId","completedDelivery","lastObservedUserMessageId","lastObservedAssistantMessageId",
  ].map(key => [key,state[key]])) : null;
  const snapshot = sortedValue({protocol:2, extensionIdentity:state.extensionIdentity,controllerUrl:state.controllerUrl,
    current,deliveryScopes:state.deliveryScopes,lastAcknowledgedDelivery:state.lastAcknowledgedDelivery,
    acknowledgedDeliveries:state.acknowledgedDeliveries ?? [],
    lastDeliveryDiscard:state.lastDeliveryDiscard,invalidDeliveryArchives:state.invalidDeliveryArchives});
  const hash = await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(snapshot)));
  return Array.from(new Uint8Array(hash),byte=>byte.toString(16).padStart(2,"0")).join("");
}
