import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {ledger,INPUTS,POLL,failedWorker} from './h03-review.mjs';
import {base,check,checkReviewHistory,collect,hash,patchOf,roles,token} from './h03-evidence.mjs';
import {rejectContaminatedPatch} from '../src/orchestration/blind-input.js';

const provider='CHATGPT_WEB';
const endpoint={worker:'/api/plain-worker-loop',query:'/api/plain-sequential-query'};
const parse=b=>JSON.parse(b.toString().replace(/^\uFEFF/,''));
const at=()=>new Date().toISOString();
const privateFile=(file,b)=>{
  if(!fs.existsSync(file)) fs.writeFileSync(file,b,{flag:'wx',mode:0o600});
  check(fs.lstatSync(file).isFile() && fs.readFileSync(file).equals(b),'STAGING_CONFLICT');
};
function folder(root,step,id){
  const sub='plain-'+step+'-'+token(id);
  const dirs=[root,path.join(root,'history')].map(p=>path.join(p,sub)).filter(p=>fs.existsSync(p));
  check(dirs.length<=1,'RUN_CONFLICT');
  if(dirs.length) check(fs.lstatSync(dirs[0]).isDirectory() &&
    fs.lstatSync(path.dirname(dirs[0])).isDirectory(),'UNSAFE_DIRECTORY');
  return dirs[0];
}
function current(root,step,id){
  const dir=folder(root,step,id);
  if(!dir) return;
  const file=name=>{
    const f=path.join(dir,name);
    if(!fs.existsSync(f)) return Buffer.alloc(0);
    check(fs.lstatSync(f).isFile(),'UNSAFE_FILE');
    return fs.readFileSync(f);
  };
  return {dir,run:file('run.json'),transcript:file('transcript.jsonl')};
}

// Never parse partial writes here: a raw partial transcript is itself a snapshot.
// The final record is separately verified against the complete Bridge receipts.
function monitor(ctx,id,step,runId){
  let last,watcher,watched,failed;
  function sample(){
    if(failed) return;
    try {
      const s=current(ctx.root,step,runId);
      if(!s) return;
      if(s.dir!==watched){
        watcher?.close();
        try {
          watcher=fs.watch(s.dir,{persistent:false},sample);
          watched=s.dir;
          watcher.on('error',()=>{watched=null;});
        } catch {watched=null;} // The periodic scan also covers lost watch events.
      }
      const run=hash(s.run),transcript=hash(s.transcript);
      if(last===run+transcript) return;
      ctx.tx(({put})=>{
        put(runId+'/run.json',s.run);
        put(runId+'/transcript.jsonl',s.transcript);
        return {op:'snapshot',id,at:at(),step,runId,run,transcript};
      });
      last=run+transcript;
    } catch(e) { failed=e; }
  }
  const timer=setInterval(sample,500);
  sample();
  return {
    flush(){sample();if(failed) throw failed;},
    stop(){clearInterval(timer);watcher?.close();}
  };
}

function proofFor(ctx,node,input,finished){
  const p={flow:node.flow,baseCommit:base,provider,status:'COMPLETED',requestId:node.requestId};
  if(!node.parent){
    const worker=current(ctx.root,'worker',node.worker.runId);
    const rows=worker.transcript.toString().trim().split(/\r?\n/).map(JSON.parse);
    const patch=patchOf(input);
    p.workerRunId=node.worker.runId;
    p.input={bytes:input.length,sha256:hash(input),patchBytes:patch.length,patchSha256:hash(patch)};
    p.independent={};
    for(const role of roles){
      const s=rows.find(e=>e.role===role && e.receipt==='RESPONSE_SAVED');
      check(s?.received,'MISSING_SAVED');
      p.independent[role]={turnId:s.turnId,responseSha256:hash(s.received),attachmentSha256:hash(patch)};
    }
  }
  if(finished){
    p.crossRunId=node.query.runId;
    const r=parse(current(ctx.root,'query',p.crossRunId).run);
    p.cross={};
    for(const role of roles){
      const t=r.roles[role];
      p.cross[role]={turnId:t.turnId,sha256:hash(t.response)};
    }
  }
  return p;
}

export function httpBridge(config,root,release,launcher,owners){
  const origin=new URL(config.baseUrl);
  check(['127.0.0.1','localhost','[::1]'].includes(origin.hostname) &&
    ['http:','https:'].includes(origin.protocol) && !!config.dashboard.token,'LOCAL_BRIDGE_ONLY');
  async function api(route,body){
    const url=new URL(route,origin);
    check(url.origin===origin.origin,'WRONG_ORIGIN');
    const r=await fetch(url,{method:body?'POST':'GET',redirect:'error',
      headers:{authorization:'Bearer '+config.dashboard.token,origin:origin.origin,'content-type':'application/json'},
      body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(60000)});
    if(!r.ok){
      const body=await r.json().catch(()=>null);
      const code=typeof body?.code==='string' && /^[A-Z0-9_]{2,80}$/.test(body.code)?body.code:'UNKNOWN';
      throw Object.assign(Error('HTTP_'+r.status),{httpStatus:r.status,bridgeCode:code});
    }
    return r.json();
  }
  async function preflight(){
    const h=await api('/api/health'), s=h.release;
    check(release.version==='0.2.144' && !!release.buildId && s.serverVersion===release.version &&
      s.extensionVersion===release.version && s.extensionBuildId===release.buildId && s.runtimeReady &&
      h.webConnected && h.preservePendingDeliveries,'BRIDGE_NOT_READY');
    const row=fs.readFileSync(launcher,'utf8').split(/\r?\n/).filter(l=>
      l.includes('[bridge.update]') && l.includes('"status":"VERIFIED"')).at(-1);
    check(row,'NO_VERIFIED_LAUNCH');
    const launch=JSON.parse(row.slice(row.indexOf('{')));
    check(launch.buildId===release.buildId && !!launch.pid && !!launch.extensionBootId &&
      launch.pid===s.serverProcessId && launch.extensionBootId===s.extensionBootId,'LAUNCH_MISMATCH');
    check(owners.length===4 && new Set(owners.map(o=>o.deliveryId)).size===4,'OWNER_BASELINE');
    const first=owners[0];
    const old=parse(current(root,'query',first.runId).run);
    const q=new URLSearchParams({runId:first.runId,sessionId:first.sessionId,currentDeliveryId:first.deliveryId,
      conversationUrl:old.roles.CRITIC.binding.conversationUrl});
    const actual=(await api('/api/delivery-review?'+q)).extension.otherActiveDeliveries;
    check(actual.length===4 && owners.every(o=>actual.some(s=>s.runId===o.runId && s.sessionId===o.sessionId &&
      s.deliveryId===o.deliveryId && s.tabId===o.tabId && hash(s.documentId??'')===o.documentDigest &&
      s.frameId===o.frame)),'OWNERSHIP_MISMATCH');
  }
  return {api,preflight};
}

export async function runBranch({root,dir,pins,id,bridge,workspace,interval=2500,signal,observeOnly=false,follow=false}){
  token(id);
  const tx=a=>ledger(a,dir,pins,root);
  const ctx={tx,root};
  const readNode=()=>tx({op:'status'}).nodes.find(n=>n.id===id);
  let node=readNode(),input,question;
  check(node,'UNKNOWN_NODE');
  if(node.state==='POSTCHECK_REQUIRED'){
    await bridge.preflight();
    tx(()=>({op:'postcheck',id,at:at()}));
    return 'REVIEWED';
  }
  if(node.state!=='CRITIC_NEXT') return node.state;
  check(!node.pending,'UNCERTAIN_INTENT');
  const send=async(step,route,body)=>{
    if(node[step]) return;
    check(!observeOnly,'OBSERVE_ONLY');
    await bridge.preflight();
    for(const previous of node.attempts??[]){
      check(failedWorker(previous),'NOT_REATTEMPTABLE');
      const id=previous.worker.runId;
      const {run}=await bridge.api(endpoint.worker+'?runId='+encodeURIComponent(id));
      check(run?.runId===id && run.status==='FAILED','PREVIOUS_RUN_NOT_FAILED');
    }
    signal?.throwIfAborted();
    tx(({put,get,nodes})=>{
      const n=nodes.get(id);
      check(n.requestId===node.requestId,'STATE_CHANGED');
      for(const previous of n.attempts??[]){
        const saved=previous.latest?.worker?.transcript;
        checkReviewHistory(root,previous.worker.runId,saved && get(saved));
      }
      if(step==='worker') check(hash(fs.readFileSync(bodyPath))===n.input,'INPUT_CHANGED');
      if(step==='query'){
        check(body.requestId===n.requestId && hash(body.question)===n.question,'INPUT_CHANGED');
        if(!n.parent){
          const answers=collect(root,proofFor(ctx,n,input,false),get(n.input),n,put,true);
          check(body.evidence===input.toString()+'\nIndependent Critic:\n'+answers.CRITIC+
            '\nIndependent Judge:\n'+answers.JUDGE,'WORKER_CHANGED');
        } else check(hash(body.evidence)===n.input,'INPUT_CHANGED');
      }
      return {op:'intent',id,step,at:at(),request:put('request',Buffer.from(JSON.stringify(body)))};
    });
    // No automatic retry after an ambiguous transport outcome.
    let reply;
    try {
      reply=await bridge.api(route,body);
    } catch(error){
      const status=error.httpStatus??null,code=error.bridgeCode??'NO_RECEIPT';
      const tab=step.startsWith('tab');
      const denied=(status===409 && (code==='PLAIN_WORKER_BUSY' ||
        (code==='PLAIN_QUERY_BUSY' && step==='query') ||
        (tab && ['DELIVERY_PRESERVATION_REQUIRED','EXTENSION_NOT_AUTHENTICATED'].includes(code)))) ||
        (step==='query' && status===503 && code==='PLAIN_QUERY_PREFLIGHT_FAILED');
      // A tab may have been created. Quarantine it; never automatically prepare again.
      if(tab || denied) tx(()=>({op:'rejected',id,step,at:at(),status,code,uncertainTab:tab&&!denied}));
      throw error;
    }
    let result;
    if(step.startsWith('tab')){
      const t=reply.tab;
      check(reply.verified && Number.isSafeInteger(t?.tabId) && t.tabId>=0 && t.documentId,'TAB_INVALID');
      result={tabId:t.tabId,documentId:t.documentId};
    } else {
      const runId=token(reply.run?.runId);
      check(!reply.duplicate && runId.startsWith(step==='query'?'query_':'plain_'),'RUN_NOT_NEW');
      result={runId};
    }
    tx(()=>({op:'accepted',id,step,at:at(),result}));
    node=readNode();
  };
  const hold=code=>{
    const runId=(node.query??node.worker)?.runId;
    if((node.hold?.code??null)===code) return;
    tx(()=>({op:'hold',id,at:at(),runId,code}));
    node.hold=code?{code,runId}:null;
  };
  const wait=async step=>{
    const runId=node[step].runId;
    const m=monitor(ctx,id,step,runId);
    try{
      let lastStatus;
      for(;;){
        signal?.throwIfAborted();
        if(tx({op:POLL}).nodes.find(n=>n.id===id)?.state!=='CRITIC_NEXT') return false;
        m.flush();
        const {run}=await bridge.api(endpoint[step]+'?runId='+encodeURIComponent(runId));
        check(run?.runId===runId,'READ_RUN_MISMATCH');
        m.flush();
        if(run.status==='COMPLETED'){hold(null);return true;}
        if(run.status==='FAILED'){
          tx(()=>({op:'failed',id,step,runId,at:at()}));
          return false;
        }
        const running=['RUNNING','CREATED','PREPARING'].includes(run.status);
        hold(running?null:['INTERRUPTED','RECOVERY_REQUIRED'].includes(run.status)?run.status:'UNKNOWN_STATUS');
        if(follow && run.status==='RECOVERY_REQUIRED'){
          if(lastStatus!==run.status) console.log(JSON.stringify({id,step,state:'HELD_BACKUP_ONLY'}));
        } else if(!running) return false;
        lastStatus=run.status;
        await delay(interval,null,{signal});
      }
    } finally {try {m.flush();} finally {m.stop();}}
  };
  // Read immutable inputs through the same checked ledger, never from action paths.
  ({input,question}=tx({op:INPUTS,id}));
  rejectContaminatedPatch(input);
  rejectContaminatedPatch(Buffer.from(question));
  const bodyPath=path.join(dir,node.requestId+'.txt');
  let evidence=input.toString();
  if(!node.parent && !node.query){
    const patch=patchOf(input);
    rejectContaminatedPatch(patch);
    if(!node.worker){
      if(observeOnly) return 'AWAITING_WORKER';
      privateFile(bodyPath,input);
      for(const role of roles) await send('tab'+role,endpoint.worker+'/prepare-review-tab',
        {provider,role,freshOnly:true});
      if(node.tabCRITIC.tabId===node.tabJUDGE.tabId){hold('SAME_TAB');throw Error('SAME_TAB');}
      await send('worker',endpoint.worker,{provider,targetRoot:workspace,independentOnly:true,
        reviewerOrder:'CRITIC_INDEPENDENT_FIRST',startTabs:{CRITIC:node.tabCRITIC,JUDGE:node.tabJUDGE},
        objective:'Create only review-input.txt at the isolated workspace root. Copy exact bytes from '+
          bodyPath+'. Do not read other task documents, change other files, commit, apply, or send messages.',
        coverageContract:'Assess actual calls, state, failures, protections and counterexamples. Separate evidence from inference.',
        expectedDiffBytes:patch.length,expectedDiffSha256:hash(patch)});
    }
    if(!await wait('worker')) return ['FAILED','ABANDONED'].includes(readNode().state)?readNode().state:'WORKER_HELD';
    let answers;
    try{answers=collect(root,proofFor(ctx,node,input,false),input,node,undefined,true);}
    catch(error){hold('WORKER_EVIDENCE_INVALID');throw error;}
    evidence+='\nIndependent Critic:\n'+answers.CRITIC+'\nIndependent Judge:\n'+answers.JUDGE;
  }
  if(!node.query){
    if(observeOnly) return 'AWAITING_QUERY';
    if(evidence.length>512000){
      if(node.started) hold('INPUT_TOO_LONG');
      throw Error('INPUT_TOO_LONG');
    }
    await send('query',endpoint.query,{provider,requestId:node.requestId,question,evidence});
  }
  if(!await wait('query')) return ['FAILED','ABANDONED'].includes(readNode().state)?readNode().state:'QUERY_HELD';
  let postcheck;
  try{await bridge.preflight();}
  catch(error){postcheck=/^[A-Z0-9_]+$/.test(error.message)?error.message:'PREFLIGHT_ERROR';}
  try {tx(({nodes,put})=>{
    const n=nodes.get(id),p=proofFor(ctx,n,input,true);
    const turns=collect(root,p,input,n,put);
    return {op:'record',id,at:at(),turns,postcheck,proof:put('proof',Buffer.from(JSON.stringify(p)))};
  });} catch(error){hold('QUERY_EVIDENCE_INVALID');throw error;}
  return postcheck?'POSTCHECK_REQUIRED':'REVIEWED';
}

const ALIVE=['RUNNING','CREATED','PREPARING'];
const STOPPED_RUN=['INTERRUPTED','RECOVERY_REQUIRED','FAILED','COMPLETED'];
// Releases the ledger lock only. It never discards, ACKs or posts anything to the Bridge.
export async function releaseBranch({root,dir,pins,id,bridge,userEvidence,confirmRunId,confirmStep,force,deliveryChecked}){
  const tx=a=>ledger(a,dir,pins,root);
  const n=tx({op:'status'}).nodes.find(n=>n.id===id);
  check(n?.state==='CRITIC_NEXT','NOT_ABANDONABLE');
  const bytes=fs.readFileSync(userEvidence);
  check(bytes.toString().trim(),'EMPTY_EVIDENCE');
  const expect={pending:n.pending??null,worker:n.worker?.runId??null,query:n.query?.runId??null};
  let observed='NOT_QUERIED',forced=false;
  if(n.pending){
    check(confirmStep===n.pending,'CONFIRM_MISMATCH');
    // A lost tab preparation cannot have sent a prompt; worker and query can.
    if(!n.pending.startsWith('tab')){check(deliveryChecked===true,'FORCE_REQUIRED');forced=true;}
  } else {
    const step=n.query?'query':n.worker?'worker':null;
    if(step){
      const runId=n[step].runId;
      check(confirmRunId===runId,'CONFIRM_MISMATCH');
      try{
        const {run}=await bridge.api(endpoint[step]+'?runId='+encodeURIComponent(runId));
        observed=run?.runId===runId?run.status:'UNREACHABLE';
      } catch {observed='UNREACHABLE';}
      check(!ALIVE.includes(observed),'RUN_ALIVE');
      if(!STOPPED_RUN.includes(observed)){check(force===true && deliveryChecked===true,'FORCE_REQUIRED');forced=true;}
    }
  }
  tx(({put})=>({op:'release',id,at:at(),expect,observed,forced,userEvidence:put('userEvidence',bytes)}));
  return 'ABANDONED';
}

// This separate observer can stay alive across RECOVERY_REQUIRED and manual reviews.
// It can never authorize submission, approval or ACK.
export async function backupBranch({root,dir,pins,id,signal,interval=500}){
  const tx=a=>ledger(a,dir,pins,root), monitors=new Map();
  try{
    while(!signal?.aborted){
      const n=tx({op:POLL}).nodes.find(n=>n.id===id);
      check(n,'UNKNOWN_NODE');
      if(n.state!=='CRITIC_NEXT') return n.state;
      for(const step of ['worker','query']){
        if(!n[step]) continue;
        if(!monitors.has(step)) monitors.set(step,monitor({tx,root},id,step,n[step].runId));
        monitors.get(step).flush();
      }
      await delay(interval);
    }
  } finally {for(const m of monitors.values())m.stop();}
}

// Only explicit auto:true opens for this flow are eligible. Do not synthesize
// findings, approve prompts, or adopt legacy nodes from the old ledger.
export async function serve(options,flow){
  check(/^H03-F\d{2}$/.test(flow),'BAD_FLOW');
  const {root,dir,pins,signal}=options;
  const reported=new Set();
  let previousBlock=null;
  while(!signal?.aborted){
    const all=ledger({op:POLL},dir,pins,root).nodes;
    const nodes=all.filter(n=>n.flow===flow && n.auto);
    for(const n of nodes.filter(n=>n.state==='ASK_USER' && !reported.has(n.id))){
      console.log(JSON.stringify({id:n.id,parent:n.parent,depth:n.depth,state:n.state,reason:n.reason}));
      reported.add(n.id);
    }
    const ready=nodes.filter(n=>n.state==='CRITIC_NEXT' && !n.pending &&
      (!n.parent || all.find(p=>p.id===n.parent)?.state==='REVIEWED'));
    const blocked=all.find(n=>n.state==='CRITIC_NEXT' && n.started && !ready.includes(n));
    if(blocked){
      const notice=JSON.stringify({blockedBy:blocked.id,state:blocked.state,pending:blocked.pending??null,
        reason:blocked.hold?.code??null});
      if(previousBlock!==notice) console.log(notice);
      previousBlock=notice;
      await delay(1000,null,{signal});continue;
    }
    previousBlock=null;
    const next=ready.find(n=>n.started)??ready[0];
    if(!next){await delay(1000,null,{signal});continue;}
    let state;
    try{state=await runBranch({...options,id:next.id,follow:true});}
    catch(error){
      const n=ledger({op:POLL},dir,pins,root).nodes.find(n=>n.id===next.id);
      if(!['TAB_HELD','REJECTED'].includes(n?.state)) throw error;
      state=n.state;
    }
    console.log(JSON.stringify({id:next.id,state}));
    if(['WORKER_HELD','QUERY_HELD'].includes(state)) return;
  }
}

if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url){
  try{
    const [mode,id,d,p,launcher,action]=process.argv.slice(2);
    check(['--execute','--observe','--backup','--serve','--release'].includes(mode),'EXPLICIT_MODE_REQUIRED');
    const {loadConfig}=await import('../src/config.js');
    const {conversationRoot}=await import('../src/conversation-store.js');
    const c=loadConfig(),root=conversationRoot(path.dirname(c.persistence.databasePath));
    if(mode==='--backup'){
      console.log(await backupBranch({root,dir:path.resolve(d),pins:path.resolve(p),id}));
    } else if(mode==='--release'){
      const a=parse(fs.readFileSync(action));
      console.log(await releaseBranch({...a,root,dir:path.resolve(d),pins:path.resolve(p),id,
        bridge:httpBridge(c,root)}));
    } else {
    const bridge=httpBridge(c,root,parse(fs.readFileSync('scripts/managed-release.json')),launcher,
      parse(fs.readFileSync('workflow-evidence/hierarchy-1171dec/H03-F02-X4-0128-preflight.json')).protected);
    const options={root,dir:path.resolve(d),pins:path.resolve(p),id,bridge,
      workspace:c.workspace,observeOnly:mode==='--observe'};
    if(mode==='--serve') await serve(options,id);
    else console.log(await runBranch(options));
    }
  } catch(e){console.error(/^[A-Z0-9_]+$/.test(e.message)?e.message:'RUNNER_STOPPED');process.exitCode=1;}
}
