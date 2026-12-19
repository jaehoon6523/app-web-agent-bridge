import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createDeliveryRecoveryAudit} from '../src/diagnostics/delivery-recovery-audit.js';
import {createAutomaticAgentReport,readAgentReport} from '../src/diagnostics/agent-report.js';

test('durable recovery audit and single latest diagnostic separate unknown outcome from completed disposal',async t => {
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'recovery-audit-'));
  // This directory stores audit output. It is not a Git repository to inspect.
  const report=createAutomaticAgentReport({directory:path.join(root,'diagnostics'),root,
    observeRepository:async()=>({commit:null,dirty:null})});
  t.after(async()=>{
    await report.close();
    try { await fs.rm(root,{recursive:true,force:true}); }
    catch (error) {
      if (error.code === 'EBUSY') {
        const remaining = await fs.readdir(root,{recursive:true}).catch(() => null);
        t.diagnostic(JSON.stringify({event:'recovery-audit.cleanup-busy',pid:process.pid,
          at:new Date().toISOString(),reportClosed:true,code:error.code,syscall:error.syscall,
          path:error.path,remaining,lockOwner:'UNKNOWN'}));
      }
      throw error;
    }
  });
  await report.ready;
  const audit=createDeliveryRecoveryAudit({directory:root,observe:record=>report.observeRecovery(record)});
  const input={currentDeliveryId:'delivery_618fcd37-ec59-4d1b-9151-eb437b6468e2',reason:'PRIVATE_PROMPT',conversationUrl:'https://chatgpt.com/?secret=PRIVATE_KEY',pageStateUnconfirmedConfirmed:true,terminalDiscardConfirmed:true};
  for(const phase of ['STARTED','FAILED','STARTED','COMPLETED']) await audit({phase,input,code:'CONFIRM_FAILED'});
  const bytes=await fs.readFile(path.join(root,'events.jsonl'),'utf8');
  assert.equal(JSON.parse(bytes.trim().split('\n').at(-1)).pageStateUnconfirmedConfirmed,true);
  assert.equal(bytes.trim().split('\n').length,4);assert.doesNotMatch(bytes,/PRIVATE|chatgpt/u);
  await report.observeDelivery({server:{status:'MATCHED',records:[]},extension:{discardConfirmed:true}});
  await report.close();
  const latest=readAgentReport(path.join(root,'diagnostics'));
  assert.equal(latest.deliveryRecovery.phase,'COMPLETED');assert.equal(latest.deliveryRecovery.resultStatus,'COMPLETION_RESPONSE_UNCONFIRMED');
  assert.equal(latest.deliveryRecovery.disposalStatus,'BOTH_DISCARDED');assert.equal(latest.deliveryReview.discardConfirmed,true);
});
test('audit storage failure reports a safe failure and fails closed',async t => {
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'recovery-audit-fail-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const file=path.join(root,'file');await fs.writeFile(file,'occupied');const records=[];
  const audit=createDeliveryRecoveryAudit({directory:file,observe:async record=>records.push(record)});
  await assert.rejects(audit({phase:'STARTED',input:{}}),{code:'DELIVERY_AUDIT_WRITE_FAILED'});
  assert.equal(records[0].phase,'FAILED');assert.equal(records[0].disposalStatus,'UNVERIFIED');
});
