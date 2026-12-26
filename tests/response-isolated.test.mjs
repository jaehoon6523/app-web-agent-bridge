import {loadResponseRuntime} from "./page-runtime-fixture.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { captureAssistantResponseCopy } from "../extension/runtime/message-dom-inspection.js";
const {chromium}=createRequire(import.meta.url)("playwright-core");
const read = path => readFileSync(new URL("../extension/"+path,import.meta.url),"utf8");

test("offline response pipeline",async t=>{
  const browser=await chromium.launch({channel:"chrome",headless:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({offline:true,serviceWorkers:"block"});
  await page.route("**/*",route=>route.request().url()==="http://localhost/" ?
    route.fulfill({contentType:"text/html",body:'<main><article data-message-author-role="user">question</article><article data-message-author-role="assistant"><p>First</p><pre>  code\n next</pre><button type="button" aria-label="Copy">UI</button></article></main>'})
    :route.abort());
  await page.goto("http://localhost/");
  await page.evaluate(()=>{
    window.data={};window.changes=[];
    const local={get:async key=>({[key]:structuredClone(data[key])}),set:async patch=>{
      Object.assign(data,structuredClone(patch));
      for(const [key,newValue] of Object.entries(patch)) for(const fn of changes) fn({[key]:{newValue}},"local");
    }};
    window.api={runtime:{id:"test",getURL:p=>"ext://"+p,onMessage:{addListener:f=>window.writer=f}},storage:{local,onChanged:{addListener:f=>changes.push(f)}}};
    window.chrome ??= {};
  });
  await page.evaluate(()=>{chrome.runtime=api.runtime;chrome.storage=api.storage;});
  await loadResponseRuntime(page);
  await page.evaluate(fn=>{
    const provider=WebBridgePageProviders.list().find(spec=>spec.copyTarget);
    window.adapter=provider;
    const makeWait=window.ChatGptBridgeAssistantWait;
    window.ChatGptBridgeAssistantWait=options=>{
      window.probe=options.captureProviderResponseText;
      window.makeWait=makeWait;
      return makeWait(options);
    };
    window.WebBridgePageProviders={resolve:()=>provider};
    window.runCopy=eval("("+fn+")");
    window.row=document.querySelector("article:last-child");
    window.clip="First\n  code\n next";
    window.clicks=0;
    Object.defineProperty(navigator,"clipboard",{value:{writeText:async()=>{},write:async()=>{}}});
    row.querySelector("button").onclick=()=>{window.clicks++;navigator.clipboard.writeText(clip);};
    WebBridgeResponseText.installResponseWriter(api,()=>provider);
    const sender={id:"test",frameId:0,tab:{id:1},url:location.href};
    window.write=(m,src=sender)=>new Promise(resolve=>writer(m,src,resolve));
    chrome.runtime.onMessage={addListener(){}};
    chrome.runtime.sendMessage=async m=>m.type==="agent.captureAssistantResponse"?runCopy(m.payload,location.href):write(m);
  },captureAssistantResponseCopy.toString());
  await page.addScriptTag({content:read("content.js")});
  await t.test("semantic turn, code spacing and UI exclusion",async()=>{
    assert.deepEqual(await page.evaluate(()=>adapter.readMessages().map(m=>[m.role,m.text])),[["user","question"],["assistant","First\n  code\n next"]]);
  });
  await t.test("temporary identity, exact provider copy and fingerprint",async()=>{
    const result=await page.evaluate(async()=>probe("req",{runId:"run"},adapter.readMessages()[1].id,row));
    assert.equal(result.text,"First\n  code\n next");assert.equal(result.fingerprint.sha256.length,64);
  });
  await t.test("changed target never clicks",async()=>{
    assert.deepEqual(await page.evaluate(async()=>{
      const target=await adapter.copyTarget(row),before=clicks;row.querySelector("p").textContent="new";
      const result=await runCopy({assistantMessageId:"id",target},location.href);
      return [result.status,clicks-before];
    }),["ASSISTANT_MESSAGE_CHANGED",0]);
  });
  await t.test("bad digest is not accepted",async()=>{
    const code=await page.evaluate(async()=>{
      const old=chrome.runtime.sendMessage;
      chrome.runtime.sendMessage=async()=>({status:"CAPTURED",body:"other",sha256:"bad",utf8Bytes:5});
      try {await probe("req",{},"id",row);} catch(e){return e.code;} finally {chrome.runtime.sendMessage=old;}
    });
    assert.equal(code,"RESPONSE_COPY_FINGERPRINT_MISMATCH");
  });
  await t.test("busy response is not complete",async()=>{
    assert.equal(await page.evaluate(()=>{row.setAttribute("aria-busy","true");return adapter.assistantCompletion(row);}),null);
  });
  await t.test("generation pause and a stale association cannot settle a response",async()=>{
    const result=await page.evaluate(async()=>{
      row.removeAttribute("aria-busy");
      let step=0;
      const pauses=[];
      const traces=[];
      const wait=makeWait({
        requirePageProvider:()=>adapter,
        requirePageContract:()=>({mutationRoot:()=>document.body,detectGeneration:()=>step<3,assistantCompletion:adapter.assistantCompletion}),
        inspectPageState:()=>({status:"READY",composerPresent:true}),
        assertExpectedDocument(){},assertExpectedConversation(){},messageSnapshot:()=>[],
        elementText:()=>step<5?"partial":"final",
        locateAssociatedAssistant:()=>step===4?{status:"PENDING"}:{status:"MATCHED",message:{id:"item",element:row}},
        sleep:async()=>{step++;await new Promise(r=>setTimeout(r,5));},
        sendButtonState:()=>({state:"ENABLED"}),captureDecision:async()=>null,
        captureProviderResponseText:async()=>{pauses.push(step);return {source:"DOM_TEXT_ONLY",text:null};},
        canonicalConversationUrl:x=>x,conversationIdFromUrl:()=>null,selectedSelectorEvidence:()=>({}),
        contentTrace:(name,payload)=>traces.push([name,payload]),ContentContractError:Error,
      });
      const res=await wait({expected:{},baseline:[],userMessage:{id:"u"},signal:new AbortController().signal,
        requestId:"r",stableMs:3,timeoutMs:3000});
      return [res.text,pauses[0]>=6,traces.filter(([name])=>name==="turn-stage").map(([,payload])=>payload.stage)];
    });
    assert.deepEqual(result,["final",true,["PAGE_READY","ASSOCIATION","COMPLETION","COPY","EVIDENCE"]]);
  });
  await t.test("verified scope requires approval, reload-free use and rollback",async()=>{
    const result=await page.evaluate(async()=>{
      row.innerHTML="<aside>UI</aside><section>answer</section>";
      const rules=adapter.bodyRules;
      const copy={text:"answer",fingerprint:await WebBridgeResponseText.utf8Fingerprint("answer")};
      await rules.observe(row,copy,"r1",undefined);
      const state=()=>Object.values(data)[0];
      const first=state().versions[0];
      const before=rules.version()??null;
      const msg={type:"response.approve",provider:adapter.provider,version:first.version};
      const denied=await write(msg);
      const accepted=await write(msg,{id:"test",url:api.runtime.getURL("popup.html")});
      const extracted=rules.extract(row);
      row.innerHTML="<article>answer</article>";
      for(const id of ["r2","r3","r2","r4"])await rules.observe(row,copy,id,rules.version());
      return [before,denied.ok,accepted.ok,extracted,state().versions[0].status,state().history.length,JSON.stringify(state()).includes("answer")];
    });
    assert.deepEqual(result,[null,false,true,"answer","ROLLED_BACK",1,false]);
  });
});
