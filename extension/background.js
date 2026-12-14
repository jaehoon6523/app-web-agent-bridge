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
import { classifyStoredAmbiguousRoot, recoverBootstrapAfterNavigation, inspectSubmittedRoot, closedBootstrapRootTabs,
  refreshCompletedDelivery } from "./runtime/bootstrap-recovery.js";
import { assertStrongExtensionSharedSecret, computeChallengeHmac } from "./runtime/hmac.js";
import { canonicalChatGptUrl, conversationIdFromUrl, validateLocalControllerUrl } from "./runtime/conversation.js";
import { createControlledPrompt } from "./runtime/markers.js";
import { bindCurrentUserTarget, createStoredTarget, installCurrentTargetTracking, isPendingRootPromotion, pendingDeliveryTargetConflict, resolveCurrentUserTarget, resolvePreparedSessionTarget } from "./runtime/current-target.js";
import { createExtensionStateStore, ensureExtensionIdentity, isLegacyBridgeTestDelivery } from "./runtime/storage.js";
import { clearLegacyTestDelivery } from "./runtime/legacy-cleanup.js";
import { assertRelaySafeCompletion, assertTurnSessionBinding, assertTurnStateBinding, assertTurnTabBinding, captureTurnBinding, createActiveTurnGate } from "./runtime/turn-guard.js";
import { conversationTabCandidates, createConversationBootstrapTab } from "./runtime/conversation-bootstrap.js";
import { bindOwnedPlainRoot, clearFreshPlainRootComposer, closeConfirmedUnownedPreparationTab, closeFinishedPreparationTab,
  cleanupEligiblePreparationTabs, forgetPreparationTab, handoffOwnedPreparationTab, inspectOwnedPreparationTabs,
  recordOwnedTabAcknowledgement, rememberPreparationTab } from "./runtime/preparation-tab-ownership.js";
import { createBrowserRuntime } from "./runtime/browser-runtime.js";
import { handleDeliveryAcknowledgement as acknowledgeDeliveryMessage } from "./runtime/delivery-ack.js";
import { createReconnectController } from "./runtime/reconnect.js";
import { parkedReloadDigest } from "./runtime/reload-preservation.js";
import { validControllerChallenge } from "./runtime/auth-challenge.js";
import { matchExactWebConversationTabs, resolveStoredWebTargetProvider, resolveWebTargetProvider } from "./runtime/provider-target.js";
import { inspectChatGptTabs, openInspectedChatGptTab, replyToConnectedTabFocus, replyToSelectorDiagnostics } from "./runtime/tab-diagnostics.js";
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
  if (socket?.readyState !== WebSocket.OPEN) return false;
  if (!allowUnauthenticated && !authenticated) return false;
  socket.send(JSON.stringify({ ...message, protocolVersion: PROTOCOL_VERSION }));
  return true;
}

let deliveryEvidenceRevision = 0;
let lastDeliveryEvidence = null;
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local" || !authenticated
    || !["currentDeliveryId", "completedDelivery", "lastAcknowledgedDelivery", "lastBoundSessionId",
      "lastBoundRunId", "conversationUrl", "tabId", "documentId"].some(key => key in changes)) return;
  const revision = ++deliveryEvidenceRevision;
  const connection = socket;
  void store.read().then(state => {
    if (revision !== deliveryEvidenceRevision || socket !== connection || !authenticated) return;
    const { currentDeliveryId, completedDelivery, lastAcknowledgedDelivery, conversationUrl, tabId, documentId,
      lastBoundSessionId:sessionId, lastBoundRunId:runId } = state;
    const deliveryId = currentDeliveryId ?? lastAcknowledgedDelivery?.deliveryId;
    const completion = currentDeliveryId && completedDelivery?.turnId === deliveryId ? completedDelivery : null;
    const receipt = !currentDeliveryId && lastAcknowledgedDelivery?.sessionId === sessionId
      && lastAcknowledgedDelivery.runId === runId && lastAcknowledgedDelivery.conversationUrl === conversationUrl;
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
const connect = createCoalescedTask(async ({ explicit = false } = {}) => {
  if (!explicit && socket) return;
  if (explicit) reconnect.requested();
  reconnect.cancel();
  const state = await store.read();
  let controllerUrl;
  try {
    controllerUrl = validateLocalControllerUrl(state.controllerUrl);
    try {
      assertStrongExtensionSharedSecret(state.sharedSecret);
    } catch {
      throw new ExtensionOperationError(
        "SHARED_SECRET_INVALID",
        "Configure a shared secret containing at least 32 UTF-8 bytes before connecting.",
      );
    }
    await ensureExtensionIdentity(store);
  } catch (error) {
    lastError = error.message;agentDiagnostics.failure(error,"CONFIG");
    broadcastPopupState();
    return;
  }
  const previousSocket = socket;
  socket = null;
  authenticated = false;
  pendingChallengeId = null;
  handledChallengeIds = new Set();
  try {
    previousSocket?.close(1000, "Reconnecting");
  } catch {
  }
  const nextSocket = new WebSocket(controllerUrl);
  socket = nextSocket;
  broadcastPopupState();
  nextSocket.addEventListener("open", () => {
    if (socket !== nextSocket) return;
    // No identity or state is sent until the controller challenge is authenticated.
    broadcastPopupState();
  });
  nextSocket.addEventListener("message", (event) => {
    if (socket !== nextSocket) return;
    void handleControllerMessage(event.data);
  });
  nextSocket.addEventListener("close", (event) => {
    if (socket !== nextSocket) return;
    if (reloadReservation) {
      turnGate.release(reloadReservation.held);
      reloadReservation = null;
    }
    socket = null;
    authenticated = false;
    decisionEvidence.disconnected();
    pendingChallengeId = null;
    if (event.code !== 1000) agentDiagnostics.failure({code:event.code === 4409 ? "AUTHENTICATED_EXTENSION_ALREADY_CONNECTED" : "WEB_SOCKET_CLOSED"},"CONNECT",event.code);lastError = event.code === 4409
      ? "컨트롤러에 이미 인증된 확장이 연결되어 있습니다 (4409). 다른 Chrome 프로필·브라우저·중복 설치를 확인한 후 Reconnect를 누르세요. 자동 재접속을 중단했습니다."
      : lastError ?? (event.code === 1000 ? null
        : `Controller disconnected (${event.code}${event.reason ? `: ${event.reason}` : ""}).`);
    broadcastPopupState();
    if (event.code === 4403 && lastError?.includes("AUTH_IDENTITY_MISMATCH")) reconnect.schedulePairing(); else reconnect.schedule(event.code);
  });
  nextSocket.addEventListener("error", () => {
    if (socket !== nextSocket) return;
    lastError ??= "Could not connect to the local controller.";agentDiagnostics.failure({code:"WEB_SOCKET_ERROR"},"CONNECT");
    broadcastPopupState();
  });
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
          buildId: chrome.runtime.getManifest().version_name ?? null,
          bootId,
          reloadProtocol: 1,
          parkedReloadProtocol: 1,
          parkedReloadSha256: await parkedReloadDigest(state).catch(() => null),
          extensionIdentity: state.extensionIdentity,
          session: await getSessionInfo().catch(() => null),
          currentDeliveryId: state.currentDeliveryId,
          busy: turnGate.active,
        },
      });
      broadcastPopupState();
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
    case "controller.extension.reload": {
      const reply = (status, evidence = {}) => send({type:"extension.reload.result", requestId:message.requestId, payload:{status,...evidence}});
      if (message.payload?.phase) {
        if (reloadReservation?.requestId !== message.requestId) return;
        if (message.payload.phase === "COMMIT") {
          const reservation = reloadReservation;
          try {
            if (reservation.parkedSha256 && (await parkedReloadDigest(await store.read()) !== reservation.parkedSha256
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
        const parkedSha256 = preserveParked ? await parkedReloadDigest(state) : null;
        if (state.currentDeliveryId || (preserveParked ? !parkedSha256
          : Object.values(state.deliveryScopes).some(scope => scope.currentDeliveryId))) {
          reply("BUSY", preserveParked ? { reason:"PARKED_DELIVERIES_UNVERIFIED" } : {});
          return;
        }
        if (reply("READY", parkedSha256 ? {parkedSha256} : {})) {
          reloadReservation = {requestId:message.requestId, held, parkedSha256};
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
        const state = await store.read();
        const url = canonicalChatGptUrl(state.conversationUrl);
        const conflicts = Object.values(state.deliveryScopes ?? {}).some(slot => slot.currentDeliveryId && slot.tabId === tabId);
        if (verified && (url !== "https://chatgpt.com/" || !/^[a-f0-9]{64}$/u.test(expectedDraft?.sha256 ?? "")
          || !Number.isSafeInteger(expectedDraft?.utf8Bytes) || expectedDraft.utf8Bytes <= 0
          || Object.values(state.deliveryScopes).some(slot => slot.currentDeliveryId && !Number.isSafeInteger(slot.tabId)))) {
          throw new ExtensionOperationError("COMPOSER_CLEAR_UNSAFE", "The draft or another delivery's ownership is unverified.");
        }
        if (!url || !Number.isSafeInteger(tabId) || typeof documentId !== "string"
          || !Number.isFinite(expiresAt) || Date.now() >= expiresAt || state.tabId !== tabId || state.currentDeliveryId || conflicts) {
          throw new ExtensionOperationError("COMPOSER_OWNER_MISMATCH", "The requested tab is not an idle bound tab.");
        }
        const tab = await chrome.tabs.get(tabId);
        if (tab.incognito || tab.pendingUrl || (verified ? tab.url !== url : canonicalChatGptUrl(tab.url) !== url)) {
          throw new ExtensionOperationError("TAB_CHANGED", "The bound tab changed.");
        }
        const page = await readDeliveryPage(chrome.tabs, tabId);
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
            const activePage = await readDeliveryPage(chrome.tabs, tabId);
            if (activePage?.documentId !== documentId || activePage.frameId !== 0) {
              throw new ExtensionOperationError("WEB_DOCUMENT_CHANGED", "The exact draft document changed while focusing.");
            }
            if (activePage.pageState?.visibilityState === "visible" && activePage.pageState.hasFocus === true) break;
            if (Date.now() >= focusDeadline) {
              throw new ExtensionOperationError(activePage.pageState?.visibilityState === "hidden"
                ? "COMPOSER_DOCUMENT_HIDDEN" : "DOCUMENT_NOT_FOCUSED", "The draft document was not visible and focused.");
            }
            await sleep(100);
          }
          const latest = await store.read();
          if (latest.tabId !== tabId || latest.documentId !== state.documentId || latest.currentDeliveryId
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
async function handlePrepare(message, explicitRebind) {
  let held;
  let prepareStage = "GATE_RESERVE";
  bridgeLog("prepare:start", { preparationId: message.payload?.preparationId ?? null, sessionId: message.payload?.sessionId ?? null, explicitRebind });
  try {
    held = turnGate.reserve(message.requestId);
    prepareStage = "RECONCILE_UNSENT_OWNERSHIP";
    if (message.payload?.runId?.startsWith?.("plain_") && message.payload.clearFreshComposer !== true) await reconcileUnsentPlainOwnership();
    prepareStage = explicitRebind ? "SESSION_REBIND" : "SESSION_PREPARATION";
    const { freshComposer, ...session } = explicitRebind
      ? await rebindSession(message.payload || {})
      : await prepareBoundSession(message.payload || {}, stage => { prepareStage = stage; });
    prepareStage = "CLEAR_BINDING_ERROR";
    lastError = null;
    bridgeLog("prepare:bound", { sessionId: session.sessionId, runId: session.runId, tabId: session.tabId, bindingStatus: session.bindingStatus, conversationUrl: session.conversationUrl, conversationId: session.conversationId });
    await store.update({ bindingError: null });
    broadcastPopupState();
    prepareStage = "SEND_READY";
    send({ type: "web.session.ready", requestId: message.requestId, payload: { session, ...(freshComposer ? { freshComposer } : {}) } });
  } catch (error) {
    const projected = errorPayload(error);
    const safeCode = typeof projected.code === "string" && /^[A-Z][A-Z0-9_]{0,63}$/u.test(projected.code)
      ? projected.code : "WEB_EXTENSION_ERROR";
    const details = projected.details && typeof projected.details === "object" && !Array.isArray(projected.details)
      ? { ...projected.details } : {};
    if (error?.code === "WEB_SESSION_BUSY") Object.assign(details, await deliveryDetails(await store.read()));
    const failureStage = typeof details.stage === "string" && /^[A-Z][A-Z0-9_]{0,63}$/u.test(details.stage)
      ? details.stage : prepareStage;
    details.stage = failureStage;
    const payload = { ...projected, code:safeCode, details };
    bridgeLog("prepare:failed", { code:safeCode, stage:failureStage });
    lastError = diagnosticError(Object.assign(new Error(projected.message), { code:safeCode, details }));
    await store.update({ bindingError: lastError });
    broadcastPopupState();
    if (error?.code === "SESSION_AUTH_REQUIRED") {
      await store.update({ bindingStatus: "AUTH_REQUIRED" });
    }
    send({ type: "web.session.error", requestId: message.requestId, payload });
  } finally { if (held) turnGate.release(held); broadcastPopupState(); }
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
    parkedResponseRecoveryProtocol:1,
    documentId: state.documentId, frameId: state.frameId,
    lastAcknowledgedDelivery: state.lastAcknowledgedDelivery,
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
    observedConversationUrl: page?.url ?? null, observedDocumentId: page?.documentId ?? null,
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
function requireBindingInput(payload) {
  const sessionId = typeof payload.sessionId === "string" ? payload.sessionId : "";
  const runId = typeof payload.runId === "string" ? payload.runId : "";
  const requestedProvider = typeof payload.provider === "string" && payload.provider ? payload.provider : null;
  const provider = resolveWebTargetProvider({ provider:requestedProvider, conversationUrl:payload.conversationUrl ?? null });
  if (!provider) throw new ExtensionOperationError("WEB_PROVIDER_UNAVAILABLE", "The requested Web provider is not registered or does not match the conversation URL.");
  const conversationUrl = payload.conversationUrl === null ? null : provider.canonicalize(payload.conversationUrl);
  const suppliedConversationId = typeof payload.conversationId === "string" && payload.conversationId
    ? payload.conversationId : null;
  const bootstrap = suppliedConversationId === null
    && (conversationUrl === provider.rootUrl || (conversationUrl === null && payload.conversationUrl === null));
  if (!sessionId || !runId || ((!conversationUrl) && !bootstrap) || (!suppliedConversationId && !bootstrap)) {
    throw new ExtensionOperationError(
      "EXACT_SESSION_BINDING_REQUIRED",
      "Session ID, run ID, and either an exact conversation or the provider start page are required.",
    );
  }
  if (!bootstrap && provider.conversationIdFromUrl(conversationUrl) !== suppliedConversationId) {
    throw new ExtensionOperationError(
      "CONVERSATION_ID_MISMATCH",
      "Conversation URL and conversation ID do not identify the same conversation.",
    );
  }
  return {
    sessionId, runId, provider:provider.provider,
    conversationUrl: bootstrap ? null : conversationUrl,
    conversationId: bootstrap ? null : suppliedConversationId,
    bootstrap,
  };
}
function rootBootstrapDetails(stage, extra = {}) {
  return { flow: "ROOT_BOOTSTRAP_V2", stage, extensionId: chrome.runtime?.id ?? null, extensionVersion: chrome.runtime?.getManifest?.().version ?? null, ...extra };
}
function rootBootstrapError(code, message, stage, extra = {}) {
  return new ExtensionOperationError(code, message, rootBootstrapDetails(stage, extra));
}
async function selectRootBootstrapTab(payload, requested, occupiedTabIds, createFresh, reportStage = () => {}) {
  const provider = resolveWebTargetProvider({ provider:requested.provider });
  if (!provider) throw rootBootstrapError("WEB_PROVIDER_UNAVAILABLE", "The requested Web provider is not registered.", "DISCOVER");
  let bootstrapStage = "ROOT_TAB_DISCOVERY";
  const reportBootstrapStage = stage => { bootstrapStage = stage; reportStage(stage); };
  let tabs;
  reportBootstrapStage("ROOT_TAB_DISCOVERY");
  try { tabs = await chrome.tabs.query({}); }
  catch (error) { throw rootBootstrapError("ROOT_TAB_QUERY_FAILED", error.message, "DISCOVER"); }
  const roots = conversationTabCandidates(tabs.filter(tab => tab.incognito !== true && !occupiedTabIds.has(tab.id)),
    provider, provider.rootUrl, null);
  if (!createFresh && roots.length > 1) throw rootBootstrapError("AMBIGUOUS", "Web provider 시작 탭이 여러 개여서 선택할 수 없습니다.", "SELECT", { rootTabs: roots.map((tab) => ({ tabId: tab.id, windowId: tab.windowId, url: tab.url })) });
  if (!createFresh && roots.length === 1) return roots[0];
  if (payload.createNewConversation === true) {
    let tab;
    reportBootstrapStage("ROOT_TAB_CREATE");
    try { tab = await createConversationBootstrapTab(chrome, waitForContentScript, provider, payload.windowId ?? null,
      created => rememberPreparationTab(chrome, created, requested.sessionId), occupiedTabIds, createFresh, reportBootstrapStage); }
    catch (error) { throw rootBootstrapError(error.code ?? "ROOT_TAB_CREATE_FAILED", error.message,
      error.details?.stage ?? bootstrapStage ?? "CREATE", { rootCount: roots.length, ...error.details, causeDetails:error.details ?? null }); }
    if (!tab) throw rootBootstrapError("ROOT_TAB_CREATE_FAILED", "Web provider 시작 탭을 만들지 못했습니다.", "CREATE", { rootCount: roots.length });
    return tab;
  }
  throw rootBootstrapError("ROOT_TAB_NOT_FOUND", "Open a start tab in the connected Chrome profile.", "SELECT", { rootCount:0, tabId:null, windowId:payload.windowId ?? null });
}
async function prepareBoundSession(payload, reportStage = () => {}) {
  reportStage("REQUEST_VALIDATION");
  const requested = requireBindingInput(payload);
  reportStage("PROVIDER_RESOLUTION");
  const provider = resolveWebTargetProvider({ provider:requested.provider });
  if (!provider) throw new ExtensionOperationError("WEB_PROVIDER_UNAVAILABLE", "The requested Web provider is not registered.");
  reportStage("EXTENSION_STATE_READ");
  const state = await store.read();
  const sameSession = state.lastBoundSessionId === requested.sessionId;
  const sameRun = state.lastBoundRunId === requested.runId;
  const ownsActiveDelivery = state.currentDeliveryId !== null && sameSession && sameRun;
  const persistedBindingDiffers = (state.lastBoundSessionId !== requested.sessionId
    || state.lastBoundRunId !== requested.runId
    || state.conversationUrl !== requested.conversationUrl
    || state.conversationId !== requested.conversationId
  );
  console.info("[bridge:binding:prepare]", {
    requestedSessionId: requested.sessionId, requestedRunId: requested.runId,
    persistedSessionId: state.lastBoundSessionId, persistedRunId: state.lastBoundRunId,
    currentDeliveryId: state.currentDeliveryId, persistedBindingDiffers,
    sameSession, sameRun, ownsActiveDelivery,
    sameConversation: state.conversationUrl === requested.conversationUrl,
    completedDeliveryId: state.completedDelivery?.turnId ?? null,
  });
  if (ownsActiveDelivery && persistedBindingDiffers) {
    const details = await deliveryDetails(state);
    console.warn("[bridge:binding:blocked]", {
      currentDeliveryId: details.currentDeliveryId, sessionId: details.sessionId, runId: details.runId,
      pageReachable: details.pageReachable, pageBusy: details.pageBusy,
      generating: details.generating, extensionBusy: details.extensionBusy,
      pageStatus: details.pageStatus, activeRequestId: details.activeRequestId,
      hasCompletedResult: details.completedDelivery !== null,
    });
    throw new ExtensionOperationError(
      "REBIND_DURING_ACTIVE_DELIVERY",
      "This Web session owns an unresolved delivery and cannot replace its persisted binding.",
      details,
    );
  }
  let matched;
  let openedSavedTab = null;
  if (requested.bootstrap) {
    let root;
    // A new plain review owns a fresh tab without changing existing drafts or delivery owners.
    const createFresh = payload.createNewConversation === true && requested.runId.startsWith("plain_") && !ownsActiveDelivery;
    const occupiedTabIds = new Set();
    if (createFresh) {
      if (state.currentDeliveryId) {
        const previousRun = state.lastBoundRunId;
        if (!previousRun?.startsWith("plain_")
          || ![`web_${previousRun}_JUDGE`, `web_${previousRun}_CRITIC`].includes(state.lastBoundSessionId)
          || !Number.isSafeInteger(state.tabId) || !state.documentId || state.frameId !== 0) {
          throw new ExtensionOperationError("PLAIN_PRIOR_DELIVERY_UNCONFIRMED", "The previous delivery owner cannot be safely parked.");
        }
        let page = await readDeliveryPage(chrome.tabs, state.tabId);
        if (!page) {
          try { page = await waitForContentScript(state.tabId, 5_000, false); }
          catch { /* An unreadable owner must remain unresolved. */ }
        }
        const observedConversationId = provider.conversationIdFromUrl(page?.url);
        const sameConversation = state.conversationUrl === page?.url
          || (state.conversationUrl === provider.rootUrl && state.conversationId === null
            && observedConversationId !== null && observedConversationId === page?.conversationId);
        if (page?.ok !== true || page.ready !== true || page.frameId !== 0
          || !provider.canonicalize(page.url) || !sameConversation
          || (page.documentId !== state.documentId && !observedConversationId)) {
          throw new ExtensionOperationError("PLAIN_PRIOR_DELIVERY_UNCONFIRMED", "The previous delivery tab and document could not be verified.");
        }
        if (page.busy !== false || page.generating !== false || page.activeRequestId) {
          throw new ExtensionOperationError("WEB_SESSION_BUSY", "The previous delivery is still active.");
        }
      }
      for (const slot of [state, ...Object.values(state.deliveryScopes)]) {
        if (slot.currentDeliveryId && Number.isSafeInteger(slot.tabId)) occupiedTabIds.add(slot.tabId);
      }
    }
    try { root = await selectRootBootstrapTab(payload, requested, occupiedTabIds, createFresh, reportStage); }
    catch (error) { if (sameSession) await store.update({ bindingStatus: error.code === "AMBIGUOUS" ? "AMBIGUOUS" : "NEEDS_REBIND" }); throw error; }
    let page;
    try {
      reportStage("ROOT_TAB_LOAD");
      if (payload.focus) await focusTab(root);
      page = root.bootstrapReadiness ?? await waitForContentScript(root.id, 30_000, true);
    }
    catch (error) { throw rootBootstrapError(error.code ?? "ROOT_TAB_LOAD_FAILED", error.message, "LOAD", { tabId:root.id, windowId:root.windowId, rootCount:1, causeDetails:error.details ?? null }); }
    if (!page?.ready || page.busy || page.generating || provider.canonicalize(page.url) !== provider.rootUrl) {
      throw rootBootstrapError("ROOT_NOT_READY", "Web provider 새 대화 입력창을 사용할 수 없습니다.", "READY", { tabId: root.id, page });
    }
    let documentBinding;
    try {
      reportStage("DOCUMENT_BIND");
      documentBinding = await inspectBoundDocument(chrome.tabs, root.id, { conversationUrl: provider.rootUrl, conversationId: null, documentId: page.documentId });
      const availableTabs = (await chrome.tabs.query({})).filter(tab => tab.incognito !== true
        && !occupiedTabIds.has(tab.id) && (!createFresh || tab.id === root.id));
      const current = conversationTabCandidates(availableTabs, provider, provider.rootUrl, null);
      if (current.length !== 1 || current[0].id !== root.id || current[0].windowId !== root.windowId || current[0].pendingUrl
        || provider.canonicalize(current[0].url) !== provider.rootUrl) {
        throw new ExtensionOperationError(current.length > 1 ? "AMBIGUOUS" : "WEB_TAB_INVENTORY_CHANGED",
          "The start tab changed before it could be bound.", { stage:"BIND", tabId:root.id, windowId:root.windowId, rootCount:current.length });
      }
      await store.bindSession({ ...documentBinding, lastBoundSessionId: requested.sessionId, lastBoundRunId: requested.runId,
        webProvider: requested.provider, tabId: root.id, windowId: root.windowId, conversationUrl: provider.rootUrl, conversationId: null,
        bindingStatus: "ROOT_READY", bindingError: null, lastActiveWebTarget: createStoredTarget({ provider:requested.provider, tabId: root.id, windowId: root.windowId, ...documentBinding, conversationUrl: provider.rootUrl, conversationId: null }) });
    } catch (error) { throw rootBootstrapError(error.code ?? "ROOT_BIND_FAILED", error.message, "BIND", { tabId: root.id }); }
    reportStage("OWNERSHIP_BIND");
    const ownershipBound = await bindOwnedPlainRoot(chrome, root, requested.sessionId, documentBinding.documentId, await store.read());
    if (/^plain_|^query_/u.test(requested.runId) && !ownershipBound) {
      throw new ExtensionOperationError("PREPARATION_TAB_OWNERSHIP_BIND_FAILED",
        "The review tab could not be safely bound to this role session.",
        { stage:"OWNERSHIP_BIND", tabId:root.id, documentId:documentBinding.documentId });
    }
    let freshComposer;
    if (payload.clearFreshComposer === true && createFresh && root.bootstrapReadiness && state.currentDeliveryId === null
      && provider.provider === "CHATGPT_WEB") {
      reportStage("FRESH_COMPOSER_CLEAR");
      freshComposer = await clearFreshPlainRootComposer(chrome, store, { tabId:root.id, windowId:root.windowId,
        documentId:documentBinding.documentId, runId:requested.runId, sessionId:requested.sessionId });
    }
    const bootstrapReadiness = {
      documentId:page.documentId ?? null,
      pageStatus:page.pageStatus ?? page.status ?? null,
      composerPresent:page.composerPresent ?? null,
      composerEmpty:page.composerEmpty ?? null,
      composerState:page.composerState ?? null,
      composerVisibleTextPresent:page.composerVisibleTextPresent ?? null,
      composerDomTextPresent:page.composerDomTextPresent ?? null,
      attachmentsPresent:page.attachmentsPresent ?? null,
      busy:page.busy ?? null,
      generating:page.generating ?? null,
      pageState:page.pageState ?? null,
    };
    bridgeLog("root:ready", rootBootstrapDetails("ROOT_READY", { sessionId: requested.sessionId, tabId: root.id, readiness:bootstrapReadiness }));
    return { ...documentBinding, sessionId: requested.sessionId, runId: requested.runId, tabId: root.id, windowId: root.windowId,
      conversationUrl: provider.rootUrl, conversationId: null, title: root.title || provider.provider,
      lastObservedUserMessageId: null, lastObservedAssistantMessageId: null, bindingStatus: "ROOT_READY", freshComposer };
  } else {
    const tabs = await chrome.tabs.query({});
    const matches = conversationTabCandidates(tabs, provider, requested.conversationUrl, requested.conversationId);
    if (!matches.length && payload.openSavedConversation === true
      && ((requested.runId.startsWith("prep_") && requested.sessionId === `web_${requested.runId}`)
        || (requested.runId.startsWith("code_") && [`web_${requested.runId}`, `web_${requested.runId}_critic`].includes(requested.sessionId)))
      && !ownsActiveDelivery
      && ![state, ...Object.values(state.deliveryScopes)].some(slot => slot.currentDeliveryId
        && (slot.conversationUrl === requested.conversationUrl || slot === state && !slot.conversationUrl))) {
      const window = await chrome.windows.getLastFocused({ windowTypes:["normal"] });
      if (window.type !== "normal" || window.incognito !== false || !Number.isSafeInteger(window.id)) {
        throw new ExtensionOperationError("BROWSER_SCOPE_UNCONFIRMED", "The saved conversation needs a regular Chrome window.");
      }
      const rechecked = conversationTabCandidates(await chrome.tabs.query({}), provider, requested.conversationUrl, requested.conversationId);
      if (rechecked.length) matches.push(...rechecked);
      else {
        const created = await chrome.tabs.create({ url:requested.conversationUrl, active:true, windowId:window.id });
        if (!Number.isSafeInteger(created?.id)) throw new ExtensionOperationError("BROWSER_SCOPE_UNCONFIRMED", "The saved conversation did not open.");
        await rememberPreparationTab(chrome, created, requested.sessionId);
        matches.push(created);
        openedSavedTab = created.id;
      }
    }
    matched = matches.length === 1 ? { status:"BOUND", tab:matches[0] }
      : { status:matches.length > 1 ? "AMBIGUOUS" : "BROWSER_SCOPE_UNCONFIRMED", tab:null };
  }
  if (matched.status !== "BOUND") {
    if (sameSession) await store.update({ bindingStatus: matched.status === "AMBIGUOUS" ? "AMBIGUOUS" : "NEEDS_REBIND" });
    throw new ExtensionOperationError(matched.status, "The exact Web provider conversation tab could not be uniquely recovered.", {
      mode: "EXACT_CONVERSATION_RECOVERY", requested: {
        sessionId: requested.sessionId, runId: requested.runId,
        conversationUrl: requested.conversationUrl, conversationId: requested.conversationId,
      }, persisted: {
        tabId: state.tabId, windowId: state.windowId, conversationUrl: state.conversationUrl,
        conversationId: state.conversationId, bindingStatus: state.bindingStatus,
      }, candidates: (await chrome.tabs.query({ url: provider.urlPatterns })).map((tab) => ({
        tabId: tab.id, windowId: tab.windowId, url: tab.url,
        canonicalUrl: provider.canonicalize(tab.url), conversationId: provider.conversationIdFromUrl(tab.url),
      })),
    });
  }
  if (payload.focus === true) await focusTab(matched.tab);
  const initialUrl = matched.tab.id === openedSavedTab ? requested.conversationUrl : null;
  const ready = await waitForContentScript(matched.tab.id, 30_000, true, initialUrl);
  const current = conversationTabCandidates(await chrome.tabs.query({}),
    provider, requested.conversationUrl, requested.conversationId);
  if (current.length !== 1 || current[0].id !== matched.tab.id || current[0].pendingUrl
    || provider.canonicalize(current[0].url) !== requested.conversationUrl) {
    throw new ExtensionOperationError(current.length > 1 ? "AMBIGUOUS" : "BROWSER_SCOPE_UNCONFIRMED",
      "The conversation tab changed before it could be bound.");
  }
  await persistBoundTab(matched.tab, { ...requested, documentId: ready.documentId });
  if (payload.sourcePreparationSessionId) {
    await handoffOwnedPreparationTab(chrome, matched.tab, requested, ready.documentId, payload.sourcePreparationSessionId);
  }
  return getSessionInfo();
}
async function rebindSession(payload) {
  const requested = requireBindingInput(payload);
  const provider = resolveWebTargetProvider({ provider:requested.provider });
  if (!provider) throw new ExtensionOperationError("WEB_PROVIDER_UNAVAILABLE", "The requested Web provider is not registered.");
  if (!Number.isSafeInteger(payload.tabId)) {
    throw new ExtensionOperationError("REBIND_TAB_REQUIRED", "Explicit rebind requires a selected ChatGPT tab ID.");
  }
  let tab;
  try { tab = await chrome.tabs.get(payload.tabId); }
  catch (error) {
    const rootTabs = await closedBootstrapRootTabs(error, { bootstrap:requested.bootstrap, tabId:payload.tabId,
      tabs:chrome.tabs, provider });
    throw rootBootstrapError("AMBIGUOUS", "The selected start tab closed. Select a current tab; no message has been sent.",
      "SELECT", { originalCode:"TAB_CHANGED", browserDispatchStarted:false, rootTabs });
  }
  if (requested.bootstrap) {
    if (
      provider.canonicalize(tab.url) !== provider.rootUrl
      || provider.conversationIdFromUrl(tab.url) !== null
    ) {
      throw new ExtensionOperationError(
        "REBIND_CONVERSATION_MISMATCH",
        "The selected tab is not the requested Web provider start page.",
      );
    }
    if (payload.focus === true) await focusTab(tab);
    const page = await waitForContentScript(tab.id, 30_000, true);
    if (!page?.ready || page.busy || page.generating || provider.canonicalize(page.url) !== provider.rootUrl || page.conversationId !== null) {
      throw new ExtensionOperationError("ROOT_NOT_READY", "The selected Web provider start tab is not ready.");
    }
    const documentBinding = await inspectBoundDocument(chrome.tabs, tab.id, {
      conversationUrl: provider.rootUrl,
      conversationId: null,
      documentId: page.documentId,
    });
    await store.bindSession({
      ...documentBinding,
      lastBoundSessionId: requested.sessionId,
      lastBoundRunId: requested.runId, webProvider: requested.provider,
      conversationUrl: provider.rootUrl,
      conversationId: null,
      tabId: tab.id,
      windowId: tab.windowId,
      bindingStatus: "ROOT_READY",
      bindingError: null,
      lastActiveWebTarget: createStoredTarget({
        provider:requested.provider, tabId: tab.id, windowId: tab.windowId, ...documentBinding,
        conversationUrl: provider.rootUrl, conversationId: null,
      }),
    });
    const ownershipBound = await bindOwnedPlainRoot(chrome, tab, requested.sessionId, documentBinding.documentId, await store.read());
    if (/^plain_|^query_/u.test(requested.runId) && !ownershipBound) {
      throw new ExtensionOperationError("PREPARATION_TAB_OWNERSHIP_BIND_FAILED",
        "The review tab could not be safely bound to this role session.",
        { stage:"OWNERSHIP_BIND", tabId:tab.id, documentId:documentBinding.documentId });
    }
    return {
      ...documentBinding,
      sessionId: requested.sessionId, runId: requested.runId,
      tabId: tab.id, windowId: tab.windowId,
      conversationUrl: provider.rootUrl, conversationId: null,
      title: tab.title || provider.provider,
      lastObservedUserMessageId: null, lastObservedAssistantMessageId: null,
      bindingStatus: "ROOT_READY",
    };
  }
  if (
    provider.canonicalize(tab.url) !== requested.conversationUrl
    || provider.conversationIdFromUrl(tab.url) !== requested.conversationId
  ) {
    throw new ExtensionOperationError(
      "REBIND_CONVERSATION_MISMATCH",
      "The selected tab does not show the requested Web provider conversation.",
    );
  }
  if (payload.focus === true) await focusTab(tab);
  const ready = await waitForContentScript(tab.id, 30_000, true);
  await persistBoundTab(tab, { ...requested, documentId: ready.documentId });
  return getSessionInfo();
}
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
    reservedState = await store.reserveDelivery(message.requestId);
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
    if (!result?.ok) {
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
    } else if (["MANUAL_INTERVENTION_DETECTED", "PLAIN_PROMPT_MISMATCH", "TURN_BINDING_CHANGED"].includes(error.code)) {
      await store.update({ bindingStatus: "AMBIGUOUS" });
    }
    const failure = errorPayload(error);
    failure.details = { ...(failure.details && typeof failure.details === "object" ? failure.details : {}),
      dispatchStatus: browserDispatchStarted ? "STARTED_UNCONFIRMED" : "NOT_DISPATCHED", browserDispatchStarted };
    send({ type: "web.prompt.error", requestId: message.requestId, payload: failure });
  } finally {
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
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === "agent.captureAssistantResponse") {
    void (async () => {
      const state = await store.read();
      const request = message.payload ?? {};
      if (!authenticated || typeof _sender.documentId !== "string" || _sender.frameId !== 0
        || !Number.isSafeInteger(_sender.tab?.id) || _sender.tab.id !== state.tabId
        || message.requestId !== state.currentDeliveryId || request.turnId !== state.currentDeliveryId
        || request.runId !== state.lastBoundRunId || request.documentId !== state.documentId
        || typeof request.pageUrl !== "string" || typeof request.assistantMessageId !== "string") {
        return { status:"RESPONSE_COPY_BINDING_INVALID" };
      }
      const tab = await chrome.tabs.get(_sender.tab.id).catch(() => null);
      let origin = null;
      try { origin = new URL(request.pageUrl).origin; } catch {}
      if (!tab || tab.pendingUrl || tab.url !== request.pageUrl
        || !["https://chatgpt.com", "https://claude.ai"].includes(origin)) return { status:"TAB_CHANGED" };
      const results = await chrome.scripting.executeScript({
        target:{ tabId:tab.id, documentIds:[_sender.documentId] }, world:"MAIN",
        func:captureAssistantResponseCopy, args:[request, request.pageUrl],
      });
      const captured = results.find(item => item.frameId === 0 && item.documentId === _sender.documentId)?.result;
      const latest = await chrome.tabs.get(tab.id).catch(() => null);
      if (!latest || latest.url !== request.pageUrl || latest.pendingUrl || !captured) return { status:"TAB_CHANGED" };
      return captured;
    })().then(sendResponse, error => sendResponse({ status:"COPY_CAPTURE_FAILED", code:error?.code ?? "SCRIPT_EXECUTION_FAILED" }));
    return true;
  }
  if (message?.type === "agent.captureChatGPTAttachment") {
    void (async () => {
      const state = await store.read();
      const request = message.payload ?? {};
      if (!authenticated || message.requestId !== request.turnId
        || request.turnId !== state.currentDeliveryId || request.runId !== state.lastBoundRunId
        || request.documentId !== state.documentId || _sender.tab?.id !== state.tabId || _sender.frameId !== 0) {
        return { source:"CHATGPT_MESSAGE_DOWNLOAD", status:"UNAVAILABLE", code:"ATTACHMENT_DELIVERY_BINDING_INVALID",
          turnId:request.turnId ?? null, conversationId:request.conversationId ?? null,
          userMessageId:request.userMessageId ?? null, fileName:request.fileName ?? null };
      }
      return captureExactMessageAttachment(chrome, request, _sender);
    })().then(sendResponse, () => sendResponse({ source:"CHATGPT_MESSAGE_DOWNLOAD", status:"UNAVAILABLE",
      code:"ATTACHMENT_DOWNLOAD_RELAY_FAILED", turnId:message.payload?.turnId ?? null,
      conversationId:message.payload?.conversationId ?? null, userMessageId:message.payload?.userMessageId ?? null,
      fileName:message.payload?.fileName ?? null }));
    return true;
  }
  if (message?.type === "agent.decision-evidence") {
    void decisionEvidence.record(message, _sender).then(sendResponse, () => sendResponse({ status:"FAILED", code:"EVIDENCE_RELAY_FAILED" })); return true;
  }
  if (message?.type === "agent.progress") {
    if (!authenticated) return false;
    void store.read().then((state) => {
      if (message.requestId !== state.currentDeliveryId) return;
      send({ type: "web.prompt.progress", requestId: message.requestId, payload: message.payload });
    });
    sendResponse({ ok: true });
    return false;
  }
  if (message?.type === "agent.manualIntervention") {
    void store.read().then(async state => {
      if (message.requestId !== state.currentDeliveryId || _sender.tab?.id !== state.tabId
        || _sender.frameId !== 0 || message.payload?.documentId !== state.documentId) return;
      await store.updateIf({ currentDeliveryId: state.currentDeliveryId, documentId: state.documentId, tabId: state.tabId },
        { bindingStatus: "AMBIGUOUS", bindingError: `${message.payload.code}: ${message.payload.message}` });
      if (authenticated) send({ type: "web.manual-intervention", requestId: message.requestId, payload: message.payload });
      broadcastPopupState();
    }).catch(() => {});
    sendResponse({ ok: true });
    return false;
  }
  if (message?.type === "bridge.getState") {
    void Promise.all([connectionState(), store.read()])
      .then(([state, stored]) => sendResponse({
        ok: true,
        state,
        config: {
          controllerUrl: stored.controllerUrl,
          sharedSecret: "",
          hasSharedSecret: Boolean(stored.sharedSecret),
        },
      }));
    return true;
  }
  if (message?.type === "bridge.saveConfig") {
    void (async () => {
      const current = await store.read();
      const controllerUrl = validateLocalControllerUrl(String(message.payload?.controllerUrl || "").trim());
      const submittedSecret = String(message.payload?.sharedSecret || "").trim();
      const sharedSecret = submittedSecret || current.sharedSecret;
      try {
        assertStrongExtensionSharedSecret(sharedSecret);
      } catch {
        throw new ExtensionOperationError(
          "SHARED_SECRET_INVALID",
          "The shared secret must contain at least 32 UTF-8 bytes.",
        );
      }
      await store.update({ controllerUrl, sharedSecret });
      await connect({ explicit:true });
      sendResponse({ ok: true });
    })().catch((error) => {agentDiagnostics.failure(error,"CONFIG");sendResponse({ ok: false, error: error.message });});
    return true;
  }
  if (message?.type === "bridge.reconnect") {
    void connect({ explicit:true }).then(() => sendResponse({ ok: true })).catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }
  if (["bridge.inspectTabs", "bridge.openInspectedTab", "bridge.openPreparationTab", "bridge.inspectDelivery", "bridge.discardOrphanDelivery", "bridge.selectDelivery", "bridge.openDelivery", "bridge.openController", "bridge.openPairing"].includes(message?.type)) {
    void (async () => {
      if (message.type === "bridge.openPairing") { const state = await store.read(), url = new URL(validateLocalControllerUrl(state.controllerUrl));
        url.protocol = "http:"; url.pathname = "/extension-pairing.html"; url.search = ""; url.hash = ""; return chrome.tabs.create({ url: url.toString() }); }
      if (["bridge.openPreparationTab", "bridge.inspectTabs"].includes(message.type)) return message.type === "bridge.inspectTabs" ? inspectChatGptTabs(chrome.tabs) : deliveryReview.openPreparationTab(message.payload);
      if (message.type === "bridge.openInspectedTab") return openInspectedChatGptTab(chrome.tabs, message.payload, chrome.windows);
      if (message.type === "bridge.inspectDelivery") return deliveryReview.inspect();
      if (message.type === "bridge.discardOrphanDelivery") return deliveryReview.discardOrphan(message.payload);
      if (message.type === "bridge.openDelivery") return deliveryReview.openConversation(message.payload);
      if (message.type === "bridge.selectDelivery") return deliveryReview.selectScope(message.payload);
      return deliveryReview.openController(message.payload ?? null);
    })().then(result => sendResponse({ ok: true, result })).catch(error => sendResponse({ ok: false, error: error.message, code: error.code }));
    return true;
  }
  if (message?.type === "bridge.clearLegacyTestDelivery") {
    void clearLegacyTestDelivery({ store, turnGate, broadcastPopupState })
      .then(() => sendResponse({ ok: true }))
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }
  return false;
});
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
