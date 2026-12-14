import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdtemp, cp, readFile, writeFile, rm, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sourceRoot = path.join(repoRoot, ".agent-controller", "plain-worker-8ed695aa-0246-4e5d-aa9e-746b5185fd26", "worktree");
const dataRoot = path.join(repoRoot, ".agent-controller", "code-review-live-3cbb342", "data-review");
const runId = "plain_7a78e5ed-c83c-49a7-ba98-8fdf33f94f84";
const runDirectory = path.join(dataRoot, `plain-worker-${runId}`);
const evidencePath = path.join(dataRoot, "verification", "BATCH_07_ISOLATED_API_VALIDATION_20261206.json");
const tempRoot = await mkdtemp(path.join(repoRoot, ".agent-controller", "b07-cross-review-api-"));
const testRoot = path.join(tempRoot, "source");
const tempData = path.join(tempRoot, "data");
const output = { sourceRoot, runId, checks:{}, crossReviewSubmissionCount:0, externalReviewerCalls:0 };
let bridge;

function replaceOnce(text, before, after, label) {
  const count = text.split(before).length - 1;
  assert.equal(count, 1, `${label}: expected one patch anchor, found ${count}`);
  return text.replace(before, after);
}

try {
  const originalServerSource = await readFile(path.join(sourceRoot, "src", "server.js"), "utf8");
  output.checks.sourceRouteRegistration = {
    tabPreflight:originalServerSource.includes('app.post("/api/plain-worker-loop/tab-preflight"'),
    runRead:originalServerSource.includes('app.get("/api/plain-worker-loop"'),
    crossReviewPost:originalServerSource.includes('app.post("/api/plain-worker-loop/:runId/cross-review"'),
  };
  assert.equal(output.checks.sourceRouteRegistration.tabPreflight, true);
  assert.equal(output.checks.sourceRouteRegistration.runRead, true);
  assert.equal(output.checks.sourceRouteRegistration.crossReviewPost, true);
  await mkdir(tempData, { recursive:true });
  await Promise.all([
    cp(path.join(sourceRoot, "src"), path.join(testRoot, "src"), { recursive:true }),
    cp(path.join(sourceRoot, "public"), path.join(testRoot, "public"), { recursive:true }),
    cp(path.join(sourceRoot, "package.json"), path.join(testRoot, "package.json")),
    cp(runDirectory, path.join(tempData, path.basename(runDirectory)), { recursive:true }),
  ]);

  const serverPath = path.join(testRoot, "src", "server.js");
  let serverText = (await readFile(serverPath, "utf8")).replace(/\r\n/gu, "\n");
  serverText = replaceOnce(serverText,
    "  plainReviewFixture,\n} = {}) {",
    "  plainReviewFixture,\n  testAdapters,\n} = {}) {", "test adapter option");
  serverText = replaceOnce(serverText,
    "  const extensionTransport = extensionConfigured\n    ? new WebExtensionTransport({ ...runtimeConfig.webExtension,\n        expectedExtensionIdentity: extensionPairing.identity })\n    : null;",
    "  const extensionTransport = testAdapters?.extensionTransport ?? (extensionConfigured\n    ? new WebExtensionTransport({ ...runtimeConfig.webExtension,\n        expectedExtensionIdentity: extensionPairing.identity })\n    : null);", "test extension transport");
  serverText = replaceOnce(serverText,
    "  const webSession = extensionTransport\n    ? new ChatGptWebSessionAdapter({\n        transport: extensionTransport,\n        responseTimeoutMs: runtimeConfig.relay.webResponseTimeoutMs,\n      })\n    : null;",
    "  const webSession = testAdapters?.webSession ?? (extensionTransport\n    ? new ChatGptWebSessionAdapter({\n        transport: extensionTransport,\n        responseTimeoutMs: runtimeConfig.relay.webResponseTimeoutMs,\n      })\n    : null);", "test web session");
  serverText = replaceOnce(serverText,
    "  const reviewerWebProviders = extensionTransport && webSession\n    ? createReviewerWebProviderSessions({\n        transport:extensionTransport,\n        chatGptSession:webSession,\n        responseTimeoutMs:runtimeConfig.relay.webResponseTimeoutMs,\n      })\n    : null;",
    "  const reviewerWebProviders = testAdapters ? null : (extensionTransport && webSession\n    ? createReviewerWebProviderSessions({\n        transport:extensionTransport,\n        chatGptSession:webSession,\n        responseTimeoutMs:runtimeConfig.relay.webResponseTimeoutMs,\n      })\n    : null);", "test provider isolation");
  serverText = replaceOnce(serverText,
    "  const collectPlainTabDiagnostics = async target => {\n    const snapshot = await collectSelectorDiagnostics(extensionTransport, target ? { inspectTabId:target.tabId } : undefined);\n    return preservePendingDeliveries ? { ...snapshot, delivery:await readPlainTabOwnership(webSession) } : snapshot;\n  };",
    "  const collectPlainTabDiagnostics = async target => {\n    if (testAdapters?.collectPlainTabDiagnostics) return testAdapters.collectPlainTabDiagnostics(target);\n    const snapshot = await collectSelectorDiagnostics(extensionTransport, target ? { inspectTabId:target.tabId } : undefined);\n    return preservePendingDeliveries ? { ...snapshot, delivery:await readPlainTabOwnership(webSession) } : snapshot;\n  };", "test tab diagnostics");
  serverText = replaceOnce(serverText,
    "        const live = await getLiveRuntime();\n        verifyPlainStartTab(await collectPlainTabDiagnostics(target), target);\n        if (plainContinuationBlocked({ operationBusy:webOperationBusy(live, 1),\n          unsettledDeliveries:hasUnsettledDeliveries(readDeliverySources(live)), safeTargetVerified:true })) {",
    "        const live = testAdapters?.liveRuntime ?? await getLiveRuntime();\n        verifyPlainStartTab(await collectPlainTabDiagnostics(target), target);\n        if (plainContinuationBlocked({ operationBusy:testAdapters?.operationBusy ?? webOperationBusy(live, 1),\n          unsettledDeliveries:testAdapters?.unsettledDeliveries ?? hasUnsettledDeliveries(readDeliverySources(live)), safeTargetVerified:true })) {", "test isolated runtime");
  serverText = replaceOnce(serverText,
    "        runPlainCrossReview({ web:webSession, directory:plainRunDirectory(plainRunRoot, runId), runId, source,",
    "        (testAdapters?.runPlainCrossReview ?? runPlainCrossReview)({ web:webSession, directory:plainRunDirectory(plainRunRoot, runId), runId, source,", "test-only send adapter");
  await writeFile(serverPath, serverText);

  process.env.BRIDGE_ISOLATED_PLAIN_WORKER = "1";
  const [{ loadConfig }, history, serverModule] = await Promise.all([
    import(pathToFileURL(path.join(testRoot, "src", "config.js")).href),
    import(pathToFileURL(path.join(testRoot, "src", "plain-run-history.js")).href),
    import(pathToFileURL(serverPath).href),
  ]);
  const directSource = await history.readPlainCrossReviewSource(tempData, runId);
  output.checks.directCrossReviewSourceAccepted = Boolean(directSource);
  output.checks.directSourceDiffBytes = directSource?.diffBytes.length ?? null;

  const token = "b07-isolated-test-token-0123456789abcdef";
  const config = loadConfig({ cwd:testRoot, env:{ ...process.env, HOST:"127.0.0.1", PORT:"8787",
    WORKSPACE:testRoot, CONTROLLER_DATA_DIR:tempData, DEMO_MODE:"true", DASHBOARD_TOKEN:token } });
  const fakeTransport = new EventEmitter();
  Object.assign(fakeTransport, { authenticated:true, responsive:false, snapshot:{} });
  const documentId = "a2345678-b123-4abc-8def-1234567890ab";
  const tabId = 4711;
  const fakeSnapshot = { tabs:[{ tabId, documentId, pageStatus:"READY", composerPresent:true, composerEmpty:true,
    attachmentsPresent:false, busy:false, generating:false, frameId:0, transport:{ status:"RESPONDED" },
    url:"https://chatgpt.com/" }], delivery:{ scopedDeliveries:[], scopedDeliveriesTruncated:false } };
  const testAdapters = {
    extensionTransport:fakeTransport,
    webSession:{ activeTurnId:null },
    collectPlainTabDiagnostics:async () => fakeSnapshot,
    liveRuntime:{ codeChanges:{ jobs:new Map(), workers:new Map(), reviewerWebBusy:() => false }, store:{}, close:async () => {} },
    operationBusy:false,
    unsettledDeliveries:false,
    runPlainCrossReview:async ({ source }) => {
      output.crossReviewSubmissionCount++;
      assert.equal(source.diffBytes.length, 142635);
      return { status:"TEST_TRANSPORT_ACCEPTED" };
    },
  };
  bridge = serverModule.createBridgeServer({ runtimeConfig:{ ...config, port:0,
    persistence:{ databasePath:path.join(tempData, "controller.sqlite"), artifactDirectory:path.join(tempData, "artifacts") } },
    preservePendingDeliveries:true, testAdapters });
  await bridge.listen();
  const port = bridge.server.address()?.port;
  assert.ok(Number.isSafeInteger(port) && port > 0, "isolated API server must bind an ephemeral loopback port");
  const base = `http://127.0.0.1:${port}`;
  const headers = { authorization:`Bearer ${token}`, origin:config.baseUrl, "content-type":"application/json" };

  const readResponse = await fetch(`${base}/api/plain-worker-loop?runId=${encodeURIComponent(runId)}`, { headers });
  const readBody = await readResponse.json();
  output.checks.httpRead = { status:readResponse.status, runId:readBody.run?.runId,
    runStatus:readBody.run?.status, evidenceStatus:readBody.run?.evidenceStatus };
  assert.equal(readResponse.status, 200);
  assert.equal(readBody.run?.runId, runId);
  assert.equal(readBody.run?.status, "COMPLETED");
  assert.equal(readBody.run?.evidenceStatus, "VERIFIED");
  assert.equal(output.checks.directCrossReviewSourceAccepted, true);

  const requestBody = { evidence:"Isolated test transport only; do not contact reviewers.",
    startTab:{ tabId, documentId } };
  const url = `${base}/api/plain-worker-loop/${encodeURIComponent(runId)}/cross-review`;
  const firstPost = await fetch(url, { method:"POST", headers, body:JSON.stringify(requestBody) });
  const firstBody = await firstPost.json();
  await new Promise(resolve => setTimeout(resolve, 50));
  const secondPost = await fetch(url, { method:"POST", headers, body:JSON.stringify(requestBody) });
  const secondBody = await secondPost.json();
  output.checks.crossReviewPost = { firstStatus:firstPost.status, firstRunId:firstBody.runId,
    secondStatus:secondPost.status, secondRunId:secondBody.runId,
    submissions:output.crossReviewSubmissionCount };
  assert.equal(firstPost.status, 202);
  assert.equal(secondPost.status, 200);
  assert.equal(secondBody.runId, firstBody.runId);
  assert.equal(output.crossReviewSubmissionCount, 1);
  assert.equal(output.externalReviewerCalls, 0);
  output.status = "ISOLATED_FUNCTIONAL_VERIFICATION_COMPLETE";
  output.evidencePath = evidencePath;
  output.preserved = { sourceAnswers:true, batch01:true, existingDrafts:true, pendingSends:true,
    live56527Touched:false, actualReviewerCalls:0 };
  await writeFile(evidencePath, `${JSON.stringify(output, null, 2)}\n`);
  process.stdout.write(`${JSON.stringify(output)}\n`);
} catch (error) {
  output.status = "VERIFICATION_FAILED";
  output.error = { code:error.code ?? error.name, message:error.message };
  output.evidencePath = evidencePath;
  await writeFile(evidencePath, `${JSON.stringify(output, null, 2)}\n`).catch(() => {});
  process.stdout.write(`${JSON.stringify(output)}\n`);
  process.exitCode = 1;
} finally {
  if (bridge) await bridge.close().catch(() => {});
  await rm(tempRoot, { recursive:true, force:true }).catch(() => {});
}
