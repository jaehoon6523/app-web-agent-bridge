import {readFileSync,writeFileSync,mkdtempSync,cpSync,rmSync,existsSync,mkdirSync,appendFileSync} from "node:fs";
import {execFileSync} from "node:child_process";
import {randomUUID,randomBytes,createHash} from "node:crypto";
import {join,resolve} from "node:path";
import {pathToFileURL} from "node:url";
import assert from "node:assert/strict";
import {setTimeout as wait} from "node:timers/promises";
import vm from "node:vm";
import {bundle} from "../provider-sdk/build.mjs";
import {fixture} from "../provider-sdk/conformance-tests/lyra/lyra-fixture.mjs";
import {approved} from "../src/domain/approved-web-providers.js";

import fs from "node:fs";
const mode=process.argv[3]??"normal";
const out=resolve(process.argv[2]);
assert(!existsSync(join(out,"events.jsonl")),"Use a new output directory");
mkdirSync(out,{recursive:true});
const stage=mkdtempSync(join(process.cwd(),".lyra-wf-"));
const db=join(stage,".agent-controller");
const hash=x=>createHash("sha256").update(x).digest("hex");
const read=p=>readFileSync(join(stage,p),"utf8");
const load=p=>import(pathToFileURL(join(stage,p)).href);
let seq=0,bridge,clicks=0,injected=false;
const inject=info=>{injected=true;trace("INJECT",{mode,...info})};
const trace=(event,info={})=>{
  const line=JSON.stringify({seq:++seq,at:new Date(),event,...info});
  appendFileSync(join(out,"events.jsonl"),line+"\n");console.log(line);
};
const event=()=>({handlers:[],addListener(fn){this.handlers.push(fn)},removeListener(fn){this.handlers=this.handlers.filter(x=>x!==fn)},emit(...a){for(const fn of this.handlers)fn(...a)}});
const message=(ev,m,sender)=>new Promise((ok,fail)=>{
  let async=false;
  for(const fn of ev.handlers) if(fn(structuredClone(m),sender,r=>ok(structuredClone(r)))===true)async=true;
  if(!async)ok(undefined);
});
const until=async(fn,label)=>{for(let i=0;i<550;i++){const v=fn();if(v)return v;await wait(100)}throw Error("timeout "+label)};
async function main(){try {
 for(const dir of ["src","public","extension","provider-sdk/page-sdk.js","scripts/sync-provider-catalog.mjs","package.json"])cpSync(dir,join(stage,dir),{recursive:true});
 const {spec,source}=await bundle("provider-sdk/conformance-tests/lyra");
 const {provider,rootUrl,conversationPrefix:route,idGrammar}=spec;
 const script="runtime/providers/candidate.js";
 writeFileSync(join(stage,"extension",script),source);
 writeFileSync(join(stage,"src/domain/approved-web-providers.js"),"export const approved="+JSON.stringify([...approved,{provider,rootUrl,route,idGrammar,recovery:"exact-pair",enabledWorkflows:["plain","review"],scripts:[script]}])+";");
 execFileSync(process.execPath,["scripts/sync-provider-catalog.mjs","--write"],{cwd:stage});
 const manifest=JSON.parse(read("extension/manifest.json"));
 const {createBridgeServer}=await load("src/server.js");
 const token=randomBytes(32).toString("hex"),sharedSecret=randomBytes(32).toString("hex"),extensionIdentity=randomUUID();
 const origin="http://127.0.0.1:0";
 bridge=createBridgeServer({runtimeConfig:{host:"127.0.0.1",port:0,baseUrl:origin,demoMode:false,workspace:stage,
  persistence:{databasePath:join(db,"controller.sqlite"),artifactDirectory:join(db,"artifacts")},
  codex:{executablePath:process.execPath},dashboard:{token},webExtension:{enabled:true,sharedSecret,expectedExtensionIdentity:extensionIdentity},relay:{webResponseTimeoutMs:30000}}});
 await bridge.listen();
 const base="http://127.0.0.1:"+bridge.server.address().port;
 const data={controllerUrl:base.replace("http:","ws:")+"/ws/extension",sharedSecret,extensionIdentity};
 const onChanged=event(),inbox=event(),pages=new Map(),responses=new Map();
 let serial=10,active=0;
 const area={async get(keys){return structuredClone(Object.fromEntries(Object.entries(data).filter(([k])=>!Array.isArray(keys)||keys.includes(k))))},
 async set(values){
   const changes={};
   for(const [k,v] of Object.entries(structuredClone(values))){
     if(JSON.stringify(data[k])===JSON.stringify(v))continue;
     changes[k]={oldValue:data[k],newValue:v};data[k]=v;
   }
   if(["currentDeliveryId","completedDelivery","lastAcknowledgedDelivery","lastBoundSessionId"].some(k=>k in changes))
     trace("storage.set",{session:data.lastBoundSessionId,owner:data.currentDeliveryId,completed:data.completedDelivery?.turnId,receipt:data.completedDelivery?.evidence?.decisionEvidence?.status,ack:data.lastAcknowledgedDelivery?.deliveryId});
   queueMicrotask(()=>onChanged.emit(changes,"local"));
 },async remove(keys){for(const k of [keys].flat())delete data[k]}};
 const tab=id=>{const p=pages.get(id);if(!p)throw Error("No tab with id "+id);
 return {id,windowId:1,active:id===active,incognito:false,status:"complete",url:p.doc.location.href,title:p.doc.title,index:id-11}};
 const tabs={onActivated:event(),onUpdated:event(),onCreated:event(),onRemoved:event(),get:async id=>tab(id),
 async query(q={}){return [...pages.keys()].map(tab).filter(t=>(!q.active||t.active)&&(!q.url||[q.url].flat().some(u=>u.endsWith("*")?t.url.startsWith(u.slice(0,-1)):t.url===u)))},
 async update(id,patch){if(patch.active)active=id;return tab(id)},
 async remove(id){pages.delete(id);tabs.onRemoved.emit(id,{windowId:1,isWindowClosing:false})},
 async sendMessage(id,m){
   if(m.type==="agent.prompt"&&mode==="M04"&&clicks===2&&!injected){
     const p=pages.get(id);
     p.env.seedHistory();
     const stale=[...responses.values()][0];
     p.env.streamTo(stale);
     inject({oldReply:hash(stale)});
   }
   if(m.type==="agent.prompt"&&mode==="M10"&&clicks===1&&!injected){
     const previous=pages.get(id);
     await tabs.create({url:previous.doc.location.href,active:true,reload:id});
     inject({fault:"new document after JUDGE preflight",id});
   }
   const r=await message(pages.get(id).listener,m,{});if(m.type!=="agent.ping"||!r?.ready)trace(m.type,{id,code:r?.code,ok:r?.ok,error:r?.message});return r},
 async create({url,active:focus,reload}){
   const id=reload??++serial;
   const env=fixture(spec,{initialUrl:url,autoComplete:false});
   const doc=env.doc,listener=event(),window={};window.top=window;
   pages.set(id,{doc,listener,env});
   if(focus!==false||!active)active=id;
   Object.assign(doc,{readyState:"complete",hasFocus:()=>id===active});
   Object.defineProperty(doc,"visibilityState",{get:()=>id===active?"visible":"hidden"});
   const observers=new Set();
   const click=env.send.onclick;
   env.send.onclick=()=>{
     const input=env.composer.value;
     clicks++;
     click();
     const q=input.match(/case-[a-f0-9-]{36}/)?.[0];assert(q);
     const prior=responses.get(q);
     if(prior)assert(input.includes(prior),"missing critic reply in judge prompt");
     const answer=(prior?"decision-":"review-")+hash(input);
     responses.set(q,answer);
     doc.location.href=new URL(route+"s"+id,rootUrl).href;
     trace("DOM_CLICK",{id,q,input:hash(input),answer:hash(answer),priorIncluded:!!prior});
     const assistant=()=>env.history.querySelectorAll("article[data-lyra-message]").at(-1);
     if(mode==="M07"&&!prior){
       assistant().setAttribute("data-message-key",env.history.querySelectorAll("article[data-lyra-message]")[0].getAttribute("data-message-key"));
       inject({fault:"duplicate key"});return;
     }
     if(mode==="M06"&&!prior){
       env.streamTo("FOREIGN_PROVIDER_MESSAGE");
       assistant().setAttribute("data-speaker","foreign");
       doc.location.href="https://claude.ai/chat/synthetic";
       inject({fault:"foreign provider navigation"});return;
     }
     if(mode==="M05"&&prior){
       env.stop.click();inject({fault:"cancelled generation"});return;
     }
     const delay=mode==="M01"&&!prior?5300:120;
     if(delay>120)inject({delay});
     setTimeout(()=>{
       if(delay>120)assert.equal(clicks,1);
       env.streamTo(answer);env.finish();for(const fn of observers)fn([]);
       trace("DOM_COMPLETE",{id,answer:hash(answer)});
     },delay);
   };
   const runtime={getManifest:()=>manifest,onMessage:listener,sendMessage:m=>message(inbox,m,{tab:tab(id),frameId:0,url:doc.location.href})};
   const ctx=vm.createContext({document:doc,window,location:doc.location,URL,crypto,TextEncoder,TextDecoder,AbortController,DOMException,performance,console,
    MutationObserver:class{constructor(fn){this.fn=fn}observe(){observers.add(this.fn)}disconnect(){observers.delete(this.fn)}},
    setTimeout,clearTimeout,setInterval,clearInterval,structuredClone,chrome:{runtime}});
   for(const file of manifest.content_scripts.find(g=>g.matches.includes(new URL(url).origin+"/*")).js)
     vm.runInContext(read("extension/"+file),ctx,{filename:file});
   trace("tab.create",{id,url});return tab(id);
 }};
 const win={id:1,type:"normal",focused:true,state:"normal",incognito:false};
 globalThis.chrome={tabs,windows:{onFocusChanged:event(),get:async()=>win,getCurrent:async()=>win,getLastFocused:async()=>win,update:async()=>win,getAll:async()=>[{...win,tabs:await tabs.query()}]},
  runtime:{id:"a".repeat(32),getManifest:()=>manifest,onMessage:inbox,onStartup:event(),onInstalled:event(),sendMessage:async()=>{}},
  storage:{local:area,onChanged},alarms:{onAlarm:event(),create(){},clear(){}},action:{setBadgeText(){},setBadgeBackgroundColor(){}}};
 bridge.extensionTransport.on("message",m=>trace("wire.in",{type:m.type,id:m.requestId,code:m.payload?.code,message:m.payload?.message}));
 if(mode==="M02"||mode==="M08"){
   const mk=fs.mkdtempSync;
   fs.mkdtempSync=(prefix,...args)=>{
     if(String(prefix).endsWith(".staging-")&&clicks===(mode==="M02"?1:2)){
       inject({fault:"ENOSPC",clicks});
       throw Object.assign(Error("synthetic full disk"),{code:"ENOSPC"});
     }
     return mk(prefix,...args);
   };
 }
 globalThis.WebSocket=class extends WebSocket {
   send(raw){
     const m=JSON.parse(raw);
     if(m.type==="web.delivery.acknowledged" && mode==="M03"&&!injected){
       inject({drop:m.type,turnId:m.requestId});return;
     }
     return super.send(raw);
   }
   constructor(url){
     super(url);
     this.addEventListener("message",e=>{
       const m=JSON.parse(e.data);
       if(m.type!=="controller.auth.challenge")trace("wire.out",{type:m.type,id:m.requestId});
     });
   }
 };
 await load("extension/background.js");
 await until(()=>bridge.extensionTransport.authenticated,"authentication");
 trace("authenticated");
 await wait(250);
 const listeners=()=>["message","runtimeEvent","diagnostic"].map(k=>bridge.extensionTransport.listenerCount(k));
 const counts=listeners();
 for(let i=0;i<(["normal","M04"].includes(mode)?2:1);i++){
   const question="case-"+randomUUID();
   const res=await fetch(base+"/api/plain-sequential-query",{method:"POST",headers:{authorization:"Bearer "+token,origin,"content-type":"application/json"},
     body:JSON.stringify({provider,requestId:randomUUID(),question,evidence:"synthetic data for "+question})});
   const body=await res.json();
   trace("POST",{status:res.status,code:body.code,runId:body.run?.runId});
   assert.equal(res.status,202,JSON.stringify(body));
   const dir=join(db,"plain-query-"+body.run.runId);
   let run=await until(()=>{try{const r=JSON.parse(readFileSync(join(dir,"run.json"),"utf8"));return ["COMPLETED","RECOVERY_REQUIRED","FAILED"].includes(r.status)&&r}catch{return false}},"terminal state");
   trace("run",{status:run.status,error:run.error});
   if(mode!=="normal"&&(mode!=="M04"||i===1))assert(injected,"fault not reached");
   if(mode==="M03"){
     assert.equal(run.status,"RECOVERY_REQUIRED");
     const retry=await fetch(base+"/api/plain-sequential-query/"+run.runId+"/resume",{method:"POST",
       headers:{authorization:"Bearer "+token,origin,"content-type":"application/json"},body:JSON.stringify({provider})});
     trace("resume",{status:retry.status});assert.equal(retry.status,202);
     run=await until(()=>{try{const r=JSON.parse(readFileSync(join(dir,"run.json"),"utf8"));return r.status==="COMPLETED"&&r}catch{return false}},"resume");
   }
   if(["M02","M04","M05","M06","M07","M08","M10"].includes(mode)&&injected){
     assert.equal(run.status,"RECOVERY_REQUIRED");
     assert.equal(clicks,({M04:2,M05:2,M08:2})[mode]??1);
     assert.notEqual(run.roles.JUDGE.state,"ACK_CONFIRMED");
     const failed=run.roles[["M05","M08","M10"].includes(mode)?"JUDGE":"CRITIC"];
     assert(!failed.browserReceipt && !failed.response);
     assert.notEqual(data.lastAcknowledgedDelivery?.deliveryId,failed.turnId);
     if(["M02","M06","M07"].includes(mode))assert.equal(run.roles.JUDGE.state,"NOT_STARTED");
     if(["M02","M08"].includes(mode))assert(data.currentDeliveryId);
     trace("GUARD_OBSERVED",{mode,clicks,owner:data.currentDeliveryId,critic:run.roles.CRITIC.state,judge:run.roles.JUDGE.state});
     break;
   }
   assert.equal(run.status,"COMPLETED");
   assert.equal(run.provider,provider);
   assert.equal(clicks,2*(i+1));
   assert(run.roles.JUDGE.text.includes(run.roles.CRITIC.response));
   for(const role of Object.values(run.roles)){
     assert.equal(role.state,"ACK_CONFIRMED");
     const receipt=role.browserReceipt;
     assert.equal(receipt.status,"PERSISTED");assert.equal(receipt.deliveryId,role.turnId);
     assert.equal(readFileSync(join(db,receipt.relativePath,"response-extracted.txt"),"utf8"),role.response);
     assert.equal(hash(role.response),receipt.response.sha256);
   }
   assert.equal(data.completedDelivery,null);
   assert.deepEqual(listeners(),counts);
   trace("verified",{runId:run.runId,clicks,counts});
   assert.equal(data.currentDeliveryId,null);
   await wait(200);
 }
} finally {
 if(existsSync(db))for(const name of (await import("node:fs")).readdirSync(db))if(/^(plain-query-|decision-evidence-)/.test(name))cpSync(join(db,name),join(out,name),{recursive:true});
 try{await bridge?.close()}finally{rmSync(stage,{recursive:true,force:true})}
}
}
main().then(()=>{trace("TEST_EXIT",{code:0});process.exit(0)},e=>{trace("TEST_EXIT",{code:1});console.error(e);process.exit(1)});
