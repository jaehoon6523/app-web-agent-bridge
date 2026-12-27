import assert from "node:assert/strict";
import test from "node:test";
import { bindOwnedPlainRoot } from "../extension/runtime/preparation-tab-ownership.js";
import { verifyPlainDraftCopy } from "../src/plain-review-preflight.js";
import { plainContinuationBlocked, preflightPlainStartTab, preparePlainReviewTab, validatePlainCoverageContract, validatePlainStartTabs, verifyPlainStartTab, verifyPlainStartTabs } from "../src/server.js";

const target = { tabId:799, documentId:"a5293530-25e3-49bb-a821-ce9ddc66bd29" };
const snapshot = (role = "CRITIC") => ({
  tabs:[{ ...target, windowId:1, url:"https://chatgpt.com/", pageStatus:"READY", composerPresent:true, composerEmpty:true, attachmentsPresent:false,
    busy:false, generating:false, frameId:0, transport:{status:"RESPONDED"},
    pageState:{visibilityState:"visible", hasFocus:true} }],
  preparationTabs:[{tabId:target.tabId,windowId:1,sessionId:"web_plain_11111111-1111-4111-8111-111111111111_"+role,
    documentId:target.documentId,acknowledged:false,state:"REVIEW_REQUIRED"}],
  delivery:{ extensionBusy:false, currentDeliveryId:null, ownerTabId:target.tabId,
    scopedDeliveries:[{deliveryId:"plain_turn_11111111-1111-4111-8111-111111111111",tabId:802}] },
});

test("restored query preflight requires a nonempty exact target and preserves every other check", async () => {
  const current = snapshot();
  const tab = current.tabs[0];
  tab.composerEmpty = false;
  let focused = 0;
  const verify = reuseDraft => preflightPlainStartTab({target, collect:async()=>current,
    focus:async()=>{focused++;}, reuseDraft, focusTimeoutMs:1});
  assert.equal((await verify(target)).tabId,target.tabId);
  await assert.rejects(verify(null));
  await assert.rejects(verify({...target,documentId:"other"}));
  tab.attachmentsPresent = true;
  await assert.rejects(verify(target));
  tab.attachmentsPresent = false;
  tab.composerEmpty = true;
  await assert.rejects(verify(target));
  assert.equal(focused,1);
});

test("pre-run review preparation reuses an exact available tab with the full owner list", async () => {
  const calls = [];
  const tab = await preparePlainReviewTab({ role:"CRITIC", collect:async () => ({
    ...snapshot(), delivery:{ scopedDeliveriesTruncated:true },
  }), web:{
    inspectDelivery:async () => ({ ...snapshot().delivery, extensionBusy:false }),
    focusCandidateTab:async target => calls.push(target),
    resume:async () => assert.fail("An already eligible review tab should be reused."),
  }});
  assert.equal(tab.documentId,target.documentId);
  assert.deepEqual(calls.map(({tabId,documentId}) => ({tabId,documentId})),[target]);
});

test("pre-run review preparation creates one tab through the existing bootstrap and checks the same document", async () => {
  const calls = [];
  const tab = await preparePlainReviewTab({ role:"CRITIC",
    collect:async () => calls.length ? snapshot() : { tabs:[] },
    web:{
      inspectDelivery:async () => ({ ...snapshot().delivery, extensionBusy:false }),
      resume:async options => {
        calls.push(options);
        return { ...snapshot().tabs[0], conversationUrl:"https://chatgpt.com/", bindingStatus:"ROOT_READY" };
      },
    },
  });
  assert.equal(tab.tabId,target.tabId);
  assert.equal(calls.length,1);
  assert.equal(calls[0].createNewConversation,true);
  assert.equal(calls[0].focus,true);
  assert.equal(calls[0].binding.sessionId,`web_${calls[0].binding.runId}_CRITIC`);
});

test("pre-run preparation falls back to the next verified tab when the first document changes", async () => {
  const first = snapshot().tabs[0];
  const second = { ...first, tabId:800, documentId:"c5293530-25e3-49bb-a821-ce9ddc66bd29" };
  const focused = [];
  const result = await preparePlainReviewTab({ role:"JUDGE",
    collect:async ({tabId} = {}) => ({
      preparationTabs:[first,second].map(({tabId,documentId})=>({...snapshot("JUDGE").preparationTabs[0],tabId,documentId})),
      tabs:tabId === first.tabId
      ? [{ ...first, composerEmpty:focused.length === 0 }] : tabId === second.tabId ? [second] : [first, second] }),
    web:{
      inspectDelivery:async () => ({ ...snapshot().delivery, extensionBusy:false }),
      focusCandidateTab:async ({tabId}) => focused.push(tabId),
      resume:async () => assert.fail("A second verified tab is available"),
    },
  });
  assert.equal(result.tabId, second.tabId);
  assert.deepEqual(focused, [first.tabId, second.tabId]);
});

test("pre-run preparation tries one other fresh tab after a missing composer", async () => {
  let attempts = 0;
  const tab = await preparePlainReviewTab({ role:"JUDGE", collect:async target => target ? snapshot("JUDGE") : { tabs:[] },
    web:{
      inspectDelivery:async () => ({ ...snapshot().delivery, extensionBusy:false }),
      resume:async () => {
        if (++attempts === 1) throw Object.assign(new Error("Missing composer"), {code:"UI_CONTRACT_CHANGED"});
        return { ...target, conversationUrl:"https://chatgpt.com/", bindingStatus:"ROOT_READY" };
      },
    },
  });
  assert.equal(tab.tabId, target.tabId);
  assert.equal(attempts, 2);
});

test("pre-run preparation stops when existing delivery owners change", async () => {
  let prepared = false;
  await assert.rejects(preparePlainReviewTab({ role:"CRITIC", collect:async () => snapshot(), web:{
    inspectDelivery:async () => ({ ...snapshot().delivery, extensionBusy:false,
      ...(prepared ? {scopedDeliveries:[]} : {}) }),
    focusCandidateTab:async () => { prepared = true; },
    resume:async () => assert.fail("Never retry when ownership changed"),
  }}), { code:"PLAIN_START_TAB_OWNERSHIP_CHANGED" });
});

test("pre-run preparation parks only the selected failed owner and preserves all other owners", async () => {
  const id = { currentDeliveryId:"plain_turn_previous", runId:"plain_previous", sessionId:"web_plain_previous_CRITIC" };
  const owner = { deliveryId:id.currentDeliveryId, runId:id.runId, sessionId:id.sessionId, tabId:901,
    documentId:"b5293530-25e3-49bb-a821-ce9ddc66bd29", frameId:0, conversationUrl:"https://chatgpt.com/" };
  const request = { ...id, verify:async () => true };
  for (const mode of ["park", "busy", "mismatch", "missing"]) {
    let resumed = false;
    const options = { role:"CRITIC", collect:async () => snapshot(), parkFailedDelivery:mode === "mismatch"
      ? { ...request, currentDeliveryId:"plain_turn_other" } : request, web:{
      inspectDelivery:async () => {
        const { delivery } = snapshot();
        if (resumed) {
          if (mode !== "missing") delivery.scopedDeliveries.push(owner);
          return { ...delivery, extensionBusy:false };
        }
        return { ...delivery, ...id, tabId:owner.tabId, documentId:owner.documentId, frameId:0,
          conversationUrl:owner.conversationUrl, observedDocumentId:owner.documentId, extensionBusy:false,
          pageReachable:true, pageBusy:false, generating:mode === "busy", activeRequestId:null };
      },
      focusCandidateTab:async () => assert.fail("Parking requires a fresh tab binding."),
      resume:async options => {
        assert.equal(options.createNewConversation, true);
        resumed = true;
        return { ...target, conversationUrl:"https://chatgpt.com/", bindingStatus:"ROOT_READY" };
      },
    }};
    if (mode === "park") {
      assert.equal((await preparePlainReviewTab(options)).tabId, target.tabId);
    } else {
      await assert.rejects(preparePlainReviewTab(options), {
        code:mode === "missing" ? "PLAIN_START_TAB_OWNERSHIP_CHANGED" : "PLAIN_START_TAB_OWNERSHIP_UNKNOWN",
      });
      assert.equal(resumed, mode === "missing");
    }
  }
});

test("selected Plain start tab must remain the same ready empty document and unowned", () => {
  const state = snapshot();
  assert.equal(verifyPlainStartTab(state, target).documentId, target.documentId);
  assert.equal(verifyPlainStartTab(state, target, true).tabId, target.tabId);
});

test("selected Plain start tab rejects composer text, attachments, or stale document", () => {
  for (const patch of [{composerEmpty:false}, {attachmentsPresent:true}, {documentId:"b5293530-25e3-49bb-a821-ce9ddc66bd29"}]) {
    const state = snapshot(); Object.assign(state.tabs[0], patch);
    assert.throws(() => verifyPlainStartTab(state, target), {
      code:"PLAIN_START_TAB_NOT_VERIFIED", failedChecks:Object.keys(patch),
    });
  }
});

test("selected Plain start tab rejects any active delivery owner on that tab or unknown ownership", () => {
  const owned = snapshot(); owned.delivery.scopedDeliveries[0].tabId = target.tabId;
  assert.throws(() => verifyPlainStartTab(owned, target), {code:"PLAIN_START_TAB_OWNED"});
  const unknown = snapshot(); unknown.delivery.scopedDeliveries = null;
  assert.throws(() => verifyPlainStartTab(unknown, target), {code:"PLAIN_START_TAB_OWNERSHIP_UNKNOWN"});
  const truncated = snapshot(); truncated.delivery.scopedDeliveriesTruncated = true;
  assert.throws(() => verifyPlainStartTab(truncated, target), {code:"PLAIN_START_TAB_OWNERSHIP_UNKNOWN"});
});

test("independent reviewer Run requires only its first reviewer tab; later role can be checked in sequence", () => {
  assert.throws(() => validatePlainStartTabs(undefined, "CRITIC_INDEPENDENT_FIRST"), {code:"PLAIN_CRITIC_START_TAB_REQUIRED"});
  assert.deepEqual(validatePlainStartTabs({CRITIC:target}, "CRITIC_INDEPENDENT_FIRST"), {
    CRITIC:{...target,conversationUrl:"https://chatgpt.com/"},
  });
  const second = { tabId:804, documentId:"b5293530-25e3-49bb-a821-ce9ddc66bd29" };
  assert.deepEqual(validatePlainStartTabs({ CRITIC:target, JUDGE:second }, "CRITIC_INDEPENDENT_FIRST"), {
    CRITIC:{ ...target, conversationUrl:"https://chatgpt.com/" },
    JUDGE:{ ...second, conversationUrl:"https://chatgpt.com/" },
  });
  assert.throws(() => validatePlainStartTabs({ CRITIC:target, JUDGE:target }, "CRITIC_INDEPENDENT_FIRST"), {code:"INVALID_PLAIN_START_TABS"});
  assert.throws(() => validatePlainStartTabs({ CRITIC:target, JUDGE:{...second,documentId:"bad"} }, "CRITIC_INDEPENDENT_FIRST"), {code:"INVALID_PLAIN_START_TABS"});
});

test("tab preflight rejects unresolved ownership even when the selected tab is otherwise empty", () => {
  const state = snapshot();
  state.delivery.scopedDeliveries[0] = { currentDeliveryId:"plain_turn_11111111-1111-4111-8111-111111111111", tabId:target.tabId };
  assert.throws(() => verifyPlainStartTab(state, target), {code:"PLAIN_START_TAB_OWNED"});
});

test("preflight rejects the current delivery owner from the selector RPC, including unknown owner tab", () => {
  const state = snapshot();
  state.delivery.currentDeliveryId = "plain_turn_11111111-1111-4111-8111-111111111111";
  for (const tabId of [target.tabId, undefined]) {
    state.delivery.tabId = tabId;
    assert.throws(() => verifyPlainStartTab(state,target), {code:"PLAIN_START_TAB_OWNED"});
  }
  state.delivery.tabId = target.tabId + 1;
  assert.equal(verifyPlainStartTab(state,target).tabId,target.tabId);
});

test("Run-start gate rechecks only the first role; later role is checked when its turn begins", () => {
  const second = { tabId:804, windowId:1, documentId:"b5293530-25e3-49bb-a821-ce9ddc66bd29", conversationUrl:"https://chatgpt.com/" };
  const tabs = validatePlainStartTabs({CRITIC:target,JUDGE:second}, "CRITIC_INDEPENDENT_FIRST");
  const state = snapshot();
  state.tabs.push({ ...second, url:"https://chatgpt.com/", pageStatus:"READY", composerPresent:true, composerEmpty:true, attachmentsPresent:false,
    busy:false, generating:false, frameId:0, transport:{status:"RESPONDED"}, pageState:{visibilityState:"visible",hasFocus:false} });
  assert.deepEqual(Object.keys(verifyPlainStartTabs(state,tabs)),["CRITIC"]);
  state.preparationTabs[0].sessionId="web_plain_11111111-1111-4111-8111-111111111111_JUDGE";
  state.preparationTabs[0].tabId=second.tabId; state.preparationTabs[0].documentId=second.documentId;
  assert.deepEqual(Object.keys(verifyPlainStartTabs(state,tabs,"JUDGE")),["JUDGE"]);
});

test("Run-start gate checks only the first role; coverage contract is required for an attached independent review", () => {
  assert.deepEqual(Object.keys(verifyPlainStartTabs(snapshot(),{CRITIC:target})),["CRITIC"]);
  const judgeSnapshot=snapshot(); judgeSnapshot.preparationTabs[0].sessionId="web_plain_11111111-1111-4111-8111-111111111111_JUDGE";
  assert.deepEqual(Object.keys(verifyPlainStartTabs(judgeSnapshot,{JUDGE:target},"JUDGE")),["JUDGE"]);
  assert.throws(() => validatePlainCoverageContract("", "CRITIC_INDEPENDENT_FIRST", true),
    {code:"PLAIN_COVERAGE_CONTRACT_REQUIRED"});
  const contract = "# Batch coverage\n" + "path, functions, callers and tests\n".repeat(4);
  assert.equal(validatePlainCoverageContract(contract,"CRITIC_INDEPENDENT_FIRST",true),contract.trim());
  assert.equal(validatePlainCoverageContract("", "JUDGE_THEN_CRITIC", true),null);
});

test("Run-start preflight requires exact Bridge ownership, same role, and no owner ACK", () => {
  const state=snapshot(), tabs={CRITIC:target};
  assert.equal(verifyPlainStartTabs(state,tabs).CRITIC.tabId,target.tabId);
  for (const mutate of [
    value=>{value.preparationTabs=[];},
    value=>{value.preparationTabs[0].windowId=2;},
    value=>{value.preparationTabs[0].documentId="b5293530-25e3-49bb-a821-ce9ddc66bd29";},
    value=>{value.preparationTabs[0].acknowledged=true;},
    value=>{value.preparationTabs[0].sessionId="web_plain_11111111-1111-4111-8111-111111111111_JUDGE";},
  ]) {
    const changed=structuredClone(state); mutate(changed);
    assert.throws(()=>verifyPlainStartTabs(changed,tabs),{code:"PLAIN_START_TAB_OWNERSHIP_NOT_READY"});
  }
  const unavailable=structuredClone(state); delete unavailable.preparationTabs;
  assert.throws(()=>verifyPlainStartTabs(unavailable,tabs),{code:"PLAIN_START_TAB_OWNERSHIP_UNKNOWN"});
});

test("Run-start preflight and role handoff agree on the same owner and document", async () => {
  const runId="plain_22222222-2222-4222-8222-222222222222";
  const sessionId="web_"+runId+"_CRITIC";
  for(const [change,reason] of [
    [{sessionId:"web_prep_audit"},"OWNER_SESSION_INVALID"],
    [{documentId:undefined},"DOCUMENT_ID_MISSING"],
    [{},"SAME_ROLE_HANDOFF"],
  ]){
    const state=snapshot();
    const owner=Object.assign(state.preparationTabs[0],change);
    const check=()=>verifyPlainStartTabs(state,{CRITIC:target});
    if(reason==="SAME_ROLE_HANDOFF") assert.equal(check().CRITIC.tabId,target.tabId);
    else assert.throws(check,{code:"PLAIN_START_TAB_OWNERSHIP_NOT_READY"});
    let saved;
    const chrome={storage:{local:{get:async key=>({[key]:owner}),set:async values=>{saved=Object.values(values)[0];}}}};
    const result=await bindOwnedPlainRoot(chrome,{id:target.tabId,windowId:1},sessionId,target.documentId,
      {...target,windowId:1,lastBoundSessionId:sessionId,lastBoundRunId:runId,bindingStatus:"ROOT_READY",currentDeliveryId:null},
      {details:true});
    assert.equal(result.reason,reason);
    assert.equal(saved?.sessionId,reason==="SAME_ROLE_HANDOFF"?sessionId:undefined);
  }
});

test("copy verification reads an exact unedited document without rebinding or editing", async () => {
  const state = snapshot();
  state.tabs[0].composerEmpty = false;
  const expectedDraft = { sha256:"a".repeat(64), utf8Bytes:12 };
  const fingerprint = { tabId:target.tabId, documentId:target.documentId, editGuard:null,
    metrics:{ editable:expectedDraft, hidden:{utf8Bytes:0}, nonEditable:{utf8Bytes:0} } };
  const initial = structuredClone(state);
  const input = { target, expectedDraft, collect:async () => structuredClone(state),
    fingerprint:async () => ({composerFingerprint:fingerprint}), isBusy:() => false,
    web:{inspectDelivery:async () => structuredClone(state.delivery), rebind:() => assert.fail("Read-only verification rebound the tab.")} };
  assert.deepEqual(await verifyPlainDraftCopy(input), {
    sessionId:state.preparationTabs[0].sessionId, windowId:state.tabs[0].windowId,
  });
  assert.deepEqual(state,initial);
  fingerprint.editGuard = "COMPOSER_USER_EDITED";
  await assert.rejects(verifyPlainDraftCopy(input), {code:"COMPOSER_USER_EDITED"});
  assert.deepEqual(state,initial);
  fingerprint.editGuard = null;
  delete state.preparationTabs[0].documentId;
  await assert.rejects(verifyPlainDraftCopy(input), {code:"DOCUMENT_ID_MISSING"});
});

test("selected Plain start tab needs visible focus after exact binding", () => {
  const state = snapshot(); state.tabs[0].pageState.hasFocus = false;
  assert.throws(() => verifyPlainStartTab(state, target, true), {code:"PLAIN_START_TAB_NOT_FOCUSED"});
});

test("read-only preflight verifies exact identity and ownership before focusing, then confirms focused state", async () => {
  const state = snapshot(), order = [];
  const tab = await preflightPlainStartTab({ target, collect:async () => { order.push("inspect"); return state; },
    focus:async () => { order.push("focus"); state.tabs[0].pageState.hasFocus = true; } });
  assert.equal(tab.tabId, target.tabId);
  assert.deepEqual(order, ["inspect", "focus", "inspect"]);
});

test("preflight waits for a delayed visibility update without focusing the tab again", async () => {
  let observations = 0;
  let focusCalls = 0;
  const tab = await preflightPlainStartTab({ target, collect:async () => {
    const state = snapshot();
    if (++observations < 3) state.tabs[0].pageState.visibilityState = "hidden";
    return state;
  }, focus:async () => { focusCalls++; } });
  assert.equal(tab.tabId, target.tabId);
  assert.equal(observations, 3);
  assert.equal(focusCalls, 1);
});

test("preflight stops on a changed document or new owner while waiting for focus", async () => {
  for (const [mutate, code] of [
    [state => { state.tabs[0].documentId = "b5293530-25e3-49bb-a821-ce9ddc66bd29"; }, "PLAIN_START_TAB_NOT_VERIFIED"],
    [state => { state.delivery.scopedDeliveries[0].tabId = target.tabId; }, "PLAIN_START_TAB_OWNED"],
  ]) {
    let observations = 0;
    await assert.rejects(preflightPlainStartTab({ target, collect:async () => {
      const state = snapshot();
      state.tabs[0].pageState.visibilityState = "hidden";
      if (++observations === 3) mutate(state);
      return state;
    }, focus:async () => {} }), { code });
    assert.equal(observations, 3);
  }
});

test("preflight rejects a hidden document at the deadline even if it has focus", async () => {
  const state = snapshot();
  state.tabs[0].pageState.visibilityState = "hidden";
  await assert.rejects(preflightPlainStartTab({
    target, collect:async () => state, focus:async () => {}, focusTimeoutMs:20,
  }), { code:"PLAIN_START_TAB_NOT_FOCUSED", failedChecks:["visibilityState"] });
});

test("read-only preflight never focuses a stale or owned tab", async () => {
  for (const [mutate, code] of [[state => { state.tabs[0].documentId = "b5293530-25e3-49bb-a821-ce9ddc66bd29"; }, "PLAIN_START_TAB_NOT_VERIFIED"],
    [state => { state.delivery.scopedDeliveries[0].tabId = target.tabId; }, "PLAIN_START_TAB_OWNED"]]) {
    const state = snapshot(); mutate(state); let focused = false;
    await assert.rejects(preflightPlainStartTab({ target, collect:async () => state, focus:async () => { focused = true; } }),
      {code});
    assert.equal(focused, false);
  }
});

test("unsettled unrelated owners allow only a verified pre-dispatch Judge retry, never an active operation", () => {
  assert.equal(plainContinuationBlocked({ operationBusy:false, unsettledDeliveries:true, safeTargetVerified:true }), false);
  assert.equal(plainContinuationBlocked({ operationBusy:false, unsettledDeliveries:true, safeTargetVerified:false }), true);
  assert.equal(plainContinuationBlocked({ operationBusy:true, unsettledDeliveries:true, safeTargetVerified:true }), true);
});

test("worker UI and Run require the same observed window and reviewer before and after focus", async () => {
  for (const role of ["CRITIC","JUDGE"]) {
    const valid = snapshot(role);
    const check = state => verifyPlainStartTabs(state,{[role]:target},role)[role];
    assert.deepEqual(await preflightPlainStartTab({role,target,collect:async()=>valid,focus:async()=>{}}),check(valid));
    for (const [field,change] of [
      ["windowId", state => { delete state.tabs[0].windowId; delete state.preparationTabs[0].windowId; }],
      ["windowId", state => { state.tabs[0].windowId = 2; }],
      ["ownerRole", state => { state.preparationTabs[0].sessionId += "_OTHER"; }],
      ["ownerDocumentId", state => { state.preparationTabs[0].documentId = "other"; }],
    ]) {
      const invalid = snapshot(role);
      change(invalid);
      const failure = {code:"PLAIN_START_TAB_OWNERSHIP_NOT_READY",failedChecks:[field]};
      assert.throws(()=>check(invalid),failure);
      for (const afterFocus of [false,true]) {
        let focused = false;
        await assert.rejects(preflightPlainStartTab({role,target,
          collect:async()=>afterFocus && !focused ? valid : invalid,
          focus:async()=>{ focused=true; }}),failure);
        assert.equal(focused,afterFocus);
      }
    }
  }
});
