import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
const source=execFileSync('git',['show','1171dec:src/orchestration/preparation-service.js'],{encoding:'utf8'});
const start=source.indexOf('  async project(snapshot,'),end=source.indexOf('\n  close() {',start);
const touch=source.split(/\r?\n/u).find(x=>x.includes('touchSync(context) {'));
assert.ok(start>=0&&end>start&&touch);
const Service=new Function('stamp','filterPreparationCapabilitiesForRuntimeContext',
  'return class {'+touch+'\n'+source.slice(start,end)+'}')( ()=>'test',()=>[] );
function fixture(){
  const service=new Service();
  const context={preparationId:'p',reservedRunId:'r',version:1,agreement:{status:'PENDING'},lifecycle:'ACTIVE',discussion:[]};
  service.current=context;service.data={contexts:{p:context},projectConversations:{},receipts:{q:{status:'PROCESSING',hash:JSON.stringify({type:'preparation.approve',input:{preparationId:'p'}})}}};
  service.findRun=async()=>({runId:'r'});service.capabilities=()=>[];service.saves=0;
  service.saveSync=()=>{service.saves++;};return service;
}
const snapshot={runtimeAvailability:{ready:true},preparationStartBlocked:false,runs:[],run:null,commandCapabilities:[]};
const sequential=fixture();await sequential.project(snapshot,{start:true});const first=sequential.saves;
await sequential.project(snapshot,{start:true});assert.equal(first,2);assert.equal(sequential.saves,first);
assert.equal(sequential.current.version,2);assert.equal(sequential.data.receipts.q.status,'COMPLETED');
const concurrent=fixture();await Promise.all([concurrent.project(snapshot,{start:true}),concurrent.project(snapshot,{start:true})]);
assert.equal(concurrent.current.version,3);
console.log(JSON.stringify({scope:'fixed project and touchSync; synthetic persistence',sequentialSaves:first,
  repeatAdditionalSaves:sequential.saves-first,concurrentVersion:concurrent.current.version},null,2));
