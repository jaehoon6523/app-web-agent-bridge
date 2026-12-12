import { createCoalescedTask } from "./runtime/coalesced-task.js";
import { assertStrongExtensionSharedSecret } from "./runtime/hmac.js";
import { validateLocalControllerUrl } from "./runtime/conversation.js";
import { ensureExtensionIdentity } from "./runtime/storage.js";
import { clearLegacyTestDelivery } from "./runtime/legacy-cleanup.js";
import { inspectChatGptTabs, openInspectedChatGptTab } from "./runtime/tab-diagnostics.js";

export function createControllerConnection({
  store, turnGate, reconnect, agentDiagnostics, broadcastPopupState, handleControllerMessage,
  decisionEvidence, send, connectionState, deliveryReview, ExtensionOperationError, openController, connection,
}) {
  const connect = createCoalescedTask(async ({ explicit = false } = {}) => {
    if (connection.controllerSwitching) return;
    const configRevision = connection.controllerConfigRevision;
    if (!explicit && connection.socket) return;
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
      connection.lastError = error.message;agentDiagnostics.failure(error,"CONFIG");
      broadcastPopupState();
      return;
    }
    if (connection.controllerSwitching || configRevision !== connection.controllerConfigRevision) return;
    const previousSocket = connection.socket;
    connection.socket = null;
    connection.authenticated = false;
    connection.pendingChallengeId = null;
    connection.handledChallengeIds = new Set();
    try {
      previousSocket?.close(1000, "Reconnecting");
    } catch {
    }
    const nextSocket = new WebSocket(controllerUrl);
    connection.socket = nextSocket;
    broadcastPopupState();
    nextSocket.addEventListener("open", () => {
      if (connection.socket !== nextSocket) return;
      // No identity or state is sent until the controller challenge is connection.authenticated.
      broadcastPopupState();
    });
    nextSocket.addEventListener("message", (event) => {
      if (connection.socket !== nextSocket || connection.controllerSwitching) return;
      connection.controllerMessagesInFlight += 1;
      void handleControllerMessage(event.data).finally(() => { connection.controllerMessagesInFlight -= 1; });
    });
    nextSocket.addEventListener("close", (event) => {
      if (connection.socket !== nextSocket) return;
      if (connection.reloadReservation) {
        turnGate.release(connection.reloadReservation.held);
        connection.reloadReservation = null;
      }
      connection.socket = null;
      connection.authenticated = false;
      connection.pendingChallengeId = null;
      if (event.code !== 1000) agentDiagnostics.failure({code:event.code === 4409 ? "AUTHENTICATED_EXTENSION_ALREADY_CONNECTED" : "WEB_SOCKET_CLOSED"},"CONNECT",event.code);connection.lastError = event.code === 4409
        ? "컨트롤러에 이미 인증된 확장이 연결되어 있습니다 (4409). 다른 Chrome 프로필·브라우저·중복 설치를 확인한 후 Reconnect를 누르세요. 자동 재접속을 중단했습니다."
        : connection.lastError ?? (event.code === 1000 ? null
          : `Controller disconnected (${event.code}${event.reason ? `: ${event.reason}` : ""}).`);
      broadcastPopupState();
      if (event.code === 4403 && connection.lastError?.includes("AUTH_IDENTITY_MISMATCH")) reconnect.schedulePairing(); else reconnect.schedule(event.code);
    });
    nextSocket.addEventListener("error", () => {
      if (connection.socket !== nextSocket) return;
      connection.lastError ??= "Could not connect to the local controller.";agentDiagnostics.failure({code:"WEB_SOCKET_ERROR"},"CONNECT");
      broadcastPopupState();
    });
  });
  function registerMessages() {
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === "agent.decision-evidence") {
      void decisionEvidence.record(message, _sender).then(sendResponse, () => sendResponse({ status:"FAILED", code:"EVIDENCE_RELAY_FAILED" })); return true;
    }
    if (message?.type === "agent.progress") {
      if (!connection.authenticated) return false;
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
        if (connection.authenticated) send({ type: "web.manual-intervention", requestId: message.requestId, payload: message.payload });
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
        const controllerUrl = validateLocalControllerUrl(String(message.payload?.controllerUrl || "").trim());
        const submittedSecret = String(message.payload?.sharedSecret || "").trim();
        if (connection.controllerMessagesInFlight || connection.controllerSwitching) {
          throw new ExtensionOperationError("WEB_SESSION_BUSY", "Wait for the current controller operation to finish.");
        }
        const held = turnGate.reserve("controller-config");
        connection.controllerSwitching = true;
        try {
          await store.selectController(controllerUrl, submittedSecret);
          connection.controllerConfigRevision += 1;
          const previousSocket = connection.socket;
          connection.socket = null;
          connection.authenticated = false;
          connection.lastDeliveryEvidence = null;
          connection.lastError = null;
          previousSocket?.close(1000, "Controller configuration changed");
        } finally {
          connection.controllerSwitching = false;
          turnGate.release(held);
        }
        await connect({ explicit:true });
        sendResponse({ ok: true });
      })().catch((error) => {agentDiagnostics.failure(error,"CONFIG");sendResponse({ ok: false, error: error.message, code: error.code });});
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
        return openController(message);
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
  }
  return { connect, registerMessages };
}
