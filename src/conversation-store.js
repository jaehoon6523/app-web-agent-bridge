import path from 'node:path';
import {readFileSync,statSync} from 'node:fs';
import {readFile,readdir,lstat} from 'node:fs/promises';
import {conversationLibrary,conversationView,assignProject} from './conversation-library.js';

export const runFolder = /^plain-(worker-(plain_[a-f0-9-]{36})|query-(query_[a-f0-9-]{36}))$/u;
export function folderId(name) {
  const match = runFolder.exec(name);
  return match?.[2] ?? match?.[3];
}

// The pointer belongs to this controller, never to every process on the machine.
export function conversationRoot(controller) {
  let data;
  try { data = readFileSync(path.join(controller,'conversation-store.json'),'utf8'); }
  catch (error) { if (error.code === 'ENOENT') return controller; throw error; }
  const {root,storeId} = JSON.parse(data);
  if (!path.isAbsolute(root) || !storeId || !statSync(root).isDirectory()
    || JSON.parse(readFileSync(path.join(root,'migration.json'),'utf8')).storeId !== storeId)
    throw new Error('CONVERSATION_STORE_UNAVAILABLE');
  return root;
}

async function folders(root) {
  const found = new Map();
  for (const archived of [false,true]) {
    const dir = archived ? path.join(root,'history') : root;
    let entries;
    try {
      const info = await lstat(dir);
      if (!info.isDirectory()) throw new Error('INVALID_CONVERSATION_ROOT');
      entries = await readdir(dir,{withFileTypes:true});
    } catch (error) { if (error.code === 'ENOENT') continue; throw error; }
    for (const entry of entries) {
      const runId = folderId(entry.name);
      if (!entry.isDirectory() || !runId) continue;
      if (found.has(runId)) throw new Error('CONVERSATION_ID_CONFLICT');
      found.set(runId,{dir:path.join(dir,entry.name),archived});
    }
  }
  return found;
}

async function readRecord(dir,file) {
  const name=path.join(dir,file);
  if (!(await lstat(name)).isFile()) throw new Error('INVALID_CONVERSATION_FILE');
  return readFile(name,'utf8');
}

export async function readConversation(root,runId) {
  const entries=await folders(root);
  if (runId === undefined) return {runs:Array.from(entries,([id,{archived}])=>({runId:id,archived}))};
  return readEntry(runId,entries.get(runId));
}

async function readEntry(runId,entry) {
  if (!entry) return null;
  const legacy=entry.archived ? await readRecord(entry.dir,'legacy-source.json').then(JSON.parse).catch(error=>{
    if (error.code==='ENOENT') return null;
    throw error;
  }) : null;
  const run=legacy?.transcriptOnly ? null : JSON.parse(await readRecord(entry.dir,'run.json'));
  if (run!==null && run.runId!==runId) throw new Error('CONVERSATION_ID_MISMATCH');
  const text=await readRecord(entry.dir,'transcript.jsonl').catch(error=>{
    if (error.code==='ENOENT') return null;
    throw error;
  });
  if (!run && !text) throw new Error('MISSING_CONVERSATION');
  return {runId,archived:entry.archived,legacy,run,transcript:text===null ? null :
    text.split(/\r?\n/u).filter(line=>line.trim()).map(line=>JSON.parse(line))};
}

export function registerConversationRoutes(app,requireDashboardRead,root,requireMutation) {
  app.post('/api/conversations/search',requireDashboardRead,async(req,res)=>{
    res.set('Cache-Control','no-store');
    const query=req.body?.query ?? '';
    if (typeof query!=='string' || query.length>500) return res.status(400).json({code:'INVALID_SEARCH'});
    try { return res.json(await conversationLibrary(root,await folders(root),readEntry,query)); }
    catch { return res.status(503).json({code:'CONVERSATION_SEARCH_FAILED'}); }
  });
  if (requireMutation) app.post('/api/conversations/project',requireMutation,async(req,res)=>{
    res.set('Cache-Control','no-store');
    const {runId,project}=req.body ?? {};
    if (typeof project!=='string' || project.length>1024 || /[\x00-\x1f]/u.test(project))
      return res.status(400).json({code:'INVALID_PROJECT'});
    try {
      if (!(await folders(root)).has(runId)) return res.status(404).json({code:'CONVERSATION_NOT_FOUND'});
      await assignProject(root,runId,project.trim());
      return res.json({runId,project:project.trim()});
    } catch { return res.status(503).json({code:'PROJECT_SAVE_FAILED'}); }
  });
  app.get('/api/conversations',requireDashboardRead,async(req,res)=>{
    res.set('Cache-Control','no-store');
    try {
      const result=await readConversation(root,req.query.runId);
      if (!result) return res.status(404).json({code:'CONVERSATION_NOT_FOUND'});
      return res.json(req.query.view==='reader' && 'runId' in result ? conversationView(result) : result);
    } catch { return res.status(503).json({code:'CONVERSATION_READ_FAILED'}); }
  });
}
