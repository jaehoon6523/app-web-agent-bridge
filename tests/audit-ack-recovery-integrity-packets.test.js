import { settledRun } from './helpers/audit-fixtures.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {ArtifactStore} from '../src/evidence/artifact-store.js';
import {CodeChangeService} from '../src/orchestration/code-change-service.js';
import {assertionsFor} from './helpers/audit-fixtures.js';
import {fixture, reopen, stopAfterAck, assertRecovered} from './helpers/audit-recovery-fixtures.js';

for (const mismatch of ['runId', 'requestId', 'candidateId', 'auditManifestHash']) {
  test(`T4: a consistently stored packet with wrong ${mismatch} never becomes a processed report`, async t => {
    const f = fixture(t, { review:data => ({...assertionsFor(data.context), [mismatch]:'other-identity'}) });
    stopAfterAck(f);
    const initial = await f.run();
    await reopen(f);
    const run = f.service.get(initial.runId);
    assert.equal(run.reviewRecovery.status, 'REFUSED');
    assert.equal(run.requests[0].status, 'RECEIVED');
    assert.equal(run.reviews.length, 0);
    assert.equal(f.reviewPrompts.length, 1);
    assert.equal(run.stage, 'RECOVERY_REQUIRED');
  });
}


test('T2/T3: a SQLite failure during recovery rolls back all review collections and remains retryable after reopen', async t => {
  const f = fixture(t);
  stopAfterAck(f);
  const initial = await f.run();
  f.service.store.database.exec(`CREATE TRIGGER reject_recovery_history BEFORE INSERT ON code_change_history
    WHEN json_extract(NEW.record_json, '$.requests[0].status') = 'RECEIVED'
    BEGIN SELECT RAISE(ABORT, 'Injected recovery transaction failure'); END;`);
  await reopen(f);
  const refused = f.service.get(initial.runId);
  assert.equal(refused.reviewRecovery.status, 'REFUSED');
  assert.equal(refused.requests[0].status, 'INTENT');
  assert.equal(refused.reviewArtifacts.length, 0);
  assert.equal(refused.messages.some(item => item.messageId === refused.reviewTurnId), false);
  f.service.store.database.exec('DROP TRIGGER reject_recovery_history');
  await reopen(f);
  assertRecovered(f, f.service.get(initial.runId), initial.webDeliveryReceipts[0]);
  assert.equal(f.reviewPrompts.length, 1);
});

for (const mode of ['raw-packet-disagreement', 'artifact-deleted', 'artifact-corrupted']) {
  test(`T4: ${mode} cannot be promoted to a review result`, async t => {
    const f = fixture(t);
    if (mode === 'raw-packet-disagreement') {
      const submit = f.options.webSession.submitTurn;
      f.options.webSession.submitTurn = async function(input) {
        const handle = await submit.call(this, input);
        return {...handle, completion:handle.completion.then(response => ({...response, packet:{...response.packet,
          assessments:response.packet.assessments.map(item => ({...item, verdict:'UNSATISFIED'})),
        }}))};
      };
    }
    stopAfterAck(f);
    const initial = await f.run(), receipt = initial.webDeliveryReceipts[0];
    const file = path.join(f.options.artifactStore.rootDirectory, receipt.packetRef.sha256.slice(7));
    if (mode === 'artifact-deleted') fs.unlinkSync(file);
    if (mode === 'artifact-corrupted') fs.writeFileSync(file, 'corrupt bytes');
    await reopen(f);
    const run = f.service.get(initial.runId);
    assert.equal(run.reviewRecovery.status, 'REFUSED');
    assert.equal(run.requests[0].status, 'INTENT');
    assert.equal(run.reviewArtifacts.length, 0);
    assert.equal(run.stage, 'RECOVERY_REQUIRED');
    assert.equal(f.reviewPrompts.length, 1);
  });
}



