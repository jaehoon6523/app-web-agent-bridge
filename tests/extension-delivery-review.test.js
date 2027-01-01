import { loadPopup } from './helpers/extension-world.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import { EventEmitter } from 'node:events';
import { createHash } from 'node:crypto';
import { createExtensionStateStore } from '../extension/runtime/storage.js';
import { createDeliveryReview, deliveryOwner, createServerDeliveryInspector, reconcileUnsentPlainDeliveries } from '../extension/runtime/delivery-review.js';
import { discardExactDelivery } from '../extension/runtime/delivery-discard.js';

import { createActiveTurnGate } from '../extension/runtime/turn-guard.js';
import { handleDeliveryAcknowledgement } from '../extension/runtime/delivery-ack.js';
import { classifyDeliveryOwnership, inspectDeliveryOwnership, installDeliveryOwnershipInspection } from '../src/orchestration/delivery-ownership.js';
import { assertQueuedPreparationAck, createDeliveryRecoveryActions } from '../src/orchestration/delivery-recovery-actions.js';
import { createDeliveryRecoveryAudit } from '../src/diagnostics/delivery-recovery-audit.js';
import { persistWebDeliveryReceipt } from '../src/orchestration/web-delivery-receipts.js';
import { ArtifactStore } from '../src/evidence/artifact-store.js';
import { setupAudit } from './helpers/audit-fixtures.js';
import { diagnosticError, diagnosticMetadata } from '../extension/runtime/document-binding.js';
import { createBridgeServer } from '../src/server.js';
import { reviewerRoleSummary } from '../public/run-context-view.js';
import os from 'node:os';
import path from 'node:path';

async function harness({ serverStatus = 'MISSING', serverRecords = [], page = {}, stored = {} } = {}) {
  let saved = { lastBoundSessionId: 's', lastBoundRunId: 'r', conversationUrl: 'https://chatgpt.com/c/test',
    conversationId: 'test', tabId: 7, windowId: 3, documentId: 'doc', frameId: 0,
    bindingStatus: 'AMBIGUOUS', currentDeliveryId: 'd', ...stored };
  const store = createExtensionStateStore({ get: async () => structuredClone(saved), set: async value => { saved = structuredClone(value); } });
  const turnGate = createActiveTurnGate(), opened = [];
  const tabs = { sendMessage: async () => ({ ok: true, busy: false, generating: false, documentId: 'doc', frameId:0,
      url:page.url ?? saved.conversationUrl, ...page }),
    query: async () => [{ id:7, url:'https://chatgpt.com/c/test' }],
    get: async () => ({ id: 7, url: 'https://chatgpt.com/c/test' }), update: async (...value) => opened.push(value),
    create: async value => opened.push(value) };
  let inspected = 0;
  const review = createDeliveryReview({ store, turnGate, tabs, inspectServer: async () => {
    inspected++; return { status: serverStatus, records: serverRecords }; } });
  const owner = deliveryOwner(await store.read());
  return { store, turnGate, review, owner, opened, tabs, inspected: () => inspected,
    discard: (patch = {}) => review.discardOrphan({ ...owner, unresolvedResultConfirmed: true,
      noAutomaticResendConfirmed: true, orphanOwnershipCleanupConfirmed: true, reason: 'Operator reviewed the original conversation', ...patch }) };
}

test('reconnect releases only proven unsent Plain scopes without selecting or changing another owner', async () => {
  const root = 'https://chatgpt.com/';
  const slot = digit => ({ lastBoundRunId:'plain_' + digit.repeat(36), currentDeliveryId:'plain_turn_' + digit.repeat(36),
    conversationUrl:root, tabId:Number(digit), documentId:'document-' + digit, frameId:0, completedDelivery:null });
  const legacy = 'web_' + slot('2').lastBoundRunId + '_JUDGE';
  const { store } = await harness({ stored:{ ...slot('1'), lastBoundSessionId:'first',
    deliveryScopes:{ [legacy]:{ currentDeliveryId:slot('2').currentDeliveryId },
      third:slot('3'), fourth:{ ...slot('4'), completedDelivery:{ turnId:slot('4').currentDeliveryId } } } } });
  const calls = [];
  const inspectServer = async owner => {
    calls.push(owner.sessionId);
    return inspectDeliveryOwnership(owner, async expected => ({ contexts:[], runs:[], plainDelivery:{
      ...owner, conversationUrl:root, kind:'PLAIN', state:owner.sessionId === 'third' ? 'UNRESOLVED' : 'NOT_DISPATCHED',
      runStatus:'FAILED', unsentOwnerVerified:owner.sessionId !== legacy || expected.legacyUnsentScope === true,
      active:owner.sessionId === 'third', responseStored:false, deliveryId:owner.currentDeliveryId,
    } }), true);
  };
  assert.deepEqual(await reconcileUnsentPlainDeliveries({ store, inspectServer }), [slot('1').currentDeliveryId, slot('2').currentDeliveryId]);
  const state = await store.read();
  assert.deepEqual(calls, ['first', legacy, 'third']);
  assert.equal(state.currentDeliveryId, null);
  assert.equal(state.lastBoundSessionId, 'first');
  assert.deepEqual(Object.keys(state.deliveryScopes), ['third', 'fourth']);
  assert.equal(state.deliveryScopes.fourth.completedDelivery.turnId, slot('4').currentDeliveryId);
  assert.deepEqual(await reconcileUnsentPlainDeliveries({ store, inspectServer }), []);
});

test('unsent auto-release reports the exact server condition that holds one delivery', async () => {
  const runId = 'plain_' + 'a'.repeat(36), deliveryId = 'plain_turn_' + 'b'.repeat(36);
  const root = 'https://chatgpt.com/';
  const { store } = await harness({ stored:{ lastBoundRunId:runId, lastBoundSessionId:`web_${runId}_JUDGE`,
    currentDeliveryId:deliveryId, conversationUrl:root, documentId:'doc', frameId:0 } });
  const decisions = [];
  const released = await reconcileUnsentPlainDeliveries({ store,
    inspectServer:async () => ({ status:'MISMATCH', records:[] }), onDecision:value => decisions.push(value) });
  assert.deepEqual(released, []);
  assert.deepEqual(decisions.map(({decision,reason,serverStatus,recordCount}) => ({decision,reason,serverStatus,recordCount})), [
    {decision:'HELD',reason:'SERVER_OWNER_NOT_MATCHED',serverStatus:'MISMATCH',recordCount:0},
  ]);
  assert.equal((await store.read()).currentDeliveryId, deliveryId);
});

test('popup never presents AMBIGUOUS plus unresolved delivery plus ready root as success', () => {
  const ids = [...fs.readFileSync(new URL('../extension/popup.html', import.meta.url), 'utf8').matchAll(/id="([^"]+)"/g)].map(match => match[1]);
  const node = () => ({ value: '', textContent: '', checked: false, disabled: false, hidden: false, options: [], replaceChildren(...children) { this.options = children; this.value = children[0]?.value ?? ''; } });
  const nodes = Object.fromEntries(ids.map(id => [id, node()]));
  const context = vm.createContext({ document: { querySelector: selector => nodes[selector.slice(1)], createElement: node }, chrome: { runtime: {} } });
  const renderState=loadPopup(context);
  context.state = { connected: true, bindingStatus: 'AMBIGUOUS', currentDeliveryId: 'd', busy: false,
    startTab: { tabId: 8, ready: true }, bindingError: 'CONTENT_SCRIPT_INJECTION_FAILED: Original cause',
    bindingRecovery: { message: 'Inspect this delivery' }, deliveryPhase: 'UNRESOLVED' };
  renderState(context.state);
  assert.equal(nodes.detail.className, 'detail-error'); assert.equal(nodes.status.textContent, '전송 확인 필요');
  assert.match(vm.runInContext("connectionDiagnosticText", context), /Original cause/u); assert.match(vm.runInContext("connectionDiagnosticText", context), /Inspect this delivery/u);
  assert.doesNotMatch(nodes.detail.textContent, /Original cause|identity:/u);
  assert.match(vm.runInContext("connectionDiagnosticText", context), /tab 8/u); assert.equal(nodes.deliveryRecovery.hidden, false);
});

for (const [label, stored, server, phase] of [
  ['unknown result', {}, [], 'UNRESOLVED'],
  ['local response awaiting server validation', { completedDelivery: { turnId: 'd', text: 'Must not leak' } }, [], 'RESPONSE_OBSERVED'],
  ['durable response awaiting ACK', { completedDelivery: { turnId: 'd' } }, [{ processingState: 'ACK_PENDING', responseStored: true }], 'ACK_PENDING'],
]) {
  test('inspection distinguishes ' + label + ' and excludes response bytes', async () => {
    const f = await harness({ stored, serverStatus: server.length ? 'MATCHED' : 'MISSING', serverRecords: server });
    const result = await f.review.inspect(); assert.equal(result.phase, phase);
    assert.doesNotMatch(JSON.stringify(result), /Must not leak/u);
    assert.equal((await f.store.read()).currentDeliveryId, 'd');
  });
}

test('orphan discard requires all explicit confirmations and an exact ownership snapshot', async () => {
  const f = await harness();
  await assert.rejects(f.discard({ unresolvedResultConfirmed: false }), { code: 'DISCARD_CONFIRMATION_REQUIRED' });
  await assert.rejects(f.discard({ orphanOwnershipCleanupConfirmed: false }), { code: 'DISCARD_CONFIRMATION_REQUIRED' });
  await assert.rejects(f.discard({ documentId: 'different' }), { code: 'DELIVERY_RECOVERY_MISMATCH' });
  assert.equal((await f.store.read()).currentDeliveryId, 'd');
  assert.equal(f.turnGate.active, false);
  const result = await f.discard(); assert.equal(result.discarded, true);
  const after = await f.store.read(); assert.equal(after.currentDeliveryId, null);
  assert.equal(after.bindingStatus, 'NEEDS_REBIND'); assert.equal(after.lastDeliveryDiscard.runId, 'r');
});

test('orphan discard preserves a locally completed response missing from the server', async () => {
  const completedDelivery = { turnId:'d', text:'Must not leak' };
  const f = await harness({stored:{completedDelivery}});
  const before = await f.store.read();
  await assert.rejects(f.discard(), {code:'DELIVERY_RESPONSE_REQUIRED'});
  const after = await f.store.read();
  assert.deepEqual(after.completedDelivery,before.completedDelivery);
  assert.equal(after.currentDeliveryId,'d');
  assert.equal(after.lastDeliveryDiscard,null);
});
test('orphan inspection reports an unrelated response without exposing its bytes', async () => {
  const f = await harness({stored:{completedDelivery:{turnId:'different',text:'PRIVATE'}}});
  const seen = await f.review.inspect();
  assert.equal(seen.phase,'UNRESOLVED');
  assert.equal(seen.hasCompletedDelivery,true);
  assert.doesNotMatch(JSON.stringify(seen),/PRIVATE/u);
  await assert.rejects(f.discard(),{code:'DELIVERY_RESPONSE_REQUIRED'});
  assert.equal((await f.store.read()).completedDelivery.text,'PRIVATE');
});

test('orphan discard rejects a response saved after its first read', async () => {
  const f = await harness();
  f.tabs.sendMessage = async () => {
    await f.store.update({completedDelivery:{turnId:'d',text:'Must not leak'}});
    return {ok:true,busy:false,generating:false,documentId:'doc'};
  };
  await assert.rejects(f.discard(), {code:'DELIVERY_RECOVERY_MISMATCH'});
  const state = await f.store.read();
  assert.equal(state.completedDelivery.text,'Must not leak');
  assert.equal(state.currentDeliveryId,'d');
  assert.equal(state.lastDeliveryDiscard,null);
});

test('orphan discard protects other active server and parked extension owners', async () => {
  const server = await harness();
  const review = createDeliveryReview({store:server.store,turnGate:server.turnGate,tabs:server.tabs,
    inspectServer:async()=>({status:'MISSING',otherActive:true,records:[]})});
  await assert.rejects(review.discardOrphan({...server.owner,unresolvedResultConfirmed:true,
    noAutomaticResendConfirmed:true,orphanOwnershipCleanupConfirmed:true,reason:'Operator reviewed'}),{code:'WEB_SESSION_BUSY'});
  const scoped = await harness({stored:{deliveryScopes:{other:{currentDeliveryId:'other',
    lastBoundRunId:'other-run',conversationUrl:'https://chatgpt.com/c/other'}}}});
  await assert.rejects(scoped.discard(),{code:'WEB_SESSION_BUSY'});
  assert.equal((await scoped.store.read()).currentDeliveryId,'d');
});

test('orphan discard preserves a parked owner that reuses the current delivery ID', async () => {
  const f = await harness({stored:{deliveryScopes:{other:{currentDeliveryId:'d',
    lastBoundRunId:'other-run',conversationUrl:'https://chatgpt.com/c/other'}}}});
  await assert.rejects(f.discard(),{code:'WEB_SESSION_BUSY'});
  const state = await f.store.read();
  assert.equal(state.currentDeliveryId,'d');
  assert.equal(state.deliveryScopes.other.currentDeliveryId,'d');
  assert.equal(state.lastDeliveryDiscard,null);
});

test('orphan discard cannot clear an owner when another scope arrives during page inspection', async () => {
  const f = await harness();
  f.tabs.sendMessage = async () => {
    await f.store.update({deliveryScopes:{other:{currentDeliveryId:'other',lastBoundRunId:'other-run',
      conversationUrl:'https://chatgpt.com/c/other'}}});
    return {ok:true,busy:false,generating:false,documentId:'doc'};
  };
  await assert.rejects(f.discard(),{code:'DELIVERY_RECOVERY_MISMATCH'});
  const state = await f.store.read();
  assert.equal(state.currentDeliveryId,'d');
  assert.equal(state.deliveryScopes.other.currentDeliveryId,'other');
});

for (const status of ['MATCHED', 'MISMATCH', 'UNAVAILABLE']) {
  test('a ' + status + ' server record blocks orphan discard without deleting anything', async () => {
    const f = await harness({ serverStatus: status });
    await assert.rejects(f.discard(), { code: 'SERVER_DELIVERY_NOT_MISSING' });
    assert.equal((await f.store.read()).currentDeliveryId, 'd');
  });
}

test('active generation and unreachable pages require distinct handling', async () => {
  const active = await harness({ page: { busy: true, generating: true } });
  await assert.rejects(active.discard(), { code: 'WEB_SESSION_BUSY' });
  const unknown = await harness({ page: { ok: false, busy: null, generating: null } });
  await assert.rejects(unknown.discard(), { code: 'PAGE_STATE_CONFIRMATION_REQUIRED' });
  await unknown.discard({ pageStateUnconfirmedConfirmed: true });
  assert.equal((await unknown.store.read()).currentDeliveryId, null);
});

test('ownership drift during server inspection cannot clear a different delivery', async () => {
  const f = await harness();
  const review = createDeliveryReview({ store: f.store, turnGate: f.turnGate, tabs: f.tabs,
    inspectServer: async () => { await f.store.update({ currentDeliveryId: 'new-owner' }); return { status: 'MISSING' }; } });
  await assert.rejects(review.discardOrphan({ ...f.owner, unresolvedResultConfirmed: true,
    noAutomaticResendConfirmed: true, orphanOwnershipCleanupConfirmed: true, reason: 'Inspected' }), { code: 'DELIVERY_RECOVERY_MISMATCH' });
  assert.equal((await f.store.read()).currentDeliveryId, 'new-owner');
});

test('read-only conversation navigation does not clear or resend a delivery', async () => {
  const f = await harness(); await f.review.openConversation(f.owner);
  assert.deepEqual(f.opened, [[7, { active: true }]]);
  assert.equal((await f.store.read()).currentDeliveryId, 'd');
  await assert.rejects(f.review.openConversation({ ...f.owner, runId: 'other' }), { code: 'DELIVERY_RECOVERY_MISMATCH' });
});

test('a lost ACK reply can be retried idempotently but cannot clear another delivery', async () => {
  const f = await harness(); const messages = [];
  const ack = () => handleDeliveryAcknowledgement({ store: f.store, turnGate: f.turnGate,
    message: { requestId: 'd', payload: { sessionId: 's' } }, send: message => messages.push(message), broadcastPopupState() {} });
  await ack(); await ack();
  assert.deepEqual(messages.map(message => message.type), ['web.delivery.acknowledged', 'web.delivery.acknowledged']);
  await f.store.reserveDelivery('new'); await ack();
  assert.equal(messages[2].payload.code, 'DELIVERY_ACK_MISMATCH');
  assert.equal((await f.store.read()).currentDeliveryId, 'new'); assert.equal(f.turnGate.active, false);
});

test('server-initiated discard preserves an exact receipt and rejects a different owner', async () => {
  const f = await harness(), messages = [];
  const command = patch => discardExactDelivery({ store: f.store, turnGate: f.turnGate, tabs:f.tabs, send: message => messages.push(message),
    message: { requestId: 'discard-command', payload: { ...f.owner, unresolvedResultConfirmed: true, noAutomaticResendConfirmed: true,
      reason: 'Explicit operator decision', ...patch } } });
  await command({ runId: 'other' }); assert.equal(messages[0].payload.code, 'DELIVERY_RECOVERY_MISMATCH');
  assert.equal((await f.store.read()).currentDeliveryId, 'd');
  await command({ ownerSnapshot:{ tabId:7, documentId:'older-document', frameId:0 } });
  assert.equal(messages.pop().payload.code, 'DELIVERY_RECOVERY_MISMATCH');
  assert.equal((await f.store.read()).currentDeliveryId, 'd');
  await command(); assert.equal(messages[1].type, 'web.delivery.discarded');
  assert.equal((await f.store.read()).lastDeliveryDiscard.deliveryId, 'd');
  await command(); assert.equal(messages[2].type, 'web.delivery.discarded');
  await f.store.reserveDelivery('new'); await command();
  assert.equal(messages[3].payload.code, 'DELIVERY_RECOVERY_MISMATCH');
  assert.equal((await f.store.read()).currentDeliveryId, 'new');
});

test('server-initiated discard cannot erase a local response or one arriving during page inspection', async () => {
  const f = await harness({stored:{completedDelivery:{turnId:'d',text:'PRIVATE'}}}), messages = [];
  const command = () => discardExactDelivery({store:f.store,turnGate:f.turnGate,tabs:f.tabs,
    send:message => messages.push(message),message:{requestId:'discard-response',payload:{...f.owner,
      reason:'Operator decision',unresolvedResultConfirmed:true,noAutomaticResendConfirmed:true}}});
  await command();
  assert.equal(messages.at(-1).payload.code,'DELIVERY_RESPONSE_REQUIRED');
  assert.equal((await f.store.read()).completedDelivery.text,'PRIVATE');
  await f.store.update({completedDelivery:null});
  f.tabs.sendMessage = async () => {
    await f.store.update({completedDelivery:{turnId:'d',text:'LATE'}});
    return {ok:true,busy:false,generating:false,documentId:'doc'};
  };
  await command();
  assert.equal(messages.at(-1).payload.code,'DELIVERY_RECOVERY_MISMATCH');
  const after = await f.store.read();
  assert.equal(after.currentDeliveryId,'d');
  assert.equal(after.completedDelivery.text,'LATE');
});

test('explicit discard releases only the saved owner even after navigation', async () => {
  for (const page of [{url:'https://claude.ai/chat/created-1'}, {documentId:'other-doc'},
    {frameId:2}, {url:'https://example.com/'}, {generating:true}]) {
    const f = await harness({stored:{webProvider:'CLAUDE_WEB',conversationUrl:'https://claude.ai/new',conversationId:null},page});
    const out = [];
    await discardExactDelivery({store:f.store,turnGate:f.turnGate,tabs:f.tabs,send:m=>out.push(m),
      message:{requestId:'discard',payload:{...f.owner,ownerSnapshot:{tabId:7,documentId:'doc',frameId:0},
        terminalDiscardConfirmed:true,unresolvedResultConfirmed:true,noAutomaticResendConfirmed:true,reason:'USER_DISCARDED'}}});
    const saved = await f.store.read();
    if (page.generating) {
      assert.equal(out.at(-1).payload.code,'WEB_SESSION_BUSY');
      assert.equal(saved.currentDeliveryId,'d');
    } else {
      assert.equal(out.at(-1).type,'web.delivery.discarded');
      assert.equal(saved.currentDeliveryId,null);
      assert.equal(saved.lastDeliveryDiscard.conversationUrl,f.owner.conversationUrl);
      assert.equal(saved.lastDeliveryDiscard.deliveryId,f.owner.currentDeliveryId);
      assert.deepEqual(f.opened,[]);
    }
  }
});

test('Claude discard preserves completed responses and other active ownership', async () => {
  for (const storedPatch of [{completedDelivery:{turnId:'d',text:'saved'}},
    {deliveryScopes:{other:{currentDeliveryId:'other'}}}]) {
    const f = await harness({stored:{webProvider:'CLAUDE_WEB',conversationUrl:'https://claude.ai/new',...storedPatch}}), out=[];
    await discardExactDelivery({store:f.store,turnGate:f.turnGate,tabs:f.tabs,send:m=>out.push(m),
      message:{requestId:'blocked-discard',payload:{...f.owner,conversationUrl:'https://claude.ai/new',
        ownerSnapshot:{tabId:7,documentId:'doc',frameId:0},unresolvedResultConfirmed:true,
        noAutomaticResendConfirmed:true,reason:'USER_DISCARDED'}}});
    assert.equal(out.at(-1).payload.code,storedPatch.completedDelivery?'DELIVERY_RESPONSE_REQUIRED':'WEB_SESSION_BUSY');
    assert.equal((await f.store.read()).currentDeliveryId,'d');
  }
});

test('authenticated inspection correlates the exact reply and rejects an altered owner', async () => {
  const sent = [], inspector = createServerDeliveryInspector({ send: message => { sent.push(message); return true; } });
  const owner = { currentDeliveryId: 'd', sessionId: 's', runId: 'r', conversationUrl: 'https://chatgpt.com/c/test' };
  const first = inspector.inspect(owner);
  inspector.accept({ type: 'controller.delivery.inspected', requestId: sent[0].requestId,
    payload: { status: 'MISSING', expected: owner, records: [] } });
  assert.equal((await first).status, 'MISSING');
  const second = inspector.inspect(owner);
  inspector.accept({ type: 'controller.delivery.inspected', requestId: sent[1].requestId,
    payload: { status: 'MISSING', expected: { ...owner, runId: 'different' } } });
  await assert.rejects(second, { code: 'DELIVERY_RECOVERY_MISMATCH' });
});

test('missing, different active owner and matching server records are not conflated', () => {
  const expected = { currentDeliveryId: 'd', sessionId: 's', runId: 'r', conversationUrl: 'https://chatgpt.com/c/test' };
  const record = { deliveryId: 'd', sessionId: 's', runId: 'r', conversationUrl: expected.conversationUrl, active: true };
  assert.equal(classifyDeliveryOwnership(expected, []).status, 'MISSING');
  assert.equal(classifyDeliveryOwnership(expected, [record]).status, 'MATCHED');
  assert.equal(classifyDeliveryOwnership(expected, [{ ...record, deliveryId: 'other' }]).status, 'MISMATCH');
  assert.equal(classifyDeliveryOwnership(expected, [{ ...record, runId: 'other' }]).status, 'MISMATCH');
});

test('failed server storage reads yield UNAVAILABLE, never MISSING', async () => {
  const transport = new EventEmitter(); const replies = [];
  transport.send = value => replies.push(value);
  installDeliveryOwnershipInspection({ transport, getSources: async () => { throw new Error('DB unavailable'); } });
  transport.emit('message', { type: 'extension.delivery.inspect', requestId: 'i', payload: { currentDeliveryId: 'd', sessionId: 's', runId: 'r', conversationUrl: 'u' } });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(replies[0].payload.status, 'UNAVAILABLE');
  assert.doesNotMatch(JSON.stringify(replies), /DB unavailable/u);
});

test('preserving pending deliveries defers the extension reconciliation probe without reading ownership stores', async () => {
  const transport = new EventEmitter(), replies = [];
  let reads = 0;
  transport.send = message => replies.push(message);
  installDeliveryOwnershipInspection({ transport, preservePendingDeliveries:true,
    getSources: async () => { reads += 1; } });
  const expected = { currentDeliveryId:'d', sessionId:'s', runId:'r', conversationUrl:'https://chatgpt.com/' };
  transport.emit('message', { type:'extension.delivery.inspect', requestId:'inspect', payload:expected });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(reads, 0);
  assert.deepEqual(replies, [{ type:'controller.delivery.inspected', requestId:'inspect',
    payload:{ status:'UNAVAILABLE', records:[], expected } }]);
});

test('reconnect to a preserving server leaves current and parked Plain owners unchanged', async () => {
  const slot = digit => ({ lastBoundRunId:'plain_' + digit.repeat(36), currentDeliveryId:'plain_turn_' + digit.repeat(36),
    conversationUrl:'https://chatgpt.com/', tabId:Number(digit), documentId:'document-' + digit, frameId:0, completedDelivery:null });
  const { store } = await harness({ stored:{ ...slot('1'), lastBoundSessionId:'current', deliveryScopes:{ parked:slot('2') } } });
  const before = await store.read();
  const transport = new EventEmitter();
  transport.send = message => transport.emit(message.requestId, message.payload);
  installDeliveryOwnershipInspection({ transport, preservePendingDeliveries:true });
  const inspectServer = owner => new Promise(resolve => {
    transport.once(owner.currentDeliveryId, resolve);
    transport.emit('message', { type:'extension.delivery.inspect', requestId:owner.currentDeliveryId, payload:owner });
  });
  assert.deepEqual(await reconcileUnsentPlainDeliveries({ store, inspectServer }), []);
  assert.deepEqual(await store.read(), before);
});

test('inspection of a durable preparation carries ACK state but no response body', async () => {
  const expected = { currentDeliveryId: 'd', sessionId: 's', runId: 'r', conversationUrl: 'https://chatgpt.com/c/test' };
  const sources = async () => ({ runs: [], contexts: [{ preparationId: 'r', webSession: { sessionId: 's', conversationUrl: expected.conversationUrl,
    activeDeliveryId: 'd' }, deliveries: [{ deliveryId: 'd', sessionId: 's', state: 'RESPONSE_COMPLETED', processingState: 'ACK_PENDING', response: { rawText: 'PRIVATE' } }] }] });
  const result = await inspectDeliveryOwnership(expected, sources);
  assert.equal(result.status, 'MATCHED'); assert.equal(result.records[0].processingState, 'ACK_PENDING');
  assert.doesNotMatch(JSON.stringify(result), /PRIVATE/u);
});

test('review response receipt is durable before ACK and final owner release', async t => {
  const f = setupAudit(t, { reviewVerdicts: ['SATISFIED'] });
  const web = f.options.webSession, original = web.acknowledgeDelivery;
  let checked = 0;
  web.acknowledgeDelivery = async function(input) {
    const run = f.service.list()[0], receipt = run.webDeliveryReceipts.find(item => item.deliveryId === input.turnId);
    assert.equal(receipt.state, 'ACK_PENDING');
    assert.ok(run.conversationBindings.some(binding => binding.activeDeliveryId === input.turnId));
    assert.equal(f.options.artifactStore.verify(receipt.responseRef.sha256), true);
    checked++; return original.call(this, input);
  };
  const run = await f.run(); assert.equal(run.stage, 'AWAITING_APPLY', run.error);
  assert.ok(checked >= 2); assert.ok(run.webDeliveryReceipts.every(receipt => receipt.state === 'ACKNOWLEDGED'));
  await f.reopen(); assert.equal(f.service.get(run.runId).webDeliveryReceipts.length, run.webDeliveryReceipts.length);
});

test('receipt persistence rejects different bytes under the same delivery identity', t => {
  let run = { conversationBindings: [{ role: 'JUDGE', sessionId: 's', activeDeliveryId: 'd' }], webDeliveryReceipts: [] };
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'bridge-receipt-'));
  t.after(() => fs.rmSync(directory, {recursive:true, force:true}));
  const service = { get: () => run, update: (_id, patch) => { run = { ...run, ...patch }; },
    artifactStore: new ArtifactStore(directory) };
  const response = { turnId: 'd', binding: { runId: 'r', sessionId: 's', conversationUrl: 'u' }, body: 'First', packet: { type: 'REVIEW_ASSERTIONS' } };
  persistWebDeliveryReceipt(service, 'r', 'JUDGE', 'd', response);
  persistWebDeliveryReceipt(service, 'r', 'JUDGE', 'd', response);
  assert.equal(run.webDeliveryReceipts.length, 1);
  assert.throws(() => persistWebDeliveryReceipt(service, 'r', 'JUDGE', 'd', { ...response, body: 'Different' }), { code: 'DELIVERY_RECEIPT_MISMATCH' });
});

function recoveryHarness({responseStored = true, audit} = {}) {
  const owner = { currentDeliveryId: 'd', sessionId: 's', runId: 'r', conversationUrl: 'https://chatgpt.com/c/test' };
  let run = { runId: 'r', conversationBindings: [{ role: 'JUDGE', sessionId: 's', conversationUrl: owner.conversationUrl, activeDeliveryId: 'd' }],
    webDeliveryReceipts: responseStored ? [{ deliveryId: 'd', sessionId: 's', conversationUrl: owner.conversationUrl, state: 'ACK_PENDING',
      responseRef: { sha256: 'response' }, packetRef: { sha256: 'packet' } }] : [] };
  let observed = { ...owner, hasCompletedDelivery: false, pageReachable: true, pageBusy: false, generating: false, extensionBusy: false };
  let dropDiscardReply = false, discardReceipt = true, dropAckReply = false, validEvidence = true, discardCalls = 0, ackCalls = 0;
  const codeChanges = { jobs: new Map(), workers: new Map(), reviewerWebBusy: () => false,
    get: () => run, update: (_id, patch) => { run = { ...run, ...patch }; }, artifactStore: { verify: () => validEvidence } };
  const web = { inspect: async () => ({ binding: { ...owner } }), inspectDelivery: async () => structuredClone(observed),
    discardDelivery: async input => {
      assert.equal(run.webDeliveryDiscardIntent.currentDeliveryId, input.currentDeliveryId); discardCalls++;
      if (discardReceipt) observed = { ...observed, currentDeliveryId: null, lastDeliveryDiscard: { ...owner, deliveryId: 'd' } };
      if (dropDiscardReply) { dropDiscardReply = false; throw Object.assign(new Error('Lost reply'), { code: 'EXTENSION_DISCONNECTED' }); }
      return { ...input, result: 'discarded' };
    }, acknowledgeDelivery: async () => {
      assert.equal(run.webDeliveryReceipts[0].state, 'ACK_PENDING'); assert.equal(run.conversationBindings[0].activeDeliveryId, 'd');
      ackCalls++; observed = { ...observed, currentDeliveryId: null, lastAcknowledgedDelivery: { ...owner, deliveryId: 'd' } };
      if (dropAckReply) { dropAckReply = false; throw Object.assign(new Error('Lost reply'), { code: 'EXTENSION_DISCONNECTED' }); }
      return { ...owner, currentDeliveryId: null };
    } };
  const auditEvents = [];
  const actions = createDeliveryRecoveryActions({ web, getSources: async () => ({ contexts: [], runs: [run] }),
    getServices: async () => ({ codeChanges }), audit:async event => { auditEvents.push(event); await audit?.(event); } });
  return { actions, codeChanges, owner, run: () => run, observe: patch => { observed = { ...observed, ...patch }; },
    discard: () => actions.discard({ ...owner, reason: 'Reviewed original conversation', unresolvedResultConfirmed: true, noAutomaticResendConfirmed: true }),
    dropDiscard: () => { dropDiscardReply = true; }, setDiscardReceipt: value => { discardReceipt = value; },
    dropAck: () => { dropAckReply = true; }, invalidEvidence: () => { validEvidence = false; },
    calls: () => ({ discardCalls, ackCalls }), auditEvents };
}

test('ACK recovery settles a saved advisory response without replacing it or revoking candidate approval', async () => {
  const f = recoveryHarness();
  const candidate = {candidateId:'reviewed-candidate'};
  f.codeChanges.update('r', {stage:'AWAITING_APPLY', candidate,
    reviewDiscussions:[{discussionId:'d', status:'UNCONFIRMED', response:'Original advisory response.'}]});
  await f.actions.acknowledge(f.owner);
  assert.equal(f.run().stage, 'AWAITING_APPLY');
  assert.deepEqual(f.run().candidate, candidate);
  assert.equal(f.run().reviewDiscussions[0].response, 'Original advisory response.');
  assert.equal(f.run().reviewDiscussions[0].status, 'DELIVERED');
  assert.equal(f.run().webDeliveryReceipts[0].state, 'ACKNOWLEDGED');
  assert.equal(f.calls().ackCalls, 1);
});

test('automatic ACK requires matching completed advisory bytes and exact ownership', async () => {
  const f = recoveryHarness();
  const rawText = 'Original advisory response.';
  const receipt = f.run().webDeliveryReceipts[0];
  f.codeChanges.update('r', {stage:'AWAITING_APPLY',
    reviewDiscussions:[{discussionId:'d', status:'UNCONFIRMED', response:rawText}],
    webDeliveryReceipts:[{...receipt, privateResponseRef:{sha256:'private'}}]});
  f.codeChanges.artifactStore.readPrivateResponse = () => ({
    version:1, runId:'r', sessionId:'s', role:'JUDGE', deliveryId:'d',
    rawText, packet:{type:'REVIEW_DISCUSSION_TEXT'},
  });
  const completed = {turnId:'d', binding:f.owner, rawText:'Different response.'};
  f.observe({documentId:'doc', observedDocumentId:'doc', observedConversationUrl:f.owner.conversationUrl,
    completedDelivery:completed});
  await assert.rejects(f.actions.acknowledge(f.owner,{automatic:true}), {code:'DELIVERY_RECOVERY_MISMATCH'});
  assert.equal(f.calls().ackCalls, 0);
  assert.equal(f.run().webDeliveryReceipts[0].state, 'ACK_PENDING');
  f.observe({currentDeliveryId:'other', completedDelivery:{...completed,rawText}});
  await assert.rejects(f.actions.acknowledge(f.owner,{automatic:true}), {code:'DELIVERY_RESPONSE_REQUIRED'});
  assert.equal(f.calls().ackCalls, 0);
  f.observe({currentDeliveryId:'d', completedDelivery:{...completed,rawText}});
  await f.actions.acknowledge(f.owner,{automatic:true});
  assert.equal(f.calls().ackCalls, 1);
  assert.equal(f.run().reviewDiscussions[0].response, rawText);
  assert.equal(f.run().webDeliveryReceipts[0].state, 'ACKNOWLEDGED');
});

test('automatic preparation ACK requires a saved response and proof of the same idle extension delivery', () => {
  const raw = 'saved response';
  const server = {status:'MATCHED', otherActive:false,
    records:[{kind:'PREPARATION', active:true, processingState:'ACK_PENDING', responseStored:true}]};
  const extension = {exact:true, pageIdentityConfirmed:true, extensionBusy:false, pageBusy:false, generating:false,
    responseFingerprint:{sha256:createHash('sha256').update(raw).digest('hex')}};
  assert.doesNotThrow(() => assertQueuedPreparationAck({server, extension}, raw));
  assert.throws(() => assertQueuedPreparationAck({server, extension}, ''), {code:'DELIVERY_RESPONSE_REQUIRED'});
  assert.throws(() => assertQueuedPreparationAck({server, extension}, 'changed'), {code:'DELIVERY_RECOVERY_MISMATCH'});
  assert.throws(() => assertQueuedPreparationAck({server, extension:{...extension, exact:false}}, raw),
    {code:'DELIVERY_RECOVERY_MISMATCH'});
  assert.throws(() => assertQueuedPreparationAck({server, extension:{...extension, pageBusy:true}}, raw),
    {code:'WEB_SESSION_BUSY'});
  assert.doesNotThrow(() => assertQueuedPreparationAck({server, extension:{...extension, exact:false,
    responseFingerprint:null, ackConfirmed:true}}, raw));
});

test('server discard retains its owner after a lost reply and finalizes only the exact extension receipt', async () => {
  const f = recoveryHarness({responseStored:false}); f.dropDiscard();
  await assert.rejects(f.discard(), { code: 'EXTENSION_DISCONNECTED' });
  assert.equal(f.run().conversationBindings[0].activeDeliveryId, 'd');
  assert.equal(f.run().webDeliveryDiscardIntent.status,'VERIFY_REQUIRED');
  assert.equal(f.run().webDeliveryDiscardIntent.lastErrorCode,'EXTENSION_DISCONNECTED');
  const seen = await f.actions.inspect(f.owner); assert.equal(seen.extension.discardConfirmed, true);
  await f.discard(); await f.discard();
  assert.equal(f.run().conversationBindings[0].activeDeliveryId, null); assert.equal(f.run().stage, 'HOLD');
  assert.equal(f.run().webDeliveryReceipts.length,0);
  assert.equal(f.run().webDeliveryDiscardIntent.confirmed,true);
  assert.equal(f.run().webDeliveryDiscardIntent.resultStatus,'COMPLETION_RESPONSE_UNCONFIRMED');
  assert.deepEqual(f.auditEvents.map(event=>event.phase),['STARTED','FAILED','STARTED','COMPLETED']);
  const terminal = (await f.actions.inspect(f.owner)).server.records[0];
  assert.equal(terminal.state,'RECOVERY_DISCARDED');
  assert.equal(terminal.responseStored,false);
  assert.equal(f.calls().discardCalls, 2);
});
test('active review discard writes completion to the audit only after the exact extension receipt', async t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'bridge-active-review-discard-'));
  t.after(() => fs.rmSync(directory, {recursive:true, force:true}));
  const f = recoveryHarness({responseStored:false, audit:createDeliveryRecoveryAudit({directory})});
  const candidate = {candidateId:'retained-candidate'};
  f.codeChanges.update(f.owner.runId, {candidate});
  f.setDiscardReceipt(false);
  await assert.rejects(f.discard(), {code:'DISCARD_UNCONFIRMED'});
  assert.equal(f.run().conversationBindings[0].activeDeliveryId, f.owner.currentDeliveryId);
  assert.equal(f.run().webDeliveryDiscardIntent.status, 'VERIFY_REQUIRED');
  f.setDiscardReceipt(true);
  const result = await f.discard();
  assert.equal(result.resultStatus, 'COMPLETION_RESPONSE_UNCONFIRMED');
  assert.equal(f.run().conversationBindings[0].activeDeliveryId, null);
  assert.deepEqual(f.run().candidate, candidate);
  assert.deepEqual(f.run().webDeliveryReceipts, []);
  const records = fs.readFileSync(path.join(directory,'events.jsonl'),'utf8').trim().split('\n').map(JSON.parse);
  assert.deepEqual(records.map(x=>[x.phase,x.resultStatus,x.disposalStatus]), [
    ['STARTED','UNKNOWN','UNVERIFIED'], ['FAILED','UNKNOWN','UNVERIFIED'],
    ['STARTED','UNKNOWN','UNVERIFIED'], ['COMPLETED','COMPLETION_RESPONSE_UNCONFIRMED','BOTH_DISCARDED'],
  ]);
});
test('releasing a leftover reviewer delivery preserves the cancelled run and candidate', async () => {
  const f = recoveryHarness({responseStored:false});
  const candidate = { candidateId:'saved-candidate' };
  f.codeChanges.update(f.owner.runId, { stage:'CANCELLED', terminationReason:'RECOVERY_ABANDONED', candidate });
  await f.discard();
  assert.equal(f.run().stage, 'CANCELLED');
  assert.equal(f.run().terminationReason, 'RECOVERY_ABANDONED');
  assert.deepEqual(f.run().candidate, candidate);
  assert.equal(f.run().conversationBindings[0].activeDeliveryId, null);
});
test('an unrelated extension response blocks REVIEW discard before a durable intent', async () => {
  const f = recoveryHarness({responseStored:false});
  f.observe({hasCompletedDelivery:true});
  await assert.rejects(f.discard(),{code:'DELIVERY_RESPONSE_REQUIRED'});
  assert.equal(f.run().webDeliveryDiscardIntent,undefined);
  assert.equal(f.calls().discardCalls,0);
});

test('server discard cannot convert a missing extension record or a new owner into success', async () => {
  const f = recoveryHarness({responseStored:false}); f.observe({ currentDeliveryId: null });
  await assert.rejects(f.discard(), { code: 'DELIVERY_RECOVERY_MISMATCH' });
  f.observe({ currentDeliveryId: 'new-owner' });
  await assert.rejects(f.discard(), { code: 'DELIVERY_RECOVERY_MISMATCH' });
  assert.equal(f.run().conversationBindings[0].activeDeliveryId, 'd'); assert.equal(f.calls().discardCalls, 0);
});

test('a server-only owner needs an additional explicit missing-extension confirmation', async () => {
  const f = recoveryHarness({responseStored:false}); f.observe({ currentDeliveryId: null });
  await f.actions.discard({ ...f.owner, reason: 'Reviewed server-only ownership', unresolvedResultConfirmed: true,
    noAutomaticResendConfirmed: true, extensionRecordMissingConfirmed: true });
  assert.equal(f.run().conversationBindings[0].activeDeliveryId, null);
  assert.equal(f.run().webDeliveryDiscardIntent.confirmed,true);
  const parked = recoveryHarness({responseStored:false}); parked.observe({ currentDeliveryId: null, scopedDeliveries: [{ sessionId: 's', deliveryId: 'd' }] });
  await assert.rejects(parked.actions.discard({ ...parked.owner, reason: 'Reviewed', unresolvedResultConfirmed: true,
    noAutomaticResendConfirmed: true, extensionRecordMissingConfirmed: true }), { code: 'WEB_SESSION_BUSY' });
});

test('extension confirms a server-only discard without clearing a new or parked delivery', async () => {
  const f = await harness({ stored: { currentDeliveryId: null } }), messages = [];
  const command = patch => discardExactDelivery({ store: f.store, turnGate: f.turnGate, tabs:f.tabs, send: message => messages.push(message),
    message: { requestId: 'discard-server-only', payload: { ...f.owner, currentDeliveryId: 'd', reason: 'Reviewed server owner',
      unresolvedResultConfirmed: true, noAutomaticResendConfirmed: true, ...patch } } });
  await command(); assert.equal(messages[0].payload.code, 'DELIVERY_RECOVERY_MISMATCH');
  await command({ extensionRecordMissingConfirmed: true }); assert.equal(messages[1].type, 'web.delivery.discarded');
  assert.equal((await f.store.read()).lastDeliveryDiscard.remoteAlreadyMissing, true);
  await f.store.reserveDelivery('new'); await command({ extensionRecordMissingConfirmed: true });
  assert.equal(messages[2].payload.code, 'DELIVERY_RECOVERY_MISMATCH'); assert.equal((await f.store.read()).currentDeliveryId, 'new');
});

test('server discard rejects active generation and missing explicit confirmation', async () => {
  const f = recoveryHarness({responseStored:false}); f.observe({ generating: true });
  await assert.rejects(f.discard(), { code: 'WEB_SESSION_BUSY' });
  await assert.rejects(f.actions.discard({ ...f.owner, reason: 'Reviewed' }), { code: 'DISCARD_CONFIRMATION_REQUIRED' });
  assert.equal(f.calls().discardCalls, 0);
});

test('ACK recovery checks durable evidence and retains server ownership until the exact reply succeeds', async () => {
  const invalid = recoveryHarness(); invalid.invalidEvidence();
  await assert.rejects(invalid.actions.acknowledge(invalid.owner), { code: 'DELIVERY_RESPONSE_REQUIRED' });
  assert.equal(invalid.calls().ackCalls, 0);
  const f = recoveryHarness(); f.dropAck();
  f.codeChanges.jobs.set(f.owner.runId, true);
  assert.equal((await f.actions.inspect(f.owner)).canAcknowledge, false);
  await assert.rejects(f.actions.acknowledge(f.owner), {code:'WEB_SESSION_BUSY'});
  assert.equal(f.calls().ackCalls, 0);
  f.codeChanges.jobs.delete(f.owner.runId);
  assert.equal((await f.actions.inspect(f.owner)).canAcknowledge, true);
  await assert.rejects(f.actions.acknowledge(f.owner), { code: 'EXTENSION_DISCONNECTED' });
  assert.equal(f.run().conversationBindings[0].activeDeliveryId, 'd'); assert.equal(f.run().webDeliveryReceipts[0].state, 'ACK_PENDING');
  await f.actions.acknowledge(f.owner); await f.actions.acknowledge(f.owner);
  assert.equal(f.calls().ackCalls, 2); assert.equal(f.run().conversationBindings[0].activeDeliveryId, null);
  assert.equal(f.run().webDeliveryReceipts[0].state, 'ACKNOWLEDGED'); assert.equal(f.run().stage, 'HOLD');
});

test('parked deliveries retain ownership, block the same target and can be selected without clearing or sending', async () => {
  const f = await harness();
  await f.store.bindSession({ lastBoundSessionId: 'other-session', lastBoundRunId: 'other-run', tabId: 8,
    windowId: 3, documentId: 'other-doc', frameId: 0, conversationUrl: 'https://chatgpt.com/c/other', conversationId: 'other' });
  assert.equal((await f.store.read()).deliveryScopes.s.lastBoundRunId, 'r');
  await f.store.bindSession({ lastBoundSessionId: 'other-session', lastBoundRunId: 'other-run', tabId: 7,
    windowId: 3, documentId: 'new-doc', frameId: 0, conversationUrl: 'https://chatgpt.com/c/test', conversationId: 'test' });
  await assert.rejects(f.store.reserveDelivery('new'), { code: 'RECOVERY_REQUIRED' });
  await f.review.selectScope({ sessionId: 's', deliveryId: 'd' });
  const restored = await f.store.read(); assert.equal(restored.currentDeliveryId, 'd');
  assert.equal(restored.lastBoundRunId, 'r'); assert.equal(restored.documentId, 'doc');
  await assert.rejects(f.store.bindSession({ lastBoundSessionId: 's', lastBoundRunId: 'different' }), { code: 'DELIVERY_RECOVERY_MISMATCH' });
});

test('old scopes without binding metadata stay preserved and cannot be guessed by the popup', async () => {
  const f = await harness({ stored: { deliveryScopes: { old: { currentDeliveryId: 'legacy' } } } });
  await assert.rejects(f.review.selectScope({ sessionId: 'old', deliveryId: 'legacy' }), { code: 'DELIVERY_SCOPE_OWNER_UNCONFIRMED' });
  assert.equal((await f.store.read()).deliveryScopes.old.currentDeliveryId, 'legacy');
  assert.equal((await f.store.read()).currentDeliveryId, 'd');
});

test('diagnostic metadata excludes response bytes and secrets while preserving injection causes', () => {
  const details = { code: 'CONTENT_SCRIPT_INJECTION_FAILED', causeCode: 'PERMISSION_DENIED',
    completedDelivery: { turnId: 'd', text: 'private-response', packet: { body: 'private-body' } }, sharedSecret: 'private-secret' };
  const logged = JSON.stringify(diagnosticMetadata(details));
  assert.match(logged, /PERMISSION_DENIED/u); assert.doesNotMatch(logged, /private-/u);
  assert.doesNotMatch(diagnosticError({ code: 'INJECTION_FAILED', message: 'Failure', details }), /private-/u);
});

test('dashboard distinguishes a durable ACK wait from an unresolved held reviewer delivery', () => {
  const f = recoveryHarness(), run = { ...f.run(), phase: 'HOLD' };
  const pending = reviewerRoleSummary(run, null, 'JUDGE'); assert.equal(pending.tone, 'warn'); assert.match(pending.status, /ACK/u);
  run.webDeliveryReceipts = [];
  const unknown = reviewerRoleSummary(run, null, 'JUDGE'); assert.equal(unknown.tone, 'warn'); assert.match(unknown.status, /전송 결과 확인/u);
});

test('production HTTP recovery routes enforce read credentials, mutation origin and explicit confirmations', async t => {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'delivery-review-http-'));
  const linkSource=path.join(scratch,'link-probe'),linkTarget=path.join(scratch,'link-probe-target');
  fs.writeFileSync(linkSource,'probe');
  try{fs.linkSync(linkSource,linkTarget);}catch(error){
    fs.rmSync(scratch,{recursive:true,force:true});
    if(['EPERM','ENOTSUP','EOPNOTSUPP'].includes(error.code)){t.skip(`Diagnostics require filesystem hard links (${error.code}).`);return;}
    throw error;
  }
  const f = recoveryHarness({responseStored:false}), token = 'delivery-test-dashboard-token-0123456789';
  const config = { host: '127.0.0.1', port: 0, baseUrl: 'http://127.0.0.1:0', workspace: scratch, demoMode: false,
    persistence: { databasePath: path.join(scratch, 'controller.sqlite') }, dashboard: { token },
    webExtension: { enabled: true, expectedExtensionIdentity: 'delivery-test-extension', sharedSecret: 'delivery-test-extension-secret-0123456789' }, relay: { webResponseTimeoutMs: 1000 } };
  f.codeChanges.list = () => [f.run()];
  const bridge = createBridgeServer({ runtimeConfig: config, createLiveRuntime: async () => ({
    codeChanges: f.codeChanges, store: { getDelivery: () => null }, close: async () => {} }) });
  bridge.webSession.inspectDelivery = async () => ({ ...f.owner, pageReachable: true, pageBusy: false, generating: false, extensionBusy: false });
  t.after(async () => { await bridge.close(); fs.rmSync(scratch, { recursive: true, force: true }); });
  const address = await bridge.listen(), base = 'http://127.0.0.1:' + address.port;
  const query = '/api/delivery-review?' + new URLSearchParams(f.owner);
  assert.equal((await fetch(base + query)).status, 401);
  const response = await fetch(base + query, { headers: { Authorization: 'Bearer ' + token } });
  assert.equal(response.status, 200); assert.equal((await response.json()).server.status, 'MATCHED');
  const post = (endpoint, origin, body) => fetch(base + endpoint, { method: 'POST', body: JSON.stringify(body),
    headers: { Authorization: 'Bearer ' + token, Origin: origin, 'Content-Type': 'application/json' } });
  assert.equal((await post('/api/delivery-review/discard', 'https://outside.example', f.owner)).status, 403);
  assert.equal((await post('/api/delivery-review/ack', 'https://outside.example', f.owner)).status, 403);
  const missing = await post('/api/delivery-review/discard', config.baseUrl, f.owner);
  assert.equal(missing.status, 409); assert.equal((await missing.json()).code, 'DISCARD_CONFIRMATION_REQUIRED');
  assert.equal(f.run().conversationBindings[0].activeDeliveryId, 'd'); assert.equal(f.calls().discardCalls, 0);
});

test('orphan replay still checks server absence and cannot bypass a newly present server record',async()=>{
  const f=await harness();await f.discard();
  const review=createDeliveryReview({store:f.store,turnGate:f.turnGate,tabs:f.tabs,inspectServer:async()=>({status:'MATCHED',records:[{state:'RECOVERY_DISCARDED'}]})});
  await assert.rejects(review.discardOrphan({...f.owner,reason:'Reviewed',unresolvedResultConfirmed:true,noAutomaticResendConfirmed:true,
    orphanOwnershipCleanupConfirmed:true}),{code:'SERVER_DELIVERY_NOT_MISSING'});
  assert.equal((await f.store.read()).lastDeliveryDiscard.deliveryId,'d');
});

test('discard rechecks unavailable pages even when the server saw an idle tab', async () => {
  for (const terminalDiscardConfirmed of [false,true]) {
    for (const page of [null, {ok:false}, {ok:true,busy:false}, {ok:true,generating:false}]) {
      const f = await harness(), replies = [];
      const attempt = flag => discardExactDelivery({store:f.store,turnGate:f.turnGate,
        tabs:{sendMessage:async () => page},send:reply=>replies.push(reply),
        message:{requestId:'unobserved',payload:{...f.owner,terminalDiscardConfirmed,
          ownerSnapshot:{tabId:7,documentId:'doc',frameId:0},unresolvedResultConfirmed:true,
          noAutomaticResendConfirmed:true,reason:'USER_DISCARDED',pageStateUnconfirmedConfirmed:flag}}});
      await attempt(undefined);
      assert.equal(replies.at(-1).payload.code,'PAGE_STATE_CONFIRMATION_REQUIRED');
      assert.equal((await f.store.read()).currentDeliveryId,'d');
      await attempt(true);
      assert.equal(replies.at(-1).type,'web.delivery.discarded');
      const receipt = (await f.store.read()).lastDeliveryDiscard;
      assert.equal(receipt.pageUnconfirmed,true);
      assert.equal(receipt.pageStateUnconfirmedConfirmed,true);
    }
  }
});
