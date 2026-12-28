import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { loadConfig } from '../../src/config.js';
import { conversationRoot } from '../../src/conversation-store.js';
import { queryFingerprint } from '../../src/orchestration/query-response-receipt.js';
import { promptApprovals, attachReviewAnchor } from '../../src/orchestration/query-prompt-review.js';

const dir = path.dirname(fileURLToPath(import.meta.url));
const config = loadConfig();
const root = conversationRoot(path.dirname(config.persistence.databasePath));
const runId = 'query_749b39a9-0fb0-4934-a4d6-3a8c5959c3ff';
const requestId = 'ac4a324b-a64e-41f8-bd00-e212c9c4e3d6';
const turnId = 'plain_turn_212bd482-ec1a-4365-8d76-fb2e0f33b724';
const reviewId = '46440fe04a917a6f9804e8ed45b5822832bb6dae2ed78156967497c7fe41fc66';
const userId = 'e29e3170-5a2c-49a1-821e-dfa7209a7de7';
const buildId = 'build-4ec8f890ccc4d3a247ad36d27abc2b13ec0edd9954ab21ecbe2e329140f25ef8';
const sha = value => createHash('sha256').update(value).digest('hex');
const json = file => JSON.parse(fs.readFileSync(file, 'utf8'));
async function api(route, body) {
  const response = await fetch(new URL(route, config.baseUrl), {
    method:body === undefined ? 'GET' : 'POST',
    headers:{ authorization:'Bearer '+config.dashboard.token,
      ...(body === undefined ? {} : {'content-type':'application/json',origin:new URL(config.baseUrl).origin}) },
    ...(body === undefined ? {} : {body:JSON.stringify(body)}),
    signal:AbortSignal.timeout(60000),
  });
  const data = await response.json().catch(()=>({}));
  return {status:response.status, ok:response.ok, data};
}
async function local() {
  const folder = path.join(root, 'plain-query-'+runId);
  const run = json(path.join(folder,'run.json'));
  const events = fs.readFileSync(path.join(folder,'transcript.jsonl'),'utf8').split('\n').filter(Boolean).map(JSON.parse);
  assert.equal(run.runId,runId); assert.equal(run.requestId,requestId); assert.equal(run.provider,'CHATGPT_WEB');
  assert.equal(run.roles.CRITIC.turnId,turnId);
  const role = run.roles.CRITIC, review = role.promptReview;
  assert.equal(review.id,reviewId); assert.ok(['APPROVED','APPLIED'].includes(review.status)); assert.equal(review.scope,'TURN');
  const wire = fs.readFileSync(review.expectedPath), observed = fs.readFileSync(review.observedPath);
  const receipt = json(path.join(dir,'H04-F02-0133-approval.json')).approval;
  assert.equal(receipt.reviewId,reviewId); assert.equal(receipt.scope,'TURN'); assert.equal(receipt.status,'APPROVED');
  assert.equal(receipt.requestId,requestId);
  assert.deepEqual(queryFingerprint(role.text,'CHATGPT_WEB'),{sha256:sha(wire),utf8Bytes:wire.length});
  assert.equal(sha(wire),'9d5c2944601d6f549727b6a2ee1073317957977d81e9c5dc3387229d023bfb38');
  assert.equal(wire.length,133741);
  assert.equal(sha(observed),'977c2d0d047a3f4e3a2706f0698caa197b121960b65c732fc541b37c923cb571');
  assert.equal(observed.length,146930);
  assert.equal(review.expected.sha256,sha(wire)); assert.equal(review.observed.sha256,sha(observed));
  const approvals = await promptApprovals(root,run,role);
  assert.ok(approvals.some(a=>a.reviewId===reviewId && a.scope==='TURN' && a.sha256===sha(observed) && a.utf8Bytes===observed.length));
  const count = (event, name) => events.filter(e=>e.event===event && (!name || e.role===name)).length;
  const summary = {status:run.status, criticState:role.state, recovery:role.recovery,
    judgeState:run.roles.JUDGE.state, judgeTurnId:run.roles.JUDGE.turnId ?? null,
    inputSha256:run.inputSha256, originalSha256:sha(role.text), originalBytes:Buffer.byteLength(role.text),
    reviewId, scope:review.scope, reviewStatus:review.status,
    wire:{sha256:sha(wire),bytes:wire.length}, observed:{sha256:sha(observed),bytes:observed.length},
    criticSendAttempts:count('UI_SEND_ATTEMPT_CONFIRMED','CRITIC'), judgeSendAttempts:count('UI_SEND_ATTEMPT_CONFIRMED','JUDGE'),
    resumeAttempts:count('QUERY_RESPONSE_RECOVERY_ATTEMPT_STARTED','CRITIC'),
    approvalApplied:count('QUERY_PROMPT_APPROVAL_APPLIED','CRITIC'),
    criticPersisted:count('PERSISTED','CRITIC'), criticAck:count('ACK_CONFIRMED','CRITIC'),
    judgePersisted:count('PERSISTED','JUDGE'), judgeAck:count('ACK_CONFIRMED','JUDGE'),
    approvalEvents:count('QUERY_PROMPT_REVIEW_APPROVED','CRITIC'),
    responseStored:typeof role.response==='string' && role.response.length>0,
    lastEvent:events.at(-1)?.event, lastAt:events.at(-1)?.at,
    recoveryCode:role.recoveryDiagnostics?.extensionErrorCode ?? null };
  const sends = events.filter(e=>e.event==='UI_SEND_ATTEMPT_CONFIRMED' && e.role==='CRITIC' && e.turnId===turnId);
  assert.equal(sends.length,1); assert.equal(sends[0].observedUserMessageId,userId);
  assert.equal(summary.approvalEvents,1);
  return {run,events,summary};
}
const mode=process.argv[2];
assert.ok(["attach","verify","check"].includes(mode));
const version=mode==="attach"?"0.2.133":"0.2.134";
const publication=json("scripts/managed-release.json");
assert.equal(publication.version,version);
{
  const {run,events,summary}=await local();
  const health=await api('/api/health');
  assert.equal(health.status,200); assert.equal(health.data.release?.serverVersion,version);
  assert.equal(health.data.release?.extensionVersion,version);
  assert.equal(health.data.release?.extensionBuildId,publication.buildId); assert.equal(health.data.release?.runtimeReady,true);
  assert.equal(health.data.preservePendingDeliveries,true);
  const query=await api('/api/plain-sequential-query?runId='+runId);
  assert.equal(query.status,200); assert.equal(query.data.run?.requestId,requestId);
  assert.equal(query.data.run?.roles?.CRITIC?.turnId,turnId);
  assert.equal(query.data.run?.roles?.CRITIC?.promptReview?.id,reviewId);
  const selector=await api('/api/selector-diagnostics');
  assert.equal(selector.status,200);
  const candidates=selector.data.tabs?.filter(t=>sha(t.url ?? '')==='ad2f6b78890560449666dd4ad9a92ac6929f339ac53f018b9ceb3448f7eca9f4') ?? [];
  const tab=candidates.length===1 ? candidates[0] : null;
  const owners=json(path.join(dir,'H03-F02-X4-0128-preflight.json')).protected;
  const matching=owners.filter(o=>selector.data.delivery?.scopedDeliveries?.some(s=>s.runId===o.runId
    && s.sessionId===o.sessionId && s.currentDeliveryId===o.deliveryId && s.tabId===o.tabId)).length;
  assert.equal(owners.length,4); assert.equal(matching,4); assert.equal(selector.data.delivery?.scopedDeliveriesTruncated,false);
  const first=owners[0];
  const protectedRun=json(path.join(root,'plain-query-'+first.runId,'run.json'));
  const ownerReview=await api('/api/delivery-review?'+new URLSearchParams({runId:first.runId,sessionId:first.sessionId,
    currentDeliveryId:first.deliveryId,conversationUrl:protectedRun.roles.CRITIC.binding.conversationUrl}));
  const fullOwners=ownerReview.data.extension?.otherActiveDeliveries ?? [];
  const fullMatches=owners.filter(o=>fullOwners.some(s=>s.runId===o.runId && s.sessionId===o.sessionId
    && s.deliveryId===o.deliveryId && s.tabId===o.tabId && sha(s.documentId ?? '')===o.documentDigest && s.frameId===o.frame)).length;
  assert.equal(ownerReview.status,200); assert.equal(fullMatches,4);
  const info={...summary, health:{version:health.data.release.serverVersion,pid:health.data.release.serverProcessId,
    extensionVersion:health.data.release.extensionVersion,buildId:health.data.release.extensionBuildId,
    runtimeReady:true,preservePendingDeliveries:true,webConnected:health.data.webConnected},
    receiver:tab ? {tabId:tab.tabId,runtimeVersion:tab.runtimeVersion,documentSha256:sha(tab.documentId ?? ''),
      urlSha256:sha(tab.url ?? ''),ready:tab.ready,busy:tab.busy,generating:tab.generating,
      composerEmpty:tab.composerEmpty,attachmentsPresent:tab.attachmentsPresent} : null,
    protectedVisibleOwners:matching,protectedFullOwners:fullMatches};

  const receipt=name=>json(path.join(dir,'H04-F02-'+name+'.json'));
  const old=receipt("0133-approval"), inspected=receipt("0133-inspection");
  const c=run.roles.CRITIC, v=c.promptReview;
  assert.equal(old.approval.reviewId,reviewId);
  assert.equal(old.approval.approvedAt,v.approvedAt);
  assert.equal(old.approval.requestId,requestId);
  assert.equal(old.release.extensionBuildId,buildId);
  assert.equal(inspected.audit.id,reviewId);
  assert.equal(inspected.audit.unexplained,0);
  assert.deepEqual(inspected.audit.expected,v.expected);
  assert.deepEqual(inspected.audit.observed,v.observed);
  assert.equal(old.runs[1].id,runId);assert.equal(old.runs[1].turn,turnId);
  assert.equal(old.runs[1].sha,sha(c.text));
  assert.equal(summary.status,"RECOVERY_REQUIRED");
  assert.equal(summary.criticState,"SUBMITTING");
  assert.equal(summary.judgeState,"NOT_STARTED");
  assert.equal(summary.reviewStatus,"APPROVED");
  assert.equal(summary.criticAck+summary.judgeSendAttempts+summary.criticPersisted,0);
  assert.equal(selector.data.delivery.currentDeliveryId,turnId);
  assert.equal(selector.data.delivery.runId,runId);
  assert.equal(selector.data.delivery.sessionId,c.sessionId);
  assert.equal(selector.data.delivery.tabId,c.binding.tabId);
  assert.equal(selector.data.tabs.some(t=>t.busy||t.generating),false);
  assert.equal(tab?.ready,true);
  assert.equal(tab.runtimeVersion,version);
  assert.equal(selector.data.tabs.filter(t=>t.url?.startsWith('https://chatgpt.com/c/')).length,1);
  const dom=await api('/api/message-dom-inspection?'+new URLSearchParams({runId,controllerMessageId:turnId,conversationUrl:tab.url}));
  assert.equal(dom.status,200);assert.equal(dom.data.result,"FOUND");assert.equal(dom.data.userMessageId,userId);
  const anchor={route:sha(tab.url),userId,assistantId:dom.data.adjacentAssistantMessageId,
    body:{sha256:dom.data.body.sha256,utf8Bytes:dom.data.body.utf8Bytes}};
  for(const prior of [old,inspected]){
    assert.equal(prior.target.route,anchor.route);
    assert.equal(prior.pair,sha(JSON.stringify([userId,anchor.assistantId])));
    assert.deepEqual(prior.body,anchor.body);
  }
  function snapshot(){
    return [runId,old.runs[0].id].map(id=>["run.json","transcript.jsonl"].map(f=>sha(fs.readFileSync(path.join(root,"plain-query-"+id,f)))));
  }
  const ledgers=snapshot();
  if(mode==="attach")await attachReviewAnchor(root,run,c,anchor);
  else assert.deepEqual(ledgers,receipt("0134-attach").ledgers);
  const applicable=(await promptApprovals(root,run,c)).find(a=>a.reviewId===reviewId);
  assert.deepEqual(applicable.anchor,anchor);
  let verifiedReview;
  if(mode==="verify"){
    const res=await api('/api/plain-sequential-query/'+runId+'/inspect-prompt',{requestId,turnId,role:"CRITIC"});
    console.log("inspect",res.status,res.data.code,res.data.verifiedReview?.source);
    assert.equal(res.status,200);
    verifiedReview=res.data.verifiedReview;
    assert.equal(verifiedReview.reviewId,reviewId);
    assert.equal(verifiedReview.source,"APPROVED_TURN_DOM");
    assert.equal(verifiedReview.sha256,anchor.body.sha256);
    assert.equal(verifiedReview.utf8Bytes,anchor.body.utf8Bytes);
  }
  assert.deepEqual(snapshot(),ledgers);
  if(mode!=="check")fs.writeFileSync(path.join(dir,"H04-F02-0134-"+mode+".json"),JSON.stringify({
    at:new Date().toISOString(),runId,requestId,turnId,ledgers,...info,body:anchor.body,pair:old.pair,verifiedReview
  },null,2)+"\n",{flag:"wx"});
  console.log(mode,version,fullMatches,summary.criticSendAttempts,summary.judgeSendAttempts,"LEDGERS_UNCHANGED");
}
