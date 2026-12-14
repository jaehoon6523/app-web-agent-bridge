import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { aggregate } from "./state.js";
import { Contract, check, token, fields, channel, validate } from "./output.js";

const outcomes = new WeakSet();
function outcome(data) {
  outcomes.add(data);
  return Object.freeze(data);
}
export const ok = (value, values) => outcome({type:"OK",value,values});
export const unknown = (code,values) => outcome({type:"FAIL_UNKNOWN",code:token(code),values});
export function definite(code,values,{kind="DOMAIN"}={}) {
  check(["DOMAIN","DEFECT"].includes(kind));
  return outcome({type:"FAIL_DEFINITE",code:token(code),values,kind});
}
function correlation(base,extra) {
  const entries = fields(extra);
  for (const [k,v] of Object.entries(entries)) {
    check(["string","boolean","number"].includes(typeof v) && (!Object.hasOwn(base,k) || base[k] === v));
  }
  return Object.freeze({...base,...entries});
}
function level(node) {
  if (node.state === "SUCCESS") return "INFO";
  return node.failureKind === "DEFECT" ? "ERROR" : "WARN";
}
export function createLogger(options={}) {
  const config = validate(options);
  const als = new AsyncLocalStorage();
  function active() {
    const frame = als.getStore();
    check(frame && !frame.closed);
    return frame;
  }
  function getContext() {
    const frame = als.getStore();
    return !frame || frame.closed ? null : Object.freeze({...frame.meta});
  }
  function log(severity,event,extra={}) {
    const {meta,io} = active();
    check(["TRACE","DEBUG","INFO","WARN","ERROR"].includes(severity));
    const corr = correlation(meta.correlation,extra.correlation);
    io.emit({...meta,scope:token(extra.scope ?? meta.scope),correlation:corr},severity,token(event),
      fields(extra.values,corr,config.sanitize));
  }
  function markPending(code,values,obligationId = randomUUID()) {
    const frame = active();
    token(obligationId);
    if (frame.open.has(obligationId)) return obligationId;
    frame.open.set(obligationId,{obligationId,code:token(code),stepId:frame.meta.stepId});
    log("WARN","복구의무등록",{values:{...fields(values),code,obligation_id:obligationId}});
    return obligationId;
  }
  function resolvePending(id,result,evidenceRef) {
    const {open,node} = active();
    check(open.has(id) && outcomes.has(result) && (result.type==="OK" || result.kind==="DOMAIN"));
    check(typeof evidenceRef === "string" && evidenceRef.trim());
    node.reconciled.push({...open.get(id),type:result.type,evidenceRef});
    open.delete(id);
    log(result.type==="OK"?"INFO":"WARN","복구의무확정",{values:{obligation_id:id,evidence_ref:evidenceRef}});
  }
  function deferReconcile(id,{owner,reason,reference}) {
    const {open} = active();
    check(open.has(id));
    const info = {owner:token(owner),reason:token(reason)};
    if (reference !== undefined) info.reference = token(reference);
    Object.assign(open.get(id),info);
    log("WARN","복구책임위임",{values:{...info,obligation_id:id}});
  }
  function markMismatch(code,values) {
    active().report.hasMismatch = true;
    log("WARN","업무증거불일치",{values:{...fields(values),code:token(code)}});
  }
  function make(parent,name,opts,report,io) {
    token(name);
    const path = Object.freeze([...(parent?.path ?? []),name.replaceAll("%","%25").replaceAll(">","%3E")]);
    const stepId = randomUUID(), parentStepId = parent?.meta.stepId ?? null;
    const meta = {traceId:report.traceId,processId:report.processId,stepId,parentStepId,
      scope:token(opts.scope ?? parent?.meta.scope ?? config.defaultScope),chain:parent?.path.join(">") ?? "-",
      correlation:correlation(parent?.meta.correlation ?? {},opts.correlation)};
    if (parent?.meta.related) meta.related = parent.meta.related;
    if (!parent && opts.related) {
      const related = fields({...Object.fromEntries(Object.entries(opts.related).map(([k,v])=>["ref_"+k,v]))});
      meta.related = Object.freeze(Object.fromEntries(Object.entries(related).map(([k,v])=>{
        check(["ref_processId","ref_stepId","ref_obligationId"].includes(k));
        return [k.slice(4),token(v)];
      })));
    }
    const node = {stepId,parentStepId,name,critical:opts.critical ?? true,self:"PENDING",children:[],unresolved:[],reconciled:[]};
    check(typeof node.critical === "boolean");
    parent?.node.children.push(node);
    return {node,meta,report,io,path,open:new Map(),running:new Set(),parent,opts};
  }
  function begin(frame) {
    const {node,meta,opts,io,parent}=frame;
    const values = fields(opts.values,meta.correlation,config.sanitize);
    io.emit(meta,parent?"DEBUG":"INFO",node.name+"시작",values);
    return values;
  }
  function accept(frame,result,values) {
    const {node,meta,open}=frame;
    check(outcomes.has(result) && !frame.running.size);
    values = {...values,...fields(result.values,meta.correlation,config.sanitize)};
    if (result.type==="OK") {
      check(!node.reconciled.some(o=>o.type==="FAIL_DEFINITE"));
      node.value = result.value;
      if (open.size) log("WARN","미해결의무존재");
      else node.self="OK";
    } else if (result.type==="FAIL_DEFINITE") {
      node.self="FAIL"; node.failureKind=result.kind; node.failure=result.code;
    } else if (![...open.values()].some(o=>o.code===result.code)) markPending(result.code);
    return values;
  }
  function reject(frame,cause) {
    const {node,report,parent,open}=frame;
    let kind,code;
    if (frame.propagated?.has(cause)) node.self = open.size ? "PENDING" : "OK";
    else if (cause instanceof Contract) {
      report.executionStatus="CONTRACT_ERROR";
      node.self="FAIL"; kind="DEFECT"; code="CONTRACT_ERROR";
    } else {
      report.executionStatus="THREW";
      try { markPending("UNCLASSIFIED_EXCEPTION"); } catch { /* preserve original */ }
    }
    if (parent) (parent.propagated ??= new Set()).add(cause);
    node.failureKind=kind;
    node.failure=code;
  }
  function finish(frame,values,thrown,error) {
    const {node,meta,report,io,opts,parent,open}=frame;
    Object.assign(node,aggregate(node.self,node.failureKind,node.children,node.failure));
    node.unresolved=[...open.values(),...node.children.flatMap(c=>c.unresolved)];
    if (node.failure) values.code=node.failure;
    if (node.causeStepId) values.cause_step_id=node.causeStepId;
    if (parent) {
      const suffix = {SUCCESS:"성공",FAIL:"실패",PARTIAL:"부분성공",PENDING:"미확정"};
      try {
        io.emit(meta,level(node),node.name+suffix[node.state],{...values,state:node.state});
        io.emit(meta,"DEBUG",node.name+"종료");
      } catch (failure) { if (!thrown) throw failure; }
    } else {
      Object.assign(report,{root:node,state:node.state,result:node.state,unresolved:structuredClone(node.unresolved)});
      if (opts.describeResult) {
        try { report.result=token(opts.describeResult(structuredClone(report))); }
        catch (failure) {
          try { io.emit(meta,failure instanceof Contract?"ERROR":"WARN","결과표시실패"); }
          catch (sink) { if (!thrown) { thrown=true;error=sink; } }
        }
      }
      try { io.finish(meta,level(node),node.name+"종료",values); }
      catch (failure) { if (!thrown) throw failure; }
    }
    if (thrown) throw error;
    return parent ? node : report;
  }
  async function execute(frame,fn) {
    let values={},thrown=false,error;
    try {
      values=begin(frame);
      const result=await fn();
      values=accept(frame,result,values);
    } catch (cause) {
      thrown=true; error=cause;
      reject(frame,cause);
    } finally {
      frame.closed=true;
      if (frame.running.size) await Promise.allSettled([...frame.running]);
    }
    return finish(frame,values,thrown,error);
  }
  // Synchronous observers must not insert a yield between a store update and its caller.
  function stepSync(name,fn,opts={}) {
    const parent=active();
    const frame=make(parent,name,opts,parent.report,parent.io);
    return als.run(frame,()=>{
      let values={},thrown=false,error;
      try {
        values=begin(frame);
        values=accept(frame,fn(),values);
      } catch (cause) {
        thrown=true; error=cause;
        reject(frame,cause);
      } finally { frame.closed=true; }
      return finish(frame,values,thrown,error);
    });
  }
  function noteThrow() {
    const {report}=active();
    if (report.executionStatus==="RETURNED") report.executionStatus="THREW";
  }
  function step(name,fn,opts={}) {
    const parent=active();
    const frame=make(parent,name,opts,parent.report,parent.io);
    const promise=als.run(frame,execute,frame,fn);
    parent.running.add(promise);
    const remove=()=>parent.running.delete(promise);
    promise.then(remove,remove);
    return promise;
  }
  function runProcess(traceId,fn,opts={}) {
    check(!getContext());
    const report={traceId:token(traceId),processId:randomUUID(),executionStatus:"RETURNED",
      hasWarning:false,hasError:false,hasMismatch:false,outputDegraded:false};
    const frame=make(null,opts.name ?? "Process",opts,report,channel(config,report));
    return als.run(frame,execute,frame,fn);
  }
  return {runProcess,step,stepSync,noteThrow,log,markPending,resolvePending,deferReconcile,markMismatch,getContext};
}
