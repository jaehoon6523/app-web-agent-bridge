import { readFile } from "node:fs/promises";
import path from "node:path";

const locks = new Map();
export function activeQueries(root) {
  const key = path.resolve(root);
  if (!locks.has(key)) locks.set(key, new Set());
  return locks.get(key);
}

function reject(code) {
  throw Object.assign(new Error("Query delivery changed or is in use."), { code });
}

export function queryDiscardLedger({ readRun, saveRun, directory, roles, validRunId }) {
  async function lookup(root, owner) {
    if (!validRunId.test(owner.runId)) return null;
    const run = await readRun(root, owner.runId);
    if (!["RECOVERY_REQUIRED", "RECOVERY_DISCARDED"].includes(run?.status)) return null;
    const matches = roles.filter(name => run.roles?.[name]?.turnId === owner.currentDeliveryId);
    if (matches.length !== 1) return null;
    const role = matches[0], entry = run.roles[role], binding = entry.binding;
    const done = entry.discardIntent?.confirmed === true;
    if ((!done && (run.status !== "RECOVERY_REQUIRED" || entry.state !== "SUBMITTING"))
      || entry.response || entry.browserReceipt || entry.sessionId !== owner.sessionId
      || !binding || binding.conversationUrl !== owner.conversationUrl
      || (binding.runId && binding.runId !== owner.runId)
      || (binding.sessionId && binding.sessionId !== owner.sessionId)) return null;
    // Missing or duplicated send events are not evidence of a response.
    const log = await readFile(path.join(directory(root, owner.runId), "transcript.jsonl"), "utf8")
      .catch(error => { if (error.code === "ENOENT") return ""; throw error; });
    for (const line of log.split(/\r?\n/u)) {
      if (!line.trim()) continue;
      const event = JSON.parse(line);
      if (event.turnId !== entry.turnId || event.runId !== run.runId) continue;
      if (["RESPONSE_SAVED", "BROWSER_RECEIPT_PERSISTED", "ACK_CONFIRMED"].includes(event.event)
        || (event.event === "UI_SEND_ATTEMPT_CONFIRMED" && event.documentId && event.documentId !== binding.documentId)) return null;
    }
    const record = { kind:"QUERY", runStatus:run.status, role, runId:run.runId, sessionId:entry.sessionId, deliveryId:entry.turnId,
      conversationUrl:binding.conversationUrl, active:!done, state:done ? "RECOVERY_DISCARDED" : "UNRESOLVED",
      processingState:null, responseStored:false, tabId:binding.tabId, frameId:binding.frameId, documentId:binding.documentId };
    return { run, entry, record };
  }

  async function findAbandonableQueryDelivery(root, owner) {
    return (await lookup(root, owner))?.record ?? null;
  }

  async function recordQueryDiscard(root, owner, confirmed) {
    const active = activeQueries(root);
    if (active.has(owner.runId)) reject("WEB_SESSION_BUSY");
    active.add(owner.runId);
    try {
      const found = await lookup(root, owner);
      if (!found || ["tabId", "documentId", "frameId"].some(key => found.record[key] !== owner.ownerSnapshot?.[key])) {
        reject("DELIVERY_RECOVERY_MISMATCH");
      }
      const { run, entry } = found;
      if (entry.discardIntent?.confirmed || (entry.discardIntent && !confirmed)) return;
      const at = new Date().toISOString();
      entry.discardIntent = { confirmed, reason:entry.discardIntent?.reason ?? owner.reason, at:entry.discardIntent?.at ?? at };
      if (confirmed) {
        entry.discardIntent.confirmedAt = at;
        entry.state = run.state = run.status = "RECOVERY_DISCARDED";
        run.completedAt = at;
      }
      await saveRun(root, run);
    } finally { active.delete(owner.runId); }
  }
  return { findAbandonableQueryDelivery, recordQueryDiscard };
}
