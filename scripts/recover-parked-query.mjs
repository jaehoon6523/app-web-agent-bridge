import { createHash, randomUUID } from "node:crypto";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import net from "node:net";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const legacyRoot = path.join(projectRoot, ".agent-controller", "bridge-gui-baseline-cdf0b2b8");
const targetRunId = "query_d80ec52f-9b67-4e15-9c25-452dac11d063";
const targetDeliveryId = "plain_turn_7b070971-0d13-48af-8473-0eeaae4cab13";

export function projectOwnerEvidence(run, review) {
  const role = run?.roles?.CRITIC;
  const expected = {runId:run?.runId, sessionId:role?.sessionId, currentDeliveryId:role?.turnId,
    conversationUrl:role?.binding?.conversationUrl};
  const server = review?.server;
  const record = server?.records?.length === 1 ? server.records[0] : null;
  const extension = review?.extension;
  const ownerMatches = Boolean(role && record && extension
    && record.runId === expected.runId && record.sessionId === expected.sessionId
    && record.deliveryId === expected.currentDeliveryId && record.conversationUrl === expected.conversationUrl
    && record.active === true && record.responseStored === false
    && extension.currentDeliveryId === expected.currentDeliveryId
    && extension.runId === expected.runId && extension.sessionId === expected.sessionId
    && extension.conversationUrl === expected.conversationUrl);
  const recoverable = ownerMatches && server.status === "MATCHED" && server.otherActive === false
    && extension.exact === true && extension.ackConfirmed === false && extension.hasCompletedDelivery === false
    && extension.otherActive === false && extension.extensionBusy === false
    && extension.pageBusy === false && extension.generating === false && extension.activeRequestId === null
    && record.runStatus === "RECOVERY_REQUIRED";
  const prompt = typeof role?.text === "string" ? Buffer.from(role.text, "utf8") : null;
  return Object.freeze({expected, record, extension, ownerMatches, recoverable,
    promptEvidence:prompt ? Object.freeze({utf8Bytes:prompt.length,
      sha256:createHash("sha256").update(prompt).digest("hex")}) : null});
}

export function assertParkedScope(snapshot, owner, maintenance) {
  const scopes = snapshot?.scopedDeliveries ?? [];
  const matches = scopes.filter(scope => scope.deliveryId === owner.currentDeliveryId
    && scope.sessionId === owner.sessionId && scope.runId === owner.runId
    && scope.conversationUrl === owner.conversationUrl);
  if (snapshot?.currentDeliveryId !== null || snapshot?.completedDelivery != null
    || snapshot?.extensionBusy !== false || scopes.length !== 1 || matches.length !== 1) {
    throw Object.assign(new Error("The extension did not confirm one exact parked Delivery scope."),
      {code:"PARKED_SCOPE_UNCONFIRMED"});
  }
  const [scope] = matches;
  if (scope.documentId !== maintenance.expectedDocumentId || scope.tabId !== maintenance.expectedTabId
    || scope.frameId !== 0 || scope.conversationUrl !== owner.conversationUrl) {
    throw Object.assign(new Error("The parked Delivery tab/document differs from its pre-handoff owner."),
      {code:"PARKED_OWNER_CHANGED"});
  }
  return scope;
}

function parseArgs(argv) {
  const values = new Map();
  for (let i=0;i<argv.length;i++) {
    const arg=argv[i];
    if (arg === "--help" || arg === "-h") values.set("help",true);
    else if (arg === "--execute") values.set("execute",true);
    else if (arg === "--prepare-handoff") values.set("prepare",true);
    else if (arg === "--plan") values.set("execute",false);
    else if (arg.startsWith("--") && argv[i+1] && !argv[i+1].startsWith("--")) values.set(arg.slice(2),argv[++i]);
    else throw new Error(`Unsupported argument: ${arg}`);
  }
  return {help:values.get("help")===true,execute:values.get("execute") === true,prepare:values.get("prepare")===true,
    preflightFile:values.get("preflight-file")??null,runId:values.get("run-id") ?? targetRunId,
    deliveryId:values.get("delivery-id") ?? targetDeliveryId,
    maintenanceTabId:values.has("maintenance-tab-id") ? Number(values.get("maintenance-tab-id")) : null};
}

async function portIsFree(host, port) {
  const probe=net.createServer();
  try { await new Promise((resolve,reject)=>{probe.once("error",reject);probe.listen(port,host,resolve);}); return true; }
  catch(error) { if (error.code === "EADDRINUSE") return false; throw error; }
  finally { if (probe.listening) await new Promise(resolve=>probe.close(resolve)); }
}

async function readJson(response) {
  const text=await response.text();
  try { return JSON.parse(text); } catch { throw Object.assign(new Error(`Bridge returned non-JSON HTTP ${response.status}.`),{code:"BRIDGE_RESPONSE_INVALID",status:response.status}); }
}

async function authenticatedRead(baseUrl, token, pathname) {
  return fetch(new URL(pathname,baseUrl),{headers:{authorization:`Bearer ${token}`}});
}

async function runPlan({runId,deliveryId,baseUrl,token}) {
  const runResponse=await authenticatedRead(baseUrl,token,`/api/plain-sequential-query?runId=${encodeURIComponent(runId)}`);
  const payload=await readJson(runResponse);
  if(!runResponse.ok) throw Object.assign(new Error(`Run query HTTP ${runResponse.status}: ${payload.code ?? "UNKNOWN"}`),{code:payload.code ?? "RUN_QUERY_FAILED"});
  const role=payload.run?.roles?.CRITIC;
  const expected={runId:payload.run?.runId,sessionId:role?.sessionId,currentDeliveryId:role?.turnId,conversationUrl:role?.binding?.conversationUrl};
  if(expected.currentDeliveryId!==deliveryId) throw Object.assign(new Error("The Run record identifies a different Delivery."),{code:"DELIVERY_ID_MISMATCH"});
  const query=new URLSearchParams(Object.fromEntries(Object.entries(expected).filter(([,v])=>v!==undefined&&v!==null)));
  const reviewResponse=await authenticatedRead(baseUrl,token,`/api/delivery-review?${query}`);
  const review=await readJson(reviewResponse);
  if(!reviewResponse.ok) throw Object.assign(new Error(`Delivery Review HTTP ${reviewResponse.status}: ${review.code ?? "UNKNOWN"}`),{code:review.code ?? "DELIVERY_REVIEW_FAILED",status:reviewResponse.status});
  return {run:payload.run,review,evidence:projectOwnerEvidence(payload.run,review),expected};
}

function printSafePlan({run,review,evidence,config,execute}) {
  const health={port:config.port,baseUrl:config.baseUrl};
  console.log(JSON.stringify({mode:execute?"EXECUTE":"READ_ONLY_PLAN",observedAt:new Date().toISOString(),
    run:{runId:run.runId,status:run.status,criticState:run.roles?.CRITIC?.state,judgeState:run.roles?.JUDGE?.state,
      provider:run.provider,sessionId:evidence.expected.sessionId,deliveryId:evidence.expected.currentDeliveryId,
      conversationUrl:evidence.expected.conversationUrl},
    ownership:{serverStatus:review.server?.status,extensionPhase:review.extension?.phase,
      exact:review.extension?.exact,otherActive:review.server?.otherActive,
      responseStored:evidence.record?.responseStored,ackConfirmed:review.extension?.ackConfirmed,
      promptFingerprint:evidence.promptEvidence},
    checks:{ownerMatches:evidence.ownerMatches,recoverable:evidence.recoverable,
      maintenanceTabProvided:execute?Number.isSafeInteger(Number(process.argv[process.argv.indexOf("--maintenance-tab-id")+1])):false},
    bridge:health,
  },null,2));
}

async function executeHandoff({runId,deliveryId,maintenanceTabId,initialPlan,config,version,buildId}) {
  if(!Number.isSafeInteger(maintenanceTabId)||maintenanceTabId<0) throw Object.assign(new Error("Pass --maintenance-tab-id for a separate, empty Claude start tab."),{code:"MAINTENANCE_TAB_REQUIRED"});
  const [{createBridgeServer: createLegacyBridgeServer},{WebSessionAdapter,createWebSessionBinding},{randomUUID:uuid},
    {webConversationProvider},
    {createBridgeServer: createCurrentBridgeServer}] = await Promise.all([
    import(pathToFileURL(path.join(legacyRoot,"src/server.js"))),
    import(pathToFileURL(path.join(legacyRoot,"src/runtime/web/index.js"))),
    import("node:crypto"),
    import(pathToFileURL(path.join(projectRoot,"src/runtime/web/provider-registry.js"))),
    import(pathToFileURL(path.join(projectRoot,"src/server.js"))),
  ]);
  const oldManifest=JSON.parse(await readFile(path.join(legacyRoot,"extension/manifest.json"),"utf8"));
  if(oldManifest.version!=="0.2.119") throw Object.assign(new Error("The required 0.2.119 Bridge baseline is unavailable."),{code:"LEGACY_BASELINE_MISMATCH"});
  let bridge=createLegacyBridgeServer({runtimeConfig:config,preservePendingDeliveries:true});
  const journal=[];
  const record=(stage,data={})=>{journal.push({stage,at:new Date().toISOString(),...data});
    console.log(JSON.stringify({stage,...data}));};
  let started=false;
  const finishEvidence=async status=>{
    const dir=path.join(projectRoot,"workflow-evidence","claude-e2e","handoff-review",`execution-${new Date().toISOString().replace(/[:.]/gu,"")}-${uuid()}`);
    await mkdir(dir,{recursive:true});
    await writeFile(path.join(dir,"handoff.json"),JSON.stringify({status,runId,deliveryId,version,buildId,
      promptEvidence:initialPlan.evidence.promptEvidence,steps:journal},null,2)+"\n");
    record("EVIDENCE_WRITTEN",{directory:path.relative(projectRoot,dir)});
  };
  try {
  if(!(await portIsFree(config.host,config.port))) throw Object.assign(new Error("The start-live launcher still owns the Bridge port. Stop it with its original terminal Ctrl+C so its registered handler closes the server and watcher; do not terminate its PID."),{code:"BRIDGE_LAUNCHER_ACTIVE"});
  await bridge.listen(); started=true;
  record("MANAGEMENT_SERVER_LISTENING",{pid:process.pid,port:config.port,version:"0.2.119",preservePendingDeliveries:true});
  const deadline=Date.now()+45_000;
  while(!bridge.extensionTransport?.authenticated && Date.now()<deadline) await new Promise(resolve=>setTimeout(resolve,150));
  if(!bridge.extensionTransport?.authenticated||!bridge.extensionTransport.responsive) throw Object.assign(new Error("The existing extension did not reconnect to the same authenticated management Bridge."),{code:"EXTENSION_NOT_READY"});
  const peer=bridge.releaseStatus();
  if(peer.extensionVersion!=="0.2.119"||!peer.extensionBootId) throw Object.assign(new Error("The connected extension is not the expected legacy release."),{code:"LEGACY_EXTENSION_MISMATCH"});
  const before=await runPlan({runId,deliveryId,baseUrl:config.baseUrl,token:config.dashboard.token});
  if(!before.evidence.recoverable||!initialPlan.evidence.ownerMatches
    ||JSON.stringify(before.evidence.promptEvidence)!==JSON.stringify(initialPlan.evidence.promptEvidence)
    ||JSON.stringify(before.expected)!==JSON.stringify(initialPlan.expected)) throw Object.assign(new Error("Current owner or original prompt fingerprint differs from the verified preflight."),{code:"OWNER_PREFLIGHT_CHANGED"});
  const original=before.run.roles.CRITIC.binding;
  if(maintenanceTabId===original.tabId) throw Object.assign(new Error("The maintenance tab must differ from the protected Claude delivery tab."),{code:"MAINTENANCE_TAB_OWNED"});
  const maintenanceRunId=uuid(),maintenanceSessionId=`web_maintenance_${maintenanceRunId}`;
  const adapter=new WebSessionAdapter({transport:bridge.extensionTransport,provider:"CLAUDE_WEB"});
  const maintenanceBinding=createWebSessionBinding({sessionId:maintenanceSessionId,runId:maintenanceRunId,
    conversationUrl:null,conversationId:null,tabId:null,windowId:null,title:null,
    lastObservedUserMessageId:null,lastObservedAssistantMessageId:null,bindingStatus:"NEEDS_REBIND"});
  const parkedBinding=await adapter.rebind({binding:maintenanceBinding,tabId:maintenanceTabId,focus:false});
  const parked=await adapter.inspectDelivery();
  const slot=assertParkedScope(parked,before.expected,{expectedTabId:original.tabId,expectedDocumentId:original.documentId});
  record("DELIVERY_PARKED",{maintenanceRunId,maintenanceSessionId,maintenanceTabId,
    originalTabId:original.tabId,originalWindowId:original.windowId,originalDocumentId:original.documentId,
    scopeTabId:slot.tabId,scopeDocumentId:slot.documentId,scopeFrameId:slot.frameId,
    storedConversationUrl:slot.conversationUrl,maintenanceDocumentId:parkedBinding.documentId,
    extensionBootId:peer.extensionBootId});
  const ready=await bridge.prepareUpdate(version,{expectedParkedBuildId:buildId,keepServing:true});
  if(ready.status!=="RELOADED"||ready.parkedDeliveriesVerified!==true||ready.bootId===peer.extensionBootId) {
    throw Object.assign(new Error(`Parked update was not verified (${ready.status ?? "unknown"}).`),{code:ready.reason ?? "PARKED_UPDATE_UNVERIFIED"});
  }
  const postRelease=bridge.releaseStatus();
  if(postRelease.extensionVersion!==version||postRelease.extensionBuildId!==buildId||postRelease.extensionBootId!==ready.bootId) {
    throw Object.assign(new Error("Updated extension release identity does not match the verified candidate."),{code:"UPDATED_EXTENSION_IDENTITY_MISMATCH"});
  }
  const afterUpdateAdapter=new WebSessionAdapter({transport:bridge.extensionTransport,provider:"CLAUDE_WEB"});
  const parkedAfter=await afterUpdateAdapter.inspectDelivery();
  const afterSlot=assertParkedScope(parkedAfter,before.expected,{expectedTabId:original.tabId,expectedDocumentId:original.documentId});
  const expectedParked={sessionId:before.expected.sessionId,runId:before.expected.runId,deliveryId:before.expected.currentDeliveryId,
    provider:"CLAUDE_WEB",conversationUrl:before.expected.conversationUrl,conversationId:slot.conversationId,
    maintenanceSessionId,maintenanceRunId,maintenanceRootUrl:webConversationProvider("CLAUDE_WEB")?.rootUrl,
    extensionIdentity:bridge.extensionTransport.snapshot.extensionIdentity,
    slot:{tabId:afterSlot.tabId,windowId:afterSlot.windowId,documentId:afterSlot.documentId,frameId:afterSlot.frameId}};
  const preservedIdentity=bridge.extensionTransport.snapshot.extensionIdentity;
  await bridge.close();
  started=false;
  bridge=createCurrentBridgeServer({runtimeConfig:config,preservePendingDeliveries:true});
  await bridge.listen();started=true;
  record("CURRENT_SERVER_LISTENING",{pid:process.pid,port:config.port,version,buildId,preservePendingDeliveries:true});
  const currentDeadline=Date.now()+45_000;
  while((!bridge.extensionTransport?.authenticated||!bridge.extensionTransport.responsive)
    &&Date.now()<currentDeadline) await new Promise(resolve=>setTimeout(resolve,150));
  const currentRelease=bridge.releaseStatus();
  if(!bridge.extensionTransport?.authenticated||!bridge.extensionTransport.responsive
    ||currentRelease.extensionVersion!==version||currentRelease.extensionBuildId!==buildId
    ||currentRelease.extensionBootId!==ready.bootId||bridge.extensionTransport.snapshot.extensionIdentity!==preservedIdentity) {
    throw Object.assign(new Error("The current Bridge could not authenticate the preserved updated extension."),{code:"CURRENT_SERVER_RECONNECT_UNVERIFIED"});
  }
  const currentAdapter=new WebSessionAdapter({transport:bridge.extensionTransport,provider:"CLAUDE_WEB"});
  const parkedOnCurrent=await currentAdapter.inspectDelivery();
  assertParkedScope(parkedOnCurrent,before.expected,{expectedTabId:original.tabId,expectedDocumentId:original.documentId});
  const requestId=uuid();
  const scopeResult=await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{bridge.extensionTransport.off("message",onMessage);reject(Object.assign(new Error("Parked scope selection was not confirmed."),{code:"SCOPE_SELECTION_TIMEOUT"}));},15_000);
    const onMessage=message=>{if(message.type!=="extension.delivery.scope-selected"||message.requestId!==requestId)return;
      clearTimeout(timer);bridge.extensionTransport.off("message",onMessage);
      if(message.payload?.status==="REJECTED") reject(Object.assign(new Error("The updated extension rejected the exact parked scope."),{code:message.payload.code}));
      else resolve(message.payload);};
    bridge.extensionTransport.on("message",onMessage);
    try{bridge.extensionTransport.send({type:"controller.delivery.select-scope",requestId,payload:expectedParked});}
    catch(error){clearTimeout(timer);bridge.extensionTransport.off("message",onMessage);reject(error);}
  });
  if(scopeResult.currentDeliveryId!==deliveryId||scopeResult.sessionId!==before.expected.sessionId
    ||scopeResult.runId!==runId||scopeResult.bindingStatus!=="AMBIGUOUS") throw Object.assign(new Error("Updated extension selected a different parked owner."),{code:"SCOPE_SELECTION_MISMATCH"});
  bridge.extensionTransport.setBinding(createWebSessionBinding(original));
  const recoveryAdapter=new WebSessionAdapter({transport:bridge.extensionTransport,provider:"CLAUDE_WEB"});
  const inspection=await recoveryAdapter.inspectDelivery();
  if(inspection.currentDeliveryId!==deliveryId||inspection.sessionId!==before.expected.sessionId
    ||inspection.runId!==runId||inspection.conversationUrl!==before.expected.conversationUrl
    ||inspection.completedDelivery) throw Object.assign(new Error("Delivery re-selection did not restore the exact server inspection binding."),{code:"RECOVERY_BINDING_MISMATCH"});
  record("DELIVERY_RESELECTED",{deliveryId,runId,sessionId:before.expected.sessionId,
    bindingStatus:scopeResult.bindingStatus,serverBindingRestored:true,documentId:inspection.documentId,
    conversationUrl:inspection.conversationUrl,bootId:postRelease.extensionBootId});
  const resumed=await fetch(new URL(`/api/plain-sequential-query/${encodeURIComponent(runId)}/resume`,config.baseUrl),{
    method:"POST",headers:{authorization:`Bearer ${config.dashboard.token}`,origin:config.baseUrl,"content-type":"application/json"},body:"{}"});
  const resumeBody=await readJson(resumed);
  if(!resumed.ok&&resumed.status!==202) throw Object.assign(new Error(`Same-turn resume HTTP ${resumed.status}: ${resumeBody.code ?? "UNKNOWN"}`),{code:resumeBody.code ?? "RESUME_FAILED"});
  record("SAME_TURN_RESUME_ACCEPTED",{http:resumed.status,runId,deliveryId});
  let latest=resumeBody.run ?? null;
  const pollUntil=Date.now()+300_000;
  while(Date.now()<pollUntil) {
    const current=await authenticatedRead(config.baseUrl,config.dashboard.token,`/api/plain-sequential-query?runId=${encodeURIComponent(runId)}`);
    const currentBody=await readJson(current);
    if(!current.ok) throw Object.assign(new Error(`Run recheck HTTP ${current.status}: ${currentBody.code ?? "UNKNOWN"}`),{code:currentBody.code ?? "RUN_READ_FAILED"});
    latest=currentBody.run;
    if(latest?.status==="COMPLETED") break;
    if(["FAILED","CANCELLED"].includes(latest?.status)) throw Object.assign(new Error(`The existing Run ended as ${latest.status}.`),{code:"RUN_TERMINAL_FAILURE"});
    await new Promise(resolve=>setTimeout(resolve,1000));
  }
  const finalReviewPlan=await runPlan({runId,deliveryId,baseUrl:config.baseUrl,token:config.dashboard.token});
  record("RUN_FINAL_STATE",{status:latest?.status,criticState:latest?.roles?.CRITIC?.state,
    judgeState:latest?.roles?.JUDGE?.state,deliveryReviewHttp:200,ackConfirmed:finalReviewPlan.review.extension?.ackConfirmed,
    responseStored:finalReviewPlan.evidence.record?.responseStored});
  if(latest?.status!=="COMPLETED") throw Object.assign(new Error("Same-turn recovery did not complete the Run within the observation window."),{code:"RUN_COMPLETION_UNCONFIRMED"});
  const judge=latest?.roles?.JUDGE;
  if(finalReviewPlan.review.server?.status!=="MATCHED"||finalReviewPlan.evidence.record?.active!==false
    ||finalReviewPlan.review.extension?.ackConfirmed!==true||judge?.state!=="ACK_CONFIRMED") {
    throw Object.assign(new Error("Run completion is missing an independently confirmed stored response, ACK or completed Judge."),{code:"RUN_FINAL_EVIDENCE_INCOMPLETE"});
  }
  record("VERIFIED_RUN_COMPLETE",{runId,deliveryId,runStatus:latest.status,criticState:latest.roles?.CRITIC?.state,
    judgeState:judge.state,responseStored:true,ackConfirmed:true,ownerReleased:true});
  await bridge.close();started=false;
  const launcher=spawn(process.execPath,[path.join(projectRoot,"scripts/start-live.mjs")],{cwd:projectRoot,
    detached:true,stdio:"ignore",windowsHide:true,env:process.env});
  launcher.unref();
  const launcherDeadline=Date.now()+45_000;
  let restarted=null;
  while(Date.now()<launcherDeadline) {
    try {
      const healthResponse=await authenticatedRead(config.baseUrl,config.dashboard.token,"/api/health");
      if(healthResponse.ok){restarted=await readJson(healthResponse);if(restarted.webConnected===true)break;}
    } catch {}
    await new Promise(resolve=>setTimeout(resolve,250));
  }
  if(!restarted?.webConnected) throw Object.assign(new Error("The official start-live launcher did not re-establish the updated Bridge."),{code:"OFFICIAL_LAUNCHER_RESTART_UNVERIFIED"});
  record("OFFICIAL_LAUNCHER_RESTORED",{webConnected:true,version,buildId,bootId:ready.bootId});
  await finishEvidence("RUN_COMPLETED");
  return {status:"RUN_COMPLETED",runId,deliveryId,bootId:ready.bootId};
  } catch(error) {
    record("HANDOFF_BLOCKED",{code:error.code??"HANDOFF_FAILED"});
    await finishEvidence("BLOCKED");
    throw error;
  }
}

async function main() {
  const args=parseArgs(process.argv.slice(2));
  if(args.help) {
    console.log("Usage: node --experimental-sqlite scripts/recover-parked-query.mjs [--plan | --prepare-handoff | --execute --preflight-file PATH --maintenance-tab-id ID]");
    return;
  }
  if(args.execute&&args.runId!==targetRunId) throw Object.assign(new Error("This recovery tool is pinned to the authorized existing Run."),{code:"RUN_ID_NOT_AUTHORIZED"});
  const [{loadConfig},{readFile:readFileFs}]=await Promise.all([
    import(pathToFileURL(path.join(projectRoot,"src/config.js"))),import("node:fs/promises"),
  ]);
  const config=loadConfig({cwd:projectRoot,env:process.env});
  if(!config.dashboard?.token) throw Object.assign(new Error("Project DASHBOARD_TOKEN is required for authenticated read-only ownership checks."),{code:"DASHBOARD_TOKEN_REQUIRED"});
  const manifest=JSON.parse(await readFileFs(path.join(projectRoot,"extension/manifest.json"),"utf8"));
  const buildText=await readFileFs(path.join(projectRoot,"extension/build-id.js"),"utf8");
  const buildId=/export const buildId = "(build-[a-f0-9]{64})";/u.exec(buildText)?.[1];
  if(!buildId) throw Object.assign(new Error("The candidate extension build ID is invalid."),{code:"BUILD_ID_INVALID"});
  let current;
  if(args.execute&&args.preflightFile) {
    const snapshot=JSON.parse(await readFile(path.resolve(projectRoot,args.preflightFile),"utf8"));
    if(snapshot.runId!==args.runId||snapshot.deliveryId!==args.deliveryId||snapshot.status!=="PREFLIGHT_READY"
      ||snapshot.evidence?.ownerMatches!==true||snapshot.evidence?.recoverable!==true) {
      throw Object.assign(new Error("The pre-handoff snapshot does not match this authorized Run and Delivery."),{code:"PREFLIGHT_SNAPSHOT_INVALID"});
    }
    current={run:{runId:args.runId,status:snapshot.runStatus,roles:{CRITIC:{state:snapshot.criticState},JUDGE:{state:snapshot.judgeState}}},
      review:snapshot.review,evidence:snapshot.evidence,expected:snapshot.expected};
  } else if(args.execute) {
    throw Object.assign(new Error("Run --prepare-handoff while the Bridge is available, gracefully stop start-live, then pass the emitted file to --execute --preflight-file."),{code:"PREFLIGHT_FILE_REQUIRED"});
  } else current=await runPlan({runId:args.runId,deliveryId:args.deliveryId,baseUrl:config.baseUrl,token:config.dashboard.token});
  printSafePlan({run:current.run,review:current.review,evidence:current.evidence,config,execute:args.execute});
  if(args.prepare) {
    if(!current.evidence.recoverable) throw Object.assign(new Error("The authenticated Run/Delivery snapshot is not safe for handoff."),{code:"OWNER_PREFLIGHT_FAILED"});
    const directory=path.join(projectRoot,"workflow-evidence","claude-e2e","handoff-review");
    await mkdir(directory,{recursive:true});
    const file=path.join(directory,`preflight-${new Date().toISOString().replace(/[:.]/gu,"")}-${randomUUID()}.json`);
    const snapshot={status:"PREFLIGHT_READY",createdAt:new Date().toISOString(),runId:args.runId,deliveryId:args.deliveryId,
      expected:current.expected,runStatus:current.run.status,criticState:current.run.roles?.CRITIC?.state,
      judgeState:current.run.roles?.JUDGE?.state,evidence:{ownerMatches:current.evidence.ownerMatches,
        recoverable:current.evidence.recoverable,promptEvidence:current.evidence.promptEvidence},
      owner:{serverStatus:current.review.server?.status,extensionPhase:current.review.extension?.phase,
        extensionVersion:current.review.extension?.version??null,extensionBootId:current.review.extension?.bootId??null,
        extensionIdentity:current.review.extension?.extensionIdentity??null}};
    await writeFile(file,JSON.stringify(snapshot,null,2)+"\n");
    console.log(JSON.stringify({status:"PREFLIGHT_SAVED",file:path.relative(projectRoot,file),runId:args.runId,deliveryId:args.deliveryId}));
    return;
  }
  if(!args.execute) return;
  if(!current.evidence.recoverable) throw Object.assign(new Error("The authenticated Run/Delivery snapshot is not safe for handoff."),{code:"OWNER_PREFLIGHT_FAILED"});
  if(!(await portIsFree(config.host,config.port))) throw Object.assign(new Error("The existing start-live launcher owns the Bridge port; use its original terminal Ctrl+C for its registered graceful shutdown, then rerun this command. The process was not signaled or terminated."),{code:"BRIDGE_LAUNCHER_ACTIVE"});
  const result=await executeHandoff({runId:args.runId,deliveryId:args.deliveryId,maintenanceTabId:args.maintenanceTabId,
    initialPlan:current,config,version:manifest.version,buildId});
  console.log(JSON.stringify(result));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error=>{console.error(JSON.stringify({status:"BLOCKED",code:error.code??"HANDOFF_FAILED",message:error.message}));process.exitCode=1;});
}
