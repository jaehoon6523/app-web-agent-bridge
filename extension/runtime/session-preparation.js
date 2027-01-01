export async function handlePrepare(message, explicitRebind, { turnGate, bridgeLog, store, prepareBoundSession, rebindSession,
  reconcileUnsentPlainOwnership, deliveryDetails, diagnosticError, errorPayload, send, broadcastPopupState, connection }) {
  let held;
  const detached = !explicitRebind && message.payload?.detachedReview === true;
  let prepareStage = "GATE_RESERVE";
  bridgeLog("prepare:start", { preparationId: message.payload?.preparationId ?? null, sessionId: message.payload?.sessionId ?? null, explicitRebind });
  try {
    held = turnGate.reserve(message.requestId);
    prepareStage = "RECONCILE_UNSENT_OWNERSHIP";
    if (!detached && message.payload?.runId?.startsWith?.("plain_") && message.payload.clearFreshComposer !== true) await reconcileUnsentPlainOwnership();
    prepareStage = explicitRebind ? "SESSION_REBIND" : "SESSION_PREPARATION";
    const { freshComposer, ...session } = explicitRebind
      ? await rebindSession(message.payload || {})
      : await prepareBoundSession(message.payload || {}, stage => { prepareStage = stage; });
    if (detached) {
      send({type:"web.session.ready", requestId:message.requestId, payload:{session, detachedReview:true}});
      return;
    }
    prepareStage = "CLEAR_BINDING_ERROR";
    connection.lastError = null;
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
    if (detached) {
      send({type:"web.session.error", requestId:message.requestId, payload});
      return;
    }
    connection.lastError = diagnosticError(Object.assign(new Error(projected.message), { code:safeCode, details }));
    await store.update({ bindingError: connection.lastError });
    broadcastPopupState();
    if (error?.code === "SESSION_AUTH_REQUIRED") {
      await store.update({ bindingStatus: "AUTH_REQUIRED" });
    }
    send({ type: "web.session.error", requestId: message.requestId, payload });
  } finally { if (held) turnGate.release(held); broadcastPopupState(); }
}
