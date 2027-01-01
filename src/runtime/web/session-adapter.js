import { requestCandidateFocus, traceTabFocus, webMessageError } from "./tab-focus-request.js";
export { WebExtensionTransport };
import { WebExtensionTransport } from "./extension-transport.js";
import { EventEmitter } from "node:events";
import { createHash, randomUUID } from "node:crypto";
import { validateRuntimeEventType } from "../runtime-events.js";
import { createWebSessionBinding, validateWebSessionBinding } from "./binding.js";
import { inspectDeliveryRequest, markReconcileDiagnostic } from "./delivery-inspection.js";
import { parseFinalControllerPacket } from "./controller-packet.js";
import { assertDeliveryDiscardResponse, assertWebSessionProviderBinding, resolveWebSessionProvider } from "./session-support.js";
import { WebBindingStatus, WebCompletionConfidence, WebProtocolError } from "./protocol.js";
/** @typedef {{httpRequestId:string, extensionRequestId:string|null, extensionRequestType:"web.delivery.inspect"|"web.delivery.inspect-pinned-root", sendOutcome:"NOT_ATTEMPTED"|"CALLING"|"CALL_RETURNED"|"CALL_THROWN", failureBoundary:"TIMEOUT"|"CONNECTION_CLOSED"|"SEND_FAILURE"|"EXTENSION_ERROR_RESPONSE"|"INSPECTION_VALIDATION"|"INSPECTION_PRE_DISPATCH"|"UNKNOWN", responseType:string|null, extensionErrorCode:string|null}} ReconcileReceiptDiagnostics */
/**
 * @typedef {object} WebSessionBindingValue
 * @property {string} sessionId
 * @property {string} runId
 * @property {number | null} tabId
 * @property {string | null} documentId
 * @property {number | null} frameId
 * @property {number | null} windowId
 * @property {string | null} conversationUrl
 * @property {string | null} conversationId
 * @property {string | null} title
 * @property {string | null} lastObservedUserMessageId
 * @property {string | null} lastObservedAssistantMessageId
 * @property {string} bindingStatus
 */
const AMBIGUOUS_WEB_TURN_CODES = new Set([
  "WEB_TURN_AMBIGUOUS",
  "MANUAL_INTERVENTION_DETECTED",
  "PLAIN_PROMPT_MISMATCH",
]);
const SESSION_INVALIDATING_CODES = new Set([
  "MANUAL_INTERVENTION_DETECTED",
  "PLAIN_PROMPT_MISMATCH",
  "SESSION_AUTH_REQUIRED",
  "AUTH_REQUIRED",
  "WEB_SESSION_BINDING_MISSING",
  "WEB_SESSION_BINDING_MISMATCH",
  "WEB_DOCUMENT_CHANGED",
  "WEB_SUCCESS_TRACE_MISMATCH",
]);
export class WebSessionAdapter {
  #activeTurnId = null;
  #ambiguousTurnId = null;
  #events = new EventEmitter();
  #interrupts = new Map();
  #pending = new Map();
  #provider;
  #responseTimeoutMs;
  #ready = false;
  #sessionOperation = null;
  #transport;
  #closed = false;
  #messageListener = message => this.#onMessage(message);
  #runtimeListener = event => this.#handleTransportRuntimeEvent(event);
  #diagnosticListener = event => this.#events.emit("diagnostic", event);

  #assertOpen() {
    if (this.#closed) throw new WebProtocolError("Web session closed", "EXTENSION_DISCONNECTED");
  }

  /**
   * @param {{transport?: WebExtensionTransport, provider?: string, responseTimeoutMs?: number, parseResponse?: Function}} [options]
   */
  constructor({ transport, provider = "CHATGPT_WEB", responseTimeoutMs = 300_000, parseResponse = parseFinalControllerPacket } = {}) {
    if (!(transport instanceof WebExtensionTransport)) {
      throw new WebProtocolError(
        "WebSessionAdapter requires a WebExtensionTransport",
        "INVALID_WEB_TRANSPORT",
      );
    }
    const sessionProvider = resolveWebSessionProvider(provider);
    if (!Number.isSafeInteger(responseTimeoutMs) || responseTimeoutMs < 1) {
      throw new WebProtocolError("responseTimeoutMs must be positive", "INVALID_WEB_ADAPTER_CONFIG");
    }
    this.#provider = sessionProvider;
    this.#transport = transport;
    this.#responseTimeoutMs = responseTimeoutMs;
    if (typeof parseResponse !== "function") throw new TypeError("Controller response parser is required.");
    this.#parseResponse = parseResponse;
    transport.on("message", this.#messageListener);
    transport.on("runtimeEvent", this.#runtimeListener);
    transport.on("diagnostic", this.#diagnosticListener);
  }

  #parseResponse;

  get actor() {
    return "CHATGPT_WEB_AGENT";
  }

  get runtimeIdentity() {
    return Object.freeze({
      actor:this.actor,
      provider:this.#provider,
      providerEvidence:"ADAPTER_IMPLEMENTATION",
      model:null,
      modelEvidence:"UNOBSERVED",
    });
  }

  get activeTurnId() {
    return this.#activeTurnId;
  }

  // The durable external identity is the exact Web provider conversation, never a
  // transient browser tab id or an extension socket.
  get externalSessionId() {
    return this.#transport.snapshot.binding?.conversationId ?? null;
  }

  /** @param {{binding?: WebSessionBindingValue, focus?: boolean}} [input] */
  async start({ binding, focus = false } = {}) {
    validateWebSessionBinding(binding); assertWebSessionProviderBinding(binding, this.#provider);
    if (!this.#transport.authenticated) {
      throw new WebProtocolError("Web extension is not authenticated", "EXTENSION_NOT_AUTHENTICATED");
    }
    if (binding.bindingStatus !== "BOUND" || binding.tabId === null) {
      throw new WebProtocolError(
        "Starting a Web session requires an explicit exact tab binding",
        "EXPLICIT_REBIND_REQUIRED",
      );
    }
    this.#beginSessionOperation("START");
    this.#ready = false;
    try {
      const message = await this.#request({
        type: "web.session.rebind",
        payload: this.#bindingPayload(binding, { tabId: binding.tabId, focus }),
      }, new Set(["web.session.ready", "web.session.error"]), 60_000);
      if (message.type === "web.session.error") throw this.#messageError(message);
      this.#acceptReturnedBinding(message.payload?.session, { expectedBinding: binding });
      this.#ready = true;
      this.#emitRuntimeEvent(this.#runtimeEvent("SESSION_READY", null, {
        binding: this.#transport.snapshot.binding,
        resumed: false,
      }));
      return this.#transport.snapshot.binding;
    } catch (error) {
      this.#ready = false;
      throw error;
    } finally {
      this.#sessionOperation = null;
    }
  }

  /** @param {{binding?: WebSessionBindingValue, focus?: boolean, createNewConversation?: boolean, criticWindow?: object, clearFreshComposer?: boolean, onFreshComposer?: (outcome: string) => void, openSavedConversation?: boolean, sourcePreparationSessionId?: string}} [input] */
  async resume({ binding, focus = false, createNewConversation = false, criticWindow, clearFreshComposer = false, onFreshComposer, openSavedConversation = false, sourcePreparationSessionId } = {}) {
    validateWebSessionBinding(binding); assertWebSessionProviderBinding(binding, this.#provider);
    if (!this.#transport.authenticated) {
      throw new WebProtocolError("Web extension is not authenticated", "EXTENSION_NOT_AUTHENTICATED");
    }
    const conversationBootstrap = binding.conversationUrl === null && binding.conversationId === null;
    if ((!binding.conversationUrl || !binding.conversationId) && !conversationBootstrap) {
      throw new WebProtocolError(
        "Resuming a Web session requires an exact conversation binding",
        "EXPLICIT_REBIND_REQUIRED",
      );
    }
    const previousAmbiguous = this.#ambiguousTurnId;
    const previousBinding = this.#transport.snapshot.binding;
    const freshPlainSession = conversationBootstrap && createNewConversation
      && /^plain_[0-9a-f-]{36}$/u.test(binding.runId)
      && [`web_${binding.runId}_JUDGE`, `web_${binding.runId}_CRITIC`].includes(binding.sessionId)
      && /^plain_turn_[0-9a-f-]{36}$/u.test(previousAmbiguous ?? "")
      && previousBinding?.runId?.startsWith("plain_") && previousBinding.runId !== binding.runId
      && [`web_${previousBinding.runId}_JUDGE`, `web_${previousBinding.runId}_CRITIC`].includes(previousBinding.sessionId);
    this.#beginSessionOperation("RESUME", freshPlainSession);
    this.#ready = false;
    try {
      const message = await this.#request({
        type: "web.session.prepare",
        payload: this.#bindingPayload(binding, {
          focus,
          ...(createNewConversation ? { createNewConversation: true } : {}),
          ...(conversationBootstrap && createNewConversation && Number.isSafeInteger(binding.windowId)
            && binding.windowId >= 0 ? { windowId:binding.windowId } : {}),
          ...(conversationBootstrap && createNewConversation && criticWindow ? {criticWindow} : {}),
          ...(clearFreshComposer ? { clearFreshComposer:true } : {}),
          ...(openSavedConversation ? { openSavedConversation: true } : {}),
          ...(sourcePreparationSessionId ? { sourcePreparationSessionId } : {}),
        }),
      }, new Set(["web.session.ready", "web.session.error"]),
      conversationBootstrap && createNewConversation ? 120_000 : 60_000);
      if (message.type === "web.session.error") throw this.#messageError(message);
      if (freshPlainSession) {
        const observed = await this.inspectDelivery();
        if (this.#ambiguousTurnId !== previousAmbiguous || observed.currentDeliveryId !== null
          || observed.sessionId !== binding.sessionId || observed.runId !== binding.runId
          || observed.tabId !== message.payload?.session?.tabId
          || !observed.scopedDeliveries?.some(slot => slot.deliveryId === previousAmbiguous
            && slot.runId === previousBinding.runId && slot.sessionId === previousBinding.sessionId
            && slot.tabId === previousBinding.tabId && slot.documentId === previousBinding.documentId
            && slot.frameId === previousBinding.frameId && slot.tabId !== observed.tabId)) {
          throw new WebProtocolError("The previous plain delivery was not confirmed in its original scope.", "WEB_TURN_AMBIGUOUS_UNRESOLVED");
        }
      }
      this.#acceptReturnedBinding(message.payload?.session, {
        expectedBinding: binding,
        allowTabRelocation: true,
        allowConversationBootstrap: conversationBootstrap,
      });
      const outcome = message.payload?.freshComposer;
      if (clearFreshComposer && ["CLEARED","ALREADY_EMPTY"].includes(outcome)) onFreshComposer?.(outcome);
      if (freshPlainSession) this.#ambiguousTurnId = null;
      this.#ready = true;
      this.#emitRuntimeEvent(this.#runtimeEvent("SESSION_READY", null, {
        binding: this.#transport.snapshot.binding,
        resumed: true,
      }));
      return this.#transport.snapshot.binding;
    } catch (error) {
      this.#ready = false;
      throw error;
    } finally {
      this.#sessionOperation = null;
    }
  }

  // Preparing a reviewer tab must not replace the transport's active binding.
  async prepareDetachedReviewTab(binding) {
    validateWebSessionBinding(binding);
    assertWebSessionProviderBinding(binding, this.#provider);
    this.#beginSessionOperation("RESUME");
    try {
      const message = await this.#request({
        type:"web.session.prepare",
        payload:this.#bindingPayload(binding, {focus:true,createNewConversation:true,detachedReview:true}),
      }, new Set(["web.session.ready","web.session.error"]), 120_000);
      if (message.type === "web.session.error") throw this.#messageError(message);
      const session = message.payload?.session;
      if (message.payload?.detachedReview !== true || session?.sessionId !== binding.sessionId
        || session.runId !== binding.runId || !Number.isSafeInteger(session.tabId) || !session.documentId) {
        throw new WebProtocolError("Detached reviewer identity changed.", "PLAIN_START_TAB_OWNERSHIP_CHANGED");
      }
      return session;
    } finally {
      this.#sessionOperation = null;
    }
  }

  /** @param {{binding?: WebSessionBindingValue, tabId?: number, focus?: boolean}} [input] */
  async rebind({ binding, tabId, focus = false } = {}) {
    validateWebSessionBinding(binding); assertWebSessionProviderBinding(binding, this.#provider);
    if (!this.#transport.authenticated) {
      throw new WebProtocolError("Web extension is not authenticated", "EXTENSION_NOT_AUTHENTICATED");
    }
    if (!Number.isSafeInteger(tabId) || tabId < 0) {
      throw new WebProtocolError("Explicit rebind requires a selected tab ID", "REBIND_TAB_REQUIRED");
    }
    const conversationBootstrap = binding.conversationUrl === null && binding.conversationId === null;
    this.#beginSessionOperation("REBIND");
    this.#ready = false;
    try {
      const message = await this.#request({
        type: "web.session.rebind",
        payload: this.#bindingPayload(binding, { tabId, focus }),
      }, new Set(["web.session.ready", "web.session.error"]), 60_000);
      if (message.type === "web.session.error") throw this.#messageError(message);
      this.#acceptReturnedBinding(message.payload?.session, {
        expectedBinding: binding,
        allowTabRelocation: true,
        allowConversationBootstrap: conversationBootstrap,
      });
      this.#ready = true;
      this.#emitRuntimeEvent(this.#runtimeEvent("SESSION_READY", null, {
        binding: this.#transport.snapshot.binding,
        resumed: true,
        rebound: true,
      }));
      return this.#transport.snapshot.binding;
    } catch (error) {
      this.#ready = false;
      throw error;
    } finally {
      this.#sessionOperation = null;
    }
  }

  async inspect() {
    return Object.freeze({
      ...this.#transport.snapshot,
      sessionReady: this.#ready,
      ambiguousTurnId: this.#ambiguousTurnId,
    });
  }

  /**
   * @param {{
   *   turnId?: string,
   *   controllerMessageId?: string,
   *   runId?: string,
   *   text?: string,
   *   plainText?: boolean,
   *   sentPrefix?: string,
   *   promptApprovals?: Array<{reviewId:string,scope:string,sha256:string,utf8Bytes:number}>,
   *   reuseDraft?: {turnId:string,tabId:number,documentId:string,sha256:string,utf8Bytes:number,observedAt:number},
   *   reviewRange?: {start:number,end:number},
   *   attachment?: {fileName:string,mimeType:string,utf8Bytes:number,sha256:string,base64:string,instructions?:{fileName:string,mimeType:string,utf8Bytes:number,sha256:string,base64:string}},
   *   timeoutMs?: number,
   *   stableMs?: number, preparationVersion?: number,
   *   parseResponse?: Function
   * }} [input]
   */
  async submitTurn({
    turnId,
    controllerMessageId,
    runId,
    text,
    plainText = false, reviewRange, reuseDraft, promptApprovals, sentPrefix,
    attachment,
    timeoutMs = this.#responseTimeoutMs,
    stableMs, preparationVersion,
    parseResponse = this.#parseResponse,
  } = {}) {
    let binding;
    try {
      this.#assertNoAmbiguousTurn();
      if (!this.#ready) {
        throw new WebProtocolError("Web session has not been confirmed ready", "WEB_SESSION_NOT_READY");
      }
      binding = this.#transport.snapshot.binding;
      if (!binding || !["BOUND", "ROOT_READY"].includes(binding.bindingStatus)) {
        throw new WebProtocolError("Web session requires exact binding", "NEEDS_REBIND");
      }
      if (runId !== binding.runId) {
        throw new WebProtocolError("Turn run ID does not match Web session", "DELIVERY_BINDING_MISMATCH");
      }
      if (typeof turnId !== "string" || !turnId || typeof controllerMessageId !== "string" || !controllerMessageId) {
        throw new WebProtocolError("turnId and controllerMessageId are required", "INVALID_WEB_TURN");
      }
      if (typeof text !== "string" || !text.trim()) {
        throw new WebProtocolError("Web turn text must be non-empty", "INVALID_WEB_TURN");
      }
      if (attachment !== undefined) {
        const bytes = Buffer.from(attachment?.base64 ?? "", "base64");
        if (!plainText || attachment.fileName !== "review.diff" || attachment.mimeType !== "text/x-diff"
          || !Number.isSafeInteger(attachment.utf8Bytes) || attachment.utf8Bytes < 1 || attachment.utf8Bytes > 1_048_576
          || !/^[a-f0-9]{64}$/u.test(attachment.sha256 ?? "") || bytes.length !== attachment.utf8Bytes
          || bytes.toString("base64") !== attachment.base64
          || createHash("sha256").update(bytes).digest("hex") !== attachment.sha256) {
          throw new WebProtocolError("Review file attachment is invalid", "INVALID_WEB_ATTACHMENT");
        }
        const instructions = attachment.instructions;
        if (instructions !== undefined) {
          const content = Buffer.from(instructions?.base64 ?? "", "base64");
          if (instructions?.fileName !== "review-instructions.txt" || instructions.mimeType !== "text/plain"
            || content.length < 1 || content.length > 131_072 || content.length !== instructions.utf8Bytes
            || content.toString("base64") !== instructions.base64
            || createHash("sha256").update(content).digest("hex") !== instructions.sha256) {
            throw new WebProtocolError("Review instructions attachment is invalid", "INVALID_WEB_ATTACHMENT");
          }
        }
      }
      if (this.#activeTurnId !== null) {
        throw new WebProtocolError("Another Web turn is already active", "WEB_SESSION_BUSY");
      }
    } catch (error) {
      // Only local validation proves this request never reached the transport.
      if (error instanceof WebProtocolError) error.details = { ...error.details, browserDispatchStarted:false };
      throw error;
    }

    let response;
    try {
      response = this.#request({
        type: plainText ? "web.prompt.plain" : "web.prompt",
        requestId: turnId,
        payload: {
          controllerMessageId,
          runId,
          sessionId: binding.sessionId,
          text,
          ...(reuseDraft ? {reuseDraft} : {}),
          ...(sentPrefix ? {sentPrefix} : {}),
          ...(promptApprovals?.length ? {promptApprovals} : {}),
          ...(plainText && reviewRange ? { reviewRange } : {}),
          ...(attachment ? { attachment } : {}),
          timeoutMs, ...(Number.isSafeInteger(stableMs) ? { stableMs } : {}),
          ...(Number.isSafeInteger(preparationVersion) ? { preparationVersion } : {}),
        },
      }, new Set(["web.prompt.result", "web.prompt.error", "web.prompt.cancelled"]), timeoutMs + 15_000, turnId);
    } catch (error) {
      // A command that never reached the authenticated transport is not a started turn.
      throw error;
    }

    this.#activeTurnId = turnId;
    this.#emitRuntimeEvent(this.#runtimeEvent("TURN_STARTED", turnId, {
      controllerMessageId,
    }));
    const completion = this.#completeTurn(turnId, response, parseResponse, binding);
    return Object.freeze({ turnId, completion });
  }

  async #completeTurn(turnId, response, parseResponse, expected) {
    try {
      const message = await response;
      if (message.type === "web.prompt.error") {
        const error = this.#messageError(message);
        if (error.code === "PLAIN_PROMPT_MISMATCH") Object.assign(error,{queryCopy:message.payload.queryCopy,
          queryObservation:message.payload.queryObservation});
        throw error;
      }
      if (message.type === "web.prompt.cancelled") {
        throw new WebProtocolError("Web turn was interrupted", "TURN_INTERRUPTED");
      }
      const confidence = message.payload?.confidence;
      if (
        ![
          WebCompletionConfidence.CONFIRMED_BY_UI_STATE,
          WebCompletionConfidence.HEURISTIC,
        ].includes(confidence)
        || typeof message.payload?.text !== "string"
        || !message.payload.text.trim()
      ) {
        throw new WebProtocolError("Web result is not safe for automatic relay", "AMBIGUOUS_COMPLETION");
      }
      const returned = message.payload?.session;
      const trace = message.payload?.trace;
      const bootstrap = expected?.bindingStatus === "ROOT_READY" && expected?.conversationId === null;
      if (!trace || trace.requestId !== turnId || trace.actionId !== turnId || trace.result !== "success"
        || trace.tabId !== returned?.tabId
        || trace.bindingId !== `${returned?.sessionId}:${returned?.runId}`
        || trace.documentId !== returned?.documentId
        || trace.frameId !== returned?.frameId
        || trace.documentId !== message.payload?.evidence?.documentId
        || trace.frameId !== message.payload?.evidence?.frameId) {
        throw new WebProtocolError("Web success trace does not match the dispatched document and action", "WEB_SUCCESS_TRACE_MISMATCH");
      }
      if (bootstrap && (returned?.bindingStatus !== "BOUND" || !returned?.conversationId
        || message.payload?.evidence?.conversationUrl !== returned?.conversationUrl
        || message.payload?.evidence?.conversationId !== returned?.conversationId
        || !message.payload?.evidence?.userMessageId || !message.payload?.evidence?.assistantMessageId)) {
        throw new WebProtocolError("Bootstrap result lacks an exact observed conversation and message pair", "WEB_SESSION_BINDING_MISMATCH");
      }
      const parsed = parseResponse(message.payload.text);
      this.#acceptReturnedBinding(message.payload?.session, {
        expectedBinding: expected, allowConversationBootstrap: expected?.bindingStatus === "ROOT_READY", allowUserTargetChange: true,
      });
      this.#emitRuntimeEvent(this.#runtimeEvent("TURN_COMPLETED", turnId, {
        confidence,
        packetType: parsed.packet.type ?? null,
        evidence: message.payload.evidence ?? null,
        trace,
      }));
      return Object.freeze({
        turnId,
        text: parsed.body,
        body: parsed.body,
        rawText: message.payload.text,
        packet: parsed.packet,
        packetText: parsed.packetText,
        confidence,
        confidenceReason: message.payload?.confidenceReason ?? null,
        evidence: message.payload.evidence ?? null,
        trace,
        binding: this.#transport.snapshot.binding,
      });
    } catch (error) {
      const ambiguous = AMBIGUOUS_WEB_TURN_CODES.has(error?.code);
      if (this.#failureInvalidatesSession(error)) this.#ready = false;
      this.#emitRuntimeEvent(this.#runtimeEvent(
        error?.code === "TURN_INTERRUPTED" ? "TURN_INTERRUPTED" : "TURN_FAILED",
        turnId,
        {
          code: error?.code || "WEB_EXTENSION_ERROR",
          message: typeof error?.message === "string" && error.message.length > 0
            ? error.message
            : "Web turn failed.",
          ambiguous,
          recoveryRequired: ambiguous,
        },
      ));
      throw error;
    } finally {
      if (this.#activeTurnId === turnId) this.#activeTurnId = null;
    }
  }

  /** @param {{turnId?: string}} [input] */
  async interrupt({ turnId } = {}) {
    this.#assertOpen();
    if (typeof turnId !== "string" || !turnId) {
      throw new WebProtocolError("turnId is required for interrupt", "INVALID_WEB_TURN");
    }
    if (!this.#pending.has(turnId)) {
      throw new WebProtocolError("The requested Web turn is not active", "TURN_NOT_ACTIVE");
    }
    const existing = this.#interrupts.get(turnId);
    if (existing) return existing.promise;
    let resolveInterrupt;
    let rejectInterrupt;
    const promise = new Promise((resolve, reject) => {
      resolveInterrupt = resolve;
      rejectInterrupt = reject;
    });
    const timer = setTimeout(() => {
      this.#interrupts.delete(turnId);
      rejectInterrupt(new WebProtocolError(
        "Web turn interruption was not confirmed",
        "INTERRUPT_NOT_CONFIRMED",
      ));
    }, 15_000);
    this.#interrupts.set(turnId, {
      promise,
      resolve: resolveInterrupt,
      reject: rejectInterrupt,
      timer,
    });
    try {
      this.#transport.send({ type: "web.cancel", requestId: turnId });
    } catch (error) {
      clearTimeout(timer);
      this.#interrupts.delete(turnId);
      rejectInterrupt(error);
    }
    return promise;
  }
  /** @param {{turnId?: string, expected?: {sessionId: string, runId: string, conversationUrl: string, conversationId: string}}} [input] */
  async acknowledgeDelivery({ turnId, expected } = {}) {
    if (typeof turnId !== "string" || !turnId) {
      throw new WebProtocolError("turnId is required for delivery acknowledgement", "INVALID_WEB_TURN");
    }
    const binding = expected ?? this.#transport.snapshot.binding;
    const message = await this.#request({
      type: "web.delivery.ack",
      payload: { sessionId: binding?.sessionId ?? null, ...(expected ? {
        expected: { runId: expected.runId, conversationUrl: expected.conversationUrl, conversationId: expected.conversationId,
          ...(expected.promptApproval ? {promptApproval:expected.promptApproval} : {}) },
      } : {}) },
    }, new Set(["web.delivery.acknowledged", "web.prompt.error"]), 10_000, turnId);
    if (message.type === "web.prompt.error") throw this.#messageError(message);
    if (message.payload?.currentDeliveryId !== null
      || message.payload?.sessionId !== binding?.sessionId
      || message.payload?.runId !== binding?.runId
      || message.payload?.conversationUrl !== binding?.conversationUrl
      || (expected && message.payload?.conversationId !== expected.conversationId)) {
      throw new WebProtocolError("Delivery acknowledgement identity mismatch", "DELIVERY_ACK_MISMATCH");
    }
    return message.payload;
  }
  async recheckTabResponse(expected) {
    this.#beginSessionOperation("PROMOTION_RECHECK", true);
    try {
      const message = await this.#request({ type:"web.delivery.promote-recheck", payload:expected },
        new Set(["web.delivery.promote-rechecked", "web.session.error"]), 30_000);
      if (message.type === "web.session.error") throw this.#messageError(message);
      const value = message.payload;
      const checks = {
        deliveryId:value?.deliveryId === expected?.deliveryId,
        sessionId:value?.sessionId === expected?.sessionId,
        runId:value?.runId === expected?.runId,
        conversationUrl:value?.conversationUrl === expected?.conversationUrl,
        conversationId:value?.conversationId === expected?.conversationId,
        documentId:value?.documentId === expected?.documentId,
        userMessageId:value?.userMessageId === expected?.userMessageId,
        assistantMessageId:value?.assistantMessageId === expected?.assistantMessageId,
        completionSignal:value?.completionSignal === "ASSISTANT_TURN_COMPLETE",
        responseText:typeof value?.responseText === "string" && !!value.responseText.trim(),
        responseSha256:/^[a-f0-9]{64}$/u.test(value?.responseSha256 ?? ""),
      };
      const failedChecks = Object.keys(checks).filter(key => !checks[key]);
      if (failedChecks.length) throw new WebProtocolError("Promotion tab recheck identity is incomplete.",
        "PROMOTION_RESPONSE_MISMATCH", { failedChecks });
      return value;
    } finally { this.#sessionOperation = null; }
  }
  async recordCompletedDelivery(expected) {
    this.#beginSessionOperation("PROMOTION_RECORD_COMPLETED", true);
    try {
      const message = await this.#request({ type:"web.delivery.promote-record-completed", payload:expected },
        new Set(["web.delivery.promoted-recorded", "web.session.error"]), 30_000);
      if (message.type === "web.session.error") throw this.#messageError(message);
      const value = message.payload, completed = value?.completedDelivery;
      const checks = {
        deliveryId:value?.currentDeliveryId === expected?.deliveryId && completed?.turnId === expected?.deliveryId,
        sessionId:value?.sessionId === expected?.sessionId && completed?.binding?.sessionId === expected?.sessionId,
        runId:value?.runId === expected?.runId && completed?.binding?.runId === expected?.runId,
        conversationUrl:value?.conversationUrl === expected?.conversationUrl,
        conversationId:value?.conversationId === expected?.conversationId,
        documentId:value?.documentId === expected?.documentId,
        userMessageId:completed?.evidence?.userMessageId === expected?.userMessageId,
        assistantMessageId:completed?.evidence?.assistantMessageId === expected?.assistantMessageId,
        persisted:completed?.evidence?.decisionEvidence?.status === "PERSISTED"
          && completed.evidence.decisionEvidence.phase === "COMPLETED"
          && completed.evidence.decisionEvidence.deliveryId === expected?.deliveryId,
      };
      const failedChecks = Object.keys(checks).filter(key => !checks[key]);
      if (failedChecks.length) throw new WebProtocolError("Promoted completed delivery was not durably recorded.",
        "PROMOTION_COMPLETION_UNCONFIRMED", { failedChecks });
      return completed;
    } finally { this.#sessionOperation = null; }
  }
  async closePreparationTab(expected) {
    this.#beginSessionOperation("CLOSE_PREPARATION");
    try {
      const message = await this.#request({ type:"web.session.close-preparation", payload:expected },
        new Set(["web.session.preparation-closed", "web.session.error"]), 10_000);
      if (message.type === "web.session.error") throw this.#messageError(message);
      if (message.payload?.status === "CLOSED" && message.payload.tabId === expected.tabId) {
        if (this.#transport.snapshot.binding?.tabId === expected.tabId) this.#ready = false;
        return { status:"CLOSED", tabId:expected.tabId };
      }
      return { status:"SKIPPED", reason:message.payload?.status === "SKIPPED" ? message.payload.reason : "CLOSE_UNCONFIRMED" };
    } finally { this.#sessionOperation = null; }
  }
  async discardDelivery(expected, invalid = false) {
    if (this.#activeTurnId !== null || this.#sessionOperation !== null || this.#pending.size > 0)
      throw new WebProtocolError("A Web session operation is already active", "WEB_SESSION_BUSY");
    if (this.#ambiguousTurnId !== null && this.#ambiguousTurnId !== expected?.currentDeliveryId) this.#assertNoAmbiguousTurn();
    this.#sessionOperation = invalid ? "ABANDON_INVALID" : "DISCARD"; try {
      const message = await this.#request({ type: invalid ? "web.delivery.abandon-invalid" : "web.delivery.discard", payload: expected },
        new Set([invalid ? "web.delivery.invalid-abandoned" : "web.delivery.discarded", "web.session.error"]), 10_000);
      if (message.type === "web.session.error") throw this.#messageError(message);
      assertDeliveryDiscardResponse(message.payload, expected, invalid);
      if (this.#ambiguousTurnId === expected?.currentDeliveryId) this.#ambiguousTurnId = null;
      this.#ready = false; return message.payload;
    } finally { this.#sessionOperation = null; }
  }
  async recoverDelivery(expected) {
    if (this.#activeTurnId !== null || this.#sessionOperation !== null || this.#pending.size > 0) {
      throw new WebProtocolError("A Web session operation is already active", "WEB_SESSION_BUSY");
    }
    if (this.#ambiguousTurnId !== null && this.#ambiguousTurnId !== expected?.currentDeliveryId) this.#assertNoAmbiguousTurn();
    this.#sessionOperation = "RECOVER";
    try {
      const message = await this.#request({ type: "web.delivery.recover", payload: expected },
        new Set(["web.delivery.recovered", "web.session.error"]), 15_000);
      if (message.type === "web.session.error") throw this.#messageError(message);
      if (message.payload?.currentDeliveryId !== expected?.currentDeliveryId
        || message.payload?.sessionId !== expected?.sessionId || message.payload?.runId !== expected?.runId
        || message.payload?.conversationUrl !== expected?.conversationUrl) {
        throw new WebProtocolError("Recovery response identifies a different delivery", "DELIVERY_RECOVERY_MISMATCH");
      }
      this.#ambiguousTurnId = null;
      this.#ready = false;
      return message.payload;
    } finally { this.#sessionOperation = null; }
  }
  async inspectDelivery(options = {}, diagnosticRequestId = null) {
    const binding = this.#transport.snapshot.binding;
    return inspectDeliveryRequest({ binding, activeTurnId:this.#activeTurnId,
      sessionOperation:this.#sessionOperation, pendingCount:this.#pending.size, ambiguousTurnId:this.#ambiguousTurnId,
      runtimeIdentity:this.runtimeIdentity,
      request:(message, types, timeoutMs, explicitRequestId = null, diagnostic = null) => this.#request(
        message, types, timeoutMs, explicitRequestId, diagnostic), messageError:message => this.#messageError(message),
      acceptReturnedBinding:(...args) => {
        if (options.recoverQuery && binding === null && this.#transport.snapshot.binding !== null)
          throw new WebProtocolError("Query owner changed during recovery", "DELIVERY_RECOVERY_MISMATCH");
        this.#acceptReturnedBinding(...args);
      },
      setAmbiguousTurnId:value => { this.#ambiguousTurnId = value; }, setReady:value => { this.#ready = value; } }, options, diagnosticRequestId);
  }

  async confirmDeliveryAcknowledgement({ turnId, sessionId, runId, conversationUrl, conversationId = null }) {
    if (this.#activeTurnId !== null || (this.#ambiguousTurnId !== null && this.#ambiguousTurnId !== turnId)) {
      throw new WebProtocolError("A different Web turn is active.", "DELIVERY_RECOVERY_MISMATCH");
    }
    const observed = await this.inspectDelivery();
    const acknowledged = (observed.acknowledgedDeliveries ?? []).find(item => item.deliveryId === turnId)
      ?? (observed.lastAcknowledgedDelivery?.deliveryId === turnId ? observed.lastAcknowledgedDelivery : null);
    const acknowledgedConversationId = acknowledged?.conversationId ?? (acknowledged?.conversationUrl
      ? this.#provider?.conversationIdFromUrl(acknowledged.conversationUrl) : null);
    if (observed.currentDeliveryId !== null || acknowledged?.sessionId !== sessionId
      || acknowledged.runId !== runId || acknowledged.conversationUrl !== conversationUrl
      || (conversationId && acknowledgedConversationId !== conversationId)) {
      throw new WebProtocolError("Acknowledgement identity is not confirmed.", "DELIVERY_RECOVERY_MISMATCH");
    }
    this.#ambiguousTurnId = null;
  }

  async focusCandidateTab(expected) {
    return requestCandidateFocus(expected, this.#activeTurnId !== null || this.#sessionOperation !== null
      || [...this.#pending.values()].some(entry => entry.requestType === "web.tab.focus"), (message, types, timeout) => this.#request(message, types, timeout));
  }
  async focusDelivery(expected) {
    const message = await this.#request({ type: "web.delivery.focus", payload: expected },
      new Set(["web.delivery.focused", "web.session.error"]), 10_000);
    if (message.type === "web.session.error") throw this.#messageError(message);
  }

  async stopDelivery(expected) {
    const message = await this.#request({ type: "web.delivery.stop", payload: expected },
      new Set(["web.delivery.stopped", "web.session.error"]), 10_000);
    if (message.type === "web.session.error") throw this.#messageError(message);
    const details = message.payload;
    if (details?.currentDeliveryId !== expected?.currentDeliveryId || details?.sessionId !== expected?.sessionId
      || details?.runId !== expected?.runId || details?.observedConversationUrl !== expected?.conversationUrl
      || details?.pageBusy !== false || details?.generating !== false || details?.extensionBusy !== false) {
      throw new WebProtocolError("종료 응답에서 해당 전송의 생성 종료를 확인하지 못했습니다.", "INTERRUPT_NOT_CONFIRMED", details);
    }
    return message.payload;
  }

  async close() {
    if (this.#closed) return;
    this.#closed = true;
    // Only the composition root owns the shared extension connection.
    this.#transport.off("message", this.#messageListener);
    this.#transport.off("runtimeEvent", this.#runtimeListener);
    this.#transport.off("diagnostic", this.#diagnosticListener);
    this.#ready = false;
    for (const entry of this.#pending.values()) {
      entry.cancelTimeout();
      markReconcileDiagnostic(entry.diagnostic, "CONNECTION_CLOSED");
      entry.reject(new WebProtocolError("Web session closed", "EXTENSION_DISCONNECTED"));
    }
    this.#pending.clear();
    this.#activeTurnId = null;
    for (const entry of this.#interrupts.values()) {
      clearTimeout(entry.timer);
      entry.reject(new WebProtocolError("Web session closed", "EXTENSION_DISCONNECTED"));
    }
    this.#interrupts.clear();
  }

  onEvent(listener) {
    if (typeof listener !== "function") throw new TypeError("RuntimeEventListener must be a function");
    this.#events.on("runtimeEvent", listener);
    return () => this.#events.off("runtimeEvent", listener);
  }

  onDiagnostic(listener) {
    if (typeof listener !== "function") throw new TypeError("Diagnostic listener must be a function");
    this.#events.on("diagnostic", listener);
    return () => this.#events.off("diagnostic", listener);
  }

  #bindingPayload(binding, additional = {}) {
    return {
      sessionId: binding.sessionId,
      runId: binding.runId,
      provider: this.runtimeIdentity.provider,
      conversationUrl: binding.conversationUrl,
      conversationId: binding.conversationId,
      ...additional,
    };
  }

  #acceptReturnedBinding(
    value,
    {
      expectedBinding = this.#transport.snapshot.binding,
      allowTabRelocation = false,
      allowConversationBootstrap = false,
      allowUserTargetChange = false,
    } = {},
  ) {
    this.#assertOpen();
    if (!value) {
      throw new WebProtocolError(
        "Web response did not include observed session binding",
        "WEB_SESSION_BINDING_MISSING",
      );
    }
    const current = expectedBinding;
    if (!current) {
      throw new WebProtocolError(
        "A returned Web binding cannot establish unrequested session identity",
        "WEB_SESSION_BINDING_MISMATCH",
      );
    }
    const next = createWebSessionBinding(value); assertWebSessionProviderBinding(next, this.#provider);
    const bootstrap = allowConversationBootstrap
      && (current.conversationUrl === null || current.bindingStatus === "ROOT_READY") && current.conversationId === null;
    for (const key of ["sessionId", "runId", ...(allowUserTargetChange ? [] : ["conversationUrl", "conversationId"])]) {
      if (bootstrap && (key === "conversationUrl" || key === "conversationId")) continue;
      if (next[key] !== current[key]) {
        throw new WebProtocolError(
          `Returned Web binding changed immutable ${key}`,
          "WEB_SESSION_BINDING_MISMATCH",
        );
      }
    }
    if (
      !allowTabRelocation && !allowUserTargetChange
      && (next.tabId !== current.tabId || next.windowId !== current.windowId
        || (!bootstrap && next.documentId !== current.documentId) || next.frameId !== current.frameId)
    ) {
      throw new WebProtocolError(
        "Returned Web binding changed the active tab during a bound operation",
        "WEB_SESSION_BINDING_MISMATCH",
      );
    }
    if (next.bindingStatus !== WebBindingStatus.BOUND && !(bootstrap && next.bindingStatus === "ROOT_READY")) {
      throw new WebProtocolError(
        "Returned Web binding is no longer exact",
        "WEB_SESSION_BINDING_MISMATCH",
      );
    }
    this.#transport.setBinding(next);
  }

  /** @param {ReconcileReceiptDiagnostics|null} diagnostic */
  #request(message, expectedTypes, timeoutMs, explicitRequestId = null, diagnostic = null) {
    this.#assertOpen();
    const requestId = explicitRequestId ?? `web_${randomUUID()}`;
    if (diagnostic) diagnostic.extensionRequestId = requestId;
    if (this.#pending.has(requestId)) {
      throw new WebProtocolError("A Web request with this ID is already pending", "DUPLICATE_WEB_REQUEST");
    }
    let resolveRequest;
    let rejectRequest;
    const promise = new Promise((resolve, reject) => {
      resolveRequest = resolve;
      rejectRequest = reject;
    });
    const idleTimeoutMs = timeoutMs;
    let timer;
    const cancelTimeout = () => clearTimeout(timer);
    const armTimeout = () => {
      cancelTimeout();
      timer = setTimeout(() => {
      this.#pending.delete(requestId);
      traceTabFocus(message, requestId, "timeout");
      if (message.type === "web.prompt" || message.type === "web.prompt.plain") {
        this.#ambiguousTurnId = requestId;
        rejectRequest(new WebProtocolError(
          "Web prompt timed out after submission; its outcome is ambiguous",
          "WEB_TURN_AMBIGUOUS",
          {boundary:"TRANSPORT",reason:"RESPONSE_TIMEOUT",observedAt:new Date().toISOString(),dispatchStatus:"REMOTE_UNKNOWN"},
        ));
        return;
      }
      markReconcileDiagnostic(diagnostic, "TIMEOUT");
      rejectRequest(new WebProtocolError("Web extension response timed out", "WEB_RESPONSE_TIMEOUT"));
      }, idleTimeoutMs);
    };
    armTimeout();
    this.#pending.set(requestId, { resolve:resolveRequest, reject:rejectRequest, expectedTypes,
      requestType:message.type, cancelTimeout, diagnostic, armTimeout, lastProgressDigest:null });
    try {
      traceTabFocus(message, requestId, "dispatch");
      if (diagnostic) diagnostic.sendOutcome = "CALLING";
      this.#transport.send({ ...message, requestId });
      if (diagnostic) diagnostic.sendOutcome = "CALL_RETURNED";
      traceTabFocus(message, requestId, "socket-send-returned");
    } catch (error) {
      if (diagnostic) diagnostic.sendOutcome = "CALL_THROWN";
      markReconcileDiagnostic(diagnostic, "SEND_FAILURE");
      clearTimeout(timer);
      this.#pending.delete(requestId);
      throw error;
    }
    return promise;
  }

  #onMessage(message) {
    if (message.type === "web.prompt.progress") {
      const pending = this.#pending.get(message.requestId);
      const text = typeof message.payload?.text === "string" ? message.payload.text : "";
      const evidence = message.payload?.evidence;
      const stage = message.payload?.stage;
      if (pending && typeof stage?.stage === "string"
        && ["PAGE_READY","ASSOCIATION","COMPLETION","COPY","RESPONSE_ACCESS","EVIDENCE"].includes(stage.stage)
        && Number.isSafeInteger(stage.elapsedMs) && stage.elapsedMs >= 0
        && evidence?.documentId === this.#transport.snapshot.binding?.documentId
        && evidence?.conversationUrl === this.#transport.snapshot.binding?.conversationUrl) {
        const gateSnapshot = stage.gateSnapshot && typeof stage.gateSnapshot === "object" ? stage.gateSnapshot : {};
        this.#emitRuntimeEvent(this.#runtimeEvent("TURN_STAGE", message.requestId, {
          stage:stage.stage, elapsedMs:stage.elapsedMs,
          gateSnapshot:{
            associationStatus:["MATCHED","UNKNOWN","AMBIGUOUS","MANUAL_INTERVENTION_DETECTED"].includes(gateSnapshot.associationStatus)
              ? gateSnapshot.associationStatus : null,
            assistantIdPresent:typeof gateSnapshot.assistantIdPresent === "boolean" ? gateSnapshot.assistantIdPresent : null,
            lastTextLength:Number.isSafeInteger(gateSnapshot.lastTextLength) && gateSnapshot.lastTextLength >= 0
              ? Math.min(gateSnapshot.lastTextLength,10_000_000) : null,
            lastTextChangeAgeMs:Number.isSafeInteger(gateSnapshot.lastTextChangeAgeMs) && gateSnapshot.lastTextChangeAgeMs >= 0
              ? Math.min(gateSnapshot.lastTextChangeAgeMs,86_400_000) : null,
            lastDomMutationAgeMs:Number.isSafeInteger(gateSnapshot.lastDomMutationAgeMs) && gateSnapshot.lastDomMutationAgeMs >= 0
              ? Math.min(gateSnapshot.lastDomMutationAgeMs,86_400_000) : null,
            stableForMs:Number.isSafeInteger(gateSnapshot.stableForMs) && gateSnapshot.stableForMs >= 0
              ? Math.min(gateSnapshot.stableForMs,86_400_000) : null,
            sendButtonState:["ENABLED","DISABLED","CONFIRMED_EMPTY_COMPOSER","UNKNOWN"].includes(gateSnapshot.sendButtonState)
              ? gateSnapshot.sendButtonState : null,
            stopVisible:typeof gateSnapshot.stopVisible === "boolean" ? gateSnapshot.stopVisible : null,
            completionSignal:["ASSISTANT_TURN_COMPLETE","GENERATION_ENDED","AWAIT_COPY_CONFIRMATION"].includes(gateSnapshot.completionSignal)
              ? gateSnapshot.completionSignal : null,
            observedGeneration:typeof gateSnapshot.observedGeneration === "boolean" ? gateSnapshot.observedGeneration : null,
          },
        }));
      }
      if (pending && ["web.prompt", "web.prompt.plain"].includes(pending.requestType)
        && text && evidence?.documentId === this.#transport.snapshot.binding?.documentId
        && evidence?.conversationUrl === this.#transport.snapshot.binding?.conversationUrl) {
        const completion = message.payload?.completion ?? {};
        const progressState = JSON.stringify({ text, generating:completion.generating === true,
          sendButtonState:["ENABLED","DISABLED","CONFIRMED_EMPTY_COMPOSER","UNKNOWN"].includes(completion.sendButtonState)
            ? completion.sendButtonState : null,
          completionSignal:typeof completion.completionSignal === "string" ? completion.completionSignal : null });
        const digest = createHash("sha256").update(progressState).digest("hex");
        if (digest !== pending.lastProgressDigest) {
          pending.lastProgressDigest = digest;
          pending.armTimeout();
        }
      }
      if (text) this.#emitRuntimeEvent(this.#runtimeEvent("TEXT_DELTA", message.requestId ?? null, {
        text, evidence:evidence ?? null,
      }));
      return;
    }
    if (message.type === "web.manual-intervention") {
      const pending = this.#pending.get(message.requestId);
      if (pending) {
        pending.cancelTimeout();
        this.#pending.delete(message.requestId);
        this.#ready = false;
        this.#ambiguousTurnId = message.requestId;
        markReconcileDiagnostic(pending.diagnostic, "EXTENSION_ERROR_RESPONSE", message.type, "MANUAL_INTERVENTION_DETECTED");
        pending.reject(new WebProtocolError(
          "Manual intervention was detected in the bound conversation",
          "MANUAL_INTERVENTION_DETECTED",
          message.payload ?? null,
        ));
      }
      this.#settleInterrupt(message.requestId, false, "MANUAL_INTERVENTION_DETECTED");
      return;
    }
    const pending = this.#pending.get(message.requestId);
    if (!pending || !pending.expectedTypes.has(message.type)) return;
    pending.cancelTimeout();
    this.#pending.delete(message.requestId);

    if (message.type === "web.prompt.cancelled") {
      this.#settleInterrupt(message.requestId, true);
    } else {
      this.#settleInterrupt(message.requestId, false, "INTERRUPT_NOT_CONFIRMED");
    }

    traceTabFocus({ type:pending.requestType }, message.requestId, "response-matched");
    pending.resolve(message);
  }

  #messageError(message) { return webMessageError(message); }
  #runtimeEvent(type, turnId, payload) {
    return Object.freeze({
      type,
      occurredAt: new Date().toISOString(),
      sessionId: this.#transport.snapshot.binding?.sessionId ?? null,
      turnId,
      payload: Object.freeze(structuredClone(payload)),
    });
  }

  #emitRuntimeEvent(event) {
    validateRuntimeEventType(event?.type);
    this.#events.emit("runtimeEvent", event);
  }

  #handleTransportRuntimeEvent(event) {
    this.#emitRuntimeEvent(event);
    if (event.type !== "SESSION_DISCONNECTED") return;
    this.#ready = false;
    for (const [requestId, pending] of this.#pending.entries()) {
      pending.cancelTimeout();
      if (pending.requestType === "web.prompt" || pending.requestType === "web.prompt.plain") {
        this.#ambiguousTurnId = requestId;
        pending.reject(new WebProtocolError(
          "Web extension disconnected after prompt submission; its outcome is ambiguous",
          "WEB_TURN_AMBIGUOUS",
          {boundary:"TRANSPORT",reason:"SESSION_DISCONNECTED",observedAt:new Date().toISOString(),dispatchStatus:"REMOTE_UNKNOWN"},
        ));
      } else {
        markReconcileDiagnostic(pending.diagnostic, "CONNECTION_CLOSED");
        pending.reject(new WebProtocolError("Web extension disconnected", "EXTENSION_DISCONNECTED"));
      }
    }
    this.#pending.clear();
    this.#activeTurnId = null;
    for (const interrupt of this.#interrupts.values()) {
      clearTimeout(interrupt.timer);
      interrupt.reject(new WebProtocolError("Web extension disconnected", "EXTENSION_DISCONNECTED"));
    }
    this.#interrupts.clear();
  }

  #assertNoAmbiguousTurn() {
    if (this.#ambiguousTurnId !== null) {
      throw new WebProtocolError(
        `Web turn ${this.#ambiguousTurnId} requires recovery before another operation`,
        "WEB_TURN_AMBIGUOUS_UNRESOLVED",
      );
    }
  }

  #beginSessionOperation(operation, allowParkedPlain = false) {
    this.#assertOpen();
    if (!allowParkedPlain) this.#assertNoAmbiguousTurn();
    if (
      this.#activeTurnId !== null
      || this.#sessionOperation !== null
      || this.#pending.size > 0
    ) {
      throw new WebProtocolError(
        "A Web session operation is already active",
        "WEB_SESSION_BUSY",
      );
    }
    this.#sessionOperation = operation;
  }

  #failureInvalidatesSession(error) {
    return SESSION_INVALIDATING_CODES.has(error?.code);
  }

  #settleInterrupt(turnId, confirmed, code = "INTERRUPT_NOT_CONFIRMED") {
    const interrupt = this.#interrupts.get(turnId);
    if (!interrupt) return;
    clearTimeout(interrupt.timer);
    this.#interrupts.delete(turnId);
    if (confirmed) {
      interrupt.resolve();
    } else {
      interrupt.reject(new WebProtocolError("Web turn interruption was not confirmed", code));
    }
  }
}
export class ChatGptWebSessionAdapter extends WebSessionAdapter {
  constructor(options = {}) {
    super({ ...options, provider:"CHATGPT_WEB" });
  }
}
