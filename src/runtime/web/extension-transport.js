import { EventEmitter } from "node:events";
import { WebExtensionAuthenticator } from "./auth.js";
import { createWebSessionBinding, validateWebSessionBinding } from "./binding.js";
import { safeParseExtensionJson, socketIsOpen } from "./session-support.js";
import { WEB_BRIDGE_PROTOCOL_VERSION, WebAuthenticationState, WebProtocolError, assertProtocolEnvelope } from "./protocol.js";
// Authenticated transport only. AgentSession lifecycle semantics are provided by
// WebSessionAdapter rather than being inferred from socket state.
export class WebExtensionTransport extends EventEmitter {
  #authentication = null;
  #authenticationState = WebAuthenticationState.DISCONNECTED;
  #authenticator;
  #binding = null;
  #socket = null;
  #lastExtensionActivity = null;
  #activityTimer = null;
  #now;
  #staleAfterMs;
  constructor(authenticationOptions = {}, { now = Date.now, staleAfterMs = 65_000 } = {}) {
    super();
    this.#authenticator = new WebExtensionAuthenticator(authenticationOptions);
    this.#now = now;
    this.#staleAfterMs = staleAfterMs;
  }
  get authenticated() {
    return this.#authenticationState === WebAuthenticationState.AUTHENTICATED;
  }
  get responsive() {
    return this.authenticated && socketIsOpen(this.#socket)
      && this.#lastExtensionActivity !== null
      && this.#now() - this.#lastExtensionActivity <= this.#staleAfterMs;
  }
  get snapshot() {
    return Object.freeze({
      authenticationState: this.#authenticationState,
      authenticated: this.authenticated,
      responsive: this.responsive,
      extensionIdentity: this.#authentication?.extensionIdentity ?? null,
      binding: this.#binding,
      connected: socketIsOpen(this.#socket),
    });
  }
  get pendingPairing() { return this.#authenticator.pendingPairing; }
  acceptPairedIdentity(value) { this.#authenticator.setExpectedIdentity(value); }
  attach(socket) {
    if (!socket || typeof socket.on !== "function" || typeof socket.send !== "function") {
      throw new WebProtocolError("A WebSocket-compatible peer is required", "INVALID_SOCKET");
    }
    if (
      this.#socket
      && this.#socket !== socket
      && this.authenticated
      && socketIsOpen(this.#socket)
      && this.responsive
    ) {
      this.emit("diagnostic", Object.freeze({
        type: "EXTENSION_CONNECTION_REJECTED",
        code: "AUTHENTICATED_EXTENSION_ALREADY_CONNECTED",
      }));
      this.#closeSocket(socket, 4409, "Authenticated extension already connected");
      return;
    }
    if (this.#socket && this.#socket !== socket) {
      const previous = this.#socket;
      if (this.authenticated) {
        this.emit("diagnostic", Object.freeze({ type: "STALE_EXTENSION_CONNECTION_REPLACED" }));
        this.#onClose(previous);
      }
      this.#closeSocket(previous, 4001, "Replaced by a newer extension connection");
    }
    this.#socket = socket;
    this.#clearActivityTimer();
    this.#lastExtensionActivity = null;
    this.#authentication = null;
    this.#authenticationState = WebAuthenticationState.CHALLENGE_SENT;
    socket.on("message", (raw) => this.#onMessage(socket, raw));
    socket.on("close", () => this.#onClose(socket));
    socket.on("error", () => this.emit("diagnostic", Object.freeze({
      type: "WEB_SOCKET_ERROR",
      code: "WEB_SOCKET_ERROR",
    })));
    this.#sendRaw(this.#authenticator.issueChallenge());
    this.emit("state", this.snapshot);
  }
  setBinding(binding) {
    validateWebSessionBinding(binding);
    this.#binding = createWebSessionBinding(binding);
    this.emit("binding", this.#binding);
    return this.#binding;
  }
  send(message) {
    if (!this.authenticated) {
      throw new WebProtocolError(
        "Cannot send an extension command before authentication",
        "EXTENSION_NOT_AUTHENTICATED",
      );
    }
    const envelope = {
      ...structuredClone(message),
      protocolVersion: WEB_BRIDGE_PROTOCOL_VERSION,
    };
    if (typeof envelope.type !== "string" || envelope.type.length === 0) {
      throw new WebProtocolError("Outgoing message type is required", "INVALID_MESSAGE");
    }
    this.#sendRaw(envelope);
  }
  close() {
    this.#clearActivityTimer();
    if (this.#socket) this.#closeSocket(this.#socket, 1000, "Controller closed extension session");
    this.#socket = null;
    this.#lastExtensionActivity = null;
    this.#authentication = null;
    this.#authenticationState = WebAuthenticationState.DISCONNECTED;
    this.emit("state", this.snapshot);
  }
  onEvent(listener) {
    this.on("runtimeEvent", listener);
    return () => this.off("runtimeEvent", listener);
  }
  #onMessage(socket, raw) {
    if (socket !== this.#socket) return;
    let message;
    try {
      message = assertProtocolEnvelope(safeParseExtensionJson(raw));
    } catch (error) {
      this.emit("diagnostic", Object.freeze({
        type: "PROTOCOL_MESSAGE_IGNORED",
        code: error.code || "INVALID_MESSAGE",
      }));
      return;
    }
    if (!this.authenticated) {
      if (message.type !== "extension.auth.response") {
        this.emit("diagnostic", Object.freeze({
          type: "UNAUTHENTICATED_MESSAGE_IGNORED",
          messageType: message.type,
        }));
        return;
      }
      this.#authenticate(socket, message);
      return;
    }

    this.#lastExtensionActivity = this.#now();
    this.#scheduleActivityCheck();

    if (message.type === "extension.auth.response") {
      this.emit("diagnostic", Object.freeze({
        type: "AUTH_REPLAY_IGNORED",
        messageType: message.type,
      }));
      return;
    }

    this.emit("message", message);
    this.emit("diagnostic", Object.freeze({
      type: "WEB_EXTENSION_MESSAGE",
      messageType: message.type,
      requestId: typeof message.requestId === "string" ? message.requestId : null,
    }));
  }

  #authenticate(socket, message) {
    try {
      this.#authentication = this.#authenticator.verifyResponse(message);
      this.#authenticationState = WebAuthenticationState.AUTHENTICATED;
      this.#lastExtensionActivity = this.#now();
      this.#scheduleActivityCheck();
      this.#sendRaw({
        type: "controller.auth.accepted",
        protocolVersion: WEB_BRIDGE_PROTOCOL_VERSION,
        challengeId: this.#authentication.challengeId,
      });
      this.emit("authenticated", this.snapshot);
      this.emit("state", this.snapshot);
    } catch (error) {
      this.#authentication = null;
      this.#authenticationState = WebAuthenticationState.REJECTED;
      if (socketIsOpen(socket)) {
        socket.send(JSON.stringify({
          type: "controller.auth.rejected",
          protocolVersion: WEB_BRIDGE_PROTOCOL_VERSION,
          code: error.code || "AUTHENTICATION_FAILED",
        }));
      }
      this.emit("diagnostic", Object.freeze({
        type: "AUTHENTICATION_REJECTED",
        code: error.code || "AUTHENTICATION_FAILED",
      }));
      this.emit("state", this.snapshot);
      this.#closeSocket(socket, 4403, "Extension authentication rejected");
    }
  }

  #onClose(socket) {
    if (socket !== this.#socket) return;
    this.#clearActivityTimer();
    this.#socket = null;
    this.#lastExtensionActivity = null;
    this.#authentication = null;
    this.#authenticationState = WebAuthenticationState.DISCONNECTED;
    this.emit("runtimeEvent", Object.freeze({
      type: "SESSION_DISCONNECTED",
      occurredAt: new Date().toISOString(),
      sessionId: this.#binding?.sessionId ?? null,
      turnId: null,
      payload: Object.freeze({ reason: "WEB_SOCKET_CLOSED" }),
    }));
    this.emit("state", this.snapshot);
  }

  #clearActivityTimer() {
    if (this.#activityTimer) clearTimeout(this.#activityTimer);
    this.#activityTimer = null;
  }

  #scheduleActivityCheck() {
    this.#clearActivityTimer();
    if (!this.authenticated || !this.#socket) return;
    this.#activityTimer = setTimeout(() => this.expireStaleConnection(), this.#staleAfterMs + 1);
    this.#activityTimer.unref?.();
  }

  // A dead peer can leave its WebSocket OPEN indefinitely. Closing it also
  // lets the extension's reconnect handler establish a fresh authenticated peer.
  expireStaleConnection() {
    if (!this.#socket || !this.authenticated || this.#lastExtensionActivity === null) return false;
    if (this.responsive) {
      this.#scheduleActivityCheck();
      return false;
    }
    const staleSocket = this.#socket;
    this.emit("diagnostic", Object.freeze({ type: "STALE_EXTENSION_CONNECTION_CLOSED" }));
    this.#onClose(staleSocket);
    this.#closeSocket(staleSocket, 4001, "Extension heartbeat expired");
    return true;
  }

  #sendRaw(message) {
    if (!socketIsOpen(this.#socket)) {
      throw new WebProtocolError("Extension socket is not open", "EXTENSION_DISCONNECTED");
    }
    this.#socket.send(JSON.stringify(message));
  }

  #closeSocket(socket, code, reason) {
    try {
      socket.close(code, reason);
    } catch {
      // The state transition remains fail-closed even if the peer already disappeared.
    }
  }
}
