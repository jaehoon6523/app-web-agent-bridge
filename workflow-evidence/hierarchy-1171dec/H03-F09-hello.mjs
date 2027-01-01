import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
const source=execFileSync('git',['show','1171dec:extension/background.js'],{encoding:'utf8'});
const sendStart=source.indexOf('function send(message');
const sendEnd=source.indexOf('\n}',sendStart)+2;
const hello=source.indexOf('type: "extension.hello"');
const begin=source.lastIndexOf('const state = await store.read();',hello);
const end=source.indexOf('\n      });',hello)+'\n      });'.length;
assert.ok(sendStart>=0&&begin>=0&&end>hello);
const make=new Function(`
  let socket,authenticated=true,controllerSwitching=false;
  const WebSocket={OPEN:1},PROTOCOL_VERSION=2,buildId='build',bootId='boot';
  const agentDiagnostics={recordMessage(){}},chrome={runtime:{getManifest:()=>({version:'test'})}};
  const pendingReloadDigest=async()=>null,parkedReloadDigest=async()=>null,getSessionInfo=async()=>null;
  const turnGate={active:false};
  ${source.slice(sendStart,sendEnd)}
  return {setSocket:s=>socket=s,setAuthenticated:v=>authenticated=v,hello:async store=>{${source.slice(begin,end)}}};
`);
const fixture=make();const old=[],next=[];
fixture.setSocket({readyState:1,send:s=>old.push(s)});
let release;const waiting=new Promise(r=>release=r);
const processing=fixture.hello({read:()=>waiting});
fixture.setSocket({readyState:1,send:s=>next.push(s)});
release({extensionIdentity:'old-state',currentDeliveryId:null});await processing;
assert.equal(old.length,0);assert.equal(next.length,1);
assert.equal(JSON.parse(next[0]).payload.extensionIdentity,'old-state');
fixture.setAuthenticated(false);
await fixture.hello({read:async()=>({extensionIdentity:'old-state'})});
assert.equal(next.length,1);
console.log(JSON.stringify({scope:'fixed hello and send functions; synthetic socket replacement',
  originalSocketSends:old.length,authenticatedReplacementSends:next.length,unauthenticatedReplacementSends:0},null,2));
