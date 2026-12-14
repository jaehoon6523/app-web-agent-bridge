import { setupAudit } from "./audit-fixtures.js";
import { publishCrashCheckpoint } from "./audit-crash-checkpoint.js";
import { createDeliveryRecoveryActions } from "../../src/orchestration/delivery-recovery-actions.js";
import { createBridgeObserver } from "../../src/diagnostics/outcome/bridge-adapter.js";
import { createOutcomeJournal } from "../../src/diagnostics/outcome/file-journal.js";

const f = setupAudit({after() {}}, {reviewVerdicts:["SATISFIED"]});
const {filename,project,webSession:web} = f.options;
const journal = createOutcomeJournal(filename);
const observer = createBridgeObserver({mode:"RELEASE",journal,lookupAck:journal.lookup});
f.service.outcome = observer;
publishCrashCheckpoint("ready",{directory:f.directory,filename,project});
const realAck = web.acknowledgeDelivery.bind(web);
web.acknowledgeDelivery = async input => ({...await realAck(input),currentDeliveryId:input.turnId});
const run = await f.run();
const [receipt] = run.webDeliveryReceipts;
const {deliveryId,sessionId,conversationUrl} = receipt;
const input = {runId:run.runId,currentDeliveryId:deliveryId,sessionId,conversationUrl};
web.inspectDelivery = async () => ({...input,scopedDeliveries:[],hasCompletedDelivery:false});
web.inspect = async () => ({binding:web.activeBinding});
web.acknowledgeDelivery = realAck;
const actions = createDeliveryRecoveryActions({outcome:observer,web,getServices:async()=>({codeChanges:f.service}),
  getSources:async()=>({contexts:[],runs:[f.service.get(run.runId)]})});
const update = f.service.update.bind(f.service);
f.service.update = (id,changes) => {
  const saved = update(id,changes);
  if (changes.webDeliveryReceipts?.some(row=>row.state==="ACKNOWLEDGED")) {
    publishCrashCheckpoint("boundary",{runId:id,deliveryId,ackCalls:f.acknowledgements.length});
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0);
  }
  return saved;
};
await actions.acknowledge(input);
throw new Error("missed ACK save boundary");
