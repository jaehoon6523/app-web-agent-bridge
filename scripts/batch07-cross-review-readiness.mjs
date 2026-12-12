import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, readdir, mkdir, writeFile, unlink, mkdtemp, rm, cp } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { tmpdir } from "node:os";
import { crossReviewAction } from "./batch07-cross-review-policy.js";

const execFileAsync = promisify(execFile);
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const runId = "plain_7a78e5ed-c83c-49a7-ba98-8fdf33f94f84";
const expected = { utf8Bytes:142635, sha256:"0e50b1130fb3e55f87dc48ffdd8993a7f3b1b3f2100fe01ae12462404f6492ce" };
const bridgeRoot = path.join(repoRoot, ".agent-controller", "code-review-live-3cbb342");
const dataRoot = path.join(bridgeRoot, "data-review");
const runDir = path.join(dataRoot, `plain-worker-${runId}`);
const wrapperPath = path.join(bridgeRoot, "server.mjs");
const cleanBaseCommit = "56de271d8ed9bf3b492dffdf4e3cf180f3e88b16";
const candidateDir = path.join(dataRoot, "candidates", "batch07-run-recovery-56de271-v2");
const candidateManifestPath = path.join(dataRoot, "candidates", "batch07-run-recovery-56de271-v2.json");
const output = {
  runId,
  preparationStatus:"CHECKING",
  readerStatus:"PENDING",
  candidateApiStatus:"PENDING",
  retryPreventionTest:"PENDING",
  cutoverStatus:"NOT_REQUESTED",
  crossReviewStatus:"NOT_STARTED",
  crossReviewRunId:null,
  attachment:{ expected, critic:null, judge:null, crossReview:null },
  savedAck:{ critic:null, judge:null, crossReview:null },
  remainingBlockers:[],
  evidenceChecks:[],
  executionWarnings:[],
  application:{ baseline:null, allowedFiles:[], fileHashes:{}, preparedCopy:null, candidate:null },
  existingCrossReview:{ status:"NOT_CHECKED", runId:null, receipts:[] },
};
process.on("warning", warning => output.executionWarnings.push({ name:warning.name, message:warning.message }));

function sha256(bytes) { return createHash("sha256").update(bytes).digest("hex"); }
function check(field, actual, predicate, expectedValue) {
  const passed = Boolean(predicate(actual));
  output.evidenceChecks.push({ field, status:passed ? "PASS" : "FAIL", expected:expectedValue, actual });
  if (!passed) output.remainingBlockers.push({ field, expected:expectedValue, actual });
  return passed;
}
function readTurn(turns, role, receipt, turnId) {
  return turns.find(turn => turn.role === role && turn.receipt === receipt && (!turnId || turn.turnId === turnId)) ?? null;
}

async function buildCleanRecoveryCandidate(sourceRoot, knownDirtyPaths) {
  const snapshotPath = process.env.B07_STARTUP_SNAPSHOT_MANIFEST
    ? path.resolve(process.env.B07_STARTUP_SNAPSHOT_MANIFEST)
    : path.join(dataRoot, "server-startup-snapshot.json");
  let snapshot = null;
  let snapshotReadFailure = null;
  try { snapshot = JSON.parse(await readFile(snapshotPath, "utf8")); } catch (error) {
    if (error.code !== "ENOENT") snapshotReadFailure = error.code ?? error.message;
  }
  const requiredModules = ["src/server.js", "src/plain-run-history.js", "src/orchestration/plain-worker-loop.js", "public/app.js"];
  const snapshotUsable = snapshot?.schemaVersion === 1 && snapshot?.sourceRoot && snapshot?.archivePath
    && /^[a-f0-9]{64}$/u.test(snapshot.archiveSha256 ?? "") && Number.isInteger(snapshot.serverProcessId)
    && /^[a-f0-9]{40}$/u.test(snapshot.sourceCommit ?? "")
    && requiredModules.every(file => /^[a-f0-9]{64}$/u.test(snapshot.loadedModuleHashes?.[file] ?? ""));
  if (snapshotReadFailure || (snapshot && !snapshotUsable)) return { status:"STARTUP_SNAPSHOT_INVALID",
    baseKind:"STARTUP_SNAPSHOT", baseCommit:snapshot?.sourceCommit ?? null,
    missing:snapshotReadFailure ?? "manifest must bind process ID, archive bytes, source root, commit, and loaded module hash" };
  const baseRoot = snapshotUsable ? path.resolve(snapshot.sourceRoot) : sourceRoot;
  const baseCommit = snapshotUsable ? snapshot.sourceCommit : cleanBaseCommit;
  const baseKind = snapshotUsable ? "STARTUP_SNAPSHOT" : "CLEAN_COMMIT";
  if (knownDirtyPaths.length) output.application.ignoredDirtySourcePaths = knownDirtyPaths.length;
  if (snapshotUsable) {
    const mismatches = [];
    for (const file of requiredModules) {
      const observed = sha256(await readFile(path.join(baseRoot, file)).catch(() => Buffer.alloc(0)));
      if (observed !== snapshot.loadedModuleHashes[file]) mismatches.push(file);
    }
    if (mismatches.length) {
      output.application.snapshotError = "SNAPSHOT_SOURCE_HASH_MISMATCH";
      return { status:"SNAPSHOT_INVALID", baseKind, baseCommit, baseRoot, mismatches };
    }
  } else {
    const { stdout } = await execFileAsync("git", ["-C", sourceRoot, "cat-file", "-e", `${cleanBaseCommit}^{commit}`], { cwd:repoRoot });
    void stdout;
  }

  const manifest = {
    schemaVersion:1, runId, baseKind, baseCommit, baseRoot,
    patchFiles:["src/plain-run-history.js", "src/plain-run-recovery-batch07.js"],
    candidateRoot:candidateDir,
  };
  try {
    const prior = JSON.parse(await readFile(candidateManifestPath, "utf8"));
    if (JSON.stringify(prior.identity) !== JSON.stringify(manifest)) {
      return { status:"CANDIDATE_IDENTITY_MISMATCH", baseKind, baseCommit, candidateRoot:candidateDir };
    }
    const templateText = await readFile(path.join(repoRoot, "scripts", "batch07-run-recovery-patch.js"), "utf8");
    const candidatePatchText = await readFile(path.join(candidateDir, "src", "plain-run-recovery-batch07.js"), "utf8")
      .catch(() => "");
    const normalizePatch = text => text.replace(/\r\n/gu, "\n").replace(/\n[ \t]*\n/gu, "\n").trimEnd();
    const templateHash = sha256(Buffer.from(normalizePatch(templateText)));
    const candidatePatchHash = sha256(Buffer.from(normalizePatch(candidatePatchText)));
    if (JSON.stringify(Object.keys(prior.hashes ?? {}).sort()) !== JSON.stringify([...manifest.patchFiles].sort())
      || candidatePatchHash !== templateHash) {
      return { status:"CANDIDATE_PATCH_TEMPLATE_MISMATCH", baseKind, baseCommit, candidateRoot:candidateDir,
        expectedTemplateHash:templateHash, actualTemplateHash:candidatePatchHash };
    }
    for (const [file, hash] of Object.entries(prior.hashes ?? {})) {
      if (sha256(await readFile(path.join(candidateDir, file))) !== hash) {
        return { status:"CANDIDATE_FILE_CHANGED", baseKind, baseCommit, candidateRoot:candidateDir, changedFile:file };
      }
    }
    const candidateHistory = await import(`${pathToFileURL(path.join(candidateDir, "src", "plain-run-history.js")).href}?reuse=${Date.now()}`);
    const recovered = await candidateHistory.readPlainRun(dataRoot, runId);
    const summary = recovered ? { status:recovered.status, evidenceStatus:recovered.evidenceStatus,
      reconciledFromJournal:recovered.reconciledFromJournal === true } : null;
    return { status:summary?.status === "COMPLETED" && summary?.evidenceStatus === "VERIFIED"
      ? "READER_VERIFIED" : "READER_VERIFICATION_FAILED", baseKind, baseCommit, candidateRoot:candidateDir,
      patchFiles:prior.patchFiles, hashes:prior.hashes, recovered:summary };
  } catch (error) {
    if (error.code !== "ENOENT") return { status:"CANDIDATE_REUSE_FAILED", baseKind, baseCommit, candidateRoot:candidateDir,
      error:error.code ?? error.message };
  }

  await mkdir(path.dirname(candidateDir), { recursive:true });
  let needsExtract = false;
  try { await mkdir(candidateDir, { recursive:false }); needsExtract = true; }
  catch (error) {
    if (error.code !== "EEXIST") throw error;
    const partialHistoryPath = path.join(candidateDir, "src", "plain-run-history.js");
    const partialRecoveryPath = path.join(candidateDir, "src", "plain-run-recovery-batch07.js");
    const committedHistory = await execFileAsync("git", ["-C", sourceRoot, "rev-parse", `${cleanBaseCommit}:src/plain-run-history.js`], { cwd:repoRoot })
      .then(result => result.stdout.trim()).catch(() => null);
    const partialHistoryHash = await execFileAsync("git", ["-C", sourceRoot, "hash-object", partialHistoryPath], { cwd:repoRoot })
      .then(result => result.stdout.trim()).catch(() => null);
    const partialIsCleanBase = committedHistory && committedHistory === partialHistoryHash
      && !(await readFile(partialRecoveryPath).then(() => true).catch(() => false));
    if (!partialIsCleanBase) return { status:"CANDIDATE_DIR_EXISTS_UNVERIFIED", baseKind, baseCommit,
      candidateRoot:candidateDir, missing:"candidate does not match the pristine base and has no verified patch manifest; left untouched" };
  }
  if (needsExtract) {
    const archivePath = path.join(path.dirname(candidateDir), `batch07-run-recovery-${process.pid}-${Date.now()}.tar`);
    let archiveWritten = false;
    try {
      let archive;
      if (snapshotUsable) {
        archive = await readFile(path.resolve(snapshot.archivePath));
        if (sha256(archive) !== snapshot.archiveSha256) throw Object.assign(new Error("Startup snapshot archive hash mismatch."), { code:"SNAPSHOT_ARCHIVE_HASH_MISMATCH" });
      } else {
        ({ stdout:archive } = await execFileAsync("git", ["-C", sourceRoot, "archive", "--format=tar", cleanBaseCommit], {
          cwd:repoRoot, encoding:"buffer", maxBuffer:256 * 1024 * 1024,
        }));
      }
      await writeFile(archivePath, archive, { flag:"wx" });
      archiveWritten = true;
      await execFileAsync("tar", ["-xf", archivePath, "-C", candidateDir], { cwd:repoRoot });
    } finally { if (archiveWritten) await unlink(archivePath).catch(() => {}); }
  }

  const historyPath = path.join(candidateDir, "src", "plain-run-history.js");
  const history = await readFile(historyPath, "utf8");
  const importAnchor = 'import path from "node:path";';
  const readAnchor = '    if (!validTurns(expectedId, turns)) return invalidRun(run, expectedId, "TRANSCRIPT_RUN_INTEGRITY_FAILED");\n';
  if (!history.includes(importAnchor) || !history.includes(readAnchor.trimEnd()) || history.includes("plain-run-recovery-batch07.js")) {
    return { status:"PATCH_ANCHOR_MISMATCH", baseKind, baseCommit, candidateRoot:candidateDir,
      allowedFiles:["src/plain-run-history.js", "src/plain-run-recovery-batch07.js"] };
  }
  const lines = history.split(/\r?\n/u);
  const importIndex = lines.indexOf(importAnchor);
  const readLine = readAnchor.trimEnd();
  const readIndex = lines.indexOf(readLine);
  if (importIndex < 0 || readIndex < 0) return { status:"PATCH_ANCHOR_MISMATCH", baseKind, baseCommit,
    candidateRoot:candidateDir, allowedFiles:["src/plain-run-history.js", "src/plain-run-recovery-batch07.js"] };
  lines.splice(importIndex + 1, 0, 'import { recoverBatch07RunFromSavedEvidence } from "./plain-run-recovery-batch07.js";');
  const adjustedReadIndex = lines.indexOf(readLine);
  lines.splice(adjustedReadIndex + 1, 0,
    "    const recovered = recoverBatch07RunFromSavedEvidence(run, turns);",
    "    if (recovered) return { ...recovered, turns };");
  await writeFile(historyPath, lines.join("\n") + (history.endsWith("\n") ? "\n" : ""));
  const recoveryModule = await readFile(path.join(repoRoot, "scripts", "batch07-run-recovery-patch.js"));
  const recoveryPath = path.join(candidateDir, "src", "plain-run-recovery-batch07.js");
  await writeFile(recoveryPath, recoveryModule, { flag:"wx" });
  const hashes = {
    "src/plain-run-history.js":sha256(await readFile(historyPath)),
    "src/plain-run-recovery-batch07.js":sha256(await readFile(recoveryPath)),
  };
  const afterHistory = await readFile(historyPath, "utf8");
  const changedPaths = ["src/plain-run-history.js", "src/plain-run-recovery-batch07.js"];
  const scopeOkay = JSON.stringify([...changedPaths].sort()) === JSON.stringify([...manifest.patchFiles].sort())
    && afterHistory.includes("recoverBatch07RunFromSavedEvidence(run, turns)");
  if (!scopeOkay) return { status:"PATCH_SCOPE_MISMATCH", baseKind, baseCommit, candidateRoot:candidateDir,
    allowedFiles:manifest.patchFiles, changedPaths };
  const candidateHistory = await import(`${pathToFileURL(historyPath).href}?fresh=${Date.now()}`);
  const recovered = await candidateHistory.readPlainRun(dataRoot, runId);
  const summary = recovered ? { status:recovered.status, evidenceStatus:recovered.evidenceStatus,
    reconciledFromJournal:recovered.reconciledFromJournal === true } : null;
  const result = { status:summary?.status === "COMPLETED" && summary?.evidenceStatus === "VERIFIED"
    ? "READER_VERIFIED" : "READER_VERIFICATION_FAILED", baseKind, baseCommit, candidateRoot:candidateDir,
    patchFiles:changedPaths, hashes, changedPaths, recovered:summary };
  if (result.status === "READER_VERIFIED") {
    await writeFile(candidateManifestPath, JSON.stringify({ identity:manifest, patchFiles:changedPaths, hashes }, null, 2) + "\n", { flag:"wx" });
  }
  return result;
}

async function probeCandidateApis(candidateRoot) {
  const serverText = await readFile(path.join(candidateRoot, "src", "server.js"), "utf8");
  const routes = {
    tabPreflight:serverText.includes('app.post("/api/plain-worker-loop/tab-preflight"'),
    crossReview:serverText.includes('app.post("/api/plain-worker-loop/:runId/cross-review"'),
    sourceValidation:serverText.includes('app.get("/api/plain-worker-loop/:runId/cross-review-source"'),
    sourceReader:serverText.includes("readPlainCrossReviewSource"),
  };
  const tempData = await mkdtemp(path.join(tmpdir(), "batch07-api-probe-"));
  let bridge = null;
  try {
    await cp(runDir, path.join(tempData, path.basename(runDir)), { recursive:true, errorOnExist:true });
    const [{ loadConfig }, { createBridgeServer }] = await Promise.all([
      import(pathToFileURL(path.join(candidateRoot, "src", "config.js")).href),
      import(pathToFileURL(path.join(candidateRoot, "src", "server.js")).href),
    ]);
    const dashboardToken = "batch07-probe-token-0123456789abcdefghijklmnopqrstuvwxyz";
    const config = loadConfig({ cwd:candidateRoot, env:{ ...process.env, HOST:"127.0.0.1", PORT:"8787",
      WORKSPACE:candidateRoot, CONTROLLER_DATA_DIR:tempData, DEMO_MODE:"true", DASHBOARD_TOKEN:dashboardToken } });
    bridge = createBridgeServer({ runtimeConfig:{ ...config, port:0, baseUrl:"http://127.0.0.1:0",
      persistence:{ databasePath:path.join(tempData, "controller.sqlite"), artifactDirectory:path.join(tempData, "artifacts") } } });
    await bridge.listen();
    const port = bridge.server.address()?.port;
    if (!Number.isSafeInteger(port) || port < 1) throw Object.assign(new Error("candidate HTTP listener did not bind"), { code:"CANDIDATE_HTTP_BIND_FAILED" });
    const headers = { "content-type":"application/json", origin:"http://127.0.0.1:0",
      authorization:`Bearer ${dashboardToken}` };
    const postProbe = async (endpoint, body) => fetch(`http://127.0.0.1:${port}${endpoint}`, {
      method:"POST", headers, body:JSON.stringify(body), signal:AbortSignal.timeout(3000),
    }).then(async response => ({ status:response.status, body:(await response.text()).slice(0, 200) }));
    const [tabPreflightHttp, crossReviewHttp] = await Promise.all([
      postProbe("/api/plain-worker-loop/tab-preflight", { tabId:-1, documentId:"invalid" }),
      postProbe(`/api/plain-worker-loop/${runId}/cross-review`, {}),
    ]);
    let sourceValidationHttp = null;
    if (routes.sourceValidation) {
      sourceValidationHttp = await fetch(`http://127.0.0.1:${port}/api/plain-worker-loop/${runId}/cross-review-source`, {
        headers, signal:AbortSignal.timeout(3000),
      }).then(async response => ({ status:response.status, body:await response.json().catch(() => null) }));
    }
    const sourceAccepted = sourceValidationHttp?.status === 200 && sourceValidationHttp.body?.accepted === true
      && sourceValidationHttp.body?.runId === runId && sourceValidationHttp.body?.expectedDiff?.utf8Bytes === expected.utf8Bytes
      && sourceValidationHttp.body?.expectedDiff?.sha256 === expected.sha256
      && sourceValidationHttp.body?.replyRoles?.join(",") === "CRITIC,JUDGE";
    const tabRouteFound = tabPreflightHttp.status !== 404;
    const crossReviewRouteFound = crossReviewHttp.status !== 404;
    return { status:"HTTP_PROBED", routes, tabPreflightHttp, crossReviewHttp, sourceValidationHttp,
      routeHttpObserved:{ tabPreflight:tabRouteFound, crossReview:crossReviewRouteFound },
      savedRunSourceAcceptedHttp:sourceAccepted,
      ready:routes.tabPreflight && routes.crossReview && routes.sourceValidation && routes.sourceReader
        && tabRouteFound && crossReviewRouteFound && sourceAccepted };
  } catch (error) {
    return { status:"HTTP_PROBE_FAILED", routes, error:error.code ?? error.cause?.code ?? error.name,
      detail:error.message, ready:false };
  } finally {
    if (bridge) await bridge.close().catch(() => {});
    await rm(tempData, { recursive:true, force:true }).catch(() => {});
  }
}

async function runRetryPreventionTest(candidateRoot) {
  const file = path.join(repoRoot, "scripts", "batch07-cross-review-policy.test.mjs");
  const { stdout } = await execFileAsync(process.execPath, ["--test", file], { cwd:repoRoot,
    env:{ ...process.env, B07_CANDIDATE_ROOT:candidateRoot }, maxBuffer:4 * 1024 * 1024 });
  const passCount = Number(stdout.match(/# pass (\d+)/u)?.[1] ?? 0);
  const failCount = Number(stdout.match(/# fail (\d+)/u)?.[1] ?? 1);
  if (passCount !== 5 || failCount !== 0) throw Object.assign(new Error("Retry prevention checks did not all pass."), { code:"RETRY_PREVENTION_TEST_FAILED", passCount, failCount });
  return { status:"PASSED", passCount, failCount, candidateRoot,
    invariant:"existing-or-uncertain-attempts-are-looked-up-never-resent" };
}

function stableJson(value) {
  if (Array.isArray(value)) return value.map(stableJson);
  if (value && typeof value === "object") return Object.fromEntries(Object.keys(value).sort().map(key => [key, stableJson(value[key])]));
  return value;
}

async function executeCutover(adapterPath, candidate, sourceRunId) {
  const adapter = await import(pathToFileURL(path.resolve(adapterPath)).href);
  const api = adapter.default ?? adapter;
  const required = ["captureProtectedState", "applyAndRestart", "readLiveRun", "findCrossReview",
    "preflightTab", "startCrossReviewOnce", "readCrossReview"];
  const missing = required.filter(name => typeof api[name] !== "function");
  if (missing.length) throw Object.assign(new Error("Cutover adapter contract is incomplete."), { code:"CUTOVER_ADAPTER_INCOMPLETE", missing });

  const verifyAndRecordReview = async cross => {
    output.crossReviewRunId = cross.runId;
    const receipt = await api.readCrossReview(cross.runId);
    output.attachment.crossReview = receipt?.attachment ?? null;
    output.savedAck.crossReview = { persisted:receipt?.persisted === true, ackConfirmed:receipt?.ackConfirmed === true };
    const verified = receipt?.status === "COMPLETED" && receipt?.evidenceStatus === "VERIFIED"
      && receipt?.attachment?.utf8Bytes === expected.utf8Bytes && receipt?.attachment?.sha256 === expected.sha256
      && receipt.persisted === true && receipt.ackConfirmed === true;
    if (!verified) throw Object.assign(new Error("Cross-review attachment or receipt verification failed."), { code:"CROSS_REVIEW_RECEIPT_INVALID" });
    output.crossReviewStatus = "CROSS_REVIEW_VERIFIED";
  };

  let cross = await api.findCrossReview(sourceRunId);
  if (cross) {
    output.existingCrossReview = { status:cross.status ?? "FOUND", runId:cross.runId, source:"adapter lookup; read-only" };
    output.crossReviewStatus = "EXISTING_RUN_READ_ONLY";
    await verifyAndRecordReview(cross);
    output.cutoverStatus = "EXISTING_RUN_READ_ONLY_VERIFIED";
    return;
  }

  const protectedBefore = await api.captureProtectedState();
  const protectedKeys = ["batch01", "drafts", "pendingSends"];
  const missingProtectedKeys = protectedKeys.filter(key => !Object.hasOwn(protectedBefore ?? {}, key));
  if (missingProtectedKeys.length) {
    throw Object.assign(new Error("Protected-state snapshot is missing required preservation fields."), {
      code:"PROTECTED_STATE_SNAPSHOT_INCOMPLETE", missing:missingProtectedKeys,
    });
  }
  await api.applyAndRestart({ candidateRoot:candidate.candidateRoot, files:candidate.patchFiles, hashes:candidate.hashes });
  const protectedAfter = await api.captureProtectedState();
  const missingAfterKeys = protectedKeys.filter(key => !Object.hasOwn(protectedAfter ?? {}, key));
  if (missingAfterKeys.length) {
    throw Object.assign(new Error("Post-cutover snapshot is missing required preservation fields."), {
      code:"PROTECTED_STATE_SNAPSHOT_INCOMPLETE", missing:missingAfterKeys,
    });
  }
  if (JSON.stringify(stableJson(protectedBefore)) !== JSON.stringify(stableJson(protectedAfter))) {
    throw Object.assign(new Error("Protected Batch 01/draft/pending-send state changed during cutover."), { code:"PROTECTED_STATE_CHANGED" });
  }
  const liveRun = await api.readLiveRun(sourceRunId);
  if (liveRun?.status !== "COMPLETED" || liveRun?.evidenceStatus !== "VERIFIED") {
    throw Object.assign(new Error("56527 did not read the source Run as COMPLETED / VERIFIED."), { code:"LIVE_READER_VERIFICATION_FAILED", liveRun });
  }

  cross = await api.findCrossReview(sourceRunId);
  if (cross) {
    output.crossReviewStatus = "EXISTING_RUN_FOUND_AFTER_APPLY";
  } else {
    const tab = await api.preflightTab();
    if (tab?.sameDocument !== true || tab?.composerEmpty !== true || tab?.noAttachments !== true
      || tab?.noConflictingOwner !== true || !Number.isSafeInteger(tab.tabId) || !tab.documentId) {
      throw Object.assign(new Error("Bridge tab preflight did not prove the required clean tab."), { code:"CROSS_REVIEW_TAB_PREFLIGHT_FAILED" });
    }
    const action = crossReviewAction({ requestState:"NOT_SENT", preflightPassed:true, apiReady:true });
    if (action !== "SUBMIT_ONCE") throw Object.assign(new Error("Cross-review policy blocked the first send."), { code:"CROSS_REVIEW_POLICY_BLOCKED" });
    try { cross = await api.startCrossReviewOnce({ sourceRunId, tab }); }
    catch {
      // An uncertain response is resolved only by lookup; never resend here.
      cross = await api.findCrossReview(sourceRunId);
    }
    if (!cross?.runId) cross = await api.findCrossReview(sourceRunId);
    if (!cross?.runId) throw Object.assign(new Error("Cross-review result is unresolved; no retry was made."), { code:"CROSS_REVIEW_RESULT_UNRESOLVED" });
    output.crossReviewStatus = "RUN_FOUND_AFTER_SINGLE_START";
  }

  await verifyAndRecordReview(cross);
  output.cutoverStatus = "CUTOVER_COMPLETED";
}

try {
  const [run, transcriptText, diff, wrapper] = await Promise.all([
    readFile(path.join(runDir, "run.json"), "utf8").then(JSON.parse),
    readFile(path.join(runDir, "transcript.jsonl"), "utf8"),
    readdir(runDir).then(async names => {
      const file = names.find(name => /^[0-9a-f-]{36}\.diff$/u.test(name));
      return file ? readFile(path.join(runDir, file)) : null;
    }),
    readFile(wrapperPath, "utf8"),
  ]);
  const turns = transcriptText.trim().split(/\r?\n/u).filter(Boolean).map(line => JSON.parse(line));
  const first = turns[0] ?? null;
  const worker = first?.role === "WORKER" ? first : null;
  check("firstTranscriptReceipt", first?.receipt ?? null, value => value === "DIFF_REUSED", "DIFF_REUSED");
  check("sourceRunId", worker?.sourceRunId ?? null,
    value => value === "plain_058ef453-9949-4900-8e20-537ec764e251", "plain_058ef453-9949-4900-8e20-537ec764e251");
  check("runMetadataExpectedDiff", run.expectedDiff ?? null,
    value => value?.utf8Bytes === expected.utf8Bytes && value?.sha256 === expected.sha256, expected);
  check("savedDiffBytesAndHash", diff ? { utf8Bytes:diff.length, sha256:sha256(diff) } : null,
    value => value?.utf8Bytes === expected.utf8Bytes && value?.sha256 === expected.sha256, expected);

  const roleResults = {};
  for (const role of ["CRITIC", "JUDGE"]) {
    const dispatch = readTurn(turns, role, "DISPATCH_PENDING");
    const response = readTurn(turns, role, "RESPONSE_SAVED", dispatch?.turnId);
    const ack = readTurn(turns, role, "ACK_CONFIRMED", dispatch?.turnId);
    const responseIndex = response ? turns.indexOf(response) : -1;
    const ackIndex = ack ? turns.indexOf(ack) : -1;
    const persistedReceipt = response?.browserReceipt;
    const attachment = dispatch?.attachment ?? null;
    const conversationId = response?.conversationId ?? null;
    const roleCheck = {
      turnId:dispatch?.turnId ?? null,
      conversationId,
      attachment:attachment ? { utf8Bytes:attachment.utf8Bytes, sha256:attachment.sha256 } : null,
      persisted:persistedReceipt?.status === "PERSISTED" && persistedReceipt?.phase === "COMPLETED",
      persistedCaptureId:persistedReceipt?.captureId ?? null,
      ack:ackIndex > responseIndex && ack?.conversationId === conversationId,
    };
    roleResults[role.toLowerCase()] = roleCheck;
    output.attachment[role.toLowerCase()] = roleCheck.attachment;
    output.savedAck[role.toLowerCase()] = { persisted:roleCheck.persisted, ack:roleCheck.ack,
      captureId:roleCheck.persistedCaptureId, turnId:roleCheck.turnId };
    check(`${role.toLowerCase()}_turnAndConversation`, { turnId:roleCheck.turnId, conversationId },
      value => Boolean(value.turnId && value.conversationId), "saved response on a distinct conversation");
    check(`${role.toLowerCase()}_attachment`, roleCheck.attachment,
      value => value?.utf8Bytes === expected.utf8Bytes && value?.sha256 === expected.sha256, expected);
    check(`${role.toLowerCase()}_persisted_then_ack`, { persisted:roleCheck.persisted, ack:roleCheck.ack,
      responseIndex, ackIndex }, value => value.persisted && value.ack && value.responseIndex >= 0 && value.ackIndex > value.responseIndex,
    "PERSISTED response followed by same-turn ACK_CONFIRMED");
  }
  check("rolesUseDifferentConversations", [roleResults.critic.conversationId, roleResults.judge.conversationId],
    value => Boolean(value[0] && value[1] && value[0] !== value[1]), "Critic and Judge conversation IDs differ");

  const candidateMatch = wrapper.match(/const sourceRoot = path\.join\(repoRoot, ([^;]+)\);/u);
  const sourceRootSuffix = candidateMatch?.[1] ?? null;
  const candidateRoot = path.join(repoRoot, ".agent-controller", "plain-worker-8ed695aa-0246-4e5d-aa9e-746b5185fd26", "worktree");
  const candidateModule = path.join(candidateRoot, "src", "plain-run-history.js");
  const reader = await import(pathToFileURL(candidateModule).href);
  const candidateRun = await reader.readPlainRun(dataRoot, runId);
  const candidateCrossReviewSource = await reader.readPlainCrossReviewSource(dataRoot, runId);
  const savedRuns = await reader.listPlainRuns(dataRoot);
  const existingCrossReview = savedRuns.find(item => item.crossReviewSourceRunId === runId
    || item.taggedReview?.sourceRunId === runId) ?? null;
  check("candidate_readPlainRun", candidateRun ? { status:candidateRun.status, evidenceStatus:candidateRun.evidenceStatus } : null,
    value => value?.status === "COMPLETED" && value?.evidenceStatus === "VERIFIED", { status:"COMPLETED", evidenceStatus:"VERIFIED" });
  const candidateCrossSourceSummary = candidateCrossReviewSource ? {
    accepted:true,
    diffBytes:candidateCrossReviewSource.diffBytes?.length ?? null,
    diffSha256:candidateCrossReviewSource.diffBytes ? sha256(candidateCrossReviewSource.diffBytes) : null,
    replyRoles:candidateCrossReviewSource.replies?.map(reply => reply.role) ?? [],
  } : null;
  check("candidate_readPlainCrossReviewSource", candidateCrossSourceSummary,
    value => value?.accepted === true && value.diffBytes === expected.utf8Bytes && value.diffSha256 === expected.sha256
      && value.replyRoles.join(",") === "CRITIC,JUDGE",
    { accepted:true, diffBytes:expected.utf8Bytes, diffSha256:expected.sha256, replyRoles:["CRITIC", "JUDGE"] });
  output.readerStatus = candidateRun?.status === "COMPLETED" && candidateRun?.evidenceStatus === "VERIFIED"
    && candidateCrossSourceSummary?.accepted === true ? "READER_VERIFIED" : "READER_VERIFICATION_FAILED";
  output.existingCrossReview = existingCrossReview ? {
    status:existingCrossReview.status,
    runId:existingCrossReview.runId,
    attachment:existingCrossReview.turns.filter(turn => turn.receipt === "DISPATCH_PENDING")
      .map(turn => ({ role:turn.role, utf8Bytes:turn.attachment?.utf8Bytes ?? null, sha256:turn.attachment?.sha256 ?? null })),
    receipts:existingCrossReview.turns.filter(turn => ["BROWSER_RECEIPT_PERSISTED", "ACK_CONFIRMED"].includes(turn.receipt))
      .map(turn => ({ role:turn.role, receipt:turn.receipt, turnId:turn.turnId,
        captureId:turn.browserReceipt?.captureId ?? null })),
  } : { status:"NONE_FOUND", runId:null, receipts:[] };
  if (existingCrossReview) output.crossReviewRunId = existingCrossReview.runId;

  output.attachment.critic = roleResults.critic.attachment;
  output.attachment.judge = roleResults.judge.attachment;
  output.savedAck.critic = { persisted:roleResults.critic.persisted, ack:roleResults.critic.ack,
    captureId:roleResults.critic.persistedCaptureId, turnId:roleResults.critic.turnId };
  output.savedAck.judge = { persisted:roleResults.judge.persisted, ack:roleResults.judge.ack,
    captureId:roleResults.judge.persistedCaptureId, turnId:roleResults.judge.turnId };

  let candidateHead = null, candidateDirty = [];
  try {
    ({ stdout:candidateHead } = await execFileAsync("git", ["-C", candidateRoot, "rev-parse", "HEAD"], { cwd:repoRoot }));
    const { stdout } = await execFileAsync("git", ["-C", candidateRoot, "status", "--porcelain"], { cwd:repoRoot });
    candidateDirty = stdout.split(/\r?\n/u).filter(Boolean);
  } catch (error) {
    output.remainingBlockers.push({ field:"candidateGitIdentity", expected:"readable Git HEAD and status", actual:error.code ?? error.message });
  }
  const liveHealthStatus = "USER_REPORTED_HEALTHY_AND_WEB_CONNECTED; NOT A LOADED-SOURCE VERSION PROOF";
  const sourceRootProved = Boolean(sourceRootSuffix && wrapper.includes("const sourceRoot = path.join(repoRoot, \".agent-controller\", \"plain-worker-8ed695aa-0246-4e5d-aa9e-746b5185fd26\", \"worktree\")"));
  const candidateHistoryBytes = await readFile(candidateModule);
  output.application.fileHashes["currentDirtyCandidate:src/plain-run-history.js"] = sha256(candidateHistoryBytes);
  output.application.patchScopeVerified = false;
  output.application.baseline = {
    status:"BASELINE_UNVERIFIED",
    liveHealthStatus,
    wrapperSha256:sha256(Buffer.from(wrapper)),
    wrapperSourceRoot:sourceRootProved ? candidateRoot : null,
    candidateHead:candidateHead?.trim() ?? null,
    candidateDirtyPathCount:candidateDirty.length,
    outOfScopeDirtyPathCount:Math.max(0, candidateDirty.length - 1),
    allowedFileContainsOnlyRecoveryPatch:false,
    missingEvidence:[
      "A startup-bound module/build manifest proving which src/plain-run-history.js bytes the 56527 process loaded",
      "A clean baseline snapshot or attested source digest for every module loaded by 56527",
    ],
  };
  if (!sourceRootProved || candidateDirty.length > 0) {
    output.remainingBlockers.push({ field:"liveLoadedCodeBaseline", expected:"verified running source/module digest and clean or explicitly bounded source tree",
      actual:{ sourceRootProved, liveHealthStatus,
        candidateDirtyPathCount:candidateDirty.length,
        outOfScopeDirtyPathCount:Math.max(0, candidateDirty.length - 1), allowedFileContainsOnlyRecoveryPatch:false,
        candidateHead:candidateHead?.trim() ?? null } });
  }

  output.application.candidate = await buildCleanRecoveryCandidate(candidateRoot, candidateDirty);
  try {
    output.retryPreventionTest = output.application.candidate.candidateRoot
      ? await runRetryPreventionTest(output.application.candidate.candidateRoot)
      : { status:"NOT_RUN", reason:"isolated candidate copy unavailable" };
  } catch (error) {
    output.retryPreventionTest = { status:"FAILED", error:error.message, code:error.code ?? null };
    output.remainingBlockers.push({ field:"retryPreventionTest", expected:"existing and uncertain attempts never submit again",
      actual:{ message:error.message, code:error.code ?? null, passCount:error.passCount ?? null, failCount:error.failCount ?? null } });
  }
  if (output.application.candidate.status === "READER_VERIFIED") {
    output.application.baseline.status = output.application.candidate.baseKind === "STARTUP_SNAPSHOT"
      ? "STARTUP_SNAPSHOT_VERIFIED" : "BASELINE_UNVERIFIED";
    output.application.baseline.sourceKind = output.application.candidate.baseKind;
    output.application.baseline.sourceCommit = output.application.candidate.baseCommit;
    output.application.baseline.startupSnapshotVerified = output.application.candidate.baseKind === "STARTUP_SNAPSHOT";
    if (output.application.baseline.startupSnapshotVerified) output.application.baseline.missingEvidence = [];
    output.candidateApi = await probeCandidateApis(output.application.candidate.candidateRoot);
    output.candidateApiStatus = output.candidateApi.ready ? "API_VERIFIED" : "NOT_DEPLOYABLE";
  } else {
    output.candidateApi = { status:"NOT_RUN", reason:"candidate recovery reader did not verify" };
    output.candidateApiStatus = "NOT_RUN";
  }
  if (output.application.candidate.patchFiles) {
    output.application.allowedFiles = output.application.candidate.patchFiles;
    output.application.fileHashes = output.application.candidate.hashes;
    output.application.preparedCopy = output.application.candidate.candidateRoot;
    output.application.patchScopeVerified = output.application.candidate.status === "READER_VERIFIED"
      && JSON.stringify([...output.application.candidate.patchFiles].sort())
        === JSON.stringify(["src/plain-run-history.js", "src/plain-run-recovery-batch07.js"].sort());
  }

  const evidenceOkay = output.evidenceChecks.every(item => item.status === "PASS");
  const readerOkay = evidenceOkay && output.readerStatus === "READER_VERIFIED"
    && output.application.candidate.status === "READER_VERIFIED";
  const baselineOkay = output.application.baseline.status === "STARTUP_SNAPSHOT_VERIFIED";
  const patchOkay = output.application.patchScopeVerified === true;
  const apiOkay = output.candidateApiStatus === "API_VERIFIED";
  const retryOkay = output.retryPreventionTest?.status === "PASSED";
  const cutoverApproved = process.argv.includes("--cutover-approved");
  output.preparationStatus = !evidenceOkay || output.readerStatus !== "READER_VERIFIED" ? "READER_VERIFICATION_FAILED" : "READER_VERIFIED";
  if (!baselineOkay) output.remainingBlockers.push({ field:"cutoverBaseline", expected:"startup-bound source snapshot or verified deployment bundle",
    actual:output.application.baseline.missingEvidence });
  if (!apiOkay) output.remainingBlockers.push({ field:"candidateApis", expected:"registered tab-preflight, saved-source validation, and cross-review routes with HTTP acceptance proof",
    actual:output.candidateApi });
  if (!retryOkay) output.remainingBlockers.push({ field:"retryPrevention", expected:"passing no-resend-on-uncertain-result check",
    actual:output.retryPreventionTest });

  const cutoverReady = readerOkay && baselineOkay && patchOkay && apiOkay && retryOkay && cutoverApproved;
  if (cutoverReady) {
    output.cutoverStatus = "CUTOVER_READY";
    const adapterPath = process.env.B07_CUTOVER_ADAPTER;
    if (!adapterPath) {
      output.cutoverStatus = "BLOCKED_ADAPTER_MISSING";
      output.remainingBlockers.push({ field:"cutoverAdapter", expected:"B07_CUTOVER_ADAPTER implementing protected-state snapshot, apply/restart, live Run read, tab preflight, cross-review lookup/start-once/read",
        actual:null });
    } else {
      try {
        await executeCutover(adapterPath, output.application.candidate, runId);
      } catch (error) {
        output.cutoverStatus = "CUTOVER_FAILED_CLOSED";
        output.remainingBlockers.push({ field:"cutoverExecution", expected:"protected state unchanged; live Run COMPLETED / VERIFIED; cross-review receipts valid",
          actual:{ code:error.code ?? error.name, message:error.message, missing:error.missing ?? null } });
      }
    }
  } else if (cutoverApproved) {
    output.cutoverStatus = "BLOCKED_PREREQUISITES";
  } else if (readerOkay && baselineOkay && patchOkay && apiOkay && retryOkay) {
    output.cutoverStatus = "AWAITING_APPROVED_MODE";
  } else {
    output.cutoverStatus = "NOT_READY";
  }

  // Guard the hard-coded target and fail-closed status mapping against accidental edits.
  assert.equal(run.runId, runId);
  assert.equal(expected.utf8Bytes, 142635);
  assert.equal(expected.sha256, "0e50b1130fb3e55f87dc48ffdd8993a7f3b1b3f2100fe01ae12462404f6492ce");
  process.stdout.write(`${JSON.stringify(output)}\n`);
  const requestedModeCompleted = cutoverApproved
    ? output.crossReviewStatus === "CROSS_REVIEW_VERIFIED"
    : output.preparationStatus === "READER_VERIFIED" && output.retryPreventionTest?.status === "PASSED"
      && output.candidateApi?.status === "HTTP_PROBED";
  process.exitCode = requestedModeCompleted ? 0 : 2;
} catch (error) {
  output.preparationStatus = "VALIDATION_FAILED";
  output.remainingBlockers.push({ field:"scriptExecution", expected:"all evidence and reader checks complete", actual:error.code ?? error.message });
  process.stdout.write(`${JSON.stringify(output)}\n`);
  process.exitCode = 1;
}
