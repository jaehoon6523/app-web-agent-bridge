import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import { readFileSync } from "node:fs";


function fixture(){
  const version="b".repeat(64), key="bridge.learnedComposer.CLAUDE_WEB";
  const data={[key]:{versions:[{version,status:"ACTIVE",failures:0}],history:[]}};
  let listener;
  const ctx={URL};
  vm.runInNewContext(readFileSync(new URL("../extension/runtime/learned-composer.js",import.meta.url),"utf8"),ctx);
  ctx.BridgeLearnedComposer.installAttemptWriter({
    runtime:{id:"bridge",onMessage:{addListener(fn){listener=fn;}}},
    storage:{local:{async get(k){return structuredClone({[k]:data[k]});},
      async set(update){Object.assign(data,structuredClone(update));}}}
  });
  function send(id,matched=false,overrides={}){
    return new Promise(resolve=>{
      const pending=listener({type:"bridge.claude.composer-attempt",version,matched,
        attemptId:typeof id==="string"?id:"trial-"+id},
        {id:"bridge",frameId:0,url:"https://claude.ai/new",tab:{id:typeof id==="number"?id:1},...overrides},resolve);
      if(pending!==true)resolve({missingReply:true});
    });
  }
  return {send,state:()=>data[key],rule:()=>data[key].versions.find(item=>item.version===version)};
}

test("Three concurrent tabs roll back once",{timeout:3000},async()=>{
  const {send,state,rule}=fixture();
  const limit=3; // Default policy for this service worker.
  const replies=await Promise.all(Array.from({length:limit},(_,i)=>send(i+1)));
  assert.ok(replies.every(r=>r.ok));
  assert.equal(rule().failures,limit);
  assert.equal(rule().status,"ROLLED_BACK");
  assert.equal(state().history.length,1);
  assert.equal(state().history[0].version,rule().version);
});
test("A-B-A counts twice and success resets failures",{timeout:3000},async()=>{
  const {send,rule}=fixture();
  for(const id of [1,2,1])assert.ok((await send(id)).ok);
  assert.equal(rule().failures,2);
  assert.equal(rule().status,"ACTIVE");
  assert.ok((await send(3,true)).ok);
  assert.equal(rule().failures,0);
});
test("Wrong origin, subframe and foreign extension cannot update state",{timeout:3000},async()=>{
  const {send,rule}=fixture();
  for(const sender of [{url:"https://example.org"},{frameId:1},{id:"other"}])
    assert.equal((await send(1,false,sender)).ok,false);
  assert.equal(rule().failures,0);
});
