import { preparePageRuntime } from "./page-runtime-fixture.mjs";
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import vm from 'node:vm';
import { createReconnectController } from '../extension/runtime/reconnect.js';

function fixture({ generic = false, voice = false, send = true, duplicate = false,
  editors = 1, known = false, excluded = false, koreanVoice = false, draft = '', attachment = false,
  documentFocus = true, visibilityState = 'visible', noForm = false, attachmentPlaceholder = false,
  domOnlyText = '' } = {}) {
  let provider, activeElement, selectedElement; const controls = [], fields = [], edits = [];
  class HTMLElement {
    disabled = false; hidden = false; removed = false; textContent = ''; tagName = 'DIV';
    nodeType = 1;
    get isConnected() { return !this.removed; }
    get childNodes() { return this.fixtureNodes ?? (this.textContent ? [{nodeType:3,data:this.textContent}] : []); }
    set childNodes(nodes) { this.fixtureNodes = nodes; }
    getBoundingClientRect() { return { width:500, height:40 }; }
    get innerText() { return this.textContent; }
    getAttribute(name) { return this.attributes?.[name] ?? null; }
    focus() { activeElement = this; this.focused = true; if (this.onFocusText !== undefined) this.textContent = this.onFocusText; } dispatchEvent() {}
    matches(selector) { return selector === "[contenteditable='true'][role='textbox']" || (selector === "input[type='file']" && this.tagName === 'INPUT'); }
    closest(selector) {
      if (selector.includes("[role='dialog']")) return excluded ? {} : null;
      if (selector.includes("#composer")) return known ? form : null;
      if (selector === 'form') return noForm ? null : form;
      if (selector.includes("[role='main']")) return form;
      return null;
    }
  }
  const form = { querySelectorAll(selector) { const candidates = selector.split(', '); return controls.filter(control => !control.removed && control.selectors.some(value => candidates.includes(value))); } };
  function control(selectors) {
    const item = new HTMLElement(); item.selectors = selectors; item.clicks = 0;
    item.click = () => { item.clicks++; }; controls.push(item); return item;
  }
  if (generic) control(["form button[type='submit']"]);
  if (voice) control(["button[aria-label='Start voice input']"]);
  if (koreanVoice) {
    for (const label of ["파일 등 추가", "ChatGPT 모델 선택", "음성 입력", "음성 대화 시작", "프로젝트 선택", "파일", "플러그인"])
      control([`button[aria-label='${label}']`]);
  }
  if (send) control(["button[data-testid='send-button']", "button[aria-label='Send prompt']"]);
  if (duplicate) control(["button[aria-label='Send message']"]);
  if (attachment) control([attachment === 'file' ? "input[type='file']" : "button[aria-label*='remove' i]"]);
  if (attachment === 'file') { controls.at(-1).tagName = 'INPUT'; controls.at(-1).files = [{}]; }
  if (attachmentPlaceholder) control(["[data-testid*='attachment' i]"]);
  for (let i = 0; i < editors; i++) {
    const item = new HTMLElement(); item.attributes = { role:'textbox', contenteditable:'true' };
    if (i === 0) item.textContent = draft;
    if (i === 0 && domOnlyText) {
      item.textContent = domOnlyText;
      Object.defineProperty(item, 'innerText', { get:() => '' });
    }
    fields.push(item);
  }
  const context = vm.createContext({ URL, location:{ href:'https://chatgpt.com/' }, HTMLElement,
    HTMLTextAreaElement:class extends HTMLElement {}, HTMLInputElement:class extends HTMLElement {},
    InputEvent:class {}, Event:class {}, DOMException, AbortController,
    getComputedStyle:element => ({ display:element.hidden ? 'none' : 'block', visibility:'visible' }),
    setTimeout:(fn, delay) => setTimeout(fn, Math.min(delay, 10)), clearTimeout,
    document:{ title:'', body:{ innerText:'' },
      ...(documentFocus === null ? {} : { hasFocus:() => documentFocus }),
      ...(visibilityState === undefined ? {} : { visibilityState }),
      querySelectorAll(selector) {
        if (["[contenteditable='true'][role='textbox']", "[contenteditable='true']", "[role='textbox']"].includes(selector)) return fields.filter(field => !field.removed);
        return form.querySelectorAll(selector);
      }, get activeElement() { return activeElement; },
      createRange:() => ({ selectNodeContents(element) { selectedElement = element; } }),
      execCommand(command) {
        if (command !== 'delete' || selectedElement !== activeElement) return false;
        edits.push(selectedElement.textContent);
        selectedElement.textContent = '';
        return true;
      } },
    window:{ getSelection:() => ({ removeAllRanges() {}, addRange() {} }) },
    ChatGptBridgeResponseText:{ elementText:element => element.innerText,
      utf8Fingerprint:async text => ({ sha256:createHash('sha256').update(text).digest('hex'), utf8Bytes:Buffer.byteLength(text) }) },
    WebBridgePageProviders:{ provider:() => provider, register:value => { provider = value; } }, console:{ warn() {} } });
  preparePageRuntime(context);
  const base = new URL('../extension/', import.meta.url);
  for (const file of ['selectors/selector-version.js', 'selectors/composer-selectors.js', 'selectors/send-button-selectors.js',
    'selectors/stop-button-selectors.js', 'selectors/message-selectors.js', 'runtime/providers/chatgpt-page.js']) {
    vm.runInContext(fs.readFileSync(new URL(file, base), 'utf8'), context);
  }
  return { provider, controls, fields, edits, context };
}

for (const variant of ["exact","empty","edited","attachment","wrong hash","late edit","late guard","late observer"]) {
  test("restored query never rewrites composer: " + variant, async () => {
    const text = "Bridge\n\uAC80\uD1A0 " + "x".repeat(71089 - Buffer.byteLength("Bridge\n\uAC80\uD1A0 "));
    const draft = variant === "empty" ? "" : variant === "edited" ? text + "!" : text;
    const f = fixture({draft, attachment:variant === "attachment" ? "file" : false});
    let current = draft, changed = false, observedAt = 1234;
    Object.defineProperty(f.fields[0],"textContent",{get:()=>current,set:()=>assert.fail("unexpected write")});
    f.context.BridgeComposerEditGuard = {check:()=>changed ? "EDITED" : null,diagnostics:()=>({observedAt})};
    const reuseDraft = {sha256:createHash("sha256").update(variant === "wrong hash" ? "x" : text).digest("hex"),
      utf8Bytes:Buffer.byteLength(text),observedAt};
    const sending = f.provider.submitPrompt(text,new AbortController().signal,{reuseDraft,observe:event=>{
      if (event?.type !== "COMPOSER_INSPECTED") return;
      if (variant === "late edit") current += "!";
      if (variant === "late guard") changed = true;
      if (variant === "late observer") observedAt++;
    }});
    if (variant === "exact") await sending;
    else await assert.rejects(sending,{code:"QUERY_RESTORED_DRAFT_UNVERIFIED"});
    assert.equal(f.controls[0].clicks,variant === "exact" ? 1 : 0);
    assert.deepEqual(f.edits,[]);
    assert.equal(f.fields[0].focused,undefined);
  });
}

test('explicit clear uses the browser edit on one composer and never clicks Send', () => {
  const f = fixture({ draft:'user draft' });
  f.provider.clearComposerDraft();
  assert.equal(f.provider.detectComposer().empty, true);
  assert.deepEqual(f.edits, ['user draft']);
  assert.ok(f.controls.every(control => control.clicks === 0));
});

test('explicit clear preserves text when an attachment is present', () => {
  const f = fixture({ draft:'user draft', attachment:'file' });
  assert.throws(() => f.provider.clearComposerDraft(), { code:'COMPOSER_CLEAR_UNSAFE' });
  assert.equal(f.fields[0].textContent, 'user draft');
  assert.deepEqual(f.edits, []);
});

test('verified draft cleanup checks exact bytes again after focusing and preserves altered drafts', async () => {
  const draft = 'Bridge draft\nsecond line';
  const identity = {sha256:createHash('sha256').update(draft).digest('hex'),utf8Bytes:Buffer.byteLength(draft)};
  const match = fixture({draft});
  await match.provider.clearVerifiedComposerDraft(identity, () => {});
  assert.deepEqual(match.edits,[draft]);
  assert.ok(match.controls.every(control => control.clicks === 0));
  for (const [input, focusText] of [[draft+'!',undefined],[draft,'replacement after focus']]) {
    const drift = fixture({draft:input});
    drift.fields[0].onFocusText = focusText;
    await assert.rejects(drift.provider.clearVerifiedComposerDraft(identity, () => {}), {code:'COMPOSER_DRAFT_CHANGED'});
    assert.deepEqual(drift.edits,[]);
    assert.equal(drift.fields[0].textContent,focusText ?? input);
  }
});

test('a matching restored draft is preserved after trusted re-entry or when monitoring started late', async () => {
  const draft = "Restored draft";
  const expected = {sha256:createHash("sha256").update(draft).digest("hex"),utf8Bytes:Buffer.byteLength(draft)};
  const source = fs.readFileSync(new URL("../extension/runtime/composer-edit-guard.js", import.meta.url), "utf8");
  for (const variant of ["untouched","unrelated","startup","sidebar","nested","reentered","replaced","ancestor","swapped","earlyDraft","late"]) {
    const f = fixture({draft});
    const events = new Map(), records = [];
    const body = f.context.document.body;
    f.context.document.body = null;
    f.context.document.readyState = variant === "late" ? "complete" : "loading";
    f.context.document.addEventListener = (type, listener) => events.set(type,listener);
    f.context.MutationObserver = class {
      observe() {}
      takeRecords() { return records.splice(0); }
    };
    vm.runInContext(source, f.context);
    f.context.document.body = body;
    if (variant === "unrelated") {
      events.get("click")?.({isTrusted:true,target:{tagName:"BUTTON"}});
      events.get("keydown")?.({isTrusted:true,key:"ArrowLeft"});
    }
    if (variant === "reentered") events.get("beforeinput")({isTrusted:true});
    const other = {tagName:"TEXTAREA", matches:() => true, value:""};
    if (variant === "startup") records.push({removedNodes:[other]});
    if (variant === "earlyDraft") records.push({removedNodes:[{...other,id:"prompt-textarea",value:draft}]});
    if (variant !== "late") f.provider.inspectPromptInput();
    if (variant === "sidebar") records.push({removedNodes:[other]});
    if (variant === "nested") records.push({removedNodes:[{querySelector:() => other}]});
    if (variant === "replaced") records.push({removedNodes:[f.fields[0]]});
    if (variant === "ancestor") records.push({removedNodes:[{contains:node => node === f.fields[0]}]});
    if (variant === "swapped") f.fields[0] = Object.assign(Object.create(Object.getPrototypeOf(f.fields[0])),f.fields[0]);
    const operation = f.provider.clearVerifiedComposerDraft(expected, () => {}, {requireUntouched:true});
    const history = f.context.BridgeComposerEditGuard?.diagnostics();
    if (history) {
      const reasons = {replaced:"EDITOR_REMOVED",ancestor:"ANCESTOR_REMOVED",swapped:"EDITOR_SWITCHED",earlyDraft:"EARLY_DRAFT_REMOVED"};
      assert.equal(history.reason, reasons[variant] ?? null, variant);
      assert.equal(Number.isSafeInteger(history.observedAt),true);
      assert.equal(Number.isSafeInteger(history.changedAt),Boolean(history.reason));
      assert.equal(history.ignoredBefore,Number(variant === "startup"));
      assert.equal(history.ignoredAfter,Number(["sidebar","nested"].includes(variant)));
    }
    if (["untouched","unrelated","startup","sidebar","nested"].includes(variant)) {
      await operation;
      assert.deepEqual(f.edits,[draft]);
    } else {
      const code = {reentered:"COMPOSER_USER_EDITED",late:"COMPOSER_EDIT_HISTORY_UNCONFIRMED"}[variant] ?? "COMPOSER_EDITOR_CHANGED";
      await assert.rejects(operation,{code});
      assert.deepEqual(f.edits,[]);
      assert.equal(f.fields[0].textContent,draft);
    }
  }
});

test('fallback dispatch selects one explicit send control and deduplicates selector aliases', async () => {
  const f = fixture({ generic:true, voice:true });
  assert.equal(f.provider.detectComposer().present, true);
  assert.equal(f.provider.findSendControl().state, 'ENABLED');
  await f.provider.submitPrompt('Fixture prompt', new AbortController().signal);
  assert.deepEqual(f.controls.map(control => control.clicks), [0, 0, 1]);
});

test('ChatGPT submission preserves a nonempty draft and does not send', async () => {
  const f = fixture({ draft:'user draft' });
  await assert.rejects(f.provider.submitPrompt('Bridge prompt', new AbortController().signal), { code:'COMPOSER_NOT_EMPTY' });
  assert.equal(f.fields[0].textContent, 'user draft');
  assert.equal(f.controls[0].clicks, 0);
});

test('ChatGPT submission distinguishes DOM-only helper text without exposing it', async () => {
  const f = fixture({ domOnlyText:'hidden helper text' });
  let error;
  try { await f.provider.submitPrompt('Bridge prompt', new AbortController().signal); }
  catch (caught) { error = caught; }
  assert.equal(error?.code, 'COMPOSER_NOT_EMPTY');
  assert.equal(error?.evidence?.composerState, 'DOM_ONLY_TEXT');
  assert.equal(error?.evidence?.composerVisibleTextPresent, false);
  assert.equal(error?.evidence?.composerDomTextPresent, true);
  assert.equal(JSON.stringify(error?.evidence).includes('hidden helper text'), false);
  const projectionContext = vm.createContext({});
  vm.runInContext(fs.readFileSync(new URL('../extension/runtime/diagnostic-projection.js', import.meta.url), 'utf8'), projectionContext);
  const projected = projectionContext.WebBridgeDiagnosticProjection.projectDiagnostics({ code:error.code, evidence:error.evidence });
  assert.equal(projected.evidence.composerState, 'DOM_ONLY_TEXT');
  assert.equal(projected.evidence.composerVisibleTextPresent, false);
  assert.equal(projected.evidence.composerDomTextPresent, true);
  assert.equal(JSON.stringify(projected).includes('hidden helper text'), false);
  assert.equal(f.fields[0].textContent, 'hidden helper text');
  assert.equal(f.controls[0].clicks, 0);
});

test('read-only composer inspection reports DOM-only text as a category without content', () => {
  const f = fixture({ domOnlyText:'hidden helper text' });
  const page = f.provider.inspectPageState({ includeDiagnostics:true });
  assert.equal(page.status, 'READY');
  assert.equal(page.composerPresent, true);
  assert.equal(page.composerEmpty, false);
  assert.equal(page.composerState, 'DOM_ONLY_TEXT');
  assert.equal(page.composerVisibleTextPresent, false);
  assert.equal(page.composerDomTextPresent, true);
  assert.equal(JSON.stringify(page).includes('hidden helper text'), false);
  const projectionContext = vm.createContext({});
  vm.runInContext(fs.readFileSync(new URL('../extension/runtime/diagnostic-projection.js', import.meta.url), 'utf8'), projectionContext);
  const projected = projectionContext.WebBridgeDiagnosticProjection.projectDiagnostics(page);
  assert.equal(projected.composerState, 'DOM_ONLY_TEXT');
  assert.equal(projected.composerVisibleTextPresent, false);
  assert.equal(projected.composerDomTextPresent, true);
  assert.equal(JSON.stringify(projected).includes('hidden helper text'), false);
});

test("transient post-input focus loss never retypes, clicks twice or sends changed input", async () => {
  for (const mode of ["returns","lost","edit"]) {
    const f = fixture();
    let polls = 0;
    f.context.document.hasFocus = () => {
      if (!f.fields[0].textContent) return true;
      if (++polls === 2 && mode === "edit") f.fields[0].textContent = "changed";
      return mode !== "lost" && polls > 2;
    };
    const operation = f.provider.submitPrompt("prompt",new AbortController().signal);
    if (mode === "returns") await operation;
    else await assert.rejects(operation,{code:mode === "edit" ? "UI_CONTRACT_CHANGED" : "DOCUMENT_NOT_FOCUSED"});
    assert.equal(f.fields[0].textContent,mode === "edit" ? "changed" : "prompt");
    assert.equal(f.controls[0].clicks,Number(mode === "returns"));
  }
});

test('ChatGPT submission does not modify or send without positive visible focus evidence', async () => {
  for (const state of [{ documentFocus:false }, { documentFocus:null }, { visibilityState:'hidden' }]) {
    const f = fixture(state);
    await assert.rejects(f.provider.submitPrompt('Bridge prompt', new AbortController().signal), { code:'DOCUMENT_NOT_FOCUSED' });
    assert.equal(f.fields[0].textContent, '');
    assert.equal(f.controls[0].clicks, 0);
  }
});

test('ChatGPT submission fails closed if it cannot inspect the composer form', async () => {
  const f = fixture({ noForm:true, known:true });
  await assert.rejects(f.provider.submitPrompt('Bridge prompt', new AbortController().signal), { code:'COMPOSER_STATE_UNVERIFIABLE' });
  assert.equal(f.fields[0].textContent, '');
  assert.equal(f.controls[0].clicks, 0);
});

test('ChatGPT submission preserves an existing attachment and does not send', async () => {
  const f = fixture({ attachment:true });
  await assert.rejects(f.provider.submitPrompt('Bridge prompt', new AbortController().signal), { code:'COMPOSER_HAS_ATTACHMENT' });
  assert.equal(f.controls.at(-1).clicks, 0);
});

test('ChatGPT submission preserves a selected file input and does not send', async () => {
  const f = fixture({ attachment:'file' });
  await assert.rejects(f.provider.submitPrompt('Bridge prompt', new AbortController().signal), { code:'COMPOSER_HAS_ATTACHMENT' });
  assert.equal(f.controls[0].clicks, 0);
});

test('empty attachment placeholder does not block a verified empty composer', async () => {
  const f = fixture({ attachmentPlaceholder:true });
  await f.provider.submitPrompt('Bridge prompt', new AbortController().signal);
  assert.equal(f.controls[0].clicks, 1);
});

const textNode = data => ({ nodeType:3, data });
const paragraph = (data, tagName = 'P') => ({ tagName, childNodes:[textNode(data)] });

test('ProseMirror paragraph boundaries preserve the prompt without accepting changed text', async () => {
  for (const changed of [false, true]) {
    const f = fixture();
    const field = f.fields[0];
    const prompt = 'First line\n\nLast line';
    field.classList = { contains: name => name === 'ProseMirror' };
    field.childNodes = ['First line', '', changed ? 'Changed line' : 'Last line'].map(line => paragraph(line));
    Object.defineProperty(field, 'innerText', { get: () => field.focused ? 'First line\n\n\n\nLast line' : '' });
    const send = f.provider.submitPrompt(prompt, new AbortController().signal);
    if (changed) await assert.rejects(send, { code:'MESSAGE_SEND_FAILED' });
    else await send;
    assert.equal(f.controls[0].clicks, changed ? 0 : 1);
  }
});

test('ProseMirror can recover the exact text from Chromium text and div lines', async () => {
  const f = fixture();
  const field = f.fields[0];
  field.classList = { contains:name => name === 'ProseMirror' };
  field.childNodes = [
    textNode('First line'),
    paragraph('', 'DIV'),
    paragraph('Last line', 'DIV'),
  ];
  Object.defineProperty(field, 'innerText', { get:() => field.focused ? 'First line\n\n\nLast line' : '' });
  await f.provider.submitPrompt('First line\n\nLast line', new AbortController().signal);
  assert.equal(f.controls[0].clicks, 1);

  field.childNodes[2] = paragraph('Lost line', 'DIV');
  field.focused = false;
  field.textContent = '';
  await assert.rejects(f.provider.submitPrompt('First line\n\nLast line', new AbortController().signal), error => {
    assert.equal(error.code, 'MESSAGE_SEND_FAILED');
    assert.deepEqual({ ...error.evidence }, { reason:'COMPOSER_TEXT_MISMATCH',
      dispatchStatus:'NOT_DISPATCHED', expectedTextLength:21, observedTextLength:21, firstDifferenceOffset:13 });
    return true;
  });
  assert.equal(f.controls[0].clicks, 1);
});

test('composer verifies exact DOM text when linked URLs differ in rendered text', async () => {
  const f = fixture();
  const field = f.fields[0];
  const prompt = 'See https://chatgpt.com/\nNext line';
  field.classList = { contains:name => name === 'ProseMirror' };
  field.childNodes = [
    paragraph('See https://chatgpt.com/'),
    paragraph('Next line'),
  ];
  Object.defineProperty(field, 'innerText', { get:() => field.focused ? 'See \nhttps://chatgpt.com/\n\nNext line' : '' });
  await f.provider.submitPrompt(prompt, new AbortController().signal);
  assert.equal(f.controls[0].clicks, 1);
  field.focused = false;
  field.textContent = '';
  field.childNodes[0] = paragraph('See https://example.test/');
  await assert.rejects(f.provider.submitPrompt(prompt, new AbortController().signal), { code:'MESSAGE_SEND_FAILED' });
  assert.equal(f.controls[0].clicks, 1);
});

test('only line ending encoding may change before dispatch', async () => {
  for (const lines of [['First', 'Last'], ['First', '', 'Last'], ['First', 'Last', ''], ['First', 'Lest']]) {
    const f = fixture();
    const field = f.fields[0];
    field.classList = { contains:name => name === 'ProseMirror' };
    field.childNodes = lines.map(line => paragraph(line));
    Object.defineProperty(field, 'innerText', { get:() => field.focused ? 'First\nLast' : '' });
    const send = f.provider.submitPrompt('First\r\nLast', new AbortController().signal);
    if (lines[1] === 'Last' && lines.length === 2) {
      await send;
      assert.equal(f.controls[0].clicks, 1);
    } else {
      await assert.rejects(send, { code:'MESSAGE_SEND_FAILED' });
      assert.equal(f.controls[0].clicks, 0);
    }
  }
});

test('composer evidence records the exact pre-click body and is emitted before dispatch', async () => {
  const f = fixture();
  const prompt = 'A prompt with `code` and https://chatgpt.com/';
  const events = [];
  await f.provider.submitPrompt(prompt, new AbortController().signal, { observe:event => events.push(event) });
  const inspected = events.find(event => event?.type === 'COMPOSER_INSPECTED');
  assert.equal(inspected.evidence.expectedBodySha256, createHash('sha256').update(prompt).digest('hex'));
  assert.equal(inspected.evidence.composerBodySha256, inspected.evidence.expectedBodySha256);
  assert.equal(inspected.evidence.expectedBodyUtf8Bytes, Buffer.byteLength(prompt));
  assert.equal(inspected.evidence.composerBodyMatches, true);
  assert.ok(events.indexOf(inspected) < events.indexOf('SEND_ATTEMPTED'));
});

for (const known of [false, true]) {
  test(`voice plus generic submit never authorizes dispatch (known container: ${known})`, async () => {
    const f = fixture({ generic:true, voice:true, send:false, known });
    assert.equal(f.provider.detectComposer().present, true);
    f.fields[0].textContent = 'Fixture prompt';
    assert.equal(f.provider.findSendControl().state, 'UNKNOWN');
    f.fields[0].textContent = '';
    f.fields[0].onFocusText = 'Fixture prompt';
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 60);
    try { await assert.rejects(f.provider.submitPrompt('Fixture prompt', controller.signal), { name:'AbortError' }); }
    finally { clearTimeout(timeout); }
    assert.ok(f.controls.every(control => control.clicks === 0));
  });
}

test('generic submit alone and multiple editors do not identify a fallback composer', () => {
  assert.equal(fixture({ generic:true, send:false }).provider.detectComposer().present, false);
  assert.equal(fixture({ editors:2 }).provider.detectComposer().present, false);
  assert.equal(fixture({ excluded:true }).provider.detectComposer().present, false);
});

test('observed Korean dictation form identifies an editor without authorizing dispatch', async () => {
  const f = fixture({ koreanVoice:true, send:false });
  assert.equal(f.provider.detectComposer().present, true);
  assert.equal(f.provider.inspectPageState({ includeDiagnostics:true }).diagnostics.composerFallback.eligible, 1);
  assert.equal(f.provider.findSendControl().state, 'CONFIRMED_EMPTY_COMPOSER');
  f.fields[0].textContent = 'Fixture prompt';
  assert.equal(f.provider.findSendControl().state, 'UNKNOWN');
  f.fields[0].textContent = '';
  f.fields[0].onFocusText = 'Fixture prompt';
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 60);
  try { await assert.rejects(f.provider.submitPrompt('Fixture prompt', controller.signal), { name:'AbortError' }); }
  finally { clearTimeout(timeout); }
  assert.ok(f.controls.every(control => control.clicks === 0));
});

test('Korean dictation still requires visible controls and one nonexcluded editor', () => {
  const f = fixture({ koreanVoice:true, send:false });
  f.controls.find(control => control.selectors.includes("button[aria-label='음성 입력']")).hidden = true;
  assert.equal(f.provider.detectComposer().present, false);
  assert.equal(fixture({ koreanVoice:true, send:false, excluded:true }).provider.detectComposer().present, false);
  assert.equal(fixture({ koreanVoice:true, send:false, editors:2 }).provider.detectComposer().present, false);
});

test('two distinct explicit send controls remain unknown instead of selecting the first', () => {
  const f = fixture({ duplicate:true }); f.fields[0].textContent = 'Fixture prompt';
  assert.equal(f.provider.findSendControl().state, 'UNKNOWN');
  assert.ok(f.controls.every(control => control.clicks === 0));
});

for (const change of ['replace-editor', 'disable-send', 'hide-send', 'add-send']) {
  test(`dispatch rechecks the same editor and unique enabled control after ${change}`, async () => {
    const f = fixture(); let checks = 0;
    await assert.rejects(f.provider.submitPrompt('Fixture prompt', new AbortController().signal, {
      assertCanMutate() {
        if (++checks !== 2) return;
        if (change === 'replace-editor') f.fields[0].removed = true;
        if (change === 'disable-send') f.controls[0].disabled = true;
        if (change === 'hide-send') f.controls[0].hidden = true;
        if (change === 'add-send') f.controls.push(Object.assign(Object.create(Object.getPrototypeOf(f.controls[0])),
          f.controls[0], { selectors:["button[aria-label='Send message']"] }));
      },
    }), { code:'UI_CONTRACT_CHANGED' });
    assert.ok(f.controls.every(control => control.clicks === 0));
  });
}

test('4409 cancels scheduled retries until an explicit request', async () => {
  let callback = null, connections = 0;
  const controller = createReconnectController({ connect:async () => { connections++; }, connected:() => false,
    onError() { throw new Error('Unexpected retry'); }, setTimer:fn => { callback = fn; return 1; }, clearTimer:() => { callback = null; } });
  controller.schedule(4001); assert.ok(callback);
  controller.schedule(4409); assert.equal(callback, null);
  controller.schedule(0); assert.equal(callback, null); assert.equal(connections, 0);
  controller.requested(); controller.schedule(0); assert.ok(callback); await callback(); assert.equal(connections, 1);
});

test('late retry failure does not restart reconnect after 4409', async () => {
  let callback, reject;
  const controller = createReconnectController({ connect:() => new Promise((_, failure) => { reject = failure; }),
    connected:() => false, onError() { throw new Error('Must retain rejection diagnostic'); },
    setTimer:fn => { callback = fn; return 1; }, clearTimer:() => { callback = null; } });
  controller.schedule(4001); const scheduled = callback; callback = null;
  const pending = scheduled(); controller.schedule(4409);
  reject(new Error('Late failure')); await pending; assert.equal(callback, null);
});
