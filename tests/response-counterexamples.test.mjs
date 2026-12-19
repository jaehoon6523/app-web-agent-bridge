import test, {before,after} from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { captureAssistantResponseCopy } from "../extension/runtime/message-dom-inspection.js";
const {chromium}=createRequire(import.meta.url)("playwright-core");
const read = path => readFileSync(new URL("../extension/"+path,import.meta.url),"utf8");

let browser;
before(async()=>{
  browser=await chromium.launch({channel:"chrome",headless:true});
});
after(async()=>browser?.close());
async function fixture(t){
  const page=await browser.newPage({offline:true,serviceWorkers:"block"});
  t.after(()=>page.close());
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
  return page;
}
// Synthetic DOM only. The copy action writes to a test double.
const cases = [
  ["control: unchanged message preserves original copy", async page=>{
    const r=await page.evaluate(async()=>{
      row.dataset.messageId="A";
      return (await probe("r",{},"A",row)).text;
    });
    assert.equal(r,"First\n  code\n next");
  }],
  ["control: changed text must block click", async page=>{
    const clicks=await page.evaluate(async()=>{
      const target=await adapter.copyTarget(row);
      row.querySelector("p").textContent="changed";
      await runCopy({assistantMessageId:"A",target},location.href);
      return window.clicks;
    });
    assert.equal(clicks,0);
  }],
  ["same text and position, different message ID must not click", async page=>{
    const result=await page.evaluate(async()=>{
      row.dataset.messageId="A";
      const orig=chrome.runtime.sendMessage;
      chrome.runtime.sendMessage=m=>{
        row.dataset.messageId="B";
        return orig(m);
      };
      try {await probe("r",{},"A",row);} catch (e) {if(!e.code)throw e;}
      return {id:row.dataset.messageId,clicks:window.clicks};
    });
    assert.equal(result.id,"B");
    assert.equal(result.clicks,0);
  }],
  ["same text and position, assistant replaced by user must not click", async page=>{
    const result=await page.evaluate(async()=>{
      const id=adapter.readMessages().at(-1).id;
      const orig=chrome.runtime.sendMessage;
      chrome.runtime.sendMessage=m=>{
        row.dataset.messageAuthorRole="user";
        return orig(m);
      };
      try {await probe("r",{},id,row);} catch (e) {if(!e.code)throw e;}
      return [row.dataset.messageAuthorRole,window.clicks];
    });
    assert.deepEqual(result,["user",0]);
  }],
  ["fallback retains visible continuation outside recognized body",async page=>{
    const text=await page.evaluate(()=>{
      row.innerHTML='<div class="prose">FIRST</div><p>SECOND</p><pre>  THIRD</pre><button>IGNORE</button>';
      return adapter.extractAssistantResponse(row);
    });
    assert.match(text,/FIRST[\s\S]*SECOND[\s\S]*  THIRD/);
    assert.doesNotMatch(text,/IGNORE/);
  }],
  ["fallback excludes descendants of display:none",async page=>{
    const text=await page.evaluate(()=>{
      row.innerHTML='<div style="display:none"><div class="prose">HIDDEN</div></div><div class="prose">VISIBLE</div>';
      return adapter.extractAssistantResponse(row);
    });
    assert.equal(text,"VISIBLE");
  }],
  ["fallback preserves table cell boundaries",async page=>{
    const text=await page.evaluate(()=>{
      row.innerHTML='<table><tr><td>12</td><td>34</td></tr></table>';
      return adapter.extractAssistantResponse(row);
    });
    assert.match(text,/12[^0-9]+34/);
  }],
  ["approved path must not silently drop new sibling content",async page=>{
    const result=await page.evaluate(async()=>{
      const rules=adapter.bodyRules;
      row.innerHTML="<aside>UI</aside><section>answer</section>";
      const copy={text:"answer",fingerprint:await WebBridgeResponseText.utf8Fingerprint("answer")};
      await rules.observe(row,copy,"r1",undefined);
      const first=Object.values(data)[0].versions[0];
      const approved=await write({type:"response.approve",provider:adapter.provider,version:first.version},
        {id:"test",url:api.runtime.getURL("popup.html")});
      row.innerHTML="<section>answer</section><pre>required code</pre>";
      return {ok:approved.ok,body:rules.extract(row)};
    });
    assert.equal(result.ok,true);
    assert.match(result.body,/answer[\s\S]*required code/);
  }],
  ["policy: a copyable partial response alone cannot prove completion",async page=>{
    const result=await page.evaluate(async()=>{
      let polls=0;
      let finished=false;
      const wait=makeWait({
        requirePageProvider:()=>adapter,
        requirePageContract:()=>({mutationRoot:()=>document.body,detectGeneration:()=>false,assistantCompletion:adapter.assistantCompletion}),
        inspectPageState:()=>({status:"READY",composerPresent:true}),
        assertExpectedDocument(){},assertExpectedConversation(){},messageSnapshot:()=>[],
        elementText:()=>finished?"final":"partial",
        locateAssociatedAssistant:()=>({status:"MATCHED",message:{id:"item",element:row}}),
        sleep:async()=>{await new Promise(r=>setTimeout(r,10));if(++polls>=12){finished=true;row.setAttribute("aria-busy","false");}},
        sendButtonState:()=>({state:"ENABLED"}),captureDecision:async()=>null,
        captureProviderResponseText:async()=>({source:"PROVIDER_COPY_BUTTON",text:finished?"final":"partial"}),
        canonicalConversationUrl:x=>x,conversationIdFromUrl:()=>null,selectedSelectorEvidence:()=>({}),
        contentTrace(){},ContentContractError:Error,
      });
      return (await wait({expected:{},baseline:[],userMessage:{id:"u"},signal:new AbortController().signal,
        requestId:"r",stableMs:25,timeoutMs:2000})).text;
    });
    assert.equal(result,"final");
  }],
];
for(const [name,check] of cases) test(name, {timeout:15000},async t=>{
  const page=await fixture(t);
  await check(page);
});
