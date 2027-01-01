import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { loadConfig } from '../../src/config.js';
import { conversationRoot } from '../../src/conversation-store.js';
import { queryFingerprint } from '../../src/orchestration/query-response-receipt.js';
import { promptApprovals } from '../../src/orchestration/query-prompt-review.js';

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
const journal = path.join(dir, 'H04-F02-0133-continue.jsonl');
const record = (stage, fields={}) => {
  const entry = { at:new Date().toISOString(), stage, buildId, runId, requestId, turnId, ...fields };
  fs.appendFileSync(journal, JSON.stringify(entry)+'\n', 'utf8');
  console.log(JSON.stringify(entry));
};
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
if (mode==='offline') {
  const {summary}=await local(); record('OFFLINE_LEDGER',summary);
} else if (mode==='check' || mode==='resume' || mode==='poll') {
  const {run,events,summary}=await local();
  const health=await api('/api/health');
  assert.equal(health.status,200); assert.equal(health.data.release?.serverVersion,'0.2.133');
  assert.equal(health.data.release?.extensionVersion,'0.2.133');
  assert.equal(health.data.release?.extensionBuildId,buildId); assert.equal(health.data.release?.runtimeReady,true);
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
  if (mode==='resume') {
    const prior=fs.existsSync(journal) ? fs.readFileSync(journal,'utf8').split('\n').filter(Boolean).map(JSON.parse) : [];
    assert.ok(!prior.some(e=>e.stage==='RESUME_INTENT'),'Resume already intended. Poll only.');
    assert.equal(run.status,'RECOVERY_REQUIRED'); assert.equal(summary.criticState,'SUBMITTING');
    assert.equal(summary.recovery,'QUERY_PROMPT_REVIEW_APPROVED'); assert.equal(summary.judgeState,'NOT_STARTED');
    assert.equal(summary.responseStored,false); assert.equal(summary.criticSendAttempts,1);
    assert.equal(summary.judgeSendAttempts,0); assert.equal(summary.approvalApplied,0);
    assert.ok(tab?.runtimeVersion==='0.2.133' && tab.ready && tab.busy===false && tab.generating===false);
    assert.equal(sha(tab.url),'ad2f6b78890560449666dd4ad9a92ac6929f339ac53f018b9ceb3448f7eca9f4');
    const inspection=await api('/api/message-dom-inspection?'+new URLSearchParams({runId,controllerMessageId:turnId,conversationUrl:tab.url}));
    assert.equal(inspection.status,200); assert.equal(inspection.data.result,'FOUND');
    assert.equal(inspection.data.userMessageId,userId); assert.ok(inspection.data.adjacentAssistantMessageId);
    record('RESUME_INTENT',{...info,userMessageId:userId,adjacentAssistantPresent:true,
      pairSha256:sha(JSON.stringify([inspection.data.userMessageId,inspection.data.adjacentAssistantMessageId])),
      endpoint:'/api/plain-sequential-query/:runId/resume',provider:'CHATGPT_WEB'});
    try {
      const result=await api('/api/plain-sequential-query/'+runId+'/resume',{provider:'CHATGPT_WEB'});
      record('RESUME_HTTP',{status:result.status,returnedRunId:result.data.run?.runId ?? null,
        returnedRequestId:result.data.run?.requestId ?? null,code:result.data.code ?? null});
    } catch (error) { record('RESUME_TRANSPORT_UNCERTAIN',{code:error.code ?? error.name}); }
  } else record(mode==='check'?'CHECK':'POLL',info);
} else throw new Error('Use offline, check, resume or poll');
