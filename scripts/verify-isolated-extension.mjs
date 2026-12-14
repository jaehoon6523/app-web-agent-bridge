import { chromium } from 'playwright-core';
import { randomBytes,randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { mkdtempSync,rmSync,existsSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import { loadConfig } from '../src/config.js';
import { createBridgeServer } from '../src/server.js';
const report=(stage,data={})=>console.log(JSON.stringify({at:new Date().toISOString(),stage,...data}));
const root=mkdtempSync(path.join(os.tmpdir(),'bridge-pair-proof-'));
const profile=path.join(root,'profile'), ext=path.resolve('extension');
const executablePath=process.env.UI_BROWSER_EXECUTABLE||chromium.executablePath();
const free=createServer().listen(0,'127.0.0.1');
await once(free,'listening');
const port=free.address().port;await new Promise(done=>free.close(done));
const secret=randomBytes(32).toString('hex'), token=randomBytes(32).toString('hex'), initial=randomUUID();
const cfg=loadConfig({cwd:root,env:{PORT:String(port),WORKSPACE:root,WEB_EXTENSION_SHARED_SECRET:secret,WEB_EXTENSION_EXPECTED_IDENTITY:initial,DASHBOARD_TOKEN:token,DEMO_MODE:'false'}});
const endpoint=cfg.baseUrl+'/api/extension-pairing';
const headers={Authorization:'Bearer '+token,Origin:cfg.baseUrl,'Content-Type':'application/json'};
async function state(body){
 const res=await fetch(endpoint,{headers,method:body?'POST':'GET',body:body?JSON.stringify(body):undefined});
 const j=await res.json();if(!res.ok)throw Error(j.code||'HTTP_'+res.status);return j;
}
async function until(predicate,label){
 const end=Date.now()+20000;
 do {const value=await predicate();if(value)return value;await new Promise(done=>setTimeout(done,250));}while(Date.now()<end);
 throw Error(label);
}
let identity,extension;
try {
 assert(existsSync(executablePath),'Managed Chromium not installed');
 for(const round of [1,2]){
  const bridge=createBridgeServer({runtimeConfig:cfg});
  let ctx;
  try{
   await bridge.listen();report('server',{round,port,live:!cfg.demoMode});
   ctx=await chromium.launchPersistentContext(profile,{headless:true,channel:'chromium',executablePath,
    args:['--disable-extensions-except='+ext,'--load-extension='+ext,'--no-first-run','--no-default-browser-check','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost']});
   const worker=ctx.serviceWorkers()[0]??await ctx.waitForEvent('serviceworker',{timeout:15000});
   const url=new URL(worker.url());
   assert.equal(url.protocol,'chrome-extension:');assert.equal(url.pathname,'/background.js');
   if(round===2)assert.equal(url.host,extension);
   extension=url.host;
   report('mv3',{round,browser:ctx.browser()?.version(),extension,profileCreated:existsSync(path.join(profile,'Default'))});
   const page=await ctx.newPage();
   await page.goto('chrome-extension://'+extension+'/popup.html');
   const controller=page.locator('#controllerUrl');
   if(round===1){
    await page.locator('details.settings summary').click();
    await until(async()=>await controller.inputValue(),'CONFIG_NOT_LOADED');
    report('initial-config',{port:new URL(await controller.inputValue()).port});
    await controller.fill('ws://127.0.0.1:'+port+'/ws/extension');
    await page.locator('#sharedSecret').fill(secret);
    await page.locator('#save').click();
    const s=await until(async()=>{const x=await state();return x.approvalAvailable&&x;},'NO_VERIFIED_CANDIDATE');
    assert.equal(s.currentIdentity,initial);assert.equal(s.authenticated,false);
    await page.reload();
    identity=s.candidate.identity;
    const observed=await page.evaluate(async()=> (await chrome.runtime.sendMessage({type:'bridge.getState'})).state?.extensionIdentity);
    assert.equal(observed,identity);
    report('identity-match',{round});
    const approval=await state({candidateIdentity:identity,expectedCurrentIdentity:initial,unresolvedStateConfirmed:true});
    assert.equal(approval.status,'APPROVED');report('approval-audited');
    await page.locator('details.settings summary').click();
    await page.locator('#reconnect').click();
   }
   await until(async()=>{const s=await state();return s.currentIdentity===identity&&s.authenticated&&bridge.extensionTransport.responsive;},'NO_AUTHENTICATED_TRANSPORT');
   report('authenticated',{round,identityMatch:true,responsive:true});
  }finally{try{await ctx?.close();}finally{await bridge.close();}}
 }
 report('complete',{rounds:2});
}finally{rmSync(root,{recursive:true,force:true,maxRetries:3});}
