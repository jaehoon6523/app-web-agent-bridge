import {loadConfig} from '../../src/config.js';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {conversationRoot} from '../../src/conversation-store.js';
import {listPlainRuns} from '../../src/plain-run-history.js';
const config=loadConfig();
const hash=s=>createHash('sha256').update(String(s)).digest('hex');
const read=async p=>{const r=await fetch(new URL(p,config.baseUrl),{headers:{authorization:`Bearer ${config.dashboard.token}`},signal:AbortSignal.timeout(30000)}); if(!r.ok)throw Error(`${p.split('?')[0]} HTTP ${r.status}`);return r.json()};
const health=await read('/api/health');
const state=await read('/api/state');
const selector=await read('/api/selector-diagnostics');
const ps=JSON.parse(execFileSync('powershell',['-NoProfile','-Command',
  `$c=Get-NetTCPConnection -LocalPort ${config.port} -State Listen -ErrorAction Stop | Select-Object -First 1; $p=Get-CimInstance Win32_Process -Filter "ProcessId=$($c.OwningProcess)"; $parent=Get-CimInstance Win32_Process -Filter "ProcessId=$($p.ParentProcessId)"; $children=@(Get-CimInstance Win32_Process -Filter "ParentProcessId=$($p.ProcessId)" | Select-Object -ExpandProperty ProcessId); [pscustomobject]@{pid=$p.ProcessId;parent=$p.ParentProcessId;started=$p.CreationDate.ToUniversalTime().ToString('o');entry=($p.CommandLine -match 'src[\\\\/]server|scripts[\\\\/]start-live');managed=($parent.CommandLine -match 'start-live|managed');children=$children} | ConvertTo-Json -Compress`],{encoding:'utf8',windowsHide:true}));
const db=new DatabaseSync(config.persistence.databasePath,{readOnly:true});
const tables=db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(x=>x.name);
const counts=Object.fromEntries(tables.filter(n=>['code_change_runs','code_change_history','runs'].includes(n)).map(n=>[n,db.prepare(`SELECT count(*) AS n FROM ${n}`).get().n]));
const records=db.prepare('SELECT record_json FROM code_change_runs').all().map(x=>JSON.parse(x.record_json));
const scoped=selector.delivery?.scopedDeliveries??[];
const historical=JSON.parse(fs.readFileSync(new URL('./H03-F02-X4-0128-preflight.json',import.meta.url),'utf8')).protected;
// The dashboard projection redacts document/frame IDs for protected scopes.
const protectedMatches=historical.filter(p=>scoped.some(s=>s.runId===p.runId&&s.sessionId===p.sessionId&&s.currentDeliveryId===p.deliveryId
  &&s.tabId===p.tabId)).length;
const fieldMatches=Object.fromEntries(['runId','sessionId','currentDeliveryId','tabId'].map(k=>[k,
  historical.filter(p=>scoped.some(s=>s[k]===p[k==='currentDeliveryId'?'deliveryId':k])).length]));
const scopeShapes=scoped.map(s=>Object.fromEntries(Object.entries(s).map(([k,v])=>[k,typeof v==='object'&&v!==null?Object.keys(v):typeof v])));
const ownerKeys=['runId','sessionId','currentDeliveryId','documentId','tabId'];
const owners=scoped.map(x=>Object.fromEntries(ownerKeys.map(k=>[k,x[k]??null]))).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)));
const runRoot=conversationRoot(path.dirname(config.persistence.databasePath));
const plain=await listPlainRuns(runRoot);
const existing=plain.filter(r=>JSON.stringify([r.objective,r.runId,r.crossReviewSourceRunId]).includes('H04-F02'));
const queries=fs.readdirSync(runRoot,{withFileTypes:true}).filter(x=>x.isDirectory()&&/^plain-query-query_[a-f0-9-]{36}$/u.test(x.name));
let matchingQueries=0;
for(const q of queries){try{const v=JSON.parse(fs.readFileSync(path.join(runRoot,q.name,'run.json'),'utf8'));if(JSON.stringify([v.question,v.evidence]).includes('H04-F02'))matchingQueries++;}catch{}}
db.close();
const out={at:new Date().toISOString(),os:ps,configuredWorkspaceHash:hash(config.workspace),dbPathHash:hash(config.persistence.databasePath),
  health:{ok:health.ok,release:health.release,preserve:health.preservePendingDeliveries,webConnected:health.webConnected},
  stateKeys:Object.keys(state),selectorKeys:Object.keys(selector),databaseCounts:counts,
  stateSummary:{preparation:state.preparation?{lifecycle:state.preparation.lifecycle,stage:state.preparation.stage,state:typeof state.preparation.state==='string'?state.preparation.state:null,version:state.preparation.version}:null,
    codeRuns:state.runs?.length??null,worker:state.workerRuntime?{turnState:state.workerRuntime.turnState,processState:state.workerRuntime.processState,turnIdHash:hash(state.workerRuntime.turnId??state.workerRuntime.workerTurnId??''),keys:Object.keys(state.workerRuntime)}:null,
    runningPlain:plain.filter(r=>r.status==='RUNNING').length,activeCode:records.filter(r=>['RUNNING','IMPLEMENTING','VERIFYING','REVIEWING','APPLYING'].includes(r.stage)).length},
  selectorSummary:{busy:selector.delivery?.busy??null,current: Boolean(selector.delivery?.currentDeliveryId),scopes:scoped.length,protectedMatches,fieldMatches,scopeShapes,protectedExpected:historical.length,documentFrameVerified:false,scopeFingerprint:hash(JSON.stringify(owners)),truncated:selector.delivery?.scopedDeliveriesTruncated},
  existingH04:{plain:existing.map(r=>({runId:r.runId,status:r.status})),queries:matchingQueries}};
fs.writeFileSync(new URL(process.argv.includes('--compare')?'./H04-F02-live-owner-compare.json':process.argv.includes('--post')?'./H04-F02-live-postflight.json':'./H04-F02-live-preflight.json',import.meta.url),JSON.stringify(out,null,2)+'\n');
console.log(JSON.stringify(process.argv.includes('--compare')?out.selectorSummary:out,null,2));
