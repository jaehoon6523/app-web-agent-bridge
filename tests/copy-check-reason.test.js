import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import "../extension/runtime/diagnostic-projection.js";
import { errorPayload } from "../extension/runtime/document-binding.js";
import { diagnosticIncident } from "../src/diagnostics/diagnostic-schema.js";
import { diagnosticIncident as extensionIncident } from "../extension/runtime/agent-diagnostic-schema.js";

const read = file => readFileSync(new URL("../" + file, import.meta.url), "utf8");
const serverSource = read("src/orchestration/plain-sequential-query.js").replace(/\r\n/g, "\n");
const persistSource = serverSource.slice(serverSource.indexOf("async function persistSubmissionFailure"),
  serverSource.indexOf("\n}\n", serverSource.indexOf("async function persistSubmissionFailure")) + 2);

// Run the real content script until the prompt request fails.
async function submit({observe:sent, reply}) {
  let listener, now = 100000, clicked = false;
  const events = [], location = {href:"https://chatgpt.com/"}, window = {}; window.top = window;
  const element = {isConnected:true, textContent:"SECRET rendered", innerText:"SECRET rendered", innerHTML:"x",
    nodeType:0, querySelector:() => null, querySelectorAll:() => [], matches:() => false, childNodes:[]};
  const page = {
    provider:"CHATGPT_WEB", rootUrl:"https://chatgpt.com/", canonicalizeUrl:v => v,
    conversationIdFromUrl:v => v.includes("/c/") ? "new" : null,
    readConversationIdentity:() => ({conversationUrl:location.href, conversationId:location.href.includes("/c/") ? "new" : null}),
    assertContract() {}, inspectPageState:() => ({status:"READY", composerPresent:true}),
    resetEvidence() {}, evidence:() => ({}), detectGeneration:() => false, mutationRoot:() => window,
    readMessages:() => clicked ? [{id:"user", role:"user", identity:{id:"user",kind:"PROVIDER_STABLE"}, text:"SECRET rendered", element}] : [],
    submitPrompt(_text, _signal, {observe}) {
      if (sent) observe("SEND_ATTEMPTED");
      observe({type:"COMPOSER_INSPECTED", evidence:{composerBodyMatches:true}});
      clicked = true; location.href = "https://chatgpt.com/c/new";
    },
  };
  class Clock extends Date { static now() { return now; } }
  const context = vm.createContext({window, location, document:{title:"fixture", querySelectorAll:() => []},
    crypto:{randomUUID:() => "doc", subtle:crypto.subtle}, TextEncoder, URL, Date:Clock, AbortController, AbortSignal, DOMException, console:{info() {}, warn() {}},
    MutationObserver:class { observe() {} disconnect() {} },
    setTimeout:(fn, ms = 0) => setImmediate(() => { now += ms; fn(); }), clearTimeout:clearImmediate,
    WebBridgePageProviders:{resolve:() => page},
    // assistant-response.js is not part of this test: the response is never captured.
    ChatGptBridgeAssistantWait:() => async () => { throw Object.assign(new Error("no response in fixture"),{code:"RESPONSE_TIMEOUT"}); },
    chrome:{runtime:{onMessage:{addListener(fn) { listener = fn; }}, async sendMessage(event) {
      events.push(structuredClone(event));
      if (event.type === "agent.captureQueryPrompt" && reply instanceof Error) throw reply;
      return event.type === "agent.captureQueryPrompt" ? reply : {ok:true};
    }}}});
  for (const file of ["diagnostic-projection.js","response-text.js"]) vm.runInContext(read("extension/runtime/" + file), context);
  page.utf8Fingerprint = context.WebBridgeResponseText.utf8Fingerprint;
  page.receivedDiff = context.WebBridgeResponseText.receivedDiff;
  vm.runInContext(read("extension/content.js"), context);
  const response = await new Promise(resolve => listener({type:"agent.prompt", requestId:"turn", payload:{
    plainText:true, text:"SECRET `wire`", expectedDocumentId:"doc", expectedFrameId:0,
    expectedConversationUrl:"https://chatgpt.com/", controllerMessageId:"turn", runId:"query_x", stableMs:1000, timeoutMs:2000}}, {}, resolve));
  return {response:structuredClone(response), events};
}

// content response -> errorPayload (both projections) -> server ledger
async function ledger(response, failDiagnostic = false) {
  let saved;
  const payload = errorPayload(Object.assign(new Error(response.error), {code:response.code, details:response.evidence}));
  const records = [], role = {turnId:"turn", binding:{documentId:"other"}}, run = {runId:"query_x"};
  const persist = new Function("record","saveRun","recordPromptMismatch", persistSource + "\nreturn persistSubmissionFailure;")(
    async (_root,_run,event) => {
      if (failDiagnostic && event.event === "QUERY_PROMPT_COPY_CHECK") throw Error("diagnostic append unavailable");
      records.push(event);
    }, async () => { saved = structuredClone(role); }, async () => {
      role.promptReview = {status:"PENDING"};
      return true;
    });
  if (failDiagnostic) role.binding.documentId = payload.details.documentId;
  await persist("root", run, "CRITIC", role, {code:payload.code, details:payload.details});
  return {role, records, saved};
}

for (const sent of [false, true]) test("capture failure reason reaches the ledger, observed=" + sent, async () => {
  const {response, events} = await submit({observe:sent,
    reply:{status:"QUERY_PROMPT_COPY_UNCONFIRMED", reason:"OWNER_CHANGED"}});
  const want = {stage:"CAPTURE_REPLY", reason:"OWNER_CHANGED"};
  assert.equal(response.code, "PLAIN_PROMPT_MISMATCH");
  assert.deepEqual(response.evidence.copyCheck, want);
  const {role, records} = await ledger(response);
  assert.deepEqual(role.copyCheck, want);
  assert.ok(records.some(r => r.event === "QUERY_PROMPT_COPY_CHECK"));
  assert.doesNotMatch(JSON.stringify([role, records]), /SECRET/);
  const mismatch = events.find(e => e.type === "agent.queryMismatch");
  assert.equal(Boolean(mismatch), sent);
  if (mismatch) for (const incident of [diagnosticIncident, extensionIncident])
    assert.deepEqual(incident({promptComparison:mismatch.payload.comparison}).promptComparison.copyCheck, want);
});

test("projection keeps only code values", () => {
  const project = copyCheck => errorPayload({code:"X", details:{copyCheck}}).details.copyCheck;
  assert.deepEqual(project({stage:"VERIFY", reason:"THREW", text:"SECRET"}), {stage:"VERIFY", reason:"THREW"});
  assert.equal(project({stage:"VERIFY", reason:"SECRET text"}), undefined);
});

test("a timed out copy request preserves its stage without exposing the exception", async () => {
  const reply = Object.assign(new Error("SECRET"), {name:"TimeoutError"});
  const {response} = await submit({observe:true,reply});
  const {saved,records} = await ledger(response,true);
  assert.deepEqual(saved.copyCheck,{stage:"CAPTURE_REQUEST",reason:"TIMEOUT"});
  assert.equal(saved.promptReview.status,"PENDING");
  assert.ok(records.some(r=>r.event==="TURN_OUTCOME_UNCERTAIN"));
  assert.doesNotMatch(JSON.stringify([saved,records]),/SECRET/);
});

test("unknown diagnostic tokens cannot introduce arbitrary reason codes into the run", async () => {
  const {response} = await submit({observe:true,reply:{status:"FAILED",reason:"UNLISTED_TOKEN"}});
  const {saved} = await ledger(response);
  assert.deepEqual(saved.copyCheck,{stage:"CAPTURE_REPLY",reason:"UNKNOWN"});
});

test("only a verified user gets a local rendered locator on response timeout", async()=>{
  const text="SECRET `wire`";
  const reply={status:"CAPTURED",userMessageId:"user",utf8Bytes:Buffer.byteLength(text),
    sha256:(await import("node:crypto")).createHash("sha256").update(text).digest("hex")};
  const {response}=await submit({observe:true,reply});
  assert.equal(response.code,"RESPONSE_TIMEOUT");
  assert.deepEqual(response.pageLocator,{userId:"user",prefix:"SECRET rendered",truncated:false});
  assert.doesNotMatch(JSON.stringify(response.evidence),/SECRET/);
  const failed=await submit({observe:true,reply:{...reply,sha256:"b".repeat(64)}});
  assert.equal(failed.response.pageLocator,undefined);
  assert.equal(failed.response.observation.copy.sha256,"b".repeat(64));
  assert.equal(failed.response.observation.status,"FAILED");
});
