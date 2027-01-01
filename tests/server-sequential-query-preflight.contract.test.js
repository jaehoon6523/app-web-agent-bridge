import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { clearVerifiedPlainDraftCopy, createSequentialQueryTargetPreflight, verifyPlainStartTab } from "../src/server.js";

const rootUrl = "https://chatgpt.com/";
const digest = value => createHash("sha256").update(value).digest("hex");

function fixture(role) {
  const runId = "plain_test_run", sessionId = "web_test_run_JUDGE", target = { tabId:22, documentId:"doc-target" };
  const priorBinding = { runId, sessionId, tabId:11, documentId:"doc-prior", bindingStatus:"ROOT_READY", conversationUrl:rootUrl };
  const prompt = "saved acknowledged Judge prompt";
  const expectedDraft = { sha256:digest(prompt), utf8Bytes:Buffer.byteLength(prompt), sourceRunId:runId,
    sourceRole:"CRITIC", sourceTurnId:"plain_turn_critic" };
  let binding = { ...priorBinding }, composerEmpty = false, clearCalls = 0, rebindCalls = 0, fallbackLookupCalls = 0;
  const owner = { currentDeliveryId:null, scopedDeliveries:[], extensionBusy:false, scopedDeliveriesTruncated:false };
  const tab = () => ({ tabId:target.tabId, documentId:target.documentId, pageStatus:"READY", composerPresent:true,
    composerEmpty, attachmentsPresent:false, busy:false, generating:false, frameId:0,
    transport:{status:"RESPONDED"}, url:rootUrl, pageState:{visibilityState:"visible",hasFocus:true} });
  const snapshot = () => ({ tabs:[tab()], delivery:owner, preparationTabs:[{...target,windowId:1,sessionId,acknowledged:false,reason:composerEmpty?"ACK_UNVERIFIED":"DRAFT_OR_COMPOSER_UNCONFIRMED"}] });
  const webSession = {
    inspect:async () => ({binding}), inspectDelivery:async () => owner,
    rebind:async ({tabId}) => { rebindCalls++; binding={...binding,tabId,documentId:target.documentId,frameId:0,
      conversationUrl:rootUrl,bindingStatus:"ROOT_READY"}; return binding; },
  };
  const preflightTarget = createSequentialQueryTargetPreflight({
    webSession, getSequentialQuery:async id => id === runId ? {roles:{CRITIC:{turnId:"plain_turn_critic"}}} : null,
    collectPlainTabDiagnostics:async () => snapshot(), preflightPlainStartTab:async () => { throw new Error("unexpected empty-tab path"); },
    verifyPlainStartTab, collectSelectorDiagnostics:async (_transport, options) => {
      assert.deepEqual(options.composerTarget, {tabId:target.tabId,documentId:target.documentId});
      return {composerFingerprint:{...target,editGuard:null,metrics:{hidden:{utf8Bytes:0},nonEditable:{utf8Bytes:0},editable:composerEmpty ? {utf8Bytes:0,hasNonWhitespace:false} : {sha256:expectedDraft.sha256,utf8Bytes:expectedDraft.utf8Bytes}}}};
    }, extensionTransport:{}, plainRunRoot:"unused",
    readAcknowledgedCriticDraftCopy:async (_root,id,turnId,candidate) => {
      assert.equal(id,runId); assert.equal(turnId,"plain_turn_critic");
      assert.deepEqual({tabId:candidate.tabId,documentId:candidate.documentId},target); return expectedDraft;
    },
    findAcknowledgedPromptDraftCopy:async () => { fallbackLookupCalls++; return null; }, getLiveRuntime:async () => ({}),
    webOperationBusy:() => false, clearVerifiedPlainDraftCopy,
    createWebSessionBinding:input => ({...input,runId,sessionId}),
    requestComposerClear:async ({tabId,documentId,expectedDraft:observed,verified,reviewOwner}) => {
      assert.equal(rebindCalls,0); assert.deepEqual(reviewOwner,{sessionId,windowId:1});
      assert.equal(verified,true); assert.equal(tabId,target.tabId); assert.equal(documentId,target.documentId);
      assert.deepEqual(observed,expectedDraft); clearCalls++; composerEmpty=true; return {empty:true,tabId,documentId};
    }, plainDeliveryOwnershipFingerprint:() => "ownership-fingerprint",
  });
  return {runId,sessionId,target,priorBinding,preflightTarget,state:() => ({binding,composerEmpty,clearCalls,rebindCalls,fallbackLookupCalls})};
}

test("the server sequential preflight callback clears only an acknowledged prompt copy for Judge", async () => {
  const value=fixture("JUDGE");
  const result=await value.preflightTarget({runId:value.runId,role:"JUDGE",sessionId:value.sessionId,priorBinding:value.priorBinding,target:value.target});
  assert.equal(result.verified,true);
  assert.equal(result.clearedDraft.sourceRole,"CRITIC");
  assert.equal(result.composerEmpty,true);
  assert.equal(result.visible,true);
  assert.equal(result.hasFocus,true);
  assert.deepEqual(value.state(),{binding:{...value.priorBinding,tabId:value.target.tabId,documentId:value.target.documentId,frameId:0},
    composerEmpty:true,clearCalls:1,rebindCalls:1,fallbackLookupCalls:0});
});

test("the server sequential preflight callback rejects the same non-empty composer for Critic without clearing", async () => {
  const value=fixture("CRITIC");
  await assert.rejects(value.preflightTarget({runId:value.runId,role:"CRITIC",sessionId:value.sessionId,priorBinding:value.priorBinding,target:value.target}),
    error => error.code === "PLAIN_START_TAB_NOT_VERIFIED" && error.failedChecks[0] === "composerEmpty");
  assert.deepEqual(value.state(),{binding:value.priorBinding,composerEmpty:false,clearCalls:0,rebindCalls:0,fallbackLookupCalls:0});
});

import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { loadConfig } from "../src/config.js";
import { createBridgeServer } from "../src/server.js";

test("extension-enabled Bridge constructor initializes sequential query preflight before any socket listen", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "bridge-sequential-init-"));
  let bridge;
  try {
    const runtimeConfig = loadConfig({ env:{WORKSPACE:root, CONTROLLER_DATA_DIR:path.join(root,"data"),
      PORT:"8878", WEB_EXTENSION_SHARED_SECRET:"fixture-only-0123456789abcdef-0123456789",
      WEB_EXTENSION_EXPECTED_IDENTITY:"fixture-extension"}, cwd:root });
    bridge = createBridgeServer({ runtimeConfig });
    assert.ok(bridge.webSession);
    assert.ok(bridge.extensionTransport);
    assert.equal(bridge.server.listening, false);
  } finally {
    try { await bridge?.close(); } finally { await rm(root,{recursive:true,force:true}); }
  }
});
