import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const proofPath = path.join(dir, 'H04-F02-proof.json');
const proof = JSON.parse(fs.readFileSync(proofPath, 'utf8'));
const resume = fs.readFileSync(path.join(dir, 'H04-F02-0132-resume-live.jsonl'), 'utf8')
  .split(/\r?\n/u).filter(Boolean).map(line => JSON.parse(line));
const preflight = resume.findLast(event => event.stage === 'PREFLIGHT_VERIFIED');
const intent = resume.find(event => event.stage === 'RESUME_INTENT');
const post = resume.find(event => event.stage === 'RESUME_POST_RESULT');
const diagnosis = JSON.parse(fs.readFileSync(path.join(dir, 'H04-F02-0132-diagnostics.json'), 'utf8'));
const postflight = JSON.parse(fs.readFileSync(path.join(dir, 'H04-F02-0132-postflight.json'), 'utf8'));
const owners = JSON.parse(fs.readFileSync(path.join(dir, 'H04-F02-0132-protected-owner-compare.json'), 'utf8'));
if (!preflight || !intent || !post || post.httpStatus !== 202 || owners.matches !== 4) throw new Error('Resume evidence is incomplete');
if (diagnosis.runId !== proof.roles.cross.runId || diagnosis.requestId !== proof.roles.cross.requestId) {
  throw new Error('The existing H04-F02 cross Run identity changed');
}
proof.status = 'INDEPENDENT_ACK_0132_PROVIDER_COPY_UNCONFIRMED';
proof.operatingBridgeVersionExpected = '0.2.132';
proof.bridgeFixCommit = '336f2368dd664193b1669202b3dd12ae1cc78171';
proof.roles.cross = {
  ...proof.roles.cross,
  status: 'RECOVERY_REQUIRED_PROVIDER_COPY_UNCONFIRMED',
  criticTurnId: diagnosis.originalTurnId,
  criticObservedUserMessageId: diagnosis.originalUserMessageId,
  criticSendAttempts: diagnosis.criticSendAttempts,
  criticAdditionalSendAttempts: 0,
  criticResponseSaved: false,
  criticAckConfirmed: false,
  judgeStatus: diagnosis.judgeState,
  judgeStarted: diagnosis.judgeStarted,
  responseSaved: false,
  ackConfirmed: false,
  resumeHttpStatus: post.httpStatus,
  recoveryHttpRequestId: diagnosis.recoveryDiagnostics.httpRequestId,
  recoveryExtensionRequestId: diagnosis.recoveryDiagnostics.extensionRequestId,
  recoveryExtensionRequestType: diagnosis.recoveryDiagnostics.extensionRequestType,
  recoveryFailureBoundary: diagnosis.recoveryDiagnostics.failureBoundary,
  recoveryError: diagnosis.recoveryDiagnostics.extensionErrorCode,
  diagnostics: 'H04-F02-0132-diagnostics.json',
  resumeEvidence: 'H04-F02-0132-resume-live.jsonl',
};
proof.liveReview.resume0132 = {
  preflight: 'H04-F02-0132-resume-live.jsonl',
  diagnostics: 'H04-F02-0132-diagnostics.json',
  postflight: 'H04-F02-0132-postflight.json',
  runId: diagnosis.runId,
  requestId: diagnosis.requestId,
  turnId: diagnosis.originalTurnId,
  observedUserMessageId: diagnosis.originalUserMessageId,
  endpointCalls: { resumePosts: 1, newRuns: 0, criticResends: 0 },
  result: diagnosis.criticRecovery,
  responseSaved: false,
  ackConfirmed: false,
  judgeStarted: false,
  originalLedgerPrompt: { utf8Bytes: diagnosis.fingerprint.originalUtf8Bytes,
    sha256: diagnosis.fingerprint.originalSha256 },
  expectedWireFingerprint: diagnosis.fingerprint.wire,
  previousDomProjection: diagnosis.currentUserMessageInspection,
  providerCopy: diagnosis.providerCopy,
  protectedOwnership: { expected: owners.expectedOwnerCount, matched: owners.matches,
    baselineReviewServerStatus: owners.serverStatus,
    selectedOwnerExtensionExact: owners.extensionExact,
    comparedFields: ['runId','sessionId','deliveryId','tabId','documentIdSha256','frameId'],
    evidence: 'H04-F02-0132-protected-owner-compare.json' },
};
fs.writeFileSync(proofPath, JSON.stringify(proof, null, 2) + '\n');
console.log(proof.status);
