import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {loadConfig} from '../../src/config.js';
import {conversationRoot} from '../../src/conversation-store.js';
import assert from 'node:assert/strict';

const dir=path.dirname(fileURLToPath(import.meta.url)), c=loadConfig();
const read=f=>JSON.parse(fs.readFileSync(path.join(dir,f),'utf8'));
const sha=b=>createHash('sha256').update(b).digest('hex');
const state=read('H05-F02-live-state.json'), review=read('H05-F02-0138-prompt-review.json');
const api=async route=>{
  const r=await fetch(new URL(route,c.baseUrl),{headers:{authorization:`Bearer ${c.dashboard.token}`},signal:AbortSignal.timeout(30000)});
  if(!r.ok)throw Error(`HTTP ${r.status}`);return r.json();
};
const health=await api('/api/health');
const cross=(await api('/api/plain-sequential-query?runId='+state.crossRunId)).run;
const independent=(await api('/api/plain-worker-loop?runId='+state.independentRunId)).run;
const root=conversationRoot(path.dirname(c.persistence.databasePath));
const transcript=path.join(root,'plain-query-'+state.crossRunId,'transcript.jsonl');
const events=fs.readFileSync(transcript,'utf8').split(/\r?\n/).filter(Boolean).map(s=>JSON.parse(s));
const safeEvents=events.map(e=>Object.fromEntries(['event','role','turnId','sendAttempted','browserDispatchStarted','code','status','stage'].filter(k=>e[k]!==undefined).map(k=>[k,e[k]])));
const files=['H05-F02-Critic-input.txt','H05-F02-Judge-input.txt','H05-F02-cross-request.json',
  'H05-F02-snapshot/manifest.json','H05-F02-snapshot/observations.json','H05-F02-replay.mjs','H05-F02-0138-prompt-review.json'];
const hashes=Object.fromEntries(files.map(f=>[f,sha(fs.readFileSync(path.join(dir,f)))]));
assert.equal(hashes['H05-F02-Critic-input.txt'],hashes['H05-F02-Judge-input.txt']);
const responses={};
for(const role of ['CRITIC','JUDGE']){
  const receipt=state.lastPoll.receipts.find(r=>r.role===role&&r.receipt==='RESPONSE_SAVED');
  assert.ok(receipt);assert.ok(state.lastPoll.receipts.some(r=>r.role===role&&r.receipt==='ACK_CONFIRMED'));
  const file=`H05-F02-${role}-${state.independentRunId}-${receipt.turnId}-response.txt`;
  const bytes=fs.readFileSync(path.join(dir,file));assert.equal(sha(bytes),receipt.responseSha256);
  responses[role]={...receipt,bytes:bytes.length,file,ack:true};
}
const proof={at:new Date().toISOString(),status:'CROSS_RECOVERY_REQUIRED',analysisCommit:'1171dec10f3e9a9265f42f59d7eb1923b95b416b',
  release:{version:health.release.serverVersion,buildId:health.release.extensionBuildId,pid:health.release.serverProcessId,
    boot:health.release.extensionBootId,runtimeReady:health.release.runtimeReady,webConnected:health.webConnected,preservePendingDeliveries:health.preservePendingDeliveries},
  protectedOwnership:'4/4 matched by H05-F02-live.mjs inspect',hashes,
  independent:{runId:state.independentRunId,status:independent.status,evidenceStatus:independent.evidenceStatus,responses,
    failedPreWorkerRun:state.failedRunId,failedRunDispatches:0},
  cross:{runId:cross.runId,requestId:cross.requestId,status:cross.status,critic:{turnId:cross.roles.CRITIC.turnId,state:cross.roles.CRITIC.state,
    confirmedSendEvents:safeEvents.filter(e=>e.event==='UI_SEND_ATTEMPT_CONFIRMED').length,
    responseStored:Boolean(cross.roles.CRITIC.response),reviewId:review.reviewId,reviewStatus:review.reviewStatus},
    judge:{state:cross.roles.JUDGE.state},events:safeEvents},
  limitations:['Cross responses and RUN_COMPLETED not obtained','No automatic prompt approval','Provider contract not established']};
fs.writeFileSync(path.join(dir,'H05-F02-proof.json'),JSON.stringify(proof,null,2)+'\n');
console.log(JSON.stringify({independent:proof.independent.status,cross:proof.cross.status,critic:proof.cross.critic,judge:proof.cross.judge}));
