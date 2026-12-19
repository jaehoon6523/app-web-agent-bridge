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
        attemptId:typeof id==="string"?id:"plain_turn_00000000-0000-4000-8000-"+String(id).padStart(12,"0")},
        {id:"bridge",frameId:0,url:"https://claude.ai/new",tab:{id:typeof id==="number"?id:1},...overrides},resolve);
      if(pending!==true)resolve({ok:false});
    });
  }
  return {send,state:()=>data[key],rule:()=>data[key].versions[0]};
}

// The third case is a proposed compatibility requirement.
for(const prefix of ["plain_turn","delivery","conversation"]){
  test("Attempt ID prefix: "+prefix,{timeout:3000},async()=>{
    const {send,rule}=fixture();
    const id=prefix+"_00000000-0000-4000-8000-000000000001";
    assert.equal((await send(id)).ok,true);
    assert.equal(rule().failures,1);
  });
}
test("Empty attempt ID rejected",{timeout:3000},async()=>{
  const {send,rule}=fixture();
  assert.equal((await send("")).ok,false);
  assert.equal(rule().failures,0);
});
