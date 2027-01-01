import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";
import vm from "node:vm";
import {readFileSync} from "node:fs";
import { createHash, webcrypto } from "node:crypto";
import {Element, fixtureMessage} from "./helpers/aud14-dom.js";
import { captureAssistantResponseCopy, captureChatGPTAttachmentDownload, inspectMessageDom, inspectPlainPromptCopy, inspectPlainPromptDom,
  replyToMessageDomInspection } from "../extension/runtime/message-dom-inspection.js";
import { collectMessageDomInspection, validateMessageDomRequest } from "../src/orchestration/message-dom-inspection.js";

const request = { tabId:7, conversationUrl:"https://chatgpt.com/c/11111111-1111-1111-1111-111111111111",
  controllerMessageId:"delivery_22222222-2222-2222-2222-222222222222", runId:"prep_33333333-3333-3333-3333-333333333333" };
const controller = `[controller_message_id:${request.controllerMessageId}]`;
const run = `[run_id:${request.runId}]`;
const primary = "[data-message-author-role]", fallback = "[data-chatgpt-search-unit-key]";
function message(role, text, attributes = {}) {
  const m = fixtureMessage(role || "user", text, {heading:!!role,explicit:!!role});
  Object.assign(m.node.attrs, attributes);
  return m.node;
}
function observe(nodes, selector = primary) {
  return JSON.parse(JSON.stringify(vm.runInNewContext(`(${inspectMessageDom.toString()})(request)`, {
    request, location:{href:request.conversationUrl}, document:{querySelectorAll:s => s === selector ? nodes : []} })));
}

test("provider response copy capture preserves Markdown bytes and swallows clipboard writes", async () => {
  const messageId="assistant-1", exact="  # heading\n\n```js\nconst x = 1;\n```\n";
  let externalWrites=0;
  const clipboard={ writeText:async()=>{externalWrites++;}, write:async()=>{externalWrites++;} };
  const button={ type:"button", disabled:false, getAttribute:key=>key==="data-testid"?"copy-turn-action-button":null,
    click(){ void clipboard.writeText(exact); } };
  const scope={ isConnected:true, querySelector:()=>null, querySelectorAll:selector=>selector==="button"?[button]:[] };
  const assistant={ id:"", getAttribute:key=>({"data-message-id":messageId,"data-message-author-role":"assistant"})[key]??null,
    matches:()=>false, querySelector:()=>null, closest:()=>scope };
  const resultPromise=vm.runInNewContext(`(${captureAssistantResponseCopy.toString()})(request, expectedUrl)`, {
    request:{assistantMessageId:messageId}, expectedUrl:request.conversationUrl,
    location:{href:request.conversationUrl}, document:{querySelectorAll:selector=>selector==="button[data-testid='stop-button'], button[aria-label='Stop generating'], button[aria-label*='Stop'], button[aria-label*='중지']"?[]:[assistant]}, navigator:{clipboard},
    TextEncoder, crypto:webcrypto, setTimeout, clearTimeout,
  });
  const result=await resultPromise;
  assert.equal(result.status,"CAPTURED");
  assert.equal(result.source,"PROVIDER_COPY_BUTTON");
  assert.equal(result.body,exact);
  assert.equal(result.utf8Bytes,Buffer.byteLength(exact));
  assert.equal(result.sha256,createHash("sha256").update(exact).digest("hex"));
  assert.equal(externalWrites,0);
});

test("plain recovery hashes the exact submitted user message and never returns the body", async () => {
  const userMessageId = "44444444-4444-4444-4444-444444444444";
  const diff = "+ use `literal`\n+--- Git Diff 시작 ---\n+--- Git Diff 끝 ---\n";
  const text = "private message\n--- Git Diff 시작 ---\n" + diff + "--- Git Diff 끝 ---";
  const element = { getAttribute: key => ({ "data-message-id":userMessageId, "data-message-author-role":"user" })[key],
    querySelector: () => ({ querySelectorAll: () => [{textContent:text}] }) };
  const observation = await vm.runInNewContext(`(${inspectPlainPromptDom.toString()})(target)`, {
    target:{ ...request, userMessageId }, location:{ href:request.conversationUrl },
    document:{ querySelectorAll:() => [element] }, TextEncoder, crypto:webcrypto,
  });
  assert.equal(observation.result, "FOUND");
  const changed = await vm.runInNewContext(`(${inspectPlainPromptDom.toString()})(target, tabUrl)`, {
    target:{ ...request, userMessageId }, tabUrl:request.conversationUrl + "?before=1",
    location:{ href:request.conversationUrl + "?after=1" },
    document:{ querySelectorAll:() => assert.fail("Unexpected page must never be inspected") },
  });
  assert.equal(changed.errorCode, "TAB_CHANGED");
  assert.equal(observation.diff.sha256, createHash("sha256").update(diff).digest("hex"));
  assert.equal(observation.diff.utf8Bytes, Buffer.byteLength(diff));
  assert.doesNotMatch(JSON.stringify(observation), /private message|literal/);
  const renderedBody = { textContent:text.replaceAll("\n", ""), innerText:text, querySelectorAll:() => [] };
  element.querySelector = () => renderedBody;
  const renderedObservation = await vm.runInNewContext(`(${inspectPlainPromptDom.toString()})(target)`, {
    target:{ ...request, userMessageId }, location:{ href:request.conversationUrl },
    document:{ querySelectorAll:() => [element] }, TextEncoder, crypto:webcrypto,
  });
  assert.equal(renderedObservation.renderedBody.sha256, observation.body.sha256);
  assert.notEqual(renderedObservation.body.sha256, renderedObservation.renderedBody.sha256);
  let expanded = false;
  element.querySelectorAll = () => [{ getAttribute:() => null, textContent:"Show more",
    click:() => { expanded = true; } }];
  element.querySelector = () => ({ querySelectorAll:() => [{textContent:expanded ? text : "preview"}] });
  const expandedObservation = await vm.runInNewContext(`(${inspectPlainPromptDom.toString()})(target)`, {
    target:{ ...request, userMessageId, openMissing:true }, location:{ href:request.conversationUrl },
    document:{ querySelectorAll:() => [element] }, TextEncoder, crypto:webcrypto, setTimeout,
  });
  assert.equal(expandedObservation.promptExpanded, true);
  assert.equal(expandedObservation.diff.sha256, observation.diff.sha256);

  const completeText = `context\n--- Git Diff 시작 ---\n${diff}--- Git Diff 끝 ---`;
  const codeBlocks = [{textContent:"preview one"}, {textContent:"preview two"}];
  const completeNode = { textContent:completeText.replaceAll("\n", ""), innerText:completeText, querySelectorAll:() => [] };
  const partialBody = { textContent:"preview", querySelectorAll:selector => selector === "pre code"
    ? codeBlocks : [completeNode] };
  element.querySelector = () => partialBody;
  const recovered = await vm.runInNewContext(`(${inspectPlainPromptDom.toString()})(target)`, {
    target:{ ...request, userMessageId, expectedDiffSha256:createHash("sha256").update(diff).digest("hex") },
    location:{ href:request.conversationUrl }, document:{ querySelectorAll:() => [element] }, TextEncoder, crypto:webcrypto,
  });
  assert.equal(recovered.diff.sha256, createHash("sha256").update(diff).digest("hex"));
  assert.equal(recovered.diff.utf8Bytes, Buffer.byteLength(diff));
  assert.doesNotMatch(JSON.stringify(recovered), /private message|literal|preview one/);
  const rawDiff = "diff --git a/status b/status\n" + diff;
  completeNode.textContent = rawDiff;
  delete completeNode.innerText;
  const exactCode = await vm.runInNewContext(`(${inspectPlainPromptDom.toString()})(target)`, {
    target:{ ...request, userMessageId, expectedDiffSha256:createHash("sha256").update(rawDiff).digest("hex") },
    location:{ href:request.conversationUrl }, document:{ querySelectorAll:() => [element] }, TextEncoder, crypto:webcrypto,
  });
  assert.equal(exactCode.diff.utf8Bytes, Buffer.byteLength(rawDiff));
});

test("plain probe verifies reconstructed line breaks only against the stored body hash", async () => {
  const userMessageId = "44444444-4444-4444-4444-444444444444";
  const text = "line one\nline two";
  const expected = createHash("sha256").update(text).digest("hex");
  const textNode = textContent => ({nodeType:3, textContent});
  const body = { textContent:text.replace("\n", ""), innerText:"line one\n\nline two", querySelectorAll:() => [],
    childNodes:[textNode("line one"), {nodeType:1, tagName:"BR"}, textNode("line two")] };
  const node = { getAttribute:key => ({ "data-message-id":userMessageId, "data-message-author-role":"user" })[key],
    querySelector:() => body, querySelectorAll:() => [] };
  const inspect = digest => vm.runInNewContext(`(${inspectPlainPromptDom.toString()})(target)`, {
    target:{ ...request, userMessageId, expectedBodySha256:[digest] }, location:{href:request.conversationUrl},
    document:{querySelectorAll:() => [node]}, crypto:webcrypto, TextEncoder,
  });
  assert.equal((await inspect(expected)).matchedBody.sha256, expected);
  assert.equal((await inspect(expected)).bodySource, "STRUCTURED");
  assert.equal((await inspect("b".repeat(64))).matchedBody, undefined);
});

test("query diagnostics preserve exact outer whitespace and never promote a trimmed body",async()=>{
  const userMessageId="44444444-4444-4444-4444-444444444444";
  const text="  leading\ntrailing\t";
  const body={textContent:text,innerText:text,querySelectorAll:()=>[]};
  const node={getAttribute:key=>({"data-message-id":userMessageId,"data-message-author-role":"user"})[key],
    querySelector:()=>body,querySelectorAll:()=>[]};
  const inspect=value=>vm.runInNewContext(`(${inspectPlainPromptDom.toString()})(target)`,{
    target:{...request,runId:"query_fixture",userMessageId,expectedBodySha256:[createHash("sha256").update(value).digest("hex")]},
    location:{href:request.conversationUrl},document:{querySelectorAll:()=>[node]},crypto:webcrypto,TextEncoder});
  assert.equal((await inspect(text)).matchedBody.utf8Bytes,Buffer.byteLength(text));
  assert.equal((await inspect(text.trim())).matchedBody,undefined);
});

test("query inline boundaries are diagnostic only, even when the projected digest matches", async () => {
  const userMessageId="44444444-4444-4444-4444-444444444444";
  const expected="use `x`";
  const target={...request,userMessageId,runId:request.runId.replace("prep_","query_"),
    controllerMessageId:request.controllerMessageId.replace("delivery_","plain_turn_"),
    expectedBodySha256:[createHash("sha256").update(expected).digest("hex")]};
  const leaf=textContent=>({nodeType:3,textContent});
  const code={nodeType:1,tagName:"CODE",textContent:"x",childNodes:[leaf("x")]};
  const body={textContent:"use x",innerText:"use x",childNodes:[leaf("use "),code],querySelectorAll:()=>[]};
  const node={getAttribute:key=>({"data-message-id":userMessageId,"data-message-author-role":"user"})[key],
    querySelector:()=>body,querySelectorAll:()=>[]};
  const world=vm.createContext({target,location:{href:request.conversationUrl},
    document:{querySelectorAll:()=>[node]},crypto:webcrypto,TextEncoder});
  vm.runInContext(readFileSync(new URL("../extension/runtime/response-text.js",import.meta.url),"utf8"),world);
  const inspect=()=>vm.runInContext(`(${inspectPlainPromptDom.toString()})(target)`,world);
  const transport=new EventEmitter();
  transport.authenticated=true;
  transport.send=async message=>transport.emit("message",{type:"extension.message-dom.inspected",
    requestId:message.requestId,payload:{...await inspect(),frameId:0,tabId:target.tabId}});
  const probe=()=>collectMessageDomInspection(transport,target);
  const observation=await probe();
  assert.equal(observation.bodyMatch,false);
  assert.equal(observation.inlineCode.projectionMatches,true);
  assert.deepEqual(structuredClone(observation.inlineCode.ranges),[[4,5]]);
  assert.equal(JSON.stringify(observation).includes("use x"),false);
  code.closest=()=>({});
  assert.equal((await probe()).inlineCode,undefined);
  body.childNodes=[leaf("use x")];
  assert.equal((await probe()).inlineCode,undefined);
});

test("inspection only exposes allowlisted adapter failure reasons", async () => {
  const target={...request,userMessageId:"44444444-4444-4444-8444-444444444444",
    runId:request.runId.replace("prep_","query_"),
    controllerMessageId:request.controllerMessageId.replace("delivery_","plain_turn_"),
    expectedBodySha256:["a".repeat(64)]};
  const transport=Object.assign(new EventEmitter(),{authenticated:true});
  for (const identityFailure of ["UI_CONTRACT_CHANGED","ADAPTER_COVERAGE_MISMATCH","private detail"]) {
    transport.send=({requestId})=>transport.emit("message",{type:"extension.message-dom.inspected",requestId,
      payload:{result:"FOUND",observedUrl:target.conversationUrl,tabId:target.tabId,frameId:0,
        userMessageId:target.userMessageId,body:{utf8Bytes:1,sha256:"b".repeat(64)},
        assistantObservation:"USER_IDENTITY_UNCONFIRMED",identityFailure}});
    const result=await collectMessageDomInspection(transport,target);
    assert.equal(result.identityFailure,identityFailure==="private detail" ? undefined : identityFailure);
  }
});

test("plain probe reports only the unique adjacent assistant ID without adopting its response", async () => {
  const userMessageId = "44444444-4444-4444-4444-444444444444";
  const assistantId = "55555555-5555-4555-8555-555555555555";
  const body = { textContent:"prompt", querySelectorAll:() => [] };
  const message = (id, role) => ({
    getAttribute:key => ({"data-message-id":id,"data-message-author-role":role})[key] ?? null,
    querySelector:() => body, querySelectorAll:() => [],
  });
  const user = message(userMessageId,"user");
  const assistant = message(assistantId,"assistant");
  const unrelatedUser = message("66666666-6666-4666-8666-666666666666","user");
  const inspect = (turns, messages) => vm.runInNewContext(`(${inspectPlainPromptDom.toString()})(target)`, {
    WebBridgePageProviders:messages && {resolve:()=>({provider:"CHATGPT_WEB",readMessages:()=>messages})},
    target:{ ...request, userMessageId }, location:{href:request.conversationUrl},
    document:{querySelectorAll:selector => selector.startsWith("[data-message-id][data-message-author-role]") ? turns : [user]},
    crypto:webcrypto, TextEncoder,
  });
  const observation = await inspect([user, assistant]);
  const pair=[user,assistant].map(container=>{
    const id=container.getAttribute("data-message-id");
    return {id,role:container.getAttribute("data-message-author-role"),container,identity:{id,kind:"PROVIDER_STABLE"}};
  });
  assert.equal((await inspect([user],pair)).adjacentAssistantMessageId,assistantId);
  // Incomplete provider coverage prevents the adjacency check in both cases.
  for (const [raw,adapter] of [[[user,assistant],[pair[0]]],[[user],[]]]) {
    const result=await inspect(raw,adapter);
    assert.equal(result.result,"FOUND");
    assert.equal(result.assistantObservation,"USER_IDENTITY_UNCONFIRMED");
    assert.equal(result.identityFailure,"ADAPTER_COVERAGE_MISMATCH");
    assert.equal(result.adjacentAssistantMessageId,undefined);
  }
  assert.equal((await inspect([user,unrelatedUser,assistant],pair)).adjacentAssistantMessageId,undefined);
  pair[1].identity.kind="DOCUMENT_LOCAL";
  assert.equal((await inspect([user],pair)).adjacentAssistantMessageId,undefined);
  assert.equal(observation.adjacentAssistantMessageId, assistantId);
  assert.equal(observation.response, undefined);
  assert.equal((await inspect([user, unrelatedUser, assistant])).adjacentAssistantMessageId, undefined);
  assert.equal((await inspect([user, assistant, message(assistantId,"assistant")])).adjacentAssistantMessageId, undefined);
  const searchAssistant = {
    getAttribute:key => ({"data-chatgpt-search-unit-key":"turn:assistant","data-chatgpt-search-message-ids":assistantId})[key] ?? null,
  };
  assert.equal((await inspect([user, searchAssistant])).adjacentAssistantMessageId, assistantId);
  assert.equal((await inspect([user, unrelatedUser])).assistantObservation,"NO_ADJACENT_ASSISTANT_IN_DOM");
});

test("Judge DOM controls inspection reports a shared toolbar without attributing it to a message", async () => {
  const userMessageId = "44444444-4444-4444-4444-444444444444";
  const assistantId = "55555555-5555-4555-8555-555555555555";
  const button = { getAttribute:key => key === "data-testid" ? "copy-turn-action-button" : null,
    click:() => assert.fail("read-only inspection must not click") };
  const body = { textContent:"prompt", querySelectorAll:() => [] };
  const root = { hasAttribute:() => false, matches:() => false, getAttribute:() => null,
    contains:() => true, querySelectorAll:selector => selector.startsWith("button") ? [button] : [] };
  const message = (id, role) => ({
    parentElement:root, hasAttribute:key => key === "data-chatgpt-search-unit-key",
    matches:() => false, contains:() => false,
    getAttribute:key => ({"data-chatgpt-search-message-ids":id,"data-chatgpt-search-unit-key":"turn:" + role})[key] ?? null,
    querySelector:() => body, querySelectorAll:() => [],
  });
  const user = message(userMessageId,"user");
  const assistant = message(assistantId,"assistant");
  const result = await vm.runInNewContext(`(${inspectPlainPromptDom.toString()})(target)`, {
    target:{ ...request, userMessageId, inspectControls:true }, location:{href:request.conversationUrl},
    document:{querySelectorAll:selector => selector.startsWith("button") ? [button] : [user,assistant]},
    crypto:webcrypto, TextEncoder,
  });
  assert.equal(result.adjacentAssistantMessageId, assistantId);
  assert.equal(result.messageControls.assistant.scopes[0].actions, 0);
  assert.equal(result.messageControls.assistant.scopes[1].actions, 1);
  assert.equal(result.messageControls.assistant.scopes[1].foreign, 1);
  assert.equal(result.messageControls.user.page.actions, 0);
  assert.equal(result.response, undefined);
});

test("plain edit probe fingerprints the original field and cancels without saving", async () => {
  const userMessageId = "44444444-4444-4444-4444-444444444444";
  const value = "line one\n\n**literal markdown**";
  let editing = false;
  const button = (label, click) => ({type:"button", textContent:label, getAttribute:() => null, click});
  const amend = button("Edit message", () => { editing = true; });
  const cancel = button("Cancel", () => { editing = false; });
  const save = button("Save", () => assert.fail("Probe must never save an edit."));
  const body = {textContent:value.replaceAll("\n", ""), querySelectorAll:() => []};
  const scope = { isConnected:true, querySelector:() => null, querySelectorAll:selector => {
    if (selector.startsWith("textarea")) return editing ? [{value}] : [];
    if (selector === "button") return editing ? [cancel, save] : [amend];
    return [];
  }};
  const node = { getAttribute:key => ({ "data-message-id":userMessageId, "data-message-author-role":"user" })[key],
    closest:() => scope, querySelector:() => body, querySelectorAll:() => [] };
  const result = await vm.runInNewContext(`(${inspectPlainPromptDom.toString()})(target)`, {
    target:{ ...request, userMessageId, editProbe:true }, location:{href:request.conversationUrl},
    document:{querySelectorAll:() => [node]}, crypto:webcrypto, TextEncoder, setTimeout,
  });
  assert.equal(result.edit.status, "CAPTURED");
  assert.equal(result.edit.sha256, createHash("sha256").update(value).digest("hex"));
  assert.equal(editing, false);
});

test("plain copy captures only the exact user message and never invokes the real clipboard", async () => {
  const userMessageId = "44444444-4444-4444-4444-444444444444";
  const text = "line one\n**literal markdown**";
  const writeText = () => assert.fail("Clipboard write escaped interception");
  const clipboard = { writeText, write:writeText };
  const node = { getAttribute:key => ({ "data-message-id":userMessageId, "data-message-author-role":"user" })[key],
    closest:() => scope };
  const button = { type:"button", getAttribute:key => key === "data-testid" ? "copy-turn-action-button" : null,
    click:() => clipboard.writeText(text) };
  const scope = { isConnected:true, contains:other => other === node, querySelectorAll:() => [button] };
  const context = { navigator:{clipboard}, location:{ href:request.conversationUrl },
    document:{querySelectorAll:() => [node]}, crypto:webcrypto, TextEncoder, TextDecoder, setTimeout, clearTimeout };
  const result = await inspect({ ...request, userMessageId });
  assert.equal(result.status, "CAPTURED");
  assert.equal(result.utf8Bytes, Buffer.byteLength(text));
  assert.equal(result.sha256, createHash("sha256").update(text).digest("hex"));
  assert.equal(clipboard.writeText, writeText);
  assert.equal(clipboard.write, writeText);
  assert.doesNotMatch(JSON.stringify(result), /literal markdown/u);
  assert.equal((await inspect({ ...request, userMessageId:"different" })).status, "MESSAGE_NOT_UNIQUE");
  const exact = "use `x`\r\n";
  button.click=()=>clipboard.writeText(exact);
  assert.equal((await inspect({...request,userMessageId,exactQuery:true})).sha256,
    createHash("sha256").update(exact).digest("hex"));
  assert.equal(clipboard.writeText,writeText);
  scope.querySelectorAll = () => [button, button];
  assert.equal((await inspect({ ...request, userMessageId })).status, "COPY_CONTROL_NOT_UNIQUE");

  function inspect(target) {
    return vm.runInNewContext(`(${inspectPlainPromptCopy.toString()})(target, target.conversationUrl)`, { ...context, target });
  }
});

test("copy comparison classifies extra bytes and projects only redacted ranges", async () => {
  const userMessageId = "44444444-4444-4444-8444-444444444444";
  const expected = "비공개 요청\nlast";
  const copied = expected + "\\*".repeat(19);
  const clipboard = { writeText:() => assert.fail("Unexpected clipboard write"), write:() => assert.fail("Unexpected clipboard write") };
  const button = { type:"button", getAttribute:key => key === "data-testid" ? "copy-turn-action-button" : null,
    click:() => clipboard.writeText(copied) };
  const scope = { isConnected:true, contains:() => true, querySelectorAll:() => [button] };
  const element = { getAttribute:key => ({ "data-message-id":userMessageId, "data-message-author-role":"user" })[key],
    closest:() => scope };
  const input = { ...request, userMessageId, runId:request.runId.replace("prep_", "plain_"),
    controllerMessageId:request.controllerMessageId.replace("delivery_", "plain_turn_"),
    copyProbe:true, expectedCopyBody:expected, expectedBodySha256:[createHash("sha256").update(expected).digest("hex")] };
  const raw = await vm.runInNewContext(`(${inspectPlainPromptCopy.toString()})(target, target.conversationUrl)`, {
    target:input, document:{querySelectorAll:() => [element]}, location:{href:input.conversationUrl},
    navigator:{clipboard}, crypto:webcrypto, TextEncoder, setTimeout, clearTimeout,
  });
  assert.equal(raw.status, "CAPTURED");
  const transport = Object.assign(new EventEmitter(), { authenticated:true });
  const assistantMessageId = "55555555-5555-4555-8555-555555555555";
  let copiedAssistantId = assistantMessageId;
  transport.send = ({ requestId, payload }) => {
    assert.equal(payload.expectedCopyBody, expected);
    transport.emit("message", { type:"extension.message-dom.inspected", requestId, payload:{
      result:"FOUND", tabId:input.tabId, frameId:0, observedUrl:input.conversationUrl, userMessageId,
      body:{utf8Bytes:raw.utf8Bytes, sha256:raw.sha256}, copy:raw,
      assistantObservation:"ADJACENT_ASSISTANT", adjacentAssistantMessageId:assistantMessageId,
      assistantCopy:{ assistantMessageId:copiedAssistantId, utf8Bytes:13, sha256:"a".repeat(64), body:"private reply" },
    } });
  };
  const result = await collectMessageDomInspection(transport,input);
  assert.equal(result.copyMatch,false);
  assert.equal(result.copyDelta.insertedBytes,38);
  assert.equal(result.copyDelta.removedBytes,0);
  assert.deepEqual(result.copyDelta.edits,[{ operation:"INSERT", characterType:"MARKDOWN", expectedOffsetUtf16:expected.length,
    observedOffsetUtf16:expected.length, utf16Units:38, bytes:38 }]);
  assert.doesNotMatch(JSON.stringify(result),/비공개 요청|last/);
  assert.deepEqual(result.assistantCopy,{utf8Bytes:13,sha256:"a".repeat(64)});
  assert.doesNotMatch(JSON.stringify(result),/private reply/);
  copiedAssistantId = userMessageId;
  assert.equal((await collectMessageDomInspection(transport,input)).assistantCopy,undefined);
});

test("same user message proves markers without exporting its text or content-bearing attributes", () => {
  const result = observe([message("user", `private conversation\n${controller}\n${run}`, {
    "data-message-id":"message-1", "data-testid":"conversation-turn-0", "data-message-content":"secret" })]);
  assert.equal(result.result, "FOUND");
  assert.equal(result.matches[0].roleProof.source, "PAGE_ACCESSIBILITY_HEADING");
  assert.equal(result.matches[0].node.attributes["data-message-id"].value, "message-1");
  assert.equal(result.matches[0].node.attributes["data-message-content"].kind, "REDACTED_CONTENT");
  assert.equal(JSON.stringify(result).includes("private conversation"), false);
  assert.equal(JSON.stringify(result).includes("secret"), false);
  assert.equal(result.scope.historyComplete, false);
});

test("CRLF markers work and truncated evidence cannot establish FOUND", () => {
  assert.equal(observe([message("user",`${controller}\r\n${run}`)]).result, "FOUND");
  const result = observe(Array.from({length:21}, () => message("user",`${controller}\n${run}`)));
  assert.equal(result.result, "NOT_CONFIRMED");
  assert.equal(result.matches.length, 20);
  assert.equal(result.scope.matchesTruncated, true);
});

test("assistant, separate messages, repeated markers and unknown roles never establish FOUND", () => {
  for (const nodes of [
    [message("assistant", `${controller}\n${run}`)],
    [message("user", controller), message("user", run)],
    [message("user", `${controller}\n${controller}\n${run}`)],
    [message(null, `${controller}\n${run}`)],
  ]) assert.equal(observe(nodes, nodes[0].getAttribute("data-message-author-role") ? primary : "article[data-testid^='conversation-turn-']").result, "NOT_CONFIRMED");
});

test("search-unit fallback alone cannot provide role proof; nested roles invalidate single-message proof", () => {
  const node = message(null, `${controller}\n${run}`, {"data-chatgpt-search-unit-key":"turn-1:user"});
  const result = observe([node], fallback);
  assert.equal(result.result, "NOT_CONFIRMED");
  assert.equal(result.selectorFallback, true);
  assert.equal(result.matches[0].roleProof, null);
  const verified = message("user", `${controller}\n${run}`);
  verified.append(new Element("DIV", {"data-message-author-role":"user"}));
  assert.equal(observe([verified]).result, "NOT_CONFIRMED");
});

test("fixed isolated DOM script targets one tab/frame and never accesses storage or delivery state", async () => {
  const replies = [], calls = [];
  const chromeApi = { tabs:{get:async id => {assert.equal(id, 7);return {url:request.conversationUrl,windowId:9};}},
    scripting:{executeScript:async input => {calls.push(input);return [{frameId:0,documentId:"chrome-doc",result:observe([message("user", `${controller}\n${run}`)])}];}} };
  await replyToMessageDomInspection(chromeApi, r => replies.push(r), {requestId:"rpc",payload:request});
  assert.deepEqual(calls[0].target, {tabId:7,frameIds:[0]});
  assert.equal(calls[0].world, "ISOLATED");
  assert.equal(calls[0].func, inspectMessageDom);
  assert.equal(replies[0].payload.result, "FOUND");
  chromeApi.tabs.get = async () => ({url:"https://chatgpt.com/"});
  await replyToMessageDomInspection(chromeApi, r => replies.push(r), {requestId:"rpc2",payload:request});
  assert.equal(replies[1].payload.errorCode, "TAB_CHANGED");
  assert.equal(calls.length, 1);
});

test("request validation rejects missing/multiple parameters and non-ChatGPT targets", () => {
  assert.equal(validateMessageDomRequest({...request,tabId:"7"}).tabId, 7);
  for (const input of [{...request,tabId:-1}, {...request,conversationUrl:[request.conversationUrl]},
    {...request,conversationUrl:"https://example.com/"}, {...request,runId:""}]) {
    assert.throws(() => validateMessageDomRequest(input), {code:"INVALID_DOM_INSPECTION_REQUEST"});
  }
});

test("Plain probe crosses the server and extension and can follow a restored tab", async () => {
  const body = { utf8Bytes:42, sha256:"a".repeat(64) };
  const diff = { utf8Bytes:13, sha256:"b".repeat(64) };
  const flattened = { utf8Bytes:40, sha256:"c".repeat(64) };
  const input = { ...request, runId:request.runId.replace("prep_", "plain_"),
    controllerMessageId:request.controllerMessageId.replace("delivery_", "plain_turn_"),
    userMessageId:"49d3c9cf-5d02-4bae-818c-3bc8ecb33f3a",
    expectedBodySha256:[body.sha256], expectedDiffSha256:"sha256:" + diff.sha256 };
  const transport = new EventEmitter();
  transport.authenticated = true;
  const tab = { id:8, url:request.conversationUrl + "/?source=recovery#message" };
  const chromeApi = {
    tabs: { get:async id => id === tab.id ? tab : { url:"https://chatgpt.com/" }, query:async () => [tab] },
    scripting: { executeScript:async ({ target, func, args }) => {
      assert.deepEqual(target, { tabId:8, frameIds:[0] });
      assert.equal(func, inspectPlainPromptDom);
      assert.equal(args[0].userMessageId, input.userMessageId);
      assert.equal(args[1], tab.url);
      return [{ frameId:0, result:{ result:"FOUND", observedUrl:tab.url, userMessageId:input.userMessageId,
        body:flattened, renderedBody:body, diff } }];
    } },
  };
  transport.send = envelope => replyToMessageDomInspection(chromeApi, reply => transport.emit("message", reply), envelope);
  assert.deepEqual(await collectMessageDomInspection(transport, input), {
    result:"FOUND", tabId:8, userMessageId:input.userMessageId, body, bodyMatch:true, diff, diffMatch:true,
  });
  const mismatch = await collectMessageDomInspection(transport, { ...input, expectedBodySha256:["d".repeat(64)] });
  assert.equal(mismatch.bodyMatch, false);
  assert.deepEqual(mismatch.body, flattened);
  chromeApi.tabs.query = async () => [{ ...tab, id:9 }, { ...tab, lastAccessed:100 }];
  await assert.rejects(collectMessageDomInspection(transport, input), { code:"AMBIGUOUS" });
  chromeApi.tabs.query = async () => [
    { id:11, url:"https://chatgpt.com/", pendingUrl:tab.url },
    { id:12, url:request.conversationUrl.replace(/1/g, "2") },
    { id:13, url:tab.url, incognito:true },
  ];
  const opened = [];
  chromeApi.windows = { getAll:async () => [{ id:2, incognito:true, focused:true }, { id:3, incognito:false }] };
  chromeApi.tabs.create = async options => { opened.push(options); return { id:10 }; };
  let diagnostic;
  await assert.rejects(collectMessageDomInspection(transport, input, { onDiagnostic:value => { diagnostic = value; } }), { code:"TAB_NOT_FOUND" });
  assert.deepEqual(diagnostic, { origin:"extension", stage:"tab_query", cause:"NO_MATCHING_CONVERSATION_TAB" });
  assert.deepEqual(opened, []);
  assert.deepEqual(await collectMessageDomInspection(transport, { ...input, openMissing:true }), { result:"OPENED" });
  assert.deepEqual(opened, [{ url:request.conversationUrl, active:false, windowId:3 }]);
});

test("plain attachment probe downloads only from the confirmed message document", async () => {
  const transport = new EventEmitter();
  transport.authenticated = true;
  const attachment = { fileName:"review.diff", utf8Bytes:52, sha256:"a".repeat(64) };
  const input = { ...request, runId:request.runId.replace("prep_", "plain_"),
    controllerMessageId:request.controllerMessageId.replace("delivery_", "plain_turn_"),
    userMessageId:"49d3c9cf-5d02-4bae-818c-3bc8ecb33f3a", attachment };
  const tab = { id:request.tabId, url:request.conversationUrl };
  const documentId = "chrome-document";
  let wrongMessage = false;
  const chrome = {
    tabs:{ get:async () => tab },
    scripting:{ executeScript:async ({target, func, args}) => {
      if (func === inspectPlainPromptDom) return [{documentId, frameId:0, result:{ result:"FOUND",
        observedUrl:tab.url, userMessageId:input.userMessageId, body:attachment }}];
      assert.equal(func, captureChatGPTAttachmentDownload);
      assert.deepEqual(target, {tabId:tab.id, documentIds:[documentId]});
      assert.equal(args[0].userMessageId, input.userMessageId);
      return [{documentId, frameId:0, result:{ ...args[0], source:"CHATGPT_MESSAGE_DOWNLOAD",
        status:"BYTES_MATCHED", ...(wrongMessage ? {userMessageId:"other"} : {}) }}];
    }},
  };
  transport.send = envelope => replyToMessageDomInspection(chrome, reply => transport.emit("message", reply), envelope);
  assert.equal((await collectMessageDomInspection(transport, input)).downloadMatch, true);
  wrongMessage = true;
  assert.equal((await collectMessageDomInspection(transport, input)).downloadMatch, null);
});

test("RPC correlation, projection and cleanup preserve read-only boundaries", async () => {
  const transport = new EventEmitter(); transport.authenticated = true;
  transport.send = envelope => {
    assert.equal(envelope.type, "controller.message-dom.inspect");
    assert.deepEqual(envelope.payload, request);
    transport.emit("message", {type:"extension.message-dom.inspected",requestId:"other",payload:{}});
    const payload = {...observe([message("user",`${controller}\n${run}`)]),tabId:7,frameId:0,body:"secret",sessionId:"do-not-forward"};
    transport.emit("message", {type:"extension.message-dom.inspected",requestId:envelope.requestId,payload});
  };
  const result = await collectMessageDomInspection(transport, request);
  assert.equal(result.result, "FOUND");
  assert.equal(result.body, undefined); assert.equal(result.sessionId, undefined);
  assert.equal(transport.listenerCount("message"), 0); assert.equal(transport.listenerCount("state"), 0);
  transport.send = () => {};
  await assert.rejects(collectMessageDomInspection(transport, request, {timeoutMs:1}), {code:"MESSAGE_DOM_INSPECTION_TIMEOUT"});
  assert.equal(transport.listenerCount("message"), 0);
  const pending = collectMessageDomInspection(transport, request);
  transport.authenticated = false; transport.emit("state", {});
  await assert.rejects(pending, {code:"EXTENSION_DISCONNECTED"});
  assert.equal(transport.listenerCount("state"), 0);
});

test("malformed or mismatched replies fail closed without leaking listeners", async () => {
  for (const payload of [
    {tabId:8,observedUrl:request.conversationUrl,frameId:0,result:"FOUND",matches:[]},
    {tabId:7,observedUrl:request.conversationUrl,frameId:0,result:"FOUND",matches:[null]},
  ]) {
    const transport = new EventEmitter(); transport.authenticated = true;
    transport.send = m => transport.emit("message", {type:"extension.message-dom.inspected",requestId:m.requestId,payload});
    await assert.rejects(collectMessageDomInspection(transport, request), {code:"INVALID_DOM_OBSERVATION"});
    assert.equal(transport.listenerCount("message"), 0);
  }
});
