import {pathToFileURL} from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {deflateRawSync,inflateRawSync} from 'node:zlib';
import {randomUUID} from 'node:crypto';
import {check,checkReviewHistory,collect,hash,token} from './h03-evidence.mjs';

const read=f=>fs.readFileSync(f);
const parse=b=>JSON.parse(b.toString().replace(/^\uFEFF/,''));
const norm=x=>{
  check(typeof x==='string' && x.trim().length>0,'REQUIRED_TEXT');
  return x.normalize('NFKC').trim().toLowerCase().replace(/\s+/gu,' ');
};
// Drop only this child's blocker. An ancestor recovers when none are left.
function unblock(nodes,node){
  for(let p=node.parent;p;p=nodes.get(p).parent){
    const ancestor=nodes.get(p);
    check(ancestor.state==='BLOCKED_BY_STOP' && ancestor.blockers?.includes(node.id),'OTHER_STOP');
    ancestor.blockers=ancestor.blockers.filter(x=>x!==node.id);
    if(!ancestor.blockers.length){ancestor.state='REVIEWED';delete ancestor.result;}
  }
}
function retire(nodes,node,state,result){
  node.state=state;
  node.result=result;
  for(let p=node.parent;p;p=nodes.get(p).parent){
    const ancestor=nodes.get(p);
    (ancestor.blockers??=[]).push(node.id);
    ancestor.state='BLOCKED_BY_STOP';
    ancestor.result='UNRESOLVED';
  }
}
function checkExclusive(nodes,id){
  check(![...nodes.values()].some(n=>n.id!==id && n.state==='CRITIC_NEXT' && n.started),'OTHER_BRANCH_ACTIVE');
}
function transition(nodes,e) {
  const node=nodes.get(e.id);
  if(e.op==='open'){
    check(!node,'DUPLICATE_NODE');
    const parent=e.parent?nodes.get(e.parent):null;
    const depth=parent?parent.depth+1:1;
    if(e.parent) check(parent?.state==='REVIEWED' && parent.flow===e.flow,'BAD_PARENT');
    const same=[...nodes.values()].filter(n=>n.flow===e.flow);
    check(parent || same.length===0,'SECOND_ROOT');
    const duplicate=same.find(n=>n.issue===e.issue || n.key===e.key || n.problem===e.problem)
      ?? [...nodes.values()].find(n=>e.globalCheck && n.key===e.key);
    const reason=duplicate?'REPEAT':depth>5?'DEPTH_LIMIT':null;
    nodes.set(e.id,{...e,depth,state:reason?'ASK_USER':'CRITIC_NEXT',reason,
      repeats:duplicate?.id??null,mode:e.parent?'CRITIC_THEN_JUDGE':'INDEPENDENT_THEN_CROSS'});
    return;
  }
  check(node,'UNKNOWN_NODE');
  if(e.op==='intent'){
    check(node.state==='CRITIC_NEXT' && !node.pending && !node[e.step],'DUPLICATE_INTENT');
    checkExclusive(nodes,node.id);
    check(!node.parent || nodes.get(node.parent).state==='REVIEWED','BLOCKED_PARENT');
    node.started=true;
    node.pending=e.step;
    node.hold=null;
  } else if(e.op==='hold'){
    check(node.state==='CRITIC_NEXT' && node.started && !node.pending &&
      (node.query??node.worker)?.runId===e.runId,'NO_ACTIVE_STEP');
    node.hold=e.code?{code:e.code,runId:e.runId,at:e.at}:null;
  } else if(e.op==='rejected'){
    check(node.pending===e.step,'NO_INTENT');
    node.pending=null;
    node.state=e.uncertainTab?'TAB_HELD':'REJECTED';
    node.failure={step:e.step,code:e.code,status:e.status,at:e.at};
  } else if(e.op==='failed'){
    check(node.state==='CRITIC_NEXT' && node[e.step]?.runId===e.runId,'UNKNOWN_RUN');
    node.state='FAILED';
    node.failure={step:e.step,runId:e.runId,at:e.at};
  } else if(e.op==='retry'){
    check(node.state==='REJECTED' && !node.pending,'NOT_RETRYABLE');
    node.state='CRITIC_NEXT';
    node.started=!!(node.worker || node.query);
    node.retryEvidence=e.userEvidence;
  } else if(e.op==='accepted'){
    check(node.pending===e.step && !node[e.step],'NO_INTENT');
    node[e.step]=e.result;
    node.pending=null;
  } else if(e.op==='snapshot'){
    check(node.state==='CRITIC_NEXT' && node[e.step]?.runId===e.runId,'UNKNOWN_RUN');
    node.latest??={};
    node.latest[e.step]={at:e.at,run:e.run,transcript:e.transcript};
  } else if(e.op==='record'){
    check(!node.pending && (!node.started || (node.query?.runId===e.turns.at(-1).id &&
      (node.parent || node.worker?.runId===e.turns[0].id))),'EXECUTION_MISMATCH');
    check(node.state==='CRITIC_NEXT','NOT_SCHEDULABLE');
    const prior=[...nodes.values()].flatMap(n=>n.turns??[]);
    check(!prior.some(t=>e.turns.some(u=>t.id===u.id || t.turnId===u.turnId)),'REUSED_RUN_OR_TURN');
    node.state=e.postcheck?'POSTCHECK_REQUIRED':'REVIEWED';
    if(e.postcheck) node.postcheck=e.postcheck;
    node.turns=e.turns;
    node.proof=e.proof;
  } else if(e.op==='postcheck'){
    check(node.state==='POSTCHECK_REQUIRED','NO_POSTCHECK');
    node.state='REVIEWED';
    node.postcheck='VERIFIED';
  } else if(e.op==='reopen'){
    check(node.state==='ABANDONED' && !node.pending && !node.worker && !node.query &&
      !node.turns && e.confirmRequestId===node.requestId && e.tabsChecked===true,
      'NOT_REOPENABLE');
    unblock(nodes,node);
    node.reopens=(node.reopens??0)+1;
    node.reopenEvidence=e.userEvidence;
    node.auto=false;
    node.started=false;
    node.state='CRITIC_NEXT';
    for(const key of ['result','tabCRITIC','tabJUDGE','hold','failure']) delete node[key];
  } else if(e.op==='decision' || e.op==='abandon'){
    const stop=e.op==='decision';
    if(stop) check(node.state==='ASK_USER' && e.action==='STOP','BAD_DECISION');
    // A locked CRITIC_NEXT node can only be released by the runner, which observes the Bridge first.
    else check(['REJECTED','TAB_HELD','FAILED','POSTCHECK_REQUIRED'].includes(node.state),'NOT_ABANDONABLE');
    node.userEvidence=e.userEvidence;
    retire(nodes,node,stop?'STOPPED':'ABANDONED',stop?'USER_STOP':'USER_ABANDON');
  } else if(e.op==='release'){
    // The observed node must not have moved between the Bridge read and this write.
    check(node.state==='CRITIC_NEXT' && (node.pending??null)===e.expect.pending &&
      (node.worker?.runId??null)===e.expect.worker && (node.query?.runId??null)===e.expect.query,'STATE_CHANGED');
    node.userEvidence=e.userEvidence;
    node.release={observed:e.observed,forced:e.forced,at:e.at};
    retire(nodes,node,'ABANDONED','USER_ABANDON');
  } else if(e.op==='reattempt'){
    check(node.state==='ABANDONED' && !node.pending && !node.turns && (node.worker||node.query) &&
      e.confirmRequestId===node.requestId,'NOT_REATTEMPTABLE');
    unblock(nodes,node);
    const keys=['requestId','at','tabCRITIC','tabJUDGE','worker','query','latest','hold','failure','release','userEvidence'];
    (node.attempts??=[]).push(Object.fromEntries(keys.map(k=>[k,node[k]])));
    for(const k of [...keys,'result']) delete node[k];
    Object.assign(node,{requestId:e.requestId,at:e.at,reattemptEvidence:e.reattemptEvidence,
      state:'CRITIC_NEXT',started:false,pending:null,auto:false});
  } else {
    check(e.op==='close' && node.state==='REVIEWED','NOT_REVIEWED');
    check(![...nodes.values()].some(n=>n.parent===node.id && n.state!=='CLOSED'),'CHILD_OPEN');
    check(['RESOLVED','REFUTED','NO_NEW_ISSUE'].includes(e.result),'BAD_RESULT');
    node.state='CLOSED';
    node.result=e.result;
    node.evidence=e.evidence;
  }
}

export function failedWorker(n){
  const id=n?.worker?.runId;
  return !!id && !n.query && (n.release
    ? !n.release.forced && n.release.observed==='FAILED'
    : n.failure?.step==='worker' && n.failure.runId===id);
}

function eventFor(a,nodes,put,get,root){
  const at=new Date().toISOString(), id=token(a.id), e={op:a.op,id,at};
  const node=nodes.get(id);
  if(a.op==='open'){
    const parent=a.parent===undefined?null:token(a.parent);
    const flow=parent?nodes.get(parent)?.flow:a.flow;
    check(/^H03-F\d{2}$/.test(flow) && (!a.flow || flow===a.flow),'BAD_FLOW');
    const issue=token(a.issue).toLowerCase();
    const input=read(a.input);
    const text=input.toString('utf8');
    const scope=norm(a.scope), problem=norm(a.problem);
    check(!/[\r\n]/.test(a.problem+a.scope) && text.startsWith(
      [flow,issue,scope,problem].join('\n')+'\n') && text.split('\n').slice(4).join('').trim(),'ISSUE_HEADER');
    check(typeof a.question==='string' && a.question.startsWith(flow+' ') && a.question.trim()===a.question,'QUESTION');
    return {...e,parent,flow,issue,auto:a.auto===true,globalCheck:true,key:hash(JSON.stringify([scope,problem])),problem:hash(problem),
      reasonHash:put('reason',Buffer.from(norm(a.reason))),input:put('input',input),
      question:put('question',Buffer.from(a.question)),requestId:randomUUID()};
  }
  if(a.op==='record'){
    check(node?.state==='CRITIC_NEXT','NOT_SCHEDULABLE');
    const proof=read(a.proof);
    return {...e,proof:put('proof',proof),turns:collect(root,parse(proof),get(node.input),node,put)};
  }
  if(a.op==='reattempt'){
    const bytes=read(a.userEvidence);
    check(bytes.toString().trim(),'EMPTY_EVIDENCE');
    return {...e,reattemptEvidence:put('userEvidence',bytes),confirmRequestId:a.confirmRequestId,requestId:randomUUID()};
  }
  if(['decision','close','abandon','retry','reopen'].includes(a.op)){
    const key=a.op==='close'?'evidence':'userEvidence';
    const bytes=read(a[key]);
    check(bytes.toString().trim(),'EMPTY_EVIDENCE');
    return {...e,[key]:put(key,bytes),confirmStep:a.confirmStep,confirmRunId:a.confirmRunId,
      confirmRequestId:a.confirmRequestId,tabsChecked:a.tabsChecked,...(a.op==='close'?{result:a.result}:{action:a.action})};
  }
  throw Error('UNKNOWN_OPERATION');
}

// The operator supplies separate private directories. Keep SQLite rollback journals
// on local disks. ATTACH + DELETE journaling commits the two files together.
export const INPUTS=Symbol('inputs');
export const POLL=Symbol('poll');
export function ledger(a,dir,pins,root){
  const external=path.relative(fs.realpathSync(dir),fs.realpathSync(pins));
  check(external==='..' || external.startsWith('..'+path.sep) || path.isAbsolute(external),'PIN_INSIDE_LEDGER');
  const file=path.join(dir,'review.sqlite'), head=path.join(pins,'head.sqlite');
  const init=a.op==='init';
  check([file,head].every(f=>fs.existsSync(f)!==init),'LEDGER_PAIR_REQUIRED');
  const db=new DatabaseSync(file);
  try {
    db.exec('PRAGMA busy_timeout=3000');
    db.prepare('ATTACH DATABASE ? AS pin').run(head);
    db.exec('PRAGMA journal_mode=DELETE; PRAGMA pin.journal_mode=DELETE; PRAGMA synchronous=FULL; PRAGMA pin.synchronous=FULL; BEGIN IMMEDIATE');
    if(init){
      db.exec('CREATE TABLE events(seq INTEGER PRIMARY KEY, data TEXT NOT NULL); CREATE TABLE objects(hash TEXT PRIMARY KEY, data BLOB NOT NULL); CREATE TABLE pin.tip(id INTEGER PRIMARY KEY CHECK(id=1), seq INTEGER, digest TEXT)');
      db.prepare('INSERT INTO pin.tip VALUES(1,0,?)').run(randomUUID());
      db.exec('COMMIT');
      return {initialized:true};
    }
    const tip=db.prepare('SELECT * FROM pin.tip WHERE id=1').get();
    const nodes=new Map(), files={};
    let seq=0,prev=null;
    const object=db.prepare('SELECT data FROM objects WHERE hash=?');
    const verified=new Set();
    const get=h=>{
      let bytes=object.get(h)?.data;
      if(bytes && hash(bytes)!==h && Buffer.from(bytes.subarray(0,4)).equals(Buffer.from('H3Z1'))){
        try{bytes=inflateRawSync(bytes.subarray(4),{maxOutputLength:64*1024*1024});}
        catch{throw Error('OBJECT_MISMATCH');}
      }
      check(bytes && hash(bytes)===h,'OBJECT_MISMATCH');
      return Buffer.from(bytes);
    };
    const rows=db.prepare('SELECT seq,data FROM events ORDER BY seq').all();
    for(const {seq:i,data} of rows){
      const row=JSON.parse(data);
      check(i===++seq && (seq===1 || row.prev===prev),'CHAIN_MISMATCH');
      // Verify snapshot payloads on full status; always verify the event chain.
      if(a.op!==POLL && (a.op==='status' || row.event.op!=='snapshot')) for(const h of Object.values(row.files)){
        if(!verified.has(h)){get(h);verified.add(h);}
      }
      transition(nodes,row.event);
      prev=hash(data);
    }
    check(tip && seq===tip.seq && (!seq || prev===tip.digest),'HEAD_MISMATCH');
    if(a.op===INPUTS){
      const node=nodes.get(a.id);
      check(node?.state==='CRITIC_NEXT','NOT_SCHEDULABLE');
      const input=get(node.input),question=get(node.question).toString();
      db.exec('COMMIT');
      return {input,question};
    }
    if(a.op!==POLL && a.op!=='status'){
      const put=(name,b)=>{
        const h=hash(b);
        let stored=b;
        if(b.length>=32768 && b.length<=64*1024*1024){
          const zipped=deflateRawSync(b,{level:1});
          if(zipped.length+4<b.length) stored=Buffer.concat([Buffer.from('H3Z1'),zipped]);
        }
        db.prepare('INSERT OR IGNORE INTO objects VALUES(?,?)').run(h,stored);
        get(h);
        files[name]=h;
        return h;
      };
      const event=typeof a==='function'?a({nodes,put,get}):eventFor(a,nodes,put,get,root);
      // Gate new writes only. Historical events must remain readable.
      const target=nodes.get(event.id);
      if(event.op==='retry' && target?.state==='REJECTED' && (target.worker || target.query)){
        checkExclusive(nodes,event.id);
      }
      if(event.op==='reattempt'){
        for(const prior of [...(target?.attempts??[]),target]){
          check(failedWorker(prior),'NOT_REATTEMPTABLE');
          const saved=prior.latest?.worker?.transcript;
          checkReviewHistory(root,prior.worker.runId,saved && get(saved));
        }
      }
      transition(nodes,event);
      const data=JSON.stringify({prev:tip.digest,event,files});
      db.prepare('INSERT INTO events VALUES(?,?)').run(++seq,data);
      prev=hash(data);
      db.prepare('UPDATE pin.tip SET seq=?,digest=? WHERE id=1').run(seq,prev);
    }
    db.exec('COMMIT');
    return {seq,head:prev,nodes:[...nodes.values()]};
  } finally {db.close();}
}

if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url){
const [action,root,dir,pins]=process.argv.slice(2);
try {
  const a=parse(read(action));
  if(a.op==='verify'){
    const turns=collect(root,parse(read(a.proof)),read(a.input));
    console.log(JSON.stringify({mode:'HISTORICAL_ONLY',turns}));
  } else console.log(JSON.stringify(ledger(a,dir,pins,root)));
} catch(error) {
  const label=/^[A-Z_]{2,64}$/.test(error.message)?error.message:error.code??'INVALID_INPUT';
  console.error(label);
  process.exitCode=1;
}
}
