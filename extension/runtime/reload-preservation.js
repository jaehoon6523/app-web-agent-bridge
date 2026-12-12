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
