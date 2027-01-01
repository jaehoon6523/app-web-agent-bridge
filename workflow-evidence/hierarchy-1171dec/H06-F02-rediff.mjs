import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';

const dir=path.dirname(fileURLToPath(import.meta.url)),out=path.join(dir,'H06-F02-snapshot');
for(const [variant,kind] of [['early','generic'],['late','registry'],['pinned','generic']]){
 const a=kind==='generic'?'original-generic.js.txt':'original-registry.js.txt';
 const b=variant+'-'+kind+'.js.txt';
 const r=spawnSync('git',['-C',out,'diff','--no-index','--no-prefix','--',a,b],{encoding:'utf8'});
 fs.writeFileSync(path.join(out,variant+'-'+kind+'.diff'),r.stdout||'');
}
console.log('relative diff headers regenerated');
