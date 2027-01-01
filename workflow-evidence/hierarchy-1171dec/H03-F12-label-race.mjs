import {execFileSync} from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const dir=await fs.mkdtemp(path.join(os.tmpdir(),'label-race-'));
try {
  const file=path.join(dir,'library.mjs');
  await fs.writeFile(file,execFileSync('git',['show','1171dec:src/conversation-library.js']));
  const a=await import(pathToFileURL(file).href+'?instance=a');
  const b=await import(pathToFileURL(file).href+'?instance=b');
  const labels=path.join(dir,'conversation-labels.json');let lost=0;
  for(let i=0;i<5;i++){
    await fs.writeFile(labels,'{}');
    await Promise.all([a.assignProject(dir,'run-a','A'),b.assignProject(dir,'run-b','B')]);
    const result=JSON.parse(await fs.readFile(labels,'utf8'));
    if(!result['run-a']||!result['run-b'])lost++;
  }
  assert.ok(lost>0);
  console.log(JSON.stringify({scope:'fixed module, independent module instances sharing one temporary directory',
    trials:5,lostUpdates:lost},null,2));
} finally {await fs.rm(dir,{recursive:true,force:true});}
