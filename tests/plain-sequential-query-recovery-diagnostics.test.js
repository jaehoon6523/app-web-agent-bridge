import assert from "node:assert/strict";
import test from "node:test";
import { inspectDeliveryRequest } from "../src/runtime/web/delivery-inspection.js";

const requestId = "b33a62fa-d81b-4a15-ae78-0ce952e34b31";
const recoverQuery = {
  runId:"query_6b3c6b2e-b660-451c-94e0-a65dc31a1fc0",
  sessionId:"web_query_6b3c6b2e-b660-451c-94e0-a65dc31a1fc0_CRITIC",
  turnId:"plain_turn_c1d72f3d-3027-4870-ac21-30eb7c583198",
  userMessageId:"57396a1e-4954-49c9-aef6-6107215a2455",
  userMessageIdentity:{ id:"57396a1e-4954-49c9-aef6-6107215a2455", provider:"CHATGPT_WEB",
    kind:"PROVIDER_STABLE", source:"DATA_MESSAGE_ID", contentScriptInstanceId:"0ec44d75-5dd9-4ff3-a569-39f9e3549e06" },
  expectedUserBodySha256:"a".repeat(64),
  expectedUserBodyUtf8Bytes:8,
  conversationUrl:"https://chatgpt.com/c/b477bf29-8180-4f8b-91ca-1538a18223a4",
  conversationId:"b477bf29-8180-4f8b-91ca-1538a18223a4",
  priorTabId:132556417,
  priorDocumentId:"0ec44d75-5dd9-4ff3-a569-39f9e3549e06",
};

function stateFixture({ binding = { runId:recoverQuery.runId, sessionId:recoverQuery.sessionId }, request } = {}) {
  return {
    binding,
    runtimeIdentity:{ provider:"CHATGPT_WEB" },
    activeTurnId:null,
    sessionOperation:null,
    pendingCount:0,
    ambiguousTurnId:null,
    request,
    messageError:message => Object.assign(new Error(message.payload?.message ?? "extension error"), {
      code:message.payload?.code ?? "WEB_EXTENSION_ERROR",
    }),
    acceptReturnedBinding() {},
    setAmbiguousTurnId() {},
    setReady() {},
  };
}

test("query recovery diagnostics report pre-dispatch failed predicates", async () => {
  let sends = 0;
  const state = stateFixture({ binding:{ runId:recoverQuery.runId, sessionId:"wrong-session" },
    request:async () => { sends++; throw new Error("must reject before request"); } });
  await assert.rejects(inspectDeliveryRequest(state, { recoverQuery }, requestId), error => {
    assert.equal(error.code, "DELIVERY_RECOVERY_MISMATCH");
    assert.deepEqual(error.receiptDiagnostics, {
      httpRequestId:requestId,
      extensionRequestId:null,
      extensionRequestType:"web.delivery.inspect",
      sendOutcome:"NOT_ATTEMPTED",
      failureBoundary:"INSPECTION_PRE_DISPATCH",
      responseType:null,
      extensionErrorCode:null,
      failedChecks:["bindingSessionId"],
    });
    return true;
  });
  assert.equal(sends, 0);
});

test("query recovery diagnostics preserve extension error response codes", async () => {
  let sentMessage;
  const state = stateFixture({ request:async (message, _types, _timeout, _explicit, diagnostic) => {
    sentMessage = message;
    diagnostic.extensionRequestId = "web_extension_request_1";
    diagnostic.sendOutcome = "CALL_RETURNED";
    return { type:"web.session.error", payload:{ code:"DELIVERY_RECOVERY_UNCONFIRMED" } };
  } });
  await assert.rejects(inspectDeliveryRequest(state, { recoverQuery }, requestId), error => {
    assert.equal(error.code, "DELIVERY_RECOVERY_UNCONFIRMED");
    assert.equal(error.receiptDiagnostics.failureBoundary, "EXTENSION_ERROR_RESPONSE");
    assert.equal(error.receiptDiagnostics.extensionErrorCode, "DELIVERY_RECOVERY_UNCONFIRMED");
    assert.equal(error.receiptDiagnostics.responseType, "web.session.error");
    assert.equal(error.receiptDiagnostics.sendOutcome, "CALL_RETURNED");
    assert.equal(error.receiptDiagnostics.extensionRequestId, "web_extension_request_1");
    return true;
  });
  assert.deepEqual(sentMessage.payload, { recoverQuery });
});

test("query recovery diagnostics list failed response validation fields", async () => {
  const state = stateFixture({ request:async (_message, _types, _timeout, _explicit, diagnostic) => {
    diagnostic.extensionRequestId = "web_extension_request_2";
    diagnostic.sendOutcome = "CALL_RETURNED";
    return { type:"web.delivery.inspected", payload:{ completedDelivery:{ turnId:"wrong", rawText:"", binding:{}, evidence:{} } } };
  } });
  await assert.rejects(inspectDeliveryRequest(state, { recoverQuery }, requestId), error => {
    assert.equal(error.code, "DELIVERY_RECOVERY_MISMATCH");
    assert.equal(error.receiptDiagnostics.failureBoundary, "INSPECTION_VALIDATION");
    assert.equal(error.receiptDiagnostics.responseType, "web.delivery.inspected");
    assert.deepEqual(error.receiptDiagnostics.failedChecks, ["turnId", "sessionId", "runId", "conversationUrl",
      "conversationId", "bindingStatus", "tabId", "documentId", "rawText", "responseAssociation", "exactUser",
      "assistant", "receipt"]);
    return true;
  });
});

test("query recovery diagnostics keep response timeout separate from pre-dispatch rejection", async () => {
  const state = stateFixture({ request:async (_message, _types, _timeout, _explicit, diagnostic) => {
    diagnostic.extensionRequestId = "web_extension_request_timeout";
    diagnostic.sendOutcome = "CALL_RETURNED";
    diagnostic.failureBoundary = "TIMEOUT";
    throw Object.assign(new Error("Web extension response timed out"), { code:"WEB_RESPONSE_TIMEOUT" });
  } });
  await assert.rejects(inspectDeliveryRequest(state, { recoverQuery }, requestId), error => {
    assert.equal(error.code, "WEB_RESPONSE_TIMEOUT");
    assert.equal(error.receiptDiagnostics.failureBoundary, "TIMEOUT");
    assert.equal(error.receiptDiagnostics.sendOutcome, "CALL_RETURNED");
    assert.equal(error.receiptDiagnostics.responseType, null);
    return true;
  });
});
