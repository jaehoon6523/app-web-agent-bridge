import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import test from "node:test";
import { bindOwnedPlainRoot, closeConfirmedUnownedPreparationTab, closeFinishedPreparationTab, handoffOwnedPreparationTab,
  cleanupEligiblePreparationTabs, inspectOwnedPreparationTabs, listOwnedPreparationTabs, recordOwnedTabAcknowledgement,
  rememberPreparationTab } from "../extension/runtime/preparation-tab-ownership.js";
import { verifyPlainStartTab } from "../src/plain-review-preflight.js";

function fixture() {
  const expected = { tabId:8, windowId:1, sessionId:"web_prep_test", runId:"prep_test", deliveryId:"delivery_1",
    conversationUrl:"https://chatgpt.com/c/test", conversationId:"test", documentId:"doc-test" };
  const state = { ...expected, lastBoundSessionId:expected.sessionId, lastBoundRunId:expected.runId,
    currentDeliveryId:null, bindingStatus:"BOUND", lastAcknowledgedDelivery:expected, deliveryScopes:{} };
  const page = { ...expected, url:expected.conversationUrl, frameId:0, ok:true, busy:false, generating:false,
    composerEmpty:true, attachmentsPresent:false };
  const tab = { id:expected.tabId, windowId:expected.windowId, url:expected.conversationUrl };
  const records = {}, removed = [];
  const chrome = { storage:{ local:{
    get:async (key) => key === null ? { ...records } : ({ [key]:records[key] }),
    set:async (patch) => { Object.assign(records, patch); },
    remove:async (key) => { delete records[key]; },
  } }, tabs:{ query:async () => [], get:async () => tab, sendMessage:async (_tabId, request) => {
    if (request.includeDiagnostics) return page;
    const { composerEmpty, attachmentsPresent, ...basic } = page;
    return basic;
  },
    remove:async (id) => { removed.push(id); } } };
  return { chrome, expected, state, page, tab, removed, records, async remember() {
    await rememberPreparationTab(chrome, tab, expected.sessionId);
    await recordOwnedTabAcknowledgement(chrome, state);
  },
    close:() => closeFinishedPreparationTab(chrome, { read:async () => state }, expected) };
}

test("an acknowledged Bridge-owned preparation tab closes once", async () => {
  const f = fixture();
  await f.remember();
  assert.deepEqual(await f.close(), { status:"CLOSED", tabId:8 });
  assert.equal((await f.close()).reason, "TAB_NOT_BRIDGE_OWNED");
  assert.deepEqual(f.removed, [8]);
});

test("production and legacy ACK proofs close only the matching owned tab", async () => {
  for (const legacy of [false, true]) {
    const f = fixture();
    const { deliveryId, sessionId, runId, conversationUrl } = f.expected;
    f.state.lastAcknowledgedDelivery = { deliveryId, sessionId, runId, conversationUrl, at:new Date().toISOString() };
    await f.remember();
    const [record] = await listOwnedPreparationTabs(f.chrome);
    assert.equal(record.ack.tabId, f.expected.tabId);
    assert.equal(record.ack.windowId, f.expected.windowId);
    const stored = f.records[`bridge-preparation-tab:${f.expected.tabId}`];
    stored.ack.tabId = f.expected.tabId + 1;
    assert.equal((await f.close()).reason, "ACK_OR_BINDING_UNCONFIRMED");
    stored.ack.tabId = f.expected.tabId;
    if (legacy) {
      delete stored.ack.tabId;
      delete stored.ack.windowId;
    }
    assert.deepEqual(await f.close(), { status:"CLOSED", tabId:f.expected.tabId });
    assert.deepEqual(f.removed, [f.expected.tabId]);
  }
});

test("structured completed tabs use the same composer and attachment protection as plain tabs", async () => {
  for (const mutate of [f=>{f.page.composerEmpty=false;},f=>{f.page.attachmentsPresent=true;},
    f=>{delete f.page.composerEmpty;},f=>{delete f.page.attachmentsPresent;}]) {
    const f=fixture(); await f.remember(); mutate(f);
    assert.deepEqual(await f.close(),{status:"SKIPPED",reason:"COMPOSER_NOT_EMPTY_OR_UNCONFIRMED"});
    assert.deepEqual(f.removed,[]);
  }
});

for (const [name, change, reason] of [
  ["user-opened tab", null, "TAB_NOT_BRIDGE_OWNED"],
  ["active delivery", f => { f.state.currentDeliveryId = "different"; }, "ACK_OR_BINDING_UNCONFIRMED"],
  ["parked delivery", f => { f.state.deliveryScopes.other = { tabId:8 }; }, "ACK_OR_BINDING_UNCONFIRMED"],
  ["different ACK", f => { f.expected.deliveryId = "different"; }, "ACK_OR_BINDING_UNCONFIRMED"],
  ["changed document", f => { f.page.documentId = "different"; }, "DOCUMENT_OR_ACTIVITY_UNCONFIRMED"],
  ["generating page", f => { f.page.generating = true; }, "DOCUMENT_OR_ACTIVITY_UNCONFIRMED"],
  ["pinned tab", f => { f.tab.pinned = true; }, "TAB_CHANGED"],
]) {
  test(`tab cleanup preserves a ${name}`, async () => {
    const f = fixture();
    if (change) { await f.remember(); change(f); }
    assert.deepEqual(await f.close(), { status:"SKIPPED", reason });
    assert.deepEqual(f.removed, []);
  });
}

for (const [name, change, status] of [
  ["finished", () => {}, "CLOSED"],
  ["with a draft", f => { f.page.composerEmpty = false; }, "SKIPPED"],
  ["with an attachment", f => { f.page.attachmentsPresent = true; }, "SKIPPED"],
  ["with unconfirmed draft state", f => { delete f.page.composerEmpty; }, "SKIPPED"],
]) {
  test(`a Bridge-created Plain tab ${name} is ${status.toLowerCase()}`, async () => {
    const f = fixture();
    const staging = "web_plain_11111111-1111-4111-8111-111111111111_CRITIC";
    f.expected.runId = "plain_22222222-2222-4222-8222-222222222222";
    f.expected.sessionId = `web_${f.expected.runId}_CRITIC`;
    Object.assign(f.state, { lastBoundRunId:f.expected.runId, lastBoundSessionId:f.expected.sessionId,
      lastAcknowledgedDelivery:{ ...f.expected } });
    Object.assign(f.page, { composerEmpty:true, attachmentsPresent:false });
    await rememberPreparationTab(f.chrome, f.tab, staging);
    await bindOwnedPlainRoot(f.chrome, f.tab, staging, f.expected.documentId);
    await bindOwnedPlainRoot(f.chrome, f.tab, f.expected.sessionId, "different-document", f.state);
    assert.equal(await recordOwnedTabAcknowledgement(f.chrome, f.state), false);
    assert.equal(await bindOwnedPlainRoot(f.chrome, f.tab, f.expected.sessionId, f.expected.documentId, f.state), true);
    assert.equal(await recordOwnedTabAcknowledgement(f.chrome, f.state), true);
    change(f);
    assert.equal((await f.close()).status, status);
    assert.deepEqual(f.removed, status === "CLOSED" ? [8] : []);
  });
}

test("Judge takes ownership from a proven preparation and keeps its own ACK after Critic binds", async () => {
  const f = fixture(), source = f.expected.sessionId;
  await f.remember();
  Object.assign(f.expected, { sessionId:"web_code_test", runId:"code_test", deliveryId:"review-judge" });
  await handoffOwnedPreparationTab(f.chrome, f.tab, f.expected, f.expected.documentId, source);
  Object.assign(f.state, { lastBoundSessionId:f.expected.sessionId, lastBoundRunId:f.expected.runId,
    lastAcknowledgedDelivery:{ ...f.expected } });
  assert.equal(await recordOwnedTabAcknowledgement(f.chrome, f.state), true);
  Object.assign(f.state, { lastBoundSessionId:"web_code_test_critic", tabId:9, conversationUrl:"https://chatgpt.com/c/critic",
    lastAcknowledgedDelivery:{ deliveryId:"review-critic" } });
  assert.deepEqual(await f.close(), { status:"CLOSED", tabId:8 });
});

test("preparation ownership transfer rejects another role, mismatched Run proof, and pending source delivery", async () => {
  const f=fixture(), source="web_plain_11111111-1111-4111-8111-111111111111_CRITIC";
  await rememberPreparationTab(f.chrome,f.tab,source);
  assert.equal(await bindOwnedPlainRoot(f.chrome,f.tab,source,f.expected.documentId),true);
  const targetRun="plain_22222222-2222-4222-8222-222222222222";
  const targetSession=`web_${targetRun}_CRITIC`;
  const targetState={...f.state,lastBoundRunId:targetRun,lastBoundSessionId:targetSession,tabId:f.tab.id,
    windowId:f.tab.windowId,documentId:f.expected.documentId,bindingStatus:"ROOT_READY",currentDeliveryId:null,
    deliveryScopes:{}};
  const otherRole=`web_${targetRun}_JUDGE`;
  assert.equal(await bindOwnedPlainRoot(f.chrome,f.tab,otherRole,f.expected.documentId,
    {...targetState,lastBoundSessionId:otherRole}),false);
  assert.equal(await bindOwnedPlainRoot(f.chrome,f.tab,targetSession,f.expected.documentId,
    {...targetState,lastBoundRunId:"plain_33333333-3333-4333-8333-333333333333"}),false);
  assert.equal(await bindOwnedPlainRoot(f.chrome,f.tab,targetSession,f.expected.documentId,
    {...targetState,deliveryScopes:{[source]:{currentDeliveryId:"pending",tabId:f.tab.id,lastBoundSessionId:source}}}),false);
  assert.equal(f.records[`bridge-preparation-tab:${f.tab.id}`].sessionId,source);
});

test("preparation ownership persistence failures return a safe diagnostic code", async () => {
  const f = fixture();
  const sessionId = "web_plain_22222222-2222-4222-8222-222222222222_JUDGE";
  const runId = "plain_22222222-2222-4222-8222-222222222222";
  await rememberPreparationTab(f.chrome, f.tab, sessionId);
  const binding = { ...f.state, lastBoundSessionId:sessionId, lastBoundRunId:runId, tabId:f.tab.id,
    windowId:f.tab.windowId, documentId:f.expected.documentId, conversationUrl:"https://chatgpt.com/",
    bindingStatus:"ROOT_READY", currentDeliveryId:null, lastAcknowledgedDelivery:null };
  f.chrome.storage.local.set = async () => { throw new Error("browser storage detail must not escape"); };
  await assert.rejects(bindOwnedPlainRoot(f.chrome, f.tab, sessionId, f.expected.documentId, binding), error => {
    assert.equal(error.code, "PREPARATION_TAB_OWNERSHIP_WRITE_FAILED");
    assert.equal(error.details.tabId, f.tab.id);
    assert.equal(error.details.sessionId, sessionId);
    assert.equal(JSON.stringify(error).includes("browser storage detail"), false);
    return true;
  });
});

test("preflight can pass while ownership bind rejects unsafe or incomplete Bridge ownership", async () => {
  const runId = "plain_11111111-1111-4111-8111-111111111111";
  const sourceSession = "web_plain_22222222-2222-4222-8222-222222222222_CRITIC";
  const targetSession = `web_${runId}_CRITIC`;
  const target = { id:8, windowId:1 };
  const documentId = "11111111-1111-4111-8111-111111111111";
  const binding = { lastBoundSessionId:targetSession, lastBoundRunId:runId, tabId:8, windowId:1,
    documentId, bindingStatus:"ROOT_READY", currentDeliveryId:null, deliveryScopes:{} };
  const make = ({record=true, readFails=false, ownerWindow=1, ownerDocument=documentId, ack=null,
    ownerSession=sourceSession, state=binding}={}) => {
    const values = record ? {"bridge-preparation-tab:8":{sessionId:ownerSession,windowId:ownerWindow,
      documentId:ownerDocument,ack}} : {};
    return {values, chrome:{storage:{local:{
      get:async key=>{if(readFails) throw new Error("private storage failure");return {[key]:values[key]};},
      set:async patch=>Object.assign(values,patch),
    }}}, state};
  };
  const preflight = () => verifyPlainStartTab({tabs:[{tabId:8,documentId,url:"https://chatgpt.com/",pageStatus:"READY",
    composerPresent:true,composerEmpty:true,attachmentsPresent:false,busy:false,generating:false,frameId:0,
    transport:{status:"RESPONDED"}}],delivery:{extensionBusy:false,currentDeliveryId:null,scopedDeliveries:[],
      scopedDeliveriesTruncated:false}}, {tabId:8,documentId,conversationUrl:"https://chatgpt.com/"});
  const cases = [
    ["missing ownership record", {record:false}, "OWNERSHIP_RECORD_MISSING"],
    ["ownership store read failure", {readFails:true}, "OWNERSHIP_STORE_READ_FAILED"],
    ["window ID mismatch", {ownerWindow:2}, "WINDOW_ID_MISMATCH"],
    ["document ID mismatch", {ownerDocument:"22222222-2222-4222-8222-222222222222"}, "DOCUMENT_ID_MISMATCH"],
    ["existing ACK", {ack:{deliveryId:"plain_turn_existing"}}, "OWNER_ACKNOWLEDGED"],
    ["role mismatch", {ownerSession:"web_plain_22222222-2222-4222-8222-222222222222_JUDGE"}, "ROLE_MISMATCH"],
    ["existing Delivery conflict", {state:{...binding,deliveryScopes:{[sourceSession]:{currentDeliveryId:"plain_turn_pending",tabId:8,lastBoundSessionId:sourceSession}}}}, "OWNER_DELIVERY_CONFLICT"],
    ["session handoff mismatch", {state:{...binding,lastBoundRunId:"plain_33333333-3333-4333-8333-333333333333"}}, "SESSION_HANDOFF_BINDING_MISMATCH"],
  ];
  for (const [name, options, reason] of cases) {
    const f=make(options);
    assert.equal(preflight().tabId,8,`${name}: ready-tab preflight should pass under the current contract`);
    const result=await bindOwnedPlainRoot(f.chrome,target,targetSession,documentId,f.state,{details:true});
    assert.equal(result.ok,false,name);
    assert.equal(result.reason,reason,name);
  }
  for (const [name, deliveryScopes] of [
    ["same-role handoff",{}],
    ["unrelated Provider pending Delivery",{web_claude_other_CRITIC:{currentDeliveryId:"plain_turn_other",tabId:99,
      lastBoundSessionId:"web_claude_other_CRITIC",webProvider:"CLAUDE_WEB"}}],
  ]) {
    const f=make({state:{...binding,deliveryScopes}});
    assert.equal(preflight().tabId,8);
    const result=await bindOwnedPlainRoot(f.chrome,target,targetSession,documentId,f.state,{details:true});
    assert.equal(result.ok,true,name);
    assert.equal(result.reason,"SAME_ROLE_HANDOFF",name);
  }
});

test("an unsubmitted Bridge-owned empty tab closes only with exact idle binding evidence", async () => {
  const f = fixture();
  const runId = "plain_11111111-1111-4111-8111-111111111111";
  Object.assign(f.expected, { runId, sessionId:`web_${runId}_CRITIC` });
  Object.assign(f.state, { lastBoundRunId:runId, lastBoundSessionId:f.expected.sessionId });
  Object.assign(f.expected, { conversationUrl:"https://chatgpt.com/", conversationId:null });
  Object.assign(f.state, { conversationUrl:f.expected.conversationUrl, conversationId:null, bindingStatus:"ROOT_READY",
    currentDeliveryId:null, completedDelivery:null, lastAcknowledgedDelivery:null, lastDeliveryDiscard:null, deliveryScopes:{} });
  Object.assign(f.page, { url:f.expected.conversationUrl, conversationUrl:f.expected.conversationUrl,
    conversationId:null, composerEmpty:true, attachmentsPresent:false });
  f.tab.url = f.expected.conversationUrl;
  await rememberPreparationTab(f.chrome, f.tab, f.expected.sessionId);
  await bindOwnedPlainRoot(f.chrome, f.tab, f.expected.sessionId, f.expected.documentId);
  const beforeTabs=[{tabId:f.tab.id,windowId:f.tab.windowId,urlKind:"START",ownership:f.records[`bridge-preparation-tab:${f.tab.id}`]}];
  const result = await closeFinishedPreparationTab(f.chrome, { read:async () => f.state }, { ...f.expected, unsent:true });
  assert.deepEqual(result, { status:"CLOSED", tabId:8 });
  assert.deepEqual(f.removed, [8]);
  await mkdir(".agent-controller/tab-lifecycle",{recursive:true});
  await writeFile(".agent-controller/tab-lifecycle/tab-lifecycle-evidence.json",JSON.stringify({
    kind:"ISOLATED_CHROME_API_FIXTURE", externalBrowser:false,
    before:{tabs:beforeTabs,openTabIds:[8]},
    operation:{receipt:"TAB_CLEANUP",...result},
    after:{openTabIds:[],ownershipRecordPresent:Boolean(f.records[`bridge-preparation-tab:${f.tab.id}`])},
    protectedDraftTest:"SKIPPED · COMPOSER_NOT_EMPTY_OR_UNCONFIRMED",
    protectedAttachmentTest:"SKIPPED · COMPOSER_NOT_EMPTY_OR_UNCONFIRMED",
  },null,2)+"\n");
});

test("an unsubmitted tab with draft, attachment, active delivery, or conflicting scope remains open", async () => {
  for (const mutate of [
    f => { f.page.composerEmpty = false; },
    f => { f.page.attachmentsPresent = true; },
    f => { f.state.currentDeliveryId = "active"; },
    f => { f.state.deliveryScopes.other = { currentDeliveryId:"active", tabId:8 }; },
    f => { delete f.page.attachmentsPresent; },
  ]) {
    const f = fixture();
    const runId = "plain_11111111-1111-4111-8111-111111111111";
    Object.assign(f.expected, { runId, sessionId:`web_${runId}_CRITIC` });
    Object.assign(f.state, { lastBoundRunId:runId, lastBoundSessionId:f.expected.sessionId });
    Object.assign(f.expected, { conversationUrl:"https://chatgpt.com/", conversationId:null });
    Object.assign(f.state, { conversationUrl:f.expected.conversationUrl, conversationId:null, bindingStatus:"ROOT_READY",
      currentDeliveryId:null, completedDelivery:null, lastAcknowledgedDelivery:null, lastDeliveryDiscard:null, deliveryScopes:{} });
    Object.assign(f.page, { url:f.expected.conversationUrl, conversationUrl:f.expected.conversationUrl,
      conversationId:null, composerEmpty:true, attachmentsPresent:false });
    f.tab.url = f.expected.conversationUrl;
    await rememberPreparationTab(f.chrome, f.tab, f.expected.sessionId);
    await bindOwnedPlainRoot(f.chrome, f.tab, f.expected.sessionId, f.expected.documentId);
    mutate(f);
    const result = await closeFinishedPreparationTab(f.chrome, { read:async () => f.state }, { ...f.expected, unsent:true });
    assert.equal(result.status, "SKIPPED");
    assert.deepEqual(f.removed, []);
  }
});

test("ownership is durable across extension API instances and inventory does not expose draft text", async () => {
  const f = fixture();
  const runId = "plain_11111111-1111-4111-8111-111111111111";
  Object.assign(f.expected, { runId, sessionId:`web_${runId}_CRITIC` });
  Object.assign(f.state, { lastBoundRunId:runId, lastBoundSessionId:f.expected.sessionId,
    lastAcknowledgedDelivery:{ ...f.expected } });
  Object.assign(f.page, { composerEmpty:true, attachmentsPresent:false });
  await rememberPreparationTab(f.chrome, f.tab, f.expected.sessionId);
  await bindOwnedPlainRoot(f.chrome, f.tab, f.expected.sessionId, f.expected.documentId);
  assert.equal(await recordOwnedTabAcknowledgement(f.chrome, f.state), true);
  const restartedChrome = { ...f.chrome, storage:{ local:f.chrome.storage.local } };
  assert.equal((await listOwnedPreparationTabs(restartedChrome)).length, 1);
  const inventory = await inspectOwnedPreparationTabs(restartedChrome, f.state);
  assert.equal(inventory[0].state, "CLEANUP_ELIGIBLE");
  assert.equal(JSON.stringify(inventory).includes("composer"), false);
  assert.equal(JSON.stringify(inventory).includes("draft"), false);
});

test("ownership registration failure is explicit instead of silently ignored", async () => {
  const f = fixture();
  f.chrome.storage.local.set = async () => { throw new Error("disk unavailable"); };
  await assert.rejects(rememberPreparationTab(f.chrome, f.tab, f.expected.sessionId), {
    code:"PREPARATION_TAB_OWNERSHIP_WRITE_FAILED",
  });
});

test("unowned accumulated tabs expose safe identifiers and require explicit per-tab confirmation", async () => {
  const f=fixture();
  const page={...f.page,documentId:"doc-20",url:"https://chatgpt.com/",conversationUrl:"https://chatgpt.com/",conversationId:null};
  f.chrome.tabs.query=async()=>[
    { id:20,windowId:1,url:"https://chatgpt.com/" },
    { id:21,windowId:1,url:"https://chatgpt.com/c/existing",pinned:true },
  ];
  f.chrome.tabs.get=async id=>id===20?{id,windowId:1,url:"https://chatgpt.com/"}:{id,windowId:1,url:"https://chatgpt.com/c/existing",pinned:true};
  f.chrome.tabs.sendMessage=async(id,request)=>id===20&&request.includeDiagnostics?page:{...page,ok:false};
  const inventory=await inspectOwnedPreparationTabs(f.chrome,f.state);
  assert.deepEqual(inventory.map(({tabId,state,reason,pageKind,safeForConfirmedClose})=>({tabId,state,reason,pageKind,safeForConfirmedClose})),[
    {tabId:20,state:"REVIEW_REQUIRED",reason:"OWNERSHIP_UNKNOWN_USER_CONFIRMATION_REQUIRED",pageKind:"START",safeForConfirmedClose:true},
    {tabId:21,state:"PROTECTED",reason:"PINNED_USER_TAB",pageKind:"CONVERSATION",safeForConfirmedClose:false},
  ]);
  assert.equal(inventory[0].documentId,"doc-20");
  assert.equal(inventory[0].conversationUrl,"https://chatgpt.com/");
  const closed=await closeConfirmedUnownedPreparationTab(f.chrome,{read:async()=>f.state},{tabId:20,windowId:1,
    documentId:"doc-20",conversationUrl:"https://chatgpt.com/",conversationId:null,userConfirmed:true});
  assert.deepEqual(closed,{status:"CLOSED",tabId:20,documentId:"doc-20"});
  assert.deepEqual(f.removed,[20]);
});

test("confirmed close still protects a draft, attachment, unresolved delivery, ownership change and tab change", async()=>{
  for(const mutate of [f=>{f.page.composerEmpty=false;},f=>{f.page.attachmentsPresent=true;},
    f=>{f.state.currentDeliveryId="active";},f=>{f.state.deliveryScopes.other={currentDeliveryId:"active",tabId:20};},
    f=>{f.records["bridge-preparation-tab:20"]={sessionId:"web_prep_other",windowId:1};},
    f=>{f.tab.url="https://chatgpt.com/c/changed";}]) {
    const f=fixture(); f.tab.id=20; f.tab.url="https://chatgpt.com/";
    f.page.documentId="doc-20"; f.page.url="https://chatgpt.com/"; f.page.conversationUrl="https://chatgpt.com/"; f.page.conversationId=null;
    f.chrome.tabs.get=async()=>f.tab;
    f.chrome.tabs.sendMessage=async()=>({...f.page,tabId:20}); mutate(f);
    const result=await closeConfirmedUnownedPreparationTab(f.chrome,{read:async()=>f.state},{tabId:20,windowId:1,
      documentId:"doc-20",conversationUrl:"https://chatgpt.com/",conversationId:null,userConfirmed:true});
    assert.equal(result.status,"SKIPPED"); assert.deepEqual(f.removed,[]);
  }
});

test("bulk cleanup closes only fresh Bridge-owned eligible tabs", async()=>{
  const f=fixture(); await f.remember();
  f.chrome.tabs.query=async()=>[{id:30,windowId:1,url:"https://chatgpt.com/"}];
  const result=await cleanupEligiblePreparationTabs(f.chrome,{read:async()=>f.state},[{
    tabId:f.expected.tabId, windowId:f.expected.windowId, documentId:f.expected.documentId,
    conversationUrl:f.expected.conversationUrl, conversationId:f.expected.conversationId,
    sessionId:f.expected.sessionId, runId:f.expected.runId, deliveryId:f.expected.deliveryId,
  }]);
  assert.equal(result.eligibleCount,1); assert.equal(result.closedCount,1);
  assert.deepEqual(f.removed,[8]);
});
