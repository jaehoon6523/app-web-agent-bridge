import { inspectLiveQueryPair } from "../extension/runtime/reload-preservation.js";
import assert from "node:assert/strict";
import { randomUUID, createHash } from "node:crypto";
import { EventEmitter } from "node:events";
import { mkdtemp, readFile, writeFile, appendFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import test from "node:test";
import { chromium } from "playwright-core";
import { contentSources, loadResponseRuntime } from "./page-runtime-fixture.mjs";
import { createPlainSequentialQuery } from "../src/orchestration/plain-sequential-query.js";
import { recordPromptMismatch } from "../src/orchestration/query-prompt-review.js";
import { createExtensionStateStore } from "../extension/runtime/storage.js";
import { recoverSubmittedQueryResponse } from "../extension/runtime/bootstrap-recovery.js";
import { createDecisionEvidenceRelay } from "../extension/runtime/decision-evidence.js";
import { installDecisionEvidenceStorage } from "../src/evidence/decision-evidence-store.js";
import { handleDeliveryAcknowledgement } from "../extension/runtime/delivery-ack.js";
import { inspectDeliveryRequest } from "../src/runtime/web/delivery-inspection.js";
import { inspectPlainPromptDom, inspectPlainPromptCopy } from "../extension/runtime/message-dom-inspection.js";

const hash = text => createHash("sha256").update(text).digest("hex");
class OperationError extends Error {
  constructor(code, message) { super(message); this.code=code; }
}

test("detached Judge with prior unanchored TURN approval recovers from DOM through durable ACK", async t=>{
  const root=await mkdtemp(join(tmpdir(),"judge-offline-"));
  t.after(()=>rm(root,{recursive:true,force:true,maxRetries:3}));
  const browser=await chromium.launch(process.env.UI_BROWSER_EXECUTABLE
    ? {executablePath:process.env.UI_BROWSER_EXECUTABLE} : {channel:process.env.UI_BROWSER_CHANNEL || "chrome"});
  t.after(()=>browser.close());
  const page=await browser.newPage();
  const web={runtimeIdentity:{provider:"CHATGPT_WEB"},submitTurn:()=>assert.fail("unexpected submit")};
  const queries=createPlainSequentialQuery({root,web});
  const {run}=await queries.create({requestId:randomUUID(),question:"review",evidence:"sample"});
  const {runId}=run, turnId="plain_turn_"+randomUUID(), sessionId="web_"+runId+"_JUDGE";
  const dir=join(root,"plain-query-"+runId);
  const file=join(dir,"run.json"), read=async()=>JSON.parse(await readFile(file,"utf8"));
  const saved=await read(), user=randomUUID(), answer=randomUUID(), prior=randomUUID();
  const conversationId=randomUUID(), url="https://chatgpt.com/c/"+conversationId;
  const wire="*one* two".padEnd(143232,"w"), copy="\\*one\\* two".padEnd(156421,"c");
  saved.state=saved.status="RECOVERY_REQUIRED";
  saved.roles.CRITIC={...saved.roles.CRITIC,state:"ACK_CONFIRMED",response:"existing",
    tabCleanup:{status:"SKIPPED",reason:"TAB_NOT_BRIDGE_OWNED"}};
  const role=saved.roles.JUDGE={runId,turnId,sessionId,state:"SUBMITTING",text:wire,
    binding:{runId,turnId,sessionId,tabId:17,windowId:3,documentId:prior,frameId:0,conversationId:null,
      conversationUrl:"https://chatgpt.com/",bindingStatus:"ROOT_READY"}};
  assert.ok(await recordPromptMismatch(root,saved,role,{runId,turnId,userMessageId:user,text:copy,
    sha256:hash(copy),utf8Bytes:Buffer.byteLength(copy)},user));
  await writeFile(file,JSON.stringify(saved));
  await appendFile(join(dir,"transcript.jsonl"),JSON.stringify({event:"UI_SEND_ATTEMPT_CONFIRMED",
    runId,role:"JUDGE",turnId,documentId:prior,sendAttempted:true,observedUserMessageId:user,at:new Date().toISOString()})+"\n");
  await queries.approve(runId,{requestId:run.requestId,role:"JUDGE",turnId,reviewId:role.promptReview.id,scope:"TURN"});

  await page.route("**/*",route=>route.request().url()===url ? route.fulfill({contentType:"text/html",body:`
    <meta charset="utf-8"><main><div data-talvt-turn-state="complete">
      <div><h4 class="sr-only">내가 한 말:나</h4>
        <div data-chatgpt-search-unit-key="unit:0:user" data-chatgpt-search-message-ids="${user}">
          <div data-content-search-unit-key="unit:0:user">
            <div data-user-message-bubble="true" data-user-message-has-prompt="true">
              <div data-search-result-target><a data-search-result-target>one</a> <a data-search-result-target>two</a></div>
            </div>
          </div>
          <button type="button" aria-label="메시지 복사">copy</button>
        </div>
      </div>
      <div data-chatgpt-search-unit-key="unit:2:assistant" data-chatgpt-search-message-ids="${answer} ${answer}" data-final-response>
        <h4 class="sr-only">ChatGPT 답변:ChatGPT</h4>
        <div data-response-body="${answer}"><div data-markdown-text-style="assistant-message">saved answer</div></div>
      </div></div>
      <form><div id="prompt-textarea" contenteditable="true" role="textbox"></div><button aria-label="Send"></button></form>
    </main>`}) : route.abort());
  await page.goto(url);
  await page.evaluate(copy=>{
    document.querySelector("[data-search-result-target]").append("d".repeat(140263-7));
    window.copies=0;
    document.querySelector("button").onclick=async event=>{
      window.copies++;
      event.currentTarget.setAttribute("aria-label","Copied");
      await navigator.clipboard.writeText(window.differentCopy ? copy+"!" : copy);
    };
    window.chrome ??= {};
    chrome.runtime={id:"test",getURL:p=>"ext://"+p,onMessage:{addListener:fn=>window.listener=fn}};
  },copy);
  await loadResponseRuntime(page);
  await page.addScriptTag({content:contentSources.find(([name])=>name==="content.js")[1]});
  const calls=[];
  const sendMessage=async (_,msg)=>{
    calls.push(msg.type);
    assert.ok(["agent.ping","agent.provider-recovery-pair","agent.recheck"].includes(msg.type));
    const out=await page.evaluate(msg=>new Promise(resolve=>window.listener(msg,{},resolve)),msg);
    if (!out.ok) calls.push(out.code);
    return out;
  };
  const ping=await sendMessage(27,{type:"agent.ping",includeDiagnostics:true});
  assert.ok(ping.ready, JSON.stringify([ping.pageStatus,ping.inspectionError]));
  const tab={id:27,windowId:8,url};
  assert.equal(ping.attachmentsPresent,false);
  assert.deepEqual(await page.evaluate(()=>WebBridgePageProviders.resolve(location.href).readMessages().map(m=>m.id)),[user,answer]);
  const target={conversationUrl:url,userMessageId:user,queryBody:true};
  const diagnostic=await page.evaluate(inspectPlainPromptDom,target);
  assert.equal(diagnostic.adjacentAssistantMessageId,answer);
  assert.equal(diagnostic.body.utf8Bytes,140263);
  await t.test("a body replacement during copy is rejected even with the same HTML",async()=>{
    await page.evaluate(()=>document.querySelector("button").addEventListener("click",()=>{
      const bubble=document.querySelector("[data-user-message-bubble]");
      bubble.replaceWith(bubble.cloneNode(true));
    },{once:true}));
    const result=await page.evaluate(([fn,arg,url])=>(0,eval)("("+fn+")")(arg,url),
      [inspectPlainPromptCopy.toString(),{userMessageId:user,exactQuery:true},url]);
    assert.equal(result.status,"TAB_CHANGED");
  });
  const resetCopy=async different=>page.evaluate(different=>{
    window.copies=0;
    window.differentCopy=different;
    document.querySelector("button").setAttribute("aria-label","메시지 복사");
  },different);
  await resetCopy(false);
  const chrome={tabs:{sendMessage,query:async()=>[tab],get:async()=>tab},scripting:{
    executeScript:async({func,args})=>[{frameId:0,documentId:"browser-doc",
      result:await page.evaluate(([fn,args])=>(0,eval)("("+fn+")")(...args),[func.toString(),args])}]}};
  const storage={lastBoundSessionId:sessionId,lastBoundRunId:runId,webProvider:"CHATGPT_WEB",
    currentDeliveryId:turnId,conversationUrl:"https://chatgpt.com/",bindingStatus:"NEEDS_REBIND",
    extensionIdentity:randomUUID(),deliveryScopes:Object.fromEntries(Array.from({length:4},(_,i)=>[
      "protected"+i,{currentDeliveryId:randomUUID(),lastBoundRunId:randomUUID(),tabId:100+i,
        frameId:0,documentId:randomUUID(),conversationUrl:"https://chatgpt.com/c/"+randomUUID()}]))};
  const store=createExtensionStateStore({get:async()=>structuredClone(storage),
    set:async patch=>{Object.assign(storage,structuredClone(patch));}});
  const protectedOwners=(await store.read()).deliveryScopes;
  const connection={},transport=new EventEmitter();
  const relay=createDecisionEvidenceRelay({store,send:m=>transport.emit("message",m),
    getConnection:()=>connection,isAuthenticated:()=>true});
  transport.send=m=>relay.accept(m);
  let activeJudge;
  installDecisionEvidenceStorage(transport,join(root,"data"),undefined,{allowPrepare:c=>c.runId===runId&&c.turnId===activeJudge});
  const details=s=>({...s,runId:s.lastBoundRunId,sessionId:s.lastBoundSessionId,extensionBusy:false,
    hasCompletedDelivery:!!s.completedDelivery,scopedDeliveries:Object.entries(s.deliveryScopes).map(([sessionId,slot])=>
      ({...slot,sessionId,deliveryId:slot.currentDeliveryId})),scopedDeliveriesTruncated:false});
  const turnGate={reserve:()=>true,release(){}};
  let ack=0;
  const state={binding:null,runtimeIdentity:web.runtimeIdentity,activeTurnId:null,sessionOperation:null,pendingCount:0,
    acceptReturnedBinding:binding=>{state.binding=binding;},setAmbiguousTurnId:id=>{state.ambiguousTurnId=id;},setReady(){},
    async request(message) {
      if (!message.payload?.recoverQuery) return {type:"web.delivery.inspected",payload:details(await store.read())};
      let reply;
      await recoverSubmittedQueryResponse({requestId:randomUUID(),...message},{chrome,store,turnGate,
        ExtensionOperationError:OperationError,deliveryDetails:details,persistRecovered:relay.persistRecovered,
        errorPayload:e=>({code:e.code ?? e.message}),send:m=>{reply=m;}});
      if(reply.type==="web.session.error") throw Object.assign(new Error("recovery"),reply.payload);
      return reply;
    }};
  Object.assign(web,{
    inspect:async()=>({binding:state.binding}),
    inspectDelivery:(opts,id)=>inspectDeliveryRequest(state,opts,id),
    async acknowledgeDelivery({turnId}) {
      const before=await read();
      assert.equal(before.roles.JUDGE.response,"saved answer");
      assert.equal(before.roles.JUDGE.state,"RESPONSE_SAVED");
      let reply;
      await handleDeliveryAcknowledgement({store,turnGate,message:{requestId:turnId,payload:{sessionId}},
        send:m=>{reply=m;},broadcastPopupState(){}});
      ack++;
      return reply.payload;
    }
  });
  const restarted=createPlainSequentialQuery({root,web,onTurn:(id,name,turn)=>{
    if (id===runId && name==="JUDGE") activeJudge=turn;
  },inspectQueryRecoveryTabs:async()=>({tabs:[
    {...ping,tabId:27,windowId:8,url}]})});
  await t.test("incomplete reply preserves approval and stops before capture or ACK",async()=>{
    await page.evaluate(()=>document.querySelector("[data-talvt-turn-state]").setAttribute("data-talvt-turn-state","streaming"));
    const before=(await read()).roles.JUDGE.promptReview;
    const blocked=await restarted.resume(runId);
    assert.equal(blocked.roles.JUDGE.recovery,"QUERY_RECOVERY_INCOMPLETE");
    assert.deepEqual((await read()).roles.JUDGE.promptReview,before);
    assert.equal(ack,0);
    assert.equal(calls.includes("agent.recheck"),false);
    await page.evaluate(()=>document.querySelector("[data-talvt-turn-state]").setAttribute("data-talvt-turn-state","complete"));
    await resetCopy(false);
  });
  await t.test("different copy cannot use the stored approval",async()=>{
    const before=await read();
    await resetCopy(true);
    const blocked=await restarted.resume(runId);
    assert.equal(blocked.roles.JUDGE.promptReview.status,"PENDING");
    assert.notEqual(blocked.roles.JUDGE.promptReview.id,before.roles.JUDGE.promptReview.id);
    assert.equal(ack,0);
    assert.equal(calls.includes("agent.recheck"),false);
    // Restore the isolated fixture for the unchanged-copy case.
    await writeFile(file,JSON.stringify(before));
    await resetCopy(false);
  });
  const result=await restarted.resume(runId);
  assert.equal(result.status,"COMPLETED",JSON.stringify([result.error,result.roles.JUDGE.recovery,calls]));
  assert.deepEqual((await read()).roles.CRITIC,saved.roles.CRITIC);
  assert.equal(result.roles.JUDGE.promptReview.status,"APPLIED");
  assert.equal(result.roles.JUDGE.state,"ACK_CONFIRMED");
  assert.equal(ack,1);
  assert.equal((await store.read()).lastAcknowledgedDelivery.deliveryId,turnId);
  assert.deepEqual((await store.read()).deliveryScopes,protectedOwners);
  assert.equal(await page.evaluate(()=>window.copies),1);
  const events=(await restarted.get(runId)).turns.map(e=>e.event);
  assert.deepEqual(events.filter(e=>["UI_SEND_ATTEMPT_CONFIRMED","RESPONSE_RECOVERED","PERSISTED","ACK_CONFIRMED","RUN_COMPLETED"].includes(e)),
    ["UI_SEND_ATTEMPT_CONFIRMED","RESPONSE_RECOVERED","PERSISTED","ACK_CONFIRMED","RUN_COMPLETED"]);
});

test("ChatGPT recovery selects only the ledger pair in a multi-turn document",async t=>{
  const browser=await chromium.launch(process.env.UI_BROWSER_EXECUTABLE
    ? {executablePath:process.env.UI_BROWSER_EXECUTABLE} : {channel:process.env.UI_BROWSER_CHANNEL || "chrome"});
  t.after(()=>browser.close());
  const page=await browser.newPage(), url="https://chatgpt.com/c/"+randomUUID();
  const [user,answer,later,reply]=Array.from({length:4},()=>randomUUID());
  const turn=(u,a)=>`<section data-content-search-turn-key="${u}" data-talvt-turn-state="complete">
    <div data-chatgpt-search-unit-key="unit:0:user" data-chatgpt-search-message-ids="${u}">
      <h4 class="sr-only">You said:</h4><div data-markdown-text-tone="user-message">question</div></div>
    <div data-chatgpt-search-unit-key="unit:2:assistant" data-chatgpt-search-message-ids="${a} ${a}" data-final-response>
      <h4 class="sr-only">ChatGPT said:</h4><div data-response-body="${a}"><div data-markdown-text-style="assistant-message">answer</div></div></div>
    </section>`;
  await page.route("**/*",r=>r.request().url()===url ? r.fulfill({contentType:"text/html",
    body:'<main>'+turn(user,answer)+turn(later,reply)+'</main>'}) : r.abort());
  await page.goto(url);
  await page.evaluate(()=>{
    window.chrome ??= {};
    chrome.runtime={id:"test",getURL:p=>"ext://"+p,onMessage:{addListener:fn=>window.listener=fn}};
  });
  await loadResponseRuntime(page);
  await page.addScriptTag({content:contentSources.find(([name])=>name==="content.js")[1]});
  const payload={expectedDocumentId:await page.evaluate(()=>ChatGptBridgeContentRuntime.documentId),expectedFrameId:0,
    expectedUrl:url,expectedConversationId:url.split("/").pop(),userMessageId:user,
    userMessageIdentity:{id:user,kind:"PROVIDER_STABLE",provider:"CHATGPT_WEB"},
    expectedUserBodySha256:hash("question"),expectedUserBodyUtf8Bytes:8,recoveryPolicy:"chatgpt-stable-pair"};
  const inspect=overrides=>page.evaluate(payload=>new Promise(resolve=>window.listener(
    {type:"agent.provider-recovery-pair",payload},{},resolve)),{...payload,...overrides});
  const proof=(id,prefix,truncated=false)=>page.evaluate(([fn,id,prefix,truncated])=>(0,eval)("("+fn+")")(location.href,id,prefix,truncated),
    [inspectLiveQueryPair.toString(),id,prefix,truncated]);
  assert.equal(await proof(null,"question"),null);
  assert.equal((await proof(user,"question")).assistantId,answer);
  assert.equal(await proof(user,"quest"),null);
  for (const [html,wire] of [["use <code>x</code>","use `x`"],["<p>one</p><p>two</p>","one\ntwo"]]) {
    const locator=await page.evaluate(({html,user})=>{
      document.querySelector("[data-markdown-text-tone]").innerHTML=html;
      const messages=WebBridgePageProviders.resolve(location.href).readMessages();
      return WebBridgeResponseText.renderedLocator(messages.find(m=>m.id===user));
    },{html,user});
    assert.equal(locator.userId,user);
    assert.equal(await proof(user,wire),null);
    assert.equal((await proof(user,locator.prefix,locator.truncated)).assistantId,answer);
    assert.equal(await proof(later,locator.prefix,locator.truncated),null);
    await page.evaluate(()=>document.querySelector("[data-markdown-text-tone]").prepend("changed "));
    assert.equal(await proof(user,locator.prefix,locator.truncated),null);
  }
  const long="a".repeat(64);
  await page.evaluate(text=>document.querySelector("[data-markdown-text-tone]").textContent=text+"deny",long);
  assert.equal(await proof(user,long),null);
  assert.equal((await proof(user,long,true)).assistantId,answer);
  const wrong=await inspect({sentPrefix:long,expectedUserBodySha256:hash(long+"allow"),expectedUserBodyUtf8Bytes:69});
  assert.equal(wrong.ok,false);
  assert.equal(wrong.code,"QUERY_PROMPT_COPY_REQUIRED");
  await page.evaluate(()=>document.querySelector("[data-markdown-text-tone]").textContent="question");
  const result=await inspect();
  assert.equal(result.ok,true,result.code);
  assert.deepEqual(result.selection,{userId:user,assistantId:answer,index:0,messageCount:4});
  assert.equal((await proof(user)).assistantId,answer);
  assert.equal((await proof(later)).assistantId,reply);
  assert.equal(await proof(null),null);
  assert.equal((await inspect({userMessageId:later})).code,"QUERY_RECOVERY_USER_MISMATCH");
  await page.evaluate(()=>document.querySelector("main").append(document.querySelector("section").cloneNode(true)));
  assert.equal((await inspect()).code,"AMBIGUOUS_PROMPT_BINDING");
  await page.evaluate(()=>document.querySelector("main").lastElementChild.remove());
  await page.evaluate(()=>document.querySelector("section").remove());
  assert.equal((await inspect()).code,"QUERY_RECOVERY_PAIR_AMBIGUOUS");
  assert.equal(await proof(user),null);
  await page.evaluate(u=>{
    const section=document.querySelector("section");
    const prev=section.cloneNode(false);
    prev.dataset.contentSearchTurnKey=u;
    const node=section.firstElementChild;
    node.dataset.chatgptSearchMessageIds=u;
    prev.append(node);
    section.before(prev);
  },user);
  assert.equal((await inspect()).code,"QUERY_RECOVERY_PAIR_AMBIGUOUS");
  assert.equal(await proof(user),null);
});
