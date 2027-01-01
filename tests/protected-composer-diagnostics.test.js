import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { EventEmitter } from "node:events";
import test from "node:test";
import { replyToSelectorDiagnostics } from "../extension/runtime/tab-diagnostics.js";
import { collectSelectorDiagnostics } from "../src/orchestration/selector-diagnostics.js";
import { backgroundRequest } from "./helpers/background-request.mjs";

test("verified draft cleanup obtains attachment evidence on the exact idle document", async () => {
  const url = "https://chatgpt.com/", documentId = "56e4db12-a5c9-42c3-85a0-f27fcdc3f82b";
  const expectedDraft = {sha256:createHash("sha256").update("draft").digest("hex"),utf8Bytes:5};
  for (const [attachmentsPresent,observed] of [[false,documentId],[true,documentId],[null,documentId],[false,"changed"]]) {
    const {reply,sent} = await backgroundRequest({
      controllerUrl:"ws://127.0.0.1:8787/ws/extension",tabs:[{id:7,windowId:3,url}],
      initial:{tabId:7,windowId:3,documentId,frameId:0,conversationUrl:url,bindingStatus:"ROOT_READY"},
      page:{ok:true,documentId:observed,frameId:0,busy:false,generating:false,attachmentsPresent,
        pageState:{visibilityState:"visible",hasFocus:true}},
      message:{type:"controller.composer.clear-verified",requestId:"clear-copy",
        payload:{tabId:7,documentId,expectedDraft,expiresAt:Date.now()+10000}},
    });
    const safe = attachmentsPresent === false && observed === documentId;
    assert.equal(sent.filter(([,type]) => type === "agent.clearVerifiedComposerDraft").length,safe ? 1 : 0,
      JSON.stringify(reply.payload));
    if (safe) assert.equal(reply.payload.empty,true);
    else assert.ok(reply.payload.code);
  }
});

test("copy cleanup uses the registered document and preserves the unrelated live binding", async () => {
  const url = "https://chatgpt.com/", documentId = "56e4db12-a5c9-42c3-85a0-f27fcdc3f82b";
  const sessionId = "web_plain_11111111-1111-4111-8111-111111111111_CRITIC";
  const expectedDraft = {sha256:createHash("sha256").update("draft").digest("hex"),utf8Bytes:5};
  for (const [document, conflict, code] of [[documentId,false,null],[null,false,"DOCUMENT_ID_MISSING"],
    ["other",false,"DOCUMENT_ID_MISMATCH"],[documentId,true,"COMPOSER_DELIVERY_CONFLICT"]]) {
    const {reply,sent,bound,saved} = await backgroundRequest({
      controllerUrl:"ws://127.0.0.1:8787/ws/extension", tabs:[{id:7,windowId:3,url}],
      initial:{tabId:9,windowId:3,documentId:"unrelated",conversationUrl:url,
        "bridge-preparation-tab:7":{sessionId,windowId:3,documentId:document},
        deliveryScopes:conflict ? {[sessionId]:{currentDeliveryId:"pending",tabId:7}} : {}},
      page:{ok:true,documentId,frameId:0,busy:false,generating:false,attachmentsPresent:false,
        pageState:{visibilityState:"visible",hasFocus:true}},
      message:{type:"controller.composer.clear-verified",requestId:"clear-copy",
        payload:{tabId:7,documentId,expectedDraft,reviewOwner:{sessionId,windowId:3},expiresAt:Date.now()+10000}},
    });
    if (code) assert.equal(reply.payload.code,code);
    else assert.equal(reply.payload.empty,true);
    assert.equal(sent.filter(([,type]) => type === "agent.clearVerifiedComposerDraft").length,code ? 0 : 1);
    assert.deepEqual(bound,[]);
    if (conflict) assert.equal(saved.deliveryScopes[sessionId].currentDeliveryId,"pending");
  }
});

test("server returns the discovered document token and rejects a conflicting requested token", async () => {
  const documentId = "56e4db12-a5c9-42c3-85a0-f27fcdc3f82b";
  const empty = { utf16Units:0, utf8Bytes:0, sha256:createHash("sha256").digest("hex"), hasNonWhitespace:false };
  const fingerprint = { tabId:7, documentId, selector:"#prompt-textarea", composerState:"EMPTY",
    reuseSupported:true, editHistory:{observedAt:123,changedAt:124,reason:"EDITOR_REMOVED",ignoredBefore:1,ignoredAfter:2,raw:"private"},
    metrics:{ bridgeInnerText:empty, bridgeTextContent:empty, editable:empty, nonEditable:empty, hidden:empty },
    shape:{ emptyBlocks:0, breaks:0, placeholderAttributes:0, pseudoElementsWithContent:0 },
    messageSnapshot:{messageCount:2,userMessageCount:1,assistantMessageCount:1,assistantNonemptyCount:1},
    responseDiagnostics:{assistantSelectorNodeCount:1,assistantSemanticNodeCount:1,messageAuthorRoleNodeCount:2,
      assistantLikeTestIdNodeCount:1,chatMessageTestIdNodeCount:1,messageTestIdNodeCount:2,messageIdentityNodeCount:2,alertNodeCount:0},
    pageSummary:{status:"READY",generating:false,authenticationRequired:false,rateLimited:false,errorPage:false},
    responseBody:"PRIVATE_RESPONSE_MUST_NOT_ESCAPE" };
  const transport = Object.assign(new EventEmitter(), { authenticated:true });
  transport.send = ({ requestId }) => queueMicrotask(() => transport.emit("message", {
    type:"extension.diagnostics.inspected", requestId, payload:{ composerFingerprint:fingerprint },
  }));
  const read = expected => collectSelectorDiagnostics(transport, {
    composerTarget:{ tabId:7, documentId:expected, protectedRead:true },
  });
  const first=await read(null), second=await read(documentId);
  assert.equal(first.composerFingerprint.documentId, documentId);
  assert.equal(first.composerFingerprint.reuseSupported,true);
  assert.deepEqual(first.composerFingerprint.editHistory,
    {observedAt:123,changedAt:124,reason:"EDITOR_REMOVED",ignoredBefore:1,ignoredAfter:2});
  assert.equal(second.composerFingerprint.documentId, documentId);
  assert.deepEqual(first.composerFingerprint.messageSnapshot,{messageCount:2,userMessageCount:1,assistantMessageCount:1,assistantNonemptyCount:1});
  assert.equal(first.composerFingerprint.responseDiagnostics.assistantSelectorNodeCount,1);
  assert.deepEqual(first.composerFingerprint.pageSummary,{status:"READY",generating:false,authenticationRequired:false,rateLimited:false,errorPage:false});
  assert.doesNotMatch(JSON.stringify(first),/PRIVATE_RESPONSE_MUST_NOT_ESCAPE/u);
  await assert.rejects(read("2f655499-ce11-4911-b66f-34ccc74d521f"), { code:"COMPOSER_FINGERPRINT_INVALID" });
});

test("protected composer lookup reads only the current conversation and distinguishes tab lookup failures", async () => {
  const documentId = "56e4db12-a5c9-42c3-85a0-f27fcdc3f82b";
  const url = "https://chatgpt.com/c/6b16bfc7-c94c-83ee-ad2f-f342e5ec028f";
  const target = { tabId:7, documentId:null, protectedRead:true };
  const messages = [];
  let tab = { url, status:"complete" };
  let reply;
  const chromeTabs = {
    async get() { return tab; },
    async sendMessage(id, message, options) {
      assert.equal(id,7);
      assert.equal(options.frameId,0);
      messages.push(message);
      return { ok:true, frameId:0, documentId, fingerprint:{ composerState:"EMPTY" } };
    },
  };
  const read = scope => replyToSelectorDiagnostics(chromeTabs,message=>{ reply=message; },
    "probe","test",null,null,scope);
  await read(target);
  assert.deepEqual(reply.payload.composerFingerprint,{tabId:7,documentId,composerState:"EMPTY"});
  assert.deepEqual(messages.map(entry=>entry.type),["agent.ping","agent.composerFingerprint"]);
  assert.deepEqual(messages[1].payload,{expectedDocumentId:documentId,expectedFrameId:0,expectedUrl:url});

  messages.length = 0;
  await read({tabId:7,documentId});
  assert.equal(reply.payload.errorCode,"TAB_URL_NOT_SUPPORTED");
  tab = {url,pendingUrl:"https://chatgpt.com/"};
  await read(target);
  assert.equal(reply.payload.errorCode,"TAB_NAVIGATION_IN_PROGRESS");
  tab = null;
  await read(target);
  assert.equal(reply.payload.errorCode,"TAB_NOT_FOUND");
  assert.equal(messages.length,0);

  tab = {url,status:"complete"};
  chromeTabs.sendMessage = async () => ({ok:false,code:"WEB_DOCUMENT_CHANGED"});
  await read({...target,documentId});
  assert.equal(reply.payload.errorCode,"WEB_DOCUMENT_CHANGED");
});
