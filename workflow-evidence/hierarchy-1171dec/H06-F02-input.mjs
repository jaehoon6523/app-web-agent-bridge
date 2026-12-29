import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';

const dir=path.dirname(fileURLToPath(import.meta.url)), snap=path.join(dir,'H06-F02-snapshot');
const sha=b=>createHash('sha256').update(b).digest('hex');
const manifest=JSON.parse(fs.readFileSync(path.join(snap,'manifest.json'),'utf8'));
const observed=JSON.parse(fs.readFileSync(path.join(snap,'observations.json'),'utf8'));
const selected=[
 ['docs/WORKER_PROVIDERS.md',24,63],
 ['src/runtime/workers/generic-jsonl-worker.js',74,143],
 ['src/runtime/workers/contract.js',18,34],
 ['src/runtime/workers/registry.js',24,45],
 ['src/orchestration/code-change-service.js',365,497],
 ['src/runtime/code-change-worker.js',49,65],
];
let input='H06-F02 independent technical review\nFixed source commit 1171dec10f3e9a9265f42f59d7eb1923b95b416b\n';
input+='Please independently trace one Generic Worker execution from submit through completion, internal session update, capture, persistence, candidate validation and cleanup. Assess this question using only the source excerpts, variant changes and observations below.\n';
input+='Does storing the submitted session beside each pending turn, checking the completion turnId and every explicit sessionId or threadId against that stored value, normalizing status and text before changing internal state, and then updating state protect concurrent pending turns and later submissions? Which counterexamples remain? What validation must happen before capture? How should absent identity fields, alias conflicts, failed status, malformed report text, duplicate completion and unknown turn IDs behave? Separate behavior observed in the registered service from direct adapter concurrency probes. State what the experiments establish and what provider contract remains unproven. Assess whether the probes could distort behavior or bake in the answer.\n';
input+='All observation identifiers have been replaced with S1, S2 or Tn. The table records separate temporary-service cases and direct-adapter concurrency cases. No provider shim was used.\n';
for(const [f,first,last] of selected){
 const b=fs.readFileSync(path.join(dir,'H06-F02-source',f));
 const lines=b.toString('utf8').split(/\r?\n/).slice(first-1,last);
 input+='\nSOURCE '+f+' lines '+first+'-'+last+' SHA256 '+sha(b)+'\n';
 input+=lines.map((s,i)=>String(first+i).padStart(4,'0')+' '+s.replaceAll(String.fromCharCode(96),'\\u0060')).join('\n')+'\n';
}
input+='\nVARIANT DIFFS\nU+0060 is rendered as the six characters \\u0060 in these diffs. Raw diffs and exact source hashes are preserved locally.\n';
for(const f of ['early-generic.diff','late-registry.diff','pinned-generic.diff']){
 const raw=fs.readFileSync(path.join(snap,f),'utf8');
 input+='\nDIFF '+f+' SHA256 '+sha(Buffer.from(raw))+'\n'+raw.replaceAll(String.fromCharCode(96),'\\u0060')+'\n';
}
const session=v=>v==null?null:v==='S2'?'S2':'S1';
const cases=observed.cases.map(x=>({variant:x.variant,case:x.mode,submittedSession:session(x.submittedSession),
 explicitResultSession:session(x.workerSession),internalBeforeClose:session(x.beforeClose?.sessionId),workerThread:session(x.workerThread),
 turnSessions:x.workerTurns?.map(t=>({session:session(t.sessionId),status:t.status})),
 captureCalls:x.captureCalls,persistCaptureCalls:x.persistCaptureCalls,persistThreadIdCalls:x.persistThreadCalls,
 sqliteTotalChangesDelta:x.threadWrites,captureThread:session(x.captureThread),capture:x.capture,candidate:x.candidate,
 pendingBeforeClose:x.beforeClose?.pendingCount,pendingAfterClose:x.afterClose?.pendingCount,
 serviceStage:x.stage,error:x.error?.includes('timed out')?'timeout':x.error?.includes('status')?'status-validation':x.error?.includes('identity')||x.error?.includes('session')?'identity-validation':x.error?.includes('report')?'report-parse':x.error??null}));
const parallel=observed.parallel.map(x=>({variant:x.variant,case:x.mode,submittedSessions:x.initialSession?'S1,S1':null,
 pendingAfterSubmit:x.afterSubmit.pendingCount,pendingAfterCompletion:x.after.pendingCount,
 completions:x.settled.map((s,i)=>s.status==='fulfilled'?{order:i+1,status:s.status,session:session(s.sessionId),thread:session(s.threadId)}:{order:i+1,status:s.status,error:s.error})}));
input+='\nOBSERVATIONS\n'+JSON.stringify({serviceCases:cases,parallelAdapterCases:parallel},null,2)+'\n';
input+='\nMEASUREMENT METHOD\nEach service case uses a fresh fixture, Git worktree and SQLite database. A JSONL child process receives a turn and emits the designated completion. The harness observes capture calls, persistence callbacks, database change counts, stored workerThread, worker session, workerTurns, candidate and stage. The generic adapter exposes a read-only pendingCount measurement. Wrong-turn cases end at the configured five-second service timeout and are reported as timeouts. Direct adapter tests submit two turns before either completion and then emit completions in reverse order or emit a conflicting threadId for one turn.\n';
input+='\nSOURCE AND VARIANT FINGERPRINTS\n'+JSON.stringify(manifest,null,2)+'\n';
if(input.includes(String.fromCharCode(96)))throw Error('Input must contain no literal U+0060');
const bytes=Buffer.from(input,'utf8');
const unsafe=/(?:audit-evidence\/|workflow-evidence\/|BRIDGE_RUNBOOK\.md|BRIDGE_TROUBLESHOOTING\.md|PR_HISTORY\.md|BEGIN (?:RSA |OPENSSH )?PRIVATE KEY|DASHBOARD_TOKEN\s*=\s*["']?[\w-]{16,})/iu;
const bad=input.split('\n').find(x=>unsafe.test(x.normalize('NFKC').replaceAll('\\','/')));
if(bad)throw Error('Sensitive-path filter match in excerpt: '+bad.slice(0,120));
for(const role of ['Critic','Judge'])fs.writeFileSync(path.join(dir,'H06-F02-'+role+'-input.txt'),bytes);
console.log(JSON.stringify({sha256:sha(bytes),bytes:bytes.length,containsBacktick:false,roles:2}));
