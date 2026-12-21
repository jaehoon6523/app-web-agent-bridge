import assert from "node:assert/strict";
import test from "node:test";
import { createAgentSessionRecord } from "../src/domain/contracts.js";
import { SessionProvider } from "../src/domain/vocabulary.js";
import { defaultWebConversationProviderRegistry as server } from "../src/runtime/web/provider-registry.js";
import { defaultWebTargetProviderRegistry as target } from "../extension/runtime/provider-target.js";
import { LiveDiscussionComposition } from "../src/orchestration/live-discussion-composition.js";
import { SqliteStore } from "../src/persistence/sqlite-store.js";
import { createDiscussionRunPolicy } from "../src/domain/run-policy.js";

function record(provider,actor="CHATGPT_WEB_AGENT"){
  return createAgentSessionRecord({sessionId:"s",runId:"r",actor,provider,externalSessionId:null,
    externalLocator:null,status:"CREATING",activeTurnId:null,lastCompletedTurnId:null,lastObservedAt:null,version:1});
}
test("domain accepts catalog web sessions, rejects unknown and crossing actor kinds",()=>{
  for(const spec of server.list()){
    assert.equal(record(spec.provider).provider,spec.provider);
    assert.throws(()=>record(spec.provider,"CODEX_AGENT"),{code:"ACTOR_PROVIDER_MISMATCH"});
  }
  assert.equal(record("CODEX_APP_SERVER","CODEX_AGENT").provider,SessionProvider.CODEX_APP_SERVER);
  assert.throws(()=>record("CODEX_APP_SERVER"),{code:"ACTOR_PROVIDER_MISMATCH"});
  for(const id of ["UNKNOWN_WEB","__proto__","",null]) assert.throws(()=>record(id),/SessionProvider/);
});
test("server and extension expose the same catalog and reject malformed IDs consistently",()=>{
  assert.deepEqual(server.list().map(x=>x.provider),target.list().map(x=>x.provider));
  for(const spec of server.list()){
    const t=target.provider(spec.provider);
    assert.equal(t.rootUrl,spec.rootUrl);
    assert.deepEqual(t.urlPatterns,[new URL(spec.rootUrl).origin+"/*"]);
    for(const url of [spec.rootUrl,"https://claude.ai/chat/t1","https://chatgpt.com/c/t2","https://other.invalid/","https://chatgpt.com/c/%zz"]){
      assert.equal(t.canonicalize(url),spec.canonicalize(url));
      assert.equal(t.conversationIdFromUrl(url),spec.conversationIdFromUrl(url));
    }
  }
});
test("provision and restore bind to the persisted provider and reject a wrong adapter before resume",async t=>{
  const store=new SqliteStore(":memory:");
  const requested=[];
  let adapter="CLAUDE_WEB",calls=0;
  const base={submitTurn(){},onEvent:()=>()=>{}};
  const make=()=>new LiveDiscussionComposition({
    store,artifactStore:{put(){},read(){},verify(){}},
    createWebSession:({provider})=>{
      requested.push(provider);
      return {...base,actor:"CHATGPT_WEB_AGENT",runtimeIdentity:{provider:adapter},externalSessionId:"alpha",
        async resume({binding}){calls++;return binding}};
    },
    createCodexSession:()=>({...base,actor:"CODEX_AGENT",externalSessionId:"thread",async start(){},async resume(){}})
  });
  const first=make(),second=make();
  t.after(()=>{first.close();second.close();store.close()});
  const runId="claude-catalog-run";
  const input={runId,objective:"catalog test",policy:createDiscussionRunPolicy({maxTurns:8}),
    webConversationUrl:"https://claude.ai/chat/alpha"};
  adapter="CHATGPT_WEB";
  await assert.rejects(first.provisionRun(input),{code:"WEB_PROVIDER_MISMATCH"});
  assert.equal(calls,0);
  assert.equal(store.getRun(runId),null);
  requested.length=0;
  adapter="CLAUDE_WEB";
  const result=await first.provisionRun(input);
  assert.equal(store.getAgentSession(result.webSessionId).provider,"CLAUDE_WEB");
  first.close();
  adapter="CHATGPT_WEB";
  await assert.rejects(second.restorePendingRun(runId),{code:"WEB_PROVIDER_MISMATCH"});
  assert.equal(calls,1);
  adapter="CLAUDE_WEB";
  await second.restorePendingRun(runId);
  assert.deepEqual(requested,["CLAUDE_WEB","CLAUDE_WEB","CLAUDE_WEB"]);
  assert.equal(calls,2);
});
