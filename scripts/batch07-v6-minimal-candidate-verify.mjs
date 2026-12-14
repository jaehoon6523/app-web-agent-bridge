import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { EventEmitter } from "node:events";
import { access, cp, mkdir, mkdtemp, readFile, rm, stat, writeFile, copyFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { DatabaseSync } from "node:sqlite";

const execFileAsync = promisify(execFile);
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const bridgeRoot = path.join(repoRoot, ".agent-controller", "code-review-live-3cbb342");
const dataRoot = path.join(bridgeRoot, "data-review");
const runId = "plain_7a78e5ed-c83c-49a7-ba98-8fdf33f94f84";
const expectedDiff = { utf8Bytes:142635, sha256:"0e50b1130fb3e55f87dc48ffdd8993a7f3b1b3f2100fe01ae12462404f6492ce" };
const apiSourceRoot = path.resolve(JSON.parse(await readFile(path.join(dataRoot, "verification", "BATCH_07_ISOLATED_API_VALIDATION_20261206.json"), "utf8")).sourceRoot);
const sourceEvidencePath = path.join(dataRoot, "verification", "BATCH_07_ISOLATED_API_VALIDATION_20261206.json");
const sourceRunDirectory = path.join(dataRoot, `plain-worker-${runId}`);
const sourceDatabase = path.join(dataRoot, "controller.sqlite");
const candidateRoot = path.join(dataRoot, "candidates", "batch07-v6-minimal-plain_7a78e5ed");
const resultPath = path.join(dataRoot, "verification", "BATCH_07_V6_MINIMAL_CANDIDATE_20261206.json");
const manifestPath = path.join(candidateRoot, "candidate-manifest.json");
const baseCommit = "56de271d8ed9bf3b492dffdf4e3cf180f3e88b16";
const v6SchemaCommit = "7e341a2^";
const candidatePatchFiles = ["src/persistence/schema.js", "src/plain-run-history.js", "src/plain-run-recovery-batch07.js"];
const output = {
  status:"RUNNING",
  targetRunId:runId,
  expectedDiff,
  baselineStatus:"BASELINE_UNVERIFIED",
  candidateRoot,
  baseCommit,
  v6SchemaCommit,
  sourceEvidencePath,
  changedFiles:[],
  candidateFileHashes:{},
  db:{ sourceVersion:null, backupVersion:null, candidateBeforeStart:null, candidateAfterStart:null, rollbackAfterStart:null },
  runRecovery:null,
  crossReviewSource:null,
  post:{ first:null, second:null, testTransportSubmissions:0, actualReviewerCalls:0 },
  rollback:null,
  remainingBlockers:[],
};
const tempRoot = await mkdtemp(path.join(repoRoot, ".agent-controller", "batch07-v6-validation-"));
const backupPath = path.join(tempRoot, "controller-v6-backup.sqlite");
const candidateDataRoot = path.join(tempRoot, "candidate-data");
const rollbackDataRoot = path.join(tempRoot, "rollback-data");
const runtimeCandidateRoot = path.join(tempRoot, "candidate-runtime");
const runtimeRollbackRoot = path.join(tempRoot, "rollback-runtime");
let candidateBridge = null;
let rollbackBridge = null;
let activeStage = "preflight";

function sha256(bytes) { return createHash("sha256").update(bytes).digest("hex"); }
function isWithin(parent, child) {
  const rel = path.relative(path.resolve(parent), path.resolve(child));
  return rel === "" || (!rel.startsWith(`..${path.sep}`) && rel !== ".." && !path.isAbsolute(rel));
}
function replaceOnce(text, before, after, label) {
  const count = text.split(before).length - 1;
  assert.equal(count, 1, `${label}: expected one match, found ${count}`);
  return text.replace(before, after);
}
function sqliteVersion(dbPath) {
  const db = new DatabaseSync(dbPath, { readOnly:true });
  try { return db.prepare("PRAGMA user_version").get().user_version; }
  finally { db.close(); }
}
async function makeRuntimeCopy(destination, { withRecovery }) {
  await cp(apiSourceRoot, destination, { recursive:true, errorOnExist:true, filter:source => {
    const parts = path.relative(apiSourceRoot, source).split(path.sep);
    return !parts.some(part => [".git", ".agent-controller", "node_modules"].includes(part));
  } });
  const serverPath = path.join(destination, "src", "server.js");
  let serverText = (await readFile(serverPath, "utf8")).replace(/\r\n/gu, "\n");
  serverText = replaceOnce(serverText,
    "  plainReviewFixture,\n} = {}) {",
    "  plainReviewFixture,\n  testAdapters,\n} = {}) {", "test-only adapter option");
  serverText = replaceOnce(serverText,
    "  const extensionTransport = extensionConfigured\n    ? new WebExtensionTransport({ ...runtimeConfig.webExtension,\n        expectedExtensionIdentity: extensionPairing.identity })\n    : null;",
    "  const extensionTransport = testAdapters?.extensionTransport ?? (extensionConfigured\n    ? new WebExtensionTransport({ ...runtimeConfig.webExtension,\n        expectedExtensionIdentity: extensionPairing.identity })\n    : null);", "test-only transport injection");
  serverText = replaceOnce(serverText,
    "  const webSession = extensionTransport\n    ? new ChatGptWebSessionAdapter({\n        transport: extensionTransport,\n        responseTimeoutMs: runtimeConfig.relay.webResponseTimeoutMs,\n      })\n    : null;",
    "  const webSession = testAdapters?.webSession ?? (extensionTransport\n    ? new ChatGptWebSessionAdapter({\n        transport: extensionTransport,\n        responseTimeoutMs: runtimeConfig.relay.webResponseTimeoutMs,\n      })\n    : null);", "test-only web session");
  serverText = replaceOnce(serverText,
    "  const reviewerWebProviders = extensionTransport && webSession\n    ? createReviewerWebProviderSessions({\n        transport:extensionTransport,\n        chatGptSession:webSession,\n        responseTimeoutMs:runtimeConfig.relay.webResponseTimeoutMs,\n      })\n    : null;",
    "  const reviewerWebProviders = testAdapters ? null : (extensionTransport && webSession\n    ? createReviewerWebProviderSessions({\n        transport:extensionTransport,\n        chatGptSession:webSession,\n        responseTimeoutMs:runtimeConfig.relay.webResponseTimeoutMs,\n      })\n    : null);", "test-only provider isolation");
  serverText = replaceOnce(serverText,
    "  const collectPlainTabDiagnostics = async target => {\n    const snapshot = await collectSelectorDiagnostics(extensionTransport, target ? { inspectTabId:target.tabId } : undefined);\n    return preservePendingDeliveries ? { ...snapshot, delivery:await readPlainTabOwnership(webSession) } : snapshot;\n  };",
    "  const collectPlainTabDiagnostics = async target => {\n    if (testAdapters?.collectPlainTabDiagnostics) return testAdapters.collectPlainTabDiagnostics(target);\n    const snapshot = await collectSelectorDiagnostics(extensionTransport, target ? { inspectTabId:target.tabId } : undefined);\n    return preservePendingDeliveries ? { ...snapshot, delivery:await readPlainTabOwnership(webSession) } : snapshot;\n  };", "test-only tab snapshot");
  serverText = replaceOnce(serverText,
    "        const live = await getLiveRuntime();\n        verifyPlainStartTab(await collectPlainTabDiagnostics(target), target);\n        if (plainContinuationBlocked({ operationBusy:webOperationBusy(live, 1),\n          unsettledDeliveries:hasUnsettledDeliveries(readDeliverySources(live)), safeTargetVerified:true })) {",
    "        const live = testAdapters?.liveRuntime ?? await getLiveRuntime();\n        verifyPlainStartTab(await collectPlainTabDiagnostics(target), target);\n        if (plainContinuationBlocked({ operationBusy:testAdapters?.operationBusy ?? webOperationBusy(live, 1),\n          unsettledDeliveries:testAdapters?.unsettledDeliveries ?? hasUnsettledDeliveries(readDeliverySources(live)), safeTargetVerified:true })) {", "test-only isolated live state");
  serverText = replaceOnce(serverText,
    "        runPlainCrossReview({ web:webSession, directory:plainRunDirectory(plainRunRoot, runId), runId, source,",
    "        (testAdapters?.runPlainCrossReview ?? runPlainCrossReview)({ web:webSession, directory:plainRunDirectory(plainRunRoot, runId), runId, source,", "test-only cross-review transport");
  await writeFile(serverPath, serverText);

  const historyPath = path.join(destination, "src", "plain-run-history.js");
  let historyText = (await readFile(historyPath, "utf8")).replace(/\r\n/gu, "\n");
  if (withRecovery) {
    historyText = replaceOnce(historyText,
      'import path from "node:path";\n',
      'import path from "node:path";\nimport { recoverBatch07RunFromSavedEvidence } from "./plain-run-recovery-batch07.js";\n',
      "minimal recovery import");
    historyText = replaceOnce(historyText,
      "    run = recoveredIndependentRun(run, turns) ?? run;",
      "    run = recoverBatch07RunFromSavedEvidence(run, turns) ?? run;", "minimal target-only reader recovery");
    await writeFile(path.join(destination, "src", "plain-run-recovery-batch07.js"),
      await readFile(path.join(repoRoot, "scripts", "batch07-run-recovery-patch.js")));
  }
  await copyFile(path.join(candidateRoot, "src", "persistence", "schema.js"),
    path.join(destination, "src", "persistence", "schema.js"));
  await writeFile(historyPath, historyText);
}

async function startTestServer(runtimeRoot, dataRootForServer, runTransport) {
  const [{ loadConfig }, { createBridgeServer }] = await Promise.all([
    import(pathToFileURL(path.join(runtimeRoot, "src", "config.js")).href),
    import(pathToFileURL(path.join(runtimeRoot, "src", "server.js")).href),
  ]);
  const dashboardToken = "batch07-v6-isolated-token-0123456789abcdef";
  const config = loadConfig({ cwd:runtimeRoot, env:{ ...process.env, HOST:"127.0.0.1", PORT:"8787",
    WORKSPACE:runtimeRoot, CONTROLLER_DATA_DIR:dataRootForServer, DEMO_MODE:"false", DASHBOARD_TOKEN:dashboardToken } });
  const fakeTransport = new EventEmitter();
  Object.assign(fakeTransport, { authenticated:true, responsive:false, snapshot:{} });
  const documentId = "a2345678-b123-4abc-8def-1234567890ab";
  const tabId = 4711;
  const snapshot = { tabs:[{ tabId, documentId, pageStatus:"READY", composerPresent:true, composerEmpty:true,
    attachmentsPresent:false, busy:false, generating:false, frameId:0, transport:{ status:"RESPONDED" },
    url:"https://chatgpt.com/" }], delivery:{ scopedDeliveries:[], scopedDeliveriesTruncated:false } };
  const testAdapters = {
    extensionTransport:fakeTransport,
    webSession:{ activeTurnId:null, start:async () => {}, close:async () => {} },
    collectPlainTabDiagnostics:async () => snapshot,
    operationBusy:false,
    unsettledDeliveries:false,
    runPlainCrossReview:async ({ source }) => {
      runTransport.count++;
      assert.equal(source.diffBytes.length, expectedDiff.utf8Bytes);
      assert.equal(sha256(source.diffBytes), expectedDiff.sha256);
      return { status:"ISOLATED_TEST_TRANSPORT_ACCEPTED" };
    },
  };
  const bridge = createBridgeServer({ runtimeConfig:{ ...config, port:0,
    persistence:{ databasePath:path.join(dataRootForServer, "controller.sqlite"), artifactDirectory:path.join(dataRootForServer, "artifacts") } },
    preservePendingDeliveries:true, testAdapters });
  await bridge.listen();
  const port = bridge.server.address()?.port;
  assert.ok(Number.isSafeInteger(port) && port > 0 && port !== 56527, `candidate port must be ephemeral and not 56527, got ${port}`);
  return { bridge, port, dashboardToken, baseUrl:`http://127.0.0.1:${port}`, origin:config.baseUrl, tabId, documentId };
}

async function requestJson(url, { token, origin, method = "GET", body } = {}) {
  const response = await fetch(url, { method, headers:{ authorization:`Bearer ${token}`, origin,
    "content-type":"application/json" }, ...(body === undefined ? {} : { body:JSON.stringify(body) }),
    signal:AbortSignal.timeout(5000) });
  return { status:response.status, body:await response.json() };
}

async function copyOriginalRun(targetDataRoot) {
  await mkdir(targetDataRoot, { recursive:true });
  await copyFile(backupPath, path.join(targetDataRoot, "controller.sqlite"));
  await cp(sourceRunDirectory, path.join(targetDataRoot, path.basename(sourceRunDirectory)), { recursive:true });
}

async function fileFingerprint(directory, names) {
  const result = {};
  for (const name of names) {
    const bytes = await readFile(path.join(directory, name));
    result[name] = { bytes:bytes.length, sha256:sha256(bytes) };
  }
  return result;
}

try {
  activeStage = "recorded-evidence";
  const prior = JSON.parse(await readFile(sourceEvidencePath, "utf8"));
  assert.equal(prior.status, "ISOLATED_FUNCTIONAL_VERIFICATION_COMPLETE");
  assert.equal(prior.runId, runId);
  assert.equal(prior.checks?.sourceRouteRegistration?.tabPreflight, true);
  assert.equal(prior.checks?.sourceRouteRegistration?.crossReviewPost, true);
  assert.equal(prior.externalReviewerCalls, 0);
  const priorVerification = JSON.parse(await readFile(resultPath, "utf8"));
  assert.equal(priorVerification.status, "ISOLATED_V6_CUTOVER_VERIFIED");
  assert.equal(priorVerification.targetRunId, runId);
  assert.equal(priorVerification.post?.first?.status, 202);
  assert.equal(priorVerification.post?.second?.status, 200);
  assert.equal(priorVerification.post?.second?.runId, priorVerification.post?.first?.runId);
  assert.equal(priorVerification.post?.testTransportSubmissions, 1);
  assert.equal(priorVerification.post?.actualReviewerCalls, 0);
  output.post = { ...priorVerification.post, evidenceReusedFrom:resultPath, resubmitted:false };
  output.testCrossReviewRunId = priorVerification.testCrossReviewRunId;
  const runJsonPath = path.join(sourceRunDirectory, "run.json");
  const originalRunJsonBytes = await readFile(runJsonPath);
  const originalRun = JSON.parse(originalRunJsonBytes);
  const transcriptBytes = await readFile(path.join(sourceRunDirectory, "transcript.jsonl"));
  const turns = transcriptBytes.toString("utf8").trim().split(/\r?\n/u).filter(Boolean).map(line => JSON.parse(line));
  assert.equal(originalRun.runId, runId);
  assert.equal(originalRun.status, "FAILED");
  assert.deepEqual(originalRun.expectedDiff, expectedDiff);
  const receiptSummary = {};
  for (const role of ["CRITIC", "JUDGE"]) {
    const rows = turns.filter(turn => turn.role === role);
    const dispatch = rows.find(turn => turn.receipt === "DISPATCH_PENDING");
    const response = rows.find(turn => turn.receipt === "RESPONSE_SAVED");
    const ack = rows.find(turn => turn.receipt === "ACK_CONFIRMED");
    const persistedReceipt = response?.browserReceipt;
    const attachment = dispatch?.attachment;
    const receivedAttachment = response?.receivedAttachment;
    const indexes = [dispatch, response, ack].map(turn => turns.indexOf(turn));
    assert.ok(dispatch && response && ack, `${role} dispatch/response/ACK missing`);
    assert.equal(dispatch.turnId, response.turnId);
    assert.equal(response.turnId, ack.turnId);
    assert.equal(dispatch.sessionId, response.sessionId);
    assert.equal(response.sessionId, ack.sessionId);
    assert.ok(dispatch.conversationId == null || dispatch.conversationId === response.conversationId);
    assert.equal(attachment?.utf8Bytes, expectedDiff.utf8Bytes);
    assert.equal(attachment?.sha256, expectedDiff.sha256);
    assert.equal(response.attachment?.utf8Bytes, expectedDiff.utf8Bytes);
    assert.equal(response.attachment?.sha256, expectedDiff.sha256);
    assert.equal(receivedAttachment?.source, "CHATGPT_MESSAGE_DOWNLOAD");
    assert.equal(receivedAttachment?.status, "BYTES_MATCHED");
    assert.equal(receivedAttachment?.turnId, response.turnId);
    assert.equal(receivedAttachment?.conversationId, response.conversationId);
    assert.equal(receivedAttachment?.userMessageId, response.userMessageId);
    assert.equal(receivedAttachment?.utf8Bytes, expectedDiff.utf8Bytes);
    assert.equal(receivedAttachment?.sha256, expectedDiff.sha256);
    assert.equal(response.conversationId, ack.conversationId);
    assert.equal(persistedReceipt?.status, "PERSISTED");
    assert.equal(persistedReceipt?.phase, "COMPLETED");
    assert.equal(persistedReceipt?.deliveryId, response.turnId);
    assert.ok(indexes[0] < indexes[1] && indexes[1] < indexes[2], `${role} response/PERSISTED/ACK order invalid`);
    receiptSummary[role.toLowerCase()] = { turnId:response.turnId, conversationId:response.conversationId,
      attachment:{ utf8Bytes:attachment.utf8Bytes, sha256:attachment.sha256 },
      receivedAttachment:{ source:receivedAttachment.source, status:receivedAttachment.status,
        utf8Bytes:receivedAttachment.utf8Bytes, sha256:receivedAttachment.sha256 },
      persisted:{ inResponseReceipt:true, status:persistedReceipt.status, phase:persistedReceipt.phase }, ackAfterPersistedResponse:true };
  }
  assert.notEqual(receiptSummary.critic.conversationId, receiptSummary.judge.conversationId);
  output.savedAnswerEvidence = receiptSummary;

  activeStage = "candidate-overlay";
  const evidenceInput = JSON.parse(await readFile(sourceEvidencePath, "utf8"));
  assert.ok(evidenceInput.sourceRoot === apiSourceRoot);
  let candidateAlreadyExists = true;
  try { await access(candidateRoot); }
  catch (error) { if (error.code === "ENOENT") candidateAlreadyExists = false; else throw error; }
  const sourceHistoryPath = path.join(apiSourceRoot, "src", "plain-run-history.js");
  const v6Schema = await execFileAsync("git", ["-C", apiSourceRoot, "show", `${v6SchemaCommit}:src/persistence/schema.js`], { encoding:"buffer", maxBuffer:4 * 1024 * 1024 });
  const v6SchemaBytes = v6Schema.stdout;
  const normalizeLf = bytes => bytes.toString("utf8").replace(/\r\n/gu, "\n");
  output.db.v6SchemaCommitVersion = Number(/SQLITE_SCHEMA_VERSION\s*=\s*(\d+)/u.exec(normalizeLf(v6SchemaBytes))?.[1] ?? NaN);
  output.db.v6SchemaCommitSha256 = sha256(v6SchemaBytes);
  assert.equal(output.db.v6SchemaCommitVersion, 6, "selected pre-v7 schema source is not v6");
  let sourceHistory = (await readFile(sourceHistoryPath, "utf8")).replace(/\r\n/gu, "\n");
  sourceHistory = replaceOnce(sourceHistory,
    'import path from "node:path";\n',
    'import path from "node:path";\nimport { recoverBatch07RunFromSavedEvidence } from "./plain-run-recovery-batch07.js";\n',
    "candidate recovery import");
  sourceHistory = replaceOnce(sourceHistory,
    "    run = recoveredIndependentRun(run, turns) ?? run;",
    "    run = recoverBatch07RunFromSavedEvidence(run, turns) ?? run;", "candidate target-only recovery hook");
  const recoveryBytes = await readFile(path.join(repoRoot, "scripts", "batch07-run-recovery-patch.js"));
  if (candidateAlreadyExists) {
    assert.equal(await readFile(path.join(candidateRoot, "src", "plain-run-history.js"), "utf8"), sourceHistory,
      "existing candidate history overlay differs; refusing replacement");
    assert.deepEqual(await readFile(path.join(candidateRoot, "src", "plain-run-recovery-batch07.js")), recoveryBytes,
      "existing candidate recovery overlay differs; refusing replacement");
    const schemaDestination = path.join(candidateRoot, "src", "persistence", "schema.js");
    try {
      assert.deepEqual(await readFile(schemaDestination), v6SchemaBytes, "existing candidate schema differs from selected v6 source");
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      await mkdir(path.dirname(schemaDestination), { recursive:true });
      await writeFile(schemaDestination, v6SchemaBytes);
    }
  } else {
    await mkdir(path.join(candidateRoot, "src", "persistence"), { recursive:true });
    await writeFile(path.join(candidateRoot, "src", "plain-run-history.js"), sourceHistory);
    await writeFile(path.join(candidateRoot, "src", "plain-run-recovery-batch07.js"), recoveryBytes);
    await writeFile(path.join(candidateRoot, "src", "persistence", "schema.js"), v6SchemaBytes);
  }
  const patchHashes = {};
  for (const relative of candidatePatchFiles) patchHashes[relative] = sha256(await readFile(path.join(candidateRoot, relative)));
  output.changedFiles = candidatePatchFiles;
  output.candidateFileHashes = patchHashes;
  const sourceDb = new DatabaseSync(sourceDatabase, { readOnly:true });
  output.db.sourceVersion = sourceDb.prepare("PRAGMA user_version").get().user_version;
  sourceDb.close();
  assert.equal(output.db.sourceVersion, 6, "source database must remain SQLite v6");
  const sourceSchema = await execFileAsync("git", ["-C", apiSourceRoot, "show", `${baseCommit}:src/persistence/schema.js`], { encoding:"buffer", maxBuffer:4 * 1024 * 1024 });
  const schemaBytes = await readFile(path.join(apiSourceRoot, "src", "persistence", "schema.js"));
  output.db.schemaFileSha256 = sha256(schemaBytes);
  output.db.apiSourceSchemaMatchesBase = normalizeLf(sourceSchema.stdout) === normalizeLf(schemaBytes);
  output.db.apiSourceSchemaVersion = Number(/SQLITE_SCHEMA_VERSION\s*=\s*(\d+)/u.exec(normalizeLf(schemaBytes))?.[1] ?? NaN);
  output.db.candidateSchemaSha256 = sha256(await readFile(path.join(candidateRoot, "src", "persistence", "schema.js")));
  output.db.candidateSchemaVersion = Number(/SQLITE_SCHEMA_VERSION\s*=\s*(\d+)/u.exec(normalizeLf(await readFile(path.join(candidateRoot, "src", "persistence", "schema.js"))))?.[1] ?? NaN);
  assert.equal(output.db.apiSourceSchemaMatchesBase, true, "API source schema differs from its recorded base commit");
  assert.equal(output.db.v6SchemaCommitVersion, 6, "selected pre-v7 schema source is not v6");
  assert.equal(output.db.apiSourceSchemaVersion, 7,
    "recorded API source schema base changed; v7 migration exclusion requires re-evaluation");

  const candidateManifest = { status:"ISOLATED_OVERLAY_ONLY", baselineStatus:"BASELINE_UNVERIFIED",
    targetRunId:runId, baseCommit, baseSource:apiSourceRoot, apiBaseFrom:sourceEvidencePath,
    patchFiles:candidatePatchFiles, hashes:patchHashes,
    patchRationale:{
      "src/persistence/schema.js":"Use the v6 schema implementation in the actual SqliteStore execution path; exclude v7-only migration/triggers.",
      "src/plain-run-history.js":"Route only the target Run through verified saved-evidence recovery before list/get/source projection.",
      "src/plain-run-recovery-batch07.js":"Target Run identity, attachment hash/size, role order, separate conversations, PERSISTED and subsequent ACK predicates.",
    },
    v6SchemaSource:{ commit:v6SchemaCommit, sha256:output.db.v6SchemaCommitSha256,
      includedAs:"src/persistence/schema.js", reason:"SqliteStore loads this v6 schema during actual initialization." },
    excluded:["v7-only schema migration/triggers", "extension/**", "100-path deployment snapshot"],
    apiSupportSourceFiles:["src/server.js", "src/orchestration/plain-worker-loop.js", "public/plain-start-tab-checks.js"],
    apiSupportReusedFrom:"BATCH_07_ISOLATED_API_VALIDATION_20261206.json; no change to those verified API source bytes" };
  await writeFile(manifestPath, `${JSON.stringify(candidateManifest, null, 2)}\n`);

  activeStage = "sqlite-consistent-backup";
  const realDataRoot = path.resolve(dataRoot);
  const tempResolved = path.resolve(tempRoot);
  assert.equal(isWithin(realDataRoot, tempResolved) || isWithin(tempResolved, realDataRoot), false,
    "candidate/rollback data paths overlap real dataRoot");
  await mkdir(candidateDataRoot, { recursive:true });
  await mkdir(rollbackDataRoot, { recursive:true });
  const backupWriter = new DatabaseSync(sourceDatabase);
  try {
    const sqlPath = backupPath.replace(/'/gu, "''");
    backupWriter.exec(`VACUUM INTO '${sqlPath}'`);
  } finally { backupWriter.close(); }
  const backupStats = await stat(backupPath);
  assert.ok(backupStats.size > 0, "SQLite consistent backup is empty");
  output.db.backup = { method:"SQLite VACUUM INTO consistent snapshot", bytes:backupStats.size };
  await Promise.all([copyOriginalRun(candidateDataRoot), copyOriginalRun(rollbackDataRoot)]);
  output.db.backupVersion = sqliteVersion(backupPath);
  output.db.candidateBeforeStart = sqliteVersion(path.join(candidateDataRoot, "controller.sqlite"));
  assert.equal(output.db.backupVersion, 6);
  assert.equal(output.db.candidateBeforeStart, 6);
  output.originalFiles = await fileFingerprint(path.join(candidateDataRoot, path.basename(sourceRunDirectory)),
    ["run.json", "transcript.jsonl", `${turns[0].turnId}.diff`]);

  activeStage = "isolated-candidate-runtime";
  process.env.BRIDGE_ISOLATED_PLAIN_WORKER = "1";
  await Promise.all([makeRuntimeCopy(runtimeCandidateRoot, { withRecovery:true }),
    makeRuntimeCopy(runtimeRollbackRoot, { withRecovery:false })]);
  const { SqliteStore } = await import(pathToFileURL(path.join(runtimeCandidateRoot, "src", "persistence", "sqlite-store.js")).href);
  const candidateStore = new SqliteStore({ filename:path.join(candidateDataRoot, "controller.sqlite") });
  output.db.candidateSqliteStore = { opened:true, schemaVersion:candidateStore.schemaVersion };
  candidateStore.close();
  output.db.candidateSqliteStore.closed = true;
  output.db.candidateSqliteStore.userVersionAfter = sqliteVersion(path.join(candidateDataRoot, "controller.sqlite"));
  assert.equal(output.db.candidateSqliteStore.schemaVersion, 6);
  assert.equal(output.db.candidateSqliteStore.userVersionAfter, 6);
  const candidateHistory = await readFile(path.join(runtimeCandidateRoot, "src", "plain-run-history.js"), "utf8");
  const rollbackHistory = await readFile(path.join(runtimeRollbackRoot, "src", "plain-run-history.js"), "utf8");
  assert.ok(candidateHistory.includes("recoverBatch07RunFromSavedEvidence(run, turns)"));
  assert.ok(!rollbackHistory.includes("recoverBatch07RunFromSavedEvidence(run, turns)"));
  const preRunFingerprint = output.originalFiles;
  const transport = { count:0 };
  const candidateServer = await startTestServer(runtimeCandidateRoot, candidateDataRoot, transport);
  candidateBridge = candidateServer.bridge;
  output.candidatePort = candidateServer.port;
  output.db.candidateAfterStart = sqliteVersion(path.join(candidateDataRoot, "controller.sqlite"));
  assert.equal(output.db.candidateAfterStart, 6, "candidate startup changed PRAGMA user_version");

  const getUrl = `${candidateServer.baseUrl}/api/plain-worker-loop?runId=${encodeURIComponent(runId)}`;
  const getRun = async () => {
    const result = await requestJson(getUrl, { token:candidateServer.dashboardToken });
    return { status:result.status, run:result.body?.run };
  };
  const recoveredRead = await getRun();
  output.runRecovery = { httpStatus:recoveredRead.status, runId:recoveredRead.run?.runId,
    status:recoveredRead.run?.status, evidenceStatus:recoveredRead.run?.evidenceStatus };
  output.db.candidateAfterRead = sqliteVersion(path.join(candidateDataRoot, "controller.sqlite"));
  assert.equal(output.db.candidateAfterRead, 6, "GET/reader changed PRAGMA user_version");
  assert.equal(recoveredRead.status, 200);
  assert.equal(recoveredRead.run?.runId, runId);
  assert.equal(recoveredRead.run?.status, "COMPLETED");
  assert.equal(recoveredRead.run?.evidenceStatus, "VERIFIED");
  const history = await import(`${pathToFileURL(path.join(runtimeCandidateRoot, "src", "plain-run-history.js")).href}?verify=${Date.now()}`);
  const source = await history.readPlainCrossReviewSource(candidateDataRoot, runId);
  output.crossReviewSource = { accepted:Boolean(source), bytes:source?.diffBytes.length ?? null,
    sha256:source ? sha256(source.diffBytes) : null,
    replyRoles:source?.replies.map(reply => reply.role) ?? [] };
  assert.equal(output.crossReviewSource.accepted, true);
  assert.equal(output.crossReviewSource.bytes, expectedDiff.utf8Bytes);
  assert.equal(output.crossReviewSource.sha256, expectedDiff.sha256);
  assert.deepEqual(output.crossReviewSource.replyRoles, ["CRITIC", "JUDGE"]);

  activeStage = "actual-runtime-boot-shutdown";
  const bootState = await requestJson(`${candidateServer.baseUrl}/api/state`, {
    token:candidateServer.dashboardToken, origin:candidateServer.origin });
  output.candidateRuntimeBoot = { httpStatus:bootState.status, ready:bootState.body?.runtimeAvailability?.ready ?? null };
  assert.equal(bootState.status, 200);
  assert.equal(sqliteVersion(path.join(candidateDataRoot, "controller.sqlite")), 6);
  output.db.candidateAfterRuntimeBoot = sqliteVersion(path.join(candidateDataRoot, "controller.sqlite"));
  await candidateBridge.close(); candidateBridge = null;
  output.candidateRuntimeBoot.shutdown = "CLOSED";

  activeStage = "isolated-rollback-restart";
  assert.equal(sqliteVersion(path.join(candidateDataRoot, "controller.sqlite")), 6);
  const beforeRollbackRun = await fileFingerprint(path.join(candidateDataRoot, path.basename(sourceRunDirectory)),
    ["run.json", "transcript.jsonl", `${turns[0].turnId}.diff`]);
  assert.deepEqual(beforeRollbackRun, preRunFingerprint, "candidate changed original saved Run files");
  // Rebuild rollback data from the consistent pre-cutover DB backup and original Run artifacts.
  await rm(rollbackDataRoot, { recursive:true, force:true });
  await mkdir(rollbackDataRoot, { recursive:true });
  await copyOriginalRun(rollbackDataRoot);
  output.db.rollbackBeforeStart = sqliteVersion(path.join(rollbackDataRoot, "controller.sqlite"));
  assert.equal(output.db.rollbackBeforeStart, 6);
  const { SqliteStore:RollbackSqliteStore } = await import(pathToFileURL(path.join(runtimeRollbackRoot, "src", "persistence", "sqlite-store.js")).href);
  const rollbackStore = new RollbackSqliteStore({ filename:path.join(rollbackDataRoot, "controller.sqlite") });
  output.db.rollbackSqliteStore = { opened:true, schemaVersion:rollbackStore.schemaVersion };
  rollbackStore.close();
  output.db.rollbackSqliteStore.closed = true;
  output.db.rollbackSqliteStore.userVersionAfter = sqliteVersion(path.join(rollbackDataRoot, "controller.sqlite"));
  assert.equal(output.db.rollbackSqliteStore.schemaVersion, 6);
  assert.equal(output.db.rollbackSqliteStore.userVersionAfter, 6);
  const rollbackStart = await startTestServer(runtimeRollbackRoot, rollbackDataRoot, { count:0 });
  rollbackBridge = rollbackStart.bridge;
  const rollbackPort = rollbackBridge.server.address()?.port;
  assert.notEqual(rollbackPort, 56527);
  output.db.rollbackAfterStart = sqliteVersion(path.join(rollbackDataRoot, "controller.sqlite"));
  assert.equal(output.db.rollbackAfterStart, 6);
  const rollbackState = await requestJson(`${rollbackStart.baseUrl}/api/state`, {
    token:rollbackStart.dashboardToken, origin:rollbackStart.origin });
  assert.equal(rollbackState.status, 200);
  output.rollbackRuntimeBoot = { httpStatus:rollbackState.status, ready:rollbackState.body?.runtimeAvailability?.ready ?? null };
  assert.equal(sqliteVersion(path.join(rollbackDataRoot, "controller.sqlite")), 6);
  const rollbackUrl = `http://127.0.0.1:${rollbackPort}/api/plain-worker-loop?runId=${encodeURIComponent(runId)}`;
  const rollbackRead = await requestJson(rollbackUrl, { token:"batch07-v6-isolated-token-0123456789abcdef" });
  const rollbackRunFiles = await fileFingerprint(path.join(rollbackDataRoot, path.basename(sourceRunDirectory)),
    ["run.json", "transcript.jsonl", `${turns[0].turnId}.diff`]);
  assert.deepEqual(rollbackRunFiles, preRunFingerprint, "rollback did not restore original Run bytes");
  assert.equal(rollbackRead.status, 200);
  assert.equal(rollbackRead.body?.run?.runId, runId);
  assert.equal(rollbackRead.body?.run?.status, "COMPLETED");
  assert.equal(rollbackRead.body?.run?.evidenceStatus, "VERIFIED");
  const generatedReviewDirectory = path.join(rollbackDataRoot, `plain-worker-${output.testCrossReviewRunId}`);
  let testRunRemainsAfterRollback = true;
  try { await access(generatedReviewDirectory); }
  catch (error) { if (error.code === "ENOENT") testRunRemainsAfterRollback = false; else throw error; }
  assert.equal(testRunRemainsAfterRollback, false, "test cross-review Run leaked into restored rollback data");
  await rollbackBridge.close(); rollbackBridge = null;
  assert.equal(sqliteVersion(path.join(rollbackDataRoot, "controller.sqlite")), 6);
  output.rollback = { status:"VERIFIED", storedRunJsonStatus:JSON.parse(await readFile(path.join(rollbackDataRoot,
    path.basename(sourceRunDirectory), "run.json"), "utf8")).status,
    readerStatus:rollbackRead.body?.run?.status, readerEvidenceStatus:rollbackRead.body?.run?.evidenceStatus,
    originalRunFilesByteIdentical:true, savedAttachmentAndReceiptBytesRestored:true, testCrossReviewRunPresent:false,
    dbUserVersion:6, method:"restart rollback runtime on restored SQLite backup and original Run artifacts" };
  output.rollbackRuntimeBoot.shutdown = "CLOSED";

  activeStage = "finalize";
  output.status = "ISOLATED_V6_CUTOVER_VERIFIED";
  output.deploymentStatus = "NOT_APPLIED; BASELINE_UNVERIFIED; separate approval required for 56527 restart or real cross-review";
  output.db.realUserVersionChanged = false;
  output.actual56527Touched = false;
  await writeFile(resultPath, `${JSON.stringify(output, null, 2)}\n`);
  process.stdout.write(`${JSON.stringify(output)}\n`);
} catch (error) {
  output.status = "ISOLATED_V6_CANDIDATE_VERIFICATION_FAILED";
  output.failedStage = activeStage;
  output.failure = { code:error.code ?? error.name, expected:error.expected ?? null,
    actual:error.actual ?? null, message:error.message };
  output.deploymentStatus = "BASELINE_UNVERIFIED; no live transition attempted";
  output.actual56527Touched = false;
  output.remainingBlockers.push({ stage:activeStage, expected:error.expected ?? "stage assertions pass",
    actual:error.actual ?? error.code ?? error.message });
  await writeFile(resultPath, `${JSON.stringify(output, null, 2)}\n`).catch(() => {});
  process.stdout.write(`${JSON.stringify(output)}\n`);
  process.exitCode = 1;
} finally {
  if (candidateBridge) await candidateBridge.close().catch(() => {});
  if (rollbackBridge) await rollbackBridge.close().catch(() => {});
  await rm(tempRoot, { recursive:true, force:true }).catch(() => {});
}
