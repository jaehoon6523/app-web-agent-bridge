import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {randomUUID} from "node:crypto";
import {EventEmitter} from "node:events";
import {createDecisionEvidenceRelay} from "../extension/runtime/decision-evidence.js";
import {installDecisionEvidenceStorage} from "../src/evidence/decision-evidence-store.js";
import {validResponse} from "../src/orchestration/query-response-receipt.js";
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
  const files=JSON.parse(read("manifest.json")).content_scripts[0].js;
  for(const path of files.filter(f=>f.startsWith("runtime/providers/") || /\/(response-text|page-provider-registry|assistant-response)\.js$/.test(f)))
    await page.addScriptTag({content:read(path)});
  await page.evaluate(fn=>{
    const provider=WebBridgePageProviders.list().find(spec=>spec.copyTarget);
    window.adapter=provider;
    const makeWait=window.ChatGptBridgeAssistantWait;
    window.ChatGptBridgeAssistantWait=options=>{
      window.capture=options.captureDecision;
      window.makeWait=makeWait;
      return makeWait(options);
    };
    window.WebBridgePageProviders={resolve:()=>({...provider,conversationIdFromUrl:()=>provider.conversationIdFromUrl(new URL('/chat/abc123',provider.rootUrl).href)})};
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
  await t.test("content capture -> relay -> persisted store -> query validation",async()=>{
    const root=await mkdtemp(join(tmpdir(),"proof-"));
    try {
      const turnId="plain_turn_"+randomUUID(),runId="plain_"+randomUUID();
      const role={turnId,runId,sessionId:"session"};
      const capture=await page.evaluate(async turnId=>{
        document.title="unrelated";
        const provider=window.adapter;
        const messages=provider.readMessages();
        const captured=await window.capture({phase:"COMPLETED",requestId:turnId,
          assistantElement:row,assistantId:messages[1].id,userMessage:messages[0],
          extracted:window.clip,observation:{responseAssociation:"DIRECT_DOM_ORDER"},localOnly:true});
        return {captured,expected:window.clip};
      },turnId);
      assert.ok(capture.captured?.extracted,"missing response evidence");
      assert.equal(capture.captured.extracted,capture.expected);
      assert.equal(capture.captured.conversationId,"abc123");
      assert.ok(!JSON.stringify(capture.captured).includes("unrelated"));
      const payload=capture.captured;
      const connection={},state={currentDeliveryId:turnId,lastBoundRunId:runId,tabId:7,documentId:payload.documentId};
      const transport=new EventEmitter();
      const relay=createDecisionEvidenceRelay({store:{read:async()=>state},send:m=>transport.emit("message",m),
        getConnection:()=>connection,isAuthenticated:()=>true});
      transport.send=m=>relay.accept(m);
      installDecisionEvidenceStorage(transport,join(root,"data"),undefined,{allowPrepare:c=>c.runId===runId&&c.turnId===turnId});
      const receipt=await relay.record({requestId:turnId,payload},{tab:{id:7},frameId:0});
      assert.equal(receipt.status,"PERSISTED",JSON.stringify(receipt));
      const response={turnId,rawText:capture.expected,binding:{...role,conversationId:payload.conversationId,bindingStatus:"BOUND"},
        confidence:"CONFIRMED_BY_UI_STATE",evidence:{conversationId:payload.conversationId,responseAssociation:"DIRECT_DOM_ORDER",
        responseTextSource:"DOM_TEXT_ONLY",decisionEvidence:receipt}};
      assert.ok(validResponse(response,role));
      assert.ok(!validResponse({...response,rawText:"wrong"},role));
      assert.ok(!validResponse({...response,evidence:{...response.evidence,decisionEvidence:null}},role));
      assert.ok(!validResponse({...response,confidence:"HEURISTIC"},role));
    } finally {await rm(root,{recursive:true,force:true});}
  });
  await t.test("failure survives writer restart without changing ownership or rules",async()=>{
    const result=await page.evaluate(async()=>{
      data.currentDeliveryId="held";
      await adapter.bodyRules.failure("req1","ASSOCIATION","RESPONSE_TIMEOUT",{status:"PERSISTED",captureId:"cap1"});
      api.runtime.onMessage={addListener:f=>window.writer=f};
      WebBridgeResponseText.installResponseWriter(api,()=>adapter);
      await adapter.bodyRules.failure("req1","EVIDENCE","EVIDENCE_CAPTURE_UNAVAILABLE");
      const state=Object.values(data).find(v=>v.versions);
      const [a,b]=state.recoveryAttempts;
      return [data.currentDeliveryId,state.versions.length,a.stage,a.evidenceRef,b.stage,b.evidenceRef,a.id!==b.id];
    });
    assert.deepEqual(result,["held",0,"ASSOCIATION","cap1","EVIDENCE",null,true]);
  });
  await t.test("same structure after rollback requires new evidence and fresh approval",async()=>{
    const result=await page.evaluate(async()=>{
      const rules=adapter.bodyRules;
      const copy={text:"answer",fingerprint:await WebBridgeResponseText.utf8Fingerprint("answer")};
      const stage=async id=>{
        row.innerHTML="<aside>UI</aside><section>answer</section>";
        await rules.observe(row,copy,id,rules.version());
      };
      const state=()=>Object.values(data).find(v=>v.versions);
      await stage("r1");
      const approve=version=>write({type:"response.approve",provider:adapter.provider,version},
        {id:"test",url:api.runtime.getURL("popup.html")});
      const v1=state().versions[0].version;
      await approve(v1);
      row.innerHTML="<article>answer</article>";
      for(const id of ["r2","r3","r4"])await rules.observe(row,copy,id,rules.version());
      await stage("r1");
      const count=state().versions.length;
      await stage("r5");
      const next=state().versions.find(v=>v.status==="AWAITING_APPROVAL");
      const inactive=rules.version()===undefined;
      if(next)await approve(next.version);
      return [state().versions[0].status,count,inactive,!!next&&next.version!==v1,!!rules.version(),state().history.length];
    });
    assert.deepEqual(result,["ROLLED_BACK",1,true,true,true,1]);
  });
});
