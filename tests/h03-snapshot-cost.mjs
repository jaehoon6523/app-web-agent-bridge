import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {ledger,POLL} from '../scripts/h03-review.mjs';
import assert from 'node:assert/strict';
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'h03-cost-'));
try{
  const [root,dir,pins]=['runs','journal','pins'].map(n=>{const f=path.join(tmp,n);fs.mkdirSync(f);return f;});
  const tx=a=>ledger(a,dir,pins,root),id='bench',runId='plain_perf',step='worker';
  tx({op:'init'});
  const input=path.join(tmp,'input');
  fs.writeFileSync(input,'H03-F04\nbench\ns\nproblem\ntest\n');
  tx({op:'open',id,issue:'bench',scope:'s',problem:'problem',flow:'H03-F04',reason:'cost',question:'H03-F04 test',input});
  tx(()=>({op:'intent',id,step}));
  tx(()=>({op:'accepted',id,step,result:{runId}}));
  const base=Buffer.alloc(400*1024,97);
  for(let i=1;i<=400;i++){
    tx(({put})=>({op:'snapshot',id,step,runId,transcript:put('t',Buffer.concat([base,Buffer.from(String(i))]))}));
    if(i%100===0){
      const measure=op=>{const begin=performance.now();assert.equal(tx({op}).seq,i+3);return Math.round(performance.now()-begin);};
      console.log(JSON.stringify({snapshots:i,pollMs:measure(POLL),fullAuditMs:measure('status'),
        dbBytes:fs.statSync(path.join(dir,'review.sqlite')).size}));
    }
  }
}finally{fs.rmSync(tmp,{recursive:true,force:true});}
