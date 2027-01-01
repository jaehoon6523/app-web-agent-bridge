function sortedValue(value) {
  if (Array.isArray(value)) return value.map(sortedValue);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.keys(value).sort().map(key => [key, sortedValue(value[key])]));
}

// Runs in the content script's isolated world. No prompt or response leaves it.
export async function inspectLiveQueryPair(url, expectedId, sentPrefix, truncated = false) {
  const provider = globalThis.WebBridgePageProviders?.resolve(location.href);
  if (location.href !== url || provider?.provider !== "CHATGPT_WEB" || provider.detectGeneration()) return null;
  const messages = provider.readMessages();
  const runtime = globalThis.ChatGptBridgeContentRuntime;
  // Legacy receivers can only prove an isolated pair. The server still
  // checks its user ID against the unique submission before COMMIT.
  // A prefix cannot choose a Turn. Preserve the old isolated-pair rule for legacy slots.
  if (sentPrefix && !expectedId) return null;
  const id = expectedId ?? (messages.length === 2 ? messages[0].id : null);
  if (!id) return null;
  const pair = runtime?.selectQueryPair
    ? runtime.selectQueryPair(messages,id)
    : messages.length === 2 && messages[0].id === id && {user:messages[0],assistant:messages[1]};
  if (!pair) return null;
  const {user, assistant} = pair;
  if (sentPrefix && !globalThis.WebBridgeResponseText?.matchSentMessages(messages,[sentPrefix],user,truncated)) return null;
  if (user.role !== "user" || assistant.role !== "assistant"
    || ![user,assistant].every(m=>m.identity?.kind === "PROVIDER_STABLE" && m.id && m.identity.id === m.id
      && m.text?.trim() && m.element?.isConnected) || user.id === assistant.id
    || provider.assistantCompletion(assistant.element) !== "ASSISTANT_TURN_COMPLETE") return null;
  const body = await provider.utf8Fingerprint(JSON.stringify([user.text,assistant.text]));
  return {userId:user.id,assistantId:assistant.id,body:body.sha256,
    receiver:globalThis.ChatGptBridgeContentRuntime?.documentId};
}

// Negotiated separately from v2. The durable owner digest must remain byte-compatible.
export async function liveQueryProof(state, chrome, {restore, chromeDocumentId} = {}) {
  if (state.webProvider !== "CHATGPT_WEB" || !/^query_[a-f0-9-]{36}$/u.test(state.lastBoundRunId)
    || !/^plain_turn_[a-f0-9-]{36}$/u.test(state.currentDeliveryId) || state.completedDelivery != null
    || !Number.isSafeInteger(state.windowId) || !await pendingReloadDigest(state)) return null;
  const inventory = await chrome.tabs.query({});
  const tab = inventory.find(t=>t.id === state.tabId);
  if (!tab || tab.windowId !== state.windowId || tab.status !== "complete" || tab.discarded || tab.incognito || tab.pendingUrl
    || !/^https:\/\/chatgpt\.com\/c\/[a-f0-9-]{36}$/u.test(tab.url)
    || !["https://chatgpt.com/",tab.url].includes(state.conversationUrl)
    || inventory.some(t=>t.id !== tab.id && (t.url?.split(/[?#]/u)[0] === tab.url || t.pendingUrl === tab.url))
    || Object.values(state.deliveryScopes).some(s=>s.conversationUrl === tab.url)) return null;
  if (restore) {
    if (!chromeDocumentId) return null;
    const [top] = await chrome.scripting.executeScript({target:{tabId:tab.id,documentIds:[chromeDocumentId]},
      func:()=>location.href});
    if (top?.frameId !== 0 || top.documentId !== chromeDocumentId || top.result !== tab.url) return null;
    await restore(tab.id,8000,false,tab.url);
  }
  const [frame] = await chrome.scripting.executeScript({target:{tabId:tab.id,frameIds:[0]},
    world:"ISOLATED",func:inspectLiveQueryPair,args:[tab.url,state.lastObservedUserMessageId ?? null,...(state.sentPrefix ? [state.sentPrefix,state.sentPrefixTruncated === true] : [])]});
  const pair = frame?.result;
  if (!frame?.documentId || frame.frameId !== 0 || (chromeDocumentId && frame.documentId !== chromeDocumentId)
    || (state.lastObservedUserMessageId != null && pair?.userId !== state.lastObservedUserMessageId)
    || !pair?.receiver || !pair.userId || !pair.assistantId || !/^[a-f0-9]{64}$/u.test(pair.body)) return null;
  const page = await chrome.tabs.sendMessage(tab.id,{type:"agent.ping"},{documentId:frame.documentId});
  if (page?.ok !== true || page.ready !== true || page.busy !== false || page.generating !== false
    || page.composerEmpty !== true || page.attachmentsPresent !== false || page.frameId !== 0
    || page.pageUrl !== tab.url || page.url !== tab.url || page.documentId !== pair.receiver
    || page.runtimeVersion !== chrome.runtime.getManifest().version) return null;
  return {runId:state.lastBoundRunId,turnId:state.currentDeliveryId,sessionId:state.lastBoundSessionId,
    tabId:tab.id,windowId:tab.windowId,documentId:state.documentId,chromeDocumentId:frame.documentId,
    conversationUrl:tab.url,userId:pair.userId,assistantId:pair.assistantId,body:pair.body};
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

// No document is adopted. Only a fully detached, unacknowledged ChatGPT
// root can use this separately negotiated preservation proof.
export async function detachedQueryProof(state) {
  const {lastBoundSessionId:sessionId,lastBoundRunId:runId,currentDeliveryId:turnId}=state;
  if (state.bindingStatus!=="NEEDS_REBIND" || state.webProvider!=="CHATGPT_WEB"
    || state.conversationUrl!=="https://chatgpt.com/" || state.conversationId!==null
    || !["windowId","tabId","documentId","frameId","completedDelivery"].every(k=>state[k]===null)
    || !/^query_[a-f0-9-]{36}$/u.test(runId) || !/^plain_turn_[a-f0-9-]{36}$/u.test(turnId)
    || !["CRITIC","JUDGE"].some(role=>sessionId==="web_"+runId+"_"+role)
    || state.lastDeliveryDiscard?.deliveryId===turnId || state.lastAcknowledgedDelivery?.deliveryId===turnId
    || state.acknowledgedDeliveries?.some(a=>a.deliveryId===turnId) || state.invalidDeliveryArchives?.[turnId]) return null;
  const digest=await ownerDigest(state,null,true);
  return digest ? {sessionId,runId,turnId,digest,userId:state.lastObservedUserMessageId??null} : null;
}

// v1 stays byte-compatible so an already installed service worker can upgrade.
export async function pendingReloadDigest(state, tabs = null) {
  return ownerDigest(state,tabs,false);
}

async function ownerDigest(state,tabs,detached) {
  if (!state?.extensionIdentity || !state.controllerUrl || !state.deliveryScopes
    || (!state.currentDeliveryId && state.completedDelivery != null)) return null;
  const owners = Object.entries(state.deliveryScopes);
  if (state.currentDeliveryId && !detached) owners.push([state.lastBoundSessionId,state]);
  const sessions = new Set(), deliveries = new Set(), targets = new Set();
  if (detached) {
    sessions.add(state.lastBoundSessionId);
    deliveries.add(state.currentDeliveryId);
  }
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
  const snapshot = sortedValue({protocol:detached?"detached-query-1":2, extensionIdentity:state.extensionIdentity,controllerUrl:state.controllerUrl,
    current,deliveryScopes:state.deliveryScopes,lastAcknowledgedDelivery:state.lastAcknowledgedDelivery,
    acknowledgedDeliveries:state.acknowledgedDeliveries ?? [],
    lastDeliveryDiscard:state.lastDeliveryDiscard,invalidDeliveryArchives:state.invalidDeliveryArchives});
  const hash = await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(snapshot)));
  return Array.from(new Uint8Array(hash),byte=>byte.toString(16).padStart(2,"0")).join("");
}
