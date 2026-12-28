import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';

const dir = path.dirname(fileURLToPath(import.meta.url));
const read = name => fs.readFileSync(path.join(dir, name), 'utf8');
const json = name => JSON.parse(read(name));
const sha = data => createHash('sha256').update(data).digest('hex');
const state = json('H04-F02-live-state.json');
const proof = json('H04-F02-proof.json');
const owners = json('H04-F02-live-owner-compare.json');
const cross = json('H04-F02-cross-diagnostics.json');
assert.equal(state.lastPoll.status, 'COMPLETED');
assert.equal(state.lastPoll.evidenceStatus, 'VERIFIED');
assert.equal(owners.selectorSummary.protectedMatches, 4);
assert.equal(cross.status, 'RECOVERY_REQUIRED');
const roles = {};
for (const role of ['CRITIC', 'JUDGE']) {
  const saved = state.lastPoll.receipts.find(r => r.role === role && r.receipt === 'RESPONSE_SAVED');
  const ack = state.lastPoll.receipts.find(r => r.role === role && r.receipt === 'ACK_CONFIRMED' && r.turnId === saved?.turnId);
  assert.ok(saved?.userMessageId && saved?.assistantMessageId && ack);
  const file = `H04-F02-${role}-${state.independentRunId}-${saved.turnId}-response.txt`;
  assert.equal(sha(read(file)), saved.responseSha256);
  assert.equal(saved.attachmentSha256, state.input.patchSha256);
  roles[role.toLowerCase()] = { status: 'RESPONSE_SAVED_ACK_CONFIRMED', runId: state.independentRunId,
    ...saved, ackConfirmed: true, responseSaved: true, responseFile: file };
}
proof.status = 'INDEPENDENT_ACK_CROSS_RECOVERY_REQUIRED';
proof.browserReadOnlyCheck = { ...proof.browserReadOnlyCheck,
  serverPidVersionDataAndExtensionSameTimePreflight: 'VERIFIED_WITH_REDACTED_IDENTITY_LIMIT',
  newRunCreated: true, messagesTransmitted: 2,
  browserAutomation: 'IN_APP_BROWSER_UNAVAILABLE; AUTHENTICATED_API_AND_READONLY_DB_OS_USED',
  liveEvidence: ['H04-F02-live-preflight.json', 'H04-F02-live-owner-compare.json'] };
proof.localVerification.blindInputCheck.officialBridgeInputValidation = 'PASS_OFFICIAL_PLAIN_WORKER_PATCH_VALIDATION';
proof.receipts = state.lastPoll.receipts;
proof.roles = { ...roles, cross: { status: 'RECOVERY_REQUIRED', requestId: state.crossRequestId,
  runId: state.crossRunId, inputSha256: state.crossInputSha256, criticTurnId: cross.role.turnId,
  criticObservedUserMessageId: cross.events.find(e => e.event === 'UI_SEND_ATTEMPT_CONFIRMED')?.observedUserMessageId,
  criticResponseSaved: false, criticAckConfirmed: false, judgeStatus: 'NOT_STARTED',
  responseSaved: false, ackConfirmed: false, diagnostics: 'H04-F02-cross-diagnostics.json' } };
proof.liveReview = { input: state.input, independentRunId: state.independentRunId,
  crossRequestId: state.crossRequestId, crossRunId: state.crossRunId,
  protectedOwnership: { expected: 4, matchingVisibleOwners: 4, fields: ['runId','sessionId','currentDeliveryId','tabId'],
    documentFrameVerified: false, evidence: 'H04-F02-live-owner-compare.json' },
  crossBodyMatch: false, crossRecoveryError: 'QUERY_RECOVERY_BODY_MISMATCH',
  crossInputFile: 'H04-F02-cross-request.json', events: 'H04-F02-live-state.json' };
proof.productCodeChanged = false;
fs.writeFileSync(path.join(dir, 'H04-F02-proof.json'), JSON.stringify(proof, null, 2) + '\n');
console.log(proof.status);
