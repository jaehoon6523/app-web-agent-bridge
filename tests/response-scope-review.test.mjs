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
 ["cosmetic class change keeps the same stable message copyable",async page=>{
   const r=await page.evaluate(async()=>{
     row.dataset.messageId="A";
     const orig=chrome.runtime.sendMessage;
     chrome.runtime.sendMessage=m=>{row.classList.add("hover");return orig(m);};
     try {return (await probe("r",{},"A",row)).text;} catch(e){return e.code;}
   });
   assert.equal(r,"First\n  code\n next");
 }],
 ["full DOM output matches copy three times: keep active rule",async page=>{
   const r=await page.evaluate(async()=>{
      const rules=adapter.bodyRules;
      row.innerHTML="<aside>UI</aside><section>answer</section>";
      const copy={text:"answer",fingerprint:await WebBridgeResponseText.utf8Fingerprint("answer")};
      await rules.observe(row,copy,"r1",undefined);
      const first=Object.values(data)[0].versions[0];
      const approved=await write({type:"response.approve",provider:adapter.provider,version:first.version},
        {id:"test",url:api.runtime.getURL("popup.html")});

      if(!approved.ok)throw Error("setup failed");
      row.innerHTML="<aside>UI</aside><section>answer</section><pre>extra</pre>";
      const text="answer\nextra", next={text,fingerprint:await WebBridgeResponseText.utf8Fingerprint(text)};
      const observed=[];
      for(const id of ["r2","r3","r4"]){
        observed.push(rules.extract(row));
        await rules.observe(row,next,id,rules.version());
      }
      return {matches:observed.every(x=>x===text),status:Object.values(data)[0].versions[0].status};
   });
   assert.equal(r.matches,true);
   assert.equal(r.status,"ACTIVE");
 }],
 ["do not approve a scope whose actual output already differs from copy",async page=>{
   const r=await page.evaluate(async()=>{
     const rules=adapter.bodyRules;
     row.innerHTML="<div>toolbar label</div><section>answer</section>";
     const text="answer";
     await rules.observe(row,{text,fingerprint:await WebBridgeResponseText.utf8Fingerprint(text)},"r1",undefined);
     const first=Object.values(data)[0]?.versions[0];
     if(!first)return "not staged";
     const approved=await write({type:"response.approve",provider:adapter.provider,version:first.version},
       {id:"test",url:api.runtime.getURL("popup.html")});
     return approved.ok?rules.extract(row):"not staged";
   });
   assert.ok(["answer","not staged"].includes(r),"unexpected output: "+r);
 }],
];
for(const [name,check] of cases) test(name, {timeout:15000},async t=>{
  const page=await fixture(t);
  await check(page);
});
