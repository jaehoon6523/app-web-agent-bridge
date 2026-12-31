import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
const source=execFileSync('git',['show','1171dec:src/orchestration/code-change-service.js'],{encoding:'utf8'});
const start=source.indexOf('  reconcile(run) {'),end=source.indexOf('\n  async terminate(',start);
assert.ok(start>=0&&end>start);
const deps={GitChangeWorkspace:{inspectTarget:()=>({head:'base',status:'',observedAt:'test'})},
  fs:{existsSync:()=>true},terminal:new Set(),redactForEvidence:x=>x,hasMultiReviewAuthority:()=>false};
const Service=new Function(...Object.keys(deps),'return class {'+source.slice(start,end)+'}')(...Object.values(deps));
const service=new Service();service.jobs=new Map();service.workers=new Map();service.canRetryReview=()=>false;
const run={runId:'r',targetRoot:'target',workspaceRoot:'workspace',baseCommit:'base'};
const awaiting=service.reconcile({...run,stage:'AWAITING_APPLY'});
const applying=service.reconcile({...run,stage:'APPLYING'});
assert.equal(awaiting.classification,'RECOVERABLE');assert.equal(applying.classification,'CONSISTENT');
assert.equal(awaiting.allowedActions.includes('code.apply'),false);
console.log(JSON.stringify({scope:'fixed reconcile method; synthetic target, missing capture',
  awaiting:awaiting.classification,applying:applying.classification,applyAuthority:false},null,2));
