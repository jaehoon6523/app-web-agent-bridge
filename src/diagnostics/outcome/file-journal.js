import { StringDecoder } from "node:string_decoder";
import fs from "node:fs";
import path from "node:path";

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u;
const digest = /^[a-f0-9]{64}$/u;

// Preserve UTF-8 characters split across reads, including Korean event names.
function* records(file) {
  let descriptor;
  try {
    descriptor = fs.openSync(file, "r");
  } catch (error) {
    if (error.code === "ENOENT") return;
    throw error;
  }
  try {
    const decoder = new StringDecoder("utf8");
    const buffer = Buffer.allocUnsafe(64 * 1024);
    let pending = "";
    for (;;) {
      const size = fs.readSync(descriptor, buffer, 0, buffer.length, null);
      if (!size) break;
      const lines = (pending + decoder.write(buffer.subarray(0, size))).split("\n");
      pending = lines.pop() ?? "";
      if (pending.length > 16 * 1024 * 1024) throw new Error("Oversized journal event");
      for (const line of lines) yield JSON.parse(line);
    }
    if (pending || decoder.end()) throw new Error("Incomplete journal record");
  } finally {
    fs.closeSync(descriptor);
  }
}

// Only archive a complete stream with all obligations settled. A missing
// process end (including an interrupted write) keeps the whole trace active.
function completed(file, traceId) {
  const active = new Set();
  const open = new Set();
  let last;
  for (const event of records(file)) {
    if (event.traceId !== traceId || !uuid.test(event.processId)) return false;
    if (event.seq === 1) active.add(event.processId);
    if (event.event === "복구의무등록") open.add(event.values.obligation_id);
    if (event.event === "복구의무확정") {
      open.delete(event.values.obligation_id);
      if (event.level === "INFO" && event.related) open.delete(event.related.obligationId);
    }
    if (event.event === "BridgeRun종료" && event.parentStepId === null) active.delete(event.processId);
    last = event;
  }
  return !active.size && !open.size && last?.event === "BridgeRun종료"
    && last.values.state === "SUCCESS" && last.values.unresolved_count === 0;
}

export function archiveCompletedJournals(directory, now = Date.now()) {
  const archive = path.join(directory, "archive");
  if (!fs.existsSync(directory)) return;
  for (const entry of fs.readdirSync(directory, {withFileTypes:true})) {
    if (!entry.isFile() || !/^[0-9a-f]{24}\.jsonl$/u.test(entry.name)) continue;
    const file = path.join(directory, entry.name);
    try {
      const before = fs.statSync(file);
      if (now - before.mtimeMs < 30 * 86400000) continue;
      if (!completed(file, entry.name.slice(0, 24))) continue;
      fs.mkdirSync(archive, {recursive:true, mode:0o700});
      const after = fs.statSync(file);
      if (before.size !== after.size || before.mtimeMs !== after.mtimeMs) continue;
      const destination = path.join(archive, entry.name + "." + before.mtimeMs);
      if (!fs.existsSync(destination)) fs.renameSync(file, destination);
    } catch {
      // A damaged or unavailable trace must not prevent other runs from starting.
    }
  }
}

// Bridge uses the projected run ID as its trace ID. Only read that run on recovery.
export function createOutcomeJournal(databasePath) {
  const directory = path.join(path.dirname(databasePath), "diagnostics", "outcome");
  try { archiveCompletedJournals(directory); }
  catch { /* Journal write errors are reported through the normal event sink. */ }

  function filename(traceId) {
    if (!/^[a-f0-9]{24}$/u.test(traceId)) throw new Error("Invalid outcome trace");
    return path.join(directory, traceId + ".jsonl");
  }

  function write(event) {
    fs.mkdirSync(directory, {recursive:true, mode:0o700});
    fs.appendFileSync(filename(event.traceId), JSON.stringify(event) + "\n", {mode:0o600, flush:true});
  }

  function lookup(traceId, deliveryKey) {
    const file = filename(traceId);
    const open = new Map();
    const keysById = new Map();
    for (const event of records(file)) {
      if (event.traceId !== traceId) throw new Error("Outcome trace mismatch");
      const {processId,stepId,values,related} = event;
      if (event.event === "복구의무등록" && ["ACK_UNCONFIRMED","ACK_PENDING"].includes(values.code) && values.deliveryKey) {
        const key = values.deliveryKey;
        const previous = open.get(key);
        const obligationId = values.obligation_id;
        if (!digest.test(key) || ![processId,stepId,obligationId].every(id=>uuid.test(id))
          || !digest.test(values.evidenceHash)) throw new Error("Invalid ACK reference");
        if (previous && previous.evidenceHash !== values.evidenceHash) {
          throw new Error("Conflicting ACK evidence");
        }
        // Older writers could issue multiple IDs for one outstanding delivery.
        if (!previous) {
          open.set(key, {related:{processId,stepId,obligationId}, evidenceHash:values.evidenceHash});
          keysById.set(obligationId,key);
        }
      }
      if (event.event === "복구의무확정" && event.level === "INFO") {
        const id = related?.obligationId ?? values.obligation_id;
        const key = keysById.get(id);
        const original = open.get(key);
        if (!original) continue;
        const source = related ?? {processId,stepId,obligationId:id};
        if (Object.entries(original.related).every(([field,value])=>source[field] === value)) {
          open.delete(key);
          keysById.delete(id);
        }
      }
    }
    return deliveryKey === undefined ? open : open.get(deliveryKey);
  }
  // Each append flushes before returning, including mid-process obligations.
  return {write, flush() {}, lookup};
}
