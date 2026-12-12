import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { redactForEvidence } from "../security/redaction.js";
import { exactObject, uniqueItems, nonempty } from "../domain/audit-contract.js";
import { observeChildClose, waitChildClose } from "../runtime/child-close.js";

export function validateVerifications(items) {
  uniqueItems(items, "verificationId", "verifications");
  for (const item of items) {
    exactObject(item, ["verificationId", "executable", "args", "cwd", "timeoutMs", "purpose", "environmentId", "resultFiles"]);
    nonempty(item.executable, "executable"); nonempty(item.purpose, "purpose"); nonempty(item.environmentId, "environmentId");
    if (!path.isAbsolute(item.executable) || /\.(?:cmd|bat|ps1)$/iu.test(item.executable)
      || !fs.statSync(item.executable).isFile()) throw new TypeError("Verification requires an existing absolute executable, without a shell wrapper.");
    if (!Array.isArray(item.args) || item.args.some((a) => typeof a !== "string" || a.includes("\0"))) throw new TypeError("Verification args must be literal strings.");
    if (!Number.isSafeInteger(item.timeoutMs) || item.timeoutMs < 1 || item.timeoutMs > 2_147_483_647) throw new TypeError("Explicit verification timeout within the timer range required.");
    if (typeof item.cwd !== "string" || path.isAbsolute(item.cwd) || item.cwd.split(/[\\/]/u).includes("..")) throw new TypeError("Verification cwd must be inside the candidate.");
    if (!Array.isArray(item.resultFiles) || new Set(item.resultFiles).size !== item.resultFiles.length || item.resultFiles.some((p) => typeof p !== "string" || !p || p.includes("\\") || p.includes(":") || p.includes("\0") || path.isAbsolute(p) || p.split("/").some((part) => !part || part === "." || part === ".."))) throw new TypeError("Result files must be unique relative paths inside BRIDGE_RESULT_DIR.");
  }
  return structuredClone(items);
}
export function evidenceRecord(artifactStore, candidateId, kind, content, result = {}, producer = "CONTROLLER") {
  const text = typeof content === "string" ? content : JSON.stringify(content);
  return { evidenceId: `evidence_${randomUUID()}`, candidateId, kind, producer, result,
    contentRef: artifactStore.put(redactForEvidence(text), { mimeType: "text/plain", redacted: true }),
    valid: true, createdAt: new Date().toISOString() };
}
export function excerpt(text, startLine = 1, endLine = startLine + 199) {
  if (!Number.isSafeInteger(startLine) || !Number.isSafeInteger(endLine) || startLine < 1 || endLine < startLine || endLine - startLine >= 1000) throw new Error("Requested range must contain 1..1000 lines.");
  const lines = text.split(/\r?\n/u);
  return { content: lines.slice(startLine - 1, endLine).join("\n"), startLine, endLine: Math.min(endLine, lines.length), totalLines: lines.length,
    omittedBefore: startLine > 1, omittedAfter: endLine < lines.length };
}

function gitPatchPath(value) {
  if (!value.startsWith('"')) return value.replace(/\t$/u, "");
  const escapes = { a:7, b:8, t:9, n:10, v:11, f:12, r:13, '"':34, "\\":92 };
  const bytes = [];
  for (const token of value.slice(1, value.lastIndexOf('"')).match(/\\(?:[0-7]{3}|.)|[^\\]+/gu) ?? []) {
    if (token[0] !== "\\") bytes.push(...Buffer.from(token));
    else bytes.push(token.length === 4 ? parseInt(token.slice(1), 8) : escapes[token[1]]);
  }
  return Buffer.from(bytes).toString("utf8");
}

export function patchFileExcerpt(patch, path, startLine = 1, lineCount = 200) {
  if (!Number.isSafeInteger(startLine) || startLine < 1 || !Number.isSafeInteger(lineCount) || lineCount < 1 || lineCount > 1000) {
    throw new Error("Requested range must contain 1..1000 lines.");
  }
  let paths = [], inHunk = false;
  const lines = patch.split(/\r?\n/u);
  for (const [index, line] of lines.entries()) {
    if (line.startsWith("diff --git ")) {
      paths = [];
      inHunk = false;
    } else if (!inHunk && /^(?:--- |\+\+\+ )/u.test(line)) {
      const name = gitPatchPath(line.slice(4));
      if (name.startsWith("a/") || name.startsWith("b/")) paths.push(name.slice(2));
    } else if (line.startsWith("@@ ")) {
      if (paths.includes(path)) {
        let fileEnd = index + 1;
        while (fileEnd < lines.length && !lines[fileEnd].startsWith("diff --git ")) fileEnd++;
        const first = Math.max(startLine, index + 1);
        if (first > fileEnd) return null;
        const endLine = Math.min(fileEnd, first + lineCount - 1);
        return {content:lines.slice(first - 1, endLine).join("\n"), startLine:first, endLine, totalLines:lines.length,
          omittedBefore:first > index + 1, omittedAfter:endLine < fileEnd};
      }
      inHunk = true;
    }
  }
  return null;
}
function within(root, filename) {
  const absolute = fs.realpathSync.native(filename);
  const rel = path.relative(fs.realpathSync.native(root), absolute);
  if (rel === ".." || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)) throw new Error("Verification path escapes candidate.");
  return absolute;
}

// Registered commands are trusted project configuration, never Web-supplied shell text.
// This process boundary restricts dispatch, cwd and inherited environment; it is not an OS sandbox.
export async function executeVerification({ workspace, capture, candidateId, verification, artifactStore, signal }) {
  const startedAt = new Date().toISOString(), executionId = `execution_${randomUUID()}`;
  const resultRoot = fs.mkdtempSync(path.join(os.tmpdir(), "bridge-verification-"));
  const resultRootIdentity = fs.statSync(resultRoot);
  const record = { executionId, resultDirectory: resultRoot, verificationId: verification.verificationId, executable: verification.executable, args: verification.args,
    environmentId: verification.environmentId, environment: { platform: process.platform, release: os.release(), node: process.version },
    candidateId, cwd: path.resolve(workspace.root, verification.cwd), startedAt, finishedAt: null,
    exitCode: null, signal: null, timedOut: false, aborted: false, stdout: "", stderr: "", outputTruncated: false,
    error: null, candidateUnchanged: false, terminationConfirmed: false, resultFiles: [] };
  try {
    workspace.assertCandidate(capture);
    record.cwd = within(workspace.root, record.cwd);
    const environment = Object.fromEntries(Object.entries(process.env).filter(([key]) => ["PATH", "SYSTEMROOT", "WINDIR", "TEMP", "TMP", "LANG", "PATHEXT"].includes(key.toUpperCase())));
    environment.BRIDGE_RESULT_DIR = resultRoot;
    environment.BRIDGE_EXECUTION_ID = executionId;
    if (signal?.aborted) { record.aborted = true; record.terminationConfirmed = true; }
    else {
      const child = spawn(verification.executable, verification.args, { cwd: record.cwd, env: environment, windowsHide: true, shell: false });
      const observation = observeChildClose(child);
      const stop = () => { record.aborted = true; child.kill("SIGTERM"); };
      signal?.addEventListener("abort", stop, { once: true });
      const output = (key, chunk) => {
        const remaining = 8 * 1024 * 1024 - Buffer.byteLength(record[key]);
        if (chunk.length > remaining) record.outputTruncated = true;
        if (remaining > 0) record[key] += chunk.subarray(0, remaining).toString("utf8");
      };
      child.stdout.on("data", (c) => output("stdout", c)); child.stderr.on("data", (c) => output("stderr", c));
      child.on("error", (error) => { record.error = error.message; });
      try {
        await waitChildClose(child, observation, {timeoutMs:verification.timeoutMs,
          onDeadline:() => {record.timedOut = true;}});
      } catch (error) {
        record.error = error.message;
      } finally {
        signal?.removeEventListener("abort", stop);
        record.exitCode = child.exitCode; record.signal = child.signalCode;
        record.terminationConfirmed = Boolean(observation.result);
        // Closing our observation pipes does not claim descendant termination.
        // The controller retains recovery authority when closure is unknown.
        if (!record.terminationConfirmed) {
          child.stdin?.destroy(); child.stdout?.destroy(); child.stderr?.destroy();
        }
      }
    }
    try { workspace.assertCandidate(capture); record.candidateUnchanged = true; }
    catch (error) { record.error = error.message; }
    for (const filename of verification.resultFiles) {
      try {
        const currentRoot = fs.lstatSync(resultRoot);
        if (!currentRoot.isDirectory() || currentRoot.isSymbolicLink() || currentRoot.ino !== resultRootIdentity.ino || currentRoot.dev !== resultRootIdentity.dev) throw new Error("Result directory identity changed.");
        const absolute = within(resultRoot, path.resolve(resultRoot, filename));
        let component = resultRoot;
        for (const part of filename.split("/")) {
          component = path.join(component, part);
          if (fs.lstatSync(component).isSymbolicLink()) throw new Error("Result symlinks are not accepted.");
        }
        if (fs.statSync(absolute).nlink !== 1) throw new Error("Result hard links are not accepted.");
        if (!fs.statSync(absolute).isFile() || fs.statSync(absolute).size > 8 * 1024 * 1024) throw new Error("Result is not a file or exceeds 8 MiB.");
        const content = fs.readFileSync(absolute);
        if (content.includes(0)) throw new Error("Binary result requires a separately approved artifact collector.");
        record.resultFiles.push({ path: filename, evidence: evidenceRecord(artifactStore, candidateId, "ARTIFACT", content.toString("utf8"), { verificationId: verification.verificationId, executionId, path: filename }) });
      } catch (error) { record.resultFiles.push({ path: filename, error: error.message }); }
    }
  } catch (error) { record.error = error.message; }
  finally {
    try { fs.rmSync(resultRoot, { recursive: true, force: true }); }
    catch (error) {
      record.cleanupError = error.message;
      record.error = record.error ?? `Result cleanup failed: ${error.message}`;
    }
  }
  record.finishedAt = new Date().toISOString();
  const evidence = evidenceRecord(artifactStore, candidateId, "EXECUTION", record, {
    executionId, verificationId: verification.verificationId, exitCode: record.exitCode, timedOut: record.timedOut,
    aborted: record.aborted, error: record.error, candidateUnchanged: record.candidateUnchanged, terminationConfirmed: record.terminationConfirmed,
  });
  evidence.valid = record.candidateUnchanged;
  const artifacts = record.resultFiles.flatMap((r) => r.evidence ? [{ ...r.evidence, valid: evidence.valid, executionEvidenceId: evidence.evidenceId }] : []);
  return { evidence, artifacts, record };
}
