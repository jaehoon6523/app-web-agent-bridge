import { AsyncLocalStorage } from "node:async_hooks";
import { createHash } from "node:crypto";
import { createLogger, ok, definite, unknown } from "./context.js";

const own = (data,key) => data && Object.getOwnPropertyDescriptor(data,key)?.value;
export function project(data) {
  const values = {};
  for (const key of ["bytes","iteration","count"]) {
    const v = own(data,key);
    if (Number.isSafeInteger(v) && v>=0) values[key]=v;
  }
  for (const key of ["runId","turnId","sessionId","deliveryId","conversationId","candidateId","auditManifestHash","patchHash","diffSha256"]) {
    const v = own(data,key);
    if (typeof v==="string" && v.length) values[key]=createHash("sha256").update(v).digest("hex").slice(0,24);
  }
  for (const key of ["role","phase"]) {
    const v = own(data,key);
    if (["JUDGE","CRITIC","WORKER","ROUND0","ROUND1"].includes(v)) values[key]=v;
  }
  const verdictReason = own(data,"verdictReason");
  if (["MARKER_INVALID","FORMAT_INVALID","ID_MISSING","ID_DUPLICATE","EXPLICIT_INSUFFICIENT"].includes(verdictReason)) {
    values.verdictReason=verdictReason;
  }
  return values;
}

function failedResult(value) {
  return ["status","state","stage"].some(k=>["FAILED","FAIL"].includes(own(value,k)))
    || own(value,"success")===false || own(value,"ok")===false;
}

function auditResult(runId, run) {
  if (own(run, "runId") !== runId) return unknown("RUN_LEDGER_UNAVAILABLE");
  const stage = own(run, "stage");
  const reason = own(run, "terminationReason");
  if (stage === "AWAITING_APPLY" && own(run, "auditResult") === "PASS") {
    const candidateId = own(own(run, "candidate"), "candidateId");
    const review = own(run, "reviews")?.at(-1);
    if (candidateId && own(review, "candidateId") === candidateId && own(review, "decision") === "PASS") return ok();
  }
  if (stage === "INCONCLUSIVE") return definite(reason === "ITERATION_LIMIT" ? reason : stage);
  if (stage === "HOLD") {
    return definite(["WEB_BINDING_REQUIRED", "REPORT_REPAIR_LIMIT", "EVIDENCE_LIMIT",
      "USER_DECISION_REQUIRED", "PLAN_REPAIR_LIMIT", "PLAN_CONSENSUS_NOT_REACHED"].includes(reason) ? reason : stage);
  }
  if (stage === "FAILED" || stage === "CANCELLED") return definite(stage);
  return unknown(stage === "RECOVERY_REQUIRED" || stage === "REWORK" ? stage : "RUN_OUTCOME_UNCONFIRMED");
}

const identityKeys=["runId","turnId","sessionId","deliveryId","conversationId"];
function identity(data) {
  const fields=identityKeys.map(k=>own(data,k));
  if (!fields.every(v=>typeof v==="string" && v.trim())) return null;
  return JSON.stringify(fields);
}

export function createBridgeObserver({mode="OFF",output=console.log,journal=undefined,lookupAck=undefined,onReport=(_report)=>{}}={}) {
  if (mode==="OFF") return undefined;
  const storage=new AsyncLocalStorage();
  const config={mode,output,journal};
  const base=createLogger(config);
  const fingerprint = parts => createHash("sha256").update(JSON.stringify(parts)).digest("hex");
  const pendingDeliveries=new Map();
  function recoveryKey(runId,deliveryId,sessionId,url) {
    const ids=[runId,deliveryId,sessionId,url];
    return ids.every(id=>typeof id==="string" && id.length) ? fingerprint(ids) : null;
  }

  function event(name,data={},classification="INFO",references={},existingId=undefined) {
    const frame=storage.getStore();
    if (!frame) return;
    try {
      const {logger}=frame;
      if (classification==="UNCLASSIFIED") {
        if (frame.propagated.size) return;
        classification="PENDING";
      }
      const pending=classification==="PENDING";
      const fail=classification==="FAIL";
      logger.log(fail||pending?"WARN":classification,name,{values:project(data)});
      if (name==="REJECTED_FORMAT" && fail) frame.rejected=true;
      else if (name==="PASS") frame.rejected=false;
      else if (fail) frame.failure=definite(name);
      if (pending) {
        const id=logger.markPending(name,{...project(data),...references},existingId);
        frame.open.set(id,{key:identity(data),hash:own(data,"responseSha256")});
        return id;
      }
    } catch { /* Observation never authorizes or blocks domain operations. */ }
  }

  // Called only after a domain check, never inferred from an INFO/ACK label.
  function reconcile(id,evidence) {
    const frame=storage.getStore();
    const pending=frame?.open.get(id);
    if (!pending?.key) return false;
    try {
      const receipt=own(evidence,"receipt");
      const binding=own(evidence,"binding");
      const hash=own(own(receipt,"responseRef"),"sha256");
      if (frame.runId!==own(evidence,"runId") || identity(evidence)!==pending.key
        || own(receipt,"state")!=="ACKNOWLEDGED" || own(receipt,"deliveryId")!==own(evidence,"deliveryId")
        || own(receipt,"sessionId")!==own(evidence,"sessionId")
        || own(binding,"activeDeliveryId")!==null
        || !["runId","sessionId","conversationId"].every(k=>own(binding,k)===own(evidence,k))
        || typeof hash!=="string" || !/^(?:sha256:)?[a-f0-9]{64}$/u.test(hash) || pending.hash!==hash) return false;
      frame.logger.resolvePending(id,ok(),hash);
      frame.open.delete(id);
      return true;
    } catch { return false; }
  }
  function originalFor(runId,key) {
    return lookupAck ? lookupAck(project({runId}).runId,key) : pendingDeliveries.get(key);
  }

  function unconfirmedAck(receipt,binding,code="ACK_UNCONFIRMED") {
    const {deliveryId,sessionId}=receipt;
    const {runId,conversationId,conversationUrl}=binding;
    const responseSha256=receipt.responseRef?.sha256;
    const request={runId,turnId:deliveryId,deliveryId,sessionId,conversationId,responseSha256};
    const key=recoveryKey(runId,deliveryId,sessionId,conversationUrl);
    const evidenceHash=fingerprint([conversationId,responseSha256]);
    const references=key && identity(request) && responseSha256 ? {deliveryKey:key,evidenceHash} : {};
    let previous;
    try { if (key) previous=originalFor(runId,key); }
    catch { return event("ACK_REFERENCE_UNREADABLE",{},"PENDING"); }
    if (previous && previous.evidenceHash !== evidenceHash) return event("ACK_EVIDENCE_CONFLICT",{},"PENDING");
    const obligationId=event(code,{role:receipt.role,...request},"PENDING",
      previous ? {} : references,previous?.related.obligationId);
    if (previous || !obligationId || !identity(request) || !responseSha256 || !conversationUrl) return obligationId;
    if (!key || lookupAck) return obligationId;
    const {processId,stepId}=storage.getStore().logger.getContext();
    if (pendingDeliveries.size>=256) pendingDeliveries.delete(pendingDeliveries.keys().next().value);
    pendingDeliveries.set(key,{related:{processId,stepId,obligationId},evidenceHash});
    return obligationId;
  }
  function recoverAck(input,work) {
    const key=recoveryKey(own(input,"runId"),own(input,"currentDeliveryId"),own(input,"sessionId"),own(input,"conversationUrl"));
    let original;
    let lookupFailed=false;
    if (key) {
      try { original=originalFor(input.runId,key); }
      catch { lookupFailed=true; }
    }
    return observe(input?.runId ?? input?.currentDeliveryId,()=>{
      if (lookupFailed) event("ACK_REFERENCE_UNREADABLE",{},"PENDING");
      return work();
    },{related:original?.related,
      prepare:frame=>{ frame.originalAck=original; frame.recoveryKey=key; }});
  }
  function pendingAck(input,owner,receipt) {
    try {
      const runId=own(input,"runId"), deliveryId=own(input,"currentDeliveryId");
      const sessionId=own(input,"sessionId"), conversationId=own(owner,"conversationId");
      const responseSha256=own(own(receipt,"responseRef"),"sha256");
      const request={runId,turnId:deliveryId,deliveryId,sessionId,conversationId,responseSha256};
      const parent=storage.getStore()?.parent;
      if (owner.runId!==runId || owner.sessionId!==sessionId || owner.activeDeliveryId!==deliveryId
        || owner.conversationUrl!==input.conversationUrl || receipt.deliveryId!==deliveryId
        || receipt.sessionId!==sessionId || receipt.state!=="ACK_PENDING"
        || (receipt.conversationUrl && receipt.conversationUrl!==input.conversationUrl)
        || (owner.role && receipt.role!==owner.role)) {
        event("ACK_OWNER_UNCONFIRMED",{},"PENDING");
        return undefined;
      }
      const id=parent?.originalAck
        ? event("ACK_PENDING",request,"PENDING",{},parent.originalAck.related.obligationId)
        : unconfirmedAck(receipt,owner,"ACK_PENDING");
      return saved=>{
        try {
          if (own(saved,"runId")!==runId || own(owner,"runId")!==runId
            || own(receipt,"sessionId")!==sessionId || own(receipt,"deliveryId")!==deliveryId
            || own(receipt,"state")!=="ACK_PENDING") return false;
          const receipts=own(saved,"webDeliveryReceipts")?.filter(r=>own(r,"deliveryId")===deliveryId);
          const bindings=own(saved,"conversationBindings")?.filter(b=>own(b,"sessionId")===sessionId);
          if (receipts?.length!==1 || bindings?.length!==1) return false;
          const frame=storage.getStore();
          const process=frame.parent ?? frame;
          const original=process.originalAck;
          if (original && (original.evidenceHash!==fingerprint([conversationId,responseSha256]))) return false;
          const confirmed=reconcile(id,{...request,receipt:receipts[0],binding:bindings[0]});
          if (confirmed && process.recoveryKey && (!original || pendingDeliveries.get(process.recoveryKey)===original)) {
            pendingDeliveries.delete(process.recoveryKey);
          }
          return confirmed;
        } catch { return false; }
      };
    } catch { return undefined; }
  }
  function restoreAcknowledged(run,artifacts) {
    try {
      const receipts=run.webDeliveryReceipts ?? [];
      if (!lookupAck || !receipts.some(r=>r.state==="ACKNOWLEDGED")) return;
      const outstanding=lookupAck(project(run).runId);
      if (!outstanding?.size) return;
      for (const receipt of receipts) {
        const {deliveryId,sessionId,conversationUrl,responseRef,packetRef}=receipt;
        if (receipt.state!=="ACKNOWLEDGED" || receipts.filter(r=>r.deliveryId===deliveryId).length!==1) continue;
        const key=recoveryKey(run.runId,deliveryId,sessionId,conversationUrl);
        const original=outstanding.get(key);
        if (!original) continue;
        const bindings=run.conversationBindings.filter(b=>b.sessionId===sessionId);
        const [owner]=bindings;
        if (bindings.length!==1 || owner.activeDeliveryId!==null || owner.role!==receipt.role
          || owner.runId!==run.runId || owner.conversationUrl!==conversationUrl || !owner.conversationId
          || original.evidenceHash!==fingerprint([owner.conversationId,responseRef?.sha256])) continue;
        if (!artifacts.verify(responseRef.sha256) || !artifacts.verify(packetRef.sha256)) continue;
        const {related}=original;
        void observe(run.runId,()=>{
          const {logger}=storage.getStore();
          logger.markPending("ACK_PENDING",project(receipt),related.obligationId);
          logger.resolvePending(related.obligationId,ok(),responseRef.sha256);
        },{related}).catch(()=>{});
      }
    } catch { /* Incomplete evidence leaves recovery pending. */ }
  }

  function defect(actual) {
    const frame=storage.getStore();
    if (!frame) return;
    frame.failure=definite("RESPONSE_CONTRACT_MISMATCH",{
      expected:"string",actual,dependency:"response.rawText",file:"src/orchestration/plain-role-loop.js"
    },{kind:"DEFECT"});
  }
  function frameFor(runId,logger,parent=null) {
    return {runId,logger,parent,open:new Map(),propagated:new Set(),called:false,thrown:false,
      rejected:false,failure:null,value:undefined,error:undefined};
  }
  function result(frame) {
    const outcome = frameOutcome(frame);
    if (frame.parent && (outcome.type !== "OK" || frame.open.size || frame.childUnsettled)) {
      frame.parent.childUnsettled = true;
    }
    return outcome;
  }
  function frameOutcome(frame) {
    if (frame.failure) return frame.failure;
    if (frame.rejected) return definite("REJECTED_FORMAT");
    if (!frame.thrown && failedResult(frame.value)) return definite("SERVICE_FAILED");
    if (!frame.thrown && frame.readOutcome) {
      let outcome;
      try { outcome = frame.readOutcome(); }
      catch { outcome = unknown("RUN_LEDGER_UNAVAILABLE"); }
      if (outcome.type !== "OK") {
        frame.logger.log("WARN",outcome.code);
        // Reuse an established child failure or obligation for aggregate state.
        if (!frame.childUnsettled && !frame.open.size) return outcome;
      }
    }
    return ok();
  }
  function thrown(frame,error) {
    frame.thrown=true;
    frame.error=error;
    frame.logger.noteThrow();
    if (frame.parent) frame.parent.propagated.add(error);
    if (frame.propagated.has(error) || frame.failure || frame.rejected) return;
    if (!frame.open.size) event("UNCLASSIFIED_EXCEPTION",{},"PENDING");
    else frame.logger.log("WARN","EXCEPTION_OBSERVED",{values:{
      type:error instanceof TypeError ? "TypeError" : "Exception"
    }});
  }
  function deliver(frame,work) {
    if (!frame.called) return work();
    if (frame.thrown) throw frame.error;
    return frame.value;
  }
  async function execute(frame,work,start) {
    try {
      const report=await start(()=>storage.run(frame,async()=>{
        frame.called=true;
        try { frame.value=await work(); }
        catch (error) { thrown(frame,error); }
        return result(frame);
      }));
      if (!frame.parent) onReport(report);
    } catch { /* retain original return or exception even when the observer fails */ }
    return deliver(frame,work);
  }
  /** @param {string} runId
   * @param {Function} work
   * @param {{readOutcome?: Function, related?: object, prepare?: Function}} [options]
   */
  function observe(runId,work,{readOutcome,related,prepare}={}) {
    const current=storage.getStore();
    if (current && current.runId===runId && current.logger.getContext() && !readOutcome && !prepare) return work();
    const logger=current ? createLogger(config) : base;
    const frame=frameFor(runId,logger);
    frame.readOutcome=readOutcome;
    prepare?.(frame);
    return execute(frame,work,fn=>logger.runProcess(project({runId}).runId,fn,{name:"BridgeRun",related}));
  }
  function observeAudit(runId,work,readRun) {
    return observe(runId,work,{readOutcome:()=>auditResult(runId,readRun())});
  }
  function observePlain(runId,work,saved) {
    return observe(runId,work,{readOutcome:()=>saved() ? ok() : unknown("RUN_OUTCOME_UNCONFIRMED")});
  }
  function step(name,work,scope=undefined) {
    const parent=storage.getStore();
    if (!parent) return work();
    const {logger}=parent;
    return execute(frameFor(parent.runId,logger,parent),work,fn=>logger.step(name,fn,{scope}));
  }
  function sync(name,work,scope=undefined) {
    const parent=storage.getStore();
    if (!parent) return work();
    const {logger}=parent;
    const frame=frameFor(parent.runId,logger,parent);
    try {
      logger.stepSync(name,()=>storage.run(frame,()=>{
        frame.called=true;
        try { frame.value=work(); }
        catch(error) { thrown(frame,error); }
        return result(frame);
      }),{scope});
    } catch { /* no retries after the operation has started */ }
    return deliver(frame,work);
  }
  function snapshot(runId,status,target) {
    void observe(runId,()=>step("검토복원",()=>{
      if (status==="READY") {
        event("RESTORED",target);
        event("READY",target);
      } else event("RECOVERY_REFUSED",target,"PENDING");
    })).catch(()=>{});
  }
  return {event,observe,observeAudit,observePlain,snapshot,step,sync,defect,reconcile,pendingAck,unconfirmedAck,recoverAck,restoreAcknowledged};
}
