import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {loadConfig} from '../../src/config.js';
import {conversationRoot} from '../../src/conversation-store.js';
import assert from 'node:assert/strict';

const dir=path.dirname(fileURLToPath(import.meta.url)),c=loadConfig();
const read=f=>JSON.parse(fs.readFileSync(path.join(dir,f),'utf8'));
const sha=b=>createHash('sha256').update(b).digest('hex');
const state=read('H06-F02-live-state.json'),manifest=read('H06-F02-snapshot/manifest.json');
const observations=read('H06-F02-snapshot/observations.json'),before=read('H06-F02-before.json');
const after=read('H06-F02-after.json');
const api=async route=>{
 const r=await fetch(new URL(route,c.baseUrl),{headers:{authorization:'Bearer '+c.dashboard.token},signal:AbortSignal.timeout(30000)});
 if(!r.ok)throw Error('HTTP '+r.status);return r.json();
};
const answers=[];
const h05=read('H05-F02-proof.json');
for(const role of ['CRITIC','JUDGE']){
 const i=h05.independent.responses[role],ib=fs.readFileSync(path.join(dir,i.file));
 assert.equal(sha(ib),i.responseSha256);
 const x=h05.cross[role.toLowerCase()],xb=fs.readFileSync(path.join(dir,'H05-F02-Cross-'+role+'-response.txt'));
 assert.equal(sha(xb),x.responseSha256);assert.equal(x.state,'ACK_CONFIRMED');
 answers.push({role,independent:{turnId:i.turnId,sha256:i.responseSha256,bytes:ib.length,ack:i.ack},
  cross:{turnId:x.turnId,sha256:x.responseSha256,bytes:xb.length,ack:x.state==='ACK_CONFIRMED'}});
}
const root=conversationRoot(path.dirname(c.persistence.databasePath));
const first=(await api('/api/plain-worker-loop?runId='+state.failedIndependentRunId)).run;
const current=(await api('/api/plain-worker-loop?runId='+state.independentRunId)).run;
const cross=(await api('/api/plain-sequential-query?runId='+state.crossRunId)).run;
const firstDir=path.join(root,'plain-worker-'+first.runId),currentDir=path.join(root,'plain-worker-'+current.runId);
assert.equal(first.status,'FAILED');assert.equal(first.error,'PLAIN_WORKER_FAILED');assert.equal(first.turns.length,0);
assert.ok(!fs.existsSync(path.join(firstDir,'worker-thread.json'))&&!fs.existsSync(path.join(firstDir,'transcript.jsonl')));
const parallel=observations.parallel.map(x=>({variant:x.variant,case:x.mode,
 pendingAfterSubmit:x.afterSubmit.pendingCount,pendingAfterFirst:x.afterFirst.pendingCount,pendingAfterSecond:x.after.pendingCount,
 completions:x.settled.map(y=>y.status)}));
const crossRequest=read('H06-F02-cross-request.json');
const independentSaved=(current.turns??[]).filter(t=>t.receipt==='RESPONSE_SAVED').map(t=>{
 const responsePath='H06-F02-'+t.role+'-'+current.runId+'-'+t.turnId+'-response.txt';
 const stored=fs.readFileSync(path.join(dir,responsePath));assert.equal(stored.toString('utf8'),t.received);
 return {role:t.role,turnId:t.turnId,userMessageId:t.userMessageId,assistantMessageId:t.assistantMessageId,
  sha256:sha(stored),bytes:stored.length,file:responsePath,ack:(current.turns??[]).some(a=>a.receipt==='ACK_CONFIRMED'&&a.turnId===t.turnId)};
});
const crossEvents=(cross.turns??[]).map(t=>({event:t.event??t.receipt,role:t.role??null,turnId:t.turnId??null,code:t.code??null}));
const proof={at:new Date().toISOString(),status:cross.status==='COMPLETED'?'H06_F02_COMPLETED':'H06_F02_INCOMPLETE_BRIDGE_RECOVERY_REQUIRED',
 analysisCommit:manifest.base,archive:manifest.archive,sourceFiles:manifest.files,variants:manifest.variants,
 release:{before,after},existingReviews:{h05RunId:h05.cross.runId,status:h05.cross.status,answers},
 isolation:{serviceCases:observations.cases.length,variants:[...new Set(observations.cases.map(x=>x.variant))],
  casesPerVariant:Object.fromEntries([...new Set(observations.cases.map(x=>x.variant))].map(v=>[v,observations.cases.filter(x=>x.variant===v).length])),
  directParallelCases:parallel},
 input:{sha256:state.input?.sha256,bytes:state.input?.bytes,patchSha256:state.input?.patchSha256,patchBytes:state.input?.patchBytes,
  identicalRoleInputs:sha(fs.readFileSync(path.join(dir,'H06-F02-Critic-input.txt')))===sha(fs.readFileSync(path.join(dir,'H06-F02-Judge-input.txt')))},
 independent:{firstAttempt:{runId:first.runId,status:first.status,error:first.error,turns:first.turns.length,
  workerThreadPresent:fs.existsSync(path.join(firstDir,'worker-thread.json')),transcriptPresent:fs.existsSync(path.join(firstDir,'transcript.jsonl'))},
  workerInterruptedAttempt:{runId:state.failedWorkerRunId,status:(await api('/api/plain-worker-loop?runId='+state.failedWorkerRunId)).run.status,
   turns:(await api('/api/plain-worker-loop?runId='+state.failedWorkerRunId)).run.turns?.length??0,
   workerThreadPresent:fs.existsSync(path.join(root,'plain-worker-'+state.failedWorkerRunId,'worker-thread.json')),
   transcriptPresent:fs.existsSync(path.join(root,'plain-worker-'+state.failedWorkerRunId,'transcript.jsonl'))},
  activeRun:{runId:current.runId,status:current.status,evidenceStatus:current.evidenceStatus,error:current.error??null,
   roleTurnCount:current.turns?.length??0,workerThreadPresent:fs.existsSync(path.join(currentDir,'worker-thread.json')),
   transcriptPresent:fs.existsSync(path.join(currentDir,'transcript.jsonl')),
   receipts:(current.turns??[]).map(t=>({role:t.role,turnId:t.turnId,receipt:t.receipt,
    responseSha256:typeof t.received==='string'?sha(t.received):null})),savedResponses:independentSaved}},
 cross:{runId:cross.runId,requestId:cross.requestId,status:cross.status,critic:{state:cross.roles.CRITIC.state,turnId:cross.roles.CRITIC.turnId,
  recovery:cross.roles.CRITIC.recovery,responseStored:Boolean(cross.roles.CRITIC.response),ack:cross.roles.CRITIC.state==='ACK_CONFIRMED'},
  judge:{state:cross.roles.JUDGE.state,turnId:cross.roles.JUDGE.turnId??null,responseStored:Boolean(cross.roles.JUDGE.response),ack:cross.roles.JUDGE.state==='ACK_CONFIRMED'},
  events:crossEvents,requestInput:{path:'H06-F02-cross-request.json',sha256:sha(fs.readFileSync(path.join(dir,'H06-F02-cross-request.json'))),bytes:fs.statSync(path.join(dir,'H06-F02-cross-request.json')).size}},
 inputCaveat:{path:'H06-F02-Critic-input.txt',sha256:state.input.sha256,bytes:state.input.bytes,
  issue:'The input states “No provider shim was used”; H06-F02-replay.mjs actually spawns a synthetic Node JSONL shim for the temporary service and adapter probes. The statement is false and independent answers must be treated as provenance-limited. See H06-F02-input-correction.md.'},
 limitations:['Cross Critic reached WEB_TURN_AMBIGUOUS with no UI_SEND_ATTEMPT_CONFIRMED, RESPONSE_SAVED or ACK; official same-turn inspect-only resume left SAME_TURN_RESPONSE_INVALID.',
  'Cross Judge remains NOT_STARTED; no cross Run completion.',
  'The independent ChatGPT Web answers were saved and ACKed, but their common input contains the synthetic-shim provenance error.',
  'No H06 final four-answer structural adjudication is valid; H07-F02 remains unstarted.']};
assert.equal(independentSaved.length,2);assert.ok(independentSaved.every(x=>x.ack&&x.sha256));
assert.equal(cross.status,'RECOVERY_REQUIRED');assert.equal(cross.roles.CRITIC.state,'SUBMITTING');assert.equal(cross.roles.JUDGE.state,'NOT_STARTED');
assert.equal(before.protectedMatched,4);assert.equal(after.protectedMatched,4);
fs.writeFileSync(path.join(dir,'H06-F02-proof.json'),JSON.stringify(proof,null,2)+'\n');
console.log(JSON.stringify({status:proof.status,firstRun:proof.independent.firstAttempt,currentRun:proof.independent.activeRun,cross:proof.cross.status,protected:before.protectedMatched}));
