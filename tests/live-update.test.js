import vm from "node:vm";
import {loadBackground} from "./helpers/extension-world.mjs";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";
import { hasUnsettledDeliveries, observeExtensionRelease, reloadExtension } from "../src/runtime/web/live-update.js";
import { parkedReloadDigest, pendingReloadDigest } from "../extension/runtime/reload-preservation.js";
import { createExtensionStateStore } from "../extension/runtime/storage.js";

test("updates are blocked by persisted owners or an ACK that has not settled", () => {
  const idle = {contexts:[], runs:[], discussionStore:{listRuns:() => []}};
  assert.equal(hasUnsettledDeliveries(idle), false);
  for (const source of [
    {contexts:[{webSession:{activeDeliveryId:"prep"}}]},
    {contexts:[{deliveries:[{processingState:"ACK_PENDING"}]}]},
    {runs:[{conversationBindings:[{activeDeliveryId:"review"}]}]},
    {runs:[{webDeliveryReceipts:[{state:"ACK_PENDING"}]}]},
    {discussionStore:{listRuns:() => [{runId:"r"}], listAgentSessions:() => [{activeTurnId:"discussion"}]}},
  ]) assert.equal(hasUnsettledDeliveries({...idle, ...source}), true);
});

test("a new extension instance on the same profile must report the exact eight parked deliveries", async () => {
  const deliveries = Object.fromEntries(Array.from({length:8}, (_, index) => [
    `session-${index}`, { currentDeliveryId:`turn-${index}`, lastBoundRunId:`run-${index}`, tabId:index + 1,
      documentId:`doc-${index}`, frameId:0, conversationUrl:"https://chatgpt.com/", completedDelivery:{ turnId:`turn-${index}` } },
  ]));
  const profile = { extensionIdentity:"same-profile", currentDeliveryId:null, deliveryScopes:deliveries,
    lastAcknowledgedDelivery:{ deliveryId:"prior-ack" }, lastDeliveryDiscard:{ deliveryId:"prior-discard" } };
  const storage = { get:async () => structuredClone(profile), set:async () => assert.fail("reload wrote to the profile") };
  const before = await createExtensionStateStore(storage).read();
  const beforeHash = await parkedReloadDigest(before);
  assert.match(beforeHash,/^[a-f0-9]{64}$/u);
  assert.equal(await parkedReloadDigest({...before,currentDeliveryId:"active"}),null);
  assert.equal(await parkedReloadDigest({...before,deliveryScopes:{ ...before.deliveryScopes,
    "session-0":{...before.deliveryScopes["session-0"],documentId:null} }}),null);

  const transport = new EventEmitter(), sent = [];
  transport.authenticated = true;
  transport.send = message => sent.push(message);
  const first = { bootId:"before", extensionIdentity:profile.extensionIdentity };
  const expectedParkedBuildId = "build-"+"a".repeat(64);
  const start = () => reloadExtension(transport,first,"0.2.81",{expectedParkedBuildId});
  const reply = payload => transport.emit("message",{type:"extension.reload.result",requestId:sent[0].requestId,payload});
  const hello = digest => transport.emit("message",{type:"extension.hello",payload:{ version:"0.2.81",
    extensionIdentity:profile.extensionIdentity, bootId:"after", buildId:expectedParkedBuildId,
    parkedReloadProtocol:1, parkedReloadSha256:digest, currentDeliveryId:null,busy:false }});
  const success = start();
  assert.deepEqual(sent[0].payload,{preserveParked:true});
  reply({ status:"READY", parkedSha256:beforeHash });
  assert.equal(sent[1].payload.phase,"COMMIT");
  const after = await createExtensionStateStore(storage).read();
  assert.deepEqual(after.deliveryScopes,before.deliveryScopes);
  assert.equal(Object.keys(after.deliveryScopes).length,8);
  hello(await parkedReloadDigest(after));
  assert.deepEqual(await success,{ status:"RELOADED",bootId:"after",parkedDeliveriesVerified:true });

  sent.length = 0;
  const failed = start();
  reply({ status:"READY", parkedSha256:beforeHash });
  const { "session-0":missing, ...remaining } = after.deliveryScopes;
  hello(await parkedReloadDigest({...after,deliveryScopes:remaining}));
  await assert.rejects(failed,/Preserved parked delivery reconnect was not confirmed/u);

  sent.length = 0;
  const changedBeforeCommit = start();
  reply({ status:"BUSY", reason:"PARKED_DELIVERIES_CHANGED" });
  assert.deepEqual(await changedBeforeCommit,{ status:"BUSY",reason:"PARKED_DELIVERIES_CHANGED" });
  assert.equal(sent.length,1);
});

test("an update commits only after an idle reservation and waits for a new authenticated extension", async () => {
  const transport = new EventEmitter();
  transport.authenticated = true;
  const sent = [];
  transport.send = message => sent.push(message);
  const release = observeExtensionRelease(transport);
  const hello = (version, bootId, buildId = null) => transport.emit("message", {type:"extension.hello", payload:{version, bootId, buildId, reloadProtocol:1}});
  const reply = status => transport.emit("message", {type:"extension.reload.result", requestId:sent.at(-1).requestId, payload:{status}});
  hello("0.2.24", "old", "build-old");
  assert.equal(release().buildId, "build-old");
  const busy = reloadExtension(transport, release(), "0.2.25");
  reply("BUSY");
  assert.deepEqual(await busy, {status:"BUSY", reason:"EXTENSION_DELIVERY"});
  assert.equal(sent.length, 1);

  const changed = reloadExtension(transport, release(), "0.2.25");
  reply("READY");
  assert.equal(sent.at(-1).payload.phase, "COMMIT");
  hello("0.2.25", "old");
  assert.equal(transport.listenerCount("message"), 2);
  transport.authenticated = false;
  transport.emit("state", {authenticated:false});
  assert.equal(release(), null);
  transport.authenticated = true;
  hello("0.2.25", "new");
  assert.deepEqual(await changed, {status:"RELOADED", bootId:"new"});
});

test("pending handoff requires an identifiable owner with an absent tab and exact persisted bytes", async () => {
  const state = {extensionIdentity:"profile",controllerUrl:"ws://localhost:8787/ws/extension",
    lastBoundRunId:"run",lastBoundSessionId:"session",currentDeliveryId:"turn",deliveryScopes:{},
    acknowledgedDeliveries:[{deliveryId:"earlier-ack",sessionId:"s",runId:"r",conversationUrl:"https://example.test/c/old",at:"2026-01-01T00:00:00.000Z"}],
    completedDelivery:{turnId:"turn",rawText:"preserved"},tabId:21,documentId:"doc",frameId:0,conversationUrl:"https://example.test/"};
  const missing={query:async()=>[{id:22}]};
  const hash=await pendingReloadDigest(state,missing);
  assert.match(hash,/^[0-9a-f]{64}$/u);
  assert.equal(await pendingReloadDigest(state,{query:async()=>[{id:21}]}),null);
  assert.equal(await pendingReloadDigest({...state,lastBoundSessionId:null},missing),null);
  assert.equal(await pendingReloadDigest({...state,completedDelivery:{turnId:"other"}},missing),null);
  assert.equal(await pendingReloadDigest({...state,deliveryScopes:{duplicate:state}},missing),null);
  assert.notEqual(await pendingReloadDigest({...state,completedDelivery:{turnId:"turn",rawText:"changed"}},missing),hash);
  assert.notEqual(await pendingReloadDigest({...state,acknowledgedDeliveries:[{...state.acknowledgedDeliveries[0],deliveryId:"changed-ack"}]},missing),hash);
  assert.equal(await pendingReloadDigest(structuredClone(state)),hash);
});

test("v2 refuses downgraded reservations and verifies owner, build and digest on new boot",async()=>{
  const previous={bootId:"old",extensionIdentity:"profile",pendingReloadProtocol:2};
  const build="build-"+"1".repeat(64), hash="a".repeat(64);
  for(const mode of ["ok","downgrade","different-target","changed-hash","wrong-build"]){
    const transport=new EventEmitter(), sent=[];
    transport.authenticated=true;
    transport.send=message=>sent.push(message);
    const update=reloadExtension(transport,previous,"1.2.3",{expectedParkedBuildId:build});
    assert.equal(sent[0].payload.pendingReloadProtocol,2);
    transport.emit("message",{type:"extension.reload.result",requestId:sent[0].requestId,
      payload:{status:"READY",parkedSha256:hash,currentDeliveryId:"old-turn",pendingReloadProtocol:mode==="downgrade"?1:2}});
    if(mode==="downgrade"){
      assert.equal(sent[1].payload.phase,"CANCEL");
      await assert.rejects(update,/reservation/u);
      continue;
    }
    assert.equal(sent[1].payload.phase,"COMMIT");
    transport.emit("message",{type:"extension.hello",payload:{...previous,bootId:"new",version:"1.2.3",
      parkedReloadProtocol:1,busy:false,buildId:mode==="wrong-build"?"wrong":build,
      currentDeliveryId:mode==="different-target"?null:"old-turn",pendingReloadSha256:mode==="changed-hash"?"b".repeat(64):hash}});
    if(mode==="ok") assert.equal((await update).status,"RELOADED");
    else await assert.rejects(update,/reconnect/u);
  }
});

test("background rechecks pending response and browser inventory before reload commit",async()=>{
  for(const mode of ["change","live","live-at-reservation","commit","legacy","cancel"]){
    const state={extensionIdentity:"fixture",controllerUrl:"ws://localhost:8787/ws/extension",
      lastBoundRunId:"run",lastBoundSessionId:"session",currentDeliveryId:"turn",deliveryScopes:{},
      completedDelivery:{turnId:"turn",rawText:"saved"},tabId:44,documentId:"doc",frameId:0,conversationUrl:"https://example.test/"};
    const sent=[],tabs=[];
    if(mode==="live-at-reservation"){
      state.completedDelivery=null;
      state.conversationUrl="https://chatgpt.com/";
      state.bindingStatus="AMBIGUOUS";
      for(let id=1;id<=4;id++){
        state.deliveryScopes["session-"+id]={currentDeliveryId:"turn-"+id,lastBoundRunId:"run-"+id,
          tabId:id,frameId:0,documentId:"doc-"+id,conversationUrl:"https://chatgpt.com/c/"+id};
      }
      tabs.push({id:44,url:"https://chatgpt.com/c/current"});
      // A valid hello digest does not establish that the owner tab is absent.
      assert.match(await pendingReloadDigest(state),/^[a-f0-9]{64}$/u);
    }
    const before=structuredClone(state);
    let reloads=0,held=false;
    const ignore={accept:()=>false};
    const ctx=vm.createContext({console,authenticated:true,store:{read:async()=>structuredClone(state)},
      turnGate:{reserve(){held=true;return 1;},release(){held=false;}},decisionEvidence:ignore,
      agentDiagnostics:ignore,serverDeliveryInspector:ignore,
      chrome:{runtime:{reload:()=>reloads++},tabs:{query:async()=>tabs}},
      send:message=>{sent.push(message.payload);return true;}});
    loadBackground(ctx);
    const send=payload=>ctx.handleControllerMessage(JSON.stringify({protocolVersion:2,
      type:"controller.extension.reload",requestId:"reload",payload}));
    await send({preserveParked:true,...(mode==="legacy"?{}:{pendingReloadProtocol:2})});
    if(mode==="live-at-reservation"){
      assert.equal(sent.length,1);
      assert.equal(sent[0].status,"BUSY");
      assert.equal(sent[0].reason,"PARKED_DELIVERIES_UNVERIFIED");
      assert.equal(held,false);
      assert.equal(reloads,0);
      assert.deepEqual(state,before);
      continue;
    }
    if(mode==="legacy"){
      assert.equal(sent[0].status,"BUSY");
      assert.equal(held,false);
      continue;
    }
    assert.equal(sent[0].status,"READY");
    if(mode==="change") state.completedDelivery.rawText="different";
    if(mode==="live") tabs.push({id:44});
    await send({phase:mode==="cancel"?"CANCEL":"COMMIT"});
    assert.equal(reloads,mode==="commit"?1:0);
    if(mode!=="commit") assert.equal(held,false);
    if(mode==="change"||mode==="live") assert.equal(sent[1].reason,"PARKED_DELIVERIES_CHANGED");
  }
});
