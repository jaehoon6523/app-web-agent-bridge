import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { rejectContaminatedPatch } from '../../src/orchestration/blind-input.js';
const dir=path.dirname(fileURLToPath(import.meta.url));
const sha=x=>createHash('sha256').update(x).digest('hex');
const snapshot=path.join(dir,'H05-F02-snapshot');
const files=[['docs/WORKER_PROVIDERS.md',1,110],['src/runtime/workers/generic-jsonl-worker.js',1,165],
  ['src/runtime/workers/registry.js',1,100],['src/runtime/workers/contract.js',1,100],
  ['src/runtime/code-change-worker.js',1,100],['src/orchestration/code-change-service.js',215,275],
  ['src/orchestration/code-change-service.js',365,460],['src/orchestration/code-change-service.js',460,515],
  ['src/persistence/code-change-store.js',1,180]];
let input='H05-F02 independent review. Use only the fixed source excerpts and isolated observations below. Fixed commit 1171dec10f3e9a9265f42f59d7eb1923b95b416b.\n';
input+='Trace the first mismatch and last safe rejection boundary for an explicit S1 to S2 completion in the same turn. Compare the two isolated changes with the original. Determine what happens to the next turn and pending state. Identify the minimum checks needed, counterexamples and unresolved provider contracts. Distinguish capture, candidate, persistence and repeated start responsibilities. Assess the reliability and limits of the probes. Give your own evidence based assessment.\n';
for(const [f,a,b] of files){const bytes=fs.readFileSync(path.join(dir,'H04-F02-source',f));
  input+=`\n--- ${f} lines ${a}-${b}; SHA256 ${sha(bytes)} ---\n`+bytes.toString('utf8').split(/\r?\n/u).slice(a-1,b).map((s,i)=>`${a+i}: ${s}`).join('\n')+'\n';}
const observed=JSON.parse(fs.readFileSync(path.join(snapshot,'observations.json'),'utf8'));
const scrub=observed.map(o=>({variant:o.variant,mode:o.mode,stage:o.stage,captureCalls:o.captureCalls,
  persistCaptureCalls:o.persistCaptureCalls,persistThreadCalls:o.persistThreadCalls,threadWrites:o.threadWrites,
  initialSession:o.submittedSession?'S1':undefined,workerThread:o.workerThread?'S1':o.workerThread,
  internalSession:o.internalBeforeClose?(o.internalBeforeClose.sessionId===o.submittedSession?'S1':'S2'):undefined,
  captureThread:o.captureThread?(o.captureThread===o.submittedSession?'S1':'S2'):undefined,
  completionSession:o.worker?.sessionId?(o.worker.sessionId===o.submittedSession?'S1':'S2'):undefined,
  turnStatuses:o.workerTurns?.map(t=>t.status),capture:o.capture,candidate:o.candidate,error:o.error,
  firstError:o.firstError,nextSession:o.nextSession?(o.nextSession===o.firstSession?'S1':'S2'):undefined}));
input+='\nIsolated observations. S1 denotes the initial submitted session in each fixture. S2 denotes the explicit alternate. Each service case uses a separate temporary Git workspace and SQLite database. The same-instance test calls the generic adapter directly. Variants early and late change only the generic completion handler or registry capture boundary respectively.\n'+JSON.stringify(scrub,null,2)+'\n';
input+='\nProbe method. A Node child emits JSONL using the submitted turn ID. The fixture edits file.txt in its temporary worktree. Callback wrappers count calls and SQLite total_changes deltas for persistThreadId. Service state is read back from code_change_runs. Wrong turn is bounded by the fixture timeout. The duplicate case emits the same completion twice. No actual vendor shim is exercised.\n';
input+='\nVariant source fingerprints:\n'+JSON.stringify(JSON.parse(fs.readFileSync(path.join(snapshot,'manifest.json'),'utf8')).variants,null,2)+'\n';
const bytes=Buffer.from(input);rejectContaminatedPatch(bytes);
for(const role of ['Critic','Judge'])fs.writeFileSync(path.join(dir,`H05-F02-${role}-input.txt`),bytes);
console.log(JSON.stringify({sha256:sha(bytes),utf8Bytes:bytes.length}));
