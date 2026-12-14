import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";
import { hasUnsettledDeliveries, observeExtensionRelease, reloadExtension } from "../src/runtime/web/live-update.js";
import { parkedReloadDigest } from "../extension/runtime/reload-preservation.js";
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
