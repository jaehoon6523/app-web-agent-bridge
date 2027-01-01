import assert from "node:assert/strict";
import test from "node:test";
import { webConversationProvider } from "../src/runtime/web/provider-registry.js";

test("provider registry owns legacy message identity and document-local recovery policy", () => {
  const documentId="a0f4cfae-9d79-45c7-a21a-0f3bf8fd583f";
  const claude=webConversationProvider("CLAUDE_WEB");
  assert.deepEqual(claude.resolveRecoveryMessageIdentity({id:"claude-dom:1",identity:null,contentScriptInstanceId:documentId}),{
    id:"claude-dom:1",kind:"DOCUMENT_LOCAL",source:"LEGACY_ATTEMPT_ID_HINT",provider:"CLAUDE_WEB",
    contentScriptInstanceId:documentId,matchPolicy:"EXACT_PROMPT_UNIQUE_PAIR"});
  assert.equal(claude.resolveRecoveryMessageIdentity({id:"claude-dom:1",identity:{id:"claude-dom:1",kind:"DOCUMENT_LOCAL",
    provider:"CLAUDE_WEB",contentScriptInstanceId:"another-document"},contentScriptInstanceId:documentId}),null);
  assert.equal(claude.resolveRecoveryMessageIdentity({id:"x",identity:{id:"claude-dom:1",kind:"DOCUMENT_LOCAL",
    provider:"CLAUDE_WEB",contentScriptInstanceId:documentId},contentScriptInstanceId:documentId}),null);
});

test("provider registry retains ChatGPT stable IDs and rejects malformed legacy IDs", () => {
  const documentId="a0f4cfae-9d79-45c7-a21a-0f3bf8fd583f";
  const chatgpt=webConversationProvider("CHATGPT_WEB");
  assert.equal(chatgpt.resolveRecoveryMessageIdentity({id:"b1f0be5c-0e34-49aa-a1c8-f0dd81f30ce7",
    identity:null,contentScriptInstanceId:documentId}).kind,"PROVIDER_STABLE");
  assert.equal(chatgpt.resolveRecoveryMessageIdentity({id:"not-a-provider-id",identity:null,
    contentScriptInstanceId:documentId}),null);
});
