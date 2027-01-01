// One-time v2 bootstrap. No submit, recovery, clipboard, ACK or journal writes to the query.
import {createHash, randomUUID} from "node:crypto";
import {readFileSync, writeFileSync, existsSync} from "node:fs";
import {homedir} from "node:os";
import {join} from "node:path";
import {setTimeout as delay} from "node:timers/promises";
import {execFileSync} from "node:child_process";
import {createBridgeServer} from "../../src/server.js";
import {loadConfig} from "../../src/config.js";
import {WebSessionAdapter, createWebSessionBinding} from "../../src/runtime/web/index.js";
import {readQueryPromptInspectionTarget} from "../../src/orchestration/plain-sequential-query.js";
import {buildId} from "../../extension/build-id.js";

const version="0.2.133", old="0.2.132", provider="CHATGPT_WEB", root="https://chatgpt.com/";
const runId="query_749b39a9-0fb0-4934-a4d6-3a8c5959c3ff", deliveryId="plain_turn_212bd482-ec1a-4365-8d76-fb2e0f33b724";
const prefix="workflow-evidence/hierarchy-1171dec/H03-F02-X4-", base="workflow-evidence/hierarchy-1171dec/H04-F02-0133-", checkpoint=base+"handoff.jsonl";
const dir=join(homedir(),".app-web-agent-bridge","data","conversations");
const folder=join(dir,"plain-query-"+runId);
const json=file=>JSON.parse(readFileSync(file,"utf8"));
const hash=s=>createHash("sha256").update(s).digest("hex");
function check(ok,code){if(!ok) throw new Error(code);}
const config=loadConfig(), protectedOwners=json(prefix+"0128-preflight.json").protected;
const original=json(join(folder,"run.json")).roles.CRITIC.binding;
const {sessionId,tabId,windowId,documentId,frameId}=original;
const maintenanceTabId=Number(process.argv[3]);
const staged=json(base+"staged.json");
const previous={...staged.published,run:staged.runs[1].ledger,boot:hash(staged.release.extensionBootId),
  pair:"34fbc920300eeb34302f736be2f263a138d973e3247b6a965c548e87ba0e16e4"};
const published=json("scripts/managed-release.json");
check(published.version===version && published.buildId===buildId,"TARGET_PUBLICATION");
const prior=JSON.parse(readFileSync("workflow-evidence/hierarchy-1171dec/H04-F02-0132-handoff.jsonl","utf8").split("\n")[0]);
const journal=existsSync(checkpoint)?readFileSync(checkpoint,"utf8").trim().split("\n").map(JSON.parse):[];
function record(stage,fields={}){
  const event={stage,at:new Date().toISOString(),buildId,...fields};
  writeFileSync(checkpoint,JSON.stringify(event)+"\n",{flag:"a"});
  journal.push(event);
  console.log(stage);
}
async function get(path){
  const response=await fetch("http://127.0.0.1:8787/api/"+path,{headers:{authorization:"Bearer "+config.dashboard.token},signal:AbortSignal.timeout(15000)});
  check(response.ok,"HTTP_"+response.status+"_"+path.split("?")[0]);
  return response.json();
}
function ledger(){
  const run=json(join(folder,"run.json"));
  check(run.runId===runId && run.roles.CRITIC.turnId===deliveryId && run.roles.CRITIC.state==="SUBMITTING"
    && run.roles.JUDGE.state==="NOT_STARTED" && run.roles.CRITIC.sessionId===sessionId
    && hash(readFileSync(join(folder,"transcript.jsonl")))==="17fc6b61e51773345832a9ea8c57e1296c14bf90fce352d6e1d4096bf6c42b98","LEDGER_CHANGED");
  return hash(readFileSync(join(folder,"run.json")));
}
function owners(d,parked){
  const scopes=d.scopedDeliveries;
  check(!d.scopedDeliveriesTruncated && scopes.length===(parked?5:4) && protectedOwners.length===4
    && protectedOwners.every(p=>scopes.some(s=>s.sessionId===p.sessionId && s.runId===p.runId
      && s.deliveryId===p.deliveryId && s.tabId===p.tabId && s.frameId===p.frame && hash(s.documentId)===p.documentDigest)),"PROTECTED_SET");
  const target=parked?scopes.find(s=>s.deliveryId===deliveryId):d;
  check(target?.sessionId===sessionId && target.runId===runId && target.tabId===tabId
    && target.documentId===documentId && target.frameId===frameId
    && (parked?d.currentDeliveryId===null:d.currentDeliveryId===deliveryId && d.conversationUrl===root
      && d.bindingStatus==="AMBIGUOUS" && !d.responseObserved),"QUERY_OWNER");
}
const idle=t=>t?.ready===true && t.busy===false && t.generating===false && t.composerEmpty===true
  && t.attachmentsPresent===false && t.windowId===(t.tabId===maintenanceTabId?132559869:windowId) && t.frameId===0;
async function inspect(after=false,parked=null,transport=null){
  const h=await get("health"), snap=await get("selector-diagnostics"), d=snap.delivery;
  check(h.preservePendingDeliveries && h.release.extensionVersion===(after?version:old)
    && h.release.extensionBuildId===(after?buildId:previous.buildId),"RELEASE");
  const first=protectedOwners[0];
  const conversationUrl=json(join(dir,"plain-query-"+first.runId,"run.json")).roles.CRITIC.binding.conversationUrl;
  const review=await get("delivery-review?"+new URLSearchParams({currentDeliveryId:first.deliveryId,
    sessionId:first.sessionId,runId:first.runId,conversationUrl}));
  const scopes=review.extension.otherActiveDeliveries;
  check(scopes.length===d.scopedDeliveries.length && scopes.every(s=>d.scopedDeliveries.some(o=>
    o.currentDeliveryId===s.deliveryId && o.sessionId===s.sessionId && o.runId===s.runId && o.tabId===s.tabId)),"SCOPE_VIEWS");
  owners({...d,scopedDeliveries:scopes},!!parked);
  const tab=snap.tabs.find(t=>t.tabId===tabId);
  const url=tab?.url;
  check(url && hash(url)===staged.target.route
    && tab.windowId===windowId && snap.tabs.filter(t=>t.url===url).length===1,"CONVERSATION");
  if(parked){
    // Public diagnostics redact non-review session IDs. Verify the actual maintenance binding over authenticated transport.
    const inspector=new WebSessionAdapter({transport,provider});
    const live=await inspector.inspectDelivery().finally(()=>inspector.close());
    owners(live,true);
    check(live.sessionId===parked.maintenanceSessionId && live.runId===parked.maintenanceRunId
      && live.bindingStatus==="ROOT_READY" && !live.hasCompletedDelivery && !live.extensionBusy
      && live.tabId===(parked.sameWindowTab??maintenanceTabId) && snap.tabs.some(t=>t.tabId===live.tabId && t.windowId===(parked.sameWindowTab?windowId:132559869) && t.url===root) && live.conversationUrl===root && !d.responseObserved,"MAINTENANCE_OWNER");
  }
  if(after && parked) return {url};
  if(!after){
    const m=snap.tabs.find(t=>t.tabId===maintenanceTabId);
    check(idle(m) && m.url===root && hash(m.documentId)==="c1d1fd7913ff81368575ee84c07f92292cd51e5585c673ef3e5ce3d899e85dbf" && m.tabId!==tabId && !snap.preparationTabs.some(t=>t.tabId===m.tabId && t.sessionId) && !d.scopedDeliveries.some(s=>s.tabId===m.tabId),"MAINTENANCE_TAB");
  }
  check(idle(tab) && (after ? tab.runtimeVersion===version : tab.runtimeVersion===old && hash(tab.documentId)==="f0a69f9cb53317c5c0b13f92156717d2aaca49b898a1d1f96ca88f9126fd381c"),"LIVE_TAB");
  const q=await get("message-dom-inspection?"+new URLSearchParams({runId,controllerMessageId:deliveryId,conversationUrl:url}));
  check(q.result==="FOUND" && q.tabId===tabId && q.adjacentAssistantMessageId && q.userMessageId
    && q.body.sha256==="45d8d2ab06cb49fd804c8b15c968938fa84cd3346cf95fd752737ce551e0cc68"
    && await readQueryPromptInspectionTarget(dir,runId,deliveryId,url,{documentId,sessionId,windowId,tabId,userId:q.userMessageId}),"MESSAGE_PAIR");
  return {url,receiver:tab.runtimeVersion,bodyMatch:q.bodyMatch,projection:q.inlineCode?.projectionMatches,pair:hash(JSON.stringify([q.userMessageId,q.adjacentAssistantMessageId])),run:ledger(),release:h.release};
}
async function select(transport,payload){
  const requestId=randomUUID();
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>finish(null),20000);
    function finish(result){
      clearTimeout(timer);
      transport.off("message",receive);
      if(!result || result.status==="REJECTED") reject(new Error(result?.code??"SELECT_TIMEOUT"));
      else resolve(result);
    }
    function receive(m){if(m.type==="extension.delivery.scope-selected" && m.requestId===requestId) finish(m.payload);}
    transport.on("message",receive);
    transport.send({type:"controller.delivery.select-scope",requestId,payload});
  });
}

async function transition(){
  check(process.env.BRIDGE_ISOLATED_PLAIN_WORKER==="1" && process.env.BRIDGE_PRESERVE_PENDING_DELIVERIES==="1","ENV");
  const bridge=createBridgeServer({runtimeConfig:config,preservePendingDeliveries:true});
  const transport=bridge.extensionTransport;
  let peer;
  transport.on("message",m=>{if(m.type==="extension.hello" && transport.authenticated) peer=m.payload;});
  await bridge.listen();
  try {
    for(let i=0;i<225 && (!peer || !transport.responsive);i++) await delay(200);
    check(peer && transport.authenticated && peer.pendingReloadProtocol===2 && peer.extensionIdentity
      && !peer.busy && /^[a-f0-9]{64}$/u.test(peer.pendingReloadSha256),"HELLO");
    await bridge.getLiveRuntime();
    const identity=peer.extensionIdentity;
    let saved=journal.find(e=>e.stage==="PREPARED");
    if(!saved){
      check(peer.version===old && peer.currentDeliveryId===deliveryId,"ORIGINAL_PEER");
      const {pair,run}=await inspect();
      check(pair===previous.pair && run===previous.run && hash(peer.bootId)===previous.boot
        && hash(identity)===prior.identity && peer.buildId===previous.buildId,"SOURCE_DIGEST");
      const maintenanceRunId=randomUUID();
      record("PREPARED",{maintenanceRunId,maintenanceSessionId:"web_maintenance_"+maintenanceRunId,
        maintenanceTabId,originalSha256:peer.pendingReloadSha256,identity:hash(identity),boot:hash(peer.bootId),pair,run});
      saved=journal.at(-1);
    }
    check(saved.buildId===buildId && saved.identity===hash(identity) && saved.maintenanceTabId===maintenanceTabId
      && saved.run===ledger(),"CHECKPOINT");
    const {maintenanceRunId,maintenanceSessionId,originalSha256}=saved;
    if(peer.version===old){
      check(hash(peer.bootId)===saved.boot && peer.buildId===previous.buildId,"OLD_BOOT");
      if(peer.currentDeliveryId===deliveryId){
        check(originalSha256===peer.pendingReloadSha256 && (await inspect()).pair===saved.pair,"BEFORE_PARK");
        const adapter=new WebSessionAdapter({transport,provider});
        const binding=createWebSessionBinding({sessionId:maintenanceSessionId,runId:maintenanceRunId,
          conversationUrl:null,conversationId:null,tabId:null,windowId:null,title:null,
          lastObservedUserMessageId:null,lastObservedAssistantMessageId:null,bindingStatus:"NEEDS_REBIND"});
        await adapter.rebind({binding,tabId:maintenanceTabId,focus:false}).finally(()=>adapter.close());
      }
      check((await inspect(false,saved,transport)).pair===saved.pair && ledger()===saved.run,"PARK_CHECK");
      record("PARKED");
      const ready=await bridge.prepareUpdate(version,{expectedParkedBuildId:buildId,expectedBuildId:buildId,keepServing:true});
      check(ready.status==="RELOADED" && ready.parkedDeliveriesVerified && ready.bootId===peer.bootId,ready.reason??"UPDATE");
      record("RELOADED",{parkedSha256:peer.pendingReloadSha256,boot:hash(peer.bootId)});
    }
    const reload=journal.find(e=>e.stage==="RELOADED");
    console.log("BOOT",hash(peer.bootId),peer.pendingReloadSha256);
    check(peer.version===version && peer.buildId===buildId && peer.extensionIdentity===identity
      && reload?.boot===hash(peer.bootId) && reload.boot!==saved.boot,"NEW_BOOT");
    if(peer.currentDeliveryId===null){
      check(peer.pendingReloadSha256===reload.parkedSha256 && ledger()===saved.run,"PARK_DIGEST");
      const {url}=await inspect(true,saved,transport);
      const snapshot=await get("selector-diagnostics");
      const roots=snapshot.tabs.filter(t=>t.windowId===windowId && t.url===root);
      if(process.argv[2]==="refocus"){
        const a=new WebSessionAdapter({transport,provider});
        await a.focusCandidateTab({tabId,url}).finally(()=>a.close());
        execFileSync("powershell.exe",["-NoProfile","-Command","Start-Process -FilePath 'C:/Program Files/Google/Chrome/Application/chrome.exe' -ArgumentList 'https://chatgpt.com/' -WindowStyle Hidden"]);
        await delay(5500);
        console.log((await get("selector-diagnostics")).tabs.filter(t=>t.url===root).map(t=>[t.tabId,t.windowId,idle(t),hash(t.documentId||"")]));
        return;
      }
      const m=roots.find(t=>t.tabId===132559899);
      console.log("ROOT",m?.ready,m?.composerEmpty,m?.attachmentsPresent,m?.pageStatus,m?.runtimeVersion);
      check(process.argv[2]==="restore" && idle(m) && m.runtimeVersion===version && hash(m.documentId)==="4f2d037000573d1151a7dc45b7866a87e17b9bd6e2d89d2322a09d5aed80eea3" && !snapshot.preparationTabs.some(t=>t.tabId===m.tabId&&t.sessionId) && !snapshot.delivery.scopedDeliveries.some(s=>s.tabId===m.tabId),"ROOT");
      const adapter=new WebSessionAdapter({transport,provider});
      const binding=createWebSessionBinding({sessionId:maintenanceSessionId,runId:maintenanceRunId,conversationUrl:null,conversationId:null,tabId:null,windowId:null,title:null,lastObservedUserMessageId:null,lastObservedAssistantMessageId:null,bindingStatus:"NEEDS_REBIND"});
      await adapter.rebind({binding,tabId:m.tabId,focus:false}).finally(()=>adapter.close());
      await inspect(true,{...saved,sameWindowTab:m.tabId},transport);
      record("SAME_WINDOW",{sameWindowTab:m.tabId});
      const result=await select(transport,{sessionId,runId,deliveryId,provider,conversationUrl:root,conversationId:null,
        maintenanceSessionId,maintenanceRunId,maintenanceRootUrl:root,extensionIdentity:identity,
        slot:{tabId,windowId,documentId,frameId},handoff:{originalSha256,parkedSha256:reload.parkedSha256,
          protectedCount:4,observedUrl:url}});
      check(result.restoredSha256===originalSha256 && result.currentDeliveryId===deliveryId,"RESTORE");
      record("RESTORED",{originalSha256,liveProof:!!result.proof});
      transport.setBinding(createWebSessionBinding(original));
    } else check(peer.currentDeliveryId===deliveryId && peer.pendingReloadSha256===originalSha256,"RECONNECT");
    const current=await inspect(true);
    check(current.pair===saved.pair && current.run===saved.run,"POSTCHECK");
    record("VERIFIED",{pair:current.pair,run:current.run});
  } finally {await bridge.close();}
}

async function main(){
  const mode=process.argv[2];
  check(config.port===8787 && json("extension/manifest.json").version===version && Number.isSafeInteger(maintenanceTabId),"CONFIG");
  execFileSync(process.execPath,["scripts/sync-provider-catalog.mjs",...(mode==="verify"?["--check-published"]:[])]);
  if(mode==="verify"){
    const {run,pair,release,receiver,bodyMatch,projection}=await inspect(true);
    const before=journal.find(e=>e.stage==="PREPARED"), reload=journal.find(e=>e.stage==="RELOADED");
    check(before?.run===run && before.pair===pair && release.runtimeReady && release.serverVersion===version
      && reload?.boot===hash(release.extensionBootId) && before.buildId===buildId,"MANAGED_VERIFY");
    record("MANAGED",{run,pair,receiver,bodyMatch,projection,pid:release.serverProcessId,protectedCount:4});
    return;
  }
  check(previous.version===old && previous.buildId==="build-d78933e320ca81de37397107218740d95762f4885949254c73589632f610297b","PUBLICATION");
  if(["refocus","restore"].includes(mode)||mode==="apply") return transition();
  check(mode==="preflight","MODE");
  const {release,pair,run}=await inspect();
  check(pair===previous.pair && run===previous.run && hash(release.extensionBootId)===previous.boot,"SOURCE_CHECK");
  check(release.runtimeReady && release.serverVersion===old,"MANAGED_SOURCE");
  console.log("PREFLIGHT_OK",release.serverProcessId,buildId);
}
main().catch(error=>{ console.error(error.code,error.message,error.stack?.split("\n").slice(1,4));process.exitCode=1; });
