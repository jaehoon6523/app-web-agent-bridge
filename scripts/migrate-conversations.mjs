import fs from 'node:fs';
import path from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {folderId,conversationRoot} from '../src/conversation-store.js';

const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const json=file=>JSON.parse(fs.readFileSync(file,'utf8'));
function regular(file,dir=false) {
  const info=fs.lstatSync(file);
  if (dir ? !info.isDirectory() : !info.isFile()) throw Error('UNSAFE_ENTRY '+file);
}

// Only controller roots explicitly identified by the operator are accepted.
// Worker checkouts and artifact caches are not conversation records.
function inventory(roots) {
  const records=new Map();
  let copies=0;
  for (const [index,source] of roots.entries()) {
    regular(source,true);
    for (const name of fs.readdirSync(source).sort()) {
      const id=folderId(name);
      if (!id) continue;
      const dir=path.join(source,name);
      regular(dir,true);
      regular(path.join(dir,'run.json'));
      if (json(path.join(dir,'run.json')).runId!==id) throw Error('RUN_ID_MISMATCH '+name);
      copies++;
      const record=records.get(id) ?? {id,name,live:index===0,origins:[],files:{}};
      record.origins.push(index);
      function include(relative) {
        const file=path.join(dir,relative);
        if (fs.lstatSync(file).isDirectory()) {
          if (relative==='worktree' || relative==='artifacts') return;
          if (relative.split('/')[0]!=='todo-ledger-v1') throw Error('UNKNOWN_DIRECTORY '+relative);
          for (const child of fs.readdirSync(file).sort()) include(relative+'/'+child);
          return;
        }
        regular(file);
        if (!/\.(json|jsonl|diff)$/u.test(relative)) throw Error('UNKNOWN_FILE '+relative);
        const data=fs.readFileSync(file);
        if (relative==='transcript.jsonl') {
          for (const line of data.toString().split(/\r?\n/u).filter(x=>x.trim())) {
            const turn=JSON.parse(line);
            if (turn.runId && turn.runId!==id) throw Error('TRANSCRIPT_ID_MISMATCH '+name);
          }
        }
        const hash=digest(data);
        const previous=record.files[relative];
        if (previous && previous.hash!==hash) throw Error('CONFLICT '+name+'/'+relative);
        record.files[relative] ??= {hash,source:index};
      }
      for (const file of fs.readdirSync(dir).sort()) include(file);
      records.set(id,record);
    }
  }
  if (!records.size) throw Error('EMPTY_INVENTORY');
  return {copies,records:[...records.values()]};
}

export function migrate(sources,target,{execute=false,activate=false}={}) {
  const roots=sources.map(p=>path.resolve(p));
  const root=path.resolve(target);
  if (new Set([...roots,root]).size!==roots.length+1) throw Error('DUPLICATE_ROOT');
  const pointer=path.join(roots[0],'conversation-store.json');
  const {copies,records}=inventory(roots);
  const summary={copies,unique:records.length,duplicateCopies:copies-records.length,
    live:records.filter(r=>r.live).length,history:records.filter(r=>!r.live).length,
    transcripts:records.filter(r=>r.files['transcript.jsonl']).length,
    files:records.reduce((n,r)=>n+Object.keys(r.files).length,0)};
  if (!execute) return {...summary,mode:'PLAN'};
  const existing=fs.existsSync(root);
  const manifest=existing ? json(path.join(root,'migration.json')) : {storeId:randomUUID(),roots,records};
  if (JSON.stringify([manifest.roots,manifest.records])!==JSON.stringify([roots,records]))
    throw Error('SOURCE_CHANGED_OR_DESTINATION_CONFLICT');
  if (fs.existsSync(pointer) && conversationRoot(roots[0])!==root) throw Error('ALREADY_BOUND');
  const stage=existing ? root : root+'.staging-'+manifest.storeId;
  if (existing) regular(root,true);
  if (!existing) {
    fs.mkdirSync(path.dirname(stage),{recursive:true,mode:0o700});
    fs.mkdirSync(stage,{mode:0o700});
  }
  for (const record of records) {
    const dest=path.join(stage,record.live?'':'history',record.name);
    for (const [relative,entry] of Object.entries(record.files)) {
      const to=path.join(dest,relative);
      if (!existing) {
        fs.mkdirSync(path.dirname(to),{recursive:true,mode:0o700});
        fs.copyFileSync(path.join(roots[entry.source],record.name,relative),to,fs.constants.COPYFILE_EXCL);
      }
      regular(to);
      if (digest(fs.readFileSync(to))!==entry.hash) throw Error('VERIFY_CONFLICT '+to);
    }
  }
  if (!existing) {
    fs.writeFileSync(path.join(stage,'migration.json'),JSON.stringify(manifest,null,2),{flag:'wx',mode:0o600,flush:true});
    fs.renameSync(stage,root);
  }
  if (activate && !fs.existsSync(pointer)) {
    if (JSON.stringify(inventory(roots).records)!==JSON.stringify(records)) throw Error('SOURCE_CHANGED');
    const temp=pointer+'.'+randomUUID();
    fs.writeFileSync(temp,JSON.stringify({root,storeId:manifest.storeId}),{flag:'wx',mode:0o600,flush:true});
    try { fs.linkSync(temp,pointer); } finally { fs.unlinkSync(temp); }
  }
  return {...summary,mode:existing?'VERIFIED_EXISTING':'IMPORTED',inserted:existing?0:records.length,
    active:conversationRoot(roots[0])===root};
}

// Supplemental export folders may have a transcript but no run metadata.
export function importTranscripts(paths,target,{execute=false}={}) {
  const root=path.resolve(target);
  regular(root,true);
  if (!json(path.join(root,'migration.json')).storeId) throw Error('INVALID_STORE');
  const pending=new Map();
  let prefixes=0;
  for (const file of paths) {
    regular(file);
    const bytes=fs.readFileSync(file);
    const turns=bytes.toString().trim().split(/\r?\n/u).map(line=>JSON.parse(line));
    const runId=turns[0].runId;
    if (!/^plain_[0-9a-f-]{36}$/u.test(runId) || turns.some(t=>t.runId!==runId)) throw Error('INVALID_LEGACY_ID');
    const name='plain-worker-'+runId;
    const dest=path.join(root,'history',name);
    const current=[path.join(root,name),dest].find(dir=>fs.existsSync(dir));
    if (current || pending.has(runId)) {
      const prior=current ? fs.readFileSync(path.join(current,'transcript.jsonl')) : pending.get(runId).bytes;
      if (!prior.subarray(0,bytes.length).equals(bytes)) throw Error('TRANSCRIPT_CONFLICT '+runId);
      if (prior.length!==bytes.length) prefixes++;
      continue;
    }
    const metadata=path.join(path.dirname(file),'run.json');
    const files=new Map([['transcript.jsonl',bytes]]);
    if (fs.existsSync(metadata)) {
      regular(metadata);
      if (json(metadata).runId!==runId) throw Error('RUN_ID_MISMATCH');
      files.set('run.json',fs.readFileSync(metadata));
    }
    const provenance={transcriptOnly:!files.has('run.json'),source:path.basename(path.dirname(file)),
      transcriptSha256:digest(bytes)};
    files.set('legacy-source.json',Buffer.from(JSON.stringify(provenance)));
    pending.set(runId,{dest,bytes,files});
  }
  if (execute) for (const {dest,files} of pending.values()) {
    const staging=path.join(root,'.import-'+randomUUID());
    fs.mkdirSync(staging,{mode:0o700});
    for (const [name,data] of files) {
      const filename=path.join(staging,name);
      fs.writeFileSync(filename,data,{flag:'wx',mode:0o600,flush:true});
      if (!data.equals(fs.readFileSync(filename))) throw Error('COPY_FAILED');
    }
    fs.mkdirSync(path.dirname(dest),{recursive:true,mode:0o700});
    fs.renameSync(staging,dest);
  }
  return {sources:paths.length,prefixes,additional:pending.size,inserted:execute?pending.size:0};
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const [sourceFile,target,...flags]=process.argv.slice(2);
  if (!sourceFile || !target || flags.some(x=>!['--execute','--activate','--transcripts'].includes(x))) throw Error('Expected sources.txt destination [--execute] [--activate|--transcripts]');
  const sources=fs.readFileSync(sourceFile,'utf8').trim().split(/\r?\n/u);
  const action=flags.includes('--transcripts')?importTranscripts:migrate;
  console.log(JSON.stringify(action(sources,target,{execute:flags.includes('--execute'),activate:flags.includes('--activate')})));
}
