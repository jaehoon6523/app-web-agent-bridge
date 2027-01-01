import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {setupAudit} from './helpers/audit-fixtures.js';
import {GitChangeWorkspace} from '../src/repository/git-change-workspace.js';
import {DashboardController} from '../src/orchestration/dashboard-controller.js';
import {sha256CanonicalJson} from '../src/domain/canonical-json.js';

test('F04 binds read-only diagnostics to an applied run and an uncertain receipt',async t=>{
  const f=setupAudit(t,{reviewVerdicts:['SATISFIED']});
  const run=await f.run(),command={type:'code.apply',requestId:'f04-receipt',payload:f.applyPayload(run)};
  const store=f.service.store,finish=store.finishCommand;
  store.finishCommand=()=>{throw Error('injected receipt failure');};
  try{await assert.rejects(f.dashboard.executeDurable(command),/injected receipt failure/u);}
  finally{store.finishCommand=finish;}
  await f.reopen();
  const applied=f.service.get(run.runId);
  assert.equal(applied.stage,'APPLIED');assert.equal(f.service.store.receipt(command.requestId).status,'INTENT');
  const targetFile=path.join(f.target,'file.txt'),external=path.join(f.target,'external.txt'),indexPath=path.join(f.target,'.git','index');
  const snapshot=()=>[fs.readFileSync(targetFile,'utf8'),f.git('rev-parse','HEAD').toString(),
    fs.readFileSync(indexPath),JSON.stringify(f.service.get(run.runId)),JSON.stringify(f.service.store.receipt(command.requestId)),
    fs.existsSync(external)?fs.readFileSync(external):null];
  const apply=GitChangeWorkspace.prototype.apply;let calls=0;
  GitChangeWorkspace.prototype.apply=function(...args){calls++;return apply.apply(this,args);};
  const retry=async()=>{try{await f.dashboard.executeDurable(command);assert.fail('expected rejection');}
    catch(e){assert.equal(e.code,'RECOVERY_REQUIRED');return e.message;}};
  try{
    const expectReadOnly=async state=>{
      const before=snapshot();
      assert.match(await retry(),new RegExp(`Run APPLIED; receipt INTENT; target ${state}`,'u'));
      assert.deepEqual(snapshot(),before);
      assert.equal(calls,0);
    };
    await expectReadOnly('APPLIED');
    const staleTime=new Date(Date.now()-60_000);
    fs.utimesSync(targetFile,staleTime,staleTime);
    await expectReadOnly('APPLIED');
    const beforeRace=snapshot(),inspectTarget=GitChangeWorkspace.inspectTarget;
    GitChangeWorkspace.inspectTarget=(...args)=>{
      const observation=inspectTarget(...args);
      fs.writeFileSync(external,'external writer\n');
      return observation;
    };
    try{assert.match(await retry(),/Run APPLIED; receipt INTENT; target AMBIGUOUS/u);}
    finally{GitChangeWorkspace.inspectTarget=inspectTarget;}
    assert.deepEqual(snapshot(),[...beforeRace.slice(0,-1),Buffer.from('external writer\n')]);
    assert.equal(calls,0);
    await expectReadOnly('AMBIGUOUS');
    f.git('add','external.txt');
    await expectReadOnly('AMBIGUOUS');
    f.git('reset','--quiet','HEAD','--','external.txt');
    fs.unlinkSync(external);
    f.git('restore','--source=HEAD','--staged','--worktree','--','file.txt');
    await expectReadOnly('NOT_APPLIED');
    f.git('commit','--allow-empty','-m','advance fixture head');
    await expectReadOnly('AMBIGUOUS');
    const before=snapshot();
    const receipt=f.service.store.receipt.bind(f.service.store),get=f.service.get.bind(f.service),reconcile=f.service.reconcile.bind(f.service);
    const generic='Previous command outcome is uncertain; inspect the run before acting. No automatic resubmission.';
    try{
      f.service.store.receipt=id=>({...receipt(id),run_id:'wrong'});assert.equal(await retry(),generic);
      f.service.store.receipt=receipt;
      for(const fields of [
        ['runId'],['stage'],['baseCommit'],['candidate','runId'],['candidate','candidateId'],['candidate','patchHash'],
        ['candidate','baseCommit'],['reviews',0,'reviewId'],['capture','artifact','sha256'],['capture','baseCommit'],
        ['application','status'],['application','candidateId'],['application','reviewId'],['application','baseCommit']
      ]){
        for(const missing of [false,true]){
          f.service.get=id=>{
            const r=structuredClone(get(id)),owner=fields.slice(0,-1).reduce((value,key)=>value[key],r),key=fields.at(-1);
            if(missing)delete owner[key];else owner[key]='wrong';
            return r;
          };
          assert.equal(await retry(),generic,fields.join('.')+(missing?' missing':' mismatch'));
        }
      }
      f.service.get=get;
      const target={source:'target',head:'a'.repeat(40),clean:true},application={source:'application',state:'APPLIED'};
      const observation=(observations,observedRunId=run.runId)=>({runId:observedRunId,readOnly:true,observations});
      for(const bad of [
        ()=>{throw Error('secret path');},
        ()=>({runId:run.runId,readOnly:true,observations:[{source:'target',state:'UNAVAILABLE'},{source:'application',state:'APPLIED'}]}),
        ()=>({runId:run.runId,readOnly:true,observations:[{source:'target',head:'a'.repeat(40),clean:true},{source:'application',state:'UNAVAILABLE'}]}),
        ()=>({runId:run.runId,readOnly:true,observations:[{source:'target',head:'a'.repeat(40),clean:true},{source:'application',state:'APPLIED'},{source:'application',state:'APPLIED'}]}),
        ()=>observation([target,application],'wrong'),
        ()=>observation([target,target,application]),
        ()=>observation([{...target,head:'wrong'},application]),
        ()=>observation([{...target,clean:'wrong'},application])
      ]){f.service.reconcile=bad;assert.equal(await retry(),generic);}
      f.service.reconcile=()=>({runId:run.runId,readOnly:true,observations:[
        {source:'target',head:'a'.repeat(40),clean:true,status:'private path'},
        {source:'application',state:'NOT_APPLIED',reason:'private failure'}]});
      assert.match(await retry(),/Run APPLIED; receipt INTENT; target NOT_APPLIED/u);
      f.service.reconcile=()=>({runId:run.runId,readOnly:false,observations:[
        {source:'target',head:'a'.repeat(40),clean:true},{source:'application',state:'APPLIED'}]});
      assert.equal(await retry(),generic);
    }finally{f.service.store.receipt=receipt;f.service.get=get;f.service.reconcile=reconcile;}
    assert.deepEqual(snapshot(),before);assert.equal(calls,0);
  }finally{GitChangeWorkspace.prototype.apply=apply;}
});

test('F04 preserves conflict, in-flight and completed receipt handling',async()=>{
  const command={type:'code.apply',requestId:'bound',payload:{runId:'run'}},hash=sha256CanonicalJson(command);
  let receipt=null,finish=0,executions=0,observations=0,release;
  const store={receipt:()=>receipt,beginCommand:()=>{receipt={request_hash:hash,status:'INTENT',run_id:'run'};},
    finishCommand:(_,result)=>{finish++;receipt={...receipt,status:'COMPLETED',result_json:JSON.stringify(result)};}};
  const controller=new DashboardController({getRuntime:async()=>({codeChanges:{store,reconcile:()=>{observations++;}}})});
  controller.execute=()=>{executions++;return new Promise(resolve=>{release=resolve;});};
  const first=controller.executeDurable(command);
  await new Promise(resolve=>setImmediate(resolve));
  const second=controller.executeDurable(command);
  await assert.rejects(controller.executeDurable({...command,payload:{runId:'other'}}),{code:'RUN_VERSION_CONFLICT'});
  release({runId:'run'});
  assert.deepEqual(await first,await second);
  assert.deepEqual(await controller.executeDurable(command),await first);
  assert.equal(executions,1);assert.equal(finish,1);assert.equal(observations,0);
});
