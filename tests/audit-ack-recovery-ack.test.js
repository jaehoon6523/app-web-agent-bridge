import { settledRun } from './helpers/audit-fixtures.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {ArtifactStore} from '../src/evidence/artifact-store.js';
import {CodeChangeService} from '../src/orchestration/code-change-service.js';
import {assertionsFor} from './helpers/audit-fixtures.js';
import {fixture, reopen, stopAfterAck, assertRecovered} from './helpers/audit-recovery-fixtures.js';

for (const boundary of ['ack-request', 'ack-lost', 'ack-unconfirmed', 'settlement-write']) {
  test(`T5: ${boundary} preserves ACK_PENDING and the exact owner across reopen`, async t => {
    const f = fixture(t), ack = f.options.webSession.acknowledgeDelivery, update = f.service.update.bind(f.service);
    f.options.webSession.acknowledgeDelivery = async function(input) {
      if (boundary === 'ack-request') throw new Error('ACK request failed before transmission');
      const value = await ack.call(this, input);
      if (boundary === 'ack-lost') throw new Error('ACK response was lost');
      return boundary === 'ack-unconfirmed' ? {...value, sessionId:'wrong-session'} : value;
    };
    if (boundary === 'settlement-write') f.service.update = (runId, changes) => {
      if (changes.webDeliveryReceipts?.at(-1)?.state === 'ACKNOWLEDGED') throw new Error('Settlement write failed');
      return update(runId, changes);
    };
    const initial = await f.run(), receipt = initial.webDeliveryReceipts.at(-1);
    assert.equal(receipt.state, 'ACK_PENDING');
    await reopen(f);
    const run = f.service.get(initial.runId);
    assert.equal(run.webDeliveryReceipts[0].state, 'ACK_PENDING');
    assert.equal(run.conversationBindings.find(item => item.role === receipt.role).activeDeliveryId, receipt.deliveryId);
    assert.equal(run.reviewArtifacts.length, 0);
    assert.equal(run.requests[0].status, 'INTENT');
    assert.equal(run.reviews.length, 0);
    assert.equal(run.reviewRecovery, undefined);
    assert.equal(f.reviewPrompts.length, 1);
  });
}

for (const type of ['malformed-report', 'evidence-request']) {
  test(`stored ${type} stays unapproved and never triggers repair or supplement during recovery`, async t => {
    const f = fixture(t, { review:data => type === 'malformed-report' ? {...assertionsFor(data.context), assessments:[]} : {
      type:'EVIDENCE_REQUEST', runId:data.context.runId, requestId:data.context.requestId,
      candidateId:data.context.candidateId, requirementsRef:data.context.requirementsRef,
      requests:[{requestItemId:'code', kind:'CODE', path:'file.txt', purpose:'Inspect code'}],
    } });
    stopAfterAck(f);
    const initial = await f.run(), evidence = initial.evidence;
    await reopen(f);
    const run = f.service.get(initial.runId);
    assert.equal(run.stage, 'RECOVERY_REQUIRED');
    assert.equal(run.reviewRecovery.status, 'REFUSED');
    assert.equal(run.requests[0].status, 'RECEIVED');
    assert.deepEqual(run.evidence, evidence);
    assert.equal(run.reviews.length, 0);
    assert.equal(run.agreedWorkOrders.length, 0);
    assert.equal(f.reviewPrompts.length, 1);
  });
}


for (const turn of [3, 4]) {
  test(`ROUND1 ACK ${turn} reuses the original Round0 and cross-review without inventing PASS`, async t => {
    const f = fixture(t, {review:data => assertionsFor(data.context, 'UNDETERMINED')});
    stopAfterAck(f, turn);
    const initial = await f.run();
    assert.equal(f.reviewPrompts.length, turn);
    await reopen(f);
    const ready = f.service.get(initial.runId);
    assert.equal(ready.reviewRecovery.status, 'READY', JSON.stringify(ready.reviewRecovery.failures));
    assert.equal(ready.stage, 'RECOVERY_REQUIRED');
    const originalIds = ready.requests.map(item => item.requestId);
    await f.service.command('code.review.retry', {runId:ready.runId, expectedVersion:ready.version});
    const resumed = await settledRun(f.service,ready.runId);
    assert.equal(resumed.stage, 'HOLD', resumed.error);
    assert.equal(resumed.auditResult, 'HOLD');
    assert.equal(f.reviewPrompts.length, 4);
    assert.equal(resumed.reviewArtifacts.length, 4);
    assert.equal(resumed.requests.length, 4);
    for (const requestId of originalIds) assert.equal(f.acknowledgements.filter(item => item === requestId).length, 1);
    assert.ok(resumed.application == null);
    assert.equal(resumed.agreedWorkOrders.length, 0);
  });
}

for (const mode of ['report-replaced', 'completed-role-omitted']) {
  test(`T4: ${mode} after startup cannot turn explicit continuation into retransmission`, async t => {
    const f = fixture(t);
    stopAfterAck(f, 2);
    const initial = await f.run();
    await reopen(f);
    const ready = f.service.get(initial.runId);
    if (mode === 'report-replaced') f.service.update(ready.runId, {
      requests:ready.requests.map((item, index) => index === 0
        ? {...item, reportRef:f.options.artifactStore.put('{}')} : item),
    });
    else f.service.update(ready.runId, {reviewRecovery:{...ready.reviewRecovery,
      requestIds:ready.reviewRecovery.requestIds.filter(id => id === ready.reviewTurnId),
    }});
    const changed = f.service.get(ready.runId);
    await f.service.command('code.review.retry', {runId:changed.runId, expectedVersion:changed.version});
    const run = await settledRun(f.service,changed.runId);
    assert.equal(run.stage, 'RECOVERY_REQUIRED');
    assert.equal(f.reviewPrompts.length, 2);
    assert.equal(f.acknowledgements.length, 2);
    assert.equal(run.reviews.length, 0);
  });
}

