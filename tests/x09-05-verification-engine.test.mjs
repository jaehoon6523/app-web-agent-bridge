import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {executeVerification} from '../scripts/verification-engine.mjs';

const source={head:'fixture-head',sourceSha256:'fixture-sha256'};
const plan=[
  {id:'corrupt-receipt',applicable:true,required:true,needs:[],receipt:'gate',evidencePaths:[]},
  {id:'independent-follow-up',applicable:true,required:false,needs:[],receipt:null,evidencePaths:[]},
];

async function runScenario(t, closure) {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'x09-05-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const directory=path.join(root,'.agent-controller');
  let followUpRuns=0;
  const result=await executeVerification({root,directory,plan,source,readSource:()=>source,runId:'x09-05-test',output:()=>{},
    run:async stage=>{
      if(stage.id==='corrupt-receipt') {
        fs.mkdirSync(directory,{recursive:true});
        fs.writeFileSync(path.join(directory,'latest-test-result.json'),'{broken');
        return closure;
      }
      followUpRuns++;
      return {code:0,signal:null,forced:false};
    }});
  return {result,followUpRuns};
}

test('X09-05: uncertain process closure blocks follow-up before malformed receipt parsing',async t=>{
  for(const [label,closure] of [
    ['signal',{code:1,signal:'SIGTERM',forced:false}],
    ['forced',{code:1,signal:null,forced:true}],
  ]) await t.test(label,async t=>{
    const {result,followUpRuns}=await runScenario(t,closure);
    assert.equal(result.status,'FAIL');
    assert.equal(followUpRuns,0);
    assert.equal(result.stages.find(stage=>stage.id==='independent-follow-up').reason,'RESOURCE_CLOSURE_UNCONFIRMED');
    assert.equal(result.status==='PASS'?0:result.status==='PARTIAL'?2:1,1,'verify-all maps FAIL to CLI exit code 1');
  });
});

test('X09-05: clean process closure still permits independent work after malformed receipt',async t=>{
  const {result,followUpRuns}=await runScenario(t,{code:0,signal:null,forced:false});
  assert.equal(result.status,'FAIL');
  assert.equal(followUpRuns,1);
  assert.equal(result.stages.find(stage=>stage.id==='independent-follow-up').status,'PASS');
});
