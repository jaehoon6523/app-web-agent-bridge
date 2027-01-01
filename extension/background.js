import { createPromotionRecheckHandler } from "./runtime/promotion-recheck.js";
import { buildId } from "./build-id.js";
import "./runtime/learned-composer.js";
import "./runtime/response-text.js";
import { handlePrepare as prepareSession } from "./runtime/session-preparation.js";
import { canonicalChatGptUrl, conversationIdFromUrl } from "./runtime/conversation.js";
import { openInspectedChatGptTab } from "./runtime/tab-diagnostics.js";
import { createBoundSessionActions } from "./bound-session.js";
import { createControllerConnection } from "./controller-connection.js";
import { createExtensionAgentDiagnostics } from "./runtime/agent-diagnostics.js";
import { captureAssistantResponseCopy, captureExactMessageAttachment, replyToMessageDomInspection } from "./runtime/message-dom-inspection.js";
import { createDecisionEvidenceRelay, createEvidenceOutbox } from "./runtime/decision-evidence.js";
import { discardExactDelivery } from "./runtime/delivery-discard.js";
import { abandonInvalidDelivery } from "./runtime/invalid-delivery-abandonment.js";
import { readDeliveryPage } from "./runtime/delivery-page.js";
import { createCoalescedTask } from "./runtime/coalesced-task.js";
import { projectPopupConnectionState } from "./runtime/popup-state.js";
import { createDeliveryReview, createServerDeliveryInspector, focusDeliveryConversation, inspectDeliveryCandidate, reconcileUnsentPlainDeliveries } from "./runtime/delivery-review.js";
import { inspectBoundDocument, createSuccessTrace, diagnosticError, diagnosticMetadata, errorPayload } from "./runtime/document-binding.js";
import { recoverBootstrapAfterNavigation, inspectSubmittedRoot, closedBootstrapRootTabs, refreshCompletedDelivery,
  recoverSubmittedQueryResponse } from "./runtime/bootstrap-recovery.js";
import { computeChallengeHmac } from "./runtime/hmac.js";
import { createControlledPrompt } from "./runtime/markers.js";
import { bindCurrentUserTarget, createStoredTarget, installCurrentTargetTracking, isPendingRootPromotion, pendingDeliveryTargetConflict, resolveCurrentUserTarget, resolvePreparedSessionTarget } from "./runtime/current-target.js";
import { createExtensionStateStore, ensureExtensionIdentity } from "./runtime/storage.js";
import { assertRelaySafeCompletion, assertTurnSessionBinding, assertTurnStateBinding, assertTurnTabBinding, captureTurnBinding, createActiveTurnGate } from "./runtime/turn-guard.js";
import { conversationTabCandidates, createConversationBootstrapTab, openSavedConversationTab } from "./runtime/conversation-bootstrap.js";
import { assertOwnedReviewDraft, bindOwnedPlainRoot, closeConfirmedUnownedPreparationTab, closeFinishedPreparationTab,
  cleanupEligiblePreparationTabs, forgetPreparationTab, handoffOwnedPreparationTab, inspectOwnedPreparationTabs,
  recordOwnedTabAcknowledgement, rememberPreparationTab } from "./runtime/preparation-tab-ownership.js";
import { createBrowserRuntime } from "./runtime/browser-runtime.js";
import { handleDeliveryAcknowledgement as acknowledgeDeliveryMessage } from "./runtime/delivery-ack.js";
import { createReconnectController } from "./runtime/reconnect.js";
import { detachedQueryProof, liveQueryProof, parkedReloadDigest, pendingReloadDigest } from "./runtime/reload-preservation.js";
import { selectParkedDelivery } from "./runtime/parked-delivery-selection.js";
import { validControllerChallenge } from "./runtime/auth-challenge.js";
import { matchExactWebConversationTabs, resolveStoredWebTargetProvider, resolveWebTargetProvider } from "./runtime/provider-target.js";
import { inspectChatGptTabs, replyToConnectedTabFocus, replyToSelectorDiagnostics } from "./runtime/tab-diagnostics.js";
const PROTOCOL_VERSION = 2;
const CHATGPT_URL_PATTERNS = Object.freeze(["https://chatgpt.com/*"]);
const store = createExtensionStateStore(chrome.storage.local);
let socket = null;
let authenticated = false;
let pendingChallengeId = null;
let handledChallengeIds = new Set();
const turnGate = createActiveTurnGate();
const bootId = crypto.randomUUID();
let reloadReservation = null;
const browserRuntime = createBrowserRuntime(chrome);
let lastError = null;
let controllerSwitching = false;
let controllerMessagesInFlight = 0;
let controllerConfigRevision = 0;
const agentDiagnostics = createExtensionAgentDiagnostics({chromeApi:chrome,store,inspect:() => inspectChatGptTabs(chrome.tabs,{limit:8}),getConnection:() => ({authenticated,connected:socket?.readyState === 1}),send});
function bridgeLog(event, details = {}) { try {agentDiagnostics.recordTransition(event,details);} catch { /* Diagnostic failures cannot change dispatch. */ }console.info(`[bridge:trace:${event}]`, { at: new Date().toISOString(), ...diagnosticMetadata(details) }); }
class ExtensionOperationError extends Error {
  constructor(code, message, details = null) {
    super(message);
    this.name = "ExtensionOperationError"; this.code = code;
    this.details = details;
  }
}
function sleep(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }
async function connectionState() {
  return projectPopupConnectionState({ store, chromeApi: chrome, turnGate, socket, authenticated, lastError });
}
function broadcastPopupState() {
  void publishState().catch(() => {});
}
const publishState = createCoalescedTask(async () => chrome.runtime.sendMessage({ type: "bridge.state", payload: await connectionState() }));
function send(message, { allowUnauthenticated = false } = {}) {
  try {agentDiagnostics.recordMessage(message);} catch { /* Keep diagnostic recording observational. */ }
  if (controllerSwitching) return false;
  if (socket?.readyState !== WebSocket.OPEN) return false;
  if (!allowUnauthenticated && !authenticated) return false;
  socket.send(JSON.stringify({ ...message, protocolVersion: PROTOCOL_VERSION }));
  return true;
}

let deliveryEvidenceRevision = 0;
let lastDeliveryEvidence = null;
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local" || !authenticated
    || !["currentDeliveryId", "completedDelivery", "lastAcknowledgedDelivery", "acknowledgedDeliveries", "lastBoundSessionId",
      "lastBoundRunId", "conversationUrl", "tabId", "documentId"].some(key => key in changes)) return;
  const revision = ++deliveryEvidenceRevision;
  const connection = socket;
  void store.read().then(state => {
    if (revision !== deliveryEvidenceRevision || socket !== connection || !authenticated) return;
    const { currentDeliveryId, completedDelivery, lastAcknowledgedDelivery, acknowledgedDeliveries, conversationUrl, tabId, documentId,
      lastBoundSessionId:sessionId, lastBoundRunId:runId } = state;
    const acknowledged = [...(acknowledgedDeliveries ?? [])].reverse().find(item => item.sessionId === sessionId
      && item.runId === runId && item.conversationUrl === conversationUrl) ?? lastAcknowledgedDelivery;
    const deliveryId = currentDeliveryId ?? acknowledged?.deliveryId;
    const completion = currentDeliveryId && completedDelivery?.turnId === deliveryId ? completedDelivery : null;
    const receipt = !currentDeliveryId && acknowledged?.sessionId === sessionId
      && acknowledged.runId === runId && acknowledged.conversationUrl === conversationUrl;
    const fingerprint = runId?.startsWith("prep_") && (completion || receipt)
      ? JSON.stringify([deliveryId, runId, sessionId, conversationUrl, tabId, documentId,
        completion?.binding?.runId, completion?.binding?.sessionId, completion?.binding?.conversationUrl,
        completion?.rawText, receipt]) : null;
    if (fingerprint === lastDeliveryEvidence) return;
    lastDeliveryEvidence = fingerprint;
    if (fingerprint && sessionId && deliveryId) {
      send({ type:"extension.delivery.evidence-changed", payload:{ deliveryId, runId, sessionId, revision } });
    }
  }).catch(error => console.warn("[bridge:delivery:evidence-change]", error.name));
});
const decisionEvidence = createDecisionEvidenceRelay({ store, send, getConnection:() => socket,
  isAuthenticated:() => authenticated,
  outbox:typeof indexedDB === "undefined" ? null : createEvidenceOutbox(indexedDB),
}), serverDeliveryInspector = createServerDeliveryInspector({ send });
const handlePromotionRecheck = createPromotionRecheckHandler({ store, turnGate, chrome, decisionEvidence,
  deliveryDetails, readDeliveryPage, send, ExtensionOperationError, errorPayload });
function replayDecisionEvidence() {
  return decisionEvidence.replayPending().catch(error => {
    bridgeLog("evidence:replay-deferred", { code:error.code ?? error.name });
  });
}
const deliveryReview = createDeliveryReview({ store, turnGate, tabs: chrome.tabs,
  inspectServer: expected => serverDeliveryInspector.inspect(expected), onChange: broadcastPopupState });
const reconnectAlarm = "bridge-reconnect";
const reconnect = createReconnectController({ connect: options => connect(options), connected: () => Boolean(socket),
  wake: {
    schedule: () => void chrome.alarms.create(reconnectAlarm, { delayInMinutes:1 }),
    cancel: () => void chrome.alarms.clear(reconnectAlarm),
  },
  onError: reportConnectionError,
});
function reportConnectionError(error) {
  lastError = error.message; broadcastPopupState();
}
const queryCopies = new Map();
const { connect, registerMessages } = createControllerConnection({
  onQueryCopy:(id,copy) => queryCopies.set(id,copy),
  store, turnGate, reconnect, agentDiagnostics, broadcastPopupState, handleControllerMessage,
  decisionEvidence, send, connectionState, deliveryReview, ExtensionOperationError,
  openController: message => deliveryReview.openController(message.payload ?? null),
  connection: {
    get socket() { return socket; }, set socket(value) { socket = value; },
    get authenticated() { return authenticated; }, set authenticated(value) { authenticated = value; },
    get pendingChallengeId() { return pendingChallengeId; }, set pendingChallengeId(value) { pendingChallengeId = value; },
    get handledChallengeIds() { return handledChallengeIds; }, set handledChallengeIds(value) { handledChallengeIds = value; },
    get reloadReservation() { return reloadReservation; }, set reloadReservation(value) { reloadReservation = value; },
    get lastError() { return lastError; }, set lastError(value) { lastError = value; },
    get controllerSwitching() { return controllerSwitching; }, set controllerSwitching(value) { controllerSwitching = value; },
    get controllerMessagesInFlight() { return controllerMessagesInFlight; }, set controllerMessagesInFlight(value) { controllerMessagesInFlight = value; },
    get controllerConfigRevision() { return controllerConfigRevision; }, set controllerConfigRevision(value) { controllerConfigRevision = value; },
    get lastDeliveryEvidence() { return lastDeliveryEvidence; }, set lastDeliveryEvidence(value) { lastDeliveryEvidence = value; },
  },
});
async function answerAuthenticationChallenge(message) {
  if (!validControllerChallenge(message, PROTOCOL_VERSION, handledChallengeIds)) return;
  handledChallengeIds.add(message.challengeId);
  pendingChallengeId = message.challengeId;
  const state = await store.read();
  const extensionIdentity = await ensureExtensionIdentity(store);
  const hmacSha256 = await computeChallengeHmac(message.nonce, state.sharedSecret);
  send({ type: "extension.auth.response", challengeId: message.challengeId, extensionIdentity, hmacSha256 }, { allowUnauthenticated: true });
}
async function handleControllerMessage(raw) {
  let message;
  try {
    message = JSON.parse(String(raw));
  } catch {
    return;
  }
  if (!message || typeof message !== "object" || message.protocolVersion !== PROTOCOL_VERSION) return;
  if (!authenticated) {
    if (message.type === "controller.auth.challenge") {
      await answerAuthenticationChallenge(message);
      return;
    }
    if (
      message.type === "controller.auth.accepted"
      && pendingChallengeId
      && message.challengeId === pendingChallengeId
    ) {
      authenticated = true;
      reconnect.accepted();void agentDiagnostics.publish().catch(() => {});
      pendingChallengeId = null;
      lastError = null;
      const state = await store.read();
      send({
        type: "extension.hello",
        payload: {
          version: chrome.runtime.getManifest().version,
          buildId,
          bootId,
          reloadProtocol: 1,
          parkedReloadProtocol: 1,
          pendingReloadProtocol: 2, liveQueryReloadProtocol:1,
          detachedQueryProtocol:1, detachedQuery:await detachedQueryProof(state).catch(()=>null),
          pendingReloadSha256: await pendingReloadDigest(state).catch(() => null),
          parkedReloadSha256: await parkedReloadDigest(state).catch(() => null),
          extensionIdentity: state.extensionIdentity,
          session: await getSessionInfo().catch(() => null),
          currentDeliveryId: state.currentDeliveryId,
          busy: turnGate.active,
        },
      });
      broadcastPopupState();
      void deliveryReview.refreshDiscarded().catch(error => bridgeLog("delivery:refresh-deferred", { code:error.code ?? "REFRESH_UNAVAILABLE" }));
      void reconcileUnsentPlainOwnership();
      void replayDecisionEvidence();
      return;
    }
    if (message.type === "controller.auth.rejected") {
      agentDiagnostics.failure({code:message.code ?? "AUTHENTICATION_FAILED"},"AUTH");lastError = `Controller rejected extension authentication (${message.code || "AUTHENTICATION_FAILED"}).`;
      socket?.close(4403, "Authentication rejected");
    }
    // All other controller commands are ignored until authentication completes.
    return;
  }
  if (decisionEvidence.accept(message) || agentDiagnostics.accept(message) || serverDeliveryInspector.accept(message)) return;
  switch (message.type) {
    case "controller.delivery.select-scope":
      await selectParkedDelivery({ chrome, waitForContentScript, store, turnGate, message, send, broadcastPopupState });
      break;
    case "controller.extension.reload": {
      const reply = (status, evidence = {}) => send({type:"extension.reload.result", requestId:message.requestId, payload:{status,...evidence}});
      if (message.payload?.phase === "VERIFY_QUERY") {
        let held;
        try {
          held = turnGate.reserve(message.requestId);
          const state = await store.read();
          const proof = await liveQueryProof(state,chrome,{restore:waitForContentScript,
            chromeDocumentId:message.payload.chromeDocumentId});
          const digest = await pendingReloadDigest(await store.read());
          if (proof && digest && digest === await pendingReloadDigest(state) && authenticated) {
            reply("QUERY_VERIFIED",{proof,parkedSha256:digest,bootId});
          } else reply("FAILED");
        } catch { reply("FAILED"); }
        finally { if (held) turnGate.release(held); }
        return;
      }
      if (message.payload?.phase) {
        if (reloadReservation?.requestId !== message.requestId) return;
        if (message.payload.phase === "COMMIT") {
          const reservation = reloadReservation;
          try {
            const digest = reservation.detached ? async state=>(await detachedQueryProof(state))?.digest
              : reservation.pending ? pendingReloadDigest : parkedReloadDigest;
            const proof = reservation.proof && await liveQueryProof(await store.read(),chrome,
              {chromeDocumentId:reservation.proof.chromeDocumentId});
            if (reservation.parkedSha256 && (JSON.stringify(proof) !== JSON.stringify(reservation.proof)
              || await digest(await store.read(), reservation.proof ? null : chrome.tabs) !== reservation.parkedSha256
              || reloadReservation !== reservation || !authenticated)) {
              reply("BUSY", { reason:"PARKED_DELIVERIES_CHANGED" });
            } else { chrome.runtime.reload(); return; }
          } catch { reply("FAILED"); }
          if (reloadReservation !== reservation) return;
        }
        turnGate.release(reloadReservation.held);
        reloadReservation = null;
        return;
      }
      let held;
      try {
        held = turnGate.reserve(message.requestId);
        const state = await store.read();
        const preserveParked = message.payload?.preserveParked === true;
        const pending = preserveParked && message.payload?.pendingReloadProtocol === 2;
        let parkedSha256 = pending ? await pendingReloadDigest(state,chrome.tabs)
          : preserveParked ? await parkedReloadDigest(state) : null;
        let proof;
        if (pending && !parkedSha256 && message.payload.liveQueryReloadProtocol === 1) {
          proof = await liveQueryProof(state,chrome).catch(()=>null);
          if (proof) parkedSha256 = await pendingReloadDigest(state);
        }
        const detached = pending && !parkedSha256 && message.payload.detachedQueryProtocol===1
          ? await detachedQueryProof(state) : null;
        if (detached) parkedSha256=detached.digest;
        if ((!pending && state.currentDeliveryId) || (preserveParked ? !parkedSha256
          : Object.values(state.deliveryScopes).some(scope => scope.currentDeliveryId))) {
          reply("BUSY", preserveParked ? { reason:"PARKED_DELIVERIES_UNVERIFIED" } : {});
          return;
        }
        if (reply("READY", pending ? {parkedSha256,...(detached ? {detached} : {}),...(proof ? {proof} : {}),pendingReloadProtocol:2,currentDeliveryId:state.currentDeliveryId}
          : parkedSha256 ? {parkedSha256} : {})) {
          reloadReservation = {requestId:message.requestId, held, parkedSha256, pending, proof, detached};
        }
      } catch {
        reply(held ? "FAILED" : "BUSY");
      } finally {
        if (held && reloadReservation?.held !== held) turnGate.release(held);
      }
      return;
    }
    case "controller.message-dom.inspect":
      return replyToMessageDomInspection(chrome, send, message);
    case "controller.composer.clear-verified":
    case "controller.composer.clear": {
      let held;
      let payload;
      try {
        held = turnGate.reserve(message.requestId);
        const verified = message.type === "controller.composer.clear-verified";
        const { tabId, documentId, expiresAt, expectedDraft } = message.payload ?? {};
        const reviewOwner = verified ? message.payload?.reviewOwner : null;
        const state = await store.read();
        const url = verified && reviewOwner ? "https://chatgpt.com/" : canonicalChatGptUrl(state.conversationUrl);
        const conflicts = Object.values(state.deliveryScopes ?? {}).some(slot => slot.currentDeliveryId && slot.tabId === tabId);
        if (verified && (url !== "https://chatgpt.com/" || !/^[a-f0-9]{64}$/u.test(expectedDraft?.sha256 ?? "")
          || !Number.isSafeInteger(expectedDraft?.utf8Bytes) || expectedDraft.utf8Bytes <= 0
          || Object.values(state.deliveryScopes).some(slot => slot.currentDeliveryId && !Number.isSafeInteger(slot.tabId)))) {
          throw new ExtensionOperationError("COMPOSER_CLEAR_UNSAFE", "The draft or another delivery's ownership is unverified.");
        }
        if (!url || !Number.isSafeInteger(tabId) || typeof documentId !== "string"
          || !Number.isFinite(expiresAt) || Date.now() >= expiresAt
          || (!reviewOwner && (state.tabId !== tabId || conflicts)) || state.currentDeliveryId) {
          throw new ExtensionOperationError("COMPOSER_OWNER_MISMATCH", "The requested tab is not an idle bound tab.");
        }
        const tab = await chrome.tabs.get(tabId);
        const confirmReviewOwner = current => assertOwnedReviewDraft(chrome, {
          tabId, documentId, windowId:tab.windowId, sessionId:reviewOwner.sessionId,
        }, current);
        if (verified && reviewOwner) {
          if (reviewOwner.windowId !== tab.windowId) throw new ExtensionOperationError("WINDOW_ID_MISMATCH", "The review window changed.");
          await confirmReviewOwner(state);
        }
        if (tab.incognito || tab.pendingUrl || (verified ? tab.url !== url : canonicalChatGptUrl(tab.url) !== url)) {
          throw new ExtensionOperationError("TAB_CHANGED", "The bound tab changed.");
        }
        // The provider reports attachment presence only on diagnostic pings.
        const page = await readDeliveryPage(chrome.tabs, tabId, verified);
        if (page?.documentId !== documentId || page?.frameId !== 0 || page?.busy !== false || page?.generating !== false
          || (verified && page.attachmentsPresent !== false) || page.url !== url) {
          throw new ExtensionOperationError("WEB_DOCUMENT_CHANGED", "The exact idle document could not be verified.");
        }
        if (verified) {
          const window = await chrome.windows.get(tab.windowId);
          if (window.state === "minimized") await chrome.windows.update(tab.windowId, {state:"normal"});
          await openInspectedChatGptTab(chrome.tabs, {tabId, url, documentId, expiresAt}, chrome.windows);
          const focusDeadline = Math.min(expiresAt, Date.now() + 2000);
          while (true) {
            const activePage = await readDeliveryPage(chrome.tabs, tabId, true);
            if (activePage?.documentId !== documentId || activePage.frameId !== 0) {
              throw new ExtensionOperationError("WEB_DOCUMENT_CHANGED", "The exact draft document changed while focusing.");
            }
            if (activePage.url !== url || activePage.attachmentsPresent !== false
              || activePage.busy !== false || activePage.generating !== false) {
              throw new ExtensionOperationError("COMPOSER_CLEAR_UNSAFE", "The focused composer is not confirmed idle and attachment-free.");
            }
            if (activePage.pageState?.visibilityState === "visible" && activePage.pageState.hasFocus === true) break;
            if (Date.now() >= focusDeadline) {
              throw new ExtensionOperationError(activePage.pageState?.visibilityState === "hidden"
                ? "COMPOSER_DOCUMENT_HIDDEN" : "DOCUMENT_NOT_FOCUSED", "The draft document was not visible and focused.");
            }
            await sleep(100);
          }
          const latest = await store.read();
          if (reviewOwner) {
            const currentTab = await chrome.tabs.get(tabId);
            if (currentTab.windowId !== tab.windowId || currentTab.pendingUrl || currentTab.url !== url) {
              throw new ExtensionOperationError("TAB_CHANGED", "The review tab changed before editing.");
            }
            await confirmReviewOwner(latest);
          }
          else if (latest.tabId !== tabId || latest.windowId !== tab.windowId || latest.documentId !== documentId
            || latest.lastBoundSessionId !== state.lastBoundSessionId || latest.lastBoundRunId !== state.lastBoundRunId
            || latest.currentDeliveryId
            || Object.values(latest.deliveryScopes).some(slot => slot.currentDeliveryId
              && (slot.tabId === tabId || !Number.isSafeInteger(slot.tabId)))) {
            throw new ExtensionOperationError("COMPOSER_OWNER_MISMATCH", "The bound draft changed before editing.");
          }
        } else await focusTab(tab);
        const result = await chrome.tabs.sendMessage(tabId,{ type:verified ? "agent.clearVerifiedComposerDraft" : "agent.clearComposerDraft", payload:{
          expectedDocumentId:documentId, expectedFrameId:0, expectedConversationUrl:url,
          expectedConversationId:conversationIdFromUrl(url),
          expiresAt,
          ...(verified ? { expectedDraft } : {}),
        } }, { frameId:0 });
        payload = result?.ok && result.empty === true && result.documentId === documentId
          ? { tabId, documentId, empty:true } : { code:result?.code ?? "COMPOSER_CLEAR_UNCONFIRMED" };
      } catch (error) {
        payload = { code:error.code ?? "COMPOSER_CLEAR_UNCONFIRMED" };
      } finally { if (held) turnGate.release(held); }
      send({ type:"extension.composer.cleared", requestId:message.requestId, payload });
      break;
    }
    case "controller.diagnostics.inspect": {
      let held;
      const receiverTabId = message.payload?.receiverTabId;
      const restore = message.payload?.restoreBoundReceiver === true || receiverTabId !== undefined;
      const requestingSocket = socket;
      try {
        if (restore) held = turnGate.reserve(message.requestId);
        const diagnosticState = await store.read();
        const ownedPreparationTabs = message.payload?.composerTarget ? []
          : await inspectOwnedPreparationTabs(chrome, diagnosticState);
        await replyToSelectorDiagnostics(chrome.tabs, send, message.requestId, chrome.runtime.getManifest().version,
          diagnosticState, restore ? waitForContentScript : null, message.payload?.composerTarget ?? null,
          receiverTabId === undefined ? null : { tabId:receiverTabId, readState:async () => {
            const state = await store.read();
            return authenticated && socket === requestingSocket ? state : null;
          } }, message.payload?.inspectTabId ?? null, message.payload?.reviewRoots === true, ownedPreparationTabs);
      } catch (error) {
        send({ type:"extension.diagnostics.inspected", requestId:message.requestId,
          payload:{ errorCode:error?.code ?? "WEB_SESSION_BUSY" } });
      } finally { if (held) turnGate.release(held); }
      break;
    }
    case "controller.tabs.cleanup-eligible": {
      let held;
      try {
        held = turnGate.reserve(message.requestId);
        const result = await cleanupEligiblePreparationTabs(chrome, store, message.payload?.targets);
        send({ type:"extension.tabs.cleanup-result", requestId:message.requestId, payload:result });
      } catch (error) {
        send({ type:"extension.tabs.cleanup-result", requestId:message.requestId,
          payload:{ status:"FAILED", code:error?.code ?? "TAB_CLEANUP_FAILED" } });
      } finally { if (held) turnGate.release(held); }
      break;
    }
    case "controller.tabs.close-unowned-confirmed": {
      let held;
      try {
        held = turnGate.reserve(message.requestId);
        const result = await closeConfirmedUnownedPreparationTab(chrome, store, message.payload ?? {});
        send({ type:"extension.tabs.close-result", requestId:message.requestId, payload:result });
      } catch (error) {
        send({ type:"extension.tabs.close-result", requestId:message.requestId,
          payload:{ status:"FAILED", reason:error?.code ?? "TAB_CLOSE_FAILED" } });
      } finally { if (held) turnGate.release(held); }
      break;
    }
    case "web.session.prepare":
      await handlePrepare(message, false);
      break;
    case "web.session.rebind":
      await handlePrepare(message, true);
      break;
    case "web.session.close-preparation": {
      let held;
      try {
        held = turnGate.reserve(message.requestId);
        const result = await closeFinishedPreparationTab(chrome, store, message.payload ?? {});
        send({ type:"web.session.preparation-closed", requestId:message.requestId, payload:result });
      } catch (error) {
        send({ type:"web.session.error", requestId:message.requestId, payload:errorPayload(error) });
      } finally {
        if (held) turnGate.release(held);
      }
      break;
    }
    case "web.prompt":
    case "web.prompt.plain":
      await handlePrompt(message);
      break;
    case "web.cancel":
      await cancelPrompt(message.requestId);
      break;
    case "web.delivery.ack":
      await handleDeliveryAcknowledgement(message);
      break;
    case "web.delivery.promote-recheck":
      await handlePromotionRecheck(message, false);
      break;
    case "web.delivery.promote-record-completed":
      await handlePromotionRecheck(message, true);
      break;
    case "web.delivery.abandon-invalid":
      await abandonInvalidDelivery({store, turnGate, tabs:chrome.tabs, message, send, onChange:broadcastPopupState});
      break;
    case "web.delivery.discard":
      await handleDeliveryDiscard(message);
      break;
    case "web.delivery.recover":
      await handleDeliveryRecovery(message);
      break;
    case "web.delivery.inspect":
    case "web.delivery.inspect-pinned-root":
      if (message.type === "web.delivery.inspect-pinned-root" && !message.payload?.recoverSubmitted?.documentId) break;
      if (message.payload?.recoverSubmitted) {
        await inspectSubmittedRoot(message, { tabs:chrome.tabs, store, turnGate, send, errorPayload, deliveryDetails });
        break;
      } else if (message.payload?.recoverQuery) {
        await recoverSubmittedQueryResponse(message, { chrome, store, turnGate, send, errorPayload,
          ExtensionOperationError, deliveryDetails, persistRecovered:decisionEvidence.persistRecovered });
        break;
      } else if (message.payload?.refreshCompleted) {
        await refreshCompletedDelivery(message, { chrome, store, turnGate, send, errorPayload,
          ExtensionOperationError, deliveryDetails, persistRecovered:decisionEvidence.persistRecovered });
        break;
      }
      {
        const stored = await store.read(), details = await deliveryDetails(stored);
        if (!details.pageReachable) details.conversationCandidate = await inspectDeliveryCandidate(chrome.tabs, stored);
        send({ type:"web.delivery.inspected", requestId:message.requestId, payload:details });
      }
      break;
    case "web.delivery.stop":
      await handleDeliveryStop(message);
      break;
    case "web.tab.focus": await replyToConnectedTabFocus(chrome, send, message, () => socket, () => authenticated, turnGate); break;
    case "web.delivery.focus":
      try {
        await focusDeliveryConversation({ tabs:chrome.tabs, store, expected:message.payload, focus:focusTab });
        send({ type: "web.delivery.focused", requestId: message.requestId, payload: {} });
      } catch (error) {
        send({ type: "web.session.error", requestId: message.requestId, payload: errorPayload(error) });
      }
      break;
    case "web.session.focus":
      await handleFocus(message);
      break;
    case "controller.ping":
      send({ type: "extension.heartbeat", payload: { at: Date.now(), busy: turnGate.active } });
      break;
    default:
      break;
  }
}
function handlePrepare(message, explicitRebind) {
  return prepareSession(message, explicitRebind, { turnGate, bridgeLog, store, prepareBoundSession, rebindSession,
    reconcileUnsentPlainOwnership, deliveryDetails, diagnosticError, errorPayload, send, broadcastPopupState,
    connection:{ get lastError() { return lastError; }, set lastError(value) { lastError = value; } } });
}
async function reconcileUnsentPlainOwnership() {
  try {
    const released = await reconcileUnsentPlainDeliveries({
      store, inspectServer: owner => serverDeliveryInspector.inspect(owner),
      onDecision:decision => send({ type:"extension.delivery.reconcile-decision", payload:decision }),
    });
    if (released.length) {
      for (const deliveryId of released) bridgeLog("delivery:unsent-reconciled", { deliveryId });
      broadcastPopupState();
    }
  } catch (error) { bridgeLog("delivery:unsent-reconcile-deferred", { code:error.code ?? null }); }
}
async function handleDeliveryAcknowledgement(message) {
  turnGate.assertIdle("Delivery acknowledgement");
  return acknowledgeDeliveryMessage({ store, turnGate, message, send, broadcastPopupState,
    ownsPreparationTab: state => recordOwnedTabAcknowledgement(chrome, state) });
}
async function handleDeliveryDiscard(message) {
  return discardExactDelivery({ store, turnGate, tabs: chrome.tabs, message, send, onChange: broadcastPopupState });
}
async function deliveryDetails(state, probeTabId = state.tabId) {
  const page = await readDeliveryPage(chrome.tabs, probeTabId);
  return {
    currentDeliveryId: state.currentDeliveryId,
    sessionId: state.lastBoundSessionId, runId: state.lastBoundRunId,
    conversationUrl: state.conversationUrl, conversationId: state.conversationId, tabId: state.tabId,
    bindingStatus: state.bindingStatus, extensionBusy: turnGate.active, terminalDiscardProtocol: 1, invalidAbandonmentProtocol:1,
    parkedResponseRecoveryProtocol:1, detachedReviewProtocol:1,
    documentId: state.documentId, frameId: state.frameId,
    lastAcknowledgedDelivery: state.lastAcknowledgedDelivery,
    acknowledgedDeliveries: state.acknowledgedDeliveries,
    lastDeliveryDiscard: state.lastDeliveryDiscard,
    scopedDeliveries: Object.entries(state.deliveryScopes ?? {}).map(([sessionId, slot]) => ({
      sessionId, deliveryId:slot.currentDeliveryId, runId:slot.lastBoundRunId, tabId:slot.tabId,
      documentId:slot.documentId, frameId:slot.frameId, conversationUrl:slot.conversationUrl,
    })),
    scopedDeliveriesTruncated: false,
    hasCompletedDelivery: state.completedDelivery !== null,
    pageReachable: page?.ok === true, pageStatus: page?.pageStatus ?? null,
    pageBusy: typeof page?.busy === "boolean" ? page.busy : null,
    generating: typeof page?.generating === "boolean" ? page.generating : null,
    observedConversationUrl: page?.url ?? null, observedDocumentId: page?.documentId ?? null, observedFrameId: page?.frameId ?? null,
    title: page?.title ?? null, activeRequestId: page?.activeRequestId ?? null,
    lastObservedUserMessageId: state.lastObservedUserMessageId,
    lastObservedAssistantMessageId: state.lastObservedAssistantMessageId,
    completedDelivery: state.completedDelivery?.turnId === state.currentDeliveryId ? state.completedDelivery : null,
  };
}
async function handleDeliveryStop(message) {
  try {
    const state = await store.read(), expected = message.payload || {};
    if (!state.currentDeliveryId || expected.currentDeliveryId !== state.currentDeliveryId
      || expected.runId !== state.lastBoundRunId || expected.sessionId !== state.lastBoundSessionId
      || expected.conversationUrl !== state.conversationUrl) {
      throw new ExtensionOperationError("DELIVERY_RECOVERY_MISMATCH", "종료 대상 전송이 변경됐습니다. 상태를 다시 확인하세요.");
    }
    let details = await deliveryDetails(state);
    if (details.activeRequestId !== state.currentDeliveryId || details.observedConversationUrl !== state.conversationUrl) {
      throw new ExtensionOperationError("DELIVERY_STOP_UNAVAILABLE", "해당 전송의 생성 작업을 식별할 수 없습니다. 대화 탭에서 생성 상태를 확인하세요.", details);
    }
    const stopped = await chrome.tabs.sendMessage(state.tabId, { type: "agent.cancel", requestId: state.currentDeliveryId });
    if (!stopped?.ok || !stopped.cancelled) throw new ExtensionOperationError("INTERRUPT_NOT_CONFIRMED", "생성 종료 요청이 확인되지 않았습니다.", details);
    const deadline = Date.now() + 5000;
    do {
      details = await deliveryDetails(await store.read());
      if (details.currentDeliveryId !== state.currentDeliveryId || details.sessionId !== state.lastBoundSessionId) {
        throw new ExtensionOperationError("DELIVERY_RECOVERY_MISMATCH", "종료 확인 중 전송 대상이 변경됐습니다.", details);
      }
      if (details.pageReachable && details.pageBusy === false && details.generating === false && !details.extensionBusy
        && details.observedConversationUrl === state.conversationUrl) {
        send({ type: "web.delivery.stopped", requestId: message.requestId, payload: details }); return;
      }
      await sleep(150);
    } while (Date.now() < deadline);
    throw new ExtensionOperationError("INTERRUPT_NOT_CONFIRMED", "종료를 요청했지만 생성 종료는 아직 확인되지 않았습니다. 상태를 다시 확인하세요.", details);
  } catch (error) {
    send({ type: "web.session.error", requestId: message.requestId, payload: errorPayload(error) });
  }
}
async function handleDeliveryRecovery(message) {
  let reservation;
  try {
    reservation = turnGate.reserve(message.requestId);
    const state = await store.read();
    const expected = message.payload || {};
    if (expected.savedResponse) {
      const selected = await store.selectDeliveryScope({ sessionId:expected.sessionId, deliveryId:expected.currentDeliveryId,
        savedResponse:{ ...expected.savedResponse, runId:expected.runId, conversationUrl:expected.conversationUrl } });
      send({ type:"web.delivery.recovered", requestId:message.requestId, payload:{
        currentDeliveryId:selected.currentDeliveryId, sessionId:selected.lastBoundSessionId, runId:selected.lastBoundRunId,
        conversationUrl:selected.conversationUrl } });
      return;
    }
    if (!state.currentDeliveryId || expected.currentDeliveryId !== state.currentDeliveryId
      || expected.runId !== state.lastBoundRunId || expected.sessionId !== state.lastBoundSessionId
      || expected.conversationUrl !== state.conversationUrl) {
      throw new ExtensionOperationError("DELIVERY_RECOVERY_MISMATCH", "복구 대상 전송이 변경됐습니다. 준비를 다시 요청하세요.");
    }
    const provider = resolveStoredWebTargetProvider(state);
    if (!provider) throw new ExtensionOperationError("WEB_PROVIDER_UNAVAILABLE", "복구 대상 Web provider를 확인할 수 없습니다.");
    const recoveryTabs = await chrome.tabs.query({ url: provider.urlPatterns }), matched = matchExactWebConversationTabs(recoveryTabs, state);
    if (matched.status !== "BOUND") {
      throw new ExtensionOperationError("DELIVERY_RECOVERY_UNCONFIRMED", "이전 전송을 복구할 대화 탭을 확정할 수 없습니다.", {
        stage: "RECOVERY_TAB_LOOKUP", matchStatus: matched.status, currentDeliveryId: state.currentDeliveryId,
        sessionId: state.lastBoundSessionId, runId: state.lastBoundRunId, conversationUrl: state.conversationUrl,
        storedTabId: state.tabId, candidates: recoveryTabs.map(tab => ({ tabId: tab.id, url: tab.url })),
      });
    }
    const details = { ...(await deliveryDetails(state, matched.tab.id)), storedTabId:state.tabId, observedTabId:matched.tab.id };
    const current = await store.read();
    if (["currentDeliveryId", "lastBoundSessionId", "lastBoundRunId", "conversationUrl", "conversationId", "tabId", "documentId", "frameId"]
      .some(key => current[key] !== state[key])) throw new ExtensionOperationError("DELIVERY_RECOVERY_MISMATCH", "복구 확인 중 전송 대상이 변경됐습니다.");
    if (!details.pageReachable || details.pageBusy !== false || details.generating !== false
      || details.pageStatus !== "READY" || details.observedConversationUrl !== state.conversationUrl) {
      throw new ExtensionOperationError("DELIVERY_RECOVERY_UNCONFIRMED", "이전 대화의 생성 종료를 확인하지 못했습니다. 해당 대화 탭을 확인하세요.", details);
    }
    throw new ExtensionOperationError("DELIVERY_RESPONSE_REQUIRED",
      "페이지의 생성 종료만으로 전송을 정리할 수 없습니다. 저장된 응답을 검증해 ACK하거나 명시적으로 폐기하세요.", details);
  } catch (error) {
    send({ type: "web.session.error", requestId: message.requestId, payload: errorPayload(error) });
  } finally {
    if (reservation) turnGate.release(reservation);
    broadcastPopupState();
  }
}
async function handleFocus(message) {
  try {
    turnGate.assertIdle("Session focus");
    await focusBoundTab();
  } catch (error) {
    send({ type: "web.session.error", requestId: message.requestId, payload: errorPayload(error) });
  }
}
function boundSession() { return createBoundSessionActions({ store, bridgeLog, ExtensionOperationError, deliveryDetails, persistBoundTab, getSessionInfo, focusTab, waitForContentScript, chrome, readDeliveryPage, inspectBoundDocument, createConversationBootstrapTab, conversationTabCandidates, createStoredTarget, bindOwnedPlainRoot }); }
function prepareBoundSession(...args) { return boundSession().prepareBoundSession(...args); }
function rebindSession(...args) { return boundSession().rebindSession(...args); }
async function persistBoundTab(tab, requested) {
  const documentBinding = await inspectBoundDocument(chrome.tabs, tab.id, requested);
  await store.bindSession({
    ...documentBinding,
    lastBoundSessionId: requested.sessionId,
    lastBoundRunId: requested.runId, webProvider: requested.provider,
    conversationUrl: requested.conversationUrl,
    conversationId: requested.conversationId,
    tabId: tab.id,
    windowId: tab.windowId,
    bindingStatus: "BOUND",
    lastActiveWebTarget: createStoredTarget({ provider:requested.provider, tabId: tab.id, windowId: tab.windowId, ...documentBinding,
      conversationUrl: requested.conversationUrl, conversationId: requested.conversationId }),
  });
}
async function requireExactBoundTab(expectedTurn = null) {
  const state = await store.read(), provider = resolveStoredWebTargetProvider(state);
  if (expectedTurn) assertTurnStateBinding(expectedTurn, state);
  if (state.bindingStatus !== "BOUND" || state.tabId === null) {
    throw new ExtensionOperationError("NEEDS_REBIND", "No exact Web provider session is currently bound.");
  }
  if (!provider) throw new ExtensionOperationError("WEB_PROVIDER_UNAVAILABLE", "The bound Web provider is not registered.");
  let tab;
  try {
    tab = await chrome.tabs.get(state.tabId);
  } catch {
    await store.update({ bindingStatus: "NEEDS_REBIND", tabId: null, windowId: null, documentId: null, frameId: null });
    throw new ExtensionOperationError("NEEDS_REBIND", "The bound Web provider tab no longer exists.");
  }
  if (provider.canonicalize(tab.url) !== state.conversationUrl || provider.conversationIdFromUrl(tab.url) !== state.conversationId) {
    await store.update({ bindingStatus: "AMBIGUOUS" });
    throw new ExtensionOperationError(
      "MANUAL_INTERVENTION_DETECTED",
      "The bound tab changed to a different conversation.",
      { observedUrl: provider.canonicalize(tab.url), provider:provider.provider },
    );
  }
  if (expectedTurn) {
    assertTurnTabBinding(
      expectedTurn,
      tab,
      provider.canonicalize(tab.url),
      provider.conversationIdFromUrl(tab.url),
    );
  }
  if (expectedTurn) assertTurnStateBinding(expectedTurn, await store.read());
  return tab;
}
async function handlePrompt(message) {
  const plainText = message.type === "web.prompt.plain";
  let reservation, reservedState;
  let deliveryReserved = false, contentDispatchStarted = false;
  try {
    // This synchronous reservation deliberately happens before the first await.
    reservation = turnGate.reserve(message.requestId);
  } catch (error) {
    send({
      type: "web.prompt.error",
      requestId: message.requestId,
      payload: errorPayload(error),
    });
    return;
  }
  const payload = message.payload || {};
  bridgeLog("prompt:start", { deliveryId: message.requestId, controllerMessageId: payload.controllerMessageId ?? null, runId: payload.runId ?? null });
  try {
    let state = await store.read();
    if (
      typeof payload.controllerMessageId !== "string"
      || !payload.controllerMessageId.trim()
      || typeof payload.runId !== "string"
      || !payload.runId.trim()
      || payload.runId !== state.lastBoundRunId
      || (payload.sessionId !== undefined && payload.sessionId !== state.lastBoundSessionId)
      || (plainText && !payload.sessionId)
    ) {
      throw new ExtensionOperationError(
        "DELIVERY_BINDING_MISMATCH",
        "Delivery identity does not match the persisted Web session binding.",
      );
    }
    // Controller turns carry a session ID: send only to its prepared tab, even
    // when the user has focused another ChatGPT conversation in the meantime.
    const target = payload.sessionId === undefined
      ? await resolveCurrentUserTarget({ tabs: chrome.tabs, store, state,
        waitForContentScript })
      : await resolvePreparedSessionTarget({ tabs: chrome.tabs, state, waitForContentScript });
    if (state.currentDeliveryId !== null) {
      const conflict = pendingDeliveryTargetConflict(state, target, message.requestId);
      throw new ExtensionOperationError(conflict.code, conflict.message, conflict.details);
    }
    state = await bindCurrentUserTarget({ store, state, target });
    if (payload.reuseDraft !== undefined) {
      const proof = payload.reuseDraft;
      if (!plainText || payload.attachment || payload.reviewRange || !proof || proof.turnId !== payload.controllerMessageId
        || !/^query_[a-f0-9-]{36}$/u.test(payload.runId)
        || !["CRITIC","JUDGE"].some(role => payload.sessionId === "web_" + payload.runId + "_" + role)
        || state.bindingStatus !== "ROOT_READY" || state.conversationUrl !== "https://chatgpt.com/"
        || state.frameId !== 0 || state.tabId !== proof.tabId || state.documentId !== proof.documentId) {
        throw new ExtensionOperationError("DELIVERY_BINDING_MISMATCH", "Restored draft does not match this query.");
      }
      await assertOwnedReviewDraft(chrome, {tabId:state.tabId, windowId:state.windowId,
        documentId:state.documentId, sessionId:payload.sessionId}, state);
    }
    // Keep only the bounded user prefix for the pending Turn across extension restarts.
    const sentPrefix = plainText && !payload.attachment && state.webProvider === "CHATGPT_WEB"
      && payload.runId?.startsWith("query_") && typeof payload.sentPrefix === "string"
      && payload.text.startsWith(payload.sentPrefix)
      ? payload.sentPrefix : null;
    reservedState = await store.reserveDelivery(message.requestId, sentPrefix, Boolean(sentPrefix && payload.text !== sentPrefix));
    deliveryReserved = true;
    const bootstrap = reservedState.bindingStatus === "ROOT_READY", provider = resolveStoredWebTargetProvider(reservedState);
    if (!provider) throw new ExtensionOperationError("WEB_PROVIDER_UNAVAILABLE", "The prepared Web provider is not registered.");
    bridgeLog("prompt:reserved", { deliveryId: message.requestId, tabId: reservedState.tabId, bindingStatus: reservedState.bindingStatus, conversationUrl: reservedState.conversationUrl, conversationId: reservedState.conversationId, bootstrap });
    const turnIdentity = {
      requestId: message.requestId,
      controllerMessageId: payload.controllerMessageId,
      runId: payload.runId,
    };
    let frozenTurn = bootstrap ? null : captureTurnBinding(reservedState, turnIdentity);
    broadcastPopupState();
    const tab = bootstrap ? await chrome.tabs.get(reservedState.tabId) : await requireExactBoundTab(frozenTurn);
    if (bootstrap && provider.canonicalize(tab.url) !== provider.rootUrl) throw new ExtensionOperationError("ROOT_CHANGED", "선택한 새 대화 탭의 주소가 변경되었습니다.");
    await waitForContentScript(tab.id);
    const text = plainText ? payload.text : createControlledPrompt({
      controllerMessageId: payload.controllerMessageId,
      runId: payload.runId,
      text: payload.text,
    });
    if (!reservedState.documentId || reservedState.frameId !== 0) throw new ExtensionOperationError("WEB_DOCUMENT_CHANGED", "Prepare the current Web provider document before sending.");
    await inspectBoundDocument(chrome.tabs, tab.id, reservedState);
    contentDispatchStarted = true;
    bridgeLog("prompt:dispatch", { deliveryId: message.requestId, tabId: tab.id, bootstrap });
    let result;
    let bootstrapRecovered = false;
    try {
      result = await chrome.tabs.sendMessage(tab.id, {
        type: "agent.prompt",
        requestId: message.requestId,
        payload: {
          text,
          plainText,
          ...(payload.reuseDraft ? {reuseDraft:payload.reuseDraft} : {}),
          ...(payload.promptApprovals ? {promptApprovals:payload.promptApprovals} : {}),
          ...(plainText && payload.reviewRange !== undefined ? { reviewRange:payload.reviewRange } : {}),
          ...(plainText && payload.attachment ? { attachment:payload.attachment } : {}),
          controllerMessageId: payload.controllerMessageId,
          runId: payload.runId,
          expectedConversationUrl: state.conversationUrl,
          expectedConversationId: state.conversationId,
          expectedDocumentId: reservedState.documentId,
          expectedFrameId: reservedState.frameId,
          timeoutMs: payload.timeoutMs,
          stableMs: payload.stableMs,
          preparationVersion: payload.preparationVersion,
        },
      });
    } catch (error) {
      if (!bootstrap || plainText) throw error;
      const recovered = await recoverBootstrapAfterNavigation({
        tabs: chrome.tabs, store, tab, reservedState, turnIdentity, payload, waitForContentScript, sleep,
      });
      result = recovered.result;
      frozenTurn = recovered.frozenTurn;
      bootstrapRecovered = true;
    }
    // A captured answer is evidence only until the controller approves the
    // exact copy. Bind and retain it, but never emit web.prompt.result.
    let reviewFailure;
    if (!result?.ok && result?.code === "PLAIN_PROMPT_MISMATCH" && result.observation && bootstrap && plainText) {
      const {response,code,domReview,copy:observedCopy} = result.observation;
      const submission = result.evidence;
      // A callback alone is not proof. Content must attest to the same copy after checking its witness.
      const candidate = queryCopies.get(message.requestId);
      queryCopies.delete(message.requestId);
      let captured;
      if (observedCopy && !domReview && candidate?.sha256 === observedCopy.sha256
        && candidate?.utf8Bytes === observedCopy.utf8Bytes) {
        captured = candidate;
      } else if (!observedCopy && domReview?.source === "USER_MESSAGE_TEXT"
        && domReview.sha256 === submission?.observedBodySha256 && domReview.utf8Bytes === submission?.observedBodyUtf8Bytes) {
        captured = domReview;
      }
      if (captured && captured.runId === payload.runId && captured.turnId === message.requestId
        && captured.userMessageId && captured.userMessageId === submission?.observedMessageId
        && submission.sendAttempted === true) queryCopies.set(message.requestId,captured);
      else captured = null;
      const copy = captured && {sha256:captured.sha256,utf8Bytes:captured.utf8Bytes,
        ...(captured.source === "USER_MESSAGE_TEXT" ? {source:captured.source} : {})};
      reviewFailure = new ExtensionOperationError(result.code,result.error,submission);
      reviewFailure.queryObservation = {status:"FAILED",code:code ?? "RESPONSE_EVIDENCE_UNCONFIRMED"};
      const e = response?.evidence;
      if (!captured || e?.userMessageId !== captured.userMessageId || e?.userMessageIdentity?.kind !== "PROVIDER_STABLE"
        || e.userMessageIdentity.id !== e.userMessageId || !e.assistantMessageId || e.assistantMessageId === e.userMessageId
        || e.responseAssociation !== "DIRECT_DOM_ORDER" || e.decisionEvidence?.status !== "PERSISTED"
        || e.decisionEvidence.phase !== "COMPLETED" || e.decisionEvidence.deliveryId !== message.requestId) throw reviewFailure;
      result = {...response,ok:true,evidence:{...e,pendingPrompt:copy}};
    }
    if (!result?.ok) {
      // Local only. Never include bubble text in the error, protocol or diagnostic log.
      const locator = result?.pageLocator, evidence = result?.evidence;
      if (sentPrefix && bootstrap && locator && ["RESPONSE_TIMEOUT","AMBIGUOUS_COMPLETION"].includes(result.code)
        && evidence?.stage === "RESPONSE_COMPLETION" && evidence.sendAttempted === true && evidence.composerBodyMatches === true
        && evidence.documentId === reservedState.documentId && evidence.frameId === 0
        && typeof locator.userId === "string" && locator.userId && locator.userId === evidence.userMessageId
        && typeof locator.prefix === "string" && locator.prefix.trim() && new TextEncoder().encode(locator.prefix).length <= 64
        && typeof locator.truncated === "boolean") {
        try {
          await store.updateIf({currentDeliveryId:message.requestId, completedDelivery:null,
            lastBoundRunId:payload.runId, lastBoundSessionId:payload.sessionId, tabId:tab.id,
            documentId:reservedState.documentId, frameId:0, lastObservedUserMessageId:null},
            {lastObservedUserMessageId:locator.userId, sentPrefix:locator.prefix, sentPrefixTruncated:locator.truncated});
        } catch (locatorError) {
          // A missing locator must not replace the original completion failure.
          bridgeLog("delivery:locator-not-saved", {
            deliveryId:message.requestId,
            code:locatorError?.code === "DELIVERY_RECOVERY_MISMATCH" ? "DELIVERY_RECOVERY_MISMATCH" : "LOCATOR_WRITE_FAILED"
          });
        }
      }
      throw new ExtensionOperationError(
        result?.code || "CONTENT_SCRIPT_FAILURE",
        result?.error || "The Web provider content script returned no result.",
        result?.evidence || null,
      );
    }
    if (bootstrap && !bootstrapRecovered) {
      const current = await store.read();
      const observed = await chrome.tabs.get(tab.id);
      const url = provider.canonicalize(observed.url), id = provider.conversationIdFromUrl(url);
      // During bootstrap the response may contain a temporary WEB:* ID before
      // the browser URL settles on the real conversation ID.
      if (current.currentDeliveryId !== message.requestId || current.lastBoundSessionId !== reservedState.lastBoundSessionId
        || current.lastBoundRunId !== reservedState.lastBoundRunId
        || current.documentId !== reservedState.documentId || current.frameId !== reservedState.frameId
        || result.evidence?.documentId !== reservedState.documentId || result.evidence?.frameId !== reservedState.frameId
        || current.tabId !== tab.id || !id) {
        throw new ExtensionOperationError("TURN_BINDING_CHANGED", "새 대화 생성 결과와 전송한 탭의 식별자가 일치하지 않습니다.");
      }
      await store.update({ conversationUrl: url, conversationId: id, bindingStatus: "BOUND" });
      bridgeLog("prompt:conversation-bound", { deliveryId: message.requestId, tabId: tab.id, conversationUrl: url, conversationId: id });
      frozenTurn = captureTurnBinding(await store.read(), turnIdentity);
    }
    assertRelaySafeCompletion(result, frozenTurn);
    assertTurnStateBinding(frozenTurn, await store.read());
    await store.update({
      lastObservedUserMessageId: result.evidence?.userMessageId ?? null,
      lastObservedAssistantMessageId: result.evidence?.assistantMessageId ?? null,
    });
    const session = await getSessionInfo(frozenTurn);
    assertTurnSessionBinding(frozenTurn, session);
    const trace = createSuccessTrace(message.requestId, session);
    await store.update({ completedDelivery: {
      trace,
      turnId: message.requestId, binding: session, rawText: result.text,
      confidence: result.confidence, confidenceReason: result.confidenceReason ?? null, evidence: result.evidence,
    } });
    if (reviewFailure) {
      reviewFailure.queryObservation = {status:"HELD",captureId:result.evidence.decisionEvidence.captureId};
      throw reviewFailure;
    }
    if (result.evidence?.decisionEvidence?.status === "PERSISTED") await replayDecisionEvidence();
    console.info("[bridge:delivery:completed-awaiting-ack]", {
      deliveryId: message.requestId, sessionId: session.sessionId, runId: session.runId,
    });
    send({
      type: "web.prompt.result",
      requestId: message.requestId,
      payload: {
        text: result.text,
        confidence: result.confidence,
        confidenceReason: result.confidenceReason ?? null,
        evidence: result.evidence,
        trace,
        session,
      },
    });
    if (result.evidence?.decisionEvidence?.status !== "PERSISTED") void replayDecisionEvidence();
  } catch (error) {
    bridgeLog("prompt:failed", { deliveryId: message.requestId, code: error.code ?? null, message: error.message, details: error.details ?? null, deliveryReserved, contentDispatchStarted });
    const sendNotAttempted = error.details?.sendAttempted === false && error.details.documentId === reservedState?.documentId
      && error.details.frameId === 0 && !error.details.userMessageId
      && !error.details.observedMessageId && ["BASELINE_CAPTURE", "COMPOSER_INPUT", "SEND_CONTROL"].includes(error.details.stage);
    const browserDispatchStarted = contentDispatchStarted && !sendNotAttempted;
    if (deliveryReserved && !browserDispatchStarted) {
      try {
        await store.updateIf({ currentDeliveryId:message.requestId, completedDelivery:null }, { currentDeliveryId:null });
      } catch (releaseError) {
        bridgeLog("delivery:unsent-reconcile-deferred", { deliveryId:message.requestId, code:releaseError.code ?? null });
      }
    }
    console.warn("[bridge:delivery:failed]", {
      deliveryId: message.requestId, code: error.code ?? null,
      deliveryReserved, contentDispatchStarted,
      retainedForRecovery: deliveryReserved && browserDispatchStarted,
    });
    lastError = error.message;
    if (error.code === "SESSION_AUTH_REQUIRED") {
      await store.update({ bindingStatus: "AUTH_REQUIRED" });
    } else if (error.code === "WEB_DOCUMENT_CHANGED") {
      await store.update({ bindingStatus: "NEEDS_REBIND", bindingError: diagnosticError(error) });
    } else if (error.queryObservation?.status !== "HELD" && ["MANUAL_INTERVENTION_DETECTED", "PLAIN_PROMPT_MISMATCH", "TURN_BINDING_CHANGED"].includes(error.code)) {
      await store.update({ bindingStatus: "AMBIGUOUS" });
    }
    const failure = errorPayload(error);
    failure.details = { ...(failure.details && typeof failure.details === "object" ? failure.details : {}),
      dispatchStatus: browserDispatchStarted ? "STARTED_UNCONFIRMED" : "NOT_DISPATCHED", browserDispatchStarted };
    const copy = queryCopies.get(message.requestId);
    if (error.queryObservation) failure.queryObservation = error.queryObservation;
    if (error.queryObservation && error.code === "PLAIN_PROMPT_MISMATCH" && copy && failure.details.observedMessageId === copy.userMessageId) {
      failure.queryCopy = copy;
    }
    send({ type: "web.prompt.error", requestId: message.requestId, payload: failure });
  } finally {
    queryCopies.delete(message.requestId);
    turnGate.release(reservation);
    broadcastPopupState();
    if (authenticated) {
      send({
        type: "extension.state",
        payload: {
          session: await getSessionInfo().catch(() => null),
          currentDeliveryId: (await store.read()).currentDeliveryId,
          busy: turnGate.active,
        },
      });
    }
  }
}
async function cancelPrompt(requestId) {
  const state = await store.read();
  if (state.currentDeliveryId !== requestId || state.tabId === null) return;
  const result = await chrome.tabs.sendMessage(
    state.tabId,
    { type: "agent.cancel", requestId },
  ).catch(() => null);
  if (result?.ok && result.cancelled) {
    send({ type: "web.prompt.cancelled", requestId, payload: {} });
  } else {
    send({
      type: "web.prompt.error",
      requestId,
      payload: errorPayload(new ExtensionOperationError(
        "INTERRUPT_NOT_CONFIRMED",
        "The content script did not confirm interruption of the active Web turn.",
      )),
    });
  }
}
async function getSessionInfo(expectedTurn = null) {
  const state = await store.read();
  if (expectedTurn) assertTurnStateBinding(expectedTurn, state);
  const tab = await requireExactBoundTab(expectedTurn);
  const finalState = await store.read();
  await inspectBoundDocument(chrome.tabs, tab.id, finalState);
  if (expectedTurn) assertTurnStateBinding(expectedTurn, finalState);
  const session = {
    sessionId: finalState.lastBoundSessionId,
    runId: finalState.lastBoundRunId,
    tabId: tab.id,
    windowId: tab.windowId,
    documentId: finalState.documentId,
    frameId: finalState.frameId,
    conversationUrl: finalState.conversationUrl,
    conversationId: finalState.conversationId,
    title: tab.title || "ChatGPT",
    lastObservedUserMessageId: finalState.lastObservedUserMessageId,
    lastObservedAssistantMessageId: finalState.lastObservedAssistantMessageId,
    bindingStatus: finalState.bindingStatus,
  };
  if (expectedTurn) assertTurnSessionBinding(expectedTurn, session);
  return session;
}
async function focusTab(tab) {
  return browserRuntime.focusTab(tab);
}
async function focusBoundTab() {
  await focusTab(await requireExactBoundTab());
}
async function waitForContentScript(tabId, timeoutMs = 20_000, requireComposer = false, initialUrl = null) {
  return browserRuntime.waitForContentScript(tabId, timeoutMs, requireComposer, initialUrl);
}
registerMessages();
chrome.tabs.onRemoved.addListener((tabId) => {
  void forgetPreparationTab(chrome, tabId);
  void store.read().then(async (state) => {
    if (tabId !== state.tabId) return;
    await store.updateIf({ tabId, lastBoundSessionId:state.lastBoundSessionId },
      { tabId:null, windowId:null, documentId:null, frameId:null, bindingStatus:"NEEDS_REBIND" }).catch(() => {});
    if (authenticated) send({ type: "extension.state", payload: { session: null, busy: turnGate.active } });
    broadcastPopupState();
  });
});
async function inspectBoundTabTopology(triggerTabId = null, inspectDocument = false) {
  const state = await store.read(), provider = resolveStoredWebTargetProvider(state);
  if (!["BOUND", "ROOT_READY"].includes(state.bindingStatus)) return;
  let tab = null; try { tab = await chrome.tabs.get(state.tabId); } catch {}
  if (isPendingRootPromotion({ state, tab, activeRequestId: turnGate.activeRequestId })) {
    console.info("[bridge:binding:root-promotion-observed]", { requestId: state.currentDeliveryId, tabId: state.tabId, observedUrl: tab.url });
    return;
  }
  if (state.bindingStatus === "ROOT_READY") return;
  const stillExact = tab && provider
    && provider.canonicalize(tab.url) === state.conversationUrl
    && provider.conversationIdFromUrl(tab.url) === state.conversationId;
  if (stillExact && !inspectDocument) return;
  const page = stillExact ? await readDeliveryPage(chrome.tabs, state.tabId) : null;
  if (stillExact && page?.ok && page.documentId === state.documentId) return;
  const error = diagnosticError(new ExtensionOperationError(stillExact ? "WEB_DOCUMENT_CHANGED" : "AMBIGUOUS", "The persisted Web tab no longer matches the bound conversation or document.", {
    mode: "BOUND_TAB_TOPOLOGY", persistedTabId: state.tabId, persistedUrl: state.conversationUrl,
    persistedConversationId: state.conversationId, observedTabId: tab?.id ?? null,
    observedUrl: tab?.url ?? null, observedConversationId: provider?.conversationIdFromUrl(tab?.url) ?? null,
  }));
  try { await store.updateIf({ bindingStatus: state.bindingStatus, currentDeliveryId: state.currentDeliveryId,
    lastBoundSessionId: state.lastBoundSessionId, lastBoundRunId: state.lastBoundRunId, tabId: state.tabId,
    documentId: state.documentId }, { bindingStatus: "AMBIGUOUS", bindingError: error }); } catch { return; }
  lastError = error;
  broadcastPopupState();
  if (state.currentDeliveryId && state.tabId !== null) {
    await chrome.tabs.sendMessage(state.tabId, { type: "agent.cancel", requestId: state.currentDeliveryId }).catch(() => {});
  }
  if (authenticated) {
    send({
      type: "web.manual-intervention",
      requestId: state.currentDeliveryId,
      payload: {
        code: "MANUAL_INTERVENTION_DETECTED",
        reason: "WEB_TAB_TOPOLOGY_CHANGED",
        triggerTabId,
        expectedUrl: state.conversationUrl,
        observedBindingStatus: "AMBIGUOUS",
      },
    });
  }
  broadcastPopupState();
}
chrome.tabs.onCreated.addListener((tab) => { if (resolveWebTargetProvider({ conversationUrl:tab.url })) void inspectTopology({ tabId: tab.id }).catch(() => {}); });
const inspectTopology = createCoalescedTask(value => inspectBoundTabTopology(value.tabId, value.completed));
chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (typeof changeInfo.url === "string" || changeInfo.status === "complete")
    void inspectTopology({ tabId, completed: changeInfo.status === "complete" }).catch(() => {});
});
installCurrentTargetTracking({ tabs: chrome.tabs, windows: chrome.windows, store, waitForContentScript, onChange: broadcastPopupState });
setInterval(() => { if (authenticated) send({ type: "extension.heartbeat", payload: { at: Date.now(), busy: turnGate.active } }); }, 20_000);
// Register synchronously so a pending retry or profile startup can wake a cold worker.
chrome.alarms.onAlarm.addListener(() => {});
chrome.runtime.onStartup.addListener(() => {});
void connect().catch(error => { reportConnectionError(error); reconnect.schedule(0); });

if (chrome.runtime.onMessage?.addListener && chrome.storage?.local) {
  globalThis.BridgeLearnedComposer.installAttemptWriter(chrome);
  globalThis.WebBridgeResponseText.installResponseWriter(chrome, resolveWebTargetProvider);
}
