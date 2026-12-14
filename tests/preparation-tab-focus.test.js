import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './helpers/preparation-service-fixture.js';
import { replyToTabFocus } from '../extension/runtime/tab-diagnostics.js';
test('candidate view validates current preparation and delivery and never touches ownership', async t => {
  const calls=[], url='https://chatgpt.com/';
  let duringFailure;
  const f=fixture(t,{onFailure:({details})=>{
    duringFailure=assert.rejects(f.service.focusCandidateTab({
      preparationId:details.runId, deliveryId:details.deliveryId, tabId:7,
    }),{code:'TAB_CHANGED'});
  }});
  f.web.resume=async () => {
    throw Object.assign(new Error('Ambiguous root'),{code:'AMBIGUOUS',details:{
      rootTabs:[{tabId:7,windowId:1,url},{tabId:8,windowId:2,url}],
    }});
  };
  f.web.focusCandidateTab=async target=>calls.push(target);
  const start=await f.start({conversationUrl:url});
  await f.service.waitForLocalDeliveryIdle(start.preparationId);
  assert.ok(duringFailure);
  await duringFailure;
  const before=f.service.snapshot();
  assert.equal(before.error.code,'WEB_TAB_SELECTION_REQUIRED');
  const target={preparationId:start.preparationId,deliveryId:start.webSession.activeDeliveryId,tabId:7};
  for (const change of [{preparationId:'other'},{deliveryId:'old'},{tabId:9}]) {
    await assert.rejects(f.service.focusCandidateTab({...target,...change}),{code:'TAB_CHANGED'});
  }
  await f.service.focusCandidateTab(target);
  assert.deepEqual(calls,[{tabId:7,url}]);
  assert.deepEqual(f.service.snapshot(),before);
});
test('focus protocol opens the exact tab and window, rejects navigation, and has no storage interface', async () => {
  const calls=[], replies=[]; let url='https://chatgpt.com/', active=false;
  const chrome={tabs:{get:async()=>({id:7,windowId:9,url,active}),update:async(...a)=>{calls.push(a); active=a[1].active;}},windows:{update:async(...a)=>{calls.push(a); return { focused:a[1].focused };}}};
  const message={requestId:'request',payload:{tabId:7,url}};
  await replyToTabFocus(chrome,m=>replies.push(m),message);
  assert.deepEqual(calls,[[7,{active:true}],[9,{focused:true}]]);
  assert.equal(replies[0].type,'web.tab.focused');
  url='https://chatgpt.com/c/moved';
  await replyToTabFocus(chrome,m=>replies.push(m),message);
  assert.equal(replies[1].type,'web.session.error'); assert.equal(calls.length,2);
});

test('authenticated transport focus response preserves the adapter binding', async () => {
  const { EventEmitter } = await import('node:events');
  const { WebExtensionTransport, ChatGptWebSessionAdapter, computeWebChallengeHmac } = await import('../src/runtime/web/index.js');
  const secret='test-only-focus-secret-0123456789abcdef';
  class Socket extends EventEmitter {
    readyState=1; sent=[];
    send(raw) { this.sent.push(JSON.parse(raw)); }
    close() { this.readyState=3; this.emit('close'); }
    receive(message) { this.emit('message',JSON.stringify({protocolVersion:2,...message})); }
  }
  const transport=new WebExtensionTransport({sharedSecret:secret,expectedExtensionIdentity:'test-focus'}), socket=new Socket();
  transport.attach(socket); const challenge=socket.sent[0];
  socket.receive({type:'extension.auth.response',challengeId:challenge.challengeId,extensionIdentity:'test-focus',hmacSha256:computeWebChallengeHmac(challenge.nonce,secret)});
  const adapter=new ChatGptWebSessionAdapter({transport,responseTimeoutMs:500});
  try {
    const before=await adapter.inspect(), response=adapter.focusCandidateTab({tabId:7,url:'https://chatgpt.com/'}), request=socket.sent.at(-1);
    assert.equal(request.type,'web.tab.focus');
    socket.receive({type:'web.tab.focused',requestId:request.requestId,payload:{opened:true,tabId:7}});
    assert.deepEqual(await response,{opened:true,tabId:7}); assert.deepEqual(await adapter.inspect(),before);
    assert.equal(socket.sent.some(m=>['web.prompt','web.session.rebind','web.delivery.discard'].includes(m.type)),false);
  } finally { await adapter.close(); transport.close(); }
});
