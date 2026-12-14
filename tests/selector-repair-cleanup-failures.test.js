import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { applySelectorRepair, generateSelectorRepair, inspectSelectorRepair, SelectorRepairJournal } from '../src/orchestration/selector-repair.js';
import { GitChangeWorkspace } from '../src/repository/git-change-workspace.js';

const snapshot = {tabs:[{tabId:7,runtimeVersion:'0.2.11',extensionVersion:'0.2.11',url:'https://chatgpt.com/',pageUrl:'https://chatgpt.com/',
  composerPresent:false,busy:false,generating:false,pageStatus:'UI_CONTRACT_CHANGED',diagnostics:{editableCandidates:[{selector:"[contenteditable='true']",visible:1,samples:[{tagName:'DIV',controls:[]}]}]}}]};

function fixture(t) {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'bridge-selector-repair-cleanup-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const targetRoot=path.join(root,'target');fs.mkdirSync(targetRoot);
  const write=(name,value)=>{const filename=path.join(targetRoot,name);fs.mkdirSync(path.dirname(filename),{recursive:true});fs.writeFileSync(filename,value);};
  write('package.json','{"name":"app-web-agent-bridge"}');write('extension/manifest.json','{"version":"0.2.11"}');
  write('.gitignore','.agent-controller/\nnode_modules/\n');write('extension/selectors/composer-selectors.js','export const selectors = [];\n');
  write('tests/existing.test.js','unchanged test');
  const git=(...args)=>execFileSync('git',['-C',targetRoot,...args],{encoding:'utf8',stdio:['ignore','pipe','pipe']});
  git('init','-q');git('add','.');git('-c','user.name=Fixture','-c','user.email=fixture@localhost','-c','commit.gpgsign=false','-c','core.hooksPath=','commit','-qm','baseline');
  const createWorker=async({workspace})=>({async start(){},async close(){},async submitTurn(){
    fs.writeFileSync(path.join(workspace.root,'extension/selectors/composer-selectors.js'),'export const selectors = ["new"];\n');
    fs.writeFileSync(path.join(workspace.root,'tests/selector-repair-observed.test.js'),'regression');
    return {completion:Promise.resolve({status:'completed'})};
  }});
  return {targetRoot,git,createWorker};
}

async function prepared(t) {
  const f=fixture(t),result=await generateSelectorRepair({...f,snapshot,tabId:7,verifyCandidate:async()=>{}});
  const stateFile=path.join(f.targetRoot,'.agent-controller','selector-repair',result.jobId,'state.json');
  const state=JSON.parse(fs.readFileSync(stateFile,'utf8'));
  return {...f,result,state,stateFile,lock:path.join(f.targetRoot,'.agent-controller','selector-repair','active.lock')};
}

function failRelease(t, lock, options={}) {
  const {afterRemoval=false}=options;
  const original=fs.unlinkSync.bind(fs),failure=Object.hasOwn(options,'failureValue')
    ? options.failureValue : Object.assign(new Error('Synthetic release failure'),{code:'EIO'});
  let calls=0;
  t.mock.method(fs,'unlinkSync',(filename,...args)=>{
    if(path.resolve(filename)===lock) {
      calls++;
      if(afterRemoval) original(filename,...args);
      throw failure;
    }
    return original(filename,...args);
  });
  return {failure,calls:()=>calls};
}

test('applied state is retained when lease release fails before or after unlink', async t => {
  for (const afterRemoval of [false,true]) {
    const f=await prepared(t),release=failRelease(t,f.lock,{afterRemoval});
    let failure;
    try { applySelectorRepair(f.targetRoot,f.result.jobId,f.result.patchHash); } catch(error) { failure=error; }
    assert.equal(failure,release.failure);
    assert.equal(release.calls(),1);
    assert.equal(inspectSelectorRepair(f.targetRoot,f.result.jobId).stage,'APPLIED');
    assert.equal(inspectSelectorRepair(f.targetRoot,f.result.jobId).applicationState,'APPLIED');
    assert.equal(fs.existsSync(f.state.workspaceRoot),false);
    assert.equal(fs.existsSync(f.lock),!afterRemoval);
    if(!afterRemoval) await assert.rejects(generateSelectorRepair({targetRoot:f.targetRoot,snapshot,tabId:7}),{code:'REPAIR_TARGET_NOT_CLEAN'});
    t.mock.restoreAll();
  }
});

test('cleanup and lease-release failures preserve both errors and the applied state', async t => {
  const f=await prepared(t),cleanupFailure=Object.assign(new Error('Synthetic workspace cleanup failure'),{code:'EPERM'});
  t.mock.method(GitChangeWorkspace.prototype,'cleanup',function(){throw cleanupFailure;});
  const release=failRelease(t,f.lock);
  let failure;
  try { applySelectorRepair(f.targetRoot,f.result.jobId,f.result.patchHash); } catch(error) { failure=error; }
  assert.equal(failure?.code,'WORKSPACE_CLEANUP_FAILED');
  assert.equal(failure?.cause,cleanupFailure);
  assert.equal(failure?.releaseError,release.failure);
  assert.equal(release.calls(),1);
  assert.equal(fs.existsSync(f.state.workspaceRoot),true);
  assert.equal(fs.existsSync(f.lock),true);
  assert.equal(inspectSelectorRepair(f.targetRoot,f.result.jobId).applicationState,'APPLIED');
  const targetBefore=f.git('status','--porcelain');
  await assert.rejects(generateSelectorRepair({targetRoot:f.targetRoot,snapshot,tabId:7}),{code:'REPAIR_TARGET_NOT_CLEAN'});
  assert.equal(f.git('status','--porcelain'),targetBefore);
  t.mock.restoreAll();
});

test('application failure remains primary when cleanup succeeds and lease release fails', async t => {
  const f=await prepared(t),applicationFailure=Object.assign(new Error('Synthetic apply failure'),{code:'EIO'});
  t.mock.method(GitChangeWorkspace.prototype,'apply',function(){throw applicationFailure;});
  const release=failRelease(t,f.lock);
  let failure;
  try { applySelectorRepair(f.targetRoot,f.result.jobId,f.result.patchHash); } catch(error) { failure=error; }
  assert.equal(failure?.code,'APPLICATION_UNCONFIRMED');
  assert.equal(failure?.cause,applicationFailure);
  assert.equal(failure?.releaseError,release.failure);
  assert.equal(release.calls(),1);
  assert.equal(inspectSelectorRepair(f.targetRoot,f.result.jobId).stage,'APPLY_FAILED');
  assert.equal(inspectSelectorRepair(f.targetRoot,f.result.jobId).applicationState,'NOT_APPLIED');
  assert.equal(fs.existsSync(f.state.workspaceRoot),false);
  assert.equal(fs.existsSync(f.lock),true);
  const targetBefore=f.git('status','--porcelain');
  await assert.rejects(generateSelectorRepair({targetRoot:f.targetRoot,snapshot,tabId:7}),{code:'SELECTOR_REPAIR_BUSY'});
  assert.equal(f.git('status','--porcelain'),targetBefore);
  t.mock.restoreAll();
});

test('primary apply failure retains cleanup, cleanup-journal and release failures', async t => {
  const f=await prepared(t),applicationFailure=Object.assign(new Error('Synthetic apply failure'),{code:'EIO'});
  const cleanupFailure=Object.assign(new Error('Synthetic workspace cleanup failure'),{code:'EPERM'});
  t.mock.method(GitChangeWorkspace.prototype,'apply',function(){throw applicationFailure;});
  t.mock.method(GitChangeWorkspace.prototype,'cleanup',function(){throw cleanupFailure;});
  const append=SelectorRepairJournal.prototype.append,journalFailure=Object.assign(new Error('Synthetic failure journal failure'),{code:'EIO'});
  t.mock.method(SelectorRepairJournal.prototype,'append',function(phase,metadata){
    if(phase==='WORKSPACE_CLEANUP_FAILED') throw journalFailure;
    return append.call(this,phase,metadata);
  });
  const release=failRelease(t,f.lock);
  let failure;
  try { applySelectorRepair(f.targetRoot,f.result.jobId,f.result.patchHash); } catch(error) { failure=error; }
  assert.equal(failure?.code,'APPLICATION_UNCONFIRMED');
  assert.equal(failure?.cause,applicationFailure);
  assert.equal(failure?.cleanupError?.cause,cleanupFailure);
  assert.equal(failure?.cleanupError?.journalError,journalFailure);
  assert.equal(failure?.releaseError,release.failure);
  assert.equal(release.calls(),1);
  assert.equal(inspectSelectorRepair(f.targetRoot,f.result.jobId).stage,'APPLY_FAILED');
  assert.equal(inspectSelectorRepair(f.targetRoot,f.result.jobId).applicationState,'NOT_APPLIED');
  assert.equal(fs.existsSync(f.state.workspaceRoot),true);
  assert.equal(fs.existsSync(f.lock),true);
  const targetBefore=f.git('status','--porcelain');
  await assert.rejects(generateSelectorRepair({targetRoot:f.targetRoot,snapshot,tabId:7}),{code:'SELECTOR_REPAIR_BUSY'});
  assert.equal(f.git('status','--porcelain'),targetBefore);
  t.mock.restoreAll();
});

test('immutable primary application errors retain release failures without masking', async t => {
  const f=await prepared(t),apply=GitChangeWorkspace.prototype.apply;
  const primary=Object.freeze(Object.assign(new Error('Synthetic immutable apply failure'),{code:'EIO'}));
  t.mock.method(GitChangeWorkspace.prototype,'apply',function(...args){apply.apply(this,args);throw primary;});
  const release=failRelease(t,f.lock);
  let failure;
  try { applySelectorRepair(f.targetRoot,f.result.jobId,f.result.patchHash); } catch(error) { failure=error; }
  assert.equal(failure?.code,'APPLICATION_UNCONFIRMED');
  assert.equal(failure?.cause,primary);
  assert.equal(failure?.releaseError,release.failure);
  assert.equal(release.calls(),1);
  assert.equal(inspectSelectorRepair(f.targetRoot,f.result.jobId).stage,'APPLY_FAILED');
  assert.equal(inspectSelectorRepair(f.targetRoot,f.result.jobId).applicationState,'APPLIED');
  assert.equal(fs.existsSync(f.state.workspaceRoot),false);
  assert.equal(fs.existsSync(f.lock),true);
});

test('a falsy release throw is not reported as successful application', async t => {
  const f=await prepared(t),release=failRelease(t,f.lock,{afterRemoval:true,failureValue:null});
  let failure;
  try { applySelectorRepair(f.targetRoot,f.result.jobId,f.result.patchHash); } catch(error) { failure=error; }
  assert.ok(failure instanceof Error);
  assert.equal(failure.code,'REPAIR_LOCK_RELEASE_FAILED');
  assert.equal(failure.cause,null);
  assert.equal(release.calls(),1);
  assert.equal(inspectSelectorRepair(f.targetRoot,f.result.jobId).stage,'APPLIED');
  assert.equal(inspectSelectorRepair(f.targetRoot,f.result.jobId).applicationState,'APPLIED');
  assert.equal(fs.existsSync(f.state.workspaceRoot),false);
  assert.equal(fs.existsSync(f.lock),false);
});

test('a falsy application throw remains a failure and still releases the lease', async t => {
  const f=await prepared(t),lockUnlink=fs.unlinkSync.bind(fs);let releaseCalls=0;
  t.mock.method(GitChangeWorkspace.prototype,'apply',function(){throw null;});
  t.mock.method(fs,'unlinkSync',(filename,...args)=>{
    if(path.resolve(filename)===f.lock) releaseCalls++;
    return lockUnlink(filename,...args);
  });
  let failure;
  try { applySelectorRepair(f.targetRoot,f.result.jobId,f.result.patchHash); } catch(error) { failure=error; }
  assert.ok(failure instanceof Error);
  assert.equal(failure.code,'APPLICATION_UNCONFIRMED');
  assert.equal(failure.cause,null);
  assert.equal(releaseCalls,1);
  assert.equal(inspectSelectorRepair(f.targetRoot,f.result.jobId).stage,'APPLY_FAILED');
  assert.equal(inspectSelectorRepair(f.targetRoot,f.result.jobId).applicationState,'NOT_APPLIED');
  assert.equal(fs.existsSync(f.state.workspaceRoot),false);
  assert.equal(fs.existsSync(f.lock),false);
  assert.equal(f.git('status','--porcelain'),'');
});
