import {contentSources as scripts} from "./page-runtime-fixture.mjs";
import { diagnosticIncident } from "../src/diagnostics/diagnostic-schema.js";
import { handlePrepare } from '../extension/runtime/session-preparation.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createBrowserRuntime } from '../extension/runtime/browser-runtime.js';
import { installCurrentTargetTracking } from '../extension/runtime/current-target.js';
import { createCoalescedTask } from '../extension/runtime/coalesced-task.js';
import { createActiveTurnGate } from '../extension/runtime/turn-guard.js';
import { sendNativePrompt } from '../scripts/native-extension-contract.js';

const manifest = JSON.parse(fs.readFileSync(new URL('../extension/manifest.json', import.meta.url)));
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };
const event = () => { const listeners = []; return { addListener(fn) { listeners.push(fn); }, emit(...args) { for (const fn of listeners) fn(...args); } }; };

function contentWorld({ active = false, fixture } = {}) {
  const listeners = [], window = {}; window.top = window;
  const context = vm.createContext({ URL, crypto, TextEncoder, window, location: { href: 'https://chatgpt.com/c/test' },
    HTMLElement:class HTMLElement {}, document: { title: 'Fixture', querySelectorAll:()=>[] }, AbortController, AbortSignal, DOMException, setTimeout, clearTimeout,
    MutationObserver: class { observe() {} disconnect() {} },
    console: { info() {} }, chrome: { runtime: { getManifest: () => manifest,
      sendMessage: async () => {}, onMessage: { addListener(fn) { listeners.push(fn); } } } } });
  for (const [file, source] of scripts) {
    if ((active || fixture) && file === 'content.js') {
      const provider = { provider: 'CHATGPT_WEB', supportsReviewAttachments:true, utf8Fingerprint:context.ChatGptBridgeResponseText.utf8Fingerprint,
        receivedDiff:context.ChatGptBridgeResponseText.receivedDiff, rootUrl: 'https://chatgpt.com/', assertContract() {},
        canonicalizeUrl: value => value, conversationIdFromUrl: () => 'test', resetEvidence() {},
        readConversationIdentity: () => ({ conversationUrl: 'https://chatgpt.com/c/test', conversationId: 'test' }),
        inspectPageState: () => ({ status: 'READY', composerPresent: true }), evidence: () => ({}),
        readMessages: () => [], detectGeneration: () => false, cancelGeneration() {},
        submitPrompt: (_text, signal) => new Promise((_, reject) => signal.addEventListener('abort',
          () => reject(new DOMException('Aborted', 'AbortError')), { once: true })) };
      Object.assign(provider, fixture?.(context));
      context.WebBridgePageProviders = { resolve: () => provider, provider: () => provider };
    }
    vm.runInContext(source, context, { filename: file });
  }
  const reinject = () => { for (const [file, source] of scripts) vm.runInContext(source, context, { filename: file }); };
  const send = message => new Promise(resolve => listeners[0](message, {}, resolve));
  return { context, listeners, reinject, send };
}

async function rootTurn({ persistentGap = false, wrongConversation = false, wrongUser = false, plainText = false,
  collapsed = false, fenced = false, changedCode = false, lateExpansion = false, attached = false,
  changedRenderedBody = false, rendered, inlineBody, queryCopy, promptApprovals, prompt, omitRange = false, runtimeMessages, responseAccess, observeMismatch, pageIssue, events } = {}) {
  const root = 'https://chatgpt.com/', url = root + 'c/new-turn', wrongUrl = root + 'c/other';
  const literal = 'Review the Diff unchanged.\n--- Git Diff 시작 ---\n+Use `status` for the result.\n--- Git Diff 끝 ---';
  const text = prompt ?? (fenced ? '다음 코드 블록의 검토 요청에 답하세요.\n\n```text\n' + literal + '\n```'
    : '[controller_message_id:delivery]\n[run_id:run]\nFixture');
  const bytes = new TextEncoder().encode("fixture diff");
  const sha256 = attached ? Buffer.from(await crypto.subtle.digest("SHA-256", bytes)).toString("hex") : null;
  const attachment = attached ? {fileName:"review.diff",mimeType:"text/x-diff",utf8Bytes:bytes.length,sha256} : undefined;
  let clicks = 0, gaps = 0, expansions = 0, expansionChecks = 0;
  let boundElement;
  const f = contentWorld({ fixture: context => {
    context.location.href = root;
    if (queryCopy) boundElement = inlineBody;
    if (queryCopy) context.chrome.runtime.sendMessage=async message => {
      events?.push(message);
      if (message.type === "agent.captureQueryPrompt") return queryCopy(message,context);
    };
    if (runtimeMessages) context.chrome.runtime.sendMessage = async message => {
      runtimeMessages.push(message.type);
      if (message.type === "agent.captureAssistantResponse") throw new Error("Copy must not be required");
    };
    if (attached) context.fetch = async () => ({ok:true, arrayBuffer:async () => bytes.buffer});
    return {
      conversationIdFromUrl: value => value === root ? null : value.split('/').at(-1),
      readConversationIdentity: () => ({ conversationUrl: context.location.href,
        conversationId: context.location.href === root ? null : context.location.href.split('/').at(-1) }),
      submitPrompt: (_text, _signal, {observe}) => {
        if (observeMismatch) observe("SEND_ATTEMPTED");
        if (attached || queryCopy || rendered !== undefined) observe({type:"COMPOSER_INSPECTED", evidence:{composerBodyMatches:true}});
        clicks++;
        context.location.href = url;
      },
      pageIssue,
      inspectPageState: () => {
        if (clicks && (gaps++ === 0 || persistentGap)) {
          if (wrongConversation) context.location.href = wrongUrl;
          return { status: 'UI_CONTRACT_CHANGED', composerPresent: false };
        }
        return { status: 'READY', composerPresent: true };
      },
      readMessages: () => clicks ? [
        { id: 'user', role: 'user', ...(queryCopy ? {identity:{id:"user",kind:"PROVIDER_STABLE"}} : {}), text: wrongUser ? 'Different prompt'
          : collapsed && !expansions ? 'Rendered preview…' : plainText ? 'Rendered preview' : text,
          element: boundElement ?? { textContent: attached ? text.replaceAll('\n', '') : wrongUser ? 'Different prompt'
            : collapsed && !expansions ? text.slice(0, 31) + '…' : fenced ? 'text\n' + literal : text,
          ...(rendered !== undefined ? { textContent:text.replaceAll("\n", ""), innerText:rendered } : {}),
          ...inlineBody,
          ...(attached ? {innerText:fenced ? literal : changedRenderedBody ? text.replace("Fixture", "Changed") : text} : {}),
          querySelectorAll: selector => fenced && selector === 'pre code' && (!collapsed || expansions)
            ? [{ textContent:changedCode ? literal.replaceAll('`', '') : literal + '\n' }] : [] },
          ...(attached ? {container:{querySelectorAll:() => [{
            download:"review.diff", href:root + "review.diff", getAttribute:() => null,
          }]}} : {}), index: 0 },
        { id: 'assistant', role: 'assistant', element: 'Fixture answer', index: 1 },
      ] : [],
      expandUserMessage: () => {
        if (!collapsed || wrongUser || (lateExpansion && expansionChecks++ === 0)) return false;
        expansions++;
        return true;
      },
      mutationRoot: () => ({}), extractAssistantResponse: element => element,
      ...(responseAccess ? {readResponseAccess:responseAccess} : {}),
      findSendControl: () => ({ state: 'CONFIRMED_EMPTY_COMPOSER' }),
    };
  } });
  const result = await f.send({ type: 'agent.prompt', requestId: 'delivery', payload: {
    expectedDocumentId: f.context.ChatGptBridgeContentRuntime.documentId, expectedFrameId: 0,
    expectedConversationUrl: root, expectedConversationId: null,
    ...(fenced && !omitRange ? { reviewRange:{ start:text.indexOf(literal), end:text.indexOf(literal) + literal.length } } : {}),
    controllerMessageId: 'delivery', runId: inlineBody ? 'query_fixture' : 'run', promptApprovals, text, plainText, attachment, timeoutMs: 4000, stableMs: 1000,
  } });
  assert.equal(clicks, 1);
  assert.equal(expansions, collapsed && !wrongUser ? 1 : 0);
  return result;
}

for (const issue of [null,"CHATGPT_ERROR_PAGE","COPY_UNAVAILABLE"]) test("a submitted query stays unapproved while observing "+(issue ?? "an answer"),async()=>{
  let copies=0;
  const noCopy=issue==="COPY_UNAVAILABLE";
  const events=[];
  const result=await rootTurn({plainText:true,prompt:"use `x`",inlineBody:{textContent:"use x",innerText:"use x"},
    events,observeMismatch:true,pageIssue:()=>noCopy ? null : issue,queryCopy:async (message,context)=>{
      copies++;
      if (noCopy) return {status:"QUERY_PROMPT_COPY_UNCONFIRMED"};
      return {status:"CAPTURED",userMessageId:"user",...await context.WebBridgeResponseText.utf8Fingerprint("use x")};
    }});
  assert.equal(result.ok,false);
  assert.equal(result.code,"PLAIN_PROMPT_MISMATCH");
  assert.equal(result.evidence.sendAttempted,true);
  assert.equal(result.evidence.observedMessageId,"user");
  const mismatch=events.find(m=>m.type==="agent.queryMismatch");
  assert.equal(mismatch.payload.comparison.observedBodySha256,result.evidence.observedBodySha256);
  assert.ok(!events.some(m=>m.type==="agent.progress" && m.payload.text));
  assert.equal(copies,1);
  if (noCopy) {
    assert.equal(result.observation.domReview.text,"use x");
    assert.equal(result.observation.domReview.source,"USER_MESSAGE_TEXT");
    assert.equal(result.observation.domReview.sha256,result.evidence.observedBodySha256);
    assert.equal(result.observation.response.text,"Fixture answer");
  } else if (issue) assert.equal(result.observation.code,issue);
  else {
    assert.equal(result.observation.response.text,"Fixture answer");
    assert.equal(result.observation.response.evidence.responseAssociation,"DIRECT_DOM_ORDER");
    assert.equal(result.observation.copy.utf8Bytes,5);
  }
});

test("a pilot-approved pair retains its observed submission source",async()=>{
  const prompt="a\nb\nc";
  const inlineBody={textContent:"abc",innerText:"abc",childNodes:[{nodeType:3,textContent:"abc"}]};
  const approval={reviewId:"b".repeat(64),scope:"PAIR",sha256:"a".repeat(64),utf8Bytes:7};
  const result=await rootTurn({plainText:true,prompt,inlineBody,promptApprovals:[approval],queryCopy:async message=>({
    status:"CAPTURED",userMessageId:message.payload.userMessageId,sha256:approval.sha256,utf8Bytes:7
  })});
  assert.equal(result.ok,true,result.code);
  assert.equal(result.evidence.promptSubmission.submitted.submittedBodySource,"PILOT_APPROVED_COPY");
  assert.equal(result.evidence.promptSubmission.submitted.promptApproval.reviewId,approval.reviewId);
  assert.equal(result.evidence.promptSubmission.submitted.submittedBodyMatches,false);
});

test("query submission verifies a lossy multi-line rendering through the provider copy",async()=>{
  const prompt="a\nb\nc";
  const inlineBody={textContent:"abc",innerText:"abc",childNodes:[{nodeType:3,textContent:"abc"}]};
  let copies=0;
  const result=await rootTurn({plainText:true,prompt,inlineBody,queryCopy:async(message,context)=>{
    copies++;
    return {status:"CAPTURED",userMessageId:message.payload.userMessageId,
      ...await context.WebBridgeResponseText.utf8Fingerprint(prompt)};
  }});
  assert.equal(result.ok,true,result.code);
  assert.equal(copies,1);
  assert.equal(result.evidence.promptSubmission.submitted.submittedBodySource,"PROVIDER_USER_COPY");
});

for (const mode of ["exact","changed","missing","moved"]) test("query submission checks provider copy once: "+mode,async () => {
  const prompt="use `x`", leaf=textContent=>({nodeType:3,textContent});
  const inlineBody={textContent:"use x",innerText:"use x",childNodes:[leaf("use "),
    {nodeType:1,tagName:"CODE",textContent:"x",childNodes:[leaf("x")]}]};
  let attempts=0;
  const result=await rootTurn({plainText:true,prompt,inlineBody,queryCopy:async (message,context)=>{
    attempts++;
    assert.equal(message.payload.userMessageId,"user");
    if (mode==="missing") return {status:"COPY_CONTROL_NOT_UNIQUE"};
    if (mode==="moved") inlineBody.childNodes=[leaf("use x")];
    const fp=await context.WebBridgeResponseText.utf8Fingerprint(mode==="changed" ? "use `y`" : prompt);
    return {status:"CAPTURED",userMessageId:"user",...fp};
  }});
  assert.equal(attempts,1);
  assert.equal(result.ok,mode==="exact",result.code);
  if (mode==="exact") assert.equal(result.evidence.promptSubmission.submitted.submittedBodySource,"PROVIDER_USER_COPY");
  else assert.equal(result.code,"PLAIN_PROMPT_MISMATCH");
});

test("query mismatch reports inline boundaries without claiming a successful submission", async () => {
  const prompt="use `x`", leaf=textContent=>({nodeType:3,textContent});
  const inlineBody={textContent:"use x",innerText:"use x",childNodes:[leaf("use "),
    {nodeType:1,tagName:"CODE",textContent:"x",childNodes:[leaf("x")]}]};
  const result=await rootTurn({plainText:true,prompt,inlineBody});
  assert.equal(result.code,"PLAIN_PROMPT_MISMATCH");
  const incident=diagnosticIncident({code:result.code,details:result.evidence});
  const proof=incident.promptComparison;
  assert.equal(proof.inlineCodeCount,1);
  assert.equal(proof.inlineProjectionMatches,true);
  assert.equal(proof.inlineProjectionSha256,proof.expectedBodySha256);
  assert.equal(proof.inlineProjectionUtf8Bytes,7);
  assert.notEqual(proof.observedBodySha256,proof.expectedBodySha256);
  assert.equal(JSON.stringify(incident).includes("use x"),false);
});

test('root prompt observes the same turn through a temporary loss of page controls', async () => {
  const result = await rootTurn();
  assert.equal(result.ok, true, result.code);
  assert.equal(result.text, 'Fixture answer');
  assert.equal(result.evidence.conversationId, 'new-turn');
  assert.equal(result.evidence.userMessageId, 'user');
  assert.equal(result.evidence.assistantMessageId, 'assistant');
});

test('plain prompt accepts the complete DOM text when the rendered preview differs', async () => {
  const result = await rootTurn({ plainText:true });
  assert.equal(result.ok, true, result.code);
  assert.equal(result.evidence.userMessageId, 'user');

  const expanded = await rootTurn({ plainText:true, collapsed:true });
  assert.equal(expanded.ok, true, expanded.code);

  const mismatch = await rootTurn({ plainText:true, collapsed:true, wrongUser:true });
  assert.equal(mismatch.ok, false);
  assert.equal(mismatch.code, 'PLAIN_PROMPT_MISMATCH');
  assert.match(mismatch.evidence.expectedBodySha256, /^[a-f0-9]{64}$/u);
  assert.match(mismatch.evidence.observedBodySha256, /^[a-f0-9]{64}$/u);
  assert.notEqual(mismatch.evidence.expectedBodySha256, mismatch.evidence.observedBodySha256);
  assert.equal(mismatch.evidence.firstDifferenceOffset, 0);
});

test('attachment-backed prompt accepts exact rendered line breaks while still verifying the downloaded bytes', async () => {
  const result = await rootTurn({ plainText:true, attached:true });
  assert.equal(result.ok, true, result.code);
  assert.equal(result.evidence.promptSubmission.submitted.submittedBodyMatches, true);
  assert.equal(result.evidence.receivedAttachment.status, "BYTES_MATCHED");

  const mismatch = await rootTurn({ plainText:true, attached:true, changedRenderedBody:true });
  assert.equal(mismatch.ok, false);
  assert.equal(mismatch.code, 'PLAIN_PROMPT_MISMATCH');
});

test('attachment-backed literal review checks the complete code block and the attachment separately', async () => {
  const result = await rootTurn({plainText:true, attached:true, fenced:true});
  assert.equal(result.ok, true, result.code);
  assert.equal(result.evidence.promptSubmission.submitted.submittedBodySource, "LITERAL_CODE");
  assert.equal(result.evidence.receivedAttachment.status, "BYTES_MATCHED");
  const mismatch = await rootTurn({plainText:true, attached:true, fenced:true, changedCode:true});
  assert.equal(mismatch.code, "PLAIN_PROMPT_MISMATCH");
});

test('a rendered review code block must contain the original Diff backticks', async () => {
  const result = await rootTurn({ plainText:true, collapsed:true, fenced:true, lateExpansion:true });
  assert.equal(result.ok, true, result.code);
  assert.equal(result.evidence.userMessageId, 'user');

  const mismatch = await rootTurn({ plainText:true, fenced:true, changedCode:true });
  assert.equal(mismatch.ok, false);
  assert.equal(mismatch.code, 'PLAIN_PROMPT_MISMATCH');
  assert.equal(mismatch.evidence.observedBodySource, 'LITERAL_CODE');
  assert.equal(mismatch.evidence.expectedBodyUtf8Bytes - mismatch.evidence.observedBodyUtf8Bytes, 2);
  assert.match(mismatch.evidence.observedDiffSha256, /^[a-f0-9]{64}$/u);
});

test('root observation still rejects missing controls and mismatched turn evidence', async () => {
  for (const [input, code] of [
    [{ persistentGap: true }, 'UI_CONTRACT_CHANGED'],
    [{ wrongConversation: true }, 'MANUAL_INTERVENTION_DETECTED'],
    [{ wrongUser: true }, 'MANUAL_INTERVENTION_DETECTED'],
  ]) {
    const result = await rootTurn(input);
    assert.equal(result.ok, false);
    assert.equal(result.code, code);
    assert.equal(result.text, undefined);
  }
});

test('all manifest files can be injected twice with one listener, document and provider registry', () => {
  const f = contentWorld();
  const before = f.context.ChatGptBridgeContentRuntime;
  const providers = f.context.WebBridgePageProviders;
  const provider = providers.provider('CHATGPT_WEB');
  f.reinject(); f.reinject();
  assert.equal(f.listeners.length, 1);
  assert.equal(f.context.ChatGptBridgeContentRuntime, before);
  assert.equal(f.context.WebBridgePageProviders, providers);
  assert.equal(providers.provider('CHATGPT_WEB'), provider);
  assert.notEqual(contentWorld().context.ChatGptBridgeContentRuntime.documentId, before.documentId);
});

test('reinjection preserves an active prompt and the cancellation owner', async () => {
  const f = contentWorld({ active: true });
  const first = await f.send({ type: 'agent.ping' });
  const completion = f.send({ type: 'agent.prompt', requestId: 'delivery', payload: {
    expectedDocumentId: first.documentId, expectedFrameId: 0,
    expectedConversationUrl: first.url, expectedConversationId: 'test',
    controllerMessageId: 'delivery', runId: 'run', text: '[controller_message_id:delivery]\n[run_id:run]\nFixture',
  } });
  f.reinject();
  const during = await f.send({ type: 'agent.ping' });
  assert.equal(during.busy, true); assert.equal(during.activeRequestId, 'delivery');
  assert.equal(during.documentId, first.documentId);
  assert.equal((await f.send({ type: 'agent.cancel', requestId: 'unrelated' })).cancelled, false);
  assert.equal((await f.send({ type: 'agent.cancel', requestId: 'delivery' })).cancelled, true);
  assert.equal((await completion).code, 'TURN_INTERRUPTED');
  assert.equal((await f.send({ type: 'agent.ping' })).busy, false);
});

test('native worker prompt carries exact identity and exposes content rejection before a click wait', async () => {
  const f = contentWorld({active:true});
  const initial=await f.send({type:'agent.ping'});
  const binding={currentDeliveryId:'native-delivery',lastBoundRunId:'native-run',
    documentId:initial.documentId,frameId:0,conversationUrl:initial.url,conversationId:'test'};
  let contentError;
  const dispatch=vm.runInNewContext(`(${sendNativePrompt.toString()})`,{
    chrome:{tabs:{sendMessage:async (_tabId,message)=>{
      const reply=await f.send(message); contentError=reply.error; return reply;
    }}},
  });
  const text='[controller_message_id:native-delivery]\n[run_id:native-run]\nControlled fixture';
  for (const missing of ['currentDeliveryId','lastBoundRunId','conversationId']) {
    await assert.rejects(dispatch({tabId:1,binding:{...binding,[missing]:null},text}),
      error => contentError && error.message === `INVALID_DELIVERY: ${contentError}`);
    assert.equal((await f.send({type:'agent.ping'})).busy,false);
  }
  const completion=dispatch({tabId:1,binding,text});
  const cancelled=assert.rejects(completion,/TURN_INTERRUPTED/u);
  assert.equal((await f.send({type:'agent.ping'})).activeRequestId,'native-delivery');
  assert.equal((await f.send({type:'agent.cancel',requestId:'native-delivery'})).cancelled,true);
  await cancelled;
});

function browserHarness() {
  const models = new Map([7, 8].map(id => [id, { id, url: 'https://chatgpt.com/c/test', status: 'complete', ready: false, present: false, documentId: 'content-' + id }]));
  const injections = [], probes = [], pings = [];
  const chrome = { runtime: { getManifest: () => manifest }, windows: { update: async () => {} },
    tabs: { get: async id => ({ ...models.get(id) }), update: async () => {}, onUpdated: event(), onRemoved: event(),
      sendMessage: async id => {
        pings.push(id); const model = models.get(id);
        if (model.ping) return model.ping();
        if (!model.present) throw new Error('Could not establish connection. Receiving end does not exist.');
        return { ok: true, ready: model.ready, pageStatus: 'READY', busy: model.busy ?? false,
          activeRequestId: model.busy ? 'active-delivery' : null, documentId: model.documentId, frameId: 0 };
      } },
    scripting: { executeScript: async options => {
      const id = options.target.tabId, model = models.get(id);
      if (options.func) {
        probes.push(id); model.probe?.();
        return [{ frameId: 0, documentId: 'chrome-' + model.documentId, result: { url: model.url, initialized: model.present } }];
      }
      injections.push(id);
      if (model.failure) throw new Error(model.failure);
      assert.deepEqual(options.target.documentIds, ['chrome-' + model.documentId]);
      await delay(5); model.present = true; model.ready = true;
      return [{ frameId: 0, documentId: 'chrome-' + model.documentId }];
    } } };
  return { chrome, models, injections, probes, pings, runtime: createBrowserRuntime(chrome) };
}

test('concurrent callers on one tab share one document-pinned file injection', async () => {
  const f = browserHarness();
  const replies = await Promise.all(Array.from({ length: 12 }, (_, i) => f.runtime.waitForContentScript(7, 2000, i % 2 === 0)));
  assert.equal(f.injections.length, 1); assert.equal(f.probes.length, 1);
  assert.ok(replies.every(reply => reply.documentId === 'content-7'));
  assert.ok(f.pings.length <= 4);
});

test('new tab waits for its supported pending URL to commit before pinging', async () => {
  const f = browserHarness(), model = f.models.get(7);
  Object.assign(model, {url:undefined, pendingUrl:'https://chatgpt.com/', status:'loading', present:true, ready:true});
  const firstRead = deferred();
  const get = f.chrome.tabs.get;
  f.chrome.tabs.get = async id => {
    const tab = await get(id);
    firstRead.resolve();
    return tab;
  };
  const pending = f.runtime.waitForContentScript(7, 1500, true);
  const settled = pending.then(value => ({value}), error => ({error}));
  await firstRead.promise;
  await delay(10);
  assert.equal(f.pings.length, 0);
  Object.assign(model, {url:model.pendingUrl, pendingUrl:undefined, status:'complete'});
  f.chrome.tabs.onUpdated.emit(7, {url:model.url});
  const result = await settled;
  assert.ifError(result.error);
  assert.equal(result.value.documentId, 'content-7');
});

test('new tab readiness retries a transient Chrome tabs.get timeout within its deadline', async () => {
  const f = browserHarness(), model = f.models.get(7);
  const initialUrl = 'https://chatgpt.com/';
  Object.assign(model, { url:'about:blank', pendingUrl:initialUrl, status:'loading' });
  const get = f.chrome.tabs.get;
  let reads = 0;
  f.chrome.tabs.get = async id => {
    if (++reads === 1) await delay(2100);
    Object.assign(model, { url:initialUrl, pendingUrl:undefined, status:'complete' });
    return get(id);
  };

  const page = await f.runtime.waitForContentScript(7, 5000, true, initialUrl);
  assert.equal(page.documentId, 'content-7');
  assert.ok(reads >= 3);
  assert.equal(f.injections.length, 1);
});

test('newly opened saved conversation survives an unanswered readiness probe on the same tab', async () => {
  const f = browserHarness(), model = f.models.get(7);
  const initialUrl = model.url;
  Object.assign(model, { url:'about:blank', pendingUrl:initialUrl, status:'loading' });
  const loading = deferred();
  const getTab = f.chrome.tabs.get;
  f.chrome.tabs.get = async id => {
    const tab = await getTab(id);
    loading.resolve();
    return tab;
  };
  model.ping = () => f.pings.length === 1 ? new Promise(() => {}) :
    { ok:true, ready:true, documentId:model.documentId, frameId:0 };
  const outcome = f.runtime.waitForContentScript(7, 5000, true, initialUrl);
  await loading.promise;
  assert.deepEqual(f.pings, []);
  Object.assign(model, { url:initialUrl, pendingUrl:undefined, status:'complete' });
  f.chrome.tabs.onUpdated.emit(7, {url:initialUrl, status:'loading'});
  assert.equal((await outcome).documentId, model.documentId);
  assert.deepEqual(f.pings, [7, 7]);
  assert.deepEqual(f.injections, []);
});

test('newly opened saved conversation refuses a different pending destination', async () => {
  const f = browserHarness(), model = f.models.get(7);
  model.pendingUrl = 'https://chatgpt.com/c/different';
  await assert.rejects(f.runtime.waitForContentScript(7, 5000, true, model.url), {
    code:'WEB_DOCUMENT_CHANGED',
  });
  assert.deepEqual(f.pings, []);
});

test('automatic injection finishing before the manual probe prevents another file injection', async () => {
  const f = browserHarness(); f.models.get(7).probe = () => { f.models.get(7).present = true; f.models.get(7).ready = true; };
  await f.runtime.waitForContentScript(7, 2000, true);
  assert.equal(f.probes.length, 1); assert.equal(f.injections.length, 0);
});

test('different tabs prepare independently', async () => {
  const f = browserHarness();
  await Promise.all([7, 8].map(id => f.runtime.waitForContentScript(id, 2000, true)));
  assert.deepEqual(f.injections.sort(), [7, 8]);
});

test('composer requirements and per-caller timeouts survive shared polling', async () => {
  const f = browserHarness(), model = f.models.get(7); model.present = true;
  const short = assert.rejects(f.runtime.waitForContentScript(7, 50, true), { code: 'UI_CONTRACT_CHANGED' });
  const long = f.runtime.waitForContentScript(7, 1500, true);
  const presence = await f.runtime.waitForContentScript(7, 100, false);
  assert.equal(presence.ready, false); await short;
  model.ready = true; assert.equal((await long).ready, true);
  assert.equal(f.injections.length, 0);
});

test('navigation rejects an old result without invalidating the new preparation', async () => {
  const f = browserHarness(), old = deferred(), model = f.models.get(7);
  model.ping = () => old.promise;
  const rejected = assert.rejects(f.runtime.waitForContentScript(7, 1500, true), { code: 'WEB_DOCUMENT_CHANGED' });
  await delay(10);
  model.ping = null; model.present = true; model.ready = true; model.documentId = 'new-document';
  f.chrome.tabs.onUpdated.emit(7, { status: 'loading' });
  const fresh = f.runtime.waitForContentScript(7, 1000, true);
  old.resolve({ ok: true, ready: true, documentId: 'old-document', frameId: 0 });
  await rejected;
  assert.equal((await fresh).documentId, 'new-document');
  assert.equal(f.injections.length, 0);
});

test('worker restart pings an existing busy document without resetting or injecting it', async () => {
  const f = browserHarness(), model = f.models.get(7); model.present = true; model.ready = true; model.busy = true;
  const restarted = createBrowserRuntime(f.chrome);
  const reply = await restarted.waitForContentScript(7, 1000, false);
  assert.equal(reply.busy, true); assert.equal(reply.activeRequestId, 'active-delivery');
  assert.equal(reply.documentId, model.documentId); assert.equal(f.injections.length, 0);
});

test('injection failure is retained across calls and navigation alone permits a new attempt', async () => {
  const f = browserHarness(), model = f.models.get(7); model.failure = 'Cannot access contents of the page';
  const expected = error => error.code === 'CONTENT_SCRIPT_INJECTION_FAILED' && error.cause.message === model.failure;
  await assert.rejects(f.runtime.waitForContentScript(7, 2000), expected);
  await assert.rejects(f.runtime.waitForContentScript(7, 2000), expected);
  assert.equal(f.injections.length, 1);
  model.failure = null; f.chrome.tabs.onUpdated.emit(7, { status: 'loading' });
  await f.runtime.waitForContentScript(7, 2000); assert.equal(f.injections.length, 2);
});

for (const message of ['The message port closed before a response was received.', 'Extension context invalidated.', 'Permission denied']) {
  test('a non-receiver messaging failure never triggers injection: ' + message, async () => {
    const f = browserHarness(); f.models.get(7).ping = async () => { throw new Error(message); };
    await assert.rejects(f.runtime.waitForContentScript(7, 1000), { code: 'CONTENT_SCRIPT_CONNECTION_FAILED' });
    assert.equal(f.probes.length, 0); assert.equal(f.injections.length, 0);
  });
}

test('a timed-out last caller leaves no background polling or late injection', async () => {
  const f = browserHarness();
  await assert.rejects(f.runtime.waitForContentScript(7, 50), { code: 'CONTENT_SCRIPT_UNAVAILABLE' });
  const count = f.pings.length; await delay(400);
  assert.equal(f.pings.length, count); assert.equal(f.injections.length, 0);
});

test('tab and focus bursts coalesce observations and do not commit a stale selected tab', async () => {
  const tabs = { get: async id => ({ id, windowId: 3, url: 'https://chatgpt.com/c/test' }),
    query: async () => [], onActivated: event(), onRemoved: event() };
  const windows = { onFocusChanged: event(), WINDOW_ID_NONE: -1 };
  const waits = new Map(), updates = [];
  installCurrentTargetTracking({ tabs, windows, store: { update: async patch => updates.push(patch), read: async () => ({}) },
    waitForContentScript: id => { const item = deferred(); waits.set(id, item); return item.promise; } });
  tabs.onActivated.emit({ tabId: 7 }); await delay(1);
  for (let i = 0; i < 100; i++) tabs.onActivated.emit({ tabId: 7 });
  assert.equal(waits.size, 1);
  tabs.onActivated.emit({ tabId: 8 }); await delay(1);
  const page = { ok: true, url: 'https://chatgpt.com/c/test', conversationId: 'test', documentId: 'new', frameId: 0 };
  waits.get(7).resolve(page); waits.get(8).resolve(page); await delay(10);
  assert.equal(updates.length, 1); assert.equal(updates[0].lastActiveWebTarget.tabId, 8);
});

test('topology and popup burst scheduling retains one operation and one latest follow-up', async () => {
  const first = deferred(), calls = [];
  const task = createCoalescedTask(async value => { calls.push(value); if (calls.length === 1) await first.promise; });
  const pending = task('initial'); await delay(0);
  for (let i = 0; i < 100; i++) assert.equal(task(i), pending);
  first.resolve(); await pending; assert.deepEqual(calls, ['initial', 99]);
  await task('after'); assert.deepEqual(calls, ['initial', 99, 'after']);
});

test('prepare failures retain only safe error code and precise available stage', async () => {

  const messages = [], updates = [];
  const errors = [
    Object.assign(new Error('private detail must not be recorded'), { code:'ROOT_TAB_CREATE_FAILED', details:{ stage:'CREATE' } }),
    new Error('private detail must not be recorded'),
  ];
  const gate = createActiveTurnGate();
  const dependencies = { connection:{ lastError:null }, bridgeLog() {}, turnGate:gate, lastError:null,
    prepareBoundSession:async () => { throw errors.shift(); }, rebindSession:async () => { throw new Error('unexpected'); },
    store:{ update:async patch => updates.push(patch), read:async () => ({}) }, broadcastPopupState() {},
    diagnosticError:error => `${error.code}:${error.details.stage}`,
    errorPayload:error => ({ code:error.code ?? 'WEB_EXTENSION_ERROR', message:'safe summary', details:error.details ?? null }),
    send:message => messages.push(message), deliveryDetails:async () => ({}) };
  await handlePrepare({ requestId:'structured', payload:{} }, false, dependencies);
  await handlePrepare({ requestId:'unclassified', payload:{} }, false, dependencies);
  assert.deepEqual(messages.map(message => [message.payload.code, message.payload.details.stage]), [
    ['ROOT_TAB_CREATE_FAILED', 'CREATE'], ['WEB_EXTENSION_ERROR', 'SESSION_PREPARATION'],
  ]);
  assert.doesNotMatch(JSON.stringify(messages), /private detail must not be recorded/u);
  assert.equal(updates.every(update => typeof update.bindingError === 'string'), true);
  assert.equal(gate.active, false);
});

test('concurrent session preparation cannot race a prompt or change another pending binding', async () => {
  const pending = deferred(), messages = [], gate = createActiveTurnGate();
  const dependencies = { connection:{ lastError:null }, bridgeLog() {}, turnGate: gate, lastError: null,
    prepareBoundSession: async () => pending.promise, rebindSession: async () => pending.promise,
    store: { update: async () => {}, read: async () => ({ currentDeliveryId: 'old' }) },
    broadcastPopupState() {}, diagnosticError: error => error.code,
    errorPayload: error => ({ code: error.code }), send: message => messages.push(message),
    deliveryDetails: async () => ({ currentDeliveryId: 'old' }) };
  const first = handlePrepare({ requestId: 'first', payload: {} }, false, dependencies);
  assert.equal(gate.active, true); assert.throws(() => gate.reserve('prompt'), { code: 'WEB_SESSION_BUSY' });
  await handlePrepare({ requestId: 'second', payload: {} }, false, dependencies);
  assert.equal(messages[0].payload.code, 'WEB_SESSION_BUSY'); assert.equal(gate.activeRequestId, 'first');
  pending.resolve({ sessionId: 's', runId: 'r' }); await first;
  assert.equal(messages[1].type, 'web.session.ready'); assert.equal(gate.active, false);
});

test('rendered evidence keeps the raw hash and accepts only whitespace differences', async () => {
  const prompt = " A\n\nB ";
  const exact = await rootTurn({ plainText:true, prompt, rendered:prompt });
  assert.equal(exact.ok, true);
  assert.equal(exact.evidence.promptSubmission.submitted.submittedBodySource, "MESSAGE_INNER_TEXT");
  for (const rendered of [" A\n\n\n\n\nB ", " A\nB ", " A\r\n\r\nB ", "A\n\nB"]) {
    const result = await rootTurn({ plainText:true, prompt, rendered });
    assert.equal(result.ok, true, result.code);
    const proof = result.evidence.promptSubmission.submitted;
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(rendered));
    assert.equal(proof.submittedBodySha256, Buffer.from(digest).toString("hex"));
    assert.equal(proof.submittedBodyMatches, false);
    assert.equal(proof.textBlock.utf8Bytes, 2);
    assert.notEqual(proof.expectedBodySha256, proof.submittedBodySha256);
  }
});

test('a user-supplied fence alone cannot authorize literal fallback', async () => {
  const result = await rootTurn({ plainText:true, fenced:true, omitRange:true });
  assert.equal(result.code, "PLAIN_PROMPT_MISMATCH");
});

test('review range is independent of introductory language', async () => {
  const original = "Review the Diff unchanged.\n--- Git Diff 시작 ---\n+Use `status` for the result.\n--- Git Diff 끝 ---";
  const prompt = "Check this example 🧪\n\n````text\n" + original + "\n````";
  const result = await rootTurn({ plainText:true, attached:true, fenced:true, prompt });
  assert.equal(result.ok, true, result.code);
  const proof = result.evidence.promptSubmission.submitted;
  assert.equal(proof.submittedBodySource, "LITERAL_CODE");
  assert.equal(proof.submittedBodyUtf8Bytes, Buffer.byteLength(original));
});

test('newlines in a Diff cannot be replaced with the expected Diff bytes', async () => {
  const prompt = "--- Git Diff 시작 ---\n+a\n\n+b\n--- Git Diff 끝 ---";
  const rendered = prompt.replace("\n\n", "\n\n\n\n\n");
  const result = await rootTurn({ plainText:true, prompt, rendered });
  assert.equal(result.code, "PLAIN_PROMPT_MISMATCH");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("+a\n\n\n\n\n+b\n"));
  assert.equal(result.evidence.observedDiffSha256, Buffer.from(digest).toString("hex"));
});

test('text block returns only the body characters in order', () => {
  const { textBlock } = contentWorld().context.ChatGptBridgeResponseText;
  const element = { innerText:" 한글 \tA\u00A0\n +🙂！", textContent:"fallback" };
  assert.equal(textBlock(element), "한글A+🙂！");
  assert.equal(textBlock("  \r\n"), "");
  assert.equal(textBlock(null), "");
  assert.notEqual(textBlock("a + b"), textBlock("a - b"));
  let removed = false;
  const copy = { querySelectorAll:() => [{ remove() { removed = true; } }],
    get textContent() { return removed ? "A B" : "A Copy B"; } };
  const body = { querySelector:() => true, cloneNode:() => copy, textContent:"A Copy B" };
  assert.equal(textBlock(body), "AB");
  assert.equal(body.textContent, "A Copy B");
});

test("the normal content execution reads the associated response without invoking Copy", async()=>{
  const messages=[];
  const result=await rootTurn({runtimeMessages:messages});
  assert.equal(result.ok,true,result.code);
  assert.equal(result.text,"Fixture answer");
  assert.equal(result.evidence.responseTextAccess,"OBSERVED_BODY");
  assert.equal(result.evidence.responseTextSource,"DOM_TEXT_ONLY");
  assert.equal(messages.includes("agent.captureAssistantResponse"),false);
});

test("ChatGPT rechecks copied inline prompt before and after saved-response capture without resending",async()=>{
  const leaf=textContent=>({nodeType:3,textContent});
  const el={textContent:"use x",innerText:"use x",isConnected:true,childNodes:[leaf("use "),
    {nodeType:1,tagName:"CODE",textContent:"x",childNodes:[leaf("x")]}]};
  const u={id:"user-1",role:"user",identity:{kind:"PROVIDER_STABLE",id:"user-1"},element:el,text:el.textContent};
  const a={id:"assistant-1",role:"assistant",identity:{kind:"PROVIDER_STABLE",id:"assistant-1"},element:{isConnected:true,text:"reply"},text:"reply"};
  let visible=[u,a];
  const f=contentWorld({fixture:()=>({readMessages:()=>visible,extractAssistantResponse:node=>node.text,
    assistantCompletion:()=>"ASSISTANT_TURN_COMPLETE",submitPrompt:()=>assert.fail("must not send")})});
  const fp=await f.context.WebBridgeResponseText.utf8Fingerprint("use `x`");
  const payload={expectedDocumentId:f.context.ChatGptBridgeContentRuntime.documentId,expectedFrameId:0,
    expectedUrl:"https://chatgpt.com/c/test",expectedConversationId:"test",userMessageId:u.id,
    userMessageIdentity:{...u.identity,provider:"CHATGPT_WEB",contentScriptInstanceId:"old"},
    recoveryPolicy:"chatgpt-stable-pair",expectedUserBodySha256:fp.sha256,expectedUserBodyUtf8Bytes:fp.utf8Bytes};
  const inspect=()=>f.send({type:"agent.provider-recovery-pair",payload});
  visible=[u];
  assert.equal((await inspect()).code,"QUERY_RECOVERY_ASSISTANT_MISSING");
  payload.inspectPromptOnly=true;
  assert.equal((await inspect()).code,"QUERY_PROMPT_COPY_REQUIRED");
  visible=[u,u];
  assert.equal((await inspect()).code,"QUERY_RECOVERY_PAIR_AMBIGUOUS");
  delete payload.inspectPromptOnly;
  visible=[u,a];
  const challenge=await inspect();
  assert.equal(challenge.code,"QUERY_PROMPT_COPY_REQUIRED");
  payload.promptCopy={status:"CAPTURED",userMessageId:"other",witnessSha256:challenge.witnessSha256,...fp};
  assert.equal((await inspect()).ok,false);
  payload.promptCopy.userMessageId=u.id;
  const verified=await inspect();
  assert.equal(verified.promptBodySource,"PROVIDER_USER_COPY");
  const capture=()=>f.send({type:"agent.recheck",payload:{...payload,captureSavedPlainResponse:true,
    captureId:"capture",promptFingerprint:verified.promptFingerprint,expectedConversationUrl:payload.expectedUrl,assistantMessageId:a.id}});
  assert.equal((await capture()).ok,true);
  el.childNodes=[leaf("use x")];
  assert.equal((await capture()).ok,false);
});

test("ChatGPT query pair proves the full restored body across 18 DOM breaks without sending",async()=>{
  const body="x".repeat(71053)+"\nq".repeat(18);
  const text=body.replaceAll("\n","");
  const el={textContent:text,innerText:text,isConnected:true,childNodes:body.split("\n").map(line=>({
    tagName:"P",nodeType:1,childNodes:[{nodeType:3,textContent:line}]}))};
  const u={id:"user-1",role:"user",identity:{kind:"PROVIDER_STABLE",id:"user-1"},element:el,text};
  const a={id:"assistant-1",role:"assistant",identity:{kind:"PROVIDER_STABLE",id:"assistant-1"},element:{isConnected:true,text:"reply"},text:"reply"};
  const f=contentWorld({fixture:()=>({readMessages:()=>[u,a],extractAssistantResponse:node=>node.text,
    assistantCompletion:()=>"ASSISTANT_TURN_COMPLETE",submitPrompt:()=>assert.fail("must not send")})});
  const fp=await f.context.WebBridgeResponseText.utf8Fingerprint(body);
  const payload={expectedDocumentId:f.context.ChatGptBridgeContentRuntime.documentId,expectedFrameId:0,
    expectedUrl:"https://chatgpt.com/c/test",expectedConversationId:"test",userMessageId:u.id,
    userMessageIdentity:{...u.identity,provider:"CHATGPT_WEB",contentScriptInstanceId:"old"},
    recoveryPolicy:"chatgpt-stable-pair",expectedUserBodySha256:fp.sha256,expectedUserBodyUtf8Bytes:fp.utf8Bytes};
  const inspect=()=>f.send({type:"agent.provider-recovery-pair",payload});
  const match=await inspect();
  assert.equal(match.ok,true,match.code);
  assert.equal(match.promptBodySource,"MESSAGE_STRUCTURED");
  assert.equal(match.promptFingerprint.sha256,fp.sha256);
  assert.equal(match.promptFingerprint.utf8Bytes,71089);
  assert.equal(text.length,71071);
  assert.equal(match.userMessageIdentity.contentScriptInstanceId,payload.expectedDocumentId);
  const capture=()=>f.send({type:"agent.recheck",payload:{...payload,captureSavedPlainResponse:true,
    captureId:"capture",promptFingerprint:match.promptFingerprint,expectedConversationUrl:payload.expectedUrl,assistantMessageId:a.id}});
  assert.equal((await capture()).ok,true);
  el.childNodes[1].childNodes[0].textContent="z";
  assert.equal((await inspect()).code,"QUERY_PROMPT_COPY_REQUIRED");
  assert.equal((await capture()).ok,false);
});

test("saved response re-observation uses its exact associated body without Copy or page HTML",async()=>{
  const u={id:"user-1",role:"user",element:{isConnected:true},text:"question"};
  const a={id:"assistant-1",role:"assistant",element:{isConnected:true,text:"line one\nline two"},text:"line one\nline two"};
  const f=contentWorld({fixture:context=>{
    context.chrome.runtime.sendMessage=async()=>{throw new Error("No remote capture or Copy on local observation");};
    return {readMessages:()=>[u,a],extractAssistantResponse:node=>node.text,assistantCompletion:()=>"ASSISTANT_TURN_COMPLETE"};
  }});
  const payload={captureSavedPlainResponse:true,captureId:"capture-1",
    expectedDocumentId:f.context.ChatGptBridgeContentRuntime.documentId,expectedFrameId:0,
    expectedConversationUrl:"https://chatgpt.com/c/test",expectedConversationId:"test",
    userMessageId:u.id,assistantMessageId:a.id};
  const result=await f.send({type:"agent.recheck",payload});
  assert.equal(result.ok,true,result.code);
  assert.equal(result.capture.extracted,a.text);
  assert.equal(result.capture.evidenceMode,"RESPONSE_ONLY");
  assert.equal(result.capture.observation.responseTextAccess,"OBSERVED_BODY");
  const wrong=await f.send({type:"agent.recheck",payload:{...payload,assistantMessageId:"other"}});
  assert.equal(wrong.ok,false);
  assert.equal(wrong.code,"AMBIGUOUS_COMPLETION");
});

test("a registered access method may return its own observed body without a cross-method text comparison", async()=>{
  const messages=[];
  const result=await rootTurn({runtimeMessages:messages,responseAccess:async message=>{
    assert.equal(message.id,"assistant");
    assert.equal(message.role,"assistant");
    return {text:"observed by a new method\nwith its own representation",source:"CUSTOM_OBSERVATION",accessMethod:"CUSTOM_ACCESS"};
  }});
  assert.equal(result.ok,true,result.code);
  assert.equal(result.text,"observed by a new method\nwith its own representation");
  assert.equal(result.evidence.responseTextAccess,"CUSTOM_ACCESS");
  assert.equal(result.evidence.responseTextSource,"CUSTOM_OBSERVATION");
  assert.equal(messages.includes("agent.captureAssistantResponse"),false);
});
