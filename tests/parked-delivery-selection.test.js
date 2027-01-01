import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import test from "node:test";
import { selectParkedDelivery } from "../extension/runtime/parked-delivery-selection.js";
import { createExtensionStateStore } from "../extension/runtime/storage.js";
import { createActiveTurnGate } from "../extension/runtime/turn-guard.js";

if (!globalThis.crypto) globalThis.crypto = webcrypto;

class MemoryStorageArea {
  values = {};
  async get(keys) { return Object.fromEntries(keys.filter(key => Object.hasOwn(this.values, key)).map(key => [key, this.values[key]])); }
  async set(value) { Object.assign(this.values, structuredClone(value)); }
}

const owner = Object.freeze({
  sessionId:"web_query_fixture_CRITIC", runId:"query_fixture", deliveryId:"plain_turn_fixture",
  provider:"CLAUDE_WEB", conversationUrl:"https://claude.ai/new", conversationId:null,
  maintenanceSessionId:"web_maintenance_fixture", maintenanceRunId:"maintenance_fixture",
  maintenanceRootUrl:"https://claude.ai/new", extensionIdentity:"extension-fixture",
  slot:{tabId:101,windowId:2,documentId:"document-original",frameId:0},
});

async function fixture(patch = {}) {
  const area = new MemoryStorageArea();
  const store = createExtensionStateStore(area);
  await store.update({
    extensionIdentity:owner.extensionIdentity, lastBoundSessionId:owner.maintenanceSessionId,
    lastBoundRunId:owner.maintenanceRunId, webProvider:owner.provider,
    conversationUrl:owner.maintenanceRootUrl, conversationId:null, tabId:202, windowId:2,
    documentId:"document-maintenance", frameId:0, bindingStatus:"ROOT_READY",
    currentDeliveryId:null, completedDelivery:null,
    deliveryScopes:{[owner.sessionId]:{
      lastBoundRunId:owner.runId, webProvider:owner.provider, conversationUrl:owner.conversationUrl,
      conversationId:owner.conversationId, ...owner.slot, currentDeliveryId:owner.deliveryId,
      completedDelivery:null, lastObservedUserMessageId:"claude-dom:1", lastObservedAssistantMessageId:null,
    }},
    ...patch,
  });
  return store;
}

test("authenticated handoff selects exactly the matching parked scope", async () => {
  const store=await fixture(), sent=[];
  await selectParkedDelivery({store,turnGate:createActiveTurnGate(),message:{type:"controller.delivery.select-scope",
    requestId:"handoff-fixture",payload:owner},send:message=>sent.push(message)});
  const state=await store.read();
  assert.equal(state.currentDeliveryId,owner.deliveryId);
  assert.equal(state.lastBoundSessionId,owner.sessionId);
  assert.equal(state.lastBoundRunId,owner.runId);
  assert.equal(state.bindingStatus,"AMBIGUOUS");
  assert.deepEqual(state.deliveryScopes,{});
  assert.equal(sent[0].type,"extension.delivery.scope-selected");
  assert.equal(sent[0].payload.currentDeliveryId,owner.deliveryId);
  assert.equal(sent[0].payload.bindingStatus,"AMBIGUOUS");
});

for (const [name,patch,requestPatch,code] of [
  ["different maintenance owner",{lastBoundSessionId:"other-maintenance"},{},"DELIVERY_SCOPE_OWNER_UNCONFIRMED"],
  ["different parked document",{}, {slot:{...owner.slot,documentId:"other-document"}},"DELIVERY_SCOPE_OWNER_UNCONFIRMED"],
  ["another active scope",{deliveryScopes:{[owner.sessionId]:{
    lastBoundRunId:owner.runId,webProvider:owner.provider,conversationUrl:owner.conversationUrl,conversationId:null,
    ...owner.slot,currentDeliveryId:owner.deliveryId,completedDelivery:null,
  },other:{lastBoundRunId:"other-run",webProvider:owner.provider,conversationUrl:owner.conversationUrl,
    conversationId:null,tabId:303,windowId:2,documentId:"other-doc",frameId:0,currentDeliveryId:"other-delivery"}}},{},"DELIVERY_SCOPE_OWNER_UNCONFIRMED"],
  ["completed response in maintenance scope",{completedDelivery:{turnId:"other-completed"}},{},"DELIVERY_SCOPE_OWNER_UNCONFIRMED"],
  ["active current delivery",{currentDeliveryId:"other-active"},{},"DELIVERY_SCOPE_OWNER_UNCONFIRMED"],
]) {
  test(`handoff refuses ${name} without moving the parked owner`, async () => {
    const store=await fixture(patch), before=await store.read(), sent=[];
    const request={type:"controller.delivery.select-scope",requestId:"handoff-negative",payload:{...owner,...requestPatch}};
    await selectParkedDelivery({store,turnGate:createActiveTurnGate(),message:request,send:message=>sent.push(message)});
    assert.deepEqual(await store.read(),before);
    assert.equal(sent[0].payload.status,"REJECTED");
    assert.equal(sent[0].payload.code,code);
  });
}

import { pendingReloadDigest } from "../extension/runtime/reload-preservation.js";

test("v2 maintenance restores the exact live query plus four independent owners atomically", async () => {
  const provider="CHATGPT_WEB", root="https://chatgpt.com/";
  const runId="query_"+crypto.randomUUID(), deliveryId="plain_turn_"+crypto.randomUUID();
  const maintenanceRunId=crypto.randomUUID(), maintenanceSessionId="web_maintenance_"+maintenanceRunId;
  const sessionId="web_"+runId+"_CRITIC";
  const deliveryScopes=Object.fromEntries([1,2,3,4].map(i=>["other"+i,{
    ...owner.slot,tabId:300+i,lastBoundRunId:"other"+i,currentDeliveryId:"protected"+i,
    webProvider:provider,conversationUrl:root,documentId:"doc"+i,
  }]));
  const store=await fixture({deliveryScopes,...owner.slot,webProvider:provider,conversationUrl:root,
    lastBoundRunId:runId,lastBoundSessionId:sessionId,currentDeliveryId:deliveryId,bindingStatus:"AMBIGUOUS"});
  const before=await store.read();
  const parked=await store.bindSession({lastBoundRunId:maintenanceRunId,lastBoundSessionId:maintenanceSessionId,
    tabId:202,documentId:"maintenance",bindingStatus:"ROOT_READY"},before);
  const handoff={originalSha256:await pendingReloadDigest(before),parkedSha256:await pendingReloadDigest(parked),protectedCount:4};
  assert.ok(handoff.originalSha256 && handoff.parkedSha256);
  const select=async proof=>{
    let result;
    await selectParkedDelivery({store,turnGate:createActiveTurnGate(),message:{requestId:"handoff",payload:{
      ...owner,sessionId,runId,deliveryId,provider,maintenanceRunId,maintenanceSessionId,
      conversationUrl:root,maintenanceRootUrl:root,handoff:proof}},send:m=>{result=m.payload;}});
    return result;
  };
  for (const bad of [null,{...handoff,protectedCount:3},{...handoff,originalSha256:"changed"},{...handoff,parkedSha256:"changed"}]) {
    assert.equal((await select(bad)).status,"REJECTED");
    assert.deepEqual(await store.read(),parked);
  }
  assert.equal((await select(handoff)).restoredSha256,handoff.originalSha256);
  assert.equal(await pendingReloadDigest(await store.read()),handoff.originalSha256);
  assert.equal((await select(handoff)).status,"REJECTED");
});
