// Read only the two fixed local ledgers. All page and copy observations below are simulated.
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import {loadConfig} from "../../src/config.js";
import {conversationRoot} from "../../src/conversation-store.js";
import {queryFingerprint,queryWireText,sha256} from "../../src/orchestration/query-response-receipt.js";
import "../../extension/runtime/response-text.js";

const {verifyPromptBody,utf8Fingerprint,confirmSubmittedCopy,copiedPrompt}=globalThis.WebBridgeResponseText;
const provider={provider:"CHATGPT_WEB",utf8Fingerprint};
const baseline=JSON.parse(fs.readFileSync(new URL("H04-F02-0132-before.json",import.meta.url)));
const root=conversationRoot(path.dirname(loadConfig().persistence.databasePath));
const results=[];
for (const [index,meta] of baseline.runs.entries()) {
  const read=()=>fs.readFileSync(path.join(root,"plain-query-"+meta.id,"run.json"));
  assert.equal(sha256(read()),meta.ledger);
  const role=JSON.parse(read()).roles.CRITIC;
  assert.equal(role.turnId,meta.turn);
  const raw=role.text,wire=queryWireText(raw,provider.provider);
  const target=queryFingerprint(raw,provider.provider);
  assert.equal(sha256(raw),meta.sha);
  assert.equal(target.utf8Bytes,index ? 133741 : 71089);
  assert.equal(target.sha256,index ? "9d5c2944601d6f549727b6a2ee1073317957977d81e9c5dc3387229d023bfb38" : meta.sha);
  assert.equal(queryWireText(wire),wire);
  const rendered=index ? wire.replaceAll("\n","") : wire.replace(/\x60([^\x60\r\n]+)\x60/gu,"$1");
  const el={textContent:rendered,innerText:rendered,childNodes:[{nodeType:3,textContent:rendered}]};
  const user={id:"fixture",identity:{kind:"PROVIDER_STABLE",id:"fixture"},element:el,text:rendered};
  const attempt=proof=>verifyPromptBody(user,target,provider,proof);
  const challenge=await attempt().catch(e=>e);
  assert.equal(challenge.code,"QUERY_PROMPT_COPY_REQUIRED");
  const proof={status:"CAPTURED",userMessageId:user.id,...await utf8Fingerprint(wire),witnessSha256:challenge.witnessSha256};
  assert.equal((await attempt(proof)).source,"PROVIDER_USER_COPY");
  for(const patch of [{userMessageId:"other"},{...await utf8Fingerprint(wire+" ")},{utf8Bytes:wire.length-1},{status:"UNAVAILABLE"}]){
    await assert.rejects(attempt({...proof,...patch}),{code:"QUERY_RECOVERY_BODY_MISMATCH"});
  }
  if(index) await assert.rejects(attempt({...proof,...await utf8Fingerprint(raw)}),{code:"QUERY_RECOVERY_BODY_MISMATCH"});
  const expected={runId:meta.id,controllerMessageId:role.turnId,plainText:wire,composerEvidence:{composerBodyMatches:true}};
  globalThis.location={href:"https://chatgpt.com/c/fixture"};
  globalThis.chrome={runtime:{sendMessage:async m=>{assert.equal(m.type,"agent.captureQueryPrompt");return proof;}}};
  assert.equal(await confirmSubmittedCopy(user,expected,provider,"fixture"),true);
  assert.equal(copiedPrompt(user,expected).text,wire);
  el.textContent+="!";
  assert.equal(copiedPrompt(user,expected),null);
  await assert.rejects(attempt(proof),{code:"QUERY_RECOVERY_BODY_MISMATCH"});
  assert.equal(sha256(read()),meta.ledger);
  results.push({run:meta.id,originalBytes:meta.bytes,wire:target,syntheticRenderedBytes:Buffer.byteLength(rendered),verified:true});
}
console.log(JSON.stringify({mode:"offline, real prompts and synthetic rendering/copy",results},null,2));
