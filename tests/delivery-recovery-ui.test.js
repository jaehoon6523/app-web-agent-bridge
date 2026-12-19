import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import { webcrypto as crypto } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const owner = { currentDeliveryId: 'delivery_01', sessionId: 'session_01', runId: 'run_01', conversationUrl: 'https://chatgpt.com/c/test' };
const tick = () => new Promise(resolve => setImmediate(resolve));

function node() {
  const listeners = new Map();
  return { hidden: false, checked: false, disabled: false, textContent: '', value: '', options: [],
    addEventListener(name, listener) { listeners.set(name, listener); },
    async fire(name) { return listeners.get(name)?.(); },
    replaceChildren(...children) { this.options = children; },
  };
}
function dom() {
  const nodes = new Map();
  const get = id => { if (!nodes.has(id)) nodes.set(id, node()); return nodes.get(id); };
  return { get, document: { getElementById: get, querySelector: name => get(name.slice(1)), createElement: () => node() } };
}
async function controller(initial, after, outcome = { discarded: true }) {
  const ui = dom(); let current = initial, posted = null, readCount = 0, sessionCount = 0;
  const attachmentPosts = [];
  const fetch = async (url, opts = {}) => {
    if (url === '/api/dashboard/session') {
      const token = 'session-' + ++sessionCount;
      return { ok: true, json: async () => ({ token }) };
    }
    if (url.startsWith('/api/delivery-review?')) {
      readCount++;
      if (outcome.restarted && readCount > 1 && opts.headers.Authorization === 'Bearer session-1') {
        return { ok:false, status:401, json:async () => ({error:'Expired session'}) };
      }
      if (current?.inspectionError) return { ok: false, json: async () => ({ error: current.inspectionError }) };
      return { ok: true, json: async () => current };
    }
    if (url.startsWith('/api/message-dom-inspection') && outcome.inspectPrompt) {
      return outcome.inspectPrompt(url, opts);
    }
    if (url === '/api/message-dom-inspection/download-plain-attachment') {
      attachmentPosts.push({ url, method:opts.method, body:JSON.parse(opts.body), authorization:opts.headers.Authorization });
      return outcome.attachmentResponse
        ? outcome.attachmentResponse(url, opts, attachmentPosts)
        : { ok:true, status:200, headers:{ get:() => 'request-attachment-1' }, json:async () => outcome.attachmentResult };
    }
    if (url === '/api/delivery-review/ack') {
      if (outcome?.networkError) throw new Error(outcome.networkError);
      if (outcome?.httpError) return { ok: false, status: 409, json: async () => ({ error: outcome.httpError }) };
      current = after;
      return { ok: true, json: async () => ({ acknowledged: true }) };
    }
    if (url === '/api/delivery-review/discard') {
      posted = JSON.parse(opts.body);
      if (outcome?.networkError) throw new Error(outcome.networkError);
      if (outcome?.httpError) return { ok: false, status: 409, json: async () => ({ error: outcome.httpError }) };
      current = after;
      return { ok: true, json: async () => outcome };
    }
    throw Error('Unexpected request ' + url);
  };
  const script = await fs.readFile(path.join(root, 'public/delivery-recovery.js'), 'utf8');
  vm.runInNewContext(script, { document: ui.document, location: { search: '?' + new URLSearchParams(owner) },
    URL, URLSearchParams, AbortSignal, fetch,
    sessionStorage:{ getItem:key => outcome.sessionStorage?.[key] ?? null,
      setItem:(key, value) => { if (outcome.sessionStorage) outcome.sessionStorage[key] = value; } },
  }, { filename: 'delivery-recovery.js' });
  await tick();
  return { ...ui, posted: () => posted, readCount: () => readCount, attachmentPosts:() => attachmentPosts };
}
const record = { kind: 'PREPARATION', active: false, state: 'RECOVERY_DISCARDED', responseStored: false };
const before = { server: { status: 'MATCHED', records: [record], otherActive: false }, extension: {
  exact: true, discardConfirmed: false, ackConfirmed: false, extensionBusy: false, otherActive: false,
  pageReachable: false, pageIdentityConfirmed: false, pageBusy: null, generating: null,
  terminalDiscardProtocol: 1, hasCompletedDelivery: false, phase: 'UNRESOLVED' } };
const verified = { server: before.server, extension: { ...before.extension, exact: false, discardConfirmed: true } };

const judgeAttachment = {
  server:{ status:'MATCHED', otherActive:false, records:[{ kind:'PLAIN', active:true,
    runId:owner.runId, sessionId:owner.sessionId, deliveryId:owner.currentDeliveryId,
    expectedAttachment:{ fileName:'review.diff', utf8Bytes:195, sha256:'0b3ab996878fc11149c8a2ef0728bd471bba1370966410f31e8d1c7c2d928d67' },
    observedConversation:{ conversationId:'6b1b86c8-9078-83ec-8448-0170fe6b86cf',
      conversationUrl:'https://chatgpt.com/c/6b1b86c8-9078-83ec-8448-0170fe6b86cf',
      userMessageId:'954e366b-bbcb-4f00-ae8f-000c4b43cce6', tabId:2010551792 } }] },
  extension:{ available:true, exact:true, extensionBusy:false, otherActive:false, hasCompletedDelivery:false,
    phase:'UNRESOLVED', pageBusy:false, generating:false },
};

test('copy fingerprint uses the observed message and does not store or acknowledge a response', async () => {
  const observed = judgeAttachment.server.records[0].observedConversation;
  const adjacentAssistantMessageId = '55555555-5555-4555-8555-555555555555';
  const attempts = [];
  const ui = await controller(judgeAttachment, judgeAttachment, { inspectPrompt:async (url, opts) => {
    attempts.push({ url, method:opts.method, owner:JSON.parse(opts.body), authorization:opts.headers.Authorization });
    return { ok:true, status:200, json:async () => ({
      result:'FOUND', userMessageId:observed.userMessageId, adjacentAssistantMessageId, copyStatus:'CAPTURED', copyMatch:true,
      copiedBody:{ utf8Bytes:2820, sha256:'a'.repeat(64) }, requestId:'copy-test-request',
    }) };
  } });
  assert.equal(ui.get('verifyCopiedPrompt').hidden, false);
  await ui.get('verifyCopiedPrompt').fire('click');
  assert.deepEqual(attempts, [{
    url:'/api/message-dom-inspection/copy-plain-prompt', method:'POST', owner, authorization:'Bearer session-1',
  }]);
  const observation = JSON.parse(ui.get('details').textContent).copiedPromptInspection;
  assert.equal(observation.matches, true);
  assert.equal(observation.adjacentAssistantMessageId, adjacentAssistantMessageId);
  assert.equal(ui.attachmentPosts().length, 0);
});

test('assistant copy failure stage and code reach recovery screen and JSON without response text', async () => {
  const observed = judgeAttachment.server.records[0].observedConversation;
  const posts = [];
  const ui = await controller(judgeAttachment, judgeAttachment, { inspectPrompt:async (url, opts) => {
    posts.push({ url, method:opts.method, body:JSON.parse(opts.body), authorization:opts.headers.Authorization });
    return { ok:true, status:200, json:async () => ({ requestId:'assistant-copy-request', result:'FOUND',
      userMessageId:observed.userMessageId, adjacentAssistantMessageId:'22222222-2222-4222-8222-222222222222',
      assistantCopyDiagnostic:{ status:'GENERATION_IN_PROGRESS', stage:'response_state', code:'GENERATION_IN_PROGRESS',
        completionStatus:'GENERATION_IN_PROGRESS' } }) };
  } });
  assert.equal(ui.get('verifyAssistantCopy').hidden, false);
  await ui.get('verifyAssistantCopy').fire('click');
  await ui.get('verifyAssistantCopy').fire('click');
  assert.equal(posts.length, 1);
  assert.equal(posts[0].url, '/api/message-dom-inspection/copy-plain-prompt');
  assert.deepEqual(posts[0].body, { ...owner, assistantOnly:true });
  assert.equal(posts[0].authorization, 'Bearer session-1');
  const diagnostic = JSON.parse(ui.get('details').textContent).assistantCopyInspection;
  assert.deepEqual(diagnostic.diagnostic, { status:'GENERATION_IN_PROGRESS', stage:'response_state', code:'GENERATION_IN_PROGRESS',
    completionStatus:'GENERATION_IN_PROGRESS' });
  assert.match(ui.get('promptInspection').textContent, /response_state · GENERATION_IN_PROGRESS · 생성 GENERATION_IN_PROGRESS/);
  assert.doesNotMatch(ui.get('details').textContent, /assistant response body|clipboard contents/iu);
  assert.equal(ui.posted(), null);
});

test('attachment verification sends one authenticated request for the saved owner and displays matched fingerprints', async () => {
  const gate = {};
  gate.promise = new Promise(resolve => { gate.resolve = resolve; });
  const ui = await controller(judgeAttachment, judgeAttachment, { attachmentResponse:() => gate.promise });
  const first = ui.get('verifyAttachment').fire('click');
  assert.equal(ui.get('verifyAttachment').disabled, true);
  await ui.get('verifyAttachment').fire('click');
  assert.equal(ui.attachmentPosts().length, 1, 'a concurrent click must not duplicate the diagnostic POST');
  assert.equal(ui.attachmentPosts()[0].url, '/api/message-dom-inspection/download-plain-attachment');
  assert.equal(ui.attachmentPosts()[0].method, 'POST');
  assert.deepEqual(ui.attachmentPosts()[0].body, { ...owner, fileName:'review.diff' });
  assert.equal(ui.attachmentPosts()[0].authorization, 'Bearer session-1');
  gate.resolve({ ok:true, status:200, headers:{ get:() => 'request-attachment-1' }, json:async () => ({
    downloadMatch:true, download:{ utf8Bytes:195, sha256:'0b3ab996878fc11149c8a2ef0728bd471bba1370966410f31e8d1c7c2d928d67' },
  }) });
  await first;
  assert.equal(ui.attachmentPosts().length, 1);
  assert.match(ui.get('promptInspection').textContent, /195바이트.*기준 일치/);
  assert.match(ui.get('details').textContent, /request-attachment-1/);
  assert.equal(ui.get('verifyAttachment').disabled, true, 'a completed probe cannot be retried in the same recovery page');
  assert.equal(ui.posted(), null, 'attachment verification must not call ACK/discard');
});

test('attachment verification reports HTTP diagnostics and does not retry', async () => {
  const ui = await controller(judgeAttachment, judgeAttachment, { attachmentResponse:async () => ({
    ok:false, status:503, headers:{ get:() => 'request-attachment-failed' }, json:async () => ({
      code:'MESSAGE_DOM_INSPECTION_TIMEOUT', diagnostic:{ stage:'response_wait' },
    }),
  }) });
  await ui.get('verifyAttachment').fire('click');
  await ui.get('verifyAttachment').fire('click');
  assert.equal(ui.attachmentPosts().length, 1);
  assert.match(ui.get('promptInspection').textContent, /HTTP 503.*MESSAGE_DOM_INSPECTION_TIMEOUT.*response_wait.*request-attachment-failed.*재시도하지 않았습니다/);
  assert.equal(ui.posted(), null);
});

test('attachment verification rejects a hash mismatch even when the server downloadMatch flag is true', async () => {
  const ui = await controller(judgeAttachment, judgeAttachment, { attachmentResult:{
    downloadMatch:true, download:{ utf8Bytes:195, sha256:'f'.repeat(64) },
  } });
  await ui.get('verifyAttachment').fire('click');
  assert.equal(ui.attachmentPosts().length, 1);
  assert.match(ui.get('promptInspection').textContent, /195바이트.*기준 불일치 또는 미확인/);
  const details = JSON.parse(ui.get('details').textContent);
  assert.equal(details.attachmentInspection.result, 'NOT_MATCHED');
  assert.equal(details.attachmentInspection.observed.sha256, 'f'.repeat(64));
  assert.equal(ui.posted(), null);
});

test('a parked unsent delivery reports its own ownership separately from other pending turns', async () => {
  const server = { status:'MATCHED', records:[{ kind:'PLAIN', active:false, state:'NOT_DISPATCHED', responseStored:false }] };
  const other = { deliveryId:'another_delivery' };
  const extension = { ...before.extension, exact:false, otherActive:true, otherActiveDeliveries:[{ deliveryId:owner.currentDeliveryId }, other] };
  const ui = await controller({ server, extension }, { server, extension:{ ...extension, otherActiveDeliveries:[other] } });
  assert.match(ui.get('chatgptState').textContent, /미전송/);
  assert.match(ui.get('actionState').textContent, /소유권 확인 대기/);
  assert.equal(ui.get('discardPanel').hidden, true);
  const settled = await controller({ server, extension:{ ...extension, otherActiveDeliveries:[other] } });
  assert.match(settled.get('actionState').textContent, /미전송 종료/);
});

test('delivery review renews an expired session during inspection', async () => {
  const ui = await controller(before, verified, { restarted:true });
  await ui.get('inspect').fire('click');
  await tick();
  assert.equal(ui.readCount(), 3);
  assert.match(ui.get('status').textContent, /상태 확인 완료/);
  assert.equal(ui.posted(), null);
});

test('Judge body comparison and opening renew an invalid dashboard session once', async () => {
  for (const id of ['inspectPrompt', 'openPromptTab']) {
    const calls = [];
    const ui = await controller(before, verified, { inspectPrompt:async (url, opts) => {
      calls.push([url, opts.method, opts.headers.Authorization]);
      if (calls.length === 1) {
        return { ok:false, status:401, json:async () => ({ code:'DASHBOARD_AUTH_INVALID' }) };
      }
      return { ok:true, json:async () => ({ result:'FOUND', diff:{ utf8Bytes:220320 }, diffMatch:true }) };
    } });
    await ui.get(id).fire('click');
    await tick();
    assert.equal(calls.length, 2);
    assert.deepEqual(calls[0].slice(0, 2), calls[1].slice(0, 2));
    assert.deepEqual(calls.map(call => call[2]), ['Bearer session-1', 'Bearer session-2']);
    assert.match(ui.get('promptInspection').textContent, /220320바이트 · 원본 일치/);
    assert.equal(ui.posted(), null);
  }
});

test('pairing refresh renews an expired dashboard session', async () => {
  const ui = dom(), calls = [];
  let generation = 1;
  const script = await fs.readFile(path.join(root, 'public/extension-pairing.js'), 'utf8');
  vm.runInNewContext(script, { document:ui.document, setInterval() {},
    fetch:async (url, options) => {
      calls.push([options.method, url]);
      if (url === '/api/dashboard/session') return {ok:true, json:async () => ({token:'session-' + generation})};
      const valid = options.headers.Authorization === 'Bearer session-' + generation;
      return {ok:valid, status:valid ? 200 : 401, json:async () => ({
        currentIdentity:'owner-' + generation, candidate:{identity:'candidate'}, approvalAvailable:generation > 1,
      })};
    },
  });
  await tick();
  ui.get('confirm').checked = true;
  await ui.get('confirm').fire('change');
  assert.equal(ui.get('approve').disabled, true);
  generation++;
  calls.length = 0;
  await ui.get('refresh').fire('click');
  assert.deepEqual(calls, [['GET', '/api/extension-pairing'], ['POST', '/api/dashboard/session'], ['GET', '/api/extension-pairing']]);
  assert.match(ui.get('current').textContent, /owner-2/);
  assert.equal(ui.get('confirm').checked, false);
  ui.get('confirm').checked = true;
  await ui.get('confirm').fire('change');
  assert.equal(ui.get('approve').disabled, false);
});

test('controller: default summary, detailed raw data, explicit uncertain-page consent and verified receipt', async () => {
  const ui = await controller(before, verified);
  assert.match(ui.get('recordStatus').textContent, /기록 불일치/);
  assert.match(ui.get('serverState').textContent, /이미 폐기/);
  assert.match(ui.get('extensionState').textContent, /소유권이 남아/);
  assert.match(ui.get('chatgptState').textContent, /미확정/);
  assert.doesNotMatch(ui.get('chatgptState').textContent, /전송을 닫았습니다/);
  assert.match(ui.get('details').textContent, /terminalDiscardProtocol/);
  await ui.get('pageUnknown').fire('input');
  assert.equal(ui.get('discard').disabled, true, 'Unreachable page still needs explicit consent');
  ui.get('pageUnknown').checked = true;
  await ui.get('pageUnknown').fire('input');
  assert.equal(ui.get('discard').disabled, false);
  await ui.get('discard').fire('click');
  assert.equal(ui.readCount(), 2, 'Reinspection is required after mutation');
  assert.equal(ui.posted().noAutomaticResendConfirmed, true);
  assert.equal(ui.posted().terminalDiscardConfirmed, true);
  assert.equal(ui.posted().unresolvedResultConfirmed, true);
  assert.match(ui.get('status').textContent, /정리 완료/);
  assert.match(ui.get('status').textContent, /ChatGPT 처리 결과는 미확정/);
  assert.match(ui.get('chatgptState').textContent, /전송을 닫았습니다/);
});

test('controller: a successful mutation response without persisted receipt is not success', async () => {
  const ui = await controller(before, before);
  ui.get('pageUnknown').checked = true;
  await ui.get('pageUnknown').fire('input');
  await ui.get('discard').fire('click');
  assert.match(ui.get('status').textContent, /최종 폐기 영수증을 확인하지 못했습니다/);
  assert.doesNotMatch(ui.get('status').textContent, /정리 완료/);
});

test('controller: generation in progress cannot enable discard', async () => {
  const running = { ...before, extension: { ...before.extension, generating: true } };
  const ui = await controller(running, running);
  ui.get('pageUnknown').checked = true;
  await ui.get('pageUnknown').fire('input');
  assert.equal(ui.get('discard').disabled, true);
});

test('controller allows explicit query discard after navigation', async () => {
  const query = {server:{status:'MATCHED',otherActive:false,records:[{kind:'QUERY',active:true,state:'UNRESOLVED',
    responseStored:false,processingState:null}]},extension:{...before.extension,exact:true,pageReachable:true,
    pageBusy:false,generating:false,extensionBusy:false,hasCompletedDelivery:false,phase:'UNRESOLVED',
    pageIdentityConfirmed:false}};
  const ui = await controller(query,query);
  assert.equal(ui.get('discard').disabled,false);
  assert.equal(ui.get('pageUnknownLabel').hidden,true);
  for (const patch of [{pageReachable:false}, {pageBusy:null}, {generating:null}]) {
    const changed = {...query,extension:{...query.extension,...patch}};
    const uncertain = await controller(changed,changed);
    assert.equal(uncertain.get('pageUnknownLabel').hidden,false);
    assert.equal(uncertain.get('discard').disabled,true);
    uncertain.get('pageUnknown').checked = true;
    await uncertain.get('pageUnknown').fire('input');
    assert.equal(uncertain.get('discard').disabled,false);
  }
});

test('controller: ownership change rejection and post-mutation reinspection failure stay distinct', async () => {
  const denied = await controller(before, before, { httpError: 'DELIVERY_RECOVERY_MISMATCH' });
  denied.get('pageUnknown').checked = true;
  await denied.get('pageUnknown').fire('input');
  await denied.get('discard').fire('click');
  assert.match(denied.get('status').textContent, /실행 거절/);
  assert.match(denied.get('status').textContent, /DELIVERY_RECOVERY_MISMATCH/);
  assert.doesNotMatch(denied.get('status').textContent, /정리 완료/);

  const uncertain = await controller(before, { inspectionError: 'Inspection disconnected' });
  uncertain.get('pageUnknown').checked = true;
  await uncertain.get('pageUnknown').fire('input');
  await uncertain.get('discard').fire('click');
  assert.match(uncertain.get('status').textContent, /정리 요청 후 최종 재확인 실패/);
  assert.match(uncertain.get('status').textContent, /Inspection disconnected/);
  assert.doesNotMatch(uncertain.get('status').textContent, /정리 완료/);
  assert.match(uncertain.get('serverState').textContent, /확인 불가/);
  assert.match(uncertain.get('extensionState').textContent, /확인 불가/);
  assert.equal(uncertain.get('details').textContent, '');
  assert.equal(uncertain.get('discard').disabled, true);
});

test('popup: MATCHED routes to controller and MISSING alone exposes orphan action', async () => {
  const ui = dom(); let serverStatus = 'MATCHED', discarded = false, backgroundListener;
  let phase = 'UNRESOLVED', otherActive = false;
  let currentDeliveryId = owner.currentDeliveryId;
  const sendMessage = async message => {
    if (message.type === 'bridge.getState') return { ok: true, state: {
      currentDeliveryId: discarded ? null : currentDeliveryId, tabId: 42,
      connected: true, bindingStatus: 'BOUND', extensionVersion: '0.2.5' } };
    if (message.type === 'bridge.inspectDelivery') return { ok: true, result: {
      owner, phase, server: { status: serverStatus, otherActive, records: [{ active: false, state: 'RECOVERY_DISCARDED' }] },
      page: { reachable: false, busy: null, generating: null }, extensionBusy: false } };
    if (message.type === 'bridge.openController') { assert.deepEqual({ ...message.payload }, { ...owner }); return { ok: true }; }
    if (message.type === 'bridge.discardOrphanDelivery') {
      assert.equal(serverStatus, 'MISSING');
      assert.equal(message.payload.noAutomaticResendConfirmed, ui.get('ownershipConfirmed').checked);
      assert.equal(message.payload.orphanOwnershipCleanupConfirmed, true);
      discarded = true;
      return { ok: true, result: { discarded: true, receiptVerified: true } };
    }
    throw Error('Unexpected message: ' + message.type);
  };
  const script = await fs.readFile(path.join(root, 'extension/popup.js'), 'utf8');
  vm.runInNewContext(script, { document: ui.document, chrome: { runtime: { sendMessage,
    onMessage: { addListener(listener) { backgroundListener = listener; } } } },
    URL, URLSearchParams, Blob, setTimeout }, { filename: 'popup.js' });
  await tick();
  await ui.get('inspectDelivery').fire('click');
  assert.equal(ui.get('orphanDiscardPanel').hidden, true);
  assert.equal(ui.get('openRecovery').hidden, false);
  assert.equal(ui.get('discardOrphan').disabled, true);
  assert.match(ui.get('recoveryActionState').textContent, /컨트롤러에서/);
  assert.match(ui.get('recoveryDetail').textContent, /기록 불일치/);
  await ui.get('openRecovery').fire('click');
  assert.match(ui.get('recoveryDetail').textContent, /컨트롤러에서/);
  serverStatus = 'MISSING';
  phase = 'RESPONSE_OBSERVED';
  await ui.get('inspectDelivery').fire('click');
  assert.equal(ui.get('orphanDiscardPanel').hidden,false);
  assert.equal(ui.get('discardOrphan').disabled,true);
  assert.match(ui.get('recoveryDetail').textContent,/완료 응답이 남아 있음/);
  phase = 'UNRESOLVED'; otherActive = true;
  await ui.get('inspectDelivery').fire('click');
  assert.equal(ui.get('discardOrphan').disabled,true);
  otherActive = false;
  await ui.get('inspectDelivery').fire('click');
  assert.equal(ui.get('orphanDiscardPanel').hidden, false);
  assert.equal(ui.get('openRecovery').hidden, true);
  ui.get('ownershipConfirmed').checked = true;
  ui.get('discardReason').value = 'Operator reviewed';
  await ui.get('discardReason').fire('input');
  assert.equal(ui.get('discardOrphan').disabled, true);
  ui.get('pageUnconfirmed').checked = true;
  await ui.get('pageUnconfirmed').fire('change');
  assert.equal(ui.get('discardOrphan').disabled, false);
  await ui.get('discardOrphan').fire('click');
  assert.equal(ui.get('deliveryRecovery').hidden, true);
  assert.match(ui.get('recoveryOutcome').textContent, /영수증 확인됨/);
  assert.match(ui.get('recoveryOutcome').textContent, /ChatGPT 처리 결과는 미확정/);
  currentDeliveryId = 'replacement';
  backgroundListener({type:'bridge.state',payload:{currentDeliveryId,connected:true,bindingStatus:'BOUND'}});
  assert.equal(ui.get('recoveryOutcome').textContent,'', 'A new owner cannot inherit the previous result');
});

test('extension orphan: only MISSING can clear ownership, and read-back receipt gates success and replay', async () => {
  const file = await fs.readFile(path.join(root, 'extension/runtime/delivery-review.js'), 'utf8');
  const source = file.replace(/^import .*;\s*$/gm, '').replace(/^export /gm, '');
  class ExtensionStateError extends Error { constructor(code, message) { super(message); this.code = code; } }
  const matches = (state, expected) => state.currentDeliveryId === null
    && state.lastDeliveryDiscard?.deliveryId === expected.currentDeliveryId
    && state.lastDeliveryDiscard.sessionId === expected.sessionId
    && state.lastDeliveryDiscard.runId === expected.runId
    && state.lastDeliveryDiscard.conversationUrl === expected.conversationUrl;
  const context = { ExtensionStateError, hasExactDiscardReceipt: matches, crypto,
    readDeliveryPage: async () => null, inspectDeliveryPage: async () => ({}), pageDiagnosticMetadata: () => ({}),
    resolveStoredWebTargetProvider: () => null, validateLocalControllerUrl: x => x };
  vm.runInNewContext(source + '\nthis.createDeliveryReview = createDeliveryReview;', context);
  const stored = { currentDeliveryId: owner.currentDeliveryId, lastBoundSessionId: owner.sessionId,
    lastBoundRunId: owner.runId, conversationUrl: owner.conversationUrl, documentId: 'doc', frameId: 0, tabId: 7,
    completedDelivery:null,deliveryScopes:{} };
  const expected = { ...owner, documentId: 'doc', frameId: 0, tabId: 7,
    unresolvedResultConfirmed: true, noAutomaticResendConfirmed: true,
    orphanOwnershipCleanupConfirmed: true, pageStateUnconfirmedConfirmed: true, reason: 'Operator reviewed' };
  let updates = 0, serverStatus = 'MATCHED', stale = false;
  const store = { async read() { return { ...stored }; }, async updateIf(_match, change) {
    updates++;
    if (!stale) Object.assign(stored, change);
  } };
  const gate = { active: false, reserve() { this.active = true; return 'held'; }, release() { this.active = false; } };
  const bridge = context.createDeliveryReview({ store, turnGate: gate, tabs: {},
    inspectServer: async () => ({ status: serverStatus, records: [] }) });
  await assert.rejects(bridge.discardOrphan(expected), { code: 'SERVER_DELIVERY_NOT_MISSING' });
  assert.equal(updates, 0);
  serverStatus = 'MISSING';
  await assert.rejects(bridge.discardOrphan({ ...expected, pageStateUnconfirmedConfirmed: false }),
    { code: 'PAGE_STATE_CONFIRMATION_REQUIRED' });
  assert.equal(updates, 0);
  stale = true;
  await assert.rejects(bridge.discardOrphan(expected), { code: 'DISCARD_UNCONFIRMED' });
  assert.equal(stored.currentDeliveryId, owner.currentDeliveryId);
  stale = false;
  const success = await bridge.discardOrphan(expected);
  assert.equal(success.receiptVerified, true);
  assert.equal(stored.currentDeliveryId, null);
  const again = await bridge.discardOrphan(expected);
  assert.equal(again.receiptVerified, true);
  assert.equal(updates, 2, 'Replay must not re-discard');
});


test('extension: controller navigation refuses a changed delivery snapshot', async () => {
  const file = await fs.readFile(path.join(root, 'extension/runtime/delivery-review.js'), 'utf8');
  const source = file.replace(/^import .*;\s*$/gm, '').replace(/^export /gm, '');
  class ExtensionStateError extends Error { constructor(code, message) { super(message); this.code = code; } }
  const context = { ExtensionStateError, crypto, URL, validateLocalControllerUrl: value => value,
    resolveStoredWebTargetProvider: () => null, readDeliveryPage: async () => null,
    inspectDeliveryPage: async () => ({}), pageDiagnosticMetadata: () => ({}) };
  vm.runInNewContext(source + '\nthis.createDeliveryReview = createDeliveryReview;', context);
  const stored = { currentDeliveryId: 'replacement', lastBoundSessionId: owner.sessionId,
    lastBoundRunId: owner.runId, conversationUrl: owner.conversationUrl, documentId: 'doc',
    frameId: 0, tabId: 7, controllerUrl: 'ws://127.0.0.1:8787' };
  let opened = 0;
  const bridge = context.createDeliveryReview({store:{read: async () => stored},
    tabs:{create:async () => {opened++; return {id:1};}}, turnGate:{}, inspectServer:async () => ({})});
  await assert.rejects(bridge.openController({...owner,documentId:'doc',frameId:0,tabId:7}), {code:'DELIVERY_RECOVERY_MISMATCH'});
  assert.equal(opened,0);
  await bridge.openController(); // The ordinary controller entry point is not bound to a delivery snapshot.
  assert.equal(opened,1);
});

test('controller: explicit decision drives all confirmation flags; unknown request outcome stays uncertain', async () => {
  const ui = await controller(before, before);
  assert.equal(ui.get('discard').disabled,true);
  ui.get('pageUnknown').checked = true;
  await ui.get('pageUnknown').fire('input');
  assert.equal(ui.get('discard').disabled,false);
  await ui.get('discard').fire('click');
  assert.equal(ui.posted().unresolvedResultConfirmed,true);
  assert.equal(ui.posted().noAutomaticResendConfirmed,true);
  assert.equal(ui.posted().terminalDiscardConfirmed,true);
  assert.equal(ui.posted().pageStateUnconfirmedConfirmed,true);
  assert.match(ui.get('actionState').textContent,/정리 가능/);
});


test('controller: lost mutation response is uncertain, never a confirmed rejection', async () => {
  const ui = await controller(before, before, { networkError: 'connection lost after POST' });
  ui.get('pageUnknown').checked = true;
  await ui.get('pageUnknown').fire('input');
  await ui.get('discard').fire('click');
  assert.match(ui.get('status').textContent, /요청 결과 확인 불가/);
  assert.doesNotMatch(ui.get('status').textContent, /정리 완료|실행 거절/);
});

test('background bridge.openController forwards exact owner snapshot for navigation validation', async () => {
  const source = await fs.readFile(path.join(root, 'extension/background.js'), 'utf8');
  assert.match(source, /deliveryReview\.openController\(message\.payload \?\? null\)/);
  const popup = await fs.readFile(path.join(root, 'extension/popup.js'), 'utf8');
  assert.match(popup, /type: "bridge\.openController", payload: selectedOwner/);
});


test('controller ACK: only verified acknowledgement receipt is completion', async () => {
  const ackBefore = { server: {status:'MATCHED', records:[{kind:'REVIEW',active:true,state:'ACK_PENDING',responseStored:true}],otherActive:false},
    extension: {...before.extension, phase:'ACK_PENDING',exact:true,pageReachable:true,pageIdentityConfirmed:true,pageBusy:false,generating:false} };
  const ackAfter = { server: {status:'MATCHED',records:[{kind:'REVIEW',active:false,state:'ACKNOWLEDGED',responseStored:true}],otherActive:false},
    extension: {...ackBefore.extension,exact:false,ackConfirmed:true,phase:'ACKNOWLEDGED'} };
  const verifiedUi = await controller(ackBefore,ackAfter);
  assert.equal(verifiedUi.get('ack').hidden,false);
  assert.equal(verifiedUi.get('discardPanel').hidden,true);
  assert.match(verifiedUi.get('actionState').textContent,/기록 정리 불가/);
  await verifiedUi.get('ack').fire('click');
  assert.match(verifiedUi.get('status').textContent,/ACK 확인 완료/);
  assert.match(verifiedUi.get('chatgptState').textContent,/응답 저장 근거/);
  const staleUi = await controller(ackBefore,ackBefore);
  await staleUi.get('ack').fire('click');
  assert.match(staleUi.get('status').textContent,/최종 영수증을 확인하지 못했습니다/);
  assert.doesNotMatch(staleUi.get('status').textContent,/ACK 확인 완료/);
});

test('controller ACK is blocked when another delivery owns an active session', async () => {
  const pending = {server:{status:'MATCHED', records:[{kind:'REVIEW', active:true, state:'ACK_PENDING',
    processingState:'ACK_PENDING', responseStored:true}], otherActive:false},
    extension:{...before.extension, exact:true, phase:'ACK_PENDING', pageBusy:false, generating:false}};
  for (const owner of ['server', 'extension']) {
    const blocked = {...pending, [owner]:{...pending[owner], otherActive:true}};
    const ui = await controller(blocked, blocked);
    assert.equal(ui.get('ack').disabled, true);
    await ui.get('ack').fire('click');
    assert.equal(ui.readCount(), 1);
  }
});

test('controller shows PLAIN ACK recovery but leaves verification to the server', async () => {
  const pending = { server: { status:'MATCHED', otherActive:false, records:[{kind:'PLAIN', active:true,
    state:'ACK_PENDING', processingState:'ACK_PENDING', responseStored:true}] },
    extension: {...before.extension, exact:false, ackConfirmed:true, phase:'ACK_PENDING'},
    canAcknowledge:true };
  const settled = { ...pending, server: { ...pending.server,
    records: [{...pending.server.records[0], active:false, state:'ACKNOWLEDGED'}] },
    extension: {...pending.extension, phase:'ACKNOWLEDGED'}, canAcknowledge:false };
  const blocked = await controller({...pending, canAcknowledge:false}, settled);
  assert.equal(blocked.get('ack').hidden, false);
  assert.equal(blocked.get('ack').disabled, true);
  const ready = await controller(pending, settled);
  assert.equal(ready.get('ack').disabled, false);
  assert.equal(ready.get('ack').textContent, '저장된 응답 증거 복구 후 ACK');
  assert.equal(ready.get('discardPanel').hidden, true);
  await ready.get('ack').fire('click');
  assert.match(ready.get('status').textContent, /ACK 확인 완료/);
});

test('controller: stored response without ACK metadata never offers discard', async () => {
  const response = {server:{status:'MATCHED',records:[{kind:'PREPARATION',active:true,
    state:'RESPONSE_RECEIVED',responseStored:true,processingState:null}],otherActive:false},
    extension:{...before.extension,exact:true,pageReachable:true,pageBusy:false,generating:false}};
  const ui = await controller(response,response);
  assert.equal(ui.get('discardPanel').hidden,true);
  assert.equal(ui.get('discard').disabled,true);
  assert.match(ui.get('chatgptState').textContent,/응답 저장 근거/);
});
test('controller separates server closure and ACK state from extension receipts', async () => {
  const active = { server:{status:'MATCHED',otherActive:false,records:[{kind:'REVIEW',active:true,
    state:'UNRESOLVED',processingState:null,responseStored:false}]},
    extension:{...before.extension,exact:true,hasCompletedDelivery:false,pageReachable:true,pageBusy:false,generating:false} };
  const ui = await controller(active,active);
  assert.doesNotMatch(ui.get('chatgptState').textContent,/전송을 닫았습니다/);
  const serverOnly = await controller(before,before);
  assert.doesNotMatch(serverOnly.get('chatgptState').textContent,/전송을 닫았습니다/);
  const both = await controller(verified,verified);
  assert.match(both.get('chatgptState').textContent,/전송을 닫았습니다/);
  const unrelated = {...verified,server:{...verified.server,status:'MISMATCH',records:[{
    ...record, responseStored:true, state:'ACKNOWLEDGED', processingState:'ACKNOWLEDGED',
  }]}};
  const mismatch = await controller(unrelated,unrelated);
  assert.match(mismatch.get('persistenceState').textContent,/저장 여부는 미확정/);
  assert.match(mismatch.get('ackState').textContent,/서버 확인 안 됨/);
  const acknowledgedOnlyByServer = { server:{status:'MATCHED',otherActive:false,records:[{kind:'REVIEW',active:false,
    state:'ACKNOWLEDGED',processingState:'ACKNOWLEDGED',responseStored:true}]},
    extension:{...before.extension,exact:false,ackConfirmed:false,hasCompletedDelivery:false} };
  const ack = await controller(acknowledgedOnlyByServer,acknowledgedOnlyByServer);
  assert.match(ack.get('ackState').textContent,/서버 완료 · 확장 영수증 미확인/);
  const withReceipt = {...acknowledgedOnlyByServer,extension:{...acknowledgedOnlyByServer.extension,ackConfirmed:true}};
  const acknowledged = await controller(withReceipt,withReceipt);
  assert.match(acknowledged.get('ackState').textContent,/서버 완료 · 확장 영수증 확인/);
  const processing = {...active,extension:{...active.extension,pageIdentityConfirmed:true,activeRequestMatches:true}};
  const pending = await controller(processing,processing);
  assert.match(pending.get('arrivalState').textContent,/ChatGPT 제출 여부는 미확정/);
});
test('controller: a completed response belonging to another delivery cannot enable discard', async () => {
  const observed = {server:{status:'MATCHED',records:[{kind:'PREPARATION',active:true,
    state:'UNRESOLVED',responseStored:false,processingState:null}],otherActive:false},
    extension:{...before.extension,exact:true,hasCompletedDelivery:true,phase:'UNRESOLVED',
      pageReachable:true,pageBusy:false,generating:false}};
  const ui = await controller(observed,observed);
  assert.equal(ui.get('discardPanel').hidden,true);
  assert.equal(ui.get('discard').disabled,true);
  assert.match(ui.get('actionState').textContent,/응답 상태 확인/);
  assert.doesNotMatch(ui.get('completionState').textContent,/해당 전송의 완료 응답/);
  assert.match(ui.get('chatgptState').textContent,/다른 전송의 응답/);
});

test('controller: conflicting ACK metadata and another active owner block the button', async () => {
  const conflict = {server:{status:'MATCHED',records:[{kind:'PREPARATION',active:true,
    state:'UNRESOLVED',responseStored:false,processingState:'ACK_PENDING'}],otherActive:false},
    extension:{...before.extension,exact:true,pageReachable:true,pageBusy:false,generating:false}};
  const conflicting = await controller(conflict,conflict);
  assert.equal(conflicting.get('discardPanel').hidden,true);
  assert.match(conflicting.get('chatgptState').textContent,/일치하지 않습니다/);
  const active = {server:{...conflict.server,otherActive:true,
    records:[{...conflict.server.records[0],processingState:null}]},extension:conflict.extension};
  const ui = await controller(active,active);
  assert.equal(ui.get('discardPanel').hidden,true);
  assert.match(ui.get('actionState').textContent,/소유 범위 보존/);
});


test('a server-verified parked Plain response offers ACK without claiming the current binding', async () => {
  const parked = {
    server:{status:'MATCHED', records:[{kind:'PLAIN',active:true,state:'ACK_PENDING',responseStored:true,evidenceVerified:true}]},
    extension:{...before.extension,exact:false,ackConfirmed:false,phase:'ACK_PENDING',otherActive:true},
    canAcknowledge:true,canRestoreParkedResponse:true,
  };
  const ui = await controller(parked,parked);
  assert.equal(ui.get('ack').hidden,false);
  assert.equal(ui.get('ack').disabled,false);
  const blocked = await controller({...parked,canAcknowledge:false,canRestoreParkedResponse:false},parked);
  assert.equal(blocked.get('ack').hidden,true);
});

test('QUERY discard takes one click and requires confirmation of the persisted receipt', async () => {
  const initial = { server:{ ...before.server, records:[{ kind:'QUERY', active:true, state:'UNRESOLVED', responseStored:false }] },
    extension:{ ...before.extension, pageReachable:true, pageIdentityConfirmed:true, pageBusy:false, generating:false } };
  const after = { server:{ ...before.server, records:[{ ...record, kind:'QUERY' }] }, extension:verified.extension };
  const ui = await controller(initial, after);
  assert.equal(ui.get('discard').disabled, false);
  await ui.get('discard').fire('click');
  assert.equal(ui.posted().reason, 'USER_DISCARDED');
  assert.equal(ui.posted().currentDeliveryId, owner.currentDeliveryId);
  assert.match(ui.get('status').textContent, /정리 완료/);
  assert.equal(ui.get('discard').disabled, true);
});
