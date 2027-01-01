import {execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {EventEmitter} from 'node:events';
import assert from 'node:assert/strict';
const source=execFileSync('git',['show','1171dec:src/runtime/web/live-update.js'],{encoding:'utf8'});
const start=source.indexOf('export function reloadExtension(');assert.ok(start>=0);
const reload=new Function('randomUUID',source.slice(start).replace('export function','function')+';return reloadExtension;')(randomUUID);
const transport=new EventEmitter(),sent=[];
transport.send=m=>sent.push(m);
const result=reload(transport,{bootId:'old'},'test');
const requestId=sent[0].requestId;
const ready={type:'extension.reload.result',requestId,payload:{status:'READY'}};
transport.emit('message',ready);transport.emit('message',ready);
await assert.rejects(result,/Extension rejected the reload/u);
assert.equal(sent.filter(x=>x.payload?.phase==='COMMIT').length,1);
console.log(JSON.stringify({scope:'fixed reload function; synthetic transport',commitSent:1,
  duplicateReadyRejected:true},null,2));
