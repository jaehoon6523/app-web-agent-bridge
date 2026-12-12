import test from "node:test";
import assert from "node:assert/strict";
import { plainStartTabFailureDiagnostics } from "../public/plain-start-tab-checks.js";

const expected = { tabId:470049779, documentId:"11111111-1111-4111-8111-111111111111", conversationUrl:"https://chatgpt.com/" };

test("preflight diagnostic distinguishes missing content response from observed document mismatch", () => {
  const missing = plainStartTabFailureDiagnostics({ requestId:"req-missing", tabs:[{
    tabId:expected.tabId, documentId:null, pageStatus:null, composerPresent:null, composerEmpty:null,
    attachmentsPresent:null, busy:null, generating:null, frameId:null,
    transport:{ status:"RECEIVER_MISSING" }, navigationInProgress:false, observedTabUrl:"https://chatgpt.com/",
  }] }, expected);
  assert.equal(missing.requestId, "req-missing");
  assert.equal(missing.requestedTabId, expected.tabId);
  assert.equal(missing.responseTabId, expected.tabId);
  assert.equal(missing.responseDocumentId, null);
  assert.equal(missing.requestedUrlType, "START");
  assert.equal(missing.responseUrlType, "START");
  assert.equal(missing.navigationInProgress, false);
  assert.equal(missing.firstFailureStage, "CONTENT_SCRIPT_RESPONSE");

  const mismatch = plainStartTabFailureDiagnostics({ requestId:"req-mismatch", tabs:[{
    tabId:expected.tabId, documentId:"22222222-2222-4222-8222-222222222222", pageStatus:"READY",
    composerPresent:true, composerEmpty:true, attachmentsPresent:false, busy:false, generating:false,
    frameId:0, transport:{ status:"RESPONDED" }, navigationInProgress:false, url:"https://chatgpt.com/", observedTabUrl:"https://chatgpt.com/",
  }] }, expected);
  assert.equal(mismatch.requestId, "req-mismatch");
  assert.equal(mismatch.transportStatus, "RESPONDED");
  assert.equal(mismatch.firstFailureStage, "SERVER_VALIDATE_DOCUMENTID");
  assert.deepEqual(mismatch.failedChecks, ["documentId"]);
});
