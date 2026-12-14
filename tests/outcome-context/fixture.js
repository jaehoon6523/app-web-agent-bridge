import assert from "node:assert/strict";
import { mkdirSync,writeFileSync } from "node:fs";
import { createLogger } from "../../src/diagnostics/outcome/context.js";
import { createBridgeObserver } from "../../src/diagnostics/outcome/bridge-adapter.js";
import { validateRaw } from "./raw.js";

export function capture(mode,options={}) {
  const data={mode,lines:[],journal:[],reports:[],calls:[],ledger:{},flush:0};
  const sink={mode,output:line=>data.lines.push(line),journal:{
    write(e){data.journal.push(structuredClone(e));},
    flush(){data.flush++;if(options.failFlush)throw new Error();}
  }};
  const observer=createBridgeObserver({...sink,onReport:r=>data.reports.push(r)});
  const core=mode==="OFF"?null:createLogger({...sink,...options.config});
  function spy(name,details={}) { data.calls.push({name,...details}); }
  async function run(fn,opts={}) {
    const r=await core.runProcess("synthetic",fn,{name:"BridgeRun",...opts});
    data.reports.push(r);
    return r;
  }
  return {data,core,observer,spy,run};
}
export function save(id,data) {
  const dir=process.env.BRIDGE_OUTCOME_RAW_DIR ?? "artifacts/outcome-raw";
  mkdirSync(dir,{recursive:true});
  writeFileSync(dir+"/"+id+"-"+data.mode+".json",JSON.stringify(data,(key,value)=>key==="value"?undefined:value,2));
  if(data.mode!=="OFF") validateRaw(data);
  else assert.equal(data.lines.length+data.journal.length+data.reports.length+data.flush,0);
}
export async function exercise(id,fn,options={},product=false) {
  let baseline;
  for (const mode of product?["OFF","DEBUG","RELEASE"]:["DEBUG","RELEASE"]) {
    const fixture=capture(mode,options);
    await fn(fixture);
    const {calls,ledger}=fixture.data;
    if(product) {
      if(mode==="OFF")baseline={calls,ledger};
      else assert.deepEqual({calls,ledger},baseline);
    }
    const raw=fixture.turnIdFor ? {...fixture.data,...structuredClone({calls,ledger})} : fixture.data;
    if(fixture.turnIdFor) {
      for(const row of [...raw.calls,...raw.ledger.turns]) {
        if(row.turn!=null) row.turnId=fixture.turnIdFor(row.turn);
        if(Object.hasOwn(row,"browserTurn")) row.browserDeliveryId=fixture.turnIdFor(row.browserTurn);
      }
    }
    save(id,raw);
  }
}
