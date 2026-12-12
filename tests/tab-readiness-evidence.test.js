import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectDeliveryPage, readDeliveryPage, pageDiagnosticMetadata } from '../extension/runtime/delivery-page.js';
import { inspectChatGptTabs, replyToSelectorDiagnostics } from '../extension/runtime/tab-diagnostics.js';
import { createDeliveryReview } from '../extension/runtime/delivery-review.js';

const url = 'https://chatgpt.com/';
const owner = { currentDeliveryId:'delivery', lastBoundSessionId:'session', lastBoundRunId:'run',
  conversationUrl:url, tabId:7, documentId:'old-doc', frameId:0, bindingStatus:'AMBIGUOUS' };
const page = { ok:true, ready:true, busy:false, generating:false, composerPresent:true, composerEmpty:true, composerState:'EMPTY',
  composerVisibleTextPresent:false, composerDomTextPresent:false, attachmentsPresent:false,
  documentId:'old-doc', frameId:0, pageUrl:url, url, runtimeVersion:'0.2.5' };

for (const [failureMessage, expected] of [
  ['Could not establish connection. Receiving end does not exist.', 'RECEIVER_MISSING'],
  ['The message port closed before a response was received.', 'PORT_CLOSED'],
  ['Extension context invalidated.', 'CONTEXT_INVALIDATED'],
  ['Cannot access contents of the page.', 'PERMISSION_DENIED'],
  ['Unexpected PRIVATE prompt and response', 'MESSAGE_FAILED'],
]) {
  test('inspection classifies ' + expected + ' without echoing raw errors or changing ownership', async () => {
    const calls = [], before = structuredClone(owner);
    const review = createDeliveryReview({store:{read:async () => owner}, turnGate:{active:false},
      tabs:{get:async () => ({id:7, url, status:'complete'}), sendMessage:async (_id, command) => {
        calls.push(command); throw new Error(command.type === 'agent.ping' ? failureMessage : 'Unexpected command');
      }}, inspectServer:async () => ({status:'UNAVAILABLE', records:[]})});
    const result = await review.inspect();
    assert.equal(result.page.transport.status, expected); assert.equal(result.page.transport.tabStatus, 'FOUND');
    assert.equal(result.page.reachable, false); assert.equal(result.page.documentMatches, null);
    assert.equal(result.phase, 'UNRESOLVED'); assert.equal(result.server.status, 'UNAVAILABLE');
    assert.doesNotMatch(JSON.stringify(result), /PRIVATE/u);
    assert.deepEqual(owner, before); assert.ok(calls.every(item => item.type === 'agent.ping'));
  });
}

test('closed tab is distinguished from an existing tab without a receiver', async () => {
  let sends = 0;
  const result = await inspectDeliveryPage({get:async () => {throw new Error('No tab with id: 7.');},
    sendMessage:async () => {sends++;}}, 7);
  assert.equal(result.transport.status, 'TAB_NOT_FOUND'); assert.equal(result.page, null); assert.equal(sends, 0);
  assert.equal((await inspectDeliveryPage({}, null)).transport.status, 'TAB_ID_UNAVAILABLE');
});

test('explicit recovery reconnects only the bound document, then rereads the composer', async () => {
  const calls = [];
  let attached = false;
  const tabs = {
    get:async id => ({ id, url, status:'complete' }),
    query:async () => { throw Error('Must not enumerate other tabs'); },
    sendMessage:async (id, message) => {
      assert.equal(id,7);
      assert.deepEqual(message,{ type:'agent.ping', includeDiagnostics:true });
      calls.push('ping');
      if (!attached) throw Error('Could not establish connection. Receiving end does not exist.');
      return page;
    },
  };
  let reply;
  await replyToSelectorDiagnostics(tabs, message => { reply = message; }, 'inspection', '0.2.80', owner,
    async (id, timeout, requireComposer, expectedUrl) => {
      assert.deepEqual([id, timeout, requireComposer, expectedUrl],[7,8000,false,url]);
      calls.push('reattach');
      attached = true;
    });
  assert.deepEqual(calls,['ping','reattach','ping']);
  assert.equal(reply.payload.receiverRecovery,true);
  assert.equal(reply.payload.tabs[0].composerState,'EMPTY');
  assert.equal(reply.payload.tabs[0].attachmentsPresent,false);
});

test('selector response marks a truncated list of existing delivery owners', async () => {
  const deliveryScopes = Object.fromEntries(Array.from({length:9}, (_, tabId) =>
    [`session-${tabId}`, {tabId,currentDeliveryId:`delivery-${tabId}`}]));
  let reply;
  await replyToSelectorDiagnostics({query:async () => []}, value => { reply = value; },
    'inspection', '0.2.80', {...owner,deliveryScopes});
  assert.equal(reply.payload.delivery.scopedDeliveries.length,8);
  assert.equal(reply.payload.delivery.scopedDeliveriesTruncated,true);
});

test('lookup failure remains distinct and a responding receiver can still be inspected', async () => {
  const result = await inspectDeliveryPage({get:async () => {throw new Error('PRIVATE lookup error');},
    sendMessage:async () => page}, 7);
  assert.equal(result.transport.tabStatus, 'TAB_LOOKUP_FAILED'); assert.equal(result.transport.status, 'RESPONDED');
  assert.doesNotMatch(JSON.stringify(result), /PRIVATE/u);
});

test('tab lookup timeout is reported separately from a content message timeout', async () => {
  const result = await inspectDeliveryPage({get:() => new Promise(() => {}), sendMessage:async () => page}, 7, {timeoutMs:20});
  assert.equal(result.transport.tabStatus, 'TAB_LOOKUP_TIMEOUT'); assert.equal(result.transport.status, 'RESPONDED');
});

test('message timeout and invalid reply are distinguished and late replies do not replace a snapshot', async () => {
  let resolve;
  const result = await inspectDeliveryPage({sendMessage:() => new Promise(done => {resolve = done;})}, 7, {timeoutMs:20});
  assert.equal(result.transport.status, 'MESSAGE_TIMEOUT');
  resolve(page); await Promise.resolve(); assert.equal(result.page, null);
  const invalid = await inspectDeliveryPage({sendMessage:async () => undefined}, 7);
  assert.equal(invalid.transport.status, 'INVALID_RESPONSE');
  assert.equal(await readDeliveryPage({sendMessage:async () => {throw Error('No receiver');}}, 7), null);
});

test('navigation observed between tab query and inspection does not claim readiness', async () => {
  const [result] = await inspectChatGptTabs({query:async () => [{id:7, url}],
    get:async () => ({id:7, url:url+'c/changed'}), sendMessage:async () => page});
  assert.equal(result.reachable, true); assert.equal(result.ready, false);
  assert.equal(result.composerEmpty, true); assert.equal(result.attachmentsPresent, false);
  assert.equal(result.composerState, 'EMPTY');
  assert.equal(result.observedTabUrl, url+'c/changed');
});

test('diagnostic metadata removes private extra fields at every supported nesting level', () => {
  const privateFields = {prompt:'PRIVATE prompt', response:'PRIVATE response', body:'PRIVATE body', sharedSecret:'PRIVATE secret'};
  const sample = {tagName:'TEXTAREA', width:300, height:80, ...privateFields};
  const selector = {selector:'#prompt-textarea', matched:1, visible:0, samples:[sample], ...privateFields};
  const result = pageDiagnosticMetadata({pageState:{readyState:'complete', ...privateFields},
    diagnostics:{selectorVersion:'version', composerSelectors:[selector], editableCandidates:[selector], ...privateFields},
    inspectionError:{code:'UI_CONTRACT_CHANGED', message:'Inspection failed', stack:'PRIVATE stack', ...privateFields},
    composerEmpty:true, composerState:'EMPTY', composerVisibleTextPresent:false, composerDomTextPresent:false,
    attachmentsPresent:false, ...privateFields});
  assert.equal(result.diagnostics.composerSelectors[0].samples[0].width, 300);
  assert.equal(result.composerEmpty, true); assert.equal(result.attachmentsPresent, false);
  assert.equal(result.composerState, 'EMPTY');
  assert.doesNotMatch(JSON.stringify(result), /PRIVATE/u);
});

test('inspection reports observed and stored document identities without clearing a mismatched owner', async () => {
  const before = structuredClone(owner);
  const review = createDeliveryReview({store:{read:async () => owner}, turnGate:{active:false},
    tabs:{sendMessage:async () => ({...page, documentId:'new-doc', activeRequestId:'delivery'})},
    inspectServer:async () => ({status:'MATCHED', records:[{processingState:'RESERVED', responseStored:false}]})});
  const result = await review.inspect();
  assert.equal(result.page.expectedDocumentId, 'old-doc'); assert.equal(result.page.documentId, 'new-doc');
  assert.equal(result.page.documentMatches, false); assert.equal(result.phase, 'UNRESOLVED');
  assert.deepEqual(owner, before);
});
