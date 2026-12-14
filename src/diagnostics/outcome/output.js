const reserved = new Set(("version level scope event chain trace_id process_id seq event_id step_id parent_step_id ts related_process_id related_step_id related_obligation_id state result execution_status unresolved_count warning error mismatch output_degraded journal_status cause_step_id traceId processId eventId stepId parentStepId timestamp correlation related values").split(" "));
export class Contract extends Error {}
export function check(condition) {
  if (!condition) throw new Contract("Invalid observation contract");
}
export function token(value) {
  check(typeof value === "string" && /^[^\s\[\]\p{C}]+$/u.test(value));
  return value;
}
function safe(value, seen = new Set()) {
  if (value === null || typeof value === "boolean" || typeof value === "string" || Number.isFinite(value)) return value;
  check(typeof value === "object" && !seen.has(value));
  const array = Array.isArray(value);
  check(array || [null,Object.prototype].includes(Object.getPrototypeOf(value)));
  seen.add(value);
  const result = array ? [] : Object.create(null);
  for (const k of Object.keys(value)) {
    const desc = Object.getOwnPropertyDescriptor(value,k);
    check("value" in desc && /^[a-zA-Z_][a-zA-Z0-9_]*$|^\d+$/u.test(k));
    result[k] = /password|token|authorization|cookie|secret|cvv|cardnumber/iu.test(k.replaceAll("_","")) ?
      "[REDACTED]" : safe(desc.value,seen);
  }
  seen.delete(value);
  return result;
}
export function fields(input = {}, correlation = {}, sanitize) {
  check(input && typeof input === "object" && !Array.isArray(input));
  const data = safe(input);
  if (sanitize) return fields(sanitize(data),correlation);
  for (const k of Object.keys(data)) check(/^[a-zA-Z_]/u.test(k) && !reserved.has(k) && !Object.hasOwn(correlation,k));
  return data;
}
function encode(value) {
  return typeof value === "string" && /^[^\s="\\\p{C}]+$/u.test(value) ? value :
    JSON.stringify(value).replaceAll("\u2028","\\u2028").replaceAll("\u2029","\\u2029");
}
export function format(e) {
  const attrs = {chain:e.chain,trace_id:e.traceId,process_id:e.processId,seq:e.seq,event_id:e.eventId,
    step_id:e.stepId,parent_step_id:e.parentStepId,ts:e.timestamp};
  for (const [k,v] of Object.entries(e.related ?? {})) attrs["related_"+k.replace("Id","_id")] = v;
  return "["+e.level+"] ["+e.scope+"] "+e.event+" "+Object.entries({...attrs,...e.correlation,...e.values})
    .map(([k,v]) => k+"="+encode(v)).join(" ");
}
function sync(value) {
  if (value && typeof value.then === "function") {
    Promise.resolve(value).catch(()=>{});
    check(false);
  }
}
export function validate(options) {
  const config = {mode:process.env.OUTCOME_CONTEXT_MODE ?? "DEBUG", defaultScope:"app",output:console.log,
    maxBufferedEvents:1000,maxBufferedBytes:1048576,...options};
  token(config.defaultScope);
  check(["DEBUG","RELEASE"].includes(config.mode) && typeof config.output === "function");
  check(!config.journalRequired || config.journal);
  if (config.journal) check(["write","flush"].every(k=>typeof config.journal[k] === "function"));
  if (config.sanitize !== undefined) check(typeof config.sanitize === "function");
  for (const n of [config.maxBufferedEvents,config.maxBufferedBytes]) check(Number.isSafeInteger(n) && n>0);
  return config;
}
export function channel(config, report) {
  const {mode,output,journal,maxBufferedEvents,maxBufferedBytes} = config;
  let seq = 0, bytes = 0, streaming = mode === "DEBUG";
  const buffer = [];
  report.journalStatus = journal ? "ACCEPTED" : "NOT_CONFIGURED";
  function print(e) {
    try { sync(output(format(e))); }
    catch (error) {
      report.outputDegraded = true;
      if (error instanceof Contract) report.hasError = true;
    }
  }
  function create(frame,level,event,values) {
    if (level === "WARN") report.hasWarning = true;
    if (level === "ERROR") report.hasError = true;
    return {version:1,...frame,level,event,seq:++seq,eventId:report.processId+":"+seq,timestamp:new Date().toISOString(),values};
  }
  function emit(frame,level,event,values={},local=false) {
    if (level === "TRACE" && mode === "RELEASE") return;
    const e = create(frame,level,event,values);
    let failure;
    if (journal && !local) {
      try { sync(journal.write(structuredClone(e))); }
      catch (error) {
        failure = error ?? new Error();
        report.journalStatus = "FAILED";
        report.outputDegraded = true;
      }
    }
    if (streaming) print(e);
    else {
      const size = Buffer.byteLength(JSON.stringify(e));
      if (buffer.length >= maxBufferedEvents || bytes+size > maxBufferedBytes) {
        streaming = true;
        report.outputDegraded = true;
        buffer.splice(0).forEach(print);
        print(e);
        emit(frame,"WARN","로그버퍼한도도달",{},Boolean(failure));
      } else { buffer.push(e); bytes += size; }
    }
    if (failure) {
      emit(frame,failure instanceof Contract ? "ERROR" : "WARN","저널기록실패",{},true);
      if (config.journalRequired) throw failure;
    }
  }
  function finish(frame,level,name,values) {
    const summary = create(frame,level,name,{});
    const update = () => Object.assign(summary.values,values,{state:report.state,result:report.result,
      execution_status:report.executionStatus,unresolved_count:report.unresolved.length,
      warning:report.hasWarning,error:report.hasError,mismatch:report.hasMismatch,
      output_degraded:report.outputDegraded,journal_status:report.journalStatus});
    update();
    let failure;
    if (journal) for (const method of ["write","flush"]) {
      try { sync(method === "write" ? journal.write(structuredClone(summary)) : journal.flush()); }
      catch (error) { failure ??= error ?? new Error(); report.journalStatus = "FAILED"; }
    }
    if (failure instanceof Contract) report.hasError = true;
    else if (failure) report.hasWarning = true;
    const detail = report.state !== "SUCCESS" || report.hasWarning || report.hasError || report.hasMismatch || report.outputDegraded;
    if (detail) for (const event of buffer) {
      if (report.state !== "FAIL" || ["WARN","ERROR"].includes(event.level)) print(event);
    }
    if (failure) print({...summary,event:"저널종료기록실패",level:failure instanceof Contract?"ERROR":"WARN",values:{}});
    update();
    print(summary);
    if (failure && config.journalRequired) throw failure;
  }
  return {emit,finish};
}
