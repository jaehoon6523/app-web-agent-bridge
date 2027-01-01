import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import path from 'node:path';
const source=execFileSync('git',['show','1171dec:src/server.js'],{encoding:'utf8'});
const start=source.indexOf('export async function main('),end=source.indexOf('\nconst isMain',start);
assert.ok(start>=0&&end>start);
let closes=0,installed=0,reports=0;
const deps={path,process:{env:{}},console:{error(){},log(){}},
  createBridgeServer:()=>({listen:async()=>{throw Error('injected listen failure');},close:async()=>{closes++;}}),
  enqueueAgentReport:async()=>{reports++;},diagnosticFailure:()=>({}),installServerLifecycle:()=>{installed++;}};
const main=new Function(...Object.keys(deps),source.slice(start,end).replace('export async','async')+';return main;')(...Object.values(deps));
await assert.rejects(main({persistence:{databasePath:'test.db'}}),/injected listen failure/u);
assert.equal(closes,0);assert.equal(installed,0);assert.equal(reports,1);
console.log(JSON.stringify({scope:'fixed main, synthetic bridge listen failure',closeCalls:closes,
  lifecycleInstalled:false,diagnosticReports:reports},null,2));
