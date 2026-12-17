const maxCharacters = 16 * 1024 * 1024;
const chunkCharacters = 64 * 1024;
const receiptTimeoutMs = 30_000;
const connectionWaitMs = 20_000;
const failed = (code, context = {}) => ({ status:"FAILED", code, ...context });

export function createEvidenceOutbox(indexedDB) {
  let opened;
  async function access(mode, operation) {
    opened ??= new Promise((resolve, reject) => {
      const request = indexedDB.open("bridge-decision-evidence", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("pending", { keyPath:"turnId" });
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    }).catch(error => { opened = null; throw error; });
    const db = await opened;
    return new Promise((resolve, reject) => {
      const tx = db.transaction("pending", mode, mode === "readwrite" ? { durability:"strict" } : undefined);
      const request = operation(tx.objectStore("pending"));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error);
    });
  }
  return {
    put: record => access("readwrite", store => store.add(record)),
    get: turnId => access("readonly", store => store.get(turnId)),
    remove: turnId => access("readwrite", store => store.delete(turnId)),
  };
}

export function createDecisionEvidenceRelay({ store, send, getConnection, isAuthenticated = () => true,
  connectionTimeoutMs = connectionWaitMs, pollIntervalMs = 100, outbox = null }) {
  const awaiting = new Map();
  const observed = new Map();
  const uploads = new Map();
  async function waitForConnection(deadline) {
    while (Date.now() < deadline) {
      const connection = getConnection();
      if (connection && isAuthenticated()) return connection;
      await new Promise(resolve => setTimeout(resolve, Math.min(pollIntervalMs, Math.max(1, deadline - Date.now()))));
    }
    return null;
  }
  async function exchange(captureId, transmit, deadline) {
    let timeout;
    try {
      const receipt = new Promise(resolve => {
        awaiting.set(captureId, resolve);
        timeout = setTimeout(() => resolve(failed("EVIDENCE_RECEIPT_TIMEOUT")), Math.max(0,deadline - Date.now()));
      });
      return transmit() ? await receipt : failed("EVIDENCE_DISCONNECTED");
    } finally {
      clearTimeout(timeout);
      awaiting.delete(captureId);
    }
  }
  function upload({ captureId, context, serialized }, connection) {
    if (uploads.has(captureId)) return uploads.get(captureId);
    const pending = (async () => {
      if (getConnection() !== connection || !isAuthenticated()) return failed("EVIDENCE_DISCONNECTED");
      const readiness = await exchange(captureId,
        () => send({ type:"extension.decision-evidence.prepare",requestId:captureId,payload:{context} }),Date.now() + receiptTimeoutMs);
      if (readiness?.status !== "READY") return failed(readiness?.code ?? "EVIDENCE_STORAGE_UNCONFIRMED");
      if (getConnection() !== connection || !isAuthenticated()) return failed("EVIDENCE_DISCONNECTED");
      return exchange(captureId, () => {
        for (let start = 0; start < serialized.length; start += chunkCharacters) {
          if (!send({ type:"extension.decision-evidence", requestId:captureId, payload:{
            index:start / chunkCharacters, final:start + chunkCharacters >= serialized.length,
            chunk:serialized.slice(start, start + chunkCharacters),
          } })) return false;
        }
        return true;
      },Date.now() + receiptTimeoutMs);
    })().finally(() => uploads.delete(captureId));
    uploads.set(captureId,pending);
    return pending;
  }
  return {
    disconnected() {
      for (const resolve of awaiting.values()) resolve(failed("EVIDENCE_DISCONNECTED"));
    },
    accept(message) {
      if (message.type !== "controller.decision-evidence.receipt") return false;
      awaiting.get(message.requestId)?.(message.payload);
      return true;
    },
    async persistRecovered(capture, saved, tabId) {
      const completed = saved.completedDelivery, turnId = saved.currentDeliveryId;
      const context = { runId:saved.lastBoundRunId, turnId, conversationId:capture.conversationId,
        userMessageId:capture.userMessageId, documentId:capture.documentId, phase:"COMPLETED" };
      if (!/^[a-f0-9-]{36}$/u.test(capture.captureId ?? "") || capture.phase !== "COMPLETED"
        || !/^(?:plain|query)_[a-f0-9-]{36}$/u.test(context.runId ?? "") || completed?.turnId !== turnId
        || capture.conversationId !== saved.conversationId || capture.extracted !== completed.rawText
        || capture.userMessageId !== completed.evidence?.userMessageId
        || capture.assistantMessageId !== completed.evidence?.assistantMessageId) return failed("EVIDENCE_OWNER_MISMATCH");
      const serialized = JSON.stringify({ ...capture, runId:context.runId, deliveryId:turnId, tabId, frameId:0 });
      if (serialized.length > maxCharacters) return failed("EVIDENCE_TOO_LARGE");
      const connection = getConnection();
      if (!connection || !isAuthenticated()) return failed("EVIDENCE_DISCONNECTED");
      return upload({ captureId:capture.captureId, context, serialized }, connection);
    },
    async replayPending() {
      if (!outbox) return;
      const state = await store.read(), completed = state.completedDelivery, turnId = state.currentDeliveryId;
      if (typeof turnId !== "string" || completed?.turnId !== turnId) return;
      const entry = await outbox.get(turnId);
      if (!entry || entry.context.runId !== state.lastBoundRunId || entry.sessionId !== state.lastBoundSessionId
        || entry.controllerUrl !== state.controllerUrl || entry.extensionIdentity !== state.extensionIdentity
        || completed.binding?.runId !== entry.context.runId || completed.binding?.sessionId !== entry.sessionId
        || completed.binding?.documentId !== entry.context.documentId
        || completed.binding?.conversationId !== entry.context.conversationId) return;
      const record = JSON.parse(entry.serialized);
      if (record.captureId !== entry.captureId || record.deliveryId !== turnId || record.runId !== entry.context.runId
        || record.phase !== "COMPLETED" || typeof record.extracted !== "string"
        || !record.userMessageId || !record.assistantMessageId || completed.rawText !== record.extracted
        || completed.evidence?.userMessageId !== record.userMessageId
        || completed.evidence?.assistantMessageId !== record.assistantMessageId) return;
      const bytes = new TextEncoder().encode(record.extracted);
      const sha256 = [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))]
        .map(byte => byte.toString(16).padStart(2, "0")).join("");
      const valid = receipt => receipt?.status === "PERSISTED" && receipt.captureId === entry.captureId
        && receipt.deliveryId === turnId && receipt.phase === "COMPLETED"
        && Number.isSafeInteger(receipt.persistedAt) && receipt.persistedAt > 0
        && /^[a-f0-9]{64}$/u.test(receipt.manifestSha256 ?? "")
        && receipt.response?.utf8Bytes === bytes.length && receipt.response?.sha256 === sha256;
      const previous = completed.evidence.decisionEvidence;
      if (valid(previous)) {
        await outbox.remove(turnId);
        return;
      }
      const connection = getConnection();
      if (!connection || !isAuthenticated()) return;
      const current = await store.read();
      if (current.currentDeliveryId !== turnId || current.lastBoundRunId !== state.lastBoundRunId
        || current.lastBoundSessionId !== state.lastBoundSessionId || current.controllerUrl !== state.controllerUrl
        || current.extensionIdentity !== state.extensionIdentity) return;
      const receipt = await upload(entry, connection);
      if (!valid(receipt)) return;
      await store.updateIf({ currentDeliveryId:turnId, lastBoundRunId:state.lastBoundRunId,
        lastBoundSessionId:state.lastBoundSessionId, controllerUrl:state.controllerUrl,
        extensionIdentity:state.extensionIdentity, completedDelivery:completed }, {
        completedDelivery:{ ...completed, evidence:{ ...completed.evidence, decisionEvidence:receipt }, decisionEvidence:receipt },
      });
      await outbox.remove(turnId);
    },
    async record(message, sender) {
      const { requestId, payload } = message;
      if (!payload || !["COMPLETED","UNCONFIRMED","AFTER_CHANGE","TURN_TIMELINE"].includes(payload.phase)) return failed("EVIDENCE_INVALID");
      if (payload.captureId != null && (payload.phase !== "COMPLETED" || !/^[a-f0-9-]{36}$/u.test(payload.captureId))) return failed("EVIDENCE_INVALID");
      const linked = payload.phase === "AFTER_CHANGE" || payload.phase === "TURN_TIMELINE";
      const state = linked ? null : await store.read();
      const context = { runId:state?.lastBoundRunId ?? null, turnId:requestId,
        conversationId:payload.conversationId ?? null, userMessageId:payload.userMessageId ?? null,
        documentId:payload.documentId ?? null, phase:payload.phase };
      let captureId = null;
      const fail = code => failed(code, { ...context, ...(captureId ? { captureId } : {}) });
      const owner = JSON.stringify([sender.tab?.id, sender.frameId, payload.documentId]);
      const previous = observed.get(requestId);
      if (linked ? previous?.owner !== owner
          || payload.observation?.previousCaptureId !== previous.captureId || Date.now() > previous.expires
        : state.currentDeliveryId !== requestId || sender.tab?.id !== state.tabId
          || sender.frameId !== 0 || payload.documentId !== state.documentId) return fail("EVIDENCE_OWNER_MISMATCH");
      if (linked && previous.phase !== payload.phase) return fail("EVIDENCE_OWNER_MISMATCH");
      if (payload.phase === "TURN_TIMELINE" && previous.identity !== JSON.stringify([
        payload.preparationId, payload.preparationVersion, payload.userMessageId, payload.assistantMessageId,
        payload.conversationId, payload.dataUrl,
      ])) return fail("EVIDENCE_OWNER_MISMATCH");
      captureId = payload.captureId ?? crypto.randomUUID();
      const serialized = JSON.stringify({ ...payload, runId:context.runId, deliveryId:requestId, captureId,
        tabId:sender.tab.id, frameId:sender.frameId });
      if (serialized.length > maxCharacters) return fail("EVIDENCE_TOO_LARGE");
      const entry = { captureId, context, serialized };
      if (outbox && payload.phase === "COMPLETED" && context.runId?.startsWith("plain_")) {
        try {
          const previous = await outbox.get(requestId);
          if (!previous) await outbox.put({ ...entry, turnId:requestId, sessionId:state.lastBoundSessionId,
            controllerUrl:state.controllerUrl, extensionIdentity:state.extensionIdentity });
          else return fail("EVIDENCE_CAPTURE_ALREADY_PENDING");
        } catch { return fail("EVIDENCE_OUTBOX_WRITE_FAILED"); }
      }
      const deadline = Date.now() + connectionTimeoutMs;
      const connection = await waitForConnection(linked ? Math.min(deadline, previous.expires) : deadline);
      if (!connection) return fail("EVIDENCE_DISCONNECTED");
      if (linked) {
        if (observed.get(requestId) !== previous || Date.now() > previous.expires) return fail("EVIDENCE_OWNER_MISMATCH");
        observed.delete(requestId);
      } else {
        const current = await store.read();
        if (current.currentDeliveryId !== requestId || current.lastBoundRunId !== context.runId
          || current.lastBoundSessionId !== state.lastBoundSessionId || current.controllerUrl !== state.controllerUrl
          || current.extensionIdentity !== state.extensionIdentity
          || current.tabId !== sender.tab.id || current.documentId !== payload.documentId || sender.frameId !== 0) {
          return fail("EVIDENCE_OWNER_MISMATCH");
        }
      }
      const result = await upload(entry, connection);
      const timelineIdentity = payload.observation?.timelineIdentity;
      if (result?.status === "PERSISTED" && (payload.phase === "COMPLETED" || timelineIdentity) && !linked) {
        const entry = {owner, captureId, expires:Date.now() + 12000, phase:timelineIdentity ? "TURN_TIMELINE" : "AFTER_CHANGE",
          identity: JSON.stringify([timelineIdentity?.preparationId, timelineIdentity?.preparationVersion,
            payload.userMessageId, payload.assistantMessageId, payload.conversationId, payload.dataUrl]) };
        observed.set(requestId, entry);
        setTimeout(() => { if (observed.get(requestId) === entry) observed.delete(requestId); }, 12000);
      }
      return result?.status === "PERSISTED" ? result : fail(result?.code ?? "EVIDENCE_STORAGE_FAILED");
    },
  };
}
