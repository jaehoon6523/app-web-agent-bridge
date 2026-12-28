import {diagnosticError,errorPayload} from '../extension/runtime/document-binding.js';
import {WebSessionAdapter, WebExtensionTransport} from "../src/runtime/web/session-adapter.js";
import {handlePrepare} from "../extension/runtime/session-preparation.js";
import assert from "node:assert/strict";
import test from "node:test";
import {randomUUID,createHash} from "node:crypto";
import {mkdtemp,writeFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {createPlainSequentialQuery} from "../src/orchestration/plain-sequential-query.js";
import {createBoundSessionActions} from "../extension/bound-session.js";
import {createExtensionStateStore} from "../extension/runtime/storage.js";
import {bindOwnedPlainRoot} from '../extension/runtime/preparation-tab-ownership.js';
import {createStoredTarget} from "../extension/runtime/current-target.js";
import {conversationTabCandidates,createConversationBootstrapTab} from "../extension/runtime/conversation-bootstrap.js";

const provider="CHATGPT_WEB", url="https://chatgpt.com/";
const conversationId=randomUUID(),conversationUrl=url+"c/"+conversationId;
const sha=text=>createHash("sha256").update(text).digest("hex");

async function scenario(t,mode) {
  const root=await mkdtemp(path.join(tmpdir(),"judge-window-"));
  t.after(()=>rm(root,{recursive:true,force:true}));
  let actions,ack,attempts=0;
  const calls=[],owned={};
  const protectedOwners=Array.from({length:4},(_,i)=>({deliveryId:randomUUID(),tabId:70+i}));
  class Transport extends WebExtensionTransport {
    get authenticated(){return true;}
    send(message){
      const send=reply=>queueMicrotask(()=>this.emit("message",{protocolVersion:2,...reply}));
      if(message.type==="web.delivery.inspect")return send({type:"web.delivery.inspected",requestId:message.requestId,
        payload:{currentDeliveryId:null,extensionBusy:false,scopedDeliveriesTruncated:false,
          scopedDeliveries:protectedOwners,lastAcknowledgedDelivery:ack}});
      assert.equal(message.type,"web.session.prepare");
      attempts++;
      void handlePrepare(message,false,{...actions,store,send,connection:{},turnGate:{reserve:()=>1,release(){}},
        bridgeLog(){},broadcastPopupState(){},diagnosticError,errorPayload});
    }
  }
  const transport=new Transport({sharedSecret:"test-review-01234567890123456789",expectedExtensionIdentity:"fixture"});
  const web=new WebSessionAdapter({provider,transport});
  t.after(()=>web.close());
  const service=()=>createPlainSequentialQuery({root,web});
  const {run}=await service().create({requestId:randomUUID(),question:"test",evidence:"fixture"});
  const {runId}=run,sessionId="web_"+runId+"_CRITIC",turnId="plain_turn_"+randomUUID();
  const binding={runId,sessionId,conversationId,conversationUrl,windowId:8,tabId:27,frameId:0,
    bindingStatus:"BOUND",documentId:randomUUID()};
  run.roles.CRITIC={runId,sessionId,turnId,state:"ACK_CONFIRMED",binding,response:"reply",
    browserReceipt:{status:"PERSISTED",deliveryId:turnId,response:{sha256:sha(mode==="bad receipt"?"wrong":"reply"),utf8Bytes:5}},
    tabCleanup:{status:mode==="closed"?"CLOSED":"SKIPPED",tabId:binding.tabId,documentId:binding.documentId}};
  run.preferredWindowId=3;
  await writeFile(path.join(root,"plain-query-"+runId,"run.json"),JSON.stringify(run));
  ack={runId,sessionId,conversationId,conversationUrl,deliveryId:mode==="bad ack"?randomUUID():turnId};
  let state={lastAcknowledgedDelivery:ack,webProvider:provider};
  const store=createExtensionStateStore({get:async()=>structuredClone(state),set:async v=>{state=structuredClone(v);}});
  const tabs=[{id:27,windowId:8,url:conversationUrl}];
  if(mode==="restored")tabs[0].id=28;
  if(mode==="repurposed"){
    tabs[0].url="about:blank";
    tabs.push({id:28,windowId:8,url:conversationUrl});
  }
  if(mode==="duplicate")tabs.push({...tabs[0],id:29,url:conversationUrl+"#other"});
  if(mode==="navigating")tabs[0].pendingUrl=url;
  if(["closed","missing"].includes(mode))tabs.pop();
  const windows=mode==="original"?[3,8]:[8];
  const chrome={storage:{local:{get:async k=>({[k]:owned[k]}),set:async v=>Object.assign(owned,v)}},
    tabs:{query:async()=>tabs,create:async opts=>{
      calls.push(opts);const tab={id:31,windowId:opts.windowId,url:opts.url};tabs.push(tab);return tab;
    }},
    windows:{getAll:async()=>windows.map(id=>({id,type:"normal",incognito:mode==="incognito",tabs:tabs.filter(t=>t.windowId===id)})),
      update:async()=>{}}};
  const documentId=randomUUID();
  const page={documentId,frameId:0,ok:true,ready:true,busy:false,generating:false,url,conversationId:null,
    composerEmpty:mode!=="draft",attachmentCount:0};
  actions=createBoundSessionActions({chrome,store,bindOwnedPlainRoot,createConversationBootstrapTab,conversationTabCandidates,
    createStoredTarget,waitForContentScript:async()=>page,inspectBoundDocument:async()=>({documentId,frameId:0}),
    bridgeLog:()=>{},ExtensionOperationError:class extends Error{
      constructor(code,message,details){super(message);this.code=code;this.details=details;}
    }});
  let first;
  if(mode==="restart"){
    const deliveryId=state.lastAcknowledgedDelivery.deliveryId;
    state.lastAcknowledgedDelivery.deliveryId=randomUUID();
    first=await service().resume(runId);
    assert.equal(first.error,"BROWSER_SCOPE_UNCONFIRMED");
    assert.equal(first.roles.JUDGE.state,"PREPARING");
    assert.equal(calls.length,0);
    state.lastAcknowledgedDelivery.deliveryId=deliveryId;
  }
  const result=await service().resume(runId);
  const saved=await service().get(runId);
  assert.equal(attempts,first?2:1);
  if(first)assert.equal(saved.roles.JUDGE.turnId,first.roles.JUDGE.turnId);
  assert.equal(saved.roles.CRITIC.state,"ACK_CONFIRMED");
  assert.equal(saved.turns.filter(e=>e.event==="ROLE_PREPARING").length,1);
  assert.equal(saved.turns.some(e=>e.event==="TURN_CALL_STARTED"),false);
  if(["duplicate","repurposed","navigating","missing","incognito","bad ack","bad receipt"].includes(mode)){
    assert.equal(result.error,"BROWSER_SCOPE_UNCONFIRMED");
    assert.equal(calls.length,0);assert.equal(saved.preferredWindowId,3);return;
  }
  const expected=mode==="original"?3:8;
  assert.deepEqual(calls,[{url,active:true,windowId:expected}]);
  assert.equal(saved.preferredWindowId,expected,result.error);
  if(mode==="draft"){
    assert.equal(result.error,"ROOT_INPUT_NOT_EMPTY");
    assert.equal(saved.roles.JUDGE.pendingDraft.windowId,8);
    return;
  }
  // Stop at the preflight boundary. There is no live submitter in this fixture.
  assert.equal(result.error,"QUERY_PREFLIGHT_UNAVAILABLE");
  assert.equal(saved.roles.JUDGE.binding.windowId,expected);
  assert.equal(saved.roles.JUDGE.binding.tabId,31);
}
for(const mode of ["restart","original","fresh","restored","repurposed","closed","missing","navigating","duplicate","bad ack","bad receipt","incognito","draft"])
  test("Judge window selection: "+mode,t=>scenario(t,mode));
