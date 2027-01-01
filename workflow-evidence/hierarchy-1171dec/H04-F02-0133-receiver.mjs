import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {loadConfig} from '../../src/config.js';
import {conversationRoot} from '../../src/conversation-store.js';
import {queryFingerprint} from '../../src/orchestration/query-response-receipt.js';
import {promptApprovals} from '../../src/orchestration/query-prompt-review.js';
const c=loadConfig(), root=conversationRoot(path.dirname(c.persistence.databasePath));
const folder=path.join(root,'plain-query-query_749b39a9-0fb0-4934-a4d6-3a8c5959c3ff');
const run=JSON.parse(fs.readFileSync(path.join(folder,'run.json')));
const events=fs.readFileSync(path.join(folder,'transcript.jsonl'),'utf8').trim().split('\n').map(JSON.parse);
const b=run.roles.CRITIC.binding;
const h=s=>createHash('sha256').update(s??'').digest('hex');
async function api(route,body){
 const r=await fetch(new URL(route,c.baseUrl),{method:body?'POST':'GET',headers:{
 authorization:'Bearer '+c.dashboard.token,...(body?{'content-type':'application/json',origin:new URL(c.baseUrl).origin}:{})},
 ...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(30000)});
 return {status:r.status,data:await r.json().catch(()=>({}))};
}
const s=await api('/api/selector-diagnostics');
const matching=s.data.tabs?.filter(t=>h(t.url)==='ad2f6b78890560449666dd4ad9a92ac6929f339ac53f018b9ceb3448f7eca9f4')??[];
const inspection=matching.length===1 ? await api('/api/message-dom-inspection?'+new URLSearchParams({runId:run.runId,
 controllerMessageId:run.roles.CRITIC.turnId,conversationUrl:matching[0].url})) : {status:null,data:{}};
const role=run.roles.CRITIC, approvals=await promptApprovals(root,run,role);
const report={at:new Date().toISOString(),runId:run.runId,requestId:run.requestId,turnId:role.turnId,
 status:run.status,criticState:role.state,judgeState:run.roles.JUDGE.state,
 review:{id:role.promptReview?.id,status:role.promptReview?.status,scope:role.promptReview?.scope},
 sourceDerivedExpectedWire:queryFingerprint(role.text,run.provider),
 sourceDerivedApplicableApprovals:approvals.map(a=>({reviewId:a.reviewId,scope:a.scope,sha256:a.sha256,utf8Bytes:a.utf8Bytes})),
 diagnostics:role.recoveryDiagnostics ?? null,
 events:events.slice(-4).map(e=>({event:e.event,role:e.role,turnId:e.turnId,at:e.at})),
 boundTab:b.tabId,documentSha256:h(b.documentId),
 routeSha256:h(b.conversationUrl),selectorStatus:s.status,tabCount:s.data.tabs?.length,
 matching:matching.map(t=>({id:t.tabId,documentSha256:h(t.documentId),routeSha256:h(t.url),ready:t.ready})),
 inspection:{status:inspection.status,code:inspection.data.code,result:inspection.data.result,
 userMessageId:inspection.data.userMessageId,adjacentAssistantMessageId:inspection.data.adjacentAssistantMessageId,
 body:inspection.data.body ? {sha256:inspection.data.body.sha256,utf8Bytes:inspection.data.body.utf8Bytes} : null}};
if(process.argv.includes('--save')) {
 const output=new URL('./H04-F02-0133-postflight.json',import.meta.url);
 fs.writeFileSync(output,JSON.stringify(report,null,2)+'\n',{flag:'wx'});
}
console.log(JSON.stringify(report));
if(process.argv.includes('--restore-existing')){
 const r=await api('/api/selector-diagnostics/restore-review-tab-receiver',{tabId:b.tabId});
 console.log(JSON.stringify({stage:'RESTORE_EXISTING_RECEIVER',status:r.status,code:r.data.code,
 matching:r.data.tabs?.filter(t=>t.tabId===b.tabId).map(t=>({id:t.tabId,documentSha256:h(t.documentId),ready:t.ready}))??[]}));
}
