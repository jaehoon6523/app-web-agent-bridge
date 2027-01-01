// First transition only. Never initiates a reload, a Turn, an ACK or a binding.
import assert from "node:assert/strict";
import {execFile,execFileSync} from "node:child_process";
import {readFileSync,writeFileSync,existsSync} from "node:fs";
import {createHash} from "node:crypto";
import {setTimeout as delay} from "node:timers/promises";
import {promisify} from "node:util";
import {loadConfig} from "../../src/config.js";
import {dirname} from "node:path";
import {conversationRoot} from "../../src/conversation-store.js";
import {createBridgeServer} from "../../src/server.js";
import {detachedQueryLedger} from "../../src/orchestration/plain-sequential-query.js";

const dir="workflow-evidence/hierarchy-1171dec/H04-F02-0136-";
const read=f=>JSON.parse(readFileSync(f,"utf8"));
const before=read(dir+"before.json"), old=before.release, release=read("scripts/managed-release.json");
const journal=dir+"handoff.jsonl";
const hash=value=>createHash("sha256").update(JSON.stringify(value)).digest("hex");
const check=async mode=>promisify(execFile)(process.execPath,[dir+"verify.mjs",mode],{timeout:40000});
const published=()=>execFileSync(process.execPath,["scripts/sync-provider-catalog.mjs","--check-published"]);
const record=(stage,fields)=>writeFileSync(journal,JSON.stringify({at:new Date().toISOString(),stage,...fields})+"\n",
  {flag:stage==="READY"?"wx":"a"});
assert.equal(process.env.BRIDGE_PRESERVE_PENDING_DELIVERIES,"1");
assert.equal(release.version,"0.2.136");
assert.equal(old.serverVersion,"0.2.135");
assert.ok(!existsSync(journal));
published();
const config=loadConfig();
const root=conversationRoot(dirname(config.persistence.databasePath));
assert.equal(config.port,8787);
const bridge=createBridgeServer({runtimeConfig:config,preservePendingDeliveries:true});
const transport=bridge.extensionTransport;
let peer;
transport.on("message",m=>{if(m.type==="extension.hello" && transport.authenticated) peer=m.payload;});
async function snapshot(mode) {
  const boot=peer;
  assert.ok(boot?.extensionIdentity && boot.busy===false && boot.currentDeliveryId===before.summary.judgeTurnId);
  assert.equal(boot.pendingReloadProtocol,2);
  await check(mode);
  const d=await bridge.webSession.inspectDelivery();
  assert.equal(d.currentDeliveryId,boot.currentDeliveryId);
  assert.equal(d.completedDelivery,null);
  assert.equal(d.hasCompletedDelivery,false);
  assert.equal(d.extensionBusy,false);
  assert.equal(d.scopedDeliveriesTruncated,false);
  assert.equal(d.scopedDeliveries.length,4);
  assert.equal(d.bindingStatus,"NEEDS_REBIND");
  const proof={runId:d.runId,sessionId:d.sessionId,turnId:d.currentDeliveryId,userId:d.lastObservedUserMessageId};
  const ledger=await detachedQueryLedger(root,proof);
  assert.ok(ledger && peer===boot && transport.authenticated && transport.responsive);
  const owners=hash([boot.extensionIdentity,proof,ledger,d.conversationUrl,d.conversationId,d.tabId,d.documentId,
    d.frameId,d.lastObservedAssistantMessageId,d.lastAcknowledgedDelivery,d.acknowledgedDeliveries,d.lastDeliveryDiscard,
    d.scopedDeliveries.slice().sort((a,b)=>a.sessionId.localeCompare(b.sessionId))]);
  if(mode==="reconnected"){
    assert.equal(boot.detachedQueryProtocol,1);
    assert.match(boot.detachedQuery?.digest??"",/^[a-f0-9]{64}$/u);
    assert.equal(boot.detachedQuery.turnId,proof.turnId);
    assert.equal(await detachedQueryLedger(root,boot.detachedQuery),ledger);
  }
  return owners;
}
await bridge.listen();
try {
  await bridge.prepareManagedRelease();
  for(let i=0;i<225 && (!peer || !transport.responsive);i++) await delay(200);
  assert.equal(peer?.bootId,old.extensionBootId);
  assert.equal(peer.version,old.extensionVersion);
  assert.equal(peer.buildId,old.extensionBuildId);
  assert.equal(peer.pendingReloadSha256,null);
  const original=peer;
  const owners=await snapshot("maintenance");
  // The legacy extension cannot reserve this shape. Confirm that this is
  // the only blocker after the normal server-side idle checks.
  assert.deepEqual(await bridge.prepareUpdate(release.version,{expectedParkedBuildId:release.buildId,
    expectedBuildId:release.buildId,keepServing:true}),{status:"BUSY",reason:"PARKED_DELIVERIES_UNVERIFIED"});
  assert.equal(await snapshot("maintenance"),owners);
  assert.equal(peer,original);
  record("READY",{owners,buildId:release.buildId});
  console.log("DETACHED_HANDOFF_READY");
  for(let i=0;i<1500 && (peer===original || !transport.responsive);i++) await delay(200);
  assert.notEqual(peer.bootId,old.extensionBootId);
  assert.ok(peer.extensionIdentity===original.extensionIdentity);
  assert.equal(peer.version,release.version);
  assert.equal(peer.buildId,release.buildId);
  published();
  assert.equal(await snapshot("reconnected"),owners);
  record("VERIFIED",{owners,buildId:peer.buildId,boot:hash(peer.bootId),digest:peer.detachedQuery.digest});
  console.log("DETACHED_HANDOFF_VERIFIED");
} catch(error) {
  console.error("HANDOFF_STOP",error.code,error.stack?.split("\n").filter(s=>s.includes(" at ")).slice(0,3),error.stdout?.slice(-180),error.stderr?.slice(-430));
  throw error;
} finally { await bridge.close(); }
