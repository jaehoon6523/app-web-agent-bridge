import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
import {base,hash,patchOf,expectedText,roles} from '../scripts/h03-evidence.mjs';

const cli=fileURLToPath(new URL('../scripts/h03-review.mjs',import.meta.url));
const write=(f,v)=>{fs.writeFileSync(f,typeof v==='string'?v:JSON.stringify(v));return f;};
const now=()=>new Date().toISOString();
function fixture(t){
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'h03-cli-'));
  t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
  const [root,dir,pins,history]=['runs','journal','trusted','runs/history'].map(x=>{
    const f=path.join(tmp,x);fs.mkdirSync(f);return f;
  });
  const command=(a,error)=>{
    const x=spawnSync(process.execPath,['--experimental-sqlite',cli,write(path.join(tmp,'action.json'),a),root,dir,pins],
      {encoding:'utf8',timeout:15000});
    assert.equal(x.status,error?1:0,x.stderr);
    if(error){assert.ok(x.stderr.includes(error),x.stderr);return;}
    return JSON.parse(x.stdout);
  };
  command({op:'init'});
  const input=(id,issue=id,flow='H03-F04')=>write(path.join(tmp,id+'.txt'),
    [flow,issue,'src/example.js','problem '+issue,'new finding '+id,''].join('\n'));
  function open(id,parent,issue=id,flow='H03-F04',error){
    const a={op:'open',id,parent,issue,flow,reason:'found during testing',scope:'src/example.js',
      problem:'problem '+issue,input:input(id,issue,flow),question:flow+' check '+issue};
    return command(a,error)?.nodes.at(-1);
  }
  function record(n,opt={},error){
    const {flow,id,issue,requestId}=n;
    const body=fs.readFileSync(input(id,issue,flow),'utf8');
    const p={flow,requestId,status:'COMPLETED',provider:'CHATGPT_WEB',baseCommit:base,cross:{},crossRunId:'query_'+id};
    const common={startedAt:opt.old?'2001-01-01T00:00:00Z':now(),provider:p.provider,status:p.status};
    function save(name,r,rows){
      const folder=path.join(opt.archived?history:root,name+r.runId);
      fs.mkdirSync(folder,{recursive:true});
      write(path.join(folder,'run.json'),r);
      write(path.join(folder,'transcript.jsonl'),rows.map(x=>JSON.stringify({runId:r.runId,...x})).join('\n'));
    }
    let evidence=body;
    if(!n.parent){
      const patch=patchOf(Buffer.from(body)),sha256=hash(patch);
      p.input={bytes:Buffer.byteLength(body),sha256:hash(body),patchBytes:patch.length,patchSha256:sha256};
      if(opt.changedPatch) p.input.patchSha256=hash('swapped');
      p.workerRunId='plain_'+id;p.independent={};
      const rows=[];
      for(const role of roles){
        const turnId=id+'_w_'+role;
        const attachment={sha256,fileName:'review.diff',utf8Bytes:patch.length};
        const x={role,turnId,sessionId:'w'+turnId,sent:'shared',attachment};
        const received='independent '+role;
        rows.push({...x,receipt:'DISPATCH_PENDING'},{...x,received,receipt:'RESPONSE_SAVED',
          diffMatch:true,conversationId:'c',userMessageId:'u',receivedAttachment:{...attachment,
            turnId,conversationId:'c',userMessageId:'u',source:'CHATGPT_MESSAGE_DOWNLOAD',
            status:'BYTES_MATCHED',sha256:opt.wrongAttachment?'bad':sha256}},
          {...x,receipt:'ACK_CONFIRMED'});
        p.independent[role]={turnId,attachmentSha256:sha256,responseSha256:hash(received)};
        evidence+='\nIndependent '+(role==='CRITIC'?'Critic':'Judge')+':\n'+received;
      }
      save('plain-worker-',{...common,runId:p.workerRunId,evidenceStatus:'VERIFIED'},rows);
    }
    const r={...common,requestId,runId:p.crossRunId,question:flow+' check '+issue,
      evidence:opt.other?'unrelated':evidence,roles:{}};
    r.inputSha256=hash(JSON.stringify([r.question,r.evidence]));
    const rows=[];
    for(const role of roles){
      const turnId=id+'_q_'+role,sessionId='web_'+r.runId+'_'+role;
      const response='answer '+turnId, text=expectedText(r,role);
      const browserReceipt={status:'PERSISTED',deliveryId:turnId,manifestSha256:hash(turnId)};
      const state=r.roles[role]={turnId,runId:r.runId,sessionId,state:'ACK_CONFIRMED',response,text,browserReceipt};
      const add=(event,x={})=>rows.push({event,role,turnId,...x});
      if(opt.retry && role==='CRITIC'){
        const binding={documentId:'old',sessionId,tabId:1};
        add('ROLE_DOCUMENT_BOUND',binding);
        add('TURN_CALL_STARTED',{...binding,sent:text});
        state.priorNotDispatched={role,turnId,runId:r.runId,...binding,frameId:0,status:'NOT_DISPATCHED',
          dispatchStatus:'NOT_DISPATCHED',browserDispatchStarted:false,sendAttempted:false,userMessageId:null,
          observedMessageId:null,stage:'COMPOSER_INPUT'};
        add('TURN_NOT_DISPATCHED',state.priorNotDispatched);
        add('TURN_NOT_DISPATCHED_REBIND_STARTED',{previousDocumentId:'old'});
      }
      add('TURN_CALL_STARTED',{sessionId,documentId:'doc',sent:text});
      if(opt.duplicate) add('TURN_CALL_STARTED',{sessionId,documentId:'doc',sent:text});
      add('UI_SEND_ATTEMPT_CONFIRMED');
      if(opt.uncertain) add('TURN_OUTCOME_UNCERTAIN');
      add('PERSISTED',{browserReceipt,received:response});
      if(!opt.noAck) add(opt.recovered?'ACK_CONFIRMED_RECOVERED':'ACK_CONFIRMED');
      p.cross[role]={turnId,sha256:hash(response)};
    }
    rows.push({event:'RUN_COMPLETED'});
    save('plain-query-',r,rows);
    return command({op:'record',id,proof:write(path.join(tmp,'proof.json'),p)},error);
  }
  const close=(id,error)=>command({op:'close',id,evidence:write(path.join(tmp,'result'),'checked'),result:'RESOLVED'},error);
  return {command,open,record,close,dir,pins,tmp};
}

test('CLI: root 4 turns, new finding only C then J, D6 blocked and STOP propagates',t=>{
  const f=fixture(t);
  for(let i=1;i<=5;i++){
    const n=f.open('n'+i,i>1?'n'+(i-1):undefined);
    assert.equal(n.depth,i);
    const {turns}=f.record(n).nodes.at(-1);
    assert.equal(turns.length,i===1?4:2);
    assert.deepEqual(turns.slice(-2).map(x=>x.role),roles);
  }
  f.open('bypass',undefined,'other','H03-F04','SECOND_ROOT');
  const stop=f.open('n6','n5');
  assert.equal(stop.reason,'DEPTH_LIMIT');
  f.command({op:'record',id:'n6'},'NOT_SCHEDULABLE');
  f.close('n5','CHILD_OPEN');
  const {nodes}=f.command({op:'decision',id:'n6',action:'STOP',userEvidence:write(path.join(f.tmp,'decision'),'stop')});
  assert.equal(nodes.at(-1).state,'STOPPED');
  assert.ok(nodes.slice(0,5).every(n=>n.state==='BLOCKED_BY_STOP'));
  f.close('n1','NOT_REVIEWED');
  assert.equal(f.open('other',undefined,'other','H03-F05').state,'CRITIC_NEXT');
});
test('CLI: repeat asks user without dispatch',t=>{
  const f=fixture(t);f.record(f.open('n'));
  assert.equal(f.open('alias','n','n').reason,'REPEAT');
});
test('CLI: recovered ACK, valid retry and archived folders, evidence stored',t=>{
  const f=fixture(t);f.record(f.open('n'),{archived:true,recovered:true,retry:true});
  assert.equal(f.close('n').nodes[0].result,'RESOLVED');
  const db=new DatabaseSync(path.join(f.dir,'review.sqlite'));
  const row=JSON.parse(db.prepare('select data from events where seq=2').get().data);
  assert.equal(Object.keys(row.files).length,6);
  db.close();
});
for(const [key,code] of Object.entries({changedPatch:'PATCH_MISMATCH',wrongAttachment:'ATTACHMENT',other:'CROSS_INPUT',old:'RUN_OUTSIDE_WINDOW',
  noAck:'ACK',duplicate:'ATTEMPT_INVALID',uncertain:'NO_RECOVERY'})){
  test('CLI rejects '+key+' without advancing the head',t=>{
    const f=fixture(t),n=f.open('n');f.record(n,{[key]:true},code);
    assert.equal(f.command({op:'status'}).seq,1);
  });
}
test('CLI: input changed after open',t=>{
  const f=fixture(t),n=f.open('n');
  f.record({...n,issue:'new'}, {}, 'ISSUE_MISMATCH');
  assert.equal(f.command({op:'status'}).seq,1);
});
for(const [key,sql,reason] of [
  ['last edit',"UPDATE events SET data=data||' ' WHERE seq=3",'HEAD_MISMATCH'],
  ['two deleted','DELETE FROM events WHERE seq>=2','HEAD_MISMATCH'],
  ['object altered',"UPDATE objects SET data=x'00'",'OBJECT_MISMATCH']
]){
  test('CLI detects '+key,t=>{
    const f=fixture(t);f.record(f.open('n'));f.close('n');
    const db=new DatabaseSync(path.join(f.dir,'review.sqlite'));db.exec(sql);db.close();
    f.command({op:'status'},reason);
  });
}
test('CLI: abrupt writer exit rolls back and stale v1 files do not lock v2',t=>{
  const f=fixture(t);f.open('n');
  write(path.join(f.dir,'writer.lock'),'old');write(path.join(f.dir,'00000002.json.tmp'),'old');
  const child=spawnSync(process.execPath,['--experimental-sqlite','-e',
    "const d=new (require('node:sqlite').DatabaseSync)(process.argv[1]);d.exec('BEGIN IMMEDIATE; DELETE FROM events');process.exit(73)",
    path.join(f.dir,'review.sqlite')]);
  assert.equal(child.status,73);
  assert.equal(f.command({op:'status'}).seq,1);
});
