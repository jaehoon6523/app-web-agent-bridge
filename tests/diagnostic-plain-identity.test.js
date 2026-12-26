import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { diagnosticId } from '../src/diagnostics/diagnostic-schema.js';
import { readPersistedDelivery } from '../src/diagnostics/persisted-delivery.js';

const uuid = '618fcd37-ec59-4d1b-9151-eb437b6468e2';

test('diagnostic identity filter accepts Plain run, turn and reviewer session IDs only in their defined forms', () => {
  const runId = `plain_${uuid}`;
  assert.equal(diagnosticId(runId), runId);
  assert.equal(diagnosticId(`plain_turn_${uuid}`), `plain_turn_${uuid}`);
  assert.equal(diagnosticId(`web_${runId}_CRITIC`), `web_${runId}_CRITIC`);
  assert.equal(diagnosticId(`web_${runId}_JUDGE`), `web_${runId}_JUDGE`);
  assert.equal(diagnosticId(`web_${runId}_WORKER`), null);
  assert.equal(diagnosticId('plain_not-a-uuid'), null);
});

test('persisted delivery inspection accepts owned Plain identities through its identity preflight', async () => {
  const runId = `plain_${uuid}`;
  const deliveryId = `plain_turn_${uuid}`;
  const sessionId = `web_${runId}_CRITIC`;
  const suffix = randomUUID();
  const result = await readPersistedDelivery({
    databasePath:path.join(os.tmpdir(), `missing-${suffix}.sqlite`),
    preparationPath:path.join(os.tmpdir(), `missing-prep-${suffix}.sqlite`),
  }, { currentDeliveryId:deliveryId, sessionId, runId, conversationUrl:'https://chatgpt.com/' });

  assert.notEqual(result.reason, 'DELIVERY_IDENTITY_INCOMPLETE');
  assert.equal(result.expected.deliveryId, deliveryId);
  assert.equal(result.expected.sessionId, sessionId);
  assert.equal(result.expected.runId, runId);
});

test("sequential query IDs survive diagnostic projection without accepting arbitrary strings", () => {
  for (const id of [`query_${uuid}`,`web_query_${uuid}_CRITIC`,`web_query_${uuid}_JUDGE`]) {
    assert.equal(diagnosticId(id),id);
    assert.equal(diagnosticId(id+"-extra"),null);
  }
  assert.equal(diagnosticId("query_user-content"),null);
  assert.equal(diagnosticId(`web_query_${uuid}_WORKER`),null);
});
