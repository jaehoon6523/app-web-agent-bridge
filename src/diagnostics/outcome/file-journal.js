import fs from "node:fs";
import path from "node:path";

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u;
const digest = /^[a-f0-9]{64}$/u;

// Bridge uses the projected run ID as its trace ID. Only read that run on recovery.
export function createOutcomeJournal(databasePath) {
  const directory = path.join(path.dirname(databasePath), "diagnostics", "outcome");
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
    let text;
    try {
      if (fs.statSync(file).size > 16 * 1024 * 1024) throw new Error("Outcome journal exceeds replay limit");
      text = fs.readFileSync(file, "utf8");
    } catch (error) {
      if (error.code === "ENOENT") return undefined;
      throw error;
    }
    if (!text.endsWith("\n")) throw new Error("Incomplete journal record");
    let original;
    for (const line of text.trimEnd().split("\n")) {
      const event = JSON.parse(line);
      if (event.traceId !== traceId) throw new Error("Outcome trace mismatch");
      const {processId,stepId,values,related} = event;
      if (event.event === "복구의무등록" && values.code === "ACK_UNCONFIRMED" && values.deliveryKey === deliveryKey) {
        const obligationId = values.obligation_id;
        if (original || ![processId,stepId,obligationId].every(id=>uuid.test(id))
          || !digest.test(values.evidenceHash)) throw new Error("Invalid ACK reference");
        original = {related:{processId,stepId,obligationId}, evidenceHash:values.evidenceHash};
      }
      if (original && event.event === "복구의무확정" && event.level === "INFO"
        && Object.entries(original.related).every(([key,id])=>related?.[key] === id)) {
        original = undefined;
      }
    }
    return original;
  }
  // Each append flushes before returning, including mid-process obligations.
  return {write, flush() {}, lookup};
}
