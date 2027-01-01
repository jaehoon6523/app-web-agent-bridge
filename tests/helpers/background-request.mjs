import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { randomBytes, randomUUID, createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

// Each worker owns its Chrome events, extension storage, socket and heartbeat timers.
export async function backgroundRequest(input) {
  const worker = new Worker(new URL(import.meta.url), { workerData: input });
  try {
    return await new Promise((resolve,reject) => {
      worker.once('message',resolve);
      worker.once('error',reject);
      worker.once('exit',code=>reject(new Error('Background exited before reply: '+code)));
    });
  } finally { await worker.terminate(); }
}

if (!isMainThread) {
  const {controllerUrl, message, tabs = [], initial = {}, page, next} = workerData;
  let first, promptCountBeforeNext;
  const secret = randomBytes(32).toString('hex');
  const state = {...initial,controllerUrl,sharedSecret:secret};
  const created = [], sent = [], bound = [];
  const event = () => ({listeners:[],addListener(fn){this.listeners.push(fn);}});
  const onMessage = event();
  const manifest = JSON.parse(readFileSync(new URL('../../extension/manifest.json',import.meta.url)));
  const finish = reply => {
    const {conversationId,completedDelivery,currentDeliveryId,deliveryScopes}=state;
    parentPort.postMessage({reply,created,sent,bound,first,promptCountBeforeNext,
      saved:{conversationId,completedDelivery,currentDeliveryId,deliveryScopes}});
  };
  globalThis.chrome = {
    storage:{onChanged:event(),local:{
      async get(keys){
        const requested = typeof keys === "string" ? [keys] : keys ?? Object.keys(state);
        return structuredClone(Object.fromEntries(requested.filter(key=>key in state).map(k=>[k,state[k]])));
      },
      async set(values){
        if (values.lastBoundSessionId) bound.push(values.lastBoundSessionId);
        Object.assign(state,structuredClone(values));
      },
    }},
    windows:{async get(id){return {id,state:"normal"};},async update(id,options){return {id,...options};}},
    tabs:{onRemoved:event(),onUpdated:event(),onCreated:event(),onActivated:event(),
      async update(id,options){return Object.assign(await this.get(id),options);},
      async get(id){const tab=tabs.find(t=>t.id===id); if(!tab)throw Error('No tab with id: '+id+'.'); return tab;},
      async query(filter){return filter.active?[]:tabs;},
      async create(options){created.push(options);return {id:100,url:options.url};},
      async sendMessage(id,payload){sent.push([id,payload.type]);const tab=tabs.find(t=>t.id===id);
        if(payload.type==='agent.ping') return page && tab ? {...page,url:tab.url,
          attachmentsPresent:payload.includeDiagnostics ? page.attachmentsPresent ?? null : null} : {ok:false,ready:false};
        if(payload.type==='agent.clearVerifiedComposerDraft' && page && tab) {
          assert.equal(payload.payload.expectedDocumentId,page.documentId);
          assert.equal(page.attachmentsPresent,false);
          assert.deepEqual(payload.payload.expectedDraft,workerData.message.payload.expectedDraft);
          return {ok:true,empty:true,documentId:page.documentId};
        }
        if(payload.type==='agent.prompt' && page && tab) {
          assert.equal(tab.url,'https://chatgpt.com/');
          tab.url='https://chatgpt.com/c/created';
          page.conversationId='created';
          return {ok:true,text:'reply',confidence:'CONFIRMED_BY_UI_STATE',evidence:{
            documentId:page.documentId,frameId:0,conversationUrl:tab.url,conversationId:page.conversationId,
            userMessageId:'u1',assistantMessageId:'a1'}};
        }
        throw Error('Unexpected delivery to tab');}},
    alarms:{onAlarm:event(),async clear(){return false;},async create(){}},
    runtime:{id:'fixture',getManifest:()=>manifest,onStartup:event(),onMessage,async sendMessage(){}},
  };
  const challengeId=randomUUID(), nonce=randomBytes(32).toString('hex');
  globalThis.WebSocket = class extends EventTarget {
    static OPEN=1;
    readyState=1;
    constructor(url){
      super();
      assert.equal(url,controllerUrl);
      if (message.requestId) this.receive({type:'controller.auth.challenge',challengeId,nonce});
    }
    receive(packet){
      setImmediate(()=>this.dispatchEvent(new MessageEvent('message',{data:JSON.stringify({...packet,protocolVersion:2})})));
    }
    send(raw){
      const m=JSON.parse(raw);
      if(m.type==='extension.auth.response'){
        assert.equal(m.challengeId,challengeId);
        assert.equal(m.hmacSha256,createHmac('sha256',secret).update(nonce).digest('hex'));
        this.receive({type:'controller.auth.accepted',challengeId});
      } else if(m.type==='extension.hello') this.receive(message);
      else if(m.requestId===message.requestId && next && !first && m.type==='web.session.ready'){
        first=m;
        promptCountBeforeNext=sent.filter(([,type])=>type==='agent.prompt').length;
        this.receive(next);
      } else if(m.requestId===message.requestId || (next && m.requestId===next.requestId)) finish(m);
    }
  };
  await import('../../extension/background.js');
  if(!message.requestId) {
    const handled=onMessage.listeners.map(fn=>fn(message,{id:chrome.runtime.id},finish));
    assert.ok(handled.includes(true),'Expected an asynchronous popup reply');
  }
}
