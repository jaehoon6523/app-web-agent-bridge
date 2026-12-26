// Only identity and processing metadata leave the server; never response bytes.
export function classifyDeliveryOwnership(expected, records, legacyUnsentScope = false) {
  const related = records.filter(record => record.deliveryId === expected.currentDeliveryId
    || (record.sessionId === expected.sessionId && record.active));
  if (!related.length) return { status: "MISSING", records: [] };
  const exact = related.filter(record => record.deliveryId === expected.currentDeliveryId
    && record.sessionId === expected.sessionId && record.runId === expected.runId
    && (record.conversationUrl === expected.conversationUrl || (legacyUnsentScope && record.unsentOwnerVerified === true)));
  return { status: exact.length === 1 && related.length === 1 ? "MATCHED" : "MISMATCH", records: related };
}

export async function inspectDeliveryOwnership(expected, getSources, allowLegacyUnsentScope = false) {
  const legacyUnsentScope = allowLegacyUnsentScope && expected?.legacyUnsentScope === true
    && /^plain_[a-f0-9-]{36}$/u.test(expected.runId ?? "") && /^plain_turn_[a-f0-9-]{36}$/u.test(expected.currentDeliveryId ?? "")
    && ["JUDGE", "CRITIC"].some(role => expected.sessionId === `web_${expected.runId}_${role}`)
    && ["conversationUrl", "tabId", "documentId", "frameId"].every(key => expected[key] === null);
  if (!expected || ![expected.currentDeliveryId, expected.sessionId, expected.runId, ...(legacyUnsentScope ? [] : [expected.conversationUrl])]
    .every(value => typeof value === "string" && value.length > 0)) throw new Error("Incomplete delivery identity.");
  const { contexts, runs, discussionStore, plainDelivery } = await getSources({ ...expected, legacyUnsentScope });
  const records = contexts.flatMap(context => (context.deliveries ?? []).map(delivery => ({
    kind: "PREPARATION", deliveryId: delivery.deliveryId,
    sessionId: delivery.sessionId ?? context.webSession.sessionId, runId: context.preparationId,
    conversationUrl: context.webSession.conversationUrl,
    active: context.webSession.activeDeliveryId === delivery.deliveryId,
    state: delivery.state, processingState: delivery.processingState ?? null,
    responseStored: Boolean(delivery.response),
  })));
  if (plainDelivery) records.push(plainDelivery);
  for (const run of runs) {
    for (const binding of run.conversationBindings ?? []) {
      const receipts = (run.webDeliveryReceipts ?? []).filter(item => item.sessionId === binding.sessionId);
      if (binding.activeDeliveryId && !receipts.some(item => item.deliveryId === binding.activeDeliveryId)) {
        records.push({ kind: "REVIEW", deliveryId: binding.activeDeliveryId, sessionId: binding.sessionId,
          runId: run.runId, conversationUrl: binding.conversationUrl, active: true,
          state: "UNRESOLVED", processingState: null, responseStored: false, role: binding.role });
      }
      for (const receipt of receipts) records.push({ kind: "REVIEW", deliveryId: receipt.deliveryId,
        sessionId: receipt.sessionId, runId: run.runId, conversationUrl: receipt.conversationUrl,
        active: binding.activeDeliveryId === receipt.deliveryId, state: receipt.state,
        processingState: receipt.state, responseStored: true, role: binding.role });
      const discard = run.webDeliveryDiscardIntent;
      if (discard?.confirmed === true && binding.activeDeliveryId !== discard.currentDeliveryId
        && discard.sessionId === binding.sessionId
        && discard.runId === run.runId && discard.currentDeliveryId
        && !receipts.some(item => item.deliveryId === discard.currentDeliveryId)) {
        records.push({ kind: "REVIEW", deliveryId: discard.currentDeliveryId,
          sessionId: discard.sessionId, runId: run.runId, conversationUrl: discard.conversationUrl,
          active: false, state: "RECOVERY_DISCARDED",
          processingState: null, responseStored: false, role: binding.role });
      }
    }
  }
  const discussion = discussionStore?.getDelivery(expected.currentDeliveryId);
  if (discussion) {
    const session = discussionStore.getAgentSession(discussion.sessionId);
    records.push({ kind: "DISCUSSION", deliveryId: discussion.deliveryId, sessionId: discussion.sessionId,
      runId: discussion.runId, conversationUrl: session?.externalSessionId ?? null,
      active: session?.activeTurnId === discussion.deliveryId, state: discussion.status ?? discussion.state,
      processingState: null, responseStored: false });
  }
  const otherActive = contexts.some(context => context.webSession?.activeDeliveryId
    && context.webSession.activeDeliveryId !== expected.currentDeliveryId)
    || runs.some(run => (run.conversationBindings ?? []).some(binding => binding.activeDeliveryId
      && binding.activeDeliveryId !== expected.currentDeliveryId))
    || (discussionStore?.listRuns?.() ?? []).some(run => discussionStore.listAgentSessions(run.runId)
      .some(session => session.activeTurnId && session.activeTurnId !== expected.currentDeliveryId));
  return { ...classifyDeliveryOwnership(expected, records, legacyUnsentScope), expected, otherActive };
}

// A committed discard is positive evidence. A missing DB or record never is.
export async function refreshPreparationOwner(expected, filenames) {
  const { DatabaseSync } = await import("node:sqlite");
  const { realpathSync } = await import("node:fs");
  const contexts = [];
  for (const path of new Set(filenames.map(name => realpathSync(name)))) {
    const db = new DatabaseSync(path, { readOnly:true });
    try {
      const row = db.prepare("SELECT json FROM preparation_state WHERE id=1").get();
      if (!row) continue; // initialized empty database
      if (typeof row.json !== "string") throw new Error("INVALID_PREPARATION_STORE");
      const data = JSON.parse(row.json);
      if (!data.contexts || Array.isArray(data.contexts) || typeof data.contexts !== "object") throw new Error("INVALID_PREPARATION_STORE");
      for (const context of Object.values(data.contexts)) {
        if (context.preparationId === expected.runId || context.webSession?.sessionId === expected.sessionId
            || context.deliveries?.some(d => d.deliveryId === expected.currentDeliveryId)) contexts.push(context);
      }
    } finally { db.close(); }
  }
  const result = await inspectDeliveryOwnership(expected, async () => ({ contexts, runs:[] }));
  const record = result.records[0];
  const confirmed = result.status === "MATCHED" && !result.otherActive && contexts.length === 1
    && contexts[0].webSession.sessionId === expected.sessionId && contexts[0].webSession.activeDeliveryId === null
    && record.state === "RECOVERY_DISCARDED" && !record.active && !record.responseStored && record.processingState === null;
  const reason = confirmed ? "DISCARD_CONFIRMED" : result.status === "MISSING" ? "PREPARATION_NOT_FOUND"
    : result.status === "MISMATCH" ? "PREPARATION_IDENTITY_CONFLICT" : "DISCARD_NOT_CONFIRMED";
  return { expected, status:confirmed ? "MATCHED" : "UNAVAILABLE", reason, records:confirmed ? [record] : [] };
}

export function installDeliveryOwnershipInspection({ transport, getSources, preparationFiles, preservePendingDeliveries = false }) {
  transport?.on("message", message => {
    if (message.type !== "extension.delivery.inspect") return;
    const result = message.payload?.refreshPreparation === true && preparationFiles
      ? refreshPreparationOwner(message.payload, preparationFiles).catch(() => ({
        status:"UNAVAILABLE", records:[], expected:message.payload, reason:"REFRESH_UNAVAILABLE" }))
      : preservePendingDeliveries
      ? Promise.resolve({ status: "UNAVAILABLE", records: [], expected: message.payload })
      : inspectDeliveryOwnership(message.payload, getSources, true);
    void result.then(payload => {
      transport.send({ type: "controller.delivery.inspected", requestId: message.requestId, payload });
    }).catch(() => {
      // Missing is asserted only when every backing store was read successfully.
      try { transport.send({ type: "controller.delivery.inspected", requestId: message.requestId,
        payload: { status: "UNAVAILABLE", records: [], expected: message.payload } }); } catch {}
    });
  });
}
