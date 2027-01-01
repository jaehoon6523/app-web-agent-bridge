import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";

const maxCharacters = 16 * 1024 * 1024;
const maxChunkCharacters = 64 * 1024;
const readyLifetimeMs = 30_000;
const attemptLifetimeMs = 60_000;
const digest = text => createHash("sha256").update(text).digest("hex");

function assertLocalWindowsDrive(location, system) {
  const drive = path.parse(location).root;
  if (!/^[a-z]:\\$/iu.test(drive)) throw new Error("Evidence requires a local drive");
  const systemDrive = path.parse(process.env.SystemRoot ?? "C:/Windows").root;
  if (drive.toLowerCase() === systemDrive.toLowerCase()) return;
  const type = execFileSync(path.join(system,"WindowsPowerShell/v1.0/powershell.exe"), [
    "-NoProfile", "-NonInteractive", "-Command", "[IO.DriveInfo]::new($env:BRIDGE_EVIDENCE_DRIVE_ROOT).DriveType",
  ], { encoding:"utf8",windowsHide:true,timeout:10_000,env:{...process.env,BRIDGE_EVIDENCE_DRIVE_ROOT:drive} }).trim();
  if (type !== "Fixed") throw new Error("Evidence requires a fixed local drive");
}
function privateDirectory(root) {
  const system = path.join(process.env.SystemRoot ?? "C:/Windows", "System32");
  const parent = fs.realpathSync(path.dirname(root));
  if (process.platform === "win32") assertLocalWindowsDrive(parent,system);
  fs.mkdirSync(root, { recursive:true, mode:0o700 });
  if (!fs.lstatSync(root).isDirectory()) throw new Error("Evidence root must be a directory");
  const physicalRoot = fs.realpathSync(root);
  if (process.platform === "win32" && path.parse(physicalRoot).root !== path.parse(parent).root) {
    assertLocalWindowsDrive(physicalRoot,system);
  }
  const directory = fs.mkdtempSync(path.toNamespacedPath(path.join(physicalRoot, "decision-evidence-")));
  if (process.platform === "win32") {
    const identity = execFileSync(path.join(system,"whoami.exe"), ["/user","/fo","csv","/nh"], { encoding:"utf8", windowsHide:true });
    const sid = identity.match(/"(S-1-[0-9-]+)"/u)?.[1];
    if (!sid) throw new Error("Windows user SID unavailable");
    execFileSync(path.join(system,"icacls.exe"), [directory,"/inheritance:r","/grant:r",`*${sid}:(OI)(CI)F`], { windowsHide:true });
  } else {
    fs.chmodSync(directory,0o700);
  }
  return directory;
}

async function persistCapture(directory, record) {
  const {pageHtml,assistantHtml,userHtml,turnHtml,composerHtml,sendHtml,stopHtml,bodyHtml,assistantRawText,extracted,timeline,...decision} = record;
  const rawFiles = {
    "page-raw.html":pageHtml, "assistant-raw.html":assistantHtml, "user-raw.html":userHtml, "turn-raw.html":turnHtml,
    "composer-raw.html":composerHtml, "send-raw.html":sendHtml, "stop-raw.html":stopHtml,
    "response-raw.txt":assistantRawText, "response-extracted.txt":extracted,
  };
  // Bound filesystem fan-out, not the number of paragraphs in a response.
  // The upload byte budget still applies to the complete ordered array.
  if (bodyHtml?.length > 128) rawFiles["body-fragments.json"] = JSON.stringify(bodyHtml);
  else for (const [index, body] of (bodyHtml ?? []).entries()) rawFiles[`body-${index}.html`] = body;
  if (timeline) {
    const { snapshots, ...summary } = timeline;
    decision.timeline = { ...summary, snapshots:snapshots.map(({html,raw,extracted,...snapshot}, index) => {
      const prefix = `sample-${index}`;
      rawFiles[`${prefix}.html`] = html;
      rawFiles[`${prefix}-raw.txt`] = raw;
      rawFiles[`${prefix}-extracted.txt`] = extracted;
      return { ...snapshot, prefix };
    }) };
  }
  const files = Object.fromEntries(Object.entries(rawFiles).filter(([,text]) => typeof text === "string")
    .map(([name,text]) => [name,{utf8Bytes:Buffer.byteLength(text),sha256:digest(text)}]));
  const destination = path.join(directory,record.captureId);
  try {
    const metadataText = await fs.promises.readFile(path.join(destination,"decision.json"),"utf8");
    const existing = JSON.parse(metadataText);
    const manifest = await fs.promises.readFile(path.join(destination,"manifest.sha256"),"utf8");
    const sameDiff = JSON.stringify(existing.receivedDiff ?? null) === JSON.stringify(record.receivedDiff ?? null);
    const sameCapture = existing.captureId === record.captureId && existing.runId === record.runId
      && existing.deliveryId === record.deliveryId && existing.phase === record.phase
      && existing.conversationId === record.conversationId && existing.userMessageId === record.userMessageId
      && existing.assistantMessageId === record.assistantMessageId && existing.documentId === record.documentId
      && existing.files?.["response-extracted.txt"]?.sha256 === files["response-extracted.txt"]?.sha256 && sameDiff;
    const expectedManifest = Object.entries({...existing.files,"decision.json":{sha256:digest(metadataText)}})
      .map(([name,{sha256}]) => `${sha256}  ${name}\n`).join("");
    const savedResponse = await fs.promises.readFile(path.join(destination,"response-extracted.txt"),"utf8");
    if (!sameCapture || digest(manifest) !== digest(expectedManifest)
      || digest(savedResponse) !== existing.files?.["response-extracted.txt"]?.sha256) {
      throw Object.assign(new Error("Capture ID is already bound to different or corrupt evidence."), {code:"EVIDENCE_CAPTURE_ID_CONFLICT"});
    }
    return { persistedAt:existing.persistedAt,page:existing.files?.["page-raw.html"],response:existing.files?.["response-extracted.txt"],
      ...(existing.receivedDiff ? {receivedDiff:existing.receivedDiff} : {}),
      relativePath:`${path.basename(directory)}/${record.captureId}`,manifestSha256:digest(manifest) };
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
  }
  const staging = fs.mkdtempSync(path.toNamespacedPath(path.join(directory,".staging-")));
  try {
    for (const name of Object.keys(files)) durableWrite(path.join(staging,name),rawFiles[name]);
    const persistedAt = Date.now();
    const metadata = JSON.stringify({...decision,persistedAt,files},null,2) + "\n";
    const manifest = Object.entries({...files,"decision.json":{sha256:digest(metadata)}})
      .map(([name,{sha256}]) => `${sha256}  ${name}\n`).join("");
    durableWrite(path.join(staging,"decision.json"),metadata);
    durableWrite(path.join(staging,"manifest.sha256"),manifest);
    for (let attempt = 0;; attempt++) {
      try {
        await fs.promises.rename(staging,destination);
        break;
      } catch (error) {
        if (process.platform !== "win32" || !["EPERM", "EBUSY"].includes(error.code) || attempt === 3) throw error;
        await delay(100 * 2 ** attempt);
      }
    }
    return { persistedAt,page:files["page-raw.html"],response:files["response-extracted.txt"],
      ...(decision.receivedDiff ? { receivedDiff:decision.receivedDiff } : {}),
      relativePath:`${path.basename(directory)}/${record.captureId}`,manifestSha256:digest(manifest) };
  } catch (error) {
    try { fs.rmSync(staging,{recursive:true,force:true}); }
    catch { /* Preserve the original persistence error for diagnostics. */ }
    throw error;
  }
}

function durableWrite(filename, text) {
  const descriptor = fs.openSync(filename,"wx",0o600);
  try {
    fs.writeFileSync(descriptor,text,"utf8");
    fs.fsyncSync(descriptor);
  } finally { fs.closeSync(descriptor); }
}

/**
 * @param {any} transport
 * @param {string} root
 * @param {(receipt: Record<string, unknown>) => void} [onReceipt]
 * @param {{allowPrepare?:(context:any)=>boolean}} [options]
 */
export function installDecisionEvidenceStorage(transport, root, onReceipt = () => {}, options = {}) {
  const { allowPrepare = () => true } = options;
  let upload = null;
  let directory;
  const ready = new Map();
  const attempts = new Map();
  const receipt = (requestId, payload, diagnostics) => {
    if (payload.status !== "READY") {
      const attempt = attempts.get(requestId);
      onReceipt({ ...(attempt?.expires > Date.now() ? attempt.context : {}), ...payload, ...diagnostics });
      if (payload.status === "FAILED" || payload.status === "PERSISTED") attempts.delete(requestId);
    }
    try { transport.send({type:"controller.decision-evidence.receipt",requestId,payload}); }
    catch { /* The authenticated relay reports a missing acknowledgement. */ }
  };
  transport.on("state", state => {
    if (!state.authenticated) { upload = null; ready.clear(); attempts.clear(); }
  });
  transport.on("message", async message => {
    if (!["extension.decision-evidence.prepare","extension.decision-evidence"].includes(message.type)) return;
    const { requestId, payload } = message;
    if (!/^[a-f0-9-]{36}$/u.test(requestId ?? "")) return;
    const fail = (code, storagePhase, error) => {
      if (upload?.requestId === requestId) upload = null;
      ready.delete(requestId);
      receipt(requestId,{status:"FAILED",captureId:requestId,code},
        storagePhase ? { storagePhase, systemCode: error?.code ?? null,
          systemStatus: error?.status ?? null, systemCall: error?.syscall ?? null,
          systemOperation: typeof error?.path === "string" ? path.basename(error.path) : null } : undefined);
    };
    if (message.type === "extension.decision-evidence.prepare") {
      if (!allowPrepare(payload?.context)) return fail("EVIDENCE_PRESERVATION_DEFERRED");
      for (const [id,attempt] of attempts) if (attempt.expires < Date.now()) attempts.delete(id);
      const context = payload?.context;
      if (context && typeof context === "object") {
        const fields = ["runId","turnId","conversationId","userMessageId","documentId","phase"];
        attempts.set(requestId,{ expires:Date.now() + attemptLifetimeMs,
          context:Object.fromEntries(fields.filter(key => typeof context[key] === "string" && context[key].length <= 200)
            .map(key => [key,context[key]])) });
      }
      try { directory ??= privateDirectory(root); }
      catch (error) { return fail("EVIDENCE_STORAGE_FAILED", "PREPARE_DIRECTORY", error); }
      for (const [id,expiry] of ready) if (expiry < Date.now()) ready.delete(id);
      if (ready.size >= 16) return fail("EVIDENCE_STORAGE_BUSY");
      ready.set(requestId,Date.now() + readyLifetimeMs);
      return receipt(requestId,{status:"READY",captureId:requestId});
    }
    if ((ready.get(requestId) ?? 0) < Date.now()) return fail("EVIDENCE_STORAGE_UNCONFIRMED");
    const { index, final, chunk } = payload ?? {};
    if (!Number.isSafeInteger(index) || index < 0 || typeof final !== "boolean"
      || typeof chunk !== "string" || !chunk.length || chunk.length > maxChunkCharacters) return fail("EVIDENCE_INVALID_CHUNK");
    if (index === 0) upload = {requestId,chunks:[],characters:0};
    if (!upload || upload.requestId !== requestId || upload.chunks.length !== index
      || upload.characters + chunk.length > maxCharacters) return fail("EVIDENCE_INCOMPLETE");
    upload.chunks.push(chunk);
    upload.characters += chunk.length;
    if (!final) return;
    const serialized = upload.chunks.join("");
    upload = null;
    ready.delete(requestId);
    try {
      const record = JSON.parse(serialized);
      if (!record || record.captureId !== requestId || typeof record.deliveryId !== "string"
        || typeof record.documentId !== "string" || !Number.isSafeInteger(record.capturedAt)
        || record.capturedAt < 0 || (record.receivedDiff != null
          && (!Number.isSafeInteger(record.receivedDiff.utf8Bytes) || record.receivedDiff.utf8Bytes <= 0
            || !/^[a-f0-9]{64}$/u.test(record.receivedDiff.sha256 ?? "")))) return fail("EVIDENCE_INVALID_RECORD");
      if (record.phase === "TURN_TIMELINE") {
        const { events, snapshots } = record.timeline ?? {};
        if (!Array.isArray(events) || events.at(-1)?.type !== "OBSERVATION_END"
          || !Array.isArray(snapshots) || snapshots.length > 2056
          || snapshots.some(item => !item || [item.html,item.raw,item.extracted].some(text => typeof text !== "string"))) {
          return fail("EVIDENCE_INVALID_RECORD");
        }
      } else if (!["COMPLETED","UNCONFIRMED","AFTER_CHANGE"].includes(record.phase)
        || record.timeline != null || typeof record.extracted !== "string"
        || (record.evidenceMode === "RESPONSE_ONLY"
          ? record.pageHtml != null || record.bodyHtml?.length !== 0
            || (record.phase === "COMPLETED" && ![record.extracted,record.conversationId,
              record.userMessageId,record.assistantMessageId].every(v => typeof v === "string" && v.trim()))
          : typeof record.pageHtml !== "string")
        || !Array.isArray(record.bodyHtml) || record.bodyHtml.some(body => body !== null && typeof body !== "string")) return fail("EVIDENCE_INVALID_RECORD");
      receipt(requestId,{ status:"PERSISTED", captureId:requestId, phase:record.phase, deliveryId:record.deliveryId,
        ...await persistCapture(directory,record) });
    } catch (error) {
      fail(error?.code === "EVIDENCE_CAPTURE_ID_CONFLICT" ? error.code : "EVIDENCE_STORAGE_FAILED", "PERSIST_CAPTURE", error);
    }
  });
}
