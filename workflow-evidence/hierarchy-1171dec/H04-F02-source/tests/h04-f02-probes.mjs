// Test-only ESM copies. No source file or production database is modified.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {execFileSync} from "node:child_process";

const root = new URL("../",import.meta.url);
const base = "1171dec10f3e9a9265f42f59d7eb1923b95b416b";
const sha = s => createHash("sha256").update(s).digest("hex");
export const hashes = {};
function pinned(file) {
  const url=new URL(file,root);
  const bytes=readFileSync(url);
  const original=execFileSync("git",["show",base+":"+file],{windowsHide:true});
  const lf=b=>b.toString("utf8").replaceAll("\r\n","\n");
  assert.equal(sha(lf(bytes)),sha(lf(original)),file+" differs from fixed commit");
  hashes[file]={snapshot:sha(bytes),gitBlobSha256:sha(original),lf:sha(lf(bytes))};
  return bytes.toString("utf8").replace(/from "(\.\.?\/[^"]+)"/gu,(_,p)=>'from "'+new URL(p,url).href+'"')
    .replace(/from '(\.\.?\/[^']+)'/gu,(_,p)=>'from "'+new URL(p,url).href+'"');
}
function replaceOnce(source,from,to) {
  assert.equal(source.split(from).length,2,from);
  return source.replace(from,()=>to);
}
const esm=s=>"data:text/javascript;base64,"+Buffer.from(s).toString("base64");
for(const file of ["src/orchestration/code-change-service.js","src/persistence/code-change-store.js",
  "src/runtime/workers/contract.js","src/repository/git-change-workspace.js","src/runtime/code-change-worker.js",
  "tests/helpers/audit-fixtures.js"]) pinned(file);
let generic=pinned("src/runtime/workers/generic-jsonl-worker.js");
generic=replaceOnce(generic,"  args = [],","  args = [], probe,");
generic=replaceOnce(generic,"const processHandle = spawn(", "probe.processSpawnCalls++; const processHandle = spawn(");
generic=replaceOnce(generic,"async start() {","async start() { probe.startCalls++;");
generic=replaceOnce(generic,'if (!sessionId) sessionId = `'+'${provider}_${randomUUID()}`;','if (!sessionId) { probe.sessionIdInitBranchCalls++; sessionId = `'+'${provider}_${randomUUID()}`; }');
generic=replaceOnce(generic,"pending.set(turnId, { resolve, reject });",
  "probe.submitted.push({turnId,sessionId}); pending.set(turnId, { resolve, reject });");
generic=replaceOnce(generic,'sessionId = message.sessionId || sessionId;',
  'probe.received.push({turnId,sessionId:message.sessionId??null,status:message.status??null}); sessionId = message.sessionId || sessionId;');
const genericModule=esm(generic);
export const {createGenericJsonlWorker}=await import(genericModule);
let registry=pinned("src/runtime/workers/registry.js");
registry=replaceOnce(registry,new URL("src/runtime/workers/generic-jsonl-worker.js",root).href,genericModule);
registry=replaceOnce(registry,"const worker = await createGenericJsonlWorker({","const worker = await createGenericJsonlWorker({probe:workerConfig.probe,");
export const normal=(await import(esm(registry))).createRegisteredCodeWorker;
const variant=replaceOnce(registry,"const started = await worker.start();","const started = {sessionId:worker.externalSessionId};");
export const withoutInner=(await import(esm(variant))).createRegisteredCodeWorker;
hashes.testOnly={generic:sha(generic),registry:sha(registry),withoutInner:sha(variant)};

export function counters(){
  return {startCalls:0,sessionIdInitBranchCalls:0,processSpawnCalls:0,submitted:[],received:[],
    workspaceCaptureCalls:0,persistThreadCalls:0,persistThreadWrites:0,persistCaptureCalls:0,
    workerThreadSaveTransactions:0,workerThreadSqlRowWrites:0,sql:[]};
}

// Scope to the synchronous CodeChangeStore.save triggered by persistThreadId.
// Count SQLite's actual changes and cross-check against the connection total.
export async function measureThreadSave(db,probe,save){
  const exec=db.exec,prepare=db.prepare,events=[];
  const total=()=>prepare.call(db,"SELECT total_changes() AS n").get().n;
  const before=total();
  db.exec=function(sql){
    const result=exec.call(this,sql);
    if(/^(BEGIN|COMMIT|ROLLBACK)/iu.test(sql)) events.push({op:sql});
    return result;
  };
  db.prepare=function(sql){
    const stmt=prepare.call(this,sql);
    const match=/^(UPDATE|INSERT INTO) (?:main\.)?(\w+)/iu.exec(sql);
    if(match){
      const run=stmt.run;
      stmt.run=function(...values){
        const result=run.apply(this,values);
        events.push({op:match[1],table:match[2],changes:Number(result.changes)});
        return result;
      };
    }
    return stmt;
  };
  try {
    const result=await save();
    const delta=total()-before;
    assert.equal(delta,events.reduce((n,e)=>n+(e.changes??0),0));
    probe.sql.push(...events);
    probe.workerThreadSqlRowWrites+=delta;
    probe.workerThreadSaveTransactions+=events.filter(e=>e.op==="COMMIT").length;
    return result;
  } finally {delete db.exec;delete db.prepare;}
}

