import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { WebSocket } from 'ws';
import { loadConfig } from '../src/config.js';
import { createBridgeServer } from '../src/server.js';
import { computeWebChallengeHmac } from '../src/runtime/web/auth.js';
import { replyToSelectorDiagnostics } from '../extension/runtime/tab-diagnostics.js';
import { plainRunDirectory, savePlainRun } from '../src/plain-run-history.js';
import { collectSelectorDiagnostics } from '../src/orchestration/selector-diagnostics.js';

test('exact review-tab inspection waits for an in-flight dashboard snapshot', async () => {
  const transport = new EventEmitter();
  transport.authenticated = true;
  const sent = [];
  transport.send = request => sent.push(request);
  const dashboard = collectSelectorDiagnostics(transport);
  const review = collectSelectorDiagnostics(transport, {inspectTabId:77});
  assert.equal(sent.length, 1);
  transport.emit('message', {type:'extension.diagnostics.inspected', requestId:sent[0].requestId, payload:{tabs:[]}});
  await dashboard;
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(sent.length, 2);
  assert.equal(sent[1].payload.inspectTabId, 77);
  transport.emit('message', {type:'extension.diagnostics.inspected', requestId:sent[1].requestId, payload:{tabs:[{tabId:77}]}});
  assert.equal((await review).tabs[0].tabId, 77);
});

function deferred() {
  let complete;
  const promise = new Promise(resolve => { complete = resolve; });
  return {promise, resolve:value => complete(value)};
}

test('protected review tab preparation binds one exact document without creating a Run or sending', {timeout:20000}, async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'bridge-review-tab-http-'));
  const secret = 'fixture-extension-secret-0123456789';
  const token = 'fixture-dashboard-token-0123456789';
  const previousMode = process.env.BRIDGE_ISOLATED_PLAIN_WORKER;
  process.env.BRIDGE_ISOLATED_PLAIN_WORKER = '1';
  t.after(() => {
    if (previousMode === undefined) delete process.env.BRIDGE_ISOLATED_PLAIN_WORKER;
    else process.env.BRIDGE_ISOLATED_PLAIN_WORKER = previousMode;
  });
  const config = { ...loadConfig({env:{CONTROLLER_DATA_DIR:root,DASHBOARD_TOKEN:token,
    WEB_EXTENSION_SHARED_SECRET:secret,WEB_EXTENSION_EXPECTED_IDENTITY:'fixture-extension'}}), port:0 };
  const bridge = createBridgeServer({runtimeConfig:config,preservePendingDeliveries:true});
  let socket;
  t.after(async () => { socket?.terminate(); await bridge.close(); fs.rmSync(root,{recursive:true,force:true}); });
  await bridge.listen();
  const base = `http://127.0.0.1:${bridge.server.address().port}`;
  const route = base+'/api/plain-worker-loop/prepare-review-tab';
  const post = headers => fetch(route,{method:'POST',headers:{Origin:config.baseUrl,
    'Content-Type':'application/json',...headers},body:JSON.stringify({role:'CRITIC'})});
  const unauthorized = await post({});
  assert.equal(unauthorized.status,401);
  await unauthorized.text();

  const requests = [];
  const documentId = randomUUID();
  const parked = [{tabId:5,deliveryId:`plain_turn_${randomUUID()}`}];
  const fingerprintReads = [];
  const receiverReads = [];
  const receiverState = { tabId:7, deliveryScopes:Object.fromEntries(Array.from({length:9}, (_, index) =>
    [index,{tabId:20+index,currentDeliveryId:`plain_turn_${randomUUID()}`}])) };
  let composerEmpty = true;
  const fingerprint = { selector:"[contenteditable='true'][role='textbox']", composerState:"VISIBLE_TEXT",
    metrics:Object.fromEntries(['bridgeInnerText','bridgeTextContent','editable','nonEditable','hidden'].map(
      key => [key,{ utf8Bytes:3,utf16Units:3,sha256:'a'.repeat(64),hasNonWhitespace:true,raw:'must be stripped' }])),
    shape:{ emptyBlocks:0,breaks:0,placeholderAttributes:0,pseudoElementsWithContent:0 }, raw:'must be stripped' };
  let binding;
  socket = new WebSocket(base.replace('http:','ws:')+'/ws/extension');
  const authenticated = deferred();
  socket.on('message',raw => {
    const message = JSON.parse(String(raw));
    const send = (type,payload) => socket.send(JSON.stringify({protocolVersion:2,type,requestId:message.requestId,payload}));
    requests.push(message);
    if (message.type === 'controller.auth.challenge') {
      socket.send(JSON.stringify({protocolVersion:2,type:'extension.auth.response',challengeId:message.challengeId,
        extensionIdentity:'fixture-extension',hmacSha256:computeWebChallengeHmac(message.nonce,secret)}));
    }
    if (message.type === 'controller.auth.accepted') authenticated.resolve();
    if (message.type === 'controller.composer.clear-verified') {
      send('extension.composer.cleared',{tabId:message.payload.tabId,documentId:message.payload.documentId,empty:true});
    }
    if (message.type === 'web.delivery.inspect') {
      send('web.delivery.inspected',{currentDeliveryId:null,extensionBusy:false,scopedDeliveries:parked});
    }
    if (message.type === 'web.session.prepare') {
      binding = {sessionId:message.payload.sessionId,runId:message.payload.runId,
        bindingStatus:'ROOT_READY',tabId:7,windowId:2,documentId,frameId:0,title:null,
        conversationUrl:'https://chatgpt.com/',conversationId:null,lastObservedUserMessageId:null,lastObservedAssistantMessageId:null};
      send('web.session.ready',{session:binding});
    }
    if (message.type === 'controller.diagnostics.inspect') {
      if (message.payload?.reviewRoots === true) {
        const existing = Array.from({length:9}, (_, index) => ({
          id:index+100,url:`https://chatgpt.com/c/older-${index}`,
        }));
        void replyToSelectorDiagnostics({
          query:async () => existing,
          sendMessage:async () => assert.fail("existing conversations must not be probed"),
        }, result => send(result.type,result.payload), message.requestId,'0.2.80',
        null,null,null,null,null,true);
        return;
      }
      if (message.payload?.receiverTabId !== undefined) {
        const tabId = message.payload.receiverTabId;
        if (tabId === 40) {
          send('extension.diagnostics.inspected',{tabs:[]});
          return;
        }
        let attached = false;
        void replyToSelectorDiagnostics({
          get:async id => ({id,url:'https://chatgpt.com/',status:'complete'}),
          sendMessage:async (id, command) => {
            receiverReads.push([id,command.type]);
            if (!attached) throw Error('Could not establish connection. Receiving end does not exist.');
            return {ok:true,frameId:0,documentId,pageUrl:'https://chatgpt.com/',composerEmpty:false,attachmentsPresent:true};
          },
        }, result => send(result.type,result.payload), message.requestId,'0.2.80',null,async id => {
          receiverReads.push([id,'reattach']);
          attached = true;
          return {documentId};
        },null,{tabId,readState:async () => receiverState});
        return;
      }
      if (message.payload?.composerTarget) {
        void replyToSelectorDiagnostics({
          get:async id => ({id,url:'https://chatgpt.com/'}),
          sendMessage:async (id, payload, options) => {
            fingerprintReads.push({id,payload,options});
            return payload.payload.expectedDocumentId === documentId
              ? {ok:true,documentId,frameId:0,fingerprint} : {ok:false,code:'WEB_DOCUMENT_CHANGED'};
          },
        }, result => send(result.type,result.payload), message.requestId,'0.2.80',null,null,message.payload.composerTarget);
        return;
      }
      const chromeTab = {id:7,windowId:2,url:'https://chatgpt.com/',status:'complete'};
      void replyToSelectorDiagnostics({
        query:async()=>binding ? [chromeTab] : [],
        get:async()=>chromeTab,
        sendMessage:async()=>({ok:true,ready:true,documentId,frameId:0,url:chromeTab.url,
          pageStatus:'READY',composerPresent:true,composerEmpty,attachmentsPresent:false,
          busy:false,generating:false,pageState:{visibilityState:'visible',hasFocus:true}}),
      }, result=>send(result.type,result.payload),message.requestId,'0.2.122',null,null,null,null,
      message.payload?.inspectTabId ?? null,false,binding ? [{...binding,acknowledged:false}] : []);
    }
    if (message.type === 'web.tab.focus') {
      send('web.tab.focused',{opened:true,tabId:7});
    }
  });
  await authenticated.promise;
  const response = await post({Authorization:'Bearer '+token});
  const result = await response.json();
  assert.equal(response.status,200,JSON.stringify(result));
  assert.equal(result.verified,true);
  assert.equal(result.tab.documentId,documentId);
  const checkRole = role => fetch(base+'/api/plain-worker-loop/tab-preflight',{method:'POST',
    headers:{Origin:config.baseUrl,Authorization:'Bearer '+token,'Content-Type':'application/json'},
    body:JSON.stringify({role,tabId:7,documentId})});
  assert.equal((await checkRole(undefined)).status,400);
  const wrong = await checkRole('JUDGE');
  assert.equal(wrong.status,409);
  assert.deepEqual((await wrong.json()).failedChecks,['ownerRole']);
  assert.ok(!requests.some(message=>message.type==='web.tab.focus'));
  const correct = await checkRole('CRITIC');
  assert.equal(correct.status,200,await correct.text());
  const calls = requests.filter(message => message.type === 'web.session.prepare');
  assert.equal(calls.length,1);
  assert.equal(calls[0].payload.createNewConversation,true);
  assert.equal(calls[0].payload.focus,true);
  assert.ok(!requests.some(message => message.type.startsWith('web.prompt')));
  assert.ok(!fs.readdirSync(root).some(name => name.startsWith('plain-worker-')));
  const fingerprintRoute = base+'/api/selector-diagnostics?tabId=7&documentId=';
  const denied = await fetch(fingerprintRoute+documentId);
  assert.equal(denied.status,401);
  await denied.text();
  assert.equal(fingerprintReads.length,0);
  const headers = {Authorization:'Bearer '+token};
  const telemetry = await fetch(fingerprintRoute+documentId,{headers});
  assert.equal(telemetry.status,200);
  assert.equal(telemetry.headers.get('cache-control'),'no-store');
  const evidence = await telemetry.json();
  assert.equal(evidence.composerFingerprint.documentId,documentId);
  assert.deepEqual(fingerprintReads[0],{id:7,payload:{type:'agent.composerFingerprint',
    payload:{expectedDocumentId:documentId,expectedFrameId:0}},options:{frameId:0}});
  assert.equal(JSON.stringify(evidence).includes('must be stripped'),false);
  const changed=await fetch(fingerprintRoute+randomUUID(),{headers});
  assert.equal(changed.status,409);
  assert.equal((await changed.json()).code,'WEB_DOCUMENT_CHANGED');
  const restore = (tabId, auth = headers) => fetch(base+'/api/selector-diagnostics/restore-review-tab-receiver',
    {method:'POST',headers:{Origin:config.baseUrl,'Content-Type':'application/json',...auth},body:JSON.stringify({tabId})});
  assert.equal((await restore(39,{})).status,401);
  assert.equal((await restore(7).then(r => r.json())).code,'RECEIVER_TARGET_BOUND');
  assert.equal((await restore(28).then(r => r.json())).code,'PLAIN_START_TAB_OWNED');
  assert.equal((await restore(40).then(r => r.json())).code,'TARGETED_RECEIVER_RECOVERY_UNCONFIRMED');
  assert.deepEqual(receiverReads,[]);
  const restored = await restore(39);
  assert.equal(restored.status,200);
  assert.equal(restored.headers.get('cache-control'),'no-store');
  const [recovered] = (await restored.json()).tabs;
  assert.deepEqual([recovered.tabId,recovered.documentId,recovered.composerEmpty,recovered.attachmentsPresent],[39,documentId,false,true]);
  assert.deepEqual(receiverReads,[[39,'agent.ping'],[39,'reattach'],[39,'agent.ping']]);
  assert.ok(!requests.some(message => message.type.startsWith('web.prompt')));
  assert.ok(!fs.readdirSync(root).some(name => name.startsWith('plain-worker-')));
  const runId = `plain_${randomUUID()}`, turnId = `plain_turn_${randomUUID()}`;
  const clear = (auth = headers) => fetch(base+'/api/composer/clear-verified-unsent',
    {method:'POST',headers:{Origin:config.baseUrl,'Content-Type':'application/json',...auth},
      body:JSON.stringify({tabId:7,documentId,runId,turnId})});
  assert.equal((await clear({})).status,401);
  assert.equal((await clear().then(r => r.json())).code,'UNSENT_DRAFT_NOT_VERIFIED');
  assert.ok(!requests.some(message => message.type.startsWith('controller.composer.clear')));
  await savePlainRun(root,{runId,status:'FAILED'});
  const sent = 'Fixture draft\r\ntext';
  const identity = {runId,turnId,role:'CRITIC',sessionId:`web_${runId}_CRITIC`};
  fs.writeFileSync(path.join(plainRunDirectory(root,runId),'transcript.jsonl'),[
    {...identity,receipt:'DISPATCH_PENDING',conversationId:null,conversationUrl:'https://chatgpt.com/',frameId:0,documentId,
      sent,sentBodyUtf8Bytes:Buffer.byteLength(sent),sentBodySha256:createHash('sha256').update(sent).digest('hex')},
    {...identity,receipt:'TURN_FAILED',code:'MESSAGE_SEND_FAILED',diagnostics:{documentId,reason:'COMPOSER_TEXT_MISMATCH',
      dispatchStatus:'NOT_DISPATCHED',sendAttempted:false,browserDispatchStarted:false}},
  ].map(value => JSON.stringify(value)).join('\n')+'\n');
  const cleared = await clear();
  assert.equal(cleared.status,200);
  assert.deepEqual(await cleared.json(),{tabId:7,documentId,empty:true});
  const operation = requests.filter(message => message.type === 'controller.composer.clear-verified');
  assert.equal(operation.length,1);
  assert.equal(operation[0].payload.expectedDraft.sha256,createHash('sha256').update('Fixture draft\ntext').digest('hex'));
  assert.ok(!JSON.stringify(operation).includes('Fixture draft'));

  const sourceDocument = randomUUID(), reply = "Persisted reviewer response";
  const digest = value => createHash('sha256').update(value).digest('hex');
  const reviewed = [ {
    ...identity, receipt:"DISPATCH_PENDING", tabId:8, frameId:0, documentId:sourceDocument,
    sent, sentBodyUtf8Bytes:Buffer.byteLength(sent), sentBodySha256:digest(sent),
  }, {
    ...identity, receipt:"RESPONSE_SAVED", conversationId:"reviewed", received:reply, diffMatch:null,
    browserReceipt:{ status:"PERSISTED", phase:"COMPLETED", deliveryId:turnId, captureId:randomUUID(),
      persistedAt:Date.now(), manifestSha256:"a".repeat(64), response:{ sha256:digest(reply), utf8Bytes:Buffer.byteLength(reply) } },
  }, { ...identity, receipt:"ACK_CONFIRMED", conversationId:"reviewed" } ];
  const transcriptFile = path.join(plainRunDirectory(root,runId),'transcript.jsonl');
  const writeTurns = turns => fs.writeFileSync(transcriptFile,turns.map(value => JSON.stringify(value)).join('\n')+'\n');
  await savePlainRun(root,{runId,status:"FAILED",targetRoot:config.workspace});
  writeTurns(reviewed);
  composerEmpty = false;
  fingerprint.editGuard = null;
  const measurement = value => ({
    sha256:digest(value), utf8Bytes:Buffer.byteLength(value), utf16Units:value.length, hasNonWhitespace:!!value.trim(),
  });
  Object.assign(fingerprint.metrics, {editable:measurement(sent),hidden:measurement(""),nonEditable:measurement("")});
  const copy = verifyOnly => fetch(base+'/api/composer/clear-verified-review-copy', {
    method:'POST',headers:{Origin:config.baseUrl,'Content-Type':'application/json',...headers},
    body:JSON.stringify({tabId:7,documentId,runId,turnId,verifyOnly}),
  }).then(async response => [response.status,await response.json()]);
  const beforeCopy = requests.length;
  const copyLog = path.join(root,"diagnostics","composer-recovery.jsonl");
  assert.deepEqual(await copy(true),[200,{verified:true,tabId:7,documentId}]);
  assert.deepEqual(await copy(true),[200,{verified:true,tabId:7,documentId}]);
  fingerprint.editGuard = "COMPOSER_USER_EDITED";
  assert.deepEqual(await copy(true),[409,{code:"COMPOSER_USER_EDITED"}]);
  assert.ok(!requests.slice(beforeCopy).some(message => message.type === "web.session.rebind"
    || message.type.startsWith("controller.composer.clear")));
  assert.equal(fs.existsSync(copyLog),false);
  fingerprint.editGuard = null;
  const duplicateId = `plain_turn_${randomUUID()}`;
  writeTurns([...reviewed,...reviewed.map(item => ({
    ...item, turnId:duplicateId, ...(item.browserReceipt ? { browserReceipt:{...item.browserReceipt,deliveryId:duplicateId} } : {}),
  }))]);
  assert.deepEqual(await copy(false),[409,{code:"COMPOSER_SOURCE_AMBIGUOUS"}]);
  writeTurns(reviewed);
  await savePlainRun(root,{runId,status:"FAILED",targetRoot:root});
  assert.deepEqual(await copy(false),[409,{code:"COMPOSER_SOURCE_WORKSPACE_MISMATCH"}]);
  const startedAt = "2026-01-02T00:00:00Z";
  await savePlainRun(root,{runId,status:"FAILED",targetRoot:config.workspace,startedAt});
  const previousId = `plain_${randomUUID()}`;
  const previous = {runId:previousId,status:"COMPLETED",targetRoot:config.workspace,startedAt:"2026-01-01T00:00:00Z"};
  await savePlainRun(root,previous);
  fs.writeFileSync(path.join(plainRunDirectory(root,previousId),"transcript.jsonl"),reviewed.map(item =>
    JSON.stringify({...item,runId:previousId,sessionId:`web_${previousId}_CRITIC`,turnId:duplicateId,
      ...(item.browserReceipt ? {browserReceipt:{...item.browserReceipt,deliveryId:duplicateId}} : {})})).join("\n")+"\n");
  assert.deepEqual(await copy(false),[409,{code:"COMPOSER_SOURCE_AMBIGUOUS"}]);
  assert.equal(fs.existsSync(copyLog),false);
  await savePlainRun(root,{...previous,targetRoot:root});
  assert.deepEqual(await copy(false),[200,{tabId:7,documentId,empty:true}]);
  const clearCopy = requests.slice(beforeCopy).filter(message => message.type === "controller.composer.clear-verified");
  assert.equal(clearCopy.length,1);
  assert.deepEqual(clearCopy[0].payload.reviewOwner,{sessionId:binding.sessionId,windowId:2});
  assert.ok(!requests.slice(beforeCopy).some(message => message.type === "web.session.rebind"));
  const audit = fs.readFileSync(copyLog,"utf8");
  const [intent, receipt] = audit.trim().split("\n").map(JSON.parse);
  assert.equal(intent.stage,"VERIFIED");
  assert.equal(receipt.stage,"CLEARED");
  assert.equal(intent.requestId,receipt.requestId);
  assert.equal(receipt.sourceTurnId,turnId);
  assert.equal(receipt.documentId,documentId);
  assert.equal(audit.includes("Fixture draft"),false);
});

for (const order of ['after automatic collection', 'during automatic collection']) {
test(`HTTP diagnostics ${order} requires authentication and returns only the correlated snapshot`, {timeout:10000}, async t => {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'bridge-selector-http-'));
  const secret='fixture-extension-secret-0123456789', token='fixture-dashboard-token-0123456789';
  const config={...loadConfig({env:{CONTROLLER_DATA_DIR:root,DASHBOARD_TOKEN:token,
    WEB_EXTENSION_SHARED_SECRET:secret,WEB_EXTENSION_EXPECTED_IDENTITY:'fixture-extension'}}),port:0};
  const requests = [], firstInspection = deferred(), automaticCompleted = deferred(), httpEntered = deferred();
  const tabProbeStages = new Map();
  let socket, observeHttp = false;
  let reportRepositoryReads = 0;
  const bridge=createBridgeServer({runtimeConfig:config,onDiagnostic:event => {
    if (event.type === 'agent.report.collection.completed' && requests.length) automaticCompleted.resolve();
    if (event.type === 'agent.report.git.started') reportRepositoryReads++;
  }});
  bridge.server.on('request', req => {
    if (observeHttp && req.url === '/api/selector-diagnostics') httpEntered.resolve();
  });
  t.after(async()=>{socket?.terminate();await bridge.close();fs.rmSync(root,{recursive:true,force:true});});
  await bridge.listen();
  const base=`http://127.0.0.1:${bridge.server.address().port}`;
  const unauthorized=await fetch(base+'/api/selector-diagnostics');assert.equal(unauthorized.status,401);await unauthorized.text();
  const absent=await fetch(base+'/api/selector-diagnostics',{headers:{Authorization:'Bearer '+token}});
  assert.equal(absent.status,503);assert.equal((await absent.json()).code,'EXTENSION_NOT_AUTHENTICATED');
  socket=new WebSocket(base.replace('http:','ws:')+'/ws/extension');
  const respond = request => {
    // A valid but unrelated response must not settle either automatic or HTTP collection.
    socket.send(JSON.stringify({protocolVersion:2,type:'extension.diagnostics.inspected',requestId:randomUUID(),
      payload:{tabs:[{tabId:999}]}}));
    const stages = [];
    tabProbeStages.set(request.requestId,stages);
    const tab = {id:request.tabId,url:'https://chatgpt.com/',status:'complete'};
    void replyToSelectorDiagnostics({
      query:async () => { stages.push('TAB_QUERY'); return [tab]; },
      get:async () => tab,
      sendMessage:async (tabId, message, options) => {
        assert.deepEqual([tabId,message.type,options.frameId],[tab.id,'agent.ping',0]);
        stages.push('DOCUMENT_REPLY');
        return {ok:true,frameId:0,documentId:request.documentId,pageUrl:tab.url,
          composerPresent:false,busy:false,generating:false,pageStatus:'UI_CONTRACT_CHANGED',
          responseBody:'PRIVATE_RESPONSE',diagnostics:{editableCandidates:[{visible:1,samples:[{
            role:'textbox',controls:[{controlLabel:'음성 입력',sharedSecret:secret}]}]}]}};
      },
    }, reply => {
      stages.push('EXTENSION_REPLY');
      socket.send(JSON.stringify({protocolVersion:2,...reply}));
    }, request.requestId,'0.2.80');
  };
  const authenticated=new Promise(resolve=>socket.on('message',raw=>{
    const m=JSON.parse(String(raw));
    if(m.type==='controller.auth.challenge')socket.send(JSON.stringify({protocolVersion:2,type:'extension.auth.response',
      challengeId:m.challengeId,extensionIdentity:'fixture-extension',hmacSha256:computeWebChallengeHmac(m.nonce,secret)}));
    if(m.type==='controller.auth.accepted')resolve();
    if(m.type==='controller.diagnostics.inspect'){
      const request = {requestId:m.requestId,tabId:7+requests.length,documentId:randomUUID()};
      requests.push(request);
      if (requests.length === 1) firstInspection.resolve(request);
      if (order === 'after automatic collection' || requests.length > 1) respond(request);
    }
  }));
  await authenticated;
  const automaticRequest = await firstInspection.promise;
  if (order === 'after automatic collection') await automaticCompleted.promise;
  assert.equal(requests.length,1,'automatic diagnostics must stay enabled and perform its own collection');
  const beforeHttp = requests.length;
  observeHttp = true;
  const responsePending=fetch(base+'/api/selector-diagnostics',{headers:{Authorization:'Bearer '+token}});
  if (order === 'during automatic collection') {
    // The route joins the pending read before its matching extension reply is released.
    await httpEntered.promise;
    respond(automaticRequest);
  }
  const response=await responsePending;
  assert.equal(response.status,200);const snapshot=await response.json();
  const additionalReads = order === 'after automatic collection' ? 1 : 0;
  assert.equal(requests.length-beforeHttp,additionalReads,'HTTP must start exactly one read or join the existing read');
  assert.equal(new Set(requests.map(request=>request.requestId)).size,requests.length);
  assert.equal(snapshot.tabs[0].tabId,order === 'after automatic collection' ? 8 : 7);
  assert.equal(snapshot.requestId,requests.at(-1).requestId);
  assert.deepEqual(tabProbeStages.get(snapshot.requestId),['TAB_QUERY','DOCUMENT_REPLY','EXTENSION_REPLY']);
  assert.equal(snapshot.tabs[0].documentId,requests.at(-1).documentId);
  assert.equal(snapshot.tabs[0].transport.status,'RESPONDED');
  assert.doesNotMatch(JSON.stringify(snapshot),/PRIVATE_RESPONSE|fixture-extension-secret/u);
  if (order === 'after automatic collection') {
    const readsBeforeDashboard = reportRepositoryReads;
    const state = await fetch(base+'/api/state',{headers:{Authorization:'Bearer '+token}});
    assert.equal(state.status,200);
    await state.json();
    assert.equal(reportRepositoryReads,readsBeforeDashboard,'dashboard polling must not persist an uninspected diagnostic snapshot');
    const report = JSON.parse(fs.readFileSync(path.join(root,'diagnostics','runtime-latest.json'),'utf8'));
    assert.equal(report.server.tabInspectionRequestId,snapshot.requestId);
    assert.equal(report.server.tabInspectionAt,snapshot.inspectedAt);
    assert.equal(report.server.tabs[0].tabId,snapshot.tabs[0].tabId);
  }
});
}
