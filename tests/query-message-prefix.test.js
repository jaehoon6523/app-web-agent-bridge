import test from "node:test";
import assert from "node:assert/strict";
import "../extension/runtime/response-text.js";
import { matchesQueryRecovery, sentPrefix } from "../src/domain/query-recovery-proof.js";
import { createHash } from "node:crypto";
import { validResponse, matchingReviewApproval } from "../src/orchestration/query-response-receipt.js";
import { createExtensionStateStore } from "../extension/runtime/storage.js";

const {messagePrefix, matchSentMessages:match} = globalThis.WebBridgeResponseText;
const user = text => ({role:"user",text});

test("server and content script stop at the same complete UTF-8 character",()=>{
  for (const ch of ["a","한","😺","é"]) {
    for (const size of [60,61,62,63,64]) {
      const head="x".repeat(size), value=head+ch;
      const want=Buffer.byteLength(value)>64 ? head : value;
      assert.equal(messagePrefix(value),want);
      assert.equal(sentPrefix(value),want);
    }
  }
});

test("all stored sends must occur in user bubbles, with unrelated turns allowed",()=>{
  const page=[user("first"), user("additional"), {role:"assistant",text:"missing"}, user("last"), user("later")];
  assert.ok(match(page,["first","last"]));
  assert.equal(match(page,["first","missing","last"]),null);
  assert.equal(match(page,["first","first"]),null);
  assert.equal(match(page,[]),null);
  assert.equal(match(page,[""]),null);
  assert.equal(match(page,["last"],page[0]),null);
  assert.equal(match([user("data first")],["first"]),null);
});

test("a folded preview shorter than the stored prefix is insufficient",()=>{
  const bubble=user("질문… 더보기");
  const sent=["질문 전체 본문"];
  assert.equal(match([bubble],sent),null);
  bubble.container={querySelectorAll:()=>[{textContent:"더보기"}]};
  assert.equal(match([bubble],sent),null);
  assert.equal(match([bubble],["다른 질문"]),null);
  bubble.text="… 더보기";
  assert.equal(match([bubble],sent),null);
  bubble.text="a";
  assert.equal(match([bubble],["apple"]),null);
  assert.equal(match([bubble],["a"]),null);
  bubble.text="x".repeat(64)+"…";
  assert.equal(match([bubble],["x".repeat(64)+"tail"]),bubble);
});

test("short sends require a whole match and repeated bubbles need a bound target",()=>{
  for (const value of ["yes","continue","ok"]) {
    const a=user(value), b=user(value);
    assert.equal(match([a],[value]),a);
    assert.equal(match([user(value+" later")],[value]),null);
    assert.equal(match([a,b],[value]),null);
    assert.equal(match([a,b],[value,value],b),b);
    assert.equal(match([a],[value,value],a),null);
  }
});

test("a page candidate never authorizes submission, even with valid IDs and a short exact hash",()=>{
  const hash=text=>createHash("sha256").update(text).digest("hex");
  const identity={provider:"CHATGPT_WEB",kind:"PROVIDER_STABLE",id:"user"};
  for(const [wire,visible] of [["yes","yes"],["a".repeat(64)+"allow","a".repeat(64)+"deny"]]){
    assert.ok(match([user(visible)],[wire]));
    const prefix=sentPrefix(wire);
    const evidence={promptBodySource:"USER_MESSAGE_PREFIX",userMessageId:"user",assistantMessageId:"assistant",
      userMessageIdentity:{...identity,contentScriptInstanceId:"doc"},identityVerifiedBy:"PROVIDER_STABLE_ID_AND_PROMPT",
      promptFingerprint:{sha256:hash(prefix),utf8Bytes:Buffer.byteLength(prefix)}};
    const response={evidence,binding:{documentId:"doc"}};
    assert.equal(matchesQueryRecovery(response,identity,hash(wire),Buffer.byteLength(wire)),false);
    assert.equal(validResponse(response,{text:wire},identity),false);
    evidence.promptBodySource="MESSAGE_SNAPSHOT";
    assert.equal(matchesQueryRecovery(response,identity,hash(wire),Buffer.byteLength(wire)),wire===visible);
  }
});

test("reservation keeps its prefix across restart and clears it on release",async()=>{
  const values={};
  const area={get:async()=>structuredClone(values),set:async v=>Object.assign(values,v)};
  await createExtensionStateStore(area).reserveDelivery("turn","first");
  const store=createExtensionStateStore(area);
  assert.equal((await store.read()).sentPrefix,"first");
  await store.update({currentDeliveryId:null});
  assert.equal((await store.read()).sentPrefix,null);
  await assert.rejects(store.reserveDelivery("next","한".repeat(22)),{code:"INVALID_MESSAGE_PREFIX"});
});

test("a complete 61-64 byte send cannot match a longer bubble at a multibyte boundary",()=>{
  for (const n of [61,62,63,64]) {
    const full = "a".repeat(n), longer = user(full+"😀");
    assert.equal(match([longer],[full],longer),null);
    assert.equal(match([longer],[full],longer,true),longer);
  }
});

test("a key-filtered Chrome storage read preserves the truncated flag across a worker restart", async()=>{
  const values={};
  const area={get:async keys=>Object.fromEntries(Object.entries(values).filter(([k])=>keys.includes(k))),
    set:async v=>Object.assign(values,structuredClone(v))};
  await createExtensionStateStore(area).reserveDelivery("turn","x".repeat(64),true);
  const store=createExtensionStateStore(area);
  assert.equal((await store.read()).sentPrefixTruncated,true);
  await store.update({currentDeliveryId:null});
  assert.equal((await store.read()).sentPrefixTruncated,false);
});

test("a pending review requires a PAIR grant with both digest and byte length",()=>{
  const review={id:"r",status:"PENDING",observed:{sha256:"a".repeat(64),utf8Bytes:123}};
  const grant={...review.observed,reviewId:"r",scope:"TURN"};
  assert.equal(matchingReviewApproval(review,[grant]),null);
  assert.equal(matchingReviewApproval(review,[{...grant,scope:"PAIR",utf8Bytes:124}]),null);
  assert.ok(matchingReviewApproval(review,[{...grant,scope:"PAIR"}]));
  review.status="APPROVED";
  assert.equal(matchingReviewApproval(review,[{...grant,reviewId:"other"}]),null);
  assert.equal(matchingReviewApproval(review,[grant]),grant);
});
