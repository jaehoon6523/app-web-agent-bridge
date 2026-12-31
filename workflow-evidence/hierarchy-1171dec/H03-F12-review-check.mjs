import {execFileSync} from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import express from 'express';
import {once} from 'node:events';
const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'h03-reader-'));
try {
  await fs.writeFile(path.join(tmp,'package.json'),'{"type":"module"}');
  const modulePath=path.join(tmp,'conversation-library.js');
  await fs.writeFile(modulePath,execFileSync('git',['show','1171dec10f3e9a9265f42f59d7eb1923b95b416b:src/conversation-library.js']));
  const {assignProject,conversationView,conversationLibrary}=await import(pathToFileURL(modulePath));
  const file=path.join(tmp,'conversation-labels.json'),id='plain_00000000-0000-4000-8000-000000000012';
  const store=path.join(tmp,'conversation-store.js'),folder=path.join(tmp,'plain-worker-'+id);
  await fs.writeFile(store,execFileSync('git',['show','1171dec10f3e9a9265f42f59d7eb1923b95b416b:src/conversation-store.js']));
  await fs.mkdir(folder);
  await fs.writeFile(path.join(folder,'run.json'),JSON.stringify({runId:id,status:'COMPLETED'}));
  const {registerConversationRoutes}=await import(pathToFileURL(store));
  const app=express(),pass=(_req,_res,next)=>next();
  app.use(express.json());
  registerConversationRoutes(app,pass,tmp,pass);
  const server=app.listen(0,'127.0.0.1');
  try {
    await once(server,'listening');
    const post=(route,data)=>fetch('http://127.0.0.1:'+server.address().port+'/api/conversations/'+route,
      {method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)});
    for(const initial of ['{}','[]']){
      await fs.writeFile(file,initial);
      const result=await post('project',{runId:id,project:'sample'});
      assert.equal(result.status,200);await result.text();
      const search=await post('search',{query:''});
      const [hit]=(await search.json()).runs;
      assert.equal(hit.runId,id);
      assert.equal(hit.project==='sample',initial==='{}');
      assert.equal(JSON.parse(await fs.readFile(file,'utf8'))[id],initial==='{}'?'sample':undefined);
      console.log({initial,status:result.status,found:hit.project==='sample'});
    }
  } finally {server.close();}
  for(const initial of ['{}','[]']){
    await fs.writeFile(file,initial);
    await assignProject(tmp,id,'sample');
    const saved=JSON.parse(await fs.readFile(file,'utf8'));
    assert.equal(saved[id],initial==='{}'?'sample':undefined);
    console.log({initial,persisted:saved[id]==='sample'});
  }
  for(const identified of [false,true]){
    const transcript=[1,2].map(i=>({role:'JUDGE',received:'repeat',turnId:identified?String(i):undefined}));
    const view=conversationView({runId:id,run:{},transcript});
    assert.equal(view.messages.length,identified?2:1);
    assert.equal(view.events.length,2);
    console.log({identified,events:view.events.length,messages:view.messages.length});
  }
  for(const prefix of ['a','ﬃ']){
    const run={question:prefix.repeat(40)+'needle'};
    const {runs:[hit]}=await conversationLibrary(tmp,[[id,{}]],async()=>({runId:id,run}),'needle');
    assert.equal(hit.matched,true);
    assert.equal(hit.preview.includes('needle'),prefix==='a');
    console.log({prefix,matched:hit.matched,previewContainsMatch:hit.preview.includes('needle')});
  }
}finally{await fs.rm(tmp,{recursive:true,force:true});}
