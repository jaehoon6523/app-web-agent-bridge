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
const scripts = manifest.content_scripts[0].js.map(file => [file, fs.readFileSync(new URL('../extension/' + file, import.meta.url), 'utf8')]);
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };
const event = () => { const listeners = []; return { addListener(fn) { listeners.push(fn); }, emit(...args) { for (const fn of listeners) fn(...args); } }; };

function contentWorld({ active = false, fixture } = {}) {
  const listeners = [], window = {}; window.top = window;
  const context = vm.createContext({ URL, crypto, TextEncoder, window, location: { href: 'https://chatgpt.com/c/test' },
    document: { title: 'Fixture' }, AbortController, AbortSignal, DOMException, setTimeout, clearTimeout,
    MutationObserver: class { observe() {} disconnect() {} },
    console: { info() {} }, chrome: { runtime: { getManifest: () => manifest,
      sendMessage: async () => {}, onMessage: { addListener(fn) { listeners.push(fn); } } } } });
  for (const [file, source] of scripts) {
    if ((active || fixture) && file === 'content.js') {
      const provider = { provider: 'CHATGPT_WEB', rootUrl: 'https://chatgpt.com/', assertContract() {},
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
  changedRenderedBody = false } = {}) {
  const root = 'https://chatgpt.com/', url = root + 'c/new-turn', wrongUrl = root + 'c/other';
  const literal = 'Review the Diff unchanged.\n--- Git Diff 시작 ---\n+Use `status` for the result.\n--- Git Diff 끝 ---';
  const text = fenced ? '다음 코드 블록의 검토 요청에 답하세요.\n\n```text\n' + literal + '\n```'
    : '[controller_message_id:delivery]\n[run_id:run]\nFixture';
  const bytes = new TextEncoder().encode("fixture diff");
  const sha256 = attached ? Buffer.from(await crypto.subtle.digest("SHA-256", bytes)).toString("hex") : null;
  const attachment = attached ? {fileName:"review.diff",mimeType:"text/x-diff",utf8Bytes:bytes.length,sha256} : undefined;
  let clicks = 0, gaps = 0, expansions = 0, expansionChecks = 0;
  const f = contentWorld({ fixture: context => {
    context.location.href = root;
    if (attached) context.fetch = async () => ({ok:true, arrayBuffer:async () => bytes.buffer});
    return {
      conversationIdFromUrl: value => value === root ? null : value.split('/').at(-1),
      readConversationIdentity: () => ({ conversationUrl: context.location.href,
        conversationId: context.location.href === root ? null : context.location.href.split('/').at(-1) }),
      submitPrompt: (_text, _signal, {observe}) => {
        if (attached) observe({type:"COMPOSER_INSPECTED", evidence:{composerBodyMatches:true}});
        clicks++;
        context.location.href = url;
      },
      inspectPageState: () => {
        if (clicks && (gaps++ === 0 || persistentGap)) {
          if (wrongConversation) context.location.href = wrongUrl;
          return { status: 'UI_CONTRACT_CHANGED', composerPresent: false };
        }
        return { status: 'READY', composerPresent: true };
      },
      readMessages: () => clicks ? [
        { id: 'user', role: 'user', text: wrongUser ? 'Different prompt'
          : collapsed && !expansions ? 'Rendered preview…' : plainText ? 'Rendered preview' : text,
          element: { textContent: attached ? text.replaceAll('\n', '') : wrongUser ? 'Different prompt'
            : collapsed && !expansions ? text.slice(0, 31) + '…' : fenced ? 'text\n' + literal : text,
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
      findSendControl: () => ({ state: 'CONFIRMED_EMPTY_COMPOSER' }),
    };
  } });
  const result = await f.send({ type: 'agent.prompt', requestId: 'delivery', payload: {
    expectedDocumentId: f.context.ChatGptBridgeContentRuntime.documentId, expectedFrameId: 0,
    expectedConversationUrl: root, expectedConversationId: null,
    controllerMessageId: 'delivery', runId: 'run', text, plainText, attachment, timeoutMs: 4000, stableMs: 1000,
  } });
  assert.equal(clicks, 1);
  assert.equal(expansions, collapsed && !wrongUser ? 1 : 0);
  return result;
}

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
  const source = fs.readFileSync(new URL('../extension/background.js', import.meta.url), 'utf8');
  const messages = [], updates = [];
  const errors = [
    Object.assign(new Error('private detail must not be recorded'), { code:'ROOT_TAB_CREATE_FAILED', details:{ stage:'CREATE' } }),
    new Error('private detail must not be recorded'),
  ];
  const gate = createActiveTurnGate();
  const context = vm.createContext({ bridgeLog() {}, turnGate:gate, lastError:null,
    prepareBoundSession:async () => { throw errors.shift(); }, rebindSession:async () => { throw new Error('unexpected'); },
    store:{ update:async patch => updates.push(patch), read:async () => ({}) }, broadcastPopupState() {},
    diagnosticError:error => `${error.code}:${error.details.stage}`,
    errorPayload:error => ({ code:error.code ?? 'WEB_EXTENSION_ERROR', message:'safe summary', details:error.details ?? null }),
    send:message => messages.push(message), deliveryDetails:async () => ({}) });
  vm.runInContext(source.slice(source.indexOf('async function handlePrepare('), source.indexOf('async function handleDeliveryAcknowledgement(')), context);
  await context.handlePrepare({ requestId:'structured', payload:{} }, false);
  await context.handlePrepare({ requestId:'unclassified', payload:{} }, false);
  assert.deepEqual(messages.map(message => [message.payload.code, message.payload.details.stage]), [
    ['ROOT_TAB_CREATE_FAILED', 'CREATE'], ['WEB_EXTENSION_ERROR', 'SESSION_PREPARATION'],
  ]);
  assert.doesNotMatch(JSON.stringify(messages), /private detail must not be recorded/u);
  assert.equal(updates.every(update => typeof update.bindingError === 'string'), true);
  assert.equal(gate.active, false);
});

test('concurrent session preparation cannot race a prompt or change another pending binding', async () => {
  const pending = deferred(), messages = [], gate = createActiveTurnGate();
  const background = fs.readFileSync(new URL('../extension/background.js', import.meta.url), 'utf8');
  const context = vm.createContext({ bridgeLog() {}, turnGate: gate, lastError: null,
    prepareBoundSession: async () => pending.promise, rebindSession: async () => pending.promise,
    store: { update: async () => {}, read: async () => ({ currentDeliveryId: 'old' }) },
    broadcastPopupState() {}, diagnosticError: error => error.code,
    errorPayload: error => ({ code: error.code }), send: message => messages.push(message),
    deliveryDetails: async () => ({ currentDeliveryId: 'old' }) });
  vm.runInContext(background.slice(background.indexOf('async function handlePrepare('), background.indexOf('async function handleDeliveryAcknowledgement(')), context);
  const first = context.handlePrepare({ requestId: 'first', payload: {} }, false);
  assert.equal(gate.active, true); assert.throws(() => gate.reserve('prompt'), { code: 'WEB_SESSION_BUSY' });
  await context.handlePrepare({ requestId: 'second', payload: {} }, false);
  assert.equal(messages[0].payload.code, 'WEB_SESSION_BUSY'); assert.equal(gate.activeRequestId, 'first');
  pending.resolve({ sessionId: 's', runId: 'r' }); await first;
  assert.equal(messages[1].type, 'web.session.ready'); assert.equal(gate.active, false);
});
