import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import vm from 'node:vm';

// Execute the fixed route's actual promise callbacks with a failed final save.
const source = execFileSync('git', ['show', '1171dec:src/plain-routes.js'], {encoding:'utf8'});
const start = source.indexOf('.then(async result => {', source.indexOf('const background ='));
const end = source.indexOf('\n      });', start) + '\n      });'.length;
assert.ok(start > 0 && end > start);
const callbacks = source.slice(start, end);
const run = {status:'RUNNING', evidenceStatus:'PENDING'};
const disk = {...run};
const events = [];
let saves = 0;
const context = {run, saved:false, outcome:{event:(...args)=>events.push(args)},
  savePlainRun:async()=>{saves++; throw Error('injected final save failure');},
  plainRunRoot:'isolated', console:{error:()=>{}}};
await assert.rejects(vm.runInNewContext('Promise.resolve({})'+callbacks, context), /injected final save failure/u);
assert.equal(saves, 1);
assert.equal(run.status, 'COMPLETED');
assert.equal(run.evidenceStatus, 'VERIFIED');
assert.equal(disk.status, 'RUNNING');
assert.equal(events.length, 0);
console.log(JSON.stringify({scope:'fixed route callback; synthetic save failure',memory:run.status,
  persisted:disk.status,completionEvent:false,rejection:true}, null, 2));
