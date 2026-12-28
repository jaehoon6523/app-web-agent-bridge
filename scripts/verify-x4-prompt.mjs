// Offline only. Never print or persist prompt contents, or use the projection to accept a delivery.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import vm from "node:vm";
import { inspectPlainPromptCopy } from "../extension/runtime/message-dom-inspection.js";

const runId = "query_7d926164-bed7-43f3-983b-cbd85a93393d";
const turnId = "plain_turn_f44a8410-0bd4-48cc-86d4-49f790d1f32e";
const dir = join(homedir(), ".app-web-agent-bridge", "data", "conversations", "plain-query-" + runId);
const run = JSON.parse(readFileSync(join(dir, "run.json"), "utf8"));
assert.equal(run.runId, runId);
assert.equal(run.roles.CRITIC.turnId, turnId);
const sent = readFileSync(join(dir, "transcript.jsonl"), "utf8").trim().split(/\r?\n/u)
  .map(JSON.parse).filter(e => e.runId === runId && e.turnId === turnId && e.role === "CRITIC"
    && e.event === "UI_SEND_ATTEMPT_CONFIRMED" && e.sendAttempted === true);
assert.equal(sent.length, 1);

const text = run.roles.CRITIC.text;
const sha = s => createHash("sha256").update(s).digest("hex");
const expected = { sha256:"ef27d3029df1c18aae2e48ad886a7adc664d6fa4791a8825d9e2c6fd75604e91", utf8Bytes:71089 };
assert.equal(sha(text), expected.sha256);
assert.equal(Buffer.byteLength(text), expected.utf8Bytes);
const leaf = textContent => ({ nodeType:3, textContent });
const nodes = [];
let cursor = 0, pairs = 0;
for (const match of text.matchAll(/\x60([^\x60\r\n]+)\x60/gu)) {
  nodes.push(leaf(text.slice(cursor, match.index)),
    { nodeType:1, tagName:"CODE", textContent:match[1], childNodes:[leaf(match[1])] });
  pairs++;
  cursor = match.index + match[0].length;
}
nodes.push(leaf(text.slice(cursor)));
const observed = nodes.map(node => node.textContent).join("");
assert.equal(pairs, 9);
assert.equal(sha(observed), "4f1d5fa282f70f2c15d0d89b859eecf6d3c9f0e32075f22c7291825887322389");
assert.equal(Buffer.byteLength(observed), 71071);
assert.equal(text.indexOf("\x60"), 28437);
assert.equal(observed.charCodeAt(28437), 101);
for (const value of [text, observed]) assert.equal(value.split("\n").length - 1, 1048);
console.log("X4 fingerprints verified. One UI send, 9 inline pairs, 1048 LF, 71089 -> 71071 bytes.");

const world = vm.createContext({crypto, TextEncoder});
vm.runInContext(readFileSync(new URL("../extension/runtime/response-text.js", import.meta.url), "utf8"), world);
const {verifyPromptBody, utf8Fingerprint} = world.WebBridgeResponseText;
async function check(label, body, childNodes) {
  const message = { text:body, element:{textContent:body, innerText:body, childNodes} };
  let source;
  try {
    source = (await verifyPromptBody(message, expected, {provider:"CHATGPT_WEB", utf8Fingerprint})).source;
  } catch (error) {
    if (error.code !== "QUERY_RECOVERY_BODY_MISMATCH") throw error;
    source = null;
  }
  console.log("Simulated DOM:", label, source ?? "rejected");
  return source;
}
assert.ok(await check("exact original", text, [leaf(text)]));
assert.equal(await check("missing delimiters in plain text", observed, [leaf(observed)]), null);
const inspect = childNodes => world.WebBridgeResponseText.inlineCodeObservation({textContent:observed, childNodes});
const diagnostic = await inspect(nodes);
assert.equal(diagnostic.projected.sha256, expected.sha256);
assert.equal(diagnostic.projected.utf8Bytes, expected.utf8Bytes);
assert.equal(diagnostic.ranges.length, 9);
assert.equal(await inspect([leaf(observed)]), null);
const shifted = structuredClone(nodes);
const moved = shifted[1].textContent[0];
shifted[0].textContent += moved;
shifted[1].childNodes[0].textContent = shifted[1].textContent = shifted[1].textContent.slice(1);
assert.notEqual((await inspect(shifted)).projected.sha256, expected.sha256);
console.log("Diagnostic only: 9 CODE ranges reproduce the original digest. Shifted boundary rejected.");
assert.equal(await check("inline code elements (hypothesis)", observed, nodes), null);
const altered = observed.slice(0,28437) + "z" + observed.slice(28438);
const changed = structuredClone(nodes);
changed[1].textContent = changed[1].childNodes[0].textContent = "z" + changed[1].textContent.slice(1);
assert.equal(await check("changed inline content", altered, changed), null);

// Simulate the provider's independent user-copy action. This does not access a live page.
const id = sent[0].observedUserMessageId;
assert.ok(id);
const message = {id, identity:{kind:"PROVIDER_STABLE",id}, text:observed,
  element:{textContent:observed,innerText:observed,childNodes:nodes}};
const provider = {provider:"CHATGPT_WEB",utf8Fingerprint};
const clipboard = {writeText:()=>assert.fail("unexpected clipboard write"),write:()=>assert.fail("unexpected write")};
const page = "https://chatgpt.com/c/fixture";
let copied = text;
const button = {type:"button",getAttribute:key=>key==="data-testid"?"copy-turn-action-button":null,
  click:()=>clipboard.writeText(copied)};
const scope = {isConnected:true,contains:()=>true,querySelectorAll:()=>[button]};
const user = {closest:()=>scope,getAttribute:key=>({"data-message-id":id,"data-message-author-role":"user"})[key]};
const copy = async () => ({
  userMessageId:id,
  ...await vm.runInNewContext(`(${inspectPlainPromptCopy.toString()})(request,page)`,{
    request:{userMessageId:id,exactQuery:true},page,location:{href:page},document:{querySelectorAll:()=>[user]},
    navigator:{clipboard},TextEncoder,crypto,setTimeout,clearTimeout
  })
});
const verify = proof=>verifyPromptBody(message,expected,provider,proof);
const challenge = await verify(null).catch(error=>error);
assert.equal(challenge.code,"QUERY_PROMPT_COPY_REQUIRED");
assert.match(challenge.witnessSha256,/^[0-9a-f]{64}$/u);
const originalCopy = {...await copy(),witnessSha256:challenge.witnessSha256};
assert.equal((await verify(originalCopy)).source,"PROVIDER_USER_COPY");
world.location = {href:page};
world.chrome = {runtime:{sendMessage:copy}};
const submission = {runId,controllerMessageId:turnId,plainText:text,composerEvidence:{composerBodyMatches:true}};
assert.ok(await world.WebBridgeResponseText.confirmSubmittedCopy(message,submission,provider,"fixture"));
assert.equal(world.WebBridgeResponseText.copiedPrompt(message,submission)?.source,"PROVIDER_USER_COPY");
for (copied of [observed, text+" ", text.replace("\n","\r\n")]) {
  await assert.rejects(verify({...await copy(),witnessSha256:challenge.witnessSha256}),{code:"QUERY_RECOVERY_BODY_MISMATCH"});
}
message.element.childNodes = shifted;
assert.equal(world.WebBridgeResponseText.copiedPrompt(message,submission),null);
await assert.rejects(verify(originalCopy),{code:"QUERY_RECOVERY_BODY_MISMATCH"});
console.log("Simulated provider copy: exact original accepted for submission and recovery. Missing ticks, whitespace, CRLF and shifted boundaries rejected.");
