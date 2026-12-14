import assert from "node:assert/strict";
import { setupAudit } from "./audit-fixtures.js";
import { createBridgeObserver } from "../../src/diagnostics/outcome/bridge-adapter.js";
import { createOutcomeJournal } from "../../src/diagnostics/outcome/file-journal.js";

// Same audit input and acknowledgement contract in each mode. Console I/O
// is captured in memory so the measurement includes formatting and journal I/O.
async function trial(mode,round) {
  let cleanup;
  const f=setupAudit({after(fn){cleanup=fn;}},{reviewVerdicts:["SATISFIED"]});
  try {
    const {filename,webSession}=f.options;
    const disk=createOutcomeJournal(filename);
    const rows=[],lines=[],writes=[];
    const journal={flush:disk.flush,write(event) {
      const start=performance.now();
      disk.write(event);
      writes.push(performance.now()-start);
    }};
    f.service.outcome=createBridgeObserver({mode,journal,lookupAck:disk.lookup,output:line=>lines.push(line)});
    const update=f.service.update.bind(f.service);
    const started=new Map();
    f.service.update=(runId,changes)=>{
      const saved=update(runId,changes);
      for (const r of changes.webDeliveryReceipts??[]) {
        if (r.state==="ACK_PENDING" && !started.has(r.deliveryId)) started.set(r.deliveryId,{time:performance.now()});
        const row=started.get(r.deliveryId);
        if (r.state==="ACKNOWLEDGED" && row) {
          const end=performance.now();
          rows.push({role:r.role,dispatchMs:row.dispatch-row.time,ackToSaveMs:end-row.dispatch,totalMs:end-row.time});
          started.delete(r.deliveryId);
        }
      }
      return saved;
    };
    const ack=webSession.acknowledgeDelivery.bind(webSession);
    webSession.acknowledgeDelivery=input=>{
      started.get(input.turnId).dispatch=performance.now();
      return ack(input);
    };
    const start=performance.now();
    const run=await f.run();
    const elapsedMs=performance.now()-start;
    assert.equal(run.stage,"AWAITING_APPLY");
    assert.deepEqual(rows.map(r=>r.role),["JUDGE","CRITIC"]);
    assert.equal(f.acknowledgements.length,2);
    assert.equal(writes.length===0,mode==="OFF");
    console.log(JSON.stringify({mode,round,elapsedMs,rows,writes,lines:lines.length}));
  } finally {await cleanup();}
}
const modes=["OFF","DEBUG","RELEASE"];
for (let round=0;round<3;round++) {
  for (let i=0;i<3;i++) await trial(modes[(round+i)%3],round);
}
