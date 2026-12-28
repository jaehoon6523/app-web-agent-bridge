import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { loadConfig } from '../../src/config.js';
import { queryFingerprint } from '../../src/orchestration/query-response-receipt.js';

const dir = path.dirname(fileURLToPath(import.meta.url));
const config = loadConfig();
const evidencePath = path.join(dir, 'H04-F02-0132-resume-live.jsonl');
const runId = 'query_749b39a9-0fb0-4934-a4d6-3a8c5959c3ff';
const requestId = 'ac4a324b-a64e-41f8-bd00-e212c9c4e3d6';
const turnId = 'plain_turn_212bd482-ec1a-4365-8d76-fb2e0f33b724';
const userMessageId = 'e29e3170-5a2c-49a1-821e-dfa7209a7de7';
const buildId = 'build-d78933e320ca81de37397107218740d95762f4885949254c73589632f610297b';
const sha = value => createHash('sha256').update(value).digest('hex');
const checkpoint = fs.existsSync(evidencePath)
  ? fs.readFileSync(evidencePath, 'utf8').split(/\r?\n/u).filter(Boolean).map(line => JSON.parse(line)) : [];
function record(stage, fields = {}) {
  const event = { stage, at: new Date().toISOString(), buildId, ...fields };
  fs.appendFileSync(evidencePath, JSON.stringify(event) + '\n', { encoding: 'utf8', flag: 'a' });
  checkpoint.push(event);
  console.log(JSON.stringify(event));
}
async function api(route, body) {
  const response = await fetch(new URL(route, config.baseUrl), {
    method: body === undefined ? 'GET' : 'POST',
    headers: { authorization: `Bearer ${config.dashboard.token}`,
      ...(body === undefined ? {} : { 'content-type': 'application/json', origin: new URL(config.baseUrl).origin }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(60000),
  });
  const data = await response.json().catch(() => ({}));
  return { status: response.status, data };
}
async function inspect() {
  const healthResult = await api('/api/health');
  assert.equal(healthResult.status, 200);
  const health = healthResult.data;
  assert.equal(health.ok, true);
  assert.equal(health.release?.serverVersion, '0.2.132');
  assert.equal(health.release?.extensionVersion, '0.2.132');
  assert.equal(health.release?.extensionBuildId, buildId);
  assert.equal(health.release?.runtimeReady, true);
  assert.equal(health.preservePendingDeliveries, true);

  const queryResult = await api('/api/plain-sequential-query?runId=' + encodeURIComponent(runId));
  assert.equal(queryResult.status, 200);
  const run = queryResult.data.run;
  assert.equal(run.runId, runId);
  assert.equal(run.requestId, requestId);
  assert.equal(run.status, 'RECOVERY_REQUIRED');
  const critic = run.roles?.CRITIC;
  const judge = run.roles?.JUDGE;
  assert.equal(critic?.turnId, turnId);
  assert.equal(critic?.state, 'SUBMITTING');
  assert.equal(critic?.recovery, 'QUERY_RECOVERY_BODY_MISMATCH');
  assert.equal(judge?.state, 'NOT_STARTED');
  assert.equal(judge?.turnId ?? null, null);
  assert.equal(critic?.response ?? null, null);

  const sent = (run.turns ?? []).filter(event => event.role === 'CRITIC' && event.turnId === turnId
    && event.event === 'UI_SEND_ATTEMPT_CONFIRMED' && event.sendAttempted === true);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].observedUserMessageId, userMessageId);
  assert.equal(sha(critic.text), '69929b8066245da05ec418cd848a88d3e072bb77e0285609c6de12f9f24d507c');
  assert.equal(Buffer.byteLength(critic.text), 135051);
  const wire = queryFingerprint(critic.text, 'CHATGPT_WEB');
  assert.deepEqual(wire, { sha256: '9d5c2944601d6f549727b6a2ee1073317957977d81e9c5dc3387229d023bfb38', utf8Bytes: 133741 });

  const diagnosticsResult = await api('/api/selector-diagnostics');
  assert.equal(diagnosticsResult.status, 200);
  const snapshot = diagnosticsResult.data;
  const target = snapshot.tabs?.find(tab => tab.tabId === critic.binding?.tabId);
  assert.ok(target);
  assert.equal(target.runtimeVersion, '0.2.132');
  assert.equal(target.ready, true);
  assert.equal(target.busy, false);
  assert.equal(target.generating, false);
  assert.equal(target.composerEmpty, true);
  assert.equal(target.attachmentsPresent, false);
  assert.equal(sha(target.url), 'ad2f6b78890560449666dd4ad9a92ac6929f339ac53f018b9ceb3448f7eca9f4');
  assert.equal(snapshot.delivery?.scopedDeliveriesTruncated, false);
  assert.equal(snapshot.delivery?.scopedDeliveries?.length, 4);
  const owners = JSON.parse(fs.readFileSync(path.join(dir, 'H03-F02-X4-0128-preflight.json'), 'utf8')).protected;
  assert.equal(owners.length, 4);
  assert.equal(owners.filter(owner => snapshot.delivery.scopedDeliveries.some(scope =>
    scope.runId === owner.runId && scope.sessionId === owner.sessionId
      && scope.currentDeliveryId === owner.deliveryId && scope.tabId === owner.tabId)).length, 4);

  const inspectionResult = await api('/api/message-dom-inspection?' + new URLSearchParams({
    runId, controllerMessageId: turnId, conversationUrl: target.url,
  }));
  assert.equal(inspectionResult.status, 200);
  const inspection = inspectionResult.data;
  assert.equal(inspection.result, 'FOUND');
  assert.equal(inspection.userMessageId, userMessageId);
  assert.ok(inspection.adjacentAssistantMessageId);

  const deliveryResult = await api('/api/delivery-review?' + new URLSearchParams({
    runId, sessionId: critic.sessionId, currentDeliveryId: turnId, conversationUrl: critic.binding.conversationUrl,
  }));
  assert.equal(deliveryResult.status, 200);
  assert.equal(deliveryResult.data.server?.status, 'MATCHED');
  assert.equal(deliveryResult.data.extension?.exact, true);
  assert.equal(deliveryResult.data.extension?.extensionBusy, false);
  assert.equal(deliveryResult.data.extension?.generating, false);

  return {
    health: { version: health.release.serverVersion, pid: health.release.serverProcessId,
      extensionVersion: health.release.extensionVersion, extensionBuildId: health.release.extensionBuildId,
      bootIdSha256: sha(health.release.extensionBootId), runtimeReady: health.release.runtimeReady,
      preservePendingDeliveries: health.preservePendingDeliveries, webConnected: health.webConnected },
    run: { runId, requestId, status: run.status, criticState: critic.state, judgeState: judge.state,
      criticTurnId: turnId, priorSendAttempts: sent.length, observedUserMessageId: userMessageId,
      responseSaved: false, judgeStarted: false, original: { utf8Bytes: 135051,
        sha256: '69929b8066245da05ec418cd848a88d3e072bb77e0285609c6de12f9f24d507c' },
      wire: { utf8Bytes: wire.utf8Bytes, sha256: wire.sha256 },
      priorDOMProjection: { utf8Bytes: inspection.body?.utf8Bytes ?? inspection.body?.bytes ?? null,
        sha256: inspection.body?.sha256 ?? null, bodyMatchOriginal: inspection.bodyMatch ?? null },
      userMessageMatched: true, adjacentAssistantPresent: true },
    receiver: { tabId: target.tabId, documentIdSha256: sha(target.documentId), runtimeVersion: target.runtimeVersion,
      ready: target.ready, busy: target.busy, generating: target.generating, composerEmpty: target.composerEmpty,
      attachmentsPresent: target.attachmentsPresent, conversationRouteSha256: sha(target.url),
      deliveryReviewServer: deliveryResult.data.server.status, extensionExact: deliveryResult.data.extension.exact },
    protectedDeliveries: { expected: 4, matched: 4, truncated: false },
  };
}

const mode = process.argv[2];
if (mode === 'preflight') {
  try {
    const data = await inspect();
    record('PREFLIGHT_VERIFIED', data);
  } catch (error) {
    record('PREFLIGHT_FAILED', { code: error.code ?? 'ASSERTION_OR_TRANSPORT_FAILURE',
      status: error.status ?? null, message: String(error.message).slice(0, 240) });
    throw error;
  }
} else if (mode === 'resume') {
  assert.ok(checkpoint.some(event => event.stage === 'PREFLIGHT_VERIFIED'), 'A verified 0.2.132 preflight is required');
  assert.ok(!checkpoint.some(event => ['RESUME_INTENT', 'RESUME_POST_STARTED'].includes(event.stage)),
    'A 0.2.132 resume POST was already intended. Inspect and poll instead of posting again.');
  const data = await inspect();
  record('RESUME_INTENT', { runId, requestId, turnId, userMessageId,
    existingCriticSendAttempts: 1, endpoint: '/api/plain-sequential-query/:runId/resume',
    provider: 'CHATGPT_WEB', noNewRun: true, noCriticResend: true, ...data });
  record('RESUME_POST_STARTED', { runId, requestId, turnId });
  try {
    const result = await api('/api/plain-sequential-query/' + encodeURIComponent(runId) + '/resume',
      { provider: 'CHATGPT_WEB' });
    record('RESUME_POST_RESULT', { httpStatus: result.status,
      accepted: result.status === 202, returnedRunId: result.data.run?.runId ?? null,
      returnedRequestId: result.data.run?.requestId ?? null, returnedStatus: result.data.run?.status ?? null,
      resumed: result.data.resumed ?? null, duplicate: result.data.duplicate ?? null });
  } catch (error) {
    record('RESUME_POST_UNCERTAIN_OR_REJECTED', { httpStatus: error.status ?? null,
      code: error.code ?? 'TRANSPORT_UNCERTAIN', message: String(error.message).slice(0, 240) });
    throw error;
  }
} else if (mode === 'poll') {
  const { status, data } = await api('/api/plain-sequential-query?runId=' + encodeURIComponent(runId));
  assert.equal(status, 200);
  const run = data.run;
  const roleSummary = role => ({ state: role?.state ?? null, turnId: role?.turnId ?? null,
    userMessageId: role?.browserReceipt?.userMessageId ?? role?.evidence?.userMessageId ?? null,
    assistantMessageId: role?.browserReceipt?.assistantMessageId ?? role?.evidence?.assistantMessageId ?? null,
    responseSha256: typeof role?.response === 'string' ? sha(role.response) : null,
    responseUtf8Bytes: typeof role?.response === 'string' ? Buffer.byteLength(role.response) : null,
    recovery: role?.recovery ?? null, responseSaved: typeof role?.response === 'string' });
  record('POLL', { runId, requestId: run.requestId, status: run.status, state: run.state,
    critic: roleSummary(run.roles?.CRITIC), judge: roleSummary(run.roles?.JUDGE),
    events: (run.turns ?? []).map(event => ({ role: event.role, turnId: event.turnId,
      event: event.event, code: event.code, stage: event.stage,
      sendAttempted: event.sendAttempted, browserDispatchStarted: event.browserDispatchStarted,
      dispatchStatus: event.dispatchStatus, observedUserMessageId: event.observedUserMessageId,
      diagnostics: event.diagnostics ?? null, responseSha256: event.responseSha256 ?? null,
      responseUtf8Bytes: event.responseUtf8Bytes ?? null, browserReceipt: event.browserReceipt
        ? { userMessageId: event.browserReceipt.userMessageId ?? null,
          assistantMessageId: event.browserReceipt.assistantMessageId ?? null,
          promptBodySource: event.browserReceipt.promptBodySource ?? event.browserReceipt.promptFingerprint?.source ?? null,
          promptSha256: event.browserReceipt.promptFingerprint?.sha256 ?? event.browserReceipt.promptFingerprintSha256 ?? null,
          promptUtf8Bytes: event.browserReceipt.promptFingerprint?.utf8Bytes ?? event.browserReceipt.promptUtf8Bytes ?? null,
          ack: event.browserReceipt.ack ?? null } : null })),
  });
} else if (mode === 'diagnose') {
  const { status, data } = await api('/api/plain-sequential-query?runId=' + encodeURIComponent(runId));
  assert.equal(status, 200);
  const run = data.run, critic = run.roles?.CRITIC, judge = run.roles?.JUDGE;
  const sent = (run.turns ?? []).filter(event => event.role === 'CRITIC' && event.turnId === turnId
    && event.event === 'UI_SEND_ATTEMPT_CONFIRMED' && event.sendAttempted === true);
  const latestRecovery = [...(run.turns ?? [])].reverse().find(event => event.role === 'CRITIC'
    && event.event === 'QUERY_RESPONSE_RECOVERY_DIAGNOSTICS');
  const snapshotResult = await api('/api/selector-diagnostics');
  assert.equal(snapshotResult.status, 200);
  const target = snapshotResult.data.tabs?.find(tab => tab.tabId === critic?.binding?.tabId);
  const messageResult = target ? await api('/api/message-dom-inspection?' + new URLSearchParams({
    runId, controllerMessageId: turnId, conversationUrl: target.url,
  })) : { status: null, data: null };
  const deliveryResult = await api('/api/delivery-review?' + new URLSearchParams({
    runId, sessionId: critic?.sessionId, currentDeliveryId: turnId,
    conversationUrl: critic?.binding?.conversationUrl,
  }));
  const diagnostic = {
    observedAt: new Date().toISOString(), buildId, runId, requestId: run.requestId,
    status: run.status, criticState: critic?.state, criticRecovery: critic?.recovery,
    judgeState: judge?.state, judgeTurnId: judge?.turnId ?? null,
    originalTurnId: critic?.turnId, originalUserMessageId: sent[0]?.observedUserMessageId ?? null,
    criticSendAttempts: sent.length, criticResponseSaved: typeof critic?.response === 'string',
    judgeStarted: Boolean(judge?.turnId), recoveryDiagnostics: latestRecovery?.diagnostics ?? null,
    fingerprint: { originalUtf8Bytes: Buffer.byteLength(critic?.text ?? ''),
      originalSha256: sha(critic?.text ?? ''), wire: queryFingerprint(critic?.text ?? '', 'CHATGPT_WEB'),
      serverSource: 'src/orchestration/plain-sequential-query.js computes queryFingerprint(role.text, provider.provider) before web.inspectDelivery' },
    receiver: target ? { tabId: target.tabId, runtimeVersion: target.runtimeVersion,
      ready: target.ready, busy: target.busy, generating: target.generating,
      conversationRouteSha256: sha(target.url), documentIdSha256: sha(target.documentId) } : null,
    currentUserMessageInspection: messageResult.data ? { status: messageResult.status,
      result: messageResult.data.result, userMessageMatches: messageResult.data.userMessageId === userMessageId,
      adjacentAssistantPresent: Boolean(messageResult.data.adjacentAssistantMessageId),
      bodySha256: messageResult.data.body?.sha256 ?? null,
      bodyUtf8Bytes: messageResult.data.body?.utf8Bytes ?? messageResult.data.body?.bytes ?? null,
      bodyMatchesOriginal: messageResult.data.bodyMatch ?? null } : null,
    deliveryReview: { status: deliveryResult.status, serverStatus: deliveryResult.data.server?.status ?? null,
      extensionExact: deliveryResult.data.extension?.exact ?? null,
      extensionBusy: deliveryResult.data.extension?.extensionBusy ?? null,
      generating: deliveryResult.data.extension?.generating ?? null },
    providerCopy: { expectedCopyFingerprintPassedBySourcePath: true,
      recoveryRequestedCopyFallback: latestRecovery?.diagnostics?.extensionErrorCode === 'QUERY_PROMPT_COPY_UNCONFIRMED',
      captureQueryPromptInvocation: 'NOT_EXPOSED_BY_PERSISTED_RECEIPT',
      actualCopySha256: null, actualCopyUtf8Bytes: null,
      reason: 'The extension maps missing witness, unsafe/stale tab or document, non-unique message/copy control, unavailable capture, changed page, and fingerprint mismatch to QUERY_PROMPT_COPY_UNCONFIRMED.' },
  };
  const file = path.join(dir, 'H04-F02-0132-diagnostics.json');
  fs.writeFileSync(file, JSON.stringify(diagnostic, null, 2) + '\n', { flag: 'wx' });
  record('POST_RECOVERY_DIAGNOSED', { diagnosticFile: path.basename(file),
    recoveryCode: diagnostic.recoveryDiagnostics?.extensionErrorCode ?? null,
    criticSendAttempts: diagnostic.criticSendAttempts, criticResponseSaved: diagnostic.criticResponseSaved,
    judgeStarted: diagnostic.judgeStarted });
  console.log(JSON.stringify(diagnostic, null, 2));
} else if (mode === 'postflight') {
  const healthResult = await api('/api/health');
  const queryResult = await api('/api/plain-sequential-query?runId=' + encodeURIComponent(runId));
  const snapshotResult = await api('/api/selector-diagnostics');
  assert.equal(healthResult.status, 200);
  assert.equal(healthResult.data.release?.serverVersion, '0.2.132');
  assert.equal(healthResult.data.release?.extensionBuildId, buildId);
  assert.equal(healthResult.data.preservePendingDeliveries, true);
  assert.equal(queryResult.status, 200);
  const run = queryResult.data.run, critic = run.roles?.CRITIC, judge = run.roles?.JUDGE;
  assert.equal(run.runId, runId);
  assert.equal(run.requestId, requestId);
  assert.equal(run.status, 'RECOVERY_REQUIRED');
  assert.equal(critic?.turnId, turnId);
  assert.equal(critic?.state, 'SUBMITTING');
  assert.equal(critic?.recovery, 'QUERY_PROMPT_COPY_UNCONFIRMED');
  assert.equal(judge?.state, 'NOT_STARTED');
  const attempts = (run.turns ?? []).filter(event => event.role === 'CRITIC' && event.turnId === turnId
    && event.event === 'UI_SEND_ATTEMPT_CONFIRMED' && event.sendAttempted === true);
  assert.equal(attempts.length, 1);
  assert.equal(attempts[0].observedUserMessageId, userMessageId);
  const snapshot = snapshotResult.data;
  assert.equal(snapshot.delivery?.scopedDeliveriesTruncated, false);
  const owners = JSON.parse(fs.readFileSync(path.join(dir, 'H03-F02-X4-0128-preflight.json'), 'utf8')).protected;
  assert.equal(owners.length, 4);
  const protectedMatches = owners.filter(owner => snapshot.delivery?.scopedDeliveries?.some(scope =>
    scope.runId === owner.runId && scope.sessionId === owner.sessionId
      && scope.currentDeliveryId === owner.deliveryId && scope.tabId === owner.tabId)).length;
  assert.equal(protectedMatches, 4);
  const recovery = [...(run.turns ?? [])].reverse().find(event => event.role === 'CRITIC'
    && event.event === 'QUERY_RESPONSE_RECOVERY_DIAGNOSTICS');
  const output = { at: new Date().toISOString(), buildId, release: {
      serverVersion: healthResult.data.release.serverVersion, serverProcessId: healthResult.data.release.serverProcessId,
      extensionVersion: healthResult.data.release.extensionVersion, extensionBuildId: healthResult.data.release.extensionBuildId,
      runtimeReady: healthResult.data.release.runtimeReady, preservePendingDeliveries: healthResult.data.preservePendingDeliveries,
      webConnected: healthResult.data.webConnected },
    runId, requestId, status: run.status, criticState: critic.state, criticRecovery: critic.recovery,
    criticTurnId: critic.turnId, userMessageId: attempts[0].observedUserMessageId,
    criticSendAttempts: attempts.length, criticResponseSaved: typeof critic.response === 'string',
    judgeState: judge.state, judgeTurnId: judge.turnId ?? null, judgeStarted: Boolean(judge.turnId),
    recoveryDiagnostics: recovery?.diagnostics ?? null,
    protectedDeliveries: { expected: 4, matched: protectedMatches, truncated: false,
      comparedFields: ['runId','sessionId','currentDeliveryId','tabId'] } };
  fs.writeFileSync(path.join(dir, 'H04-F02-0132-postflight.json'), JSON.stringify(output, null, 2) + '\n', { flag: 'wx' });
  console.log(JSON.stringify(output, null, 2));
} else {
  throw new Error('Use preflight, resume, or poll');
}
