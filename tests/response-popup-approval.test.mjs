import test, {before,after} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
const {chromium}=createRequire(import.meta.url)("playwright-core");
const source=file=>readFileSync(new URL("../extension/"+file,import.meta.url),"utf8");

let browser;
before(async()=>{browser=await chromium.launch({channel:"chrome",headless:true});});
after(async()=>browser?.close());

async function fixture(t,{delay=true,reject=false,failAfterWrite=false}={}) {
  const page=await browser.newPage({offline:true,serviceWorkers:"block"});
  t.after(()=>page.close());
  await page.route("**/*",route=>route.fulfill({contentType:"text/html",
    body:'<section id="responseRules" hidden></section>'}));
  await page.goto("http://localhost/");
  await page.evaluate(({delay,reject,failAfterWrite})=>{
    const key="bridge.responseBody.TEST_WEB";
    window.storageKey=key;
    window.data={[key]:{versions:[{provider:"TEST_WEB",version:"v1",path:["section"],
      status:"AWAITING_APPROVAL",verifiedAt:"2026-12-18",evidenceRef:"observation"}],history:[]}};
    window.calls={get:0,set:0,approve:0};
    let listener,release;
    const changes=[];
    window.failReads=false;
    window.clearPopupListeners=()=>{changes.length=0;};
    const gate=new Promise(resolve=>{release=resolve;});
    window.releaseWrite=release;
    window.updateState=state=>{
      data[key]=structuredClone(state);
      for(const changed of changes)changed({[key]:{newValue:structuredClone(state)}},"local");
    };
    const api={
      runtime:{id:"fixture",getURL:p=>"ext://"+p,onMessage:{addListener(fn){listener=fn;}},
        sendMessage:msg=>{
          if(msg.type==="response.approve")calls.approve++;
          return new Promise(resolve=>listener(msg,{id:"fixture",url:"ext://popup.html"},resolve));
        }},
      storage:{local:{getKeys:async()=>Object.keys(data),
        get:async names=>{
          calls.get++;
          if(window.failReads)throw new Error("storage read unavailable");
          const keys=Array.isArray(names)?names:[names];
          return Object.fromEntries(keys.map(name=>[name,structuredClone(data[name])]));
        },
        set:async patch=>{
          calls.set++;
          if(delay&&calls.set===1)await gate;
          if(reject&&calls.set===1)throw new Error("storage refused");
          if(failAfterWrite&&calls.set===1)window.failReads=true;
          for(const [name,state] of Object.entries(patch)) {
            data[name]=structuredClone(state);
            for(const changed of changes)changed({[name]:{newValue:structuredClone(state)}},"local");
          }
        }},onChanged:{addListener(fn){changes.push(fn);}}},
    };
    window.chrome=api;
  },{delay,reject,failAfterWrite});
  await page.addScriptTag({content:source("runtime/response-text.js")});
  await page.evaluate(()=>WebBridgeResponseText.installResponseWriter(chrome,()=>({provider:"TEST_WEB"})));
  const popup=source("popup.js");
  await page.addScriptTag({content:popup.slice(popup.indexOf("const responseRuleRequests ="))});
  await page.locator("#responseRules button").waitFor();
  return page;
}

test("delayed approval re-reads storage, prevents duplicates, then synchronizes automatically",{timeout:15000},async t=>{
  const page=await fixture(t);
  await page.evaluate(()=>{
    window.originalButton=document.querySelector("#responseRules button");
    originalButton.click();originalButton.click();
  });
  await page.waitForFunction(()=>calls.approve===1&&calls.set===1);
  assert.equal(await page.locator("#responseRules button").isDisabled(),true);
  await page.waitForFunction(()=>document.querySelector("#responseRules button")?.textContent.includes("미확정"));
  const before=await page.evaluate(()=>({...calls}));
  assert.ok(before.get>=3,"initial popup, writer, and post-timeout popup reads required");
  await page.locator("#responseRules button").click();
  await page.waitForFunction(count=>calls.get>count,before.get);
  assert.equal(await page.evaluate(()=>calls.approve),1);
  await page.evaluate(()=>releaseWrite());
  await page.waitForFunction(()=>document.querySelector("#responseRules button")?.textContent.includes("승인 완료"));
  assert.equal(await page.locator("#responseRules button").isDisabled(),true);
  assert.equal(await page.evaluate(()=>data[storageKey].versions[0].status),"ACTIVE");
  assert.equal(await page.evaluate(()=>calls.approve),1);
  assert.equal(await page.evaluate(()=>calls.set),1);
  await page.evaluate(()=>originalButton.dispatchEvent(new MouseEvent("click")));
  assert.equal(await page.evaluate(()=>calls.approve),1);
});

test("an already active version returns persisted without issuing another write",{timeout:15000},async t=>{
  const page=await fixture(t,{delay:false});
  await page.locator("#responseRules button").click();
  await page.waitForFunction(()=>document.querySelector("#responseRules button")?.textContent.includes("승인 완료"));
  const result=await page.evaluate(()=>chrome.runtime.sendMessage({type:"response.approve",provider:"TEST_WEB",version:"v1"}));
  assert.equal(result.status,"PERSISTED");
  assert.equal(result.ok,true);
  assert.equal(await page.evaluate(()=>calls.set),1);
  for(const status of ["ROLLED_BACK","SUPERSEDED"]){
    await page.evaluate(status=>{
      const state=structuredClone(data[storageKey]);state.versions[0].status=status;updateState(state);
    },status);
    const label=status==="ROLLED_BACK"?"롤백됨":"대체됨";
    await page.waitForFunction(label=>document.querySelector("#responseRules button")?.textContent.includes(label),label);
    assert.equal(await page.locator("#responseRules button").isDisabled(),true);
  }
  await page.evaluate(()=>updateState({versions:[],history:[]}));
  await page.waitForFunction(()=>document.querySelector("#responseRules")?.textContent.includes("현재 규칙 없음"));
});

test("confirmed failure state check rereads without repeating approval",{timeout:15000},async t=>{
  const page=await fixture(t,{delay:false,reject:true});
  await page.locator("#responseRules button").click();
  await page.waitForFunction(()=>document.querySelector("#responseRules button")?.textContent.includes("승인 실패"));
  await page.locator("#responseRules button").click();
  await page.waitForFunction(()=>document.querySelector("#responseRules button")?.textContent.includes("응답 본문 규칙 승인"));
  assert.equal(await page.evaluate(()=>calls.approve),1);
  assert.equal(await page.evaluate(()=>data[storageKey].versions[0].status),"AWAITING_APPROVAL");
});

test("a delayed storage rejection is discovered through a read-only approval status check",{timeout:15000},async t=>{
  const page=await fixture(t,{delay:true,reject:true});
  await page.locator("#responseRules button").click();
  await page.waitForFunction(()=>document.querySelector("#responseRules button")?.textContent.includes("미확정"));
  await page.evaluate(()=>releaseWrite());
  await page.waitForFunction(async()=> (await chrome.runtime.sendMessage({type:"response.approvalStatus",provider:"TEST_WEB",version:"v1"})).status === "FAILED");
  await page.locator("#responseRules button").click();
  await page.waitForFunction(()=>document.querySelector("#responseRules button")?.textContent.includes("응답 본문 규칙 승인"));
  assert.equal(await page.evaluate(()=>calls.approve),1);
  assert.equal(await page.evaluate(()=>calls.set),1);
  assert.equal(await page.evaluate(()=>data[storageKey].versions[0].status),"AWAITING_APPROVAL");
  await page.locator("#responseRules button").click();
  await page.waitForFunction(()=>document.querySelector("#responseRules button")?.textContent.includes("승인 완료"));
  assert.equal(await page.evaluate(()=>calls.approve),2);
});

test("a committed approval with failed reread restores a read-only check button",{timeout:15000},async t=>{
  const page=await fixture(t,{delay:false,failAfterWrite:true});
  await page.locator("#responseRules button").click();
  await page.waitForFunction(()=>data[storageKey].versions[0].status==="ACTIVE");
  await page.waitForFunction(()=>!document.querySelector("#responseRules button").disabled);
  assert.match(await page.locator("#responseRules button").textContent(),/상태 확인/);
  await page.locator("#responseRules button").click();
  assert.equal(await page.evaluate(()=>calls.approve),1);
  await page.evaluate(()=>{window.failReads=false;});
  await page.locator("#responseRules button").click();
  await page.waitForFunction(()=>document.querySelector("#responseRules button")?.textContent.includes("승인 완료"));
  assert.equal(await page.locator("#responseRules button").isDisabled(),true);
  assert.equal(await page.evaluate(()=>calls.approve),1);
});

test("a recreated popup discovers pending approval in the existing writer without repeating it",{timeout:15000},async t=>{
  const page=await fixture(t);
  await page.locator("#responseRules button").click();
  await page.waitForFunction(()=>document.querySelector("#responseRules button")?.textContent.includes("미확정"));
  await page.evaluate(()=>{clearPopupListeners();document.querySelector("#responseRules").replaceChildren();});
  const popup=source("popup.js");
  await page.addScriptTag({content:"(()=>{"+popup.slice(popup.indexOf("const responseRuleRequests ="))+"})()"});
  await page.waitForFunction(()=>document.querySelector("#responseRules button")?.textContent.includes("미확정"));
  await page.locator("#responseRules button").click();
  assert.equal(await page.evaluate(()=>calls.approve),1);
  await page.evaluate(()=>releaseWrite());
  await page.waitForFunction(()=>document.querySelector("#responseRules button")?.textContent.includes("승인 완료"));
  assert.equal(await page.evaluate(()=>calls.set),1);
});
