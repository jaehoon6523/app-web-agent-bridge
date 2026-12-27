import { createWebSessionBinding } from "../runtime/web/binding.js";

function reject() {
  throw Object.assign(new Error("Cannot establish an unsent attempt and an exclusive empty target."),
    {code:"QUERY_REBIND_PROOF_UNVERIFIED"});
}

// Attempt boundaries are journal positions, including for pre-upgrade Runs.
// Only a complete call -> [accepted] -> NOT_DISPATCHED -> retry sequence can
// be excluded from the single successful call used for response attribution.
export function currentAttempt(run, name, history, mode) {
  const role = run.roles[name];
  const events = history.filter(e => e.turnId === role.turnId);
  const invalid = () => mode === "receipt" ? [] : reject();
  if (events.some(e => e.runId !== run.runId || e.role !== name)) return invalid();
  const matches = (saved, row) => saved && row && Object.keys(row).every(key =>
    key === "event" || key === "at" || row[key] === saved[key]);
  if (mode !== "receipt" && (role.response || role.browserReceipt || !role.turnId || !role.text
    || role.runId !== run.runId || role.sessionId !== `web_${run.runId}_${name}`)) return invalid();
  let start = 0, call, accepted, proof, prior, bound;
  for (const [index,event] of events.entries()) {
    switch (event.event) {
      case "ROLE_DOCUMENT_BOUND":
      case "ROLE_REBOUND":
        if (call || proof) return invalid();
        bound = event;
        break;
      case "TURN_CALL_STARTED":
        if (call || proof || event.sessionId !== role.sessionId || event.sent !== role.text || !event.documentId) return invalid();
        call = event;
        break;
      case "BROWSER_PROMPT_REQUEST_ACCEPTED":
        if (!call || accepted || proof || event.documentId !== call.documentId) return invalid();
        accepted = event;
        break;
      case "TURN_NOT_DISPATCHED":
        if (!call || proof || event.sessionId !== role.sessionId || event.documentId !== call.documentId
          || !Number.isSafeInteger(event.tabId) || event.tabId < 0 || (accepted && event.tabId !== accepted.tabId)
          || bound?.documentId !== event.documentId || bound?.tabId !== event.tabId || bound.sessionId !== event.sessionId
          || event.frameId !== 0 || event.status !== "NOT_DISPATCHED" || event.dispatchStatus !== "NOT_DISPATCHED"
          || event.browserDispatchStarted !== false || event.sendAttempted !== false
          || event.userMessageId !== null || event.observedMessageId !== null
          || !["BASELINE_CAPTURE","COMPOSER_INPUT","SEND_CONTROL"].includes(event.stage)) return invalid();
        proof = event;
        break;
      case "TURN_NOT_DISPATCHED_REBIND_STARTED":
        if (!proof || event.previousDocumentId !== proof.documentId) return invalid();
        prior = proof;
        call = accepted = proof = bound = null;
        start = index + 1;
        break;
      case "TURN_OUTCOME_UNCERTAIN":
        return invalid();
      case "UI_SEND_ATTEMPT_CONFIRMED":
      case "RESPONSE_RECOVERED":
      case "PERSISTED":
      case "ACK_CONFIRMED":
      case "ACK_CONFIRMED_RECOVERED":
        if (mode !== "receipt" || !call || proof
          || ((prior || role.priorNotDispatched) && !matches(role.priorNotDispatched,prior))) return invalid();
        // From the first send evidence on, no later attempt can be justified.
        if (events.slice(index).some(e => ["TURN_CALL_STARTED","TURN_NOT_DISPATCHED",
          "TURN_NOT_DISPATCHED_REBIND_STARTED","TURN_OUTCOME_UNCERTAIN"].includes(e.event))) return invalid();
        return events.slice(start);
    }
  }
  if (mode === "receipt") return [];
  if (mode === "retry") {
    if (!matches(role.notDispatched, proof) || proof.documentId !== role.binding?.documentId
      || proof.tabId !== role.binding.tabId) reject();
  } else if (call || proof || (role.notDispatched && !matches(role.notDispatched,prior))) reject();
  if ((prior || role.priorNotDispatched) && !matches(role.priorNotDispatched, prior)) reject();
  return events.slice(start);
}

export function assertNoTurnDeliveryEvidence(delivery, role) {
  if (!delivery || delivery.extensionBusy !== false || !Array.isArray(delivery.scopedDeliveries)
    || delivery.scopedDeliveriesTruncated === true) reject();
  const id = role.turnId;
  if (delivery.currentDeliveryId === id || delivery.completedDelivery?.turnId === id
    || delivery.lastDeliveryDiscard?.deliveryId === id
    || delivery.lastAcknowledgedDelivery?.deliveryId === id
    || delivery.acknowledgedDeliveries?.some(item => item.deliveryId === id)
    || delivery.scopedDeliveries.some(owner => owner.deliveryId === id || owner.currentDeliveryId === id)
    || role.binding?.lastObservedUserMessageId || role.binding?.lastObservedAssistantMessageId) reject();
}

function parkedOwners(delivery, role, target, ownerSession) {
  assertNoTurnDeliveryEvidence(delivery, role);
  if (delivery.currentDeliveryId !== null || delivery.scopedDeliveriesTruncated !== false
    || delivery.completedDelivery || delivery.hasCompletedDelivery === true) reject();
  const ids = new Set(), tabs = new Set(), sessions = new Set();
  const entries = delivery.scopedDeliveries.map(slot => {
    if (!slot.deliveryId || !slot.runId || !slot.sessionId || !slot.documentId || slot.frameId !== 0
      || !Number.isSafeInteger(slot.tabId) || slot.tabId < 0 || slot.tabId === target.tabId
      || slot.documentId === target.documentId || slot.sessionId === ownerSession
      || slot.sessionId === role.sessionId || slot.runId === role.runId
      || ids.has(slot.deliveryId) || tabs.has(slot.tabId) || sessions.has(slot.sessionId)) reject();
    ids.add(slot.deliveryId);
    tabs.add(slot.tabId);
    sessions.add(slot.sessionId);
    return JSON.stringify([slot.deliveryId,slot.runId,slot.sessionId,slot.tabId,slot.documentId,slot.conversationUrl]);
  });
  return JSON.stringify(entries.sort());
}

export async function rebindEmptyQuery({web, role, name, target, windowId, rootUrl, inspect, verifyEmpty, explicit}) {
  const binding = createWebSessionBinding({sessionId:role.sessionId,runId:role.runId,bindingStatus:"NEEDS_REBIND",
    tabId:null,windowId,conversationId:null,conversationUrl:null,title:null,
    lastObservedUserMessageId:null,lastObservedAssistantMessageId:null});
  let originalOwner;
  const check = async after => {
    const snapshot = await inspect(target);
    const owners = snapshot?.preparationTabs?.filter(item => item.tabId === target.tabId);
    const owner = owners?.[0];
    const tab = snapshot?.tabs?.find(item => item.tabId === target.tabId);
    const staged = explicit && !after && /^web_plain_[a-f0-9-]{36}_(CRITIC|JUDGE)$/u.test(owner?.sessionId)
      && owner.sessionId.endsWith("_" + name);
    if (owners?.length !== 1 || owner.acknowledged !== false || (!staged && owner.sessionId !== role.sessionId)
      || (!after && originalOwner && owner.sessionId !== originalOwner)
      || owner.windowId !== windowId || owner.documentId !== target.documentId || tab?.documentId !== target.documentId
      || (explicit && (tab.windowId !== windowId || owner.reason !== "ACK_UNVERIFIED"
        || tab.pageStatus !== "READY" || tab.composerPresent !== true || tab.transport?.status !== "RESPONDED"))
      || tab.url !== rootUrl || tab.frameId !== 0 || tab.composerEmpty !== true
      || tab.attachmentsPresent !== false || tab.busy !== false || tab.generating !== false) reject();
    originalOwner ??= owner.sessionId;
    return parkedOwners(await web.inspectDelivery(),role,target,originalOwner);
  };
  const before = await check(false);
  if (await verifyEmpty?.(target) !== true) {
    throw Object.assign(new Error("Empty document could not be verified."), {code:"WEB_DOCUMENT_CHANGED"});
  }
  if (await check(false) !== before) reject();
  const bound = await web.rebind({binding,tabId:target.tabId,focus:false});
  if (bound?.tabId !== target.tabId || bound.documentId !== target.documentId || bound.frameId !== 0
    || bound.conversationUrl !== rootUrl || bound.runId !== role.runId || bound.sessionId !== role.sessionId
    || bound.windowId !== windowId || bound.bindingStatus !== "ROOT_READY" || await check(true) !== before) reject();
  return bound;
}
