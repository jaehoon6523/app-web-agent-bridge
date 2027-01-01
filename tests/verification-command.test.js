import assert from 'node:assert/strict';
import test, {before,after} from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {verificationPlan,verificationCatalog} from '../scripts/verification-plan.mjs';
import {nativeExtensionSteps} from '../scripts/native-extension-contract.js';

import {createSourceCheckout,linkDependencies,unlinkDependencies} from './helpers/source-checkout.mjs';
import {beginTestEvidenceRun} from './helpers/failure-evidence.mjs';
const repository = fileURLToPath(new URL('../',import.meta.url));
const run = promisify(execFile);
const contexts = new WeakMap();
// The parent must allow the controlled CLI to close and record its evidence.
const commandTimeoutMs = 60_000;
// Exercise the direct Node dispatch on every host, while keeping OS policy
// changes local to this contract-test process.
function controlledPlan() {
  verificationCatalog.find(stage => stage.id === 'windows-focused').os = undefined;
  // Exercise Windows' generated direct-Node groups on every test host. Keep
  // process.platform intact: this models the plan, not a Windows OS runtime.
  if (process.platform !== 'win32') {
    const groups=verificationPlan({platform:'win32'}).filter(stage=>/^discovery(?:-serial|-[234])?$/u.test(stage.id));
    const index=verificationCatalog.findIndex(stage=>stage.id==='discovery');
    verificationCatalog.splice(index,1,...groups);
  }
}
controlledPlan();
const scenarios = [];
function verificationTest(scenarioId, name, body) {
  scenarios.push({scenarioId,name,body});
}
let evidenceRun, suiteRoot, checkout, snapshot, originalContent;
function setupVerificationSuite() {
  evidenceRun = beginTestEvidenceRun(repository,'verification-command');
  const setup = evidenceRun.record.setup = {plannedScenarios:[...plannedScenarios],status:'RUNNING',startedAt:new Date().toISOString()}; evidenceRun.save();
  try {
    suiteRoot = fs.mkdtempSync(path.join(os.tmpdir(),'bridge-verification-command-'));
    checkout = path.join(suiteRoot,'checkout');
    snapshot = createSourceCheckout(repository,checkout); linkDependencies(repository,checkout);
    originalContent = fs.readFileSync(path.join(checkout,'extension/content.js'));
    Object.assign(setup,{status:'PASS',checkout,snapshot});
  } catch (error) {
    setup.status = 'FAIL'; evidenceRun.record.failure = {message:error.message,stack:error.stack,
      ...(error.diagnostic ? {diagnostic:error.diagnostic} : {})}; throw error;
  } finally { setup.finishedAt = new Date().toISOString(); evidenceRun.save(); }
}
function cleanupVerificationSuite() {
  if (!evidenceRun) return;
  try {
    if (checkout) unlinkDependencies(checkout);
    if (suiteRoot) fs.rmSync(suiteRoot,{recursive:true,force:true});
  }
  catch (error) { evidenceRun.record.cleanupErrors.push(error.message); throw error; }
  finally { evidenceRun.close(); }
}
function registerScenario({scenarioId,name,body}) {
  test(name,{timeout:commandTimeoutMs + 10_000},async t => {
    const evidence = evidenceRun.scenario(scenarioId); contexts.set(t,evidence);
    evidence.record.snapshot = snapshot; evidence.save();
    t.after(() => { try { evidence.cleanup?.(); } finally { evidence.close(); } });
    try { await body(t); contexts.get(t)?.finish(null); }
    catch (error) { contexts.get(t)?.finish(error); t.diagnostic('Failure evidence: '+contexts.get(t)?.directory); throw error; }
  });
}
async function execute(t, mode) {
  const root = fs.mkdtempSync(path.join(suiteRoot,mode+'-'));
  const evidence = contexts.get(t);
  evidence.cleanup = () => {
    evidence.preserve(checkout);
    for (const name of ['latest-verification.json','latest-verification.log']) evidence.copy(path.join(root,name),name);
    if (evidence.record.status === 'FAIL') {
      const runs = path.join(root,'verification-runs');
      if (fs.existsSync(runs)) for (const id of fs.readdirSync(runs)) {
        evidence.copy(path.join(runs,id,'resource-diagnostics'),path.join('diagnostics',id));
      }
    }
    const errors = [];
    for (const clean of [() => fs.writeFileSync(path.join(checkout,'extension/content.js'),originalContent),
      () => fs.rmSync(root,{recursive:true,force:true})]) {
      try { clean(); } catch (error) { evidence.record.cleanupErrors.push(error.message); errors.push(error); }
    }
    if (errors.length) throw new AggregateError(errors,'Verification scenario cleanup failed');
  };
  fs.rmSync(path.join(checkout,'.agent-controller'),{recursive:true,force:true});
  const command = path.join(checkout,'scripts/verify-all.mjs');
  const peer = path.join(root,'npm-peer.cjs');
  fs.writeFileSync(peer, `const fs=require('node:fs'),path=require('node:path');
    const stageOutput=process.env.BRIDGE_VERIFICATION_OUTPUT;
    const root=fs.existsSync(path.join(stageOutput,'latest-verification.json'))?stageOutput:path.resolve(stageOutput,'../../..');
    const parent=JSON.parse(fs.readFileSync(path.join(root,'latest-verification.json')));
    const spec=parent.stages.find(s=>process.env.BRIDGE_VERIFICATION_RUN_ID===parent.runId+'-'+s.id);
    const stage=spec.command || spec.id;
    // Match verification-identity.mjs. The parent owns the full before/after manifests.
    const {head,sourceSha256}=parent.source;
    const binding={verificationRunId:process.env.BRIDGE_VERIFICATION_RUN_ID,
      source:{head,sourceSha256},sourceAfter:{head,sourceSha256},candidateUnchanged:true};
    console.log('peer '+stage);
    if (${JSON.stringify(mode)} === 'large') process.stdout.write('x'.repeat(500000)+'\\n');
    if(stage==='verify:spec') {
      if(${JSON.stringify(mode)}!=='missing') {
        fs.writeFileSync(path.join(stageOutput,'spec-result.json'),JSON.stringify({schemaVersion:1,
          runId:binding.verificationRunId,source:binding.source,sourceAfter:binding.sourceAfter,
          status:'PASS',exitCode:0,errors:[],finishedAt:new Date().toISOString()}));
        if(${JSON.stringify(mode)}!=='missing-spec') fs.writeFileSync(path.join(stageOutput,'latest-test-result.json'),
          JSON.stringify({...binding,status:'PASS',terminal:true,scheduled:spec.expectedFiles,
            results:spec.expectedFiles.map(file=>({file,pass:true,summary:{completed:true}}))}));
      }
      return;
    }
    if (${JSON.stringify(mode)} !== 'missing' || stage==='verify:browser-install') {
      const uf=stage==='test:e2e:ci',native=stage==='test:extension:native',browser=stage==='verify:browser-install';
      const receiptRoot=(native||browser)?root:spec.isolatedGateOutput?process.env.BRIDGE_TEST_GATE_OUTPUT:path.join(process.cwd(),'.agent-controller');
      const target=path.join(receiptRoot,browser?'latest-browser-preparation.json':uf?'ui-qa/e2e-summary.json':native?'latest-native-extension.json':'latest-test-result.json');
      fs.mkdirSync(path.dirname(target),{recursive:true});
      const ids=${JSON.stringify(nativeExtensionSteps)};
      fs.writeFileSync(target,JSON.stringify(browser?{...binding,status:'PASS',version:'controlled-peer',executable:process.execPath}:native?{...binding,nativeExtension:true,completed:true,status:${JSON.stringify(mode)}==='native-unavailable'?'UNVERIFIED':'PASS',
        steps:ids.filter(id=>${JSON.stringify(mode)}!=='missing-window-boundary'||id!=='window-resize').map(id=>({id,pass:true}))}:uf?{...binding,scheduledProfiles:spec.expectedProfiles,profileResults:spec.expectedProfiles.map(id=>({id,outcome:'PROFILE_PASS'})),fullRunnablePassed:spec.expectedProfiles.length,scope:'FULL SUITE',failed:0,unexpectedSkips:0,continuationBlocked:${JSON.stringify(mode)}==='blocked-e2e'?1:0}:
        {...binding,status:'PASS',terminal:true,scheduled:spec.expectedFiles||['peer'],results:(spec.expectedFiles||['peer']).map(file=>({file,pass:true,summary:{completed:true}}))}));
      if(stage==='test:tab-ux-browser' && ${JSON.stringify(mode)}!=='missing-gui') fs.writeFileSync(path.join(root,'tab-ux-browser-latest.json'),
        JSON.stringify({...binding,exitCode:0,browserVersion:'controlled-peer',scheduledScenarios:spec.expectedScenarios,scenarioResults:spec.expectedScenarios.map(id=>({id,status:'PASS'})),assertions:spec.expectedScenarios.map(scenarioId=>({scenarioId,status:'PASS'}))}));
    }
    if (${JSON.stringify(mode)} === 'source-changed' && stage==='lint') fs.appendFileSync(path.join(process.cwd(),'extension/content.js'),'\\n// changed during verification\\n');
    if (${JSON.stringify(mode)} === 'first-fails' && stage==='lint') process.exitCode=7;
    if (${JSON.stringify(mode)} === 'native-unavailable' && stage==='test:extension:native') process.exitCode=2;
  `);
  // npm_execpath controls npm stages only. Route direct Node commands at
  // dispatch, including discovery groups generated after catalog setup.
  // Keep the real plan and expectedFiles intact; no checkout bytes change.
  const preload = path.join(root,'controlled-dispatch.mjs');
  fs.writeFileSync(preload,`import {ChildProcess} from 'node:child_process';
    import {verificationCatalog,verificationPlan} from ${JSON.stringify(pathToFileURL(path.join(checkout,'scripts/verification-plan.mjs')).href)};
    (${controlledPlan.toString()})();
    const spawn=ChildProcess.prototype.spawn;
    ChildProcess.prototype.spawn=function(options) {
      if (options.file===process.execPath && options.args[1]==='scripts/run-tests.mjs')
        options={...options,args:[options.args[0],${JSON.stringify(peer)},'run','controlled-node',...options.args.slice(1)]};
      return spawn.call(this,options);
    };`);
  try {
    await evidence.command(process.execPath,['--import',pathToFileURL(preload).href,command],{cwd:checkout,
      env:{...process.env,npm_execpath:peer,BRIDGE_VERIFICATION_OUTPUT:root},signal:t.signal,timeout:commandTimeoutMs,maxBuffer:16*1024*1024},run);
  } catch (error) {
    if (typeof error.code !== 'number') throw error;
  }
  const closed = evidence.record.commands.at(-1);
  assert.equal(closed.timedOut,false);
  assert.deepEqual(closed.stdout.match(/^peer discovery(?:-serial|-[234])?$/gmu),
    ['discovery-serial','discovery','discovery-2','discovery-3','discovery-4'].map(id=>'peer '+id));
  assert.doesNotMatch(closed.stdout,/^FILE tests[\\/]/mu);
  assert.match(closed.stdout,/^peer windows-focused$/mu);
  const code = closed.exitCode, signal = closed.signal;
  const result=JSON.parse(fs.readFileSync(path.join(root,'latest-verification.json'),'utf8'));
  const log=fs.readFileSync(path.join(root,'latest-verification.log'),'utf8');
  assert.equal(signal,null);
  assert.equal(result.logBytes,Buffer.byteLength(log));
  assert.equal(result.expectedLogBytes,result.logBytes);
  assert.equal(result.stages.length,verificationPlan().length);
  assert.match(result.runId,/^[a-f0-9-]{36}$/u);
  assert.equal(result.source.head,result.sourceAfter.head);
  if (mode === 'source-changed') assert.notEqual(result.source.sourceSha256,result.sourceAfter.sourceSha256);
  else assert.equal(result.source.sourceSha256,result.sourceAfter.sourceSha256);
  assert.equal(result.source.sourceSha256,evidence.record.snapshot.sourceSha256);
  assert.equal((log.match(/^STAGE_RESULT /gm)||[]).length,verificationPlan().filter(s=>s.applicable).length);
  return {code,result,log};
}

verificationTest('missing','verification command rejects exit zero without fresh completion receipts', async t=>{
  const {code,result,log}=await execute(t,'missing');
  assert.equal(code,1);assert.equal(result.status,'FAIL');
  assert.ok(result.stages.some(stage=>stage.status==='FAIL'));
  assert.equal(result.stages.find(s=>s.id==='discovery').failurePhase,'EVIDENCE');
  assert.equal(result.stages.find(s=>s.id==='spec').failurePhase,'EVIDENCE');
  assert.ok(log.endsWith('VERIFICATION FAIL\n'));
});
verificationTest('missing-spec','verification command binds spec stage output and refuses exit zero without its internal proof', async t=>{
  const {code,result}=await execute(t,'missing-spec');
  assert.equal(code,1);assert.equal(result.stages.find(s=>s.id==='spec').failurePhase,'EVIDENCE');
  assert.ok(result.stages.filter(s=>s.applicable&&s.id!=='spec').every(s=>s.status==='PASS'));
  const stage=result.stages.find(s=>s.id==='spec');
  assert.equal(stage.receipt.runId,result.runId+'-spec');
  assert.equal(path.relative(result.evidenceRoot,stage.receiptPath).split(path.sep).join('/'),'spec/spec-result.json');
});
verificationTest('first-fails','verification command retains earlier failure after later successful stages', async t=>{
  const {code,result,log}=await execute(t,'first-fails');
  assert.equal(code,1);assert.equal(result.stages.find(s=>s.id==='lint').status,'FAIL');
  assert.ok(result.stages.filter(s=>s.applicable && s.id!=='lint').every(s=>s.status==='PASS'));
  assert.ok(log.endsWith('VERIFICATION FAIL\n'));
});

verificationTest('large','verification command preserves the entire large output across all stages', async t=>{
  const {code,result,log}=await execute(t,'large');
  assert.equal(code,0);assert.equal(result.status,'PASS');
  assert.ok(log.length>2500000);
  const chunks = log.match(/^x+$/gm) ?? [];
  assert.equal(chunks.length,verificationPlan().filter(s=>s.applicable).length); assert.ok(chunks.every(chunk=>chunk.length===500000));
  assert.ok(log.endsWith('VERIFICATION PASS\n'));
});
verificationTest('native-unavailable','an unavailable native extension loader cannot be reported as complete approval', async t=>{
  const {code,result,log}=await execute(t,'native-unavailable');
  assert.equal(code,2); assert.equal(result.status,'PARTIAL');
  assert.equal(result.stages.find(s=>s.id==='native').status,'NOT_RUN'); assert.ok(log.endsWith('VERIFICATION PARTIAL\n'));
});
for (const [mode,command] of [['missing-gui','test:tab-ux-browser'],['missing-window-boundary','test:extension:native'],['blocked-e2e','test:e2e:ci']])
  verificationTest(mode,`verification command rejects exit zero with ${mode} evidence`, async t=>{
    const {code,result}=await execute(t,mode);
    assert.equal(code,1); assert.equal(result.status,'FAIL');
    assert.equal(result.stages.find(stage=>stage.command===command).status,'FAIL');
  });

verificationTest('source-changed','verification refuses a source change despite five successful stage receipts', async t => {
  const {code,result,log} = await execute(t,'source-changed');
  assert.equal(code,1); assert.equal(result.status,'FAIL');
  assert.ok(result.stages.filter(s=>s.applicable).every(stage => stage.status === 'PASS'));
  assert.match(result.error,/Source changed/u); assert.ok(log.endsWith('VERIFICATION FAIL\n'));
});


// In an in-process node:test run, registering a hook may start setup immediately.
// Finish the plan before registering either hooks or tests, even for a filtered run.
const plannedScenarios = Object.freeze(scenarios.map(({scenarioId}) => scenarioId));
assert.ok(plannedScenarios.length && new Set(plannedScenarios).size === plannedScenarios.length);
before(setupVerificationSuite,{timeout:60000});
after(cleanupVerificationSuite);
for (const scenario of scenarios) registerScenario(scenario);

test('diagnostic report options require every safe report flag and preserve inherited options', () => {
  const source=fs.readFileSync(path.join(repository,'scripts/verify-all.mjs'),'utf8');
  const block=source.match(/if\(!stage\.isolatedGateOutput\) delete env\.BRIDGE_TEST_GATE_OUTPUT;\r?\n([\s\S]*?)\s*delete env\.NODE_TEST_CONTEXT;/u)?.[1];
  assert.ok(block,'inspect the actual stage environment construction');
  const configure=new Function('env','stageDirectory','process',block+'return env.NODE_OPTIONS;');
  const flags=['--report-on-fatalerror','--report-exclude-env','--report-exclude-network','--report-directory'];
  for (const missing of flags) {
    const allowedNodeEnvironmentFlags=new Set(flags.filter(flag=>flag!==missing));
    assert.equal(configure({NODE_OPTIONS:' --no-warnings '},'report path with spaces',{allowedNodeEnvironmentFlags}),'--no-warnings');
    assert.equal(configure({},'report path with spaces',{allowedNodeEnvironmentFlags}),'');
  }
  const options=configure({NODE_OPTIONS:'--no-warnings'},'report path with spaces',{allowedNodeEnvironmentFlags:new Set(flags)});
  for (const flag of flags) assert.ok(options.includes(flag),flag);
  assert.ok(options.startsWith('--no-warnings '));
  assert.ok(options.includes('--report-directory="report path with spaces"'));
});
