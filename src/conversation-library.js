import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {readFile,writeFile,rename,unlink} from 'node:fs/promises';

async function metadata(root,name) {
  try { return JSON.parse(await readFile(path.join(root,name),'utf8')); }
  catch (error) { if (error.code==='ENOENT') return {}; throw error; }
}

// Project labels never become filesystem paths or change a Run's execution target.
const writers=new Map();
export function assignProject(root,id,project) {
  const next=(writers.get(root) ?? Promise.resolve()).catch(()=>{}).then(async()=>{
    const labels=await metadata(root,'conversation-labels.json');
    labels[id]=project;
    const file=path.join(root,'conversation-labels.json');
    const temp=file+'.'+randomUUID();
    await writeFile(temp,JSON.stringify(labels),{flag:'wx',mode:0o600,flush:true});
    try { await rename(temp,file); } finally { await unlink(temp).catch(()=>{}); }
  });
  writers.set(root,next);
  return next.finally(()=>{ if (writers.get(root)===next) writers.delete(root); });
}

const text=value=>typeof value==='string'?value:'';
const fold=value=>value.normalize('NFKC').toLowerCase();
const compact=value=>value.trim().slice(0,220).replace(/\s+/gu,' ');

export function conversationView({runId,archived,legacy,run,transcript}) {
  const messages=[],seen=new Set();
  function add(role,kind,body,turn={}) {
    if (!text(body).trim()) return;
    const key=JSON.stringify([role,turn.turnId,kind,body]);
    if (seen.has(key)) return;
    seen.add(key);
    messages.push({role,kind,body,at:turn.at,turnId:turn.turnId});
  }
  add('USER','question',run?.question ?? run?.objective);
  if (run?.evidence) add('USER','evidence',text(run.evidence)||JSON.stringify(run.evidence,null,2));
  const events=[];
  function collect(turn,fallback='SYSTEM') {
    if (!turn || typeof turn!=='object') return;
    const role=turn.role||fallback;
    add(role,'sent',turn.sent ?? turn.text,turn);
    const received=turn.received ?? turn.response;
    add(role,'received',received,turn);
    if (turn.answer!==received) add(role,'answer',turn.answer,turn);
  }
  for (const turn of transcript ?? []) {
    collect(turn);
    events.push({at:turn.at,role:turn.role,event:turn.event ?? turn.receipt,
      status:turn.status,code:turn.code,turnId:turn.turnId});
  }
  for (const turn of run?.turns ?? []) collect(turn);
  for (const [role,turn] of Object.entries(run?.roles ?? {})) collect(turn,Array.isArray(run.roles)?'SYSTEM':role);
  const title=compact(text(run?.question)||text(run?.objective)||messages[0]?.body||'') || runId;
  return {runId,archived,title,startedAt:run?.startedAt ?? events.find(e=>e.at)?.at,
    status:run?.status ?? run?.state,provider:run?.provider,legacy,
    hasTranscript:transcript!==null,hasRun:!!run,messages,events};
}

export async function conversationLibrary(root,entries,readEntry,query) {
  const [labels,origins]=await Promise.all(['conversation-labels.json','conversation-origins.json'].map(n=>metadata(root,n)));
  const needle=fold(query.trim());
  const items=Array.from(entries);
  const runs=[];
  // Bound file reads, and keep an unreadable record visible in the inventory.
  for (let i=0;i<items.length;i+=8) {
    const batch=await Promise.all(items.slice(i,i+8).map(async ([runId,entry])=>{
      let project=labels[runId] ?? origins[runId]?.project ?? '';
      try {
        const record=await readEntry(runId,entry);
        const {messages,events,...info}=conversationView(record);
        const target=text(record.run?.targetRoot)||text(record.run?.projectRef?.targetRoot);
        project=labels[runId] ?? (target||project);
        const basis=Object.hasOwn(labels,runId)?'MANUAL':target?'TARGET':origins[runId]?.basis;
        const fields=[runId,project,info.title,info.provider,info.status,...messages.flatMap(m=>[m.role,m.body]),
          ...events.flatMap(e=>[e.turnId,e.event,e.code])];
        const match=needle ? fields.find(f=>fold(text(f)).includes(needle)) : null;
        const position=match ? fold(match).indexOf(needle) : 0;
        return {...info,project,basis,count:messages.length,matched:!needle||!!match,
          preview:match ? compact(match.slice(Math.max(0,position-36))) : ''};
      } catch {
        return {runId,archived:entry.archived,project,title:runId,unreadable:true,
          matched:!needle || fold(runId).includes(needle)};
      }
    }));
    runs.push(...batch);
  }
  runs.sort((a,b)=>text(b.startedAt).localeCompare(text(a.startedAt))||a.runId.localeCompare(b.runId));
  return {runs};
}
