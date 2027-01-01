import assert from 'node:assert/strict';
import test from 'node:test';
import {randomUUID} from 'node:crypto';
import {sha256CanonicalJson} from '../src/domain/canonical-json.js';
import {parseLiveTodoVerdicts, seedLiveTodoPayload, buildTodoEvent, replayTodoEvent, liveTodoReworkIds, summarizeLiveTodoApprovals} from '../src/domain/plain-todo-ledger.js';

const turn='plain_turn_123e4567-e89b-42d3-a456-426614174000';
const todos=[1,2,3].map((n)=>({todoId:`${n}23e4567-e89b-42d3-a456-426614174000`,ownerRole:['WORKER','JUDGE','CRITIC'][n-1],title:`Task ${n}`,acceptanceCriteria:`Criterion ${n}`}));
const marker=`판정시작 CRITIC ${turn}`;
const row=(n,v)=>`판정 ${todos[n].todoId} ${v}`;
const parse=s=>parseLiveTodoVerdicts(s,'CRITIC',turn,todos).map(x=>x.approval);
const insufficient=['INSUFFICIENT','INSUFFICIENT','INSUFFICIENT'];

test('natural language and future plans cannot approve',()=>{
 for(const s of [`${todos[0].todoId} will be complete tomorrow`, `If ${todos[0].todoId} is fixed it will be approved`, 'All done']) assert.deepEqual(parse(s),insufficient);
});
test('explicit verdicts bind the role and turn with line-ending tolerance',()=>{
 const s=['Reason first.',marker,row(2,'통과'),row(0,'반려'),row(1,'근거부족')].join('\r\n\r\n')+'\t';
 assert.deepEqual(parse(s),['NEEDS_WORK','INSUFFICIENT','APPROVED']);
});
test('invalid marker or syntax rejects the entire role',()=>{
 for(const s of [ `${marker}\n${marker}\n${row(0,'통과')}`, ` ${marker}\n${row(0,'통과')}`, `${marker.replace('CRITIC','JUDGE')}\n${row(0,'통과')}`, `${marker.replace(turn,'plain_turn_223e4567-e89b-42d3-a456-426614174000')}\n${row(0,'통과')}`, `${marker}\n${row(0,'통과')}\n${row(1,'통과')} extra`, `${marker}\n${row(0,'통과')}\n판정 99999999-e89b-42d3-a456-426614174000 통과`, `${marker}\n${row(0,'통과').replace('판정 ','판정  ')}`, `${marker}\n> ${row(0,'통과')}` ]) assert.deepEqual(parse(s),insufficient);
});
test('missing and duplicate verdicts affect only their own IDs',()=>{
 assert.deepEqual(parse(`${marker}\n${row(0,'통과')}\n${row(0,'반려')}\n${row(1,'통과')}`),['INSUFFICIENT','APPROVED','INSUFFICIENT']);
});
test('only currently bound explicit rejections grant rework',()=>{
 const ledger={round:1,maxRounds:3,candidate:{diffSha256:'sha256:'+'a'.repeat(64)},todos:todos.map((t,i)=>({...t,status:i===2?'RESOLVED':'OPEN',decision:{round:1,candidateDiffSha256:'sha256:'+'a'.repeat(64),judgeTurnId:turn,criticTurnId:'plain_turn_223e4567-e89b-42d3-a456-426614174000',judgeResponseSha256:'sha256:'+'b'.repeat(64),criticResponseSha256:'sha256:'+'c'.repeat(64),judgeApproval:['NEEDS_WORK','INSUFFICIENT','APPROVED'][i],criticApproval:['INSUFFICIENT','INSUFFICIENT','APPROVED'][i]}}))};
 assert.deepEqual(liveTodoReworkIds(ledger),[todos[0].todoId]);
 assert.throws(()=>liveTodoReworkIds({...ledger,todos:ledger.todos.map((t,i)=>i? t:{...t,decision:{...t.decision,round:0}})}));
});
test('new seeds bind protocol 2 and old seeds replay unchanged',()=>{
 const runId='plain_123e4567-e89b-42d3-a456-426614174000', digest='sha256:'+'a'.repeat(64);
 const tasks=todos.map(({ownerRole,title,acceptanceCriteria})=>({ownerRole,title,acceptanceCriteria}));
 const payload=seedLiveTodoPayload(digest,tasks);assert.equal(payload.verdictProtocol,2);
 const seed=buildTodoEvent(runId,null,'LIVE_SEED',payload);assert.equal(replayTodoEvent(runId,null,seed).verdictProtocol,2);
 for(const value of [null,'2',3]) assert.throws(()=>buildTodoEvent(runId,null,'LIVE_SEED',{...payload,verdictProtocol:value}));
 const {verdictProtocol,...legacy}=payload;
 for(const old of [legacy,(({maxRounds,...rest})=>rest)(legacy)]){
  const event=buildTodoEvent(runId,null,'LIVE_SEED',old);assert.equal(replayTodoEvent(runId,null,event).verdictProtocol,undefined);
 }
});

function decided(judgeValues,criticValues,{maxRounds=3,legacy=false}={}) {
 const runId='plain_'+randomUUID(),digest='sha256:'+'a'.repeat(64);
 let ledger=null;
 const event=(type,payload)=>{const e=buildTodoEvent(runId,ledger,type,payload);ledger=replayTodoEvent(runId,ledger,e);};
 const start=(phase,turnId=null)=>event('ROLE_STARTED',{phase,round:1,promptSha256:digest,turnId,diffSha256:turnId?digest:null,instructionsSha256:null});
 const payload=seedLiveTodoPayload(digest,todos.map(({ownerRole,title,acceptanceCriteria})=>({ownerRole,title,acceptanceCriteria})),maxRounds);
 if(legacy)delete payload.verdictProtocol;
 event('LIVE_SEED',payload);start('WORKER_INITIAL');
 event('ROLE_RETURNED',{phase:'WORKER_INITIAL',evidence:{workerCount:1,workerTurnId:randomUUID(),workerThreadId:randomUUID(),diffSha256:digest,diffUtf8Bytes:10,workerAnswerSha256:digest}});
 const turns={};
 for(const role of ['JUDGE','CRITIC']){
  const turnId='plain_turn_'+randomUUID();turns[role]=turnId;start(role,turnId);
  event('ROLE_RETURNED',{phase:role,evidence:{turnId,sessionId:`web_${runId}_${role}`,conversationId:randomUUID(),userMessageId:randomUUID(),assistantMessageId:randomUUID(),captureId:randomUUID(),responseSha256:digest}});
 }
 const rows=ledger.todos.map((t,i)=>({todoId:t.todoId,judgeApproval:judgeValues[i],criticApproval:criticValues[i],
  outcome:judgeValues[i]==='APPROVED'&&criticValues[i]==='APPROVED'?'RESOLVED':'OPEN',
  reasonCode:judgeValues[i]==='APPROVED'&&criticValues[i]==='APPROVED'?'BOTH_REVIEWERS_APPROVED':
   [judgeValues[i],criticValues[i]].includes('INSUFFICIENT')?'REVIEW_EVIDENCE_INSUFFICIENT':'REVIEW_REQUIRES_WORK'}));
 event('ROUND_DECIDED',{round:1,candidateDiffSha256:digest,
  judge:{turnId:turns.JUDGE,responseSha256:digest,approval:summarizeLiveTodoApprovals(judgeValues)},
  critic:{turnId:turns.CRITIC,responseSha256:digest,approval:summarizeLiveTodoApprovals(criticValues)},todos:rows});
 return {runId,get ledger(){return ledger;},start};
}
test('replay assigns only explicit rejections, including mixed insufficient and rejection',()=>{
 const f=decided(['INSUFFICIENT','INSUFFICIENT','APPROVED'],['NEEDS_WORK','INSUFFICIENT','APPROVED']);
 const ids=f.ledger.todos.map(t=>t.todoId);
 assert.deepEqual(liveTodoReworkIds(f.ledger),[ids[0]]);f.start('WORKER_FOLLOWUP');
 assert.deepEqual(f.ledger.todos.map(t=>[t.status,t.assignedRole]),[['ASSIGNED','WORKER'],['OPEN',null],['RESOLVED',null]]);
});
test('replay rejects follow-up without rejection or at the round limit',()=>{
 const values=['INSUFFICIENT','INSUFFICIENT','INSUFFICIENT'];
 const f=decided(values,values);assert.throws(()=>f.start('WORKER_FOLLOWUP'));
 const p={round:1,status:'BLOCKED',reasonCode:'REVIEW_EVIDENCE_INSUFFICIENT',openTodoIds:f.ledger.todos.map(t=>t.todoId)};
 assert.doesNotThrow(()=>buildTodoEvent(f.runId,f.ledger,'RUN_TERMINATED',p));
 const limited=decided(values,['NEEDS_WORK',...values.slice(1)],{maxRounds:1});
 assert.throws(()=>limited.start('WORKER_FOLLOWUP'));
 assert.throws(()=>buildTodoEvent(limited.runId,limited.ledger,'RUN_TERMINATED',{...p,openTodoIds:limited.ledger.todos.map(t=>t.todoId)}));
});
test('legacy replay keeps its original follow-up assignment',()=>{
 const v=['INSUFFICIENT','INSUFFICIENT','APPROVED'],f=decided(v,v,{legacy:true});
 f.start('WORKER_FOLLOWUP');assert.equal(f.ledger.todos.filter(t=>t.assignedRole==='WORKER').length,2);
});
test('protocol 2 rejects fabricated no-change termination before a follow-up',()=>{
 const v=['INSUFFICIENT','INSUFFICIENT','INSUFFICIENT'],f=decided(v,v);
 const p={round:1,status:'BLOCKED',openTodoIds:f.ledger.todos.map(t=>t.todoId)};
 assert.doesNotThrow(()=>buildTodoEvent(f.runId,f.ledger,'RUN_TERMINATED',{...p,reasonCode:'REVIEW_EVIDENCE_INSUFFICIENT'}));
 for(const reasonCode of ['NO_REWORK_DIFF','NO_DIFF_PROGRESS'])
  assert.throws(()=>buildTodoEvent(f.runId,f.ledger,'RUN_TERMINATED',{...p,reasonCode}));
});
test('protocol 2 accepts only the observed follow-up no-change reason',()=>{
 for(const empty of [true,false]){
  const f=decided(['NEEDS_WORK','INSUFFICIENT','APPROVED'],['INSUFFICIENT','INSUFFICIENT','APPROVED']);
  f.start('WORKER_FOLLOWUP');
  const candidate=f.ledger.candidate;
  const observed=buildTodoEvent(f.runId,f.ledger,'FOLLOWUP_OBSERVED',{phase:'WORKER_FOLLOWUP',evidence:{
   ...candidate,workerCount:2,workerTurnId:randomUUID(),...(empty?{diffUtf8Bytes:0,diffSha256:'sha256:e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'}:{})}});
  const ledger=replayTodoEvent(f.runId,f.ledger,observed),p={round:1,status:'BLOCKED',openTodoIds:ledger.todos.filter(t=>t.status!=='RESOLVED').map(t=>t.todoId)};
  assert.doesNotThrow(()=>buildTodoEvent(f.runId,ledger,'RUN_TERMINATED',{...p,reasonCode:empty?'NO_REWORK_DIFF':'NO_DIFF_PROGRESS'}));
  assert.throws(()=>buildTodoEvent(f.runId,ledger,'RUN_TERMINATED',{...p,reasonCode:empty?'NO_DIFF_PROGRESS':'NO_REWORK_DIFF'}));
 }
});
test('protocol 2 rejects an unchanged follow-up as a new candidate',()=>{
 const f=decided(['NEEDS_WORK','INSUFFICIENT','APPROVED'],['INSUFFICIENT','INSUFFICIENT','APPROVED']);
 f.start('WORKER_FOLLOWUP');
 const payload={phase:'WORKER_FOLLOWUP',evidence:{...f.ledger.candidate,workerCount:2,workerTurnId:randomUUID()}};
 const observed=buildTodoEvent(f.runId,f.ledger,'FOLLOWUP_OBSERVED',payload);
 const {hash,...content}=observed;const forged={...content,type:'ROLE_RETURNED'};forged.hash=sha256CanonicalJson(forged);
 assert.throws(()=>replayTodoEvent(f.runId,f.ledger,forged));
 assert.throws(()=>buildTodoEvent(f.runId,f.ledger,'ROLE_RETURNED',payload));
 const ledger=replayTodoEvent(f.runId,f.ledger,observed);
 assert.equal(ledger.round,1);
 assert.doesNotThrow(()=>buildTodoEvent(f.runId,ledger,'RUN_TERMINATED',{round:1,status:'BLOCKED',reasonCode:'NO_DIFF_PROGRESS',
  openTodoIds:ledger.todos.filter(t=>t.status!=='RESOLVED').map(t=>t.todoId)}));
});
test('protocol 2 rejects deciding the same review Turns twice',()=>{
 const v=['INSUFFICIENT','INSUFFICIENT','INSUFFICIENT'],f=decided(v,v);
 const payload=f.ledger.decisions.at(-1);
 const content={schemaVersion:1,runId:f.runId,revision:f.ledger.revision+1,previousHash:f.ledger.headHash,
  actor:'CONTROLLER_OPERATOR',type:'ROUND_DECIDED',payload,createdAt:new Date().toISOString()};
 const forged={...content,hash:sha256CanonicalJson(content)};
 assert.throws(()=>replayTodoEvent(f.runId,f.ledger,forged));
 assert.throws(()=>buildTodoEvent(f.runId,f.ledger,'ROUND_DECIDED',payload));
 assert.equal(f.ledger.decisions.length,1);
});
