// Offline differential check. No browser, network, dispatch, or ledger writes.
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
// Keep the original failure reproducer pinned to the 0.2.131 implementation.
const read = p => typeof p === 'string' ? execFileSync('git',['show','9ed6fb6:'+p],{encoding:'utf8',windowsHide:true}) : fs.readFileSync(p,'utf8');
const evidence = name => JSON.parse(read(new URL('H04-F02-cross-'+name+'.json',import.meta.url)));
const run=evidence('request'), info=evidence('diagnostics').promptInspection;
function extract(path,start,end) {
  const s=read(path), i=s.indexOf(start), j=s.indexOf(end,i);
  assert.ok(i>=0 && j>i,path);
  return s.slice(i,j);
}
const sandbox=vm.createContext({crypto:webcrypto, TextEncoder});
const load=s=>vm.runInContext(s,sandbox);
load('globalThis.root=globalThis');
const rolePrompt=load('('+extract('src/orchestration/plain-sequential-query.js','function rolePrompt(', 'async function persistSubmissionFailure')+')');
const adapter=extract('extension/runtime/providers/chatgpt-page.js','const expectedText = text.replace(', 'const readPrompt =');
const composer=load('(text=>{'+adapter+'return expectedText;})');
load(read('extension/runtime/response-text.js'));
const match=load('('+extract('extension/content.js','function matchedPlainUserText(', 'function isExpectedUser(')+')');
const {verifyPromptBody,utf8Fingerprint}=sandbox.WebBridgeResponseText;
const raw=rolePrompt(run,'CRITIC'), lf=composer(raw);
const fp=async s=>({...await utf8Fingerprint(s)});
assert.deepEqual(await fp(raw),info.expected);
const provider={provider:'CHATGPT_WEB',utf8Fingerprint};
const rows=[];
async function check(caseId,wanted,seen,shouldPass,copy=null) {
  const id='fixture';
  const message={id,identity:{id,kind:'PROVIDER_STABLE'},text:seen,element:{textContent:seen,innerText:seen,childNodes:[{nodeType:3,textContent:seen}]}};
  const direct=!!match(message,{plainText:wanted,runId:'query_fixture'});
  const proof=copy===null?null:{status:'CAPTURED',userMessageId:id,...await fp(copy)};
  const recovery=await verifyPromptBody(message,await fp(wanted),provider,proof).then(r=>r.source,e=>e.code);
  assert.equal(direct,shouldPass);
  assert.equal(recovery,shouldPass?'MESSAGE_SNAPSHOT':'QUERY_RECOVERY_BODY_MISMATCH');
  rows.push({caseId,direct,recovery});
}
await check('original exact',raw,raw,true);
await check('composer text, lossless DOM',raw,lf,false);
await check('composer text, simulated exact original copy',raw,lf,false,raw);
await check('LF reference and lossless DOM',lf,lf,true);
await check('single LF removed',lf,lf.replace('\n',''),false);
await check('single CRLF only','a\r\nb',composer('a\r\nb'),false);
const count=s=>(s.match(/\r\n/g)||[]).length;
const input=read(new URL('H04-F02-Critic-input.txt',import.meta.url));
assert.ok(run.evidence.startsWith('Fixed review material:\n'+input+'\n\nCritic independent response:'));
assert.equal(count(input),1310);
assert.equal(count(raw),count(input));
const judge=rolePrompt({...run,roles:{CRITIC:{response:'fixture'}}},'JUDGE');
await check('Judge with synthetic Critic response',judge,composer(judge),false);
const noBreaks=lf.replaceAll('\n','');
console.log(JSON.stringify({original:await fp(raw),composer:await fp(lf),observed:info.body,
  crlf:{original:count(raw),fixedInput:count(input),evidence:count(run.evidence),question:count(run.question)},
  lfCount:lf.split('\n').length-1,withoutBreaks:await fp(noBreaks),rows},null,2));
