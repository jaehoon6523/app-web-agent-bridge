import assert from "node:assert/strict";
import test from "node:test";
import { clearFreshPlainRootComposer } from "../extension/runtime/preparation-tab-ownership.js";
import { preparePlainReviewTab } from "../src/server.js";

test("review preparation clears only its new root before same-document preflight", async () => {
  const newId = 991;
  const existingId = 990;
  const documentId = "6a07e70c-52d9-4927-8619-c2dfec2286f7";
  const root = "https://chatgpt.com/";
  const sha256 = "a".repeat(64);
  const tabs = new Map([[existingId,{id:existingId,url:root,windowId:2,empty:false}]]);
  const edits = [];
  const owners = {currentDeliveryId:null,extensionBusy:false,scopedDeliveries:[{deliveryId:"protected",tabId:989}]};
  let state;
  let freshOwner;
  let resumes = 0;
  const pageFor = tab => ({ok:true,frameId:0,windowId:tab.windowId,documentId,pageUrl:root,url:root,busy:false,generating:false,
    composerEmpty:tab.empty,attachmentsPresent:false,composerPresent:true,pageStatus:"READY",
    pageState:{visibilityState:"visible",hasFocus:true},transport:{status:"RESPONDED"},tabId:tab.id});
  const chrome = {
    storage:{local:{get:async key=>({[key]:freshOwner})}},
    tabs:{
      get:async id=>tabs.get(id),
      async sendMessage(id, message) {
        assert.equal(id,newId);
        const tab = tabs.get(id);
        if (message.type==="agent.ping") {
          const page = pageFor(tab);
          return message.includeDiagnostics === true ? page : { ...page, composerEmpty:null, attachmentsPresent:null };
        }
        if (message.type==="agent.composerFingerprint") {
          return {ok:true,frameId:0,documentId,fingerprint:{metrics:{editable:{utf8Bytes:76,sha256}}}};
        }
        assert.equal(message.type,"agent.clearVerifiedComposerDraft");
        assert.equal(message.payload.expectedDocumentId,documentId);
        assert.deepEqual(message.payload.expectedDraft,{utf8Bytes:76,sha256});
        edits.push(id);
        tab.empty = true;
        return {ok:true,empty:true,documentId};
      },
    },
  };
  const store = {read:async ()=>state};
  const tab = await preparePlainReviewTab({
    role:"JUDGE",
    freshOnly:true,
    collect:async target=>({tabs:[pageFor(tabs.get(target?.tabId ?? existingId))],delivery:owners,
      preparationTabs:freshOwner ? [{...freshOwner,tabId:newId,acknowledged:false}] : []}),
    web:{
      inspectDelivery:async ()=>owners,
      async resume({binding,createNewConversation,clearFreshComposer,onFreshComposer}) {
        assert.ok(createNewConversation && clearFreshComposer);
        resumes++;
        tabs.set(newId,{id:newId,url:root,windowId:2,empty:false});
        freshOwner = {sessionId:binding.sessionId,windowId:2,documentId};
        state = {...owners,tabId:newId,documentId,conversationUrl:root,deliveryScopes:owners.scopedDeliveries,
          lastBoundSessionId:binding.sessionId,lastBoundRunId:binding.runId};
        const expected = {tabId:newId,windowId:2,documentId,sessionId:binding.sessionId,runId:binding.runId};
        onFreshComposer(await clearFreshPlainRootComposer(chrome,store,expected));
        return {...expected,conversationUrl:root,bindingStatus:"ROOT_READY"};
      },
    },
  });
  assert.equal(tab.tabId,newId);
  assert.equal(tab.documentId,documentId);
  assert.equal(tab.composerEmpty,true);
  assert.equal(tab.freshComposer,"CLEARED");
  assert.equal(resumes,1);
  assert.deepEqual(edits,[newId]);
  assert.deepEqual(owners.scopedDeliveries,[{deliveryId:"protected",tabId:989}]);

  const target = {tabId:newId,windowId:2,documentId,sessionId:state.lastBoundSessionId,runId:state.lastBoundRunId};
  tabs.get(newId).url = root + "?source=test";
  assert.equal(await clearFreshPlainRootComposer(chrome,store,target),"ALREADY_EMPTY");
  tabs.get(newId).url = root;
  assert.equal(tabs.get(existingId).empty,false);
  tabs.get(newId).empty = false;
  freshOwner = null;
  await assert.rejects(clearFreshPlainRootComposer(chrome,store,target),{code:"COMPOSER_FRESH_OWNER_UNCONFIRMED"});
  assert.deepEqual(edits,[newId]);
});

test("fresh-only review preparation never opens a second tab on a retryable failure", async () => {
  let opens = 0;
  await assert.rejects(preparePlainReviewTab({role:"JUDGE",freshOnly:true,
    collect:async ()=>assert.fail("Review preparation reused another tab."),
    web:{
      inspectDelivery:async ()=>({currentDeliveryId:null,extensionBusy:false,scopedDeliveries:[]}),
      resume:async ()=>{
        opens++;
        throw Object.assign(new Error("Composer missing"),{code:"UI_CONTRACT_CHANGED"});
      },
    },
  }),{code:"UI_CONTRACT_CHANGED"});
  assert.equal(opens,1);
});
