import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const dir=path.dirname(fileURLToPath(import.meta.url)),src=path.resolve(dir,'../../.agent-controller/H09-F02-source');
const sha=b=>createHash('sha256').update(b).digest('hex');
const {observeChildClose,waitChildClose}=await import(pathToFileURL(path.join(src,'src/runtime/child-close.js')).href);
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'h09-owned-')),rows=[];
// Prediction: exit of the direct child may precede pipe closure and a descendant write.
// The control uses a child without a descendant. All descendants have a bounded lifetime.
const childCode=`const fs=require('node:fs'),path=require('node:path'),d=process.argv[1];
console.log(JSON.stringify({event:'descendant-ready',pid:process.pid}));
const t=setInterval(()=>{if(fs.existsSync(path.join(d,'stop'))){clearInterval(t);return;}
if(fs.existsSync(path.join(d,'release'))){fs.writeFileSync(path.join(d,'late.txt'),'late write');clearInterval(t);}},20);
setTimeout(()=>{clearInterval(t);},7000).unref();`;
const parentCode=`const {spawn}=require('node:child_process'),rl=require('node:readline').createInterface({input:process.stdin});
const [d,code,mode]=process.argv.slice(1);
if(mode!=='control')spawn(process.execPath,['-e',code,d],{stdio:['ignore','inherit','inherit'],windowsHide:true});
console.log(JSON.stringify({event:'parent-ready',pid:process.pid}));
rl.on('line',l=>{if(l==='conflict')console.log(JSON.stringify({event:'conflict'}));if(l==='exit')process.exit(0);});`;
const deadline=(p,ms=6000)=>Promise.race([p,new Promise((_,reject)=>{const t=setTimeout(()=>reject(Error('probe deadline')),ms);t.unref();})]);
try{
 for(const mode of ['control','conflict','request-then-write']){
  const root=path.join(temp,mode);fs.mkdirSync(root);
  const child=spawn(process.execPath,['-e',parentCode,root,childCode,mode],{stdio:['pipe','pipe','pipe'],windowsHide:true});
  const obs=observeChildClose(child),events=[];let text='';
  const note=(event,extra={})=>events.push({event,...extra});
  let readyResolve,exitResolve;const ready=new Promise(r=>readyResolve=r),exited=new Promise(r=>exitResolve=r);
  child.stdout.on('data',b=>{text+=b;let i;while((i=text.indexOf('\n'))>=0){const line=text.slice(0,i);text=text.slice(i+1);try{const m=JSON.parse(line);note(m.event,{pid:m.pid??null});if(m.event===(mode==='control'?'parent-ready':'descendant-ready'))readyResolve();}catch{}}});
  child.once('exit',(code,signal)=>{note('parent-exit',{code,signal});exitResolve();});
  child.once('close',(code,signal)=>note('parent-close',{code,signal}));
  try{
   await deadline(ready);
   if(mode==='conflict'){child.stdin.write('conflict\n');child.stdin.write('exit\n');}
   else if(mode==='control')child.stdin.write('exit\n');
   const closing=waitChildClose(child,obs,{timeoutMs:5000,request:()=>{
    note('termination-request');if(mode==='request-then-write'){const accepted=child.kill();note('kill-return',{accepted,killed:child.killed});}
   }});
   await deadline(exited);
   note('after-exit',{closeObserved:!!obs.result,lateFile:fs.existsSync(path.join(root,'late.txt'))});
   if(mode!=='control')fs.writeFileSync(path.join(root,'release'),'go');
   const result=await closing;note('resource-close',{result,lateFile:fs.existsSync(path.join(root,'late.txt'))});
   rows.push({mode,events,lateSha256:fs.existsSync(path.join(root,'late.txt'))?sha(fs.readFileSync(path.join(root,'late.txt'))):null});
  }finally{
   fs.writeFileSync(path.join(root,'stop'),'stop');
   if(child.exitCode===null&&child.signalCode===null)child.kill();
   await deadline(obs.promise).catch(()=>{});
  }
 }
 fs.writeFileSync(path.join(dir,process.argv.includes('--host')?'H09-F02-process-host.json':'H09-F02-process-observations.json'),JSON.stringify({node:process.version,platform:process.platform,parentSha256:sha(parentCode),descendantSha256:sha(childCode),rows},null,2)+'\n',{flag:'wx'});
 console.log(JSON.stringify(rows.map(r=>({mode:r.mode,events:r.events.map(e=>e.event),late:!!r.lateSha256}))));
}finally{fs.rmSync(temp,{recursive:true,force:true});}
