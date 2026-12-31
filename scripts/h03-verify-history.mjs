import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
const [root,repo]=process.argv.slice(2);
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'h03-verify-'));
try {
  for(const flow of ['H03-F04','H03-F05','H03-F06','H03-F07','H03-F08']){
    const action=path.join(tmp,'verify.json');
    const proof=path.join(repo,'workflow-evidence/hierarchy-1171dec',flow+'-proof.json');
    const input=path.join(repo,'.agent-controller/nightly',flow,'review-input.txt');
    fs.writeFileSync(action,JSON.stringify({op:'verify',proof,input}));
    const x=spawnSync(process.execPath,['--experimental-sqlite',fileURLToPath(new URL('./h03-review.mjs',import.meta.url)),action,root],{encoding:'utf8'});
    assert.equal(x.status,0,x.stderr);
    const r=JSON.parse(x.stdout);
    assert.equal(r.turns.length,4);
    assert.equal(r.mode,'HISTORICAL_ONLY');
    console.log(JSON.stringify({flow,...r}));
  }
} finally {fs.rmSync(tmp,{recursive:true,force:true});}
