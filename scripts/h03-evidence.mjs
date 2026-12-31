import {criticScopeCheck} from '../src/review-prompt.js';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {currentAttempt} from '../src/orchestration/query-attempts.js';
import {verifiedSavedAttachment} from '../src/plain-run-history.js';
import {queryWireText} from '../src/orchestration/query-response-receipt.js';

export const base='1171dec10f3e9a9265f42f59d7eb1923b95b416b';
export const hash=b=>createHash('sha256').update(b).digest('hex');
export function check(ok,code){ if(!ok) throw new Error(code); }
export function token(x){
  check(typeof x==='string' && /^[a-zA-Z0-9_-]{1,120}$/.test(x),'BAD_ID');
  return x;
}
export const roles=['CRITIC','JUDGE'];
export function patchOf(bytes){
  const text=bytes.toString('utf8').replaceAll('\r\n','\n');
  check(!text.includes('\0') && text.includes('\n'),'UNSUPPORTED_INPUT');
  const id=createHash('sha1').update('blob '+Buffer.byteLength(text)+'\0'+text).digest('hex');
  const lines=text.replace(/\n$/,'').split('\n');
  return Buffer.from(['diff --git a/review-input.txt b/review-input.txt','new file mode 100644',
    'index '+'0'.repeat(40)+'..'+id,'--- /dev/null','+++ b/review-input.txt',
    '@@ -0,0 +1,'+(lines.length===1?'':lines.length)+' @@',...lines.map(l=>'+'+l),
    ...(text.endsWith('\n')?[]:['\\ No newline at end of file']),''].join('\n'));
}

// Runs created before the scope check retain the original template.
export function expectedText(r,role){
  const common='근거:\n'+r.evidence+'\n\n쟁점:\n'+r.question;
  return queryWireText(common+(role==='CRITIC'
    ? '\n\n내 판단이 틀릴 수 있는 반례는 무엇이며, 이를 가를 최소 검증은 무엇인가? 관련 파일·함수·호출부와 관측값을 구체적으로 제시하라.'+(r.criticScopeCheck?'\n\n'+criticScopeCheck:'')
    : '\n\nCritic 반론:\n'+r.roles.CRITIC.response+'\n\n지금 실행할 다음 행동 하나와 성공·실패 판정 기준을 정하라. 코드·관측 근거에 묶어 답하라.'));
}
function once(events,fn,reason){
  const matches=events.filter(fn);
  check(matches.length===1,reason);
  return matches[0];
}
function runDirectory(root,id,cross){
  const name=(cross?'plain-query-':'plain-worker-')+token(id);
  const dirs=[root,path.join(root,'history')].map(x=>path.join(x,name)).filter(x=>fs.existsSync(x));
  check(dirs.length===1,'MISSING_OR_CONFLICTING_RUN');
  const dir=dirs[0];
  check(fs.lstatSync(dir).isDirectory() && fs.lstatSync(path.dirname(dir)).isDirectory(),'BAD_DIRECTORY');
  return dir;
}

// A FAILED worker may already have submitted either independent review.
export function checkReviewHistory(root,id,snapshot){
  const dir=runDirectory(root,id,false);
  const file=path.join(dir,'transcript.jsonl');
  const unknown='REVIEW_HISTORY_UNCONFIRMED';
  check(fs.existsSync(file) && fs.lstatSync(file).isFile() &&
    !fs.existsSync(path.join(dir,'turn-boundaries.jsonl')),unknown);
  const bytes=fs.readFileSync(file);
  check(bytes.length && bytes.at(-1)===10 && (!snapshot || bytes.subarray(0,snapshot.length).equals(snapshot)),unknown);
  let rows;
  try { rows=bytes.toString().trimEnd().split(/\r?\n/).map(line=>JSON.parse(line)); }
  catch { throw Error(unknown); }
  for(const row of rows){
    check(row?.runId===id,unknown);
    if(row.role==='WORKER') continue;
    check(roles.includes(row.role),unknown);
    const d=row.diagnostics;
    check(row.receipt==='TURN_FAILED' && d?.dispatchStatus==='NOT_DISPATCHED' &&
      d.sendAttempted===false && d.browserDispatchStarted===false,'PRIOR_'+row.role+'_DISPATCH_POSSIBLE');
  }
}

function load(root,id,cross,put,from){
  const dir=runDirectory(root,id,cross);
  const get=name=>{
    const f=path.join(dir,name);
    check(fs.lstatSync(f).isFile(),'BAD_FILE');
    const bytes=fs.readFileSync(f);
    put(id+'/'+name,bytes);
    return bytes.toString('utf8');
  };
  const r=JSON.parse(get('run.json'));
  const events=get('transcript.jsonl').trim().split(/\r?\n/).map(x=>JSON.parse(x));
  check(r.runId===id && r.provider==='CHATGPT_WEB' && r.status==='COMPLETED' &&
    events.every(e=>e.runId===id),'RUN_MISMATCH');
  const started=Date.parse(r.startedAt);
  check(started>=from && started<=Date.now(),'RUN_OUTSIDE_WINDOW');
  return {r,events};
}

function attempt(r,role,events){
  const t=r.roles[role];
  const relevant=events.filter(e=>e.turnId===t.turnId);
  const uncertain=relevant.filter(e=>e.event==='TURN_OUTCOME_UNCERTAIN');
  // Only an explicitly recovered outcome may bridge this boundary.
  if(uncertain.length){
    const u=once(uncertain,()=>true,'MULTIPLE_UNCERTAIN');
    const recovered=once(relevant,e=>e.event==='RESPONSE_RECOVERED','NO_RECOVERY');
    const pos=e=>relevant.indexOf(e);
    check(pos(u)<pos(recovered) && relevant.slice(0,pos(u)).some(e=>e.event==='UI_SEND_ATTEMPT_CONFIRMED')
      && !relevant.slice(pos(u)+1).some(e=>e.event==='TURN_CALL_STARTED')
      && relevant.findIndex(e=>e.event==='PERSISTED')>pos(recovered)
      && recovered.browserReceipt?.deliveryId===t.turnId
      && recovered.browserReceipt?.manifestSha256===t.browserReceipt?.manifestSha256,'BAD_RECOVERY');
  }
  const current=currentAttempt(r,role,events.filter(e=>!uncertain.includes(e)),'receipt');
  check(current.length,'ATTEMPT_INVALID');
  return current;
}

export function collect(root,p,bytes,plan=null,put=()=>{},workerOnly=false){
  const crossOnly=!!plan?.parent;
  check(/^H03-F\d{2}$/.test(p.flow) && p.baseCommit===base && p.provider==='CHATGPT_WEB'
    && p.status==='COMPLETED','BAD_PROOF');
  if(plan) check(p.flow===plan.flow && hash(bytes)===plan.input && p.requestId===plan.requestId,'ISSUE_MISMATCH');
  const input=bytes.toString('utf8');
  check(Buffer.from(input).equals(bytes) && input.includes(p.flow),'INPUT_FLOW');
  const turns=[], answers={};
  const from=plan?Date.parse(plan.at):0;
  let earliest=from;
  if(!crossOnly){
    if(plan) check(p.input.sha256===plan.input,'ISSUE_MISMATCH');
    const patch=patchOf(bytes), digest=hash(patch);
    check(p.input.sha256===hash(bytes) && p.input.bytes===bytes.length &&
      p.input.patchSha256===digest && p.input.patchBytes===patch.length,'PATCH_MISMATCH');
    put('review.diff',patch);
    const {r,events}=load(root,p.workerRunId,false,put,from);
    earliest=Date.parse(r.startedAt);
    check(r.evidenceStatus==='VERIFIED','WORKER_UNVERIFIED');
    for(const role of roles){
      const q=p.independent[role], turnId=token(q.turnId);
      const rows=events.filter(e=>e.role===role);
      const find=label=>once(rows,e=>e.receipt===label,'WORKER_'+label);
      const d=find('DISPATCH_PENDING'), s=find('RESPONSE_SAVED'), a=find('ACK_CONFIRMED');
      check(!!s.sessionId && !!s.userMessageId && !!s.conversationId &&
        [d,s,a].every(e=>e.turnId===turnId && e.sessionId===s.sessionId) &&
        events.indexOf(d)<events.indexOf(s) && events.indexOf(s)<events.indexOf(a),'WORKER_ORDER');
      check(d.sent===s.sent && !!s.sent && !!s.received && hash(s.received)===q.responseSha256,'WORKER_BODY');
      check(q.attachmentSha256===digest && d.attachment?.sha256===digest &&
        d.attachment.utf8Bytes===patch.length && verifiedSavedAttachment(s,d),'ATTACHMENT');
      answers[role]=s.received;
      turns.push({kind:'independent',role,turnId,id:r.runId,startedAt:r.startedAt,requestId:r.requestId??null,
        sent:hash(s.sent),attachment:digest,receivedAttachment:s.receivedAttachment.sha256,
        received:hash(s.received),savedLine:events.indexOf(s)+1,ackLine:events.indexOf(a)+1});
    }
  } else check(!p.workerRunId && !p.independent,'REENTRY_CROSS_ONLY');
  if(workerOnly){
    check(!crossOnly,'NO_CHILD_WORKER');
    return answers;
  }
  const {r,events}=load(root,p.crossRunId,true,put,earliest);
  const evidence=crossOnly?input:input+'\nIndependent Critic:\n'+answers.CRITIC+'\nIndependent Judge:\n'+answers.JUDGE;
  check(r.requestId===token(p.requestId) && r.question.startsWith(p.flow+' ') && r.evidence===evidence
    && r.inputSha256===hash(JSON.stringify([r.question,r.evidence])),'CROSS_INPUT');
  if(plan) check(hash(r.question)===plan.question,'QUESTION_MISMATCH');
  let previous=-1;
  for(const role of roles){
    const t=r.roles[role], q=p.cross[role], turnId=token(q.turnId);
    check(t.runId===r.runId && t.turnId===turnId && t.state==='ACK_CONFIRMED' &&
      t.text===expectedText(r,role) && !!t.response && hash(t.response)===q.sha256,'TURN_MISMATCH');
    const rows=attempt(r,role,events);
    const call=once(rows,e=>e.event==='TURN_CALL_STARTED','CALL');
    const s=once(rows,e=>e.event==='PERSISTED','PERSISTED');
    const a=once(rows,e=>['ACK_CONFIRMED','ACK_CONFIRMED_RECOVERED'].includes(e.event),'ACK');
    const saved=events.indexOf(s),ack=events.indexOf(a);
    check(previous<events.indexOf(call) && events.indexOf(call)<saved && saved<ack,'CROSS_ORDER');
    check(s.browserReceipt?.status==='PERSISTED' && s.browserReceipt.deliveryId===turnId &&
      t.browserReceipt?.status==='PERSISTED' && t.browserReceipt.deliveryId===turnId &&
      !!s.browserReceipt.manifestSha256 && s.browserReceipt.manifestSha256===t.browserReceipt.manifestSha256,'BROWSER_RECEIPT');
    check((s.received!==undefined || s.responseSha256!==undefined) &&
      (s.received===undefined || s.received===t.response) &&
      (s.responseSha256===undefined || (s.responseSha256===q.sha256 && s.responseUtf8Bytes===Buffer.byteLength(t.response))),'SAVED_BODY');
    previous=ack;
    turns.push({kind:crossOnly?'reentry':'cross',role,turnId,id:r.runId,requestId:r.requestId,
      startedAt:r.startedAt,sent:hash(t.text),received:hash(t.response),savedLine:saved+1,ackLine:ack+1,ack:a.event});
  }
  check(events.indexOf(once(events,e=>e.event==='RUN_COMPLETED','COMPLETION'))>previous,'EARLY_COMPLETION');
  check(new Set(turns.map(t=>t.turnId)).size===turns.length,'DUPLICATE_TURN');
  return turns;
}
