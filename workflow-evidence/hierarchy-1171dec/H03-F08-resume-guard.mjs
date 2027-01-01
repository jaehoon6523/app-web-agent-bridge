import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
const source=execFileSync('git',['show','1171dec:src/plain-routes.js'],{encoding:'utf8'});
const start=source.indexOf('app.post("/api/plain-sequential-query",');
const end=source.indexOf('registerPlainTodoRoutes({',start);
assert.ok(start>=0&&end>start);
const handlers=new Map();
const app={post:(route,_middleware,handler)=>handlers.set(route,handler)};
const prior={runId:'query_00000000-0000-4000-8000-000000000001',requestId:'request',provider:'CHATGPT_WEB'};
let resumes=0,liveChecks=0;
const service={findByRequestId:async()=>prior,get:async()=>prior,resume:async()=>{resumes++;return prior;}};
const runtime={};
const deps={app,requireDashboardMutation:()=>{},extensionTransport:{authenticated:true},webSession:{},runtime,
  queries:new Map([['CHATGPT_WEB',service]]),provider:{provider:'CHATGPT_WEB'},reader:service,
  CHATGPT_WEB_PROVIDER:{provider:'CHATGPT_WEB'},getLiveRuntime:async()=>{liveChecks++;return {busy:true};},
  webOperationBusy:()=>true,hasUnsettledDeliveries:()=>true,readDeliverySources:()=>[]};
new Function(...Object.keys(deps),source.slice(start,end))(...Object.values(deps));
const response=()=>({code:200,status(n){this.code=n;return this;},json(v){this.body=v;return this;}});
let r=response();await handlers.get('/api/plain-sequential-query')({body:{provider:'CHATGPT_WEB'}},r);
assert.equal(r.code,202);assert.equal(r.body.duplicate,true);assert.equal(resumes,1);assert.equal(liveChecks,0);
runtime.plainSequentialRun=null;
r=response();await handlers.get('/api/plain-sequential-query/:runId/resume')({params:{runId:prior.runId},body:{}},r);
assert.equal(r.code,202);assert.equal(r.body.resumed,true);assert.equal(resumes,2);assert.equal(liveChecks,0);
console.log(JSON.stringify({scope:'fixed route handlers, synthetic busy runtime and service',
  duplicateStartsResume:true,explicitResumeStarts:true,liveBusyChecks:liveChecks},null,2));
